// Waiting, the IXORA way: a light goes round the mark and every blade follows it. When it takes long the mark opens into a ring
// (Corolla); near() brings it back when the end is in sight, done() locks it. One drawing, a spring per blade, no timers of its own.
import { blade, square, slats, flower, ring, lerp, mix, FROM_CORE, CORE } from './flower.js';

const LONG = 5, TURN = 1.7, START = -2.35, MARK = '<svg viewBox="-120 -120 240 240" aria-hidden="true"><path class="ix-ink"/><path class="ix-one"/></svg>';
export function drawMark(svg, B, core) { const p = svg.children; p[0].setAttribute('d', B.filter((_, i) => i !== 1).map(blade).join('')); p[1].setAttribute('d', blade(B[1]) + (core > .4 ? square(core) : '')); }
/** sixteen springs that open the locked mark blade by blade */
export function springs() {
  const t = Array(16).fill(0), v = Array(16).fill(0);
  return { t, step(dt, s, to = 1) { for (let n = Math.max(1, Math.ceil(dt / .008)), h = dt / n, j = 0; j < n; j++) for (let i = 0; i < 16; i++) { if (s < FROM_CORE[i]) continue; v[i] += ((to - t[i]) * 150 - v[i] * 19) * h; t[i] += v[i] * h; } return t.reduce((a, x) => a + x, 0) / 16; },
    /** @param {number} light @param {number} m how far it has become a ring */
    at(light, m = 0) { const a = slats(), f = flower(light, 'open'), r = m > .001 ? ring(light) : null; return a.map((x, i) => { const b = lerp(x, f[i], t[i]); return r ? lerp(b, r[i], m) : b; }); } };
}

export class Loader {
  /** @param {Element} host @param {string} word what is being opened */
  constructor(host, word = '') {
    const el = this.el = document.createElement('div'); el.className = 'ix-load'; el.setAttribute('role', 'status'); el.innerHTML = MARK + '<p></p>'; this.say(word); host.append(el); this.svg = el.firstChild; this.K = springs(); this.s = 0; this.m = this.mv = 0; this.back = this.end = null;
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; this.K.t.fill(this.calm ? 1 : 0); drawMark(this.svg, this.K.at(START), CORE.slats); if (!this.calm) { this.last = performance.now(); this.tick = this.tick.bind(this); this.raf = requestAnimationFrame(this.tick); }
  }
  say(word) { this.el.lastChild.textContent = word; }
  /** nearly there: the ring becomes the mark again */
  near() { this.back = true; }
  /** finished: the mark locks. Resolves when that has been seen, at once when it never moved */
  done() { if (this.over) return this.over; if (this.calm || this.s < .25) { this.free(); return this.over = Promise.resolve(); } return this.over = new Promise(ok => { this.back = true; this.end = this.s; this.ok = ok; setTimeout(() => { ok(undefined); this.free(); }, 900); }); }
  free() { cancelAnimationFrame(this.raf); this.raf = 0; this.gone = true; this.el.remove(); }
  tick(now) {
    if (this.gone) return; const dt = Math.max(0, Math.min(.05, (now - this.last) / 1000)); this.last = now; this.s += dt;
    const to = this.s > LONG && !this.back ? 1 : 0; for (let i = 0; i < 6; i++) { const h = dt / 6; this.mv += ((to - this.m) * 42 - this.mv * 12) * h; this.m += this.mv * h; }
    const m = Math.max(0, Math.min(1, this.m)), k = this.K.step(dt, this.end === null ? this.s : 9, this.end === null ? 1 : 0);
    drawMark(this.svg, this.K.at(START + this.s * Math.PI * 2 / TURN, m), mix(CORE.slats, CORE.flower, k) * (1 - m));
    if (this.end !== null && this.s - this.end > .42) { this.ok(undefined); return this.free(); }
    this.raf = requestAnimationFrame(this.tick);
  }
}

/** shows the loader only when something really takes a moment, and never under the app's own start */
export function waiting(host, word) {
  let l = null, near = false, over = false, t = setTimeout(show, 350);
  function show() { if (over || !host.isConnected) return; if (document.getElementById('boot')) { t = setTimeout(show, 350); return; } l = new Loader(host, word); if (near) l.near(); }
  return { near() { near = true; l?.near(); }, done() { over = true; clearTimeout(t); return l ? l.done() : Promise.resolve(); }, free() { over = true; clearTimeout(t); l?.free(); } };
}
