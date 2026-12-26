// Starship V3 and Super Heavy V3, built here from published measurements: no model file to fetch, nothing to license.
// Metres. Each vehicle's own frame: +Y up its axis, belly (heat shield) -Z, lee side +Z, flaps and catch fins on ±X.
// The ship's base (y 0) is the bottom of its skirt; the booster's is its engines' exit plane.
//
// Heights, diameter, ring counts, fin count and layout are published or reported (SpaceX, Wikipedia); the finer
// positions are other people's measurements from photographs, good to about half a metre. Sources: docs/starship-v3.md

import { SHIP, BOOSTER } from '../launch/starship.js';

// materials, by number (the shader reads them): the ship's hull works out for itself where its tiles are
export const MAT = { shipHull: 0, steel: 1, tile: 2, dark: 3, bell: 4, fin: 5, bare: 6, pad: 7 };

const D = Math.PI / 180;
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nrm = a => { const l = Math.hypot(...a) || 1; return mul(a, 1 / l); };
/** the outward direction at `deg` round the hull: 0 is the belly, 180 the lee side, 90 and 270 the flaps */
export const around = deg => [Math.sin(deg * D), 0, -Math.cos(deg * D)];

/** the nose: a tangent ogive from the full 4.5 m at `nose` to the tip, `y` metres up the ship */
export function noseR(y) {
  const R = SHIP.r, L = SHIP.h - SHIP.nose; if (y <= SHIP.nose) return R; if (y >= SHIP.h) return 0;
  const rho = (R * R + L * L) / (2 * R), x = y - SHIP.nose; return Math.sqrt(rho * rho - x * x) + R - rho;
}

