// Parts for things on the ground: plates of armour, wheels, tracks, sandbags, crates. Metres, +X ahead, +Y to the left, +Z up, on the ground.
import * as THREE from 'three';
import { ball, bent, box, lathe, sheet, tube, turned, type P2, type P3 } from '../cars/kit';
import { Yard, type Mount } from '../ships/kit';
import { M, type Matter } from './coat';

/** A yard that knows the stuffs of the ground by their names. */
export class Works {
  readonly yard: Yard;
  constructor(readonly fine: boolean) {
    this.yard = new Yard(fine);
  }
  add(m: Matter, g: THREE.BufferGeometry, both = false): this {
    this.yard.add(M[m], g, both);
    return this;
  }
  /** Only on what is seen from nearby. */
  small(m: Matter, make: () => THREE.BufferGeometry, both = false): this {
    return this.fine ? this.add(m, make(), both) : this;
  }
  box(m: Matter, at: P3, size: P3, r = 0.012, both = false): this {
    return this.add(m, box(at, size, this.fine ? r : 0), both);
  }
  /** A bar between two points. */
  bar(m: Matter, a: P3, b: P3, r = 0.02, both = false, sides = 6): this {
    return this.add(m, tube([a, b], r, this.fine ? sides : 3), both);
  }
  mount(m: Mount, make: () => void, raised: () => void): this {
    this.yard.mount(m, make, () => this.yard.placed([m.pin[0], 0, m.pin[1]], 0, raised));
    return this;
  }
  placed(at: P3, turn: number, make: () => void, size = 1): this {
    this.yard.placed(at, turn, make, size);
    return this;
  }
}

/** A solid with this outline seen from its left (x, z), from y0 to y1. */
export function slab(outline: P2[], y0: number, y1: number, soft = 0.012): THREE.BufferGeometry {
  const s = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, z)));
  return new THREE.ExtrudeGeometry(s, { depth: y1 - y0 - 2 * soft, bevelEnabled: soft > 0, bevelSize: soft, bevelThickness: soft, bevelOffset: -soft, bevelSegments: 1 }).rotateX(Math.PI / 2).translate(0, y1 - soft, 0);
}
/** Flat plates between two rings of as many corners, with a lid. */
export function plates(low: P3[], high: P3[], floor = false): THREE.BufferGeometry {
  const p: number[] = [], n = low.length, tri = (...c: P3[]) => c.forEach((v) => p.push(...v));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(low[i], low[j], high[j]);
    tri(low[i], high[j], high[i]);
  }
  for (let i = 1; i < n - 1; i++) {
    tri(high[0], high[i], high[i + 1]);
    if (floor) tri(low[0], low[i + 1], low[i]);
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}
/** Ribs one behind the other: x, half the width, bottom, height, and how square (2 = round). Round on top, like a bonnet or a tilt. */
export function vault(ribs: [x: number, half: number, z: number, high: number, square?: number][], n = 20): THREE.BufferGeometry {
  const rows = ribs.map(([x, half, z, high, e = 2]): P3[] => Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI, c = Math.cos(a), s = Math.sin(a);
    return [x, half * Math.sign(c) * Math.abs(c) ** (2 / e), z + high * Math.abs(s) ** (2 / e)];
  }));
  const mid = ribs[ribs.length >> 1];
  return sheet(rows, [mid[0], 0, mid[2]]);
}
/** The same closed at one of its ribs. */
export const gable = (x: number, half: number, z: number, high: number, square = 2, n = 20): THREE.BufferGeometry => {
  const s = new THREE.Shape(Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI, c = Math.cos(a), q = Math.sin(a); return new THREE.Vector2(half * Math.sign(c) * Math.abs(c) ** (2 / square), z + high * Math.abs(q) ** (2 / square)); }));
  return new THREE.ShapeGeometry(s).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(x, 0, 0);
};

