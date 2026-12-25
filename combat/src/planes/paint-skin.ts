// What the skin of each aircraft is made of, its joints, hatches and rivets, and the wear on them. The panels that
// were measured (details/) come first; the rest follows the usual way of building one.
import type { Brush } from './paint-brush';
import type { Hull, P2, PaintMap, Planform, Zone } from './paint-map';
import { plume, scuffed, wornEdge } from './paint-tiles';
import type { PlaneShape } from './shapes';
import { SPECS, type PlaneId } from './specs';
import type { Panels } from './details/format';

type Stuff = 'metal' | 'fabric' | 'wood';
interface Skin {
  wing: Stuff;
  /** The fuselage in front of `back`, and behind it. */
  nose: Stuff;
  tail: Stuff;
  back?: number;
  /** Rudder, ailerons and elevators. */
  controls: Stuff;
  /** Rivets with domed heads. */
  domed?: boolean;
  /** Corrugated all over. */
  waves?: boolean;
  /** Under the paint. */
  primer: string;
}
const RLM = '#75806a', ZINC = '#8b8d46', GREY = '#8d948f';
const metal = (primer: string, more: Partial<Skin> = {}): Skin => ({ wing: 'metal', nose: 'metal', tail: 'metal', controls: 'fabric', primer, ...more });
const SKINS: Record<Exclude<PlaneId, 'zeppelin' | 'hydra'>, Skin> = {
  i15: { wing: 'fabric', nose: 'metal', tail: 'fabric', back: 0.35, controls: 'fabric', domed: true, primer: GREY },
  i16: { wing: 'fabric', nose: 'metal', tail: 'wood', back: 0.75, controls: 'fabric', domed: true, primer: GREY },
  cr32: { wing: 'fabric', nose: 'metal', tail: 'fabric', back: -1.7, controls: 'fabric', domed: true, primer: '#8f9a80' },
  bf109: metal(RLM), bf109g: metal(RLM),
  ju52: metal(RLM, { waves: true, controls: 'metal', domed: true }),
  he111: metal(RLM), me262: metal(RLM, { controls: 'metal' }), ju87: metal(RLM, { controls: 'metal', domed: true }), do335: metal(RLM), fw190: metal(RLM),
  me163: metal(RLM, { wing: 'wood' }),
  ho229: metal(GREY, { wing: 'wood', tail: 'wood', back: 1.4, controls: 'wood' }),
  me323: metal(RLM, { wing: 'fabric', tail: 'fabric', back: 8.6, domed: true }),
  spitfire: metal(GREY), p51: metal(ZINC), p38: metal(ZINC, { controls: 'metal' }), f4u: metal(ZINC),
  b17: metal(ZINC, { domed: true }), titan: metal(ZINC, { domed: true }), sb2: metal(GREY, { domed: true }), zero: metal('#7d5a48'),
  mosquito: metal(GREY, { wing: 'wood', nose: 'wood', tail: 'wood' }),
  hurricane: metal(GREY, { tail: 'fabric', back: -1.5 }), p47: metal(ZINC), bf110: metal(RLM), he162: metal(RLM, { wing: 'wood', controls: 'metal' }),
  yak3: metal(GREY, { wing: 'wood', tail: 'wood', back: 0.4 }),
  sm79: metal('#8f9a80', { wing: 'wood', tail: 'fabric', back: 2.2, domed: true }), sm81: metal('#8f9a80', { wing: 'wood', tail: 'fabric', back: 2.4, domed: true }),
};

/** A line at a share of the chord, from y to y. */
const along = (p: Planform, k: number | ((t: number) => number), from: number, to: number): P2[] => {
  const n = Math.max(2, Math.ceil((Math.abs(to - from) / p.half) * 16));
  return Array.from({ length: n + 1 }, (_, i) => {
    const y = from + ((to - from) * i) / n;
    return [p.lead(y) - (typeof k === 'number' ? k : k(i / n)) * p.chord(y), y];
  });
};
const across = (p: Planform, y: number, k0: number, k1: number): P2[] => [[p.lead(y) - k0 * p.chord(y), y], [p.lead(y) - k1 * p.chord(y), y]];
const outline = (p: Planform, k0: number, k1: number, from: number, to: number): P2[] => [...along(p, k0, from, to), ...along(p, k1, to, from)];
const mirrored = (pts: P2[]): P2[] => pts.map(([x, y]) => [x, -y]);

export class SkinPainter {
  private stuff: Skin;
  private size: number;
  /** A big aircraft: larger sheets, joints further apart. */
  private big: boolean;
  private panels: Panels | null;
  private bare: string;

  constructor(private shape: PlaneShape, private map: PaintMap, private b: Brush, private light: boolean) {
    const { detail } = shape, big = (this.big = map.x1 - map.x0 > 11.5);
    let stuff = SKINS[shape.id as keyof typeof SKINS] ?? metal(GREY);
    if (detail) {
      const as = (f: string | undefined, old: Stuff): Stuff => (f === 'fabric' || f === 'wood' || f === 'metal' ? f : old);
      const w = detail.wings[0];
      stuff = { ...stuff, wing: as(w?.finish, stuff.wing), controls: as(w?.controls ?? detail.fins[0]?.controls, stuff.controls) };
    }
    this.stuff = stuff;
    this.size = big ? 1.5 : 1;
    const p = detail?.panels;
    this.panels = p && p.lines.length + p.hatches.length > 0 ? p : null;
    this.bare = '#b0b5b7';
  }

