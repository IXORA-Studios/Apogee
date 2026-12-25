// Where the planet stands on each page and how it turns: numbers only, nothing is drawn here. A place is the middle of its disc
// and its radius in CSS pixels, and a turn that says which side of the Earth looks at you.
export const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t, ss = (x, a, b) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const nrm = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** a place on the Earth as a direction from its middle */
export const unit = (la, lo) => { const a = la / 180 * Math.PI, o = lo / 180 * Math.PI; return [Math.cos(a) * Math.cos(o), Math.cos(a) * Math.sin(o), Math.sin(a)]; };

/** the turn that brings the place P to (x, y) of the disc, north up: nine numbers, column by column (right, up, toward you) */
export function facing(P, x, y) {
  const z = Math.sqrt(Math.max(.02, 1 - x * x - y * y)), E = nrm(cross([0, 0, 1], P)), Nn = cross(P, E), c = z, vx = -y, vy = x, q = 1 / (1 + c), R = [[c + vx * vx * q, vx * vy * q, vy], [vx * vy * q, c + vy * vy * q, -vx], [-vy, vx, c]], M = [E, Nn, P], o = new Float32Array(9);
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) o[j * 3 + i] = M[0][i] * R[j][0] + M[1][i] * R[j][1] + M[2][i] * R[j][2]; return o;
}

// ---- turns as quaternions [x, y, z, w], so the planet can go from any one to any other the short way round
export function quat(m) {
  const [a, b, c, d, e, f, g, h, i] = m, t = a + e + i;   // the columns are (a b c), (d e f), (g h i)
  if (t > 0) { const s = Math.sqrt(t + 1) * 2; return [(f - h) / s, (g - c) / s, (b - d) / s, s / 4]; }
  if (a > e && a > i) { const s = Math.sqrt(1 + a - e - i) * 2; return [s / 4, (d + b) / s, (g + c) / s, (f - h) / s]; }
  if (e > i) { const s = Math.sqrt(1 + e - a - i) * 2; return [(d + b) / s, s / 4, (h + f) / s, (g - c) / s]; }
  const s = Math.sqrt(1 + i - a - e) * 2; return [(g + c) / s, (h + f) / s, s / 4, (b - d) / s];
}
export function mat([x, y, z, w]) { return new Float32Array([1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]); }
const times = (p, q) => [p[3] * q[0] + p[0] * q[3] + p[1] * q[2] - p[2] * q[1], p[3] * q[1] - p[0] * q[2] + p[1] * q[3] + p[2] * q[0], p[3] * q[2] + p[0] * q[1] - p[1] * q[0] + p[2] * q[3], p[3] * q[3] - p[0] * q[0] - p[1] * q[1] - p[2] * q[2]];
/** what is left between two turns: an axis whose length is the angle, the short way */
export function between(from, to) { const [x, y, z, w] = times(to, [-from[0], -from[1], -from[2], from[3]]), v = Math.hypot(x, y, z), s = (w < 0 ? -1 : 1) * (v < 1e-9 ? 2 : 2 * Math.atan2(v, Math.abs(w)) / v); return [x * s, y * s, z * s]; }
/** one small step of a turn on a spring: s has the turn (q) and how fast it turns (w); it can be sent elsewhere at any moment */
export function swing(s, to, k, c, h) {
  const e = between(s.q, to); for (let i = 0; i < 3; i++) s.w[i] += (k * e[i] - c * s.w[i]) * h;
  const v = Math.hypot(...s.w), a = v * h / 2; if (v > 1e-9) { const f = Math.sin(a) / v, q = times([s.w[0] * f, s.w[1] * f, s.w[2] * f, Math.cos(a)], s.q), l = Math.hypot(...q); s.q = q.map(x => x / l); }
}

// ---- the places
/** Launches: high behind the ring; w is 1 when you have stepped back from it. at: where on the disc the launch site shows */
export function ringPlace(W, H, w = 0) { const big = Math.max(W, H * 1.15), ph = W < 620, r = big * mix(.78, .98, w); return { cx: W * (ph ? .5 : mix(.52, .5, w)), cy: H * (ph ? mix(.30, .34, w) : mix(.36, .47, w)) + r, r, at: ph ? [-.16, .86] : [-.30, .80] }; }
/** a page without a planet: it has gone under the edge of the window */
export function under(W, H) { const r = Math.max(W, H * 1.15) * .8; return { cx: W / 2, cy: H * 1.05 + r, r }; }
