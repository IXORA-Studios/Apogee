// The two Raptors: one mesh each with three levels of detail, drawn many times in one call. Every engine has its own place,
// tilt, throttle and heat. Points are packed into 20 bytes; the fine detail comes from baked pictures.
import { program, FULL, ENV } from './gl.js';
import { strips } from '../upload.js';
const PLACE = `
in vec4 aP; in vec2 aN, aT, aU; in vec4 iA, iB; // iA: x y z turn · iB: tilt x, tilt z, throttle, heat (after the comma) and last flare (before it, of 32)
uniform vec3 uLo, uHi; uniform mat4 uVP; uniform float uPivot;
vec3 oct(vec2 e){ vec3 v = vec3(e, 1. - abs(e.x) - abs(e.y)); if (v.z < 0.) v.xy = (1. - abs(v.yx))*vec2(v.x >= 0. ? 1. : -1., v.y >= 0. ? 1. : -1.); return normalize(v); }
mat3 pose(){ float c = cos(iA.w), s = sin(iA.w); mat3 t = mat3(c, 0., -s, 0., 1., 0., s, 0., c); vec3 y = normalize(vec3(-iB.x, 1., -iB.y)), x = normalize(vec3(1., iB.x, 0.)), z = cross(x, y); return mat3(x, y, z)*t; }
vec3 place(vec3 l, mat3 R){ vec3 q = vec3(0., uPivot, 0.); return iA.xyz + q + R*(l - q); }`;
const VS = PLACE + `
out vec3 vW, vN, vL; out vec4 vT; out vec2 vU; out float vI; flat out vec2 vS;
void main(){ vec3 l = mix(uLo, uHi, aP.xyz); mat3 R = pose(); vL = l; vW = place(l, R); vN = R*oct(aN); float fl = floor(aP.w*65535./16384. + .5); vI = mod(fl, 2.); vT = vec4(R*oct(aT), fl >= 2. ? 1. : -1.); vU = aU; vS = vec2(iB.z, fract(iB.w)/.98); gl_Position = uVP*vec4(vW, 1.); }`;
export const LIGHT = ENV + `
uniform vec3 uCam; uniform sampler2DShadow uShadow; uniform mat4 uSVP; uniform vec2 uOrg; uniform float uSTexel, uAir;   // uOrg: where in the picture the target begins
uniform vec4 uFl[4]; uniform vec3 uFlC;   // the flames as light: place and strength
const float PI = 3.14159265;
float gap = .0009;   // how far off a surface its shadow is looked up
float shade(vec3 w, vec3 n){ vec4 s = uSVP*vec4(w + n*.02, 1.); vec3 q = s.xyz*.5 + .5; if (any(lessThan(q.xy, vec2(0.))) || any(greaterThan(q, vec3(1.)))) return 1.; float a = 0.;
  float g = fract(52.98*fract(dot(gl_FragCoord.xy + uOrg, vec2(.0671, .00584))))*6.283; mat2 r = mat2(cos(g), sin(g), -sin(g), cos(g));
  const vec2 P[6] = vec2[6](vec2(.3, .1), vec2(-.45, .5), vec2(-.2, -.75), vec2(.85, -.35), vec2(.55, .8), vec2(-.95, -.1));
  for (int i = 0; i < 6; i++) a += texture(uShadow, vec3(q.xy + r*P[i]*uSTexel*1.7, q.z - gap)); return a/6.; }
vec2 brdf(float r, float nv){ vec4 c = r*vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04); float a = min(c.x*c.x, exp2(-9.28*nv))*c.x + c.y; return vec2(-1.04, 1.04)*a + c.zw; }
vec3 lit(vec3 w, vec3 n, vec3 gn, vec3 base, float metal, float ro, float ao, float bay){
  vec3 v = normalize(uCam - w), h = normalize(v + uSun), f0 = mix(vec3(.04), base, metal), dc = base*(1. - metal); float nv = clamp(abs(dot(n, v)), .02, 1.), nl = max(dot(n, uSun), 0.), a = max(ro*ro, .012);
  float d = max(dot(n, h), 0.), dd = d*d*(a*a - 1.) + 1., D = a*a/(PI*dd*dd), G = .5/mix(2.*nl*nv + 1e-3, nl + nv, a), F5 = pow(1. - max(dot(h, v), 0.), 5.);
  float sh = nl > 0. ? shade(w, gn) : 0.;
  vec3 c = uSunC*nl*sh*(dc/PI + (f0 + (1. - f0)*F5)*min(D*G, 24.));
  vec3 r = reflect(-v, n); vec2 b = brdf(ro, nv); float so = clamp(pow(nv + ao, exp2(-9.*ro - 1.)) - 1. + ao, 0., 1.);
  vec3 up = mix(vec3(1.), vec3(.16, .165, .175), bay*smoothstep(-.25, .45, r.y)), upd = mix(vec3(1.), vec3(.3), bay*smoothstep(-.7, .8, n.y));
  c += env(n, 1.)*dc*ao*upd + env(r, ro)*(f0*b.x + b.y)*so*up;
  for (int i = 0; i < 4; i++) { if (uFl[i].w <= 0.) continue; vec3 l = uFl[i].xyz - w; float q = dot(l, l); l /= sqrt(q); float k = uFl[i].w/(1.5 + q); vec3 hh = normalize(l + v); float dl = max(dot(n, l)*.8 + .2, 0.), sp = pow(max(dot(n, hh), 0.), mix(90., 6., ro))*mix(1.6, .35, ro); c += uFlC*k*(dc*dl + f0*sp*3. + f0*dl*.35)*mix(ao, 1., .25); }
  return c;
}`;
const FS = LIGHT + `
in vec3 vW, vN, vL; in vec4 vT; in vec2 vU; in float vI; flat in vec2 vS; out vec4 o; uniform sampler2D uNor, uMat, uOrm; uniform sampler3D uNoise; uniform sampler2D uMark; uniform vec4 uWm; uniform vec2 uBell; uniform float uBay, uVac;
void main(){
  vec3 gn = normalize(vN), t = normalize(vT.xyz - gn*dot(vT.xyz, gn)), b = cross(gn, t)*vT.w; vec2 q = texture(uNor, vU).xy*2. - 1.; vec3 n = normalize(t*q.x + b*q.y + gn*sqrt(max(1. - dot(q, q), .02)));
  vec3 base = texture(uMat, vU).rgb, orm = texture(uOrm, vU).rgb; base *= base*(base*.305 + .682) + .0125;
  float n1 = texture(uNoise, vL*1.9).r, n2 = texture(uNoise, vL*7.3 + .3).r; base *= .90 + .20*n1; float ro = clamp(orm.g + (n1 - .5)*.09 - smoothstep(.40, .85, n2)*.025, .07, 1.);
  // the watermark near the edge of the bell, in one ink like a worn stencil. uWm: angle, height, size, radius there; unrolled so it keeps its shape on the slope
  float wr = length(vL.xz), wa = atan(vL.x, vL.z) - uWm.x; vec2 wp = vec2((mod(wa + PI, 2.*PI) - PI)*wr, (vL.y - uWm.y)/max(.3, length(gn.xz)))/uWm.z, wx = dFdx(wp), wy = dFdy(wp);
  if (max(abs(wp.x), abs(wp.y)) < .5 && vI < .5 && abs(wr/uWm.w - 1.) < .25) { float k = textureGrad(uMark, wp + .5, wx, wy).r*.2; base = mix(base, vec3(.5), k); ro = mix(ro, .62, k); orm.b = mix(orm.b, .25, k); }
  vec3 dx = dFdx(n), dy = dFdy(n); ro = sqrt(sqrt(clamp(ro*ro*ro*ro + min(.5*(dot(dx, dx) + dot(dy, dy)), .22), 0., 1.)));   // fine ribs far away turn into a softer shine, not sparkle
  vec3 c = lit(vW, n, gn, base, orm.b, ro, orm.r, uBay*smoothstep(uBell.y*.25, uBell.y*1.1, vL.y));
  // the wall that faces the fire: lit by the gas while it burns, and glowing by itself while hot
  float y = clamp(vL.y/uBell.y, 0., 1.), in1 = smoothstep(.5, .95, vI);
  o = vec4(c, 1.); if (vS.x + vS.y > .001) { float deep = y*y;
    o.rgb += in1*(vS.x*mix(vec3(.50, .33, .80)*.28, vec3(1., .74, .62)*7., deep*deep) + vS.y*vec3(1., .20, .035)*mix(.10, 1.5, deep)*(1. - vS.x*.5));
    if (uVac > .5) o.rgb += (1. - in1)*vS.y*vS.y*vec3(1., .17, .03)*.10*smoothstep(1.75, .9, vL.y)*smoothstep(-.02, .3, vL.y); }
}`;
// where the IXORA mark sits (picked 23 Dec): just above the rim, or above the ring on the vacuum engine, whose lower nozzle is ribbed. Angle from +Z, height, size, radius (m)
const MARK = { sea_level: [-1.18, .15, .13, .625], vacuum: [-1.18, 1.98, .15, .76] };
const DVS = PLACE + 'void main(){ gl_Position = uVP*vec4(place(mix(uLo, uHi, aP.xyz), pose()), 1.); }';
/** A picture that holds two planes one above the other, brought in strip by strip. kind 'rgb': two colour textures; 'rg': one texture with the red of both (a relief). shift: halve the size that many times (one figure for each texture) */
export async function planes(gl, bmp, kind, shift = [0, 0], alive = () => true) {
  const W = bmp.width, H = bmp.height >> 1, part = (n, ifmt, fmt, mip, sh) => strips(gl, bmp, { ifmt, fmt, mip, y: n * H, h: H, tw: W >> sh, th: H >> sh, alive });
  if (kind === 'rgb') { const a = await part(0, gl.RGBA8, gl.RGBA, true, shift[0]), b = a && await part(1, gl.RGBA8, gl.RGBA, true, shift[1]); bmp.close(); if (!b) { if (a) gl.deleteTexture(a); return null; } return [a, b]; }
  const a = await part(0, gl.R8, gl.RED, false, shift[0]), b = a && await part(1, gl.R8, gl.RED, false, shift[0]); bmp.close(); if (!b) { if (a) gl.deleteTexture(a); return null; }
  const w = W >> shift[0], h = H >> shift[0], t = gl.createTexture(), fb = gl.createFramebuffer(); gl.activeTexture(gl.TEXTURE14); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 7, gl.RG8, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
  gl.disable(gl.SCISSOR_TEST); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.bindVertexArray(null);
  const p = program(gl, FULL, 'in vec2 vQ; out vec4 o; uniform sampler2D uA, uB; void main(){ o = vec4(texture(uA, vQ).r, texture(uB, vQ).r, 0., 1.); }', 'relief'), u = p.use(); [[a, u.uA], [b, u.uB]].forEach(([x, l], i) => { gl.activeTexture(gl.TEXTURE12 + i); gl.bindTexture(gl.TEXTURE_2D, x); gl.uniform1i(l, 12 + i); }); gl.viewport(0, 0, w, h); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteProgram(p.p); gl.deleteTexture(a); gl.deleteTexture(b);
  gl.activeTexture(gl.TEXTURE14); gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4); return [t];
}
export class Engines3D {
  constructor(gl) { this.gl = gl; this.k = {}; this.p = program(gl, VS, FS, 'engine'); this.d = program(gl, DVS, 'void main(){}', 'engine depth'); this.bytes = 0; }
  /** the mark is one small picture shared by both engines */
  async mark(base) { const b = await (await fetch(base + 'mark.webp')).blob(), im = await createImageBitmap(b), gl = this.gl, t = gl.createTexture(); this.bytes += b.size; gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, im); im.close(); gl.generateMipmap(gl.TEXTURE_2D); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); this.wm = t; }
  async load(name, base, small) {
    const gl = this.gl, j = await (await fetch(base + name + '.mesh.json')).json(), buf = await (await fetch(base + name + '.bin')).arrayBuffer(); this.bytes += buf.byteLength;
    const pic = async s => { const b = await (await fetch(base + name + s + '.webp')).blob(); this.bytes += b.size; return createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }); }, [nb, mb] = await Promise.all([pic('_n'), pic('_m')]);
    const alive = () => !this.gone, sh = small ? [1, 1] : [0, 0], N = await planes(gl, nb, 'rg', sh, alive), C = N && await planes(gl, mb, 'rgb', sh, alive); if (!C) return; const [nor] = N, [mat, orm] = C;
    const vb = gl.createBuffer(), ib = gl.createBuffer(), nb2 = j.verts * j.stride; gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(buf, 0, nb2), gl.STATIC_DRAW); const idx = new Uint16Array(buf, nb2); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    const inst = gl.createBuffer(), mk = (prog, el) => { const vao = gl.createVertexArray(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); const at = (n, s, ty, nz, off) => { const l = gl.getAttribLocation(prog.p, n); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, ty, nz, j.stride, off); };
      at('aP', 4, gl.UNSIGNED_SHORT, true, 0); at('aN', 2, gl.SHORT, true, 8); at('aT', 2, gl.SHORT, true, 12); at('aU', 2, gl.UNSIGNED_SHORT, true, 16); gl.bindBuffer(gl.ARRAY_BUFFER, inst); for (const [n, off] of [['iA', 0], ['iB', 16]]) { const l = gl.getAttribLocation(prog.p, n); if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, off); gl.vertexAttribDivisor(l, 1); } } gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, el); gl.bindVertexArray(null); return vao; };
     this.k[name] = { j, nor, mat, orm, inst, bufs: [vb, ib, inst], vao: mk(this.p, ib), dvao: mk(this.d, ib), lods: j.lods };
  }
  /** put engines into the buffer, grouped by level of detail; list: [{x,y,z,turn,tx,tz,thr,heat,lod}] */
  set(name, list) { const gl = this.gl, m = this.k[name]; if (m) m.runs = [0, 0, 0]; if (!m || !list.length) { m && (m.n = 0); return; } const s = list.slice().sort((a, b) => a.lod - b.lod), d = new Float32Array(s.length * 8); s.forEach((e, i) => { d.set([e.x, e.y, e.z, e.turn, e.tx, e.tz, e.thr, e.heat * .98 + Math.round((e.flare || 0) * 32)], i * 8); m.runs[e.lod]++; }); m.n = s.length; gl.bindBuffer(gl.ARRAY_BUFFER, m.inst); gl.bufferData(gl.ARRAY_BUFFER, d, gl.DYNAMIC_DRAW); }
  each(m, fn) { const gl = this.gl; let first = 0; gl.bindBuffer(gl.ARRAY_BUFFER, m.inst); for (let l = 0; l < 3; l++) { const c = m.runs[l]; if (!c) continue; fn(l, c, first); first += c; } }
  // the instance buffer starts at another engine for each level of detail
  at(prog, first) { const gl = this.gl; for (const [n, off] of [['iA', 0], ['iB', 16]]) { const l = gl.getAttribLocation(prog.p, n); if (l >= 0) gl.vertexAttribPointer(l, 4, gl.FLOAT, false, 32, first * 32 + off); } }
  uni(u, m, VP, piv) { const gl = this.gl; gl.uniform3fv(u.uLo, m.j.lo); gl.uniform3fv(u.uHi, m.j.hi); gl.uniformMatrix4fv(u.uVP, false, VP); gl.uniform1f(u.uPivot, piv); }
  draw(name, VP, common, opt) { const gl = this.gl, m = this.k[name]; if (!m || !m.n) return 0; const u = this.p.use(); this.uni(u, m, VP, opt.pivot); common(u); [m.nor, m.mat, m.orm].forEach((t, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); }); gl.uniform1i(u.uNor, 0); gl.uniform1i(u.uMat, 1); gl.uniform1i(u.uOrm, 2); gl.uniform2fv(u.uBell, opt.bell); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, this.wm); gl.uniform1i(u.uMark, 6); gl.uniform4fv(u.uWm, MARK[name]); gl.uniform1f(u.uBay, opt.bay); gl.uniform1f(u.uVac, opt.vac ? 1 : 0); gl.bindVertexArray(m.vao); let tri = 0; this.each(m, (l, c, f) => { this.at(this.p, f); const [o, n] = m.lods[l]; gl.drawElementsInstanced(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, o * 2, c); tri += n / 3 * c; }); gl.bindVertexArray(null); return tri; }
  depth(name, VP, piv) { const gl = this.gl, m = this.k[name]; if (!m || !m.n) return; const u = this.d.use(); this.uni(u, m, VP, piv); gl.bindVertexArray(m.dvao); this.each(m, (l, c, f) => { this.at(this.d, f); const [o, n] = m.lods[Math.max(1, l)]; gl.drawElementsInstanced(gl.TRIANGLES, n, gl.UNSIGNED_SHORT, o * 2, c); }); gl.bindVertexArray(null); }
  dispose() { this.gone = true; const gl = this.gl; for (const k in this.k) { const m = this.k[k]; m.bufs.forEach(b => gl.deleteBuffer(b)); [m.nor, m.mat, m.orm].forEach(t => gl.deleteTexture(t)); gl.deleteVertexArray(m.vao); gl.deleteVertexArray(m.dvao); } this.k = {}; if (this.wm) gl.deleteTexture(this.wm); gl.deleteProgram(this.p.p); gl.deleteProgram(this.d.p); }
}

