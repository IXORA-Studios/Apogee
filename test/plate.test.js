// The plate is also a code: where the stars stand on it is a fixed format, so these numbers must not move.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { unpackStars, skyOver, onPlate, guests, plateSvg, LIMIT } from '../src/keep/plate.js';
const b = readFileSync('public/stars.bin'), stars = unpackStars(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
const n = (o = {}) => ({ net: '2026-11-28T04:12:00Z', lat: 28.56, lon: -80.58, az: 43, status: 'Success', ...o });
const sky = o => skyOver(n(o).lat, n(o).lon, Date.parse(n(o).net), stars);

describe('the format', () => {
  it('overhead in the middle, horizon at the edge, north up, east right, evenly spaced', () => { expect(onPlate(90, 77)).toEqual([512, 512]); expect(onPlate(0, 0).map(Math.round)).toEqual([512, 88]); expect(onPlate(0, 90).map(Math.round)).toEqual([936, 512]); expect(Math.round(onPlate(45, 0)[1])).toBe(300); });
  it('the same stars by day, at dusk and at night', () => { expect(LIMIT).toEqual([2.6, 3.6, 5.1]); expect(sky().kind).toBe(2); expect(sky({ lat: 26, lon: -97.16, net: '2026-12-20T23:58:00Z' }).kind).toBe(1); expect(sky({ lat: 28.47, lon: -80.56, net: '2026-11-09T16:20:00Z' }).kind).toBe(0); });
  it('Polaris stands as high as the pad is north, and Sirius where it stood that night', () => { const s = sky().stars, polar = s.find(q => q[2] > 1.8 && q[2] < 2.2 && Math.abs(q[0] - 29.3) < .4 && (q[1] < 2 || q[1] > 358)); expect(polar).toBeTruthy(); const sirius = s[0]; expect(sirius[2]).toBeLessThan(-1.3); expect(sirius[0]).toBeCloseTo(22.5, 0); expect(sirius[1]).toBeCloseTo(125.5, 0); });
  it('the Moon and Saturn were up', () => { const k = sky(); expect(k.moon[0]).toBeCloseTo(29, 0); expect(k.moon[1]).toBeCloseTo(77.6, 0); expect(k.planets.map(p => p[0])).toContain('saturn'); expect(guests(k)).toContain('Moon'); });
});
describe('the drawing', () => {
  const at = s => [...s.matchAll(/class="ps">(.*?)<\/g>/gs)][0][1].match(/c[xy]="[\d.]+"/g).join();
  it('lit or unlit, light or dark: the stars stand in the same places', () => { const a = at(plateSvg(n(), { stars })); expect(at(plateSvg(n(), { stars, lit: false }))).toBe(a); expect(at(plateSvg(n(), { stars, dark: true }))).toBe(a); });
  it('a lost flight’s line stops on the way, and nothing cuts the rim', () => { expect(plateSvg(n(), { stars })).toContain('class="pc"'); expect(plateSvg(n({ status: 'Failure' }), { stars })).not.toContain('class="pc"'); expect(plateSvg(n({ status: 'Partial Failure' }), { stars })).toContain('class="pc"'); });
  it('a launch whose place nobody knows still gets a plate', () => { const s = plateSvg(n({ lat: null, lon: null, az: null }), { stars }); expect(s).toContain('<svg'); expect(s).not.toMatch(/NaN|undefined|null/); });
  it('never a broken number, all round the year and the world', () => { for (let i = 0; i < 60; i++) expect(plateSvg(n({ lat: -60 + i * 2, lon: -180 + i * 6, az: i * 6, net: new Date(Date.UTC(2026, 0, 1) + i * 6.13 * 864e5).toISOString() }), { stars, lit: i % 2 > 0, dark: i % 3 > 0 })).not.toMatch(/NaN|undefined|Infinity/); });
});
