// The flight, worked out from the planned path at one moment: where the ship and Super Heavy are, which way they
// point, which engines burn, the tower's arms and the Pez dispenser. Pure: no drawing. The close view draws from it,
// and the replay panel reads its telemetry from it, so the two always agree.
// Positions are in this view's y-up world (Earth radius 1); M is one metre in those units.

import { sepTime } from '../launch/path.js';
import { SHIP, BOOSTER } from '../launch/starship.js';
import { landEngines, FLIP } from '../launch/profile.js';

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
  const bb = find(/boostback/i, tSep || 0), tl = P.booster ? P.booster.tLand : null, lit = find(/landing burn/i, tSep || 0), lb = tl == null ? null : lit != null && lit < tl - 5 && lit > tl - 60 ? lit : tl - 25, tMeco = find(/\bmeco\b/i, 0);
  const lbS = P.starship ? find(/landing burn|flip/i, Math.max(tSeco + 1, (P.tEnd || 0) - 900)) : null, burns = shipBurns(ev, tSeco);
  const o = { ev, find, tSep, tSeco, bb, lb, tMeco, lbS, burns }; plans.set(P, o); return o;
}
const NONE = [];
/** how hard the engines push at one moment: ship [3 sea-level, 3 vacuum], with its centre three one by one in `each` when they land;
 *  booster [centre 3, middle 10, outer 20], or null when it has none any more */
export function thrustAt(L, tt) {
  const P = L.P, q = planOf(L), { tSep, tSeco, bb, lb, tMeco, lbS, burns } = q, t = Math.max(-1, Math.min(P.tEnd, tt)), tr = Math.max(-60, Math.min(P.tEnd, tt));
  if (tSep == null || t < tSep) {
    const on = t < (tSep ?? 1e9) ? 1 : 0, all = tMeco != null && tSep != null && tMeco < tSep && t >= tMeco ? 0 : on;
    return { ship: [0, 0], each: null, boost: [ramp(tr, -3.1) * on, ramp(tr, -2.7) * all, ramp(tr, -2.3) * all] };
  }
  const eachS = x => P.shipCatch != null && x > P.shipCatch - 20 && x < P.shipCatch + 1 ? landEngines(x - P.shipCatch) : null;
  const burnS = x => { const e = eachS(x); if (e) return [Math.max(...e), 0]; if (P.shipCatch != null && x > P.shipCatch - 900) return [0, 0]; const w = burns.find(b => x >= b[0] && x < b[1]); return w ? [ramp(x, w[0], .4), 0] : lbS != null && x >= lbS && x < lbS + 18 ? [ramp(x, lbS, .4), 0] : [0, 0]; };
  const ship = t < tSeco ? [ramp(t, tSep - .4, .5), ramp(t, tSep - .2, .6)] : burnS(t), each = t < tSeco ? null : eachS(t);
  if (!P.booster) return { ship, each, boost: t < tSep + 40 ? [0, 0, 0] : null };
  // hot staging on the 3 centre engines; boostback on 13; the landing burn starts on 13 and finishes on 3
  const bt = Math.min(t, P.booster.tLand), u = (bt - tSep) / Math.max(1, P.booster.tLand - tSep); let boost = [0, 0, 0];
  if (bt < tSep + 4) boost = [1, 0, 0];
  else if (bb != null && bt >= bb && bt < bb + 45) boost = [ramp(bt, bb), ramp(bt, bb + .4), 0];
  else if (lb != null && bt >= lb && u < 1) boost = [1, bt < lb + 5 ? 1 : 0, 0];
  return { ship, each, boost };
}

