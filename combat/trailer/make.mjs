// Makes the trailer from nothing: frames, sound, films, subtitles and stills, in trailer/out.
//   npm run trailer                  everything, in 4K (about 20 minutes on an M5 Pro; 16 GB of temporary frames)
//   npm run trailer -- --draft       small and quick, to look at changes
//   npm run trailer -- --frames dir  uses the frames of that folder: only sound and films
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep } from './chrome.mjs';

const here = fileURLToPath(new URL('.', import.meta.url)), out = join(here, 'out'), draft = process.argv.includes('--draft');
const given = process.argv.includes('--frames') ? process.argv[process.argv.indexOf('--frames') + 1] : null;
const work = mkdtempSync(join(tmpdir(), 'trailer-')), frames = given ?? join(work, 'frames'), sound = join(out, 'falco-i-foc-so.wav');
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit', cwd: join(here, '..') });
const timeline = JSON.parse(readFileSync(join(here, 'timeline.json')));
mkdirSync(out, { recursive: true });

if (!given) {
  const port = 5193, server = spawn('npx', ['vite', '--port', String(port), '--strictPort'], { cwd: join(here, '..'), stdio: 'ignore', detached: true });
  try {
    await sleep(4000);
    run('node', 'trailer/render.mjs', '--url', `http://localhost:${port}`, '--out', frames, '--width', draft ? '1280' : '3840', '--moments', draft ? '3' : '8', '--jobs', '4');
  } finally {
    process.kill(-server.pid);
  }
}
run('python3', 'trailer/score.py', sound);
const encode = join(work, 'encode');
run('swiftc', '-O', '-suppress-warnings', 'trailer/encode.swift', '-o', encode);
const films = draft ? [['esborrany', 1280, 720, 12]] : [['4k', 3840, 2160, 70], ['1080p', 1920, 1080, 22]];
for (const [name, w, h, rate] of films) {
  run(encode, frames, sound, join(out, `falco-i-foc-${name}-ca.mp4`), String(w), String(h), String(rate));
  run(encode, frames, sound, join(out, `falco-i-foc-${name}-en.mp4`), String(w), String(h), String(rate), 'en');
}
// The system's writer may leave its working copies.
for (const f of readdirSync(out)) if (f.includes('.mp4.sb-')) rmSync(join(out, f));
const stamp = (s) => new Date(Math.round(s * 1000)).toISOString().slice(11, 23).replace('.', ',');
for (const lang of ['ca', 'en']) writeFileSync(join(out, `falco-i-foc-${lang}.srt`), timeline.words.map((w, i) => `${i + 1}\n${stamp(w.from)} --> ${stamp(w.to)}\n${w[lang]}\n`).join('\n'));
/** Stills: name and second. */
const STILLS = { '1-pedraforca': 13.4, '2-gorja': 17.4, '3-mar': 21.2, '4-nuria': 15.3, '5-barcelona': 23.6, '6-persecucio': 38.3, '7-bombarders': 44.9, '8-combat': 47.2, '9-titol': 57.5 };
for (const [name, at] of Object.entries(STILLS)) copyFileSync(join(frames, `f${String(Math.round(at * timeline.fps)).padStart(5, '0')}.jpg`), join(out, `imatge-${name}.jpg`));
console.log(`Ready in ${out}`);
