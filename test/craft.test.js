// The finished craft up close: the same loader for the ship and for Super Heavy.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { Ship } from '../src/close/near/ship.js';
import { match } from '../src/close/near/stage.js';
import { ENGINES } from '../src/close/engines.js';
const craft = j => Object.assign(Object.create(Ship.prototype), { j, lv: 0 }), j = JSON.parse(readFileSync('public/models/near/ship.mesh.json', 'utf8'));

describe('how finely a craft is drawn', () => {
  it('goes by its size on the screen', () => { const s = craft(j); expect(s.level(40)).toBe(0); expect(s.level(10)).toBe(1); expect(s.level(2)).toBe(2); expect(s.level(40)).toBe(0); });
  it('does not flicker when the camera hovers at a step', () => { const s = craft(j), seen = new Set(); s.level(10); for (let i = 0; i < 40; i++) seen.add(s.level(18 + (i % 2 ? .9 : -.9))); expect([...seen]).toEqual([1]); s.level(30); seen.clear(); for (let i = 0; i < 40; i++) seen.add(s.level(18 + (i % 2 ? .9 : -.9))); expect([...seen]).toEqual([0]); });
});
it('turns only the part that is named', () => { const P = craft(j).places({ aft_flap_left: .5 }, 0, []), m = n => [...P.find(([q]) => q.name === n)[1]]; expect(m('aft_flap_left')[0]).not.toBeCloseTo(1, 2); expect(m('aft_flap_right')[0]).toBeCloseTo(1, 6); });
it('finds every one of the 33 engines in a file that counts them another way round', () => {
  const rings = ENGINES.superHeavy.rings, from = rings.flatMap((r, k) => Array.from({ length: r.n }, (_, i) => { const a = r.a + i * 2 * Math.PI / r.n; return { x: Math.cos(a) * r.r, z: Math.sin(a) * r.r, ring: k }; }));
  const to = [[20, 9, 4.285], [10, 18, 2.575], [3, 60, 1.1]].flatMap(([n, a, r], k) => Array.from({ length: n }, (_, i) => { const w = (a + i * 360 / n) * Math.PI / 180; return { at: [Math.sin(w) * r, 0, Math.cos(w) * r], ring: 2 - k }; })), m = match(from, to);
  expect(new Set(m).size).toBe(33); m.forEach((n, i) => expect(to[n].ring).toBe(from[i].ring));
});
