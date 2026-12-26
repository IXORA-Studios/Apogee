// The globe's GLSL: the planet and its materials, and the grains of the arrival and material changes.
// Mixed into Logic (logic.js): `this` is the app.

export default {
  gShader() {
    return `#version 300 es
precision highp float;
uniform sampler2D T, Dy, Nt; uniform mat3 M; uniform vec3 S, Lw; uniform float R, swL, swA, hasD, hasN, tt, spread, dur, lightPg, dim, liftAt, bPos, sty, fl, pul, rt; uniform int md0, md1, mdT, kind; uniform vec2 C, TS;
out vec4 o; const float PI = 3.14159265;
vec3 gN, gn, gV, gDay, gLt; float gH, gIsL, gInL, gInD, gDl, gDN, gSd, gDayF, gFres, gF, gW, gTw, gLon, gLum;
vec3 irid(float t) { return .55 + .45 * cos(6.283 * vec3(t, t + .33, t + .67)); }
float h13(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vn3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1, 0, 0)), f.x), mix(h13(i + vec3(0, 1, 0)), h13(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h13(i + vec3(0, 0, 1)), h13(i + vec3(1, 0, 1)), f.x), mix(h13(i + vec3(0, 1, 1)), h13(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
// no sweep: the old surface sublimates in drifting patches everywhere at once; the new one crystallises from the centre out to the limb
float liftT(vec3 wd) { float n = vn3(wd * 2.6) * .7 + vn3(wd * 6.1) * .3; return smoothstep(.2, .8, n); }
vec4 veil(vec4 c, vec2 p) {
  vec3 vc = lightPg > .5 ? vec3(.15, .17, .18) : vec3(0.);
  // 01: where the beam passes, the veil thins and a faint warm light lies on the page
  float bd = sty < .5 && kind == 4 ? exp(-pow((dot(p, normalize(vec2(.62, .55))) - bPos) / .45, 2.)) : 0., dm = dim * (1. - .55 * bd);
  vec4 o = c + (1. - c.a) * vec4(vc * dm, dm);
  float wa = bd * dim * (lightPg > .5 ? .35 : .5); o += (1. - o.a) * vec4(vec3(1., .94, .86) * wa, wa * .6);
  // 02: the boom flashes green-white from the centre
  float fa = fl * exp(-dot(p, p) * .7) * (lightPg > .5 ? .16 : .3); o += vec4(mix(vec3(.4, 1., .66), vec3(1.), lightPg > .5 ? 0. : .45) * fa, fa * .7);
  return o;
}
vec3 shade(int md) {
  if (md == 1) {
    vec3 dc = pow(gDay, vec3(1.08));
    float dif = clamp(dot(gn, S) * 1.15 + .06, 0., 1.) * smoothstep(-.12, .05, gSd);
    vec3 col = dc * (.03 + dif);
    col += (1. - gIsL) * pow(max(dot(reflect(-S, gN), gV), 0.), 90.) * .55 * gDayF * vec3(1., .95, .85);
    col += pow(gLt, vec3(1.35)) * (1. - gDayF) * 2.1 * vec3(1., .8, .52);
    return mix(col, vec3(.32, .58, 1.) * (.08 + .9 * smoothstep(-.25, .45, gSd)), gFres * .75);
  }
  bool D = md == 2;
  vec3 land = D ? vec3(.19, .2, .21) : vec3(.966, .957, .937), sea = D ? vec3(.075, .086, .092) : vec3(.835, .82, .784);
  float lf = D ? .62 + .6 * max(gDl, 0.) : .74 + .3 * gDl, sf = .95 + .06 * gDN;
  float mul = (1. - gIsL * (1. - gInD) * (D ? .35 : .16)) * (1. - (1. - gIsL) * gInL * (D ? .3 : .13)), lip = gIsL * (1. - gInL) * (D ? .14 : .22);
  vec3 col = (mix(sea * sf, land * lf, gIsL) + lip) * mul;
  float dd = abs(fract(gF - .5) - .5) / gW, line = (1. - clamp(dd - .25, 0., 1.)) * step(.03, gH) * gIsL * clamp(1.6 - gW * 3., 0., 1.) * (D ? .3 : .42);
  col = mix(col, gDl > gDN ? vec3(D ? .92 : 1.) : (D ? vec3(0.) : vec3(.48, .5, .5)), line);
  col *= mix(D ? .5 : .8, 1., gDayF);
  col = D ? col + pow(gLt, vec3(1.5)) * (1. - gDayF) * 1.5 * vec3(1., .74, .5) : mix(col, vec3(.97, .7, .5), clamp(pow(gLum, 1.4) * (1. - gDayF) * 1.8, 0., .7));
  float term = max(0., 1. - abs(gSd) / (gTw * 1.1)) * (D ? .55 : .75), pc = cos(gLon * 3.);
  col = mix(col, vec3(.86 + .1 * pc, .9, .96 - .06 * pc), term);
  return col * (1. - (D ? .35 : .14) * gFres) + irid(gDl * .6) * gFres * (D ? .1 : .06);
}
// until the picture of the Earth is there the globe is graphite, and then turns into Earth: hasD goes from 0 to 1
vec3 skin(int md) { return md == 1 && hasD < 1. ? mix(shade(2), shade(1), hasD) : shade(md); }
void main() {
  vec2 p = (gl_FragCoord.xy - C) / R; float r = length(p);
  // the same timing as the particles: each point of the face lifts and lands on its own schedule, left limb first
  float ps = 9., ptl = 9.; if (kind >= 0) { vec2 pc = p / max(r, 1.); vec3 wd = M * vec3(pc, sqrt(max(0., 1. - dot(pc, pc)))); float tS = .11 + spread * .9 * liftT(wd), tL = .11 + dur + spread * (.08 + .92 * min(r, 1.)); ps = (tt - tS) / (tL - tS); ptl = tt - tL; }
  float oldV = kind > 0 ? 1. - smoothstep(liftAt, liftAt + .06 + .04 * (1. - sty), ps) : 0., newV = kind < 0 ? 1. : smoothstep(0., .35, ptl);
  int mdHere = newV > .5 || kind <= 0 ? md1 : md0;
  if (r >= 1.) { float hh = max(0., 1. - (r - 1.) / .09); hh *= hh * hh; vec3 pc = mdHere == 1 ? vec3(.36, .6, 1.) : mix(vec3(.88, .85, .97), vec3(.82, .94, .9), .5 + .5 * p.x); float a = hh * (mdHere == 0 ? .5 : .28) * max(newV, oldV);
    // 02: on landing, a green ring rolls outward from the limb
    if (pul >= 0.) { float rr = 1. + .32 * pul, rg = exp(-pow((r - rr) / (.01 + .02 * pul), 2.)) * (1. - pul) * (1. - pul); vec3 G = lightPg > .5 ? vec3(.1, .6, .36) : vec3(.36, .95, .6); pc = (pc * a + G * rg) / max(a + rg, 1e-4); a += rg * (lightPg > .5 ? .7 : .9); }
    o = veil(vec4(pc * a, a), p); return; }
  float aa = fwidth(r), edge = 1. - smoothstep(1. - aa * 1.5, 1., r);
  vec3 nv = vec3(p, sqrt(1. - r * r)); gN = M * nv; gV = M * vec3(0., 0., 1.);
  float lat = asin(clamp(gN.z, -1., 1.)); gLon = atan(gN.y, gN.x);
  vec2 uv = vec2(gLon / (2. * PI) + .5, .5 - lat / PI), d = 1. / TS, u2 = vec2(fract(uv.x + .5) - .5, uv.y);
  vec2 gx = dFdx(uv), gy = dFdy(uv), gx2 = dFdx(u2), gy2 = dFdy(u2); if (abs(gx2.x) + abs(gy2.x) < abs(gx.x) + abs(gy.x)) { gx = gx2; gy = gy2; }
  vec4 tx = texture(T, uv); gH = tx.r; float m = tx.g;
  float sl = sin(lat), cla = cos(lat), cl = max(cla, .06), so = sin(gLon), co = cos(gLon);
  vec3 E = vec3(-so, co, 0.), Nn = vec3(-sl * co, -sl * so, cla);
  float sx = (texture(T, uv + vec2(d.x, 0.)).r - texture(T, uv - vec2(d.x, 0.)).r) * 14. / (2. * cl), sy = (texture(T, uv - vec2(0., d.y)).r - texture(T, uv + vec2(0., d.y)).r) * 7.;
  gn = normalize(gN - sx * E - sy * Nn); gDl = dot(gn, Lw); gDN = dot(gN, Lw);
  float fm = fwidth(m) + 1e-4; gIsL = clamp((m - .5) / fm + .5, 0., 1.);
  vec2 lv = vec2(dot(Lw, E) / cl, -dot(Lw, Nn)); lv /= max(length(lv), 1e-4);
  vec2 oT = lv * d * 1.6, oP = lv * vec2(1. / (2. * PI * R * cl), 1. / (PI * R)) * 1.8, of = length(oT) > length(oP) ? oT : oP;
  gInL = clamp((texture(T, uv + of).g - .5) / fm + .5, 0., 1.); gInD = clamp((texture(T, uv - of).g - .5) / fm + .5, 0., 1.);
  gF = gH * 22.12; gW = fwidth(gF) + 1e-4; gSd = dot(gN, S); gTw = fwidth(gSd) + 1e-5; gDayF = smoothstep(-.1, .1, gSd);
  float q = 1. - nv.z; gFres = q * q * q;
  gDay = hasD > 0. ? textureGrad(Dy, uv, gx, gy).rgb : vec3(.55); gLt = hasN > 0. ? textureGrad(Nt, uv, gx, gy).rgb * hasN : vec3(0.); gLum = dot(gLt, vec3(.3, .5, .2));
  // a new pick mid-flight: whatever already landed melts from the old target into the new one
  vec3 col = rt < 1. ? mix(skin(mdT), skin(md1), rt) : skin(md1); float al0 = 1.;
  if (kind >= 0) {
    // between the two: a faint glass core, so the points have a planet to leave and to return to
    bool Lp = lightPg > .5; vec3 cc = Lp ? vec3(.88, .87, .84) : vec3(.11, .12, .13); float ca = (Lp ? .14 : .42) + gFres * (Lp ? .3 : .35);
    vec3 c0 = kind > 0 ? skin(md0) : cc; col = mix(mix(cc, c0, oldV), col, newV);
    float fr = exp(-pow(ptl / .07, 2.)) * step(-.2, ptl); col = mix(col, Lp ? vec3(.2, .78, .48) : vec3(.56, .97, .75), fr * .8);
    al0 = max(ca, max(max(oldV, newV), fr * .9));
  }
  float dlon = atan(sin(gLon - swL), cos(gLon - swL));
  col = mix(col, vec3(.25, .88, .54), exp(-pow(dlon / .01, 2.)) * swA * .55); col += (dlon < 0. && dlon > -.4 ? (1. + dlon / .4) * .05 * swA : 0.);
  float al = edge * al0;
  o = veil(vec4(col * al, al), p);
}`;
  },
  gPartVS() {
    return `#version 300 es
precision highp float;
in vec2 cn; in vec4 pd;
uniform sampler2D T, Dy; uniform mat3 M; uniform vec2 C, VP; uniform vec3 Ax; uniform float R, dpr, tt, spread, dur, hasD, lightPg, caus, style, bPos, nK, rt; uniform int kind, md0, md1, mdT;
out vec4 vC; out vec4 vS; out vec3 vG; out float vB;
const float PI = 3.14159265; const vec3 LV = vec3(-.5435, .6126, .5534);
vec3 rotA(vec3 v, vec3 a, float t) { float c = cos(t), s = sin(t); return v * c + cross(a, v) * s + a * dot(a, v) * (1. - c); }
float eio(float x) { x = clamp(x, 0., 1.); return x < .5 ? 4. * x * x * x : 1. - pow(-2. * x + 2., 3.) / 2.; }
#define PSI(v) vec3(sin((v).y*3.91+1.3)*cos((v).z*2.99), sin((v).z*3.45+.7)*cos((v).x*4.37), sin((v).x*2.99+2.1)*cos((v).y*3.68))
// a divergence-free swirl (the curl of a smooth potential): neighbours flow together and never bunch or tear
vec3 curl(vec3 p) { float e = .01; vec3 dx = vec3(e, 0., 0.), dy = vec3(0., e, 0.), dz = vec3(0., 0., e);
  vec3 px = PSI(p + dx) - PSI(p - dx), py = PSI(p + dy) - PSI(p - dy), pz = PSI(p + dz) - PSI(p - dz);
  return vec3(py.z - pz.y, pz.x - px.z, px.y - py.x) / (2. * e); }
vec3 base1(vec3 h, float sd, float u, float e, float env, int k, out float amp) {
  float ep = max(env, 0.);
  if (k == 0) { float a = 1. - e; amp = .03 + .08 * a; return rotA(h, Ax, -a * (2.4 + 2.2 * sd)) * (1. + a * a * (1.2 + 2.6 * sd)); }
  if (k == 1) {
    vec3 fa = PSI(h * 1.35 + vec3(.0, 1.7, 3.1)), ax = normalize(Ax + .75 * fa);
    float sp = .8 + .45 * (fa.x * .5 + .5) + .15 * sd, br = (.12 + .2 * sd) * (env > 0. ? pow(env, 1.2) : env) + .07 * ep * sin(2. * PI * (u * 1.6 + fa.y * .5 + sd * .3));
    amp = .07 * ep; return rotA(h, ax, 2. * PI * e * sp) * (1. + br);
  }
  if (k == 2) {
    vec3 hv = vec3(dot(h, M[0]), dot(h, M[1]), dot(h, M[2]));
    float rr = 1.22 + 1.15 * sd * sd, ph = atan(hv.y, hv.x) + 4.2 * e / pow(rr, 1.5);
    vec3 dv = vec3(cos(ph) * rr, sin(ph) * rr * .34, sin(ph) * rr * .94);
    float m = clamp(ep * 1.3, 0., 1.); amp = .035 * ep;
    return M * mix(hv, dv, m * m * (3. - 2. * m));
  }
  float lat = asin(clamp(h.z, -1., 1.)), band = floor((lat + 1.5708) / .2618), dir = mod(band, 2.) * 2. - 1.;
  float uu = clamp(u * 1.15 - .15 * fract(band * .618), 0., 1.); amp = .015 * sin(PI * uu);
  return rotA(h, vec3(0., 0., 1.), dir * 2. * PI * eio(uu)) * (1. + .1 * sin(PI * uu));
}
// the story: an inhale (0-12%), a sharp release, a long glide home
vec3 pos(vec3 h, float sd, float s, out float envO) {
  float u = clamp(s, 0., 1.), e, env;
  if (kind == 4) { e = u * u * u * (u * (u * 6. - 15.) + 10.); env = sin(PI * u); }
  else { e = eio(u); env = sin(PI * u); }
  envO = env;
  float amp; vec3 b;
  if (kind == 4) { float a1, a2, a3; vec3 b1 = base1(h, sd, u, e, env, 1, a1), b2 = base1(h, sd, u, e, env, 2, a2), b3 = base1(h, sd, u, e, env, 3, a3); amp = .6 * a1 + .3 * a2 + .1 * a3; b = .6 * b1 + .3 * b2 + .1 * b3; }
  else b = base1(h, sd, u, e, env, kind, amp);
  // ribbons: one broad shared swirl, so the cloud travels in bands with gaps between them, like a murmuration
  return b + curl(b * .45 + vec3(u * 1.2 + 3., -u * .8, u * .6)) * amp * (kind == 4 ? .9 : .3);
}
vec3 posE(vec3 h, float sd, float s, out float env, out float ph) {
  float u = clamp(s, 0., 1.), r, spin = 0., R1 = 1.42 + .6 * sd; vec3 d = h;
  vec3 jit = normalize(h + .24 * vec3(sin(sd * 41.), sin(sd * 67. + 1.), sin(sd * 29. + 2.)));
  if (u < .15) { r = 1. + .006 * sin(u * 180. + sd * 30.); env = 0.; ph = 0.; }
  else if (u < .3) { float w = (u - .15) / .15, k = 1. - pow(1. - w, 4.); r = mix(1., R1, k); d = normalize(mix(h, jit, k)); env = 1. - .7 * w; ph = 1.; }
  else if (u < .62) { float w = (u - .3) / .32; r = R1 + .07 * w; d = jit; env = .2; spin = .15 * w; ph = 2.; }
  else { float w = clamp((u - .62) / .3, 0., 1.), k = pow(w, 2.6); r = mix(R1 + .07, 1., k); d = normalize(mix(jit, h, k)); spin = (.15 + .45 * k) * (1. - k); env = .25 + .75 * k * (1. - smoothstep(.9, 1., w)); ph = 3. + w; }
  vec3 p = rotA(d, Ax, spin) * r;
  float dr = (u > .15 && u < .92) ? (u > .3 && u < .62 ? 1.6 : .5) : 0.;
  return p + curl(p * .8 + vec3(u * 2., 0., u)) * .02 * dr;
}
vec3 matCol(int md, bool land, vec2 uv) {
  bool L = lightPg > .5;
  if (md == 1) { vec3 d = hasD > .5 ? textureLod(Dy, uv, 3.).rgb : vec3(.3, .45, .62); return L ? d * .85 : d * 1.5 + .05; }
  if (md == 2) return L ? (land ? vec3(.16, .18, .19) : vec3(.34, .36, .37)) : (land ? vec3(.74, .76, .78) : vec3(.34, .36, .38));
  return L ? (land ? vec3(.34, .36, .37) : vec3(.56, .58, .59)) : (land ? vec3(.97, .95, .91) : vec3(.55, .57, .6));
}
float h13(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vn3(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1, 0, 0)), f.x), mix(h13(i + vec3(0, 1, 0)), h13(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h13(i + vec3(0, 0, 1)), h13(i + vec3(1, 0, 1)), f.x), mix(h13(i + vec3(0, 1, 1)), h13(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
// no sweep: the old surface sublimates in drifting patches everywhere at once; the new one crystallises from the centre out to the limb
float liftT(vec3 wd) { float n = vn3(wd * 2.6) * .7 + vn3(wd * 6.1) * .3; return smoothstep(.2, .8, n); }
void main() {
  vec3 h = pd.xyz; float sd = pd.w;
  if (caus > .5 && (kind == 0 || fract(sd * 13.37) > .16 * nK)) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float lat = asin(clamp(h.z, -1., 1.)), lon = atan(h.y, h.x); vec2 uv = vec2(lon / (2. * PI) + .5, .5 - lat / PI);
  bool land = textureLod(T, uv, 0.).g > .5;
  if (!land && fract(sd * 7.31) > .32) { gl_Position = vec4(2., 2., 2., 1.); return; }
  float hr = min(length(vec2(dot(h, M[0]), dot(h, M[1]))), 1.), tS = spread * .9 * liftT(h) + sd * .22, tL = dur + spread * (.08 + .92 * hr) + sd * .22, s = (tt - tS) / (tL - tS), tl = tt - tL;
  bool E = style > .5 && kind != 0; float env, env0, ph = 0., ph0; vec3 p1, p0;
  if (E) { p1 = posE(h, sd, s, env, ph); p0 = posE(h, sd, s - .02, env0, ph0); } else { p1 = pos(h, sd, s, env); p0 = pos(h, sd, s - .03, env0); }
  float ep = max(env, 0.);
  vec3 v1 = vec3(dot(p1, M[0]), dot(p1, M[1]), dot(p1, M[2])), v0 = vec3(dot(p0, M[0]), dot(p0, M[1]), dot(p0, M[2]));
  vec2 q1 = C + R * v1.xy, q0 = C + R * v0.xy;
  bool Lp = lightPg > .5; vec3 pearl = Lp ? vec3(.6, .62, .63) : vec3(.9, .9, .92);
  vec3 cO = kind == 0 ? pearl : mix(matCol(md0, land, uv), pearl, .45), cN = mix(rt < 1. ? mix(matCol(mdT, land, uv), matCol(md1, land, uv), rt) : matCol(md1, land, uv), pearl, .45);
  vec3 pr = mix(mix(vec3(.72, .59, .94), vec3(.51, .71, .98), smoothstep(0., .25, sd)), mix(vec3(.35, .86, .67), vec3(.98, .84, .43), smoothstep(.5, .75, sd)), smoothstep(.25, .5, sd));
  pr = mix(pr, vec3(.98, .63, .47), smoothstep(.8, 1., sd));
  vec3 cP = mix(pearl, Lp ? pr * .8 : pr, Lp ? .32 : .26);
  vec3 col = s < .5 ? mix(cO, cP, smoothstep(.12, .42, s)) : mix(cP, cN, smoothstep(.58, .9, s));
  // 02 charged: at full speed the glass fills with spring-green light, then cools to pearl as it slows
  vec3 G = Lp ? vec3(.1, .6, .36) : vec3(.36, .95, .6); float chg = 0.;
  if (E) {
    // charge: the surface crackles green; boom: white-hot, then green; float: cools to glass; collapse: heats again with speed
    float u = clamp(s, 0., 1.), crk = step(.55, fract(sin(sd * 91.7 + floor(tt * 26.)) * 43758.5)) * smoothstep(0., .04, u);
    chg = ph < .5 ? crk * .9 * step(.0, s) : ph < 1.5 ? 1. : ph < 2.5 ? .22 : .22 + .78 * pow(clamp(ph - 3., 0., 1.), 2.);
    col = mix(col, G, chg * .9);
    if (ph > .5 && ph < 1.5 && !Lp) col = mix(col, vec3(1.), .5 * (1. - (s - .15) / .15));
  }
  float fl = tl > 0. ? exp(-tl * 6.) : 0.; col = mix(col, Lp ? vec3(.1, .6, .36) : vec3(.5, .97, .7), fl * .8);
  // light: a facet per grain that turns as it tumbles, and a wave of glints wherever the swarm crosses the angle of the one light
  vec3 fn = normalize(vec3(sin(sd * 71. + tt * (1.4 + 2.2 * sd)), cos(sd * 37. + tt * (1.1 + 1.9 * fract(sd * 9.))), .55));
  float gF = pow(max(dot(fn, normalize(LV + vec3(0., 0., 1.))), 0.), 70.);
  float wave = smoothstep(.55, .97, dot(normalize(v1 + 1e-4), LV)) * ep;
  float glint = max(gF * (.35 + .65 * ep), wave * (.45 + .55 * fract(sd * 37.1 + tt * 1.7)));
  float bI = 0.; if (!E && kind == 4) { bI = exp(-pow((dot(v1.xy, normalize(vec2(.62, .55))) - bPos) / .3, 2.)) * ep; glint = max(glint, bI * (.55 + .45 * fract(sd * 53.3 + tt * 2.3))); }
  float rib = .25 + .75 * smoothstep(.25, .75, .5 + .5 * sin(dot(h, vec3(3.1, 2.3, 2.7)) * 2.2 + sd * .5));
  float a = (kind == 0 ? smoothstep(-.05, .12, s) : smoothstep(-.02, .05, s)) * (1. - smoothstep(.15, .6, tl)) * (land ? 1. : .55) * (.55 + .45 * ep + .7 * fl);
  a *= mix(1., rib, ep);
  // depth: in front larger, sharper and brighter; behind smaller and dimmer
  float dz = clamp(v1.z * .45 + .5, 0., 1.);
  a *= mix(1., .14, smoothstep(.06, -.12, v1.z) * smoothstep(1.06, .9, length(v1.xy)));
  a *= mix(.5, 1.2, dz) * pow(nK, .4);
  if (!E && kind == 4) a *= mix(lightPg > .5 ? .75 : .32, 1.6, bI);
  float sz = (.85 + .7 * sd + .9 * ep) * dpr * mix(.65, 1.35, dz), type = 0.;
  if (kind != 0 && fract(sd * 197.3) < .006 * nK) { type = 1.; sz = (9. + 6. * sd) * dpr; a = smoothstep(-.02, .1, s) * (1. - smoothstep(.0, .3, tl)) * (E ? (ph > .5 && ph < 2.5 ? 1. : .25) : .2 + .8 * max(bI, ep * .3)); }
  else if (kind != 0 && fract(sd * 53.7) < .007 * nK && v1.z > .2) { type = 2.; sz *= 6.5; a *= .3 * ep; }
  if (caus > .5) { if (type > 0.) { gl_Position = vec4(2., 2., 2., 1.); return; } sz = (18. + 14. * sd) * dpr * (.4 + .6 * ep); a *= .05 * ep; col = mix(pr, Lp ? vec3(.1, .6, .36) : vec3(.36, .95, .6), chg); }
  vec2 d = q1 - q0; float len = type > 0. ? 0. : length(d) * .72; vec2 ax = len > .01 ? d / length(d) : vec2(1., 0.), nr = vec2(-ax.y, ax.x);
  float thin = clamp(len / (12. * dpr), 0., 1.), w = sz * (1. - .45 * thin);
  float L = len * .5 + w; vec2 px = (q0 + q1) * .5 + ax * cn.x * L + nr * cn.y * w;
  if (caus > .5 || type > 0.) { L = w; px = q1 + cn * w; }
  gl_Position = vec4(px / VP * 2. - 1., 0., 1.);
  vC = vec4(col, a); vS = vec4(cn.x * L, cn.y * w, L, w); vG = vec3(glint, type, chg); vB = bI;
}`;
  },
  gPartFS() {
    return `#version 300 es
precision highp float;
in vec4 vC; in vec4 vS; in vec3 vG; in float vB; uniform float lightPg, caus; out vec4 o;
void main() {
  float x = vS.x, y = vS.y, L = vS.z, w = vS.w; bool Lp = lightPg > .5;
  if (caus > .5) { float dd = length(vec2(x, y)) / w; if (dd > 1.) discard; float k = pow(1. - dd, 2.2) * vC.a; o = vec4(vC.rgb * k, k); return; }
  if (vG.y > 1.5) {
    // a grain right by the lens: out of focus, a soft disc with a brighter rim
    float r = length(vec2(x, y)) / w; if (r > 1.) discard;
    float k = smoothstep(1., .86, r) * (.3 + .7 * smoothstep(.5, .95, r)) * vC.a;
    vec3 c = Lp ? mix(vC.rgb, vec3(.3, .32, .34), .4) : vC.rgb * 1.2;
    o = vec4(c * k, k); return;
  }
  if (vG.y > .5) {
    // a hero grain: four fine rays and a bright core, flaring with the light
    vec2 q = vec2(x, y) / w; float r2 = dot(q, q); if (r2 > 1.) discard;
    float core = exp(-r2 * 30.), rays = (exp(-abs(q.x) * 45.) + exp(-abs(q.y) * 45.)) * (1. - sqrt(r2)), k = (core * 1.3 + rays * .9) * (.3 + .7 * vG.x) * vC.a;
    vec3 c = Lp ? mix(vec3(1.), vec3(.25, .27, .29), smoothstep(.0, .6, 1. - core)) : vec3(1., .98, .94);
    o = vec4(c * k, Lp ? k * .8 : k); return;
  }
  float dd = length(vec2(max(abs(x) - (L - w), 0.), y)) / w; if (dd > 1.) discard;
  float head = mix(.3, 1., (x / L + 1.) * .5), edge = 1. - smoothstep(.85, 1., dd);
  float rim = smoothstep(.35, .92, dd) * edge, core = 1. - smoothstep(0., .55, dd);
  vec3 fr = mix(vec3(.74, .64, .96), vec3(.98, .76, .6), clamp(y / w * .5 + .5, 0., 1.));
  float g = vG.x * core, ch = vG.z;
  vec4 oB = vec4(0.); float kB = smoothstep(.02, .3, vB);
  if (kB > 0.) {
    // in the beam: the grain splits the light; red and violet copies drift apart across its width
    float k = .55 * vB, xr = max(abs(x) - (L - w), 0.);
    float aR = 1. - smoothstep(.2, 1., length(vec2(xr, y / w + k) ) / 1.), aB = 1. - smoothstep(.2, 1., length(vec2(xr, y / w - k)) / 1.), aG = 1. - smoothstep(.2, 1., length(vec2(xr, y / w)));
    aR = 1. - smoothstep(.2, 1., length(vec2(xr / w, y / w + k))); aB = 1. - smoothstep(.2, 1., length(vec2(xr / w, y / w - k))); aG = 1. - smoothstep(.2, 1., length(vec2(xr / w, y / w)));
    vec3 cV = vec3(.72, .59, .94), cM = vec3(.35, .86, .67), cP = vec3(.98, .63, .47);
    float m = vB * head * vC.a;
    if (!Lp) { vec3 sp = (cV * aB + cM * aG + cP * aR) * m * 1.25 + vec3(1.) * core * m * .5; oB = vec4(sp + vC.rgb * (.08 + .5 * rim) * vC.a * head, min(1., max(max(sp.r, sp.g), sp.b))); }
    // light page: the grain's body goes graphite, the split light lies along its edges in deeper prism tones
    float aw = max(max(aR, aG), aB), al = aw * m;
    vec3 fringe = (cV * .7 * aB + cM * .62 * aG + cP * .72 * aR) / max(aR + aG + aB, 1e-3);
    vec3 cc = mix(vec3(.13, .15, .17), fringe, smoothstep(.15, .7, dd) * .85) ;
    cc = mix(cc, vec3(1.), core * core * .55);
    if (Lp) oB = vec4(cc * al, al);
  }
  vec3 c; float a;
  if (Lp) {
    vec3 ink = mix(vC.rgb, vec3(.15, .17, .19), .62 * (1. - ch));
    float body = .18 + .78 * rim + ch * .55 * core;
    c = (ink * body + fr * rim * .14 * (1. - ch) + vec3(1.) * g * .95) / max(body + g * .6, 1e-3);
    a = (body * head + g * .6) * vC.a; c *= a;
  } else {
    c = vC.rgb * (.08 + .5 * rim + ch * 1.1 * core) + fr * rim * .22 * (1. - ch) + vec3(1., .98, .95) * g * 1.4;
    a = ((.08 + .5 * rim + ch * .5 * core) * head + g * .5) * vC.a; c *= vC.a * head + g * vC.a;
  }
  o = mix(vec4(c, a), oB, kB);
}`;
  },
};
