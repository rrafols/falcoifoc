// Tools to build cars with: sheets of metal bent over a shape, with real openings for the windows; mudguards, wheels,
// tubes and cushions. Car frame: metres, +X forward, +Y left, +Z up, on the ground, halfway between the axles.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type P2 = [number, number];
export type P3 = [number, number, number];
export type Stuff = 'paint' | 'second' | 'guard' | 'chrome' | 'black' | 'dark' | 'steel' | 'rubber' | 'glass' | 'lens' | 'reflector' | 'red' | 'leather' | 'lining' | 'canvas' | 'wood' | 'brass' | 'carpet' | 'dial' | 'grille';
const { lerp, clamp } = THREE.MathUtils;
const V = (p: P3) => new THREE.Vector3(...p);

/** Smooth line through values at increasing places (monotone cubic: it never overshoots). */
export function curve(points: readonly P2[]): (x: number) => number {
  const n = points.length, d: number[] = [], m: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0] || 1e-9));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] ?? 0 : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]));
  return (x) => {
    if (n === 1 || x <= points[0][0]) return points[0][1];
    if (x >= points[n - 1][0]) return points[n - 1][1];
    let i = 0;
    while (x > points[i + 1][0]) i++;
    const h = points[i + 1][0] - points[i][0], t = (x - points[i][0]) / h, u = 1 - t;
    return points[i][1] * (1 + 2 * t) * u * u + m[i] * h * t * u * u + points[i + 1][1] * t * t * (3 - 2 * t) - m[i + 1] * h * t * t * u;
  };
}

function made(p: number[], idx: number[], uv?: number[]): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)).setIndex(idx);
  if (uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}
/** A sheet through rows of points, all of the same length. `out`: a point it faces away from, to get the outside right. */
export function sheet(rows: P3[][], away?: P3): THREE.BufferGeometry {
  const m = rows[0].length, idx: number[] = [];
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < m - 1; j++) {
    const a = i * m + j;
    idx.push(a, a + m, a + 1, a + 1, a + m, a + m + 1);
  }
  const g = made(rows.flat(2), idx);
  if (away) face(g, away);
  return g;
}
export function flip(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const i = g.index!.array as Uint16Array | Uint32Array, n = g.getAttribute('normal').array as Float32Array;
  for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]];
  for (let k = 0; k < n.length; k++) n[k] = -n[k];
  return g;
}
/** Turns it inside out if most of it looks towards the point. */
function face(g: THREE.BufferGeometry, away: P3): void {
  const p = g.getAttribute('position'), n = g.getAttribute('normal');
  let sum = 0;
  for (let i = 0; i < p.count; i++) sum += (p.getX(i) - away[0]) * n.getX(i) + (p.getY(i) - away[1]) * n.getY(i) + (p.getZ(i) - away[2]) * n.getZ(i);
  if (sum < 0) flip(g);
}
export function mirrored(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const c = g.clone(), p = c.getAttribute('position').array as Float32Array, n = c.getAttribute('normal').array as Float32Array, i = c.index!.array as Uint16Array;
  for (let k = 1; k < p.length; k += 3) (p[k] = -p[k]), (n[k] = -n[k]);
  for (let k = 0; k < i.length; k += 3) [i[k], i[k + 1]] = [i[k + 1], i[k]];
  return c;
}
/** Moved along its own normals. */
export function puffed(g: THREE.BufferGeometry, by: number): THREE.BufferGeometry {
  const c = g.clone(), p = c.getAttribute('position').array as Float32Array, n = c.getAttribute('normal').array as Float32Array;
  for (let k = 0; k < p.length; k++) p[k] += n[k] * by;
  return c;
}
/** Cuts a sheet along f = 0: what lies where it is positive, and the rest. */
export function cut(g: THREE.BufferGeometry, f: (p: P3, n: P3) => number): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const P = g.getAttribute('position').array, N = g.getAttribute('normal').array, I = g.index!.array, count = P.length / 3, value = new Float32Array(count);
  for (let i = 0; i < count; i++) value[i] = f([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]]) || 1e-7;
  const side = (sign: number) => {
    const p: number[] = [], n: number[] = [], idx: number[] = [], seen = new Map<number | string, number>();
    const put = (key: number | string, a: number, b: number, t: number) => {
      let v = seen.get(key);
      if (v === undefined) {
        seen.set(key, (v = p.length / 3));
        for (let k = 0; k < 3; k++) p.push(lerp(P[a * 3 + k], P[b * 3 + k], t)), n.push(lerp(N[a * 3 + k], N[b * 3 + k], t));
      }
      return v;
    };
    for (let t = 0; t < I.length; t += 3) {
      const poly: number[] = [];
      for (let k = 0; k < 3; k++) {
        const a = I[t + k], b = I[t + ((k + 1) % 3)], va = value[a] * sign, vb = value[b] * sign;
        if (va > 0) poly.push(put(a, a, a, 0));
        if (va > 0 !== vb > 0) poly.push(a < b ? put(`${a}-${b}`, a, b, va / (va - vb)) : put(`${b}-${a}`, b, a, vb / (vb - va)));
      }
      for (let k = 2; k < poly.length; k++) idx.push(poly[0], poly[k - 1], poly[k]);
    }
    return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)).setIndex(idx);
  };
  return [side(1), side(-1)];
}

