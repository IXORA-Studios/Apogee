// The hall has no end, so what grows and stands along it is set out as you go: rocks, now and then a tree, a few people. The
// first two stretches are as they were drawn; every later one picks from the same rocks, never the same as the one before.
export const LONG = 171;                             // metres from one stop to the next: nine blades of the roof
/**
 * Would the end of the walls stand in the picture at the first stop? The walls begin 54 m in front of the spot 150 m before it.
 * @param {number} back how far before the stop the eye stands, in metres @param {number} wide how much wider than high the picture is (not for a phone held upright, which never shows it)
 */
export const endShows = (back, wide) => wide / Math.max(1.2, Math.min(wide, 1.6)) > 1.13 - ((back || 150) - 150) * .018;   // left: how wide the view is, as the camera has it (scene.js, view.js)
// a number that is always the same for the same place
const dice = (...a) => { let h = 2166136261; for (const v of a) { h ^= v + 0x9e37; h = Math.imul(h, 16777619); h ^= h >>> 13; } h = Math.imul(h ^ (h >>> 16), 0x5bd1e995); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };

/** @param {{ n: string, x: number, y: number, tree?: any }[]} pieces what the hall's file holds, each where its light was worked out */
export function nature(pieces, seed = 1) {
  // a piece keeps its distance to the blades above it, so the light on it stays right: it only ever moves by whole stretches
  const home = pieces.map(p => Math.floor((p.y + 45) / LONG)), side = p => (p.x < 0 ? 0 : 1), low = p => p.y - LONG * Math.floor((p.y + 45) / LONG) < 22;
  const given = [new Set(), new Set()]; pieces.forEach((p, i) => { if (p.first) given[home[i]]?.add(i); });
  const made = [[...given[0]], [...given[1]]], last = [-1, -1]; let tree = 1;
  const next = j => { const prev = made[j - 1] || [], out = [];
    for (const s of [0, 1]) { const all = pieces.map((p, i) => i).filter(i => side(pieces[i]) === s && !prev.includes(i) && i !== last[s] && (!pieces[i].tree || j - tree > 2)); if (!all.length) continue; if (s === 1 && out.length && dice(seed, j, 7) < .22) continue;
      const a = all[Math.floor(dice(seed, j, s) * all.length)]; out.push(a); last[s] = a; if (pieces[a].tree) tree = j;
      const b = all.filter(i => low(pieces[i]) !== low(pieces[a]) && pieces[i].n !== pieces[a].n && !pieces[i].tree); if (b.length && dice(seed, j, s, 3) < .4) out.push(b[Math.floor(dice(seed, j, s, 4) * b.length)]); }
    return out; };
  return j => { if (j < 0) return []; while (made.length <= j) made.push(next(made.length)); return made[j].map(i => ({ i, dy: (j - home[i]) * LONG })); };
}

/** people on the walkway near stop k: [across, along]. Never on the water, never a queue */
export function people(k, seed = 1) {
  const out = [], n = 3 + Math.floor(dice(seed, k, 11) * 3); let y = -9 - dice(seed, k, 12) * 5;
  for (let i = 0; i < n; i++) { const pair = i && dice(seed, k, i, 13) < .4, x = pair ? out[i - 1][0] + (dice(seed, k, i, 14) < .5 ? -1.3 : 1.3) : -4.2 + dice(seed, k, i, 15) * 8.4; y += pair ? .7 : 12 + dice(seed, k, i, 16) * 34; out.push([Math.max(-4.4, Math.min(4.4, x)), y]); }
  return out;
}
