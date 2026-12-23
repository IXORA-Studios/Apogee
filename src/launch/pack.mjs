// Packs Launch Library 2 (v2.3.0) launches into Apogee's small launch record.
// Shared by the hourly data job (scripts/fetch-data.mjs) and the page (live checks near T-0),
// so a launch looks the same whichever path it arrived by.

/** ISO 8601 duration (P1DT2H3M4S, -PT38M, P0D) to seconds */
export function dur(s) {
  if (!s || typeof s !== 'string') return null;
  const m = s.match(/^(-)?P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/);
  if (!m || !(m[2] || m[3] || m[4] || m[5])) return null;   // "P" or "PT" alone says nothing
  const v = (+(m[2] || 0)) * 86400 + (+(m[3] || 0)) * 3600 + (+(m[4] || 0)) * 60 + (+(m[5] || 0));
  return m[1] ? -v : v;
}

const num = x => (x == null || x === '' || isNaN(Number(x)) ? null : Number(x));
const clip = (s, n) => (s && s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s || null);

// Families of providers, the way people think of them. Chips in the app filter by these.
export const FAMILIES = [
  ['spacex', 'SpaceX'], ['starship', 'Starship'], ['china', 'China'], ['rocketlab', 'Rocket Lab'], ['blue', 'Blue Origin'],
  ['ula', 'ULA'], ['nasa', 'NASA'], ['europe', 'Europe'], ['india', 'India'], ['russia', 'Russia'], ['japan', 'Japan'],
  ['relativity', 'Relativity'], ['firefly', 'Firefly'], ['crewed', 'Crewed'], ['other', 'Others'],
];
const EU = new Set(['FR', 'DE', 'IT', 'ES', 'GB', 'SE', 'NO', 'PT', 'NL', 'BE', 'AT', 'FI', 'DK', 'PL', 'GF']);

/** Which families a packed launch belongs to (a launch can be in several: a NASA crew flight on a Falcon 9 is SpaceX, NASA and Crewed). */
export function familiesOf(l) {
  const f = new Set(), p = (l.provider || '') + ' ' + (l.providerAbbr || ''), c = l.country || l.providerCountry || '';
  if (/spacex/i.test(p)) f.add('spacex');
  if (/starship/i.test(l.rocket || '') || /starship/i.test(l.name || '')) f.add('starship');
  if (c === 'CN' || /china|casc|landspace|galactic energy|ispace|cas space|space pioneer|orienspace|deep blue/i.test(p)) f.add('china');
  if (/rocket lab/i.test(p)) f.add('rocketlab');
  if (/blue origin/i.test(p)) f.add('blue');
  if (/united launch alliance|\bula\b/i.test(p)) f.add('ula');
  if (/\bnasa\b|national aeronautics/i.test(p) || (l.customers || []).some(a => /\bnasa\b|national aeronautics/i.test(a)) || (l.program || []).some(x => /artemis|commercial crew|commercial resupply|clps/i.test(x))) f.add('nasa');
  if (/arianespace|european space agency|\besa\b|isar|rocket factory|avio|pld space|skyrora|orbex/i.test(p) || (EU.has(c) && !/spacex/i.test(p))) f.add('europe');
  if (c === 'IN' || /indian space|isro|skyroot|agnikul/i.test(p)) f.add('india');
  if (c === 'RU' || c === 'KZ' && /roscosmos|russian|progress|khrunichev|vks/i.test(p) || /roscosmos|russian federal|russian aerospace|progress rocket/i.test(p)) f.add('russia');
  if (c === 'JP' || /japan aerospace|jaxa|mitsubishi|interstellar tech|space one/i.test(p)) f.add('japan');
  if (/relativity/i.test(p)) f.add('relativity');
  if (/firefly/i.test(p)) f.add('firefly');
  if (l.crewed) f.add('crewed');
  if (![...f].some(x => x !== 'crewed' && x !== 'nasa' && x !== 'starship')) f.add('other');
  return [...f];
}

