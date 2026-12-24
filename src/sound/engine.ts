// Apogee's sound: one small engine for the interface, the event stings and Listen to Launch.
// Every sound is IXORA's own: the interface and event cues are the brand's eight synthesized cues (made here, no files);
// Listen to Launch is the IXORA score (public/sound/launch/, see its README).
// Rules: nothing plays before the first tap (browser rule); the context sleeps 2.5 s after the last sound;
// interface and events follow the phone's silent switch (iOS "ambient" session); Listen to Launch may play
// through it for that launch only, if the setting allows. Launch audio is downloaded only when it is needed.
import { launchById, onLaunches, scrubOf } from '../sky/launches';

export type Ui = 'press' | 'release' | 'on' | 'off' | 'tick' | 'open' | 'close' | 'confirm' | 'alert' | 'error';
export type Sting = 'spool' | 'seal' | 'power' | 'scan' | 'go' | 'lift' | 'whoosh' | 'glint';
export type Hover = 'hum' | 'glass' | 'breath' | 'off';
export interface SoundSettings { on: boolean; level: 0 | 1 | 2; ui: boolean; events: boolean; launch: boolean; launchMode: 'score' | 'seq'; silent: boolean; mono: boolean; haptics: boolean; hover: Hover }

const KEY = 'apogee.sound';
const DEF: SoundSettings = { on: true, level: 1, ui: true, events: true, launch: false, launchMode: 'score', silent: true, mono: false, haptics: true, hover: 'hum' };
const LEVEL = [.42, .7, 1];
// The IXORA cue set (brand guidelines, Gestures & feedback board): eight cues, one meaning each, made live from tones, so
// nothing downloads. Each has its haptic pattern (crisp taps, never a long buzz).
export type Cue = 'tick' | 'press' | 'on' | 'off' | 'done' | 'note' | 'warn' | 'err' | 'lift';
export const CUE_HAPTIC: Record<Cue, number[]> = { tick: [8], press: [12], on: [10], off: [10], done: [10, 60, 18], note: [16], warn: [20, 90, 20], err: [24, 60, 24, 60, 24], lift: [14, 50, 22, 50, 40] };
// what the app's moments say: interface (on the interface bus) and events (on the events bus); null is silence
const UI_CUE: Record<Ui, Cue | null> = { press: 'press', release: null, on: 'on', off: 'off', tick: 'tick', open: null, close: null, confirm: 'done', alert: 'warn', error: 'err' };
const STING_CUE: Record<Sting, Cue | null> = { spool: 'note', go: 'note', power: 'note', seal: 'done', glint: 'done', scan: 'tick', lift: 'lift', whoosh: null };
// where liftoff (T−0) sits in each launch file: the score and the machines start 12.2 s before it; ignition-only 3.2 s before
export const LAUNCH_T0 = { score: 12.2, seq: 12.2, ign: 3.2 } as const;

let S: SoundSettings = load();
const subs = new Set<() => void>();
function load(): SoundSettings { try { return { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEF }; } }
export const settings = () => S;
function anyAudioOn(): boolean {
  return S.on && (S.ui || S.events || S.launch);
}
export function setSettings(p: Partial<SoundSettings>) {
  const prevMode = S.launchMode;
  S = { ...S, ...p }; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode: keep it for this visit */ }
  applyBus();
  if (p.launchMode && p.launchMode !== prevMode) {
    releaseBuffer('launch/' + prevMode + '.mp3');
    if (L.armed) {
      L.mode = S.launchMode;
      if (L.src) stopSrc();
      scheduleListen();
    }
  }
  if (!S.on || !S.launch) listenStop();
  if (!S.on || !S.events) { replayIgnitionStop(); releaseBuffer('launch/ign.mp3'); }
  subs.forEach(f => f());
  if (!anyAudioOn()) {
    clearTimeout(sleepT);
    awakeUntil = 0;
    if (ac && ac.state === 'running') ac.suspend().catch(() => {});
  }
}
export function onSound(fn: () => void) { subs.add(fn); return () => subs.delete(fn); }
export const firstSoundSeen = () => { try { return localStorage.getItem(KEY + '.seen') === '1'; } catch { return true; } };
export const markFirstSound = () => { try { localStorage.setItem(KEY + '.seen', '1'); } catch { /* fine */ } };

