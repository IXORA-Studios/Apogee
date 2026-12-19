// Bug reports and feedback, sent to the Apogee repository's Issues through IXORA's relay (relay/worker.js).
//
// Privacy, by construction: a report is built only from the app's own state (what broke, where in the code, which page,
// the last few things tapped, by the names of the controls), never from anything the person has given the app. No
// location or home, no watch list, nothing typed (search or anything else), no stored settings, no exact screen size,
// no IP address (the relay never reads it or passes it on), no identifier of any kind. Everything that leaves is
// scrubbed again just before it goes. Feedback is only what the person types, with email addresses and phone numbers
// removed, and it is posted publicly: the sheet says so.
//
// Delivery: queued on the device, sent when the device is online on Wi-Fi or a wired connection (or on any connection
// where the browser can't tell, which is most iPhones). Feedback the person sends goes as soon as there is any
// connection. Each kind of crash is sent once per version per day, and never more than five reports a day.

import { appBuild } from './app-update';

const ENDPOINT: string = (import.meta.env.VITE_REPORT_URL as string | undefined) || '';
const QK = 'apogee.reports', SK = 'apogee.reports.sent', OK = 'apogee.reports.on';
const MAX_QUEUE = 20, DAILY = 5;

export type Crumb = { t: number; k: 'tab' | 'tap' | 'key' | 'page' | 'net' | 'view' | 'note'; w: string };
export interface BugReport { kind: 'bug'; fp: string; message: string; stack: string; where: string; build: string; page: string; crumbs: Crumb[]; env: Env; at: string }
export interface Feedback { kind: 'feedback'; topic: 'bug' | 'idea' | 'other'; text: string; build: string; page: string; env: Env | null; at: string }
export interface Env { browser: string; os: string; form: 'phone' | 'tablet' | 'desktop'; theme: 'light' | 'dark'; motion: boolean; webgl2: boolean; online: boolean }
type Item = BugReport | Feedback;

// ---------- scrubbing: what leaves, leaves clean ----------
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const PHONE = /(?<![\w.:/-])\+?\d[\d ().-]{7,}\d(?![\w.])/g;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const COORD = /-?\d{1,3}\.\d{2,},\s*-?\d{1,3}\.\d{2,}/g;
const URLS = /\bhttps?:\/\/[^\s'")]+/g;
/** an address keeps its file and line (that's the bug); its host and anything after ? or # go */
const urlPath = (u: string) => { const pos = (u.match(/(:\d+:\d+)$/) || [''])[0]; try { const x = new URL(u.slice(0, u.length - pos.length)); return x.pathname.replace(/^.*\/(assets\/)/, '$1') + pos; } catch { return '<url>'; } };
export function scrub(s: unknown, max = 600): string {
  return String(s ?? '').replace(URLS, urlPath).replace(EMAIL, '<email>').replace(COORD, '<place>').replace(UUID, '<id>').replace(PHONE, '<number>')
    .replace(/[\u0000-\u0008\u000b-\u001f]/g, '').slice(0, max);
}
/** where you are, by section only: #launch/<id> is "launch", #explore/vehicle/falcon-9 is "explore/vehicle" */
export function pageOf(hash: string): string {
  const h = String(hash || '').replace(/^#/, ''); if (!h) return 'now';
  const [a, b] = h.split('/'); if (a === 'launch') return 'launch';
  return b && a === 'explore' ? 'explore/' + b.replace(/[^a-z-]/g, '').slice(0, 20) : a.replace(/[^a-z-]/g, '').slice(0, 20) || 'now';
}
/** what was tapped, named by the control, never by its content: an icon key by its label, anything else by its kind */
export function nameOf(el: Element | null): string {
  if (!el) return 'page';
  const tag = el.tagName.toLowerCase(), role = el.getAttribute('role'), cls = (el.getAttribute('class') || '').split(/\s+/).filter(c => /^[a-z][\w-]{1,20}$/.test(c) && !/^(raised|sunk|key|lens|glass|on|off|pr|spec|gl)$/.test(c))[0] || '';
  const label = el.getAttribute('aria-label') || '', words = (el.textContent || '').trim();
  // a fixed label on a key with no words of its own is the app's text; labels on rows and cards can carry content
  const own = label && !words && label.length <= 28 && !/\d/.test(label) ? ' "' + label + '"' : '';
  return (role || tag) + (cls ? '.' + cls : '') + own;
}

// ---------- the trail: the last few things that happened, for "how it happened" ----------
const crumbs: Crumb[] = []; const t0 = performance.now();
export function crumb(k: Crumb['k'], w: string) { crumbs.push({ t: Math.round(performance.now() - t0), k, w: scrub(w, 60) }); if (crumbs.length > 25) crumbs.shift(); }

// ---------- what device, roughly: enough to reproduce, too coarse to tell anyone apart ----------
export function env(): Env {
  const ua = navigator.userAgent, m = (re: RegExp) => (ua.match(re) || [])[1];
  const browser = /Edg\//.test(ua) ? 'Edge ' + m(/Edg\/(\d+)/) : /Firefox\//.test(ua) ? 'Firefox ' + m(/Firefox\/(\d+)/) : /Chrome\//.test(ua) ? 'Chrome ' + m(/Chrome\/(\d+)/)
    : /Version\/(\d+).*Safari/.test(ua) ? 'Safari ' + m(/Version\/(\d+)/) : 'Other';
  const os = /iPhone|iPad|iPod/.test(ua) || (/Mac/.test(navigator.platform || '') && navigator.maxTouchPoints > 1) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Other';
  const w = Math.min(screen.width, screen.height);
  let gl2 = false; try { gl2 = !!document.createElement('canvas').getContext('webgl2'); } catch { /* none */ }
  return { browser, os, form: w < 600 ? 'phone' : w < 1000 ? 'tablet' : 'desktop', theme: document.querySelector('.dk') ? 'dark' : 'light',
    motion: !matchMedia('(prefers-reduced-motion: reduce)').matches, webgl2: gl2, online: navigator.onLine };
}

// ---------- the person's switch (More → Sound has its own; this one lives in About) ----------
export const reportsOn = () => { try { return localStorage.getItem(OK) !== '0'; } catch { return false; } };
export function setReportsOn(on: boolean) { try { localStorage.setItem(OK, on ? '1' : '0'); if (!on) localStorage.removeItem(QK); } catch { /* private mode */ } }
export const canSend = () => !!ENDPOINT;

let build = '';
export function setBuild(b: string) { build = b; }
const buildNow = () => build || (appBuild() || '').split(' ')[0];
const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) || '') ?? d; } catch { return d; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* full or private */ } };