/** One LL2 launch (list, normal or detailed mode) to Apogee's record. Fields that a mode lacks stay null. */
export function packLaunch(l) {
  const lsp = l.launch_service_provider || {}, rk = l.rocket || {}, cfg = rk.configuration || {}, ms = l.mission || {}, pad = l.pad || {}, loc = pad.location || {};
  const sc = (rk.spacecraft_stage && !Array.isArray(rk.spacecraft_stage) ? [rk.spacecraft_stage] : rk.spacecraft_stage) || [];
  const crew = sc.flatMap(s => (s.launch_crew || []).map(c => ({ name: c.astronaut?.name ?? null, role: c.role?.role ?? null, agency: c.astronaut?.agency?.abbrev ?? null }))).filter(c => c.name);
  const mtype = ms.type || null;
  const crewed = crew.length > 0 || /human exploration|crew/i.test(mtype || '') || /\bcrew\b|soyuz ms|shenzhou|axiom|ax-\d|polaris|gaganyaan/i.test(ms.name || l.name || '');
  const rawStatus = l.status?.abbrev ?? null;
  const deployed = rawStatus === 'Deployed';
  const out = {
    id: l.id, slug: l.slug ?? null, name: l.name,
    desig: typeof l.launch_designator === 'string' ? l.launch_designator.trim() || null : null,
    net: l.net, prec: l.net_precision?.abbrev ?? null, precName: l.net_precision?.name ?? null,
    winStart: l.window_start ?? null, winEnd: l.window_end ?? null,
    status: deployed ? 'In Flight' : rawStatus, statusName: deployed ? 'Launch in Flight' : (l.status?.name ?? null),
    updated: l.last_updated ?? null, probability: num(l.probability), weather: clip(l.weather_concerns, 200), failreason: clip(l.failreason, 240), hashtag: l.hashtag ?? null,
    provider: lsp.name ?? null, providerAbbr: lsp.abbrev ?? null, providerType: lsp.type?.name ?? (typeof lsp.type === 'string' ? lsp.type : null),
    providerCountry: (lsp.country && (Array.isArray(lsp.country) ? lsp.country[0]?.alpha_2_code : lsp.country.alpha_2_code)) || null,
    rocket: cfg.name ?? cfg.full_name ?? null, rocketFull: cfg.full_name ?? null, reusable: cfg.reusable ?? null,
    rocketStats: cfg.total_launch_count != null ? { launches: cfg.total_launch_count, ok: cfg.successful_launches, failed: cfg.failed_launches, streak: cfg.consecutive_successful_launches, landings: cfg.successful_landings, maiden: cfg.maiden_flight ?? null, leo: num(cfg.leo_capacity), height: num(cfg.length) } : null,
    mission: ms.name ?? null, missionDesc: clip(ms.description, 700), missionType: mtype, orbit: ms.orbit?.abbrev ?? null, orbitName: ms.orbit?.name ?? null,
    customers: (ms.agencies || []).map(a => a.name).filter(Boolean),
    program: (l.program || []).map(p => p.name).filter(Boolean),
    pad: pad.name ?? null, padId: pad.id ?? null, site: loc.name ?? null, siteId: loc.id ?? null, country: pad.country?.alpha_2_code ?? loc.country?.alpha_2_code ?? null,
    tz: loc.timezone_name ?? null, lat: num(pad.latitude), lon: num(pad.longitude),
    live: !!l.webcast_live, crewed,
    image: l.image?.thumbnail_url ?? (typeof l.image === 'string' ? l.image : null),
    vids: (l.vid_urls || []).slice().sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0)).slice(0, 4).map(v => ({ url: v.url, title: clip(v.title, 90), who: v.publisher ?? v.source ?? null, type: v.type?.name ?? null, start: v.start_time ?? null, live: !!v.live })),
    links: (l.info_urls || []).slice(0, 4).map(v => ({ url: v.url, title: clip(v.title, 90), who: v.source ?? null })),
    timeline: (l.timeline || []).map(e => [dur(e.relative_time), e.type?.abbrev ?? '', clip(e.type?.description ?? '', 140)]).filter(e => e[0] != null).sort((a, b) => a[0] - b[0]),
    boosters: (rk.launcher_stage || []).map(s => ({
      serial: s.launcher?.serial_number ?? null, type: s.type ?? null, flight: s.launcher_flight_number ?? null, reused: s.reused ?? null,
      flights: s.launcher?.flights ?? null, landings: s.launcher?.successful_landings ?? null, turnaround: dur(s.turn_around_time), prev: s.previous_flight_date ?? null,
      landing: s.landing ? { attempt: !!s.landing.attempt, success: s.landing.success ?? null, where: s.landing.landing_location?.name ?? s.landing.location?.name ?? null, whereAbbr: s.landing.landing_location?.abbrev ?? s.landing.location?.abbrev ?? null, kind: s.landing.type?.name ?? null, kindAbbr: s.landing.type?.abbrev ?? null, km: num(s.landing.downrange_distance), lat: num((s.landing.landing_location || s.landing.location)?.latitude), lon: num((s.landing.landing_location || s.landing.location)?.longitude) } : null,
    })),
    spacecraft: sc.map(s => ({ name: s.spacecraft?.name ?? null, kind: s.spacecraft?.spacecraft_config?.name ?? null, dest: s.destination ?? null, flights: s.spacecraft?.flights_count ?? null })).filter(s => s.name || s.kind),
    crew,
    counts: l.orbital_launch_attempt_count != null ? { orbital: l.orbital_launch_attempt_count, orbitalYear: l.orbital_launch_attempt_count_year, agencyYear: l.agency_launch_attempt_count_year, padYear: l.pad_launch_attempt_count_year, pad: l.pad_launch_attempt_count, site: l.location_launch_attempt_count } : null,
    padTurnaround: dur(l.pad_turnaround),
    updates: (l.updates || []).slice(0, 4).map(u => ({ t: u.created_on, text: clip(u.comment, 260), by: u.created_by ?? null, url: u.info_url ?? null })),
  };
  out.families = familiesOf(out);
  return out;
}

