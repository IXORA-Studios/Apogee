import { describe, it, expect } from 'vitest';
import { orbitGuess, launchPath } from '../src/launch/path.js';

const D = Math.PI / 180;
const FLIGHT16 = {
  rocket: 'Starship', site: 'SpaceX Starbase, TX, USA', lat: 25.99677, lon: -97.15799, orbit: 'LEO', mission: 'Starlink Group 31-3 (Starship Flight 16)', missionDesc: 'It will fly at an altitude approximately 275 km above Earth.', boosters: [],
  timeline: [[0, 'Liftoff'], [58, 'Max-Q'], [138, 'MECO'], [140, 'Stage 2 Separation'], [389, 'Stage 1 Landing'], [488, 'SECO-1'], [1556, 'Orbital Insertion Burn Start'], [1576, 'Orbital Insertion Burn End'], [2087, 'Payload Deployment Sequence Start'], [4510, 'Payload Deployment Sequence End'], [5256, 'Starship Return Check'], [80400, 'Atmospheric Entry'], [81129, 'Ship Catch']],
};

describe('Starship Flight 16, against the webcast', () => {
  // read off the globe on SpaceX's webcast on 21 Dec 2026, good to about 100-200 km; the old rule was 2,000 km or more off
  for (const [t, lat, lon] of [[1479, -9, -29.8], [1919, -22.3, -4.9], [2051, -24.8, 4], [2628, -29.8, 45]]) {
    it('is within 350 km at T+' + Math.floor(t / 60) + ':' + String(t % 60).padStart(2, '0'), () => {
      const s = launchPath(FLIGHT16).at(t), r = Math.hypot(...s.p), q = s.p.map(x => x / r), o = [Math.cos(lat * D) * Math.cos(lon * D), Math.cos(lat * D) * Math.sin(lon * D), Math.sin(lat * D)];
      expect(Math.acos(q[0] * o[0] + q[1] * o[1] + q[2] * o[2]) * 6371).toBeLessThan(350); expect(s.h).toBeGreaterThan(265); expect(s.h).toBeLessThan(285);
    });
  }
});

describe('which way each launch leaves the pad', () => {
  const az = l => { const g = orbitGuess(l), a = Math.asin(Math.max(-1, Math.min(1, Math.cos(g.inc * D) / Math.cos(l.lat * D)))) / D; return ((g.south ? 180 - a : a) + 360) % 360; };
  const at = { kourou: [5.24, 'Guiana Space Centre, French Guiana'], vostochny: [51.88, 'Vostochny Cosmodrome'], van: [34.6, 'Vandenberg SFB, CA, USA'], cape: [28.56, 'Cape Canaveral SFS, FL, USA'], kennedy: [28.608, 'Kennedy Space Center, FL, USA'], jiuquan: [40.96, 'Jiuquan'], wenchang: [19.6, 'Wenchang'], baikonur: [45.9, 'Baikonur'], palmachim: [31.9, 'Palmachim Airbase'] };
  const L = (site, orbit, mission = '', rocket = '') => ({ lat: at[site][0], site: at[site][1], orbit, mission, rocket });
  it.each([
    ['Starship from Kennedy', L('kennedy', 'LEO', 'Starlink Group 30-1', 'Starship'), 101], ['sun-synchronous from Kourou', L('kourou', 'SSO'), 352], ['from Vostochny', L('vostochny', 'SSO'), 348], ['from Vandenberg', L('van', 'SSO'), 189],
    ['Galileo from Kourou', L('kourou', 'MEO', 'Galileo L15'), 34], ['GPS from the Cape', L('cape', 'MEO', 'GPS III SV10'), 41], ['Starlink 6-90 from the Cape', L('cape', 'LEO', 'Starlink Group 6-90'), 124], ['Starlink 10-20 from the Cape', L('cape', 'LEO', 'Starlink Group 10-20'), 43],
    ['Starlink 17-3 from Vandenberg', L('van', 'LEO', 'Starlink Group 17-3'), 189], ['Starlink 15-21 from Vandenberg', L('van', 'LEO', 'Starlink Group 15-21'), 155], ['Amazon Leo from the Cape', L('cape', 'LEO', 'Amazon Leo (LA-08)'), 45], ['Shenzhou from Jiuquan', L('jiuquan', 'LEO', 'Shenzhou 24'), 83],
    ['Tianzhou from Wenchang', L('wenchang', 'LEO', 'Tianzhou 10'), 127], ['a transfer orbit from Baikonur', L('baikonur', 'GTO'), 63], ['a transfer orbit from Vandenberg', L('van', 'GTO', 'NROL-91'), 155], ['Palmachim', L('palmachim', 'LEO', 'Ofek 20'), 292],
  ])('%s', (_, l, want) => { expect(Math.abs(az(l) - want)).toBeLessThan(2); });
  it('keeps the old corridor for a suborbital Starship', () => { expect(orbitGuess({ ...FLIGHT16, orbit: 'Sub' })).toMatchObject({ inc: 26.4, south: false }); });
  it('reads an inclination from the description, but no names from it', () => {
    const l = L('cape', 'LEO', 'X'); expect(orbitGuess({ ...l, missionDesc: 'To an orbit with an inclination of 45 degrees.' }).inc).toBe(45);
    expect(orbitGuess({ ...l, missionDesc: 'A rival to Starlink and the ISS.' })).toEqual(orbitGuess(l));
  });
  it('uses a measured 30.4 inclination for Flight 16 and still leaves south-east', () => {
    const f = { ...FLIGHT16, incMeasured: 30.4 };
    const g = orbitGuess(f);
    expect(g).toEqual({ inc: 30.4, south: true, why: 'measured orbit', measured: true });
    const a = az(f);
    expect(a).toBeGreaterThan(95);
    expect(a).toBeLessThan(135);
    const p = launchPath(f);
    expect(p.inc).toBe(30.4);
    expect(p.measured).toBe(true);
    expect(p.why).toBe('measured orbit');
    expect(p.hI).toBe(275);
  });
  it('keeps the estimate when incMeasured is missing or below the pad latitude', () => {
    const est = orbitGuess(FLIGHT16);
    expect(est.measured).toBeUndefined();
    expect(launchPath(FLIGHT16).measured).toBe(false);
    expect(orbitGuess({ ...FLIGHT16, incMeasured: 20 })).toEqual(est);
    const sso = orbitGuess({ ...L('van', 'SSO'), incMeasured: 97.4 });
    expect(sso).toEqual({ inc: 97.4, south: true, why: 'measured orbit', measured: true });
  });
});
