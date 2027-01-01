// What a person keeps: things they like (`fav`) and the launches they followed or saw (`nights`). One book, on this device only.
//
// - Every change reads the newest book first and writes it back in the same moment, so two open tabs don't undo each other.
// - A book that can't be read never breaks a page: what is still good in it is used, and the broken text is put aside.
// - A second copy lies in IndexedDB. If the first is lost or broken, it comes back by itself (`heal`).
// - None of it ever goes into a crash report or feedback (src/report.ts reads only its own keys; test/report.test.ts checks it).

/** a thing you like. look: which of its shapes, where it has several (Starlink) */
export interface Kept { at: number; n: string; look?: string }
/** a launch you followed or saw. there: 1 if you were there; by: 1 if you said so yourself; off: taken back, and not to come again */
export interface Night {
  id: string; net: string; status: string; there: 0 | 1; at: number; by?: 1; off?: 1;
  name: string; mission: string | null; rocket: string | null; provider: string | null; pad: string | null; site: string | null; orbit: string | null; tz: string | null;
  lat: number | null; lon: number | null; az: number | null;
}
export interface Book { v: 1; fav: Record<string, Kept>; nights: Record<string, Night> }
/** how a change went: done, no room left, no storage allowed here, or nothing that can be kept */
export type Done = 'ok' | 'full' | 'blocked' | 'no';

export const KEY = 'apogee.keep';
const PATH = /^(vehicle|station|mission|company)\/[a-z0-9][a-z0-9.-]{0,79}$/;
export const canKeep = (p: unknown): p is string => typeof p === 'string' && PATH.test(p);
export const emptyBook = (): Book => ({ v: 1, fav: {}, nights: {} });

// ---------- reading: whatever is in there, what comes out has the right shape
const obj = (x: unknown): x is Record<string, any> => !!x && typeof x === 'object' && !Array.isArray(x);
const str = (x: unknown, n = 120) => (typeof x === 'string' && x ? x.slice(0, n) : null), num = (x: unknown, a: number, b: number) => (typeof x === 'number' && isFinite(x) && x >= a && x <= b ? x : null);
const ID = /^[\w-]{1,80}$/;
function cleanNight(id: string, x: any): Night | null {
  if (!obj(x) || !ID.test(id) || id === '__proto__' || typeof x.net !== 'string' || !isFinite(Date.parse(x.net)) || typeof x.status !== 'string') return null;
  return { id, net: x.net.slice(0, 40), status: x.status.slice(0, 40), there: x.there ? 1 : 0, at: num(x.at, 0, 9e15) ?? 0, ...(x.by ? { by: 1 as const } : {}), ...(x.off ? { off: 1 as const } : {}),
    name: str(x.name, 200) || '', mission: str(x.mission), rocket: str(x.rocket), provider: str(x.provider), pad: str(x.pad), site: str(x.site), orbit: str(x.orbit, 20), tz: str(x.tz, 60), lat: num(x.lat, -90, 90), lon: num(x.lon, -180, 180), az: num(x.az, 0, 360) };
}
export function clean(x: unknown): Book {
  const b = emptyBook(); if (!obj(x)) return b;
  if (obj(x.fav)) for (const [p, f] of Object.entries(x.fav)) if (canKeep(p) && obj(f)) b.fav[p] = { at: num(f.at, 0, 9e15) ?? 0, n: str(f.n) || p.split('/')[1], ...(canKeep(f.look) ? { look: f.look } : {}) };
  if (obj(x.nights)) for (const [id, n] of Object.entries(x.nights)) { const o = cleanNight(id, n); if (o) b.nights[id] = o; }
  return b;
}
const parse = (raw: string | null): any => { if (raw == null) return undefined; try { const x = JSON.parse(raw); return obj(x) ? x : null; } catch { return null; } };   // undefined: nothing there; null: there, but broken
const raw = (): string | null => { try { return localStorage.getItem(KEY); } catch { return null; } };
let seen: string | null | undefined, book = emptyBook();
/** the book as it is now, also after another tab wrote it. Don't change what you get */
export function readBook(): Book { const r = raw(); if (r !== seen) { seen = r; book = clean(parse(r)); } return book; }

