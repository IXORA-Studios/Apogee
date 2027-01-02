// The flames, in two parts drawn into a half-size picture:
//  1. a jet for each engine, following its tilt and throttle: the gas, its shock diamonds and the burning edge
//  2. one shared plume further down, where the jets have merged
// Both stop at whatever stands in front of them (they read the depth picture). They only depend on what the engines do now.
import { program } from './gl.js';
export const COMMON = `
uniform sampler2D uDepth; uniform mat4 uIVP; uniform vec3 uCam; uniform float uAirP, uTime, uSteps; uniform vec2 uRes; uniform sampler3D uNoise; uniform vec4 uJit, uMap; uniform vec2 uOrg; uniform float uFloor;   // uFloor: how high the ground is here. The target holds the part of the picture that begins at uOrg; uMap finds a place of the picture in the depth
float reach(vec3 rd){ vec2 q = (gl_FragCoord.xy + uOrg)/uRes; float z = texture(uDepth, q*uMap.xy + uMap.zw).r; if (z >= 1.) return 1e6; vec4 p = uIVP*vec4(vec3(q, z)*2. - 1., 1.); return dot(p.xyz/p.w - uCam, rd); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056, .00583715)))); }`;
const JVS = `
in vec3 aP; in vec4 iA, iB; uniform mat4 uVP; uniform float uPivot, uR, uAirP, uLen, uThroat; out vec3 vL; flat out vec3 vO, vX, vY, vZ; flat out vec3 vT; flat out vec4 vG;
void main(){
  vec3 y = normalize(vec3(-iB.x, 1., -iB.y)), x = normalize(vec3(1., iB.x, 0.)), z = cross(x, y); vX = x; vY = y; vZ = z;
  vO = iA.xyz + vec3(0., uPivot, 0.) - y*uPivot; vT = vec3(iB.z, iA.w, floor(iB.w)/32.);   // vO: the middle of the exit
  float p = iB.z*.72/max(uAirP, .0004), k = clamp(p, .2, 400.);            // gas pressure at the exit against the air outside
  float lam = uR*(1.55 + 2.05*sqrt(min(k, 9.))), open = smoothstep(1.4, 60., k), sp = mix(.012, .95, open), len = uLen*mix(1., .55, open)*(.35 + .65*iB.z);
  vG = vec4(k, lam, sp, len);
  float w = uR*(1.35 + .5*min(k, 3.)) + len*sp*1.15; vec3 l = vec3((aP.x*2. - 1.)*w, mix(uThroat, -len, aP.y), (aP.z*2. - 1.)*w); vL = l;
  gl_Position = iB.z < .015 && iB.w < 1. ? vec4(2., 2., 2., 1.) : uVP*vec4(vO + x*l.x + y*l.y + z*l.z, 1.);
}`;
const JFS = COMMON + `
in vec3 vL; flat in vec3 vO, vX, vY, vZ; flat in vec3 vT; flat in vec4 vG; out vec4 o; uniform float uR, uThroat, uOne;
void main(){
  vec3 w = vO + vX*vL.x + vY*vL.y + vZ*vL.z, rdw = normalize(w - uCam), c = uCam - vO; vec3 ro = vec3(dot(c, vX), dot(c, vY), dot(c, vZ)), rd = vec3(dot(rdw, vX), dot(rdw, vY), dot(rdw, vZ));
  float k = vG.x, lam = vG.y, sp = vG.z, len = vG.w, thr = vT.x, R = uR, air = uAirP;
  // the part of the ray inside a cone round the jet
  float wide = R*(1.3 + .5*min(k, 3.)), g = sp*1.15; float ry = wide - g*ro.y, a = rd.x*rd.x + rd.z*rd.z - g*g*rd.y*rd.y, b = ro.x*rd.x + ro.z*rd.z + g*rd.y*ry, cc = ro.x*ro.x + ro.z*ro.z - ry*ry, ds = b*b - a*cc;
  float t0 = 0., t1 = 1e5; vec2 sl = vec2((uThroat - ro.y)/rd.y, (-len - ro.y)/rd.y); t0 = max(t0, min(sl.x, sl.y)); t1 = min(t1, max(sl.x, sl.y));
  if (a > 1e-5) { if (ds <= 0.) discard; float s = sqrt(ds); t0 = max(t0, (-b - s)/a); t1 = min(t1, (-b + s)/a); }
  t1 = min(t1, reach(rdw)); if (t1 <= t0) discard;
  float N = uSteps, dt = (t1 - t0)/N, j = fract(ign(gl_FragCoord.xy + uOrg) + uJit.x); vec3 acc = vec3(0.); float cov = 0.;
  float cell = min(k, 9.), over = clamp(k - 1., -.5, 3.), dia = smoothstep(.004, .06, air)*(1. - .55*smoothstep(3., 40., k));
  for (float i = 0.; i < 24.; i++) { if (i >= N) break;
    vec3 p = ro + rd*(t0 + (i + j)*dt); float z = -p.y, r = length(p.xz);
    if (vO.y + vX.y*p.x + vY.y*p.y + vZ.y*p.z < uFloor) break;
    if (z < 0.) { float f = clamp(-z/uThroat, 0., 1.), rn = R*mix(.97, .24, pow(f, 1.4)); if (r > rn) continue; float h = pow(f, 3.); acc += dt*thr*(vec3(.34, .24, .62)*.20 + vec3(1., .80, .70)*7.*h)*(1. - .5*r/rn); continue; }
    float s = z/lam, n = floor(s + .38), age = exp(-z/(lam*6.5)), wave = sin(3.14159*fract(s))*exp(-s*.22);
    float rb = R*(1. + over*.20*wave) + z*sp*(1. - .25*exp(-z/(R*8.))), q = r/rb; if (q > 1.35) continue;
    float fill = exp(-z/(len*.42)), thin = R*R/(rb*rb);
    // the gas itself: pale violet, nearly see-through
    vec3 e = vec3(.50, .38, 1.)*.17*fill*thin*smoothstep(1.05, .55, q);
    // shock diamonds: a disk of hot gas across the jet, bright at once, fading behind it; faint lines run in towards it
    float zd = (s + .38 - n), up = smoothstep(0., .20, zd), dn = 1. - smoothstep(.16, .56, zd), wd = mix(.30, 1., up)*(.12 + .88*dn), rad = R*(.62 - .045*n)*(1. - .30*min(over, 1.)); float am = pow(.82, n - 1.)*dia*step(.5, n);
    float core = exp(-pow(r/max(rad*wd, .02), 2.)*1.3)*smoothstep(0., .05, zd)*exp(-zd*2.9); e += mix(vec3(1., .52, .50), vec3(1., .86, .92), core)*3.4*core*am;
    float inw = fract(s + .38), line = exp(-pow((r - mix(rb*.96, rad*.75, inw))/(R*.07), 2.)); e += vec3(.75, .52, 1.)*.34*line*am*smoothstep(0., .5, inw);
    // the edge, where left-over methane meets air and burns orange in flecks
    float nz = texture(uNoise, vec3(p.x*.55, z*.085 - uTime*2.6, p.z*.55) + vT.y).r, nf = texture(uNoise, vec3(p.x*1.9, z*.30 - uTime*7.5, p.z*1.9) + vT.y*2.).r;
    float ed = smoothstep(.55, .98, q)*smoothstep(1.32, 1.0, q)*smoothstep(.50, .78, nz*.55 + nf*.55)*smoothstep(1.5*R, 14.*R, z)*exp(-z/(len*.55))*air; e += vec3(1., .42, .11)*1.35*ed;
    // in thin air: a wide faint fan, brightest at the exit
    e += vec3(.46, .42, 1.)*.62*thin*sqrt(thin)*smoothstep(1.1, .2, q)*smoothstep(4., 40., k);
    e *= thr;
    // the last flare after shutdown: leftover methane burning lazily under the bell
    if (vT.z > 0.) { float ln = R*(3.5 + 7.*vT.z), n0 = texture(uNoise, vec3(p.x*.42, z*.16 - uTime*.9, p.z*.42) + vT.y*3.).r, qq = r/(R*(1. + .9*z/ln)); e += vec3(1., .40, .09)*2.6*vT.z*smoothstep(1.05, .2, qq + (n0 - .5)*1.3)*smoothstep(1.15, .1, z/ln + (n0 - .5)*.7)*smoothstep(0., R*.5, z); }
    acc += e*dt; cov += (e.r + e.g + e.b)*dt;
  }
  o = vec4(acc*uOne, 1. - exp(-cov*1.1));
}`;
export const PVS = 'in vec3 aP; uniform mat4 uVP; uniform vec3 uMin, uMax; out vec3 vW; void main(){ vW = mix(uMin, uMax, aP); gl_Position = uVP*vec4(vW, 1.); }';
const PFS = COMMON + `
in vec3 vW; out vec4 o; uniform vec3 uMin, uMax, uAx; uniform vec4 uC; // uC: ring size, share of full power, length, how open
uniform float uTop;
void main(){
  vec3 rd = normalize(vW - uCam), iv = 1./rd, a = (uMin - uCam)*iv, b = (uMax - uCam)*iv, lo = min(a, b), hi = max(a, b); float t0 = max(max(lo.x, lo.y), max(lo.z, 0.)), t1 = min(min(min(hi.x, hi.y), hi.z), reach(rd)); if (t1 <= t0) discard;
  float N = uSteps, dt = (t1 - t0)/N, j = fract(ign(gl_FragCoord.xy + uOrg + 7.) + uJit.y), air = uAirP; vec3 acc = vec3(0.); float cov = 0.;
  for (float i = 0.; i < 32.; i++) { if (i >= N) break;
    vec3 p = uCam + rd*(t0 + (i + j)*dt); float z = uTop - p.y; if (z < 0. || p.y < uFloor) continue; vec2 c = p.xz - uAx.xz*z; float r = length(c), Rz = uC.x*(1. - .22*air*smoothstep(0., 18., z)) + z*uC.w, q = r/Rz; if (q > 1.5) continue;
    float big = texture(uNoise, vec3(p.x*.050, z*.017 - uTime*.72, p.z*.050)).r, mid = texture(uNoise, vec3(p.x*.16, z*.050 - uTime*1.75, p.z*.16)).r, grow = smoothstep(-4., 34., z)*air;
    float ed = q + (big - .5)*1.55*grow + (mid - .5)*.85*grow, body = smoothstep(1.10, .30, ed), fall = exp(-z/uC.z)*smoothstep(0., mix(1., 7., air), z)*smoothstep(1., .55, z/(uTop - uMin.y));
    float d = body*fall*uC.y, hot = clamp(body*1.25 - z/(uC.z*2.6) - (1. - mid)*.55*grow - (1. - big)*.25*grow, 0., 1.);
    // a big cluster at low level burns white-orange; high up the same gas is a faint violet veil
    vec3 fire = mix(vec3(1., .26, .05), mix(vec3(1., .55, .22), vec3(1., .86, .66), smoothstep(.45, 1., hot)), smoothstep(.0, .6, hot)), veil = vec3(.42, .38, 1.)*mix(.6, 1., hot);
    float dd = pow(.5 + .5*cos(6.28318*(z - uC.x*1.1)/(uC.x*3.3)), 5.)*exp(-z/(uC.x*8.))*smoothstep(1., .1, q)*air*air;
    vec3 e = mix(veil*.075*uC.x/max(Rz, .1), fire*.20*(1. + dd*1.7)*(.35 + hot), smoothstep(.0, .35, air)); acc += e*d*dt; cov += d*dt*mix(.012, .12, air); }
  o = vec4(acc, 1. - exp(-cov));
}`;
export class Flame {
  constructor(gl, eng) {
    this.gl = gl; this.eng = eng; this.j = program(gl, JVS, JFS, 'jet'); this.p = program(gl, PVS, PFS, 'plume');
    const C = [], I = []; for (let i = 0; i < 8; i++) C.push(i & 1, (i >> 1) & 1, (i >> 2) & 1); [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]].forEach(f => I.push(f[0], f[1], f[2], f[0], f[2], f[3]));
    const cb = this.cb = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, cb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(C), gl.STATIC_DRAW); this.ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(I), gl.STATIC_DRAW);
    gl.bindVertexArray(null); this.pv = null; this.jv = {};
  }
  /** the unit box, for a program that marches through one */
  box(prog) { const gl = this.gl, v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, this.cb); const l = gl.getAttribLocation(prog.p, 'aP'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib); gl.bindVertexArray(null); return v; }
  vao(name) { if (this.jv[name]) return this.jv[name]; const gl = this.gl, v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, this.cb); let l = gl.getAttribLocation(this.j.p, 'aP'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 3, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, this.eng.k[name].inst); for (const [n, o] of [['iA', 0], ['iB', 16]]) { l = gl.getAttribLocation(this.j.p, n); if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, o); gl.vertexAttribDivisor(l, 1); } } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib); gl.bindVertexArray(null); return this.jv[name] = v; }
  /** f: { VP, IVP, cam, depth, res, org, map, air, t, noise, steps, jit, floor }; kinds: [{ name, R, throat, len, pivot }]; pl: the shared plume or null */
  draw(f, kinds, pl) {
    const gl = this.gl; gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.CULL_FACE); gl.cullFace(gl.FRONT);
    const com = (u, s) => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, f.depth); gl.uniform1i(u.uDepth, 0); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, f.noise); gl.uniform1i(u.uNoise, 1); gl.uniformMatrix4fv(u.uVP, false, f.VP); gl.uniformMatrix4fv(u.uIVP, false, f.IVP); gl.uniform3fv(u.uCam, f.cam); gl.uniform1f(u.uAirP, f.air); gl.uniform1f(u.uTime, f.t); gl.uniform1f(u.uSteps, s); gl.uniform2fv(u.uRes, f.res); gl.uniform4fv(u.uJit, f.jit); gl.uniform2fv(u.uOrg, f.org); gl.uniform4fv(u.uMap, f.map); gl.uniform1f(u.uFloor, f.floor); };
    if (pl) { const u = this.p.use(); com(u, f.steps.plume); gl.uniform3fv(u.uMin, pl.min); gl.uniform3fv(u.uMax, pl.max); gl.uniform3fv(u.uAx, pl.ax); gl.uniform4fv(u.uC, pl.c); gl.uniform1f(u.uTop, pl.top); gl.bindVertexArray(this.pv = this.pv || this.box(this.p)); gl.drawElements(gl.TRIANGLES, 36, gl.UNSIGNED_BYTE, 0); }
    for (const k of kinds) { const m = this.eng.k[k.name]; if (!m || !m.n) continue; const u = this.j.use(); com(u, f.steps.jet); gl.uniform1f(u.uPivot, k.pivot); gl.uniform1f(u.uR, k.R); gl.uniform1f(u.uThroat, k.throat); gl.uniform1f(u.uLen, k.len); gl.uniform1f(u.uOne, k.gain); gl.bindVertexArray(this.vao(k.name)); gl.drawElementsInstanced(gl.TRIANGLES, 36, gl.UNSIGNED_BYTE, 0, m.n); }
    gl.bindVertexArray(null); gl.disable(gl.CULL_FACE); gl.cullFace(gl.BACK); gl.disable(gl.BLEND); gl.depthMask(true); gl.enable(gl.DEPTH_TEST);
  }
  dispose() { const gl = this.gl; for (const k in this.jv) gl.deleteVertexArray(this.jv[k]); gl.deleteVertexArray(this.pv); gl.deleteBuffer(this.cb); gl.deleteBuffer(this.ib); gl.deleteProgram(this.j.p); gl.deleteProgram(this.p.p); }
}