function maker() {
  const P = [], N = [], T = [], I = [];
  const v = (p, n, m) => { P.push(...p); N.push(...n); T.push(m); return T.length - 1; };
  const tri = (a, b, c) => I.push(a, b, c);
  /** a flat four-sided face: its corners in order, facing `n` */
  const quad = (a, b, c, d, n, m) => { const k = v(a, n, m); v(b, n, m); v(c, n, m); v(d, n, m); tri(k, k + 1, k + 2); tri(k, k + 2, k + 3); };
  /** a profile [[radius, height], …] turned about an axis at (cx, cz); `smooth` shares normals along it */
  const lathe = (prof, m, { cx = 0, cz = 0, seg = 64, smooth = false, from = 0, to = 360, inside = false } = {}) => {
    const nOf = (a, b) => { const dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1, s = inside ? -1 : 1; return [dy / l * s, -dr / l * s]; };
    for (let i = 0; i < prof.length - 1; i++) {
      const n0 = smooth && i ? nOf(prof[i - 1], prof[i + 1]) : nOf(prof[i], prof[i + 1]), n1 = smooth && i < prof.length - 2 ? nOf(prof[i], prof[i + 2]) : nOf(prof[i], prof[i + 1]), k = T.length;
      for (let s = 0; s <= seg; s++) { const d = around(from + (to - from) * s / seg); for (const [q, n] of [[prof[i], n0], [prof[i + 1], n1]]) v([cx + d[0] * q[0], q[1], cz + d[2] * q[0]], [d[0] * n[0], n[1], d[2] * n[0]], m); }
      for (let s = 0; s < seg; s++) { const a = k + s * 2; tri(a, a + 1, a + 3); tri(a, a + 3, a + 2); }
    }
  };
  /** a plate: four corners, a thickness at each, faced on its two sides and round its edge */
  const plate = (c, th, front, back, edge) => {
    const n = nrm(cross(sub(c[1], c[0]), sub(c[3], c[0]))), f = c.map((p, i) => add(p, mul(n, th[i] / 2))), b = c.map((p, i) => sub(p, mul(n, th[i] / 2))), mid = mul(c.reduce(add), .25);
    quad(...f, n, front); quad(...b, mul(n, -1), back);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; let e = nrm(cross(sub(c[j], c[i]), n)); if (e.reduce((s, x, q) => s + x * (c[i][q] - mid[q]), 0) < 0) e = mul(e, -1); quad(f[i], f[j], b[j], b[i], e, edge); }
  };
  /** a straight bar from p to q, w wide and h deep; `up` says which way its depth lies */
  const bar = (p, q, w, h, up, m) => {
    const d = nrm(sub(q, p)), s = nrm(cross(d, up)), u = cross(s, d), o = (e, a, b) => add(e, add(mul(s, a * w / 2), mul(u, b * h / 2)));
    quad(o(p, 1, -1), o(q, 1, -1), o(q, 1, 1), o(p, 1, 1), s, m); quad(o(p, -1, -1), o(p, -1, 1), o(q, -1, 1), o(q, -1, -1), mul(s, -1), m);
    quad(o(p, -1, 1), o(p, 1, 1), o(q, 1, 1), o(q, -1, 1), u, m); quad(o(p, -1, -1), o(q, -1, -1), o(q, 1, -1), o(p, 1, -1), mul(u, -1), m);
    quad(o(p, -1, -1), o(p, 1, -1), o(p, 1, 1), o(p, -1, 1), mul(d, -1), m); quad(o(q, -1, -1), o(q, -1, 1), o(q, 1, 1), o(q, 1, -1), d, m);
  };
  /** a box on the hull at `deg`: from y0 to y1, `w` wide, standing `out` off a hull of radius r (which may differ at the top) */
  const onHull = (deg, y0, y1, w, out, m, r0 = 4.5, r1 = r0) => { const d = around(deg); bar(add(mul(d, r0 + out / 2 - .05), [0, y0, 0]), add(mul(d, r1 + out / 2 - .05), [0, y1, 0]), w, out + .1, d, m); };
  /** a sea-level or vacuum Raptor hanging from `top`, its nozzle ending at `exit` */
  const raptor = (cx, cz, top, exit, re, vac) => {
    const L = top - exit, thr = re * (vac ? .16 : .24), bell = [[re, 0], [re * .94, L * .07], [re * .8, L * .18], [re * .56, L * .33], [thr * 1.15, L * .46], [thr, L * .5], [thr * 1.6, L * .56]];
    const at = prof => prof.map(([r, y]) => [r, y + exit]), o = { cx, cz, seg: vac ? 32 : 20, smooth: true };
    lathe(at(bell), MAT.bell, o); lathe(at(bell.slice(0, 6).map(([r, y]) => [r * .95, y])), MAT.dark, { ...o, inside: true }); lathe(at([[re * .95, 0], [re, 0]]), MAT.bell, o);
    lathe(at([[thr * 1.6, L * .56], [Math.min(.46, re * .7), L * .62], [Math.min(.46, re * .7), L * .84], [.3, L * .88], [.3, L]]), MAT.bare, o);
  };
  const out = () => ({ P: new Float32Array(P), N: new Float32Array(N), M: new Float32Array(T), I: new Uint32Array(I) });
  return { v, quad, lathe, plate, bar, onHull, raptor, out };
}

