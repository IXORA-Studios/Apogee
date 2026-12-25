// Draws the ring of launches: one planet, one light, silhouettes that are flat pictures of distance. WebGL 2, no library,
// no models. Nothing is drawn while nothing moves.
const H = '#version 300 es\nprecision highp float;precision highp sampler2D;\n';
const COMMON = `
uniform vec3 uEye; uniform vec4 uCam; uniform float uDark, uFog;
const vec3 LGT = vec3(-.5605, .6005, .5705);
vec4 proj(vec3 w){ vec3 p = w - uEye; float d = -p.z; return vec4(uCam.x*p.x + uCam.z*d, uCam.y*p.y + uCam.w*d, 1.0025*d - 10.0125, d); }
vec3 haze(){ return uDark > .5 ? vec3(.098,.108,.112) : vec3(.894,.881,.856); }
vec3 fogged(vec3 c, float d){ float f = 1. - exp(-pow(max(d - uFog, 0.) / (uFog * .92 + 60.), 1.25)); return mix(c, haze(), clamp(f, 0., 1.)); }
vec3 ink(float s){ return s < .5 ? vec3(.97,.98,.97) : s < 1.5 ? vec3(.30,.93,.60) : vec3(.98,.70,.28); }
`;
const HAIR = `float hair(float f){ float w = max(fwidth(f), 1e-5); return (1. - clamp((.5 - abs(fract(f) - .5)) / w - .2, 0., 1.)) * clamp(1.15 - w * 26., .2, 1.); }
`;
// ---- the background: haze, a breath of pearl, and the app's own planet
const SKY = H + COMMON + `
uniform sampler2D uTex; uniform vec2 uRes; uniform vec4 uPl; uniform mat3 uB; uniform float uPA; uniform vec4 uPin; uniform float uLow, uFoot; out vec4 o;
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
  if (e > 0.) { vec3 N = normalize(uB * vec3(n, nz)); vec2 uv = vec2(atan(N.y, N.x) / (2. * PI) + .5, .5 - asin(clamp(N.z, -1., 1.)) / PI), tx = vec2(1. / 2048., 1. / 1024.);
    float lat = asin(clamp(N.z, -1., 1.)), lon = atan(N.y, N.x), sl = sin(lat), cla = cos(lat), cl = max(cla, .06); vec3 E = vec3(-sin(lon), cos(lon), 0.), Nn = vec3(-sl * cos(lon), -sl * sin(lon), cla);
    // one step across the screen, worked out from the sphere itself: no seam at the date line, no derivative at the rim
    float px = 1. / (uPl.z * max(nz, .12)); vec2 dx = vec2(px / (2. * PI * cl), 0.), dy = vec2(0., px / PI);
    vec4 t = textureGrad(uTex, uv, dx, dy); float h = t.r, m = t.g, K = 34.;
    float sx = (textureGrad(uTex, uv + vec2(tx.x, 0.), dx, dy).r - textureGrad(uTex, uv - vec2(tx.x, 0.), dx, dy).r) * K / (2. * cl), sy = (textureGrad(uTex, uv - vec2(0., tx.y), dx, dy).r - textureGrad(uTex, uv + vec2(0., tx.y), dx, dy).r) * K / 2.;
    vec3 nn = normalize(N - sx * E - sy * Nn), Lw = uB * LGT; float dl = dot(nn, Lw), dN = dot(N, Lw), wm = max(fwidth(m), .02), il = clamp((m - .5) / min(wm, .5) + .5, 0., 1.);
    vec3 land = D > .5 ? vec3(.2,.212,.218) : vec3(.95,.94,.918), sea = D > .5 ? vec3(.088,.099,.105) : vec3(.80,.785,.752);
    vec3 p = mix(sea * (.95 + .06 * dN), land * (D > .5 ? .6 + .6 * max(dl, 0.) : .7 + .34 * dl), il);
    float f = h * 22.12, w = clamp(fwidth(f), 1e-4, 1.), df = abs(fract(f - .5) - .5) / w, ln = (1. - clamp(df - .2, 0., 1.)) * step(.03, h) * il * clamp(1.6 - w * 3., 0., 1.);
    p = mix(p, dl > dN ? vec3(D > .5 ? .8 : 1.) : (D > .5 ? vec3(0.) : vec3(.5,.52,.52)), ln * (D > .5 ? .2 : .34));
    // a whole globe carries its own shade; a horizon stays pale
    p *= mix(1., mix(D > .5 ? .55 : .74, 1.04, smoothstep(-.35, .75, dN)), 1. - uLow);
    float q3 = pow(1. - nz, 2.6); p = mix(p, haze() * (D > .5 ? 1.5 : 1.035), clamp(.2 * uFoot + q3 * mix(.6, .9, uLow), 0., 1.));
    p = mix(p, haze(), smoothstep(.56, .98, s.y) * .8 * uFoot); c = mix(c, p, e * uPA);
    if (uPin.z > 0.) { float d = distance(q, uPin.xy), u = uPin.w; c = mix(c, vec3(.08,.09,.09), uPin.z * smoothstep(6.4 * u, 5.4 * u, d)); c = mix(c, vec3(.97), uPin.z * smoothstep(5. * u, 4.2 * u, d)); c = mix(c, vec3(.16,.72,.44), uPin.z * smoothstep(2.6 * u, 1.8 * u, d)); } }
  o = vec4(c, 1.);
}`;
const QV = H + 'in vec2 aP; void main(){ gl_Position = vec4(aP, .99999, 1.); }';
// ---- the deck. rows: 0 shell, 1 the lit cut, 2 graphite, 3 a mark, 4 slats
const DV = H + COMMON + `
in vec4 aP; in vec2 aN; uniform float uK, uS0, uAbs; uniform vec2 uSpan; out vec3 vW, vN; out float vS, vD, vZ; flat out float vM;
void main(){ float ds = uAbs > .5 ? aP.x - uS0 : mix(uSpan.x, uSpan.y, aP.x), a = uK * ds, k = uK, sn = sin(a), cs = cos(a);
  vW = vec3(sn / k + aP.z * sn, aP.y, (cs - 1.) / k + aP.z * cs); vN = vec3(aN.x * sn, aN.y, aN.x * cs); vS = ds + uS0; vZ = aP.z; vM = aP.w; gl_Position = proj(vW); vD = gl_Position.w; }`;
