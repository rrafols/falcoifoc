// The last aircraft the player shot down, seen again. While the battle goes on, the last seconds of it are kept:
// where everything was thirty times a second, and every puff of smoke. Played back, the aircraft of the battle move to
// where they were; those that have since lost a wing, or are gone, are played by a new model.
import * as THREE from 'three';
import type { ArcadeWorld } from './arcade';
import type { Heard, Sound } from './audio';
import { Effects, type PuffLog } from './effects';
import { bulletHole, type Damage } from './damage';
import type { Plane } from './plane';
import type { ModelFactory, PlaneModel } from './planes/model';
import { Tracers } from './tracers';

const EVERY = 1 / 30; // s between frames
const BEFORE = 5, AFTER = 5; // s round the moment it goes down
const SMOKE = 4; // s before that, for the smoke already in the air
const NEAR = 2200; // m from the player
const PARTS = ['wingL', 'wingR', 'tipL', 'tipR', 'tail'] as const;
const GHOSTS = 8;
const SLOW = 0.35;

interface Prop {
  object: THREE.Object3D;
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
}
interface Frame {
  t: number;
  planes: Plane[];
  /** Of each: position, orientation, and which parts it has lost (bits). */
  poses: Float32Array;
  /** How many times each had been hit. */
  struck: Uint8Array;
  /** Of each: 1 it fires, 2 it boosts, 4 it flies. */
  doing: Uint8Array;
  /** Of each: position, velocity, life left, and what it is (1 a cannon's, 2 red). */
  bullets: Float32Array;
  /** Pieces that have come off, missiles and bombs. */
  props: Prop[];
}
interface Noise {
  t: number;
  kind: Sound;
  at: THREE.Vector3;
}
export interface Clip {
  frames: Frame[];
  puffs: PuffLog[];
  sounds: Noise[];
  victim: Plane;
  hero: Plane;
  /** When it went down. */
  kill: number;
}

const inside = (o: THREE.Object3D | null, root: THREE.Object3D): boolean => {
  for (; o; o = o.parent) if (o === root) return true;
  return false;
};
const lostBy = (p: Plane): number => PARTS.reduce((bits, part, i) => bits | (p.model.sections?.[part] && !inside(p.model.sections[part]!, p.model.root) ? 1 << i : 0), 0);

export class Recorder {
  private frames: Frame[] = [];
  private sounds: Noise[] = [];
  private time = 0;
  private since = 0;
  private kills = 0;
  private gone = new WeakSet<Plane>();
  private last: { victim: Plane; hero: Plane; kill: number } | null = null;
  private done: Clip | null = null;

  constructor(private effects: Effects) {
    effects.log = [];
  }

  reset(): void {
    this.frames = [];
    this.sounds = [];
    this.effects.log = [];
    this.time = this.since = this.kills = 0;
    this.effects.clock = 0;
    this.last = this.done = null;
  }

  heard(kind: Sound, at: THREE.Vector3): void {
    this.sounds.push({ t: this.time, kind, at: at.clone() });
  }

  /** After each step of the battle. */
  step(w: ArcadeWorld, dt: number): void {
    this.time += dt;
    this.effects.clock = this.time;
    const kills = w.playerKills, hero = w.player!;
    for (const p of w.planes) {
      if (p.alive || this.gone.has(p)) continue;
      this.gone.add(p);
      if (kills <= this.kills || p.lastHitBy !== hero || p === hero || (p.side === hero.side && !w.freeForAll)) continue;
      this.last = { victim: p, hero, kill: this.time };
      this.done = null;
    }
    this.kills = kills;
    if ((this.since += dt) >= EVERY - 1e-4) {
      this.since = 0;
      this.frames.push(this.look(w));
    }
    if (this.last && !this.done && this.time > this.last.kill + AFTER) this.done = this.cut();
    const old = this.time - BEFORE - AFTER - 1;
    while (this.frames.length && this.frames[0].t < old) this.frames.shift();
    while (this.sounds.length && this.sounds[0].t < old) this.sounds.shift();
    const { log } = this.effects;
    if (log && log.length > 4000 && log[1000].t < this.time - BEFORE - AFTER - SMOKE - 1) log.splice(0, 1000);
  }

