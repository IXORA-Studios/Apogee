// Launch day: the flight takes over. The drum (IXORA guide, Timeline v4): a fixed index, the flight rolls past;
// flat in the middle, curved at the ends (sine, 72°); engraved marks; events as slits; the event at the index lights
// green; the flown part of the foot seam is lit. The strip below shows the whole flight with a window on what the
// drum shows. Drag to jog; LIVE returns. Drawn on one canvas, only when the second changes or while dragging.
import { tail } from './outcome.js';
import { Component } from 'preact';
import { html } from '../proto/html.js';
// @ts-ignore
import { eventTitle, shortRocket } from './ics.mjs';
import { haptic, uiSound, listening, listenStart, listenStop, settings as sndS, setSettings as sndSet } from '../sound/engine';
import { launchById, scrubOf } from '../sky/launches';
import { sepTime, ENTRY } from './path.js';

const p2 = n => String(n).padStart(2, '0');
export const tStr = s => { const a = Math.abs(Math.round(s)), h = Math.floor(a / 3600), m = Math.floor(a % 3600 / 60), x = a % 60; return `T${s < 0 ? '−' : '+'}${h ? h + ':' : ''}${p2(m)}:${p2(x)}`; };
const DONE = new Set(['Success', 'Failure', 'Partial Failure']);

/** when a flight's published plan is over (ms): its last event and a quarter of an hour, and never under an hour.
 *  A ship that spends a day in orbit before it comes home keeps its flight open that long. */
export function planEnd(l) { const ev = (l && l.timeline) || [], last = ev.reduce((m, e) => Math.max(m, e[0]), 0); return Date.parse(l.net) + Math.max(3600, last + 900) * 1000; }
/** still inside its plan: launched, not failed, and the plan not yet over (Launch Library may call a flight a success
 *  long before its ship is home) */
export const inPlan = (l, now = Date.now()) => !!l && l.status !== 'Failure' && l.status !== 'Hold' && now >= Date.parse(l.net) && now < planEnd(l);
/** is this launch's day on? firm time, from 2 h before to the end of its plan (or In Flight within 2 h after T-0) */
export function launchDayOn(l, now = Date.now()) {
  if (!l) return false; const t = Date.parse(l.net), firm = l.prec === 'SEC' || l.prec === 'MIN';
  return (l.status === 'In Flight' && (now - t < 2 * 3600e3 || inPlan(l, now))) || (firm && (l.status === 'Go' || l.status === 'Hold') && t - now < 2 * 3600e3 && now - t < 3600e3) || (firm && inPlan(l, now) && l.status !== 'TBD' && l.status !== 'TBC') || (DONE.has(l.status) && now - t < 1800e3 && now - t > -60e3);
}

// ---- the drum, as on the guide's board "Timeline · the drum" (v4) ----
export const TH = 1.2566, SIN = Math.sin(TH), CH = 138;
export const Z = [[1, 10], [5, 30], [10, 60], [30, 300], [60, 600]]; // seconds per mark, seconds per labelled mark
export const SPEEDS = [1, 10, 60]; // replay: real time, ten times, a minute a second
export const GL = { tower: 'M5 21.5V3.5 M9 21.5V3.5 M5 3.5H9 M7 3.5V2 M5 7 9 10.5 5 14 9 17.5 5 21 M9 8.5H11V11.5H9 M11 9.3 16.5 7.6 M11 10.7 16.5 12.4 M3.5 21.5H10.5 M12 21.5V18.5H19V21.5', booster: 'M9 2.5H15V19.5H9Z M9 5H15 M9 7.5H5.5V11H9 M15 7.5H18.5V11H15 M9 19.5 8.2 21.4H15.8L15 19.5', catch: 'M4 21.5V3.5 M8 21.5V3.5 M4 3.5H8 M6 3.5V2 M4 7 8 10.5 4 14 8 17.5 4 21 M8 8.5H10V11.5H8 M10 10H11.5 M16.5 10H18.5 M11.5 4H16.5V17H11.5Z M11.5 6.5H16.5 M2.5 21.5H9.5 M11 21.5V19.5H17V21.5', ship: 'M9.5 10C9.5 6.2 10.6 3.7 12 2.5C13.4 3.7 14.5 6.2 14.5 10V19.5H9.5Z M9.7 8.2 8 9.8V11.6H9.5 M14.3 8.2 16 9.8V11.6H14.5 M9.5 14.8 7 17V20H9.5 M14.5 14.8 17 17V20H14.5 M11 19.5V21.3 M13 19.5V21.3' };
let PATHS = null;
export const glyphOf = (name, starship) => /catch/i.test(name) ? 'catch' : /lift ?off/i.test(name) ? 'tower'
  : /load|propellant|chill/i.test(name) ? null   // the countdown's tanking steps name a stage but are no stage's event
  : /meco|stage\s*\d?\s*sep|hot.?stag|boostback|booster|stage 1|first stage|^landing( burn)?$|entry burn/i.test(name) && !(starship && /^(landing|landing burn)$/i.test(name)) ? 'booster'
  : starship && /seco|relight|entry|splash|landing|ship|flip|orbit|insertion|deploy|payload|transonic|subsonic|seb-?\d/i.test(name) ? 'ship' : null;