const DF = H + COMMON + HAIR + `
in vec3 vW, vN; in float vS, vD, vZ; flat in float vM; uniform vec4 uAO[20]; uniform int uNA; uniform vec4 uG; uniform vec4 uPool; uniform float uA; out vec4 o;
void main(){
  float D = uDark; int m = int(vM + .5); vec3 N = normalize(vN);
  if (m == 3) { vec3 c = fogged(D > .5 ? vec3(.62,.65,.65) : vec3(.27,.29,.295), vD); o = vec4(c * uA, uA); return; }
  vec3 a = m == 1 ? vec3(.062,.069,.072) : m == 2 || m == 4 ? (D > .5 ? vec3(.115,.125,.13) : vec3(.20,.215,.222)) : (D > .5 ? vec3(.31,.33,.338) : vec3(.945,.936,.912));
  float ao = 1., sh = 1., ring = 0.;
  bool up = N.y > .7 && vW.y > -1.;
  if (m == 4) { // slats: one standard blade, repeated all the way round
    float f = vS / 1.35, w = fwidth(f), t = fract(f), blade = smoothstep(.0, .05 + w, t) * smoothstep(.62 + w, .56, t), lit = smoothstep(.16 + w, .02, t); float flat_ = clamp(w * 2.4 - .35, 0., 1.);
    float dp = smoothstep(-10.4, -6.2, vW.y); vec3 bl = a * (1.25 + 1.6 * lit) + (D > .5 ? .02 : .045) * lit, gap = a * .28; a = mix(mix(gap, bl, blade), a * .86, flat_); ao = mix(.62, 1., 1. - dp * .75); }
  if (up) for (int i = 0; i < uNA; i++) { vec2 r = vW.xz - uAO[i].xy; float R = uAO[i].z, d = length(r), k = uAO[i].w;
    ao *= 1. - k * .42 * exp(-max(d / R - .72, 0.) * 2.6);
    float al = dot(r, vec2(.70, -.714)), pe = abs(dot(r, vec2(.714, .70))); sh = min(sh, 1. - k * .52 * smoothstep(R * .8 + al * .05, R * .45, pe) * smoothstep(-.2, .6, al) * exp(-max(al, 0.) / 34.));
    // each rocket's plate: two cuts and four clamps, drawn, not built
    float w = max(fwidth(d), .02), c1 = abs(d - R - 1.35), c2 = abs(d - R - 2.5), an = atan(r.y, r.x), cp = step(abs(fract(an / 1.5708 + .5) - .5), .06) * step(R + 1.35, d) * step(d, R + 2.5); ring = max(ring, k * max(max(smoothstep(.13 + w, .13, c1), .7 * smoothstep(.07 + w, .07, c2)), cp * .8)); }
  float nl = max(dot(N, LGT), 0.); vec3 key = D > .5 ? vec3(.44,.47,.47) : vec3(.64,.625,.595), amb = D > .5 ? vec3(.17,.185,.19) : mix(vec3(.47,.46,.445), vec3(.525,.525,.52), N.y * .5 + .5);
  vec3 c = a * (key * nl * sh + amb * ao);
  if (m == 0) { float w = max(fwidth(vS / 18.), 1e-5), j1 = hair(vS / 18.), j2 = hair((vS - .22) / 18.); if (!up || vZ > -6.6) { c *= 1. - j1 * .20; c += j2 * (D > .5 ? .018 : .05); }
    if (N.y > .2 && N.y < .95) c += (D > .5 ? vec3(.10,.11,.11) : vec3(.10)) ;                                        // a chamfer catches the light
    if (!up && vW.y < -11.) { c *= mix(1., .90, smoothstep(-14., -60., vW.y)); c *= 1. - .10 * hair((vW.y + 26.) / 30.); c *= mix(.74, 1., smoothstep(-11., -13.4, vW.y)); } }
  if (up) c = mix(c, a * (D > .5 ? .10 : .22), ring * .85);
  // the light in the cut: the time left until the next liftoff
  vec3 gc = ink(uG.w); float g = smoothstep(uG.x - .6, uG.x + .2, vS) * smoothstep(uG.y + .6, uG.y - .2, vS) * uG.z;
  if (m == 1) { float wall = smoothstep(.32, 0., abs(vW.y + 3.62)) + smoothstep(.32, 0., abs(vW.y + 4.4)); { vec3 li = gc * 1.02 + wall * (uG.w > 1.5 ? vec3(.06,.10,.10) : vec3(.28)); c = mix(c, li, g * clamp(.62 + wall * .4, 0., 1.)); } }
  else if (N.y < .5) c += g * gc * (D > .5 ? .46 : .30) * exp(-min(abs(vW.y + 3.5), abs(vW.y + 4.5)) * 1.7);
  if (up && uPool.z > 0.) { vec2 r = vW.xz - uPool.xy; float d = length(r * vec2(1., .8)); c += ink(uPool.w) * uPool.z * (D > .5 ? .30 : .17) * exp(-d / 6.5); }
  float al = uA; o = vec4(mix(fogged(c, vD), c, m == 1 ? g * .6 : 0.) * al, al);
}`;
// ---- a silhouette: two triangles and a distance picture. The edge carries the state
const SV = H + COMMON + `
in vec2 aP; uniform vec4 uPos; uniform vec4 uCell; out vec2 vU; out float vD, vY;
void main(){ float m = uCell.y * uPos.w; vec3 w = uPos.xyz + vec3((aP.x - .5) * 96. * m, (aP.y * 512. - 17.) * m, 0.); vU = vec2((aP.x * 95. + .5 + uCell.x * 96.) / uCell.z, 1. - aP.y); vY = (aP.y * 512. - 17.) / 478.; gl_Position = proj(w); vD = gl_Position.w; }`;
const SF = H + COMMON + `
in vec2 vU; in float vD, vY; uniform sampler2D uSil; uniform vec4 uSt; uniform vec4 uCell; out vec4 o;   // state, solid 0..1, edge strength, person
float D0(vec2 u){ return (texture(uSil, u).r - .5) * 32.; }
void main(){
  vec2 t = vec2(1. / uCell.z, 1. / 512.); float d = D0(vU), w = max(fwidth(d), .02), body = clamp(d / w + .5, 0., 1.); vec2 g = vec2(D0(vU + vec2(t.x, 0.)) - D0(vU - vec2(t.x, 0.)), D0(vU - vec2(0., t.y)) - D0(vU + vec2(0., t.y))); g /= max(length(g), .4);
  float D = uDark, lit = .34 + .66 * smoothstep(-.35, .95, dot(-g, vec2(-.72, .69)));
  if (uSt.w > .5) { vec3 c = fogged(D > .5 ? vec3(.62,.66,.66) : vec3(.13,.14,.145), vD); o = vec4(c * body, body); return; }
  vec3 e = ink(uSt.x); float white = step(uSt.x, .5);
  // confirmed: graphite, solid. Not confirmed: a pale shape in the haze
  vec3 deep = D > .5 ? mix(vec3(.030,.035,.037), vec3(.075,.085,.09), vY) : mix(vec3(.175,.19,.195), vec3(.115,.126,.13), vY), pale = D > .5 ? vec3(.23,.25,.255) : vec3(.72,.715,.70);
  float al = mix(D > .5 ? .52 : .62, 1., uSt.y); vec3 c = mix(pale, deep, uSt.y); c += (D > .5 ? .018 : .035) * smoothstep(0., 13., d) * uSt.y;                       // a little body toward the middle
  c = mix(c, haze(), (1. - smoothstep(-.02, .20, vY)) * .22);
  float px = max(w, .001), line = exp(-max(d, 0.) / max(px * 1.15, .55)), soft = exp(-max(d, 0.) / 3.4), k = uSt.z;
  c = mix(c, mix(e, vec3(1.), .30), clamp(line * lit * (.62 + .38 * k) * mix(.85, 1., k), 0., 1.)); c += e * soft * lit * (.10 + .34 * k) * (1. - white * .45);
  c = fogged(c, vD); float fogA = clamp(1. - max(vD - uFog, 0.) / (uFog * 2.4 + 60.), .16, 1.);
  // what shines past the edge
  float out_ = (1. - body) * max(exp(d / 4.2) - .024, 0.) * (.16 + .74 * k) * (.35 + .65 * lit) * fogA * (white > .5 ? (D > .5 ? .5 : .75) : 1.);
  vec3 oc = D > .5 ? e : mix(e, vec3(1.), .12); float a = body * al * mix(1., fogA, .0) ; o = vec4(c * a + oc * out_ * (D > .5 ? .85 : .8), a + out_ * (D > .5 ? .25 : .8));
}`;
/** how many rockets nobody has drawn yet can stand on the ring at once */
export const SPARE = 12;
export class Stage {
  constructor(cv) {
    const gl = this.gl = cv.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'low-power' }); if (!gl) throw new Error('no webgl2'); this.cv = cv; this.tris = 0;
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
    const prog = (v, f) => { const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, v)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, f)); ['aP', 'aN'].forEach((n, i) => gl.bindAttribLocation(p, i, n)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a.replace('[0]', '')] = gl.getUniformLocation(p, a); } return { p, u }; };
    this.sky = prog(QV, SKY); this.dk = prog(DV, DF); this.sl = prog(SV, SF);
    this.tri = this.mesh([-1, -1, 3, -1, -1, 3], [[0, 2, 0]], 8); this.quad = this.mesh([0, 0, 1, 0, 1, 1, 0, 1], [[0, 2, 0]], 8, [0, 1, 2, 0, 2, 3]);
    // the ring's section, from the inside out: parapet, track, deck, walkway, lip, band, the lit cut, the slats, the shell
    const X = [[0, 1, 144]];
    this.ringM = this.strip([[-19.4, -34, -19.4, -4.6, 4], [-19.4, -4.6, -18.3, -4.2, 0], [-18.3, -4.2, -18.3, .5, 0], [-18.3, .5, -17.9, .9, 0], [-17.9, .9, -17.2, .9, 0], [-17.2, .9, -16.9, 0, 0], [-16.9, 0, -7.6, 0, 0], [-7.6, 0, -7.6, -.5, 2], [-7.6, -.5, -6.5, -.5, 2], [-6.5, 0, 9.6, 0, 0], [9.6, 0, 9.9, -.4, 0], [9.9, -.4, 13.7, -.4, 0],
      ...this.front(0)], X);
    this.sil = this.tex(); this.relT = this.tex(); this.hasTex = this.hasSil = false;
  }
  front(z) { return [[13.7 + z, -.4, 14.7 + z, -1.2, 0], [14.7 + z, -1.2, 14.8 + z, -3.6, 0], [14.8 + z, -3.6, 13.6 + z, -3.6, 1], [13.6 + z, -3.6, 13.6 + z, -4.4, 1], [13.6 + z, -4.4, 14.8 + z, -4.4, 1], [14.8 + z, -4.4, 14.8 + z, -5.5, 0], [14.8 + z, -5.5, 12.9 + z, -6.2, 2], [12.9 + z, -6.2, 12.9 + z, -10.4, 4], [12.9 + z, -10.4, 15.6 + z, -11.6, 0], [15.6 + z, -11.6, 16.4 + z, -46, 0], [16.4 + z, -46, 16.4 + z, -460, 0]]; }
  tex() { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)); return t; }
  mesh(v, at, st, idx) { const gl = this.gl, a = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(a); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW); for (const [l, n, o] of at) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, st, o); } if (idx) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW); } gl.bindVertexArray(null); return { v: a, b, n: idx ? idx.length : v.length / (st / 4), idx: !!idx }; }
  go(m, mode) { const gl = this.gl; gl.bindVertexArray(m.v); if (m.idx) gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); else gl.drawArrays(mode ?? gl.TRIANGLES, 0, m.n); if (mode === undefined) this.tris += m.n / 3; }
  strip(rows, xs) { const v = [], i = []; let k = 0; for (const [z0, y0, z1, y1, m] of rows) { const l = Math.hypot(z1 - z0, y1 - y0), nz = -(y1 - y0) / l, ny = (z1 - z0) / l; for (const [a, b, n] of xs) for (let s = 0; s <= n; s++) { const x = a + (b - a) * s / n; v.push(x, y0, z0, m, nz, ny, x, y1, z1, m, nz, ny); if (s) i.push(k - 2, k - 1, k, k, k - 1, k + 1); k += 2; } } return this.mesh(v, [[0, 4, 0], [1, 2, 16]], 24, i); }
  marks(list) { if (this.mk) { this.gl.deleteBuffer(this.mk.b); this.gl.deleteVertexArray(this.mk.v); } const v = [], i = []; let k = 0; for (const [s, y0, y1, w] of list) { for (const [x, y] of [[s - w / 2, y0], [s + w / 2, y0], [s + w / 2, y1], [s - w / 2, y1]]) v.push(x, y, 14.86, 3, 1, 0); i.push(k, k + 1, k + 2, k, k + 2, k + 3); k += 4; } this.mk = this.mesh(v, [[0, 4, 0], [1, 2, 16]], 24, i); }
  image(t, img, ch) { const gl = this.gl, W = img.width, Ht = ch === 2 ? img.height / 2 : img.height, c = document.createElement('canvas'); c.width = W; c.height = img.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, W, img.height).data, n = W * Ht; gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (ch === 2) { const o = new Uint8Array(n * 2); for (let i = 0; i < n; i++) { o[i * 2] = d[i * 4]; o[i * 2 + 1] = d[(i + n) * 4]; } gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG8, W, Ht, 0, gl.RG, gl.UNSIGNED_BYTE, o); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); this.hasTex = true; }
    else { this.SW = W + 96 * SPARE; const o = new Uint8Array(this.SW * Ht); for (let y = 0; y < Ht; y++) for (let q = 0; q < W; q++) o[y * this.SW + q] = d[(y * W + q) * 4]; gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, this.SW, Ht, 0, gl.RED, gl.UNSIGNED_BYTE, o); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); this.hasSil = true; this.cells = W / 96; }
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); if (ch === 2) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, ch === 2 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); }
  relief(img) { this.image(this.relT, img, 2); }
  shapes(img) { this.image(this.sil, img, 1); }
