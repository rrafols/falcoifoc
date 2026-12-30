// Encodes a sample of every level of a town and says what the whole would be: node stats.mjs <town> <samples per level>
import fs from 'node:fs'; import { load, frame, turn, addToBook, prepare } from './tile.mjs'; import { newModels, code } from './mesh.js'; import { smooth, avif, inside } from './texture.mjs';
const [, , town, n = '16', Q = '40'] = process.argv, all = JSON.parse(fs.readFileSync(import.meta.dirname + '/tiles.json')).filter((t) => t.t === town);
let seed = 31; const r = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648), pick = (a, n) => a.length <= n ? a : Array.from({ length: n }, () => a[Math.floor(r() * a.length)]);
const centre = all[0].s.slice(0, 3), R = frame(centre), b0 = [], get = (t) => { const m = load(t.f); if (m) m.yUp = true; return m && [m, turn(m, R, centre)]; };
for (const t of pick(all.filter((t) => t.e <= 1), 200)) { const x = get(t); if (x) addToBook(b0, ...x); }
const book = b0.sort((a, b) => b.n - a.n).slice(0, 96).map((b) => Float64Array.from(Float32Array.from(b.u)));
export const rule = (density) => [0.4 / density, 0.5 / density];
const pack = (x, models) => { const f = 8; let m = prepare(...x, book, 0.05, 0); const [step, err] = rule(m.density); m = prepare(...x, book, step, err); return [m, code(models, book, step, m).bytes.length, m.density]; };
const strata = new Map(); for (const t of all) { const k = Math.min(1, 2 ** Math.ceil(Math.log2(t.e || 0.001) - 0.02)); (strata.get(k) ?? strata.set(k, []).get(k)).push(t); }
const models = newModels(); for (const s of strata.values()) for (const t of pick(s, 8)) { const x = get(t); if (x) pack(x, models); } models.settle(16);
for (const [k, s] of [...strata].sort((a, b) => a[0] - b[0])) {
  let c = 0, was = 0, mesh = 0, tex = 0, own = 0; const parts = [];
  await Promise.all(pick(s, +n).map(async (t) => { const x = get(t); c++; was += t.b; if (!x) return; const [m, b] = pack(x, models.copy()); mesh += b; own += m.stats.own; const jpg = inside(await avif((await smooth(x[0])).raw, x[0].W, x[0].H, +Q)).length; tex += jpg; }));
  const real = s.reduce((a, t) => a + t.b, 0), f = real / was; // by weight: sizes vary a lot within a level
  console.log(JSON.stringify({ town, e: k, tiles: s.length, real: Math.round(real / 1e6), mesh: +(mesh * f / 1e6).toFixed(1), tex: +(tex * f / 1e6).toFixed(1), own, avg: Math.round((mesh + tex) / c) }));
}
