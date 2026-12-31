// Damage by parts: where a bullet goes in decides what fails. Engines lose power and burn, wings lose
// lift and break off, the tail stops answering, tanks leak and catch fire, pilots get hit.
import * as THREE from 'three';
import { lite } from './device';
import type { Plane } from './plane';
import { drawAlone } from './planes/batch';
import { SHAPES } from './planes/shapes';
import { meetMesh, meetSkin, type SkinHit } from './planes/skin';
import type { PlaneId, Side } from './planes/specs';
import { CELLS } from './planes/zeppelin';
import { tears, tornOf, type Mark } from './planes/torn';

export type Loose = 'wingL' | 'wingR' | 'tipL' | 'tipR' | 'tail';
/** Health at which the tip of a wing goes, and what the rest of the wing has left then at least. */
const TIP_AT = 0.45, TIP_LEAVES = 0.3;

/** How much of the aircraft's total strength each part takes before it fails. */
const STRENGTH = { engine: 0.75, wing: 0.62, tail: 0.55, cockpit: 0.6, tank: 0.6 };

export class Damage {
  /** Health of each part, 1 = intact, 0 = gone. */
  readonly engines: number[];
  wingL = 1;
  wingR = 1;
  tail = 1;
  cockpit = 1;
  tank = 1;
  /** Seconds the fire has been burning; 0 = no fire. */
  fire = 0;
  fireAt = new THREE.Vector3();
  readonly lost = new Set<Loose>();
  readonly holes: Mark[] = [];
  readonly enginesAt: THREE.Vector3[];
  /** Engines that push, and a jet on the back, are in the rear half: they only take the hits near them. */
  private readonly rear: boolean[];
  /** Rocket aircraft: no fuel left, gliding. */
  dry = false;
  private cooling = 0;

  constructor(private plane: Plane) {
    const at = SHAPES[plane.spec.id].engines;
    this.engines = at.map(() => 1);
    this.enginesAt = at.map((e) => new THREE.Vector3(e.at[0] + (e.pusher ? 4.6 : e.jet && at.length === 1 ? -1.6 : -0.8), e.at[1], e.at[2]));
    this.rear = at.map((e) => !!e.pusher || (!!e.jet && at.length === 1));
  }

  /**
   * A hit at a point in the body frame, taking `share` of the aircraft's strength.
   * Returns what it caused: a part broken off, a fatal hit, or nothing special.
   */
  hit(at: THREE.Vector3, wing: boolean, share: number): Loose | 'fatal' | null {
    const { spec } = this.plane;
    const e = this.enginesAt.findIndex((p, i) => Math.abs(p.y - at.y) < 0.85 && (this.rear[i] ? Math.abs(at.x - p.x) < 1.6 : at.x > p.x - (this.engines.length > 1 ? 3 : 1)));
    if (e >= 0) {
      const before = this.engines[e];
      this.engines[e] = Math.max(0, before - share / STRENGTH.engine);
      if (this.engines[e] < 0.4 && !this.fire && Math.random() < share * 5) this.ignite(this.enginesAt[e]);
      if (before > 0 && this.engines[e] <= 0) this.plane.model.stopEngine?.(e);
      return null;
    }
    if (wing || Math.abs(at.y) > spec.span * 0.09) {
      if (Math.abs(at.y) < spec.span * 0.16 && Math.random() < 0.5) return this.hitTank(at, share);
      const side = at.y > 0 ? 'wingL' : 'wingR';
      return this.wound(side, share / STRENGTH.wing);
    }
    if (at.x < -spec.length * 0.26) {
      if (this.lost.has('tail')) return null;
      this.tail = Math.max(0, this.tail - share / STRENGTH.tail);
      return this.tail <= 0 ? 'tail' : null;
    }
    if (Math.abs(at.x - SHAPES[spec.id].cockpit.x) < spec.length * 0.09 && Math.random() < 0.45) {
      this.cockpit = Math.max(0, this.cockpit - share / STRENGTH.cockpit);
      return this.cockpit <= 0 ? 'fatal' : null;
    }
    return Math.random() < 0.5 ? this.hitTank(at, share) : null;
  }

