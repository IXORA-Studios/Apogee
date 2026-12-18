// I1 on the Now page's planet (Round 2, 17 Dec): the globe arrives as matter and turns, instead of a scan.
//  - Gather: when Apogee opens, the globe's own points drift in the dark, then fall onto the sphere along curved paths
//    (0.9 s, the pearl drop) and settle; the drawn planet (limbPx) takes over at 1.2 s. Once per opening.
//  - Turn: choosing another launch turns the planet to the new pad the shortest way, on a 0.8 s spring; the pin lands
//    last. Turning, not rebuilding: the same ground slides under the light.
// Cheap: one WebGL2 canvas over the planet that lives only while a move plays, one draw call a frame, 30 fps at most.
// The planet keeps the projection limbPx uses (an orthographic sphere of radius R about (cx, cy), framed on the pad).

const HEAD = '#version 300 es\nprecision highp float;\n';

// the drawn planet, close to limbPx: land and sea, relief toward the one light, contour lines, day and night, the rim
const QV = HEAD + 'in vec2 aP; void main(){ gl_Position = vec4(aP, 0., 1.); }';
const SURF = HEAD + `
uniform sampler2D uTex; uniform vec2 uRes, uTexel; uniform float uR, uCx, uCy, uDark, uA, uK; uniform mat3 uB; uniform vec3 uL, uS;
out vec4 o;
const float PI = 3.14159265;
vec2 uvOf(vec3 N){ return vec2(atan(N.y, N.x) / (2. * PI) + .5, .5 - asin(clamp(N.z, -1., 1.)) / PI); }
void main(){
  vec2 q = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y);
  float nx = (q.x - uCx) / uR, ny = (uCy - q.y) / uR, r2 = nx*nx + ny*ny;
  // no discard: off the disc the shading runs on clamped to the rim, so the screen-space widths stay smooth there
  float edge = clamp((1. - sqrt(r2)) * uR + .5, 0., 1.); float rr = min(r2, .9999);
  float nz = sqrt(1. - rr);
  vec3 N = normalize(uB * vec3(nx, ny, nz));
  vec2 uv = uvOf(N); vec4 t = texture(uTex, uv);
  float h = t.r, m = t.g;
  // relief: the ground's slopes east and north tip the normal, as limbPx does
  float lat = asin(clamp(N.z, -1., 1.)), lon = atan(N.y, N.x), sl = sin(lat), cla = cos(lat), cl = max(cla, .06);
  vec3 E = vec3(-sin(lon), cos(lon), 0.), Nn = vec3(-sl * cos(lon), -sl * sin(lon), cla);
  float sx = (texture(uTex, uv + vec2(uTexel.x, 0.)).r - texture(uTex, uv - vec2(uTexel.x, 0.)).r) * uK / (2. * cl);
  float sy = (texture(uTex, uv - vec2(0., uTexel.y)).r - texture(uTex, uv + vec2(0., uTexel.y)).r) * uK / 2.;
  vec3 n = normalize(N - sx * E - sy * Nn);
  float dl = dot(n, uL), dN = dot(N, uL);
  float wm = max(fwidth(m), .02), isL = clamp((m - .5) / wm + .5, 0., 1.);
  vec3 land = uDark > .5 ? vec3(.19, .2, .21) : vec3(.966, .957, .937), sea = uDark > .5 ? vec3(.075, .086, .092) : vec3(.835, .82, .784);
  float lf = uDark > .5 ? .62 + .6 * max(dl, 0.) : .74 + .3 * dl, sf = .95 + .06 * dN;
  vec3 c = mix(sea * sf, land * lf, isL);
  float f = h * 22.12, w = max(fwidth(f), 1e-4), fr = fract(f - .5), dd = abs(fr - .5) / w;
  float line = (1. - clamp(dd - .25, 0., 1.)) * step(.03, h) * isL * clamp(1.6 - w * 3., 0., 1.) * (uDark > .5 ? .3 : .42);
  vec3 lc = dl > dN ? vec3(uDark > .5 ? .92 : 1.) : (uDark > .5 ? vec3(0.) : vec3(.48, .5, .5));
  c = mix(c, lc, line);
  float sd = dot(N, uS), day = smoothstep(-.1, .1, sd), lm = uDark > .5 ? .5 : .8;
  c *= lm + (1. - lm) * day;
  float term = max(0., 1. - abs(sd) / (max(fwidth(sd), 1e-5) * 1.1)) * (uDark > .5 ? .55 : .75), pc = cos(atan(N.y, N.x) * 3.);
  c = mix(c, vec3(.86 + .1 * pc, .9, .96 - .06 * pc), term);
  float qq = 1. - nz, fres = qq * qq * qq, fm = uDark > .5 ? .12 : .14, fa = uDark > .5 ? 0. : .06, ph = dl * .6;
  c = c * (1. - fm * fres) + (.55 + .45 * cos(6.283 * (vec3(0., .33, .67) + ph))) * fres * fa;
  float a = edge * uA; if (a <= 0.) discard; o = vec4(c * a, a);
}`;

