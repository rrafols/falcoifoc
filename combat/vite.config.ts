import { defineConfig, type Plugin } from 'vite';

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

export default defineConfig({
  plugins: [smallShaders()],
  worker: { format: 'es' },
  server: { port: 5177 },
  build: { rolldownOptions: { input: ['index.html', 'hangar.html'] } },
});
