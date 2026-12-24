// Bug reports and feedback, sent to the Apogee repository's Issues through IXORA's relay (relay/worker.js).
//
// Privacy, by construction: a report is built only from the app's own state (what broke, where in the code, which page,
// the last few things tapped, by the names of the controls), never from anything the person has given the app. No
// location or home, no watch list, nothing typed (search or anything else), no stored settings, no exact screen size,
// no IP address read, stored or posted (the relay never reads it; Cloudflare sees it at the edge, as for any website),
// no identifier of any kind. Everything that leaves is scrubbed again just before it goes. Feedback is only what the
// person types, with email addresses and phone numbers removed, and it is posted publicly: the sheet says so.
//
// Delivery: queued on the device, sent when the device is online on Wi-Fi or a wired connection (or on any connection
// where the browser can't tell, which is most iPhones). Feedback the person sends goes as soon as there is any
// connection. Each kind of crash is sent once per version per day, and never more than five reports a day.

import { appBuild } from './app-update';

let ENDPOINT: string = (import.meta.env.VITE_REPORT_URL as string | undefined) || '';
const QK = 'apogee.reports', SK = 'apogee.reports.sent', OK = 'apogee.reports.on';
const MAX_QUEUE = 20, DAILY = 5, FAILED_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SEND_TIMEOUT_MS = 20_000;
const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 15 * 60_000];
const PERMANENT_FAIL = new Set([400, 413, 415, 422]);

// Fixed list of page sections matching PAGES in relay/worker.js.
export const PAGES = new Set([
  'now', 'launches', 'launch', 'orbit', 'explore',
  'explore/vehicles', 'explore/stations', 'explore/missions', 'explore/companies',
  'explore/vehicle', 'explore/booster', 'explore/station', 'explore/mission', 'explore/company', 'explore/pad',
  'other',
]);

export type Crumb = { t: number; k: 'tab' | 'tap' | 'key' | 'page' | 'net' | 'view' | 'note'; w: string };
export interface BugReport { kind: 'bug'; fp: string; message: string; stack: string; where: string; build: string; page: string; crumbs: Crumb[]; env: Env; at: string }
export interface Feedback { kind: 'feedback'; topic: 'bug' | 'idea' | 'other'; text: string; build: string; page: string; env: Env | null; at: string; failed?: boolean; failedAt?: string }
export interface Env { browser: string; os: string; form: 'phone' | 'tablet' | 'desktop'; webgl2: boolean }
type Item = BugReport | Feedback;

