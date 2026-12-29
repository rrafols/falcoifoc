// Tools to build ships with: hulls from their lines, deckhouses, masts, boats, railings and guns that turn.
// Ship frame: metres, +X to the bow, +Y to port, +Z up; the origin is amidships, on the waterline.
import * as THREE from 'three';
import { bent, box, curve, lathe, sheet, tube, turned, type P2, type P3 } from '../cars/kit';

/** In the order of the shader (coat.ts). */
export const STUFFS = ['hull', 'upper', 'planks', 'iron', 'white', 'buff', 'black', 'glass', 'canvas', 'brass', 'timber', 'rope', 'red', 'dark', 'gun', 'band'] as const;
export type Stuff = (typeof STUFFS)[number];
const { lerp, clamp } = THREE.MathUtils;

/** Something that turns on the deck: where, which way it looks at rest (radians), and its trunnions, ahead of the axis and above it. */
export interface Mount { at: P3; rest: number; pin: P2; /** How far it can train to each side, radians, and how high the barrels go. */ arc: number; high: number; /** How long the barrels are, and how high they are kept with nobody near. */ long?: number; idle?: number }
export const MOUNTS = 12;

export class Yard {
  private position: number[] = [];
  private normal: number[] = [];
  private kind: number[] = [];
  private index: number[] = [];
  readonly mounts: Mount[] = [];
  /** 0, or the mount that is being built: twice its number, plus one for what is raised with the barrels. */
  private part = 0;
  /** `fine`: with the small things, for ships that are near. */
  constructor(readonly fine: boolean) {}
  add(stuff: Stuff, g: THREE.BufferGeometry, both = false): this {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), first = this.position.length / 3, id = STUFFS.indexOf(stuff), sides = both ? [1, -1] : [1];
    sides.forEach((s, k) => {
      const start = first + k * p.count;
      for (let i = 0; i < p.count; i++) {
        this.position.push(p.getX(i), p.getY(i) * s, p.getZ(i));
        this.normal.push(n.getX(i), n.getY(i) * s, n.getZ(i));
        this.kind.push(id, this.part);
      }
      const count = g.index ? g.index.count : p.count;
      for (let i = 0; i < count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((j) => start + (g.index ? g.index.getX(i + j) : i + j));
        this.index.push(a, s > 0 ? b : c, s > 0 ? c : b);
      }
    });
    g.dispose();
    return this;
  }
  /** What `make` builds round the origin, looking along +x, goes there and turns there; `raised` is what is raised with the barrels. */
  mount(m: Mount, make: () => void, raised: () => void): void {
    this.mounts.push(m);
    if (this.mounts.length > MOUNTS) throw new Error('Too many mounts');
    this.part = this.mounts.length * 2;
    this.placed(m.at, 0, make);
    this.part++;
    this.placed(m.at, 0, raised);
    this.part = 0;
  }
  /** The same, but it stays as it is. */
  placed(at: P3, turn: number, make: () => void, size = 1): void {
    const from = this.position.length, c = Math.cos(turn), s = Math.sin(turn);
    make();
    for (let i = from; i < this.position.length; i += 3) {
      const [x, y] = [this.position[i] * size, this.position[i + 1] * size], [u, v] = [this.normal[i], this.normal[i + 1]];
      this.position[i] = x * c - y * s + at[0];
      this.position[i + 1] = x * s + y * c + at[1];
      this.position[i + 2] = this.position[i + 2] * size + at[2];
      this.normal[i] = u * c - v * s;
      this.normal[i + 1] = u * s + v * c;
    }
  }
  finish(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Int8BufferAttribute(this.normal.map((v) => Math.round(clamp(v, -1, 1) * 127)), 3, true));
    g.setAttribute('kind', new THREE.Uint8BufferAttribute(this.kind, 2));
    g.setIndex(this.position.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.index, 1) : new THREE.Uint16BufferAttribute(this.index, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** The lines of a hull. Places are x in metres. */
export interface Lines {
  stern: number;
  bow: number;
  draught: number;
  /** Half the breadth at the waterline and where the topsides end. */
  water: P2[];
  top: P2[];
  /** Height of the deck, with its steps: [x, z] with two points at the same x. */
  deck: P2[];
  /** How high the sides go on above the deck (bulwark). */
  bulwark?: P2[];
  /** How far the stem leans forward from the waterline to the deck, and the stern aft; and how much both go in below the water. */
  rake: P2;
  under?: P2;
  /** How round the stern is, m. */
  round: number;
  /** How boxy the middle is under water: 2 is an ellipse, 8 almost a box. */
  full: number;
  flare?: number;
}
/** Straight lines through the points; a step where two have the same x (the last one counts from there on). */
const steps = (points: P2[]) => (x: number): number => {
  if (x <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) if (x < points[i][0]) return lerp(points[i - 1][1], points[i][1], (x - points[i - 1][0]) / (points[i][0] - points[i - 1][0]));
  return points[points.length - 1][1];
};
export class Hull {
  readonly deck: (x: number) => number;
  private bulwark: (x: number) => number;
  private water: (x: number) => number;
  private top: (x: number) => number;
  private breaks: number[];
  private highest: number;
  constructor(readonly l: Lines) {
    this.deck = steps(l.deck);
    this.bulwark = steps(l.bulwark ?? [[0, 0]]);
    this.water = curve(l.water);
    this.top = curve(l.top);
    this.breaks = [...l.deck, ...(l.bulwark ?? [])].map((p) => p[0]).filter((x, i, a) => a.indexOf(x) !== i);
    this.highest = Math.max(...l.deck.map((p) => p[1]));
  }
  /** Half the breadth. */
  y(x: number, z: number): number {
    const { l } = this, w = this.water(x), t = this.top(x), aft = clamp((x - l.stern) / l.round, 0, 1), end = Math.sqrt(1 - (1 - aft) ** 2);
    if (z >= 0) return end * (w + (t - w) * (z / this.highest) ** (l.flare ?? 1.3));
    const mid = clamp(Math.min((l.bow - x) / (l.bow * 0.75), (x - l.stern) / (-l.stern * 0.75)), 0, 1), e = lerp(1.15, l.full, mid ** 1.4), k = clamp(-z / l.draught, 0, 1);
    return end * w * (1 - k ** e) ** (1 / lerp(1, 2.4, mid));
  }
  /** Where a station is at that height: the stem and the stern lean. */
  x(x: number, z: number): number {
    const { l } = this, b = clamp((x - l.bow * 0.72) / (l.bow * 0.28), 0, 1) ** 2, a = clamp((l.stern * 0.8 - x) / (-l.stern * 0.2), 0, 1) ** 2, up = z / this.highest;
    return z >= 0 ? x + b * l.rake[0] * up ** 1.1 - a * l.rake[1] * up ** 0.8 : x - b * (l.under?.[0] ?? 2) * (-z / l.draught) ** 2.2 + a * (l.under?.[1] ?? 6) * (-z / l.draught) ** 1.3;
  }
  on(x: number, z: number, out = 0, side = 1): P3 {
    return [this.x(x, z), side * (this.y(x, z) + out), z];
  }
  /** Which way the side looks there, along x and y. */
  turn(x: number, z: number): number {
    const a = this.on(x - 0.3, z), b = this.on(x + 0.3, z);
    return Math.atan2(b[0] - a[0], -(b[1] - a[1]));
  }
  /** The half breadth of the deck, a little inside the plating. */
  edge(x: number, inside = 0.25): P3 {
    const z = this.deck(x), [X, y] = this.on(x, z);
    return [X, Math.max(0, y - inside), z];
  }
  private stations(n: number): number[] {
    const { stern: a, bow: b } = this.l, out: number[] = [];
    // Closer together towards the ends, where the shape changes.
    for (let i = 0; i <= n; i++) { const u = i / n; out.push(lerp(a, b, u - Math.sin(u * Math.PI * 2) / (Math.PI * 2) * 0.72)); }
    for (const x of this.breaks) out.push(x - 0.004, x + 0.004);
    return out.sort((p, q) => p - q);
  }
  build(yard: Yard, deck: (x: number) => Stuff = () => 'iron'): void {
    const xs = this.stations(yard.fine ? 96 : 34), low = yard.fine ? 12 : 5, high = yard.fine ? 9 : 4, { draught } = this.l;
    const side = xs.map((x) => {
      const top = this.deck(x) + this.bulwark(x), row: P3[] = [];
      for (let i = 0; i <= low; i++) { const z = -draught * Math.cos((i / low) * Math.PI / 2); row.push(this.on(x, z)); }
      for (let i = 1; i <= high; i++) row.push(this.on(x, (top * i) / high));
      return row;
    });
    yard.add('hull', sheet(side, [0, 0, 0]), true);
    // A blunt bow is closed across.
    const last = side[side.length - 1];
    if (last[last.length - 1][1] > 0.4) yard.add('hull', sheet(last.map((p) => [-1, 0, 1].map((k): P3 => [p[0], p[1] * k, p[2]])), [0, 0, 0]));
    // Decks: from one side to the other, with some camber; and a wall at each step.
    let from = 0;
    for (let i = 1; i <= xs.length; i++) {
      const here = i < xs.length && this.breaks.some((b) => xs[i - 1] < b && xs[i] > b);
      if (i < xs.length && !here) continue;
      const rows = xs.slice(from, i).map((x) => { const [X, y, z] = this.on(x, this.deck(x)); return [-1, -0.75, -0.4, 0, 0.4, 0.75, 1].map((k): P3 => [X, y * k, z + (1 - k * k) * 0.018 * y]); });
      if (rows.length > 1) yard.add(deck((xs[from] + xs[i - 1]) / 2), sheet(rows, [0, 0, -50]));
      if (here) {
        const x = xs[i - 1], a = this.deck(x), b = this.deck(xs[i]), lo = Math.min(a, b), hi = Math.max(a, b), h = (z: number, crown = 0) => { const [X, y] = this.on(x, z); return [-1, -0.75, -0.4, 0, 0.4, 0.75, 1].map((k): P3 => [X, y * k, z + crown * (1 - k * k) * 0.018 * y]); };
        if (hi - lo > 0.05) yard.add('upper', sheet([h(lo), h(hi, 1)], [b > a ? x + 5 : x - 5, 0, (lo + hi) / 2]));
      }
      from = i;
    }
    // Bulwarks are seen from inside too, and have a rail on top.
    if (this.l.bulwark) {
      const inner: P3[][] = [], cap: P3[] = [];
      const close = () => {
        if (cap.length > 1) { yard.add('upper', sheet(inner, [0, 1000, 0]), true); yard.add('timber', tube(cap, 0.09, 4), true); }
        inner.length = cap.length = 0;
      };
      for (const x of xs) {
        const b = this.bulwark(x), z = this.deck(x);
        if (b < 0.05) { close(); continue; }
        inner.push([this.on(x, z, -0.06), this.on(x, z + b, -0.06)]);
        cap.push(this.on(x, z + b, -0.03));
      }
      close();
    }
  }
  /** Portholes along both sides at a height over the deck line or the water. */
  ports(yard: Yard, x0: number, x1: number, every: number, z: (x: number) => number, r = 0.2, skip: (i: number) => boolean = () => false): void {
    if (!yard.fine) return;
    for (let x = x0, i = 0; x <= x1; x += every, i++) {
      if (skip(i)) continue;
      const h = z(x), turn = this.turn(x, h);
      for (const s of [1, -1]) porthole(yard, this.on(x, h, 0.0, s), s > 0 ? turn : -turn, r);
    }
  }
}
export function porthole(yard: Yard, at: P3, turn: number, r = 0.2): void {
  yard.placed(at, turn, () => {
    yard.add('dark', new THREE.TorusGeometry(r, r * 0.2, 4, 12).rotateY(Math.PI / 2));
    yard.add('glass', new THREE.CircleGeometry(r, 12).rotateY(Math.PI / 2).translate(0.012, 0, 0));
  });
}

/** A plan with round corners, and what stands on it. */
function plan(l: number, w: number, front: number, back: number, n: number): P2[] {
  const out: P2[] = [], corner = (cx: number, cy: number, r: number, a: number) => { for (let i = 0; i <= n; i++) { const t = a + (i / n) * Math.PI / 2; out.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]); } };
  const f = Math.min(front, w * 0.999), b = Math.min(back, w * 0.999);
  corner(l / 2 - f, w - f, f, 0); corner(-l / 2 + b, w - b, b, Math.PI / 2); corner(-l / 2 + b, -w + b, b, Math.PI); corner(l / 2 - f, -w + f, f, Math.PI * 1.5);
  return out;
}
/** Upright walls over a plan, sharp where it turns sharply, and its roof. */
function block(pts: P2[], z0: number, z1: number, lean = 0): { walls: THREE.BufferGeometry; roof: THREE.BufferGeometry } {
  const p: number[] = [], n: number[] = [], idx: number[] = [], N = pts.length;
  const way = (i: number): P2 => { const a = pts[(i + N) % N], b = pts[(i + 1 + N) % N], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l]; };
  for (let i = 0; i < N; i++) {
    const a = pts[i], b = pts[(i + 1) % N];
    if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 1e-5) continue;
    const w = way(i), soft = (o: P2): P2 => { const d = o[0] * w[0] + o[1] * w[1]; if (d < 0.75) return w; const l = Math.hypot(o[0] + w[0], o[1] + w[1]); return [(o[0] + w[0]) / l, (o[1] + w[1]) / l]; };
    const u = soft(way(i - 1)), v = soft(way(i + 1)), k = p.length / 3;
    p.push(a[0], a[1], z0, b[0], b[1], z0, a[0] + lean, a[1], z1, b[0] + lean, b[1], z1);
    n.push(...u, 0, ...v, 0, ...u, 0, ...v, 0);
    idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
  }
  const walls = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)).setIndex(idx);
  const roof = new THREE.ShapeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x + lean, y))));
  roof.translate(0, 0, z1);
  return { walls, roof };
}
export interface House {
  /** Middle, length and half the width; floor and height. */
  x: number; l: number; w: number; z: number; h: number; y?: number;
  /** Radius of the corners ahead and behind. */
  front?: number; back?: number;
  stuff?: Stuff; roof?: Stuff;
  /** How far the roof sticks out all round. */
  eaves?: number;
  /** A railing on the roof. */
  rail?: boolean;
  /** Round windows, one every so many metres; or large ones: height of the sill, and size. */
  ports?: number;
  panes?: { sill: number; high: number; wide: number; gap: number; sides?: boolean; front?: boolean; back?: boolean };
  doors?: number[];
}
export function house(yard: Yard, o: House): void {
  const { x, l, w, z, h, y = 0, front = 0.5, back = 0.3, stuff = 'upper', roof = 'iron', eaves = 0 } = o, n = yard.fine ? 6 : 3;
  yard.placed([x, y, z], 0, () => {
    const { walls, roof: top } = block(plan(l, w, front, back, n), -0.12, h);
    yard.add(stuff, walls);
    if (eaves > 0) {
      top.dispose();
      const over = block(plan(l + eaves * 2, w + eaves, front + eaves, back + eaves, n), h, h + 0.12);
      yard.add(stuff, over.walls).add(roof, over.roof);
      const under = block(plan(l + eaves * 2, w + eaves, front + eaves, back + eaves, n), 0, h).roof;
      yard.add('dark', flipped(under));
    } else yard.add(roof, top);
    if (!yard.fine) return;
    // Handrails, doors with their coaming and clips.
    for (const [i, dx] of (o.doors ?? []).entries()) for (const s of [1, -1]) {
      if (i % 2 && s < 0) continue;
      yard.add(stuff, box([dx, s * (w + 0.02), 1.05], [0.78, 0.07, 1.75], 0.05)).add('dark', box([dx, s * (w + 0.06), 1.05], [0.05, 0.03, 0.3], 0)).add('glass', box([dx, s * (w + 0.055), 1.5], [0.26, 0.02, 0.26], 0));
    }
    const round = o.ports, near = (dx: number) => (o.doors ?? []).some((d) => Math.abs(d - dx) < 0.75);
    if (round) {
      const m = Math.max(1, Math.floor((l - front - back) / round));
      for (let i = 0; i < m; i++) { const dx = -l / 2 + back + ((i + 0.5) * (l - front - back)) / m; if (!near(dx)) for (const s of [1, -1]) porthole(yard, [dx, s * w, h * 0.62], (s * Math.PI) / 2, 0.17); }
    }
    if (o.panes) {
      const { sill, high, wide, gap, sides = true, front: ahead = true, back: behind = false } = o.panes, row = (span: number, put: (d: number) => void) => { const m = Math.max(1, Math.floor(span / (wide + gap))); for (let i = 0; i < m; i++) put((i - (m - 1) / 2) * (span / m)); };
      const pane = (px: number, py: number, along: boolean) => {
        yard.add('dark', box([px, py, sill + high / 2], along ? [wide + 0.1, 0.05, high + 0.1] : [0.05, wide + 0.1, high + 0.1], 0));
        yard.add('glass', box([px, py, sill + high / 2], along ? [wide, 0.075, high] : [0.075, wide, high], 0));
      };
      if (sides) row(l - front - back - 0.3, (d) => { const dx = d + (back - front) / 2; if (!near(dx)) for (const s of [1, -1]) pane(dx, s * w, true); });
      if (ahead) row(2 * (w - front) + (front > w * 0.6 ? 0 : 0), (d) => pane(l / 2, d, false));
      if (behind) row(2 * (w - back), (d) => pane(-l / 2, d, false));
    }
    if (o.rail) rail(yard, plan(l + eaves * 2 - 0.2, w + eaves - 0.1, front + eaves, back + eaves, 2).map(([a, b]): P3 => [a, b, h + 0.1]), true);
  });
}
function flipped(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const i = g.index!, n = g.getAttribute('normal');
  for (let k = 0; k < i.count; k += 3) { const a = i.getX(k); i.setX(k, i.getX(k + 1)); i.setX(k + 1, a); }
  for (let k = 0; k < n.count; k++) n.setXYZ(k, -n.getX(k), -n.getY(k), -n.getZ(k));
  return g;
}

