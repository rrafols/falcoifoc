// Checks the translations: every text the game shows must be in src/lang/ca.ts and es.ts, with the same
// {values} and tags, and nothing there may be unused. `--list` prints the missing ones as JSON.
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), read = (f) => readFileSync(root + f, 'utf8');
const files = readdirSync(root + 'src', { recursive: true }).filter((f) => f.endsWith('.ts') && !/^lang|^i18n|battles\.ts|hangar\.ts|^cars/.test(f));
const STRING = /'((?:[^'\\\n]|\\.)*)'/g, plain = (s) => s.replace(/\\(.)/g, '$1');
const used = new Set();
for (const f of files) {
  const src = read('src/' + f);
  // Everything in t(…), up to the values: { … } after a comma.
  for (const m of src.matchAll(/(?<![\w.$])t\(/g)) {
    let depth = 1, i = m.index + 2, arg = '', quote = '';
    for (; depth && i < src.length; i++) {
      const c = src[i];
      if (quote) quote = c === quote && src[i - 1] !== '\\' ? '' : quote;
      else if (c === "'") quote = c;
      else if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) depth--;
      else if (c === ',' && depth === 1) break;
      if (depth) arg += c;
    }
    // Not the keys of maps nor what is compared.
    for (const s of arg.replace(/'[^']*':/g, '').replace(/[=!]==\s*'[^']*'/g, '').matchAll(STRING)) used.add(plain(s[1]));
  }
}
const each = (f, re) => { for (const m of read(f).matchAll(re)) if (m[1]) used.add(plain(m[1])); };
each('src/upgrades.ts', /\b(?:name|text): '((?:[^'\\]|\\.)*)'/g);
each('src/progress.ts', /\b(?:name|text): '((?:[^'\\]|\\.)*)'/g);
each('src/factions.ts', /\b(?:orders|history|simplified): '((?:[^'\\]|\\.)*)'/g);
each('src/daily.ts', /\bhistory: '((?:[^'\\]|\\.)*)'/g);
const arcade = read('src/arcade.ts');
for (const re of [/\b(?:history|date|simplified): '((?:[^'\\]|\\.)*)'/g, /\bname: '((?:[^'\\]|\\.)*)'/g, /\brep: '((?:[^'\\]|\\.)*)', nat/g]) for (const m of arcade.matchAll(re)) if (m[1]) used.add(plain(m[1]));
for (const m of arcade.matchAll(/quickAt\('[^']+', '([^']+)'/g)) used.add(m[1]);
for (const m of arcade.matchAll(/'(Barge [^']+)'/g)) used.add(m[1]);
for (const m of /ARCADE_ABOUT[^{]*\{([\s\S]*?)\n\}/.exec(arcade)[1].matchAll(STRING)) used.add(plain(m[1]));
for (const m of /BOSS_ABOUT[^{]*\{([\s\S]*?)\n\}/.exec(arcade)[1].matchAll(STRING)) used.add(plain(m[1]));
for (const m of /const ACTIONS[^=]*= \[([\s\S]*?)\n\]/.exec(read('src/main.ts'))[1].matchAll(/\['\w+', '([^']+)'\]/g)) used.add(m[1]);
for (const m of /const MODES = \[([\s\S]*?)\n\]/.exec(read('src/main.ts'))[1].matchAll(/(?:name|about): '([^']+)'/g)) used.add(m[1]);
for (const m of /const NAMES = \{\n.*\n([\s\S]*?)\n\}/.exec(read('src/assets.ts'))[1].matchAll(STRING)) used.add(m[1]); // not the ships
for (const m of /const text = (\{[^}]*\})/.exec(read('src/radio.ts'))[1].matchAll(/: '([^']+)'/g)) used.add(m[1]);
for (const m of read('src/planes/specs.ts').matchAll(/id: '(?:me323|zeppelin|titan|hydra)', name: '([^']+)'/g)) used.add(m[1]);
const page = read('index.html');
for (const m of page.matchAll(/<(\w+)(?=[^>]*\sdata-t[\s>])[^>]*>([\s\S]*?)<\/\1>/g)) used.add(m[2].trim());
for (const m of page.matchAll(/data-t-label="([^"]+)"/g)) used.add(m[1]);
each('src/ground.ts', /\{ name: '([^']+)', points/g);
used.add('Leave full screen');

let bad = 0;
const missing = {}, marks = (s) => [...s.matchAll(/\{\w+\}|<\/?\w+/g)].map((m) => m[0]).sort().join();
for (const lang of ['ca', 'es']) {
  const { [lang]: texts } = await import(`../src/lang/${lang}.ts`);
  missing[lang] = [...used].filter((k) => !(k in texts));
  const extra = Object.keys(texts).filter((k) => !used.has(k)), broken = Object.keys(texts).filter((k) => marks(k) !== marks(texts[k]));
  bad += missing[lang].length + extra.length + broken.length;
  if (process.argv.includes('--list')) continue;
  for (const [what, list] of [['missing', missing[lang]], ['unused', extra], ['other values or tags', broken]]) for (const k of list) console.log(`${lang}: ${what}: ${k}`);
}
if (process.argv.includes('--list')) console.log(JSON.stringify(missing.ca, null, 1));
else console.log(bad ? `${bad} problems` : `${used.size} texts, all of them in Catalan and Spanish`);
process.exitCode = bad ? 1 : 0;