// ---------- the context and its buses ----------
let ac: AudioContext | null = null, master: GainNode, mono: GainNode, ui: GainNode, ev: GainNode, launch: GainNode, pv: GainNode;
const base = (() => { try { return new URL('sound/', document.baseURI).href; } catch { return 'sound/'; } })();
const bufs = new Map<string, AudioBuffer>(), loading = new Map<string, Promise<AudioBuffer | null>>();
const MAX_FETCH_TRIES = 3;
const FETCH_BACKOFF_MS = [2000, 6000];
const failInfo = new Map<string, { tries: number; nextAt: number }>();
let active = 0, sleepT = 0;
type NetInfo = { saveData?: boolean; type?: string; effectiveType?: string };
function netInfo(): NetInfo | null {
  try { return (navigator as unknown as { connection?: NetInfo }).connection || null; } catch { return null; }
}
function isSaveData(): boolean { return !!netInfo()?.saveData; }
export function isUnmetered(): boolean {
  const c = netInfo();
  if (!c || c.saveData) return false;
  return c.type === 'wifi' || c.type === 'ethernet';
}
function releaseBuffer(path: string) {
  bufs.delete(path);
  failInfo.delete(path);
}
type AS = { type: string };
const session = (): AS | null => (navigator as unknown as { audioSession?: AS }).audioSession || null;
function setSession(t: 'ambient' | 'playback') { const s = session(); if (s && s.type !== t) { try { s.type = t; } catch { /* older Safari */ } } }