/** L: { P: the launch path, l: the launch }. tt: seconds from liftoff. Returns null with no path. */
export function flightAt(L, tt) {
    if (!L || !L.P) return null;
    const P = L.P, t = Math.max(-1, Math.min(P.tEnd, tt == null ? 0 : tt)), { find, tSep, tSeco } = planOf(L), thrust = thrustAt(L, tt == null ? 0 : tt);
    const pos = (at, s) => yup(at(s).p);
    const fr = (at, s, retro) => {
      const p = pos(at, s), up = nrm(p); let Y;
      if (s <= .3) Y = up; else { const q = pos(at, s + 1), d = sub(q, p); Y = Math.hypot(...d) < 1e-12 ? up : nrm(retro ? mul(d, -1) : d); }
      // a launch rises straight for its first seconds, then pitches over gently
      if (!retro && s < 40) { const k = ease((s - 6) / 20); Y = nrm(add(mul(up, 1 - k), mul(Y, k))); }
      let Z = sub(up, mul(Y, dot(up, Y))); if (Math.hypot(...Z) < 1e-6) Z = mul(frame(...toLL(p)).E, -1); Z = nrm(Z);
      // on the pad the lee side faces the tower (to the west); it rolls to its heading as it pitches over
      if (!retro && s < 40) Z = roll(Y, Z, mul(frame(...toLL(p)).E, -1), 1 - ease((s - 8) / 32));
      return { p, X: cross(Y, Z), Y, Z };
    };
    const stacked = tSep == null || t < tSep;
    let ship, boost = null;
    // the pad: Starbase's tower and mount when the flight is a Starship one (local +Z: from the tower out to the mount)
    const padW = yup(P.pad), padU = nrm(padW), pF = frame(...toLL(padW)), pad = P.starship ? { p: mul(padU, 1), X: cross(padU, pF.E), Y: padU, Z: pF.E } : null;
    const catchAt = pad && P.booster && P.booster.ground && Math.hypot(...sub(yup(P.booster.ground), padW)) * RE_KM < 3 ? P.booster.tLand : null;
    const shipCatchAt = pad && P.shipCatch != null ? P.shipCatch : null;
    if (stacked) { const B = fr(P.at, t); if (pad) { const hm = P.at(Math.max(0, t)).h * 1000; B.p = add(B.p, mul(nrm(B.p), MT * (1 - ease(hm / 600)) * M)); } boost = { ...B, thr: thrust.boost }; ship = { ...B, p: add(B.p, mul(B.Y, STACK * M)), thr: thrust.ship }; }
    else {
      ship = { ...fr(P.at, t), thr: thrust.ship, each: thrust.each };
      // coming home to the tower: belly first through the fall, the flip at the landing burn, then upright onto the arms' axis
      // through the hot part of entry it flies nose high, about 60 degrees to the air, the belly taking the heat
      if (shipCatchAt != null && t > shipCatchAt - 1900 && t <= shipCatchAt - 240) {
        const S0 = ship, up = nrm(S0.p), U = nrm(sub(up, mul(S0.Y, dot(up, S0.Y)))), a = NOSE_UP * ease((t - (shipCatchAt - 1900)) / 120), Y = nrm(add(mul(S0.Y, Math.cos(a)), mul(U, Math.sin(a)))), Z = nrm(sub(U, mul(Y, dot(U, Y))));
        ship = { ...S0, X: cross(Y, Z), Y, Z };
      }
      if (shipCatchAt != null && t > shipCatchAt - 240) {
        const S0 = ship, up = nrm(S0.p), hs = P.at(t).h * 1000;
        let H = sub(S0.Y, mul(up, dot(S0.Y, up))); if (Math.hypot(...H) < 1e-9) H = pad.Z; H = nrm(H);
        const belly = ease((t - (shipCatchAt - 240)) / 60), flip = ease((t - shipCatchAt - FLIP[0]) / (FLIP[1] - FLIP[0]));
        const Y1 = nrm(add(mul(S0.Y, Math.cos(NOSE_UP)), mul(nrm(sub(up, mul(S0.Y, dot(up, S0.Y)))), Math.sin(NOSE_UP))));
        let Y = nrm(add(mul(Y1, 1 - belly), mul(H, belly))); Y = nrm(add(mul(Y, 1 - flip), mul(up, flip)));
        let Z = sub(up, mul(Y, dot(up, Y))); if (Math.hypot(...Z) < 1e-6) Z = pad.Z; Z = nrm(Z);
        let p = S0.p; if (t > shipCatchAt - 30) { const k = ease((t - (shipCatchAt - 30)) / 21), tgt = add(padW, mul(padU, (SCATCH + hs) * M)); p = add(mul(p, 1 - k), mul(tgt, k));
          Z = roll(Y, Z, mul(pad.Z, -1), k); }   // rolled so the pins on its sides sit across the arms, the lee side to the tower
        ship = { ...S0, p, X: cross(Y, Z), Y, Z };
      }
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
        boost = { p: B0.p, X: cross(Y, Z), Y, Z, thr: thrust.boost, fade: catchAt != null ? 1 - ease((t - (catchAt + 1800)) / 60) : 1 };
      } else if (t < tSep + 40) { const B0 = fr(P.at, tSep); boost = { ...B0, p: add(B0.p, mul(nrm(B0.p), -(t - tSep) * .03 / RE_KM)), thr: [0, 0, 0], fade: 1 - (t - tSep) / 40 }; }
    }
    // the arms close on the booster, open again once it has been taken down, and close on the ship when it comes home
    const shut = (a, x) => a == null ? 0 : ease((x - (a - 3)) / 2.7), bShut = catchAt == null ? 0 : shut(catchAt, t) * (1 - ease((t - (catchAt + 1900)) / 20));
    const sShut = shipCatchAt == null ? 0 : ease((t - (shipCatchAt - 8.5)) / 6.5);   // on the ship they close more slowly, while it sinks between them
    const arms = { open: 1 - Math.max(bShut, sShut), dy: 0 };
    // the Pez dispenser: Starlinks out of the slot in the payload bay, one at a time
    let pez = null;
    if (P.starship && L.l && /starlink/i.test((L.l.mission || '') + ' ' + (L.l.name || ''))) {
      const tD = find(/deploy|payload|starlink/i, tSeco || 0) ?? (tSeco != null ? tSeco + 540 : null);
      // one every 45 s (60 for mass simulators), or spread over the plan's deployment sequence when it gives its end
      const tDe = tD != null ? find(/deploy.*(end|complete)|payload.*(end|complete)/i, tD) : null;
      if (tD != null) { const sim = /sim|dummy|mass/i.test(L.l.missionDesc || ''), n = sim ? 8 : 26, dT = tDe != null && tDe - tD > 120 ? Math.min(240, (tDe - tD - 20) / n) : sim ? 60 : 45; pez = { n, gen: 'v3', t0: tD, dT, door: ease((t - (tD - 30)) / 10) * (1 - ease((t - (tD + n * dT + 20)) / 10)) }; }
    }
    // c: the clock for what moves by itself (steam, engine start). It runs from two minutes before liftoff, so a long countdown stands still
    return { P, t, c: Math.max(-125, Math.min(P.tEnd, tt == null ? 0 : tt)), ship, boost, stacked, tSep, pad, arms, catchAt, shipCatchAt, pez, km: { h: P.at(Math.max(0, t)).h, v: P.at(Math.max(0, t)).v } };
}

// how far the camera may swing round a craft at height `alt` from distance `d` (both in Earth radii), in degrees from
// straight above: 175 is almost straight below it, looking up. Never lower than LOOK_FLOOR above the ground
const LOOK_FLOOR = .03 / 6371;
export const lookLimit = (alt, d) => Math.max(alt <= LOOK_FLOOR ? 88 : 0, Math.min(175, Math.acos(Math.max(-1, Math.min(1, (LOOK_FLOOR - alt) / d))) * 180 / Math.PI));
