import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const satDist = fileURLToPath(new URL('./node_modules/satellite.js/dist/', import.meta.url));

// Relative base so the build works at any path (GitHub Pages serves it under /Apogee/).
// satellite.js's index also pulls in its WebAssembly build, which Apogee does not use: take the plain JS parts.
export default defineConfig({
  base: './',
  resolve: { alias: [{ find: /^sat-js\/(.*)$/, replacement: satDist + '$1' }] },
  build: { target: 'es2022', chunkSizeWarningLimit: 900 },
});
