// What every moving part of ship and booster does at one moment, and what the air does to them. Pure: no drawing, no memory. It reads
// the flight (flight.js) and nothing else, so a replay can be scrubbed both ways and everything drawn from it agrees.
// None of this is telemetry: SpaceX doesn't publish it. The burns and attitudes are the plan's; the tilt of the engines, the flaps, the
// fins, the vapour and the plasma are what that plan would ask for, worked out with plain physics and checked against the webcast of Flight 16.
import { flightAt, thrustAt, add, sub, mul, dot, nrm, ease, M, RE_KM } from '../flight.js';

const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), D = Math.PI / 180, rnd = i => { const x = Math.sin(i * 91.17 + 3.1) * 43758.5453; return x - Math.floor(x); };
export const LIMIT = 15 * D;   // how far a Raptor swings, as reported
// how readily a vehicle turns when its engines push from the side: moment of inertia / (thrust x lever arm), in rad per rad/s²
const TURN = { ship: .23, boost: .30, stack: 1.1 };
// how the flaps stand: degrees folded towards the lee side (ship.mesh.json). Parked: measured on photos; falling: read off the webcast
export const FOLD = { parked: [84, 75], fall: [48, 40], flip: [6, 72], caught: [76, 66] };

/** air pressure against sea level, and the speed of sound (m/s), at `h` km */
export const airAt = h => Math.exp(-Math.max(0, h) / 7.2), soundAt = h => (h < 11 ? 340 - 4.1 * Math.max(0, h) : 295);
/** how much a craft at `v` m/s and `h` km glows: 1 at the brightest moment of Flight 16's entry (about 77 km up, 7.2 km/s) */
export function plasmaAt(v, h) {
  if (h > 130 || v < 2000) return 0; const rho = 1.225 * Math.exp(-h / 7.0), q = Math.sqrt(rho) * (v / 1000) ** 3.6;   // heating: thin air, very fast
  return cl((q - .55) / 4.6) ** .75 * ease((v - 3600) / 1800) * ease((118 - h) / 18);
}
/** how much water the air round it lets go near the speed of sound: only low down, where the air is damp */
export const vapourAt = (mach, h) => Math.exp(-(((mach - 1.0) / .12) ** 2)) * Math.exp(-Math.max(0, h - 1) / 6.5) * (mach > .5 ? 1 : 0);

const rows = { ship: [[3, 0], [3, 1]], boost: [[3, 0], [10, 1], [20, 2]] };
// every engine on its own: they light and stop a moment apart, glow on for a while, and leave a last orange flare behind in thick air
const LAGS = Array.from({ length: 26 }, (_, i) => i * .1), HEAT = [[0, .22], [.5, .2], [1.2, .18], [2.5, .15], [5, .12], [9, .08], [15, .05]];
function engines(L, t, who, air) {
  const at = s => { const q = thrustAt(L, s); return who === 'ship' ? q.ship.map((x, k) => (k === 0 && q.each ? q.each : [x, x, x])) : (q.boost || [0, 0, 0]).map((x, k) => Array(rows.boost[k][0]).fill(x)); };
  const T = LAGS.map(l => at(t - l)), H = HEAT.map(([l, w]) => [at(t - l), w]), out = [];
  rows[who].forEach(([n, k]) => { for (let i = 0; i < n; i++) {
    const s = rnd(k * 40 + i), one = who === 'ship' && T[0][k].some(x => x !== T[0][k][0]) ? 0 : 1, g = (a, d) => cl(a * (1 + .7 * one) - .7 * one * s * (1 - d));
    // the gas behind the throat needs a moment to go: a short tail after the valves shut
    let thr = g(T[0][k][i], T[0][k][i] >= 1 ? 1 : 0); for (const [j, f] of [[1, .55], [2, .28], [3, .12], [4, .05]]) thr = Math.max(thr, T[j][k][i] > T[0][k][i] ? T[j][k][i] * f * (.7 + .6 * s) : 0);
    const heat = cl(H.reduce((a, [q, w]) => a + q[k][i] * w, 0)); let flare = 0;
    if (T[0][k][i] < .02) { const j = T.findIndex(q => q[k][i] > .3); if (j > 0) { const x = j * .1 - (T[j][k][i] - .3) * 0, y = (x - .35 - s * .2) / 1.7; flare = air * cl(x / .5) * (y < 0 ? 1 : cl(1 - y) ** 1.5); } }
    out.push({ thr: cl(thr), heat, flare, ring: k, i });
  } });
  return out;
}

/** turning: how fast the nose is made to swing, in the craft's own axes (rad/s²) */
function swing(F0, F1, F2, h) { const a = mul(add(sub(F2.Y, F1.Y), sub(F0.Y, F1.Y)), 1 / (h * h)); return [dot(a, F1.X), dot(a, F1.Z)]; }
const small = (t, k) => Math.sin(t * 1.9 + k) * .5 + Math.sin(t * 3.7 + k * 2.3) * .3 + Math.sin(t * 7.1 + k * 4.1) * .2;   // a steady hand is never quite still

/**
 * L: { P, l } as for flightAt; t: seconds from liftoff; F: flightAt(L, t) if the caller has it.
 * Returns { t, ship, boost }: each { eng: [{ thr, heat, flare, tx, tz }], air: { p, h, v, mach, flow, plasma, vapour }, … }, ship with
 * { fold: [forward right, forward left, aft right, aft left] in degrees, door, wear }, boost with { fins: [belly side, right, left] in radians }
 */
