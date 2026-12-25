// Draws the Gate and the halls (WebGL 2). The light was worked out once in Blender and is only mixed here; nothing is drawn while nothing moves.
const TAU = Math.PI * 2, cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x;
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nrm = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
export const WATER = -1.1;
// a camera as Blender has it: place, point it looks at, lens on 36 mm, picture shifted off centre
export function camera(c, W, H) {
  const asp = W / H; let hw, hh, s = 18 / c.lens; if (c.tall) { hh = s; hw = hh * asp; } else { hh = s / Math.max(1.2, Math.min(asp, 1.6)); hw = hh * asp; }
  const px = 2 * c.sx * s / hw, py = (c.low ? Math.max(2 * c.sy * s, hh - c.low) : 2 * c.sy * s) / hh, n = 1.5, f = 6000, P = new Float32Array([1 / hw, 0, 0, 0, 0, 1 / hh, 0, 0, px, py, -(f + n) / (f - n), -1, 0, 0, -2 * f * n / (f - n), 0]);
  const F = nrm([c.to[0] - c.at[0], c.to[1] - c.at[1], c.to[2] - c.at[2]]), R = nrm(cross(F, [0, 0, 1])), U = cross(R, F), e = c.at;
  const V = new Float32Array([R[0], U[0], -F[0], 0, R[1], U[1], -F[1], 0, R[2], U[2], -F[2], 0, -dot(R, e), -dot(U, e), dot(F, e), 1]), M = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 2 * WATER, 1]), VP = mul(P, V);
  return { VP, VM: mul(VP, M), eye: e, F, R, U, hw, hh, px, py, sky: [R.map((x, i) => x * hw), U.map((x, i) => x * hh)], put: p => { const x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12], y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13], w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15]; return [(x / w * .5 + .5) * W, (.5 - y / w * .5) * H, w]; } };
}

const V0 = `#version 300 es
precision highp float;`;
const AIR = `precision highp float; precision highp int; precision highp sampler2D;
uniform vec4 uAir; uniform float uDk, uUpD, uUpN, uMir, uFog; uniform vec2 uRes; uniform vec4 uAirN; uniform float uFar; uniform vec3 uSkyD, uSkyN;
vec3 hazeC(vec2 q) { float y = 1. - q.y, x = q.x; vec3 h = vec3(.80,.785,.745);
  float v = exp(-pow((y-.42)/.34, 2.))*.30, w;
  w = exp(-pow((x-.12)/.26, 2.))*v; h = mix(h, vec3(.78,.75,.93), w); w = exp(-pow((x-.55)/.22, 2.))*v; h = mix(h, vec3(.72,.93,.83), w); w = exp(-pow((x-.95)/.22, 2.))*v; h = mix(h, vec3(.98,.87,.74), w);
  return mix(h, vec3(.020,.026,.029)*(1.+1.5*exp(-pow((y-.72)/.25, 2.))), uDk); }
float amt(float d, vec4 a) { float t = clamp((d-a.x)/(a.y-a.x), 0., 1.); return (1.-exp(-t*2.6))/.92573*a.z; }
vec3 tone(vec3 x) { vec3 n = x/(1.+x*.32), d = mix(x, .8+.2*(1.-exp(-(x-.8)/.2)), step(.8, x)); x = clamp(mix(d, n, uDk), 0., 1.); return mix(1.055*pow(max(x, 1e-6), vec3(1./2.4))-.055, x*12.92, step(x, vec3(.0031308))); }
vec3 skyC(vec2 q) { float k = mix(.75, .85, uDk); return mix(uSkyD*uUpD, uSkyN*uUpN, uDk)*(1.-k)+hazeC(q)*mix(1.04, 1., uDk)*k; }
// everything ends here: light, then the air in front of it. The water's own picture carries its air already
vec4 finish(vec3 L, float d) { L *= mix(uUpD, uUpN, uDk); vec3 h = hazeC(gl_FragCoord.xy/uRes); float t = mix(amt(d, uAir), amt(d, uAirN), uDk); t = 1.-(1.-t)*(1.-uFog*clamp(d/90., 0., 1.)); vec3 o = L*(1.-t)+h*t; if (uFar > .5) o = mix(o, skyC(gl_FragCoord.xy/uRes), smoothstep(470., 850., d)); if (uMir > .5) return vec4(sqrt(clamp(o/3., 0., 1.)), 1.); float e = max(o.r, max(o.g, o.b)); return vec4(tone(o), clamp((e-mix(.93, .12, uDk))/1.5, 0., 1.)); }
`;
// how the hidden light is coloured: in the hall by the distance to where you stand, at the Gate by the opening you point at
const SEAM = `uniform float uHall, uBay, uLampY; float lampAt(float y) { return smoothstep(125., 80., abs(y-uLampY)); } uniform vec4 uGo; uniform vec4 uState; uniform float uDeep;
const vec3 GR = vec3(.13,.95,.50);
vec3 seamHall(float y) { float k = abs((y-7.6)/19.+.5-uBay); if (uDeep > .5) return GR*(15.*exp(-pow(k/2.3, 2.))+2.2); float  g = exp(-pow(k/1.7, 2.)); vec3 w = vec3(1.,.97,.92)*max(.55, 1.5*g); return mix(w, mix(w, uState.rgb*3.2*g, uState.a), smoothstep(3.2, 1.8, k)); }
vec3 seamGate(vec4 s) { vec4 on = mix(vec4(3.4), vec4(3.0), uDk), off = mix(vec4(2.3), vec4(.45), uDk); vec3 o = vec3(0.); for (int i = 0; i < 4; i++) o += s[i]*mix(vec3(1.,.975,.93)*off[i], GR*on[i], uGo[i]); return o; }
`;
const wallV = `${V0}
layout(location=0) in vec3 p; layout(location=1) in vec2 u; uniform mat4 uVP; uniform vec3 uLo, uSz; uniform float uDy; centroid out vec2 vU; out vec3 vP; out float vD;
void main() { vec3 q = uLo+p*uSz; q.y += uDy; vP = q; vU = u; gl_Position = uVP*vec4(q, 1.); vD = gl_Position.w; }`;
const wallF = `#version 300 es
${AIR}${SEAM}
uniform sampler2D tA, tB, tC; uniform float uSc[6]; uniform vec3 uTN; centroid in vec2 vU; in vec3 vP; in float vD; out vec4 o;
void main() { vec3 a = texture(tA, vU).rgb, b = texture(tB, vU).rgb; vec3 L = a*a*uSc[0]*(1.-uDk)+b.r*b.r*uSc[1]*uTN*uDk;
  if (uHall > .5) L += (b.g*b.g*uSc[2]*vec3(1.,.985,.95)*seamHall(vP.y)+b.b*b.b*uSc[3]*vec3(.80,.785,.75)*lampAt(vP.y)*1.27)*uDk;
  else { vec3 c = texture(tC, vU).rgb; L += seamGate(vec4(b.g*b.g*uSc[2], b.b*b.b*uSc[3], c.r*c.r*uSc[4], c.g*c.g*uSc[5])); }
  o = finish(L, vD); }`;