  /** A blow to a wing: the tip goes first, and only another one takes the wing, unless it is a very hard one. */
  wound(side: 'wingL' | 'wingR', loss: number, whole = false): Loose | null {
    if (this.lost.has(side)) return null;
    const tip = side === 'wingL' ? 'tipL' : 'tipR';
    this[side] = Math.max(0, this[side] - loss);
    if (!whole && !this.lost.has(tip) && this[side] <= TIP_AT) {
      this[side] = Math.max(TIP_LEAVES, this[side]);
      return tip;
    }
    return this[side] <= 0 ? side : null;
  }
  /** Every engine has stopped. */
  get dead(): boolean {
    return this.power <= 0;
  }

  /** Health of the part in the worst state. */
  get worst(): number {
    return Math.min(this.wingL, this.wingR, this.tail, this.cockpit, this.tank, ...this.engines);
  }

  private hitTank(at: THREE.Vector3, share: number): 'fatal' | null {
    this.tank = Math.max(0, this.tank - share / STRENGTH.tank);
    if (this.tank < 0.6 && !this.fire && Math.random() < share * 4) this.ignite(at);
    return this.tank <= 0 ? 'fatal' : null;
  }

  private ignite(at: THREE.Vector3): void {
    this.fire = 0.001;
    this.fireAt.copy(at);
    this.cooling = 0;
  }

  /** Incendiary rounds: sets fire to an engine. */
  alight(): void {
    if (!this.fire) this.ignite(this.enginesAt[0] ?? new THREE.Vector3());
  }
  /** Slow repairs in flight: only of what still works. */
  mend(share: number): void {
    for (let i = 0; i < this.engines.length; i++) if (this.engines[i] > 0) this.engines[i] = Math.min(1, this.engines[i] + share);
    for (const k of ['wingL', 'wingR', 'tail', 'cockpit', 'tank'] as const) if (this[k] > 0) this[k] = Math.min(1, this[k] + share);
  }

  /** Burning: `rush` = flying fast enough to blow the flames out. Returns true while on fire. */
  burn(dt: number, rush: boolean): boolean {
    if (!this.fire) return false;
    this.fire += dt;
    this.cooling = rush ? this.cooling + dt : Math.max(0, this.cooling - dt);
    if (this.cooling > 1.5 || this.fire > 14) this.fire = 0;
    return this.fire > 0;
  }

  repair(share: number): void {
    for (let i = 0; i < this.engines.length; i++) {
      if (this.engines[i] <= 0) this.plane.model.startEngine?.(i);
      this.engines[i] = Math.min(1, this.engines[i] + share);
    }
    for (const k of ['wingL', 'wingR', 'tail', 'cockpit', 'tank'] as const) this[k] = Math.min(1, this[k] + share);
    this.fire = 0;
    for (const h of this.holes.splice(0, Math.ceil(this.holes.length * share))) h.remove();
  }

  /** What is left of the engines, 0..1. */
  get power(): number {
    return this.engines.reduce((a, b) => a + b, 0) / this.engines.length;
  }

  /** Passes the state on to the flight model. */
  apply(time: number): void {
    const a = this.plane.arcade!;
    a.power = this.dead ? 0 : 0.5 + 0.5 * Math.sqrt(this.power);
    if (this.dead) a.boosting = false;
    const tips = (this.lost.has('tipR') ? 1 : 0) - (this.lost.has('tipL') ? 1 : 0), either = this.lost.has('tipL') || this.lost.has('tipR');
    if (this.dry) a.power = 0.36;
    a.agility = 1 - (either ? 0.12 : 0) - 0.3 * (1 - Math.min(this.wingL, this.wingR)) - 0.35 * (1 - this.tail);
    // The damaged wing lifts less and drops (positive = roll right).
    a.pull = (this.wingL - this.wingR) * 0.9 + tips * 0.3;
    // Twins swing towards the dead engine (the first one is on the left).
    if (this.engines.length === 2 && !this.rear[1]) a.pull += (this.engines[0] - this.engines[1]) * 0.4;
    a.pull = THREE.MathUtils.clamp(a.pull, -1, 1);
    a.shake = (1 - this.tail) * Math.sin(time * 9) * 0.5 + (1 - this.power) * Math.sin(time * 23) * 0.12;
  }
}

