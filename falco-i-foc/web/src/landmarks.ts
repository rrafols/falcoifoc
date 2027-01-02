// Barcelona's landmarks that the 3D city has as melted lumps: the Sagrada Família, the column of Columbus, Montjuïc castle
// and the two towers of the harbour cable car, modelled after their known sizes, on the places that the ICGC's LiDAR gives them.
// The lumps are not drawn (`GONE_GLSL`, used by cities.ts); what aircraft hit is still the 3D city.
import * as THREE from 'three';
import { CLOUD_MAP_GLSL, cloudUniforms } from './clouds';
import { LAMP_LIGHT_GLSL, floodUniforms, nearLamps } from './citylights';

const { PI, cos, sin, hypot, min, max } = Math;
/** UTM 31N (m), the height of the ground, and the discs whose lumps go, as x, y, radius (m) and from how far above the ground. */
export const SITES = {
  sagrada: { at: [430987, 4583891], ground: 33.6, gone: [[-14, 14, 36, 3], [10, -10, 40, 3], [32, -32, 33, 3], [16, 17, 34, 3], [-17, -17, 34, 3], [-52, 10, 15, 2], [-10.6, 58.7, 13, 2]] },
  colom: { at: [431243.4, 4580802.3], ground: 4.6, gone: [[0, 0, 11, 1.6]] },
  jaume: { at: [431435.8, 4580387.1], ground: 3.2, gone: [[0, 0, 15, 12]] },
  castell: { at: [430245.7, 4579434.7], ground: 194.4, gone: [] },
  sebastia: { at: [432078.8, 4580501.5], ground: 3.4, gone: [[0, 0, 15, 9]] },
} as const;
const DISCS = Object.values(SITES).reduce((n, s) => n + s.gone.length, 0);
export const goneUniforms = { uGone: { value: Array.from({ length: DISCS }, () => new THREE.Vector4()) }, uGoneCount: { value: 0 } };
export const GONE_GLSL = /* glsl */ `
  uniform vec4 uGone[${DISCS}]; uniform int uGoneCount;
  bool gone(vec3 p) {
    for (int i = 0; i < ${DISCS}; i++) {
      if (i >= uGoneCount) break;
      vec4 g = uGone[i];
      if (p.z > g.w && dot(p.xy - g.xy, p.xy - g.xy) < g.z * g.z) return true;
    }
    return false;
  }`;

/** Whether some of it may be in a box. */
export function goneIn(box: THREE.Box3): boolean {
  return goneUniforms.uGone.value.slice(0, goneUniforms.uGoneCount.value).some((g) => box.max.z > g.w && Math.hypot(Math.max(box.min.x - g.x, 0, g.x - box.max.x), Math.max(box.min.y - g.y, 0, g.y - box.max.y)) < g.z);
}

type P3 = readonly [number, number, number];
/** Triangles with a colour and how much they are glass (lit from inside at night). */
export class Shape {
  private at: number[] = [];
  private paint: number[] = [];
  private glass: number[] = [];
  private c = new THREE.Color();
  quad(a: P3, b: P3, c: P3, d: P3, hex: number, shade = [1, 1, 1, 1], glass = 0): void {
    this.c.set(hex);
    const p = [a, b, c, d];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      this.at.push(...p[k]);
      this.paint.push(this.c.r * shade[k], this.c.g * shade[k], this.c.b * shade[k]);
      this.glass.push(glass);
    }
  }
  /** Turned round an upright axis: radius at each height; `sides` flat ones; `glass`: which of them are slits, by their side and row. */
  tower(x: number, y: number, rows: readonly (readonly [z: number, r: number])[], sides: number, hex: number, turn = 0, slit?: (side: number, row: number) => boolean): void {
    const p = (i: number, [z, r]: readonly [number, number]): P3 => [x + r * cos(turn + (i / sides) * 2 * PI), y + r * sin(turn + (i / sides) * 2 * PI), z];
    for (let j = 1; j < rows.length; j++) for (let i = 0; i < sides; i++) {
      const dark = slit?.(i, j) ?? false, k = 0.9 + 0.1 * ((i * 7 + j * 3) % 5) / 4;
      const a = p(i, rows[j - 1]), b = p(i + 1, rows[j - 1]), c = p(i + 1, rows[j]), d = p(i, rows[j]);
      this.quad(a, b, c, d, hex, [k, k, k, k]);
      if (!dark) continue;
      // The slit, a little in front of the wall: half as wide, with its top and bottom left out.
      const o = [cos(turn + ((i + 0.5) / sides) * 2 * PI) * 0.06, sin(turn + ((i + 0.5) / sides) * 2 * PI) * 0.06], q = (u: number, v: number): P3 => {
        const e = (m: 0 | 1 | 2) => (a[m] * (1 - u) + b[m] * u) * (1 - v) + (d[m] * (1 - u) + c[m] * u) * v;
        return [e(0) + o[0], e(1) + o[1], e(2)];
      };
      this.quad(q(0.27, 0.14), q(0.73, 0.14), q(0.73, 0.82), q(0.27, 0.82), 0x2b2622, [1, 1, 1, 1], 0.35);
    }
  }
  /** Centre, half sizes, turn; its foot darker by `foot`. */
  box(x: number, y: number, z0: number, z1: number, u: number, v: number, turn: number, hex: number, foot = 0.8): void {
    const c = cos(turn), s = sin(turn), q = (a: number, b: number, z: number): P3 => [x + a * u * c - b * v * s, y + a * u * s + b * v * c, z], e = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) { const [a, b] = e[i], [d, f] = e[(i + 1) % 4]; this.quad(q(a, b, z0), q(d, f, z0), q(d, f, z1), q(a, b, z1), hex, [foot, foot, 1, 1]); }
    this.quad(q(-1, -1, z1), q(1, -1, z1), q(1, 1, z1), q(-1, 1, z1), hex);
    this.quad(q(-1, 1, z0), q(1, 1, z0), q(1, -1, z0), q(-1, -1, z0), hex, [0.5, 0.5, 0.5, 0.5]);
  }
  /** A bar from one place to another. */
  rod(a: P3, b: P3, r: number, hex: number, sides = 4): void {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = new THREE.Vector3(0, 0, 1).cross(d), x = (u.length() < 0.01 ? new THREE.Vector3(1, 0, 0) : u).normalize(), y = d.clone().cross(x);
    const p = (o: P3, i: number): P3 => { const t = (i / sides) * 2 * PI + PI / 4, c = cos(t) * r, s = sin(t) * r; return [o[0] + x.x * c + y.x * s, o[1] + x.y * c + y.y * s, o[2] + x.z * c + y.z * s]; };
    for (let i = 0; i < sides; i++) this.quad(p(a, i), p(a, i + 1), p(b, i + 1), p(b, i), hex);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.paint, 3));
    g.setAttribute('glass', new THREE.Float32BufferAttribute(this.glass, 1));
    g.computeVertexNormals();
    return g;
  }
}

