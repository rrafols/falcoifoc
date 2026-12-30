// Packs whole towns: node pack-cities.mjs [towns, e.g. barcelona-5 girona] [--from 0.05] [--jobs 8] [--first 41.386,2.18,2500: this place before the others, lat, lon and radius]. It can be stopped and run again: it goes on.
// Writes local-data/packed/: common.json and models.bin (once), <town>.pack (tiles one after the other, from coarse to fine) and <town>.json.
// A tile: 'FPCK', step (float32), bytes of the mesh (uint32), kind of box (uint8), 1 = its photo wants mipmaps (uint8), 2 unused, mesh, photo.
import fs from 'node:fs'; import path from 'node:path'; import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { load, frame, turn, addToBook, prepare } from './tile.mjs'; import { Models } from './coder.js'; import { newModels, code } from './mesh.js'; import { smooth, avif, inside } from './texture.mjs';
import { FOLDER } from '../scripts/local-data.mjs';
const OUT = path.join(FOLDER, 'packed'), Q = 40, LENGTH = 103; // where the box round a photo says how long it is
const read = (t, R, centre) => { const m = load(t.f); if (!m) return null; if (m.node) throw new Error('has a matrix: ' + t.f); m.yUp = true; return [m, turn(m, R, centre)]; };
const mesh = (x, book) => { const d = prepare(...x, book, 1, 0).density; return [prepare(...x, book, 0.4 / d, 0.5 / d), 0.4 / d]; };
const mips = (f) => { const b = fs.readFileSync(f), o = 28 + b.readUInt32LE(12) + b.readUInt32LE(16) + b.readUInt32LE(20) + b.readUInt32LE(24); return (JSON.parse(b.toString('utf8', o + 20, o + 20 + b.readUInt32LE(o + 12))).samplers?.[0]?.minFilter ?? 9987) > 9729 ? 1 : 0; };

