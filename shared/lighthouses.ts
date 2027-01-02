// The lighthouses of the coast, where OpenStreetMap has them, with the heights, colours and rhythms of the lists of lights:
// their shapes and how they shine, for both games.
import type { Mould } from './mould';

const { PI, cos, sin, max } = Math;
export type Row = readonly [z: number, r: number];
export interface Lighthouse {
  name: string;
  at: [lat: number, lon: number];
  /** Height of the ground (m over the sea). */
  ground: number;
  /** When it was built as it is now: in the battles of the war, only those that were there. */
  since: number;
  build: (s: Mould) => void;
  /** Height of the lamp over the ground, and how far out it is solid at each height, going up. */
  lamp: number;
  solid?: Row[];
  /** It can be seen from where there are battles in Falcó & Foc. The others are only in the flight simulator. */
  game?: boolean;
  /** Seconds that the rhythm lasts, and when it flashes; without beams it is seen from everywhere at once. Without a rhythm it is always lit. */
  turn?: number;
  flashes?: number[];
  beams?: boolean;
  /** Seconds that it is dark for, each time, if it is lit in between: then `flashes` are when it goes dark. */
  dark?: number;
  /** Of its light. */
  hue?: [number, number, number];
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
function skin(s: Mould, rows: Row[], sides: number, paint: (side: number, row: number) => number): void {
  const p = (i: number, [z, r]: Row) => [r * cos((i / sides) * 2 * PI), r * sin((i / sides) * 2 * PI), z] as const;
  for (let j = 1; j < rows.length; j++) for (let i = 0; i < sides; i++) s.quad(p(i, rows[j - 1]), p(i + 1, rows[j - 1]), p(i + 1, rows[j]), p(i, rows[j]), paint(i, j));
}
/** A balcony with its rail, `r` wide, on a wall of radius `wall`. */
function gallery(s: Mould, x: number, y: number, z: number, r: number, wall: number, hex: number, rail = 0x6d7477): void {
  s.tower(x, y, [[z - 0.9, wall], [z - 0.35, r], [z, r], [z, 0.1]], 20, hex);
  const p = (i: number, up: number) => [x + (r - 0.1) * cos((i / 16) * 2 * PI), y + (r - 0.1) * sin((i / 16) * 2 * PI), z + up] as const;
  for (let i = 0; i < 16; i++) {
    s.rod(p(i, 0), p(i, 1.05), 0.03, rail);
    for (const up of [0.55, 1.05]) s.rod(p(i, up), p(i + 1, up), 0.03, rail);
  }
}
/** What the lamp is in: a low wall, panes between bars, a dome and a weather vane. */
function lantern(s: Mould, x: number, y: number, z: number, r: number, tall: number, dome: number, frame = GREY): void {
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
function keepers(s: Mould, x: number, y: number, z0: number, z1: number, u: number, v: number, turn: number, hex: number, trim: number, floors = 1): void {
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
const mole = (paint: (side: number, row: number) => number) => (s: Mould) => {
  s.tower(0, 0, [[-4, 2.6], [0.6, 2.6], [0.6, 0.1]], 16, 0xc4c0b6);
  skin(s, rise(0.6, 1.5, 11.2, 1.5, 24), 24, paint);
  gallery(s, 0, 0, 11.4, 2.3, 1.5, WHITE);
  lantern(s, 0, 0, 11.4, 0.6, 0.8, 0x1c7a48, 0x1c7a48);
};
const GREEN: [number, number, number] = [0.15, 1, 0.4];
const SEA_GREEN = 0x1f8a50;

const STONE = 0xcdb78d;
/** A metal post, wider at both ends. */
const barbell = (hex: number) => (s: Mould) => {
  s.box(0, 0, -2, 0.5, 2.6, 2.6, 0, 0xbdb7aa, 1);
  s.tower(0, 0, [[0.5, 1.4], [2.8, 1.4], [3.6, 0.6], [8.6, 0.6], [9.4, 1.4], [11.4, 1.4], [11.4, 0.1]], 20, hex);
  s.tower(0, 0, [[11.4, 0.3], [12, 0.3], [12.3, 0.25], [12.5, 0.05]], 10, hex);
};
/** A short round tower in the middle of a low house: half sizes, turn and height of the house; radius of the tower, and where its gallery is. */
const round = (u: number, v: number, turn: number, roof: number, r: number, up: number) => (s: Mould) => {
  keepers(s, 0, 0, 0, roof, u, v, turn, WHITE, STONE);
  s.tower(0, 0, [[roof, r], [up - 0.9, r * 0.95]], 20, WHITE);
  gallery(s, 0, 0, up, r + 0.7, r * 0.95, WHITE);
  lantern(s, 0, 0, up, r * 0.68, r * 0.95, GREY);
};

export const LIGHTHOUSES = {
  // Illes Medes: on the roof of a low square house, with a red lantern.
  meda: {
    name: 'Illes Medes', game: true, at: [42.047921, 3.221672], ground: 73.9, since: 1868, lamp: 11.2, clears: 11,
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
    name: 'Vilanova i la Geltrú', game: true, at: [41.216955, 1.737263], ground: 5.8, since: 1905, lamp: 21, clears: 3,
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
    name: 'Barcelona · Montjuïc', game: true, at: [41.360977, 2.166038], ground: 94.3, since: 1925, lamp: 13.5, clears: 18,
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
    name: 'Barcelona · Llobregat', game: true, at: [41.325093, 2.152242], ground: 3.6, since: 1852, lamp: 28.4, flat: true,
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
  bocana: { name: 'Barcelona · harbour mouth', game: true, at: [41.357875, 2.185246], ground: 2.7, since: 2014, lamp: 12.6, solid: [[0, 2.6], [0.7, 1.5], [11.4, 2.3], [11.5, 0.7], [13.5, 0.5]], turn: 7, flashes: [0, 2], hue: GREEN, build: mole((i, row) => ((i + row * 2) % 24 < 12 ? SEA_GREEN : WHITE)) },
  sud: { name: 'Barcelona · south breakwater', at: [41.317382, 2.172641], ground: 3.4, since: 2014, lamp: 12.6, solid: [[0, 2.6], [0.7, 1.5], [11.4, 2.3], [11.5, 0.7], [13.5, 0.5]], turn: 5, flashes: [0], hue: GREEN, build: mole((_, row) => (((row - 1) >> 2) % 2 ? WHITE : SEA_GREEN)) },
  // Tarragona: the old iron lighthouse of the Delta, brought to the breakwater: a six-sided house on legs. Always lit, not to mislead ships.
  tarragona: {
    name: 'Tarragona · old Banya lighthouse', game: true, at: [41.087557, 1.225875], ground: 9.2, since: 1984, lamp: 17.8, turn: 6, flashes: [0, 3], beams: true, flat: true,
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
    name: 'Cap de Salou', at: [41.05576, 1.171913], ground: 32, since: 1858, lamp: 12.4, flat: true,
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
    name: 'Torredembarra', at: [41.132239, 1.394804], ground: 20.8, since: 2000, lamp: 36.8, flat: true,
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
    name: 'Punta del Fangar', at: [40.790475, 0.768457], ground: 0.9, since: 1986, lamp: 18.4, flat: true,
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
    name: 'El Garxal', game: true, at: [40.721183, 0.859648], ground: 0.5, since: 1990, lamp: 12.2, flat: true,
    solid: [[0, 1.5], [3, 1.4], [3.6, 0.6], [8.6, 0.6], [9.4, 1.4], [12.4, 1]], turn: 15, flashes: [0, 3],
    build: barbell(0xe0b21c),
  },
  // Porto Cristo: small, in black and white stripes from top to bottom.
  portocristo: {
    name: 'Porto Cristo (Mallorca)', game: true, at: [39.534955, 3.340238], ground: 9.9, since: 1951, lamp: 6.2, flat: true, solid: [[0, 1.8], [4.6, 1.8], [5, 2.2], [5.1, 0.6], [6.8, 0.4]], turn: 5, flashes: [0],
    build: (s) => {
      skin(s, [[-3, 1.7], [4.5, 1.7]], 24, (i) => ((i >> 1) % 2 ? WHITE : 0x23272a));
      gallery(s, 0, 0, 5, 2.2, 1.7, WHITE, WHITE);
      lantern(s, 0, 0, 5, 0.45, 0.6, GREY);
    },
  },
  // ---- Only in the flight simulator, after the Lighthouse Directory (ibiblio.org/lighthouse) and their outlines in OpenStreetMap ----
  sarenella: { name: "S’Arenella · Llançà", at: [42.351409, 3.187042], ground: 11.5, since: 1913, lamp: 9.4, turn: 5, flashes: [0], beams: true, build: round(6.1, 6.2, 0.56, 4.4, 1.9, 7.4) },
  creus: {
    name: 'Cap de Creus', at: [42.318913, 3.315917], ground: 77.3, since: 1853, lamp: 12.9, turn: 10, flashes: [0, 2.5], beams: true,
    build: (s) => {
      keepers(s, -3.7, 1, 0, 5.2, 8.9, 9.2, 0.083, WHITE, STONE);
      keepers(s, -10, -10.5, 0, 4.4, 9.6, 3.1, 0.083, WHITE, STONE);
      s.box(0, 0, 5.2, 8, 2.5, 2.5, 0.083, WHITE, 0.95);
      s.box(0, 0, 7.7, 8, 2.8, 2.8, 0.083, STONE, 1);
      s.tower(0, 0, [[8, 2], [9.6, 1.9]], 20, WHITE);
      gallery(s, 0, 0, 10.4, 2.6, 1.9, WHITE);
      lantern(s, 0, 0, 10.4, 1.5, 2.2, 0xb4c2c6);
    },
  },
  nans: { name: 'Cala Nans · Cadaqués', at: [42.270846, 3.28648], ground: 27, since: 1864, lamp: 8, turn: 25, flashes: [0, 3, 6, 9, 17], beams: true, build: round(5.2, 4.8, -0.11, 3.8, 1.5, 6) },
  roses: { name: 'Roses', at: [42.245866, 3.183179], ground: 12.5, since: 1864, lamp: 11.4, turn: 15, flashes: [1, 3.5, 6, 13.5], dark: 1.5, build: round(9.7, 9.5, 0.767, 5, 2, 9.4) },
  sebastia: {
    name: 'Sant Sebastià · Palafrugell', at: [41.896062, 3.202447], ground: 152.8, since: 1857, lamp: 15.2, turn: 5, flashes: [0], beams: true, from: 17, to: 345,
    build: (s) => {
      keepers(s, -3, -0.5, 0, 6.6, 10.3, 9.8, 0.29, WHITE, 0xe2d8c4, 2);
      s.tower(0, 0, [[6.6, 3.3], [11.2, 3.2]], 28, WHITE);
      gallery(s, 0, 0, 12.1, 3.7, 3.2, WHITE);
      lantern(s, 0, 0, 12.1, 2, 2.9, 0x9fb0b6);
    },
  },
  palamos: {
    name: 'Palamós', at: [41.841401, 3.129113], ground: 12.5, since: 1865, lamp: 9.2, turn: 18, flashes: [1.4, 3.8, 6.2, 11.6, 17], dark: 1,
    build: (s) => {
      keepers(s, 4, 22, 0, 4.2, 8.4, 6, 0.47, WHITE, STONE);
      s.tower(0, 0, [[-5, 2.3], ...rise(0, 2.3, 6.2, 2, 6)], 6, WHITE, 0, climb(3));
      gallery(s, 0, 0, 7.1, 2.7, 2, WHITE);
      lantern(s, 0, 0, 7.1, 1.25, 1.8, GREY);
    },
  },
  tossa: {
    name: 'Tossa de Mar', at: [41.715624, 2.93401], ground: 57.2, since: 1919, lamp: 12.9, turn: 20, flashes: [0, 2.5, 5, 12.5], beams: true, from: 49.7, to: 244.2,
    build: (s) => {
      keepers(s, 0, 0, 0, 5, 6.5, 6.7, 0.467, WHITE, STONE);
      s.box(1.5, -3, 5, 9.6, 2.1, 2.1, 0.467, WHITE, 0.95);
      s.box(1.5, -3, 9.6, 10, 2.6, 2.6, 0.467, STONE, 1);
      gallery(s, 1.5, -3, 10.9, 2.5, 1.9, STONE);
      lantern(s, 1.5, -3, 10.9, 1.35, 1.9, GREY);
    },
  },
  calella: {
    name: 'Calella', at: [41.608141, 2.646404], ground: 39.8, since: 1859, lamp: 14.2, turn: 20, flashes: [0, 2.5, 5, 11, 13.5], beams: true,
    build: (s) => {
      keepers(s, -1.5, 0.5, 0, 5, 8.1, 8.1, 0.445, WHITE, STONE);
      s.tower(0, 0, [[5, 2.9], [7.5, 2.9], [7.6, 3.2], [8, 3.2], [8, 2.3]], 24, WHITE);
      s.tower(0, 0, [[8, 2.3], [11, 2.2]], 24, WHITE);
      gallery(s, 0, 0, 11.9, 2.8, 2.2, STONE);
      lantern(s, 0, 0, 11.9, 1.5, 2.2, 0xb4c2c6);
    },
  },
  arago: {
    name: 'Tarragona · Moll d’Aragó', at: [41.099746, 1.235259], ground: 2.5, since: 1923, lamp: 15, turn: 12, flashes: [0, 2],
    build: (s) => {
      keepers(s, 0, 0, 0, 4.6, 5.2, 5.2, 0.5, 0xa33a2c, STONE);
      s.tower(0, 0, rise(4.6, 2.3, 12, 1.9, 6), 6, 0xa33a2c, 0.5, climb(3));
      s.tower(0, 0, [[11.6, 2.1], [12, 2.1], [12, 1.9]], 6, STONE, 0.5);
      gallery(s, 0, 0, 12.9, 2.6, 1.9, STONE);
      lantern(s, 0, 0, 12.9, 1.25, 1.9, GREY);
    },
  },
  banya: {
    name: 'Punta de la Banya', at: [40.560448, 0.661453], ground: 0.9, since: 1978, lamp: 26, turn: 12, flashes: [0, 3], beams: true,
    build: (s) => {
      s.box(0.2, -0.3, -3, 0.5, 4.5, 3.4, 0.4, 0xbdb7aa, 1);
      s.tower(0, 0, [[0.5, 3.4], [3.7, 3.4], [3.8, 3.7], [4.2, 3.7], [4.2, 0.1]], 28, WHITE);
      skin(s, rise(4.2, 1.6, 20.4, 1.6, 14), 24, (_, row) => (((row - 1) >> 1) % 2 ? WHITE : 0x23272a));
      gallery(s, 0, 0, 21.3, 2.7, 1.6, WHITE, WHITE);
      s.tower(0, 0, [[21.3, 1.5], [23.2, 1.5]], 24, 0x23272a);
      gallery(s, 0, 0, 24.1, 2.5, 1.5, WHITE, WHITE);
      lantern(s, 0, 0, 24.1, 1.05, 1.7, 0x6c7679, 0x6c7679);
    },
  },
  rapita: {
    name: 'La Ràpita', at: [40.607697, 0.585253], ground: 2.7, since: 1864, lamp: 6.8, turn: 10, flashes: [1, 3, 5, 9], dark: 1, hue: [1, 0.12, 0.06],
    build: (s) => {
      keepers(s, 0, 0, 0, 4.4, 6.7, 6.7, 0.687, WHITE, STONE);
      s.tower(0, 0, [[4.4, 1.5], [5.2, 1.5], [5.2, 0.1]], 20, WHITE);
      lantern(s, 0, 0, 5.2, 1.2, 1.5, 0xb9c0c3);
    },
  },
  corballera: { name: 'Punta Corballera', at: [40.576139, 0.595739], ground: 0.9, since: 1990, lamp: 12.2, turn: 3, flashes: [0], build: barbell(SEA_GREEN) },
} satisfies Record<string, Lighthouse>;

// ---------- The light ----------
export const BEAM = 6500; // m
/** Radians that the beams point upwards. */
const LIFT = 0.012;
/** The sheet that a beam is drawn on, always turned to the camera, and below it another one on the sea:
 * how far along (0..1), side (-1..1), and 1 for the one on the sea. Triangles. */
export function beamSheet(): number[] {
  const at: number[] = [], N = 40, far = (i: number) => (i / N) ** 2;
  for (const sea of [1, 0]) for (let i = 0; i < N; i++) for (const [a, b] of [[0, -1], [1, -1], [1, 1], [0, -1], [1, 1], [0, 1]]) at.push(far(i + a), b, sea);
  return at;
}
/** For beamSheet, its mesh at the lamp and turned towards where it points. Needs uAtm and uTime (s). */
export const BEAM_VERTEX = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  varying vec3 vAt; varying vec2 vTo; varying float vSide, vSea, vThin, vFar;
  void main() {
    float s = position.x * ${BEAM.toFixed(1)};
    vec3 lamp = modelMatrix[3].xyz, way = normalize(mat3(modelMatrix) * vec3(1.0, 0.0, ${LIFT.toFixed(4)})), p = lamp + way * s;
    vSea = position.z; vSide = position.y; vFar = s;
    float wide = 2.6 + s * 0.045;
    vec3 side;
    if (vSea > 0.5) {
      // Wider than the beam, as it is above the water; over the waves, that would cut it.
      p.z = 3.5; wide = 12.0 + s * 0.05;
      side = normalize(vec3(-way.y, way.x, 0.0));
    } else side = normalize(cross(way, cameraPosition - p) + vec3(0.0, 0.0, 1e-4));
    vec3 to = cameraPosition - p;
    float d = length(to), least = d * 0.0035; // never thinner than a few pixels: dimmer instead
    vThin = min(1.0, wide / least);
    p += side * position.y * max(wide, least);
    vAt = p;
    vTo = vec2(dot(way, to / d), d);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    #include <logdepthbuf_vertex>
  }`;
export const BEAM_FRAGMENT = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  uniform vec4 uAtm[8]; uniform float uTime;
  varying vec3 vAt; varying vec2 vTo; varying float vSide, vSea, vThin, vFar;
  /** Patches of damp air, or waves: about 0..1. */
  float patches(vec3 p) {
    float n = 0.0, a = 0.5;
    for (int i = 0; i < 3; i++) { n += a * sin(p.x + 1.3 * sin(p.y * 0.7)) * sin(p.y + 0.8 * sin(p.z + p.x * 0.6)); p = p.yzx * 2.1 + 1.7; a *= 0.5; }
    return 0.5 + 0.6 * n;
  }
  void main() {
    #include <logdepthbuf_fragment>
    float night = smoothstep(0.7, 0.4, uAtm[4].x), along = vFar / ${BEAM.toFixed(1)}, edge = 1.0 - vSide * vSide;
    float end = (1.0 - along) * (1.0 - along), air = exp(-vTo.y / 14000.0);
    vec3 c;
    if (vSea > 0.5) {
      float glint = patches(vec3(vAt.xy * 0.05, uTime * 1.5));
      c = vec3(0.8, 0.86, 0.9) * 0.05 * edge * edge * end * (0.35 + 1.1 * glint * glint) * smoothstep(0.0, 250.0, vFar);
    } else {
      // Thin and dense at the lamp, wide and faint far out; much brighter when it comes towards the eye.
      float core = exp(-26.0 * vSide * vSide) / (1.0 + vFar / 900.0), halo = exp(-4.5 * vSide * vSide) * edge;
      float dense = 1.0 / (1.0 + vFar / 420.0), ahead = max(vTo.x, 0.0), behind = max(-vTo.x, 0.0);
      float eye = 0.75 + 2.4 * ahead * ahead * ahead + 0.35 * behind * behind;
      float mist = mix(1.0, 0.6 + 0.8 * patches(vec3(vAt.xy * 0.0022 + uTime * 0.02, vAt.z * 0.01)), smoothstep(30.0, 500.0, vFar));
      c = (vec3(1.0, 0.97, 0.9) * core * 0.5 + vec3(1.0, 0.86, 0.62) * halo * 0.2) * (0.12 + dense) * end * eye * mist;
      c *= smoothstep(15.0, 220.0, vTo.y); // not when the eye is in it
    }
    gl_FragColor = vec4(c * night * air * vThin, 1.0);
  }`;
/** What dazzles of each lamp: a point, with its colour and how bright it is (0..1) in \`paint\`. Needs uAtm and uHigh: the picture's, in pixels. */
export const GLARE_VERTEX = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  uniform vec4 uAtm[8]; uniform float uHigh;
  attribute vec4 paint; varying vec4 vPaint;
  void main() {
    vec3 p = (modelMatrix * vec4(position, 1.0)).xyz, to = cameraPosition - p;
    float d = length(to), near = min(1.0, 1800.0 / d);
    // A little nearer than it is, out of its own lantern.
    vec4 mv = viewMatrix * vec4(p + to * min(0.5, 6.0 / d), 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uHigh * (0.035 + 0.3 * paint.w) * mix(0.16, 1.0, near), 5.0, 420.0);
    vPaint = vec4(paint.rgb * smoothstep(0.7, 0.4, uAtm[4].x) * exp(-d / 30000.0) * smoothstep(50000.0, 25000.0, d), paint.w);
    if (vPaint.r + vPaint.g + vPaint.b < 0.01) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    #include <logdepthbuf_vertex>
  }`;
export const GLARE_FRAGMENT = /* glsl */ `
  #include <logdepthbuf_pars_fragment>
  varying vec4 vPaint;
  void main() {
    #include <logdepthbuf_fragment>
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float r = length(q), out1 = max(0.0, 1.0 - r), w = vPaint.w;
    float core = exp(-r * r * mix(60.0, 130.0, w)) * 1.6, halo = out1 * out1 * out1 * (0.3 + 0.25 * w);
    // Six fine rays, as in the eye.
    float turn = atan(q.y, q.x) * 3.0 + 0.4, rays = pow(abs(cos(turn)), 60.0) * out1 * out1 * 0.5 * w;
    gl_FragColor = vec4((vPaint.rgb * (halo + rays) + mix(vPaint.rgb, vec3(1.0), 0.6) * core) * (0.55 + 0.6 * w), 1.0);
  }`;
/** Where each beam points at a time (s), in radians from the east, anticlockwise; null towards the land, where the lantern is covered. */
export function beamsAt({ turn = 1, flashes = [], from = 0, to = 360 }: Lighthouse, time: number): (number | null)[] {
  return flashes.map((f) => {
    // Bearings go clockwise from north.
    const turned = ((((time - f) / turn) % 1) + 1) % 1 * 360;
    return turned >= from && turned <= to ? ((90 - turned) * PI) / 180 : null;
  });
}
/** How bright the lamp itself is seen from a direction (radians, as above): when a beam goes by, or when it flashes. */
export function flashAt(spec: Lighthouse, time: number, way: number): number {
  const { turn, flashes = [], dark } = spec;
  if (!turn) return 0;
  if (spec.beams) return beamsAt(spec, time).reduce<number>((sum, a) => (a === null ? sum : sum + Math.exp(-((Math.atan2(sin(way - a), cos(way - a)) / 0.09) ** 2))), 0);
  const since = flashes.map((f) => (((time - f) % turn) + turn) % turn);
  if (dark) return since.some((t) => t < dark) ? 0 : 0.35;
  return since.reduce((sum, t) => sum + (t < 0.6 ? sin((t / 0.6) * PI) * 0.6 : 0), 0);
}
