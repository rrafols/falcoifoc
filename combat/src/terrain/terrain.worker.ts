/// <reference lib="webworker" />
// Builds terrain tile meshes off the main thread, from Mapterhorn's elevation tiles (2 m in Spain)
// with global Terrarium tiles as a fallback.

import { setZone, toUTM, tileLat, tileLon } from '../geo';
import { patch } from './patches';
import { TERRARIUM_MAX_Z, edgeRing, gridVertexCount, skirtDepth, vertexCount } from './mesh';

export type TerrainWorkerMsg =
  | { type: 'zone'; zone: number }
  | { type: 'build'; id: number; z: number; x: number; y: number; seg: number; nres: number; top: number; origin: [number, number] }
  | { type: 'cancel'; id: number };

export interface BuiltTile {
  id: number;
  center: [number, number]; // world-frame centre the vertices are relative to
  position: Float32Array;
  /** World-frame normals as (x, y) bytes on a (nres + 1)² grid whose outer samples lie on the tile's edges. */
  normals: Uint8Array;
  /** For each vertex, the normal (x, y) of the ground some 20 m around: the same from both sides of a tile's edge. */
  lean: Float32Array;
  minH: number;
  maxH: number;
  skirt: number; // m
}

// The bucket answers on several hostnames; each is a separate pool of 6 HTTP/1.1 connections
// in the browser, and every request crosses the Atlantic (~0.6 s), so spread them out.
const ELEV_HOSTS = [
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium',
  'https://elevation-tiles-prod.s3.amazonaws.com/terrarium',
  'https://elevation-tiles-prod.s3.us-east-1.amazonaws.com/terrarium',
];

// Mapterhorn: open national elevation models merged into Terrarium-encoded 512-pixel tiles, free to
// use without a rate limit (mapterhorn.com/faq). Missing tiles (404) mean there is nothing finer.
const MAPTERHORN = 'https://tiles.mapterhorn.com';

/** An elevation grid (256², north-up) and the tile it covers. */
interface ElevTile {
  z: number;
  x: number;
  y: number;
  h: Float32Array;
}

const elevCache = new Map<string, Promise<ElevTile>>();

async function decodeTile(blob: Blob, height: (r: number, g: number, b: number) => number, size = 256): Promise<Float32Array> {
  // Data, not colour: no colour-space conversion or alpha premultiplication.
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const ctx = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  const px = ctx.getImageData(0, 0, size, size).data;
  const h = new Float32Array(size * size);
  // Clamp bathymetry (and the Ebre delta's few dm below sea level) to sea level.
  for (let i = 0; i < h.length; i++) h[i] = Math.max(0, height(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]));
  return h;
}

function cached(key: string, load: () => Promise<ElevTile>): Promise<ElevTile> {
  let p = elevCache.get(key);
  if (!p) {
    p = load();
    p.catch(() => elevCache.delete(key));
    elevCache.set(key, p);
    if (elevCache.size > 160) elevCache.delete(elevCache.keys().next().value!);
  }
  return p;
}

function terrariumTile(z: number, x: number, y: number): Promise<ElevTile> {
  const key = `${z}/${x}/${y}`;
  return cached(`t/${key}`, async () => {
    const res = await fetch(`${ELEV_HOSTS[(x * 31 + y) % ELEV_HOSTS.length]}/${key}.png`);
    if (!res.ok) throw new Error(`elevation ${key}: HTTP ${res.status}`);
    // Terrarium: (R*256 + G + B/256) - 32768.
    return { z, x, y, h: await decodeTile(await res.blob(), (r, g, b) => r * 256 + g + b / 256 - 32768) };
  });
}

/** 512-pixel tiles, each split into its four 256-pixel quarters; null = none there. */
const quads = new Map<string, Promise<ElevTile[] | null>>();
const missing = new Set<string>();