// the points: each falls from where it drifts to its place on the sphere, and takes the ground's colour as it lands
const PV = HEAD + `
in vec2 aT, aS; in vec3 aK;
uniform sampler2D uTex; uniform vec2 uRes; uniform float uR, uCx, uCy, uDark, uT, uDpr, uE; uniform mat3 uB; uniform vec3 uL;
out vec4 vC;
const float PI = 3.14159265;
// the pearl drop: a fall that lands a touch past its place and settles back (an underdamped spring, damping 0.78)
float drop(float x){ if (x <= 0.) return 0.; if (x >= 1.) return 1.; float w = 9.2, z = .78, wd = w * sqrt(1. - z*z), s = x * 1.25;
  return 1. - exp(-z * w * s) * (cos(wd * s) + z * w / wd * sin(wd * s)); }
void main(){
  float t = uT, d0 = .3 + aK.x * .12, g = clamp((t - d0) / .78, 0., 1.), e = drop(g);
  // drifting: a slow wander, lit by the one light
  vec2 s = aS + vec2(sin(t * 1.3 + aK.y * 6.28), cos(t * 1.1 + aK.z * 6.28)) * 6. * uDpr;
  // the curved path: a quadratic from the drift to the place, bowed sideways
  vec2 m = (s + aT) * .5 + vec2((aK.y - .5) * 140., -40. - aK.z * 60.) * uDpr;
  float u = min(e, 1.); vec2 p = mix(mix(s, m, u), mix(m, aT, u), u) + (aT - s) * (e - u);
  vec2 ndc = vec2(p.x / uRes.x * 2. - 1., 1. - p.y / uRes.y * 2.);
  gl_Position = vec4(ndc, 0., 1.);
  // the ground under the place it lands
  float nx = (aT.x - uCx) / uR, ny = (uCy - (aT.y - uE)) / uR, nz = sqrt(max(0., 1. - nx*nx - ny*ny));
  vec3 N = uB * vec3(nx, ny, nz);
  vec4 tx = textureLod(uTex, vec2(atan(N.y, N.x) / (2. * PI) + .5, .5 - asin(clamp(N.z, -1., 1.)) / PI), 2.);
  float isL = smoothstep(.42, .58, tx.g), dl = dot(N, uL);
  vec3 land = uDark > .5 ? vec3(.27, .28, .29) : vec3(.97, .96, .94), sea = uDark > .5 ? vec3(.1, .11, .12) : vec3(.82, .81, .77);
  vec3 ground = mix(sea, land * (.85 + .25 * dl), isL);
  vec3 mote = uDark > .5 ? vec3(.93, .91, .87) : vec3(.36, .39, .4);
  float a = smoothstep(0., .25, t) * (uDark > .5 ? .4 + .4 * aK.z : .55 + .45 * aK.z);
  vC = vec4(mix(mote, ground, smoothstep(.3, .9, g)), a);
  // small motes while they drift, grown into a closed surface as they land
  gl_PointSize = mix(1.6, 4.2, smoothstep(.6, 1., g)) * uDpr * (.8 + .4 * aK.x);
}`;
const PF = HEAD + 'in vec4 vC; out vec4 o; void main(){ vec2 c = gl_PointCoord - .5; float r = length(c); if (r > .5) discard; float a = vC.a * smoothstep(.5, .3, r); o = vec4(vC.rgb * a, a); }';

