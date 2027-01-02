// @vitest-environment happy-dom
// every Starship flight is drawn as it went, not as it was planned
import { describe, it, expect } from 'vitest';
import { FLIGHTS, asFlown, recordOf, source, tail } from '../src/launch/outcome.js';
import { launchPath } from '../src/launch/path.js';
import { flightAt, thrustAt, M, sub, dot, nrm } from '../src/close/flight.js';
import { partsAt } from '../src/close/near/parts.js';
import { phasesOf } from '../src/launch/LaunchDay.js';
import { telemetry } from '../src/launch/telemetry.js';

const plan = [[-30, 'GO for Launch', ''], [0, 'Liftoff', ''], [141, 'Stage 2 Separation', ''], [395, 'Stage 1 Landing', ''], [489, 'SECO-1', ''], [81154, 'Starship Catch', '']];
const raw = (d, f) => ({ id: d, net: d + 'T12:00:00Z', status: [1, 7, 8, 9].includes(f.n) ? 'Failure' : 'Success', rocket: 'Starship', mission: 'Flight ' + f.n, orbit: f.n > 13 ? 'LEO' : 'Sub', site: 'SpaceX Starbase', lat: f.n > 11 ? 25.99677 : 25.9962, lon: f.n > 11 ? -97.15799 : -97.154423, timeline: plan, boosters: [{ serial: 'B' + f.n, landing: { attempt: true, success: false, whereAbbr: 'OLM-B', kindAbbr: 'RTLS' } }] });
const all = Object.entries(FLIGHTS).map(([d, f]) => { const l = asFlown(raw(d, f)), P = launchPath(l); return { n: f.n, f, l, P, L: { l, P } }; }), no = n => all.find(x => x.n === n);
const ground = (a, b) => 6371 * Math.acos(Math.min(1, dot(nrm(a), nrm(b)))), alt = p => (Math.hypot(...p) - 1) * 6371;