const rockV = `${V0}
layout(location=0) in vec3 p; layout(location=1) in vec4 c; layout(location=2) in vec4 c2; uniform mat4 uVP; uniform vec3 uLo, uSz; uniform float uDy; out vec4 vC, vE; out vec3 vP; out float vD;
void main() { vec3 q = uLo+p*uSz; q.y += uDy; vP = q; vC = c; vE = c2; gl_Position = uVP*vec4(q, 1.); vD = gl_Position.w; }`;
const rockF = `#version 300 es
${AIR}${SEAM}
uniform float uSc[6]; uniform vec3 uTD, uTN; in vec4 vC, vE; in vec3 vP; in float vD; out vec4 o;
void main() { vec4 c = vC*vC; vec2 e = vE.xy*vE.xy; vec3 L = c.r*uSc[0]*uTD*(1.-uDk)+c.g*uSc[1]*uTN*uDk;
  if (uHall > .5) L += (c.b*uSc[2]*seamHall(vP.y)+c.a*uSc[3]*lampAt(vP.y))*uDk; else L += seamGate(vec4(c.b*uSc[2], c.a*uSc[3], e.x*uSc[4], e.y*uSc[5]));
  o = finish(L, vD); }`;
const leafV = `${V0}
layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec3 a; layout(location=3) in vec3 u; layout(location=4) in vec2 g; layout(location=5) in vec4 c; layout(location=6) in vec4 c2; layout(location=7) in vec3 at; layout(location=8) in float leaf;
uniform mat4 uVP; uniform float uDy; out vec4 vC, vE; out vec3 vT; out float vD, vUp; out vec3 vP;
void main() { vec3 s = normalize(cross(a, u)); mat3 M = mat3(s, a, u); vec3 q = at+M*p*g.x+vec3(0., uDy, 0.), N = M*n; vP = q; vUp = N.z; float r = g.y; vC = c; vE = c2;
  vT = leaf > .5 ? mix(vec3(.0756,.108,.0504), vec3(.149,.1875,.077), r) : vec3(.105,.092,.078); gl_Position = uVP*vec4(q, 1.); vD = gl_Position.w; }`;
const leafF = `#version 300 es
${AIR}${SEAM}
uniform float uSc[6]; in vec4 vC, vE; in vec3 vT, vP; in float vD, vUp; out vec4 o;
void main() { float k = clamp(abs(vUp)*.85+.15, 0., 1.); vec4 c = vC*vC, e = vE*vE; vec3 L = vec3(1.,.985,.95)*mix(c.y, c.x, k)*uSc[0]*(1.-uDk)+vec3(.95,1.,1.04)*mix(c.w, c.z, k)*uSc[1]*uDk;
  if (uHall > .5) L += (mix(e.y, e.x, k)*uSc[2]*seamHall(vP.y)+mix(e.w, e.z, k)*uSc[3]*lampAt(vP.y))*uDk; else { float s = mix(e.y, e.x, k)*uSc[2], w = mix(e.w, e.z, k)*uSc[3]; L += seamGate(vec4(s, w, w, w)); }
  o = finish(L*vT*1.25, vD); }`;
