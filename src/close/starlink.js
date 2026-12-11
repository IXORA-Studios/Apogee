// Starlink satellites, modelled by IXORA from public descriptions (proportions, not drawings): V1.0, V1.5 (laser
// links), V2 mini and V3. Flat buses that stack like plates, a phased-array face toward the Earth, solar wings on
// yokes, Hall thrusters, star trackers. Each comes folded (as it leaves a rocket) and deployed (in orbit).
// Local frame, metres: X along the bus's length, Y the thin axis (+Y to zenith, the antennas face -Y), Z across.

const HEAD = '#version 300 es\nprecision highp float;\n';

// dimensions per generation: bus [L, H, W]; wings: count, each [length, width], mount offset; extras
export const GENS = {
  v1: { name: 'Starlink V1.0', mass: 260, bus: [3.2, .22, 1.6], wings: 1, wing: [8.1, 2.8], lasers: 0 },
  'v1.5': { name: 'Starlink V1.5', mass: 306, bus: [3.2, .22, 1.6], wings: 1, wing: [8.1, 2.8], lasers: 3 },
  v2mini: { name: 'Starlink V2 mini', mass: 800, bus: [4.1, .3, 2.7], wings: 2, wing: [12.8, 4.1], lasers: 3 },
  v3: { name: 'Starlink V3', mass: 1900, bus: [6.4, .36, 2.9], wings: 2, wing: [19, 5.6], lasers: 3 },
};
/** a name like STARLINK-1234 or STARLINK-31234 to its generation (a best guess from the numbering) */
export function genOf(name) {
  const s = String(name || '').toUpperCase(); if (/V3/.test(s)) return 'v3'; if (/V2/.test(s)) return 'v2mini';
  const n = +(s.match(/(\d{3,6})/) || [])[1]; if (!n) return 'v2mini'; return n < 1600 ? 'v1' : n < 30000 ? 'v1.5' : 'v2mini';
}

