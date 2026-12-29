// Things on the ground: trucks, parked aircraft, pontoon bridges and trenches.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { TargetGroup, TargetKind } from './battles';
import type { ModelFactory } from './planes/model';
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
const box = (l: number, w: number, h: number, x: number, y: number, z: number) => new THREE.BoxGeometry(l, w, h).translate(x, y, z);

const olive = mat(0x5a5a42), canvasCover = mat(0x8a8468), black = mat(0x1c1c1a), wood = mat(0x8b7350), earth = mat(0x7a6448), burntMat = mat(0x16130f);
const truckParts = [
  { m: olive, g: mergeGeometries([box(1.9, 1.7, 1.0, 1.9, 0, 1.0), box(1.3, 1.9, 1.7, 0.7, 0, 1.45), box(5.6, 1.7, 0.25, 0, 0, 0.65)])! },
  { m: canvasCover, g: box(3.3, 2.1, 1.75, -1.55, 0, 1.75) },
  { m: black, g: mergeGeometries([[1.9, 0.85], [1.9, -0.85], [-1.7, 0.85], [-1.7, -0.85]].map(([x, y]) => new THREE.CylinderGeometry(0.42, 0.42, 0.3, 12).translate(x, y, 0.42)))! },
];
const pontoon = new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).rotateX(Math.PI / 2).scale(1.1, 4.2, 1.1);

function group(parts: { m: THREE.Material; g: THREE.BufferGeometry }[]): THREE.Group {
  const o = new THREE.Group();
  for (const { m, g } of parts) {
    const mesh = new THREE.Mesh(g, m);
    o.add(mesh);
  }
  return o;
}

export const lorry = (): THREE.Group => group(truckParts);

/** Zigzag trench with a parapet. */
function trench(): THREE.Group {
  const g: THREE.BufferGeometry[] = [];
  for (let i = -4; i <= 4; i++) g.push(new THREE.BoxGeometry(7, 1.4, 0.9).rotateZ(i % 2 ? 0.6 : -0.6).translate(i * 5.6, 0, 0.2));
  return group([{ m: earth, g: mergeGeometries(g)! }]);
}

export const BRIDGE_BAY = 7; // m between pontoons

export function bridge(length: number): THREE.Group {
  const o = new THREE.Group();
  const n = Math.round(length / BRIDGE_BAY);
  for (let i = 0; i < n; i++) {
    const bay = group([
      { m: wood, g: box(BRIDGE_BAY - 0.15, 3.4, 0.25, 0, 0, 1.25) },
      { m: wood, g: mergeGeometries([box(BRIDGE_BAY, 0.12, 0.7, 0, 1.6, 1.7), box(BRIDGE_BAY, 0.12, 0.7, 0, -1.6, 1.7)])! },
      { m: black, g: pontoon.clone().translate(0, 0, 1.1) },
    ]);
    bay.position.x = (i - (n - 1) / 2) * BRIDGE_BAY;
    o.add(bay);
  }
  return o;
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
      out.push({ ...base, gaps: [], kind: 'truck', name: 'truck', pos, heading: along + Math.sin(i * 5) * 0.05, half: [3.2, 1.3, 1.6], hp: 45, maxHp: 45, bulletproof: false, object: group(truckParts), lift: 0 });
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
  t.object.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.material = burntMat;
  });
  if (['truck', 'flak', 'tank', 'plane'].includes(t.kind)) t.object.scale.z = 0.7;
  else if (t.kind === 'hangar' || t.kind === 'fuel') t.object.scale.z = 0.38;
}