function build() {
  const C = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)({ latencyHint: 'interactive' });
  const lim = C.createDynamicsCompressor(); lim.threshold.value = -6; lim.knee.value = 3; lim.ratio.value = 12; lim.attack.value = .003; lim.release.value = .2;
  master = C.createGain(); mono = C.createGain(); master.connect(mono); mono.connect(lim); lim.connect(C.destination);
  ui = C.createGain(); ev = C.createGain(); launch = C.createGain(); [ui, ev, launch].forEach(g => g.connect(master));
  pv = C.createGain(); pv.connect(mono);   // previews from Settings: heard even with a tier switched off
  ac = C; vIn = {}; applyBus();
}
// the board's voice: every cue goes through one soft lowpass with a short echo, into the bus it belongs to
let vIn: Record<string, AudioNode> = {};
function voiceInto(bus: GainNode, key: string): AudioNode {
  if (vIn[key]) return vIn[key];
  const C = ac!, lp = C.createBiquadFilter(), dl = C.createDelay(), fb = C.createGain(), wet = C.createGain();
  lp.type = 'lowpass'; lp.frequency.value = 3200; dl.delayTime.value = .13; fb.gain.value = .28; wet.gain.value = .22;
  lp.connect(bus); lp.connect(dl); dl.connect(fb); fb.connect(dl); dl.connect(wet); wet.connect(bus);
  return (vIn[key] = lp);
}
function tone(into: AudioNode, f: number, t0: number, dur: number, type: OscillatorType, peak: number, f2?: number) {
  const C = ac!, o = C.createOscillator(), g = C.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur * .8);
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(peak, t0 + .012); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
  o.connect(g); g.connect(into); active++; o.onended = () => { active--; g.disconnect(); if (active <= 0) sleepSoon(); };
  o.start(t0); o.stop(t0 + dur + .05);
}
/** one cue of the IXORA set, into a bus; gain scales it (fast ticks get quieter) */
function voice(k: Cue, bus: GainNode, key: string, gain = 1) {
  const C = wake(); if (!C) return; const into = voiceInto(bus, key), t = C.currentTime + .01, v = (x: number) => x * gain * 3;   // the board's levels sat under a .9 master; the buses here are quieter
  if (k === 'tick') tone(into, 660, t, .05, 'sine', v(.07));
  else if (k === 'press') { tone(into, 523, t, .14, 'sine', v(.1)); tone(into, 784, t + .01, .12, 'sine', v(.05)); }
  else if (k === 'on') tone(into, 392, t, .12, 'triangle', v(.08), 587);
  else if (k === 'off') tone(into, 587, t, .12, 'triangle', v(.07), 392);
  else if (k === 'done') { tone(into, 523, t, .3, 'sine', v(.08)); tone(into, 659, t + .09, .3, 'sine', v(.08)); tone(into, 784, t + .18, .5, 'sine', v(.09)); }
  else if (k === 'note') { tone(into, 880, t, .7, 'sine', v(.07)); tone(into, 1760, t, .35, 'sine', v(.02)); }
  else if (k === 'warn') { tone(into, 330, t, .16, 'triangle', v(.1)); tone(into, 330, t + .24, .16, 'triangle', v(.1)); }
  else if (k === 'err') { tone(into, 311, t, .2, 'triangle', v(.1)); tone(into, 277, t + .16, .32, 'triangle', v(.1)); }
  else if (k === 'lift') { tone(into, 55, t, 1.4, 'sine', v(.22), 82); tone(into, 110, t + .05, 1.3, 'triangle', v(.06), 220); tone(into, 440, t + .5, .9, 'sine', v(.03), 660); }
}
function applyBus() {
  if (!ac) return;
  master.gain.value = S.on ? LEVEL[S.level] : 0;
  // mono: the master is summed to one channel, then the speakers get it on both sides
  mono.channelCount = S.mono ? 1 : 2; mono.channelCountMode = 'explicit'; mono.channelInterpretation = 'speakers';
  ui.gain.value = S.ui ? .34 : 0; ev.gain.value = S.events ? .8 : 0; launch.gain.value = S.launch ? 1 : 0;
}
function wake(): AudioContext | null {
  if (!ac) build();
  clearTimeout(sleepT);
  if (ac && ac.state !== 'running') ac.resume().catch(() => {});
  sleepSoon();   // the timer only acts if nothing is playing when it fires
  return ac;
}
let awakeUntil = 0;
function sleepSoon() {
  clearTimeout(sleepT);
  const wait = Math.max(2500, awakeUntil - performance.now() + 2500);
  sleepT = window.setTimeout(() => { if (ac && active <= 0 && !(L.armed && L.awake) && performance.now() >= awakeUntil && ac.state === 'running') ac.suspend().catch(() => {}); }, wait);
}
// for procedural voices (the globe's sand): the events bus, if events may play now, kept awake for `sec`
export function eventsHost(sec: number): { C: AudioContext; bus: GainNode } | null {
  if (!ac || !S.on || !S.events || document.hidden) return null;
  awakeUntil = Math.max(awakeUntil, performance.now() + sec * 1000); wake(); return { C: ac, bus: ev };
}
function recordFetchFail(path: string) {
  const prev = failInfo.get(path) || { tries: 0, nextAt: 0 };
  const tries = prev.tries + 1;
  const delay = FETCH_BACKOFF_MS[Math.min(tries - 1, FETCH_BACKOFF_MS.length - 1)] || 0;
  failInfo.set(path, { tries, nextAt: Date.now() + delay });
}
async function get(path: string): Promise<AudioBuffer | null> {
  const hit = bufs.get(path); if (hit) return hit;
  const f = failInfo.get(path);
  if (f && (f.tries >= MAX_FETCH_TRIES || Date.now() < f.nextAt)) return null;
  let p = loading.get(path);
  if (!p) {
    p = (async () => {
      try {
        const r = await fetch(base + path); if (!r.ok) { recordFetchFail(path); return null; }
        const data = await r.arrayBuffer();
        if (!ac) build();
        const C = ac; if (!C) { recordFetchFail(path); return null; }
        const b = await new Promise<AudioBuffer>((ok, no) => C.decodeAudioData(data, ok, no));
        failInfo.delete(path); bufs.set(path, b); return b;
      } catch { recordFetchFail(path); return null; } finally {
        loading.delete(path);
        if (ac && ac.state === 'running' && active <= 0 && !(L.armed && L.awake)) sleepSoon();
      }
    })();
    loading.set(path, p);
  }
  return p;
}
function play(b: AudioBuffer, bus: GainNode, gain = 1, o: { at?: number; off?: number; vary?: boolean; fadeAt?: number } = {}): { s: AudioBufferSourceNode; g: GainNode } {
  const C = ac!; const s = C.createBufferSource(), g = C.createGain(); s.buffer = b;
  // tiny variation so nothing repeats exactly: ±15 cents, ±1.5 dB
  if (o.vary) { s.playbackRate.value = Math.pow(2, (Math.random() * 30 - 15) / 1200); gain *= Math.pow(10, (Math.random() * 3 - 1.5) / 20); }
  const at = o.at ?? C.currentTime; g.gain.setValueAtTime(gain, at);
  s.connect(g); g.connect(bus); active++;
  s.onended = () => { active--; g.disconnect(); if (active <= 0) sleepSoon(); };
  s.start(at, o.off || 0);
  if (o.fadeAt != null) { const f = Math.max(at, o.fadeAt); g.gain.setValueAtTime(gain, f); g.gain.linearRampToValueAtTime(0, f + 6); s.stop(f + 6.1); }
  return { s, g };
}

