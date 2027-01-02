import { starlinkGeo, genOf, GENS, SAT_VS, SAT_FS } from './starlink';
import { Starbase } from './starbase';
import { Vehicles } from './vehicle.js';
import { SHIP } from '../launch/starship.js';
import { Plumes, Trails, Puffs, ENGINES } from './plume';
import { Lines, route, GROUND } from './lines.js';
import { NearStage } from './near/stage.js';
import { around } from './ground.js';
import { strips, bitmap } from './upload.js';
import { partsAt } from './near/parts.js';
import { padCloud, catchCloud, breath } from './near/smoke.js';
import { Imagery, IMAGERY_GLSL, EOX } from './imagery';
import { makeSwarm } from '../sky/swarm';
import { flightAt, add, sub, mul, dot, cross, nrm, v3, toLL, yup, frame, ease, CATCH, lookLimit, hang } from './flight';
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
// a picture enlarged many times, without the squares of its pixels showing (cubic B-spline in four reads)
vec3 soft(sampler2D T, vec2 u){ vec2 z = vec2(textureSize(T, 0)), p = u*z - .5, f = fract(p), i = p - f, f2 = f*f, f3 = f2*f, w0 = (1. - f)*(1. - f)*(1. - f)/6., w1 = (4. - 6.*f2 + 3.*f3)/6., w3 = f3/6., w2 = 1. - w0 - w1 - w3, a = w0 + w1, b = w2 + w3, A = (i - .5 + w1/a)/z, B = (i + 1.5 + w3/b)/z;
  return (textureLod(T, A, 0.).rgb*a.x + textureLod(T, vec2(B.x, A.y), 0.).rgb*b.x)*a.y + (textureLod(T, vec2(A.x, B.y), 0.).rgb*a.x + textureLod(T, B, 0.).rgb*b.x)*b.y; }
