// Builds an aircraft from its measured details (details/): coded.ts makes the instances and moves the parts.
import * as THREE from 'three';
import type { Bit, Detail, Hull, P3, Surface } from './details/format';
import { band, buildCabin, cabin, person, type Cabin } from './detailed-cockpit';
import { coolingFlaps, jet, propeller, radial } from './detailed-engine';
import { add, fillet, finFoil, flapSkin, foilCap, foilSkin, hullMesh, HullShape, length, Mesh, mix, mouth, sub, unit, wingFoil, type FoilQuality, type Foil } from './detailed-geometry';
import { Palette, Piece, type Colour } from './detailed-parts';
import type { Livery } from './livery';
import { PaintMap } from './paint-map';
import type { PlaneShape } from './shapes';
import { SPECS } from './specs';

export type Section = 'wingL' | 'wingR' | 'tipL' | 'tipR' | 'tail';
export interface Built {
  palette: Palette;
  body: Piece;
  /** What can be shot off. */
  sections: Record<Section, Piece>;
  hinged: { part: Piece; role: 'left' | 'right' | 'elevator' | 'rudder'; on: Section }[];
  /** Per engine, and the section it goes with. */
  props: { part: Piece; on: Section | null }[];
  /** The pilot's, to look round with. */
  head: Piece | null;
  eye: THREE.Vector3;
}

const CUT = 0.42, TIP = 0.74; // of the semi-span, as in coded.ts
const { lerp, clamp } = THREE.MathUtils;
/** The same mesh turned: x along +y. */
const sideways = (m: Mesh, at: P3): Mesh => {
  for (const a of [m.p, m.n]) for (let i = 0; i < a.length; i += 3) [a[i], a[i + 1]] = [-a[i + 1], a[i]];
  return new Mesh().append(m, 1, at);
};

