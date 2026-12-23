// What the player defends in the arcade missions: supply ships at anchor, or a mountain camp.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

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
}

const mat = (color: number, roughness = 0.7) => new THREE.MeshStandardMaterial({ color, roughness });
const hullPaint = mat(0x2b3a47), red = mat(0x7e2a22), deck = mat(0x8b6f4a), white = mat(0xe4e1d6, 0.5), black = mat(0x1a1b1c), buff = mat(0xc89b4a), canvas = mat(0x7d7a58, 0.95), steel = mat(0x9aa3a8, 0.45), wood = mat(0x7a5c39);
const box = (l: number, w: number, h: number, x: number, y: number, z: number) => new THREE.BoxGeometry(l, w, h).translate(x, y, z + h / 2);
const tube = (r: number, h: number, x: number, y: number, z: number) => new THREE.CylinderGeometry(r, r, h, 20).rotateX(Math.PI / 2).translate(x, y, z + h / 2);
const add = (g: THREE.Group, m: THREE.Material, ...parts: THREE.BufferGeometry[]) => g.add(new THREE.Mesh(mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!, m));

/** A 100 m cargo steamer; the origin is at the waterline. */
function ship(): THREE.Group {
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
  add(g, hullPaint, slab(1, 47, 5.4, 0.6));
  add(g, white, slab(1.01, 47.1, 0.35, 5.6));
  add(g, deck, slab(0.97, 46.6, 0.15, 6));
  // Raised forecastle and poop, hatches, cranes, bridge and funnel.
  add(g, hullPaint, box(13, 7, 2.4, 38, 0, 6), box(12, 9, 2.2, -41, 0, 6));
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

/** Three ships at anchor or three parts of the camp around (east, north), in metres. */
export function makeAssets(kind: 'ships' | 'camp' | 'none', at: [number, number]): Asset[] {
  if (kind === 'none') return [];
  const names = kind === 'ships' ? ['Mercè', 'Montserrat', 'Eulàlia'] : ['West camp', 'Fuel depot', 'East camp'];
  return names.map((name, i) => {
    const k = i - 1, heading = kind === 'ships' ? 0.75 + k * 0.12 : k * 0.5;
    const object = kind === 'ships' ? ship() : camp();
    const pos = new THREE.Vector3(at[0] + k * 330, at[1] + k * (kind === 'ships' ? 300 : 60) + (k ? 0 : -70), 0);
    object.rotation.z = heading;
    object.traverse((o) => (o.castShadow = false));
    return { name, pos, heading, half: kind === 'ships' ? [50, 7] : [30, 16], hp: 100, object, gone: 0, afloat: kind === 'ships' };
  });
}
