// @vitest-environment happy-dom
// The windows of the "…" menu: what Sound offers, and that their glass belongs to the theme.
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { render } from 'preact';
import { WINDOWS } from '../src/proto/windows.js';
import settings from '../src/proto/settings.js';
import * as eng from '../src/sound/engine';

describe('the Sound window', () => {
  const app = { state: {}, reduce: false, swH: () => ({ ref() {} }), setState(p) { Object.assign(this.state, p); }, openSnd() {} };
  const show = () => { const el = document.createElement('div'); render(WINDOWS.snd.body({ ...settings.soundVals.call(app), closePlate() {} }), el); return el; };
  it('offers one switch and three levels, nothing else', () => {
    const el = show(); expect(el.querySelectorAll('[role=switch]').length).toBe(1); expect([...el.querySelectorAll('[role=radio]')].map(b => b.textContent)).toEqual(['Soft', 'Medium', 'Full']); expect(el.querySelectorAll('button').length).toBe(5);
  });
  it('a level that is picked is heard, so it turns sound on; the switch turns it off', () => {
    eng.setSettings({ on: false, level: 1 }); show().querySelectorAll('[role=radio]')[2].click(); expect(eng.settings()).toEqual({ on: true, level: 2 });
    show().querySelector('[role=switch]').click(); expect(eng.settings()).toEqual({ on: false, level: 2 }); expect(show().querySelector('[role=switch]').getAttribute('aria-checked')).toBe('false');
  });
});

describe('the glass of the menu and its windows', () => {
  const css = readFileSync('public/styles.css', 'utf8'), rules = [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)].map(m => [m[1].replace(/\/\*[\s\S]*?\*\//g, '').trim(), m[2]]).filter(r => /\.xplate(?![-\w])/.test(r[0]) && /background(-color)?:/.test(r[1]));
  it('has one colour for the light theme and one for the dark, and no state of it brings its own', () => { expect(rules.map(r => r[0])).toEqual(['.xplate', '.dk .xplate']); });
  it('no other page has a thing of the same name', () => { expect(readFileSync('public/explore.css', 'utf8')).not.toMatch(/\.xplate(?![-\w])/); });
});

describe('state edges', () => {
  const css = readFileSync('public/styles.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  it('keep their colour in the dark: the plain edge’s rule leaves lit, amber, red and pearl ones alone', () => {
    const plain = [...css.matchAll(/([^{}]*)\{([^{}]*)\}/g)].filter(m => /box-shadow:/.test(m[2])).flatMap(m => m[1].split(/,(?![^()]*\))/).map(s => s.trim())).filter(s => /^(\.ap)?\.dk \.seam(?![-\w])/.test(s));
    expect(plain).toEqual(['.dk .seam:not(.lit,.amb,.rose,.pearl)']);
  });
});

describe('touch', () => {
  const css = readFileSync('public/styles.css', 'utf8');
  it('two taps are no zoom, two fingers still are, and iOS has no reason to zoom into a field', () => {
    expect(css).toMatch(/:where\(\*\)\{touch-action:manipulation\}/); expect(css).toMatch(/@media \(pointer:coarse\)\{\.ap :is\(input,textarea,select\)\{font-size:16px!important\}\}/);
    expect(readFileSync('index.html', 'utf8')).not.toMatch(/user-scalable=no|maximum-scale/);
  });
});
