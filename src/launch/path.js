// The planned path of a launch, for the globe. Launch Library gives the pad, the target orbit's name and the
// flight plan's event times, never live telemetry: so this is an estimate, drawn and labelled as one.
// Model: the whole flight rides one inertial great circle through the pad at T0 (the orbit plane), climbing
// along it until cutoff, then circling; the Earth turns underneath. The booster gets its own short arc home.
import { tail } from './outcome.js';
import { climbV, climbH, climbFlat, homeV, homeH, homeFlat, homeWay, TURN, TOWER, CUTOFF, INSERT, DEORBIT, curve, flown } from './profile.js';

const R_E = 6371, W_E = 2 * Math.PI / 86164.1, D = Math.PI / 180;
const find = (ev, re, after = -1e9) => { const e = ev.find(x => x[0] > after && re.test(x[1])); return e ? e[0] : null; };
/** staging: the plan's own separation ("Stage Separation", "Stage 2 Separation", hot staging), or main-engine cutoff when it names none */
export const sepTime = ev => find(ev, /stage\s*\d?\s*sep|hot.?stag/i, 0) ?? find(ev, /\bmeco\b/i, 0);
/** the start of entry, however the plan words it ("Entry", "Atmospheric Entry", "Reentry") */
export const ENTRY = /^entry$|atmospheric entry|^re-?entry/i;
// the height a long flight's ship is said to fly at, from the mission's description ("approximately 275 km above Earth")
const saidHeight = l => { const m = /(?:altitude|fly at|orbit)[^.]{0,40}?(\d{3,4})\s*km|(\d{3,4})\s*km above/i.exec(l.missionDesc || ''); const h = m ? Number(m[1] || m[2]) : null; return h && h > 150 && h < 2000 ? h : null; };
const ecef = (lat, lon) => [Math.cos(lat * D) * Math.cos(lon * D), Math.cos(lat * D) * Math.sin(lon * D), Math.sin(lat * D)];
const nrm = v => { const h = Math.hypot(...v); return v.map(x => x / h); };
const spin = (p, t) => { const a = W_E * t, c = Math.cos(a), s = Math.sin(a); return [p[0] * c + p[1] * s, -p[0] * s + p[1] * c, p[2]]; };
const ease = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
const slerp = (a, b, u) => { const d = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])), w = Math.acos(d); if (w < 1e-6) return a.slice(); const s = Math.sin(w), ka = Math.sin((1 - u) * w) / s, kb = Math.sin(u * w) / s; return [0, 1, 2].map(i => a[i] * ka + b[i] * kb); };

/** the target orbit's tilt and which way to leave the pad: what the mission says, else what its fleet, orbit and site
 *  usually fly. An estimate: `why` says what it rests on. Names are matched on the mission and program only, never on
 *  the description (it names rivals and other craft); the description is read for a stated inclination. */