export function buildDetailed(shape: PlaneShape, d: Detail, livery: Livery, lite: boolean): Built {
  const spec = SPECS[shape.id], palette = new Palette(), { knot } = new PaintMap(shape).zones.top, piece = (at?: P3) => new Piece(livery, palette, knot, at && new THREE.Vector3(...at));
  const size = Math.max(spec.length, spec.span * 0.75), q: FoilQuality = { tol: size * (lite ? 0.0007 : 0.00036), lite, several: shape.engines.length > 1, points: lite ? 8 : 15 }, fine = q, small: FoilQuality = { ...q, points: lite ? 6 : 10 };
  const body = piece(), tail = piece(), sections: Built['sections'] = { wingL: piece(), wingR: piece(), tipL: piece(), tipR: piece(), tail };
  const semi = Math.max(...d.wings.map((w) => Math.max(...w.ribs.map((r) => r.y))));
  const sectionAt = (y: number): Section | null => (Math.abs(y) > TIP * semi ? (y > 0 ? 'tipL' : 'tipR') : Math.abs(y) > CUT * semi ? (y > 0 ? 'wingL' : 'wingR') : null);
  const partAt = (y: number): Piece => {
    const s = sectionAt(y);
    return s ? sections[s] : body;
  };
  const sidesOf = (y: number | undefined, single?: boolean) => (y && !single ? [1, -1] : [1]);
  const hinged: Built['hinged'] = [];

  // --- Hulls, open where the crew sits
  // Behind a nose of glass one sees inside, as far as the bomb aimer.
  const nose = Math.max(...d.hull.stations.map((s) => s.x)), glazed = !d.hull.intake && d.pods.some((p) => p.finish === 'glass' && !p.y && p.stations.some((s) => s.x > nose + 0.2) && p.stations.some((s) => s.x < nose + 0.1));
  /** Some close the hull there with something dark, for lack of an inside. */
  const plug = (p: Hull) => p.finish === 'black' && !p.y && p.stations.every((s) => Math.abs(s.x - nose) < 0.35);
  const main = new HullShape(glazed ? { ...d.hull, intake: 1.5 } : d.hull), pods = d.pods.filter((p) => !(glazed && plug(p))).map((h) => new HullShape(h)), central = [main, ...pods.filter((p) => !p.y && p.hull.finish !== 'glass')];
  const cabins: { cab: Cabin; host: HullShape }[] = [];
  for (const c of d.canopies) {
    const gunner = spec.turrets.find((t) => t.dir[0] < 0 && t.dir[2] >= 0)?.at ?? null, cab = cabin(c, gunner), x = (cab.opening.x0 + cab.opening.x1) / 2;
    // Of those it stands on (an engine may be above it), the one that reaches highest there.
    const under = central.filter((h) => x > h.x0 && x < h.x1 && h.bottom(x) < c.eye[2]), host = under.reduce((a, b) => (b.top(x) > a.top(x) + 0.01 ? b : a), under[0] ?? main);
    cabins.push({ cab, host });
  }
  // The colours of the rudder are drawn on the side view: the fuselage under it takes its paint from in front of the hinge.
  // And the band round the fuselage isn't for engines that end beside it (livery.ts).
  const rudders = d.fins.filter((f) => f.hinge).map((f) => ({ ...finFoil(f, 1), z0: Math.min(...f.outline.map((p) => p[1]), ...f.hinge!.map((p) => p[1])) }));
  const tailPaint = (x: number, z: number) => rudders.reduce((at, r) => (z > r.z0 - 0.06 ? Math.max(at, r.hingeX(Math.max(z, r.z0)) + 0.04) : at), x);
  const enginePaint = (h: HullShape) => (h.y && h.x0 > Math.min(-3, -0.12 * spec.length) && h.x0 < -1.5 ? (x: number) => Math.max(x, -1.5) : undefined);
  // Balances and fairings on the tailplane go with it.
  const tailFront = d.tailplane ? Math.max(...d.tailplane.ribs.map((r) => r.lead)) : -Infinity;
  const hull = (h: HullShape, on: Piece, side: number) => {
    const m = new Mesh(), holes = h.y || h.hull.finish === 'glass' ? [] : cabins.filter(({ cab: { opening: o, crew } }) => o.x0 > h.x0 && o.x1 < h.x1 && h.top((o.x0 + o.x1) / 2) > crew[0].eye[2] - 0.9 && h.bottom((o.x0 + o.x1) / 2) < crew[0].eye[2]).map((c) => c.cab.opening);
    hullMesh(m, h, q, holes);
    // The lip of a leaning intake: sheared, fading out behind.
    const lean = Math.tan(((h.hull.rake ?? 0) * Math.PI) / 180), high = (h.top(h.x1) + h.bottom(h.x1)) / 2, tall = h.top(h.x1) - h.bottom(h.x1);
    const rake = (mesh: Mesh) => {
      if (lean) for (let i = 0; i < mesh.p.length; i += 3) mesh.p[i] += lean * (mesh.p[i + 2] - high) * THREE.MathUtils.smoothstep(mesh.p[i], h.x1 - 1.5 * tall, h.x1);
      return mesh;
    };
    rake(m);
    const view = h.hull.smooth ? 'plain' : 'body';
    if (h.hull.hoops) {
      const rings = new Mesh(), n = lite ? 16 : 32;
      for (const o of h.hull.hoops) band(rings, rings, Array.from({ length: n + 1 }, (_, i) => {
        const a = (i / n) * 2 * Math.PI - Math.PI / 2, back = a > Math.PI / 2;
        return h.point(o.x, back ? Math.PI - a : a, back ? -1 : 1);
      }), o.width, q);
      on.paint(new Mesh().append(rings, side), 'plainAbove');
    }
    const from = h === main ? tailPaint : enginePaint(h);
    on.finish(h.hull.finish, new Mesh().append(m, side), view, from);
    for (const [front, depth] of [[true, h.hull.intake], [false, h.hull.outlet]] as const) {
      if (!depth) continue;
      const { lip, inside } = mouth(h, front, depth, q);
      on.finish(h.hull.finish, new Mesh().append(rake(lip), side), h.hull.smooth ? view : 'side', from).solid(h === main && glazed ? 'cabin' : 'dark', new Mesh().append(rake(inside), side));
    }
  };
  hull(main, body, 1);
  if (glazed) {
    const x = nose - 0.75, floor = main.bottom(x) + 0.12, z = Math.min(floor + 1.02, main.top(x) - 0.22), room = (z - floor) / 1.02;
    if (room > 0.6) person(body, [x, 0, z], false, (down) => z - 0.25 - (down - 0.25) * room, floor, q, false, false, 0.9);
  }
  for (const p of pods) for (const side of sidesOf(p.hull.y, p.hull.single)) hull(p, p.y && p.x1 < tailFront + 0.3 && p.x0 > tailFront - 4 && p.x1 - p.x0 < 2 ? tail : partAt(p.y * side), side);
  // Some have their own sight among the small things.
  const sight = spec.guns.length > 0 && !d.bits.some((b) => !b.from[1] && !b.to[1] && b.kind !== 'wire' && d.canopies.some(({ eye }) => Math.min(b.from[0], b.to[0]) < eye[0] + 0.7 && Math.max(b.from[0], b.to[0]) > eye[0] + 0.2 && Math.abs(b.from[2] - eye[2]) < 0.15));
  let head: Piece | null = null;
  for (const { cab, host } of cabins) buildCabin(body, cab, host, q, sight, (e) => (head ? null : (head = piece([e[0] - 0.08, e[1], e[2] - 0.1]))));

  // --- Wings and tailplane, with what moves on them
  const wing = (s: Surface, tailplane: boolean, first: boolean) => {
    const q = tailplane ? small : fine;
    const foil = wingFoil(s), { from, to } = foil, view = first ? 'plan' : 'plain';
    const cuts = tailplane ? [] : [CUT * to, TIP * to], flaps = [
      ...(s.aileron ? [{ ...s.aileron, moves: true }] : []), ...(s.flap ? [{ ...s.flap, moves: false }] : []), ...(s.elevator ? [{ ...s.elevator, moves: true }] : []),
    ].map((f) => ({ ...f, from: Math.max(from, f.from), to: Math.min(to, f.to) })).filter((f) => f.to - f.from > 0.02);
    const gap = clamp(foil.at(from).chord * 0.0035, 0.005, 0.014), at = [...new Set([from, to, ...cuts, ...flaps.flatMap((f) => [f.from, f.to])])].filter((y) => y >= from && y <= to).sort((a, b) => a - b).filter((y, i, all) => !i || y - all[i - 1] > 1e-3);
    const section = (y: number): Section | null => (tailplane ? 'tail' : y > TIP * to ? 'tipL' : y > CUT * to ? 'wingL' : null);
    const other = (n: Section | null): Section | null => (n === 'wingL' ? 'wingR' : n === 'tipL' ? 'tipR' : n);
    const place = (n: Section | null, m: Mesh, dark: Mesh, on?: (side: number) => Piece) => {
      for (const side of [1, -1]) {
        const name = side > 0 ? n : other(n), p = on ? on(side) : name ? sections[name] : body;
        if (m.idx.length) p.finish(s.finish === 'metal' ? 'paint' : s.finish, new Mesh().append(m, side), view);
        if (dark.idx.length) p.solid('dark', new Mesh().append(dark, side));
      }
    };
    for (let i = 1; i < at.length; i++) {
      const [a, b] = [at[i - 1], at[i]], mid = (a + b) / 2, f = flaps.find((w) => mid > w.from && mid < w.to), name = section(mid), m = new Mesh(), dark = new Mesh();
      const hinge = f && ((y: number) => lerp(f.hinge[0], f.hinge[1], THREE.MathUtils.clamp((y - f.from) / (f.to - f.from), 0, 1)));
      foilSkin(m, dark, foil, a, b, q, hinge, gap);
      // Closed where it can break, and beside the flaps.
      const cut = (y: number) => cuts.some((c) => Math.abs(c - y) < 1e-3);
      if (cut(a) || (i === 1 && from > 0.02)) foilCap(dark, foil, a, -1, q);
      if (cut(b)) foilCap(dark, foil, b, 1, q);
      if (!f) for (const [y, dir] of [[a, -1], [b, 1]] as const) {
        const next = flaps.find((w) => Math.abs((dir > 0 ? w.from : w.to) - y) < 1e-3);
        if (next && !cut(y)) foilCap(dark, foil, y, dir, q, (dir > 0 ? next.hinge[0] : next.hinge[1]) - 0.02, 1);
      }
      place(name, m, dark);
      if (!f || !hinge) continue;
      const part = new Mesh(), ends = new Mesh(), a2 = a + (cut(a) ? 0 : gap), b2 = b - (cut(b) ? 0 : gap);
      flapSkin(part, ends, foil, a2, b2, q, hinge);
      // Nothing shows through the slits at the ends.
      const shut = new Mesh();
      for (const [y, y2] of [[a, a2], [b2, b]]) if (y2 > y) {
        const p = (s: number, u: number) => foil.on(foil.at(s), s, u, foil.section(foil.at(s), u)[0]), u = hinge(y);
        const [k, l] = [p(y - 0.004, u), p(y - 0.004, 0.999)], [m2, n2] = [p(y2 + 0.004, u), p(y2 + 0.004, 0.999)];
        for (const dir of [1, -1]) shut.facet([k, l, n2, m2], [0, 0, dir]);
      }
      place(name, new Mesh(), shut);
      if (!f.moves) {
        place(name, part, ends);
        continue;
      }
      const on = (y: number): P3 => {
        const c = foil.at(y), u = hinge(y);
        return foil.on(c, y, u, foil.section(c, u)[0]);
      };
      place(name, part, ends, (side) => {
        const p = mix(on(a2), on(b2), 0.5), line = unit(sub(on(b2), on(a2))), moving = piece([p[0], p[1] * side, p[2]]);
        moving.axis.set(line[0] * side, line[1], line[2] * side);
        hinged.push({ part: moving, role: tailplane ? 'elevator' : side > 0 ? 'left' : 'right', on: (side > 0 ? name : other(name)) ?? (side > 0 ? 'wingL' : 'wingR') });
        return moving;
      });
    }
    if (s.fillet) {
      const m = new Mesh(), n = new Mesh();
      fillet(m, n, foil, main, s.fillet, q);
      for (const side of [1, -1]) (tailplane ? tail : body).paint(new Mesh().append(m, side), 'side', tailPaint).paint(new Mesh().append(n, side), view);
    }
    return foil;
  };
  const widest = d.wings.reduce((a, b) => (Math.max(...b.ribs.map((r) => r.y)) > Math.max(...a.ribs.map((r) => r.y)) + 0.05 ? b : a), d.wings[0]);
  const foils = d.wings.map((w) => wing(w, false, w === widest));
  if (d.tailplane) wing(d.tailplane, true, false);

  // --- Fins and rudders
  for (const f of d.fins) for (const side of sidesOf(f.y)) {
    const { foil, hinge, hingeX, breaks } = finFoil(f, side), still = new Mesh(), dark = new Mesh(), moving = new Mesh(), ends = new Mesh(), gap = Math.max(0.005, foil.at(lerp(foil.from, foil.to, 0.4)).chord * 0.004);
    const zs = [foil.from, ...breaks, foil.to], held: number[] = [];
    for (let i = 1; i < zs.length; i++) {
      const [a, b] = [zs[i - 1], zs[i]], h = hinge((a + b) / 2);
      if (b - a < 0.008) continue;
      if (h >= 0.97) {
        foilSkin(still, dark, foil, a, b, small);
        foilCap(dark, foil, a, -1, small), foilCap(dark, foil, b, 1, small);
      } else if (h <= 0.03) {
        foilSkin(moving, ends, foil, a + gap, b, small);
        foilCap(ends, foil, a + gap, -1, small), foilCap(ends, foil, b, 1, small);
        held.push(a, b);
      } else {
        // Just inside, where the hinge jumps at the end.
        const u = (z: number) => clamp(hinge(clamp(z, a + 1e-4, b - 1e-4)), 0.02, 0.98);
        foilSkin(still, dark, foil, a, b, small, u, gap);
        flapSkin(moving, ends, foil, a, b, small, u);
        foilCap(dark, foil, a, -1, small), foilCap(dark, foil, b, 1, small);
        held.push(a, b);
      }
    }
    tail.paint(still, 'side').solid('dark', dark);
    if (!moving.idx.length) continue;
    const [a, b] = [Math.min(...held), Math.max(...held)], y = (f.y ?? 0) * side, lean = Math.tan(((f.lean ?? 0) * Math.PI) / 180) * (y ? side : 1), at = (z: number): P3 => [hingeX(z), y + lean * (z - foil.from), z];
    const rudder = piece(at((a + b) / 2));
    rudder.axis.set(...unit(sub(at(b), at(a))));
    rudder.paint(moving, 'side').solid('dark', ends);
    hinged.push({ part: rudder, role: 'rudder', on: 'tail' });
  }

  // --- Engines
  const all = [{ h: main, side: 1 }, ...pods.flatMap((h) => sidesOf(h.hull.y, h.hull.single).map((side) => ({ h, side })))];
  /** The hull around an engine: the one whose open end is nearest. */
  const around = (at: P3, front: boolean) => all.filter(({ h }) => (front ? h.hull.intake : h.hull.outlet)).map((o) => {
    const x = front ? o.h.x1 : o.h.x0;
    return { ...o, x, z: (o.h.top(x) + o.h.bottom(x)) / 2, r: Math.min(o.h.width(x), (o.h.top(x) - o.h.bottom(x)) / 2), away: Math.hypot(o.h.y * o.side - at[1], (o.h.top(x) + o.h.bottom(x)) / 2 - at[2]) };
  }).filter((o): boolean => o.away < 0.45).sort((a, b) => (front ? b.x - a.x : a.x - b.x))[0] ?? null;
  const props = shape.engines.map((en, i) => {
    const on = sectionAt(en.at[1]), to = on ? sections[on] : body, part = piece(en.at);
    if (en.jet || en.rocket) {
      const front = around(en.at, true), rear = around(en.at, false);
      const end = (o: typeof front, r: number, deep: number | undefined) => o && { x: o.x, r: o.r * r, y: o.h.y * o.side, z: o.z, deep: deep ?? 0.5 };
      jet(to, en.rocket ? null : end(front, 0.9, front?.h.hull.intake), end(rear, 0.88, rear?.h.hull.outlet), q);
      return { part, on };
    }
    const p = d.propellers.find((o) => o.engine === i) ?? d.propellers[0];
    if (p) propeller(part, p, en, q);
    const c = d.cowlings.find((o) => o.engine === i);
    if (c) {
      const cowl = around(en.at, true), big = Math.max(1, (c.opening ?? 0.5) / 0.65);
      if (c.cylinders) radial(to, [cowl ? cowl.x - 0.06 * big : en.at[0] - 0.2, cowl ? cowl.h.y * cowl.side : en.at[1], cowl ? cowl.z : en.at[2]], cowl ? Math.min(cowl.h.width(cowl.x - 0.3 * big) * 0.94, Math.max(cowl.r, c.opening ?? 0) * 1.15) : (c.opening ?? 0.6), c, shape.engines.length > 3 ? { ...q, lite: true } : q);
      if (c.flaps && cowl) {
        const edge = cowl.h.hull.outlet || cowl.h.x1 - cowl.h.x0 < 1.8 ? cowl.h.x0 : cowl.h.edges.filter((x) => x < cowl.x - 0.35 && x > cowl.x - 3).pop();
        if (edge !== undefined) coolingFlaps(to, cowl.h, edge, c.flaps, cowl.side, q);
      }
    }
    return { part, on };
  });

  // --- Small things
  const seg = lite ? 5 : 9, finFront = d.fins.length ? Math.max(...d.fins[0].outline.map((p) => p[0])) : -Infinity;
  const bit = (b: Bit, from: P3, to: P3) => {
    const low = Math.min(Math.abs(from[1]), Math.abs(to[1])) * Math.sign(from[1] + to[1] || 1), m = new Mesh(), dir = unit(sub(to, from)), long = length(sub(to, from));
    // What hangs from the tail goes with it.
    const behind = Math.min(from[0], to[0]) < finFront - 0.1, on = b.kind === 'wire' && behind ? tail : behind && from[2] > main.top(THREE.MathUtils.clamp(from[0], main.x0, main.x1)) + 0.05 ? tail : behind && Math.max(Math.abs(from[1]), Math.abs(to[1])) > 0.9 ? tail : partAt(low);
    const skin = Math.max(from[2], to[2]) > d.hull.stations[0].z || (glazed && Math.max(from[0], to[0]) > nose - 0.1) ? 'plainAbove' : 'plain';
    const give = (usual: Colour | 'paint', mesh = m) => (b.finish === 'paint' || b.finish === 'fabric' ? on.paint(mesh, skin) : !b.finish && usual === 'paint' ? on.paint(mesh, skin) : on.solid(b.finish ? ({ metal: 'metal', glass: 'white', rubber: 'rubber', black: 'black', wood: 'wood' } as const)[b.finish] : (usual as Colour), mesh));
    switch (b.kind) {
      case 'strut': case 'step': case 'horn':
        return void give('paint', m.strut(from, to, b.r, b.wide ?? b.r * 3));
      case 'mast':
        return void give('paint', b.wide ? m.strut(from, to, b.r, b.wide) : m.tube([from, to], [b.r, b.r * 0.55], seg));
      case 'wire':
        return void give('metal', m.tube([from, to], Math.max(0.003, b.r), lite ? 3 : 4, false));
      case 'light': {
        const y = (from[1] + to[1]) / 2, r = Math.max(0.02, b.r);
        return void on.solid(Math.abs(y) < 0.3 ? 'white' : y > 0 ? 'red' : 'green', m.ball(mix(from, to, 0.5), [Math.max(r, long / 2), r, r], lite ? 6 : 10));
      }
      case 'loop': {
        const thick = Math.min(b.r, long * 0.05), r = Math.max(0.05, long / 2 - thick);
        return void give('black', m.geometry(new THREE.TorusGeometry(r, thick, lite ? 4 : 7, lite ? 12 : 24).rotateX(Math.PI / 2).translate(...mix(from, to, 0.5))));
      }
      case 'exhaust': {
        // Open at the end, with a dark inside.
        const end = add(to, dir, -0.012), hole = new Mesh();
        m.tube([from, mix(from, to, 0.5), to], [b.r, b.r * 1.05, b.r], lite ? 6 : 10, false);
        hole.tube([add(end, dir, -0.002), end], b.r * 0.97, lite ? 6 : 10);
        on.solid('dark', hole);
        // An elbow, where it goes on from another one.
        if (d.bits.some((o) => o.kind === 'exhaust' && o !== b && length(sub(o.to, b.from)) < b.r)) m.ball(from, [b.r, b.r, b.r], lite ? 5 : 8);
        return void give('burnt');
      }
      case 'gun': case 'pitot': {
        const hole = new Mesh();
        if (b.kind === 'pitot') m.tube([from, mix(from, to, 0.55), mix(from, to, 0.6), to], [b.r, b.r, b.r * 0.6, b.r * 0.6], seg);
        else {
          const muzzle = Math.min(0.12, long * 0.3);
          m.tube([from, add(to, dir, -muzzle), add(to, dir, -muzzle * 0.95), to], [b.r, b.r, b.r * 1.3, b.r * 1.3], seg);
          on.solid('dark', hole.tube([add(to, dir, -0.01), add(to, dir, 0.002)], b.r * 0.75, seg));
        }
        return void give(b.kind === 'pitot' ? 'steel' : 'metal');
      }
    }
  };
  for (const b of d.bits) for (let k = 0; k <= (b.more ?? 0); k++) {
    const step = b.step ?? [0, 0, 0], from = add(b.from, step, k), to = add(b.to, step, k);
    for (const side of b.single || (!from[1] && !to[1]) ? [1] : [1, -1]) bit(b, [from[0], from[1] * side, from[2]], [to[0], to[1] * side, to[2]]);
  }
  for (const w of d.wheels) for (const side of sidesOf(w.at[1])) {
    const { radius: r, width: h } = w, at: P3 = [w.at[0], w.at[1] * side, w.at[2]], S = lite ? 14 : 30, on = partAt(at[1]);
    // From one side to the other, so that the outside is outside.
    const tyre = new Mesh().lathe([[-h * 0.32, r * 0.6], [-h * 0.46, r * 0.72], [-h * 0.48, r * 0.84], [-h * 0.32, r * 0.96], [0, r], [h * 0.32, r * 0.96], [h * 0.48, r * 0.84], [h * 0.46, r * 0.72], [h * 0.32, r * 0.6]], [0, 0, 0], S, 60);
    const hub = new Mesh().lathe([[-h * 0.4, 0.001], [-h * 0.38, r * 0.16], [-h * 0.22, r * 0.22], [-h * 0.3, r * 0.62]], [0, 0, 0], S).lathe([[h * 0.3, r * 0.62], [h * 0.22, r * 0.22], [h * 0.38, r * 0.16], [h * 0.4, 0.001]], [0, 0, 0], S);
    on.solid('rubber', sideways(tyre, at)).solid('alloy', sideways(hub, at));
    if (w.spat) hull(new HullShape({ ...w.spat, y: w.spat.y ?? w.at[1] } as Hull), on, side);
  }
  usual(d, shape, foils[d.wings.indexOf(widest)], { body, sections, partAt }, lite);

  const eye = d.canopies[0]?.eye ?? [shape.cockpit.x, 0, shape.cockpit.z + shape.cockpit.height * 0.85];
  return { palette, body, sections, hinged, props, head, eye: new THREE.Vector3(...eye) };
}

