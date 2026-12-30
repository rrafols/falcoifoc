#!/usr/bin/env node
// Bakes a second level of ICGC's tilesets for Barcelona, Tarragona and Girona into public/cities/, around the battles.
//
// flightsim/scripts/build-cities.mjs inlines the first level of external tilesets. What is left are
// thousands of small JSON files with, usually, one mesh of interest in each: a session fetched about
// 1,400 of them. Here those near the battles are inlined too, and meshes with nothing in them
// (bounding sphere of radius 0) are left out. Further away, and for the finest levels, the game
// still fetches ICGC's own files.
//
//   node scripts/build-city-index.mjs [output folder [towns…]]    all of them if none is given
import fs from 'node:fs/promises';
import path from 'node:path';

const HERE = path.dirname(new URL(import.meta.url).pathname);
const FROM = path.join(HERE, '..', '..', '..', 'flightsim', 'public', 'cities');
const OUT = process.argv[2] ?? path.join(HERE, '..', 'public', 'cities');
/** Centres of the battles over a city (src/arcade.ts), and how far round them to inline (m). */
const CENTRES = [[41.376, 2.194], [41.386, 2.18], [41.108, 1.256], [41.985, 2.82]];
/** Towns to take, by how their names begin in the flight simulator's index, and their names here. */
const TOWNS = { 'barcelona-': null, '2015504_tarragona': 'tarragona', '2014506_girona': 'girona' };
const RADIUS = { tarragona: 1200, other: 5000 };
const CONCURRENCY = 6;

function ecef([lat, lon]) {
  const a = 6378137, e2 = 0.00669438002290, p = (lat * Math.PI) / 180, l = (lon * Math.PI) / 180, h = 50;
  const n = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2);
  return [(n + h) * Math.cos(p) * Math.cos(l), (n + h) * Math.cos(p) * Math.sin(l), (n * (1 - e2) + h) * Math.sin(p)];
}
const centres = CENTRES.map(ecef);
const isNear = ([x, y, z, r], town) => centres.some((c) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r < (RADIUS[town.id] ?? RADIUS.other));

async function getJson(url, tries = 4) {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (err) {
      if (i >= tries) throw new Error(`${url}: ${err.message}`);
      await new Promise((r) => setTimeout(r, 500 * 2 ** i));
    }
  }
}

let empty = 0;
/**
 * Short URIs (barcelona-4/Data/…: src/cities.ts knows which server they are on), no empty meshes,
 * and spheres to 0.1 m (never smaller than they were).
 */
function tidy(node, base, town) {
  const s = node.boundingVolume.sphere;
  if (node.content) {
    const uri = new URL(node.content.uri ?? node.content.url, base).href;
    if (s?.[3] === 0 && uri.endsWith('.b3dm')) {
      delete node.content;
      empty++;
    } else {
      if (!uri.startsWith(town.dir)) throw new Error(`${uri} is not under ${town.dir}`);
      node.content = { uri: `${town.id}/${uri.slice(town.dir.length)}` };
    }
  }
  if (s) node.boundingVolume.sphere = [...s.slice(0, 3).map((v) => +v.toFixed(1)), s[3] && +(s[3] + 0.15).toFixed(1)];
  for (const c of node.children ?? []) tidy(c, base, town);
}

/**
 * Puts the root of an external tileset in the place of the tile that referred to it. As a child of an
 * empty tile it would not do: the library always looks inside a reference, but stops at an empty tile
 * whose error is small enough, and shows a hole.
 */
function replace(node, root) {
  if (node.children?.length) throw new Error('a reference with children of its own');
  delete node.content;
  Object.assign(node, root);
}
/** The same for the first level, which flightsim's script left as children of empty tiles. */
function collapse(node) {
  while (!node.content && node.children?.length === 1) {
    const [root] = node.children;
    delete node.children;
    replace(node, root);
  }
  for (const c of node.children ?? []) collapse(c);
}

const index = JSON.parse(await fs.readFile(path.join(FROM, 'index.json'), 'utf8')).flatMap((t) => {
  const key = Object.keys(TOWNS).find((k) => t.id.startsWith(k));
  return key ? [{ ...t, file: undefined, id: TOWNS[key] ?? t.id, name: t.name ?? TOWNS[key][0].toUpperCase() + TOWNS[key].slice(1), tileset: `cities/${TOWNS[key] ?? t.id}.json`, from: t.tileset.split('/').pop() }] : [];
}).filter((t) => process.argv.length < 4 || process.argv.slice(3).includes(t.id));
await fs.mkdir(OUT, { recursive: true });
for (const town of index) {
  const json = JSON.parse(await fs.readFile(path.join(FROM, town.from), 'utf8'));
  town.dir = new URL('.', town.source).href;
  const external = [];
  collapse(json.root);
  const walk = (node) => {
    if (node.content?.uri?.endsWith('.json') && isNear(node.boundingVolume.sphere, town)) external.push(node);
    for (const c of node.children ?? []) walk(c);
  };
  walk(json.root);
  let next = 0;
  const inlined = [];
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < external.length) {
      const node = external[next++], url = node.content.uri; // absolute: tidied afterwards
      const { root } = await getJson(url);
      tidy(root, url, town);
      inlined.push([node, root]);
    }
  }));
  tidy(json.root, town.source, town);
  for (const [node, root] of inlined) replace(node, root);
  const text = JSON.stringify(json);
  await fs.writeFile(path.join(OUT, `${town.id}.json`), text);
  console.log(`${town.id}  ${external.length} inlined  ${(text.length / 1024).toFixed(0)} KB`);
}
// The towns that are not made again stay as they were.
const before = await fs.readFile(path.join(OUT, 'index.json'), 'utf8').then(JSON.parse, () => []);
await fs.writeFile(path.join(OUT, 'index.json'), JSON.stringify([...before.filter((t) => !index.some((n) => n.id === t.id)), ...index.map(({ dir, from, ...t }) => t)], null, 1));
console.log(`${empty} empty meshes left out → ${OUT}`);
