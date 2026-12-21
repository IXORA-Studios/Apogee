// The relay accepts the two shapes the app sends and nothing else, and its issues stay clean.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import worker, { validate, issueFor, clean, _resetRelayState } from '../relay/worker.js';

const env = { browser: 'Safari 18', os: 'iOS', form: 'phone', webgl2: true };
const bug = { kind: 'bug', fp: '0a1b2c3d', message: 'x is undefined', stack: 'at f (assets/a.js:1:2)', where: 'render', build: 'abc123', page: 'explore/vehicle', crumbs: [{ t: 10, k: 'tap', w: 'button.nsk "Later launch"' }], env, at: '2026-12-19T20:00Z' };
const fb = { kind: 'feedback', topic: 'idea', text: 'More moons please', build: 'abc123', page: 'now', env: null, at: '2026-12-19T20:00Z' };

describe('validate', () => {
  it('accepts a crash report and a feedback note', () => {
    expect(validate(bug)).toMatchObject({ kind: 'bug', fp: '0a1b2c3d' });
    expect(validate({ kind: 'feedback', topic: 'idea', text: 'More moons please', build: '', page: 'now', env: null, at: '2026-12-19T20:00Z' })).toMatchObject({ kind: 'feedback' });
  });
  it('drops fields it does not know (including removed theme and motion)', () => {
    const r = validate({ ...bug, email: 'a@b.c', ip: '1.2.3.4', env: { ...env, lat: 50, theme: 'dark', motion: true, online: true } });
    expect(JSON.stringify(r)).not.toMatch(/a@b\.c|1\.2\.3\.4|lat|theme|motion|online/);
    expect(Object.keys(r.env).sort()).toEqual(['browser', 'form', 'os', 'webgl2']);
  });
  it('refuses odd shapes and invalid env enums', () => {
    for (const b of [null, [], { ...bug, kind: 'other' }, { ...bug, fp: 'xyz' }, { ...bug, page: '#launch/123' }, { ...bug, crumbs: Array(30).fill(bug.crumbs[0]) },
      { ...bug, env: { ...env, webgl2: 'yes' } },
      { ...bug, env: { ...env, browser: 'Safari | <b>18</b>' } },
      { ...bug, env: { ...env, os: 'Mars' } },
      { ...bug, env: { ...env, form: 'watch' } },
      { kind: 'feedback', topic: 'rant', text: 'hello', page: 'now', at: '2026-12-19T20:00Z' },
      { kind: 'feedback', topic: 'idea', text: 'x'.repeat(2001), page: 'now', at: '2026-12-19T20:00Z' }])
      expect(validate(b)).toBeNull();
  });
});