export function orbitGuess(l) {
  const lat = Math.abs(l.lat || 0), o = (l.orbit || '').toUpperCase(), site = l.site || '', rocket = l.rocket || '';
  const txt = [l.mission, l.program && l.program.join ? l.program.join(' ') : ''].join(' '), at = re => re.test(site), is = re => re.test(txt);
  const VAN = at(/vandenberg/i), BASE = at(/starbase|boca chica/i), BAI = at(/baikonur/i), PLE = at(/plesetsk/i);
  const poleN = at(/guiana|kourou|plesetsk|vostochny|baikonur|and[oø]ya|esrange|kiruna|saxavord|shetland/i);   // polar flights leave these northward
  const g = (inc, south, why) => ({ inc: inc > 90 ? inc : Math.max(inc, lat), south, why });   // no orbit is tilted less than its pad's latitude
  const ship = /starship/i.test(rocket);

  const est = (() => {
    if (at(/palmachim/i)) return g(142, false, 'west over the Mediterranean');
    const m = /inclin(?:ation|ed)[^.\d]{0,20}(\d{1,3}(?:\.\d+)?)\s*(?:°|deg)|(\d{1,3}(?:\.\d+)?)[\s-]*(?:°|deg\w*)[\s-]*inclination/i.exec(l.missionDesc || ''), said = m ? Number(m[1] || m[2]) : null;
    if (said != null && said >= lat && said <= 145) return g(said, said > 80 ? !poleN : VAN || ship && BASE, 'as stated for the mission');

    if (ship && BASE && /^SUB/.test(o)) return g(26.4, false, 'Starship test corridor, east over the Gulf');
    const F = flown(l); if (F) return g(F.inc, F.south, 'matched to its webcast');
    if (ship) return g(30.5, true, BASE ? 'as on earlier orbital Starship flights' : 'assumed as from Starbase');

    if (/SSO|SUN.?SYNC/.test(o)) return g(97.5, !poleN, 'sun-synchronous');
    if (/^PO|POLAR/.test(o)) return g(90, !poleN, 'polar');

    if (is(/starlink/i)) {
      const n = Number((/group (\d+)/i.exec(txt) || [])[1] || 0);
      if ([3, 17].includes(n)) return g(97.6, true, 'Starlink polar shell');
      if ([2, 15].includes(n)) return g(70, VAN, 'Starlink 70° shell');
      if ([1, 4, 7, 8, 9, 10, 11].includes(n) || !n && VAN) return g(53, VAN, 'Starlink 53° shell');
      return g(43, true, 'Starlink 43° shell');
    }
    if (is(/\bISS\b|international space station|crew dragon|crew-\d|crs-\d|cygnus|soyuz ms|progress ms|axiom|\bax-\d|starliner|htv-|dream chaser|polaris dawn|inspiration4/i)) return g(51.64, false, 'as for the ISS');
    if (is(/shenzhou|tianzhou|tiangong|tianhe|wentian|mengtian/i)) return g(41.5, !at(/jiuquan/i), 'to Tiangong');
    if (is(/kuiper|amazon leo/i)) return g(51.9, false, 'Amazon Leo shell');
    if (is(/satnet|guowang/i)) return /8A/.test(rocket) ? g(50, true, 'SatNet 50° shell') : g(86.5, !poleN, 'SatNet polar shell');
    if (is(/bandwagon/i)) return g(45.4, true, 'mid-inclination rideshare');
    if (is(/oneweb/i)) return g(87.9, !poleN, 'OneWeb shell');
    if (is(/iridium/i)) return g(86.4, !poleN, 'Iridium shell');
    if (is(/galileo/i)) return g(56, false, 'Galileo');
    if (is(/glonass/i)) return g(64.8, false, 'GLONASS');
    if (is(/\bgps\b/i)) return g(55, false, 'GPS');
    if (is(/beidou/i) && /MEO|GSO/.test(o)) return g(55, false, 'BeiDou');
    if (is(/qzss|michibiki/i) && !/^GEO/.test(o)) return g(43, false, 'QZSS');
    if (is(/navic|irnss|\bnvs-/i)) return g(29, false, 'NavIC');
    if (is(/molniya|tundra|arktika|meridian/i) || /^ELLIP/.test(o)) return g(63.4, VAN, 'Molniya-type');

    if (VAN) return g(70, true, 'south, as every Vandenberg flight');
    if (BAI) return g(51.6, false, 'Baikonur corridor');
    if (PLE) return g(70, false, 'Plesetsk corridor');
    if (at(/sriharikota|satish/i) && /GTO|GSTO|GEO|GSO/.test(o)) return g(21, true, 'Sriharikota corridor');
    return g(lat, false, 'due east');
  })();
  const incM = l.incMeasured;
  if (typeof incM === 'number' && Number.isFinite(incM) && (incM >= lat || incM > 90) && incM <= 180) {
    return { inc: incM, south: est.south, why: 'measured orbit', measured: true };
  }
  return est;
}

// seconds before the catch by which a returning ship has been brought onto the line that leads to its last turn
const STEER = 445;
/** where the tower's arms reach, in degrees from north. Pad 2 of Starbase is measured (profile.js); the others are taken as east */
const armsOf = l => l.lat > 25.99 && l.lat < 26 && l.lon < -97.1565 && l.lon > -97.17 ? TOWER : 90;
/** an orbital Starship's angle round its orbit, height and speed over the ground, by the pattern in profile.js.
 *  tS: cutoff, tIns: orbit insertion (or null), tC: the catch at the tower (or null), h: the orbit's mean height, sink: how far it starts above
 *  that mean and ends below it (thin air drags a low orbit down, so it goes round slower at first and faster later) */
