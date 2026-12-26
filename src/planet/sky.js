// The planet and the air it stands in, as one shader for the whole app: Launches has its ring in front of it (launch/ring/stage.js),
// and travel.js draws it on its way from one page to the next. WebGL 2, no library. Nothing is drawn while nothing moves.
export const H = '#version 300 es\nprecision highp float;precision highp sampler2D;\n';
export const COMMON = `
uniform vec3 uEye; uniform vec4 uCam; uniform float uDark, uFog;
const vec3 LGT = vec3(-.5605, .6005, .5705);
vec4 proj(vec3 w){ vec3 p = w - uEye; float d = -p.z; return vec4(uCam.x*p.x + uCam.z*d, uCam.y*p.y + uCam.w*d, 1.0025*d - 10.0125, d); }
vec3 haze(){ return uDark > .5 ? vec3(.098,.108,.112) : vec3(.894,.881,.856); }
vec3 fogged(vec3 c, float d){ float f = 1. - exp(-pow(max(d - uFog, 0.) / (uFog * .92 + 60.), 1.25)); return mix(c, haze(), clamp(f, 0., 1.)); }
vec3 ink(float s){ return s < .5 ? vec3(.97,.98,.97) : s < 1.5 ? vec3(.30,.93,.60) : vec3(.98,.70,.28); }
`;
export const QV = H + 'in vec2 aP; void main(){ gl_Position = vec4(aP, .99999, 1.); }';
// On its way (WAY) the planet has the look of the page it leaves and of the page it goes to in it: uApp is how much of the one that
// Now and In orbit have (day and night, the coast's edge, finer relief), uPale how far it has gone into Explore's haze, uSkyA how
// much of the air is there at all, since Now and In orbit have a background of their own. uReal: the globe's Earth skin, the real
// surface by day and the city lights by night.
export const SKY = way => H + (way ? '#define WAY\n' : '') + COMMON + `
uniform sampler2D uTex; uniform vec2 uRes; uniform vec4 uPl; uniform mat3 uB; uniform float uPA; uniform vec4 uPin; uniform float uLow, uFoot; out vec4 o;
#ifdef WAY
uniform float uApp, uNight, uPale, uSkyA, uFloor, uReal, uTuck; uniform vec3 uSun; uniform sampler2D uDay, uLit;
#endif
const float PI = 3.14159265;
void main(){
  vec2 q = vec2(gl_FragCoord.x, uRes.y - gl_FragCoord.y), s = q / uRes; float D = uDark;
  vec3 top = D > .5 ? vec3(.064,.071,.075) : vec3(.973,.968,.953), c = mix(top, haze(), smoothstep(-.05, .8, s.y));
  float l = exp(-dot((s - vec2(.12,-.05)) * vec2(1.2,1.5), (s - vec2(.12,-.05)) * vec2(1.2,1.5)) * 2.2); c += l * (D > .5 ? vec3(.035,.04,.04) : vec3(.03,.028,.026));
  // the pearl of the Now page: lilac, mint, peach. It follows the planet's edge
  float hy = clamp(1. - (uRes.y - (uPl.y - uPl.z)) / uRes.y, .2, .92), b = exp(-pow((s.y - hy - .05) / .27, 2.)); vec3 pr = vec3(.80,.77,.93) * exp(-pow((s.x - .1) / .24, 2.)) + vec3(.74,.92,.84) * exp(-pow((s.x - .52) / .22, 2.)) + vec3(.97,.87,.76) * exp(-pow((s.x - .93) / .2, 2.));
  float pw = b * clamp(dot(pr, vec3(.36)), 0., 1.); c = mix(c, D > .5 ? pr * .22 : pr, pw * (D > .5 ? .24 : .35));
  vec2 n = vec2(q.x - uPl.x, uPl.y - q.y) / uPl.z; float r2 = dot(n, n), rr = min(r2, .9999), nz = sqrt(1. - rr), e = clamp((1. - sqrt(r2)) * uPl.z + .5, 0., 1.);
  // the glow behind the Earth: a thin bright breath at the edge and a wide faint one, stronger toward the light
  { float dd = max(sqrt(r2) - 1., 0.) * uPl.z / uRes.y, side = .72 + .28 * dot(normalize(n + 1e-5), normalize(vec2(-.6, .8))); vec3 gt = mix(vec3(.80,.97,.89), vec3(.93,.90,.99), smoothstep(-.7, .5, -n.x)); if (D < .5) c = mix(c, mix(vec3(1.), gt, .45), (exp(-dd / .022) * .40 + exp(-dd / .10) * .24) * side * uPA); else c += gt * (exp(-dd / .020) * .115 + exp(-dd / .10) * .055) * side * uPA; }
#ifdef WAY
  float al = uSkyA; c *= al; e = clamp((1. - sqrt(r2)) * uPl.z + .5 - uTuck, 0., 1.); e *= clamp(uFloor - q.y + .5, 0., 1.);   // on a narrow Now the horizon ends where the tiles begin
#endif
  if (e > 0.) { vec3 N = normalize(uB * vec3(n, nz)); vec2 uv = vec2(atan(N.y, N.x) / (2. * PI) + .5, .5 - asin(clamp(N.z, -1., 1.)) / PI), tx = vec2(1. / 2048., 1. / 1024.);
    float lat = asin(clamp(N.z, -1., 1.)), lon = atan(N.y, N.x), sl = sin(lat), cla = cos(lat), cl = max(cla, .06); vec3 E = vec3(-sin(lon), cos(lon), 0.), Nn = vec3(-sl * cos(lon), -sl * sin(lon), cla);
    // one step across the screen, worked out from the sphere itself: no seam at the date line, no derivative at the rim
    float px = 1. / (uPl.z * max(nz, .12)); vec2 dx = vec2(px / (2. * PI * cl), 0.), dy = vec2(0., px / PI);
    vec4 t = textureGrad(uTex, uv, dx, dy); float h = t.r, m = t.g, K = 34.;
#ifdef WAY
    K = mix(34., 14., uApp);
#endif
    float sx = (textureGrad(uTex, uv + vec2(tx.x, 0.), dx, dy).r - textureGrad(uTex, uv - vec2(tx.x, 0.), dx, dy).r) * K / (2. * cl), sy = (textureGrad(uTex, uv - vec2(0., tx.y), dx, dy).r - textureGrad(uTex, uv + vec2(0., tx.y), dx, dy).r) * K / 2.;
    vec3 nn = normalize(N - sx * E - sy * Nn), Lw = uB * LGT; float dl = dot(nn, Lw), dN = dot(N, Lw), wm = max(fwidth(m), .02), il = clamp((m - .5) / min(wm, .5) + .5, 0., 1.);
    vec3 land = D > .5 ? vec3(.2,.212,.218) : vec3(.95,.94,.918), sea = D > .5 ? vec3(.088,.099,.105) : vec3(.80,.785,.752);
    vec3 p = mix(sea * (.95 + .06 * dN), land * (D > .5 ? .6 + .6 * max(dl, 0.) : .7 + .34 * dl), il);
    float f = h * 22.12, w = clamp(fwidth(f), 1e-4, 1.), df = abs(fract(f - .5) - .5) / w, ln = (1. - clamp(df - .2, 0., 1.)) * step(.03, h) * il * clamp(1.6 - w * 3., 0., 1.);
    p = mix(p, dl > dN ? vec3(D > .5 ? .8 : 1.) : (D > .5 ? vec3(0.) : vec3(.5,.52,.52)), ln * (D > .5 ? .2 : .34));
    // a whole globe carries its own shade; a horizon stays pale
    p *= mix(1., mix(D > .5 ? .55 : .74, 1.04, smoothstep(-.35, .75, dN)), 1. - uLow);
    float q3 = pow(1. - nz, 2.6); p = mix(p, haze() * (D > .5 ? 1.5 : 1.035), clamp(.2 * uFoot + q3 * mix(.6, .9, uLow), 0., 1.));
#ifdef WAY
    if (uApp > .002) {   // the same planet as Now and In orbit draw it (proto/planet.js, proto/globe-shaders.js); uNight: the dark one
      float k = uNight; vec3 la = mix(vec3(.966,.957,.937), vec3(.19,.2,.21), k), se = mix(vec3(.835,.82,.784), vec3(.075,.086,.092), k);
      vec2 lv = vec2(dot(Lw, E) / cl, -dot(Lw, Nn)); lv = lv / max(length(lv), 1e-4) * vec2(dx.x, dy.y) * 3.;
      float inL = clamp((textureGrad(uTex, uv + lv, dx, dy).g - .5) / min(wm, .5) + .5, 0., 1.), inD = clamp((textureGrad(uTex, uv - lv, dx, dy).g - .5) / min(wm, .5) + .5, 0., 1.);
      vec3 a = (mix(se * (.95 + .06 * dN), la * mix(.74 + .3 * dl, .62 + .6 * max(dl, 0.), k), il) + il * (1. - inL) * mix(.22, .14, k)) * (1. - il * (1. - inD) * mix(.16, .35, k)) * (1. - (1. - il) * inL * mix(.13, .3, k));
      a = mix(a, dl > dN ? vec3(mix(1., .92, k)) : mix(vec3(.48,.5,.5), vec3(0.), k), ln * mix(.42, .3, k));
      float sd = dot(N, uSun); a *= mix(mix(.8, .5, k), 1., smoothstep(-.1, .1, sd));
      a = mix(a, vec3(.86 + .1 * cos(lon * 3.), .9, .96 - .06 * cos(lon * 3.)), max(0., 1. - abs(sd) / (max(fwidth(sd), 1e-5) * 1.1)) * mix(.75, .55, k));
      float g = 1. - nz; g *= g * g; a = a * (1. - mix(.14, .12, k) * g) + (.55 + .45 * cos(6.283 * (vec3(0., .33, .67) + dl * .6))) * g * mix(.06, 0., k); p = mix(p, a, uApp); }
    if (uReal > .002) {   // the same as shade(1) in proto/globe-shaders.js
      float sd = dot(N, uSun), day = smoothstep(-.1, .1, sd), g = 1. - nz; g *= g * g;
      vec3 a = pow(textureGrad(uDay, uv, dx, dy).rgb, vec3(1.08)) * (.03 + clamp(dot(nn, uSun) * 1.15 + .06, 0., 1.) * smoothstep(-.12, .05, sd));
      a += (1. - il) * pow(max(dot(reflect(-uSun, N), uB * vec3(0., 0., 1.)), 0.), 90.) * .55 * day * vec3(1., .95, .85);
      a += pow(textureGrad(uLit, uv, dx, dy).rgb, vec3(1.35)) * (1. - day) * 2.1 * vec3(1., .8, .52);
      p = mix(p, mix(a, vec3(.32, .58, 1.) * (.08 + .9 * smoothstep(-.25, .45, sd)), g * .75), uReal); }
    // Explore's great disc: the same planet, so far off in the haze that nothing but its edge is left
    p = mix(p, D > .5 ? mix(vec3(.146,.170,.181), vec3(.170,.198,.210), smoothstep(0., .11, (q.y - uPl.y + uPl.z) / uRes.y)) : mix(vec3(.937,.944,.925), vec3(.928,.933,.913), smoothstep(0., .12, (q.y - uPl.y + uPl.z) / uRes.y)), uPale);
#endif
    p = mix(p, haze(), smoothstep(.56, .98, s.y) * .8 * uFoot);
#ifdef WAY
    c = mix(c, p, e * uPA); al = mix(al, 1., e * uPA);
#else
    c = mix(c, p, e * uPA);
#endif
    if (uPin.z > 0.) { float d = distance(q, uPin.xy), u = uPin.w; c = mix(c, vec3(.08,.09,.09), uPin.z * smoothstep(6.4 * u, 5.4 * u, d)); c = mix(c, vec3(.97), uPin.z * smoothstep(5. * u, 4.2 * u, d)); c = mix(c, vec3(.16,.72,.44), uPin.z * smoothstep(2.6 * u, 1.8 * u, d)); } }
#ifdef WAY
  o = vec4(c, al);
#else
  o = vec4(c, 1.);
#endif
}`;

