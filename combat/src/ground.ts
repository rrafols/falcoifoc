// The enemy's forces on the ground and at sea in the arcade mode, from lorries to a cruiser. Most of them shoot at
// whoever comes near, each in its own way: shells that burst, streams of tracers, or rockets that follow you.
// Some are only worth points; others are what a mission is about (convoys, and the airfield of Girona).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Side } from './planes/specs';
import { ship } from './assets';
import { lorry, type GroundTarget } from './targets';

export type Force = 'truck' | 'gun' | 'boat' | 'tank' | 'flak' | 'rockets' | 'fuel' | 'hangar' | 'plane' | 'freighter' | 'destroyer' | 'cruiser';
export interface ForceSpec {
  name: string;
  points: number;
  hp: number;
  /** Along, across and up from the middle, m. */
  half: [number, number, number];
  /** What a bullet does to it, if not all; bombs, missiles and torpedoes always do all of theirs. */
  armour?: number;
  /** m: how far off it fires shells that burst, and how many guns do. */
  range?: number;
  bursts?: number;
  /** m: how far off it fires streams of tracers, and how many bullets each has. */
  stream?: number;
  rounds?: number;
  /** m: how far off it launches rockets. */
  rocket?: number;
  afloat?: boolean;
}
export const FORCES: Record<Force, ForceSpec> = {
  truck: { name: 'Lorry', points: 80, hp: 40, half: [3.2, 1.3, 1.6] },
  gun: { name: 'Gun', points: 140, hp: 55, half: [2.6, 2.6, 1.3], range: 850 },
  boat: { name: 'Gunboat', points: 160, hp: 90, half: [12, 2.8, 2.6], range: 750, afloat: true },
  tank: { name: 'Tank', points: 200, hp: 95, half: [3.4, 1.7, 1.4], armour: 0.35, stream: 520, rounds: 9 },
  flak: { name: 'Flak lorry', points: 180, hp: 50, half: [3.4, 1.4, 1.7], stream: 900, rounds: 22 },
  rockets: { name: 'Rocket battery', points: 260, hp: 70, half: [3.6, 2.4, 2], rocket: 1900 },
  fuel: { name: 'Fuel tank', points: 120, hp: 70, half: [5.2, 5.2, 3.6] },
  hangar: { name: 'Hangar', points: 500, hp: 260, half: [18, 12, 5.5], armour: 0.45 },
  plane: { name: 'Parked aircraft', points: 150, hp: 40, half: [4.5, 4, 1.6] },
  freighter: { name: 'Freighter', points: 500, hp: 300, half: [50, 7, 5], armour: 0.22, stream: 480, rounds: 8, afloat: true },
  destroyer: { name: 'Destroyer', points: 700, hp: 360, half: [48, 5, 5], armour: 0.16, range: 1100, bursts: 2, stream: 800, rounds: 18, afloat: true },
  cruiser: { name: 'Cruiser', points: 2500, hp: 1100, half: [82, 8.5, 7], armour: 0.1, range: 1500, bursts: 4, stream: 950, rounds: 26, rocket: 2200, afloat: true },
};

const mat = (color: number, roughness = 0.75) => new THREE.MeshStandardMaterial({ color, roughness });
const hull = mat(0x5b1f1b), grey = mat(0x6d747a), dark = mat(0x1d1f21), wood = mat(0x8b6f4a), sand = mat(0x9c8a62, 0.95), olive = mat(0x565a3e, 0.85), white = mat(0xd9d6ca, 0.6), steel = mat(0x7e878d, 0.55), rust = mat(0x4a2f28, 0.85);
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

/** Wheels or rollers along both sides. */
const wheels = (xs: number[], y: number, r: number, w = 0.32) => xs.flatMap((x) => [y, -y].map((side) => new THREE.CylinderGeometry(r, r, w, 14).translate(x, side, r)));