function measured({ tS, tIns, tC, inc, h, sink = 0, heights }) {
  const RQ = 6378.1, MU = 398600.4, ci = Math.cos(inc * D), J = r => 1.5 * 1.08263e-3 * Math.pow(RQ / r, 2) * Math.sqrt(MU / r / r / r);
  const a = RQ + h, n = Math.sqrt(MU / a / a / a), k = J(a), s2 = 1 - ci * ci, nU = n + k * (1 - 1.5 * s2) + k * (2 - 2.5 * s2), node = -k * ci;   // the Earth's bulge: a little faster round, and the orbit's plane drifts west
  const kC = tS / CUTOFF, t1 = Math.max(tS + 60, tIns ?? tS + 1068), hC = climbH(CUTOFF), t2 = tC != null ? tC + DEORBIT : Infinity;
  const hs = heights ? curve(heights) : null, hO = t => { const x = hs ? hs(Math.max(t, t1)) : h; return t >= t1 ? x : hC + (x - hC) * (u => 1 - Math.pow(1 - u, 2.2))((t - tS) / (t1 - tS)); };
  const vO = r => Math.sqrt(MU / r) - W_E * r * ci;   // over the turning ground, along the track
  // sums of the angle flown: the climb (over the ground), the coast up to the orbit, and the way home counted back from the catch
  const sum = (f, x0, x1, step) => { const N = Math.max(1, Math.ceil((x1 - x0) / step)), d = (x1 - x0) / N, S = [0]; let p = f(x0); for (let i = 1; i <= N; i++) { const q = f(x0 + i * d); S.push(S[i - 1] + (p + q) / 2 * d); p = q; } return x => { const u = Math.max(0, Math.min(N, (x - x0) / d)), i = Math.min(N - 1, Math.floor(u)); return S[i] + (S[i + 1] - S[i]) * (u - i); }; };
  const up = sum(x => climbFlat(x) / (R_E + climbH(x)), 0, CUTOFF, 1), r1 = RQ + hO(t1), L = r1 * (Math.sqrt(MU / r1) - INSERT), co = sum(t => L / Math.pow(RQ + hO(t), 2), tS, t1, 8);
  const thS = up(CUTOFF) * kC, th1 = thS + co(t1), home = tC != null ? sum(x => homeFlat(x) / (R_E + homeH(x)), DEORBIT, 0, 2) : null, all = home ? home(0) : 0, th2 = home ? th1 + nU * (t2 - t1) : 0;
  const h2 = home ? hO(t2) - homeH(DEORBIT) : 0;
  const M = t => {
    if (t <= tS) { const x = Math.max(0, t) / kC; return { th: up(x) * kC, h: climbH(x), v: climbV(x), sT: 0 }; }
    const w = W_E - node, T = (Math.min(t, tC ?? t) - tS) * w / W_E;   // the ground turning away under a plane that drifts west
    if (t <= t1) return { th: thS + co(t), h: hO(t), v: L / (RQ + hO(t)) - W_E * (RQ + hO(t)) * ci, sT: T };
    if (t <= t2) return { th: th1 + nU * (t - t1) - (home ? 1.5 * n / a * sink * (t - t1) * (1 - (t - t1) / (t2 - t1)) : 0), h: hO(t), v: vO(RQ + h), sT: T };
    const x = Math.min(0, t - tC);   // the air carries the ship round with the Earth, so the turning ground is added back along the track
    return { th: th2 + home(x) + W_E * ci * (x - DEORBIT), h: Math.max(0, homeH(x) + h2 * Math.max(0, 1 - (x - DEORBIT) / 900)), v: homeV(x), sT: T };
  };
  return M;
}

/** a flight that stays short of orbit, along the same kind of sums as `measured`: the climb (scaled to its own cutoff), an arc over its highest
 *  point, and from `X` seconds before its end the entry as Flight 16's webcast showed it. `rate` is how fast it goes round; path.js picks
 *  the one that ends where the ship came down. cut: the moment its engines gave out, after which it only falls */
