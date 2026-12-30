// Geometry of the measured aircraft (detailed.ts): smooth hulls, wings, turned parts, tubes, with exact normals.
import * as THREE from 'three';
import type { Fin, Hull, P2, P3, Surface } from './details/format';

const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const RAD = Math.PI / 180;
export const add = (a: P3, b: P3, k = 1): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: P3): number => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: P3): P3 => {
  const l = length(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix = (a: P3, b: P3, k: number): P3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
/** A point and its normal. */
export type PN = [P3, P3];

/** Triangles with shared vertices; which way they face comes from the normals. */
export class Mesh {
  p: number[] = [];
  n: number[] = [];
  idx: number[] = [];

  get size(): number {
    return this.p.length / 3;
  }
  v(p: P3, n: P3): number {
    this.p.push(p[0], p[1], p[2]);
    this.n.push(n[0], n[1], n[2]);
    return this.size - 1;
  }
  private at = (a: number[], i: number): P3 => [a[i * 3], a[i * 3 + 1], a[i * 3 + 2]];
  tri(a: number, b: number, c: number): void {
    const p = this.at(this.p, a), face = cross(sub(this.at(this.p, b), p), sub(this.at(this.p, c), p));
    if (length(face) < 1e-9) return;
    const n = add(add(this.at(this.n, a), this.at(this.n, b)), this.at(this.n, c));
    if (dot(face, n) >= 0) this.idx.push(a, b, c);
    else this.idx.push(a, c, b);
  }
  quad(a: number, b: number, c: number, d: number): void {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  /** A surface through rows of points, all of the same length. `skip` leaves holes. */
  grid(rows: PN[][], closed = false, skip?: (i: number, j: number) => boolean): void {
    const m = rows[0].length, first = this.size;
    for (const r of rows) for (const [p, n] of r) this.v(p, n);
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < (closed ? m : m - 1); j++) {
      if (skip?.(i, j)) continue;
      const a = first + i * m + j, b = first + i * m + ((j + 1) % m);
      this.quad(a, b, b + m, a + m);
    }
  }
  /** The same without knowing the normals: they come from the points, away from `inside` (or towards `away`). */
  skin(rows: P3[][], away: (p: P3) => P3, closed = false): void {
    const R = rows.length, m = rows[0].length;
    this.grid(rows.map((r, i) => r.map((p, j): PN => {
      const u = sub(rows[Math.min(R - 1, i + 1)][j], rows[Math.max(0, i - 1)][j]);
      const w = closed ? sub(r[(j + 1) % m], r[(j + m - 1) % m]) : sub(r[Math.min(m - 1, j + 1)], r[Math.max(0, j - 1)]);
      let n = cross(u, w);
      const out = away(p);
      if (length(n) < 1e-9) n = out;
      return [p, unit(dot(n, out) < 0 ? [-n[0], -n[1], -n[2]] : n)];
    })), closed);
  }
  /** A flat (or nearly) polygon, facing `n`. */
  cap(ring: P3[], n: P3): void {
    const c = this.v(ring.reduce((a, p) => add(a, p, 1 / ring.length), [0, 0, 0] as P3), n), first = this.size;
    for (const p of ring) this.v(p, n);
    for (let j = 0; j < ring.length; j++) this.tri(c, first + j, first + ((j + 1) % ring.length));
  }
  /** Flat facets, each with its own corners. */
  facet(corners: P3[], out: P3): void {
    let n = unit(cross(sub(corners[1], corners[0]), sub(corners[2], corners[0])));
    if (dot(n, out) < 0) n = [-n[0], -n[1], -n[2]];
    const first = corners.map((p) => this.v(p, n))[0];
    for (let j = 2; j < corners.length; j++) this.tri(first, first + j - 1, first + j);
  }
  box(at: P3, size: P3, turn?: (p: P3) => P3): void {
    const h = size.map((s) => s / 2);
    for (const k of [0, 1, 2]) for (const s of [1, -1]) {
      const a = (k + 1) % 3, b = (k + 2) % 3, n: P3 = [0, 0, 0];
      n[k] = s;
      const ring = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([u, w]) => {
        const p: P3 = [0, 0, 0];
        p[k] = s * h[k], p[a] = u * h[a], p[b] = w * h[b];
        return add(turn ? turn(p) : p, at);
      });
      this.facet(ring, turn ? turn(n) : n);
    }
  }
  append(m: Mesh, side = 1, shift: P3 = [0, 0, 0]): this {
    const first = this.size;
    for (let i = 0; i < m.p.length; i += 3) {
      this.p.push(m.p[i] + shift[0], m.p[i + 1] * side + shift[1], m.p[i + 2] + shift[2]);
      this.n.push(m.n[i], m.n[i + 1] * side, m.n[i + 2]);
    }
    for (let i = 0; i < m.idx.length; i += 3) {
      const [a, b, c] = [m.idx[i], m.idx[i + 1], m.idx[i + 2]];
      if (side > 0) this.idx.push(first + a, first + b, first + c);
      else this.idx.push(first + a, first + c, first + b);
    }
    return this;
  }
  /** One of three's own shapes. */
  geometry(g: THREE.BufferGeometry): this {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), first = this.size;
    for (let i = 0; i < p.count; i++) this.v([p.getX(i), p.getY(i), p.getZ(i)], [n.getX(i), n.getY(i), n.getZ(i)]);
    for (let i = 0; i < (g.index?.count ?? p.count); i++) this.idx.push(first + (g.index ? g.index.getX(i) : i));
    g.dispose();
    return this;
  }

  /** Surface of revolution along X. From the rear to the front it faces outwards, the other way round inwards. */
  lathe(profile: P2[], at: P3, seg: number, crease = 32): this {
    const dirs = profile.slice(1).map((q, i): P2 => {
      const dx = q[0] - profile[i][0], dr = q[1] - profile[i][1], l = Math.hypot(dx, dr) || 1;
      return [-dr / l, dx / l];
    });
    for (let i = 0; i < dirs.length; i++) {
      // Shared normal where the outline bends little, two of them at an edge.
      const soft = (a: P2 | undefined, b: P2): P2 => {
        if (!a || a[0] * b[0] + a[1] * b[1] < Math.cos(crease * RAD)) return b;
        const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
        return [(a[0] + b[0]) / l, (a[1] + b[1]) / l];
      };
      const rows = ([[profile[i], soft(dirs[i - 1], dirs[i])], [profile[i + 1], soft(dirs[i + 1], dirs[i])]] as [P2, P2][]).map(([[x, r], [nx, nr]]) =>
        Array.from({ length: seg }, (_, j): PN => {
          const a = (j / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
          return [[at[0] + x, at[1] + r * c, at[2] + r * s], [nx, nr * c, nr * s]];
        }));
      this.grid(rows, true);
    }
    return this;
  }

  /** A tube through points; `flat` squeezes it across the airflow. */
  tube(points: P3[], radii: number | number[], seg: number, ends = true): this {
    const r = (i: number) => (Array.isArray(radii) ? radii[i] : radii);
    const dir = points.map((_, i) => unit(sub(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)])));
    let u = unit(cross(dir[0], Math.abs(dir[0][2]) < 0.8 ? [0, 0, 1] : [1, 0, 0]));
    const rows = points.map((p, i): PN[] => {
      u = unit(add(u, dir[i], -dot(u, dir[i])));
      const w = cross(dir[i], u);
      return Array.from({ length: seg }, (_, j) => {
        const a = (j / seg) * Math.PI * 2, n = add([u[0] * Math.cos(a), u[1] * Math.cos(a), u[2] * Math.cos(a)], w, Math.sin(a));
        return [add(p, n, r(i)), n];
      });
    });
    this.grid(rows, true);
    if (ends) {
      const last = points.length - 1;
      this.cap(rows[0].map(([p]) => p), [-dir[0][0], -dir[0][1], -dir[0][2]]);
      this.cap(rows[last].map(([p]) => p), dir[last]);
    }
    return this;
  }

  /** A streamlined strut: half its thickness and half its chord. */
  strut(a: P3, b: P3, half: number, wide: number): this {
    const y = unit(sub(b, a)), x = unit(add([1, 0, 0], y, -y[0])), z = cross(x, y);
    const shape: P2[] = [[1, 0], [0.8, 0.62], [0.35, 1], [-0.3, 0.8], [-1, 0], [-0.3, -0.8], [0.35, -1], [0.8, -0.62]];
    const rows = [a, b].map((p) => shape.map(([u, w]): PN => [add(add(p, x, u * wide), z, w * half), unit(add([x[0] * u * half, x[1] * u * half, x[2] * u * half], z, w * wide))]));
    this.grid(rows, true);
    this.cap(rows[0].map(([p]) => p), [-y[0], -y[1], -y[2]]);
    this.cap(rows[1].map(([p]) => p), y);
    return this;
  }
  ball(at: P3, size: P3, seg: number): this {
    return this.geometry(new THREE.SphereGeometry(1, seg, Math.max(4, Math.round(seg * 0.6))).rotateX(Math.PI / 2).scale(...size).translate(...at));
  }
}

