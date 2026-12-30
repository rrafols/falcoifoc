// The kill camera: slow motion round the aircraft whose fall ended the wave or the game. Only then: in
// the middle of a fight it would stop the action. Meanwhile the player's aircraft flies itself and
// nothing can happen to it (`shielded` in arcade.ts).
import * as THREE from 'three';
import type { Plane } from './plane';

const LONG = 3.2; // s, of the player's time
const AFTER = 1; // s left once the aircraft has hit the ground
const SKIP = 0.5; // s before a click can end it: the player is still firing
const at = new THREE.Vector3();

export class KillCam {
  /** How fast time passes meanwhile. */
  static readonly SLOW = 0.32;
  victim: Plane | null = null;
  private age = 0;
  private left = 0;
  private angle = 0;
  private focus = new THREE.Vector3();

  constructor(private surface: (x: number, y: number) => number | null) {}

  get active(): boolean {
    return !!this.victim;
  }

  start(victim: Plane, from: THREE.Vector3): void {
    this.victim = victim;
    this.age = 0;
    this.left = LONG;
    this.focus.copy(victim.pos);
    // From the player's side, or else from the first one that isn't inside a mountain.
    const first = Math.atan2(from.y - victim.pos.y, from.x - victim.pos.x) - 0.5;
    this.angle = first;
    for (let i = 0; i < 8; i++) {
      this.angle = first + i * 0.8;
      this.eye(at);
      const g = this.surface(at.x, at.y);
      if (g === null || g + 4 < at.z) break;
    }
  }

  private eye(out: THREE.Vector3): THREE.Vector3 {
    // Closer to the large ones, for their size, to see what has been done to them.
    const s = this.victim!.spec, long = Math.max(s.span, s.length), size = s.hull ? s.hull.half * 2.6 : Math.min(long * 1.9 + 6, long * 0.75 + 19), d = size * (1.25 - 0.1 * this.age);
    return out.set(Math.cos(this.angle) * d, Math.sin(this.angle) * d, size * 0.38).add(this.focus);
  }

  /** `dt` of the player's time. Tells whether it is over. */
  update(dt: number): boolean {
    const v = this.victim;
    if (!v) return true;
    this.age += dt;
    this.angle += dt * 0.32;
    if (v.state === 'gone') this.left = Math.min(this.left, AFTER);
    else this.focus.copy(v.pos);
    return (this.left -= dt) <= 0;
  }
  place(camera: THREE.PerspectiveCamera): void {
    this.eye(camera.position);
    const g = this.surface(camera.position.x, camera.position.y);
    if (g !== null) camera.position.z = Math.max(camera.position.z, g + 3);
    camera.up.set(0, 0, 1);
    camera.lookAt(this.focus);
    camera.near = 0.6;
  }
  get skippable(): boolean {
    return this.age > SKIP;
  }
  stop(): void {
    this.victim = null;
  }
}
