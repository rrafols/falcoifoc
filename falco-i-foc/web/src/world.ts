// The battle: every aircraft, bullet, bomb and ground target, who hit whom, and who is winning.
import * as THREE from 'three';
import type { Battle, Group } from './battles';
import { Effects } from './effects';
import { toUTM } from './geo';
import { t } from './i18n';
import { Near, reachOf } from './near';
import { Pilot, type Orders } from './pilot';
import { G, Plane } from './plane';
import type { ModelFactory } from './planes/model';
import { enemyOf, SPECS, type PlaneId, type PlaneSpec, type Side } from './planes/specs';
import { BRIDGE_BAY, burn, makeTargets, type GroundTarget } from './targets';
import type { Terrain } from './terrain/terrain';
import { segmentBox } from './segment';
import { Casings, CASES_TO } from './casings';
import { Tracers, type Bullet } from './tracers';

interface Bomb {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  size: number; // blast radius, m
  by: Plane;
  mesh: THREE.Mesh;
}

export type Outcome = 'running' | 'won' | 'lost';

export interface WorldEvents {
  /** A line for the feed; `about` = whose loss it is. */
  news(text: string, about: Side | null): void;
  sound(kind: 'boom' | 'flak' | 'hit' | 'struck' | 'bomb' | 'cannon' | 'missile' | 'drop' | 'dirt' | 'stone', at: THREE.Vector3): void;
  playerDown(): void;
  /** Arcade: a big message, and the player bounced off the ground. */
  announce?(text: string, seconds: number): void;
  bounced?(): void;
  /** Arcade: lightning has struck here. */
  struckByLightning?(at: THREE.Vector3): void;
  /** Arcade: a wave has begun; those before it have left the sky. */
  wave?(n: number): void;
}

const REP = ['Rychagov', 'Tarasov', 'Lacalle', 'Zarauza', 'Bravo', 'Morquillas', 'Comas', 'Ríos', 'Arias', 'Falcó', 'Orozco', 'Duarte'];
const NAT = ['Salvador', 'Bermúdez', 'Guerrero', 'Vázquez', 'Larsimont', 'Mantelli', 'Presel', 'Lützow', 'Harder', 'Schellmann', 'Ibarreche', 'Senra'];
const HP_BOMBER = 75;

const local = new THREE.Vector3(), localPrev = new THREE.Vector3(), tmp = new THREE.Vector3(), inv = new THREE.Quaternion();

export class World extends THREE.Group {
  readonly planes: Plane[] = [];
  readonly pilots = new Map<Plane, Pilot>();
  readonly targets: GroundTarget[] = [];
  readonly tracers = new Tracers();
  readonly casings = new Casings();
  /** The camera, at the last frame. */
  protected readonly viewer = new THREE.Vector3();
  private running = new WeakMap<Plane, { on: boolean; hard: boolean }>();
  readonly bombs: Bomb[] = [];
  player: Plane | null = null;
  time = 0;
  outcome: Outcome = 'running';
  /** Bombers that have bombed the target. */
  bombed = 0;
  readonly losses: Record<Side, number> = { rep: 0, nat: 0 };
  playerKills = 0;
  playerGround = 0;
  /** How much larger targets are for the player's bullets (m). */
  protected hitEase = 0.3;
  private waiting: Group[];
  private flakTimers: number[];
  protected names: Record<Side, string[]> = { rep: [...REP], nat: [...NAT] };
  private bombGeometry = new THREE.CapsuleGeometry(0.16, 0.8, 3, 8).rotateZ(Math.PI / 2);
  private bombMaterial = new THREE.MeshLambertMaterial({ color: 0x33362f });
  protected pendingDrops: { at: number; plane: Plane; size?: number }[] = [];
  private snapTimer = 0;
  private bomberTotal: number;

  constructor(
    readonly battle: Battle,
    readonly side: Side,
    playerPlane: PlaneId,
    /** Skill of the enemy and of friends, 0..1. */
    private skill: { enemy: number; friend: number },
    private terrain: Terrain,
    readonly origin: [number, number],
    private models: Map<PlaneId, ModelFactory>,
    readonly effects: Effects,
    protected events: WorldEvents,
  ) {
    super();
    this.add(this.tracers, this.casings);
    this.flakTimers = battle.flak.map(() => Math.random() * 2);
    this.bomberTotal = battle.groups.filter((g) => g.role === 'bomber').reduce((n, g) => n + g.count, 0);
    for (const g of battle.ground) this.targets.push(...makeTargets(g, (lat, lon) => this.toWorld(lat, lon), models));
    for (const t of this.targets) this.add(t.object);
    this.snapTargets();
    // Bombers first, so escorts can find them.
    const order = (g: Group) => (g.role === 'bomber' ? 0 : 1);
    this.waiting = battle.groups.filter((g) => g.delay);
    for (const g of battle.groups.filter((g) => !g.delay).sort((a, b) => order(a) - order(b))) this.spawn(g);
    // The player leads the first group flying the chosen aircraft.
    const mine = this.planes.find((p) => p.side === side && p.spec.id === playerPlane) ?? this.planes.find((p) => p.side === side && p.spec.guns.length);
    if (mine) this.takeOver(mine);
  }