if (!isMainThread) {
  const sharp = (await import('sharp')).default; sharp.concurrency(1);
  const models = Object.assign(Object.create(Models.prototype), workerData.models), books = workerData.books;
  parentPort.on('message', async ({ t, k }) => {
    try {
      const { R, centre, book } = books[t.t], x = read(t, R, centre); if (!x) return parentPort.postMessage({ k, empty: true });
      const [m, step] = mesh(x, book), body = code(models.copy(), book, step, m).bytes, full = await avif((await smooth(x[0])).raw, x[0].W, x[0].H, Q), av = inside(full);
      parentPort.postMessage({ k, step, body, av, mips: mips(t.f), key: `${x[0].W}x${x[0].H}`, head: full.subarray(0, full.length - av.length), n: av.length });
    } catch (err) { parentPort.postMessage({ k, error: String(err) }); }
  });
} else {
  const f = process.argv.indexOf('--first'), first = f < 0 ? null : process.argv.splice(f, 2)[1].split(',').map(Number);
  const arg = (n, d) => { const i = process.argv.indexOf(n); return i < 0 ? d : +process.argv.splice(i, 2)[1]; }, from = arg('--from', 0.05), jobs = arg('--jobs', 8), all = JSON.parse(fs.readFileSync(import.meta.dirname + '/tiles.json'));
  const every = [...new Set(all.map((t) => t.t))], towns = process.argv.length > 2 ? process.argv.slice(2) : every; for (const t of towns) if (!every.includes(t)) throw new Error('no such town: ' + t);
  fs.mkdirSync(OUT, { recursive: true });
  let seed = 7; const r = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648), some = (a, n) => Array.from({ length: Math.min(n, a.length) }, () => a[Math.floor(r() * a.length)]);
  // The directions of the photos of each town, and what the coder knows beforehand: once, for all towns.
  const commonFile = OUT + '/common.json'; let common;
  if (fs.existsSync(commonFile)) common = JSON.parse(fs.readFileSync(commonFile)); else {
    common = { towns: {}, boxes: [] }; const models = newModels(), train = [];
    for (const name of every) {
      const T = all.filter((t) => t.t === name), centre = T[0].s.slice(0, 3), R = frame(centre), b = [];
      for (const t of some(T.filter((t) => t.e <= 1), 150)) { const x = read(t, R, centre); if (x) addToBook(b, ...x); }
      const book = b.sort((x, y) => y.n - x.n).slice(0, 96).map((b) => [...Float32Array.from(b.u)]); common.towns[name] = { R, centre, book };
      for (const t of some(T.filter((t) => t.e >= from), 24)) { const x = read(t, R, centre); if (x) train.push([mesh(x, book), book]); }
    }
    for (const [[m, s], book] of train.sort(() => r() - 0.5)) code(models, book, s, m); models.settle(16); common.sizes = [models.p.length, models.n.length, models.w.length];
    fs.writeFileSync(OUT + '/models.bin', Buffer.concat([models.p, models.n, models.w].map((a) => Buffer.from(a.buffer)))); fs.writeFileSync(commonFile, JSON.stringify(common));
  }
  const b = fs.readFileSync(OUT + '/models.bin'), a = b.buffer.slice(b.byteOffset, b.byteOffset + b.length), [p, n] = common.sizes, models = { p: new Uint16Array(a.slice(0, p * 2)), n: new Uint8Array(a.slice(p * 2, p * 2 + n)), w: new Int32Array(a.slice(p * 2 + n)) };
  const state = {}; for (const t of towns) {
    const s = (state[t] = { fd: fs.openSync(`${OUT}/${t}.pack`, 'a'), tiles: {}, size: 0, was: 0 }); if (fs.existsSync(`${OUT}/${t}.json`)) Object.assign(s, JSON.parse(fs.readFileSync(`${OUT}/${t}.json`)));
    fs.ftruncateSync(s.fd, s.size); // what was written after the last list
  }
  const level = (t) => Math.round(Math.log2(t.e)), todo = all.filter((t) => towns.includes(t.t) && t.e >= from && !(t.u in state[t.t].tiles)).sort((x, y) => level(y) - level(x)); // stable: neighbours stay together
  if (first) {
    const [lat, lon] = first.map((v) => (v * Math.PI) / 180), N = 6378137 / Math.sqrt(1 - 0.00669438002 * Math.sin(lat) ** 2), at = [N * Math.cos(lat) * Math.cos(lon), N * Math.cos(lat) * Math.sin(lon), N * 0.99330562 * Math.sin(lat)];
    const inside = (t) => Math.hypot(...at.map((v, i) => v - t.s[i])) < first[2] + t.s[3]; for (const t of todo) t.first = +inside(t); todo.sort((x, y) => y.first - x.first); console.log(`${todo.filter((t) => t.first).length} of them first`);
  }
  const save = () => { for (const [t, s] of Object.entries(state)) { fs.fsyncSync(s.fd); fs.writeFileSync(`${OUT}/${t}.json.part`, JSON.stringify({ size: s.size, was: s.was, tiles: s.tiles })); fs.renameSync(`${OUT}/${t}.json.part`, `${OUT}/${t}.json`); } fs.writeFileSync(commonFile, JSON.stringify(common)); };
  const start = Date.now(), done = new Map(); let next = 0, out = 0, bad = 0, said = 0, saved = Date.now();
  const write = ({ k, empty, error, step, body, av, mips, key, head, n }) => {
    const t = todo[k], s = state[t.t]; if (error) { bad++; console.log('left as it is:', error); return; }
    if (empty) { s.tiles[t.u] = [0, 0]; return; }
    let box = common.boxes.findIndex((b) => b.key === key);
    if (box < 0) { const h = Buffer.from(head), at = LENGTH; if (h.readUInt32BE(at) !== n) throw new Error('the box has changed: where is its length?'); box = common.boxes.push({ key, head: h.toString('base64'), at }) - 1; fs.writeFileSync(commonFile, JSON.stringify(common)); }
    const h = Buffer.alloc(16); h.write('FPCK'); h.writeFloatLE(step, 4); h.writeUInt32LE(body.length, 8); h[12] = box; h[13] = mips;
    const whole = Buffer.concat([h, body, av]); fs.writeSync(s.fd, whole); s.tiles[t.u] = [s.size, whole.length]; s.size += whole.length; s.was += t.b;
  };
  console.log(`${todo.length} tiles to pack`); if (!todo.length) process.exit();
  const books = Object.fromEntries(Object.entries(common.towns).map(([k, v]) => [k, { ...v, book: v.book.map((b) => Float64Array.from(b)) }]));
  for (let j = 0; j < jobs; j++) {
    const w = new Worker(new URL(import.meta.url), { workerData: { models, books } }), give = () => { if (next < todo.length) { const k = next++; w.postMessage({ t: todo[k], k }); } else w.terminate(); };
    w.on('error', (err) => { console.error(err); process.exit(1); });
    w.on('message', (m) => {
      done.set(m.k, m); while (done.has(out)) { write(done.get(out)); done.delete(out++); } give();
      if (Date.now() - saved > 30_000 || out === todo.length) { save(); saved = Date.now(); }
      if (Date.now() - said > 10_000 || out === todo.length) { said = Date.now(); const s = Object.values(state), size = s.reduce((a, s) => a + s.size, 0), was = s.reduce((a, s) => a + s.was, 0), left = ((Date.now() - start) / Math.max(1, out)) * (todo.length - out) / 60000; console.log(`${out} of ${todo.length} · ${(was / 1e9).toFixed(2)} GB → ${(size / 1e6).toFixed(0)} MB · ${left.toFixed(0)} min left${bad ? ` · ${bad} left as they are` : ''}`); }
    });
    give(); give();
  }
}