export function buildShip() {
  const g = maker(), { lathe, plate, bar, onHull, raptor } = g, R = SHIP.r;
  // the hull: skirt, barrel and nose, blunt at the very tip
  lathe([[R, 0], [R, SHIP.nose]], MAT.shipHull, { seg: 96 });
  { const p = []; for (let i = 0; i <= 28; i++) { const y = SHIP.nose + (SHIP.h - SHIP.nose) * (1 - Math.pow(1 - i / 28, 1.35)); p.push([Math.max(i === 28 ? 0 : .12, noseR(y)), i === 28 ? y - .05 : y]); } lathe(p, MAT.shipHull, { seg: 96, smooth: true }); }
  // the engine bay: the skirt's inside, its floor, three sea-level Raptors and three vacuum ones
  lathe([[R - .08, 0], [R - .08, 2.4]], MAT.dark, { inside: true }); lathe([[R - .08, 0], [R, 0]], MAT.bare); lathe([[.01, 2.4], [R - .08, 2.4]], MAT.dark);
  for (let k = 0; k < 3; k++) { const a = k * 120 * D; raptor(Math.cos(a) * 1.35, Math.sin(a) * 1.35, 2.4, .1, .65, false); const b = a + 60 * D; raptor(Math.cos(b) * 3, Math.sin(b) * 3, 2.4, -.45, 1.17, true); }
  for (const s of [1, -1]) {
    // aft flaps, on the sides: from 15 m up the hull out to a tip edge 4 m off it, thick at the hinge
    const f = s > 0 ? [MAT.tile, MAT.steel] : [MAT.steel, MAT.tile], af = [[s * 4.45, .35, 0], [s * 8.5, .6, 0], [s * 8.5, 8.6, 0], [s * 4.45, 15, 0]];
    plate(af, [.7, .35, .35, .5], f[1], f[0], MAT.tile);
    { const n = 7; for (let i = 0; i < n; i++) { const y0 = .3 + i * 2.15, y1 = y0 + 2.15; lathe([[.52, y0], [.52, y1]], MAT.tile, { cx: s * 4.5, seg: 16 }); } lathe([[.52, 15.35], [.3, 16.3], [.01, 16.9]], MAT.tile, { cx: s * 4.42, seg: 16, smooth: true }); }
    // forward flaps, hinged just behind the tile line on the nose and swept 22 degrees toward the lee side
    const h = around(180 - s * 82), o = around(180 - s * 68), y0 = 43.3, y1 = 48.6, lo = add(mul(h, noseR(y0) - .05), [0, y0, 0]), hi = add(mul(h, noseR(y1) - .05), [0, y1, 0]);
    plate([lo, add(add(lo, mul(o, 3.7)), [0, -.9, 0]), add(add(lo, mul(o, 3.7)), [0, 1.1, 0]), hi], [.42, .24, .24, .3], f[1], f[0], MAT.tile);
    { const d = nrm(sub(hi, lo)); bar(sub(lo, mul(d, .5)), add(hi, mul(d, .7)), .62, .62, h, MAT.tile); }
    // the pin the tower's arms take, and the raceway, docking drogues and dish on each half of the lee side
    { const d = around(180 - s * 90); bar(add(mul(d, 4.3), [0, 39.35, 0]), add(mul(d, 4.94), [0, 39.1, 0]), .5, .2, [0, 1, 0], MAT.bare); bar(add(mul(d, 4.35), [0, 39.95, 0]), add(mul(d, 4.9), [0, 39.2, 0]), .5, .12, [0, 1, 0], MAT.bare); }
    onHull(180 - s * 15, 2.4, 35, .6, .22, MAT.bare);
    onHull(180 - s * 24, 2.15, 2.95, .8, .5, MAT.bare); onHull(180 - s * 40, 34.1, 34.9, .8, .45, MAT.bare);
    onHull(180 - s * 32, 40.6, 41.35, .75, .08, MAT.pad, noseR(40.6), noseR(41.35)); onHull(180 - s * 13, 1.7, 2.4, .75, .3, MAT.dark);
  }
  onHull(180, 2.6, 3.5, .7, .12, MAT.dark);
  return g.out();
}

/** a grid fin standing out from the hull at `deg`: a frame round a diagonal lattice, a root and its shaft */
function gridFin(g, deg, pin) {
  const { bar, lathe } = g, d = around(deg), s = [d[2], 0, -d[0]], y = (BOOSTER.fin[0] + BOOSTER.fin[1]) / 2, th = BOOSTER.fin[1] - BOOSTER.fin[0], U = [0, 1, 0];
  const u0 = 4.95, u1 = 8.7, W = 1.6, cut = .75, at = (u, w) => add(add(mul(d, u), mul(s, w)), [0, y, 0]);
  const edge = [[u0, -W], [u1 - cut, -W], [u1, -W + cut], [u1, W - cut], [u1 - cut, W], [u0, W]];
  edge.forEach((e, i) => { const q = edge[(i + 1) % edge.length]; bar(at(...e), at(...q), .11, th, U, MAT.fin); });
  // the lattice: two families of walls at 45 degrees, each cut where it meets the frame
  const inside = (u, w) => u > u0 && u < u1 && Math.abs(w) < W && u + Math.abs(w) < u1 + W - cut;
  for (const k of [1, -1]) for (let c = -8; c < 12; c += .62) { let a = null, b = null; for (let u = u0; u <= u1; u += .02) { const w = k * (u - u0 - c); if (inside(u, w)) { a = a || [u, w]; b = [u, w]; } } if (a && b[0] - a[0] > .15) bar(at(...a), at(...b), .05, th * .92, U, MAT.fin); }
  bar(at(4.3, 0), at(5, 0), 1.5, .95, U, MAT.bare); bar(at(4.4, 0), at(u1 - .1, 0), .2, th * .7, U, MAT.fin);
  if (pin) catchPin(g, deg);
}
/** the pin the tower's arms carry the booster by, under a side fin */
function catchPin(g, deg) { const d = around(deg); g.lathe([[.01, BOOSTER.pin], [.2, BOOSTER.pin], [.2, BOOSTER.fin[0] + .1]], MAT.bare, { cx: d[0] * 4.85, cz: d[2] * 4.85, seg: 16 }); }
/** one grid fin as a piece of its own, for the near stage, where the fins turn: about `around(deg)` at the height of its shaft */
export const FINS = [0, 90, 270], finY = (BOOSTER.fin[0] + BOOSTER.fin[1]) / 2;
export function buildFin(deg) { const g = maker(); gridFin(g, deg, false); return g.out(); }