/** A lorry's wheel: tyre with its tread, rim with holes, hub and nuts. The outside looks to +y, or to −y. */
export function wheel(w: Works, x: number, y: number, r: number, wide: number, out: 1 | -1, twin = false): void {
  const h = wide / 2, rim = r * 0.6, seg = w.fine ? 32 : 12;
  for (const at of twin ? [y, y - out * (wide + 0.03)] : [y]) {
    w.add('dark', lathe([[-h * 0.7, rim * 0.95], [-h, rim * 1.12], [-h, r * 0.86], [-h * 0.78, r * 0.97], [-h * 0.3, r], [h * 0.3, r], [h * 0.78, r * 0.97], [h, r * 0.86], [h, rim * 1.12], [h * 0.7, rim * 0.95]], [x, at, r], 'y', seg));
    if (w.fine) for (let i = 0; i < 30; i++) for (const s of [1, -1]) w.add('dark', turned(box([x, at + s * h * 0.55, r * 2 - 0.004], [0.05, h * 0.75, 0.024], 0), 'y', (i + (s > 0 ? 0 : 0.5)) * (Math.PI / 15), [x, at, r]));
  }
  const p = (l: P2[]) => lathe(l.map(([a, b]): P2 => [a * out, b]), [x, y, r], 'y', seg);
  w.add('paint', p([[h * 0.75, rim * 1.02], [h * 0.8, rim * 0.92], [h * 0.15, rim * 0.86], [-h * 0.1, rim * 0.62], [h * 0.05, rim * 0.42], [h * 0.4, rim * 0.36], [h * 0.75, rim * 0.3], [h * 0.8, 0]]));
  if (!w.fine) return;
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; w.add('black', ball([x + Math.cos(a) * rim * 0.73, y + out * h * 0.02, r + Math.sin(a) * rim * 0.73], [rim * 0.11, 0.02, rim * 0.11], 8)); }
  for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * Math.PI * 2; w.add('gun', lathe([[0, 0.016], [0.022, 0.016], [0.022, 0]].map(([k, v]): P2 => [k * out, v]), [x + Math.cos(a) * rim * 0.46, y + out * h * 0.12, r + Math.sin(a) * rim * 0.46], 'y', 6)); }
}

