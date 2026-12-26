import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
// Issues #116 and #117: the near view kept a number in `this.up`, and `up()` was the function that ends a drag. From then on no drag ended.
const files = d => readdirSync(d).flatMap(f => { const p = d + '/' + f; return statSync(p).isDirectory() ? files(p) : /\.(js|ts)$/.test(f) ? [p] : []; });
describe('names', () => {
  it('no class keeps a value under the name of one of its functions', () => {
    const bad = []; for (const f of files('src')) { const s = readFileSync(f, 'utf8'); if (!/^(export )?class /m.test(s)) continue; for (const body of s.split(/^(?=(?:export )?class )/m).slice(1)) for (const m of new Set([...body.matchAll(/^  (?:async )?([a-zA-Z_]\w*)\([^)]*\) \{/gm)].map(x => x[1]))) if (!['if', 'for', 'while', 'switch', 'constructor'].includes(m) && new RegExp('this\\.' + m + '\\s*=(?!=)(?!\\s*(?:async\\b|function\\b|null\\b|\\(|\\w+ =>|this\\.\\w+\\.bind))').test(body)) bad.push(f + ': ' + m); }
    expect(bad).toEqual([]);
  });
});
