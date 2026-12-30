import fs from 'node:fs'; import { load, frame, turn, addToBook, prepare } from './tile.mjs'; import { newModels, code, unpack } from './mesh.js';
const tiles = JSON.parse(fs.readFileSync(import.meta.dirname + '/tiles.json'));
let seed = 5; const r = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648), pick = (a, n) => Array.from({ length: n }, () => a[Math.floor(r() * a.length)]);
for (const [town, min, max] of [['barcelona-2', 0, 0.125], ['barcelona-2', 0.125, 0.25], ['tarragona', 0.0313, 0.0626]]) {
  const all = tiles.filter((t) => t.t === town), centre = all[0].s.slice(0, 3), R = frame(centre), book0 = [];
  const get = (t) => { const m = load(t.f); if (!m) return null; m.yUp = false; return [m, turn(m, R, centre)]; };
  for (const t of pick(all.filter((t) => t.e <= 1), 250)) { const x = get(t); if (x) addToBook(book0, ...x); }
  const book = book0.sort((a, b) => b.n - a.n).slice(0, 96).map((b) => Float64Array.from(Float32Array.from(b.u)));
  const set = all.filter((t) => t.e > min && t.e <= max);
  for (const [step, error] of [[0.02, 0], [0.04, 0], [0.04, 0.06]]) {
    seed = 77; let models = newModels(); const train = pick(set, 60), test = pick(set, 30), T = {}; const add = (k, v) => (T[k] = (T[k] ?? 0) + v);
    for (const t of train) { const x = get(t); if (x) code(models, book, step, prepare(...x, book, step, error)); }
    models.settle(12); let ms = 0, bad = 0;
    for (const t of test) {
      const x = get(t); if (!x) continue; const mesh = prepare(...x, book, step, error), e = code(models.copy(), book, step, mesh); add('n', 1);
      const t0 = performance.now(), d = code(models.copy(), book, step, null, e.bytes), u = unpack(d, step); ms += performance.now() - t0;
      if (d.F.join() !== e.F.join() || d.P.join() !== e.P.join() || d.C.join() !== e.C.join()) bad++;
      add('file', x[0].bytes); add('mesh', x[0].bytes - x[0].jpg.length); add('packed', e.bytes.length); add('tri', x[0].idx.length / 3); add('kept', mesh.F.length / 3); add('own', mesh.stats.own); add('charts', mesh.charts.length); add('pieces', mesh.stats.charts); add('verts', mesh.P.length / 3);
    }
    console.log(town, max, 'step', step, 'err', error, 'bad', bad, 'ms', (ms / T.n).toFixed(1), Object.entries(T).map(([k, v]) => `${k} ${k === 'n' ? v : Math.round(v / T.n)}`).join(' '), 'bits/tri', ((T.packed * 8) / T.kept).toFixed(2), 'book', book.length);
  }
}
