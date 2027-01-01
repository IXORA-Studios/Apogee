// @vitest-environment happy-dom
// Bug reports and feedback: nothing about the person may leave the device.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { scrub, pageOf, nameOf, fingerprint, reportBug, sendFeedback, flush, crumb, setReportsOn, setEndpoint, setBuild, PAGES } from '../src/report';
import { PAGES as RELAY_PAGES } from '../relay/worker.js';

describe('scrub', () => {
  it('removes email addresses, phone numbers, coordinates and ids', () => {
    const s = scrub('mail me at sam.x+apogee@example.org or +49 170 1234567, I live at 50.05, 10.23; launch 5d2b4c7e-1f2a-4b3c-9d8e-7f6a5b4c3d2e');
    expect(s).not.toMatch(/example\.org|1234567|50\.05|5d2b4c7e/);
    expect(s).toContain('<email>'); expect(s).toContain('<number>'); expect(s).toContain('<place>'); expect(s).toContain('<id>');
  });
  it('scrubs finding-3 coordinate and phone bypasses without breaking durations', () => {
    for (const c of ['50.05 10.23', '50.1, 10.2', '50°03′N 10°14′E', '50.05°N', '50°03′N', '50.05 N', 'lat 50.05']) {
      expect(scrub('I am at ' + c + ' now')).toBe('I am at <place> now');
    }
    for (const p of ['0170/1234567', '0170 / 123 4567', '0170 123 4567', '+49 170 123 45 67']) {
      expect(scrub('call ' + p + ' soon')).toBe('call <number> soon');
    }
    expect(scrub('hold for 50.1 s')).toBe('hold for 50.1 s');
  });
  it('keeps a stack frame but drops the host and any query', () => {
    expect(scrub('at x (https://ixora-studios.github.io/Apogee/assets/index-AbC.js?token=1:12:34)')).toBe('at x (assets/index-AbC.js:12:34)');
  });
  it('Finding 24: replaces web addresses with <link> in feedback and <url> (except assets/) in crashes', () => {
    expect(scrub('See https://docs.google.com/document/d/secret/edit and www.example.org/me and //evil.example/p', 600, 'feedback'))
      .toBe('See <link> and <link> and <link>');
    expect(scrub('at f (https://ixora-studios.github.io/Apogee/assets/app-123.js:10:2) from https://example.com/private/doc www.foo.bar/x //other.host/y', 600, 'bug'))
      .toBe('at f (assets/app-123.js:10:2) from <url> <url> <url>');
  });
  it('caps the length', () => expect(scrub('x'.repeat(5000), 100)).toHaveLength(100));
});

describe('pageOf: the section, never the thing', () => {
  it('a launch is just "launch"', () => expect(pageOf('#launch/5d2b4c7e-1f2a-4b3c-9d8e-7f6a5b4c3d2e')).toBe('launch'));
  it('Explore keeps its kind of page only', () => expect(pageOf('#explore/vehicle/falcon-9')).toBe('explore/vehicle'));
  it('Now is now', () => expect(pageOf('')).toBe('now'));
  it('Finding 31: matches PAGES in relay/worker.js and maps unknown hashes to other', () => {
    expect([...PAGES].sort()).toEqual([...RELAY_PAGES].sort());
    expect(pageOf('#secret-project')).toBe('other');
    expect(pageOf('#explore/my-home-town/x')).toBe('other');
    expect(pageOf('#12345')).toBe('other');
    for (const p of PAGES) {
      expect(pageOf('#' + p)).toBe(p);
    }
  });
});

describe('nameOf: controls by name, never by content', () => {
  it('an icon key by its fixed label', () => {
    document.body.innerHTML = '<button class="lens nsk" aria-label="Later launch"><svg></svg></button>';
    expect(nameOf(document.querySelector('button'))).toBe('button.nsk "Later launch"');
  });
  it('a row by its kind, not its words', () => {
    document.body.innerHTML = '<button class="raised row lrow">Starlink Group 15-21 · in 9 h</button>';
    expect(nameOf(document.querySelector('button'))).toBe('button.row');
  });
  it('a label with content in it (numbers, a name) is left out', () => {
    document.body.innerHTML = '<button class="nsopen" aria-label="Starship Flight 16, in 1 d 5 h"></button>';
    expect(nameOf(document.querySelector('button'))).toBe('button.nsopen');
  });
  it('non-allowlisted labels like "Share Starship Flight 16" or "Hide Starlink" never reach a crumb', () => {
    document.body.innerHTML = '<button class="lens share" aria-label="Share Starship Flight 16"><svg></svg></button>';
    expect(nameOf(document.querySelector('button'))).toBe('button.share');
    document.body.innerHTML = '<button class="oeye" aria-label="Hide Starlink"><svg></svg></button>';
    expect(nameOf(document.querySelector('button'))).toBe('button.oeye');
  });
});

