// Propellers, radial engines and jets of the measured aircraft (detailed.ts).
import * as THREE from 'three';
import type { Cowling, P2, P3, Propeller } from './details/format';
import { add, Mesh, unit, type HullShape, type PN, type Quality } from './detailed-geometry';
import type { Colour, Piece } from './detailed-parts';
import type { EngineShape } from './shapes';

const lerp = THREE.MathUtils.lerp, RAD = Math.PI / 180;
const colour = (c: string | undefined, usual: Colour): Colour => (c && /^#[0-9a-f]{6}$/i.test(c) ? (c as Colour) : usual);

export function propeller(on: Piece, p: Propeller, en: EngineShape, q: Quality): void {
  const [x, y, z] = en.at;
  // From the rear to the front, so that the outside is outside.
  const cone = [...p.spinner].sort((a, b) => a[0] - b[0]).map(([dx, r]): P2 => [dx, Math.max(0.0005, r)]);
  if (cone.length > 1) {
    if (cone[0][1] > 0.01) cone.unshift([cone[0][0], 0.0005]);
    if (cone[cone.length - 1][1] > 0.01) cone.push([cone[cone.length - 1][0], 0.0005]);
    on.solid(en.radius ? 'steel' : 'yellow', new Mesh().lathe(cone, en.at, q.lite ? 16 : 36));
  }
  const st = [...p.blade].sort((a, b) => a[0] - b[0]), biggest = Math.max(...st.map((s) => s[1])), hub = Math.max(0.05, Math.min(0.2, (cone.length ? Math.max(...cone.map((c) => c[1])) : 0.12) * 0.7));
  const at = (r: number): P2 => {
    let i = 1;
    while (i < st.length - 1 && st[i][0] < r) i++;
    const [a, b] = [st[i - 1], st[i]], t = THREE.MathUtils.clamp((r - a[0]) / Math.max(1e-4, b[0] - a[0]), 0, 1);
    return [lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
  };
  const N = q.lite ? 9 : 18, half = q.lite ? 4 : 7, start = Math.min(0.9, hub / en.prop);
  const radii = Array.from({ length: N }, (_, i) => lerp(start, 1, 1 - (1 - i / (N - 1)) ** 1.35)), painted = 0.9;
  radii.splice(radii.findIndex((r) => r > painted), 0, painted, painted);
  const cut = radii.lastIndexOf(painted);
  for (let b = 0; b < en.blades; b++) {
    const angle = (b / en.blades) * Math.PI * 2, ca = Math.cos(angle), sa = Math.sin(angle);
    const rows = radii.map((r) => {
      const [c, pitch] = at(r), end = Math.min(1, (1 - r) / 0.05), chord = Math.max(0.012, c * (0.25 + 0.75 * Math.sqrt(end)));
      // Round at the hub, a thin blade further out.
      const round = Math.max(0, 1 - (r - start) / 0.16) ** 1.5, thick = lerp(chord * lerp(0.2, 0.075, r), Math.min(chord, biggest * 0.4), round), tw = pitch * RAD;
      return Array.from({ length: half * 2 }, (_, j): P3 => {
        const f = (j / (half * 2)) * Math.PI * 2, cx = Math.cos(f) * chord * 0.5 + chord * 0.06 * (1 - round), cz = Math.sin(f) * thick * 0.5 * lerp(1 + 0.35 * Math.cos(f), 1, round);
        const across = cx * Math.cos(tw) - cz * Math.sin(tw), along = cx * Math.sin(tw) + cz * Math.cos(tw), rad = r * en.prop;
        return [x + along, y + rad * ca - across * sa, z + rad * sa + across * ca];
      });
    });
    const centre = (p2: P3): P3 => {
      const rad = (p2[1] - y) * ca + (p2[2] - z) * sa;
      return [p2[0] - x, p2[1] - y - rad * ca, p2[2] - z - rad * sa];
    };
    const blade = new Mesh(), tip = new Mesh();
    blade.skin(rows.slice(0, cut), centre, true);
    tip.skin(rows.slice(cut), centre, true);
    tip.cap(rows[rows.length - 1], [0, ca, sa]);
    on.solid(colour(p.colour, 'black'), blade).solid(colour(p.tips, 'yellow'), tip);
  }
}

/** A radial engine behind the opening of its cowling, or in the open: front at `x`, cylinders out to `r`. */
export function radial(on: Piece, at: P3, r: number, c: Cowling, q: Quality): void {
  const { several } = q;
  const n = c.cylinders ?? 9, rows = c.rows ?? 1, [x0, y, z] = at, seg = q.lite || (several && rows > 1) ? 5 : several ? 6 : rows > 1 || n > 9 ? 7 : 8;
  const metal = new Mesh(), heads = new Mesh(), rods = new Mesh();
  for (let row = 0; row < rows; row++) {
    const x = x0 - Math.max(0.12, r * 0.14) - row * Math.min(0.28, r * 0.42), bore = Math.min(r * 0.17, (Math.PI * r * 0.62 * 0.8) / n), fins = q.lite || row ? 0 : several ? 3 : n > 9 ? 4 : 5;
    for (let k = 0; k < n; k++) {
      const a = ((k + row * 0.5) / n) * Math.PI * 2 + Math.PI / 2, d: P3 = [0, Math.cos(a), Math.sin(a)], p = (k2: number, dx = 0): P3 => add([x + dx, y, z], d, r * k2);
      const points: P3[] = [p(0.3)], radii = [bore * 0.8];
      // Cooling fins: a ring, a groove.
      for (let i = 0; i < fins; i++) {
        const u = lerp(0.42, 0.88, i / fins), w = 0.46 / fins;
        points.push(p(u), p(u + w * 0.12), p(u + w * 0.5), p(u + w * 0.62));
        radii.push(bore * 0.86, bore * 1.12, bore * 1.12, bore * 0.86);
      }
      points.push(p(0.9), p(0.98));
      radii.push(bore * 0.95, bore * 0.7);
      metal.tube(points, radii, seg);
      if (row) continue;
      heads.ball(p(0.94, bore * 0.6), [bore * 0.55, bore * 0.4, bore * 0.4], q.lite || several ? 4 : 6);
      if (q.lite) continue;
      const e: P3 = [0, -d[2], d[1]];
      for (const s of [1, -1]) rods.tube([add(p(0.34, bore * 1.15), e, s * bore * 0.22), add(p(0.92, bore * 1.1), e, s * bore * 0.42)], 0.008, 4, false);
    }
  }
  on.solid('engine', metal).solid('black', heads).solid('steel', rods);
  const S = q.lite ? 14 : 28;
  on.solid('frame', new Mesh().lathe([[x0 - 0.3, r * 0.42], [x0 - 0.1, r * 0.42], [x0 - 0.02, r * 0.33], [x0 + 0.04, r * 0.2], [x0 + 0.1, r * 0.15], [x0 + 0.1, 0.001]], [0, y, z], S));
}

/** Flaps that let the cooling air out behind a cowling: its rear edge is at `x`. */
export function coolingFlaps(on: Piece, h: HullShape, x: number, c: NonNullable<Cowling['flaps']>, side: number, q: Quality): void {
  const plates = new Mesh(), dark = new Mesh(), n = Math.max(3, Math.round(c.count)), steps = q.lite ? 1 : 3, x1 = Math.min(h.x1, x + c.length);
  const on2 = (px: number, a: number): PN => {
    const up = a <= 90 ? a : 180 - a, s = a <= 90 ? 1 : -1, [p, m] = h.point(px, up * RAD, s, 1);
    return [[p[0], p[1] * side, p[2]], [m[0], m[1] * side, m[2]]];
  };
  for (let k = 0; k < n; k++) {
    const from = -90 + ((k + 0.04) * 360) / n, to = -90 + ((k + 0.96) * 360) / n;
    const hinge = Array.from({ length: steps + 1 }, (_, i) => on2(x1, lerp(from, to, i / steps)));
    const rear = Array.from({ length: steps + 1 }, (_, i) => on2(x, lerp(from, to, i / steps)));
    const edge = rear.map(([p, m]): PN => [add(p, unit([0, m[1], m[2]]), c.gap + 0.004), m]);
    plates.grid([hinge.map(([p, m]): PN => [add(p, m, 0.004), m]), edge]);
    dark.grid([hinge.map(([p, m]): PN => [p, [-m[0], -m[1], -m[2]]]), edge.map(([p, m]): PN => [add(p, m, -0.004), [-m[0], -m[1], -m[2]]])]);
    dark.grid([hinge.map(([p, m]): PN => [add(p, m, 0.002), m]), rear.map(([p, m]): PN => [add(p, m, 0.002), m])]);
  }
  on.paint(plates).solid('dark', dark);
}

/** What is seen of a jet engine from the front and from behind. Each end: x, radius and how deep the inside is; y and z of its middle. */
export function jet(on: Piece, front: { x: number; r: number; y: number; z: number; deep: number } | null, rear: typeof front, q: Quality): void {
  const S = q.lite ? 14 : 32;
  if (front) {
    const { r, y, z, deep } = front, x = front.x - Math.min(0.12, deep * 0.2), back = Math.min(0.42, Math.max(0.03, deep - 0.14)), disc = new Mesh();
    on.solid('steel', new Mesh().lathe([[x - 0.55, r * 0.42], [x - 0.3, r * 0.4], [x - 0.12, r * 0.28], [x - 0.02, r * 0.1], [x, 0.001]], [0, y, z], S));
    // The first stage of the compressor.
    const n = q.lite ? 12 : 26;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2, d: P3 = [0, Math.cos(a), Math.sin(a)], e: P3 = [0, -d[2], d[1]], c: P3 = [x - back, y, z], w = r * 0.09;
      disc.facet([add(add(c, d, r * 0.4), e, -w), add(add(c, d, r * 0.4), e, w), add(add(add(c, d, r * 0.94), e, w * 1.3), [1, 0, 0], 0.02), add(add(c, d, r * 0.94), e, -w * 1.3)], [1, 0, 0]);
    }
    on.solid('alloy', disc);
  }
  if (rear) {
    const { x, r, y, z, deep } = rear, back = Math.min(0.42, deep - 0.01);
    on.solid('burnt', new Mesh().lathe([[x - 0.16, 0.001], [x - 0.1, r * 0.12], [x + 0.2, r * 0.42], [x + 0.5, r * 0.45]], [0, y, z], S));
    on.glow(new Mesh().lathe([[x + back, r * 0.93], [x + back, r * 0.4]], [0, y, z], S));
  }
}