/** Value and slope of a curve. */
type Curve = (x: number, side?: number) => [number, number];

/** Smooth through every point without ever going beyond them (Fritsch-Carlson), with a corner at `edge`. */
export function curve(xs: number[], ys: number[], edge: boolean[] = [], straight = Infinity): Curve {
  const n = xs.length, d: number[] = [], before: number[] = [], after: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / Math.max(1e-6, xs[i + 1] - xs[i]));
  // Long stretches are meant to be straight (a tapered wing between two ribs).
  const long = d.map((_, i) => xs[i + 1] - xs[i] >= straight);
  const end = (i: number, j: number) => (j < 0 || j >= n - 1 ? d[i] : clamp(1.5 * d[i] - 0.5 * d[j], Math.min(0, 3 * d[i]), Math.max(0, 3 * d[i])));
  for (let i = 0; i < n; i++) {
    const l = i - 1, r = i;
    if (i === 0 || i === n - 1 || edge[i] || (long[l] && long[r])) {
      before.push(l < 0 ? 0 : long[l] ? d[l] : end(l, edge[l] ? -1 : l - 1));
      after.push(r > n - 2 ? 0 : long[r] ? d[r] : end(r, edge[r + 1] ? -1 : r + 1));
    } else {
      let m = 0;
      if (long[l]) m = d[l];
      else if (long[r]) m = d[r];
      else if (d[l] * d[r] > 0) {
        const h0 = xs[i] - xs[l], h1 = xs[i + 1] - xs[i], a = 2 * h1 + h0, b = h1 + 2 * h0;
        m = (a + b) / (a / d[l] + b / d[r]);
      }
      before.push(m), after.push(m);
    }
  }
  return (x, side = 1) => {
    let i = 0;
    while (i < n - 2 && (side > 0 ? x >= xs[i + 1] - 1e-9 : x > xs[i + 1] + 1e-9)) i++;
    const h = Math.max(1e-6, xs[i + 1] - xs[i]), t = clamp((x - xs[i]) / h, 0, 1), m1 = after[i], m2 = before[i + 1], t2 = t * t, t3 = t2 * t;
    if (long[i]) return [lerp(ys[i], ys[i + 1], t), d[i]];
    return [
      (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m1 + (3 * t2 - 2 * t3) * ys[i + 1] + (t3 - t2) * h * m2,
      ((6 * t2 - 6 * t) * (ys[i] - ys[i + 1])) / h + (3 * t2 - 4 * t + 1) * m1 + (3 * t2 - 2 * t) * m2,
    ];
  };
}