/** bare: without its engines and fins, which the near stage draws itself */
export function buildBooster(bare = false) {
  const g = maker(), { lathe, bar, onHull, raptor } = g, R = BOOSTER.r, B = BOOSTER;
  lathe([[R, B.skirt], [R, B.truss]], MAT.steel, { seg: 96 });
  // the thrust plate with 33 Raptor 3s in the open under it, and the pipework band round the skirt
  lathe([[.01, B.skirt], [R, B.skirt]], MAT.dark, { inside: false }); lathe([[R, 3.45], [4.66, 3.55], [4.66, 4.85], [R, 4.95]], MAT.bare);
  const ring = (n, r, a0, exit) => { for (let k = 0; k < n; k++) { const a = a0 + k * Math.PI * 2 / n; raptor(Math.cos(a) * r, Math.sin(a) * r, B.skirt, exit, .64, false); } };
  if (!bare) { ring(3, 1.1, 0, 0); ring(10, 2.5, .2, .3); ring(20, 4.2, .05, .5); }
  for (let k = 0; k < 20; k++) onHull(9 + k * 18, 2.75, 3.4, .5, .12, MAT.dark);   // the hold-down points
  // three grid fins: the rudder on the belly side, two on the sides that the tower catches it by
  if (bare) { catchPin(g, 90); catchPin(g, 270); } else { gridFin(g, 0, false); gridFin(g, 90, true); gridFin(g, 270, true); }
  // the built-in hot stage: the tank's dome under an open truss, 40 struts between two rings
  { const p = []; for (let i = 0; i <= 14; i++) { const a = i / 14 * Math.PI / 2; p.push([4.36 * Math.cos(a), B.truss + (B.dome - B.truss) * Math.sin(a)]); } lathe(p, MAT.dark, { smooth: true }); }
  lathe([[R, B.truss], [4.36, B.truss]], MAT.bare); lathe([[R, B.h - .55], [R, B.h], [4.15, B.h], [4.15, B.h - .55], [R, B.h - .55]], MAT.bare);
  for (let k = 0; k < 20; k++) { const p = add(mul(around(k * 18), 4.38), [0, B.truss - .1, 0]); for (const s of [-9, 9]) { const q = around(k * 18 + s); bar(p, add(mul(q, 4.34), [0, B.h - .5, 0]), .2, .26, q, MAT.bare); } onHull(k * 18, B.truss - .7, B.truss + .3, .6, .1, MAT.bare); }
  // four chines over the oxygen tank (taller on the raceway's side) and the raceway
  for (const [deg, top] of [[160, 36.8], [200, 36.8], [59, 28.8], [301, 28.8]]) {
    const d = around(deg), s = [d[2], 0, -d[0]], pt = (o, w, y) => add(add(mul(d, 4.42 + o), mul(s, w)), [0, y, 0]), y0 = 4.95;
    const rows = [[y0, .5], [y0 + 1.6, 1.4], [top - 4.5, 1.4], [top, .05]], sec = ([y, o]) => [pt(0, -.95, y), pt(o, -.35, y), pt(o, .35, y), pt(0, .95, y)];
    for (let i = 0; i < 3; i++) { const a = sec(rows[i]), b = sec(rows[i + 1]); for (let k = 0; k < 3; k++) { let n = nrm(cross(sub(a[k + 1], a[k]), sub(b[k], a[k]))); if (n[0] * d[0] + n[2] * d[2] < 0) n = mul(n, -1); g.quad(a[k], a[k + 1], b[k + 1], b[k], n, MAT.bare); } }
    { const a = sec(rows[0]); g.quad(...a, [0, -1, 0], MAT.dark); }
  }
  onHull(178, 34, B.truss - .8, .75, .25, MAT.bare);
  return g.out();
}

