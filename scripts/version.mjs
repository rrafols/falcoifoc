// Vite plugin that gives each build a version: major.minor.yymmddhhmmssSSS, the last part being the local time of
// the build down to the millisecond. Major and minor are the first two numbers of "version" in the app's package.json.
// It is written where the HTML says %VERSION%, and printed. The dev server shows "0.2.dev".
// It is only in the HTML, so the names of the scripts (and what browsers have cached) change only with the code.
import fs from 'node:fs';
import path from 'node:path';

const two = (n) => String(n).padStart(2, '0');
export const stamp = (d) =>
  [d.getFullYear() % 100, d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()].map(two).join('') + String(d.getMilliseconds()).padStart(3, '0');

export function version({ root, name }) {
  let text = '', written = false;
  return {
    name: 'version',
    configResolved(config) {
      const [, major, minor] = /^(\d+)\.(\d+)\./.exec(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version);
      text = `${major}.${minor}.${config.command === 'build' ? stamp(new Date()) : 'dev'}`;
      if (config.command === 'build') console.log(`${name}: building version ${text}`);
    },
    transformIndexHtml: { order: 'pre', handler: (html) => html.replaceAll('%VERSION%', text) },
    writeBundle() { written = true; },
    closeBundle: { order: 'post', handler() { if (written) console.log(`\n✓ ${name}: version ${text} is ready`); } },
  };
}
