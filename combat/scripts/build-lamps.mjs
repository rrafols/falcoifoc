// Where the lamps of each place go (public/lamps/<place>.bin): the streets are from OpenStreetMap, the lamps are
// put along them at regular distances. In the mountains, where most roads are dark, only next to buildings;
// lonely houses have one light each, and big buildings near the battle (sanctuaries, hotels) several around them.
// Main roads go to public/lamps/<place>-roads.bin for the traffic (src/traffic.ts): how many lines (int32), and of
// each one kind (0 road, 1 avenue, 2 motorway; +4 if one-way), points (uint8 both), and x and y (uint16, STEP m).
// Stadiums and the sanctuaries of Núria and Montserrat are floodlit: their outlines go to src/floodlit.ts.
//   node scripts/build-lamps.mjs [folder [places…]]    keeps what it downloads in the folder, and uses it if it is there
// File: E and N of the corner (UTM 31N, m), how many (3 × int32); then all the x and all the y (uint16, STEP m) and
// all the kinds (uint8: the lower 4 bits, KINDS in src/citylights.ts; the upper 4, where the lamp points, over the street, in
// sixteenths of a turn from east to the left). In random order: any first part is a sample.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const STEP = 0.4, folder = process.argv[2] ?? mkdtempSync(join(tmpdir(), 'lamps-'));
const TYPES = 'motorway|trunk|primary|secondary|tertiary|residential|living_street|pedestrian|unclassified|motorway_link|trunk_link|primary_link';
/** Centre, half the side (m), and the boxes to ask for (south, west, north, east). */
const PLACES = {
  barcelona: { at: [41.381, 2.187], half: 12500, parts: { p1: '41.27,2.03,41.38,2.18', p2: '41.27,2.18,41.38,2.33', p3: '41.38,2.03,41.49,2.18', p4: '41.38,2.18,41.49,2.33' } },
  nuria: { at: [42.397, 2.153], half: 10000, rural: true, bright: [42.397, 2.1535, 150], parts: { nuria: '42.307,2.033,42.487,2.273' } },
  pedraforca: { at: [42.2395, 1.7055], half: 10000, rural: true, parts: { pedraforca: '42.150,1.586,42.330,1.826' } },
  montserrat: { at: [41.602, 1.815], half: 10000, rural: true, bright: [41.5935, 1.8378, 420], parts: { montserrat: '41.512,1.695,41.692,1.935' } },
  costabrava: { at: [42.055, 3.205], half: 10000, rural: true, parts: { costabrava: '41.965,3.084,42.145,3.326' } },
  tarragona: { at: [41.108, 1.256], half: 10000, parts: { tarragona: '41.018,1.137,41.198,1.375' } },
  girona: { at: [41.985, 2.82], half: 10000, parts: { girona: '41.895,2.699,42.075,2.941' } },
  mallorca: { at: [39.558, 3.365], half: 10000, rural: true, parts: { mallorca: '39.468,3.249,39.648,3.481' } },
  delta: { at: [40.72, 0.85], half: 10000, rural: true, parts: { delta: '40.630,0.731,40.810,0.969' } },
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

async function load(name, box, rural) {
  const file = join(folder, `${name}.json`);
  if (!existsSync(file)) {
    const data = rural === 'big'
      ? `[out:json][timeout:60];(way[building](around:4500,${box});relation[building](around:4500,${box}););out tags geom qt;`
      : rural
      ? `[out:json][timeout:60];way[highway~"^(primary|secondary|tertiary|residential|living_street|pedestrian|unclassified|service)$"][tunnel!=yes](${box});out tags geom qt;way[building](${box});out tags center qt;`
      : `[out:json][timeout:80];way[highway~"^(${TYPES})$"][tunnel!=yes](${box});out tags geom qt;`;
    return ask(name, data);
  }
  return JSON.parse(readFileSync(file, 'utf8')).elements;
}
/** Nobody has a light on in these. */
const DARK = /^(ruins|barn|shed|greenhouse|farm_auxiliary|roof|hut|garage|garages|stable|cowshed|sty|carport|transformer_tower|collapsed|construction|bunker|silo|storage_tank)$/;

/** Overpass is often busy: a few tries. */
async function ask(name, data) {
  const file = join(folder, `${name}.json`);
  for (let i = 0; !existsSync(file); i++) {
    const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'User-Agent': 'street-lamp-bake/1.0' }, body: new URLSearchParams({ data }) }).catch((err) => ({ ok: false, status: err.message }));
    if (res.ok) writeFileSync(file, await res.text());
    else if (i === 8) throw new Error(`OpenStreetMap: ${res.status}; try again in a minute`);
    else await new Promise((r) => setTimeout(r, 30000));
  }
  return JSON.parse(readFileSync(file, 'utf8')).elements;
}
/** Outline in UTM; the outer ways of a relation are joined end to end. */
function outline({ geometry, members }) {
  if (geometry) return geometry.map((g) => utm(g.lat, g.lon));
  const left = (members ?? []).filter((m) => m.role === 'outer' && m.geometry).map((m) => m.geometry.map((g) => utm(g.lat, g.lon)));
  const line = left.shift() ?? [], far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  while (left.length) {
    const end = line[line.length - 1], i = left.findIndex((l) => far(l[0], end) < 1 || far(l[l.length - 1], end) < 1);
    if (i < 0) break;
    const [l] = left.splice(i, 1);
    line.push(...(far(l[0], end) < 1 ? l : l.reverse()).slice(1));
  }
  return line;
}
/** The smallest rectangle round it: centre, half length, half width and direction of the long side. */
function rectangle(line) {
  let best = null;
  for (let i = 1; i < line.length; i++) {
    const a = Math.atan2(line[i][1] - line[i - 1][1], line[i][0] - line[i - 1][0]), c = Math.cos(a), s = Math.sin(a), [ox, oy] = line[0];
    const u = line.map(([x, y]) => (x - ox) * c + (y - oy) * s), v = line.map(([x, y]) => (y - oy) * c - (x - ox) * s);
    const u0 = Math.min(...u), u1 = Math.max(...u), v0 = Math.min(...v), v1 = Math.max(...v), l = (u1 - u0) / 2, w = (v1 - v0) / 2;
    if (best && l * w >= best.l * best.w) continue;
    const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2, at = { x: ox + mu * c - mv * s, y: oy + mu * s + mv * c };
    best = l >= w ? { ...at, l, w, a } : { ...at, l: w, w: l, a: a + Math.PI / 2 };
  }
  return best;
}
const within = ([x, y], line) => line.reduce((c, [ax, ay], i) => {
  const [bx, by] = line[(i + 1) % line.length];
  return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !c : c;
}, false);
const only = process.argv.slice(3), made = new URL('../src/floodlit.ts', import.meta.url);
/** Of the places that are not made again, what there was. */
const floodlit = only.length ? JSON.parse(readFileSync(made, 'utf8').match(/= (\{[\s\S]*\});/)[1]) : {};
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

