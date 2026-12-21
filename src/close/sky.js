// The space round the globe: the stars, and the Sun, the Moon and the planets where they really are right now.
// Drawn behind everything else in the near view. Two looks: SPACE, dark with the stars lit, and PAPER, where the page
// carries on and the stars are fine ink marks. Nothing here moves by itself, so it costs nothing while the view is still.
import { sunAt, moonAt, planetAt, toFixed, gmst, PLANETS, RAD } from '../sky/ephem.js';
import { yup, sub, dot, nrm } from './flight';

const HEAD = '#version 300 es\nprecision highp float;\n';
const FILL_VS = HEAD + 'const vec2 P[3] = vec2[3](vec2(-1.,-1.), vec2(3.,-1.), vec2(-1.,3.)); void main(){ gl_Position = vec4(P[gl_VertexID], 0., 1.); }';
const FILL_FS = HEAD + 'out vec4 o; uniform vec4 uC; void main(){ o = vec4(uC.rgb*uC.a, uC.a); }';
const STAR_VS = HEAD + `in vec2 aP; in vec2 aQ; uniform mat4 uVP; uniform float uG, uDpr, uInk; out vec4 vC;
void main(){ float ra = aP.x*3.14159265 - uG, de = aP.y*1.57079633, m = aQ.x*10.2 - 2., b = aQ.y*2.55 - .4;
  vec4 c = uVP*vec4(cos(de)*cos(ra), sin(de), -cos(de)*sin(ra), 1.); gl_Position = vec4(c.xy, 0., c.w); if (c.w <= 0.) gl_Position = vec4(2.,2.,2.,1.);
  float s = clamp(3.9 - .5*m, 1.25, 4.6); gl_PointSize = s*uDpr;
  float a = clamp(1.2 - .14*m, .32, 1.); vec3 hot = vec3(.74,.83,1.), mid = vec3(1.,.98,.94), cool = vec3(1.,.8,.6);
  vec3 col = b < .4 ? mix(hot, mid, clamp((b + .3)/.7, 0., 1.)) : mix(mid, cool, clamp((b - .4)/1.2, 0., 1.));
  vC = uInk > .5 ? vec4(vec3(.114,.125,.129), a*.7) : vec4(col, a); }`;
const STAR_FS = HEAD + 'in vec4 vC; out vec4 o; uniform float uA; void main(){ float r = length(gl_PointCoord - .5)*2., a = vC.a*uA*smoothstep(1., .45, r); o = vec4(vC.rgb*a, a); }';
const BODY_VS = HEAD + 'uniform mat4 uVP; uniform vec3 uD; uniform float uPt; void main(){ vec4 c = uVP*vec4(uD, 1.); gl_Position = c.w <= 0. ? vec4(2.,2.,2.,1.) : vec4(c.xy, 0., c.w); gl_PointSize = uPt; }';
const BODY_FS = HEAD + `out vec4 o; uniform vec3 uL, uCol; uniform float uK, uA, uInk, uPt, uR;
void main(){ vec2 q = (gl_PointCoord*2. - 1.)*vec2(1.,-1.)*uPt*.5/uR; float r = length(q), aa = 1.5/uR;
  float disc = 1. - smoothstep(1. - aa*.5, 1. + aa*.5, r);
  if (uK > .5) { float g = pow(max(0., 1. - r*uR/(uPt*.5)), 2.6)*.55; vec3 c = uInk > .5 ? vec3(1.,.86,.62) : vec3(1.,.95,.85); float a = max(disc, g*(uInk > .5 ? .8 : 1.))*uA; o = vec4(mix(c, vec3(1.), disc*(uInk > .5 ? .55 : .8))*a, a); if (uInk > .5) { float rim = smoothstep(aa*1.2, 0., abs(r - 1.))*.5*uA; o = mix(o, vec4(vec3(.55,.42,.2)*1., 1.), rim); } return; }
  vec3 n = vec3(q, sqrt(max(0., 1. - r*r))); float l = dot(n, uL), lit = smoothstep(-.06, .22, l);
  vec3 c = uInk > .5 ? mix(vec3(.46,.47,.47), vec3(.985,.978,.96), lit) : uCol*(.05 + .98*lit*(.55 + .45*max(l, 0.)));
  float rim = uInk > .5 ? smoothstep(1. - aa*2., 1., r)*.45 : 0.; o = vec4(mix(c, vec3(.2,.22,.22), rim), 1.)*disc*uA; }`;
const COL = { moon: [.86, .85, .82], mercury: [.72, .68, .64], venus: [.98, .93, .8], mars: [.93, .55, .38], jupiter: [.9, .8, .68], saturn: [.93, .85, .65], uranus: [.68, .88, .92], neptune: [.48, .62, .98], earth: [.5, .72, .98] };
// the smallest a body is drawn, as a radius in CSS pixels: in the ship's sky (true size otherwise), and on the wide views
const MIN = { sun: [4, 9], moon: [3, 3.4], mercury: [1.4, 2.6], venus: [2, 3.6], earth: [0, 4], mars: [1.7, 3], jupiter: [2, 6], saturn: [1.7, 5.2], uranus: [1, 4.2], neptune: [.8, 4.2] };
export const NAMES = { sun: 'Sun', moon: 'Moon', earth: 'Earth', mercury: 'Mercury', venus: 'Venus', mars: 'Mars', jupiter: 'Jupiter', saturn: 'Saturn', uranus: 'Uranus', neptune: 'Neptune' };

