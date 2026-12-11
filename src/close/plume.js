// The engine plume system: one ray-marched volume per stage, shaped by the engines it is given, so any rocket
// can use it. A vehicle describes its engines as rings (count, radius, exit radius, angle, kind); each frame it
// says how hard each ring is pushing and how thick the air is. The shader draws, per engine, a white-hot core and,
// in air, the shock diamonds; then the merged plume of the whole cluster: tight and fiery near the ground,
// ballooning and violet-blue in near-vacuum. Colours follow the propellant.
//
// A trail module (trail ribbons along the path flown) lives here too: the exhaust left in the air, which thins
// with height and spreads with age. Both read only the flight's time, so scrubbing a replay never breaks them.

// ---------------- engine layouts (metres, vehicle frame: nose +Y; exits on the plane y = exitY) ----------------
export const ENGINES = {
  superHeavy: { prop: 'methalox', exitY: -0.95, rings: [{ n: 3, r: 0.9, exit: 0.73, a: 0 }, { n: 10, r: 2.45, exit: 0.73, a: 0.2 }, { n: 20, r: 3.75, exit: 0.73, a: 0.05 }] },
  starship: { prop: 'methalox', exitY: -0.45, rings: [{ n: 3, r: 1.35, exit: 0.8, a: 0, y: 0.5 }, { n: 3, r: 3.0, exit: 1.27, a: Math.PI / 3, vac: 1 }] },
  // for later rockets: the same shape of description
  falcon9: { prop: 'kerolox', exitY: -0.3, rings: [{ n: 1, r: 0, exit: 0.46, a: 0 }, { n: 8, r: 1.25, exit: 0.46, a: 0 }] },
};
const PROP = { methalox: 0, kerolox: 1, hydrolox: 2, solid: 3 };

