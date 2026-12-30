// A house of a town (town.ts) that comes down. Its own walls and roof break into pieces, which fall, turn over and stay
// where they land with their windows and tiles on them; a heap of rubble grows inside, and some of the walls are left.
// The shader moves the pieces: each one knows where its middle is, when it lets go, where it is pushed and how high it ends.
import * as THREE from 'three';
import type { Corner, Plane } from './town';

/** The sort of surface of broken masonry; see `aKind` in town.ts. */
export const RAW = 5;
/** Lets go never, or belongs to the heap. */
const STAYS = 1e3, HEAP = -1;
export const FALL_GLSL = /* glsl */ `
  attribute vec4 aMiddle; // middle, and s until it lets go
  attribute vec4 aPush; // push east and north (m/s), dice, height where it ends
  attribute float aStart;
  attribute float aTurn; // 1: a wall, that ends lying down
  uniform float uClock;
  vec3 tumble(vec3 v, vec3 axis, float a) { return v * cos(a) + cross(axis, v) * sin(a) + axis * dot(axis, v) * (1.0 - cos(a)); }
  /** Moves a point and turns its normal. */
  void falling(inout vec3 at, inout vec3 n) {
    float age = uClock - aStart, t = age - aMiddle.w;
    if (aMiddle.w < 0.0) { at.z = mix(aPush.w, at.z, smoothstep(0.2, 2.0, age)); return; }
    if (t <= 0.0) {
      // It trembles before it goes.
      if (aMiddle.w < 100.0) at.xy += 0.05 * sin(age * 55.0 + aPush.z * 40.0) * min(1.0, age * 3.0);
      return;
    }
    // Masonry on its way down breaks what is under it: slower than in the air.
    float down = max(aMiddle.z - aPush.w, 0.05), last = sqrt(down / 3.6), k = min(t, last), part = k / last;
    vec2 slide = aPush.xy * (k + 0.25 * min(max(t - last, 0.0), 0.35));
    vec3 axis = length(aPush.xy) > 0.01 ? normalize(vec3(-aPush.y, aPush.x, 0.0)) : vec3(1.0, 0.0, 0.0), up = vec3(0.0, 0.0, 1.0);
    float turn = aTurn > 0.5 ? (1.15 + 0.65 * aPush.z) * part * part : 0.9 * (aPush.z - 0.5) * part, swing = (aPush.z - 0.5) * 1.6 * part;
    n = tumble(tumble(n, axis, turn), up, swing);
    at = vec3(aMiddle.xy + slide, aMiddle.z - down * part * part) + tumble(tumble(at - aMiddle.xyz, axis, turn), up, swing);
  }`;

