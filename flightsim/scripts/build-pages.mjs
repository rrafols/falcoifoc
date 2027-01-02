#!/usr/bin/env node
// Builds the flight sim for GitHub Pages into ../docs/flightsim (docs/ is served from the main branch's /docs folder).
//
// GitHub Pages limits sites to 1 GB and files to 100 MB, so the LiDAR point clouds (GBs) are left
// out: regions keep only their elevation models, and only those small enough to commit.
//
//   npm run build:pages
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.resolve(root, '..', 'docs', 'flightsim');
const MAX_FILE = 50 * 1024 * 1024; // GitHub warns above 50 MB and rejects above 100 MB

const regions = JSON.parse(await fs.readFile(path.join(root, 'public', 'regions', 'regions.json'), 'utf8'));
// The elevation models are made from LiDAR on one computer and aren't in public/ in the repository. Where they are missing
// (as on GitHub), the published ones stay: read them before the build empties the folder.
const published = new Map();
for (const r of regions) published.set(r, await fs.readFile(path.join(out, r.dem.url)).catch(() => null));

await build({
  root,
  base: './', // relative paths: works at https://<user>.github.io/<repo>/ or anywhere else
  publicDir: false, // public/ holds GBs of LiDAR; copy what fits below
  build: { outDir: out, emptyOutDir: true },
});

// 3D city index, towns without one, the lights at night, castles, names and power lines.
for (const dir of ['cities', 'towns', 'lamps', 'castles', 'names.json', 'sights.json', 'history.json', 'power.bin']) await fs.cp(path.join(root, 'public', dir), path.join(out, dir), { recursive: true });

// LiDAR regions: elevation models only (no point clouds), if small enough.
const kept = [];
for (const r of regions) {
  const made = path.join(root, 'public', r.dem.url), old = published.get(r);
  const size = (await fs.stat(made).catch(() => null))?.size ?? old?.length;
  if (!size) {
    console.log(`region ${r.name}: no elevation model built, skipped`);
    continue;
  }
  if (size > MAX_FILE) {
    console.log(`region ${r.name}: elevation model is ${(size / 1e6).toFixed(0)} MB, too big for Pages, skipped`);
    continue;
  }
  await fs.mkdir(path.dirname(path.join(out, r.dem.url)), { recursive: true });
  const to = path.join(out, r.dem.url);
  await fs.copyFile(made, to).catch(() => fs.writeFile(to, old));
  const { copc: _copc, ...rest } = r;
  kept.push(rest);
  console.log(`region ${r.name}: elevation model ${(size / 1e6).toFixed(1)} MB (point cloud left out)`);
}
await fs.mkdir(path.join(out, 'regions'), { recursive: true });
await fs.writeFile(path.join(out, 'regions', 'regions.json'), JSON.stringify(kept, null, 2));

console.log(`GitHub Pages build → ${out}`);
