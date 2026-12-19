// The data job's packer: what every launch record in the app is made from.
import { describe, it, expect } from 'vitest';
import { dur, familiesOf, packLaunch, updateHistory, slips } from '../src/launch/pack.mjs';

describe('dur (ISO 8601 durations)', () => {
  it('reads days, hours, minutes and seconds', () => {
    expect(dur('P1DT2H3M4S')).toBe(86400 + 7200 + 180 + 4);
    expect(dur('PT38M')).toBe(38 * 60);
    expect(dur('P0D')).toBe(0);
  });
  it('keeps the sign (timeline events before T-0)', () => expect(dur('-PT1H30M')).toBe(-5400));
  it('refuses what is not a duration', () => {
    for (const x of [null, undefined, '', '1 day', 'P', 'PT', 42]) expect(dur(x)).toBeNull();
  });
});

describe('familiesOf', () => {
  it('puts a NASA crew flight on a Falcon 9 in SpaceX, NASA and Crewed', () => {
    const f = familiesOf({ provider: 'SpaceX', rocket: 'Falcon 9', customers: ['National Aeronautics and Space Administration'], crewed: true });
    expect(f).toEqual(expect.arrayContaining(['spacex', 'nasa', 'crewed']));
    expect(f).not.toContain('other');
  });
  it('knows Starship by its rocket', () => expect(familiesOf({ provider: 'SpaceX', rocket: 'Starship' })).toContain('starship'));
  it('files Chinese providers under China', () => expect(familiesOf({ provider: 'LandSpace', providerCountry: 'CN' })).toContain('china'));
  it('falls back to Others', () => expect(familiesOf({ provider: 'Somebody New' })).toEqual(['other']));
});

const LL2 = {
  id: 'a1b2c3', name: 'Falcon 9 Block 5 | Starlink Group 15-21', net: '2026-12-20T20:45:00Z',
  net_precision: { abbrev: 'SEC', name: 'Second' }, status: { abbrev: 'Go', name: 'Go for Launch' },
  window_start: '2026-12-20T20:45:00Z', window_end: '2026-12-21T00:45:00Z',
  launch_service_provider: { name: 'SpaceX', abbrev: 'SpX', country: [{ alpha_2_code: 'US' }] },
  rocket: { configuration: { name: 'Falcon 9', full_name: 'Falcon 9 Block 5', reusable: true }, launcher_stage: [{ launcher: { serial_number: 'B1080', flights: 22 }, landing: { attempt: true, success: null, landing_location: { name: 'A Shortfall of Gravitas', abbrev: 'ASOG' } } }] },
  mission: { name: 'Starlink Group 15-21', type: 'Communications', orbit: { abbrev: 'LEO', name: 'Low Earth Orbit' }, description: 'x'.repeat(900) },
  pad: { name: 'Space Launch Complex 40', latitude: '28.56', longitude: '-80.58', location: { name: 'Cape Canaveral SFS, FL, USA', timezone_name: 'America/New_York' } },
  timeline: [{ relative_time: 'PT2M30S', type: { abbrev: 'MECO', description: 'Main engine cutoff' } }, { relative_time: '-PT38M', type: { abbrev: 'Prop', description: 'Propellant loading' } }],
};

describe('packLaunch', () => {
  const p = packLaunch(LL2);
  it('keeps the essentials the app keys on', () => {
    expect(p).toMatchObject({ id: 'a1b2c3', net: LL2.net, prec: 'SEC', status: 'Go', provider: 'SpaceX', rocket: 'Falcon 9', orbit: 'LEO', lat: 28.56, lon: -80.58, tz: 'America/New_York', providerCountry: 'US' });
  });
  it('clips long descriptions', () => expect(p.missionDesc.length).toBeLessThanOrEqual(700));
  it('sorts the timeline by time, in seconds', () => expect(p.timeline.map(e => e[0])).toEqual([-2280, 150]));
  it('keeps the booster and its landing', () => expect(p.boosters[0]).toMatchObject({ serial: 'B1080', landing: { attempt: true, whereAbbr: 'ASOG' } }));
  it('tolerates a list-mode record with most fields missing', () => {
    const q = packLaunch({ id: 'x', name: 'Mystery', net: '2027-01-01T00:00:00Z' });
    expect(q).toMatchObject({ id: 'x', rocket: null, boosters: [], timeline: [], crew: [], families: ['other'] });
  });
});

describe('launch history', () => {
  const a = { id: 'L', net: '2026-12-20T20:00:00Z', prec: 'HR', status: 'TBC' };
  it('adds an entry only when the time, precision or status changes', () => {
    let h = updateHistory({}, [a], '2026-12-18T00:00:00Z');
    h = updateHistory(h, [a], '2026-12-18T01:00:00Z');
    expect(h.L.seen).toHaveLength(1);
    h = updateHistory(h, [{ ...a, prec: 'SEC' }], '2026-12-18T02:00:00Z');
    h = updateHistory(h, [{ ...a, prec: 'SEC', net: '2026-12-20T22:00:00Z' }], '2026-12-18T03:00:00Z');
    expect(h.L.seen).toHaveLength(3);
    expect(slips(h.L)).toBe(1);   // the precision tightening is not a move
  });
  it('forgets launches unseen for 60 days', () => {
    const h = updateHistory({ old: { first: '2026-01-01T00:00:00Z', seen: [], lastSeen: '2026-01-01T00:00:00Z' } }, [], '2026-12-18T00:00:00Z');
    expect(h.old).toBeUndefined();
  });
});
