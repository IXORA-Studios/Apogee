// Apogee's search: one index over everything the app knows, answered in a few milliseconds on a phone.
//
// How it stays fast: each source (launches, ~16,000 satellites, Explore, settings) is a segment with its words
// sorted once, so a typed word is a binary search to the first word it starts, then a short walk. Every word of
// the query must match (prefix, so "fal 9" finds Falcon 9); a word with no match gets a typo pass over the
// segment's vocabulary (one slip in four letters, two in seven). Segments rebuild only when their feed changes.
//
// Ranking: where the word matched (name over alias over keyword), exact over prefix over typo, what kind of thing
// it is (a launch coming up soon or something you watch beats one of 9,000 Starlinks), and what you picked before.
import { catalog, onCatalog, GROUP_LABEL } from '../sky/catalog';
import { allLaunches, recentLaunches, onLaunches, readWatch } from '../sky/launches';
import { station, onStations } from '../sky/stations';
import { model, onModel, loadFleet, P, shortSite, companyName } from '../explore/model.js';
import { SHELVES } from '../explore/catalog.js';
// @ts-ignore plain JS shared with the data job
import { shortRocket, plainMission } from '../launch/ics.mjs';

export const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const split = s => norm(s).split(/[^a-z0-9]+/).filter(Boolean);
const DONE = new Set(['Success', 'Failure', 'Partial Failure']);

/** words a record can be found by: each word, letters split from numbers (b1088 → 1088), and short names joined (falcon 9 → falcon9) */
function wordsOf(text) {
  const t = split(text), out = new Set(t);
  for (const w of t) { const m = w.match(/^([a-z]+)(\d+[a-z]?)$/); if (m) out.add(m[2]); }
  if (t.length > 1 && t.length <= 4) out.add(t.join(''));
  return out;
}

// ---------------------------------------------------------------- segments
// a record: { id, group, kind, title, sub, icon, w (base weight), to (a nav target) | run (a function), keys: [[text, weight]] }
function buildSegment(recs) {
  const toks = [], ids = [], wts = [];
  recs.forEach((r, i) => {
    const seen = new Map();
    for (const [text, w] of r.keys) for (const t of wordsOf(text)) if (!seen.has(t) || seen.get(t) < w) seen.set(t, w);
    for (const [t, w] of seen) { toks.push(t); ids.push(i); wts.push(w); }
    r.nt = norm(r.title);
  });
  const ord = toks.map((_, i) => i).sort((a, b) => (toks[a] < toks[b] ? -1 : toks[a] > toks[b] ? 1 : 0));
  const T = ord.map(i => toks[i]), I = Int32Array.from(ord.map(i => ids[i])), W = Float32Array.from(ord.map(i => wts[i]));
  // vocabulary: each distinct word and where its run starts and ends, for the typo pass
  const vocab = []; for (let i = 0; i < T.length; i++) { if (!i || T[i] !== T[i - 1]) vocab.push([T[i], i, i + 1]); else vocab[vocab.length - 1][2] = i + 1; }
  return { recs, T, I, W, vocab };
}
function lowerBound(T, q) { let lo = 0, hi = T.length; while (lo < hi) { const m = (lo + hi) >> 1; if (T[m] < q) lo = m + 1; else hi = m; } return lo; }

// Damerau–Levenshtein with a ceiling: stops as soon as the distance must exceed k
function within(a, b, k) {
  if (Math.abs(a.length - b.length) > k) return k + 1;
  const n = a.length, m = b.length; let prev2 = null, prev = new Array(m + 1), cur = new Array(m + 1);
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    cur[0] = i; let best = i;
    for (let j = 1; j <= m; j++) {
      const c = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + c);
      if (prev2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v; if (v < best) best = v;
    }
    if (best > k) return k + 1;
    prev2 = prev; prev = cur; cur = new Array(m + 1);
  }
  return prev[m];
}

function matchWord(seg, q) {
  const out = new Map(), { T, I, W } = seg;
  for (let i = lowerBound(T, q); i < T.length && T[i].startsWith(q); i++) {
    const t = T[i], s = (t === q ? 3 : 2 * (0.55 + 0.45 * q.length / t.length)) * W[i];
    if (s > (out.get(I[i]) || 0)) out.set(I[i], s);
  }
  return out;
}
function typoWord(seg, q, into) {
  const k = q.length >= 7 ? 2 : 1, letters = /[a-z]/.test(q), q0 = q[0], q1 = q[1];
  for (const [t, a, b] of seg.vocab) {
    if (t.length < 3 || Math.abs(t.length - q.length) > k + 2) continue;
    // cheap filters first: a word with letters never typos into a number, and one of the first two letters must agree
    if (letters && t.charCodeAt(0) < 97) continue;
    if (t[0] !== q0 && t[1] !== q1) continue;
    // compare against the word cut to the query's length too, so a typo in a half-typed word still finds it
    const d = Math.min(within(q, t, k), t.length > q.length ? within(q, t.slice(0, q.length), k) : k + 1);
    if (d > k) continue;
    for (let i = a; i < b; i++) { const s = 1.3 * seg.W[i] * (1 - 0.3 * d); if (s > (into.get(seg.I[i]) || 0)) into.set(seg.I[i], s); }
  }
  return into;
}

