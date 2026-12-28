// Computer pilots. `steer` turns the wish "point that way" into stick movements; the player's mouse
// uses it too. Everything else decides which way to point.
import * as THREE from 'three';
import { BULLET_DRAG, G, type Plane } from './plane';
import type { World } from './world';

const UP = new THREE.Vector3(0, 0, 1);
const across = new THREE.Vector3(), aim = new THREE.Vector3(), rel = new THREE.Vector3(), tmp = new THREE.Vector3();

/**
 * Sets pitch, roll and yaw to bring the nose to a direction (unit vector): banks until the lift points
 * where the path must bend, then pulls. `limit` (0..1) is how much of the possible turn to use.
 */
export function steer(p: Plane, dir: THREE.Vector3, limit = 1, gain = 2.2): void {
  const c = p.controls;
  const ahead = THREE.MathUtils.clamp(p.fwd.dot(dir), -1, 1);
  const angle = Math.acos(ahead);
  across.copy(dir).addScaledVector(p.fwd, -ahead);
  if (across.lengthSq() < 1e-8) {
    if (ahead < 0) across.copy(p.up);
  } else across.normalize();
  // Lift wanted, in g: enough to turn at a rate proportional to the angle, plus holding against gravity.
  const turn = Math.min(angle * gain, 2) * (p.speed / G);
  across.multiplyScalar(Math.min(turn, p.spec.gMax * 1.5)).add(tmp.copy(UP).addScaledVector(p.fwd, -p.fwd.z));
  const ly = across.dot(p.left), lz = across.dot(p.up);
  // Small corrections downwards are pushed; big ones are rolled into.
  const roll = angle > 0.45 ? Math.atan2(-ly, lz) : Math.atan2(-ly, Math.max(lz, 0.45));
  c.roll = THREE.MathUtils.clamp((roll * 4.5) / p.spec.rollRate, -1, 1);
  const load = Math.abs(roll) > 1.1 ? Math.min(lz, 1) : lz;
  c.pitch = THREE.MathUtils.clamp(p.stickFor(THREE.MathUtils.clamp(load, -1.2, p.spec.gMax)), -1, limit);
  c.yaw = THREE.MathUtils.clamp(-p.left.dot(dir) * 3, -1, 1);
}

/** Where to aim to hit a moving target, as a point in space. */
export function leadPoint(p: Plane, target: { pos: THREE.Vector3; vel: THREE.Vector3 }, bulletSpeed: number, out: THREE.Vector3): THREE.Vector3 {
  // Realistic: slower and slower on the way.
  const drag = p.arcade?.real ? BULLET_DRAG : 0, fly = (d: number) => {
    const s = d / (bulletSpeed + p.speed);
    return drag ? -Math.log(Math.max(0.2, 1 - drag * s)) / drag : s;
  };
  let t = fly(p.pos.distanceTo(target.pos));
  for (let i = 0; i < (drag ? 3 : 2); i++) {
    out.copy(target.pos).addScaledVector(target.vel, t);
    t = fly(out.distanceTo(p.pos));
  }
  out.z += 0.5 * G * t * t;
  return out;
}

export type Role = 'bomber' | 'escort' | 'intercept' | 'strafe';

export interface Orders {
  role: Role;
  /** Bombers: the target. Strafers: the area to attack. Others: where to patrol. */
  goal: THREE.Vector3;
  /** Escorts: whom to stay with. */
  charge?: Plane[];
  leader?: Plane;
  /** Place in formation relative to the leader: back, left, up (m). */
  slot?: THREE.Vector3;
  altitude: number;
  /** Arcade bombers: level (none), a steep dive, or a boss, which comes back again and again. */
  attack?: 'dive' | 'boss';
  /** Bosses of quick fights: nothing to bomb, `goal` is only where they are going. */
  roam?: boolean;
  /** Arcade: out of fuel, going home. */
  leaving?: boolean;
  /** 0..1: aim, use of the aircraft, attention. */
  skill: number;
}

/** How far ahead pilots look for the ground, s: real aircraft need longer to climb over it. */
const NEAR = [0, 0.4, 0.8, 1.3, 2, 2.8, 3.8, 5], FAR = [...NEAR, 6.5, 8.5];

