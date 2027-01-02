// What the replay panel shows for each stage at one moment: speed, height, climb rate, attitude, engines lit and
// propellant left. Read from the same flight model the close view draws (close/flight.js), so the numbers and the
// picture agree. Launch Library publishes no telemetry: all of it is an estimate from the flight plan, and the
// panel says so.
import { flightAt, shipBurns, sub, dot, nrm, mul, yup, RE_KM, CATCH } from '../close/flight.js';
import { ENGINES } from '../close/engines.js';

const DT = .5;

/** the two stages of a launch, and their engine layouts */
export function stagesOf(P, l) {
  const b = (l && l.boosters || [])[0];
  return P && P.starship
    ? { booster: { name: 'Super Heavy', serial: b && b.serial || '', eng: ENGINES.superHeavy }, ship: { name: 'Starship', serial: '', eng: ENGINES.starship } }
    : { booster: { name: 'First stage', serial: b && b.serial || '', eng: ENGINES.falcon9 }, ship: { name: 'Second stage', serial: '', eng: ENGINES.falcon9Upper } };
}

/** which engines burn, ring by ring, as lists of on/off (spread evenly when a ring is only partly lit) */
function litRings(eng, thr, starship, upper, each) {
  const on = x => (x || 0) > .4, spread = (n, k) => { const a = Array(n).fill(false); for (let i = 0; i < k; i++) a[Math.round(i * n / k) % n] = true; return a; };
  if (starship) return eng.rings.map((r, i) => i === 0 && each ? each.map(on) : Array(r.n).fill(on(thr[i])));
  if (upper) return [[on(thr[0]) || on(thr[1])]];
  // a Falcon first stage: centre alone, centre and two (three), or all nine
  return [[on(thr[0])], spread(8, (on(thr[1]) ? 2 : 0) + (on(thr[2]) ? 6 : 0))];
}
const count = R => R.reduce((n, r) => n + r.filter(Boolean).length, 0);

// propellant: the engine-seconds burned so far against the flight's total, worked out once per launch. Fine steps
// where engines can burn (the climb and the trip home, each ship burn, the landing), coarse ones through a long coast,
// so a flight of many hours costs no more to work out than a short one
const PROP = new WeakMap();
function propTable(L) {
  let T = PROP.get(L.P); if (T) return T;
  const P = L.P, st = !!P.starship, S = stagesOf(P), rows = [], ev = (L.l && L.l.timeline) || [];
  const fine = [[-4, Math.max(P.tS || 0, P.booster ? P.booster.tLand : 0) + 120], ...shipBurns(ev, P.tS || 0).map(b => [b[0] - 4, b[1] + 4]), [Math.max(0, P.tEnd - 900), P.tEnd + 2]];
  const stepAt = t => (fine.some(w => t >= w[0] && t < w[1]) ? 2 : Math.min(60, Math.max(2, (fine.filter(w => w[0] > t).map(w => w[0]).sort((a, b) => a - b)[0] ?? P.tEnd + 2) - t)));
  let ea = 0, ep = 0, es = 0;
  for (let t = -4; t <= P.tEnd + 2;) {
    const F = flightAt(L, t); if (!F) break;
    const step = stepAt(t);
    rows.push([t, ea, ep, es]);
    const bl = F.boost ? count(litRings(S.booster.eng, F.boost.thr || [], st, false)) : 0;
    if (F.stacked) ea += bl * step; else ep += bl * step;
    es += count(litRings(S.ship.eng, F.ship.thr || [], st, true, F.ship.each)) * step;
    t += step;
  }
  T = { rows, ea, ep, es }; PROP.set(L.P, T); return T;
}
function propAt(L, t) {
  const T = propTable(L), R = T.rows; let lo = 0, hi = R.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (R[m][0] <= t) lo = m; else hi = m - 1; }
  const r = R[lo] || [0, 0, 0, 0];
  // the booster spends most of its load on the climb and keeps about a tenth for the trip home
  const booster = 1 - .885 * (T.ea ? r[1] / T.ea : 0) - .11 * (T.ep ? r[2] / T.ep : 0), ship = 1 - .92 * (T.es ? r[3] / T.es : 0);
  return { booster: Math.max(0, booster), ship: Math.max(0, ship) };
}

// downrange: the way the ship heads from the pad, used to sign the attitude
const DR = new WeakMap();
function downrange(P) { let d = DR.get(P); if (!d) { d = sub(yup(P.at(Math.min(P.tS || 300, 300)).p), yup(P.pad)); DR.set(P, d); } return d; }

