// The lighthouses of the coast, where OpenStreetMap has them, with the heights, colours and rhythms of the lists of lights.
// By day, a model of each; by night, unless it is the war, its beams or its flashes. Their shadow on flat ground is worked
// out from their outline, and aircraft hit that same outline.
import * as THREE from 'three';
import { toUTM } from './geo';
import { open, Shape, stone } from './landmarks';
import { uAtm } from './sky';
import { Lamps } from './traffic';

const { PI, cos, sin, hypot, max, min } = Math;
type Row = readonly [z: number, r: number];
interface Spec {
  at: [lat: number, lon: number];
  /** Height of the ground (m over the sea). */
  ground: number;
  /** When it was built as it is now: in the battles of the war, only those that were there. */
  since: number;
  build: (s: Shape) => void;
  /** Height of the lamp over the ground, and how far out it is solid at each height, going up. */
  lamp: number;
  solid: Row[];
  /** Seconds that the rhythm lasts, and when it flashes; without beams it is seen from everywhere at once. Without a rhythm it is always lit. */
  turn?: number;
  flashes?: number[];
  beams?: boolean;
  green?: boolean;
  /** Bearings that it is seen in from the lamp: towards the land it is covered. */
  from?: number;
  to?: number;
  /** Houses of the town files (town.ts) whose place it takes: how near they are (m). */
  clears?: number;
  /** On flat ground that no town file shades. */
  flat?: boolean;
}

const WHITE = 0xf4f1e8, GREY = 0x8e979b, RED = 0xa52c22, GLASS = 0xa9bcc2, DARK = 0x2b3238;