function hop({ tS, cut, hc, tE, inc, top, rate }) {
  const X = 1018, k = tS / CUTOFF, ci = Math.cos(inc * D), t0 = cut ?? tS, sums = (f, x0, x1, step) => { const N = Math.max(1, Math.ceil((x1 - x0) / step)), d = (x1 - x0) / N, S = [0]; for (let i = 1; i <= N; i++) S.push(S[i - 1] + f(x0 + (i - .5) * d) * d); return x => { const u = Math.max(0, Math.min(N, (x - x0) / d)), i = Math.min(N - 1, Math.floor(u)); return S[i] + (S[i + 1] - S[i]) * (u - i); }; };
  const up = sums(x => climbFlat(x) / (R_E + climbH(x)), 0, CUTOFF, 1), hs = hc ? hc / climbH(t0 / k) : 1, h0 = climbH(t0 / k) * hs, f0 = climbFlat(t0 / k), th0 = up(t0 / k) * k;
  if (cut != null) {   // no engines: what it lacks to orbital speed pulls it down
    const c0 = (climbH(t0 / k) - climbH((t0 - 2) / k)) / 2 * hs, g = .0098 * (6371 / (R_E + h0)) ** 2 - (f0 + W_E * R_E * ci * .9) ** 2 / (R_E + h0);
    return t => { if (t <= t0) return { th: up(t / k) * k, h: climbH(Math.max(0, t) / k) * hs, v: climbV(Math.max(0, t) / k), sT: 0 }; const x = t - t0, h = Math.max(0, h0 + c0 * x - g * x * x / 2); return { th: th0 + f0 / (R_E + h0) * x, h, v: Math.hypot(f0, c0 - g * x), sT: 0 }; };
  }
  const tX = tE - X, hX = homeH(-X), arc = curve([[t0, h0], [t0 + (tX - t0) * .2, h0 + (top - h0) * .62], [t0 + (tX - t0) * .5, top], [t0 + (tX - t0) * .8, hX + (top - hX) * .58], [tX, hX]]), home = sums(x => homeFlat(x) / (R_E + homeH(x)), -X, 0, 2), thX = th0 + rate * (tX - t0);
  return t => {
    if (t <= t0) { const x = Math.max(0, t) / k; return { th: up(x) * k, h: climbH(x), v: climbV(x), sT: 0 }; }
    if (t <= tX) { const r = R_E + arc(t); return { th: th0 + rate * (t - t0), h: arc(t), v: rate * r - W_E * r * ci, sT: t - t0 }; }
    const x = Math.min(0, t - tE); return { th: thX + home(x) + W_E * ci * (x + X), h: homeH(x), v: homeV(x), sT: Math.min(t, tE) - t0 };
  };
}