const find = (ev, re, after = -1e9) => { const e = ev.find(x => x[0] > after && re.test(x[1])); return e ? e[0] : null; };
/** the flight's phases, read from the published event names */
export function phasesOf(ev, a, b, starship) {
  const sep = sepTime(ev), gone = find(ev, /^(ship|vehicle) lost/i, 0), seco = find(ev, /seco/i, sep ?? 0) ?? gone, ret = ev.filter(e => e[0] > (sep ?? 0) && /boostback|entry burn|landing|catch|booster (splash|lost|hits)/i.test(e[1]) && !(starship && e[0] > (seco ?? 1e9)));
  const P = [[a, 0, 'COUNTDOWN']]; let t = 0;
  if (sep != null) { P.push([0, sep, 'ASCENT']); t = sep; }
  if (seco != null && seco > t) { P.push([t, seco, ret.length ? (starship ? 'SHIP ASCENT · BOOSTER RETURN' : 'SECOND STAGE · BOOSTER RETURN') : 'SECOND STAGE']); t = seco; }
  if (starship) {
    // between cutoff and entry: in orbit when the plan inserts the ship into one, else a coast
    const en = find(ev, ENTRY, t), lb = find(ev, /landing burn|flip/i, en ?? t), cs = find(ev, /insertion|circulari[sz]/i, t) != null && (en ?? lb ?? b) > t + 3600 ? 'ORBIT' : 'COAST';
    if (en != null) { P.push([t, en, cs], [en, lb ?? b, 'ENTRY']); t = lb ?? b; } else if (lb != null && lb > t) { P.push([t, lb, cs]); t = lb; }
    if (lb != null) { P.push([lb, b, 'LANDING']); t = b; }
  }
  else { const dp = find(ev, /deploy|spacecraft sep|payload sep/i, t); if (dp != null && dp > t) { P.push([t, dp, 'COAST']); t = dp; } }
  if (t < b) P.push([t, b, t ? (starship ? 'COAST' : 'PAYLOAD') : 'ASCENT']);
  if (gone != null) return [...P.filter(p => p[0] < gone).map(p => [p[0], Math.min(p[1], gone), p[2]]), [gone, b, 'FLIGHT OVER']].filter(p => p[1] > p[0]);   // it ended there, whatever the plan said
  return P.filter(p => p[1] > p[0]);
}
/** the strip's collapsed scale: the countdown, then the flight with every long quiet stretch (over 20 minutes between
 *  events) squeezed, so a day in orbit leaves room for the climb and the return. Rows: [t0, t1, x0, x1, squeezed] */
function stripScale(ev, a, b) {
  const k = a < 0 ? .12 : 0, ts = [...new Set([0, ...ev.filter(e => e[0] > 0 && e[0] < b).map(e => e[0]), b])].sort((x, y) => x - y);
  const G = 1200, w = g => (g <= G ? g : G * (1 + Math.log(g / G) * .5));   // a long gap keeps a little of its length
  let segs = [], run = 0;
  for (let i = 0; i + 1 < ts.length; i++) { const g = ts[i + 1] - ts[i]; if (g > G) { const br = ts[i] + Math.min(120, g * .1); segs.push([ts[i], br, br - ts[i], false], [br, ts[i + 1], w(g) - (br - ts[i]), true]); } else segs.push([ts[i], ts[i + 1], g, false]); }
  // merge neighbouring unsqueezed rows
  segs = segs.reduce((o, s) => { const p = o[o.length - 1]; if (p && !p[3] && !s[3]) { p[1] = s[1]; p[2] += s[2]; } else o.push(s.slice()); return o; }, []);
  const tot = segs.reduce((n, s) => n + s[2], 0) || 1, out = [[a, 0, 0, k, false]]; let x = k;
  for (const s of segs) { const x1 = x + (1 - k) * s[2] / tot; out.push([s[0], s[1], x, x1, s[3]]); x = x1; }
  return out;
}
/** a rough altitude profile (the feed gives none): climbs to orbit by cutoff, comes down for entry */
function altAt(t, ev, starship) {
  if (t <= 0) return 0; const seco = find(ev, /seco/i, 0) ?? 540, ent = starship ? find(ev, ENTRY, seco) : null, end = ev.length ? ev[ev.length - 1][0] : seco;
  if (ent != null && t > ent) return Math.max(0, 1 - (t - ent) / Math.max(60, end - ent));
  return Math.min(1, 1 - Math.exp(-3 * t / seco));
}

