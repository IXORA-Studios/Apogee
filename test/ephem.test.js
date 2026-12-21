import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { sunAt, moonAt, moonEcl, planetAt, orbitOf, toFixed, gmst, AU } from '../src/sky/ephem.js';

const D = Math.PI / 180, len = v => Math.hypot(...v), dir = (ra, de) => [Math.cos(de * D) * Math.cos(ra * D), Math.cos(de * D) * Math.sin(ra * D), Math.sin(de * D)];
const apart = (a, b) => Math.acos(Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / len(a) / len(b))) / D;

describe('where the Sun, the Moon and the planets are', () => {
  it('matches the worked example for the Moon in Meeus, ch. 47 (12 April 1992, 0h TD)', () => {
    const [l, b, km] = moonEcl(Date.UTC(1992, 3, 12) - 59e3);
    expect(Math.abs(l - 133.162655)).toBeLessThan(.1); expect(Math.abs(b + 3.229126)).toBeLessThan(.05); expect(Math.abs(km - 368409.7)).toBeLessThan(150);
  });
  it('puts the Sun on the equator at the March equinox and lowest at the December solstice', () => {
    const de = ms => Math.asin(sunAt(ms)[2] / len(sunAt(ms))) / D;
    expect(Math.abs(de(Date.UTC(2026, 2, 20, 14, 46)))).toBeLessThan(.02); expect(de(Date.UTC(2026, 11, 21, 20, 50))).toBeCloseTo(-23.44, 1);
  });
  it('stands the Sun over longitude 0 near noon in Greenwich', () => { const p = toFixed(sunAt(Date.UTC(2026, 3, 15, 12)), Date.UTC(2026, 3, 15, 12)); expect(Math.abs(Math.atan2(p[1], p[0]) / D)).toBeLessThan(.3); });
  it('has the Moon beside the Pleiades on the night of Starship Flight 16', () => { expect(apart(moonAt(Date.UTC(2026, 11, 21, 22, 45)), dir(56.87, 24.1))).toBeLessThan(2); });
  it('keeps every planet on the orbit drawn for it', () => {
    const ms = Date.UTC(2026, 11, 21), sun = sunAt(ms);
    for (const k of ['mercury', 'mars', 'neptune']) { const p = planetAt(k, ms).map((x, i) => x - sun[i]), near = Math.min(...orbitOf(k, ms, 720).map(q => len(q.map((x, i) => x - p[i])))); expect(near / len(p)).toBeLessThan(.01); }
    expect(len(planetAt('neptune', ms)) / AU).toBeGreaterThan(28);
  });
  it('turns the sky once a sidereal day', () => { const t = Date.UTC(2026, 11, 21); expect(Math.abs(gmst(t + 86164090.5) - gmst(t))).toBeLessThan(.001); });
});

describe('the packed stars', () => {
  const b = readFileSync(new URL('../public/stars.bin', import.meta.url));
  it('holds the naked-eye sky, brightest first', () => { expect(b.length % 6).toBe(0); expect(b.length / 6).toBeGreaterThan(5000); for (let i = 1; i < 200; i++) expect(b[i * 6 + 4]).toBeGreaterThanOrEqual(b[(i - 1) * 6 + 4]); });
  it('starts with Sirius, where Sirius is', () => { expect(apart(dir(b.readInt16LE(0) / 32767 * 180, b.readInt16LE(2) / 32767 * 90), dir(101.29, -16.72))).toBeLessThan(.4); });
});

describe('the chart of Earth and the Moon', () => {
  it('has the five Lagrange points where they belong', async () => {
    const { lagrange, grad, EARTH_X } = await import('../src/close/chart.js'), L = lagrange();
    expect(L.map(p => Math.round(Math.hypot(p.x - EARTH_X, p.y) * 384400 / 100) * 100)).toEqual([326400, 448900, 381700, 384400, 384400]);
    for (const p of L) expect(Math.hypot(...grad(p.x, p.y))).toBeLessThan(1e-6);
  });
  it('draws each line at one level of the potential', async () => {
    const { field, phi } = await import('../src/close/chart.js');
    for (const l of field()) { let lo = 1e9, hi = -1e9; for (let i = 0; i < l.p.length; i += 2) { const v = phi(l.p[i], l.p[i + 1]); lo = Math.min(lo, v); hi = Math.max(hi, v); } expect(hi - lo).toBeLessThan(.02); }
  });
});