/** A track round its wheels (x, z, radius), given in order: along the ground from the rear to the front, and back above. Link by link nearby. */
export function track(w: Works, circles: P3[], y: number, wide: number, pitch: number, sag = 0.03): void {
  const n = circles.length, at: P2[] = [], T = 0.035;
  const normals = circles.map((a, i) => {
    const b = circles[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), s = (a[2] - b[2]) / l, c = Math.sqrt(1 - s * s);
    return Math.atan2(c * (-dx / l) + s * (dz / l), c * (dz / l) + s * (dx / l));
  });
  circles.forEach(([x, z, r], i) => {
    const from = normals[(i + n - 1) % n], to = normals[i], turn = THREE.MathUtils.euclideanModulo(to - from, Math.PI * 2), k = turn > 6 ? 0 : Math.max(1, Math.ceil(turn / 0.12));
    for (let j = 0; j <= k; j++) { const a = from + (turn * j) / Math.max(1, k); at.push([x + Math.cos(a) * (r + T), z + Math.sin(a) * (r + T)]); }
  });
  // Evenly spaced along it.
  const long = at.map((p, i) => Math.hypot(at[(i + 1) % at.length][0] - p[0], at[(i + 1) % at.length][1] - p[1])), total = long.reduce((a, b) => a + b, 0), count = Math.round(total / (w.fine ? pitch : pitch * 2)), step = total / count, points: P2[] = [];
  let i = 0, gone = 0;
  for (let k = 0; k < count; k++) {
    while (gone + long[i] < k * step) gone += long[i++];
    const t = (k * step - gone) / long[i], p = at[i], q = at[(i + 1) % at.length], up = long[i] > 0.7 && p[1] > 0.5 ? sag * Math.sin(t * Math.PI * 4) ** 2 : 0;
    points.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t - up]);
  }
  if (!w.fine) {
    for (const s of [1, -1]) w.add('track', sheet([...points, points[0]].map(([x, z]): P3[] => [[x, s * (y - wide / 2), z], [x, s * (y + wide / 2), z]]), [0, 0, 0.5]));
    return;
  }
  points.forEach(([x, z], k) => {
    const [u, v] = points[(k + 1) % count], a = -Math.atan2(v - z, u - x), m = [(x + u) / 2, (z + v) / 2], put = (g: THREE.BufferGeometry) => w.add('track', g.rotateY(a).translate(m[0], y, m[1]), true);
    put(box([0, 0, 0], [step * 0.9, wide, 0.034], 0));
    put(box([step * 0.12, 0, -0.03], [0.03, wide * 0.94, 0.034], 0));
    for (const s of [1, -1]) put(box([step * 0.5, s * wide * 0.3, 0], [step * 0.3, wide * 0.24, 0.042], 0));
    if (k % 2 === 0) put(box([0, 0, 0.055], [0.035, 0.05, 0.085], 0));
  });
}
/** A wheel of a tank, both sides: a rim of rubber or steel, a dish and a hub; `teeth` for the one that drives. */
export function roadWheel(w: Works, x: number, z: number, r: number, y: number, wide: number, o: { teeth?: number; rubber?: boolean; holes?: number } = {}): void {
  const h = wide / 2, seg = w.fine ? 30 : 10, rim = o.rubber === false ? r : r * 0.86;
  for (const s of [1, -1]) for (const d of wide > 0.16 ? [h * 0.62, -h * 0.62] : [0]) {
    const at: P3 = [x, s * y + d, z], t = Math.min(0.07, h * 0.36);
    if (o.rubber !== false) w.add('dark', lathe([[-t, rim], [-t, r - 0.01], [-t + 0.01, r], [t - 0.01, r], [t, r - 0.01], [t, rim]], at, 'y', seg));
    w.add('paint', lathe([[t * s, rim], [t * 0.8 * s, rim * 0.9], [0, rim * 0.8], [0.012 * s, rim * 0.5], [t * 0.9 * s, rim * 0.36], [t * 1.5 * s, rim * 0.3], [t * 1.6 * s, 0]], at, 'y', seg));
    if (!w.fine) continue;
    for (let i = 0; i < (o.holes ?? 0); i++) { const a = (i / o.holes!) * Math.PI * 2; w.add('black', ball([x + Math.cos(a) * rim * 0.65, at[1] + s * 0.004, z + Math.sin(a) * rim * 0.65], [rim * 0.1, 0.014, rim * 0.1], 8)); }
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; w.add('gun', box([x + Math.cos(a) * rim * 0.4, at[1] + s * t * 1.1, z + Math.sin(a) * rim * 0.4], [0.025, 0.02, 0.025], 0)); }
    for (let i = 0; i < (o.teeth ?? 0); i++) w.add('track', turned(plates([[x - 0.035, at[1] - 0.012, z + r - 0.02], [x + 0.035, at[1] - 0.012, z + r - 0.02], [x + 0.035, at[1] + 0.012, z + r - 0.02], [x - 0.035, at[1] + 0.012, z + r - 0.02]], [[x - 0.012, at[1] - 0.012, z + r + 0.06], [x + 0.012, at[1] - 0.012, z + r + 0.06], [x + 0.012, at[1] + 0.012, z + r + 0.06], [x - 0.012, at[1] + 0.012, z + r + 0.06]]), 'y', (i / o.teeth!) * Math.PI * 2, [x, 0, z]));
  }
}

