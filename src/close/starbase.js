import { setStack, setCatch } from './flight';
// Starbase: the launch tower, its chopsticks (catch arms) and carriage, and the launch mount, drawn at the pad a
// Starship flight leaves from; and from the same model, Super Heavy and the ship (scripts/build-stack.py). Geometry and textures come from a free CGTrader model (royalty-free licence),
// cut into parts (the textures at 2048 px): tower and mount are fixed, the two arms swing about their hinges and
// ride the carriage up and down. Local frame: metres, +Y up, +Z out from the tower toward the mount; the mount's
// axis is the origin.

const HEAD = '#version 300 es\nprecision highp float;\n';
const VS = HEAD + `
in vec3 aP; in vec3 aN; in vec2 aUV; uniform mat4 uVP; uniform vec3 uO, uX, uY, uZ, uHinge; uniform float uS, uRot, uDy;
out vec3 vN; out vec2 vUV; out vec3 vW; out vec3 vLp;
void main(){
  vec3 p = aP, n = aN; float c = cos(uRot), s = sin(uRot);
  if (uRot != 0.) { vec3 q = p - uHinge; p = vec3(c*q.x + s*q.z, q.y, -s*q.x + c*q.z) + uHinge; n = vec3(c*n.x + s*n.z, n.y, -s*n.x + c*n.z); }
  p.y += uDy; vLp = p;
  vec3 w = uO + (uX*p.x + uY*p.y + uZ*p.z)*uS; vW = w; vN = uX*n.x + uY*n.y + uZ*n.z; vUV = aUV;
  gl_Position = uVP*vec4(w, 1.);
}`;
const FS = HEAD + `
in vec3 vN; in vec2 vUV; in vec3 vW; in vec3 vLp; out vec4 o;
uniform sampler2D uCol, uOrm; uniform vec3 uLs, uUp, uSky, uHor, uGnd, uLc; uniform float uA, uTint; uniform int uMode, uOwn; uniform vec4 uFlat;
void main(){
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; vec3 V = normalize(-vW);
  vec3 b = texture(uCol, vUV).rgb, orm = texture(uOrm, vUV).rgb;
  if (uFlat.a > 0.) { b = uFlat.rgb; orm = vec3(1., .92, 0.); } float ao = orm.r, ro = clamp(orm.g, .08, 1.), me = orm.b;
  // the IXORA and Graphite globes keep their own palette: the ground's steel goes pearl or graphite. The vehicles
  // (uOwn) keep the model's own steel and tiles in every look
  float lum = dot(b, vec3(.3, .55, .15));
  if (uOwn == 1) {} else if (uMode == 0) b = mix(b, vec3(.9, .89, .86)*(.6 + .5*lum), .75); else if (uMode == 2) b = mix(b, vec3(.32, .34, .35)*(.6 + .6*lum), .7);
  float h = dot(n, uUp); vec3 amb = h > 0. ? mix(uHor, uSky, h) : mix(uHor, uGnd, -h);
  float dif = max(dot(n, uLs), 0.);
  vec3 R = reflect(-uLs, n); float sp = pow(max(dot(R, V), 0.), mix(64., 6., ro))*(1. - ro)*.9;
  vec3 f0 = mix(vec3(.04), b, me);
  vec3 col = b*(amb*.55*ao + uLc*dif*(1. - me*.4)) + f0*sp*uLc;
  // steel mirrors the sky above and the ground below it (no environment map: the same three colours as the light)
  vec3 Rv = reflect(-V, n); float hr = dot(Rv, uUp); vec3 envR = hr > 0. ? mix(uHor, uSky, sqrt(hr)) : mix(uHor, uGnd, sqrt(-hr));
  float fr = pow(1. - max(dot(n, V), 0.), 4.);
  col += mix(f0, vec3(1.), fr) * envR * me * (1. - ro*.55) * ao * .85;
  // the apron: concrete round the mount and tower that thins out into the ground around it
  float al = uFlat.a > 0. ? 1. - smoothstep(45., 150., length(vLp.xz - vec2(0., -14.))) : 1.;
  o = vec4(col*uA*al, uA*al);
}`;

const pad4 = x => (x + 3) & ~3;

