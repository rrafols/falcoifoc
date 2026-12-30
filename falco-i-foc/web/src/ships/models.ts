// The ships: two warships of the Spanish Republic measured from photos and a builder's model, two merchantmen of the
// thirties, a landing barge and a patrol boat. Ship frame: see kit.ts.
import type { P3 } from '../cars/kit';
import { bent, box, lathe, sheet, tube, turned } from '../cars/kit';
import type { Paint } from './coat';
import { anchors, bollards, cowl, deckGun, derrick, flak, funnel, hatch, house, Hull, ladder, lifeboat, mast, raft, rail, railSides, rudder, screws, torpedoTubes, turret, winch, wire, type Lines, type Yard } from './kit';

export interface ShipModel {
  id: ShipId;
  name: string;
  year: string;
  about: string;
  lines: Lines;
  paints: [Paint, ...Paint[]];
  /** Top of each funnel, m. */
  smoke: P3[];
  /** Letters on the bow: where along the ship, how high above the water, size, and colour. */
  mark?: { x: number; z: number; high: number; wide: number; color: string; text: string };
  /** Its name, on both sides of the bow and on the stern. */
  names?: { x: number; z: number; high: number; wide: number; color: string; text: string[] };
  build(yard: Yard, hull: Hull): void;
}
export type ShipId = 'freighter' | 'liner' | 'destroyer' | 'cruiser' | 'barge' | 'launch';

// ---------- Cargo steamer ----------
const freighter: ShipModel = {
  id: 'freighter', name: 'Cargo steamer', year: '1920s', about: 'A “three-island” tramp of 100 metres, like those that carried what both sides lived on. Four holds, two masts with their derricks, and the bridge and boilers in the middle.',
  lines: {
    stern: -47.5, bow: 48, draught: 5.2, round: 7, full: 7, rake: [1.6, 2.6], under: [0.6, 5.5], flare: 1.6,
    water: [[-47.5, 2.6], [-42, 4], [-34, 6.2], [-22, 7], [22, 7], [33, 5.7], [41, 3.2], [48, 0.05]],
    top: [[-47.5, 5.4], [-42, 6.3], [-32, 7], [24, 7], [34, 6.4], [42, 4.3], [48, 0.25]],
    deck: [[-47.5, 6.7], [-37, 6.4], [-37, 4.1], [-13, 3.7], [-13, 6.1], [13, 6.1], [13, 3.7], [33, 4.4], [33, 6.9], [48, 7.9]],
    bulwark: [[-47.5, 0], [-37, 0], [-37, 1.15], [-13, 1.15], [-13, 0], [13, 0], [13, 1.15], [33, 1.15], [33, 0], [42, 0], [42, 0.9], [48, 0.9]],
  },
  paints: [
    { name: 'Black, with a buff funnel', hull: '#23272b', upper: '#cfc8b4', boot: '#3a1512', line: 3.1, iron: '#6a5a4c' },
    { name: 'Wartime grey', hull: '#59636a', upper: '#6f7a80', buff: '#5e696f', white: '#7d878b', band: '#4b555b', iron: '#565b5c', boot: '#1c1e20' },
    { name: 'Rusty red', hull: '#5a2f28', upper: '#a89d86', boot: '#1b1716', iron: '#5c4a40', buff: '#2b2b2b', band: '#a33a2a' },
  ],
  smoke: [[-5.9, 0, 21.5]],
  names: { x: 42.3, z: 6.6, high: 0.75, wide: 5.4, color: '#d9d4c2', text: ['MERCÈ', 'MONTSERRAT', 'EULÀLIA'] },
  build(y, hull) {
    hull.build(y, (x) => (Math.abs(x) < 13 ? 'planks' : 'iron'));
    const z = hull.deck;
    // Forecastle and poop.
    anchors(y, hull, 43.6, 4.6, 1.9, 40.5);
    railSides(y, hull, 33.4, 41.8); railSides(y, hull, -47, -37.4); railSides(y, hull, -12.6, 12.6);
    bollards(y, [[37, 4.2, z(37)], [-43.5, 4.4, z(-43.5)], [28.5, 5.7, z(28.5)], [-33.5, 5.7, z(-33.5)]]);
    cowl(y, [35, 2.4, z(35)], 1.6, 0.28, 0.3); cowl(y, [35, -2.4, z(35)], 1.6, 0.28, -0.3);
    house(y, { x: -41.5, l: 7, w: 3.4, z: z(-41), h: 2.3, ports: 1.5, doors: [2.4], eaves: 0.5, rail: true, front: 0.4 });
    y.add('dark', lathe([[0, 0.25], [0.7, 0.2], [0.8, 0.1]], [-44, 0, z(-44) + 2.4], 'z', 10)).add('timber', turnedWheel(-43.7, z(-44) + 3.2, 0.7));
    mastPole(y, [-46.6, 0, z(-46.6)], 5.4);
    // Four holds, two on each side of the masts.
    for (const [m, holds, way] of [[23, [28.2, 17.4], 1], [-25, [-19, -31.2], 1]] as const) {
      const deck = z(m), house2: P3 = [m, 0, deck];
      for (const h of holds) hatch(y, h, 7, 2.9, z(h), 1.1);
      house(y, { x: m, l: 2.6, w: 2.7, z: deck, h: 2.3, doors: [0], front: 0.15, back: 0.15, eaves: 0.25 });
      const top = mast(y, [house2[0], 0, deck + 2.3], 19, 0.42, { shrouds: { y: 7.7, dx: 1.2 * way, up: 14 } });
      y.add('buff', box([m, 0, deck + 16.4], [0.9, 2.4, 0.16], 0.03));
      const at: P3 = [m, 0, deck + 16.2];
      for (const s of [1, -1]) for (const e of [1, -1]) {
        const to = e > 0 ? holds[0] + 2.2 : holds[1] - 2.2;
        derrick(y, [m + e * 1.6, s * 1.9, deck + 2.6], [to, s * 1.7, deck + 9.2], [at[0] + e * 0.4, s * 1, at[2]]);
        winch(y, m + e * 2.35, s * 1.65, z(m + e * 2.35));
        cowl(y, [m + e * 0.4, s * 2.1, deck + 2.3], 1.3, 0.26, e > 0 ? 0.4 * s : Math.PI - 0.4 * s);
      }
      if (m > 0) wire(y, top, [hull.x(47.4, z(47)), 0, z(47) + 0.9], 0.03, 0.4);
      else wire(y, top, [-46.6, 0, z(-46.6) + 0.4], 0.03, 0.3);
    }
    wire(y, [23, 0, z(23) + 20.6], [-25, 0, z(-25) + 20.6], 0.022, 0.9);
    // Amidships: the house of the officers, the boat deck, the bridge.
    const b = 6.1;
    house(y, { x: 5.4, l: 10.8, w: 5.6, z: b, h: 2.5, front: 1.4, ports: 1.35, doors: [-3.6], eaves: 0.75, rail: true, roof: 'planks' });
    house(y, { x: 6.6, l: 6.4, w: 4.4, z: b + 2.62, h: 2.4, front: 1.6, ports: 1.3, doors: [-1.8], eaves: 0.8, rail: true, roof: 'planks' });
    house(y, { x: 7.3, l: 3.6, w: 3, z: b + 5.14, h: 2.3, front: 0.9, stuff: 'timber', panes: { sill: 1.05, high: 0.85, wide: 0.62, gap: 0.16 }, eaves: 0.3, doors: [-1.1], rail: true });
    for (const s of [1, -1]) {
      // Wings of the bridge, with their shelter and lamps.
      y.add('timber', box([7.3, s * 4.95, b + 5.06], [1.7, 4, 0.1], 0)).add('upper', box([8.15, s * 4.95, b + 5.65], [0.06, 4, 1.1], 0)).add('upper', box([7.3, s * 6.95, b + 5.65], [1.7, 0.06, 1.1], 0));
      y.add('dark', box([7.7, s * 7.05, b + 5.75], [0.7, 0.3, 0.45], 0.03)).add('upper', tube([[7.3, s * 6.5, b], [7.3, s * 6.5, b + 5]], 0.08, 6));
      lifeboat(y, [1.6, s * 5.7, b + 3.85], 7.4, s);
      cowl(y, [-1.4, s * 3.3, b + 2.6], 2.9, 0.46, 0.35 * s); cowl(y, [-10.6, s * 3.2, b + 2.4], 2.5, 0.42, Math.PI - 0.3 * s);
      ladder(y, [-0.8, s * 6, b], [0.6, s * 6, b + 2.6], 0.6);
      raft(y, [-9.6, s * 4.6, b + 2.75], 1.3, 0.75);
    }
    y.add('brass', lathe([[0, 0.24], [0.9, 0.2], [1, 0.3], [1.25, 0.26], [1.3, 0]], [8.2, 0, b + 7.55], 'z', 14)).add('dark', tube([[6.2, 1.6, b + 7.5], [6.2, 1.6, b + 9.4]], 0.05, 5));
    // Casing of the engines, with the skylight, and the funnel over the boilers.
    house(y, { x: -6.4, l: 11.4, w: 3.9, z: b, h: 2.4, front: 0.3, ports: 1.9, doors: [-3.4, 3], eaves: 0.2 });
    y.add('upper', sheet([[[-11.6, -1.5, b + 2.5], [-7.6, -1.5, b + 2.5]], [[-11.6, 0, b + 3.5], [-7.6, 0, b + 3.5]], [[-11.6, 1.5, b + 2.5], [-7.6, 1.5, b + 2.5]]], [-9, 0, 0]));
    if (y.fine) for (const s of [1, -1]) for (const x of [-11, -10, -9, -8.2]) y.add('glass', turned(box([x, s * 0.78, b + 3.02], [0.62, 0.72, 0.05], 0), 'x', -s * 0.588, [x, s * 0.78, b + 3.02]));
    funnel(y, [-4.8, 0, b + 2.5], { high: 13, l: 1.75, w: 1.45, rake: 0.075, bands: [[0.55, 0.72, 'band']], stays: 4.6 });
    screws(y, -44.6, [0], -3.1, 1.9);
    rudder(y, -46.2, 2.9, -5, 0.4);
    // Draught of water in the scuppers: freeing ports under the bulwarks.
    if (y.fine) for (const x of [-34, -30, -26, -22, -17, 16, 20, 24, 29]) for (const s of [1, -1]) { const p = hull.on(x, z(x) + 0.32, 0.02, s); y.placed(p, hull.turn(x, p[2]) * s, () => y.add('dark', box([0, 0, 0], [0.04, 1.1, 0.42], 0))); }
    hull.ports(y, -45, -38.5, 1.6, () => 5.4, 0.18); hull.ports(y, -11, 11.5, 2.1, () => 4.7, 0.18); hull.ports(y, 34.5, 40, 1.8, () => 5.6, 0.18);
  },
};
function turnedWheel(x: number, z: number, r: number) {
  return tube(Array.from({ length: 20 }, (_, i): P3 => { const a = (i / 20) * Math.PI * 2; return [x, Math.cos(a) * r, z + Math.sin(a) * r]; }), 0.05, 5, true);
}
const mastPole = (y: Yard, at: P3, high: number) => y.add('white', tube([at, [at[0] - high * 0.16, at[1], at[2] + high]], [0.07, 0.035], 5));