// ---- a body built in code (vehicle.js), in the same light: the booster until its finished model arrives. Pieces that move have a place of their own
const HVS = 'in vec3 aP, aN; in float aM; uniform mat4 uVP, uM; out vec3 vW, vN, vL; flat out int vM; void main(){ vec4 w = uM*vec4(aP, 1.); vW = w.xyz; vL = aP; vN = mat3(uM)*aN; vM = int(aM + .5); gl_Position = uVP*w; }';
const HFS = LIGHT + `in vec3 vW, vN, vL; flat in int vM; out vec4 o; uniform sampler3D uNoise;
float hash(float n){ return fract(sin(n*91.7)*43758.55); }
void main(){ vec3 n = normalize(vN); if (dot(n, uCam - vW) < 0.) n = -n; int m = vM;
  vec3 b = vec3(.5); float me = 1., ro = .4, ao = 1.; float nz = texture(uNoise, vL*.23).r;
  if (m == 1) { float k = vL.y/1.83, w = abs(fract(k + .5) - .5)*1.83, l = 1. - smoothstep(.012, .012 + fwidth(vL.y)*1.4, w); b = vec3(.56, .56, .555)*(.92 + .12*hash(floor(k)))*(1. - .3*l); ro = .40 + .08*hash(floor(k) + 7.) + (nz - .5)*.08; me = .8; }
  else if (m == 2) { b = vec3(.022, .023, .025)*(.8 + .5*nz); me = 0.; ro = .62; } else if (m == 3) { b = vec3(.035, .036, .038); me = .2; ro = .75; ao = .5; } else if (m == 4) { b = vec3(.2); ro = .4; } else if (m == 5) { b = vec3(.26); me = .8; ro = .5; } else if (m == 6) { b = vec3(.42, .42, .415); ro = .42; } else { b = vec3(.75); me = 0.; }
  o = vec4(lit(vW, n, n, b, me, ro, ao, 0.), 1.); }`;