/** As few of the values `xs` as draw every curve to within `tol`; `keep` stay in any case. */
export function thin(xs: number[], curves: ((x: number) => number)[], tol: number, keep: number[]): number[] {
  const pts = [...new Set([...xs, ...keep])].sort((a, b) => a - b).filter((x, i, all) => !i || x - all[i - 1] > 1e-7 || keep.includes(x));
  const held = new Set(keep.map((k) => pts.indexOf(k)));
  const val = curves.map((f) => pts.map(f)), use = new Set([0, pts.length - 1, ...held]);
  const split = (a: number, b: number): void => {
    let worst = tol, at = -1;
    for (const v of val) {
      const dx = pts[b] - pts[a], dy = v[b] - v[a], l = Math.hypot(dx, dy) || 1;
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs((pts[i] - pts[a]) * dy - (v[i] - v[a]) * dx) / l;
        if (d > worst) [worst, at] = [d, i];
      }
    }
    if (at < 0) return;
    use.add(at);
    split(a, at);
    split(at, b);
  };
  const fixed = [...use].filter((i) => i >= 0).sort((a, b) => a - b);
  for (let i = 1; i < fixed.length; i++) split(fixed[i - 1], fixed[i]);
  return [...use].filter((i) => i >= 0).sort((a, b) => a - b).map((i) => pts[i]);
}

/** A hull as a function: any cross-section, any point of it. */
export class HullShape {
  readonly y: number;
  readonly x0: number;
  readonly x1: number;
  readonly edges: number[];
  private f: Record<'w' | 'z' | 'top' | 'bottom' | 'et' | 'eb', Curve>;

  constructor(readonly hull: Hull) {
    const st = [...hull.stations].sort((a, b) => a.x - b.x), xs = st.map((s) => s.x), edge = st.map((s) => !!s.edge);
    const c = (v: (s: (typeof st)[0]) => number) => curve(xs, st.map(v), edge);
    this.y = hull.y ?? 0;
    this.x0 = xs[0];
    this.x1 = xs[xs.length - 1];
    this.edges = xs.filter((_, i) => edge[i] && i > 0 && i < xs.length - 1);
    this.f = {
      w: c((s) => s.w), z: c((s) => s.z), top: c((s) => s.z + s.top), bottom: c((s) => s.z - s.bottom),
      et: c((s) => Math.max(1.05, s.eTop ?? 2)), eb: c((s) => Math.max(1.05, s.eBottom ?? 2)),
    };
  }
  top = (x: number): number => this.f.top(x)[0];
  bottom = (x: number): number => this.f.bottom(x)[0];
  width = (x: number): number => Math.max(0.001, this.f.w(x)[0]);
  middle = (x: number): number => this.f.z(x)[0];

  /** Angle from the widest point: 90° = top, -90° = bottom; `side` of the centre line. */
  point(x: number, angle: number, side = 1, before = 1): PN {
    const s = Math.sin(angle), c = Math.max(0, Math.cos(angle)), up = s >= 0;
    const [w, dw] = this.f.w(x, before), [z, dz] = this.f.z(x, before), [edge, de] = (up ? this.f.top : this.f.bottom)(x, before), e = (up ? this.f.et : this.f.eb)(x, before)[0];
    const q = 2 / e, a = c ** q, b = Math.abs(s) ** q, W = Math.max(0.001, w), h = Math.max(0.001, Math.abs(edge - z)), sg = up ? 1 : -1;
    const ny = c ** (2 - q) / W, nz = (sg * Math.abs(s) ** (2 - q)) / h;
    const l = Math.hypot(ny, nz) || 1, slope = (ny * dw * a + nz * (dz + (de - dz) * b)) / l;
    return [[x, this.y + side * W * a, z + sg * h * b], unit([-slope, (side * ny) / l, nz / l])];
  }
  /** Half-width at a height. */
  halfAt(x: number, height: number): number {
    const z = this.middle(x), up = height >= z, h = up ? this.top(x) - z : z - this.bottom(x), e = (up ? this.f.et : this.f.eb)(x)[0], k = Math.abs(height - z) / Math.max(0.001, h);
    return k >= 1 ? 0 : this.width(x) * (1 - k ** e) ** (1 / e);
  }
  /** The angle of the point of the upper half nearest to (half-width, height). */
  angleOf(x: number, w: number, z: number): number {
    let best = Infinity, at = 0;
    for (let i = 0; i <= 90; i++) {
      const [, y, h] = this.point(x, i * RAD)[0], d = Math.hypot(y - this.y - w, h - z);
      if (d < best) [best, at] = [d, i];
    }
    return at * RAD;
  }
  /** Where to cut it into rings. */
  rings(tol: number, keep: number[] = []): number[] {
    const n = 220, xs = Array.from({ length: n + 1 }, (_, i) => {
      // Closer together at both ends, which may be round.
      const t = i / n;
      return lerp(this.x0, this.x1, t < 0.1 ? 10 * t * t : t > 0.9 ? 1 - 10 * (1 - t) ** 2 : t);
    });
    return thin(xs, [this.width, this.top, this.bottom, this.middle], tol, [...this.edges, ...keep.filter((x) => x > this.x0 && x < this.x1)]);
  }
}

