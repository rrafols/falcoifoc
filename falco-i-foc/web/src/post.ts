// The anti-aircraft battery the player can serve: four 105 mm guns in their pits round a platform with a
// machine gun. All of them point where the player looks; the shells burst by themselves near aircraft.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Effects } from './effects';
import type { Plane } from './plane';

/** Height of the player's eyes over the ground, m. */
export const EYE = 4.2;
export const SHELL = { speed: 850, reach: 4300, radius: 46, damage: 62 };
/** s between two shots of the battery with all its guns. */
const EVERY = 0.8, GUNS = 4;

interface Shell {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  /** s until it bursts anyway. */
  fuse: number;
  near: number;
}

const mat = (color: number) => new THREE.MeshLambertMaterial({ color });
const concrete = mat(0x8d877b), steel = mat(0x4c5348), dark = mat(0x24272a), wood = mat(0x7a6244), brass = mat(0xb08a3c);
const box = (l: number, w: number, h: number, x: number, y: number, z: number) => new THREE.BoxGeometry(l, w, h).translate(x, y, z);
/** A tube along x. */
const tube = (r0: number, r1: number, long: number, x: number, y = 0, z = 0) => new THREE.CylinderGeometry(r1, r0, long, 14).rotateZ(-Math.PI / 2).translate(x + long / 2, y, z);
const ring = (inner: number, outer: number, high: number, from = 0, to = Math.PI * 2) => {
  const s = new THREE.Shape();
  s.absarc(0, 0, outer, from, to, false);
  s.absarc(0, 0, inner, to, from, true);
  return new THREE.ExtrudeGeometry(s, { depth: high, bevelEnabled: false, curveSegments: 28 });
};
function mesh(m: THREE.Material, parts: THREE.BufferGeometry[]): THREE.Mesh {
  // Extruded and built-in shapes can only be merged without an index.
  const o = new THREE.Mesh(mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)))!, m);
  o.castShadow = o.receiveShadow = true;
  return o;
}

/** One gun in its pit. */
class Gun extends THREE.Group {
  private turn = new THREE.Group();
  private cradle = new THREE.Group();
  private barrel = new THREE.Group();
  private kick = 0;
  constructor(gap: number) {
    super();
    const open = 0.32; // rad, the way in
    this.add(mesh(concrete, [ring(3.5, 4.1, 1.15, gap + open, gap + Math.PI * 2 - open), new THREE.CylinderGeometry(4.1, 4.4, 6, 28).rotateX(Math.PI / 2).translate(0, 0, -2.85), new THREE.CylinderGeometry(1.1, 1.25, 0.35, 20).rotateX(Math.PI / 2).translate(0, 0, 0.3)]));
    // Shells against the wall.
    const shells: THREE.BufferGeometry[] = [], cases: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 9; i++) {
      const a = gap + Math.PI + (i - 4) * 0.075, x = Math.cos(a) * 3.2, y = Math.sin(a) * 3.2;
      cases.push(new THREE.CylinderGeometry(0.06, 0.07, 0.6, 8).rotateX(Math.PI / 2).translate(x, y, 0.45));
      shells.push(new THREE.CylinderGeometry(0.01, 0.055, 0.3, 8).rotateX(Math.PI / 2).translate(x, y, 0.9));
    }
    this.add(mesh(brass, cases), mesh(dark, shells), this.turn);
    this.turn.add(mesh(steel, [new THREE.CylinderGeometry(0.55, 0.75, 0.8, 18).rotateX(Math.PI / 2).translate(0, 0, 0.8), box(1.1, 0.14, 1.2, 0, 0.48, 1.6), box(1.1, 0.14, 1.2, 0, -0.48, 1.6), box(0.5, 0.5, 0.06, -0.9, 0.95, 0.9), box(0.5, 0.5, 0.06, -0.9, -0.95, 0.9), box(0.08, 0.5, 0.5, -1.15, 0.95, 1.15), box(0.08, 0.5, 0.5, -1.15, -0.95, 1.15)]));
    this.cradle.position.z = 2;
    this.cradle.add(mesh(steel, [box(2.4, 0.42, 0.34, 0.2, 0, -0.22), tube(0.1, 0.1, 1.9, 0.1, 0, 0.26), tube(0.07, 0.07, 1.4, 0.1, 0.22, 0.12)]));
    this.barrel.add(mesh(steel, [tube(0.2, 0.17, 1.7, -0.7), tube(0.14, 0.085, 3.4, 1), tube(0.11, 0.11, 0.2, 4.3)]), mesh(dark, [box(0.6, 0.46, 0.46, -0.9, 0, 0), tube(0.054, 0.054, 0.04, 4.48)]));
    this.cradle.add(this.barrel);
    this.turn.add(this.cradle);
  }
  /** Turns towards a direction, as fast as its crew can. */
  point(dir: THREE.Vector3, dt: number): void {
    const want = Math.atan2(dir.y, dir.x), off = THREE.MathUtils.euclideanModulo(want - this.turn.rotation.z + Math.PI, Math.PI * 2) - Math.PI, k = 1 - Math.exp(-dt * 9);
    this.turn.rotation.z += off * k;
    this.cradle.rotation.y += (-Math.max(-0.04, Math.asin(THREE.MathUtils.clamp(dir.z, -1, 1))) - this.cradle.rotation.y) * k;
    this.kick = Math.max(0, this.kick - dt * 2.2);
    this.barrel.position.x = -0.75 * this.kick * this.kick;
  }
  fire(): THREE.Vector3 {
    this.kick = 1;
    this.updateWorldMatrix(true, true);
    return this.barrel.localToWorld(new THREE.Vector3(4.7, 0, 0));
  }
}