  // ---- Helpers for pilots and the HUD ----

  toWorld(lat: number, lon: number): THREE.Vector3 {
    const [E, N] = toUTM(lat, lon);
    return new THREE.Vector3(E - this.origin[0], N - this.origin[1], 0);
  }
  ground(x: number, y: number): number | null {
    return this.terrain.heightAt(x, y);
  }
  /** What pilots have to stay above: the ground, and what stands on it. */
  floor(x: number, y: number): number | null {
    return this.ground(x, y);
  }
  targetOf(p: Plane): Plane | null {
    return this.pilots.get(p)?.target ?? null;
  }
  /**
   * Enemies of a side that were flying when the step began; some may have been shot down
   * since. In a free for all, the aircraft asking is among them. */
  enemiesOf(side: Side): readonly Plane[] {
    return this.inAir[enemyOf(side)];
  }
  /** Everyone against everyone: both lists below hold all aircraft, and each skips itself. */
  freeForAll = false;
  private inAir: Record<Side, Plane[]> = { rep: [], nat: [] };
  private near = new Near();
  /** Once per step: who is flying, and how many are after each. Pilots keep the count as they change target. */
  private countChasers(): void {
    this.inAir.rep.length = this.inAir.nat.length = 0;
    for (const p of this.planes) {
      p.chasers = 0;
      if (!p.alive) continue;
      this.inAir[p.side].push(p);
      if (this.freeForAll) this.inAir[enemyOf(p.side)].push(p);
    }
    for (const p of this.planes) {
      const t = p.alive ? this.targetOf(p) : null;
      if (t) t.chasers++;
    }
  }
  /** A friend between the guns and `reach` metres ahead. */
  friendInLine(p: Plane, reach: number): boolean {
    if (this.freeForAll) return false;
    for (const f of this.inAir[p.side]) {
      if (f === p || !f.alive) continue;
      tmp.copy(f.pos).sub(p.pos);
      if (tmp.lengthSq() > (reach + 8) ** 2) continue;
      const along = tmp.dot(p.fwd);
      if (along > 5 && along < reach && tmp.addScaledVector(p.fwd, -along).length() < 8) return true;
    }
    return false;
  }
  /** Seconds a bomb dropped now would fall to height z, and how far it would fly. */
  bombRange(p: Plane, z: number): { t: number; range: number } {
    const h = Math.max(1, p.pos.z - z), t = (p.vel.z + Math.sqrt(p.vel.z ** 2 + 2 * G * h)) / G;
    return { t, range: Math.hypot(p.vel.x, p.vel.y) * t };
  }
  bombWouldHit(p: Plane, at: THREE.Vector3, tolerance: number): boolean {
    const { t } = this.bombRange(p, at.z);
    return Math.hypot(p.pos.x + p.vel.x * t - at.x, p.pos.y + p.vel.y * t - at.y) < tolerance;
  }
  get goalPoint(): THREE.Vector3 {
    const b = this.targets.find((t) => t.kind === 'bridge');
    if (b) return b.pos;
    const [e, n] = this.battle.target;
    const z = this.ground(e * 1000, n * 1000) ?? 0;
    return new THREE.Vector3(e * 1000, n * 1000, z);
  }
  get destroyed(): number {
    return this.targets.filter((t) => t.side !== this.battle.attacker && t.hp <= 0).length;
  }
  get progress(): number {
    return this.battle.goal.kind === 'raid' ? this.bombed : this.destroyed;
  }
  get timeLeft(): number {
    return Math.max(0, this.battle.goal.minutes * 60 - this.time);
  }
  get finest(): number {
    const g = this.goalPoint;
    return this.terrain.zoomAt(g.x, g.y);
  }

  // ---- What the arcade mode changes ----

