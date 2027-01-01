// @vitest-environment happy-dom
// What a person keeps, and the nights they were there: stored on the device, never lost to a second tab or a broken file.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import { KEY, readBook, keep, unkeep, isKept, setNight, dropNight, clean, onBook, copyText, readCopy, bringBack, heal, emptyBook } from '../src/keep/store';
import { judge, isLiftoff, segmentWorthIt, addSegment, type Segment } from '../src/keep/nights';

const T0 = Date.parse('2026-12-21T00:58:00Z'), MIN = 60e3;
const launch = (o: any = {}) => ({ id: 'L1', name: 'Starship | Flight 16', net: new Date(T0).toISOString(), prec: 'SEC', status: 'Success', provider: 'SpaceX', rocket: 'Starship V3', mission: 'Flight 16', orbit: 'LEO', pad: 'Orbital Launch Pad 2', site: 'SpaceX Starbase, TX, USA', tz: 'America/Chicago', lat: 25.997, lon: -97.157, live: false, ...o }) as any;
const run = (o: any = {}) => judge({ launches: [launch(o.launch)], watch: o.watch ?? { L1: { at: T0 - 864e5 } }, open: o.open ?? [], nights: o.nights ?? {}, now: o.now ?? T0 + 30 * MIN });

beforeEach(() => { vi.unstubAllGlobals(); localStorage.clear(); });
const refuse = (name: string, reads = true) => { const real = localStorage, no = () => { throw new DOMException('no', name); }; vi.stubGlobal('localStorage', { getItem: (k: string) => (reads ? real.getItem(k) : no()), setItem: no, removeItem: no }); return real; };

describe('keeping a thing', () => {
  it('goes in with one tap and out with another', () => {
    expect(keep('vehicle/falcon-9', 'Falcon 9')).toBe('ok'); expect(isKept('vehicle/falcon-9')).toBe(true);
    expect(unkeep('vehicle/falcon-9')).toBe('ok'); expect(isKept('vehicle/falcon-9')).toBe(false);
  });
  it('takes only rockets, stations, missions and makers', () => { expect(keep('pad/87', 'Pad')).toBe('no'); expect(keep('__proto__', 'x')).toBe('no'); expect(Object.keys(readBook().fav)).toHaveLength(0); });
  it('a second tab’s change is still there after this tab writes', () => {
    keep('vehicle/falcon-9', 'Falcon 9');
    const other = JSON.parse(localStorage.getItem(KEY)!); other.fav['station/iss'] = { at: 5, n: 'ISS' }; other.nights.N = { id: 'N', net: new Date(T0).toISOString(), status: 'Success', there: 1, at: 5 }; localStorage.setItem(KEY, JSON.stringify(other));
    keep('mission/hubble', 'Hubble');
    expect(Object.keys(readBook().fav).sort()).toEqual(['mission/hubble', 'station/iss', 'vehicle/falcon-9']); expect(readBook().nights.N.there).toBe(1);
  });
  it('tells everyone who draws it, also when another tab changed it', () => {
    const f = vi.fn(), off = onBook(f); keep('vehicle/falcon-9', 'Falcon 9'); expect(f).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new StorageEvent('storage', { key: KEY })); expect(f).toHaveBeenCalledTimes(2); off(); unkeep('vehicle/falcon-9'); expect(f).toHaveBeenCalledTimes(2);
  });
  it('says when the storage is full, and leaves what was there alone', () => {
    keep('vehicle/falcon-9', 'Falcon 9'); const before = localStorage.getItem(KEY);
    const real = refuse('QuotaExceededError'); expect(keep('station/iss', 'ISS')).toBe('full'); expect(real.getItem(KEY)).toBe(before); expect(isKept('station/iss')).toBe(false);
  });
  it('says when the browser allows no storage at all', () => {
    refuse('SecurityError', false);
    expect(readBook()).toEqual(emptyBook()); expect(keep('station/iss', 'ISS')).toBe('blocked');
  });
});

