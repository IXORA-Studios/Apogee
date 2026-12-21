// Where the Sun, the Moon and the planets are at a moment. Pure sums, nothing fetched.
// Vectors are z-up. "Equatorial" is the frame of the stars (Earth's equator, of date); toFixed() turns it with the
// Earth, into the frame the globe uses. Distances are in Earth radii, so everything shares the globe's scale.
//   Sun and planets: Keplerian elements for 1800-2050 (E. M. Standish, JPL Solar System Dynamics, "Approximate
//   Positions of the Planets", table 1), good to a few arcminutes. Moon: the largest terms of Meeus, Astronomical
//   Algorithms, ch. 47, good to about a tenth of a degree. Far finer than a pixel in any view here.
const D = Math.PI / 180, wrap = x => ((x % 360) + 360) % 360;
export const AU = 149597870.7 / 6371;                       // one astronomical unit, in Earth radii
const cen = ms => (ms / 864e5 - 10957.5) / 36525;            // centuries since J2000
export const gmst = ms => wrap(280.46061837 + 360.98564736629 * (ms / 864e5 - 10957.5));
const tiltOf = T => (23.43929 - .0130042 * T) * D;           // the ecliptic to the equator
const PREC = 1.396971;                                       // the equinox's drift along the ecliptic, degrees a century
const eclToEq = (v, T) => { const c = Math.cos(tiltOf(T)), s = Math.sin(tiltOf(T)); return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c]; };
/** a vector among the stars to the turning Earth's own frame */
export const toFixed = (v, ms) => { const a = -gmst(ms) * D, c = Math.cos(a), s = Math.sin(a); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]]; };

// a (AU), e, tilt, mean longitude, longitude of perihelion, node (degrees), each with its change a century
const EL = {
  mercury: [[.38709927, .20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593], [3.7e-7, 1.906e-5, -.00594749, 149472.67411175, .16047689, -.12534081]],
  venus: [[.72333566, .00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255], [3.9e-6, -4.107e-5, -7.889e-4, 58517.81538729, .00268329, -.27769418]],
  earth: [[1.00000261, .01671123, -1.531e-5, 100.46457166, 102.93768193, 0], [5.62e-6, -4.392e-5, -.01294668, 35999.37244981, .32327364, 0]],
  mars: [[1.52371034, .0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891], [1.847e-5, 7.882e-5, -.00813131, 19140.30268499, .44441088, -.29257343]],
  jupiter: [[5.202887, .04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909], [-1.1607e-4, -1.3253e-4, -.00183714, 3034.74612775, .21252668, .20469106]],
  saturn: [[9.53667594, .05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448], [-.0012506, -5.0991e-4, .00193609, 1222.49362201, -.41897216, -.28867794]],
  uranus: [[19.18916464, .04725744, .77263783, 313.23810451, 170.9542763, 74.01692503], [-.00196176, -4.397e-5, -.00242939, 428.48202785, .40805281, .04240589]],
  neptune: [[30.06992276, .00859048, 1.77004347, -55.12002969, 44.96476227, 131.78422574], [2.6291e-4, 5.105e-5, 3.5372e-4, 218.45945325, -.32241464, -.00508664]],
};
export const PLANETS = ['mercury', 'venus', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'];
// from the Sun, on the ecliptic of date, AU; `at` (degrees) asks for a place on the orbit in place of where it is now
function helio(k, T, at) {
  const [e0, d] = EL[k], [a, e, I, L, w, O] = e0.map((x, i) => x + d[i] * T);
  const M = (at != null ? at : wrap(L - w)) * D; let E = M + e * Math.sin(M); for (let i = 0; i < 6; i++) E -= (E - e * Math.sin(E) - M) / (1 - e * Math.cos(E));
  const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E), p = (w - O) * D, n = (O + PREC * T) * D, i = I * D;
  const cp = Math.cos(p), sp = Math.sin(p), cn = Math.cos(n), sn = Math.sin(n), ci = Math.cos(i), si = Math.sin(i);
  return [(cp * cn - sp * sn * ci) * x + (-sp * cn - cp * sn * ci) * y, (cp * sn + sp * cn * ci) * x + (-sp * sn + cp * cn * ci) * y, sp * si * x + cp * si * y];
}
/** the Sun seen from Earth's centre, equatorial, in Earth radii */
export function sunAt(ms) { const T = cen(ms), e = helio('earth', T); return eclToEq(e.map(x => -x * AU), T); }
/** a planet seen from Earth's centre, equatorial, in Earth radii */
export function planetAt(k, ms) { const T = cen(ms), e = helio('earth', T), p = helio(k, T); return eclToEq([0, 1, 2].map(i => (p[i] - e[i]) * AU), T); }
/** a planet's whole orbit round the Sun, equatorial, from the Sun, in Earth radii: n points, closed */
export function orbitOf(k, ms, n = 128) { const T = cen(ms), out = []; for (let i = 0; i <= n; i++) out.push(eclToEq(helio(k, T, 360 * i / n).map(x => x * AU), T)); return out; }