  private look(w: ArcadeWorld): Frame {
    const at = w.player!.pos, planes = w.planes.filter((p) => p.state !== 'gone' && p.pos.distanceToSquared(at) < NEAR ** 2);
    const poses = new Float32Array(planes.length * 8), shots = w.tracers.list.filter((b) => b.tracer && b.pos.distanceToSquared(at) < NEAR ** 2).slice(0, 300), bullets = new Float32Array(shots.length * 8);
    planes.forEach((p, i) => {
      p.pos.toArray(poses, i * 8);
      p.quat.toArray(poses, i * 8 + 3);
      poses[i * 8 + 7] = lostBy(p);
    });
    shots.forEach((b, i) => {
      b.pos.toArray(bullets, i * 8);
      b.vel.toArray(bullets, i * 8 + 3);
      bullets[i * 8 + 6] = b.life;
      bullets[i * 8 + 7] = (b.damage >= 4 ? 1 : 0) + (b.by.side === 'nat' ? 2 : 0);
    });
    return { t: this.time, planes, poses, struck: Uint8Array.from(planes, (p) => p.strikes.length), doing: Uint8Array.from(planes, (p) => (p.alive && p.controls.fire && p.ammo > 0 && !p.arcade?.jammed && p.spec.guns.length ? 1 : 0) | (p.arcade?.boosting ? 2 : 0) | (p.alive ? 4 : 0)), bullets, props: w.props().map((object) => ({ object, pos: object.position.clone(), quat: object.quaternion.clone() })) };
  }

  private cut(): Clip {
    const { victim, hero, kill } = this.last!, from = kill - BEFORE;
    return { victim, hero, kill, frames: this.frames.filter((f) => f.t >= from && f.t <= kill + AFTER), sounds: this.sounds.filter((s) => s.t >= from && s.t <= kill + AFTER), puffs: (this.effects.log ?? []).filter((p) => p.t > from - SMOKE && p.t <= kill + AFTER) };
  }

  /** What there is of the last one, if there is enough of it. */
  get clip(): Clip | null {
    const c = this.done ?? (this.last && this.time > this.last.kill + 0.3 ? this.cut() : null);
    return c && c.frames.length > 20 ? c : null;
  }
}

/** The holes of the aircraft whose part a new model plays: the same hits, again. */
class Wounds {
  private done = 0;
  private marks = { holes: [] as Damage['holes'] };
  /** What the holes are made in: as much of an aircraft as that needs. */
  private body: Plane;
  constructor(private of: Plane, model: PlaneModel) {
    const { root } = model;
    this.body = { model, holder: root, pos: root.position, quat: root.quaternion, vel: new THREE.Vector3(), spec: of.spec, get up() { return new THREE.Vector3(0, 0, 1).applyQuaternion(root.quaternion); }, get fwd() { return new THREE.Vector3(1, 0, 0).applyQuaternion(root.quaternion); } } as unknown as Plane;
  }
  /** As it was after this many hits. */
  show(hits: number): void {
    if (hits < this.done) {
      for (const h of this.marks.holes.splice(0)) h.remove();
      this.done = 0;
    }
    const { quat } = this.body;
    for (; this.done < hits; this.done++) {
      const s = this.of.strikes[this.done];
      if (s) bulletHole(this.body, this.marks as Damage, s.at.clone().applyQuaternion(quat).add(this.body.pos), s.way.clone().applyQuaternion(quat), s.size, s.scorch);
    }
  }
  dispose(): void {
    for (const t of this.body.torn ?? []) t.dispose();
  }
}

const a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion(), r = new THREE.Quaternion();

/** On stage instead of the battle, until `dispose`. */
export class Replay extends THREE.Group {
  /** s from the start. */
  time = 0;
  readonly long: number;
  /** The aircraft going down, or where it fell. */
  readonly focus = new THREE.Vector3();
  private heroAt = new THREE.Vector3();
  private start: number;
  private effects: Effects;
  private tracers = new Tracers();
  private ghosts = new Map<Plane, PlaneModel>();
  private wounds = new Map<Plane, Wounds>();
  private before: { object: THREE.Object3D; visible: boolean; pos: THREE.Vector3; quat: THREE.Quaternion }[] = [];
  private borrowed: THREE.Object3D[] = [];
  private smokeTo = 0;
  private angle: number;
  private puffed = 0;
  /** For the ears: every aircraft, as it moves now. */
  readonly cast = new Map<Plane, Heard>();
  readonly onStage: Heard[] = [];