export class Pilot {
  private aimed: Plane | null = null;
  /** Keeps the count of who is after whom (World.countChasers) right between one step and the next. */
  get target(): Plane | null {
    return this.aimed;
  }
  set target(t: Plane | null) {
    if (t === this.aimed) return;
    if (this.aimed) this.aimed.chasers--;
    if (t) t.chasers++;
    this.aimed = t;
  }
  bombed = false;
  /** Dive bombers: on the way down. */
  diving = false;
  private awayUntil = 0;
  private nextDrop = 0;
  private think = Math.random() * 0.5;
  private groundAhead: number | null = null;
  /** Arcade: least climb angle that clears the ground ahead, and the way around it if too steep. */
  private climb = -Infinity;
  private around = 0;
  private evadeUntil = 0;
  private evadeDir = new THREE.Vector3();
  private extendUntil = 0;
  private wobble = Math.random() * 100;
  private strafeAt: THREE.Vector3 | null = null;
  /** Where it is going while there is nobody to attack, and until when. */
  private roamTo = new THREE.Vector3();
  private roamUntil = -1;

  constructor(readonly plane: Plane, readonly orders: Orders) {}

  /** Arcade: least slope (rise over run) that clears the ground ahead. */
  get slope(): number {
    return Math.tan(THREE.MathUtils.clamp(this.climb + 0.1, -1, 1.1));
  }
  /** Bosses flying away after an attack: far enough, the next one. */
  comeBack(): void {
    this.awayUntil = 0;
  }

  update(world: World, dt: number): void {
    const p = this.plane;
    p.controls.fire = false;
    p.controls.throttle = 1;
    this.think -= dt;
    if (this.think <= 0) {
      this.think = p.arcade ? 0.12 + Math.random() * 0.06 : 0.3 + Math.random() * 0.2;
      this.look(world);
    }
    if (p.arcade && (this.orders.leaving || this.orders.attack)) {
      this.flySpecial(world);
      world.keepIn(p);
      return;
    }
    if (this.orders.role === 'bomber') this.flyBomber(world);
    else if (world.time < this.evadeUntil) steer(p, this.evadeDir, 1);
    else if (this.target) this.attack(world);
    else if (this.orders.role === 'strafe' && this.strafe(world)) {
      /* attacking the ground */
    } else this.patrol(world);
    this.avoidGround();
    world.keepIn(p);
    if (p.arcade?.real && !p.arcade.aim) this.mind();
  }

  /** Realistic: no diving until the wings come off. */
  private mind(): void {
    const p = this.plane, { vne } = p.spec;
    if (p.speed > vne * 0.86) p.controls.throttle = 0;
    if (p.speed > vne * 0.92 && p.fwd.z < -0.08) {
      steer(p, rel.copy(p.fwd).setZ(0.05).normalize(), 0.9, 3);
      p.controls.fire = false;
    }
  }

  /** Several times a second: ground ahead, threats, targets. */
  private look(world: World): void {
    const p = this.plane, o = this.orders;
    if (p.arcade) this.scanGround(world);
    const t = Math.min(5, 350 / Math.max(p.speed, 40) + 1);
    const g0 = world.ground(p.pos.x, p.pos.y), g1 = world.ground(p.pos.x + p.vel.x * t, p.pos.y + p.vel.y * t);
    this.groundAhead = g0 === null && g1 === null ? null : Math.max(g0 ?? -1e4, g1 ?? -1e4);
    if (o.role === 'bomber') return;

    const enemies = world.enemiesOf(p.side);
    // Someone on my tail?
    for (const e of enemies) {
      if (p.arcade && world.time < this.evadeUntil + 5) break; // no dodging all the time
      if (!e.alive || e === p || !e.spec.guns.length) continue;
      rel.copy(p.pos).sub(e.pos);
      if (rel.lengthSq() > 420 * 420) continue;
      const d = rel.length();
      if (rel.dot(e.fwd) < d * 0.93 || p.fwd.dot(rel) < 0 || !world.knows(p, e)) continue;
      if (Math.random() > (0.35 + 0.6 * o.skill) * (p.arcade ? 0.3 : 1)) continue; // not noticed yet
      this.evadeUntil = world.time + 1.6 + Math.random() * 2;
      // Break across the attacker's path, with a bit of up or down; dive away if faster downhill.
      const side = Math.sign(rel.dot(p.left)) || 1;
      this.evadeDir.copy(p.left).multiplyScalar(-side).addScaledVector(p.fwd, 0.25);
      this.evadeDir.z = p.spec.id === 'bf109' ? -0.7 : (Math.random() - 0.35) * 0.8;
      this.evadeDir.normalize();
      break;
    }

    // Stay with the current target unless something is clearly better.
    if (this.target && (!this.target.alive || !world.knows(p, this.target))) this.target = null;
    let best = this.target, bestScore = this.target ? this.score(this.target, world) * 0.75 : Infinity;
    for (const e of enemies) {
      if (!e.alive || e === p || !world.knows(p, e)) continue;
      const s = this.score(e, world);
      if (s < bestScore) {
        best = e;
        bestScore = s;
      }
    }
    this.target = bestScore < Infinity ? best : null;
  }

