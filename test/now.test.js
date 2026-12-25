// @vitest-environment happy-dom
// Now on a large monitor: the week as a plan, who is aboard, and the last flights. The page's size decides in CSS what is shown; the contents are checked here.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { h, render as draw } from 'preact';

const T0 = new Date(2026, 11, 25, 12, 0, 0).getTime(), D = 864e5, H = 36e5;
const L = (id, dt, over = {}) => ({ id, name: 'Falcon 9 | ' + id, mission: id, rocket: 'Falcon 9 Block 5', provider: 'SpaceX', providerAbbr: 'SpX', net: new Date(T0 + dt).toISOString(), prec: 'SEC', status: 'Go', site: 'SLC-40, Cape Canaveral', families: ['spacex'], rocketStats: { height: 70, diameter: 3.7 }, vids: [], crew: [], boosters: [], ...over });
const NAMES = [{ name: 'Anil Menon', role: 'Flight Engineer', agency: 'NASA', expedition: '' }, { name: 'Pyotr Dubrov', role: 'Commander', agency: 'RFSA', expedition: '' }];
let box, app;
async function mount(list, recent, people = NAMES) {
  vi.resetModules(); vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'setInterval', 'requestAnimationFrame'] }); vi.setSystemTime(T0); globalThis.ResizeObserver = class { observe() {} disconnect() {} }; globalThis.IntersectionObserver = class { observe() {} disconnect() {} };
  vi.stubGlobal('fetch', async url => { const u = String(url), j = o => ({ ok: true, status: 200, json: async () => o, headers: { get: () => null } }); if (u.includes('launches.json')) return j({ v: 1, at: new Date(T0 - 6e5).toISOString(), src: 'LL2', launches: list, recent, stats: {} }); if (u.includes('stations.json')) return j({ v: 1, stations: [{ id: 4, name: 'International Space Station', crew: 2, expeditions: [], docked: [], people }] }); return { ok: false, status: 404, json: async () => ({}) }; });
  const la = await import('../src/sky/launches'), st = await import('../src/sky/stations'), { Logic } = await import('../src/proto/logic.js'), { default: template } = await import('../src/proto/template.js'); await la.loadLaunches(); await st.loadStations();
  class App extends Logic { constructor(p) { super(p); app = this; } render() { return template(this.renderVals()); } } box = document.createElement('div'); document.body.append(box); draw(h(App, { tab: 'Now', scenario: 'Live', motion: false }), box);
}
const $$ = s => [...box.querySelectorAll(s)], txt = e => e.textContent;
beforeEach(() => { localStorage.clear(); document.body.innerHTML = ''; });
afterEach(() => { if (box) { draw(null, box); box = null; } vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('Now on a large monitor', () => {
  it('puts every launch of the week under its own day, three to a day, the rest as a number', async () => {
    await mount([L('Today', 5 * H), L('A', D), L('B', D + H), L('C', D + 2 * H), L('D', D + 3 * H), L('Soon', 6 * D, { prec: 'DAY' }), L('Next week', 8 * D)], []);
    const days = $$('.nwp>div').map(d => [...d.querySelectorAll('.nwi')].map(txt)); expect(days).toHaveLength(7); expect(days[0]).toEqual(['Today17:00']); expect(days[1]).toEqual(['A12:00', 'B13:00', '+2']); expect(days[6]).toEqual(['SoonNET']); expect(days.flat().join()).not.toContain('Next week');
    expect($$('.nwd span').map(txt)[1]).toBe('Sat 26'); for (const b of $$('.nwp button.nwi:not(.nwmore)')) expect(b.getAttribute('aria-label')).toMatch(/, \w+day/);
  });
  it('marks the next one and what has already flown', async () => { await mount([L('Gone', -2 * H, { status: 'In Flight' }), L('First', 2 * H), L('Second', 4 * H)], []); const c = Object.fromEntries($$('.nwi').map(b => [b.querySelector('b').textContent, b.className])); expect(c.Gone).toContain('did'); expect(Object.values(c).filter(x => x.includes('nxt'))).toHaveLength(1); });
  it('names who is aboard, the commander first, and says nothing while there are no names', async () => { await mount([L('A', D)], []); expect($$('.ncrew').map(txt)).toEqual(['Pyotr Dubrov, Anil Menon']); draw(null, box); await mount([L('A', D)], [], []); expect($$('.ncrew')).toHaveLength(0); });
  it('shows the last four flights, newest first, with how they went', async () => {
    const R = (id, dt, status) => L(id, dt, { status }); await mount([L('A', D)], [R('Old', -9 * D, 'Success'), R('One', -5 * H, 'Success'), R('Two', -3 * D, 'Failure'), R('Three', -4 * D, 'Partial Failure'), R('Four', -5 * D, 'Success')]);
    expect($$('.nfn b').map(txt)).toEqual(['One', 'Two', 'Three', 'Four']); expect($$('.nfo').map(txt)).toEqual(['Success', 'Failed', 'Partly failed', 'Success']); expect($$('.nfo .seam').map(e => e.className)).toEqual(['seam lit', 'seam rose', 'seam amb', 'seam lit']); expect($$('.nfn>span:last-child').map(txt)).toEqual(['5 h ago', '3 days ago', '4 days ago', '5 days ago']);
    app.navGo = vi.fn(); $$('.nfi')[1].click(); expect(app.navGo).toHaveBeenCalledWith({ tab: 'launches', launch: 'Two' }, 'Now');
  });
  it('has no such row before anything has flown', async () => { await mount([L('A', D)], []); expect($$('.nflown')).toHaveLength(0); });
  it('fills the height in CSS: the tiles ask the stack for its size, and the plan, the names and the flights are off until there is room', () => { const css = readFileSync('public/styles.css', 'utf8'); expect(css).toContain('container:nst/size'); expect(css).toMatch(/\.nwp,\.ncrew,\.nflown,\.nwd i\{display:none\}/); expect(css).toMatch(/\.ncols\{display:grid;[^}]*height:100%/); });
});
