// Apogee's report relay: a Cloudflare Worker that turns the app's bug reports and feedback into GitHub issues.
//
// Why a relay: filing an issue needs a GitHub token, and a token in a web page is a token for anyone. The token lives
// here, as a secret, and can do one thing: write issues on IXORA-Studios/Apogee.
//
// Privacy: this worker never reads, logs or forwards the caller's IP address or headers (other than Origin and
// Content-Type). It accepts only the fields the app sends, scrubs them again, and posts them. Nothing is stored here.
//
// Abuse: posts only from the app's own origin, JSON under 16 KB, strict field checks, Cloudflare rate limits, and one
// issue per kind of crash (repeats become a short comment on the open issue, at most 20 of them).
//
// Secrets and settings (wrangler.toml / dashboard):
//   GITHUB_TOKEN   fine-grained token, repository IXORA-Studios/Apogee only, permission Issues: read and write
//   REPO           "IXORA-Studios/Apogee"
//   ORIGINS        "https://ixora-studios.github.io"   (comma-separated)
//   LIMIT          optional rate-limit binding (see wrangler.toml)

export const TOPICS = ['bug', 'idea', 'other'];
const ENV_KEYS = { browser: 'string', os: 'string', form: 'string', theme: 'string', motion: 'boolean', webgl2: 'boolean', online: 'boolean' };
const CRUMB_KINDS = ['tab', 'tap', 'key', 'page', 'net', 'view', 'note'];

// the same scrubbing the app does, again, so the relay doesn't depend on the app being honest
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+/g, PHONE = /(?<![\w.:/-])\+?\d[\d ().-]{7,}\d(?![\w.])/g;
const UUID = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, COORD = /-?\d{1,3}\.\d{2,},\s*-?\d{1,3}\.\d{2,}/g;
export const clean = (s, max) => String(s ?? '').replace(/\bhttps?:\/\/[^\s'")]+/g, u => { try { return new URL(u).pathname; } catch { return '<url>'; } })
  .replace(EMAIL, '<email>').replace(COORD, '<place>').replace(UUID, '<id>').replace(PHONE, '<number>').replace(/[\u0000-\u0008\u000b-\u001f]/g, '')
  .replace(/@(?=\w)/g, '@\u200b')   // no accidental GitHub mentions
  .slice(0, max);
const str = (x, max) => (typeof x === 'string' && x.length <= max ? x : null);

/** the one shape each kind may have; anything else is refused. Returns a clean copy or null. */
export function validate(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return null;
  const build = str(b.build, 40) ?? '', page = str(b.page, 40), at = str(b.at, 20);
  if (page == null || at == null || !/^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/.test(at) || !/^[a-z/-]*$/.test(page)) return null;
  let env = null;
  if (b.env != null) {
    if (typeof b.env !== 'object') return null; env = {};
    for (const [k, t] of Object.entries(ENV_KEYS)) { if (typeof b.env[k] !== t) return null; env[k] = t === 'string' ? clean(b.env[k], 24) : b.env[k]; }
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
const envLine = e => (e ? `${e.browser} · ${e.os} · ${e.form} · ${e.theme}${e.motion ? '' : ' · reduced motion'}${e.webgl2 ? '' : ' · no WebGL 2'}` : 'not included');
const ago = (crumbs) => { const end = crumbs.length ? crumbs[crumbs.length - 1].t : 0; return crumbs.map(c => `- ${((c.t - end) / 1000).toFixed(1)} s · ${c.k} · ${c.w}`).join('\n') || '- (nothing recorded)'; };

/** the issue for a report: title, body and labels */
export function issueFor(r) {
  if (r.kind === 'bug') return {
    title: `[bug ${r.fp}] ${r.message.split('\n')[0].slice(0, 90) || 'Error'}`,
    labels: ['auto-report', 'bug'],
    body: `**Automatic crash report** from Apogee (no personal information: see \`src/report.ts\`).\n\n`
      + `| | |\n|---|---|\n| Where | ${r.where} on **${r.page}** |\n| Version | ${r.build || 'unknown'} |\n| Device | ${envLine(r.env)} |\n| When | ${r.at} |\n\n`
      + `### Error\n${fence(r.message)}\n\n### Stack\n${fence(r.stack || '(none)')}\n\n### What happened before (last ${r.crumbs.length})\n${ago(r.crumbs)}\n`,
  };
  return {
    title: `[feedback · ${r.topic}] ${r.text.split('\n')[0].slice(0, 80)}`,
    labels: ['feedback', r.topic === 'bug' ? 'bug' : r.topic === 'idea' ? 'enhancement' : 'question'],
    body: `**Feedback from the app** (${r.topic}), sent ${r.at} from **${r.page}**.\n\n${r.text.split('\n').map(l => '> ' + l).join('\n')}\n\n`
      + `<sub>Version ${r.build || 'unknown'} · ${envLine(r.env)}. Email addresses and phone numbers are removed before posting.</sub>\n`,
  };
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
    // a rate limit keyed on nothing about the caller: the whole relay, then each kind of crash
    if (env.LIMIT) { const { success } = await env.LIMIT.limit({ key: 'all' }); if (!success) return say(429, 'busy'); }
    const raw = await req.text(); if (raw.length > 16384) return say(413, 'too long');
    let body; try { body = JSON.parse(raw); } catch { return say(400, 'not json'); }
    const r = validate(body); if (!r) return say(422, 'not a report');
    const is = issueFor(r);
    if (r.kind === 'bug') {
      // the same crash again: a line on the open issue (up to 20), not a new issue
      const q = encodeURIComponent(`repo:${env.REPO} is:issue is:open label:auto-report in:title "[bug ${r.fp}]"`);
      const found = await fetch('https://api.github.com/search/issues?q=' + q, { headers: { Authorization: 'Bearer ' + env.GITHUB_TOKEN, Accept: 'application/vnd.github+json', 'User-Agent': 'apogee-relay' } }).then(x => (x.ok ? x.json() : null)).catch(() => null);
      const hit = found && found.items && found.items[0];
      if (hit) {
        if (hit.comments >= 20) return say(200, 'known');
        const res = await gh(env, `/issues/${hit.number}/comments`, { method: 'POST', body: JSON.stringify({ body: `Seen again: ${r.at} · ${r.page} · version ${r.build || 'unknown'} · ${envLine(r.env)}` }) });
        return say(res.ok ? 200 : 502, res.ok ? 'counted' : 'github refused');
      }
    }
    const res = await gh(env, '/issues', { method: 'POST', body: JSON.stringify(is) });
    return say(res.ok ? 201 : 502, res.ok ? 'filed' : 'github refused');
  },
};
