import { describe, it, expect } from 'vitest';
import { launchPath, orbitGuess } from '../src/launch/path.js';
import { curve, landEngines, flown } from '../src/launch/profile.js';
import { flightAt, nrm, dot } from '../src/close/flight.js';
import { telemetry } from '../src/launch/telemetry.js';

const D = Math.PI / 180, clock = s => { const [h, m, x] = s.split(':').map(Number); return h * 3600 + m * 60 + x; };
const L16 = {
  rocket: 'Starship', site: 'SpaceX Starbase, TX, USA', lat: 25.99677, lon: -97.15799, orbit: 'LEO', mission: 'Starlink Group 31-3 (Starship Flight 16)', missionDesc: 'It will fly at an altitude approximately 275 km above Earth.', boosters: [],
  timeline: [[0, 'Liftoff'], [58, 'Max-Q'], [138, 'MECO'], [140, 'Stage 2 Separation'], [389, 'Stage 1 Landing'], [488, 'SECO-1'], [1556, 'Orbital Insertion Burn Start'], [1576, 'Orbital Insertion Burn End'], [2087, 'Payload Deployment Sequence Start'], [4510, 'Payload Deployment Sequence End'], [5256, 'Starship Return Check'], [80400, 'Atmospheric Entry'], [81129, 'Ship Catch']],
};
const NEXT = { ...L16, mission: 'Starlink Group 40-1 (Starship Flight 18)' };
const unit = v => { const r = Math.hypot(...v); return v.map(x => x / r); }, ll = (a, o) => [Math.cos(a * D) * Math.cos(o * D), Math.cos(a * D) * Math.sin(o * D), Math.sin(a * D)];
const km = (a, b) => Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 6371;

describe('Starship Flight 16 against its webcast (21-22 Dec 2026)', () => {
  const P = launchPath(L16);
  // positions read off the webcast's globe, good to about 100-200 km; before this the coast was 380 to 730 km off
  it.each([['0:24:39', -9, -29.8], ['0:31:59', -22.3, -4.9], ['0:34:11', -24.8, 4], ['0:43:48', -29.8, 45], ['1:10:07', 10, 139], ['2:41:01', 13.3, 120.6], ['7:08:02', 9.5, 45.6], ['13:53:06', -13.7, 130.3], ['17:44:06', 25.2, -79.9], ['18:44:57', -25.8, 157.5]])(
    'is within 200 km at T+%s', (t, lat, lon) => { expect(km(unit(P.at(clock(t)).p), ll(lat, lon))).toBeLessThan(200); });
  it.each([[32, 558, 1.9], [63, 1496, 9.1], [121, 4953, 41.1], [364, 14139], [483, 26163, 161]])('climbs as shown at T+%i s', (t, v, h) => {
    const s = P.at(t); expect(Math.abs(s.v * 3600 - v)).toBeLessThan(60); if (h) expect(Math.abs(s.h - h)).toBeLessThan(1);
  });
  it.each([['22:00:08', 26827, 122], ['22:10:01', 26700, 82.9], ['22:16:05', 24543, 70.1], ['22:19:48', 21297, 63], ['22:23:58', 13778, 50.5], ['22:27:18', 4969, 34.9], ['22:28:58', 828, 18.5], ['22:30:13', 477, 6.9]])('comes home as shown at T+%s', (t, v, h) => {
    const s = P.at(clock(t)); expect(Math.abs(s.v * 3600 - v)).toBeLessThan(40); expect(Math.abs(s.h - h)).toBeLessThan(.5);
  });
  it('crosses Baja California when the webcast does, and ends at the tower at the real catch', () => {
    const b = unit(P.at(clock('22:19:48')).p); expect(km(b, ll(27.5, -114.5))).toBeLessThan(200);
    expect(P.shipCatch).toBe(clock('22:31:23')); const e = P.at(P.shipCatch); expect(km(unit(e.p), P.pad)).toBeLessThan(.1); expect(e.h).toBe(0);
  });
  it('moves without jumps: the ground speed it covers is the speed it says', () => {
    for (const [a, b, d] of [[5, 485, 5], [500, 1550, 50], [1600, 77600, 1900], [P.shipCatch - 3380, P.shipCatch - 160, 20]]) for (let t = a; t < b; t += d) {
      const p = P.at(t), q = P.at(t + 1), v = Math.hypot(...[0, 1, 2].map(i => q.p[i] - p.p[i])) * 6371; expect(Math.abs(v - (p.v + q.v) / 2), 'T+' + t).toBeLessThan(.25);
    }
  });
  it('lights the landing engines one after another and shuts them down one after another', () => {
    const lit = t => telemetry({ P, l: L16 }, clock('22:31:' + t)).ship.n;
    expect(['03', '04.9', '05.4', '06', '12', '14.5', '16', '20', '21.6', '23.2'].map(lit)).toEqual([0, 1, 2, 3, 3, 3, 2, 2, 1, 0]);
  });
  it('flies nose high through the hot part, lies flat for the fall, stands up for the catch, and the arms wait for it', () => {
    const F = x => flightAt({ P, l: L16 }, P.shipCatch + x), nose = x => { const f = F(x); return Math.asin(dot(f.ship.Y, nrm(f.ship.p))) / D; };
    expect(nose(-1000)).toBeGreaterThan(50); expect(nose(-1000)).toBeLessThan(70); expect(Math.abs(nose(-60))).toBeLessThan(3); expect(nose(-12)).toBeGreaterThan(70); expect(nose(-3)).toBeGreaterThan(87);
    expect(F(-9).arms.open).toBe(1); expect(F(-1.5).arms.open).toBe(0);
  });
});

