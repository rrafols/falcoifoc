// Canopies, cockpits and crews of the measured aircraft (detailed.ts).
import * as THREE from 'three';
import type { Canopy, P2, P3 } from './details/format';
import { add, cross, curve, dot, mix, Mesh, sub, thin, unit, type HullShape, type Opening, type PN, type Quality } from './detailed-geometry';
import type { Piece } from './detailed-parts';

const RAD = Math.PI / 180, lerp = THREE.MathUtils.lerp, clamp = THREE.MathUtils.clamp;

/** The glass as a function. */
class Arch {
  readonly x0: number;
  readonly x1: number;
  w: (x: number) => number;
  sill: (x: number) => number;
  top: (x: number) => number;
  private e: (x: number) => number;
  constructor(readonly c: Canopy) {
    const s = [...c.sections].sort((a, b) => a.x - b.x), xs = s.map((q) => q.x);
    const f = (v: (q: (typeof s)[0]) => number) => {
      const k = curve(xs, s.map(v));
      return (x: number) => k(x)[0];
    };
    this.x0 = xs[0];
    this.x1 = xs[xs.length - 1];
    this.w = f((q) => Math.max(0.01, q.w));
    this.sill = f((q) => q.sill);
    this.top = f((q) => Math.max(q.sill + 0.004, q.top));
    this.e = f((q) => Math.max(1.2, q.e ?? 2.3));
  }
  /** Angle in degrees: 0 = left sill, 90 = top, 180 = right sill. */
  at(x: number, a: number): P3 {
    if (this.c.roof) {
      // A bend at 60 degrees, a little rounded.
      const b = Math.min(a, 180 - a), k = Math.min(1, b / 60), w = this.w(x), r = w * this.c.roof, z = this.sill(x), h = this.top(x) - z;
      return [x, (a > 90 ? -1 : 1) * (b < 60 ? lerp(w, r, k) : (r * (90 - b)) / 30), z + h * (b < 60 ? k * 0.95 : 0.95 + 0.05 * Math.sin(((b - 60) / 30) * Math.PI / 2))];
    }
    const q = 2 / this.e(x), c = Math.cos(a * RAD), s = Math.max(0, Math.sin(a * RAD)), sill = this.sill(x);
    return [x, Math.sign(c) * this.w(x) * Math.abs(c) ** q, sill + (this.top(x) - sill) * s ** q];
  }
  out(x: number, a: number): P3 {
    const d = 0.01, p = this.at(x, a), u = sub(this.at(Math.min(this.x1, x + d), a), this.at(Math.max(this.x0, x - d), a)), v = sub(this.at(x, Math.min(180, a + 1.5)), this.at(x, Math.max(0, a - 1.5)));
    const n = unit(cross(u, v)), from: P3 = [0, p[1], p[2] - this.sill(x) + 0.05];
    return dot(n, from) < 0 ? [-n[0], -n[1], -n[2]] : n;
  }
  /** Angle where the arch is this far from the centre line. */
  angleAt(x: number, y: number): number {
    let a = 0;
    while (a < 90 && this.at(x, a)[1] > y) a += 1;
    return a;
  }
  private line: { A: P3; B: P3; S: P3; angle: number } | null | undefined;
  /** Corners of the left half of a windscreen with a flat pane: its foot, its top corner, and the sill below it. */
  get flat(): { A: P3; B: P3; S: P3; angle: number } | null {
    if (this.line !== undefined) return this.line;
    const { from, to, flat } = this.c.windscreen, x1 = Math.min(this.x1, to), x0 = clamp(from, this.x0, x1 - 0.02);
    if (!flat) return (this.line = null);
    const angle = this.angleAt(x0, Math.min(flat, this.w(x0) * 0.85));
    return (this.line = { A: [x1, Math.min(flat, Math.max(0.05, this.w(x1))), this.sill(x1)], B: this.at(x0, angle), S: this.at(x0, 0), angle });
  }
  get screen(): number {
    return clamp(this.c.windscreen.from, this.x0, this.x1);
  }
  /** How high there is room under the glass, this far from the centre line. */
  roof(x: number, y: number): number {
    const f = this.flat, u = clamp(x, this.x0, this.x1);
    if (f && u > f.S[0]) return lerp(f.B[2], f.A[2], (u - f.S[0]) / (f.A[0] - f.S[0]));
    return this.at(u, this.angleAt(u, Math.abs(y)))[2];
  }
  /** The foot of the glass, on the left. */
  foot(x: number): P3 {
    const f = this.flat;
    if (f && x > f.S[0]) return mix(f.S, f.A, (x - f.S[0]) / (f.A[0] - f.S[0]));
    return [x, this.w(x), this.sill(x)];
  }
}

