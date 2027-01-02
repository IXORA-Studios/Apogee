// @vitest-environment happy-dom
// The halls of Explore hold the whole library: every rocket, station, mission and maker has a place, new ones get theirs by themselves.
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { library } from '../src/explore/halls/library.js';
import { nature, people, endShows, LONG } from '../src/explore/halls/nature.js';
import { isKnown, sizeOf, specFor, silhouetteFor, DRAWN } from '../src/silhouettes/index.js';
import { SIZE } from '../src/silhouettes/sizes.js';
import { outlineOf } from '../src/launch/ring/order.js';
import { KNOWN } from '../src/explore/halls/places.js';
import { STATIONS, MISSIONS, COMPANIES, VEHICLES } from '../src/explore/catalog.js';
import { get } from '../src/explore/model.js';

// rockets.json of 25 December 2026, one family a line: id|name|companies|id,name,first,last,count,height;…
const families = readFileSync('test/fixtures/families.txt', 'utf8').trim().split('\n').map(l => { const [id, name, co, ms] = l.split('|'); return { id, name, co: co.split('+'), members: ms.split(';').map(q => { const [i, n, first, last, c, h] = q.split(','); return { id: i || id, name: n || name, first: +first, last: last + 'T00:00:00Z', n: +c, names: [n || name], ...(h ? { h: +h } : {}) }; }) }; });
const L = (id, rocket, net, status = 'Go') => ({ id, name: rocket + ' | x', rocket, rocketFull: rocket, net, status, prec: 'MIN', winStart: net, winEnd: net });
const launches = [L('a', 'Falcon 9', '2026-12-26T01:48:00Z'), L('b', 'Electron', '2026-12-28T12:45:00Z', 'Hold')];
const data = { families, launches, fleet: { boosters: [{ serial: 'B1067', flights: 37, config: 'Falcon 9' }], configs: [] }, stations: STATIONS, missions: MISSIONS, companies: COMPANIES, vehicles: VEHICLES, now: Date.parse('2026-12-25T00:00:00Z'), timeZone: 'Europe/Berlin', distance: k => (k === 'voyager1' ? 25.9e9 : null), has: p => !!get(...p.split('/')) };
const lib = library(data), w = lib.words, hall = id => lib.halls.find(h => h.id === id), things = l => l.halls.flatMap(h => h.stops.flatMap(s => s.m)), paths = things(lib).map(t => t.path);

