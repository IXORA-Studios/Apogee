// The pictures a craft is drawn into hold only the part of the picture it covers (src/close/near/pool.js).
import { describe, it, expect } from 'vitest';
import { Pool, needs, corner, STEP } from '../src/close/near/pool.js';
const full = { w: 2343, h: 1236 }, rect = (x, y, w, h) => ({ x, y, w, h });
const pool = (most = 3.9e6) => { const made = [], freed = []; return { made, freed, p: new Pool((w, h, fxd) => { const t = { w, h, fxd }; made.push(t); return t; }, t => freed.push(t), most) }; };
describe('the part of the picture that is held', () => {
  it('always covers what is asked for, begins at a whole step and stays inside the picture', () => {
    const { p } = pool(); let s = 5; const rnd = n => (s = s * 16807 % 2147483647) % n;
    for (let i = 0; i < 4000; i++) {
      const x = rnd(full.w - 20), y = rnd(full.h - 20), R = rect(x, y, 1 + rnd(full.w - x), 1 + rnd(full.h - y)), t = p.take(R, full, 2), [ox, oy] = corner(R, full, t);
      expect(ox % STEP + oy % STEP).toBe(0); expect(ox).toBeGreaterThanOrEqual(0); expect(oy).toBeGreaterThanOrEqual(0); expect(ox).toBeLessThanOrEqual(x); expect(oy).toBeLessThanOrEqual(y);
      expect(ox + t.w).toBeGreaterThanOrEqual(R.x + R.w); expect(oy + t.h).toBeGreaterThanOrEqual(R.y + R.h); expect(ox + t.w).toBeLessThan(full.w + STEP); expect(oy + t.h).toBeLessThan(full.h + STEP);
      expect(t.w % STEP + t.h % STEP).toBe(0); expect(p.all.reduce((a, b) => a + b.w * b.h, 0)).toBeLessThanOrEqual(3.9e6);
    }
  });
  it('is much smaller than the picture for a stack at the pad', () => { const [w, h] = needs(rect(1100, 90, 140, 1000), full); expect(w * h).toBeLessThan(full.w * full.h / 12); });
});
describe('what is made anew', () => {
  it('nothing while two craft move about in the picture', () => {
    const { p, made } = pool(); for (let i = 0; i < 600; i++) { p.take(rect(424 + i % 90, i % 150, 972, 1031), full, 2); p.take(rect(663 + i % 90, 700 + i % 100, 284, 436), full, 2); } expect(made.length).toBe(2);
  });
  it('little while a craft grows from small to the whole picture', () => {
    const { p, made } = pool(); for (let i = 0; i <= 500; i++) { const k = .05 + .95 * i / 500; p.take(rect(0, 0, Math.ceil(full.w * k), Math.ceil(full.h * k)), full, 2); } expect(made.length).toBeLessThan(13);
  });
  it('not one a picture when two large parts do not both fit: they share one', () => {
    const { p, made } = pool(3e6); for (let i = 0; i < 200; i++) { p.take(rect(0, 200, 2343, 760), full, 2); p.take(rect(500, 0, 1400, 1236), full, 2); } expect(made.length).toBeLessThan(5); expect(p.all.length).toBe(1);
  });
  it('the split view, four parts in two panes, settles', () => {
    const { p, made } = pool(), a = { w: 1267, h: 1337 }; for (let i = 0; i < 300; i++) for (const r of [rect(400, 0, 300, 1337), rect(450, 800, 200, 400), rect(0, 0, 1267, 1337), rect(200, 300, 500, 700)]) p.take(r, a, 2); expect(made.length).toBeLessThan(6);
  });
  it('one that is no longer used is given back', () => { const { p, freed } = pool(); p.take(rect(0, 0, 2343, 1236), full, 2); for (let i = 0; i < 300; i++) p.take(rect(900, 400, 100, 200), full, 2); expect(freed.length).toBe(1); expect(p.all.length).toBe(1); });
});