  /** A computer pilot flies the player's aircraft too. */
  protected get flown(): boolean {
    return false;
  }
  protected specFor(g: Group): PlaneSpec {
    return SPECS[g.plane];
  }
  protected modelFor(g: Group): ModelFactory {
    return this.models.get(g.plane)!;
  }
  /** A bullet has gone in at a point of the body frame. */
  protected impact(_p: Plane, _inside: THREE.Vector3, _wing: boolean, _damage: number, _by: Plane, _at: THREE.Vector3, _vel: THREE.Vector3): void {}
  /** An aircraft has come down here. */
  protected crashed(_p: Plane): void {}
  protected bombLanded(_at: THREE.Vector3, _size: number, _by: Plane): void {}
  /** Where a bullet meets an aircraft with a shape of its own; undefined = the usual body and wings. */
  protected trace(_p: Plane, _from: THREE.Vector3, _to: THREE.Vector3, _easy: number): number | null | undefined {
    return undefined;
  }
  /** Arcade: how attractive a target is (lower = more), given how many friends are already after it; null = the usual rules. */
  /** How far from the middle pilots with nobody to attack fly about, each on their own; null = they all circle it. */
  get roaming(): number | null {
    return null;
  }
  /** Arcade: this pilot knows where that aircraft is. */
  knows(_p: Plane, _e: Plane): boolean {
    return true;
  }
  /** Arcade: where a pilot who has lost sight of the player goes looking, or null. */
  searchPlace(_p: Plane): THREE.Vector3 | null {
    return null;
  }
  worth(_p: Plane, _e: Plane, _others: number): number | null {
    return null;
  }
  /** Arcade: where a pilot who has to wait for a turn to attack should fly, or null. */
  waitingPlace(_p: Plane): THREE.Vector3 | null {
    return null;
  }
  /** Keeps computer pilots inside the area. */
  keepIn(_p: Plane): void {}
  mayFire(_p: Plane): boolean {
    return true;
  }
  /** Direction for the guns other than straight ahead, or null. */
  protected assist(_p: Plane, _from: THREE.Vector3, _speed: number): THREE.Vector3 | null {
    return null;
  }
  /** Damage of a bullet when it arrives. Realistic: those that don't explode do it with the speed they have left. */
  protected punch(b: Bullet, p: Plane): number {
    if (!b.by.arcade?.real || b.damage >= 4) return b.damage;
    return b.damage * THREE.MathUtils.clamp(tmp.copy(b.vel).sub(p.vel).lengthSq() / 800 ** 2, 0.25, 1.4);
  }
  /** Seconds between being shot down and the next aircraft. */
  get downTime(): number {
    return 4;
  }
  takeOverText(p: Plane): string {
    return t('You are now flying with {name}’s aircraft', { name: p.pilot }) + `\n${p.spec.name}`;
  }

  // ---- Setup ----

  protected spawn(g: Group): void {
    const spec = this.specFor(g), factory = this.modelFor(g);
    const goal = this.goalPoint;
    const start = new THREE.Vector3(g.at[0] * 1000, g.at[1] * 1000, g.alt);
    const heading = (THREE.MathUtils.radToDeg(Math.atan2(goal.x - start.x, goal.y - start.y)) + 360) % 360;
    const charge = g.role === 'escort' ? this.planes.filter((p) => p.side === g.side && (this.pilots.get(p)?.orders.role === 'bomber' || this.pilots.get(p)?.orders.role === 'strafe')) : undefined;
    let leader: Plane | undefined;
    const gap = spec.span * 2.4;
    for (let i = 0; i < g.count; i++) {
      const pool = this.names[g.side];
      const name = pool.length ? pool.splice(Math.floor(Math.random() * pool.length), 1)[0] : `n.º ${i + 1}`;
      const p = new Plane(spec, g.side, factory(), name);
      if (g.role === 'bomber') p.hp = HP_BOMBER;
      // Vics of three, one behind the other.
      const vic = Math.floor(i / 3), k = i % 3;
      const slot = new THREE.Vector3(-vic * gap * 2.2 - (k ? gap : 0), k === 1 ? gap : k === 2 ? -gap : 0, -vic * 12 + (k ? 3 : 0));
      p.place(start, heading, spec.vmax * (g.role === 'bomber' ? 0.85 : 0.8));
      p.pos.addScaledVector(p.fwd, slot.x).addScaledVector(p.left, slot.y);
      p.pos.z += slot.z;
      p.bombs = g.bombs ?? 0;
      leader ??= p;
      const base = g.side === this.side ? this.skill.friend : this.skill.enemy;
      const orders: Orders = { role: g.role, goal, charge, leader, slot, altitude: g.alt, skill: THREE.MathUtils.clamp(base + (Math.random() - 0.5) * 0.25 + (i === 0 ? 0.1 : 0), 0.05, 1) };
      this.pilots.set(p, new Pilot(p, orders));
      this.planes.push(p);
      this.add(p.holder);
    }
  }

