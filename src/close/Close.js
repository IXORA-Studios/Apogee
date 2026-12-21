import { starlinkGeo, genOf, GENS, SAT_VS, SAT_FS } from './starlink';
import { Starbase } from './starbase';
import { Plumes, Trails, Puffs, ENGINES } from './plume';
import { Imagery, IMAGERY_GLSL, EOX } from './imagery';
import { makeSwarm } from '../sky/swarm';
import { flightAt, add, sub, mul, dot, cross, nrm, v3, toLL, yup, frame, ease, CATCH, lookLimit } from './flight';
import { telemetry } from '../launch/telemetry.js';
import { Sky, bodiesAt, NAMES } from './sky';
import { AU, toFixed, eclDir, orbitOf, moonAt, gmst as skyTurn, PLANETS } from '../sky/ephem.js';
import { field, engrave, body, lagrange, EARTH_X, MOON_X } from './chart';
// The close view: the In orbit globe seen through a real camera, so it can tilt toward the horizon, turn, and come
// down to the surface (Google-Earth style), and so a Starship flight can be seen up close: ship and Super Heavy as
// models, stacked on the pad, separating at staging, each flying its own path. Built from the IXORA globe board
// (Globe v3: camera, relief, materials, the steel and tile shader, the fly-to and the zoom from the pearl into the ship).
// It is a second canvas laid over the flat globe: it fades in at the same view, and hands back the same way.
// Loaded only when first used. Draws only while something moves.

const RE_KM = 6371, HR = 8848 / 6371000, M = 1 / 6371000, D2R = Math.PI / 180, T15 = Math.tan(15 * D2R);
// a view's camera, as fields of the view: split screen keeps a second set for its other pane
const FAR_LD = Math.log(130 * AU);   // as far out as it goes: Neptune's orbit, with room round it
// how big the planets are on the chart (px): their order kept, not their scale, which would leave dots too small to see
const CHART_R = { mercury: 4, venus: 6, earth: 6.5, mars: 5, jupiter: 11, saturn: 9.5, uranus: 7.5, neptune: 7.5 }, clampK = (x, a, b) => Math.max(a, Math.min(b, x));
const CAMK = ['lon', 'lat', 'ld', 'tilt', 'head', 'alt', 'focus', 'target', 'fl', 'g'];
const ICON = {
  ship: '<path d="M12 2.5c2.4 2.3 3.4 5.6 3.4 8.6V20H8.6v-8.9c0-3 1-6.3 3.4-8.6z"/><path d="M8.6 15l-2.4 3.6h2.4M15.4 15l2.4 3.6h-2.4"/>',
  booster: '<rect x="8.5" y="3" width="7" height="17.5" rx="1"/><path d="M6.4 5.5h2.1M15.5 5.5h2.1M9.5 20.5l-.8 1.5M14.5 20.5l.8 1.5"/>',
  pez: '<rect x="5" y="4" width="14" height="16" rx="2"/><path d="M8 9h8M8 12.5h8M8 16h5"/>',
  tower: '<path d="M6 21V3h4v18M6 7.5h4M6 12h4M6 16.5h4M10 6h8M10 9h6"/><path d="M14 21l2.2-6.5 2.2 6.5"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c3.2 3.2 3.2 13.8 0 17M12 3.5c-3.2 3.2-3.2 13.8 0 17"/>',
  free: '<path d="M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.8 18.2 12 18.2 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.8"/>',
  split: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M12 5v14"/>',
  swap: '<path d="M7 7h12l-3-3M17 17H5l3 3"/>',
  sat: '<path d="M4 14l6-6 6 6-6 6z"/><path d="M14 4l6 6"/>',
  moon: '<circle cx="9" cy="14" r="5.5"/><circle cx="18.5" cy="6" r="2"/><path d="M13.2 5.2A10.5 10.5 0 0 1 16 4.6M19.6 9.4a10.5 10.5 0 0 1-1 5"/>',
  system: '<circle cx="12" cy="12" r="2.4"/><ellipse cx="12" cy="12" rx="9.5" ry="4.6" transform="rotate(-24 12 12)"/><path d="M19.6 6.6h.01M5.2 10.4h.01" stroke-width="3"/>',
};

// ---------------- vectors and matrices (y-up world, Earth radius 1) ----------------
const persp = (fy, a, n, f, oy, ox = 0) => { const t = 1 / Math.tan(fy / 2); return [t / a, 0, 0, 0, 0, t, 0, 0, ox, oy, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; };   // ox, oy: where the view's centre sits off the canvas centre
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
// The hulls of Starship and Super Heavy come from the Starbase model (starbase.js, parts `ship` and `booster`); the
// model has no engines, so these are drawn here: the engine bay's floor and the Raptors under it.
// Starship: 3 sea-level Raptors in the middle and 3 vacuum Raptors outside them, below its base (y 0)
function shipEnginesGeo() {
  const g = geo(), { lathe } = g, y0 = -2.6;
  lathe([[0.01, 2.62], [4.42, 2.62]], 0, 0, 48, 3, y0);
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI * 2 / 3, cx = Math.cos(a) * 1.35, cz = Math.sin(a) * 1.35;
    lathe([[.55, 2.6], [.42, 2.35], [.34, 2.15], [.5, 1.6], [.68, 0.95], [.76, 0.55], [.8, 0.5]], cx, cz, 24, 2, y0);
    lathe([[.8, 0.5], [.72, 0.5]], cx, cz, 24, 2, y0);
  }
  for (let k = 0; k < 3; k++) {
    const a = k * Math.PI * 2 / 3 + Math.PI / 3, cx = Math.cos(a) * 3.0, cz = Math.sin(a) * 3.0;
    lathe([[.6, 2.6], [.42, 2.3], [.55, 1.9], [.9, 1.2], [1.15, 0.4], [1.24, -0.4], [1.27, -0.45]], cx, cz, 32, 2, y0);
    lathe([[1.27, -0.45], [1.18, -0.45]], cx, cz, 32, 2, y0);
  }
  return g;
}
// Super Heavy: 33 Raptors (3 centre, 10 middle ring, 20 outer) under the hull, which starts 2.07 m above the mount
function boosterEnginesGeo() {
  const g = geo(), { lathe } = g, y0 = .87;
  lathe([[0.01, 1.25], [4.45, 1.25]], 0, 0, 48, 3, y0);
  const bell = [[.5, 1.2], [.38, .95], [.3, .75], [.45, .2], [.62, -.45], [.7, -.9], [.73, -.95]];
  const ring = (n, r, off) => { for (let k = 0; k < n; k++) { const a = k * Math.PI * 2 / n + off, cx = Math.cos(a) * r, cz = Math.sin(a) * r; lathe(bell, cx, cz, 18, 2, y0); lathe([[.73, -.95], [.66, -.95]], cx, cz, 18, 2, y0); } };
  ring(3, .9, 0); ring(10, 2.45, .2); ring(20, 3.75, .05);
  return g;
}
// plumes: a soft cone of light below the engines (material 8), drawn additively