// longitude and distance: D, M, M', F, then sin (1e-6 deg), cos (m); latitude: D, M, M', F, then sin (1e-6 deg)
const LR = [[0, 0, 1, 0, 6288774, -20905355], [2, 0, -1, 0, 1274027, -3699111], [2, 0, 0, 0, 658314, -2955968], [0, 0, 2, 0, 213618, -569925], [0, 1, 0, 0, -185116, 48888], [0, 0, 0, 2, -114332, -3149], [2, 0, -2, 0, 58793, 246158], [2, -1, -1, 0, 57066, -152138], [2, 0, 1, 0, 53322, -170733], [2, -1, 0, 0, 45758, -204586], [0, 1, -1, 0, -40923, -129620], [1, 0, 0, 0, -34720, 108743], [0, 1, 1, 0, -30383, 104755], [2, 0, 0, -2, 15327, 10321], [0, 0, 1, 2, -12528, 0], [0, 0, 1, -2, 10980, 79661], [4, 0, -1, 0, 10675, -34782], [0, 0, 3, 0, 10034, -23210], [4, 0, -2, 0, 8548, -21636]];
const BT = [[0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237], [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198], [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324]];
/** the Moon's ecliptic longitude and latitude (degrees, of date) and distance (km) */
export function moonEcl(ms) {
  const T = cen(ms), Lp = 218.3164477 + 481267.88123421 * T, d = (297.8501921 + 445267.1114034 * T) * D, m = (357.5291092 + 35999.0502909 * T) * D, mp = (134.9633964 + 477198.8675055 * T) * D, f = (93.272095 + 483202.0175233 * T) * D, E = 1 - .002516 * T;
  let l = 0, r = 0, b = 0;
  for (const [a, s, p, q, x, y] of LR) { const t = a * d + s * m + p * mp + q * f, k = s ? E : 1; l += x * k * Math.sin(t); r += y * k * Math.cos(t); }
  for (const [a, s, p, q, x] of BT) b += x * (s ? E : 1) * Math.sin(a * d + s * m + p * mp + q * f);
  return [wrap(Lp + l / 1e6), b / 1e6, 385000.56 + r / 1000];
}
/** the Moon seen from Earth's centre, equatorial, in Earth radii */
export function moonAt(ms) { const [l, b, km] = moonEcl(ms), r = km / 6371, c = Math.cos(b * D); return eclToEq([r * c * Math.cos(l * D), r * c * Math.sin(l * D), r * Math.sin(b * D)], cen(ms)); }
/** the Moon's path over the month around now, equatorial, in Earth radii */
export function moonPath(ms, n = 96) { const P = 27.321661 * 864e5, out = []; for (let i = 0; i <= n; i++) out.push(moonAt(ms + P * (i / n - .5))); return out; }
/** a direction given on the ecliptic (degrees), equatorial, unit length */
export const eclDir = (lon, lat, ms) => eclToEq([Math.cos(lat * D) * Math.cos(lon * D), Math.cos(lat * D) * Math.sin(lon * D), Math.sin(lat * D)], cen(ms));
/** radii in Earth radii */
export const RAD = { sun: 109.2, moon: .2727, earth: 1, mercury: .3829, venus: .9499, mars: .532, jupiter: 10.97, saturn: 9.14, uranus: 3.98, neptune: 3.865 };