const cardV = `${V0}
const vec2 Q[4] = vec2[4](vec2(0,0),vec2(1,0),vec2(0,1),vec2(1,1)); uniform mat4 uVP; uniform vec3 uAt; uniform vec4 uBox; out vec2 vU; out float vD;
void main() { vec2 q = Q[gl_VertexID]; vU = vec2(q.x, 1.-q.y); vec3 p = uAt+vec3(uBox.x+(uBox.z-uBox.x)*q.x, 0., uBox.y+(uBox.w-uBox.y)*q.y); gl_Position = uVP*vec4(p, 1.); vD = gl_Position.w; }`;
const cardF = `#version 300 es
${AIR}
uniform sampler2D tA; uniform vec3 uTint; uniform float uLit, uPale, uShow; in vec2 vU; in float vD; out vec4 o;
void main() { vec4 a = texture(tA, vU); if (a.a*uShow < .004) discard; vec3 c = a.rgb/max(a.a, 1e-3); if (uLit > .003) { float e = clamp((dot(c, vec3(.3333))-.068)/.92, 0., 1.); c = mix(c, mix(vec3(.059, .067, .071), uTint, min(1., e*2.4)), uLit); a.a = mix(a.a, min(1., a.a*1.25), uLit); } c = mix(c/12.92, pow((c+.055)/1.055, vec3(2.4)), step(.04045, c));
  vec3 pale = mix(vec3(.62,.61,.58), vec3(.013,.017,.019), uDk); vec4 f = finish(mix(c, pale, uPale), vD); float k = a.a*uShow; o = vec4(f.rgb*k, k); }`;
const ringV = `${V0}
uniform mat4 uVP; uniform vec3 uAt; uniform vec2 uR; out float vD, vR;
void main() { float a = float(gl_VertexID/2)/96.*6.2831853, r = (gl_VertexID & 1) == 0 ? uR.x : uR.y; vR = float(gl_VertexID & 1); gl_Position = uVP*vec4(uAt+vec3(cos(a)*r, sin(a)*r, 0.), 1.); vD = gl_Position.w; }`;
const ringF = `#version 300 es
${AIR}
uniform vec4 uCol; in float vD, vR; out vec4 o; void main() { vec4 f = finish(uCol.rgb, vD); float k = uCol.a; o = vec4(f.rgb*k, k); }`;
const ballV = `${V0}
uniform mat4 uVP; uniform vec4 uBall; out vec3 vN; out float vD;
void main() { int q = gl_VertexID/6, c = gl_VertexID%6, i = q%64, j = q/64; i += (c == 1 || c == 2 || c == 4) ? 1 : 0; j += (c == 2 || c == 4 || c == 5) ? 1 : 0; float a = float(i)/64.*6.2831853, b = float(j)/32.*1.5707963; vN = vec3(cos(a)*cos(b), sin(a)*cos(b), sin(b)); gl_Position = uVP*vec4(uBall.xyz+vN*uBall.w, 1.); vD = gl_Position.w; }`;
const ballF = `#version 300 es
${AIR}
uniform vec3 uSun; in vec3 vN; in float vD; out vec4 o; void main() { vec3 n = normalize(vN); vec3 L = vec3(.70,.69,.66)*(uSkyD*(.5+.5*n.z)+vec3(1.,.955,.88)*.8*max(dot(n, uSun), 0.)); o = finish(mix(L, vec3(.6)*uSkyN, uDk), vD); }`;
const fullV = `${V0}
out vec2 vU; void main() { vec2 q = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); vU = q; gl_Position = vec4(q*2.-1., .99999, 1.); }`;
const skyF = `#version 300 es
${AIR}
out vec4 o; void main() { vec3 c = skyC(gl_FragCoord.xy/uRes); if (uMir > .5) { o = vec4(sqrt(clamp(c/3., 0., 1.)), 1.); return; } o = vec4(tone(c), 0.); }`;
const seaV = `${V0}
const vec2 Q[4] = vec2[4](vec2(0,0),vec2(1,0),vec2(0,1),vec2(1,1)); uniform mat4 uVP; uniform vec4 uEx; out vec3 vP; out float vD;
void main() { vec2 q = Q[gl_VertexID]; vP = vec3(mix(uEx.xy, uEx.zw, q), ${WATER.toFixed(2)}); gl_Position = uVP*vec4(vP, 1.); vD = gl_Position.w; }`;
const seaF = `#version 300 es
${AIR}
uniform sampler2D tA; uniform vec3 uEye; uniform float uRoll; in vec3 vP; in float vD; out vec4 o;
float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); } float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+vec2(1,1)), f.x), f.y)-.5; }
void main() { vec3 e = uEye-vP; float d = length(e), c = e.z/d, F = .04+.96*pow(1.-c, 5.); vec2 q = gl_FragCoord.xy/uRes, s = vP.xy+vec2(0., uRoll), w = vec2(vn(s*vec2(.16,.05))+.5*vn(s*vec2(.5,.16)), vn(s.yx*vec2(.09,.2))); vec2 m = q+w*vec2(.0018,.0035)*clamp(60./d, .15, 1.), n = vec2(.25, .9)/uRes*2.; vec3 r = (texture(tA, m+n).rgb+texture(tA, m-n).rgb+texture(tA, m+vec2(n.x, -n.y)).rgb+texture(tA, m+vec2(-n.x, n.y)).rgb)*.25; r = r*r*3.; vec3 h = hazeC(q); float t = mix(amt(vD, uAir), amt(vD, uAirN), uDk); t = 1.-(1.-t)*(1.-uFog*clamp(vD/90., 0., 1.));
  vec3 b = vec3(.012,.016,.017)*mix(1.1, .1, uDk)*(1.-t)+h*t, l = r*F+b*(1.-F); float x = max(l.r, max(l.g, l.b)); o = vec4(tone(l), clamp((x-mix(.93, .12, uDk))/1.5, 0., 1.)*.6); }`;