/** build the path: returns at(t) → { p: [x,y,z] in Earth radii (Earth-fixed, at time net+t), h km, v km/s, dr km }, plus booster and marks */
export function launchPath(l) {
  if (l == null || l.lat == null || l.lon == null) return null;
  const ev = (l.timeline || []).slice().sort((a, b) => a[0] - b[0]), starship = /starship/i.test(l.rocket || '');
  const g = { ...orbitGuess(l), ...(l.flown && l.flown.inc ? { inc: l.flown.inc, south: !!l.flown.south, why: 'as flown' } : {}) }, lat = l.lat, lon = l.lon, orbital = starship && !/^SUB/i.test(l.orbit || ''), F = orbital ? flown(l) : null, R = l.flown || null, RS = R && R.ship, RB = R && R.booster;   // R: what this flight really did (outcome.js)
  let sa = Math.cos(g.inc * D) / Math.cos(lat * D); sa = Math.max(-1, Math.min(1, sa));
  const az = g.south ? Math.PI - Math.asin(sa) : Math.asin(sa);
  const p0 = ecef(lat, lon), E = [-Math.sin(lon * D), Math.cos(lon * D), 0], N = [-Math.sin(lat * D) * Math.cos(lon * D), -Math.sin(lat * D) * Math.sin(lon * D), Math.cos(lat * D)];
  const d0 = [0, 1, 2].map(i => Math.sin(az) * E[i] + Math.cos(az) * N[i]);
  const tS = (RS && RS.cut) ?? find(ev, /seco|sec[o0]-1|engine cutoff/i, 60) ?? (starship ? 520 : 540), hI = starship ? (/^SUB/i.test(l.orbit || '') ? 180 : saidHeight(l) ?? 275) : 200, vI = 7.6;
  const tEnt = starship ? find(ev, /^entry|re-?entry|atmospheric entry/i, tS) : null;
  const tEnd = R ? ev[ev.length - 1][0] + tail(l) : Math.max(ev.length ? ev[ev.length - 1][0] : tS + 600, tS + 60);   // a splashdown or a loss is watched for ten more seconds
  // a ship that comes home to the tower: its entry ends over the pad, caught by the chopsticks
  const sea = RS && (RS.how === 'water' ? RS.t : RS.tl) || null;   // when it reached the sea, or would have
  const shipP = tEnt != null ? find(ev, /(star)?ship\s*catch|catch.*(star)?ship/i, tEnt) : null, shipC = RS ? (RS.how === 'catch' ? RS.t : null) : shipP != null && F && F.caught ? F.caught : shipP, tE = shipC ?? sea ?? tEnd;
  const tLbS = shipC != null ? (find(ev, /landing burn|flip/i, shipC - 120) ?? shipC - 18) : null, tF = shipC != null ? Math.max(tEnt + 30, shipC - 150) : null;
  const nO = Math.sqrt(398600.4 / Math.pow(R_E + hI, 3)); // rad/s once in orbit
  // a flight that raises its orbit (an insertion burn after cutoff) climbs to the height its mission names over half an
  // orbit, and comes back down to the usual entry start after its deorbit burn
  const hO = saidHeight(l), tIns = hO ? find(ev, /insertion burn|circulari[sz]|orbit rais/i, tS) : null, tDe = tIns != null ? find(ev, /deorbit/i, tIns) : null;
  const hOrb = t => { if (tIns == null || t <= tIns) return hI; const up = ease((t - tIns) / 2700), dn = tDe != null && tEnt != null ? ease((t - tDe) / Math.max(60, tEnt - tDe)) : 0; return hI + (hO - hI) * up * (1 - dn); };
  // ascent: height rises fast then flattens; speed grows toward orbital at cutoff; distance is its integral
  // the first minute climbs from rest (a rocket clears its tower in about 8 s and passes max-Q near 12-15 km), then the curve above takes over
  const asc = t => { const x = Math.max(0, Math.min(1, t / tS)), e = 1 - Math.exp(-Math.pow(x / .15, 2)); return { h: hI * (1 - Math.pow(1 - x, 1.6)) * e, v: vI * Math.pow(x, 1.5), s: vI * tS * Math.pow(x, 2.5) / 2.5 * e }; };
  const sI = asc(tS).s / R_E;
  const hEnt = u => hI * (1 - u * u * (3 - 2 * u)) * (1 - .6 * u);
  // home to the tower: from the end of the hot part of entry a steady belly-flop fall at about 80 m/s, then the flip and
  // landing burn from 1.2 km, slowing to a stop where the chopsticks take it
  const hHome = t => { const hF = hEnt(Math.min(1, (tF - tEnt) / Math.max(60, shipC - tEnt))), hL = 1.2;
    if (t < tLbS) return hF + (hL - hF) * (t - tF) / Math.max(1, tLbS - tF);
    const Tb = Math.max(4, shipC - tLbS), x = Math.min(1, (t - tLbS) / Tb), vb = Math.min(.08, 3 * hL / Tb); return Math.max(0, hL * (2 * x * x * x - 3 * x * x + 1) - vb * Tb * (x * x * x - 2 * x * x + x)); };
  // an orbital Starship follows the pattern measured on Flight 16 (profile.js); other flights keep the simple curves above
  const hopOf = rate => hop({ tS: RS.k ?? tS, cut: RS.cut ?? null, hc: RS.hc, tE, inc: g.inc, top: R.apogee ?? 195, rate });
  let M = R && R.stack ? (() => { const h = curve(R.stack.h), f = curve(R.stack.flat), S = [0]; for (let i = 0; i < tEnd; i++) S.push(S[i] + f(i + .5) / R_E); return t => { const x = Math.max(0, t), i = Math.min(S.length - 2, Math.floor(x)), c = (h(x + .5) - h(Math.max(0, x - .5))) / (x < .5 ? x + .5 : 1); return { th: S[i] + (S[i + 1] - S[i]) * Math.min(1, x - i), h: h(x), v: Math.hypot(f(x), c), sT: 0 }; }; })()
    : R && !orbital ? hopOf(.00115) : orbital ? measured({ tS, tIns: find(ev, /insertion burn|circulari[sz]|orbit rais/i, tS), tC: shipC ?? sea, inc: g.inc, h: F ? F.hMean : saidHeight(l) ?? 266, sink: F ? F.sink : 0, heights: F && F.heights }) : null;
  // the ground under the plotted path (Earth-fixed, unit), its arc angle, height and speed, before any steering home
  const raw = t => {
    let th, h, v, sT = 0;
    if (M) { ({ th, h, v, sT } = M(t)); if (RS && RS.h && t > RS.t - 250) h += (RS.h - M(RS.t).h) * ease((t - RS.t + 250) / 250); }
    else if (t <= tS) { const a = asc(Math.max(0, t)); th = a.s / R_E; h = a.h; v = a.v; }
    else { th = sI + nO * (t - tS); h = hOrb(t); v = vI; sT = t - tS;
      // entry: the air takes the speed away (it reaches the water slow), so the ground covered grows ever more slowly,
      // and the air carries it round with the turning Earth: once down it stays put, it does not drift at the Earth's spin
      if (tEnt != null && t > tEnt) { const Dn = Math.max(60, tE - tEnt), u = Math.min(1, (t - tEnt) / Dn), w = Dn * (1 - Math.pow(1 - u, 2.6)) / 2.6; h = hEnt(u); v = vI * Math.pow(1 - u, 1.6); th = sI + nO * (tEnt - tS) + nO * w; sT = tEnt - tS + w;
        if (shipC != null && t > tF) h = hHome(t); } }
    const c = Math.cos(th), s = Math.sin(th);
    // the climb is laid out over the turning ground (a rocket starts with the Earth's spin); the orbit turns away from it
    return { g: spin([0, 1, 2].map(i => p0[i] * c + d0[i] * s), Math.max(0, sT)), th, h, v };
  };
  // a ship caught at the tower: over the hours in orbit the ground track is eased round the Earth's axis (far too slowly to
  // see) so that its entry ends over the pad, arriving from the west as a real return does; what is left (a little in
  // latitude) is taken out over the entry
  let home = null;
  // the last four minutes of a measured return: the turn over the Gulf, laid out over the ground backwards from the arms (km east
  // and north of them). It takes over where the orbit's track arrives, in the direction it arrives
  const lay = (way0, arms) => { const n0 = -TURN * 4, X = new Float64Array(n0 + 1), Y = new Float64Array(n0 + 1), dirA = x => homeWay(x) + (way0 - homeWay(TURN)) * (1 - ease((x - TURN) / 60)) + (arms - TOWER) * ease((x + 70) / 25);
    for (let i = 1; i <= n0; i++) { const x = -(i - .5) / 4, d = homeFlat(x) / (1 + homeH(x) / R_E) / 4, a = dirA(x) * D; X[i] = X[i - 1] - Math.sin(a) * d; Y[i] = Y[i - 1] - Math.cos(a) * d; }
    return x => { const u = Math.max(0, Math.min(n0, -x * 4)), i = Math.min(n0 - 1, Math.floor(u)), f = u - i, e = X[i] + (X[i + 1] - X[i]) * f, n = Y[i] + (Y[i + 1] - Y[i]) * f, r = Math.hypot(e, n) / R_E, s = r > 1e-12 ? Math.sin(r) / r / R_E : 1 / R_E, c = Math.cos(r); return [0, 1, 2].map(k => p0[k] * c + (E[k] * e + N[k] * n) * s); }; };
  const arms = armsOf(l), tH = M && shipC != null ? shipC + TURN : tE;
  const fixTo = q => { const G = nrm(raw(tH).g), lonG = Math.atan2(G[1], G[0]), lonP = Math.atan2(q[1], q[0]);
    let b = lonP - lonG; b = Math.atan2(Math.sin(b), Math.cos(b)); const R1 = spin(G, -b / W_E), ax = [R1[1] * q[2] - R1[2] * q[1], R1[2] * q[0] - R1[0] * q[2], R1[0] * q[1] - R1[1] * q[0]];
    const sn = Math.hypot(...ax), ang = Math.atan2(sn, R1[0] * q[0] + R1[1] * q[1] + R1[2] * q[2]); return { b, ax: sn > 1e-12 ? ax.map(x => x / sn) : [0, 0, 1], ang }; };
  const homeFix = () => { if (home) return home; if (!M) return (home = fixTo(p0));
    let way = homeWay(TURN), H, go; for (let i = 0; i < 4; i++) { go = lay(way, arms); H = fixTo(nrm(go(TURN))); const on = t => steer(t, spin(raw(t).g, -H.b / W_E), H), a = nrm(on(tH - 1)), q = nrm(on(tH)), d = [0, 1, 2].map(k => q[k] - a[k]), lo = Math.atan2(q[1], q[0]), la = Math.asin(q[2]);
      way = Math.atan2(d[1] * Math.cos(lo) - d[0] * Math.sin(lo), d[2] * Math.cos(la) - Math.sin(la) * (d[0] * Math.cos(lo) + d[1] * Math.sin(lo))) / D; }
    return (home = { ...H, go }); };
  const rot = (v, k, a) => { const c = Math.cos(a), s = Math.sin(a), d = k[0] * v[0] + k[1] * v[1] + k[2] * v[2], x = [k[1] * v[2] - k[2] * v[1], k[2] * v[0] - k[0] * v[2], k[0] * v[1] - k[1] * v[0]]; return [0, 1, 2].map(i => v[i] * c + x[i] * s + k[i] * d * (1 - c)); };
  // from the deorbit burn until it is slow enough to steer, what is left in latitude is taken out
  const steer = (t, g, H) => { const t0 = shipC + DEORBIT, u = ease((t - t0) / (-STEER - DEORBIT)); return u > 0 ? rot(g, H.ax, H.ang * u) : g; };
  // a ship that came down at a known place: first the rate that brings it to the right longitude, then the little that is left is taken out on the way
  let fixS = null; const goal = RS && RS.at && sea ? ecef(...RS.at) : null;
  const seaFix = () => { if (fixS) return fixS; if (!orbital && RS.cut == null) { const miss = r => { M = hopOf(r); return fixTo(goal).b; }; let a = .00105, b = .00122, fa = miss(a), fb = miss(b); for (let i = 0; i < 12 && Math.abs(fb) > 1e-5 && fb !== fa; i++) { const c = Math.max(.0010, Math.min(.0013, b - fb * (b - a) / (fb - fa))); a = b; fa = fb; b = c; fb = miss(c); } } return (fixS = fixTo(goal)); };
  const at = t => {
    if (goal) seaFix(); const r = raw(t); let g = r.g;
    if (goal && t > tS) { const u = Math.min(1, (t - tS) / (tE - tS - 445)); g = rot(spin(g, -fixS.b * u / W_E), fixS.ax, fixS.ang * ease(u)); }
    if (shipC != null && t > tS) { const H = homeFix(), end = M ? shipC + DEORBIT : tEnt, f = Math.min(1, (t - tS) / Math.max(1, end - tS)); g = spin(g, -H.b * f / W_E);
      if (M) g = t > tH ? H.go(Math.min(0, t - shipC)) : steer(t, g, H);
      else if (t > tEnt) { const u = Math.min(1, (t - tEnt) / Math.max(60, tE - tEnt)); g = rot(g, H.ax, H.ang * (1 - Math.pow(1 - u, 2.6))); } }
    const k = 1 + r.h / R_E; return { p: g.map(x => x * k), h: r.h, v: r.v, dr: r.th * R_E };
  };
  // the booster: from separation back along a short arc to where it lands (a ship downrange, a pad, the tower)
  let booster = null;
  const b = (l.boosters || [])[0], tSep = sepTime(ev);
  if (R ? RB && tSep != null : b && b.landing && b.landing.attempt && tSep != null) {
    const L = RB ? {} : b.landing, bev = ev.filter(e => e[0] < tSep + 1800 && !/starship|\bship\b|stage 2|seco/i.test(e[1]));   // the booster's own events, not the ship's catch hours later
    const tLand = RB ? RB.tl ?? RB.t : find(bev, /catch|touchdown|splash/i, tSep + 30) ?? find(bev, /landing(?!\s*burn)/i, tSep + 30) ?? find(bev, /landing/i, tSep + 30) ?? tSep + 420;   // the moment it is down, not the burn before
    let gL = null; const tower = /^(RTLS|catch)$/i.test(L.kindAbbr || '') || /^LZ|^OL[MP]\b|landing zone|launch mount|tower|mechazilla|chopstick|\bpad\b/i.test((L.whereAbbr || '') + ' ' + (L.where || ''));
    if (RB ? RB.how !== 'catch' : starship && tower && L.success === false) { const k = (RB ? RB.km : 10) / R_E; gL = [0, 1, 2].map(i => p0[i] * Math.cos(k) + d0[i] * Math.sin(k)); }   // at sea, along the way it flew out; a catch that failed did not end on the tower
    else if (RB) gL = p0; else
    if (L.lat != null && L.lon != null) gL = ecef(L.lat, L.lon);
    else if (tower) gL = p0;
    else if (L.km) { const k = L.km / R_E; gL = [0, 1, 2].map(i => p0[i] * Math.cos(k) + d0[i] * Math.sin(k)); }
    if (gL) {
      const s0 = at(tSep), g0 = spin(nrm(spin(s0.p, -tSep)), 0); // where it separated, over the ground at that moment (Earth-fixed)
      const gs = nrm(s0.p), h0 = s0.h, vz0 = at(tSep + .5).h - at(tSep - .5).h;   // km, km/s
      // its height: a coast up to the top after the boostback, a fall the air slows to about 300 m/s near the ground,
      // then the landing burn slows it at a steady rate to a stop at the touchdown (or the catch)
      const hard = RB && RB.how === 'hard', tLb = hard ? tLand - .5 : Math.min(tLand - 6, find(ev, /landing burn/i, tSep + 30) ?? tLand - (starship ? 12 : 26)), Tb = tLand - tLb;
      const tEb = starship ? null : find(ev, /entry burn/i, tSep + 30), hMax = hard ? RB.v * .00025 : starship ? 2.2 : 3.6, vT = hard ? RB.v : 230;   // km: where the landing burn lights
      // the fall from the top (seconds after it, at absolute time tA + T): drag-limited, with the entry burn if there is one
      const sim = (top, tA, upto) => { const g = 9.81, c = g / (vT * vT), out = []; let h = top * 1000, v = 0, T = 0;
        while (T < 2000) { if (upto == null ? h <= hMax * 1000 : T >= upto) break; out.push(h / 1000); for (let k = 0; k < 2; k++) { const t = tA + T, eb = tEb != null && t >= tEb && t < tEb + 22 ? 28 : 0, a = g - c * Math.exp(-h / 8500) * v * v - eb; v = Math.max(0, v + a * .25); h -= v * .25; T += .25; } }
        return { T, v, h, out }; };
      let top = Math.max(h0 + 25, 100), tA = tSep + 60, F = null;
      for (let it = 0; it < 6; it++) { F = sim(top, tA); tA = tLb - F.T; if (tA < tSep + 25) { top = h0 + (top - h0) * .8; tA = tSep + 25; } }
      tA = Math.max(tSep + 10, tA); F = sim(top, tA, tLb - tA); const FT = F.out; FT.push(F.h / 1000);
      const hb = F.h / 1000, vb = Math.min(F.v / 1000, 3 * hb / Tb);   // the state at the landing burn (km, km/s)
      const hAt = t => {
        if (t <= tSep) return h0;
        if (t < tA) { const d = tA - tSep, x = (t - tSep) / d, h1 = x * x * x - 2 * x * x + x, h2 = -2 * x * x * x + 3 * x * x; return h0 * (1 - h2) + top * h2 + vz0 * d * h1; }   // Hermite: leaves at its climb rate, stops at the top
        if (t < tLb) { const k = (t - tA) / .5, i = Math.max(0, Math.min(FT.length - 2, Math.floor(k))), f = Math.min(1, k - i); return FT[i] * (1 - f) + FT[i + 1] * f; }
        const x = Math.min(1, (t - tLb) / Tb); return Math.max(0, hb * (2 * x * x * x - 3 * x * x + 1) - vb * Tb * (x * x * x - 2 * x * x + x));   // Hermite: lands at rest
      };
      // after separation it keeps coasting downrange for a while (its speed is still the stack's), then the boostback turns it home
      const fwd = tau => nrm(at(tSep + 38 * (1 - Math.exp(-Math.max(0, tau) / 24))).p);
      // a booster that comes home to its tower does not drop on it from above: it falls towards the sea in front of it, and the
      // landing burn brings it in over the last few hundred metres. The share of the way back it still holds, by the seconds left
      const back = Math.acos(Math.max(-1, Math.min(1, gs[0] * gL[0] + gs[1] * gL[1] + gs[2] * gL[2]))) * R_E, short = left => starship && (gL === p0 || RB && RB.km < 20) ? Math.min(.05, 1.4 / Math.max(20, back)) * (1 - Math.exp(-Math.pow(Math.max(0, left) / 25, 1.5))) : 0;
      booster = { tSep, tLand, tLb, top, at: t => { const u = Math.max(0, Math.min(1, (t - tSep) / (tLand - tSep))), w = u < .08 ? 0 : u > .85 ? 1 : (x => x * x * (3 - 2 * x))((u - .08) / .77), aim = slerp(gL, fwd(t - tSep), short(tLand - t)), gp = slerp(fwd(t - tSep), aim, w), h = hAt(t); return { p: gp.map(x => x * (1 + Math.max(0, h) / R_E)), h: Math.max(0, h) }; }, ground: gL, label: L.whereAbbr || L.where || '', gone: RB && RB.how !== 'catch' ? RB.t : !RB && starship && tower && L.success === false ? tLand : null, how: RB ? RB.how : null };
      void g0; void gs;
    }
  }
  // the booster's own events: after staging, until it is down (the ship's "Landing Flip" hours later is not one)
  const marks = ev.filter(e => e[0] > 0 && e[0] <= tEnd).map(e => ({ t: e[0], name: e[1], booster: booster && e[0] > booster.tSep && e[0] <= booster.tLand + 60 && /boostback|entry burn|landing|catch|booster|stage 1/i.test(e[1]) && !/ship|seco|deploy/i.test(e[1]) }));
  return { at, booster, marks, tS, tEnd, tEnt: M && shipC != null ? shipC + DEORBIT : tEnt, pad: p0, inc: g.inc, why: g.why, measured: !!g.measured, hI, hO, starship, shipCatch: shipC, arms, sea, shipDown: shipC ?? sea, shipGone: RS && RS.how === 'lost' ? RS.t : null, turn: R && R.turn || null, flown: R };
}