const thin = (a: P3, b: P3, r: number, sides = 3) => tube([a, b], r, sides);
/** Stanchions and three wires along points on a deck. */
export function rail(yard: Yard, points: P3[], closed = false, high = 1, every = 1.6): void {
  if (!yard.fine) return;
  const line = closed ? [...points, points[0]] : points, posts: P3[] = [];
  let left = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (left < long) { const k = left / long; posts.push([lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]); left += every; }
    left -= long;
  }
  if (!closed) posts.push(line[line.length - 1]);
  if (posts.length < 2) return;
  for (const p of posts) yard.add('white', thin(p, [p[0], p[1], p[2] + high], 0.026));
  for (const k of [1, 0.66, 0.33]) yard.add('white', tube(posts.map((p): P3 => [p[0], p[1], p[2] + high * k]), k === 1 ? 0.022 : 0.013, 3, closed));
}
/** Railings along both edges of a hull's deck. */
export function railSides(yard: Yard, hull: Hull, x0: number, x1: number, inside = 0.18): void {
  if (!yard.fine) return;
  for (const s of [1, -1]) { const p: P3[] = []; for (let x = x0; x <= x1; x += 1) { const [X, y, z] = hull.edge(x, inside); p.push([X, y * s, z]); } rail(yard, p); }
}
export function wire(yard: Yard, a: P3, b: P3, r = 0.02, sag = 0): void {
  if (!yard.fine) return;
  yard.add('rope', sag ? tube(Array.from({ length: 9 }, (_, i): P3 => { const k = i / 8; return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k) - sag * 4 * k * (1 - k)]; }), r, 3) : thin(a, b, r));
}
/** Two stiles and rungs. */
export function ladder(yard: Yard, a: P3, b: P3, wide = 0.5, across: 'x' | 'y' = 'y'): void {
  if (!yard.fine) return;
  const s = (p: P3, k: number): P3 => (across === 'y' ? [p[0], p[1] + k * wide / 2, p[2]] : [p[0] + k * wide / 2, p[1], p[2]]), long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  for (const k of [1, -1]) yard.add('white', thin(s(a, k), s(b, k), 0.03, 4));
  for (let d = 0.25; d < long; d += 0.32) { const k = d / long, p: P3 = [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; yard.add('white', thin(s(p, 1), s(p, -1), 0.018)); }
}
/** A mast, thinner towards the top, with shrouds down to both sides. */
export function mast(yard: Yard, at: P3, high: number, r: number, o: { rake?: number; stuff?: Stuff; shrouds?: { y: number; dx: number; up: number }; yardArm?: { up: number; half: number }; top?: number } = {}): P3 {
  const { rake = 0, stuff = 'buff' } = o, p = (k: number): P3 => [at[0] - rake * high * k, at[1], at[2] + high * k];
  yard.add(stuff, tube([p(0), p(0.6), p(1)], [r, r * 0.8, r * 0.35], yard.fine ? 12 : 6));
  if (o.yardArm) { const c = p(o.yardArm.up / high); yard.add(stuff, tube([[c[0], -o.yardArm.half, c[2]], [c[0], 0, c[2]], [c[0], o.yardArm.half, c[2]]], [r * 0.2, r * 0.42, r * 0.2], 6)); }
  if (o.shrouds) {
    const { y, dx, up } = o.shrouds, c = p(up / high);
    for (const s of [1, -1]) {
      const feet = [-1, 0, 1].map((k): P3 => [at[0] - dx + k * 0.8, s * y, at[2]]);
      for (const f of feet) wire(yard, f, c, 0.024);
      // Ratlines.
      if (yard.fine) for (let h = 0.5; h < up * 0.86; h += 0.45) { const k = h / up, q = (f: P3): P3 => [lerp(f[0], c[0], k), lerp(f[1], c[1], k), lerp(f[2], c[2], k)]; wire(yard, q(feet[0]), q(feet[2]), 0.012); }
    }
  }
  return p(1);
}
/** A boom hinged at the foot of a mast, with its tackle. */
export function derrick(yard: Yard, foot: P3, head: P3, top: P3, r = 0.17): void {
  yard.add('buff', tube([foot, [(foot[0] + head[0]) / 2, (foot[1] + head[1]) / 2, (foot[2] + head[2]) / 2], head], [r * 0.7, r, r * 0.6], yard.fine ? 8 : 5));
  wire(yard, top, head, 0.03);
  if (!yard.fine) return;
  yard.add('dark', box([head[0], head[1], head[2] - 0.35], [0.22, 0.12, 0.4], 0.04));
  wire(yard, [head[0], head[1], head[2] - 0.4], [head[0], head[1], foot[2] + 1.6], 0.018);
  yard.add('dark', new THREE.TorusGeometry(0.11, 0.035, 5, 10, 4.6).rotateX(Math.PI / 2).translate(head[0], head[1], foot[2] + 1.5));
}
/** A trumpet of air for what is below. */
export function cowl(yard: Yard, at: P3, high: number, r: number, turn = 0, stuff: Stuff = 'white'): void {
  yard.placed(at, turn, () => {
    const n = yard.fine ? 14 : 7;
    yard.add(stuff, tube([[0, 0, -0.1], [0, 0, high * 0.7], ...bent([[0, 0, high * 0.7], [0.04 * r, 0, high * 0.7 + r * 0.9], [r * 0.7, 0, high * 0.7 + r * 1.7], [r * 1.5, 0, high * 0.7 + r * 1.9]], 6).slice(1)], [r, r, r * 1.02, r * 1.12, r * 1.3, r * 1.5, r * 1.75, r * 1.95], n));
    yard.add('red', new THREE.CircleGeometry(r * 1.8, n).rotateY(Math.PI / 2).translate(r * 1.51, 0, high * 0.7 + r * 1.9));
  });
}
/** An open boat with its canvas cover, hanging from davits. */
export function lifeboat(yard: Yard, at: P3, long: number, s: number, o: { davits?: boolean; cover?: boolean; stuff?: Stuff } = {}): void {
  const { davits = true, cover = true, stuff = 'white' } = o, w = long * 0.15, d = long * 0.115, n = yard.fine ? 14 : 6, m = yard.fine ? 8 : 4;
  yard.placed(at, 0, () => {
    const at2 = (u: number, v: number): P3 => { const q = Math.sqrt(Math.max(0, 1 - Math.abs(u) ** 2.6)), a = v * Math.PI / 2, sheer = 0.32 * d * u * u; return [(u * long) / 2, w * q * Math.sin(a) ** 0.8, -d * (0.35 + 0.65 * q) * Math.cos(a) + sheer]; };
    const rows = Array.from({ length: n + 1 }, (_, i) => Array.from({ length: m + 1 }, (_, j) => at2((i / n) * 2 - 1, j / m)));
    yard.add(stuff, sheet(rows, [0, 0, 0.3]), true);
    const gun = rows.map((r) => r[m]);
    yard.add('timber', tube(gun, 0.05, 4), true);
    if (cover) yard.add('canvas', sheet(gun.map((g, i) => { const rise = 0.3 * d + 0.12 * d * Math.cos(((i / n) * 2 - 1) * 9); return [-1, -0.5, 0, 0.5, 1].map((k): P3 => [g[0], g[1] * k, g[2] + 0.03 + rise * (1 - Math.abs(k))]); }), [0, 0, -9]));
    else {
      yard.add('timber', sheet(rows.map((r) => r.slice(1, 3).flatMap((p): P3[] => [[p[0], -p[1], p[2] + 0.12], [p[0], p[1], p[2] + 0.12]]).slice(0, 2)), [0, 0, -9]));
      if (yard.fine) for (const k of [-0.28, -0.09, 0.1, 0.29]) yard.add('timber', box([k * long, 0, -d * 0.25], [0.24, w * 1.9, 0.05], 0));
    }
    if (davits) for (const k of [-0.34, 0.34]) {
      const inn = -s * (w + 0.35);
      yard.add('white', tube(bent([[k * long, inn, -d - 0.9], [k * long, inn, d * 0.6], [k * long, inn * 0.75, d + 0.75], [k * long, 0, d + 0.95]], yard.fine ? 12 : 4), 0.085, yard.fine ? 7 : 4));
      wire(yard, [k * long, 0, d + 0.9], [k * long, 0, 0.1], 0.03);
    }
  });
}
/** An oval funnel that leans aft, with pipes, a cap and stays. */
export function funnel(yard: Yard, at: P3, o: { high: number; l: number; w: number; rake?: number; stuff?: Stuff; bands?: [from: number, to: number, stuff: Stuff][]; cap?: Stuff; stays?: number }): P3 {
  const { high, l, w, rake = 0.08, stuff = 'buff', bands = [], cap = 'black' } = o, n = yard.fine ? 36 : 14, ring = (k: number, grow: number): P3[] => Array.from({ length: n + 1 }, (_, i) => { const a = (i / n) * Math.PI * 2; return [at[0] - rake * high * k + Math.cos(a) * (l + grow), at[1] + Math.sin(a) * (w + grow), at[2] + high * k]; });
  const cuts = [...new Set([0, 1, 0.86, ...bands.flatMap((b) => [b[0], b[1]])])].sort((a, b) => a - b), mid: P3 = [at[0] - rake * high * 0.5, at[1], at[2] + high / 2];
  for (let i = 1; i < cuts.length; i++) { const m = (cuts[i] + cuts[i - 1]) / 2, band = bands.find((b) => m > b[0] && m < b[1]); yard.add(band?.[2] ?? (m > 0.86 ? cap : stuff), sheet([ring(cuts[i - 1], 0), ring(cuts[i], 0)], mid)); }
  yard.add('dark', flipped(sheet([ring(0.8, -0.05), ring(1, -0.05)], mid)));
  yard.add('dark', new THREE.CircleGeometry(1, n).scale(l - 0.05, w - 0.05, 1).translate(at[0] - rake * high * 0.9, at[1], at[2] + high * 0.9));
  for (const [k, g] of [[1, 0.07], [0.86, 0.05], [0.02, 0.1]]) yard.add(k > 0.5 ? cap : stuff, tube(ring(k, g).slice(0, -1), 0.07, yard.fine ? 5 : 3, true));
  if (yard.fine) {
    for (const s of [1, -1]) {
      yard.add(stuff, tube([[at[0] - l - 0.28, at[1] + s * w * 0.4, at[2]], [at[0] - l - 0.28 - rake * high, at[1] + s * w * 0.4, at[2] + high * 1.05]], 0.11, 8));
      yard.add('brass', lathe([[0, 0.05], [0.05, 0.13], [0.5, 0.13], [0.62, 0.03]], [at[0] + l + 0.2 - rake * high * 0.66, at[1] + s * 0.25, at[2] + high * 0.66], 'z', 10));
      for (const k of o.stays ? [1, -1] : []) wire(yard, [at[0] - rake * high * 0.86 + k * l * 0.7, at[1] + s * w * 0.75, at[2] + high * 0.88], [at[0] + k * (l + 2.6), at[1] + s * o.stays!, at[2]], 0.024);
    }
    ladder(yard, [at[0] + l + 0.12, at[1], at[2]], [at[0] + l + 0.12 - rake * high * 0.95, at[1], at[2] + high * 0.95], 0.42);
  }
  return [at[0] - rake * high, at[1], at[2] + high];
}
/** Bollards, fairleads, a windlass with its chains and the anchors. */
export function bollards(yard: Yard, places: [number, number, number][]): void {
  if (!yard.fine) return;
  for (const [x, y, z] of places) for (const s of [1, -1]) {
    yard.add('dark', box([x, y * s, z + 0.06], [1.3, 0.42, 0.12], 0.03));
    for (const k of [-0.36, 0.36]) yard.add('dark', lathe([[0, 0.16], [0.42, 0.15], [0.46, 0.21], [0.56, 0.2], [0.58, 0]], [x + k, y * s, z + 0.1], 'z', 12));
  }
}
export function anchors(yard: Yard, hull: Hull, x: number, z: number, size: number, windlass: number): void {
  for (const s of [1, -1]) {
    const p = hull.on(x, z, 0.12, s), a = hull.turn(x, z) * s;
    yard.placed(p, a, () => {
      yard.add('dark', new THREE.TorusGeometry(size * 0.2, size * 0.07, 6, 14).rotateY(Math.PI / 2).translate(-0.05, 0, size * 0.35));
      if (!yard.fine) return;
      yard.add('dark', box([0.05, 0, 0], [size * 0.16, size * 0.18, size * 0.95], 0.03)).add('dark', box([0.1, 0, -size * 0.5], [size * 0.3, size * 0.95, size * 0.26], 0.05));
      for (const k of [1, -1]) yard.add('dark', turned(box([0.12, k * size * 0.42, -size * 0.2], [size * 0.1, size * 0.16, size * 0.62], 0.03), 'x', -k * 0.32, [0, k * size * 0.42, -size * 0.45]));
    });
    if (!yard.fine) continue;
    const deck = hull.deck(x), from: P3 = [windlass + 0.5, s * 0.75, deck + 0.42], to: P3 = [hull.x(x, deck) - 0.6, s * Math.max(0.3, hull.y(x, deck) - 0.5), deck + 0.05], n = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 0.26);
    for (let i = 0; i < n; i++) { const k = i / n; yard.add('dark', new THREE.TorusGeometry(0.1, 0.032, 4, 8).scale(1.5, 1, 1).rotateX(i % 2 ? Math.PI / 2 : 0.2).rotateZ(Math.atan2(to[1] - from[1], to[0] - from[0])).translate(lerp(from[0], to[0], k), lerp(from[1], to[1], k), Math.max(deck + 0.08, lerp(from[2], to[2], k * 3)))); }
  }
  const z0 = hull.deck(windlass);
  yard.add('dark', box([windlass, 0, z0 + 0.3], [1.5, 2, 0.6], 0.06)).add('dark', lathe([[-1.5, 0.3], [-1.3, 0.34], [-1.15, 0.2], [-0.95, 0.42], [-0.6, 0.42], [-0.5, 0.2], [0.5, 0.2], [0.6, 0.42], [0.95, 0.42], [1.15, 0.2], [1.3, 0.34], [1.5, 0.3]], [windlass, 0, z0 + 0.62], 'y', yard.fine ? 18 : 8));
}
export function winch(yard: Yard, x: number, y: number, z: number): void {
  yard.placed([x, y, z], 0, () => {
    yard.add('dark', box([0, 0, 0.18], [1.5, 1.7, 0.36], 0.04)).add('dark', lathe([[-1.05, 0.2], [-0.85, 0.24], [-0.7, 0.14], [-0.6, 0.42], [-0.52, 0.42], [-0.5, 0.24], [0.5, 0.24], [0.52, 0.42], [0.6, 0.42], [0.7, 0.14], [0.85, 0.24], [1.05, 0.2]], [0, 0, 0.62], 'y', yard.fine ? 16 : 7));
    if (yard.fine) yard.add('rope', lathe([[-0.48, 0.3], [0.48, 0.3]], [0, 0, 0.62], 'y', 14)).add('dark', tube([[-0.75, 0.62, 0.55], [-0.1, 0.62, 0.62]], 0.13, 8)).add('dark', tube([[-0.75, -0.62, 0.55], [-0.1, -0.62, 0.62]], 0.13, 8));
  });
}
/** A hatch: its coaming, and boards under canvas held by battens. */
export function hatch(yard: Yard, x: number, l: number, w: number, z: number, high = 1): void {
  yard.placed([x, 0, z], 0, () => {
    yard.add('upper', box([0, 0, high / 2 - 0.05], [l, w * 2, high + 0.1], 0.04));
    yard.add('canvas', sheet([-1, -0.98, -0.5, 0, 0.5, 0.98, 1].map((i) => [-1, -0.98, -0.5, 0, 0.5, 0.98, 1].map((j): P3 => { const edge = Math.abs(i) === 1 || Math.abs(j) === 1; return [(i * (l + 0.1)) / 2, j * (w + 0.05), edge ? high * 0.72 : high + 0.08 + 0.1 * (1 - j * j)]; })), [0, 0, -9]));
    if (!yard.fine) return;
    for (let k = -l / 2 + 0.7; k < l / 2; k += 1.2) for (const s of [1, -1]) yard.add('upper', box([k, s * (w + 0.09), high * 0.45], [0.07, 0.14, high * 0.8], 0));
    for (const k of [-0.3, 0.3]) yard.add('rope', tube([[k * l, -w - 0.08, high * 0.7], [k * l, -w, high + 0.1], [k * l, 0, high + 0.2], [k * l, w, high + 0.1], [k * l, w + 0.08, high * 0.7]], 0.03, 4));
  });
}
/** Four blades on a shaft, and a rudder. */
export function screws(yard: Yard, x: number, ys: number[], z: number, r: number): void {
  for (const y of ys) {
    yard.add('brass', lathe([[-0.5 * r, 0.02], [-0.35 * r, 0.12 * r], [0.2 * r, 0.17 * r], [0.3 * r, 0.12 * r]], [x, y, z], 'x', 14)).add('red', tube([[x + 0.25 * r, y, z], [x + 7 * r, y * 0.86, z + 0.3 * r]], 0.09 * r, 8));
    for (let b = 0; b < 4; b++) {
      const a = (b * Math.PI) / 2 + 0.5, rows = Array.from({ length: 7 }, (_, i) => { const q = 0.14 + (0.86 * i) / 6, wide = 0.36 * Math.sin(Math.min(1, q * 1.02) * Math.PI) ** 0.6 + 0.06, twist = 1.15 - 0.62 * q; return [-1, 0, 1].map((k): P3 => { const u = k * wide, px = u * Math.sin(Math.PI / 2 - twist) * 0.8, s = u * Math.cos(Math.PI / 2 - twist); return [x + px * r, y + (Math.cos(a) * q - Math.sin(a) * s) * r, z + (Math.sin(a) * q + Math.cos(a) * s) * r]; }); });
      yard.add('brass', sheet(rows));
    }
  }
}
export function rudder(yard: Yard, x: number, l: number, low: number, high: number): void {
  const at = (u: number, h: number, s: number): P3 => [x - u * l, s * 0.16 * Math.sqrt(Math.max(0, u)) * (1 - u) * 2.2, h], rows = [low, lerp(low, high, 0.5), high].map((h) => Array.from({ length: 8 }, (_, i) => at(i / 7, h, 1)));
  yard.add('hull', sheet(rows, [x - l / 2, 0, (low + high) / 2]), true);
}
/** A round raft of cork. */
export const raft = (yard: Yard, at: P3, l: number, w: number, tilt = 0): void => {
  const g = tube(Array.from({ length: 22 }, (_, i): P3 => { const a = (i / 22) * Math.PI * 2; return [Math.cos(a) * l * Math.min(1, 0.72 + 0.28 * Math.abs(Math.cos(a))), Math.sin(a) * w, 0]; }), 0.19, yard.fine ? 8 : 4, true);
  yard.add('canvas', turned(g, 'x', tilt).translate(...at));
};

