// Power lines, for both games: what their pylons look like, where the wires hang, and how to read the files with their places
// (flightsim/scripts/build-power.mjs, from OpenStreetMap). Without three.js, that this folder doesn't have.
// The map says where each support stands and the voltage of the line, seldom its height or its shape: those are usual ones for that voltage.
import { Mould, type P3 } from './mould';

/** Where a wire hangs: m to the left of the line, and above the foot. */
export type Hook = readonly [side: number, up: number];

interface Design {
  high: number;
  /** Half the width at the foot, the waist and the top; the waist's height. */
  foot: number; waist: number; top: number; waistAt: number;
  /** Arms: height, and how far they reach to the left and right. */
  arms: readonly (readonly [up: number, left: number, right: number])[];
  /** Length of the insulators. */
  drop: number;
  /** Seen from up to here (m). */
  far: number;
}
/** By kind: poles, and pylons of 132, 220 and 400 kV. */
export const SIZES = [
  { high: 11, foot: 0.16, waist: 0.14, top: 0.1, waistAt: 6, drop: 0.25, far: 3500, arm: 1.3, arms: [10.4] },
  { high: 27, foot: 1.7, waist: 0.65, top: 0.4, waistAt: 15, drop: 1.4, far: 8000, arm: 3.1, arms: [17, 20, 23] },
  { high: 37, foot: 2.7, waist: 0.9, top: 0.5, waistAt: 21, drop: 2.4, far: 10_000, arm: 4.8, arms: [23, 27.5, 32] },
  { high: 48, foot: 3.9, waist: 1.25, top: 0.6, waistAt: 26, drop: 3.8, far: 13_000, arm: 7.6, arms: [29, 35.5, 42] },
];
/** kind, +4 with two circuits: with one, the arms take turns. */
export const DESIGNS: Design[] = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
  const s = SIZES[i & 3], two = i >= 4;
  return { ...s, arms: s.arms.map((up, k) => (i & 3 ? [up, two || k !== 1 ? s.arm * (k === 1 ? 1.15 : 1) : 0, two || k === 1 ? s.arm * (k === 1 ? 1.15 : 1) : 0] : [up, s.arm, s.arm])) };
});
export const HOOKS: Hook[][] = DESIGNS.map((d, i) => {
  if (!(i & 3)) return [[1.2, 10.7], [0, 11.2], [-1.2, 10.7]];
  const out: Hook[] = [[0, d.high]]; // the earth wire, on top
  for (const [up, left, right] of d.arms) {
    if (left) out.push([left, up - d.drop]);
    if (right) out.push([-right, up - d.drop]);
  }
  return out;
});
/** A wire between two supports this far apart hangs `span * span * SAG` lower in the middle. */
export const SAG = 1 / (8 * 1500);
/** Supports are found by squares of this side (m). */
export const SQUARE = 4000;
const STEEL = 0x8b9196, CONCRETE = 0xa9a49a, GLASS = 0x4a5a58;

export const width = (d: Design, z: number) => z < d.waistAt ? d.foot + ((d.waist - d.foot) * z) / d.waistAt : d.waist + ((d.top - d.waist) * (z - d.waistAt)) / (d.high - d.waistAt);

/** Triangles of a support, its foot at the origin; the line goes along +x, and its left is +y. */
export function pylon(i: number, near: boolean): Mould {
  const d = DESIGNS[i], m = new Mould();
  if (!(i & 3)) {
    m.tower(0, 0, [[-3, 0.17], [d.high, 0.1]], near ? 8 : 4, CONCRETE);
    m.box(0, 0, 10.3, 10.45, 0.06, 1.35, 0, STEEL);
    if (near) for (const [side, up] of HOOKS[i]) m.tower(0, side, [[up - 0.3, 0.05], [up - 0.15, 0.1], [up, 0.05]], 6, GLASS);
  } else {
    const thick = (i & 3) * 0.035 + 0.05, corner = (k: number, z: number): P3 => { const w = width(d, z); return [k === 0 || k === 3 ? -w : w, k < 2 ? -w : w, z]; };
    // Panels about as high as they are wide, closer together towards the top.
    const levels = [-4, 0];
    while (levels.at(-1)! < d.high - 1) levels.push(Math.min(d.high, levels.at(-1)! + Math.max(1.5, width(d, levels.at(-1)!) * 1.9)));
    for (let k = 0; k < 4; k++) {
      if (!near) m.rod(corner(k, -4), corner(k, d.waistAt), thick * 1.6, STEEL, 3), m.rod(corner(k, d.waistAt), corner(k, d.high), thick * 1.6, STEEL, 3);
      else for (let l = 1; l < levels.length; l++) {
        const a = levels[l - 1], b = levels[l], e = (k + 1) % 4;
        m.rod(corner(k, a), corner(k, b), thick, STEEL);
        if (l === 1) continue;
        m.rod(corner(k, a), corner(e, b), thick * 0.55, STEEL, 3);
        m.rod(corner(e, a), corner(k, b), thick * 0.55, STEEL, 3);
      }
    }
    for (const [up, left, right] of d.arms) for (const reach of [left, -right]) {
      if (!reach) continue;
      const w = width(d, up), s = Math.sign(reach), tip: P3 = [0, reach, up], rise = d.drop * 0.6 + 0.6;
      for (const x of [-w, w]) {
        m.rod([x, s * w, up], tip, thick * 0.8, STEEL, 3);
        m.rod([x, s * w, up + rise], tip, thick * 0.8, STEEL, 3);
        if (near) for (const t of [0.3, 0.62]) {
          const at = (z: number, u: number): P3 => [x * (1 - u), s * w + (reach - s * w) * u, z * (1 - u) + up * u];
          m.rod(at(up, t), at(up + rise, t), thick * 0.5, STEEL, 3);
          m.rod(at(up + rise, t), at(up, t + 0.3), thick * 0.5, STEEL, 3);
        }
      }
      m.rod(tip, [0, reach, up - d.drop], near ? 0.1 : 0.14, GLASS, near ? 6 : 3);
    }
  }
  return m;
}

