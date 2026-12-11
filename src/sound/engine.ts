// Apogee's sound: one small engine for the interface, the event stings and Listen to Launch.
// Every sound is IXORA's own (machinery from CC0 recordings, synthesis and the IXORA score); see public/sound/README.md.
// Rules: nothing plays before the first tap (browser rule); the context sleeps 2.5 s after the last sound;
// interface and events follow the phone's silent switch (iOS "ambient" session); Listen to Launch may play
// through it for that launch only, if the setting allows. Launch audio is downloaded only when it is needed.

export type Ui = 'press' | 'release' | 'on' | 'off' | 'tick' | 'open' | 'close' | 'confirm' | 'alert' | 'error';
export type Sting = 'spool' | 'seal' | 'power' | 'scan' | 'go' | 'lift' | 'whoosh' | 'glint';
export type Hover = 'hum' | 'glass' | 'breath' | 'off';
export interface SoundSettings { on: boolean; level: 0 | 1 | 2; ui: boolean; events: boolean; launch: boolean; launchMode: 'score' | 'seq'; silent: boolean; mono: boolean; haptics: boolean; hover: Hover }

const KEY = 'apogee.sound';
const DEF: SoundSettings = { on: true, level: 1, ui: true, events: true, launch: true, launchMode: 'score', silent: true, mono: false, haptics: true, hover: 'hum' };
const LEVEL = [.42, .7, 1];
const UI_FILES: Record<string, string> = { press: 'press', release: 'release', on: 'on', off: 'off', tick0: 'tick0', tick1: 'tick1', tick2: 'tick2', tick3: 'tick3', open: 'open', close: 'close', confirm: 'confirm', alert: 'alert', error: 'error' };
const STING_GAIN: Record<Sting, number> = { spool: 1, seal: 1, power: 1, scan: .8, go: 1, lift: 1, whoosh: 1, glint: 1 };
// where liftoff (T−0) sits in each launch file: the score and the machines start 12.2 s before it; ignition-only 3.2 s before
export const LAUNCH_T0 = { score: 12.2, seq: 12.2, ign: 3.2 } as const;

let S: SoundSettings = load();
const subs = new Set<() => void>();
function load(): SoundSettings { try { return { ...DEF, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEF }; } }
export const settings = () => S;
export function setSettings(p: Partial<SoundSettings>) {
  S = { ...S, ...p }; try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private mode: keep it for this visit */ }
  applyBus(); if (!S.on || !S.launch) listenStop(); subs.forEach(f => f());
}
export function onSound(fn: () => void) { subs.add(fn); return () => subs.delete(fn); }
export const firstSoundSeen = () => { try { return localStorage.getItem(KEY + '.seen') === '1'; } catch { return true; } };
export const markFirstSound = () => { try { localStorage.setItem(KEY + '.seen', '1'); } catch { /* fine */ } };

// ---------- the context and its buses ----------
let ac: AudioContext | null = null, master: GainNode, mono: GainNode, ui: GainNode, ev: GainNode, launch: GainNode, pv: GainNode;
const base = (() => { try { return new URL('sound/', document.baseURI).href; } catch { return 'sound/'; } })();
const bufs = new Map<string, AudioBuffer>(), loading = new Map<string, Promise<AudioBuffer | null>>();
let active = 0, sleepT = 0;
type AS = { type: string };
const session = (): AS | null => (navigator as unknown as { audioSession?: AS }).audioSession || null;
function setSession(t: 'ambient' | 'playback') { const s = session(); if (s && s.type !== t) { try { s.type = t; } catch { /* older Safari */ } } }