/** Numbers that are always the same, for what should look thrown together. */
export const dice = (seed: number) => () => { seed = (seed * 16807 + 11) % 2147483647; return seed / 2147483647; };
/** One sandbag: flat below, full in the middle, tied at one end. */
export function bag(w: Works, at: P3, turn: number, roll: () => number): void {
  const l = 0.33 + 0.05 * roll(), g = ball([0, 0, 0], [1, 1, 1], w.fine ? 12 : 6), p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], q = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e;
    p.setXYZ(i, q(x, 0.72) * l, q(y, 0.8) * 0.19, q(z, 0.7) * 0.095 * (z < 0 ? 0.85 : 1.12 - 0.12 * x * x));
  }
  g.computeVertexNormals();
  w.add('bags', turned(turned(g, 'x', (roll() - 0.5) * 0.25), 'z', turn + (roll() - 0.5) * 0.22).translate(...at));
}
/** A wall of bags round a place, from one angle to another. */
export function ringOfBags(w: Works, r: number, rows: number, from = 0, to = Math.PI * 2, seed = 7): void {
  const roll = dice(seed);
  for (let row = 0; row < rows; row++) for (const deep of row < rows - 1 ? [0, 1] : [0.5]) {
    const R = r + deep * 0.36 + row * 0.03, n = Math.round(((to - from) * R) / 0.62);
    for (let i = 0; i < n; i++) { const a = from + ((i + 0.5 * (row % 2) + 0.25) / n) * (to - from); bag(w, [Math.cos(a) * R, Math.sin(a) * R, 0.08 + row * 0.165 + 0.02 * roll()], a + Math.PI / 2, roll); }
  }
}
export function wallOfBags(w: Works, a: P2, b: P2, rows: number, seed = 3): void {
  const roll = dice(seed), long = Math.hypot(b[0] - a[0], b[1] - a[1]), turn = Math.atan2(b[1] - a[1], b[0] - a[0]), n = Math.round(long / 0.64);
  for (let row = 0; row < rows; row++) for (const deep of row < rows - 1 ? [-0.18, 0.18] : [0]) for (let i = 0; i < n - (row % 2); i++) {
    const t = (i + 0.5 + 0.5 * (row % 2)) / n;
    bag(w, [a[0] + (b[0] - a[0]) * t - Math.sin(turn) * deep, a[1] + (b[1] - a[1]) * t + Math.cos(turn) * deep, 0.08 + row * 0.165], turn, roll);
  }
}
/** A wooden box with battens and rope handles. */
export function crate(w: Works, at: P3, size: P3, turn = 0): void {
  const [l, b, h] = size;
  w.placed(at, turn, () => {
    w.box('boards', [0, 0, h / 2], [l, b, h], 0.006);
    if (!w.fine) return;
    for (const s of [1, -1]) {
      for (const x of [-l * 0.38, l * 0.38]) w.box('wood', [x, s * (b / 2 + 0.012), h / 2], [l * 0.09, 0.024, h], 0.004);
      for (const z of [h * 0.12, h * 0.88]) w.box('wood', [s * (l / 2 + 0.012), 0, z], [0.024, b, h * 0.13], 0.004);
      w.add('bags', tube(bent([[s * (l / 2 + 0.02), -b * 0.2, h * 0.62], [s * (l / 2 + 0.06), 0, h * 0.5], [s * (l / 2 + 0.02), b * 0.2, h * 0.62]], 8), 0.012, 5));
    }
    w.box('wood', [0, 0, h + 0.012], [l * 0.1, b, 0.024], 0.004);
  });
}
/** A steel drum of 200 litres, upright or on its side along y. */
export function drum(w: Works, at: P3, m: Matter = 'paint', lying = false): void {
  const l: P2[] = [[0, 0], [0, 0.27], [0.02, 0.292], [0.04, 0.285], [0.29, 0.285], [0.3, 0.3], [0.32, 0.285], [0.57, 0.285], [0.58, 0.3], [0.6, 0.285], [0.85, 0.285], [0.87, 0.292], [0.88, 0.27], [0.865, 0.26], [0.865, 0]];
  w.add(m, lathe(w.fine ? l : [[0, 0], [0, 0.29], [0.88, 0.29], [0.88, 0]], at, lying ? 'y' : 'z', w.fine ? 24 : 9));
  if (w.fine && !lying) w.add('gun', lathe([[0, 0.035], [0.02, 0.035], [0.02, 0]], [at[0] + 0.17, at[1], at[2] + 0.865], 'z', 10));
}
export function jerrycan(w: Works, at: P3, turn = 0): void {
  w.placed(at, turn, () => {
    w.box('paint', [0, 0, 0.21], [0.33, 0.15, 0.42], 0.035);
    if (w.fine) { for (const y of [-0.045, 0, 0.045]) w.bar('paint', [-0.09, y, 0.45], [0.06, y, 0.45], 0.011); w.box('gun', [0.12, 0, 0.44], [0.07, 0.06, 0.05], 0.01); }
  });
}
/** A lamp with its glass, looking ahead; the hooded slit of wartime. */
export function headlamp(w: Works, at: P3, r = 0.12): void {
  w.add('paint', lathe([[-r * 1.1, 0], [-r, r * 0.45], [-r * 0.4, r * 0.9], [0, r], [r * 0.12, r]], at, 'x', w.fine ? 20 : 8)).add('glass', lathe([[r * 0.08, r * 0.92], [r * 0.2, r * 0.6], [r * 0.24, 0]], at, 'x', w.fine ? 20 : 8));
}
/** Bent sheet over a wheel: from angle a0 to a1 (0 = ahead, up over the top), from y0 to y1. */
export const mudguard = (x: number, z: number, r: number, a0: number, a1: number, y0: number, y1: number, n = 12): THREE.BufferGeometry =>
  sheet(Array.from({ length: n + 1 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / n, c = Math.cos(a) * r + x, s = Math.sin(a) * r + z; return [[c, y0, s], [c, y1, s], [x + (c - x) * 0.94, y1, z + (s - z) * 0.94]] as P3[]; }), [x, (y0 + y1) / 2, z]);