/** Its own axes: u from the apse to the front of the Glory (south-east), v to the front of the Nativity (north-east). */
function sagrada(): THREE.BufferGeometry {
  const s = new Shape(), Q = Math.SQRT1_2, SE = -PI / 4, OLD = 0x776d5e, NEW = 0x968d7e, PALE = 0xa79e8d, ROOF = 0x857d70;
  const w = (u: number, v: number): [number, number] => [(u + v) * Q, (v - u) * Q], W = (u: number, v: number, z: number): P3 => [...w(u, v), z];
  const box = (u: number, v: number, z0: number, z1: number, a: number, b: number, hex: number) => s.box(...w(u, v), z0, z1, a, b, SE, hex);
  /** A bell tower like a paraboloid, with rows of slits between its ribs and a pinnacle of bright tiles. */
  const bells = (u: number, v: number, high: number, r: number, hex: number) => {
    const rows: [number, number][] = [], top = high * 0.84;
    for (let i = 0; i <= 26; i++) { const t = i / 26; rows.push([t * top, r * (1 - 0.72 * t ** 2.6)]); }
    s.tower(...w(u, v), rows, 16, hex, 0, (side, row) => side % 2 === 0 && row > 7 && row < 25 && row % 4 !== 0);
    const [x, y] = w(u, v), z = high - top;
    s.tower(x, y, [[top, r * 0.3], [top + z * 0.2, r * 0.36], [top + z * 0.3, r * 0.2], [top + z * 0.55, r * 0.17]], 8, 0x9a7440);
    s.tower(x, y, [[top + z * 0.55, 0.3], [top + z * 0.68, r * 0.38], [top + z * 0.82, r * 0.38], [top + z * 0.94, 0.35], [high, 0.05]], 8, 0xd8cfae);
    for (let k = 0; k < 4; k++) s.tower(x + cos((k * PI) / 2) * r * 0.36, y + sin((k * PI) / 2) * r * 0.36, [[top + z * 0.7, 0.1], [top + z * 0.75, 0.42], [top + z * 0.8, 0.1]], 6, 0xc9c2b0);
  };
  /** A tower of the middle: a star of eight sides, narrower and narrower, with triangular windows. */
  const spire = (u: number, v: number, z0: number, high: number, r: number) => {
    const rows: [number, number][] = [];
    for (let i = 0; i <= 18; i++) { const t = i / 18; rows.push([z0 + (high - z0) * t, r * (1 - 0.8 * t ** 1.7)]); }
    s.tower(...w(u, v), rows, 16, PALE, PI / 16, (side, row) => side % 4 === 1 && row % 3 !== 0 && row < 16);
  };
  s.box(...w(9, 0), -2, 0.9, 58, 44, SE, 0x8f887b);
  // The nave with its aisles, the crossing, and the apse.
  for (const [a, b, z] of [[24, 22.5, 30], [24, 13.5, 45]] as const) box(31, 0, 0, z, a, b, NEW);
  for (const [a, b, z] of [[15, 32, 30], [15, 25, 45], [15, 15, 60]] as const) box(0, 0, 0, z, a, b, NEW);
  s.tower(...w(-15, 0), [[0, 24], [26, 24], [30, 20], [44, 18], [58, 13], [62, 4]], 14, OLD, 0, (side, row) => side % 2 === 0 && (row === 1 || row === 3));
  for (const side of [1, -1]) for (let k = 0; k < 5; k++) {
    // Windows between buttresses, under gables with baskets of fruit.
    const u = 11.5 + k * 9.6, v = side * 22.6, q = (a: number, z: number, o = 0): P3 => W(u + a * side * -1, v + side * o, z);
    s.quad(q(-3, 6, 0.1), q(3, 6, 0.1), q(3, 22, 0.1), q(-3, 22, 0.1), 0x2a2c30, [1, 1, 1, 1], 0.6);
    s.quad(q(-4.4, 30), q(4.4, 30), q(0, 38, -1), q(0, 38, -1), PALE);
    box(u + 4.8, v + side * 0.8, 0, 33, 0.8, 1.4, NEW);
    s.tower(...w(u, v - side), [[38, 0.8], [39.5, 1.1], [41, 0.7], [42, 0.1]], 7, [0xb4542c, 0xc98f2f, 0x7c9a3c][k % 3]);
    const t = side * 13.6, h = (a: number, z: number): P3 => W(u - a * side, t + side * 0.1, z);
    s.quad(h(-3, 32), h(3, 32), h(3, 41), h(-3, 41), 0x2a2c30, [1, 1, 1, 1], 0.6);
    s.quad(h(-4.6, 45), h(4.6, 45), W(u, t - side * 2, 53), W(u, t - side * 2, 53), PALE);
  }
  for (let k = 0; k < 6; k++) { const u = 10 + 9 * k; s.quad(W(u - 4.5, -13.5, 45), W(u + 4.5, -13.5, 45), W(u + 4.5, 0, 55), W(u - 4.5, 0, 55), ROOF); s.quad(W(u + 4.5, 13.5, 45), W(u - 4.5, 13.5, 45), W(u - 4.5, 0, 55), W(u + 4.5, 0, 55), ROOF); }
  // The sacristies, at both ends of the apse: domes of stone with rows of windows under little gables, and a lantern.
  for (const [u, v, high] of [[-44, -30, 35], [-49, 34, 42]] as const) {
    s.tower(...w(u, v), [[0, 9.6], [7, 9.6], [7.2, 10.1], [8, 10.1], [8.2, 9.2], [15, 8.8], [22, 7.5], [28, 5.4], [32, 3.2], [34, 1.7]].map(([z, r]): [number, number] => [(z * high) / 38, r]), 12, NEW, PI / 12, (side, row) => (row === 5 || row === 6 || row === 7) && side % 2 === 0);
    s.tower(...w(u, v), [[(high * 34) / 38, 1.9], [(high * 36) / 38, 1.9], [high + 2.5, 0.1]], 8, PALE);
    for (let k = 0; k < 12; k += 2) { const a = PI / 12 + ((k + 0.5) / 12) * 2 * PI, [x, y] = w(u, v); s.tower(x + cos(a + PI / 12) * 9.8, y + sin(a + PI / 12) * 9.8, [[0, 1], [9.5, 0.9], [13, 0.1]], 6, PALE); }
  }
  // The front of the Glory, not finished.
  box(57, 0, 0, 24, 4, 22, NEW);
  for (let k = -3; k <= 3; k++) s.tower(...w(60.5, k * 6.4), [[0, 1.2], [18, 0.8], [24, 1.6]], 8, PALE);
  // The Nativity: three porches like caves, dark with a century of soot. The Passion: bare, on leaning columns.
  for (const [u, half, z] of [[0, 6, 34], [-11.5, 4.6, 25], [11.5, 4.6, 25]] as const) {
    for (let i = 0; i < 3; i++) { const a = half + 1.6 - i * 1.5, v = 33 + 2.6 - i * 1.4, y = z + 8 - i * 4; s.quad(W(u + a, v, 0), W(u - a, v, 0), W(u - a * 0.72, v, y * 0.66), W(u + a * 0.72, v, y * 0.66), i === 2 ? 0x2c261f : OLD, [0.7, 0.7, 1, 1]); s.quad(W(u + a * 0.72, v, y * 0.66), W(u - a * 0.72, v, y * 0.66), W(u, v, y), W(u, v, y), i === 2 ? 0x2c261f : OLD); s.quad(W(u + a, v - 5, 0), W(u + a, v, 0), W(u + a * 0.72, v, y * 0.66), W(u + a * 0.72, v - 5, y * 0.66), OLD); s.quad(W(u - a, v, 0), W(u - a, v - 5, 0), W(u - a * 0.72, v - 5, y * 0.66), W(u - a * 0.72, v, y * 0.66), OLD); }
  }
  s.tower(...w(0, 33), [[40, 2.2], [46, 2.6], [54, 1.4], [57, 0.1]], 8, 0x3f5f3a); // the cypress
  for (let k = 0; k < 6; k++) { const u = (k - 2.5) * 5.4; s.rod(W(u * 1.25, -42, 0), W(u, -35, 20), 0.95, PALE, 6); }
  s.quad(W(-18, -43, 19), W(18, -43, 19), W(15, -34, 26), W(-15, -34, 26), PALE);
  s.quad(W(18, -43, 19), W(-18, -43, 19), W(-15, -33, 19), W(15, -33, 19), PALE, [0.4, 0.4, 0.4, 0.4]);
  for (let k = 0; k < 12; k++) { const u = (k - 5.5) * 2.4; s.rod(W(u, -36, 25), W(u, -35, 31 + 4 * (1 - Math.abs(k - 5.5) / 5.5)), 0.35, PALE, 5); }
  box(0, -31, 0, 38, 17, 3, NEW);
  for (const [v, hex, plus] of [[32.5, OLD, 0], [-32.5, NEW, 5]] as const) for (const [u, z] of [[-16, 98], [-6.6, 107], [6.6, 107], [16, 98]]) bells(u, v, z + plus, 4.6, hex);
  // The Evangelists, Mary with her star, and Jesus with the cross.
  for (const [u, v] of [[11.5, 11.5], [11.5, -11.5], [-11.5, 11.5], [-11.5, -11.5]]) { spire(u, v, 40, 127, 6.4); s.tower(...w(u, v), [[127, 1.2], [130, 2.4], [133, 1.6], [135, 0.1]], 8, 0xe2ddd0); }
  spire(-24, 0, 40, 127, 7.6);
  s.tower(...w(-24, 0), [[127, 1.5], [131, 0.6], [134.5, 3.6], [138, 0.1]], 6, 0xe8ecef);
  spire(0, 0, 55, 155, 9.6);
  const [x, y] = w(0, 0), white = 0xe9e7df;
  s.box(x, y, 155, 172.5, 2, 2, SE, white, 1);
  s.box(x, y, 161.5, 165.5, 6.7, 1.9, SE, white, 1);
  s.box(x, y, 161.5, 165.5, 1.9, 6.7, SE, white, 1);
  return s.build();
}