describe('issues', () => {
  it('a crash files under its fingerprint, labelled', () => {
    const i = issueFor(validate(bug));
    expect(i.title).toBe('[bug 0a1b2c3d] x is undefined'); expect(i.labels).toEqual(['auto-report', 'bug']);
    expect(i.body).toContain('explore/vehicle'); expect(i.body).toContain('Safari 18 · iOS · phone');
  });
  it('feedback is quoted, never able to mention anyone or link issues, and drops the old footer promise', () => {
    const i = issueFor(validate({ kind: 'feedback', topic: 'bug', text: 'hey @octocat, see #123 and call +1 415 555 0100', build: 'abc123', page: 'now', env: null, at: '2026-12-19T20:00Z' }));
    expect(i.body).not.toMatch(/@octocat|#123|555/);
    expect(i.body).toContain('#\u200b123');
    expect(i.body).toContain('Version abc123 · not included.');
    expect(i.body).not.toContain('Email addresses and phone numbers are removed before posting.');
    expect(i.labels).toEqual(['feedback', 'bug']);
  });
  it('escapes pipes, HTML and backticks in env and interpolated table fields', () => {
    const i = issueFor({
      ...bug,
      where: 'render|<b>x</b>`y`',
      build: 'v1|<img src=x>`z`',
      env: { browser: 'Chrome|120<script>', os: 'Linux>`id`', form: 'desktop|<b>', webgl2: true },
    });
    expect(i.body).toContain('Chrome\\|120&lt;script&gt; · Linux&gt;\\`id\\` · desktop\\|&lt;b&gt;');
    expect(i.body).toContain('render\\|&lt;b&gt;x&lt;/b&gt;\\`y\\`');
    expect(i.body).toContain('v1\\|&lt;img src=x&gt;\\`z\\`');
    expect(i.body).not.toMatch(/<script>|<img|<b>/);
  });
  it('clean strips links to their path and scrubs finding-3 coordinate and phone bypasses', () => {
    expect(clean('see https://evil.example/x?y=1', 100)).toBe('see /x');
    for (const s of ['50.05 10.23', '50.1, 10.2', '50°03′N 10°14′E', '50.05°N', '50°03′N', 'lat 50.05']) {
      expect(clean('near ' + s + ' today', 200)).toBe('near <place> today');
    }
    for (const p of ['0170/1234567', '0170 / 123 4567', '0170 123 4567', '+49 170 123 45 67']) {
      expect(clean('call ' + p + ' please', 200)).toBe('call <number> please');
    }
    expect(clean('wait 50.1 s before retry', 200)).toBe('wait 50.1 s before retry');
  });
});

describe('worker fetch hardening', () => {
  const ORIGIN = 'https://ixora-studios.github.io';
  const makeReq = (body, headers = {}) => new Request('https://relay.example/', {
    method: 'POST',
    headers: { Origin: ORIGIN, 'Content-Type': 'application/json', ...headers },
    body,
  });

  beforeEach(() => {
    _resetRelayState();
    vi.restoreAllMocks();
  });
  afterEach(() => { vi.restoreAllMocks(); });

  it('refuses oversize Content-Length and oversize UTF-8 stream before spending any rate limit', async () => {
    const limit = vi.fn(async () => ({ success: true }));
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }));
    const wEnv = { ORIGINS: ORIGIN, REPO: 'IXORA-Studios/Apogee', GITHUB_TOKEN: 't', LIMIT: { limit } };

    // 1. Oversize Content-Length header
    const r1 = await worker.fetch(makeReq('{}', { 'Content-Length': '20000' }), wEnv);
    expect(r1.status).toBe(413);

    // 2. Multi-byte UTF-8 body: 6000 '€' chars = 18000 UTF-8 bytes (> 16384), even though UTF-16 length is 6000
    const multiByte = JSON.stringify({ ...fb, text: '€'.repeat(6000) });
    expect(multiByte.length).toBeLessThan(16384);
    expect(new TextEncoder().encode(multiByte).byteLength).toBeGreaterThan(16384);
    const stream = new ReadableStream({
      start(ctrl) { ctrl.enqueue(new TextEncoder().encode(multiByte)); ctrl.close(); },
    });
    const r2 = await worker.fetch(new Request('https://relay.example/', {
      method: 'POST',
      headers: { Origin: ORIGIN, 'Content-Type': 'application/json' },
      body: stream,
      duplex: 'half',
    }), wEnv);
    expect(r2.status).toBe(413);
    expect(limit).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('refuses invalid JSON and invalid schema before spending any rate limit', async () => {
    const limit = vi.fn(async () => ({ success: true }));
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }));
    const wEnv = { ORIGINS: ORIGIN, REPO: 'IXORA-Studios/Apogee', GITHUB_TOKEN: 't', LIMIT: { limit } };

    const r1 = await worker.fetch(makeReq('{not json'), wEnv);
    expect(r1.status).toBe(400);
    const r2 = await worker.fetch(makeReq(JSON.stringify({ kind: 'feedback', topic: 'bad', text: 'hi' })), wEnv);
    expect(r2.status).toBe(422);
    expect(limit).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('refuses with 503 when LIMIT binding is missing instead of running unlimited', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }));
    const wEnv = { ORIGINS: ORIGIN, REPO: 'IXORA-Studios/Apogee', GITHUB_TOKEN: 't' };

    const r = await worker.fetch(makeReq(JSON.stringify(fb)), wEnv);
    expect(r.status).toBe(503);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('de-duplicates identical feedback within 24 h with 409 and no new issue', async () => {
    const limit = vi.fn(async () => ({ success: true }));
    const fbLimit = vi.fn(async () => ({ success: true }));
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/search/issues')) return new Response(JSON.stringify({ items: [] }), { status: 200 });
      return new Response(JSON.stringify({ number: 99 }), { status: 201 });
    });
    const wEnv = { ORIGINS: ORIGIN, REPO: 'IXORA-Studios/Apogee', GITHUB_TOKEN: 't', LIMIT: { limit }, LIMIT_FEEDBACK: { limit: fbLimit } };

    const r1 = await worker.fetch(makeReq(JSON.stringify(fb)), wEnv);
    expect(r1.status).toBe(201);
    const r2 = await worker.fetch(makeReq(JSON.stringify({ ...fb, text: '  more  moons   please ' })), wEnv);
    expect(r2.status).toBe(409);
    const issuePosts = fetchSpy.mock.calls.filter(([u, init]) => String(u).endsWith('/issues') && init?.method === 'POST');
    expect(issuePosts).toHaveLength(1);
  });

  it('applies separate feedback rate limit and keeps all as backstop', async () => {
    let fbCount = 0;
    const fbLimit = vi.fn(async () => ({ success: ++fbCount <= 1 }));
    const allLimit = vi.fn(async () => ({ success: true }));
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/search/issues')) return new Response(JSON.stringify({ items: [] }), { status: 200 });
      return new Response(JSON.stringify({ number: 1 }), { status: 201 });
    });
    const wEnv = { ORIGINS: ORIGIN, REPO: 'IXORA-Studios/Apogee', GITHUB_TOKEN: 't', LIMIT: { limit: allLimit }, LIMIT_FEEDBACK: { limit: fbLimit } };

    const r1 = await worker.fetch(makeReq(JSON.stringify({ ...fb, text: 'First unique feedback' })), wEnv);
    expect(r1.status).toBe(201);
    const r2 = await worker.fetch(makeReq(JSON.stringify({ ...fb, text: 'Second unique feedback' })), wEnv);
    expect(r2.status).toBe(429);
    // bug reports still succeed while feedback cap is hit
    const r3 = await worker.fetch(makeReq(JSON.stringify(bug)), wEnv);
    expect(r3.status).toBe(201);
    expect(allLimit).toHaveBeenCalledWith({ key: 'all' });
    expect(allLimit).toHaveBeenCalledWith({ key: 'bug' });
    expect(fbLimit).toHaveBeenCalledWith({ key: 'feedback' });
  });
});

