// Hide and hunt: enemies only know where the player is while they can see them. Clouds, hills, the sun
// behind and the ground below hide; whoever loses sight looks around the place where the player was last seen.
import * as THREE from 'three';
import type { Clouds } from './clouds';
import type { Plane } from './plane';
import { SUN_DIR, uAtm } from './sky';

const LOOK = 0.2; // s between one look and the next
const NOTICE = 0.6; // s in sight before a pilot who had lost the player finds them again
const ARRIVAL = 7; // s that those who have just come know the way
const REPORT = 25; // s with nobody seeing the player until someone on the ground tells them roughly where
const GLARE = Math.cos(THREE.MathUtils.degToRad(9));
const SURPRISE = 6; // s to shoot down whoever hadn't noticed

interface Mind {
  next: number;
  /** Until when it goes on knowing where the player is, and since when it has them in sight again (-1 = it hasn't). */
  until: number;
  since: number;
  skill: number;
  /** It was hit without having noticed, at this time. */
  surprised: number;
}
export interface Surroundings {
  time: number;
  clouds: Clouds;
  /** How far aircraft can be made out, m. */
  sight: number;
  dark: boolean;
  /** The player leaves a vapour trail. */
  trailing: boolean;
  ground(x: number, y: number): number | null;
}

const to = new THREE.Vector3(), at = new THREE.Vector3();

/** Something of the ground between two points. */
export function hillBetween(a: THREE.Vector3, b: THREE.Vector3, ground: (x: number, y: number) => number | null): boolean {
  const n = Math.min(14, Math.ceil(a.distanceTo(b) / 120));
  for (let i = 1; i < n; i++) {
    at.lerpVectors(a, b, i / n);
    const g = ground(at.x, at.y);
    if (g !== null && g > at.z + 4) return true;
  }
  return false;
}

export class Stalk {
  private minds = new Map<Plane, Mind>();
  private last = new THREE.Vector3();
  private lastVel = new THREE.Vector3();
  private lastAt = -Infinity;
  /** `seen`: someone knows where the player is; `hidden`: there are enemies, and none does; null: nobody to hide from. */
  state: 'seen' | 'hidden' | null = null;
  /** How many know. */
  watching = 0;

  /** Can this pilot make out the player right now? */
  private sees(p: Plane, me: Plane, w: Surroundings, knows: boolean): boolean {
    to.copy(me.pos).sub(p.pos);
    const d = to.length();
    if (d < 90) return true;
    to.divideScalar(d);
    // A white line across the sky: neither far away nor against the sun does it go unnoticed, but in a cloud it does.
    if (w.trailing && d < w.sight * 1.5) return !w.clouds.between(p.pos, me.pos) && !hillBetween(p.pos, me.pos, w.ground);
    // Nobody watches their own tail all the time.
    if (!knows && d > 220 && to.dot(p.fwd) < -0.35) return false;
    // At night the flashes of the guns give one away.
    if (d > w.sight * (w.dark && me.controls.fire ? 1.6 : 1)) return false;
    // The sun behind; the moon doesn't blind anyone.
    if (!w.dark && d > 300 && uAtm.value[7] > 0.3 && to.dot(SUN_DIR) > GLARE) return false;
    // Close to the ground, and seen from above, an aircraft melts into the land.
    if (d > 750 && to.z < -0.12) {
      const g = w.ground(me.pos.x, me.pos.y);
      if (g !== null && me.pos.z - g < 60) return false;
    }
    return !(d > 130 && w.clouds.between(p.pos, me.pos)) && !hillBetween(p.pos, me.pos, w.ground);
  }

  /** `hunters`: enemies who could go after the player, with their skill. */
  step(me: Plane, hunters: Iterable<[Plane, number]>, w: Surroundings): void {
    let count = 0;
    this.watching = 0;
    const now = new Set<Plane>();
    for (const [p, skill] of hunters) {
      count++;
      now.add(p);
      let m = this.minds.get(p);
      if (!m) {
        this.minds.set(p, (m = { next: w.time + Math.random() * LOOK, until: w.time + ARRIVAL, since: -1, skill, surprised: -Infinity }));
        if (this.lastAt === -Infinity) this.mark(me, w.time);
      }
      if (w.time >= m.next) {
        m.next = w.time + LOOK;
        const knows = w.time < m.until;
        if (this.sees(p, me, w, knows)) {
          if (m.since < 0) m.since = w.time;
          if (knows || w.time - m.since >= NOTICE * (1.5 - m.skill)) {
            // Better pilots guess for longer where an aircraft that has vanished must be.
            m.until = Math.max(m.until, w.time + 1.2 + 2 * m.skill);
            this.mark(me, w.time);
          }
        } else m.since = -1;
      }
      if (w.time < m.until) this.watching++;
    }
    for (const p of this.minds.keys()) if (!now.has(p)) this.minds.delete(p);
    if (count && !this.watching && w.time - this.lastAt > REPORT) {
      this.mark(me, w.time);
      this.last.x += (Math.random() - 0.5) * 700;
      this.last.y += (Math.random() - 0.5) * 700;
      this.lastVel.set(0, 0, 0);
    }
    this.state = !count ? null : this.watching ? 'seen' : 'hidden';
  }
  private mark(me: Plane, time: number): void {
    this.last.copy(me.pos);
    this.lastVel.copy(me.vel);
    this.lastAt = time;
  }

  knows(p: Plane, time: number): boolean {
    const m = this.minds.get(p);
    return !m || time < m.until;
  }
  /** The player has hit it: now it knows. */
  struck(p: Plane, me: Plane, time: number): void {
    const m = this.minds.get(p);
    if (!m) return;
    if (time >= m.until) m.surprised = time;
    m.until = Math.max(m.until, time + 4);
    this.mark(me, time);
  }
  /** It never saw the player coming. */
  ambushed(p: Plane, time: number): boolean {
    const m = this.minds.get(p);
    return !!m && time - m.surprised < SURPRISE;
  }
  /** Where to look: wider and wider circles round the last place, moved on a little the way the player was going. */
  place(p: Plane, time: number, out: THREE.Vector3): THREE.Vector3 {
    const since = Math.max(0, time - this.lastAt), a = p.id * 2.4 + time * 0.22, r = Math.min(1100, 150 + since * 55);
    out.copy(this.last).addScaledVector(this.lastVel, Math.min(since, 4));
    out.x += Math.cos(a) * r;
    out.y += Math.sin(a) * r;
    out.z += ((p.id % 5) - 1) * 70;
    return out;
  }
  /** Another aircraft, or none: it all starts again. */
  reset(): void {
    this.minds.clear();
    this.lastAt = -Infinity;
    this.state = null;
    this.watching = 0;
  }
}