/** The machine gun on its post, in front of the player's eyes. */
function machineGun(): THREE.Group {
  const o = new THREE.Group(), sight: THREE.BufferGeometry[] = [];
  for (const r of [0.09, 0.045]) sight.push(new THREE.TorusGeometry(r, 0.0035, 6, 28).rotateY(Math.PI / 2).translate(0.95, 0, 0));
  sight.push(box(0.006, 0.18, 0.004, 0.95, 0, 0), box(0.006, 0.004, 0.3, 0.95, 0, -0.06));
  o.add(
    mesh(dark, [box(0.8, 0.09, 0.15, 1, 0, -0.55), tube(0.045, 0.04, 0.5, 1.4, 0, -0.53), tube(0.022, 0.018, 0.8, 1.9, 0, -0.53), tube(0.03, 0.04, 0.09, 2.65, 0, -0.53), box(0.012, 0.012, 0.34, 0.95, 0, -0.27), ...sight]),
    mesh(steel, [box(0.34, 0.02, 0.2, 1.05, 0.09, -0.6), box(0.34, 0.02, 0.2, 1.05, -0.09, -0.6)]),
    mesh(brass, Array.from({ length: 6 }, (_, i) => box(0.012, 0.07, 0.012, 1 + i * 0.022, 0.12, -0.5))),
  );
  return o;
}

export class Post extends THREE.Group {
  private guns: Gun[] = [];
  private mine = machineGun();
  private pillar: THREE.Mesh;
  private shells: Shell[] = [];
  private wait = 0;
  private next = 0;
  private placed = false;
  /** Where the player stands. */
  readonly eye = new THREE.Vector3();

  constructor(
    private readonly at: readonly [number, number], private readonly ground: (x: number, y: number) => number | null, private readonly effects: Effects,
    private readonly burst: (at: THREE.Vector3) => void, private readonly sound: (at: THREE.Vector3) => void,
  ) {
    super();
    for (let i = 0; i < GUNS; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2, g = new Gun(Math.PI);
      g.position.set(at[0] + Math.cos(a) * 13.5, at[1] + Math.sin(a) * 13.5, 0);
      g.rotation.z = a;
      this.guns.push(g);
    }
    this.pillar = mesh(concrete, [new THREE.CylinderGeometry(2.1, 2.3, 8, 24).rotateX(Math.PI / 2).translate(0, 0, -4), ring(1.9, 2.1, 0.55)]);
    const stand = mesh(wood, [box(0.7, 0.45, 0.4, -1.2, 0.9, 0.2), box(0.7, 0.45, 0.4, -1.25, -0.8, 0.2), box(0.6, 0.4, 0.35, -1.15, 0.85, 0.58)]);
    this.pillar.add(stand);
    this.add(...this.guns, this.pillar, this.mine);
    this.settle(1);
  }

