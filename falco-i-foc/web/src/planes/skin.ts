// Where a line meets the skin of an aircraft. Three's own raycast tests every triangle of every mesh
// (up to 58,000); here each geometry gets a tree of boxes the first time, shared by all aircraft of a type.
import * as THREE from 'three';

export interface SkinHit {
  object: THREE.Mesh;
  /** World frame. */
  point: THREE.Vector3;
  distance: number;
  /** Of the triangle, in the mesh's frame. */
  normal: THREE.Vector3;
}

const LEAF = 8; // triangles
const ray = new THREE.Ray(), back = new THREE.Matrix4(), at = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();

class Tree {
  /** Per node: the box (min, max). */
  private boxes: Float32Array;
  /** Per node: the first triangle and how many (leaf), or the right child and 0; the left child comes next. */
  private links: Uint32Array;
  private order: Uint32Array;
  /** Nine numbers per triangle, in the order of the leaves. */
  private corners: Float32Array;
  private nodes = 0;

  constructor(g: THREE.BufferGeometry) {
    const { position } = g.attributes, { index } = g, n = Math.floor((index ? index.count : position.count) / 3);
    const raw = new Float32Array(n * 9), mid = new Float32Array(n * 3);
    for (let t = 0; t < n; t++) {
      for (let k = 0; k < 3; k++) {
        const v = index ? index.getX(t * 3 + k) : t * 3 + k;
        raw[t * 9 + k * 3] = position.getX(v);
        raw[t * 9 + k * 3 + 1] = position.getY(v);
        raw[t * 9 + k * 3 + 2] = position.getZ(v);
      }
      for (let k = 0; k < 3; k++) mid[t * 3 + k] = raw[t * 9 + k] + raw[t * 9 + 3 + k] + raw[t * 9 + 6 + k];
    }
    this.order = Uint32Array.from({ length: n }, (_, i) => i);
    this.boxes = new Float32Array(Math.max(1, n) * 2 * 6);
    this.links = new Uint32Array(Math.max(1, n) * 2 * 2);
    if (n) this.build(0, n, raw, mid);
    this.corners = new Float32Array(n * 9);
    for (let i = 0; i < n; i++) this.corners.set(raw.subarray(this.order[i] * 9, this.order[i] * 9 + 9), i * 9);
    this.boxes = this.boxes.slice(0, this.nodes * 6);
    this.links = this.links.slice(0, this.nodes * 2);
  }

  private build(from: number, to: number, raw: Float32Array, mid: Float32Array): void {
    const node = this.nodes++, box = this.boxes, o = this.order, at = node * 6;
    const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < 3; k++) {
      box[at + k] = Infinity;
      box[at + 3 + k] = -Infinity;
    }
    for (let i = from; i < to; i++) {
      for (let j = 0; j < 9; j++) {
        const v = raw[o[i] * 9 + j], k = j % 3;
        if (v < box[at + k]) box[at + k] = v;
        if (v > box[at + 3 + k]) box[at + 3 + k] = v;
      }
      for (let k = 0; k < 3; k++) {
        const v = mid[o[i] * 3 + k];
        if (v < low[k]) low[k] = v;
        if (v > high[k]) high[k] = v;
      }
    }
    const size = [0, 1, 2].map((k) => high[k] - low[k]), axis = size.indexOf(Math.max(...size));
    if (to - from <= LEAF || !(size[axis] > 0)) {
      this.links[node * 2] = from;
      this.links[node * 2 + 1] = to - from;
      return;
    }
    o.subarray(from, to).sort((p, q) => mid[p * 3 + axis] - mid[q * 3 + axis]);
    const half = (from + to) >> 1;
    this.build(from, half, raw, mid);
    this.links[node * 2] = this.nodes;
    this.build(half, to, raw, mid);
  }

  /** The nearest triangle the ray meets less than `far` away along it (in the mesh's units), or -1. */
  nearest(r: THREE.Ray, side: THREE.Side, far: number): number {
    if (!this.nodes) return -1;
    const { origin: p, direction: d } = r, box = this.boxes, stack = [0];
    // Slightly larger boxes: rounding must not lose a triangle lying on their edge.
    const pad = 1e-4;
    let best = far, found = -1;
    while (stack.length) {
      const node = stack.pop()!, i = node * 6;
      let near = 0, end = best;
      for (let k = 0; k < 3 && near <= end; k++) {
        const from = k === 0 ? p.x : k === 1 ? p.y : p.z, dir = k === 0 ? d.x : k === 1 ? d.y : d.z, lo = box[i + k] - pad, hi = box[i + 3 + k] + pad;
        if (dir === 0) {
          if (from < lo || from > hi) near = Infinity;
          continue;
        }
        const u = (lo - from) / dir, v = (hi - from) / dir;
        near = Math.max(near, Math.min(u, v));
        end = Math.min(end, Math.max(u, v));
      }
      if (near > end) continue;
      const first = this.links[node * 2], count = this.links[node * 2 + 1];
      if (!count) {
        stack.push(first, node + 1);
        continue;
      }
      for (let t = first; t < first + count; t++) {
        this.triangle(t);
        const hit = side === THREE.BackSide ? r.intersectTriangle(c, b, a, true, at) : r.intersectTriangle(a, b, c, side === THREE.FrontSide, at);
        if (!hit) continue;
        const s = at.distanceTo(p);
        if (s > best || (s === best && found >= 0 && this.order[t] > this.order[found])) continue;
        best = s;
        found = t;
      }
    }
    if (found >= 0) r.at(best, at);
    return found;
  }
  private triangle(t: number): void {
    a.fromArray(this.corners, t * 9);
    b.fromArray(this.corners, t * 9 + 3);
    c.fromArray(this.corners, t * 9 + 6);
  }
  normal(t: number): THREE.Vector3 {
    this.triangle(t);
    return THREE.Triangle.getNormal(a, b, c, new THREE.Vector3());
  }
}

