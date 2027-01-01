// What keeps the book safe: a second copy on the device, asking the browser not to clear it, and a file the person can save.
// In a browser that can write to a chosen file (Edge, Chrome), that file can be kept up to date by itself.
import { readBook, copyText, readCopy, bringBack, heal, afterWrite, KEY, type Done } from './store';

const DB = 'apogee-keep', MARK = 'apogee.keep.copy';
// ---------- the second copy: IndexedDB. Everything here may fail quietly, the first copy is the one that counts
let opening: Promise<IDBDatabase> | null = null;
const db = () => (opening ||= new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('blocked')); }).catch(e => { opening = null; throw e; }));
const tx = async <T,>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => { const d = await db(); return new Promise((ok, no) => { const r = f(d.transaction('k', mode).objectStore('k')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
const get = (k: string) => tx<any>('readonly', s => s.get(k)), put = (k: string, v: unknown) => tx('readwrite', s => s.put(v, k)), del = (k: string) => tx('readwrite', s => s.delete(k));

let asked = false;
/** ask the browser once per visit to keep this site's storage. It decides by itself, and may say no */
const hold = () => { if (asked) return; asked = true; try { navigator.storage?.persist?.().catch(() => {}); } catch { /* not here */ } };

// ---------- the file
type Handle = { name: string; queryPermission?: (o: object) => Promise<string>; requestPermission?: (o: object) => Promise<string>; createWritable: () => Promise<{ write: (t: string) => Promise<void>; close: () => Promise<void> }> };
/** can this browser write to a file again and again? */
export const canFollow = () => typeof (globalThis as any).showSaveFilePicker === 'function';
let file: Handle | null = null, behind = false, timer: ReturnType<typeof setTimeout> | undefined;
const fns = new Set<() => void>(), tell = () => fns.forEach(f => f());
export function onCopy(fn: () => void) { fns.add(fn); return () => { fns.delete(fn); }; }

const sum = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
const now_ = () => { const b = readBook(); return sum(JSON.stringify([b.fav, b.nights])); };
const mark = () => { try { localStorage.setItem(MARK, JSON.stringify({ at: Date.now(), s: now_() })); } catch { /* only the date of the copy is lost */ } };
/** the last copy: when, and whether something has changed since */
export function lastCopy(): { at: number; fresh: boolean } | null { try { const x = JSON.parse(localStorage.getItem(MARK) || 'null'); return x && isFinite(x.at) ? { at: x.at, fresh: x.s === now_() } : null; } catch { return null; } }
/** the file that is kept up to date, if there is one. waits: the browser wants to be asked again first */
export const following = () => (file ? { name: file.name, waits: behind } : null);

async function write(h: Handle) { const w = await h.createWritable(); await w.write(copyText()); await w.close(); mark(); }
async function follow() { if (!file) return; try { if ((await file.queryPermission?.({ mode: 'readwrite' })) !== 'granted') { behind = true; return tell(); } await write(file); behind = false; } catch { behind = true; } tell(); }
/** choose a file, and keep it up to date from now on. Needs a tap */
export async function startFollowing(): Promise<'ok' | 'no' | 'failed'> {
  let h: Handle; try { h = await (globalThis as any).showSaveFilePicker({ suggestedName: 'Apogee wing.json', types: [{ description: 'Your wing', accept: { 'application/json': ['.json'] } }] }); } catch { return 'no'; }
  try { await write(h); file = h; behind = false; await put('file', h).catch(() => {}); tell(); return 'ok'; } catch { return 'failed'; }
}
/** let the file catch up, after the browser asked again. Needs a tap */
export async function catchUp(): Promise<boolean> { if (!file) return false; try { if ((await file.requestPermission?.({ mode: 'readwrite' })) !== 'granted') return false; await write(file); behind = false; tell(); return true; } catch { return false; } }
export async function stopFollowing() { file = null; behind = false; await del('file').catch(() => {}); tell(); }

const day = (t = new Date()) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
/** one copy now: the share sheet on a phone (Files, iCloud Drive), a download elsewhere. Needs a tap */
export async function saveCopy(): Promise<'ok' | 'no'> {
  const name = `Apogee wing ${day()}.json`, text = copyText(), f = new File([text], name, { type: 'application/json' });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); mark(); tell(); return 'ok'; } catch (e) { if (e instanceof DOMException && e.name === 'AbortError') return 'no'; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000); mark(); tell(); return 'ok';
}
/** reads a saved file and joins it with what is here. null: the file is something else */
export async function openCopy(f: Blob): Promise<{ ok: Done; things: number; nights: number } | null> { if (f.size > 8e6) return null; const b = readCopy(await f.text().catch(() => '')); return b ? bringBack(b) : null; }

/** would this browser throw the book away after a week without a visit? (Safari, when Apogee isn't on the home screen) */
export const safariForgets = () => { const u = navigator.userAgent; return /Safari\//.test(u) && !/Chrome|Chromium|Edg|Android|CriOS|FxiOS|EdgiOS/.test(u) && !matchMedia('(display-mode: standalone)').matches && !(navigator as any).standalone; };

/** at the start: put the second copy back if the first is lost, then keep both the same */
export async function guardBook() {
  afterWrite(() => { hold(); void put('book', localStorage.getItem(KEY)).catch(() => {}); if (file) { clearTimeout(timer); timer = setTimeout(follow, 1200); } });
  try { const second = await get('book'); heal(second); const first = localStorage.getItem(KEY); if (first && first !== second && Object.keys(readBook().fav).length + Object.keys(readBook().nights).length) await put('book', first); } catch { /* no second copy here */ }
  if (canFollow()) try { file = (await get('file')) || null; if (file) { const l = lastCopy(); behind = (await file.queryPermission?.({ mode: 'readwrite' })) !== 'granted'; if (!behind && !(l && l.fresh)) await follow(); tell(); } } catch { file = null; }
}