// ---------- Mail ship ----------
const liner: ShipModel = {
  id: 'liner', name: 'Mail ship', year: '1931', about: 'The line between Barcelona and the islands had motor ships like this one, named after cities. In August 1936 several of them took the Republic’s militia to Mallorca. Drawn after the type, not measured from one ship.',
  lines: {
    stern: -49, bow: 50, draught: 4.7, round: 9, full: 5, rake: [3.2, 3], under: [1, 7], flare: 1.5,
    water: [[-49, 1.8], [-40, 4.4], [-28, 6.6], [-10, 7.2], [12, 7.1], [28, 5.4], [40, 2.6], [50, 0.05]],
    top: [[-49, 5.6], [-40, 6.6], [-26, 7.3], [16, 7.3], [30, 6.4], [41, 3.9], [50, 0.25]],
    deck: [[-49, 6.7], [-20, 6], [15, 6.1], [31, 6.7], [31, 9], [50, 9.8]],
    bulwark: [[-49, 0], [41, 0], [41, 1], [50, 1]],
  },
  paints: [
    { name: 'White over black', hull: '#1f2326', upper: '#e2dfd3', boot: '#5a1d17', line: 5.6, planks: '#b0946a', band: '#a3262a', buff: '#c79a4e' },
    { name: 'All white', hull: '#dcdace', upper: '#e2dfd3', boot: '#25432f', planks: '#b0946a', band: '#a3262a', buff: '#c79a4e' },
    { name: 'Wartime grey', hull: '#5b656b', upper: '#737d82', white: '#7f898d', buff: '#616c71', band: '#4c565b', planks: '#84755c' },
  ],
  smoke: [[4.7, 0, 24.4], [-11.3, 0, 24]],
  names: { x: 41.5, z: 8.2, high: 0.8, wide: 8.4, color: '#e6e1cf', text: ['CIUDAD DE BARCELONA', 'CIUDAD DE MAHÓN', 'CIUDAD DE CÁDIZ'] },
  build(y, hull) {
    const z = hull.deck;
    hull.build(y, () => 'planks');
    anchors(y, hull, 44.6, 6.1, 1.8, 41);
    railSides(y, hull, 31.4, 40.8); railSides(y, hull, -48.6, 30.6);
    bollards(y, [[37.5, 4, z(37.5)], [-45, 4.4, z(-45)]]);
    // Three decks of white, each shorter than the one below, with walks along the sides.
    const a = 6.05;
    house(y, { x: -7, l: 58, w: 5.7, z: a, h: 2.55, front: 2.4, back: 1.6, panes: { sill: 0.95, high: 0.85, wide: 0.85, gap: 0.85, back: true }, doors: [-24, -8, 8, 24] });
    slab(y, -7, 62, 6.95, a + 2.55, 2.6, 2);
    house(y, { x: -3.5, l: 47, w: 5.1, z: a + 2.75, h: 2.5, front: 2.6, back: 1.4, panes: { sill: 0.8, high: 1.05, wide: 1.25, gap: 0.5, back: true }, doors: [-19, 0, 18] });
    slab(y, -3.5, 53, 6.85, a + 5.25, 3, 2);
    house(y, { x: 1, l: 32, w: 3.7, z: a + 5.45, h: 2.35, front: 2, back: 0.6, ports: 1.5, doors: [-13, -2, 11] });
    slab(y, 1.6, 34, 4.3, a + 7.8, 2.4, 1);
    house(y, { x: 14.2, l: 5, w: 3.2, z: a + 8, h: 2.35, front: 1.6, panes: { sill: 1, high: 0.9, wide: 0.6, gap: 0.12 }, eaves: 0.3, doors: [-1.6], rail: true });
    for (const s of [1, -1]) {
      y.add('planks', box([14.4, s * 5.1, a + 7.9], [2.2, 4, 0.12], 0)).add('upper', box([15.45, s * 5.1, a + 8.5], [0.06, 4, 1.15], 0)).add('upper', box([14.4, s * 7.05, a + 8.5], [2.2, 0.06, 1.15], 0)).add('upper', tube([[14.4, s * 6.4, a + 5.3], [14.4, s * 6.4, a + 7.9]], 0.09, 6));
      if (y.fine) {
        for (let x = -37; x <= 23; x += 2.6) y.add('white', tube([[x, s * 6.75, a], [x, s * 6.75, a + 2.55]], 0.05, 5));
        for (let x = -28; x <= 21; x += 2.6) y.add('white', tube([[x, s * 6.65, a + 2.75], [x, s * 6.65, a + 5.25]], 0.045, 5));
        rail(y, line(-36, 21, s * 6.8, a + 2.75)); rail(y, line(-28.5, 20.5, s * 6.72, a + 5.45)); rail(y, line(-14, 12, s * 4.1, a + 8));
        ladder(y, [-30, s * 6.1, a], [-28.4, s * 6.1, a + 2.7], 0.7); ladder(y, [-24.6, s * 6, a + 2.75], [-23, s * 6, a + 5.4], 0.7);
      }
      for (const x of [-21, -11.5, -2, 7.5]) lifeboat(y, [x, s * 5.95, a + 7.1], 7.8, s);
      for (const x of [-7.4, 9.8]) cowl(y, [x, s * 2.6, a + 7.9], 1.9, 0.42, 0.4 * s);
    }
    funnel(y, [5.4, 0, a + 7.9], { high: 10.4, l: 2.5, w: 1.75, rake: 0.07, bands: [[0.55, 0.74, 'band']], stays: 3.6 });
    funnel(y, [-10.6, 0, a + 7.9], { high: 10, l: 2.5, w: 1.75, rake: 0.07, bands: [[0.55, 0.74, 'band']], stays: 3.6 });
    house(y, { x: -3, l: 5.4, w: 1.9, z: a + 7.9, h: 1.2, front: 0.2, panes: { sill: 0.35, high: 0.55, wide: 0.6, gap: 0.2, front: false } });
    // Cargo ahead and aft.
    hatch(y, 26, 5, 2.2, z(26), 1); hatch(y, 36.5, 3.6, 1.7, z(36.5), 0.9); hatch(y, -40.6, 4.6, 2.2, z(-40.6), 1);
    for (const [m, e] of [[30, 1], [-36.4, -1]] as const) {
      const top = mast(y, [m, 0, z(m)], 23, 0.38, { rake: 0.05, shrouds: { y: 6, dx: 1.4, up: 16 } });
      for (const s of [1, -1]) { derrick(y, [m - e * 0.8, s * 0.8, z(m) + 1.8], [m - e * 6, s * 1.6, z(m) + 8.6], [m - 0.6, 0, z(m) + 14.5], 0.14); winch(y, m - e * 1.9, s * 1.5, z(m)); }
      wire(y, top, e > 0 ? [hull.x(49, z(49)), 0, z(49) + 1] : [-48, 0, z(-48) + 1], 0.028, 0.4);
    }
    wire(y, [28.9, 0, z(30) + 22.6], [-37.5, 0, z(-36.4) + 22.6], 0.02, 1);
    mastPole(y, [-48.4, 0, z(-48.4)], 5);
    screws(y, -43, [2.6, -2.6], -2.9, 1.5);
    rudder(y, -46, 2.8, -4.5, 0.3);
    hull.ports(y, -44, 40, 2, () => 4.6, 0.19); hull.ports(y, -38, 36, 2, () => 2.4, 0.19); hull.ports(y, 32.4, 39, 1.7, () => 7.7, 0.18);
  },
};
const line = (x0: number, x1: number, y: number, z: number): P3[] => Array.from({ length: 5 }, (_, i): P3 => [x0 + ((x1 - x0) * i) / 4, y, z]);
/** A deck that is wider than the house under it. */
function slab(y: Yard, x: number, l: number, w: number, z: number, front: number, back: number): void {
  house(y, { x, l, w, z: z + 0.12, h: 0.1, front, back, roof: 'planks' });
  y.add('dark', sheet([[[x + l / 2 - front, -w, z - 0.001], [x + l / 2 - front, w, z - 0.001]], [[x - l / 2 + back, -w, z - 0.001], [x - l / 2 + back, w, z - 0.001]]], [x, 0, z + 9]));
}