/** A strip of metal along a path lying on the glass; its inner side apart. */
export function band(out: Mesh, inner: Mesh, path: PN[], width: number, q: Quality): void {
  const rows = path.map(([p, n], i) => {
    const t = unit(sub(path[Math.min(path.length - 1, i + 1)][0], path[Math.max(0, i - 1)][0])), b = unit(cross(n, t)), h = width / 2;
    return { p, n, b, a: add(add(p, b, h), n, 0.006), c: add(add(p, b, -h), n, 0.006), d: add(add(p, b, -h), n, -0.01), e: add(add(p, b, h), n, -0.01) };
  });
  const minus = (v: P3): P3 => [-v[0], -v[1], -v[2]];
  out.grid(rows.map((r) => [[r.a, r.n], [r.c, r.n]]));
  inner.grid(rows.map((r) => [[r.d, minus(r.n)], [r.e, minus(r.n)]]));
  if (q.lite) return;
  out.grid(rows.map((r) => [[r.c, minus(r.b)], [r.d, minus(r.b)]]));
  out.grid(rows.map((r) => [[r.e, r.b], [r.a, r.b]]));
}

export interface Cabin {
  arch: Arch;
  /** The part that is open to the inside; the hull stays closed under the rest of the glass. */
  opening: Opening;
  /** Everybody in it: eyes and which way they look. */
  crew: { eye: P3; back: boolean }[];
}

/** As far forward as there is still room between the sides of the windscreen for a panel. */
function panelAt(arch: Arch, eye: number): number {
  let x = Math.min(eye + 0.62, arch.x1 - 0.03);
  while (x > eye + 0.4 && arch.foot(x)[1] < 0.23) x -= 0.02;
  return x;
}

/** Where the hull has to be opened for a canopy. */
export function cabin(c: Canopy, gunner: P3 | null): Cabin {
  const arch = new Arch(c), { eye } = c;
  // In front of the pilot the hull is closed: the panel hangs from it, the windscreen stands on it.
  const open = c.kind === 'open', x1 = open ? Math.max(eye[0] + 0.42, Math.min(eye[0] + 0.62, arch.x0 + 0.2)) : panelAt(arch, eye[0]), sides = eye[1] ? [eye[1], -eye[1]] : arch.w(clamp(eye[0], arch.x0, arch.x1)) > 0.58 ? [0.34, -0.34] : [0];
  const crew = sides.map((y) => ({ eye: [eye[0], y, eye[2]] as P3, back: false }));
  let x0 = open ? eye[0] - 0.33 : Math.max(eye[0] - 0.42, arch.x0 + 0.03);
  if (gunner && !open && gunner[0] > arch.x0 - 0.2 && gunner[0] < eye[0] - 0.7) {
    const x = Math.max(gunner[0], arch.x0 + 0.35);
    crew.push({ eye: [x, 0, Math.min(eye[2], arch.top(x) - 0.16)], back: true });
    x0 = Math.max(x - 0.45, arch.x0 + 0.03);
  }
  if (open) {
    // An oval, as wide as the shoulders.
    const wide = Math.max(0.25, arch.w(arch.x0)), sill = arch.sill(arch.x0);
    return { arch, crew, opening: { x0, x1, edge: (x) => [wide * (1 - Math.abs(clamp((2 * (x - x0)) / (x1 - x0) - 1, -1, 1)) ** 3.5 * 0.45), sill] } };
  }
  return { arch, crew, opening: { x0, x1, edge: (x) => { const [, y, z] = arch.foot(clamp(x, arch.x0, arch.x1)); return [y, z]; } } };
}

