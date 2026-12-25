// @vitest-environment happy-dom
// Feedback submit button: reads "Sent" (disabled, empty status line) after a 2xx send,
// and returns to "Send" as soon as the person types again or reopens the sheet.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { render } from 'preact';
import settings from '../src/proto/settings.js';
import motion from '../src/proto/motion.js';
import template from '../src/proto/template.js';
import { setEndpoint } from '../src/report';

function makeHost() {
  const host = Object.assign({
    state: { win: 'fb', winGo: '', moreIn: true, fbText: '', fbTopic: 'idea', fbDetails: true, fbDone: '', fbSent: false },
    say: vi.fn(),
    forceUpdate: vi.fn(),
    motionOn: () => false,
    swH: () => ({}),
    setState(patch, cb) { Object.assign(this.state, patch); if (cb) cb(); },
  }, motion);
  host.fbVals = settings.fbVals.bind(host);
  return host;
}

function drawSheet(host, container) {
  const fb = host.fbVals();
  render(template({
    rootCls: '',
    tabs: [],
    ...host.plateVals(),
    ...fb,
  }), container);
  const dialog = container.querySelector('[aria-label="Send feedback"]');
  const btn = dialog.querySelector('.pfloor button');
  const status = dialog.querySelector('[role="status"]');
  return { dialog, btn, status, fb };
}