// ---------- Bullet holes and debris ----------

/** Torn skin round a black hole; several, so that no two neighbours look stamped. */
function holeTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!, r = () => Math.random();
  const soot = g.createRadialGradient(64, 64, 14, 64, 64, 54);
  soot.addColorStop(0, 'rgba(14,12,10,0.6)');
  soot.addColorStop(1, 'rgba(14,12,10,0)');
  g.fillStyle = soot;
  g.fillRect(0, 0, 128, 128);
  // Uneven petals: the same directions for the metal and for the hole inside it.
  const n = 9 + Math.floor(r() * 5), long = 1 + r() * 0.35, turn = r() * 6;
  const petals = Array.from({ length: n * 2 }, (_, i) => ({ a: ((i + (r() - 0.5) * 0.8) / (n * 2)) * Math.PI * 2, k: i % 2 ? 0.95 + r() * 0.55 : 0.72 + r() * 0.16 }));
  const torn = (size: number, spread: number, color: string, dx = 0) => {
    g.fillStyle = color;
    g.beginPath();
    for (const p of petals) {
      const q = size * (1 + (p.k - 1) * spread), x = Math.cos(p.a) * q * long, y = (Math.sin(p.a) * q) / long;
      g.lineTo(64 + dx + x * Math.cos(turn) - y * Math.sin(turn), 64 + dx + x * Math.sin(turn) + y * Math.cos(turn));
    }
    g.closePath();
    g.fill();
  };
  torn(27, 1, '#5d6266', 1.5); // shaded side of the bent metal
  torn(25, 1, '#c3c8cb', -1);
  torn(17.5, 0.6, '#060606');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const holeMaterials = Array.from({ length: 6 }, () => new THREE.MeshLambertMaterial({ map: holeTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide }));