/** Glass, frames and what is inside. `host` is the hull that carries it; `sight`: it has guns to aim. */
export function buildCabin(on: Piece, cab: Cabin, host: HullShape, q: Quality, sight: boolean, headFor?: (eye: P3) => Piece | null): void {
  const { arch, opening } = cab, c = arch.c, open = c.kind === 'open';
  const glass = new Mesh(), frames = new Mesh(), inner = new Mesh(), skirt = new Mesh(), M = q.lite ? 12 : 24, edge = arch.screen, flat = arch.flat;
  const hoops = c.hoops.filter((h) => h.x >= arch.x0 - 0.02 && h.x <= arch.x1 + 0.02);
  const span = (a: number, b: number) => thin(Array.from({ length: 41 }, (_, i) => lerp(a, b, i / 40)), [arch.w, arch.sill, arch.top], q.tol * 1.5, hoops.map((h) => h.x).filter((x) => x > a && x < b));
  const sheet = (a: number, b: number, inwards = false) => {
    const rows = span(a, b).map((x) => Array.from({ length: M + 1 }, (_, j): PN => {
      const n = arch.out(x, (j / M) * 180);
      return [arch.at(x, (j / M) * 180), inwards ? [-n[0], -n[1], -n[2]] : n];
    }));
    glass.grid(inwards ? rows.reverse() : rows);
  };
  // The windscreen of an open cockpit rises away from the pilot, who would look at its shiny outer face: that part is turned round.
  const rise = Array.from({ length: 41 }, (_, i) => lerp(arch.x0, arch.x1, i / 40)), peak = open ? rise.reduce((p, x) => (arch.top(x) > arch.top(p) + 1e-4 ? x : p)) : arch.x0;

  // --- Glass
  if (c.gunner !== 'bare') {
  if (open && !flat && peak > arch.x0 + 0.01) {
    sheet(arch.x0, peak, true);
    if (peak < arch.x1 - 0.01) sheet(peak, arch.x1);
  } else if (!flat || edge > arch.x0 + 0.01) sheet(arch.x0, flat ? edge : arch.x1);
  if (flat) {
    const { A, B, angle } = flat, right = (p: P3): P3 => [p[0], -p[1], p[2]], top = Array.from({ length: 7 }, (_, i) => arch.at(edge, angle + ((180 - 2 * angle) * i) / 6));
    glass.facet([A, B, ...top.slice(1, -1), right(B), right(A)], [1, 0, 0.6]);
    const n = Math.max(3, Math.round((M * angle) / 180)), side = Array.from({ length: n + 1 }, (_, i) => arch.at(edge, (angle * i) / n));
    for (const s of [1, -1]) {
      const m = new Mesh(), normals = side.map((p, i) => {
        const v = unit(cross(sub(p, A), sub(side[Math.min(n, i + 1)], side[Math.max(0, i - 1)])));
        return dot(v, [0.2, 1, 0.3]) < 0 ? ([-v[0], -v[1], -v[2]] as P3) : v;
      });
      m.grid([side.map((p, i): PN => [p, normals[i]]), side.map((_, i): PN => [A, normals[i]])]);
      glass.append(m, s);
    }
  }
  on.glass(glass);

  // --- Frames
  const limit = flat ? edge : arch.x1;
  const across = (at: number, lean = 0): PN[] => Array.from({ length: M + 1 }, (_, j) => {
    const a = (j / M) * 180, x = clamp(at - Math.tan(lean * RAD) * (arch.at(at, a)[2] - arch.sill(at)), arch.x0 + 0.004, limit);
    return [arch.at(x, a), arch.out(x, a)];
  });
  for (const h of hoops) if (!(flat && h.x > edge + 0.03)) band(frames, inner, across(clamp(h.x, arch.x0 + 0.004, arch.x1), h.lean), h.width, q);
  const usual = hoops.length ? Math.min(...hoops.map((h) => h.width)) : 0.03;
  if (!hoops.some((h) => Math.abs(h.x - edge) < 0.05) && edge > arch.x0 + 0.05) band(frames, inner, across(edge), usual, q);
  for (const r of c.rails) for (const a of Math.abs(r.angle - 90) < 1 ? [90] : [r.angle, 180 - r.angle]) {
    const from = Math.max(r.from, arch.x0 + 0.005), to = Math.min(r.to, limit);
    if (to - from > 0.03) band(frames, inner, span(from, to).map((x): PN => [arch.at(x, a), arch.out(x, a)]), r.width, q);
  }
  const sides = (path: PN[], width: number) => {
    const m = new Mesh(), n = new Mesh();
    band(m, n, path, width, q);
    frames.append(m).append(m, -1);
    inner.append(n).append(n, -1);
  };
  const feet = [...span(arch.x0, limit).map(arch.foot.bind(arch)), ...(flat ? [mix(flat.S, flat.A, 0.5), flat.A] : [])];
  sides(feet.map((p, i): PN => {
    const t = sub(feet[Math.min(feet.length - 1, i + 1)], feet[Math.max(0, i - 1)]);
    return [p, unit([-t[1], Math.abs(t[0]) + 0.01, 0.25 * Math.abs(t[0])])];
  }), Math.min(0.045, usual * 1.3));
  if (flat) {
    const { A, B } = flat, out = unit([0.5, 0.75, 0.45]);
    sides([[A, out], [B, out]], usual * 1.15);
    band(frames, inner, [[A, [0.8, 0, 0.6]], [[A[0], -A[1], A[2]], [0.8, 0, 0.6]]], usual * 1.15, q);
  }
  // From the foot of the glass down to the hull, wherever it stands clear of it.
  const down = feet.map((p): PN[] => {
    const h = host.point(clamp(p[0], host.x0, host.x1), host.angleOf(clamp(p[0], host.x0, host.x1), p[1], p[2]));
    return [[p, unit([0.05, 1, 0.2])], [add(h[0], h[1], -0.004), h[1]]];
  });
  // Not over the hole of an open one.
  const over = down.map(([[p]]) => open && p[0] < opening.x1);
  if (down.length > 1) skirt.grid(down, false, (i) => over[i]);
  on.paint(frames, 'plainAbove').solid('cabin', inner).paint(new Mesh().append(skirt).append(skirt, -1), 'above');
  if (flat && Math.abs(flat.A[2] - host.top(clamp(flat.A[0], host.x0, host.x1))) < 0.25) {
    const n = 6, m = new Mesh(), x = clamp(flat.A[0], host.x0, host.x1), z = flat.A[2];
    m.skin([Array.from({ length: n + 1 }, (_, i): P3 => [x, lerp(flat.A[1], -flat.A[1], i / n), z]), Array.from({ length: n + 1 }, (_, i): P3 => {
      const y = lerp(flat.A[1], -flat.A[1], i / n);
      return [x + 0.01, y, host.point(x, Math.acos(clamp(Math.abs(y) / host.width(x), 0, 1)))[0][2] - 0.004];
    })], () => [1, 0, 0.3]);
    on.paint(m, 'plainAbove');
  }
  }

  // --- The well: walls and floor
  const eye = cab.crew[0].eye, { x0, x1 } = opening, tub = new Mesh();
  const deepest = Math.max(...[x0, (x0 + x1) / 2, x1].map((x) => host.bottom(clamp(x, host.x0, host.x1)))) + 0.07, floor = Math.max(eye[2] - 1.02, deepest);
  const R = q.lite ? 4 : 8, ribs = Array.from({ length: R }, (_, i) => lerp(x0, x1, i / (R - 1))).map((x) => {
    const inside = clamp(x, host.x0, host.x1), [w, sill] = opening.edge(x), h = host.point(inside, clamp(host.angleOf(inside, w, sill), 4 * RAD, 86 * RAD))[0];
    const half = (z: number) => Math.max(0.05, Math.min(Math.max(w, 0.3), host.halfAt(inside, z) - 0.025)), mid = lerp(h[2], floor, 0.45), lip = Math.min(w, h[1]) - 0.012;
    const left: P3[] = [h, [x, lip, h[2] - 0.03], [x, half(mid), mid], [x, half(floor + 0.06), floor + 0.06], [x, half(floor + 0.06) * 0.7, floor]];
    return [...left, ...left.map((p): P3 => [p[0], -p[1], p[2]]).reverse()];
  });
  tub.skin(ribs, (p) => [0, -p[1], (floor + 0.5 - p[2]) * 0.3 + 0.05]);
  tub.cap(ribs[0], [1, 0, 0]);
  tub.cap(ribs[ribs.length - 1], [-1, 0, 0]);
  on.solid('cabin', tub);
  if (open) {
    // The padded rim.
    const n = q.lite ? 5 : 11, xs = Array.from({ length: n }, (_, i) => lerp(x0, x1, (1 - Math.cos((i / (n - 1)) * Math.PI)) / 2));
    const rim = xs.map((x): P3 => { const [w, z] = opening.edge(x); return host.point(x, host.angleOf(x, w, z))[0]; });
    const ring = [...rim, ...rim.map((p): P3 => [p[0], -p[1], p[2]]).reverse()];
    on.solid('leather', new Mesh().tube([...ring, ring[0]], 0.026, q.lite ? 5 : 8, false));
  }

  // --- Panel, coaming and gunsight
  const room = Math.min(1, (eye[2] - floor) / 1.02), xp = x1 - 0.02, down2 = (d: number) => eye[2] - 0.25 - (d - 0.25) * room;
  const wide = Math.max(0.12, Math.min(opening.edge(xp)[0], arch.w(clamp(xp, arch.x0, arch.x1))) - 0.02), sill = opening.edge(xp)[1];
  const crown = Math.min(eye[2] - 0.17, Math.max(sill + 0.03, eye[2] - 0.27)), low = down2(0.72);
  const top = Array.from({ length: 11 }, (_, i): P2 => {
    const a = (i / 10) * Math.PI;
    return [Math.cos(a) * wide, Math.min(sill, crown - 0.03) + (crown - Math.min(sill, crown - 0.03)) * Math.sin(a) ** 0.6];
  });
  if (!c.gunner) {
  const board = new Mesh();
  board.cap([...top.map(([y, z]): P3 => [xp, y, z]), [xp, -wide * 0.75, low], [xp, wide * 0.75, low]], [-1, 0, 0]);
  on.solid('black', board);
  const hood = new Mesh(), front = Math.min(arch.x1 - 0.04, xp + 0.5), rows = [xp - 0.05, xp + 0.02, (xp + 0.02 + front) / 2, front].map((x, i) => {
    const w = i < 2 ? wide : Math.max(0.04, Math.min(wide, arch.foot(x)[1] - 0.02)), s = i < 2 ? 0 : Math.min(0, arch.sill(clamp(x, arch.x0, arch.x1)) - sill);
    // Never through the windscreen.
    return top.map(([y, z]): P3 => [x, (y / wide) * w, i < 2 ? z + 0.008 : Math.min(z + 0.008 + s, arch.roof(x, (y / wide) * w) - 0.025)]);
  });
  hood.skin(rows, () => [0, 0, 1]);
  const under = new Mesh();
  under.skin(rows.slice(0, 2).map((r) => r.map((p): P3 => [p[0], p[1], p[2] - 0.006])), () => [0, 0, -1]);
  on.solid('dark', hood).solid('dark', under);
  const dials = new Mesh(), rings = new Mesh(), marks = new Mesh(), S = q.lite ? 8 : q.several ? 12 : 18;
  const dial = (y: number, z: number, r: number, turn: number) => {
    rings.lathe([[-0.012, r], [-0.012, r * 1.16], [0, r * 1.2]], [xp, y, z], S);
    dials.lathe([[-0.006, 0.0005], [-0.006, r]], [xp, y, z], S);
    if (q.lite) return;
    const hand = (a: number, from: number, to: number, w: number) => {
      const d: P2 = [Math.sin(a), Math.cos(a)], at = (k: number, s: number): P3 => [xp - 0.009, y - d[0] * r * k + d[1] * s, z + d[1] * r * k + d[0] * s];
      marks.facet([at(from, w), at(to, w * 0.4), at(to, -w * 0.4), at(from, -w)], [-1, 0, 0]);
    };
    hand(turn, -0.15, 0.75, r * 0.07);
    for (let k = 0; k < 8; k++) hand((k / 8) * Math.PI * 2, 0.8, 0.95, r * 0.05);
  };
  const face = Math.min(0.043, wide * 0.15), first = crown - face * 2.1;
  for (const m of wide > 0.5 ? [-0.5, 0.5] : [0]) for (let i = -1; i <= 1; i++) for (let j = 0; j < 2; j++) dial(m * wide + i * face * 2.55, first - j * face * 2.6, face, i * 1.7 + j * 2.3 + m);
  if (wide > 0.24) for (const s of [1, -1]) for (let j = 0; j < 3; j++) dial(s * (wide > 0.5 ? face * 0.9 : Math.min(wide * 0.82, face * 5.4)), first - face * 0.8 - j * face * 1.9, face * 0.62, j * 2 + s);
  on.solid('dial', dials).solid('frame', rings).solid('white', marks);
  if (sight) {
    const x = xp - 0.02, z = eye[2] - 0.115, y = open ? 0 : eye[1], m = new Mesh();
    if (open) {
      // A telescope through the windscreen.
      m.tube([[x - 0.16, 0, z + 0.035], [x - 0.12, 0, z + 0.035], [x + 0.62, 0, z + 0.035]], [0.03, 0.022, 0.022], q.lite ? 6 : 12);
      m.box([x + 0.02, 0, z - 0.02], [0.03, 0.025, 0.1]);
      on.solid('black', m);
    } else {
      m.box([x, y, z - 0.02], [0.09, 0.06, 0.075]);
      if (crown < z - 0.06) m.box([x + 0.01, y, (crown + z - 0.05) / 2], [0.035, 0.03, z - 0.05 - crown + 0.02]);
      m.box([x + 0.03, y, z + 0.03], [0.02, 0.052, 0.02]);
      m.tube([[x - 0.045, y, z - 0.02], [x - 0.07, y, z - 0.02]], 0.02, 8);
      on.solid('black', m);
      const plate = new Mesh(), t = 42 * RAD;
      plate.facet(([[1, 1], [-1, 1], [-1, -1], [1, -1]] as P2[]).map(([a, b]): P3 => [x + 0.015 + b * 0.04 * Math.sin(t) * -1, y + a * 0.028, z + 0.062 + b * 0.04 * Math.cos(t)]), [-1, 0, 0.5]);
      on.glass(plate);
    }
  }

  // --- Consoles and levers
  const wall = Math.min(wide, host.halfAt(clamp(eye[0], host.x0, host.x1), down2(0.6)) - 0.04), consoles = new Mesh();
  if (wall > 0.2) for (const s of [1, -1]) consoles.box([eye[0] + 0.2, s * (wall - 0.05), down2(0.62)], [0.55, 0.09, 0.16]);
  on.solid('frame', consoles);
  const lever = (p: P3, to: P3, knob: 'red' | 'black' | 'yellow') => on.solid('steel', new Mesh().tube([p, to], 0.006, 5)).solid(knob, new Mesh().ball(to, [0.018, 0.018, 0.018], q.lite ? 5 : 8));
  lever([eye[0] + 0.3, wall - 0.05, down2(0.55)], [eye[0] + 0.33, wall - 0.06, down2(0.42)], 'black');
  lever([eye[0] + 0.24, wall - 0.05, down2(0.55)], [eye[0] + 0.22, wall - 0.06, down2(0.44)], 'red');
  }

  // As broad as there is room for.
  const elbow = clamp((Math.min(host.halfAt(clamp(eye[0], host.x0, host.x1), down2(0.32)), host.halfAt(clamp(eye[0], host.x0, host.x1), down2(0.5)), Math.max(0.26, opening.edge((x0 + x1) / 2)[0])) - Math.abs(eye[1]) - 0.03) / 0.3, 0.68, 1);
  for (const { eye: e, back } of cab.crew) person(on, e, back, down2, floor, q, open, !back && !c.gunner, elbow, back ? on : headFor?.(e) ?? on);
  if (c.headrest) {
    const { x, top: z, w } = c.headrest, plate = new Mesh(), n = 10, ring = Array.from({ length: n + 1 }, (_, i): P2 => { const a = (i / n) * Math.PI; return [Math.cos(a) * w, z - w * 0.5 + Math.sin(a) * w * 0.5]; });
    const bottom = Math.min(down2(0.4), z - w), outline = [...ring, [-w, bottom] as P2, [w, bottom] as P2];
    for (const s of [1, -1]) plate.cap(outline.map(([y, h]): P3 => [x + s * 0.008, y, h]), [s, 0, 0]);
    plate.skin([1, -1].map((s) => outline.map(([y, h]): P3 => [x + s * 0.008, y, h])), (p) => [0, p[1], p[2] - z + w], true);
    on.solid('cabin', plate).solid('leather', new Mesh().ball([x + 0.03, 0, Math.min(z - 0.07, eye[2] + 0.02)], [0.045, Math.min(0.11, w * 0.6), 0.07], q.lite ? 6 : 12));
  }
}