describe('what each Starship flight did', () => {
  it('has a record for all sixteen, in order, each told in words', () => { expect(all.map(x => x.n)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1)); for (const x of all) { expect(x.f.story.length).toBeGreaterThan(30); const t = x.f.tl.map(e => e[0]); expect(t, 'F' + x.n).toEqual(t.slice().sort((a, b) => a - b)); } });
  it('catches only the boosters and ships that were caught', () => {
    expect(all.filter(x => x.f.booster && x.f.booster.how === 'catch').map(x => x.n)).toEqual([5, 7, 8, 16]); expect(all.filter(x => x.f.ship.how === 'catch').map(x => x.n)).toEqual([15, 16]);
    for (const x of all) { const F = flightAt(x.L, x.f.booster ? x.f.booster.t : 100); expect(F.catchAt != null, 'booster of ' + x.n).toBe([5, 7, 8, 16].includes(x.n)); expect(F.shipCatchAt != null, 'ship of ' + x.n).toBe([15, 16].includes(x.n)); }
  });
  it('Flight 15: no booster at the tower; it ends over the Gulf and is gone, the arms stay open', () => {
    const { L, P } = no(15), F = flightAt(L, 395), G = flightAt(L, 400); expect(ground(P.booster.at(395).p, P.pad)).toBeGreaterThan(5); expect(F.boost.fade).toBe(1); expect(G.boost.fade).toBe(0); expect(G.arms.open).toBe(1); expect(G.catchAt).toBe(null);
    expect(telemetry(L, 400).booster.ended).toBe('Lost'); expect(telemetry(L, 400).cat).toBe(null); expect(L.l.boosters[0].landing.say).toMatch(/Catch called off/);
  });
  it('brings every ship that splashed down to its sea, belly first and then upright', () => {
    for (const x of all.filter(x => x.f.ship.how === 'water')) { const t = x.f.ship.t, e = x.P.at(t), ll = [Math.asin(nrm(e.p)[2]) * 57.3, Math.atan2(e.p[1], e.p[0]) * 57.3]; expect(alt(e.p), 'F' + x.n).toBeLessThan(.02);
      if (x.n === 14) { expect(ll[0]).toBeGreaterThan(23); expect(ll[0]).toBeLessThan(32); expect(ll[1]).toBeGreaterThan(-165); expect(ll[1]).toBeLessThan(-148); } else { expect(ll[0], 'F' + x.n).toBeCloseTo(-19, 0); expect(ll[1], 'F' + x.n).toBeCloseTo(107, 0); }
      const flat = flightAt(x.L, t - 60).ship, up = flightAt(x.L, t - .5).ship; expect(Math.abs(dot(flat.Y, nrm(flat.p))), 'F' + x.n).toBeLessThan(.25); expect(dot(up.Y, nrm(up.p)), 'F' + x.n).toBeGreaterThan(.97); expect(telemetry(x.L, t + 1).ship.ended).toBe('In the water'); }
  });
  it('loses a craft where it was lost', () => {
    const h = (n, who) => { const x = no(n), r = x.f[who], S = flightAt(x.L, r.t - .1)[who === 'ship' ? 'ship' : 'boost']; expect(flightAt(x.L, r.t + 1)[who === 'ship' ? 'ship' : 'boost'].fade, `${who} of ${n}`).toBe(0); return alt(S.p); };
    expect(h(1, 'ship')).toBeCloseTo(29, -1); expect(h(2, 'booster')).toBeCloseTo(90, -1); expect(h(2, 'ship')).toBeCloseTo(149, -1); expect(h(3, 'booster')).toBeLessThan(1); expect(h(3, 'booster')).toBeGreaterThan(.3); expect(h(3, 'ship')).toBeCloseTo(65, 0); expect(h(9, 'booster')).toBeLessThan(2); expect(h(9, 'ship')).toBeCloseTo(59, 0);
  });
  it('Flight 1 never stages, and turns over before it is destroyed', () => { const { L } = no(1), up = t => { const S = flightAt(L, t).ship; return dot(S.Y, nrm(S.p)); }; for (const t of [100, 180, 240]) expect(flightAt(L, t).stacked).toBe(true); expect(up(160)).toBeGreaterThan(0); expect(Math.min(...Array.from({ length: 50 }, (_, i) => up(185 + i)))).toBeLessThan(-.9); });
  it('burns no engine that had failed', () => { expect(thrustAt(no(12).L, 200).boost).toEqual([0, 0, 0]); expect(thrustAt(no(12).L, 375).boost).toEqual([0, 0, 0]); expect(thrustAt(no(8).L, 520).ship).toEqual([0, 0]); expect(thrustAt(no(2).L, 203).boost).toEqual([0, 0, 0]); });
  it('moves without a jump, in every flight', () => { for (const x of all) for (const who of ['ship', 'boost']) { const end = who === 'ship' ? x.f.ship.t : x.f.booster ? x.f.booster.t : 200; for (let t = 5; t < Math.min(end, 5000) - 1; t += 1) { const a = flightAt(x.L, t)[who], b = flightAt(x.L, t + 1)[who]; if (!a || !b) continue; expect(Math.hypot(...sub(b.p, a.p)) / M, `${who} of ${x.n} at ${t}`).toBeLessThan(9200); } } });
  it('works out its moving parts at any moment', () => { for (const x of all) for (const t of [-5, 60, 200, 420, 600, 2000, x.f.ship.t - 30, x.f.ship.t, x.P.tEnd]) { const q = partsAt(x.L, t); for (const s of [q.ship, q.boost]) if (s) expect(s.eng.every(e => Number.isFinite(e.thr + e.tx + e.tz)), `F${x.n} T+${t}`).toBe(true); } });
  it('says what it rests on, and never changes a launch it knows nothing about', () => {
    expect(source(no(15).l)).toMatch(/Events as flown/); expect(source(no(8).l)).toMatch(/today’s Starship/); expect(source({ status: 'Failure' })).toMatch(/shows the plan, not what happened/); expect(source({ status: 'Success' })).toMatch(/flight plan/);
    for (const l of [{ id: 'x', net: '2026-11-13T22:47:00Z', status: 'Success', rocket: 'Falcon 9' }, { id: 'y', net: '2026-11-13T22:47:00Z', status: 'Go', rocket: 'Starship' }, { id: 'z', net: '2027-01-31T00:00:00Z', status: 'Success', rocket: 'Starship' }]) { expect(recordOf(l)).toBe(null); expect(asFlown(l)).toBe(l); }
    expect(asFlown(no(15).l)).toBe(no(15).l);
  });
  it('a later flight whose catch failed does not end on the tower either', () => { const l = raw('2027-05-01', { n: 20 }), P = launchPath(l); expect(ground(P.booster.at(395).p, P.pad)).toBeGreaterThan(5); expect(flightAt({ l, P }, 400).catchAt).toBe(null); });
});
describe('the end of a replay', () => { it('is watched ten seconds past a splashdown or a loss, and the closed card says what happened', () => { expect(tail(no(14).l)).toBe(10); expect(tail(no(15).l)).toBe(0); expect(no(14).P.tEnd).toBe(11322); expect(telemetry(no(14).L, 11320).ship.ended).toBe('In the water');
    const F = telemetry(no(1).L, 246); expect([F.ship.ended, F.booster.ended, F.ship.n, F.booster.n]).toEqual(['Lost', 'Lost', 0, 0]); for (const n of [1, 2, 3, 7, 8, 9]) { const ev = no(n).l.timeline, p = phasesOf(ev, -600, 9000, true); expect(p[p.length - 1], 'F' + n).toEqual([no(n).f.ship.t, 9000, 'FLIGHT OVER']); expect(p.some(x => x[2] === 'LANDING'), 'F' + n).toBe(false); } expect(thrustAt(no(14).L, 11313).ship[0]).toBe(0); }); });
