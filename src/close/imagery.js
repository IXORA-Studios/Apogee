// Streamed satellite imagery for the tilted globe, the way Google Earth first did it: a texture clipmap.
// A stack of levels, each a 4 x 4 block of 256 px tiles centred under the camera; every level halves the
// ground each texel covers. The shader paints coarse to fine, and each tile fades in over the level below
// it as it arrives, so the ground sharpens as you zoom instead of popping.
// A tile always lies in the same place of its level (its column and row modulo four), so when the camera moves
// on only the tiles that are new are loaded and handed to the graphics chip; the others stay where they are.
// Coarse tiles come first, and in a flight a level is only asked for when its tiles stay in sight long enough
// to be of use: a ship at 40 km crosses the finest ones faster than any network brings them.
//
// Imagery: Sentinel-2 cloudless 2016 by EOX IT Services GmbH, CC BY 4.0 (about 10 m a pixel at its finest).

export const EOX = {
  url: (z, r, c) => `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless/default/WGS84/${z}/${r}/${c}.jpg`,
  maxZ: 13,
  credit: 'Sentinel-2 cloudless 2016 by EOX (Copernicus Sentinel data 2016 & 2017)',
  link: 'https://s2maps.eu',
};

const N = 4, TS = 256, LS = N * TS;   // tiles per side of a level, tile size, level size in px
const FADE = 450;                     // ms a tile takes to fade in
const STAY = .8;                      // seconds a tile has to stay under the camera to be worth asking for
const PUTS = 4;                       // tiles handed to the graphics chip in one picture, at most
const AGAIN = 6000;                   // ms before a tile that failed is asked for again
/** the zoom steps of a stack of `levels` that begins at zoom `top`: one by one, and with few levels in larger steps further out, so the stack always reaches as far */
export const steps = (top, levels) => { const o = levels >= 8 ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 1, 2, 4, 6]; return o.slice(0, levels).map(d => top - d).filter(z => z > 3); };   // below zoom 4 the 4K base map is as sharp
const mod = (a, n) => ((a % n) + n) % n;
// Uploads bind on a spare texture unit: binding on whatever unit happens to be active once left the readiness
// texture on the planet's night-lights unit, and the night side drew it as solid red.
const SPARE = gl => gl.activeTexture(gl.TEXTURE15);