const downF = `#version 300 es
precision highp float; uniform sampler2D tA; uniform vec2 uPx; in vec2 vU; out vec4 o;
void main() { vec3 s = vec3(0.); for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) { vec4 c = texture(tA, vU+(vec2(i, j)-1.5)*2.*uPx); vec3 l = pow(c.rgb, vec3(2.2)); s += l/max(max(l.r, max(l.g, l.b)), .02)*c.a; } o = vec4(sqrt(s/16.), 1.); }`;
const blurF = `#version 300 es
precision highp float; uniform sampler2D tA; uniform vec2 uPx; uniform float uSig; in vec2 vU; out vec4 o;
void main() { vec3 s = vec3(0.); float w = 0.; for (int i = -10; i <= 10; i++) { float x = float(i)*uSig*.28, g = exp(-.5*x*x/(uSig*uSig)); vec3 c = texture(tA, vU+uPx*x).rgb; s += c*c*g; w += g; } o = vec4(sqrt(s/w), 1.); }`;
const endF = `#version 300 es
precision highp float; uniform sampler2D tA, tB, tC; uniform float uDk, uHold, uZoom, uTall, uAsp, uFlow; uniform vec2 uC; uniform vec4 uHz; uniform float uVeil; in vec2 vU; out vec4 o;
float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7)))*43758.5453); } float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.); return mix(mix(h1(i), h1(i+vec2(1,0)), f.x), mix(h1(i+vec2(0,1)), h1(i+vec2(1,1)), f.x), f.y)-.5; }
// the haze you read in. uHz: how far it has come, how much, where the bank of haze that carries one rocket away and the next one in stands, how thick it is
vec3 air(vec2 p) { float x = p.x, y = 1.-p.y; vec2 n = p*vec2(uAsp, 1.); float go = uHz.x*.55+uFlow, w = vn(n*1.9-vec2(go, 0.))+.5*vn(n*4.3-vec2(go*2.1, 3.)), g;
  if (uTall > .5) { float f = step(1.5, uTall), b = smoothstep(mix(.37, .43, f), mix(.61, .56, f), y+.05*w)*.985, t = (1.-smoothstep(.40, mix(.76, .86, f), x+.06*w))*.58*(1.-f*smoothstep(.17, .33, y+.05*w)); g = 1.-(1.-b)*(1.-t); } else g = (1.-smoothstep(.26, .64, x+.07*w))*.95;
  g *= (1.-smoothstep(uHz.x-.55, uHz.x, x+.16*w+.10*(y-.5)))*uHz.y; float q = (x+.16*w+.12*(y-.5)-uHz.z)/mix(.27, .42, min(uTall, 1.)); float k = uHz.w*exp(-q*q); float a = x+.20*w+.12*(y-.5), v = uVeil > 0. ? (1.-smoothstep(uVeil-.50, uVeil, a))*smoothstep(uVeil-2.35, uVeil-1.80, a) : 0.; return vec3(1.-(1.-g)*(1.-k)*(1.-v), max(k, v*(.55+.45*smoothstep(.0, .5, abs(a-uVeil+1.4)-.5))), v*(.075*w+.05*(p.y-.5)-.045*(x-.4))); }
void main() { vec3 c = texture(tA, vU).rgb, b = texture(tB, vU).rgb; if (uHold > .001) c = mix(c, texture(tC, (vU-uC)/uZoom+uC).rgb, uHold); vec3 zk = uHz.y+uHz.w+uVeil > .002 ? air(vU) : vec3(0.); float z = zk.x; b *= b*1.5*(1.-z*mix(.98, .72, zk.y)); if (z > 0.) c = mix(c, (1.+zk.z*mix(1., 3.4, uDk))*mix(vec3(.930,.919,.892), mix(vec3(.073,.082,.086), vec3(.150,.170,.172), zk.y*zk.y*(1.15-.55*vU.y)), uDk), z); vec3 l = pow(c, vec3(2.2)); vec3 q = l+b*mix(.9, .42, uDk)*(1.-l); q = pow(clamp(q, 0., 1.), vec3(1./2.2));
  float n = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))))-.5; o = vec4(q+n/170., 1.); }`;

