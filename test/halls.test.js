// @vitest-environment happy-dom
// Pure Explore hall helpers for Stations, Missions & science, and Makers.
import { describe, it, expect } from 'vitest';
import {
  stationStops,
  missionStops,
  makerStops,
  stationDetails,
  missionDetails,
  makerDetails,
  COUNTRY_TO_REGION,
} from '../src/explore/halls.js';
import { STATIONS, MISSIONS, COMPANIES, VEHICLES } from '../src/explore/catalog.js';

const NOW = Date.parse('2026-12-24T12:00:00Z');
const BERLIN = { timeZone: 'Europe/Berlin' };

describe('stationStops', () => {
  it('groups stations into Crewed now, On the way, and Retired with expected lines, ordering, openOn, seam, and facts', () => {
    const stops = stationStops(STATIONS, NOW);
    expect(stops.map(s => s.name)).toEqual(['Crewed now', 'On the way', 'Retired']);

    // Crewed now: oldest first, opens on first (ISS), seam 'live'
    const crewed = stops[0];
    expect(crewed.openOn).toBe('iss');
    expect(crewed.members.map(m => m.id)).toEqual(['iss', 'tiangong']);
    expect(crewed.members[0].line).toBe('Crewed since November 2000');
    expect(crewed.members[0].seam).toBe('live');
    expect(crewed.members[0].facts).toEqual([
      ['Inclination', '51.64°'],
      ['Height', '≈ 420 km'],
      ['Once round', '92.9 min'],
    ]);
    expect(crewed.members[1].line).toBe('In orbit since 2021');
    expect(crewed.members[1].seam).toBe('live');

    // On the way: oldest first, opens on first (Haven-1), handles Q1, NET, Late 2020s, and unscheduled
    const coming = stops[1];
    expect(coming.openOn).toBe('haven-1');
    expect(coming.members.map(m => m.id)).toEqual(['haven-1', 'axiom-station', 'haven-2', 'starlab', 'orbital-reef']);
    expect(coming.members.find(m => m.id === 'haven-1').line).toBe('Not before early 2027');
    expect(coming.members.find(m => m.id === 'axiom-station').line).toBe('Not before 2027');
    expect(coming.members.find(m => m.id === 'haven-2').line).toBe('Late in the 2020s');
    expect(coming.members.find(m => m.id === 'orbital-reef').line).toBe('No date yet');
    expect(coming.members.every(m => m.seam === '')).toBe(true);

    // Retired: oldest first, opens on last (Tiangong-2)
    const retired = stops[2];
    expect(retired.openOn).toBe('tiangong-2');
    expect(retired.members.map(m => m.id)).toEqual(['skylab', 'salyut-7', 'mir', 'tiangong-1', 'tiangong-2']);
    expect(retired.members.find(m => m.id === 'mir').line).toBe('In orbit from 1986 to 2001');
    expect(retired.members.every(m => m.seam === '')).toBe(true);
  });

  it('handles a station without a date and leaves out empty stops', () => {
    const custom = [
      { id: 'undated', name: 'Undated Station', status: 'coming', from: 2032, facts: [['Crew', '2', '']] },
    ];
    const stops = stationStops(custom, NOW);
    expect(stops).toHaveLength(1);
    expect(stops[0].name).toBe('On the way');
    expect(stops[0].openOn).toBe('undated');
    expect(stops[0].members[0].line).toBe('No date yet');
    expect(stops[0].members[0].facts).toEqual([['Crew', '2']]);
  });
});