/** A shape with straight sides and round corners. */
export class Outline {
  private inner: P2[];
  constructor(points: P2[], readonly r: number) {
    let area = 0;
    points.forEach((p, i) => { const q = points[(i + 1) % points.length]; area += p[0] * q[1] - q[0] * p[1]; });
    const pts = area > 0 ? points : [...points].reverse(), n = pts.length;
    // Every side moved in by the radius.
    const line = (i: number) => {
      const a = pts[i], b = pts[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
      return { nx, ny, c: nx * a[0] + ny * a[1] + r };
    };
    this.inner = pts.map((_, i) => {
      const p = line((i + n - 1) % n), q = line(i), d = p.nx * q.ny - p.ny * q.nx;
      return [(p.c * q.ny - p.ny * q.c) / d, (p.nx * q.c - p.c * q.nx) / d];
    });
  }
  /** Distance to it, m: negative inside. */
  far(x: number, y: number): number {
    const v = this.inner;
    let d = Infinity, s = 1;
    for (let i = 0, j = v.length - 1; i < v.length; j = i++) {
      const ex = v[j][0] - v[i][0], ey = v[j][1] - v[i][1], wx = x - v[i][0], wy = y - v[i][1], t = clamp((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1);
      d = Math.min(d, Math.hypot(wx - ex * t, wy - ey * t));
      const a = y >= v[i][1], b = y < v[j][1], c = ex * wy > ey * wx;
      if ((a && b && c) || (!a && !b && !c)) s = -s;
    }
    return s * d - this.r;
  }
  /** Points along it. */
  line(steps = 5, long = 0.08): P2[] {
    const v = this.inner, n = v.length, out: P2[] = [];
    const angle = (i: number) => { const a = v[i], b = v[(i + 1) % n]; return Math.atan2(-(b[0] - a[0]), b[1] - a[1]); };
    for (let i = 0; i < n; i++) {
      const a0 = angle((i + n - 1) % n);
      let a1 = angle(i);
      while (a1 < a0) a1 += Math.PI * 2;
      for (let k = 0; k <= steps; k++) { const a = lerp(a0, a1, k / steps); out.push([v[i][0] + Math.cos(a) * this.r, v[i][1] + Math.sin(a) * this.r]); }
      const p = out[out.length - 1], w = v[(i + 1) % n], q: P2 = [w[0] + Math.cos(a1) * this.r, w[1] + Math.sin(a1) * this.r], m = Math.floor(Math.hypot(q[0] - p[0], q[1] - p[1]) / long);
      for (let k = 1; k < m; k++) out.push([lerp(p[0], q[0], k / m), lerp(p[1], q[1], k / m)]);
    }
    return out;
  }
}

/** One horizontal slice of a body: front, rear, half the width, and the radius of the corners. */
export interface Slice {
  z: number;
  f: number;
  r: number;
  w: number;
  cf?: number;
  cr?: number;
}
export interface ShellSpec {
  slices: Slice[];
  /** How far the roof rises above the last slice. */
  dome: number;
  /** How much narrower it is at the front and at the rear, 0..1; and how far the windscreen and the back bulge, m. */
  slim?: P2;
  bow?: P2;
}
export interface Opening {
  on: 'side' | 'front' | 'rear';
  points: P2[];
  r?: number;
  /** Trim round it. */
  trim?: Stuff | null;
  wide?: number;
  /** Not of glass. */
  open?: boolean;
}

/** A cabin: slices one on top of the other, and a roof. Only the left half is made. */
export class Shell {
  private at: Record<'f' | 'r' | 'w' | 'cf' | 'cr', (z: number) => number>;
  readonly low: number;
  readonly high: number;
  constructor(readonly spec: ShellSpec) {
    const { slices } = spec, of = (k: 'f' | 'r' | 'w' | 'cf' | 'cr', usual: number) => curve(slices.map((s): P2 => [s.z, s[k] ?? usual]));
    this.at = { f: of('f', 0), r: of('r', 0), w: of('w', 0), cf: of('cf', 0.08), cr: of('cr', 0.14) };
    this.low = slices[0].z;
    this.high = slices[slices.length - 1].z;
  }
  private slim(x: number, f: number, r: number): number {
    const [a, b] = this.spec.slim ?? [0, 0], mid = (f + r) / 2;
    return x > mid ? 1 - a * ((x - mid) / (f - mid)) ** 2 : 1 - b * ((mid - x) / (mid - r)) ** 2;
  }
  private shift(x: number, y: number, w: number, f: number, r: number): number {
    const [a, b] = this.spec.bow ?? [0, 0], mid = (f + r) / 2, k = (y / w) ** 2;
    return x > mid ? -a * k * THREE.MathUtils.smoothstep(x, mid, f) : b * k * THREE.MathUtils.smoothstep(mid - x, 0, mid - r);
  }
  private round(z: number, long: number): P2[] {
    const f = this.at.f(z), r = this.at.r(z), w = this.at.w(z), cf = Math.min(this.at.cf(z), w * 0.98), cr = Math.min(this.at.cr(z), w * 0.98), out: P2[] = [];
    const E = 12, C = 9;
    for (let i = 0; i < E; i++) out.push([f, ((w - cf) * i) / E]);
    for (let i = 0; i < C; i++) { const a = (i / C) * (Math.PI / 2); out.push([f - cf + cf * Math.cos(a), w - cf + cf * Math.sin(a)]); }
    for (let i = 0; i < long; i++) out.push([lerp(f - cf, r + cr, i / long), w]);
    for (let i = 0; i < C; i++) { const a = (i / C) * (Math.PI / 2); out.push([r + cr - cr * Math.sin(a), w - cr + cr * Math.cos(a)]); }
    for (let i = 0; i <= E; i++) out.push([r, (w - cr) * (1 - i / E)]);
    return out.map(([x, y]) => [x + this.shift(x, y, w, f, r), y * this.slim(x, f, r)]);
  }
  build(step = 0.04): THREE.BufferGeometry {
    const { slices, dome } = this.spec, long = Math.ceil((this.at.f(this.high) - this.at.r(this.low)) / step), rows: P3[][] = [], n = Math.ceil((this.high - this.low) / step);
    for (let i = 0; i <= n; i++) { const z = lerp(this.low, this.high, i / n); rows.push(this.round(z, long).map(([x, y]): P3 => [x, y, z])); }
    const top = this.round(this.high, long), s = slices[slices.length - 1], mid = (s.f + s.r) / 2;
    for (let i = 1; i <= 14; i++) {
      const k = 1 - (i / 14) ** 1.8;
      // The middle line of the roof stays, so that the crown runs the whole length.
      rows.push(top.map(([x, y]): P3 => [mid + (x - mid) * (0.25 + 0.75 * k), y * k, this.high + dome * Math.sqrt(1 - k ** 2.6)]));
    }
    return sheet(rows, [mid, 0, (this.low + this.high) / 2]);
  }
  /** Half the width at x, z. */
  y(x: number, z: number): number {
    const f = this.at.f(z), r = this.at.r(z), w = this.at.w(z), cf = this.at.cf(z), cr = this.at.cr(z);
    const e = x > f - cf ? clamp((x - f + cf) / cf, 0, 1) : x < r + cr ? clamp((r + cr - x) / cr, 0, 1) : 0, c = x > (f + r) / 2 ? cf : cr;
    return (w - c + c * Math.sqrt(1 - e * e)) * this.slim(x, f, r);
  }
  /** Where the front (or the back) is at y, z. */
  x(y: number, z: number, front: boolean): number {
    const f = this.at.f(z), r = this.at.r(z), w = this.at.w(z), c = front ? this.at.cf(z) : this.at.cr(z), a = Math.abs(y), e = clamp((a - w + c) / c, 0, 1), d = c * (1 - Math.sqrt(1 - e * e));
    const x = front ? f - d : r + d;
    return x + this.shift(x, a, w, f, r);
  }
  /** A point of an opening's plane, on the sheet and `out` metres off it. */
  on(where: Opening['on'], [a, z]: P2, out = 0, left = 1): P3 {
    return where === 'side' ? [a, left * (this.y(a, z) + out), z] : where === 'front' ? [this.x(a, z, true) + out, a, z] : [this.x(a, z, false) - out, a, z];
  }
}

/** A closed or open tube through points. */
export function tube(points: P3[], r: number | number[], sides = 8, closed = false): THREE.BufferGeometry {
  const n = points.length, P: number[] = [], idx: number[] = [], t = new THREE.Vector3(), up = new THREE.Vector3(), u = new THREE.Vector3(), w = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const a = V(points[closed ? (i + n - 1) % n : Math.max(0, i - 1)]), b = V(points[closed ? (i + 1) % n : Math.min(n - 1, i + 1)]);
    t.copy(b).sub(a).normalize();
    if (!i) up.set(Math.abs(t.z) < 0.9 ? 0 : 1, 0, Math.abs(t.z) < 0.9 ? 1 : 0);
    u.copy(up).addScaledVector(t, -up.dot(t)).normalize();
    up.copy(u);
    w.copy(t).cross(u);
    const q = typeof r === 'number' ? r : r[i];
    for (let k = 0; k < sides; k++) { const c = (k / sides) * Math.PI * 2; P.push(points[i][0] + (u.x * Math.cos(c) + w.x * Math.sin(c)) * q, points[i][1] + (u.y * Math.cos(c) + w.y * Math.sin(c)) * q, points[i][2] + (u.z * Math.cos(c) + w.z * Math.sin(c)) * q); }
  }
  for (let i = 0; i < (closed ? n : n - 1); i++) for (let k = 0; k < sides; k++) {
    const a = i * sides + k, b = i * sides + ((k + 1) % sides), c = ((i + 1) % n) * sides + k, d = ((i + 1) % n) * sides + ((k + 1) % sides);
    idx.push(a, b, c, b, d, c);
  }
  if (!closed) for (const [i, turn] of [[0, 1], [n - 1, 0]] as const) {
    const c = P.length / 3;
    P.push(...points[i]);
    for (let k = 0; k < sides; k++) { const a = i * sides + k, b = i * sides + ((k + 1) % sides); idx.push(c, turn ? b : a, turn ? a : b); }
  }
  return made(P, idx);
}
/** A smooth line through a few points. */
export const bent = (points: P3[], n = 24, closed = false): P3[] => new THREE.CatmullRomCurve3(points.map(V), closed, 'centripetal').getPoints(n).slice(0, closed ? -1 : undefined).map((p): P3 => [p.x, p.y, p.z]);
export const bent2 = (points: P2[], n = 24): P2[] => bent(points.map(([a, b]): P3 => [a, 0, b]), n).map(([a, , b]): P2 => [a, b]);
/** Turned on a lathe about a line along `axis`: [along, radius]. */
export function lathe(profile: P2[], at: P3, axis: 'x' | 'y' | 'z' = 'x', segments = 40, crease = true): THREE.BufferGeometry {
  // Sharp where the profile bends sharply: those points are there twice.
  const parts: P2[][] = [[profile[0]]];
  for (let i = 1; i < profile.length; i++) {
    parts[parts.length - 1].push(profile[i]);
    if (!crease || i === profile.length - 1) continue;
    const [a, b, c] = [profile[i - 1], profile[i], profile[i + 1]], turn = Math.abs(Math.atan2((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]), (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])));
    if (turn > 0.7) parts.push([profile[i]]);
  }
  const g = mergeGeometries(parts.map((p) => new THREE.LatheGeometry(p.map(([l, r]) => new THREE.Vector2(Math.max(r, 1e-4), l)), segments)))!;
  if (axis === 'x') g.rotateZ(-Math.PI / 2);
  if (axis === 'z') g.rotateX(Math.PI / 2);
  return g.translate(...at);
}
export const box = (at: P3, size: P3, r = 0.008): THREE.BufferGeometry => (r > 0 ? indexed(new RoundedBoxGeometry(...size, 2, Math.min(r, Math.min(...size) * 0.49))) : new THREE.BoxGeometry(...size)).translate(...at);
export const ball = (at: P3, r: P3, s = 16): THREE.BufferGeometry => new THREE.SphereGeometry(1, s, Math.ceil(s * 0.7)).rotateX(Math.PI / 2).scale(...r).translate(...at);
export const turned = (g: THREE.BufferGeometry, about: 'x' | 'y' | 'z', angle: number, at: P3 = [0, 0, 0]): THREE.BufferGeometry => {
  g.translate(-at[0], -at[1], -at[2]);
  if (about === 'x') g.rotateX(angle);
  else if (about === 'y') g.rotateY(angle);
  else g.rotateZ(angle);
  return g.translate(...at);
};
/** A flat plate: an outline in y, z (or x, z) with holes, some millimetres thick, with soft edges. */
export function plate(outline: P2[], holes: P2[][], thick: number, soft = 0.004): THREE.BufferGeometry {
  const s = new THREE.Shape(outline.map(([a, b]) => new THREE.Vector2(a, b)));
  s.holes = holes.map((h) => new THREE.Path(h.map(([a, b]) => new THREE.Vector2(a, b))));
  // Extruded along z; then a goes to y, b to z, and the depth to x.
  return indexed(new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: soft > 0, bevelSize: soft, bevelThickness: soft, bevelSegments: 2, curveSegments: 1 })).applyMatrix4(new THREE.Matrix4().set(0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1));
}
export function indexed(g: THREE.BufferGeometry): THREE.BufferGeometry {
  if (!g.index) g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i));
  return g;
}
/** Half of a bonnet's section, from its lower edge to the middle: straight up to the shoulder, then round. `e`: 2 = round, more = square. */
export interface Rib {
  x: number;
  w: number;
  low: number;
  shoulder: number;
  top: number;
  e?: number;
}
export function ribLine(s: Rib, n = 26): P2[] {
  const out: P2[] = [], e = 2 / (s.e ?? 2.4);
  for (let i = 0; i < 8; i++) out.push([s.w, lerp(s.low, s.shoulder, i / 8)]);
  for (let i = 0; i <= n; i++) { const a = (i / n) * (Math.PI / 2); out.push([s.w * Math.cos(a) ** e, s.shoulder + (s.top - s.shoulder) * Math.sin(a) ** e]); }
  out[out.length - 1][0] = 0;
  return out;
}
/** Bonnet, scuttle or boot: ribs from the front to the rear. Left half. */
export function hood(ribs: Rib[], step = 0.04): THREE.BufferGeometry {
  const s = [...ribs].sort((a, b) => a.x - b.x), of = (k: keyof Rib, usual = 2.4) => curve(s.map((r): P2 => [r.x, r[k] ?? usual])), f = { w: of('w'), low: of('low'), shoulder: of('shoulder'), top: of('top'), e: of('e') };
  const x0 = s[0].x, x1 = s[s.length - 1].x, n = Math.max(3, Math.ceil((x1 - x0) / step));
  const at = (x: number): Rib => ({ x, w: f.w(x), low: f.low(x), shoulder: f.shoulder(x), top: f.top(x), e: f.e(x) });
  return sheet(Array.from({ length: n + 1 }, (_, i) => { const x = lerp(x0, x1, i / n); return ribLine(at(x)).map(([y, z]): P3 => [x, y, z]); }), [(x0 + x1) / 2, 0, s[0].low]);
}
export const ribAt = (ribs: Rib[], x: number): Rib => {
  const s = [...ribs].sort((a, b) => a.x - b.x), of = (k: keyof Rib, usual = 2.4) => curve(s.map((r): P2 => [r.x, r[k] ?? usual]))(x);
  return { x, w: of('w'), low: of('low'), shoulder: of('shoulder'), top: of('top'), e: of('e') };
};

