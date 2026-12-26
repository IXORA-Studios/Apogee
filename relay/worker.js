// Apogee's report relay: a Cloudflare Worker that turns the app's bug reports and feedback into GitHub issues.
//
// It is also the app's clock: every 10 minutes it starts the data job (.github/workflows/deploy.yml), because GitHub's own
// schedule runs hours late. Only Cloudflare's Cron Trigger can do that, never a request from outside.
//
// Why a relay: filing an issue needs a GitHub token, and a token in a web page is a token for anyone. The token lives
// here, as a secret, and can do two things on IXORA-Studios/Apogee: write issues and start the data job.
//
// Privacy: this worker never reads, logs or forwards the caller's IP address or headers (other than Origin,
// Content-Type and Content-Length). It accepts only the fields the app sends, scrubs them again, and posts them.
//
// Abuse: posts only from the app's own origin, JSON under 16 KB (counted in bytes), strict field checks before any
// rate limit, Cloudflare rate limits (fail-closed if missing) with lower caps for feedback (5/min) and crashes
// (10/min), 24 h feedback de-duplication by content hash (reserved before network calls, verified by exact marker),
// and one issue per server-computed crash fingerprint (repeats become a short comment, at most 20).
//
// Secrets and settings (wrangler.toml / dashboard):
//   GITHUB_TOKEN    fine-grained token, repository IXORA-Studios/Apogee only, permissions Issues: read and write,
//                   Actions: read and write (to start the data job)
//   REPO            "IXORA-Studios/Apogee"
//   ORIGINS         "https://ixora-studios.github.io"   (comma-separated)
//   LIMIT           required rate-limit binding (see wrangler.toml); missing -> 503
//   LIMIT_FEEDBACK  optional lower rate-limit binding for feedback (see wrangler.toml)
//   LIMIT_BUG       optional lower rate-limit binding for crash reports (fallback: 10/min)

export const TOPICS = ['bug', 'idea', 'other'];
// Fixed list of page sections produced by pageOf() in src/report.ts for the app's real tabs (src/proto/routes.js,
// src/proto/shared.js) and Explore shelves/kinds (src/explore/catalog.js, src/explore/Explore.js), plus 'other'.
export const PAGES = new Set([
  'now', 'launches', 'launch', 'orbit', 'explore',
  'explore/vehicles', 'explore/stations', 'explore/missions', 'explore/companies',
  'explore/vehicle', 'explore/booster', 'explore/station', 'explore/mission', 'explore/company', 'explore/pad',
  'other',
]);
const CRUMB_KINDS = ['tab', 'tap', 'key', 'page', 'net', 'view', 'note'];
const OS_LIST = ['iOS', 'Android', 'macOS', 'Windows', 'Linux', 'Other'];
const FORM_LIST = ['phone', 'tablet', 'desktop'];
const BROWSER_RE = /^(?:(?:Edge|Firefox|Chrome|Safari)(?: \d{1,3})?|Other)$/;
const BUILD_RE = /^[0-9a-zA-Z._-]{1,40}$/;
const AT_RE = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)Z$/;
const AT_PAST_MS = 30 * 24 * 60 * 60 * 1000;
const AT_FUTURE_MS = 24 * 60 * 60 * 1000;
const MAX_BYTES = 16384;
const DEDUPE_MS = 24 * 60 * 60 * 1000;
const FB_WINDOW_MS = 60 * 1000;
const FB_WINDOW_MAX = 5;
const BUG_WINDOW_MS = 60 * 1000;
const BUG_WINDOW_MAX = 10;

