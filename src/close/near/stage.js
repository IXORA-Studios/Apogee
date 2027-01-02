// The near stage: ship and booster up close. It draws one craft in high range at its own scale, in metres, with a shadow map, smoothed
// edges, its flames and the air round it, and sets the finished picture into the globe's near view at the right depth, so the tower can
// stand in front of it. Nothing here keeps time: everything drawn follows from the moment of the flight it is given (parts.js).
import { program, M, V, tex, fbo, FULL, ENV } from './gl.js';
import { Engines3D, Body } from './engines3d.js';
import { Ship } from './ship.js';
import { Flame } from './flame.js';
import { Air, SOFT, plasmaColour } from './air.js';
import { plumeOf } from './parts.js';
import { Smoke } from './smoke.js';
import { Pool, corner } from './pool.js';
import { ENGINES } from '../engines.js';
import { buildBooster, buildFin, FINS, finY, around } from '../vehicle.js';

/** the one IXORA mark on each hull, on bare steel in dark ink: direction from the middle of the bare side, height, size of its picture (the mark itself is 62 cm wide) */
const HULL = { ship: [0, 1.03, .905], boost: [10.8 * Math.PI / 180, 8, .905] };
/** the parts that turn, by their names in the files, in the order of parts.js */
const FLAPS = ['forward_flap_right', 'forward_flap_left', 'aft_flap_right', 'aft_flap_left'], GRID = ['grid_fin_belly', 'grid_fin_right', 'grid_fin_left'];
/** for every engine of the layout table the nearest one in the file: the two count round the circle differently */
export const match = (from, to) => { const left = to.map((e, i) => i); return from.map(a => { let b = 0; left.forEach((n, i) => { const d = k => Math.hypot(to[k].at[0] - a.x, to[k].at[2] - a.z); if (d(n) < d(left[b])) b = i; }); return left.splice(b, 1)[0]; }); };
/** the two Raptors: exit radius, throat height, flame length, swivel height, the bell's rim and top, height (metres) */
export const KIND = { sea_level: { R: .643, throat: 1.43, len: 40, pivot: 2.9, bell: [.643, 1.10], h: 2.89 }, vacuum: { R: 1.143, throat: 2.92, len: 46, pivot: 4.0, bell: [1.143, 2.95], h: 4.38 } };
const COMP = ENV + `
in vec2 vQ; out vec4 o; uniform sampler2D uScene, uDepth, uFx, uB1, uB2; uniform mat4 uIVP, uVP; uniform vec3 uCam; uniform vec2 uFR, uNF, uPx, uEnd; uniform vec4 uMap; uniform float uFade, uPaper, uFxOn, uGas;   // uMap: from a place in the picture to one in the craft's own, which holds only its part of it; uEnd: the last point there that is still in view
float lin(float z){ return uNF.x*uNF.y/(uNF.y - z*(uNF.y - uNF.x)); }
vec3 tone(vec3 x){ x *= .82; vec3 a = x*(x + .0245786) - .000090537, b = x*(.983729*x + .4329510) + .238081; return pow(clamp(a/b, 0., 1.), vec3(1./2.2)); }
// the picture with the flames is smaller: take from it only the points that lie at the depth asked for
float dep(vec2 q){ return textureLod(uDepth, min(q, uEnd), 0.).r; }
vec4 pick(float lz){ vec2 p = vQ*uFR - .5, b = floor(p + .5), f = p - b; float W = 0.; vec4 fx = vec4(0.);
  for (int i = 0; i < 9; i++) { vec2 e = vec2(float(i%3), float(i/3)) - 1., uv = clamp((b + e + .5)/uFR, 0., 1.), q = abs(e - f); float w = exp(-dot(q, q)*1.35)/(.02 + abs(lin(dep(uv*uMap.xy + uMap.zw + .01*uPx)) - lz)/max(lz, 1.)*20.) + 1e-5; fx += textureLod(uFx, uv, 0.)*w; W += w; }
  return fx/W; }
void main(){
  // the depth: the craft's own; its edge pixels take the nearest neighbour's. This decides first whether the pixel is drawn in this go at all, so none is worked out twice
  vec2 T = vQ*uMap.xy + uMap.zw; vec4 s = textureLod(uScene, min(T, uEnd), 0.), fx = vec4(0.), f2 = vec4(0.); float z0 = dep(T), z = z0; vec3 bl = vec3(0.);
  if (s.a > 0.) z = min(z, min(min(dep(T + vec2(uPx.x, 0.)), dep(T - vec2(uPx.x, 0.))), min(dep(T + vec2(0., uPx.y)), dep(T - vec2(0., uPx.y)))));
  if ((z >= 1.) != (uGas > .5)) { discard; return; }   // first what is solid, then flame and glow alone, which hide nothing behind them
  if (uFxOn > .5) { bl = textureLod(uB1, vQ, 0.).rgb*.10 + textureLod(uB2, vQ, 0.).rgb*.09;
    if (s.a == 0. && max(bl.r, max(bl.g, bl.b)) < 2e-6) { discard; return; }   // no flame or fog anywhere near
    fx = f2 = pick(lin(z0));   // f2: what lies behind the craft's edge
    if (s.a > .01 && s.a < .99) { fx = pick(lin(z)); f2 = pick(lin(1.)); } }
  vec3 body = s.rgb/max(s.a, 1e-3), c; float a;
  if (uPaper > .5) {   // on the light page a flame is laid over the paper like ink; adding light to it would only bleach it
    float fa = clamp(fx.a*1.15, 0., 1.); vec3 fl = tone(fx.rgb*1.5); float mx = max(fl.r, max(fl.g, fl.b)), k = clamp(mx*1.05, 0., 1.)*smoothstep(0., .06, fa); fl /= max(mx, 1e-3); fl = clamp(mix(vec3(dot(fl, vec3(.3, .55, .15))), fl, mix(1.35, 1., mx)), 0., 1.);
    c = mix(tone(body)*s.a, fl, k); a = s.a + (1. - s.a)*k; c = min(c + bl*.25*a, vec3(a)); }
  else { vec3 g = fx.rgb + bl, on = tone(body*(1. - fx.a*.55) + g), off = tone(f2.rgb + bl); float m = max(off.r, max(off.g, off.b)); c = mix(off, on, s.a); a = s.a + (1. - s.a)*clamp(max(f2.a*.8, m*m), 0., 1.); }
  a *= uFade; c *= uFade; if (max(a, max(c.r, c.b)) < .003) discard;
  // a flame alone takes the depth of the craft's axis behind it
  if (z >= 1.) { vec4 q = uIVP*vec4(vQ*2. - 1., .5, 1.); vec3 d = normalize(q.xyz/q.w - uCam); float k = dot(d.xz, d.xz), t = k > 1e-4 ? -dot(uCam.xz, d.xz)/k : length(uCam); if (t <= 0.) t = length(uCam); vec4 w = uVP*vec4(uCam + d*t, 1.); z = clamp(w.z/w.w*.5 + .5, 0., .99999); }
  gl_FragDepth = z; o = vec4(c, a);
}`;
const GLOW = 'in vec2 vQ; out vec4 o; uniform sampler2D uS; uniform vec2 uD; void main(){ vec3 c = vec3(0.); for (int i = -3; i <= 3; i++) { float w = exp(-float(i*i)*.16); c += textureLod(uS, vQ + uD*float(i), 0.).rgb*w; } o = vec4(min(c/4.0, vec3(40.)), 1.); }';
const mix = (a, b, k) => a + (b - a) * k, mix3 = (a, b, k) => a.map((x, i) => mix(x, b[i], k)), cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), ONE = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
// how much detail the effects get; the stage steps down when frames come late and up again when there is room
const LEVEL = [{ fx: 2, jet: 12, pl: 16, air: 20, s: 1 }, { fx: 2, jet: 8, pl: 11, air: 15, s: 1 }, { fx: 3, jet: 7, pl: 10, air: 12, s: .85 }, { fx: 3, jet: 6, pl: 8, air: 9, s: .7 }];

