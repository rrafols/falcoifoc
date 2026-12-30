import { defineConfig, parseSync } from 'vite';
import { smallShaders } from '../../scripts/small-shaders.mjs';
import { version } from '../../scripts/version.mjs';

export default defineConfig({
  plugins: [smallShaders(parseSync), version({ root: import.meta.dirname, name: 'Air combat' })],
  worker: { format: 'es', plugins: () => [smallShaders(parseSync)] },
  server: { port: 5177, fs: { allow: ['.', '../../shared'] } },
  build: { rolldownOptions: { input: ['index.html', 'hangar.html', 'cars.html', 'trains.html'] } },
});