// ---------------- drawing ----------------
const HEAD = '#version 300 es\nprecision highp float;\n';
const VS = HEAD + `
in vec3 aP, aN; in float aM; uniform mat4 uVP; uniform vec3 uO, uX, uY, uZ; uniform float uS;
out vec3 vN, vW, vL; flat out int vM;
void main(){ vec3 w = uO + (uX*aP.x + uY*aP.y + uZ*aP.z)*uS; vW = w; vL = aP; vN = uX*aN.x + uY*aN.y + uZ*aN.z; vM = int(aM + .5); gl_Position = uVP*vec4(w, 1.); }`;
const FS = HEAD + `
in vec3 vN, vW, vL; flat in int vM; out vec4 o;
uniform vec3 uX, uY, uZ, uLs, uUp, uSky, uHor, uGnd, uLc; uniform float uA; uniform int uMode;
float hash(float n){ return fract(sin(n*91.7)*43758.55); }
// a hexagonal tile's distance to its own edge, 0 at the gap (cells 1 across)
float hexEdge(vec2 p){ const vec2 s = vec2(1., 1.7320508); vec4 c = floor(vec4(p, p - vec2(.5, 1.))/s.xyxy) + .5; vec4 h = vec4(p - c.xy*s, p - (c.zw + .5)*s); vec2 q = abs(dot(h.xy, h.xy) < dot(h.zw, h.zw) ? h.xy : h.zw); return .5 - max(dot(q, s*.5), q.x); }
void main(){
  vec3 V = normalize(-vW), n = normalize(vN); if (dot(n, V) < -.12) n = -n;
  float r = length(vL.xz), th = atan(vL.x, -vL.z), ang = abs(th)*57.29578; int m = vM;
  float fy = fwidth(vL.y) + 1e-5, tw = m == 2 ? 1. : 0.;   // tw: how much of this pixel is heat shield
  if (m == 0) { float lim = (vL.y < 1.9 ? 108. : vL.y < ${SHIP.tileStep.toFixed(1)} ? 105. : 128.); float fa = max(fwidth(ang), .01); tw = fa > 20. ? step(ang, lim) : clamp((lim - ang)/fa + .5, 0., 1.); m = 1; }
  vec3 b = vec3(0.), bt = vec3(0.); float metal = 0., ro = .5, line = 0., lt = 0.;
  if (tw < 1.) {
    if (m == 1) {   // rolled steel: a weld every 1.83 m, each ring a shade of its own
      float k = vL.y/1.83, w = abs(fract(k + .5) - .5)*1.83; line = (1. - smoothstep(.02, .02 + fy*1.4, w))*clamp(.05/fy, .15, 1.);
      b = vec3(.86, .862, .86)*(.95 + .08*hash(floor(k)))*(1. - .30*line); metal = 1.; ro = .30 + .1*hash(floor(k) + 7.);
    } else if (m == 3) { b = vec3(.10, .105, .11); ro = .8; }
    else if (m == 4) { b = vec3(.44, .43, .42); metal = .85; ro = .42; }
    else if (m == 5) { b = vec3(.46, .465, .47); metal = .8; ro = .5; }
    else if (m == 6) { b = vec3(.72, .722, .72); metal = .9; ro = .42; }
    else { b = vec3(.90, .90, .88); ro = .6; }
  }
  if (tw > 0.) {   // the heat shield: black hexagons, their gaps showing only when near enough to see
    vec2 q = r > 4.52 ? vec2(vL.x, vL.y) : vec2(th*4.5, vL.y); q /= .27; float px = length(fwidth(q));
    float e = hexEdge(q), near = 1. - smoothstep(.12, .5, px); vec2 id = floor(q); lt = (1. - smoothstep(.03, .05 + px, e))*near;
    bt = vec3(.085, .09, .093)*(1. + .28*(hash(dot(id, vec2(1., 57.))) - .5)*near)*(1. - .55*lt);
  }
  if (uMode == 2) bt *= 1.7; b = mix(b, bt, tw); metal *= 1. - tw; ro = mix(ro, .58, tw);
  float dif = max(dot(n, uLs), 0.), h = dot(n, uUp);
  vec3 amb = h > 0. ? mix(uHor, uSky, h) : mix(uHor, uGnd, -h);
  vec3 Rv = reflect(-V, n); float hr = dot(Rv, uUp), toL = dot(Rv, uLs);
  // what the steel sees: sky over ground, and in the IXORA looks a studio with its one light, dark on the far side
  vec3 env = hr > 0. ? mix(uHor, uSky, sqrt(hr)) : mix(uHor, uGnd, sqrt(-hr));
  if (uMode != 1) env = mix(env, vec3(dot(env, vec3(.33))), .55)*mix(.40, 1.12, smoothstep(-.9, .7, toL))*(uMode == 2 ? 2.3 : 1.); else env += uLc*pow(max(toL, 0.), 24.)*.35;
  float fr = pow(1. - max(dot(n, V), 0.), 5.);
  vec3 f0 = mix(vec3(.04), b, metal), H = normalize(uLs + V); float sp = pow(max(dot(n, H), 0.), mix(180., 10., ro))*(1. - ro)*step(0., dot(n, uLs));
  float ambK = uMode == 0 ? .36 : .5, difK = uMode == 0 ? .62 : .95;
  vec3 c = b*(1. - metal)*(amb*ambK*2.*.6 + uLc*dif*difK) + b*metal*uLc*dif*.16 + (f0 + (1. - f0)*fr*.35)*env*mix(.55, 1., metal)*(1. - ro*.28) + f0*uLc*sp*1.6;
  o = vec4(c*uA, uA);
}`;

