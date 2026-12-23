import { defineConfig } from 'vite';

export default defineConfig({
  worker: { format: 'es' },
  server: { port: 5177 },
  build: { rolldownOptions: { input: ['index.html', 'hangar.html'] } },
});