  paint(): void {
    const { map, b } = this, { zones } = map, plain = this.shape.wings.map((w) => !!w.plain);
    this.fuselage();
    map.wings.forEach((p, i) => {
      for (const [z, below] of plain[i] ? [[zones.lowTop, false], [zones.lowBottom, true]] as const : [[zones.top, false], [zones.bottom, true]] as const) b.within(z, null, () => this.wing(z, p, below, !!plain[i], false));
    });
    if (map.tailplane) for (const [z, below] of [[zones.tailTop, false], [zones.tailBottom, true]] as const) b.within(z, null, () => this.wing(z, map.tailplane!, below, true, true));
    b.within(zones.side, null, () => this.fin());
    if (this.panels) this.measured(this.panels);
    // The lines after all fields of cloth, or those would cover them.
    b.flush();
    this.wear();
  }

  /** The material's own look, inside an outline. */
  private field(z: Zone, pts: P2[], stuff: Stuff, gap: number, at = 0): void {
    if (this.stuff.waves) this.b.waves(z, pts, 0.1);
    else if (stuff === 'fabric') this.b.cloth(z, pts, gap, at);
    else if (stuff === 'wood') {
      const path = this.b.shape(z, pts);
      this.b.surf.fillStyle = '#008400';
      this.b.surf.fill(path);
    }
  }

  private wing(z: Zone, p: Planform, below: boolean, plain: boolean, tail: boolean): void {
    const { b, stuff, size, map } = this, own = this.panels && !plain, domed = !!stuff.domed;
    const kind = tail && stuff.wing === 'fabric' ? 'fabric' : stuff.wing, root = tail ? 0.06 : plain ? 0.3 : Math.min(p.half * 0.3, map.hullAt(p.lead(0) - p.chord(0) * 0.4).w * 0.9);
    for (const s of [1, -1]) {
      const end = p.half * 0.985, y = (k: number) => s * (root + (end - root) * k);
      if (kind === 'fabric') {
        this.field(z, outline(p, 0.13, 1, s * root, s * p.half), 'fabric', tail ? 0.2 : 0.27 * size, s * root);
        b.joint(z, along(p, 0.13, y(0), y(1)), 1, domed);
      } else if (kind === 'wood') {
        this.field(z, outline(p, 0, 1, s * root, s * p.half), 'wood', 1);
        // Seams of the cloth glued over the plywood.
        for (const k of [0.33, 0.68]) b.tape(z, across(p, y(k), 0, 1));
        if (!own) b.tape(z, along(p, 0.36, y(0), y(1)));
      } else if (!own) this.sheets(z, p, y, root, end, s, tail, below);
      else {
        // Between the measured joints: rows of rivets over the ribs.
        for (let q = root + 0.18; q < end; q += 0.36 * size) b.row(z, across(p, s * q, 0.03, 0.7), domed);
      }
      if (this.stuff.waves && kind === 'metal') this.field(z, outline(p, 0.02, 1, s * root, s * p.half), 'metal', 1);

      // Moving parts: a slit all round, cloth or thinner sheet inside.
      for (const c of p.controls) {
        const hinge = (t: number) => c.hinge[0] + (c.hinge[1] - c.hinge[0]) * t, from = s * c.from, to = s * Math.min(c.to, p.half);
        if (c.flap && !below) {
          // Split flaps don't show from above.
          if (p.controls.length) b.row(z, along(p, hinge, from, to), domed);
          continue;
        }
        const skin = c.flap ? 'metal' : stuff.controls;
        if (skin === 'fabric' && kind !== 'fabric') this.field(z, [...along(p, hinge, from, to), ...along(p, 1, to, from)], 'fabric', 0.2 * size, from);
        else if (skin === 'metal') for (let q = c.from + 0.16; q < c.to - 0.05; q += 0.3 * size) b.row(z, across(p, s * q, c.hinge[0] + 0.03, 0.97), domed);
        b.gap(z, [across(p, from, 1, 0)[0], ...along(p, hinge, from, to), across(p, to, 1, 0)[0]]);
        if (!c.flap && !own) {
          // Trim tab.
          const a = c.from + (c.to - c.from) * 0.12, e = a + Math.min(0.9, (c.to - c.from) * 0.3), h = c.hinge[0] + (1 - c.hinge[0]) * 0.55;
          b.joint(z, [across(p, s * a, 1, 0)[0], ...along(p, h, s * a, s * e), across(p, s * e, 1, 0)[0]], 0);
        }
      }
      if (own || plain) continue;
      this.openings(z, p, below, s, y);
    }
    if (!plain) this.nacelles(z, below);
  }

