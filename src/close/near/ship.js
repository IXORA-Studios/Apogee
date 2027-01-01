// A finished craft (modelled in Blender, public/models/near/<name>*): the ship with its hull, four flaps, payload door and steering arms, or
// Super Heavy with its hull, three grid fins and steering arms. Every part has a place of its own; the file says where and how it turns. Axes as everywhere here: x to the flaps, y up from the aft edge, z towards the bare (lee) side; metres.
import { program, M, V } from './gl.js';
import { LIGHT, planes } from './engines3d.js';

const PLACE = `in vec4 aP; in vec2 aN, aT, aU; uniform vec3 uLo, uHi; uniform mat4 uVP, uM;
vec3 oct(vec2 e){ vec3 v = vec3(e, 1. - abs(e.x) - abs(e.y)); if (v.z < 0.) v.xy = (1. - abs(v.yx))*vec2(v.x >= 0. ? 1. : -1., v.y >= 0. ? 1. : -1.); return normalize(v); }`;
const VS = PLACE + `out vec3 vW, vN; out vec4 vT; out vec2 vU; out float vI;
void main(){ vec4 w = uM*vec4(mix(uLo, uHi, aP.xyz), 1.); mat3 R = mat3(uM); float fl = floor(aP.w*65535./16384. + .5);   // fl: 2 = picture not mirrored here, 1 = inside the engine bay
  vW = w.xyz; vN = R*oct(aN); vT = vec4(R*oct(aT), fl >= 2. ? 1. : -1.); vU = aU; vI = mod(fl, 2.); gl_Position = uVP*w; }`;
const FS = LIGHT + `in vec3 vW, vN; in vec4 vT; in vec2 vU; in float vI; out vec4 o;
uniform sampler2D uNor, uCol, uOrm, uCol2, uOrm2; uniform vec4 uRoll, uHot; uniform float uWear; uniform sampler2D uMark; uniform vec3 uHm;   // uHot: where the air comes from, and how hard it glows
void main(){ gap = vI > .5 ? .000125 : .0009;   // the skirt is thinner than the usual distance: the sun would shine through it
  vec3 gn = normalize(vN), t = normalize(vT.xyz - gn*dot(vT.xyz, gn)), b = cross(gn, t)*vT.w; vec2 q = texture(uNor, vU).xy*2. - 1.; vec3 n = normalize(t*q.x + b*q.y + gn*sqrt(max(1. - dot(q, q), .02)));
  vec3 base = mix(texture(uCol, vU).rgb, texture(uCol2, vU).rgb, uWear), orm = mix(texture(uOrm, vU).rgb, texture(uOrm2, vU).rgb, uWear); base *= base*(base*.305 + .682) + .0125; float ro = orm.g;   // orm: corner shade, roughness, metal
  // the IXORA mark on the hull, one dark ink on bare steel. uHm: direction, height, size
  float ha = atan(vW.x, vW.z) - uHm.x, hr = length(vW.xz); vec2 hp = vec2(ha*4.5, vW.y - uHm.y)/uHm.z, hx = dFdx(hp), hy = dFdy(hp);
  if (max(abs(hp.x), abs(hp.y)) < .5 && vI < .5 && abs(hr - 4.5) < .06) { float k = textureGrad(uMark, hp + .5, hx, hy).r*.35; base = mix(base, vec3(.035, .038, .040), k); ro = mix(ro, .6, k); orm.b = mix(orm.b, .1, k); }
  vec3 dx = dFdx(n), dy = dFdy(n); ro = sqrt(sqrt(clamp(ro*ro*ro*ro + min(.5*(dot(dx, dx) + dot(dy, dy)), .22), 0., 1.)));
  vec3 c = lit(vW, n, gn, base, orm.b, ro, orm.r, vI*.8);
  // rolled steel smears what it mirrors up and down. uRoll is the part of the picture where that goes for bare metal
  if (all(greaterThan(vU, uRoll.xy)) && all(lessThan(vU, uRoll.zw)) && orm.b > .5) { vec3 v = normalize(uCam - vW), up = normalize(vec3(0., 1., 0.) - n*n.y), e = vec3(0.); vec2 k = brdf(ro, clamp(dot(n, v), .02, 1.));
    for (int i = 0; i < 5; i++) e += env(reflect(-v, normalize(n + up*(float(i) - 2.)*.16)), ro); c += (e/5. - env(reflect(-v, n), ro))*(base*k.x + k.y)*orm.r; }
  if (uHot.w > 0.) { float w = max(dot(gn, uHot.xyz), 0.); c += vec3(1., .23, .06)*uHot.w*w*w*(1. - orm.b)*(.30 + 1.1*pow(w, 6.))*(.6 + .4*orm.r); }   // the tiles that face the entry glow
  o = vec4(c, 1.); }`;