// ---------- the interface tier (Thrown Bolt) ----------
const lastUi: Record<string, number> = {}; let tickN = 0, tickRate = 0, tickAt = 0;
export function uiSound(e: Ui) {
  // haptics have their own switch: they follow the moment, not the sound (switches and detents tap for themselves)
  if ((e === 'confirm' || e === 'alert' || e === 'error') && UI_CUE[e]) haptic(CUE_HAPTIC[UI_CUE[e]!]);
  if (!S.on || !S.ui || !ac) return;   // never creates the context by itself: only a real tap does (see unlock)
  const now = performance.now();
  if (now - (lastUi[e] || 0) < (e === 'tick' ? 25 : 40)) return; lastUi[e] = now;
  let g = 1;
  if (e === 'tick') { const gap = now - tickAt; tickAt = now; tickRate = tickRate * .6 + (1000 / Math.max(8, gap)) * .4; g = tickRate > 14 ? Math.max(.25, 14 / tickRate) : 1; tickN++; }
  const k = UI_CUE[e]; if (!k) return;
  voice(k, ui, 'ui', g);
  if (!firstSoundSeen()) { markFirstSound(); firstFns.forEach(f => f()); }   // the one-time line: sounds are on, and where to change them
}
const firstFns = new Set<() => void>();

