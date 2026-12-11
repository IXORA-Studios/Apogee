import { starlinkGeo, genOf, GENS, SAT_VS, SAT_FS } from './starlink';
import { Starbase } from './starbase';
import { Plumes, Trails, Puffs, ENGINES } from './plume';
import { Imagery, IMAGERY_GLSL, EOX } from './imagery';
import { makeSwarm } from '../sky/swarm';
// The close view: the In orbit globe seen through a real camera, so it can tilt toward the horizon, turn, and come
// down to the surface (Google-Earth style), and so a Starship flight can be seen up close: ship and Super Heavy as
// models, stacked on the pad, separating at staging, each flying its own path. Built from the IXORA globe board
// (Globe v3: camera, relief, materials, the steel and tile shader, the fly-to and the zoom from the pearl into the ship).
// It is a second canvas laid over the flat globe: it fades in at the same view, and hands back the same way.
// Loaded only when first used. Draws only while something moves.

const RE_KM = 6371, HR = 8848 / 6371000, M = 1 / 6371000, D2R = Math.PI / 180, T15 = Math.tan(15 * D2R);
const BOOSTER_H = 71, STACK = 70.4; // Super Heavy's height; where the ship's base sits on it

// ---------------- vectors and matrices (y-up world, Earth radius 1) ----------------
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const v3 = (lon, lat, r = 1) => { const c = Math.cos(lat * D2R); return [c * Math.cos(lon * D2R) * r, Math.sin(lat * D2R) * r, -c * Math.sin(lon * D2R) * r]; };
const toLL = p => { const r = Math.hypot(p[0], p[1], p[2]); return [Math.atan2(-p[2], p[0]) / D2R, Math.asin(p[1] / r) / D2R, r]; };
const yup = p => [p[0], p[2], -p[1]]; // Apogee's Earth-fixed z-up → this view's y-up
const frame = (lon, lat) => { const l = lon * D2R, f = lat * D2R; return { U: v3(lon, lat), E: [-Math.sin(l), 0, -Math.cos(l)], N: [-Math.sin(f) * Math.cos(l), Math.cos(f), Math.sin(f) * Math.sin(l)] }; };
const persp = (fy, a, n, f, oy) => { const t = 1 / Math.tan(fy / 2); return [t / a, 0, 0, 0, 0, t, 0, 0, 0, oy, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; };
const m4 = (a, b) => { const o = new Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
function inv4(a) {
  const o = new Array(16);
  const b00 = a[0] * a[5] - a[1] * a[4], b01 = a[0] * a[6] - a[2] * a[4], b02 = a[0] * a[7] - a[3] * a[4], b03 = a[1] * a[6] - a[2] * a[5], b04 = a[1] * a[7] - a[3] * a[5], b05 = a[2] * a[7] - a[3] * a[6];
  const b06 = a[8] * a[13] - a[9] * a[12], b07 = a[8] * a[14] - a[10] * a[12], b08 = a[8] * a[15] - a[11] * a[12], b09 = a[9] * a[14] - a[10] * a[13], b10 = a[9] * a[15] - a[11] * a[13], b11 = a[10] * a[15] - a[11] * a[14];
  const d = 1 / (b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06);
  o[0] = (a[5] * b11 - a[6] * b10 + a[7] * b09) * d; o[1] = (a[2] * b10 - a[1] * b11 - a[3] * b09) * d; o[2] = (a[13] * b05 - a[14] * b04 + a[15] * b03) * d; o[3] = (a[10] * b04 - a[9] * b05 - a[11] * b03) * d;
  o[4] = (a[6] * b08 - a[4] * b11 - a[7] * b07) * d; o[5] = (a[0] * b11 - a[2] * b08 + a[3] * b07) * d; o[6] = (a[14] * b02 - a[12] * b05 - a[15] * b01) * d; o[7] = (a[8] * b05 - a[10] * b02 + a[11] * b01) * d;
  o[8] = (a[4] * b10 - a[5] * b08 + a[7] * b06) * d; o[9] = (a[1] * b08 - a[0] * b10 - a[3] * b06) * d; o[10] = (a[12] * b04 - a[13] * b02 + a[15] * b00) * d; o[11] = (a[9] * b02 - a[8] * b04 - a[11] * b00) * d;
  o[12] = (a[5] * b07 - a[4] * b09 - a[6] * b06) * d; o[13] = (a[0] * b09 - a[1] * b07 + a[2] * b06) * d; o[14] = (a[13] * b01 - a[12] * b03 - a[14] * b00) * d; o[15] = (a[8] * b03 - a[9] * b01 + a[10] * b00) * d;
  return o;
}
const gmst = ms => (280.46061837 + 360.98564736629 * (ms - 946728000000) / 864e5) % 360;
const wrap = l => ((l % 360) + 540) % 360 - 180;
function sunLL(ms) {
  const d = (ms - 946728000000) / 864e5, g = (357.529 + .98560028 * d) * D2R, q = 280.459 + .98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + .02 * Math.sin(2 * g)) * D2R, e = (23.439 - 3.6e-7 * d) * D2R;
  return [wrap(Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / D2R - gmst(ms)), Math.asin(Math.sin(e) * Math.sin(L)) / D2R];
}
const ease = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

// ---------------- springs: response (s), damping (1 = no bounce) ----------------
const sp = (x, resp = .5) => { const s = { x, v: 0, t: x, on: false, eps: .0005 }; spSet(s, resp, 1); return s; };
function spSet(s, resp, damp) { s.k = Math.pow(2 * Math.PI / resp, 2); s.c = 4 * Math.PI * damp / resp; }
const snap = (s, x) => { s.x = s.t = x; s.v = 0; s.on = false; };
const to = (s, t, v, resp, damp) => { s.t = t; if (v != null) s.v = v; if (resp) spSet(s, resp, damp || 1); s.on = true; };
function spStep(s, dt) {
  if (!s.on) return false;
  const n = Math.max(1, Math.ceil(dt / .004)), h = dt / n;
  for (let i = 0; i < n; i++) { const a = -s.k * (s.x - s.t) - s.c * s.v; s.v += a * h; s.x += s.v * h; }
  if (Math.abs(s.x - s.t) < s.eps && Math.abs(s.v) < s.eps * 8) { s.x = s.t; s.v = 0; s.on = false; }
  return true;
}

// ---------------- the models (metres; nose +Y, belly -Z) ----------------
function geo() {
  const P = [], N = [], Mt = [], I = [];
  const vert = (p, n, m) => { P.push(p[0], p[1], p[2]); N.push(n[0], n[1], n[2]); Mt.push(m); return P.length / 3 - 1; };
  const lathe = (prof, cx, cz, seg, m, y0 = 0) => {
    const base = P.length / 3;
    for (let i = 0; i < prof.length; i++) {
      const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)], dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1;
      for (let s = 0; s <= seg; s++) { const t = s / seg * Math.PI * 2, c = Math.cos(t), z = Math.sin(t); vert([cx + c * prof[i][0], prof[i][1] + y0, cz + z * prof[i][0]], [c * dy / l, -dr / l, z * dy / l], m); }
    }
    for (let i = 0; i < prof.length - 1; i++) for (let s = 0; s < seg; s++) { const a = base + i * (seg + 1) + s, b = a + seg + 1; I.push(a, b, a + 1, a + 1, b, b + 1); }
  };
  // a closed prism from a polygon in the XY plane, at depth z0..z1 (optionally turned about Y)
  const prism = (pts, z0, z1, m, mirror, rot = 0, y0 = 0) => {
    const f = mirror ? -1 : 1, n = pts.length, base = P.length / 3, cr = Math.cos(rot), sr = Math.sin(rot);
    const R = p => [p[0] * cr + p[2] * sr, p[1] + y0, -p[0] * sr + p[2] * cr];
    for (const zz of [z1, z0]) for (const p of pts) vert(R([p[0] * f, p[1], zz]), R([0, 0, zz === z1 ? 1 : -1]).map((x, i) => i === 1 ? x - y0 : x), m);
    for (let i = 1; i < n - 1; i++) { I.push(base, base + i, base + i + 1); I.push(base + n, base + n + i + 1, base + n + i); }
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n], nx = (b[1] - a[1]) * f, ny = -(b[0] - a[0]), l = Math.hypot(nx, ny) || 1, q = P.length / 3, nn = R([nx / l, ny / l, 0]); nn[1] -= y0;
      vert(R([a[0] * f, a[1], z1]), nn, m); vert(R([b[0] * f, b[1], z1]), nn, m); vert(R([b[0] * f, b[1], z0]), nn, m); vert(R([a[0] * f, a[1], z0]), nn, m);
      I.push(q, q + 1, q + 2, q, q + 2, q + 3);
    }
  };
  const box = (x0, x1, y0, y1, z0, z1, m, rot = 0) => prism([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1, m, false, rot);
  return { P, N, Mt, I, lathe, prism, box };
}
// Starship (the IXORA board's drawing): steel hull with a tiled belly, chines, four flaps on hinge fairings, a raceway,
// RCS pods, a quick-disconnect plate and six Raptors (3 sea level, 3 vacuum)
function shipGeo() {
  const g = geo(), { lathe, prism, box } = g;
  const body = [[0.01, 2.6], [3.9, 2.6], [4.35, 3.0], [4.5, 3.8]];
  for (let y = 5; y <= 36; y += 1.5) body.push([4.5, y]);
  for (let i = 1; i <= 22; i++) { const t = i / 22; body.push([4.5 * Math.pow(Math.max(0, 1 - Math.pow(t, 1.85)), .55), 36 + t * 14.8]); }
  body.push([0.25, 50.95], [0.01, 51.05]);
  lathe(body, 0, 0, 96, 0);
  lathe([[0.01, 2.62], [3.9, 2.62]], 0, 0, 48, 3);
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI * 2 / 3, cx = Math.cos(a) * 1.35, cz = Math.sin(a) * 1.35;
    lathe([[.55, 2.6], [.42, 2.35], [.34, 2.15], [.5, 1.6], [.68, 0.95], [.76, 0.55], [.8, 0.5]], cx, cz, 24, 2);
    lathe([[.8, 0.5], [.72, 0.5]], cx, cz, 24, 2);
  }
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI * 2 / 3 + Math.PI / 3, cx = Math.cos(a) * 3.0, cz = Math.sin(a) * 3.0;
    lathe([[.6, 2.6], [.42, 2.3], [.55, 1.9], [.9, 1.2], [1.15, 0.4], [1.24, -0.4], [1.27, -0.45]], cx, cz, 32, 2);
    lathe([[1.27, -0.45], [1.18, -0.45]], cx, cz, 32, 2);
  }
  for (const sx of [1, -1]) prism([[4.42, 4.2], [4.95, 5.0], [4.95, 35.5], [4.42, 37.2]], -.55, -.25, 5, sx < 0);
  for (const sx of [1, -1]) { prism([[4.6, 3.2], [8.6, 4.4], [8.9, 11.8], [8.3, 12.6], [4.6, 16.2]], -1.75, -1.15, 1, sx < 0); prism([[4.05, 3.6], [5.25, 4.0], [5.35, 15.2], [4.05, 16.0]], -1.9, -.6, 4, sx < 0); }
  for (const sx of [1, -1]) { prism([[3.95, 37.6], [6.9, 39.3], [6.5, 43.6], [5.6, 44.4], [2.9, 46.4]], -1.35, -0.85, 1, sx < 0); prism([[3.6, 37.9], [4.45, 38.3], [3.35, 45.6], [2.6, 46.0]], -1.45, -.35, 4, sx < 0); }
  box(-.32, .32, 5.5, 35.5, 4.38, 4.78, 4);
  for (const y of [9.5, 41.5]) for (const sx of [1, -1]) box(sx * 3.5 - .35, sx * 3.5 + .35, y, y + 1.1, 2.55, 3.25, 4);
  box(-1.1, 1.1, 6.0, 8.4, -4.62, -4.35, 3);
  return g;
}
// Super Heavy: a 71 m steel booster; an aft skirt and engine shield; 33 Raptors (3 centre, 10 middle ring, 20 outer);
// four grid fins and their mounts near the top; the vented hot-staging ring; two raceways and the chilldown vents
function boosterGeo() {
  const g = geo(), { lathe, prism, box } = g;
  const body = [[0.01, 1.2], [3.6, 1.2], [4.25, 1.6], [4.5, 2.4]];
  for (let y = 4; y <= 66; y += 2) body.push([4.5, y]);
  body.push([4.5, 67.6], [4.5, 68.0]);
  lathe(body, 0, 0, 96, 4);
  // hot-staging ring: a dark vented band and its cap
  lathe([[4.56, 68.0], [4.56, 70.9]], 0, 0, 96, 7);
  lathe([[4.56, 70.9], [4.2, 71.0], [0.01, 71.0]], 0, 0, 64, 3);
  lathe([[0.01, 1.25], [4.0, 1.25]], 0, 0, 48, 3);
  // engines: sea-level Raptors, bells pointing down
  const bell = [[.5, 1.2], [.38, .95], [.3, .75], [.45, .2], [.62, -.45], [.7, -.9], [.73, -.95]];
  const ring = (n, r, off) => { for (let k = 0; k < n; k++) { const a = k * Math.PI * 2 / n + off, cx = Math.cos(a) * r, cz = Math.sin(a) * r; lathe(bell, cx, cz, 18, 2); lathe([[.73, -.95], [.66, -.95]], cx, cz, 18, 2); } };
  ring(3, .9, 0); ring(10, 2.45, .2); ring(20, 3.75, .05);
  // grid fins at 45° about the hull, on dark mounts; the lattice is drawn in the shader (material 6)
  for (let k = 0; k < 4; k++) {
    const rot = Math.PI / 4 + k * Math.PI / 2;
    box(4.45, 7.3, 64.9, 65.8, -1.55, 1.55, 6, rot);
    box(4.3, 4.95, 64.3, 66.5, -.55, .55, 3, rot);
  }
  // raceways and chilldown vents
  for (const rot of [0, Math.PI]) box(-.35, .35, 4, 66, 4.38, 4.85, 4, rot);
  for (let k = 0; k < 4; k++) box(-.25, .25, 62.2, 63.0, 4.4, 4.75, 3, k * Math.PI / 2 + .3);
  return g;
}
// plumes: a soft cone of light below the engines (material 8), drawn additively