/** Validate a part's metadata against the binary buffer length before slicing or uploading to WebGL. */
export function validPart(e, byteLength) {
  if (!e || typeof e !== 'object') return false;
  const { off, nv, ni, min, max } = e;
  if (!Number.isInteger(off) || off < 0 || (off & 3) !== 0) return false;
  if (!Number.isInteger(nv) || nv <= 0 || !Number.isInteger(ni) || ni <= 0) return false;
  if (!Array.isArray(min) || min.length !== 3 || !min.every(Number.isFinite)) return false;
  if (!Array.isArray(max) || max.length !== 3 || !max.every(Number.isFinite)) return false;
  for (let i = 0; i < 3; i++) if (min[i] > max[i]) return false;
  const end = pad4(pad4(off + nv * 12 + nv * 3) + nv * 4) + ni * 4;
  return Number.isSafeInteger(end) && end <= byteLength;
}

export class Starbase {
  constructor(gl) { this.gl = gl; this.ready = false; this.failed = false; }
  async load(base = 'models/') {
    const gl = this.gl;
    const [meta, bin, ci, oi] = await Promise.all([
      fetch(base + 'starbase.json').then(r => { if (!r.ok) throw new Error('starbase.json ' + r.status); return r.json(); }),
      fetch(base + 'starbase.bin').then(r => { if (!r.ok) throw new Error('starbase.bin ' + r.status); return r.arrayBuffer(); }),
      img(base + 'sb-color.jpg'), img(base + 'sb-orm.jpg'),
    ]);
    if (!meta || typeof meta !== 'object' || Array.isArray(meta)) throw new Error('starbase: invalid metadata');
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) { const msg = gl.getShaderInfoLog(x); gl.deleteShader(x); throw new Error(msg); } return x; };
    const vs = sh(gl.VERTEX_SHADER, VS);
    let fs;
    try { fs = sh(gl.FRAGMENT_SHADER, FS); } catch (e) { gl.deleteShader(vs); throw e; }
    const p = gl.createProgram(); gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { const msg = gl.getProgramInfoLog(p); gl.deleteProgram(p); throw new Error(msg); }
    const u = {}, nu = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < nu; i++) { const a = gl.getActiveUniform(p, i); u[a.name] = gl.getUniformLocation(p, a.name); }
    this.p = p; this.u = u; this.parts = {};
    for (const [k, e] of Object.entries(meta)) {
      if (!validPart(e, bin.byteLength)) { console.warn('starbase: skipped invalid part', k); continue; }
      let o = e.off;
      const P = new Float32Array(bin, o, e.nv * 3); o += e.nv * 12;
      const N = new Int8Array(bin, o, e.nv * 3); o = pad4(o + e.nv * 3);
      const T = new Uint16Array(bin, o, e.nv * 2); o = pad4(o + e.nv * 4);
      const I = new Uint32Array(bin, o, e.ni);
      let bad = false;
      for (let i = 0; i < P.length; i++) if (!Number.isFinite(P[i])) { bad = true; break; }
      if (!bad) for (let i = 0; i < I.length; i++) if (I[i] >= e.nv) { bad = true; break; }
      if (bad) { console.warn('starbase: skipped corrupt geometry in part', k); continue; }
      let vao = null; const bufs = [];
      try {
        vao = gl.createVertexArray(); if (!vao) throw new Error('vao');
        gl.bindVertexArray(vao);
        const put = (name, arr, size, type, norm) => {
          const l = gl.getAttribLocation(p, name); if (l < 0) return;
          const b = gl.createBuffer(); if (!b) throw new Error('buffer'); bufs.push(b);
          gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
          gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, type, norm, 0, 0);
        };
        put('aP', P, 3, gl.FLOAT, false); put('aN', N, 3, gl.BYTE, true); put('aUV', T, 2, gl.UNSIGNED_SHORT, true);
        const ib = gl.createBuffer(); if (!ib) throw new Error('ibuffer'); bufs.push(ib);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW);
        gl.bindVertexArray(null);
        this.parts[k] = { vao, bufs, n: e.ni, min: e.min, max: e.max, P: k === 'booster' || k === 'ship' || k === 'armL' ? P : null };
      } catch (err) {
        gl.bindVertexArray(null);
        for (const b of bufs) gl.deleteBuffer(b);
        if (vao) gl.deleteVertexArray(vao);
        console.warn('starbase: skipped part on upload error', k, err);
      }
    }
    if (this.parts.booster) setStack(this.parts.booster.max[1]);   // a new model (V3, V4) brings its own heights
    // the pad's concrete apron under the tower and mount
    { const S2 = 160, P = new Float32Array([-S2, .05, -S2 - 14, S2, .05, -S2 - 14, S2, .05, S2 - 14, -S2, .05, S2 - 14]), N = new Int8Array([0, 127, 0, 0, 127, 0, 0, 127, 0, 0, 127, 0]), T = new Uint16Array(8), I = new Uint32Array([0, 2, 1, 0, 3, 2]);
      const vao = gl.createVertexArray(), bufs = []; gl.bindVertexArray(vao);
      const put = (name, arr, size, type, norm) => { const l = gl.getAttribLocation(p, name); if (l < 0) return; const b = gl.createBuffer(); bufs.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, size, type, norm, 0, 0); };
      put('aP', P, 3, gl.FLOAT, false); put('aN', N, 3, gl.BYTE, true); put('aUV', T, 2, gl.UNSIGNED_SHORT, true);
      const ib = gl.createBuffer(); bufs.push(ib); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); gl.bindVertexArray(null); this.apron = { vao, bufs, n: 6 }; }
    const tex = im => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE15); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); return t; };
    this.tCol = tex(ci); this.tOrm = tex(oi);
    // the arms' hinges: where each arm meets the carriage, on the tower side
    const a = this.parts.armL, b = this.parts.armR;
    if (a && b) {
      this.hingeL = [(a.min[0] + a.max[0]) / 2, 0, a.min[2]]; this.hingeR = [(b.min[0] + b.max[0]) / 2, 0, b.min[2]];
      this.armBottom = Math.min(a.min[1], b.min[1]);
    } else {
      this.hingeL = [0, 0, 0]; this.hingeR = [0, 0, 0]; this.armBottom = 0;
    }
    this.mountTop = this.parts.mount ? this.parts.mount.max[1] : 0;
    // the catch, measured on this model: the rails' top, where the booster's grid fins start (the top band wider than the
    // body) and where the ship's forward flaps start (the pins sit just under them); then how far the arms stay open
    // when shut on a vehicle, so neither rail cuts into a 9 m body on the mount's axis
    this.shutAt = 0;
    if (a && b) {
      const armTop = Math.min(a.max[1], b.max[1]), band = (Q, from, to, r) => { let lo = 1e9; for (let i = 0; i < Q.length; i += 3) { const y = Q[i + 1]; if (y > from && y < to && Math.hypot(Q[i], Q[i + 2]) > r) lo = Math.min(lo, y); } return lo < 1e9 ? lo : null; };
      const bo = this.parts.booster, sh = this.parts.ship, bTop = bo ? bo.max[1] : 0, sTop = sh ? sh.max[1] : 0;
      const fin = bo && bo.P ? band(bo.P, bTop - 4, bTop + 1, 5.4) : null, flap = sh && sh.P ? band(sh.P, sTop * .6, sTop * .9, 5.4) : null;
      setCatch(armTop, fin, flap != null ? flap - .3 : null);
      const A = a.P, R0 = 4.85; let ia = null, ib = null;   // the left arm's inner edge: its innermost point at the hinge end and at the tip
      if (A) for (let i = 0; i < A.length; i += 3) { const x = A[i], z = A[i + 2]; if (z < a.min[2] + 1.5 && (!ia || x > ia[0])) ia = [x, z]; if (z > a.max[2] - 1.5 && (!ib || x > ib[0])) ib = [x, z]; }
      const segD = (p, q) => { const dx = q[0] - p[0], dz = q[1] - p[1], u = Math.max(0, Math.min(1, -(p[0] * dx + p[1] * dz) / (dx * dx + dz * dz))); return Math.hypot(p[0] + u * dx, p[1] + u * dz); };
      const rot = (pt, th, h) => { const c = Math.cos(th), s2 = Math.sin(th), qx = pt[0] - h[0], qz = pt[1] - h[2]; return [c * qx + s2 * qz + h[0], -s2 * qx + c * qz + h[2]]; };
      if (ia && ib) for (let th = 0; th < .3; th += .002) { if (segD(rot(ia, -th, this.hingeL), rot(ib, -th, this.hingeL)) >= R0) { this.shutAt = th; break; } }
    }
    for (const k of ['booster', 'ship', 'armL']) if (this.parts[k]) this.parts[k].P = null;
    this.ready = true;
  }
  dispose() {
    this.ready = false; const gl = this.gl; if (!gl) return;
    const drop = m => { if (!m) return; (m.bufs || []).forEach(b => gl.deleteBuffer(b)); if (m.vao) gl.deleteVertexArray(m.vao); };
    if (this.parts) { for (const k in this.parts) drop(this.parts[k]); this.parts = {}; }
    drop(this.apron); this.apron = null;
    if (this.tCol) { gl.deleteTexture(this.tCol); this.tCol = null; }
    if (this.tOrm) { gl.deleteTexture(this.tOrm); this.tOrm = null; }
    if (this.p) { gl.deleteProgram(this.p); this.p = null; }
  }
  /** one part on its own frame: the ship or the booster, wherever it flies. fr and look as for draw() */
  drawPart(k, fr, look) {
    const P = this.parts[k]; if (!this.ready || !P) return; const gl = this.gl, u = this.u;
    gl.useProgram(this.p); gl.disable(gl.CULL_FACE); this.setup(fr, look);
    gl.uniform4f(u.uFlat, 0, 0, 0, 0); gl.uniform1f(u.uRot, 0); gl.uniform1f(u.uDy, 0); gl.uniform1i(u.uOwn, 1);
    gl.bindVertexArray(P.vao); gl.drawElements(gl.TRIANGLES, P.n, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null);
  }
  setup(fr, look) {
    const gl = this.gl, u = this.u;
    gl.uniformMatrix4fv(u.uVP, false, fr.VP); gl.uniform3fv(u.uO, fr.O); gl.uniform3fv(u.uX, fr.X); gl.uniform3fv(u.uY, fr.Y); gl.uniform3fv(u.uZ, fr.Z); gl.uniform1f(u.uS, fr.S);
    gl.uniform3fv(u.uLs, look.Ls); gl.uniform3fv(u.uUp, look.Up); gl.uniform3fv(u.uSky, look.env[0]); gl.uniform3fv(u.uHor, look.env[1]); gl.uniform3fv(u.uGnd, look.env[2]); gl.uniform3fv(u.uLc, look.env[3]);
    gl.uniform1f(u.uA, look.a); gl.uniform1i(u.uMode, look.mode); gl.uniform1i(u.uOwn, 0);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tCol); gl.uniform1i(u.uCol, 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.tOrm); gl.uniform1i(u.uOrm, 1);
  }
  /** fr: { VP, O, X, Y, Z, S }, look: { Ls, Up, env[4], a, mode }, arms: { open: 0 (closed) .. 1 (open), dy } */
  draw(fr, look, arms) {
    if (!this.ready) return; const gl = this.gl, u = this.u;
    gl.useProgram(this.p); gl.disable(gl.CULL_FACE); this.setup(fr, look);
    const one = (k, rot, hinge, dy) => { const P = this.parts[k]; if (!P) return; gl.uniform1f(u.uRot, rot); gl.uniform3fv(u.uHinge, hinge || [0, 0, 0]); gl.uniform1f(u.uDy, dy || 0); gl.bindVertexArray(P.vao); gl.drawElements(gl.TRIANGLES, P.n, gl.UNSIGNED_INT, 0); };
    gl.uniform4f(u.uFlat, 0, 0, 0, 0);
    { const c = look.mode === 1 ? [.66, .64, .6] : look.mode === 2 ? [.24, .25, .26] : [.92, .91, .89]; gl.uniform4f(u.uFlat, c[0], c[1], c[2], 1); gl.uniform1f(u.uRot, 0); gl.uniform1f(u.uDy, 0); gl.bindVertexArray(this.apron.vao); gl.polygonOffset(1, 1); gl.enable(gl.POLYGON_OFFSET_FILL); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_INT, 0); gl.disable(gl.POLYGON_OFFSET_FILL); gl.uniform4f(u.uFlat, 0, 0, 0, 0); }
    // (the booster and ship parts fly: drawPart)
    one('tower', 0); one('mount', 0); one('carriage', 0, null, arms.dy);
    const sw = (this.shutAt || 0) + (.55 - (this.shutAt || 0)) * arms.open;   // radians each arm swings out (shut still clears a 9 m body)
    one('armL', -sw, this.hingeL, arms.dy); one('armR', sw, this.hingeR, arms.dy);
    gl.bindVertexArray(null);
  }
}
function img(src) { return new Promise((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = no; i.src = src; }); }