// ---------- hover: a very soft voice when the pointer finds something to press (mouse and trackpad only) ----------
// Made here, not from a file: a low hum (default), a glass ping or a breath of air. On the interface bus, so it follows
// the Interface switch, the level and the silent switch; never creates the audio context by itself; at most one every 90 ms.
let lastHover = 0, noiseBuf: AudioBuffer | null = null;
export function hoverSound(kind?: Hover, preview = false) {
  const k = kind || S.hover; if (k === 'off') return;
  if (!preview && (!S.on || !S.ui || !ac || document.hidden)) return;
  const now = performance.now(); if (!preview && now - lastHover < 90) return; lastHover = now;
  const C = wake(); if (!C) return; if (preview) pv.gain.value = LEVEL[S.level] * .34;
  const t = C.currentTime + .005, out = C.createGain(), lp = C.createBiquadFilter(), det = (Math.random() * 16 - 8) / 1200;
  out.gain.setValueAtTime(0, t); lp.connect(out); out.connect(preview ? pv : ui);
  let dur = .2; const srcs: AudioScheduledSourceNode[] = [];
  const osc = (type: OscillatorType, f: number, g: number) => { const o = C.createOscillator(), a = C.createGain(); o.type = type; o.frequency.value = f * Math.pow(2, det); a.gain.value = g; o.connect(a); a.connect(lp); srcs.push(o); };
  if (k === 'hum') { // a low, round swell: fundamental and octave, darkened
    lp.type = 'lowpass'; lp.frequency.value = 650; osc('sine', 110, 1); osc('sine', 220, .32); osc('triangle', 330, .06);
    out.gain.linearRampToValueAtTime(.2, t + .045); out.gain.exponentialRampToValueAtTime(.0005, t + .2); dur = .22;
  } else if (k === 'glass') { // a small, high ping with a fifth above it
    lp.type = 'lowpass'; lp.frequency.value = 2600; osc('triangle', 880, .7); osc('sine', 1320, .25);
    out.gain.linearRampToValueAtTime(.07, t + .008); out.gain.exponentialRampToValueAtTime(.0005, t + .16); dur = .18;
  } else { // breath: filtered air
    if (!noiseBuf) { noiseBuf = C.createBuffer(1, Math.round(C.sampleRate * .3), C.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const n = C.createBufferSource(); n.buffer = noiseBuf; lp.type = 'bandpass'; lp.frequency.value = 1100; lp.Q.value = .9; n.connect(lp); srcs.push(n);
    out.gain.linearRampToValueAtTime(.16, t + .05); out.gain.exponentialRampToValueAtTime(.0005, t + .17); dur = .19;
  }
  active++; srcs.forEach(x => { x.start(t); x.stop(t + dur); });
  srcs[0].onended = () => { active--; out.disconnect(); if (active <= 0) sleepSoon(); };
}
const HOVER_SEL = 'button, a[href], [role="button"], [role="option"], [role="tab"], [role="radio"], [role="switch"]';
export function onFirstSound(fn: () => void) { firstFns.add(fn); return () => firstFns.delete(fn); }
export function sting(k: Sting) {
  const hc = STING_CUE[k]; if (hc && !document.hidden) haptic(CUE_HAPTIC[hc]);
  if (!S.on || !S.events || !ac || document.hidden) return;
  const c = STING_CUE[k]; if (!c) return;
  voice(c, ev, 'ev');
}
// the liftoff moment for a watched launch when Listen to Launch is off: the approved ignition, eased out after the first seconds
export function liftoffHero(t0: number) {
  if (!S.on || !S.events || !ac || document.hidden || L.armed || isSaveData()) return;
  get('launch/ign.mp3').then(b => {
    if (!b || !ac || !S.on || !S.events || L.armed) return; wake();
    const off = LAUNCH_T0.ign + (Date.now() - t0) / 1000; if (off > 12 || off < 0) return;
    const played = play(b, ev, .9, { off, fadeAt: ac.currentTime + Math.max(0, 9 - off) });
    played.s.addEventListener('ended', () => { if (!rpIgn) releaseBuffer('launch/ign.mp3'); });
  });
}
// a replayed liftoff: the ignition, from where the replay is (T−0 sits 3.2 s into the file). Returns a stop function.
let rpIgn: { s: AudioBufferSourceNode; g: GainNode } | null = null;
export function replayIgnition(tPlus: number) {
  replayIgnitionStop();
  if (!S.on || !S.events || document.hidden || L.armed || isSaveData() || !wake()) return;
  const off = LAUNCH_T0.ign + tPlus; if (off < 0 || off > 10) return;
  get('launch/ign.mp3').then(b => {
    if (!b || !ac || rpIgn || !S.on || !S.events || L.armed) return; wake();
    rpIgn = play(b, ev, .9, { off, fadeAt: ac.currentTime + Math.max(0, 8 - off) });
    rpIgn.s.addEventListener('ended', () => { rpIgn = null; releaseBuffer('launch/ign.mp3'); });
  });
}
export function replayIgnitionStop() {
  if (!rpIgn || !ac) return; const { s, g } = rpIgn; rpIgn = null;
  const t = ac.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + .35); try { s.stop(t + .4); } catch { /* already stopped */ }
  releaseBuffer('launch/ign.mp3');
}
export function haptic(ms: number | number[]) { if (S.haptics && navigator.vibrate) { try { navigator.vibrate(ms); } catch { /* not allowed here */ } } }
export async function preview(what: 'ui' | 'events' | 'launch') {
  if (!wake()) return; pv.gain.value = LEVEL[S.level];
  if (what === 'ui') { voice('press', pv, 'pv', .34); return; }
  if (what === 'events') { voice('note', pv, 'pv', .8); return; }
  const path = 'launch/' + S.launchMode + '.mp3';
  const b = await get(path);
  if (b && ac) {
    const played = play(b, pv, .9, { off: 9.5, fadeAt: ac.currentTime + 3 });   // the turbopumps, ba-thump and the first of the roar
    played.s.addEventListener('ended', () => { if (!L.armed || L.mode !== S.launchMode) releaseBuffer(path); });
  }
}

// ---------- Listen to Launch: the approved launch on the real clock ----------
// file time LAUNCH_T0 = the launch's T−0. Re-timed when the launch moves; stops on a hold or a scrub; stops when the webcast opens.
const DONE_STATUS = new Set(['Success', 'Failure', 'Partial Failure']);
const MAX_RETIME_MS = 2 * 3600e3;
const DL_LEAD_MS = 600e3;
const WAKE_LEAD_MS = 600e3;
export type ListenState = { t0: number; status: string | null; scrub?: boolean | object | null };
interface Listen {
  armed: boolean; awake: boolean; id: string; t0: number; origT0: number; mode: 'score' | 'seq';
  knownScrub: string | null;
  src: { s: AudioBufferSourceNode; g: GainNode } | null; startedFor: number;
  timer: number; dlTimer: number; wakeTimer: number;
  get?: () => ListenState | null;
}
const L: Listen = { armed: false, awake: false, id: '', t0: 0, origT0: 0, mode: 'score', knownScrub: null, src: null, startedFor: 0, timer: 0, dlTimer: 0, wakeTimer: 0 };
export const listening = () => (L.armed ? { id: L.id, t0: L.t0, playing: !!L.src } : null);
function clearListenTimers() {
  if (L.timer) { clearInterval(L.timer); L.timer = 0; }
  if (L.dlTimer) { clearTimeout(L.dlTimer); L.dlTimer = 0; }
  if (L.wakeTimer) { clearTimeout(L.wakeTimer); L.wakeTimer = 0; }
}
function scrubKey(id: string, cur?: ListenState | null): string | null {
  if (cur && cur.scrub === false) return null;
  if (cur && cur.scrub && typeof cur.scrub === 'object') {
    const sc = cur.scrub as { was?: number; at?: number };
    if (sc.was != null) return String(sc.was);
    if (sc.at != null) return `at:${sc.at}`;
  }
  const x = launchById(id);
  const sc = x ? scrubOf(x) : null;
  if (sc) return sc.was != null ? String(sc.was) : `at:${sc.at}`;
  return cur && cur.scrub ? '1' : null;
}
function checkListen(): 'ok' | 'retimed' | 'hold' | 'stopped' {
  if (!L.armed) return 'stopped';
  const cur = L.get && L.get();
  if (!cur || !isFinite(cur.t0)) { listenStop(); return 'stopped'; }
  const sc = scrubKey(L.id, cur);
  if (sc && sc !== L.knownScrub) { listenStop(); return 'stopped'; }
  if (cur.status && DONE_STATUS.has(cur.status)) { listenStop(); return 'stopped'; }
  if (Math.abs(cur.t0 - L.t0) > MAX_RETIME_MS || Math.abs(cur.t0 - L.origT0) > MAX_RETIME_MS) { listenStop(); return 'stopped'; }
  if (cur.status === 'Hold') {
    stopSrc();
    if (L.timer) { clearInterval(L.timer); L.timer = 0; }
    L.awake = false;
    sleepSoon();
    return 'hold';
  }
  if (Math.abs(cur.t0 - L.t0) > 1500) {
    L.t0 = cur.t0;
    if (L.src) stopSrc();
    scheduleListen();
    return 'retimed';
  }
  return 'ok';
}
function enterAwake() {
  if (!L.armed) return;
  L.awake = true;
  if (S.silent) setSession('playback');
  wake();
  if (!L.timer) L.timer = window.setInterval(listenTick, 500);
  listenTick();
}
function scheduleListen() {
  if (!L.armed) return;
  clearListenTimers();
  const st = checkListen();
  if (st !== 'ok') return;
  const nowMs = Date.now(), path = 'launch/' + L.mode + '.mp3';
  const dlAt = L.t0 - DL_LEAD_MS;
  if (!bufs.has(path)) {
    if (nowMs >= dlAt || isUnmetered()) {
      get(path);
    } else {
      L.dlTimer = window.setTimeout(() => {
        L.dlTimer = 0;
        if (!L.armed || checkListen() !== 'ok') return;
        get('launch/' + L.mode + '.mp3');
      }, Math.min(dlAt - nowMs, 2147483647));
    }
  }
  const wakeAt = L.t0 - WAKE_LEAD_MS;
  if (nowMs >= wakeAt) {
    enterAwake();
  } else {
    L.awake = false;
    sleepSoon();
    L.wakeTimer = window.setTimeout(() => {
      L.wakeTimer = 0;
      if (!L.armed || checkListen() !== 'ok') return;
      if (L.t0 - Date.now() > WAKE_LEAD_MS) { scheduleListen(); return; }
      enterAwake();
    }, Math.min(wakeAt - nowMs, 2147483647));
  }
}
export function listenStart(id: string, look: () => ListenState | null) {
  wake(); if (!ac) return false;
  const now = look();
  if (!now || !isFinite(now.t0) || (now.status && DONE_STATUS.has(now.status))) { sleepSoon(); return false; }
  const lead = LAUNCH_T0[S.launchMode], len = 46 - lead;
  if (Date.now() > now.t0 + len * 1000) { sleepSoon(); return false; }
  listenStop(true);
  failInfo.delete('launch/' + S.launchMode + '.mp3');
  Object.assign(L, { armed: true, awake: false, id, t0: now.t0, origT0: now.t0, mode: S.launchMode, knownScrub: scrubKey(id, now), src: null, startedFor: 0, timer: 0, dlTimer: 0, wakeTimer: 0, get: look });
  scheduleListen();
  subs.forEach(f => f());
  return true;
}
function listenTick() {
  if (!L.armed || !ac) return;
  if (checkListen() !== 'ok') return;
  const lead = LAUNCH_T0[L.mode], start = L.t0 - lead * 1000, now = Date.now();
  if (now > L.t0 + (46 - lead) * 1000) return listenStop();
  if (!L.src && now >= start - 1500) {
    const path = 'launch/' + L.mode + '.mp3';
    const b = bufs.get(path); if (!b) { get(path); return; }
    wake(); const off = Math.max(0, (now - start) / 1000), at = ac.currentTime + Math.max(0, (start - now) / 1000);
    if (off >= b.duration - .5) return listenStop();
    const playing = play(b, launch, 1, { at, off });
    L.src = playing; L.startedFor = L.t0;
    playing.s.addEventListener('ended', () => { if (L.src === playing) { L.src = null; listenStop(); } });
    subs.forEach(f => f());
  }
}
function stopSrc() { if (!L.src || !ac) return; const { s, g } = L.src; L.src = null; const t = ac.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + .6); try { s.stop(t + .65); } catch { /* already stopped */ } subs.forEach(f => f()); }
export function listenStop(quiet = false) {
  if (!L.armed && !L.src) return;
  const mode = L.mode;
  clearListenTimers(); stopSrc(); L.armed = false; L.awake = false; L.id = ''; L.knownScrub = null; L.get = undefined;
  releaseBuffer('launch/' + mode + '.mp3');
  setSession('ambient'); sleepSoon();
  if (!quiet) subs.forEach(f => f());
}
onLaunches(() => {
  if (!L.armed) return;
  const st = checkListen();
  if (st === 'ok' && !L.timer && !L.wakeTimer) scheduleListen();
});