describe('reportBug', () => {
  beforeEach(() => { localStorage.clear(); setEndpoint(''); setReportsOn(true); });
  const queue = () => JSON.parse(localStorage.getItem('apogee.reports') || '[]');
  it('queues one report with the trail, and nothing stored by the app', () => {
    localStorage.setItem('apogee.home', JSON.stringify({ lat: 50.05, lon: 10.23 }));
    localStorage.setItem('apogee.watch', JSON.stringify({ abc: { net: 'x' } }));
    crumb('tap', 'button.nsk "Later launch"');
    reportBug(new Error('boom at 50.05, 10.23'), 'render');
    const q = queue(); expect(q).toHaveLength(1);
    const text = JSON.stringify(q[0]);
    expect(text).not.toMatch(/50\.05|10\.23|apogee\.home|apogee\.watch/);
    expect(q[0]).toMatchObject({ kind: 'bug', where: 'render', message: 'boom at <place>' });
    expect(q[0].crumbs.at(-1)).toMatchObject({ k: 'tap', w: 'button.nsk "Later launch"' });
    expect(Object.keys(q[0].env).sort()).toEqual(['browser', 'form', 'os', 'webgl2']);
  });
  it('removes quoted strings from crash messages and stacks while keeping contractions', () => {
    reportBug(new Error('Can\'t parse "My Secret Search", \'private town\', or `token123`'), 'render');
    const q = queue(); expect(q).toHaveLength(1);
    expect(q[0].message).toBe('Can\'t parse "", \'\', or ``');
    expect(JSON.stringify(q[0])).not.toMatch(/My Secret Search|private town|token123/);
  });
  it('Finding 32: strips curly quotes and multi-line quoted strings', () => {
    reportBug(new Error('Can’t read “curly secret”, ‘single curly’, "multi\nline secret", or `backtick\nline`'), 'render');
    const q = queue(); expect(q).toHaveLength(1);
    expect(q[0].message).toBe('Can’t read “”, ‘’, "", or ``');
    expect(JSON.stringify(q[0])).not.toMatch(/curly secret|single curly|multi|line secret|backtick/);
  });
  it('strips nested quotes in JSON parse errors and drops pre-frame stack lines', () => {
    const err = new SyntaxError('Unexpected token \'"\', "{"home": "Schweinfurt" is not valid JSON');
    err.stack = 'SyntaxError: Unexpected token \'"\', "{"home": "Schweinfurt" is not valid JSON\n    at JSON.parse (<anonymous>)\n    at load (https://ixora-studios.github.io/Apogee/assets/index-AbC.js:12:34)';
    reportBug(err, 'render');
    const q = queue(); expect(q).toHaveLength(1);
    expect(q[0].message).not.toMatch(/home|Schweinfurt/i);
    expect(q[0].stack).not.toMatch(/home|Schweinfurt/i);
    expect(q[0].message).toContain('is not valid JSON');
    expect(q[0].stack.startsWith('    at JSON.parse (<anonymous>)')).toBe(true);
    expect(q[0].stack).toContain('assets/index-AbC.js:12:34');
  });
  it('strips a multi-line JSON error quoting three lines of data from both message and stack (V8 and Firefox/Safari) while leaving normal stacks intact', () => {
    const msg = 'Unexpected token \'}\', "{\n  "home": "Schweinfurt",\n  "note": "Wuerzburg",\n  "user": "Bamberg"\n}" is not valid JSON';
    const v8 = new SyntaxError(msg);
    v8.stack = `SyntaxError: ${msg}\n    at JSON.parse (<anonymous>)\n    at load (https://ixora-studios.github.io/Apogee/assets/index-V8.js:12:34)`;
    reportBug(v8, 'render');

    const ff = new SyntaxError(msg);
    ff.stack = `SyntaxError: ${msg}\nparseData@https://ixora-studios.github.io/Apogee/assets/index-FF.js:56:78\ninit@https://ixora-studios.github.io/Apogee/assets/index-FF.js:90:12`;
    reportBug(ff, 'render');

    const normal = new TypeError('Cannot read properties of undefined');
    normal.stack = 'TypeError: Cannot read properties of undefined\n    at draw (https://ixora-studios.github.io/Apogee/assets/index-Norm.js:9:10)';
    reportBug(normal, 'render');

    const q = queue(); expect(q).toHaveLength(3);
    for (const item of [q[0], q[1]]) {
      expect(item.message).not.toMatch(/home|Schweinfurt|note|Wuerzburg|user|Bamberg/i);
      expect(item.stack).not.toMatch(/home|Schweinfurt|note|Wuerzburg|user|Bamberg/i);
      expect(item.message).toContain('is not valid JSON');
    }
    expect(q[0].stack).toBe('    at JSON.parse (<anonymous>)\n    at load (assets/index-V8.js:12:34)');
    expect(q[1].stack).toBe('parseData@assets/index-FF.js:56:78\ninit@assets/index-FF.js:90:12');
    expect(q[2].stack).toBe('TypeError: Cannot read properties of undefined\n    at draw (assets/index-Norm.js:9:10)');
  });
  const WING = { v: 1, fav: { 'vehicle/falcon-9': { at: 1, n: 'Falcon 9' } }, nights: { 'abc-123': { id: 'abc-123', net: '2026-12-21T00:58:00Z', status: 'Success', there: 1, at: 1, name: 'Starship | Flight 16', mission: 'Flight 16' } } };
  const KEPT = /falcon|starship|flight 16|abc-123|apogee\.keep|apogee\.open/i;
  it('what you keep and the nights you were there stay out of crash reports', () => {
    localStorage.setItem('apogee.keep', JSON.stringify(WING)); localStorage.setItem('apogee.open', JSON.stringify([[1, 2, 'abc-123']])); localStorage.setItem('apogee.keep.copy', JSON.stringify({ at: 1, s: 'x' }));
    document.body.innerHTML = '<button class="h-key h-keep" aria-label="Keep Falcon 9 in your wing" aria-pressed="true"><span>Kept</span></button><button class="key xkeep sunk" aria-label="Keep Starship in your wing">Kept</button>';
    document.querySelectorAll('button').forEach(b => crumb('tap', nameOf(b)));
    location.hash = '#explore/hall/rockets/falcon-9'; reportBug(new Error('wing broke: ' + JSON.stringify(WING)), 'window'); location.hash = '';
    const r = queue()[0], { message, ...rest } = r; expect(JSON.stringify(rest)).not.toMatch(KEPT); expect(message).not.toMatch(/falcon-9|flight 16|abc-123/i); expect(r.page).toBe('explore');
  });
  it('and out of feedback', async () => {
    localStorage.setItem('apogee.keep', JSON.stringify(WING)); await sendFeedback('I like the halls', 'idea', true); expect(JSON.stringify(queue().filter((x: any) => x.kind === 'feedback'))).not.toMatch(KEPT);
  });
  it('sends each kind of crash once a day', () => {
    reportBug(new Error('same')); reportBug(new Error('same'));
    expect(queue()).toHaveLength(1);
  });
  it('never more than five a day', () => {
    for (let i = 0; i < 9; i++) reportBug(new Error('different ' + 'abcdefghi'[i]));
    expect(queue()).toHaveLength(5);
  });
  it('nothing when the person has turned reports off, and keeps unsent feedback intact', async () => {
    await sendFeedback('Keep this feedback safe', 'idea', false);
    reportBug(new Error('crash to clear'));
    expect(queue()).toHaveLength(2);
    setReportsOn(false);
    expect(queue()).toHaveLength(1);
    expect(queue()[0]).toMatchObject({ kind: 'feedback', text: 'Keep this feedback safe' });
    reportBug(new Error('quiet'));
    expect(queue()).toHaveLength(1);
  });
  it('a crash has a stable short name', () => expect(fingerprint('x is undefined', 'at f (assets/a.js:1:2)')).toBe(fingerprint('x is undefined', 'at f (assets/a.js:9:9)')));
});