/** A hole in the top of a hull: its edge follows (half-width, height) from x0 to x1. */
export interface Opening {
  x0: number;
  x1: number;
  edge(x: number): P2;
}

export interface Quality {
  /** How far (m) a facet may be from the true surface. */
  tol: number;
  lite: boolean;
  /** Several engines or crew: each with fewer facets. */
  several?: boolean;
}
export const around = (r: number, q: Quality): number => clamp(Math.ceil(Math.PI / Math.acos(1 - Math.min(0.5, q.tol / Math.max(0.01, r)))) & ~1, 6, 64) + 2;

/** The outside of a hull, closed at both ends unless something goes in or out there. Returns the angle of the edge of the openings. */
export function hullMesh(out: Mesh, h: HullShape, q: Quality, openings: Opening[] = []): (x: number) => number {
  const { x0, x1 } = h, fine = 1e-4, keep = openings.flatMap((o) => [o.x0, o.x1]);
  const xs = h.rings(q.tol, keep);
  const M = around(Math.max(...xs.map((x) => Math.max(h.width(x), (h.top(x) - h.bottom(x)) / 2))), q) / 2;
  const base = Array.from({ length: M + 1 }, (_, j) => (-90 + (180 * j) / M) * RAD);
  // The row of points that follows the edge of the openings.
  const sorted = [...openings].sort((a, b) => a.x0 - b.x0), cut = (o: Opening, x: number) => clamp(h.angleOf(x, ...o.edge(x)), 4 * RAD, 86 * RAD);
  const angle = (x: number): number => {
    let last: Opening | null = null;
    for (const o of sorted) {
      if (x < o.x0) {
        if (!last) return cut(o, o.x0);
        return lerp(cut(last, last.x1), cut(o, o.x0), (x - last.x1) / (o.x0 - last.x1));
      }
      if (x <= o.x1) return cut(o, x);
      last = o;
    }
    return last ? cut(last, last.x1) : 0;
  };
  let row = M;
  if (sorted.length) {
    const want = sorted.reduce((s, o) => s + cut(o, (o.x0 + o.x1) / 2), 0) / sorted.length;
    row = base.reduce((b, a, j) => (a > 0.01 && j < M && Math.abs(a - want) < Math.abs(base[b] - want) ? j : b), M - 1);
  }
  const ring = (x: number, side: number, before: number): PN[] => {
    let angles = base;
    if (sorted.length) {
      const near = Math.min(...sorted.map((o) => Math.max(o.x0 - x, x - o.x1, 0))), k = clamp(1 - near / 0.8, 0, 1), to = lerp(base[row], angle(x), k), from = base[row];
      angles = base.map((a) => (a <= 0 ? a : a <= from ? (a * to) / from : to + ((a - from) * (Math.PI / 2 - to)) / (Math.PI / 2 - from)));
    }
    return angles.map((a) => h.point(x, a, side, before));
  };
  for (const side of [1, -1]) {
    let rows: PN[][] = [], at: number[] = [];
    const flush = () => {
      if (rows.length > 1) out.grid(rows, false, (i, j) => j >= row && sorted.some((o) => at[i] >= o.x0 - fine && at[i + 1] <= o.x1 + fine));
      rows = [], at = [];
    };
    for (const x of xs) {
      rows.push(ring(x, side, x === x0 ? 1 : -1));
      at.push(x);
      if (!h.edges.includes(x)) continue;
      flush();
      rows.push(ring(x, side, 1));
      at.push(x);
    }
    flush();
  }
  for (const [x, dir, open] of [[x0, -1, h.hull.outlet], [x1, 1, h.hull.intake]] as const) {
    if (open) continue;
    const r = [...ring(x, 1, dir === -1 ? 1 : -1), ...ring(x, -1, dir === -1 ? 1 : -1).reverse()];
    out.cap(r.map(([p]) => p), [dir, 0, 0]);
  }
  return angle;
}