  constructor(private clip: Clip, world: ArcadeWorld, live: Effects, factory: (p: Plane) => ModelFactory | undefined, private surface: (x: number, y: number) => number | null, pixelHeight: () => number) {
    super();
    const { frames, victim } = clip;
    this.start = frames[0].t;
    this.long = frames[frames.length - 1].t - this.start;
    this.effects = new Effects(pixelHeight);
    this.effects.wind.copy(live.wind);
    this.effects.limit = live.limit;
    this.add(this.effects, this.tracers);
    // Everything of the battle leaves the stage.
    const keep = (object: THREE.Object3D) => {
      this.before.push({ object, visible: object.visible, pos: object.position.clone(), quat: object.quaternion.clone() });
      object.visible = false;
    };
    for (const o of [live, world.tracers]) keep(o);
    const props = new Set([...world.props(), ...frames.flatMap((f) => f.props.map((p) => p.object))]);
    for (const o of props) {
      keep(o);
      if (o.parent) continue;
      this.borrowed.push(o);
      this.add(o);
    }
    for (const p of world.planes) keep(p.holder);
    // Which of them can't play themselves?
    const cast = new Map<Plane, boolean>();
    for (const f of frames) f.planes.forEach((p, i) => cast.set(p, cast.get(p) || p === victim || p.state === 'gone' || !p.holder.parent || f.poses[i * 8 + 7] !== lostBy(p)));
    const at = victim.pos, need = [...cast].filter(([, n]) => n).map(([p]) => p).sort((m, n) => m.pos.distanceTo(at) - n.pos.distanceTo(at));
    for (const p of need.slice(0, GHOSTS)) {
      const model = factory(p)?.();
      if (!model) continue;
      this.ghosts.set(p, model);
      this.wounds.set(p, new Wounds(p, model));
      this.add(model.root);
    }
    // Round it, from a side without mountains.
    this.pose(clip.kill - this.start);
    const first = Math.atan2(this.heroAt.y - this.focus.y, this.heroAt.x - this.focus.x) - 0.7;
    this.angle = first;
    for (let i = 0; i < 8; i++) {
      this.angle = first + i * 0.8;
      this.round(a);
      const g = surface(a.x, a.y);
      if (g === null || g + 4 < a.z) break;
    }
    this.seek(0);
  }

  get over(): boolean {
    return this.time >= this.long;
  }
  /** Slow round the moment it goes down. */
  get pace(): number {
    return this.paceAt(this.time);
  }
  /** When it goes down, s from the start. */
  get kill(): number {
    return this.clip.kill - this.start;
  }
  get names(): { hero: string; victim: string } {
    return { hero: this.clip.hero.spec.nick, victim: this.clip.victim.spec.nick };
  }
  paceAt(time: number): number {
    const t = time - this.kill;
    return t > -0.5 && t < 1.6 ? SLOW : 0.85;
  }

  advance(dt: number, camera: THREE.PerspectiveCamera): void {
    this.seek(Math.min(this.long, this.time + dt), dt);
    this.smoke(camera);
  }

  /** What sounded after `from`, up to now. */
  noises(from: number): Noise[] {
    return this.clip.sounds.filter((s) => s.t - this.start > from && s.t - this.start <= this.time);
  }

  /** Everything as it was at this moment. `dt` turns the propellers. */
  seek(time: number, dt = 0): void {
    this.time = THREE.MathUtils.clamp(time, 0, this.long);
    this.pose(this.time, dt);
  }

  private pose(time: number, dt = 0): void {
    const { frames, victim, hero } = this.clip, t = this.start + time;
    let i = 0;
    for (let lo = 0, hi = frames.length - 1; lo <= hi; ) {
      const m = (lo + hi) >> 1;
      if (frames[m].t <= t) {
        i = m;
        lo = m + 1;
      } else hi = m - 1;
    }
    const f = frames[i], g = frames[Math.min(i + 1, frames.length - 1)], k = g === f ? 0 : THREE.MathUtils.clamp((t - f.t) / (g.t - f.t), 0, 1);
    for (const { object } of this.before) object.visible = false;
    for (const m of this.ghosts.values()) m.root.visible = false;
    this.onStage.length = 0;
    f.planes.forEach((p, n) => {
      const ghost = this.ghosts.get(p);
      a.fromArray(f.poses, n * 8);
      q.fromArray(f.poses, n * 8 + 3);
      const j = g.planes[n] === p ? n : g.planes.indexOf(p);
      const act = this.act(p), does = f.doing[n];
      if (j >= 0 && g !== f) act.vel.fromArray(g.poses, j * 8).sub(a).divideScalar(g.t - f.t);
      act.alive = !!(does & 4);
      act.state = act.alive ? 'flying' : 'falling';
      act.controls.fire = !!(does & 1);
      act.controls.throttle = does & 2 ? 1.3 : 0.85;
      this.onStage.push(act);
      if (j >= 0) {
        a.lerp(b.fromArray(g.poses, j * 8), k);
        q.slerp(r.fromArray(g.poses, j * 8 + 3), k);
      }
      act.pos.copy(a);
      if (p === victim) this.focus.copy(a);
      if (p === hero) this.heroAt.copy(a);
      if (!ghost && (p.state === 'gone' || !p.holder.parent)) return;
      const o = ghost ? ghost.root : p.holder, model = ghost ?? p.model;
      o.visible = true;
      o.position.copy(a);
      o.quaternion.copy(q);
      this.wounds.get(p)?.show(f.struck[n]);
      if (ghost) PARTS.forEach((part, bit) => {
        const s = ghost.sections?.[part];
        if (s) s.visible = !(f.poses[n * 8 + 7] & (1 << bit));
      });
      model.animate({ dt, throttle: p === victim && t > this.clip.kill ? 0.15 : 0.8, pitch: 0, roll: 0, yaw: 0 });
    });
    if (!f.planes.includes(victim)) this.lastSeen(i);
    for (const p of f.props) {
      const next = g.props.find((o) => o.object === p.object);
      p.object.visible = true;
      p.object.position.copy(p.pos);
      p.object.quaternion.copy(p.quat);
      if (next) {
        p.object.position.lerp(next.pos, k);
        p.object.quaternion.slerp(next.quat, k);
      }
    }
    const { list } = this.tracers, dtShot = t - f.t;
    list.length = 0;
    for (let n = 0; n < f.bullets.length; n += 8) {
      const kind = f.bullets[n + 7], vel = new THREE.Vector3().fromArray(f.bullets, n + 3), pos = new THREE.Vector3().fromArray(f.bullets, n).addScaledVector(vel, dtShot);
      list.push({ pos, prev: pos, vel, life: f.bullets[n + 6] - dtShot, damage: kind & 1 ? 4 : 1, by: { arcade: true, side: kind & 2 ? 'nat' : 'rep' } as unknown as Plane, tracer: true, ground: Infinity });
    }
  }

