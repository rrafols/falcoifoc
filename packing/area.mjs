// Packs a piece of a city for the demo: node area.mjs [lat lon radius]. Writes demo/area.pack, demo/area.json and copies of the originals.
import fs from 'node:fs'; import path from 'node:path'; import { load, frame, turn, addToBook, prepare } from './tile.mjs'; import { newModels, code } from './mesh.js'; import { smooth, avif, inside } from './texture.mjs';
const [lat, lon, radius] = (process.argv.length > 4 ? process.argv.slice(2) : ['41.4036', '2.1744', '230']).map(Number), out = path.join(import.meta.dirname, 'demo'), Q = 40;
fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out + '/was', { recursive: true });
const rad = Math.PI / 180, a = 6378137, e2 = 0.00669438002, N = a / Math.sqrt(1 - e2 * Math.sin(lat * rad) ** 2), h = 80;
const centre = [(N + h) * Math.cos(lat * rad) * Math.cos(lon * rad), (N + h) * Math.cos(lat * rad) * Math.sin(lon * rad), (N * (1 - e2) + h) * Math.sin(lat * rad)], R = frame(centre);
const all = JSON.parse(fs.readFileSync(import.meta.dirname + '/tiles.json')); all.forEach((t, i) => (t.i = i));
const local = (s) => { const d = [0, 1, 2].map((k) => s[k] - centre[k]); return [0, 3, 6].map((r) => R[r] * d[0] + R[r + 1] * d[1] + R[r + 2] * d[2]); };
const pickd = new Set(), hit = (t) => { const [x, y] = local(t.s); return Math.hypot(x, y) < radius + t.s[3] * 0.4; };
for (const t of all) if (t.t[0] === 'b' && t.e <= 0.5 && hit(t)) pickd.add(t.i);
// Whole families: a tile gives way to all of its children at once.
for (const t of all) if (t.p >= 0 && pickd.has(t.p) && all[t.p].e <= 0.5) pickd.add(t.i);
const roots = [...pickd].filter((i) => !pickd.has(all[i].p)), list = [...pickd].map((i) => all[i]), at = new Map(list.map((t, i) => [t.i, i])), b0 = [], got = list.map((t) => { const m = load(t.f); if (!m) return null; m.yUp = true; const p = turn(m, R, centre); return [m, p]; });
got.forEach((x) => x && addToBook(b0, ...x)); const book = b0.sort((x, y) => y.n - x.n).slice(0, 96).map((b) => Float64Array.from(Float32Array.from(b.u)));
const ready = got.map((x) => { if (!x) return null; const d = prepare(...x, book, 1, 0).density, step = 0.4 / d; return [prepare(...x, book, step, 0.5 / d), step]; });
const models = newModels(); ready.filter((_, i) => i % Math.ceil(ready.length / 60) === 0).forEach((x) => x && code(models, book, x[1], x[0])); models.settle(16);
const chunks = [], index = [], boxes = {}; let size = 0, was = 0; const push = (b) => { chunks.push(b); size += b.length; return b.length; };
for (let i = 0; i < list.length; i++) {
  const t = list[i], x = got[i], entry = { e: t.e, p: at.get(t.p) ?? -1, c: local(t.s).map((v) => +v.toFixed(2)), r: +t.s[3].toFixed(2), was: t.b, at: size, mesh: 0, tex: 0 }; index.push(entry); was += t.b;
  if (!x) continue;
  const [mesh, step] = ready[i], b = code(models.copy(), book, step, mesh).bytes, full = await avif((await smooth(x[0])).raw, x[0].W, x[0].H, Q), av = inside(full), key = `${x[0].W}x${x[0].H}`;
  if (!boxes[key]) { const head = Buffer.from(full.subarray(0, full.length - av.length)); const k = 103; if (head.readUInt32BE(k) !== av.length) throw new Error('box'); boxes[key] = { head: head.toString('base64'), at: k }; }
  entry.box = key; entry.step = step; entry.mesh = push(b); entry.tex = push(av); entry.tris = [x[0].idx.length / 3, mesh.F.length / 3]; entry.o = x[0].rtc.map((v, k) => v - centre[k]);
  fs.copyFileSync(t.f, `${out}/was/${i}.b3dm`);
}
// What the coder knows beforehand: once for the whole game, 12 bits of chance are enough.
const zip = (await import('node:zlib')).brotliCompressSync(Buffer.concat([Buffer.from(models.p.buffer), Buffer.from(models.n.buffer), Buffer.from(models.w.buffer)]));
fs.writeFileSync(out + '/models.bin', Buffer.concat([Buffer.from(models.p.buffer), Buffer.from(models.n.buffer), Buffer.from(models.w.buffer)]));
fs.writeFileSync(out + '/area.pack', Buffer.concat(chunks));
fs.writeFileSync(out + '/area.json', JSON.stringify({ R, book: book.map((b) => [...b]), boxes, tiles: index, was, size, models: [models.p.length, models.n.length, models.w.length], known: zip.length }));
console.log(`${list.length} tiles, ${(was / 1e6).toFixed(1)} MB → ${(size / 1e6).toFixed(2)} MB (${(was / size).toFixed(1)} times), models ${(zip.length / 1e3).toFixed(0)} KB, roots ${roots.length}`);