// the same scrubbing the app does, again, so the relay doesn't depend on the app being honest
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const PHONE = /(?<![\w.:/-])\+?(?:\(\d{1,4}\)\s*[\d ().\/-]{5,}|\d[\d ().\/-]{7,})\d(?![\w.])/g;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const COORD = /(?:\b(?:[Ll]at(?:itude)?|[Ll]on(?:gitude)?)\s*[:=]?\s*[-+]?\d{1,3}\.\d+(?:[,\s]+(?:[Ll]on(?:gitude)?\s*[:=]?\s*)?[-+]?\d{1,3}\.\d+)?|\d{1,3}°\s*\d{1,2}(?:\.\d+)?[′'](?:\s*\d{1,2}(?:\.\d+)?[″"])?\s*[NSEWnsew](?:[,\s]+\d{1,3}°\s*\d{1,2}(?:\.\d+)?[′'](?:\s*\d{1,2}(?:\.\d+)?[″"])?\s*[NSEWnsew])?|\d{1,3}(?:\.\d+)?°\s*[NSEWnsew](?:[,\s]+\d{1,3}(?:\.\d+)?°\s*[NSEWnsew])?|(?<![\w.])[-+]?\d{1,3}\.\d+(?:,\s*|\s+)[-+]?\d{1,3}\.\d+(?![\w.])|(?<![\w.])\d{1,3}\.\d+\s*[NSEW]\b)/g;
const URL_RE = /\bhttps?:\/\/[^\s'")\]<>]+|(?<![\w:/])\/\/[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+|:\d+|\/)[^\s'")\]<>]*|\bwww\.[^\s'")\]<>]+/gi;
// same quoted-string pattern as src/report.ts (plus curly quotes), keeping contractions intact
const QUOTED = /"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\\n])*`|(?<!\w)'(?:\\.|[^'\\\n])*'(?!\w)|“[^”\n]*”|(?<!\w)‘[^’\n]*’(?!\w)/g;

function stripJsonQuote(s) {
  const str = String(s ?? '');
  if (!str.includes('is not valid JSON')) return str;
  const a = str.indexOf('"'), b = str.lastIndexOf('"');
  return a !== -1 && b > a ? str.slice(0, a + 1) + str.slice(b) : str;
}

export function stripQuoted(s) {
  return String(s ?? '').replace(QUOTED, m => m[0] + m[m.length - 1]);
}

const STACK_FRAME = /^\s*(?:at\s+(?:.*\([^)]+\)|<url>|[^\s"'`]+:\d+(?::\d+)?)|[^\s"'`]*@(?:<url>|[^\s"'`]+:\d+:\d+))\s*$/;

function stripCrashMessage(s) {
  return stripQuoted(stripJsonQuote(s));
}

function stripCrashStack(s, message = '') {
  const str = String(s ?? '');
  if (String(message ?? '').includes('is not valid JSON') || str.includes('is not valid JSON')) {
    const lines = str.split('\n');
    const i = lines.findIndex(l => STACK_FRAME.test(l));
    return i === -1 ? '' : stripQuoted(lines.slice(i).join('\n'));
  }
  const nl = str.indexOf('\n');
  const head = nl === -1 ? str : str.slice(0, nl);
  const rest = nl === -1 ? '' : str.slice(nl);
  return stripQuoted(stripJsonQuote(head) + rest);
}

function cleanCrashUrl(u) {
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

export const clean = (s, max, kind = 'feedback') => {
  const isFeedback = kind === 'feedback';
  return String(s ?? '')
    .replace(URL_RE, u => (isFeedback ? '<link>' : cleanCrashUrl(u)))
    .replace(EMAIL, '<email>').replace(COORD, '<place>').replace(UUID, '<id>').replace(PHONE, '<number>')
    .replace(/[\u0000-\u0008\u000b-\u001f]/g, '')
    .replace(/@(?=\w)/g, '@\u200b')   // no accidental GitHub mentions
    .replace(/#(?=\d)/g, '#\u200b')   // no accidental GitHub issue references
    .slice(0, max);
};

/** escape feedback text for a GitHub Markdown body: backslashes first, then [ ] ( ) !, then < */
export const escFeedbackBody = s => String(s ?? '')
  .replace(/\\/g, '\\\\')
  .replace(/[[\]()!]/g, '\\$&')
  .replace(/</g, '&lt;');

/** same short, stable crash fingerprint as src/report.ts, computed from cleaned message and stack */
export function fingerprint(message, stack) {
  const top = (String(stack ?? '').split('\n').find(l => /\.(js|ts)/.test(l)) || '').replace(/:\d+:\d+/g, '').trim();
  let h = 2166136261;
  for (const c of clean(stripCrashMessage(message), 200, 'bug') + '|' + top) {
    h ^= c.charCodeAt(0);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function validAt(at, now = Date.now()) {
  const m = AT_RE.exec(at);
  if (!m) return false;
  const [, y, mo, d, h, mi] = m.map(Number);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59) return false;
  const ts = Date.UTC(y, mo - 1, d, h, mi);
  if (!Number.isFinite(ts)) return false;
  const dt = new Date(ts);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() + 1 !== mo || dt.getUTCDate() !== d || dt.getUTCHours() !== h || dt.getUTCMinutes() !== mi) return false;
  return ts >= now - AT_PAST_MS && ts <= now + AT_FUTURE_MS;
}

const str = (x, max) => (typeof x === 'string' && x.length <= max ? x : null);

/** escape markdown table / HTML / code characters in interpolated fields */
export const escCell = s => String(s ?? '')
  .replace(/\|/g, '\\|')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/`/g, '\\`')
  .replace(/[\r\n]+/g, ' ');

/** stable short hash of feedback text for 24 h de-duplication */
export function feedbackHash(text) {
  const norm = String(text ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  let h1 = 0x811c9dc5, h2 = 0x811c9dc5 ^ 0x9e3779b9;
  for (let i = 0; i < norm.length; i++) {
    const c = norm.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ (c + i), 2246822519);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

/** the one shape each kind may have; anything else is refused. Returns a clean copy or null. */
export function validate(b, now = Date.now()) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null;
  let build = '';
  if (b.build !== undefined && b.build !== '') {
    if (typeof b.build !== 'string' || !BUILD_RE.test(b.build)) return null;
    build = b.build;
  }
  const rawPage = str(b.page, 40), at = str(b.at, 20);
  if (rawPage == null || at == null || !validAt(at, now)) return null;
  const page = rawPage === '' ? '' : (PAGES.has(rawPage) ? rawPage : 'other');
  let env = null;
  if (b.env != null) {
    if (typeof b.env !== 'object' || Array.isArray(b.env)) return null;
    const browser = str(b.env.browser, 24), os = str(b.env.os, 24), form = str(b.env.form, 24), webgl2 = b.env.webgl2;
    if (!browser || !BROWSER_RE.test(browser) || !os || !OS_LIST.includes(os) || !form || !FORM_LIST.includes(form) || typeof webgl2 !== 'boolean') return null;
    env = { browser, os, form, webgl2 };
  }
  if (b.kind === 'bug') {
    const message = str(b.message, 300), stack = str(b.stack, 1800), where = str(b.where, 40);
    if (message == null || stack == null || where == null || !env || !Array.isArray(b.crumbs) || b.crumbs.length > 25) return null;
    const crumbs = [];
    for (const c of b.crumbs) { if (!c || typeof c.t !== 'number' || !CRUMB_KINDS.includes(c.k) || typeof c.w !== 'string' || c.w.length > 60) return null; crumbs.push({ t: Math.round(c.t), k: c.k, w: clean(c.w, 60, 'bug') }); }
    const cleanMessage = clean(stripCrashMessage(message), 300, 'bug');
    const cleanStack = clean(stripCrashStack(stack, message), 1800, 'bug');
    // ignore caller-supplied fp; compute it here from the cleaned message and stack
    const fp = fingerprint(cleanMessage, cleanStack);
    return { kind: 'bug', fp, message: cleanMessage, stack: cleanStack, where: clean(where, 40, 'bug'), build, page, crumbs, env, at };
  }
  if (b.kind === 'feedback') {
    const text = str(b.text, 2000); if (!text || text.trim().length < 3 || !TOPICS.includes(b.topic)) return null;
    const cleanText = clean(text, 2000, 'feedback');
    if (cleanText.trim().length < 3) return null;
    return { kind: 'feedback', topic: b.topic, text: cleanText, build, page, env, at };
  }
  return null;
}

const fence = s => '```\n' + String(s).replace(/```/g, "'''") + '\n```';
const envLine = e => (e ? `${escCell(e.browser)} · ${escCell(e.os)} · ${escCell(e.form)}${e.webgl2 ? '' : ' · no WebGL 2'}` : 'not included');
const ago = (crumbs) => { const end = crumbs.length ? crumbs[crumbs.length - 1].t : 0; return crumbs.map(c => `- ${((c.t - end) / 1000).toFixed(1)} s · ${escCell(c.k)} · ${escCell(c.w)}`).join('\n') || '- (nothing recorded)'; };

/** the issue for a report: title, body and labels */
export function issueFor(r) {
  if (r.kind === 'bug') return {
    title: `[bug ${r.fp}] ${r.message.split('\n')[0].slice(0, 90) || 'Error'}`,
    labels: ['auto-report', 'bug'],
    body: `**Automatic crash report** from Apogee (no personal information: see \`src/report.ts\`).\n\n`
      + `| | |\n|---|---|\n| Where | ${escCell(r.where)}${r.page ? ` on **${escCell(r.page)}**` : ''} |\n| Version | ${escCell(r.build || 'unknown')} |\n| Device | ${envLine(r.env)} |\n| When | ${escCell(r.at)} |\n\n`
      + `### Error\n${fence(r.message)}\n\n### Stack\n${fence(r.stack || '(none)')}\n\n### What happened before (last ${r.crumbs.length})\n${ago(r.crumbs)}\n`,
  };
  const h = feedbackHash(r.text);
  const bodyText = escFeedbackBody(r.text);
  const fromPage = r.page ? ` from **${escCell(r.page)}**` : '';
  return {
    title: `[feedback · ${r.topic}] ${String(r.text ?? '').split('\n')[0].slice(0, 80)}`,
    labels: ['feedback', r.topic === 'bug' ? 'bug' : r.topic === 'idea' ? 'enhancement' : 'question'],
    body: `**Feedback from the app** (${escCell(r.topic)}), sent ${escCell(r.at)}${fromPage}.\n\n${bodyText.split('\n').map(l => '> ' + l).join('\n')}\n\n`
      + `<sub>Version ${escCell(r.build || 'unknown')} · ${envLine(r.env)}.</sub>\n<!-- fb:${h} -->\n`,
  };
}

/** read request body up to max UTF-8 bytes; aborts immediately if exceeded */
async function readLimitedBytes(req, max) {
  if (!req.body) return { ok: true, text: '' };
  const reader = req.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new TextEncoder().encode(String(value));
      total += chunk.byteLength;
      if (total > max) {
        try { await reader.cancel(); } catch { /* ignore */ }
        return { ok: false, text: '' };
      }
      chunks.push(chunk);
    }
  } finally {
    try { reader.releaseLock(); } catch { /* ignore */ }
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) { out.set(c, off); off += c.byteLength; }
  return { ok: true, text: new TextDecoder().decode(out) };
}

const recentFeedback = new Map();   // hash -> timestamp (ms), pruned to 24 h (also holds in-flight reservations)
let fbHits = [];                    // fallback sliding window (timestamps in ms) when LIMIT_FEEDBACK is absent
let bugHits = [];                   // fallback sliding window (timestamps in ms) when LIMIT_BUG is absent

export function _resetRelayState() { recentFeedback.clear(); fbHits = []; bugHits = []; }

function checkFallbackFeedbackCap(now) {
  fbHits = fbHits.filter(t => now - t < FB_WINDOW_MS);
  if (fbHits.length >= FB_WINDOW_MAX) return false;
  fbHits.push(now);
  return true;
}

function checkFallbackBugCap(now) {
  bugHits = bugHits.filter(t => now - t < BUG_WINDOW_MS);
  if (bugHits.length >= BUG_WINDOW_MAX) return false;
  bugHits.push(now);
  return true;
}

async function gh(env, path, init = {}) {
  return fetch('https://api.github.com/repos/' + env.REPO + path, { ...init, headers: { Authorization: 'Bearer ' + env.GITHUB_TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'apogee-relay', 'X-GitHub-Api-Version': '2022-11-28', ...(init.body ? { 'Content-Type': 'application/json' } : {}) } });
}

/** starts the data job on main; a refusal is thrown, so it shows as failed under the worker's Cron Events */
export async function refresh(env) {
  const res = await gh(env, '/actions/workflows/deploy.yml/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main' }) });
  if (!res.ok) throw new Error('GitHub refused to start the data job: ' + res.status + (res.status === 401 ? ' (the token has expired)' : res.status === 403 || res.status === 404 ? ' (the token lacks Actions: read and write)' : ''));
}