describe('broken and older data', () => {
  for (const [name, raw] of [['not JSON', '{"v":1,"fav":{'], ['null', 'null'], ['a list', '[1,2]'], ['a number', '7'], ['wrong insides', '{"v":1,"fav":[3],"nights":"x"}']] as const)
    it(`${name} reads as empty and never throws`, () => { localStorage.setItem(KEY, raw); expect(readBook().fav).toEqual({}); expect(readBook().nights).toEqual({}); expect(keep('station/iss', 'ISS')).toBe('ok'); expect(isKept('station/iss')).toBe(true); });
  it('one broken entry costs only itself', () => {
    const b = clean({ v: 1, fav: { 'station/iss': { at: 1, n: 'ISS' }, 'vehicle/x': 7, 'evil/<b>': { at: 1, n: 'x' } }, nights: { A: { id: 'A', net: 'soon', status: 'Success' }, B: { id: 'B', net: '2026-12-21T00:58:00Z', status: 'Success', lat: 'x', there: true } } });
    expect(Object.keys(b.fav)).toEqual(['station/iss']); expect(Object.keys(b.nights)).toEqual(['B']); expect(b.nights.B.lat).toBe(null); expect(b.nights.B.there).toBe(1);
  });
  it('the broken text is put aside, not thrown away', () => { localStorage.setItem(KEY, '{"v":1,"fav":{'); keep('station/iss', 'ISS'); expect(localStorage.getItem(KEY + '.broken')).toBe('{"v":1,"fav":{'); });
});

describe('the second copy on the device', () => {
  const good = JSON.stringify({ v: 1, fav: { 'station/iss': { at: 1, n: 'ISS' } }, nights: {} });
  it('comes back by itself when the first is gone', () => { expect(heal(good)).toBe(true); expect(isKept('station/iss')).toBe(true); });
  it('comes back by itself when the first is broken', () => { localStorage.setItem(KEY, '{"v":'); expect(heal(good)).toBe(true); expect(isKept('station/iss')).toBe(true); });
  it('never brings back what was taken out on purpose', () => { keep('station/iss', 'ISS'); unkeep('station/iss'); expect(heal(good)).toBe(false); expect(isKept('station/iss')).toBe(false); });
  it('a broken second copy changes nothing', () => { expect(heal('{{')).toBe(false); expect(heal(null)).toBe(false); expect(localStorage.getItem(KEY)).toBe(null); });
});

describe('the saved file', () => {
  it('goes out and comes back whole', () => {
    keep('vehicle/falcon-9', 'Falcon 9'); setNight(run()[0]); const text = copyText(); localStorage.clear();
    const r = bringBack(readCopy(text)!); expect(r).toEqual({ ok: 'ok', things: 1, nights: 1 }); expect(isKept('vehicle/falcon-9')).toBe(true); expect(readBook().nights.L1.mission).toBe('Flight 16');
  });
  it('joins what is here instead of replacing it, and a night you were at stays one', () => {
    setNight({ ...run()[0], there: 1 }); const older = JSON.parse(copyText()); older.nights.L1.there = 0; older.fav['station/iss'] = { at: 1, n: 'ISS' };
    keep('vehicle/falcon-9', 'Falcon 9'); expect(bringBack(readCopy(JSON.stringify(older))!)).toEqual({ ok: 'ok', things: 1, nights: 0 });
    expect(Object.keys(readBook().fav).sort()).toEqual(['station/iss', 'vehicle/falcon-9']); expect(readBook().nights.L1.there).toBe(1);
  });
  it('refuses a file that is something else', () => { for (const t of ['', 'hello', '{}', '[]', '{"app":"Other","kind":"wing"}']) expect(readCopy(t)).toBe(null); });
});