/** A round wall whose colour depends on the side and the row. */
function skin(s: Shape, rows: Row[], sides: number, paint: (side: number, row: number) => number): void {
  const p = (i: number, [z, r]: Row) => [r * cos((i / sides) * 2 * PI), r * sin((i / sides) * 2 * PI), z] as const;
  for (let j = 1; j < rows.length; j++) for (let i = 0; i < sides; i++) s.quad(p(i, rows[j - 1]), p(i + 1, rows[j - 1]), p(i + 1, rows[j]), p(i, rows[j]), paint(i, j));
}
/** A balcony with its rail, `r` wide, on a wall of radius `wall`. */
function gallery(s: Shape, x: number, y: number, z: number, r: number, wall: number, hex: number, rail = 0x6d7477): void {
  s.tower(x, y, [[z - 0.9, wall], [z - 0.35, r], [z, r], [z, 0.1]], 20, hex);
  const p = (i: number, up: number) => [x + (r - 0.1) * cos((i / 16) * 2 * PI), y + (r - 0.1) * sin((i / 16) * 2 * PI), z + up] as const;
  for (let i = 0; i < 16; i++) {
    s.rod(p(i, 0), p(i, 1.05), 0.03, rail);
    for (const up of [0.55, 1.05]) s.rod(p(i, up), p(i + 1, up), 0.03, rail);
  }
}
/** What the lamp is in: a low wall, panes between bars, a dome and a weather vane. */
function lantern(s: Shape, x: number, y: number, z: number, r: number, tall: number, dome: number, frame = GREY): void {
  const wall = z + 0.7, top = wall + tall, p = (i: number, h: number, out = r) => [x + out * cos((i / 10) * 2 * PI), y + out * sin((i / 10) * 2 * PI), h] as const;
  s.tower(x, y, [[z, r], [wall, r]], 20, frame);
  for (let i = 0; i < 10; i++) {
    s.quad(p(i, wall, r * 0.97), p(i + 1, wall, r * 0.97), p(i + 1, top, r * 0.97), p(i, top, r * 0.97), GLASS, [0.75, 0.75, 1.1, 1.1], 0.4);
    s.rod(p(i, wall), p(i, top), 0.05, frame);
  }
  const rows: Row[] = [[top, r * 1.14], [top + 0.18, r * 1.14]];
  for (let k = 0; k <= 5; k++) rows.push([top + 0.18 + r * 0.85 * sin((k / 5) * 1.35), r * 1.02 * cos((k / 5) * 1.35)]);
  const high = top + 0.18 + r * 0.85;
  s.tower(x, y, rows, 20, dome);
  s.tower(x, y, [[high - 0.1, 0.3], [high + 0.25, 0.32], [high + 0.5, 0.05]], 8, dome);
  s.rod([x, y, high], [x, y, high + 1.6], 0.035, 0x50575a);
}
/** A keeper's house: walls down into the ground, a cornice, and windows all round. */
function keepers(s: Shape, x: number, y: number, z0: number, z1: number, u: number, v: number, turn: number, hex: number, trim: number, floors = 1): void {
  s.box(x, y, z0, z1, u, v, turn, hex, 0.9);
  s.box(x, y, z1 - 0.45, z1, u + 0.25, v + 0.25, turn, trim, 1);
  s.box(x, y, z0, z0 + 0.6, u + 0.1, v + 0.1, turn, trim, 1);
  s.box(x, y, z0 - 9, z0, u + 0.15, v + 0.15, turn, 0x80725f, 1); // on a slope
  const c = cos(turn), d = sin(turn), high = (z1 - z0) / floors;
  for (let side = 0; side < 4; side++) {
    const half = side % 2 ? u : v, out = (side % 2 ? v : u) + 0.07, n = max(1, Math.round((half * 2) / 3.6)), way = side < 2 ? 1 : -1;
    const q = (along: number, up: number, o = out) => { const [a, b] = side % 2 ? [along, way * o] : [way * o, along]; return [x + a * c - b * d, y + a * d + b * c, up] as const; };
    for (let f = 0; f < floors; f++) for (let i = 0; i < n; i++) {
      const at = ((i + 0.5) / n - 0.5) * 2 * half, low = z0 + f * high + high * (f === 0 && i === n >> 1 ? 0.05 : 0.27), up = z0 + f * high + high * 0.72;
      s.quad(q(at - 0.75, low - 0.2), q(at + 0.75, low - 0.2), q(at + 0.75, up + 0.25), q(at - 0.75, up + 0.25), trim);
      s.quad(q(at - 0.5, low, out + 0.05), q(at + 0.5, low, out + 0.05), q(at + 0.5, up, out + 0.05), q(at - 0.5, up, out + 0.05), DARK, [1, 1, 1, 1], 0.3);
    }
  }
}
/** Small dark windows up a tower, all to the same side. */
const climb = (every: number, side = 0) => (i: number, row: number) => i === side && row % every === 0;
/** From one height to another in `n` rows, with the radius at each end. */
const rise = (z0: number, r0: number, z1: number, r1: number, n: number): Row[] => Array.from({ length: n + 1 }, (_, i) => [z0 + ((z1 - z0) * i) / n, r0 + ((r1 - r0) * i) / n]);
/** The mark at the end of a mole: concrete in bands, with a small lamp on top. */
const mole = (paint: (side: number, row: number) => number) => (s: Shape) => {
  s.tower(0, 0, [[-4, 2.6], [0.6, 2.6], [0.6, 0.1]], 16, 0xc4c0b6);
  skin(s, rise(0.6, 1.5, 11.2, 1.5, 24), 24, paint);
  gallery(s, 0, 0, 11.4, 2.3, 1.5, WHITE);
  lantern(s, 0, 0, 11.4, 0.6, 0.8, 0x1c7a48, 0x1c7a48);
};
const SEA_GREEN = 0x1f8a50;