// ---------------- shaders ----------------
const HEAD = '#version 300 es\nprecision highp float;\n';
const PLANET_VS = HEAD + `
in vec2 aLL; uniform mat4 uVP; uniform vec3 uEye; uniform sampler2D uElev, uElevLo; uniform float uDisp, uHs, uHiK;
uniform vec4 uPatch, uPad;   // uPatch: a fine grid's corner and size (lon, lat, radians); uPad: the launch pad's direction, w on
out vec2 vUV; out vec3 vN; out vec3 vP;
void main(){
  vec2 ll = uPatch.z > 0. ? uPatch.xy + aLL*uPatch.zw : aLL;
  vec2 uv = vec2(ll.x/6.2831853+.5, .5-ll.y/3.1415927);
  float h = mix(textureLod(uElevLo, uv, 0.).r, textureLod(uElev, uv, 0.).r, uHiK)*uHs;
  float c = cos(ll.y); vec3 n = vec3(c*cos(ll.x), sin(ll.y), -c*sin(ll.x));
  h *= mix(1., smoothstep(.8, 4., length(n - uPad.xyz)*6371.), uPad.w);   // the pad's ground is level and at sea level, as the pad is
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
    // city lights: the map is only about 3 km a pixel, so close in they are toned down and tightened rather than left to bloom
    { float ek = smoothstep(900., 60., (length(uEye) - 1.)*6371.);
      col += pow(max(lt - .02, 0.), vec3(mix(1.35, 2.1, ek)))*(1.-day)*mix(2.1, 1.25, ek)*vec3(1.,.8,.52)*uLights; }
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
in vec2 vQ; out vec4 o; uniform vec3 uXA, uYA, uZA; uniform vec4 uFv; uniform vec3 uEye, uSun, uL; uniform int uMode;
vec3 irid(float t){ return .55+.45*cos(6.2831853*(vec3(0.,.33,.67)+t)); }
void main(){
  // the ray through this pixel, straight from the camera's axes (no matrix inverse: it loses precision close to the ground)
  vec3 dir = normalize(uXA*((vQ.x + uFv.w)*uFv.x) + uYA*((vQ.y + uFv.z)*uFv.y) - uZA);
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
    on(ov, 'pointerdown', e => this.route(e, 'down')); on(ov, 'pointermove', e => this.route(e, 'move')); on(ov, 'pointerup', e => this.route(e, 'up')); on(ov, 'pointercancel', e => this.route(e, 'up'));
    on(ov, 'wheel', e => this.route(e, 'wheel'), { passive: false }); on(ov, 'contextmenu', e => e.preventDefault()); on(ov, 'dblclick', e => this.route(e, 'dbl'));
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
    // a fine grid laid over the ground under the camera near the surface: the whole-planet grid's flat facets sag up
    // to 140 m below the true surface, which left the pad and the vehicles standing above the ground
    { const NP = 128, pl = new Float32Array((NP + 1) * (NP + 1) * 2); let q = 0; for (let j = 0; j <= NP; j++) for (let i = 0; i <= NP; i++) { pl[q++] = i / NP; pl[q++] = j / NP; }
      const pi = new Uint32Array(NP * NP * 6); q = 0; for (let j = 0; j < NP; j++) for (let i = 0; i < NP; i++) { const a = j * (NP + 1) + i, b = a + NP + 1; pi[q++] = a; pi[q++] = a + 1; pi[q++] = b; pi[q++] = a + 1; pi[q++] = b + 1; pi[q++] = b; }
      this.vaoP = gl.createVertexArray(); gl.bindVertexArray(this.vaoP); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, pl, gl.STATIC_DRAW);
      const la2 = gl.getAttribLocation(this.pE.p, 'aLL'); gl.enableVertexAttribArray(la2); gl.vertexAttribPointer(la2, 2, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, pi, gl.STATIC_DRAW); this.nP = pi.length; gl.bindVertexArray(null); }
    this.mSh = this.mesh(shipEnginesGeo()); this.mBo = this.mesh(boosterEnginesGeo());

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
    const gl = this.gl, t = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t);   // a spare unit: never the planet's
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
    this.FW = W; this.FH = H; if (this.W !== W || this.H !== H || this.dpr !== dpr) { this.W = W; this.H = H; this.dpr = dpr; for (const c of [this.cv, this.ov]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); } this.dirty = true; }
  }
  view() {
    const lon = this.lon.x, lat = this.lat.x, F = frame(lon, lat), h = this.head.x * D2R, t = this.tilt.x * D2R;
    const d = Math.exp(this.ld.x), cs = this.far || d > 1500 ? ease((this.ld.x - Math.log(2000)) / Math.log(12)) : 0;   // far out the view's middle slides from Earth to the Sun
    const T = add(mul(F.U, 1 + this.alt), cs ? mul(bodiesAt(this.api.now()).sun, cs) : this.far || d > 60 ? mul(bodiesAt(this.api.now()).moon, (this.emOff || 0) * ease((this.ld.x - Math.log(40)) / Math.log(5))) : [0, 0, 0]), fw = add(mul(F.N, Math.cos(h)), mul(F.E, Math.sin(h)));
    const back = add(mul(F.U, Math.cos(t)), mul(fw, -Math.sin(t)));
    const eye = add(T, mul(back, d)), zA = back, yA = nrm(add(mul(F.U, Math.sin(t)), mul(fw, Math.cos(t)))), xA = cross(yA, zA);
    const V = [xA[0], yA[0], zA[0], 0, xA[1], yA[1], zA[1], 0, xA[2], yA[2], zA[2], 0, 0, 0, 0, 1];
    const re = Math.hypot(...eye), altE = re - 1, mx = HR * this.exag(altE) * 1.05;
    const near = Math.max(1e-7, (altE - mx) * .5), far = re + 1.3;
    const P = persp(30 * D2R, this.W / this.H, near, far, this.oy, this.ox);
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
    const a = this.W / this.H, nx = (x / this.W * 2 - 1 + (this.ox || 0)) * T15 * a, ny = (1 - y / this.H * 2 + this.oy) * T15;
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
    this.size(); this.ins = this.api.inset ? this.api.inset() : null; this.oy = 1 - 2 * (from.cy / this.H); this.oy = -this.oy; // the flat globe sits a little below centre
    snap(this.lon, from.lon); snap(this.lat, from.lat); snap(this.ld, CloseView.ldFor(from.R, this.H)); snap(this.tilt, 0); snap(this.head, 0); this.alt = 0; this.focus = null;
    this.from = from; this.alive = true; this.leaving = false; this.fadeIn = 0; this.cv.style.opacity = this.ov.style.opacity = '0'; this.hud.style.opacity = '0';
    this.host.classList.add('gc-on');
    if (how.ship) this.flyTo(how.target || 'ship');
    if (how.sat) this.flyTo('sat');
    if (how.split) { this.F = this.flight(); this.startSplit(); }
    if (how.grab) this.down(how.grab, true);
    if (how.space) this.flyTo(how.space);
    this.hudDraw(); this.loop();
  }
  leave() {
    if (!this.alive || this.leaving) return;
    // back to a straight-down view first, then hand over and fade
    this.far = false;
    const need = CloseView.rFor(this.ld.x, this.H) < this.from.R * .97 || this.tilt.x > 1 || Math.abs(((this.head.x % 360) + 540) % 360 - 180) > 1 || this.focus || CloseView.rFor(this.ld.x, this.H) > this.from.R * 1.05;
    if (need) { const S = this.focus ? this.tgtPos() : null, ll = S ? toLL(S) : [this.lon.x, this.lat.x]; this.focus = null; this.alt = 0; this.fly({ lon: ll[0], lat: ll[1], ld: CloseView.ldFor(this.from.R, this.H), tilt: 0, head: Math.round(this.head.x / 360) * 360, alt: 0, dur: S || this.ld.x > Math.log(8) ? 0 : .45 }, () => this.handBack()); }
    else this.handBack();
  }
  handBack() {
    this.leaving = true; this.leaveT = 0;
    this.api.onLeave({ lon: this.lon.x, lat: this.lat.x, R: CloseView.rFor(this.ld.x, this.H) });
  }
  dispose() {
    this.alive = false; cancelAnimationFrame(this.raf); clearTimeout(this.to);
    (this.offs || []).forEach(f => f()); try { this.ro && this.ro.disconnect(); } catch (e) {}
    this.host.classList.remove('gc-on', 'gc-split'); this.cv.remove(); this.ov.remove(); this.hud.remove();
    if (this.crEl) this.crEl.remove(); if (this.promptEl) this.promptEl.remove(); if (this.paneEls) this.paneEls.forEach(e => e.remove()); if (this.img) { try { this.img.dispose(); } catch (e) {} this.img = null; } if (this.sb) { try { this.sb.dispose(); } catch (e) {} this.sb = null; }
    const x = this.gl && this.gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext();
  }
  // ---------------- the flight ----------------
  flight() { return flightAt(this.api.launch(), this.api.time()); }
  satFr() {
    // one position per frame (a Starlink moves 7.6 km a second: two clocks a few ms apart would split model and camera)
    const t = this.tFrame || this.api.now(); if (this.SFt === t && this.SF !== undefined) return this.SF; this.SFt = t;
    const s = this.api.sat && this.api.sat(t), s1 = this.api.sat && this.api.sat(t + 1000); if (!s || !s1) return (this.SF = null);
    const p = yup(s.p), q = yup(s1.p), Y = nrm(p); let X = sub(q, p); X = nrm(sub(X, mul(Y, dot(X, Y)))); const Z = cross(X, Y);
    return (this.SF = { p, X, Y, Z, name: s.name, gen: genOf(s.name) });
  }
  tgtPos() { if (this.target === 'sat') { const S = this.satFr(); return S ? S.p : null; } const f = this.F || this.flight(); if (!f) return null; if (this.target === 'tower') return f.pad ? add(f.pad.p, mul(f.pad.Y, 70 * M)) : null; if (this.target === 'pez') { const S = f.ship; return add(S.p, add(mul(S.Y, 24 * M), mul(S.Z, 6 * M))); } const B = this.target === 'booster' && f.boost, T = B ? f.boost : f.ship; return add(T.p, mul(T.Y, (B ? 36 : f.stacked ? 60 : 25) * M)); }   // the middle of the vehicle, so it sits whole in the frame
  // ---------------- fly-to (van Wijk & Nuij): zoom out, travel, zoom in ----------------
  flyTo(target) {
    this.target = target || 'ship'; this.far = false;
    if (this.target === 'moon' || this.target === 'system') {
      // straight down on the plane they move in, from the north, with the Moon (or, from the Sun, Earth) to the right
      const sys = this.target === 'system', ms = this.api.now(), B = bodiesAt(ms), up = sys ? yup(toFixed(eclDir(0, 90, ms), ms)) : this.moonUp(ms), ll = toLL(up), Fr = frame(ll[0], ll[1]), rt = sys ? mul(B.sun, -1) : B.moon, hd = Math.atan2(-dot(rt, Fr.N), dot(rt, Fr.E)) / D2R;
      const Wv = this.W - (this.ins && this.ins.r || 0), dw = Wv < 640 ? 66 : 104, pxR = sys ? Math.min(this.H * .43, (Wv - dw) * .46) : Math.min(this.H * .47, (Wv - dw - 62) / 2.17);   // how far out Mars's orbit, or the Moon, falls: all five Lagrange points clear of the camera strip
      this.emOff = (Wv / 2 - (dw + (Wv - dw) / 2 - .088 * pxR)) / pxR;
      this.far = true; this.focus = null; this.fly({ lon: ll[0], lat: ll[1], ld: Math.log((sys ? 1.62 * AU : Math.hypot(...B.moon)) * this.H / 2 / T15 / pxR), dur: 3, tilt: 0, head: hd, alt: 0 });
      this.api.say && this.api.say((sys ? 'The solar system, as it is now' : 'Earth and the Moon, as they are now') + '. Escape to leave.'); this.hudDraw(); return;
    }
    if (this.target === 'sat') { const S = this.satFr(); if (!S) return; const ll = toLL(S.p), Fr = frame(ll[0], ll[1]), hd = Math.atan2(dot(S.X, Fr.E), dot(S.X, Fr.N)) / D2R, span = GENS[S.gen].wings === 1 ? .018 : GENS[S.gen].wing[0] * .0055;
      this.fly({ ship: true, ld: Math.log(span / RE_KM), tilt: 68, head: hd + 130, alt: () => Math.hypot(...this.tgtPos()) - 1 }); this.api.say && this.api.say('Flying to ' + S.name + ' (' + GENS[S.gen].name + '). Escape to leave.'); return; }
    const f = this.F = this.flight(); if (!f) return;
    if (this.target === 'pez') { const S = f.ship, p = this.tgtPos(), ll = toLL(p), Fr = frame(ll[0], ll[1]), d = mul(S.Z, -1), hd = Math.atan2(dot(d, Fr.E), dot(d, Fr.N)) / D2R;
      this.fly({ ship: true, ld: Math.log(.075 / RE_KM), tilt: 78, head: hd, alt: () => Math.hypot(...this.tgtPos()) - 1 }); this.api.say && this.api.say('Flying to the payload door. Escape to leave.'); return; }
    if (this.target === 'tower') { if (!f.pad) return; const ll = toLL(this.tgtPos()), Fr = frame(ll[0], ll[1]), hd = Math.atan2(dot(f.pad.Z, Fr.E), dot(f.pad.Z, Fr.N)) / D2R;
      this.fly({ ship: true, ld: Math.log(.34 / RE_KM), tilt: 76, head: hd + 200, alt: () => Math.hypot(...this.tgtPos()) - 1 }); this.api.say && this.api.say('Watching from the tower. Escape to leave.'); return; }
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
      const q0 = -Math.asinh(b0), q1 = -Math.asinh(b1);   // as a logarithm this rounds to log 0 between a ship's length and the planets
      S = (q1 - q0) / rho;
      fn = s => { const co = Math.cosh(q0); return [w0 / r2 * (co * Math.tanh(rho * s + q0) - Math.sinh(q0)) / d1, w0 * co / Math.cosh(rho * s + q0)]; };
    }
    const reduce = !this.api.motion();
    this.fl = { from, tgt, S, fn, dur: reduce ? .25 : to2.dur || Math.max(.8, Math.min(2.1, S * .5)), t: 0, ship: !!to2.ship, then };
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
  xy(e) { const r = this.ov.getBoundingClientRect(), o = this.po || [0, 0]; return [e.clientX - r.left - o[0], e.clientY - r.top - o[1]]; }
  // on a craft the camera swings right round it, below as well as above, so it can look up into space; it stops short of
  // the ground (lookLimit, in flight.js). On the globe itself it tilts toward the horizon only
  maxTilt() { const d = Math.exp(this.ld.x); return this.focus ? lookLimit(this.alt, d) : 80 - 50 * Math.min(1, Math.max(0, (d - .05) / 1.5)); }
  setLd(x) { const lo = this.focus ? Math.log(.04 / RE_KM) : this.far ? CloseView.ldFor(this.from.R, this.H) : Math.log(.004), hi = this.far ? FAR_LD : Math.log(5); snap(this.ld, Math.max(lo, Math.min(hi, x))); }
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
    if (this.far) { const h = this.head.x * D2R, ch = Math.cos(h), sh = Math.sin(h); snap(this.lon, this.lon.x + (-dx * ch + dy * sh) * .3); snap(this.lat, Math.max(-85, Math.min(85, this.lat.x + (dx * sh + dy * ch) * .3))); }
    else if (g.tiltMode || this.focus) { snap(this.tilt, Math.max(0, Math.min(this.maxTilt(), this.tilt.x - dy * .3))); snap(this.head, this.head.x - dx * .35); }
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
    this.g = null; if (!g.moved || g.tiltMode || this.focus || this.far || g.hist.length < 2) { this.maybeBack(); return; }
    const a = g.hist[0], b = g.hist[g.hist.length - 1], dt = Math.max(.016, (b[0] - a[0]) / 1000), vl = (b[1] - a[1]) / dt, vt = (b[2] - a[2]) / dt;
    to(this.lon, this.lon.x + vl * .3, vl, .8, 1); to(this.lat, Math.max(-85, Math.min(85, this.lat.x + vt * .3)), vt, .8, 1); this.kick();
  }
  wheel(e) {
    e.preventDefault(); if (this.fl && !this.fl.then) this.fl = null;
    const [x, y] = this.xy(e), k = e.deltaMode === 1 ? .06 : e.deltaMode === 2 ? 1 : .0022, f = Math.exp(e.deltaY * k);
    if (!this.focus && !this.far && f < 1) { const v = this.view(), p = this.ray(v, x, y); if (p) { let dl = p[0] - this.lon.x; if (dl > 180) dl -= 360; if (dl < -180) dl += 360; snap(this.lon, this.lon.x + dl * (1 - f)); snap(this.lat, this.lat.x + (p[1] - this.lat.x) * (1 - f)); } }
    this.setLd(this.ld.x + Math.log(f));
    if (this.focus && Math.exp(this.ld.x) > .5) { const p = this.tgtPos(); this.focus = null; this.setLd(Math.log(Math.exp(this.ld.x) + this.alt)); this.alt = 0; if (p) { const ll = toLL(p); snap(this.lon, ll[0]); snap(this.lat, ll[1]); } this.hudDraw(); }
    snap(this.tilt, Math.min(this.tilt.x, this.maxTilt())); this.touched = performance.now(); this.kick();
    clearTimeout(this.wt); this.wt = setTimeout(() => this.maybeBack(), 250);
  }
  /** the page's zoom keys while this view is up: in steps; out past the flat globe's range hands back to it */
  zoomStep(dir) {
    if (!this.alive || this.leaving) return;
    if (this.split && !this.inP) { this.inPane(this.split.active, () => this.zoomStep(dir)); this.kick(); return; }
    if (this.split) { const ld = this.ld.x + (dir > 0 ? -.7 : .7), lo = this.focus ? Math.log(.04 / RE_KM) : Math.log(.004); to(this.ld, Math.max(lo, Math.min(Math.log(5), ld)), 0, .35, 1); return; }
    if (this.far) { const x = this.ld.t + (dir > 0 ? -1.1 : 1.1); if (dir > 0 && x < CloseView.ldFor(this.from.R, this.H) + .05) { this.leave(); return; } if (this.fl) this.fl = null; to(this.ld, Math.min(FAR_LD, x), 0, .45, 1); this.touched = performance.now(); this.kick(); return; }
    const ld = this.ld.x + (dir > 0 ? -.7 : .7);
    if (dir < 0 && CloseView.rFor(ld, this.H) < this.from.R * 1.03) { this.leave(); return; }
    if (this.focus && dir < 0 && Math.exp(ld) > .5) { this.leave(); return; }
    if (this.fl && !this.fl.then) this.fl = null; const lo = this.focus ? Math.log(.04 / RE_KM) : Math.log(.004); to(this.ld, Math.max(lo, Math.min(Math.log(5), ld)), 0, .35, 1); this.touched = performance.now(); this.kick();
  }
  // zoomed back out to the flat globe's range, looking straight down: hand back to it
  maybeBack() {
    if (!this.alive || this.split || this.focus || this.fl || this.g) return;
    if (this.far) { if (this.ld.x < CloseView.ldFor(this.from.R, this.H) + .03) this.leave(); return; }
    if (this.tilt.x > 2) return;
    const hd = Math.abs(((this.head.x % 360) + 540) % 360 - 180) < 3, r = CloseView.rFor(this.ld.x, this.H);
    if (hd && r < this.from.R * 1.03) { snap(this.tilt, 0); this.handBack(); }
  }
  dbl(e) { const [x, y] = this.xy(e), v = this.view(), p = this.ray(v, x, y); if (p && !this.focus) this.fly({ lon: p[0], lat: p[1], ld: this.ld.x - .9, tilt: this.tilt.x, head: this.head.x, alt: 0 }); }
  key(e) {
    if (!this.alive || e.target && e.target.closest && e.target.closest('input, textarea, [contenteditable]')) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); if (this.split) this.endSplit(this.split.active); else this.leave(); }
  }
  kick() { this.dirty = true; if (!this.raf) this.loop(); }
  // ---------------- the camera dial: a thin strip on the left (option C1, as a vertical strip) ----------------
  hudDraw() {
    const f = this.F || this.flight(), h = this.hud; h.textContent = ''; this.dialEl = null;
    const sp2 = this.split, dial = document.createElement('div'); dial.className = 'gcdial glass'; dial.setAttribute('role', 'group'); dial.setAttribute('aria-label', 'Camera');
    const key = (id, label, on, fn) => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'gck' + (on ? ' on' : ''); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.setAttribute('aria-label', label); b.setAttribute('data-tip', label);
      b.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[id] + '</svg><i></i>';
      b.onclick = () => { fn(); this.hudDraw(); this.kick(); }; dial.append(b); return b;
    };
    const sep = () => { const i = document.createElement('span'); i.className = 'gcsep'; dial.append(i); };
    // in a split the dial steers the pane last touched
    const inA = fn => () => sp2 ? this.inPane(sp2.active, fn) : fn();
    const foc = () => sp2 ? this.inPane(sp2.active, () => this.focus) : this.focus;
    const home = () => { key('globe', 'Back to the globe', false, () => { if (this.split) this.endSplit(this.split.active); this.leave(); }).removeAttribute('aria-pressed'); sep(); };
    if (f && f.P && f.P.starship) {
      home(); key('ship', f.stacked ? 'Ship (on the stack)' : 'Ship', foc() === 'ship', inA(() => this.flyTo('ship')));
      if (f.boost) key('booster', 'Super Heavy', foc() === 'booster', inA(() => this.flyTo('booster')));
      if (f.pez) key('pez', 'Payload door', foc() === 'pez', inA(() => this.flyTo('pez')));
      if (f.pad) key('tower', 'Tower', foc() === 'tower', inA(() => this.flyTo('tower')));
      key('free', 'Free look', !foc() && !this.far, inA(() => this.free()));
      if (this.canSplit(f) || sp2) { sep(); key('split', sp2 ? 'One view' : 'Split screen: Super Heavy and the ship', !!sp2, () => sp2 ? this.endSplit(sp2.active) : this.startSplit());
        if (sp2) key('swap', 'Swap the two views', false, () => this.swapPanes()); }
    } else if (this.target === 'sat') {
      home(); key('sat', 'Starlink', this.focus === 'sat', () => this.flyTo('sat')); key('free', 'Free look', !this.focus, () => this.free());
    }
    // the wider space: out to the Moon, and out to the planets
    if (!sp2) { if (!dial.childElementCount) home(); else sep(); const at = this.far && this.target; key('moon', 'Earth and the Moon', at === 'moon', () => this.flyTo('moon')); key('system', 'Solar system', at === 'system', () => this.flyTo('system')); }
    if (dial.childElementCount) { h.append(dial); this.dialEl = dial; }
    const r = document.createElement('span'); r.className = 'gcread mono'; this.readEl = r; this.readS = ''; h.append(r);
    this.paneDom();
  }
  free() { if (this.far) { this.leave(); return; } if (!this.focus && !this.fl) return; const p = this.focus ? this.tgtPos() : null; this.fl = null; this.focus = null; if (p) { const ll = toLL(p); snap(this.lon, ll[0]); snap(this.lat, ll[1]); this.setLd(Math.log(Math.exp(this.ld.x) + this.alt)); } this.alt = 0; }
  // ---------------- split screen: Super Heavy and the ship side by side, each its own camera ----------------
  canSplit(f) { return !!(f && f.P && f.P.starship && f.P.booster && f.boost && f.t > f.P.booster.tSep - 1.5); }   // from the moment of staging (the offer comes a second before)
  camSave() { const o = {}; for (const k of CAMK) o[k] = this[k]; return o; }
  camLoad(o) { for (const k of CAMK) this[k] = o[k]; }
  camKey() { return [this.lon.x.toFixed(6), this.lat.x.toFixed(6), this.ld.x.toFixed(5), this.tilt.x.toFixed(3), this.head.x.toFixed(3), this.alt.toFixed(9), this.focus || ''].join(','); }
  stepCam(dt, F) {
    let mv = false;
    // far out the view stands still among the stars, not over a turning Earth
    { const g = skyTurn(this.api.now()); if (this.far && this.gm0 != null && !this.fl) { this.lon.x -= wrap(g - this.gm0); this.lon.t = this.lon.x; } this.gm0 = g; }
    if (this.fl) { this.stepFly(dt); mv = true; } else for (const s2 of [this.lon, this.lat, this.ld, this.tilt, this.head]) mv = spStep(s2, dt) || mv;
    if (this.focus && !this.fl && (F || this.target === 'sat') && this.tgtPos()) { const p = this.tgtPos(), ll = toLL(p); let lon = ll[0]; while (lon - this.lon.x > 180) lon -= 360; while (lon - this.lon.x < -180) lon += 360; snap(this.lon, lon); snap(this.lat, ll[1]); this.alt = ll[2] - 1; }
    return mv;
  }
  /** the two panes in CSS px: side by side on a wide view, one above the other on a tall one */
  paneRects() {
    const ins = this.ins || { r: 0, b: 0 }, W = Math.max(200, (this.FW || this.W) - ins.r), H = Math.max(160, (this.FH || this.H) - ins.b), r = this.split ? this.split.ratio : .5, g = 2;   // the room the page leaves (the replay panel takes the right, or the bottom on a phone)
    if (W >= H * .9 && W >= 560) { const a = Math.round(W * r); return [{ x: 0, y: 0, w: a - g / 2, h: H }, { x: a + g / 2, y: 0, w: W - a - g / 2, h: H }]; }
    const a = Math.round(H * r); return [{ x: 0, y: 0, w: W, h: a - g / 2 }, { x: 0, y: a + g / 2, w: W, h: H - a - g / 2 }];
  }
  /** run fn as pane i: its size, its place, its camera (pane 0 owns the view's own camera; pane 1 keeps its own) */
  inPane(i, fn) {
    if (!this.split) return fn();
    if (this.inP) return fn();
    const R = this.paneRects()[i], dpr = this.dpr, save = { W: this.W, H: this.H, po: this.po, vpR: this.vpR, oy: this.oy, ox: this.ox };
    let mine = null; if (i === 1) { mine = this.camSave(); this.camLoad(this.split.cam); }
    this.W = R.w; this.H = R.h; this.po = [R.x, R.y]; this.oy = 0; this.ox = 0; this.inP = i + 1;
    this.vpR = [Math.round(R.x * dpr), Math.round(((this.FH || R.h) - R.y - R.h) * dpr), Math.round(R.w * dpr), Math.round(R.h * dpr)];
    try { return fn(); }
    finally { if (i === 1) { this.split.cam = this.camSave(); this.camLoad(mine); } this.inP = 0; Object.assign(this, save); }
  }
  route(e, name) {
    if (!this.split) return this[name](e);
    const r = this.ov.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, L = this.paneRects()[1], at = x >= L.x && y >= L.y ? 1 : 0;
    let i = at; if (name === 'move' || name === 'up') i = this.gPane ?? at; if (name === 'down') { this.gPane = at; if (this.split.active !== at) { this.split.active = at; this.hudDraw(); } }
    const out = this.inPane(i, () => this[name](e)); if (name === 'up' && !this.pts.size) this.gPane = null; return out;
  }
  startSplit() {
    const f = this.F || this.flight(); if (!this.canSplit(f) || this.split) return;
    const keep = this.camSave(), mk = () => { const o = this.camSave(); o.lon = sp(this.lon.x); o.lat = sp(this.lat.x); o.ld = sp(this.ld.x); o.tilt = sp(this.tilt.x); o.head = sp(this.head.x); o.fl = null; o.g = null; return o; };
    this.split = { ratio: .5, cam: mk(), active: 0 }; void keep; this.host.classList.add('gc-split'); this.ins = this.api.inset ? this.api.inset() : null; this.ox = !this.split && this.ins && this.ins.r && this.W ? this.ins.r / this.W : 0;
    this.inPane(0, () => this.flyTo('booster')); this.inPane(1, () => this.flyTo('ship'));
    this.api.say && this.api.say('Split screen: Super Heavy on the ' + (this.paneRects()[0].w < (this.FW || this.W) ? 'left' : 'top') + ', the ship on the ' + (this.paneRects()[0].w < (this.FW || this.W) ? 'right' : 'bottom') + '. Escape for one view.');
    this.dirty = true; this.hudDraw(); this.kick();
  }
  /** back to one view, keeping pane i's camera */
  endSplit(i = 0) {
    if (!this.split) return; if (i === 1) this.swapPanes(true);
    this.split = null; this.host.classList.remove('gc-split'); this.vpR = null; this.po = null; this.gPane = null; this.size(); this.W = this.FW; this.H = this.FH;
    const c = this.c2; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.ov.width, this.ov.height);
    this.dirty = true; this.hudDraw(); this.kick();
  }
  swapPanes(quiet) { if (!this.split) return; const a = this.camSave(); this.camLoad(this.split.cam); this.split.cam = a; this.split.active = 1 - this.split.active; if (!quiet) { this.dirty = true; this.hudDraw(); this.kick(); } }
  renderSplit(F, mode) {
    const gl = this.gl; gl.disable(gl.SCISSOR_TEST); gl.viewport(0, 0, this.cv.width, this.cv.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const c = this.c2; c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.ov.width, this.ov.height);
    this.vLastP = [];
    for (const i of [0, 1]) this.inPane(i, () => { const v = this.view(); this.vLastP[i] = v; if (i === 0) this.vLast = v; this.render(v, F, mode); this.overlay(v, F, mode); });
    gl.disable(gl.SCISSOR_TEST); this.vpR = null; this.po = null;
    this.paneHud(F);
  }
  // each pane's label, live readings, and what to do there
  paneDom() {
    const old = this.paneEls; if (old) old.forEach(e => e.remove()); this.paneEls = null; this.tagSig = null; if (!this.split) return;
    const R = this.paneRects(), els = [];
    for (const i of [0, 1]) {
      const d = document.createElement('div'); d.className = 'gcpane' + (this.split.active === i ? ' on' : '');
      d.innerHTML = '<div class="gcptag glass"><span class="gcpn mono"></span><span class="gcpv"></span><span class="gcps mono"></span></div><div class="gcpdone glass" hidden><span class="gcpdt"></span><button type="button" class="lchip raised gcpback" data-lit="1">Back to the ship</button></div><button type="button" class="gcpfull lens" data-lit="1"><span class="pr spec"></span><span class="gl"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></span></button>';
      const full = d.querySelector('.gcpfull'); full.setAttribute('aria-label', 'Make this the only view'); full.setAttribute('data-tip', 'Only this view'); full.onclick = () => this.endSplit(i);
      d.querySelector('.gcpback').onclick = () => this.endSplit(this.paneOf('ship'));
      Object.assign(d.style, { left: R[i].x + 'px', top: R[i].y + 'px', width: R[i].w + 'px', height: R[i].h + 'px' }); this.host.append(d); els.push(d);
    }
    // the divider: drag to give one side more room
    const dv = document.createElement('div'), hz = R[1].x > 0; dv.className = 'gcdiv ' + (hz ? 'v' : 'h'); dv.setAttribute('role', 'separator'); dv.setAttribute('aria-label', 'Resize the two views'); dv.tabIndex = 0;
    Object.assign(dv.style, hz ? { left: (R[1].x - 1) + 'px' } : { top: (R[1].y - 1) + 'px' });
    dv.onpointerdown = e => { e.preventDefault(); try { dv.setPointerCapture(e.pointerId); } catch (x) {} const r0 = this.host.getBoundingClientRect();
      const mv = ev => { const k = hz ? (ev.clientX - r0.left) / r0.width : (ev.clientY - r0.top) / r0.height; this.split.ratio = Math.max(.25, Math.min(.75, k)); this.paneDom(); this.dirty = true; this.kick(); };
      const up2 = () => { dv.removeEventListener('pointermove', mv); dv.removeEventListener('pointerup', up2); }; dv.addEventListener('pointermove', mv); dv.addEventListener('pointerup', up2); };
    dv.onkeydown = e => { const st = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -.05 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? .05 : 0; if (!st) return; e.preventDefault(); this.split.ratio = Math.max(.25, Math.min(.75, this.split.ratio + st)); this.paneDom(); this.dirty = true; this.kick(); };
    this.host.append(dv); els.push(dv); this.paneEls = els;
  }
  paneOf(target) { if (!this.split) return 0; return this.inPane(1, () => this.target) === target ? 1 : 0; }
  paneHud(F) {
    const els = this.paneEls; if (!els || !F) return; const L = this.api.launch(), T = L ? telemetry(L, F.t) : null; if (!T) return;
    const R = this.paneRects();
    if (this.paneSig !== R.map(r => r.w + ',' + r.h).join('|')) { this.paneSig = R.map(r => r.w + ',' + r.h).join('|'); this.paneDom(); return; }
    // keep each pane's label clear of the camera strip (stacked panes put the top label beside it)
    { const dl = this.host.querySelector('.gcdial'), sig = this.paneSig + '|' + (dl ? dl.offsetLeft + ',' + dl.offsetTop + ',' + dl.offsetWidth + ',' + dl.offsetHeight : '');
      if (this.tagSig !== sig) { this.tagSig = sig; const db = dl && dl.getBoundingClientRect();
        for (const e of [els[0], els[1]]) { const tag = e && e.querySelector('.gcptag'); if (!tag) continue; tag.style.left = ''; if (!db) continue;
          const tb = tag.getBoundingClientRect(); if (tb.left < db.right + 8 && tb.right > db.left && tb.top < db.bottom && tb.bottom > db.top) tag.style.left = Math.round(db.right + 12 - e.getBoundingClientRect().left) + 'px'; } } }
    for (const i of [0, 1]) {
      const d = els[i], tg = this.inPane(i, () => this.focus ? this.target : null), S = tg === 'booster' ? T.booster : tg === 'ship' || tg === 'pez' ? T.ship : null;
      const name = tg === 'booster' ? 'Super Heavy' : tg === 'ship' ? (T.stacked ? 'The stack' : 'Starship') : tg === 'pez' ? 'Payload door' : tg === 'tower' ? 'Tower' : 'Free look';
      const km2 = h => h < 1 ? Math.round(h * 1000) + ' m' : h < 100 ? h.toFixed(1) + ' km' : Math.round(h) + ' km';
      const val = S ? Math.round(S.speed).toLocaleString('en') + ' km/h · ' + km2(S.alt) : '', st = !S ? '' : tg === 'booster' && (T.cat && T.cat.caught || S.landed && F.catchAt != null) ? 'Caught' : S.landed ? 'Down' : S.n ? S.n + ' engines burning' : 'Coasting';
      const q = d.querySelectorAll('.gcpn, .gcpv, .gcps'), tx = [name, val, st]; q.forEach((e, k) => { if (e.textContent !== tx[k]) e.textContent = tx[k]; });
      d.classList.toggle('on', this.split.active === i);
      // the booster's part is over: say so, and offer the ship
      const done = tg === 'booster' && F.P.booster && F.t > F.P.booster.tLand + 8, dn = d.querySelector('.gcpdone');
      if (dn.hidden === done) { dn.hidden = !done; d.querySelector('.gcpdt').textContent = F.catchAt != null ? 'Super Heavy is caught. Its flight is over.' : 'Super Heavy is down. Its flight is over.'; }
    }
  }
  // when Super Heavy turns for home, offer to watch it and the ship side by side (once per flight)
  promptCheck(F) {
    const L = F && this.api.launch(), id = L && L.l ? L.l.id : null, asked = this.api.asked || (this.asked = this.asked || {}), want = !!(F && this.canSplit(F) && !this.split && !this.leaving && F.t < F.tSep + 50 && F.t > F.tSep - 1 && !asked[id]);
    if (want === !!this.promptEl) return;
    if (!want) { this.promptEl.remove(); this.promptEl = null; return; }
    const home = F.catchAt != null ? 'back to the tower' : 'down to the sea';
    const d = document.createElement('div'); d.className = 'gcprompt glass'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-label', 'Watch both');
    d.innerHTML = '<span class="mono gcpk">Stage separation</span><span class="gcpq">Super Heavy is heading ' + home + '. Watch it and the ship side by side?</span><span class="gcpb"><button type="button" class="lchip raised gcpy" data-lit="1">Split screen</button><button type="button" class="gcpno gcpnn">Not now</button></span>';
    const close = () => { asked[id] = true; if (this.promptEl) { this.promptEl.remove(); this.promptEl = null; } };
    d.querySelector('.gcpy').onclick = () => { close(); this.startSplit(); };
    d.querySelector('.gcpnn').onclick = close;
    this.promptEl = d; this.host.append(d);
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
    this.size(); this.tFrame = this.api.now(); this.ins = this.api.inset ? this.api.inset() : null; this.ox = !this.split && this.ins && this.ins.r && this.W ? this.ins.r / this.W : 0;
    // the textures the app has by now
    this.texSet('elev', this.api.elev, false); if (this.hiImg && !this.tex.elevHi) { this.texSet('elevHi', this.hiImg, false); this.hiAt = performance.now(); } this.texSet('day', this.api.day && this.api.day(), true); this.texSet('night', this.api.night && this.api.night(), true);
    const F = this.F = this.flight();
    let mv = this.stepCam(dt, F);
    if (this.split) mv = this.inPane(1, () => this.stepCam(dt, F)) || mv;
    // fades: in when opened, out when handed back
    if (this.leaving) { this.leaveT += dt; const a = 1 - ease(this.leaveT / .2); this.cv.style.opacity = this.ov.style.opacity = String(a); this.hud.style.opacity = String(a); if (a <= 0) { this.api.done && this.api.done(); return false; } mv = true; }
    else if (this.fadeIn < 1) { this.fadeIn = Math.min(1, this.fadeIn + dt / .18); const a = ease(this.fadeIn); this.cv.style.opacity = this.ov.style.opacity = String(a); this.hud.style.opacity = String(a); mv = true; }
    const tk = F ? F.t.toFixed(2) : '', mode = this.api.mode(), key = [this.W, this.H, this.camKey(), this.split ? this.inPane(1, () => this.camKey()) + '|' + this.split.ratio.toFixed(3) + this.split.active : '', tk, mode, (this.target === 'sat' && (this.focus || this.fl)) || (this.satA > 0) ? this.api.now() : Math.floor(this.api.now() / 1000), !!this.tex.day, !!this.tex.night, this.api.overKey ? this.api.overKey() : ''].join('|');
    if (key === this.fkey && !this.dirty && !this.ramping) return mv || !!this.g;
    this.fkey = key; this.dirty = false;
    this.promptCheck(F);
    if (this.split) { this.renderSplit(F, mode); this.api.over && this.api.over(() => [0, 0, false], this.W, this.H, this.dpr); this.api.onChange && this.api.onChange(); return true; }
    this.vpR = null; this.po = null;
    const v = this.view(); this.vLast = v; this.render(v, F, mode); this.overlay(v, F, mode); this.readout(v, F);
    if (this.api.over && !this.leaving) this.api.over(v.altE > 14 ? () => [0, 0, false] : this.pj(v), this.W, this.H, this.dpr);
    this.api.onChange && this.api.onChange();
    return true;
  }
  // how much space shows: none on the globe itself, all of it beside a craft or far out. SPACE darkens the stage; PAPER
  // keeps the page and inks the stars on it
  skyOpt(v, mode) {
    const d = Math.exp(this.ld.x), near = this.focus || this.fl && this.fl.ship ? 1 - ease((Math.log(d) - Math.log(.004)) / (Math.log(.25) - Math.log(.004))) : 0, far = this.far || d > 6 ? ease((this.ld.x - Math.log(6)) / (Math.log(60) - Math.log(6))) : 0, a = Math.max(near, far);
    // the page carries on into space: ink stars on the light page, lit ones on the dark. The Earth globe, a photograph, has real black space round it
    const paper = mode !== 'earth' && !(this.api.dark && this.api.dark()), k = paper ? 0 : mode === 'earth' ? a : near * (1 - far);
    if (Math.abs(k - (this.spaceK || 0)) > .001) { this.spaceK = k; this.host.classList.toggle('gc-space', k > .5); }
    return { k, a, paper, stars: mode === 'earth' ? a : near * (1 - far), wide: v.altE > 20, dot: v.altE > 120, ms: this.api.now(), H: this.H, dpr: this.dpr, t15: T15 };
  }
  uiLight(v) { return nrm(add(add(mul(v.xA, -.55), mul(v.yA, .62)), mul(v.zA, .56))); }
  render(v, F, mode) {
    const gl = this.gl, md = { ixora: 0, earth: 1, graphite: 2 }[mode] ?? 0, sun = v3(...sunLL(this.api.now())), Ls = this.uiLight(v);
    if (this.vpR) { const [x, y, w, h] = this.vpR; gl.enable(gl.SCISSOR_TEST); gl.scissor(x, y, w, h); gl.viewport(x, y, w, h); } else { gl.disable(gl.SCISSOR_TEST); gl.viewport(0, 0, this.cv.width, this.cv.height); }
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!this.tex.elev) return;
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // the space behind it all
    if (!this.sky && !this.skyOff) { try { this.sky = new Sky(gl, (a, b) => this.prog(a, b)); this.sky.onLoad = () => { this.dirty = true; this.kick(); (window.requestIdleCallback || setTimeout)(() => field()); };   // the chart's lines are worked out once, while nothing else is happening
      } catch (e) { console.warn(e); this.skyOff = true; } }
    const so = this.skyOpt(v, mode); if (this.sky) this.sky.draw(v, so, false);
    if (so.dot) { gl.bindVertexArray(null); gl.disable(gl.BLEND); return; }   // Earth is a dot out here, drawn with the planets
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    // halo
    gl.disable(gl.DEPTH_TEST); gl.useProgram(this.pH.p); gl.bindVertexArray(null); const h = this.pH.u;
    gl.uniform3fv(h.uXA, v.xA); gl.uniform3fv(h.uYA, v.yA); gl.uniform3fv(h.uZA, v.zA); gl.uniform4fv(h.uFv, [T15 * this.W / this.H, T15, this.oy, this.ox || 0]); gl.uniform3fv(h.uEye, v.eye); gl.uniform3fv(h.uSun, sun); gl.uniform3fv(h.uL, Ls); gl.uniform1i(h.uMode, md); if (!(this.dbg && this.dbg.noHalo)) gl.drawArrays(gl.TRIANGLES, 0, 3);
    // planet
    gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.frontFace(gl.CCW);
    const E = this.pE, u = E.u; gl.useProgram(E.p); gl.bindVertexArray(this.vaoE);
    const T = (unit, k, name) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, this.tex[k] || this.tex.elev); gl.uniform1i(u[name], unit); };
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex.elevHi || this.tex.elev); gl.uniform1i(u.uElev, 0); T(1, 'day', 'uDay'); T(2, 'night', 'uNight');
    // streamed imagery (Earth only): sharper levels fade in over coarser ones as they arrive
    const nowP = performance.now(); this.ramping = false;
    if (md === 1 && !this.img && !this.imgOff) { try { this.img = new Imagery(gl, (navigator.deviceMemory || 8) < 4 || Math.min(this.W, this.H) < 500 ? 5 : 8); this.img.onLoad = () => { this.dirty = true; this.kick(); }; } catch (e) { this.imgOff = true; } }
    if (this.img) { const pxDeg = Math.exp(this.ld.x) * 2 * T15 / this.H / D2R; if (!this.split || this.inP === this.split.active + 1) this.ramping = this.img.update(this.lon.x, this.lat.x, pxDeg, md === 1 && this.tex.day); this.img.bind(gl, u, 5, 6); } else {
      // no imagery: the array sampler still needs an array texture on its own unit, or the draw is refused
      if (!this.tex.dummyA) { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D_ARRAY, t); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); this.tex.dummyA = t; }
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
    { const pd = F && F.pad ? F.pad.Y : null; gl.uniform4f(u.uPad, pd ? pd[0] : 0, pd ? pd[1] : 1, pd ? pd[2] : 0, pd ? 1 : 0); }
    gl.uniform4f(u.uPatch, 0, 0, 0, 0);
    if (!(this.dbg && this.dbg.noPlanet)) gl.drawElements(gl.TRIANGLES, this.nE, gl.UNSIGNED_INT, 0);
    // near the ground, the fine grid over the coarse one, centred under the camera (same winding, drawn on top)
    { const aK = v.altE * RE_KM; if (aK < 900 && !(this.dbg && this.dbg.noPlanet)) {
        const S = Math.min(8, Math.max(2, aK * .02)) * D2R, la = this.lat.x * D2R, sl = Math.min(Math.PI / 2 - .02, Math.abs(la) + S), Sx = Math.min(Math.PI, S / Math.cos(sl));
        const la0 = Math.max(-Math.PI / 2, la - S), la1 = Math.min(Math.PI / 2, la + S);
        gl.uniform4f(u.uPatch, this.lon.x * D2R - Sx, la0, 2 * Sx, la1 - la0); gl.depthFunc(gl.LEQUAL); gl.bindVertexArray(this.vaoP); gl.drawElements(gl.TRIANGLES, this.nP, gl.UNSIGNED_INT, 0); gl.depthFunc(gl.LESS); gl.bindVertexArray(this.vaoE); } }
    gl.disable(gl.CULL_FACE);
    // every catalogued craft, as on the flat globe, hidden behind the planet
    if (v.altE < 25) { const sw = !(this.dbg && this.dbg.noSwarm) && this.api.swarm && this.api.swarm(); if (sw) { if (!this.sw || this.swCat !== sw.cat) { this.sw = makeSwarm(gl, sw.cat) || null; this.swCat = sw.cat; }
      if (this.sw) { gl.disable(gl.DEPTH_TEST); this.sw.draw({ M: [1, 0, 0, 0, 1, 0, 0, 0, 1], C: [0, 0], VP: this.vpR ? [this.vpR[2], this.vpR[3]] : [this.cv.width, this.cv.height], R: 1, dpr: this.dpr, PV: v.VP, eye: v.eye, ...sw.o }); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.DEPTH_TEST); gl.useProgram(E.p); } } }
    // the vehicles, each in its own depth range so they stay sharp up close; they fade in as the pearl fades out
    if (F) {
      const inSp = (this.spaceK || 0) > .5 && md === 0, env = this.env(inSp ? 2 : md, F.ship.p, sun), Lm = md === 1 || inSp ? sun : Ls;   // in dark space the steel is lit by the real Sun, whatever the globe is made of
      const draw = (mesh, S, a, extra, PSg) => {
        if (a < .01 || this.occl(v, S.p)) return;
        const dS = Math.hypot(...sub(S.p, v.eye)), PS = PSg || m4(persp(30 * D2R, this.W / this.H, Math.max(1e-11, dS * .01), dS * 60, this.oy, this.ox), v.V);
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
        const dS = Math.hypot(...sub(S.p, v.eye)), PS = PSg || m4(persp(30 * D2R, this.W / this.H, Math.max(1e-11, dS * .01), dS * 60, this.oy, this.ox), v.V), d = mul(sub(v.eye, S.p), 1 / M);
        const h = Math.max(0, (Math.hypot(...S.p) - 1) * RE_KM);
        this.plumes.draw(cfg, { thr: S.thr.map(x => x * a), air: Math.exp(-h / 7), t: this.api.now() / 1000, gain: md === 1 ? 1 : .85, over: md === 0 }, { VP: PS, O: sub(S.p, v.eye), X: S.X, Y: S.Y, Z: S.Z, S: M, cam: [dot(d, S.X), dot(d, S.Y), dot(d, S.Z)] });
        gl.useProgram(this.pM.p);
      };
      // things near each other share one depth range, so a booster sits properly in the tower's arms
      const dist = p => Math.hypot(...sub(p, v.eye)), near = (a, b) => Math.hypot(...sub(a, b)) * RE_KM < 5;
      const padOn = F.pad && dist(F.pad.p) * RE_KM < 40 && !this.occl(v, add(F.pad.p, mul(F.pad.Y, 60 * M)));
      if ((padOn || this.fadeS > .01 || this.fadeB > .01) && !this.sb && !this.sbOff) { this.sb = new Starbase(gl); this.sb.load().then(() => { this.dirty = true; this.kick(); }, e => { console.warn(e); this.sbOff = true; this.sb = null; }); }
      const groupPS = pts => { let dn = 1e9, df = 0; for (const p of pts) { const d = dist(p); dn = Math.min(dn, d); df = Math.max(df, d); } const pad2 = 260 * M; return m4(persp(30 * D2R, this.W / this.H, Math.max(1e-11, Math.max(dn - pad2, dn * .02, .5 * M)), (df + pad2) * 1.6, this.oy, this.ox), v.V); };
      const bNear = F.boost && padOn && near(F.boost.p, F.pad.p), sNear = F.boost && near(F.ship.p, F.boost.p);
      const g = [padOn && F.pad.p, bNear && F.boost.p, bNear && sNear && F.ship.p].filter(Boolean);
      const PSg = g.length ? groupPS(g) : null; if (PSg) gl.clear(gl.DEPTH_BUFFER_BIT);
      if (padOn && this.sb && this.sb.ready) {
        const env2 = this.env(md, F.pad.p, sun), aP = 1 - Math.min(1, Math.max(0, (dist(F.pad.p) * RE_KM - 6) / 10));
        this.sb.draw({ VP: PSg, O: sub(F.pad.p, v.eye), X: F.pad.X, Y: F.pad.Y, Z: F.pad.Z, S: M }, { Ls: md === 1 ? sun : Ls, Up: F.pad.Y, env: env2, a: aP, mode: md }, F.arms);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.DEPTH_TEST);
      }
      // a hull from the model, then its engines (drawn here), in the same depth range
      const hull = (k, S, a, PSg) => {
        if (a < .01 || !this.sb || !this.sb.ready || this.occl(v, S.p)) return;
        const dS = dist(S.p), PS = PSg || m4(persp(30 * D2R, this.W / this.H, Math.max(1e-11, dS * .01), dS * 60, this.oy, this.ox), v.V);
        if (!PSg) gl.clear(gl.DEPTH_BUFFER_BIT);
        this.sb.drawPart(k, { VP: PS, O: sub(S.p, v.eye), X: S.X, Y: S.Y, Z: S.Z, S: M }, { Ls: Lm, Up: nrm(S.p), env, a, mode: inSp ? 2 : md });
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.DEPTH_TEST);
        return PS;
      };
      if (F.boost) { const PS = hull('booster', F.boost, this.fadeB, bNear ? PSg : null); draw(this.mBo, F.boost, this.fadeB, { boost: 1, len: 70 }, PS || (bNear ? PSg : null)); plume(ENGINES.superHeavy, F.boost, this.fadeB, bNear ? PSg : null); }
      const sIn = bNear && sNear; { const PS = hull('ship', F.ship, this.fadeS, sIn ? PSg : null); draw(this.mSh, F.ship, this.fadeS, { len: 30 }, PS || (sIn ? PSg : null)); }
      if (F.pez && this.fadeS > .02 && !this.occl(v, F.ship.p)) { const dS = dist(F.ship.p), PSs = sIn ? PSg : m4(persp(30 * D2R, this.W / this.H, Math.max(1e-11, dS * .01), dS * 60, this.oy, this.ox), v.V); this.drawPez(F, v, PSs, { L: md === 1 ? sun : Ls, env, md }); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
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
      if (a > .01) { gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clear(gl.DEPTH_BUFFER_BIT); const PS = m4(persp(30 * D2R, this.W / this.H, Math.max(1e-11, dS * .01), dS * 60, this.oy, this.ox), v.V);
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
    const PT = m4(persp(30 * D2R, this.W / this.H, Math.max(1e-11, dn * .2), df * 2 + 1e-6, this.oy, this.ox), v.V);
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
    const c = this.c2, dpr = this.dpr, o = this.po || [0, 0]; c.save(); c.setTransform(dpr, 0, 0, dpr, o[0] * dpr, o[1] * dpr);
    if (this.split) { c.beginPath(); c.rect(0, 0, this.W, this.H); c.clip(); } else c.clearRect(0, 0, this.W, this.H);
    try { this.overlayIn(v, F, mode); } finally { c.restore(); }
  }
  overlayIn(v, F, mode) {
    const c = this.c2, W = this.W, H = this.H, dark = mode !== 'ixora' || (this.spaceK || 0) > .5, pageDark = (this.spaceK || 0) > .5 || !!(this.api.dark && this.api.dark());
    this.skyMarks(v, c, W, H, pageDark);
    if (!F || v.altE > 30) return;
    if (F.catchAt != null && F.boost && F.t > F.catchAt - 40 && F.t < F.catchAt + 12 && !(this.api.panel && this.api.panel())) this.catchCard(c, F, W, H, dark);   // in a replay, the panel shows the catch
    const S = p => (this.occl(v, p) ? null : this.proj(v, p)), ink = dark ? 'rgba(236,232,223,' : 'rgba(29,32,33,', green = dark ? 'rgba(143,247,191,' : 'rgba(21,122,71,';
    // samples: even through the flight, and close together where the view is likely looking (the climb, the moment
    // shown, the entry and landing), so a flight of a day in orbit still draws its climb and return smoothly
    const times = (t0, t1, now, P) => { const n = 220, out = []; const add = (a, b, k) => { a = Math.max(t0, a); b = Math.min(t1, b); if (b > a) for (let i = 0; i <= k; i++) out.push(a + (b - a) * i / k); };
      add(t0, t1, n); if (t1 - t0 > 3000) { add(t0, P && P.tS ? P.tS + 60 : t0 + 600, 90); add(now - 300, now + 300, 90); if (P && P.tEnt != null) add(P.tEnt, t1, 120); }
      return out.sort((a, b) => a - b); };
    const path = (at, t0, t1, now, col, P) => {
      const ts = times(t0, t1, now, P); let pen = false, last = null; c.lineCap = 'round'; c.lineJoin = 'round';
      for (const part of [[t0, Math.min(now, t1), true], [Math.max(t0, now), t1, false]]) {
        if (part[1] <= part[0]) continue; c.beginPath(); pen = false;
        const tp = [part[0], ...ts.filter(t => t > part[0] && t < part[1]), part[1]];
        for (const t of tp) { const q = S(yup(at(t).p)); if (q && q[2] > 0) { if (pen) c.lineTo(q[0], q[1]); else c.moveTo(q[0], q[1]); pen = true; last = q; } else pen = false; }
        c.setLineDash(part[2] ? [] : [2, 5]); c.strokeStyle = (part[2] ? col : ink) + (part[2] ? '.85)' : '.45)'); c.lineWidth = part[2] ? 2 : 1.4; c.stroke();
      }
      c.setLineDash([]); return last;
    };
    path(F.P.at, 0, F.P.tEnd, F.t, green, F.P);
    if (F.P.booster) path(F.P.booster.at, F.P.booster.tSep, F.P.booster.tLand, F.t, green);
    const pearl = (p, a) => { if (a < .02) return; const q = S(p); if (!q) return; c.globalAlpha = a; c.beginPath(); c.arc(q[0], q[1], 6, 0, Math.PI * 2); c.fillStyle = dark ? '#ece8df' : '#ffffff'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = green + '1)'; c.stroke(); c.globalAlpha = 1; };
    pearl(F.ship.p, 1 - this.fadeS); if (F.boost && !F.stacked) pearl(F.boost.p, (1 - this.fadeB) * (F.boost.fade ?? 1));
  }
  // the sky's names beside a craft; further out, the engraved chart (chart.js): Earth and the Moon, then the planets
  skyMarks(v, c, W, H, dark) {
    const o = this.skyOpt(v, this.api.mode()), ms = this.api.now(); if (o.a < .3 || !this.sky) return;
    const ink = dark ? 'rgba(236,232,223,' : 'rgba(29,32,33,', B = bodiesAt(ms), a = ease((o.a - .3) / .6), put = [], at = p => this.proj(v, p);
    c.font = '500 ' + (o.wide ? 11 : 10) + 'px "Red Hat Mono", monospace'; c.textBaseline = 'middle'; c.setLineDash([]);
    const name = (t, x, y, r, al, under) => { const w = c.measureText(t).width, tx = under ? x - w / 2 : x + r + 9, ty = under ? y + r + 17 : y, b = [tx - 3, ty - 7, tx + w + 3, ty + 7]; if (tx < 4 || tx + w > W - 4 || ty < 34 || ty > H - 8 || put.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1])) return; put.push(b); c.fillStyle = ink + al.toFixed(3) + ')'; c.fillText(t, tx, ty); };
    if (!o.wide) {
      for (const k of ['sun', 'moon', ...PLANETS]) { const s = this.sky.seen(k, v, H, T15, false, ms), q = at(B[k]); if (q && q[0] > 0 && q[0] < W && q[1] > 0 && q[1] < H && !this.occl(v, add(v.eye, mul(s.dir, 200)))) name(NAMES[k].toUpperCase() + (k === 'moon' ? ' · ' + (Math.round(s.d * RE_KM / 1000) * 1000).toLocaleString('en') + ' KM' : ''), q[0], q[1], s.px, (k === 'sun' ? .92 : .66) * a); }
      c.textBaseline = 'alphabetic'; return;
    }
    const lx = this.ld.x, sys = ease((lx - Math.log(3000)) / Math.log(10)), em = 1 - ease((lx - Math.log(900)) / Math.log(4)), min = Math.floor(ms / 6e4), z = Math.min(W, H) * .5;
    if (em > .02) {
      // the plane the Moon goes round in, with the Moon on its x axis: the frame that turns with it
      const M0 = B.moon, R = Math.hypot(...M0), X = mul(M0, 1 / R), n = this.moonUp(ms), Y = cross(n, X), Q = (x, y) => at(add(mul(X, (x - EARTH_X) * R), mul(Y, y * R))), al = em * a;
      const e = Q(EARTH_X, 0), m = Q(MOON_X, 0); if (e && m) {
        const sp = [dot(B.sun, v.xA), -dot(B.sun, v.yA)], sl = Math.hypot(...sp) || 1, light = { x: e[0] + sp[0] / sl * z * 1.05, y: e[1] + sp[1] / sl * z * 1.05 };
        const g = c.createRadialGradient(light.x, light.y, 0, light.x, light.y, z * 2.1); g.addColorStop(0, dark ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.62)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.globalAlpha = al; c.fillStyle = g; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
        const lines = []; for (const l of field()) { const q = []; for (let i = 0; i < l.p.length; i += 2) { const x = l.p[i], y = l.p[i + 1], s = Q(x, y); if (!s) { q.push(0, 0, 0); continue; } q.push(s[0], s[1], s[0] < -40 || s[0] > W + 40 || s[1] < -40 || s[1] > H + 40 ? 0 : 1 - ease((Math.hypot(x, y) - 1.4) / .5)); } lines.push({ hue: l.hue, crit: l.crit, q }); }
        engrave(c, lines, light, z, dark, al);
        const grow = ease((lx - Math.log(30)) / Math.log(5)), big = Math.min(1, z / 330), re = Math.max(this.sky.px(B.earth, 1, v, H, T15), 18 * big * grow), rm = Math.max(this.sky.px(B.moon, .2727, v, H, T15), 7.5 * big * grow);
        body(c, m[0], m[1], rm, light, dark, al); body(c, e[0], e[1], re, light, dark, al * grow);
        name('EARTH', e[0], e[1], re, .72 * al, true); name('MOON', m[0], m[1], rm, .72 * al, true);
        c.lineWidth = 1.2; for (const p of lagrange()) { const q = Q(p.x, p.y); if (!q) continue; c.strokeStyle = ink + (.6 * al).toFixed(3) + ')'; c.beginPath(); c.moveTo(q[0] - 5, q[1]); c.lineTo(q[0] + 5, q[1]); c.moveTo(q[0], q[1] - 5); c.lineTo(q[0], q[1] + 5); c.stroke(); name(p.name, q[0], q[1] - (p.name < 'L3' ? 14 : 0), 0, .7 * al); }
      }
    }
    if (sys > .02) {
      if (!this.loops || this.loops.min !== min) { this.loops = { min, P: {} }; for (const k of ['earth', ...PLANETS]) this.loops.P[k] = orbitOf(k, ms, 240).map(p => add(yup(toFixed(p, ms)), B.sun)); }
      const s = at(B.sun); if (s) {
        const light = { x: s[0], y: s[1] }, al = sys * a, g = c.createRadialGradient(s[0], s[1], 0, s[0], s[1], z * 1.7); g.addColorStop(0, dark ? 'rgba(255,240,214,.10)' : 'rgba(255,252,245,.8)'); g.addColorStop(1, 'rgba(255,252,245,0)'); c.globalAlpha = al; c.fillStyle = g; c.fillRect(0, 0, W, H); c.globalAlpha = 1;
        const rad = k => { let m = 0; const L = this.loops.P[k]; for (let i = 0; i < L.length; i += 30) { const q = at(L[i]); if (q) m = Math.max(m, Math.hypot(q[0] - s[0], q[1] - s[1])); } return m; }, big = clampK(z / 330, .75, 1), on = Object.keys(this.loops.P).map(k => [k, rad(k)]).filter(x => x[1] > 26 * big);
        engrave(c, on.map(([k, r], i) => ({ hue: i * 2, crit: k === 'earth', q: this.loops.P[k].flatMap(p => { const q = at(p); return q ? [q[0], q[1], ease((r - 26 * big) / 20)] : [0, 0, 0]; }) })), light, z * 1.1, dark, al);
        body(c, s[0], s[1], 15 * big, light, dark, al, true); name('SUN', s[0], s[1], 15 * big, .8 * al, true);
        for (const [k, r] of on) { const q = at(B[k]); if (!q) continue; const pr = CHART_R[k] * big, f = al * ease((r - 26 * big) / 20); body(c, q[0], q[1], pr, light, dark, f); name(NAMES[k].toUpperCase(), q[0], q[1], pr, (k === 'earth' ? .92 : .66) * f); }
      }
    }
    c.textBaseline = 'alphabetic';
  }
  /** the pole of the Moon's path round Earth, in the globe's frame */
  moonUp(ms) { const s = Math.floor(ms / 6e4); if (!this.mUp || this.mUp[0] !== s) { const p = yup(toFixed(moonAt(ms), ms)), q = yup(toFixed(moonAt(ms + 36e5), ms)); this.mUp = [s, nrm(cross(p, q))]; } return this.mUp[1]; }
  // the catch, drawn as a card: the tower from above, the arms swinging shut, the booster closing on the mount's axis
  catchCard(c, F, W, H, dark) {
    const w = Math.min(232, W - 28), h = 196, x0 = W - w - 14, y0 = H - h - 14, ink = dark ? 'rgba(236,232,223,' : 'rgba(29,32,33,', green = dark ? '#8ff7bf' : '#157a47';
    const pad = F.pad, B = F.boost, rel = sub(B.p, pad.p), hM = dot(rel, pad.Y) / M, off = [dot(rel, pad.X) / M, dot(rel, pad.Z) / M], dH = Math.hypot(...off);
    const armY = 101, over = hM - CATCH, open = F.arms.open, caught = F.t >= F.catchAt;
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
    if (this.far) { const B = bodiesAt(this.api.now()), d = Math.exp(this.ld.x), day = new Date(this.api.now()).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).toUpperCase(); s = d < 3000 ? 'EARTH AND THE MOON · ' + Math.round(Math.hypot(...B.moon) * RE_KM).toLocaleString('en') + ' km APART' : 'SOLAR SYSTEM · ' + day + (this.W > 520 ? ' · ' + (d / AU).toFixed(d / AU < 10 ? 1 : 0) + ' AU AWAY' : ''); }
    if (s !== this.readS) { this.readS = s; this.readEl.textContent = s; }
  }
}
