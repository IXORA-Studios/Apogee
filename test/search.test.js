// @vitest-environment happy-dom
// Global search: forgiving, and the obvious thing first.
import { describe, it, expect, vi } from 'vitest';
// no network in tests: the index's other sources (Explore's fleet file) just stay empty
vi.hoisted(() => { globalThis.fetch = () => Promise.reject(new Error('offline in tests')); });
import { search, setAppRecords } from '../src/search/engine.js';

const rec = (title, sub, kw = '') => ({ group: 'settings', kind: 'action', title, sub, icon: 'ic-info', run: () => {}, w: 3, keys: [[title, 1], [sub, 0.35], [kw, 0.5]] });
setAppRecords([
  rec('Install Apogee', 'How to add it to your home screen', 'app pwa home screen dock offline'),
  rec('Sound', 'Settings · levels, kinds of sound, haptics', 'audio volume mute settings'),
  rec('Set home location', 'Settings · for passes over you', 'location passes home'),
  rec('About & sources', 'Where the data comes from', 'credits licence help'),
]);
const top = (q, scope = 'settings') => search(q, scope).groups.flatMap(g => g.items).map(r => r.title)[0];

describe('search', () => {
  it('finds install by its name', () => expect(top('install')).toBe('Install Apogee'));
  it('finds it by what people call it', () => expect(top('add to home screen')).toBe('Install Apogee'));
  it('forgives a typo', () => expect(top('instal')).toBe('Install Apogee'));
  it('puts a title match ahead of a keyword match', () => expect(top('home')).toBe('Set home location'));
  it('nonsense finds nothing', () => expect(search('qwxzv', 'settings').total).toBe(0));
  it('counts what it found', () => expect(search('sound', 'settings').total).toBeGreaterThan(0));
});