/**
 * Launch history format (versioned):
 *   { v: 1, updated: "<ISO>", [id]: { first: net, seen: [[observedISO, net, prec, status], ...], lastSeen: "<ISO>", seq: number } }
 * Legacy unversioned files (without v/updated) are also accepted and upgraded on write.
 */
export const HISTORY_VERSION = 1;
const META_KEYS = new Set(['v', 'updated']);
const ISO_DT_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
function isRealDateTime(s) {
  if (typeof s !== 'string') return false;
  const m = s.match(ISO_DT_RE);
  if (!m) return false;
  const y = +m[1], mo = +m[2], d = +m[3], H = +m[4], M = +m[5], S = +(m[6] || 0);
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || H > 23 || M > 59 || S > 59) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return false;
  return Number.isFinite(Date.parse(s));
}
const isValidISO = s => isRealDateTime(s);
const maxISO = (a, b) => {
  const am = isValidISO(a) ? Date.parse(a) : -Infinity;
  const bm = isValidISO(b) ? Date.parse(b) : -Infinity;
  if (!isFinite(am) && !isFinite(bm)) return '';
  return bm > am ? b : a;
};
const minISO = (a, b) => {
  const am = isValidISO(a) ? Date.parse(a) : Infinity;
  const bm = isValidISO(b) ? Date.parse(b) : Infinity;
  if (!isFinite(am) && !isFinite(bm)) return '';
  return bm < am ? b : a;
};

/** True when a history object declares a version newer than this code understands. */
export function isFutureHistoryVersion(h) {
  return !!(h && typeof h === 'object' && !Array.isArray(h) && typeof h.v === 'number' && Number.isFinite(h.v) && h.v > HISTORY_VERSION);
}

