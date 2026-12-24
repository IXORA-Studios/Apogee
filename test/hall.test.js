// @vitest-environment happy-dom
// Pure rocket-hall presentation helper: lines, facts, seams, and ordering across time zones and launch states.
import { describe, it, expect, vi } from 'vitest';
import { hallStops } from '../src/explore/hall.js';

const NOW = Date.parse('2026-12-24T12:00:00Z');
const BERLIN = { timeZone: 'Europe/Berlin' };
const LA = { timeZone: 'America/Los_Angeles' };

const mkFam = (id, name, members) => ({ id, name, co: [], members });
const mkMem = (id, name, extra = {}) => ({
  id, name, first: 2010, last: '2026-12-21T12:00:00Z', n: 50, names: [name], h: 70, ...extra,
});
const mkLaunch = (id, rocket, net, prec = 'MIN', status = 'Go', extra = {}) => ({
  id, name: `${rocket} | Mission`, rocket, net, prec, status, ...extra,
});

describe('hallStops', () => {
  it('formats every upcoming and past line correctly in Europe/Berlin and America/Los_Angeles', () => {
    const families = [
      mkFam('falcon', 'Falcon', [
        mkMem('falcon-1', 'Falcon 1', { first: 2006, last: '2009-07-14T03:35:00Z', n: 5, h: 21.3 }),
        mkMem('falcon-9', 'Falcon 9', { first: 2010, last: '2026-12-21T23:30:00Z', n: 1234, h: 69.8 }),
        mkMem('falcon-heavy', 'Falcon Heavy', { first: 2018, last: '2026-10-14T16:00:00Z', n: 14, h: 70 }),
      ]),
      mkFam('electron', 'Electron', [mkMem('electron', 'Electron', { first: 2017, last: '2026-12-21T12:00:00Z', n: 104, h: 18 })]),
      mkFam('ariane', 'Ariane', [mkMem('ariane-6', 'Ariane 6', { first: 2024, last: '2026-11-01T12:00:00Z', n: 10, h: 63 })]),
      mkFam('vulcan', 'Vulcan', [mkMem('vulcan', 'Vulcan', { first: 2024, last: '2026-09-01T12:00:00Z', n: 5, h: 61.6 })]),
      mkFam('new-glenn', 'New Glenn', [mkMem('new-glenn', 'New Glenn', { first: 2025, last: '2026-06-01T12:00:00Z', n: 3, h: 98 })]),
      mkFam('starship', 'Starship', [mkMem('starship', 'Starship', { first: 2023, last: '2026-12-21T12:00:00Z', n: 16, h: 123 })]),
      mkFam('h-series', 'H series', [mkMem('h3', 'H3', { first: 2023, last: '2026-08-01T12:00:00Z', n: 10, h: 63 })]),
      mkFam('pslv', 'PSLV', [mkMem('pslv', 'PSLV', { first: 2001, last: '2026-12-21T23:30:00Z', n: 59, h: 44 })]),
    ];
    const launches = [
      // Timed MIN: 2026-12-28 01:48 UTC = Mon 28 Dec 02:48 Berlin / Sun 27 Dec 17:48 LA
      mkLaunch('l1', 'Falcon 9 Block 5', '2026-12-28T01:48:00Z', 'MIN', 'Go'),
      mkLaunch('l1b', 'Falcon 9 v1.1', '2026-12-30T10:00:00Z', 'MIN', 'Go'), // later launch of same member: soonest wins
      // Timed HR: 2026-12-28 01:00 UTC = Mon 28 Dec 02:00 Berlin / Sun 27 Dec 17:00 LA
      mkLaunch('l2', 'Electron', '2026-12-28T01:00:00Z', 'HR', 'TBC'),
      // Known to the day
      mkLaunch('l3', 'Ariane 62', '2026-12-28T00:00:00Z', 'DAY', 'TBC'),
      // Known to the month: next month (January 2027 seen on 24 Dec 2026 -> no year)
      mkLaunch('l4', 'Vulcan VC4S', '2027-01-01T00:00:00Z', 'MON', 'TBD'),
      // Known to the month: further ahead (March 2027 seen on 24 Dec 2026 -> includes year)
      mkLaunch('l5', 'New Glenn', '2027-03-01T00:00:00Z', 'M', 'TBD'),
      // Vaguer date (quarter)
      mkLaunch('l6', 'H3-22', '2027-04-01T00:00:00Z', 'Q2', 'TBD'),
      // In Flight
      mkLaunch('l7', 'Starship', '2026-12-24T11:55:00Z', 'MIN', 'In Flight'),
      // Never flown: timed, day, month, and vague
      mkLaunch('l8', 'Terran R', '2026-12-28T01:48:00Z', 'MIN', 'TBC'),
      mkLaunch('l9', 'Neutron', '2027-01-01T00:00:00Z', 'DAY', 'TBD'),
      mkLaunch('l10', 'Maia', '2027-01-01T00:00:00Z', 'MON', 'TBD'),
      mkLaunch('l11', 'Nova', '2027-03-01T00:00:00Z', 'M', 'TBD'),
      mkLaunch('l12', 'Miura 5', '2027-07-01T00:00:00Z', 'Q3', 'TBD'),
    ];

    const berlin = new Map(hallStops(families, launches, NOW, BERLIN).map(s => [s.id, s]));
    const la = new Map(hallStops(families, launches, NOW, LA).map(s => [s.id, s]));

    // Minute precision
    expect(berlin.get('falcon').members.find(m => m.id === 'falcon-9').line).toBe('Flies again Monday 28 December, 02:48');
    expect(la.get('falcon').members.find(m => m.id === 'falcon-9').line).toBe('Flies again Sunday 27 December, 17:48');
    expect(berlin.get('falcon').members.find(m => m.id === 'falcon-9').seam).toBe('go');

    // Hour precision
    expect(berlin.get('electron').members[0].line).toBe('Flies again Monday 28 December, 02:00');
    expect(la.get('electron').members[0].line).toBe('Flies again Sunday 27 December, 17:00');
    expect(berlin.get('electron').members[0].seam).toBe('');

    // Day precision
    expect(berlin.get('ariane').members[0].line).toBe('Flies again Monday 28 December');
    expect(la.get('ariane').members[0].line).toBe('Flies again Monday 28 December');

    // Month precision (next month vs later year)
    expect(berlin.get('vulcan').members[0].line).toBe('Flies again in January');
    expect(la.get('vulcan').members[0].line).toBe('Flies again in January');
    expect(berlin.get('new-glenn').members[0].line).toBe('Flies again in March 2027');
    expect(la.get('new-glenn').members[0].line).toBe('Flies again in March 2027');

    // Vaguer date
    expect(berlin.get('h-series').members[0].line).toBe('No date yet');
    expect(la.get('h-series').members[0].line).toBe('No date yet');

    // In Flight
    expect(berlin.get('starship').members[0].line).toBe('In flight');
    expect(berlin.get('starship').members[0].seam).toBe('live');

    // Never flown variants
    expect(berlin.get('terran-r').members[0].line).toBe('First flight Monday 28 December, 02:48');
    expect(la.get('terran-r').members[0].line).toBe('First flight Sunday 27 December, 17:48');
    expect(berlin.get('neutron').members[0].line).toBe('First flight Friday 1 January');
    expect(la.get('neutron').members[0].line).toBe('First flight Friday 1 January');
    expect(berlin.get('maia').members[0].line).toBe('First flight in January');
    expect(la.get('maia').members[0].line).toBe('First flight in January');
    expect(berlin.get('nova').members[0].line).toBe('First flight in March 2027');
    expect(berlin.get('miura-5').members[0].line).toBe('Not flown yet');
    expect(la.get('miura-5').members[0].line).toBe('Not flown yet');

    // No launch planned: this year (crosses midnight UTC -> 22 Dec Berlin, 21 Dec LA) and earlier year
    expect(berlin.get('pslv').members[0].line).toBe('Last flew on 22 December');
    expect(la.get('pslv').members[0].line).toBe('Last flew on 21 December');
    expect(berlin.get('falcon').members.find(m => m.id === 'falcon-1').line).toBe('Last flew in July 2009');
    expect(la.get('falcon').members.find(m => m.id === 'falcon-1').line).toBe('Last flew in July 2009');
  });

  it('handles a 1 January launch seen on 24 December (timed, day, and month precisions)', () => {
    const families = [
      mkFam('falcon', 'Falcon', [mkMem('falcon-9', 'Falcon 9')]),
      mkFam('electron', 'Electron', [mkMem('electron', 'Electron')]),
      mkFam('vulcan', 'Vulcan', [mkMem('vulcan', 'Vulcan')]),
    ];
    const launches = [
      mkLaunch('jan-min', 'Falcon 9 Block 5', '2027-01-01T01:30:00Z', 'MIN', 'Go'),
      mkLaunch('jan-day', 'Electron', '2027-01-01T00:00:00Z', 'DAY', 'TBC'),
      mkLaunch('jan-mon', 'Vulcan VC4S', '2027-01-01T00:00:00Z', 'M', 'TBD'),
    ];
    const b = new Map(hallStops(families, launches, NOW, BERLIN).map(s => [s.id, s]));
    const l = new Map(hallStops(families, launches, NOW, LA).map(s => [s.id, s]));

    expect(b.get('falcon').members[0].line).toBe('Flies again Friday 1 January, 02:30');
    expect(l.get('falcon').members[0].line).toBe('Flies again Thursday 31 December, 17:30');
    expect(b.get('electron').members[0].line).toBe('Flies again Friday 1 January');
    expect(l.get('electron').members[0].line).toBe('Flies again Friday 1 January');
    expect(b.get('vulcan').members[0].line).toBe('Flies again in January');
    expect(l.get('vulcan').members[0].line).toBe('Flies again in January');
  });

  it('omits unknown facts (such as a missing height), formats thousands separators and rounded height, and orders a three-member family oldest-first', () => {
    const families = [
      mkFam('falcon', 'Falcon', [
        // Deliberately unsorted input to verify oldest-first ordering
        mkMem('falcon-heavy', 'Falcon Heavy', { first: 2018, last: '2025-10-14T16:00:00Z', n: 14, h: 70 }),
        mkMem('falcon-1', 'Falcon 1', { first: 2006, last: '2009-07-14T03:35:00Z', n: 5, h: undefined }),
        mkMem('falcon-9', 'Falcon 9', { first: 2010, last: '2026-12-21T12:00:00Z', n: 1234, h: 69.6 }),
      ]),
    ];
    const launches = [
      mkLaunch('fh-next', 'Falcon Heavy', '2026-12-29T12:00:00Z', 'MIN', 'Go'),
    ];
    const stops = hallStops(families, launches, NOW, BERLIN);
    expect(stops).toHaveLength(1);
    expect(stops[0].openOn).toBe('falcon-heavy');
    expect(stops[0].members.map(m => m.id)).toEqual(['falcon-1', 'falcon-9', 'falcon-heavy']);

    // Member without a height: omits Height fact and sets height to null
    const f1 = stops[0].members[0];
    expect(f1.height).toBeNull();
    expect(f1.facts).toEqual([['Launches', '5'], ['Since', '2006']]);

    // Member with >999 launches and fractional height: formatted with commas and rounded metres
    const f9 = stops[0].members[1];
    expect(f9.height).toBe(69.6);
    expect(f9.facts).toEqual([['Launches', '1,234'], ['Since', '2010'], ['Height', '70 m']]);
    expect(f9.line).toBe('Last flew on 21 December');
    expect(f9.seam).toBe('');

    const fh = stops[0].members[2];
    expect(fh.line).toBe('Flies again Tuesday 29 December, 13:00');
    expect(fh.seam).toBe('go');
  });

  it('uses Launches statusOf() words and hold seam for Hold and Recycled launches', async () => {
    vi.resetModules();
    const now = Date.parse('2026-12-24T12:00:00Z');
    const holdL = mkLaunch('h1', 'Long March 4B', '2026-12-24T11:55:00Z', 'MIN', 'Hold');
    const recL = mkLaunch('r1', 'Starship', '2026-12-24T15:00:00Z', 'MIN', 'TBC');
    const hist = {
      v: 1,
      updated: '2026-12-24T11:50:00Z',
      r1: {
        first: '2026-12-24T12:00:00Z',
        seen: [
          ['2026-12-24T11:00:00Z', '2026-12-24T12:00:00Z', 'MIN', 'Go'],
          ['2026-12-24T11:45:00Z', '2026-12-24T15:00:00Z', 'MIN', 'TBC'],
        ],
        lastSeen: '2026-12-24T11:50:00Z',
        seq: 1,
      },
    };
    const origFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async u => ({
      ok: true,
      status: 200,
      json: async () => (/history/.test(u) ? hist : /cal\//.test(u) ? { feeds: [] } : { at: '2026-12-24T11:50:00Z', launches: [holdL, recL], recent: [] }),
    }));
    try {
      const sky = await import('../src/sky/launches');
      await sky.loadLaunches();
      const { hallStops: freshHallStops } = await import('../src/explore/hall.js');
      const families = [
        mkFam('long-march', 'Long March', [mkMem('long-march-4b', 'Long March 4B', { first: 2000, n: 59, h: 44.1 })]),
        mkFam('starship', 'Starship', [mkMem('starship', 'Starship', { first: 2023, n: 16, h: 123 })]),
      ];
      const stops = freshHallStops(families, [holdL, recL], now, BERLIN);
      const lm = stops.find(s => s.id === 'long-march').members[0];
      const ss = stops.find(s => s.id === 'starship').members[0];
      expect(lm.line).toBe('Hold');
      expect(lm.seam).toBe('hold');
      expect(ss.line).toBe('Recycled');
      expect(ss.seam).toBe('hold');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('maps seams distinctly: Go next week is go, Go in the final hour and In Flight are live', () => {
    const families = [
      mkFam('falcon', 'Falcon', [mkMem('falcon-9', 'Falcon 9')]),
      mkFam('electron', 'Electron', [mkMem('electron', 'Electron')]),
      mkFam('starship', 'Starship', [mkMem('starship', 'Starship')]),
      mkFam('vulcan', 'Vulcan', [mkMem('vulcan', 'Vulcan')]),
    ];
    const launches = [
      mkLaunch('go-next-week', 'Falcon 9 Block 5', '2026-12-31T12:00:00Z', 'MIN', 'Go'),
      mkLaunch('go-final-hr', 'Electron', '2026-12-24T12:30:00Z', 'MIN', 'Go'),
      mkLaunch('in-flight', 'Starship', '2026-12-24T11:55:00Z', 'MIN', 'In Flight'),
      mkLaunch('tbc-later', 'Vulcan VC4S', '2026-12-30T12:00:00Z', 'MIN', 'TBC'),
    ];
    const stops = new Map(hallStops(families, launches, NOW, BERLIN).map(s => [s.id, s]));
    expect(stops.get('falcon').members[0].seam).toBe('go');
    expect(stops.get('electron').members[0].seam).toBe('live');
    expect(stops.get('starship').members[0].seam).toBe('live');
    expect(stops.get('vulcan').members[0].seam).toBe('');
  });

  it('handles an empty launch list cleanly', () => {
    const families = [
      mkFam('ariane', 'Ariane', [
        mkMem('ariane-5', 'Ariane 5', { first: 2000, last: '2023-07-05T22:00:00Z', n: 113, h: 53 }),
        mkMem('ariane-6', 'Ariane 6', { first: 2024, last: '2026-12-21T12:00:00Z', n: 10, h: 63 }),
      ]),
      mkFam('falcon', 'Falcon', [
        mkMem('falcon-9', 'Falcon 9', { first: 2010, last: '2026-12-22T12:00:00Z', n: 715, h: 70 }),
      ]),
    ];
    const stops = hallStops(families, [], NOW, BERLIN);
    expect(stops.map(s => s.id)).toEqual(['falcon', 'ariane']);
    expect(stops[0].openOn).toBe('falcon-9');
    expect(stops[0].members[0].line).toBe('Last flew on 22 December');
    expect(stops[0].members[0].seam).toBe('');
    expect(stops[1].openOn).toBe('ariane-6');
    expect(stops[1].members[0].line).toBe('Last flew in July 2023');
    expect(stops[1].members[1].line).toBe('Last flew on 21 December');
  });
});
