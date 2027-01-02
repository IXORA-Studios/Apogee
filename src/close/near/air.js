// What the air does round a craft, drawn into the same half-size picture as the flames:
//  vapour: near the speed of sound in damp air a collar of fog stands behind the shoulders, and threads leave the tips
//  plasma: on the way home the air in front glows. A thin bright layer lies on the side that meets it, leaves at the edges
//          and trails off downwind. White-pink high up, violet lower, a last orange thread, gone by about 46 km (read off Flight 16's webcast)
import { program } from './gl.js';
import { COMMON, PVS } from './flame.js';
const FS = COMMON + `
in vec3 vW; out vec4 o; uniform vec3 uMin, uMax, uFlow, uC1, uC2, uC3, uFog; uniform vec4 uA;   // uFlow: which way the air goes past; uA: plasma, vapour, height of the craft, how open its flaps are
uniform float uShip;
float hull(float y){ return y < 38.4 ? 4.5 : 4.5*sqrt(max(0., 1. - pow((y - 38.4)/(uA.z - 38.2), 2.))); }
float half_(float y){   // how wide the craft is at height y, flaps included
  float r = hull(y);
  if (uShip < .5) return y > 0. && y < uA.z ? 4.5 : 0.;
  float a = smoothstep(-.6, 1.2, y)*smoothstep(14.5, 9.5, y)*3.7*uA.w, f = smoothstep(38.2, 40., y)*smoothstep(48.5, 44., y)*3.6*uA.w;
  return r*step(-.3, y)*step(y, uA.z) + max(a, f); }
// where in a step to look: 16 places, one for each pixel of a 4 by 4 square. SOFT below takes the mean of exactly such a square, so what is
// left is as smooth as 16 times the steps, and no grain or pattern stays in the picture
float order(ivec2 p){ int x = p.x & 3, y = p.y & 3, d = x ^ y; return (float(((d & 1) << 3) | ((y & 1) << 2) | (d & 2) | (y >> 1)) + .5)/16.; }
void main(){
  vec3 rd = normalize(vW - uCam), iv = 1./rd, a = (uMin - uCam)*iv, b = (uMax - uCam)*iv, lo = min(a, b), hi = max(a, b); float t0 = max(max(lo.x, lo.y), max(lo.z, 0.)), t1 = min(min(min(hi.x, hi.y), hi.z), reach(rd)); if (t1 <= t0) discard;
  float N = uSteps, dt = (t1 - t0)/N, j = order(ivec2(gl_FragCoord.xy)); vec3 acc = vec3(0.); float cov = 0.;
  for (float i = 0.; i < 40.; i++) { if (i >= N) break;
    vec3 p = uCam + rd*(t0 + (i + j)*dt);
    if (uA.x > 0.) {
      float s = max(p.z + .6, 0.), y0 = p.y - s*uFlow.y/max(uFlow.z, .25), w = half_(y0), ww = half_(p.y); if (max(w, ww) > .1) {
        float nz = texture(uNoise, vec3(p.x*.10, y0*.13, s*.022 - uTime*.9)).r, nf = texture(uNoise, vec3(p.x*.33, y0*.45, s*.05 - uTime*2.7)).r, n = nz*.6 + nf*.4;
        // the layer on the windward side: thickest at the middle, pressed thin at the edge
        float hr = hull(p.y), dz = -p.z - sqrt(max(0., hr*hr - min(p.x*p.x, hr*hr))), side = max(abs(p.x) - ww, 0.), lay = dz > -1.2 && ww > .1 ? exp(-max(dz, 0.)/.42 - side*side*2.2)*smoothstep(-1.2, 0., dz) : 0., halo = ww > .1 ? exp(-max(dz, 0.)/2.2 - side*.8)*smoothstep(-2., 0., dz)*.07*(.5 + n) : 0.;
        // what leaves at the edges and trails away with the wind, breaking up as it goes
        float ln = 7. + 26.*texture(uNoise, vec3(y0*.09, .3, uTime*.35)).r, gone = smoothstep(46., 22., s), sp = .30 + s*.055, e = abs(p.x) - (w + s*.035), sheet = exp(-e*e/(sp*sp))*exp(-s/ln)*gone*smoothstep(0., .8, s)*step(.1, w)*(.30/sp), fill = smoothstep(.6, -2.5, e)*exp(-s/(ln*.7))*gone*.030*step(.1, w)*smoothstep(2., 6., s);
        float d1 = lay*(.75 + .5*n), d2 = (sheet*1.5 + fill)*smoothstep(.22, .80, n + .25*exp(-s/5.)), root = exp(-pow((y0 - 7.)/7., 2.)) + exp(-pow((y0 - 43.)/5., 2.));
        vec3 em = uC1*d1*.62 + mix(uC1, uC2, clamp(s/7., 0., 1.))*d2*(.34 + .55*root) + uC2*halo + uC3*sheet*root*smoothstep(.45, .85, nf)*1.4; acc += em*uA.x*dt; cov += dot(em, vec3(.33))*uA.x*dt*.35; } }
    if (uA.y > 0.) {   // the collar: sharp in front, ragged behind, at the shoulder of the nose, the forward flaps and (on the booster) the fins
      float r = length(p.xz), R = uShip > .5 ? half_(min(p.y, 38.)) : 4.5; float y1 = uShip > .5 ? 38. : 62.; float d = 0.;
      for (int k = 0; k < 2; k++) { float yk = k == 0 ? y1 : (uShip > .5 ? 12.5 : 34.), h = yk - p.y, wd = 4.6 + h*.42, n = texture(uNoise, vec3(p.x*.07, p.y*.05 + uTime*1.6, p.z*.07)).r*.6 + texture(uNoise, vec3(p.x*.21, p.y*.12 + uTime*3.1, p.z*.21)).r*.4;
        d += smoothstep(-.4, .8, h)*exp(-max(h, 0.)/7.)*smoothstep(wd + 1.4, wd - .8, r + (n - .5)*4.5)*(k == 0 ? 1. : .6); }
      cov += d*uA.y*dt*.13; acc += uFog*d*uA.y*dt*.13*exp(-cov*.4); }
  }
  o = vec4(acc, 1. - exp(-cov)); if (o.a < .002 && max(acc.r, acc.b) < .002) discard;
}`;
/** the mean over a 4 by 4 square, one direction at a time (a half, three whole and a half point: any four in a row weigh the same), kept to points at the same depth */
export const SOFT = `in vec2 vQ; out vec4 o; uniform sampler2D uS, uDepth; uniform vec2 uD, uNF, uEnd; uniform vec4 uMap;   // uEnd: the last point still in view; uMap: from here to the same place in the depth
float lin(float z){ return uNF.x*uNF.y/(uNF.y - z*(uNF.y - uNF.x)); }
void main(){ float z = lin(texture(uDepth, vQ*uMap.xy + uMap.zw).r), W = 0.; vec4 c = vec4(0.);
  for (int i = -2; i <= 2; i++) { vec2 q = min(vQ + uD*float(i), uEnd); float e = (lin(texture(uDepth, q*uMap.xy + uMap.zw).r) - z)/2.2, w = (abs(i) == 2 ? .5 : 1.)/(1. + e*e) + 1e-4; c += textureLod(uS, q, 0.)*w; W += w; }
  o = c/W; }`;