  /** Sheet metal: a leading edge in long pieces, staggered sheets between the spars, ribs under them. */
  private sheets(z: Zone, p: Planform, y: (k: number) => number, root: number, end: number, s: number, tail: boolean, below: boolean): void {
    const { b, stuff, size } = this, domed = !!stuff.domed, span = end - root, spars = tail ? [0.1, 0.42] : [0.13, 0.4, 0.66];
    for (const k of spars) b.joint(z, along(p, k, y(0), y(1)), k === 0.13 ? 2 : 1, domed);
    const rows = [0, ...spars, tail ? 0.7 : 0.72];
    rows.slice(1).forEach((k, i) => {
      const n = Math.max(1, Math.round(span / ((i === 0 ? 1.7 : 1.05) * size * (tail ? 0.75 : 1))));
      for (let j = 0; j <= n; j++) {
        const q = (j + (i % 2 ? 0.5 : 0)) / n;
        if (q > 0.02 && q < 0.99) b.joint(z, across(p, y(q), rows[i], k), 2, domed);
        // Every sheet took the paint a little differently.
        const a = Math.max(0, (j - 1 + (i % 2 ? 0.5 : 0)) / n), v = b.rnd() - 0.5;
        if (q <= a) continue;
        b.g.fillStyle = v > 0 ? `rgba(255,248,232,${(v * 0.12).toFixed(3)})` : `rgba(0,0,0,${(-v * 0.15).toFixed(3)})`;
        b.g.fill(b.shape(z, outline(p, rows[i], k, y(a), y(Math.min(1, q)))));
      }
    });
    for (let q = root + 0.2; q < end - 0.05; q += (tail ? 0.24 : 0.33) * size) b.row(z, across(p, s * q, spars[0] + 0.02, rows[rows.length - 1] - 0.01), domed);
    if (!below && !tail) b.joint(z, along(p, 0.99, y(0), y(1)), 0);
  }

  /** Gun bays, fuel caps, wheel wells and the round covers for greasing and looking inside. */
  private openings(z: Zone, p: Planform, below: boolean, s: number, y: (k: number) => number): void {
    const { b, shape, size } = this, spec = SPECS[shape.id], hull = this.map.hullAt(p.lead(0) - p.chord(0) * 0.4).w;
    const box = (x: number, q: number, l: number, w: number): P2[] => [[x, q - w / 2], [x, q + w / 2], [x - l, q + w / 2], [x - l, q - w / 2]];
    const guns = spec.guns.filter((g) => g.at[1] * s > hull + 0.15).map((g) => g.at[1]);
    if (guns.length) {
      const c = guns.reduce((a, g) => a + g, 0) / guns.length, w = Math.max(...guns) - Math.min(...guns) + 0.34, chord = p.chord(c), x = p.lead(c);
      if (!below) {
        b.hatch(z, box(x - 0.17 * chord, c, 0.24 * chord, w));
        b.hatch(z, box(x - 0.44 * chord, c + s * 0.05, 0.16 * chord, w * 0.8));
        b.stencil(z, x - 0.2 * chord, c + s * (w / 2 + 0.05), this.light);
      } else for (const g of guns) b.hatch(z, box(x - 0.36 * chord, g, 0.14, 0.05), false); // cartridges fall out here
    }
    if (!below) {
      const q = y(0.12), x = p.lead(q) - p.chord(q) * 0.27;
      b.hatch(z, b.round(z, x, q, 0.075 * size));
      b.hatch(z, b.round(z, x, q, 0.045 * size), false);
      b.stencil(z, x + 0.16, q + 0.1, this.light, 2, 9);
      return;
    }
    if (!shape.wheels && shape.id !== 'me163' && shape.id !== 'p38' && this.stuff.wing !== 'fabric' && !shape.engines.some((e) => e.at[1] && e.radius && !e.jet)) {
      // Wheel well: the leg and a round end.
      const r = 0.31 * size, w = 0.12 * size, a = y(0) + s * r * 1.1, e = y(0.3), x = (q: number) => p.lead(q) - p.chord(q) * 0.3, open = Math.asin(w / r);
      const well: P2[] = [[x(e) + w, e], ...Array.from({ length: 19 }, (_, i): P2 => {
        const t = open + ((Math.PI * 2 - open * 2) * i) / 18;
        return [x(a) + r * Math.sin(t), a + s * r * Math.cos(t)];
      }), [x(e) - w, e]];
      b.gap(z, [...well, well[0]]);
    }
    for (const [k, c] of [[0.36, 0.2], [0.5, 0.52], [0.66, 0.24], [0.8, 0.5]]) {
      const q = y(k);
      b.hatch(z, b.round(z, p.lead(q) - p.chord(q) * c, q, 0.055 * size));
    }
    const q = y(0.42);
    b.hatch(z, box(p.lead(q) - p.chord(q) * 0.46, q, 0.2 * size, 0.13 * size));
  }

  private nacelles(z: Zone, below: boolean): void {
    if (this.panels) return;
    const { b } = this;
    for (const e of this.shape.engines) {
      if (!e.radius || e.rocket) continue;
      const [x, y] = e.at, r = e.radius, l = e.length, round = (at: number, k = 1): P2[] => [[at, y - r * k], [at, y + r * k]];
      const nose = e.jet ? x : x - 0.18;
      for (const k of e.jet ? [0.13, 0.42, 0.7] : e.radial ? [0.28, 0.94] : [0.12, 0.42, 0.75]) b.joint(z, round(nose - k * l), 1, false);
      b.joint(z, [[nose, y], [nose - l, y]], 0);
      if (below) b.hatch(z, [[nose - 0.4 * l, y - r * 0.35], [nose - 0.4 * l, y + r * 0.35], [nose - 0.62 * l, y + r * 0.35], [nose - 0.62 * l, y - r * 0.35]]);
    }
  }

