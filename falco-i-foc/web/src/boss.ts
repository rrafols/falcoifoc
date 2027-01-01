// The bosses of the endless mode and of the quick fights. They have no overall strength: they fall when every part that keeps
// them up is gone, the engines of a giant or the gas cells of an airship. Gunners can be silenced.
import * as THREE from 'three';
import type { Plane } from './plane';
import { cellAt, CELLS } from './planes/zeppelin';
import { SHAPES } from './planes/shapes';
import { segmentBox } from './segment';

export interface Part {
  kind: 'engine' | 'cell' | 'gunner';
  /** Number among its kind. */
  i: number;
  /** Body frame. */
  at: THREE.Vector3;
  radius: number;
  hp: number;
  max: number;
  /** A gas cell: for how long it has been on fire, s. */
  burnt?: number;
}

/** Fuselage and wing of those with engines: centre, half extents along x, y, z, and height of the centre. */
type Box = [cx: number, hx: number, hy: number, hz: number, cz: number];
const BOXES: Partial<Record<string, [body: Box, wing: Box]>> = {
  me323: [[-4.1, 14, 1.85, 2.3, -0.3], [0.3, 4.1, 27.6, 0.8, 1.9]],
  titan: [[-7, 22.8, 2.2, 2.5, 0], [0.5, 4.8, 31.6, 1.2, 0.3]],
};
const GLANCING = 0.3; // share of a hit elsewhere that reaches the nearest part
const a = new THREE.Vector3(), b = new THREE.Vector3();

export class Boss {
  readonly parts: Part[];
  readonly vital: Part[];
  /** Since it started to fall. */
  burning = 0;

  constructor(readonly plane: Plane) {
    const { spec } = plane, airship = !!spec.hull;
    const engines = SHAPES[spec.id].engines;
    const places = airship ? Array.from({ length: CELLS }, (_, i) => new THREE.Vector3(cellAt(i), 0, 0)) : engines.map((e) => new THREE.Vector3(e.at[0] - 0.9, e.at[1], e.at[2]));
    const max = spec.hp / places.length;
    this.vital = places.map((at, i) => ({ kind: airship ? 'cell' : 'engine', i, at, radius: airship ? spec.hull!.radius : engines[i].radius * 1.8, hp: max, max }));
    this.parts = [...this.vital, ...spec.turrets.map((t, i): Part => ({ kind: 'gunner', i, at: new THREE.Vector3(...t.at), radius: 1.3, hp: max * 0.35, max: max * 0.35 }))];
  }

  get gunners(): number {
    return this.parts.filter((p) => p.kind === 'gunner' && p.hp > 0).length;
  }
  /** Share of the vital parts left, 0..1. */
  get left(): number {
    return this.vital.reduce((s, p) => s + p.hp / p.max, 0) / this.vital.length;
  }
  get working(): number {
    return this.vital.filter((p) => p.hp > 0).length;
  }

  /** Where a bullet's path (body frame) first meets it, 0..1, or null. */
  trace(from: THREE.Vector3, to: THREE.Vector3, easy: number): number | null {
    const { hull } = this.plane.spec;
    let first = Infinity;
    const ball = (at: THREE.Vector3 | null, sx: number, sr: number) => {
      // In a frame where the ellipsoid is the unit ball.
      a.copy(from);
      b.copy(to);
      if (at) {
        a.sub(at);
        b.sub(at);
      }
      a.set(a.x / sx, a.y / sr, a.z / sr);
      b.set(b.x / sx, b.y / sr, b.z / sr).sub(a);
      const A = b.lengthSq(), B = a.dot(b), C = a.lengthSq() - 1;
      if (C <= 0) first = 0;
      const D = B * B - A * C;
      if (D < 0 || A < 1e-12) return;
      const t = (-B - Math.sqrt(D)) / A;
      if (t >= 0 && t <= 1) first = Math.min(first, t);
    };
    for (const p of this.parts) if (p.hp > 0 && p.kind !== 'cell') ball(p.at, p.radius + easy, p.radius + easy);
    if (hull) ball(null, hull.half, hull.radius);
    else {
      for (const box of BOXES[this.plane.spec.id] ?? []) first = Math.min(first, segmentBox(from, to, ...box) ?? Infinity);
    }
    return first <= 1 ? first : null;
  }

  /** A hit at a point of the body frame. Returns the part it finished off, if any. */
  hit(at: THREE.Vector3, damage: number): Part | null {
    let best: Part | null = null, near = Infinity;
    for (const p of this.parts) {
      if (p.hp <= 0) continue;
      // Cells lie one behind the other along the hull.
      const d = p.kind === 'cell' ? 4 + Math.abs(p.at.x - at.x) : p.at.distanceTo(at);
      if (p.kind === 'gunner' && d > 3.5) continue;
      if (d < near) {
        near = d;
        best = p;
      }
    }
    if (!best) return null;
    const direct = best.kind === 'cell' ? near < 4 + 15 : near < 4;
    best.hp = Math.max(0, best.hp - damage * (direct ? 1 : GLANCING));
    return best.hp <= 0 ? best : null;
  }

  /** World position of a part. */
  where(p: Part, out = new THREE.Vector3()): THREE.Vector3 {
    return out.copy(p.at).applyQuaternion(this.plane.quat).add(this.plane.pos);
  }

  /** The working part closest to a line of sight. */
  facing(from: THREE.Vector3, dir: THREE.Vector3, vital: boolean): Part | null {
    let best = -Infinity, found: Part | null = null;
    for (const p of vital ? this.vital : this.parts) {
      if (p.hp <= 0) continue;
      const k = this.where(p, a).sub(from).normalize().dot(dir);
      if (k > best) {
        best = k;
        found = p;
      }
    }
    return found;
  }
}
