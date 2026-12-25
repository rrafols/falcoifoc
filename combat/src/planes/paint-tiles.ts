// Pictures made once and used all over an aircraft: uneven fading, dirt, paint worn off, smoke.
// They are made of noise, which is slow to compute for a whole sheet but quick to lay over it.

export type Tile = OffscreenCanvas;

/** Smooth noise that repeats every `w` × `h`: octaves of `fx` × `fy` bumps, twice as many each time. About -1..1. */
function noise(w: number, h: number, fx: number, fy: number, octaves: number, seed: number): Float32Array {
  const out = new Float32Array(w * h);
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 1073741824 - 1);
  for (let o = 0, amp = 0.75; o < octaves; o++, fx *= 2, fy *= 2, amp *= 0.55) {
    const nx = Math.min(fx, w), ny = Math.min(fy, h), grid = Float32Array.from({ length: nx * ny }, rnd);
    const at = new Uint16Array(w), next = new Uint16Array(w), part = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      const u = (x * nx) / w, i = Math.floor(u), t = u - i;
      at[x] = i, next[x] = (i + 1) % nx, part[x] = t * t * (3 - 2 * t);
    }
    for (let y = 0; y < h; y++) {
      const v = (y * ny) / h, j = Math.floor(v), t = v - j, k = t * t * (3 - 2 * t), r0 = j * nx, r1 = ((j + 1) % ny) * nx, row = y * w;
      for (let x = 0; x < w; x++) {
        const a = at[x], b = next[x], p = part[x], q0 = grid[r0 + a] + (grid[r0 + b] - grid[r0 + a]) * p, q1 = grid[r1 + a] + (grid[r1 + b] - grid[r1 + a]) * p;
        out[row + x] += (q0 + (q1 - q0) * k) * amp;
      }
    }
  }
  return out;
}

function picture(w: number, h: number, texel: (i: number, x: number, y: number, out: Uint8ClampedArray, o: number) => void): Tile {
  const c = new OffscreenCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true })!, img = g.createImageData(w, h);
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) texel(i, x, y, img.data, i * 4);
  g.putImageData(img, 0, 0);
  return c;
}
const rgb = (hex: string) => [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16));

const kept = new Map<string, unknown>();
const once = <T>(key: string, make: () => T): T => {
  if (!kept.has(key)) kept.set(key, make());
  return kept.get(key) as T;
};

/** Weather, in one layer as big as it is seen: laying two over a sheet, or stretching one, takes much longer. */
export const weather = (): Tile => once('weather', () => {
  const size = 1024, out = new OffscreenCanvas(size, size), g = out.getContext('2d', { willReadFrequently: true })!;
  for (const tile of [fading(), streaks()]) {
    const p = g.createPattern(tile, 'repeat')!;
    p.setTransform(new DOMMatrix([size / tile.width, 0, 0, size / tile.height, 0, 0]));
    g.fillStyle = p;
    g.fillRect(0, 0, size, size);
  }
  return out;
});
/** Lighter and darker clouds: paint bleached by the sun and mixed anew for every repair. */
const fading = (): Tile => {
  const n = noise(320, 320, 4, 5, 5, 11), other = noise(320, 320, 7, 3, 4, 57), fine = noise(320, 320, 90, 90, 2, 5);
  return picture(320, 320, (i, _x, _y, d, o) => {
    const v = n[i] * 0.7 + other[i] * 0.55 + fine[i] * 0.28;
    d[o] = v > 0 ? 255 : 8, d[o + 1] = v > 0 ? 248 : 10, d[o + 2] = v > 0 ? 226 : 14;
    d[o + 3] = Math.min(34, Math.abs(v) * (v > 0 ? 30 : 38));
  });
};
/** Fine streaks along the airflow (across the tile). */
const streaks = (): Tile => {
  const n = noise(512, 512, 3, 110, 2, 23), patch = noise(512, 512, 5, 7, 2, 31);
  return picture(512, 512, (i, _x, _y, d, o) => {
    d[o] = 24, d[o + 1] = 21, d[o + 2] = 17;
    d[o + 3] = Math.max(0, Math.min(30, (n[i] * 0.8 + patch[i] * 0.7 - 0.3) * 40));
  });
};