function assertKnownHistoryVersion(h) {
  if (isFutureHistoryVersion(h)) {
    throw new Error(`Refusing to rewrite launch-history: unsupported future version v=${h.v} (known: ${HISTORY_VERSION})`);
  }
}

/** True when one `seen` row has 4 entries, a real observation date/time, a real NET date/time, and string/null prec & status. */
export function isValidHistoryRow(r) {
  return Array.isArray(r) && r.length === 4
    && isRealDateTime(r[0])
    && isRealDateTime(r[1])
    && (r[2] === null || typeof r[2] === 'string')
    && (r[3] === null || typeof r[3] === 'string');
}

const isValidSeq = n => typeof n === 'number' && Number.isInteger(n) && n >= 0;

export function isValidHistory(h) {
  if (!h || typeof h !== 'object' || Array.isArray(h)) return false;
  if ('v' in h && (typeof h.v !== 'number' || !Number.isInteger(h.v) || h.v < 1 || h.v > HISTORY_VERSION)) return false;
  if ('updated' in h && h.updated !== '' && !isValidISO(h.updated)) return false;
  let entries = 0, validEntries = 0;
  for (const [k, e] of Object.entries(h)) {
    if (META_KEYS.has(k)) continue;
    entries++;
    if (e && typeof e === 'object' && !Array.isArray(e) && Array.isArray(e.seen)) validEntries++;
  }
  if (entries > 0 && validEntries === 0 && !('v' in h)) return false;
  return true;
}

export function historyEntry(h, id) {
  if (!h || typeof h !== 'object' || !id || META_KEYS.has(id)) return null;
  const e = h[id];
  return e && typeof e === 'object' && !Array.isArray(e) && Array.isArray(e.seen) ? e : null;
}

export function historyCount(h) {
  if (!isValidHistory(h)) return 0;
  let n = 0;
  for (const [k, e] of Object.entries(h)) {
    if (META_KEYS.has(k)) continue;
    if (e && typeof e === 'object' && !Array.isArray(e) && Array.isArray(e.seen)) n++;
  }
  return n;
}

export function historyUpdated(h) {
  if (!isValidHistory(h)) return '';
  let max = isValidISO(h.updated) ? h.updated : '';
  for (const [k, e] of Object.entries(h)) {
    if (META_KEYS.has(k)) continue;
    if (!e || typeof e !== 'object' || Array.isArray(e) || !Array.isArray(e.seen)) continue;
    if (isValidISO(e.lastSeen)) max = maxISO(max, e.lastSeen);
    for (let i = e.seen.length - 1; i >= 0; i--) {
      if (isValidHistoryRow(e.seen[i])) { max = maxISO(max, e.seen[i][0]); break; }
    }
  }
  return max;
}

export function historyUpdatedMs(h) {
  const s = historyUpdated(h);
  return s ? Date.parse(s) : 0;
}

/** True when `candidate` may safely replace `current` (never replaces valid non-empty history with older or empty history). */
export function isHistoryNewer(candidate, current) {
  if (!isValidHistory(candidate)) return false;
  if (!isValidHistory(current) || historyCount(current) === 0) return historyCount(candidate) > 0 || !isValidHistory(current);
  if (historyCount(candidate) === 0) return false;
  const cMs = historyUpdatedMs(candidate), curMs = historyUpdatedMs(current);
  if (curMs > 0 && cMs < curMs) return false;
  if (cMs === curMs && historyCount(candidate) < historyCount(current)) return false;
  return true;
}

/** Count calendar-significant moves (time, precision or status changes) in a `seen` list. */
export function countSeqChanges(seen) {
  if (!Array.isArray(seen)) return 0;
  let n = 0, prev = null;
  for (const r of seen) {
    if (!Array.isArray(r) || r.length < 4) continue;
    if (prev && (r[1] !== prev[1] || r[2] !== prev[2] || r[3] !== prev[3])) n++;
    prev = r;
  }
  return n;
}

