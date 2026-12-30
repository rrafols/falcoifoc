// Every packed photo must open: node check-photos.mjs [how many to try, or all].
import fs from 'node:fs'; import path from 'node:path'; import sharp from 'sharp'; import { FOLDER } from '../scripts/local-data.mjs';
const D = path.join(FOLDER, 'packed'), C = JSON.parse(fs.readFileSync(D + '/common.json')), most = +(process.argv[2] ?? Infinity), L = [];
for (const town of Object.keys(C.towns)) if (fs.existsSync(`${D}/${town}.json`)) for (const [u, [at, n]] of Object.entries(JSON.parse(fs.readFileSync(`${D}/${town}.json`)).tiles)) if (n) L.push([town, u, at, n]);
const some = L.length > most ? Array.from({ length: most }, (_, i) => L[Math.floor(((i + 0.5) * L.length) / most)]) : L, fds = {}; let bad = 0, next = 0; const by = {};
await Promise.all(Array.from({ length: 12 }, async () => {
  while (next < some.length) {
    const [town, u, at, n] = some[next++], b = Buffer.alloc(n); fs.readSync((fds[town] ??= fs.openSync(`${D}/${town}.pack`)), b, 0, n, at);
    const size = b.readUInt32LE(8), box = C.boxes[b[12]], h = Buffer.from(box?.head ?? '', 'base64'), tex = b.subarray(16 + size); if (box) { h.writeUInt32BE(tex.length, box.at); h.writeUInt32BE(tex.length + 8, h.length - 8); }
    try { const { info } = await sharp(Buffer.concat([h, tex])).raw().toBuffer({ resolveWithObject: true }); if (`${info.width}x${info.height}` !== box.key) throw new Error('size'); (by[box.key] ??= [0, 0])[0]++; } catch (err) { bad++; (by[box?.key] ??= [0, 0])[1]++; if (bad < 6) console.log(u.split('/').slice(-2).join('/'), b.toString('latin1', 0, 4), box?.key, b[12], tex.length, tex.subarray(0, 24).toString('hex'), String(err).slice(0, 90)); }
  }
}));
console.log(some.length, 'tried,', bad, 'bad; good and bad by size', JSON.stringify(by), C.boxes.length, 'boxes');