  /** On the ground, which sharpens as it loads. */
  private settle(k: number): void {
    const g = this.ground(...this.at);
    if (g === null) return;
    if (!this.placed) k = 1;
    this.placed = true;
    this.eye.set(this.at[0], this.at[1], this.eye.z + (g + EYE - this.eye.z) * k);
    this.pillar.position.set(this.at[0], this.at[1], this.eye.z - 1.65);
    for (const gun of this.guns) {
      // The four pits level with the hilltop, or nearly.
      const z = THREE.MathUtils.clamp(this.ground(gun.position.x, gun.position.y) ?? g, g - 3, g + 0.6) - 0.1;
      gun.position.z += (z - gun.position.z) * k;
    }
  }

  /** `left`: guns that still work. `aim` = null: nobody at the guns. */
  step(dt: number, aim: THREE.Vector3 | null, heavy: THREE.Vector3 | null, left: number, haste: number, enemies: readonly Plane[], radius: number): void {
    this.settle(1 - Math.exp(-dt * 2));
    this.mine.visible = !!aim;
    if (aim) {
      this.mine.position.copy(this.eye);
      this.mine.quaternion.setFromEuler(new THREE.Euler(0, -Math.asin(THREE.MathUtils.clamp(aim.z, -1, 1)), Math.atan2(aim.y, aim.x), 'ZYX'));
      for (const g of this.guns) g.point(aim, dt);
    }
    this.wait = Math.max(0, this.wait - dt);
    if (heavy && !this.wait) this.fire(heavy, left, haste, enemies);
    for (const s of this.shells) this.fly(s, dt, enemies, radius);
    this.shells = this.shells.filter((s) => s.fuse > 0);
  }
  /** 1 = the next shot is ready. */
  loaded(left: number, haste: number): number {
    return 1 - this.wait / this.pause(left, haste);
  }
  private pause(left: number, haste: number): number {
    return (EVERY + 0.13 * Math.max(0, GUNS - left)) / haste;
  }
  private fire(dir: THREE.Vector3, left: number, haste: number, enemies: readonly Plane[]): void {
    this.wait = this.pause(left, haste);
    const from = this.guns[this.next++ % GUNS].fire(), vel = dir.clone().multiplyScalar(SHELL.speed);
    // Set to burst at the distance of whoever is ahead.
    let far = SHELL.reach, best = 0.985;
    for (const p of enemies) {
      const to = p.pos.clone().sub(this.eye), d = to.length(), k = to.dot(dir) / d;
      if (k > best) [best, far] = [k, Math.min(SHELL.reach, d * 1.12 + 120)];
    }
    this.shells.push({ pos: from.clone(), vel, fuse: far / SHELL.speed, near: Infinity });
    this.effects.puff(from, null, { size: 1.5, grow: 9, life: 0.08, color: [1, 0.85, 0.5], alpha: 0.95 }, 0.2, 0);
    // Little smoke, or there would be nothing to see after a few shots.
    for (let i = 0; i < 4; i++) this.effects.puff(from.clone().addScaledVector(dir, i * 0.6), dir.clone().multiplyScalar(12 - i), { size: 0.5, grow: 1.6, life: 0.7, color: [0.72, 0.69, 0.64], alpha: 0.2, drag: 2.4 }, 0.3, 1.2);
    this.sound(from);
  }
  private fly(s: Shell, dt: number, enemies: readonly Plane[], radius: number): void {
    s.fuse -= dt;
    s.vel.z -= 9.81 * dt;
    s.pos.addScaledVector(s.vel, dt);
    this.effects.puff(s.pos, null, { size: 1.1, grow: -2, life: 0.12, color: [1, 0.78, 0.4], alpha: 0.95 });
    let near = Infinity;
    for (const p of enemies) if (p.alive) near = Math.min(near, p.pos.distanceTo(s.pos));
    const g = this.ground(s.pos.x, s.pos.y);
    // As close as it is going to get, or on the ground.
    if ((near < radius && near > s.near) || near < radius * 0.22 || (g !== null && s.pos.z < g)) s.fuse = 0;
    s.near = near;
    if (s.fuse <= 0) this.burst(s.pos);
  }

  dispose(): void {
    this.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
}
