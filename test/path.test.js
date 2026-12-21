import { describe, it, expect } from 'vitest';
import { orbitGuess, launchPath } from '../src/launch/path.js';

const R_E = 6371;
const D = Math.PI / 180;

function toLatLon(p) {
  const r = Math.hypot(p[0], p[1], p[2]);
  return [Math.asin(p[2] / r) / D, Math.atan2(p[1], p[0]) / D];
}

function greatCircleKm(lat1, lon1, lat2, lon2) {
  const p1 = lat1 * D, p2 = lat2 * D, dp = (lat2 - lat1) * D, dl = (lon2 - lon1) * D;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * R_E * Math.asin(Math.min(1, Math.sqrt(a)));
}

function azimuthDeg(l) {
  const g = orbitGuess(l);
  let sa = Math.cos(g.inc * D) / Math.cos((l.lat || 0) * D);
  sa = Math.max(-1, Math.min(1, sa));
  const az = g.south ? Math.PI - Math.asin(sa) : Math.asin(sa);
  return ((az / D) % 360 + 360) % 360;
}

function angDiff(a, b) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

describe('launch flight paths (orbitGuess and launchPath)', () => {
  it('places Starship Flight 16 within 350 km of measured webcast positions and at 265-285 km height', () => {
    const flight16 = {
      rocket: 'Starship',
      site: 'SpaceX Starbase, TX, USA',
      lat: 25.99677,
      lon: -97.15799,
      orbit: 'LEO',
      mission: 'Starship Flight 16',
      missionDesc: 'Starship orbital test flight cruising approximately 275 km above Earth.',
      timeline: [
        [0, 'Liftoff'],
        [58, 'Max-Q'],
        [138, 'MECO'],
        [140, 'Stage 2 Separation'],
        [389, 'Stage 1 Landing'],
        [488, 'SECO-1'],
        [1556, 'Orbital Insertion Burn Start'],
        [1576, 'Orbital Insertion Burn End'],
        [2087, 'Payload Deployment Sequence Start'],
        [4510, 'Payload Deployment Sequence End'],
        [5256, 'Starship Return Check'],
        [80400, 'Atmospheric Entry'],
        [81129, 'Ship Catch'],
      ],
    };

    const P = launchPath(flight16);
    expect(P).toBeTruthy();
    expect(P.hI).toBe(275);

    const samples = [
      { t: 1479, lat: -9.0, lon: -29.8 },
      { t: 1919, lat: -22.3, lon: -4.9 },
      { t: 2051, lat: -24.8, lon: 4.0 },
      { t: 2628, lat: -29.8, lon: 45.0 },
    ];

    for (const s of samples) {
      const pt = P.at(s.t);
      const [lat, lon] = toLatLon(pt.p);
      const errKm = greatCircleKm(lat, lon, s.lat, s.lon);
      expect(errKm, `t=${s.t} (${lat.toFixed(2)}, ${lon.toFixed(2)}) vs (${s.lat}, ${s.lon})`).toBeLessThanOrEqual(350);
      expect(pt.h, `height at t=${s.t}`).toBeGreaterThanOrEqual(265);
      expect(pt.h, `height at t=${s.t}`).toBeLessThanOrEqual(285);
    }
  });

  it('keeps suborbital Starship from Starbase at 26.4 deg north-of-east and 180 km parking height', () => {
    const sub = {
      rocket: 'Starship',
      site: 'SpaceX Starbase, TX, USA',
      lat: 25.99677,
      lon: -97.15799,
      orbit: 'Sub',
      mission: 'Starship Flight Test',
      timeline: [[0, 'Liftoff'], [520, 'SECO-1']],
    };
    const g = orbitGuess(sub);
    expect(g.inc).toBe(26.4);
    expect(g.south).toBe(false);
    expect(launchPath(sub).hI).toBe(180);
  });

  it('produces launch azimuths within 2 degrees of expected corridors across fleets and sites', () => {
    const cases = [
      ['Starship from Kennedy', { rocket: 'Starship', site: 'Kennedy Space Center, FL, USA', lat: 28.608, orbit: 'LEO', mission: 'Starship Orbital' }, 101],
      ['SSO from Kourou', { rocket: 'Vega-C', site: 'Guiana Space Centre, Kourou', lat: 5.239, orbit: 'SSO', mission: 'Earth Observer' }, 352],
      ['SSO from Vostochny', { rocket: 'Soyuz 2.1b', site: 'Vostochny Cosmodrome', lat: 51.884, orbit: 'SSO', mission: 'Meteor-M' }, 348],
      ['SSO from Vandenberg', { rocket: 'Falcon 9', site: 'Vandenberg SFB, CA, USA', lat: 34.632, orbit: 'SSO', mission: 'Transporter' }, 189],
      ['Galileo from Kourou', { rocket: 'Ariane 6', site: 'Guiana Space Centre, Kourou', lat: 5.239, orbit: 'MEO', mission: 'Galileo L14' }, 34],
      ['GPS from the Cape', { rocket: 'Falcon 9', site: 'Cape Canaveral SFS, FL, USA', lat: 28.562, orbit: 'MEO', mission: 'GPS III SV09' }, 41],
      ['Starlink Group 6-90 from the Cape', { rocket: 'Falcon 9', site: 'Cape Canaveral SFS, FL, USA', lat: 28.562, orbit: 'LEO', mission: 'Starlink Group 6-90' }, 124],
      ['Starlink Group 10-20 from the Cape', { rocket: 'Falcon 9', site: 'Cape Canaveral SFS, FL, USA', lat: 28.562, orbit: 'LEO', mission: 'Starlink Group 10-20' }, 43],
      ['Starlink Group 17-3 from Vandenberg', { rocket: 'Falcon 9', site: 'Vandenberg SFB, CA, USA', lat: 34.632, orbit: 'LEO', mission: 'Starlink Group 17-3' }, 189],
      ['Starlink Group 15-21 from Vandenberg', { rocket: 'Falcon 9', site: 'Vandenberg SFB, CA, USA', lat: 34.632, orbit: 'LEO', mission: 'Starlink Group 15-21' }, 155],
      ['Amazon Leo from the Cape', { rocket: 'Atlas V', site: 'Cape Canaveral SFS, FL, USA', lat: 28.562, orbit: 'LEO', mission: 'Amazon Leo LA-01' }, 45],
      ['Shenzhou from Jiuquan', { rocket: 'Long March 2F/G', site: 'Jiuquan Satellite Launch Center', lat: 40.958, orbit: 'LEO', mission: 'Shenzhou 22' }, 83],
      ['Tianzhou from Wenchang', { rocket: 'Long March 7', site: 'Wenchang Space Launch Site', lat: 19.614, orbit: 'LEO', mission: 'Tianzhou 10' }, 127],
      ['GTO from Baikonur', { rocket: 'Proton-M', site: 'Baikonur Cosmodrome', lat: 45.965, orbit: 'GTO', mission: 'Comms Sat' }, 63],
      ['GTO from Vandenberg', { rocket: 'Falcon 9', site: 'Vandenberg SFB, CA, USA', lat: 34.632, orbit: 'GTO', mission: 'Comms Sat' }, 155],
      ['Palmachim', { rocket: 'Shavit-2', site: 'Palmachim Airbase, Israel', lat: 31.885, orbit: 'LEO', mission: 'Ofek' }, 292],
    ];

    for (const [label, launch, expectedAz] of cases) {
      const actualAz = azimuthDeg(launch);
      expect(angDiff(actualAz, expectedAz), `${label}: got ${actualAz.toFixed(2)} deg, expected ${expectedAz} deg`).toBeLessThanOrEqual(2);
    }
  });

  it('ignores rival/craft names in missionDesc and honours a stated inclination', () => {
    const base = {
      rocket: 'Falcon 9',
      site: 'Cape Canaveral SFS, FL, USA',
      lat: 28.562,
      orbit: 'LEO',
      mission: 'Commercial Comms 1',
    };
    const plain = orbitGuess(base);
    const withRivals = orbitGuess({
      ...base,
      missionDesc: 'A rival to Starlink, also carrying a small test payload for the ISS community.',
    });
    expect(withRivals).toEqual(plain);
    expect(withRivals.why).toBe('due east');

    const stated = orbitGuess({
      ...base,
      missionDesc: 'The spacecraft will be deployed into an orbit with an inclination of 45 degrees.',
    });
    expect(stated.inc).toBe(45);
    expect(stated.why).toBe('as stated for the mission');
  });
});