/** a short, stable name for a kind of crash: its message and where it was thrown */
export function fingerprint(message: string, stack: string): string {
  const top = (stack.split('\n').find(l => /\.(js|ts)/.test(l)) || '').replace(/:\d+:\d+/g, '').trim();
  let h = 2166136261; for (const c of scrub(message, 200) + '|' + top) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function enqueue(it: Item) {
  const q = read<Item[]>(QK, []); q.push(it); while (q.length > MAX_QUEUE) q.shift(); write(QK, q); flush();
}

/** something broke: queue a report (if the person allows it), once per kind per version per day */
export function reportBug(err: unknown, where = 'window') {
  if (!reportsOn()) return;
  const e = err instanceof Error ? err : new Error(typeof err === 'string' ? err : 'Non-error thrown');
  const message = scrub(e.message, 300), stack = scrub(e.stack || '', 1800), fp = fingerprint(message, stack);
  const day = new Date().toISOString().slice(0, 10), sent = read<Record<string, string>>(SK, {});
  const key = fp + '@' + build;
  if (sent[key] === day) return;
  if (Object.values(sent).filter(d => d === day).length >= DAILY) return;
  sent[key] = day; for (const k in sent) if (sent[k] !== day) delete sent[k]; write(SK, sent);
  enqueue({ kind: 'bug', fp, message, stack, where: scrub(where, 40), build: buildNow(), page: pageOf(location.hash), crumbs: crumbs.slice(), env: env(), at: new Date().toISOString().slice(0, 16) + 'Z' });
}

/** what the person wrote, as they wrote it, less any email address or phone number */
export function sendFeedback(text: string, topic: Feedback['topic'], withDetails: boolean): 'sent' | 'queued' | 'empty' {
  const t = scrub(text.trim(), 2000); if (t.length < 3) return 'empty';
  enqueue({ kind: 'feedback', topic, text: t, build: buildNow(), page: pageOf(location.hash), env: withDetails ? env() : null, at: new Date().toISOString().slice(0, 16) + 'Z' });
  return navigator.onLine && ENDPOINT ? 'sent' : 'queued';
}

// ---------- delivery ----------
type Conn = { type?: string; saveData?: boolean };
const onWifi = () => { const c = (navigator as unknown as { connection?: Conn }).connection; return !c || !c.type || c.type === 'wifi' || c.type === 'ethernet' || c.type === 'unknown'; };
let busy = false;
export async function flush() {
  if (busy || !ENDPOINT || !navigator.onLine) return; busy = true;
  try {
    let q = read<Item[]>(QK, []);
    for (const it of q.slice()) {
      if (it.kind === 'bug' && (!onWifi() || !reportsOn())) continue;   // crashes wait for Wi-Fi; feedback goes now
      const res = await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(it), credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true, cache: 'no-store' }).catch(() => null);
      if (!res) break;                                           // offline after all: try later
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) { q = q.filter(x => x !== it && JSON.stringify(x) !== JSON.stringify(it)); write(QK, q); }
      else break;                                                // the relay is busy or down: try later
    }
  } finally { busy = false; }
}

/** listen for crashes, keep the trail, and send what's waiting whenever a connection comes back */
export function installReports() {
  addEventListener('error', e => reportBug((e as ErrorEvent).error || (e as ErrorEvent).message, 'window'));
  addEventListener('unhandledrejection', e => reportBug((e as PromiseRejectionEvent).reason, 'promise'));
  addEventListener('online', () => { crumb('net', 'online'); flush(); });
  addEventListener('offline', () => crumb('net', 'offline'));
  addEventListener('hashchange', () => crumb('page', pageOf(location.hash)));
  document.addEventListener('visibilitychange', () => { crumb('view', document.hidden ? 'hidden' : 'shown'); if (!document.hidden) flush(); });
  addEventListener('pointerdown', (e: PointerEvent) => { const el = (e.target as Element | null)?.closest?.('button, a, [role="button"], [role="tab"], [role="switch"], [role="option"], input, canvas') || null; crumb('tap', nameOf(el)); }, { capture: true, passive: true });
  addEventListener('keydown', (e: KeyboardEvent) => { if ((e.target as Element | null)?.closest?.('input, textarea, [contenteditable]')) return;   // nothing typed, ever
    if (['Escape', 'Enter', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '/', '+', '-', '0'].includes(e.key) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) crumb('key', (e.ctrlKey || e.metaKey ? 'mod+' : '') + e.key); }, { capture: true, passive: true });
  crumb('page', pageOf(location.hash));
  const c = (navigator as unknown as { connection?: EventTarget & Conn }).connection; if (c && c.addEventListener) c.addEventListener('change', () => flush());
  setTimeout(flush, 5000);
}
