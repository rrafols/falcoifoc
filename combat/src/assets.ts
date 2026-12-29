// What the player defends in the arcade missions: supply ships at anchor, a mountain camp, an airfield or a radar station.
import * as THREE from 'three';
import { BRICK, Builder, RUINED, shadeOf, WORKS as WORKS_WALL, type Corner } from './town';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ArcadeRules } from './battles';
import { Ship } from './ships/ship';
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
const red = mat(0x7e2a22), white = mat(0xe4e1d6, 0.5), black = mat(0x1a1b1c), buff = mat(0xc89b4a), canvas = mat(0x7d7a58, 0.95), steel = mat(0x9aa3a8, 0.45), wood = mat(0x7a5c39), stone = mat(0xb5a888, 0.95), concrete = mat(0x8f8c84, 0.95);
const box = (l: number, w: number, h: number, x: number, y: number, z: number) => new THREE.BoxGeometry(l, w, h).translate(x, y, z + h / 2);
const tube = (r: number, h: number, x: number, y: number, z: number) => new THREE.CylinderGeometry(r, r, h, 20).rotateX(Math.PI / 2).translate(x, y, z + h / 2);
const add = (g: THREE.Group, m: THREE.Material, ...parts: THREE.BufferGeometry[]) => g.add(new THREE.Mesh(mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!, m));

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

/**
 * The Pirelli works of Vilanova, over their outlines in the aerial photo of 1956: middle (pixels of 0.357 m from the
 * middle of the battle, east and south), length, width, turn (degrees), height and roof. The heights are guessed from the shadows.
 */
type Roof = 'teeth' | 'gables' | 'flat' | 'court';
const WORKS: [x: number, y: number, long: number, wide: number, turn: number, high: number, roof: Roof, rows: number][][] = [
  [[-295, -130, 93, 95, 25, 11, 'court', 13], [-325, 145, 48, 20, 20, 6, 'gables', 2], [-140, 45, 70, 38, 20, 9, 'gables', 3], [-105, -230, 14, 90, 20, 6, 'flat', 0]],
  [[-8, -355, 60, 86, 20, 7, 'teeth', 9], [160, -510, 82, 28, 20, 7, 'teeth', 6], [193, -390, 86, 45, 20, 11, 'gables', 2], [265, -245, 76, 48, 20, 8, 'flat', 3]],
  [[255, 85, 96, 106, 22, 14, 'court', 10]],
];
const PIXEL = 500 / 1400, NORTH = THREE.MathUtils.degToRad(-0.84); // the grid's north is not quite the photo's
const inTown = (x: number, y: number): [number, number] => [(x * Math.cos(NORTH) + y * Math.sin(NORTH)) * PIXEL, (x * Math.sin(NORTH) - y * Math.cos(NORTH)) * PIXEL];
/** Middle of each part of the works. */
export const WORKS_AT = ([[-230, -60], [150, -370], [255, 85]] as const).map(([x, y]): [number, number, number] => [...inTown(x, y), 0]);
const rubble = [mat(0x756d60, 1), mat(0x57433a, 1), mat(0x50453d, 1), mat(0x35312d, 1)];

