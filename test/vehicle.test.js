import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildShip, buildBooster, noseR, MAT } from '../src/close/vehicle.js';
import { SHIP, BOOSTER, STARSHIP } from '../src/launch/starship.js';
import { flightAt, roll, dot, cross, nrm, ARM_TOP, M } from '../src/close/flight.js';
import { launchPath } from '../src/launch/path.js';

const box = (g, keep = () => true) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < g.M.length; i++) { const p = [g.P[i * 3], g.P[i * 3 + 1], g.P[i * 3 + 2]]; if (keep(p, g.M[i])) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); } } return { lo, hi }; };

describe('Starship V3, as measured', () => {
  const ship = buildShip(), booster = buildBooster();
  it.each([['ship', ship], ['booster', booster]])('%s: sound geometry', (_, g) => {
    expect([...g.P, ...g.N].every(Number.isFinite)).toBe(true); expect(Math.max(...g.I)).toBeLessThan(g.M.length); expect(g.I.length % 3).toBe(0); expect(g.I.length / 3).toBeLessThan(40000);
    for (let i = 0; i < g.N.length; i += 3) expect(Math.abs(Math.hypot(g.N[i], g.N[i + 1], g.N[i + 2]) - 1)).toBeLessThan(1e-3);
  });
  it('is 52.1 m and 71.96 m tall to the ring the ship stands on, and 9 m across; the silhouettes use the published 72.3 m', () => {
    expect(box(ship).hi[1]).toBeCloseTo(52.1, 0); expect(box(booster).hi[1]).toBeCloseTo(71.96, 3); expect(box(booster).lo[1]).toBeCloseTo(0, 3);
    expect(SHIP.h).toBe(STARSHIP.V3.ship); expect(Math.abs(BOOSTER.h - STARSHIP.V3.booster)).toBeLessThan(.5); expect(box(booster, (p, m) => m === MAT.steel).hi[0]).toBeCloseTo(4.5, 3);
    expect(noseR(SHIP.nose)).toBeCloseTo(4.5, 6); expect(noseR(SHIP.h)).toBe(0);
  });
  it('has flaps on its sides and three grid fins: two on the sides, one on the belly side', () => {
    const s = box(ship); expect(s.hi[0]).toBeGreaterThan(8); expect(s.lo[0]).toBeLessThan(-8); expect(s.hi[2]).toBeLessThan(5.5);
    const f = box(booster, (_, m) => m === MAT.fin); expect(f.hi[0]).toBeGreaterThan(8.5); expect(f.lo[0]).toBeLessThan(-8.5); expect(f.lo[2]).toBeLessThan(-8.5); expect(f.hi[2]).toBeLessThan(2);
  });
});

describe('how the vehicles are turned', () => {
  const l = { rocket: 'Starship', site: 'SpaceX Starbase, TX, USA', lat: 25.99677, lon: -97.15799, orbit: 'LEO', mission: 'Starlink (Starship Flight 16)', missionDesc: 'altitude approximately 275 km above Earth.', boosters: [{ serial: 'B21', landing: 'RTLS', type: 'ASDS' }],
    timeline: [[0, 'Liftoff'], [138, 'MECO'], [140, 'Stage 2 Separation'], [389, 'Stage 1 Landing'], [488, 'SECO-1'], [2087, 'Payload Deployment Sequence Start'], [4510, 'Payload Deployment Sequence End'], [80400, 'Atmospheric Entry'], [81129, 'Ship Catch']] };
  const P = launchPath(l), at = t => flightAt({ P, l }, t);
  it('stands the ship on the booster, its lee side to the tower', () => {
    const F = at(0), d = F.ship.p.map((x, i) => (x - F.boost.p[i]) / M); expect(Math.hypot(...d)).toBeCloseTo(71.96, 1); expect(dot(F.ship.Z, F.pad.Z)).toBeLessThan(-.99);
  });
  it('comes home belly first, flaps level', () => {
    const F = at(81083 - 60), up = nrm(F.ship.p); expect(dot(F.ship.Z, up)).toBeGreaterThan(.95); expect(Math.abs(dot(F.ship.X, up))).toBeLessThan(.1);
  });
  it('is caught with its pins on the rails and across the arms', () => {
    const F = at(81129), h = (Math.hypot(...F.ship.p) - 1) / M; expect(h + SHIP.pin).toBeCloseTo(ARM_TOP, 0); expect(Math.abs(dot(F.ship.X, F.pad.X))).toBeGreaterThan(.99); expect(F.arms.open).toBeCloseTo(0, 2);
  });
  it('rolls the short way round, even from the opposite side', () => {
    const Y = [0, 1, 0], z = roll(Y, [0, 0, 1], [0, 0, -1], .5); expect(Math.abs(dot(z, Y))).toBeLessThan(1e-9); expect(Math.hypot(...z)).toBeCloseTo(1, 9); expect(Math.abs(cross([0, 0, 1], z)[1])).toBeCloseTo(1, 6);
  });
});