float H(vec2 u){ float a = texture(uElev,u).r; if (uHiK < 1.) a = mix(texture(uElevLo,u).r, a, uHiK); return a*uHs; }
float Mk(vec2 u){ float a = texture(uElev,u).g; if (uHiK < 1.) a = mix(texture(uElevLo,u).g, a, uHiK); return a; }
vec3 irid(float t){ return .55+.45*cos(6.2831853*(vec3(0.,.33,.67)+t)); }
void main(){
  vec3 N = normalize(vN);
  float lat = asin(clamp(N.y,-1.,1.)), lon = atan(-N.z,N.x), cl = max(cos(lat),.06);
  vec3 E = vec3(-sin(lon),0.,-cos(lon)), Nn = vec3(-sin(lat)*cos(lon), cos(lat), sin(lat)*sin(lon));
  vec2 du = vec2(uET.x,0.), dv = vec2(0.,uET.y);
  // the relief's own shading. A step of the height map is 5 km: near the ground of the Earth globe it is only noise, hundreds of pixels wide, and the pictures from space have the real shading in them
  float km = (length(uEye) - 1.)*6371., rk = uMode == 1 && uHasDay > .5 ? smoothstep(60., 260., km) : 1., sx = 0., sy = 0.;
  if (rk > 0.) { sx = rk*(H(vUV+du)-H(vUV-du))*uNs/(2.*cl*6.2831853*uET.x); sy = rk*(H(vUV-dv)-H(vUV+dv))*uNs/(2.*3.1415927*uET.y); }
  vec3 n = normalize(N - sx*E - sy*Nn), V = normalize(uEye - vP);
  float sd = dot(N,uSun), day = smoothstep(-.1,.1,sd), mask = Mk(vUV), h = H(vUV);
  vec3 lt = km < 400. ? soft(uNight, vUV) : texture(uNight, vUV).rgb; float lum = dot(lt, vec3(.3,.5,.2));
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
    const gl = this.gl = cv.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: true, powerPreference: 'high-performance' });
    if (!gl) { this.dispose(); throw new Error('webgl2'); }
    this.initGL();
    const on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); (this.offs = this.offs || []).push(() => el.removeEventListener(ev, fn, o)); };
    on(ov, 'pointerdown', e => this.route(e, 'down')); on(ov, 'pointermove', e => this.route(e, 'move')); on(ov, 'pointerup', e => this.route(e, 'up')); on(ov, 'pointercancel', e => this.route(e, 'up'));
    on(ov, 'wheel', e => this.route(e, 'wheel'), { passive: false }); on(ov, 'contextmenu', e => e.preventDefault()); on(ov, 'dblclick', e => this.route(e, 'dbl'));
    on(window, 'keydown', e => this.key(e), true);
    // a phone can take the graphics memory away at any time (too much in use, the app in the background). Nothing can be drawn after that: say so, and let the page open the view again
    on(cv, 'webglcontextlost', e => { e.preventDefault(); if (!this.alive) return; this.alive = false; cancelAnimationFrame(this.raf); clearTimeout(this.to); this.api.lost && this.api.lost({ target: this.target, focus: !!this.focus, split: !!this.split }); });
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
    this.pE = this.prog(PLANET_VS, PLANET_FS); this.pH = this.prog(HALO_VS, HALO_FS); this.pS = this.prog(SAT_VS, SAT_FS); this.satMesh = {};
    // the planet: one displaced grid
    const NX = this.gx = 480, NY = this.gy = 240, ll = new Float32Array((NX + 1) * (NY + 1) * 2); let k = 0;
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
    try { this.veh = new Vehicles(gl); } catch (e) { console.warn(e); this.veh = null; }

    // textures: elevation (needed), then day and night when the app has them
    // a phone shares its memory between everything on the screen: smaller pictures there. lite: the second try after the device took the memory away
    this.small = !!this.api.lite || (navigator.deviceMemory || 8) < 4 || Math.min(innerWidth, innerHeight) < 500 || (navigator.maxTouchPoints > 1 && /Mac|iPad/.test(navigator.platform));   /* an iPad says it is a Mac and not how much memory it has */ this.tex = {}; this.coming = {}; this.texSet('elev', this.api.elev, false);
    // the 8K relief (about 5 km a pixel, from the IXORA globe board; half that on phones) streams in: height and land, two channels
    if (!this.api.lite) bitmap('tex/elevation-' + (this.small || gl.getParameter(gl.MAX_TEXTURE_SIZE) < 8192 ? '4k' : '8k') + '.jpg').then(async b => { const w = b.width, h = b.height, t = await strips(gl, b, { ifmt: gl.RG8, fmt: gl.RG, wrap: gl.REPEAT, alive: () => this.alive }); b.close(); if (!t) return; this.tex.elevHi = t; this.eW = w; this.eH = h; this.hiAt = performance.now(); this.dirty = true; this.kick(); }).catch(e => console.warn(e));
  }
  texSet(k, img, mip) {
    if (!img || this.tex[k] || this.coming[k] || !img.complete || !img.naturalWidth) return; const gl = this.gl;
    if (mip) {   // day and night: large, so in strips; half size on a phone
      this.coming[k] = 1; const f = this.small && img.naturalWidth > 2048 ? 2 : 1;
      strips(gl, img, { ifmt: gl.RGBA8, fmt: gl.RGBA, mip: 8, wrap: gl.REPEAT, tw: img.naturalWidth / f, th: img.naturalHeight / f, alive: () => this.alive }).then(t => { if (t) { this.tex[k] = t; this.dirty = true; this.kick(); } }, e => console.warn(e)); return;
    }
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t);   // a spare unit: never the planet's
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, gl.RG, gl.UNSIGNED_BYTE, img); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    this.tex[k] = t; this.eW = img.naturalWidth; this.eH = img.naturalHeight; this.dirty = true;
  }
  // the imagery's credit, shown while its tiles are on screen (CC BY 4.0 asks for it)
  credit(on) {
    if (!!on === !!this.crOn) return; this.crOn = !!on;
    if (!this.crEl) { const a = document.createElement('a'); a.className = 'gccredit mono'; a.href = EOX.link; a.target = '_blank'; a.rel = 'noopener'; a.textContent = EOX.credit; this.host.appendChild(a); this.crEl = a; }
    this.crEl.style.display = on ? '' : 'none';
  }
  // ---------------- camera ----------------
  size() {
    const r = this.host.getBoundingClientRect(), W = Math.max(1, r.width), H = Math.max(1, r.height), dpr = Math.min(this.api.lite ? 1.5 : 2, window.devicePixelRatio || 1);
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
  occl(v, p) { const d = sub(p, v.eye), L = Math.hypot(...d), u = mul(d, 1 / L), b = dot(v.eye, u), c = dot(v.eye, v.eye) - GROUND, disc = b * b - c; if (disc < 0) return false; const t = -b - Math.sqrt(disc); return t > 0 && t < L - 1e-6; }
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
    this.size(); this.ins = this.api.inset ? this.api.inset() : null; this.oy = this.oy0 = -(1 - 2 * (from.cy / this.H)); this.rise = 0; // the flat globe sits a little below centre
    snap(this.lon, from.lon); snap(this.lat, from.lat); snap(this.ld, CloseView.ldFor(from.R, this.H)); snap(this.tilt, 0); snap(this.head, 0); this.alt = 0; this.focus = null;
    this.from = from; this.alive = true; this.leaving = false; this.fadeIn = 0; this.first = 2; this.cv.style.opacity = this.ov.style.opacity = '0'; this.hud.style.opacity = '0';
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
    if (this.crEl) this.crEl.remove(); if (this.promptEl) this.promptEl.remove(); if (this.paneEls) this.paneEls.forEach(e => e.remove()); if (this.img) { try { this.img.dispose(); } catch (e) {} this.img = null; } if (this.sb) { try { this.sb.dispose(); } catch (e) {} this.sb = null; } if (this.veh) { try { this.veh.dispose(); } catch (e) {} this.veh = null; } if (this.near) { try { this.near.dispose(); } catch (e) {} this.near = null; }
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
  tgtPos() { if (this.target === 'sat') { const S = this.satFr(); return S ? S.p : null; } const f = this.F || this.flight(); if (!f) return null; if (this.target === 'tower') return f.pad ? add(f.pad.p, mul(f.pad.Y, 70 * M)) : null; if (this.target === 'pez') { const S = f.ship; return add(S.p, add(mul(S.Y, 35 * M), mul(S.Z, 6 * M))); } const B = this.target === 'booster' && f.boost, T = B ? f.boost : f.ship; return add(T.p, mul(T.Y, (B ? 36 : f.stacked ? -10 : 26) * M)); }   // the middle of the vehicle, so it sits whole in the frame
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
    const hd = Math.atan2(dot(T.Y, F.E), dot(T.Y, F.N)) / D2R, dist = (f.stacked && this.target !== 'booster' ? .42 : this.target === 'booster' ? .30 : .20) / Math.max(.45, 1 - (!this.split && this.ins && this.ins.b && this.H ? this.ins.b / this.H : 0));   // far enough to see the fire under it, in whatever room there is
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
    else if (g.tiltMode || this.focus) { snap(this.tilt, Math.max(0, Math.min(this.maxTilt(), this.tilt.x - dy * .3))); snap(this.head, this.head.x + dx * .35); }   // what stands in front goes the way the hand goes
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
    const f = this.F || this.flight(), h = this.hud; const held = h.contains(document.activeElement) && document.activeElement.dataset.k; h.textContent = ''; this.dialEl = null;
    const sp2 = this.split, dial = document.createElement('div'); dial.className = 'gcdial glass'; dial.setAttribute('role', 'group'); dial.setAttribute('aria-label', 'Camera');
    const key = (id, label, on, fn) => {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.k = id; b.className = 'gck' + (on ? ' on' : ''); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.setAttribute('aria-label', label); b.setAttribute('data-tip', label);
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
    if (dial.childElementCount) { h.append(dial); this.dialEl = dial; if (held) [...dial.querySelectorAll('button')].find(b => b.dataset.k === held)?.focus({ preventScroll: true }); }
    const r = document.createElement('span'); r.className = 'gcread mono'; this.readEl = r; this.readS = ''; h.append(r);
    if (!this.sizing || !this.split) this.paneDom();   // not under a hand that is moving the divider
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
    this.split = null; this.sizing = false; this.host.classList.remove('gc-split'); this.vpR = null; this.po = null; this.gPane = null; this.size(); this.W = this.FW; this.H = this.FH;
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
    const dv = document.createElement('div'), hz = R[1].x > 0; dv.className = 'gcdiv ' + (hz ? 'v' : 'h'); dv.setAttribute('role', 'separator'); dv.setAttribute('aria-label', 'Resize the two views'); for (const [n, x] of [['orientation', hz ? 'vertical' : 'horizontal'], ['valuemin', 25], ['valuemax', 75], ['valuenow', Math.round(this.split.ratio * 100)]]) dv.setAttribute('aria-' + n, x); dv.tabIndex = 0;
    Object.assign(dv.style, hz ? { left: (R[1].x - 1) + 'px' } : { top: (R[1].y - 1) + 'px' });
    // moved in place: built anew, the divider would lose the hand that holds it
    const size = k => { this.split.ratio = Math.max(.25, Math.min(.75, k)); dv.setAttribute('aria-valuenow', Math.round(this.split.ratio * 100)); const Q = this.paneRects(); this.paneSig = Q.map(r => r.w + ',' + r.h).join('|'); els.slice(0, 2).forEach((d, i) => Object.assign(d.style, { left: Q[i].x + 'px', top: Q[i].y + 'px', width: Q[i].w + 'px', height: Q[i].h + 'px' })); dv.style[hz ? 'left' : 'top'] = (hz ? Q[1].x : Q[1].y) - 1 + 'px'; this.dirty = true; this.kick(); };
    this.sizing = false; dv.onpointerdown = e => { e.preventDefault(); this.sizing = true; try { dv.setPointerCapture(e.pointerId); } catch (x) {} const r0 = this.host.getBoundingClientRect();
      const mv = ev => { const Q = this.paneRects()[1], k = hz ? (ev.clientX - r0.left) / (Q.x + Q.w) : (ev.clientY - r0.top) / (Q.y + Q.h);   /* of the room beside the panel, not of the window */ size(k); };
      const up2 = () => { this.sizing = false; for (const [n, f] of [['pointermove', mv], ['pointerup', up2], ['pointercancel', up2], ['lostpointercapture', up2]]) dv.removeEventListener(n, f); }; for (const [n, f] of [['pointermove', mv], ['pointerup', up2], ['pointercancel', up2], ['lostpointercapture', up2]]) dv.addEventListener(n, f); };
    dv.onkeydown = e => { const st = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -.05 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? .05 : 0; if (!st) return; e.preventDefault(); size(this.split.ratio + st); };
    this.host.append(dv); els.push(dv); this.paneEls = els;
  }
  paneOf(target) { if (!this.split) return 0; return this.inPane(1, () => this.target) === target ? 1 : 0; }
  paneHud(F) {
    const els = this.paneEls; if (!els || !F) return; const L = this.api.launch(), T = L ? telemetry(L, F.t) : null; if (!T) return;
    const R = this.paneRects();
    if (!this.sizing && this.paneSig !== R.map(r => r.w + ',' + r.h).join('|')) { this.paneSig = R.map(r => r.w + ',' + r.h).join('|'); this.paneDom(); return; }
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
      const dt = Math.max(0, Math.min(.1, (now - (this.last || now)) / 1000)); this.last = Math.max(this.last || 0, now);   // after heavy loading the browser's frame time can lie before the start: never step back
      const busy = this.frame(dt, now);
      if (busy) this.raf = requestAnimationFrame(f); else this.to = setTimeout(() => { this.last = performance.now(); this.raf = requestAnimationFrame(f); }, 250);
    };
    this.last = performance.now(); this.raf = requestAnimationFrame(f);
  }
  frame(dt, now) {
    this.size(); this.tFrame = this.api.now(); this.ins = this.api.inset ? this.api.inset() : null; this.ox = !this.split && this.ins && this.ins.r && this.W ? this.ins.r / this.W : 0;
    // the textures the app has by now
    this.texSet('elev', this.api.elev, false); if (this.api.mode() === 'earth') this.texSet('day', this.api.day && this.api.day(), true); this.texSet('night', this.api.night && this.api.night(), true);
    const F = this.F = this.flight();
    // the first pictures prepare everything unseen; the globe below stays until the same view is ready above it, and only then does the camera leave
    if (this.first && this.tex.elev) this.first--; const wait = this.first > 0 || this.fadeIn < 1 && !this.leaving;
    let mv = this.stepCam(wait ? 0 : dt, F);
    // beside a craft its middle belongs in the room the panel leaves free (on a phone the panel covers the lower half); back on the globe the view hands over where it began
    if (!this.split) { const want = (this.focus || this.fl && this.fl.ship) && !this.far && !this.leaving ? 1 : 0, was = this.rise || 0; this.rise = Math.abs(want - was) < .002 || !this.api.motion() ? want : was + (want - was) * (1 - Math.exp(-dt * 9)); if (this.rise !== was) { mv = true; this.dirty = true; } this.oy = (this.oy0 || 0) * (1 - this.rise) - (this.ins && this.ins.b && this.H ? Math.min(.75, this.ins.b / this.H) : 0) * this.rise; }
    if (this.split) mv = this.inPane(1, () => this.stepCam(dt, F)) || mv;
    // fades: in when opened, out when handed back
    if (this.leaving) { this.leaveT += dt; const a = 1 - ease(this.leaveT / .2); this.cv.style.opacity = this.ov.style.opacity = String(a); this.hud.style.opacity = String(a); if (a <= 0) { this.api.done && this.api.done(); return false; } mv = true; }
    else if (this.first) mv = true;
    else if (this.fadeIn < 1) { this.fadeIn = Math.min(1, this.fadeIn + Math.min(dt, .034) / .18); if (this.fadeIn >= 1) this.host.classList.add('gc-on'); const a = ease(this.fadeIn); this.cv.style.opacity = this.ov.style.opacity = String(a); this.hud.style.opacity = String(a); mv = true; }
    const tk = F ? F.c.toFixed(2) : '', mode = this.api.mode(), key = [this.W, this.H, this.camKey(), this.split ? this.inPane(1, () => this.camKey()) + '|' + this.split.ratio.toFixed(3) + this.split.active : '', tk, mode, (this.target === 'sat' && (this.focus || this.fl)) || (this.satA > 0) ? this.api.now() : Math.floor(this.api.now() / 1000), !!this.tex.day, !!this.tex.night, this.api.overKey ? this.api.overKey() : ''].join('|');
    if (key === this.fkey && !this.dirty && !this.ramping) return mv || !!this.g;
    if (this.near && F && this.fkey && now - this.lastDraw < 250) this.near.tick(now - this.lastDraw); this.lastDraw = now; this.fkey = key; this.dirty = false;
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
    if (md !== 1 && this.img) { this.img.dispose(); this.img = null; }   // only the Earth globe needs it, and it holds up to 45 MB
    if (md === 1 && !this.img && !this.imgOff) { try { this.img = new Imagery(gl, (navigator.deviceMemory || 8) < 4 || Math.min(this.W, this.H) < 500 ? 5 : 8); this.img.onLoad = () => { this.dirty = true; this.kick(); }; } catch (e) { this.imgOff = true; } }
    if (this.img) { const pxDeg = Math.max(Math.exp(this.ld.x), v.altE) * 2 * T15 / this.H / D2R;   /* the ground is never nearer than the camera is high: beside a ship 40 km up, the ship is near and the ground is not */ if (!this.split || this.inP === this.split.active + 1) this.ramping = this.img.update(this.lon.x, this.lat.x, pxDeg, md === 1 && this.tex.day); this.img.bind(gl, u, 5, 6); } else {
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
    // near the ground, the fine grid over the coarse one, centred under the camera (same winding, drawn on top); what lies under it is not painted twice
    if (!(this.dbg && this.dbg.noPlanet)) { const aK = v.altE * RE_KM, S = Math.min(8, Math.max(2, aK * .02)) * D2R, la = this.lat.x * D2R, sl = Math.min(Math.PI / 2 - .02, Math.abs(la) + S), Sx = Math.min(Math.PI, S / Math.cos(sl)), lo = wrap(this.lon.x) * D2R;
      const la0 = Math.max(-Math.PI / 2, la - S), la1 = Math.min(Math.PI / 2, la + S), fine = aK < 900;
      for (const [at, n] of fine ? around(this.gx, this.gy, lo - Sx, lo + Sx, la0, la1) : [[0, this.nE]]) gl.drawElements(gl.TRIANGLES, n, gl.UNSIGNED_INT, at * 4);
      if (fine) { gl.uniform4f(u.uPatch, this.lon.x * D2R - Sx, la0, 2 * Sx, la1 - la0); gl.depthFunc(gl.LEQUAL); gl.bindVertexArray(this.vaoP); gl.drawElements(gl.TRIANGLES, this.nP, gl.UNSIGNED_INT, 0); gl.depthFunc(gl.LESS); gl.bindVertexArray(this.vaoE); } }
    gl.disable(gl.CULL_FACE);
    // every catalogued craft, as on the flat globe, hidden behind the planet
    if (v.altE < 25) { const sw = !(this.dbg && this.dbg.noSwarm) && this.api.swarm && this.api.swarm(); if (sw) { if (!this.sw || this.swCat !== sw.cat) { this.sw = makeSwarm(gl, sw.cat) || null; this.swCat = sw.cat; }
      if (this.sw) { gl.disable(gl.DEPTH_TEST); this.sw.draw({ M: [1, 0, 0, 0, 1, 0, 0, 0, 1], C: [0, 0], VP: this.vpR ? [this.vpR[2], this.vpR[3]] : [this.cv.width, this.cv.height], R: 1, dpr: this.dpr, PV: v.VP, eye: v.eye, ...sw.o }); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.DEPTH_TEST); gl.useProgram(E.p); } } }
    // the vehicles, each in its own depth range so they stay sharp up close; they fade in as the pearl fades out
    if (F) {
      const inSp = (this.spaceK || 0) > .5 && md === 0, env = this.env(inSp ? 2 : md, F.ship.p, sun), Lm = md === 1 || inSp ? sun : Ls;   // in dark space the steel is lit by the real Sun, whatever the globe is made of
      this.fadeS = (1 - Math.min(1, Math.max(0, (Math.hypot(...sub(v.eye, F.ship.p)) * RE_KM - .9) / 3.2))) * (F.ship.fade ?? 1);
      this.fadeB = F.boost ? (1 - Math.min(1, Math.max(0, (Math.hypot(...sub(v.eye, F.boost.p)) * RE_KM - 1.2) / 4))) * (F.boost.fade ?? 1) : 0;
      this.paths(v, F, mode); this.trail(v, F, md, sun);
      // one depth range, from `n` to `f` (in Earth radii): the matrix for the drawings in the world, and the same in metres for the near stage
      const range = (n, f) => ({ n: n / M, f: f / M, w: m4(persp(30 * D2R, this.W / this.H, n, f, this.oy, this.ox), v.V), m: m4(persp(30 * D2R, this.W / this.H, n / M, f / M, this.oy, this.ox), v.V) }), own = p => { const d = Math.hypot(...sub(p, v.eye)); return range(Math.max(1e-11, d * .01), d * 60); };
      const plume = (cfg, S, a, PSg) => {
        if (a < .01 || !S.thr || !S.thr.some(x => x > 0) || this.occl(v, S.p)) return;
        if (!this.plumes && !this.plOff) { try { this.plumes = new Plumes(gl); } catch (e) { console.warn(e); this.plOff = true; } } if (!this.plumes) return;
        const PS = (PSg || own(S.p)).w, d = mul(sub(v.eye, S.p), 1 / M);
        const h = Math.max(0, (Math.hypot(...S.p) - 1) * RE_KM);
        this.plumes.draw(cfg, { thr: S.thr.map(x => x * a), each: S.each, air: Math.exp(-h / 7), t: this.api.now() / 1000, gain: md === 1 ? 1 : .85, over: md === 0 }, { VP: PS, O: sub(S.p, v.eye), X: S.X, Y: S.Y, Z: S.Z, S: M, cam: [dot(d, S.X), dot(d, S.Y), dot(d, S.Z)] });
      };
      // things near each other share one depth range, so a booster sits properly in the tower's arms
      const dist = p => Math.hypot(...sub(p, v.eye)), near = (a, b) => Math.hypot(...sub(a, b)) * RE_KM < 5;
      const padOn = F.pad && dist(F.pad.p) * RE_KM < 40 && !this.occl(v, add(F.pad.p, mul(F.pad.Y, 60 * M)));
      if (padOn && !this.sb && !this.sbOff) { this.sb = new Starbase(gl); this.sb.load().then(() => { this.dirty = true; this.kick(); }, e => { console.warn(e); this.sbOff = true; this.sb = null; }); }
      const groupPS = pts => { let dn = 1e9, df = 0; for (const p of pts) { const d = dist(p); dn = Math.min(dn, d); df = Math.max(df, d); } const pad2 = 260 * M; return range(Math.max(1e-11, Math.max(dn - pad2, dn * .02, .5 * M)), (df + pad2) * 1.6); };
      const bNear = F.boost && padOn && near(F.boost.p, F.pad.p), sNear = F.boost && near(F.ship.p, F.boost.p);
      const shipNear = padOn && near(F.ship.p, F.pad.p), g = [padOn && F.pad.p, bNear && F.boost.p, (shipNear || bNear && sNear) && F.ship.p].filter(Boolean);
      const PSg = g.length ? groupPS(g) : null, bIn = !!bNear, sIn = !!(shipNear || bNear && sNear), pair = !bIn && !sIn && sNear ? groupPS([F.ship.p, F.boost.p]) : null;   // pair: away from the pad the two still share one range while they are near each other
      if (PSg) gl.clear(gl.DEPTH_BUFFER_BIT);
      // the real models and their fire, smoke and plasma: loaded the first time a craft is near
      if (!this.near && !this.nearOff && (this.fadeS > .01 || this.fadeB > .01) && !(this.dbg && this.dbg.noNear)) { try { this.near = new NearStage(gl, { base: 'models/near/', small: this.small || !!(navigator.connection && navigator.connection.saveData), lite: !!this.api.lite, wake: () => { this.dirty = true; this.kick(); } }); } catch (e) { console.warn(e); this.nearOff = true; } }
      const ns = this.near, Q = ns && !ns.bad ? partsAt(this.api.launch(), F.c, F) : null, real = md === 1 || inSp, vp = this.vpR || [0, 0, this.cv.width, this.cv.height];
      if (Q && Q.ship && this.fadeS > .01) ns.pics('ship', Q.ship.wear, dist(F.ship.p) / M - 26); if (Q && Q.boost && this.fadeB > .01) ns.pics('boost', Q.boost.wear, dist(F.boost.p) / M - 36);
      const stage = (who, S, a, rg) => { if (a < .01 || this.occl(v, S.p)) return; if (!rg) gl.clear(gl.DEPTH_BUFFER_BIT); const r = rg || own(S.p), c = { eye: v.eye, VP: r.m, n: r.n, f: r.f, vp, fade: a, sun, up: nrm(S.p), studio: real ? 0 : md === 2 ? .82 : 1, paper: so.paper && !inSp, view: { x: v.xA, y: v.yA, z: v.zA }, t: F.c, floor: F.pad && near(S.p, F.pad.p) ? -dot(sub(S.p, F.pad.p), F.pad.Y) / M : -1e6, scissor: !!this.vpR }; ns.draw(who, S, Q[who], c);
        // once the craft is reached, all that the flight needs later is prepared unseen, one thing a picture: the trail, smoke, fire, fog. Or the first picture of each would take too long
        if (!this.fl && !this.vpR && who === (Q.boost ? 'boost' : 'ship') && (this.trailsIn() || ns.warm(who, S, Q[who], c, () => smoke([[0, 0, 0, 1, 0, 0]], S.p, S, r, null, [], true)))) this.dirty = true;
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); };
      const smoke = (rows, p, fr, rg, ground, fires, white, split) => { if (!rows.length) return; const e2 = this.env(md, p, sun), lit = white || md === 0 ? (real ? e2[3].map(x => Math.min(1, x * .96)) : [.985, .98, .965]) : md === 2 ? [.62, .64, .655] : e2[3].map(x => x * .92), shade = white ? lit.map(x => x * .74) : real ? lit.map((x, i) => x * .46 + e2[0][i] * .28) : lit.map(x => x * (md === 0 ? .70 : .46)); ns.smoke.draw(rows, { ...fr, p: sub(p, v.eye) }, M, rg.w, { x: v.xA, y: v.yA, z: v.zA }, { sun: real ? sun : Ls, lit, shade, up: nrm(p) }, ground, fires, split); };
      if (padOn && this.sb && this.sb.ready) {
        const env2 = this.env(md, F.pad.p, sun), aP = 1 - Math.min(1, Math.max(0, (dist(F.pad.p) * RE_KM - 6) / 10));
        this.sb.draw({ VP: PSg.w, O: sub(F.pad.p, v.eye), X: F.pad.X, Y: F.pad.Y, Z: F.pad.Z, S: M }, { Ls: md === 1 ? sun : Ls, Up: F.pad.Y, env: env2, a: aP, mode: md }, F.arms);
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.enable(gl.DEPTH_TEST);
      }
      // a vehicle and its engines, in the shared depth range or one of its own
      const vehicle = (k, S, a, PSg) => {
        if (a < .01 || !this.veh || this.occl(v, S.p)) return;
        const PS = (PSg || own(S.p)).w;
        if (!PSg) gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        this.veh.draw(k, { VP: PS, O: sub(S.p, v.eye), X: S.X, Y: S.Y, Z: S.Z, S: M }, { Ls: Lm, Up: nrm(S.p), env, a, mode: inSp ? 2 : md });
      };
      const craft = (who, rg) => { const S = who === 'ship' ? F.ship : F.boost, a = who === 'ship' ? this.fadeS : this.fadeB; if (Q && ns.ready(who)) return stage(who, S, a, rg); vehicle(who === 'ship' ? 'ship' : 'booster', S, a, rg); plume(who === 'ship' ? ENGINES.starship : ENGINES.superHeavy, S, a, rg); };
      // the clouds on the ground: those behind the craft are drawn before it, the others after it
      const cloud = Q && ns.engOk, fire = S => { if (!S || !S.thr) return []; const d = mul(sub(S.p, F.pad.p), 1 / M), h = dot(d, F.pad.Y), n = S === F.boost ? 33 : 6, s = S === F.boost ? (S.thr[0] * 3 + S.thr[1] * 10 + (S.thr[2] || 0) * 20) / n : S.thr[0] * .12; return s > .02 && h < 400 ? [[dot(d, F.pad.X), Math.max(8, h - 26), dot(d, F.pad.Z), 2.1 * Math.sqrt(s) * (1 - ease((h - 120) / 260))]] : []; };
      const clouds = far => { if (!cloud || !padOn || !PSg) return; const sp = { d: dist(F.pad.p), far };
        smoke(padCloud(F.c, ns.o.small ? 70 : 110), F.pad.p, F.pad, PSg, 0, fire(F.boost), false, sp); if (F.catchAt != null) smoke(catchCloud(F.t - F.catchAt), F.pad.p, F.pad, PSg, 0, fire(F.boost), false, sp); if (F.shipCatchAt != null) smoke(catchCloud(F.t - F.shipCatchAt, 54), F.pad.p, F.pad, PSg, 0, fire(F.ship), false, sp); };
      clouds(true); if (pair) gl.clear(gl.DEPTH_BUFFER_BIT);
      if (F.boost) craft('boost', bIn ? PSg : pair);
      const sRg = sIn ? PSg : pair; craft('ship', sRg);
      if (F.pez && this.fadeS > .02 && !this.occl(v, F.ship.p)) { this.drawPez(F, v, (sRg || own(F.ship.p)).w, { L: md === 1 ? sun : Ls, env, md }, ns && ns.ready('ship')); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
      // gas let out by the craft
      if (cloud) { const k = Q.breath, S = F.ship; if (k.pad > .02 && PSg) { smoke(breath(F.c, k.pad, 'boost'), F.boost.p, F.boost, PSg, null, [], true); smoke(breath(F.c, k.pad, 'ship'), S.p, S, PSg, null, [], true); } }
      clouds(false);
      // until then the simple cloud at the pad, after the vehicles so it can veil them (drawn far to near)
      if (!cloud && padOn && PSg && F.c > -3 && F.t < 110) {
        if (!this.puffs && !this.pfOff) { try { this.puffs = new Puffs(gl); } catch (e) { console.warn(e); this.pfOff = true; } }
        if (this.puffs) { const e2 = this.env(md, F.pad.p, sun), lit = md === 0 ? [.98, .97, .95] : md === 2 ? [.6, .62, .64] : e2[3].map(x => x * .92), shade = lit.map(x => x * (md === 0 ? .74 : .5));
          gl.enable(gl.DEPTH_TEST); this.puffs.draw(F.c, { p: sub(F.pad.p, v.eye), X: F.pad.X, Y: F.pad.Y, Z: F.pad.Z }, M, PSg.w, v.xA, v.yA, lit, shade); }
      }
    }
    // the chosen Starlink, in orbit, wings spread
    { const S = this.api.sat && this.satFr(); if (S && !this.occl(v, S.p)) { const dS = Math.hypot(...sub(S.p, v.eye)), a = 1 - Math.min(1, Math.max(0, (dS * RE_KM - .4) / 1.6));
      if (a > .01) { gl.enable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.clear(gl.DEPTH_BUFFER_BIT); const PS = m4(persp(30 * D2R, this.W / this.H, Math.max(1e-11, dS * .01), dS * 60, this.oy, this.ox), v.V);
        this.drawSat(S.gen + ':d', S, a, PS, v, { L: md === 1 ? sun : Ls, env: this.env(md, S.p, sun), md }); this.satA = a; } else this.satA = 0; } else this.satA = 0; }
    gl.bindVertexArray(null); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
  }
  /** makes the trail's drawing; true when it was not there yet */
  trailsIn() { if (this.trails || this.trOff) return false; try { this.trails = new Trails(this.gl); } catch (e) { console.warn(e); this.trOff = true; } return true; }
  // the exhaust left in the air on the way up: a ribbon along the path flown while the booster burned, thinning with
  // height and spreading with age; drawn in the planet's depth so hills and the limb hide it
  trail(v, F, md, sun) {
    const P = F.P, tSep = F.tSep ?? P.tEnd, t1 = Math.min(F.t, tSep), t0 = Math.max(0, F.t - 300); if (t1 <= t0 + .5) return;
    this.trailsIn(); if (!this.trails) return;
    const pts = [], n = 72;
    for (let i = 0; i < n; i++) {
      const ts = t1 - (t1 - t0) * Math.pow(i / (n - 1), 1.6), age = F.t - ts, a = P.at(ts), h = a.h, wM = 9 + 16 * Math.sqrt(Math.max(0, age)) + h * 2;
      const op = (.35 + .65 * Math.exp(-h / 12)) * (1 - ease((h - 28) / 18)) * Math.min(1, (ts + 1) / 3) * (1 - ease(age / 300)) * ease((F.t - ts) / 1.1);   // it grows out of the flame: a trail that starts at once shows a flat edge at the engines
      const wp = yup(a.p); pts.push({ p: sub(wp, v.eye), w: wM * M, a: this.occl(v, wp) ? 0 : op * .85, s: ts * 400 });
    }
    const side = (p, tg) => { const c = cross(tg, p), l = Math.hypot(...c); return l > 0 ? mul(c, 1 / l) : [1, 0, 0]; };
    const up = nrm(F.boost ? F.boost.p : F.ship.p), day = Math.max(0, Math.min(1, dot(up, sun) * 4 + .3));
    const lit = md === 2 ? [.62, .64, .66] : md === 1 ? [.25 + .7 * day, .27 + .68 * day, .3 + .63 * day] : [.97, .96, .94], shade = lit.map(x => x * (md === 0 ? .78 : .55));
    // its own depth range (the planet's near plane sits kilometres out); the limb hides points behind the planet
    let dn = 1e9, df = 0; for (const q of pts) { const d = Math.hypot(...q.p); dn = Math.min(dn, d); df = Math.max(df, d); }
    const PT = m4(persp(30 * D2R, this.W / this.H, Math.max(1e-11, dn * .2), df * 2 + 1e-6, this.oy, this.ox), v.V);
    this.gl.disable(this.gl.DEPTH_TEST); this.trails.draw(PT, pts, side, lit, shade); this.gl.enable(this.gl.DEPTH_TEST);
  }
  // ---------------- Starlinks: models, the Pez door, deployment ----------------
  satGeo(key) {
    if (this.satMesh[key]) return this.satMesh[key]; const gl = this.gl, p = this.pS.p;
    let g;
    if (key === 'door' || key === 'slot') { g = { P: [], N: [], M: [], U: [], I: [] }; const dr = key === 'door', r = dr ? 4.53 : 4.51, y0 = SHIP.door[0] - (dr ? .05 : 0), y1 = SHIP.door[1] + (dr ? .05 : 0), h = SHIP.doorHalf, m = dr ? 3 : 4, n = 20;
      for (let i = 0; i < n; i++) { const a0 = (-h + 2 * h * i / n) * D2R, a1 = (-h + 2 * h * (i + 1) / n) * D2R, k = g.P.length / 3;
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
  drawPez(F, v, PS, look, real) {
    const z = F.pez, S = F.ship; if (!z || this.fadeS < .02) return;
    const tr = (o, X, Y, Z) => ({ p: add(S.p, add(add(mul(S.X, o[0] * M), mul(S.Y, o[1] * M)), mul(S.Z, o[2] * M))), X, Y, Z });
    if (!real) this.drawSat('slot', { p: S.p, X: S.X, Y: S.Y, Z: S.Z }, this.fadeS, PS, v, look);
    if (!real) this.drawSat('door', tr([0, 1.02 * z.door, .02 * z.door], S.X, S.Y, S.Z), this.fadeS, PS, v, look);
    if (z.door < .05) return;
    for (let i = 0; i < z.n; i++) {
      const s0 = F.t - (z.t0 + i * z.dT); if (s0 < -1 || s0 > 2700) continue;   // pushed out at walking pace: each one falls behind and follows the ship along its orbit
      const out = s0 < 0 ? 0 : s0 < 4 ? ease(s0 / 4) : 1, zz = 2.6 + 2.2 * out + (s0 > 4 ? .4 * (s0 - 4) : 0), sg = i % 2 ? 1 : -1, yy = (SHIP.door[0] + SHIP.door[1]) / 2 + (s0 > 4 ? .006 * (s0 - 4) * sg : 0);
      const ang = s0 > 4 ? .0012 * Math.min(400, s0 - 4) * ((i % 3) - 1 || .6) : 0, c = Math.cos(ang), sn = Math.sin(ang);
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
  // the paths flown (solid and lit) and still to fly (dotted), drawn before the craft so they never cross one
  paths(v, F, mode) {
    if (v.altE > 30) return; if (!this.lines && !this.lnOff) { try { this.lines = new Lines(this.gl); } catch (e) { console.warn(e); this.lnOff = true; } } if (!this.lines) return;
    const dark = mode !== 'ixora' || (this.spaceK || 0) > .5, P = F.P, LN = this.lines, W = this.W * this.dpr, H = this.H * this.dpr, VP = m4(persp(30 * D2R, this.W / this.H, 1e-9, 100, this.oy, this.ox), v.V); LN.begin();
    const one = (who, S) => {
      const R = route(P, who, who === 'ship' ? hang : null, yup), dC = Math.hypot(...sub(S.p, v.eye)), close = 1 - ease((dC * RE_KM - 60) / 400), by = 1 - ease((dC * RE_KM - 1.2) / 5), at = who === 'ship' ? P.at : P.booster.at, tN = Math.max(R[0].t, Math.min(R[R.length - 1].t, F.t));
      // the craft is drawn a little off its plotted path in places (on the pad, just after staging): the line bends to meet it
      const off = sub(S.p, mul(yup(at(tN).p), 1 + (who === 'ship' ? hang(P, tN) / 6371000 : 0))), q = (p, t) => { const k = 1 - ease(Math.abs(t - tN) / 25), w = k > 0 ? add(p, mul(off, k)) : p, x = w[0] - v.eye[0], y = w[1] - v.eye[1], z = w[2] - v.eye[2];
        const lap = 1 - close * ease((Math.abs(t - tN) - 1500) / 900), d = Math.hypot(w[0] - S.p[0], w[1] - S.p[1], w[2] - S.p[2]), body = 1 - by + by * ease((d / dC - .06) / .22) * ease((d * 6371000 - 120) / 420); return { x, y, z, a: (t <= tN ? .85 : .5) * lap * body }; };
      const fine = []; for (let i = -40; i <= 40; i++) { const t = tN + Math.sign(i) * 240 * (i / 40) ** 2; if (t > R[0].t && t < R[R.length - 1].t) fine.push({ t, p: null }); }
      const lo = tN - 240, hi = tN + 240, old = [], next = []; let done = false; const put = (t, p) => (t <= tN ? old : next).push(q(p, t));
      const mid = () => { if (done) return; done = true; for (const f of fine) { const p = yup(at(f.t).p), k = who === 'ship' ? hang(P, f.t) / 6371000 : 0; put(f.t, k ? mul(p, 1 + k) : p); } if (old.length) next.unshift({ ...old[old.length - 1], a: .5 * (old[old.length - 1].a / .85) }); };
      for (const r of R) { if (r.t > lo && r.t < hi) continue; if (r.t >= hi) mid(); put(r.t, r.p); } mid();
      LN.add(old, true, VP, W, H, { dpr: this.dpr }); LN.add(next, false, VP, W, H, { dpr: this.dpr });
    };
    one('ship', F.ship); if (P.booster && F.boost && F.t < P.booster.tLand + 900) one('boost', F.t > P.booster.tSep ? F.boost : { p: yup(P.booster.at(P.booster.tSep).p) });
    LN.draw(v.eye, this.dpr, dark ? [.56, .97, .75] : [.082, .478, .278], dark ? [.925, .91, .875] : [.114, .125, .13]);
  }
  // what is written over the picture: names of the sky, and a pearl where a vehicle is too small to see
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
    const S = p => (this.occl(v, p) ? null : this.proj(v, p)), green = dark ? 'rgba(143,247,191,' : 'rgba(21,122,71,';
    const pearl = (p, a) => { if (a < .02) return; const q = S(p); if (!q) return; c.globalAlpha = a; c.beginPath(); c.arc(q[0], q[1], 6, 0, Math.PI * 2); c.fillStyle = dark ? '#ece8df' : '#ffffff'; c.fill(); c.lineWidth = 1.5; c.strokeStyle = green + '1)'; c.stroke(); c.globalAlpha = 1; };
    pearl(F.ship.p, (1 - this.fadeS) * (F.ship.fade ?? 1)); if (F.boost && !F.stacked) pearl(F.boost.p, (1 - this.fadeB) * (F.boost.fade ?? 1));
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