describe('missionStops', () => {
  it('groups missions in catalogue order, sorts by launch date, opens Voyager 1 for Deep space, and formats every line type', () => {
    const stops = missionStops(MISSIONS, NOW);
    expect(stops.map(s => s.name)).toEqual([
      'Artemis',
      'Constellations',
      'Deep space',
      'Mars',
      'Observatories',
      'Earth & Sun',
    ]);

    // Deep space opens on Voyager 1 even though Europa Clipper launched later
    const deep = stops.find(s => s.name === 'Deep space');
    expect(deep.openOn).toBe('voyager-1');
    expect(deep.members[0].id).toBe('voyager-2');
    expect(deep.members[1].id).toBe('voyager-1');
    expect(deep.members[deep.members.length - 1].id).toBe('europa-clipper');
    expect(deep.members.find(m => m.id === 'voyager-1').line).toBe('Left in September 1977');

    // Mars: landed fact gives "On Mars since ...", orbiters give "Left in ...", opens on latest (Perseverance)
    const mars = stops.find(s => s.name === 'Mars');
    expect(mars.openOn).toBe('perseverance');
    expect(mars.members.find(m => m.id === 'perseverance').line).toBe('On Mars since February 2021');
    expect(mars.members.find(m => m.id === 'curiosity').line).toBe('On Mars since August 2012');
    expect(mars.members.find(m => m.id === 'mars-odyssey').line).toBe('Left in April 2001');

    // Observatories: Earth-orbiting craft gives "In orbit since April 1990", opens on latest (JWST)
    const obs = stops.find(s => s.name === 'Observatories');
    expect(obs.openOn).toBe('jwst');
    expect(obs.members.find(m => m.id === 'hubble').line).toBe('In orbit since April 1990');
    expect(obs.members.find(m => m.id === 'jwst').line).toBe('Left in December 2021');

    // Fallbacks to `where` when no launch date is given (never guesses)
    const artemis = stops.find(s => s.name === 'Artemis');
    expect(artemis.members[0].line).toBe('The Moon');
    const cons = stops.find(s => s.name === 'Constellations');
    expect(cons.openOn).toBe('starlink');
    expect(cons.members.map(m => m.line)).toEqual(['Low Earth orbit', 'Low Earth orbit', 'Low Earth orbit']);

    // Every mission stop has empty seam and at most 3 facts
    for (const st of stops) {
      for (const m of st.members) {
        expect(m.seam).toBe('');
        expect(m.facts.length).toBeLessThanOrEqual(3);
      }
    }
  });

  it('falls back to where when a launched mission has an unrecognized destination (never guesses)', () => {
    const stops = missionStops([
      { id: 'x1', name: 'CisProbe', group: 'Test', launched: '2026-05-01', where: 'Distant retrograde orbit', facts: [] },
    ], NOW);
    expect(stops[0].members[0].line).toBe('Distant retrograde orbit');
  });
});

describe('makerStops', () => {
  const families = [
    {
      id: 'falcon', name: 'Falcon', co: ['spacex'],
      members: [
        { id: 'falcon-9', name: 'Falcon 9', first: 2010, last: '2026-12-20T10:00:00Z', n: 715, names: ['Falcon 9'], h: 70 },
        { id: 'falcon-1', name: 'Falcon 1', first: 2006, last: '2009-07-14T03:36:00Z', n: 5, names: ['Falcon 1'], h: 22.25 },
      ],
    },
    {
      id: 'starship', name: 'Starship', co: ['spacex'],
      members: [
        { id: 'starship', name: 'Starship', first: 2023, last: '2026-12-21T21:00:00Z', n: 16, names: ['Starship'], h: 123 },
      ],
    },
    {
      id: 'electron', name: 'Electron', co: ['rocket-lab'],
      members: [
        { id: 'electron', name: 'Electron', first: 2017, last: '2026-12-18T12:00:00Z', n: 104, names: ['Electron'], h: 18 },
      ],
    },
    {
      id: 'new-glenn', name: 'New Glenn', co: ['blue-origin'],
      members: [
        { id: 'new-glenn', name: 'New Glenn', first: 2025, last: '2026-04-19T11:00:00Z', n: 3, names: ['New Glenn'], h: 98 },
      ],
    },
    {
      id: 'ariane', name: 'Ariane', co: ['arianespace'],
      members: [
        { id: 'ariane-6', name: 'Ariane 6', first: 2024, last: '2026-11-01T12:00:00Z', n: 10, names: ['Ariane 62'], h: 63 },
      ],
    },
    {
      id: 'long-march', name: 'Long March', co: ['casc'],
      members: [
        { id: 'long-march-5', name: 'Long March 5', first: 2016, last: '2026-06-11T07:30:00Z', n: 11, names: ['Long March 5'], h: 57 },
      ],
    },
  ];

  it('groups by region, drops makers without rockets, opens on the maker flying next, and orders rockets tallest last', () => {
    expect(COUNTRY_TO_REGION['United States']).toBe('United States');
    expect(COUNTRY_TO_REGION['France']).toBe('Europe');
    expect(COUNTRY_TO_REGION['China']).toBe('Asia');
    expect(COUNTRY_TO_REGION['Russia']).toBe('Russia');

    const launches = [
      // Rocket Lab flies sooner than SpaceX -> Rocket Lab opens United States
      { id: 'l-el', name: 'Electron | M', rocket: 'Electron', net: '2026-12-26T12:45:00Z', prec: 'MIN', status: 'Go' },
      { id: 'l-f9', name: 'Falcon 9 | M', rocket: 'Falcon 9 Block 5', net: '2026-12-28T01:48:00Z', prec: 'MIN', status: 'Go' },
    ];

    const stops = makerStops(COMPANIES, families, launches, NOW, BERLIN);
    // Russia has no rockets in this fixture, so its empty stop is omitted
    expect(stops.map(s => s.name)).toEqual(['United States', 'Europe', 'Asia']);

    const us = stops[0];
    // Vast, Axiom, Voyager, Sierra Space, NASA, ULA, Firefly, Relativity, Northrop have no rockets here -> omitted
    expect(us.members.map(m => m.id)).toEqual(['blue-origin', 'spacex', 'rocket-lab']); // founded 2000, 2002, 2006
    expect(us.openOn).toBe('rocket-lab');

    const spx = us.members.find(m => m.id === 'spacex');
    expect(spx.line).toBe('Flies again Monday 28 December, 02:48');
    expect(spx.seam).toBe('go');
    expect(spx.facts).toEqual([['Since', '2002'], ['Rockets', '3'], ['Tallest', '123 m']]);
    expect(spx.height).toBe(123);
    expect(spx.rockets).toEqual(['falcon-1', 'falcon-9', 'starship']); // tallest last

    // Blue Origin has no next launch -> falls back to base, seam ''
    const bo = us.members.find(m => m.id === 'blue-origin');
    expect(bo.line).toBe('Kent, Washington');
    expect(bo.seam).toBe('');
  });
});

