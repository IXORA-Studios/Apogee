// @vitest-environment happy-dom
// The four halls of Explore: every thing has its page, its outline and its words, with and without data.
import { describe, it, expect } from 'vitest';
import { existsSync } from 'node:fs';
import { HALLS, AT, SIZE, STOPS } from '../src/explore/halls/places.js';
import { hallWords } from '../src/explore/halls/words.js';
import { STATIONS, MISSIONS, COMPANIES, VEHICLES } from '../src/explore/catalog.js';
import { get } from '../src/explore/model.js';

const NOW = Date.parse('2026-12-25T00:00:00Z');
const m = (id, name, first, last, n, h) => ({ id, name, first, last, n, names: [name], ...(h ? { h } : {}) });
const families = [
  { id: 'falcon', name: 'Falcon', co: ['spacex'], members: [m('falcon-1', 'Falcon 1', 2006, '2009-07-14T03:35:00Z', 5), m('falcon-9', 'Falcon 9', 2010, '2026-12-19T10:00:00Z', 715, 70), m('falcon-heavy', 'Falcon Heavy', 2018, '2026-10-02T10:00:00Z', 14, 70)] },
  { id: 'starship', name: 'Starship', co: ['spacex'], members: [m('starship', 'Starship', 2023, '2026-12-21T22:00:00Z', 16, 124.4)] },
  { id: 'electron', name: 'Electron', co: ['rocket-lab'], members: [m('electron', 'Electron', 2017, '2026-12-23T12:00:00Z', 104, 18)] },
];
const L = (id, rocket, net, status = 'Go') => ({ id, name: rocket + ' | x', rocket, rocketFull: rocket, net, status, prec: 'MIN', winStart: net, winEnd: net });
const launches = [L('a', 'Falcon 9', '2026-12-28T01:48:00Z'), L('b', 'Electron', '2026-12-26T12:45:00Z', 'Hold')];
const data = { families, launches, fleet: { boosters: [{ serial: 'B1067', flights: 37, config: 'Falcon 9' }], configs: [] }, stations: STATIONS, missions: MISSIONS, companies: COMPANIES, vehicles: VEHICLES, now: NOW, timeZone: 'Europe/Berlin', distance: k => (k === 'voyager1' ? 25.9e9 : null), has: p => !!get(...p.split('/')) };
const things = HALLS.flatMap(h => h.stops.flatMap(s => s.m || []));

describe('what stands in the halls', () => {
  it('every hall has three stops with something at each, and every address is used once', () => {
    for (const h of HALLS) { expect(h.stops.filter(s => s.m).length).toBe(STOPS); for (const s of h.stops.slice(0, STOPS)) expect(s.m.length).toBeGreaterThan(0); }
    expect(Object.keys(AT).length).toBe(things.length);
  });
  it('every outline has a size and a file, and every scene its files', () => {
    for (const h of HALLS) { for (const s of h.stops) for (const c of [...(s.ghost || []), ...(s.m || []).flatMap(t => t.c)]) { expect(SIZE[c.k], c.k).toBeTruthy(); expect(existsSync(`public/halls/o/${c.k}.webp`), c.k).toBe(true); } for (const f of ['.bin', '_day.webp', '_l0.jpg']) expect(existsSync(`public/halls/${h.id}${f}`)).toBe(true); }
  });
  it('every thing but Falcon 1 has a page in Explore', () => { expect(things.map(t => t.path).filter(p => !get(...p.split('/')))).toEqual(['vehicle/falcon-1']); });
});

describe('the words', () => {
  const w = hallWords(data);
  it('come from the data where the data knows', () => {
    expect(w['vehicle/falcon-9'].line).toBe('Flies again Monday 28 December, 02:48');
    expect(w['vehicle/falcon-9'].facts).toEqual([['Launches', '715'], ['Since', '2010'], ['Height', '70 m']]);
    expect(w['vehicle/falcon-9'].key).toEqual({ label: 'See the next launch', launch: 'a' });
    expect(w['vehicle/falcon-9'].rows[0]).toEqual(['Most flown booster', 'B1067, 37 flights', expect.any(String)]);
    expect(w['vehicle/starship'].line).toBe('Last flew on 21 December');
    expect(w['station/iss'].line).toBe('Crewed since November 2000');
    expect(w['mission/voyager-1'].facts[1]).toEqual(['From Earth', '25.9 bn km']);
  });
  it('light the outline of what flies next, and only that one', () => {
    expect(w['vehicle/falcon-9'].lit).toEqual(['go']); expect(w['vehicle/starship'].lit).toEqual(['']);
    expect(w['company/spacex'].lit).toEqual(['', '', 'go', '']); expect(w['company/rocket-lab'].lit).toEqual(['hold']); expect(w['station/tiangong'].lit).toEqual(['live']); expect(w['station/mir'].lit).toEqual(['']);
  });
  it('every row leads to a page that exists, or nowhere', () => { for (const [p, o] of Object.entries(w)) for (const r of o.rows) { expect(r.length, p).toBe(3); if (r[2]) expect(get(...r[2].split('/')), p + ' ' + r[2]).toBeTruthy(); } });
  it('without any data every thing still has its name, facts and text, and nothing that could be out of date', () => {
    const e = hallWords({}); expect(Object.keys(e).length).toBe(things.length);
    for (const t of things) { const o = e[t.path]; expect(o.text).toBeTruthy(); expect(o.facts.length, t.path).toBeGreaterThan(0); expect(o.line).toBe(''); expect(o.lit.every(x => !x)).toBe(true); }
  });
});
