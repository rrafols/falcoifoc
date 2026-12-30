// Flight paths. A few places and times; between them the aircraft flies as smoothly as a heavy thing does, and leans
// into its turns as much as the turn asks for: the wings point where the lift has to go.
import * as THREE from 'three';

export type Point = [t: number, x: number, y: number, z: number];
export type Roll = [t: number, degrees: number];
interface Pose {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  fwd: THREE.Vector3;
  left: THREE.Vector3;
  up: THREE.Vector3;
  quat: THREE.Quaternion;
}
const G = 9.81;
const smooth = (k: number) => k * k * (3 - 2 * k);
/** Value between keys, easing. */
export function key(keys: readonly (readonly [number, number])[], t: number): number {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) return keys[i - 1][1] + (keys[i][1] - keys[i - 1][1]) * smooth((t - keys[i - 1][0]) / (keys[i][0] - keys[i - 1][0]));
  return keys[keys.length - 1][1];
}

export class Path {
  /** `roll`: turns round its own axis besides those of the path. `soft`: s over which corners are rounded. `free`: may fly on its back, for loops and barrel rolls. */
  constructor(private points: Point[], private roll: Roll[] = [[0, 0]], private soft = 0.45, private lean = 1, private free = false) {}

  /**
   * Position (`order` 0), velocity (1) or acceleration (2). Straight legs, where each corner is a change of velocity that
   * comes along a logistic curve: exact at every moment, so that nothing trembles.
   */
  private sum(t: number, order: 0 | 1 | 2, out: THREE.Vector3): THREE.Vector3 {
    const p = this.points, s = this.soft * 0.372, v = (i: number, k: 1 | 2 | 3) => (p[i + 1][k] - p[i][k]) / (p[i + 1][0] - p[i][0]);
    const start = order === 0 ? t - p[0][0] : order === 1 ? 1 : 0;
    out.set(v(0, 1) * start, v(0, 2) * start, v(0, 3) * start);
    if (order === 0) out.add(new THREE.Vector3(p[0][1], p[0][2], p[0][3]));
    for (let i = 1; i < p.length - 1; i++) {
      const x = (t - p[i][0]) / s, on = 1 / (1 + Math.exp(-x));
      const w = order === 0 ? s * (Math.max(x, 0) + Math.log1p(Math.exp(-Math.abs(x)))) : order === 1 ? on : (on * (1 - on)) / s;
      out.x += (v(i, 1) - v(i - 1, 1)) * w;
      out.y += (v(i, 2) - v(i - 1, 2)) * w;
      out.z += (v(i, 3) - v(i - 1, 3)) * w;
    }
    return out;
  }
  where(t: number, out = new THREE.Vector3()): THREE.Vector3 {
    return this.sum(t, 0, out);
  }
  at(t: number, p: Pose): void {
    this.sum(t, 0, p.pos);
    this.sum(t, 1, p.vel);
    p.fwd.copy(p.vel).normalize();
    const lift = this.sum(t, 2, new THREE.Vector3()).multiplyScalar(this.lean);
    // Into a dive the pilot pushes; without this limit it would flip onto its back.
    if (this.free) lift.z += G;
    else lift.z = G * (0.45 + Math.log1p(Math.exp((lift.z / G + 0.55) * 3)) / 3);
    lift.addScaledVector(p.fwd, -lift.dot(p.fwd)).normalize();
    p.left.copy(lift).cross(p.fwd).normalize();
    p.up.copy(p.fwd).cross(p.left);
    p.quat.setFromRotationMatrix(new THREE.Matrix4().makeBasis(p.fwd, p.left, p.up));
    p.quat.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), THREE.MathUtils.degToRad(key(this.roll, t))));
    p.left.set(0, 1, 0).applyQuaternion(p.quat);
    p.up.set(0, 0, 1).applyQuaternion(p.quat);
  }
}