// ---------- writing
const fns = new Set<() => void>(), tell = () => fns.forEach(f => f());
export function onBook(fn: () => void) { fns.add(fn); return () => { fns.delete(fn); }; }
const why = (e: unknown): Done => (e instanceof DOMException && /quota/i.test(e.name) ? 'full' : 'blocked');
let after: (text: string) => void = () => {};
/** what else to do with every new book (the second copy, the file) */
export function afterWrite(fn: (text: string) => void) { after = fn; }
/** read the newest book, change it, write it back. Nothing changes if it can't be written */
export function change(fn: (b: Book) => void): Done {
  let r: string | null; try { r = localStorage.getItem(KEY); } catch (e) { return why(e); }
  const was = parse(r), b = clean(was); fn(b); const text = JSON.stringify(b);
  try { if (was === null && r) try { localStorage.setItem(KEY + '.broken', r.slice(0, 2e5)); } catch { /* no room to put it aside */ } localStorage.setItem(KEY, text); } catch (e) { return why(e); }
  seen = undefined; after(text); tell(); return 'ok';
}
export const isKept = (path: string) => !!readBook().fav[path];
export function keep(path: string, name: string, look?: string): Done { return canKeep(path) ? change(b => { b.fav[path] = { at: Date.now(), n: String(name || '').slice(0, 120) || path.split('/')[1], ...(canKeep(look) && look !== path ? { look } : {}) }; }) : 'no'; }
export function unkeep(path: string): Done { return change(b => { delete b.fav[path]; }); }

/** the nights that hang in the wing, newest first */
export const nights = (b = readBook()): Night[] => Object.values(b.nights).filter(n => !n.off).sort((a, c) => Date.parse(c.net) - Date.parse(a.net));
export function setNight(n: Night): Done { return setNights([n]); }
/** several at once, in one write; `gone` takes one out as if it had never been */
export function setNights(l: (Night | { id: string; gone: true })[]): Done { return l.length ? change(b => { for (const n of l) if ('gone' in n) delete b.nights[n.id]; else b.nights[n.id] = n; }) : 'ok'; }
/** you were there, or you weren't: your word counts from now on */
export function wasThere(id: string, yes: boolean): Done { return change(b => { const n = b.nights[id]; if (n) { n.there = yes ? 1 : 0; n.by = 1; } }); }
/** take a night down. A mark stays, so that the same launch doesn't hang itself up again */
export function dropNight(id: string): Done { return change(b => { const n = b.nights[id]; if (n) n.off = 1; }); }
/** and hang it up again, as it was */
export function hangNight(id: string): Done { return change(b => { const n = b.nights[id]; if (n) delete n.off; }); }

// ---------- the second copy
/** Puts the second copy in place of a first one that is gone or broken. An empty book is neither: that was on purpose */
export function heal(second: string | null | undefined): boolean {
  const first = parse(raw()); if (first) return false;
  const x = parse(second ?? null); if (!x) return false; const b = clean(x); if (!Object.keys(b.fav).length && !Object.keys(b.nights).length) return false;
  return change(n => { Object.assign(n.fav, b.fav); Object.assign(n.nights, b.nights); }) === 'ok';
}

// ---------- the file a person can save
export function copyText(now = Date.now()): string { const b = readBook(); return JSON.stringify({ app: 'Apogee', kind: 'wing', v: 1, saved: new Date(now).toISOString(), fav: b.fav, nights: b.nights }, null, 1); }
/** the book in a saved file, or null if the file is something else */
export function readCopy(text: string): Book | null { const x = parse(text); return x && x.app === 'Apogee' && x.kind === 'wing' && obj(x.fav) && obj(x.nights) ? clean(x) : null; }
/** joins a saved file with what is here: nothing that is here is lost. Says how much was new */
export function bringBack(from: Book): { ok: Done; things: number; nights: number } {
  let things = 0, n = 0;
  const ok = change(b => {
    for (const [p, f] of Object.entries(from.fav)) if (!b.fav[p]) { b.fav[p] = f; things++; }
    for (const [id, x] of Object.entries(from.nights)) { const h = b.nights[id]; if (!h || (h.off && !x.off)) { b.nights[id] = x; if (!x.off) n++; } else if (x.there && !h.by && !h.off) h.there = 1; }
  });
  return ok === 'ok' ? { ok, things, nights: n } : { ok, things: 0, nights: 0 };
}
if (typeof window !== 'undefined') window.addEventListener('storage', e => { if (e.key === KEY || e.key === null) { seen = undefined; tell(); } });
