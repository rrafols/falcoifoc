// What the player defends in the arcade missions: supply ships at anchor, a mountain camp, an airfield or a radar station.
import * as THREE from 'three';
import { BRICK, Builder, HALL, LATER, PALE_HALL, RUINED, shadeOf, WORKS as WORKS_WALL, type Corner } from './town';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ArcadeRules } from './battles';
import { Gear } from './gear/gear';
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
const steel = mat(0x9aa3a8, 0.45), wood = mat(0x7a5c39), stone = mat(0xb5a888, 0.95);
const box = (l: number, w: number, h: number, x: number, y: number, z: number) => new THREE.BoxGeometry(l, w, h).translate(x, y, z + h / 2);
const add = (g: THREE.Group, m: THREE.Material, ...parts: THREE.BufferGeometry[]) => g.add(new THREE.Mesh(mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!, m));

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
 * middle of the battle, east and south), length, width, turn (degrees), height, roof and its rows. The heights are guessed from the
 * shadows, and from photos of 1969 and 2002. What stood in 1938 was the east side only; the west side and the bridge are of 1939-44.
 * The east side is as it was before it was blown up in January 1939, after a postcard of about 1910, a photo of 1906 and an air
 * photo of the 1930s: halls of one floor, with ornaments of brick and tall windows, the offices by the railway, and to the south
 * pale sheds and a yard of cable drums, where the photo of 1956 has the block that came later. What the signs say and where
 * they are is a guess: none can be read in those photos.
 */
type Roof = 'teeth' | 'gables' | 'low' | 'flat' | 'court' | 'wings' | 'boilers' | 'sheds' | 'hip' | 'wall';
const WORKS: [x: number, y: number, long: number, wide: number, turn: number, high: number, roof: Roof, rows: number, style?: number][][] = [
  [
    [-295, -130, 93, 95, 25, 11, 'wings', 15], [-325, 145, 48, 20, 20, 6, 'gables', 2], [-185, 61, 36, 36, 20, 8, 'gables', 3], [-81, 11, 34, 30, 20, 7, 'boilers', 0, WORKS_WALL],
    // Beside the rambla, where the bridge begins; sheds behind the wings, and those by the wall.
    [-105, -230, 90, 21, 110, 9.5, 'low', 1, WORKS_WALL], [-504, -154, 35, 22, 20, 6, 'gables', 3], [-455, -227, 17, 9, 20, 8, 'flat', 0], [-583, -35, 15, 38, 12, 4.5, 'gables', 6],
  ],
  [
    [-8, -355, 60, 86, 20, 7, 'teeth', 9, HALL], [160, -510, 82, 28, 20, 7, 'teeth', 4, HALL], [193, -390, 86, 45, 20, 9.5, 'gables', 2, HALL], [265, -245, 76, 48, 20, 7, 'teeth', 6, HALL],
    // The offices, of three floors, and the wall along the railway.
    [312, -545, 14, 28, 20, 10.2, 'hip', 0, LATER], [135, -563, 112, 0.5, 20, 2.7, 'wall', 0, WORKS_WALL],
    // The hall with arched windows where the bridge ends, its sheds, and the long ones towards the Rambla de la Pau.
    [42, -200, 50, 15, 20, 8.5, 'low', 1, HALL], [76, -136, 28, 34, 20, 7, 'teeth', 5, HALL], [24, -105, 11, 36, 20, 8, 'flat', 0, HALL], [443, -266, 77, 13, 110, 8, 'low', 1, HALL], [374, -413, 34, 14, 110, 5, 'low', 1, HALL],
  ],
  [[255, 85, 96, 106, 22, 5.5, 'sheds', 7, PALE_HALL], [381, -136, 22, 22, 20, 7, 'low', 2, HALL]],
];
const PIXEL = 500 / 1400, NORTH = THREE.MathUtils.degToRad(-0.84); // the grid's north is not quite the photo's
const inTown = (x: number, y: number): [number, number] => [(x * Math.cos(NORTH) + y * Math.sin(NORTH)) * PIXEL, (x * Math.sin(NORTH) - y * Math.cos(NORTH)) * PIXEL];
/** Middle of each part of the works. */
export const WORKS_AT = ([[-230, -60], [150, -370], [255, 85]] as const).map(([x, y]): [number, number, number] => [...inTown(x, y), 0]);
const render = mat(0xb5a68a, 0.95), brick = mat(0x7a5341, 0.95), pane = mat(0x2c3a42, 0.15), dark = mat(0x2a2723, 0.8), ground = mat(0x8d7f68, 1), sheeting = mat(0x8c8a80, 0.9);
const rubble = [mat(0x756d60, 1), mat(0x57433a, 1), mat(0x50453d, 1), mat(0x35312d, 1)];