  private act(p: Plane): Heard {
    let act = this.cast.get(p);
    if (!act) {
      act = { spec: p.spec, side: p.side, pos: new THREE.Vector3(), vel: new THREE.Vector3(), get speed() { return this.vel.length(); }, alive: true, state: 'flying', ammo: 1, load: 1, damage: 0, controls: { throttle: 0.85, fire: false }, arcade: null };
      this.cast.set(p, act);
    }
    return act;
  }
  /** Where it was when it hit the ground. */
  private lastSeen(i: number): void {
    const { frames, victim } = this.clip;
    for (; i >= 0; i--) {
      const n = frames[i].planes.indexOf(victim);
      if (n >= 0) return void this.focus.fromArray(frames[i].poses, n * 8);
    }
  }

  /** The smoke is worked out again from the puffs; going back in time, from the beginning. */
  smoke(camera: THREE.PerspectiveCamera): void {
    const { puffs } = this.clip, { effects } = this;
    if (this.time < this.smokeTo || !this.puffed) {
      effects.reset();
      this.puffed = 0;
      this.smokeTo = -SMOKE;
    }
    // Close to each other, one small step; after a jump, larger ones.
    while (this.smokeTo < this.time - 1e-6) {
      const step = Math.min(this.time - this.smokeTo, 1 / 20);
      this.smokeTo += step;
      while (this.puffed < puffs.length && puffs[this.puffed].t - this.start <= this.smokeTo) effects.again(puffs[this.puffed++]);
      effects.update(step, camera);
    }
    effects.update(0, camera);
  }
  draw(camera: THREE.Camera): void {
    this.tracers.draw(camera);
  }

  private round(out: THREE.Vector3): void {
    const s = this.clip.victim.spec, size = s.hull ? s.hull.half * 2.6 : Math.max(s.span, s.length) * 1.7 + 7;
    out.set(Math.cos(this.angle) * size, Math.sin(this.angle) * size, size * 0.34).add(this.focus);
  }

  /** The camera of the film: over the player's shoulder, then round the aircraft that falls. Gives its field of view. */
  film(camera: THREE.PerspectiveCamera, dt: number): number {
    const t = this.time + this.start - this.clip.kill;
    this.angle += dt * 0.25;
    camera.up.set(0, 0, 1);
    a.copy(this.focus).sub(this.heroAt);
    const far = a.length(), long = this.clip.hero.spec.length;
    let fov = 46;
    if (t < -0.7 && far > 12) {
      a.divideScalar(far);
      camera.position.copy(this.heroAt).addScaledVector(a, -long * 2.4).addScaledVector(b.set(-a.y, a.x, 0).normalize(), long * 0.4);
      camera.position.z += long * 0.5;
      fov = THREE.MathUtils.clamp(60 - far * 0.05, 34, 56);
      a.multiplyScalar(Math.min(far, 60)).add(this.heroAt);
    } else {
      this.round(camera.position);
      a.copy(this.focus);
    }
    const g = this.surface(camera.position.x, camera.position.y);
    if (g !== null) camera.position.z = Math.max(camera.position.z, g + 3);
    camera.lookAt(a);
    return fov;
  }

  /** The battle comes back as it was. */
  dispose(): void {
    for (const o of this.borrowed) this.remove(o);
    for (const { object, visible, pos, quat } of this.before) {
      object.visible = visible;
      object.position.copy(pos);
      object.quaternion.copy(quat);
    }
    this.removeFromParent();
    for (const w of this.wounds.values()) w.dispose();
    for (const o of [this.effects, this.tracers]) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
    this.tracers.dispose();
  }
}