const HEAD = '#version 300 es\nprecision highp float;\n';
const VS = HEAD + `
in vec3 aP; uniform mat4 uVP; uniform vec3 uO, uX, uY, uZ; uniform float uS; uniform vec3 uBoxMin, uBoxMax;
out vec3 vLoc;
void main(){ vec3 l = mix(uBoxMin, uBoxMax, aP); vLoc = l; vec3 w = uO + (uX*l.x + uY*l.y + uZ*l.z)*uS; gl_Position = uVP*vec4(w, 1.); }`;
const FS = HEAD + `
in vec3 vLoc; out vec4 o;
uniform vec3 uCam, uBoxMin, uBoxMax; uniform vec4 uRing[4]; uniform vec4 uRing2[4]; uniform int uNR;
uniform float uP, uT, uGain, uAll, uSteps, uOver; uniform int uProp;
float h13(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7)))*43758.5453); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f);
  return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z); }
// colour of the gas by heat (0 cool, 1 white-hot), for the propellant and the air around it
vec3 heat(float k, float air){
  vec3 hot = vec3(1., .97, .92), mid, cool;
  if (uProp == 1) { mid = vec3(1., .62, .2); cool = vec3(.9, .32, .07); }                 // kerosene: orange, sooty
  else if (uProp == 2) { mid = vec3(.75, .8, 1.); cool = vec3(.45, .5, .95); }            // hydrogen: nearly clear, faint blue
  else if (uProp == 3) { mid = vec3(1., .9, .7); cool = vec3(.95, .7, .45); }             // solid: white-yellow
  else { mid = mix(vec3(.62, .5, 1.), vec3(1., .66, .3), air); cool = mix(vec3(.38, .26, .95), vec3(.95, .38, .16), air); } // methane: violet in vacuum, flame-orange low down
  return k > .5 ? mix(mid, hot, (k - .5)*2.) : mix(cool, mid, k*2.);
}
void main(){
  vec3 rd = normalize(vLoc - uCam), inv = 1./rd;
  vec3 t0s = (uBoxMin - uCam)*inv, t1s = (uBoxMax - uCam)*inv, tmin = min(t0s, t1s), tmax = max(t0s, t1s);
  float ta = max(max(tmin.x, tmin.y), max(tmin.z, 0.)), tb = min(min(tmax.x, tmax.y), tmax.z);
  if (tb <= ta) discard;
  float air = uP, N = uSteps, dt = (tb - ta)/N, jit = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uT*.618);
  vec3 acc = vec3(0.); float clusterR = 0., thrSum = 0., nSum = 0., exitR = .7;
  for (int k = 0; k < 4; k++) { if (k >= uNR) break; clusterR = max(clusterR, uRing[k].y + uRing[k].z); thrSum += uRing2[k].x*uRing[k].x; nSum += uRing[k].x; exitR = max(exitR, uRing[k].z); }
  float thrAvg = thrSum/max(nSum, 1.);
  // how the gas spreads: in thick air a jet stays tight (and shows shock diamonds); in vacuum it balloons
  float spread = mix(.55, .045, air), Lcore = mix(9., 30., air)*exitR, Lfar = mix(90., 75., air)*(.4 + .6*sqrt(nSum/33.));
  for (float s = 0.; s < 48.; s++) {
    if (s >= N) break;
    vec3 p = uCam + rd*(ta + (s + jit)*dt);
    float z = uBoxMax.y - p.y, rho = length(p.xz), th = atan(p.z, p.x);
    if (z < 0.) continue;
    float e = 0., hk = 0.;
    // each engine: the core, and in air the diamonds
    for (int k = 0; k < 4; k++) {
      if (k >= uNR) break;
      vec4 R = uRing[k]; float thr = uRing2[k].x, ez = z - uRing2[k].y; if (thr <= 0. || ez < 0.) continue;
      vec2 c = vec2(0.);
      if (R.y > .01) { float st = 6.2831853/R.x, a = round((th - R.w)/st)*st + R.w; c = R.y*vec2(cos(a), sin(a)); }
      float d = length(p.xz - c), rj = R.z*(1. + ez*spread*.35);
      float core = exp(-pow(d/rj, 2.)*2.2)*exp(-ez/Lcore)*thr;
      float lam = 2.4*R.z, dia = air*air*pow(.5 + .5*cos(6.2831853*ez/lam), 10.)*exp(-ez/(7.*lam))*exp(-pow(d/(R.z*.55), 2.))*thr*(1. - uRing2[k].z);
      e += core*mix(.5, .8, air) + dia*1.8; hk = max(hk, core*mix(1.1, .8, air) + dia);
    }
    // the cluster's merged plume, with a slow flicker running down it
    float Rz = clusterR*(.8 + .2*air) + z*spread*mix(1.6, .55, air);
    float fl = .65 + .7*vn(vec3(p.x*.18, p.z*.18, z*.07 - uT*6.)) - .25*vn(vec3(p.x*.5, p.z*.5, z*.25 - uT*14.));
    float far = thrAvg*exp(-pow(rho/max(Rz, .1), 2.)*1.6)*exp(-z/Lfar)*fl*mix(.35, 1., air)*uAll;
    e += far*mix(.0045, .028, air); hk = max(hk, far*mix(.22, .34, air));
    // low down, a soft halo of hot gas and lit smoke around the whole plume
    float glo = air*air*thrAvg*exp(-pow(rho/max(Rz*2.2, .1), 2.))*exp(-z/(Lfar*.6))*uAll;
    e += glo*.006; hk = max(hk, glo*.18);
    acc += heat(clamp(hk, 0., 1.), air)*e*dt;
  }
  vec3 col = 1. - exp(-acc*uGain);
  // on a dark sky the gas only adds light; on the pale IXORA page it has to cover, so it gets an alpha (and a little more colour)
  if (uOver > .5) { float a = clamp(max(col.r, max(col.g, col.b))*1.15, 0., 1.); vec3 sat = mix(vec3(dot(col, vec3(.3,.55,.15))), col, 1.25); o = vec4(clamp(sat, 0., 1.)*a, a); }
  else o = vec4(col, 0.);   // additive: light only
}`;