export const LIGHTHOUSES = {
  // Illes Medes: on the roof of a low square house, with a red lantern.
  meda: {
    at: [42.047921, 3.221672], ground: 73.9, since: 1868, lamp: 11.2, clears: 11,
    solid: [[0, 8.9], [5.3, 8.9], [5.4, 2.2], [8.8, 1.9], [12.5, 1]], turn: 24, flashes: [0, 4, 8, 12], beams: true,
    build: (s) => {
      keepers(s, 0, 0, 0, 5.3, 8.6, 8.9, 0.318, WHITE, 0xd9c9a4);
      s.box(0, 0, 5.3, 7, 2.1, 2.1, 0.318, WHITE, 0.95);
      s.tower(0, 0, [[7, 1.7], [8.6, 1.55]], 20, WHITE);
      gallery(s, 0, 0, 9.3, 2.2, 1.55, WHITE, RED);
      lantern(s, 0, 0, 9.3, 1.05, 1.5, RED, RED);
    },
  },
  // Vilanova: bare stone, tapering, with the gallery on corbels. Its house is in the town file.
  vilanova: {
    at: [41.216955, 1.737263], ground: 5.8, since: 1905, lamp: 21, clears: 3,
    solid: [[0, 2.2], [17, 1.7], [18.6, 2.3], [19, 1.3], [23, 1]], turn: 8, flashes: [0, 1.7, 3.4], beams: true, from: 85, to: 250,
    build: (s) => {
      s.tower(0, 0, [[-4, 2.5], [1, 2.5], [1.2, 2.15]], 24, 0xb5a48b);
      s.tower(0, 0, rise(1.2, 2.1, 17.2, 1.6, 20), 24, 0xc8b8a0, 0, climb(5, 6));
      s.tower(0, 0, [[17.2, 1.6], [17.3, 1.85], [17.7, 1.85], [17.7, 1.6]], 24, 0xb5a48b);
      for (let k = 0; k < 16; k++) { const a = (k / 16) * 2 * PI; s.rod([1.5 * cos(a), 1.5 * sin(a), 17.7], [2.2 * cos(a), 2.2 * sin(a), 18.5], 0.13, 0xb5a48b); }
      gallery(s, 0, 0, 18.8, 2.4, 1.6, 0xc8b8a0, 0x3a4043);
      lantern(s, 0, 0, 18.8, 1.2, 2, 0x4b5254, 0x3a4043);
    },
  },
  // Montjuïc: a house of two floors on the slope, lower in the middle, and the lantern over it.
  montjuic: {
    at: [41.360977, 2.166038], ground: 94.3, since: 1925, lamp: 13.5, clears: 18,
    solid: [[0, 12], [8.2, 11], [8.3, 3.2], [10.4, 2.4], [15, 1.3]], turn: 15, flashes: [0, 3.7], beams: true, from: 60.5, to: 246.6,
    build: (s) => {
      const turn = 0.76, brick = 0x8d7460;
      keepers(s, -7.5, -4, 0, 8.2, 4.7, 7.2, turn, brick, WHITE, 2);
      keepers(s, 7.4, 5.2, 0, 8.2, 4.4, 3.8, turn, brick, WHITE, 2);
      keepers(s, 0.5, 0.2, 0, 9.4, 4.6, 2.9, turn, brick, WHITE, 2);
      for (const [x, y, u, v] of [[-7.5, -4, 4.7, 7.2], [7.4, 5.2, 4.4, 3.8]] as const) { s.box(x, y, 8.2, 9, u + 0.1, v + 0.1, turn, WHITE, 1); s.box(x, y, 9, 9.02, u - 0.25, v - 0.25, turn, 0xa79c88, 1); }
      s.tower(0.5, 0.2, [[9.4, 2.1], [10.6, 2.1]], 8, 0xb9ae9c);
      gallery(s, 0.5, 0.2, 11.3, 2.5, 2.1, 0xb9ae9c);
      lantern(s, 0.5, 0.2, 11.3, 1.55, 2.1, 0xaab2b5);
    },
  },
  // Llobregat: a wide round house, a square body, an eight-sided tower and the lantern, each narrower than the one below.
  llobregat: {
    at: [41.325093, 2.152242], ground: 3.6, since: 1852, lamp: 28.4, flat: true,
    solid: [[0, 8.5], [9.2, 8.5], [9.3, 5.2], [14, 5], [14.1, 3.3], [24.5, 2.9], [25, 3.3], [25.2, 1.6], [31, 1.2]], turn: 5, flashes: [0], beams: true, from: 60, to: 210,
    build: (s) => {
      const cream = 0xefe4c6, gold = 0xcfb47c;
      for (const side of [1, -1]) s.box(side * 5.2 + 1, -10.5, -3, 3.1, 2.2, 3.8, 0.1, cream, 0.9);
      s.tower(0, 0, [[-3, 9], [0.8, 9], [0.9, 8.3]], 36, gold);
      s.tower(0, 0, [[0.9, 8.3], [2, 8.3], [4.3, 8.3], [4.7, 8.3]], 36, cream, 0, (i, row) => row === 2 && i % 3 === 0);
      s.tower(0, 0, [[4.7, 8.5], [5, 8.5], [5, 8.3]], 36, gold);
      s.tower(0, 0, [[5, 8.2], [5.9, 8.2], [7.9, 8.2], [8.7, 8.2]], 36, cream, 0, (i, row) => row === 2 && i % 3 === 0);
      s.tower(0, 0, [[8.7, 8.3], [9, 8.8], [9.3, 8.8], [9.3, 0.1]], 36, gold);
      s.box(0, 0, 9.3, 13.6, 3.9, 3.9, 0.2, cream, 0.95);
      for (let k = 0; k < 4; k++) { const a = 0.2 + (k * PI) / 2, o = 3.96, q = (t: number, z: number) => [o * cos(a) - t * sin(a), o * sin(a) + t * cos(a), z] as const; for (const t of [-2, 0, 2]) s.quad(q(t - 0.4, 10.8), q(t + 0.4, 10.8), q(t + 0.4, 12.4), q(t - 0.4, 12.4), DARK, [1, 1, 1, 1], 0.3); }
      s.box(0, 0, 13.6, 14.1, 4.5, 4.5, 0.2, gold, 1);
      s.tower(0, 0, rise(14.1, 3, 23.6, 2.7, 6), 8, cream, 0.2, (i, row) => i % 2 === 0 && (row === 2 || row === 4));
      for (const z of [14.1, 23.2]) s.tower(0, 0, [[z, 3.15], [z + 0.5, 3.15], [z + 0.5, 2.7]], 8, gold, 0.2);
      gallery(s, 0, 0, 24.6, 3.4, 2.7, cream);
      s.tower(0, 0, [[24.6, 1.9], [26.4, 1.9], [26.6, 2.1], [26.8, 2.1], [26.8, 0.1]], 16, cream);
      lantern(s, 0, 0, 26.8, 1.35, 2, 0xa9b4b8);
    },
  },
  // The two ends of Barcelona's breakwaters, green and white.
  bocana: { at: [41.357875, 2.185246], ground: 2.7, since: 2014, lamp: 12.6, solid: [[0, 2.6], [0.7, 1.5], [11.4, 2.3], [11.5, 0.7], [13.5, 0.5]], turn: 7, flashes: [0, 2], green: true, build: mole((i, row) => ((i + row * 2) % 24 < 12 ? SEA_GREEN : WHITE)) },
  sud: { at: [41.317382, 2.172641], ground: 3.4, since: 2014, lamp: 12.6, solid: [[0, 2.6], [0.7, 1.5], [11.4, 2.3], [11.5, 0.7], [13.5, 0.5]], turn: 5, flashes: [0], green: true, build: mole((_, row) => (((row - 1) >> 2) % 2 ? WHITE : SEA_GREEN)) },
  // Tarragona: the old iron lighthouse of the Delta, brought to the breakwater: a six-sided house on legs. Always lit, not to mislead ships.
  tarragona: {
    at: [41.087557, 1.225875], ground: 9.2, since: 1984, lamp: 17.8, flat: true,
    solid: [[0, 4], [3.4, 6.4], [7.4, 6.4], [8.6, 1.9], [15.6, 2.3], [16, 1.3], [20, 1]],
    build: (s) => {
      const six = (i: number, r: number, z: number) => [r * cos((i / 6) * 2 * PI), r * sin((i / 6) * 2 * PI), z] as const;
      s.tower(0, 0, [[-3, 0.8], [3.6, 0.8]], 10, GREY);
      for (let i = 0; i < 6; i++) { s.rod(six(i, 4.4, -3), six(i, 4.4, 3.6), 0.2, GREY); s.rod(six(i, 4.4, 0.3), six(i + 1, 4.4, 3.4), 0.07, GREY); s.rod(six(i, 4.4, 0), six(i, 0.8, 3.4), 0.1, GREY); }
      s.tower(0, 0, [[3.3, 0.1], [3.3, 6.8], [3.6, 6.8], [3.6, 5.6]], 6, 0xdad6ca);
      for (let i = 0; i < 6; i++) { s.rod(six(i, 6.7, 3.6), six(i, 6.7, 4.6), 0.05, WHITE); s.rod(six(i, 6.7, 4.6), six(i + 1, 6.7, 4.6), 0.04, WHITE); }
      s.tower(0, 0, [[3.6, 5.6], [4.3, 5.6], [6.6, 5.6], [7.3, 5.6]], 6, WHITE, 0, (_, row) => row === 2);
      s.tower(0, 0, [[7.3, 6], [7.5, 6], [8.7, 1.9]], 6, 0xc9cfcd);
      s.tower(0, 0, rise(8.5, 1.75, 15, 1.35, 8), 20, WHITE, 0, climb(3));
      gallery(s, 0, 0, 15.8, 2.4, 1.35, WHITE, WHITE);
      lantern(s, 0, 0, 15.8, 1.2, 1.8, 0x7f8f86, WHITE);
    },
  },
  // Cap de Salou: a big low house and a short round tower with a red band.
  salou: {
    at: [41.05576, 1.171913], ground: 32, since: 1858, lamp: 12.4, flat: true,
    solid: [[0, 10], [5, 10], [5.1, 3.3], [7.5, 3.3], [7.6, 2.2], [10, 2.5], [14.5, 1.2]], turn: 20, flashes: [0, 3.3, 6.6, 9.9], beams: true,
    build: (s) => {
      keepers(s, 0, 0, 0, 5, 10, 10, 0.82, WHITE, 0xcdb78d);
      s.tower(0, 0, [[5, 2.8], [6.9, 2.8], [7.1, 3.2], [7.5, 3.2], [7.5, 2.1]], 24, WHITE);
      s.tower(0, 0, [[7.5, 2.1], [9, 2.1]], 24, RED);
      s.tower(0, 0, [[9, 2.1], [9.3, 2.1]], 24, WHITE);
      gallery(s, 0, 0, 10, 2.5, 2.1, WHITE);
      lantern(s, 0, 0, 10, 1.45, 2, 0xb4c2c6, WHITE);
    },
  },
  // Torredembarra: eight sides of white concrete, the tallest of them all, with a roof like a hat.
  torredembarra: {
    at: [41.132239, 1.394804], ground: 20.8, since: 2000, lamp: 36.8, flat: true,
    solid: [[0, 2.8], [31, 2.8], [34.4, 5], [35, 1.6], [38.5, 1]], turn: 30, flashes: [0, 5, 10, 15, 20], beams: true,
    build: (s) => {
      s.tower(0, 0, [[-4, 2.8], ...rise(0, 2.7, 30.5, 2.7, 15)], 8, WHITE, PI / 8, climb(3, 2));
      s.tower(0, 0, [[30.5, 2.7], [31, 3], [33.6, 4.6]], 8, 0x7b5b41, PI / 8);
      s.tower(0, 0, [[33.6, 5.2], [34.2, 5.2], [34.6, 2], [34.6, 0.1]], 8, WHITE, PI / 8);
      lantern(s, 0, 0, 34.6, 1.3, 2, GREY);
    },
  },
  // Punta del Fangar: white, with a red band under its two galleries, alone on the sand.
  fangar: {
    at: [40.790475, 0.768457], ground: 0.9, since: 1986, lamp: 18.4, flat: true,
    solid: [[0, 3.6], [4.2, 3.6], [4.3, 1.6], [13.4, 1.6], [14, 2.6], [14.2, 1.8], [16.4, 2.5], [16.6, 1.1], [20.5, 0.9]], turn: 12, flashes: [0, 2, 5.2], beams: true,
    build: (s) => {
      s.box(0, 0, -3, 0.3, 5, 5, 0, 0xbdb7aa, 1);
      s.tower(0, 0, [[0.3, 3.5], [3.7, 3.5], [3.8, 3.8], [4.2, 3.8], [4.2, 0.1]], 28, WHITE);
      for (let i = 0; i < 8; i++) s.rod([3.6 + (7 - i) * 0.32, 0, 0.1 + i * 0.22], [3.6 + (8 - i) * 0.32, 0, 0.1 + i * 0.22], 0.5, WHITE);
      s.tower(0, 0, rise(4.2, 1.55, 12, 1.55, 12), 24, WHITE, 0, climb(3));
      s.tower(0, 0, [[12, 1.57], [13.2, 1.57]], 24, RED);
      gallery(s, 0, 0, 14, 2.6, 1.55, WHITE, WHITE);
      s.tower(0, 0, [[14, 1.6], [15.7, 1.6]], 24, WHITE);
      gallery(s, 0, 0, 16.5, 2.4, 1.6, WHITE, WHITE);
      lantern(s, 0, 0, 16.5, 1, 1.7, 0x6c7679, 0x6c7679);
    },
  },
  // The mouth of the Ebro: a yellow post, wider at both ends.
  garxal: {
    at: [40.721183, 0.859648], ground: 0.5, since: 1990, lamp: 12.2, flat: true,
    solid: [[0, 1.5], [3, 1.4], [3.6, 0.6], [8.6, 0.6], [9.4, 1.4], [12.4, 1]], turn: 15, flashes: [0, 3],
    build: (s) => {
      s.box(0, 0, -2, 0.5, 2.6, 2.6, 0, 0xbdb7aa, 1);
      s.tower(0, 0, [[0.5, 1.4], [2.8, 1.4], [3.6, 0.6], [8.6, 0.6], [9.4, 1.4], [11.4, 1.4], [11.4, 0.1]], 20, 0xe0b21c);
      s.tower(0, 0, [[11.4, 0.3], [12, 0.3], [12.3, 0.25], [12.5, 0.05]], 10, 0xe0b21c);
    },
  },
  // Porto Cristo: small, in black and white stripes from top to bottom.
  portocristo: {
    at: [39.534955, 3.340238], ground: 9.9, since: 1951, lamp: 6.2, flat: true, solid: [[0, 1.8], [4.6, 1.8], [5, 2.2], [5.1, 0.6], [6.8, 0.4]], turn: 5, flashes: [0],
    build: (s) => {
      skin(s, [[-3, 1.7], [4.5, 1.7]], 24, (i) => ((i >> 1) % 2 ? WHITE : 0x23272a));
      gallery(s, 0, 0, 5, 2.2, 1.7, WHITE, WHITE);
      lantern(s, 0, 0, 5, 0.45, 0.6, GREY);
    },
  },
} satisfies Record<string, Spec>;