export class Imagery {
  constructor(gl, levels) {
    this.gl = gl; this.L = levels; this.cache = new Map(); this.inflight = new Map(); this.alive = true;
    SPARE(gl); this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 11, gl.RGBA8, LS, LS, levels);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);   // round and round: see above
    const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    // how far in each tile has faded: one byte per tile, N wide, N * levels tall
    this.rdy = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.rdy);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, N, N * levels);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    this.a = new Uint8Array(N * N * levels); this.at = new Float64Array(N * N * levels); this.key = new Array(N * N * levels).fill(''); this.box = new Float32Array(4 * levels); this.org = new Float32Array(3 * levels); this.n = 0; this.fail = new Map(); this.was = null; this.pace = 0;
    this.lay = new Array(levels).fill(-1);   // which zoom step lies in which layer of the texture: a step keeps its layer while it is needed, so one step up or down replaces one layer and not all
    this.mipAt = 0; this.mipDue = false; this.onLoad = null;
  }
  /** how fast the ground goes by, in degrees a second: up at once, down a little later, so one slow picture does not set off a hundred requests */
  speed(lon, lat, now) {
    const w = this.was; this.was = { lon, lat, now }; if (!w || now <= w.now) return this.pace; const dt = (now - w.now) / 1000; if (dt > 1) return (this.pace = 0);
    let d = Math.abs(lon - w.lon) % 360; if (d > 180) d = 360 - d; const v = Math.hypot(d * Math.cos(lat * Math.PI / 180), lat - w.lat) / dt; return (this.pace = Math.max(Math.min(v, 7), this.pace * Math.exp(-dt / .25)));
  }
  // centre (lon, lat in degrees) and the ground one screen pixel covers there (degrees). Returns true while fading.
  update(lon, lat, pxDeg, on) {
    const gl = this.gl, now = performance.now();
    if (!on) { this.n = 0; return false; }
    const zs = steps(Math.max(4, Math.min(EOX.maxZ, Math.ceil(Math.log2(180 / TS / Math.max(pxDeg, 1e-9))))), this.L), pace = this.speed(lon, lat, now);
    this.n = zs.length; const want = []; let moving = false;
    for (const z of zs) if (!this.lay.includes(z)) this.lay[this.lay.findIndex(x => !zs.includes(x))] = z;
    for (let k = 0; k < this.n; k++) {
      const z = zs[k], sp = 180 / 2 ** z, cols = 2 ** (z + 1), rows = 2 ** z;
      const cf = mod((lon + 180) / sp, cols), rf = (90 - lat) / sp;
      const c0 = Math.round(cf) - N / 2, r0 = Math.max(0, Math.min(rows - N, Math.round(rf) - N / 2));
      const la = this.lay.indexOf(z), slow = pace * STAY < sp || k === this.n - 1; if (!slow) moving = true;
      this.box.set([c0 * sp / 360, r0 * sp / 180, N * sp / 360, N * sp / 180], k * 4); this.org.set([mod(c0, N) / N, mod(r0, N) / N, la], k * 3);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const c = mod(c0 + i, cols), r = r0 + j, a = c % N, b = r % N, q = la * N * N + b * N + a, key = z + '/' + r + '/' + c;
        if (this.key[q] !== key) { this.key[q] = key; if (this.a[q]) this.dirtyRdy = true; this.a[q] = 0; this.at[q] = 0; }   // another tile's place now
        if (this.at[q] === 0) want.push({ q, la, a, b, key, z, r, c, slow, pr: k * 10 - Math.hypot(i - 1.5, j - 1.5) });
      }
    }
    // coarse first, then from the middle out. What we already hold goes straight in, a few in each picture; the rest is fetched, at most eight at a time
    want.sort((a, b) => b.pr - a.pr); let puts = PUTS, left = false;
    for (const w of want) {
      const img = this.cache.get(w.key); if (img) { if (puts-- > 0) { this.put(w.la, w.a, w.b, img); this.a[w.q] = 255; this.at[w.q] = -1; this.dirtyRdy = true; } else left = true; continue; }
      if (w.slow && this.inflight.size < 8 && !this.inflight.has(w.key) && !(now < this.fail.get(w.key))) this.fetch(w);
    }
    // fades
    let fading = false;
    for (let q = 0; q < this.L * N * N; q++) { const t = this.at[q]; if (t > 0) { const x = Math.min(1, (now - t) / FADE), e = x * x * (3 - 2 * x); const b = Math.round(e * 255); if (b !== this.a[q]) { this.a[q] = b; this.dirtyRdy = true; } if (x < 1) fading = true; else this.at[q] = -1; } }
    if (this.dirtyRdy) { SPARE(gl); gl.bindTexture(gl.TEXTURE_2D, this.rdy); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N * this.L, gl.RED, gl.UNSIGNED_BYTE, this.a); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); this.dirtyRdy = false; }
    if (this.mipDue && now - this.mipAt > 220) { SPARE(gl); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); this.mipAt = now; this.mipDue = false; }
    return fading || left || moving || this.mipDue || this.inflight.size > 0;
  }
  fetch(w) {
    const img = new Image(); img.crossOrigin = 'anonymous'; img.decoding = 'async';
    this.inflight.set(w.key, img);
    img.onload = () => {
      this.inflight.delete(w.key); if (!this.alive) return;
      this.cache.set(w.key, img); if (this.cache.size > 320) this.cache.delete(this.cache.keys().next().value);
      const q = w.q; if (this.key[q] === w.key && this.at[q] === 0) { this.put(w.la, w.a, w.b, img); this.at[q] = performance.now(); }   // still wanted where it was asked for
      this.onLoad && this.onLoad();
    };
    img.onerror = () => { this.inflight.delete(w.key); if (this.fail.size > 200) this.fail.clear(); this.fail.set(w.key, performance.now() + AGAIN); };
    img.src = EOX.url(w.z, w.r, w.c);
  }
  put(la, i, j, img) {
    const gl = this.gl; SPARE(gl); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex);
    gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, i * TS, j * TS, la, TS, TS, 1, gl.RGBA, gl.UNSIGNED_BYTE, img); this.mipDue = true;
  }
  bind(gl, u, unitImg, unitRdy) {
    gl.activeTexture(gl.TEXTURE0 + unitImg); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex); gl.uniform1i(u.uImg, unitImg);
    gl.activeTexture(gl.TEXTURE0 + unitRdy); gl.bindTexture(gl.TEXTURE_2D, this.rdy); gl.uniform1i(u.uRdy, unitRdy);
    gl.uniform1i(u.uLvN, this.n); if (u['uLv[0]']) { gl.uniform4fv(u['uLv[0]'], this.box); gl.uniform3fv(u['uLo[0]'], this.org); }
  }
  dispose() { this.alive = false; const gl = this.gl; gl.deleteTexture(this.tex); gl.deleteTexture(this.rdy); this.cache.clear(); }
}

// the shader half: paint the base colour over with every level that covers this point, coarse to fine
export const IMAGERY_GLSL = (levels) => `
uniform mediump sampler2DArray uImg; uniform sampler2D uRdy; uniform int uLvN; uniform vec4 uLv[${levels}]; uniform vec3 uLo[${levels}];   // uLo: where the level's first tile lies in its texture, and in which layer
vec3 imagery(vec3 base){
  vec3 c = base;
  for (int k = ${levels - 1}; k >= 0; k--) {
    if (k >= uLvN) continue;
    vec4 b = uLv[k]; vec2 l = vec2(fract(vUV.x - b.x)/b.z, (vUV.y - b.y)/b.w);
    if (l.x < 0. || l.x >= 1. || l.y < 0. || l.y >= 1.) continue;
    ivec2 ti = (ivec2(l*${N}.) + ivec2(uLo[k].xy*${N}. + .5)) & ${N - 1}; float a = texelFetch(uRdy, ivec2(ti.x, int(uLo[k].z)*${N} + ti.y), 0).r;
    float e = min(min(l.x, 1. - l.x), min(l.y, 1. - l.y)); a *= smoothstep(0., .07, e);
    if (a > 0.) c = mix(c, texture(uImg, vec3(l + uLo[k].xy, uLo[k].z)).rgb, a);
  }
  return c;
}`;