  takeOver(p: Plane): void {
    this.player = p;
    p.controls.throttle = 1;
  }
  /** The best remaining fighter for the player after being shot down. */
  nextPlane(): Plane | null {
    const mine = this.planes.filter((p) => p.side === this.side && p.alive && p.spec.guns.length && p !== this.player);
    return mine.sort((a, b) => a.damage - b.damage || b.ammo / b.spec.ammo - a.ammo / a.spec.ammo)[0] ?? null;
  }

  /** Puts ground targets on the terrain, which sharpens as it loads. */
  private snapTargets(): void {
    for (const t of this.targets) {
      let z = this.ground(t.pos.x, t.pos.y);
      if (z === null) continue;
      if (t.kind === 'bridge') {
        // Floats: level, on the lowest ground along it.
        for (let s = -t.half[0]; s <= t.half[0]; s += 15) z = Math.min(z, this.ground(t.pos.x + Math.cos(t.heading) * s, t.pos.y + Math.sin(t.heading) * s) ?? z);
        z += 0.3;
      }
      t.pos.z = z;
      t.object.position.set(t.pos.x, t.pos.y, z + t.lift);
    }
  }

  // ---- Simulation ----

  step(dt: number): void {
    this.time += dt;
    if ((this.snapTimer -= dt) <= 0) {
      this.snapTimer = 1;
      this.snapTargets();
    }
    for (let i = this.waiting.length - 1; i >= 0; i--) {
      if (this.time < this.waiting[i].delay!) continue;
      const [g] = this.waiting.splice(i, 1);
      this.spawn(g);
      if (g.news) this.events.news(g.news, null);
    }
    this.countChasers();
    for (const p of this.planes) {
      if (p.state === 'gone') continue;
      if (p.alive && (p !== this.player || this.flown)) this.pilots.get(p)!.update(this, dt);
      p.step(dt);
      this.guns(p, dt);
      this.wear(p, dt);
      this.cough(p);
      this.checkGround(p);
      const role = this.pilots.get(p)?.orders.role;
      if (p.alive && role === 'bomber' && this.pilots.get(p)!.bombed && p.pos.distanceTo(this.goalPoint) > 9000) this.leave(p);
    }
    this.dropPending();
    this.flak(dt);
    this.tracers.step(dt);
    this.casings.step(dt);
    this.hits();
    this.fallBombs(dt);
    for (const t of this.targets) {
      if (t.hp > 0 || t.kind === 'bridge') continue;
      t.burnt += dt;
      if (t.burnt < 150) this.effects.trail(tmp.copy(t.pos).setZ(t.pos.z + 1.5), new THREE.Vector3(3, 1.5, 9), 1, t.burnt < 60, t.half[0] > 14 ? 7 : t.kind === 'parked' || t.kind === 'boat' || t.kind === 'fuel' ? 4 : 2.8, dt * 0.6);
    }
    this.judge();
  }

  protected leave(p: Plane): void {
    p.state = 'gone';
    p.holder.visible = false;
  }

  protected shoot(p: Plane, at: THREE.Vector3, dir: THREE.Vector3, speed: number, damage: number, spread: number): void {
    const vel = dir.clone();
    const r = () => (Math.random() + Math.random() - 1) * spread;
    vel.x += r();
    vel.y += r();
    vel.z += r();
    vel.normalize().multiplyScalar(speed).add(p.vel);
    let ground = Infinity;
    if (p === this.player && vel.z < -20) {
      // Time to impact, for the dust the player sees.
      for (let t = 0.1; t < 1.8; t += 0.1) {
        const g = this.ground(at.x + vel.x * t, at.y + vel.y * t);
        if (g !== null && at.z + vel.z * t < g) {
          ground = t - 0.05;
          break;
        }
      }
    }
    this.shots++;
    this.tracers.list.push({ pos: at, prev: at.clone(), vel, life: 1.7, damage, by: p, tracer: this.shots % 3 === 0 || p === this.player && this.shots % 2 === 0, ground });
  }
  private shots = 0;