  /** The fuselage from the side, above and below, with frames that go round it. */
  private fuselage(): void {
    const { b, map, shape, stuff, size, big } = this, { side, top, bottom } = map.zones, domed = !!stuff.domed;
    const xs = Array.from({ length: 41 }, (_, i) => map.x0 + 0.1 + ((map.x1 - map.x0 - 0.2) * i) / 40);
    const back = stuff.back ?? (stuff.tail === stuff.nose ? -Infinity : 0), at = (x: number, k: number): number => {
      const h = map.hullAt(x);
      return k > 0 ? h.mid + (h.top - h.mid) * k : h.mid + (h.mid - h.bottom) * k;
    };
    const line = (k: number, from: number, to: number): P2[] => [from, ...xs.filter((x) => x > from && x < to), to].map((x) => [x, at(x, k)]);
    const inline = !shape.engines[0].radius && !shape.engines[0].rocket && !shape.engines[0].jet, pod = shape.engines[0], ck = shape.cockpit;
    const tail = map.x0 + 0.1, nose = map.x1 - 0.1, wide = (x: number, k = 1): P2[] => [[x, -map.hullAt(x).w * k], [x, map.hullAt(x).w * k]];

    // What it is covered with.
    const cloth = stuff.tail === 'fabric', wall = Math.max(back, tail);
    if (stuff.waves) {
      b.within(side, null, () => b.waves(side, [[tail, map.z0], [nose, map.z0], [nose, at(0, 1)], [tail, at(0, 1)]], 0.1));
      for (const z of [top, bottom]) b.within(z, null, () => b.waves(z, [...xs.map((x): P2 => [x, map.hullAt(x).w]), ...xs.map((x): P2 => [x, -map.hullAt(x).w]).reverse()], 0.1));
    } else if (cloth) {
      const gap = big ? 0.26 : 0.17;
      b.within(side, null, () => b.cloth(side, [...line(1, tail, wall), ...line(-1, tail, wall).reverse()], gap, at(wall, 0) + gap / 2, false));
      for (const z of [top, bottom]) b.within(z, null, () => {
        const part = [tail, ...xs.filter((x) => x > tail && x < wall), wall];
        b.cloth(z, [...part.map((x): P2 => [x, map.hullAt(x).w]), ...part.map((x): P2 => [x, -map.hullAt(x).w]).reverse()], gap, gap / 2, false);
      });
    } else if (stuff.tail === 'wood') this.b.each((c, k) => {
      if (k !== 2) return;
      c.fillStyle = '#008400';
      c.fill(b.shape(side, [...line(1, tail, wall === tail ? nose : wall), ...line(-1, tail, wall === tail ? nose : wall).reverse()]));
    });

    if (this.panels) return;
    // Joints round the fuselage: closer together at the tail, where the sheets are smaller.
    const front = inline ? Math.min(nose - 0.6, ck.x + ck.length / 2 + 0.2) : big ? nose : Math.min(nose, ck.x + ck.length / 2 + 0.35), frames: number[] = [];
    for (let x = tail + 0.5 * size, i = 0; x < front - 0.3; x += (0.55 + 0.32 * ((i++ * 7) % 3) * 0.5) * size) frames.push(x);
    frames.push(front);
    const hollow = (x: number) => (x < back ? stuff.tail : stuff.nose) !== 'metal';
    frames.forEach((x, i) => {
      const next = frames[i + 1] ?? nose, soft = hollow(x);
      const ring = (z: Zone, pts: P2[]) => (soft ? b.tape(z, pts) : b.joint(z, pts, 2, domed));
      if (soft && i % 2) return;
      ring(side, [[x, at(x, -1)], [x, at(x, 1)]]);
      ring(top, wide(x)), ring(bottom, wide(x));
      if (soft || next === nose) return;
      // Long joints that change height from one sheet to the next, and stringers between them.
      const step = i % 2 ? 0.05 : -0.05;
      b.joint(side, line(0.42 + step, x, next), 1, domed), b.joint(side, line(-0.38 + step, x, next), 1, domed);
      for (const k of [0.7, 0.05, -0.68]) b.row(side, line(k, x, next), domed);
      for (const z of [top, bottom]) b.row(z, [[x, 0.02], [next, 0.02]], domed);
      const v = b.rnd() - 0.5;
      b.g.fillStyle = v > 0 ? `rgba(255,248,232,${(v * 0.12).toFixed(3)})` : `rgba(0,0,0,${(-v * 0.15).toFixed(3)})`;
      b.g.fill(b.shape(side, [...line(0.42 + step, x, next), ...line(-0.38 + step, x, next).reverse()]));
    });
    // Engine covers: a few large pieces held by turning fasteners.
    if (inline && !pod.pusher) {
      const z = pod.at[2], end = nose - 0.15, mid = front + (end - front) * 0.52;
      const lid: P2[] = [[front, z + 0.2], [end, z + 0.2]];
      b.joint(side, lid, 0), b.joint(side, [[front, z - 0.02], [end, z - 0.02]], 0);
      b.joint(side, [[front, at(front, -0.55)], [end, at(end, -0.55)]], 0);
      b.joint(side, [[mid, z + 0.2], [mid, at(mid, -1)]], 0);
      b.hatch(side, [[front + 0.05, z + 0.24], [mid - 0.05, z + 0.24], [mid - 0.05, at(mid, 0.93)], [front + 0.05, at(front, 0.93)]]);
      b.hatch(side, [[mid + 0.05, z + 0.24], [end - 0.05, z + 0.24], [end - 0.05, at(end, 0.9)], [mid + 0.05, at(mid, 0.93)]]);
      b.hatch(side, [[front + 0.05, z - 0.07], [mid - 0.05, z - 0.07], [mid - 0.05, at(mid, -0.52)], [front + 0.05, at(front, -0.52)]]);
      b.hatch(side, b.round(side, mid + 0.35, z - 0.18, 0.06));
      for (const v of [top, bottom]) b.joint(v, [[front, 0], [end, 0]], 2), b.joint(v, wide(mid, 0.8), 0);
      b.joint(side, [[end, at(end, -1)], [end, at(end, 1)]], 1);
    } else if (pod.radius && !pod.jet && pod.at[1] === 0) {
      const l = pod.length, r = pod.radius, x = pod.at[0] - 0.18, z = pod.at[2];
      for (const k of [0.22, 0.98]) {
        b.joint(side, [[x - k * l, z - r], [x - k * l, z + r]], k > 0.5 ? 0 : 1);
        for (const v of [top, bottom]) b.joint(v, [[x - k * l, -r], [x - k * l, r]], k > 0.5 ? 0 : 1);
      }
      b.joint(side, [[x - 0.22 * l, z], [x - 0.98 * l, z]], 0);
      for (const k of [0.35, 0.6, 0.85]) b.hatch(side, b.round(side, x - k * l, z + 0.06, 0.02), false);
      b.slots(side, x - 0.98 * l - 0.16, z - r * 0.5, 0.13, r, 5); // cooling air gets out here
    }
    // Radio hatch and first-aid cover behind the pilot, the step to climb in, foot of the mast.
    if (!big) {
      const x = ck.x - ck.length / 2 - 1.05, y = at(x, 0.05), h = 0.24;
      b.hatch(side, [[x, y - h / 2], [x, y + h / 2], [x - 0.36, y + h / 2], [x - 0.36, y - h / 2]]);
      b.stencil(side, x - 0.34, y + h / 2 + 0.06, this.light);
      b.hatch(side, [[ck.x - 0.1, at(ck.x, -0.4)], [ck.x - 0.1, at(ck.x, -0.4) + 0.1], [ck.x - 0.3, at(ck.x, -0.4) + 0.1], [ck.x - 0.3, at(ck.x, -0.4)]], false);
      b.stencil(side, tail + 0.55, at(tail + 0.55, -0.1), this.light, 1, 16);
    } else {
      // The crew's door, and small covers along the belly.
      const x = map.x0 + (map.x1 - map.x0) * 0.33, y = at(x, 0.1), h = Math.min(1.3, (at(x, 1) - at(x, -1)) * 0.55);
      b.hatch(side, [[x, y - h / 2], [x, y + h / 2], [x - 0.72, y + h / 2], [x - 0.72, y - h / 2]]);
      b.stencil(side, x - 0.7, y + h / 2 + 0.12, this.light, 2, 18);
      for (const k of [0.45, 0.58, 0.72]) {
        const q = map.x0 + (map.x1 - map.x0) * k;
        b.hatch(bottom, [[q, -0.3], [q, 0.3], [q - 0.9, 0.3], [q - 0.9, -0.3]]);
      }
    }
  }

