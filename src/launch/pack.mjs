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
  const out = {
    id: l.id, slug: l.slug ?? null, name: l.name,
    net: l.net, prec: l.net_precision?.abbrev ?? null, precName: l.net_precision?.name ?? null,
    winStart: l.window_start ?? null, winEnd: l.window_end ?? null,
    status: l.status?.abbrev ?? null, statusName: l.status?.name ?? null,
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
 * The record of how a launch's time moved: { [id]: { first: net, seen: [[observedISO, net, prec, status], ...] } }.
 * A new entry is added only when the T-0, its precision or the status changes. Launches unseen for 60 days are dropped.
 */
export function updateHistory(hist, launches, nowISO) {
  const h = { ...(hist || {}) }, now = Date.parse(nowISO);
  for (const l of launches) {
    const e = h[l.id] || { first: l.net, seen: [] }, last = e.seen[e.seen.length - 1];
    if (!last || last[1] !== l.net || last[2] !== l.prec || last[3] !== l.status) e.seen.push([nowISO, l.net, l.prec, l.status]);
    if (e.seen.length > 40) e.seen = [e.seen[0], ...e.seen.slice(-39)];
    e.lastSeen = nowISO; h[l.id] = e;
  }
  for (const id of Object.keys(h)) if (now - Date.parse(h[id].lastSeen || h[id].first || nowISO) > 60 * 86400e3) delete h[id];
  return h;
}

/** How many times a launch's T-0 has moved (precision tightening on the same time is not a move). */
export function slips(e) {
  if (!e || !e.seen) return 0;
  let n = 0; for (let i = 1; i < e.seen.length; i++) if (e.seen[i][1] !== e.seen[i - 1][1]) n++;
  return n;
}