/** the light round a craft `h` km up, with the Sun `sinS` above the horizon there: sky overhead, horizon, ground, sunlight, how far the horizon dips */
export function daylight(h, sinS) {
  const air = Math.exp(-h / 9), dip = Math.sqrt(2 * h / 6371), up = cl((sinS + dip) / .06 + .5), day = cl(sinS / .12 + .55), low = cl(1 - (sinS + dip) / .28) * up, k = .05 + .95 * day, g = .035 + .965 * day;
  const sun = mix3(mix3([4.4, 4.3, 4.2], [3.3, 3.1, 2.8], air), [3.4, 1.75, .85], low * .8).map(x => x * up), red = low * (.35 + .65 * air);
  return { z: mix3([.010, .012, .017], [.085, .20, .52], air).map(x => x * k), h: mix3(mix3([.07, .13, .26], [.50, .64, .82], air), [.85, .46, .28], red * .7).map(x => x * k), g: mix3([.13, .20, .33], [.20, .23, .22], air).map(x => x * g), s: sun, dip, night: 1 - Math.max(up, day * air) };
}

export class NearStage {
  /** opt: { base: where the models are, small: a phone or little memory, wake(): called when something has arrived } */
  constructor(gl, opt) {
    this.gl = gl; this.o = opt; if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('no high range pictures here'); gl.getExtension('OES_texture_float_linear');
    this.eng = new Engines3D(gl); this.body = new Body(gl); this.ship = new Ship(gl, opt.small); this.boost = new Ship(gl, opt.small, 'booster'); this.flame = new Flame(gl, this.eng); this.air = new Air(gl, this.flame); this.comp = program(gl, FULL, COMP, 'near picture'); this.glow = program(gl, FULL, GLOW, 'glow'); this.soft = program(gl, FULL, SOFT, 'soft');
    this.progs = [this.eng.p, this.eng.d, this.body.p, this.body.d, this.ship.p, this.ship.d, this.boost.p, this.boost.d, this.flame.j, this.flame.p, this.air.p, this.comp, this.glow, this.soft];
    this.gas = new Map(); this.solid = new Pool((w, h) => this.solidOf(w, h), t => this.free(t), opt.small ? 1.5e6 : 3.9e6); this.none = gl.createVertexArray(); this.noise = noise3(gl); this.smoke = new Smoke(gl, this.noise); this.progs.push(this.smoke.p); this.SM = opt.small ? 1024 : 1536; this.sd = tex(gl, this.SM, this.SM, gl.DEPTH_COMPONENT24); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); this.sf = fbo(gl, null, this.sd); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.samples = Math.min(opt.small ? 2 : 4, gl.getParameter(gl.MAX_SAMPLES)); this.q = opt.lite ? 3 : opt.small ? 1 : 0; this.avg = 16; this.hold = 0;
    // where the engines sit: the ship's as its file says, the booster's from the layout table
    this.set = { boost: ENGINES.superHeavy.rings.flatMap((r, k) => Array.from({ length: r.n }, (_, i) => { const a = r.a + i * 2 * Math.PI / r.n; return { k: 'sea_level', x: Math.cos(a) * r.r, z: Math.sin(a) * r.r, y: [0, .3, .5][k], turn: -a + [0, 1.2, 2.3][k], ring: k }; })) };
    this.done = { fire: false, fog: false, smoke: false }; this.start();
  }
  async start() {
    const gl = this.gl, b = this.o.base, wake = () => !this.gone && this.o.wake();
    try {
      await this.compiled(); if (this.gone) return; this.progs.forEach(p => p.link());
      this.body.add('booster', buildBooster(true)); FINS.forEach((d, i) => this.body.add('fin' + i, buildFin(d)));
      await this.eng.mark(b); await this.eng.load('sea_level', b, this.o.small); await this.eng.load('vacuum', b, this.o.small); if (this.gone) return; this.engOk = true; wake();
      await this.ship.load(b); if (this.gone) return; const E = this.ship.j.engines, O = [0, 2, 1, 3, 4, 5];   // in the order of the layout table (engines.js)
      this.order = O; this.set.ship = O.map((n, i) => { const e = E[n]; return { k: e.kind, x: e.at[0], z: e.at[2], y: e.at[1], turn: e.turn * Math.PI / 180, ring: i < 3 ? 0 : 1 }; });
      this.shipIn = true; wake();
      try { await this.boost.load(b); if (this.gone) return; const B = this.boost.j.engines, to = match(this.set.boost, B); this.border = to; this.set.boost = to.map((n, i) => ({ k: B[n].kind, x: B[n].at[0], z: B[n].at[2], y: B[n].at[1], turn: B[n].turn * Math.PI / 180, ring: this.set.boost[i].ring })); this.boostIn = true; wake(); } catch (e) { console.warn('booster', e); }   // the one built in code goes on
    } catch (e) { console.warn('near stage', e); this.bad = true; void gl; }
  }
  compiled() { return new Promise(res => { const f = () => { if (this.gone || this.progs.every(p => p.ok())) res(); else setTimeout(f, 40); }; f(); }); }
  /** can this craft be drawn here now? Until then the code-built one stands in */
  ready(who) { return !this.bad && !!this.engOk && (who === 'boost' || !!(this.shipIn && this.ship.ok)); }
  /**
   * The graphics chip prepares fire, fog and smoke only when they are first drawn, and that picture takes longer. So each is drawn once
   * beforehand, a few points large and fully transparent, one a picture, once the craft has been reached. True while something is left.
   * `who`, `S`, `q` and `c` as for draw(); smoke(): draws one cloud nobody can see
   */
  warm(who, S, q, c, smoke) {
    const d = this.done, left = () => !(d.fire && d.fog && d.smoke); if (!left() || this.bad || !this.shipIn || !this.boostIn || !this.ship.ok || !this.boost.ok) return false;
    if (!d.smoke) { smoke(); d.smoke = true; return left(); }
    const fire = !d.fire, was = [this.elv, this.ship.lv, this.boost.lv]; this.elv = {};   // so small a picture must not change how finely the real one is drawn
    this.draw(who, S, { ...q, eng: fire ? q.eng.map(e => ({ ...e, thr: 1 })) : q.eng, air: fire ? q.air : { ...q.air, vapour: 1 } }, { ...c, fade: 0, vp: [c.vp[0], c.vp[1], 24, 24] });
    [this.elv, this.ship.lv, this.boost.lv] = was; d[fire ? 'fire' : 'fog'] = true; return left();   // done even if nothing of it lay in the picture: never a second try
  }
  /** which pictures of a craft to hold: new until it has flown, flown after that, both while one turns into the other; full size only when close, on a computer, and given back when it is far again */
  pics(who, wear, dist) {
    const ship = who === 'ship'; if (this.bad || !(ship ? this.shipIn : this.boostIn)) return; const s = ship ? this.ship : this.boost, b = this.o.base, done = () => { this.o.wake(); }, fail = e => { console.warn(e); if (!s.ok) { if (ship) this.bad = true; else this.boostIn = false; } }, need = wear < .001 ? ['new'] : wear > .999 ? ['flown'] : ['new', 'flown'], big = !this.o.small && dist < 220, far = dist > 450;
    for (const k of ['n', ...need]) { if (!s.t[k]) s.pic(b, k, true, done).catch(fail); else if (big && !s.t[k].big) s.pic(b, k, false, done).catch(() => {}); else if (far && s.t[k].big) s.pic(b, k, true, done, true).catch(() => {}); }
    if (need.length === 1 && s.t[need[0]]) s.drop(need[0] === 'new' ? 'flown' : 'new');
  }
  /** frames come late: less detail in the effects, then less sharpness; with room again, more */
  tick(ms) { this.avg += (Math.min(ms, 200) - this.avg) * .06; if (++this.hold < 70) return; if (this.avg > 23 && this.q < 3) { this.q++; this.hold = 0; } else if (this.avg < 14.5 && this.q > (this.o.small ? 1 : 0) && this.hold > 420) { this.q--; this.hold = 0; } }
  /** what the craft itself is drawn into: smoothed edges, colour and depth */
  solidOf(w, h) {
    const gl = this.gl, col = tex(gl, w, h, gl.RGBA16F), dep = tex(gl, w, h, gl.DEPTH_COMPONENT24, 0, 0, gl.NEAREST), R = [[gl.COLOR_ATTACHMENT0, gl.RGBA16F], [gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24]].map(([at, f]) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, this.samples, f, w, h); return [at, r]; });
    const ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, ms); for (const [at, r] of R) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r);
    return { w, h, col, dep, ms, rs: fbo(gl, col, dep), T: [col, dep], R: R.map(r => r[1]) };
  }
  /** what its flames and the air are drawn into: the whole picture, `n` times smaller, with the two soft copies of the glow */
  gasOf(w, h, n) {
    const key = w + 'x' + h + 'f' + n; let t = this.gas.get(key); if (t) { this.gas.delete(key); this.gas.set(key, t); return t; }
    while (this.gas.size > 1) { const [k, o] = this.gas.entries().next().value; this.free(o); this.gas.delete(k); }
    const gl = this.gl, two = d => [0, 1].map(() => tex(gl, Math.ceil(w / d), Math.ceil(h / d), gl.RGBA16F)), size = d => [Math.ceil(w / d), Math.ceil(h / d)], [fw, fh] = size(n), [bw, bh] = size(8), [cw, ch] = size(24), [fx, fy] = two(n), b = two(8), c = two(24);
    t = { fw, fh, bw, bh, cw, ch, fx, fy, b, c, ff: fbo(gl, fx), fz: fbo(gl, fy), fb: b.map(x => fbo(gl, x)), fc: c.map(x => fbo(gl, x)), T: [fx, fy, ...b, ...c], R: [] }; this.gas.set(key, t); return t;
  }
  free(t) { const gl = this.gl; t.T.forEach(x => gl.deleteTexture(x)); [t.ms, t.rs, t.ff, t.fz, ...t.fb || [], ...t.fc || []].forEach(x => x && gl.deleteFramebuffer(x)); t.R.forEach(x => gl.deleteRenderbuffer(x)); }
  /**
   * who: 'ship' or 'boost'; S: its place { p, X, Y, Z }; q: what its parts do (parts.js); c: { eye, VP (a world point less the eye, in
   * metres, to the screen), n, f (metres), vp: [x, y, w, h] in the canvas, fade, sun, up (world directions), studio: 0 or how bright the
   * page's own light is, paper, view: { x, y, z } the camera's axes, t, floor: the ground's height in the craft's own metres, scissor }
   */
  draw(who, S, q, c) {
    const gl = this.gl, m = 6371000, L = d => [V.dot(d, S.X), V.dot(d, S.Y), V.dot(d, S.Z)], o = V.sub(S.p, c.eye).map(x => x * m), cam = L(V.mul(o, -1)), a = new Float64Array([...S.X, 0, ...S.Y, 0, ...S.Z, 0, ...o, 1]), VP = mul(c.VP, a), IVP = M.inv(VP), ship = who === 'ship', H = ship ? 52.2 : 72.3, lv = LEVEL[this.q];
    const [vx, vy, vw, vh] = c.vp, sc = lv.s * Math.min(1, Math.sqrt((this.o.small ? 1.1e6 : 2.9e6) / (vw * vh))), full = { w: Math.max(2, Math.round(vw * sc)), h: Math.max(2, Math.round(vh * sc)) }, px = full.h / (2 * Math.tan(Math.PI / 12));
    const near = V.sub(cam, [0, cl(cam[1], 0, H), 0]), dist = Math.max(1, Math.hypot(...near) - 4.5);
    // the engines: places, tilt, throttle, and how finely each is drawn
    const set = this.set[who], eng = set.map((e, i) => { const g = q.eng[i], d = Math.max(.4, Math.hypot(cam[0] - e.x, cam[1] - e.y - 1.3, cam[2] - e.z) - 1.2), s = KIND[e.k].h * px / d; const was = (this.elv ??= {})[who + i] ?? 1, k = x => x * (was === 0 ? .92 : was === 2 ? 1.08 : 1), fine = set.length > 6 ? 430 : 230, lod = s > k(fine) ? 0 : s > (was === 2 ? 80 : 74 * .92) ? 1 : 2; this.elv[who + i] = lod; return { ...e, ...g, R: KIND[e.k].R, lod }; });   // a little slack at each step, or an engine would flicker there
    for (const k in KIND) this.eng.set(k, eng.filter(e => e.k === k)); const air = cl(q.air.p, 0, 1), lit = eng.some(e => e.thr > .015 || e.flare > .02), pl = plumeOf(eng, air), aw = this.air.room(who, q.air), fxOn = lit || !!aw, open = ship ? cl(1 - (q.fold[0] + q.fold[2]) / 175) : 1;
    // which part of the picture is needed at all
    const boxes = [[[-9, -1, -9], [9, H + 1, 9]]]; if (pl) boxes.push([pl.min, pl.max]); if (lit) boxes.push([[-7, -38, -7], [7, 0, 7]]); if (aw) boxes.push([aw.min, aw.max]); const R = this.rect(boxes, VP, full, fxOn ? 26 + 100 * sc : 6); if (!R) return;
    // the craft itself is drawn into `t`, which holds no more of the picture than it covers and begins at O (pool.js); its flames and the air into `g`, some times smaller and made with the first picture, so that none has to be made when the engines light
    const Rs = this.rect(boxes.slice(0, 1), VP, full, 6), t = this.solid.take(Rs || { x: 0, y: 0, w: 1, h: 1 }, full), O = corner(Rs || R, full, t), gas = this.gasOf(full.w, full.h, lv.fx), g = fxOn ? gas : null, map = b => [full.w / t.w, full.h / t.h, (b - O[0]) / t.w, (b - O[1]) / t.h];   // map: from a place in the picture to one in `t`. b: a hair to one side, as a point of the flames' picture falls on the line between two of `t`
    // the light
    const e = c.studio ? { z: [.62, .62, .61], h: [.5, .5, .49], g: [.30, .29, .275], s: [2.1, 2.06, 1.98].map(x => x * c.studio), dip: 0, night: 0 } : daylight(q.air.h, V.dot(c.sun, c.up)), W = c.view, sunW = c.studio ? V.nrm(V.add(V.add(V.mul(W.x, -.50), V.mul(W.y, .62)), V.mul(W.z, .60))) : V.nrm(V.add(V.mul(c.sun, 1 - e.night), V.mul(V.nrm(V.add(V.add(V.mul(W.x, -.62), V.mul(W.y, .70)), V.mul(W.z, .35))), e.night))), sun = L(sunW), upL = L(c.studio ? V.nrm(V.add(V.mul(W.y, .8), V.mul(c.up, .35))) : c.up), rim = L(V.nrm(V.add(V.add(V.mul(W.x, .86), V.mul(W.y, .10)), V.mul(W.z, -.5))));
    if (e.night > 0) { const k = e.night, pad = Math.exp(-q.air.h / .7), m = [mix(1.25, 5.2, pad), mix(1.42, 4.9, pad), mix(1.75, 4.4, pad)]; e.s = e.s.map((x, i) => x + m[i] * k); e.z = e.z.map((x, i) => x + (.045 + .16 * pad) * k * (1 + i * .2)); e.h = e.h.map((x, i) => x + (.17 + .42 * pad) * k * (1 + i * .15)); e.g = e.g.map(x => x + (.06 + .16 * pad) * k); }   // in the Earth's shadow a cool, weak light from the upper left, or nothing would be seen; at the pad the floodlights
    const lights = new Float32Array(16), act = eng.filter(g => g.thr > .02), big = eng.length > 12; let lc = big ? [1, .62, .34] : [.95, .68, .78];
    if (q.air.plasma > .01) { const pc = plasmaColour(q.air.h); lc = pc[0].map((x, i) => mix(x, pc[1][i], .55)); const w = q.air.plasma * 7; [7, 20, 33, 46].forEach((y, i) => lights.set([0, y + q.air.flow[1] * -3, -9.5, w], i * 4)); }
    else if (big || act.length > 4) { const share = eng.reduce((s, g) => s + g.thr, 0) / eng.length; [[0, 0], [-2.6, 2], [2.6, 2], [0, -3]].forEach(([x, z], i) => lights.set([x, -2.2, z, share * (big ? 60 : 22)], i * 4)); }
    else act.slice(0, 4).forEach((g, i) => lights.set([g.x + g.tx * 2, g.y - 1.7, g.z + g.tz * 2, g.thr * 7 * (.35 + .65 * air)], i * 4));
    if (lit) this.done.fire = true; if (aw) this.done.fog = true;
    // the parts
    const fin = ship ? this.ship : this.boostIn && this.boost.ok ? this.boost : null, ord = ship ? this.order : this.border, lod = fin ? fin.level(px / dist) : 0, turns = fin && Object.fromEntries(ship ? FLAPS.map((n, i) => [n, q.fold[i] * Math.PI / 180]) : q.fins.map((a, i) => [GRID[i], a]));
    const P = fin ? fin.places(turns, ship ? q.door : 0, ord.map((_, n) => eng[ord.indexOf(n)])) : [['booster', ONE], ...FINS.map((d, i) => ['fin' + i, q.fins[i] ? M.turn([0, finY, 0], around(d), q.fins[i]) : ONE])];
    // the Sun's view: the whole craft, or just its engine bay when the camera is down there
    const low = cam[1] < 14 && dist < 34, cc = low ? [0, 8, 0] : [0, H / 2, 0], r = low ? 17 : H / 2 + 6, sv = M.look(V.add(cc, V.mul(sun, 130)), cc, Math.abs(sun[1]) > .95 ? [1, 0, 0] : [0, 1, 0]), SVP = M.mul(M.ortho(r, r, 40, 240), sv);
    gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.CULL_FACE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sf); gl.viewport(0, 0, this.SM, this.SM); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.6, 3); if (fin) fin.draw(P, Math.max(1, lod), SVP); else this.body.draw(P, SVP); if (dist < 400) for (const k in KIND) this.eng.depth(k, SVP, KIND[k].pivot); gl.disable(gl.POLYGON_OFFSET_FILL);
    const envU = u => { gl.uniform3fv(u.uSkyZ, e.z); gl.uniform3fv(u.uSkyH, e.h); gl.uniform3fv(u.uGnd, e.g); gl.uniform3fv(u.uSun, sun); gl.uniform3fv(u.uSunC, e.s); gl.uniform3fv(u.uUp, upL); gl.uniform3fv(u.uRim, rim); gl.uniform1f(u.uStudio, c.studio); gl.uniform1f(u.uDip, e.dip); };
    const common = u => { envU(u); gl.uniform3fv(u.uCam, cam); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, this.sd); gl.uniform1i(u.uShadow, 7); gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_3D, this.noise); if (u.uNoise) gl.uniform1i(u.uNoise, 8); gl.uniformMatrix4fv(u.uSVP, false, SVP); gl.uniform1f(u.uSTexel, 1 / this.SM); gl.uniform4fv(u.uFl, lights); gl.uniform3fv(u.uFlC, lc); if (u.uOrg) gl.uniform2fv(u.uOrg, O); };
    // the craft
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.ms); gl.viewport(-O[0], -O[1], full.w, full.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (fin) { gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); fin.draw(P, lod, VP, common, q.wear, [...V.mul(q.air.flow, -1), q.air.plasma], HULL[who], this.eng.wm); gl.disable(gl.CULL_FACE); } else this.body.draw(P, VP, common);
    for (const k in KIND) this.eng.draw(k, VP, common, { ...KIND[k], bay: ship ? 1 : .55, vac: k === 'vacuum' });
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, t.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, t.rs); gl.blitFramebuffer(0, 0, t.w, t.h, 0, 0, t.w, t.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.blitFramebuffer(0, 0, t.w, t.h, 0, 0, t.w, t.h, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    // its flames and the air round it
    const cut = d => gl.scissor(Math.floor(R.x / d), Math.floor(R.y / d), Math.ceil(R.w / d) + 2, Math.ceil(R.h / d) + 2);
    if (fxOn) {
      for (const x of [...g.fb, ...g.fc, g.fz, g.ff]) { gl.bindFramebuffer(gl.FRAMEBUFFER, x); gl.clear(gl.COLOR_BUFFER_BIT); } gl.enable(gl.SCISSOR_TEST); gl.viewport(0, 0, g.fw, g.fh); cut(lv.fx); const f = { VP, IVP, cam, depth: t.dep, res: [g.fw, g.fh], map: map(.01), air, t: ((c.t % 512) + 512) % 512, noise: this.noise, steps: { jet: big ? Math.max(5, Math.round(lv.jet * .6)) : lv.jet, plume: lv.pl, air: q.air.plasma > .01 ? lv.air : Math.ceil(lv.air * .45) }, jit: [0, 0, 0, 0], floor: c.floor };
      if (aw) this.air.draw(f, who, q.air, open, c.studio ? [.95, .95, .94] : mix3(e.h.map(() => (e.h[0] + e.h[1] + e.h[2]) / 3), e.s.map(x => x * .34), .55));
      if (aw) {   // the air is smoothed before the flames are laid over it: they keep their edges
        gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(this.none); const u = this.soft.use(); gl.uniform2f(u.uNF, c.n, c.f); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, t.dep); gl.uniform1i(u.uDepth, 1); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u.uS, 0); gl.uniform4fv(u.uMap, map(.01));
        for (const [src, dst, dx, dy] of [[g.fx, g.fz, 1 / g.fw, 0], [g.fy, g.ff, 0, 1 / g.fh]]) { gl.bindFramebuffer(gl.FRAMEBUFFER, dst); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform2f(u.uD, dx, dy); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      }
      if (lit) this.flame.draw(f, Object.keys(KIND).map(k => ({ name: k, ...KIND[k], gain: big ? 1 : 1 + .9 * air })), pl);
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(this.none); const u = this.glow.use(); gl.activeTexture(gl.TEXTURE0); gl.uniform1i(u.uS, 0);
      const blur = (src, dst, w, h, dx, dy, d) => { gl.bindFramebuffer(gl.FRAMEBUFFER, dst); gl.viewport(0, 0, w, h); cut(d); gl.bindTexture(gl.TEXTURE_2D, src); gl.uniform2f(u.uD, dx, dy); gl.drawArrays(gl.TRIANGLES, 0, 3); };
      blur(g.fx, g.fb[0], g.bw, g.bh, 1.2 / g.bw, 0, 8); blur(g.b[0], g.fb[1], g.bw, g.bh, 0, 1.2 / g.bh, 8); blur(g.b[1], g.fc[0], g.cw, g.ch, 1.3 / g.cw, 0, 24); blur(g.c[0], g.fc[1], g.cw, g.ch, 0, 1.3 / g.ch, 24);
    }
    // everything together, into the page's picture
    const k = 1 / sc; gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(vx, vy, vw, vh); gl.enable(gl.SCISSOR_TEST); const only = (R, i = 2) => { const x0 = R.x > 0 ? Math.ceil((R.x + i) * k) : 0, y0 = R.y > 0 ? Math.ceil((R.y + i) * k) : 0, x1 = R.x + R.w < full.w ? Math.floor((R.x + R.w - i) * k) : vw, y1 = R.y + R.h < full.h ? Math.floor((R.y + R.h - i) * k) : vh; gl.scissor(vx + x0, vy + y0, Math.max(0, x1 - x0), Math.max(0, y1 - y0)); };
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(this.none); const u = this.comp.use(); [[u.uScene, t.col], [u.uDepth, t.dep], [u.uFx, g ? g.fx : t.col], [u.uB1, g ? g.b[1] : t.col], [u.uB2, g ? g.c[1] : t.col]].forEach(([l, x], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, x); gl.uniform1i(l, i); });
    gl.uniformMatrix4fv(u.uIVP, false, IVP); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uCam, cam); if (g) gl.uniform2f(u.uFR, g.fw, g.fh); gl.uniform4fv(u.uMap, map(0)); gl.uniform2f(u.uEnd, (Math.min(t.w, full.w - O[0]) - .5) / t.w, (Math.min(t.h, full.h - O[1]) - .5) / t.h); gl.uniform2f(u.uNF, c.n, c.f); gl.uniform2f(u.uPx, 1 / t.w, 1 / t.h); gl.uniform1f(u.uFade, c.fade); gl.uniform1f(u.uPaper, c.paper ? 1 : 0); gl.uniform1f(u.uFxOn, fxOn ? 1 : 0); gl.uniform1f(u.uGas, 0); if (Rs) { only(Rs); gl.drawArrays(gl.TRIANGLES, 0, 3); } if (g) { only(R); gl.uniform1f(u.uGas, 1); gl.depthMask(false); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthMask(true); }
    gl.bindVertexArray(null); gl.depthFunc(gl.LESS); gl.activeTexture(gl.TEXTURE0); if (c.scissor) gl.scissor(vx, vy, vw, vh); else gl.disable(gl.SCISSOR_TEST);
  }
  /** the part of the picture some boxes cover, in its own pixels; null when none of it shows */
  rect(boxes, VP, t, pad) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, all = false; for (const [a, b] of boxes) for (let i = 0; i < 8; i++) { const p = [i & 1 ? b[0] : a[0], i & 2 ? b[1] : a[1], i & 4 ? b[2] : a[2]], w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15]; if (w < .3) { all = true; continue; } const x = ((VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12]) / w * .5 + .5) * t.w, y = ((VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13]) / w * .5 + .5) * t.h; x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    if (all) return { x: 0, y: 0, w: t.w, h: t.h }; x0 = Math.max(0, Math.floor(x0 - pad)); y0 = Math.max(0, Math.floor(y0 - pad)); x1 = Math.min(t.w, Math.ceil(x1 + pad)); y1 = Math.min(t.h, Math.ceil(y1 + pad)); return x1 > x0 && y1 > y0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  }
  dispose() { this.gone = true; const gl = this.gl; this.solid.clear(); for (const t of this.gas.values()) this.free(t); this.gas.clear(); this.eng.dispose(); this.body.dispose(); this.ship.dispose(); this.boost.dispose(); this.flame.dispose(); this.air.dispose(); this.smoke.dispose(); gl.deleteProgram(this.comp.p); gl.deleteProgram(this.glow.p); gl.deleteProgram(this.soft.p); gl.deleteTexture(this.noise); gl.deleteTexture(this.sd); gl.deleteFramebuffer(this.sf); gl.deleteVertexArray(this.none); }
}
const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };   // in full precision: the parts are far apart in size

