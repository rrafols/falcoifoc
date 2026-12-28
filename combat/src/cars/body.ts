// The parts that every car has: cabin with openings, bonnet, radiator, mudguards, lamps, seats, dashboard, chassis.
import * as THREE from 'three';
import { ball, bent, box, curve, cut, guard, hood, lathe, mirrored, Outline, Parts, picture, plate, puffed, ribAt, ribLine, rolls, Shell, tube, turned, type Guard, type Opening, type P2, type P3, type Rib, type Stuff } from './kit';
import { wheel, type WheelSpec } from './wheels';

export interface Axle {
  x: number;
  /** Half the distance between the wheels. */
  y: number;
  spec: WheelSpec;
  steers?: boolean;
  /** Only on one side. */
  only?: 1 | -1;
}
export const rect = (x0: number, x1: number, z0: number, z1: number, lean0 = 0, lean1 = 0): P2[] => [[x0, z0], [x1, z0], [x1 + lean1, z1], [x0 + lean0, z1]];
export const across = (w0: number, w1: number, z0: number, z1: number): P2[] => [[-w0, z0], [w0, z0], [w1, z1], [-w1, z1]];

export interface Panel {
  points: P2[];
  r?: number;
  stuff: Stuff;
}
/** The metal of a cabin, its windows, what lines it inside, and panels of another colour. */
export function cabin(p: Parts, shell: Shell, openings: Opening[], o: { split?: [number, Stuff]; panels?: Panel[]; paint?: Stuff; roof?: { x0: number; x1: number; w: number }; step?: number } = {}): void {
  const mid = (shell.spec.slices[0].f + shell.spec.slices[0].r) / 2;
  let metal = shell.build(o.step ?? 0.026);
  const facing = (on: Opening['on'], q: P3, n: P3) => (on === 'side' ? n[1] > 0.45 : on === 'front' ? n[0] > 0.3 && q[0] > mid : n[0] < -0.3 && q[0] < mid);
  for (const w of openings) {
    const line = new Outline(w.points, w.r ?? 0.05);
    const [hole, rest] = cut(metal, (q, n) => (facing(w.on, q, n) ? -line.far(w.on === 'side' ? q[0] : q[1], q[2]) : -1));
    metal = rest;
    if (!w.open) p.add('glass', puffed(hole, -0.012), true);
    if (w.trim !== null) {
      const ring = line.line(6, 0.06), wide = w.wide ?? 0.007;
      for (const s of w.on === 'side' ? [1, -1] : [1]) {
        p.add(w.trim ?? 'chrome', tube(ring.map((a) => shell.on(w.on, a, 0.001, s)), wide, 6, true));
        // The rubber that holds the glass, and how deep the pillar is.
        p.add('dark', tube(ring.map((a) => shell.on(w.on, a, -0.014, s)), 0.009, 5, true));
      }
    }
  }
  p.add('lining', puffed(metal, -0.028), true);
  if (o.roof) {
    // A roof of cloth over slats, as they were until pressed roofs came.
    const { x0, x1, w } = o.roof, line = new Outline(rect(x0, x1, -w, w), 0.1), [soft, rest] = cut(metal, (q, n) => (n[2] > 0.5 && q[2] > shell.high ? -line.far(q[0], q[1]) : -1));
    metal = rest;
    p.add('canvas', puffed(soft, 0.004), true);
  }
  for (const { points, r, stuff } of o.panels ?? []) {
    const line = new Outline(points, r ?? 0.04), [panel, rest] = cut(metal, (q, n) => (n[1] > 0.45 ? -line.far(q[0], q[2]) : -1));
    metal = rest;
    p.add(stuff, panel, true);
  }
  if (o.split) {
    const [high, low] = cut(metal, (q) => q[2] - o.split![0]);
    p.add(o.split[1], high, true);
    metal = low;
  }
  p.add(o.paint ?? 'paint', metal, true);
}
/** The gap round a door, its handle and its hinges. */
export function door(p: Parts, shell: Shell, points: P2[], o: { r?: number; handle?: P2; hinge?: number; hinges?: number[] } = {}): void {
  const ring = new Outline(points, o.r ?? 0.04).line(5, 0.05);
  for (const s of [1, -1]) {
    p.add('dark', tube(ring.map((a) => shell.on('side', a, 0.0008, s)), 0.0046, 5, true));
    if (o.handle) handle(p, shell.on('side', o.handle, 0, s), s);
    for (const z of o.hinges ?? []) { const [x, y] = shell.on('side', [o.hinge!, z], 0.004, s); p.add('paint', lathe([[-0.035, 0.001], [-0.034, 0.011], [0.034, 0.011], [0.035, 0.001]], [x, y, z], 'z', 10)).add('paint', box([x, y - s * 0.004, z], [0.07, 0.01, 0.036], 0.003)); }
  }
}
export function handle(p: Parts, [x, y, z]: P3, s: number): void {
  p.add('chrome', lathe([[0, 0.018], [s * 0.006, 0.018], [s * 0.012, 0.01], [s * 0.034, 0.009]], [x, y, z], 'y', 14)).add('chrome', tube(bent([[x + 0.012, y + s * 0.036, z], [x - 0.04, y + s * 0.04, z], [x - 0.095, y + s * 0.034, z - 0.004]], 8), [0.011, 0.01, 0.009, 0.008, 0.008, 0.008, 0.007, 0.006, 0.004], 8));
}

