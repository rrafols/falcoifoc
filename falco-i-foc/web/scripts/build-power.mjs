// The power lines round each place (public/power/<place>.bin), cut out of the files of flightsim/scripts/build-power.mjs, whose format they keep.
//   node scripts/build-power.mjs [mallorca.bin]     Mallorca isn't in the map of Catalonia: see that script for how to make its file
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { utm } from './osm.mjs';

/** Centres as in build-roads.mjs, and half the side (m): pylons are seen from afar, so more than there is to fly over. */
const PLACES = {
  barcelona: [41.381, 2.187, 14000], nuria: [42.397, 2.153], pedraforca: [42.2395, 1.7055], montserrat: [41.602, 1.815], costabrava: [42.055, 3.205],
  tarragona: [41.108, 1.256], girona: [41.985, 2.82], delta: [40.72, 0.85], mallorca: [39.558, 3.365],
};
const at = (path) => fileURLToPath(new URL(path, import.meta.url)), catalonia = readFileSync(at('../../../flightsim/public/power.bin'));
mkdirSync(at('../public/power/'), { recursive: true });
for (const [place, [lat, lon, half = 11000]] of Object.entries(PLACES)) {
  if (place === 'mallorca' && !process.argv[2]) continue;
  const b = place === 'mallorca' ? readFileSync(process.argv[2]) : catalonia, [cx, cy] = utm(lat, lon), out = [];
  let supports = 0;
  for (let o = 0; o < b.length; ) {
    const head = b.readInt32LE(o), corners = head >> 3, marks = o + 12 + (corners - 1) * 4, line = [];
    let x = b.readInt32LE(o + 4) * 4, y = b.readInt32LE(o + 8) * 4; // fortieths of a metre: both dm and quarters are whole
    for (let i = 0; i < corners; i++) {
      if (i) x += b.readInt16LE(o + 8 + i * 4) * 10, y += b.readInt16LE(o + 10 + i * 4) * 10;
      line.push([x, y, b.readUInt8(marks + i)]);
    }
    o = marks + Math.ceil(corners / 4) * 4;
    const inside = line.map(([x, y]) => Math.abs(x / 40 - cx) < half && Math.abs(y / 40 - cy) < half);
    for (let i = 0; i < corners; i++) {
      if (!inside[i]) continue;
      // The pieces of the line in the box, each with the support before and the one after.
      const from = Math.max(0, i - 1);
      while (i < corners && inside[i]) i++;
      const part = line.slice(from, i + 1);
      if (part.length < 2) continue;
      // It begins at a whole dm: less than 5 cm off.
      let px = Math.round(part[0][0] / 4) * 4, py = Math.round(part[0][1] / 4) * 4;
      const end = 12 + (part.length - 1) * 4, r = Buffer.alloc(end + Math.ceil(part.length / 4) * 4);
      r.writeInt32LE((head & 7) + part.length * 8, 0);
      r.writeInt32LE(px / 4, 4);
      r.writeInt32LE(py / 4, 8);
      part.forEach(([x, y, mark], k) => {
        r.writeUInt8(mark, end + k);
        if (!k) return;
        const dx = Math.round((x - px) / 10), dy = Math.round((y - py) / 10);
        r.writeInt16LE(dx, 8 + k * 4);
        r.writeInt16LE(dy, 10 + k * 4);
        px += dx * 10;
        py += dy * 10;
      });
      supports += part.length;
      out.push(r);
    }
  }
  writeFileSync(at(`../public/power/${place}.bin`), Buffer.concat(out));
  console.log(`${place}: ${out.length} lines, ${supports} corners, ${Math.round(Buffer.concat(out).length / 100) / 10} kB`);
}