/** No farther than this from the middle of the battle (m). */
const NEAR = 15_000;
const BEAM = 2600; // m
const LIFT = 0.012; // radians that the beams point upwards: their lower edge doesn't touch the sea
const STEPS = 24;

/** Those near a place, from its middle. */
function near(origin: [number, number], old: boolean): { spec: Spec; x: number; y: number }[] {
  return (Object.values(LIGHTHOUSES) as Spec[]).map((spec) => { const [e, n] = toUTM(...spec.at); return { spec, x: e - origin[0], y: n - origin[1] }; }).filter(({ spec, x, y }) => hypot(x, y) < NEAR && (!old || spec.since < 1936));
}
/** What other files have there, as x, y and how far around (m). */
export const standIns = (origin: [number, number], old: boolean): [x: number, y: number, r: number][] => near(origin, old).filter((l) => l.spec.clears).map(({ spec, x, y }) => [x, y, spec.clears!]);

/** How far out it is solid at a height. */
function wide(rows: Row[], z: number): number {
  for (let i = 1; i < rows.length; i++) if (z <= rows[i][0]) { const [a, b] = [rows[i - 1], rows[i]]; return a[1] + ((b[1] - a[1]) * (z - a[0])) / max(b[0] - a[0], 1e-3); }
  return 0;
}

