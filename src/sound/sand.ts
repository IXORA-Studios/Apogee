// The globe's sand: a procedural voice that tells the same story as the particles, on the same clock.
// "Sand" was picked on the listening board (v11). Research: apogee/globe-sound-research.md.
//
// We hear a cloud by its statistics, not its particles (McDermott & Simoncelli 2011), and many colliding particles
// are modelled as a Poisson stream of tiny filtered-noise bursts whose rate follows how many are moving and how fast
// (Cook's PhISEM). So the voice mirrors the particle shader's timing with a few hundred virtual points:
//   a point lifts at tS = spread·.9·liftT + sd·.22 (patches everywhere at once) and lands at
//   tL = dur + spread·(.08 + .92·hr) + sd·.22 (from the centre out to the limb); the surface prints between
//   .11 + spread·.5 + .15·dur and .11 + spread·.5 + .92·dur.
// Loading:   silence → a far, dull hiss gathers → it rushes in, brighter and denser as the points close → lock ticks
//            spread from the centre to the limb → the planet prints under a low hush → the last grains settle on a soft seat → silence.
// Material:  the old surface crumbles in patches → the sand swirls once round the planet (a wind that pans with the lap)
//            → it settles from the centre out, ticks widening → the new surface prints → silence.
// A re-pick mid-flight is a gust, never a restart. Nothing loops, nothing plays at rest or with reduced motion.
import { eventsHost, onSound, settings } from './engine';

type Ga = { kind: number; t0: number; spread: number; dur: number; lowPower?: boolean };
interface Bank { grains: AudioBuffer[]; crumbs: AudioBuffer[]; ticks: AudioBuffer[]; noise: AudioBuffer; C: AudioContext }
let bank: Bank | null = null;
let ecoBat = false;
try { (navigator as unknown as { getBattery?: () => Promise<{ charging: boolean; level: number; addEventListener: (e: string, f: () => void) => void }> }).getBattery?.().then(b => { const f = () => { ecoBat = !b.charging && b.level <= .2; }; f(); b.addEventListener('levelchange', f); b.addEventListener('chargingchange', f); }); } catch { /* fine */ }
export function lowPower(): boolean {
  try {
    const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
    return ecoBat || (n.hardwareConcurrency || 8) <= 4 || (n.deviceMemory || 8) <= 4 || !!n.connection?.saveData;
  } catch { return ecoBat; }
}

// ---------- the grain bank: built once per audio context, in a few milliseconds ----------
function bandGrain(C: AudioContext, f: number, q: number, len: number, crackle = 0): AudioBuffer {
  const sr = C.sampleRate, n = Math.max(16, Math.round(len * sr)), b = C.createBuffer(1, n, sr), d = b.getChannelData(0);
  const w = 2 * Math.PI * f / sr, al = Math.sin(w) / (2 * q), a0 = 1 + al, b0 = al / a0, a1 = -2 * Math.cos(w) / a0, a2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, e2 = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr, env = Math.min(1, t / .0007) * Math.exp(-t / (len * .32));
    let x = (Math.random() * 2 - 1) * env; if (crackle && Math.random() < crackle / sr) x += (Math.random() < .5 ? -1 : 1) * 3 * env;
    const y = b0 * x - b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; d[i] = y; e2 += y * y;
  }
  const g = .25 / Math.sqrt(e2 / n + 1e-9); for (let i = 0; i < n; i++) d[i] *= g;   // equal loudness across the bank
  return b;
}
function getBank(C: AudioContext): Bank {
  if (bank && bank.C === C) return bank;
  const grains: AudioBuffer[] = [], crumbs: AudioBuffer[] = [], ticks: AudioBuffer[] = [];
  for (let i = 0; i < 24; i++) grains.push(bandGrain(C, 380 * Math.pow(4300 / 380, i / 23), 1.1, .004 + .012 * Math.random()));   // sorted dull → bright
  for (let i = 0; i < 8; i++) crumbs.push(bandGrain(C, 260 + 640 * Math.random(), .8, .02 + .025 * Math.random(), 260));
  for (let i = 0; i < 6; i++) ticks.push(bandGrain(C, 2200 + 1400 * Math.random(), 2.6, .0035 + .002 * Math.random()));
  const sr = C.sampleRate, noise = C.createBuffer(1, sr * 2, sr), nd = noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  return (bank = { grains, crumbs, ticks, noise, C });
}