// ---------- start-up: unlock on the first real tap, then the delegated interface hooks ----------
const PRESSABLE = 'button, a.key, a.raised, [role="tab"], [role="menuitem"], [role="menuitemradio"], [role="radio"], summary';
let pressed: Element | null = null;
function target(e: Event): Element | null {
  const el = (e.target as Element | null)?.closest?.(PRESSABLE) || null;
  if (!el || (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true') return null;
  if (el.matches('[role="switch"], .swrow') || el.getAttribute('data-snd') === 'none') return null;   // switches speak through their own on/off
  return el;
}
export function installSound() {
  setSession('ambient');
  const unlock = () => { if (!anyAudioOn()) return; if (!ac) build(); else wake(); };
  const onDown = (e: PointerEvent) => {
    unlock(); if (e.button !== 0) return;
    const el = target(e); pressed = el; if (!el) return;
    const k = el.getAttribute('data-snd') as Ui | null; uiSound(k && k !== 'press' ? k : 'press');
  };
  const onUp = () => { if (pressed) { if (!pressed.getAttribute('data-snd')) uiSound('release'); pressed = null; } };
  const onCancel = () => { pressed = null; };
  // hover: only where a real pointer hovers, once per control entered, and not while the page scrolls under a still pointer
  let hoverEl: Element | null = null, scrollAt = 0;
  const mark = () => { scrollAt = performance.now(); };
  const onOver = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const el = (e.target as Element | null)?.closest?.(HOVER_SEL) || null; if (el === hoverEl) return; hoverEl = el;
    if (!el || performance.now() - scrollAt < 220 || (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true' || el.closest('[data-hum="off"]')) return;
    hoverSound();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    unlock(); if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
    const el = target(e); if (el) { const k = el.getAttribute('data-snd') as Ui | null; uiSound(k && k !== 'press' ? k : 'press'); }
  };
  const onKeyUp = (e: KeyboardEvent) => { if ((e.key === 'Enter' || e.key === ' ') && target(e) && !(target(e)!.getAttribute('data-snd'))) uiSound('release'); };
  // iOS can leave a context silent after the app was in the background: rebuild it on return if it will not run
  const onVis = () => {
    if (document.hidden || !ac || !anyAudioOn()) return;
    if (ac.state !== 'running' && !L.awake && active <= 0) return;
    const C = ac; C.resume().catch(() => {}).finally(() => { setTimeout(() => { if (ac === C && C.state !== 'running' && !L.src) { try { C.close(); } catch { /* fine */ } ac = null; } }, 400); });
  };
  window.addEventListener('pointerdown', onDown, { capture: true, passive: true });
  window.addEventListener('pointerup', onUp, { capture: true, passive: true });
  window.addEventListener('pointercancel', onCancel, { capture: true, passive: true });
  window.addEventListener('wheel', mark, { capture: true, passive: true });
  window.addEventListener('scroll', mark, { capture: true, passive: true });
  window.addEventListener('pointerover', onOver, { capture: true, passive: true });
  window.addEventListener('keydown', onKeyDown, { capture: true });
  window.addEventListener('keyup', onKeyUp, { capture: true });
  document.addEventListener('visibilitychange', onVis);
  (window as unknown as { __apogeeSound: unknown }).__apogeeSound = { settings, setSettings, uiSound, sting, listening, state: () => (ac ? ac.state : 'none'), buses: () => (ac ? { master: master.gain.value, ui: ui.gain.value, ev: ev.gain.value, launch: launch.gain.value } : null), buffers: () => [...bufs.keys()] };
  return () => {
    window.removeEventListener('pointerdown', onDown, { capture: true });
    window.removeEventListener('pointerup', onUp, { capture: true });
    window.removeEventListener('pointercancel', onCancel, { capture: true });
    window.removeEventListener('wheel', mark, { capture: true });
    window.removeEventListener('scroll', mark, { capture: true });
    window.removeEventListener('pointerover', onOver, { capture: true });
    window.removeEventListener('keydown', onKeyDown, { capture: true });
    window.removeEventListener('keyup', onKeyUp, { capture: true });
    document.removeEventListener('visibilitychange', onVis);
  };
}