/** soft noise that repeats, 32 points a side, in half floats: with 8 bits the light on a cloud shows steps */
export function noise3(gl) {
  const n = 32, d = new Float32Array(n ** 3), raw = new Float32Array(n ** 3); let s = 7, lo = 9, hi = -9; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, g = o => { const m = Array.from({ length: o ** 3 }, rnd); return (x, y, z) => { const X = x * o / n, Y = y * o / n, Z = z * o / n, a = Math.floor(X), b = Math.floor(Y), c = Math.floor(Z), f = t => t * t * (3 - 2 * t), u = f(X - a), v = f(Y - b), w = f(Z - c), q = (i, j, k) => m[((a + i) % o) + ((b + j) % o) * o + ((c + k) % o) * o * o], l = (p, r, t) => p + (r - p) * t; return l(l(l(q(0, 0, 0), q(1, 0, 0), u), l(q(0, 1, 0), q(1, 1, 0), u), v), l(l(q(0, 0, 1), q(1, 0, 1), u), l(q(0, 1, 1), q(1, 1, 1), u), v), w); }; }, A = g(4), B = g(8), C = g(16);
  for (let z = 0, i = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++, i++) { const v = raw[i] = A(x, y, z) * .5 + B(x, y, z) * .32 + C(x, y, z) * .18; lo = Math.min(lo, v); hi = Math.max(hi, v); } raw.forEach((v, i) => { d[i] = (v - lo) / (hi - lo); });
  const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_3D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage3D(gl.TEXTURE_3D, 0, gl.R16F, n, n, n, 0, gl.RED, gl.FLOAT, d); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.generateMipmap(gl.TEXTURE_3D); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); return t;
}
