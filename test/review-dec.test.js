// @vitest-environment happy-dom
// What the review of 26 Dec found: things that could wait for ever, or repeat for ever.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { waiting } from '../src/boot/Loader.js';
import { Ship } from '../src/close/near/ship.js';
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); document.body.innerHTML = ''; });

describe('waiting', () => {
  it('shows the loader once the start has gone, when the page still loads', () => { vi.useFakeTimers(); vi.stubGlobal('matchMedia', () => ({ matches: true })); document.body.innerHTML = '<div id="boot"></div><main></main>'; const m = document.querySelector('main'), w = waiting(m, 'Opening');
    vi.advanceTimersByTime(2000); expect(m.children.length).toBe(0); document.getElementById('boot').remove(); vi.advanceTimersByTime(400); expect(m.querySelector('.ix-load')).toBeTruthy(); w.free(); vi.advanceTimersByTime(2000); expect(m.children.length).toBe(0); });
});
describe('a picture of the ship that does not come', () => {
  it('is not asked for again with every frame', async () => { const f = vi.fn(async () => ({ ok: false, status: 404 })); vi.stubGlobal('fetch', f); const s = Object.assign(Object.create(Ship.prototype), { t: {}, busy: {} }); await expect(s.pic('', 'new', false)).rejects.toThrow(); for (let i = 0; i < 50; i++) await s.pic('', 'new', false); expect(f).toHaveBeenCalledTimes(1); });
});
