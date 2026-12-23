// Red forces on the ground and at sea in the arcade mode: lorries, anti-aircraft guns and gunboats. They are
// worth points but nothing depends on them; guns and boats shoot at whoever comes near.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Side } from './planes/specs';
import { lorry, type GroundTarget } from './targets';

export type Force = 'truck' | 'gun' | 'boat';
/** Points, strength, and how far off a gun opens fire (m). */
export const FORCES: Record<Force, { points: number; hp: number; range: number; half: [number, number, number] }> = {
  truck: { points: 80, hp: 40, range: 0, half: [3.2, 1.3, 1.6] },
  gun: { points: 140, hp: 55, range: 850, half: [2.6, 2.6, 1.3] },
  boat: { points: 160, hp: 90, range: 750, half: [12, 2.8, 2.6] },
};

const mat = (color: number, roughness = 0.75) => new THREE.MeshStandardMaterial({ color, roughness });
const hull = mat(0x5b1f1b), grey = mat(0x6d747a), dark = mat(0x1d1f21), wood = mat(0x8b6f4a), sand = mat(0x9c8a62, 0.95);
const box = (l: number, w: number, h: number, x: number, y: number, z: number) => new THREE.BoxGeometry(l, w, h).translate(x, y, z + h / 2);
const barrel = (r: number, l: number, tilt: number, x: number, y: number, z: number) => new THREE.CylinderGeometry(r, r, l, 10).rotateZ(-Math.PI / 2).translate(l / 2, 0, 0).rotateY(-tilt).translate(x, y, z);
const add = (g: THREE.Group, m: THREE.Material, ...parts: THREE.BufferGeometry[]) => g.add(new THREE.Mesh(mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!, m));

/** A 24 m gunboat; the origin is at the waterline. */
function boat(): THREE.Group {
  const g = new THREE.Group();
  const plan = (k: number) => {
    const s = new THREE.Shape();
    s.moveTo(-11.5, -2.4 * k);
    s.lineTo(4, -2.7 * k);
    s.quadraticCurveTo(9.5, -2.1 * k, 12.4, 0);
    s.quadraticCurveTo(9.5, 2.1 * k, 4, 2.7 * k);
    s.lineTo(-11.5, 2.4 * k);
    return s;
  };
  const slab = (k: number, h: number, z: number) => new THREE.ExtrudeGeometry(plan(k), { depth: h, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, z);
  add(g, hull, slab(1, 2.1, -0.7));
  add(g, wood, slab(0.95, 0.08, 1.4));
  add(g, grey, box(4.6, 3, 1.7, 0.4, 0, 1.45), box(2.4, 2.4, 1.1, 0.9, 0, 3.15), new THREE.CylinderGeometry(0.06, 0.09, 4, 8).rotateX(Math.PI / 2).translate(-0.6, 0, 5.6));
  add(g, dark, box(0.08, 2.1, 0.55, 2.12, 0, 3.5), box(6.4, 0.75, 0.75, -4.6, 1.75, 1.45), box(6.4, 0.75, 0.75, -4.6, -1.75, 1.45));
  for (const x of [6.6, -8.6]) {
    add(g, grey, new THREE.CylinderGeometry(0.75, 0.9, 0.8, 16).rotateX(Math.PI / 2).translate(x, 0, 1.85));
    add(g, dark, barrel(0.07, 2.6, 0.7, x, 0.16, 2.4), barrel(0.07, 2.6, 0.7, x, -0.16, 2.4));
  }
  return g;
}

/** A gun behind sandbags. */
function gun(): THREE.Group {
  const g = new THREE.Group();
  add(g, sand, ...Array.from({ length: 22 }, (_, i) => {
    const a = (i / 11) * Math.PI * 2 + (i > 10 ? 0.28 : 0);
    return new THREE.SphereGeometry(1, 10, 7).scale(0.36, 0.72, 0.26).rotateZ(a).translate(Math.cos(a) * 2.45, Math.sin(a) * 2.45, i > 10 ? 0.62 : 0.2);
  }));
  add(g, grey, new THREE.CylinderGeometry(0.5, 0.95, 0.9, 14).rotateX(Math.PI / 2).translate(0, 0, 0.45), box(1.1, 0.9, 0.7, -0.1, 0, 0.85));
  add(g, dark, barrel(0.09, 3.6, 0.95, 0.1, 0, 1.3), barrel(0.16, 0.9, 0.95, 0.1, 0, 1.3));
  return g;
}

export function makeForce(kind: Force, side: Side, pos: THREE.Vector3, heading: number): GroundTarget {
  const object = kind === 'boat' ? boat() : kind === 'gun' ? gun() : lorry(), { hp, half } = FORCES[kind];
  object.rotation.z = heading;
  return { kind, side, name: { truck: 'Lorry', gun: 'Gun', boat: 'Gunboat' }[kind], pos, heading, half, hp, maxHp: hp, bulletproof: false, object, lift: 0, burnt: 0, gaps: [], vel: new THREE.Vector3() };
}
