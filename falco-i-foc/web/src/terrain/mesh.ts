// Shared layout of a terrain tile mesh: a (seg+1)² grid plus a skirt ring that hangs
// below the edges to hide cracks between neighbouring tiles of different LOD.

export const gridVertexCount = (seg: number) => (seg + 1) * (seg + 1);
export const skirtVertexCount = (seg: number) => 4 * seg;
export const vertexCount = (seg: number) => gridVertexCount(seg) + skirtVertexCount(seg);

/** Edge vertices of the grid, walked once around (clockwise from top-left). */
export function edgeRing(seg: number): number[] {
  const s = seg + 1;
  const ring: number[] = [];
  for (let i = 0; i < seg; i++) ring.push(i); // top, left -> right
  for (let j = 0; j < seg; j++) ring.push(j * s + seg); // right, top -> bottom
  for (let i = seg; i > 0; i--) ring.push(seg * s + i); // bottom, right -> left
  for (let j = seg; j > 0; j--) ring.push(j * s); // left, bottom -> top
  return ring;
}

const indexCache = new Map<number, Uint16Array<ArrayBuffer>>();

export function tileIndices(seg: number): Uint16Array<ArrayBuffer> {
  let idx = indexCache.get(seg);
  if (idx) return idx;
  const s = seg + 1;
  const out: number[] = [];
  for (let j = 0; j < seg; j++) {
    for (let i = 0; i < seg; i++) {
      const a = j * s + i, b = a + 1, c = a + s, d = c + 1;
      // Rows run north -> south, columns west -> east: keep triangles counter-clockwise from above.
      out.push(a, c, b, b, c, d);
    }
  }
  const ring = edgeRing(seg);
  const base = gridVertexCount(seg);
  for (let k = 0; k < ring.length; k++) {
    const a = ring[k], b = ring[(k + 1) % ring.length];
    const sa = base + k, sb = base + ((k + 1) % ring.length);
    out.push(a, b, sa, b, sb, sa);
  }
  idx = new Uint16Array(out); // up to 127 cells a side
  indexCache.set(seg, idx);
  return idx;
}

/** Texture coordinates of the vertices: image rows run north -> south (flipY = false). */
export function tileUVs(seg: number): Float32Array<ArrayBuffer> {
  const s = seg + 1, n = gridVertexCount(seg), uv = new Float32Array(vertexCount(seg) * 2);
  for (let k = 0; k < n; k++) {
    uv[k * 2] = (k % s) / seg;
    uv[k * 2 + 1] = Math.floor(k / s) / seg;
  }
  edgeRing(seg).forEach((src, k) => uv.copyWithin((n + k) * 2, src * 2, src * 2 + 2));
  return uv;
}

/** How far a tile's skirt hangs below its edges (m), for a tile this wide. */
export const skirtDepth = (tileM: number) => Math.max(5, tileM * 0.04);

/**
 * Heights of a tile's vertices on its parent's mesh, where the tile starts from when it fades in.
 * `parent` and the result use the vertex layout above; (qx, qy) is the tile's quadrant (0 or 1).
 */
export function heightsOnParent(parent: Float32Array, pseg: number, seg: number, qx: number, qy: number, skirt: number): Float32Array {
  const out = new Float32Array(vertexCount(seg));
  const s = seg + 1, ps = pseg + 1;
  for (let j = 0; j <= seg; j++) {
    const y = ((qy + j / seg) / 2) * pseg, y0 = Math.min(Math.floor(y), pseg - 1), fy = y - y0;
    for (let i = 0; i <= seg; i++) {
      const x = ((qx + i / seg) / 2) * pseg, x0 = Math.min(Math.floor(x), pseg - 1), fx = x - x0;
      const k = y0 * ps + x0;
      const a = parent[k * 3 + 2], b = parent[k * 3 + 5], c = parent[(k + ps) * 3 + 2], d = parent[(k + ps) * 3 + 5];
      // Same diagonal as tileIndices: triangles (a, c, b) and (b, c, d).
      out[j * s + i] = fx + fy <= 1 ? a + (b - a) * fx + (c - a) * fy : d + (c - d) * (1 - fx) + (b - d) * (1 - fy);
    }
  }
  edgeRing(seg).forEach((src, k) => (out[gridVertexCount(seg) + k] = out[src] - skirt));
  return out;
}

/** Finest elevation used, as 256-pixel tiles (~3.6 m per pixel). */
export const ELEV_MAX_Z = 15;
/** The same on steep ground close by (~0.9 m per pixel), where there is something so fine. */
export const ELEV_FINE_Z = 17;
/** Finest Terrarium zoom used as a fallback: ~30 m data, finer tiles add nothing. */
export const TERRARIUM_MAX_Z = 12;
