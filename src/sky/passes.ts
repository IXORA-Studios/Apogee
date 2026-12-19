// Passes over home: when a craft crosses your sky, how high it climbs, and whether you can see it.
// Visible means the craft is in sunlight while your sky is dark (the Sun at least 6° below the horizon).
import { propagate, gstime } from 'sat-js/propagation.js';
import { eciToEcf, ecfToLookAngles } from 'sat-js/transforms.js';
import { sunPos } from 'sat-js/sun.js';
import { jday } from 'sat-js/ext.js';
import { catalog, RE } from './catalog';

export interface Home { lat: number; lon: number; at: number }
export interface Pass {
  rise: number; max: number; set: number;       // ms; rise and set where it clears 10°
  riseAz: number; maxAz: number; maxEl: number; setAz: number;
  visible: boolean; sunAz: number;
  pts: { az: number; el: number; t: number }[];  // 61 samples, rise to set
}

const KEY = 'apogee.home', D2R = Math.PI / 180, MIN_EL = 10;
const listeners = new Set<() => void>();
let home: Home | null = (() => { try { const h = JSON.parse(localStorage.getItem(KEY) || 'null'); return h && isFinite(h.lat) ? h : null; } catch { return null; } })();

export const getHome = () => home;
export function onHome(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); }
export function setHome(h: Home | null) {
  home = h; cache.clear();
  try { h ? localStorage.setItem(KEY, JSON.stringify(h)) : localStorage.removeItem(KEY); } catch { /* private mode */ }
  listeners.forEach(f => f());
}

/** Why asking for home failed, in words people can act on. */
export type HomeResult = 'ok' | 'denied' | 'unavailable' | 'timeout' | 'unsupported';
export const HOME_WHY: Record<Exclude<HomeResult, 'ok'>, string> = {
  denied: 'Location is off for this site. Allow it in the browser\u2019s site settings, then try again.',
  unavailable: 'Your device couldn\u2019t find where you are just now. Try again outdoors or with Wi\u2011Fi on.',
  timeout: 'Finding you took too long. Try again in a moment.',
  unsupported: 'This browser can\u2019t share a location, so passes over home aren\u2019t available here.',
};

/** Ask the browser where home is. Kept to about 1 km (two decimals), and only on this device. Resolves with why, if not. */
export function askHome(): Promise<HomeResult> {
  return new Promise(res => {
    if (!('geolocation' in navigator)) return res('unsupported');
    navigator.geolocation.getCurrentPosition(
      p => { setHome({ lat: +p.coords.latitude.toFixed(2), lon: +p.coords.longitude.toFixed(2), at: Date.now() }); res('ok'); },
      e => res(e && e.code === 1 ? 'denied' : e && e.code === 3 ? 'timeout' : 'unavailable'), { enableHighAccuracy: false, timeout: 15000, maximumAge: 6 * 3600e3 });
  });
}

function look(k: number, t: number, gd: { latitude: number; longitude: number; height: number }) {
  const cat = catalog()!; const pv = propagate(cat.rec(k), new Date(t));
  const p = pv && pv.position; if (!p || typeof p === 'boolean') return null;
  const g = gstime(new Date(t)), la = ecfToLookAngles(gd as any, eciToEcf(p as any, g) as any);
  return { az: (la.azimuth / D2R + 360) % 360, el: la.elevation / D2R, eci: p as { x: number; y: number; z: number } };
}

function sun(t: number, gd: { latitude: number; longitude: number; height: number }) {
  const s = sunPos(jday(new Date(t))).rsun as unknown as { x: number; y: number; z: number }, AU = 149597870.7, m = Math.hypot(s.x, s.y, s.z);
  const eci = { x: s.x * AU, y: s.y * AU, z: s.z * AU }, la = ecfToLookAngles(gd as any, eciToEcf(eci as any, gstime(new Date(t))) as any);
  return { az: (la.azimuth / D2R + 360) % 360, el: la.elevation / D2R, u: [s.x / m, s.y / m, s.z / m] };
}

// in sunlight unless inside the cylinder of Earth's shadow
const sunlit = (r: { x: number; y: number; z: number }, u: number[]) => {
  const d = r.x * u[0] + r.y * u[1] + r.z * u[2];
  return d > 0 || Math.hypot(r.x - d * u[0], r.y - d * u[1], r.z - d * u[2]) > RE;
};

const cache = new Map<string, { t: number; list: Pass[] }>();

/** Passes of catalogue craft k over home in the next `days`, rising above 10°. */
export function passes(k: number, from = Date.now(), days = 4): Pass[] {
  const cat = catalog(); if (!cat || !home || k < 0) return [];
  const key = k + ':' + Math.floor(from / 600e3), hit = cache.get(key);
  if (hit) return hit.list;
  const gd = { latitude: home.lat * D2R, longitude: home.lon * D2R, height: 0.1 }, out: Pass[] = [], end = from + days * 864e5;
  const elAt = (t: number) => look(k, t, gd)?.el ?? -90;
  // coarse scan at 60 s, then refine each crossing of 10° by bisection
  const edge = (a: number, b: number, up: boolean) => { for (let i = 0; i < 14; i++) { const m = (a + b) / 2; ((elAt(m) >= MIN_EL) === up) ? (b = m) : (a = m); } return (a + b) / 2; };
  let prev = elAt(from), t = from;
  let rise = prev >= MIN_EL ? from : 0;
  while (t < end && out.length < 12) {
    const t2 = t + 60e3, e2 = elAt(t2);
    if (prev < MIN_EL && e2 >= MIN_EL) rise = edge(t, t2, true);
    if (prev >= MIN_EL && e2 < MIN_EL && rise) {
      const set = edge(t, t2, false), pts: Pass['pts'] = [];
      let max = rise, maxEl = -90, maxAz = 0;
      for (let i = 0; i <= 60; i++) { const ti = rise + (set - rise) * i / 60, l = look(k, ti, gd)!; pts.push({ az: l.az, el: l.el, t: ti }); if (l.el > maxEl) { maxEl = l.el; max = ti; maxAz = l.az; } }
      const sM = sun(max, gd), lM = look(k, max, gd)!;
      // visible: dark sky at home, and the craft lit at the top of the pass or anywhere along it
      const lit = sunlit(lM.eci, sM.u) || pts.some((p, i) => i % 10 === 0 && sunlit(look(k, p.t, gd)!.eci, sM.u));
      out.push({ rise, max, set, riseAz: pts[0].az, maxAz, maxEl, setAz: pts[60].az, visible: sM.el < -6 && lit, sunAz: sM.az, pts });
      rise = 0;
    }
    prev = e2; t = t2;
  }
  cache.set(key, { t: Date.now(), list: out });
  if (cache.size > 40) cache.delete(cache.keys().next().value!);
  return out;
}

export const nextVisible = (k: number, from = Date.now()) => passes(k, from).find(p => p.visible && p.set > from) || null;
export const nextAny = (k: number, from = Date.now()) => passes(k, from).find(p => p.set > from) || null;

const C16 = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
export const compass = (az: number) => C16[Math.round(((az % 360) + 360) % 360 / 22.5) % 16];
export const fists = (el: number) => Math.max(1, Math.round(el / 10));