/** What every aircraft of the game has, where the details don't say otherwise: guns, gunners, lights. */
function usual(d: Detail, shape: PlaneShape, foil: Foil, on: { body: Piece; sections: Built['sections']; partAt(y: number): Piece }, lite: boolean): void {
  const spec = SPECS[shape.id], ends = d.bits.flatMap((b) => (b.kind === 'gun' ? Array.from({ length: (b.more ?? 0) + 1 }, (_, k) => add(b.to, b.step ?? [0, 0, 0], k)) : []));
  const near = (p: P3, reach: number, along = reach) => ends.some((e) => Math.abs(e[0] - p[0]) < along && Math.hypot(Math.abs(e[1]) - Math.abs(p[1]), e[2] - p[2]) < reach);
  for (const { at } of spec.guns) {
    // The muzzle may be drawn some way in front of or behind where the game fires.
    if (near(at, 0.35, 1.5)) continue;
    on.partAt(at[1]).solid('metal', new Mesh().tube([add(at, [-0.7, 0, 0]), at], 0.024, lite ? 5 : 9)).solid('dark', new Mesh().tube([add(at, [-0.08, 0, 0]), add(at, [0.02, 0, 0])], 0.031, lite ? 5 : 9));
  }
  const main = new HullShape(d.hull), r = spec.span < 18 ? 0.26 : 0.5, S = lite ? 10 : 20;
  for (const t of spec.turrets) {
    // Drawn already: as a pod of glass, as guns, or inside a canopy.
    const at: P3 = [...t.at], dir = unit(t.dir), inside = d.canopies.some((c) => c.kind !== 'open' && at[0] > Math.min(...c.sections.map((s) => s.x)) && at[0] < c.eye[0] && dir[2] >= 0);
    const pod = d.pods.some((p) => p.finish === 'glass' && at[0] > Math.min(...p.stations.map((s) => s.x)) - 0.5 && at[0] < Math.max(...p.stations.map((s) => s.x)) + 0.5 && Math.abs(Math.abs(p.y ?? 0) - Math.abs(at[1])) < 0.6 && p.stations.some((s) => Math.abs(s.z - at[2]) < 1));
    // Guns that begin or end there, whichever way they were drawn pointing.
    const reach = Math.max(1, spec.span / 31), drawn = near(add(at, dir), 1.2 * reach) || d.bits.some((b) => b.kind === 'gun' && length(sub([b.from[0], Math.abs(b.from[1]), b.from[2]], [at[0], Math.abs(at[1]), at[2]])) < 0.8 * reach);
    if (Math.abs(dir[2]) > 0.3 && !inside) at[2] = (dir[2] > 0 ? main.top(at[0]) : main.bottom(at[0])) + 0.04 * Math.sign(dir[2]);
    if (!pod && !inside && !drawn) {
      on.body.dome(new Mesh().ball(at, [r, r, r], S)).solid('frame', new Mesh().geometry(new THREE.TorusGeometry(r, 0.03, 6, S + 8).translate(...at))).solid('leather', new Mesh().ball(at, [0.12, 0.1, 0.13], 10));
    }
    if (!drawn) for (const k of [0.09, -0.09]) on.body.solid('metal', new Mesh().tube([add(at, [0, k, 0]), add(add(at, dir, 1.1), [0, k, 0])], 0.02, 7));
  }
  if (!d.bits.some((b) => b.kind === 'light')) for (const side of [1, -1]) {
    const y = lerp(foil.from, foil.to, 0.97), p = foil.point(y, 0.2);
    on.sections[side > 0 ? 'tipL' : 'tipR'].solid(side > 0 ? 'red' : 'green', new Mesh().ball([p[0], p[1] * side, p[2]], [0.05, 0.03, 0.022], lite ? 5 : 9));
  }
}
