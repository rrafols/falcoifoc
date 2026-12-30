import { defineConfig, parseSync } from 'vite';
import { smallShaders } from '../../scripts/small-shaders.mjs';
import { localData } from '../../scripts/local-data.mjs';
import { version } from '../../scripts/version.mjs';

export default defineConfig(({ mode }) => ({
  plugins: [smallShaders(parseSync), ['local', 'offline', 'packed', 'packed-only'].includes(mode) && localData({ offline: ['offline', 'packed-only'].includes(mode), packedOnly: mode === 'packed-only' }), version({ root: import.meta.dirname, name: 'Air combat' })],
  worker: { format: 'es', plugins: () => [smallShaders(parseSync)] },
  server: { port: 5177, fs: { allow: ['.', '../../shared'] } },
  build: { rolldownOptions: { input: ['index.html', 'hangar.html', 'cars.html', 'trains.html'] } },
}));