function stageAt(L, S, S2, dt, D, stackPath) {
  const up = nrm(S.p), alt = (Math.hypot(...S.p) - 1) * RE_KM, alt2 = (Math.hypot(...S2.p) - 1) * RE_KM;
  const v = mul(sub(S2.p, S.p), 1 / dt), vk = Math.hypot(...v) * RE_KM;   // km/s
  const Dh = nrm(sub(D, mul(up, dot(D, up)))), Y = S.Y || up;
  const att = Math.atan2(dot(Y, Dh), dot(Y, up)) * 180 / Math.PI;
  const r = { alt, speed: vk * 3600, climb: (alt2 - alt) * 1000 / dt, att };
  if (stackPath) r.alt = stackPath.h;   // stacked: height above the pad, not the mount
  return r;
}

/** the moment t (seconds from liftoff) of launch L ({ P, l }): per stage readings and which stage is the busy one */
export function telemetry(L, t) {
  if (!L || !L.P) return null;
  const P = L.P, end = P.tEnd, t1 = Math.min(end, t + DT), dt = t1 > t ? t1 - t : DT, t0 = t1 > t ? t : t - DT;
  const F = flightAt(L, t0), F2 = flightAt(L, t0 + dt); if (!F || !F2) return null;
  const st = !!P.starship, S = stagesOf(P, L.l), D = downrange(P), prop = propAt(L, t), a = P.at(Math.max(0, t));
  const stack = F.stacked ? { h: t <= 0 ? 0 : a.h, v: t <= 0 ? 0 : a.v } : null;
  const ship = { ...S.ship, ...stageAt(L, F.ship, F2.ship, dt, D, stack), lit: litRings(S.ship.eng, F.ship.thr || [], st, true, F.ship.each), prop: prop.ship };
  let booster = null;
  if (F.boost && F2.boost) {
    const landed = P.booster && t >= P.booster.tLand;
    booster = { ...S.booster, ...stageAt(L, F.boost, F2.boost, dt, D, stack), lit: litRings(S.booster.eng, F.boost.thr || [], st, false), prop: prop.booster, fade: F.boost.fade ?? 1 };
    if (landed) { booster.speed = 0; booster.climb = 0; booster.landed = true; }
    const B = P.booster; if (B && B.gone != null && t >= B.gone) { booster.ended = B.how === 'water' ? 'In the water' : B.how === 'hard' ? 'Hit the water' : 'Lost'; booster.landed = false; booster.speed = 0; booster.climb = 0; }
  }
  if (P.shipGone != null && t >= P.shipGone) { ship.ended = 'Lost'; ship.speed = 0; ship.climb = 0; if (F.stacked && booster) { booster.ended = 'Lost'; booster.speed = 0; booster.climb = 0; } } else if (P.sea != null && P.shipCatch == null && t >= P.sea) { ship.ended = 'In the water'; ship.speed = 0; ship.climb = 0; } else if (P.shipCatch != null && t >= P.shipCatch) ship.ended = 'Caught';
  for (const s of [ship, booster]) if (s && s.ended && s.ended !== 'Caught') s.lit = s.lit.map(r => (Array.isArray(r) ? r.map(() => false) : 0));
  ship.n = count(ship.lit); if (booster) booster.n = count(booster.lit);
  // the busy stage: the booster while stacked, while it burns, and through the catch; the ship otherwise
  const catchOn = F.catchAt != null && t > F.catchAt - 40 && t < F.catchAt + 20;
  const active = ship.ended === 'Lost' && F.stacked ? 'booster' : !booster || booster.fade < .5 ? 'ship' : F.stacked || booster.n > 0 || catchOn || (F.tSep != null && t < F.tSep + 12) ? 'booster' : 'ship';
  let cat = null;
  if (F.catchAt != null && F.boost && F.pad && t > F.catchAt - 45 && t < F.catchAt + 40) {
    const rel = sub(F.boost.p, F.pad.p), M = 1 / 6371000, hM = dot(rel, F.pad.Y) / M, off = [dot(rel, F.pad.X) / M, dot(rel, F.pad.Z) / M];
    cat = { over: Math.max(0, hM - CATCH), off, dH: Math.hypot(...off), open: F.arms.open, caught: t >= F.catchAt, burn: t > F.catchAt - 25, t: F.catchAt };
  }
  return { t, stacked: F.stacked, ship, booster, active, cat, starship: st, tSep: F.tSep };
}