// ---------------------------------------------------------------- sources
const segs = { launches: null, sats: null, explore: null, crew: null, app: null };
let appRecs = [], wired = false;
const dirty = new Set(['launches', 'sats', 'explore', 'crew', 'app']);
function wire() {
  if (wired) return; wired = true;
  onLaunches(() => { dirty.add('launches'); dirty.add('explore'); dirty.add('crew'); });
  onCatalog(() => dirty.add('sats'));
  onModel(() => dirty.add('explore'));
  onStations(() => dirty.add('crew'));
  loadFleet();
}

const launchTitle = l => (plainMission(l) ? shortRocket(l.rocket || l.name.split('|')[0]) : l.mission);
function launchRecs() {
  const now = Date.now(), w = readWatch(), seen = new Set();
  return [...allLaunches(), ...recentLaunches()].filter(l => !seen.has(l.id) && seen.add(l.id)).map(l => {
    const t = Date.parse(l.net), done = DONE.has(l.status), days = (t - now) / 86400e3;
    const soon = !done && days > -0.2 ? Math.max(0, 1 - days / 45) : 0;
    const when = isFinite(t) ? new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' }) : '';
    return {
      id: 'launch:' + l.id, group: 'launches', kind: 'launch', icon: /starship/i.test(l.rocket || '') ? 'ic-starship' : l.crewed ? 'ic-station' : 'ic-rocket',
      title: launchTitle(l), sub: [shortRocket(l.rocket), shortSite(l), done ? l.status : when].filter(Boolean).join(' · '),
      w: 2 + soon * 2.5 + (w[l.id] ? 2 : 0) - (done ? 0.6 : 0), to: { tab: 'launches', launch: l.id },
      keys: [[launchTitle(l), 1], [l.name, 0.9], [shortRocket(l.rocket), 0.75], [[l.provider, l.providerAbbr].join(' '), 0.6], [[l.pad, l.site].join(' '), 0.5],
        [(l.families || []).join(' ') + ' ' + (l.program || []).join(' ') + ' ' + (l.customers || []).join(' '), 0.45], [(l.boosters || []).map(b => b.serial).join(' '), 0.7], [(l.spacecraft || []).map(s => s.name).join(' '), 0.6]],
    };
  });
}
function satRecs() {
  const c = catalog(); if (!c) return [];
  const named = { 25544: ['ISS', 'International Space Station', 'iss', 9], 48274: ['Tiangong', 'Chinese Space Station', 'css', 8], 20580: ['Hubble', 'Hubble Space Telescope', 'hst', 7] };
  const out = new Array(c.n);
  for (let k = 0; k < c.n; k++) {
    const nm = c.name[k], g = c.groups[c.group[k]], nd = named[c.norad[k]];
    const pretty = nd ? nd[0] : nm.replace(/\s+/g, ' ');
    out[k] = { id: 'sat:' + c.norad[k], group: 'orbit', kind: 'sat', icon: g === 'stations' ? 'ic-station' : 'ic-globe', title: pretty,
      sub: (GROUP_LABEL[g] || 'Satellite') + ' · NORAD ' + c.norad[k], w: nd ? nd[3] : g === 'starlink' ? 0.2 : g === 'other' ? 0.5 : 0.8,
      to: nd ? { tab: 'orbit', osel: nd[2] } : { tab: 'orbit', cat: k },
      keys: [[pretty, 1], [nd ? nd[1] + ' ' + nm : '', 0.9], [String(c.norad[k]), 1], [c.cospar[k], 0.6], [g + ' ' + (GROUP_LABEL[g] || ''), 0.25]] };
  }
  return out;
}
const KIND_ICON = { vehicle: 'ic-rocket', station: 'ic-station', mission: 'ic-mission', company: 'ic-company', pad: 'ic-pad', booster: 'ic-booster' };
const KIND_WORD = { vehicle: 'Vehicle', station: 'Station', mission: 'Mission', company: 'Company', pad: 'Pad', booster: 'Booster' };
function exploreRecs() {
  const out = model().list.map(o => {
    const sub = o.kind === 'booster' ? [o.config ? shortRocket(o.config) : '', o.flights ? o.flights + (o.flights === 1 ? ' flight' : ' flights') : ''].filter(Boolean).join(' · ')
      : o.kind === 'pad' ? o.short || o.site || ''
        : o.kind === 'company' ? [o.country, o.type].filter(Boolean).join(' · ')
          : [o.role || o.where || o.group, o.co ? companyName(o.co) : o.coName || ''].filter(Boolean).join(' · ');
    return { id: 'x:' + o.path, group: 'explore', kind: o.kind, brand: o.kind === 'company' ? o.id : null, bname: o.name, icon: o.id === 'starship' ? 'ic-starship' : (o.kind === 'mission' && { Artemis: 'ic-moon', Constellations: 'ic-globe', Observatories: 'ic-telescope', 'Earth & Sun': 'ic-sun' }[o.group]) || KIND_ICON[o.kind] || 'ic-globe', title: o.short && o.kind === 'station' ? o.name : o.name,
      sub: KIND_WORD[o.kind] + (sub ? ' · ' + sub : ''), w: (o.gen ? 2.2 : 3.4) + (o.kind === 'booster' ? -0.6 : 0) + (o.status === 'crewed' ? 1 : 0), to: { tab: 'explore', path: o.path },
      keys: [[o.name, 1], [(o.aka || []).join(' ') + ' ' + (o.short || ''), 0.95], [[o.role, o.group, o.where, o.site, o.co ? companyName(o.co) : '', o.coName, o.config].filter(Boolean).join(' '), 0.4], [KIND_WORD[o.kind] || '', 0.3]] };
  });
  for (const s of SHELVES) out.push({ id: 'x:shelf:' + s.id, group: 'explore', kind: 'page', icon: s.icon, title: s.title, sub: 'Explore · ' + s.sub, w: 3, to: { tab: 'explore', path: s.id }, keys: [[s.title, 1], [s.sub, 0.4], ['explore', 0.5]] });
  return out;
}
function crewRecs() {
  const out = [], seen = new Set();
  for (const sid of ['iss', 'css']) { const S = station(sid); if (!S) continue; for (const p of S.people || []) { if (!p.name || seen.has(p.name)) continue; seen.add(p.name); out.push({ id: 'crew:' + p.name, group: 'explore', kind: 'crew', icon: 'ic-person', title: p.name, sub: 'Aboard ' + (sid === 'iss' ? 'the ISS' : 'Tiangong') + (p.agency ? ' · ' + p.agency : '') + (p.expedition ? ' · ' + p.expedition : ''), w: 2.6, to: { tab: 'explore', path: 'station/' + (sid === 'iss' ? 'iss' : 'tiangong') }, keys: [[p.name, 1], [[p.agency, p.role, p.expedition].join(' '), 0.4]] }); } }
  for (const l of allLaunches()) for (const c of l.crew || []) { if (!c.name || seen.has(c.name)) continue; seen.add(c.name); out.push({ id: 'crew:' + c.name, group: 'launches', kind: 'crew', icon: 'ic-person', title: c.name, sub: 'Crew · ' + launchTitle(l) + (c.role ? ' · ' + c.role : ''), w: 2.4, to: { tab: 'launches', launch: l.id }, keys: [[c.name, 1], [[c.agency, c.role].join(' '), 0.4]] }); }
  return out;
}