/** Paint worn down to the metal (or wood): its colour, how deep it is, and what is under it, all of one outline. */
export interface Worn {
  colour: Tile;
  relief: Tile;
  surf: Tile;
}
function worn(key: string, w: number, h: number, bare: string, primer: string, metal: boolean, level: (x: number, y: number) => number, fx: number, seed: number): Worn {
  return once(`${key}/${bare}/${primer}`, () => {
    // `level`: how high the noise has to be here for the paint to be gone.
    const n = noise(w, h, fx, Math.max(4, Math.round((fx * h) / w)), 3, seed), scratch = noise(w, h, Math.round(fx / 5), Math.round((fx * 1.6 * h) / w), 2, seed + 4);
    const b = rgb(bare), p = rgb(primer), depth = new Float32Array(w * h);
    for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) depth[i] = n[i] * 0.8 + scratch[i] * 0.45 - level(x, y);
    const colour = picture(w, h, (i, _x, _y, d, o) => {
      const k = depth[i], c = k > 0.09 ? b : p, shade = 1 + scratch[i] * 0.12;
      for (let j = 0; j < 3; j++) d[o + j] = c[j] * shade;
      d[o + 3] = Math.max(0, Math.min(235, k * 3200));
    });
    const relief = picture(w, h, (i, _x, _y, d, o) => {
      d[o] = d[o + 1] = d[o + 2] = 104;
      d[o + 3] = Math.max(0, Math.min(200, depth[i] * 2600));
    });
    const surf = picture(w, h, (i, _x, _y, d, o) => {
      const k = depth[i] > 0.09;
      d[o + 1] = k ? (metal ? 0x5c : 0xa8) : 0x98, d[o + 2] = k && metal ? 0xd8 : 0;
      d[o + 3] = Math.max(0, Math.min(255, depth[i] * 3000));
    });
    return { colour, relief, surf };
  });
}
/** Along a leading edge, which is at the top of the tile; worn in stretches, not all the way. */
export const wornEdge = (bare: string, primer: string, metal: boolean): Worn => {
  const patch = once('edge/patch', () => noise(1024, 1, 9, 1, 3, 77));
  return worn('edge', 1024, 40, bare, primer, metal, (x, y) => 0.04 - patch[x] * 0.42 + (y / 40) ** 0.75 * 1.15, 170, 3);
};
/** Where hands and boots go: gone in the middle, scratched further out. */
export const scuffed = (bare: string, primer: string, metal: boolean): Worn =>
  worn('scuff', 320, 160, bare, primer, metal, (x, y) => 0.42 + Math.hypot((x - 160) / 160, (y - 80) / 80) ** 2 * 0.95, 54, 91);

/** Smoke carried back from the right side of the tile to the left, thinning and widening. */
export const plume = (which: number): Tile => once(`plume${which}`, () => {
  const w = 384, h = 96, n = noise(w, h, 3, 14, 3, 41 + which * 7), soft = noise(w, h, 5, 3, 2, 9 + which);
  return picture(w, h, (i, x, y, d, o) => {
    const t = 1 - (x + 0.5) / w, wide = 0.2 + 0.72 * t ** 0.7, q = Math.abs((y + 0.5) / h * 2 - 1 + soft[i] * 0.14 * t) / wide;
    const along = Math.min(1, t * 14) * (1 - t) ** 1.25, across = Math.max(0, 1 - q * q) ** 1.5;
    d[o] = 20, d[o + 1] = 17, d[o + 2] = 14;
    d[o + 3] = 255 * Math.max(0, Math.min(1, along * across * (0.82 + n[i] * 0.75)));
  });
});
