// The two readers must give the same: node check-wasm.mjs, after area.mjs.
import fs from 'node:fs'; import { Models } from './coder.js'; import { code, unpack } from './mesh.js'; import { reader } from './unpack.js';
const j = JSON.parse(fs.readFileSync('demo/area.json')), b = fs.readFileSync('demo/models.bin'), [p, n, w] = j.models, m = Object.create(Models.prototype), a = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
m.p = new Uint16Array(a.slice(0, p * 2)); m.n = new Uint8Array(a.slice(p * 2, p * 2 + n)); m.w = new Int32Array(a.slice(p * 2 + n));
const pack = fs.readFileSync('demo/area.pack'), read = await reader(fs.readFileSync('unpack.wasm'), m, j.book), L = j.tiles.filter((t) => t.mesh).map((t) => [new Uint8Array(pack.subarray(t.at, t.at + t.mesh)), t.step, t.e]);
let bad = 0, js = 0; for (const [d, s] of L.slice(0, 200)) { const t = performance.now(), o = unpack(code(m.copy(), j.book, s, null, d), s); js += performance.now() - t; const q = read(d, s); if (o.idx.length !== q.idx.length || o.idx.some((v, i) => v !== q.idx[i]) || o.pos.some((v, i) => v !== q.pos[i]) || o.uv.some((v, i) => v !== q.uv[i])) bad++; }
for (const fine of [true, false]) { const S = L.filter((x) => x[2] < 0.13 === fine); let t = performance.now(); for (const [d, s] of S) read(d, s); t = performance.now() - t; console.log(fine ? 'finest' : 'coarser', S.length, 'tiles', (t / S.length).toFixed(2), 'ms each'); }
console.log('different', bad, 'of 200; JavaScript', (js / 200).toFixed(1), 'ms each');
