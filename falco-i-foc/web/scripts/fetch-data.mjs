#!/usr/bin/env node
// Downloads what the battles ask other servers for (photos, heights and 3D cities) into local-data/, for `npm run dev:local` and
// `npm run dev:offline`. It stops and goes on where it was; what is there isn't asked for again.
//
//   npm run fetch-data                      every place that the menus lead to
//   npm run fetch-data -- barcelona nuria   those whose battle has that in its name (`id` in src/arcade.ts and src/battles.ts: the
//                                           menus don't lead to the latter, so they have to be named)
//   npm run fetch-data -- --count           only how much is missing
//
// It works out what a player can come to see from anywhere in the area of each battle, by the rules of src/terrain/terrain.ts,
// src/cities.ts and setDetail() in src/main.ts: if those change, change them here. Photo mode can come closer than that.
// The servers are public and free: this asks for no more at once than a browser does, and stops if one says that it is too much.
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';
import { FOLDER, download, has, load } from '../../../scripts/local-data.mjs';
import { open } from '../trailer/chrome.mjs';

const args = process.argv.slice(2), onlyCount = args.includes('--count'), names = args.filter((a) => !a.startsWith('--'));
const root = path.join(import.meta.dirname, '..');
// Some modules look at the page when they load (as in ios/scripts/export-data.mjs).
const nothing = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'length' ? 0 : k === Symbol.iterator ? () => [][Symbol.iterator]() : nothing), apply: () => nothing, construct: () => nothing, set: () => true });
for (const k of ['document', 'window', 'localStorage', 'location', 'matchMedia', 'addEventListener', 'screen']) if (!(k in globalThis) || k === 'localStorage') Object.defineProperty(globalThis, k, { value: k === 'localStorage' ? { getItem: () => null, setItem() {} } : nothing, configurable: true });