  /** Lower is more attractive; Infinity = leave it alone. */
  private score(e: Plane, world: World): number {
    const p = this.plane, o = this.orders;
    if (p.ammo <= 0) return Infinity;
    const others = e.chasers - (this.target === e ? 1 : 0); // friends already after it
    if (p.arcade) {
      const w = world.worth(p, e, others);
      if (w !== null) return w;
    }
    const d = p.pos.distanceTo(e.pos);
    let s = d;
    const bomber = e.spec.guns.length === 0;
    if (o.role === 'intercept') s *= bomber ? 0.55 : 1;
    if (o.role === 'escort') {
      // Protect the charges: enemies near them first; don't be drawn far away.
      let near = d;
      for (const b of o.charge ?? []) if (b.alive) near = Math.min(near, b.pos.distanceTo(e.pos));
      if (near > 4500) return Infinity;
      s = d * 0.6 + near * 0.6;
    }
    if (o.role === 'strafe') {
      if (d > 700) return Infinity; // the job is on the ground
      s *= 1.5;
    } else if (d > 12000) return Infinity;
    // Spread out: each friend already on it makes it less interesting.
    s += others * (bomber ? 250 : 900);
    if (e === world.player) s *= 1.15; // no ganging up on the player
    return s;
  }

  private attack(world: World): void {
    const p = this.plane, t = this.target!, skill = this.orders.skill;
    const wait = world.waitingPlace(p);
    if (wait) {
      steer(p, aim.copy(wait).sub(p.pos).normalize(), 0.7, 2);
      return;
    }
    const gun = p.spec.guns[0];
    const d = p.pos.distanceTo(t.pos);
    // Too close: break off, then come back.
    if (world.time < this.extendUntil) {
      rel.copy(p.fwd);
      rel.z = 0.25;
      steer(p, rel.normalize(), 0.8);
      return;
    }
    const size = t.spec.span;
    if (d < (t.fixed ? 230 : 45 + size * 2.2) && p.vel.clone().sub(t.vel).dot(rel.copy(t.pos).sub(p.pos)) > 0) {
      this.extendUntil = world.time + 1.5 + Math.random() * 1.5;
      return;
    }
    leadPoint(p, t, gun.speed, aim);
    // Aiming error that wanders, larger for poor shots.
    this.wobble += 0.02;
    const real = !!p.arcade?.real, err = d * (0.004 + 0.017 * (1 - skill)) * (real ? 0.4 : 1); // realistic: nothing helps their bullets
    aim.x += Math.sin(this.wobble * 1.3 + p.id) * err;
    aim.y += Math.sin(this.wobble * 1.7 + p.id * 2) * err;
    aim.z += Math.sin(this.wobble * 2.1 + p.id * 3) * err;
    aim.sub(p.pos).normalize();
    // Out of energy in a climb: extend instead of stalling.
    if (p.speed < p.spec.vmax * (real ? 0.52 : 0.42) && aim.z > 0) aim.setZ(-0.12).normalize();
    // The 109 keeps its speed: no slow turning.
    const limit = p.spec.id === 'bf109' && p.speed < 75 ? 0.45 : 0.7 + 0.3 * skill;
    steer(p, aim, limit, 3);
    const off = Math.acos(THREE.MathUtils.clamp(p.fwd.dot(aim), -1, 1));
    // Arcade: easier to open fire, so that the battle around the player is a real one; bullets then stray (assist in arcade.ts).
    const loose = !!p.arcade && !p.arcade.real;
    if (d < (loose ? 450 : 380) && off < (loose ? 0.1 : (real ? 0.03 : 0.02) + (size * 0.35) / d)) p.controls.fire = !world.friendInLine(p, d) && world.mayFire(p);
    // Match speed behind a slower target.
    if (d < 260 && p.spec.id !== 'me163' && p.fwd.dot(t.fwd) > 0.6 && p.speed > t.speed * 1.12) p.controls.throttle = 0.25;
  }