/** the shell hands over its pages and settings (they need its state); rebuilt when it calls again */
export function setAppRecords(list) { appRecs = list; dirty.add('app'); }

function ensure(scope) {
  wire();
  const need = scope === 'all' ? Object.keys(segs) : { launches: ['launches', 'crew', 'app'], orbit: ['sats', 'app'], explore: ['explore', 'crew'], settings: ['app'] }[scope] || Object.keys(segs);
  for (const k of need) if (dirty.has(k) || !segs[k]) {
    dirty.delete(k);
    segs[k] = buildSegment(k === 'launches' ? launchRecs() : k === 'sats' ? satRecs() : k === 'explore' ? exploreRecs() : k === 'crew' ? crewRecs() : appRecs.map((r, i) => ({ ...r, id: r.id || 'app:' + i })));
  }
  return need;
}
/** build what a search will need ahead of time (when the palette opens), so the first keystroke is instant */
export function warm(scope = 'all') { ensure(scope); }

// ---------------------------------------------------------------- recents
const RK = 'apogee.recentSearch';
export function recents() { try { return JSON.parse(localStorage.getItem(RK) || '[]'); } catch (e) { return []; } }
export function remember(rec) {
  try { const r = recents().filter(x => x.id !== rec.id); r.unshift({ id: rec.id, title: rec.title, sub: rec.sub, icon: rec.icon, to: rec.to || null, group: rec.group, kind: rec.kind }); localStorage.setItem(RK, JSON.stringify(r.slice(0, 8))); } catch (e) { /* fine */ }
}
export function forgetRecents() { try { localStorage.removeItem(RK); } catch (e) { /* fine */ } }