describe('when a launch becomes a night', () => {
  it('only a real liftoff counts', () => { for (const s of ['In Flight', 'Success', 'Failure', 'Partial Failure']) expect(isLiftoff(s)).toBe(true); for (const s of ['Go', 'TBD', 'TBC', 'Hold', null, undefined, '']) expect(isLiftoff(s as any)).toBe(false); });
  it('T-0 passing isn’t a liftoff; hold, scrub and recycle give none', () => { for (const status of ['Go', 'Hold', 'TBD', 'TBC']) expect(run({ launch: { status }, open: [[T0 - 5 * MIN, T0 + 20 * MIN, 'now']] })).toEqual([]); });
  it('a rocket that is lost after liftoff does count', () => { const [n] = run({ launch: { status: 'Failure' } }); expect(n).toMatchObject({ id: 'L1', status: 'Failure' }); });
  it('followed, with Apogee closed: it hangs there, unlit', () => expect(run()[0].there).toBe(0));
  it('followed, with Apogee open on any page at liftoff: lit', () => expect(run({ open: [[T0 - 10 * MIN, T0 + 5 * MIN, '']] })[0].there).toBe(1));
  it('closed a minute and a half before liftoff isn’t there', () => expect(run({ open: [[T0 - 60 * MIN, T0 - 1.5 * MIN, '']] })[0].there).toBe(0));
  it('not followed, its page or the countdown up: lit', () => { for (const p of ['L1', 'now']) expect(run({ watch: {}, open: [[T0 - MIN, T0 + MIN, p]] })[0].there).toBe(1); });
  it('not followed, and something else on the screen: nothing', () => { for (const p of ['', 'L2']) expect(run({ watch: {}, open: [[T0 - MIN, T0 + MIN, p]] })).toEqual([]); });
  it('following it only after it flew isn’t following it', () => expect(run({ watch: { L1: { at: T0 + 60 * MIN } }, now: T0 + 90 * MIN })).toEqual([]));
  it('one night for one launch, and the result comes in later', () => {
    const first = run({ launch: { status: 'In Flight' } })[0]; expect(run({ launch: { status: 'In Flight' }, nights: { L1: first } })).toEqual([]);
    const later = run({ nights: { L1: first } }); expect(later).toHaveLength(1); expect(later[0]).toMatchObject({ status: 'Success', at: first.at });
  });
  it('unfollowing afterwards changes nothing', () => { const n = run({ launch: { status: 'In Flight' } })[0]; expect(run({ watch: {}, nights: { L1: n } })[0]).toMatchObject({ status: 'Success', there: 0 }); });
  it('taken back stays taken back', () => { const n = { ...run()[0], there: 1 as const, by: 1 as const }; setNight(n); dropNight('L1'); expect(readBook().nights.L1.off).toBe(1); expect(run({ nights: readBook().nights, open: [[T0 - MIN, T0 + MIN, 'L1']] })).toEqual([]); });
  it('what you said yourself isn’t overruled', () => { const n = { ...run()[0], there: 0 as const, by: 1 as const }; expect(run({ nights: { L1: n }, open: [[T0 - MIN, T0 + MIN, 'L1']] })).toEqual([]); });
  it('a status “in flight” that was a mistake is taken out again', () => { const n = run({ launch: { status: 'In Flight' } })[0]; expect(run({ launch: { status: 'Hold' }, nights: { L1: n } })).toEqual([{ id: 'L1', gone: true }]); });
  it('keeps its own copy of what it shows, with the way it flew', () => { const [n] = run(); expect(n).toMatchObject({ rocket: 'Starship V3', mission: 'Flight 16', provider: 'SpaceX', pad: 'Orbital Launch Pad 2', lat: 25.997, lon: -97.157, net: new Date(T0).toISOString() }); expect(n.az).toBeGreaterThanOrEqual(0); expect(n.az).toBeLessThan(360); expect(JSON.stringify(n).length).toBeLessThan(600); });
  it('a launch without a place still gets its night', () => expect(run({ launch: { lat: null, lon: null } })[0]).toMatchObject({ lat: null, az: null }));
  it('when the liftoff time is corrected later, the night follows it', () => { const n = run({ launch: { status: 'In Flight' } })[0], net = new Date(T0 + 12 * MIN).toISOString(); expect(run({ launch: { net }, nights: { L1: n } })[0].net).toBe(net); });
});

describe('noting that Apogee was open', () => {
  const at = [T0];
  it('only near a launch; the rest of the day is nobody’s business', () => { expect(segmentWorthIt([T0 - 5 * MIN, T0 + MIN, ''], at)).toBe(true); expect(segmentWorthIt([T0 - 9 * 60 * MIN, T0 - 8 * 60 * MIN, ''], at)).toBe(false); });
  it('forgets after two weeks, and never grows past sixty', () => {
    let l: Segment[] = [[T0 - 20 * 864e5, T0 - 20 * 864e5 + MIN, '']]; for (let i = 0; i < 80; i++) l = addSegment(l, [T0 + i, T0 + i + 1, ''], T0); expect(l).toHaveLength(60); expect(l.every(s => s[0] >= T0)).toBe(true);
  });
});