  private strafe(world: World): boolean {
    const p = this.plane;
    const targets = world.targets.filter((t) => t.side !== p.side && t.hp > 0);
    if (!targets.length || p.ammo <= 0) return false;
    if (this.strafeAt && world.time < this.extendUntil) {
      // Pull out, away and up for the next pass.
      rel.copy(p.fwd).setZ(p.pos.z < this.orders.altitude ? 0.35 : 0).normalize();
      steer(p, rel, 0.9);
      return true;
    }
    const t = targets.reduce((a, b) => (this.rate(a.pos) < this.rate(b.pos) ? a : b));
    this.strafeAt = t.pos;
    const flat = Math.hypot(t.pos.x - p.pos.x, t.pos.y - p.pos.y), height = p.pos.z - t.pos.z;
    // Approach level, then dive at about 15-20°.
    if (flat > Math.max(500, height * 3.2)) aim.set(t.pos.x, t.pos.y, Math.max(p.pos.z, t.pos.z + 220));
    else aim.copy(t.pos).setZ(t.pos.z + 1);
    const d = aim.distanceTo(p.pos);
    aim.sub(p.pos).normalize();
    steer(p, aim, 0.8, 3);
    const off = Math.acos(THREE.MathUtils.clamp(p.fwd.dot(aim), -1, 1));
    if (aim.z < -0.06 && d < 520 && off < 0.035) p.controls.fire = true;
    if (p.bombs && aim.z < -0.06 && world.bombWouldHit(p, t.pos, 14)) world.dropBomb(p);
    if (d < 170 || (height < 45 && flat < 400)) this.extendUntil = world.time + 7 + Math.random() * 4;
    return true;
  }
  /** Prefers targets ahead and near. */
  private rate(pos: THREE.Vector3): number {
    rel.copy(pos).sub(this.plane.pos);
    const d = rel.length();
    return d * (1.6 - rel.dot(this.plane.fwd) / d) + ((pos.x * 7 + this.plane.id * 131) % 90);
  }

  /** Somewhere in the area, at a height of its own; half of the time near an enemy, to be at hand when there is room. */
  private roam(world: World, radius: number): THREE.Vector3 {
    const p = this.plane, o = this.orders;
    if (world.time > this.roamUntil || Math.hypot(this.roamTo.x - p.pos.x, this.roamTo.y - p.pos.y) < 450) {
      this.roamUntil = world.time + 18 + Math.random() * 16;
      const foes = Math.random() < 0.5 ? world.enemiesOf(p.side).filter((e) => e.alive && e !== p) : [], foe = foes[Math.floor(Math.random() * foes.length)];
      const a = Math.random() * Math.PI * 2, d = foe ? 500 + Math.random() * 900 : Math.sqrt(Math.random()) * radius;
      this.roamTo.copy(foe ? foe.pos : o.goal);
      this.roamTo.x += Math.cos(a) * d;
      this.roamTo.y += Math.sin(a) * d;
      // Never towards the edge.
      const x = this.roamTo.x - o.goal.x, y = this.roamTo.y - o.goal.y, k = Math.min(1, radius / Math.max(1, Math.hypot(x, y)));
      this.roamTo.set(o.goal.x + x * k, o.goal.y + y * k, o.altitude + (Math.random() - 0.4) * 500);
    }
    return this.roamTo;
  }