const v3 = (la, lo) => [Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la)];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** limbPx's frame for a pad: screen right, up and toward the viewer as world vectors, and the light and sun */
export function limbFrame(o, W, H) {
  const rad = Math.PI / 180, R = o.rF * (o.vw || W), top = o.top, cx = (o.vw || W) / 2, cy = top + R;
  const pla = o.lat * rad, plo = o.lon * rad, P = v3(pla, plo), Np = [-Math.sin(pla) * Math.cos(plo), -Math.sin(pla) * Math.sin(plo), Math.cos(pla)];
  const nyPad = (cy - (top + o.padY * (H - top))) / R, th = Math.asin(Math.min(.999, nyPad));
  const C = nrm([0, 1, 2].map(i => Math.cos(th) * P[i] - Math.sin(th) * Np[i])), U = nrm([0, 1, 2].map(i => Math.sin(th) * P[i] + Math.cos(th) * Np[i])), Rv = cross(U, C);
  const Lv = nrm([-.55, .62, .56]), L = [0, 1, 2].map(i => Lv[0] * Rv[i] + Lv[1] * U[i] + Lv[2] * C[i]);
  const d = new Date(o.t), doy = (o.t - Date.UTC(d.getUTCFullYear(), 0, 0)) / 864e5;
  const dec = 23.44 * Math.sin(2 * Math.PI * (284 + doy) / 365) * rad, sLon = -((d.getUTCHours() + d.getUTCMinutes() / 60) - 12) * 15 * rad;
  return { R, cx, cy, Rv, U, C, P, L, S: v3(dec, sLon) };
}

// rotations as quaternions [x, y, z, w] of the matrix whose columns are Rv, U, C
function quat(f) {
  const m = [[f.Rv[0], f.U[0], f.C[0]], [f.Rv[1], f.U[1], f.C[1]], [f.Rv[2], f.U[2], f.C[2]]], tr = m[0][0] + m[1][1] + m[2][2];
  let q;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(m[2][1] - m[1][2]) / s, (m[0][2] - m[2][0]) / s, (m[1][0] - m[0][1]) / s, s / 4]; }
  else if (m[0][0] > m[1][1] && m[0][0] > m[2][2]) { const s = Math.sqrt(1 + m[0][0] - m[1][1] - m[2][2]) * 2; q = [s / 4, (m[0][1] + m[1][0]) / s, (m[0][2] + m[2][0]) / s, (m[2][1] - m[1][2]) / s]; }
  else if (m[1][1] > m[2][2]) { const s = Math.sqrt(1 + m[1][1] - m[0][0] - m[2][2]) * 2; q = [(m[0][1] + m[1][0]) / s, s / 4, (m[1][2] + m[2][1]) / s, (m[0][2] - m[2][0]) / s]; }
  else { const s = Math.sqrt(1 + m[2][2] - m[0][0] - m[1][1]) * 2; q = [(m[0][2] + m[2][0]) / s, (m[1][2] + m[2][1]) / s, s / 4, (m[1][0] - m[0][1]) / s]; }
  return q;
}
function slerp(a, b, t) {
  let c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; if (c < 0) { b = b.map(x => -x); c = -c; }   // the shortest way round
  if (c > .9995) return nrm4(a.map((x, i) => x + (b[i] - x) * t));
  const th = Math.acos(Math.min(1, c)), s = Math.sin(th), ka = Math.sin((1 - t) * th) / s, kb = Math.sin(t * th) / s;
  return a.map((x, i) => x * ka + b[i] * kb);
}
const nrm4 = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); };
function mat(q) { // column-major mat3 for GLSL: columns Rv, U, C
  const [x, y, z, w] = q;
  return new Float32Array([1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]);
}
const lerp3 = (a, b, t) => nrm(a.map((x, i) => x + (b[i] - x) * t));
/** the 0.8 s turn: a spring (damping 0.8) that settles inside the time */
export function spring(x) { if (x <= 0) return 0; if (x >= 1) return 1; const w = 8.6, z = .8, wd = w * Math.sqrt(1 - z * z); return 1 - Math.exp(-z * w * x) * (Math.cos(wd * x) + z * w / wd * Math.sin(wd * x)); }