/** Leans the front of something back: all of it at x1, nothing at x0. */
export function leaned(g: THREE.BufferGeometry, x0: number, x1: number, lean: number, low: number): THREE.BufferGeometry {
  if (!lean) return g;
  const a = g.getAttribute('position');
  for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) - Math.max(0, a.getZ(i) - low) * lean * THREE.MathUtils.clamp((a.getX(i) - x0) / (x1 - x0), 0, 1));
  g.computeVertexNormals();
  return g;
}
export interface Bonnet {
  ribs: Rib[];
  /** How far the front leans back, and from where on. */
  lean?: number;
  /** Slits on its sides: from x, to x, from z, to z, how many. */
  slits?: [number, number, number, number, number];
  /** Slits lying down instead. */
  flat?: boolean;
  /** Where the part that opens ends. */
  back?: number;
  stuff?: Stuff;
  strip?: Stuff | null;
}
export function bonnet(p: Parts, o: Bonnet): void {
  const ribs = [...o.ribs].sort((a, b) => a.x - b.x), x0 = ribs[0].x, x1 = ribs[ribs.length - 1].x, low = ribs[ribs.length - 1].low, stuff = o.stuff ?? 'paint', L = (g: THREE.BufferGeometry) => leaned(g, x0, x1, o.lean ?? 0, low);
  p.add(stuff, L(hood(ribs, 0.03)), true);
  const along = (f: (r: Rib) => [number, number], a: number, b: number, n = 24): P3[] => Array.from({ length: n + 1 }, (_, i): P3 => { const x = a + ((b - a) * i) / n, [y, z] = f(ribAt(ribs, x)); return [x, y, z]; });
  const back = o.back ?? x0 + 0.02;
  // Hinge down the middle, the gap along the sides, and the ones across.
  if (o.strip !== null) p.add(o.strip ?? 'chrome', L(tube(along((r) => [0, r.top + 0.001], back, x1 - 0.004), 0.0065, 7)));
  p.add('dark', L(tube(along((r) => { const l = ribLine(r); return [l[13][0], l[13][1]]; }, back, x1 - 0.01), 0.0035, 5)), true);
  p.add('dark', L(tube(ribLine(ribAt(ribs, back)).map(([y, z]): P3 => [back, y, z]), 0.0045, 5)), true);
  if (o.slits) {
    const [a, b, z0, z1, n] = o.slits;
    for (let i = 0; i < n; i++) {
      const k = n > 1 ? i / (n - 1) : 0.5, x = o.flat ? (a + b) / 2 : a + (b - a) * k, z = o.flat ? z0 + (z1 - z0) * k : (z0 + z1) / 2, y = ribAt(ribs, x).w, size: P3 = o.flat ? [b - a, 0.016, 0.02] : [0.02, 0.016, z1 - z0];
      // Follows the side of the bonnet, which narrows to the front.
      const turn = Math.atan2(ribAt(ribs, x + 0.05).w - ribAt(ribs, x - 0.05).w, 0.1);
      p.add(stuff, L(turned(box([x, y + 0.002, z], size, 0.0075), 'z', turn, [x, y, z])), true);
      p.add('dark', L(turned(box(o.flat ? [x, y + 0.004, z - 0.012] : [x - 0.013, y + 0.002, z], o.flat ? [b - a - 0.02, 0.008, 0.007] : [0.008, 0.007, z1 - z0 - 0.02], 0), 'z', turn, [x, y, z])), true);
    }
  }
  // Catches.
  for (const k of [0.25, 0.75]) { const x = back + (x1 - back) * k, r = ribAt(ribs, x); p.add('chrome', L(box([x, r.w + 0.012, r.low + 0.05], [0.022, 0.02, 0.07], 0.007)), true); }
}
/** The radiator with its frame, honeycomb and bars. */
export function radiator(p: Parts, rib: Rib, o: { frame?: number; stuff?: Stuff; bars?: number; lean?: number; cap?: 'plain' | 'wing' | null; thick?: number; bar?: Stuff; across?: number; peak?: number } = {}): void {
  const { x } = rib, frame = o.frame ?? 0.045, thick = o.thick ?? 0.06, lean = (g: THREE.BufferGeometry) => { if (!o.lean) return g; const a = g.getAttribute('position'); for (let i = 0; i < a.count; i++) a.setX(i, a.getX(i) - Math.max(0, a.getZ(i) - rib.low) * o.lean!); g.computeVertexNormals(); return g; };
  const ring = (inset: number): P2[] => { const half = ribLine({ ...rib, w: rib.w - inset, low: rib.low + inset, top: rib.top - inset * 1.35 }).map(([y, z]): P2 => [y, z + (o.peak ?? 0) * Math.max(0, 1 - y / (rib.w * 0.6)) ** 2]); return [...half, ...half.slice(0, -1).reverse().map(([y, z]): P2 => [-y, z])]; };
  const inside = ring(frame), top = (y: number) => { let z = rib.low; for (let i = 1; i < inside.length; i++) { const [a, b] = [inside[i - 1], inside[i]]; if ((a[0] - y) * (b[0] - y) <= 0 && a[0] !== b[0]) z = Math.max(z, a[1] + ((b[1] - a[1]) * (y - a[0])) / (b[0] - a[0])); } return z; };
  p.add(o.stuff ?? 'chrome', lean(plate(ring(frame * 0.28), [ring(frame * 0.86)], thick, frame * 0.3).translate(x, 0, 0)));
  p.add('grille', lean(plate(ring(frame * 0.7), [], 0.004, 0).translate(x + thick * 0.25, 0, 0)));
  const w = rib.w - frame;
  for (let i = 1; i <= (o.bars ?? 0); i++) { const y = -w + (2 * w * i) / (o.bars! + 1); p.add(o.bar ?? 'chrome', lean(tube([[x + thick * 0.72, y, rib.low + frame], [x + thick * 0.72, y, top(y) + 0.004]], 0.0042, 6))); }
  for (let i = 1; i <= (o.across ?? 0); i++) { const z = rib.low + frame + ((rib.top - rib.low - 2 * frame) * i) / (o.across! + 1); let half = 0; for (let y = 0; y < w; y += 0.01) if (top(y) > z) half = y; p.add(o.bar ?? 'chrome', lean(tube([[x + thick * 0.72, -half, z], [x + thick * 0.72, half, z]], 0.0045, 6))); }
  if (o.cap) {
    const at: P3 = [x + thick * 0.45 - (rib.top - rib.low) * (o.lean ?? 0), 0, rib.top + (o.peak ?? 0)];
    p.add('chrome', lathe([[0, 0.03], [0.012, 0.03], [0.018, 0.022], [0.03, 0.022], [0.034, 0.033], [0.05, 0.031], [0.058, 0.012], [0.06, 0.001]], at, 'z', 24));
    if (o.cap === 'wing') {
      // Two swept wings, of nobody in particular.
      p.add('chrome', tube(bent([[at[0] + 0.05, 0, at[2] + 0.1], [at[0], 0, at[2] + 0.085], [at[0] - 0.1, 0, at[2] + 0.1]], 10), [0.004, 0.009, 0.013, 0.015, 0.015, 0.014, 0.012, 0.01, 0.007, 0.005, 0.002], 10));
      for (const s of [1, -1]) for (let i = 0; i < 4; i++) p.add('chrome', turned(box([at[0] - 0.05 - i * 0.012, s * (0.028 + i * 0.006), at[2] + 0.11 + i * 0.011], [0.1 - i * 0.012, 0.03, 0.005], 0.002), 'x', s * 0.6, [at[0], s * 0.02, at[2] + 0.1]));
    }
  }
}