// ---------- the virtual points: the shader's own timing ----------
const smooth = (x: number) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const PTS = Array.from({ length: 420 }, () => {
  const hr = Math.sqrt(Math.random()), th = Math.random() * Math.PI * 2, n = (Math.random() + Math.random()) / 2;
  return { hr, th, lift: smooth((n - .2) / .6), sd: Math.random() };
});
function stats(kind: number, sp: number, du: number, tt: number) {
  let fly = 0, vs = 0, near = 0, lap = 0, lands = 0, lifts = 0; const live: [number, number, number][] = [];
  for (const p of PTS) {
    const tS = sp * .9 * p.lift + p.sd * .22, tL = du + sp * (.08 + .92 * p.hr) + p.sd * .22;   // exactly the particle shader's
    if (tS >= tt && tS < tt + .025) lifts++; if (tL >= tt && tL < tt + .025) lands++;
    if (tt < tS || tt >= tL) continue;
    const s = (tt - tS) / (tL - tS), e = smooth(s), v = 6 * s * (1 - s); fly++; vs += v;
    let x: number;
    if (kind === 0) { const a = p.th + (1 - e) * 2.4, r = p.hr * e + 2.2 * (1 - e); x = r * Math.cos(a) / 1.8; near += e; }
    else { const a = p.th + 2 * Math.PI * e * .85; x = p.hr * (1 + .3 * Math.sin(Math.PI * s)) * Math.cos(a); lap += e; }
    live.push([Math.max(-1, Math.min(1, x)), v, e]);
  }
  const n = PTS.length;
  return { fly: fly / n, speed: fly ? vs / fly / 1.5 : 0, near: fly ? near / fly : 0, lap: fly ? lap / fly : 0, lands, lifts, live };
}

// ---------- one performance ----------
const MAX_GUST_VOICES = 2;
interface GustVoice { s: AudioBufferSourceNode; g: GainNode; end: number }
interface Run { C: AudioContext; out: GainNode; tone: BiquadFilterNode; lanes: GainNode[]; at: number; end: number; next: number; timer: number; kind: number; sp: number; du: number; gusts: number[]; gustVoices: GustVoice[]; cap: number; printed: boolean; nodes: AudioScheduledSourceNode[] }
let run: Run | null = null;

onSound(() => { const s = settings(); if (!s.on || !s.events) stop(0); });

export function globeSand(ga: Ga | null, low?: boolean) {
  stop(.15); if (!ga) return;
  const sp = ga.spread, du = ga.dur, total = sp + .22 + du + .75, H = eventsHost(total + 1); if (!H) return;
  const { C, bus } = H, B = getBank(C), at = C.currentTime + (ga.t0 - performance.now()) / 1000, end = at + total;
  const out = C.createGain(), tone = C.createBiquadFilter(); tone.type = 'lowpass'; tone.Q.value = .5; tone.connect(out); out.connect(bus);
  out.gain.setValueAtTime(ga.kind === 0 ? .8 : 1, Math.max(C.currentTime, at)); out.gain.setValueAtTime(out.gain.value, end - .35); out.gain.linearRampToValueAtTime(0, end);
  // four fixed pan lanes, so a grain costs two nodes, not four
  const lanes = [-.8, -.3, .3, .8].map(p => { const g = C.createGain(), pn = C.createStereoPanner(); pn.pan.value = p; g.connect(pn); pn.connect(tone); return g; });
  const lp = low ?? ga.lowPower ?? lowPower();
  const cores = navigator.hardwareConcurrency || 4, cap = lp ? 220 : (cores >= 8 ? 620 : cores >= 4 ? 460 : 300);
  run = { C, out, tone, lanes, at, end, next: Math.max(at, C.currentTime), timer: 0, kind: ga.kind, sp, du, gusts: [], gustVoices: [], cap, printed: false, nodes: [] };
  continuous(run, B);
  run.timer = window.setInterval(tick, 25); tick();
}
export function globeSandSteer() {   // a new pick while the sand is in the air: a gust, the swirl carries on
  if (!run) return; const R = run, t = R.C.currentTime;
  R.gustVoices = R.gustVoices.filter(v => v.end > t);
  if (R.gustVoices.length >= MAX_GUST_VOICES) return;
  R.gusts.push(t - R.at);
  if (R.gusts.length > 8) R.gusts.splice(0, R.gusts.length - 8);
  const g = R.C.createGain(), s = R.C.createBufferSource(), f = R.C.createBiquadFilter(), pn = R.C.createStereoPanner();
  s.buffer = getBank(R.C).noise; s.loop = true; f.type = 'bandpass'; f.Q.value = .8; f.frequency.setValueAtTime(700, t); f.frequency.linearRampToValueAtTime(1500, t + .25); f.frequency.linearRampToValueAtTime(600, t + .9);
  pn.pan.setValueAtTime(-.6, t); pn.pan.linearRampToValueAtTime(.6, t + .9);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.09, t + .18); g.gain.linearRampToValueAtTime(0, t + .95);
  s.connect(f); f.connect(pn); pn.connect(g); g.connect(R.out); s.start(t, Math.random()); s.stop(t + 1); R.nodes.push(s);
  const gv: GustVoice = { s, g, end: t + 1 };
  R.gustVoices.push(gv);
  s.onended = () => { try { g.disconnect(); } catch { /* fine */ } R.gustVoices = R.gustVoices.filter(v => v !== gv); };
  eventsHost(1.6);
}
export function globeSandStop() { stop(.2); }
function stop(fade: number) {
  if (!run) return; const R = run; run = null; clearInterval(R.timer); R.gustVoices = [];
  const t = R.C.currentTime; R.out.gain.cancelScheduledValues(t); R.out.gain.setValueAtTime(R.out.gain.value, t);
  if (fade > 0) R.out.gain.linearRampToValueAtTime(0, t + fade); else R.out.gain.setValueAtTime(0, t);
  R.nodes.forEach(n => { try { n.stop(t + fade + (fade > 0 ? .02 : 0)); } catch { /* already done */ } });
  if (fade > 0) setTimeout(() => { try { R.out.disconnect(); } catch { /* fine */ } }, (fade + .2) * 1000);
  else { try { R.out.disconnect(); } catch { /* fine */ } }
}