// ---------- scrubbing: what leaves, leaves clean ----------
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const PHONE = /(?<![\w.:/-])\+?(?:\(\d{1,4}\)\s*[\d ().\/-]{5,}|\d[\d ().\/-]{7,})\d(?![\w.])/g;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const COORD = /(?:\b(?:[Ll]at(?:itude)?|[Ll]on(?:gitude)?)\s*[:=]?\s*[-+]?\d{1,3}\.\d+(?:[,\s]+(?:[Ll]on(?:gitude)?\s*[:=]?\s*)?[-+]?\d{1,3}\.\d+)?|\d{1,3}°\s*\d{1,2}(?:\.\d+)?[′'](?:\s*\d{1,2}(?:\.\d+)?[″"])?\s*[NSEWnsew](?:[,\s]+\d{1,3}°\s*\d{1,2}(?:\.\d+)?[′'](?:\s*\d{1,2}(?:\.\d+)?[″"])?\s*[NSEWnsew])?|\d{1,3}(?:\.\d+)?°\s*[NSEWnsew](?:[,\s]+\d{1,3}(?:\.\d+)?°\s*[NSEWnsew])?|(?<![\w.])[-+]?\d{1,3}\.\d+(?:,\s*|\s+)[-+]?\d{1,3}\.\d+(?![\w.])|(?<![\w.])\d{1,3}\.\d+\s*[NSEW]\b)/g;
const URLS = /\bhttps?:\/\/[^\s'")\]<>]+|(?<![\w:/])\/\/[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+|:\d+|\/)[^\s'")\]<>]*|\bwww\.[^\s'")\]<>]+/gi;
const QUOTED = /"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|(?<!\w)'(?:\\.|[^'\\]|(?<=\w)'(?=\w))*'(?!\w)|“[^”]*”|(?<!\w)‘(?:[^’]|(?<=\w)’(?=\w))*’(?!\w)/g;

/** when a JSON parse error quotes nested JSON data, remove everything between the first and last double quote first */
function stripJsonQuote(s: string): string {
  if (!s.includes('is not valid JSON')) return s;
  const a = s.indexOf('"'), b = s.lastIndexOf('"');
  return a !== -1 && b > a ? s.slice(0, a + 1) + s.slice(b) : s;
}

/** remove the contents of quoted strings ("…", '…', `…`, “…”, ‘…’, including multi-line) from crash messages before scrubbing */
function stripQuoted(s: string): string {
  return s.replace(QUOTED, m => m[0] + m[m.length - 1]);
}

const STACK_FRAME = /^\s*(?:at\s+(?:.*\([^)]+\)|<url>|[^\s"'`]+:\d+(?::\d+)?)|[^\s"'`]*@(?:<url>|[^\s"'`]+:\d+:\d+))\s*$/;

function stripCrashMessage(s: string): string {
  return stripQuoted(stripJsonQuote(s));
}

function stripCrashStack(s: string, message = ''): string {
  if (message.includes('is not valid JSON') || s.includes('is not valid JSON')) {
    const lines = s.split('\n');
    const i = lines.findIndex(l => STACK_FRAME.test(l));
    return i === -1 ? '' : stripQuoted(lines.slice(i).join('\n'));
  }
  const nl = s.indexOf('\n');
  const head = nl === -1 ? s : s.slice(0, nl);
  const rest = nl === -1 ? '' : s.slice(nl);
  return stripQuoted(stripJsonQuote(head) + rest);
}

/** in crash reports, keep assets/<file>:line:col for the app's own files and replace everything else with <url> */
function cleanCrashUrl(u: string): string {
  const raw = u.startsWith('//') ? 'https:' + u : /^www\./i.test(u) ? 'https://' + u : u;
  const pos = (raw.match(/(:\d+(?::\d+)?)$/) || [''])[0];
  try {
    const p = new URL(raw.slice(0, raw.length - pos.length)).pathname;
    const m = /\/(assets\/[^/].*)$/.exec(p);
    return m ? m[1] + pos : '<url>';
  } catch {
    return '<url>';
  }
}

export function scrub(s: unknown, max = 600, kind: 'bug' | 'feedback' = 'bug'): string {
  const isFeedback = kind === 'feedback';
  return String(s ?? '')
    .replace(URLS, u => (isFeedback ? '<link>' : cleanCrashUrl(u)))
    .replace(EMAIL, '<email>').replace(COORD, '<place>').replace(UUID, '<id>').replace(PHONE, '<number>')
    .replace(/[\u0000-\u0008\u000b-\u001f]/g, '').slice(0, max);
}

/** where you are, by section only, restricted to the fixed PAGES list (anything else becomes "other") */
export function pageOf(hash: string): string {
  const h = String(hash || '').replace(/^#/, '');
  if (!h) return 'now';
  const [a, b] = h.split('/');
  if (a === 'launch') return 'launch';
  if (a === 'explore' && b === 'hall') return 'explore';   // the halls are Explore's first page; which thing you looked at is nobody's business
  const cand = b && a === 'explore' ? `explore/${b}` : a;
  return PAGES.has(cand) ? cand : 'other';
}

/** allowlist of fixed app control aria-labels (never user content or item/shell names) */
const FIXED_LABELS = new Set([
  'Later launch', 'Earlier launch', 'Close', 'Search', 'More',
  'Zoom in (+)', 'Zoom out (−)', 'Zoom in', 'Zoom out',
  'Ambient view', 'Exit ambient', 'Share this launch', 'Alerts for this launch',
  'What is this line?', 'Back to the schedule', 'Clear search', 'Clear',
  'Play', 'Pause', 'Replay the flight', 'Pause the replay', 'End the replay',
  'Back to the globe', 'Earth and the Moon', 'Solar system', 'Ship', 'Ship (on the stack)', 'Super Heavy', 'Payload door', 'Tower', 'Free look',
  'One view', 'Split screen: Super Heavy and the ship', 'Swap the two views', 'Make this the only view', 'Starlink',
  'Fly to this Starlink', 'Fly to Starship and Super Heavy', 'Stop following', 'Follow the rocket',
  'Pick a craft to follow it', 'Follow the ISS', 'Follow Tiangong', 'Follow Hubble',
]);

/** what was tapped, named by the control, never by its content: an allowlisted icon label, anything else by its kind */
export function nameOf(el: Element | null): string {
  if (!el) return 'page';
  const tag = el.tagName.toLowerCase(), role = el.getAttribute('role'), cls = (el.getAttribute('class') || '').split(/\s+/).filter(c => /^[a-z][\w-]{1,20}$/.test(c) && !/^(raised|sunk|key|lens|glass|on|off|pr|spec|gl)$/.test(c))[0] || '';
  const label = el.getAttribute('aria-label') || '', words = (el.textContent || '').trim();
  const own = label && !words && FIXED_LABELS.has(label) ? ' "' + label + '"' : '';
  return (role || tag) + (cls ? '.' + cls : '') + own;
}

// ---------- the trail: the last few things that happened, for "how it happened" ----------
const crumbs: Crumb[] = []; const t0 = performance.now();
export function crumb(k: Crumb['k'], w: string) { crumbs.push({ t: Math.round(performance.now() - t0), k, w: scrub(w, 60) }); if (crumbs.length > 25) crumbs.shift(); }

let cachedWebgl2: boolean | null = null;
function hasWebgl2(): boolean {
  if (cachedWebgl2 !== null) return cachedWebgl2;
  let gl2 = false;
  try {
    const gl = document.createElement('canvas').getContext('webgl2') as (WebGL2RenderingContext & { getExtension?: (name: string) => { loseContext?: () => void } | null }) | null;
    gl2 = !!gl;
    gl?.getExtension?.('WEBGL_lose_context')?.loseContext?.();
  } catch { /* none */ }
  cachedWebgl2 = gl2;
  return gl2;
}

// ---------- what device, roughly: enough to reproduce, too coarse to tell anyone apart ----------
export function env(): Env {
  const ua = navigator.userAgent, m = (re: RegExp) => (ua.match(re) || [])[1];
  const ver = (name: string, re: RegExp) => { const v = m(re); return v ? name + ' ' + v : name; };
  const browser = /Edg\//.test(ua) ? ver('Edge', /Edg\/(\d+)/) : /Firefox\//.test(ua) ? ver('Firefox', /Firefox\/(\d+)/) : /Chrome\//.test(ua) ? ver('Chrome', /Chrome\/(\d+)/)
    : /Version\/(\d+).*Safari/.test(ua) ? ver('Safari', /Version\/(\d+)/) : 'Other';
  const os = /iPhone|iPad|iPod/.test(ua) || (/Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Other';
  const w = Math.min(screen.width, screen.height);
  return { browser, os, form: w < 600 ? 'phone' : w < 1000 ? 'tablet' : 'desktop', webgl2: hasWebgl2() };
}

// ---------- the person's switch (More → Sound has its own; this one lives in About) ----------
export const reportsOn = () => { try { return localStorage.getItem(OK) !== '0'; } catch { return false; } };
export function setReportsOn(on: boolean) {
  try {
    localStorage.setItem(OK, on ? '1' : '0');
    if (!on) {
      const kept = read<Item[]>(QK, []).filter(x => x.kind !== 'bug');
      if (kept.length) write(QK, kept); else localStorage.removeItem(QK);
    }
  } catch { /* private mode */ }
}
export const canSend = () => !!ENDPOINT;
export function setEndpoint(url: string) { ENDPOINT = url; clearRetryTimer(); retryStep = 0; }

let build = '';
export function setBuild(b: string) { build = b; }
const buildNow = () => build || (appBuild() || '').split(' ')[0];
const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) || '') ?? d; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or private */ } };

const itemKey = (it: Item) => (it.kind === 'bug'
  ? `bug|${it.fp}|${it.at}|${it.page}|${it.where}|${it.message}`
  : `fb|${it.topic}|${it.at}|${it.page}|${it.text}`);

function wireBody(it: Item): string {
  if (it.kind === 'feedback') {
    const { failed: _f, failedAt: _fa, ...rest } = it;
    return JSON.stringify(rest);
  }
  return JSON.stringify(it);
}

const isFailedFeedback = (x: Item): x is Feedback => x.kind === 'feedback' && !!x.failed;

function pruneQueue(q: Item[], now = Date.now()): Item[] {
  const out: Item[] = [];
  for (const x of q) {
    const ts = Date.parse(x.at);
    if (x.kind === 'bug') {
      if (!(Number.isFinite(ts) && now - ts > FAILED_TTL_MS)) out.push(x);
      continue;
    }
    if (x.failed) {
      const ref = x.failedAt ? Date.parse(x.failedAt) : ts;
      if (!(Number.isFinite(ref) && now - ref > FAILED_TTL_MS)) out.push(x);
      continue;
    }
    if (Number.isFinite(ts) && now - ts > FAILED_TTL_MS) {
      out.push({ ...x, failed: true, failedAt: new Date(now).toISOString() });
    } else {
      out.push(x);
    }
  }
  return out;
}

function updateQueue(fn: (q: Item[]) => Item[]) {
  write(QK, fn(pruneQueue(read<Item[]>(QK, []))));
}

function removeOne(q: Item[], target: Item): Item[] {
  const key = itemKey(target);
  let removed = false;
  return q.filter(x => {
    if (!removed && itemKey(x) === key) { removed = true; return false; }
    return true;
  });
}

function markFeedbackFailed(q: Item[], target: Feedback): Item[] {
  const key = itemKey(target);
  let marked = false;
  return q.map(x => {
    if (!marked && x.kind === 'feedback' && itemKey(x) === key) { marked = true; return { ...x, failed: true }; }
    return x;
  });
}

function pushQueue(it: Item) {
  updateQueue(q => {
    while (q.length >= MAX_QUEUE) {
      const fi = q.findIndex(isFailedFeedback);
      if (fi !== -1) { q.splice(fi, 1); continue; }
      const bi = q.findIndex(x => x.kind === 'bug');
      if (bi !== -1) { q.splice(bi, 1); continue; }
      if (it.kind === 'bug') return q; // never drop unsent feedback to make room for a crash report
      q.shift();
    }
    q.push(it);
    return q;
  });
}

/** a short, stable name for a kind of crash: its message and where it was thrown */
export function fingerprint(message: string, stack: string): string {
  const top = (stack.split('\n').find(l => /\.(js|ts)/.test(l)) || '').replace(/:\d+:\d+/g, '').trim();
  let h = 2166136261; for (const c of scrub(stripCrashMessage(message), 200) + '|' + top) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function enqueue(it: Item) {
  pushQueue(it);
  flush(true);
}

/** something broke: queue a report (if the person allows it), once per kind per version per day */
export function reportBug(err: unknown, where = 'window') {
  if (!reportsOn()) return;
  const e = err instanceof Error ? err : new Error(typeof err === 'string' ? err : 'Non-error thrown');
  const rawMsg = e.message || '';
  const message = scrub(stripCrashMessage(rawMsg), 300), stack = scrub(stripCrashStack(e.stack || '', rawMsg), 1800), fp = fingerprint(message, stack);
  const day = new Date().toISOString().slice(0, 10), sent = read<Record<string, string>>(SK, {});
  const key = fp + '@' + build;
  if (sent[key] === day) return;
  if (Object.values(sent).filter(d => d === day).length >= DAILY) return;
  sent[key] = day; for (const k in sent) if (sent[k] !== day) delete sent[k]; write(SK, sent);
  enqueue({ kind: 'bug', fp, message, stack, where: scrub(where, 40), build: buildNow(), page: pageOf(location.hash), crumbs: crumbs.slice(), env: env(), at: new Date().toISOString().slice(0, 16) + 'Z' });
}

async function postItem(it: Item): Promise<Response | null> {
  if (!ENDPOINT || !navigator.onLine) return null;
  const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const req = fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: wireBody(it),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      keepalive: true,
      cache: 'no-store',
      ...(ac ? { signal: ac.signal } : {}),
    }).catch(() => null);
    const timeout = new Promise<null>(resolve => {
      timer = setTimeout(() => {
        try { ac?.abort(); } catch { /* ignore */ }
        resolve(null);
      }, SEND_TIMEOUT_MS);
    });
    return await Promise.race([req, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

const inFlight = new Set<string>();
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let retryStep = 0;

function clearRetryTimer() {
  if (retryTimer !== null) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

function hasPendingWork(q: Item[]): boolean {
  return q.some(it => (it.kind === 'feedback' ? !it.failed : reportsOn() && onWifi()));
}

function scheduleRetry(fresh = false) {
  if (!ENDPOINT || retryTimer !== null) return;
  if (fresh && retryStep >= RETRY_DELAYS_MS.length) retryStep = 0;
  if (retryStep >= RETRY_DELAYS_MS.length) return;
  const delay = RETRY_DELAYS_MS[retryStep++];
  retryTimer = setTimeout(() => {
    retryTimer = null;
    flush();
  }, delay);
}

/** what the person wrote, as they wrote it, less any email address, phone number or web address */
export async function sendFeedback(text: string, topic: Feedback['topic'], withDetails: boolean): Promise<'sent' | 'queued' | 'failed' | 'empty'> {
  const t = scrub(text.trim(), 2000, 'feedback'); if (t.length < 3) return 'empty';
  const item: Feedback = {
    kind: 'feedback',
    topic,
    text: t,
    build: withDetails ? buildNow() : '',
    page: withDetails ? pageOf(location.hash) : '',
    env: withDetails ? env() : null,
    at: new Date().toISOString().slice(0, 16) + 'Z',
  };
  pushQueue(item);
  if (!ENDPOINT) return 'queued';
  if (!navigator.onLine) { scheduleRetry(true); return 'queued'; }
  const k = itemKey(item);
  inFlight.add(k);
  let res: Response | null;
  try { res = await postItem(item); } finally { inFlight.delete(k); }
  if (!res) { scheduleRetry(true); return 'queued'; }
  if (res.ok || res.status === 409) {
    updateQueue(cur => removeOne(cur, item));
    retryStep = 0;
    if (!hasPendingWork(read<Item[]>(QK, []))) clearRetryTimer();
    return 'sent';
  }
  if (PERMANENT_FAIL.has(res.status)) {
    updateQueue(cur => markFeedbackFailed(cur, item));
    return 'failed';
  }
  scheduleRetry(true);
  return 'queued';
}

// ---------- delivery ----------
type Conn = { type?: string; saveData?: boolean };
const onWifi = () => { const c = (navigator as unknown as { connection?: Conn }).connection; return !c || !c.type || c.type === 'wifi' || c.type === 'ethernet' || c.type === 'unknown'; };
let busy = false;
export async function flush(fresh = false) {
  if (busy || !ENDPOINT) return;
  if (!navigator.onLine) {
    if (hasPendingWork(pruneQueue(read<Item[]>(QK, [])))) scheduleRetry(fresh);
    return;
  }
  busy = true;
  let retryNeeded = false;
  try {
    const raw = read<Item[]>(QK, []);
    const snap = pruneQueue(raw);
    const prunedChanged = snap.length !== raw.length || snap.some((x, i) => x !== raw[i]);
    if (prunedChanged) write(QK, snap);
    for (const it of snap) {
      if (it.kind === 'bug' && (!onWifi() || !reportsOn())) continue;   // crashes wait for Wi-Fi; feedback goes now
      if (it.kind === 'feedback' && it.failed) continue;                // already rejected by relay; keep marked failed
      if (inFlight.has(itemKey(it))) continue;                          // currently being sent by sendFeedback
      const res = await postItem(it);
      if (!res) { retryNeeded = true; break; }                          // offline or timed out: try later
      if (res.ok || res.status === 409) {
        updateQueue(cur => removeOne(cur, it));
        retryStep = 0;
      } else if (PERMANENT_FAIL.has(res.status)) {
        if (it.kind === 'feedback') updateQueue(cur => markFeedbackFailed(cur, it));
        else updateQueue(cur => removeOne(cur, it));
      } else {
        retryNeeded = true;
        break;                                                          // transient error (403/404/408/429/5xx): try later
      }
    }
  } finally {
    busy = false;
    if (retryNeeded && hasPendingWork(read<Item[]>(QK, []))) scheduleRetry(fresh);
    else if (!hasPendingWork(read<Item[]>(QK, []))) { clearRetryTimer(); retryStep = 0; }
  }
}

/** listen for crashes, keep the trail, and send what's waiting whenever a connection comes back */
export function installReports() {
  addEventListener('error', e => reportBug((e as ErrorEvent).error || (e as ErrorEvent).message, 'window'));
  addEventListener('unhandledrejection', e => reportBug((e as PromiseRejectionEvent).reason, 'promise'));
  addEventListener('online', () => { crumb('net', 'online'); clearRetryTimer(); retryStep = 0; flush(); });
  addEventListener('offline', () => crumb('net', 'offline'));
  addEventListener('hashchange', () => crumb('page', pageOf(location.hash)));
  document.addEventListener('visibilitychange', () => { crumb('view', document.hidden ? 'hidden' : 'shown'); if (!document.hidden) { clearRetryTimer(); retryStep = 0; flush(); } });
  addEventListener('pointerdown', (e: PointerEvent) => { const el = (e.target as Element | null)?.closest?.('button, a, [role="button"], [role="tab"], [role="switch"], [role="option"], input, canvas') || null; crumb('tap', nameOf(el)); }, { capture: true, passive: true });
  addEventListener('keydown', (e: KeyboardEvent) => { if ((e.target as Element | null)?.closest?.('input, textarea, [contenteditable]')) return;   // nothing typed, ever
    if (['Escape', 'Enter', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '/', '+', '-', '0'].includes(e.key) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) crumb('key', (e.ctrlKey || e.metaKey ? 'mod+' : '') + e.key); }, { capture: true, passive: true });
  crumb('page', pageOf(location.hash));
  const c = (navigator as unknown as { connection?: EventTarget & Conn }).connection; if (c && c.addEventListener) c.addEventListener('change', () => flush());
  setTimeout(flush, 5000);
}