export const GO = [.30, .93, .60], HOLD = [1., .74, .34];   // green: it flies next or people live there; amber: on hold
const TYPES = { u2: ['Uint16Array', 5123], u4: ['Uint32Array', 5125], u1: ['Uint8Array', 5121], f4: ['Float32Array', 5126] };
const inflate = b => new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
// scenes are packed as differences, one byte plane after the other: put the numbers back
export function unpack(raw, [o, t, c, n, e]) {
  const w = +t[1], N = n * c, src = new Uint8Array(raw, o, N * w), out = new globalThis[TYPES[t][0]](N), b = new Uint8Array(out.buffer);
  if (e === 3) { for (let p = 0; p < w; p++) for (let i = 0; i < N; i++) b[i * w + p] = src[p * N + i]; let top = 0; for (let i = 0; i < N; i++) { const v = top - out[i]; out[i] = v; if (v === top) top++; } return out; }
  for (let p = 0; p < w; p++) for (let k = 0; k < c; k++) for (let i = 0; i < n; i++) b[(i * c + k) * w + p] = src[p * N + k * n + i];
  if (e === 2) for (let k = 0; k < c; k++) { let v = 0; for (let i = 0; i < n; i++) { const z = out[i * c + k]; v += (z >>> 1) ^ -(z & 1); out[i * c + k] = v; } }
  return out;
}
async function pack(url) { const r = await fetch(url); if (!r.ok) throw new Error('halls: ' + r.status); const b = await r.arrayBuffer(), n = new DataView(b).getUint32(0, true); return { H: JSON.parse(new TextDecoder().decode(new Uint8Array(b, 4, n))), raw: await inflate(new Uint8Array(b, 4 + n)) }; }