/**
 * The covered bridge over the rambla of J. B. Pirelli, that people called "the tramway": from 1944 to 2005 it joined both sides
 * of the works. After a photo from the street: a parapet of brick, a band of windows in five bays, and a beam under a low roof.
 */
function tramway(up: boolean, x0: number, y0: number): THREE.Group {
  const g = new THREE.Group(), [ax, ay] = inTown(-55, -169), [bx, by] = inTown(-17, -187), L = Math.hypot(bx - ax, by - ay) + 1.2, W = 3.2, l = L / 2, BAYS = 5, Z = 5.6;
  const parts = (from: number, to: number) => {
    const o = new THREE.Group(), long = to - from, mid = (from + to) / 2, bay = L / BAYS;
    add(o, render, box(long, W + 0.3, 0.45, mid, 0, Z), box(long, W + 0.24, 0.75, mid, 0, Z + 3.35), box(long + 0.2, W + 0.7, 0.12, mid, 0, Z + 4.1));
    add(o, brick, ...[1, -1].map((s) => box(long, 0.22, 1.15, mid, s * (W / 2), Z + 0.45)));
    add(o, pane, ...[1, -1].map((s) => box(long, 0.05, 1.75, mid, s * (W / 2 - 0.02), Z + 1.6)));
    const posts: THREE.BufferGeometry[] = [], bars: THREE.BufferGeometry[] = [];
    for (let k = 0; k <= BAYS; k++) {
      const x = -l + k * bay;
      if (x < from - 0.01 || x > to + 0.01) continue;
      for (const s of [1, -1]) {
        posts.push(box(0.36, 0.3, 1.75, THREE.MathUtils.clamp(x, -l + 0.18, l - 0.18), s * (W / 2), Z + 1.6));
        if (x + bay > to + 0.01) continue;
        for (let j = 1; j < 8; j++) bars.push(box(j % 2 ? 0.05 : 0.09, 0.1, 1.75, x + (bay * j) / 8, s * (W / 2), Z + 1.6));
        for (const z of [2.15, 2.75]) bars.push(box(bay, 0.09, 0.06, x + bay / 2, s * (W / 2), Z + z));
      }
    }
    add(o, render, ...posts);
    if (bars.length) add(o, dark, ...bars);
    // A low roof, of two slopes.
    add(o, sheeting, ...[1, -1].map((s) => new THREE.BoxGeometry(long + 0.3, W / 2 + 0.5, 0.07).rotateX(-s * 0.16).translate(mid, s * (W / 4 + 0.12), Z + 4.48)));
    return o;
  };
  if (up) g.add(parts(-l, l));
  else {
    // Fallen on the street, in two pieces.
    const stump = parts(-l, -l + (2 * L) / BAYS), fallen = parts(-l + (2 * L) / BAYS, l);
    fallen.rotation.set(0.1, 0.14, 0.12);
    fallen.position.set(-0.6, 0.4, -5.1);
    stump.rotation.set(-0.16, -0.1, -0.1);
    stump.position.set(0.4, -0.3, -5.9);
    g.add(stump, fallen);
    g.traverse((o) => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = (o as THREE.Mesh).material === pane ? dark : rubble[1]; });
  }
  g.position.set((ax + bx) / 2 - x0, (ay + by) / 2 - y0, 0);
  g.rotation.z = Math.atan2(by - ay, bx - ax);
  return g;
}
/** The name with the long P: its bow goes over all the other letters. */
function longP(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const t = h * 0.15, low = h * 0.44;
  g.beginPath();
  g.rect(x, y, t * 1.15, h);
  g.fill();
  g.beginPath();
  g.moveTo(x, y); g.lineTo(x + w - low / 2, y); g.arc(x + w - low / 2, y + low / 2, low / 2, -Math.PI / 2, Math.PI / 2); g.lineTo(x, y + low);
  g.moveTo(x + t, y + low - t * 0.8); g.lineTo(x + w - low / 2, y + low - t * 0.8); g.arc(x + w - low / 2, y + low / 2, low / 2 - t * 0.8, Math.PI / 2, -Math.PI / 2, true); g.lineTo(x + t, y + t * 0.8);
  g.fill('evenodd');
  g.font = `900 ${h * 0.63}px "Arial Narrow", Arial, sans-serif`;
  g.textBaseline = 'alphabetic';
  g.textAlign = 'left';
  g.save();
  g.translate(x + t * 1.6, y + h);
  g.scale((w - t * 1.6) / g.measureText('IRELLI').width, 1);
  g.fillText('IRELLI', 0, 0);
  g.restore();
}
/** A name painted on a wall, on a pale band: before and after the long P; metres per side. */
function plate(before: string, after: string, wide: number, high: number): THREE.Mesh {
  const c = document.createElement('canvas'), W = (c.width = 2048), H = (c.height = Math.round((2048 * high) / wide)), g = c.getContext('2d')!, h = H * 0.56, y = H * 0.22;
  g.fillStyle = '#cfc5ae';
  g.fillRect(0, 0, W, H);
  g.strokeStyle = g.fillStyle = '#4a1f18';
  g.lineWidth = H * 0.035;
  g.strokeRect(H * 0.06, H * 0.06, W - H * 0.12, H - H * 0.12);
  g.font = `900 ${h * 0.92}px "Arial Narrow", Arial, sans-serif`;
  const name = h * 3.1, gap = h * 0.45, a = before ? g.measureText(before).width + gap : 0, b = after ? g.measureText(after).width + gap : 0, k = Math.min(1, (W - H * 0.5) / (a + name + b));
  g.save();
  g.translate(W / 2, 0);
  g.scale(k, 1);
  g.textBaseline = 'alphabetic';
  let x = -(a + name + b) / 2;
  if (before) g.fillText(before, x, y + h);
  longP(g, x + a, y - h * 0.08, name, h * 1.08);
  g.font = `900 ${h * 0.92}px "Arial Narrow", Arial, sans-serif`;
  if (after) g.fillText(after, x + a + name + gap, y + h);
  g.restore();
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  return new THREE.Mesh(new THREE.PlaneGeometry(wide, high), new THREE.MeshStandardMaterial({ map, roughness: 0.95 }));
}
/** Signs on the works: part of them, which of its walls (m from its middle, and the way it looks, degrees from its length), height, size and words. */
const SIGNS: Record<number, [part: number, u: number, v: number, look: number, z: number, wide: number, high: number, before: string, after: string][]> = {
  // On the boiler house, where the last sign of the works was; on a board over the front to the railway, and on the gables of the twin halls.
  0: [[3, -6, -15, -90, 5.5, 15, 2, 'PRODUCTOS', 'S.A.']],
  1: [[1, 0, 14, 90, 8.3, 40, 2.4, 'PRODUCTOS', 'S.A.'], [1, 0, 13.7, -90, 8.3, 40, 2.4, 'PRODUCTOS', 'S.A.'], [2, 43, -11.25, 0, 10.3, 11, 2.1, '', ''], [2, 43, 11.25, 0, 10.3, 11, 2.1, '', '']],
  2: [[0, -48, -19, 180, 3.4, 22, 1.8, '', 'S.A.']],
};
/** One part of the works: first as it stood, then in ruins. */
function factory(i: number): THREE.Group {
  const whole = new Builder(), ruin = new Builder(), left = new Map<THREE.Material, THREE.BufferGeometry[]>(), shadow: [Corner[], number][] = [];
  let seed = i + 1;
  const dice = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 9; k++) dice();
  const [x0, y0] = WORKS_AT[i], signs: THREE.Mesh[] = [], drums: THREE.BufferGeometry[] = [], yard: THREE.BufferGeometry[] = [];
  WORKS[i].forEach(([px, py, L, W, turn, H, roof, rows, wall], part) => {
    const [x, y] = inTown(px, py), way = THREE.MathUtils.degToRad(turn) + NORTH, cos = Math.cos(way), sin = Math.sin(way), style = wall ?? (i === 0 && roof !== 'wings' ? BRICK : WORKS_WALL);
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
    for (const [which, u, v, look, z, wide, high, before, after] of SIGNS[i] ?? []) {
      if (which !== part) continue;
      const m = plate(before, after, wide, high), a = way + THREE.MathUtils.degToRad(look), n = new THREE.Vector3(Math.cos(a), Math.sin(a), 0), q = at(u, v, 0), up = new THREE.Vector3(0, 0, 1);
      m.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(up.clone().cross(n), up, n));
      m.position.set(q[0] + n.x * 0.09, q[1] + n.y * 0.09, z);
      signs.push(m);
    }
    if (roof === 'sheds') {
      // By the rambla a row of low gables, its ends to the street; behind them two larger halls, one with teeth, and the yard.
      const gables = (u0: number, u1: number, v0: number, v1: number, n: number, z: number) => {
        const p = (v1 - v0) / n, k = 0.42;
        for (let j = 0; j < n; j++) {
          const v = v0 + j * p, c = [at(u0, v, 1), at(u1, v, j === 0 || j === n - 1 ? 1 : 0), at(u1, v + p, 1), at(u0, v + p, 1)];
          c[0][2] = j ? 0 : 1; c[1][2] = 1; c[2][2] = j < n - 1 ? 0 : 1;
          whole.add(c, [[-sin * k, cos * k, z], [sin * k, -cos * k, z + k * p]], 0, style, part + i * 4 + 1, -6);
          shadow.push([c.map((q): Corner => [q[0] + x0, q[1] + y0, 0]), z + (k * p) / 4]);
          // Glass along the ridge.
          const r = z + (k * p) / 2 - 0.35;
          block(whole, u0 + 3, v + p / 2 - 0.8, u1 - 3, v + p / 2 + 0.8, r + 0.8, 0, [2, 0, 2, 0], r);
        }
      };
      gables(-l, 2, -w, 15, rows, H);
      gables(-4, l, 20, w, 2, 8);
      const [u0, u1, v0, v1] = [9, l, -w, 13], n = 9, p = (v1 - v0) / n;
      block(whole, u0, v0, u1, v1, 6);
      for (let j = 0; j < n; j++) block(whole, u0, v0 + j * p, u1, v0 + (j + 1) * p - 0.25, 6, 0.42, [0, 0, 2, 0], 5.95);
      // Cable drums in rows, some lying down.
      const turned = (g: THREE.BufferGeometry, u: number, v: number, z: number) => { const q = at(u, v, 0); return g.rotateZ(way).translate(q[0], q[1], z); };
      yard.push(turned(box(L + 4, W + 4, 6.1, 0, 0, -6), 0, 0, 0));
      for (let u = -l + 4; u < -9; u += 3.4) for (let v = 23; v < w - 3; v += 4.2) {
        if (dice() < 0.28) continue;
        const r = 0.7 + 0.65 * dice(), flat = dice() < 0.25, part = [new THREE.CylinderGeometry(r, r, 0.12, 12).translate(0, 0.55, 0), new THREE.CylinderGeometry(r, r, 0.12, 12).translate(0, -0.55, 0), new THREE.CylinderGeometry(r * 0.72, r * 0.72, 1, 10)];
        for (const g of part) drums.push(turned(flat ? g.rotateX(Math.PI / 2) : g.rotateZ(dice() * 0.01), u + dice() * 0.5, v, 0.1 + (flat ? 0.6 : r)));
      }
    } else if (roof === 'hip') {
      const k = 0.42, c = [at(-l, -w, 1), at(l, -w, 1), at(l, w, 1), at(-l, w, 1)];
      whole.add(c, [[cos * k, sin * k, H], [-cos * k, -sin * k, H + k * L], [-sin * k, cos * k, H], [sin * k, -cos * k, H + k * W]], 0, style, part + 1, -6);
      shadow.push([c.map((q): Corner => [q[0] + x0, q[1] + y0, 0]), H + 1.4]);
    } else if (roof === 'wall') {
      block(whole, -l, -w, l, w, H, 0, [0, 0, 0, 0]);
      return;
    } else if (roof === 'court') {
      // Blocks of several floors round a yard that is covered with teeth; a low wall round their roofs.
      const t = 13;
      block(whole, -l, -w, l, -w + t, H); block(whole, -l, w - t, l, w, H);
      block(whole, -l, -w + t, -l + t, w - t, H); block(whole, l - t, -w + t, l, w - t, H);
      for (const [a, b, c, d] of [[-l, -w, l, -w + 0.4], [-l, w - 0.4, l, w], [-l, -w, -l + 0.4, w], [l - 0.4, -w, l, w]]) block(whole, a, b, c, d, H + 1, 0, [0, 0, 0, 0], H - 0.1);
      // Stairs and water tanks above the corners.
      for (const s of [1, -1]) block(whole, s * (l - 7) - 3, w - 9, s * (l - 7) + 3, w - 4, H + 3.4, 0, [1, 0, 0, 0], H);
      block(whole, -l + t, -w + t, l - t, w - t, 5.5);
      teeth(L - 2 * t, W - 2 * t, 5.5, rows);
    } else if (roof === 'wings') {
      // Three wings of two floors under low roofs, with towers for the stairs; to the west the teeth between them are open.
      const t = 14, gable = (u0: number, v0: number, u1: number, v1: number, along: boolean) => {
        const m = along ? (v0 + v1) / 2 : (u0 + u1) / 2, k = 0.2, c = [at(u0, v0, 1), at(u1, v0, 1), at(u1, v1, 1), at(u0, v1, 1)], up = along ? [-sin, cos] : [cos, sin], d = along ? m - v0 : m - u0;
        whole.add(c, [[up[0] * k, up[1] * k, H], [-up[0] * k, -up[1] * k, H + 2 * k * d]], 0, style, part + 1, -6);
        shadow.push([c.map((q): Corner => [q[0] + x0, q[1] + y0, 0]), H + (k * d) / 2]);
        // Glass along the ridge.
        const z = H + k * d - 0.4;
        if (along) block(whole, u0 + 4, m - 0.9, u1 - 4, m + 0.9, z + 1, 0, [2, 0, 2, 0], z);
        else block(whole, m - 0.9, v0 + 4, m + 0.9, v1 - 4, z + 1, 0, [0, 2, 0, 2], z);
      };
      gable(-l, w - t, l, w, true); gable(-l, -w, l, -w + t, true); gable(l - t, -w + t, l, w - t, false);
      for (const [u, v] of [[-l * 0.35, -w], [l * 0.45, -w], [l * 0.1, w], [l - 5, w - 5]]) block(whole, u - 3, v - (v < 0 ? 2 : 4), u + 3, v + (v < 0 ? 4 : 2), H + 4.5);
      // A lower gallery in front of the south wing.
      block(whole, -l, -w - 5, l * 0.38, -w, 4.6);
      block(whole, -l, -w + t, l - t, w - t, 5.5);
      whole.add([at(-l, -w + t, 0), at(l - t, -w + t, 0), at(l - t, w - t, 0), at(-l, w - t, 0)], [[0, 0, 5.5]], 0, style, part + 1, 5.4);
      const p = (W - 2 * t) / rows;
      for (let k = 0; k < rows; k++) block(whole, -l, k * p - w + t, l - t, (k + 1) * p - w + t - 0.25, 5.5, 0.48, [0, 0, 2, 0], 5.4);
    } else if (roof === 'boilers') {
      // The boiler house, the only part that still stands: a low hall, a tall one, and a water tank under a roof on four posts.
      block(whole, -l, -w, l, w, H); block(whole, -7, -4, 8, w - 1, 13, 0, [2, 1, 1, 1], H - 0.1);
      block(whole, 8.5, 3, l - 1, 13, 12.5, 0, [1, 1, 1, 1], H - 0.1);
      for (const u of [9.2, l - 1.7]) for (const v of [3.7, 12.3]) block(whole, u - 0.3, v - 0.3, u + 0.3, v + 0.3, 17, 0, [0, 0, 0, 0], 12.4);
      block(whole, 7.4, 1.9, l + 0.1, 14.1, 17.6, 0, [0, 0, 0, 0], 17);
      block(whole, 10.4, 5, l - 3, 11, 15, 0, [0, 0, 0, 0], 12.4);
      for (const u of [-14, -10]) block(whole, u, 2, u + 2, 9, H + 1.4, 0, [2, 0, 2, 0], H);
    } else if (roof === 'teeth') {
      block(whole, -l, -w, l, w, H);
      teeth(L, W, H, rows);
    } else if (roof === 'gables' || roof === 'low') {
      const lift = roof === 'low' ? 0.2 : 0.42;
      for (let k = 0, p = W / rows; k < rows; k++) {
        const v = k * p - w;
        block(whole, -l, v, l, v + p / 2, H, lift, [k ? 0 : 1, 1, 0, 1]);
        block(whole, -l, v + p / 2, l, v + p, H + (lift * p) / 2, -lift, [0, 1, k < rows - 1 ? 0 : 1, 1]);
        if (roof === 'low' || p < 7) continue;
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
  if (i === 1) {
    // The brick chimney of 1902: 49 metres, in the yard between the halls. Its place is from an air photo of the 1930s, matched to that of 1956.
    const [cx, cy] = inTown(192, -466), stack = (to: THREE.Group, h: number) => {
      const b = new Builder(), ring = (r: number): Corner[] => Array.from({ length: 20 }, (_, k) => [cx - x0 + r * Math.cos((k * Math.PI) / 10), cy - y0 + r * Math.sin((k * Math.PI) / 10), 0]);
      // Narrower and narrower, on a square foot, with a crown that widens at the top.
      for (let z = 0; z < h; z += 3.5) b.add(ring(2.35 - 0.022 * z), [[0, 0, Math.min(z + 3.5, h)]], 0, BRICK, 5, z ? z - 0.02 : -6);
      const f = 3.1;
      b.add([[-f, -f, 0], [f, -f, 0], [f, f, 0], [-f, f, 0]].map(([u, v]): Corner => [cx - x0 + u, cy - y0 + v, 0]), [[0, 0, 5]], 0, BRICK, 5, -6);
      if (h > 40) for (const [r, from, to] of [[1.55, 3.6, 2.9], [1.8, 2.9, 2.1], [2.05, 2.1, 0.7], [1.7, 0.7, 0]]) b.add(ring(r), [[0, 0, h - to]], 0, BRICK, 5, h - from);
      to.add(b.mesh());
    };
    stack(intact, 49);
    stack(wreck, 17);
    shadow.push([[[cx - 1.8, cy - 1.8, 0], [cx + 1.8, cy - 1.8, 0], [cx + 1.8, cy + 1.8, 0], [cx - 1.8, cy + 1.8, 0]], 49]);
  }
  if (i === 0) for (const [to, up] of [[intact, true], [wreck, false]] as const) to.add(tramway(up, x0, y0));
  for (const [m, gs] of left) add(wreck, m, ...gs);
  wreck.visible = false;
  for (const s of signs) intact.add(s);
  if (yard.length) for (const g of [intact, wreck]) add(g, ground, ...yard.map((b) => b.clone()));
  if (drums.length) add(intact, wood, ...drums);
  const all = new THREE.Group().add(intact, wreck);
  if (i === 1) {
    const [cx, cy] = inTown(192, -466);
    all.userData.smoke = new THREE.Vector3(cx - x0, cy - y0, 49.5);
  }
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
    const object = afloat ? new Ship(ship, 0, which) : kind === 'camp' ? new Gear('camp') : kind === 'station' ? new Gear('radar') : kind === 'bridges' ? bridge(200) : kind === 'suspension' ? suspension() : kind === 'yards' ? new THREE.Group() : kind === 'factory' ? factory(i) : new Gear((['hangars', 'tower', 'depot'] as const)[i]);
    const pos = site ? new THREE.Vector3(site[0], site[1], 0) : new THREE.Vector3(at[0] + k * 330, at[1] + k * (afloat ? 300 : 60) + (k ? 0 : -70), 0);
    object.rotation.z = heading;
    object.traverse((o) => (o.castShadow = false));
    return { name, pos, heading, half, hp: 100, object, gone: 0, afloat, ...(kind === 'suspension' && { tough: 0.42 }), ...(kind === 'yards' && { tough: 0.42 }) };
  });
}