/** Monotonic calendar SEQUENCE for one launch history entry. */
export function seqOf(e) {
  if (!e || typeof e !== 'object') return 0;
  const stored = isValidSeq(e.seq) ? e.seq : 0;
  return Math.max(stored, countSeqChanges(e.seen));
}

function cleanEntry(id, e, warn = true) {
  if (!e || typeof e !== 'object' || Array.isArray(e) || !Array.isArray(e.seen)) {
    if (warn) console.warn(`launch-history: dropped malformed entry ${id}`);
    return null;
  }
  const seen = [];
  let badRows = 0;
  for (const r of e.seen) {
    if (isValidHistoryRow(r)) seen.push([...r]);
    else badRows++;
  }
  if (badRows && warn) console.warn(`launch-history: dropped ${badRows} malformed row(s) in ${id}`);
  let storedSeq = 0;
  if ('seq' in e && e.seq !== undefined) {
    if (isValidSeq(e.seq)) storedSeq = e.seq;
    else if (warn) console.warn(`launch-history: ignored invalid seq (${String(e.seq)}) in ${id}`);
  }
  const seq = Math.max(storedSeq, countSeqChanges(seen));
  const first = isRealDateTime(e.first) ? e.first : (seen[0] ? seen[0][1] : undefined);
  const out = { first, seen, seq };
  if (isRealDateTime(e.lastSeen)) out.lastSeen = e.lastSeen;
  return out;
}

/** Clean a history object by dropping malformed entries/rows with a warning and normalizing seq. Refuses future versions. */
export function sanitizeHistory(h, { warn = true } = {}) {
  assertKnownHistoryVersion(h);
  if (!isValidHistory(h)) return { v: HISTORY_VERSION, updated: '' };
  const out = { v: HISTORY_VERSION, updated: isValidISO(h.updated) ? h.updated : '' };
  for (const [k, e] of Object.entries(h)) {
    if (META_KEYS.has(k)) continue;
    const cleaned = cleanEntry(k, e, warn);
    if (cleaned) out[k] = cleaned;
  }
  out.updated = maxISO(out.updated, historyUpdated(out));
  return out;
}

/** Merge two history objects without losing entries, transitions or SEQUENCE progress. */
export function mergeHistory(base, incoming) {
  assertKnownHistoryVersion(base);
  assertKnownHistoryVersion(incoming);
  const a = sanitizeHistory(base);
  const b = sanitizeHistory(incoming);
  const out = { v: HISTORY_VERSION, updated: maxISO(historyUpdated(a), historyUpdated(b)) };
  const ids = new Set([...Object.keys(a), ...Object.keys(b)].filter(k => !META_KEYS.has(k)));
  for (const id of ids) {
    const ea = historyEntry(a, id), eb = historyEntry(b, id);
    if (!ea) { out[id] = cleanEntry(id, eb, false); continue; }
    if (!eb) { out[id] = cleanEntry(id, ea, false); continue; }
    const seen = [...ea.seen.map(r => [...r])];
    for (const r of eb.seen) {
      if (!seen.some(x => x[0] === r[0] && x[1] === r[1] && x[2] === r[2] && x[3] === r[3])) seen.push([...r]);
    }
    seen.sort((x, y) => Date.parse(x[0]) - Date.parse(y[0]));
    // Remove adjacent identical (net, prec, status) duplicates introduced across overlapping copies
    const dedup = [];
    for (const r of seen) {
      const prev = dedup[dedup.length - 1];
      if (!prev || prev[1] !== r[1] || prev[2] !== r[2] || prev[3] !== r[3]) dedup.push(r);
    }
    const trimmed = dedup.length > 40 ? [dedup[0], ...dedup.slice(-39)] : dedup;
    const seq = Math.max(seqOf(ea), seqOf(eb), countSeqChanges(trimmed));
    const entry = { first: minISO(ea.first, eb.first) || ea.first || eb.first, seen: trimmed, seq };
    const ls = maxISO(ea.lastSeen, eb.lastSeen);
    if (ls) entry.lastSeen = ls;
    out[id] = entry;
  }
  return out;
}

