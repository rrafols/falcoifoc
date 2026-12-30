import fs from 'node:fs'; import sharp from 'sharp'; import { load } from './tile.mjs'; import { smooth, avif, inside } from './texture.mjs';
const tiles = JSON.parse(fs.readFileSync(import.meta.dirname + '/tiles.json'));
let seed = 21; const r = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
await Promise.all([['bcn leaf', (t) => t.t[0] === 'b' && !t.k], ['bcn .25', (t) => t.t[0] === 'b' && t.e > 0.125 && t.e <= 0.25], ['tgn .0625', (t) => t.t === 'tarragona' && t.e > 0.0313 && t.e <= 0.0626], ['tgn .125', (t) => t.t === 'tarragona' && t.e > 0.063 && t.e <= 0.126]].map(async ([n, f]) => {
  const all = tiles.filter(f), T = {}; const add = (k, v) => (T[k] = (T[k] ?? 0) + v);
  for (let i = 0; i < 24; i++) { const m = load(all[Math.floor(r() * all.length)].f); if (!m) continue; add('n', 1); add('jpg', m.jpg.length); const s = await smooth(m); add('used%', s.share * 100);
    for (const q of [30, 40, 50]) { add('plain' + q, (await avif(s.before, m.W, m.H, q)).length); const b = await avif(s.raw, m.W, m.H, q), d = await sharp(b).raw().toBuffer(); let e = 0, k = 0; for (let p = 0; p < s.used.length; p++) if (s.used[p]) for (let c = 0; c < 3; c++) (e += (d[p * 3 + c] - s.raw[p * 3 + c]) ** 2), k++; add('smooth' + q, b.length); add('inside' + q, inside(b).length); add('dB' + q, 10 * Math.log10(65025 / (e / k))); } }
  console.log(n, Object.entries(T).map(([k, v]) => `${k} ${k === 'n' ? v : Math.round(v / T.n)}`).join(' '));
}));
