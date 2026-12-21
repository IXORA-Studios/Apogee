// @vitest-environment happy-dom
// Bug reports and feedback: nothing about the person may leave the device.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { scrub, pageOf, nameOf, fingerprint, reportBug, sendFeedback, flush, crumb, setReportsOn, setEndpoint } from '../src/report';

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
  it('caps the length', () => expect(scrub('x'.repeat(5000), 100)).toHaveLength(100));
});

describe('pageOf: the section, never the thing', () => {
  it('a launch is just "launch"', () => expect(pageOf('#launch/5d2b4c7e-1f2a-4b3c-9d8e-7f6a5b4c3d2e')).toBe('launch'));
  it('Explore keeps its kind of page only', () => expect(pageOf('#explore/vehicle/falcon-9')).toBe('explore/vehicle'));
  it('Now is now', () => expect(pageOf('')).toBe('now'));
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

  it('keeps 4xx (non-429) feedback in queue marked failed during flush instead of deleting it', async () => {
    await sendFeedback('Will fail on flush', 'bug', false);
    setEndpoint('https://relay.example/');
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}', { status: 409 }));
    await flush();
    expect(queue()).toHaveLength(1);
    expect(queue()[0]).toMatchObject({ kind: 'feedback', text: 'Will fail on flush', failed: true });
  });
});