/** Every support, line after line. */
export interface Lines {
  /** Where each stands, which way the line goes there (an angle), and its design. */
  x: Float32Array;
  y: Float32Array;
  turn: Float32Array;
  design: Uint8Array;
  /** Whether a wire goes from this support to the next one. */
  goesOn: Uint8Array;
  /** Whether there is nothing to draw: another line drew this support already, or none stands here. */
  twin: Uint8Array;
  /** Wires that end in a substation. */
  bare: Uint8Array;
  /** Which are in each square. */
  squares: Map<string, number[]>;
}
export function readLines(file: ArrayBuffer, origin: readonly [number, number]): Lines {
  const data = new DataView(file), count = (data.byteLength / 4) | 0;
  const x = new Float32Array(count), y = new Float32Array(count), turn = new Float32Array(count), design = new Uint8Array(count), goesOn = new Uint8Array(count), twin = new Uint8Array(count), bare = new Uint8Array(count);
  const squares = new Map<string, number[]>(), first = new Map<string, number>();
  let n = 0;
  for (let o = 0; o < data.byteLength; ) {
    const head = data.getInt32(o, true), corners = head >> 3, start = n;
    let e = data.getInt32(o + 4, true) / 10 - origin[0], m = data.getInt32(o + 8, true) / 10 - origin[1];
    o += 12;
    for (let i = 0; i < corners; i++, n++) {
      if (i) {
        e += data.getInt16(o, true) / 4;
        m += data.getInt16(o + 2, true) / 4;
        o += 4;
      }
      x[n] = e;
      y[n] = m;
      design[n] = head & 3 ? head & 7 : 0;
      goesOn[n] = +(i < corners - 1);
    }
    for (let i = 0; i < corners; i++) {
      const mark = data.getUint8(o + i), k = start + i;
      if (!mark) bare[k] = twin[k] = 1;
      // Poles carry the smaller lines.
      else if (mark === 2 && (design[k] & 3) < 2) design[k] = 0;
    }
    o += Math.ceil(corners / 4) * 4;
    for (let i = start; i < n; i++) {
      // Half way between where it comes from and where it goes.
      let a = 0, b = 0;
      for (const [p, q] of [[i - 1, i], [i, i + 1]]) {
        if (p < start || q >= n) continue;
        const l = Math.hypot(x[q] - x[p], y[q] - y[p]) || 1;
        a += (x[q] - x[p]) / l;
        b += (y[q] - y[p]) / l;
      }
      turn[i] = Math.atan2(b, a);
      // Where lines meet there is one support, the largest.
      const square = `${Math.floor(x[i] / SQUARE)} ${Math.floor(y[i] / SQUARE)}`;
      squares.set(square, [...(squares.get(square) ?? []), i]);
      if (bare[i]) continue;
      const key = `${Math.round(x[i])} ${Math.round(y[i])}`, other = first.get(key);
      if (other === undefined) first.set(key, i);
      else {
        const [small, large] = (design[i] & 3) > (design[other] & 3) ? [other, i] : [i, other];
        twin[small] = 1;
        design[small] = design[large];
        first.set(key, large);
      }
    }
  }
  const cut = <T extends Float32Array | Uint8Array>(a: T) => a.slice(0, n) as T;
  return { x: cut(x), y: cut(y), turn: cut(turn), design: cut(design), goesOn: cut(goesOn), twin: cut(twin), bare: cut(bare), squares };
}
