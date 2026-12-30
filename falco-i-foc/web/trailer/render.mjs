// Draws the shots of the trailer, frame by frame, into numbered JPEGs: f00000.jpg…
//   node trailer/render.mjs --out folder [--width 3840] [--moments 6] [--jobs 3] [--every 1] [--lang en] [--shots a,b] [--url http://localhost:5183]
// --every 15 draws only one frame in 15, to look at the framing.
import { createServer } from 'node:http';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { open, sleep } from './chrome.mjs';

const arg = (name, usual) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : usual);
const out = arg('out', 'trailer-frames'), width = arg('width', '3840'), moments = arg('moments', '6'), jobs = Number(arg('jobs', 3)), every = Number(arg('every', 1)), url = arg('url', 'http://localhost:5183');
const again = !process.argv.includes('--keep'), base = Number(arg('port', 9600)), profiles = arg('profiles', join(tmpdir(), 'trailer-chrome'));
const timeline = JSON.parse(readFileSync(new URL('./timeline.json', import.meta.url))), only = arg('shots', '');
const queue = timeline.shots.filter((s) => !only || only.split(',').includes(s.id)).sort((a, b) => b.to - b.from - (a.to - a.from));
mkdirSync(out, { recursive: true });
const name = (n) => join(out, `f${String(n).padStart(5, '0')}.jpg`);

const server = createServer((req, res) => {
  const parts = [];
  req.on('data', (d) => parts.push(d));
  req.on('end', () => {
    if (/^\/[ef]\d{5}\.jpg$/.test(req.url)) writeFileSync(join(out, req.url.slice(1)), Buffer.concat(parts));
    res.end();
  });
});
await new Promise((r) => server.listen(base - 1, '127.0.0.1', r));

async function work(n) {
  await sleep(n * 400);
  for (let shot; (shot = queue.shift()); ) {
    const first = Math.round(shot.from * timeline.fps), count = Math.round((shot.to - shot.from) * timeline.fps), t0 = Date.now();
    const todo = Array.from({ length: count }, (_, i) => i).filter((i) => i % every === 0);
    if (!again && todo.every((i) => existsSync(name(first + i)))) continue;
    const c = await open(`${url}/trailer/index.html?shot=${shot.id}&w=${width}&moments=${moments}&lang=${arg('lang', 'en')}${process.argv.includes('--check') ? '&check' : ''}`, { profile: join(profiles, String(n)), port: base + n });
    try {
      for (let i = 0; i < 150 && !(await c.run('return !!window.trailer').catch(() => false)); i++) await sleep(200);
      const note = await c.run('return trailer.ready()'), t1 = Date.now();
      // Smoke and tracers need every frame, also those that aren't kept.
      if (every === 1) await c.run(`for (let f = 0; f < ${count}; f++) await trailer.send(f, ${first} + f, 'http://127.0.0.1:${base - 1}/');`);
      else await c.run(`for (let f = 0; f < ${count}; f++) await (f % ${every} ? trailer.draw(f) : trailer.send(f, ${first} + f, 'http://127.0.0.1:${base - 1}/'));`);
      console.log(`${shot.id}: ${note} · ready ${((t1 - t0) / 1000).toFixed(0)} s, ${((Date.now() - t1) / count).toFixed(0)} ms per frame`);
    } catch (e) {
      console.log(`${shot.id} FAILED: ${e.message.slice(0, 500)}`);
      // Now and then a Chrome loses its page: once more.
      if (!shot.again) queue.push({ ...shot, again: true });
      else process.exitCode = 1;
    } finally {
      await c.close();
    }
  }
}
await Promise.all(Array.from({ length: jobs }, (_, n) => work(n)));
server.close();
process.exit();