function tank(): THREE.Group {
  const g = new THREE.Group();
  const hullSide = new THREE.Shape([[-3.2, 0.9], [-2.9, 1.55], [1.7, 1.55], [3.1, 1.05], [2.8, 0.6], [-2.8, 0.6]].map(([x, z]) => new THREE.Vector2(x, z)));
  add(g, olive, new THREE.ExtrudeGeometry(hullSide, { depth: 2, bevelEnabled: false }).rotateX(Math.PI / 2).translate(0, 1, 0), new THREE.CylinderGeometry(0.95, 1.2, 0.75, 14).rotateX(Math.PI / 2).translate(-0.2, 0, 1.95), new THREE.CylinderGeometry(0.4, 0.4, 0.25, 12).rotateX(Math.PI / 2).translate(-0.6, 0.3, 2.42), box(5.9, 0.55, 0.12, 0, 1.3, 1.25), box(5.9, 0.55, 0.12, 0, -1.3, 1.25));
  add(g, dark, ...[1.3, -1.3].flatMap((y) => [box(5, 0.5, 0.12, 0, y, 0), box(5.4, 0.5, 0.12, 0, y, 1.05)]), ...wheels([-2.5, -1.5, -0.5, 0.5, 1.5, 2.5], 1.3, 0.48, 0.46), barrel(0.09, 3.1, 0.12, 0.7, 0, 2));
  return g;
}

/** A lorry with a quadruple gun on its back. */
function flakLorry(): THREE.Group {
  const g = new THREE.Group();
  add(g, olive, box(1.7, 1.8, 0.9, 2.4, 0, 0.75), box(1.3, 2, 1.6, 1.1, 0, 0.75), box(4, 2.3, 0.25, -1.6, 0, 0.95), box(4, 0.08, 0.5, -1.6, 1.15, 1.2), box(4, 0.08, 0.5, -1.6, -1.15, 1.2));
  add(g, dark, ...wheels([2.3, -0.8, -2.4], 0.95, 0.48), ...[0.42, 0.2, -0.2, -0.42].map((y, i) => barrel(0.06, 2.5, 0.75, -1.4, y, i % 3 ? 2.35 : 2.05)));
  add(g, grey, new THREE.CylinderGeometry(0.45, 0.7, 0.9, 12).rotateX(Math.PI / 2).translate(-1.7, 0, 1.6), box(0.1, 1.7, 1.1, -0.95, 0, 1.55));
  return g;
}

/** Six rockets on a ramp behind sandbags. */
function rockets(): THREE.Group {
  const g = new THREE.Group();
  add(g, sand, ...[-1, 1].flatMap((s) => Array.from({ length: 7 }, (_, i) => new THREE.SphereGeometry(1, 10, 7).scale(0.72, 0.36, 0.3).translate(-3 + i * 1, s * 2.3, 0.2 + (i % 2) * 0.3))));
  add(g, grey, box(4.2, 1.8, 0.25, -0.4, 0, 0.25), box(0.25, 1.6, 2, 1, 0, 0.3), box(4.4, 1.9, 0.14, 0, 0, -0.07).rotateY(-0.6).translate(-0.2, 0, 1.5));
  for (const y of [-0.62, 0, 0.62]) for (const up of [0.28, 0.74]) {
    const at = (x: number, r: number, l: number, tip = r) => new THREE.CylinderGeometry(tip, r, l, 10).rotateZ(-Math.PI / 2).translate(x, y, up).rotateY(-0.6).translate(-0.2, 0, 1.5);
    add(g, white, at(0, 0.17, 3.4));
    add(g, hull, at(2, 0.17, 0.6, 0.01), at(-1.5, 0.24, 0.3));
  }
  return g;
}