// ---------- Guns ----------
const pipe = (from: number, to: number, r0: number, r1: number, y = 0, n = 12) => tube([[from, y, 0], [lerp(from, to, 0.42), y, 0], [lerp(from, to, 0.43), y, 0], [to, y, 0]], [r0, r0 * 0.94, r0 * 0.78, r1], n);
/** Barrels, raised about the pin: built along +x from the origin, then moved to the pin. */
const raised = (yard: Yard, pin: P2, make: () => void) => yard.placed([pin[0], 0, pin[1]], 0, make);
/** An open shield round one barrel, as on destroyers. `bore` in metres. */
export function deckGun(yard: Yard, at: P3, rest: number, bore: number, arc = 2.3): void {
  const k = bore / 0.12, n = yard.fine ? 12 : 6, pin: P2 = [0.25 * k, 1.35 * k];
  yard.mount({ at, rest, pin, arc, high: 0.6 }, () => {
    yard.add('gun', lathe([[0, 1.25 * k], [0.12 * k, 1.25 * k], [0.16 * k, 0.8 * k], [0.8 * k, 0.55 * k], [0.95 * k, 0.62 * k]], [0, 0, 0], 'z', yard.fine ? 24 : 10));
    // The shield: a front that leans back, cheeks and a roof, open behind.
    const outline = (y: number): P3[] => [[1.25 * k, y, 0.35 * k], [0.95 * k, y, 1.9 * k], [0.55 * k, y, 2.35 * k], [-0.75 * k, y, 2.3 * k]];
    yard.add('gun', sheet([-1, -0.98, 0, 0.98, 1].map((q) => outline(q * 1.12 * k)), [-1, 0, 1]));
    for (const s of [1, -1]) yard.add('gun', sheet([[[1.25 * k, s * 1.12 * k, 0.35 * k], [-0.35 * k, s * 1.2 * k, 0.35 * k]], [[0.95 * k, s * 1.12 * k, 1.9 * k], [-0.6 * k, s * 1.2 * k, 1.9 * k]], [[0.55 * k, s * 1.12 * k, 2.35 * k], [-0.75 * k, s * 1.12 * k, 2.3 * k]]], [0, 0, 1.2 * k]));
    if (yard.fine) {
      yard.add('dark', box([0.98 * k, 0, 1.38 * k], [0.34 * k, 0.56 * k, 1 * k], 0.02));
      for (const s of [1, -1]) yard.add('gun', box([0.1 * k, s * 0.5 * k, 1.15 * k], [0.7 * k, 0.12 * k, 0.8 * k], 0.02)).add('brass', turned(new THREE.TorusGeometry(0.2 * k, 0.025, 5, 14), 'z', 0).rotateX(Math.PI / 2).translate(-0.15 * k, s * 0.72 * k, 1.15 * k)).add('dark', box([0.95 * k, s * 0.75 * k, 1.75 * k], [0.2 * k, 0.24 * k, 0.12 * k], 0)).add('dark', box([-0.75 * k, s * 0.7 * k, 0.55 * k], [0.4 * k, 0.4 * k, 0.05], 0.01));
    }
  }, () => raised(yard, pin, () => {
    yard.add('gun', pipe(-1.05 * k, 4.7 * k, 0.21 * k, 0.1 * k, 0, n)).add('gun', box([-1.05 * k, 0, 0], [0.5 * k, 0.5 * k, 0.5 * k], 0.04)).add('dark', new THREE.CircleGeometry(0.06 * k, 10).rotateY(Math.PI / 2).translate(4.71 * k, 0, 0));
    if (yard.fine) yard.add('gun', tube([[-0.7 * k, 0, 0.27 * k], [1.4 * k, 0, 0.27 * k]], 0.09 * k, 8)).add('gun', tube([[-0.7 * k, 0, -0.26 * k], [1 * k, 0, -0.26 * k]], 0.08 * k, 8));
  }));
}
/** A closed house for two barrels (or one), as on the cruiser. */
export function turret(yard: Yard, at: P3, rest: number, twin: boolean, arc = 2.3): void {
  const w = twin ? 1.95 : 1.4, l = twin ? 5.4 : 4.3, high = 2.35, pin: P2 = [1.35, 1.35], f = l * 0.42, r = -l * 0.58;
  yard.mount({ at, rest, pin, arc, high: 0.6 }, () => {
    yard.add('gun', lathe([[-0.9, w + 0.45], [0.05, w + 0.45], [0.12, w + 0.2], [0.35, w + 0.1], [0.36, 0]], [0, 0, 0], 'z', yard.fine ? 40 : 14));
    // Six faces: a sloped front, cheeks that narrow ahead, and a roof that falls towards both ends.
    const ring = (z: number, front: number, n: number, back: number): P3[] => [[front, -w * n, z], [front, w * n, z], [front - 1.3, w, z], [back, w * 0.86, z], [back, -w * 0.86, z], [front - 1.3, -w, z], [front, -w * n, z]];
    const a = ring(0.3, f + 0.35, 0.72, r), b = ring(high, f - 0.75, 0.66, r + 0.15), t = ring(high + 0.14, f - 1.15, 0.5, r + 0.6);
    const flat = (p: P3, q: P3, u: P3, v: P3) => yard.add('gun', sheet([[p, q], [u, v]], [-0.3, 0, 1.2]));
    for (let i = 0; i < 6; i++) { flat(a[i], a[i + 1], b[i], b[i + 1]); flat(b[i], b[i + 1], t[i], t[i + 1]); }
    yard.add('gun', new THREE.ShapeGeometry(new THREE.Shape(t.slice(0, 6).map((p) => new THREE.Vector2(p[0], p[1])))).translate(0, 0, high + 0.14));
    if (!yard.fine) return;
    for (const y of twin ? [0.72, -0.72] : [0]) yard.add('dark', turned(box([f - 0.05, y, 1.42], [0.2, 0.62, 1.3], 0.02), 'y', -0.42, [f - 0.05, y, 1.42]));
    for (const s of [1, -1]) {
      yard.add('gun', box([f - 1.5, s * (w * 0.62), high + 0.22], [0.55, 0.4, 0.3], 0.03)).add('dark', box([f - 1.21, s * w * 0.62, high + 0.24], [0.04, 0.3, 0.14], 0));
      yard.add('gun', box([r + 1.1, s * (w * 0.93), 1.25], [0.7, 0.12, 1.4], 0.04));
      for (const z of [0.7, 1.05, 1.4, 1.75]) yard.add('dark', thin([r + 1.9, s * (w * 0.97 + 0.08), z], [r + 2.3, s * (w * 0.98 + 0.08), z], 0.02));
    }
    yard.add('gun', lathe([[0, 0.45], [0.12, 0.45], [0.18, 0.38], [0.2, 0]], [r + 1.7, w * 0.35, high + 0.12], 'z', 16)).add('gun', box([r + 0.8, 0, high + 0.35], [0.28, w * 2.3, 0.28], 0.05));
  }, () => raised(yard, pin, () => {
    for (const y of twin ? [0.72, -0.72] : [0]) yard.add('gun', pipe(-0.4, 6.9, 0.27, 0.125, y, yard.fine ? 14 : 7)).add('canvas', lathe([[0, 0.42], [0.25, 0.44], [0.5, 0.33], [0.7, 0.3]], [0.45, y, 0], 'x', yard.fine ? 14 : 6)).add('dark', new THREE.CircleGeometry(0.08, 10).rotateY(Math.PI / 2).translate(6.91, y, 0));
  }));
}
/** A light gun against aircraft on a stand; `size` 1 for a machine gun of 40 mm. */
export function flak(yard: Yard, at: P3, rest: number, size = 1, barrels = 1): void {
  const pin: P2 = [0, 1.25 * size];
  yard.mount({ at, rest, pin, arc: 2.8, high: 1.35 }, () => {
    yard.add('gun', lathe([[0, 0.55 * size], [0.1 * size, 0.5 * size], [0.2 * size, 0.26 * size], [0.9 * size, 0.2 * size], [1 * size, 0.3 * size]], [0, 0, 0], 'z', yard.fine ? 16 : 7));
    for (const s of [1, -1]) yard.add('gun', box([0, s * 0.24 * size, 1.15 * size], [0.4 * size, 0.07 * size, 0.55 * size], 0.02));
  }, () => raised(yard, pin, () => {
    for (let i = 0; i < barrels; i++) { const y = (i - (barrels - 1) / 2) * 0.24 * size; yard.add('gun', box([-0.1 * size, y, 0], [1 * size, 0.16 * size, 0.24 * size], 0.03)).add('dark', tube([[0.35 * size, y, 0], [1.75 * size, y, 0], [1.78 * size, y, 0], [2.05 * size, y, 0]], [0.055 * size, 0.045 * size, 0.075 * size, 0.09 * size], yard.fine ? 8 : 4)); }
    if (yard.fine) yard.add('brass', new THREE.TorusGeometry(0.16 * size, 0.014, 4, 16).rotateY(Math.PI / 2).translate(0.5 * size, 0, 0.32 * size)).add('dark', tube([[-0.6 * size, 0.3 * size, -0.05], [-1 * size, 0.33 * size, -0.35 * size]], 0.035 * size, 5)).add('dark', tube([[-0.6 * size, -0.3 * size, -0.05], [-1 * size, -0.33 * size, -0.35 * size]], 0.035 * size, 5));
  }));
}
/** Three tubes for torpedoes, side by side. */
export function torpedoTubes(yard: Yard, at: P3, rest: number): void {
  yard.mount({ at, rest, pin: [0, 0.8], arc: 2.6, high: 0 }, () => {
    yard.add('gun', lathe([[0, 1.5], [0.18, 1.5], [0.3, 0.9], [0.5, 0.9]], [0, 0, 0], 'z', yard.fine ? 24 : 10)).add('gun', box([0, 0, 0.52], [3.4, 1.9, 0.14], 0.03));
    for (const y of [-0.66, 0, 0.66]) {
      yard.add('gun', tube([[-3.6, y, 0.92], [2.6, y, 0.92], [2.61, y, 0.92], [3.9, y, 0.92]], [0.31, 0.31, 0.31, 0.31], yard.fine ? 16 : 7)).add('dark', new THREE.CircleGeometry(0.27, 14).rotateY(Math.PI / 2).translate(3.91, y, 0.92));
      yard.add('gun', lathe([[-0.35, 0.05], [-0.3, 0.26], [0, 0.34], [0.12, 0.34]], [-3.65, y, 0.92], 'x', yard.fine ? 14 : 6));
      if (yard.fine) for (const x of [-2.4, -0.8, 0.9, 2.5]) yard.add('gun', lathe([[0, 0.31], [0, 0.35], [0.1, 0.35], [0.1, 0.31]], [x, y, 0.92], 'x', 14));
    }
    yard.add('gun', box([-0.9, 0, 1.45], [1.1, 1, 0.75], 0.12));
  }, () => undefined);
}