const mix = (a, b, k) => a.map((x, i) => x + (b[i] - x) * k), ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** the plasma's three colours at `h` km: the layer, the trail, the hot threads */
export function plasmaColour(h) {
  const hi = [[1, .80, .90], [1, .36, .74], [1, .55, .30]], mid = [[.93, .70, 1], [.62, .30, 1], [1, .48, .20]], lo = [[1, .60, .34], [1, .36, .10], [1, .40, .12]], a = ss(66, 78, h), b = ss(56, 63, h);
  return [0, 1, 2].map(i => mix(lo[i], mix(mid[i], hi[i], a), b));
}
export class Air {
  constructor(gl, flame) { this.gl = gl; this.flame = flame; this.p = program(gl, PVS, FS, 'air'); }
  /** the room it takes: { min, max }, or null when there is nothing to see */
  room(who, a) {
    if (a.plasma < .004 && a.vapour < .01) return null; const H = who === 'ship' ? 52 : 71;
    if (a.plasma >= .004) { const L = 46, k = a.flow[1] / Math.max(a.flow[2], .25); return { min: [-13, Math.min(-3, -3 + L * k), -9], max: [13, H + Math.max(2, L * k), L] }; }
    return { min: [-15, who === 'ship' ? -6 : 8, -15], max: [15, who === 'ship' ? 40 : 64, 15] };
  }
  draw(f, who, a, open, fog) {
    const r = this.room(who, a); if (!r) return; const gl = this.gl, u = this.p.use(), H = who === 'ship' ? 52.1 : 71, c = plasmaColour(a.h);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, f.depth); gl.uniform1i(u.uDepth, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, f.noise); gl.uniform1i(u.uNoise, 1); gl.uniformMatrix4fv(u.uVP, false, f.VP); gl.uniformMatrix4fv(u.uIVP, false, f.IVP); gl.uniform3fv(u.uCam, f.cam); gl.uniform1f(u.uTime, f.t); gl.uniform1f(u.uSteps, f.steps.air); gl.uniform2fv(u.uRes, f.res); gl.uniform4fv(u.uJit, f.jit); gl.uniform2fv(u.uOrg, f.org); gl.uniform4fv(u.uMap, f.map);
    gl.uniform3fv(u.uMin, r.min); gl.uniform3fv(u.uMax, r.max); gl.uniform3fv(u.uFlow, a.flow); gl.uniform3fv(u.uC1, c[0]); gl.uniform3fv(u.uC2, c[1]); gl.uniform3fv(u.uC3, c[2]); gl.uniform3fv(u.uFog, fog); gl.uniform4f(u.uA, a.plasma, a.vapour, H, open); gl.uniform1f(u.uShip, who === 'ship' ? 1 : 0);
    gl.bindVertexArray(this.vao = this.vao || this.flame.box(this.p)); gl.drawElements(gl.TRIANGLES, 36, gl.UNSIGNED_BYTE, 0); gl.bindVertexArray(null); gl.disable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
  }
  dispose() { this.gl.deleteVertexArray(this.vao || null); this.gl.deleteProgram(this.p.p); }
}