function fuelTank(): THREE.Group {
  const g = new THREE.Group(), drum = (r: number, h: number, z: number) => new THREE.CylinderGeometry(r, r, h, 28).rotateX(Math.PI / 2).translate(0, 0, z + h / 2);
  add(g, sand, drum(5.6, 5, -4.6));
  add(g, white, drum(5, 6.2, 0.4), new THREE.ConeGeometry(5.1, 0.9, 28).rotateX(Math.PI / 2).translate(0, 0, 7.05));
  add(g, hull, drum(5.06, 0.9, 4.6));
  add(g, dark, box(0.5, 0.12, 6.8, 5.05, 0.3, 0.4), box(0.5, 0.12, 6.8, 5.05, -0.3, 0.4));
  return g;
}

/** An arched hangar with its doors open, on deep footings; it looks along +x. */
function hangar(): THREE.Group {
  const g = new THREE.Group(), L = 34, R = 11.5, arch = (r: number, hole: number) => {
    const s = new THREE.Shape();
    s.absarc(0, 0, r, 0, Math.PI);
    s.lineTo(-hole, 0);
    s.absarc(0, 0, hole, Math.PI, 0, true);
    s.lineTo(r, 0);
    return s;
  };
  const along = (s: THREE.Shape, depth: number, x: number) => new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 22 }).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(x, 0, 0.4);
  add(g, sand, box(L + 14, R * 2 + 3, 6, 5, 0, -5.6));
  add(g, olive, along(arch(R, R - 0.4), L, -L / 2));
  add(g, grey, ...Array.from({ length: 7 }, (_, i) => along(arch(R + 0.25, R - 0.1), 0.5, -L / 2 + (i * (L - 0.5)) / 6)));
  const back = new THREE.Shape();
  back.absarc(0, 0, R - 0.2, 0, Math.PI);
  add(g, dark, along(back, 0.3, -L / 2 + 0.6), box(L - 1, R * 2 - 1, 0.1, 0, 0, 0.42));
  // The nose of what is inside.
  add(g, hull, new THREE.SphereGeometry(1, 14, 10).scale(3, 0.75, 0.8).translate(9, 0, 2.3), box(1.6, 11, 0.18, 8.4, 0, 1.9));
  add(g, dark, box(0.12, 0.16, 3, 12, 0, 0.9));
  return g;
}