// ---- the relief: one small picture, height above and land below, unpacked once for everybody
let P = null;
/** @returns {Promise<{ w: number, h: number, data: Uint8Array }>} height and land, two bytes a point */
export const relief = () => P ||= new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = 'ring/relief.webp'; }).then(im => {
  const w = im.width, h = im.height / 2, c = document.createElement('canvas'); c.width = w; c.height = im.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(im, 0, 0);
  const d = x.getImageData(0, 0, w, im.height).data, n = w * h, data = new Uint8Array(n * 2); for (let i = 0; i < n; i++) { data[i * 2] = d[i * 4]; data[i * 2 + 1] = d[(i + n) * 4]; } return { w, h, data };
}).catch(e => { P = null; throw e; });
/** puts it on the graphics chip */
export function reliefTexture(gl, t, r) {
  gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, r.w, r.h, 0, gl.RG, gl.UNSIGNED_BYTE, r.data);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
}

/** a shader program that is made without holding anything up: ready() says when it can be used */
export class Program {
  constructor(gl, v, f, at = []) {
    this.gl = gl; const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; }; this.sh = [sh(gl.VERTEX_SHADER, v), sh(gl.FRAGMENT_SHADER, f)];
    this.p = gl.createProgram(); this.sh.forEach(x => gl.attachShader(this.p, x)); at.forEach((n, i) => gl.bindAttribLocation(this.p, i, n)); gl.linkProgram(this.p); this.u = null; this.far = gl.getExtension('KHR_parallel_shader_compile');
  }
  ready() {
    if (this.u) return true; const gl = this.gl, p = this.p; if (this.far && !gl.getProgramParameter(p, this.far.COMPLETION_STATUS_KHR) && !gl.isContextLost()) return false;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(this.sh.map(x => gl.getShaderInfoLog(x)).filter(Boolean).join('\n') || gl.getProgramInfoLog(p) || 'no program');
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a.replace('[0]', '')] = gl.getUniformLocation(p, a); } this.u = u; return true;
  }
}

