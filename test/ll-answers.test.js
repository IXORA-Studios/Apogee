// Launch Library can answer "all is well" and send nothing. That must never replace good data, and a lost list of calls must not let the job call twice.
import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { fetchStations, archive, runScheduled } from '../scripts/fetch-data.mjs';
const now = Date.parse('2026-12-31T12:00:00Z'), room = async f => { const d = mkdtempSync(join(tmpdir(), 'apogee-')); try { await f(pathToFileURL(d + '/'), n => JSON.parse(readFileSync(join(d, n), 'utf8'))); } finally { rmSync(d, { recursive: true }); } };

describe('an answer without data', () => {
  for (const [what, answer] of [['an empty object', {}], ['an empty list', { count: 0, results: [] }]]) it(`keeps the last stations: ${what}`, () => room(async (outDir, read) => { writeFileSync(new URL('stations.json', outDir), '{"v":1,"stations":[{"id":"iss"}]}'); expect(await fetchStations({ outDir, now, fetchJSON: async () => answer })).toBe(null); expect(read('stations.json').stations.length).toBe(1); }));
  it('does not end the archive', () => room(async (outDir, read) => { for (const [a, done] of [[{}, false], [{ count: 400, results: [] }, false], [{ count: 0, results: [] }, true]]) { await archive([], false, { outDir, now, retryDelayMs: 0, fetchJSON: async u => { if (u.includes('github.io')) throw Object.assign(new Error('HTTP 404'), { status: 404 }); return a; } }).catch(() => {}); const i = read('archive/index.json'); expect(!!i.done).toBe(done); writeFileSync(new URL('archive/index.json', outDir), JSON.stringify({ ...i, pageAt: null })); } }));
});
it('takes the list of calls from the live site when the cache is gone, and stays inside the hour', () => room(async outDir => {
  const calls = Array.from({ length: 14 }, (_, i) => new Date(now - (i + 1) * 60e3).toISOString()); let ll = 0;
  await runScheduled({ outDir, now, includeSats: false, retryDelayMs: 0, fetchJSON: async u => { if (u.endsWith('tried.json')) return { calls }; if (u.includes('github.io')) throw Object.assign(new Error('HTTP 404'), { status: 404 }); ll++; return { count: 0, results: [] }; } }).catch(() => {}); expect(ll).toBe(0);
}));