export class LimbFX {
  /** host: the element the canvas goes in (it is placed over the planet canvas, reaching `extra` css px above it) */
  constructor(host) { this.host = host; this.cv = null; this.gl = null; this.tok = 0; }
  ensure(tex, TW, TH) {
    if (this.gl && this.tex === tex) return true;
    if (!this.cv) {
      const cv = document.createElement('canvas'); cv.setAttribute('aria-hidden', 'true');
      cv.style.cssText = 'position:absolute;left:0;width:100%;pointer-events:none;display:block;z-index:0';
      this.host.prepend(cv); this.cv = cv;
    }
    const gl = this.gl || this.cv.getContext('webgl2', { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) return false; this.gl = gl;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const prog = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); } return { p, u }; };
    if (!this.sP) {
      this.sP = prog(QV, SURF); this.pP = prog(PV, PF);
      this.quad = gl.createVertexArray(); gl.bindVertexArray(this.quad); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const l = gl.getAttribLocation(this.sP.p, 'aP'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    }
    if (this.tx) gl.deleteTexture(this.tx);
    this.tx = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tx);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, TW, TH, 0, gl.RGBA, gl.UNSIGNED_BYTE, tex instanceof Uint8Array ? tex : new Uint8Array(tex.buffer, tex.byteOffset, tex.byteLength));
    gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.tex = tex; this.TW = TW; this.TH = TH; return true;
  }
  size(W, H, E) { // device px of the planet, device px reaching above it
    const cv = this.cv, dpr = W / Math.max(1, this.host.clientWidth);
    cv.style.top = -E / dpr + 'px'; cv.style.height = (H + E) / dpr + 'px';
    if (cv.width !== W || cv.height !== H + E) { cv.width = W; cv.height = H + E; }
    this.gl.viewport(0, 0, W, H + E);
  }
  surf(f, B, W, H, E, o, a) {
    const gl = this.gl, { p, u } = this.sP; gl.useProgram(p);
    gl.uniform2f(u.uRes, W, H + E); gl.uniform1f(u.uR, f.R); gl.uniform1f(u.uCx, f.cx); gl.uniform1f(u.uCy, f.cy + E); gl.uniform1f(u.uDark, o.dark ? 1 : 0); gl.uniform1f(u.uA, a);
    gl.uniform1f(u.uK, o.relief); gl.uniform2f(u.uTexel, 1 / this.TW, 1 / this.TH); gl.uniformMatrix3fv(u.uB, false, B); gl.uniform3fv(u.uL, f.L); gl.uniform3fv(u.uS, f.S); gl.uniform1i(u.uTex, 0);
    gl.bindVertexArray(this.quad); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindVertexArray(null);
  }
  clear() { const gl = this.gl; gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
  stop() { this.tok++; cancelAnimationFrame(this.raf); if (this.cv) this.cv.style.opacity = '0'; }
  remove() { this.stop(); try { this.gl && this.gl.getExtension('WEBGL_lose_context')?.loseContext(); } catch (e) {} if (this.cv) this.cv.remove(); this.cv = null; this.gl = null; this.sP = null; this.pP = null; this.tex = null; }
  // 30 fps at most; the frame callback gets seconds since the start and returns false when done
  run(fn) {
    const tok = ++this.tok; let t0 = 0, last = -1;
    const step = now => { if (tok !== this.tok) return; if (!t0) t0 = now; if (now - last < 32 && last >= 0) { this.raf = requestAnimationFrame(step); return; } last = now; if (fn((now - t0) / 1000) !== false) this.raf = requestAnimationFrame(step); };
    this.raf = requestAnimationFrame(step);
  }
  /** the gather: points fall onto the planet; `ready()` says whether the drawn planet is there to take over at the end */
  gather(o, W, H, done) {
    const dpr = o.s || 1, E = Math.round(150 * dpr), f = limbFrame(o, W, H), gl = this.gl; this.size(W, H, E);
    const B = mat(quat(f)), gap = 4.4 * dpr, n = Math.min(26000, Math.round(W * H / (gap * gap))), T = new Float32Array(n * 2), S = new Float32Array(n * 2), K = new Float32Array(n * 3);
    let k = 0, guard = 0;
    while (k < n && guard++ < n * 6) {
      const x = Math.random() * W, y = Math.random() * H, nx = (x - f.cx) / f.R, ny = (f.cy - y) / f.R; if (nx * nx + ny * ny >= 1) continue;
      T[k * 2] = x; T[k * 2 + 1] = y + E;
      S[k * 2] = x + (Math.random() - .5) * W * .22; S[k * 2 + 1] = Math.random() * (E + y * .6);
      K[k * 3] = Math.random(); K[k * 3 + 1] = Math.random(); K[k * 3 + 2] = Math.random(); k++;
    }
    const { p, u } = this.pP, vao = gl.createVertexArray(); gl.bindVertexArray(vao); const bufs = [];
    const put = (name, arr, size) => { const l = gl.getAttribLocation(p, name), b = gl.createBuffer(); bufs.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, gl.FLOAT, false, 0, 0); };
    put('aT', T, 2); put('aS', S, 2); put('aK', K, 3); gl.bindVertexArray(null);
    const free = () => { gl.deleteVertexArray(vao); bufs.forEach(b => gl.deleteBuffer(b)); };
    this.cv.style.opacity = '1';
    this.run(t => {
      this.clear();
      // the drawn surface rises out of the landed points over the last 0.3 s (the settle)
      const sA = Math.max(0, Math.min(1, (t - .95) / .3));
      if (sA > 0) this.surf(f, B, W, H, E, o, sA);
      gl.useProgram(p); gl.uniform2f(u.uRes, W, H + E); gl.uniform1f(u.uR, f.R); gl.uniform1f(u.uCx, f.cx); gl.uniform1f(u.uCy, f.cy); gl.uniform1f(u.uE, E); gl.uniform1f(u.uDark, o.dark ? 1 : 0);
      gl.uniform1f(u.uT, t); gl.uniform1f(u.uDpr, dpr); gl.uniformMatrix3fv(u.uB, false, B); gl.uniform3fv(u.uL, f.L); gl.uniform1i(u.uTex, 0);
      const pa = 1 - Math.max(0, Math.min(1, (t - 1.05) / .2));
      if (pa > 0) { gl.blendColor(0, 0, 0, pa); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(vao); gl.drawArrays(gl.POINTS, 0, k); gl.bindVertexArray(null); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); }
      if (t >= 1.25) { free(); done && done(); return false; }
    });
  }
  /** the turn from one pad's frame to another's, the shortest way, on the 0.8 s spring */
  turn(o0, o1, W, H, done) {
    const f0 = limbFrame(o0, W, H), f1 = limbFrame(o1, W, H), q0 = quat(f0), q1 = quat(f1); this.size(W, H, 0);
    this.cv.style.opacity = '1';
    this.run(t => {
      const x = spring(Math.min(1, t / .8)), q = slerp(q0, q1, x), B = mat(q), f = { ...f1, L: lerp3(f0.L, f1.L, x), S: f1.S };
      // the light keeps its place on screen while the ground turns under it
      { const m = B; f.L = nrm([0, 1, 2].map(i => { const Lv = nrm([-.55, .62, .56]); return Lv[0] * m[i] + Lv[1] * m[3 + i] + Lv[2] * m[6 + i]; })); }
      this.clear(); this.surf(f, B, W, H, 0, o1, 1);
      if (t >= .8) { done && done(); return false; }
    });
  }
  /** hold the last frame a moment longer, then fade it away (the drawn planet is under it by then) */
  fade(ms = 220) { const cv = this.cv; if (!cv) return; this.tok++; cv.style.transition = 'opacity ' + ms + 'ms cubic-bezier(.45,.05,.35,1)'; cv.style.opacity = '0'; setTimeout(() => { if (cv) cv.style.transition = ''; }, ms + 30); }
}
export { dot };
