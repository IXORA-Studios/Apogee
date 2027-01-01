// @vitest-environment happy-dom
// The key that keeps a thing, and the nights coming in from the launch data while Apogee runs.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { h, render } from 'preact';
import { KeepKey } from '../src/keep/KeepKey.js';
import { isKept, unkeep, readBook, KEY } from '../src/keep/store';

const tick = () => new Promise(r => setTimeout(r, 20));
let el; beforeEach(() => { localStorage.clear(); el = document.createElement('div'); document.body.append(el); }); afterEach(() => { render(null, el); el.remove(); vi.unstubAllGlobals(); });
const key = () => el.querySelector('button');

describe('the key', () => {
  it('says Keep, then Kept, then Keep again, and shows it is pressed', async () => {
    render(h(KeepKey, { path: 'vehicle/falcon-9', name: 'Falcon 9' }), el); expect(key().textContent).toBe('Keep'); expect(key().getAttribute('aria-pressed')).toBe('false');
    key().click(); await tick(); expect(key().textContent).toBe('Kept'); expect(key().getAttribute('aria-pressed')).toBe('true'); expect(key().className).toContain('sunk'); expect(isKept('vehicle/falcon-9')).toBe(true);
    key().click(); await tick(); expect(key().textContent).toBe('Keep'); expect(isKept('vehicle/falcon-9')).toBe(false);
  });
  it('follows a change made somewhere else', async () => { render(h(KeepKey, { path: 'station/iss', name: 'ISS' }), el); key().click(); await tick(); unkeep('station/iss'); await tick(); expect(key().textContent).toBe('Keep'); });
  it('says it on the key when there is no room', async () => {
    render(h(KeepKey, { path: 'station/iss', name: 'ISS' }), el); const real = localStorage; vi.stubGlobal('localStorage', { getItem: k => real.getItem(k), setItem: () => { throw new DOMException('x', 'QuotaExceededError'); }, removeItem() {} });
    key().click(); await tick(); expect(key().textContent).toBe('No room left'); expect(key().getAttribute('aria-pressed')).toBe('false');
  });
  it('a pad or a booster has none: the wing has no place for them', () => { render(h(KeepKey, { path: 'pad/87', name: 'Pad' }), el); expect(key()).toBe(null); });
});

describe('from the launch data to a night', () => {
  it('a followed launch gets one when the data says it flew, with Apogee open: lit, and only once', async () => {
    vi.resetModules(); const t0 = Date.now() - 60e3, L = { id: 'N1', name: 'Falcon 9 | Starlink', net: new Date(t0 + 30e3).toISOString(), status: 'Go', provider: 'SpaceX', rocket: 'Falcon 9 Block 5', mission: 'Starlink', lat: 28.56, lon: -80.58, pad: 'SLC-40', site: 'Cape Canaveral', orbit: 'LEO' };
    let file = { at: '2027-01-01T00:00:00Z', src: 't', launches: [L], recent: [] }; const asked = []; vi.stubGlobal('fetch', async u => { asked.push(String(u)); return { ok: true, status: 200, json: async () => (String(u).includes('launches.json') ? file : {}) }; });
    localStorage.setItem('apogee.ll2.calls', JSON.stringify(Array(8).fill(Date.now())));   // the direct line to Launch Library stays shut
    const ll = await import('../src/sky/launches'), { watchNights, onNight } = await import('../src/keep/nights'), st = await import('../src/keep/store'), heard = vi.fn(); onNight(heard);
    await ll.loadLaunches(); ll.watch(ll.launchById('N1')); watchNights(); expect(st.readBook().nights).toEqual({});
    file = { ...file, at: '2027-01-01T00:10:00Z', launches: [], recent: [{ ...L, status: 'In Flight' }] }; await ll.reload(); expect(st.readBook().nights.N1).toMatchObject({ there: 1, status: 'In Flight' }); expect(heard).toHaveBeenCalledTimes(1);
    file = { ...file, at: '2027-01-01T00:20:00Z', recent: [{ ...L, status: 'Success' }] }; await ll.reload(); expect(st.readBook().nights.N1.status).toBe('Success'); expect(heard).toHaveBeenCalledTimes(1);
    ll.unwatch('N1'); await ll.reload(); expect(st.readBook().nights.N1.there).toBe(1); expect(asked.some(u => /thespacedevs/.test(u))).toBe(false);
  });
});
