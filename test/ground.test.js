// The part of the planet's coarse grid that lies under the fine one is not painted twice (src/close/ground.js).
import { describe, it, expect } from 'vitest';
import { around } from '../src/close/ground.js';
const D = Math.PI / 180, NX = 480, NY = 240, cells = runs => { const on = new Uint8Array(NX * NY); for (const [a, n] of runs) { expect(a % 6 + n % 6).toBe(0); for (let i = a / 6; i < (a + n) / 6; i++) { expect(on[i]).toBe(0); on[i] = 1; } } return on; };
describe('the ground under the fine grid', () => {
  it('leaves out only cells that lie wholly under it, with a cell to spare on every side', () => {
    for (const [lon, lat, S, Sx] of [[-97.16, 25.99, 2, 2.3], [-80.6, 28.6, 8, 9.4], [12, -61, 5, 12], [0, 0, 2, 2]]) {
      const on = cells(around(NX, NY, (lon - Sx) * D, (lon + Sx) * D, (lat - S) * D, (lat + S) * D)); let gone = 0;
      for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) if (!on[j * NX + i]) { gone++; const w = i * .75 - 180, n = 90 - j * .75; expect(w - .75).toBeGreaterThanOrEqual(lon - Sx - 1e-9); expect(w + 1.5).toBeLessThanOrEqual(lon + Sx + 1e-9); expect(n + .75).toBeLessThanOrEqual(lat + S + 1e-9); expect(n - 1.5).toBeGreaterThanOrEqual(lat - S - 1e-9); }
      expect(gone).toBeGreaterThan(0);
    }
  });
  it('paints everything where the fine grid crosses the 180th meridian, and where it is too small to matter', () => {
    for (const a of [[179 * D, 183 * D, -2 * D, 2 * D], [-183 * D, -178 * D, 0, 4 * D], [0, .01, 0, .01]]) expect(around(NX, NY, ...a)).toEqual([[0, NX * NY * 6]]);
  });
});