describe('sendFeedback and flush', () => {
  const queue = () => JSON.parse(localStorage.getItem('apogee.reports') || '[]');
  beforeEach(() => { localStorage.clear(); setEndpoint(''); setReportsOn(true); vi.restoreAllMocks(); });
  afterEach(() => { setEndpoint(''); vi.restoreAllMocks(); });

  it('keeps the words, removes contact details', async () => {
    const r = await sendFeedback('Love it. Write to me: me@mail.com', 'idea', false);
    expect(r).toBe('queued');
    const it0 = queue()[0];
    expect(it0).toMatchObject({ kind: 'feedback', topic: 'idea', text: 'Love it. Write to me: <email>', env: null });
  });
  it('refuses an empty message', async () => expect(await sendFeedback('  ', 'other', true)).toBe('empty'));

  it('returns sent only after 2xx, queued on 5xx/429, and failed on other 4xx while keeping feedback in queue', async () => {
    setEndpoint('https://relay.example/');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}', { status: 201 }));
    expect(await sendFeedback('Delivered cleanly', 'idea', false)).toBe('sent');
    expect(queue()).toHaveLength(0);

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}', { status: 429 }));
    expect(await sendFeedback('Rate limited note', 'idea', false)).toBe('queued');
    expect(queue()).toHaveLength(1);
    expect(queue()[0].failed).toBeUndefined();

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}', { status: 422 }));
    expect(await sendFeedback('Rejected by relay', 'bug', false)).toBe('failed');
    expect(queue()).toHaveLength(2);
    expect(queue()[1]).toMatchObject({ kind: 'feedback', text: 'Rejected by relay', failed: true });
  });

  it('re-reads the queue right before writing back so feedback added mid-flush survives', async () => {
    await sendFeedback('First queued note', 'idea', false);
    expect(queue()).toHaveLength(1);

    setEndpoint('https://relay.example/');
    let release!: () => void;
    const gate = new Promise<void>(res => { release = res; });
    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async () => {
      await gate;
      return new Response('{}', { status: 201 });
    });

    const flushing = flush();
    // While the first item is in flight, queue a second feedback item (offline / no endpoint for it or directly queued)
    setEndpoint('');
    const r2 = await sendFeedback('Added mid-flush', 'other', false);
    expect(r2).toBe('queued');
    expect(queue()).toHaveLength(2);

    release();
    await flushing;

    const remaining = queue();
    expect(remaining).toHaveLength(1);
    expect(remaining[0]).toMatchObject({ kind: 'feedback', text: 'Added mid-flush' });
  });

  it('treats 409 duplicate like 2xx in both sendFeedback and flush (removes from queue, returns sent)', async () => {
    setEndpoint('https://relay.example/');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}', { status: 409 }));
    expect(await sendFeedback('Already filed note', 'idea', false)).toBe('sent');
    expect(queue()).toHaveLength(0);

    setEndpoint('');
    await sendFeedback('Queued then duplicate on flush', 'idea', false);
    expect(queue()).toHaveLength(1);
    setEndpoint('https://relay.example/');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}', { status: 409 }));
    await flush();
    expect(queue()).toHaveLength(0);
  });

  it('keeps 4xx (non-409, non-429) feedback in queue marked failed during flush instead of deleting it', async () => {
    await sendFeedback('Will fail on flush', 'bug', false);
    setEndpoint('https://relay.example/');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}', { status: 422 }));
    await flush();
    expect(queue()).toHaveLength(1);
    expect(queue()[0]).toMatchObject({ kind: 'feedback', text: 'Will fail on flush', failed: true });
  });

  it('drops failed feedback older than 7 days and evicts failed feedback before crash reports at MAX_QUEUE', async () => {
    const oldAt = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16) + 'Z';
    const freshAt = new Date().toISOString().slice(0, 16) + 'Z';
    localStorage.setItem('apogee.reports', JSON.stringify([
      { kind: 'feedback', topic: 'bug', text: 'Ancient failed note', build: '', page: 'now', env: null, at: oldAt, failed: true },
      { kind: 'feedback', topic: 'bug', text: 'Recent failed note', build: '', page: 'now', env: null, at: freshAt, failed: true },
    ]));
    // flush drops expired (>7d) failed feedback while keeping recent failed feedback
    setEndpoint('https://relay.example/');
    await flush();
    expect(queue()).toHaveLength(1);
    expect(queue()[0]).toMatchObject({ text: 'Recent failed note', failed: true });

    // MAX_QUEUE (20): 19 crash reports followed by 1 recent failed feedback; adding a new crash report evicts the failed feedback, not crash #0
    setEndpoint('');
    const bugs = Array.from({ length: 19 }, (_, i) => ({
      kind: 'bug', fp: String(i).padStart(8, '0'), message: 'bug-' + i, stack: '', where: 'render', build: '', page: 'now', crumbs: [],
      env: { browser: 'Other', os: 'Other', form: 'desktop', webgl2: false }, at: freshAt,
    }));
    localStorage.setItem('apogee.reports', JSON.stringify([
      ...bugs,
      { kind: 'feedback', topic: 'idea', text: 'Evict me first', build: '', page: 'now', env: null, at: freshAt, failed: true },
    ]));
    reportBug(new Error('brand new crash'), 'render');
    const q = queue();
    expect(q).toHaveLength(20);
    expect(q.some((x: { text?: string }) => x.text === 'Evict me first')).toBe(false);
    expect(q[0]).toMatchObject({ kind: 'bug', message: 'bug-0' });
    expect(q[19]).toMatchObject({ kind: 'bug', message: 'brand new crash' });
  });

  it('Finding 8: gives up a hanging send after 20 s and counts it as queued', async () => {
    vi.useFakeTimers();
    try {
      setEndpoint('https://relay.example/');
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise(() => {}));
      const p = sendFeedback('Slow network note', 'idea', false);
      await vi.advanceTimersByTimeAsync(19_999);
      let settled = false;
      p.then(() => { settled = true; });
      await Promise.resolve();
      expect(settled).toBe(false);

      await vi.advanceTimersByTimeAsync(1);
      expect(await p).toBe('queued');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(queue()).toHaveLength(1);
      expect(queue()[0].failed).toBeUndefined();
    } finally {
      setEndpoint('');
      vi.useRealTimers();
    }
  });

  it('Finding 21: retries after 1, 5, and 15 minutes with one timer at a time, then stops until next visit', async () => {
    vi.useFakeTimers();
    try {
      setEndpoint('https://relay.example/');
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 429 }));

      expect(await sendFeedback('Retry me please', 'idea', false)).toBe('queued');
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(1);

      // A second queued failure while a retry timer is armed keeps only one timer
      expect(await sendFeedback('Second retry note', 'idea', false)).toBe('queued');
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(vi.getTimerCount()).toBe(1);

      // +1 minute -> retry #1
      await vi.advanceTimersByTimeAsync(60_000);
      expect(fetchSpy).toHaveBeenCalledTimes(3);
      expect(vi.getTimerCount()).toBe(1);

      // +5 minutes -> retry #2
      await vi.advanceTimersByTimeAsync(5 * 60_000 - 1);
      expect(fetchSpy).toHaveBeenCalledTimes(3);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetchSpy).toHaveBeenCalledTimes(4);
      expect(vi.getTimerCount()).toBe(1);

      // +15 minutes -> retry #3
      await vi.advanceTimersByTimeAsync(15 * 60_000 - 1);
      expect(fetchSpy).toHaveBeenCalledTimes(4);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetchSpy).toHaveBeenCalledTimes(5);

      // No further automatic retries while the page remains open
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(60 * 60_000);
      expect(fetchSpy).toHaveBeenCalledTimes(5);

      // A new failed note sent after retries ran out starts again at 1 minute
      expect(await sendFeedback('Third note after retries ran out', 'idea', false)).toBe('queued');
      expect(fetchSpy).toHaveBeenCalledTimes(6);
      expect(vi.getTimerCount()).toBe(1);
      await vi.advanceTimersByTimeAsync(59_999);
      expect(fetchSpy).toHaveBeenCalledTimes(6);
      await vi.advanceTimersByTimeAsync(1);
      expect(fetchSpy).toHaveBeenCalledTimes(7);
    } finally {
      setEndpoint('');
      vi.useRealTimers();
    }
  });

  it('Finding 22: only 400/413/415/422 mark feedback failed; 403/404/408 try later; full queue drops bugs before unsent feedback', async () => {
    setEndpoint('https://relay.example/');
    for (const status of [400, 413, 415, 422]) {
      localStorage.clear();
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}', { status }));
      expect(await sendFeedback('Permanent fail ' + status, 'bug', false)).toBe('failed');
      expect(queue()[0].failed).toBe(true);
    }
    for (const status of [403, 404, 408]) {
      localStorage.clear();
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}', { status }));
      expect(await sendFeedback('Transient ' + status, 'bug', false)).toBe('queued');
      expect(queue()[0].failed).toBeUndefined();

      // Also stays queued (not failed) during flush
      vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}', { status }));
      await flush();
      expect(queue()[0].failed).toBeUndefined();
    }

    // Queue full: 19 unsent feedback + 1 bug -> adding feedback drops the bug, keeping all 20 feedback
    setEndpoint('');
    const freshAt = new Date().toISOString().slice(0, 16) + 'Z';
    const fbs = Array.from({ length: 19 }, (_, i) => ({
      kind: 'feedback', topic: 'idea', text: 'fb-' + i, build: '', page: '', env: null, at: freshAt,
    }));
    const oneBug = {
      kind: 'bug', fp: '11111111', message: 'oldest-bug', stack: '', where: 'render', build: '', page: 'now', crumbs: [],
      env: { browser: 'Other', os: 'Other', form: 'desktop', webgl2: false }, at: freshAt,
    };
    localStorage.setItem('apogee.reports', JSON.stringify([...fbs, oneBug]));
    await sendFeedback('fb-19', 'idea', false);
    let q = queue();
    expect(q).toHaveLength(20);
    expect(q.every((x: { kind: string }) => x.kind === 'feedback')).toBe(true);

    // Queue full of 20 unsent feedback -> a new crash report never drops unsent feedback
    reportBug(new Error('do not evict feedback'), 'render');
    q = queue();
    expect(q).toHaveLength(20);
    expect(q.every((x: { kind: string }) => x.kind === 'feedback')).toBe(true);
    expect(q[0].text).toBe('fb-0');
    expect(q[19].text).toBe('fb-19');
  });

  it('Finding 23: unticked app details sends empty build, page, and null env; switch wording updated', async () => {
    setBuild('v2026.12');
    location.hash = '#orbit';
    setEndpoint('');
    expect(await sendFeedback('No details please', 'idea', false)).toBe('queued');
    expect(queue()[0]).toMatchObject({ kind: 'feedback', build: '', page: '', env: null });

    expect(await sendFeedback('With details please', 'idea', true)).toBe('queued');
    expect(queue()[1]).toMatchObject({ kind: 'feedback', build: 'v2026.12', page: 'orbit' });
    expect(queue()[1].env).not.toBeNull();
    setBuild('');
    location.hash = '';

    const tpl = readFileSync(resolve(__dirname, '../src/proto/windows.js'), 'utf8');
    expect(tpl).toContain("Sent on Wi-Fi where the browser can tell, posted publicly on Apogee's GitHub.");
  });

  it('Finding 40: drops crash reports older than 7 days and marks stale unsent feedback failed without posting', async () => {
    vi.useFakeTimers();
    try {
      const now = Date.UTC(2026, 11, 23, 12, 0);
      vi.setSystemTime(now);
      const oldAt = new Date(now - 8 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16) + 'Z';
      const freshAt = new Date(now - 2 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16) + 'Z';
      localStorage.setItem('apogee.reports', JSON.stringify([
        { kind: 'bug', fp: 'aaaaaaaa', message: 'old crash', stack: '', where: 'render', build: '', page: 'now', crumbs: [], env: { browser: 'Other', os: 'Other', form: 'desktop', webgl2: false }, at: oldAt },
        { kind: 'feedback', topic: 'idea', text: 'stale unsent note', build: '', page: '', env: null, at: oldAt },
        { kind: 'feedback', topic: 'idea', text: 'fresh unsent note', build: '', page: '', env: null, at: freshAt },
      ]));

      setEndpoint('https://relay.example/');
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 201 }));
      await flush();

      // Only the fresh unsent feedback was posted
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(String(fetchSpy.mock.calls[0][1]?.body)).toContain('fresh unsent note');

      // Stale crash report was dropped; stale unsent feedback remains marked failed
      const q = queue();
      expect(q).toHaveLength(1);
      expect(q[0]).toMatchObject({ kind: 'feedback', text: 'stale unsent note', failed: true });
    } finally {
      setEndpoint('');
      vi.useRealTimers();
    }
  });

  it('Finding 44(a): probes webgl2 once, releases the test context, and caches the result', async () => {
    vi.resetModules();
    const loseContext = vi.fn();
    const getExtension = vi.fn(() => ({ loseContext }));
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((type: string) => {
      if (type === 'webgl2') return { getExtension } as unknown as WebGL2RenderingContext;
      return null;
    });
    const freshMod = await import('../src/report');
    const e1 = freshMod.env();
    const e2 = freshMod.env();
    expect(e1.webgl2).toBe(true);
    expect(e2.webgl2).toBe(true);
    expect(getContext).toHaveBeenCalledTimes(1);
    expect(getExtension).toHaveBeenCalledWith('WEBGL_lose_context');
    expect(loseContext).toHaveBeenCalledTimes(1);
  });
});