function colom(): THREE.BufferGeometry {
  const s = new Shape(), STONE = 0x9a9385, IRON = 0x4a4a44, BRONZE = 0x4b4334;
  for (let k = 0; k < 4; k++) s.tower(0, 0, [[-1, 12 - k * 1.6], [0.7 + k * 0.7, 12 - k * 1.6], [0.7 + k * 0.7, 0]], 24, STONE);
  s.tower(0, 0, [[2, 5.6], [6.5, 5.6], [6.8, 6.1], [7.4, 6.1], [7.6, 4.5], [13.5, 4.1], [14, 5], [14.8, 5], [15, 2.6], [17.5, 2.3]], 8, STONE, PI / 8);
  for (let k = 0; k < 4; k++) {
    // Buttresses, with a winged figure on each, and lions round the steps.
    const a = (k / 4) * 2 * PI + 0.23, c = cos(a), d = sin(a);
    s.box(c * 5.8, d * 5.8, 2, 11, 1.7, 0.9, a, STONE);
    s.tower(c * 6.2, d * 6.2, [[11, 0.8], [12.6, 0.6], [13.8, 0.45], [14.3, 0.05]], 7, BRONZE);
    for (const t of [-0.34, 0.34]) { const b = a + PI / 4 + t; s.box(cos(b) * 10.4, sin(b) * 10.4, 0.7, 2.2, 1.5, 0.6, b, BRONZE); s.box(cos(b) * 11.7, sin(b) * 11.7, 1.7, 3, 0.55, 0.5, b, BRONZE); }
  }
  s.tower(0, 0, [[17.5, 1.75], [18.5, 1.5], [44, 1.2]], 16, IRON);
  s.tower(0, 0, [[44, 1.3], [46, 1.7], [48.3, 2.5], [48.8, 2.6], [49, 2.3], [50.2, 2.3], [50.3, 0.9], [51, 1.5], [52.2, 1.5], [52.8, 0.7]], 12, BRONZE);
  // He points out to sea.
  const a = -0.95, c = cos(a), d = sin(a);
  s.tower(0, 0, [[52.8, 0.9], [55, 0.85], [57, 0.75], [58.4, 0.7], [58.9, 0.3]], 8, BRONZE);
  s.tower(0, 0, [[58.8, 0.25], [59.3, 0.42], [59.8, 0.38], [60.1, 0.05]], 7, BRONZE);
  s.rod([c * 0.5, d * 0.5, 57.9], [c * 2.7, d * 2.7, 58.6], 0.19, BRONZE, 5);
  s.rod([-d * 0.6, c * 0.6, 57.8], [-d * 0.8 + c * 0.4, c * 0.8 + d * 0.4, 56], 0.2, BRONZE, 5);
  return s.build();
}

