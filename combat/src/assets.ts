// What the player defends in the arcade missions: supply ships at anchor, a mountain camp, an airfield or a radar station.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ArcadeRules } from './battles';
import { bridge } from './targets';

export interface Asset {
  name: string;
  pos: THREE.Vector3;
  heading: number; // radians from east
  half: [number, number]; // m, along and across
  hp: number; // 0..100
  object: THREE.Object3D;
  /** Seconds since it was lost. */
  gone: number;
  afloat: boolean;
  /** Share of the damage it takes, if not all. */
  tough?: number;
}

const mat = (color: number, roughness = 0.7) => new THREE.MeshStandardMaterial({ color, roughness });
const hullPaint = mat(0x2b3a47), red = mat(0x7e2a22), deck = mat(0x8b6f4a), white = mat(0xe4e1d6, 0.5), black = mat(0x1a1b1c), buff = mat(0xc89b4a), canvas = mat(0x7d7a58, 0.95), steel = mat(0x9aa3a8, 0.45), wood = mat(0x7a5c39), stone = mat(0xb5a888, 0.95), concrete = mat(0x8f8c84, 0.95);
const box = (l: number, w: number, h: number, x: number, y: number, z: number) => new THREE.BoxGeometry(l, w, h).translate(x, y, z + h / 2);
const tube = (r: number, h: number, x: number, y: number, z: number) => new THREE.CylinderGeometry(r, r, h, 20).rotateX(Math.PI / 2).translate(x, y, z + h / 2);
const add = (g: THREE.Group, m: THREE.Material, ...parts: THREE.BufferGeometry[]) => g.add(new THREE.Mesh(mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!, m));