// ---------------- shaders ----------------
const HEAD = '#version 300 es\nprecision highp float;\n';
const PLANET_VS = HEAD + `
in vec2 aLL; uniform mat4 uVP; uniform vec3 uEye; uniform sampler2D uElev, uElevLo; uniform float uDisp, uHs, uHiK;
out vec2 vUV; out vec3 vN; out vec3 vP;
void main(){
  vec2 uv = vec2(aLL.x/6.2831853+.5, .5-aLL.y/3.1415927);
  float h = mix(textureLod(uElevLo, uv, 0.).r, textureLod(uElev, uv, 0.).r, uHiK)*uHs;
  float c = cos(aLL.y); vec3 n = vec3(c*cos(aLL.x), sin(aLL.y), -c*sin(aLL.x));
  vec3 p = n*(1.+h*uDisp); vUV = uv; vN = n; vP = p;
  gl_Position = uVP*vec4(p-uEye, 1.);
}`;
const PLANET_FS = HEAD + `
in vec2 vUV; in vec3 vN; in vec3 vP; out vec4 o;
uniform sampler2D uDay, uNight, uElev; uniform vec3 uSun, uL, uEye; uniform int uMode; uniform float uLights, uNs, uHs, uHasDay; uniform vec2 uET;
uniform sampler2D uElevLo; uniform float uHiK;
${IMAGERY_GLSL(8)}
float H(vec2 u){ float a = texture(uElev,u).r; if (uHiK < 1.) a = mix(texture(uElevLo,u).r, a, uHiK); return a*uHs; }
float Mk(vec2 u){ float a = texture(uElev,u).g; if (uHiK < 1.) a = mix(texture(uElevLo,u).g, a, uHiK); return a; }
vec3 irid(float t){ return .55+.45*cos(6.2831853*(vec3(0.,.33,.67)+t)); }
void main(){
  vec3 N = normalize(vN);
  float lat = asin(clamp(N.y,-1.,1.)), lon = atan(-N.z,N.x), cl = max(cos(lat),.06);
  vec3 E = vec3(-sin(lon),0.,-cos(lon)), Nn = vec3(-sin(lat)*cos(lon), cos(lat), sin(lat)*sin(lon));
  vec2 du = vec2(uET.x,0.), dv = vec2(0.,uET.y);
  float sx = (H(vUV+du)-H(vUV-du))*uNs/(2.*cl*6.2831853*uET.x), sy = (H(vUV-dv)-H(vUV+dv))*uNs/(2.*3.1415927*uET.y);
  vec3 n = normalize(N - sx*E - sy*Nn), V = normalize(uEye - vP);
  float sd = dot(N,uSun), day = smoothstep(-.1,.1,sd), mask = Mk(vUV), h = H(vUV);
  vec3 lt = texture(uNight, vUV).rgb; float lum = dot(lt, vec3(.3,.5,.2));
  float fres = pow(1.-max(dot(N,V),0.), 3.);
  vec3 col;
  if (uMode == 1 && uHasDay > .5) {
    vec3 dc = pow(imagery(texture(uDay, vUV).rgb), vec3(1.08));
    float dif = clamp(dot(n,uSun)*1.15+.06, 0., 1.)*smoothstep(-.12,.05,sd);
    col = dc*(.03+dif);
    col += (1.-mask)*pow(max(dot(reflect(-uSun,N),V),0.),90.)*.55*day*vec3(1.,.95,.85);
    col += pow(lt, vec3(1.35))*(1.-day)*2.1*vec3(1.,.8,.52)*uLights;
    col = mix(col, vec3(.32,.58,1.)*(.08+.9*smoothstep(-.25,.45,sd)), fres*.75);
    { float ea = length(uEye) - 1., thick = 1. - smoothstep(12., 70., ea*6371.), dk = length(vP - uEye)*6371.;
      float hzA = thick*(1. - exp(-dk/140.)); vec3 hz = mix(vec3(.62,.78,.96), vec3(.36,.5,.72), .45)*mix(.06, 1., smoothstep(-.12, .15, dot(normalize(uEye), uSun)));
      col = mix(col, hz, hzA); }
  } else {
    bool dark = uMode == 2;
    vec3 land = dark ? vec3(.19,.2,.21) : vec3(.966,.957,.937), sea = dark ? vec3(.075,.086,.092) : vec3(.835,.82,.784);
    float dl = dot(n,uL), dN = dot(N,uL);
    vec2 ld = vec2(dot(uL,E)/cl/6.2831853, -dot(uL,Nn)/3.1415927); ld = normalize(ld+1e-6)*length(fwidth(vUV))*1.8;
    float mL = Mk(vUV+ld), mD = Mk(vUV-ld), isL = step(.5, mask);
    vec3 lc = land*(dark ? (.62+.6*max(dl,0.)) : (.74+.3*dl)), sc = sea*(.95+.06*dN);
    col = mix(sc, lc, isL);
    col += isL*step(mL,.5)*(dark ? .14 : .22);
    col *= 1. - isL*step(mD,.5)*(dark ? .35 : .16);
    col *= 1. - (1.-isL)*step(.5,mL)*(dark ? .3 : .13);
    // engraved height lines every 400 m
    float f = h*8848./400., w = max(fwidth(f), 1e-4), dd = abs(fract(f-.5)-.5)/w;
    float line = (1.-clamp(dd-.25,0.,1.))*step(.03,h)*isL*clamp(1.6-w*3.,0.,1.);
    vec3 lcol = mix(dark ? vec3(0.) : vec3(.48,.5,.5), dark ? vec3(.92) : vec3(1.), step(dN, dl));
    col = mix(col, lcol, line*(dark ? .3 : .42)*.55);
    col *= mix(dark ? .5 : .82, 1., day);
    float tw = fwidth(sd) + 1e-5, term = max(0., 1. - abs(sd)/(tw*1.1))*(dark ? .55 : .75), pc = cos(lon*3.);
    col = mix(col, vec3(.86 + .1*pc, .9, .96 - .06*pc), term);
    vec3 warm = vec3(1.,.74,.5);
    col = dark ? col + pow(lt,vec3(1.5))*(1.-day)*1.5*warm*uLights : mix(col, vec3(.97,.7,.5), clamp(pow(lum,1.4)*(1.-day)*1.8,0.,.7)*uLights);
    col *= 1. - (dark ? .35 : .14)*fres;
    col += irid(dot(N,uL)*.6)*fres*(dark ? .1 : .06);
  }
  o = vec4(col, 1.);
}`;
const HALO_VS = HEAD + `const vec2 P[3] = vec2[3](vec2(-1.,-1.), vec2(3.,-1.), vec2(-1.,3.));
out vec2 vQ; void main(){ vQ = P[gl_VertexID]; gl_Position = vec4(P[gl_VertexID], 0., 1.); }`;
const HALO_FS = HEAD + `
in vec2 vQ; out vec4 o; uniform vec3 uXA, uYA, uZA; uniform vec3 uFv; uniform vec3 uEye, uSun, uL; uniform int uMode;
vec3 irid(float t){ return .55+.45*cos(6.2831853*(vec3(0.,.33,.67)+t)); }
void main(){
  // the ray through this pixel, straight from the camera's axes (no matrix inverse: it loses precision close to the ground)
  vec3 dir = normalize(uXA*(vQ.x*uFv.x) + uYA*((vQ.y + uFv.z)*uFv.y) - uZA);
  float t = -dot(uEye, dir); vec3 q = uEye + dir*max(t,0.); float b = length(q);
  vec3 up = normalize(uEye); float ea = length(uEye) - 1., thick = 1. - smoothstep(12., 70., ea*6371.);
  vec4 sky = vec4(0.);
  if (uMode != 0 && thick > .01) {
    float el = dot(dir, up), dayS = smoothstep(-.12, .15, dot(up, uSun));
    vec3 zen = uMode == 1 ? vec3(.12,.32,.78) : vec3(.12,.13,.14), hor = uMode == 1 ? vec3(.62,.78,.96) : vec3(.24,.27,.28);
    vec3 sc = mix(hor, zen, smoothstep(-.02, .5, el)) * (uMode == 1 ? mix(.06, 1., dayS) : 1.);
    float sa = thick * (uMode == 1 ? mix(.5, 1., dayS) : .9);
    sky = vec4(sc*sa, sa);
  }
  if (b < 1.) { if (uMode == 1 && thick > .01) { float dS = smoothstep(-.12, .15, dot(up, uSun)); vec3 hz = mix(vec3(.62,.78,.96), vec3(.36,.5,.72), .45)*mix(.06, 1., dS); o = vec4(hz*thick, thick) + sky*(1. - thick); } else o = sky; return; }
  vec3 qn = q/b; float g1 = exp(-(b-1.)/.016)*step(0.,t), g2 = exp(-(b-1.)/.05)*.22*step(0.,t), g = g1 + g2;
  vec3 col; float a;
  if (uMode == 1) { float s = smoothstep(-.35,.5,dot(qn,uSun)); col = mix(vec3(.25,.45,1.), vec3(.55,.78,1.), s); a = g*(.12+.88*s); }
  else { float s = smoothstep(-.7,.9,dot(qn,uL)); col = mix(vec3(1.), irid(dot(qn,uL)*.7+.1), .7*g1/max(g,1e-4)); a = g*(uMode==2 ? .45 : .6)*(.35+.65*s); }
  // seen from far, the flat globe's halo: a soft lilac-to-mint rim (keeps the hand-over seamless)
  float far = smoothstep(.6, 2.2, length(uEye) - 1.), hh = pow(max(0., 1. - (b - 1.)/.09), 3.)*step(0.,t);
  vec3 fc = uMode == 1 ? vec3(.36,.6,1.) : mix(vec3(.88,.85,.97), vec3(.82,.94,.9), .5 + .5*dot(qn, uL));
  float fa = hh*(uMode == 0 ? .5 : .28);
  col = mix(col, fc, far); a = mix(a, fa, far);
  a = clamp(a,0.,1.)*(1. - thick); o = vec4(col*a, a);
  o = o + sky*(1. - o.a);
}`;
const SHIP_VS = HEAD + `
in vec3 aP; in vec3 aN; in float aM; uniform mat4 uVP; uniform vec3 uO, uX, uY, uZ; uniform float uS;
out vec3 vN; out vec3 vL; out vec3 vNl; out float vM;
void main(){ vec3 w = uO + (uX*aP.x + uY*aP.y + uZ*aP.z)*uS; vN = uX*aN.x + uY*aN.y + uZ*aN.z; vNl = aN; vL = aP; vM = aM; gl_Position = uVP*vec4(w,1.); }`;
const SHIP_FS = HEAD + `
in vec3 vN; in vec3 vL; in vec3 vNl; in float vM; out vec4 o; uniform vec3 uLs, uV, uUp, uF, uSky, uHor, uGnd, uLc; uniform float uA, uPl, uBoost;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
const vec2 HS = vec2(1., 1.7320508);
vec4 hexg(vec2 p){ vec4 c = floor(vec4(p, p - vec2(.5, .8660254))/HS.xyxy) + .5; vec4 h = vec4(p - c.xy*HS, p - (c.zw + .5)*HS); return dot(h.xy,h.xy) < dot(h.zw,h.zw) ? vec4(h.xy, c.xy) : vec4(h.zw, c.zw + .5); }
float hexd(vec2 q){ q = abs(q); return max(dot(q, HS*.5), q.x); }
vec3 env(vec3 r){ float h = dot(r, uUp); return h > 0. ? mix(uHor, uSky, smoothstep(0., .45, h)) : mix(uHor, uGnd, smoothstep(0., .18, -h)); }
// materials: 0 hull (tiles on the windward side), 1 flap, 2 engine, 3 dark metal, 4 steel, 5 tile, 6 grid fin, 7 hot-stage ring, 8 plume
void main(){
  if (vM > 7.5) { // the plume: hot white at the bell, cooling to blue, fading with length and at its edge
    float u = clamp(-vL.y/uPl, 0., 1.), edge = pow(abs(dot(normalize(vN), normalize(uV))), 1.4);
    vec3 c = mix(vec3(1., .93, .8), uBoost > .5 ? vec3(1., .55, .25) : vec3(.55, .7, 1.), smoothstep(0., .35, u));
    float a = (1. - u)*(1. - u)*edge*.85*uA; o = vec4(c*a, 0.); return;
  }
  vec3 n = normalize(vN); if (!gl_FrontFacing && vM > 1.5 && vM < 2.5) n = -n;
  vec3 v = normalize(uV), r = reflect(-v, n);
  float NoV = max(dot(n, v), 0.), dif = max(dot(n, uLs), 0.), fill = max(dot(n, uF), 0.)*.2, fr = pow(1. - NoV, 5.);
  vec3 h = normalize(uLs + v); float NoH = max(dot(n, h), 0.);
  float rr = length(vL.xz), ang = atan(vL.x, -vL.z);
  vec2 tp; bool tile = false;
  if (vM < .5) { tp = vec2(ang*max(rr, .6), vL.y)/.42; vec4 g = hexg(tp); float ac = g.z*HS.x*.42/max(rr, .6); tile = abs(ac) < 1.48 + .05*sin(vL.y*.7); }
  else if (vM < 1.5) { tp = vL.xy/.42; tile = vNl.z < -.5; }
  else if (vM > 4.5 && vM < 5.5) { tp = vec2(vL.y, vL.z)/.42; tile = true; }
  vec3 col;
  if (tile) {
    vec4 g = hexg(tp); float w = fwidth(tp.x)*1.5;
    float gap = smoothstep(.5 - .035 - w, .5 - .035 + w, hexd(g.xy)) * (1. - smoothstep(.15, .6, w));
    vec3 tc = vec3(.052, .055, .06)*(1. + (.5*hash(g.zw) - .25)*(1. - smoothstep(.2, .8, w)));
    tc *= 1. - .55*gap;
    col = tc*(.3 + dif*1.6*uLc + fill) + env(r)*(.03 + .3*fr) + pow(NoH, 20.)*.1*uLc*(1. - .6*gap);
  } else if (vM > 1.5 && vM < 2.5) {
    if (!gl_FrontFacing) { col = vec3(.03, .028, .026)*(.4 + dif*.6); }
    else { vec3 tint = mix(vec3(.30, .31, .34), vec3(.48, .38, .26), smoothstep(.3, 1.2, vL.y - floor(vL.y/3.)*3.)); vec3 F = tint + (1. - tint)*fr*.5; col = env(r)*F*.75 + tint*dif*.25*uLc + pow(NoH, 40.)*.6*uLc; }
  } else if (vM > 2.5 && vM < 3.5) {
    col = vec3(.05, .048, .045)*(.4 + dif*.8*uLc + fill) + env(r)*.03;
  } else if (vM > 5.5 && vM < 6.5) {
    // grid fin: a dark steel lattice (cells 0.35 m), light through the holes
    vec2 q = vL.xz/.35; vec2 f2 = abs(fract(q) - .5); float web = step(.36, max(f2.x, f2.y));
    vec3 base = vec3(.22, .22, .23); col = mix(vec3(.02), base*(.35 + dif*.9*uLc) + env(r)*.12, web) + pow(NoH, 30.)*.25*uLc*web;
  } else if (vM > 6.5 && vM < 7.5) {
    // hot-staging ring: dark steel with vent slots
    float sl = step(.55, fract((ang + 3.1416)/.1309))*step(68.5, vL.y)*step(vL.y, 70.4);
    col = mix(vec3(.16, .155, .15)*(.4 + dif*.9*uLc) + env(r)*.1, vec3(.01), sl);
  } else {
    // 304L stainless: sheets every 1.8 m and 22.5°, brushed along the hoop, mostly what it reflects
    float sheetY = floor(vL.y/1.8), sheetA = floor((ang + 3.1416)/.3927), s = hash(vec2(sheetY, sheetA + vM*7.));
    vec3 base = vec3(.60, .605, .61)*(.965 + .07*s);
    base = mix(base, vec3(.66, .58, .46), .35*smoothstep(6., 2.6, vL.y)*float(vM < .5 || uBoost > .5));
    float seam = max(step(.975, fract(vL.y/1.8)), step(.988, fract((ang + 3.1416)/.3927)))*float(vM < .5 || vM > 3.5);
    float brush = .93 + .07*hash(vec2(floor(vL.y*48.), sheetA));
    vec3 F = base + (1. - base)*fr;
    float an = pow(NoH, 9.)*.32 + pow(NoH, 60.)*.7 + pow(NoH, 300.)*1.4;
    vec3 er = mix(env(r), env(normalize(r + n*1.4)), .45);
    float dk = .3 + .6*(1. - dot(uSky, vec3(.3, .59, .11)));
    col = er*F*brush*(1. - .35*seam) + base*dif*dk*uLc + an*uLc*(1. - .5*seam) + base*fill*.15;
  }
  o = vec4(col*uA, uA);
}`;