function mapterhornQuad(z: number, x: number, y: number): Promise<ElevTile[] | null> {
  const key = `${z}/${x}/${y}`;
  let p = quads.get(key);
  if (p) return p;
  p = (async () => {
    const res = await fetch(`${MAPTERHORN}/${key}.webp`);
    if (res.status === 404) {
      missing.add(key);
      return null;
    }
    if (!res.ok) throw new Error(`elevation ${key}: HTTP ${res.status}`);
    const h = await decodeTile(await res.blob(), (r, g, b) => r * 256 + g + b / 256 - 32768, 512);
    const parts = [0, 1, 2, 3].map((q) => {
      const qx = q & 1, qy = q >> 1;
      const part = new Float32Array(256 * 256);
      for (let j = 0; j < 256; j++) {
        const from = (qy * 256 + j) * 512 + qx * 256;
        part.set(h.subarray(from, from + 256), j * 256);
      }
      return { z: z + 1, x: x * 2 + qx, y: y * 2 + qy, h: part };
    });
    // Without the correction a false peak is still better than a hole.
    await Promise.all(parts.map((t) => patch(t, decodeTile).catch(() => {})));
    return parts;
  })();
  p.catch(() => quads.delete(key));
  quads.set(key, p);
  if (quads.size > 40) quads.delete(quads.keys().next().value!);
  return p;
}

/** Finest Mapterhorn data at or above 256-pixel tile z/x/y, or null. */
async function mapterhornTile(z: number, x: number, y: number): Promise<ElevTile | null> {
  // Nothing is finer than a missing tile: start at its parent.
  let qz = z - 1;
  for (let a = qz; a >= 8; a--) if (missing.has(`${a}/${x >> (z - a)}/${y >> (z - a)}`)) qz = a - 1;
  for (; qz >= 6; qz--) {
    const sh = z - 1 - qz; // levels coarser than asked
    const vx = x >> sh, vy = y >> sh;
    const quad = await mapterhornQuad(qz, vx >> 1, vy >> 1);
    if (quad) return quad[(vy & 1) * 2 + (vx & 1)];
  }
  return null;
}

/** Elevation for 256-pixel tile z/x/y (z ≤ ELEV_MAX_Z); the result may be a coarser tile that contains it. */
function elevationTile(z: number, x: number, y: number): Promise<ElevTile> {
  return cached(`e/${z}/${x}/${y}`, async () => {
    const t = await mapterhornTile(z, x, y).catch(() => null);
    if (t) return t;
    const tz = Math.min(z, TERRARIUM_MAX_Z), sh = z - tz;
    return terrariumTile(tz, x >> sh, y >> sh);
  });
}

function bilinear(data: Float32Array, w: number, h: number, fx: number, fy: number): number {
  fx = Math.min(Math.max(fx, 0), w - 1);
  fy = Math.min(Math.max(fy, 0), h - 1);
  const x0 = Math.floor(fx), y0 = Math.floor(fy);
  const x1 = Math.min(x0 + 1, w - 1), y1 = Math.min(y0 + 1, h - 1);
  const tx = fx - x0, ty = fy - y0;
  const a = data[y0 * w + x0], b = data[y0 * w + x1], c = data[y1 * w + x0], d = data[y1 * w + x1];
  return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
}

/** Half the width over which `lean` is taken, m. */
const AROUND = 10;
const PAD = 18; // elevation pixels kept around a tile: enough for its neighbours' first samples, their smoothing, and AROUND

/** Width of the facets below, in pixels of level 17. */
const FACET = 6.55;
/**
 * The finest levels are a coarser model enlarged: facets 5.8 m wide, whose edges show as ripples all over a slope (measured at
 * Núria, but it is so elsewhere too). A mean exactly as wide as a facet cancels them. What rises more than they do, which depends on
 * the slope, is rock, and stays.
 */