  private patrol(world: World): void {
    const p = this.plane, o = this.orders;
    const charge = o.charge?.find((b) => b.alive), search = world.searchPlace(p);
    if (search) {
      aim.copy(search);
      p.controls.throttle = 0.9;
    } else if (charge) {
      // Weave above and behind the bombers.
      const s = Math.sin(this.wobble * 0.5 + p.id), side = p.id % 2 ? 1 : -1;
      this.wobble += 0.004;
      aim.copy(charge.pos).addScaledVector(charge.vel, 6).addScaledVector(charge.left, side * 160 + s * 180);
      aim.z += 180 + (p.id % 3) * 50;
      p.controls.throttle = p.speed > charge.speed * 1.15 ? 0.45 : 1;
    } else if (o.leader?.alive && o.leader !== p && o.slot) {
      const l = o.leader;
      aim.copy(l.pos).addScaledVector(l.fwd, o.slot.x + 260).addScaledVector(l.left, o.slot.y);
      aim.z += o.slot.z;
      const behind = tmp.copy(l.pos).addScaledVector(l.fwd, o.slot.x).sub(p.pos).dot(l.fwd);
      p.controls.throttle = THREE.MathUtils.clamp(0.75 + behind * 0.01 + (l.speed - p.speed) * 0.05, 0.1, 1);
    } else if (world.roaming !== null) {
      aim.copy(this.roam(world, world.roaming));
      p.controls.throttle = 0.85;
    } else {
      // To the area, then circle it.
      rel.copy(o.goal).sub(p.pos).setZ(0);
      const d = rel.length();
      if (d < 2200) rel.set(-rel.y, rel.x, 0).addScaledVector(tmp.copy(o.goal).sub(p.pos).setZ(0), (d - 1500) / 1500);
      aim.copy(p.pos).addScaledVector(rel.normalize(), 1500).setZ(o.altitude);
      p.controls.throttle = 0.8;
    }
    steer(p, aim.sub(p.pos).normalize(), 0.5, 1.2);
  }

  /** Arcade: dive bombers, bosses and aircraft out of fuel point the nose directly, as the player does. */
  private flySpecial(world: World): void {
    const p = this.plane, o = this.orders, a = p.arcade!;
    a.aim ??= p.fwd.clone();
    const flat = rel.copy(o.goal).sub(p.pos).setZ(0).length(), height = p.pos.z - o.goal.z;
    /** Along `rel` (horizontal), towards an altitude, over the ground ahead. */
    const level = (altitude: number) => {
      rel.setZ(0).normalize();
      const rise = Math.max(THREE.MathUtils.clamp((altitude - p.pos.z) / 350, -0.25, 0.35), Math.min(1.1, this.climb));
      a.aim!.copy(rel).multiplyScalar(Math.cos(rise)).setZ(Math.sin(rise));
    };
    if (o.leaving) {
      rel.set(p.pos.x, p.pos.y, 0);
      if (rel.length() < 300) rel.copy(p.fwd);
      return level(p.pos.z - 60);
    }
    if (o.attack === 'boss') {
      const airship = !!p.spec.hull;
      if (world.time < this.awayUntil) {
        rel.copy(p.fwd);
        return level(o.altitude);
      }
      level(o.altitude);
      if (o.roam) return;
      if (airship) {
        // Bomb after bomb for as long as it is overhead.
        if (world.time > this.nextDrop && world.bombWouldHit(p, o.goal, 55)) {
          world.dropOne(p);
          this.nextDrop = world.time + 1.5;
        }
        if (flat < 25) this.awayUntil = world.time + 14;
      } else if (world.bombWouldHit(p, o.goal, 130)) {
        world.dropStick(p);
        this.awayUntil = world.time + 36;
      } else if (flat < 60) this.awayUntil = world.time + 36;
      return;
    }
    // Dive bomber.
    if (this.bombed) {
      this.diving = false;
      rel.copy(p.fwd);
      return level(o.goal.z + 420);
    }
    if (!this.diving) {
      if (flat < height * 0.45 + 90) this.diving = true;
      else return level(o.altitude);
    }
    if (flat > height + 250) {
      this.diving = false; // the target has gone and the next one is elsewhere
      return;
    }
    a.aim.copy(o.goal).sub(p.pos);
    a.aim.z += 14; // the bomb drops below the line of sight
    a.aim.normalize();
    if (height < 190 || (height < 280 && world.bombWouldHit(p, o.goal, 12))) {
      this.bombed = true;
      world.dropOne(p, 24);
    }
  }

