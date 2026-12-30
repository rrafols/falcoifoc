// Where something that falls straight down lands on a mesh. The first question to a mesh sorts its triangles into a grid
// seen from above; from then on each one looks at a few triangles instead of thousands.
import * as THREE from 'three';

interface Grid {
  /** x, y, z of the corners in the world, three by three. */
  at: Float32Array;
  x: number;
  y: number;
  /** Cells per metre. */
  kx: number;
  ky: number;
  /** Where the triangles of each cell begin in `list`. */
  start: Uint32Array;
  list: Uint32Array;
}
const SIDE = 40;
const grids = new WeakMap<THREE.BufferGeometry, Grid>();
const v = new THREE.Vector3();

function sort(mesh: THREE.Mesh): Grid {
  const p = mesh.geometry.getAttribute('position'), ix = mesh.geometry.index, m = mesh.matrixWorld, n = Math.floor((ix ? ix.count : p.count) / 3), front = (mesh.material as THREE.Material).side === THREE.FrontSide;
  const all = new Float32Array(p.count * 3), at = new Float32Array(n * 9);
  for (let i = 0; i < p.count; i++) v.fromBufferAttribute(p, i).applyMatrix4(m).toArray(all, i * 3);
  let used = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      const c = (ix ? ix.getX(i * 3 + k) : i * 3 + k) * 3;
      for (let e = 0; e < 3; e++) at[used * 9 + k * 3 + e] = all[c + e];
    }
    const t = used * 9, area = (at[t + 3] - at[t]) * (at[t + 7] - at[t + 1]) - (at[t + 6] - at[t]) * (at[t + 4] - at[t + 1]);
    // Walls catch nothing that falls; nor do faces seen from behind.
    if (Math.abs(area) < 1e-6 || (front && area < 0)) continue;
    for (let k = 0; k < 9; k += 3) {
      x0 = Math.min(x0, at[t + k]); x1 = Math.max(x1, at[t + k]);
      y0 = Math.min(y0, at[t + k + 1]); y1 = Math.max(y1, at[t + k + 1]);
    }
    used++;
  }
  const kx = SIDE / Math.max(x1 - x0, 0.01), ky = SIDE / Math.max(y1 - y0, 0.01), start = new Uint32Array(SIDE * SIDE + 1), cell = (d: number) => Math.min(SIDE - 1, Math.max(0, Math.floor(d)));
  const each = (use: (cell: number, triangle: number) => void) => {
    for (let i = 0; i < used; i++) {
      const t = i * 9, ax = at[t], ay = at[t + 1], bx = at[t + 3], by = at[t + 4], cx = at[t + 6], cy = at[t + 7];
      const i0 = cell((Math.min(ax, bx, cx) - x0) * kx), i1 = cell((Math.max(ax, bx, cx) - x0) * kx), j0 = cell((Math.min(ay, by, cy) - y0) * ky), j1 = cell((Math.max(ay, by, cy) - y0) * ky);
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) use(j * SIDE + k, i);
    }
  };
  each((c) => void start[c + 1]++);
  for (let c = 0; c < SIDE * SIDE; c++) start[c + 1] += start[c];
  const list = new Uint32Array(start[SIDE * SIDE]), next = start.slice();
  each((c, i) => void (list[next[c]++] = i));
  return { at: at.slice(0, used * 9), x: x0, y: y0, kx, ky, start, list };
}

/** The highest point of a mesh, that doesn't move, under or over a place; or null. */
export function landsAt(mesh: THREE.Mesh, x: number, y: number): number | null {
  let g = grids.get(mesh.geometry);
  if (!g) grids.set(mesh.geometry, (g = sort(mesh)));
  const i = Math.floor((x - g.x) * g.kx), j = Math.floor((y - g.y) * g.ky);
  if (!(i >= 0 && j >= 0 && i < SIDE && j < SIDE)) return null;
  const { at } = g, c = j * SIDE + i;
  let best: number | null = null;
  for (let q = g.start[c]; q < g.start[c + 1]; q++) {
    const t = g.list[q] * 9, ax = at[t], ay = at[t + 1], ux = at[t + 3] - ax, uy = at[t + 4] - ay, wx = at[t + 6] - ax, wy = at[t + 7] - ay, px = x - ax, py = y - ay, area = ux * wy - wx * uy;
    const b = (px * wy - wx * py) / area, d = (ux * py - px * uy) / area;
    if (b < 0 || d < 0 || b + d > 1) continue;
    const z = at[t + 2] + (at[t + 5] - at[t + 2]) * b + (at[t + 8] - at[t + 2]) * d;
    if (best === null || z > best) best = z;
  }
  return best;
}