// ---------------------------------------------------------------- search
export const GROUPS = [['all', 'All'], ['launches', 'Launches'], ['orbit', 'In orbit'], ['explore', 'Explore'], ['settings', 'Settings']];
const GROUP_TITLE = { launches: 'Launches', orbit: 'In orbit', explore: 'Explore', settings: 'Pages & settings' };

/**
 * @param {string} q what was typed
 * @param {string} scope 'all' | 'launches' | 'orbit' | 'explore' | 'settings'
 * @returns {{ groups: {key: string, title: string, items: any[], total: number}[], counts: Record<string, number>, total: number, words: string[], ms: number }}
 */
export function search(q, scope = 'all', perGroup = 4) {
  const t0 = performance.now(), words = split(q);
  if (!words.length) return { groups: [], counts: {}, total: 0, words, ms: 0 };
  const need = ensure('all'), rec = new Map(recents().map((r, i) => [r.id, 3 - i * 0.3]));
  const hits = [];
  for (const k of need) {
    const seg = segs[k]; if (!seg || !seg.recs.length) continue;
    let cand = null;
    for (const w of words) {
      const m = matchWord(seg, w);
      if (m.size < 3 && w.length >= 4) typoWord(seg, w, m);
      if (!cand) cand = m; else { const nx = new Map(); for (const [i, s] of cand) { const s2 = m.get(i); if (s2) nx.set(i, s + s2); } cand = nx; }
      if (!cand.size) break;
    }
    // nothing word by word: try the whole query inside names ("link" finds Starlink), names only
    if ((!cand || !cand.size) && q.trim().length >= 3) { const qq = norm(q.trim()); cand = new Map(); seg.recs.forEach((r, i) => { if (r.nt.includes(qq)) cand.set(i, 1.2); }); }
    for (const [i, s] of cand || []) {
      const r = seg.recs[i]; let sc = s + r.w + (rec.get(r.id) || 0);
      if (r.nt === norm(q.trim())) sc += 4;
      // every word found in the name itself (not just a rocket or pad field) puts it ahead
      else {
        const tw = r.tw || (r.tw = split(r.title));
        if (words.every(w => tw.some(t => t.startsWith(w)))) sc += 2.5;
        // the same, allowing a typo in a longer word ("starshp" → Starship)
        else if (words.every(w => { const k = w.length >= 7 ? 2 : 1; return tw.some(t => t.startsWith(w) || (w.length >= 4 && Math.min(within(w, t, k), within(w, t.slice(0, w.length), k)) <= k)); })) sc += 2;
      }
      hits.push({ r, sc });
    }
  }
  hits.sort((a, b) => b.sc - a.sc || a.r.title.length - b.r.title.length);
  const counts = { all: hits.length }; for (const h of hits) { const g = h.r.group === 'app' ? 'settings' : h.r.group; counts[g] = (counts[g] || 0) + 1; }
  const filtered = scope === 'all' ? hits : hits.filter(h => (h.r.group === 'app' ? 'settings' : h.r.group) === scope);
  const order = [], byG = new Map();
  for (const h of filtered) { const g = h.r.group === 'app' ? 'settings' : h.r.group; if (!byG.has(g)) { byG.set(g, []); order.push(g); } byG.get(g).push(h.r); }
  const cap = scope === 'all' ? perGroup : 60;
  const groups = order.map(g => ({ key: g, title: GROUP_TITLE[g] || g, items: byG.get(g).slice(0, cap), total: byG.get(g).length }));
  return { groups, counts, total: filtered.length, words, ms: performance.now() - t0 };
}

/** split a title into [text, matched] parts for highlighting the words that matched */
export function marks(title, words) {
  if (!words || !words.length) return [[title, false]];
  const out = []; let i = 0; const re = /[\p{L}\p{N}]+/gu; let m;
  while ((m = re.exec(title))) {
    const w = norm(m[0]), q = words.filter(x => w.startsWith(x)).sort((a, b) => b.length - a.length)[0];
    if (!q) continue;
    const end = m.index + Math.min(m[0].length, q.length);
    if (m.index > i) out.push([title.slice(i, m.index), false]);
    out.push([title.slice(m.index, end), true]); i = end;
  }
  if (i < title.length) out.push([title.slice(i), false]);
  return out;
}
