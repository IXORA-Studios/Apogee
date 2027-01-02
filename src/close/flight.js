// The flight, worked out from the planned path at one moment: where the ship and Super Heavy are, which way they
// point, which engines burn, the tower's arms and the Pez dispenser. Pure: no drawing. The close view draws from it,
// and the replay panel reads its telemetry from it, so the two always agree.
// Positions are in this view's y-up world (Earth radius 1); M is one metre in those units.

import { sepTime } from '../launch/path.js';
import { SHIP, BOOSTER } from '../launch/starship.js';
import { landEngines, homeNose, homeLift, TURN, TOWER } from '../launch/profile.js';

export const RE_KM = 6371, M = 1 / 6371000, D2R = Math.PI / 180;
// where the ship's base sits on the booster (on top of its hot stage), and how high a caught vehicle's base hangs with its
// pins on the tower's arms: the arms' top rail (116.18 m, from public/models/starbase.json) less the pins' own height
// (vehicle.js), so the replay and the 3D view agree before the tower has loaded
export const ARM_TOP = 116.18, STACK_DEF = BOOSTER.h, CATCH_DEF = ARM_TOP - BOOSTER.pin, SCATCH_DEF = ARM_TOP - SHIP.pin;
export let STACK = STACK_DEF, CATCH = CATCH_DEF, SCATCH = SCATCH_DEF;
export function setStack(boosterTop) {
  if (!Number.isFinite(boosterTop) || boosterTop < 30 || boosterTop > 150) return;
  STACK = boosterTop;
}
/** from the tower's model, when it loads: the arms' top rail; and the height of the pins on the booster (under its two side
 *  grid fins) and on the ship (on its nose). A caught vehicle hangs with those resting on the rails. */
export function setCatch(armTop, finY, pinY) {
  if (!Number.isFinite(armTop)) return;
  if (Number.isFinite(finY)) { const c = armTop - finY; if (c >= 30 && c <= 200) CATCH = c; }
  if (Number.isFinite(pinY)) { const s = armTop - pinY; if (s >= 30 && s <= 200) SCATCH = s; }
}
const NOSE_UP = 60 * D2R;   // read off the attitude shown on the webcast of Flight 16, to about 10 degrees
export const MT = 27.6; // metres: the stack stands on the mount
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const v3 = (lon, lat, r = 1) => { const c = Math.cos(lat * D2R); return [c * Math.cos(lon * D2R) * r, Math.sin(lat * D2R) * r, -c * Math.sin(lon * D2R) * r]; };
export const toLL = p => { const r = Math.hypot(p[0], p[1], p[2]); return [Math.atan2(-p[2], p[0]) / D2R, Math.asin(p[1] / r) / D2R, r]; };
export const yup = p => [p[0], p[2], -p[1]]; // Apogee's Earth-fixed z-up → this view's y-up
export const frame = (lon, lat) => { const l = lon * D2R, f = lat * D2R; return { U: v3(lon, lat), E: [-Math.sin(l), 0, -Math.cos(l)], N: [-Math.sin(f) * Math.cos(l), Math.cos(f), Math.sin(f) * Math.sin(l)] }; };
export const ease = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

/** `Z` turned about the axis `Y` toward `want`, by the share `k` of the way (the short way round) */
export function roll(Y, Z, want, k) {
  if (k <= 0) return Z; const W = sub(want, mul(Y, dot(want, Y))); if (Math.hypot(...W) < 1e-6) return Z; const w = nrm(W), a = Math.atan2(dot(cross(Z, w), Y), dot(Z, w)) * Math.min(1, k);
  return nrm(add(mul(Z, Math.cos(a)), mul(cross(Y, Z), Math.sin(a))));
}

/** the ship's planned burns after cutoff, as [start, end] in seconds: "… Burn Start" to its "… Burn End" (or 6 s) */
export function shipBurns(ev, after) {
  const out = [];
  ev.forEach((e, i) => {
    if (e[0] <= after || !/relight|deorbit|insertion burn|orbit rais|raptor.*burn|\bseb-?\d/i.test(e[1]) || /end|shut|cut.?off/i.test(e[1])) return;
    const end = ev.slice(i + 1).find(x => x[0] - e[0] < 600 && /burn.*(end|shut|cut.?off)|(end|shut|cut.?off).*burn/i.test(x[1]));
    out.push([e[0], end ? Math.max(end[0], e[0] + 2) : e[0] + 6]);
  });
  return out;
}