// ---------------- the view ----------------
export class CloseView {
  /**
   * host: the globe's stage (position: relative). api: {
   *   mode(): 'ixora'|'earth'|'graphite', launch(): {P, l} | null, time(): seconds of flight time (or null),
   *   now(): ms, elev: HTMLImageElement, day(): HTMLImageElement|null, night(): HTMLImageElement|null,
   *   onLeave(state), onChange(info), motion(): bool, say(text) }
   */
  constructor(host, api) {
    this.host = host; this.api = api; this.alive = false;
    this.lon = sp(0); this.lat = sp(0); this.ld = sp(0); this.tilt = sp(0); this.head = sp(0); this.alt = 0;
    this.focus = null; this.fl = null; this.pts = new Map(); this.g = null; this.dirty = true; this.fadeIn = 0; this.target = 'ship';
    const cv = this.cv = document.createElement('canvas'); cv.className = 'gclose'; cv.setAttribute('aria-hidden', 'true');
    const ov = this.ov = document.createElement('canvas'); ov.className = 'gclose gclose-ov'; ov.tabIndex = -1;
    const hud = this.hud = document.createElement('div'); hud.className = 'gchud';
    host.append(cv, ov, hud);
    this.c2 = ov.getContext('2d');
    const gl = this.gl = cv.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: true });
    if (!gl) { this.dispose(); throw new Error('webgl2'); }
    this.initGL();
    const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); (this.offs = this.offs || []).push(() => el.removeEventListener(ev, fn, o)); };
    on(ov, 'pointerdown', e => this.down(e)); on(ov, 'pointermove', e => this.move(e)); on(ov, 'pointerup', e => this.up(e)); on(ov, 'pointercancel', e => this.up(e));
    on(ov, 'wheel', e => this.wheel(e), { passive: false }); on(ov, 'contextmenu', e => e.preventDefault()); on(ov, 'dblclick', e => this.dbl(e));
    on(window, 'keydown', e => this.key(e), true);
    this.ro = new ResizeObserver(() => { this.dirty = true; }); this.ro.observe(host);
  }
  // ---------------- GL ----------------
  sh(type, src) { const gl = this.gl, s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn(gl.getShaderInfoLog(s)); return s; }
  prog(vs, fs) {
    const gl = this.gl, p = gl.createProgram(); gl.attachShader(p, this.sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, this.sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    return { p, u };
  }
  initGL() {
    const gl = this.gl;
    this.pE = this.prog(PLANET_VS, PLANET_FS); this.pH = this.prog(HALO_VS, HALO_FS); this.pM = this.prog(SHIP_VS, SHIP_FS); this.pS = this.prog(SAT_VS, SAT_FS); this.satMesh = {};
    // the planet: one displaced grid
    const NX = 480, NY = 240, ll = new Float32Array((NX + 1) * (NY + 1) * 2); let k = 0;
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) { ll[k++] = (i / NX * 2 - 1) * Math.PI; ll[k++] = (.5 - j / NY) * Math.PI; }
    const idx = new Uint32Array(NX * NY * 6); k = 0;
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const a = j * (NX + 1) + i, b = a + NX + 1; idx[k++] = a; idx[k++] = b; idx[k++] = a + 1; idx[k++] = a + 1; idx[k++] = b; idx[k++] = b + 1; }
    this.vaoE = gl.createVertexArray(); gl.bindVertexArray(this.vaoE);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, ll, gl.STATIC_DRAW);
    const la = gl.getAttribLocation(this.pE.p, 'aLL'); gl.enableVertexAttribArray(la); gl.vertexAttribPointer(la, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); this.nE = idx.length;
    gl.bindVertexArray(null);
    this.mSh = this.mesh(shipGeo()); this.mBo = this.mesh(boosterGeo());

    // textures: elevation (needed), then day and night when the app has them
    this.tex = {}; this.texSet('elev', this.api.elev, false);
    // the 8K relief (about 5 km a pixel, from the IXORA globe board) streams in where the device can hold it
    if (gl.getParameter(gl.MAX_TEXTURE_SIZE) >= 8192) { const im = new Image(); im.decoding = 'async'; im.onload = () => { this.hiImg = im; this.dirty = true; this.kick(); }; im.src = 'tex/elevation-8k.jpg'; }
  }
  mesh(g, y0 = 0) {
    const gl = this.gl, vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const P = y0 ? g.P.map((x, i) => (i % 3 === 1 ? x + y0 : x)) : g.P;
    const put = (name, arr, n) => { const loc = gl.getAttribLocation(this.pM.p, name); if (loc < 0) return; gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0); };
    put('aP', P, 3); put('aN', g.N, 3); put('aM', g.Mt, 1);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(g.I), gl.STATIC_DRAW);
    gl.bindVertexArray(null); return { vao, n: g.I.length };
  }
  texSet(k, img, mip) {
    if (!img || this.tex[k] || !img.complete || !img.naturalWidth) return;
    const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    if (mip) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
    else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.tex[k] = t; if (k === 'elev' || k === 'elevHi') { this.eW = img.naturalWidth; this.eH = img.naturalHeight; } this.dirty = true;
  }
  // the imagery's credit, shown while its tiles are on screen (CC BY 4.0 asks for it)
  credit(on) {
    if (!!on === !!this.crOn) return; this.crOn = !!on;
    if (!this.crEl) { const a = document.createElement('a'); a.className = 'gccredit mono'; a.href = EOX.link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = EOX.credit; this.host.appendChild(a); this.crEl = a; }
    this.crEl.style.display = on ? '' : 'none';
  }
  // ---------------- camera ----------------
  size() {
    const r = this.host.getBoundingClientRect(), W = Math.max(1, r.width), H = Math.max(1, r.height), dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this.W !== W || this.H !== H || this.dpr !== dpr) { this.W = W; this.H = H; this.dpr = dpr; for (const c of [this.cv, this.ov]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); } this.dirty = true; }
  }
  view() {
    const lon = this.lon.x, lat = this.lat.x, F = frame(lon, lat), h = this.head.x * D2R, t = this.tilt.x * D2R;
    const T = mul(F.U, 1 + this.alt), fw = add(mul(F.N, Math.cos(h)), mul(F.E, Math.sin(h)));
    const d = Math.exp(this.ld.x), back = add(mul(F.U, Math.cos(t)), mul(fw, -Math.sin(t)));
    const eye = add(T, mul(back, d)), zA = back, yA = nrm(add(mul(F.U, Math.sin(t)), mul(fw, Math.cos(t)))), xA = cross(yA, zA);
    const V = [xA[0], yA[0], zA[0], 0, xA[1], yA[1], zA[1], 0, xA[2], yA[2], zA[2], 0, 0, 0, 0, 1];
    const re = Math.hypot(...eye), altE = re - 1, mx = HR * this.exag(altE) * 1.05;
    const near = Math.max(1e-7, (altE - mx) * .5), far = re + 1.3;
    const P = persp(30 * D2R, this.W / this.H, near, far, this.oy);
    return { eye, T, d, F, V, P, VP: m4(P, V), altE, xA, yA, zA };
  }
  exag(altE) { const t = Math.min(1, Math.max(0, (Math.log(Math.max(altE, 1e-5)) - Math.log(.004)) / (Math.log(2.6) - Math.log(.004)))); return 1 + 24 * t * t * (3 - 2 * t); }
  proj(v, p) {
    const q = sub(p, v.eye), Mx = v.VP;
    const x = Mx[0] * q[0] + Mx[4] * q[1] + Mx[8] * q[2] + Mx[12], y = Mx[1] * q[0] + Mx[5] * q[1] + Mx[9] * q[2] + Mx[13], w = Mx[3] * q[0] + Mx[7] * q[1] + Mx[11] * q[2] + Mx[15];
    if (w <= 1e-9) return null; return [(x / w * .5 + .5) * this.W, (1 - (y / w * .5 + .5)) * this.H, w];
  }
  // a world point (z-up, Earth radii, Earth-fixed) to [x, y, seen] on screen, for the app's own overlay
  pj(v) { return w => { const p = yup(w), q = this.proj(v, p); if (!q) return [0, 0, false]; return [q[0], q[1], !this.occl(v, p) && q[0] > -200 && q[0] < this.W + 200 && q[1] > -200 && q[1] < this.H + 200]; }; }
  occl(v, p) { const d = sub(p, v.eye), L = Math.hypot(...d), u = mul(d, 1 / L), b = dot(v.eye, u), c = dot(v.eye, v.eye) - .998, disc = b * b - c; if (disc < 0) return false; const t = -b - Math.sqrt(disc); return t > 0 && t < L - 1e-6; }
  ray(v, x, y) {
    const a = this.W / this.H, nx = (x / this.W * 2 - 1) * T15 * a, ny = (1 - y / this.H * 2 + this.oy) * T15;
    const dir = nrm(add(add(mul(v.xA, nx), mul(v.yA, ny)), mul(v.zA, -1)));
    const b = dot(v.eye, dir), c = dot(v.eye, v.eye) - 1, disc = b * b - c; if (disc < 0) return null;
    const s = -b - Math.sqrt(disc); if (s < 0) return null; return toLL(add(v.eye, mul(dir, s)));
  }
  // the flat globe draws the planet R px round about (W/2, cy); the camera that shows the same at tilt 0
  static ldFor(R, H) { const ta = Math.min(40, R * T15 / (H / 2)), al = Math.atan(ta), D = 1 / Math.sin(al); return Math.log(Math.max(1e-4, D - 1)); }
  static rFor(ld, H) { const D = 1 + Math.exp(ld), al = Math.asin(Math.min(1, 1 / D)); return Math.tan(al) / T15 * (H / 2); }
  // ---------------- open, leave ----------------
  /** from: { lon, lat, R (px), cy (px) }; how: { ship: fly in to the ship } or { grab: pointer event to continue as a tilt } */
  open(from, how = {}) {
    this.size(); this.oy = 1 - 2 * (from.cy / this.H); this.oy = -this.oy; // the flat globe sits a little below centre
    snap(this.lon, from.lon); snap(this.lat, from.lat); snap(this.ld, CloseView.ldFor(from.R, this.H)); snap(this.tilt, 0); snap(this.head, 0); this.alt = 0; this.focus = null;
    this.from = from; this.alive = true; this.leaving = false; this.fadeIn = 0; this.cv.style.opacity = this.ov.style.opacity = '0'; this.hud.style.opacity = '0';
    this.host.classList.add('gc-on');
    if (how.ship) this.flyTo(how.target || 'ship');
    if (how.sat) this.flyTo('sat');
    if (how.grab) this.down(how.grab, true);
    this.hudDraw(); this.loop();
  }
  leave() {
    if (!this.alive || this.leaving) return;
    // back to a straight-down view first, then hand over and fade
    const need = this.tilt.x > 1 || Math.abs(((this.head.x % 360) + 540) % 360 - 180) > 1 || this.focus || CloseView.rFor(this.ld.x, this.H) > this.from.R * 1.05;
    if (need) { const S = this.focus ? this.tgtPos() : null, ll = S ? toLL(S) : [this.lon.x, this.lat.x]; this.focus = null; this.alt = 0; this.fly({ lon: ll[0], lat: ll[1], ld: CloseView.ldFor(this.from.R, this.H), tilt: 0, head: Math.round(this.head.x / 360) * 360, alt: 0, dur: S ? 0 : .7 }, () => this.handBack()); }
    else this.handBack();
  }
  handBack() {
    this.leaving = true; this.leaveT = 0;
    this.api.onLeave({ lon: this.lon.x, lat: this.lat.x, R: CloseView.rFor(this.ld.x, this.H) });
  }
  dispose() {
    this.alive = false; cancelAnimationFrame(this.raf); clearTimeout(this.to);
    (this.offs || []).forEach(f => f()); try { this.ro && this.ro.disconnect(); } catch (e) {}
    this.host.classList.remove('gc-on'); this.cv.remove(); this.ov.remove(); this.hud.remove();
    if (this.crEl) this.crEl.remove(); if (this.img) { try { this.img.dispose(); } catch (e) {} this.img = null; }
    const x = this.gl && this.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
  }
  // ---------------- the flight ----------------
  flight() {
    const L = this.api.launch(); if (!L || !L.P) return null;
    const P = L.P, tt = this.api.time(), t = Math.max(-1, Math.min(P.tEnd, tt == null ? 0 : tt)), ev = (L.l && L.l.timeline) || [];
    const find = (re, after = -1e9) => { const e = ev.find(x => x[0] > after && re.test(x[1])); return e ? e[0] : null; };
    const tSep = P.booster ? P.booster.tSep : find(/stage sep|hot.?stag|meco/i, 0);
    const tSeco = find(/seco|ses.?cut|engine cutoff/i, tSep || 0) ?? (P.tS || 480);
    const bb = find(/boostback/i, tSep || 0), lb = find(/landing burn|catch|landing/i, tSep || 0);
    const pos = (at, s) => yup(at(s).p);
    const fr = (at, s, retro) => {
      const p = pos(at, s), up = nrm(p); let Y;
      if (s <= .3) Y = up; else { const q = pos(at, s + 1), d = sub(q, p); Y = Math.hypot(...d) < 1e-12 ? up : nrm(retro ? mul(d, -1) : d); }
      // a launch rises straight for its first seconds, then pitches over gently
      if (!retro && s < 40) { const k = ease((s - 8) / 32); Y = nrm(add(mul(up, 1 - k), mul(Y, k))); }
      let Z = sub(up, mul(Y, dot(up, Y))); if (Math.hypot(...Z) < 1e-6) { const F = frame(...toLL(p)); Z = F.N; } Z = nrm(Z);
      return { p, X: cross(Y, Z), Y, Z };
    };
    const stacked = tSep == null || t < tSep;
    let ship, boost = null;
    // the pad: Starbase's tower and mount when the flight is a Starship one (local +Z: from the tower out to the mount)
    const padW = yup(P.pad), padU = nrm(padW), pF = frame(...toLL(padW)), pad = P.starship ? { p: mul(padU, 1), X: cross(padU, pF.E), Y: padU, Z: pF.E } : null;
    const MT = 27.6, CATCH = 36.5;   // metres: the stack stands on the mount; a caught booster's base hangs this high
    const catchAt = pad && P.booster && P.booster.ground && Math.hypot(...sub(yup(P.booster.ground), padW)) * RE_KM < 3 ? P.booster.tLand : null;
    // how hard each ring of engines pushes: Super Heavy [centre 3, middle 10, outer 20]; Starship [3 sea-level, 3 vacuum]
    const ramp = (x, a, d = .6) => Math.max(0, Math.min(1, (x - a) / d));
    if (stacked) { const B = fr(P.at, t), on = t < (tSep ?? 1e9) ? 1 : 0; if (pad) { const hm = P.at(Math.max(0, t)).h * 1000; B.p = add(B.p, mul(nrm(B.p), MT * (1 - ease(hm / 600)) * M)); } boost = { ...B, thr: [ramp(t, -3.1) * on, ramp(t, -2.7) * on, ramp(t, -2.3) * on] }; ship = { ...B, p: add(B.p, mul(B.Y, STACK * M)), thr: [0, 0] }; }
    else {
      ship = { ...fr(P.at, t), thr: t < tSeco ? [ramp(t, tSep - .4, .5), ramp(t, tSep - .2, .6)] : [0, 0] };
      // hot staging: the ship lights while still on the booster, then pulls away (about 0.6 g more than the booster);
      // its offset from its plotted path starts at the stack's height and hands over to the path in 30 s
      { const tau = t - tSep; ship.p = add(ship.p, mul(ship.Y, STACK * (1 - ease(tau / 60)) * M)); }
      if (P.booster) {
        const bt = Math.min(t, P.booster.tLand), u = (bt - tSep) / Math.max(1, P.booster.tLand - tSep), B0 = fr(P.booster.at, bt, true);
        // the flip after separation, then engines first, and upright for the last part of the descent
        const up = nrm(B0.p), flip = ease((bt - tSep) / 18), last = ease((u - .78) / .2);
        let Y = nrm(add(mul(ship.Y, 1 - flip), mul(B0.Y, flip))); Y = nrm(add(mul(Y, 1 - last), mul(up, last)));
        let Z = sub(up, mul(Y, dot(up, Y))); if (Math.hypot(...Z) < 1e-6) Z = frame(...toLL(B0.p)).N; Z = nrm(Z);
        // just after separation the booster still rides the stack's path, falling behind the accelerating ship
        // (about 10 m/s² between them), then its own arc home takes over
        { const tau = bt - tSep, tc = tSep + Math.max(0, tau - tau * tau / 460), fol = yup(P.at(tc).p), k = ease((tau - 8) / 40); if (k < 1) B0.p = add(mul(fol, 1 - k), mul(B0.p, k)); }
        // a tower catch: the last 30 s steer onto the mount's axis, down to the chopsticks
        if (catchAt != null && bt > catchAt - 30) { const k = ease((bt - (catchAt - 30)) / 30), hb = P.booster.at(bt).h * 1000, tgt = add(padW, mul(padU, (CATCH + hb) * M)); B0.p = add(mul(B0.p, 1 - k), mul(tgt, k)); }
        // hot staging on the 3 centre engines; boostback on 13; the landing burn starts on 13 and finishes on 3
        let thr = [0, 0, 0];
        if (bt < tSep + 4) thr = [1, 0, 0];
        else if (bb != null && bt >= bb && bt < bb + 45) thr = [ramp(bt, bb), ramp(bt, bb + .4), 0];
        else if (lb != null && bt >= lb - 25 && bt < lb) thr = [1, bt < lb - 20 ? 1 : 0, 0];
        else if (u > .93 && u < 1) thr = [1, 0, 0];
        boost = { p: B0.p, X: cross(Y, Z), Y, Z, thr };
      } else if (t < tSep + 40) { const B0 = fr(P.at, tSep); boost = { ...B0, p: add(B0.p, mul(nrm(B0.p), -(t - tSep) * .03 / RE_KM)), thr: [0, 0, 0], fade: 1 - (t - tSep) / 40 }; }
    }
    const arms = { open: catchAt == null ? 1 : 1 - ease((t - (catchAt - 3)) / 2.7), dy: 0 };
    // the Pez dispenser: Starlinks out of the slot in the payload bay, one at a time
    let pez = null;
    if (P.starship && L.l && /starlink/i.test((L.l.mission || '') + ' ' + (L.l.name || ''))) {
      const tD = find(/deploy|payload|starlink/i, tSeco || 0) ?? (tSeco != null ? tSeco + 540 : null);
      if (tD != null) { const sim = /sim|dummy|mass/i.test(L.l.missionDesc || ''), n = sim ? 8 : 26, dT = sim ? 60 : 45; pez = { n, gen: 'v3', t0: tD, dT, door: ease((t - (tD - 30)) / 10) * (1 - ease((t - (tD + n * dT + 20)) / 10)) }; }
    }
    return { P, t, ship, boost, stacked, tSep, pad, arms, catchAt, pez, km: { h: P.at(Math.max(0, t)).h, v: P.at(Math.max(0, t)).v } };
  }
  satFr() {
    // one position per frame (a Starlink moves 7.6 km a second: two clocks a few ms apart would split model and camera)
    const t = this.tFrame || this.api.now(); if (this.SFt === t && this.SF !== undefined) return this.SF; this.SFt = t;
    const s = this.api.sat && this.api.sat(t), s1 = this.api.sat && this.api.sat(t + 1000); if (!s || !s1) return (this.SF = null);
    const p = yup(s.p), q = yup(s1.p), Y = nrm(p); let X = sub(q, p); X = nrm(sub(X, mul(Y, dot(X, Y)))); const Z = cross(X, Y);
    return (this.SF = { p, X, Y, Z, name: s.name, gen: genOf(s.name) });
  }
  tgtPos() { if (this.target === 'sat') { const S = this.satFr(); return S ? S.p : null; } const f = this.F || this.flight(); if (!f) return null; if (this.target === 'pez') { const S = f.ship; return add(S.p, add(mul(S.Y, 24 * M), mul(S.Z, 6 * M))); } const T = this.target === 'booster' && f.boost ? f.boost : f.ship; return T.p; }
  // ---------------- fly-to (van Wijk & Nuij): zoom out, travel, zoom in ----------------
  flyTo(target) {
    this.target = target || 'ship';
    if (this.target === 'sat') { const S = this.satFr(); if (!S) return; const ll = toLL(S.p), Fr = frame(ll[0], ll[1]), hd = Math.atan2(dot(S.X, Fr.E), dot(S.X, Fr.N)) / D2R, span = GENS[S.gen].wings === 1 ? .018 : GENS[S.gen].wing[0] * .0055;
      this.fly({ ship: true, ld: Math.log(span / RE_KM), tilt: 68, head: hd + 130, alt: () => Math.hypot(...this.tgtPos()) - 1 }); this.api.say && this.api.say('Flying to ' + S.name + ' (' + GENS[S.gen].name + '). Escape to leave.'); return; }
    const f = this.F = this.flight(); if (!f) return;
    if (this.target === 'pez') { const S = f.ship, p = this.tgtPos(), ll = toLL(p), Fr = frame(ll[0], ll[1]), d = mul(S.Z, -1), hd = Math.atan2(dot(d, Fr.E), dot(d, Fr.N)) / D2R;
      this.fly({ ship: true, ld: Math.log(.075 / RE_KM), tilt: 78, head: hd, alt: () => Math.hypot(...this.tgtPos()) - 1 }); this.api.say && this.api.say('Flying to the payload door. Escape to leave.'); return; }
    const T = this.target === 'booster' && f.boost ? f.boost : f.ship, ll = toLL(T.p), F = frame(ll[0], ll[1]);
    const hd = Math.atan2(dot(T.Y, F.E), dot(T.Y, F.N)) / D2R, dist = this.target === 'booster' || f.stacked ? .26 : .17;
    this.fly({ ship: true, ld: Math.log(dist / RE_KM), tilt: 74, head: hd + 160, alt: () => Math.hypot(...this.tgtPos()) - 1 });
    this.api.say && this.api.say('Flying to ' + (this.target === 'booster' ? 'Super Heavy' : f.stacked ? 'the stack' : 'Starship') + '. Escape to leave.');
  }
  fly(to2, then) {
    this.fl = null; [this.lon, this.lat, this.ld, this.tilt, this.head].forEach(s => { s.t = s.x; s.v = 0; s.on = false; });
    const from = { lon: this.lon.x, lat: this.lat.x, ld: this.ld.x, tilt: this.tilt.x, head: this.head.x, alt: this.alt };
    const tgt = () => { if (!to2.ship) return to2; const p = this.tgtPos(); const ll = toLL(p); return { lon: ll[0], lat: ll[1], ld: to2.ld, tilt: to2.tilt, head: to2.head, alt: to2.alt() }; };
    const t0 = tgt(), A = v3(from.lon, from.lat), B = v3(t0.lon, t0.lat), d1 = Math.acos(Math.max(-1, Math.min(1, dot(A, B))));
    const w0 = Math.exp(from.ld) * .6, w1 = Math.exp(t0.ld) * .6, rho = 1.42, r2 = rho * rho;
    let S, fn;
    if (d1 < 1e-6) { S = Math.abs(Math.log(w1 / w0)) / rho; fn = s => [0, w0 * Math.exp((w1 < w0 ? -1 : 1) * rho * s)]; }
    else {
      const b0 = (w1 * w1 - w0 * w0 + r2 * r2 * d1 * d1) / (2 * w0 * r2 * d1), b1 = (w1 * w1 - w0 * w0 - r2 * r2 * d1 * d1) / (2 * w1 * r2 * d1);
      const q0 = Math.log(Math.sqrt(b0 * b0 + 1) - b0), q1 = Math.log(Math.sqrt(b1 * b1 + 1) - b1); S = (q1 - q0) / rho;
      fn = s => { const co = Math.cosh(q0); return [w0 / r2 * (co * Math.tanh(rho * s + q0) - Math.sinh(q0)) / d1, w0 * co / Math.cosh(rho * s + q0)]; };
    }
    const reduce = !this.api.motion();
    this.fl = { from, tgt, S, fn, dur: reduce ? .25 : to2.dur || Math.max(1.2, Math.min(3.6, S * .75)), t: 0, ship: !!to2.ship, then };
  }
  stepFly(dt) {
    const F = this.fl; F.t = Math.min(F.dur, F.t + dt); const p = F.t / F.dur, e = p * p * (3 - 2 * p), s = F.S * e, [uf, w] = F.fn(s), T = F.tgt(), a = F.from;
    const A = v3(a.lon, a.lat), B = v3(T.lon, T.lat), om = Math.acos(Math.max(-1, Math.min(1, dot(A, B))));
    const fr = Math.max(0, Math.min(1, isFinite(uf) ? uf : e)), P = om < 1e-6 ? B : add(mul(A, Math.sin((1 - fr) * om) / Math.sin(om)), mul(B, Math.sin(fr * om) / Math.sin(om)));
    const ll = toLL(P); let lon = ll[0]; while (lon - this.lon.x > 180) lon -= 360; while (lon - this.lon.x < -180) lon += 360;
    snap(this.lon, lon); snap(this.lat, ll[1]); snap(this.ld, Math.log(Math.max(1e-7, w / .6)));
    const late = ease((p - .5) / .5); let dh = T.head - a.head; dh = ((dh % 360) + 540) % 360 - 180;
    snap(this.tilt, a.tilt + (T.tilt - a.tilt) * late); snap(this.head, a.head + dh * late); this.alt = a.alt + (T.alt - a.alt) * e * e;
    if (p >= 1) { this.fl = null; if (F.ship) this.focus = this.target; if (F.then) F.then(); this.hudDraw(); }
  }
  // ---------------- input ----------------
  xy(e) { const r = this.ov.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  maxTilt() { const d = Math.exp(this.ld.x); return this.focus ? 88 : 80 - 50 * Math.min(1, Math.max(0, (d - .05) / 1.5)); }
  setLd(x) { const lo = this.focus ? Math.log(.04 / RE_KM) : Math.log(.004), hi = Math.log(5); snap(this.ld, Math.max(lo, Math.min(hi, x))); }
  down(e, handed) {
    if (!handed && this.fl) { this.fl = null; }
    const p = this.xy(e); this.pts.set(e.pointerId, p); try { this.ov.setPointerCapture(e.pointerId); } catch (x) {}
    const ps = [...this.pts.values()];
    if (ps.length === 2) { this.g = { two: true, d: Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]) || 1, y: (ps[0][1] + ps[1][1]) / 2, ld: this.ld.x, tilt: this.tilt.x }; return; }
    const v = this.view();
    this.g = { x0: p[0], y0: p[1], lx: p[0], ly: p[1], moved: !!handed, tiltMode: e.shiftKey || e.button === 2, grab: this.focus ? null : this.ray(v, p[0], p[1]), hist: [[performance.now(), this.lon.x, this.lat.x]] };
    this.touched = performance.now(); this.kick();
  }
  move(e) {
    if (!this.pts.has(e.pointerId)) return; const p = this.xy(e); this.pts.set(e.pointerId, p); const g = this.g; if (!g) return;
    if (g.two) {
      const ps = [...this.pts.values()]; if (ps.length < 2) return;
      const d = Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]), y = (ps[0][1] + ps[1][1]) / 2;
      this.setLd(g.ld - Math.log(d / g.d)); snap(this.tilt, Math.max(0, Math.min(this.maxTilt(), g.tilt + (g.y - y) * .3))); this.kick(); return;
    }
    const [x, y] = p; if (!g.moved && Math.hypot(x - g.x0, y - g.y0) < 5) return; g.moved = true;
    const dx = x - g.lx, dy = y - g.ly; g.lx = x; g.ly = y;
    if (g.tiltMode || this.focus) { snap(this.tilt, Math.max(0, Math.min(this.maxTilt(), this.tilt.x - dy * .3))); snap(this.head, this.head.x - dx * .35); }
    else {
      const v = this.view(), now = g.grab && this.ray(v, x, y);
      if (g.grab && now) { let dl = g.grab[0] - now[0]; if (dl > 180) dl -= 360; if (dl < -180) dl += 360; snap(this.lon, this.lon.x + dl); snap(this.lat, Math.max(-85, Math.min(85, this.lat.x + (g.grab[1] - now[1])))); }
      else { const k = Math.max(.002, v.altE) * 57.3 * 2 * T15 / this.H; snap(this.lon, this.lon.x - dx * k / Math.max(.2, Math.cos(this.lat.x * D2R))); snap(this.lat, Math.max(-85, Math.min(85, this.lat.x + dy * k))); }
      const t = performance.now(); g.hist.push([t, this.lon.x, this.lat.x]); while (g.hist.length > 2 && t - g.hist[0][0] > 90) g.hist.shift();
    }
    this.touched = performance.now(); this.kick();
  }
  up(e) {
    if (!this.pts.delete(e.pointerId)) return; const g = this.g; if (!g) return;
    if (g.two) { if (this.pts.size < 2) this.g = null; return; }
    this.g = null; if (!g.moved && !g.tiltMode && !this.focus && !this.api.launch() && this.vLast && this.api.pick && e.type === 'pointerup') { this.api.pick(e, this.pj(this.vLast)); this.kick(); return; }
    this.g = null; if (!g.moved || g.tiltMode || this.focus || g.hist.length < 2) { this.maybeBack(); return; }
    const a = g.hist[0], b = g.hist[g.hist.length - 1], dt = Math.max(.016, (b[0] - a[0]) / 1000), vl = (b[1] - a[1]) / dt, vt = (b[2] - a[2]) / dt;
    to(this.lon, this.lon.x + vl * .3, vl, .8, 1); to(this.lat, Math.max(-85, Math.min(85, this.lat.x + vt * .3)), vt, .8, 1); this.kick();
  }
  wheel(e) {
    e.preventDefault(); if (this.fl && !this.fl.then) this.fl = null;
    const [x, y] = this.xy(e), k = e.deltaMode === 1 ? .06 : e.deltaMode === 2 ? 1 : .0022, f = Math.exp(e.deltaY * k);
    if (!this.focus && f < 1) { const v = this.view(), p = this.ray(v, x, y); if (p) { let dl = p[0] - this.lon.x; if (dl > 180) dl -= 360; if (dl < -180) dl += 360; snap(this.lon, this.lon.x + dl * (1 - f)); snap(this.lat, this.lat.x + (p[1] - this.lat.x) * (1 - f)); } }
    this.setLd(this.ld.x + Math.log(f));
    if (this.focus && Math.exp(this.ld.x) > .5) { const p = this.tgtPos(); this.focus = null; this.setLd(Math.log(Math.exp(this.ld.x) + this.alt)); this.alt = 0; if (p) { const ll = toLL(p); snap(this.lon, ll[0]); snap(this.lat, ll[1]); } this.hudDraw(); }
    snap(this.tilt, Math.min(this.tilt.x, this.maxTilt())); this.touched = performance.now(); this.kick();
    clearTimeout(this.wt); this.wt = setTimeout(() => this.maybeBack(), 250);
  }
  // zoomed back out to the flat globe's range, looking straight down: hand back to it
  maybeBack() {
    if (!this.alive || this.focus || this.fl || this.g || this.tilt.x > 2) return;
    const hd = Math.abs(((this.head.x % 360) + 540) % 360 - 180) < 3, r = CloseView.rFor(this.ld.x, this.H);
    if (hd && r < this.from.R * 1.03) { snap(this.tilt, 0); this.handBack(); }
  }
  dbl(e) { const [x, y] = this.xy(e), v = this.view(), p = this.ray(v, x, y); if (p && !this.focus) this.fly({ lon: p[0], lat: p[1], ld: this.ld.x - .9, tilt: this.tilt.x, head: this.head.x, alt: 0 }); }
  key(e) {
    if (!this.alive || e.target && e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.leave(); }
  }
  kick() { this.dirty = true; if (!this.raf) this.loop(); }
  // ---------------- HUD: leave, and which vehicle to watch ----------------
  hudDraw() {
    const f = this.F || this.flight(), h = this.hud; h.textContent = '';
    const btn = (label, on, fn, tip) => { const b = document.createElement('button'); b.className = 'lchip ' + (on ? 'sunk on' : 'raised'); b.setAttribute('data-lit', '1'); b.type = 'button'; b.textContent = label; if (tip) b.setAttribute('data-tip', tip); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.onclick = fn; h.append(b); return b; };
    btn('‹ Globe', false, () => this.leave(), 'Back to the flat globe (Esc)').removeAttribute('aria-pressed');
    if (f && f.P && f.P.starship) {
      btn('Ship', this.focus === 'ship', () => this.flyTo('ship'));
      if (f.boost) btn('Super Heavy', this.focus === 'booster', () => this.flyTo('booster'));
      if (f.pez) btn('Payload', this.focus === 'pez', () => this.flyTo('pez'));
    }
    const r = document.createElement('span'); r.className = 'gcread mono'; this.readEl = r; h.append(r);
  }
  // ---------------- per frame ----------------
  loop() {
    cancelAnimationFrame(this.raf); clearTimeout(this.to);
    const f = now => {
      this.raf = 0; if (!this.alive) return;
      const dt = Math.min(.1, (now - (this.last || now)) / 1000); this.last = now;
      const busy = this.frame(dt, now);
      if (busy) this.raf = requestAnimationFrame(f); else this.to = setTimeout(() => { this.last = performance.now(); this.raf = requestAnimationFrame(f); }, 250);
    };
    this.last = performance.now(); this.raf = requestAnimationFrame(f);
  }
  frame(dt, now) {
    this.size(); this.tFrame = this.api.now();
    // the textures the app has by now
    this.texSet('elev', this.api.elev, false); if (this.hiImg && !this.tex.elevHi) { this.texSet('elevHi', this.hiImg, false); this.hiAt = performance.now(); } this.texSet('day', this.api.day && this.api.day(), true); this.texSet('night', this.api.night && this.api.night(), true);
    let mv = false;
    if (this.fl) { this.stepFly(dt); mv = true; } else for (const s of [this.lon, this.lat, this.ld, this.tilt, this.head]) mv = spStep(s, dt) || mv;
    const F = this.F = this.flight();
    if (this.focus && !this.fl && (F || this.target === 'sat') && this.tgtPos()) { const p = this.tgtPos(), ll = toLL(p); let lon = ll[0]; while (lon - this.lon.x > 180) lon -= 360; while (lon - this.lon.x < -180) lon += 360; snap(this.lon, lon); snap(this.lat, ll[1]); this.alt = ll[2] - 1; }
    // fades: in when opened, out when handed back
    if (this.leaving) { this.leaveT += dt; const a = 1 - ease(this.leaveT / .35); this.cv.style.opacity = this.ov.style.opacity = String(a); this.hud.style.opacity = String(a); if (a <= 0) { this.api.done && this.api.done(); return false; } mv = true; }
    else if (this.fadeIn < 1) { this.fadeIn = Math.min(1, this.fadeIn + dt / .35); const a = ease(this.fadeIn); this.cv.style.opacity = this.ov.style.opacity = String(a); this.hud.style.opacity = String(a); mv = true; }
    const tk = F ? F.t.toFixed(2) : '', mode = this.api.mode(), key = [this.W, this.H, this.lon.x.toFixed(6), this.lat.x.toFixed(6), this.ld.x.toFixed(5), this.tilt.x.toFixed(3), this.head.x.toFixed(3), this.alt.toFixed(9), tk, mode, (this.target === 'sat' && (this.focus || this.fl)) || (this.satA > 0) ? this.api.now() : Math.floor(this.api.now() / 1000), !!this.tex.day, !!this.tex.night, this.api.overKey ? this.api.overKey() : ''].join('|');
    if (key === this.fkey && !this.dirty && !this.ramping) return mv || !!this.g;
    this.fkey = key; this.dirty = false;
    const v = this.view(); this.vLast = v; this.render(v, F, mode); this.overlay(v, F, mode); this.readout(v, F);
    if (this.api.over && !this.leaving) this.api.over(this.pj(v), this.W, this.H, this.dpr);
    this.api.onChange && this.api.onChange();
    return true;
  }
  uiLight(v) { return nrm(add(add(mul(v.xA, -.55), mul(v.yA, .62)), mul(v.zA, .56))); }
  render(v, F, mode) {
    const gl = this.gl, md = { ixora: 0, earth: 1, graphite: 2 }[mode] ?? 0, sun = v3(...sunLL(this.api.now())), Ls = this.uiLight(v);
    gl.viewport(0, 0, this.cv.width, this.cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!this.tex.elev) return;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // halo
    gl.disable(gl.DEPTH_TEST); gl.useProgram(this.pH.p); gl.bindVertexArray(null); const h = this.pH.u;
    gl.uniform3fv(h.uXA, v.xA); gl.uniform3fv(h.uYA, v.yA); gl.uniform3fv(h.uZA, v.zA); gl.uniform3fv(h.uFv, [T15 * this.W / this.H, T15, this.oy]); gl.uniform3fv(h.uEye, v.eye); gl.uniform3fv(h.uSun, sun); gl.uniform3fv(h.uL, Ls); gl.uniform1i(h.uMode, md); if (!(this.dbg && this.dbg.noHalo)) gl.drawArrays(gl.TRIANGLES, 0, 3);
    // planet
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
    const E = this.pE, u = E.u; gl.useProgram(E.p); gl.bindVertexArray(this.vaoE);
    const T = (unit, k, name) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, this.tex[k] || this.tex.elev); gl.uniform1i(u[name], unit); };
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex.elevHi || this.tex.elev); gl.uniform1i(u.uElev, 0); T(1, 'day', 'uDay'); T(2, 'night', 'uNight');
    // streamed imagery (Earth only): sharper levels fade in over coarser ones as they arrive
    const nowP = performance.now(); this.ramping = false;
    if (md === 1 && !this.img && !this.imgOff) { try { this.img = new Imagery(gl, (navigator.deviceMemory || 8) < 4 || Math.min(this.W, this.H) < 500 ? 5 : 8); this.img.onLoad = () => { this.dirty = true; this.kick(); }; } catch (e) { this.imgOff = true; } }
    if (this.img) { const pxDeg = Math.exp(this.ld.x) * 2 * T15 / this.H / D2R; this.ramping = this.img.update(this.lon.x, this.lat.x, pxDeg, md === 1 && this.tex.day); this.img.bind(gl, u, 5, 6); } else {
      // no imagery: the array sampler still needs an array texture on its own unit, or the draw is refused
      if (!this.tex.dummyA) { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); this.tex.dummyA = t; }
      gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex.dummyA); gl.uniform1i(u.uImg, 5);
      gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, this.tex.elev); gl.uniform1i(u.uRdy, 6); gl.uniform1i(u.uLvN, 0);
    }
    this.credit(md === 1 && this.img && this.img.n > 0);
    // the 8K relief takes over from the 2K one the same way
    const hk = this.hiAt ? ease(Math.min(1, (nowP - this.hiAt) / 600)) : 0; if (this.hiAt && hk < 1) this.ramping = true;
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.tex.elev); gl.uniform1i(u.uElevLo, 4); gl.uniform1f(u.uHiK, this.tex.elevHi ? hk : 1);
    const eA = this.exag(v.altE), hs = 255 / 248;
    gl.uniform1f(u.uHs, hs); gl.uniform2f(u.uET, 1 / (this.eW || 2048), 1 / (this.eH || 1024)); gl.uniformMatrix4fv(u.uVP, false, v.VP); gl.uniform3fv(u.uEye, v.eye); gl.uniform3fv(u.uSun, sun); gl.uniform3fv(u.uL, Ls);
    gl.uniform1f(u.uDisp, HR * eA); gl.uniform1f(u.uNs, HR * Math.max(eA, 3)); gl.uniform1i(u.uMode, md); gl.uniform1f(u.uHasDay, this.tex.day ? 1 : 0); gl.uniform1f(u.uLights, this.tex.night ? 1 : 0);
    if (!(this.dbg && this.dbg.noPlanet)) gl.drawElements(gl.TRIANGLES, this.nE, gl.UNSIGNED_INT, 0);
    gl.disable(gl.CULL_FACE);
    // every catalogued craft, as on the flat globe, hidden behind the planet
    { const sw = !(this.dbg && this.dbg.noSwarm) && this.api.swarm && this.api.swarm(); if (sw) { if (!this.sw || this.swCat !== sw.cat) { this.sw = makeSwarm(gl, sw.cat) || null; this.swCat = sw.cat; }
      if (this.sw) { gl.disable(gl.DEPTH_TEST); this.sw.draw({ M: [1, 0, 0, 0, 1, 0, 0, 0, 1], C: [0, 0], VP: [this.cv.width, this.cv.height], R: 1, dpr: this.dpr, PV: v.VP, eye: v.eye, ...sw.o }); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.DEPTH_TEST); gl.useProgram(E.p); } } }
    // the vehicles, each in its own depth range so they stay sharp up close; they fade in as the pearl fades out
    if (F) {
      const env = this.env(md, F.ship.p, sun), Lm = md === 1 ? sun : Ls;
      const draw = (mesh, S, a, extra, PSg) => {
        if (a < .01 || this.occl(v, S.p)) return;
        const dS = Math.hypot(...sub(S.p, v.eye)), PS = PSg || m4(persp(30 * D2R, this.W / this.H, Math.max(1e-11, dS * .01), dS * 60, this.oy), v.V);
        if (!PSg) gl.clear(gl.DEPTH_BUFFER_BIT); const w = this.pM.u; gl.useProgram(this.pM.p); gl.bindVertexArray(mesh.vao);
        gl.uniformMatrix4fv(w.uVP, false, PS); gl.uniform3fv(w.uO, sub(S.p, v.eye)); gl.uniform3fv(w.uX, S.X); gl.uniform3fv(w.uY, S.Y); gl.uniform3fv(w.uZ, S.Z); gl.uniform1f(w.uS, M);
        gl.uniform3fv(w.uLs, Lm); gl.uniform3fv(w.uV, nrm(sub(v.eye, S.p))); gl.uniform3fv(w.uUp, nrm(S.p)); gl.uniform1f(w.uA, a); gl.uniform3fv(w.uF, Ls);
        gl.uniform3fv(w.uSky, env[0]); gl.uniform3fv(w.uHor, env[1]); gl.uniform3fv(w.uGnd, env[2]); gl.uniform3fv(w.uLc, env[3]); gl.uniform1f(w.uPl, extra ? extra.len : 1); gl.uniform1f(w.uBoost, extra && extra.boost ? 1 : 0);
        if (extra && extra.plume) { gl.depthMask(false); gl.blendFunc(gl.ONE, gl.ONE); }
        gl.drawElements(gl.TRIANGLES, mesh.n, gl.UNSIGNED_INT, 0);
        if (extra && extra.plume) { gl.depthMask(true); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
      };
      this.fadeS = 1 - Math.min(1, Math.max(0, (Math.hypot(...sub(v.eye, F.ship.p)) * RE_KM - .9) / 3.2));
      this.fadeB = F.boost ? (1 - Math.min(1, Math.max(0, (Math.hypot(...sub(v.eye, F.boost.p)) * RE_KM - 1.2) / 4))) * (F.boost.fade ?? 1) : 0;
      this.trail(v, F, md, sun);
      const plume = (cfg, S, a, PSg) => {
        if (a < .01 || !S.thr || !S.thr.some(x => x > 0) || this.occl(v, S.p)) return;
        if (!this.plumes && !this.plOff) { try { this.plumes = new Plumes(gl); } catch (e) { console.warn(e); this.plOff = true; } } if (!this.plumes) return;
        const dS = Math.hypot(...sub(S.p, v.eye)), PS = PSg || m4(persp(30 * D2R, this.W / this.H, Math.max(1e-11, dS * .01), dS * 60, this.oy), v.V), d = mul(sub(v.eye, S.p), 1 / M);
        const h = Math.max(0, (Math.hypot(...S.p) - 1) * RE_KM);
        this.plumes.draw(cfg, { thr: S.thr.map(x => x * a), air: Math.exp(-h / 7), t: this.api.now() / 1000, gain: md === 1 ? 1 : .85, over: md === 0 }, { VP: PS, O: sub(S.p, v.eye), X: S.X, Y: S.Y, Z: S.Z, S: M, cam: [dot(d, S.X), dot(d, S.Y), dot(d, S.Z)] });
        gl.useProgram(this.pM.p);
      };
      // things near each other share one depth range, so a booster sits properly in the tower's arms
      const dist = p => Math.hypot(...sub(p, v.eye)), near = (a, b) => Math.hypot(...sub(a, b)) * RE_KM < 5;
      const padOn = F.pad && dist(F.pad.p) * RE_KM < 40 && !this.occl(v, add(F.pad.p, mul(F.pad.Y, 60 * M)));
      if (padOn && !this.sb && !this.sbOff) { this.sb = new Starbase(gl); this.sb.load().then(() => { this.dirty = true; this.kick(); }, e => { console.warn(e); this.sbOff = true; this.sb = null; }); }
      const groupPS = pts => { let dn = 1e9, df = 0; for (const p of pts) { const d = dist(p); dn = Math.min(dn, d); df = Math.max(df, d); } const pad2 = 260 * M; return m4(persp(30 * D2R, this.W / this.H, Math.max(1e-11, Math.max(dn - pad2, dn * .02, .5 * M)), (df + pad2) * 1.6, this.oy), v.V); };
      const bNear = F.boost && padOn && near(F.boost.p, F.pad.p), sNear = F.boost && near(F.ship.p, F.boost.p);
      const g = [padOn && F.pad.p, bNear && F.boost.p, bNear && sNear && F.ship.p].filter(Boolean);
      const PSg = g.length ? groupPS(g) : null; if (PSg) gl.clear(gl.DEPTH_BUFFER_BIT);
      if (padOn && this.sb && this.sb.ready) {
        const env2 = this.env(md, F.pad.p, sun), aP = 1 - Math.min(1, Math.max(0, (dist(F.pad.p) * RE_KM - 6) / 10));
        this.sb.draw({ VP: PSg, O: sub(F.pad.p, v.eye), X: F.pad.X, Y: F.pad.Y, Z: F.pad.Z, S: M }, { Ls: md === 1 ? sun : Ls, Up: F.pad.Y, env: env2, a: aP, mode: md }, F.arms);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.DEPTH_TEST);
      }
      if (F.boost) { draw(this.mBo, F.boost, this.fadeB, { boost: 1, len: 70 }, bNear ? PSg : null); plume(ENGINES.superHeavy, F.boost, this.fadeB, bNear ? PSg : null); }
      const sIn = bNear && sNear; draw(this.mSh, F.ship, this.fadeS, { len: 30 }, sIn ? PSg : null);
      if (F.pez && this.fadeS > .02 && !this.occl(v, F.ship.p)) { const dS = dist(F.ship.p), PSs = sIn ? PSg : m4(persp(30 * D2R, this.W / this.H, Math.max(1e-11, dS * .01), dS * 60, this.oy), v.V); this.drawPez(F, v, PSs, { L: md === 1 ? sun : Ls, env, md }); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
      plume(ENGINES.starship, F.ship, this.fadeS, sIn ? PSg : null);
      // the cloud at the pad, after the vehicles so it can veil them (drawn far to near)
      if (padOn && PSg && F.t > -3 && F.t < 110) {
        if (!this.puffs && !this.pfOff) { try { this.puffs = new Puffs(gl); } catch (e) { console.warn(e); this.pfOff = true; } }
        if (this.puffs) { const e2 = this.env(md, F.pad.p, sun), lit = md === 0 ? [.98, .97, .95] : md === 2 ? [.6, .62, .64] : e2[3].map(x => x * .92), shade = lit.map(x => x * (md === 0 ? .74 : .5));
          gl.enable(gl.DEPTH_TEST); this.puffs.draw(F.t, { p: sub(F.pad.p, v.eye), X: F.pad.X, Y: F.pad.Y, Z: F.pad.Z }, M, PSg, v.xA, v.yA, lit, shade); }
      }
    }
    // the chosen Starlink, in orbit, wings spread
    { const S = this.api.sat && this.satFr(); if (S && !this.occl(v, S.p)) { const dS = Math.hypot(...sub(S.p, v.eye)), a = 1 - Math.min(1, Math.max(0, (dS * RE_KM - .4) / 1.6));
      if (a > .01) { gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clear(gl.DEPTH_BUFFER_BIT); const PS = m4(persp(30 * D2R, this.W / this.H, Math.max(1e-11, dS * .01), dS * 60, this.oy), v.V);
        this.drawSat(S.gen + ':d', S, a, PS, v, { L: md === 1 ? sun : Ls, env: this.env(md, S.p, sun), md }); this.satA = a; } else this.satA = 0; } else this.satA = 0; }
    gl.bindVertexArray(null); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  }
  // the exhaust left in the air on the way up: a ribbon along the path flown while the booster burned, thinning with
  // height and spreading with age; drawn in the planet's depth so hills and the limb hide it
  trail(v, F, md, sun) {
    const P = F.P, tSep = F.tSep ?? P.tEnd, t1 = Math.min(F.t, tSep), t0 = Math.max(0, F.t - 300); if (t1 <= t0 + .5) return;
    if (!this.trails && !this.trOff) { try { this.trails = new Trails(this.gl); } catch (e) { console.warn(e); this.trOff = true; } } if (!this.trails) return;
    const pts = [], n = 72;
    for (let i = 0; i < n; i++) {
      const ts = t1 - (t1 - t0) * Math.pow(i / (n - 1), 1.6), age = F.t - ts, a = P.at(ts), h = a.h, wM = 9 + 16 * Math.sqrt(Math.max(0, age)) + h * 2;
      const op = (.35 + .65 * Math.exp(-h / 12)) * (1 - ease((h - 28) / 18)) * Math.min(1, (ts + 1) / 3) * (1 - ease(age / 300)) * Math.min(1, (F.t - ts) / .8 + .1);
      const wp = yup(a.p); pts.push({ p: sub(wp, v.eye), w: wM * M, a: this.occl(v, wp) ? 0 : op * .85, s: ts * 400 });
    }
    const side = (p, tg) => { const c = cross(tg, p), l = Math.hypot(...c); return l > 0 ? mul(c, 1 / l) : [1, 0, 0]; };
    const up = nrm(F.boost ? F.boost.p : F.ship.p), day = Math.max(0, Math.min(1, dot(up, sun) * 4 + .3));
    const lit = md === 2 ? [.62, .64, .66] : md === 1 ? [.25 + .7 * day, .27 + .68 * day, .3 + .63 * day] : [.97, .96, .94], shade = lit.map(x => x * (md === 0 ? .78 : .55));
    // its own depth range (the planet's near plane sits kilometres out); the limb hides points behind the planet
    let dn = 1e9, df = 0; for (const q of pts) { const d = Math.hypot(...q.p); dn = Math.min(dn, d); df = Math.max(df, d); }
    const PT = m4(persp(30 * D2R, this.W / this.H, Math.max(1e-11, dn * .2), df * 2 + 1e-6, this.oy), v.V);
    this.gl.disable(this.gl.DEPTH_TEST); this.trails.draw(PT, pts, side, lit, shade); this.gl.enable(this.gl.DEPTH_TEST); this.gl.useProgram(this.pM.p);
  }
  // ---------------- Starlinks: models, the Pez door, deployment ----------------
  satGeo(key) {
    if (this.satMesh[key]) return this.satMesh[key]; const gl = this.gl, p = this.pS.p;
    let g;
    if (key === 'door' || key === 'slot') { g = { P: [], N: [], M: [], U: [], I: [] }; const r = key === 'door' ? 4.53 : 4.47, y0 = key === 'door' ? 25.25 : 25.4, y1 = key === 'door' ? 26.75 : 26.6, m = key === 'door' ? 3 : 4, n = 14;
      for (let i = 0; i < n; i++) { const a0 = (-50 + 100 * i / n) * D2R, a1 = (-50 + 100 * (i + 1) / n) * D2R, k = g.P.length / 3;
        for (const [a, y] of [[a0, y0], [a0, y1], [a1, y1], [a1, y0]]) { g.P.push(Math.sin(a) * r, y, Math.cos(a) * r); g.N.push(Math.sin(a), 0, Math.cos(a)); g.M.push(m); g.U.push(a, y); }
        g.I.push(k, k + 2, k + 1, k, k + 3, k + 2); } }
    else { const [gen, fo] = key.split(':'); g = starlinkGeo(gen, fo === 'f'); }
    const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    const put = (name, arr, n) => { const loc = gl.getAttribLocation(p, name); if (loc < 0) return; gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 0, 0); };
    put('aP', g.P, 3); put('aN', g.N, 3); put('aM', g.M, 1); put('aU', g.U, 2);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(g.I), gl.STATIC_DRAW); gl.bindVertexArray(null);
    return (this.satMesh[key] = { vao, n: g.I.length });
  }
  drawSat(key, S, a, PS, v, look) {
    const gl = this.gl, w = this.pS.u, m = this.satGeo(key); gl.useProgram(this.pS.p); gl.bindVertexArray(m.vao); gl.disable(gl.CULL_FACE);
    gl.uniformMatrix4fv(w.uVP, false, PS); gl.uniform3fv(w.uO, sub(S.p, v.eye)); gl.uniform3fv(w.uX, S.X); gl.uniform3fv(w.uY, S.Y); gl.uniform3fv(w.uZ, S.Z); gl.uniform1f(w.uS, M);
    gl.uniform3fv(w.uLs, look.L); gl.uniform3fv(w.uUp, nrm(S.p)); gl.uniform3fv(w.uSky, look.env[0]); gl.uniform3fv(w.uHor, look.env[1]); gl.uniform3fv(w.uGnd, look.env[2]); gl.uniform3fv(w.uLc, look.env[3]); gl.uniform1f(w.uA, a); gl.uniform1i(w.uMode, look.md);
    gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null);
  }
  // the payload bay's slot and its door, then each Starlink: sliding out, then drifting away and turning slowly
  drawPez(F, v, PS, look) {
    const z = F.pez, S = F.ship; if (!z || this.fadeS < .02) return;
    const tr = (o, X, Y, Z) => ({ p: add(S.p, add(add(mul(S.X, o[0] * M), mul(S.Y, o[1] * M)), mul(S.Z, o[2] * M))), X, Y, Z });
    this.drawSat('slot', { p: S.p, X: S.X, Y: S.Y, Z: S.Z }, this.fadeS, PS, v, look);
    this.drawSat('door', tr([0, 1.45 * z.door, .02 * z.door], S.X, S.Y, S.Z), this.fadeS, PS, v, look);
    if (z.door < .05) return;
    for (let i = 0; i < z.n; i++) {
      const s0 = F.t - (z.t0 + i * z.dT); if (s0 < -1 || s0 > 1500) continue;
      const out = s0 < 0 ? 0 : s0 < 4 ? ease(s0 / 4) : 1, zz = 2.6 + 2.2 * out + (s0 > 4 ? .35 * (s0 - 4) : 0), sg = i % 2 ? 1 : -1, yy = 26 + (s0 > 4 ? .015 * (s0 - 4) * sg : 0);
      const ang = s0 > 4 ? .0035 * (s0 - 4) * ((i % 3) - 1 || .6) : 0, c = Math.cos(ang), sn = Math.sin(ang);
      const X = add(mul(S.X, c), mul(S.Y, sn)), Y = add(mul(S.Y, c), mul(S.X, -sn));
      if (s0 < 0 && z.door < .99) continue;
      this.drawSat(z.gen + ':f', tr([0, yy - GENS[z.gen].bus[1] / 2, zz], X, Y, S.Z), this.fadeS, PS, v, look);
    }
  }
  // what the steel reflects in each mode: sky, horizon and ground, and the colour of the light on it
  env(md, p, sun) {
    if (md === 1) { const up = nrm(p), day = Math.max(0, Math.min(1, dot(up, sun) * 4 + .35)), L = (a, b) => a.map((x, i) => x * (1 - day) + b[i] * day); return [[.004, .005, .01], L([.02, .03, .06], [.32, .52, .86]), L([.012, .014, .02], [.16, .22, .3]), L([.08, .09, .12], [1.12, 1.08, 1.0])]; }
    if (md === 2) return [[.10, .11, .115], [.22, .27, .26], [.15, .16, .165], [.95, .97, 1.0]];
    return [[.95, .94, .91], [.72, .88, .83], [.80, .79, .76], [1.05, 1.03, 1.0]];
  }
  // the paths over the ground (flown solid and lit, ahead dotted), and a pearl where a vehicle is too small to see
  overlay(v, F, mode) {
    const c = this.c2, dpr = this.dpr, W = this.W, H = this.H, dark = mode !== 'ixora'; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    if (!F) return;
    if (F.catchAt != null && F.boost && F.t > F.catchAt - 40 && F.t < F.catchAt + 12) this.catchCard(c, F, W, H, dark);
    const S = p => (this.occl(v, p) ? null : this.proj(v, p)), ink = dark ? 'rgba(236,232,223,' : 'rgba(29,32,33,', green = dark ? 'rgba(143,247,191,' : 'rgba(21,122,71,';
    const path = (at, t0, t1, now, col) => {
      const n = 220; let pen = false, last = null; c.lineCap = 'round'; c.lineJoin = 'round';
      for (const part of [[t0, Math.min(now, t1), true], [Math.max(t0, now), t1, false]]) {
        if (part[1] <= part[0]) continue; c.beginPath(); pen = false;
        for (let i = 0; i <= n; i++) { const t = part[0] + (part[1] - part[0]) * i / n, q = S(yup(at(t).p)); if (q && q[2] > 0) { if (pen) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); pen = true; last = q; } else pen = false; }
        c.setLineDash(part[2] ? [] : [2, 5]); c.strokeStyle = (part[2] ? col : ink) + (part[2] ? '.85)' : '.45)'); c.lineWidth = part[2] ? 2 : 1.4; c.stroke();
      }
      c.setLineDash([]); return last;
    };
    path(F.P.at, 0, F.P.tEnd, F.t, green);
    if (F.P.booster) path(F.P.booster.at, F.P.booster.tSep, F.P.booster.tLand, F.t, green);
    const pearl = (p, a) => { if (a < .02) return; const q = S(p); if (!q) return; c.globalAlpha = a; c.beginPath(); c.arc(q[0], q[1], 6, 0, Math.PI * 2); c.fillStyle = dark ? '#ece8df' : '#ffffff'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = green + '1)'; c.stroke(); c.globalAlpha = 1; };
    pearl(F.ship.p, 1 - this.fadeS); if (F.boost && !F.stacked) pearl(F.boost.p, (1 - this.fadeB) * (F.boost.fade ?? 1));
  }
  // the catch, drawn as a card: the tower from above, the arms swinging shut, the booster closing on the mount's axis
  catchCard(c, F, W, H, dark) {
    const w = Math.min(232, W - 28), h = 196, x0 = W - w - 14, y0 = H - h - 14, ink = dark ? 'rgba(236,232,223,' : 'rgba(29,32,33,', green = dark ? '#8ff7bf' : '#157a47';
    const pad = F.pad, B = F.boost, rel = sub(B.p, pad.p), hM = dot(rel, pad.Y) / M, off = [dot(rel, pad.X) / M, dot(rel, pad.Z) / M], dH = Math.hypot(...off);
    const armY = 101, over = hM - 36.5, open = F.arms.open, caught = F.t >= F.catchAt;
    c.save(); c.globalAlpha = Math.min(1, (F.t - (F.catchAt - 40)) / 2, (F.catchAt + 12 - F.t) / 2);
    // the card: frosted, a hairline, the grain is the page's
    c.fillStyle = dark ? 'rgba(18,20,21,.62)' : 'rgba(246,244,239,.7)'; c.strokeStyle = ink + '.18)'; c.lineWidth = 1;
    c.beginPath(); c.roundRect(x0, y0, w, h, 16); c.fill(); c.stroke();
    c.font = '500 10px "Red Hat Mono", monospace'; c.fillStyle = ink + '.6)'; c.fillText('CATCH · CHOPSTICKS', x0 + 14, y0 + 20);
    // the plan view: tower on the left, mount axis in the middle
    const cx = x0 + 70, cy = y0 + 96, sc = 1.25;   // px per metre
    c.strokeStyle = ink + '.35)'; c.setLineDash([2, 3]); c.beginPath(); c.arc(cx, cy, 4.5 * sc + 2, 0, 7); c.stroke(); c.setLineDash([]);
    c.fillStyle = ink + '.5)'; c.fillRect(cx - 33 * sc - 10, cy - 10, 12, 20);   // the tower
    const arm = (sg) => { const a = sg * .55 * open, hx = cx - 33 * sc + 2, hy = cy + sg * 8, L = 44 * sc; c.strokeStyle = caught ? green : ink + '.85)'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.moveTo(hx, hy); c.lineTo(hx + Math.cos(a) * L, hy + Math.sin(a) * L); c.stroke(); };
    arm(-1); arm(1);
    const bx = cx + Math.max(-60, Math.min(60, off[1] * sc)), by = cy + Math.max(-60, Math.min(60, off[0] * sc));
    c.beginPath(); c.arc(bx, by, 4.5 * sc, 0, 7); c.fillStyle = dark ? '#ece8df' : '#ffffff'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = green; c.stroke();
    // read-outs
    const R = (k, val, y) => { c.font = '500 9px "Red Hat Mono", monospace'; c.fillStyle = ink + '.5)'; c.fillText(k, x0 + 142, y); c.font = '600 13px "Red Hat Mono", monospace'; c.fillStyle = ink + '.92)'; c.fillText(val, x0 + 142, y + 15); };
    R('ABOVE ARMS', (caught ? 0 : Math.round(over)) + ' M', y0 + 46); R('OFF AXIS', Math.round(dH) + ' M', y0 + 82); R('ARMS', Math.round((1 - open) * 100) + '% SHUT', y0 + 118);
    // the steps
    const steps = [['BURN', F.t > F.catchAt - 25], ['OVER ARMS', over < 60 || caught], ['CAUGHT', caught]];
    steps.forEach(([t, on], i) => { const y = y0 + 166 + 0 * i, x = x0 + 14 + i * ((w - 28) / 3); c.beginPath(); c.arc(x + 4, y - 4, 3.5, 0, 7); c.fillStyle = on ? green : 'transparent'; c.fill(); c.strokeStyle = on ? green : ink + '.4)'; c.lineWidth = 1.2; c.stroke(); c.font = '500 8.5px "Red Hat Mono", monospace'; c.fillStyle = ink + (on ? '.9)' : '.45)'); c.fillText(t, x + 12, y - 1); });
    c.restore();
  }
  readout(v, F) {
    if (!this.readEl) return;
    const eye = (Math.hypot(...v.eye) - 1) * RE_KM, fmt = x => (x >= 100 ? Math.round(x).toLocaleString('en') + ' km' : x >= 1 ? x.toFixed(1) + ' km' : Math.round(x * 1000) + ' m');
    let s = 'EYE ' + fmt(eye) + ' · TILT ' + Math.round(this.tilt.x) + '°';
    if (this.focus === 'sat') { const S = this.satFr(); if (S) s = S.name.toUpperCase() + ' · ' + GENS[S.gen].name.replace('Starlink ', '').toUpperCase() + ' · ' + fmt((Math.hypot(...S.p) - 1) * RE_KM) + ' up · ' + fmt(Math.hypot(...sub(v.eye, S.p)) * RE_KM) + ' away'; }
    else if (F && this.focus === 'pez' && F.pez) { const z = F.pez, k = Math.max(0, Math.min(z.n, Math.floor((F.t - z.t0) / z.dT) + 1)); s = 'PAYLOAD · ' + k + ' OF ' + z.n + ' ' + GENS[z.gen].name.toUpperCase() + ' OUT'; }
    else if (F && this.focus) { const T = this.focus === 'booster' && F.boost ? F.boost : F.ship; s = (this.focus === 'booster' ? 'SUPER HEAVY' : F.stacked ? 'STACK' : 'STARSHIP') + ' · ' + fmt((Math.hypot(...T.p) - 1) * RE_KM) + ' up · ' + fmt(Math.hypot(...sub(v.eye, T.p)) * RE_KM) + ' away'; }
    if (s !== this.readS) { this.readS = s; this.readEl.textContent = s; }
  }
}
