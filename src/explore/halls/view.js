// How the Gate is looked at: the camera, where the four gates stand, and the great disc behind them, which is the app's own planet far
// off in the haze (planet/travel.js brings it here and takes it away again). Numbers only, nothing is drawn here.
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], nrm = a => { const l = Math.hypot(...a) || 1; return a.map(x => x / l); }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const mul = (a, b) => { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; return o; };
export const WATER = -1.1;
// a camera as Blender has it: place, point it looks at, lens on 36 mm, picture shifted off centre
export function camera(c, W, H) {
  const asp = W / H; let hw, hh, s = 18 / c.lens; if (c.tall) { hh = s; hw = hh * asp; } else { hh = s / Math.max(1.2, Math.min(asp, 1.6)); hw = hh * asp; }
  const px = 2 * c.sx * s / hw, py = (c.low ? Math.max(2 * c.sy * s, hh - c.low) : 2 * c.sy * s) / hh + (c.drop || 0), n = 1.5, f = 6000, P = new Float32Array([1 / hw, 0, 0, 0, 0, 1 / hh, 0, 0, px, py, -(f + n) / (f - n), -1, 0, 0, -2 * f * n / (f - n), 0]);
  const F = nrm([c.to[0] - c.at[0], c.to[1] - c.at[1], c.to[2] - c.at[2]]), R = nrm(cross(F, [0, 0, 1])), U = cross(R, F), e = c.at;
  const V = new Float32Array([R[0], U[0], -F[0], 0, R[1], U[1], -F[1], 0, R[2], U[2], -F[2], 0, -dot(R, e), -dot(U, e), dot(F, e), 1]), M = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, 0, 2 * WATER, 1]), VP = mul(P, V);
  return { VP, VM: mul(VP, M), eye: e, F, R, U, hw, hh, px, py, sky: [R.map((x, i) => x * hw), U.map((x, i) => x * hh)], put: p => { const x = VP[0] * p[0] + VP[4] * p[1] + VP[8] * p[2] + VP[12], y = VP[1] * p[0] + VP[5] * p[1] + VP[9] * p[2] + VP[13], w = VP[3] * p[0] + VP[7] * p[1] + VP[11] * p[2] + VP[15]; return [(x / w * .5 + .5) * W, (.5 - y / w * .5) * H, w]; } };
}

const cl = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t, ss = (x, a, b) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** the four gates: name, where across, how high, how deep */
export const GATES = [['Rockets', -142, 150, -20], ['Stations', -18, 92, -20], ['Missions', 92, 116, -20], ['Makers', 176, 72, -20]], CX = [-142, -18, 92, 176];
/** the same camera with room for the rail a tablet has at its left */
export const beside = (c, W, H) => { const rail = W >= 620 && W < 900 ? 88 : 0; if (rail) { const a = W / H; c.sx -= rail / W * a / 2 / Math.max(1.2, Math.min(a, 1.6)); } return camera(c, W, H); };
/**
 * The view of the gates, and with t the way through the one you picked.
 * @param {{ pick?: number, pan?: number, px?: number, py?: number, drop?: number, turn?: boolean }} o turn: you turn round where you stand, to your own wing behind you; the gate you point at, how far a narrow picture has moved sideways, where the mouse is, and how much lower the gates stand than at rest
 */
export function gateView(W, H, t = 0, { pick = 0, pan = 0, px = 0, py = 0, drop = 0, turn = false } = {}) {
  const ph = W < 620, nar = ph || W / H < 1.15, c = CX[pick], p0 = ph ? [-92 + pan, -400, 15] : [-20 + pan, -400, 15], p1 = [mix(p0[0], c, .72), -210, 13], p2 = [c - 3, 30, 12], a = turn ? 0 : t * t * (1.7 - .7 * t), yaw = turn ? ss(t, .04, 1.1) * 1.5 : 0, at = [0, 1, 2].map(i => (1 - a) ** 2 * p0[i] + 2 * a * (1 - a) * p1[i] + a * a * p2[i]); at[0] += px * 5 * (1 - a); at[2] += py * 1.6 * (1 - a);
  const ax = turn ? at[0] + Math.sin(yaw) * 190 : mix(at[0], c, ss(t, .02, .5) * .55), view = dy => beside({ at, to: [ax, at[1] + Math.cos(yaw) * 190, mix(at[2], at[2] + 14, a)], lens: mix(ph ? 33 : nar ? 20 : 24, ph ? 27 : 20, a), sx: mix(ph ? .02 : -.03, 0, a), sy: mix(ph ? .17 : .19, .17, a) + dy, tall: ph, low: ph ? 0 : mix(.19, .9, a), drop }, W, H); if (!ph || a > .5) return view(0);
  const top = Math.min(...GATES.map(([, x, h]) => view(0).put([x, -14, h + 27])[1])) - 34; return view(Math.min(.13, Math.max(0, 212 - top) / H) * (1 - ss(a, 0, .4)));
}

/** the ball the disc is: its middle and its radius */
export const BALL = [330, 2700, -520, 1500];
/** the disc a ball makes in the picture, measured along its upper edge: middle and radius in pixels */
export function discOf(cam, b) {
  const e = cam.eye, v = [b[0] - e[0], b[1] - e[1], b[2] - e[2]], d = Math.hypot(...v), u = nrm(v), k = b[3] / d, q = b[3] * Math.sqrt(Math.max(1e-6, 1 - k * k)), m = [0, 1, 2].map(i => b[i] - u[i] * b[3] * k), X = nrm(cross(u, [0, 0, 1])), Z = cross(X, u);   // the line of sight touches a ball along a ring in front of its middle
  const [[x1, y1], [x2, y2], [x3, y3]] = [-.8, 0, .8].map(a => cam.put(m.map((c, i) => c + q * (X[i] * Math.sin(a) + Z[i] * Math.cos(a))))), D = 2 * (x1 * (y2 - y3) + x2 * (y3 - y1) + x3 * (y1 - y2)), s1 = x1 * x1 + y1 * y1, s2 = x2 * x2 + y2 * y2, s3 = x3 * x3 + y3 * y3;
  const cx = (s1 * (y2 - y3) + s2 * (y3 - y1) + s3 * (y1 - y2)) / D, cy = (s1 * (x3 - x2) + s2 * (x1 - x3) + s3 * (x2 - x1)) / D; return { cx, cy, r: Math.hypot(x2 - cx, y2 - cy) };
}
/** how high the horizon lies in the picture, from the top (0 to 1): what stands far off is mirrored there in the water */
export const levelOf = (cam, H) => cam.put([cam.eye[0], cam.eye[1] + 5000, cam.eye[2]])[1] / H;
