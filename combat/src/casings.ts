// Empty cartridge cases: they fall out of the wings while the guns fire, glint in the sun and stay behind.
import * as THREE from 'three';
import { lite } from './device';
import { MATERIALS } from './planes/coded';

const MOST = lite ? 60 : 260, LIFE = 1.8; // s
/** Seen only from near, m. */
export const CASES_TO = 160;
interface Case {
  at: THREE.Vector3;
  vel: THREE.Vector3;
  axis: THREE.Vector3;
  turn: number;
  rate: number;
  age: number;
}
const q = new THREE.Quaternion(), m = new THREE.Matrix4(), one = new THREE.Vector3();

export class Casings extends THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  private list: Case[] = [];
  private shots = 0;
  constructor() {
    // A little larger than life, or nobody would see them.
    const shape = [[0, 0.013], [0.012, 0.013], [0.016, 0.0105], [0.075, 0.0105], [0.088, 0.007], [0.105, 0.007]].map(([x, r]) => new THREE.Vector2(r * 1.7, (x - 0.05) * 1.5));
    super(new THREE.LatheGeometry([new THREE.Vector2(0, -0.075), ...shape], 8), new THREE.MeshStandardMaterial({ color: 0xd9a441, metalness: 0.95, roughness: 0.28, side: THREE.DoubleSide, envMap: (MATERIALS.metal as THREE.MeshStandardMaterial).envMap, envMapIntensity: 1.3 }), MOST);
    this.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.frustumCulled = false;
    this.count = 0;
  }
  /** One gun has fired. `at`: its muzzle; axes of the aircraft. */
  eject(at: THREE.Vector3, vel: THREE.Vector3, fwd: THREE.Vector3, left: THREE.Vector3, up: THREE.Vector3): void {
    if (lite && this.shots++ % 2) return;
    const r = () => (Math.random() - 0.5) * 2;
    const c: Case = {
      at: at.clone().addScaledVector(fwd, -0.9 + 0.1 * r()).addScaledVector(up, -0.28).addScaledVector(left, 0.05 * r()),
      vel: vel.clone().addScaledVector(up, -3.4 + 0.9 * r()).addScaledVector(left, 0.9 * r()).addScaledVector(fwd, -1.5 + r()),
      axis: new THREE.Vector3(r(), r(), r() + 0.01).normalize(), turn: Math.random() * 6, rate: 14 + 16 * Math.random(), age: 0,
    };
    if (this.list.length >= MOST) this.list.shift();
    this.list.push(c);
  }
  step(dt: number, air = 1): void {
    this.list = this.list.filter((c) => (c.age += dt) < LIFE);
    this.list.forEach((c, i) => {
      c.vel.multiplyScalar(Math.exp(-dt * 1.1 * air));
      c.vel.z -= 9.81 * dt;
      c.at.addScaledVector(c.vel, dt);
      c.turn += c.rate * dt;
      this.setMatrixAt(i, m.compose(c.at, q.setFromAxisAngle(c.axis, c.turn), one.setScalar(1)));
    });
    this.count = this.list.length;
    this.instanceMatrix.needsUpdate = true;
  }
  free(): void {
    this.geometry.dispose();
    this.material.dispose();
    this.dispose();
  }
}
