// An aircraft in flight: a point mass with real lift, drag, thrust and gravity, whose nose follows its
// path. Simple enough for dozens of aircraft, but energy matters: turning costs speed, diving gains it.
import * as THREE from 'three';
import { setWear, WORN } from './planes/coat';
import type { Torn } from './planes/torn';
import type { PlaneModel } from './planes/model';
import type { PlaneSpec, Side } from './planes/specs';

export const G = 9.81;
const RHO0 = 1.225;
const PROP_EFFICIENCY = 0.78;
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

export interface Controls {
  /** -1..1: nose up, roll right, nose right. */
  pitch: number;
  roll: number;
  yaw: number;
  throttle: number; // 0..1
  fire: boolean;
}

/** Extra state of aircraft that fly by the arcade rules. */
export interface ArcadeState {
  boost: number; // 0..1 left
  boosting: boolean;
  heat: number; // of the guns, 0..1
  jammed: boolean; // too hot to fire
  /** Mouse flight: the direction the nose goes to. Null = flown with the stick. */
  aim: THREE.Vector3 | null;
  /** What damage leaves of the engines and of the turning ability, 0..1. */
  power: number;
  agility: number;
  /** Lift lost on one side, -1..1: positive rolls right. */
  pull: number;
  shake: number;
  /** Gusts: how fast they roll, pitch and turn the aircraft, rad/s. */
  gust: THREE.Vector3;
  /** Realistic flight: the physics below instead of the arcade handling, except while `aim` flies it. */
  real: boolean;
  /** Realistic: the player has the stick, and can pull the wings past what they hold. */
  raw: boolean;
  /** Realistic: how far the wings have let go, 0..1. */
  stall: number;
  /** Realistic: what hard turns have done to the pilot, 0..1: from 0.5 the sight goes, at 1 the arms too. */
  strain: number;
}
/** Realistic: bullets lose this share of their speed per second. */
export const BULLET_DRAG = 0.55;
/** Realistic: how much power the engine gives above its maximum while the player asks for it. */
const EMERGENCY = 1.18;
export const newArcadeState = (): ArcadeState => ({ boost: 1, boosting: false, heat: 0, jammed: false, aim: null, power: 1, agility: 1, pull: 0, shake: 0, gust: new THREE.Vector3(), real: false, raw: false, stall: 0, strain: 0 });

let nextId = 1;
const tmpV = new THREE.Vector3(), tmpW = new THREE.Vector3(), tmpQ = new THREE.Quaternion();

/** Where a bullet hit, which way it flew as seen from the aircraft, and what mark it left. */
export interface Strike { at: THREE.Vector3; way: THREE.Vector3; size: number; scorch: boolean; /** Its hole has been made: not at once if it was far from the player. */ shown: boolean }

export class Plane {
  readonly id = nextId++;
  readonly pos = new THREE.Vector3();
  readonly quat = new THREE.Quaternion();
  readonly vel = new THREE.Vector3();
  /** Body axes in the world frame, updated every step. */
  readonly fwd = new THREE.Vector3(1, 0, 0);
  readonly left = new THREE.Vector3(0, 1, 0);
  readonly up = new THREE.Vector3(0, 0, 1);
  readonly controls: Controls = { pitch: 0, roll: 0, yaw: 0, throttle: 0.8, fire: false };
  readonly holder = new THREE.Group();
  speed = 70; // m/s
  load = 1; // g
  hp: number;
  ammo: number;
  bombs = 0;
  /** flying → falling (out of control, burning) → gone (crashed or left the battle). */
  state: 'flying' | 'falling' | 'gone' = 'flying';
  crashed = false;
  /** Doesn't move: the player at an anti-aircraft battery. */
  fixed = false;
  /** Computer pilots who have it as their target. */
  chasers = 0;
  /** Every hit that left a mark, in its own frame, for the replay. */
  readonly strikes: Strike[] = [];
  /** Has bullet holes, which are drawn one by one. */
  marked = false;
  /** Parts of its skin with holes in them. */
  torn?: Torn[];
  kills = 0;
  /** Who last damaged it, for crediting a crash. */
  lastHitBy: Plane | null = null;
  lastHitTime = -100;
  gunTimer = 0;
  turretTimer = Math.random();
  /** Set = arcade handling: no stalls, turns cost no speed. */
  arcade: ArcadeState | null = null;
  /** Gunners that have been hit, by number. */
  readonly silenced = new Set<number>();
  /** Which way it spins when falling, -1..1; 0 = either. */
  spin = 0;
  /** Arcade: how it falls. Without a wing it spins, without a tail it tumbles, otherwise it dives. */
  fall: 'dive' | 'spin' | 'tumble' = 'dive';
  private turning = new THREE.Vector3(); // mouse flight: angular velocity, world frame
  private rollRate = 0;
  private fallSpin = 0;
  private drop = 1; // the wing that goes first in a stall
  private readonly drag: number; // parasitic, per v² at sea level
  private readonly induced: number;