type P2 = [number, number];
/** The part of an outline inside a square. */
function clip(poly: P2[], x0: number, y0: number, x1: number, y1: number): P2[] {
  const cut = (list: P2[], in_: (p: P2) => number): P2[] => list.flatMap((a, i) => {
    const b = list[(i + 1) % list.length], da = in_(a), db = in_(b), here: P2[] = da >= 0 ? [a] : [];
    if (da >= 0 !== db >= 0) here.push([a[0] + ((b[0] - a[0]) * da) / (da - db), a[1] + ((b[1] - a[1]) * da) / (da - db)]);
    return here;
  });
  return cut(cut(cut(cut(poly, (p) => p[0] - x0), (p) => x1 - p[0]), (p) => p[1] - y0), (p) => y1 - p[1]);
}
const area = (p: P2[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;

/** The pieces of a house, the heap and what is left standing. `blow`: where the explosion was; `start`: the clock when it begins. */
export function pieces(corners: readonly Corner[], planes: readonly Plane[], ground: number, style: number, seed: number, blow: THREE.Vector3, start: number, material: THREE.Material): THREE.Mesh {
  const at: number[] = [], facing: number[] = [], wall: number[] = [], kind: number[] = [], middle: number[] = [], push: number[] = [], turn: number[] = [];
  const { random, min, max, hypot, floor, ceil } = Math, [x0, y0] = corners[0];
  const top = (x: number, y: number) => min(...planes.map((p) => p[0] * (x - x0) + p[1] * (y - y0) + p[2]));
  const outline = corners.map((c): P2 => [c[0], c[1]]), xs = outline.map((p) => p[0]), ys = outline.map((p) => p[1]);
  const box = [min(...xs), min(...ys), max(...xs), max(...ys)], cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2, wide = max(box[2] - box[0], box[3] - box[1]);
  type Dot = { p: readonly [number, number, number]; w: readonly [number, number, number, number]; k: readonly [number, number, number] };
  let mid: number[], shove: number[], lies = 0;
  const tri = (a: Dot, b: Dot, c: Dot) => {
    const u = [0, 1, 2].map((i) => b.p[i] - a.p[i]), v = [0, 1, 2].map((i) => c.p[i] - a.p[i]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = hypot(n[0], n[1], n[2]) || 1;
    for (const d of [a, b, c]) {
      at.push(...d.p);
      facing.push(n[0] / l, n[1] / l, n[2] / l);
      wall.push(...d.w);
      kind.push(...d.k);
      middle.push(...mid);
      push.push(...shove);
      turn.push(lies);
    }
  };
  /** A slab: its face, the same behind, and the broken edge between them. */
  const slab = (face: Dot[], thick: readonly [number, number, number]) => {
    const raw = (d: Dot, back: boolean): Dot => ({ p: back ? [d.p[0] - thick[0], d.p[1] - thick[1], d.p[2] - thick[2]] : d.p, w: d.w, k: [style, seed, RAW] }), n = face.length;
    for (let i = 1; i < n - 1; i++) {
      tri(face[0], face[i], face[i + 1]);
      tri(raw(face[0], true), raw(face[i + 1], true), raw(face[i], true));
    }
    face.forEach((a, i) => {
      const b = face[(i + 1) % n];
      tri(raw(a, false), raw(a, true), raw(b, true));
      tri(raw(a, false), raw(b, true), raw(b, false));
    });
  };
  /** When and where to a piece goes: first those near the explosion, and outwards from the middle and from the blow. */
  const sets = (x: number, y: number, z: number, out: number, stays: boolean) => {
    const bx = x - blow.x, by = y - blow.y, far = hypot(bx, by), dx = x - cx, dy = y - cy, d = hypot(dx, dy) || 1, hard = 5 / (1 + far / 5);
    mid = [x, y, z, stays ? STAYS : 0.1 + far * 0.035 + random() * 0.35 + (z - ground) * 0.02];
    shove = [(dx / d) * out + (bx / (far || 1)) * hard * random(), (dy / d) * out + (by / (far || 1)) * hard * random(), random(), ground + 0.15 + random() * 0.9 + (out < 1 ? 0.9 : 0)];
  };

  // ---- Walls: panels with uneven joints.
  corners.forEach((a, i) => {
    const b = corners[(i + 1) % corners.length], dx = b[0] - a[0], dy = b[1] - a[1], long = hypot(dx, dy);
    if (long < 0.3) return;
    const nx = dy / long, ny = -dx / long, many = max(1, floor(long / (long > 40 ? 3.4 : 2.1))), eave = min(top(a[0], a[1]), top(b[0], b[1])), floors = max(1, floor(eave / 2.1));
    const h = (u: number) => top(a[0] + (dx * u) / long - nx * 0.02, a[1] + (dy * u) / long - ny * 0.02);
    const joint = Array.from({ length: floors + 1 }, (_, r) => Array.from({ length: many + 1 }, (_, c): P2 => {
      const edge = c === 0 || c === many, u = (long * c) / many + (edge ? 0 : (random() - 0.5) * 1.1);
      return [u, r === 0 ? -0.6 : r === floors ? h(u) : (eave * r) / floors + (random() - 0.5) * 0.9];
    }));
    for (let r = 0; r < floors; r++) for (let c = 0; c < many; c++) {
      const q = [joint[r][c], joint[r][c + 1], joint[r + 1][c + 1], joint[r + 1][c]], u = (q[0][0] + q[1][0]) / 2, v = (q[0][1] + q[2][1]) / 2, x = a[0] + (dx * u) / long, y = a[1] + (dy * u) / long;
      const near = hypot(x - blow.x, y - blow.y), corner = c === 0 || c === many - 1;
      sets(x, y, ground + v, 0.6 + random() * 2.4, r === 0 ? random() < (near < 5 ? 0.3 : corner ? 0.95 : 0.7) : r === 1 && near > 5 && random() < (corner ? 0.7 : 0.25));
      lies = 1;
      slab(q.map(([s, t]) => ({ p: [a[0] + (dx * s) / long, a[1] + (dy * s) / long, ground + t], w: [s, t, eave, long], k: [style, seed, a[2]] })), [nx * 0.35, ny * 0.35, 0]);
    }
  });

  // ---- The roof, and under it the heap.
  const size = max(1.9, wide / 12);
  for (let gx = floor(box[0] / size); gx < ceil(box[2] / size); gx++) for (let gy = floor(box[1] / size); gy < ceil(box[3] / size); gy++) {
    const cell = clip(outline, gx * size, gy * size, (gx + 1) * size, (gy + 1) * size);
    if (cell.length < 3 || area(cell) < 0.4) continue;
    const mx = cell.reduce((s, p) => s + p[0], 0) / cell.length, my = cell.reduce((s, p) => s + p[1], 0) / cell.length;
    const slope = planes.reduce((l, p) => (p[0] * (mx - x0) + p[1] * (my - y0) + p[2] < l[0] * (mx - x0) + l[1] * (my - y0) + l[2] ? p : l)), sort = hypot(slope[0], slope[1]) > 0.09 ? 4 : 3;
    sets(mx, my, ground + top(mx, my), random() * 0.9, false);
    lies = 0;
    slab(cell.map(([x, y]) => ({ p: [x, y, ground + top(x, y)], w: [slope[0], slope[1], top(x, y), 0], k: [style, seed, sort] })), [0, 0, 0.25]);
  }
  const step = max(1.5, wide / 14), high = min(3.4, 0.9 + top(cx, cy) * 0.16), hill = new Map<string, number>();
  const heap = (x: number, y: number) => {
    const key = `${x.toFixed(2)} ${y.toFixed(2)}`;
    if (!hill.has(key)) {
      // Lower towards the walls.
      const edge = min(...corners.map((a, i) => { const b = corners[(i + 1) % corners.length], ex = b[0] - a[0], ey = b[1] - a[1], t = min(1, max(0, ((x - a[0]) * ex + (y - a[1]) * ey) / (ex * ex + ey * ey || 1))); return hypot(x - a[0] - ex * t, y - a[1] - ey * t); }));
      hill.set(key, high * (0.25 + 0.75 * min(1, edge / 4)) * (0.45 + random() * 0.75));
    }
    return hill.get(key)!;
  };
  mid = [0, 0, 0, HEAP];
  shove = [0, 0, 0, ground - 0.5];
  lies = 0;
  for (let gx = floor(box[0] / step); gx < ceil(box[2] / step); gx++) for (let gy = floor(box[1] / step); gy < ceil(box[3] / step); gy++) {
    const cell = clip(outline, gx * step, gy * step, (gx + 1) * step, (gy + 1) * step);
    if (cell.length < 3) continue;
    const dots = cell.map(([x, y]): Dot => ({ p: [x, y, ground + heap(x, y)], w: [0, 0, 1, 0], k: [style, seed, RAW] }));
    for (let i = 1; i < dots.length - 1; i++) tri(dots[0], dots[i], dots[i + 1]);
  }

  const g = new THREE.BufferGeometry(), set = (name: string, list: number[], n: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(list, n));
  set('position', at, 3);
  set('normal', facing, 3);
  set('aWall', wall, 4);
  set('aKind', kind, 3);
  set('aMiddle', middle, 4);
  set('aPush', push, 4);
  set('aTurn', turn, 1);
  set('aStart', at.slice(0, at.length / 3).fill(start), 1);
  g.computeBoundingSphere();
  g.boundingSphere!.radius += 12;
  return new THREE.Mesh(g, material);
}
