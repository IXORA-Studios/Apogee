// @vitest-environment happy-dom
// How the wing is set out from what a person keeps.
import { describe, it, expect } from 'vitest';
import { library } from '../src/explore/halls/library.js';
import { wing, plateKey, nightOfKey } from '../src/explore/halls/wing.js';
import { sizeOf } from '../src/silhouettes/index.js';
import { COMPANIES, STATIONS, MISSIONS, VEHICLES } from '../src/explore/catalog.js';

const lib = library({ stations: STATIONS, missions: MISSIONS, companies: COMPANIES, vehicles: VEHICLES, now: Date.parse('2027-01-01T00:00:00Z'), timeZone: 'UTC' });
const fav = (...p) => Object.fromEntries(p.map((x, i) => [x, { at: 1000 - i, n: x.split('/')[1] }]));
const night = (i, o = {}) => ({ id: 'n' + i, net: new Date(Date.parse('2026-12-21T00:58:00Z') - i * 9 * 864e5).toISOString(), status: 'Success', there: 1, at: i, name: 'x', mission: 'Starlink ' + i, rocket: 'Falcon 9 Block 5', provider: 'SpaceX', pad: 'Space Launch Complex 40', site: 'Cape Canaveral SFS, FL, USA', lat: 28.5, lon: -80.5, az: 43, ...o });
const nights = n => Object.fromEntries(Array.from({ length: n }, (_, i) => ['n' + i, night(i)])), set = (f, n = {}) => wing(lib, { fav: f, nights: n }, { timeZone: 'UTC' });

describe('the wing', () => {
  it('nothing kept: one lit, empty island that says what to do', () => { const w = set({}); expect(w.hall.empty).toBe(true); expect(w.hall.stops).toHaveLength(1); expect(w.hall.stops[0].m[0].c).toEqual([]); expect(w.words['night/none'].line).toMatch(/Keep a rocket/); });
  it('nights first, then rockets, stations, missions, makers; what is missing is left out', () => {
    const w = set(fav('company/spacex', 'vehicle/falcon-9', 'mission/hubble', 'station/iss'), nights(2)); expect(w.hall.stops.map(s => s.name)).toEqual(['Nights', 'Rockets', 'Stations', 'Missions', 'Makers']);
    expect(set(fav('station/iss')).hall.stops.map(s => s.name)).toEqual(['Stations']);
  });
  it('the last thing kept stands in front, and nothing is larger than the hall', () => {
    const w = set(fav('vehicle/starship', 'vehicle/falcon-9', 'vehicle/electron')); expect(w.hall.stops[0].m.map(m => m.path)).toEqual(['vehicle/starship', 'vehicle/falcon-9', 'vehicle/electron']);
    for (const p of ['station/iss', 'mission/jwst', 'vehicle/starship']) { const c = set(fav(p)).hall.stops[0].m[0].c[0], [a, b, e] = sizeOf(c.k); expect((a - 2 * e) * c.s).toBeLessThan(51); expect((b - 2 * e) * c.s).toBeLessThan(58); }
  });
  it('sixty rockets are grouped by family, like in their own hall', () => { const all = lib.halls[0].stops.flatMap(s => s.m.map(m => m.path)); const w = set(fav(...all.slice(0, 60))); if (all.length > 24) { expect(w.hall.stops.length).toBeGreaterThan(1); expect(w.hall.stops.every(s => lib.halls[0].stops.some(q => q.name === s.name))).toBe(true); } expect(w.hall.stops.flatMap(s => s.m)).toHaveLength(Math.min(60, all.length)); });
  it('many nights go by year, and a full year by half', () => { expect(set({}, nights(24)).hall.stops.map(s => s.name)).toEqual(['Nights']); const s = set({}, nights(60)).hall.stops; expect(s.map(x => x.name)).toEqual(['July to December 2026', 'January to June 2026', 'Nights, 2025']); expect(s.reduce((a, x) => a + x.m.length, 0)).toBe(60); });
  it('a night taken down doesn’t hang', () => expect(set({}, { n0: night(0, { off: 1 }), n1: night(1) }).hall.stops[0].m.map(m => m.path)).toEqual(['night/n1']));
  it('lit, unlit and lost plates are different pictures of the same night', () => { const k = [night(0), night(0, { there: 0 }), night(0, { status: 'Failure' })].map(plateKey); expect(new Set(k).size).toBe(3); k.forEach(x => { expect(nightOfKey(x)).toBe('n0'); expect(sizeOf(x)).toEqual([20, 20, 0, 0]); }); });
  it('an unlit night asks once, and says no facts before it is answered', () => { const w = set({}, { n0: night(0, { there: 0 }) }).words['night/n0']; expect(w.line).toMatch(/Were you there\?/); expect(w.facts).toEqual([]); expect(w.rows.some(r => r[0] === 'Date')).toBe(true); });
  it('Starship’s flights go by their number, and no line repeats the name', () => { const w = set({}, { n0: night(0, { mission: 'Flight 16', rocket: 'Starship V3' }) }); expect(w.hall.stops[0].m[0].n).toBe('Starship, Flight 16'); expect(w.words['night/n0'].line).not.toBe('Flight 16'); });
  it('a rocket the data has forgotten keeps its place and its name', () => { const w = set({ 'vehicle/old-one': { at: 1, n: 'Old One' } }); expect(w.hall.stops[0].m[0]).toMatchObject({ n: 'Old One' }); expect(w.words['vehicle/old-one']).toBeTruthy(); });
  it('the shape of Starlink you kept is the one that stands there', () => { const l = MISSIONS.find(m => m.looks); if (!l) return; const look = `mission/${l.id}-${l.looks.at(-1).id}`, w = set({ ['mission/' + l.id]: { at: 1, n: 'x', look } }); expect(w.hall.stops[0].m[0].path).toBe(look); expect(w.at['mission/' + l.id]).toEqual([0, 0]); });
});