/** a picture of the whole Earth, made smaller away from the page's own work: on its way the planet needs no more */
const small = async (src, w, h) => {
  const b = await (await fetch(src)).blob();
  try { return await createImageBitmap(b, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }); } catch { /* an older browser: by hand */ }
  const im = new Image(), u = URL.createObjectURL(b); try { im.src = u; await im.decode(); const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, 0, 0, w, h); return c; } finally { URL.revokeObjectURL(u); }
};

/** the planet on its way: one canvas, one triangle */
export class Sky {
  constructor(cv) {
    const gl = this.gl = cv.getContext('webgl2', { antialias: false, alpha: true, depth: false, powerPreference: 'low-power' }); if (!gl) throw new Error('no webgl2'); this.cv = cv; this.has = this.real = false; this.again = 0;
    this.pr = new Program(gl, QV, SKY(true), ['aP']); this.v = gl.createVertexArray(); gl.bindVertexArray(this.v); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }
  relief(r) { this.t = this.gl.createTexture(); reliefTexture(this.gl, this.t, r); this.has = true; }
  ready() { return this.has && this.pr.ready(); }
  /** the globe wears the Earth skin, or no longer: its two pictures are here only as long as they are needed. real says when they are */
  earth(on) {
    if (on === !!this.want || (on && performance.now() < this.again)) return; this.want = on; const gl = this.gl; if (!on) { this.pics?.forEach(t => gl.deleteTexture(t)); this.pics = null; this.real = false; return; }
    const id = this.job = {}; Promise.all(['tex/earth-day.jpg', 'tex/earth-night.jpg'].map(s => small(s, 2048, 1024))).then(l => {
      if (this.job !== id || !this.want || gl.isContextLost()) return l.forEach(p => p.close?.());
      this.pics = l.map((p, i) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE1 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, p); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); p.close?.(); return t; }); this.real = true;
    }).catch(() => { if (this.job === id) { this.want = false; this.again = performance.now() + 60e3; } });   // offline and never seen: asked for again in a minute at the soonest
  }
  size(w, h) { if (this.cv.width !== w || this.cv.height !== h) { this.cv.width = w; this.cv.height = h; } }
  draw(f) {
    if (!this.ready()) return; const gl = this.gl, u = this.pr.u, W = this.cv.width, Hh = this.cv.height; gl.viewport(0, 0, W, Hh); gl.disable(gl.BLEND); gl.useProgram(this.pr.p); gl.bindVertexArray(this.v); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.t); gl.uniform1i(u.uTex, 0);
    gl.uniform1f(u.uDark, f.dark); gl.uniform2f(u.uRes, W, Hh); gl.uniform4fv(u.uPl, f.planet); gl.uniformMatrix3fv(u.uB, false, f.turn); gl.uniform1f(u.uPA, f.show); gl.uniform4fv(u.uPin, f.pin); gl.uniform1f(u.uLow, f.low); gl.uniform1f(u.uFoot, f.foot); gl.uniform1f(u.uApp, f.app); gl.uniform1f(u.uNight, f.night); gl.uniform1f(u.uPale, f.pale); gl.uniform1f(u.uSkyA, f.air); gl.uniform1f(u.uFloor, f.floor); gl.uniform3fv(u.uSun, f.sun);
    const real = this.real ? f.real || 0 : 0; gl.uniform1f(u.uReal, real); gl.uniform1f(u.uTuck, f.tuck || 0); gl.uniform1i(u.uDay, 1); gl.uniform1i(u.uLit, 2); if (real) this.pics.forEach((t, i) => { gl.activeTexture(gl.TEXTURE1 + i); gl.bindTexture(gl.TEXTURE_2D, t); });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