/** Montjuïc castle: the square fort round its yard, on the outline that the LiDAR shows; heights from its roof. */
function castell(): THREE.BufferGeometry {
  const s = new Shape(), WALL = 0x8c8577, TOP = 0x969082, DARK = 0x2a2622, out = [[-46, 14], [32, 48.4], [71, -18.2], [2, -69.6]], yard = [[-14.4, 9.8], [18.3, 22.7], [41.2, -17.4], [12.7, -38.5]], n = 4;
  for (let i = 0; i < n; i++) {
    const a = out[i], b = out[(i + 1) % n], c = yard[i], d = yard[(i + 1) % n], long = hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / long, uy = (b[1] - a[1]) / long, nx = -uy, ny = ux, turn = Math.atan2(uy, ux);
    // Leaning walls with a rounded string course, the terrace, and the parapet cut for guns.
    const p = (t: number, o: number, z: number): P3 => [a[0] + ux * t + nx * o, a[1] + uy * t + ny * o, z];
    s.quad(p(-1.6, 1.8, -22), p(long + 1.6, 1.8, -22), p(long, 0.25, -1), p(0, 0.25, -1), WALL, [0.7, 0.7, 1, 1]);
    s.box(...(p(long / 2, 0.2, 0).slice(0, 2) as [number, number]), -1.2, -0.8, long / 2 + 0.3, 0.45, turn, TOP, 1);
    s.quad([a[0], a[1], 0.15], [b[0], b[1], 0.15], [d[0], d[1], 0.15], [c[0], c[1], 0.15], 0x9c8d7f);
    for (let t = 0; t < long - 4; t += 7) s.box(...(p(t + 2.6, -0.7, 0).slice(0, 2) as [number, number]), -0.8, 1.3, 2.6, 0.9, turn, WALL, 1);
    for (let t = 6; t < long - 5; t += 8.5) s.quad(p(t, 0.75, -7), p(t + 1.1, 0.75, -7), p(t + 1.1, 0.64, -5.4), p(t, 0.64, -5.4), DARK, [1, 1, 1, 1], 0.4);
    // A sentry box on each corner.
    s.tower(a[0], a[1], [[-3.5, 0.2], [-1, 1.5], [2.4, 1.5], [2.5, 1.8], [3.8, 0.1]], 8, TOP);
    // The arches round the yard.
    const wide = hypot(d[0] - c[0], d[1] - c[1]), vx = (d[0] - c[0]) / wide, vy = (d[1] - c[1]) / wide, q = (t: number, z: number, o: number): P3 => [c[0] + vx * t + vy * o, c[1] + vy * t - vx * o, z];
    s.quad(q(0, -9, 0.1), q(wide, -9, 0.1), q(wide, 1, 0.1), q(0, 1, 0.1), TOP, [0.75, 0.75, 1, 1]);
    const arches = Math.floor(wide / 4.6);
    for (let k = 0; k < arches; k++) {
      const m = ((k + 0.5) * wide) / arches;
      s.quad(q(m - 1.4, -8, 0.2), q(m + 1.4, -8, 0.2), q(m + 1.4, -4.2, 0.2), q(m - 1.4, -4.2, 0.2), DARK, [1, 1, 1, 1], 0.2);
      s.quad(q(m - 1.4, -4.2, 0.2), q(m + 1.4, -4.2, 0.2), q(m + 0.75, -3.1, 0.2), q(m - 0.75, -3.1, 0.2), DARK, [1, 1, 1, 1], 0.2);
    }
  }
  // The watchtower, with the mast.
  s.box(48.3, 11.5, -1, 9.2, 3.3, 3.3, 0.41, TOP);
  s.box(48.3, 11.5, 9.2, 9.8, 3.8, 3.8, 0.41, WALL, 1);
  for (let k = 0; k < 12; k++) { const t = (k % 3) * 2.8 - 2.8, e = Math.floor(k / 3), [u, v] = [[t, 3.4], [3.4, -t], [-t, -3.4], [-3.4, t]][e]; s.box(48.3 + u * cos(0.41) - v * sin(0.41), 11.5 + u * sin(0.41) + v * cos(0.41), 9.8, 10.8, 0.7, 0.7, 0.41, TOP, 1); }
  s.rod([48.3, 11.5, 9.8], [48.3, 11.5, 19], 0.11, 0xd8d5cc);
  return s.build();
}