export function fender(p: Parts, g: Guard, stuff: Stuff = 'guard'): void {
  const { top, edge } = guard(g);
  p.add(stuff, top, true);
  for (const s of [1, -1]) p.add(stuff, tube(edge.filter((_, i) => i % 2 === 0).map(([x, y, z]): P3 => [x, s * y, z]), 0.007, 6));
}
export function board(p: Parts, x0: number, x1: number, y0: number, y1: number, z: number, stuff: Stuff = 'guard'): void {
  p.add(stuff, box([(x0 + x1) / 2, (y0 + y1) / 2, z - 0.014], [x0 - x1, y1 - y0, 0.028], 0.009), true);
  const n = Math.floor((y1 - y0 - 0.05) / 0.022);
  for (let i = 0; i < n; i++) p.add('rubber', box([(x0 + x1) / 2, y0 + 0.035 + i * 0.022, z + 0.002], [x0 - x1 - 0.06, 0.012, 0.007], 0.003), true);
  p.add('chrome', box([(x0 + x1) / 2, y1 + 0.002, z - 0.012], [x0 - x1 - 0.02, 0.008, 0.018], 0.003), true);
}
/** A lamp looking forward. */
export function lamp(p: Parts, at: P3, r: number, o: { deep?: number; stuff?: Stuff; bars?: boolean } = {}): void {
  const d = o.deep ?? r * 1.25;
  if (r > 0.08) p.ahead.push(at);
  p.add(o.stuff ?? 'chrome', lathe([[-d, 0.001], [-d * 0.97, r * 0.2], [-d * 0.82, r * 0.5], [-d * 0.55, r * 0.8], [-d * 0.25, r * 0.95], [0, r]], at, 'x', 36, false));
  p.add('chrome', lathe([[-0.012, r], [-0.01, r * 1.05], [0.01, r * 1.05], [0.018, r], [0.012, r * 0.93]], at, 'x', 36));
  p.add('reflector', lathe([[-d * 0.6, 0.012], [-d * 0.45, r * 0.45], [-d * 0.2, r * 0.76], [0, r * 0.93]], at, 'x', 28, false)).add('reflector', ball([at[0] - d * 0.35, at[1], at[2]], [0.016, 0.016, 0.016], 8));
  p.add('lens', lathe([[0.004, r * 0.95], [0.02, r * 0.78], [0.032, r * 0.42], [0.036, 0.001]], at, 'x', 28, false));
  for (let i = -3; i <= 3; i++) { const y = (i / 4) * r * 0.9, h = Math.sqrt(Math.max(0, (r * 0.9) ** 2 - y * y)); p.add('lens', tube([[at[0] + 0.02, at[1] + y, at[2] - h], [at[0] + 0.034 - (y / r) ** 2 * 0.018, at[1] + y, at[2]], [at[0] + 0.02, at[1] + y, at[2] + h]], 0.0025, 4)); }
}
export function tail(p: Parts, at: P3, r = 0.036, arm?: P3): void {
  p.behind.push(at);
  p.add('chrome', lathe([[0.05, 0.001], [0.045, r * 0.6], [0.01, r], [-0.006, r * 1.06], [-0.012, r * 0.92]], at, 'x', 20)).add('red', lathe([[-0.006, r * 0.93], [-0.016, r * 0.7], [-0.022, 0.001]], at, 'x', 20, false));
  if (arm) p.add('black', tube([at, arm], 0.009, 6));
}
/** One or two blades of sprung steel, on two irons. */
export function bumper(p: Parts, x: number, half: number, zs: number[], irons: number, back: number, stuff: Stuff = 'chrome'): void {
  const dir = Math.sign(x - back);
  for (const z of zs) {
    const line = bent([[x - dir * 0.13, -half, z], [x - dir * 0.03, -half * 0.75, z], [x, -half * 0.3, z], [x, half * 0.3, z], [x - dir * 0.03, half * 0.75, z], [x - dir * 0.13, half, z]], 36);
    p.add(stuff, tube(line, 0.013, 10).translate(0, 0, -z).scale(1, 1, zs.length > 1 ? 1.9 : 3.1).translate(0, 0, z));
  }
  const z = zs.reduce((a, b) => a + b) / zs.length, tall = Math.max(...zs) - Math.min(...zs) + 0.05;
  p.add('black', tube(bent([[back, irons * 0.92, z], [(x + back) / 2, irons, z - 0.01], [x - dir * 0.012, irons, z]], 8), 0.016, 8), true).add(stuff, box([x + dir * 0.012, irons, z], [0.018, 0.045, tall], 0.006), true);
}

