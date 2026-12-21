// Apogee's report relay: a Cloudflare Worker that turns the app's bug reports and feedback into GitHub issues.
//
// Why a relay: filing an issue needs a GitHub token, and a token in a web page is a token for anyone. The token lives
// here, as a secret, and can do one thing: write issues on IXORA-Studios/Apogee.
//
// Privacy: this worker never reads, logs or forwards the caller's IP address or headers (other than Origin,
// Content-Type and Content-Length). It accepts only the fields the app sends, scrubs them again, and posts them.
//
// Abuse: posts only from the app's own origin, JSON under 16 KB (counted in bytes), strict field checks before any
// rate limit, Cloudflare rate limits (fail-closed if missing) with a lower cap for feedback, 24 h feedback
// de-duplication by content hash, and one issue per kind of crash (repeats become a short comment, at most 20).
//
// Secrets and settings (wrangler.toml / dashboard):
//   GITHUB_TOKEN    fine-grained token, repository IXORA-Studios/Apogee only, permission Issues: read and write
//   REPO            "IXORA-Studios/Apogee"
//   ORIGINS         "https://ixora-studios.github.io"   (comma-separated)
//   LIMIT           required rate-limit binding (see wrangler.toml); missing -> 503
//   LIMIT_FEEDBACK  optional lower rate-limit binding for feedback (see wrangler.toml)

export const TOPICS = ['bug', 'idea', 'other'];
const CRUMB_KINDS = ['tab', 'tap', 'key', 'page', 'net', 'view', 'note'];
const OS_LIST = ['iOS', 'Android', 'macOS', 'Windows', 'Linux', 'Other'];
const FORM_LIST = ['phone', 'tablet', 'desktop'];
const BROWSER_RE = /^(?:(?:Edge|Firefox|Chrome|Safari)(?: \d{1,3})?|Other)$/;
const MAX_BYTES = 16384;
const DEDUPE_MS = 24 * 60 * 60 * 1000;
const FB_WINDOW_MS = 60 * 1000;
const FB_WINDOW_MAX = 5;

