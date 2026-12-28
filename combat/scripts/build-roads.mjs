// Every road and street that cars may use (public/roads/<place>.bin, for src/traffic.ts), from OpenStreetMap.
//   node scripts/build-roads.mjs [folder [places…]]    keeps what it downloads in the folder, and uses it if it is there
// File: E and N of the corner (UTM 31N, m) and how many lines (3 × int32); then for each line its flags (uint8: kind 0 country
// road, 1 street, 2 avenue, 3 motorway; +4 one-way, +8 bridge, +16 among factories or docks), lanes and points (uint8 both), and x and y of each point (uint16, STEP m).
// Lines are cut wherever they meet another, so that cars can turn at every crossing.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const STEP = 0.4, folder = process.argv[2] ?? mkdtempSync(join(tmpdir(), 'roads-')), only = process.argv.slice(3);
const TYPES = 'motorway|trunk|primary|secondary|tertiary|residential|living_street|unclassified|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link';
/** Centre and half the side as in build-lamps.mjs; how far from it there are cars (m); boxes to ask for. */
const PLACES = {
  barcelona: { at: [41.381, 2.187], half: 12500, reach: 8500, parts: { 'barcelona-1': '41.31,2.09,41.385,2.17', 'barcelona-2': '41.31,2.17,41.385,2.29', 'barcelona-3': '41.385,2.09,41.455,2.17', 'barcelona-4': '41.385,2.17,41.455,2.29' } },
  nuria: { at: [42.397, 2.153], half: 10000, reach: 10000, rural: true, parts: { nuria: '42.307,2.033,42.487,2.273' } },
  pedraforca: { at: [42.2395, 1.7055], half: 10000, reach: 10000, rural: true, parts: { pedraforca: '42.150,1.586,42.330,1.826' } },
  montserrat: { at: [41.602, 1.815], half: 10000, reach: 9000, rural: true, parts: { montserrat: '41.512,1.695,41.692,1.935' } },
  costabrava: { at: [42.055, 3.205], half: 10000, reach: 9000, rural: true, parts: { costabrava: '41.965,3.084,42.145,3.326' } },
  tarragona: { at: [41.108, 1.256], half: 10000, reach: 8500, parts: { tarragona: '41.018,1.137,41.198,1.375' } },
  girona: { at: [41.985, 2.82], half: 10000, reach: 8500, parts: { girona: '41.895,2.699,42.075,2.941' } },
  delta: { at: [40.72, 0.85], half: 10000, reach: 10000, rural: true, parts: { delta: '40.630,0.731,40.810,0.969' } },
};
/** UTM zone 31N, enough terms for a few centimetres. */
function utm(lat, lon) {
  const a = 6378137, f = 1 / 298.257222101, e2 = f * (2 - f), n = f / (2 - f), rad = Math.PI / 180;
  const A = (a / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64), al = [n / 2 - (2 / 3) * n ** 2 + (5 / 16) * n ** 3, (13 / 48) * n ** 2 - (3 / 5) * n ** 3, (61 / 240) * n ** 3];
  const s = Math.sin(lat * rad), e = Math.sqrt(e2), t = Math.sinh(Math.atanh(s) - e * Math.atanh(e * s)), l = (lon - 3) * rad;
  const xi = Math.atan2(t, Math.cos(l)), eta = Math.atanh(Math.sin(l) / Math.sqrt(1 + t * t));
  let E = eta, N = xi;
  al.forEach((k, i) => {
    E += k * Math.cos(2 * (i + 1) * xi) * Math.sinh(2 * (i + 1) * eta);
    N += k * Math.sin(2 * (i + 1) * xi) * Math.cosh(2 * (i + 1) * eta);
  });
  return [500000 + 0.9996 * A * E, 0.9996 * A * N];
}
async function load(name, box) {
  const file = join(folder, `${name}-streets.json`);
  for (let i = 0; !existsSync(file); i++) {
    const data = `[out:json][timeout:60];way[highway~"^(${TYPES})$"][area!=yes](${box});out tags geom qt;way[landuse~"^(industrial|port|harbour)$"](${box});out tags geom qt;`;
    const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'User-Agent': 'street-lamp-bake/1.0' }, body: new URLSearchParams({ data }) });
    if (res.ok) writeFileSync(file, await res.text());
    else if (i === 4) throw new Error(`OpenStreetMap: ${res.status}; try again in a minute`);
    else await new Promise((r) => setTimeout(r, 8000));
  }
  return JSON.parse(readFileSync(file, 'utf8')).elements;
}
/** Douglas-Peucker: the same line with fewer points, never farther than `off` metres. */
function simpler(line, off) {
  if (line.length < 3) return line;
  const [ax, ay] = line[0], [bx, by] = line[line.length - 1], long = Math.hypot(bx - ax, by - ay);
  let far = 0, at = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const [x, y] = line[i], d = long < 0.1 ? Math.hypot(x - ax, y - ay) : Math.abs((bx - ax) * (ay - y) - (ax - x) * (by - ay)) / long;
    if (d > far) [far, at] = [d, i];
  }
  return far <= off ? [line[0], line[line.length - 1]] : [...simpler(line.slice(0, at + 1), off).slice(0, -1), ...simpler(line.slice(at), off)];
}
const within = ([x, y], line) => line.reduce((c, [ax, ay], i) => {
  const [bx, by] = line[(i + 1) % line.length];
  return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !c : c;
}, false);

