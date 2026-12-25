// The flat IXORA mark: sixteen blades from one drawing function, in three states. Locked (slats), Open (flower) and, while
// something takes long, Corolla (ring). Approved in logo rounds 5 and 1.
const rad = d => d * Math.PI / 180, mix = (a, b, t) => a + (b - a) * t, n2 = x => Math.round(x * 100) / 100, HEAD = rad(-45);
const KEYS = ['x0', 'y0', 'x1', 'y1', 'w', 'peak', 'bow', 'rw', 'tw', 'sk', 'rk'], DEF = { peak: .42, bow: 0, rw: 1.2, tw: .5, sk: 0, rk: 0 };
// one blade, the only shape in the system. x0 y0 root, x1 y1 tip, w widest, rw and tw width of the ends, sk and rk slant of the ends
function blade(b) {
  const { x0, y0, x1, y1, w, peak, bow, rw, tw, sk, rk } = { ...DEF, ...b }, n = 7, dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, ux = dx / L, uy = dy / L, h = w / 2;
  const half = s => s < peak ? rw / 2 + (h - rw / 2) * Math.sin(Math.PI / 2 * s / peak) : tw / 2 + (h - tw / 2) * Math.pow(Math.max(0, Math.cos(Math.PI / 2 * Math.min(1, (s - peak) / (1 - peak)))), 1.15);
  const at = (s, sg) => { const c = bow * 4 * s * (1 - s), dc = bow * 4 * (1 - 2 * s) / L, k = Math.hypot(1, dc), o = sg * half(s), sl = o * ((s > .999 ? sk : 0) + (s < .001 ? rk : 0)), a = L * s - o * dc / k + sl; return [x0 + ux * a - uy * (c + o / k), y0 + uy * a + ux * (c + o / k)]; };
  const side = sg => Array.from({ length: n + 1 }, (_, i) => at(.5 - .5 * Math.cos(Math.PI * i / n), sg)), f = p => n2(p[0]) + ' ' + n2(p[1]);
  const curve = q => { let d = ''; for (let i = 0; i < q.length - 1; i++) { const p0 = q[Math.max(0, i - 1)], p1 = q[i], p2 = q[i + 1], p3 = q[Math.min(q.length - 1, i + 2)], g = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), l = Math.hypot(p2[0] - p0[0], p2[1] - p0[1]) || 1, r = Math.hypot(p3[0] - p1[0], p3[1] - p1[1]) || 1, e = .32;
    d += `C${f([p1[0] + (p2[0] - p0[0]) / l * g * e, p1[1] + (p2[1] - p0[1]) / l * g * e])} ${f([p2[0] - (p3[0] - p1[0]) / r * g * e, p2[1] - (p3[1] - p1[1]) / r * g * e])} ${f(p2)}`; } return d; };
  const A = side(1), B = side(-1).reverse(); return `M${f(A[0])}${curve(A)}L${f(B[0])}${curve(B)}Z`;
}
const rot = (b, a) => { const c = Math.cos(a), s = Math.sin(a), f = (x, y) => [x * c - y * s, x * s + y * c], [x0, y0] = f(b.x0, b.y0), [x1, y1] = f(b.x1, b.y1); return { ...DEF, ...b, x0, y0, x1, y1 }; };
const square = e => { const r = e * .3, p = n2; return `M${p(-e + r)} ${p(-e)}H${p(e - r)}Q${p(e)} ${p(-e)} ${p(e)} ${p(-e + r)}V${p(e - r)}Q${p(e)} ${p(e)} ${p(e - r)} ${p(e)}H${p(-e + r)}Q${p(-e)} ${p(e)} ${p(-e)} ${p(e - r)}V${p(-e + r)}Q${p(-e)} ${p(-e)} ${p(-e + r)} ${p(-e)}Z`; };
// sixteen blades: petal q = 0 (Petal 01), 1, 2, 3; blade i = 0 outer, 1 middle, 2 middle, 3 outer
const sixteen = f => Array.from({ length: 16 }, (_, k) => { const q = k >> 2, i = k % 4, s = i < 2 ? -1 : 1, o = i === 0 || i === 3; return rot(f(q, i, s, o), HEAD + q * Math.PI / 2); });
const SLATS = { t: 9.8, g: 5.2, x: 25, reach: 110, step: 11 };
const slats = (p = SLATS) => sixteen((q, i, s, o) => { const y = s * (o ? 1.5 : .5) * (p.t + p.g), a = Math.abs(y); return { x0: p.x + Math.max(0, a - 6) * .9, y0: y, x1: p.reach - a - (o ? p.step : 0), y1: y, w: p.t, rw: p.t, tw: p.t, peak: .5, bow: 0, sk: -s, rk: s * .9 }; });
const TIPS = { point: { m: { x1: 112, y1: 3, tw: .8, sk: 0 }, o: { x1: 84, y1: 15.5, tw: .8, sk: 0 } }, open: { m: { x1: 111, y1: 8, tw: .8, sk: 0 }, o: { x1: 82, y1: 21, tw: .8, sk: 0 } }, cut: { m: { x1: 107, y1: 4.8, tw: 5, sk: 1 }, o: { x1: 82, y1: 17, tw: 4, sk: 1 } } };
const LIGHT = rad(-135);
const flower = (light = LIGHT, tip = 'cut', thin = 2.2) => sixteen((q, i, s, o) => { const u = (i - 1.5) / 1.5, a = HEAD + q * Math.PI / 2, f = .16 + .84 * (.5 + .5 * Math.cos(a + u * .75 - light)), T = TIPS[tip][o ? 'o' : 'm'], w = Math.max((o ? 11 : 11.6) * f, thin), tw = Math.min(T.tw, Math.max(w * .62, .8));
  return o ? { x0: 21, y0: s * 9, x1: T.x1, y1: s * T.y1, w, peak: .5, bow: s * 12, rw: 1.6, tw, sk: -s * T.sk } : { x0: 20, y0: s * 3, x1: T.x1, y1: s * T.y1, w, peak: .42, bow: s * (tip === 'open' ? 4 : 5.4), rw: 1.8, tw, sk: -s * T.sk }; });
const CORE = { slats: 12, flower: 10 };
const lerp = (a, b, t) => { const o = {}; for (const k of KEYS) o[k] = mix(a[k], b[k], t); return o; };
// The mark has three states and always goes through the flower. Each blade is a spring; it starts when the one before it has passed the movement on.
const FROM_CORE = [0, .02, .02, 0, .16, .13, .13, .16, .28, .25, .25, .28, .16, .13, .13, .16];

// Corolla: the same sixteen blades as a ring round an empty middle, turned a little; their weight follows the light
const ring = (light = LIGHT) => Array.from({ length: 16 }, (_, k) => { const a = HEAD + ((k >> 2) * 4 + (k % 4) - 1.5) * Math.PI / 8, w = 1.7 + 17 * (.5 - .5 * Math.cos(a - light)), P = (r, c) => [Math.cos(c) * r, Math.sin(c) * r], [x0, y0] = P(37, a - .27), [x1, y1] = P(104, a + .23); return { ...DEF, x0, y0, x1, y1, w, peak: .5, bow: -4, rw: .8, tw: .8 }; });
export { blade, square, slats, flower, ring, lerp, mix, FROM_CORE, CORE };
