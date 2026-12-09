import { defineConfig } from 'vite';

// Relative base so the build works at any path (GitHub Pages serves it under /Apogee/).
export default defineConfig({ base: './', build: { target: 'es2022', chunkSizeWarningLimit: 900 } });
