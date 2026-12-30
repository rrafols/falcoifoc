import { defineConfig, parseSync } from 'vite';
import { smallShaders } from '../scripts/small-shaders.mjs';
import { version } from '../scripts/version.mjs';

export default defineConfig({
  plugins: [smallShaders(parseSync), version({ root: import.meta.dirname, name: 'Flight sim' })],
  worker: { format: 'es', plugins: () => [smallShaders(parseSync)] },
  optimizeDeps: { include: ['laz-perf/lib/worker/laz-perf.js'] },
  server: { port: 5174, fs: { allow: ['.', '../shared'] } },
});