  constructor(readonly spec: PlaneSpec, readonly side: Side, readonly model: PlaneModel, readonly pilot: string) {
    this.hp = spec.hp;
    this.ammo = spec.ammo;
    this.holder.add(model.root);
    // Induced drag from the wing's area and aspect ratio; parasitic drag so that the top speed fits.
    const aspect = (spec.span * spec.span) / spec.area;
    this.induced = (2 * spec.mass * G * G) / (spec.area * RHO0 * Math.PI * 0.75 * aspect);
    const v = spec.vmax;
    this.drag = ((PROP_EFFICIENCY * spec.power) / (spec.mass * v) - this.induced / (v * v)) / (v * v);
  }

  get alive(): boolean {
    return this.state === 'flying';
  }
  get heading(): number {
    return (THREE.MathUtils.radToDeg(Math.atan2(this.fwd.x, this.fwd.y)) + 360) % 360;
  }
  /** Damage 0..1. */
  get damage(): number {
    return 1 - Math.max(0, this.hp) / this.spec.hp;
  }

  place(pos: THREE.Vector3, headingDeg: number, speed: number): void {
    this.pos.copy(pos);
    this.quat.setFromAxisAngle(Z, THREE.MathUtils.degToRad(90 - headingDeg));
    this.speed = speed;
    this.axes();
  }

  /** Turns the flight path at once (a bounce) and scales the speed. */
  deflect(dir: THREE.Vector3, keep: number): void {
    this.quat.premultiply(tmpQ.setFromUnitVectors(this.fwd, dir)).normalize();
    this.speed *= keep;
    this.axes();
  }

  private axes(): void {
    this.fwd.copy(X).applyQuaternion(this.quat);
    this.left.copy(Y).applyQuaternion(this.quat);
    this.up.copy(Z).applyQuaternion(this.quat);
    this.vel.copy(this.fwd).multiplyScalar(this.speed);
  }

  /** Flies by the laws of physics: the historical battles, and the realistic mode. */
  get physical(): boolean {
    return !this.arcade || (this.arcade.real && !this.arcade.aim);
  }
  /** Greatest load factor the wings can give at this speed and altitude. */
  get maxLift(): number {
    if (!this.physical && this.state !== 'falling') return this.spec.gMax * this.arcade!.agility;
    const q = 0.5 * RHO0 * Math.exp(-this.pos.z / 9500) * this.speed * this.speed;
    return ((q * this.spec.area * this.spec.clMax) / (this.spec.mass * G)) * (this.arcade?.agility ?? 1);
  }
  get stalling(): boolean {
    return this.physical && (this.maxLift < 1.05 || (this.arcade?.stall ?? 0) > 0.3);
  }
  /** Stick position for a load factor (g); a centred stick holds the flight path. */
  stickFor(load: number): number {
    const rest = Math.hypot(this.fwd.x, this.fwd.y);
    const top = Math.max(rest + 0.1, Math.min(this.spec.gMax, this.maxLift));
    return THREE.MathUtils.clamp(load >= rest ? (load - rest) / (top - rest) : (load - rest) / (rest + 2), -1, 1);
  }

