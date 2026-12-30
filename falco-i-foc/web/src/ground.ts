// The enemy's forces on the ground and at sea in the arcade mode, from lorries to a cruiser. Most of them shoot at
// whoever comes near, each in its own way: shells that burst, streams of tracers, or rockets that follow you.
// Some are only worth points; others are what a mission is about (convoys, and the airfield of Girona).
import * as THREE from 'three';
import { Gear } from './gear/gear';
import type { GearId } from './gear/models';
import type { Side } from './planes/specs';
import { Ship } from './ships/ship';
import type { GroundTarget } from './targets';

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
  boat: { name: 'Gunboat', points: 160, hp: 90, half: [12, 2.7, 2.6], range: 750, afloat: true },
  tank: { name: 'Tank', points: 200, hp: 95, half: [3.4, 1.7, 1.4], armour: 0.35, stream: 520, rounds: 9 },
  flak: { name: 'Flak lorry', points: 180, hp: 50, half: [3.4, 1.4, 1.7], stream: 900, rounds: 22 },
  rockets: { name: 'Rocket battery', points: 260, hp: 70, half: [3.6, 2.4, 2], rocket: 1900 },
  fuel: { name: 'Fuel tank', points: 120, hp: 70, half: [5.2, 5.2, 3.6] },
  hangar: { name: 'Hangar', points: 500, hp: 260, half: [18, 12, 5.5], armour: 0.45 },
  plane: { name: 'Parked aircraft', points: 150, hp: 40, half: [4.5, 4, 1.6] },
  freighter: { name: 'Freighter', points: 500, hp: 300, half: [50, 7, 5], armour: 0.22, stream: 480, rounds: 8, afloat: true },
  destroyer: { name: 'Destroyer', points: 700, hp: 360, half: [51, 4.9, 5], armour: 0.16, range: 1100, bursts: 2, stream: 800, rounds: 18, afloat: true },
  cruiser: { name: 'Cruiser', points: 2500, hp: 1100, half: [88, 8.3, 7], armour: 0.1, range: 1500, bursts: 4, stream: 950, rounds: 26, rocket: 2200, afloat: true },
};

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

let launched = 0;
/** `parked`: the aircraft, for kind 'plane'. */
export function makeForce(kind: Force, side: Side, pos: THREE.Vector3, heading: number, parked?: THREE.Object3D): GroundTarget {
  const { hp, half, armour, name, afloat } = FORCES[kind], foc = side === 'nat', land = (what: GearId) => () => new Gear(what, foc), object = {
    truck: land('truck'), gun: land('gun'), tank: land(foc ? 'panzer' : 't34'), flak: land('flak'), rockets: land('rockets'), fuel: land('fuel'), hangar: land('hangar'),
    plane: () => parked ?? new THREE.Group(),
    // The ships of each side have their own paint; those of a convoy, their own names.
    boat: () => new Ship('launch', side === 'nat' ? 0 : 1), freighter: () => new Ship('freighter', side === 'nat' ? 2 : 1, launched++),
    destroyer: () => new Ship('destroyer', side === 'nat' ? 1 : 0, launched++), cruiser: () => new Ship('cruiser', side === 'nat' ? 1 : 0),
  }[kind]();
  object.rotation.z = heading;
  return { kind, side, name, pos, heading, half, hp, maxHp: hp, bulletproof: false, armour, afloat, object, lift: 0, burnt: 0, gaps: [], vel: new THREE.Vector3() };
}
