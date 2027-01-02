// The power lines of Catalonia (public/power.bin), from OpenStreetMap: pylons are corners of a line.
//   node scripts/build-power.mjs <folder> [map.osm.pbf out.bin]     needs GDAL (ogr2ogr), and the map that build-names.mjs leaves in that folder;
//   or another map in it and where to put its lines: Mallorca, for the combat game, is in Geofabrik's islas-baleares-latest.osm.pbf
// Line after line: int32 kind (0 poles, 1 to 3 pylons of up to 132, 220 and 400 kV) + 4 if it has two circuits + corners * 8; int32 E, N of the first
// corner in dm (UTM 31N); and for each of the others, int16 E, N from the one before, in quarters of a metre;
// then a byte for each corner, filled up to a multiple of four: 0 nothing stands there (mostly in substations), 1 pylon, 2 pole.
import { execFile } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { toUTM } from '../src/geo.ts';

const [folder, map = 'cataluna.osm.pbf', to] = process.argv.slice(2), pbf = folder && join(folder, map);
if (!folder || !existsSync(pbf)) throw new Error('Which folder? node scripts/build-names.mjs <folder> first: it downloads the map');
const config = join(folder, 'power.ini');
writeFileSync(config, '[points]\nosm_id=yes\nattributes=power\nother_tags=no\n[lines]\nosm_id=yes\nattributes=power,voltage,cables,circuits,location\nother_tags=no\n');
const read = async (layer, where) => {
  const { stdout } = await promisify(execFile)('ogr2ogr', ['-f', 'GeoJSONSeq', '-lco', 'COORDINATE_PRECISION=7', '/vsistdout/', pbf, layer, '-oo', `CONFIG_FILE=${config}`, '-where', where], { maxBuffer: 1e9 });
  return stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l));
};
const [wires, points] = await Promise.all([read('lines', `power IN ('line','minor_line')`), read('points', `power IN ('tower','pole')`)]);
const stands = new Map(points.map((p) => [p.geometry.coordinates.join(), p.properties.power === 'tower' ? 1 : 2]));

const most = (v) => Math.max(0, ...String(v ?? '').split(';').map((x) => parseFloat(x) || 0));
let lines = [], guessed = 0;
for (const { properties: p, geometry } of wires) {
  if (p.location === 'underground') continue;
  // Corners closer than 8 m are wires coming down, not another pylon.
  const at = geometry.coordinates.map((c) => [...toUTM(c[1], c[0]), stands.get(c.join()) ?? 0]).filter((q, i, all) => !i || q[2] || Math.hypot(q[0] - all[i - 1][0], q[1] - all[i - 1][1]) > 8);
  if (at.length < 2) continue;
  const spans = at.slice(1).map((q, i) => Math.hypot(q[0] - at[i][0], q[1] - at[i][1])).sort((a, b) => a - b), span = spans[spans.length >> 1], volts = most(p.voltage);
  // Cables of the street, along the houses.
  if (volts ? volts < 1000 : p.power === 'minor_line' && span < 40) continue;
  // Without a voltage, by how far apart the pylons stand.
  const kind = volts ? (volts >= 300_000 ? 3 : volts >= 200_000 ? 2 : volts >= 60_000 ? 1 : 0) : p.power === 'minor_line' ? 0 : span > 330 ? 3 : span > 260 ? 2 : span > 165 ? 1 : 0;
  guessed += !volts;
  const two = kind > 0 && (String(p.cables ?? '').split(';').reduce((s, v) => s + (parseInt(v) || 0), 0) >= 6 || most(p.circuits) >= 2);
  lines.push({ kind, two, at });
}

// The map cuts lines into pieces: put together again those of a kind that meet end to end, so that pylons face the right way.
const key = (q) => `${Math.round(q[0] * 10)} ${Math.round(q[1] * 10)}`, before = lines.length;
for (let again = true; again; ) {
  again = false;
  const ends = new Map();
  for (const l of lines) for (const q of [l.at[0], l.at.at(-1)]) ends.set(key(q), [...(ends.get(key(q)) ?? []), l]);
  const gone = new Set();
  for (const pair of ends.values()) {
    const [a, b] = pair;
    if (pair.length !== 2 || a === b || gone.has(a) || gone.has(b) || a.kind !== b.kind || a.two !== b.two) continue;
    if (![a.at[0], a.at.at(-1)].some((q) => [b.at[0], b.at.at(-1)].some((r) => key(q) === key(r)))) continue;
    const meets = (x, y) => key(a.at.at(x)) === key(b.at.at(y));
    a.at = meets(-1, 0) ? [...a.at, ...b.at.slice(1)] : meets(-1, -1) ? [...a.at, ...b.at.toReversed().slice(1)] : meets(0, -1) ? [...b.at, ...a.at.slice(1)] : [...b.at.toReversed(), ...a.at.slice(1)];
    gone.add(b);
    again = true;
  }
  lines = lines.filter((l) => !gone.has(l));
}

const out = [], km = [0, 0, 0, 0], seen = [0, 0, 0, 0];
for (const { kind, two, at } of lines) {
  // A few spans over a valley are longer than an int16 holds (8 km): none so far.
  const marks = 12 + (at.length - 1) * 4, b = Buffer.alloc(marks + Math.ceil(at.length / 4) * 4);
  at.forEach((q, i) => b.writeUInt8(q[2], marks + i));
  let x = Math.round(at[0][0] * 10) / 10, y = Math.round(at[0][1] * 10) / 10;
  b.writeInt32LE(kind + (two ? 4 : 0) + at.length * 8, 0);
  b.writeInt32LE(Math.round(x * 10), 4);
  b.writeInt32LE(Math.round(y * 10), 8);
  at.slice(1).forEach((q, i) => {
    const dx = Math.round((q[0] - x) * 4), dy = Math.round((q[1] - y) * 4);
    b.writeInt16LE(dx, 12 + i * 4);
    b.writeInt16LE(dy, 14 + i * 4);
    x += dx / 4;
    y += dy / 4;
    km[kind] += Math.hypot(dx, dy) / 4000;
  });
  seen[kind] += at.filter((q) => q[2]).length;
  out.push(b);
}
const all = Buffer.concat(out);
writeFileSync(to ?? fileURLToPath(new URL('../public/power.bin', import.meta.url)), all);
console.log(`${lines.length} lines (${before} pieces, ${guessed} without a voltage), ${Math.round(all.length / 1e3)} kB; km and supports by kind:`, km.map(Math.round), seen);
