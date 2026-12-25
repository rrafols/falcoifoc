// Where everything is on the sheets of an aircraft: seen from above, below and the side, and the parts without
// markings (tailplane, lower wings) in the corners behind the wings, which nothing else uses.
import type { PlaneShape } from './shapes';
import { SPECS } from './specs';

export type View = 'top' | 'bottom' | 'side' | 'plainTop' | 'plainBottom';
export type P2 = [number, number];

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

/** Size of the colour and relief sheets; the surface has half of it each way. */
export const W = 3072, H = 3200;
const PLAN_H = 2400; // from above | from below, then the side view under them
/** Which view a point of the sheet belongs to, for whoever joins vertices (far.ts). */
export const viewAt = (u: number, v: number): number => (v > PLAN_H / H ? 2 : u > 0.5 ? 1 : 0);

/** A rectangle of the sheet, and the metres of the aircraft shown in it. Its first coordinate is always x. */
export class Zone {
  constructor(
    readonly box: [x: number, y: number, w: number, h: number],
    private x0: number,
    x1: number,
    private y0: number,
    y1: number,
    /** Behind this x there are fewer texels per metre. */
    readonly knot = -Infinity,
    /** Behind the knot, only this far from the centre line belongs to the view. */
    private free = Infinity,
  ) {
    const rear = Math.max(0, knot - x0), front = x1 - Math.max(x0, knot);
    this.kFront = box[2] / (front + REAR * rear);
    this.kRear = this.kFront * REAR;
    this.ky = box[3] / (y1 - y0);
    this.kink = box[0] + rear * this.kRear;
  }
  private kFront: number;
  private kRear: number;
  private kink: number;
  /** Texels per metre across; negative if up on the aircraft is up on the sheet. */
  readonly ky: number;
  kx(x: number): number {
    return x < this.knot ? this.kRear : this.kFront;
  }
  x(x: number): number {
    return x < this.knot ? this.box[0] + (x - this.x0) * this.kRear : this.kink + (x - Math.max(this.x0, this.knot)) * this.kFront;
  }
  y(y: number): number {
    return this.ky > 0 ? this.box[1] + (y - this.y0) * this.ky : this.box[1] + this.box[3] + (y - this.y0) * this.ky;
  }
  uv(x: number, y: number): [number, number] {
    const [bx, by, bw, bh] = this.box;
    if (x < this.knot) y = clamp(y, -this.free, this.free);
    return [clamp(this.x(x), bx + 1.5, bx + bw - 1.5) / W, clamp(this.y(y), by + 1.5, by + bh - 1.5) / H];
  }
}
const REAR = 0.62;

/** From above or below: leading edge, chord and moving parts along the span. */
export interface Planform {
  half: number;
  lead(y: number): number;
  chord(y: number): number;
  /** Ailerons, flaps, elevators: from y to y, and the hinge as a share of the chord. */
  controls: { from: number; to: number; hinge: P2; flap?: boolean }[];
}
/** Cross-section of the fuselage at x. */
export interface Hull {
  w: number;
  top: number;
  mid: number;
  bottom: number;
}

const between = (rows: number[][], at: number, k: number): number => {
  let i = 1;
  while (i < rows.length - 1 && rows[i][0] < at) i++;
  const a = rows[i - 1], b = rows[i];
  return a[k] + (b[k] - a[k]) * clamp((at - a[0]) / (b[0] - a[0] || 1), 0, 1);
};

export class PaintMap {
  readonly zones: Record<'top' | 'bottom' | 'side' | 'tailTop' | 'tailBottom' | 'lowTop' | 'lowBottom', Zone>;
  /** Wings with markings first, then the lower wing of a biplane. */
  readonly wings: Planform[];
  readonly tailplane: Planform | null;
  readonly x0: number;
  readonly x1: number;
  readonly half: number;
  readonly z0: number;
  readonly z1: number;
  private hulls: number[][];
  /** The parts without markings: behind this x the tailplane, in front of it lower wings and wheel spats. */
  private split: number;