export class Plumes {
  constructor(gl) {
    this.gl = gl;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    this.p = p; this.u = u;
    // a unit cube, drawn from inside or outside (no culling)
    const V = [], I = [];
    for (let i = 0; i < 8; i++) V.push(i & 1, (i >> 1) & 1, (i >> 2) & 1);
    [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]].forEach(f => I.push(f[0], f[1], f[2], f[0], f[2], f[3]));
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(p, 'aP'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
    const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.lowPower = (navigator.deviceMemory || 8) < 4;
  }
  /**
   * cfg: an ENGINES entry. st: { thr: [per ring 0..1], air: 0..1 (ambient pressure / sea level), t: seconds, gain }.
   * frame: { VP (this vehicle's matrix), O (eye-relative origin), X, Y, Z, S (metres to world units), cam (camera in local metres) }
   */
  draw(cfg, st, fr) {
    const gl = this.gl, u = this.u, air = Math.max(0, Math.min(1, st.air)), on = cfg.rings.some((r, k) => (st.thr[k] || 0) > 0); if (!on) return;
    const cR = Math.max(...cfg.rings.map(r => r.r + r.exit)), nAll = cfg.rings.reduce((a, r) => a + r.n, 0);
    const L = (mix(260, 140, air)) * (.45 + .55 * Math.sqrt(nAll / 33)), W = cR * (.9 + .2 * air) + L * mix(.55, .045, air) * mix(1.6, .55, air) * 1.25 + 2;
    const bmin = [-W, cfg.exitY - L, -W], bmax = [W, cfg.exitY, W];
    gl.useProgram(this.p); gl.bindVertexArray(this.vao);
    gl.uniformMatrix4fv(u.uVP, false, fr.VP); gl.uniform3fv(u.uO, fr.O); gl.uniform3fv(u.uX, fr.X); gl.uniform3fv(u.uY, fr.Y); gl.uniform3fv(u.uZ, fr.Z); gl.uniform1f(u.uS, fr.S);
    gl.uniform3fv(u.uBoxMin, bmin); gl.uniform3fv(u.uBoxMax, bmax); gl.uniform3fv(u.uCam, fr.cam);
    const R1 = new Float32Array(16), R2 = new Float32Array(16);
    cfg.rings.slice(0, 4).forEach((r, k) => { R1.set([r.n, r.r, r.exit, r.a], k * 4); R2.set([st.thr[k] || 0, 0, r.vac ? 1 : 0, 0], k * 4); });
    gl.uniform4fv(u['uRing[0]'], R1); gl.uniform4fv(u['uRing2[0]'], R2); gl.uniform1i(u.uNR, Math.min(4, cfg.rings.length));
    gl.uniform1f(u.uOver, st.over ? 1 : 0); gl.uniform1f(u.uP, air); gl.uniform1f(u.uT, st.t % 1000); gl.uniform1f(u.uGain, st.gain ?? 1); gl.uniform1f(u.uAll, 1); gl.uniform1f(u.uSteps, this.lowPower ? 20 : 34); gl.uniform1i(u.uProp, PROP[cfg.prop] ?? 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, st.over ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE); gl.depthMask(false); gl.disable(gl.CULL_FACE);
    gl.drawElements(gl.TRIANGLES, 36, gl.UNSIGNED_SHORT, 0);
    gl.depthMask(true); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(null);
  }
}
const mix = (a, b, t) => a + (b - a) * t;

// ---------------- exhaust trails ----------------
const TVS = HEAD + `
in vec3 aP; in vec2 aUV; in float aA; uniform mat4 uVP; out vec2 vUV; out float vA;
void main(){ vUV = aUV; vA = aA; gl_Position = uVP*vec4(aP, 1.); }`;
const TFS = HEAD + `
in vec2 vUV; in float vA; out vec4 o; uniform vec3 uLit, uShade; uniform float uT;
float h13(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7)))*43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); vec3 k = vec3(i, 0.);
  return mix(mix(h13(k), h13(k + vec3(1,0,0)), f.x), mix(h13(k + vec3(0,1,0)), h13(k + vec3(1,1,0)), f.x), f.y); }
void main(){
  float x = vUV.y*2. - 1., n = vn(vec2(vUV.x*.9, vUV.y*3.)) *.6 + vn(vec2(vUV.x*3.1, vUV.y*7.))*.4;
  float a = vA*(1. - smoothstep(.25 + .35*n, 1., abs(x)))*(.65 + .5*n);
  vec3 c = mix(uShade, uLit, .5 + .5*(1. - abs(x))*n);
  o = vec4(c*a, a);
}`;
export class Trails {
  constructor(gl) {
    this.gl = gl;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, TVS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, TFS)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    this.p = p; this.u = u; this.vao = gl.createVertexArray(); this.buf = gl.createBuffer();
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    const at = (nm, sz, off) => { const l = gl.getAttribLocation(p, nm); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, sz, gl.FLOAT, false, 24, off); };
    at('aP', 3, 0); at('aUV', 2, 12); at('aA', 1, 20); gl.bindVertexArray(null);
  }
  /**
   * pts: [{ p (eye-relative world), w (half width, world units), a (opacity), s (distance along, metres) }], newest first.
   * side: function(p, tangent) -> unit vector across the ribbon (facing the camera).
   */
  draw(VP, pts, side, lit, shade) {
    if (pts.length < 2) return; const gl = this.gl, V = new Float32Array(pts.length * 2 * 6);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)].p, b = pts[Math.min(pts.length - 1, i + 1)].p, tg = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], s = side(pts[i].p, tg), q = pts[i];
      for (let e = 0; e < 2; e++) { const k = (i * 2 + e) * 6, sg = e ? 1 : -1; V[k] = q.p[0] + s[0] * q.w * sg; V[k + 1] = q.p[1] + s[1] * q.w * sg; V[k + 2] = q.p[2] + s[2] * q.w * sg; V[k + 3] = q.s / 400; V[k + 4] = e; V[k + 5] = q.a; }
    }
    gl.useProgram(this.p); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, V, gl.DYNAMIC_DRAW);
    gl.uniformMatrix4fv(this.u.uVP, false, VP); gl.uniform3fv(this.u.uLit, lit); gl.uniform3fv(this.u.uShade, shade);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, pts.length * 2);
    gl.depthMask(true); gl.bindVertexArray(null);
  }
}