/**
 * The record of how a launch's time moved: { v: 1, updated, [id]: { first: net, seen: [[observedISO, net, prec, status], ...], lastSeen, seq } }.
 * A new entry is added only when the T-0, its precision or the status changes. Launches unseen for 60 days are dropped.
 */
export function updateHistory(hist, launches, nowISO) {
  assertKnownHistoryVersion(hist);
  const src = sanitizeHistory(hist);
  const now = Date.parse(nowISO);
  const h = { v: HISTORY_VERSION, updated: maxISO(historyUpdated(src), nowISO) };
  for (const [k, e] of Object.entries(src)) {
    if (!META_KEYS.has(k)) h[k] = cleanEntry(k, e, false);
  }
  for (const l of launches) {
    if (!l || !l.id || !isRealDateTime(l.net)) continue;
    const e = h[l.id] || { first: l.net, seen: [], seq: 0 };
    const last = e.seen[e.seen.length - 1];
    let seq = seqOf(e);
    const prec = l.prec ?? null, status = l.status ?? null;
    if (!last || last[1] !== l.net || last[2] !== prec || last[3] !== status) {
      if (last) seq += 1;
      e.seen.push([nowISO, l.net, prec, status]);
    }
    if (e.seen.length > 40) e.seen = [e.seen[0], ...e.seen.slice(-39)];
    e.seq = Math.max(seq, countSeqChanges(e.seen));
    e.lastSeen = nowISO;
    h[l.id] = e;
  }
  for (const id of Object.keys(h)) {
    if (META_KEYS.has(id)) continue;
    if (now - Date.parse(h[id].lastSeen || h[id].first || nowISO) > 60 * 86400e3) delete h[id];
  }
  return h;
}

/** How many times a launch's T-0 has moved (precision tightening on the same time is not a move). */
export function slips(e) {
  if (!e || !Array.isArray(e.seen)) return 0;
  let n = 0, prev = null;
  for (const r of e.seen) {
    if (!Array.isArray(r) || r.length < 4) continue;
    if (prev && r[1] !== prev[1]) n++;
    prev = r;
  }
  return n;
}

// Shared scrub/recycle detection used by both the app (src/sky/launches.ts) and calendar feeds (src/launch/ics.mjs).
const HOUR_MS = 3600e3;
const NOT_SCRUB_CUR = new Set(['Success', 'Failure', 'Partial Failure', 'In Flight', 'Deployed']);
const REAL_ATTEMPT_STATUS = new Set(['Go', 'Hold', 'TBC']);
const SCRUB_WORDS = /\b(?:scrub(?:bed|bing|s)?|st(?:ood|and(?:ing)?)[\s-]*down|recycl(?:ed|ing|es?)?|abort(?:ed|ing|s)?(?!-system\b|\s+system\b|\s+test\b))\b/i;
const RECYCLE_WORDS = /\b(?:scrub(?:bed|bing|s)?|st(?:ood|and(?:ing)?)[\s-]*down|recycl(?:ed|ing|es?)?)\b/i;
const SCRUB_EXPIRY_MS = 18 * HOUR_MS;
const CLUSTER_GAP_MS = 3 * HOUR_MS;

function isRealAttempt(prec, status) {
  if (!status || !REAL_ATTEMPT_STATUS.has(status)) return false;
  if (prec === 'SEC' || prec === 'MIN') return true;
  if (prec === 'HR') return status === 'Go' || status === 'Hold';
  return false;
}

/**
 * Detect whether a launch has scrubbed (>= 6 h move) or recycled (2 h to < 6 h move) during its countdown.
 * Single source of truth for both the app and iCalendar feeds.
 */