/** What is seen inside an open end: a rounded lip, the walls and the bottom. Returns the lip, to be painted, and the inside. */
export function mouth(h: HullShape, front: boolean, depth: number, q: Quality): { lip: Mesh; inside: Mesh; bottom: number } {
  const lip = new Mesh(), inside = new Mesh(), x = front ? h.x1 : h.x0, dir = front ? -1 : 1;
  const N = around(Math.max(h.width(x), (h.top(x) - h.bottom(x)) / 2), q);
  const small = Math.min(h.width(x), (h.top(x) - h.bottom(x)) / 2), t = clamp(small * (front ? 0.09 : 0.04), 0.004, 0.035);
  const ring = Array.from({ length: N }, (_, j) => {
    const a = (j / N) * 360 - 90, up = a <= 90 ? a : 180 - a;
    return h.point(x, up * RAD, a <= 90 ? 1 : -1, front ? -1 : 1);
  });
  /** Moved inwards by `d`, and along the hull. */
  const shift = (d: number, dx: number, n: (out: P3) => P3): PN[] => ring.map(([p, m]) => {
    const flat = unit([0, m[1], m[2]]), k = Math.min(1, small / Math.max(0.01, d) - 0.2);
    return [[p[0] + dir * dx, p[1] - flat[1] * d * k, p[2] - flat[2] * d * k], unit(n(flat))];
  });
  lip.grid([ring, shift(t * 0.35, -t * 0.45, (m) => [-dir * 1, m[1], m[2]]), shift(t, -t * 0.1, (m) => [-dir * 1, -m[1] * 0.7, -m[2] * 0.7]), shift(t * 1.25, t * 1.5, (m) => [0, -m[1], -m[2]])], true);
  const back = shift(t * 1.25 + small * (front ? 0.02 : 0.08), depth, (m) => [0, -m[1], -m[2]]);
  inside.grid([shift(t * 1.25, t * 1.5, (m) => [0, -m[1], -m[2]]), back], true);
  inside.cap(back.map(([p]) => p), [-dir, 0, 0]);
  return { lip, inside, bottom: x + dir * depth };
}

/** The planform of a wing or fin at one place along it. */
export interface Cut {
  lead: number;
  chord: number;
  z: number;
  /** Greatest thickness, in metres. */
  thick: number;
  /** Radians, leading edge up. */
  twist: number;
}

/** A wing, tailplane or fin as a function of the place along it. */
export class Foil {
  private camber: number;
  private camberAt: number;
  constructor(
    readonly from: number, readonly to: number, private cut: (s: number, side: number) => Cut,
    /** From the foil's own axes (x, along, across) to the body's. */
    readonly place: (x: number, s: number, h: number) => P3, readonly corners: number[], camber = 0, camberAt = 0.4,
  ) {
    this.camber = camber;
    this.camberAt = clamp(camberAt, 0.1, 0.9);
  }

  /** The tip, if blunt, is rounded over this length. */
  round = 0;
  at(s: number, side = 1): Cut {
    const c = this.cut(s, side);
    if (!this.round || s <= this.to - this.round) return c;
    const k = (s - this.to + this.round) / this.round;
    return { ...c, thick: c.thick * Math.sqrt(Math.max(0, 1 - k * k)) };
  }
  /** Heights of the camber line and of the skin over it, at a share of the chord. */
  section(c: Cut, u: number): [number, number] {
    const m = this.camber, p = this.camberAt;
    const line = m === 0 ? 0 : u < p ? (m / p ** 2) * (2 * p * u - u * u) : (m / (1 - p) ** 2) * (1 - 2 * p + 2 * p * u - u * u);
    const half = 5 * c.thick * Math.max(0, 0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4);
    return [line * c.chord, half + 0.0012 * u];
  }
  /** `f` runs from -π (trailing edge, below) over 0 (leading edge) to π (trailing edge, above). */
  point(s: number, f: number, side = 1): P3 {
    const c = this.at(s, side), u = (1 - Math.cos(f)) / 2, [line, half] = this.section(c, u);
    return this.on(c, s, u, line + (f >= 0 ? half : -half));
  }
  on(c: Cut, s: number, u: number, h: number): P3 {
    const dx = (0.25 - u) * c.chord, cos = Math.cos(c.twist), sin = Math.sin(c.twist);
    return this.place(c.lead - 0.25 * c.chord + dx * cos - h * sin, s, c.z + h * cos + dx * sin);
  }
  pn(s: number, f: number, side = 1): PN {
    const e = 0.004, ds = (this.to - this.from) * 0.0015 * side, s2 = clamp(s + ds, this.from, this.to), back = s2 === s;
    const p = this.point(s, f, side), across = sub(this.point(s, f + e, side), this.point(s, f - e, side));
    const along = back ? sub(p, this.point(s - ds, f, side)) : sub(this.point(s2, f, side), p);
    // Outwards along the span × from below to above.
    const n = cross(along, across), flip = side * this.hand;
    return [p, length(n) < 1e-12 ? unit(sub(p, this.on(this.at(s, side), s, 0.4, 0))) : unit([n[0] * flip, n[1] * flip, n[2] * flip])];
  }
  /** Whether `place` keeps the hand of the axes. */
  hand = 1;

  /** Where to put the ribs of the mesh between two places. */
  rows(a: number, b: number, tol: number): number[] {
    const n = 60, xs = Array.from({ length: n + 1 }, (_, i) => lerp(a, b, i / n));
    if (this.round && b > this.to - this.round) for (const k of [0.5, 0.8, 0.95]) xs.push(this.to - this.round * (1 - k));
    const keep = this.corners.filter((x) => x > a && x < b);
    if (b >= this.to - 1e-6) for (let i = 1; i <= 5; i++) xs.push(b - ((b - a) / n) * 0.5 ** i);
    if (this.round && b > this.to - this.round) keep.push(...[0, 0.5, 0.8, 0.95].map((k) => this.to - this.round * (1 - k)).filter((x) => x > a && x < b));
    return thin(xs, [(s) => this.at(s).lead, (s) => this.at(s).lead - this.at(s).chord, (s) => this.at(s).z, (s) => this.at(s).twist * this.at(s).chord], tol, keep);
  }
}