// ---------- Destroyer ----------
const destroyer: ShipModel = {
  id: 'destroyer', name: 'Destroyer, Churruca class', year: '1932', about: 'The best ships of the Republic’s navy: 102 metres, five guns of 120 mm, six torpedo tubes and up to 36 knots. Almirante Antequera and Almirante Miranda covered the landing in Mallorca, with their initials on the bow.',
  lines: {
    stern: -50.3, bow: 50.2, draught: 3.2, round: 5, full: 2.7, rake: [1.5, -0.6], under: [1.6, 9], flare: 1.15,
    water: [[-50.3, 2.5], [-42, 3.5], [-26, 4.5], [-4, 4.85], [10, 4.6], [26, 3.2], [40, 1.35], [50.2, 0.04]],
    top: [[-50.3, 3.1], [-42, 3.7], [-26, 4.6], [-4, 4.85], [10, 4.8], [26, 4.1], [40, 2.35], [50.2, 0.2]],
    deck: [[-50.3, 2.9], [-30, 2.75], [6, 3], [6, 5.4], [24, 5.8], [40, 6.5], [50.2, 7.2]],
  },
  paints: [
    { name: 'Navy grey', hull: '#7d868a', upper: '#848d91', iron: '#4e5251', boot: '#17191a', buff: '#848d91', white: '#a5acae' },
    { name: 'Dark grey', hull: '#4d565c', upper: '#566066', iron: '#3b3f41', boot: '#141617', buff: '#566066', white: '#7e888d' },
  ],
  smoke: [[6.2, 0, 14.4], [-9.6, 0, 14]],
  mark: { x: 34.5, z: 3.55, high: 2.7, wide: 6.6, color: '#dcdfdc', text: 'AA' },
  build(y, hull) {
    const z = hull.deck;
    hull.build(y);
    anchors(y, hull, 43.6, 4.9, 1.5, 39.5);
    railSides(y, hull, -49.6, 5.6, 0.12); railSides(y, hull, 6.4, 48.5, 0.12);
    bollards(y, [[36.4, 1.5, z(36.4)], [22.5, 3.2, z(22.5)], [-46.5, 2, z(-46.5)], [-20, 4, z(-20)]]);
    // Two guns ahead, the second over the first.
    deckGun(y, [29.6, 0, z(29.6)], 0, 0.12);
    house(y, { x: 20.4, l: 9.4, w: 2.7, z: z(20.4), h: 2.35, front: 2, back: 0.2, ports: 1.7, doors: [-3.2], eaves: 0.2 });
    deckGun(y, [22.6, 0, z(20.4) + 2.4], 0, 0.12);
    y.add('upper', sheet([-1, -0.6, 0, 0.6, 1].map((k): P3[] => [[25.4 - 0.9 * k * k, k * 2.7, z(20.4) + 2.4], [25.4 - 0.9 * k * k, k * 2.7, z(20.4) + 3.3]]), [20, 0, z(20) + 3]));
    // The bridge: three floors, open on top, with the director.
    const b = 5.6;
    house(y, { x: 14, l: 7.4, w: 3.5, z: b, h: 2.4, front: 0.5, ports: 1.5, doors: [-2] });
    house(y, { x: 14.4, l: 6.2, w: 2.9, z: b + 2.4, h: 2.4, front: 1.9, ports: 1.4, doors: [-2.1], eaves: 0.25 });
    house(y, { x: 14.8, l: 5, w: 2.8, z: b + 4.9, h: 2.2, front: 2, panes: { sill: 1, high: 0.75, wide: 0.55, gap: 0.14 }, eaves: 0.25, doors: [-1.5] });
    const c = b + 7.2;
    y.add('upper', sheet(Array.from({ length: 13 }, (_, i): P3[] => { const a = -Math.PI / 2 + (i / 12) * Math.PI, p: P3 = [14.6 + Math.cos(a) * 2.4, Math.sin(a) * 2.75, c]; return [p, [p[0] + Math.cos(a) * 0.12, p[1], c + 1.15]]; }), [14, 0, c]));
    y.add('upper', lathe([[0, 0.7], [1.5, 0.6], [1.55, 1.05], [2.5, 1.05], [2.75, 0.8], [2.8, 0]], [14.2, 0, c], 'z', y.fine ? 24 : 10)).add('upper', tube([[14.2, -2.1, c + 2.1], [14.2, 2.1, c + 2.1]], 0.2, y.fine ? 10 : 5));
    for (const s of [1, -1]) {
      y.add('brass', lathe([[0, 0.16], [0.9, 0.12], [1, 0.22], [1.2, 0.2]], [15.9, s * 1.3, c], 'z', 10));
      searchlight(y, [12.6, s * 3.3, b + 4.9], 0.42, s * 0.8);
      y.add('upper', box([12.6, s * 3.2, b + 4.82], [1.6, 1.3, 0.1], 0));
      lifeboat(y, [4.6, s * 4.1, z(4) + 2.6], 6.6, s, { stuff: 'upper' }); lifeboat(y, [-3.6, s * 4, z(-4) + 2.2], 7, s, { stuff: 'upper' });
      for (const [x, d] of [[1.6, 1], [-4.6, -1]] as const) cowl(y, [x, s * 1.9, 3], 2.4, 0.4, d > 0 ? 0.3 * s : Math.PI, 'upper');
      raft(y, [-13.6, s * 3.5, 3.5], 1.25, 0.7); raft(y, [10.8, s * 3.75, b + 1.5], 1.15, 0.65, s * 1.45);
      ladder(y, [5.6, s * 3.2, 3], [6.6, s * 3.2, 5.4], 0.6);
      // Depth charges, thrower and racks.
      for (let i = 0; i < 5; i++) y.add('dark', lathe([[-0.35, 0.001], [-0.35, 0.22], [0.35, 0.22], [0.35, 0.001]], [-48.4 + i * 0.52, s * 1.35, 3.25], 'y', y.fine ? 12 : 6));
      y.add('dark', box([-47.4, s * 1.35, 2.98], [2.8, 0.8, 0.1], 0));
    }
    const top = mast(y, [10.6, 0, b + 2.2], 23.5, 0.26, { rake: 0.09, stuff: 'upper', shrouds: { y: 3.5, dx: 3.4, up: 14 }, yardArm: { up: 14.5, half: 3.2 } });
    y.add('upper', lathe([[-0.6, 0.35], [-0.55, 0.75], [0.35, 0.8], [0.4, 0.74]], [9.35, 0, b + 16], 'z', 12));
    // Two funnels that lean aft, the engine room, tubes and the searchlight tower.
    funnel(y, [7, 0, b - 0.1], { high: 8.9, l: 1.75, w: 1.35, rake: 0.09, stuff: 'upper', bands: [], stays: 3.4 });
    house(y, { x: -2.4, l: 11, w: 2.5, z: 3, h: 1.5, front: 0.4, ports: 0 });
    flak(y, [-2.2, 0, 4.5], Math.PI / 2, 1.5);
    funnel(y, [-8.6, 0, 3], { high: 11, l: 1.75, w: 1.35, rake: 0.09, stuff: 'upper', bands: [[0.68, 0.72, 'band'], [0.76, 0.8, 'band'], [0.84, 0.86, 'band']], stays: 3.9 });
    house(y, { x: -8.8, l: 6, w: 2.4, z: 2.9, h: 1.7, front: 0.3 });
    torpedoTubes(y, [-15.8, 0, 2.95], 0); torpedoTubes(y, [-28.4, 0, 2.85], Math.PI);
    house(y, { x: -22, l: 4.2, w: 2, z: 2.85, h: 2.2, front: 0.2, doors: [0], ports: 1.6 });
    y.add('upper', tube([[-22, 0, 5], [-22, 0, 7.6]], [0.55, 0.42], 10)).add('upper', lathe([[0, 1.2], [0.1, 1.25], [0.12, 0]], [-22, 0, 7.6], 'z', 16));
    searchlight(y, [-22, 0, 7.7], 0.7, 0);
    // Two guns astern, one over the other, and one amidships over the after deckhouse.
    house(y, { x: -37, l: 8.6, w: 2.5, z: 2.85, h: 2.3, front: 0.3, back: 1.2, ports: 1.7, doors: [3], eaves: 0.2 });
    deckGun(y, [-38, 0, 5.25], Math.PI, 0.12);
    deckGun(y, [-44.2, 0, 2.9], Math.PI, 0.12);
    deckGun(y, [-33.4, 0, 5.2], Math.PI, 0.12, 1.9);
    const aft = mast(y, [-31.2, 0, 2.85], 13, 0.16, { rake: 0.05, stuff: 'upper' });
    wire(y, top, aft, 0.018, 0.9); wire(y, [top[0] + 0.5, 1.6, top[2] - 8], [aft[0], 0.8, aft[2] - 1], 0.016, 0.8); wire(y, [top[0] + 0.5, -1.6, top[2] - 8], [aft[0], -0.8, aft[2] - 1], 0.016, 0.8);
    wire(y, top, [48, 0, z(48) + 1], 0.02, 0.4);
    mastPole(y, [-49.8, 0, 2.9], 3.6); mastPole(y, [49.8, 0, 7.2], 3);
    screws(y, -41, [2.1, -2.1], -2.5, 1.45);
    rudder(y, -45, 3.2, -3, 0.2);
    hull.ports(y, 9, 42, 1.9, (x) => z(x) - 1.35, 0.16); hull.ports(y, 13, 36, 1.9, () => 2.1, 0.16); hull.ports(y, -47, 4, 2.1, () => 1.75, 0.16);
  },
};
function searchlight(y: Yard, at: P3, r: number, turn: number): void {
  y.placed(at, turn, () => {
    y.add('gun', lathe([[0, r * 0.6], [r * 0.4, r * 0.3], [r * 0.8, r * 0.3]], [0, 0, 0], 'z', 10)).add('gun', lathe([[-r * 0.9, 0.01], [-r * 0.8, r * 0.7], [-r * 0.4, r], [r * 0.7, r], [r * 0.7, r * 0.9]], [0, 0, r * 1.7], 'x', y.fine ? 20 : 8)).add('glass', lathe([[r * 0.62, r * 0.9], [r * 0.7, 0.01]], [0, 0, r * 1.7], 'x', y.fine ? 20 : 8));
    for (const s of [1, -1]) y.add('gun', box([0, s * r * 1.12, r * 1.2], [r * 0.3, r * 0.12, r * 1.5], 0.01));
  });
}