  private fin(): void {
    const { b, map, shape, stuff, size } = this, z = map.zones.side, f = shape.fin, { detail } = shape, domed = !!stuff.domed;
    if (f.hidden) return;
    for (const fin of finsOf(shape)) {
      const { hinge, back, front } = fin, [x0] = hinge[0], lo = hinge[0][1], hi = hinge[hinge.length - 1][1];
      const rudder: P2[] = [...hinge, ...back];
      if (stuff.waves) b.waves(z, [...front, ...[...hinge].reverse()], 0.1), b.waves(z, rudder, 0.1);
      else if ((detail?.fins[0]?.controls ?? stuff.controls) === 'fabric') this.field(z, rudder, 'fabric', 0.2 * size, lo + 0.1);
      b.gap(z, hinge);
      if (!this.panels && (stuff.tail === 'metal' || stuff.nose === 'metal') && !stuff.waves) {
        for (let q = lo + 0.25 * size; q < hi - 0.1; q += 0.3 * size) {
          const h = at(hinge, q), e = at(front, q);
          if (e - h > 0.1) (Math.round((q - lo) / (0.3 * size)) % 2 ? b.joint(z, [[h, q], [e - 0.06, q]], 1, domed) : b.row(z, [[h, q], [e - 0.06, q]], domed));
        }
        b.row(z, hinge.map(([x, q]): P2 => [x + 0.07, q]), domed);
      }
      // Trim tab, and its rod.
      const q = lo + (hi - lo) * 0.3, e = at(back, q);
      b.joint(z, [[e, q], [e + (x0 - e) * 0.3, q], [e + (x0 - e) * 0.3, q + (hi - lo) * 0.24], [e, q + (hi - lo) * 0.24]], 0);
    }
  }