/** The angle `f` of a share of the chord. */
const share = (u: number): number => Math.acos(clamp(1 - 2 * u, -1, 1));

/** From a surface with ribs; `side` = -1 for the right-hand one. */
export function wingFoil(s: Surface): Foil {
  // Nothing beyond the point where both edges meet.
  const all = [...s.ribs].sort((a, b) => a.y - b.y), last = all.findIndex((q) => q.chord < 0.02), r = last > 1 ? all.slice(0, last + 1).map((q) => ({ ...q, chord: Math.max(0.002, q.chord) })) : all, ys = r.map((q) => q.y), from = ys[0], to = ys[ys.length - 1];
  const straight = (to - from) * 0.13;
  const c = (v: (q: (typeof r)[0]) => number) => curve(ys, r.map(v), [], straight);
  const lead = c((q) => q.lead), trail = c((q) => q.lead - q.chord), z = c((q) => q.z), thick = c((q) => q.thick * q.chord), twist = c((q) => (q.twist ?? 0) * RAD);
  // A bend between two long stretches is a real corner.
  const corners = ys.filter((_, i) => i > 0 && i < ys.length - 1 && ys[i] - ys[i - 1] >= straight && ys[i + 1] - ys[i] >= straight);
  const foil = new Foil(from, to, (y, side) => {
    const l = lead(y, side)[0];
    return { lead: l, chord: Math.max(0.01, l - trail(y, side)[0]), z: z(y, side)[0], thick: Math.max(0.002, thick(y, side)[0]), twist: twist(y, side)[0] };
  }, (x, y, h) => [x, y, h], corners, s.camber ?? 0.02, s.camberAt ?? 0.35);
  foil.round = clamp(foil.at(to).thick * 0.75, 0.004, (to - from) * 0.06);
  return foil;
}

/** Rounds an outline: smooth where it turns little, sharp at real corners. */
function smoothOutline(pts: P2[], closed: boolean): P2[] {
  const n = pts.length, out: P2[] = [], at = (i: number) => pts[closed ? (i + n) % n : clamp(i, 0, n - 1)];
  const turn = (i: number) => {
    const [a, b, c] = [at(i - 1), at(i), at(i + 1)], u = [b[0] - a[0], b[1] - a[1]], w = [c[0] - b[0], c[1] - b[1]];
    return Math.abs(Math.atan2(u[0] * w[1] - u[1] * w[0], u[0] * w[0] + u[1] * w[1])) / RAD;
  };
  const slope = (i: number, d: P2, len: number): P2 => {
    if (turn(i) > 38 || (!closed && (i === 0 || i === n - 1))) return d;
    const [a, b, c] = [at(i - 1), at(i), at(i + 1)], l1 = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, l2 = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
    // Weighted by the nearer neighbour, so that a long straight side stays straight.
    const t: P2 = [((b[0] - a[0]) / l1) * l2 + ((c[0] - b[0]) / l2) * l1, ((b[1] - a[1]) / l1) * l2 + ((c[1] - b[1]) / l2) * l1], l = Math.hypot(...t) || 1;
    return [(t[0] / l) * len, (t[1] / l) * len];
  };
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = at(i), b = at(i + 1), d: P2 = [b[0] - a[0], b[1] - a[1]], len = Math.hypot(...d);
    const m1 = slope(i, d, len), m2 = slope(i + 1 === n && closed ? 0 : i + 1, d, len), steps = 10;
    for (let k = 0; k < steps; k++) {
      const t = k / steps, t2 = t * t, t3 = t2 * t, h = (j: 0 | 1) => (2 * t3 - 3 * t2 + 1) * a[j] + (t3 - 2 * t2 + t) * m1[j] + (3 * t2 - 2 * t3) * b[j] + (t3 - t2) * m2[j];
      out.push([h(0), h(1)]);
    }
  }
  if (!closed) out.push(pts[n - 1]);
  return out;
}