  step(dt: number): void {
    if (this.state === 'gone' || this.fixed) return;
    const c = this.controls, s = this.spec;
    const rho = Math.exp(-this.pos.z / 9500);
    const falling = this.state === 'falling';
    if (falling) {
      // Out of control: engine dead, rolling into the ground.
      this.fallSpin += dt;
      c.pitch = -0.25;
      c.roll = this.spin || (this.id % 2 ? 0.55 : -0.55);
      c.yaw = 0;
      c.throttle = 0;
      c.fire = false;
    }
    if (falling && s.hull) return this.sink(dt);
    if (falling && this.arcade) return this.fallApart(dt);
    const v = Math.max(this.speed, 12);
    if (this.arcade?.aim && !falling) {
      this.flyTo(this.arcade.aim, dt);
      this.arcadeSpeed(dt);
      return;
    }
    this.turning.set(0, 0, 0);
    const real = this.physical ? this.arcade : null;
    const lift = this.maxLift;
    const hurt = 1 - 0.3 * this.damage;

    // Load factor asked for by the stick, limited by the wings and the pilot.
    const rest = Math.hypot(this.fwd.x, this.fwd.y);
    // Realistic: a pilot who has pulled too hard for too long can't pull any more.
    const strong = real ? THREE.MathUtils.lerp(s.gMax, Math.min(s.gMax, 4), THREE.MathUtils.smoothstep(real.strain, 0.75, 1)) : s.gMax;
    const top = Math.max(rest + 0.1, Math.min(strong, lift * (real?.raw ? 1.18 : 1)));
    let n = c.pitch >= 0 ? rest + c.pitch * (top - rest) : rest + c.pitch * (rest + 2);
    if (real) {
      // Pulling past what the wings hold, or too slow to be held up: they let go little by little, one before the other.
      if (lift < 1.02 || n > lift * 1.03) {
        if (real.stall === 0) this.drop = Math.random() < 0.5 ? 1 : -1;
        real.stall = Math.min(1, real.stall + dt * (lift < 1.02 ? 1.3 : 0.9));
      } else real.stall = Math.max(0, real.stall - dt * 1.4);
      real.strain = THREE.MathUtils.clamp(real.strain + dt * (this.load > 5.5 ? (this.load - 5.5) * 0.11 : -0.3), 0, 1);
    }
    n = THREE.MathUtils.clamp(n, -0.6 * lift, lift * (1 - 0.45 * (real?.stall ?? 0)));
    this.load += (n - this.load) * (1 - Math.exp(-dt * 6));

    // Acceleration across the flight path turns it: lift + gravity + a little rudder.
    const a = tmpV.copy(this.up).multiplyScalar(this.load * G);
    a.z -= G;
    a.addScaledVector(this.left, -c.yaw * 0.35 * G * Math.min(1, lift / 3));
    a.addScaledVector(this.fwd, -a.dot(this.fwd));
    const omega = tmpW.copy(this.fwd).cross(a).divideScalar(v);
    if (omega.length() > 1.6) omega.setLength(1.6);
    const w = omega.length();
    if (w > 1e-6) this.quat.premultiply(tmpQ.setFromAxisAngle(omega.divideScalar(w), w * dt));

    // Ailerons need airspeed, and stiffen at high speed.
    const authority = !this.physical ? 1 : Math.min(1, v / 45) * (1 - 0.45 * THREE.MathUtils.smoothstep(v, s.vmax, s.vne));
    const loose = real?.stall ?? 0;
    this.rollRate += (c.roll * s.rollRate * authority * hurt * (1 - 0.7 * loose) + this.drop * 2.2 * loose * loose - this.rollRate) * (1 - Math.exp(-dt * 7));
    this.quat.multiply(tmpQ.setFromAxisAngle(X, this.rollRate * dt)).normalize();

    if (this.arcade && !falling && !this.physical) {
      if (this.arcade.pull) this.quat.multiply(tmpQ.setFromAxisAngle(X, this.arcade.pull * 1.1 * dt)).normalize();
      this.arcadeSpeed(dt);
      return;
    }

    if (real) {
      // A damaged wing or tail, and gusts.
      const roll = real.pull * 1.1 + real.shake * 0.5, bump = real.gust.length();
      if (roll) this.quat.multiply(tmpQ.setFromAxisAngle(X, roll * dt));
      if (bump > 1e-4) this.quat.multiply(tmpQ.setFromAxisAngle(tmpV.copy(real.gust).divideScalar(bump), bump * dt));
      this.quat.normalize();
    }

    // Thrust, drag, and gravity along the path.
    const power = (PROP_EFFICIENCY * s.power * c.throttle * Math.min(1, rho * 1.2) * (real ? real.power * (real.boosting ? EMERGENCY : 1) : 1 - 0.35 * this.damage)) / s.mass;
    const thrust = Math.min(power / v, 4.5);
    const d = this.drag * rho * v * v * (falling ? 1.6 : 1 + 2 * loose) + (this.induced * this.load * this.load) / (rho * v * v);
    this.speed += (thrust - d - G * this.fwd.z) * dt;
    this.speed = THREE.MathUtils.clamp(this.speed, 8, s.vne * 1.15);

    this.axes();
    this.pos.addScaledVector(this.vel, dt);
  }