/** A 100 m cargo steamer; the origin is at the waterline. */
export function ship(paint = hullPaint): THREE.Group {
  const g = new THREE.Group();
  const plan = (k: number, l: number) => {
    const s = new THREE.Shape();
    s.moveTo(-l, -5 * k);
    s.quadraticCurveTo(-l - 5, 0, -l, 5 * k);
    s.bezierCurveTo(-l + 14, 7.4 * k, l - 26, 7.4 * k, l - 8, 4.5 * k);
    s.quadraticCurveTo(l + 1, 2 * k, l + 4, 0);
    s.quadraticCurveTo(l + 1, -2 * k, l - 8, -4.5 * k);
    s.bezierCurveTo(l - 26, -7.4 * k, -l + 14, -7.4 * k, -l, -5 * k);
    return s;
  };
  const slab = (k: number, l: number, h: number, z: number) => new THREE.ExtrudeGeometry(plan(k, l), { depth: h, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, z);
  add(g, red, slab(0.95, 46, 2.6, -2));
  add(g, paint, slab(1, 47, 5.4, 0.6));
  add(g, white, slab(1.01, 47.1, 0.35, 5.6));
  add(g, deck, slab(0.97, 46.6, 0.15, 6));
  // Raised forecastle and poop, hatches, cranes, bridge and funnel.
  add(g, paint, box(13, 7, 2.4, 38, 0, 6), box(12, 9, 2.2, -41, 0, 6));
  for (const x of [25, 14, -20, -31]) add(g, black, box(7.5, 5.4, 1.2, x, 0, 6.1));
  add(g, white, box(15, 10.5, 3, -2, 0, 6.1), box(12, 9.6, 2.8, -2, 0, 9.1), box(6.5, 11.5, 2.7, 1.2, 0, 11.9));
  add(g, black, box(0.12, 9.6, 1, 4.5, 0, 13), box(8.6, 0.1, 0.8, -2, 4.86, 10.2), box(8.6, 0.1, 0.8, -2, -4.86, 10.2));
  add(g, buff, tube(1.75, 7.5, -6, 0, 11.6));
  add(g, black, tube(1.8, 1.5, -6, 0, 18.2));
  for (const x of [19.5, -25.5]) {
    add(g, buff, tube(0.42, 17, x, 0, 6));
    for (const s of [1, -1]) add(g, buff, new THREE.CylinderGeometry(0.16, 0.16, 11, 8).rotateX(Math.PI / 2).rotateY(0.95 * s).translate(x + 4.6 * s, 0, 12));
  }
  for (const s of [1, -1]) add(g, white, ...[-5.5, 1].map((x) => new THREE.SphereGeometry(1, 14, 10).scale(3.2, 1, 0.9).translate(x, s * 6, 10.4))); // lifeboats
  return g;
}

/** Tents, fuel tanks, crates and a radio mast. */
function camp(): THREE.Group {
  const g = new THREE.Group();
  const tent = (x: number, y: number) => {
    const s = new THREE.Shape([new THREE.Vector2(-3.4, 0), new THREE.Vector2(3.4, 0), new THREE.Vector2(2.9, 1.6), new THREE.Vector2(0, 3.7), new THREE.Vector2(-2.9, 1.6)]);
    return new THREE.ExtrudeGeometry(s, { depth: 11, bevelEnabled: false }).rotateX(Math.PI / 2).translate(x, y + 5.5, 0);
  };
  add(g, canvas, ...[-26, -15, -4].flatMap((x) => [tent(x, 10), tent(x, -8)]));
  add(g, steel, ...[14, 24].flatMap((x) => [tube(3.8, 6.5, x, 9, 0), tube(3.8, 6.5, x, -2, 0)]));
  add(g, red, ...[14, 24].flatMap((x) => [tube(3.86, 0.8, x, 9, 4.4), tube(3.86, 0.8, x, -2, 4.4)]));
  add(g, wood, ...Array.from({ length: 16 }, (_, i) => box(2, 2, 1.7, 9 + (i % 6) * 2.6, -13 - Math.floor(i / 6) * 2.5, i % 5 === 0 ? 1.7 : 0)));
  add(g, steel, tube(0.16, 22, 4, 0, 0));
  return g;
}

/** One of the hangars of an airfield, its control tower, or its fuel and crates. They stand on deep footings: no field is quite level. */
function airfield(i: number): THREE.Group {
  const g = new THREE.Group();
  if (i === 0) {
    // Two arched hangars, their doors to the front.
    for (const y of [-15, 15]) {
      const arch = new THREE.Shape();
      arch.absarc(0, 0, 11, 0, Math.PI);
      add(g, steel, new THREE.ExtrudeGeometry(arch, { depth: 34, bevelEnabled: false, curveSegments: 20 }).rotateX(Math.PI / 2).rotateZ(Math.PI / 2).translate(-17, y, 1));
      add(g, concrete, box(36, 24, 8, 0, y, -7));
      add(g, black, box(0.3, 14, 7, 17.1, y, 1));
      add(g, white, box(0.35, 0.5, 7, 17.1, y, 1), box(0.35, 14.8, 0.5, 17.1, y, 8));
    }
  } else if (i === 1) {
    add(g, concrete, box(30, 18, 8, 0, 0, -7));
    add(g, white, box(20, 11, 7, -3, 0, 1), box(7, 7, 13, 6, 0, 1));
    add(g, black, box(20.2, 11.2, 1.1, -3, 0, 3.6), box(8.6, 8.6, 2.6, 6, 0, 14.2));
    add(g, red, box(9.2, 9.2, 0.6, 6, 0, 16.8), box(20.6, 11.6, 0.5, -3, 0, 8));
    add(g, steel, tube(0.12, 9, 6, 0, 17.4), ...[-12, -9, -6].map((x) => tube(0.7, 1.8, x, 8.2, 1)));
  } else {
    add(g, concrete, box(40, 26, 8, 0, 0, -7));
    add(g, steel, ...[-12, -2].flatMap((x) => [tube(4, 7, x, 6, 1), tube(4, 7, x, -6, 1)]));
    add(g, red, ...[-12, -2].flatMap((x) => [tube(4.06, 0.8, x, 6, 5.8), tube(4.06, 0.8, x, -6, 5.8)]));
    add(g, wood, ...Array.from({ length: 14 }, (_, k) => box(2.2, 2.2, 1.9, 7 + (k % 5) * 2.7, 6 - Math.floor(k / 5) * 4.4, 1 + (k % 4 === 0 ? 1.9 : 0))));
  }
  return g;
}

/** A radar: a lattice tower with its aerial, and a hut. */
function station(): THREE.Group {
  const g = new THREE.Group(), H = 26, bar = (a: [number, number, number], b: [number, number, number], r: number) => {
    const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), dir = to.clone().sub(from);
    return new THREE.CylinderGeometry(r, r, dir.length(), 6).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())).translate(...from.add(to).multiplyScalar(0.5).toArray());
  };
  add(g, concrete, box(30, 20, 9, 0, 0, -8));
  add(g, white, box(11, 8, 4.2, -8, 0, 1));
  add(g, red, box(11.8, 8.8, 0.5, -8, 0, 5.2));
  add(g, black, box(0.1, 1.6, 2.6, -2.45, 0, 1), box(5, 0.1, 1.2, -9, 4.02, 2.8));
  const legs = [[1, 1], [1, -1], [-1, -1], [-1, 1]], wide = (z: number) => 3.4 - (2.2 * z) / H, at = (k: number, z: number): [number, number, number] => [7 + legs[k % 4][0] * wide(z), legs[k % 4][1] * wide(z), 1 + z], lattice: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 4; k++) {
    lattice.push(bar(at(k, 0), at(k, H), 0.2));
    for (let z = 0; z < H - 1; z += H / 6) lattice.push(bar(at(k, z), at(k + 1, z + H / 6), 0.1), bar(at(k + 1, z), at(k, z + H / 6), 0.1), bar(at(k, z + H / 6), at(k + 1, z + H / 6), 0.1));
  }
  add(g, steel, ...lattice);
  // The aerial: a wide curved grid.
  add(g, buff, ...Array.from({ length: 9 }, (_, i) => bar([7 + Math.abs(i - 4) ** 2 * 0.12, (i - 4) * 1.9, H + 1], [7 + Math.abs(i - 4) ** 2 * 0.12, (i - 4) * 1.9, H + 7], 0.11)),
    ...Array.from({ length: 5 }, (_, j) => Array.from({ length: 8 }, (_, i) => bar([7 + Math.abs(i - 4) ** 2 * 0.12, (i - 4) * 1.9, H + 1 + j * 1.5], [7 + Math.abs(i - 3) ** 2 * 0.12, (i - 3) * 1.9, H + 1 + j * 1.5], 0.11))).flat());
  return g;
}

