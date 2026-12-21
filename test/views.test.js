// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { lookLimit } from '../src/close/flight.js';
import globe from '../src/proto/globe.js';

const km = 1 / 6371;

describe('how far the camera may swing round a craft', () => {
  it('looks up into space from under a ship in orbit', () => { expect(lookLimit(275 * km, .17 * km)).toBe(175); });
  it('stops short of the ground when it is far below the ship', () => {
    for (const d of [300, 800, 2000]) { const t = lookLimit(275 * km, d * km) * Math.PI / 180, eye = 275 + d * Math.cos(t); expect(eye).toBeGreaterThan(0); expect(eye).toBeLessThan(1); }
  });
  it('never dips under the pad', () => {
    expect(lookLimit(0, .26 * km)).toBe(88);
    const t = lookLimit(.06 * km, .26 * km) * Math.PI / 180; expect(60 + 260 * Math.cos(t)).toBeGreaterThanOrEqual(29.9);
  });
});

describe('the way back from the ship to the globe', () => {
  const cv = split => ({ split, endSplit: vi.fn(), leave: vi.fn(), kick: vi.fn() });
  it('leaves the near view', () => { const c = cv(null); globe.leaveClose.call({ closeOn: true, closeV: c }); expect(c.leave).toHaveBeenCalledOnce(); expect(c.endSplit).not.toHaveBeenCalled(); });
  it('folds a split screen first', () => { const c = cv({ active: 1 }); globe.leaveClose.call({ closeOn: true, closeV: c }); expect(c.endSplit).toHaveBeenCalledWith(1); expect(c.leave).toHaveBeenCalledOnce(); });
  it('does nothing on the globe itself', () => { expect(() => globe.leaveClose.call({ closeOn: false, closeV: null })).not.toThrow(); });
});