const idle = () => new Promise(r => (window.requestIdleCallback ? requestIdleCallback(() => r(), { timeout: 250 }) : setTimeout(r, 16)));
export class Engine {
  constructor(cv) {
    const gl = this.gl = cv.getContext('webgl2', { antialias: false, alpha: false, depth: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }); if (!gl) throw new Error('no webgl2'); this.cv = cv; this.tris = 0;
    const mk = (v, f) => { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); } gl.linkProgram(p); const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) || 0; for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i), k = a.name.replace('[0]', ''); u[k] = gl.getUniformLocation(p, a.name); } gl.useProgram(p); ['tA', 'tB', 'tC'].forEach((t, i) => u[t] && gl.uniform1i(u[t], i)); return { p, u }; };
    this.S = { wall: mk(wallV, wallF), rock: mk(rockV, rockF), leaf: mk(leafV, leafF), card: mk(cardV, cardF), ring: mk(ringV, ringF), ball: mk(ballV, ballF), sky: mk(fullV, skyF), sea: mk(seaV, seaF), down: mk(fullV, downF), blur: mk(fullV, blurF), end: mk(fullV, endF) };
    this.none = gl.createVertexArray(); this.T = {}; this.used = {}; this.born = {}; this.coming = {}; this.tick = 0; gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE); this.fb = {}; this.hold = false;
  }
  tex(img, { mip = false, pre = false } = {}) { const gl = this.gl, t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, pre); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); if (mip) gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; }
  async image(f, o) { const i = new Image(); i.src = 'halls/' + f; await i.decode(); return this.tex(i, o); }
  // silhouettes: a drawn one is a small file, one with "#" is painted from its sizes; make() gives either. Those not asked for in a long time are let go,
  // and one that couldn't be loaded is asked for again the next time somebody comes by
  async cards(names, make) { const now = ++this.tick; await Promise.all(names.map(async n => { this.used[n] = Math.max(this.used[n] || 0, now); if (this.T[n]) return; let t = null; try { t = await (this.coming[n] ||= (n[0] === '#' ? idle() : Promise.resolve()).then(() => make(n)).then(i => this.tex(i, { mip: true, pre: true }))); } catch { /* no picture this time */ } delete this.coming[n]; if (this.T[n] || !t) return; this.T[n] = t; this.born[n] = performance.now(); }));
    const all = Object.keys(this.T); if (all.length > 72) for (const n of all.sort((a, b) => this.used[a] - this.used[b]).slice(0, all.length - 56)) { if (this.used[n] >= now - 2) break; this.gl.deleteTexture(this.T[n]); delete this.T[n]; } }
  async scene(name) {
    const gl = this.gl, [{ H, raw }, tw] = await Promise.all([pack(`halls/${name}.bin`), this.twig || (this.twig = fetch('halls/twig.json').then(r => r.json()))]), g = k => { const q = H.b[k]; return { a: unpack(raw, q), c: q[2], n: q[3], t: TYPES[q[1]][1], s: q[2] * +q[1][1] }; }; const pics = await Promise.all(H.pics.map(p => this.image(p)));
    const vb = (d, tgt = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(tgt, b); gl.bufferData(tgt, d, gl.STATIC_DRAW); return b; }, vao = f => { const v = gl.createVertexArray(); gl.bindVertexArray(v); f(); gl.bindVertexArray(null); return v; }, at = (i, b, n, t, norm, s, o = 0, div = 0) => { gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, t, norm, s, o); if (div) gl.vertexAttribDivisor(i, div); };
    const Z = { H, pics, lo: H.lo, sz: H.hi.map((x, i) => x - H.lo[i]) }, solid = (p, c, i) => { const P = g(p), C = c && g(c), I = g(i); let ix; return { v: vao(() => { at(0, vb(P.a), 3, P.t, true, P.s); if (c === 'wu') at(1, vb(C.a), 2, C.t, true, C.s); else { const b = vb(C.a); at(1, b, 4, C.t, true, C.s); if (C.c > 4) at(2, b, 4, C.t, true, C.s, 4); } ix = vb(I.a, gl.ELEMENT_ARRAY_BUFFER); }), n: I.n * 3, i: ix }; };
    Z.wall = solid('wp', 'wu', 'wi'); Z.rock = solid('rp', 'rc', 'ri'); if (H.b.dp) Z.wood = solid('dp', 'dc', 'di');
    if (H.pieces) { const P = g('wp'), I = g('wi'), y = i => Z.lo[1] + P.a[I.a[i] * P.c + 1] / 65535 * Z.sz[1], k = []; for (let i = 0; i < I.a.length; i += 3) if (Math.min(y(i), y(i + 1), y(i + 2)) > 416) k.push(I.a[i], I.a[i + 1], I.a[i + 2]); gl.bindVertexArray(null); Z.more = { b: vb(new Uint32Array(k), gl.ELEMENT_ARRAY_BUFFER), n: k.length }; }
    if (H.b.tm) { const M = g('tm'), L = g('tl'), m = M.a, trees = [], by = [], own = (H.pieces || []).map((p, i) => [p, i]).filter(([p]) => p.tree); for (let i = 0; i < M.n; i++) { const x = m[i * M.c], y = m[i * M.c + 1]; let t = own.length ? own.findIndex(([p]) => i >= p.tree[2] && i < p.tree[2] + p.tree[3]) : trees.findIndex(q => Math.hypot(q[0] - x, q[1] - y) < 34); while (t < 0 || t >= trees.length) { if (t < 0) t = trees.length; trees.push([x, y]); by.push([], [], [], []); } by[t * 4 + Math.min(3, Math.floor(m[i * M.c + 10] * 3.999))].push(i); }
      Z.leaf = by.map((ids, k) => { const A = new Float32Array(ids.length * 11), C = new Uint8Array(ids.length * 8); ids.forEach((q, i) => { A.set(m.subarray(q * 11, q * 11 + 11), i * 11); C.set(L.a.subarray(q * 8, q * 8 + 8), i * 8); }); const [v, ix, mt] = tw[k % 4], N = new Float32Array(v.length), lf = new Float32Array(v.length / 3);
        for (let t = 0; t < ix.length; t += 3) { const [a, b, c] = [0, 1, 2].map(e => ix[t + e] * 3), n = cross([v[b] - v[a], v[b + 1] - v[a + 1], v[b + 2] - v[a + 2]], [v[c] - v[a], v[c + 1] - v[a + 1], v[c + 2] - v[a + 2]]); for (const e of [a, b, c]) { for (let h = 0; h < 3; h++) N[e + h] += n[h]; if (!mt[t / 3]) lf[e / 3] = 1; } }
        for (let i = 0; i < N.length; i += 3) { const n = nrm([N[i], N[i + 1], N[i + 2]]); N.set(n, i); }
        const V = vao(() => { at(0, vb(new Float32Array(v)), 3, gl.FLOAT, false, 12); at(1, vb(N), 3, gl.FLOAT, false, 12); at(8, vb(lf), 1, gl.FLOAT, false, 4); const b = vb(A); at(7, b, 3, gl.FLOAT, false, 44, 0, 1); at(2, b, 3, gl.FLOAT, false, 44, 12, 1); at(3, b, 3, gl.FLOAT, false, 44, 24, 1); at(4, b, 2, gl.FLOAT, false, 44, 36, 1); const c = vb(C); at(5, c, 4, gl.UNSIGNED_BYTE, true, 8, 0, 1); at(6, c, 4, gl.UNSIGNED_BYTE, true, 8, 4, 1); vb(new Uint16Array(ix), gl.ELEMENT_ARRAY_BUFFER); }); return { v: V, n: ix.length, c: ids.length, y: trees[k >> 2][1], p: own.length ? own[k >> 2][1] : -1 }; }).filter(l => l.c); }
    return Z;
  }
  size(w, h) {
    if (this.w === w && this.h === h) return; this.w = w; this.h = h; this.cv.width = w; this.cv.height = h; const gl = this.gl; for (const k in this.fb) { const f = this.fb[k]; gl.deleteFramebuffer(f.f); f.t && gl.deleteTexture(f.t); f.c && gl.deleteRenderbuffer(f.c); f.d && gl.deleteRenderbuffer(f.d); }
    const mk = (w, h, { ms = 0, depth = false } = {}) => { const o = { w, h, f: gl.createFramebuffer() }; gl.bindFramebuffer(gl.FRAMEBUFFER, o.f); if (ms) { o.c = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, o.c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, ms, gl.RGBA8, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, o.c); } else { o.t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, o.t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, o.t, 0); } if (depth) { o.d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, o.d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, ms, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, o.d); } return o; };
    const ms = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), b = 1 / 6; this.fb = { main: mk(w, h, { ms, depth: true }), res: mk(w, h), hold: mk(w, h), mir: mk(w >> 1, h >> 1, { ms, depth: true }), mirt: mk(w >> 1, h >> 1), a: mk(Math.ceil(w * b), Math.ceil(h * b)), b: mk(Math.ceil(w * b), Math.ceil(h * b)) }; this.hold = false;
  }
  free() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
  keep() { const gl = this.gl; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.fb.res.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.fb.hold.f); gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
  draw(Z, cam, f) {   // f: dark, go[4], bay, state, cards[], rings[], fog, hold, zoom, centre
    const gl = this.gl, S = this.S, hall = f.hall, L = hall ? { air: f.air || [160, 700, .80], airN: [150, 1319, .576], up: 1.18, upN: 2.0, sky: [1.07, 1.092, 1.115], sea: [-300, cam.eye[1] - 230, 300, cam.eye[1] + 1370] } : { air: [330, 1900, .62], airN: [300, 1700, .55], up: 1.07, upN: 1.77, sky: [.72, .752, .784], sun: [-.62, -.42, .66], ball: [330, 2700, -520, 1500], sea: [-900, -900, 900, 1400] }; let last;
    const use = (s, m) => { gl.useProgram(s.p); const u = s.u; u.uDk && gl.uniform1f(u.uDk, f.dark); u.uAir && gl.uniform4f(u.uAir, ...L.air, 0); u.uAirN && gl.uniform4f(u.uAirN, ...L.airN, 0); u.uUpD && gl.uniform1f(u.uUpD, L.up); u.uUpN && gl.uniform1f(u.uUpN, L.upN); u.uMir && gl.uniform1f(u.uMir, m ? 1 : 0); u.uFog && gl.uniform1f(u.uFog, f.fog || 0); const t = m ? this.fb.mir : this.fb.main; u.uRes && gl.uniform2f(u.uRes, t.w, t.h); u.uVP && gl.uniformMatrix4fv(u.uVP, false, m ? cam.VM : cam.VP); u.uHall && gl.uniform1f(u.uHall, hall ? 1 : 0); u.uBay && gl.uniform1f(u.uBay, f.bay); u.uDeep && gl.uniform1f(u.uDeep, f.deep || 0); u.uLampY && gl.uniform1f(u.uLampY, f.bay * 19 + 7.6 - 40); u.uGo && gl.uniform4fv(u.uGo, f.go); u.uState && gl.uniform4fv(u.uState, f.state); u.uSkyD && gl.uniform3fv(u.uSkyD, L.sky); u.uSkyN && gl.uniform3f(u.uSkyN, .005, .007, .009); u.uFar && gl.uniform1f(u.uFar, hall && (s === S.wall || s === S.rock || s === S.leaf || s === S.card) ? 1 : 0); u.uDy && gl.uniform1f(u.uDy, 0); return u; };
    const tx = (i, t) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); };
    let tris = 0; const pass = m => {
      const fb = m ? this.fb.mir : this.fb.main; gl.bindFramebuffer(gl.FRAMEBUFFER, fb.f); gl.viewport(0, 0, fb.w, fb.h); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT); let u;
      u = use(S.wall, m); gl.uniform3fv(u.uLo, Z.lo); gl.uniform3fv(u.uSz, Z.sz); gl.uniform1fv(u.uSc, [...Z.H.sc, 0, 0, 0].slice(0, 6)); gl.uniform3fv(u.uTN, Z.H.tint.night.map(x => .5 + x / 2)); tx(0, Z.pics[0]); tx(1, Z.pics[1]); tx(2, Z.pics[2] || Z.pics[1]); gl.bindVertexArray(Z.wall.v); gl.drawElements(gl.TRIANGLES, Z.wall.n, gl.UNSIGNED_INT, 0); tris += Z.wall.n / 3; if (Z.more) { gl.uniform1f(u.uDy, 342); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, Z.more.b); gl.drawElements(gl.TRIANGLES, Z.more.n, gl.UNSIGNED_INT, 0); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, Z.wall.i); tris += Z.more.n / 3; }
      u = use(S.rock, m); gl.uniform3fv(u.uLo, Z.lo); gl.uniform3fv(u.uSz, Z.sz); gl.uniform1fv(u.uSc, [...Z.H.rs, 0, 0, 0].slice(0, 6)); gl.uniform3fv(u.uTD, Z.H.rtint.day); gl.uniform3fv(u.uTN, Z.H.rtint.night); gl.bindVertexArray(Z.rock.v); const near = r => r.y - cam.eye[1]; if (!f.rocks) { gl.drawElements(gl.TRIANGLES, Z.rock.n, gl.UNSIGNED_INT, 0); tris += Z.rock.n / 3; }
      else for (const r of f.rocks) { if (near(r) < -46 || near(r) > 860) continue; const p = Z.H.pieces[r.i], [a, n] = near(r) > (m ? 100 : 190) ? p.b : p.a; gl.uniform1f(u.uDy, r.dy); gl.drawElements(gl.TRIANGLES, n * 3, gl.UNSIGNED_INT, a * 12); tris += n; }
      if (Z.wood) { gl.uniform1fv(u.uSc, [...Z.H.ws, 0, 0, 0].slice(0, 6)); gl.bindVertexArray(Z.wood.v); const grow = f.rocks ? f.rocks.filter(r => Z.H.pieces[r.i].tree && near(r) > -16 && near(r) < 700) : [{ dy: 0 }]; for (const r of grow) { const [a, n] = f.rocks ? Z.H.pieces[r.i].tree : [0, Z.wood.n / 3]; gl.uniform1f(u.uDy, r.dy); gl.drawElements(gl.TRIANGLES, n * 3, gl.UNSIGNED_INT, a * 12); tris += n; } u = use(S.leaf, m); gl.uniform1fv(u.uSc, [...Z.H.ts, 0, 0, 0].slice(0, 6)); for (const r of grow) for (const l of Z.leaf) { if (f.rocks && l.p !== r.i) continue; const far = l.y + r.dy - cam.eye[1]; if (hall && (far < -14 || (m && far > 185))) continue; gl.uniform1f(u.uDy, r.dy); gl.bindVertexArray(l.v); gl.drawElementsInstanced(gl.TRIANGLES, l.n, gl.UNSIGNED_SHORT, 0, l.c); tris += l.n / 3 * l.c; } }
      gl.bindVertexArray(this.none); if (!hall) { u = use(S.ball, m); gl.uniform4fv(u.uBall, L.ball); gl.uniform3fv(u.uSun, nrm(L.sun)); gl.drawArrays(gl.TRIANGLES, 0, 64 * 32 * 6); }
      if (!m) { u = use(S.sea, m); gl.uniform4fv(u.uEx, L.sea); gl.uniform3fv(u.uEye, cam.eye); gl.uniform1f(u.uRoll, f.roll || 0); tx(0, this.fb.mirt.t); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      gl.depthFunc(gl.LEQUAL); use(S.sky, m); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LESS);
      gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.ONE, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); u = use(S.ring, m); for (const r of f.rings) { gl.uniform3fv(u.uAt, r.at); gl.uniform2f(u.uR, r.r0, r.r1); gl.uniform4fv(u.uCol, r.c); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 194); }
      u = use(S.card, m); for (const c of f.cards) { const t = this.T[c.n]; if (!t || c.show < .01) continue; tx(0, t); gl.uniform3fv(u.uTint, c.tint || GO); gl.uniform3fv(u.uAt, c.at); gl.uniform4fv(u.uBox, c.box); gl.uniform1f(u.uLit, c.lit || 0); gl.uniform1f(u.uPale, c.pale || 0); gl.uniform1f(u.uShow, c.show ?? 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
      gl.depthMask(true); };
    pass(true); { const { mir, mirt } = this.fb; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, mir.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, mirt.f); gl.blitFramebuffer(0, 0, mir.w, mir.h, 0, 0, mir.w, mir.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]); } pass(false); this.tris = tris;
    const { main, res, a, b } = this.fb; gl.bindFramebuffer(gl.READ_FRAMEBUFFER, main.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, res.f); gl.blitFramebuffer(0, 0, this.w, this.h, 0, 0, this.w, this.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); gl.bindFramebuffer(gl.READ_FRAMEBUFFER, main.f); gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.bindVertexArray(this.none); const quad = (s, to, src, set) => { gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null); gl.viewport(0, 0, to ? to.w : this.w, to ? to.h : this.h); gl.useProgram(s.p); tx(0, src); set(s.u); gl.drawArrays(gl.TRIANGLES, 0, 3); }, big = Math.max(a.w, a.h) * (this.w > this.h ? 1 : .6), sg = big * (.018 * (1 - f.dark) + .028 * f.dark);
    quad(S.down, a, res.t, u => gl.uniform2f(u.uPx, 1 / this.w, 1 / this.h)); quad(S.blur, b, a.t, u => { gl.uniform2f(u.uPx, 1 / a.w, 0); gl.uniform1f(u.uSig, sg); }); quad(S.blur, a, b.t, u => { gl.uniform2f(u.uPx, 0, 1 / a.h); gl.uniform1f(u.uSig, sg); });
    tx(1, a.t); tx(2, this.fb.hold.t); quad(S.end, null, res.t, u => { gl.uniform1f(u.uDk, f.dark); gl.uniform1f(u.uHold, f.hold || 0); gl.uniform1f(u.uZoom, f.zoom || 1); gl.uniform2f(u.uC, ...(f.centre || [.5, .5])); gl.uniform4fv(u.uHz, f.haze || [0, 0, 0, 0]); gl.uniform1f(u.uTall, f.tall || 0); gl.uniform1f(u.uAsp, this.w / this.h); gl.uniform1f(u.uFlow, f.flow || 0); gl.uniform1f(u.uVeil, f.veil || 0); });
  }
}