describe('who stands in the halls', () => {
  it('everything: all rockets, stations, missions and every maker of a rocket, each once', () => {
    for (const f of families) for (const m of f.members) if (m.id !== 'chang-e') expect(paths, m.id).toContain('vehicle/' + m.id);
    for (const s of STATIONS) expect(paths).toContain('station/' + s.id); for (const s of MISSIONS) for (const l of s.looks || [null]) expect(paths).toContain('mission/' + s.id + (l ? '-' + l.id : ''));
    for (const c of COMPANIES) if (families.some(f => f.co[0] === c.id)) expect(paths, c.id).toContain('company/' + c.id);
    for (const p of ['vehicle/neutron', 'company/vast', 'company/virgin-orbit', 'company/isar-aerospace']) expect(paths).toContain(p);
    expect(new Set(paths).size).toBe(paths.length); expect(paths.length).toBeGreaterThan(240);
  });
  it('what flies next stands first, what no longer flies deep in the hall', () => {
    const r = hall('rockets').stops.map(s => s.id); expect(r.slice(0, 2)).toEqual(['falcon', 'electron']); expect(r.indexOf('titan')).toBeGreaterThan(60); expect(hall('rockets').stops[0].name).toBe('Falcon family'); expect(hall('rockets').stops[1].name).toBe('Electron');
  });
  it('a rocket, a mission and a maker nobody has heard of get a place, an outline and words', () => {
    const n = library({ ...data, families: [...families, { id: 'nova-x', name: 'Nova X', co: ['nova-works'], members: [{ id: 'nova-x', name: 'Nova X', first: 2026, last: '2026-12-20T00:00:00Z', n: 1, h: 33, names: ['Nova X'] }] }], missions: [...MISSIONS, { id: 'new-probe', name: 'New Probe', group: 'Deep space', about: 'A new probe.', facts: [] }] });
    expect(n.at['vehicle/nova-x']).toBeTruthy(); expect(n.at['mission/new-probe']).toBeTruthy(); expect(n.words['vehicle/nova-x'].text).toBe('Nova X has flown once, in 2026.'); expect(sizeOf('#nova-x')[1]).toBeGreaterThan(33); expect(specFor('#nova-x')).toBeTruthy();
    const [h, s, m] = n.at['company/nova-works']; expect(n.halls[h].stops[s].name).toBe('Elsewhere'); expect(n.halls[h].stops[s].m[m].n).toBe('Nova Works');
  });
  it('a rocket that is only on the schedule stands there with its sizes, its words and its maker', () => {
    const c = { name: 'Orbita 7', full: 'Orbita 7', height: 40, diameter: 4, maker: 'Orbita Works', launches: 0 }, n = library({ ...data, launches: [...launches, { ...L('n', 'Orbita 7', '2027-03-31T00:00:00Z', 'TBD'), prec: 'Q1', provider: 'Orbita Works' }, { ...L('m', 'Miura 5', '2027-06-30T00:00:00Z', 'TBD'), prec: 'H1', provider: 'Payload Aerospace S.L.' }], fleet: { ...data.fleet, configs: [c, { ...c, name: 'Miura 5', full: 'Miura 5', height: 35.81, diameter: 2, maker: 'Payload Aerospace S.L.' }] } });
    const o = n.words['vehicle/orbita-7']; expect(o.line).toBeTruthy(); expect(o.text).toBe('Orbita 7 hasn’t flown yet.'); expect(o.facts).toContainEqual(['Height', '40 m']); expect(o.rows).toContainEqual(['Made by', 'Orbita Works', 'company/orbita-works']); expect(specFor('#orbita-7').slice(0, 2)).toEqual([40, 4]);
    expect(n.at['company/orbita-works']).toBeTruthy(); expect(n.words['vehicle/miura-5'].rows).toContainEqual(['Made by', 'PLD Space', 'company/payload-aerospace-s-l']);
    for (const t of things(n)) expect(n.words[t.path].text, t.path).toBeTruthy();
  });
  it('test rockets and their successors share one stop, oldest first, also when the data still lists them apart', () => {
    const stop = id => hall('rockets').stops[lib.at['vehicle/' + id][1]].m.map(m => m.path.slice(8));
    expect(families.some(f => f.id === 'momo-v0' || f.id === 'momo')).toBe(true);
    for (const l of [['momo-v0', 'momo-v1'], ['kaituozhe-1', 'kaituozhe'], ['hanbit-tlv', 'hanbit-nano'], ['kslv-2-tlv', 'nuri'], ['terran-1', 'terran-r']]) expect(stop(l[1]), l[1]).toEqual(l);
    const r = hall('rockets').stops.map(s => s.id); expect(r.indexOf('neutron')).toBeLessThan(6); expect(r.indexOf('terran')).toBeLessThan(6);   // still to come: behind what has a date, before what only looks back
  });
  it('what is not a rocket is not among the rockets, and old addresses still lead somewhere', () => {
    expect(paths).not.toContain('vehicle/chang-e'); expect(lib.at['vehicle/chang-e']).toEqual(lib.at['mission/chang-e-5']); expect(w['mission/chang-e-6'].text).toMatch(/far side/); expect(paths).toContain('company/cnsa');
  });
  it('the constellation shows every Starlink that looks different, at one scale', () => {
    const m = hall('missions').stops.find(s => s.id === 'constellations').m; expect(m.slice(0, 4).map(x => x.n)).toEqual(['Starlink V1', 'Starlink V1.5', 'Starlink V2 Mini', 'Starlink V3']); expect(new Set(m.slice(0, 4).map(x => x.c[0].s)).size).toBe(1); expect(new Set(m.slice(0, 4).map(x => x.c[0].k)).size).toBe(4);
    expect(lib.at['mission/starlink']).toEqual(lib.at['mission/starlink-v1']); expect(things(lib).find(t => t.path === 'station/iss').n).toBe('International Space Station');
  });
  it('Launches and Explore take the same silhouette for the same rocket', () => {
    for (const f of families) for (const m of f.members) if (m.id !== 'chang-e') { const t = things(lib).find(x => x.path === 'vehicle/' + m.id); expect(outlineOf({ rocket: m.names[0] }).k, m.id).toBe(t.c[0].k); }
    for (const k of Object.values(DRAWN)) { expect(SIZE[k], k).toBeTruthy(); expect(existsSync(`public/silhouettes/${k}.webp`), k).toBe(true); } expect(silhouetteFor('Falcon 9 Block 5')).toBe('falcon9');
  });
  it('every address points at its thing, and the family pages at their family', () => {
    for (const t of things(lib)) { const [a, b, c] = lib.at[t.path]; expect(lib.halls[a].stops[b].m[c].path).toBe(t.path); }
    for (const v of VEHICLES) expect(lib.at['vehicle/' + v.id], v.id).toBeTruthy();
  });
  it('every outline has a size, and a file or sizes to make it from', () => {
    for (const t of things(lib)) for (const c of t.c) { expect(sizeOf(c.k)?.[1], c.k).toBeGreaterThan(0); expect(Number.isFinite(c.x + c.s)).toBe(true); if (c.k[0] === '#') { expect(specFor(c.k)).toBeTruthy(); expect(isKnown(c.k.slice(1)), c.k).toBe(true); } else expect(existsSync(`public/silhouettes/${c.k}.webp`), c.k).toBe(true); }
    for (const h of lib.halls) { for (const f of ['.bin', '_day.webp', '_l0.jpg']) expect(existsSync(`public/halls/${h.id}${f}`)).toBe(true); for (const s of h.stops) for (const k of ['back', 'near', 'big', 'top', 'x', 'r']) expect(Number.isFinite(s[k]), s.id + k).toBe(true); }
  });
});

