// Pure rocket detail panel helper: text, primary action key, and up to six known rows.
import { describe, it, expect } from 'vitest';
import { rocketDetails } from '../src/explore/details.js';
import { VEHICLES, COMPANIES } from '../src/explore/catalog.js';

const NOW = Date.parse('2026-12-24T12:00:00Z');
const TZ = 'Europe/Berlin';

const mkMem = (id, name, extra = {}) => ({
  id, name, first: 2010, last: '2026-12-21T12:00:00Z', n: 50, names: [name], h: 70, ...extra,
});
const mkLaunch = (id, rocket, net, status = 'Go', extra = {}) => ({
  id, name: `${rocket} | Mission`, rocket, net, prec: 'MIN', status, ...extra,
});

describe('rocketDetails', () => {
  it('builds Falcon 9 with all six rows, verbatim two-sentence text, and next-launch key via familyOfRocket()', () => {
    const member = mkMem('falcon-9', 'Falcon 9', { first: 2010, n: 715 });
    const fleet = {
      boosters: [
        { serial: 'B1071', config: 'Falcon 9 Block 5', flights: 30 },
        { serial: 'B1067', config: 'Falcon 9 Block 5', flights: 32 },
        { serial: 'B1080', config: 'Falcon 9', flights: 25 },
        { serial: 'B1075', config: 'Falcon Heavy', flights: 40 }, // different member, must not match
      ],
      configs: [
        { name: 'Falcon 9 Block 5', full: 'Falcon 9 Block 5', maker: 'SpaceX', launches: 658, streak: 420, landings: 540, landAttempts: 552, leo: 22800 },
      ],
    };
    const launches = [
      mkLaunch('f9-done', 'Falcon 9 Block 5', '2026-12-24T10:00:00Z', 'Success'), // finished, ignored
      mkLaunch('f9-later', 'Falcon 9 Block 5', '2026-12-30T10:00:00Z', 'Go'),
      mkLaunch('f9-soon', 'Falcon 9 Block 5', '2026-12-26T20:18:00Z', 'Go'),
    ];

    const res = rocketDetails(member, { vehicles: VEHICLES, companies: COMPANIES, fleet, launches, now: NOW, timeZone: TZ });

    expect(res.text).toBe(
      'The workhorse of the decade. Its first stage lands on a droneship or back at the Cape and flies again, some boosters more than twenty-five times.'
    );
    expect(res.key).toEqual({ label: 'See the next launch', to: 'f9-soon' });
    expect(res.rows).toEqual([
      { label: 'Most flown booster', value: 'B1067, 32 flights', to: 'booster/b1067' },
      { label: 'Landings', value: '540 of 552', to: null },
      { label: 'Without a failure', value: '420 in a row', to: null },
      { label: 'To low orbit', value: '22.8 t', to: null },
      { label: 'Engines', value: '9 + 1', to: null },
      { label: 'Made by', value: 'SpaceX', to: 'company/spacex' },
    ]);
  });

  it('handles Falcon 1 (retired, only in rockets.json)', () => {
    const member = mkMem('falcon-1', 'Falcon 1', { first: 2006, last: '2009-07-14T03:36:00Z', n: 5, h: 22.25 });
    const fleet = {
      boosters: [{ serial: 'B1067', config: 'Falcon 9', flights: 32 }],
      configs: [{ name: 'Falcon 9', maker: 'SpaceX', launches: 658, streak: 360, landings: 540, landAttempts: 552, leo: 22800 }],
    };
    const launches = [mkLaunch('f9-1', 'Falcon 9 Block 5', '2026-12-26T20:18:00Z', 'Go')];

    const res = rocketDetails(member, { vehicles: VEHICLES, companies: COMPANIES, fleet, launches, now: NOW, timeZone: TZ });
    expect(res).toEqual({
      text: '',
      key: { label: 'See its launches', to: 'falcon-1' },
      rows: [],
    });
  });

  it('handles a rocket that has never flown (with and without an upcoming launch)', () => {
    const member = { id: 'terran-r', name: 'Terran R', first: null, last: null, n: 0, names: ['Terran R'] };

    // Never flown, no upcoming launch -> key is null; non-numeric Engines ("Aeon R") is omitted
    const noLaunch = rocketDetails(member, { vehicles: VEHICLES, companies: COMPANIES, fleet: { boosters: [], configs: [] }, launches: [], now: NOW, timeZone: TZ });
    expect(noLaunch.text).toBe('Relativity’s reusable rocket, aimed at constellation launches.');
    expect(noLaunch.key).toBeNull();
    expect(noLaunch.rows).toEqual([
      { label: 'Made by', value: 'Relativity Space', to: 'company/relativity' },
    ]);

    // Never flown, with an upcoming launch -> "See the next launch"
    const withLaunch = rocketDetails(member, {
      vehicles: VEHICLES,
      companies: COMPANIES,
      fleet: { boosters: [], configs: [] },
      launches: [mkLaunch('tr-1', 'Terran R', '2027-06-01T12:00:00Z', 'TBD')],
      now: NOW,
      timeZone: TZ,
    });
    expect(withLaunch.key).toEqual({ label: 'See the next launch', to: 'tr-1' });
  });

  it('breaks booster flight ties by choosing the lower serial number and uses singular "1 flight"', () => {
    const starship = mkMem('starship', 'Starship', { first: 2023, n: 16 });
    const resTie = rocketDetails(starship, {
      vehicles: VEHICLES,
      companies: COMPANIES,
      fleet: {
        boosters: [
          { serial: 'Booster 15', config: 'Starship', flights: 2 },
          { serial: 'Booster 14', config: 'Starship', flights: 2 },
          { serial: 'Booster 9', config: 'Starship', flights: 2 },
        ],
        configs: [],
      },
      launches: [],
      now: NOW,
    });
    expect(resTie.rows[0]).toEqual({ label: 'Most flown booster', value: 'Booster 9, 2 flights', to: 'booster/booster-9' });

    const single = rocketDetails(mkMem('electron', 'Electron', { first: 2017, n: 104 }), {
      vehicles: VEHICLES,
      companies: COMPANIES,
      fleet: {
        boosters: [
          { serial: '20', config: 'Electron', flights: 1 },
          { serial: '16', config: 'Electron', flights: 1 },
        ],
        configs: [],
      },
      launches: [],
      now: NOW,
    });
    expect(single.rows[0]).toEqual({ label: 'Most flown booster', value: '16, 1 flight', to: 'booster/16' });
  });

  it('omits Landings when there were no landing attempts and omits Without a failure for a streak of 1', () => {
    const member = mkMem('soyuz-2-1b', 'Soyuz 2.1b', { first: 2006, n: 111 });
    const res = rocketDetails(member, {
      vehicles: VEHICLES,
      companies: COMPANIES,
      fleet: {
        boosters: [],
        configs: [
          { name: 'Soyuz 2.1b', maker: 'Progress Rocket Space Center', launches: 27, streak: 1, landings: 0, landAttempts: 0, leo: 8200 },
        ],
      },
      launches: [],
      now: NOW,
    });
    expect(res.rows.find(r => r.label === 'Landings')).toBeUndefined();
    expect(res.rows.find(r => r.label === 'Without a failure')).toBeUndefined();
    expect(res.rows).toEqual([
      { label: 'To low orbit', value: '8.2 t', to: null },
      { label: 'Made by', value: 'Progress Rocket Space Center', to: null },
    ]);

    // Streak of 2 IS included
    const res2 = rocketDetails(member, {
      vehicles: VEHICLES,
      companies: COMPANIES,
      fleet: {
        boosters: [],
        configs: [{ name: 'Soyuz 2.1b', maker: 'Progress Rocket Space Center', launches: 27, streak: 2, landings: 0, landAttempts: 0 }],
      },
      launches: [],
      now: NOW,
    });
    expect(res2.rows[0]).toEqual({ label: 'Without a failure', value: '2 in a row', to: null });
  });

  it('formats 63.8 and 45.0 tonnes cleanly from fleet kg and catalogue facts (no trailing .0)', () => {
    const fh = rocketDetails(mkMem('falcon-heavy', 'Falcon Heavy', { first: 2018, n: 14 }), {
      vehicles: VEHICLES,
      companies: COMPANIES,
      fleet: { boosters: [], configs: [{ name: 'Falcon Heavy', maker: 'SpaceX', launches: 14, leo: 63800 }] },
      launches: [],
      now: NOW,
    });
    expect(fh.rows.find(r => r.label === 'To low orbit')).toEqual({ label: 'To low orbit', value: '63.8 t', to: null });

    const ng = rocketDetails(mkMem('new-glenn', 'New Glenn', { first: 2025, n: 3 }), {
      vehicles: VEHICLES,
      companies: COMPANIES,
      fleet: { boosters: [], configs: [{ name: 'New Glenn', maker: 'Blue Origin', launches: 3, leo: 45000 }] },
      launches: [],
      now: NOW,
    });
    expect(ng.rows.find(r => r.label === 'To low orbit')).toEqual({ label: 'To low orbit', value: '45 t', to: null });

    // Catalogue fallback when fleet has no leo figure (including kg -> t conversion and .0 stripping)
    const ngCat = rocketDetails(mkMem('new-glenn', 'New Glenn', { first: 2025, n: 3 }), {
      vehicles: [{ id: 'new-glenn', name: 'New Glenn', co: 'blue-origin', facts: [['To low orbit', '45.0', 't']], about: 'First. Second. Third.' }],
      companies: COMPANIES,
      fleet: { boosters: [], configs: [] },
      launches: [],
      now: NOW,
    });
    expect(ngCat.text).toBe('First. Second.');
    expect(ngCat.rows.find(r => r.label === 'To low orbit')).toEqual({ label: 'To low orbit', value: '45 t', to: null });

    const elCat = rocketDetails(mkMem('electron', 'Electron', { first: 2017, n: 104 }), {
      vehicles: VEHICLES,
      companies: COMPANIES,
      fleet: { boosters: [], configs: [] },
      launches: [],
      now: NOW,
    });
    expect(elCat.rows.find(r => r.label === 'To low orbit')).toEqual({ label: 'To low orbit', value: '0.3 t', to: null });
  });

  it('uses the catalogue maker name when Launch Library uses the full agency name', () => {
    const lm5 = rocketDetails(mkMem('long-march-5', 'Long March 5', { first: 2016, n: 11 }), {
      vehicles: VEHICLES,
      companies: COMPANIES,
      fleet: {
        boosters: [],
        configs: [
          { name: 'Long March 5', maker: 'China Aerospace Science and Technology Corporation', launches: 9, streak: 9, landings: 0, landAttempts: 0, leo: 25000 },
          { name: 'Long March 5/YZ-2', maker: 'China Aerospace Science and Technology Corporation', launches: 2, streak: 0, landings: 0, landAttempts: 0, leo: null },
        ],
      },
      launches: [],
      now: NOW,
    });
    expect(lm5.text).toBe('');
    expect(lm5.rows).toEqual([
      { label: 'Without a failure', value: '9 in a row', to: null },
      { label: 'To low orbit', value: '25 t', to: null },
      { label: 'Made by', value: 'CASC', to: 'company/casc' },
    ]);
  });

  it('returns empty details and never throws for an unknown rocket or when every file is missing', () => {
    const unknown = { id: 'some-unknown-rocket', name: 'Some Unknown Rocket', first: null, last: null, n: 0, names: ['Some Unknown Rocket'] };
    expect(rocketDetails(unknown, { vehicles: VEHICLES, companies: COMPANIES, fleet: { boosters: [], configs: [] }, launches: [], now: NOW })).toEqual({
      text: '',
      key: null,
      rows: [],
    });

    // Every file missing / undefined / null
    expect(rocketDetails(unknown, {})).toEqual({ text: '', key: null, rows: [] });
    expect(rocketDetails(unknown)).toEqual({ text: '', key: null, rows: [] });
    expect(rocketDetails(unknown, { vehicles: null, companies: null, fleet: null, launches: null, now: NaN })).toEqual({
      text: '',
      key: null,
      rows: [],
    });
    expect(rocketDetails(null)).toEqual({ text: '', key: null, rows: [] });
    expect(rocketDetails(undefined, null)).toEqual({ text: '', key: null, rows: [] });
    expect(rocketDetails({})).toEqual({ text: '', key: null, rows: [] });
  });
});
