// Torpedoes: let go low over the sea, they fall, dive in and run straight under the surface with a white trail
// behind, until they meet a ship or the shore. From too high up they break when they hit the water.
import * as THREE from 'three';
import type { Effects } from './effects';
import { G, type Plane } from './plane';
import type { GroundTarget } from './targets';

/** m/s in the water, m that they run, m over the sea from which they can be let go, and what they do. */
export const TORPEDO = { speed: 48, reach: 1700, high: 60, damage: 170 };

interface Torpedo {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  by: Plane;
  /** Falling through the air. */
  air: boolean;
  /** Metres left. */
  left: number;
  whole: boolean;
  mesh: THREE.Object3D;
}
const X = new THREE.Vector3(1, 0, 0), tmp = new THREE.Vector3();
const body = new THREE.CylinderGeometry(0.27, 0.27, 4.4, 14).rotateZ(-Math.PI / 2), nose = new THREE.SphereGeometry(0.27, 14, 10).scale(1.6, 1, 1).translate(2.2, 0, 0), tail = new THREE.ConeGeometry(0.27, 0.9, 14).rotateZ(Math.PI / 2).translate(-2.65, 0, 0);
const steel = new THREE.MeshLambertMaterial({ color: 0x59636a }), red = new THREE.MeshLambertMaterial({ color: 0x9d2f22 });

/** Where to aim (x, y) for a torpedo let go now from `p` to meet a ship, and how long it takes; null = it can't. */
export function meeting(p: { pos: THREE.Vector3; vel: THREE.Vector3 }, q: GroundTarget): { x: number; y: number; time: number } | null {
  const fall = Math.sqrt((2 * Math.max(1, p.pos.z)) / G), flat = Math.hypot(p.vel.x, p.vel.y);
  let time = fall;
  for (let i = 0; i < 6; i++) {
    const x = q.pos.x + (q.vel?.x ?? 0) * time, y = q.pos.y + (q.vel?.y ?? 0) * time, run = Math.hypot(x - p.pos.x, y - p.pos.y) - flat * fall;
    if (run < 0 || run > TORPEDO.reach) return null;
    time = fall + run / TORPEDO.speed;
  }
  return { x: q.pos.x + (q.vel?.x ?? 0) * time, y: q.pos.y + (q.vel?.y ?? 0) * time, time };
}

export function torpedo(): THREE.Group {
  return new THREE.Group().add(new THREE.Mesh(body, steel), new THREE.Mesh(nose, red), new THREE.Mesh(tail, steel));
}

export class Torpedoes extends THREE.Group {
  private list: Torpedo[] = [];
  constructor(
    private effects: Effects, private depth: (x: number, y: number) => number | null, private targets: () => readonly GroundTarget[],
    private strike: (q: GroundTarget, by: Plane, at: THREE.Vector3) => void, private broken: (by: Plane) => void,
  ) {
    super();
  }
  get running(): number {
    return this.list.length;
  }

  /** `at`: a point at sea that it will head for; otherwise straight ahead. */
  drop(by: Plane, at: { x: number; y: number } | null): void {
    const mesh = torpedo(), pos = by.pos.clone().addScaledVector(by.up, -1.4), vel = by.vel.clone();
    if (at) {
      const flat = Math.hypot(vel.x, vel.y), a = Math.atan2(at.y - pos.y, at.x - pos.x);
      vel.set(Math.cos(a) * flat, Math.sin(a) * flat, vel.z);
    }
    this.list.push({ pos, vel, by, air: true, left: TORPEDO.reach, whole: pos.z <= TORPEDO.high + 6 && vel.z > -32, mesh });
    this.add(mesh);
  }

  step(dt: number): void {
    this.list = this.list.filter((t) => {
      const on = t.air ? this.fall(t, dt) : this.run(t, dt);
      if (!on) this.remove(t.mesh);
      return on;
    });
  }
  private fall(t: Torpedo, dt: number): boolean {
    t.vel.z -= G * dt;
    t.pos.addScaledVector(t.vel, dt);
    t.mesh.position.copy(t.pos);
    t.mesh.quaternion.setFromUnitVectors(X, tmp.copy(t.vel).normalize());
    const ground = this.depth(t.pos.x, t.pos.y);
    if (ground !== null && ground > 0.8 && t.pos.z < ground) return this.burst(t);
    if (t.pos.z > 0) return true;
    t.pos.z = 0;
    this.effects.explosion(t.pos, t.whole ? 4 : 9, true);
    if (!t.whole) {
      this.broken(t.by);
      return false;
    }
    t.air = false;
    t.vel.setZ(0).setLength(TORPEDO.speed);
    return true;
  }
  private run(t: Torpedo, dt: number): boolean {
    const before = t.pos.clone();
    t.pos.addScaledVector(t.vel, dt).setZ(0);
    t.left -= TORPEDO.speed * dt;
    // Just under the surface, for the trail to be what is seen.
    t.mesh.position.copy(t.pos).setZ(-0.5);
    t.mesh.quaternion.setFromUnitVectors(X, tmp.copy(t.vel).normalize());
    for (let i = 0; i < 2; i++) this.effects.puff(before.clone().lerp(t.pos, Math.random()).setZ(0.25), null, { size: 0.9, grow: 0.75, life: 4.5, color: [0.86, 0.93, 0.95], alpha: 0.34, drag: 2 }, 0.35, 0.15);
    for (const q of this.targets()) {
      if (!q.afloat || q.side === t.by.side || q.hp <= 0) continue;
      const c = Math.cos(q.heading), s = Math.sin(q.heading), dx = t.pos.x - q.pos.x, dy = t.pos.y - q.pos.y;
      if (Math.abs(dx * c + dy * s) > q.half[0] + 1.5 || Math.abs(-dx * s + dy * c) > q.half[1] + 1.5) continue;
      this.effects.explosion(t.pos, 20, true);
      this.strike(q, t.by, t.pos);
      return false;
    }
    const ground = this.depth(t.pos.x, t.pos.y);
    if (ground !== null && ground > 0.8) return this.burst(t);
    return t.left > 0;
  }
  private burst(t: Torpedo): boolean {
    this.effects.explosion(t.pos, 12, true);
    return false;
  }
}