  /** An airship without its gas: sinks faster and faster, tail first. */
  private sink(dt: number): void {
    this.quat.premultiply(tmpQ.setFromAxisAngle(this.left, -0.05 * Math.min(1, this.fallSpin / 3) * dt * (this.fwd.z < 0.45 ? 1 : 0))).normalize();
    const { x, y } = this.vel, fall = Math.min(26, this.fallSpin * 2.4);
    this.axes();
    this.vel.set(x * (1 - 0.12 * dt), y * (1 - 0.12 * dt), -fall);
    this.speed = this.vel.length();
    this.pos.addScaledVector(this.vel, dt);
  }

  /** Arcade, shot down: gravity and drag carry it, and what is missing decides how it turns. */
  private fallApart(dt: number): void {
    const t = this.fallSpin, heavy = THREE.MathUtils.clamp(11 / this.spec.span, 0.22, 1), come = Math.min(1, t / 1.1);
    const side = this.spin || (this.id % 2 ? 1 : -1), flat = this.fall === 'spin' && this.id % 3 === 0;
    // Drag: least with the nose first, most when it falls flat or end over end.
    const terminal = this.fall === 'dive' ? 135 : flat ? 48 : this.fall === 'spin' ? 78 : 60;
    const v = Math.max(1, this.vel.length());
    const { vel } = this, drag = (G * v) / terminal ** 2;
    vel.z -= G * dt;
    vel.multiplyScalar(1 / (1 + drag * dt));
    const x = vel.x, y = vel.y, z = vel.z;
    const turn = (axis: THREE.Vector3, angle: number) => this.quat.premultiply(tmpQ.setFromAxisAngle(axis, angle));
    /** Brings the nose towards where it is going. */
    const follow = (rate: number) => {
      tmpV.copy(vel).normalize();
      tmpW.copy(this.fwd).cross(tmpV);
      const s = tmpW.length();
      if (s > 1e-4) turn(tmpW.divideScalar(s), Math.min(Math.atan2(s, this.fwd.dot(tmpV)), rate * dt));
    };
    if (this.fall === 'dive') {
      follow(0.55 * heavy);
      turn(this.fwd, side * 0.7 * heavy * come * dt);
    } else if (this.fall === 'tumble') {
      // Nothing holds the nose up: over it goes, end over end.
      turn(this.left, 4.2 * heavy * come * dt);
      turn(this.fwd, side * 1.3 * heavy * dt);
    } else if (flat) {
      // Settles level and turns like a maple seed.
      tmpW.copy(this.up).cross(Z);
      if (tmpW.lengthSq() > 1e-4) turn(tmpW.normalize(), Math.min(1, 1.4 * dt));
      turn(Z, -side * 5 * heavy * come * dt);
      turn(this.fwd, side * Math.sin(t * 5) * 0.8 * dt);
    } else {
      follow(0.7 * heavy);
      turn(this.fwd, side * 7.5 * heavy * come * dt);
      turn(this.left, Math.sin(t * 6) * 0.9 * heavy * dt);
    }
    this.quat.normalize();
    this.axes();
    this.vel.set(x, y, z);
    this.speed = this.vel.length();
    this.pos.addScaledVector(this.vel, dt);
  }