/** Of iron, on four legs that lean together: half the side at each height. */
function lattice(s: Shape, legs: readonly (readonly [number, number])[], turn: number, hex: number, thick: number): void {
  const p = (i: number, [z, w]: readonly [number, number]): P3 => { const t = turn + PI / 4 + (i * PI) / 2; return [cos(t) * w * Math.SQRT2, sin(t) * w * Math.SQRT2, z]; };
  for (let j = 1; j < legs.length; j++) for (let i = 0; i < 4; i++) {
    const a = legs[j - 1], b = legs[j], t = max(0.09, thick * 0.4);
    s.rod(p(i, a), p(i, b), thick, hex);
    s.rod(p(i, b), p(i + 1, b), t, hex);
    s.rod(p(i, a), p(i + 1, b), t, hex);
    s.rod(p(i + 1, a), p(i, b), t, hex);
  }
}
const IRON = 0x565d61;
function jaume(turn: number): THREE.BufferGeometry {
  const s = new Shape(), legs: [number, number][] = [];
  for (let i = 0; i <= 17; i++) { const t = i / 17; legs.push([t * 92, 3.3 + 6.2 * (1 - t) ** 1.6]); }
  lattice(s, legs, turn, IRON, 0.32);
  // The balcony, the hall that the cabins come to, and the mast.
  s.box(0, 0, 38, 38.5, 7.6, 7.6, turn, 0x7a7f80);
  s.box(0, 0, 69, 69.5, 6.4, 6.4, turn, 0x7a7f80);
  s.box(0, 0, 76, 82, 5.2, 5.2, turn, 0x8d8f8b);
  s.box(0, 0, 82, 82.6, 6, 6, turn, 0x5d6366);
  lattice(s, [[92, 2.4], [97, 1.6], [102, 0.9]], turn, IRON, 0.2);
  s.rod([0, 0, 102], [0, 0, 107], 0.16, IRON);
  s.box(0, 0, 0, 3.6, 5, 5, turn, 0xa49d90);
  return s.build();
}
function sebastia(turn: number): THREE.BufferGeometry {
  const s = new Shape(), legs: [number, number][] = [];
  for (let i = 0; i <= 11; i++) { const t = i / 11; legs.push([t * 62, 4.2 + 5.2 * (1 - t) ** 1.7]); }
  lattice(s, legs, turn, IRON, 0.36);
  s.tower(0, 0, [[59, 4], [61.5, 9.6], [62.5, 10], [66.5, 10]], 8, 0xa9a69c, turn + PI / 8);
  s.tower(0, 0, [[66.5, 9.7], [70, 9.7]], 16, 0x27323a, turn);
  s.tower(0, 0, [[70, 10.4], [71, 10.4], [71.2, 8], [74.6, 8], [75, 8.6], [75.4, 0]], 8, 0xb7b4aa, turn + PI / 8);
  s.box(0, 0, 0, 61, 1.7, 1.7, turn, 0x747b7e);
  s.box(0, 0, 0, 5, 7, 7, turn, 0xb3ab9b);
  return s.build();
}
/** The cables between the towers, with the two red cabins. */
function cables(a: P3, b: P3): THREE.BufferGeometry {
  const s = new Shape(), long = hypot(b[0] - a[0], b[1] - a[1]), ox = (b[1] - a[1]) / long, oy = (a[0] - b[0]) / long, turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const at = (t: number, side: number, low = 0): P3 => [a[0] + (b[0] - a[0]) * t + ox * side, a[1] + (b[1] - a[1]) * t + oy * side, a[2] + (b[2] - a[2]) * t - 88 * t * (1 - t) - low];
  for (const side of [-2.4, 2.4]) {
    for (let i = 0; i < 24; i++) for (const o of [0, 0.5]) s.rod(at(i / 24, side + o), at((i + 1) / 24, side + o), 0.06, 0x2c2f31);
    const p = at(side < 0 ? 0.34 : 0.68, side + 0.25);
    s.rod([p[0], p[1], p[2] - 3], p, 0.09, 0x3a3d40);
    s.box(p[0], p[1], p[2] - 5.6, p[2] - 4.7, 1.9, 1.1, turn, 0xa11f22);
    s.box(p[0], p[1], p[2] - 4.7, p[2] - 3.5, 1.85, 1.05, turn, 0x20292f);
    s.box(p[0], p[1], p[2] - 3.5, p[2] - 3, 2, 1.2, turn, 0xa11f22);
  }
  return s.build();
}