// ---------------- the cloud at the pad: steam and dust thrown out at ignition ----------------
const PVS = HEAD + `
in vec4 aC; in vec2 aE; uniform mat4 uVP; uniform vec3 uR, uU; out vec2 vQ; out float vA; out float vS;
void main(){
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1))*2. - 1.; vQ = q; vA = aE.x; vS = aE.y;
  gl_Position = uVP*vec4(aC.xyz + (uR*q.x + uU*q.y)*aC.w, 1.);
}`;
const PFS = HEAD + `
in vec2 vQ; in float vA; in float vS; out vec4 o; uniform vec3 uLit, uShade;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3. - 2.*f); return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + vec2(1,1)), f.x), f.y); }
void main(){
  float n = vn(vQ*2.3 + vS*17.)*.6 + vn(vQ*5.1 - vS*9.)*.4, d = length(vQ) + (n - .5)*.45;
  float a = vA*(1. - smoothstep(.35, 1., d)); if (a < .002) discard;
  vec3 c = mix(uShade, uLit, clamp(.55 + vQ.y*.35 + (n - .5)*.5, 0., 1.));
  o = vec4(c*a, a);
}`;
export class Puffs {
  constructor(gl) {
    this.gl = gl;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, PVS)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, PFS)); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    this.p = p; this.u = u; this.vao = gl.createVertexArray(); this.buf = gl.createBuffer();
    gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf);
    const l0 = gl.getAttribLocation(p, 'aC'), l1 = gl.getAttribLocation(p, 'aE');
    gl.enableVertexAttribArray(l0); gl.vertexAttribPointer(l0, 4, gl.FLOAT, false, 24, 0); gl.vertexAttribDivisor(l0, 1);
    gl.enableVertexAttribArray(l1); gl.vertexAttribPointer(l1, 2, gl.FLOAT, false, 24, 16); gl.vertexAttribDivisor(l1, 1);
    gl.bindVertexArray(null);
    // each puff's fate, fixed: direction, start, speed, size
    const rnd = (i, k) => { const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
    this.P = Array.from({ length: 90 }, (_, i) => { const col = i < 18; return { a: i * 2.39996 + rnd(i, 1) * .6, t0: -2.6 + rnd(i, 2) * (col ? 9 : 6), v: col ? 4 + rnd(i, 3) * 6 : 22 + rnd(i, 3) * 40, rise: col ? 9 + rnd(i, 4) * 6 : 2 + rnd(i, 4) * 3, r0: 7 + rnd(i, 5) * 6, s: rnd(i, 6) }; });
  }
  /** t: flight time (s); pad: { p (eye-relative origin), X, Y, Z }; M: metres to world; VP; cam axes R, U; light colours */
  draw(t, pad, M, VP, R, U, lit, shade) {
    const gl = this.gl, rows = [];
    for (const q of this.P) {
      const age = t - q.t0; if (age <= 0 || age > 110) continue;
      const out = q.v * 7 * (1 - Math.exp(-age / 7)), up = q.rise * Math.pow(age, .8) + 6, r = q.r0 + 9 * Math.sqrt(age);
      const a = Math.min(1, age / 1.2) * (1 - age / 110) * .75; if (a < .01) continue;
      const lx = Math.cos(q.a) * out, lz = Math.sin(q.a) * out + 6, w = [0, 1, 2].map(k => pad.p[k] + (pad.X[k] * lx + pad.Y[k] * up + pad.Z[k] * lz) * M);
      rows.push([w[0], w[1], w[2], r * M, a, q.s, Math.hypot(...w)]);
    }
    if (!rows.length) return;
    rows.sort((x, y) => y[6] - x[6]);   // far first
    const D = new Float32Array(rows.length * 6); rows.forEach((r, i) => D.set(r.slice(0, 6), i * 6));
    gl.useProgram(this.p); gl.bindVertexArray(this.vao); gl.bindBuffer(gl.ARRAY_BUFFER, this.buf); gl.bufferData(gl.ARRAY_BUFFER, D, gl.DYNAMIC_DRAW);
    gl.uniformMatrix4fv(this.u.uVP, false, VP); gl.uniform3fv(this.u.uR, R); gl.uniform3fv(this.u.uU, U); gl.uniform3fv(this.u.uLit, lit); gl.uniform3fv(this.u.uShade, shade);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, rows.length);
    gl.depthMask(true); gl.bindVertexArray(null);
  }
}