export function detectScrub(l, entry, now = Date.now()) {
  if (!l || (l.status && NOT_SCRUB_CUR.has(l.status))) return null;
  const cur = Date.parse(l.net);
  if (!isFinite(cur) || now >= cur) return null;

  const rawSeen = (entry && Array.isArray(entry.seen)) ? entry.seen : [];
  const entries = rawSeen
    .map(r => ({ at: Date.parse(r?.[0]), t: Date.parse(r?.[1]), prec: r?.[2] ?? null, status: r?.[3] ?? null }))
    .filter(r => isFinite(r.at) && isFinite(r.t) && r.at <= now)
    .sort((a, b) => a.at - b.at);
  if (entries.length < 2) return null;

  // A Hold after the launch already had another status (e.g. Go) at the current T-0 is a new hold, not the old scrub.
  if (l.status === 'Hold' && entries.some(e => e.t === cur && e.status !== 'Hold')) return null;

  // Collapse transitions seen within 3 h of each other into one move (original attempt -> settled time)
  const clusters = [];
  for (let i = 1; i < entries.length; i++) {
    const curE = entries[i], prevE = entries[i - 1];
    if (curE.t === prevE.t) continue;
    const last = clusters[clusters.length - 1];
    if (last && curE.at - last.lastAt <= CLUSTER_GAP_MS) {
      last.lastAt = curE.at;
      last.settled = curE;
    } else {
      clusters.push({ prev: prevE, firstAt: curE.at, lastAt: curE.at, settled: curE });
    }
  }

  // Non-future updates on the launch
  const validUpdates = (l.updates || [])
    .map(x => ({ t: Date.parse(x?.t), text: String(x?.text || '') }))
    .filter(x => isFinite(x.t) && x.t <= now)
    .sort((a, b) => b.t - a.t);
  const latestUpdate = validUpdates[0] || null;

  for (let i = clusters.length - 1; i >= 0; i--) {
    const c = clusters[i];
    if (!isRealAttempt(c.prev.prec, c.prev.status)) continue;
    const pt = c.prev.t, delta = c.settled.t - pt;
    if (delta < 2 * HOUR_MS) continue;
    if (cur - pt < 2 * HOUR_MS) continue;
    const atObs = c.firstAt;
    const kind = cur - pt >= 6 * HOUR_MS ? 'scrub' : 'recycle';
    const latestInRange = !!(latestUpdate && Math.abs(latestUpdate.t - atObs) <= SCRUB_EXPIRY_MS);
    const windowBefore = kind === 'recycle'
      ? (latestInRange && RECYCLE_WORDS.test(latestUpdate.text) ? 6 * HOUR_MS : HOUR_MS)
      : (latestInRange && SCRUB_WORDS.test(latestUpdate.text) ? 6 * HOUR_MS : 3 * HOUR_MS);
    if (atObs < pt - windowBefore || atObs > pt + 6 * HOUR_MS) continue;
    if (now < atObs || now - atObs >= SCRUB_EXPIRY_MS) continue;

    // Pick the non-future scrub/stand-down/recycle/abort update nearest the transition, expiring with the label (18 h)
    const scrubUpdates = validUpdates.filter(x =>
      Math.abs(x.t - atObs) <= SCRUB_EXPIRY_MS && SCRUB_WORDS.test(x.text));
    scrubUpdates.sort((a, b) => Math.abs(a.t - atObs) - Math.abs(b.t - atObs));
    const u = scrubUpdates[0] || null;
    const w = u ? u.text.replace(/\s+/g, ' ').trim().split(/(?<=\.)\s/)[0].replace(/\.$/, '') : null;   /* its first sentence: the next try is said beside it */
    const why = w && w.length > 90 ? w.slice(0, w.lastIndexOf(' ', 88)) + '…' : w;
    return { was: pt, at: atObs, why, kind };
  }
  return null;
}