export function seat(p: Parts, x: number, y: number, z: number, wide: number, o: { back?: number; deep?: number; stuff?: Stuff; n?: number; lean?: number } = {}): void {
  const deep = o.deep ?? 0.5, back = o.back ?? 0.56, n = o.n ?? Math.max(3, Math.round(wide / 0.115)), stuff = o.stuff ?? 'leather', lean = o.lean ?? -0.2;
  p.add('dark', box([x, y, z - 0.15], [deep * 0.86, wide * 0.9, 0.16], 0.01));
  rolls(p, [x, y, z], [deep, wide, 0.17], n, -0.06, stuff);
  rolls(p, [x - deep * 0.52, y, z + back * 0.48], [0.13, wide, back], n, lean, stuff);
  p.add(stuff, turned(box([x - deep * 0.6 - 0.02, y, z + back * 0.46], [0.06, wide + 0.02, back + 0.02], 0.028), 'y', lean, [x - deep * 0.52, y, z + back * 0.48]));
}
export function steering(p: Parts, [x, y, z]: P3, r: number, lean: number, foot: P3): void {
  // The wheel stands square to its column.
  const m = new THREE.Matrix4().makeRotationY(-lean).setPosition(x, y, z), put = (stuff: Stuff, g: THREE.BufferGeometry) => p.add(stuff, g.applyMatrix4(m));
  put('black', tube(Array.from({ length: 40 }, (_, i): P3 => { const a = (i / 40) * Math.PI * 2; return [0, Math.cos(a) * r, Math.sin(a) * r]; }), 0.0125, 9, true));
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; put('steel', tube([[0.02, 0, 0], [0, Math.cos(a) * r, Math.sin(a) * r]], 0.0062, 6)); }
  put('black', lathe([[-0.016, 0.001], [-0.012, 0.03], [0.03, 0.034], [0.05, 0.02]], [0, 0, 0], 'x', 18));
  p.add('black', tube([[x, y, z], foot], 0.017, 9));
  // Gear lever, hand brake and pedals.
  p.add('steel', tube(bent([[x + 0.05, 0, foot[2]], [x - 0.02, 0, foot[2] + 0.25], [x - 0.1, 0.01, foot[2] + 0.46]], 8), 0.007, 7)).add('black', ball([x - 0.1, 0.01, foot[2] + 0.47], [0.022, 0.022, 0.026], 12));
  p.add('steel', tube([[x + 0.03, y * 0.3, foot[2]], [x - 0.06, y * 0.3, foot[2] + 0.36]], 0.008, 6));
  for (const [i, dy] of [-0.09, 0.02, 0.11].entries()) p.add('steel', tube([[foot[0], y + dy, foot[2] - 0.05], [foot[0] - 0.05, y + dy, foot[2] + 0.07]], 0.006, 5)).add('rubber', turned(box([foot[0] - 0.055, y + dy, foot[2] + 0.08], [0.014, i ? 0.05 : 0.036, 0.07], 0.005), 'y', -0.5, [foot[0] - 0.055, y + dy, foot[2] + 0.08]));
}
export function dashboard(p: Parts, x: number, half: number, z: number, stuff: Stuff, y = 0): void {
  p.add(stuff, box([x, 0, z], [0.03, half * 2, 0.17], 0.012));
  for (const [i, dy] of [-0.15, 0, 0.13].entries()) {
    const r = i === 1 ? 0.052 : 0.038, at: P3 = [x - 0.016, y + dy, z];
    p.add('dial', lathe([[0, r], [-0.003, 0.001]], at, 'x', 24)).add('chrome', lathe([[0.002, r * 1.12], [-0.008, r * 1.12], [-0.011, r * 1.02], [-0.004, r * 0.98]], at, 'x', 28));
    // Figures round it and a needle.
    for (let k = 0; k < 9; k++) { const a = (k / 8) * 4.4 - 0.65; p.add('lining', turned(box([at[0] - 0.0045, at[1], at[2] + r * 0.78], [0.001, 0.0035, r * 0.2], 0), 'x', a, at)); }
    p.add('red', turned(box([at[0] - 0.006, at[1], at[2] + r * 0.32], [0.0012, 0.003, r * 0.64], 0), 'x', 0.8 + i, at));
  }
  for (const dy of [-0.32, -0.27, 0.28]) p.add('chrome', lathe([[0, 0.006], [-0.018, 0.006], [-0.02, 0.013], [-0.03, 0.011], [-0.032, 0.001]], [x - 0.012, y + dy, z - 0.02], 'x', 12));
}
/** Frame, axles, springs, engine sump, shaft, exhaust and tank: what is seen from below and between the wheels. */
export function chassis(p: Parts, o: { front: number; rear: number; x0: number; x1: number; y: number; z: number; track: number; hub: number; pipe?: number; tank?: P3; beam?: number }): void {
  const { front, rear, x0, x1, y, z, track, hub } = o, h = o.beam ?? 0.1;
  p.add('black', tube(bent([[x0, y * 0.8, z], [(x0 + front) / 2, y * 0.86, z], [0, y, z - 0.02], [rear + 0.5, y, z - 0.01], [rear, y, z + 0.1], [(x1 + rear) / 2, y, z + 0.06], [x1, y, z]], 30), 0.02, 4).translate(0, 0, -z).scale(1, 1.2, h / 0.04).translate(0, -y * 0.2, z), true);
  for (const x of [x0 - 0.05, front - 0.5, 0, rear + 0.5, x1 + 0.06]) p.add('black', box([x, 0, z], [0.05, y * 1.9, h * 0.7], 0.006));
  // Beam at the front, casing with the differential at the rear.
  p.add('black', tube(bent([[front, -track, hub], [front, -track * 0.72, hub - 0.05], [front, 0, hub - 0.06], [front, track * 0.72, hub - 0.05], [front, track, hub]], 16), 0.026, 8));
  p.add('dark', tube([[rear, -track, hub], [rear, -0.14, hub], [rear, 0.14, hub], [rear, track, hub]], [0.03, 0.048, 0.048, 0.03], 12)).add('dark', ball([rear, 0, hub], [0.15, 0.13, 0.14], 16)).add('steel', tube([[rear + 0.1, 0, hub], [front - 0.75, 0, z]], 0.028, 10));
  for (const x of [front, rear]) for (let i = 0; i < 5; i++) { const l = 0.46 - i * 0.075, zz = hub + 0.045 + i * 0.011; p.add('dark', tube(bent([[x - l, y, zz + 0.1 * (l / 0.46) ** 2], [x, y, zz - 0.01], [x + l, y, zz + 0.1 * (l / 0.46) ** 2]], 10), 0.006, 4).translate(0, -y, 0).scale(1, 4, 1).translate(0, y, 0), true); }
  p.add('steel', tube([[front - 0.16, -track * 0.9, hub + 0.02], [front - 0.16, track * 0.9, hub + 0.02]], 0.011, 6));
  p.add('dark', box([front - 0.5, 0, z - 0.02], [0.62, 0.3, 0.24], 0.05)).add('dark', box([front - 0.95, 0, z + 0.02], [0.3, 0.22, 0.2], 0.05));
  const q = -(o.pipe ?? 0.24);
  p.add('steel', tube(bent([[front - 0.5, q * 0.8, z + 0.04], [front - 0.9, q, z - 0.08], [rear + 0.9, q, z - 0.09], [rear + 0.35, q, z - 0.04], [rear, q, z + 0.1], [x1, q, z - 0.05], [x1 - 0.12, q, z - 0.06]], 40), 0.019, 9)).add('dark', lathe([[-0.3, 0.02], [-0.28, 0.06], [0.28, 0.06], [0.3, 0.02]], [(front + rear) / 2 - 0.2, q, z - 0.085], 'x', 18));
  if (o.tank) p.add('black', box([(rear + x1) / 2 - 0.02, 0, z + 0.03], o.tank, 0.05));
}
/** Arms that lie on the windscreen. */
export function wipers(p: Parts, shell: Shell, list: { y: number; z: number; to: P2 }[]): void {
  for (const { y, z, to } of list) {
    const a = shell.on('front', [y, z], 0.02), b = shell.on('front', to, 0.018), at = (k: number, dz: number): P3 => shell.on('front', [to[0] + (y - to[0]) * k + dz * 0.35, to[1] + (z - to[1]) * k], 0.007);
    p.add('chrome', tube([a, b], 0.0038, 5)).add('chrome', lathe([[-0.02, 0.012], [0.006, 0.012], [0.01, 0.001]], a, 'x', 10)).add('rubber', tube([at(-0.42, 0), at(0, 0), at(0.45, 0)], 0.0042, 5));
  }
}
export function mirror(p: Parts, at: P3, foot: P3, r = 0.055): void {
  p.add('chrome', tube(bent([foot, [(foot[0] + at[0]) / 2 + 0.03, (foot[1] + at[1]) / 2, (foot[2] + at[2]) / 2 + 0.03], at], 8), 0.0055, 6)).add('chrome', lathe([[0.02, 0.001], [0.016, r * 0.7], [0, r], [-0.008, r], [-0.006, r * 0.94]], at, 'x', 24)).add('chrome', lathe([[-0.005, r * 0.94], [-0.0055, 0.001]], at, 'x', 24));
}
/** A wheel on the car: the spare one, looking along `dir`. */
export function spare(p: Parts, spec: WheelSpec, at: P3, dir: P3): void {
  const y = new THREE.Vector3(...dir).normalize(), z = new THREE.Vector3(0, 0, 1).addScaledVector(y, -y.z).normalize(), x = y.clone().cross(z);
  p.join(wheel(spec), new THREE.Matrix4().makeBasis(x, y, z).setPosition(...at));
}
export function plates(p: Parts, front: P3, rear: P3, wide = 0.42): void {
  for (const [at, s] of [[front, 1], [rear, -1]] as const) p.add('black', box(at, [0.008, wide + 0.02, 0.125], 0.003)).add('sign:number', picture([at[0] + s * 0.0055, at[1], at[2]], wide, 0.11, [s, 0, 0]));
}
export { ball, bent, box, curve, cut, hood, lathe, mirrored, picture, plate, puffed, rolls, tube, turned };