// ---------------- geometry ----------------
function builder() {
  const P = [], N = [], M = [], U = [], I = [];
  const quad = (a, b, c, d, n, m) => { const k = P.length / 3; for (const v of [a, b, c, d]) { P.push(...v); N.push(...n); M.push(m); U.push(v[0], v[2]); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  // an axis-aligned box from x0..x1 etc; materials per face: [+x,-x,+y,-y,+z,-z]
  const box = (x0, x1, y0, y1, z0, z1, mats) => {
    const m = Array.isArray(mats) ? mats : [mats, mats, mats, mats, mats, mats];
    quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1], [1, 0, 0], m[0]);
    quad([x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0], [-1, 0, 0], m[1]);
    quad([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [0, 1, 0], m[2]);
    quad([x0, y0, z1], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [0, -1, 0], m[3]);
    quad([x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [x0, y0, z1], [0, 0, 1], m[4]);
    quad([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0], [0, 0, -1], m[5]);
  };
  // a cylinder along an axis ('x' | 'y' | 'z'), centre c, radius r, from a to b
  const cyl = (ax, c, r, a, b, m, n = 14) => {
    const pt = (t, ang) => { const u = Math.cos(ang) * r, v = Math.sin(ang) * r; return ax === 'x' ? [t, c[1] + u, c[2] + v] : ax === 'y' ? [c[0] + u, t, c[2] + v] : [c[0] + u, c[1] + v, t]; };
    const nr = ang => { const u = Math.cos(ang), v = Math.sin(ang); return ax === 'x' ? [0, u, v] : ax === 'y' ? [u, 0, v] : [u, v, 0]; };
    for (let i = 0; i < n; i++) { const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, k = P.length / 3;
      for (const [t, an] of [[a, a0], [b, a0], [b, a1], [a, a1]]) { P.push(...pt(t, an)); N.push(...nr(an)); M.push(m); U.push(t, an); }
      I.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  };
  return { P, N, M, U, I, box, cyl, quad };
}
/** folded: the wings packed on the bus (as it leaves a rocket); else spread */
export function starlinkGeo(gen, folded) {
  const G = GENS[gen] || GENS.v2mini, g = builder(), [L, H, W] = G.bus, l = L / 2, w = W / 2;
  // the bus: phased array below (1), radiator/MLI top (6 gold edge bands, 0 white top), structure sides (3)
  g.box(-l, l, 0, H, -w, w, [3, 3, 0, 1, 3, 3]);
  g.box(-l + .05, l - .05, H, H + .015, -w + .05, -w + .2, 6); g.box(-l + .05, l - .05, H, H + .015, w - .2, w - .05, 6);
  // Hall thrusters (argon on V2 mini and later) on one end, star trackers on top
  g.cyl('x', [0, H * .5, -w * .45], .09, -l - .14, -l, 4); g.cyl('x', [0, H * .5, w * .45], .09, -l - .14, -l, 4);
  g.cyl('y', [l * .55, 0, -w * .6], .06, H, H + .12, 4); g.cyl('y', [l * .65, 0, -w * .45], .06, H, H + .12, 4);
  // laser terminals (V1.5 on): small turrets with glass
  for (let k = 0; k < G.lasers; k++) { const x = -l * .6 + k * l * .45, z = (k % 2 ? 1 : -1) * w * .55; g.cyl('y', [x, 0, z], .11, H, H + .16, 3); g.cyl('y', [x, 0, z], .08, H + .16, H + .2, 5); }
  // the wings: on a yoke from the bus's ends; panels with a frame
  const [wl, ww] = G.wing;
  if (folded) {
    // packed: a stack of panels lying on the bus, a little proud of it
    const packs = G.wings, ph = Math.max(.05, H * .25);
    for (let k = 0; k < packs; k++) { const x0 = -l + .1 + k * (L - .2) / packs, x1 = x0 + (L - .2) / packs - .08; g.box(x0, x1, H + .02, H + .02 + ph, -w + .25, w - .25, [3, 3, 2, 3, 3, 3]); }
  } else {
    const side = G.wings === 1 ? [1] : [1, -1];
    for (const sg of side) {
      const yokeL = G.wings === 1 ? .9 : 1.3, x0 = sg * l, xA = x0 + sg * yokeL, xB = xA + sg * wl;
      g.box(Math.min(x0, xA), Math.max(x0, xA), H * .3, H * .7, -.06, .06, 3);                  // the yoke
      const t = .03, pn = Math.max(2, Math.round(wl / ww * 2));
      for (let p = 0; p < pn; p++) { const a = xA + sg * (wl * p / pn + .03), b = xA + sg * (wl * (p + 1) / pn - .03);
        g.box(Math.min(a, b), Math.max(a, b), H * .5 - t, H * .5 + t, -ww / 2, ww / 2, [3, 3, 2, 2, 3, 3]); }
      g.box(Math.min(xA, xB), Math.max(xA, xB), H * .5 - .045, H * .5 - .03, -.05, .05, 3);       // the spine
    }
  }
  return g;
}

export const SAT_VS = HEAD + `
in vec3 aP; in vec3 aN; in float aM; in vec2 aU; uniform mat4 uVP; uniform vec3 uO, uX, uY, uZ; uniform float uS;
out vec3 vN; out vec3 vL; out float vM; out vec3 vW;
void main(){ vec3 w = uO + (uX*aP.x + uY*aP.y + uZ*aP.z)*uS; vW = w; vN = uX*aN.x + uY*aN.y + uZ*aN.z; vL = aP; vM = aM; gl_Position = uVP*vec4(w, 1.); }`;
export const SAT_FS = HEAD + `
in vec3 vN; in vec3 vL; in float vM; in vec3 vW; out vec4 o; uniform vec3 uLs, uSun, uUp, uSky, uHor, uGnd, uLc; uniform float uA; uniform int uMode;
void main(){
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n; vec3 V = normalize(-vW); int m = int(vM + .5);
  vec3 b; float rough = .5, metal = 0.;
  if (m == 1) {        // phased array: tiles in a hex-ish grid
    vec2 q = vL.xz/.18; vec2 f = abs(fract(q) - .5); float line = smoothstep(.44, .5, max(f.x, f.y));
    b = mix(vec3(.88, .89, .9), vec3(.55, .57, .6), line); rough = .55;
  } else if (m == 2) { // solar cells: deep blue-black, silver grid
    vec2 q = vec2(vL.x/.155, vL.z/.155); vec2 f = abs(fract(q) - .5); float line = smoothstep(.45, .5, max(f.x, f.y)), bus = smoothstep(.485, .5, abs(fract(vL.z/.62) - .5));
    b = mix(vec3(.035, .05, .11), vec3(.6, .62, .66), max(line*.55, bus*.8)); rough = .18; metal = .2;
  } else if (m == 3) { b = vec3(.62, .63, .65); rough = .35; metal = .8; }          // frame, yoke, structure
  else if (m == 4) { b = vec3(.08); rough = .6; }                                      // thrusters, dark parts
  else if (m == 5) { b = vec3(.05, .07, .1); rough = .05; metal = .5; }             // glass
  else if (m == 6) { b = vec3(.85, .64, .26); rough = .3; metal = .9; }             // gold foil
  else { b = vec3(.94, .94, .93); rough = .7; }                                      // white top
  if (uMode == 2) b *= .7;
  float h = dot(n, uUp); vec3 amb = h > 0. ? mix(uHor, uSky, h) : mix(uHor, uGnd, -h);
  float dif = max(dot(n, uLs), 0.); vec3 R = reflect(-uLs, n); float sp = pow(max(dot(R, V), 0.), mix(90., 8., rough))*(1. - rough*.8);
  vec3 f0 = mix(vec3(.04), b, metal);
  vec3 col = b*(max(amb*.45, vec3(.16, .17, .19)) + uLc*dif*(1. - metal*.5)) + f0*sp*uLc*1.3;   // a faint fill so it still reads on the night side
  o = vec4(col*uA, uA);
}`;