/** Mudguard: a path over the wheel in x, z, from the front to the rear, from `y0` (inside) to `y1`; how round its back is and how far the outer edge comes down, m. */
export interface Guard {
  path: P2[];
  y0: number | P2[];
  y1: number | P2[];
  crown: number;
  drop: number;
  /** 2 = round, more = flat on top with a tight outer edge. */
  e?: number;
}
export function guard(s: Guard, n = 60): { top: THREE.BufferGeometry; edge: P3[] } {
  const path = bent2(s.path, n), K = 14, e = 2 / (s.e ?? 2.6), long = path.length - 1;
  const width = (y: number | P2[]) => (typeof y === 'number' ? () => y : curve(y.map(([k, v]): P2 => [k, v])));
  const y0 = width(s.y0), y1 = width(s.y1), rows: P3[][] = path.map(([x, z], i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(long, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // Out of the curve: up when it runs backwards.
    const nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l, t = i / long, i0 = y0(t), i1 = y1(t), ends = Math.min(1, 6 * t + 0.35, 6 * (1 - t) + 0.35);
    return Array.from({ length: K + 1 }, (_, k): P3 => {
      const q = (k / K) * (Math.PI / 2), across = Math.sin(q) ** e, down = 1 - Math.cos(q) ** e, d = s.crown * (1 - (1 - across) ** 2 * 0.6) - s.crown - down * s.drop * ends;
      return [x + nx * (d + s.crown * 0.4), lerp(i0, i1, across), z + nz * (d + s.crown * 0.4)];
    });
  });
  const mid = path[long >> 1];
  return { top: sheet(rows, [mid[0], lerp(y0(0.5), y1(0.5), 0.3), mid[1] - 0.5]), edge: rows.map((r) => r[K]) };
}

const uvBox = (g: THREE.BufferGeometry): void => {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)), z = Math.abs(n.getZ(i));
    uv.set(z >= x && z >= y ? [p.getX(i), p.getY(i)] : y >= x ? [p.getX(i), p.getZ(i)] : [p.getY(i), p.getZ(i)], i * 2);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
};
/** What a car is made of, by material; one mesh each in the end. */
export class Parts {
  private all = new Map<string, THREE.BufferGeometry[]>();
  /** Where its lamps are, for their light: ahead, and behind. */
  readonly ahead: P3[] = [];
  readonly behind: P3[] = [];
  /** `both`: once more on the other side. */
  add(stuff: Stuff | `sign:${string}`, g: THREE.BufferGeometry, both = false): this {
    const own = stuff.startsWith('sign:');
    indexed(g);
    if (!own) uvBox(g);
    for (const name of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(name)) g.deleteAttribute(name);
    const list = this.all.get(stuff) ?? [];
    list.push(g);
    if (both) list.push(mirrored(g));
    this.all.set(stuff, list);
    return this;
  }
  /** Everything of another one, moved. */
  join(o: Parts, m: THREE.Matrix4): this {
    for (const [stuff, list] of o.all) for (const g of list) this.all.set(stuff, [...(this.all.get(stuff) ?? []), g.clone().applyMatrix4(m)]);
    return this;
  }
  finish(): { stuff: string; geometry: THREE.BufferGeometry }[] {
    return [...this.all].map(([stuff, list]) => ({ stuff, geometry: mergeGeometries(list)! }));
  }
}
/** A flat picture (number plate, sign) looking along `dir`, upright. */
export function picture(at: P3, wide: number, high: number, dir: P3): THREE.BufferGeometry {
  const d = V(dir).normalize(), u = new THREE.Vector3(0, 0, 1).cross(d).normalize(), v = d.clone().cross(u);
  return new THREE.PlaneGeometry(wide, high).applyMatrix4(new THREE.Matrix4().makeBasis(u, v, d).setPosition(...at));
}
/** A cushion of soft rolls side by side, across the car. */
export function rolls(p: Parts, at: P3, size: P3, count: number, lean = 0, stuff: Stuff = 'leather'): void {
  const w = size[1] / count;
  for (let i = 0; i < count; i++) p.add(stuff, turned(box([at[0], at[1] - size[1] / 2 + w * (i + 0.5), at[2]], [size[0], w * 1.04, size[2]], Math.min(w * 0.48, size[2] * 0.4, size[0] * 0.4)), 'y', lean, at));
}
