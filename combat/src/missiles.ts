// Homing missiles: they chase the aircraft they were fired at and explode next to it.
import * as THREE from 'three';
import type { Effects } from './effects';
import type { Plane } from './plane';

/** What a missile can chase: aircraft, and things on the ground. */
export interface Prey {
  readonly alive: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  quat: THREE.Quaternion;
  spec: { length: number };
}

interface Missile {
  pos: THREE.Vector3;
  dir: THREE.Vector3;
  speed: number;
  life: number;
  /** null: a rocket from the ground, which turns less and is slower. */
  by: Plane | null;
  target: Prey | null;
  /** A particular part of the target (body frame) and its radius. */
  part: { at: THREE.Vector3; radius: number } | null;
  mesh: THREE.Object3D;
}

const TOP_SPEED = 330, TURN = 2.6; // m/s, rad/s
const FUSE = 7; // m
/** Rockets from the ground: whoever turns hard shakes them off. */
const ROCKET = { speed: 215, turn: 0.85, life: 9 };
const X = new THREE.Vector3(1, 0, 0), want = new THREE.Vector3(), goal = new THREE.Vector3(), axis = new THREE.Vector3(), q = new THREE.Quaternion();

const body = new THREE.CylinderGeometry(0.09, 0.09, 1.7, 14).rotateZ(-Math.PI / 2), nose = new THREE.ConeGeometry(0.09, 0.32, 14).rotateZ(-Math.PI / 2).translate(1.01, 0, 0);
const fins = new THREE.BoxGeometry(0.34, 0.62, 0.02).translate(-0.7, 0, 0);
const white = new THREE.MeshLambertMaterial({ color: 0xe6e4dc }), orange = new THREE.MeshLambertMaterial({ color: 0xd8571c });
const flame = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.9, 10).rotateZ(Math.PI / 2).translate(-1.3, 0, 0), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.6, 0.2) }));

function model(): THREE.Object3D {
  const g = new THREE.Group();
  g.add(new THREE.Mesh(body, white), new THREE.Mesh(nose, orange), new THREE.Mesh(fins, orange), new THREE.Mesh(fins, orange), flame.clone());
  g.children[3].rotation.x = Math.PI / 2;
  return g;
}

export class Missiles extends THREE.Group {
  readonly list: Missile[] = [];
  constructor(private effects: Effects, private ground: (x: number, y: number) => number | null, private strike: (p: Prey, by: Plane | null, dir: THREE.Vector3, at: THREE.Vector3) => void, private agility: () => number = () => 1, private landed: (at: THREE.Vector3, dir: THREE.Vector3) => void = () => {}) {
    super();
  }

  fire(by: Plane, target: Prey | null, part: Missile['part'] = null): void {
    const mesh = model(), side = this.list.length % 2 ? 1 : -1;
    const pos = by.pos.clone().addScaledVector(by.left, side * by.spec.span * 0.22).addScaledVector(by.up, -0.7).addScaledVector(by.fwd, 1);
    this.list.push({ pos, dir: by.fwd.clone(), speed: by.speed + 40, life: 6, by, target, part, mesh });
    this.add(mesh);
  }

  /** From a launcher on the ground. */
  launch(from: THREE.Vector3, dir: THREE.Vector3, target: Prey): void {
    const mesh = model();
    mesh.scale.setScalar(1.8);
    this.list.push({ pos: from.clone(), dir: dir.clone().normalize(), speed: 60, life: ROCKET.life, by: null, target, part: null, mesh });
    this.add(mesh);
  }
  /** m to the nearest rocket from the ground that is after someone. */
  after(p: Prey): number {
    return this.list.reduce((d, m) => (!m.by && m.target === p ? Math.min(d, m.pos.distanceTo(p.pos)) : d), Infinity);
  }

  step(dt: number): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const m = this.list[i];
      m.life -= dt;
      m.speed = Math.min(m.by ? TOP_SPEED : ROCKET.speed, m.speed + (m.by ? 220 : 110) * dt);
      const t = m.target;
      let near = Infinity;
      if (t?.alive) {
        goal.copy(t.pos);
        if (m.part) goal.add(want.copy(m.part.at).applyQuaternion(t.quat));
        near = goal.distanceTo(m.pos);
        want.copy(goal).addScaledVector(t.vel, near / m.speed).sub(m.pos).normalize();
        const angle = m.dir.angleTo(want);
        // It loses sight of what is no longer ahead.
        if (!m.by && angle > 1.25 && m.life < ROCKET.life - 2) m.target = null;
        if (angle > 1e-3) m.dir.applyQuaternion(q.setFromAxisAngle(axis.copy(m.dir).cross(want).normalize(), Math.min(angle, (m.by ? TURN * this.agility() : ROCKET.turn) * dt)));
      }
      m.pos.addScaledVector(m.dir, m.speed * dt);
      m.mesh.position.copy(m.pos);
      m.mesh.quaternion.setFromUnitVectors(X, m.dir);
      for (let k = 0; k < 2; k++) {
        this.effects.puff(m.pos.clone().addScaledVector(m.dir, -1.5 - Math.random() * m.speed * dt), null, { size: 0.7, grow: 1.6, life: 1.5, color: [0.85, 0.85, 0.86], alpha: 0.5, drag: 1 }, 0.1, 0.5);
      }
      const hit = t?.alive && near < (m.part ? m.part.radius + 3 : FUSE + t.spec.length * 0.25) + m.speed * dt * 0.5;
      const g = this.ground(m.pos.x, m.pos.y);
      if (!hit && m.life > 0 && (g === null || m.pos.z > g)) continue;
      this.effects.explosion(m.pos, 6, false);
      if (hit) this.strike(t!, m.by, m.dir, m.pos);
      else if (g !== null && m.pos.z <= g) this.landed(m.pos, m.dir);
      this.remove(m.mesh);
      this.list.splice(i, 1);
    }
  }
}
