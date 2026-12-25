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
import { hallStops } from '../src/explore/hall.js';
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

    // Retired: oldest first, opens on first member (Skylab)
    const retired = stops[2];
    expect(retired.openOn).toBe('skylab');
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
  it('groups missions in catalogue order, sorts by launch date, opens every stop on its first member, and formats every line type', () => {
    const stops = missionStops(MISSIONS, NOW);
    expect(stops.map(s => s.name)).toEqual([
      'Artemis',
      'The Moon',
      'Constellations',
      'Deep space',
      'Mars',
      'Observatories',
      'Earth & Sun',
    ]);

    // Deep space opens on first member (Voyager 2)
    const deep = stops.find(s => s.name === 'Deep space');
    expect(deep.openOn).toBe('voyager-2');
    expect(deep.members[0].id).toBe('voyager-2');
    expect(deep.members[1].id).toBe('voyager-1');
    expect(deep.members[deep.members.length - 1].id).toBe('europa-clipper');
    expect(deep.members.find(m => m.id === 'voyager-1').line).toBe('Left in September 1977');

    // Mars: landed fact gives "On Mars since ...", orbiters give "Left in ...", opens on first member
    const mars = stops.find(s => s.name === 'Mars');
    expect(mars.openOn).toBe('mars-odyssey');
    expect(mars.members.find(m => m.id === 'perseverance').line).toBe('On Mars since February 2021');
    expect(mars.members.find(m => m.id === 'curiosity').line).toBe('On Mars since August 2012');
    expect(mars.members.find(m => m.id === 'mars-odyssey').line).toBe('Left in April 2001');

    // Observatories: Earth-orbiting craft gives "In orbit since April 1990", opens on first member
    const obs = stops.find(s => s.name === 'Observatories');
    expect(obs.openOn).toBe('hubble');
    expect(obs.members.find(m => m.id === 'hubble').line).toBe('In orbit since April 1990');
    expect(obs.members.find(m => m.id === 'jwst').line).toBe('Left in December 2021');

    // Fallbacks to `where` when no launch date is given (never guesses)
    const artemis = stops.find(s => s.name === 'Artemis');
    expect(artemis.members[0].line).toBe('The Moon');
    const cons = stops.find(s => s.name === 'Constellations');
    expect(cons.openOn).toBe('starlink');
    expect(cons.members.map(m => m.line)).toEqual(['Low Earth orbit', 'Low Earth orbit', 'Low Earth orbit']);

    // Every mission stop opens on its first member, has empty seam and at most 3 facts
    for (const st of stops) {
      expect(st.openOn).toBe(st.members[0].id);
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

  it('groups by region, drops makers without rockets, opens on the first member, and orders rockets tallest last', () => {
    expect(COUNTRY_TO_REGION['United States']).toBe('United States');
    expect(COUNTRY_TO_REGION['France']).toBe('Europe');
    expect(COUNTRY_TO_REGION['China']).toBe('Asia');
    expect(COUNTRY_TO_REGION['Russia']).toBe('Russia');

    const launches = [
      { id: 'l-el', name: 'Electron | M', rocket: 'Electron', net: '2026-12-26T12:45:00Z', prec: 'MIN', status: 'Go' },
      { id: 'l-f9', name: 'Falcon 9 | M', rocket: 'Falcon 9 Block 5', net: '2026-12-28T01:48:00Z', prec: 'MIN', status: 'Go' },
    ];

    const stops = makerStops(COMPANIES, families, launches, NOW, BERLIN);
    // Russia has no rockets in this fixture, so its empty stop is omitted
    expect(stops.map(s => s.name)).toEqual(['United States', 'Europe', 'Asia']);

    const us = stops[0];
    // Vast, Axiom, Voyager, Sierra Space, NASA, ULA, Firefly, Relativity, Northrop have no rockets here -> omitted
    expect(us.members.map(m => m.id)).toEqual(['blue-origin', 'spacex', 'rocket-lab']); // founded 2000, 2002, 2006
    expect(us.openOn).toBe('blue-origin'); // first member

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

  it('assigns each rocket to one maker only (catalogue co first, else family co[0]): Arianespace, Avio, Roscosmos, and omits ESA', () => {
    const sharedFamilies = [
      {
        id: 'ariane', name: 'Ariane', co: ['arianespace', 'esa', 'lockheed-martin'],
        members: [
          { id: 'ariane-4', name: 'Ariane 4', first: 1988, last: '2003-02-15T07:00:00Z', n: 10, h: 58.7 },
          { id: 'ariane-5', name: 'Ariane 5', first: 1996, last: '2023-07-05T22:00:00Z', n: 113, h: 57.7 },
          { id: 'ariane-6', name: 'Ariane 6', first: 2024, last: '2026-11-01T12:00:00Z', n: 10, h: 63 },
        ],
      },
      {
        id: 'vega', name: 'Vega', co: ['arianespace', 'avio', 'esa'],
        members: [
          { id: 'vega', name: 'Vega', first: 2012, last: '2024-09-05T01:50:00Z', n: 22, h: 29.9 },
          { id: 'vega-c', name: 'Vega C', first: 2022, last: '2026-10-01T12:00:00Z', n: 8, h: 34.8 },
        ],
      },
      {
        id: 'soyuz', name: 'Soyuz', co: ['roscosmos', 'arianespace', 'starsem-sa'],
        members: [
          { id: 'soyuz-2-1b', name: 'Soyuz 2.1b', first: 2006, last: '2026-12-03T03:22:00Z', n: 111, h: 46.3 },
        ],
      },
    ];
    // Only a Soyuz launch ahead
    const launches = [
      { id: 'l-soyuz', name: 'Soyuz 2.1b | M', rocket: 'Soyuz 2.1b/Fregat-M', net: '2026-12-28T01:48:00Z', prec: 'MIN', status: 'Go' },
    ];

    const stops = makerStops(COMPANIES, sharedFamilies, launches, NOW, BERLIN);
    const eu = stops.find(s => s.name === 'Europe');
    const ru = stops.find(s => s.name === 'Russia');

    // ESA owns no rocket of its own and is left out
    expect(eu.members.map(m => m.id)).toEqual(['avio', 'arianespace']);
    expect(eu.openOn).toBe('avio');

    const avio = eu.members.find(m => m.id === 'avio');
    expect(avio.rockets).toEqual(['vega-c']);
    expect(avio.line).toBe('Colleferro');
    expect(avio.seam).toBe('');

    const arianespace = eu.members.find(m => m.id === 'arianespace');
    expect(arianespace.rockets).toEqual(['vega', 'ariane-5', 'ariane-4', 'ariane-6']);
    expect(arianespace.rockets).not.toContain('soyuz-2-1b');
    expect(arianespace.rockets).not.toContain('vega-c');
    // With only a Soyuz launch ahead, Arianespace shows its base and no seam
    expect(arianespace.line).toBe('Évry-Courcouronnes');
    expect(arianespace.seam).toBe('');

    // Roscosmos owns Soyuz and gets the Soyuz launch line and seam
    const roscosmos = ru.members.find(m => m.id === 'roscosmos');
    expect(roscosmos.rockets).toEqual(['soyuz-2-1b']);
    expect(roscosmos.line).toBe('Flies again Monday 28 December, 02:48');
    expect(roscosmos.seam).toBe('go');
  });

  it('every stop in all four halls opens on its first member', () => {
    const launches = [
      { id: 'l-f9', name: 'Falcon 9 | M', rocket: 'Falcon 9 Block 5', net: '2026-12-28T01:48:00Z', prec: 'MIN', status: 'Go' },
      { id: 'l-el', name: 'Electron | M', rocket: 'Electron', net: '2026-12-26T12:45:00Z', prec: 'MIN', status: 'Go' },
    ];
    for (const s of hallStops(families, launches, NOW, BERLIN)) {
      expect(s.openOn).toBe(s.members[0].id);
    }
    for (const s of stationStops(STATIONS, NOW)) {
      expect(s.openOn).toBe(s.members[0].id);
    }
    for (const s of missionStops(MISSIONS, NOW)) {
      expect(s.openOn).toBe(s.members[0].id);
    }
    for (const s of makerStops(COMPANIES, families, launches, NOW, BERLIN)) {
      expect(s.openOn).toBe(s.members[0].id);
    }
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

  it('marks H-IIA, Vega, and Delta IV Heavy as retired and Atlas V as flying when fleet.json is loaded, and falls back to the 3-year rule without fleet', () => {
    const families = [
      {
        id: 'h-series', name: 'H series', co: ['jaxa'],
        members: [
          { id: 'h-iia', name: 'H-IIA', first: 2001, last: '2025-06-28T16:33:00Z', n: 50, h: 53 },
          { id: 'h3', name: 'H3', first: 2023, last: '2026-10-26T00:00:00Z', n: 10, h: 63 },
        ],
      },
      {
        id: 'vega', name: 'Vega', co: ['arianespace', 'avio'],
        members: [
          { id: 'vega', name: 'Vega', first: 2012, last: '2024-09-05T01:50:00Z', n: 22, h: 29.9 },
          { id: 'vega-c', name: 'Vega C', first: 2022, last: '2026-10-01T12:00:00Z', n: 8, h: 34.8 },
        ],
      },
      {
        id: 'delta', name: 'Delta', co: ['ula'],
        members: [
          { id: 'delta-iv-heavy', name: 'Delta IV Heavy', first: 2004, last: '2024-04-09T16:53:00Z', n: 16, h: 72 },
        ],
      },
      {
        id: 'atlas', name: 'Atlas', co: ['ula'],
        members: [
          { id: 'atlas-v', name: 'Atlas V', first: 2002, last: '2026-09-01T12:00:00Z', n: 110, h: 58 },
        ],
      },
      {
        id: 'falcon', name: 'Falcon', co: ['spacex'],
        members: [
          { id: 'falcon-1', name: 'Falcon 1', first: 2006, last: '2009-07-14T03:36:00Z', n: 5, h: 22.25 },
        ],
      },
    ];
    // fleet.json lists active rockets only (H3, Vega C, Atlas V — not H-IIA, Vega, or Delta IV Heavy)
    const fleet = {
      boosters: [],
      configs: [
        { name: 'H3-22', active: true },
        { name: 'Vega C', active: true },
        { name: 'Atlas V', active: true },
      ],
    };

    const jaxa = COMPANIES.find(c => c.id === 'jaxa');
    const arianespace = COMPANIES.find(c => c.id === 'arianespace');
    const ula = COMPANIES.find(c => c.id === 'ula');
    const spx = COMPANIES.find(c => c.id === 'spacex');

    // With fleet.json loaded: H-IIA, Vega, Delta IV Heavy are retired; Atlas V is flying (even if Atlas V were omitted from fleet, retiring in catalog -> flying)
    const dJaxa = makerDetails(jaxa, { families, vehicles: VEHICLES, fleet, now: NOW });
    expect(dJaxa.rows.find(r => r.label === 'H-IIA')).toEqual({ label: 'H-IIA', value: 'retired', to: null });
    expect(dJaxa.rows.find(r => r.label === 'H3')).toEqual({ label: 'H3', value: 'flying', to: 'vehicle/h3' });

    const dAria = makerDetails(arianespace, { families, vehicles: VEHICLES, fleet, now: NOW });
    expect(dAria.rows.find(r => r.label === 'Vega')).toEqual({ label: 'Vega', value: 'retired', to: null });
    expect(dAria.rows.find(r => r.label === 'Vega C')).toBeUndefined(); // belongs to Avio

    const dUla = makerDetails(ula, { families, vehicles: VEHICLES, fleet: { boosters: [], configs: [] }, now: NOW });
    expect(dUla.rows.find(r => r.label === 'Delta IV Heavy')).toEqual({ label: 'Delta IV Heavy', value: 'retired', to: null });
    expect(dUla.rows.find(r => r.label === 'Atlas V')).toEqual({ label: 'Atlas V', value: 'flying', to: 'vehicle/atlas-v' });

    // Without fleet.json: the three-year rule applies (flown in 2024/2025 -> flying; 2009 -> retired)
    expect(makerDetails(jaxa, { families, vehicles: VEHICLES, now: NOW }).rows.find(r => r.label === 'H-IIA')?.value).toBe('flying');
    expect(makerDetails(arianespace, { families, vehicles: VEHICLES, now: NOW }).rows.find(r => r.label === 'Vega')?.value).toBe('flying');
    expect(makerDetails(ula, { families, vehicles: VEHICLES, now: NOW }).rows.find(r => r.label === 'Delta IV Heavy')?.value).toBe('flying');
    expect(makerDetails(spx, { families, vehicles: VEHICLES, now: NOW }).rows.find(r => r.label === 'Falcon 1')?.value).toBe('retired');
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
