// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { render } from 'preact';
import { lookLimit } from '../src/close/flight.js';
import globe from '../src/proto/globe.js';
import { rocketArt } from '../src/proto/rockets.js';
import { Logic } from '../src/proto/logic.js';
import template from '../src/proto/template.js';
import { launchPath } from '../src/launch/path.js';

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

describe('zooming the globe with the keys', () => {
  const at = zt => ({ gv: { zt, zoom: zt, touch: 0 }, closeOn: false, closeV: null, gC: [100, 100], gUnproj: () => null, gKick: vi.fn(), openClose: vi.fn(), state: {} });
  it('steps in and out between its ends', () => { const g = at(2); globe.gZoomTo.call(g, 3.2); expect(g.gv.zt).toBe(3.2); globe.gZoomTo.call(g, 1.5); expect(g.gv.zt).toBe(1.5); globe.gZoomTo.call(g, .9); expect(g.gv.zt).toBe(1); expect(g.openClose).not.toHaveBeenCalled(); });
  it('carries on at both ends: down to the ground, and out to the Moon', () => { const a = at(6), b = at(1); globe.gZoomTo.call(a, 9.6); expect(a.openClose).toHaveBeenCalledWith({}); globe.gZoomTo.call(b, .6); expect(b.openClose).toHaveBeenCalledWith({ space: 'moon' }); });
});

describe('next-up rocket silhouettes', () => {
  it('renders every family silhouette without Landing Soon text or .nrsoon', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      for (const rocket of ['Starship', 'Falcon 9', 'Falcon Heavy', 'Ariane 6', 'Electron', 'Unknown']) {
        render(rocketArt(rocket, 380, rocket), host);
        const svg = host.querySelector('.nrm.nrs svg.nrk');
        expect(svg, `missing silhouette for ${rocket}`).toBeTruthy();
        expect(svg.querySelector('path')?.getAttribute('d')).toBeTruthy();
        expect(host.querySelector('.nrsoon')).toBeNull();
        expect(host.textContent).not.toContain('Landing Soon');
      }
    } finally {
      render(null, host);
      host.remove();
    }
    const css = readFileSync(resolve(__dirname, '../public/styles.css'), 'utf8');
    expect(css).not.toContain('.nrsoon');
    expect(css).toContain('.nrs{justify-content:center}');
  });

  it('renders Now slice at 390, 768 and 1280 in light and dark with no console errors', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      for (const width of [390, 768, 1280]) {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
        for (const dark of [false, true]) {
          const inst = new Logic({ tab: 'Now', dark, scenario: 'Hours out (confirmed)', motion: false });
          render(template(inst.renderVals()), host);
          expect(host.querySelector('.nrm.nrs svg.nrk')).toBeTruthy();
          expect(host.textContent).not.toContain('Landing Soon');
        }
      }
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      render(null, host);
      host.remove();
      errSpy.mockRestore();
    }
  });
});

describe('launch panel tilt and status copy', () => {
  const ctx = { p2: n => String(n).padStart(2, '0'), inStr: () => '1h', lpS: null, state: {}, lpSetT: vi.fn(), enterRp: vi.fn(), navGo: vi.fn(), setState: vi.fn() };
  const baseLaunch = {
    id: 'f16', mission: 'Starlink Group 31-3 (Starship Flight 16)', rocket: 'Starship', site: 'SpaceX Starbase, TX, USA',
    lat: 25.99677, lon: -97.15799, net: '2026-12-21T12:00:00Z', orbit: 'LEO', status: 'Success', boosters: [], timeline: [],
  };
  it('labels an estimated orbit with ° est. and the flight plan reason', () => {
    const od = globe.lpOd.call(ctx, { l: baseLaunch, P: launchPath(baseLaunch) });
    expect(od.facts.find(f => f.k === 'Tilt')).toEqual({ k: 'Tilt', v: '30.4', u: '° est.' });
    expect(od.over).toBe('Path estimated from the flight plan · matched to its webcast');
  });
  it('labels a measured orbit with ° and measured status line', () => {
    const measured = { ...baseLaunch, incMeasured: 30.4 };
    const od = globe.lpOd.call(ctx, { l: measured, P: launchPath(measured) });
    expect(od.facts.find(f => f.k === 'Tilt')).toEqual({ k: 'Tilt', v: '30.4', u: '°' });
    expect(od.over).toBe('Path from the measured orbit');
  });
  it('renders measured and estimated orbit panels cleanly at 390, 768 and 1280 in light and dark with no console errors', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      for (const width of [390, 768, 1280]) {
        Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
        for (const dark of [false, true]) {
          for (const launch of [baseLaunch, { ...baseLaunch, incMeasured: 30.4 }]) {
            const P = launchPath(launch);
            const inst = new Logic({ tab: 'In orbit', dark, scenario: 'Hours out (confirmed)', motion: false });
            inst.lpSel = () => ({ id: launch.id, net: launch.net, l: launch, P });
            render(template(inst.renderVals()), host);
            const text = host.textContent || '';
            if (P.measured) {
              expect(text).toContain('30.4°');
              expect(text).not.toContain('° est.');
              expect(text).toContain('Path from the measured orbit');
            } else {
              expect(text).toContain('30.4° est.');
              expect(text).toContain('Path estimated from the flight plan · matched to its webcast');
            }
          }
        }
      }
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      render(null, host);
      host.remove();
      errSpy.mockRestore();
    }
  });
});

describe('zooming the globe', () => {
  // the stage of a large monitor with the side panel floating over its right side: the globe's middle is not the stage's middle
  const app = (over = {}) => ({ ...globe, rw: 2536, state: {}, gv: { lon: 12, lat: 34, zoom: 1, zt: 1.4, za: null }, ...over }), W0 = 2536, H0 = 1331, Wv = W0 - 454, base = H0 * .4;
  const zoom = (a, x, y) => { const mid = a.gMid(W0, H0, Wv); a.gR = base * a.gv.zoom; a.gC = mid; const p = a.gUnproj(x ?? mid[0], y ?? mid[1]); a.gv.za = { p, x: x ?? mid[0], y: y ?? mid[1] }; for (let i = 0; i < 200 && a.gZoomStep(1 / 60, base, mid); i++) { /* until it has arrived */ } a.gR = base * a.gv.zoom; return p; };
  it('sits in the middle of what the panel leaves free', () => { expect(app().gMid(W0, H0, Wv)).toEqual([Wv / 2, H0 * .53]); expect(app({ rw: 390 }).gMid(390, 700, 390)).toEqual([195, 700 * .53]); expect(app({ rw: 390, state: { rpm: 'x' } }).gMid(390, 700, 390)[1]).toBe(140); });
  it('never turns it when the zoom is at its middle', () => { const a = app(); zoom(a); expect(a.gv.zoom).toBe(1.4); expect(a.gv.lon).toBeCloseTo(12, 6); expect(a.gv.lat).toBeCloseTo(34, 6); });
  it('keeps the point under the pointer where it is', () => { const a = app(), x = Wv / 2 + 180, y = H0 * .53 - 90, p = zoom(a, x, y), q = a.gUnproj(x, y); for (let i = 0; i < 3; i++) expect(q[i]).toBeCloseTo(p[i], 6); });
  it('comes back to the same view when it is undone', () => { const a = app(), x = Wv / 2 - 260, y = H0 * .5; zoom(a, x, y); a.gv.zt = 1; zoom(a, x, y); expect(a.gv.lon).toBeCloseTo(12, 4); expect(a.gv.lat).toBeCloseTo(34, 4); });
});