/** Burnt and stripped paint round a hit: what shows from the chase camera, where the holes are too small. */
function scorchTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!, r = () => Math.random();
  const blot = (x: number, y: number, size: number, color: string, alpha: number) => {
    const s = g.createRadialGradient(x, y, 0, x, y, size);
    s.addColorStop(0, `rgba(${color},${alpha})`);
    s.addColorStop(0.55, `rgba(${color},${alpha * 0.6})`);
    s.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = s;
    g.fillRect(0, 0, 128, 128);
  };
  for (let i = 0; i < 9; i++) blot(64 + (r() - 0.5) * 46, 64 + (r() - 0.5) * 46, 14 + r() * 24, '16,13,11', 0.55);
  // Flaked paint: bare metal with ragged edges.
  for (let i = 0; i < 16; i++) {
    const a = r() * 6.28, d = 10 + r() * 30, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, s = 2 + r() * 7;
    g.fillStyle = r() < 0.7 ? '#aeb4b8' : '#5b6064';
    g.beginPath();
    for (let k = 0; k < 7; k++) g.lineTo(x + Math.cos(k * 0.9) * s * (0.5 + r()), y + Math.sin(k * 0.9) * s * (0.4 + r() * 0.8));
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const scorchMaterials = Array.from({ length: 4 }, () => new THREE.MeshLambertMaterial({ map: scorchTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide }));
const holeGeometry = new THREE.PlaneGeometry(1, 1);
const MAX_HOLES = 26;
const Z = new THREE.Vector3(0, 0, 1), dir = new THREE.Vector3(), start = new THREE.Vector3();

/** Whether a flat mark this wide lies on the surface all round, instead of sticking out into the air. */
function fits(on: THREE.Mesh, at: THREE.Vector3, normal: THREE.Vector3, width: number): boolean {
  const side = new THREE.Vector3(1, 0, 0).cross(normal);
  if (side.lengthSq() < 0.01) side.set(0, 1, 0).cross(normal);
  side.normalize();
  const other = normal.clone().cross(side), down = normal.clone().negate(), lift = 0.12;
  return [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => {
    start.copy(at).addScaledVector(side, a * width * 0.4).addScaledVector(other, b * width * 0.4).addScaledVector(normal, lift);
    return meetMesh(on, start, down, lift * 2) !== null;
  });
}

/** Holes in large aircraft are larger, or they would hardly be seen: there the camera is farther away too. */
export const holeScale = (s: { span: number; hull?: unknown }): number => (s.hull ? 2.5 : s.span < 14 ? 1 : Math.min(3, s.span / 9));
/** Half-widths a hole can grow to, m. */
const TEARS = [0.6, 0.46, 0.34, 0.25, 0.18, 0.12, 0.08];

/** A real hole in the painted skin, and another where the bullet comes out if it is near. False for any other surface. */
function tear(p: Plane, damage: Damage, hit: SkinHit, out: THREE.Vector3, dir: THREE.Vector3, size: number, scorch: boolean): boolean {
  const root = p.model.root, large = p.spec ? holeScale(p.spec) : 1;
  const open = (on: SkinHit, normal: THREE.Vector3, radius: number, exit: boolean): boolean => {
    if (!tears(on.object)) return false;
    const most = TEARS.map((r) => r * large).find((r) => fits(on.object, on.point, normal, r * 2.4));
    if (!most) return true; // too near an edge
    const torn = tornOf(on.object, root);
    if (!p.torn?.includes(torn)) (p.torn ??= []).push(torn);
    const mark = torn.add(on.point, normal, Math.min(radius, most), most, scorch ? 0.3 + radius * 1.6 : radius * 1.5, exit);
    if (mark) damage.holes.push(mark);
    return true;
  };
  // Weakened wings tear further.
  const side = root.worldToLocal(hit.point.clone()).y, wing = p.spec && Math.abs(side) > p.spec.span * 0.09 ? damage[side > 0 ? 'wingL' : 'wingR'] : 1;
  const radius = size * (0.24 + Math.random() * 0.2) * (1 + 0.7 * (1 - (wing ?? 1)));
  if (!open(hit, out, radius, false)) return false;
  p.marked = true;
  if (size > 0.3 * large || Math.random() < 0.4) {
    const far = meetSkin(root, hit.point.clone().addScaledVector(dir, 0.03), dir, 0.9 * large);
    if (far) {
      const way = far.normal.clone().transformDirection(far.object.matrixWorld);
      open(far, way.dot(dir) < 0 ? way.negate() : way, radius * (1.05 + Math.random() * 0.4), true);
    }
  }
  return true;
}

/** Leaves a hole where a bullet flying along `vel` meets the skin near `at` (world frame). */
export function bulletHole(p: Plane, damage: Damage, at: THREE.Vector3, vel: THREE.Vector3, size: number, scorch = false): void {
  // The model is only moved when it is drawn: put it where the aircraft is now, or the hole lands beside it.
  if (p.pos) {
    p.holder.position.copy(p.pos);
    p.holder.quaternion.copy(p.quat);
  }
  p.holder.updateMatrixWorld(true);
  dir.copy(vel).sub(p.vel).normalize();
  let hit = meetSkin(p.model.root, start.copy(at).addScaledVector(dir, -4), dir, 12);
  // The shape used for hits is roomier than the aircraft: a bullet that slips past leaves its mark close by.
  for (let i = 0; !hit && p.pos && i < 5; i++) {
    const { length, span, area } = p.spec, inside = p.holder.worldToLocal(start.copy(at)), chord = area / span;
    if (Math.abs(inside.y) > length * 0.07) inside.x = (Math.random() - 0.35) * chord * 0.8;
    else inside.y = (Math.random() - 0.5) * length * 0.05;
    inside.y = THREE.MathUtils.clamp(inside.y, -span * 0.44, span * 0.44);
    inside.z = 0;
    p.holder.localToWorld(inside);
    dir.copy(p.up).multiplyScalar(Math.random() < 0.7 ? -1 : 1).addScaledVector(p.fwd, 0.5).normalize();
    hit = meetSkin(p.model.root, inside.addScaledVector(dir, -5), dir, 10);
  }
  if (!hit) return;
  const n = hit.normal, world = n.clone().transformDirection(hit.object.matrixWorld);
  if (world.dot(dir) > 0) {
    n.negate(); // the far side of a two-sided sheet
    world.negate();
  }
  if (tear(p, damage, hit, world, dir, size, scorch)) return;
  const width = size * 1.35 * (0.8 + Math.random() * 0.7), room = fits(hit.object, hit.point, world, width) ? 1 : fits(hit.object, hit.point, world, width * 0.5) ? 0.5 : 0;
  if (!room) return;
  const hole = new THREE.Mesh(holeGeometry, holeMaterials[Math.floor(Math.random() * holeMaterials.length)]);
  hole.position.copy(hit.object.worldToLocal(hit.point.clone())).addScaledVector(n, 0.006);
  hole.quaternion.setFromUnitVectors(Z, n);
  hole.rotateZ(Math.random() * 6);
  hole.scale.setScalar(width * room);
  hole.renderOrder = 1;
  hole.userData.mark = true;
  if (scorch) {
    // As large as the surface allows.
    const wide = [1.5, 1.1, 0.75, 0.5].find((w) => fits(hit!.object, hit!.point, world, w));
    if (wide) {
      const burnt = new THREE.Mesh(holeGeometry, scorchMaterials[Math.floor(Math.random() * scorchMaterials.length)]);
      burnt.scale.setScalar(wide / (width * room));
      burnt.position.z = -0.003 / (width * room);
      burnt.userData.mark = true;
      hole.add(burnt);
    }
  }
  p.marked = true;
  hit.object.add(hole);
  damage.holes.push({ at: p.model.root.worldToLocal(hit.point.clone()), below: false, radius: width * 0.3, remove: () => void hole.removeFromParent() });
  if (damage.holes.length > MAX_HOLES) damage.holes.shift()!.remove();
}

interface Piece {
  object: THREE.Object3D;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
  /** Large pieces: how far their middle stays above the ground when they come to rest; the rest vanish on touching it. */
  rest?: number;
  /** The aircraft whose fuselage it is. */
  of?: Plane;
}
const MAX_WRECKS = 48;
/** s: how long a fuselage burns where it lies, and an airship; and how many burnt airships stay. */
export const BURNS = 40, AIRSHIP_BURNS = 80;
const MAX_HULKS = lite ? 1 : 2;

/** An airship on the ground: it settles, its skin burns off cell by cell, and the frame gives way. */
interface Hulk { p: Plane; object: THREE.Group; age: number; from: THREE.Quaternion; to: THREE.Quaternion; z: number; ground: number; cells: number; afloat: boolean; fires: { along: number; at: THREE.Vector3 }[] }

/** Parts that have come off, tumbling down. */
export class Debris extends THREE.Group {
  private pieces: Piece[] = [];
  private hulks: Hulk[] = [];
  private scrap = new THREE.BoxGeometry(0.5, 0.35, 0.02);
  private scrapMaterial = new THREE.MeshLambertMaterial({ color: 0x8d9296, side: THREE.DoubleSide });

  dispose(): void {
    this.scrap.dispose();
    this.scrapMaterial.dispose();
  }

  /** Takes a section off an aircraft. */
  breakOff(p: Plane, part: Loose): void {
    const node = p.model.sections?.[part];
    if (!node) return;
    p.holder.updateMatrixWorld(true);
    const side = part === 'wingL' || part === 'tipL' ? 1 : part === 'wingR' || part === 'tipR' ? -1 : 0;
    const vel = p.vel.clone().multiplyScalar(0.75).addScaledVector(p.up, 7).addScaledVector(p.left, side * 9);
    this.loosen(node, vel, new THREE.Vector3(2 + Math.random() * 4, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 4), 14);
    this.scatter(p.pos, p.vel, part === 'tipL' || part === 'tipR' ? 3 : 8);
  }

  /** A large piece comes off, tumbling round its own middle. */
  private loosen(node: THREE.Object3D, vel: THREE.Vector3, spin: THREE.Vector3, life: number, of?: Plane): THREE.Vector3 | null {
    const box = new THREE.Box3().setFromObject(node), pivot = new THREE.Group(), size = box.getSize(new THREE.Vector3());
    if (box.isEmpty()) return null;
    box.getCenter(pivot.position);
    this.add(pivot);
    pivot.updateMatrixWorld(true);
    pivot.attach(node); // keeps where it is in the world
    drawAlone(node);
    this.pieces.push({ object: pivot, vel, spin, life, rest: Math.min(size.x, size.y, size.z) * 0.3, of });
    const wrecks = this.pieces.filter((d) => d.rest !== undefined && d.life > 0);
    if (wrecks.length > MAX_WRECKS) wrecks[0].life = 0;
    return pivot.position;
  }

  /** An aircraft hits the ground: what was still on it breaks off and bounces along, the fuselage too. Returns where that is, as it slides. */
  wreck(p: Plane, lost: ReadonlySet<Loose>): THREE.Vector3 | null {
    p.holder.position.copy(p.pos);
    p.holder.quaternion.copy(p.quat);
    p.holder.updateMatrixWorld(true);
    const r = (k: number) => (Math.random() - 0.5) * 2 * k;
    const thrown = (keep: number, up: number) => new THREE.Vector3(p.vel.x * keep + r(9), p.vel.y * keep + r(9), up * (0.5 + Math.random()));
    for (const part of ['wingL', 'wingR', 'tail'] as const) {
      const node = p.model.sections?.[part];
      if (node && !lost.has(part)) this.loosen(node, thrown(0.3, 13), new THREE.Vector3(r(7), r(7), r(5)), 14 + Math.random() * 4);
    }
    const body = this.loosen(p.model.root, thrown(0.38, 5), new THREE.Vector3(r(3), r(2), r(4)), BURNS + 5, p);
    this.scatter(p.pos, thrown(0.4, 12), 6);
    return body;
  }

  /** An airship comes down: it stays there, burning. Returns the places of its fires, which follow it. */
  hulk(p: Plane, ground: (x: number, y: number) => number | null, afloat: boolean): THREE.Vector3[] {
    const { half, radius } = p.spec.hull!, object = new THREE.Group();
    if (this.hulks.length >= MAX_HULKS) this.remove(this.hulks.shift()!.object);
    object.position.copy(p.pos);
    object.quaternion.copy(p.quat);
    object.add(p.model.root);
    drawAlone(object);
    this.add(object);
    // In the end it lies along the slope.
    const flat = new THREE.Vector3(p.fwd.x, p.fwd.y, 0).normalize(), reach = half * 0.7, here = ground(p.pos.x, p.pos.y) ?? 0;
    const h = (k: number) => ground(p.pos.x + flat.x * k, p.pos.y + flat.y * k) ?? here, bow = h(reach), stern = h(-reach);
    const x = flat.clone().multiplyScalar(2 * reach).setZ(bow - stern).normalize(), y = new THREE.Vector3(0, 0, 1).cross(x).normalize();
    const to = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
    const n = lite ? 4 : 7, fires = Array.from({ length: n }, (_, i) => ({ along: ((i - (n - 1) / 2 + Math.random() * 0.6 - 0.3) / n) * half * 1.7, at: new THREE.Vector3() }));
    this.hulks.push({ p, object, age: 0, from: p.quat.clone(), to, z: p.pos.z, ground: Math.max(here, (bow + stern) / 2), cells: 0, afloat, fires });
    this.settle(this.hulks.at(-1)!, radius);
    return fires.map((f) => f.at);
  }
  private settle(h: Hulk, radius: number): void {
    const ease = (a: number, b: number) => THREE.MathUtils.smoothstep(h.age, a, b), down = ease(0, 5), slump = ease(3, 24), { object: o } = h;
    o.quaternion.slerpQuaternions(h.from, h.to, down);
    // The rings buckle: lower, and a little wider.
    o.scale.set(1, 1 + 0.22 * slump, 1 - 0.58 * slump);
    o.position.z = THREE.MathUtils.lerp(h.z, h.ground + radius * 0.8 * o.scale.z, down) - (h.afloat ? 30 * ease(20, 60) : 0);
    for (const f of h.fires) {
      // All over its part of the hull, never twice in the same place.
      const r = () => Math.random() + Math.random() - 1;
      f.at.set(f.along + r() * 17, r() * radius * 0.9, r() * radius * 0.7 * o.scale.z).applyQuaternion(o.quaternion).add(o.position);
      if (h.afloat) f.at.z = Math.max(0.5, f.at.z); // oil on the water, after it has sunk
    }
  }

  /** Types of aircraft that still lie about: their models can't be freed. */
  types(side: Side): PlaneId[] {
    return [...this.hulks.map((h) => h.p), ...this.pieces.flatMap((d) => d.of ?? [])].filter((p) => p.side === side).map((p) => p.spec.id);
  }

  scatter(at: THREE.Vector3, vel: THREE.Vector3, count: number): void {
    const r = (k: number) => (Math.random() - 0.5) * 2 * k;
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(this.scrap, this.scrapMaterial);
      m.position.set(at.x + r(1.5), at.y + r(1.5), at.z + r(1));
      m.scale.setScalar(0.5 + Math.random() * 1.6);
      this.add(m);
      this.pieces.push({ object: m, vel: vel.clone().multiplyScalar(0.6).add(new THREE.Vector3(r(16), r(16), r(12))), spin: new THREE.Vector3(r(14), r(14), r(14)), life: 3 + Math.random() * 2 });
    }
  }

  step(dt: number, ground: (x: number, y: number) => number | null): void {
    for (const h of [...this.hulks]) {
      h.age += dt;
      // All the skin is gone within some seconds.
      while (h.cells < CELLS && h.age > 1 + h.cells * 1.6) h.p.model.burnCell?.(h.cells++);
      if (h.age > 11 && h.age - dt <= 11) h.p.model.char?.();
      this.settle(h, h.p.spec.hull!.radius);
      if (h.afloat && h.age > 60) {
        this.remove(h.object);
        this.hulks.splice(this.hulks.indexOf(h), 1);
      }
    }
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const d = this.pieces[i], o = d.object;
      d.vel.multiplyScalar(Math.exp(-dt * 0.55));
      d.vel.z -= 9.81 * dt;
      o.position.addScaledVector(d.vel, dt);
      o.rotateX(d.spin.x * dt).rotateY(d.spin.y * dt).rotateZ(d.spin.z * dt);
      const g = ground(o.position.x, o.position.y) ?? -10;
      if ((d.life -= dt) > 0) {
        if (o.position.z > g + (d.rest ?? 0)) continue;
        // Large pieces bounce and slide to a stop; at sea they sink.
        if (d.rest !== undefined && g > 0.6) {
          o.position.z = g + d.rest;
          d.vel.set(d.vel.x * 0.72, d.vel.y * 0.72, d.vel.z < -3 ? -d.vel.z * 0.32 : 0);
          d.spin.multiplyScalar(d.vel.length() < 4 ? 0 : 0.6);
          continue;
        }
      }
      this.remove(o);
      this.pieces.splice(i, 1);
    }
  }
}