/** The bridge of Amposta: two stone arches, and between them the deck, hung from cables. The deck, in pieces that can fall, comes first; the arches always stand. */
function suspension(): THREE.Group {
  const g = new THREE.Group(), L = 134, N = 24, DECK = 7.5, TOP = 23, bay = L / N;
  const cable = (x: number) => DECK + 2.2 + (TOP - DECK - 2.2) * ((2 * x) / L) ** 2;
  const rod = (x0: number, z0: number, x1: number, z1: number, y: number, r: number) => {
    const long = Math.hypot(x1 - x0, z1 - z0);
    return new THREE.CylinderGeometry(r, r, long, 6).rotateZ(-Math.PI / 2).rotateY(-Math.atan2(z1 - z0, x1 - x0)).translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  };
  for (let i = 0; i < N; i++) {
    const x = (i + 0.5) * bay - L / 2, o = new THREE.Group();
    add(o, wood, box(bay - 0.08, 6.4, 0.3, x, 0, DECK));
    add(o, steel, ...[3.4, -3.4].flatMap((y) => [box(bay, 0.35, 1.5, x, y, DECK - 0.6), box(bay, 0.1, 0.1, x, y, DECK + 1.5), rod(x - bay / 2, cable(x - bay / 2), x + bay / 2, cable(x + bay / 2), y, 0.17), rod(x, DECK, x, cable(x), y, 0.06)]));
    g.add(o);
  }
  const towers = new THREE.Group();
  for (const s of [1, -1]) {
    const x = s * (L / 2 + 2.5);
    // A gate in the middle, on deep footings.
    add(towers, stone, box(5, 3.6, 38, x, 5.6, -14), box(5, 3.6, 38, x, -5.6, -14), box(5, 14.8, 6, x, 0, 17), box(6, 16, 1, x, 0, 23), box(5.6, 15.4, 0.8, x, 0, 16.2), box(26, 9, 14, x + s * 15.5, 0, -6.2));
    add(towers, steel, ...[3.4, -3.4].map((y) => rod(s * L / 2, TOP, s * (L / 2 + 30), DECK, y, 0.17)));
  }
  g.add(towers);
  return g;
}

const NAMES = {
  ships: ['Mercè', 'Montserrat', 'Eulàlia'],
  camp: ['West camp', 'Fuel depot', 'East camp'],
  airfield: ['Hangars', 'Control tower', 'Fuel depot'],
  station: ['South radar', 'West radar', 'North radar'],
  bridges: ['North bridge', 'Middle bridge', 'South bridge'],
  suspension: ['The bridge'],
  yards: ['Sagrera yard', 'Clot station', 'Glòries station'],
};
const HALF: Record<keyof typeof NAMES, [number, number]> = { ships: [50, 7], camp: [30, 16], airfield: [20, 16], station: [14, 10], bridges: [100, 3], suspension: [67, 4], yards: [70, 70] };

/** What there is to defend: three things around `at`, or where `sites` says. */
export function makeAssets({ assets: kind, at, sites }: ArcadeRules): Asset[] {
  if (kind === 'none') return [];
  const afloat = kind === 'ships';
  return NAMES[kind].map((name, i) => {
    const k = i - 1, site = sites?.[i], heading = site?.[2] ?? (afloat ? 0.75 + k * 0.12 : k * 0.5);
    const object = afloat ? ship() : kind === 'camp' ? camp() : kind === 'station' ? station() : kind === 'bridges' ? bridge(200) : kind === 'suspension' ? suspension() : kind === 'yards' ? new THREE.Group() : airfield(i);
    const pos = site ? new THREE.Vector3(site[0], site[1], 0) : new THREE.Vector3(at[0] + k * 330, at[1] + k * (afloat ? 300 : 60) + (k ? 0 : -70), 0);
    object.rotation.z = heading;
    object.traverse((o) => (o.castShadow = false));
    return { name, pos, heading, half: HALF[kind], hp: 100, object, gone: 0, afloat, ...(kind === 'suspension' && { tough: 0.42 }), ...(kind === 'yards' && { tough: 0.42 }) };
  });
}
