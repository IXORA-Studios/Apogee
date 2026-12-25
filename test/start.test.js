// @vitest-environment happy-dom
// The app's start and its loader: nothing of the app may show first, and the loader's mark, ring and lock follow what really happens.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { Loader, waiting } from '../src/boot/Loader.js';
import { ring, flower, slats, blade } from '../src/boot/flower.js';

let now = 0, q = [];
beforeEach(() => { document.body.innerHTML = '<div id="host"></div>'; now = 0; q = []; vi.useFakeTimers(); vi.stubGlobal('requestAnimationFrame', f => q.push(f)); vi.stubGlobal('cancelAnimationFrame', () => {}); vi.spyOn(performance, 'now').mockImplementation(() => now); vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} })); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const run = s => { for (let i = 0; i < s * 50; i++) { now += 20; const l = q; q = []; l.forEach(f => f(now)); } }, host = () => document.getElementById('host');

describe('the first picture', () => {
  const html = readFileSync('index.html', 'utf8');
  it('is the closed bud, before the app, without a file to wait for', () => { expect(html.indexOf('id="boot"')).toBeLessThan(html.indexOf('id="app"')); expect(html).toMatch(/<div id="app"><\/div>/); expect(html).toMatch(/\.bud\{background:url\(data:image\/webp/); expect(html.indexOf('#boot{')).toBeLessThan(html.indexOf('</head>')); });
  it('asks for its sharp picture in the page itself, before any script file', () => { expect(html.indexOf("i.src=n+'.webp'")).toBeGreaterThan(html.indexOf('id="boot"')); expect(html.indexOf("i.src=n+'.webp'")).toBeLessThan(html.indexOf('src="/src/boot/start.js"')); });
  it('is never blown up on a large screen: every film and still has a point for each point of a 2560 px monitor or a large phone', () => {
    for (const [n, w, h] of [['wide-dark', 2560, 1600], ['wide-light', 2560, 1600], ['tall-dark', 1290, 2796], ['tall-light', 1290, 2796]]) {
      const b = readFileSync(`public/start/${n}.webp`), i = b.indexOf(Buffer.from([0x9d, 0x01, 0x2a])); expect([b.readUInt16LE(i + 3) & 0x3fff, b.readUInt16LE(i + 5) & 0x3fff]).toEqual([w, h]);
      for (const f of ['.mp4', '.hevc.mp4']) { const m = readFileSync(`public/start/${n}${f}`), t = m.indexOf('tkhd'), len = m.readUInt32BE(t - 4), at = t - 4 + len; expect([m.readUInt32BE(at - 8) / 65536, m.readUInt32BE(at - 4) / 65536], n + f).toEqual([w, h]); }
    }
  });
});
describe('the loader', () => {
  it('stays the mark for a short wait, becomes a ring after five seconds, and is the mark again when the end is near', () => {
    const l = new Loader(host(), 'Opening Explore'); expect(host().textContent).toBe('Opening Explore'); run(4.5); expect(l.m).toBeLessThan(.01); run(2); expect(l.m).toBeGreaterThan(.95); l.near(); run(1.5); expect(l.m).toBeLessThan(.02);
  });
  it('locks when done and is gone', async () => { const l = new Loader(host(), 'x'); run(2); const p = l.done(); run(.3); expect(Math.max(...l.K.t)).toBeLessThan(.7); run(.4); await p; expect(host().children.length).toBe(0); });
  it('doesn’t flash for something quick, and never shows under the start', async () => {
    const a = waiting(host(), 'x'); vi.advanceTimersByTime(200); await a.done(); vi.advanceTimersByTime(1000); expect(host().children.length).toBe(0);
    document.body.insertAdjacentHTML('beforeend', '<div id="boot"></div>'); waiting(host(), 'x'); vi.advanceTimersByTime(2000); expect(host().children.length).toBe(0);
  });
  it('draws the same sixteen blades in all three states', () => { for (const B of [slats(), flower(), ring()]) { expect(B.length).toBe(16); for (const b of B) expect(blade(b)).not.toMatch(/NaN|undefined/); } });
});
