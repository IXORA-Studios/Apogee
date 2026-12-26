// How an orbital Starship climbs, circles and comes home, as read from the overlay of SpaceX's webcast of Flight 16
// (21-22 Dec 2026): speed over the ground, height and engines. It is the only such flight measured so far, so it is the
// pattern for every orbital Starship until another one is; for all but Flight 16 itself it stays an estimate.

/** a smooth curve through [x, y] points that never overshoots them (monotone cubic); flat beyond its ends */
export function curve(pts) {
  const n = pts.length, X = pts.map(p => p[0]), Y = pts.map(p => p[1]), d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((Y[i + 1] - Y[i]) / (X[i + 1] - X[i]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return x => {
    if (x <= X[0]) return Y[0]; if (x >= X[n - 1]) return Y[n - 1];
    let lo = 0, hi = n - 1; while (hi - lo > 1) { const c = (lo + hi) >> 1; if (X[c] <= x) lo = c; else hi = c; }
    const h = X[hi] - X[lo], u = (x - X[lo]) / h, u2 = u * u, u3 = u2 * u;
    return Y[lo] * (2 * u3 - 3 * u2 + 1) + m[lo] * h * (u3 - 2 * u2 + u) + Y[hi] * (3 * u2 - 2 * u3) + m[hi] * h * (u3 - u2);
  };
}

// the climb: [seconds, km/h, km], to engine cutoff at 488 s (heights are missing where the overlay showed none)
export const CUTOFF = 488;
// Two speeds on the way (T+12, 20, 48 and 92 s) are filled in: a rocket leaves slowly and pulls harder as it gets lighter.
const CLIMB = [[0, 0], [12, 128], [20, 285], [32, 558], [48, 990], [63, 1496], [92, 2980], [121, 4953], [162, 6077], [243, 8080], [364, 14139], [483, 26163], [488, 26600]];
// how far it leans from the vertical, in degrees: straight up off the pad, then one smooth turn. Fitted so that speed and lean
// together give the heights shown (1.9 km at 32 s, 9.1 at 63, 41.1 at 121, 161 at 483), close to the lean its attitude icon shows
const LEAN = curve([[0, 0], [6, 0], [14, 2.6], [32, 13.9], [63, 36.1], [95, 51.4], [121, 56.3], [162, 64.6], [243, 78.3], [364, 88], [440, 90.4], [488, 88.5]]);
export const climbV = curve(CLIMB.map(r => [r[0], r[1] / 3600]));
/** its speed over the ground, km/s: the part of its speed that is not climbing, so the path and the numbers are one flight */
export const climbFlat = x => climbV(x) * Math.sin(LEAN(x) * Math.PI / 180);
const RISE = [0]; for (let t = 0; t < CUTOFF; t += .5) RISE.push(RISE[RISE.length - 1] + climbV(t + .25) * Math.cos(LEAN(t + .25) * Math.PI / 180) * .5);
export const climbH = x => { const u = Math.max(0, Math.min(RISE.length - 1, x * 2)), i = Math.min(RISE.length - 2, Math.floor(u)), f = u - i, m = k => climbV(k / 2) * Math.cos(LEAN(k / 2) * Math.PI / 180) * .5, f2 = f * f, f3 = f2 * f;
  return RISE[i] * (2 * f3 - 3 * f2 + 1) + m(i) * (f3 - 2 * f2 + f) + RISE[i + 1] * (3 * f2 - 2 * f3) + m(i + 1) * (f3 - f2); };

// the coast up to the orbit is slower than the orbit itself: the insertion burn adds this (26,045 km/h was shown before it), km/s
export const INSERT = .088;

// the way home: [seconds before the catch, km/h, km above the tower's arms]. The deorbit burn starts it
export const DEORBIT = -3383;
const HOME = [[-3437, 26459, 243], [-2412, 26587, 175], [-1875, 26827, 122], [-1282, 26700, 82.9], [-1115, 26076, 77.2], [-1018, 25445, 74], [-918, 24543, 70.1], [-795, 23016, 65.8], [-695, 21297, 63], [-645, 20212, 61.4],
  [-545, 17490, 56.6], [-445, 13778, 50.5], [-345, 9694, 42.5], [-275, 6320, 37.3], [-253, 5309, 35.6], [-231, 4366, 33.5], [-209, 3426, 30.9], [-187, 2524, 27.1], [-176, 2050, 24.5], [-165, 1533, 22], [-154, 1039, 19.9], [-143, 805, 18.1], [-132, 695, 16.3], [-110, 588, 12.7], [-88, 529, 9.4], [-66, 459, 6.3], [-47, 422, 4], [-20, 330, 1.15],
  [-18.5, 320, 1.02], [-16, 270, .78], [-14, 215, .58], [-11, 150, .4], [-8, 95, .22], [-5, 45, .1], [-2, 12, .02], [0, 0, 0]];
export const homeV = curve(HOME.map(r => [r[0], r[1] / 3600])), homeH = curve(HOME.map(r => [r[0], r[2]]));
// near the end it falls almost straight down, and the small part of its speed that carries it over the ground is less than the
// overlay's rounding: from here on it is written out (km/s), so that it glides in, and is over the arms when it stands still
const GLIDE = curve([[-160, .245], [-154, .205], [-143, .145], [-132, .1], [-121, .07], [-110, .052], [-99, .042], [-88, .034], [-77, .028], [-66, .022], [-55, .015], [-40, .012], [-20, .011], [-16.5, .013], [-14, .017], [-11, .01], [-8, .003], [-5.5, 0], [0, 0]]);
/** its speed over the ground on the way home, km/s */
export const homeFlat = x => { const c = homeH(x + .5) - homeH(x - .5), f = Math.sqrt(Math.max(0, homeV(x) ** 2 - c * c)); if (x <= -160) return f; const k = Math.min(1, (x + 160) / 8); return f * (1 - k) + GLIDE(x) * k; };

// The last four minutes, read off the webcast's attitude icon (which way the nose points, and the small stick that shows where
// the air comes from) and the coast under it. It crosses the coast north of South Padre Island, turns right over the Gulf (the
// last place to give up the landing), comes back from the north-east, and slides over the tower into the arms.
export const TURN = -240;                                   // seconds before the catch: until here it follows its orbit's track
export const TOWER = 150;                                   // where Pad 2's arms reach from its tower, in degrees from north (from the drone's look round it)
export const homeWay = curve([[-240, 100], [-215, 106], [-200, 116], [-190, 130], [-180, 157], [-170, 190], [-160, 220], [-150, 238], [-120, 235], [-90, 224], [-62, 205], [-48, 160], [-40, 150], [0, 150]]);   // the way it moves
export const homeNose = curve([[-240, 100], [-215, 108], [-205, 130], [-190, 180], [-180, 202], [-170, 232], [-160, 262], [-152, 272], [-143, 265], [-130, 248], [-100, 230], [-64, 211], [-57, 190], [-50, 160], [-40, 150], [0, 150]]);   // where its nose points
export const homeLift = curve([[-240, 58], [-225, 50], [-208, 30], [-198, 6], [-188, -14], [-175, -16], [-160, -7], [-145, 0], [-18, 0], [-17, 6], [-16, 24], [-15, 58], [-14, 88], [-13, 100], [-12, 105], [-10, 105], [-8, 100], [-6, 95], [-4, 91.5], [-2.5, 90], [0, 90]]);   // how high its nose is; past 90 it leans back to stop

/** the ship's three centre engines through the landing burn: how hard each pushes `x` seconds before the catch (x < 0) */
const LAND = [[-18.5, 0], [-18, -1.5], [-17.5, -8]];   // lit one after another; shut down one after another
export const landEngines = x => LAND.map(([a, b]) => Math.max(0, Math.min(1, (x - a) / .4, (b - x) / .25)));

// flights measured on their own webcast. orbit: tilt, and the height that gives its measured time round (a mean over the
// ten positions read off the webcast's globe); sink: see path.js; heights: [seconds, km] as shown; caught: when the last engine went out
export const FLOWN = [
  { is: l => /starship/i.test(l.rocket || '') && /flight 16\b/i.test([l.name, l.mission].join(' ')), inc: 30.39, south: true, hMean: 265.7, sink: 7, caught: 81083,
    heights: [[1479, 274], [2051, 277], [9661, 260], [25682, 254], [49986, 264], [63846, 252], [77200, 249], [77646, 243]] },
];
export const flown = l => FLOWN.find(f => f.is(l)) || null;
