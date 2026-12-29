// Things on the ground: trucks, parked aircraft, pontoon bridges and trenches.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TargetGroup, TargetKind } from './battles';
import type { ModelFactory } from './planes/model';
import { Gear, pontoons } from './gear/gear';
import { Ship } from './ships/ship';
import { SPECS, type PlaneId, type Side } from './planes/specs';

export interface GroundTarget {
  kind: TargetKind;
  side: Side;
  name: string;
  pos: THREE.Vector3;
  heading: number; // radians, counter-clockwise from east
  /** Half extents along, across and up (m). */
  half: [number, number, number];
  hp: number;
  maxHp: number;
  bulletproof: boolean;
  /** What a bullet does to it, if not all. */
  armour?: number;
  afloat?: boolean;
  /** Arcade: the wave isn't over while it stands. */
  vital?: boolean;
  /** Arcade: part of a place, and its wreck stays. */
  fixed?: boolean;
  /** Arcade, in a convoy: how far to the left of its course, m. */
  aside?: number;
  object: THREE.Object3D;
  /** Height of the object's origin above the ground. */
  lift: number;
  burnt: number; // s since it was destroyed
  /** Boats move. */
  vel?: THREE.Vector3;
  /** Bridges: distance along the deck of each gap. */
  gaps: number[];
}

const mat = (color: number) => new THREE.MeshLambertMaterial({ color });

const earth = mat(0x7a6448), burntMat = mat(0x16130f);

function group(parts: { m: THREE.Material; g: THREE.BufferGeometry }[]): THREE.Group {
  const o = new THREE.Group();
  for (const { m, g } of parts) {
    const mesh = new THREE.Mesh(g, m);
    o.add(mesh);
  }
  return o;
}

/** Zigzag trench with a parapet. */
function trench(): THREE.Group {
  const g: THREE.BufferGeometry[] = [];
  for (let i = -4; i <= 4; i++) g.push(new THREE.BoxGeometry(7, 1.4, 0.9).rotateZ(i % 2 ? 0.6 : -0.6).translate(i * 5.6, 0, 0.2));
  return group([{ m: earth, g: mergeGeometries(g)! }]);
}

export const BRIDGE_BAY = 7; // m between pontoons

export function bridge(length: number): THREE.Group {
  return pontoons(Math.round(length / BRIDGE_BAY), BRIDGE_BAY);
}

export function makeTargets(g: TargetGroup, toWorld: (lat: number, lon: number) => THREE.Vector3, models: Map<PlaneId, ModelFactory>): GroundTarget[] {
  const out: GroundTarget[] = [];
  const a = toWorld(...g.line[0]), b = toWorld(...(g.line[1] ?? g.line[0]));
  const along = Math.atan2(b.y - a.y, b.x - a.x);
  const base = { side: g.side, burnt: 0, gaps: [] as number[] };
  for (let i = 0; i < g.count; i++) {
    const pos = a.clone().lerp(b, g.count > 1 ? i / (g.count - 1) : 0);
    if (g.kind === 'truck') {
      // Nose to tail in bunches, a little untidy.
      const off = Math.sin(i * 12.9) * 25;
      pos.x += Math.cos(along) * off + Math.sin(i * 7.7);
      pos.y += Math.sin(along) * off;
      out.push({ ...base, gaps: [], kind: 'truck', name: 'truck', pos, heading: along + Math.sin(i * 5) * 0.05, half: [3.2, 1.3, 1.6], hp: 45, maxHp: 45, bulletproof: false, object: new Gear('truck', g.side === 'nat'), lift: 0 });
    } else if (g.kind === 'parked') {
      const s = SPECS[g.plane!], object = new THREE.Group();
      const root = models.get(g.plane!)!().root;
      root.rotation.y = -0.17; // tail on the ground
      object.add(root);
      out.push({
        ...base, gaps: [], kind: 'parked', name: `parked ${s.nick}`, pos, heading: along + Math.PI / 2, half: [s.length / 2, s.span * 0.3, 1.6],
        hp: 45 + s.hp * 0.5, maxHp: 45 + s.hp * 0.5, bulletproof: false, object, lift: s.id === 'ju52' ? 3.1 : 1.65,
      });
    } else if (g.kind === 'bridge') {
      out.push({
        ...base, gaps: [], kind: 'bridge', name: 'pontoon bridge', pos, heading: THREE.MathUtils.degToRad(90 - g.heading!), half: [g.length! / 2, 2.5, 2],
        hp: 2, maxHp: 2, bulletproof: true, object: bridge(g.length!), lift: 0,
      });
    } else {
      pos.y += Math.sin(i * 4.1) * 60;
      out.push({ ...base, gaps: [], kind: 'positions', name: 'trench', pos, heading: along + Math.sin(i * 3) * 0.3, half: [25, 2, 1], hp: 1e9, maxHp: 1e9, bulletproof: true, object: trench(), lift: 0 });
    }
  }
  for (const t of out) t.object.rotation.z = t.heading;
  return out;
}

/** Blackens a destroyed target. */
export function burn(t: GroundTarget): void {
  if (t.object instanceof Ship) return t.object.char(1);
  if (t.object instanceof Gear) t.object.wreck();
  else t.object.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.material = burntMat;
  });
  if (t.kind === 'plane') t.object.scale.z = 0.7;
  else if (t.kind === 'hangar' || t.kind === 'fuel') t.object.scale.z = 0.38;
}
