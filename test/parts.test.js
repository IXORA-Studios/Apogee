import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { launchPath } from '../src/launch/path.js';
import { flightAt, thrustAt } from '../src/close/flight.js';
import { partsAt, plasmaAt, vapourAt, plumeOf, FOLD, LIMIT } from '../src/close/near/parts.js';
import { padCloud, catchCloud, breath, vent } from '../src/close/near/smoke.js';
import { tilted } from '../src/close/near/ship.js';
import { ENGINES } from '../src/close/engines.js';
import { SHIP } from '../src/launch/starship.js';

const l = { rocket: 'Starship', site: 'SpaceX Starbase, TX, USA', lat: 25.99677, lon: -97.15799, orbit: 'LEO', mission: 'Starlink (Starship Flight 16)', missionDesc: 'altitude approximately 275 km above Earth.', boosters: [{ serial: 'B23', landing: { attempt: true, kindAbbr: 'catch', where: 'Orbital Launch Mount B' } }],
  timeline: [[0, 'Liftoff'], [138, 'MECO'], [140, 'Stage 2 Separation'], [165, 'Boostback Burn'], [365, 'Booster Landing Burn'], [389, 'Booster Catch'], [488, 'SECO-1'], [2087, 'Payload Deployment Sequence Start'], [4510, 'Payload Deployment Sequence End'], [80400, 'Atmospheric Entry'], [81129, 'Ship Catch']] };
const L = { P: launchPath(l), l }, at = t => partsAt(L, t), C = L.P.shipCatch, all = x => JSON.stringify(x);
const mesh = JSON.parse(readFileSync('public/models/near/ship.mesh.json', 'utf8'));

describe('engines', () => {
  it('light a few seconds before liftoff and not during the countdown', () => {
    expect(at(-20).boost.eng.every(e => e.thr === 0 && e.heat === 0)).toBe(true); expect(at(1).boost.eng).toHaveLength(33); expect(at(1).boost.eng.every(e => e.thr === 1)).toBe(true);
    const n = at(-2.6).boost.eng.filter(e => e.thr > .02).length; expect(n).toBeGreaterThan(3); expect(n).toBeLessThan(33);   // one after another
  });
  it('burn from the landing burn to the catch without a gap, and never after it', () => {
    for (let t = 366; t < 388.5; t += .5) expect(thrustAt(L, t).boost[0]).toBe(1); expect(thrustAt(L, 340).boost).toEqual([0, 0, 0]); expect(thrustAt(L, 390).boost).toEqual([0, 0, 0]);
  });
  it('glow on after shutdown and leave a last flare in thick air only', () => {
    const e = at(C + 1).ship.eng; expect(e[0].thr).toBeLessThan(.03); expect(e[0].heat).toBeGreaterThan(.3); expect(Math.max(...e.map(x => x.flare))).toBeGreaterThan(.1); expect(Math.max(...at(C + 6).ship.eng.map(x => x.flare))).toBe(0); expect(Math.max(...at(490).ship.eng.map(x => x.flare))).toBeLessThan(.01);
  });
  it('swing only where the real ones can, within their limit, and hardest in the flip', () => {
    let top = 0; for (let t = C - 20; t < C + 2; t += .25) for (const e of at(t).ship.eng) { expect(Math.abs(e.tx)).toBeLessThanOrEqual(LIMIT * 1.05); expect(Math.abs(e.tz)).toBeLessThanOrEqual(LIMIT * 1.05); if (e.ring === 1) expect([Math.abs(e.tx), Math.abs(e.tz)]).toEqual([0, 0]); else top = Math.max(top, Math.abs(e.tz)); }
    expect(top).toBeGreaterThan(5 * Math.PI / 180); expect(at(60).boost.eng.filter(e => e.ring === 2).every(e => !e.tx && !e.tz)).toBe(true);
  });
  it('stand where the finished ship has them', () => {
    const [sea, vac] = ENGINES.starship.rings, near = (a, r) => { const x = Math.cos(a) * r, z = Math.sin(a) * r; return Math.min(...mesh.engines.map(e => Math.hypot(e.at[0] - x, e.at[2] - z))); };
    for (let i = 0; i < 3; i++) { expect(near(sea.a + i * 2 * Math.PI / 3, sea.r)).toBeLessThan(.02); expect(near(vac.a + i * 2 * Math.PI / 3, vac.r)).toBeLessThan(.02); }
    expect((SHIP.door[0] + SHIP.door[1]) / 2).toBeCloseTo(mesh.parts.find(p => p.name === 'payload_door').centre[1], 2);
  });
  it('carry their steering arms with them', () => { const a = mesh.arms[0], e = mesh.engines[0], same = tilted(a.lower, e.at, mesh.swivel, 0, 0); a.lower.forEach((x, i) => expect(same[i]).toBeCloseTo(x, 6)); expect(tilted([0, 0, 0], [0, 0, 0], 2.9, .1, 0)[0]).toBeGreaterThan(.2); });
});

