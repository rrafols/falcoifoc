import fs from 'node:fs'; import sharp from 'sharp'; import { newModels, code, enlarge } from './heights.js';
const R = new URL('../local-data/tiles.mapterhorn.com/', import.meta.url).pathname; let seed = 9; const r = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const file = (z, x, y) => `${R}${z}/${x}/${y}.webp`, ok = (f) => fs.existsSync(f) && fs.statSync(f).size > 0;
const read = async (f) => { const p = await sharp(f).removeAlpha().raw().toBuffer(), h = new Float64Array(p.length / 3); for (let i = 0; i < h.length; i++) h[i] = Math.max(0, p[i * 3] * 256 + p[i * 3 + 1] + p[i * 3 + 2] / 256 - 32768); return h; };
for (const [z, steps] of [[11, [1, 2]], [13, [0.5, 1]], [14, [0.25, 0.5]], [15, [0.25, 0.5]], [16, [0.25, 0.5]]]) {
  const all = []; for (const x of fs.readdirSync(R + z)) if (/^\d+$/.test(x)) for (const y of fs.readdirSync(R + z + '/' + x)) all.push([+x, parseInt(y)]);
  const get = async () => { for (;;) { const [x, y] = all[Math.floor(r() * all.length)], f = file(z, x, y), p = file(z - 1, x >> 1, y >> 1); if (ok(f) && ok(p)) return { h: await read(f), up: enlarge(await read(p), x & 1, y & 1), size: fs.statSync(f).size }; } };
  const train = await Promise.all(Array.from({ length: 12 }, get)), test = await Promise.all(Array.from({ length: 14 }, get));
  const errs = []; for (const t of test) for (let i = 0; i < t.h.length; i += 7) errs.push(Math.abs(t.h[i] - t.up[i])); errs.sort((a, b) => a - b);
  let line = `z${z} webp ${Math.round(test.reduce((s, t) => s + t.size, 0) / test.length)} from above: p95 ${errs[(errs.length * 0.95) | 0].toFixed(2)} p99.9 ${errs[(errs.length * 0.999) | 0].toFixed(1)} m`;
  for (const st of steps) { const m = newModels(); for (const t of train) code(m, t.up, st, t.h); m.settle(20); let b = 0, bad = 0, ms = 0, worst = 0; for (const t of test) { const e = code(m.copy(), t.up, st, t.h); b += e.bytes.length; const t0 = performance.now(), d = code(m.copy(), t.up, st, null, e.bytes); ms += performance.now() - t0; for (let i = 0; i < d.h.length; i++) { if (d.h[i] !== e.h[i]) { bad++; break; } worst = Math.max(worst, Math.abs(d.h[i] - t.h[i])); } } line += ` | step ${st}: ${Math.round(b / test.length)} B, worst ${worst.toFixed(2)} m, bad ${bad}, ${(ms / test.length).toFixed(0)} ms`; }
  console.log(line);
}
