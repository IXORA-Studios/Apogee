// The next launches, from the packed Launch Library 2 file the deploy job writes (public/data/launches.json),
// turned into the events the Now page draws.
export interface Launch {
  id: string; name: string; net: string; prec: string | null; status: string | null; statusName: string | null;
  provider: string | null; providerAbbr?: string | null; rocket: string | null; mission: string | null; missionType: string | null; orbit: string | null;
  pad: string | null; site: string | null; tz: string | null; lat: number | null; lon: number | null; live: boolean;
}

let list: Launch[] | null = null;
let at = '';
const listeners = new Set<() => void>();
export const launchesAt = () => at;
export function onLaunches(fn: () => void) { listeners.add(fn); if (list) fn(); return () => listeners.delete(fn); }

export async function loadLaunches(url = 'data/launches.json') {
  try {
    const r = await fetch(url, { cache: 'no-cache' });
    if (!r.ok) throw new Error(String(r.status));
    const d = await r.json();
    list = d.launches || []; at = d.at || '';
    listeners.forEach(f => f());
  } catch (e) { console.warn('Apogee: no launch data', e); }
  setInterval(() => loadLaunches2(url), 10 * 60e3);
  setInterval(nearT0, 60e3); nearT0();
}
async function loadLaunches2(url: string) {
  try { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) return; const d = await r.json(); if ((d.at || '') > at) { list = d.launches || []; at = d.at; listeners.forEach(f => f()); } } catch { /* offline */ }
}

// In the last two hours before a launch, ask Launch Library directly every 5 minutes, so holds,
// slips and liftoff show within minutes. Shared across tabs, and well inside its 15 calls an hour.
let direct = true;
async function nearT0() {
  if (!direct || !list || !list.length || document.hidden) return;
  const now = Date.now(), soon = list.find(l => { const t = Date.parse(l.net); return t > now - 3600e3 && t < now + 2 * 3600e3; });
  if (!soon) return;
  try { const last = Number(localStorage.getItem('apogee.ll2') || 0); if (now - last < 5 * 60e3) return; localStorage.setItem('apogee.ll2', String(now)); } catch { /* fine */ }
  try {
    const r = await fetch('https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=8&mode=normal');
    if (!r.ok) return;
    const d = await r.json();
    const fresh = (d.results || []).map((l: any) => ({
      id: l.id, name: l.name, net: l.net, prec: l.net_precision?.abbrev ?? null, status: l.status?.abbrev ?? null, statusName: l.status?.name ?? null,
      provider: l.launch_service_provider?.name ?? null, providerAbbr: l.launch_service_provider?.abbrev ?? null, rocket: l.rocket?.configuration?.name ?? null,
      mission: l.mission?.name ?? null, missionType: l.mission?.type ?? null, orbit: l.mission?.orbit?.abbrev ?? null,
      pad: l.pad?.name ?? null, site: l.pad?.location?.name ?? null, tz: l.pad?.location?.timezone_name ?? null,
      lat: Number(l.pad?.latitude) || null, lon: Number(l.pad?.longitude) || null, live: !!l.webcast_live,
    })) as Launch[];
    const ids = new Set(fresh.map(l => l.id));
    list = [...fresh, ...list.filter(l => !ids.has(l.id))].sort((a, b) => Date.parse(a.net) - Date.parse(b.net));
    listeners.forEach(f => f());
  } catch { direct = false; /* blocked (CORS or offline): the hourly file still covers it */ }
}

// hours from UTC, and the short zone name, at a moment in a named time zone
function zone(tz: string | null, ms: number): [number, string] {
  if (!tz) return [0, 'UTC'];
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short', hour: 'numeric', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', minute: 'numeric' }).formatToParts(new Date(ms));
    const get = (t: string) => Number(parts.find(p => p.type === t)?.value);
    const local = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
    const off = Math.round((local - Math.floor(ms / 60000) * 60000) / 900000) / 4;
    return [off, parts.find(p => p.type === 'timeZoneName')?.value || 'UTC'];
  } catch { return [0, 'UTC']; }
}

const shortSite = (l: Launch) => {
  const loc = (l.site || '').split(',')[0].replace(/Space Force Station|Space Center|Satellite Launch Center|Cosmodrome/g, '').trim();
  const pad = (l.pad || '').replace(/^Space Launch Complex /, 'SLC-').replace(/^Launch Complex /, 'LC-').replace(/^Orbital Launch Pad/, 'Pad');
  return [loc, pad].filter(Boolean).join(' ');
};

/** Up to `n` coming launches as Now-page events; `off` is seconds after `start` (ms). */
export function liveEvents(start: number, now = Date.now(), n = 4) {
  if (!list) return null;
  const out = [];
  for (const l of list) {
    const t = Date.parse(l.net);
    if (!isFinite(t) || t < now - 2 * 3600e3) continue;
    const [tz, tzn] = zone(l.tz, t), rem = (t - now) / 1000;
    const crewed = /human|crew/i.test(l.missionType || '') || /crew|soyuz|shenzhou|axiom/i.test(l.mission || '');
    const st = l.status || '';
    const base = st === 'Hold' ? 'hold' : st === 'In Flight' || l.live && rem < 0 ? 'live'
      : st === 'Go' && rem < 3600 ? 'go' : st === 'Go' && (l.prec === 'SEC' || l.prec === 'MIN') ? 'conf' : 'net';
    // no announced payload (common for Chinese launches): name it by its rocket, and credit the operator
    const unknown = !l.mission || /unknown|undisclosed|tbd|classified payload/i.test(l.mission);
    out.push({
      id: 'll:' + l.id, name: unknown ? (l.rocket || l.name.split('|')[0].trim()) : l.mission,
      vehicle: unknown ? (l.providerAbbr || l.provider || 'Launch') : (l.rocket || l.provider || 'Rocket'), site: shortSite(l),
      pad: (l.site || '').split(',')[0].toUpperCase(), lat: l.lat ?? 0, lon: l.lon ?? 0, tz, tzn,
      glyph: crewed ? 'ic-station' : 'ic-rocket', off: (t - start) / 1000, base, provider: l.provider, statusName: l.statusName,
    });
    if (out.length >= n) break;
  }
  return out;
}

export function nextOf(re: RegExp, start: number) {
  return (liveEvents(start, Date.now(), 30) || []).find(e => re.test(e.vehicle));
}