describe('other Starship flights', () => {
  it('follow the same pattern at their own planned times', () => {
    const P = launchPath(NEXT); expect(flown(NEXT)).toBeNull(); expect(P.shipCatch).toBe(81129); expect(P.at(488).h).toBeCloseTo(161.6, 0); expect(P.at(81129 - 1282).h).toBeCloseTo(82.9, 0); expect(km(unit(P.at(81129).p), P.pad)).toBeLessThan(.1);
    expect(orbitGuess(NEXT)).toMatchObject({ inc: 30.5, south: true });
  });
  it('keep the old curves when they are suborbital, and other rockets keep theirs', () => {
    const S = { ...NEXT, orbit: 'Sub', timeline: [[0, 'Liftoff'], [140, 'Stage 2 Separation'], [520, 'SECO-1'], [2840, 'Entry'], [3900, 'Splashdown']] }, P = launchPath(S); expect(P.at(520).h).toBeCloseTo(180, 0); expect(P.at(3900).h).toBeCloseTo(0, 3); expect(P.shipCatch).toBeNull();
    const F = launchPath({ rocket: 'Falcon 9 Block 5', site: 'Cape Canaveral SFS, FL, USA', lat: 28.56, lon: -80.58, orbit: 'LEO', mission: 'Starlink Group 10-20', timeline: [[0, 'Liftoff'], [150, 'MECO'], [153, 'Stage Separation'], [520, 'SECO-1']] }); expect(F.at(520).h).toBeCloseTo(200, 0);
  });
  it('need no insertion burn, no catch and no timeline to work', () => {
    for (const timeline of [[], [[0, 'Liftoff'], [500, 'SECO-1']], [[0, 'Liftoff'], [500, 'SECO-1'], [80400, 'Atmospheric Entry'], [81200, 'Ship Catch']]]) { const P = launchPath({ ...NEXT, timeline }); for (let t = -5; t < P.tEnd + 60; t += Math.max(1, P.tEnd / 97)) { const s = P.at(t); expect([...s.p, s.h, s.v].every(Number.isFinite)).toBe(true); } }
  });
});

it('the curve goes through its points and never past them', () => {
  const f = curve([[0, 0], [1, 5], [2, 5], [4, 1]]); expect([0, 1, 2, 4, 9, -3].map(f)).toEqual([0, 5, 5, 1, 1, 0]); for (let x = 0; x < 4; x += .05) { expect(f(x)).toBeLessThan(5 + 1e-9); expect(f(x)).toBeGreaterThan(-1e-9); }
  expect(landEngines(-30)).toEqual([0, 0, 0]); expect(landEngines(-10)).toEqual([1, 1, 1]); expect(landEngines(0)).toEqual([0, 0, 0]);
});
