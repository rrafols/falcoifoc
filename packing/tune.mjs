import fs from 'node:fs'; import { load, frame, turn, addToBook, prepare } from './tile.mjs'; import { newModels, code } from './mesh.js'; import { Coder } from './coder.js';
const tiles = JSON.parse(fs.readFileSync(import.meta.dirname + '/tiles.json'));
let seed = 5; const r = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648), pick = (a, n) => Array.from({ length: n }, () => a[Math.floor(r() * a.length)]);
const all = tiles.filter((t) => t.t === 'barcelona-2'), centre = all[0].s.slice(0, 3), R = frame(centre), b0 = [], get = (t) => { const m = load(t.f); return m && [m, turn(m, R, centre)]; };
for (const t of pick(all.filter((t) => t.e <= 1), 200)) { const x = get(t); if (x) addToBook(b0, ...x); }
const book = b0.sort((a, b) => b.n - a.n).slice(0, 96).map((b) => Float64Array.from(Float32Array.from(b.u)));
const set = all.filter((t) => t.e <= 0.125), prep = (n) => pick(set, n).map(get).filter(Boolean).map((x) => prepare(...x, book, 0.04, 0.06));
const train = prep(150), test = prep(25);
const run = (n, label) => { const m = newModels(); for (const x of train.slice(0, n)) code(m, book, 0.04, x); m.settle(+(process.env.SETTLE ?? 12)); let s = 0; for (const x of test) s += code(m.copy(), book, 0.04, x).bytes.length; console.log(label, 'train', n, Math.round(s / test.length)); return m; };
run(0, ''); run(20, ''); run(60, ''); const m = run(150, '');
for (const s of [4, 24, 50]) { const k = newModels(); for (const x of train) code(k, book, 0.04, x); k.settle(s); let t = 0; for (const x of test) t += code(k.copy(), book, 0.04, x).bytes.length; console.log('settle', s, Math.round(t / test.length)); }
// where the bits go
const cost = {}, put = Coder.prototype.put, num = Coder.prototype.num, bit = Coder.prototype.bit; let tag = 'raw';
Coder.prototype.put = function (y, p) { cost[tag] = (cost[tag] ?? 0) - Math.log2((y ? p : 4096 - p) / 4096); return put.call(this, y, p); };
Coder.prototype.num = function (v, a, b, c, mix, s) { tag = mix < 12 ? 'pos' + (mix >> 2) : mix < 24 ? 'seed' : 'num' + mix; const o = num.call(this, v, a, b, c, mix, s); tag = 'raw'; return o; };
Coder.prototype.bit = function (y, a, b, c, mix) { const was = tag; if (tag === 'raw') tag = mix >= 52 && mix <= 55 ? 'connect' : mix >= 40 && mix < 44 ? 'chart' : 'bit' + mix; const o = bit.call(this, y, a, b, c, mix); tag = was; return o; };
for (const x of test) code(m.copy(), book, 0.04, x);
console.log(Object.entries(cost).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round(v / 8 / test.length)}B`).join(' '));
Coder.prototype.put = put; Coder.prototype.num = num; Coder.prototype.bit = bit;
const e = test.map((x) => code(m.copy(), book, 0.04, x).bytes); for (let i = 0; i < 3; i++) { const t = performance.now(); for (const b of e) code(m.copy(), book, 0.04, null, b); console.log('decode ms', ((performance.now() - t) / e.length).toFixed(1)); }
