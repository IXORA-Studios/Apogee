// @vitest-environment happy-dom
// Bug reports and feedback: nothing about the person may leave the device.
import { describe, it, expect, beforeEach } from 'vitest';
import { scrub, pageOf, nameOf, fingerprint, reportBug, sendFeedback, crumb, setReportsOn } from '../src/report';

describe('scrub', () => {
  it('removes email addresses, phone numbers, coordinates and ids', () => {
    const s = scrub('mail me at sam.x+apogee@example.org or +49 170 1234567, I live at 50.05, 10.23; launch 5d2b4c7e-1f2a-4b3c-9d8e-7f6a5b4c3d2e');
    expect(s).not.toMatch(/example\.org|1234567|50\.05|5d2b4c7e/);
    expect(s).toContain('<email>'); expect(s).toContain('<number>'); expect(s).toContain('<place>'); expect(s).toContain('<id>');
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
});

describe('reportBug', () => {
  beforeEach(() => { localStorage.clear(); setReportsOn(true); });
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
    expect(Object.keys(q[0].env).sort()).toEqual(['browser', 'form', 'motion', 'online', 'os', 'theme', 'webgl2']);
  });
  it('sends each kind of crash once a day', () => {
    reportBug(new Error('same')); reportBug(new Error('same'));
    expect(queue()).toHaveLength(1);
  });
  it('never more than five a day', () => {
    for (let i = 0; i < 9; i++) reportBug(new Error('different ' + 'abcdefghi'[i]));
    expect(queue()).toHaveLength(5);
  });
  it('nothing when the person has turned reports off', () => {
    setReportsOn(false); reportBug(new Error('quiet')); expect(queue()).toHaveLength(0);
  });
  it('a crash has a stable short name', () => expect(fingerprint('x is undefined', 'at f (assets/a.js:1:2)')).toBe(fingerprint('x is undefined', 'at f (assets/a.js:9:9)')));
});

describe('sendFeedback', () => {
  beforeEach(() => localStorage.clear());
  it('keeps the words, removes contact details', () => {
    sendFeedback('Love it. Write to me: me@mail.com', 'idea', false);
    const it0 = JSON.parse(localStorage.getItem('apogee.reports')!)[0];
    expect(it0).toMatchObject({ kind: 'feedback', topic: 'idea', text: 'Love it. Write to me: <email>', env: null });
  });
  it('refuses an empty message', () => expect(sendFeedback('  ', 'other', true)).toBe('empty'));
});