/** One part of the works: first as it stood, then in ruins. */
function factory(i: number): THREE.Group {
  const whole = new Builder(), ruin = new Builder(), left = new Map<THREE.Material, THREE.BufferGeometry[]>(), shadow: [Corner[], number][] = [];
  let seed = i + 1;
  const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 9; k++) dice();
  const [x0, y0] = WORKS_AT[i];
  WORKS[i].forEach(([px, py, L, W, turn, H, roof, rows], part) => {
    const [x, y] = inTown(px, py), way = THREE.MathUtils.degToRad(turn) + NORTH, cos = Math.cos(way), sin = Math.sin(way), style = i === 0 && roof !== 'court' ? BRICK : WORKS_WALL;
    const at = (u: number, v: number, wall: number): Corner => [x - x0 + u * cos - v * sin, y - y0 + u * sin + v * cos, wall];
    /** A block from u0, v0 to u1, v1 (m along and across); its roof rises `lift` m per metre towards +v, from `high`. */
    const block = (to: Builder, u0: number, v0: number, u1: number, v1: number, high: number, lift = 0, walls: [number, number, number, number] = [1, 1, 1, 1], from = -6, kind = style) => {
      const c = [at(u0, v0, walls[0]), at(u1, v0, walls[1]), at(u1, v1, walls[2]), at(u0, v1, walls[3])];
      to.add(c, [[-sin * lift, cos * lift, high]], 0, kind, part + i * 4 + 1, from);
      if (to === whole) shadow.push([c.map((q): Corner => [q[0] + x0, q[1] + y0, 0]), high + (lift * (v1 - v0)) / 2]);
    };
    /** Rows of roofs with the glass to the north, so that the sun doesn't dazzle whoever works below. */
    const teeth = (l: number, w: number, z: number, n: number) => {
      const p = w / n, up = Math.min(3.2, p * 0.48);
      for (let k = 0; k < n; k++) block(whole, -l / 2, k * p - w / 2, l / 2, (k + 1) * p - w / 2 - 0.25, z, up / p, [0, 0, 2, 0], z - 0.05);
    };
    const l = L / 2, w = W / 2;
    if (roof === 'court') {
      // Blocks of several floors round a yard that is covered with teeth; a low wall round their roofs.
      const t = 13;
      block(whole, -l, -w, l, -w + t, H); block(whole, -l, w - t, l, w, H);
      block(whole, -l, -w + t, -l + t, w - t, H); block(whole, l - t, -w + t, l, w - t, H);
      for (const [a, b, c, d] of [[-l, -w, l, -w + 0.4], [-l, w - 0.4, l, w], [-l, -w, -l + 0.4, w], [l - 0.4, -w, l, w]]) block(whole, a, b, c, d, H + 1, 0, [0, 0, 0, 0], H - 0.1);
      // Stairs and water tanks above the corners.
      for (const s of [1, -1]) block(whole, s * (l - 7) - 3, w - 9, s * (l - 7) + 3, w - 4, H + 3.4, 0, [1, 0, 0, 0], H);
      block(whole, -l + t, -w + t, l - t, w - t, 5.5);
      teeth(L - 2 * t, W - 2 * t, 5.5, rows);
    } else if (roof === 'teeth') {
      block(whole, -l, -w, l, w, H);
      teeth(L, W, H, rows);
    } else if (roof === 'gables') {
      for (let k = 0, p = W / rows; k < rows; k++) {
        const v = k * p - w;
        block(whole, -l, v, l, v + p / 2, H, 0.42, [k ? 0 : 1, 1, 0, 1]);
        block(whole, -l, v + p / 2, l, v + p, H + 0.21 * p, -0.42, [0, 1, k < rows - 1 ? 0 : 1, 1]);
        // A lantern along the ridge lets out the heat.
        const z = H + 0.21 * p - 0.5;
        block(whole, -l + 5, v + p / 2 - 1.3, l - 5, v + p / 2, z + 1.5, 0.3, [2, 0, 0, 0], z);
        block(whole, -l + 5, v + p / 2, l - 5, v + p / 2 + 1.3, z + 1.89, -0.3, [0, 0, 2, 0], z);
      }
    } else {
      block(whole, -l, -w, l, w, H);
      for (let k = 0; k < rows; k++) {
        const v = (k - (rows - 1) / 2) * 11;
        block(whole, -l * 0.8, v - 1.8, l * 0.8, v + 1.8, H + 1.6, 0.2, [2, 2, 2, 2], H);
      }
    }
    // In ruins: pieces of the walls, burnt inside, and what fell from the roofs.
    const bits = (n: number, one: (a: number, b: number) => void) => { for (let k = 0; k < n; k++) if (dice() > 0.18) one(k / n, (k + 1) / n); };
    const stump = () => H * (0.12 + 0.88 * dice() ** 1.6), tilt = () => (dice() - 0.5) * 0.9;
    for (const s of [1, -1]) {
      bits(Math.ceil(L / 4.2), (a, b) => block(ruin, a * L - l, s * w - (s > 0 ? 0.6 : 0), b * L - l, s * w + (s > 0 ? 0 : 0.6), stump(), tilt(), undefined, undefined, style + RUINED));
      bits(Math.ceil(W / 4.2), (a, b) => block(ruin, s * l - (s > 0 ? 0.6 : 0), a * W - w, s * l + (s > 0 ? 0 : 0.6), b * W - w, stump(), tilt(), undefined, undefined, style + RUINED));
    }
    const heap = (m: THREE.Material, g: THREE.BufferGeometry, u: number, v: number, z: number) => {
      const q = at(u, v, 0);
      if (!left.has(m)) left.set(m, []);
      left.get(m)!.push(g.rotateZ(way).translate(q[0], q[1], z));
    };
    heap(rubble[3], box(L - 1, W - 1, 6.3, 0, 0, -6), 0, 0, 0);
    for (let k = 0; k < (L * W) / 7; k++) {
      const big = dice() ** 3, g = box(0.5 + 4 * big + dice(), 0.4 + 2 * big + dice(), 0.25 + 0.7 * dice(), 0, 0, 0).rotateX(tilt()).rotateY(tilt()).rotateZ(dice() * 3), u = (dice() - 0.5) * (L - 3), v = (dice() - 0.5) * (W - 3);
      // Higher where the walls stood.
      heap(rubble[Math.floor(dice() * 4)], g, u, v, 0.2 + 1.6 * Math.max(Math.abs(u) / l, Math.abs(v) / w) ** 4 * dice());
    }
  });
  const intact = new THREE.Group().add(whole.mesh()), wreck = new THREE.Group().add(ruin.mesh());
  if (i === 0) {
    // The brick chimney: 49 metres. Its place beside the boiler house is a guess.
    const [cx, cy] = inTown(-75, 25), stack = (to: THREE.Group, h: number) => {
      const b = new Builder(), ring = (r: number): Corner[] => Array.from({ length: 20 }, (_, k) => [cx - x0 + r * Math.cos((k * Math.PI) / 10), cy - y0 + r * Math.sin((k * Math.PI) / 10), 0]);
      // Narrower and narrower, on a square foot, with a collar at the top.
      for (let z = 0; z < h; z += 3.5) b.add(ring(2.35 - 0.022 * z), [[0, 0, Math.min(z + 3.5, h)]], 0, BRICK, 5, z ? z - 0.02 : -6);
      const f = 3.1;
      b.add([[-f, -f, 0], [f, -f, 0], [f, f, 0], [-f, f, 0]].map(([u, v]): Corner => [cx - x0 + u, cy - y0 + v, 0]), [[0, 0, 5]], 0, BRICK, 5, -6);
      if (h > 40) b.add(ring(1.75), [[0, 0, h - 1]], 0, BRICK, 5, h - 2.6);
      to.add(b.mesh());
    };
    stack(intact, 49);
    stack(wreck, 17);
    shadow.push([[[cx - 1.8, cy - 1.8, 0], [cx + 1.8, cy - 1.8, 0], [cx + 1.8, cy + 1.8, 0], [cx - 1.8, cy + 1.8, 0]], 49]);
  }
  for (const [m, gs] of left) add(wreck, m, ...gs);
  wreck.visible = false;
  const all = new THREE.Group().add(intact, wreck);
  all.userData.stand = (up: boolean) => {
    [intact.visible, wreck.visible] = [up, !up];
    shadeOf(`works ${i}`, up ? shadow : shadow.map(([c]) => [c, 1.5]));
  };
  return all;
}

