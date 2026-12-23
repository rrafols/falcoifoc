// Places where Mapterhorn's model of Spain is wrong: false triangles, needles and wedges up to 380 m
// high where the survey had no data. Found by comparing it with ICGC's own 5 m model up to 25 km around
// every battle. There the heights come from ICGC; everywhere else Mapterhorn is finer and right.

import { tileLat, tileLon } from '../geo';

/** Centre, and half the size east-west and north-south (m). */
const PATCHES: [lat: number, lon: number, east: number, north: number][] = [
  // Around Núria
  [42.3583, 2.0695, 480, 350],
  [42.3565, 2.0605, 170, 140],
  [42.3596, 2.0838, 400, 230],
  [42.3771, 2.1073, 130, 140],
  [42.379, 2.1239, 340, 420],
  [42.414, 2.2137, 430, 340],
  [42.4829, 1.7904, 420, 210], // ICGC's own seam at the border is just north of it
  // South-west of Montserrat
  [41.4517, 1.6241, 340, 330],
  [41.4483, 1.619, 270, 340],
];
const BLEND = 70; // m from the edge of a patch to where it counts in full

const ICGC = 'https://tilemaps.icgc.cat/tileserver/tileserver.php/terreny-5m-30m-rgb-extent';
const ICGC_MAX_Z = 14;

type Load = (blob: Blob, height: (r: number, g: number, b: number) => number) => Promise<Float32Array>;

const tiles = new Map<string, Promise<Float32Array>>();
function icgc(z: number, x: number, y: number, decode: Load): Promise<Float32Array> {
  const key = `${z}/${x}/${y}`;
  let p = tiles.get(key);
  if (!p) {
    p = (async () => {
      const res = await fetch(`${ICGC}/${key}.png`);
      if (!res.ok) throw new Error(`elevation ${key}: HTTP ${res.status}`);
      return decode(await res.blob(), (r, g, b) => r * 6553.6 + g * 25.6 + b * 0.1 - 10000); // Mapbox terrain-RGB
    })();
    p.catch(() => tiles.delete(key));
    tiles.set(key, p);
  }
  return p;
}

/** Corrects the heights (256², north-up) of tile z/x/y in place. */
export async function patch(t: { z: number; x: number; y: number; h: Float32Array }, decode: Load): Promise<void> {
  const north = tileLat(t.y, t.z), south = tileLat(t.y + 1, t.z), west = tileLon(t.x, t.z), east = tileLon(t.x + 1, t.z);
  const mLat = 111_100, mLon = 111_320 * Math.cos((((north + south) / 2) * Math.PI) / 180);
  for (const [lat, lon, halfE, halfN] of PATCHES) {
    // Pixels of this tile within the patch; over a tile the latitude is close enough to linear.
    const px = (v: number) => ((v - west) / (east - west)) * 256 - 0.5, py = (v: number) => ((north - v) / (north - south)) * 256 - 0.5;
    const x0 = Math.max(0, Math.ceil(px(lon - halfE / mLon))), x1 = Math.min(255, Math.floor(px(lon + halfE / mLon)));
    const y0 = Math.max(0, Math.ceil(py(lat + halfN / mLat))), y1 = Math.min(255, Math.floor(py(lat - halfN / mLat)));
    if (x0 > x1 || y0 > y1) continue;
    const z = Math.min(t.z, ICGC_MAX_Z), s = 2 ** (t.z - z);
    // Pixel of ICGC's model, counted over the whole world, under a pixel of this tile.
    const gx = (i: number) => (t.x * 256 + i + 0.5) / s - 0.5, gy = (j: number) => (t.y * 256 + j + 0.5) / s - 0.5;
    const near = new Map<string, Float32Array>(), wanted: Promise<unknown>[] = [];
    for (let y = Math.floor(gy(y0)) >> 8; y <= (Math.floor(gy(y1)) + 1) >> 8; y++) {
      for (let x = Math.floor(gx(x0)) >> 8; x <= (Math.floor(gx(x1)) + 1) >> 8; x++) wanted.push(icgc(z, x, y, decode).then((h) => near.set(`${x}/${y}`, h)));
    }
    await Promise.all(wanted);
    const at = (x: number, y: number) => near.get(`${x >> 8}/${y >> 8}`)![(y & 255) * 256 + (x & 255)];
    for (let j = y0; j <= y1; j++) {
      const v = gy(j), y = Math.floor(v), ty = v - y, dn = halfN - Math.abs((north - ((j + 0.5) / 256) * (north - south) - lat) * mLat);
      for (let i = x0; i <= x1; i++) {
        const u = gx(i), x = Math.floor(u), tx = u - x, de = halfE - Math.abs((west + ((i + 0.5) / 256) * (east - west) - lon) * mLon);
        const k = Math.min(1, Math.max(0, Math.min(de, dn) / BLEND)), w = k * k * (3 - 2 * k), o = j * 256 + i;
        const h = (at(x, y) * (1 - tx) + at(x + 1, y) * tx) * (1 - ty) + (at(x, y + 1) * (1 - tx) + at(x + 1, y + 1) * tx) * ty;
        t.h[o] += (h - t.h[o]) * w;
      }
    }
  }
}