interface Tower { spec: Spec; at: THREE.Vector3; x: number; y: number; beams: THREE.Mesh[] }

export class Lighthouses extends THREE.Group {
  private towers: Tower[];
  private lamps: Lamps;
  /** The flash when a beam goes by. */
  private glare: Lamps;
  private shades: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  private walls = stone(null, 0.16);
  private time = 0;
  private glass = new THREE.ShaderMaterial({
    uniforms: { uAtm },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vN, vV; varying float vAlong;
      void main() {
        vAlong = position.x / ${BEAM.toFixed(1)};
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalMatrix * vec3(0.0, normalize(position.yz - vec2(position.x * ${Math.tan(LIFT).toFixed(6)}, 0.0) + vec2(1e-5))); vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform vec4 uAtm[8];
      varying vec3 vN, vV; varying float vAlong;
      void main() {
        #include <logdepthbuf_fragment>
        float middle = abs(dot(normalize(vN), normalize(vV)));
        float a = 0.17 * middle * middle * middle * pow(1.0 - vAlong, 1.5) * smoothstep(20.0, 160.0, length(vV)) * smoothstep(0.7, 0.4, uAtm[4].x);
        gl_FragColor = vec4(1.0, 0.94, 0.8, a);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  private cone = new THREE.CylinderGeometry(BEAM * 0.01, 0.8, BEAM, 24, 16, true).translate(0, BEAM / 2, 0).rotateZ(-PI / 2 + LIFT);

  /** `old`: in the war, when they were kept dark. */
  constructor(origin: [number, number], private old: boolean) {
    super();
    const here = near(origin, old);
    this.lamps = new Lamps(max(1, here.length), 5, 0.5);
    this.glare = new Lamps(max(1, here.length), 45, 0.7);
    this.add(this.lamps, this.glare);
    this.towers = here.map(({ spec, x, y }) => {
      const s = new Shape();
      spec.build(s);
      const g = s.build();
      open(g, null);
      const m = new THREE.Mesh(g, this.walls), at = new THREE.Vector3(x, y, spec.ground + spec.lamp);
      m.position.set(x, y, spec.ground);
      this.add(m);
      if (spec.flat) this.shade(spec, x, y);
      const beams = (!old && spec.beams ? spec.flashes! : []).map(() => {
        const b = new THREE.Mesh(this.cone, this.glass);
        b.position.copy(at);
        b.frustumCulled = false;
        b.renderOrder = 7;
        this.add(b);
        return b;
      });
      return { spec, at, x, y, beams };
    });
  }

  /** A sheet on the ground, from the foot away from the sun; dark where the outline is in the way. */
  private shade(spec: Spec, x: number, y: number): void {
    const top = spec.solid[spec.solid.length - 1][0];
    const m = new THREE.ShaderMaterial({
      uniforms: { uSun: { value: new THREE.Vector3(0, 0, 1) }, uDark: { value: 0 }, uWide: { value: Array.from({ length: STEPS }, (_, i) => wide(spec.solid, (i / (STEPS - 1)) * top)) } },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        uniform vec3 uSun; varying vec2 vAt;
        void main() {
          float flat1 = max(length(uSun.xy), 1e-3), reach = min(${(top * 6).toFixed(1)}, ${top.toFixed(1)} * flat1 / max(uSun.z, 0.05));
          vec2 away = -uSun.xy / flat1;
          vAt = vec2(mix(-14.0, reach + 2.0, position.x + 0.5), position.y * 28.0);
          vec4 mv = modelViewMatrix * vec4(away * vAt.x + vec2(-away.y, away.x) * vAt.y, 0.25, 1.0);
          // A little nearer than it is, or the uneven ground would cover it.
          mv.xyz *= 1.0 - min(0.02, 1.5 / length(mv.xyz));
          gl_Position = projectionMatrix * mv;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform vec3 uSun; uniform float uDark, uWide[${STEPS}]; varying vec2 vAt;
        void main() {
          #include <logdepthbuf_fragment>
          float climb = max(uSun.z, 0.05) / max(length(uSun.xy), 1e-3), side = abs(vAt.y), dark = 0.0;
          for (int i = 0; i < ${STEPS}; i++) {
            // Each slice of it throws a disc; the farther, the softer its edge.
            float far = float(i) / ${(STEPS - 1).toFixed(1)} * ${top.toFixed(2)} / climb, r = uWide[i], next = far + ${(top / (STEPS - 1)).toFixed(3)} / climb, soft = 0.25 + 0.012 * far;
            float along = vAt.x - clamp(vAt.x, far, next);
            dark = max(dark, smoothstep(r + soft, r - soft, length(vec2(along, side))));
          }
          gl_FragColor = vec4(0.03, 0.045, 0.08, dark * uDark);
        }`,
      transparent: true, depthWrite: false,
    });
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    sheet.position.set(x, y, spec.ground);
    sheet.frustumCulled = false;
    sheet.renderOrder = 1;
    this.shades.push(sheet);
    this.add(sheet);
  }

  /** Top of the lighthouse over a place, if there is one: aircraft hit it. */
  roofAt(x: number, y: number): number | null {
    for (const t of this.towers) {
      const d = hypot(x - t.x, y - t.y), { solid, ground } = t.spec;
      if (d > 13) continue;
      for (let i = solid.length - 1; i >= 0; i--) if (d < solid[i][1]) return ground + solid[i][0];
    }
    return null;
  }

  /** `high`: of the picture, in pixels. `sun`: towards it, of length 1, and how strong it is, 0..1. */
  update(dt: number, camera: THREE.Camera, high: number, sun: THREE.Vector3, bright: number): void {
    for (const s of this.shades) {
      s.visible = sun.z > 0.03 && bright > 0.02 && camera.position.distanceTo(s.position) < 5000;
      s.material.uniforms.uSun.value.copy(sun);
      s.material.uniforms.uDark.value = 0.55 * min(1, bright);
    }
    this.lamps.visible = this.glare.visible = !this.old && this.towers.length > 0;
    if (!this.lamps.visible) return;
    this.time += dt;
    for (const l of [this.lamps, this.glare]) (l.material as THREE.ShaderMaterial).uniforms.uScale.value = high / (2 * Math.tan(PI / 6));
    this.towers.forEach(({ at, spec, beams }, n) => {
      const { turn, flashes = [], from = 0, to = 360 } = spec;
      let flash = 0;
      beams.forEach((m, i) => {
        // Bearings go clockwise from north; towards the land the lantern is covered.
        const turned = ((((this.time - flashes[i]) / turn!) % 1) + 1) % 1 * 360, a = ((90 - turned) * PI) / 180;
        m.visible = turned >= from && turned <= to;
        m.rotation.z = a;
        if (!m.visible) return;
        const way = Math.atan2(camera.position.y - at.y, camera.position.x - at.x), off = Math.atan2(sin(way - a), cos(way - a));
        flash += Math.exp(-((off / 0.05) ** 2));
      });
      if (turn && !spec.beams) for (const f of flashes) { const since = (((this.time - f) % turn) + turn) % turn; flash += since < 0.6 ? sin((since / 0.6) * PI) * 0.6 : 0; }
      const c = spec.green ? [0.15, 1, 0.4] : [1, 0.94, 0.8], steady = turn ? 0.4 : 1.3;
      this.lamps.at.setXYZ(n, at.x, at.y, at.z);
      this.lamps.paint.setXYZ(n, c[0] * steady, c[1] * steady, c[2] * steady);
      this.glare.at.setXYZ(n, at.x, at.y, at.z);
      this.glare.paint.setXYZ(n, c[0] * flash * 1.5, c[1] * flash * 1.5, c[2] * flash * 1.5);
    });
    for (const l of [this.lamps, this.glare]) {
      l.at.needsUpdate = l.paint.needsUpdate = true;
      l.geometry.setDrawRange(0, this.towers.length);
    }
  }

  dispose(): void {
    this.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Points) o.geometry.dispose(); });
    for (const s of this.shades) s.material.dispose();
    for (const l of [this.lamps, this.glare]) (l.material as THREE.Material).dispose();
    this.cone.dispose();
    this.glass.dispose();
    this.walls.dispose();
  }
}