function build() {
  const C = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)({ latencyHint: 'interactive' });
  const lim = C.createDynamicsCompressor(); lim.threshold.value = -6; lim.knee.value = 3; lim.ratio.value = 12; lim.attack.value = .003; lim.release.value = .2;
  master = C.createGain(); mono = C.createGain(); master.connect(mono); mono.connect(lim); lim.connect(C.destination);
  ui = C.createGain(); ev = C.createGain(); launch = C.createGain(); [ui, ev, launch].forEach(g => g.connect(master));
  pv = C.createGain(); pv.connect(mono);   // previews from Settings: heard even with a tier switched off
  ac = C; applyBus();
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
  sleepT = window.setTimeout(() => { if (ac && active <= 0 && !L.armed && performance.now() >= awakeUntil && ac.state === 'running') ac.suspend().catch(() => {}); }, wait);
}
// for procedural voices (the globe's sand): the events bus, if events may play now, kept awake for `sec`
export function eventsHost(sec: number): { C: AudioContext; bus: GainNode } | null {
  if (!ac || !S.on || !S.events || document.hidden) return null;
  awakeUntil = Math.max(awakeUntil, performance.now() + sec * 1000); wake(); return { C: ac, bus: ev };
}
async function get(path: string): Promise<AudioBuffer | null> {
  const hit = bufs.get(path); if (hit) return hit;
  let p = loading.get(path);
  if (!p) {
    p = (async () => {
      try {
        const r = await fetch(base + path); if (!r.ok) return null;
        const data = await r.arrayBuffer(); const C = wake(); if (!C) return null;
        const b = await new Promise<AudioBuffer>((ok, no) => C.decodeAudioData(data, ok, no)); bufs.set(path, b); return b;
      } catch { return null; } finally { loading.delete(path); }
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
  if (!S.on || !S.ui || !ac) return;   // never creates the context by itself: only a real tap does (see unlock)
  const now = performance.now();
  if (now - (lastUi[e] || 0) < (e === 'tick' ? 25 : 40)) return; lastUi[e] = now;
  let name: string = e, g = 1;
  if (e === 'tick') { const gap = now - tickAt; tickAt = now; tickRate = tickRate * .6 + (1000 / Math.max(8, gap)) * .4; g = tickRate > 14 ? Math.max(.25, 14 / tickRate) : 1; name = 'tick' + (tickN++ % 4); }
  const b = bufs.get('ui/' + UI_FILES[name] + '.wav'); if (!b) return;
  wake(); play(b, ui, g, { vary: true });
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
  if (!S.on || !S.events || !ac || document.hidden) return;
  get('sting/' + k + '.mp3').then(b => { if (b && S.on && S.events) { wake(); play(b, ev, STING_GAIN[k]); } });
}
// the liftoff moment for a watched launch when Listen to Launch is off: the approved ignition, eased out after the first seconds
export function liftoffHero(t0: number) {
  if (!S.on || !S.events || !ac || document.hidden || L.armed) return;
  get('launch/ign.mp3').then(b => {
    if (!b || !ac) return; wake();
    const off = LAUNCH_T0.ign + (Date.now() - t0) / 1000; if (off > 12 || off < 0) return;
    play(b, ev, .9, { off, fadeAt: ac.currentTime + Math.max(0, 9 - off) });
  });
}
// a replayed liftoff: the ignition, from where the replay is (T−0 sits 3.2 s into the file). Returns a stop function.
let rpIgn: { s: AudioBufferSourceNode; g: GainNode } | null = null;
export function replayIgnition(tPlus: number) {
  replayIgnitionStop();
  if (!S.on || !S.events || document.hidden || L.armed || !wake()) return;
  const off = LAUNCH_T0.ign + tPlus; if (off < 0 || off > 10) return;
  get('launch/ign.mp3').then(b => { if (!b || !ac || rpIgn) return; wake(); rpIgn = play(b, ev, .9, { off, fadeAt: ac.currentTime + Math.max(0, 8 - off) }); rpIgn.s.addEventListener('ended', () => { rpIgn = null; }); });
}
export function replayIgnitionStop() {
  if (!rpIgn || !ac) return; const { s, g } = rpIgn; rpIgn = null;
  const t = ac.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + .35); try { s.stop(t + .4); } catch { /* already stopped */ }
}
export function haptic(ms: number) { if (S.haptics && navigator.vibrate) { try { navigator.vibrate(ms); } catch { /* not allowed here */ } } }
export async function preview(what: 'ui' | 'events' | 'launch') {
  if (!wake()) return; pv.gain.value = LEVEL[S.level];
  if (what === 'ui') { await loadUi(); const p = bufs.get('ui/press.wav'), r = bufs.get('ui/release.wav'); if (p) play(p, pv, .34); if (r) play(r, pv, .34, { at: ac!.currentTime + .16 }); return; }
  if (what === 'events') { const b = await get('sting/go.mp3'); if (b && ac) play(b, pv, .8, { fadeAt: ac.currentTime + 2.5 }); return; }
  const b = await get('launch/' + S.launchMode + '.mp3'); if (b && ac) play(b, pv, .9, { off: 9.5, fadeAt: ac.currentTime + 3 });   // the turbopumps, ba-thump and the first of the roar
}
function loadUi() { return Promise.all(Object.values(UI_FILES).map(f => get('ui/' + f + '.wav'))); }

// ---------- Listen to Launch: the approved launch on the real clock ----------
// file time LAUNCH_T0 = the launch's T−0. Re-timed when the launch moves; stops on a hold or a scrub; stops when the webcast opens.
interface Listen { armed: boolean; id: string; t0: number; mode: 'score' | 'seq'; src: { s: AudioBufferSourceNode; g: GainNode } | null; startedFor: number; timer: number; get?: () => { t0: number; status: string | null } | null }
const L: Listen = { armed: false, id: '', t0: 0, mode: 'score', src: null, startedFor: 0, timer: 0 };
export const listening = () => (L.armed ? { id: L.id, t0: L.t0, playing: !!L.src } : null);
export function listenStart(id: string, look: () => { t0: number; status: string | null } | null) {
  wake(); if (!ac) return false;
  const now = look(); if (!now) return false;
  const lead = LAUNCH_T0[S.launchMode], len = 46 - lead;
  if (Date.now() > now.t0 + len * 1000) return false;
  listenStop(true);
  Object.assign(L, { armed: true, id, t0: now.t0, mode: S.launchMode, src: null, startedFor: 0, get: look });
  if (S.silent) setSession('playback');
  get('launch/' + L.mode + '.mp3');
  L.timer = window.setInterval(listenTick, 500); listenTick(); subs.forEach(f => f());
  return true;
}
function listenTick() {
  if (!L.armed || !ac) return;
  const cur = L.get && L.get();
  if (cur) {
    if (cur.status === 'Hold' || /scrub/i.test(cur.status || '')) { stopSrc(); if (/scrub/i.test(cur.status || '')) return listenStop(); return; }
    if (Math.abs(cur.t0 - L.t0) > 1500) { L.t0 = cur.t0; if (L.src) stopSrc(); }   // the launch moved: re-time
  }
  const lead = LAUNCH_T0[L.mode], start = L.t0 - lead * 1000, now = Date.now();
  if (now > L.t0 + (46 - lead) * 1000) return listenStop();
  if (!L.src && now >= start - 1500) {
    const b = bufs.get('launch/' + L.mode + '.mp3'); if (!b) { get('launch/' + L.mode + '.mp3'); return; }
    wake(); const off = Math.max(0, (now - start) / 1000), at = ac.currentTime + Math.max(0, (start - now) / 1000);
    if (off >= b.duration - .5) return listenStop();
    L.src = play(b, launch, 1, { at, off }); L.startedFor = L.t0;
    L.src.s.addEventListener('ended', () => { if (L.src && L.startedFor === L.t0) { L.src = null; listenStop(); } });
    subs.forEach(f => f());
  }
}
function stopSrc() { if (!L.src || !ac) return; const { s, g } = L.src; L.src = null; const t = ac.currentTime; g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + .6); try { s.stop(t + .65); } catch { /* already stopped */ } subs.forEach(f => f()); }
export function listenStop(quiet = false) {
  if (!L.armed && !L.src) return;
  clearInterval(L.timer); stopSrc(); L.armed = false; L.id = ''; setSession('ambient'); sleepSoon();
  if (!quiet) subs.forEach(f => f());
}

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
  const unlock = () => { if (!ac) { build(); loadUi(); } else wake(); };
  window.addEventListener('pointerdown', (e: PointerEvent) => {
    unlock(); if (e.button !== 0) return;
    const el = target(e); pressed = el; if (!el) return;
    const k = el.getAttribute('data-snd') as Ui | null; uiSound(k && k !== 'press' ? k : 'press');
  }, { capture: true, passive: true });
  window.addEventListener('pointerup', () => { if (pressed) { if (!pressed.getAttribute('data-snd')) uiSound('release'); pressed = null; } }, { capture: true, passive: true });
  window.addEventListener('pointercancel', () => { pressed = null; }, { capture: true, passive: true });
  // hover: only where a real pointer hovers, once per control entered, and not while the page scrolls under a still pointer
  let hoverEl: Element | null = null, scrollAt = 0;
  const mark = () => { scrollAt = performance.now(); };
  window.addEventListener('wheel', mark, { capture: true, passive: true }); window.addEventListener('scroll', mark, { capture: true, passive: true });
  window.addEventListener('pointerover', (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    const el = (e.target as Element | null)?.closest?.(HOVER_SEL) || null; if (el === hoverEl) return; hoverEl = el;
    if (!el || performance.now() - scrollAt < 220 || (el as HTMLButtonElement).disabled || el.getAttribute('aria-disabled') === 'true' || el.closest('[data-hum="off"]')) return;
    hoverSound();
  }, { capture: true, passive: true });
  window.addEventListener('keydown', (e: KeyboardEvent) => {
    unlock(); if (e.repeat || (e.key !== 'Enter' && e.key !== ' ')) return;
    const el = target(e); if (el) { const k = el.getAttribute('data-snd') as Ui | null; uiSound(k && k !== 'press' ? k : 'press'); }
  }, { capture: true });
  window.addEventListener('keyup', (e: KeyboardEvent) => { if ((e.key === 'Enter' || e.key === ' ') && target(e) && !(target(e)!.getAttribute('data-snd'))) uiSound('release'); }, { capture: true });
  // iOS can leave a context silent after the app was in the background: rebuild it on return if it will not run
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !ac) return;
    const C = ac; C.resume().catch(() => {}).finally(() => { setTimeout(() => { if (ac === C && C.state !== 'running' && !L.src) { try { C.close(); } catch { /* fine */ } ac = null; } }, 400); });
  });
  (window as unknown as { __apogeeSound: unknown }).__apogeeSound = { settings, setSettings, uiSound, sting, listening, state: () => (ac ? ac.state : 'none'), buses: () => (ac ? { master: master.gain.value, ui: ui.gain.value, ev: ev.gain.value, launch: launch.gain.value } : null) };
}
