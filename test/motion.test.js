// @vitest-environment happy-dom
// The "…" menu and the windows: one glass that comes out of its key, turns into the window of a row, and goes back into the key.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { h, render as preactRender } from 'preact';
import { buildPearlFrames, MORE_SQUASH_FRAMES, spring, place, lastPressed } from '../src/proto/plate.js';
import motion, { canStartDrag, shouldCloseOnRelease, attachDrag } from '../src/proto/motion.js';
import { Pane } from '../src/proto/Pane.js';
import { Logic } from '../src/proto/logic.js';
import template from '../src/proto/template.js';
import { html } from '../src/proto/html.js';
import { Palette } from '../src/search/Palette.js';
import routes from '../src/proto/routes.js';
import globe from '../src/proto/globe.js';
import settings from '../src/proto/settings.js';
import light from '../src/proto/light.js';
import planet from '../src/proto/planet.js';
import globeShaders from '../src/proto/globe-shaders.js';
import render from '../src/proto/render.js';

const F = { left: 974, top: 62, width: 286, height: 420 }, T = { left: 1216, top: 8, width: 44, height: 44, bottom: 52 };

describe('the Pearl drop', () => {
  it('goes through six exact frames from the key to the menu', () => {
    const f = buildPearlFrames(F, T), cx = T.left + T.width / 2;
    expect(f.map(x => x.offset)).toEqual([0, .22, .42, .64, .82, 1]);
    expect(f[0]).toEqual({ offset: 0, transform: `translate(${T.left - F.left}px, ${T.top - F.top}px) scale(${T.width / F.width}, ${T.height / F.height})`, borderRadius: '34%', opacity: 0 });
    expect(f[1].borderRadius).toBe('45% 45% 50% 50% / 30% 30% 70% 70%');
    expect(f[2].transform).toBe(`translate(${cx - 16 - F.left}px, ${T.bottom + 30 - F.top}px) scale(${32 / F.width}, ${36 / F.height})`);
    expect(f[3].transform).toBe(`translate(-6px, 8px) scale(${(F.width + 12) / F.width}, ${F.height * .86 / F.height})`);
    expect(f[4].transform).toBe(`translate(3px, -2px) scale(${(F.width - 6) / F.width}, ${F.height * 1.02 / F.height})`);
    expect(f[5]).toEqual({ offset: 1, transform: 'none', borderRadius: '18px', opacity: 1 });
  });
  it('rises when the window opens above its key', () => {
    const key = { left: 40, top: 700, width: 200, height: 44, bottom: 744 }, win = { left: 12, top: 90, width: 366, height: 560 }, f = buildPearlFrames(win, key, '24px'), y = i => +/translate\([^,]+, ([-\d.]+)px/.exec(f[i].transform)[1] + win.top;
    expect(y(1)).toBeLessThan(key.top); expect(y(2)).toBeLessThan(key.top - 40); expect(f[5]).toMatchObject({ transform: 'none', borderRadius: '24px' });
  });
  it('squashes the key', () => { expect(MORE_SQUASH_FRAMES.map(x => x.transform)).toEqual(['scaleY(1)', 'scaleY(.84) translateY(2px)', 'scaleY(1.05)', 'scaleY(1)']); });
  it('adds no duplicate method keys across the app\'s mixins', () => {
    const seen = new Set(); for (const m of [routes, globe, settings, light, planet, globeShaders, render, motion]) for (const k of Object.keys(m)) { expect(seen.has(k), `duplicate mixin key: ${k}`).toBe(false); seen.add(k); }
  });
});

describe('the spring that turns the menu into a window', () => {
  let t = 0, q = []; const run = (n = 1) => { for (let i = 0; i < n; i++) { t += 1000 / 60; const f = q; q = []; f.forEach(g => g(t)); } };
  beforeEach(() => { t = 1000; q = []; vi.spyOn(performance, 'now').mockImplementation(() => t); vi.stubGlobal('requestAnimationFrame', f => q.push(f)); vi.stubGlobal('cancelAnimationFrame', () => { q = []; }); });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
  it('arrives within half a second, then stops for good', () => { const log = [], done = vi.fn(), s = spring(x => log.push(x)); s.to(1, done); run(40); expect(done).toHaveBeenCalledOnce(); expect(log.at(-1)).toBe(1); expect(Math.max(...log)).toBeLessThan(1.05); expect(q).toHaveLength(0); });
  it('turns round half way without a jump', () => { const log = [], s = spring(x => log.push(x)), there = vi.fn(), back = vi.fn(); s.to(1, there); run(7); const mid = s.x; expect(mid).toBeGreaterThan(.2); expect(mid).toBeLessThan(.95); s.to(0, back); run(60);
    expect(there).not.toHaveBeenCalled(); expect(back).toHaveBeenCalledOnce(); expect(log.at(-1)).toBe(0); for (let i = 1; i < log.length; i++) expect(Math.abs(log[i] - log[i - 1])).toBeLessThan(.13); });
});

describe('where a window opens', () => {
  const at = (K, W = 1280, H = 800, w = 460, hh = 560, o) => place(K, W, H, w, hh, o);
  it('under its key when there is room', () => { expect(at({ left: 60, top: 100, width: 120, height: 44 })).toEqual({ x: 50, y: 154 }); });
  it('over it when there is none below', () => { expect(at({ left: 60, top: 700, width: 120, height: 44 })).toEqual({ x: 50, y: 130 }); });
  it('beside its middle when neither fits, always on the page', () => { const p = at({ left: 60, top: 380, width: 120, height: 44 }); expect(p.y).toBeGreaterThanOrEqual(62); expect(p.y + 560).toBeLessThanOrEqual(780); });
  it('in line with the key\'s nearer edge, and on a phone clear of the tab bar', () => { expect(at({ left: 1100, top: 100, width: 120, height: 44 }).x).toBe(1230 - 460); const p = at({ left: 24, top: 690, width: 340, height: 48 }, 390, 844, 366, 620, { bottom: 88, side: 12 }); expect(p.x).toBe(12); expect(p.y + 620).toBeLessThanOrEqual(844 - 88); });
  it('on the page even if the key has scrolled away', () => { const p = at({ left: 24, top: 2300, width: 340, height: 48 }, 390, 844, 366, 620, { bottom: 88, side: 12 }); expect(p.y).toBe(844 - 88 - 620); });
});

const pe = (type, clientY, pointerType = 'mouse', pointerId = 1) => new PointerEvent(type, { bubbles: true, clientY, pointerType, pointerId, button: 0 });

describe('pushing a window back into its key', () => {
  function glass() {
    document.body.innerHTML = `<div class="xmenu-scrim"></div><div class="xplate"><div class="xwin"><div class="xwh"><h2 class="xwt">About</h2><button class="x">X</button></div><div class="xwb"><p class="copy">Text</p><input type="checkbox"/><textarea></textarea><a href="#">link</a><canvas></canvas></div></div><div class="xwf"></div></div>`;
    const el = document.querySelector('.xplate'), scrim = document.querySelector('.xmenu-scrim'), body = document.querySelector('.xwb'); Object.defineProperty(el, 'offsetHeight', { value: 500, configurable: true }); return { el, scrim, body };
  }
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
  it('lets go past 110 px or with a flick, either way', () => { for (const s of [1, -1]) { expect(shouldCloseOnRelease(111 * s, 900)).toBe(true); expect(shouldCloseOnRelease(110 * s, 900)).toBe(false); expect(shouldCloseOnRelease(50 * s, 50)).toBe(true); expect(shouldCloseOnRelease(36 * s, 20)).toBe(false); expect(shouldCloseOnRelease(60 * s, 200)).toBe(false); } });
  it('starts at the head or the lower edge with anything, in the text only with a finger, never on a control', () => {
    const { el } = glass(), $ = s => el.querySelector(s); for (const t of ['mouse', 'touch', 'pen']) { expect(canStartDrag($('.xwf'), el, t)).toBe(true); expect(canStartDrag($('.xwt'), el, t)).toBe(true); expect(canStartDrag($('.x'), el, t)).toBe(false); }
    expect(canStartDrag($('.copy'), el, 'touch')).toBe(true); expect(canStartDrag($('.copy'), el, 'mouse')).toBe(false); for (const s of ['input', 'textarea', 'a', 'canvas']) expect(canStartDrag($(s), el, 'touch')).toBe(false);
  });
  it('follows the finger up from its lower edge, springs back when let go early, closes when pushed far, with a tick', () => {
    const vib = vi.fn(); Object.defineProperty(navigator, 'vibrate', { value: vib, configurable: true }); vi.useFakeTimers(); const { el, scrim } = glass(), onClose = vi.fn(), off = attachDrag(el, { win: () => true, scrim: () => scrim, onClose }), foot = el.querySelector('.xwf');
    let now = 1000; vi.spyOn(performance, 'now').mockImplementation(() => now);
    foot.dispatchEvent(pe('pointerdown', 700)); el.dispatchEvent(pe('pointermove', 694)); expect(el.style.height).toBe(''); el.dispatchEvent(pe('pointermove', 640)); expect(el.style.height).toBe('440px'); expect(Number(scrim.style.opacity)).toBeCloseTo(1 - 60 / 500, 3);
    now = 1600; el.dispatchEvent(pe('pointerup', 640)); expect(onClose).not.toHaveBeenCalled(); expect(el.style.height).toBe('500px'); vi.advanceTimersByTime(400); expect(el.getAttribute('style') || '').toBe(''); expect(scrim.style.opacity).toBe(''); expect(el.hasAttribute('data-drag')).toBe(false);
    foot.dispatchEvent(pe('pointerdown', 700)); el.dispatchEvent(pe('pointermove', 560)); expect(el.style.height).toBe('360px'); now = 2400; el.dispatchEvent(pe('pointerup', 560)); expect(onClose).toHaveBeenCalledOnce(); expect(vib).toHaveBeenCalledWith([8]); off();
  });
  it('can be pulled down by its head as well', () => {
    const { el, scrim } = glass(), onClose = vi.fn(), off = attachDrag(el, { win: () => true, scrim: () => scrim, onClose }); el.querySelector('.xwt').dispatchEvent(pe('pointerdown', 100, 'touch')); el.dispatchEvent(pe('pointermove', 240, 'touch')); expect(el.style.transform).toBe('translateY(140px)'); expect(el.style.height).toBe('500px'); el.dispatchEvent(pe('pointerup', 240, 'touch')); expect(onClose).toHaveBeenCalledOnce(); off();
  });
  it('leaves scrolling text to the finger until its end', () => {
    const { el, scrim, body } = glass(), onClose = vi.fn(); Object.defineProperty(body, 'scrollHeight', { value: 900, configurable: true }); Object.defineProperty(body, 'clientHeight', { value: 400, configurable: true });
    const off = attachDrag(el, { win: () => true, scrim: () => scrim, onClose }); off.ends(); expect(el.hasAttribute('data-more')).toBe(true); const copy = el.querySelector('.copy');
    copy.dispatchEvent(pe('pointerdown', 600, 'touch')); el.dispatchEvent(pe('pointermove', 400, 'touch')); expect(el.style.height).toBe('');   // up: there is more to read
    body.scrollTop = 500; off.ends(); expect(el.hasAttribute('data-more')).toBe(false); copy.dispatchEvent(pe('pointerdown', 600, 'touch')); el.dispatchEvent(pe('pointermove', 400, 'touch')); expect(el.style.height).toBe('300px'); off.cancel(); expect(el.getAttribute('style') || '').toBe(''); off();
  });
  it('stops at once when the window starts going by other means', () => { const { el, scrim } = glass(); let open = true; const onClose = vi.fn(), off = attachDrag(el, { win: () => open, scrim: () => scrim, onClose }); el.querySelector('.xwf').dispatchEvent(pe('pointerdown', 700)); el.dispatchEvent(pe('pointermove', 600)); open = false; el.dispatchEvent(pe('pointermove', 400)); el.dispatchEvent(pe('pointerup', 400)); expect(el.getAttribute('style') || '').toBe(''); expect(onClose).not.toHaveBeenCalled(); off(); });
});

// ---- the real app, with Web Animations that finish when told to
const origRO = globalThis.ResizeObserver, origIO = globalThis.IntersectionObserver, origAnimate = HTMLElement.prototype.animate, origRect = HTMLElement.prototype.getBoundingClientRect;
const flush = async () => { for (let i = 0; i < 6; i++) await Promise.resolve(); };
const key = (el, k, o = {}) => el.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...o }));
let anims, box, app;
function mountApp({ moves = true, dark = false } = {}) {
  globalThis.ResizeObserver = class { observe() {} disconnect() {} }; globalThis.IntersectionObserver = class { observe() {} disconnect() {} };
  anims = []; HTMLElement.prototype.animate = vi.fn(function (frames, opts) { let ok; const a = { el: this, frames, opts, finished: new Promise(r => { ok = r; }), playbackRate: 1, currentTime: 0, pause: vi.fn(), play: vi.fn(), cancel: vi.fn(() => { a.gone = true; ok(); }), end: () => ok(), effect: { setKeyframes: f => { a.frames = f; } } }; anims.push(a); return a; });
  HTMLElement.prototype.getBoundingClientRect = function () { const c = this.classList || { contains: () => false }, r = c.contains('xmore') ? T : c.contains('xplate') || c.contains('xmenu') ? F : c.contains('xwin') ? { left: 800, top: 62, width: 460, height: 700 } : c.contains('xlt') ? { left: 1030, top: 400, width: 90, height: 18 } : c.contains('xwt') ? { left: 862, top: 78, width: 120, height: 26 } : { left: 0, top: 0, width: 100, height: 20 }; return { ...r, right: r.left + r.width, bottom: r.top + r.height }; };
  box = document.createElement('div'); document.body.appendChild(box); class App extends Logic { constructor(p) { super(p); app = this; } render() { return template(this.renderVals()); } }
  preactRender(h(App, { tab: 'Now', dark, scenario: 'Hours out (confirmed)', motion: moves }), box); app.motionOn = () => moves; app.stepSwitch = () => {}; return app;
}
const $ = s => box.querySelector(s), settle = async (ms = 1400) => { vi.advanceTimersByTime(ms); await flush(); };