/** From the outline of a fin, along z. Its hinge is at `hinge(z)` of the chord: 0 or less = all rudder, 1 or more = all fin. */
export function finFoil(f: Fin, side: number): { foil: Foil; hinge: (z: number) => number; hingeX: (z: number) => number; breaks: number[] } {
  const outline = smoothOutline(f.outline, true), zs = outline.map((p) => p[1]), low = Math.min(...zs), high = Math.max(...zs), n = outline.length;
  const known = new Map<number, P2>();
  const ends = (z: number): P2 => {
    const inside = clamp(z, low + 1e-4, high - 1e-4);
    let e = known.get(inside);
    if (e) return e;
    let front = -Infinity, back = Infinity;
    for (let i = 0; i < n; i++) {
      const [a, b] = [outline[i], outline[(i + 1) % n]];
      if ((a[1] - inside) * (b[1] - inside) > 0 || a[1] === b[1]) continue;
      const x = lerp(a[0], b[0], (inside - a[1]) / (b[1] - a[1]));
      front = Math.max(front, x), back = Math.min(back, x);
    }
    known.set(inside, (e = [front, back]));
    return e;
  };
  const lean = Math.tan((f.lean ?? 0) * RAD), y = (f.y ?? 0) * side;
  const foil = new Foil(low, high, (z) => {
    const [front, back] = ends(z), k = clamp((z - low) / (high - low), 0, 1);
    return { lead: front, chord: Math.max(0.01, front - back), z: 0, thick: Math.max(0.004, Math.min(lerp(f.thick[0], f.thick[1], k), (front - back) * 0.3)), twist: 0 };
  }, (x, z, h) => [x, y + h + (y ? side : 1) * lean * (z - low), z], []);
  foil.hand = -1; // y and z change places
  foil.round = clamp(foil.at(high).thick * 1.1, 0.01, (high - low) * 0.08);
  // Two points at nearly the same height are a step: made exactly one.
  const line = [...f.hinge].sort((a, b) => a[1] - b[1]).map((p): P2 => [...p]), steps: number[] = [];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    if (b[1] - a[1] > 0.03 || Math.abs(b[0] - a[0]) < Math.max(0.05, (b[1] - a[1]) * 3)) continue;
    steps.push((a[1] = b[1] = (a[1] + b[1]) / 2));
  }
  const hingeX = (z: number): number => {
    if (!line.length) return -Infinity;
    if (line.length === 1) return line[0][0];
    let i = 1;
    while (i < line.length - 1 && line[i][1] < z) i++;
    const [a, b] = [line[i - 1], line[i]];
    return Math.abs(b[1] - a[1]) < 1e-4 ? b[0] : lerp(a[0], b[0], clamp((z - a[1]) / (b[1] - a[1]), -0.5, 1.5));
  };
  const hinge = (z: number): number => {
    const c = foil.at(z);
    return (c.lead - hingeX(z)) / c.chord;
  };
  // Where the hinge enters or leaves the outline, or jumps.
  const kind = (z: number) => {
    const h = hinge(z);
    return h < 0.03 ? 0 : h > 0.97 ? 2 : 1;
  };
  const breaks = steps.filter((z) => z > low + 0.01 && z < high - 0.01), count = 160;
  for (let i = 1, was = kind(low + 1e-3); i <= count; i++) {
    let a = lerp(low + 1e-3, high - 1e-3, (i - 1) / count), b = lerp(low + 1e-3, high - 1e-3, i / count);
    const now = kind(b);
    if (now === was) continue;
    for (let k = 0; k < 14; k++) {
      const m = (a + b) / 2;
      if (kind(m) === was) a = m;
      else b = m;
    }
    breaks.push((a + b) / 2);
    was = now;
  }
  return { foil, hinge, hingeX, breaks: breaks.sort((a, b) => a - b).filter((z, i) => !i || z - breaks[i - 1] > 1e-3) };
}

export interface FoilQuality extends Quality {
  /** Points along the upper side. */
  points: number;
}
/** The skin of a stretch of a foil, up to a share of the chord (`until`), and the wall that closes it there. */
export function foilSkin(skin: Mesh, dark: Mesh, foil: Foil, a: number, b: number, q: FoilQuality, until?: (s: number) => number, gap = 0): void {
  const rows = foil.rows(a, b, q.tol), n = q.points, low = Math.max(5, Math.round(n * 0.75));
  const list = [...Array.from({ length: low }, (_, i) => -1 + i / low), ...Array.from({ length: n + 1 }, (_, i) => i / n)];
  const strips: number[][] = [[]];
  for (const s of rows) {
    strips[strips.length - 1].push(s);
    if (foil.corners.some((c) => Math.abs(c - s) < 1e-6) && s < b - 1e-6) strips.push([s]);
  }
  strips.forEach((strip, k) => {
    skin.grid(strip.map((s, i) => {
      const f = until ? share(clamp(until(s) - gap / foil.at(s).chord, 0.05, 1)) : Math.PI, side = i === strip.length - 1 && (k < strips.length - 1 || s >= b - 1e-6) ? -1 : 1;
      return list.map((t) => foil.pn(s, t * f, side));
    }));
    if (!until) {
      // The trailing edge: a couple of millimetres.
      const m = new Mesh();
      m.skin(strip.map((s) => [foil.point(s, -Math.PI), foil.point(s, Math.PI)]), () => [-1, 0, 0]);
      skin.append(m);
      return;
    }
    dark.skin(strip.map((s) => {
      const c = foil.at(s), u = until(s), r = foil.section(c, u)[1], deep = Math.max(0.05, u - (r + gap) / c.chord), edge = Math.max(0.05, u - gap / c.chord);
      const [l1, h1] = foil.section(c, edge), [l2, h2] = foil.section(c, deep);
      return [foil.on(c, s, edge, l1 + h1), foil.on(c, s, deep, l2 + h2 * 0.9), foil.on(c, s, deep, l2 - h2 * 0.9), foil.on(c, s, edge, l1 - h1)];
    }), () => [-1, 0, 0]);
  });
}