function smooth(grid: Float32Array, w: number, facet: number, pixel: number): Float32Array {
  const r = Math.ceil((facet - 1) / 2), edge = (facet - (2 * r - 1)) / 2;
  const pass = (from: Float32Array, step: number, other: number) => {
    const to = new Float32Array(from);
    for (let j = 0; j < w; j++) for (let i = r; i < w - r; i++) {
      const o = j * other + i * step;
      let v = edge * (from[o - r * step] + from[o + r * step]);
      for (let q = 1 - r; q < r; q++) v += from[o + q * step];
      to[o] = v / facet;
    }
    return to;
  };
  const wide = pass(pass(grid, 1, w), w, 1), out = new Float32Array(wide);
  for (let j = 1; j < w - 1; j++) for (let i = 1; i < w - 1; i++) {
    const o = j * w + i, slope = Math.hypot(wide[o + 1] - wide[o - 1], wide[o + w] - wide[o - w]) / (2 * pixel), d = grid[o] - wide[o];
    const low = 0.06 + 0.5 * slope, t = Math.min(Math.max((Math.abs(d) - low) / (0.3 + 0.5 * slope), 0), 1);
    out[o] += d * t * t * (3 - 2 * t);
  }
  return out;
}
/**
 * Elevation pixels under tile z/x/y plus a border from the neighbouring tiles, so heights and slopes
 * on a tile's edge are the same from both sides. Returns a sampler over tile coordinates (0..1).
 */
async function elevationAround(z: number, x: number, y: number, top: number): Promise<(u: number, v: number) => number> {
  const ez = Math.min(z, top), sh = z - ez;
  const n = 256 >> sh; // pixels across the tile
  const ex = x >> sh, ey = y >> sh;
  const px = (x - (ex << sh)) * n, py = (y - (ey << sh)) * n; // the tile's corner in its elevation tile
  const w = n + 2 * PAD;
  const near = new Map<number, Promise<ElevTile | null>>();
  const main = elevationTile(ez, ex, ey);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const used = (dx < 0 ? px < PAD : dx === 0 || px + n + PAD > 256) && (dy < 0 ? py < PAD : dy === 0 || py + n + PAD > 256);
      if (!used) continue;
      near.set(dy * 3 + dx, dx || dy ? elevationTile(ez, ex + dx, ey + dy).catch(() => null) : main);
    }
  }
  await main; // its failure is the tile's failure; a missing neighbour is not
  const tiles = new Map<number, ElevTile | null>();
  for (const [k, p] of near) tiles.set(k, await p);
  const centre = tiles.get(0)!;

  const grid = new Float32Array(w * w);
  for (let j = 0; j < w; j++) {
    const gy = py + j - PAD, dy = Math.floor(gy / 256);
    for (let i = 0; i < w; i++) {
      const gx = px + i - PAD, dx = Math.floor(gx / 256);
      const t = tiles.get(dy * 3 + dx);
      const src = t ?? centre;
      if (src.z === ez) {
        const lx = t ? gx - dx * 256 : Math.min(Math.max(gx, 0), 255);
        const ly = t ? gy - dy * 256 : Math.min(Math.max(gy, 0), 255);
        grid[j * w + i] = src.h[ly * 256 + lx];
      } else {
        // Coarser fallback tile: pixel centres are at +0.5.
        const s = 2 ** (ez - src.z);
        const fx = (ex * 256 + gx + 0.5) / s - src.x * 256 - 0.5, fy = (ey * 256 + gy + 0.5) / s - src.y * 256 - 0.5;
        grid[j * w + i] = bilinear(src.h, 256, 256, fx, fy);
      }
    }
  }
  const even = ez > 15 ? smooth(grid, w, FACET / 2 ** (17 - ez), (40075016 * Math.cos((tileLat(y + 0.5, z) * Math.PI) / 180)) / 256 / 2 ** ez) : grid;
  return (u, v) => bilinear(even, w, w, u * n + PAD - 0.5, v * n + PAD - 0.5);
}

const cancelled = new Set<number>();

