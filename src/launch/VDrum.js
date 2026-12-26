// The drum stood upright, for the replay panel (Replay option R1's drum): the same drum as the launch card's — a fixed
// index, the flight rolling past, flat in the middle and curved toward the ends (sine, 72°), engraved marks, the
// event at the index lit green — turned so time runs down the panel. The events read beside the drum, squeezed by
// its curve. All the timing, jogging, inertia, keys and replay come from Drum; only the drawing and the axis differ.
import { html } from '../proto/html.js';
import { Drum, TH, SIN, Z, GL, glyphOf } from './LaunchDay.js';

let PATHS = null;
const DW = 58;   // the drum's width; the events read to its right

export class VDrum extends Drum {
  constructor(p) {
    super(p);
    // the arrows follow the drum: down runs the flight forward
    const k0 = this.key, map = { ArrowDown: 'ArrowRight', ArrowUp: 'ArrowLeft', ArrowRight: 'ArrowRight', ArrowLeft: 'ArrowLeft' };
    this.key = e => k0({ key: map[e.key] || e.key, shiftKey: e.shiftKey, preventDefault: () => e.preventDefault() });
  }
  /** laid flat in the slim bar of a phone: the same drum, seen from its side. Its own shape says so */
  flat() { return !!this.cv && this.cv.clientHeight > 0 && this.cv.clientHeight < 80; }
  W() { return this.cv ? (this.flat() ? this.cv.clientWidth : this.cv.clientHeight) : 0; }   // the drum's length: here, its height
  R() { return this.W() / 2 - (this.flat() ? 4 : 10); }
  local(e) { const r = this.cv.getBoundingClientRect(); return this.flat() ? e.clientX - r.left : e.clientY - r.top; }
  labC(t) { const a = Math.abs(Math.round(t)), sg = t < 0 ? '−' : '+'; if (a < 1) return 'T0'; if (a >= 3600) return sg + Math.floor(a / 60) + 'm'; return sg + Math.floor(a / 60) + ':' + String(a % 60).padStart(2, '0'); }
  draw() {
    const cv = this.cv, l = this.props.l; if (!cv || !l) return;
    if (this.flat()) return this.drawFlat();
    const H = this.W(), Wd = cv.clientWidth; if (!H || !Wd) return; this.autoZoom();
    const dpr = Math.min(2, devicePixelRatio || 1); if (cv.width !== Math.round(Wd * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(Wd * dpr); cv.height = Math.round(H * dpr); }
    const c = cv.getContext('2d'), dk = this.props.dark, s = this.s, spt = this.spt(), maj = Z[this.lev()][1], HF = this.half(), CY = H / 2, ev = this.ev(), met = this.flown();
    const [A, B] = this.span(), starship = /starship/i.test(l.rocket || ''), INK = dk ? '236,232,223' : '29,32,33', GRV = dk ? '200,204,206' : '64,68,82', GREEN = dk ? '#8ff7bf' : '#157a47';
    if (!PATHS) { PATHS = {}; for (const k in GL) PATHS[k] = new Path2D(GL[k]); }
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, Wd, H);
    const ls = v => { if ('letterSpacing' in c) c.letterSpacing = v; };
    // the drum: a cylinder lit from the front, darker toward its ends, sunk into the panel
    const x0 = 1, x1 = DW - 1, g = c.createLinearGradient(0, 0, 0, H);
    if (dk) { g.addColorStop(0, 'rgba(10,11,12,.95)'); g.addColorStop(.5, 'rgba(52,56,58,.75)'); g.addColorStop(1, 'rgba(10,11,12,.95)'); }
    else { g.addColorStop(0, '#c9c7c0'); g.addColorStop(.5, '#f7f6f2'); g.addColorStop(1, '#c9c7c0'); }
    c.fillStyle = g; c.beginPath(); c.roundRect(x0, 0, x1 - x0, H, 16); c.fill();
    const sh = c.createLinearGradient(x0, 0, x1, 0); sh.addColorStop(0, dk ? 'rgba(0,0,0,.45)' : 'rgba(29,32,33,.16)'); sh.addColorStop(.25, 'rgba(0,0,0,0)'); sh.addColorStop(.85, 'rgba(0,0,0,0)'); sh.addColorStop(1, dk ? 'rgba(0,0,0,.35)' : 'rgba(29,32,33,.1)');
    c.fillStyle = sh; c.fill(); c.strokeStyle = dk ? 'rgba(236,232,223,.1)' : 'rgba(29,32,33,.14)'; c.lineWidth = 1; c.stroke();
    c.save(); c.beginPath(); c.roundRect(x0, 0, x1 - x0, H, 16); c.clip();
    // hairline marks, engraved across the drum; labels on round times, squeezed by the curve
    const t0 = Math.max(A, Math.ceil((s - HF) / spt) * spt), t1 = Math.min(B, s + HF);
    c.font = '500 9.5px "Red Hat Mono", monospace'; c.textAlign = 'right'; ls('.3px');
    for (let t = t0; t <= t1 + 1e-6; t += spt) {
      const y = this.xOf(t); if (y == null) continue;
      const u = (t - s) / HF, co = Math.cos(u * TH), a = .14 + .7 * Math.pow(co, 1.4);
      const big = Math.abs(t / maj - Math.round(t / maj)) < 1e-6, w = Math.max(.5, co), xa = 6, xb = big ? 24 : 14;
      c.fillStyle = `rgba(${GRV},${(dk ? a * .85 : a).toFixed(3)})`; c.fillRect(xa, y - w * .5, xb - xa, w);
      c.fillStyle = dk ? `rgba(0,0,0,${(.6 * co).toFixed(3)})` : `rgba(255,255,255,${(.9 * co).toFixed(3)})`; c.fillRect(xa, y + w * .5, xb - xa, w * .8);
      if (big) { c.save(); c.setTransform(dpr, 0, 0, dpr * Math.max(co, .06), (x1 - 4) * dpr, (y + 3.5 * co) * dpr); c.fillStyle = `rgba(${INK},${(.2 + .72 * co).toFixed(3)})`; c.fillText(this.labC(t), 0, 0); c.restore(); }
    }
    // the flight's ends: a double hairline where the markings stop
    for (const te of [A, B]) { const y = this.xOf(te); if (y != null) { c.fillStyle = `rgba(${GRV},.45)`; c.fillRect(x0, y - 2, x1 - x0, 1); c.fillRect(x0, y + 1, x1 - x0, 1); } }
    // what has been flown: a lit seam down the drum's left edge, up to the index (never past what the replay reached)
    const ys = this.xOf(Math.max(A, s - HF)), yp = Math.max(ys == null ? 0 : ys, 0), ym = met >= s ? CY : this.xOf(met), ye = ym == null ? (met > s ? CY : -1) : Math.min(CY, ym);
    if (met > A && ye - yp > 2) { const gg = c.createLinearGradient(0, yp, 0, ye); gg.addColorStop(0, 'rgba(63,224,138,0)'); gg.addColorStop(1, 'rgba(63,224,138,.75)'); c.fillStyle = gg; c.fillRect(x0 + 1, yp, 3, ye - yp); }
    c.restore();
    // the index: a lit line across the drum, and a hairline on across to the events
    c.fillStyle = 'rgba(63,224,138,.28)'; c.fillRect(x0 - 2, CY - 5, x1 - x0 + 4, 10);
    c.fillStyle = dk ? '#3fe08a' : '#1f9d5c'; c.fillRect(x0 - 3, CY - 1, x1 - x0 + 6, 2);
    c.fillStyle = `rgba(${INK},.12)`; c.fillRect(x1 + 4, CY - .5, Wd - x1 - 4, 1);
    // events: a slit on the drum's edge, then glyph, name and time; the one at the index lights green.
    // Labels that would collide give way to the one nearer the index.
    const now = this.evAt(s, spt * .5), vis = [];
    ev.forEach((e, i) => { const y = this.xOf(e[0]); if (y != null) vis.push({ e, i, y, d: Math.abs(e[0] - s), g: glyphOf(e[1], starship) }); });
    vis.forEach(v => { v.co = Math.cos((v.e[0] - s) / HF * TH); v.h = 30 * v.co; });
    vis.slice().sort((a, b) => a.d - b.d).forEach((v, n, arr) => { v.show = v.co > .18 && !arr.slice(0, n).some(o => o.show && Math.abs(v.y - o.y) < (o.h + v.h) / 2 + 4); });
    const lx = x1 + 12, maxW = Wd - lx - 24;
    vis.forEach(v => {
      const e = v.e, y = v.y, co = v.co, on = v.i === now, past = e[0] < s - .5;
      c.fillStyle = on ? GREEN : `rgba(${INK},${(.25 + .55 * co).toFixed(3)})`; c.fillRect(x1 - 10, y - 1.5 * co, 16, 3 * co);
      if (!v.show) return;
      c.save(); c.setTransform(dpr, 0, 0, dpr * Math.max(co, .06), lx * dpr, y * dpr);
      const col = on ? GREEN : `rgba(${INK},${((past ? .5 : .32) + .45 * co).toFixed(3)})`; let tx = 0;
      if (v.g) { c.save(); c.translate(0, -12); c.scale(15 / 24, 15 / 24); c.strokeStyle = col; c.lineWidth = 2.2; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(PATHS[v.g]); c.restore(); tx = 21; }
      c.textAlign = 'left'; ls('1.2px'); c.font = (on ? '600' : '500') + ' 11px "Red Hat Mono", monospace'; c.fillStyle = col;
      let nm = e[1].toUpperCase(); while (nm.length > 4 && c.measureText(nm).width > maxW - tx) nm = nm.slice(0, -2) + '…';
      c.fillText(nm, tx, -1);
      c.font = '400 9.5px "Red Hat Mono", monospace'; c.fillStyle = `rgba(${INK},${(.28 + .4 * co).toFixed(3)})`; c.fillText(this.lab(e[0]), tx, 12);
      c.restore();
    });
    ls('0px');
    this.readout(now);
    if (this.props.onTime && (this.lastT == null || Math.abs(this.lastT - s) > 1e-3)) { this.lastT = s; this.props.onTime(s, now >= 0 ? ev[now] : null); }
  }
  drawFlat() {
    const cv = this.cv, l = this.props.l, Wd = cv.clientWidth, H = cv.clientHeight; if (!Wd) return; this.autoZoom();
    const dpr = Math.min(2, devicePixelRatio || 1); if (cv.width !== Math.round(Wd * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(Wd * dpr); cv.height = Math.round(H * dpr); }
    const c = cv.getContext('2d'), dk = this.props.dark, s = this.s, spt = this.spt(), maj = Z[this.lev()][1], HF = this.half(), CX = Wd / 2, ev = this.ev(), met = this.flown(), [A, B] = this.span(), INK = dk ? '236,232,223' : '29,32,33', GRV = dk ? '200,204,206' : '64,68,82', GREEN = dk ? '#8ff7bf' : '#157a47';
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, Wd, H); const g = c.createLinearGradient(0, 0, Wd, 0);
    if (dk) { g.addColorStop(0, 'rgba(10,11,12,.95)'); g.addColorStop(.5, 'rgba(52,56,58,.75)'); g.addColorStop(1, 'rgba(10,11,12,.95)'); } else { g.addColorStop(0, '#c9c7c0'); g.addColorStop(.5, '#f7f6f2'); g.addColorStop(1, '#c9c7c0'); }
    c.fillStyle = g; c.beginPath(); c.roundRect(.5, .5, Wd - 1, H - 1, 14); c.fill(); c.strokeStyle = dk ? 'rgba(236,232,223,.1)' : 'rgba(29,32,33,.14)'; c.lineWidth = 1; c.stroke(); c.save(); c.clip();
    c.font = '500 12px "Red Hat Mono", monospace'; c.textAlign = 'center';
    for (let t = Math.max(A, Math.ceil((s - HF) / spt) * spt), e = Math.min(B, s + HF); t <= e + 1e-6; t += spt) {
      const x = this.xOf(t); if (x == null) continue; const co = Math.cos((t - s) / HF * TH), big = Math.abs(t / maj - Math.round(t / maj)) < 1e-6, w = Math.max(.5, co), h = big ? 12 : 6;
      c.fillStyle = `rgba(${GRV},${(.14 + .66 * Math.pow(co, 1.4)).toFixed(3)})`; c.fillRect(x - w * .5, H - h - 3, w, h); c.fillStyle = dk ? `rgba(0,0,0,${(.6 * co).toFixed(3)})` : `rgba(255,255,255,${(.9 * co).toFixed(3)})`; c.fillRect(x + w * .5, H - h - 3, w * .8, h);
      if (big && co > .3 && Math.abs(x - CX) > 5) { c.save(); c.setTransform(dpr * co, 0, 0, dpr, x * dpr, (H - 19) * dpr); c.fillStyle = `rgba(${INK},${(.2 + .55 * co).toFixed(3)})`; c.fillText(this.labC(t), 0, 0); c.restore(); }
    }
    for (const te of [A, B]) { const x = this.xOf(te); if (x != null) { c.fillStyle = `rgba(${GRV},.45)`; c.fillRect(x - 2, 0, 1, H); c.fillRect(x + 1, 0, 1, H); } }
    // what has been flown: the lit seam along its foot
    const xs = this.xOf(Math.max(A, s - HF)), xp = Math.max(xs == null ? 0 : xs, 0), xm = met >= s ? CX : this.xOf(met), xe = xm == null ? (met > s ? CX : -1) : Math.min(CX, xm);
    if (met > A && xe - xp > 2) { const q = c.createLinearGradient(xp, 0, xe, 0); q.addColorStop(0, 'rgba(63,224,138,0)'); q.addColorStop(1, 'rgba(63,224,138,.8)'); c.fillStyle = q; c.fillRect(xp, H - 3, xe - xp, 3); }
    // the events: a slit from the top edge; the names stand in the line above the drum
    const now = this.evAt(s, spt * .5); ev.forEach((e, i) => { const x = this.xOf(e[0]); if (x == null) return; const co = Math.cos((e[0] - s) / HF * TH); c.fillStyle = i === now ? GREEN : `rgba(${INK},${(.25 + .5 * co).toFixed(3)})`; c.fillRect(x - 1.25 * co, 0, 2.5 * co, 9); });
    c.restore(); c.fillStyle = 'rgba(63,224,138,.28)'; c.fillRect(CX - 5, 1, 10, H - 2); c.fillStyle = dk ? '#3fe08a' : '#1f9d5c'; c.fillRect(CX - 1, 0, 2, H);
    this.readout(now); if (this.props.onTime && (this.lastT == null || Math.abs(this.lastT - s) > 1e-3)) { this.lastT = s; this.props.onTime(s, now >= 0 ? ev[now] : null); }
  }
  readout() {
    if (this.slot) this.slot.setAttribute('aria-orientation', this.flat() ? 'horizontal' : 'vertical');
    const s = this.s, ev = this.ev(), now = this.evAt(s, this.spt() * .5);
    if (this.slot) { this.slot.setAttribute('aria-valuenow', String(Math.round(s))); this.slot.setAttribute('aria-valuetext', this.lab(s).replace('T−', 'T minus ').replace(/^\+/, 'T plus ') + (now >= 0 ? ', ' + ev[now][1] : '')); }
  }
  render() {
    const [A, B] = this.span();
    return html`<div class="vdrum">
      <div class="vdslot" ref=${n => (this.slot = n)} tabindex="0" role="slider" aria-orientation="vertical" aria-label="Flight time. Down and up arrows step, Shift for bigger steps, N and P for events, Space to play or pause, plus and minus zoom." aria-valuemin=${A} aria-valuemax=${B} onPointerDown=${this.down} onWheel=${this.wheel} onKeyDown=${this.key}>
        <canvas ref=${n => (this.cv = n)}></canvas>
      </div>
    </div>`;
  }
}