export function partsAt(L, t, F = flightAt(L, t)) {
  if (!F) return null; const P = L.P, h = F.stacked ? .5 + 1.5 * ease(t / 10) : .5,   // the stack turns slowly: look over a longer moment, or small bends in the path would shake the engines
     A = flightAt(L, t - h), B = flightAt(L, t + h), home = F.shipCatchAt, tl = P.booster ? P.booster.tLand : null, out = { t };
  for (const who of ['ship', 'boost']) {
    const S = F[who]; if (!S) { out[who] = null; continue; } const a = A[who], b = B[who], same = a && b && A.stacked === B.stacked;
    const km = Math.max(0, (Math.hypot(...S.p) - 1) * RE_KM), vel = same ? mul(sub(b.p, a.p), 1 / (M * Math.max(.2, Math.min(P.tEnd, t + h) - Math.max(-1, t - h)))) : [0, 0, 0], v = Math.hypot(...vel), dir = v > 2 ? nrm(vel) : null;
    const air = airAt(km), mach = v / soundAt(km), flow = dir ? [-dot(dir, S.X), -dot(dir, S.Y), -dot(dir, S.Z)] : [0, -1, 0], push = air * Math.min(1, (v / 160) ** 2);   // push: how much the air has to say
    const eng = engines(L, t, who, air), sw = same ? swing(a, S, b, h) : [0, 0], k = F.stacked ? TURN.stack : TURN[who], life = F.stacked || !same ? .25 * D : .5 * D;
    const tx = cl(sw[0] * k, -LIMIT, LIMIT) + small(t, 1) * life, tz = cl(sw[1] * k, -LIMIT, LIMIT) + small(t, 4) * life;
    const r = { eng: eng.map(e => { const steers = who === 'ship' ? e.ring === 0 : e.ring < 2, on = steers ? cl(e.thr * 3) : 0; return { ...e, tx: tx * on, tz: tz * on }; }), air: { p: air, h: km, v, mach, flow, push, plasma: who === 'ship' && home != null && t > home - 2600 ? plasmaAt(v, km) : 0, vapour: dir ? vapourAt(mach, km) : 0 } };
    if (who === 'ship') {
      const x = home == null ? null : t - home, mixF = (a, b, k) => a.map((q, i) => q + (b[i] - q) * k); let f = FOLD.parked, stir = 0;
      if (x != null && x > -2000) {   // spread for the entry, working all the way down, then the flip: forward flaps out, aft ones in, and folded again to be caught
        f = mixF(FOLD.parked, FOLD.fall, ease((x + 1960) / 45)); f = mixF(f, FOLD.flip, ease((x + 17.2) / 1.6)); f = mixF(f, FOLD.caught, ease((x + 13.6) / 3.5)); stir = ease((x + 1500) / 200) * (1 - ease((x + 17) / 2));
      }
      const roll = small(t * .9, 2) * 5 * stir, pitch = small(t * .6, 7) * 6 * stir;
      r.fold = [f[0] + pitch + roll, f[0] + pitch - roll, f[1] - pitch + roll * .8, f[1] - pitch - roll * .8].map((q, i) => cl(q, 0, i < 2 ? 84 : 90));
      r.door = F.pez ? F.pez.door : 0; r.wear = x == null ? 0 : ease((x + 1750) / 900);
    } else {
      // the fins hold still on the way up; coming down they do the steering: together for pitch and yaw, against each other for roll
      const free = !F.stacked && P.booster ? ease((t - F.tSep - 14) / 6) * (1 - ease((t - tl) / 2)) : 0, g = free * cl(push * 1.6 + .08), yaw = cl(sw[0] * 1.6, -.35, .35) + small(t, 3) * .10, pit = cl(sw[1] * 1.6, -.35, .35) + small(t * .8, 9) * .10, rl = small(t * .7, 5) * .07;
      r.wear = F.stacked || !P.booster ? 0 : ease((t - F.tSep - 20) / Math.max(60, tl - F.tSep - 60));   // soot and heat on the way home
      r.fins = [yaw + rl, pit + rl, -pit + rl].map(q => cl(q, -.44, .44) * g);
    }
    out[who] = r;
  }
  // cold gas: tanks breathing on the pad until liftoff. The ship also vents once before the landing burn (Flight 16, T-37 s), left out on purpose: at this distance it looked as if the ship were on fire
  const pad = F.stacked && P.starship ? cl(1 - ease((t + 2) / 4)) * ease((t + 122) / 12) : 0;
  out.breath = { pad }; return out;
}

/** the light a craft's own flames throw on it, and the shared plume below its jets. eng: [{ x, z, y, R, thr, tx, tz }] */
export function plumeOf(eng, air) {
  const on = eng.filter(e => e.thr > .02), n = eng.length, big = n > 12, sum = eng.reduce((a, e) => a + e.thr, 0); if (!on.length) return null;
  const mix = (a, b, k) => a + (b - a) * k, share = sum / n, tx = on.reduce((a, e) => a + e.tx, 0) / on.length, tz = on.reduce((a, e) => a + e.tz, 0) / on.length, R0 = Math.max(.75, ...on.map(e => Math.hypot(e.x, e.z) + e.R));
  const open = mix(.75, big ? .085 : .05, Math.min(1, air * 3)), len = mix(26, big ? 84 : 15, Math.min(1, air * 2)) * (.45 + .55 * Math.sqrt(share)), k = big ? share : share * n / 33 * 1.7, ext = Math.min(big ? 235 : 110, len * 2.8), w = R0 * 1.5 + ext * open * 1.5;
  return { min: [Math.min(0, tx * ext) - w, -ext, Math.min(0, tz * ext) - w], max: [Math.max(0, tx * ext) + w, 0, Math.max(0, tz * ext) + w], ax: [tx, 0, tz], c: [R0, k * (big ? 1 : .55), len, open], top: 0, share, big };
}
