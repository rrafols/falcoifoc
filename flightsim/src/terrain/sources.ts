// Which photo and elevation services cover a tile. Shared by the main thread and the workers.
import { tileLat, tileLon } from '../geo';
import { ANDORRA, CATALONIA, FRANCE } from './borders';

export type Relation = 'inside' | 'outside' | 'border';

/** The borders are simplified: closer than this (degrees, ~2 km) counts as on the border. */
const MARGIN = 0.02;

/** Where a tile lies relative to a ring of [lon, lat, ...]. */
function relation(ring: number[], z: number, x: number, y: number): Relation {
  const w = tileLon(x, z) - MARGIN, e = tileLon(x + 1, z) + MARGIN;
  const n = tileLat(y, z) + MARGIN, s = tileLat(y + 1, z) - MARGIN;
  const cx = (w + e) / 2, cy = (s + n) / 2;
  let inside = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const x0 = ring[j], y0 = ring[j + 1], x1 = ring[i], y1 = ring[i + 1];
    if (crosses(x0, y0, x1, y1, w, s, e, n)) return 'border';
    if (y0 > cy !== y1 > cy && cx < ((x1 - x0) * (cy - y0)) / (y1 - y0) + x0) inside = !inside;
  }
  return inside ? 'inside' : 'outside';
}

/** Whether a segment touches a box (Liang–Barsky). */
function crosses(x0: number, y0: number, x1: number, y1: number, w: number, s: number, e: number, n: number): boolean {
  let t0 = 0, t1 = 1;
  const dx = x1 - x0, dy = y1 - y0;
  for (const [p, q] of [[-dx, x0 - w], [dx, e - x0], [-dy, y0 - s], [dy, n - y0]]) {
    if (p === 0) {
      if (q < 0) return false;
    } else if (p < 0) t0 = Math.max(t0, q / p);
    else t1 = Math.min(t1, q / p);
    if (t0 > t1) return false;
  }
  return true;
}

const memo = new Map<string, number>();

/** Finest elevation zoom with ICGC (~7 m pixels from a 5 m model). */
export const ICGC_ELEV_MAX_Z = 14;

/**
 * Finest zoom of the elevation data under a tile, as 256-pixel tiles:
 * 14 where ICGC's model is used (tiles entirely in Catalonia), 16 (~1.8 m pixels) in the rest of
 * Spain and France, 15 around Andorra, where there is only 30 m data.
 */
export function elevationMaxZ(z: number, x: number, y: number): number {
  const sh = Math.max(0, z - ICGC_ELEV_MAX_Z);
  const az = z - sh, ax = x >> sh, ay = y >> sh;
  const key = `${az}/${ax}/${ay}`;
  let v = memo.get(key);
  if (v === undefined) {
    v = relation(CATALONIA, az, ax, ay) === 'inside' ? ICGC_ELEV_MAX_Z : relation(ANDORRA, az, ax, ay) === 'outside' ? 16 : 15;
    if (memo.size > 5000) memo.clear();
    memo.set(key, v);
  }
  return v;
}

/** France: its own orthophotos are far sharper there than ICGC's mosaic. */
export const inFrance = (z: number, x: number, y: number): Relation => relation(FRANCE, z, x, y);