export class Vehicles {
  constructor(gl) {
    this.gl = gl; const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error('vehicle: ' + gl.getShaderInfoLog(x)); return x; };
    const p = this.p = gl.createProgram(), a = sh(gl.VERTEX_SHADER, VS), b = sh(gl.FRAGMENT_SHADER, FS); gl.attachShader(p, a); gl.attachShader(p, b); gl.linkProgram(p); gl.deleteShader(a); gl.deleteShader(b);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('vehicle: ' + gl.getProgramInfoLog(p));
    this.u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const x = gl.getActiveUniform(p, i); this.u[x.name] = gl.getUniformLocation(p, x.name); }
    this.mesh = { ship: this.upload(buildShip()), booster: this.upload(buildBooster()) };
  }
  upload(g) {
    const gl = this.gl, vao = gl.createVertexArray(), bufs = []; gl.bindVertexArray(vao);
    const put = (name, arr, n) => { const l = gl.getAttribLocation(this.p, name), b = gl.createBuffer(); bufs.push(b); if (l < 0) return; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 0, 0); };
    put('aP', g.P, 3); put('aN', g.N, 3); put('aM', g.M, 1);
    const ib = gl.createBuffer(); bufs.push(ib); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.I, gl.STATIC_DRAW); gl.bindVertexArray(null);
    return { vao, bufs, n: g.I.length };
  }
  /** `k`: 'ship' or 'booster'. fr: { VP, O, X, Y, Z, S }, look: { Ls, Up, env[4], a, mode } */
  draw(k, fr, look) {
    const gl = this.gl, u = this.u, m = this.mesh[k]; if (!m) return; gl.useProgram(this.p); gl.disable(gl.CULL_FACE);
    gl.uniformMatrix4fv(u.uVP, false, fr.VP); for (const [n, x] of [['uO', fr.O], ['uX', fr.X], ['uY', fr.Y], ['uZ', fr.Z], ['uLs', look.Ls], ['uUp', look.Up], ['uSky', look.env[0]], ['uHor', look.env[1]], ['uGnd', look.env[2]], ['uLc', look.env[3]]]) if (u[n]) gl.uniform3fv(u[n], x);
    gl.uniform1f(u.uS, fr.S); gl.uniform1f(u.uA, look.a); gl.uniform1i(u.uMode, look.mode);
    gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null);
  }
  dispose() { const gl = this.gl; for (const k in this.mesh) { const m = this.mesh[k]; m.bufs.forEach(b => gl.deleteBuffer(b)); gl.deleteVertexArray(m.vao); } this.mesh = {}; if (this.p) { gl.deleteProgram(this.p); this.p = null; } }
}
