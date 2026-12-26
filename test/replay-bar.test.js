// @vitest-environment happy-dom
// The replay panel on a phone can be pulled down to a slim bar, and the flight goes on in the same drum.
import { describe, it, expect, vi, beforeEach } from 'vitest'; import { render } from 'preact'; import { html } from '../src/proto/html.js';
import { ReplayPanel, lands } from '../src/launch/ReplayPanel.js'; import { VDrum } from '../src/launch/VDrum.js'; import { launchPath } from '../src/launch/path.js';
const l = { rocket: 'Starship', site: 'Starbase', lat: 25.99677, lon: -97.15799, orbit: 'LEO', net: '2026-12-21T21:14:00Z', mission: 'Flight 16', timeline: [[0, 'Liftoff'], [140, 'Stage 2 Separation'], [488, 'SECO-1'], [80400, 'Atmospheric Entry'], [81129, 'Ship Catch']], boosters: [] };
describe('where a pull lands', () => {
  it('goes down after a real pull or a flick, and springs back after a small one', () => { expect(lands(false, 120, 0)).toBe(true); expect(lands(false, 40, .9)).toBe(true); expect(lands(false, 40, 0)).toBe(false); expect(lands(false, -80, -1)).toBe(false); });
  it('comes up again just as easily', () => { expect(lands(true, -40, 0)).toBe(false); expect(lands(true, -8, -.6)).toBe(false); expect(lands(true, -8, 0)).toBe(true); expect(lands(true, 60, 1)).toBe(true); });
});
describe('the panel', () => {
  beforeEach(() => { document.body.innerHTML = ''; globalThis.ResizeObserver = class { observe() {} disconnect() {} }; HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (t, k) => (k === 'measureText' ? () => ({ width: 10 }) : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : t[k] ?? (() => {})), set: (t, k, v) => ((t[k] = v), true) }); globalThis.Path2D = class {}; window.matchMedia = () => ({ matches: true }); });
  it('changes its shape from the grip without losing the drum, the time or the play', async () => {
    const box = document.createElement('div'); document.body.append(box); const shift = vi.fn(); render(html`<${ReplayPanel} L=${{ l, P: launchPath(l) }} dark=${false} start=${100} onShift=${shift} />`, box); await new Promise(r => setTimeout(r, 60));
    const p = box.querySelector('.rpanel'), g = box.querySelector('.rpgrip'), cv = box.querySelector('canvas'), play = () => box.querySelector('.rpctl .rpk').getAttribute('aria-label'); expect(play()).toBe('Pause'); expect(g.getAttribute('aria-expanded')).toBe('true');
    g.click(); await new Promise(r => setTimeout(r, 60)); expect(p.classList.contains('low')).toBe(true); expect(g.getAttribute('aria-expanded')).toBe('false'); expect(box.querySelector('canvas')).toBe(cv); expect(play()).toBe('Pause'); expect(shift).toHaveBeenCalled();
    g.click(); await new Promise(r => setTimeout(r, 60)); expect(p.classList.contains('low')).toBe(false); render(null, box);
  });
  it('turns the drum on its side when it is thin: a pull to the left runs the flight forward', () => {
    const d = new VDrum({ l, preview: true, replay: true }); d.cv = { clientWidth: 240, clientHeight: 44, getBoundingClientRect: () => ({ left: 10, top: 5 }) }; expect(d.flat()).toBe(true); expect(d.W()).toBe(240); expect(d.local({ clientX: 60, clientY: 9 })).toBe(50);
    d.cv = { clientWidth: 300, clientHeight: 150, getBoundingClientRect: () => ({ left: 10, top: 5 }) }; expect(d.flat()).toBe(false); expect(d.W()).toBe(150); expect(d.local({ clientX: 60, clientY: 9 })).toBe(4);
  });
});