/** What moves behind the hinge: a round nose and the rest of the section. */
export function flapSkin(skin: Mesh, dark: Mesh, foil: Foil, a: number, b: number, q: FoilQuality, hinge: (s: number) => number): void {
  const rows = foil.rows(a, b, q.tol * 1.5), n = Math.max(3, Math.round(q.points * 0.4)), nose = q.lite ? 2 : 4;
  const section = (s: number, side: number): PN[] => {
    const c = foil.at(s, side), u = hinge(s), f = share(u), [line, r] = foil.section(c, u), centre = foil.on(c, s, u, line), top = foil.on(c, s, u, line + r), front = foil.on(c, s, u - r / c.chord, line);
    const up = sub(top, centre), fwd = sub(front, centre), ring: PN[] = [];
    for (let i = 0; i <= n; i++) ring.push(foil.pn(s, -lerp(Math.PI, f, i / n), side));
    for (let i = 1; i < nose; i++) {
      const t = (-90 + (180 * i) / nose) * RAD, d = add([up[0] * Math.sin(t), up[1] * Math.sin(t), up[2] * Math.sin(t)], fwd, Math.cos(t));
      ring.push([add(centre, d), unit(d)]);
    }
    for (let i = 0; i <= n; i++) ring.push(foil.pn(s, lerp(f, Math.PI, i / n), side));
    return ring;
  };
  const all = rows.map((s, i) => section(s, i === rows.length - 1 ? -1 : 1));
  skin.grid(all);
  const edge = new Mesh();
  edge.skin(all.map((r) => [r[0][0], r[r.length - 1][0]]), () => [-1, 0, 0]);
  skin.append(edge);
  const along = unit(sub(foil.point(b, 0.5), foil.point(a, 0.5)));
  dark.cap(all[0].map(([p]) => p), [-along[0], -along[1], -along[2]]);
  dark.cap(all[all.length - 1].map(([p]) => p), along);
}

/** Closes a foil across at one place, from one share of the chord to another; `dir` = 1 faces outwards. */
export function foilCap(out: Mesh, foil: Foil, s: number, dir: number, q: FoilQuality, u0 = 0, u1 = 1): void {
  const n = Math.max(4, Math.round(q.points * 0.6)), f0 = share(u0), f1 = share(u1), k = 0.01 * (foil.to - foil.from);
  const a = foil.point(clamp(s - k, foil.from, foil.to), 0.5), b = foil.point(clamp(s + k, foil.from, foil.to), 0.5), d = unit(sub(b, a)), normal: P3 = [d[0] * dir, d[1] * dir, d[2] * dir];
  const row = (sg: number) => Array.from({ length: n + 1 }, (_, i): PN => [foil.point(s, sg * lerp(f0, f1, i / n), -1), normal]);
  out.grid([row(1), row(-1)]);
}

/** Fairing where a wing meets a hull, on the left: above and below. In two halves, to be painted like the hull and like the wing. */
export function fillet(hullSide: Mesh, wingSide: Mesh, foil: Foil, h: HullShape, radius: number, q: Quality): void {
  const n = q.lite ? 9 : 18, across = q.lite ? 3 : 6, foot = foil.at(Math.max(foil.from, Math.min(foil.to, h.width(clamp(foil.at(foil.from).lead - foil.at(foil.from).chord * 0.5, h.x0, h.x1)))));
  for (const up of [1, -1]) {
    const rows: PN[][] = [];
    for (let i = 0; i <= n + 4; i++) {
      const behind = Math.max(0, i - n) / 4, u = Math.min(1, 0.004 + 0.996 * (i / n) ** 1.4), f = up * share(u);
      const r = Math.max(0.004, radius * (0.3 + 0.7 * THREE.MathUtils.smoothstep(u, 0.1, 0.95)) * (up > 0 ? 1 : 0.6) * (1 - behind) ** 1.7);
      // The meeting point: along the wing towards the hull.
      const reach = radius * 0.8 * behind + 0.001 * behind;
      const wing = (y: number): P3 => {
        const p = foil.point(clamp(y, foil.from, foil.to), f);
        return [p[0] - reach, y, p[2]];
      };
      let y = foot.chord > 0 ? h.width(clamp(wing(foil.from)[0], h.x0, h.x1)) : 0;
      for (let k = 0; k < 8; k++) {
        const p = wing(y);
        y = h.halfAt(clamp(p[0], h.x0, h.x1), p[2]);
      }
      const p = wing(y), x = p[0];
      if (y < 0.03 || y + r > foil.to || x < h.x0 || x > h.x1) {
        if (rows.length > 1) break;
        rows.length = 0;
        continue;
      }
      // Up (or down) the side of the hull by the radius.
      let a = 0, best = Infinity;
      for (let d = -88; d <= 88; d += 2) {
        const e = Math.abs(h.point(x, d * RAD)[0][2] - p[2]);
        if (e < best) [best, a] = [e, d * RAD];
      }
      let left = r, on = h.point(x, a);
      for (let k = 0; k < 40 && left > 0; k++) {
        const next = clamp(a + up * 2.5 * RAD, -Math.PI / 2, Math.PI / 2), q2 = h.point(x, next);
        left -= length(sub(q2[0], on[0]));
        on = q2, a = next;
      }
      const end = wing(y + r), nWing: P3 = behind ? [0, 0, up] : foil.pn(clamp(y + r, foil.from, foil.to), f)[1], nHull = on[1];
      const row: PN[] = [];
      for (let k = 0; k <= across; k++) {
        const t = k / across, lift = 0.0015;
        const c = add(add([on[0][0] * (1 - t) ** 2, on[0][1] * (1 - t) ** 2, on[0][2] * (1 - t) ** 2], p, 2 * t * (1 - t)), end, t * t), m = unit(mix(nHull, nWing, t));
        row.push([add(c, m, lift), m]);
      }
      rows.push(row);
    }
    if (rows.length < 2) continue;
    const half = Math.floor(across / 2);
    hullSide.grid(rows.map((r) => r.slice(0, half + 1)));
    wingSide.grid(rows.map((r) => r.slice(half)));
  }
}