describe('the "…" menu and its windows in the app', () => {
  beforeEach(() => { document.body.innerHTML = ''; vi.useFakeTimers(); });
  afterEach(() => { if (box) { preactRender(null, box); box.remove(); box = null; } vi.useRealTimers(); vi.restoreAllMocks(); HTMLElement.prototype.animate = origAnimate; HTMLElement.prototype.getBoundingClientRect = origRect; globalThis.ResizeObserver = origRO; globalThis.IntersectionObserver = origIO; document.body.innerHTML = ''; });

  it('a pressed row turns the menu into its window: the same glass, one drop, the row\'s words as the title', async () => {
    mountApp(); app.openMore(); await flush(); expect(box.querySelectorAll('.xpearl')).toHaveLength(1); const glass = $('.xplate'); expect($('.xmore').getAttribute('aria-expanded')).toBe('true'); await settle(); expect(box.querySelectorAll('.xpearl')).toHaveLength(0);
    const words = $('[data-win="about"] .xlt').textContent; $('[data-win="about"]').click(); await flush();
    expect(app.state).toMatchObject({ win: 'about', winGo: 'in', winBack: true, more: false }); expect($('.xplate')).toBe(glass); expect($('.xmenu')).toBeTruthy(); expect($('.xwin')).toBeTruthy(); expect($('.xwt').textContent).toBe(words); expect(box.querySelectorAll('.xpearl')).toHaveLength(0); expect(glass.style.width).toBe('286px');
    vi.advanceTimersByTime(120); expect(parseFloat(glass.style.width)).toBeGreaterThan(300); await settle(); expect(app.state.winGo).toBe(''); expect($('.xmenu')).toBeNull(); expect(glass.getAttribute('style') || '').toBe(''); expect($('.xmenu-scrim').classList.contains('deep')).toBe(true);
  });
  it('goes back one step at a time: window, menu, page; the keyboard is where it belongs each time', async () => {
    mountApp(); $('.xmore').focus(); app.openMore(true); await flush(); await settle(); app.openWin('snd'); await flush(); expect(document.activeElement).toBe($('.xwin')); await settle();
    key(window, 'Escape'); await flush(); expect(app.state.winGo).toBe('back'); await settle(); expect(app.state).toMatchObject({ win: null, more: true }); expect(document.activeElement).toBe($('[data-win="snd"]')); expect($('.xplate').getAttribute('style') || '').toBe('');
    key(window, 'Escape'); await flush(); expect(app.state.moreClosing).toBe(true); expect(box.querySelectorAll('.xpearl')).toHaveLength(1); await settle(); expect($('.xplate')).toBeNull(); expect($('.xmenu-scrim')).toBeNull(); expect(document.activeElement).toBe($('.xmore'));
  });
  it('turns round half way, both ways, without losing its place', async () => {
    mountApp(); app.openMore(); await flush(); await settle(); app.openWin('fb'); await flush(); vi.advanceTimersByTime(100); const w = parseFloat($('.xplate').style.width); app.backWin(); await flush(); expect(app.state.winGo).toBe('back'); expect(Math.abs(parseFloat($('.xplate').style.width) - w)).toBeLessThan(20);
    vi.advanceTimersByTime(50); app.openWin('fb'); await flush(); expect(app.state.winGo).toBe('in'); await settle(); expect(app.state).toMatchObject({ win: 'fb', winGo: '' }); expect(document.activeElement).toBe($('.xwin'));
  });
  it('closes from anywhere into the key: open, half way, or still pouring out', async () => {
    mountApp(); app.openMore(); await flush(); await settle(); app.openWin('about'); await flush(); vi.advanceTimersByTime(90); app.closeMore(); await flush(); expect(box.querySelectorAll('.xpearl')).toHaveLength(1); await settle(); expect($('.xplate')).toBeNull(); expect(app.state).toMatchObject({ win: null, winGo: '', more: false, moreClosing: false, moreIn: false });
    app.openMore(); await flush(); vi.advanceTimersByTime(300); const poured = anims.filter(a => !a.gone && a.el.classList.contains('xpearl')); poured.forEach(a => { a.currentTime = 300; }); app.closeMore(); await flush(); expect(poured[0].playbackRate).toBe(-1.8); await settle(); expect($('.xplate')).toBeNull(); expect(box.querySelectorAll('.xpearl')).toHaveLength(0);
  });
  it('opening a window while the menu is still going in leaves no stray drop', async () => { mountApp(); app.openMore(); await flush(); await settle(); app.closeMore(); await flush(); expect(app.state.moreClosing).toBe(true); app.openAbout(); await flush(); expect(app.state).toMatchObject({ win: 'about', winBack: false, moreClosing: false }); expect(box.querySelectorAll('.xpearl')).toHaveLength(1); await settle(); expect(box.querySelectorAll('.xpearl')).toHaveLength(0); expect($('.xwin')).toBeTruthy(); });
  it('opened from search, it pours out of the "…" key and has no way back to a menu', async () => { mountApp(); app.openSnd(); await flush(); expect($('button.xwk')).toBeNull(); expect($('span.xwk')).toBeTruthy(); expect(box.querySelectorAll('.xpearl')).toHaveLength(1); await settle(); key(window, 'Escape'); await flush(); expect(app.state.moreClosing).toBe(true); await settle(); expect($('.xplate')).toBeNull(); });
  it('a press on the dimmed page, the "…" key, the cross and Done all close it', async () => { mountApp({ moves: false }); for (const sel of ['.xmenu-scrim', '.xmore', '.xwx button', '.pfloor .key[data-snd="confirm"]']) { app.openMore(); await flush(); app.openWin('about'); await flush(); expect($('.xwin')).toBeTruthy(); const el = sel.startsWith('.pfloor') ? $('.xwb ' + sel) : $(sel); el.click(); await flush(); expect($('.xplate'), sel).toBeNull(); } });
  it('moves nothing under reduced motion', async () => { mountApp({ moves: false }); anims.length = 0; app.openMore(true); await flush(); expect(document.activeElement).toBe($('.xmenu button')); expect(app.state.moreIn).toBe(true); app.openWin('snd'); await flush(); expect($('.xmenu')).toBeNull(); expect(document.activeElement).toBe($('.xwin')); app.backWin(); await flush(); expect(document.activeElement).toBe($('[data-win="snd"]')); app.closeMore(); await flush(); expect($('.xplate')).toBeNull(); expect(anims.filter(a => a.el.closest('.xhead'))).toHaveLength(0); });
  it('keeps Tab inside the window, and focuses the window itself so that no phone keyboard jumps up', async () => {
    mountApp({ moves: false }); app.openFb(); await flush(); const w = $('.xwin'), all = [...w.querySelectorAll('button:not([disabled]),input,textarea')]; expect(document.activeElement).toBe(w); expect(w.getAttribute('tabindex')).toBe('-1');
    key(w, 'Tab'); expect(document.activeElement).toBe(all[0]); key(all[0], 'Tab', { shiftKey: true }); expect(document.activeElement).toBe(all.at(-1)); key(all.at(-1), 'Tab'); expect(document.activeElement).toBe(all[0]);
  });
  it('never takes the keyboard away from a field that was pressed while it closes', async () => { mountApp(); const other = document.createElement('input'); document.body.append(other); app.openMore(); await flush(); await settle(); app.openWin('about'); await flush(); await settle(); app.closeMore(); await flush(); other.focus(); await settle(); expect($('.xplate')).toBeNull(); expect(document.activeElement).toBe(other); });
  it('takes taps in its first 200 ms without passing them on, and never lets them through while it closes', async () => {
    const css = readFileSync(resolve(__dirname, '../public/styles.css'), 'utf8'); expect(css).toContain('.xwin[data-busy]>*,.xmenu[data-busy]>*{pointer-events:none}');
    mountApp(); app.openAbout(); await flush(); expect($('.xwin').hasAttribute('data-busy')).toBe(true); $('.xwin').click(); await flush(); expect(app.state.win).toBe('about'); vi.advanceTimersByTime(210); expect($('.xwin').hasAttribute('data-busy')).toBe(false);
    await settle(); app.closeMore(); await flush(); expect($('.xwin').hasAttribute('data-busy')).toBe(true); for (const el of [$('.xplate'), $('.xwin'), $('.xmenu-scrim')]) expect(el.style.pointerEvents).toBe(''); $('.xmenu-scrim').click(); await flush(); expect(app.state.moreClosing).toBe(true); await settle(); expect($('.xplate')).toBeNull();
  });
  it('arrow keys walk through the menu, Home and End jump, Tab closes it; rows can\'t be pressed before they can be seen', async () => {
    mountApp(); $('.xmore').focus(); app.openMore(true); await flush(); const menu = $('.xmenu'), rows = [...menu.querySelectorAll('button.xrow')]; expect(document.activeElement).toBe(rows[0]); for (const r of rows) expect(r.getAttribute('tabindex')).toBe('-1'); expect(menu.hasAttribute('data-busy')).toBe(false);
    const fades = anims.filter(a => rows.includes(a.el)); expect(fades).toHaveLength(rows.length); for (const a of fades) { expect(a.frames[0].pointerEvents).toBe('none'); expect(a.frames.at(-1).pointerEvents).toBe('auto'); }
    key(menu, 'ArrowDown'); expect(document.activeElement).toBe(rows[1]); key(menu, 'End'); expect(document.activeElement).toBe(rows.at(-1)); key(menu, 'ArrowDown'); expect(document.activeElement).toBe(rows[0]); key(menu, 'ArrowUp'); expect(document.activeElement).toBe(rows.at(-1)); key(menu, 'Home'); expect(document.activeElement).toBe(rows[0]);
    await settle(); key(menu, 'Tab'); await flush(); expect(app.state.moreClosing).toBe(true); expect(menu.hasAttribute('data-busy')).toBe(true); await settle(); expect($('.xplate')).toBeNull();
  });
  it('Tab in the search over an open window stays in the search', async () => {
    mountApp({ moves: false }); app.openAbout(); await flush(); const wrap = document.createElement('div'); document.body.appendChild(wrap); preactRender(h(Palette, { scope: 'all', onClose: () => {}, motion: false }), wrap); await flush(); const field = wrap.querySelector('input[type="search"]'), scope = () => wrap.querySelector('[role="tab"][aria-selected="true"]')?.textContent; expect(scope()).toBe('All');
    field.focus(); key(field, 'Tab'); await flush(); expect(document.activeElement).toBe(field); expect(scope()).not.toBe('All'); preactRender(null, wrap); wrap.remove();
  });
  it('a message from one of its rows comes out of the key; over an open window it goes to the top', async () => { mountApp({ moves: false }); app.say('Home set', 2800, 'key'); await flush(); expect($('.xnote').className).toContain('key'); app.say('Saved'); await flush(); expect($('.xnote').className).not.toContain('key'); app.openFb(); app.say('Sent'); await flush(); expect($('.xnote').className).toContain('top'); });
  it('draws the menu and every window at 390, 768 and 1280, light and dark, with no console errors', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    for (const width of [390, 768, 1280]) for (const dark of [false, true]) { Object.defineProperty(window, 'innerWidth', { value: width, configurable: true }); mountApp({ moves: false, dark }); app.openMore(true); await flush(); for (const [k, title] of [['snd', 'Sound'], ['fb', 'Send feedback'], ['about', 'About & sources']]) { app.openWin(k); await flush(); expect($('.xwin').getAttribute('aria-label')).toBe(title); expect($('.xwb').children.length).toBeGreaterThan(3); app.backWin(); await flush(); expect($('.xmenu')).toBeTruthy(); } app.closeMore(); await flush(); preactRender(null, box); box.remove(); }
    box = null; expect(err).not.toHaveBeenCalled();
  });
});

