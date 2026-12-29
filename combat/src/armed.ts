// What ships and things on the ground have in common: guns that can be pointed, near and far versions, and burning.
import * as THREE from 'three';
import type { Mount } from './ships/kit';

export type ArmedMaterial = THREE.Material & { aim: THREE.Vector2[]; char: { value: number } };
export abstract class Armed extends THREE.Group {
  abstract readonly material: ArmedMaterial;
  abstract readonly mounts: Mount[];
  /** How burnt it is, 0..1. */
  char(k: number): void {
    this.material.char.value = k;
  }
  /** Where a gun fires from, in its frame. */
  muzzle(i: number, to: THREE.Vector3): THREE.Vector3 {
    const m = this.mounts[i], a = this.material.aim[i], w = m.rest + a.x, reach = m.long ?? 2.2, long = reach * Math.cos(a.y) + m.pin[0];
    return to.set(m.at[0] + Math.cos(w) * long, m.at[1] + Math.sin(w) * long, m.at[2] + m.pin[1] + reach * Math.sin(a.y));
  }
  /** Points gun `i`: to the left of where it rests, and up (radians), as far as it goes. */
  point(i: number, left: number, up: number): void {
    const m = this.mounts[i];
    if (m) this.material.aim[i].set(THREE.MathUtils.clamp(left, -m.arc, m.arc), THREE.MathUtils.clamp(up, -0.12, m.high));
  }
  /** Follows something with all its guns, as fast as they turn; `at` in its own frame, or null to go back to rest. */
  follow(at: THREE.Vector3 | null, dt: number): void {
    this.mounts.forEach((m, i) => {
      const a = this.material.aim[i], round = m.arc >= Math.PI;
      let left = 0, up = m.idle ?? 0;
      if (at) {
        const dx = at.x - m.at[0], dy = at.y - m.at[1];
        left = THREE.MathUtils.euclideanModulo(Math.atan2(dy, dx) - m.rest + Math.PI, Math.PI * 2) - Math.PI;
        up = Math.atan2(at.z - m.at[2] - m.pin[1], Math.hypot(dx, dy));
        // Behind its own bridge a gun can't fire: it waits looking out.
        if (Math.abs(left) > m.arc) { left = 0; up = m.idle ?? 0; }
      }
      const step = dt * (m.high > 1 ? 1.6 : 0.6);
      // The shorter way round, for those that turn without end.
      if (round) left = a.x + THREE.MathUtils.euclideanModulo(left - a.x + Math.PI, Math.PI * 2) - Math.PI;
      a.x += THREE.MathUtils.clamp(left - a.x, -step, step);
      a.y += THREE.MathUtils.clamp(THREE.MathUtils.clamp(up, 0, m.high) - a.y, -step, step);
    });
  }
}
