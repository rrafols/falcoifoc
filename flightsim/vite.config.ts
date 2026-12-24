import { defineConfig, parseSync } from 'vite';
import { obfuscate } from '../scripts/obfuscate.mjs';
import { version } from '../scripts/version.mjs';

const obfuscated = obfuscate({ root: import.meta.dirname, parse: parseSync });

export default defineConfig({
  plugins: [obfuscated(), version({ root: import.meta.dirname, name: 'Flight sim' })],
  worker: { format: 'es', plugins: () => [obfuscated()] },
  optimizeDeps: { include: ['laz-perf/lib/worker/laz-perf.js'] },
  server: { port: 5174 },
});