/** How high a shape stands at each half metre round its middle: with it the stone knows what shades it. */
const SPAN = 180, CELLS = 360;
function heights(g: THREE.BufferGeometry): Float32Array {
  const p = g.getAttribute('position').array as Float32Array, high = new Float32Array(CELLS * CELLS).fill(-50), k = CELLS / SPAN;
  for (let i = 0; i < p.length; i += 9) {
    const [ax, ay, az, bx, by, bz, cx, cy, cz] = p.subarray(i, i + 9), area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-4) continue;
    const from = (a: number, b: number, c: number) => max(0, Math.floor((min(a, b, c) + SPAN / 2) * k)), to = (a: number, b: number, c: number) => min(CELLS - 1, Math.ceil((max(a, b, c) + SPAN / 2) * k));
    for (let y = from(ay, by, cy); y <= to(ay, by, cy); y++) for (let x = from(ax, bx, cx); x <= to(ax, bx, cx); x++) {
      const X = (x + 0.5) / k - SPAN / 2, Y = (y + 0.5) / k - SPAN / 2, v = ((X - ax) * (cy - ay) - (cx - ax) * (Y - ay)) / area, w = ((bx - ax) * (Y - ay) - (X - ax) * (by - ay)) / area;
      if (v < -0.01 || w < -0.01 || v + w > 1.01) continue;
      high[y * CELLS + x] = max(high[y * CELLS + x], az + (bz - az) * v + (cz - az) * w);
    }
  }
  return high;
}
const cell = (v: number) => min(CELLS - 1, max(0, Math.floor((v + SPAN / 2) * (CELLS / SPAN))));