const ramp = (x, a, d = .6) => Math.max(0, Math.min(1, (x - a) / d));
const plans = new WeakMap();
/** the moments a launch's timeline and path fix, found once: the drawing asks for them many times a second */
export function planOf(L) {
  const P = L.P, ev = (L.l && L.l.timeline) || NONE, k = plans.get(P); if (k && k.ev === ev) return k;
  const find = (re, after = -1e9) => { const e = ev.find(x => x[0] > after && re.test(x[1])); return e ? e[0] : null; };
  const tSep = P.booster ? P.booster.tSep : sepTime(ev), tSeco = find(/seco|ses.?cut|engine cutoff/i, tSep || 0) ?? (P.tS || 480);
  const bb = find(/boostback/i, tSep || 0), tl = P.booster ? P.booster.tLand : null, lit = find(/landing burn/i, tSep || 0), lb = tl == null ? null : lit != null && lit < tl - 5 && lit > tl - 60 ? lit : P.booster.how === 'hard' ? null : tl - 25, bbe = find(/boostback.*(shutdown|end)/i, bb || 0), bEnd = P.booster && P.booster.gone != null ? Math.min(P.booster.gone, tl) : tl, tMeco = find(/\bmeco\b/i, 0);
  const lbS = P.starship ? find(/landing burn|flip/i, Math.max(tSeco + 1, (P.tEnd || 0) - 900)) : null, burns = shipBurns(ev, tSeco);
  const o = { ev, find, tSep, tSeco, bb, lb, tMeco, lbS, burns, bbe, bEnd }; plans.set(P, o); return o;
}
const NONE = [];
/** how hard the engines push at one moment: ship [3 sea-level, 3 vacuum], with its centre three one by one in `each` when they land;
 *  booster [centre 3, middle 10, outer 20], or null when it has none any more */
export function thrustAt(L, tt) {
  const P = L.P, q = planOf(L), { tSep, tSeco, bb, lb, tMeco, lbS, burns, bbe, bEnd } = q, down = P.shipGone != null ? null : P.shipDown, t = Math.max(-1, Math.min(P.tEnd, tt)), tr = Math.max(-60, Math.min(P.tEnd, tt));
  if (tSep == null || t < tSep) {
    const on = t < (tSep ?? 1e9) ? 1 : 0, all = tMeco != null && tSep != null && tMeco < tSep && t >= tMeco ? 0 : on;
    return { ship: [0, 0], each: null, boost: [ramp(tr, -3.1) * on, ramp(tr, -2.7) * all, ramp(tr, -2.3) * all] };
  }
  const eachS = x => down != null && x > down - 20 && x < down + (P.shipCatch != null ? 1 : 0) ? landEngines(x - down) : null;
  const burnS = x => { const e = eachS(x); if (e) return [Math.max(...e), 0]; if (P.shipDown != null && x > P.shipDown - 900 || P.shipGone != null && x >= P.tS && P.shipDown == null) return [0, 0]; const w = burns.find(b => x >= b[0] && x < b[1]); return w ? [ramp(x, w[0], .4), 0] : lbS != null && x >= lbS && x < lbS + 18 ? [ramp(x, lbS, .4), 0] : [0, 0]; };
  const ship = t < tSeco ? [ramp(t, tSep - .4, .5), ramp(t, tSep - .2, .6)] : burnS(t), each = t < tSeco ? null : eachS(t);
  if (!P.booster) return { ship, each, boost: t < tSep + 40 ? [0, 0, 0] : null };
  // hot staging on the 3 centre engines; boostback on 13; the landing burn starts on 13 and finishes on 3
  const bt = Math.min(t, P.booster.tLand), u = (bt - tSep) / Math.max(1, P.booster.tLand - tSep); let boost = [0, 0, 0];
  if (bt < tSep + 4) boost = [1, 0, 0];
  else if (bb != null && bt >= bb && bt < Math.min(bbe != null && bbe < bb + 120 ? bbe : bb + 45, bEnd)) boost = [ramp(bt, bb), ramp(bt, bb + .4), 0];
  else if (lb != null && bt >= lb && u < 1 && t < bEnd) boost = [1, bt < lb + 5 ? 1 : 0, 0];
  return { ship, each, boost };
}