/** a made outline goes into one of the free places behind the drawn ones; returns its place */
  spare(n, data) { const gl = this.gl, c = this.cells + n; gl.bindTexture(gl.TEXTURE_2D, this.sil); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texSubImage2D(gl.TEXTURE_2D, 0, c * 96, 0, 96, 512, gl.RED, gl.UNSIGNED_BYTE, data); return c; }
  free() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
  size(w, h, dpr) { const W = Math.round(w * dpr), Hh = Math.round(h * dpr); if (this.cv.width !== W || this.cv.height !== Hh) { this.cv.width = W; this.cv.height = Hh; } this.W = W; this.H = Hh; }
  draw(f) {
    const gl = this.gl; this.tris = 0; gl.viewport(0, 0, this.W, this.H); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const use = (P, s) => { gl.useProgram(P.p); const u = P.u; if (s) { gl.uniform3fv(u.uEye, s.eye); gl.uniform4fv(u.uCam, s.cam); gl.uniform1f(u.uFog, s.fog); } u.uDark && gl.uniform1f(u.uDark, f.dark); return u; };
    const bind = (n, t) => { gl.activeTexture(gl.TEXTURE0 + n); gl.bindTexture(gl.TEXTURE_2D, t); };
    const sky = () => { const u = use(this.sky, { eye: [0, 0, 0], cam: [1, 1, 0, 0], fog: 1 }); gl.depthFunc(gl.LEQUAL); bind(0, this.relT); gl.uniform1i(u.uTex, 0); gl.uniform2f(u.uRes, this.W, this.H); gl.uniform4fv(u.uPl, f.planet); gl.uniformMatrix3fv(u.uB, false, f.basis); gl.uniform1f(u.uPA, this.hasTex ? 1 : 0); gl.uniform4fv(u.uPin, f.pin); gl.uniform1f(u.uLow, f.low); gl.uniform1f(u.uFoot, f.foot); gl.bindVertexArray(this.tri.v); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LESS); };
    const sils = (s) => { if (!this.hasSil) return; const u = use(this.sl, s); bind(0, this.sil); gl.uniform1i(u.uSil, 0); gl.enable(gl.BLEND); gl.depthMask(false); for (const it of s.items) { gl.uniform4f(u.uPos, it.x, it.y, it.z, it.sc || 1); gl.uniform4f(u.uCell, it.c, it.m, this.SW, 0); gl.uniform4f(u.uSt, it.st, it.solid, it.edge, it.person ? 1 : 0); this.go(this.quad); } gl.depthMask(true); gl.disable(gl.BLEND); };
    const deck = (s, m, k) => { const u = use(this.dk, s); gl.uniform1f(u.uK, k); gl.uniform1f(u.uS0, s.s0); gl.uniform1f(u.uAbs, 0); gl.uniform2f(u.uSpan, s.span[0], s.span[1]); gl.uniform1f(u.uA, 1); gl.uniform4fv(u.uG, s.green); gl.uniform4fv(u.uPool, s.pool); const A = new Float32Array(80); s.ao.forEach((a, i) => A.set(a, i * 4)); gl.uniform4fv(u.uAO, A); gl.uniform1i(u.uNA, s.ao.length); this.go(m); return u; };
    if (!f.ring) sky(); else { const s = f.ring, u = deck(s, this.ringM, s.k); if (this.mk) { gl.enable(gl.BLEND); gl.uniform1f(u.uAbs, 1); this.go(this.mk); gl.disable(gl.BLEND); } sky(); sils(s); }
    gl.bindVertexArray(null);
  }
}
/** An outline made from a rocket's height and width alone, as a distance picture: what a new rocket gets on the day it is announced */
export function outline(h, d, bd = 0, bh = 0) {
  const W = 96, Hh = 512, P = 17, w = d + (bd ? 2 * bd : 0), m = Math.max(h / (Hh - 2 * P), w / (W - 2 * P)), S = 2, c = document.createElement('canvas'); c.width = W * S; c.height = Hh * S; const x = c.getContext('2d', { willReadFrequently: true });
  x.setTransform(S / m, 0, 0, -S / m, W * S / 2, (Hh - P) * S); x.fillStyle = '#fff'; const body = (cx, r, H, nose) => { x.beginPath(); x.moveTo(cx - r, 0); x.lineTo(cx - r, H - nose); x.quadraticCurveTo(cx - r * .98, H - nose * .32, cx, H); x.quadraticCurveTo(cx + r * .98, H - nose * .32, cx + r, H - nose); x.lineTo(cx + r, 0); x.fill(); };
  body(0, d / 2, h, Math.min(h * .2, d * 1.9)); if (bd) for (const s of [-1, 1]) body(s * (d / 2 + bd / 2 + .12), bd / 2, bh, bd * 1.6);
  const im = x.getImageData(0, 0, W * S, Hh * S).data, n = W * S, q = Hh * S, INF = 1e9, edt = on => { const g = new Float32Array(n * q), f = new Float32Array(Math.max(n, q)), v = new Int32Array(Math.max(n, q)), z = new Float32Array(Math.max(n, q) + 1); for (let i = 0; i < n * q; i++) g[i] = (im[i * 4 + 3] > 127) === on ? INF : 0;
    const run = (o, st, L) => { for (let i = 0; i < L; i++) f[i] = g[o + i * st]; let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF; for (let i = 1; i < L; i++) { let s; do { const r = v[k]; s = (f[i] - f[r] + i * i - r * r) / (i - r) / 2; } while (s <= z[k] && --k > -1); k++; v[k] = i; z[k] = s; z[k + 1] = INF; } k = 0; for (let i = 0; i < L; i++) { while (z[k + 1] < i) k++; g[o + i * st] = (i - v[k]) ** 2 + f[v[k]]; } };
    for (let i = 0; i < n; i++) run(i, n, q); for (let j = 0; j < q; j++) run(j * n, 1, n); return g; };
  const a = edt(true), b = edt(false), o = new Uint8Array(W * Hh); for (let y = 0; y < Hh; y++) for (let i = 0; i < W; i++) { const k = (y * S + 1) * n + i * S + 1; o[y * W + i] = Math.max(0, Math.min(255, Math.round((.5 + (Math.sqrt(a[k]) - Math.sqrt(b[k])) / S / 32) * 255))); } return { data: o, m };
}
