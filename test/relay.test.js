// The relay accepts the two shapes the app sends and nothing else, and its issues stay clean.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import worker, { validate, issueFor, clean, escFeedbackBody, fingerprint, feedbackHash, stripQuoted, PAGES, _resetRelayState } from '../relay/worker.js';

const env = { browser: 'Safari 18', os: 'iOS', form: 'phone', webgl2: true };
const freshAt = (offsetMs = -3600e3) => new Date(Date.now() + offsetMs).toISOString().slice(0, 16) + 'Z';
const makeBug = (extra = {}) => ({
  kind: 'bug', fp: '0a1b2c3d', message: 'x is undefined', stack: 'at f (assets/a.js:1:2)',
  where: 'render', build: 'abc123', page: 'explore/vehicle',
  crumbs: [{ t: 10, k: 'tap', w: 'button.nsk "Later launch"' }], env, at: freshAt(), ...extra,
});
const makeFb = (extra = {}) => ({
  kind: 'feedback', topic: 'idea', text: 'More moons please', build: 'abc123', page: 'now', env: null, at: freshAt(), ...extra,
});

describe('validate', () => {
  it('accepts a crash report and a feedback note, recomputing crash fp on the server', () => {
    const b = makeBug({ fp: 'deadbeef' });
    const v = validate(b);
    const expectedFp = fingerprint(b.message, b.stack);
    expect(v).toMatchObject({ kind: 'bug', fp: expectedFp });
    expect(v.fp).not.toBe('deadbeef');
    expect(validate(makeBug({ fp: 'xyz' }))).toMatchObject({ kind: 'bug', fp: expectedFp });
    expect(validate(makeBug({ fp: undefined }))).toMatchObject({ kind: 'bug', fp: expectedFp });
    expect(validate(makeFb({ build: '' }))).toMatchObject({ kind: 'feedback', build: '' });
  });

  it('drops fields it does not know (including removed theme and motion)', () => {
    const r = validate({ ...makeBug(), email: 'a@b.c', ip: '1.2.3.4', env: { ...env, lat: 50, theme: 'dark', motion: true, online: true } });
    expect(JSON.stringify(r)).not.toMatch(/a@b\.c|1\.2\.3\.4|lat|theme|motion|online/);
    expect(Object.keys(r.env).sort()).toEqual(['browser', 'form', 'os', 'webgl2']);
  });

  it('maps unknown pages to "other" without refusing, and keeps empty page empty (Finding 31)', () => {
    for (const p of PAGES) expect(validate(makeFb({ page: p })).page).toBe(p);
    expect(validate(makeFb({ page: '' })).page).toBe('');
    expect(validate(makeBug({ page: '' })).page).toBe('');
    for (const odd of ['explore/my-home-town', 'secret-project', '#launch/123', 'unknown/sub']) {
      expect(validate(makeBug({ page: odd })).page).toBe('other');
      expect(validate(makeFb({ page: odd })).page).toBe('other');
    }
    expect(validate(makeBug({ page: 123 }))).toBeNull();
    expect(validate(makeBug({ page: 'x'.repeat(41) }))).toBeNull();
  });

  it('refuses invalid or out-of-range `at` dates (Finding 31)', () => {
    const now = Date.UTC(2026, 11, 22, 12, 0);
    // valid inside [-30d, +1d]
    expect(validate(makeFb({ at: '2026-12-22T12:00Z' }), now)).not.toBeNull();
    expect(validate(makeFb({ at: '2026-11-23T12:00Z' }), now)).not.toBeNull();   // 29 days ago
    expect(validate(makeFb({ at: '2026-12-23T00:00Z' }), now)).not.toBeNull();   // 12 hours ahead
    // invalid calendar dates or outside range
    for (const bad of [
      '2026-02-30T12:00Z',   // rollover date
      '2026-02-29T12:00Z',   // non-leap year
      '2026-04-31T12:00Z',   // 31 April
      '2026-13-01T12:00Z',   // month 13
      '2026-12-22T24:00Z',   // hour 24
      '9999-99-99T99:99Z',   // bogus digits
      '2026-11-21T12:00Z',   // 31 days ago
      '2026-12-23T12:01Z',   // > 1 day ahead
    ]) {
      expect(validate(makeFb({ at: bad }), now), `expected ${bad} to be refused`).toBeNull();
    }
  });

  it('refuses a present but malformed `build` instead of blanking it (Finding 31)', () => {
    expect(validate(makeFb({ build: undefined })).build).toBe('');
    expect(validate(makeFb({ build: '' })).build).toBe('');
    expect(validate(makeFb({ build: 'a1b2c3d4e5f6' })).build).toBe('a1b2c3d4e5f6');
    for (const bad of [null, 123, {}, 'bad build', 'v1|<img src=x>', 'abc/def', 'x'.repeat(41)]) {
      expect(validate(makeFb({ build: bad })), `expected build=${JSON.stringify(bad)} to be refused`).toBeNull();
      expect(validate(makeBug({ build: bad })), `expected bug build=${JSON.stringify(bad)} to be refused`).toBeNull();
    }
  });

  it('strips quoted strings from crash messages and stacks in the worker (Finding 32)', () => {
    const r = validate(makeBug({
      message: 'Can\'t parse "My Secret Search", \'private town\', or `token123`',
      stack: 'Error: failed on "user-secret"\n    at f (https://ixora-studios.github.io/Apogee/assets/index-AbC.js:12:34)',
    }));
    expect(r.message).toBe('Can\'t parse "", \'\', or ``');
    expect(r.stack).toContain('Error: failed on ""');
    expect(r.stack).toContain('assets/index-AbC.js:12:34');
    expect(JSON.stringify(r)).not.toMatch(/My Secret Search|private town|token123|user-secret/);
    // same crash with different quoted secrets gets the same fingerprint
    const r2 = validate(makeBug({
      message: 'Can\'t parse "Other Secret", \'other town\', or `other999`',
      stack: 'Error: failed on "different"\n    at f (assets/index-AbC.js:99:1)',
    }));
    expect(r.fp).toBe(r2.fp);
    expect(stripQuoted('Can’t read “curly” or ‘single’')).toBe('Can’t read “” or ‘’');

    // JSON parse error with nested quotes leaves no word of the data in message or stack
    const rJson = validate(makeBug({
      message: 'Unexpected token \'"\', "{"home": "Schweinfurt" is not valid JSON',
      stack: 'SyntaxError: Unexpected token \'"\', "{"home": "Schweinfurt" is not valid JSON\n    at JSON.parse (<anonymous>)\n    at load (https://ixora-studios.github.io/Apogee/assets/index-AbC.js:12:34)',
    }));
    expect(rJson.message).not.toMatch(/home|Schweinfurt/i);
    expect(rJson.stack).not.toMatch(/home|Schweinfurt/i);
    expect(rJson.message).toContain('is not valid JSON');
    expect(rJson.stack).toBe('    at JSON.parse (<anonymous>)\n    at load (assets/index-AbC.js:12:34)');

    // Multi-line JSON parse error quoting three lines of data: drops every line before the first code frame (V8 and Firefox/Safari)
    const multiMsg = 'Unexpected token \'}\', "{\n  "home": "Schweinfurt",\n  "note": "Wuerzburg",\n  "user": "Bamberg"\n}" is not valid JSON';
    const rMultiV8 = validate(makeBug({
      message: multiMsg,
      stack: `SyntaxError: ${multiMsg}\n    at JSON.parse (<anonymous>)\n    at load (https://ixora-studios.github.io/Apogee/assets/index-V8.js:12:34)`,
    }));
    expect(rMultiV8.message).not.toMatch(/home|Schweinfurt|note|Wuerzburg|user|Bamberg/i);
    expect(rMultiV8.stack).not.toMatch(/home|Schweinfurt|note|Wuerzburg|user|Bamberg/i);
    expect(rMultiV8.stack).toBe('    at JSON.parse (<anonymous>)\n    at load (assets/index-V8.js:12:34)');

    const rMultiFF = validate(makeBug({
      message: multiMsg,
      stack: `SyntaxError: ${multiMsg}\nparseData@https://ixora-studios.github.io/Apogee/assets/index-FF.js:56:78\ninit@https://ixora-studios.github.io/Apogee/assets/index-FF.js:90:12`,
    }));
    expect(rMultiFF.message).not.toMatch(/home|Schweinfurt|note|Wuerzburg|user|Bamberg/i);
    expect(rMultiFF.stack).not.toMatch(/home|Schweinfurt|note|Wuerzburg|user|Bamberg/i);
    expect(rMultiFF.stack).toBe('parseData@\u200bassets/index-FF.js:56:78\ninit@\u200bassets/index-FF.js:90:12');

    // Normal stacks (not a JSON parse error) remain unchanged
    const rNorm = validate(makeBug({
      message: 'Cannot read properties of undefined',
      stack: 'TypeError: Cannot read properties of undefined\n    at draw (https://ixora-studios.github.io/Apogee/assets/index-Norm.js:9:10)',
    }));
    expect(rNorm.stack).toBe('TypeError: Cannot read properties of undefined\n    at draw (assets/index-Norm.js:9:10)');
  });

  it('refuses odd shapes and invalid env enums', () => {
    const bug = makeBug();
    for (const b of [null, [], { ...bug, kind: 'other' }, { ...bug, crumbs: Array(30).fill(bug.crumbs[0]) },
      { ...bug, env: { ...env, webgl2: 'yes' } },
      { ...bug, env: { ...env, browser: 'Safari | <b>18</b>' } },
      { ...bug, env: { ...env, os: 'Mars' } },
      { ...bug, env: { ...env, form: 'watch' } },
      { kind: 'feedback', topic: 'rant', text: 'hello', page: 'now', at: freshAt() },
      { kind: 'feedback', topic: 'idea', text: 'x'.repeat(2001), page: 'now', at: freshAt() }])
      expect(validate(b)).toBeNull();
  });
});