  /** The joints and covers taken from drawings. */
  private measured(p: Panels): void {
    const { b, map, stuff } = this, { zones } = map, domed = !!stuff.domed;
    /** Where a piece goes: its view, on both sides; what lies on the tailplane goes there. */
    const places = (view: 'top' | 'bottom' | 'side', pts: P2[]): [Zone, P2[]][] => {
      if (view === 'side') return [[zones.side, pts]];
      const t = map.tailplane, x = pts.reduce((a, q) => a + q[0], 0) / pts.length, y = pts.reduce((a, q) => a + Math.abs(q[1]), 0) / pts.length;
      const behind = t && x < t.lead(y) + 0.05 && x > t.lead(y) - t.chord(y) - 0.05 && y < t.half && y > map.hullAt(x).w * 0.8;
      const z = behind ? (view === 'top' ? zones.tailTop : zones.tailBottom) : zones[view];
      return pts.some((q) => Math.abs(q[1]) > 0.02) ? [[z, pts], [z, mirrored(pts)]] : [[z, pts]];
    };
    for (const f of p.fabric ?? []) for (const [z, pts] of places(f.view, f.points)) b.cloth(z, pts, f.gap, pts[0][1]);
    for (const m of p.metal ?? []) for (const [z, pts] of places(m.view, m.points)) b.within(z, pts, () => {
      const area = Math.abs(pts.reduce((a, q, i) => a + q[0] * pts[(i + 1) % pts.length][1] - q[1] * pts[(i + 1) % pts.length][0], 0) / 2), whole = area > 0.8;
      const [x, y, w, h] = z.box;
      // Large pieces keep the squadron's colour; small ones are bare, browned by the heat.
      b.g.fillStyle = whole ? 'rgba(150,152,150,0.12)' : 'rgba(126,121,114,0.86)';
      b.g.fillRect(x, y, w, h);
      b.surf.fillStyle = whole ? '#006c30' : '#0068c0';
      b.surf.fillRect(x, y, w / 1, h);
    });
    for (const l of p.lines) {
      // Cloth and plywood have none, unless the drawing shows them.
      const x = l.points.reduce((a, q) => a + q[0], 0) / l.points.length, onHull = l.view === 'side' || l.points.every((q) => Math.abs(q[1]) < map.hullAt(q[0]).w + 0.1);
      const under = !onHull ? stuff.wing : x < (stuff.back ?? (stuff.tail === stuff.nose ? -Infinity : 0)) ? stuff.tail : stuff.nose;
      for (const [z, pts] of places(l.view, l.points)) b.joint(z, pts, l.rivets ?? under === 'metal' ? 1 : 0, domed);
    }
    for (const h of p.hatches) for (const [i, [z, pts]] of places(h.view, h.points).entries()) {
      b.hatch(z, pts, h.screws !== false);
      if (i === 0 && pts.length > 2 && b.rnd() < 0.4) b.stencil(z, Math.min(...pts.map((q) => q[0])) + 0.03, Math.max(...pts.map((q) => q[1])) + 0.05, this.light);
    }
    for (const g of p.grilles ?? []) for (const s of g.view === 'side' || Math.abs(g.at[1] + g.size[1] / 2) < 0.05 ? [1] : [1, -1]) b.slots(zones[g.view], g.at[0], s > 0 ? g.at[1] : -g.at[1] - g.size[1], g.size[0], g.size[1], g.slots);
    // Rows of rivets along the fuselage, which drawings seldom show.
    if (stuff.tail !== 'metal' || stuff.waves) return;
    const xs = Array.from({ length: 24 }, (_, i) => map.x0 + 0.4 + ((map.x1 - map.x0 - 1.2) * i) / 23);
    for (const k of [0.6, 0.2, -0.25, -0.62]) b.row(zones.side, xs.map((x) => {
      const h = map.hullAt(x);
      return [x, k > 0 ? h.mid + (h.top - h.mid) * k : h.mid + (h.mid - h.bottom) * k];
    }), domed);
  }