// ---------- Cruiser ----------
const cruiser: ShipModel = {
  id: 'cruiser', name: 'Cruiser, Libertad class', year: '1927', about: 'Launched as Príncipe Alfonso and renamed Libertad in 1931: 176 metres, eight guns of 152 mm and 33 knots. It covered the last day of the landing in Mallorca. Drawn from the builder’s model in the Naval Museum of Madrid.',
  lines: {
    stern: -88, bow: 87, draught: 5.1, round: 9, full: 3.2, rake: [1.3, 1], under: [1, 13], flare: 1.2,
    water: [[-88, 3], [-74, 5.6], [-50, 7.7], [-12, 8.3], [14, 8], [44, 5.6], [68, 2.4], [87, 0.05]],
    top: [[-88, 4.6], [-74, 6.3], [-50, 7.9], [-12, 8.3], [14, 8.25], [44, 6.9], [68, 3.9], [87, 0.25]],
    deck: [[-88, 5.2], [-46, 4.7], [-46, 7.3], [20, 7.4], [55, 8.2], [87, 9.8]],
  },
  paints: [
    { name: 'Light grey', hull: '#939b9f', upper: '#9aa2a5', boot: '#17191a', planks: '#a88b61', white: '#b4bbbd', buff: '#9aa2a5' },
    { name: 'Dark grey', hull: '#565f65', upper: '#5e686d', boot: '#141617', planks: '#6e6350', white: '#838d91', buff: '#5e686d' },
  ],
  smoke: [[14.3, 0, 23.6], [0.4, 0, 23.4]],
  names: { x: -79, z: 4, high: 0.7, wide: 6.4, color: '#c9a659', text: ['LIBERTAD', 'MIGUEL DE CERVANTES', 'MÉNDEZ NÚÑEZ'] },
  build(y, hull) {
    const z = hull.deck;
    hull.build(y, () => 'planks');
    anchors(y, hull, 74.6, 6.9, 2.3, 68);
    railSides(y, hull, -87, -46.6, 0.15); railSides(y, hull, -45.4, 84, 0.15);
    bollards(y, [[63, 3.2, z(63)], [34, 6.4, z(34)], [-60, 6, z(-60)], [-81, 4, z(-81)], [-20, 7.3, z(-20)]]);
    // A single gun, then twins over it; the same astern, and one twin amidships.
    turret(y, [54.4, 0, z(54)], 0, false);
    y.add('upper', lathe([[-0.2, 2.9], [2.5, 2.9], [2.5, 0]], [45.2, 0, z(45)], 'z', y.fine ? 32 : 12));
    turret(y, [45.2, 0, z(45) + 2.6], 0, true);
    turret(y, [-16.4, 0, z(-16) + 2.4], Math.PI, true, 2.2);
    turret(y, [-43, 0, z(-43) + 2.5], Math.PI, true);
    turret(y, [-61.5, 0, z(-61)], Math.PI, false);
    y.add('upper', lathe([[-0.2, 2.9], [2.4, 2.9], [2.4, 0]], [-43, 0, z(-43)], 'z', y.fine ? 32 : 12)).add('upper', lathe([[-0.2, 2.8], [2.3, 2.8], [2.3, 0]], [-16.4, 0, z(-16)], 'z', y.fine ? 32 : 12));
    // Forward: deckhouse, conning tower, bridge and director.
    const a = 7.6;
    house(y, { x: 29.5, l: 21, w: 5.1, z: a, h: 2.6, front: 2.5, back: 0.4, ports: 1.8, doors: [-8, 2], eaves: 0.35, rail: true });
    house(y, { x: 31.2, l: 11.6, w: 4, z: a + 2.7, h: 2.5, front: 3, ports: 1.5, doors: [-4.2], eaves: 0.4, rail: true });
    y.add('upper', lathe([[0, 2.1], [2.7, 2.1], [2.9, 1.9], [2.95, 0]], [37, 0, a + 2.6], 'z', y.fine ? 28 : 12));
    house(y, { x: 31, l: 8, w: 3.8, z: a + 5.3, h: 2.4, front: 3, ports: 1.5, doors: [-2.6], eaves: 0.5, rail: true });
    house(y, { x: 31.4, l: 6, w: 3.6, z: a + 7.8, h: 2.3, front: 2.9, panes: { sill: 1.05, high: 0.8, wide: 0.62, gap: 0.14 }, eaves: 0.35, doors: [-1.9], rail: true });
    y.add('upper', lathe([[0, 1.15], [4.4, 1], [4.6, 1.75], [6.7, 1.75], [7, 1.4], [7.05, 0]], [28.4, 0, a + 10.1], 'z', y.fine ? 28 : 12)).add('upper', tube([[28.4, -2.9, a + 15.9], [28.4, 2.9, a + 15.9]], 0.26, y.fine ? 12 : 6)).add('iron', lathe([[4.5, 2.7], [4.62, 2.75], [4.62, 0]], [28.4, 0, a + 10.1], 'z', 24));
    // The funnels: tall, oval, dark on top.
    house(y, { x: 7.4, l: 25, w: 4, z: a - 0.1, h: 2.4, front: 0.4, ports: 2, doors: [-10, 0, 9], eaves: 0.4, rail: true });
    funnel(y, [15.6, 0, a + 2.4], { high: 13.6, l: 2.65, w: 2.05, rake: 0.09, stuff: 'upper', stays: 4 });
    funnel(y, [1.7, 0, a + 2.4], { high: 13.4, l: 2.65, w: 2.05, rake: 0.09, stuff: 'upper', stays: 4 });
    for (const s of [1, -1]) {
      for (const x of [22.4, 8.6, -8.8]) flak(y, [x, s * 5.4, a + (x < 0 ? 0 : 0)], (s * Math.PI) / 2, 1.7);
      lifeboat(y, [16.6, s * 6.3, a + 3.2], 9, s, { stuff: 'upper', cover: false }); lifeboat(y, [5.2, s * 6.35, a + 3], 8.4, s, { stuff: 'upper' }); lifeboat(y, [-26, s * 6.4, a + 2.8], 9.6, s, { stuff: 'upper', cover: false });
      for (const [x, t] of [[20.6, 0.3], [11, 0.3], [-3.4, 2.8], [-8, 2.8]]) cowl(y, [x, s * 2.9, a + 2.3], 2.3, 0.5, t * s, 'upper');
      searchlight(y, [24.4, s * 3.3, a + 7.8], 0.62, s * 0.7); y.add('iron', box([24.4, s * 3.2, a + 7.72], [2, 1.7, 0.1], 0)); y.add('upper', tube([[24.4, s * 3.2, a + 2.7], [24.4, s * 3.2, a + 7.7]], 0.13, 6));
      // Torpedo tubes in the side, below the upper deck.
      for (const k of [-0.5, 0, 0.5]) y.add('dark', tube([[-33.8 + k, s * 6.4, 5.7], [-32.2 + k, s * 8.35, 5.7]], 0.27, y.fine ? 12 : 6));
      raft(y, [-36, s * 5.2, a + 0.3], 1.5, 0.85); raft(y, [25, s * 5.3, a + 1.2], 1.5, 0.85, s * 1.5);
      ladder(y, [-47.4, s * 4.6, 4.7], [-46, s * 4.6, 7.3], 0.7);
      if (y.fine) { const x0 = -7, p = hull.on(x0, 7, 0.55, s), q = hull.on(x0 - 7, 1.1, 0.55, s); ladder(y, p, q, 0.75); }
    }
    // Aft: control position, the great tripod mast.
    house(y, { x: -28.6, l: 15, w: 4, z: a - 0.2, h: 2.4, front: 0.5, back: 0.5, ports: 1.9, doors: [-5, 4], eaves: 0.4, rail: true });
    house(y, { x: -25.6, l: 5.4, w: 2.7, z: a + 2.3, h: 2.5, front: 1, ports: 1.4, doors: [0], eaves: 0.4, rail: true });
    y.add('upper', lathe([[0, 1.3], [1.4, 1.3], [1.7, 1], [1.72, 0]], [-24.6, 0, a + 4.9], 'z', 20)).add('upper', tube([[-24.6, -2.3, a + 5.9], [-24.6, 2.3, a + 5.9]], 0.22, 10));
    const m: P3 = [-31.2, 0, a + 2.2], high = 34, top = mast(y, m, high, 0.5, { rake: 0.05, stuff: 'upper', yardArm: { up: 24, half: 4.6 } });
    for (const s of [1, -1]) y.add('upper', tube([[m[0] + 5.2, s * 3, a + 2.2], [m[0] - 0.55, s * 0.4, a + 15.6]], 0.27, y.fine ? 10 : 5));
    y.add('black', lathe([[-0.5, 0.5], [-0.1, 1.9], [0, 2], [0.02, 0]], [m[0] - 0.7, 0, a + 16.2], 'z', 20)); searchlight(y, [m[0] + 0.7, 0, a + 16.2], 0.6, 0);
    if (y.fine) { rail(y, Array.from({ length: 12 }, (_, i): P3 => { const t = (i / 12) * Math.PI * 2; return [m[0] - 0.7 + Math.cos(t) * 1.9, Math.sin(t) * 1.9, a + 16.2]; }), true); ladder(y, [m[0] - 0.55, 0, a + 2.4], [m[0] - 1.2, 0, a + 16], 0.45); }
    for (const s of [1, -1]) for (const dx of [-4, -6.5]) wire(y, [m[0] + dx, s * 5.6, a], [m[0] - 1, 0, a + 25], 0.026);
    for (const s of [1, 0, -1]) wire(y, [top[0], s * 0.2, top[2] - 1], [28.4, s * 1.8, a + 17], 0.02, 1.4);
    wire(y, top, [-86, 0, 6], 0.022, 1);
    mastPole(y, [-87.4, 0, 5.2], 5.4); mastPole(y, [86.6, 0, 9.8], 4.6);
    // Skylights and hatches on the long decks.
    for (const x of [-52.5, -70, -76, 61]) { y.add('upper', box([x, 0, z(x) + 0.35], [2.2, 1.5, 0.7], 0.05)); if (y.fine) for (const s of [1, -1]) y.add('glass', box([x, s * 0.35, z(x) + 0.71], [1.6, 0.4, 0.03], 0)); }
    screws(y, -72, [3.4, -3.4], -3.7, 1.75); screws(y, -62, [6.2, -6.2], -3.4, 1.75);
    rudder(y, -79, 5, -4.7, 0.2);
    hull.ports(y, -84, 78, 2.35, (x) => z(x < -46 ? -60 : x) - 1.5 + (x > 55 ? 0 : 0), 0.19, (i) => i % 7 === 6); hull.ports(y, -62, 60, 2.35, () => 3.1, 0.19, (i) => i % 5 === 4);
  },
};