  private guns(p: Plane, dt: number): void {
    const { guns, turrets } = p.spec;
    if (guns.length && p.alive) {
      p.gunTimer = Math.max(p.gunTimer - dt, -dt);
      if (p.controls.fire && p.ammo > 0) {
        const gun = guns[0];
        while (p.gunTimer <= 0) {
          p.gunTimer += 1 / gun.rate;
          if (!p.arcade || p.arcade.real) p.ammo--;
          for (const g of guns) {
            const at = new THREE.Vector3(...g.at).applyQuaternion(p.quat).add(p.pos);
            // Guns converge 250 m ahead.
            const dir = this.assist(p, at, g.speed) ?? tmp.copy(p.pos).addScaledVector(p.fwd, 250).sub(at).normalize();
            this.shoot(p, at, dir, g.speed, g.damage, 0.0028);
            if (at.distanceTo(this.viewer) < CASES_TO) this.casings.eject(at, p.vel, p.fwd, p.left, p.up);
          }
        }
      }
    }
    if (!turrets.length || !p.alive) return;
    p.turretTimer -= dt;
    if (p.turretTimer > 0) return;
    p.turretTimer = 0.09;
    // Gunners: short bursts at the nearest attacker in reach.
    if ((this.time + p.id * 0.7) % 3.2 > 1.5) return;
    for (const [i, t] of turrets.entries()) {
      if (p.silenced.has(i)) continue;
      const at = new THREE.Vector3(...t.at).applyQuaternion(p.quat).add(p.pos);
      const axis = new THREE.Vector3(...t.dir).applyQuaternion(p.quat).normalize();
      let best: Plane | null = null, near = 360;
      for (const e of this.enemiesOf(p.side)) {
        if (!e.alive || e === p) continue;
        const d = e.pos.distanceTo(at);
        if (d < near && tmp.copy(e.pos).sub(at).dot(axis) / d > Math.cos(THREE.MathUtils.degToRad(t.cone))) {
          near = d;
          best = e;
        }
      }
      if (!best) continue;
      const fly = near / 750;
      const dir = tmp.copy(best.pos).addScaledVector(best.vel, fly).addScaledVector(p.vel, -fly).sub(at).normalize();
      this.shoot(p, at, dir, 750, 0.7, 0.045);
    }
  }

  /** Smoke out of the exhausts when the engine starts, and when it is given everything. */
  private cough(p: Plane): void {
    const { pipes } = p.model, on = p.alive && p.arcade?.power !== 0, hard = on && !!p.arcade?.boosting, was = this.running.get(p);
    this.running.set(p, { on, hard });
    if (!pipes?.length || !was || p.pos.distanceTo(this.viewer) > 700) return;
    if (on && !was.on) this.fumes(p, 3, 0.24);
    else if (hard && !was.hard) this.fumes(p, 1, 0.06);
  }
  protected fumes(p: Plane, much: number, grey: number): void {
    const { pipes } = p.model, n = pipes!.length, some = Math.min(n, 6);
    for (let i = 0; i < some * much * 2; i++) {
      const at = tmp.copy(pipes![Math.floor(((i % some) + 0.5) * (n / some))]).applyQuaternion(p.quat).add(p.pos).addScaledVector(p.vel, -Math.random() * 0.05 * much);
      this.effects.puff(at, p.vel.clone().multiplyScalar(0.72), { size: 0.3, grow: 1.5 + 0.5 * much, life: 0.45 + 0.3 * much * Math.random(), color: [grey, grey, grey * 1.05], to: [grey + 0.15, grey + 0.15, grey + 0.17], alpha: 0.42, drag: 2.4 }, 0.08, 0.8);
    }
  }

  protected wear(p: Plane, dt: number): void {
    const scale = Math.min(3, p.spec.length / 6);
    if (p.state === 'falling') this.effects.trail(tmp.copy(p.pos).addScaledVector(p.fwd, p.spec.length * 0.2), p.vel, 1, true, scale * 1.4, dt);
    else if (p.damage > 0.4) this.effects.trail(tmp.copy(p.pos).addScaledVector(p.fwd, p.spec.length * 0.2), p.vel, (p.damage - 0.4) * 1.4, false, scale, dt);
  }

  protected hurt(p: Plane, damage: number, by: Plane | null): void {
    if (!p.alive) return;
    p.hp -= damage;
    if (by) {
      p.lastHitBy = by;
      p.lastHitTime = this.time;
    }
    if (p.hp <= 0) this.down(p, false);
  }