/** A warship `long` m from bow to stern, with so many turrets; the origin is at the waterline. */
function warship(long: number, turrets: number[], funnels: number[]): THREE.Group {
  const g = new THREE.Group(), l = long / 2, w = long * 0.052, plan = (k: number, bow = 1) => {
    const s = new THREE.Shape();
    s.moveTo(-l, -w * 0.6 * k);
    s.quadraticCurveTo(-l - 2, 0, -l, w * 0.6 * k);
    s.bezierCurveTo(-l * 0.6, w * k, l * 0.2, w * 1.02 * k, l * 0.62, w * 0.62 * k);
    s.quadraticCurveTo(l * 0.88, w * 0.3 * k, l * bow, 0);
    s.quadraticCurveTo(l * 0.88, -w * 0.3 * k, l * 0.62, -w * 0.62 * k);
    s.bezierCurveTo(l * 0.2, -w * 1.02 * k, -l * 0.6, -w * k, -l, -w * 0.6 * k);
    return s;
  };
  const slab = (k: number, h: number, z: number, bow = 1) => new THREE.ExtrudeGeometry(plan(k, bow), { depth: h, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, z);
  const z = long * 0.045, k = long / 96;
  add(g, hull, slab(0.95, 2.4, -2, 0.96));
  add(g, steel, slab(1, z, 0.4, 0.98), slab(1.02, 0.3, z + 0.1));
  add(g, wood, slab(0.96, 0.1, z + 0.36, 0.98));
  const top = z + 0.45;
  add(g, steel, box(16 * k, 5.6 * k, 3 * k, l * 0.25, 0, top), box(9 * k, 5 * k, 3 * k, l * 0.27, 0, top + 3 * k), box(6 * k, 6.4 * k, 2.2 * k, l * 0.28, 0, top + 6 * k), box(20 * k, 4 * k, 2.4 * k, -l * 0.18, 0, top), box(5 * k, 3.4 * k, 4 * k, -l * 0.36, 0, top + 2 * k));
  add(g, dark, box(0.15, 5.4 * k, 0.8 * k, l * 0.28 + 3.02 * k, 0, top + 6.9 * k), ...funnels.map((x) => new THREE.CylinderGeometry(1.5 * k, 1.5 * k, 1.2 * k, 16).rotateX(Math.PI / 2).translate(x * l, 0, top + 9.4 * k)));
  add(g, steel, ...funnels.map((x) => new THREE.CylinderGeometry(1.45 * k, 1.7 * k, 7 * k, 16).rotateX(Math.PI / 2).translate(x * l, 0, top + 5.4 * k)), new THREE.CylinderGeometry(0.12 * k, 0.28 * k, 15 * k, 8).rotateX(Math.PI / 2).translate(l * 0.2, 0, top + 13 * k), box(0.2, 5 * k, 0.2, l * 0.2, 0, top + 16 * k));
  for (const x of turrets) {
    const fore = x > 0 ? 1 : -1, high = Math.abs(x) < 0.55 ? 1.9 * k : 0;
    add(g, steel, new THREE.CylinderGeometry(2 * k, 2.2 * k, 1.2 * k + high, 18).rotateX(Math.PI / 2).translate(x * l, 0, top + (1.2 * k + high) / 2), box(4.2 * k, 3.4 * k, 1.8 * k, x * l, 0, top + 1.1 * k + high));
    add(g, dark, ...[0.7, -0.7].map((y) => barrel(0.2 * k, 6 * k, 0.32, 0, 0, 0).rotateZ(fore > 0 ? 0 : Math.PI).translate(x * l + fore * 1.8 * k, y * k, top + 2.1 * k + high)));
  }
  add(g, dark, ...[1, -1].flatMap((s) => [-0.02, -0.3].map((x) => barrel(0.1 * k, 2.6 * k, 0.8, x * l, s * 3 * k, top + 3.4 * k))));
  return g;
}

/** A strip of beaten earth with its marks; arcade.ts lays it over the ground, point by point. */
export function runway(long: number, wide: number): THREE.Mesh {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = 1024;
  c.height = 64;
  g.fillStyle = '#8f8468';
  g.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(${i % 2 ? '60,50,36' : '190,178,150'},${0.05 + Math.random() * 0.1})`;
    g.fillRect(Math.random() * c.width, Math.random() * c.height, 6 + Math.random() * 40, 1 + Math.random() * 2);
  }
  g.fillStyle = 'rgba(236,232,216,0.8)';
  for (let x = 70; x < c.width - 70; x += 54) g.fillRect(x, 31, 26, 2);
  for (const x of [16, c.width - 44]) for (let k = 0; k < 6; k++) g.fillRect(x, 6 + k * 9, 28, 5);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const o = new THREE.Mesh(new THREE.PlaneGeometry(long, wide, Math.round(long / 10), 3), new THREE.MeshLambertMaterial({ map, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
  o.frustumCulled = false;
  return o;
}

/** `parked`: the aircraft, for kind 'plane'. */
export function makeForce(kind: Force, side: Side, pos: THREE.Vector3, heading: number, parked?: THREE.Object3D): GroundTarget {
  const { hp, half, armour, name, afloat } = FORCES[kind], object = {
    truck: lorry, gun, boat, tank, flak: flakLorry, rockets, fuel: fuelTank, hangar, plane: () => parked ?? new THREE.Group(),
    freighter: () => ship(rust), destroyer: () => warship(96, [0.72, 0.5, -0.62, -0.82], [0.06, -0.1]), cruiser: () => warship(166, [0.74, 0.54, -0.56, -0.76], [0.05, -0.12]),
  }[kind]();
  object.rotation.z = heading;
  return { kind, side, name, pos, heading, half, hp, maxHp: hp, bulletproof: false, armour, afloat, object, lift: 0, burnt: 0, gaps: [], vel: new THREE.Vector3() };
}