describe('the words', () => {
  it('come from the data where the data knows', () => {
    expect(w['vehicle/falcon-9'].line).toBe('Flies again Saturday 26 December, 02:48');
    expect(w['vehicle/falcon-9'].facts).toEqual([['Launches', '715'], ['Since', '2010'], ['Height', '70 m']]);
    expect(w['vehicle/falcon-9'].key).toEqual({ label: 'See the next launch', launch: 'a' });
    expect(w['vehicle/falcon-9'].rows[0]).toEqual(['Most flown booster', 'B1067, 37 flights', expect.any(String)]);
    expect(w['station/iss'].line).toBe('Crewed since November 2000'); expect(w['mission/voyager-1'].facts[1]).toEqual(['From Earth', '25.9 bn km']);
    expect(w['vehicle/ariane-4'].facts[0]).toEqual(['Since 2000', '23 launches']);   // the archive starts in 2000, Ariane 4 didn't
    expect(w['company/virgin-orbit'].text).toBe('LauncherOne flew 6 times between 2020 and 2023.');
  });
  it('light the outline of what flies next, and only that one', () => {
    expect(w['vehicle/falcon-9'].lit).toEqual(['go']); expect(w['vehicle/starship'].lit).toEqual(['']);
    expect(w['company/spacex'].lit).toEqual(['', '', 'go', '']); expect(w['company/rocket-lab'].lit).toEqual(['hold']); expect(w['station/tiangong'].lit).toEqual(['live']); expect(w['station/mir'].lit).toEqual(['']);
  });
  it('nothing is empty, and every row leads to a page or a place that exists, or nowhere', () => {
    for (const t of things(lib)) { const o = w[t.path]; expect(o.text, t.path).toBeTruthy(); expect(o.lit.length).toBe(t.c.length); for (const f of o.facts) expect(f.every(x => typeof x === 'string' && x), t.path + f).toBe(true); for (const r of o.rows) { expect(r.length, t.path).toBe(3); if (r[2]) expect(lib.at[r[2]] || get(...r[2].split('/')), t.path + ' ' + r[2]).toBeTruthy(); } expect(JSON.stringify(o)).not.toMatch(/undefined|NaN|null,null/); }
  });
  it('without the archive the catalogue still stands there, with nothing that could be out of date', () => {
    const e = library({ ...data, families: [], launches: [], fleet: null }); expect(e.halls.every(h => h.stops.length > 0)).toBe(true); expect(things(e).filter(t => t.path.startsWith('vehicle/')).length).toBeGreaterThan(12);
    for (const p of Object.keys(KNOWN).filter(p => p.startsWith('vehicle/') && e.words[p])) { expect(e.words[p].line, p).toBe(''); expect(e.words[p].text).toBeTruthy(); }
  });
});