export class Body {
  constructor(gl) { this.gl = gl; this.p = program(gl, HVS, HFS, 'body'); this.d = program(gl, 'in vec3 aP; uniform mat4 uVP, uM; void main(){ gl_Position = uVP*uM*vec4(aP, 1.); }', 'void main(){}', 'body depth'); this.k = {}; }
  /** g: what vehicle.js returns ({ P, N, M, I }) */
  add(name, g) { const gl = this.gl, bufs = [], mk = p => { const v = gl.createVertexArray(); gl.bindVertexArray(v); for (const [n, a, s] of [['aP', g.P, 3], ['aN', g.N, 3], ['aM', g.M, 1]]) { const l = gl.getAttribLocation(p.p, n); if (l < 0) continue; const b = gl.createBuffer(); bufs.push(b); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, a, gl.STATIC_DRAW); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, 0, 0); } const ib = gl.createBuffer(); bufs.push(ib); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, g.I, gl.STATIC_DRAW); gl.bindVertexArray(null); return v; }; this.k[name] = { n: g.I.length, vao: mk(this.p), dvao: mk(this.d), bufs }; }
  /** places: [[name, matrix], …]. Without set(u) only the depth is drawn, for the shadow map */
  draw(places, VP, set) { const gl = this.gl, u = (set ? this.p : this.d).use(); gl.uniformMatrix4fv(u.uVP, false, VP); if (set) set(u); for (const [k, m] of places) { const q = this.k[k]; if (!q) continue; gl.uniformMatrix4fv(u.uM, false, m); gl.bindVertexArray(set ? q.vao : q.dvao); gl.drawElements(gl.TRIANGLES, q.n, gl.UNSIGNED_INT, 0); } gl.bindVertexArray(null); }
  dispose() { const gl = this.gl; for (const k in this.k) { const m = this.k[k]; m.bufs.forEach(b => gl.deleteBuffer(b)); gl.deleteVertexArray(m.vao); gl.deleteVertexArray(m.dvao); } this.k = {}; gl.deleteProgram(this.p.p); gl.deleteProgram(this.d.p); }
}