describe('a window next to any other key', () => {
  let root; const mount = async (props = {}) => { root = document.createElement('div'); document.body.append(root); const onClose = vi.fn(() => preactRender(null, root)); let close; preactRender(html`<${Pane} eyebrow="Watching" title="Falcon 9" motion=${false} onClose=${onClose} ...${props}>${c => { close = c; return html`<p>Text</p><button class="done" onClick=${c}>Done</button>`; }}<//>`, root); await flush(); return { onClose, close: (...a) => close(...a), w: root.querySelector('.xwin') }; };
  beforeEach(() => { document.body.innerHTML = '<button class="k">Watch</button><input class="f"/>'; });
  afterEach(() => { if (root) preactRender(null, root); document.body.innerHTML = ''; vi.restoreAllMocks(); });
  it('comes out of the key that was pressed and gives the keyboard back to it', async () => { const k = document.querySelector('.k'); k.focus(); k.click(); expect(lastPressed()).toBe(k); const { w, onClose } = await mount(); expect(document.activeElement).toBe(w); expect(w.getAttribute('aria-label')).toBe('Falcon 9'); root.querySelector('.done').click(); expect(onClose).toHaveBeenCalledOnce(); expect(document.activeElement).toBe(k); });
  it('Escape closes it alone, and nothing else hears of it', async () => { const page = vi.fn(); window.addEventListener('keydown', page); const { onClose } = await mount(); key(document.activeElement, 'Escape'); expect(onClose).toHaveBeenCalledOnce(); expect(page).not.toHaveBeenCalled(); window.removeEventListener('keydown', page); });
  it('runs what comes next only after it has closed', async () => { const { close, onClose } = await mount(), then = vi.fn(() => expect(onClose).toHaveBeenCalledOnce()); close(then); expect(then).toHaveBeenCalledOnce(); close(then); expect(then).toHaveBeenCalledOnce(); });
  it('leaves the keyboard where it has gone meanwhile', async () => { document.querySelector('.k').click(); const { close } = await mount(), f = document.querySelector('.f'); f.focus(); close(); expect(document.activeElement).toBe(f); });
});
