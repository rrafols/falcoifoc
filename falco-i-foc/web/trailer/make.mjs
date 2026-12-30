// Makes the trailer from nothing: frames, sound, film and subtitles, in trailer/out.
//   npm run trailer                  in English, 1080p, from frames of 1440 lines
//   npm run trailer -- --lang ca     in Catalan
//   npm run trailer -- --4k          frames in 4K, and a film in 4K as well
//   npm run trailer -- --draft       small and quick, to look at changes
//   npm run trailer -- --frames dir  uses the frames of that folder: only sound and films
//   npm run trailer -- --stills      also single pictures
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep } from './chrome.mjs';

const here = fileURLToPath(new URL('.', import.meta.url)), out = join(here, 'out'), draft = process.argv.includes('--draft'), big = process.argv.includes('--4k');
const lang = process.argv.includes('--lang') ? process.argv[process.argv.indexOf('--lang') + 1] : 'en';
const given = process.argv.includes('--frames') ? process.argv[process.argv.indexOf('--frames') + 1] : null;
const work = mkdtempSync(join(tmpdir(), 'trailer-')), frames = given ?? join(work, 'frames'), sound = join(out, 'falco-i-foc-90s-so.wav');
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit', cwd: join(here, '..') });
const timeline = JSON.parse(readFileSync(join(here, 'timeline.json')));
mkdirSync(out, { recursive: true });

if (!given) {
  const port = 5193, server = spawn('npx', ['vite', '--port', String(port), '--strictPort', '--bypass-lock'], { cwd: join(here, '..'), stdio: 'ignore', detached: true });
  try {
    await sleep(4000);
    run('node', 'trailer/render.mjs', '--url', `http://localhost:${port}`, '--out', frames, '--width', draft ? '1280' : big ? '3840' : '2560', '--moments', draft ? '3' : '8', '--jobs', '4', '--lang', lang);
  } finally {
    process.kill(-server.pid);
  }
}
run('python3', 'trailer/score.py', sound);
const encode = join(work, 'encode');
run('swiftc', '-O', '-suppress-warnings', 'trailer/encode.swift', '-o', encode);
const films = draft ? [['esborrany', 1280, 720, 12]] : [...(big ? [['4k', 3840, 2160, 70]] : []), ['1080p', 1920, 1080, 24]];
for (const [name, w, h, rate] of films) run(encode, frames, sound, join(out, `falco-i-foc-90s-${name}-${lang}.mp4`), String(w), String(h), String(rate));
// The system's writer may leave its working copies.
for (const f of readdirSync(out)) if (f.includes('.mp4.sb-')) rmSync(join(out, f));
const stamp = (s) => new Date(Math.round(s * 1000)).toISOString().slice(11, 23).replace('.', ',');
writeFileSync(join(out, `falco-i-foc-90s-${lang}.srt`), timeline.words.map((w, i) => `${i + 1}\n${stamp(w.from)} --> ${stamp(w.to)}\n${w[lang].replace('|', '\n')}\n`).join('\n'));
/** Stills: name and second. */
const STILLS = { '1-pedraforca': 20.3, '2-gorja': 26.4, '3-mar': 29.5, '4-nuria': 23.3, '5-barcelona': 31.6, '6-persecucio': 65.7, '7-bombarders': 73.4, '8-combat': 75.8, '9-titol': 87.5, '10-tren': 62.3, '11-avinguda': 58.4, '12-vilanova': 38, '13-torpede': 68.35 };
if (process.argv.includes('--stills')) for (const [name, at] of Object.entries(STILLS)) copyFileSync(join(frames, `f${String(Math.round(at * timeline.fps)).padStart(5, '0')}.jpg`), join(out, `imatge-${name}.jpg`));
console.log(`Ready in ${out}`);