/** Somebody in a seat, with the eyes at `eye`. */
export function person(on: Piece, eye: P3, back: boolean, down: (d: number) => number, floor: number, q: Quality, goggled: boolean, flying: boolean, broad: number, headOn: Piece = on): void {
  const s = q.lite ? 6 : q.several ? 9 : 12, f = back ? -1 : 1, at = (x: number, y: number, z: number): P3 => [eye[0] + x * f, eye[1] + y * broad, z], T = q.lite ? 5 : q.several ? 6 : 8;
  const seat = new Mesh();
  seat.box(at(-0.08, 0, down(0.86)), [0.38, 0.4 * broad, 0.03]);
  seat.box(at(-0.29, 0, (down(0.86) + down(0.28)) / 2), [0.025, 0.4 * broad, down(0.28) - down(0.86)]);
  for (const k of [1, -1]) seat.box(at(-0.12, k * 0.2, down(0.78)), [0.34, 0.015, 0.16]);
  on.solid('frame', seat);
  const z = eye[2], head = at(-0.075, 0, z + 0.005), dir = (x: number): number => head[0] + x * f;
  const suit = new Mesh(), hide = new Mesh();
  suit.ball(at(-0.13, 0, down(0.52)), [0.125, 0.185 * broad, 0.27], s).ball(at(-0.12, 0, down(0.29)), [0.1, 0.225 * broad, 0.095], s);
  for (const k of [1, -1]) {
    suit.tube([at(-0.12, k * 0.12, down(0.78)), at(0.12, k * 0.14, down(0.72)), at(0.34, k * 0.15, down(0.62)), at(0.42, k * 0.14, down(0.7)), at(0.5, k * 0.12, Math.max(floor + 0.06, down(0.98)))], [0.09, 0.085, 0.07, 0.06, 0.05], T);
    const hand: P3 = flying ? (k < 0 ? at(0.27, 0.01, down(0.52)) : at(0.3, 0.2, down(0.44))) : at(0.3, k * 0.09, down(0.32));
    suit.tube([at(-0.12, k * 0.2, down(0.29)), at(-0.04, k * 0.245, down(0.45)), at(0.06, k * 0.235, down(0.55)), hand], [0.066, 0.058, 0.05, 0.036], T);
    hide.ball(hand, [0.045, 0.036, 0.045], s - 2);
  }
  on.solid('cloth', suit).solid('leather', hide);
  const cap = new Mesh();
  if (flying) {
    const stick = new Mesh().tube([at(0.27, 0, floor), at(0.28, 0, down(0.62)), at(0.27, 0, down(0.46))], [0.013, 0.013, 0.017], T);
    on.solid('black', stick);
  }
  // Helmet, face, goggles.
  cap.ball(head, [0.108, 0.088, 0.118], s + 2);
  if (!q.lite) for (const k of [1, -1]) cap.ball([dir(-0.005), head[1] + k * 0.084, z - 0.01], [0.034, 0.018, 0.036], 8);
  headOn.solid('leather', cap);
  headOn.solid('skin', new Mesh().ball([dir(0.034), head[1], z - 0.035], [0.076, 0.064, 0.08], s));
  const lens = new Mesh(), strap = new Mesh(), lift = goggled ? 0.012 : 0.058, forth = goggled ? 0.094 : 0.078;
  for (const k of [1, -1]) {
    lens.ball([dir(forth), head[1] + k * 0.033, z + lift], [0.018, 0.029, 0.023], s - 2);
    if (!q.lite) strap.ball([dir(forth - 0.008), head[1] + k * 0.033, z + lift], [0.018, 0.035, 0.029], 8);
  }
  if (!q.lite) strap.geometry(new THREE.TorusGeometry(1, 0.08, 5, 20).scale(0.105, 0.09, 0.1).translate(head[0], head[1], z + lift));
  headOn.solid('steel', lens).solid('black', strap);
  on.solid('yellow', new Mesh().geometry(new THREE.TorusGeometry(0.066, 0.03, 6, q.lite ? 8 : 16).translate(eye[0] - 0.09 * f, eye[1], z - 0.128)));
  if (q.lite) return;
  const harness = new Mesh();
  for (const k of [1, -1]) harness.tube([at(-0.2, k * 0.09, down(0.23)), at(-0.1, k * 0.092, down(0.2)), at(-0.018, k * 0.085, down(0.32)), at(0.005, k * 0.06, down(0.5)), at(-0.01, k * 0.03, down(0.68))], 0.013, 4);
  on.solid('strap', harness);
}