describe('flaps, fins and door', () => {
  it('fold the flaps for the climb, spread them for the fall, flip and fold again', () => {
    expect(at(60).ship.fold).toEqual([84, 84, 75, 75]); const f = at(C - 60).ship.fold; expect(f[0]).toBeGreaterThan(30); expect(f[0]).toBeLessThan(65); const x = at(C - 15).ship.fold; expect(x[0]).toBeLessThan(15); expect(x[2]).toBeGreaterThan(60); expect(at(C).ship.fold[0]).toBeCloseTo(FOLD.caught[0], 0);
    for (let t = C - 2500; t < C + 5; t += 7) at(t).ship.fold.forEach((q, i) => { expect(q).toBeGreaterThanOrEqual(0); expect(q).toBeLessThanOrEqual(mesh.parts.find(p => p.name === ['forward_flap_right', 'forward_flap_left', 'aft_flap_right', 'aft_flap_left'][i]).folds[1]); });
  });
  it('keeps the grid fins still until the booster flies alone, then steers with them', () => {
    for (const t of [-5, 40, 100, 139]) expect(at(t).boost.fins.every(x => x === 0)).toBe(true); let top = 0; for (let t = 300; t < 388; t += 1) top = Math.max(top, ...at(t).boost.fins.map(Math.abs)); expect(top).toBeGreaterThan(.03); expect(top).toBeLessThan(.45); expect(at(395).boost.fins.every(x => x === 0)).toBe(true);
  });
  it('opens the payload door for the deployment only', () => { expect(at(1000).ship.door).toBe(0); expect(at(2500).ship.door).toBe(1); expect(at(20000).ship.door).toBe(0); });
});

describe('the air', () => {
  it('glows on the way home, brightest near 77 km, gone by 45 km, never on the way up', () => {
    const p = x => at(C + x).ship.air.plasma; expect(p(-1115)).toBeGreaterThan(.8); expect(p(-345)).toBe(0); expect(p(-60)).toBe(0); expect(at(450).ship.air.plasma).toBe(0); expect(plasmaAt(7300, 200)).toBe(0); expect(plasmaAt(300, 10)).toBe(0);
  });
  it('lets fog out at the speed of sound in damp air only', () => { expect(vapourAt(1, 6)).toBeGreaterThan(.2); expect(vapourAt(1, 40)).toBeLessThan(.02); expect(vapourAt(.6, 1)).toBeLessThan(.01); });
  it('puts flames only where an engine burns', () => { expect(plumeOf([{ x: 0, z: 0, R: 1, thr: 0, tx: 0, tz: 0 }], 1)).toBeNull(); expect(plumeOf([{ x: 0, z: 0, R: 1, thr: 1, tx: 0, tz: 0 }], 1).min[1]).toBeLessThan(-10); });
});

describe('everything drawn', () => {
  it('follows from the moment alone, whichever way the clock is moved', () => { const a = all(at(C - 15.5)); at(200); at(-30); expect(all(at(C - 15.5))).toBe(a); expect(all(padCloud(12))).toBe(all(padCloud(12))); });
  it('has a number for every part at every moment', () => {
    for (let t = -130; t < L.P.tEnd + 20; t += t < 620 || t > C - 120 ? 1.3 : 97) { const q = partsAt(L, t); expect(all(q)).not.toMatch(/null,"i"|NaN/); for (const w of [q.ship, q.boost]) if (w) expect(w.eng.every(e => [e.thr, e.heat, e.flare, e.tx, e.tz].every(Number.isFinite))).toBe(true); }
    for (const r of [padCloud(1), padCloud(60), catchCloud(-2), catchCloud(30), breath(-20, 1, 'boost'), breath(-120.4, 1, 'ship'), vent(81048, 1)]) { expect(r.length).toBeGreaterThan(5); expect(r.flat().every(Number.isFinite)).toBe(true); }
  });
  it('stops: no cloud before ignition or long after, no steam in a long countdown', () => { expect(padCloud(-20)).toEqual([]); expect(padCloud(200)).toEqual([]); expect(at(-125).breath.pad).toBeLessThan(.02); expect(at(-20).breath.pad).toBe(1); expect(at(20).breath.pad).toBe(0); expect(flightAt(L, -90000).c).toBe(-125); });
});
