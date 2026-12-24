import { defineConfig, parseSync } from 'vite';
import { obfuscate } from '../scripts/obfuscate.mjs';

const obfuscated = obfuscate({ root: import.meta.dirname, parse: parseSync });

export default defineConfig({
  plugins: [obfuscated()],
  worker: { format: 'es', plugins: () => [obfuscated()] },
  optimizeDeps: { include: ['laz-perf/lib/worker/laz-perf.js'] },
  server: { port: 5174 },
});
