// Smoke, steam and vented gas: soft round clouds that always face the camera, lit by the Sun and by the fire under them, fading where they
// meet the ground. Where each cloud is follows from the moment alone, so the picture can be scrubbed both ways.
import { program, V } from './gl.js';
const VS = `in vec4 aC, aE, aF; uniform mat4 uVP; uniform vec3 uR, uU; out vec2 vQ; flat out vec4 vE, vF;   // aC: centre and radius · aE: density, seed, height over the ground, radius (m) · aF: where the fire is, how bright
void main(){ vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1))*2. - 1.; vQ = q; vE = aE; vF = aF; gl_Position = uVP*vec4(aC.xyz + (uR*q.x + uU*q.y)*aC.w, 1.); }`;
const FS = `in vec2 vQ; flat in vec4 vE, vF; out vec4 o; uniform sampler3D uNoise; uniform vec3 uSun, uLit, uShade, uFire; uniform vec2 uUp;   // uSun: seen from the camera; uUp: how much a step right or up in the picture climbs
void main(){ float d2 = dot(vQ, vQ); if (d2 > 1.) discard; float h = vE.z + vE.w*dot(vQ, uUp), gr = smoothstep(0., .42, h/vE.w); if (gr <= 0.) discard;
  vec3 s = vec3(vQ*.62, vE.y); float n = texture(uNoise, s*.42).r*.66 + texture(uNoise, s*1.15 + .37).r*.34, k = 1. - d2, dens = smoothstep(.0, .66, k*1.25 - (1. - n)*.88 + .14); float a = vE.x*dens*gr; if (a < .003) discard;
  vec2 st = uSun.xy*.20; vec3 s2 = vec3((vQ + st)*.62, vE.y); float n2 = texture(uNoise, s2*.42).r*.66 + texture(uNoise, s2*1.15 + .37).r*.34; vec3 N = normalize(vec3(vQ, sqrt(k) + .25));
  float l = clamp(.46 + .42*dot(N, uSun) + (n - n2)*1.5, 0., 1.), f = vF.w*pow(clamp(dot(N, vF.xyz)*.5 + .5, 0., 1.), 2.)*(.55 + .6*n);
  vec3 c = mix(uShade, uLit, l) + uFire*f; float m = max(c.r, max(c.g, c.b)); if (m > 1.) c = mix(c/m, vec3(1.), min(.7, (m - 1.)*.45)); o = vec4(c*a, a); }`;
const rnd = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); }, cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

/** the cloud at the pad `t` seconds from liftoff. The engines light 3 s before: it rolls out along the ground, climbs at its edges, then thins out downwind. Rows: [x, y, z, radius, density, seed] in the pad's metres, y from the ground */
export function padCloud(t, n = 96) {
  const out = []; if (t < -3 || t > 130) return out;
  for (let i = 0; i < n; i++) {
    const col = i < n * .22, a = i * 2.39996 + rnd(i, 1) * .6, age = t + 2.7 - rnd(i, 2) * (col ? 10 : 7); if (age <= 0) continue; const v = col ? 4 + rnd(i, 3) * 6 : 7 + rnd(i, 3) ** 1.6 * 37, far = v * 7 * (1 - Math.exp(-age / 6)), wind = 1.6 * Math.max(0, age - 6), r = (col ? 9 : 8) + rnd(i, 5) * 8 + 8.6 * Math.sqrt(age) + far * .09, roll = 1 - Math.exp(-age / 5);
    out.push([Math.cos(a) * far * 1.25 + wind, r * .34 + (col ? 7 + rnd(i, 4) * 6 : 1.5 + rnd(i, 4) * 3.2) * Math.pow(age, .72) * roll, Math.sin(a) * far * .85 + 6 + wind * .3, r, cl(age / .9) * (1 - cl(age / 125)) ** 1.4 * .9, rnd(i, 6) * 9 + age * .045]);
  } return out;
}
/** dust and steam thrown up by the engines of a craft coming to the tower, `x` seconds from the catch: it only reaches the ground near the end */
export function catchCloud(x, n = 74) {
  const out = []; if (x < -8 || x > 70) return out;
  for (let i = 0; i < n; i++) { const a = i * 2.39996 + rnd(i, 11) * .7, age = x + 7.5 - rnd(i, 12) * 7; if (age <= 0) continue; const v = 3 + rnd(i, 13) ** 1.4 * 20, far = v * 6 * (1 - Math.exp(-age / 5)), r = 5 + rnd(i, 15) * 5 + 6.4 * Math.sqrt(age), wind = 1.4 * Math.max(0, age - 4); out.push([Math.cos(a) * far * 1.15 + wind, r * .34 + (1.2 + rnd(i, 14) * 2.6) * Math.pow(age, .7), Math.sin(a) * far + 4 + wind * .3, r, cl(age / 1.4) * (1 - cl(age / 72)) ** 1.6 * .4, rnd(i, 16) * 9 + age * .05]); }
  return out;
}
/** cold gas breathing out of a fuelled stack: thin white wisps that sink along the steel. k: how much; heights in the craft's metres */
export function breath(t, k, who, n = 66) {
  const out = []; if (k < .02) return out; const at = who === 'ship' ? [[150, 30, 4.6], [205, 12, 4.6]] : [[165, 60, 4.6], [30, 38, 4.6], [200, 14, 4.6]];
  for (let i = 0; i < n; i++) { const [deg, y, R] = at[i % at.length], life = 5.2, f = (t / life + (i + rnd(i, 22) * .7) / n) % 1, u = (f + 1) % 1, age = u * life, d = (deg + (rnd(i, 23) - .5) * 8) * Math.PI / 180, o = R + .4 + age * 1.1, r = .5 + age * .92; out.push([Math.sin(d) * o + age * age * .28, y - age * 2.1 + (rnd(i, 24) - .5) * .8, -Math.cos(d) * o, r, k * .15 * Math.sin(Math.PI * Math.min(1, u * 1.02)), rnd(i, 25) * 9 + age * .16]); }
  return out;
}
/** the vent on the ship's bare side shortly before it turns upright: a white jet blown up past the hull by the fall */
export function vent(t, k, n = 54) {
  const out = []; if (k < .02) return out;
  for (let i = 0; i < n; i++) { const u = ((t / 1.1 + (i + rnd(i, 31) * .8) / n) % 1 + 1) % 1, age = u * 1.1, up = 6 * age + 48 * age * age; out.push([(rnd(i, 32) - .5) * (1 + 7 * age), 36 + (rnd(i, 33) - .5) * (1 + 9 * age) - 3 * age, 4.7 + up, .6 + 7 * age, k * .34 * Math.sin(Math.PI * Math.min(1, u * 1.05)), rnd(i, 34) * 9 + age * .5]); }
  return out;
}

