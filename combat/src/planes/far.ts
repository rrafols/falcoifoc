// Simple versions of a mesh for aircraft in the distance: vertices closer together than `cell` become one,
// and the triangles that vanish with it are dropped. Rivet-sized parts disappear altogether.
import * as THREE from 'three';
import { viewAt } from './paint-map';

/** Cell (m) of each level, and from what distance (m, at the usual zoom) it is used: always under a pixel or so. */
export const LEVELS = [{ cell: 0.12, from: 260 }, { cell: 0.34, from: 720 }] as const;

function simplify(g: THREE.BufferGeometry, cell: number): THREE.BufferGeometry {
  const pos = g.getAttribute('position'), nor = g.getAttribute('normal'), uv = g.getAttribute('uv'), col = g.getAttribute('color'), home = g.getAttribute('home'), { index } = g;
  const cells = new Map<string, number>(), P: number[] = [], N: number[] = [], U: number[] = [], C: number[] = [], H: number[] = [], count: number[] = [], out: number[] = [];
  const vertex = (i: number): number => {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i), u = uv?.getX(i) ?? 0, v = uv?.getY(i) ?? 0;
    // Both faces of a thin wing stay apart, and so do the views of the paint (livery.ts).
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), face = az >= ax && az >= ay ? (nz > 0 ? 0 : 1) : ay >= ax ? (ny > 0 ? 2 : 3) : nx > 0 ? 4 : 5;
    // `col`: one of the colours of a palette, not to be mixed (detailed-parts.ts).
    let key = `${Math.round(x / cell)},${Math.round(y / cell)},${Math.round(z / cell)},${face},${col ? u : viewAt(u, v)}`, k = cells.get(key);
    // Two places of the sheet far apart, such as a frame without markings over a band: what lies between isn't theirs.
    for (let i = 0; i < 3 && k !== undefined && Math.hypot(U[k * 2] / count[k] - u, U[k * 2 + 1] / count[k] - v) > 0.06; i++) k = cells.get((key += '+'));
    if (k === undefined) {
      cells.set(key, (k = count.length));
      count.push(0);
      P.push(0, 0, 0);
      N.push(0, 0, 0);
      U.push(0, 0);
      if (home) H.push(0, 0, 0);
      if (col) C.push(col.getX(i), col.getY(i), col.getZ(i));
    }
    count[k]++;
    P[k * 3] += x, P[k * 3 + 1] += y, P[k * 3 + 2] += z;
    N[k * 3] += nx, N[k * 3 + 1] += ny, N[k * 3 + 2] += nz;
    if (home) H[k * 3] += home.getX(i), H[k * 3 + 1] += home.getY(i), H[k * 3 + 2] += home.getZ(i);
    U[k * 2] += u, U[k * 2 + 1] += v;
    return k;
  };
  const n = index ? index.count : pos.count;
  for (let i = 0; i + 2 < n; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => vertex(index ? index.getX(i + k) : i + k));
    if (a !== b && b !== c && a !== c) out.push(a, b, c);
  }
  count.forEach((k, i) => {
    for (let j = 0; j < 3; j++) {
      P[i * 3 + j] /= k;
      if (home) H[i * 3 + j] /= k;
    }
    for (let j = 0; j < 2; j++) U[i * 2 + j] /= k;
    const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1;
    for (let j = 0; j < 3; j++) N[i * 3 + j] /= l;
  });
  const s = new THREE.BufferGeometry();
  s.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  s.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  s.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  if (home) s.setAttribute('home', new THREE.Float32BufferAttribute(H, 3));
  if (col) s.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  s.setIndex(out);
  return s;
}

const made = new WeakMap<THREE.BufferGeometry, (THREE.BufferGeometry | null)[]>();
/** The mesh at a level of LEVELS; null = nothing left of it. */
export function farGeometry(g: THREE.BufferGeometry, level: number): THREE.BufferGeometry | null {
  let all = made.get(g);
  if (!all) {
    all = LEVELS.map(({ cell }) => {
      if (g instanceof THREE.CircleGeometry) return g; // the blur of a propeller
      const s = simplify(g, cell);
      return s.index!.count ? s : null;
    });
    made.set(g, all);
    const forget = () => {
      g.removeEventListener('dispose', forget);
      for (const s of all!) if (s !== g) s?.dispose();
      made.delete(g);
    };
    g.addEventListener('dispose', forget);
  }
  return all[level];
}

/** Makes them ahead of the first time they are seen, a mesh at a time so that the page stays responsive. */
export async function prepareFar(root: THREE.Object3D): Promise<void> {
  const all: THREE.BufferGeometry[] = [];
  root.traverse((o) => void ((o as THREE.Mesh).isMesh && all.push((o as THREE.Mesh).geometry)));
  let since = performance.now();
  for (const g of all) {
    if (!made.has(g)) farGeometry(g, 0);
    if (performance.now() - since < 6) continue;
    await new Promise((done) => setTimeout(done, 0));
    since = performance.now();
  }
}