  /** Smoke, oil, dirt, and paint worn off where the wind, boots and hands reach it. */
  private wear(): void {
    const { b, map, shape, stuff, size, big } = this, { zones } = map, { top, bottom, side } = zones, spec = SPECS[shape.id], ck = shape.cockpit;
    const under = (s: Stuff): [string, string, boolean] => (s === 'metal' ? [this.bare, stuff.primer, true] : s === 'wood' ? ['#a98a5f', '#a3a59b', false] : ['#b9ab8c', '#a9785a', false]);
    const [edgeW, noseW] = [wornEdge(...under(stuff.wing === 'fabric' ? 'metal' : stuff.wing)), scuffed(...under(stuff.nose))], rub = scuffed(...under(stuff.wing));

    // Leading edges, on both faces.
    map.wings.forEach((p, i) => {
      for (const z of shape.wings[i]?.plain ? [zones.lowTop, zones.lowBottom] : [top, bottom]) b.within(z, null, () => {
        for (const s of [1, -1]) b.edge(z, along(p, -0.002, s * 0.1 * p.half, s * p.half * 0.97), edgeW, z === top || z === zones.lowTop ? 0.1 * size : 0.07 * size);
      });
    });
    if (map.tailplane) for (const z of [zones.tailTop, zones.tailBottom]) for (const s of [1, -1]) b.edge(z, along(map.tailplane, -0.002, s * 0.1, s * map.tailplane.half * 0.95), edgeW, 0.07 * size);
    if (!shape.fin.hidden) for (const f of finsOf(shape)) b.within(side, null, () => b.edge(side, f.front.filter(([, z], i, all) => i > 0 && z > all[0][1] + 0.1), edgeW, 0.06 * size));

    // Boots on the left wing root (and a few on the right), hands round the cockpit, tools round the engine.
    const p = map.wings[0], low = shape.wings[0].z < 0, hull = map.hullAt(ck.x).w;
    if (low && !shape.wings[0].plain && !big) b.within(top, null, () => {
      const x = ck.x + 0.15, l = Math.min(1.3, p.chord(hull) * 0.6), at = Math.min(p.lead(hull) - 0.25 - l / 2, x);
      b.scuff(top, at, hull + 0.2, l, 0.42, rub, 0.95), b.scuff(top, at + 0.2, -hull - 0.17, l * 0.7, 0.3, rub, 0.6);
    });
    b.within(side, null, () => {
      if (!big) b.scuff(side, ck.x - 0.05, ck.z - 0.12, ck.length * 0.8, 0.16, noseW, 0.75);
      const nose = Math.max(...shape.engines.map((e) => e.at[0])) - 0.45;
      if (shape.engines[0].at[1] === 0 && !shape.engines[0].rocket) b.scuff(side, nose, shape.engines[0].at[2] + 0.1, 0.5 * size, 0.22 * size, noseW, 0.6);
    });
    for (const h of this.panels?.hatches ?? []) if (b.rnd() < 0.5) {
      const z = zones[h.view], x = h.points.reduce((a, q) => a + q[0], 0) / h.points.length, y = Math.max(...h.points.map((q) => q[1]));
      if (Math.abs(y) < map.half * 0.6 && x > top.knot) b.scuff(z, x, y - 0.02, 0.22, 0.07, noseW, 0.55);
    }
    if (big) for (const e of shape.engines) if (e.at[1]) b.scuff(top, e.at[0] - e.length * 0.55, e.at[1] + e.radius * 0.5, 0.9, 0.3, noseW, 0.5);

    // Smoke of the engines.
    const measured = this.panels?.soot;
    if (measured?.length) {
      for (const s of measured) for (const m of s.view === 'side' || Math.abs(s.at[1]) < 0.05 ? [1] : [1, -1]) {
        b.within(zones[s.view], null, () => {
          b.smoke(zones[s.view], plume(0), s.at[0], m * s.at[1], s.length, s.width * 1.5, 0.75), b.smoke(zones[s.view], plume(1), s.at[0], m * s.at[1], s.length * 0.55, s.width * 0.8, 0.7);
        });
      }
    } else for (const e of shape.engines) this.exhaust(e);
    for (const e of shape.engines) if (e.radius && !e.rocket) {
      const x = e.at[0] - (e.jet ? e.length * 0.8 : e.length * (e.radial ? 0.9 : 0.6));
      b.within(bottom, null, () => {
        b.runs(bottom, x, e.at[1], e.radius * 1.3, (e.jet ? 1.2 : 2.4) * size, 9, '#1c140c', 0.24);
        b.smoke(bottom, plume(1), x, e.at[1], 3 * size, e.radius * 1.5, 0.34);
      });
      if (!e.at[1]) b.within(side, null, () => b.runs(side, x, e.at[2] - e.radius * 0.35, e.radius * 0.9, 1.5, 7, '#1c140c', 0.22));
    } else if (!e.radius) b.within(bottom, null, () => b.runs(bottom, e.at[0] - 0.9, e.at[1], 0.4, 3.2, 8, '#1c140c', 0.22));

    // Guns.
    for (const g of spec.guns) {
      const [x, y, z] = g.at, wing = Math.abs(y) > map.hullAt(x).w + 0.1;
      if (wing) for (const v of [top, bottom]) b.within(v, null, () => b.smoke(v, plume(1), p.lead(y) + 0.04, y, 0.95 * size, 0.17, 0.62));
      else if (Math.abs(y) > 0.05) b.within(top, null, () => b.smoke(top, plume(1), Math.min(x, map.x1) - 0.05, y, 1.3, 0.14, 0.5)), b.within(side, null, () => b.smoke(side, plume(0), x - 0.05, z - 0.03, 1.1, 0.14, 0.3));
    }
    // Fuel spilled behind the caps, water and grease out of the slits, dust blown up by the wheels.
    b.within(top, null, () => {
      for (const s of [1, -1]) {
        const y = s * Math.min(hull + 0.9 * size, p.half * 0.3), x = p.lead(y) - p.chord(y) * 0.3;
        b.runs(top, x, y, 0.1, 0.8 * size, 6, '#2a2018', 0.34);
        b.smoke(top, plume(0), x, y, 0.95 * size, 0.2, 0.22);
      }
    });
    for (const v of [top, bottom]) b.within(v, null, () => {
      for (let i = 0; i < 46; i++) {
        const y = (b.rnd() * 2 - 1) * p.half * 0.95, k = b.rnd() < 0.5 ? 0.72 : b.rnd() * 0.6;
        b.runs(v, p.lead(y) - k * p.chord(y), y, 0.05, 0.2 + b.rnd() * 0.5, 1, '#1d1913', v === bottom ? 0.2 : 0.15);
      }
    });
    b.within(side, null, () => {
      for (let i = 0; i < 34; i++) {
        const x = map.x0 + (map.x1 - map.x0) * (0.08 + 0.85 * b.rnd()), h: Hull = map.hullAt(x);
        b.runs(side, x, h.bottom + (h.top - h.bottom) * b.rnd() * 0.75, 0.05, 0.2 + b.rnd() * 0.5, 1, '#1d1913', 0.15);
      }
      b.smoke(side, plume(1), map.x0 + (map.x1 - map.x0) * 0.6, map.hullAt(0).bottom + 0.12, 4 * size, 0.42 * size, 0.24);
    });
  }

