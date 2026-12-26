/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import { fileURLToPath } from 'node:url';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';

const satDist = fileURLToPath(new URL('./node_modules/satellite.js/dist/', import.meta.url));

// After each build, write dist/sw.js with this build's id and the files the app needs to open offline.
function serviceWorker(): Plugin {
  return {
    name: 'apogee-sw',
    apply: 'build',
    closeBundle() {
      const dist = fileURLToPath(new URL('./dist/', import.meta.url)), files: string[] = [];
      const walk = (d: string) => readdirSync(d).forEach(f => { const p = join(d, f); statSync(p).isDirectory() ? walk(p) : files.push(relative(dist, p).split('\\').join('/')); });
      walk(dist);
      // downloaded only when first needed (then kept by the worker), so installing stays light: launch audio, the
      // close view's 8K relief and the Starbase model (the near view), Explore's halls, the silhouettes, and the Earth imagery (the globe's Earth material and
      // night lights). What Now needs to open offline (code, styles, fonts, icons, the limb's relief, interface sounds) is precached.
      const LAZY = [/^sound\/launch\//, /^models\//, /^tex\/elevation-[48]k\.jpg$/, /^tex\/earth-(day|night)\.jpg$/, /^halls\//, /^silhouettes\//, /^start\//];
      const shell = files.filter(f => !f.startsWith('data/') && !f.startsWith('cal/') && !LAZY.some(r => r.test(f)) && f !== 'sw.js').sort();
      const h = createHash('sha256'); shell.forEach(f => h.update(f).update(readFileSync(join(dist, f))));
      const build = h.digest('hex').slice(0, 12);
      // every file's own content hash, so a new worker keeps what it already has and downloads only what changed
      const vers: Record<string, string> = {};
      files.filter(f => !f.startsWith('data/') && !f.startsWith('cal/') && !['sw.js', 'index.html', 'version.json'].includes(f))
        .forEach(f => { vers[f] = createHash('sha256').update(readFileSync(join(dist, f))).digest('hex').slice(0, 10); });
      const src = readFileSync(fileURLToPath(new URL('./src/sw-template.js', import.meta.url)), 'utf8')
        .replace('__BUILD__', build).replace('__SHELL__', JSON.stringify(['./', ...shell.filter(f => f !== 'index.html')])).replace('__VERS__', JSON.stringify(vers));
      writeFileSync(join(dist, 'sw.js'), src);
      // the manifest's address changes with every build, so no cache anywhere can hand an old one to the installer
      // the stylesheets aren't hashed by Vite, so name each by its content too: a page from a new deploy then never pairs
      // its new script with an old stylesheet still held by the browser or by the worker that's about to be replaced
      const ix = join(dist, 'index.html'); writeFileSync(ix, readFileSync(ix, 'utf8').replace('href="manifest.webmanifest"', `href="manifest.webmanifest?v=${build}"`)
        .replace(/href="([a-z-]+\.css)"/g, (m, f) => (vers[f] ? `href="${f}?v=${vers[f]}"` : m)));
      writeFileSync(join(dist, 'version.json'), JSON.stringify({ build, at: new Date().toISOString() }));
    },
  };
}

// Relative base so the build works at any path (GitHub Pages serves it under /Apogee/).
// satellite.js's index also pulls in its WebAssembly build, which Apogee does not use: take the plain JS parts.
export default defineConfig({
  base: './',
  resolve: { alias: [{ find: /^sat-js\/(.*)$/, replacement: satDist + '$1' }] },
  build: { target: 'es2022' },   // Vite's own chunk-size warning stays on: the main chunk is about 420 kB, under its 500 kB line
  test: { include: ['test/**/*.test.{js,mjs,ts}'] },
  plugins: [serviceWorker()],
});