describe('what stands along the walls', () => {
  const pieces = [['stones', -40, -36, 1], ['cols', -38, 68, 1], ['stones', 40, 150, 1], ['ledge', -39, 221, 1, [0, 1, 0, 1]], ['slabs', -39, 60], ['cols', 40, 116], ['ledge', -39, 174], ['slabs', 39, 222]].map(([n, x, y, first, tree]) => ({ n, x, y, first, tree })), at = nature(pieces, 3), rows = Array.from({ length: 200 }, (_, j) => at(j));
  it('starts as it was drawn, then goes on for ever without the same stretch twice in a row', () => {
    expect(rows[0].map(r => r.i)).toEqual([0, 1]); expect(rows[1].map(r => r.i)).toEqual([2, 3]);
    rows.forEach((r, j) => { expect(r.length).toBeGreaterThan(0); expect(r.length).toBeLessThan(5); for (const { i, dy } of r) { expect(Math.abs(dy % LONG)).toBe(0); expect(Math.abs(pieces[i].y + dy - j * LONG)).toBeLessThan(130); if (j > 2) expect(rows[j - 1].some(q => q.i === i)).toBe(false); } });
    expect(new Set(rows.map(r => r.map(q => q.i).join())).size).toBeGreaterThan(12);
  });
  it('trees stay rare, and it is the same hall every time', () => { let last = -9; rows.forEach((r, j) => { if (r.some(q => pieces[q.i].tree)) { expect(j - last).toBeGreaterThan(2); last = j; } }); const b = nature(pieces, 3); expect(b(150)).toEqual(rows[150]); });
  it('people keep to the walkway', () => { for (let k = 0; k < 200; k++) for (const [x] of people(k, 5)) expect(Math.abs(x)).toBeLessThanOrEqual(4.4); });
});

describe('the end of the walls at the first stop', () => {
  it('shows behind a rocket as tall as Starship in every window but a narrow one, so the stop moves a stretch further in', () => { for (const [w, h] of [[2546, 1434], [2536, 1427], [1280, 800], [1180, 900], [1000, 800]]) expect(endShows(172, w / h)).toBe(true); expect(endShows(172, 768 / 1024)).toBe(false); });
  it('does not show at any other first stop in an ordinary window, which stays as it was', () => { for (const back of [122, 138, 150]) for (const [w, h] of [[2546, 1434], [1920, 1080], [1280, 800], [768, 1024]]) expect(endShows(back, w / h)).toBe(false); });
  it('shows at each of them in a very wide window', () => { for (const back of [138, 150]) expect(endShows(back, 3440 / 1300)).toBe(true); });
});