/** How much of the sky each corner sees, a little inwards from the edges of its triangle. */
export function open(g: THREE.BufferGeometry, high: Float32Array | null): void {
  const p = g.getAttribute('position').array as Float32Array, n = g.getAttribute('normal').array as Float32Array, sees = new Float32Array(p.length / 3).fill(1);
  if (high) for (let i = 0; i < p.length; i += 3) {
    const t = i - (i % 9), q = [0, 1, 2].map((k) => p[i + k] * 0.8 + ((p[t + k] + p[t + 3 + k] + p[t + 6 + k]) / 3) * 0.2 + n[i + k] * 0.7);
    let shut = 0, all = 0;
    for (let k = 0; k < 8; k++) {
      const dx = cos(k * 0.7854 + 0.39), dy = sin(k * 0.7854 + 0.39), w = max(0, n[i] * dx + n[i + 1] * dy) + 0.35;
      let up = 0;
      for (const r of [2.5, 7, 16]) up = max(up, (high[cell(q[1] + dy * r) * CELLS + cell(q[0] + dx * r)] - q[2]) / r);
      shut += (w * up) / Math.sqrt(1 + up * up);
      all += w;
    }
    sees[i / 3] = 1 - (0.85 * shut) / all;
  }
  g.setAttribute('sees', new THREE.BufferAttribute(sees, 1));
}

/** Up to what height the shape's own shadow reaches at each place; worked out again when the sun has moved. */
class Shade {
  readonly map = new THREE.DataTexture(new Uint16Array(CELLS * CELLS), CELLS, CELLS, THREE.RedFormat, THREE.HalfFloatType);
  private from = new THREE.Vector3();
  constructor(private high: Float32Array) {
    this.map.minFilter = this.map.magFilter = THREE.LinearFilter;
  }
  update(sun: THREE.Vector3): void {
    if (sun.dot(this.from) > 0.99995) return;
    this.from.copy(sun);
    const { high } = this, data = this.map.image.data as unknown as Uint16Array, reach = new Float32Array(CELLS * CELLS).fill(-50), across = Math.abs(sun.x) > Math.abs(sun.y), main = across ? sun.x : sun.y, side = across ? sun.y : sun.x;
    // From the row nearest to the sun away from it: each is shaded by the one before, a bit lower.
    const way = main > 0 ? 1 : -1, shift = side / max(Math.abs(main), 1e-4), drop = (max(sun.z, 0.005) / max(Math.abs(main), 1e-4)) * (SPAN / CELLS);
    const at = (row: number, k: number) => (across ? k * CELLS + row : row * CELLS + k), top = (row: number, k: number) => { const i = at(row, min(CELLS - 1, max(0, k))); return max(high[i], reach[i]); };
    for (let r = 1; r < CELLS; r++) {
      const row = way > 0 ? CELLS - 1 - r : r, before = row + way;
      for (let k = 0; k < CELLS; k++) {
        const c = k + shift, f = Math.floor(c), u = c - f;
        reach[at(row, k)] = max(-50, top(before, f) * (1 - u) + top(before, f + 1) * u - drop);
      }
    }
    for (let i = 0; i < reach.length; i++) data[i] = THREE.DataUtils.toHalfFloat(reach[i]);
    this.map.needsUpdate = true;
  }
}