// the continuous layers, drawn once from the statistics: the tone (brightness), the wind body and the low weight
function continuous(R: Run, B: Bank) {
  const C = R.C, total = R.end - R.at, k = 40, n = Math.ceil(total * k) + 1;
  const cut = new Float32Array(n), wg = new Float32Array(n), wf = new Float32Array(n), wp = new Float32Array(n), low = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const S = stats(R.kind, R.sp, R.du, i / k), act = S.fly * (.35 + .65 * Math.min(1, S.speed));
    // closer and faster is brighter (spectral distance cue); the change swirls brighter at mid-lap
    cut[i] = R.kind === 0 ? 700 + 4800 * Math.pow(S.near, 1.6) * Math.min(1, .3 + S.speed) : 1100 + 3600 * Math.min(1, S.speed) * Math.sin(Math.PI * Math.min(1, S.lap));
    wg[i] = (R.kind === 0 ? .05 : .15) * Math.pow(act, 1.6);   // the swirl's wind swells to its peak mid-lap
    wf[i] = R.kind === 0 ? 350 + 900 * S.near : 420 + 1100 * Math.min(1, S.speed);
    wp[i] = R.kind === 0 ? -.5 + S.near * .5 : .75 * Math.sin(2 * Math.PI * S.lap * .85) * Math.min(1, S.fly * 3);   // the wind goes round with the lap
    low[i] = (R.kind === 0 ? .05 : .09) * Math.pow(act, 1.8);
  }
  const t0 = R.at, dur = (n - 1) / k, now = C.currentTime;
  const curve = (p: AudioParam, a: Float32Array) => { if (t0 >= now) p.setValueCurveAtTime(a, t0, dur); else { const skip = Math.min(n - 2, Math.ceil((now - t0) * k)); p.setValueCurveAtTime(a.slice(skip), now, Math.max(.05, dur - skip / k)); } };
  curve(R.tone.frequency, cut);
  const ws = C.createBufferSource(), wfil = C.createBiquadFilter(), wpan = C.createStereoPanner(), wgain = C.createGain();
  ws.buffer = B.noise; ws.loop = true; wfil.type = 'bandpass'; wfil.Q.value = .7; curve(wfil.frequency, wf); curve(wpan.pan, wp); curve(wgain.gain, wg);
  ws.connect(wfil); wfil.connect(wpan); wpan.connect(wgain); wgain.connect(R.out);
  const ls = C.createBufferSource(), lfil = C.createBiquadFilter(), lgain = C.createGain();
  ls.buffer = B.noise; ls.loop = true; lfil.type = 'lowpass'; lfil.frequency.value = 140; curve(lgain.gain, low);
  ls.connect(lfil); lfil.connect(lgain); lgain.connect(R.out);
  const st = Math.max(now, t0); ws.start(st, Math.random()); ls.start(st, Math.random()); ws.stop(R.end + .05); ls.stop(R.end + .05); R.nodes.push(ws, ls);
}

