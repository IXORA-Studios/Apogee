// The pictures a craft is drawn into before it is set on the page. They hold only the part of the picture the craft covers: smoothing the
// edges costs the same for every pixel held, empty or not, and with two craft in view that alone was half the time of a picture.
/** every smaller copy (a half, a third, an eighth, a 24th) divides this, so all of them begin at a whole pixel */
export const STEP = 24;
const up = (n, s) => Math.ceil(n / s) * s;
/** how large a target the part `R` of a picture needs: whole steps, as the part may begin anywhere within one */
export const needs = (R, full) => [up(Math.min(R.x % STEP + R.w, up(full.w, STEP)), STEP), up(Math.min(R.y % STEP + R.h, up(full.h, STEP)), STEP)];
/** where in the picture a target `t` begins so that it holds the part `R`; it does not reach past the picture's edge when it need not */
export const corner = (R, full, t) => [[R.x, full.w, t.w], [R.y, full.h, t.h]].map(([a, f, s]) => Math.min(Math.floor(a / STEP) * STEP, Math.max(0, up(f, STEP) - s)));
/**
 * The targets in memory. One is made with room to grow, so a craft that grows in the picture seldom needs a new one; craft are drawn one
 * after the other, so one may use another's when that is not much too large. `most`: how many pixels all of them together may have.
 */
export class Pool {
  constructor(make, free, most) { this.make = make; this.free = free; this.most = most; this.all = []; this.n = 0; }
  take(R, full, fxd) {
    const [w, h] = needs(R, full), now = ++this.n, size = t => t.w * t.h, held = () => this.all.reduce((s, x) => s + size(x), 0), drop = t => { this.all.splice(this.all.indexOf(t), 1); this.free(t); };
    for (const t of this.all.slice()) if (now - t.used > 240) drop(t);   // not used for some seconds
    const room = (n, f) => Math.min(up(f, STEP), up(n, up(f / 6, STEP))); let W = room(w, full.w), H = room(h, full.h), t = this.all.filter(x => x.fxd === fxd && x.w >= w && x.h >= h).sort((a, b) => size(a) - size(b))[0];
    if (!t || size(t) > 2.5 * W * H && this.all.length < 4 && held() + W * H <= this.most) {
      while (this.all.length > 3 || this.all.length && held() + W * H > this.most) {   // no room for another: one that holds what either needs
        const o = this.all.reduce((a, b) => a.used < b.used ? a : b); if (o.fxd === fxd && now - o.used < 9) { W = Math.max(W, Math.min(o.w, up(full.w, STEP))); H = Math.max(H, Math.min(o.h, up(full.h, STEP))); } drop(o);
      }
      t = this.make(W, H, fxd); t.fxd = fxd; this.all.push(t);
    }
    t.used = now; return t;
  }
  clear() { this.all.forEach(t => this.free(t)); this.all = []; }
}
