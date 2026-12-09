// The next launches, from the packed Launch Library 2 file the deploy job writes (public/data/launches.json),
// turned into the events the Now page draws.
export interface Launch {
  id: string; name: string; net: string; prec: string | null; status: string | null; statusName: string | null;
  provider: string | null; rocket: string | null; mission: string | null; missionType: string | null; orbit: string | null;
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
    out.push({
      id: 'll:' + l.id, name: l.mission || l.name, vehicle: l.rocket || l.provider || 'Rocket', site: shortSite(l),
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