function play(R: Run, buf: AudioBuffer, t: number, g: number, pan: number) {
  const s = R.C.createBufferSource(), gg = R.C.createGain(); s.buffer = buf; s.playbackRate.value = .9 + .2 * Math.random(); gg.gain.value = g;
  s.connect(gg); gg.connect(R.lanes[Math.max(0, Math.min(3, Math.floor((pan + 1) * 2)))]); s.start(t); s.onended = () => gg.disconnect();
}
function tick() {
  const R = run; if (!R) return; const B = getBank(R.C), now = R.C.currentTime, dt = .025;
  if (now > R.end + .2) { const r = R; run = null; clearInterval(r.timer); setTimeout(() => { try { r.out.disconnect(); } catch { /* fine */ } }, 400); return; }
  if (R.next < now) R.next = now;   // skip missed slices instead of scheduling a burst in the past
  while (R.next < Math.min(R.end, now + .35)) {   // the timeline is fixed, so schedule well ahead: a busy frame never makes a gap
    const t = R.next, tt = t - R.at, S = stats(R.kind, R.sp, R.du, tt), gust = R.gusts.some(g => tt > g && tt < g + .6) ? 1.6 : 1;
    // the flow: a Poisson stream; denser with more points moving and faster, capped for the device
    const act = S.fly * (.15 + .85 * Math.min(1, S.speed)), rate = Math.min(R.cap, 430 * act * gust), n = rate * dt;   // below the cap at the peak, so the arc survives
    for (let i = 0; i < Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); i++) {
      const [x, v, e] = S.live[Math.floor(Math.random() * S.live.length)] || [0, 0, 0];
      const bright = R.kind === 0 ? .25 + .75 * e * Math.min(1, v / 1.3) : .3 + .7 * Math.min(1, v / 1.2);
      const k = Math.max(0, Math.min(23, Math.round(bright * 23 + (Math.random() - .5) * 8)));
      play(R, B.grains[k], t + Math.random() * dt, (.04 + .04 * Math.random()) * (R.kind === 0 ? (.45 + .75 * Math.min(1, v / 1.3)) * (.8 + .5 * e) : .25 + 1.1 * Math.pow(Math.min(1, act * 1.15), 1.5)), x);   // faster grains hit harder (PhISEM: energy)
    }
    // the old surface crumbling as its points lift (material change only)
    if (R.kind !== 0) for (let i = 0; i < Math.min(3, S.lifts); i++) if (Math.random() < .55) play(R, B.crumbs[Math.floor(Math.random() * B.crumbs.length)], t + Math.random() * dt, .028 + .022 * Math.random(), Math.random() * 1.6 - .8);   // the opening: a crumble, kept under the swirl it starts
    // locks: centre first, then out to the limb, so the ticks widen; merged when they crowd
    for (let i = 0; i < Math.min(2, S.lands); i++) if (Math.random() < .7) { const w = Math.min(1, tt / (R.du + R.sp)); play(R, B.ticks[Math.floor(Math.random() * B.ticks.length)], t + Math.random() * dt, .06 + .03 * Math.random(), (Math.random() * 2 - 1) * (.2 + .8 * w)); }
    // the planet prints: a low hush that settles as the front completes, and a soft seat
    const printEnd = .11 + R.sp * .5 + .92 * R.du, lastLand = R.du + R.sp + .17;
    if (!R.printed && tt >= printEnd - .55) { R.printed = true; hush(R, B, t, printEnd - tt, lastLand - tt); }
    R.next += dt;
  }
}
function hush(R: Run, B: Bank, t: number, toEnd: number, toLast: number) {
  const C = R.C, s = C.createBufferSource(), f = C.createBiquadFilter(), g = C.createGain(), d = Math.max(.3, toLast) + .35;   // from the front closing to the last grain at rest
  s.buffer = B.noise; f.type = 'lowpass'; f.Q.value = .6; f.frequency.setValueAtTime(1900, t); f.frequency.exponentialRampToValueAtTime(260, t + d);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.07, t + .12); g.gain.setTargetAtTime(0, t + d * .55, d * .25);
  s.connect(f); f.connect(g); g.connect(R.out); s.start(t, Math.random()); s.stop(t + d + .6); R.nodes.push(s);
  // the seat: a dull, low pressure, felt more than heard, as the last grains come to rest
  // (low-passed air, no pitch, so it never "boings")
  const seat = t + Math.max(0, toLast), o = C.createBufferSource(), of = C.createBiquadFilter(), og = C.createGain(); o.buffer = B.noise; of.type = 'lowpass'; of.frequency.value = 110; of.Q.value = .7;
  og.gain.setValueAtTime(0, seat); og.gain.linearRampToValueAtTime(.32, seat + .015); og.gain.setTargetAtTime(0, seat + .03, .11); o.connect(of); of.connect(og); og.connect(R.out); o.start(seat, Math.random()); o.stop(seat + .9); R.nodes.push(o);
}
