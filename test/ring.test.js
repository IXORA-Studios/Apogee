// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { ringOf, nextOn, placeOf, outlineOf } from '../src/launch/ring/order.js';
import { statusOf } from '../src/launch/LaunchesTab.js';

const NOW = Date.parse('2026-12-25T12:00:00Z'), at = h => new Date(NOW + h * 36e5).toISOString();
const L = (id, h, o = {}) => ({ id, name: id, net: at(h), prec: 'MIN', status: 'Go', rocket: 'Falcon 9 Block 5', ...o });
const ring = (list, recent = []) => ringOf(list, recent, statusOf, NOW);

describe('what stands on the ring', () => {
  it('stands in the order they leave, each at its own place', () => {
    const { items } = ring([L('b', 30), L('a', 5), L('c', 400)]);
    expect(items.map(o => o.id)).toEqual(['a', 'b', 'c']);
    expect(items[1].s).toBeGreaterThan(items[0].s); expect(items[2].s - items[1].s).toBeGreaterThan(items[1].s - items[0].s);
  });
  it('leaves out what has no day, and counts it', () => {
    const { items, rest } = ring([L('a', 5), L('m', 600, { prec: 'M', status: 'TBD' }), L('q', 900, { prec: 'Q1', status: 'TBD' })]);
    expect(items.map(o => o.id)).toEqual(['a']); expect(rest).toBe(2);
  });
  it('keeps the place of the last one flown, only that one', () => {
    const { items } = ring([L('a', 5)], [L('x', -80, { status: 'Success' }), L('y', -20, { status: 'Failure' })]);
    expect(items.map(o => [o.id, o.gone])).toEqual([['y', true], ['a', false]]); expect(nextOn(items, NOW)).toBe(1);
  });
  it('knows go, hold and not firm', () => {
    const { items } = ring([L('go', 5), L('hold', 6, { status: 'Hold' }), L('tbc', 7, { status: 'TBC' }), L('day', 50, { prec: 'DAY' })]);
    expect(items.map(o => o.state)).toEqual([1, 2, 0, 0]);
  });
  it('does not call a launch go when its time passed without a result', () => {
    const { items } = ring([L('late', -5), L('a', 5)]); expect(items[0].state).toBe(0); expect(nextOn(items, NOW)).toBe(1);
  });
  it('shows one launch once when both lists have it', () => {
    expect(ring([L('a', -2, { status: 'Success' })], [L('a', -2, { status: 'Success' })]).items).toHaveLength(1);
  });
  it('is fine with nothing at all', () => { const { items, rest } = ring([]); expect(items).toEqual([]); expect(rest).toBe(0); expect(nextOn(items, NOW)).toBe(0); expect(placeOf(items, NOW)).toBe(0); });
  it('finds a moment between two launches', () => { const { items } = ring([L('a', 10), L('b', 30)]); expect(placeOf(items, NOW + 20 * 36e5)).toBeCloseTo((items[0].s + items[1].s) / 2); });
  it('gives every rocket an outline', () => {
    expect(outlineOf(L('a', 1)).k).toBe('falcon9'); expect(outlineOf(L('a', 1, { rocket: 'Zhuque-3' })).k).toBe('#zhuque-3'); expect(outlineOf(L('a', 1, { rocket: 'H3-30' })).k).toBe('#h3-30'); expect(outlineOf(L('a', 1, { rocket: 'H3-22' })).k).toBe('h322');
    expect(outlineOf(L('a', 1, { rocket: 'Something New', rocketStats: { height: 33 } })).h).toBeCloseTo(33.4, 0); expect(outlineOf(L('a', 1, { rocket: null })).h).toBeGreaterThan(20);
  });
});

describe('the words beside it', async () => {
  const { clockOf, wordsOf } = await import('../src/launch/ring/Ring.js');
  const first = (o = {}, h = 30) => ring([L('a', h, { mission: 'Demo', provider: 'SpaceX', site: 'Starbase, TX, USA', ...o })]).items[0], say = (o, h) => { const x = first(o, h); return wordsOf(x, false, { items: [x], rest: 0 }, NOW).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); };
  it('counts only as precisely as the time is known', () => {
    expect(clockOf(first(), NOW)).toBe('<span>1</span><u>d</u><span>6</span><u>h</u>'); expect(clockOf(first({ prec: 'HR' }, 5), NOW)).toBe('<u>about</u><span>5</span><u>h</u>');
    expect(clockOf(first({ prec: 'DAY' }), NOW)).toBeNull(); expect(clockOf(first({ status: 'Hold' }), NOW)).toBeNull();
  });
  it('never promises a time during a hold', () => { const t = say({ status: 'Hold' }); expect(t).toContain('Hold'); expect(t).toContain('No new time yet'); expect(t).toContain('Was set for'); });
  it('says when it is not firm', () => { expect(say({ status: 'TBC' })).toContain('Not firm yet'); expect(say({ prec: 'DAY', status: 'TBD' })).toContain('Not before'); });
  it('writes names as text, never as markup', () => { const x = first({ mission: '<img src=x onerror=1>' }); expect(wordsOf(x, false, { items: [x], rest: 0 }, NOW)).not.toContain('<img'); });
  it('has something to say when there is nothing', () => { expect(wordsOf(undefined, false, { items: [], rest: 0 }, NOW)).toContain('Nothing on the ring'); });
});