/** every body's place now, in the globe's own frame (y-up, Earth-fixed, Earth radii); worked out once a second */
let last = null;
export function bodiesAt(ms) {
  const s = Math.floor(ms / 1000); if (last && last.s === s) return last.B;
  const B = { earth: [0, 0, 0], sun: yup(toFixed(sunAt(ms), ms)), moon: yup(toFixed(moonAt(ms), ms)) };
  for (const k of PLANETS) B[k] = yup(toFixed(planetAt(k, ms), ms));
  last = { s, B }; return B;
}

export class Sky {
  constructor(gl, prog) {
    this.gl = gl; this.pF = prog(FILL_VS, FILL_FS); this.pS = prog(STAR_VS, STAR_FS); this.pB = prog(BODY_VS, BODY_FS); this.n = 0; this.vao0 = gl.createVertexArray();
    fetch('stars.bin').then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then(b => {
      const vao = gl.createVertexArray(), p = this.pS.p; gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, b, gl.STATIC_DRAW);
      const a = gl.getAttribLocation(p, 'aP'), q = gl.getAttribLocation(p, 'aQ'); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.SHORT, true, 6, 0); gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, 2, gl.UNSIGNED_BYTE, true, 6, 4);
      gl.bindVertexArray(null); this.vao = vao; this.n = b.byteLength / 6 | 0; this.onLoad && this.onLoad();
    }).catch(e => console.warn('Apogee: no stars', e));
  }
  px(p, r, v, H, t15) { const d = Math.hypot(...sub(p, v.eye)); return Math.tan(Math.asin(Math.min(.999, r / d))) / t15 * H / 2; }
  /** a body's direction from the eye, distance and radius on screen (px) */
  seen(k, v, H, t15, wide, ms) { const p = sub(bodiesAt(ms)[k], v.eye), d = Math.hypot(...p); return { d, dir: p.map(x => x / d), px: Math.max(MIN[k][wide ? 1 : 0], Math.tan(Math.asin(Math.min(.999, RAD[k] / d))) / t15 * H / 2) }; }
  /** on the widest views the inner planets sink into the Sun: leave those out */
  lost(k, v, o) { if (!o.wide || k === 'sun') return false; const B = bodiesAt(o.ms), p = sub(B[k], v.eye), q = sub(B.sun, v.eye), z = a => -dot(a, v.zA), s = o.H / 2 / o.t15; return Math.hypot(dot(p, v.xA) / z(p) - dot(q, v.xA) / z(q), dot(p, v.yA) / z(p) - dot(q, v.yA) / z(q)) * s < MIN.sun[1] + MIN[k][1] + 1; }
  /** o: { k: how dark the space is, 0-1; a: how much of the sky shows, 0-1; paper; wide; ms; H; dpr; t15 }; front: only what is nearer than Earth */
  draw(v, o, front) {
    const gl = this.gl, ink = o.paper ? 1 : 0; gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(this.vao0);
    if (!front) {
      if (o.k > .002) { gl.useProgram(this.pF.p); gl.uniform4f(this.pF.u.uC, .024, .028, .034, o.k); gl.drawArrays(gl.TRIANGLES, 0, 3); }
      if (this.n && o.stars > .002) { const u = this.pS.u; gl.useProgram(this.pS.p); gl.bindVertexArray(this.vao); gl.uniformMatrix4fv(u.uVP, false, v.VP); gl.uniform1f(u.uG, gmst(o.ms) * Math.PI / 180); gl.uniform1f(u.uDpr, o.dpr); gl.uniform1f(u.uInk, ink); gl.uniform1f(u.uA, o.stars * (o.wide ? .6 : 1)); gl.drawArrays(gl.POINTS, 0, this.n); gl.bindVertexArray(this.vao0); }
    }
    if (o.a <= .002 || o.wide) return;   // from there on the chart draws them (chart.js)
    const B = bodiesAt(o.ms), dE = Math.hypot(...v.eye), u = this.pB.u; gl.useProgram(this.pB.p); gl.uniformMatrix4fv(u.uVP, false, v.VP); gl.uniform1f(u.uA, o.a); gl.uniform1f(u.uInk, ink);
    const list = Object.keys(B).filter(k => (k !== 'earth' || o.dot) && !this.lost(k, v, o)).map(k => [k, this.seen(k, v, o.H, o.t15, o.wide, o.ms)]).filter(([k, s]) => (k !== 'earth' && s.d < dE && !o.dot) === !!front).sort((a, b) => b[1].d - a[1].d);
    for (const [k, s] of list) {
      const L = nrm(sub(B.sun, B[k])), sun = k === 'sun', R = s.px * o.dpr, pt = Math.min(500, sun ? Math.max(R * 9, 60 * o.dpr) : R * 2 + 4);
      gl.uniform3fv(u.uD, s.dir); gl.uniform1f(u.uPt, pt); gl.uniform1f(u.uR, R); gl.uniform1f(u.uK, sun ? 1 : 0); if (!sun) { gl.uniform3fv(u.uCol, COL[k]); gl.uniform3f(u.uL, dot(L, v.xA), dot(L, v.yA), dot(L, v.zA)); }
      gl.drawArrays(gl.POINTS, 0, 1);
    }
  }
}