/** Stone or iron. Unlike the photos on the city, these colours have no light and shade in them: all of it is worked out here. */
export function stone(shade: Shade | null, /** How strong the floodlights on it are. */ flood = 1): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide });
  if (shade) m.defines = { ...m.defines, SHADED: '' };
  m.customProgramCacheKey = () => `landmarks ${!!shade} ${flood}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, floodUniforms, cloudUniforms, { uLamps: nearLamps, uShade: { value: shade?.map ?? null } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glass, sees; varying float vGlass, vSees; varying vec3 vWorld, vHere, vFace;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlass = glass; vSees = sees; vHere = position; vFace = normal; vWorld = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vGlass; varying vec3 vWorld, vHere, vFace;
        float lHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float lNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(lHash(i), lHash(i + vec2(1, 0)), f.x), mix(lHash(i + vec2(0, 1)), lHash(i + vec2(1, 1)), f.x), f.y); }
        varying float vSees; vec3 lGlow;
        #ifdef SHADED
        uniform sampler2D uShade;
        #endif`)
      .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${LAMP_LIGHT_GLSL}\n${CLOUD_MAP_GLSL}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 face = normalize(vFace);
        {
          float level = abs(face.z), night = cityNight(), near = smoothstep(0.9, 0.2, fwidth(vWorld.z)), row = floor(vWorld.z / 0.6);
          vec2 along = level > 0.95 ? vec2(1.0, 0.0) : normalize(vec2(-face.y, face.x));
          float s = dot(vHere.xy, along);
          bool flat1 = level > 0.8;
          vec2 a = flat1 ? vWorld.xy * 0.4 : vec2(vWorld.x + vWorld.y, vWorld.z * 0.35) * 0.5, b = flat1 ? vWorld.xy * 1.9 : vec2((vWorld.x - vWorld.y) * 2.2, vWorld.z * 1.6);
          lGlow = vec3(0.0);
          if (vGlass > 0.5) {
            // Stained glass: bars of stone, and panes from cold colours to warm ones.
            vec2 bar = abs(fract(vec2(s / 1.5, vWorld.z / 4.0)) - 0.5), cell = floor(vec2(s / 0.75, vWorld.z / 1.0));
            float wide = fwidth(s) / 1.5, stoneBar = max(smoothstep(0.40 - wide, 0.44 + wide, bar.x), smoothstep(0.455, 0.475, bar.y)), pick = lHash(cell), other = lHash(cell + 7.0);
            vec3 cold = mix(vec3(0.05, 0.2, 0.6), vec3(0.08, 0.5, 0.35), other), warm = mix(vec3(0.75, 0.13, 0.04), vec3(0.95, 0.55, 0.12), other), pane = mix(cold, warm, step(0.5, pick * 0.5 + 0.5 * lNoise(vHere.xy * 0.06 + 3.0)));
            diffuseColor.rgb = mix(vec3(0.035, 0.04, 0.05) + pane * 0.05, vec3(0.3, 0.27, 0.23), stoneBar);
            lGlow = mix(pane, vec3(1.0, 0.6, 0.27), 0.35) * (0.35 + 0.5 * pick) * (1.0 - stoneBar) * night;
          } else {
            diffuseColor.rgb *= 0.72 + 0.34 * lNoise(a) + 0.24 * lNoise(b) + (flat1 ? 0.0 : near) * 0.12 * (lHash(vec2(row, floor((vWorld.x + vWorld.y * 1.3) / 1.1 + 0.5 * mod(row, 2.0)))) - 0.5);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.82, 0.88), uAtm[3].y * 0.6 * step(0.5, face.z));
            lGlow = vec3(1.0, 0.5, 0.18) * 0.05 * step(0.01, vGlass) * night;
          }
        }`)
      .replace('#include <lights_fragment_begin>', `
        // The side of a wall that is seen, whichever way its corners go round.
        if (dot(face, (vec4(normalize(vViewPosition), 0.0) * viewMatrix).xyz) < 0.0) face = -face;
        float lOpen = vSees;
        #include <lights_fragment_begin>
        {
          float lit = 1.3;
          #if defined(SHADED) && NUM_DIR_LIGHTS > 0
            vec3 l = normalize((vec4(directionalLights[0].direction, 0.0) * viewMatrix).xyz);
            vec3 q = vHere + face * 1.1 + l * 0.8;
            if (dot(l, face) > 0.0) lit *= smoothstep(-0.8, 0.8, q.z - texture2D(uShade, q.xy / ${SPAN.toFixed(1)} + 0.5).r);
          #endif
          reflectedLight.directDiffuse *= lit;
          reflectedLight.directSpecular *= lit;
        }`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= 1.05 * lOpen * sqrt(lOpen);
        reflectedLight.indirectSpecular *= lOpen;`)
      .replace('#include <opaque_fragment>', `outgoingLight *= 1.0 - 0.58 * cloudShade(vWorld);
        float night = cityNight();
        if (night > 0.0) {
          // Floodlights on the ground round it, that shine upwards: bright at the foot of each wall that faces out, then less and less.
          vec2 out1 = normalize(vHere.xy + vec2(1e-3));
          float turned = max(0.0, 0.25 + 0.75 * dot(face.xy, out1)) * (1.0 - 0.9 * max(face.z, 0.0)), z = max(vHere.z, 0.0);
          float flood = turned * (0.12 + 0.9 * exp(-z / 26.0)) * lOpen * lOpen;
          outgoingLight += night * night * diffuseColor.rgb * vec3(1.0, 0.74, 0.44) * flood * ${(0.85 * flood).toFixed(3)};
          outgoingLight += night * lGlow;
          if (z < 16.0) outgoingLight += night * lampLight(vWorld) * diffuseColor.rgb * 1.3 * lOpen;
        }
        #include <opaque_fragment>`);
  };
  return m;
}

export class Landmarks extends THREE.Group {
  private shades: Shade[] = [];

  constructor(origin: [number, number]) {
    super();
    const plain = stone(null);
    const place = (k: keyof typeof SITES): P3 => [SITES[k].at[0] - origin[0], SITES[k].at[1] - origin[1], SITES[k].ground], j = place('jaume'), b = place('sebastia'), turn = Math.atan2(b[1] - j[1], b[0] - j[0]);
    for (const [k, g] of [['sagrada', sagrada()], ['colom', colom()], ['castell', castell()], ['jaume', jaume(turn)], ['sebastia', sebastia(turn)]] as const) {
      const high = k === 'sagrada' || k === 'castell' ? heights(g) : null, shade = high && new Shade(high);
      if (shade) this.shades.push(shade);
      open(g, high);
      const m = new THREE.Mesh(g, shade ? stone(shade) : plain);
      m.position.set(...place(k));
      this.add(m);
    }
    const ropes = cables([j[0], j[1], j[2] + 79], [b[0], b[1], b[2] + 69]);
    open(ropes, null);
    this.add(new THREE.Mesh(ropes, plain));
    let n = 0;
    for (const s of Object.values(SITES)) for (const [x, y, r, z] of s.gone) goneUniforms.uGone.value[n++].set(s.at[0] - origin[0] + x, s.at[1] - origin[1] + y, r, s.ground + z);
    goneUniforms.uGoneCount.value = min(n, DISCS);
  }
  /** `sun`: towards it (or the moon), of length 1. */
  update(sun: THREE.Vector3): void {
    for (const s of this.shades) s.update(sun);
  }
  dispose(): void {
    goneUniforms.uGoneCount.value = 0;
    for (const m of this.children as THREE.Mesh[]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
    for (const t of this.shades) t.map.dispose();
  }
}