export class Drum extends Component {
  constructor(p) { super(p); this.off = 0; this.mo = null; this.state = { z: 2, sw: 0, playing: false, sp: 1 }; this.zoomed = false; this.rp = false; }
  componentDidMount() {
    this.reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.ro = new ResizeObserver(() => { const w = this.ov ? this.ov.clientWidth : 0; if (w && w !== this.state.sw) this.setState({ sw: w }); this.draw(); });
    this.slot && this.ro.observe(this.slot);
    this._m = e => this.move(e); this._u = e => this.up(e);
    addEventListener('pointermove', this._m); addEventListener('pointerup', this._u); addEventListener('pointercancel', this._u);
    if (this.props.start != null) this.off = this.clampT(this.props.start) - this.met();   // carry on from where another drum left the flight
    this.draw(); document.fonts && document.fonts.ready.then(() => this.draw());
    if (this.props.autoplay) this.play();
    this.props.api && this.props.api(this);
  }
  componentDidUpdate() { this.draw(); }
  componentWillUnmount() { this.props.api && this.props.api(null); this.ro && this.ro.disconnect(); cancelAnimationFrame(this.raf); removeEventListener('pointermove', this._m); removeEventListener('pointerup', this._u); removeEventListener('pointercancel', this._u); }
  // ---- time ----
  met() { const m = (Date.now() - Date.parse(this.props.l.net)) / 1000; if (!this.props.preview) return m; const [a, b] = this.span(); return Math.max(a, Math.min(b, m)); } // preview: a launch far off (or long done) rests at the flight plan's ends
  ev() { return this.props.l.timeline || []; }
  span() { const ev = this.ev(); return [Math.min(ev.length ? ev[0][0] : -900, -600), Math.max(ev.length ? ev[ev.length - 1][0] + tail(this.props.l) : 600, 600)]; }
  get s() { return this.met() + this.off; }
  flown() { return this.rp ? this.s : this.met(); } // during a replay, what has been flown is what the drum has reached
  clampT(t) { const [a, b] = this.span(); return Math.max(a, Math.min(b, t)); }
  // ---- scale: flat in the middle, it only curves toward the ends (sine, 72°) ----
  W() { return this.cv ? this.cv.clientWidth : 0; }
  // the scale runs smoothly between the levels (k: points for a second); the marks are the finest that still stand 9 points apart
  lev() { const k = this.pps(), i = Z.findIndex(z => z[0] * k >= 9); return i < 0 ? Z.length - 1 : i; }
  spt() { return Z[this.lev()][0]; }
  pps() { return this.k || (this.k = 16 / Z[this.state.z][0]); }
  R() { return this.W() / 2 - 6; }
  half() { return this.R() * TH / SIN / this.pps(); }
  xOf(t) { let u = (t - this.s) / this.half(); if (Math.abs(u) > 1 + 1e-9) return null; u = Math.max(-1, Math.min(1, u)); return this.W() / 2 + this.R() * Math.sin(u * TH) / SIN; }
  tAt(x) { const q = Math.max(-1, Math.min(1, (x - this.W() / 2) / this.R() * SIN)); return this.s + Math.asin(q) / TH * this.half(); }
  seg() { const [a, b] = this.span(), ev = this.ev(), c = this.segC; if (c && c.ev === ev && c.a === a && c.b === b) return c.S; const S = stripScale(ev, a, b); this.segC = { ev, a, b, S }; return S; }
  ox(t) { const w = this.state.sw || 1; for (const [a, b, u, v] of this.seg()) if (t >= a && t <= b) return (u + (t - a) / (b - a) * (v - u)) * w; return t < this.span()[0] ? 0 : w; }
  otAt(x) { const f = x / (this.state.sw || 1), S = this.seg(); for (const [a, b, u, v] of S) if (f >= u && f <= v) return a + (f - u) / (v - u) * (b - a); for (const [a, , , v] of S) if (f < v) return a; return this.span()[1]; }
  lab(t) { return Math.abs(t) < .5 ? 'T0' : tStr(t).slice(1); }
  evAt(s, win) { const ev = this.ev(), st = /starship/i.test(this.props.l.rocket || ''); let k = -1, bd = 1e9; ev.forEach((e, i) => { const d = Math.abs(e[0] - s); if (d < bd || (d === bd && glyphOf(e[1], st) && !glyphOf(ev[k][1], st))) { bd = d; k = i; } }); return bd <= win ? k : -1; }   // a tie goes to the event with a glyph (Liftoff, not the slogan beside it)
  autoZoom() { // until you zoom, the drum shows the next event
    if (this.zoomed || !this.W()) return; const s = this.s, nx = this.ev().find(e => e[0] > s + .5); let z = 2;
    while (nx && z < Z.length - 1 && nx[0] - s > (this.R() * TH / SIN / (16 / Z[z][0])) * .8) z++;
    if (z !== this.state.z) { this.state.z = z; this.setState({ z }); this.run(); }
  }
  // ---- drawing: one canvas, only when something changed ----
  draw() {
    const cv = this.cv, l = this.props.l; if (!cv || !l) return;
    const Wd = this.W(); if (!Wd) return; this.autoZoom();
    const dpr = Math.min(2, devicePixelRatio || 1); if (cv.width !== Math.round(Wd * dpr)) { cv.width = Math.round(Wd * dpr); cv.height = CH * dpr; }
    const c = cv.getContext('2d'), dk = this.props.dark, s = this.s, spt = this.spt(), maj = Z[this.lev()][1], H = this.half(), CX = Wd / 2, ev = this.ev(), met = this.flown();
    const [A, B] = this.span(), starship = /starship/i.test(l.rocket || ''), INK = dk ? '236,232,223' : '29,32,33', GRV = dk ? '200,204,206' : '64,68,82';
    if (!PATHS) { PATHS = {}; for (const k in GL) PATHS[k] = new Path2D(GL[k]); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, Wd, CH);
    const ls = v => { if ('letterSpacing' in c) c.letterSpacing = v; };
    // hairline marks, engraved: a dark line with a white lip; labels on round times, squeezed by the curve
    const t0 = Math.max(A, Math.ceil((s - H) / spt) * spt), t1 = Math.min(B, s + H);
    c.font = '500 11px "Red Hat Mono", monospace'; c.textAlign = 'center'; ls('.6px');
    for (let t = t0; t <= t1 + 1e-6; t += spt) {
      const x = this.xOf(t); if (x == null) continue;
      const u = (t - s) / H, co = Math.cos(u * TH), a = .12 + .72 * Math.pow(co, 1.4);
      const big = Math.abs(t / maj - Math.round(t / maj)) < 1e-6, h = big ? 22 : 9, w = Math.max(.5, co);
      c.fillStyle = `rgba(${GRV},${(dk ? a * .8 : a).toFixed(3)})`; c.fillRect(x - w * .5, 14, w, h);
      c.fillStyle = dk ? `rgba(0,0,0,${(.6 * co).toFixed(3)})` : `rgba(255,255,255,${(.9 * co).toFixed(3)})`; c.fillRect(x + w * .5, 14, w * .8, h);
      if (big) { c.save(); c.setTransform(dpr * Math.max(co, .06), 0, 0, dpr, x * dpr, 52 * dpr); c.fillStyle = `rgba(${INK},${(.2 + .72 * co).toFixed(3)})`; c.fillText(this.lab(t), 0, 0); c.restore(); }
    }
    // the flight's ends: a double hairline where the markings stop
    for (const te of [A, B]) { const x = this.xOf(te); if (x != null) { c.fillStyle = `rgba(${GRV},.45)`; c.fillRect(x - 2, 10, 1, 118); c.fillRect(x + 1, 10, 1, 118); } }
    // what has been flown: a lit seam along the drum's foot (never past the real time)
    const xs = this.xOf(Math.max(A, s - H)), xp = Math.max(xs == null ? 0 : xs, 0), xm = met >= s ? CX : this.xOf(met), xe = xm == null ? (met > s ? CX : -1) : Math.min(CX, xm);
    if (met > A && xe - xp > 2) {
      c.fillStyle = '#0f1112'; c.fillRect(xp, 125, xe - xp, 3);
      const g = c.createLinearGradient(xp, 0, xe, 0); g.addColorStop(0, 'rgba(63,224,138,0)'); g.addColorStop(1, 'rgba(63,224,138,.55)');
      c.fillStyle = g; c.fillRect(xp, 122.5, xe - xp, 8); c.fillStyle = 'rgba(170,255,205,.9)'; c.fillRect(xp, 125, xe - xp, 1);
    }
    // phases: a faint name where each begins, riding just above the seam
    c.font = '500 9px "Red Hat Mono", monospace'; c.textAlign = 'left'; ls('1.6px');
    for (const [a, b, nm] of phasesOf(ev, A, B, starship)) {
      if (b < s - H || a > s + H) continue;
      const xa = this.xOf(Math.max(a, s - H)), xb = this.xOf(Math.min(b, s + H)); if (xa == null || xb == null) continue;
      const xl = Math.max(xa, 8), co = Math.cos(((a + b) / 2 - s) / H * TH);
      if (xb - xl < c.measureText(nm).width + 14) continue;
      if (a >= s - H) { c.fillStyle = `rgba(${GRV},.4)`; c.fillRect(xa, 116, 1, 12); }
      c.fillStyle = `rgba(${INK},${(.3 + .2 * Math.max(co, 0)).toFixed(3)})`; c.fillText(nm, xl + 6, 120);
    }
    // events: an engraved slit, glyph, name and time; the one at the index lights green.
    // Labels that would collide give way to the one nearer the index.
    const now = this.evAt(s, spt * .5), vis = [];
    ev.forEach((e, i) => { const x = this.xOf(e[0]); if (x != null) vis.push({ e, i, x, d: Math.abs(e[0] - s), g: glyphOf(e[1], starship) }); });
    c.font = '500 10.5px "Red Hat Mono", monospace'; ls('1.4px');
    vis.forEach(v => { v.co = Math.cos((v.e[0] - s) / H * TH); v.w = (c.measureText(v.e[1].toUpperCase()).width + (v.g ? 20 : 0) + 9) * v.co; });
    vis.slice().sort((a, b) => a.d - b.d || (b.g ? 1 : 0) - (a.g ? 1 : 0)).forEach((v, n, arr) => { v.show = v.x + v.w < Wd - 2 && !arr.slice(0, n).some(o => o.show && v.x < o.x + o.w + 10 && o.x < v.x + v.w + 10); });
    vis.forEach(v => {
      const e = v.e, x = v.x, co = v.co, on = v.i === now, past = e[0] < s - .5;
      c.fillStyle = on ? '#0f1112' : `rgba(${INK},${(.25 + .55 * co).toFixed(3)})`; c.fillRect(x - 1.5 * co, 74, 3 * co, 34);
      if (on) { c.fillStyle = 'rgba(63,224,138,.4)'; c.fillRect(x - 5, 70, 10, 42); c.fillStyle = 'rgba(170,255,205,1)'; c.fillRect(x - 1.5, 74, 1, 34); c.fillRect(x + .5, 74, 1, 34); }
      if (!v.show) return;
      c.save(); c.setTransform(dpr * Math.max(co, .06), 0, 0, dpr, (x + 9 * co) * dpr, 0);
      const col = on ? (dk ? '#8ff7bf' : '#157a47') : `rgba(${INK},${((past ? .5 : .3) + .45 * co).toFixed(3)})`; let tx = 0;
      if (v.g) { c.save(); c.translate(0, 79); c.scale(15 / 24, 15 / 24); c.strokeStyle = col; c.lineWidth = 2.2; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(PATHS[v.g]); c.restore(); tx = 20; }
      c.font = '500 10.5px "Red Hat Mono", monospace'; c.fillStyle = col; c.fillText(e[1].toUpperCase(), tx, 90);
      c.font = '400 9.5px "Red Hat Mono", monospace'; c.fillStyle = `rgba(${INK},${(.25 + .4 * co).toFixed(3)})`; c.fillText(this.lab(e[0]), tx, 104);
      c.restore();
    });
    ls('0px');
    this.readout(now);
    if (this.props.onTime && (this.lastT == null || Math.abs(this.lastT - s) > 1e-3)) { this.lastT = s; this.props.onTime(s); }
  }
  // the read-out above and the strip below are written straight to the page
  readout(now) {
    const s = this.s, ev = this.ev(), l = this.props.l, [A, B] = this.span(), live = Math.abs(this.off) < 1;
    if (this.rdP) { const ph = phasesOf(ev, A, B, /starship/i.test(l.rocket || '')).find(p => s >= p[0] && s < p[1]); this.rdP.textContent = now >= 0 ? ev[now][1].toUpperCase() : ph ? ph[2] : 'FLIGHT COMPLETE'; this.rdP.classList.toggle('on', now >= 0); }
    if (this.rdT && !this.skimming) { this.rdT.textContent = live ? '' : tStr(s).replace(/^T\+0?0:00$/, 'T0'); }
    if (this.slot) { this.slot.setAttribute('aria-valuenow', String(Math.round(s))); this.slot.setAttribute('aria-valuetext', tStr(s).replace('T−', 'T minus ').replace('T+', 'T plus ') + ', ' + (now >= 0 ? ev[now][1] : (this.rdP ? this.rdP.textContent.toLowerCase() : ''))); }
    const H = this.half(), a = this.ox(this.clampT(s - H)), b = this.ox(this.clampT(s + H)), n = this.ox(this.clampT(s)), m = this.ox(this.clampT(this.flown()));
    if (this.ovWin) { this.ovWin.style.left = (a - 3).toFixed(1) + 'px'; this.ovWin.style.width = (b - a + 6).toFixed(1) + 'px'; this.ovWin.firstChild.style.left = (n - a + 3).toFixed(1) + 'px'; }
    if (this.ovPast) this.ovPast.style.width = m.toFixed(1) + 'px';
  }
  setS(t, quiet) {
    t = this.clampT(t); const o = this.s, a = Math.min(o, t), b = Math.max(o, t);
    if (!quiet && b > a && this.ev().some(e => e[0] > a && e[0] <= b)) { haptic(8); uiSound('tick'); } // a detent (and a tick on Android) at each event
    this.off = t - this.met(); this.draw(); this.tell();
  }
  // ---- motion: inertia and eased jumps run in a frame loop only while something moves ----
  // a picture can come late, or carry a time from before the start: playing counts every second of it (up to 2 s, as after a sleeping tab), a glide only small steps
  run() { if (this.raf) return; let last = performance.now(); const f = now => { const dt = Math.max(0, (now - last) / 1000); last = Math.max(last, now); this.tick(Math.min(dt, this.mo && this.mo.k === 'play' ? 2 : .05)); const more = this.rescale(Math.min(dt, .05)); this.raf = this.mo || more ? requestAnimationFrame(f) : 0; }; this.raf = requestAnimationFrame(f); }
  /** the scale glides to its level; while a finger holds the drum it stands still, or the marks would slip away under it. True while there is more to do */
  rescale(dt) { const to = 16 / Z[this.state.z][0], k = this.pps(); if (this.drag) return true; if (k === to) return false; const d = Math.log(to / k); this.k = this.reduce || Math.abs(d) < .004 ? to : k * Math.exp(d * (1 - Math.exp(-dt * 3.2))); if (!this.mo) this.draw(); return true; }
  tick(dt) {
    const m = this.mo; if (!m) return; const [A, B] = this.span();
    if (m.k === 'play') { const n = this.s + dt * SPEEDS[this.state.sp]; if (n >= B) { this.setS(B); this.stopPlay(); } else this.setS(n); return; }
    if (m.k === 'free') { this.setS(this.s + m.v * dt); m.v *= Math.exp(-dt / m.tau); this.prism(Math.abs(m.v)); if (Math.abs(m.v) * this.pps() < 8 || this.s <= A || this.s >= B) { this.mo = null; this.prism(0); } }
    else { m.e += dt; const f = Math.min(1, m.e / m.d), q = 1 - Math.pow(1 - f, 3); this.setS(m.a + (m.b - m.a) * q); this.prism(Math.abs(m.b - m.a) / m.d * (1 - f)); if (f >= 1) { this.mo = null; this.prism(0); } }
  }
  prism(v) { const el = this.pz; if (!el || this.reduce) return; const k = Math.min(.7, Math.max(0, (v * this.pps() - 200) / 1600)).toFixed(2); if (k !== this.pk) { this.pk = k; el.style.opacity = k; } }
  // ---- replay: the flight plays forward from just before liftoff at the chosen speed; any touch on the drum takes over ----
  play = () => {
    if (this.props.onReplay && !this.state.playing) { this.props.onReplay(this.s); return; }   // the replay panel takes the flight over
    if (this.state.playing) { this.stopPlay(); return; }
    const [, B] = this.span(); let s = this.s; if (s >= B - 1 || s < -60) s = -10;
    this.rp = true; this.setS(s, true); this.mo = { k: 'play' }; this.setState({ playing: true }); this.run();
    this.props.onPlay && this.props.onPlay(true);
  };
  stopPlay() { if (this.mo && this.mo.k === 'play') this.mo = null; if (this.state.playing) { this.setState({ playing: false }); this.props.onPlay && this.props.onPlay(false); } }
  speed = () => { const sp = (this.state.sp + 1) % SPEEDS.length; this.setState({ sp }); this.props.onSpeed && this.props.onSpeed(SPEEDS[sp]); };
  goTo(t, d) { this.mo = { k: 'to', a: this.s, b: this.clampT(t), e: 0, d: d || .45 }; this.run(); }
  local(e) { const r = this.cv.getBoundingClientRect(); return e.clientX - r.left; }
  down = e => { if (e.button > 0) return; this.stopPlay(); this.mo = null; this.prism(0); this.drag = { x: this.local(e), t: performance.now(), v: 0 }; this.slot.classList.add('dr'); this.skim(null); try { this.slot.setPointerCapture(e.pointerId); } catch (x) {} };
  move(e) {
    if (!this.slot || !this.cv) return; const x = this.local(e);
    if (!this.drag) { if (e.pointerType === 'mouse' && this.slot.contains(e.target)) this.skim(x); return; }
    const now = performance.now(), dt = Math.max(1, now - this.drag.t) / 1000, ds = -(x - this.drag.x) / this.pps();
    this.drag.v = this.drag.v * .6 + (ds / dt) * .4; this.drag.x = x; this.drag.t = now; this.setS(this.s + ds); this.prism(Math.abs(this.drag.v));
  }
  up() {
    if (!this.drag) return; const v = performance.now() - this.drag.t > 80 ? 0 : this.drag.v; this.drag = null; this.slot.classList.remove('dr');
    const tau = this.reduce ? .15 : .32, end = this.s + v * tau, win = 26 / this.pps(); let tgt = null, bd = win;
    // plan the stop: if the spin would end near a visible event, land on it as part of the deceleration
    for (const ev of this.ev()) { if (Math.abs(ev[0] - this.s) > this.half()) continue; const d = Math.abs(ev[0] - end); if (d < bd) { bd = d; tgt = ev[0]; } }
    if (Math.abs(v) * this.pps() > 260) { if (tgt != null) { const d = Math.max(.18, Math.min(.9, Math.abs(tgt - this.s) / Math.max(1, Math.abs(v)) * 1.6)); this.mo = { k: 'to', a: this.s, b: tgt, e: 0, d }; } else this.mo = { k: 'free', v, tau }; this.run(); }
    else { const k = this.evAt(this.s, 6 / this.pps()); if (k >= 0) this.goTo(this.ev()[k][0], .18); else this.prism(0); }
  }
  wheel = e => { e.preventDefault(); if (e.ctrlKey || e.metaKey) { this.zoom(e.deltaY > 0 ? 1 : -1); return; } this.stopPlay(); this.mo = null; const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; this.setS(this.s + d / this.pps()); };
  skim(x) {
    const k = this.sk; if (!k) return; const W = this.W();
    if (x == null || x < 4 || x > W - 4) { k.style.opacity = '0'; this.skimming = false; this.readout(this.evAt(this.s, this.spt() * .5)); return; }
    k.style.left = (x + 6).toFixed(1) + 'px'; k.style.opacity = '1'; this.skimming = true;
    if (this.rdT) this.rdT.textContent = tStr(this.clampT(this.tAt(x))).replace(/^T\+0?0:00$/, 'T0');
  }
  ovDown = e => {
    if (e.button > 0) return; const r = this.ov.getBoundingClientRect(), X = ev => ev.clientX - r.left, x = X(e);
    if (e.target === this.ovWin || e.target.parentElement === this.ovWin) {
      const off = this.otAt(x) - this.s; e.preventDefault();
      const mv = ev => { this.mo = null; this.setS(this.otAt(Math.max(0, Math.min(r.width, X(ev)))) - off); };
      const upf = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', upf); };
      addEventListener('pointermove', mv); addEventListener('pointerup', upf);
    } else this.goTo(this.otAt(x), .5);
  };
  zoom(dir) { const z = Math.max(0, Math.min(Z.length - 1, this.state.z + dir)); this.zoomed = true; if (z === this.state.z) return; this.state.z = z; this.setState({ z }); this.run(); }
  key = e => {
    const s = this.s, spt = this.spt(), maj = Z[this.lev()][1], ev = this.ev(), [A, B] = this.span(), k = e.key; let n = null;
    if (k === 'ArrowRight' || k === 'ArrowUp') n = s + (e.shiftKey ? maj : spt); else if (k === 'ArrowLeft' || k === 'ArrowDown') n = s - (e.shiftKey ? maj : spt);
    else if (k === 'PageUp') n = s + 600; else if (k === 'PageDown') n = s - 600; else if (k === 'Home') n = A; else if (k === 'End') n = B;
    else if (k === 'n' || k === 'N') { const x = ev.find(v => v[0] > s + .5); if (x) { e.preventDefault(); this.goTo(x[0], .4); } return; }
    else if (k === 'p' || k === 'P') { const x = [...ev].reverse().find(v => v[0] < s - .5); if (x) { e.preventDefault(); this.goTo(x[0], .4); } return; }
    else if (this.props.replay && (k === ' ' || k === 'k' || k === 'K')) { e.preventDefault(); this.play(); return; }
    else if (k === 'l' || k === 'L' || k === ' ') { e.preventDefault(); this.live(); return; }
    else if (k === '+' || k === '=') { this.zoom(-1); return; } else if (k === '-') { this.zoom(1); return; }
    if (n != null) { e.preventDefault(); this.stopPlay(); this.mo = null; this.setS(Math.round(n / spt) * spt); }
  };
  tell() { const away = Math.abs(this.off) >= 1; if (away !== this.away) { this.away = away; this.props.onScrub && this.props.onScrub(away ? this.off : 0); } }
  live() { this.mo = null; if (Math.abs(this.off) > 1) this.goTo(this.met(), .45); else { this.off = 0; this.draw(); this.tell(); } setTimeout(() => { if (!this.mo) { this.off = 0; this.draw(); this.tell(); } }, 520); }
  render() {
    const l = this.props.l, ev = l.timeline || [], sw = this.state.sw, [A, B] = this.span(), starship = /starship/i.test(l.rocket || ''), zs = Z[this.state.z][0];
    // the strip: the whole flight on a collapsed scale, drawn as Skyline fins whose heights follow the altitude
    let fins = null, ticks = '', brk = '', labs = [];
    if (sw) {
      const n = Math.floor(sw / 8.2), S = this.seg();
      fins = Array.from({ length: n }, (_, i) => { const x = 2 + i * 8.2, h = 3 + 22 * altAt(this.otAt(x + 1), ev, starship); return [x, h]; });
      ticks = ev.map(e => `M${this.ox(e[0]).toFixed(1)} 0 V5`).join(' ');
      brk = S.filter(r => r[4]).map(r => { const bx = (r[2] + r[3]) / 2 * sw; return `M${(bx - 1).toFixed(1)} 3 l-3 28 M${(bx + 5).toFixed(1)} 3 l-3 28`; }).join(' ');
      const cand = [A, 0, 300, 600, 1200, 1800, 3600, 5400, 7200, 3 * 3600, 6 * 3600, 12 * 3600, 18 * 3600].filter(t => t >= A && t < B - 60).concat([B]); let lastX = -1e9;
      for (const t of cand) { const x = this.ox(t); if (x - lastX >= 46 || t === B) { if (t === B && x - lastX < 46) labs.pop(); labs.push([t, x]); lastX = x; } }
    }
    const fin = col => html`<svg width=${sw} height="34" aria-hidden="true">${fins && fins.map(([x, h]) => html`<rect x=${x.toFixed(1)} y=${(30 - h).toFixed(1)} width="2" height=${h.toFixed(1)} rx="1" fill=${col} />`)}</svg>`;
    const lt = t => t === 0 ? 'T0' : t >= 7200 ? '+' + Math.round(t / 3600) + (t === B ? ' H' : 'H') : (t < 0 ? 'T−' : '+') + Math.round(Math.abs(t) / 60) + (t === B ? ' MIN' : '');
    return html`<div class="ldrum">
      <div class="ldro"><span class="ldrt mono" ref=${n => (this.rdT = n)}></span><span class="ldrp mono" ref=${n => (this.rdP = n)}></span><span class="ldctl">
        ${this.props.replay ? html`<button class="zk raised ${this.state.playing ? 'zon' : ''}" data-lit="1" aria-pressed=${this.state.playing ? 'true' : 'false'} aria-label=${this.state.playing ? 'Pause the replay' : 'Replay the flight'} data-tip=${this.state.playing ? 'Pause' : 'Replay the flight'} onClick=${this.play}><svg aria-hidden="true"><use href=${this.state.playing ? '#ic-pause' : '#ic-replay'}></use></svg></button><button class="zk zsp raised mono" data-lit="1" aria-label=${'Replay speed: ' + SPEEDS[this.state.sp] + ' times'} data-tip="Replay speed" onClick=${this.speed}>${SPEEDS[this.state.sp]}×</button>` : null}
        <button class="zk raised" data-lit="1" aria-label="Zoom out" disabled=${this.state.z === Z.length - 1} onClick=${() => this.zoom(1)}><svg aria-hidden="true"><use href="#ic-minus"></use></svg></button>
        <span class="zl mono" aria-live="polite">${zs < 60 ? zs + ' S' : zs / 60 + ' MIN'} / MARK</span>
        <button class="zk raised" data-lit="1" aria-label="Zoom in" disabled=${this.state.z === 0} onClick=${() => this.zoom(-1)}><svg aria-hidden="true"><use href="#ic-plus"></use></svg></button></span></div>
      <div class="ldslot" ref=${n => (this.slot = n)} tabindex="0" role="slider" aria-label="Flight time. Arrows step, Shift for bigger steps, N and P for events, L for live, plus and minus zoom." aria-valuemin=${A} aria-valuemax=${B} onPointerDown=${this.down} onPointerLeave=${() => !this.drag && this.skim(null)} onWheel=${this.wheel} onKeyDown=${this.key}>
        <div class="lddrum"><canvas ref=${n => (this.cv = n)}></canvas></div>
        <i class="ldskim" ref=${n => (this.sk = n)}></i>
        <div class="ldidx" aria-hidden="true"><i class="pz" ref=${n => (this.pz = n)}></i><i class="ln"></i><i class="nt a"></i><i class="nt b"></i></div>
      </div>
      <div class="ldov" ref=${n => (this.ov = n)} onPointerDown=${this.ovDown}>
        ${fin(this.props.dark ? 'rgba(200,204,206,.3)' : 'rgba(64,68,82,.32)')}
        <svg class="ldovs" width=${sw} height="34" aria-hidden="true"><path d=${ticks} stroke=${this.props.dark ? 'rgba(236,232,223,.5)' : 'rgba(29,32,33,.5)'} stroke-width="1.2" /><path d=${brk} stroke=${this.props.dark ? 'rgba(200,204,206,.45)' : 'rgba(64,68,82,.45)'} stroke-width="1" /></svg>
        <div class="ldovpast" ref=${n => (this.ovPast = n)}>${fin('#2fbf78')}</div>
        <div class="ldovwin" ref=${n => (this.ovWin = n)}><i class="ldovnow"></i></div>
      </div>
      <div class="ldovl">${labs.map(([t, x], i) => html`<span class="mono" style=${`left:${x.toFixed(1)}px;transform:translateX(${i === 0 ? '0' : i === labs.length - 1 ? '-100%' : '-50%'})`}>${lt(t)}</span>`)}</div>
    </div>`;
  }
}