const out = fileURLToPath(new URL('../public/roads/', import.meta.url));
mkdirSync(out, { recursive: true });
for (const [place, { at, half, reach, rural, parts }] of Object.entries(PLACES)) {
  if (only.length && !only.includes(place)) continue;
  const all = new Map();
  for (const [name, box] of Object.entries(parts)) for (const w of await load(name, box)) if (w.geometry) all.set(w.id, w);
  const [cx, cy] = utm(...at), E0 = Math.round(cx - half), N0 = Math.round(cy - half), key = (g) => `${g.lat},${g.lon}`;
  const works = [...all.values()].filter((w) => w.tags.landuse).map(({ geometry }) => {
    const line = geometry.map((g) => utm(g.lat, g.lon)), xs = line.map((p) => p[0]), ys = line.map((p) => p[1]);
    return { line, box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  });
  const ways = [...all.values()].filter((w) => w.tags.highway && (!w.tags.tunnel || w.tags.tunnel === 'no') && !/^(no|private)$/.test(w.tags.motor_vehicle ?? w.tags.access ?? '') && w.tags.covered !== 'yes'), used = new Map();
  for (const { geometry } of ways) geometry.forEach((g, i) => used.set(key(g), (used.get(key(g)) ?? 0) + (i === 0 || i === geometry.length - 1 ? 2 : 1)));
  const lines = [];
  let metres = 0;
  for (const { tags, geometry } of ways) {
    const type = tags.highway.replace('_link', ''), link = /_link/.test(tags.highway);
    const kind = /motorway|trunk/.test(type) ? 3 : /primary|secondary/.test(type) ? (rural ? 0 : 2) : type === 'tertiary' ? (rural ? 0 : 2) : rural && type === 'unclassified' ? 0 : 1;
    const oneway = /^(yes|1|true|-1)$/.test(tags.oneway ?? '') || /roundabout|circular/.test(tags.junction ?? '') || type === 'motorway';
    const lanes = Math.max(1, Math.min(8, Math.round(Number(tags.lanes)) || (oneway ? (kind === 3 && !link ? 2 : kind === 2 && !link ? 2 : 1) : 2)));
    const points = tags.oneway === '-1' ? [...geometry].reverse() : geometry;
    let piece = [];
    const close = () => {
      if (piece.length > 1) {
        const line = simpler(piece, 0.7), mid = line[line.length >> 1];
        const flags = kind + (oneway ? 4 : 0) + (tags.bridge && tags.bridge !== 'no' ? 8 : 0) + (works.some(({ line: l, box }) => mid[0] > box[0] && mid[0] < box[2] && mid[1] > box[1] && mid[1] < box[3] && within(mid, l)) ? 16 : 0);
        for (let i = 0; i < line.length - 1; i += 250) lines.push([flags, lanes, line.slice(i, i + 251).map(([x, y]) => [Math.round((x - E0) / STEP), Math.round((y - N0) / STEP)])]);
        for (let i = 1; i < line.length; i++) metres += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
      }
      piece = [];
    };
    points.forEach((g, i) => {
      const p = utm(g.lat, g.lon);
      if (Math.hypot(p[0] - cx, p[1] - cy) > reach || Math.max(Math.abs(p[0] - cx), Math.abs(p[1] - cy)) >= half) return close();
      piece.push(p);
      if (i && used.get(key(g)) > 1) { close(); piece = [p]; }
    });
    close();
  }
  const file = Buffer.alloc(12 + lines.reduce((sum, [, , l]) => sum + 3 + 4 * l.length, 0));
  let to = 0;
  for (const n of [E0, N0, lines.length]) to = file.writeInt32LE(n, to);
  for (const [flags, lanes, line] of lines) {
    for (const n of [flags, lanes, line.length]) to = file.writeUInt8(n, to);
    for (const [x, y] of line) to = file.writeUInt16LE(y, file.writeUInt16LE(x, to));
  }
  writeFileSync(join(out, `${place}.bin`), file);
  const of = [0, 1, 2, 3].map((k) => lines.filter(([f]) => (f & 3) === k).length);
  console.log(`${place}: ${lines.length} pieces (country ${of[0]}, streets ${of[1]}, avenues ${of[2]}, motorways ${of[3]}), ${Math.round(metres / 1000)} km, ${Math.round(file.length / 1024)} kB`);
}