// the same scrubbing the app does, again, so the relay doesn't depend on the app being honest
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g;
const PHONE = /(?<![\w.:/-])\+?(?:\(\d{1,4}\)\s*[\d ().\/-]{5,}|\d[\d ().\/-]{7,})\d(?![\w.])/g;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const COORD = /(?:\b(?:[Ll]at(?:itude)?|[Ll]on(?:gitude)?)\s*[:=]?\s*[-+]?\d{1,3}\.\d+(?:[,\s]+(?:[Ll]on(?:gitude)?\s*[:=]?\s*)?[-+]?\d{1,3}\.\d+)?|\d{1,3}°\s*\d{1,2}(?:\.\d+)?[′'](?:\s*\d{1,2}(?:\.\d+)?[″"])?\s*[NSEWnsew](?:[,\s]+\d{1,3}°\s*\d{1,2}(?:\.\d+)?[′'](?:\s*\d{1,2}(?:\.\d+)?[″"])?\s*[NSEWnsew])?|\d{1,3}(?:\.\d+)?°\s*[NSEWnsew](?:[,\s]+\d{1,3}(?:\.\d+)?°\s*[NSEWnsew])?|(?<![\w.])[-+]?\d{1,3}\.\d+(?:,\s*|\s+)[-+]?\d{1,3}\.\d+(?![\w.])|(?<![\w.])\d{1,3}\.\d+\s*[NSEW]\b)/g;

export const clean = (s, max) => String(s ?? '').replace(/\bhttps?:\/\/[^\s'")]+/g, u => { try { return new URL(u).pathname; } catch { return '<url>'; } })
  .replace(EMAIL, '<email>').replace(COORD, '<place>').replace(UUID, '<id>').replace(PHONE, '<number>').replace(/[\u0000-\u0008\u000b-\u001f]/g, '')
  .replace(/@(?=\w)/g, '@\u200b')   // no accidental GitHub mentions
  .replace(/#(?=\d)/g, '#\u200b')   // no accidental GitHub issue references
  .slice(0, max);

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
export function validate(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null;
  const build = str(b.build, 40) ?? '', page = str(b.page, 40), at = str(b.at, 20);
  if (page == null || at == null || !/^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/.test(at) || !/^[a-z/-]*$/.test(page)) return null;
  let env = null;
  if (b.env != null) {
    if (typeof b.env !== 'object' || Array.isArray(b.env)) return null;
    const browser = str(b.env.browser, 24), os = str(b.env.os, 24), form = str(b.env.form, 24), webgl2 = b.env.webgl2;
    if (!browser || !BROWSER_RE.test(browser) || !os || !OS_LIST.includes(os) || !form || !FORM_LIST.includes(form) || typeof webgl2 !== 'boolean') return null;
    env = { browser, os, form, webgl2 };
  }
  if (b.kind === 'bug') {
    const fp = str(b.fp, 8), message = str(b.message, 300), stack = str(b.stack, 1800), where = str(b.where, 40);
    if (!fp || !/^[0-9a-f]{8}$/.test(fp) || message == null || stack == null || where == null || !env || !Array.isArray(b.crumbs) || b.crumbs.length > 25) return null;
    const crumbs = [];
    for (const c of b.crumbs) { if (!c || typeof c.t !== 'number' || !CRUMB_KINDS.includes(c.k) || typeof c.w !== 'string' || c.w.length > 60) return null; crumbs.push({ t: Math.round(c.t), k: c.k, w: clean(c.w, 60) }); }
    return { kind: 'bug', fp, message: clean(message, 300), stack: clean(stack, 1800), where: clean(where, 40), build: clean(build, 40), page, crumbs, env, at };
  }
  if (b.kind === 'feedback') {
    const text = str(b.text, 2000); if (!text || text.trim().length < 3 || !TOPICS.includes(b.topic)) return null;
    return { kind: 'feedback', topic: b.topic, text: clean(text, 2000), build: clean(build, 40), page, env, at };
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
      + `| | |\n|---|---|\n| Where | ${escCell(r.where)} on **${escCell(r.page)}** |\n| Version | ${escCell(r.build || 'unknown')} |\n| Device | ${envLine(r.env)} |\n| When | ${escCell(r.at)} |\n\n`
      + `### Error\n${fence(r.message)}\n\n### Stack\n${fence(r.stack || '(none)')}\n\n### What happened before (last ${r.crumbs.length})\n${ago(r.crumbs)}\n`,
  };
  const h = feedbackHash(r.text);
  return {
    title: `[feedback · ${r.topic}] ${r.text.split('\n')[0].slice(0, 80)}`,
    labels: ['feedback', r.topic === 'bug' ? 'bug' : r.topic === 'idea' ? 'enhancement' : 'question'],
    body: `**Feedback from the app** (${escCell(r.topic)}), sent ${escCell(r.at)} from **${escCell(r.page)}**.\n\n${r.text.split('\n').map(l => '> ' + l).join('\n')}\n\n`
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

const recentFeedback = new Map();   // hash -> timestamp (ms), pruned to 24 h
let fbHits = [];                    // fallback sliding window (timestamps in ms) when LIMIT_FEEDBACK is absent

export function _resetRelayState() { recentFeedback.clear(); fbHits = []; }

function checkFallbackFeedbackCap(now) {
  fbHits = fbHits.filter(t => now - t < FB_WINDOW_MS);
  if (fbHits.length >= FB_WINDOW_MAX) return false;
  fbHits.push(now);
  return true;
}

async function gh(env, path, init = {}) {
  return fetch('https://api.github.com/repos/' + env.REPO + path, { ...init, headers: { Authorization: 'Bearer ' + env.GITHUB_TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'apogee-relay', 'X-GitHub-Api-Version': '2022-11-28', ...(init.body ? { 'Content-Type': 'application/json' } : {}) } });
}

export default {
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
    const r = validate(body); if (!r) return say(422, 'not a report');

    // refuse if LIMIT binding is missing (fail closed, never run unlimited)
    if (!env.LIMIT || typeof env.LIMIT.limit !== 'function') return say(503, 'rate limit unavailable');

    const now = Date.now();
    // feedback de-duplication by content hash within 24 h (before spending GitHub calls or creating duplicates)
    if (r.kind === 'feedback') {
      for (const [k, ts] of recentFeedback) if (now - ts >= DEDUPE_MS) recentFeedback.delete(k);
      const h = feedbackHash(r.text);
      if (recentFeedback.has(h)) return say(409, 'duplicate');
    }

    // rate limits by kind (much lower cap for feedback), with 'all' as global backstop; never keyed on IP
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
      const { success } = await env.LIMIT.limit({ key: 'bug' });
      if (!success) return say(429, 'busy');
    }
    const { success: allOk } = await env.LIMIT.limit({ key: 'all' });
    if (!allOk) return say(429, 'busy');

    const is = issueFor(r);
    if (r.kind === 'bug') {
      // the same crash again: a line on the open issue (up to 20), not a new issue
      const q = encodeURIComponent(`repo:${env.REPO} is:issue is:open label:auto-report in:title "[bug ${r.fp}]"`);
      const found = await fetch('https://api.github.com/search/issues?q=' + q, { headers: { Authorization: 'Bearer ' + env.GITHUB_TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'apogee-relay' } }).then(x => (x.ok ? x.json() : null)).catch(() => null);
      const hit = found && found.items && found.items[0];
      if (hit) {
        if (hit.comments >= 20) return say(200, 'known');
        const res = await gh(env, `/issues/${hit.number}/comments`, { method: 'POST', body: JSON.stringify({ body: `Seen again: ${escCell(r.at)} · ${escCell(r.page)} · version ${escCell(r.build || 'unknown')} · ${envLine(r.env)}` }) });
        return say(res.ok ? 200 : 502, res.ok ? 'counted' : 'github refused');
      }
    } else {
      // cross-isolate 24 h feedback de-duplication check via GitHub Search
      const h = feedbackHash(r.text);
      const since = new Date(now - DEDUPE_MS).toISOString().slice(0, 10);
      const q = encodeURIComponent(`repo:${env.REPO} is:issue label:feedback "fb:${h}" created:>=${since}`);
      const found = await fetch('https://api.github.com/search/issues?q=' + q, { headers: { Authorization: 'Bearer ' + env.GITHUB_TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'apogee-relay' } }).then(x => (x.ok ? x.json() : null)).catch(() => null);
      const hit = found && found.items && found.items.find(it => it && it.created_at && (now - Date.parse(it.created_at) < DEDUPE_MS));
      if (hit) { recentFeedback.set(h, Date.parse(hit.created_at) || now); return say(409, 'duplicate'); }
    }
    const res = await gh(env, '/issues', { method: 'POST', body: JSON.stringify(is) });
    if (res.ok && r.kind === 'feedback') recentFeedback.set(feedbackHash(r.text), now);
    return say(res.ok ? 201 : 502, res.ok ? 'filed' : 'github refused');
  },
};