// ---------- Landing barge ----------
const barge: ShipModel = {
  id: 'barge', name: 'Landing barge, type K', year: '1915', about: 'Built in Britain for Gallipoli and sold to Spain in the twenties. K-12 and K-26 put the Republic’s militia ashore at Punta de n’Amer on 16 August 1936. Flat-bottomed, with a ramp over the bow.',
  lines: {
    stern: -15.6, bow: 15.2, draught: 1, round: 2.4, full: 9, rake: [1.6, 0.4], under: [6.5, 3], flare: 1,
    water: [[-15.6, 2.6], [-11, 3.1], [9, 3.15], [13, 2.7], [15.2, 1.5]], top: [[-15.6, 2.8], [-11, 3.2], [9, 3.2], [13, 2.9], [15.2, 1.7]],
    deck: [[-15.6, 1.9], [-6, 1.75], [8, 1.8], [15.2, 2.3]], bulwark: [[-15.6, 0.5], [-7, 0.5], [-7, 0.9], [11, 0.9], [11, 0], [15.2, 0]],
  },
  paints: [{ name: 'Navy grey', hull: '#6e7579', upper: '#787f82', iron: '#55544e', buff: '#6b4c2b', boot: '#1c1d1e' }, { name: 'Black', hull: '#25282a', upper: '#5c5a50', iron: '#4e4a42', buff: '#7a5a35', boot: '#3a1512' }],
  smoke: [[-12.2, 1, 5.3]],
  mark: { x: 8.4, z: 1.55, high: 0.95, wide: 2.6, color: '#dcdfdc', text: 'K-12' },
  build(y, hull) {
    const z = hull.deck;
    hull.build(y);
    // The hold, open, with its boards; men stood in it.
    y.add('upper', box([1.4, 2.25, 2.1], [13, 0.12, 0.8], 0.02), true).add('upper', box([7.9, 0, 2.1], [0.12, 4.5, 0.8], 0.02)).add('upper', box([-5.1, 0, 2.1], [0.12, 4.5, 0.8], 0.02)).add('dark', box([1.4, 0, 1.86], [12.9, 4.4, 0.02], 0));
    if (y.fine) { for (let x = -4.4; x < 7.6; x += 0.62) if (x < -1.4 || x > 3.4) y.add('timber', box([x, 0, 2.5], [0.58, 4.7, 0.07], 0.01)); for (let x = -1; x < 3.4; x += 0.9) y.add('timber', box([x, 0, 2.02], [0.35, 3.8, 0.06], 0)); }
    // The ramp, hung from two spars over the bow.
    const foot: P3 = [12, 0, 2.3];
    y.add('timber', sheet([[-1.25, 0], [1.25, 0]].map(([s]): P3[] => [[12.2, s, 2.4], [21.4, s, 4.3]]), [15, 0, -9])).add('timber', sheet([[-1.25, 0], [1.25, 0]].map(([s]): P3[] => [[12.2, s, 2.3], [21.4, s, 4.2]]), [15, 0, 9]));
    for (const s of [1, -1]) {
      y.add('buff', tube([[12.2, s * 1.25, 2.35], [21.4, s * 1.25, 4.25]], 0.13, 6)).add('buff', tube([[foot[0] - 1.2, s * 2.2, 1.9], [foot[0] + 3.4, s * 0.9, 7.6]], 0.13, y.fine ? 8 : 5));
      wire(y, [foot[0] + 3.3, s * 0.9, 7.5], [20.6, s * 1.2, 4.2], 0.03); wire(y, [foot[0] + 3.3, s * 0.9, 7.5], [6.5, s * 2.6, 1.9], 0.03);
      if (y.fine) for (let k = 0.05; k < 1; k += 0.07) if (s > 0) y.add('timber', box([12.2 + 9.2 * k, 0, 2.44 + 1.9 * k], [0.06, 2.4, 0.06], 0));
    }
    y.add('buff', tube([[15.3, -0.9, 7.5], [15.3, 0.9, 7.5]], 0.1, 6));
    // Wheelhouse, engine casing, a short funnel and the mast.
    house(y, { x: -8.2, l: 2.2, w: 1.3, z: z(-8), h: 2.2, front: 0.4, panes: { sill: 1.15, high: 0.65, wide: 0.5, gap: 0.14, back: true }, eaves: 0.12 });
    house(y, { x: -11.8, l: 4, w: 1.8, z: z(-12), h: 0.95, front: 0.2, ports: 1.2 });
    y.add('black', tube([[-12.2, 1, 2.6], [-12.2, 1, 5.3]], 0.16, y.fine ? 10 : 5));
    mast(y, [-6.1, 0, z(-6)], 8.5, 0.14, { shrouds: { y: 2.8, dx: 0.9, up: 6.6 } });
    winch(y, 9.6, 0, z(9.6)); bollards(y, [[10.6, 2.4, z(10.6)], [-14, 1.9, z(-14)]]);
    cowl(y, [-10.4, 1.1, 2.7], 0.9, 0.17, 0); cowl(y, [-10.4, -1.1, 2.7], 0.9, 0.17, 0);
    lifeboat(y, [-13.2, -1.5, 3.3], 3.4, -1, { davits: false, cover: false });
    flak(y, [-14.6, 0.6, z(-14.6)], Math.PI, 0.75);
    if (y.fine) for (let x = -12; x < 12; x += 3) for (const s of [1, -1]) { const p = hull.on(x, 1.1, 0.14, s); y.add('rope', turned(tube(Array.from({ length: 10 }, (_, i): P3 => { const a = (i / 10) * Math.PI * 2; return [p[0] + Math.cos(a) * 0.3, p[1], p[2] + Math.sin(a) * 0.3]; }), 0.1, 6, true), 'z', 0, p)); }
    screws(y, -14.2, [0], -0.55, 0.42); rudder(y, -15, 0.9, -0.95, 0.5);
  },
};