async function build(msg: Extract<TerrainWorkerMsg, { type: 'build' }>): Promise<BuiltTile | null> {
  const { z, x, y, seg, nres, top, origin } = msg;
  const elev = await elevationAround(z, x, y, top);
  if (cancelled.delete(msg.id)) return null;

  const s = seg + 1;
  const nGrid = gridVertexCount(seg);
  const E = new Float64Array(nGrid), N = new Float64Array(nGrid), H = new Float32Array(nGrid);
  for (let j = 0; j <= seg; j++) {
    const lat = tileLat(y + j / seg, z);
    for (let i = 0; i <= seg; i++) {
      const k = j * s + i;
      [E[k], N[k]] = toUTM(lat, tileLon(x + i / seg, z));
      H[k] = elev(i / seg, j / seg);
    }
  }

  const mid = Math.floor(nGrid / 2);
  const cE = E[mid] - origin[0], cN = N[mid] - origin[1];
  const nv = vertexCount(seg);
  const position = new Float32Array(nv * 3);
  let minH = Infinity, maxH = -Infinity;
  for (let k = 0; k < nGrid; k++) {
    position[k * 3] = E[k] - origin[0] - cE;
    position[k * 3 + 1] = N[k] - origin[1] - cN;
    position[k * 3 + 2] = H[k];
    minH = Math.min(minH, H[k]);
    maxH = Math.max(maxH, H[k]);
  }

  // Normals on their own, finer grid: the elevation data is up to 8× denser than the mesh. Heights
  // are sampled one step beyond the edges, so neighbouring tiles get identical normals there.
  const E0 = E[0], E1 = E[seg], N0 = N[0], N1 = N[seg * s];
  const m = nres + 3;
  const g = new Float32Array(m * m);
  for (let j = 0; j < m; j++) {
    const v = (j - 1) / nres;
    for (let i = 0; i < m; i++) {
      const u = (i - 1) / nres;
      g[j * m + i] = elev(u, v);
    }
  }
  const sx = (2 * (E1 - E0)) / nres, sy = (2 * (N0 - N1)) / nres; // m between the two samples
  const normals = new Uint8Array((nres + 1) * (nres + 1) * 2);
  let o = 0;
  for (let j = 1; j <= nres + 1; j++) {
    for (let i = 1; i <= nres + 1; i++) {
      const k = j * m + i;
      // n = (-dH/dE, -dH/dN, 1)
      const nx = (g[k - 1] - g[k + 1]) / sx, ny = (g[k + m] - g[k - m]) / sy;
      const len = Math.hypot(nx, ny, 1);
      normals[o++] = Math.round((nx / len) * 127) + 128;
      normals[o++] = Math.round((ny / len) * 127) + 128;
    }
  }

  const lean = new Float32Array(nv * 2), wideE = Math.abs(E1 - E0), pixel = wideE / Math.max(256 >> Math.max(z - top, 0), 1), reach = Math.max(AROUND, pixel), step = reach / wideE;
  for (let j = 0; j <= seg; j++) for (let i = 0; i <= seg; i++) {
    const u = i / seg, v = j / seg, nx = (elev(u - step, v) - elev(u + step, v)) / (2 * reach), ny = (elev(u, v + step) - elev(u, v - step)) / (2 * reach), len = Math.hypot(nx, ny, 1);
    lean.set([nx / len, ny / len], (j * s + i) * 2);
  }

  // Skirts: copies of the edge vertices dropped below the surface.
  const skirt = skirtDepth(E1 - E0);
  edgeRing(seg).forEach((src, k) => {
    const dst = nGrid + k;
    lean.copyWithin(dst * 2, src * 2, src * 2 + 2);
    position[dst * 3] = position[src * 3];
    position[dst * 3 + 1] = position[src * 3 + 1];
    position[dst * 3 + 2] = position[src * 3 + 2] - skirt;
  });

  return { id: msg.id, center: [cE, cN], position, normals, lean, minH, maxH, skirt };
}

self.onmessage = async (ev: MessageEvent<TerrainWorkerMsg>) => {
  const msg = ev.data;
  if (msg.type === 'zone') {
    setZone(msg.zone);
    return;
  }
  if (msg.type === 'cancel') {
    if (active.has(msg.id)) cancelled.add(msg.id);
    return;
  }
  active.add(msg.id);
  try {
    const t = await build(msg);
    if (t) self.postMessage(t, [t.position.buffer, t.normals.buffer, t.lean.buffer]);
  } catch (err) {
    self.postMessage({ id: msg.id, error: String(err) });
  } finally {
    active.delete(msg.id);
    cancelled.delete(msg.id);
  }
};
const active = new Set<number>();