describe('issues and scrubbing', () => {
  it('a crash files under its server-computed fingerprint, labelled', () => {
    const b = makeBug();
    const v = validate(b);
    const i = issueFor(v);
    expect(i.title).toBe(`[bug ${v.fp}] x is undefined`);
    expect(i.labels).toEqual(['auto-report', 'bug']);
    expect(i.body).toContain('explore/vehicle');
    expect(i.body).toContain('Safari 18 · iOS · phone');
  });

  it('feedback is quoted, neutralises mentions, issue refs, HTML comments and Markdown links, and keeps titles unescaped', () => {
    const v = validate(makeFb({ topic: 'bug', text: 'hey @octocat, see #123, call +1 415 555 0100, [click](//evil.example) and <!-- fb:0000000000000000 -->' }));
    const i = issueFor(v);
    expect(i.body).not.toMatch(/@octocat|#123|555|evil\.example/);
    expect(i.body).toContain('#\u200b123');
    expect(i.body).toContain('\\[click\\]\\(&lt;link>\\)');
    // only the worker's own trailer marker contains "<!--"
    const commentMatches = i.body.match(/<!--/g) || [];
    expect(commentMatches).toHaveLength(1);
    expect(i.body).toContain(`<!-- fb:${feedbackHash(v.text)} -->`);
    expect(i.body).toContain('Version abc123 · not included.');
    expect(i.body).not.toContain('Email addresses and phone numbers are removed before posting.');
    expect(i.labels).toEqual(['feedback', 'bug']);
  });

  it('omits "from **…**" and "on **…**" when page is empty so no "****" appears', () => {
    const fbNoPage = validate(makeFb({ page: '', text: 'Note without app details' }));
    const fbIssue = issueFor(fbNoPage);
    expect(fbIssue.body).not.toContain('****');
    expect(fbIssue.body).not.toContain(' from **');
    expect(fbIssue.body).toContain(`sent ${fbNoPage.at}.`);

    const bugNoPage = validate(makeBug({ page: '' }));
    const bugIssue = issueFor(bugNoPage);
    expect(bugIssue.body).not.toContain('****');
    expect(bugIssue.body).toContain('| Where | render |');
  });

  it('neutralises HTML tags, autolinks, and pre-escaped Markdown in feedback bodies, shows placeholders as text, and keeps titles plain', () => {
    // 1. HTML image, autolink, and pre-escaped Markdown link are all harmless in the body
    const v1 = validate(makeFb({
      topic: 'bug',
      text: '<img src=https:/evil.example/a.png>\n<https:evil.example>\n\\[click\\]\\(https:/evil.example\\)',
    }));
    const i1 = issueFor(v1);
    expect(i1.body).toContain('> &lt;img src=https:/evil.example/a.png>');
    expect(i1.body).toContain('> &lt;https:evil.example>');
    expect(i1.body).toContain('> \\\\\\[click\\\\\\]\\\\\\(https:/evil.example\\\\\\)');
    expect(i1.body).not.toContain('<img');
    expect(i1.body).not.toContain('<https:');
    // Trailer marker at the end is preserved untouched
    expect(i1.body).toMatch(/\n<!-- fb:[0-9a-f]{16} -->\n$/);

    // 2. Title with "!" and "(…)" reads normally without backslash escapes
    const v2 = validate(makeFb({ topic: 'idea', text: 'Great app! (love the globe)' }));
    const i2 = issueFor(v2);
    expect(i2.title).toBe('[feedback · idea] Great app! (love the globe)');
    expect(i2.body).toContain('> Great app\\! \\(love the globe\\)');

    // 3. Placeholders like <email> and <link> have "<" escaped to "&lt;" so GitHub displays them as text
    const v3 = validate(makeFb({ topic: 'other', text: 'Write to me@example.com or see https://evil.example/x' }));
    const i3 = issueFor(v3);
    expect(i3.title).toBe('[feedback · other] Write to <email> or see <link>');
    expect(i3.body).toContain('> Write to &lt;email> or see &lt;link>');
    expect(escFeedbackBody('a\\b [c](d)! <email>')).toBe('a\\\\b \\[c\\]\\(d\\)\\! &lt;email>');
  });

  it('escapes pipes, HTML and backticks in env and interpolated table fields', () => {
    const i = issueFor({
      ...makeBug(),
      where: 'render|<b>x</b>`y`',
      build: 'v1|<img src=x>`z`',
      env: { browser: 'Chrome|120<script>', os: 'Linux>`id`', form: 'desktop|<b>', webgl2: true },
    });
    expect(i.body).toContain('Chrome\\|120&lt;script&gt; · Linux&gt;\\`id\\` · desktop\\|&lt;b&gt;');
    expect(i.body).toContain('render\\|&lt;b&gt;x&lt;/b&gt;\\`y\\`');
    expect(i.body).toContain('v1\\|&lt;img src=x&gt;\\`z\\`');
    expect(i.body).not.toMatch(/<script>|<img|<b>/);
  });

  it('clean replaces addresses per mode and scrubs PII (Finding 24)', () => {
    // feedback mode: all addresses become <link> (unescaped canonical form; body escaping happens in issueFor)
    expect(clean('see https://evil.example/x?y=1', 200, 'feedback')).toBe('see <link>');
    expect(clean('see www.evil.example/secret/doc', 200, 'feedback')).toBe('see <link>');
    expect(clean('see //evil.example/secret/doc', 200, 'feedback')).toBe('see <link>');
    expect(clean('[click](//evil.example)', 200, 'feedback')).toBe('[click](<link>)');
    expect(clean('![img](https://evil.example/a.png)', 200, 'feedback')).toBe('![img](<link>)');
    expect(clean('[click](www.evil.example/x)', 200, 'feedback')).toBe('[click](<link>)');
    expect(escFeedbackBody(clean('[click](//evil.example)', 200, 'feedback'))).toBe('\\[click\\]\\(&lt;link>\\)');
    expect(escFeedbackBody(clean('![img](https://evil.example/a.png)', 200, 'feedback'))).toBe('\\!\\[img\\]\\(&lt;link>\\)');
    expect(escFeedbackBody(clean('[click](www.evil.example/x)', 200, 'feedback'))).toBe('\\[click\\]\\(&lt;link>\\)');

    // bug/crash mode: /assets/ keeps assets/<file>:line:col, everything else becomes <url>
    expect(clean('at x (https://ixora-studios.github.io/Apogee/assets/index-AbC.js?token=1:12:34)', 200, 'bug'))
      .toBe('at x (assets/index-AbC.js:12:34)');
    expect(clean('at x (//ixora-studios.github.io/Apogee/assets/app.js:3:4)', 200, 'bug'))
      .toBe('at x (assets/app.js:3:4)');
    expect(clean('at x (www.example.com/assets/app.js:5:6)', 200, 'bug'))
      .toBe('at x (assets/app.js:5:6)');
    expect(clean('see https://docs.google.com/document/d/secret/edit', 200, 'bug')).toBe('see <url>');
    expect(clean('see //evil.example/secret/path', 200, 'bug')).toBe('see <url>');
    expect(clean('see www.evil.example/secret/path', 200, 'bug')).toBe('see <url>');

    // coordinates & phones
    for (const s of ['50.05 10.23', '50.1, 10.2', '50°03′N 10°14′E', '50.05°N', '50°03′N', 'lat 50.05']) {
      expect(clean('near ' + s + ' today', 200, 'feedback')).toBe('near <place> today');
    }
    for (const p of ['0170/1234567', '0170 / 123 4567', '0170 123 4567', '+49 170 123 45 67']) {
      expect(clean('call ' + p + ' please', 200, 'feedback')).toBe('call <number> please');
    }
    expect(clean('wait 50.1 s before retry', 200, 'feedback')).toBe('wait 50.1 s before retry');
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

    const r1 = await worker.fetch(makeReq('{}', { 'Content-Length': '20000' }), wEnv);
    expect(r1.status).toBe(413);

    const multiByte = JSON.stringify(makeFb({ text: '€'.repeat(6000) }));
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

    const r = await worker.fetch(makeReq(JSON.stringify(makeFb())), wEnv);
    expect(r.status).toBe(503);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('accepts a crash search hit only when title starts with "[bug <fp>]" and carries auto-report label (Finding 1)', async () => {
    const limit = vi.fn(async () => ({ success: true }));
    const wEnv = { ORIGINS: ORIGIN, REPO: 'IXORA-Studios/Apogee', GITHUB_TOKEN: 't', LIMIT: { limit } };
    const b = makeBug({ fp: '00000000' });
    const realFp = fingerprint(b.message, b.stack);

    // 1. Search returns a hit with the wrong title (mentions [bug <fp>] mid-title) and one missing auto-report label -> must NOT comment, must create new issue
    const fetchSpy1 = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/search/issues')) {
        return new Response(JSON.stringify({
          items: [
            { number: 10, title: `Re: [bug ${realFp}] decoy`, labels: [{ name: 'auto-report' }], comments: 0 },
            { number: 11, title: `[bug ${realFp}] missing label`, labels: [{ name: 'bug' }], comments: 0 },
          ],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ number: 50 }), { status: 201 });
    });
    const r1 = await worker.fetch(makeReq(JSON.stringify(b)), wEnv);
    expect(r1.status).toBe(201);
    const created1 = fetchSpy1.mock.calls.find(([u, init]) => String(u).endsWith('/issues') && init?.method === 'POST');
    expect(created1).toBeTruthy();
    expect(JSON.parse(created1[1].body).title).toBe(`[bug ${realFp}] x is undefined`);

    // 2. Search returns a legitimate hit with matching prefix AND auto-report label -> comments on it
    vi.restoreAllMocks();
    const fetchSpy2 = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/search/issues')) {
        return new Response(JSON.stringify({
          items: [
            { number: 10, title: `Decoy [bug ${realFp}]`, labels: [{ name: 'auto-report' }], comments: 0 },
            { number: 50, title: `[bug ${realFp}] x is undefined`, labels: [{ name: 'auto-report' }, { name: 'bug' }], comments: 2 },
          ],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ id: 1 }), { status: 201 });
    });
    const r2 = await worker.fetch(makeReq(JSON.stringify(b)), wEnv);
    expect(r2.status).toBe(200);
    expect(fetchSpy2.mock.calls.some(([u, init]) => String(u).endsWith('/issues/50/comments') && init?.method === 'POST')).toBe(true);
    expect(fetchSpy2.mock.calls.some(([u, init]) => String(u).endsWith('/issues') && init?.method === 'POST')).toBe(false);
  });

  it('caps crash reports at 10 per minute in fallback mode below the shared limit (Finding 1)', async () => {
    const limit = vi.fn(async () => ({ success: true }));
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/search/issues')) return new Response(JSON.stringify({ items: [] }), { status: 200 });
      return new Response(JSON.stringify({ number: 1 }), { status: 201 });
    });
    const wEnv = { ORIGINS: ORIGIN, REPO: 'IXORA-Studios/Apogee', GITHUB_TOKEN: 't', LIMIT: { limit } };

    for (let i = 0; i < 10; i++) {
      const res = await worker.fetch(makeReq(JSON.stringify(makeBug({ message: `crash number ${i}` }))), wEnv);
      expect(res.status).toBe(201);
    }
    const callsBefore = limit.mock.calls.length;
    const r11 = await worker.fetch(makeReq(JSON.stringify(makeBug({ message: 'crash number 10' }))), wEnv);
    expect(r11.status).toBe(429);
    // 11th crash stopped by fallback cap without spending shared LIMIT
    expect(limit.mock.calls.length).toBe(callsBefore);
    // feedback still succeeds independently
    const rFb = await worker.fetch(makeReq(JSON.stringify(makeFb({ text: 'Still able to send feedback' }))), wEnv);
    expect(rFb.status).toBe(201);
  });

  it('verifies exact "<!-- fb:<hash> -->" marker on cross-isolate feedback hits (Finding 7)', async () => {
    const limit = vi.fn(async () => ({ success: true }));
    const fbLimit = vi.fn(async () => ({ success: true }));
    const wEnv = { ORIGINS: ORIGIN, REPO: 'IXORA-Studios/Apogee', GITHUB_TOKEN: 't', LIMIT: { limit }, LIMIT_FEEDBACK: { limit: fbLimit } };
    const note = makeFb({ text: 'Cross isolate test note' });
    const h = feedbackHash(validate(note).text);

    // 1. Hit has only plain-text or escaped marker (spoof attempt), NOT exact "<!-- fb:<hash> -->" -> must create new issue
    const fetchSpy1 = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/search/issues')) {
        return new Response(JSON.stringify({
          items: [
            { number: 7, created_at: new Date().toISOString(), body: `> &lt;!-- fb:${h} -->\n<!-- fb:0000000000000000 -->` },
          ],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ number: 8 }), { status: 201 });
    });
    const r1 = await worker.fetch(makeReq(JSON.stringify(note)), wEnv);
    expect(r1.status).toBe(201);
    expect(fetchSpy1.mock.calls.some(([u, init]) => String(u).endsWith('/issues') && init?.method === 'POST')).toBe(true);

    // 2. Fresh isolate, search returns genuine issue carrying exact "<!-- fb:<hash> -->" -> 409 duplicate
    _resetRelayState();
    vi.restoreAllMocks();
    const fetchSpy2 = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/search/issues')) {
        return new Response(JSON.stringify({
          items: [
            { number: 8, created_at: new Date().toISOString(), body: `**Feedback**\n\n<!-- fb:${h} -->\n` },
          ],
        }), { status: 200 });
      }
      return new Response(JSON.stringify({ number: 9 }), { status: 201 });
    });
    const r2 = await worker.fetch(makeReq(JSON.stringify(note)), wEnv);
    expect(r2.status).toBe(409);
    expect(fetchSpy2.mock.calls.some(([u, init]) => String(u).endsWith('/issues') && init?.method === 'POST')).toBe(false);
  });

  it('reserves feedback hash before the first network call so concurrent duplicates make one issue, and releases on failure (Finding 33)', async () => {
    const limit = vi.fn(async () => ({ success: true }));
    const fbLimit = vi.fn(async () => ({ success: true }));
    const wEnv = { ORIGINS: ORIGIN, REPO: 'IXORA-Studios/Apogee', GITHUB_TOKEN: 't', LIMIT: { limit }, LIMIT_FEEDBACK: { limit: fbLimit } };

    // 1. Two identical feedback posts at the exact same time -> one 201, one 409, one GitHub issue created
    let releaseSearch;
    const searchGate = new Promise(res => { releaseSearch = res; });
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/search/issues')) {
        await searchGate;
        return new Response(JSON.stringify({ items: [] }), { status: 200 });
      }
      return new Response(JSON.stringify({ number: 42 }), { status: 201 });
    });
    const note = makeFb({ text: 'Concurrent duplicate feedback' });
    const p1 = worker.fetch(makeReq(JSON.stringify(note)), wEnv);
    const p2 = worker.fetch(makeReq(JSON.stringify(note)), wEnv);
    releaseSearch();
    const [res1, res2] = await Promise.all([p1, p2]);
    expect([res1.status, res2.status].sort()).toEqual([201, 409]);
    const issuePosts = fetchSpy.mock.calls.filter(([u, init]) => String(u).endsWith('/issues') && init?.method === 'POST');
    expect(issuePosts).toHaveLength(1);
    // second identical request was rejected before spending rate limit
    expect(fbLimit).toHaveBeenCalledTimes(1);

    // 2. If GitHub fails (502), reservation is released so a retry succeeds
    _resetRelayState();
    vi.restoreAllMocks();
    let failNext = true;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/search/issues')) return new Response(JSON.stringify({ items: [] }), { status: 200 });
      if (failNext) { failNext = false; return new Response('err', { status: 500 }); }
      return new Response(JSON.stringify({ number: 43 }), { status: 201 });
    });
    const retryNote = makeFb({ text: 'Retry after github failure' });
    const rFail = await worker.fetch(makeReq(JSON.stringify(retryNote)), wEnv);
    expect(rFail.status).toBe(502);
    const rOk = await worker.fetch(makeReq(JSON.stringify(retryNote)), wEnv);
    expect(rOk.status).toBe(201);
  });

  it('de-duplicates identical feedback within 24 h with 409 and no new issue', async () => {
    const limit = vi.fn(async () => ({ success: true }));
    const fbLimit = vi.fn(async () => ({ success: true }));
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/search/issues')) return new Response(JSON.stringify({ items: [] }), { status: 200 });
      return new Response(JSON.stringify({ number: 99 }), { status: 201 });
    });
    const wEnv = { ORIGINS: ORIGIN, REPO: 'IXORA-Studios/Apogee', GITHUB_TOKEN: 't', LIMIT: { limit }, LIMIT_FEEDBACK: { limit: fbLimit } };

    const fb = makeFb();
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

    const r1 = await worker.fetch(makeReq(JSON.stringify(makeFb({ text: 'First unique feedback' }))), wEnv);
    expect(r1.status).toBe(201);
    const r2 = await worker.fetch(makeReq(JSON.stringify(makeFb({ text: 'Second unique feedback' }))), wEnv);
    expect(r2.status).toBe(429);
    // bug reports still succeed while feedback cap is hit
    const r3 = await worker.fetch(makeReq(JSON.stringify(makeBug())), wEnv);
    expect(r3.status).toBe(201);
    expect(allLimit).toHaveBeenCalledWith({ key: 'all' });
    expect(allLimit).toHaveBeenCalledWith({ key: 'bug' });
    expect(fbLimit).toHaveBeenCalledWith({ key: 'feedback' });
  });

  it('still accepts reports in the exact shape sent by the current app', async () => {
    const limit = vi.fn(async () => ({ success: true }));
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      if (String(url).includes('/search/issues')) return new Response(JSON.stringify({ items: [] }), { status: 200 });
      return new Response(JSON.stringify({ number: 101 }), { status: 201 });
    });
    const wEnv = { ORIGINS: ORIGIN, REPO: 'IXORA-Studios/Apogee', GITHUB_TOKEN: 't', LIMIT: { limit } };

    // Current app crash report from src/report.ts reportBug()
    const currentAppBug = {
      kind: 'bug',
      fp: fingerprint('Cannot read properties of undefined (reading "")', 'TypeError: Cannot read properties of undefined\n    at draw (assets/index-AbC123.js:12:34)'),
      message: 'Cannot read properties of undefined (reading "")',
      stack: 'TypeError: Cannot read properties of undefined\n    at draw (assets/index-AbC123.js:12:34)',
      where: 'render',
      build: 'a1b2c3d4e5f6',
      page: 'explore/vehicle',
      crumbs: [
        { t: 12, k: 'page', w: 'now' },
        { t: 240, k: 'tap', w: 'button.nsk "Later launch"' },
        { t: 480, k: 'key', w: 'mod+k' },
      ],
      env: { browser: 'Chrome 131', os: 'macOS', form: 'desktop', webgl2: true },
      at: freshAt(-600e3),
    };
    const rBug = await worker.fetch(makeReq(JSON.stringify(currentAppBug)), wEnv);
    expect(rBug.status).toBe(201);

    // Current app feedback report from src/report.ts sendFeedback() (without details / before build loads)
    const currentAppFb = {
      kind: 'feedback',
      topic: 'idea',
      text: 'Add a filter for lunar launches',
      build: '',
      page: 'launches',
      env: null,
      at: freshAt(-60e3),
    };
    const rFb = await worker.fetch(makeReq(JSON.stringify(currentAppFb)), wEnv);
    expect(rFb.status).toBe(201);

    const posts = fetchSpy.mock.calls.filter(([u, init]) => String(u).endsWith('/issues') && init?.method === 'POST');
    expect(posts).toHaveLength(2);
    expect(JSON.parse(posts[0][1].body).title).toBe(`[bug ${currentAppBug.fp}] Cannot read properties of undefined (reading "")`);
  });
});

