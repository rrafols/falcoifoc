import { defineConfig, parseSync, type Plugin } from 'vite';
import { obfuscate } from '../../scripts/obfuscate.mjs';
import { version } from '../../scripts/version.mjs';

/** Minifiers leave what is inside strings alone: this takes comments and indentation out of the shaders marked with glsl. */
const smallShaders = (): Plugin => ({
  name: 'small-shaders',
  apply: 'build',
  enforce: 'pre',
  transform(code, id) {
    if (!/\/src\/.*\.ts$/.test(id) || !code.includes('/* glsl */')) return;
    // Up to the closing quote, stepping over ${…} without quotes inside.
    return code.replace(/\/\* glsl \*\/ `(?:\$\{[^`{}]*\}|[^`$]|\$(?!\{))*`/g, (s) =>
      s.replace(/\/\*\*?(?! glsl \*\/)[^]*?\*\//g, '').replace(/\/\/[^\n]*/g, '').replace(/\n\s+/g, '\n'));
  },
});

const obfuscated = obfuscate({ root: import.meta.dirname, parse: parseSync });

export default defineConfig({
  plugins: [smallShaders(), obfuscated(), version({ root: import.meta.dirname, name: 'Air combat' })],
  worker: { format: 'es', plugins: () => [smallShaders(), obfuscated()] },
  server: { port: 5177 },
  build: { rolldownOptions: { input: ['index.html', 'hangar.html', 'cars.html', 'trains.html'] } },
});
