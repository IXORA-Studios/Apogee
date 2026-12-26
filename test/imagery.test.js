// The ground under a flight: what is asked for first, what is kept, and what a fast flight does not ask for at all.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Imagery, steps, EOX } from '../src/close/imagery.js';
import { CloseView } from '../src/close/Close.js';
import { GROUND } from '../src/close/lines.js';

let now, asked, puts; const gl = new Proxy({}, { get: (_, k) => k === 'getExtension' ? () => null : k === 'texSubImage3D' ? (...a) => { puts.push(a.slice(2, 5)); } : /^[A-Z0-9_]+$/.test(String(k)) ? 1 : () => ({}) });
beforeEach(() => { now = 1000; asked = []; puts = []; vi.spyOn(performance, 'now').mockImplementation(() => now); vi.stubGlobal('Image', class { set src(u) { this.u = u; asked.push(this); } }); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const Z = im => +im.u.match(/WGS84\/(\d+)/)[1], arrive = () => { const l = asked.splice(0); l.forEach(i => i.onload()); return l; };
const PX = 1e-5, settle = (im, lon, lat, px = PX) => { for (let i = 0; i < 80; i++) { im.update(lon, lat, px, true); arrive(); now += 500; } im.update(lon, lat, px, true); };

describe('the ground under a flight', () => {
  it('asks for the coarse pictures first, so there is something sharp enough everywhere before the finest come', () => {
    const im = new Imagery(gl, 8); im.update(-97, 26, PX, true); expect(asked.length).toBe(8); expect(new Set(asked.map(Z))).toEqual(new Set([6])); arrive(); now += 16; im.update(-97, 26, PX, true); arrive(); now += 16; im.update(-97, 26, PX, true); expect(new Set(asked.map(Z))).toEqual(new Set([7]));
  });
  it('fills every level once the ship stands still, and then asks for nothing more', () => { const im = new Imagery(gl, 8); settle(im, -97, 26); expect(im.n).toBe(8); expect([...im.a].every(x => x === 255)).toBe(true); expect(asked.length).toBe(0); expect(im.update(-97, 26, PX, true)).toBe(false); });
  it('gives the chip only the tiles that are new when it moves on by one', () => { const im = new Imagery(gl, 8); settle(im, -97, 26); puts = []; settle(im, -97 + 180 / 2 ** 13, 26); expect(puts.length).toBeGreaterThan(3); expect(puts.length).toBeLessThan(16); expect([...im.a].every(x => x === 255)).toBe(true); });
  it('changes one level, not all, when it comes a step nearer', () => { const im = new Imagery(gl, 5); settle(im, -97, 26, 4e-4); const top = Math.max(...im.lay); puts = []; settle(im, -97, 26, 2e-4); expect(Math.max(...im.lay)).toBe(top + 1); expect(puts.length).toBeLessThanOrEqual(3 * 16); expect(new Set(im.lay).size).toBe(5); });
  it('does not ask for tiles that would be gone before they come, and gets them when the flight slows down', () => {
    const im = new Imagery(gl, 8); let lon = -120; const seen = new Set(); for (let i = 0; i < 200; i++) { now += 33; lon += .033 * .3; im.update(lon, 26, PX, true); arrive().forEach(x => seen.add(Z(x))); }   // 30 km a second: a ship at 10×
    expect(seen.has(6)).toBe(true); expect(seen.has(8)).toBe(true); expect(Math.max(...[...seen].filter(z => z > 0))).toBeLessThan(11); expect(im.update(lon, 26, PX, true)).toBe(true);
    settle(im, lon, 26); expect([...im.a].every(x => x === 255)).toBe(true);
  });
  it('waits before it asks again for a tile that failed', () => { const im = new Imagery(gl, 8); im.update(0, 0, PX, true); const l = asked.splice(0), u = l.map(i => i.u); l.forEach(i => i.onerror()); now += 100; im.update(0, 0, PX, true); expect(asked.some(i => u.includes(i.u))).toBe(false); asked.splice(0).forEach(i => i.onload()); now += 7000; im.update(0, 0, PX, true); expect(asked.some(i => u.includes(i.u))).toBe(true); });
  it('reaches as far with few levels as with many', () => { expect(steps(13, 8)).toEqual([13, 12, 11, 10, 9, 8, 7, 6]); expect(steps(13, 5)).toEqual([13, 12, 11, 9, 7]); expect(steps(5, 8)).toEqual([5, 4]); expect(EOX.maxZ).toBe(13); });
});

describe('the camera beside a ship', () => {
  it('turns the way the hand goes: what stands in front follows the mouse, sideways and up and down', () => {
    const s = x => ({ x, t: x, v: 0 }), at = (head, tilt) => ({ __proto__: CloseView.prototype, W: 1000, H: 700, oy: 0, ox: 0, alt: 1e-3, lon: s(-97), lat: s(26), ld: s(Math.log(1e-4)), head: s(head), tilt: s(tilt), focus: 'ship', pts: new Map([[1, [0, 0]]]), g: { x0: 0, y0: 0, lx: 0, ly: 0, moved: true }, xy: e => e.at, kick() {}, maxTilt: () => 88 });
    for (const head of [0, 70, 200, -130]) {
      const v = at(head, 60), a = v.view(), mid = a.T, front = mid.map((x, i) => x + a.zA[i] * 2e-5), p = v.proj(a, front); v.move({ pointerId: 1, at: [60, 0] }); const q = v.proj(v.view(), front); expect(q[0]).toBeGreaterThan(p[0] + 5);
      const w = at(head, 60), b = w.view(), f2 = b.T.map((x, i) => x + b.zA[i] * 2e-5), r = w.proj(b, f2); w.move({ pointerId: 1, at: [0, 60] }); expect(w.proj(w.view(), f2)[1]).toBeGreaterThan(r[1] + 5);
    }
  });
  it('hides a path behind the horizon where the horizon is drawn, not some way in front of it', () => { const h = 1.2 / 6371, dip = r => Math.acos(Math.sqrt(r) / (1 + h)); expect(Math.abs(dip(GROUND) - dip(1)) * 180 / Math.PI).toBeLessThan(.06); });
});