export default {
  async scheduled(event, env) { await refresh(env); },
  async fetch(req, env) {
    const origins = String(env.ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean), origin = req.headers.get('Origin') || '';
    const cors = origins.includes(origin) ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400', Vary: 'Origin' } : {};
    const say = (status, msg) => new Response(JSON.stringify({ ok: status < 300, msg }), { status, headers: { 'Content-Type': 'application/json', ...cors } });
    if (req.method === 'OPTIONS') return new Response(null, { status: origins.includes(origin) ? 204 : 403, headers: cors });
    if (req.method !== 'POST' || !origins.includes(origin)) return say(403, 'not from the app');
    if (!/^application\/json/.test(req.headers.get('Content-Type') || '')) return say(415, 'json only');

    // check Content-Length first, then stream-read capped by UTF-8 bytes (never unbounded req.text())
    const cl = req.headers.get('Content-Length');
    if (cl !== null) {
      const n = Number(cl);
      if (!Number.isFinite(n) || n < 0 || n > MAX_BYTES) return say(413, 'too long');
    }
    const readRes = await readLimitedBytes(req, MAX_BYTES);
    if (!readRes.ok) return say(413, 'too long');
    let body; try { body = JSON.parse(readRes.text); } catch { return say(400, 'not json'); }
    const now = Date.now();
    const r = validate(body, now); if (!r) return say(422, 'not a report');

    // refuse if LIMIT binding is missing (fail closed, never run unlimited)
    if (!env.LIMIT || typeof env.LIMIT.limit !== 'function') return say(503, 'rate limit unavailable');

    // feedback de-duplication by content hash within 24 h: reserve before any await so concurrent duplicates make one issue
    let fbHash = null;
    let reserved = false;
    if (r.kind === 'feedback') {
      for (const [k, ts] of recentFeedback) if (now - ts >= DEDUPE_MS) recentFeedback.delete(k);
      fbHash = feedbackHash(r.text);
      if (recentFeedback.has(fbHash)) return say(409, 'duplicate');
      recentFeedback.set(fbHash, now);
      reserved = true;
    }

    try {
      // rate limits by kind (lower caps for feedback and crashes), with 'all' as global backstop; never keyed on IP
      if (r.kind === 'feedback') {
        if (env.LIMIT_FEEDBACK && typeof env.LIMIT_FEEDBACK.limit === 'function') {
          const { success } = await env.LIMIT_FEEDBACK.limit({ key: 'feedback' });
          if (!success) return say(429, 'busy');
        } else {
          if (!checkFallbackFeedbackCap(now)) return say(429, 'busy');
          const { success } = await env.LIMIT.limit({ key: 'feedback' });
          if (!success) return say(429, 'busy');
        }
      } else {
        if (env.LIMIT_BUG && typeof env.LIMIT_BUG.limit === 'function') {
          const { success } = await env.LIMIT_BUG.limit({ key: 'bug' });
          if (!success) return say(429, 'busy');
        } else {
          if (!checkFallbackBugCap(now)) return say(429, 'busy');
          const { success } = await env.LIMIT.limit({ key: 'bug' });
          if (!success) return say(429, 'busy');
        }
      }
      const { success: allOk } = await env.LIMIT.limit({ key: 'all' });
      if (!allOk) return say(429, 'busy');

      const is = issueFor(r);
      if (r.kind === 'bug') {
        // the same crash again: a line on the open issue (up to 20), not a new issue
        const prefix = `[bug ${r.fp}]`;
        const q = encodeURIComponent(`repo:${env.REPO} is:issue is:open label:auto-report in:title "${prefix}"`);
        const found = await fetch('https://api.github.com/search/issues?q=' + q, { headers: { Authorization: 'Bearer ' + env.GITHUB_TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'apogee-relay' } }).then(x => (x.ok ? x.json() : null)).catch(() => null);
        const hasAutoLabel = it => Array.isArray(it.labels) && it.labels.some(l => (typeof l === 'string' ? l : l && l.name) === 'auto-report');
        const hit = found && Array.isArray(found.items) && found.items.find(it => it && typeof it.title === 'string' && it.title.startsWith(prefix) && hasAutoLabel(it));
        if (hit) {
          if (hit.comments >= 20) return say(200, 'known');
          const res = await gh(env, `/issues/${hit.number}/comments`, { method: 'POST', body: JSON.stringify({ body: `Seen again: ${escCell(r.at)}${r.page ? ` · ${escCell(r.page)}` : ''} · version ${escCell(r.build || 'unknown')} · ${envLine(r.env)}` }) });
          return say(res.ok ? 200 : 502, res.ok ? 'counted' : 'github refused');
        }
      } else {
        // cross-isolate 24 h feedback de-duplication check via GitHub Search (exact marker required)
        const marker = `<!-- fb:${fbHash} -->`;
        const since = new Date(now - DEDUPE_MS).toISOString().slice(0, 10);
        const q = encodeURIComponent(`repo:${env.REPO} is:issue label:feedback "fb:${fbHash}" created:>=${since}`);
        const found = await fetch('https://api.github.com/search/issues?q=' + q, { headers: { Authorization: 'Bearer ' + env.GITHUB_TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'apogee-relay' } }).then(x => (x.ok ? x.json() : null)).catch(() => null);
        const hit = found && Array.isArray(found.items) && found.items.find(it => it && typeof it.body === 'string' && it.body.includes(marker) && it.created_at && (now - Date.parse(it.created_at) < DEDUPE_MS));
        if (hit) {
          recentFeedback.set(fbHash, Date.parse(hit.created_at) || now);
          reserved = false;
          return say(409, 'duplicate');
        }
      }
      const res = await gh(env, '/issues', { method: 'POST', body: JSON.stringify(is) });
      if (res.ok && r.kind === 'feedback') {
        recentFeedback.set(fbHash, now);
        reserved = false;
      }
      return say(res.ok ? 201 : 502, res.ok ? 'filed' : 'github refused');
    } finally {
      if (reserved && fbHash) recentFeedback.delete(fbHash);
    }
  },
};