describe('stationDetails, missionDetails, makerDetails', () => {
  it('builds ISS details with remaining facts, company link, crew vehicles, and orbit key', () => {
    const iss = STATIONS.find(s => s.id === 'iss');
    const d = stationDetails(iss, { companies: COMPANIES, vehicles: VEHICLES });
    expect(d.text).toBe(iss.about);
    expect(d.key).toEqual({ label: 'Show it in orbit', to: 'iss' });
    expect(d.rows).toEqual([
      { label: 'Crewed since', value: 'Nov 2000', to: null },
      { label: 'Flown by', value: 'NASA', to: 'company/nasa' },
      { label: 'Crews fly on', value: 'Falcon 9', to: 'vehicle/falcon-9' },
      { label: 'Crews fly on', value: 'Soyuz', to: 'vehicle/soyuz' },
    ]);
  });

  it('builds mission details with Show it in orbit (osel), Show its path (deep), and null key', () => {
    const v1 = MISSIONS.find(m => m.id === 'voyager-1');
    const dv1 = missionDetails(v1, { companies: COMPANIES });
    expect(dv1.text).toBe('The furthest object anyone has built. It passed one light-day from Earth, about 25.9 billion km, in November 2026.');
    expect(dv1.key).toEqual({ label: 'Show its path', to: 'v1' });
    expect(dv1.rows).toEqual([
      { label: 'Heard by', value: '70 m dishes DSN', to: null },
      { label: 'Flown by', value: 'NASA', to: 'company/nasa' },
    ]);

    const hubble = MISSIONS.find(m => m.id === 'hubble');
    expect(missionDetails(hubble, { companies: COMPANIES }).key).toEqual({ label: 'Show it in orbit', to: 'hst' });

    const jwst = MISSIONS.find(m => m.id === 'jwst');
    expect(missionDetails(jwst, { companies: COMPANIES }).key).toBeNull();
  });

  it('builds maker details with See its launches key, flying/retired rockets, and max 6 rows', () => {
    const spx = COMPANIES.find(c => c.id === 'spacex');
    const families = [
      {
        id: 'falcon', name: 'Falcon', co: ['spacex'],
        members: [
          { id: 'falcon-1', name: 'Falcon 1', first: 2006, last: '2009-07-14T03:36:00Z', n: 5, h: 22.25 },
          { id: 'falcon-9', name: 'Falcon 9', first: 2010, last: '2026-12-20T10:00:00Z', n: 715, h: 70 },
          { id: 'falcon-heavy', name: 'Falcon Heavy', first: 2018, last: '2026-10-02T03:54:00Z', n: 14, h: 70 },
        ],
      },
      {
        id: 'starship', name: 'Starship', co: ['spacex'],
        members: [
          { id: 'starship', name: 'Starship', first: 2023, last: '2026-12-21T21:00:00Z', n: 16, h: 124 },
        ],
      },
    ];
    const d = makerDetails(spx, { families, vehicles: VEHICLES, now: NOW });
    expect(d.text).toBe(spx.about);
    expect(d.key).toEqual({ label: 'See its launches', to: 'spacex' });
    expect(d.rows.length).toBeLessThanOrEqual(6);
    expect(d.rows[0]).toEqual({ label: 'Based in', value: 'Starbase, Texas', to: null });
    expect(d.rows.find(r => r.label === 'Falcon 9')).toEqual({ label: 'Falcon 9', value: 'flying', to: 'vehicle/falcon-9' });
    expect(d.rows.find(r => r.label === 'Falcon 1')).toEqual({ label: 'Falcon 1', value: 'retired', to: null });
  });

  it('every "to" across the whole catalogue points at a page that exists', () => {
    const validPages = new Set([
      ...COMPANIES.map(c => `company/${c.id}`),
      ...VEHICLES.map(v => `vehicle/${v.id}`),
      ...STATIONS.map(s => `station/${s.id}`),
      ...MISSIONS.map(m => `mission/${m.id}`),
    ]);

    // Build families covering every vehicle in the catalogue plus retired rockets without a catalogue page
    const families = VEHICLES.filter(v => !v.family).map(v => ({
      id: v.id,
      name: v.name,
      co: v.co ? [v.co] : [],
      members: [{ id: v.id, name: v.name, first: 2020, last: '2026-12-01T00:00:00Z', n: 5, h: 50 }],
    }));
    families.push({
      id: 'falcon-retired',
      name: 'Falcon',
      co: ['spacex'],
      members: [{ id: 'falcon-1', name: 'Falcon 1', first: 2006, last: '2009-07-14T00:00:00Z', n: 5, h: 22 }],
    });

    for (const s of STATIONS) {
      const d = stationDetails(s, { companies: COMPANIES, vehicles: VEHICLES });
      expect(d.rows.length).toBeLessThanOrEqual(6);
      for (const r of d.rows) {
        if (r.to !== null) expect(validPages.has(r.to), `station/${s.id} -> ${r.to}`).toBe(true);
      }
    }

    for (const m of MISSIONS) {
      const d = missionDetails(m, { companies: COMPANIES, vehicles: VEHICLES });
      expect(d.rows.length).toBeLessThanOrEqual(6);
      for (const r of d.rows) {
        if (r.to !== null) expect(validPages.has(r.to), `mission/${m.id} -> ${r.to}`).toBe(true);
      }
    }

    for (const c of COMPANIES) {
      const d = makerDetails(c, { families, vehicles: VEHICLES, now: NOW });
      expect(d.rows.length).toBeLessThanOrEqual(6);
      for (const r of d.rows) {
        if (r.to !== null) expect(validPages.has(r.to), `company/${c.id} -> ${r.to}`).toBe(true);
      }
    }
  });

  it('returns empty lists and empty details without throwing on missing or broken input', () => {
    expect(stationStops(null)).toEqual([]);
    expect(stationStops([null, {}, { id: 'x' }])).toEqual([]);
    expect(missionStops(undefined)).toEqual([]);
    expect(missionStops([null, {}, { id: 'x', name: 'X' }])).toEqual([]);
    expect(makerStops(null, null, null)).toEqual([]);
    expect(makerStops([null, {}], [null, {}], null)).toEqual([]);

    expect(stationDetails(null)).toEqual({ text: '', key: null, rows: [] });
    expect(stationDetails({})).toEqual({ text: '', key: null, rows: [] });
    expect(missionDetails(undefined)).toEqual({ text: '', key: null, rows: [] });
    expect(missionDetails({})).toEqual({ text: '', key: null, rows: [] });
    expect(makerDetails(null, null)).toEqual({ text: '', key: null, rows: [] });
    expect(makerDetails({}, {})).toEqual({ text: '', key: null, rows: [] });
  });
});