  constructor(readonly shape: PlaneShape) {
    const { detail } = shape, spec = SPECS[shape.id];
    const oldHulls = [...shape.fuselage, ...(shape.bodies ?? []).flatMap((b) => b.sections)];
    const f = shape.fin, xs = [...oldHulls.map((s) => s[0]), ...shape.engines.map((e) => e.at[0]), f.x - f.chord - 0.2, f.x - f.sweep - f.tipChord];
    const zs = [...oldHulls.flatMap((s) => [s[4] + s[2], s[4] - s[3]]), f.z + f.height + 0.1, f.z - (f.below ?? 0)];
    this.wings = shape.wings.map((w) => ({
      half: w.semispan,
      lead: (y: number) => w.x - between(w.stations, Math.abs(y) / w.semispan, 1),
      chord: (y: number) => w.chord * between(w.stations, Math.abs(y) / w.semispan, 2),
      controls: w.ailerons ? [{ from: w.ailerons[0] * w.semispan, to: w.ailerons[1] * w.semispan, hinge: [0.72, 0.72] as P2 }] : [],
    }));
    const t = shape.tailplane;
    this.tailplane = t ? {
      half: t.semispan,
      lead: (y) => t.x - between(t.stations, Math.abs(y) / t.semispan, 1),
      chord: (y) => t.chord * between(t.stations, Math.abs(y) / t.semispan, 2),
      controls: [{ from: 0.08 * t.semispan, to: 0.86 * t.semispan, hinge: [0.72, 0.72] }],
    } : null;
    this.hulls = shape.fuselage.map(([x, w, top, bottom, z]) => [x, w, z + top, z, z - bottom]);
    let half = spec.span / 2;
    if (detail) {
      const rows = (s: (typeof detail.wings)[number]): Planform => {
        const ribs = s.ribs.map((r) => [r.y, r.lead, r.chord]);
        const controls = [s.aileron, s.flap && { ...s.flap, flap: true }, s.elevator].filter((c) => !!c) as Planform['controls'];
        return { half: ribs[ribs.length - 1][0], lead: (y) => between(ribs, Math.abs(y), 1), chord: (y) => between(ribs, Math.abs(y), 2), controls };
      };
      if (detail.wings.length) this.wings = detail.wings.map(rows);
      if (detail.tailplane) this.tailplane = rows(detail.tailplane);
      if (detail.hull.stations.length > 1) this.hulls = detail.hull.stations.map((s) => [s.x, s.w, s.z + s.top, s.z, s.z - s.bottom]);
      for (const s of [detail.hull, ...detail.pods].flatMap((h) => h.stations)) xs.push(s.x), zs.push(s.z + s.top, s.z - s.bottom);
      for (const [x, z] of detail.fins.flatMap((n) => n.outline)) xs.push(x), zs.push(z);
      half = Math.max(half, ...this.wings.map((w) => w.half));
    }
    this.x0 = Math.min(...xs) - 0.1;
    this.x1 = Math.max(...xs) + 0.1;
    this.half = half + 0.05;
    this.z0 = Math.min(...zs) - 0.1;
    this.z1 = Math.max(...zs) + 0.1;

    // The wings and all in front of them get more texels than the fuselage behind.
    const marked = this.wings.filter((_, i) => !shape.wings[i]?.plain), length = this.x1 - this.x0;
    const rearOf = (p: Planform) => Math.min(...Array.from({ length: 21 }, (_, i) => p.lead((i / 20) * p.half) - p.chord((i / 20) * p.half)));
    let knot = Math.min(...marked.map(rearOf)) - 0.05;
    const bodies: [rear: number, reach: number][] = [];
    for (const [i, e] of shape.engines.entries()) if (Math.abs(e.at[1]) > 0.1) {
      const rear = e.at[0] - e.length - (e.jet ? 0.35 : e.radius ? 1.7 : 0);
      if (rear > knot - 0.14 * length) knot = Math.min(knot, rear - 0.05);
      bodies.push([rear, Math.abs(e.at[1]) + Math.max(0.35, shape.engines[i].radius)]);
    }
    for (const b of shape.bodies ?? []) bodies.push([Math.min(...b.sections.map((s) => s[0])), Math.abs(b.y) + Math.max(...b.sections.map((s) => s[1]))]);
    for (const p of detail?.pods ?? []) bodies.push([Math.min(...p.stations.map((s) => s.x)), Math.abs(p.y ?? 0) + Math.max(...p.stations.map((s) => s.w))]);
    knot = Math.max(this.x0, knot);
    const behind = this.hulls.filter((h) => h[0] < knot + 1);
    const free = Math.min(this.half, 0.12 + Math.max(0.3, this.hullAt(knot).w, ...behind.map((h) => h[1]), ...bodies.filter(([rear]) => rear < knot).map(([, reach]) => reach)));

    const plan = (x: number) => new Zone([x, 0, W / 2, PLAN_H], this.x0, this.x1, -this.half, this.half, knot, free);
    const top = plan(0), bottom = plan(W / 2);
    const side = new Zone([0, PLAN_H + 4, W, H - PLAN_H - 8], this.x0, this.x1, this.z0, this.z0 - (this.z1 - this.z0));
    // Behind the wings: the tailplane on one side of the fuselage, the lower wing on the other.
    const tw = Math.max(16, top.x(knot) - 16), th = Math.max(16, top.y(-free) - 16);
    const frame = (p: Planform[], also: number[] = []): [number, number, number] => {
      const reach = Math.max(...p.map((q) => q.half), also[2] ?? 0) + 0.06, at = p.flatMap((q) => Array.from({ length: 21 }, (_, i) => (i / 20) * q.half).flatMap((y) => [q.lead(y), q.lead(y) - q.chord(y)]));
      return [Math.min(...at, also[0] ?? Infinity) - 0.06, Math.max(...at, also[1] ?? -Infinity) + 0.06, reach];
    };
    const low = this.wings.filter((_, i) => shape.wings[i]?.plain), wheel = shape.wheels;
    const [a0, a1, ah] = this.tailplane ? frame([this.tailplane]) : [this.x0, this.x0 + 1, 1];
    const [b0, b1, bh] = low.length || wheel ? frame(low, wheel && [wheel.at[0] - wheel.radius * (2 + 2.2 * ((wheel.row ?? 1) - 1)), wheel.at[0] + wheel.radius * 1.6, wheel.at[1] + wheel.radius * 0.6]) : [0, 1, 1];
    this.split = this.tailplane ? (a1 + b0) / 2 : -Infinity;
    const corner = (x: number, y: number, r: [number, number, number]) => new Zone([x + 4, y, tw, th], r[0], r[1], -r[2], r[2]);
    this.zones = {
      top, bottom, side,
      tailTop: corner(0, 4, [a0, a1, ah]), tailBottom: corner(W / 2, 4, [a0, a1, ah]),
      lowTop: corner(0, PLAN_H - 4 - th, [b0, b1, bh]), lowBottom: corner(W / 2, PLAN_H - 4 - th, [b0, b1, bh]),
    };
  }

  hullAt(x: number): Hull {
    const h = this.hulls;
    return { w: between(h, x, 1), top: between(h, x, 2), mid: between(h, x, 3), bottom: between(h, x, 4) };
  }
  /** Where the paint of the side meets the one of the top (or bottom): half-width and height. See `Part.add` in coded.ts. */
  seam(x: number, below = false): P2 {
    const { w, top, mid, bottom } = this.hullAt(x), h = Math.max(0.01, below ? mid - bottom : top - mid), a = Math.atan2(h, 0.8 * w);
    return [w * Math.cos(a), mid + (below ? -h : h) * Math.sin(a)];
  }
  uv(view: View, x: number, y: number, z: number): [number, number] {
    const { zones } = this;
    if (view === 'side') return zones.side.uv(x, z);
    if (view === 'top' || view === 'bottom') return zones[view].uv(x, y);
    const up = view === 'plainTop';
    return (x < this.split ? (up ? zones.tailTop : zones.tailBottom) : up ? zones.lowTop : zones.lowBottom).uv(x, y);
  }
}
