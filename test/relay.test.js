// The relay accepts the two shapes the app sends and nothing else, and its issues stay clean.
import { describe, it, expect } from 'vitest';
import { validate, issueFor, clean } from '../relay/worker.js';

const env = { browser: 'Safari 18', os: 'iOS', form: 'phone', theme: 'dark', motion: true, webgl2: true, online: true };
const bug = { kind: 'bug', fp: '0a1b2c3d', message: 'x is undefined', stack: 'at f (assets/a.js:1:2)', where: 'render', build: 'abc123', page: 'explore/vehicle', crumbs: [{ t: 10, k: 'tap', w: 'button.nsk "Later launch"' }], env, at: '2026-12-19T20:00Z' };

describe('validate', () => {
  it('accepts a crash report and a feedback note', () => {
    expect(validate(bug)).toMatchObject({ kind: 'bug', fp: '0a1b2c3d' });
    expect(validate({ kind: 'feedback', topic: 'idea', text: 'More moons please', build: '', page: 'now', env: null, at: '2026-12-19T20:00Z' })).toMatchObject({ kind: 'feedback' });
  });
  it('drops fields it does not know', () => {
    const r = validate({ ...bug, email: 'a@b.c', ip: '1.2.3.4', env: { ...env, lat: 50 } });
    expect(JSON.stringify(r)).not.toMatch(/a@b\.c|1\.2\.3\.4|lat/);
  });
  it('refuses odd shapes', () => {
    for (const b of [null, [], { ...bug, kind: 'other' }, { ...bug, fp: 'xyz' }, { ...bug, page: '#launch/123' }, { ...bug, crumbs: Array(30).fill(bug.crumbs[0]) },
      { ...bug, env: { ...env, motion: 'yes' } }, { kind: 'feedback', topic: 'rant', text: 'hello', page: 'now', at: '2026-12-19T20:00Z' }, { kind: 'feedback', topic: 'idea', text: 'x'.repeat(2001), page: 'now', at: '2026-12-19T20:00Z' }])
      expect(validate(b)).toBeNull();
  });
});

describe('issues', () => {
  it('a crash files under its fingerprint, labelled', () => {
    const i = issueFor(validate(bug));
    expect(i.title).toBe('[bug 0a1b2c3d] x is undefined'); expect(i.labels).toEqual(['auto-report', 'bug']);
    expect(i.body).toContain('explore/vehicle'); expect(i.body).toContain('Safari 18 · iOS · phone · dark');
  });
  it('feedback is quoted, never able to mention anyone', () => {
    const i = issueFor(validate({ kind: 'feedback', topic: 'bug', text: 'hey @octocat, call +1 415 555 0100', build: '', page: 'now', env: null, at: '2026-12-19T20:00Z' }));
    expect(i.body).not.toMatch(/@octocat|555/); expect(i.labels).toEqual(['feedback', 'bug']);
  });
  it('clean strips links to their path', () => expect(clean('see https://evil.example/x?y=1', 100)).toBe('see /x'));
});