  private exhaust(e: PlaneShape['engines'][0]): void {
    const { b, map, size } = this, { top, bottom, side } = map.zones, [x, y, z] = e.at;
    if (e.jet || e.rocket || e.exhaust === null) return;
    if (e.radius && y) {
      // On a wing: over and under it, from both sides of the nacelle.
      for (const v of [top, bottom]) b.within(v, null, () => {
        for (const s of [1, -1]) {
          const at = y + s * e.radius * 0.75, from = x - e.length * (e.radial ? 0.95 : 0.45);
          b.smoke(v, plume(0), from, at, 3.6 * size, e.radius * 1.15, v === top ? 0.72 : 0.62), b.smoke(v, plume(1), from, at, 1.7 * size, e.radius * 0.5, 0.6);
        }
      });
      return;
    }
    const from = e.radius ? x - 0.18 - e.length : (e.exhaust ?? x - 0.72) - 0.1, low = e.radius ? z - e.radius * 0.45 : z + 0.1;
    b.within(side, null, () => {
      b.smoke(side, plume(0), from, low - 0.04, e.radius ? 2.6 : 3.7, 0.52, 0.8), b.smoke(side, plume(1), from, low, 1.9, 0.26, 0.75);
      if (e.radius) b.smoke(side, plume(1), from, z + e.radius * 0.3, 1.6, 0.25, 0.4);
    });
    // Some of it settles on the wing roots.
    const w = map.hullAt(from).w;
    for (const v of [top, bottom]) b.within(v, null, () => {
      for (const s of [1, -1]) b.smoke(v, plume(1), from - 0.7, s * (w + 0.06), 2.6, 0.34, 0.42);
    });
  }
}

/** x of an outline at a height. */
function at(pts: P2[], z: number): number {
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    if ((a[1] <= z) !== (b[1] <= z) || a[1] === z) return a[0] + ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1] || 1);
  }
  return pts[z > Math.max(...pts.map((p) => p[1])) === pts[0][1] < pts[pts.length - 1][1] ? pts.length - 1 : 0][0];
}

/** Fins seen from the side: the hinge from the bottom up, the rear edge from the top down, the front edge from the bottom up. */
export function finsOf(s: PlaneShape): { hinge: P2[]; back: P2[]; front: P2[] }[] {
  const out: { hinge: P2[]; back: P2[]; front: P2[] }[] = [];
  for (const fin of s.detail?.fins ?? []) {
    const { hinge } = fin;
    if (fin.outline.length < 4 || hinge.length < 2) continue;
    // Whichever way round it was written, and wherever it begins.
    const area = fin.outline.reduce((a, p, i, all) => a + p[0] * all[(i + 1) % all.length][1] - all[(i + 1) % all.length][0] * p[1], 0), turned = area < 0 ? [...fin.outline].reverse() : fin.outline;
    const foot = turned === fin.outline ? 0 : turned.length - 1, o = [...turned.slice(foot), ...turned.slice(0, foot)];
    // Clockwise from the front of the root: up the front edge, over the top, down the back.
    const top = o.reduce((k, p, i) => (p[1] > o[k][1] ? i : k), 0), behind = (p: P2) => p[0] < at(hinge, p[1]) - 0.005;
    // One that hangs below begins at its top: down the back, up the front.
    const low = o.reduce((k, p, i) => (p[1] < o[k][1] ? i : k), 0), hangs = o[top][1] - o[0][1] < o[0][1] - o[low][1];
    out.push(hangs ? { hinge, front: [...o.slice(low), o[0]], back: o.slice(1, low + 1).filter(behind) } : { hinge, front: o.slice(0, top + 1), back: o.slice(top).filter(behind) });
  }
  if (out.length) return out;
  const f = s.fin, rise = (k: number): [number, number] => [f.x - f.sweep * Math.max(0, k) ** 1.3, f.chord + (f.tipChord - f.chord) * k];
  const steps = [0, 0.2, 0.4, 0.6, 0.8, 0.95], line = (k: (lead: number, chord: number) => number, down = false) => {
    const up = steps.map((t): P2 => [k(...rise(t)), f.z + f.height * t]);
    // The part below is the same upside down.
    const under = f.below ? steps.slice(1).map((t): P2 => [k(...rise(t)), f.z - f.below! * t]).reverse() : [];
    return down ? [...under, ...up].reverse() : [...under, ...up];
  };
  return [{ hinge: line((l, c) => l - c * 0.55), back: line((l, c) => l - c, true), front: line((l) => l) }];
}