  /** How far up the nose can point without an engine: the slower, the lower. */
  private get steepest(): number {
    return THREE.MathUtils.clamp((this.speed / (this.spec.vmax * 0.6) - 1) * 1.6, -0.45, 0.7);
  }

  /** Arcade without an engine: height is the only fuel, and the nose drops when it gets slow. */
  private glide(dt: number): void {
    const best = this.spec.vmax * 0.6, v = this.speed;
    this.speed = THREE.MathUtils.clamp(v + (-G * this.fwd.z - (G / 13) * ((v / best) ** 2 + (best / v) ** 2)) * dt, 15, this.spec.vmax * 1.6);
    const highest = this.steepest;
    if (this.fwd.z > highest) {
      tmpW.copy(Z).cross(this.fwd);
      if (tmpW.lengthSq() > 1e-4) this.quat.premultiply(tmpQ.setFromAxisAngle(tmpW.normalize(), Math.min(this.fwd.z - highest, 1) * 12 * dt)).normalize();
    }
    this.axes();
    this.pos.addScaledVector(this.vel, dt);
  }

  /** Arcade: the speed goes to what the throttle asks for, with a little from diving and climbing. */
  private arcadeSpeed(dt: number): void {
    const a = this.arcade!, bump = a.gust.length();
    if (bump > 1e-4) this.quat.multiply(tmpQ.setFromAxisAngle(tmpV.copy(a.gust).divideScalar(bump), bump * dt)).normalize();
    if (a.power <= 0) return this.glide(dt);
    const wanted = this.spec.vmax * a.power * ((0.5 + 0.5 * this.controls.throttle) * (a.boosting ? 1.5 : 1) - 0.2 * this.fwd.z);
    this.speed += (wanted - this.speed) * (1 - Math.exp(-dt * 1.8));
    this.axes();
    this.pos.addScaledVector(this.vel, dt);
  }

