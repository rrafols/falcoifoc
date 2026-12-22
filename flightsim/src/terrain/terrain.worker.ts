/// <reference lib="webworker" />
// Builds terrain tile meshes off the main thread. Heights come from a high-detail LiDAR DEM
// where one covers the vertex, otherwise from ICGC's 5 m terrain-RGB tiles (Catalonia and its
// surroundings), otherwise from global Terrarium elevation tiles.

import { toUTM, tileLat, tileLon } from '../geo';
import { ELEV_MAX_Z, TERRARIUM_MAX_Z, edgeRing, gridVertexCount, skirtDepth, vertexCount } from './mesh';
import { sampleRegion, type DemRegion } from './dem';

export type { DemRegion };

export type TerrainWorkerMsg =
  | { type: 'regions'; regions: DemRegion[] }
  | { type: 'build'; id: number; z: number; x: number; y: number; seg: number; nres: number; origin: [number, number] }
  | { type: 'cancel'; id: number };

export interface BuiltTile {
  id: number;
  center: [number, number]; // world-frame centre the vertices are relative to
  position: Float32Array;
  /** World-frame normals as (x, y) bytes on a (nres + 1)² grid whose outer samples lie on the tile's edges. */
  normals: Uint8Array;
  uv: Float32Array;
  minH: number;
  maxH: number;
  usedLidar: boolean;
  skirt: number; // m
}

// The bucket answers on several hostnames; each is a separate pool of 6 HTTP/1.1 connections
// in the browser, and every request crosses the Atlantic (~0.6 s), so spread them out.
const ELEV_HOSTS = [
  'https://s3.amazonaws.com/elevation-tiles-prod/terrarium',
  'https://elevation-tiles-prod.s3.amazonaws.com/terrarium',
  'https://elevation-tiles-prod.s3.us-east-1.amazonaws.com/terrarium',
];

// ICGC "terreny-5m-30m-rgb-extent": Mapbox terrain-RGB, 5 m in Catalonia, 30 m around it, up to
// z14, CORS enabled and ~0.1 s per tile. Outside its extent it answers a 5-byte non-image.
const ICGC_ELEV = 'https://tilemaps.icgc.cat/tileserver/tileserver.php/terreny-5m-30m-rgb-extent';

/** An elevation grid (256², north-up) and the tile it covers. */
interface ElevTile {
  z: number;
  x: number;
  y: number;
  h: Float32Array;
}

let regions: DemRegion[] = [];
const elevCache = new Map<string, Promise<ElevTile>>();

async function decodeTile(blob: Blob, height: (r: number, g: number, b: number) => number): Promise<Float32Array> {
  // Data, not colour: no colour-space conversion or alpha premultiplication.
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const ctx = new OffscreenCanvas(256, 256).getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  const px = ctx.getImageData(0, 0, 256, 256).data;
  const h = new Float32Array(256 * 256);
  // Clamp bathymetry (and the Ebre delta's few dm below sea level) to sea level.
  for (let i = 0; i < h.length; i++) h[i] = Math.max(0, height(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]));
  return h;
}

/**
 * ICGC's tiles have thin lines of corrupt pixels along the seam with the 30 m data (e.g. on the
 * French border north of Pica d'Estats: +250 m to +4,000 m spikes, 1–2 px wide). Replace any pixel
 * that differs from its 3×3 median by more than real terrain can at that pixel size; two passes
 * catch the 2 px wide stretches.
 */
function despike(h: Float32Array, z: number): void {
  const px = (40075016 * 0.75) / (256 * 2 ** z); // m per pixel at ~41.5°N
  const limit = Math.max(100, 4 * px);
  const w = 256, win = new Float32Array(9);
  for (let pass = 0; pass < 2; pass++) {
    let fixed = 0;
    for (let y = 0; y < w; y++) {
      for (let x = 0; x < w; x++) {
        const c = h[y * w + x];
        let n = 0, lo = c, hi = c;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = Math.min(Math.max(y + dy, 0), w - 1);
          for (let dx = -1; dx <= 1; dx++) {
            const v = h[yy * w + Math.min(Math.max(x + dx, 0), w - 1)];
            win[n++] = v;
            lo = Math.min(lo, v);
            hi = Math.max(hi, v);
          }
        }
        // Common case: every neighbour within the limit, so the median is too.
        if (c - lo <= limit && hi - c <= limit) continue;
        win.sort();
        if (Math.abs(c - win[4]) <= limit) continue;
        h[y * w + x] = win[4];
        fixed++;
      }
    }
    if (!fixed) break;
  }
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

