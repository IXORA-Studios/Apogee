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
const CLIMB = [[0, 0, 0], [32, 558, 1.9], [63, 1496, 9.1], [121, 4953, 41.1], [162, 6077], [243, 8080], [364, 14139], [483, 26163, 161], [488, 26600, 161.6]];
export const climbV = curve(CLIMB.map(r => [r[0], r[1] / 3600])), climbH = curve(CLIMB.filter(r => r[2] != null).map(r => [r[0], r[2]]));

// the coast up to the orbit is slower than the orbit itself: the insertion burn adds this (26,045 km/h was shown before it), km/s
export const INSERT = .088;

// the way home: [seconds before the catch, km/h, km above the tower's arms]. The deorbit burn starts it
export const DEORBIT = -3383;
const HOME = [[-3437, 26459, 243], [-2412, 26587, 175], [-1875, 26827, 122], [-1282, 26700, 82.9], [-1115, 26076, 77.2], [-1018, 25445, 74], [-918, 24543, 70.1], [-795, 23016, 65.8], [-695, 21297, 63], [-645, 20212, 61.4],
  [-545, 17490, 56.6], [-445, 13778, 50.5], [-345, 9694, 42.5], [-245, 4969, 34.9], [-195, 2850, 28.6], [-145, 828, 18.5], [-120, 633, 14.4], [-95, 548, 10.4], [-70, 477, 6.9], [-47, 422, 4], [-20, 330, 1.15],
  [-18.5, 320, 1.02], [-16, 270, .78], [-14, 215, .58], [-11, 150, .4], [-8, 95, .22], [-5, 45, .1], [-2, 12, .02], [0, 0, 0]];
export const homeV = curve(HOME.map(r => [r[0], r[1] / 3600])), homeH = curve(HOME.map(r => [r[0], r[2]]));

/** the ship's three centre engines through the landing burn: how hard each pushes `x` seconds before the catch (x < 0) */
const LAND = [[-18.5, 0], [-18, -1.5], [-17.5, -8]];   // lit one after another; shut down one after another
export const landEngines = x => LAND.map(([a, b]) => Math.max(0, Math.min(1, (x - a) / .4, (b - x) / .25)));
export const FLIP = [-16.5, -13.5];

// flights measured on their own webcast. orbit: tilt, and the height that gives its measured time round (a mean over the
// ten positions read off the webcast's globe); sink: see path.js; heights: [seconds, km] as shown; caught: when the last engine went out
export const FLOWN = [
  { is: l => /starship/i.test(l.rocket || '') && /flight 16\b/i.test([l.name, l.mission].join(' ')), inc: 30.39, south: true, hMean: 265.7, sink: 7, caught: 81083,
    heights: [[1479, 274], [2051, 277], [9661, 260], [25682, 254], [49986, 264], [63846, 252], [77200, 249], [77646, 243]] },
];
export const flown = l => FLOWN.find(f => f.is(l)) || null;