const out = fileURLToPath(new URL('../public/lamps/', import.meta.url));
mkdirSync(out, { recursive: true });
for (const [place, { at, half, rural, parts, bright }] of Object.entries(PLACES)) {
  if (only.length && !only.includes(place)) continue;
  const ways = new Map();
  for (const [name, box] of Object.entries(parts)) for (const w of await load(name, box, rural)) ways.set(w.id, w);
  const [cx, cy] = utm(...at), E0 = Math.round(cx - half), N0 = Math.round(cy - half), taken = new Set(), lamps = [];
  const sixteenth = (dx, dy) => (Math.round((Math.atan2(dy, dx) / Math.PI) * 8) + 16) % 16;
  const add = (x, y, kind, dx = 1, dy = 0) => {
    if (x < 0 || y < 0 || x > 2 * half || y > 2 * half) return;
    // Both carriageways of an avenue are separate lines, and crossings have several.
    const cell = `${Math.round(x / 11)} ${Math.round(y / 11)}`;
    if (taken.has(cell)) return;
    taken.add(cell);
    lamps.push([Math.round(x / STEP), Math.round(y / STEP), kind + 16 * sixteenth(dx, dy)]);
  };
  const force = (x, y, kind) => lamps.push([Math.round((x - E0) / STEP), Math.round((y - N0) / STEP), kind]);
  const floods = (floodlit[place] = []), glows = [];
  const flood = (r, stadium) => floods.push([r.x, r.y, r.l, r.w, r.a, stadium ? 1 : 0].map((n, i) => +n.toFixed(i === 4 ? 3 : 1)));
  // Buildings by squares of 50 m.
  const homes = new Map(), square = (x, y) => `${Math.floor(x / 50)} ${Math.floor(y / 50)}`;
  for (const { tags, center } of ways.values()) {
    if (!center || !tags.building || DARK.test(tags.building)) continue;
    const [e, n] = utm(center.lat, center.lon), x = e - E0, y = n - N0;
    homes.set(square(x, y), [...(homes.get(square(x, y)) ?? []), [x, y]]);
  }
  const around = (x, y) => [-50, 0, 50].flatMap((dx) => [-50, 0, 50].flatMap((dy) => homes.get(square(x + dx, y + dy)) ?? []));
  const lived = (x, y) => around(x, y).some(([bx, by]) => Math.hypot(bx - x, by - y) < 45);
  for (const { tags, geometry } of ways.values()) {
    if (!geometry || !tags.highway || tags.lit === 'no') continue;
    const type = tags.highway.replace('_link', '');
    const kind = type === 'motorway' || type === 'trunk' ? 2 : /primary|secondary|tertiary/.test(type) ? 1 : type === 'pedestrian' ? 3 : 0;
    const aside = [3.2, 6.5, 8, 2.5][kind] * (rural && kind === 1 ? 0.6 : 1), every = [27, 25, 34, 22][kind];
    let left = every / 2, side = 1;
    const line = geometry.map((g) => utm(g.lat, g.lon));
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1], dx = line[i][0] - ax, dy = line[i][1] - ay, long = Math.hypot(dx, dy);
      for (; left < long; left += every * (Math.hypot(ax - cx, ay - cy) > 7000 ? 1.9 : 1)) {
        side = -side;
        const x = ax + (dx * left - dy * aside * side) / long - E0, y = ay + (dy * left + dx * aside * side) / long - N0;
        if (!rural || tags.lit === 'yes' || lived(x, y)) add(x, y, kind, dy * side, -dx * side);
      }
      left -= long;
    }
  }
  if (rural) for (const { tags, geometry, members } of await load(`${place}-big`, at.join(','), 'big')) {
    if (DARK.test(tags.building) || /industrial|warehouse/.test(tags.building)) continue;
    const line = (geometry ?? members?.find((m) => m.role === 'outer')?.geometry ?? []).map((g) => utm(g.lat, g.lon));
    const sides = line.slice(1).map(([x, y], i) => [line[i], [x - line[i][0], y - line[i][1]], Math.hypot(x - line[i][0], y - line[i][1])]);
    if (bright && line.length > 3 && Math.hypot(...[0, 1].map((k) => line[0][k] - utm(bright[0], bright[1])[k])) < bright[2]) {
      const r = rectangle(line);
      if (r.l < 12) continue;
      flood(r, false);
      // Light all along its walls.
      const n = Math.ceil((r.l + r.w) * 4 / 12);
      let long = 0;
      const total = sides.reduce((sum, [, , l]) => sum + l, 0);
      for (const [[ax, ay], [dx, dy], l] of sides) {
        for (; long < l; long += total / n) force(ax + (dx * long) / l, ay + (dy * long) / l, 4);
        long -= l;
      }
      // One glow for buildings that are together.
      if (r.l > 25 && !glows.some(([x, y]) => Math.hypot(x - r.x, y - r.y) < 110)) {
        glows.push([r.x, r.y]);
        force(r.x, r.y, 8);
      }
      continue;
    }
    if (sides.reduce((sum, [, , long]) => sum + long, 0) < 110) continue;
    // Outwards is to the right of a line that goes round anticlockwise.
    const turn = Math.sign(line.slice(1).reduce((sum, [x, y], i) => sum + (line[i][0] - E0) * (y - N0) - (x - E0) * (line[i][1] - N0), 0)) || 1;
    let left = 8;
    for (const [[ax, ay], [dx, dy], long] of sides) {
      for (; left < long; left += 18) add(ax + (dx * left + dy * 4 * turn) / long - E0, ay + (dy * left - dx * 4 * turn) / long - N0, 3, dy * turn, -dx * turn);
      left -= long;
    }
  }
  const streets = lamps.length;
  const lit = new Set(lamps.map(([x, y]) => square(x * STEP, y * STEP)));
  for (const list of homes.values()) {
    const [x, y] = list[0]; // one for each group of houses
    if (![-50, 0, 50].some((dx) => [-50, 0, 50].some((dy) => lit.has(square(x + dx, y + dy))))) add(x + 6, y - 6, 3);
  }
  if (place === 'barcelona') {
    const all = await ask('barcelona-stadiums', '[out:json][timeout:35][bbox:41.27,2.03,41.49,2.33];(way[leisure=stadium];relation[leisure=stadium];way[leisure=pitch][sport~"soccer|rugby"];);out geom qt;');
    const pitches = all.filter((e) => e.tags.leisure === 'pitch').map(outline).filter((l) => l.length > 3).map(rectangle).filter((r) => r.l > 42 && r.l < 75 && r.w > 25 && r.w < 50);
    const done = new Set();
    for (const e of all) {
      if (e.tags.leisure !== 'stadium') continue;
      const line = outline(e);
      for (const r of pitches) {
        const key = `${Math.round(r.x / 20)} ${Math.round(r.y / 20)}`;
        if (done.has(key) || !within([r.x, r.y], line)) continue;
        done.add(key);
        flood(r, true);
        force(r.x, r.y, 7);
        const great = /Camp Nou|Lluís Companys|RCDE/.test(e.tags.name ?? '');
        console.log(`  ${great ? 'great stadium' : 'ground'}: ${e.tags.name ?? '?'}, pitch ${Math.round(r.l * 2)} × ${Math.round(r.w * 2)} m`);
        const c = Math.cos(r.a), s = Math.sin(r.a), put = (u, v, kind) => force(r.x + u * c - v * s, r.y + u * s + v * c, kind);
        // Great ones have a ring of lights under the edge of the roof; the others, masts along both sides.
        if (great) for (let i = 0; i < 52; i++) put(Math.cos((i / 26) * Math.PI) * (r.l + 44), Math.sin((i / 26) * Math.PI) * (r.w + 46), /Camp Nou/.test(e.tags.name) ? 5 : 6); // the others are lower
        else for (const u of [-0.8, 0, 0.8]) for (const v of [-1, 1]) for (const d of [-2, 2]) put(u * r.l + d, v * (r.w + 7), 6);
      }
    }
  }
  // ---- Main roads ----
  const lines = [];
  for (const { tags, geometry } of ways.values()) {
    if (!geometry || !tags.highway || !/^(motorway|trunk|primary|secondary|tertiary)/.test(tags.highway)) continue;
    if (!rural && /tertiary|_link/.test(tags.highway)) continue;
    const all = geometry.map((g) => utm(g.lat, g.lon)).map(([x, y]) => [x - E0, y - N0]);
    const line = simpler(all, 2).filter(([x, y]) => x >= 0 && y >= 0 && x <= 2 * half && y <= 2 * half);
    if (line.length < 2 || (!rural && Math.hypot(line[0][0] - half, line[0][1] - half) > 9000)) continue;
    const kind = /motorway|trunk/.test(tags.highway) ? 2 : rural ? 0 : 1, oneway = tags.oneway === 'yes' || tags.junction === 'roundabout' || /^motorway/.test(tags.highway) ? 4 : 0;
    for (let i = 0; i < line.length - 1; i += 254) lines.push([kind + oneway, line.slice(i, i + 255)]);
  }
  const roads = Buffer.alloc(4 + lines.reduce((sum, [, l]) => sum + 2 + 4 * l.length, 0));
  let to = roads.writeInt32LE(lines.length, 0);
  for (const [kind, line] of lines) {
    to = roads.writeUInt8(line.length, roads.writeUInt8(kind, to));
    for (const [x, y] of line) to = roads.writeUInt16LE(Math.round(y / STEP), roads.writeUInt16LE(Math.round(x / STEP), to));
  }
  writeFileSync(join(out, `${place}-roads.bin`), roads);
  console.log(`${place}: ${lines.length} main roads, ${Math.round(roads.length / 1024)} kB`);

  let seed = 7;
  const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let i = lamps.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [lamps[i], lamps[j]] = [lamps[j], lamps[i]];
  }
  const file = Buffer.concat([Buffer.from(new Int32Array([E0, N0, lamps.length]).buffer), Buffer.from(new Uint16Array(lamps.map((l) => l[0])).buffer), Buffer.from(new Uint16Array(lamps.map((l) => l[1])).buffer), Buffer.from(new Uint8Array(lamps.map((l) => l[2])))]);
  writeFileSync(join(out, `${place}.bin`), file);
  console.log(`${place}: ${streets} lamps in streets, ${lamps.length - streets} at houses and floodlit places, ${Math.round(file.length / 1024)} kB`);
}
writeFileSync(made, `// Made by scripts/build-lamps.mjs from OpenStreetMap (ODbL): what is floodlit at night. E and N (UTM 31N, m), half the
// length and the width, direction of the long side, 1 = the pitch of a stadium, 0 = a building.
export const FLOODLIT: Record<string, number[][]> = ${JSON.stringify(floodlit).replaceAll('],[', '],\n  [')};
`);