const NAMES = {
  ships: ['Mercè', 'Montserrat', 'Eulàlia'],
  camp: ['West camp', 'Fuel depot', 'East camp'],
  airfield: ['Hangars', 'Control tower', 'Fuel depot'],
  station: ['South radar', 'West radar', 'North radar'],
  bridges: ['North bridge', 'Middle bridge', 'South bridge'],
  suspension: ['The bridge'],
  yards: ['Sagrera yard', 'Clot station', 'Glòries station'],
  factory: ['West works', 'North works', 'South works'],
};
const HALF: Record<keyof typeof NAMES, [number, number]> = { ships: [50, 7], camp: [30, 16], airfield: [20, 16], station: [14, 10], bridges: [100, 3], suspension: [67, 4], yards: [70, 70], factory: [55, 55] };

/** What there is to defend: three things around `at`, or where `sites` says. */
export function makeAssets({ assets: kind, at, sites, fleet }: ArcadeRules): Asset[] {
  if (kind === 'none') return [];
  const afloat = kind === 'ships';
  return NAMES[kind].map((usual, i) => {
    const [ship, which, name, half] = fleet?.[i] ?? ['freighter' as const, i, usual, HALF[kind]];
    const k = i - 1, site = kind === 'factory' ? WORKS_AT[i] : sites?.[i], heading = site?.[2] ?? (afloat ? 0.75 + k * 0.12 : k * 0.5);
    const object = afloat ? new Ship(ship, 0, which) : kind === 'camp' ? camp() : kind === 'station' ? station() : kind === 'bridges' ? bridge(200) : kind === 'suspension' ? suspension() : kind === 'yards' ? new THREE.Group() : kind === 'factory' ? factory(i) : airfield(i);
    const pos = site ? new THREE.Vector3(site[0], site[1], 0) : new THREE.Vector3(at[0] + k * 330, at[1] + k * (afloat ? 300 : 60) + (k ? 0 : -70), 0);
    object.rotation.z = heading;
    object.traverse((o) => (o.castShadow = false));
    return { name, pos, heading, half, hp: 100, object, gone: 0, afloat, ...(kind === 'suspension' && { tough: 0.42 }), ...(kind === 'yards' && { tough: 0.42 }) };
  });
}