/** Steps of a ladder and its two sides, straight up or leaning. */
export function ladder(w: Works, a: P3, b: P3, wide: number, across: P2, m: Matter = 'gun'): void {
  const [ax, ay] = [across[0] * wide / 2, across[1] * wide / 2], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 0.3);
  for (const s of [1, -1]) w.bar(m, [a[0] + s * ax, a[1] + s * ay, a[2]], [b[0] + s * ax, b[1] + s * ay, b[2]], 0.022);
  if (w.fine) for (let i = 1; i < n; i++) { const p = [0, 1, 2].map((k) => a[k] + ((b[k] - a[k]) * i) / n); w.bar(m, [p[0] - ax, p[1] - ay, p[2]], [p[0] + ax, p[1] + ay, p[2]], 0.014, false, 5); }
}
/** Posts and two rails through some points. */
export function railing(w: Works, points: P3[], m: Matter = 'gun', high = 1, every = 1.6, closed = false): void {
  const line = closed ? [...points, points[0]] : points;
  for (let i = 0; i < line.length - 1; i++) {
    const [a, b] = [line[i], line[i + 1]], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / every));
    for (const z of w.fine ? [high * 0.5, high] : [high]) w.bar(m, [a[0], a[1], a[2] + z], [b[0], b[1], b[2] + z], 0.02, false, 5);
    if (w.fine) for (let k = 0; k < n + (i === line.length - 2 && !closed ? 1 : 0); k++) { const p = [0, 1, 2].map((j) => a[j] + ((b[j] - a[j]) * k) / n) as P3; w.bar(m, p, [p[0], p[1], p[2] + high], 0.022, false, 5); }
  }
}
/** A window in a wall that looks along `out` (0 = +x, quarter turns): frame, panes, bars and a sill. */
export function windowIn(w: Works, at: P3, out: number, wide: number, high: number, o: { bars?: P2; frame?: Matter; sill?: boolean } = {}): void {
  w.placed(at, (out * Math.PI) / 2, () => {
    const f = o.frame ?? 'wood', [nx, nz] = o.bars ?? [2, 3];
    w.box('glass', [0.01, 0, high / 2], [0.05, wide, high], 0);
    if (!w.fine) return;
    for (const s of [1, -1]) { w.box(f, [0.035, s * (wide / 2), high / 2], [0.09, 0.08, high + 0.08], 0.008); w.box(f, [0.035, 0, high / 2 + s * (high / 2)], [0.09, wide + 0.08, 0.08], 0.008); }
    for (let i = 1; i < nx; i++) w.box(f, [0.045, -wide / 2 + (wide * i) / nx, high / 2], [0.05, 0.04, high], 0);
    for (let i = 1; i < nz; i++) w.box(f, [0.045, 0, (high * i) / nz], [0.05, wide, 0.035], 0);
    if (o.sill !== false) w.box('concrete', [0.09, 0, -0.08], [0.24, wide + 0.28, 0.08], 0.012);
  });
}
export { ball, bent, box, lathe, sheet, tube, turned, type P2, type P3 };