  private flyBomber(world: World): void {
    const p = this.plane, o = this.orders;
    const lead = o.leader && o.leader !== p && o.leader.alive ? o.leader : null;
    if (lead && o.slot) {
      aim.copy(lead.pos).addScaledVector(lead.fwd, o.slot.x + 420).addScaledVector(lead.left, o.slot.y);
      aim.z += o.slot.z;
      const behind = tmp.copy(lead.pos).addScaledVector(lead.fwd, o.slot.x).sub(p.pos).dot(lead.fwd);
      p.controls.throttle = THREE.MathUtils.clamp(0.8 + behind * 0.008 + (lead.speed - p.speed) * 0.08, 0.2, 1);
    } else {
      rel.copy(o.goal).sub(p.pos).setZ(0);
      if (this.bombed || rel.length() < 60) rel.copy(p.fwd).setZ(0);
      aim.copy(p.pos).addScaledVector(rel.normalize(), 1500).setZ(o.altitude);
      p.controls.throttle = 0.85;
    }
    steer(p, aim.sub(p.pos).normalize(), 0.6, 0.8);
    if (!this.bombed) {
      const past = tmp.copy(o.goal).sub(p.pos).setZ(0).dot(p.fwd);
      if (world.bombWouldHit(p, o.goal, 130) || past < -200) {
        this.bombed = true;
        if (past > -200) world.dropStick(p);
      }
    }
  }

  /** Arcade: looks along the flight path, so ridges between here and there count too. */
  private scanGround(world: World): void {
    const p = this.plane, flat = Math.max(20, Math.hypot(p.vel.x, p.vel.y));
    this.climb = -Infinity;
    // Realistic: coming out of a dive takes height, more the faster and the steeper; and some time to react.
    const room = p.arcade?.real ? 55 + (p.vel.z < 0 ? ((p.speed * p.speed) / (4 * G)) * (1 - flat / Math.max(flat, p.speed)) - p.vel.z * 0.5 : 0) : 55;
    for (const t of p.arcade?.real ? FAR : NEAR) {
      const g = world.ground(p.pos.x + p.vel.x * t, p.pos.y + p.vel.y * t);
      if (g !== null) this.climb = Math.max(this.climb, Math.atan2(g + room - p.pos.z, Math.max(60, flat * t)));
    }
    if (p.arcade?.real) {
      // No valleys narrower than the turn at this speed: over what is ahead and to the sides within reach of it.
      const h = Math.atan2(p.vel.y, p.vel.x), wide = (2.4 * p.speed * p.speed) / (5 * G);
      for (const a of [-1.5, -0.75, 0, 0.75, 1.5]) for (const d of [wide * 0.5, wide]) {
        const g = world.ground(p.pos.x + Math.cos(h + a) * d, p.pos.y + Math.sin(h + a) * d);
        if (g !== null && g + 60 > p.pos.z) this.climb = Math.max(this.climb, Math.min(0.34, (g + 60 - p.pos.z) / 250));
      }
    }
    this.around = 0;
    if (this.climb < (p.arcade?.real ? 0.35 : 0.8)) return; // steeper than it can go on climbing: round it
    const h = Math.atan2(p.vel.y, p.vel.x);
    const side = (a: number) => Math.max(...[200, 450].map((d) => world.ground(p.pos.x + Math.cos(h + a) * d, p.pos.y + Math.sin(h + a) * d) ?? 0));
    this.around = side(1.2) < side(-1.2) ? 1.2 : -1.2;
  }

  private avoidGround(): void {
    const p = this.plane;
    if (p.arcade) {
      // Diving at a battery: down to where a pull-up is still easy.
      const t = this.target;
      if (t?.fixed && t.pos.distanceTo(p.pos) < 900 && t.pos.distanceTo(p.pos) > 230 && p.pos.z > t.pos.z + 45) return;
      if (Math.asin(THREE.MathUtils.clamp(p.fwd.z, -1, 1)) > this.climb) return;
      const h = Math.atan2(p.fwd.y, p.fwd.x) + this.around, up = Math.min(!p.physical ? 1.1 : this.around || p.speed < p.spec.vmax * 0.5 ? 0.35 : 0.9, this.climb + 0.2);
      steer(p, rel.set(Math.cos(h) * Math.cos(up), Math.sin(h) * Math.cos(up), Math.sin(up)), 1, 3.5);
      p.controls.fire = false;
      return;
    }
    if (this.groundAhead === null) return;
    const height = p.pos.z - this.groundAhead;
    const strafing = this.orders.role === 'strafe' && !this.target;
    const need = (strafing ? 25 : 70) + Math.max(0, -p.vel.z) * (strafing ? 2 : 3.2);
    if (height > need) return;
    rel.copy(p.fwd).setZ(0).normalize().setZ(0.45).normalize();
    steer(p, rel, 1, 3.5);
    p.controls.fire = false;
    this.think = Math.min(this.think, 0.15);
  }
}