  /**
   * Mouse flight. The nose turns straight to where the mouse points, and the bank follows from how hard
   * it turns, never past 75°. Steering by banking and pulling, as the computer pilots do, turned the
   * aircraft upside down for small movements downwards.
   */
  private flyTo(dir: THREE.Vector3, dt: number): void {
    const a = this.arcade!, v = Math.max(this.speed, 40), c = this.controls;
    const most = Math.min((this.spec.gMax * a.agility * G) / v, 1.9);
    // Round and up or down separately: the shortest way to a point behind could lead over the top.
    const flat = Math.max(0.15, Math.hypot(this.fwd.x, this.fwd.y));
    const round = Math.atan2(this.fwd.x * dir.y - this.fwd.y * dir.x, this.fwd.x * dir.x + this.fwd.y * dir.y);
    const rise = Math.asin(THREE.MathUtils.clamp(a.power <= 0 ? Math.min(dir.z, this.steepest) : dir.z, -1, 1)) - Math.asin(THREE.MathUtils.clamp(this.fwd.z, -1, 1));
    // Turning against a damaged wing is hard work.
    const slow = round * a.pull > 0 ? Math.max(0.5, 1 - 0.5 * Math.abs(a.pull)) : 1;
    const rate = 3.4 * slow * Math.min(1, most / Math.max(1e-6, 3.4 * Math.hypot(round * flat, rise)));
    const want = tmpV.set(this.fwd.y, -this.fwd.x, 0).normalize().multiplyScalar(rise * rate).addScaledVector(Z, round * rate);
    want.addScaledVector(Z, -a.pull * 0.24).addScaledVector(this.left, a.shake * 0.16);
    this.turning.lerp(want, 1 - Math.exp(-dt * 10));
    const w = this.turning.length();
    if (w > 1e-6) this.quat.premultiply(tmpQ.setFromAxisAngle(tmpW.copy(this.turning).divideScalar(w), w * dt));
    this.axes();

    // Bank, measured against wings level.
    const level = tmpW.copy(Z).cross(this.fwd);
    let roll = 0;
    if (level.length() > 0.1) {
      level.normalize();
      const over = tmpV.copy(this.fwd).cross(level);
      const bank = Math.atan2(this.left.dot(over), this.left.dot(level));
      const wanted = THREE.MathUtils.clamp(-Math.atan((this.turning.z * v * 0.8) / G) + a.pull * 0.6 + a.shake * 0.35, -1.3, 1.3);
      const off = Math.atan2(Math.sin(wanted - bank), Math.cos(wanted - bank));
      roll = THREE.MathUtils.clamp(off * 6, -5, 5);
      this.quat.premultiply(tmpQ.setFromAxisAngle(this.fwd, roll * dt));
    }
    this.quat.normalize();
    this.rollRate = roll;
    this.load = Math.hypot((w * v) / G, 1);
    c.roll = THREE.MathUtils.clamp(roll / 3, -1, 1);
    c.pitch = THREE.MathUtils.clamp(-this.turning.dot(this.left) / most, -1, 1);
    c.yaw = THREE.MathUtils.clamp((-this.turning.dot(this.up) / most) * 0.6, -1, 1);
  }

  /** What it has been through, 0..1: hours, guns and emergency power leave their marks, and repairs don't clean them. */
  used = 0.1 + Math.random() * 0.12;
  private worn = 1;
  /** Where the pilot looks (world frame), if anywhere in particular. */
  watching: THREE.Vector3 | null = null;

  /** Moves the model to where the aircraft is. */
  draw(dt: number): void {
    const a = this.arcade;
    if (this.alive) this.used = Math.min(0.8, this.used + dt * (0.0016 + (a?.boosting ? 0.008 : 0) + (this.controls.fire ? 0.008 : 0)));
    const worn = Math.round(Math.min(1, this.used + 0.6 * this.damage) * (WORN - 1));
    if (worn !== this.worn) setWear(this.model.root, (this.worn = worn));
    this.holder.position.copy(this.pos);
    this.holder.quaternion.copy(this.quat);
    const c = this.controls;
    this.model.animate({ dt, throttle: this.alive && this.arcade?.power !== 0 ? Math.max(0.15, c.throttle) : 0, pitch: c.pitch, roll: c.roll, yaw: c.yaw,
      load: this.alive ? this.load : 1, boost: !!a?.boosting, look: this.watching && tmpV.copy(this.watching).sub(this.pos).applyQuaternion(tmpQ.copy(this.quat).invert()),
      shake: this.alive ? THREE.MathUtils.clamp((this.damage - 0.25) * 1.3 + (a?.stall ?? 0) + Math.max(0, this.load - 6) * 0.12 + (a ? a.gust.length() * 0.6 : 0), 0, 1) : 0,
    });
  }
}