describe('the clock', () => {
  const wEnv = { ORIGINS: 'https://ixora-studios.github.io', REPO: 'IXORA-Studios/Apogee', GITHUB_TOKEN: 't' };
  afterEach(() => vi.restoreAllMocks());
  it('starts the data job on main, once per tick', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 204 }));
    await worker.scheduled({}, wEnv);
    expect(spy).toHaveBeenCalledTimes(1);
    const [u, init] = spy.mock.calls[0];
    expect(String(u)).toBe('https://api.github.com/repos/IXORA-Studios/Apogee/actions/workflows/deploy.yml/dispatches');
    expect(init.method).toBe('POST'); expect(JSON.parse(init.body)).toEqual({ ref: 'main' });
  });
  it('fails out loud, with the reason and without the token', async () => {
    for (const [status, why] of [[401, /expired/], [403, /Actions: read and write/], [500, /500/]]) {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status }));
      await expect(worker.scheduled({}, { ...wEnv, GITHUB_TOKEN: 'sekret' })).rejects.toThrow(why);
      await expect(worker.scheduled({}, { ...wEnv, GITHUB_TOKEN: 'sekret' })).rejects.not.toThrow(/sekret/);
    }
  });
  it('no request from outside can start it', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('[]', { status: 200 }));
    for (const path of ['', 'refresh', 'scheduled', '__scheduled', 'actions/workflows/deploy.yml/dispatches']) for (const method of ['GET', 'POST', 'OPTIONS'])
      await worker.fetch(new Request('https://relay.test/' + path, { method, headers: { Origin: wEnv.ORIGINS, 'Content-Type': 'application/json' }, body: method === 'POST' ? '{"ref":"main"}' : undefined }), wEnv);
    expect(spy.mock.calls.filter(([u]) => /dispatches/.test(String(u)))).toEqual([]);
  });
});
