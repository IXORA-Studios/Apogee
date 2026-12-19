// The word matching Apogee's search is built on, with no app state in it, so the Launches filter matches the way global
// search does ("falcn 9" finds Falcon 9) and both can be tested on their own.

export const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
export const split = s => norm(s).split(/[^a-z0-9]+/).filter(Boolean);

/** Damerau–Levenshtein with a ceiling: stops as soon as the distance must exceed k (returns k + 1 then) */
export function within(a, b, k) {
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
    const t = prev2 || new Array(m + 1); prev2 = prev; prev = cur; cur = t;
  }
  return prev[m];
}

/** slips allowed in a typed word: none under four letters, one up to six, two from seven */
export const slipsFor = w => (w.length >= 7 ? 2 : w.length >= 4 ? 1 : 0);

/** does one typed word match one word of the text: its start, or its start with a slip or two */
export function wordHits(w, t) {
  if (t.startsWith(w)) return true;
  const k = slipsFor(w); if (!k) return false;
  return Math.min(within(w, t, k), within(w, t.slice(0, w.length), k)) <= k;
}

/** every typed word found in the text (as above), or the whole query inside it ("link" finds Starlink) */
export function fuzzyHas(text, q) {
  const words = split(q); if (!words.length) return true;
  const tw = split(text); if (tw.length > 1 && tw.length <= 6) tw.push(tw.join(''));
  for (const t of [...tw]) { const m = t.match(/^([a-z]+)(\d+[a-z]?)$/); if (m) tw.push(m[2]); }
  if (words.every(w => tw.some(t => wordHits(w, t)))) return true;
  const qq = norm(q.trim()); return qq.length >= 3 && norm(text).includes(qq);
}
