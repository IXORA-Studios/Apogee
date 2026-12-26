// The way a Starship really climbs and comes home: every movement of the replay has a cause. The numbers are read off SpaceX's
// webcast of Flight 16 (its clock, speed, height and attitude icon, and the drone's look round the tower after the catch).
import { describe, it, expect } from 'vitest';
import { launchPath } from '../src/launch/path.js';
import { flightAt, nrm, dot, sub, yup } from '../src/close/flight.js';

const D = Math.PI / 180, l = {
  rocket: 'Starship', site: 'SpaceX Starbase, TX, USA', lat: 25.99677, lon: -97.15799, orbit: 'LEO', mission: 'Starlink Group 31-3 (Starship Flight 16)', missionDesc: 'It will fly at an altitude approximately 275 km above Earth.', boosters: [],
  timeline: [[0, 'Liftoff'], [58, 'Max-Q'], [138, 'MECO'], [140, 'Stage 2 Separation'], [389, 'Stage 1 Landing'], [488, 'SECO-1'], [1556, 'Orbital Insertion Burn Start'], [1576, 'Orbital Insertion Burn End'], [2087, 'Payload Deployment Sequence Start'], [4510, 'Payload Deployment Sequence End'], [5256, 'Starship Return Check'], [80400, 'Atmospheric Entry'], [81129, 'Ship Catch']],
};
const P = launchPath(l), C = P.shipCatch, F = t => flightAt({ P, l }, t);
const deg = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b)))) / D;
const vel = t => nrm(sub(yup(P.at(t + .1).p), yup(P.at(t - .1).p)));
const ll = t => { const p = P.at(t).p, r = Math.hypot(...p); return [Math.asin(p[2] / r) / D, Math.atan2(p[1], p[0]) / D]; };
const km = t => { const [a, o] = ll(t); return [(o - l.lon) * 111.2 * Math.cos(26 * D), (a - l.lat) * 111.2]; };   // east and north of the pad

describe('the climb', () => {
  it('leaves straight up, then tips over smoothly: the nose always points where it flies', () => {
    for (let t = 2; t < 485; t += 1) expect(deg(F(t).ship.Y, vel(t)), 'T+' + t).toBeLessThan(2);
    const tilt = t => deg(vel(t), nrm(yup(P.at(t).p)));
    expect(tilt(5)).toBeLessThan(1.5); expect(tilt(32)).toBeGreaterThan(7); expect(tilt(32)).toBeLessThan(18); expect(tilt(63)).toBeGreaterThan(22); expect(tilt(63)).toBeLessThan(40);
  });
  it('never turns faster than a big rocket can', () => { for (let t = 1; t < 484; t += .5) expect(deg(vel(t), vel(t + .5)), 'T+' + t).toBeLessThan(1.1); });
});

describe('coming home', () => {
  it('passes the coast north of South Padre Island, turns over the Gulf and comes back to the tower from the sea', () => {
    const out = []; for (let x = -240; x < 0; x += 5) out.push(km(C + x));
    expect(km(C - 240)[0]).toBeLessThan(-20); expect(km(C - 214)[1]).toBeGreaterThan(12); expect(km(C - 214)[1]).toBeLessThan(35);
    const east = Math.max(...out.map(p => p[0])); expect(east).toBeGreaterThan(5); expect(east).toBeLessThan(20);   // out over the water
    expect(km(C - 120)[0]).toBeGreaterThan(0); expect(km(C - 120)[1]).toBeGreaterThan(0);                              // back from the north-east
  });
  it('turns without a corner', () => { for (let x = -900; x < -100; x += 1) expect(deg(vel(C + x), vel(C + x + 1)), 'C' + x).toBeLessThan(6); });
  it('turns its body without a snap, all the way down', () => { for (let x = -2000; x < 3; x += .5) { const a = F(C + x).ship, b = F(C + x + .5).ship, m = x > -18.5 && x < -12 ? 22 : 7; for (const k of ['X', 'Y', 'Z']) expect(deg(a[k], b[k]), k + ' C' + x).toBeLessThan(m); } });
  it('takes the air on its belly until the flip', () => { for (let x = -1700; x < -20; x += 5) expect(dot(F(C + x).ship.Z, vel(C + x)), 'C' + x).toBeLessThan(-.4); });
  it('lies flat while it falls, and stands up beside the tower, not over it', () => {
    const nose = x => Math.asin(dot(F(C + x).ship.Y, nrm(F(C + x).ship.p))) / D, off = x => Math.hypot(...km(C + x)) * 1000;
    expect(Math.abs(nose(-60))).toBeLessThan(3); expect(Math.abs(nose(-20))).toBeLessThan(6);
    expect(off(-20)).toBeGreaterThan(60); expect(off(-20)).toBeLessThan(400); expect(off(-9)).toBeLessThan(40); expect(off(0)).toBeLessThan(1);
    expect(nose(-12)).toBeGreaterThan(70); expect(nose(-3)).toBeGreaterThan(87);
  });
  it('is caught with its steel side to the tower, on the side the arms reach out to', () => { const f = F(C); expect(dot(f.ship.Z, f.pad.Z)).toBeLessThan(-.97); expect(P.arms).toBe(150); });
});

describe('the booster on its way back', () => {
  it('comes in on a slant from the sea, not straight down from above', () => {
    const lb = { ...l, boosters: [{ landing: { attempt: true, kindAbbr: 'CATCH', whereAbbr: 'OLM-B', where: 'Launch tower' } }] }, B = launchPath(lb).booster, off = t => { const p = B.at(t).p; return (Math.atan2(p[1], p[0]) / D - l.lon) * 99960; };
    expect(off(B.tLand - 40)).toBeGreaterThan(600); expect(off(B.tLand - 12)).toBeGreaterThan(150); expect(off(B.tLand - 12)).toBeLessThan(900); expect(Math.abs(off(B.tLand))).toBeLessThan(2);
  });
});

describe('letting the Starlinks out', () => {
  it('stands upright with its door facing backwards', () => { for (const t of [2087, 3000, 4500]) { const f = F(t); expect(deg(f.ship.Y, nrm(f.ship.p))).toBeLessThan(2); expect(dot(f.ship.Z, vel(t))).toBeLessThan(-.97); } });
  it('lets out as many as the webcast counted: two by T+41:43, twenty by T+1:10:07, twenty-four in all', () => { const z = F(3000).pez, n = t => { let k = 0; for (let i = 0; i < z.n; i++) if (z.t0 + i * z.dT <= t) k++; return k; }; expect(n(2503)).toBe(2); expect(n(4207)).toBe(20); expect(z.n).toBe(24); });
  it('turns to that attitude and back slowly', () => { for (let t = 1600; t < 4900; t += 1) for (const k of ['X', 'Y', 'Z']) expect(deg(F(t).ship[k], F(t + 1).ship[k]), k + ' T+' + t).toBeLessThan(2.5); });
});