describe('Feedback button Sent state', () => {
  let container;
  beforeEach(() => {
    localStorage.clear();
    setEndpoint('https://relay.example/');
    container = document.createElement('div');
    document.body.appendChild(container);
    vi.restoreAllMocks();
  });
  afterEach(() => {
    render(null, container);
    container.remove();
    setEndpoint('');
    vi.restoreAllMocks();
  });

  it('transitions Send -> Sent (disabled, empty status line, say called) -> typing gives Send again', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async url =>
      String(url).includes('relay.example') ? new Response('{}', { status: 201 }) : new Response('{}', { status: 404 }));
    const host = makeHost();

    // Initially "Send", disabled
    let ui = drawSheet(host, container);
    expect(ui.btn.textContent).toBe('Send');
    expect(ui.btn.disabled).toBe(true);
    expect(ui.status.textContent).toBe('');

    // Type feedback -> "Send", enabled
    ui.fb.fbInput({ target: { value: 'Love the new globe' } });
    ui = drawSheet(host, container);
    expect(ui.btn.textContent).toBe('Send');
    expect(ui.btn.disabled).toBe(false);

    // Send -> mocked 201 -> button reads "Sent", disabled, status line empty, say() still announces
    await ui.fb.fbSend();
    ui = drawSheet(host, container);
    expect(ui.btn.textContent).toBe('Sent');
    expect(ui.btn.disabled).toBe(true);
    expect(ui.status.textContent).toBe('');
    expect(host.state.fbText).toBe('');
    expect(host.say).toHaveBeenCalledWith('Feedback sent. Thank you.');

    // Typing again resets button label immediately back to "Send"
    ui.fb.fbInput({ target: { value: 'a' } });
    ui = drawSheet(host, container);
    expect(ui.btn.textContent).toBe('Send');
    expect(ui.btn.disabled).toBe(true); // < 3 chars
  });

  it('resets Sent back to Send when the sheet is reopened', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async url =>
      String(url).includes('relay.example') ? new Response('{}', { status: 201 }) : new Response('{}', { status: 404 }));
    const host = makeHost();
    host.fbVals().fbInput({ target: { value: 'Another note' } });
    await host.fbVals().fbSend();
    expect(drawSheet(host, container).btn.textContent).toBe('Sent');

    host.closeMore();
    expect(host.state.win).toBeNull();
    host.fbVals().openFb();
    const ui = drawSheet(host, container);
    expect(ui.btn.textContent).toBe('Send');
    expect(ui.status.textContent).toBe('');
  });

  it('keeps queued and failed status lines unchanged and leaves button as Send', async () => {
    const host = makeHost();

    // Queued (503)
    vi.spyOn(globalThis, 'fetch').mockImplementation(async url =>
      String(url).includes('relay.example') ? new Response('{}', { status: 503 }) : new Response('{}', { status: 404 }));
    host.fbVals().fbInput({ target: { value: 'Queued feedback' } });
    await host.fbVals().fbSend();
    let ui = drawSheet(host, container);
    expect(ui.btn.textContent).toBe('Send');
    expect(ui.status.textContent).toBe('Saved. It sends when you\u2019re back online.');
    expect(host.say).toHaveBeenCalledWith('Feedback saved; it sends when you\u2019re online.');

    // Failed (422)
    vi.spyOn(globalThis, 'fetch').mockImplementation(async url =>
      String(url).includes('relay.example') ? new Response('{}', { status: 422 }) : new Response('{}', { status: 404 }));
    host.fbVals().fbInput({ target: { value: 'Failed feedback' } });
    await host.fbVals().fbSend();
    ui = drawSheet(host, container);
    expect(ui.btn.textContent).toBe('Send');
    expect(ui.status.textContent).toBe("Couldn't send. Your text is still here, so you can try again later.");
    expect(host.state.fbText).toBe('Failed feedback');
    expect(host.say).toHaveBeenCalledWith("Feedback couldn't be sent. Your text is still in the box.");
  });

  it('Finding 8: ignores Send while in flight, keeps newly typed text on return, and unblocks after 20 s timeout', async () => {
    vi.useFakeTimers();
    try {
      const host = makeHost();
      let release;
      const gate = new Promise(r => { release = r; });
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementationOnce(async () => {
        await gate;
        return new Response('{}', { status: 201 });
      });

      host.fbVals().fbInput({ target: { value: 'First message' } });
      const p1 = host.fbVals().fbSend();
      // Second press while first is on its way is ignored
      const p2 = host.fbVals().fbSend();
      await p2;
      expect(fetchSpy).toHaveBeenCalledTimes(1);

      // Person types new text while first send is in flight -> box must not be cleared when p1 resolves
      host.fbVals().fbInput({ target: { value: 'Second draft' } });
      release();
      await p1;
      expect(host.state.fbText).toBe('Second draft');
      expect(host.state.fbSent).toBe(false);

      // A send that hangs > 20 s is given up as queued and unblocks Send
      fetchSpy.mockImplementationOnce(() => new Promise(() => {}));
      const pHang = host.fbVals().fbSend();
      await vi.advanceTimersByTimeAsync(20_000);
      await pHang;
      expect(host.state.fbText).toBe('');
      expect(host.state.fbDone).toContain('Saved');

      // Send works again right after the timed-out attempt
      fetchSpy.mockResolvedValueOnce(new Response('{}', { status: 201 }));
      host.fbVals().fbInput({ target: { value: 'Works again' } });
      await host.fbVals().fbSend();
      expect(host.state.fbSent).toBe(true);
    } finally {
      setEndpoint('');
      vi.useRealTimers();
    }
  });

  it('Finding 23 & 24: GitHub fallback URL uses feedback URL cleaning and respects unticked app details', async () => {
    setEndpoint('');
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const host = makeHost();
    host.state.fbDetails = false;
    host.fbVals().fbInput({ target: { value: 'Check https://example.com/secret and www.foo.bar/a and //evil.example/b' } });
    await host.fbVals().fbSend();

    expect(openSpy).toHaveBeenCalledTimes(1);
    const url = new URL(openSpy.mock.calls[0][0]);
    expect(url.searchParams.get('title')).toBe('[feedback · idea] Check <link> and <link> and <link>');
    expect(url.searchParams.get('body')).toBe('Check <link> and <link> and <link>');
    expect(url.searchParams.get('body')).not.toContain('(from Apogee');
  });
});