const ONE = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
/** stand on one joint and point at the other: the steering arms */
const aim = (at, to, across) => { const y = V.nrm(V.sub(to, at)), x = V.nrm(V.sub(across, V.mul(y, V.dot(across, y)))), z = V.cross(x, y); return new Float32Array([...x, 0, ...y, 0, ...z, 0, ...at, 1]); };
/** where a point on an engine goes when the engine tilts by (tx, tz) about its swivel, `h` metres up at p (the same turn as in the engine's shader) */
export const tilted = (l, p, h, tx, tz) => { const y = V.nrm([-tx, 1, -tz]), x = V.nrm([1, tx, 0]), z = V.cross(x, y), q = [p[0], p[1] + h, p[2]], d = V.sub(l, q); return V.add(q, V.add(V.add(V.mul(x, d[0]), V.mul(y, d[1])), V.mul(z, d[2]))); };

export class Ship {
  constructor(gl, small, name = 'ship') { this.gl = gl; this.small = small; this.name = name; this.lv = 0; this.p = program(gl, VS, FS, 'ship'); this.d = program(gl, PLACE + 'void main(){ gl_Position = uVP*uM*vec4(mix(uLo, uHi, aP.xyz), 1.); }', 'void main(){}', 'ship depth'); this.t = {}; this.busy = {}; }
  async load(base) {
    const [j, buf] = await Promise.all([...['.mesh.json', '.bin'].map((e, i) => fetch(base + this.name + e).then(r => { if (!r.ok) throw new Error(this.name + e + ' ' + r.status); return i ? r.arrayBuffer() : r.json(); }))]), gl = this.gl; if (this.gone) return; this.j = j;
    const wide = j.index === 'u32'; this.ix = wide ? [gl.UNSIGNED_INT, 4] : [gl.UNSIGNED_SHORT, 2]; const vb = gl.createBuffer(), ib = gl.createBuffer(), n = j.verts * j.stride; gl.bindVertexArray(null); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(buf, 0, n), gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new (wide ? Uint32Array : Uint16Array)(buf, n), gl.STATIC_DRAW);
    const mk = pr => { const v = gl.createVertexArray(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, vb); const at = (nm, s, ty, off) => { const l = gl.getAttribLocation(pr.p, nm); if (l < 0) return; gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, ty, true, j.stride, off); }; at('aP', 4, gl.UNSIGNED_SHORT, 0); at('aN', 2, gl.SHORT, 8); at('aT', 2, gl.SHORT, 12); at('aU', 2, gl.UNSIGNED_SHORT, 16); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bindVertexArray(null); return v; };
    this.vao = mk(this.p); this.dvao = mk(this.d); this.bufs = [vb, ib];
  }
  /** fetch one set of pictures: 'n' (the relief), 'new' or 'flown' (how the steel and the tiles look), small or full size. A finer one replaces a coarser one; the other way round only with `back` */
  async pic(base, set, small, done, back = false) {
    const key = set + (small ? 's' : 'b'), have = this.t[set]; if (this.busy[key] || performance.now() < this.late?.[key] || have && (have.big ? !(small && back) : small)) return; this.busy[key] = 1;
    try { const r = await fetch(base + this.name + '_' + set + (small ? '_small' : '') + '.webp'); if (!r.ok) throw new Error(this.name + ' picture ' + r.status);
      const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), gl = this.gl; if (this.gone) { b.close(); return; }
      const T = await planes(gl, b, set === 'n' ? 'rg' : 'rgb', small && this.small ? [0, 1] : [0, 0], () => !this.gone); if (!T) return; const old = this.t[set]; this.t[set] = { T, big: !small }; if (old) old.T.forEach(t => gl.deleteTexture(t)); done && done(); }
    catch (e) { this.late = { ...this.late, [key]: performance.now() + 30000 }; throw e; }   // not again with every picture
    finally { this.busy[key] = 0; }
  }
  drop(set) { const o = this.t[set]; if (o) { o.T.forEach(t => this.gl.deleteTexture(t)); delete this.t[set]; } }
  get ok() { return !!this.vao && !!this.t.n && !!(this.t.new || this.t.flown); }
  /** where every part stands. turns: how far each part with an axis has turned, by its name, in radians; door: 0 shut … 1 open; eng: the engines' tilt, in the file's order */
  places(turns, door, eng) {
    const out = [], j = this.j, A = j.arms || []; let low = null;
    for (const q of j.parts) {
      if (q.name === 'docking_ports') continue;
      if (q.axis) out.push([q, M.turn(q.pivot, V.nrm(q.axis), turns[q.name] || 0)]);
      else if (q.name === 'payload_door') { const m = new Float32Array(ONE); m[13] = 1.0 * door; m[14] = -.12 * Math.min(1, door * 8); out.push([q, m]); }   // it draws in a little and slides up behind the skin
      else if (q.name.startsWith('steering')) { low = low || A.map(a => { const e = j.engines[a.engine], g = eng[a.engine] || { tx: 0, tz: 0 }; return tilted(a.lower, e.at, j.swivel, g.tx, g.tz); }); A.forEach((a, i) => out.push([q, q.name === 'steering_arm_cover' ? aim(a.upper, low[i], a.across) : aim(low[i], a.upper, a.across)])); }
      else out.push([q, ONE]); } return out;
  }
  /** how finely it is drawn, by how large it is on the screen (pixels to a metre), not by how far away. It has to grow or shrink a tenth past a step before it changes, or it would flicker there */
  level(ppm) { const at = this.j.ppm || [18, 6]; while (this.lv > 0 && ppm > at[this.lv - 1] * 1.1) this.lv--; while (this.lv < 2 && ppm < at[this.lv] * .9) this.lv++; return this.lv; }
  /** set(u) fills in light, camera and shadow map; without it only the depth is drawn, for the shadow map */
  draw(places, level, VP, set, wear = 0, hot = [0, 0, 0, 0], mark = [0, -99, 1], ink = null) {
    const gl = this.gl, u = (set ? this.p : this.d).use(); gl.uniform3fv(u.uLo, this.j.lo); gl.uniform3fv(u.uHi, this.j.hi); gl.uniformMatrix4fv(u.uVP, false, VP);
    if (set) { set(u); const a = this.t.new || this.t.flown, b = this.t.flown || this.t.new; [[u.uNor, this.t.n.T[0]], [u.uCol, a.T[0]], [u.uOrm, a.T[1]], [u.uCol2, b.T[0]], [u.uOrm2, b.T[1]]].forEach(([l, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(l, i); }); gl.uniform4fv(u.uRoll, this.j.rolled_steel); gl.uniform1f(u.uWear, wear); gl.uniform4fv(u.uHot, hot); gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, ink); gl.uniform1i(u.uMark, 6); gl.uniform3fv(u.uHm, mark); }
    gl.bindVertexArray(set ? this.vao : this.dvao); for (const [q, m] of places) { const [o, n] = q.lods[level]; if (!n) continue; gl.uniformMatrix4fv(u.uM, false, m); gl.drawElements(gl.TRIANGLES, n, this.ix[0], o * this.ix[1]); } gl.bindVertexArray(null);
  }
  dispose() { this.gone = true; const gl = this.gl; for (const k in this.t) this.drop(k); (this.bufs || []).forEach(b => gl.deleteBuffer(b)); gl.deleteVertexArray(this.vao || null); gl.deleteVertexArray(this.dvao || null); gl.deleteProgram(this.p.p); gl.deleteProgram(this.d.p); }
}