/** between two attitudes (each its nose Y and lee side Z), k from 0 to 1, along the shortest turn */
function between(A, B, k) {
  const q = ({ Y, Z }) => { const X = cross(Y, Z), t = X[0] + Y[1] + Z[2]; let r;
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; r = [(Y[2] - Z[1]) / s, (Z[0] - X[2]) / s, (X[1] - Y[0]) / s, s / 4]; }
    else if (X[0] > Y[1] && X[0] > Z[2]) { const s = Math.sqrt(1 + X[0] - Y[1] - Z[2]) * 2; r = [s / 4, (Y[0] + X[1]) / s, (Z[0] + X[2]) / s, (Y[2] - Z[1]) / s]; }
    else if (Y[1] > Z[2]) { const s = Math.sqrt(1 + Y[1] - X[0] - Z[2]) * 2; r = [(Y[0] + X[1]) / s, s / 4, (Z[1] + Y[2]) / s, (Z[0] - X[2]) / s]; }
    else { const s = Math.sqrt(1 + Z[2] - X[0] - Y[1]) * 2; r = [(Z[0] + X[2]) / s, (Z[1] + Y[2]) / s, s / 4, (X[1] - Y[0]) / s]; }
    return r; };
  const a = q(A); let b = q(B), c = a.reduce((x, y, i) => x + y * b[i], 0); if (c < 0) { b = b.map(x => -x); c = -c; }
  const w = Math.acos(Math.min(1, c)), sw = Math.sin(w), ka = w < 1e-4 ? 1 - k : Math.sin((1 - k) * w) / sw, kb = w < 1e-4 ? k : Math.sin(k * w) / sw, r = a.map((x, i) => x * ka + b[i] * kb), l = Math.hypot(...r), [x, y, z, o] = r.map(v => v / l);
  const Y = nrm([2 * (x * y - z * o), 1 - 2 * (x * x + z * z), 2 * (y * z + x * o)]), Z = nrm([2 * (x * z + y * o), 2 * (y * z - x * o), 1 - 2 * (x * x + y * y)]);
  return { X: cross(Y, Z), Y, Z };
}
/** how far a returning ship's base is drawn above its plotted path (metres): the path's height counts from the tower's arms, the ship hangs under them */
export const hang = (P, t) => (P.shipCatch == null || !P.starship ? 0 : SCATCH * ease((t - P.shipCatch - TURN) / 180));
/** the ship on its way home, `x` seconds before the catch (x < 0). S: where it is, with its nose along the way it moves */
function comeHome(S, x, pad, arms, sea) {   // sea: the way it heads when it comes down on the water, in degrees from north; null for the tower
  const V = S.Y, up = nrm(S.p), lee = Y => nrm(sub(mul(Y, dot(V, Y)), V));   // the lee side is the one the air leaves: the belly always meets it
  const U = nrm(sub(up, mul(V, dot(up, V)))), a = NOSE_UP * ease((x + 1900) / 120), Y0 = nrm(add(mul(V, Math.cos(a)), mul(U, Math.sin(a))));
  if (x <= TURN) return { X: cross(Y0, lee(Y0)), Y: Y0, Z: lee(Y0) };
  // the last four minutes: where its nose points and how high, as the webcast showed them
  const F = frame(...toLL(S.p)), t = Math.min(0, x);
  const b = (sea ?? homeNose(t) + (arms - TOWER) * ease((x + 70) / 25)) * D2R, h = homeLift(t) * D2R, H = add(mul(F.E, Math.sin(b)), mul(F.N, Math.cos(b)));
  const Yk = nrm(add(mul(H, Math.cos(h)), mul(up, Math.sin(h)))), Y = nrm(add(mul(Y0, 1 - ease((x - TURN) / 35)), mul(Yk, ease((x - TURN) / 35))));
  // falling straight down the air comes from below; through the flip the belly swings out, away from the tower
  const Zf = nrm(add(mul(H, -Math.sin(h)), mul(up, Math.cos(h)))), k = ease((x + 75) / 30); let Z = k < 1 ? add(mul(lee(Y), 1 - k), mul(Zf, k)) : Zf; Z = nrm(sub(Z, mul(Y, dot(Z, Y))));
  if (sea != null) return { ...(x > 2 ? topple({ X: cross(Y, Z), Y, Z }, x - 2) : { X: cross(Y, Z), Y, Z }) };
  return { p: add(S.p, mul(up, SCATCH * ease((x - TURN) / 180) * M)), X: cross(Y, Z), Y, Z };
}
/** turned by `a` degrees about its own side axis */
const tip = (S, a) => { const c = Math.cos(a * D2R), s = Math.sin(a * D2R), Y = add(mul(S.Y, c), mul(S.Z, s)), Z = add(mul(S.Z, c), mul(S.Y, -s)); return { ...S, Y, Z }; };
/** set down on the water it stands for a moment, then falls over: slowly at first, `s` seconds after it began */
const topple = (S, s) => tip(S, 88 * Math.min(1, Math.pow(Math.max(0, s) / 6.5, 2.2)));
const ways = new WeakMap();
/** the way a ship heads as it comes down on the sea, in degrees from north */
function seaWay(P) { let w = ways.get(P); if (w == null) { const a = toLL(yup(P.at(P.sea + TURN - 1).p)), b = toLL(yup(P.at(P.sea + TURN).p)); w = Math.atan2((b[0] - a[0]) * Math.cos(a[1] * D2R), b[1] - a[1]) / D2R; ways.set(P, w); } return w; }
/** L: { P: the launch path, l: the launch }. tt: seconds from liftoff. Returns null with no path. */
export function flightAt(L, tt) {
    if (!L || !L.P) return null;
    const P = L.P, t = Math.max(-1, Math.min(P.tEnd, tt == null ? 0 : tt)), { find, tSep, tSeco } = planOf(L), thrust = thrustAt(L, tt == null ? 0 : tt);
    const pos = (at, s) => yup(at(s).p);
    // the craft's own axes: Y along its nose, Z out of its lee (steel) side, X across. The nose points where it flies
    const fr = (at, s, retro) => {
      const p = pos(at, s), up = nrm(p); let Y;
      if (s <= .3) Y = up; else { const d = sub(pos(at, s + .1), pos(at, s - .1)); Y = Math.hypot(...d) < 1e-13 ? up : nrm(retro ? mul(d, -1) : d); }
      if (!retro && s < 6) Y = nrm(add(mul(up, 1 - ease(s / 6)), mul(Y, ease(s / 6))));   // the first metres say nothing yet about a direction
      let Z = sub(up, mul(Y, dot(up, Y))); if (Math.hypot(...Z) < 1e-6) Z = mul(frame(...toLL(p)).E, -1); Z = nrm(Z);
      // on the pad the lee side faces the tower; it rolls to its heading as it tips over
      if (!retro && s < 50) Z = roll(Y, Z, mul(pad ? pad.Z : frame(...toLL(p)).E, -1), 1 - ease((s - 8) / 40));
      return { p, X: cross(Y, Z), Y, Z };
    };
    // the pad: Starbase's tower and mount when the flight is a Starship one (local +Z: from the tower out to the mount)
    const padW = yup(P.pad), padU = nrm(padW), pF = frame(...toLL(padW)), way = (F, a) => nrm(add(mul(F.E, Math.sin(a * D2R)), mul(F.N, Math.cos(a * D2R)))), pZ = way(pF, P.arms ?? 90), pad = P.starship ? { p: mul(padU, 1), X: cross(padU, pZ), Y: padU, Z: pZ } : null;
    // the Pez dispenser: Starlinks out of the slot in the payload bay, one at a time. For this the ship stands upright with its door
    // facing backwards, so each one leaves behind it and follows along the same orbit
    let pez = null;
    const sats = P.flown && P.flown.sats;
    if (P.starship && L.l && (P.flown ? sats : /starlink/i.test((L.l.mission || '') + ' ' + (L.l.name || '')))) {
      const tD = find(/deploy|payload|starlink/i, tSeco || 0) ?? (tSeco != null ? tSeco + 540 : null);
      // Flight 16 let out 24, the first four minutes into the sequence and then one every 94 s (its counter showed 2 at T+41:43 and 20 at
      // T+1:10:07); a plan that names no end gets one every 45 s, or 60 for mass simulators
      const tDe = tD != null ? find(/deploy.*(end|complete)|payload.*(end|complete)/i, tD) : null;
      if (tD != null) { const sim = !sats && /sim|dummy|mass/i.test(L.l.missionDesc || ''), n = sats || (sim ? 8 : 24), plan = tDe != null && tDe - tD > 120, w = plan ? (tDe - tD) * .1 : 0, dT = plan ? Math.min(240, (tDe - tD - w - 20) / (n - 1)) : sim ? 60 : 45, t0 = tD + w, tL = t0 + (n - 1) * dT;
        const from = Math.max(tD - 160, (tSeco ?? tD - 200) + 20);
        pez = { n, gen: 'v3', t0, dT, door: ease((t - (t0 - 30)) / 14) * (1 - ease((t - (tL + 60)) / 14)), turn: ease((t - from) / Math.max(60, tD - 10 - from)) * (1 - ease((t - (tL + 80)) / 160)) }; }
    }
    const stacked = tSep == null || t < tSep, T = P.turn, spun = who => (T && T.who === who && t > T.t ? T.rate * Math.max(0, t - T.t - 3 * (1 - Math.exp(-(t - T.t) / 3))) : 0);   // a craft out of control: it starts slowly
    const shipFade = P.shipGone != null ? 1 - ease((t - P.shipGone) / .5) : 1;
    let ship, boost = null;
    const catchAt = pad && P.booster && P.booster.ground && Math.hypot(...sub(yup(P.booster.ground), padW)) * RE_KM < 3 ? P.booster.tLand : null;
    const shipCatchAt = pad && P.shipCatch != null ? P.shipCatch : null;
    if (stacked) { let B = fr(P.at, t); if (spun('stack')) B = tip(B, spun('stack')); if (pad) { const hm = P.at(Math.max(0, t)).h * 1000; B.p = add(B.p, mul(nrm(B.p), MT * (1 - ease(hm / 600)) * M)); } boost = { ...B, thr: thrust.boost, fade: shipFade }; ship = { ...B, p: add(B.p, mul(B.Y, STACK * M)), thr: thrust.ship }; }
    else {
      ship = { ...fr(P.at, t), thr: thrust.ship, each: thrust.each };
      if (pez && pez.turn > 0) { const up = nrm(ship.p), V = ship.Y, Z = nrm(sub(mul(V, -1), mul(up, -dot(V, up)))); ship = { ...ship, ...between(ship, { Y: up, Z }, pez.turn) }; }
      if (shipCatchAt != null && t > shipCatchAt - 1900) ship = { ...ship, ...comeHome(ship, t - shipCatchAt, pad, P.arms ?? 90) };
      else if (pad && P.sea != null && t > P.sea - 1900) ship = { ...ship, ...comeHome(ship, t - P.sea, pad, 90, seaWay(P)) };
      if (spun('ship')) ship = tip(ship, spun('ship'));
      // hot staging: the ship lights while still on the booster, then pulls away (about 0.6 g more than the booster);
      // its offset from its plotted path starts at the stack's height and hands over to the path in 30 s
      { const tau = t - tSep; ship.p = add(ship.p, mul(ship.Y, STACK * (1 - ease(tau / 60)) * M)); }
      if (P.booster) {
        const bt = Math.min(t, P.booster.tLand), u = (bt - tSep) / Math.max(1, P.booster.tLand - tSep), B0 = fr(P.booster.at, bt, true);
        // the flip after separation, then engines first, and upright for the last part of the descent
        const up = nrm(B0.p), flip = ease((bt - tSep) / 18), last = ease((u - .78) / .2);
        let Y = nrm(add(mul(ship.Y, 1 - flip), mul(B0.Y, flip))); Y = nrm(add(mul(Y, 1 - last), mul(up, last)));
        let Z = sub(up, mul(Y, dot(up, Y))); if (Math.hypot(...Z) < 1e-6) Z = frame(...toLL(B0.p)).N; Z = nrm(Z);
        // just after separation the booster still rides the stack's path, falling behind the accelerating ship
        // (about 10 m/s² between them), then its own arc home takes over
        { const tau = bt - tSep, tc = tSep + Math.max(0, tau - tau * tau / 460), fol = yup(P.at(tc).p), k = ease((tau - 8) / 40); if (k < 1) B0.p = add(mul(fol, 1 - k), mul(B0.p, k)); }
        // a tower catch: the last 30 s steer onto the mount's axis, down to the chopsticks
        if (catchAt != null && bt > catchAt - 30) { const k = ease((bt - (catchAt - 30)) / 30), hb = P.booster.at(bt).h * 1000, tgt = add(padW, mul(padU, (CATCH + hb) * M)); B0.p = add(mul(B0.p, 1 - k), mul(tgt, k));
          Z = roll(Y, Z, mul(pad.Z, -1), k); }   // and rolls so its two side fins reach across the arms, the rudder fin away from the tower
        // a caught booster is lifted off the arms and taken away within the hour; it is not there when the ship comes home
        boost = { p: B0.p, X: cross(Y, Z), Y, Z, thr: thrust.boost, fade: catchAt != null ? 1 - ease((t - (catchAt + 1800)) / 60) : P.booster.gone == null ? 1 : P.booster.how === 'water' ? 1 - ease((t - P.booster.gone - 14) / 8) : 1 - ease((t - P.booster.gone) / .5) };
        if (P.booster.how === 'water' && t > P.booster.tLand + 2) boost = topple(boost, t - P.booster.tLand - 2);
      } else if (t < tSep + 40) { const B0 = fr(P.at, tSep); boost = { ...B0, p: add(B0.p, mul(nrm(B0.p), -(t - tSep) * .03 / RE_KM)), thr: [0, 0, 0], fade: 1 - (t - tSep) / 40 }; }
    }
    ship.fade = shipFade;
    // the arms close on the booster, open again once it has been taken down, and close on the ship when it comes home
    const shut = (a, x) => a == null ? 0 : ease((x - (a - 3)) / 2.7), bShut = catchAt == null ? 0 : shut(catchAt, t) * (1 - ease((t - (catchAt + 1900)) / 20));
    const sShut = shipCatchAt == null ? 0 : ease((t - (shipCatchAt - 8.5)) / 6.5);   // on the ship they close more slowly, while it sinks between them
    const arms = { open: 1 - Math.max(bShut, sShut), dy: 0 };
    // c: the clock for what moves by itself (steam, engine start). It runs from two minutes before liftoff, so a long countdown stands still
    return { P, t, c: Math.max(-125, Math.min(P.tEnd, tt == null ? 0 : tt)), ship, boost, stacked, tSep, pad, arms, catchAt, shipCatchAt, shipDownAt: P.shipDown ?? null, pez, km: { h: P.at(Math.max(0, t)).h, v: P.at(Math.max(0, t)).v } };
}

// how far the camera may swing round a craft at height `alt` from distance `d` (both in Earth radii), in degrees from
// straight above: 175 is almost straight below it, looking up. Never lower than LOOK_FLOOR above the ground
const LOOK_FLOOR = .03 / 6371;
export const lookLimit = (alt, d) => Math.max(alt <= LOOK_FLOOR ? 88 : 0, Math.min(175, Math.acos(Math.max(-1, Math.min(1, (LOOK_FLOOR - alt) / d))) * 180 / Math.PI));