const trees = new WeakMap<THREE.BufferGeometry, Tree>();
function treeOf(g: THREE.BufferGeometry): Tree {
  let t = trees.get(g);
  if (!t) trees.set(g, (t = new Tree(g)));
  return t;
}

/** Painted skin: not the propeller (nor its see-through disc), struts, glass or bullet marks. */
function isSkin(o: THREE.Object3D): o is THREE.Mesh {
  if (!(o as THREE.Mesh).isMesh || !o.visible || o.userData.mark) return false;
  const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial;
  return !mat.transparent && !!mat.map;
}

/** Builds the trees of a model ahead of the first hit, a mesh at a time so that the page stays responsive. */
export async function prepareSkin(root: THREE.Object3D): Promise<void> {
  const meshes: THREE.Mesh[] = [];
  root.traverse((o) => void (isSkin(o) && meshes.push(o)));
  for (const m of meshes) {
    if (trees.has(m.geometry)) continue;
    treeOf(m.geometry);
    await new Promise((done) => setTimeout(done, 0));
  }
}

/** Where a line (world frame, unit direction) first meets one mesh within `far` metres. */
export function meetMesh(m: THREE.Mesh, from: THREE.Vector3, dir: THREE.Vector3, far: number): SkinHit | null {
  // The mesh may be scaled: its frame measures the ray differently.
  ray.origin.copy(from);
  ray.direction.copy(dir);
  ray.applyMatrix4(back.copy(m.matrixWorld).invert());
  const tree = treeOf(m.geometry), t = tree.nearest(ray, (m.material as THREE.Material).side, far * scaleAlong(dir));
  if (t < 0) return null;
  const point = at.clone().applyMatrix4(m.matrixWorld), distance = point.distanceTo(from);
  return distance > far ? null : { object: m, point, distance, normal: tree.normal(t) };
}
/** Length in the mesh's frame of a metre along `dir`. */
function scaleAlong(dir: THREE.Vector3): number {
  const e = back.elements;
  return Math.hypot(e[0] * dir.x + e[4] * dir.y + e[8] * dir.z, e[1] * dir.x + e[5] * dir.y + e[9] * dir.z, e[2] * dir.x + e[6] * dir.y + e[10] * dir.z);
}

/** Where a line first meets the skin of a model whose matrices are up to date. */
export function meetSkin(root: THREE.Object3D, from: THREE.Vector3, dir: THREE.Vector3, far: number): SkinHit | null {
  let best: SkinHit | null = null;
  root.traverse((o) => {
    if (!isSkin(o)) return;
    const hit = meetMesh(o, from, dir, best ? best.distance : far);
    if (hit && (!best || hit.distance < best.distance)) best = hit;
  });
  return best;
}