const vite = await createServer({ root, configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const { ARENAS, HISTORIC, QUICK, CAMPAIGN } = await vite.ssrLoadModule('/src/arcade.ts'), { BATTLES } = await vite.ssrLoadModule('/src/battles.ts');
const { setZone, toUTM, ecefToGeodetic, tileLat, tileLon, lonToTileX, latToTileY } = await vite.ssrLoadModule('/src/geo.ts');
await vite.close();

// ---------- The places ----------
const MARGIN = 600; // m that an aircraft may go beyond the edge
const places = new Map();
for (const b of [...ARENAS, ...HISTORIC, ...QUICK, ...CAMPAIGN, ...(names.length ? BATTLES : [])]) {
  if (names.length && !names.some((n) => b.id.includes(n))) continue;
  const old = !b.arcade || !!b.arcade.old, radius = (b.arcade?.radius ?? 7000) + MARGIN, key = `${b.centre} ${old}`, p = places.get(key);
  if (p) (p.radius = Math.max(p.radius, radius)), (p.city ||= !!b.arcade?.city), p.ids.push(b.id);
  else places.set(key, { ids: [b.id], centre: b.centre, zone: b.zone, old, close: !!b.arcade && !old, radius, city: !!b.arcade?.city });
}
if (!places.size) throw new Error(`no battle is called ${names.join(' or ')}`);

// ---------- Downloading ----------
const wanted = new Map(); // address → what it is
const detail = new Map(); // of each piece of a city: metres of error
const want = (url, what, error) => {
  wanted.set(url, what);
  if (error !== undefined) detail.set(url, error);
};
const AT_ONCE = 6;
/** Runs `job` on each, a few at a time for each server. */
async function each(urls, job) {
  const by = Map.groupBy(urls, (u) => new URL(u).host);
  await Promise.all([...by.values()].flatMap((list) => {
    let i = 0;
    return Array.from({ length: AT_ONCE }, async () => { while (i < list.length) await job(list[i++]); });
  }));
}
const failed = [], sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let refused = null;
async function get(url, how = load) {
  for (let turn = 0; !refused; turn++) {
    try {
      return await how(url);
    } catch (err) {
      if (err.status === 403 || err.status === 429) refused = err;
      else if (turn < 3) await sleep(1000 * 3 ** turn);
      else return failed.push(err.message), null;
    }
  }
  throw new Error(`${new URL(refused.message.split(' ').pop()).host} asks for less (${refused.message}). What has been downloaded is kept: go on another day.`);
}

// ---------- Ground: src/terrain ----------
const ROOT_Z = 7, LOD = 3.3 /* 3.2, and a little more */, STEEP = 0.22 * 0.85, SEA = 15, HALF = 20037508.342789244;
const MAPTERHORN = 'https://tiles.mapterhorn.com', ICGC = 'https://tilemaps.icgc.cat/tileserver/tileserver.php/terreny-5m-30m-rgb-extent';
const HISTORIC_PHOTO = 'https://www.ign.es/wms/pnoa-historico?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=AMS_1956-1957&STYLES=&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg';
const MODERN_PHOTO = 'https://www.ign.es/wmts/pnoa-ma?layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image/jpeg';
const MAP = ['https://www.ign.es/wms/pnoa-historico?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=AMS_1956-1957', 'https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage']
  .map((a) => `${a}&STYLES=&CRS=EPSG:3857&WIDTH=1024&HEIGHT=1024&FORMAT=image/jpeg`);
/** Where ICGC's heights replace false peaks: PATCHES in src/terrain/patches.ts. */
const PATCHES = [[42.3583, 2.0695], [42.3565, 2.0605], [42.3596, 2.0838], [42.3771, 2.1073], [42.379, 2.1239], [42.414, 2.2137], [42.4829, 1.7904], [41.4517, 1.6241], [41.4483, 1.619]];

const photo = (z, x, y) => `${MODERN_PHOTO}&TileMatrix=${z}&TileCol=${x}&TileRow=${y}`;
function oldPhoto(z, x, y) {
  const size = (2 * HALF) / 2 ** z;
  return `${HISTORIC_PHOTO}&BBOX=${[-HALF + x * size, HALF - (y + 1) * size, -HALF + (x + 1) * size, HALF - y * size].join(',')}`;
}

let chrome = null;
/** Lowest and highest point of each of the 8 × 8 parts of an elevation tile. Chrome reads the pictures. */
async function relief(body) {
  chrome ??= open('about:blank', { profile: path.join(tmpdir(), `fetch-data-${process.pid}`), port: 9795, log: false });
  return (await chrome).run(`const bmp = await createImageBitmap(await (await fetch('data:image/webp;base64,${body.toString('base64')}')).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const c = new OffscreenCanvas(512, 512).getContext('2d'); c.drawImage(bmp, 0, 0); const p = c.getImageData(0, 0, 512, 512).data, out = Array.from({ length: 64 }, () => [1e9, -1e9]);
    for (let i = 0; i < 512 * 512; i++) { const h = Math.max(0, p[i * 4] * 256 + p[i * 4 + 1] + p[i * 4 + 2] / 256 - 32768), o = out[(i >> 15) * 8 + ((i & 511) >> 6)]; if (h < o[0]) o[0] = h; if (h > o[1]) o[1] = h; }
    return out;`);
}
const reliefs = new Map();
/** Lowest and highest point of a tile, z 15 to 18. */
async function range(z, x, y) {
  for (let q = 15; q >= 12; q--) {
    const s = z - q, key = `${q}/${x >> s}/${y >> s}`;
    if (!reliefs.has(key)) reliefs.set(key, get(`${MAPTERHORN}/${key}.webp`).then((b) => (b?.length ? relief(b) : null)));
    const parts = await reliefs.get(key);
    if (!parts) continue;
    const n = Math.max(1, 8 >> s), k = 2 ** Math.max(0, s - 3), i0 = Math.floor((x & (2 ** s - 1)) / k) * n, j0 = Math.floor((y & (2 ** s - 1)) / k) * n;
    let low = 1e9, high = -1e9;
    for (let j = j0; j < j0 + n; j++) for (let i = i0; i < i0 + n; i++) (low = Math.min(low, parts[j * 8 + i][0])), (high = Math.max(high, parts[j * 8 + i][1]));
    return [low, high];
  }
  return [0, 1e4];
}

async function ground(p) {
  const [lat0, lon0] = p.centre, cos = Math.cos((lat0 * Math.PI) / 180), quads = new Set();
  const size = (z) => (40075017 * cos) / 2 ** z;
  /** From the edge of the area to the tile, m on the map. */
  const away = (z, x, y) => {
    const west = (tileLon(x, z) - lon0) * 111320 * cos, east = (tileLon(x + 1, z) - lon0) * 111320 * cos, north = (tileLat(y, z) - lat0) * 111200, south = (tileLat(y + 1, z) - lat0) * 111200;
    return Math.max(0, Math.hypot(Math.max(west, 0, -east), Math.max(south, 0, -north)) - p.radius);
  };
  const heights = (z, x, y, top) => {
    const h = Math.min(z, top) - 1, s = z - h, n = 2 ** s, edge = 0.15; // and the neighbours, for the slopes at the edges
    for (const i of [Math.floor(x / n - edge), Math.floor((x + 1) / n + edge)]) for (const j of [Math.floor(y / n - edge), Math.floor((y + 1) / n + edge)]) quads.add(`${h}/${i}/${j}`);
  };
  const visit = async (z, x, y, fine) => {
    want(p.old ? oldPhoto(z, x, y) : photo(z, x, y), p.old ? 'photos of 1956' : 'photos');
    if (p.old) {
      const up = Math.min(3, z - 5);
      want(photo(z - up, x >> up, y >> up), 'photos');
    }
    heights(z, x, y, fine ? 17 : 15);
    if (away(z, x, y) > size(z) * (z < 12 ? 4 : LOD) || z >= 19) return; // far away, a flat map is some km out
    let steep = false;
    if (z >= SEA) {
      const [low, high] = await range(z, x, y);
      if (high < 0.05) return; // the sea
      steep = high - low > size(z) * STEEP;
    }
    if (z >= 17 && !(p.close && fine && steep)) return;
    await Promise.all([0, 1, 2, 3].map((k) => visit(z + 1, x * 2 + (k & 1), y * 2 + (k >> 1), z >= 15 && steep)));
  };
  const jobs = [];
  for (let x = Math.floor(lonToTileX(lon0 - 1.6, ROOT_Z)); x <= Math.floor(lonToTileX(lon0 + 1.6, ROOT_Z)); x++)
    for (let y = Math.floor(latToTileY(lat0 + 1.2, ROOT_Z)); y <= Math.floor(latToTileY(lat0 - 1.2, ROOT_Z)); y++) jobs.push(visit(ROOT_Z, x, y, false));
  await Promise.all(jobs);
  for (const q of quads) want(`${MAPTERHORN}/${q}.webp`, 'heights');
  for (const [lat, lon] of PATCHES) {
    if (Math.hypot((lat - lat0) * 111, (lon - lon0) * 111 * cos) > 130) continue;
    for (let z = ROOT_Z; z <= 14; z++) {
      const x = lonToTileX(lon, z), y = latToTileY(lat, z), r = 0.35 * 2 ** (z - 14) + 0.02;
      for (const i of [Math.floor(x - r), Math.floor(x + r)]) for (const j of [Math.floor(y - r), Math.floor(y + r)]) want(`${ICGC}/${z}/${i}/${j}.png`, 'heights');
    }
  }
  // The map in the corner: loadMap() in src/hud.ts.
  const rad = (d) => d * (Math.PI / 180), x = rad(lon0) * 6378137, y = 6378137 * Math.asinh(Math.tan(rad(lat0))), half = 22000 / 2 / Math.cos(rad(lat0));
  want(`${MAP[p.old ? 0 : 1]}&BBOX=${x - half},${y - half},${x + half},${y + half}`, 'maps');
}

// ---------- 3D cities: src/cities.ts ----------
const REACH = 2000; // m from which 1 m of error can be seen: a high screen, zoomed in
async function city(p) {
  setZone(p.zone);
  const [e0, n0] = toUTM(...p.centre), { readFile } = await import('node:fs/promises');
  const publicFile = async (f) => JSON.parse(await readFile(path.join(root, 'public', f), 'utf8'));
  const away = ([X, Y, Z, r]) => {
    const [lat, lon] = ecefToGeodetic(X, Y, Z), [e, n] = toUTM(lat, lon);
    return Math.max(0, Math.hypot(e - e0, n - n0) - r - p.radius);
  };
  const later = []; // sets of tiles that aren't in our index
  const visit = (t, base) => {
    const uri = t.content?.uri ?? t.content?.url, more = uri && /\.json(\?|$)/.test(uri);
    if (uri) {
      const url = new URL(uri, base).href;
      want(url, '3D cities', more ? 1e3 : t.geometricError);
      if (more) later.push(url);
    }
    if (uri && !more && t.geometricError * REACH < away(t.boundingVolume.sphere)) return;
    for (const k of t.children ?? []) visit(k, base);
  };
  for (const town of await publicFile('cities/index.json')) {
    if (away(town.sphere) > 12_000) continue;
    const from = `https://x/cities/${town.id}/`, to = new URL('.', town.source).href, set = JSON.stringify(await publicFile(town.tileset));
    // As SourcePlugin does: cities/<town>/… in our index is on the server that has them.
    const before = new Set(wanted.keys());
    visit(JSON.parse(set).root, `https://x/${town.tileset}`);
    for (const url of [...wanted.keys()]) if (!before.has(url) && url.startsWith('https://x/')) (wanted.delete(url), want(url.startsWith(from) ? to + url.slice(from.length) : url, '3D cities', detail.get(url)));
    for (let i = 0; i < later.length; i++) if (later[i].startsWith(from)) later[i] = to + later[i].slice(from.length);
  }
  while (later.length) {
    const urls = later.splice(0);
    await each(urls, async (url) => {
      const body = await get(url);
      if (body?.length) visit(JSON.parse(body.toString()).root, url);
    });
  }
}

// ---------- Progress ----------
/** What is done and what is left, in all and of each kind: drawn again in its place in a terminal, a line every 15 s elsewhere. */
function progress(missing) {
  const kinds = new Map(), began = Date.now(), live = process.stdout.isTTY;
  // What was there before counts as done.
  for (const [url, what] of wanted) {
    const k = kinds.get(what) ?? { all: 0, left: 0, got: 0, bytes: 0 };
    k.all++;
    kinds.set(what, k);
  }
  for (const url of missing) kinds.get(wanted.get(url)).left++;
  const gb = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${Math.round(b / 1e6)} MB`), n = (v) => v.toLocaleString('en'), part = (k) => (k.all - k.left) / k.all;
  const bar = (v, width) => '█'.repeat(Math.floor(v * width)).padEnd(width, '░'), percent = (v) => `${(Math.floor(v * 1000) / 10).toFixed(1).padStart(5)}%`;
  /** Files, bytes and minutes of the last minute or so: files get bigger as the detail grows, so what came first says little. */
  const lately = (k) => {
    const now = Date.now(), log = (k.log ??= [[began, 0, 0]]);
    if (now - log.at(-1)[0] > 2000) log.push([now, k.got, k.bytes]);
    while (log.length > 2 && now - log[1][0] > 60_000) log.shift();
    return [k.got - log[0][1], k.bytes - log[0][2], (now - log[0][0]) / 60_000];
  };
  /** Bytes to come: as many files as are left, as big as the last ones. */
  const rest = (k) => { const [files, bytes] = lately(k); return files ? (bytes / files) * k.left : 0; };
  const minutesLeft = (k) => { const [files, , minutes] = lately(k); return files ? (minutes / files) * k.left : 0; };
  let lines = 0;
  const draw = () => {
    const list = [...kinds.entries()], sum = (f) => list.reduce((s, [, k]) => s + f(k), 0);
    const all = { all: sum((k) => k.all), left: sum((k) => k.left) }, got = sum((k) => k.got);
    // Each server goes at its own pace, all at once: the slowest kind says how long.
    const time = got < 50 ? '…' : `${Math.ceil(Math.max(...list.map(([, k]) => minutesLeft(k))))} min`;
    const total = `${bar(part(all), 30)} ${percent(part(all))}   done ${n(all.all - all.left)} of ${n(all.all)} files   left ${n(all.left)}   ${gb(sum((k) => k.bytes))} downloaded, about ${gb(sum(rest))} and ${time} to go${failed.length ? `   ${failed.length} failed` : ''}`;
    if (!live) return console.log(total);
    const rows = [total, ...list.map(([what, k]) => `  ${what.padEnd(16)} ${bar(part(k), 20)} ${percent(part(k))}   ${n(k.all - k.left).padStart(8)} of ${n(k.all).padEnd(8)} left ${n(k.left)}`)].map((r) => r.slice(0, process.stdout.columns - 1));
    process.stdout.write(`${lines ? `\x1b[${lines}A` : ''}${rows.map((r) => `\x1b[2K${r}\n`).join('')}`);
    lines = rows.length;
  };
  draw();
  const timer = setInterval(draw, live ? 500 : 15_000);
  return {
    add(url, bytes) {
      const k = kinds.get(wanted.get(url));
      k.left--, k.got++, (k.bytes += bytes);
    },
    end: () => (clearInterval(timer), draw()),
  };
}

// ---------- Go ----------
const about = () => {
  const by = {};
  for (const [url, what] of wanted) ((by[what] ??= [0, 0])[0]++, has(url) || by[what][1]++);
  return Object.entries(by).map(([what, [all, not]]) => `${what} ${all} (${not} missing)`).join(', ');
};
try {
  for (const p of places.values()) {
    const before = wanted.size;
    await ground(p);
    if (p.city) await city(p);
    console.log(`${p.ids[0]}${p.old ? ' (1956)' : ''}: ${wanted.size - before} files more`);
  }
  console.log(`\nIn all: ${about()}`);
  if (!onlyCount) {
    // The cities from coarse to fine: if it is stopped half-way, there is something of every place.
    const missing = [...wanted.keys()].filter((u) => !has(u)).sort((a, b) => (detail.get(b) ?? 0) - (detail.get(a) ?? 0)), show = progress(missing);
    try {
      await each(missing, async (url) => {
        const body = await get(url, download); // null: it failed
        if (body) show.add(url, body.length);
      });
    } finally {
      show.end();
    }
    console.log(`\nEverything is in ${FOLDER}`);
  }
  if (failed.length) console.log(`${failed.length} could not be downloaded; run it again to try. The first ones:\n${failed.slice(0, 5).join('\n')}`);
} catch (err) {
  console.error(err.message);
  process.exitCode = 1;
} finally {
  if (chrome) await (await chrome).close();
  rmSync(path.join(tmpdir(), `fetch-data-${process.pid}`), { recursive: true, force: true });
}