// ---------- Patrol boat ----------
const launch: ShipModel = {
  id: 'launch', name: 'Patrol boat', year: '1930s', about: 'A fast wooden boat of 24 metres, with a gun ahead and another astern, two torpedoes and depth charges. Invented for the game, after the motor boats of several navies.',
  lines: {
    stern: -11.6, bow: 11.8, draught: 1.1, round: 0.9, full: 2, rake: [1.3, -0.3], under: [2.6, 0.6], flare: 0.9,
    water: [[-11.6, 2.1], [-6, 2.35], [2, 2.2], [7, 1.35], [11.8, 0.04]], top: [[-11.6, 2.35], [-6, 2.65], [2, 2.7], [7, 2.1], [11.8, 0.15]],
    deck: [[-11.6, 1.15], [-2, 1.3], [5, 1.7], [11.8, 2.4]],
  },
  paints: [{ name: 'Red stripe', hull: '#7a2620', upper: '#8b9296', planks: '#94764d', boot: '#17191a', white: '#c4c8c8' }, { name: 'Grey', hull: '#6b757a', upper: '#7a8388', planks: '#7d6b4e', boot: '#17191a' }],
  smoke: [],
  build(y, hull) {
    const z = hull.deck;
    hull.build(y, () => 'planks');
    railSides(y, hull, -11.2, 10.6, 0.1);
    house(y, { x: 0.6, l: 6.2, w: 1.55, z: z(0.6), h: 1.2, front: 0.9, ports: 1.1, eaves: 0.06 });
    house(y, { x: 0.8, l: 2.6, w: 1.3, z: z(0.8) + 1.25, h: 1.7, front: 0.7, panes: { sill: 0.75, high: 0.6, wide: 0.5, gap: 0.1 }, eaves: 0.12, doors: [-0.7] });
    y.add('upper', sheet(Array.from({ length: 9 }, (_, i): P3[] => { const a = -Math.PI / 2 + (i / 8) * Math.PI, p: P3 = [0.7 + Math.cos(a) * 1.2, Math.sin(a) * 1.3, z(0.8) + 3.05]; return [p, [p[0], p[1], p[2] + 0.6]]; }), [0, 0, 4]));
    mast(y, [-1.2, 0, z(-1.2) + 1.2], 5.6, 0.09, { stuff: 'upper', shrouds: { y: 1.4, dx: 0.8, up: 4.6 }, yardArm: { up: 4.2, half: 0.9 } });
    flak(y, [6.4, 0, z(6.4)], 0, 1.05); flak(y, [-8.3, 0, z(-8.3)], Math.PI, 1, 2);
    searchlight(y, [2.4, 0, z(1.6) + 1.25], 0.22, 0);
    house(y, { x: -4.6, l: 3, w: 1, z: z(-4.6), h: 0.55, front: 0.15 });
    for (const s of [1, -1]) {
      // Torpedoes in their cradles.
      y.add('gun', lathe([[-3.4, 0.03], [-3.1, 0.13], [-2.5, 0.23], [2.3, 0.23], [2.7, 0.19], [2.9, 0.02]], [-3.4, s * 2.02, z(-3) + 0.42], 'x', y.fine ? 18 : 8)).add('brass', turned(box([-6.75, s * 2.02, z(-3) + 0.42], [0.1, 0.55, 0.03], 0), 'x', 0.6, [-6.75, s * 2.02, z(-3) + 0.42])).add('brass', turned(box([-6.75, s * 2.02, z(-3) + 0.42], [0.1, 0.55, 0.03], 0), 'x', -0.98, [-6.75, s * 2.02, z(-3) + 0.42]));
      for (const x of [-5, -1.8]) y.add('dark', box([x, s * 2.02, z(x) + 0.13], [0.16, 0.6, 0.26], 0.02));
      for (let i = 0; i < 3; i++) y.add('dark', lathe([[-0.3, 0.001], [-0.3, 0.2], [0.3, 0.2], [0.3, 0.001]], [-10.9 + i * 0.5, s * 1.3, z(-11) + 0.24], 'y', y.fine ? 12 : 6));
      cowl(y, [-3, s * 0.6, z(-3)], 0.9, 0.13, 0, 'upper'); cowl(y, [3.4, s * 0.9, z(3.4)], 0.7, 0.12, 0, 'upper');
      raft(y, [-6.4, s * 1.1, z(-6.4) + 0.25], 0.75, 0.42);
    }
    if (y.fine) for (const p of [bent([[10.6, 0, z(10.6) + 0.1], [9.4, 0.25, z(9.4) + 0.06], [8.4, 0, z(8.4) + 0.06]], 8)]) y.add('rope', tube(p, 0.03, 4));
    y.add('dark', box([8.4, 0, z(8.4) + 0.2], [0.35, 0.35, 0.4], 0.04));
    mastPole(y, [-11.4, 0, z(-11.4)], 1.8);
    screws(y, -10.4, [0.8, -0.8], -0.95, 0.4); rudder(y, -11, 0.7, -1.3, 0);
    hull.ports(y, 4, 8, 1.3, (x) => z(x) - 0.55, 0.11);
  },
};

export const SHIPS: ShipModel[] = [freighter, liner, destroyer, cruiser, barge, launch];