/** Elevation for tile z/x/y (z <= ELEV_MAX_Z): ICGC where it has data, else Terrarium (coarser). */
function elevationTile(z: number, x: number, y: number): Promise<ElevTile> {
  const key = `${z}/${x}/${y}`;
  return cached(`i/${key}`, async () => {
    const res = await fetch(`${ICGC_ELEV}/${key}.png`).catch(() => null);
    const blob = res?.ok ? await res.blob() : null;
    if (blob && blob.size > 100) {
      try {
        // Mapbox terrain-RGB: -10000 + (R*65536 + G*256 + B) * 0.1.
        const h = await decodeTile(blob, (r, g, b) => -10000 + (r * 65536 + g * 256 + b) * 0.1);
        despike(h, z);
        return { z, x, y, h };
      } catch {
        // not an image: fall through
      }
    }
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

function demHeight(E: number, N: number): number | null {
  for (const r of regions) {
    const h = sampleRegion(r, E, N);
    if (h !== null) return h;
  }
  return null;
}

const PAD = 3; // elevation pixels kept around a tile: enough for its neighbours' first samples

/**
 * Elevation pixels under tile z/x/y plus a border from the neighbouring tiles, so heights and slopes
 * on a tile's edge are the same from both sides. Returns a sampler over tile coordinates (0..1).
 */
async function elevationAround(z: number, x: number, y: number): Promise<(u: number, v: number) => number> {
  const ez = Math.min(z, ELEV_MAX_Z), sh = z - ez;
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
  return (u, v) => bilinear(grid, w, w, u * n + PAD - 0.5, v * n + PAD - 0.5);
}

const cancelled = new Set<number>();

async function build(msg: Extract<TerrainWorkerMsg, { type: 'build' }>): Promise<BuiltTile | null> {
  const { z, x, y, seg, nres, origin } = msg;
  const elev = await elevationAround(z, x, y);
  if (cancelled.delete(msg.id)) return null;

  const s = seg + 1;
  const nGrid = gridVertexCount(seg);
  const E = new Float64Array(nGrid), N = new Float64Array(nGrid), H = new Float32Array(nGrid);
  let usedLidar = false;
  for (let j = 0; j <= seg; j++) {
    const lat = tileLat(y + j / seg, z);
    for (let i = 0; i <= seg; i++) {
      const k = j * s + i;
      [E[k], N[k]] = toUTM(lat, tileLon(x + i / seg, z));
      const d = demHeight(E[k], N[k]);
      if (d !== null) {
        H[k] = d;
        usedLidar = true;
      } else H[k] = elev(i / seg, j / seg);
    }
  }

  const mid = Math.floor(nGrid / 2);
  const cE = E[mid] - origin[0], cN = N[mid] - origin[1];
  const nv = vertexCount(seg);
  const position = new Float32Array(nv * 3);
  const uv = new Float32Array(nv * 2);
  let minH = Infinity, maxH = -Infinity;
  for (let k = 0; k < nGrid; k++) {
    position[k * 3] = E[k] - origin[0] - cE;
    position[k * 3 + 1] = N[k] - origin[1] - cN;
    position[k * 3 + 2] = H[k];
    uv[k * 2] = (k % s) / seg;
    uv[k * 2 + 1] = Math.floor(k / s) / seg; // image rows run north -> south (flipY = false)
    minH = Math.min(minH, H[k]);
    maxH = Math.max(maxH, H[k]);
  }

  // Normals on their own, finer grid: the elevation data is up to 8× denser than the mesh. Heights
  // are sampled one step beyond the edges, so neighbouring tiles get identical normals there.
  const E0 = E[0], E1 = E[seg], N0 = N[0], N1 = N[seg * s];
  const reach = Math.max(E1 - E0, N0 - N1) / nres + 100; // convergence tilts tiles a little
  const lidarNear = regions.some(
    (r) => E1 + reach > r.originE && E0 - reach < r.originE + r.width * r.resolution &&
      N0 + reach > r.originN - r.height * r.resolution && N1 - reach < r.originN,
  );
  const m = nres + 3;
  const g = new Float32Array(m * m);
  for (let j = 0; j < m; j++) {
    const v = (j - 1) / nres;
    for (let i = 0; i < m; i++) {
      const u = (i - 1) / nres;
      let h: number | null = null;
      if (lidarNear) {
        const [e, n] = toUTM(tileLat(y + v, z), tileLon(x + u, z));
        h = demHeight(e, n);
      }
      g[j * m + i] = h ?? elev(u, v);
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

  // Skirts: copies of the edge vertices dropped below the surface.
  const skirt = skirtDepth(E1 - E0);
  edgeRing(seg).forEach((src, k) => {
    const dst = nGrid + k;
    position[dst * 3] = position[src * 3];
    position[dst * 3 + 1] = position[src * 3 + 1];
    position[dst * 3 + 2] = position[src * 3 + 2] - skirt;
    uv[dst * 2] = uv[src * 2];
    uv[dst * 2 + 1] = uv[src * 2 + 1];
  });

  return { id: msg.id, center: [cE, cN], position, normals, uv, minH, maxH, usedLidar, skirt };
}

self.onmessage = async (ev: MessageEvent<TerrainWorkerMsg>) => {
  const msg = ev.data;
  if (msg.type === 'regions') {
    regions = msg.regions;
    return;
  }
  if (msg.type === 'cancel') {
    if (active.has(msg.id)) cancelled.add(msg.id);
    return;
  }
  active.add(msg.id);
  try {
    const t = await build(msg);
    if (t) self.postMessage(t, [t.position.buffer, t.normals.buffer, t.uv.buffer]);
  } catch (err) {
    self.postMessage({ id: msg.id, error: String(err) });
  } finally {
    active.delete(msg.id);
    cancelled.delete(msg.id);
  }
};
const active = new Set<number>();