export class Smoke {
  constructor(gl, noise) { this.gl = gl; this.noise = noise; this.p = program(gl, VS, FS, 'smoke'); }
  /** rows in some frame { p (less the eye), X, Y, Z } of metres; M: a metre in the world; up: the world's up; ground: the ground's height in that frame, or null; fires: [[x, y, z, strength], …] in the same frame */
  /** split: { d, far }: only the clouds farther from the eye than d, or only the nearer ones */
  draw(rows, fr, M, VP, cam, look, ground, fires = [], split = null) {
    if (!rows.length) return; const gl = this.gl, W = 12, out = rows.map(q => { const w = [0, 1, 2].map(k => fr.p[k] + (fr.X[k] * q[0] + fr.Y[k] * q[1] + fr.Z[k] * q[2]) * M); let f = [0, 0, 0], s = 0; for (const e of fires) { const d = [e[0] - q[0], e[1] - q[1], e[2] - q[2]], l = Math.hypot(...d), k = e[3] / (1 + (l / 34) ** 2); f = V.add(f, V.mul(d, k / Math.max(l, 1))); s += k; } const wd = [0, 1, 2].map(k => fr.X[k] * f[0] + fr.Y[k] * f[1] + fr.Z[k] * f[2]), n = V.nrm(wd); return { d: Math.hypot(...w), v: [...w, q[3] * M, q[4], q[5], ground == null ? 1e4 : q[1] - ground, q[3], V.dot(n, cam.x), V.dot(n, cam.y), V.dot(n, cam.z), Math.min(2.2, s)] }; }).filter(r => !split || (r.d > split.d) === split.far).sort((a, b) => b.d - a.d); if (!out.length) return; const D = new Float32Array(out.length * W); out.forEach((r, i) => D.set(r.v, i * W));
    const u = this.p.use(); if (!this.vao) { this.vao = gl.createVertexArray(); this.buf = gl.createBuffer(); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); ['aC', 'aE', 'aF'].forEach((n, i) => { const l = gl.getAttribLocation(this.p.p, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, W * 4, i * 16); gl.vertexAttribDivisor(l, 1); }); }
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, D, gl.DYNAMIC_DRAW); gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_3D, this.noise); gl.uniform1i(u.uNoise, 8);
    gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform3fv(u.uR, cam.x); gl.uniform3fv(u.uU, cam.y); gl.uniform3f(u.uSun, V.dot(look.sun, cam.x), V.dot(look.sun, cam.y), V.dot(look.sun, cam.z)); gl.uniform3fv(u.uLit, look.lit); gl.uniform3fv(u.uShade, look.shade); gl.uniform3fv(u.uFire, look.fire || [1, .50, .20]); gl.uniform2f(u.uUp, V.dot(cam.x, look.up), V.dot(cam.y, look.up));
    gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.CULL_FACE); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, out.length); gl.depthMask(true); gl.bindVertexArray(null);
  }
  dispose() { const gl = this.gl; if (this.vao) { gl.deleteVertexArray(this.vao); gl.deleteBuffer(this.buf); } gl.deleteProgram(this.p.p); }
}