/** the takeover card: countdown or mission time, what's next, the drum, webcast */
export class LaunchDay extends Component {
  state = { off: 0 };
  render() {
    const { l, dark, onOpen, onPath, onHide } = this.props, t = Date.parse(l.net), met = (Date.now() - t) / 1000, ev = l.timeline || [];
    const nx = ev.find(e => e[0] > met), last = [...ev].reverse().find(e => e[0] <= met), vid = (l.vids || [])[0], hold = l.status === 'Hold' && !scrubOf(l), done = DONE.has(l.status) && !(l.status !== 'Failure' && inPlan(l) && nx);   // a ship still on its way home keeps the clock
    const lis = listening(), mine = lis && lis.id === l.id, canListen = !done && met < 33 && typeof AudioContext !== 'undefined';
    const listen = () => {
      if (mine) return listenStop();
      if (!sndS().on) sndSet({ on: true });   // asking to listen is the consent
      const ok = listenStart(l.id, () => { const x = launchById(l.id); return x ? { t0: Date.parse(x.net), status: x.status, scrub: !!scrubOf(x) } : null; });
      if (!ok && this.props.say) this.props.say('Too late to listen to this one');
    };
    const big = hold ? 'HOLD' : done ? (l.status === 'Success' ? 'Success' : l.status === 'Failure' ? 'Failure' : 'Partial failure') : tStr(met).replace(/^T[−+]/, '');
    return html`<div class="lday1"><span class="vh" aria-live="polite">${hold ? 'Hold' : done ? big : met >= 0 ? 'Liftoff' : ''}</span>
      <div class="mono" style="display:flex;align-items:center;gap:8px"><span class="seam ${hold ? 'amb' : done ? (l.status === 'Success' ? 'pearl' : 'rose') : 'lit'}" style="width:4px;height:14px"></span>Launch day · ${shortRocket(l.rocket) || l.provider}</div>
      <div class="ldtitle">${eventTitle(l)}</div>
      <div class="ldclock ${hold ? 'amb' : ''}"><span class="ldt">${hold || done ? '' : met < 0 ? 'T−' : 'T+'}</span>${big}</div>
      <div class="ldnext">${hold ? 'Holding. The count resumes when the team sets a new time.' : done ? (l.failreason || 'The flight is over.') : nx ? html`Next: <b>${nx[1]}</b> in ${tStr(nx[0] - met).replace(/^T[−+]/, '')}${last ? html` · last: ${last[1]}` : null}` : met < 0 ? 'Counting down to liftoff' : 'Flight plan complete'}${this.state.off ? html` · <button class="ldlive" onClick=${() => { this.drum && this.drum.live(); }}>Back to live</button>` : null}</div>
      ${ev.length ? html`<${Drum} l=${l} dark=${dark} ref=${c => (this.drum = c)} onScrub=${o => this.setState({ off: Math.round(o) })} />` : html`<div class="lemd" style="margin:10px 0">No published flight plan for this launch: Apogee follows the countdown and the outcome.</div>`}
      <div class="lacts" style="margin-top:12px">
        ${vid ? html`<span class="pfloor"><a class="raised key" data-lit="1" href=${vid.url} target="_blank" rel="noopener" onClick=${() => listenStop()}><svg width="18" height="18" aria-hidden="true" style="margin:-3px 6px -3px -4px;vertical-align:middle"><use href="#ic-play"></use></svg>${vid.live || l.live ? 'Watch live' : 'Webcast'}</a></span>` : null}
        ${canListen ? html`<button class="raised key lsec ${mine ? 'llis' : ''}" data-lit="1" aria-pressed=${mine ? 'true' : 'false'} onClick=${listen}><svg width="18" height="18" aria-hidden="true"><use href="#ic-sound"></use></svg>${mine ? (lis.playing ? 'Stop listening' : 'Listening · from T−12 s') : 'Listen'}</button>` : null}
        ${onOpen ? html`<button class="raised key lsec" data-lit="1" onClick=${onOpen}>Flight details</button>` : null}
        ${onPath ? html`<button class="raised key lsec" data-lit="1" onClick=${onPath}><svg width="18" height="18" aria-hidden="true"><use href="#ic-globe"></use></svg>Path</button>` : null}
        ${onHide ? html`<button class="lquiet" style="margin:0;color:var(--ink2)" onClick=${onHide}>Hide for now</button>` : null}
      </div>
      <div class="mono lsrc" style="padding-top:8px">The plan as published; the flight itself may differ</div>
    </div>`;
  }
}
