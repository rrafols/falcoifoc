// Where the lights of Catalonia are at night (public/lamps/), from OpenStreetMap: lamps along the streets, floodlit
// stadiums, churches and castles, runways, lighthouses, wind turbines and masts. OpenStreetMap says where the
// streets are and seldom where each lamp is: those are put along them at regular distances, next to buildings.
//   node scripts/build-lamps.mjs <folder>     needs GDAL (ogr2ogr); downloads the map (280 MB) if it isn't there
// lamps/<x>_<y>.bin, squares of SIZE m (UTM 31N): one uint32 per light, x + y * 2^14 + kind * 2^28, in m from the
// corner, in random order: any first part is a sample. Those that are few and seen from afar come first.
// lamps/far.bin: these and 1/SAMPLE of the others, of all squares, for what is far away. lamps/index.json: how many
// there are in each square, and how many of them in far.bin. lamps/floodlit.json: [E, N, half length, half width,
// direction of the long side, 1 = pitch of a stadium, 0 = building, then outlines: of the building, or of the stands; x, y, x, y… in dm from E, N]. lamps/turbines.bin: E, N of each wind turbine (int32).
import { execFile } from 'node:child_process';
import { createReadStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const SIZE = 16384, SAMPLE = 8;
const folder = process.argv[2];
if (!folder) throw new Error('Which folder? node scripts/build-lamps.mjs <folder>');
/** As in src/lamps.ts. */
const K = { street: 0, avenue: 1, motorway: 2, house: 3, wall: 4, roof: 5, mast: 6, stadium: 7, glow: 8, runway: 9, end: 10, taxiway: 11, turbine: 12, tower: 13, tall: 14, lighthouse: 15 };

/** UTM zone 31N, enough terms for a few centimetres. */
const f = 1 / 298.257222101, e = Math.sqrt(f * (2 - f)), n = f / (2 - f), A = (6378137 / (1 + n)) * (1 + n ** 2 / 4 + n ** 4 / 64);
const al = [n / 2 - (2 / 3) * n ** 2 + (5 / 16) * n ** 3, (13 / 48) * n ** 2 - (3 / 5) * n ** 3, (61 / 240) * n ** 3];
function utm([lon, lat]) {
  const s = Math.sin((lat * Math.PI) / 180), t = Math.sinh(Math.atanh(s) - e * Math.atanh(e * s)), l = ((lon - 3) * Math.PI) / 180;
  const xi = Math.atan2(t, Math.cos(l)), eta = Math.atanh(Math.sin(l) / Math.sqrt(1 + t * t));
  let E = eta, N = xi;
  al.forEach((k, i) => {
    E += k * Math.cos(2 * (i + 1) * xi) * Math.sinh(2 * (i + 1) * eta);
    N += k * Math.sin(2 * (i + 1) * xi) * Math.cosh(2 * (i + 1) * eta);
  });
  return [500000 + 0.9996 * A * E, 0.9996 * A * N];
}

// ---- What is needed from the map ----
const pbf = join(folder, 'cataluna.osm.pbf');
if (!existsSync(pbf)) {
  const res = await fetch('https://download.geofabrik.de/europe/spain/cataluna/cataluna-latest.osm.pbf', { headers: { 'User-Agent': 'street-lamp-bake/1.0' } });
  if (!res.ok) throw new Error(`Geofabrik: ${res.status}`);
  writeFileSync(pbf, Buffer.from(await res.arrayBuffer()));
}
const WANTED = {
  streets: ['lines', `highway IS NOT NULL OR other_tags LIKE '%"aeroway"%'`],
  // Not in one go: GDAL 3.13 leaves some out, Camp Nou among them, if the conditions are joined with OR.
  buildings: ['multipolygons', 'building IS NOT NULL'],
  grounds: ['multipolygons', `leisure IN ('stadium','pitch')`],
  historic: ['multipolygons', 'historic IS NOT NULL'],
  spots: ['points', `man_made IS NOT NULL OR other_tags LIKE '%"generator:source"=>"wind"%'`],
};
await Promise.all(Object.entries(WANTED).map(async ([name, [layer, where]]) => {
  const file = join(folder, `${name}.geojsonl`);
  if (!existsSync(file)) await promisify(execFile)('ogr2ogr', ['-f', 'GeoJSONSeq', '-lco', 'COORDINATE_PRECISION=6', '-skipfailures', file, pbf, layer, '-where', where], { maxBuffer: 1e9 });
}));
async function* read(name, seen = new Set()) {
  for await (const line of createInterface({ input: createReadStream(join(folder, `${name}.geojsonl`)) })) {
    if (!line) continue;
    const { properties: p, geometry } = JSON.parse(line), id = p.osm_id ?? `w${p.osm_way_id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const [, k, v] of (p.other_tags ?? '').matchAll(/"([^"]+)"=>"([^"]*)"/g)) p[k] ??= v;
    yield [p, geometry];
  }
}

// ---- Shapes ----
/** The smallest rectangle round a line: centre, half length, half width and direction of the long side. */
function rectangle(line) {
  let best = null;
  for (let i = 1; i < line.length; i++) {
    const a = Math.atan2(line[i][1] - line[i - 1][1], line[i][0] - line[i - 1][0]), c = Math.cos(a), s = Math.sin(a), [ox, oy] = line[0];
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, y] of line) {
      const u = (x - ox) * c + (y - oy) * s, v = (y - oy) * c - (x - ox) * s;
      u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v);
    }
    const l = (u1 - u0) / 2, w = (v1 - v0) / 2;
    if (best && l * w >= best.l * best.w) continue;
    const mu = (u0 + u1) / 2, mv = (v0 + v1) / 2, at = { x: ox + mu * c - mv * s, y: oy + mu * s + mv * c };
    best = l >= w ? { ...at, l, w, a } : { ...at, l: w, w: l, a: a + Math.PI / 2 };
  }
  return best;
}
const length = (line) => line.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - line[i][0], y - line[i][1]), 0);
const area = (line) => Math.abs(line.reduce((sum, [x, y], i) => sum + x * line[(i + 1) % line.length][1] - line[(i + 1) % line.length][0] * y, 0)) / 2;
/** Without the corners that hardly stand out, m. */
function simple(line, off = 0.6) {
  const [ax, ay] = line[0], [bx, by] = line[line.length - 1], l = Math.hypot(bx - ax, by - ay);
  let far = 0, at = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const [x, y] = line[i], d = l > 0.01 ? Math.abs((x - ax) * (by - ay) - (y - ay) * (bx - ax)) / l : Math.hypot(x - ax, y - ay);
    if (d > far) (far = d), (at = i);
  }
  return far > off ? [...simple(line.slice(0, at + 1), off).slice(0, -1), ...simple(line.slice(at), off)] : [line[0], line[line.length - 1]];
}
const within = ([x, y], line) => line.reduce((c, [ax, ay], i) => {
  const [bx, by] = line[(i + 1) % line.length];
  return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !c : c;
}, false);

// ---- Lights ----
const squares = new Map(), taken = new Set(), floodlit = [];
const key = (x, y, size) => Math.floor(x / size) * 1e6 + Math.floor(y / size);
function force(x, y, kind) {
  const name = `${Math.floor(x / SIZE)}_${Math.floor(y / SIZE)}`;
  if (!squares.has(name)) squares.set(name, []);
  squares.get(name).push((Math.floor(x % SIZE) + Math.floor(y % SIZE) * 2 ** 14 + kind * 2 ** 28) >>> 0);
}
/** Both carriageways of an avenue are separate lines, and crossings have several: one lamp in every 11 m. */
function add(x, y, kind) {
  const cell = key(x, y, 11);
  if (taken.has(cell)) return;
  taken.add(cell);
  force(x, y, kind);
}
/** Nobody has a light on in these. */
const DARK = /^(ruins|barn|shed|greenhouse|farm_auxiliary|roof|hut|garage|garages|stable|cowshed|sty|carport|transformer_tower|collapsed|construction|bunker|silo|storage_tank|service)$/;
const GREAT = /Camp Nou|Lluís Companys|RCDE|Stage Front|Montilivi|Costa Daurada/;
/** Seen from far away, all of them. */
const FEW = [K.stadium, K.turbine, K.tower, K.tall, K.lighthouse];
const homes = new Map(), stadiums = [], pitches = [], monuments = [], stands = [];
async function* areas() {
  const seen = new Set();
  for (const name of ['buildings', 'grounds', 'historic']) yield* read(name, seen);
}
for await (const [p, { type, coordinates }] of areas()) {
  const line = (type === 'Polygon' ? coordinates[0] : coordinates[0]?.[0])?.map(utm);
  if (!line || line.length < 4) continue;
  if (p.building && !DARK.test(p.building)) {
    const x = line.reduce((s, q) => s + q[0], 0) / line.length, y = line.reduce((s, q) => s + q[1], 0) / line.length, k = key(x, y, 50);
    if (!homes.has(k)) homes.set(k, []);
    homes.get(k).push([x, y]);
  }
  if (/^(stadium|grandstand|stands|bleachers)$/.test(p.building ?? '')) stands.push(line);
  if (p.leisure === 'stadium') stadiums.push([p, line]);
  else if (p.leisure === 'pitch' && /soccer|rugby/.test(p.sport ?? '')) {
    const r = rectangle(line);
    if (r.l > 42 && r.l < 75 && r.w > 22 && r.w < 50) pitches.push([p, r]);
  } else if (!/ruins/.test(`${p.ruins} ${p.building} ${p.historic}`) && p.ruins !== 'yes' && (/^(church|cathedral|basilica|monastery|castle)$/.test(p.building ?? '') || (p.building && (/^(castle|monastery|church)$/.test(p.historic ?? '') || (p.amenity === 'place_of_worship' && p.building !== 'chapel'))))) {
    const r = rectangle(line);
    if (r.l > 11 && r.l < 130 && r.w > 4) monuments.push([line, r, area(line) * (/^(cathedral|basilica|monastery|castle)$/.test(p.building) || /catedral|basílica|castell|monestir/i.test(p.name ?? '') ? 4 : 1)]);
  }
}
const near = (x, y, reach) => {
  let count = 0;
  const steps = Math.ceil(reach / 50);
  for (let i = -steps; i <= steps; i++) for (let j = -steps; j <= steps; j++) for (const [hx, hy] of homes.get(key(x + i * 50, y + j * 50, 50)) ?? []) if (Math.hypot(hx - x, hy - y) < reach) count++;
  return count;
};

// Streets. Fast roads are lit only where they go through towns.
const ROADS = { motorway: K.motorway, trunk: K.motorway, primary: K.avenue, secondary: K.avenue, tertiary: K.avenue, residential: K.street, living_street: K.street, unclassified: K.street, road: K.street, service: K.street, pedestrian: K.house };
const EVERY = [27, 25, 34, 22], ASIDE = [3.2, 6.5, 8, 2.5];
const runways = [];
let metres = 0;
for await (const [p, { type, coordinates }] of read('streets')) {
  if (type !== 'LineString') continue;
  if (p.aeroway === 'runway' || p.aeroway === 'taxiway') { runways.push([p, coordinates.map(utm)]); continue; }
  const kind = ROADS[(p.highway ?? '').replace('_link', '')];
  if (kind === undefined || p.lit === 'no' || p.tunnel === 'yes' || p.tunnel === 'building_passage') continue;
  if (p.highway === 'service' && p.lit !== 'yes') continue;
  const line = coordinates.map(utm), every = EVERY[kind];
  let left = every / 2, side = 1;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], dx = line[i][0] - ax, dy = line[i][1] - ay, long = Math.hypot(dx, dy);
    for (; left < long; left += every) {
      side = -side;
      const x = ax + (dx * left - dy * ASIDE[kind] * side) / long, y = ay + (dy * left + dx * ASIDE[kind] * side) / long;
      if (p.lit !== 'yes' && (kind === K.motorway ? near(x, y, 150) < 8 : !near(x, y, 45))) continue;
      add(x, y, kind);
      metres += every;
    }
    left -= long;
  }
}
// One light for each group of houses that no street reaches.
for (const list of homes.values()) {
  const [x, y] = list[0];
  let lit = false;
  for (let i = -4; i <= 4 && !lit; i++) for (let j = -4; j <= 4 && !lit; j++) lit = taken.has(key(x + i * 11, y + j * 11, 11));
  if (!lit) add(x + 6, y - 6, K.house);
}
// Stadiums: the grounds with a stand round them, and pitches known to have lights.
// Great ones may be being rebuilt, and have no pitch on the map.
for (const [p, line] of stadiums) {
  const r = rectangle(line);
  p.great = GREAT.test(p.name ?? '') && r.l > 88;
  if (p.great && !pitches.some(([, q]) => within([q.x, q.y], line))) pitches.push([{}, { ...r, l: 52.5, w: 34 }]);
}
const flood = (r, stadium, outlines) => floodlit.push([...[r.x, r.y, r.l, r.w, r.a, stadium].map((v, i) => +v.toFixed(i === 4 ? 3 : 1)), ...outlines.map((line) => simple(line).flatMap(([x, y]) => [Math.round((x - +r.x.toFixed(1)) * 10), Math.round((y - +r.y.toFixed(1)) * 10)]))]);
const played = new Set();
for (const [p, r] of pitches) {
  const ground = stadiums.find(([, line]) => Math.hypot(line[0][0] - r.x, line[0][1] - r.y) < 500 && within([r.x, r.y], line)), at = key(r.x, r.y, 40);
  if ((!ground && p.lit !== 'yes') || played.has(at)) continue;
  played.add(at);
  // Its stands: what is built round it or beside it; or else the ground itself, if it is no more than that.
  const c0 = Math.cos(r.a), s0 = Math.sin(r.a), off = ([x, y]) => Math.hypot(Math.max(0, Math.abs((x - r.x) * c0 + (y - r.y) * s0) - r.l), Math.max(0, Math.abs((y - r.y) * c0 - (x - r.x) * s0) - r.w));
  let round = stands.filter((line) => Math.hypot(line[0][0] - r.x, line[0][1] - r.y) < 320 && line.every((q) => off(q) < 130) && (within([r.x, r.y], line) || line.some((q) => off(q) < 25)));
  if (!round.length && ground && area(ground[1]) < r.l * r.w * 4 * 4.5) round = [ground[1]];
  flood(r, 1, round);
  const name = ground?.[0].name ?? '', great = !!ground?.[0].great, c = Math.cos(r.a), s = Math.sin(r.a), put = (u, v, kind) => force(r.x + u * c - v * s, r.y + u * s + v * c, kind);
  if (great) force(r.x, r.y, K.stadium);
  const bowl = round.filter((line) => within([r.x, r.y], line)).sort((p, q) => area(q) - area(p))[0];
  if (great && bowl) {
    // On the edge of the roof, all along.
    const all = length(bowl), every = all / 56;
    let left = 0;
    for (let i = 1; i < bowl.length; i++) {
      const [ax, ay] = bowl[i - 1], dx = bowl[i][0] - ax, dy = bowl[i][1] - ay, l = Math.hypot(dx, dy);
      for (; left < l; left += every) force(r.x + (ax + (dx * left) / l - r.x) * 0.86, r.y + (ay + (dy * left) / l - r.y) * 0.86, /Camp Nou/.test(name) ? K.roof : K.mast);
      left -= l;
    }
  } else if (great) for (let i = 0; i < 52; i++) put(Math.cos((i / 26) * Math.PI) * (r.l + 40), Math.sin((i / 26) * Math.PI) * (r.w + 42), /Camp Nou/.test(name) ? K.roof : K.mast);
  else for (const u of [-0.8, 0, 0.8]) for (const v of [-1, 1]) for (const d of [-2, 2]) put(u * r.l + d, v * (r.w + 7), K.mast);
  if (great) console.log(`  great stadium: ${name}, ${round.length} outlines${bowl ? ', one all round' : ''}`);
}
// Where many stand together, only the most important ones.
const chosen = [];
for (const m of monuments.sort((p, q) => q[2] - p[2])) if (!chosen.some(([, r]) => Math.hypot(r.x - m[1].x, r.y - m[1].y) < 130)) chosen.push(m);
for (const [line, r] of chosen) {
  flood(r, 0, [line]);
  if (r.l > 35) force(r.x, r.y, K.glow);
  let left = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], dx = line[i][0] - ax, dy = line[i][1] - ay, long = Math.hypot(dx, dy);
    for (; left < long; left += 13) force(ax + (dx * left) / long, ay + (dy * left) / long, K.wall);
    left -= long;
  }
}
// Airports: runways of 900 m or more, lights on both sides, and across the ends; the others are only used by day.
const long = runways.filter(([p, line]) => p.aeroway === 'runway' && length(line) > 900 && !/grass|dirt|earth|ground|unpaved|gravel/.test(p.surface ?? '') && !/abandoned|disused/.test(Object.keys(p).join()));
for (const [p, line] of runways) {
  const isRunway = p.aeroway === 'runway';
  if (isRunway ? !long.some(([, l]) => l === line) : !long.some(([, l]) => Math.hypot(l[0][0] - line[0][0], l[0][1] - line[0][1]) < 4500)) continue;
  const half = isRunway ? (parseFloat(p.width) || 45) / 2 + 1.5 : 11, every = isRunway ? 60 : 45;
  let left = 0;
  for (let i = 1; i < line.length; i++) {
    const [ax, ay] = line[i - 1], dx = line[i][0] - ax, dy = line[i][1] - ay, l = Math.hypot(dx, dy);
    for (; left < l; left += every) for (const side of [-1, 1]) force(ax + (dx * left - dy * half * side) / l, ay + (dy * left + dx * half * side) / l, isRunway ? K.runway : K.taxiway);
    left -= l;
    if (isRunway) for (const [on, x, y] of [[i === 1, ax, ay], [i === line.length - 1, ...line[i]]]) if (on) for (let v = -half; v <= half; v += 4) force(x - (dy * v) / l, y + (dx * v) / l, K.end);
  }
}
// The tower of Collserola, 288 m, isn't a point on the map.
force(...utm([2.1142, 41.4174]), K.tall);
const seen = { turbine: 0, tower: 0, tall: 0, lighthouse: 0 };
for await (const [p, { type, coordinates }] of read('spots')) {
  if (type !== 'Point') continue;
  const high = parseFloat(p.height) || 0;
  const kind = p['generator:source'] === 'wind' ? (high && high < 40 ? null : 'turbine') : p.man_made === 'lighthouse' ? 'lighthouse'
    : /^(mast|tower|communications_tower|chimney)$/.test(p.man_made ?? '') && (p.man_made === 'communications_tower' || high >= 40) ? (high >= 130 ? 'tall' : 'tower') : null;
  if (!kind) continue;
  force(...utm(coordinates), K[kind]);
  seen[kind]++;
}

// ---- Files ----
const out = fileURLToPath(new URL('../public/lamps/', import.meta.url));
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
let seed = 7, total = 0, biggest = 0;
const random = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const index = {}, far = [], turbines = [];
for (const [name, list] of [...squares].sort()) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  list.sort((a, b) => +FEW.includes(b >>> 28) - +FEW.includes(a >>> 28));
  const few = list.filter((l) => FEW.includes(l >>> 28)).length, some = few + Math.ceil((list.length - few) / SAMPLE);
  index[name] = [list.length, some];
  total += list.length;
  biggest = Math.max(biggest, list.length);
  far.push(...list.slice(0, some));
  const [x0, y0] = name.split('_').map((v) => v * SIZE);
  for (const l of list) if (l >>> 28 === K.turbine) turbines.push(x0 + (l & 16383), y0 + ((l >>> 14) & 16383));
  writeFileSync(join(out, `${name}.bin`), Buffer.from(Uint32Array.from(list).buffer));
}
writeFileSync(join(out, 'far.bin'), Buffer.from(Uint32Array.from(far).buffer));
writeFileSync(join(out, 'turbines.bin'), Buffer.from(Int32Array.from(turbines).buffer));
writeFileSync(join(out, 'index.json'), JSON.stringify(index));
writeFileSync(join(out, 'floodlit.json'), `[${floodlit.map((x) => JSON.stringify(x)).join(',\n')}]\n`);
console.log(`${total} lights in ${squares.size} squares (the biggest ${biggest}), ${Math.round((total * 4) / 1e5) / 10} MB; ${Math.round(metres / 1000)} km of lit streets`);
console.log(`floodlit: ${played.size} grounds, ${chosen.length} of ${monuments.length} churches and castles; ${long.length} runways;`, seen);