  /** While two aircraft are colliding, for the news. */
  protected rammed = false;
  /** While one is hitting a power line. */
  protected snagged = false;
  /** An aircraft is lost: shot down, or flown into the ground. */
  protected down(p: Plane, crashed: boolean): void {
    p.state = crashed ? 'gone' : 'falling';
    p.crashed = crashed;
    const prey = this.targetOf(p);
    if (prey) prey.chasers--;
    this.losses[p.side]++;
    const { rammed, snagged } = this;
    const by = this.time - p.lastHitTime < 20 ? p.lastHitBy : null;
    const mine = p === this.player, victim = `${p.pilot} (${p.spec.nick})`;
    if (by) {
      by.kills++;
      if (by === this.player) this.playerKills++;
      const names = { by: by.pilot, victim };
      const text = by === this.player ? (rammed ? t('You rammed {victim}', names) : t('You shot down {victim}', names))
        : mine ? (rammed ? t('{by} rammed you', names) : t('{by} shot you down', names)) : rammed ? t('{by} rammed {victim}', names) : t('{by} shot down {victim}', names);
      this.events.news(text, p.side);
    } else {
      this.events.news(snagged ? (mine ? t('You hit a power line') : t('{victim} hit a power line', { victim })) : mine ? (rammed ? t('You collided with a friend') : t('You crashed')) : rammed ? t('{victim} collided with a friend', { victim }) : crashed ? t('{victim} crashed', { victim }) : t('{victim} was shot down', { victim }), p.side);
    }
    if (!crashed) this.effects.explosion(p.pos, Math.min(6, p.spec.length * 0.4), false);
    this.events.sound('boom', p.pos);
    if (p === this.player) this.events.playerDown();
  }

  protected checkGround(p: Plane): void {
    const g = this.ground(p.pos.x, p.pos.y);
    if (g === null || p.pos.z > g + 1.2) return;
    // Against a wall or a cliff it stays where it hit, and isn't lifted on top of it.
    if (g - p.pos.z < 6) p.pos.z = g + 0.5;
    else for (let i = 0; i < 20 && (this.ground(p.pos.x, p.pos.y) ?? g) > p.pos.z; i++) p.pos.addScaledVector(p.vel, -0.01);
    this.effects.explosion(p.pos, p.spec.length > 10 ? 14 : 7, true);
    this.crashed(p);
    if (p.alive) this.down(p, true);
    else this.events.sound('boom', p.pos);
    p.state = 'gone';
    p.holder.visible = false;
  }

  private hits(): void {
    const { list } = this.tracers;
    if (list.length) this.near.fill(this.inAir);
    for (const b of list) {
      if (b.life <= 0) continue;
      if (b.ground <= 0) {
        b.life = 0;
        const wall = this.hitsTown(b, 90);
        if (!wall) this.effects.dust(b.pos);
        this.events.sound(wall ? 'stone' : 'dirt', b.pos);
        continue;
      }
      if (this.inTown(b.pos) && this.hitsTown(b, 25)) {
        b.life = 0;
        this.events.sound('stone', b.pos);
        continue;
      }
      for (const p of this.near.at(enemyOf(b.by.side), b.pos)) {
        if (!p.alive || p === b.by) continue;
        const reach = reachOf(p);
        if (Math.abs(b.pos.x - p.pos.x) > reach || Math.abs(b.pos.y - p.pos.y) > reach || Math.abs(b.pos.z - p.pos.z) > reach) continue;
        inv.copy(p.quat).invert();
        local.copy(b.pos).sub(p.pos).applyQuaternion(inv);
        localPrev.copy(b.prev).sub(p.pos).applyQuaternion(inv);
        const s = p.spec, easy = b.by === this.player ? this.hitEase : 0;
        const own = this.trace(p, localPrev, local, easy);
        const body = own !== undefined ? own : segmentBox(localPrev, local, -s.length * 0.12, s.length * 0.5, s.length * 0.055 + 0.25 + easy, s.length * 0.06 + 0.35 + easy);
        const wing = own !== undefined ? null : segmentBox(localPrev, local, s.length * 0.02, s.area / s.span / 2.2, s.span / 2, (s.id === 'i15' || s.id === 'cr32' ? 0.85 : 0.3) + easy);
        if (body === null && wing === null) continue;
        b.life = 0;
        const at = b.prev.clone().lerp(b.pos, body ?? wing!), punch = this.punch(b, p);
        this.impact(p, localPrev.lerp(local, body ?? wing!), body === null, punch, b.by, at, b.vel);
        this.effects.spark(at, p.vel);
        // Engine, pilot and tanks are in the fuselage.
        this.hurt(p, punch * (body !== null ? 1.15 + Math.random() * 0.5 : 0.45 + Math.random() * 0.2), b.by);
        if (b.by === this.player) this.events.sound('hit', at);
        if (p === this.player) this.events.sound('struck', at);
        break;
      }
      if (b.life <= 0 || b.vel.z > 0) continue;
      for (const t of this.targets) {
        if (t.side === b.by.side || t.hp <= 0 || t.bulletproof) continue;
        if (Math.abs(b.pos.x - t.pos.x) > 35 + t.half[0] || Math.abs(b.pos.y - t.pos.y) > 35 + t.half[0] || b.pos.z > t.pos.z + 30) continue;
        const c = Math.cos(-t.heading), s = Math.sin(-t.heading);
        const into = (v: THREE.Vector3, out: THREE.Vector3) => out.set((v.x - t.pos.x) * c - (v.y - t.pos.y) * s, (v.x - t.pos.x) * s + (v.y - t.pos.y) * c, v.z - t.pos.z);
        const k = segmentBox(into(b.prev, localPrev), into(b.pos, local), 0, t.half[0] + 0.6, t.half[1] + 0.6, t.half[2] + 0.4, t.half[2]);
        if (k === null) continue;
        b.life = 0;
        const at = b.prev.clone().lerp(b.pos, k);
        this.effects.spark(at, new THREE.Vector3(0, 0, 3));
        if (b.by === this.player) this.events.sound('hit', at);
        this.damageTarget(t, b.damage * (t.armour ?? 1), b.by);
        break;
      }
    }
  }

  /** Below the roofs of a 3D city, and the mark of a bullet on them; `reach` = how far around it to look (m). */
  protected inTown(_at: THREE.Vector3): boolean {
    return false;
  }
  protected hitsTown(_b: Bullet, _reach: number): boolean {
    return false;
  }

  protected damageTarget(t: GroundTarget, damage: number, by: Plane): void {
    if (t.hp <= 0) return;
    t.hp -= damage;
    if (t.hp > 0) return;
    if (t.kind === 'positions') return;
    if (by === this.player) this.playerGround++;
    if (t.kind !== 'bridge') {
      burn(t);
      this.effects.explosion(tmp.copy(t.pos).setZ(t.pos.z + 1.5).clone(), t.kind === 'parked' ? 11 : t.half[0] > 30 ? 26 : t.kind === 'hangar' || t.kind === 'fuel' ? 19 : 8, true);
      this.events.sound('boom', t.pos);
    }
    this.targetLost(t, by);
  }
  protected targetLost(t: GroundTarget, by: Plane): void {
    this.events.news(`${by === this.player ? 'You' : by.pilot} destroyed a ${t.name}`, t.side);
  }

  // ---- Bombs ----

  /** One bomb, now. */
  dropOne(p: Plane, size?: number): void {
    this.pendingDrops.push({ at: this.time, plane: p, size });
  }
  dropBomb(p: Plane, size = 13): void {
    if (p.bombs <= 0) return;
    p.bombs--;
    this.release(p, size, 0);
  }
  protected release(p: Plane, size: number, scatter: number): void {
    const mesh = new THREE.Mesh(this.bombGeometry, this.bombMaterial);
    const r = () => (Math.random() + Math.random() - 1) * scatter;
    this.bombs.push({ pos: p.pos.clone().addScaledVector(p.up, -1.2), vel: p.vel.clone().add(new THREE.Vector3(r(), r(), 0)), size, by: p, mesh });
    this.add(mesh);
  }
  /** A bomber's load, one after another. */
  dropStick(p: Plane): void {
    const n = 8;
    // Centred on the aiming point: the first ones fall short.
    for (let i = 0; i < n; i++) this.pendingDrops.push({ at: this.time + i * 0.22, plane: p });
    if (this.battle.goal.kind === 'raid') {
      this.bombed++;
      this.events.news(`${p.pilot}’s ${p.spec.nick} has bombed the target`, enemyOf(p.side));
    }
  }
  private dropPending(): void {
    this.pendingDrops = this.pendingDrops.filter((d) => {
      if (this.time < d.at) return true;
      if (d.plane.alive) this.release(d.plane, d.size ?? 15, d.size ? 0.3 : 1.6);
      return false;
    });
  }
  private fallBombs(dt: number): void {
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      b.vel.z -= G * dt;
      b.pos.addScaledVector(b.vel, dt);
      b.mesh.position.copy(b.pos);
      b.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), tmp.copy(b.vel).normalize());
      const g = this.ground(b.pos.x, b.pos.y);
      if (b.pos.z > (g ?? -100)) continue;
      this.remove(b.mesh);
      this.bombs.splice(i, 1);
      b.pos.z = g ?? 0;
      this.effects.explosion(b.pos, b.size, true);
      this.events.sound('bomb', b.pos);
      this.bombLanded(b.pos, b.size, b.by);
      for (const t of this.targets) {
        if (t.side === b.by.side || t.kind === 'positions') continue;
        const c = Math.cos(t.heading), s = Math.sin(t.heading), dx = b.pos.x - t.pos.x, dy = b.pos.y - t.pos.y;
        const along = dx * c + dy * s, side = Math.abs(-dx * s + dy * c);
        const d = Math.hypot(Math.max(0, Math.abs(along) - t.half[0]), Math.max(0, side - t.half[1]));
        if (t.kind === 'bridge') {
          if (d > 11 || t.gaps.some((x) => Math.abs(x - along) < 12)) continue;
          t.gaps.push(along);
          for (const bay of t.object.children) if (Math.abs(bay.position.x - along) < BRIDGE_BAY * 1.6) bay.visible = false;
          if (t.hp > 1) this.events.news('A bomb has hit the bridge', t.side);
          this.damageTarget(t, 1, b.by);
        } else if (d < b.size) this.damageTarget(t, 60 * (1 - d / b.size) + 8, b.by);
      }
    }
  }

  private flak(dt: number): void {
    this.battle.flak.forEach((f, i) => {
      if ((this.flakTimers[i] -= dt) > 0) return;
      this.flakTimers[i] = 0.9 + Math.random() * 1.6;
      const x = f.at[0] * 1000, y = f.at[1] * 1000, z = this.ground(x, y);
      if (z === null) return;
      const seen = this.planes.filter((p) => p.side !== f.side && p.alive && p.pos.z > z + 120 && Math.hypot(p.pos.x - x, p.pos.y - y, p.pos.z - z) < 3800);
      const p = seen[Math.floor(Math.random() * seen.length)];
      if (!p) return;
      const at = p.pos.clone().addScaledVector(p.vel, 0.3);
      const r = () => (Math.random() + Math.random() - 1) * 110;
      at.x += r();
      at.y += r();
      at.z += r() * 0.7;
      this.effects.flak(at);
      this.events.sound('flak', at);
      const d = at.distanceTo(p.pos);
      if (d < 24) this.hurt(p, 14 * (1 - d / 30), null);
    });
  }

  // ---- Result ----

  protected judge(): void {
    if (this.outcome !== 'running') return;
    const { goal, attacker } = this.battle;
    const attackers = this.planes.filter((p) => p.side === attacker && p.alive);
    let over: 'attacker' | 'defender' | null = null;
    if (this.progress >= goal.need) over = 'attacker';
    else if (goal.kind === 'raid') {
      const coming = attackers.filter((p) => this.pilots.get(p)!.orders.role === 'bomber' && !this.pilots.get(p)!.bombed).length;
      if (this.bombed + coming < goal.need) over = 'defender';
    } else {
      const falling = this.bombs.length > 0 || this.pendingDrops.length > 0;
      // Can anyone still attack the ground?
      const threat = attackers.some((p) => {
        const pilot = this.pilots.get(p)!;
        if (pilot.orders.role === 'bomber') return !pilot.bombed;
        return !this.bomberTotal && (pilot.orders.role === 'strafe' || p === this.player) && p.ammo > 0;
      });
      if (!falling && !threat) over = 'defender';
    }
    if (!over && this.timeLeft <= 0) over = 'defender';
    if (over) this.outcome = (over === 'attacker') === (this.side === attacker) ? 'won' : 'lost';
  }

  /** Frees what only this battle uses. */
  dispose(): void {
    this.casings.free();
    this.tracers.geometry.dispose();
    this.tracers.material.dispose();
    this.tracers.dispose();
    this.bombGeometry.dispose();
    this.bombMaterial.dispose();
  }

  draw(dt: number, camera: THREE.Camera): void {
    this.viewer.setFromMatrixPosition(camera.matrixWorld);
    // Pilots near enough to be seen look at the nearest enemy; not the one the player looks through the eyes of.
    for (const p of this.planes) {
      p.watching = null;
      const d = p.pos.distanceTo(this.viewer);
      if (!p.alive || d > 130 || d < 2.5) continue;
      let near = 1600;
      for (const e of this.enemiesOf(p.side)) {
        const far = e === p || !e.alive ? Infinity : e.pos.distanceTo(p.pos);
        if (far < near) [near, p.watching] = [far, e.pos];
      }
    }
    for (const p of this.planes) if (p.state !== 'gone') p.draw(dt);
    this.tracers.draw(camera);
  }
}
