// Trains of the thirties in Catalonia. The engine is MZA's 4-8-0 of the 1300 class (Hanomag and ALCO, 1913-14; driving wheels of
// 1.60 m, wheelbase 9.70 m, 12.90 m long, some put together at Barcelona-Morrot), shaped after its maker's photograph; the coach is the
// "Costa" built for MZA's trains along the Catalan coast, after the 1:50 drawing kept by the railway museum in Madrid.
// Tender and goods wagons: usual sizes, not those of one real vehicle. No source found for the colours.
// Frame of each: metres, +X forward, +Y left, +Z up from the top of the rail, halfway between the buffers.
import { ball, bent, box, lathe, picture, plate, tube, turned } from '../cars/body';
import { Parts, sheet, type P2, type P3, type Stuff } from '../cars/kit';
import { write, type Colours, type Sign } from '../cars/stuffs';

/** Half the distance between the middles of the wheels: Iberian gauge, 1.668 m. */
export const GAUGE = 0.87;
/** m, of the crank pins of the engine. */
export const CRANK = 0.325;
export interface Axle { x: number; r: number; spokes: number; /** Half the gauge, if it isn't the wide one. */ gauge?: number; /** Driving wheel: has a crank pin and a counterweight. */ driven?: boolean }
export interface Vehicle {
  id: string;
  name: string;
  year: string;
  /** Between the buffers, m. */
  long: number;
  about: string;
  paints: (Colours & { name: string })[];
  signs: Record<string, Sign>;
  axles: Axle[];
  /** Its body is of painted boards. */
  wood?: boolean;
  /** Top of the chimney. */
  smoke?: P3;
  build(p: Parts): void;
  /** As it is seen from afar: a hundred triangles or so. */
  plain(p: Parts): void;
  /** What only the last one of a train carries. */
  last?(p: Parts): void;
}

// ---------- Tools ----------
/** A flat plate along the train: outline in x, z with openings, its outer face at y. Once more on the other side. */
const side = (p: Parts, stuff: Stuff, outline: P2[], holes: P2[][], y: number, thick = 0.03) => p.add(stuff, turned(plate(outline, holes, thick, 0.003), 'z', -Math.PI / 2).translate(0, y, 0), true);
const rect = (a0: number, a1: number, z0: number, z1: number): P2[] => [[a0, z0], [a1, z0], [a1, z1], [a0, z1]];
/** An opening with round corners. */
const soft = (a0: number, a1: number, z0: number, z1: number, r = 0.05): P2[] => {
  const out: P2[] = [];
  for (const [a, z, from] of [[a1 - r, z0 + r, -90], [a1 - r, z1 - r, 0], [a0 + r, z1 - r, 90], [a0 + r, z0 + r, 180]]) for (let i = 0; i <= 5; i++) { const t = ((from + i * 18) * Math.PI) / 180; out.push([a + r * Math.cos(t), z + r * Math.sin(t)]); }
  return out;
};
/** A curved roof from x0 to x1: half its width, where its edge is and how much it rises. */
const roof = (p: Parts, stuff: Stuff, x0: number, x1: number, half: number, z: number, rise: number, thick = 0.05) => {
  const arc = (h: number, lift: number): P2[] => Array.from({ length: 25 }, (_, i) => { const a = (i / 24) * Math.PI; return [h * Math.cos(a), z + lift + rise * Math.sin(a) ** 0.8]; });
  p.add(stuff, plate([...arc(half, 0), ...arc(half - 0.03, -thick).reverse()], [], x1 - x0, 0.004).translate(x0, 0, 0));
};
/** Beam with buffers and a coupling at an end. */
const ends = (p: Parts, x: number, dir: number, stuff: Stuff, high = 0.3) => {
  const back = x - dir * 0.62;
  p.add(stuff, box([back, 0, 1.05], [0.06, 2.75, high], 0.006));
  for (const y of [0.97, -0.97]) {
    const l = (list: P2[]): P2[] => list.map(([a, r]): P2 => [dir * a, r]);
    p.add('black', lathe(l([[0, 0.15], [0.05, 0.14], [0.08, 0.105], [0.36, 0.095], [0.37, 0.06]]), [back, y, 1.05], 'x', 20));
    p.add('steel', lathe(l([[0.3, 0.05], [0.56, 0.05], [0.575, 0.2], [0.6, 0.2], [0.62, 0.12], [0.622, 0.001]]), [back, y, 1.05], 'x', 24));
  }
  p.add('dark', tube([[back, 0, 1.02], [x - dir * 0.3, 0, 1.0], [x - dir * 0.22, 0, 0.72]], 0.032, 8)).add('rubber', tube(bent([[back, 0.3, 0.95], [x - dir * 0.36, 0.3, 0.92], [x - dir * 0.32, 0.27, 0.62], [x - dir * 0.42, 0.2, 0.5]], 14), 0.028, 8));
};
/** Frame of a bogie with its springs and axle boxes. */
const bogie = (p: Parts, x: number, axles: number[], r: number) => {
  const a = Math.min(...axles) - 0.42, b = Math.max(...axles) + 0.42, m = (a + b) / 2;
  side(p, 'dark', [[a, r + 0.02], [a + 0.12, r + 0.2], [b - 0.12, r + 0.2], [b, r + 0.02], [b - 0.2, r - 0.1], [m + 0.45, r + 0.02], [m - 0.45, r + 0.02], [a + 0.2, r - 0.1]], [], GAUGE + 0.24, 0.04);
  for (const at of axles) {
    p.add('black', box([at, GAUGE + 0.25, r], [0.24, 0.16, 0.26], 0.03), true).add('dark', box([at, GAUGE + 0.335, r], [0.15, 0.02, 0.15], 0.008), true);
    for (let i = 0; i < 4; i++) p.add('dark', box([at, GAUGE + 0.27, r + 0.24 + i * 0.022], [0.84 - i * 0.17, 0.09, 0.017], 0), true);
  }
  p.add('dark', box([x, 0, r + 0.12], [0.4, 2 * GAUGE + 0.3, 0.2], 0.02));
};
/** For the plain versions: a block, and a roof of a few faces. */
const block = (p: Parts, stuff: Stuff, x0: number, x1: number, half: number, z0: number, z1: number) => p.add(stuff, box([(x0 + x1) / 2, 0, (z0 + z1) / 2], [x1 - x0, 2 * half, z1 - z0], 0));
const cover = (p: Parts, x0: number, x1: number, half: number, z: number, rise: number) => p.add('guard', plate([[half, z], [half * 0.7, z + rise * 0.72], [0, z + rise], [-half * 0.7, z + rise * 0.72], [-half, z]], [], x1 - x0, 0).translate(x0, 0, 0));
const steps = (p: Parts, x: number, y: number, z: number[], wide = 0.5) => { for (const h of z) p.add('dark', box([x, y, h], [wide, 0.24, 0.03], 0.004), true); for (const s of [1, -1]) p.add('dark', tube([[x + (s * wide) / 2, y - 0.05, Math.min(...z)], [x + (s * wide) / 2, y - 0.1, Math.max(...z) + 0.35]], 0.014, 5), true); };
const letters = (text: string, color: string, size: [number, number], back = ''): Sign => ({ size, draw(g, w, h) { if (back) (g.fillStyle = back), g.fillRect(0, 0, w, h); write(g, text, w / 2, h / 2 + h * 0.03, w * 0.92, h * 0.8, color); } });
/** An oil lamp with a chimney of its own, looking along dir. */
const lantern = (p: Parts, at: P3, dir: number, r: number, red = false) => {
  const l = (list: P2[]): P2[] => list.map(([a, q]): P2 => [a * dir, q]);
  p.add('black', lathe(l([[-0.2, 0.001], [-0.2, r * 0.85], [-0.02, r], [0.02, r * 1.08], [0.03, r]]), at, 'x', 24)).add('black', lathe([[r * 0.8, 0.05], [r * 1.5, 0.045], [r * 1.55, 0.07], [r * 1.8, 0.03], [r * 1.82, 0.001]], [at[0] - dir * 0.09, at[1], at[2]], 'z', 14)).add('dark', tube([[at[0] - dir * 0.09, at[1], at[2] - r], [at[0] - dir * 0.09, at[1], at[2] - r - 0.13]], 0.02, 6));
  if (red) p.add('red', lathe(l([[0.02, r * 0.95], [0.05, r * 0.5], [0.055, 0.001]]), at, 'x', 20)).behind.push(at);
  else p.add('reflector', lathe(l([[-0.1, 0.001], [-0.07, r * 0.6], [0.0, r * 0.93]]), at, 'x', 20)).add('lens', lathe(l([[0.015, r * 0.95], [0.04, r * 0.5], [0.05, 0.001]]), at, 'x', 20)).ahead.push(at);
};
/** A piece of coal. */
const lump = (at: P3, r: number, rnd: () => number) => turned(turned(turned(box(at, [r * 1.7, r * (1 + rnd() * 0.6), r * (0.8 + rnd() * 0.6)], 0), 'x', rnd() * 3, at), 'y', rnd() * 3, at), 'z', rnd() * 3, at);
/** Heads of rivets in a row. */
const rivets = (p: Parts, from: P3, to: P3, n: number, stuff: Stuff = 'paint') => { for (let i = 0; i < n; i++) { const k = i / (n - 1); p.add(stuff, ball([0, 1, 2].map((c) => from[c] + (to[c] - from[c]) * k) as P3, [0.013, 0.013, 0.013], 6)); } };

// ---------- Engine ----------
const DRIVERS = [0.55, -1.15, -2.85, -5.15], AXIS = 2.84;
export const ENGINE = { /** Axle that the pistons drive. */ driven: DRIVERS[1], drivers: DRIVERS, /** Length of the connecting rod, and how high the cylinders are. */ rod: 2.75, y: 1.19, z: 0.8, link: 0.75 };
const engine: Vehicle = {
  id: 'engine', name: 'MZA 4-8-0, 1300 class', year: '1914', long: 12.9,
  about: 'Eight coupled wheels of 1.60 m and 2,050 horsepower. Built by Hanomag and ALCO; some were put together at Barcelona-Morrot.',
  paints: [{ name: 'Black', paint: '#17191a', second: '#7d1510', guard: '#0d0e0e' }, { name: 'Dark green', paint: '#1f3327', second: '#7d1510', guard: '#0d0e0e' }],
  signs: { number: letters('1304', '#e9e2cc', [256, 96], '#111'), front: letters('MZA   1304', '#efe9d8', [1024, 128]), plate: letters('MZA', '#d9b45a', [128, 96], '#3a1210') },
  axles: [{ x: 4.55, r: 0.45, spokes: 10 }, { x: 2.35, r: 0.45, spokes: 10 }, ...DRIVERS.map((x) => ({ x, r: 0.8, spokes: 15, driven: true }))],
  smoke: [3.6, 0, 4.28],
  build(p) {
    // Boiler: smokebox, barrel with its bands, and the firebox.
    p.add('guard', lathe([[2.72, 0.9], [4.42, 0.9], [4.46, 0.88], [4.46, 0.74]], [0, 0, AXIS], 'x', 56));
    p.add('guard', lathe([[4.45, 0.79], [4.5, 0.77], [4.56, 0.6], [4.63, 0.3], [4.65, 0.001]], [0, 0, AXIS], 'x', 48));
    p.add('steel', lathe([[4.63, 0.07], [4.7, 0.06], [4.72, 0.001]], [0, 0, AXIS], 'x', 16)).add('steel', tube([[4.71, -0.17, AXIS - 0.1], [4.71, 0.17, AXIS + 0.1]], 0.014, 6));
    for (const z of [0.3, -0.3]) p.add('dark', box([4.58, -0.42, AXIS + z], [0.03, 0.75, 0.07], 0.006));
    p.add('dark', tube([[4.52, -0.78, AXIS - 0.4], [4.52, -0.78, AXIS + 0.4]], 0.026, 8));
    for (let i = 0; i < 48; i++) { const a = (i / 48) * Math.PI * 2; for (const [x, r] of [[4.46, 0.84], [2.8, 0.905], [4.34, 0.905]]) p.add('guard', ball([x, Math.cos(a) * r, AXIS + Math.sin(a) * r], [0.013, 0.013, 0.013], 6)); }
    p.add('paint', lathe([[-3.3, 0.86], [2.72, 0.86]], [0, 0, AXIS], 'x', 56));
    for (const x of [2.5, 1.0, -0.4, -1.9, -3.2]) p.add('paint', lathe([[x - 0.03, 0.86], [x - 0.025, 0.87], [x + 0.025, 0.87], [x + 0.03, 0.86]], [0, 0, AXIS], 'x', 56));
    const hips: P2[] = [...Array.from({ length: 29 }, (_, i): P2 => { const a = (i / 28) * Math.PI; return [0.9 * Math.cos(a), AXIS + 0.88 * Math.sin(a)]; }), [-0.86, 2.1], [-0.66, 1.3], [0.66, 1.3], [0.86, 2.1]];
    p.add('paint', plate(hips, [], 1.3, 0.02).translate(-4.55, 0, 0));
    p.add('dark', box([-3.95, 0, 1.05], [1.9, 1.3, 0.55], 0.05));
    // Chimney with its rim and the number on its sides, sand and steam domes, safety valves, whistle.
    p.add('guard', lathe([[AXIS + 0.8, 0.44], [AXIS + 0.92, 0.36], [AXIS + 1.0, 0.33], [4.1, 0.33], [4.12, 0.39], [4.17, 0.39], [4.2, 0.34], [4.3, 0.33], [4.3, 0.27], [3.9, 0.25]], [3.6, 0, 0], 'z', 40));
    for (const s of [1, -1]) p.add('sign:number', picture([3.6, s * 0.4, 3.92], 0.56, 0.21, [0, s, 0])).add('brass', box([3.6, s * 0.385, 3.92], [0.6, 0.02, 0.25], 0.008));
    const dome = (x: number, r: number, top: number, long: number) => { const g = lathe([[AXIS + 0.72, r * 1.12], [AXIS + 0.88, r], [top - 0.16, r * 0.98], [top - 0.05, r * 0.84], [top, r * 0.5], [top + 0.012, 0.001]], [0, 0, 0], 'z', 40, false); p.add('paint', g.scale(long, 1, 1).translate(x, 0, 0)); };
    dome(1.75, 0.4, 4.08, 1.25); dome(-0.75, 0.42, 4.02, 1.4);
    p.add('paint', lathe([[AXIS + 0.85, 0.15], [3.88, 0.15], [3.92, 0.17], [3.96, 0.1], [3.97, 0.001]], [2.62, 0, 0], 'z', 24));
    for (const y of [0.13, -0.13]) p.add('brass', lathe([[AXIS + 0.84, 0.09], [3.85, 0.085], [3.88, 0.06], [4.0, 0.055], [4.03, 0.03], [4.08, 0.001]], [-2.75, y, 0], 'z', 18));
    p.add('brass', lathe([[AXIS + 0.84, 0.03], [3.86, 0.03], [3.87, 0.055], [4.0, 0.055], [4.03, 0.001]], [-3.2, 0.2, 0], 'z', 14));
    // Pipes and rails along the boiler.
    const round = (x: number, a: number, r = 0.92): P3 => [x, Math.cos(a) * r, AXIS + Math.sin(a) * r];
    for (const s of [1, -1]) {
      const at = (x: number, a: number, r?: number): P3 => { const [q, y, z] = round(x, a, r); return [q, s * y, z]; };
      p.add('steel', tube([at(4.2, 0.55, 0.97), at(-4.4, 0.55, 0.97)], 0.018, 8));
      for (const x of [4.1, 2.4, 0.9, -0.6, -2.1, -3.6]) p.add('brass', tube([at(x, 0.55, 0.86), at(x, 0.55, 0.99)], 0.022, 7));
      p.add('paint', tube([at(2.9, 0.36), at(-4.4, 0.36)], 0.035, 9));
      for (const x of [1.45, 1.95]) p.add('paint', tube([at(x, 1.15, 0.9), at(x + 0.02, 0.6, 0.905), at(x + 0.05, 0, 0.905), at(x + 0.1, -0.55, 0.905), [x + 0.1, s * 0.85, 1.9]], 0.022, 7));
      // Pump, by the smokebox, and the steam pipe to the cylinders.
      p.add('guard', tube(bent([at(3.5, -0.2, 0.6), [3.48, s * 1.02, 2.25], [3.45, s * 1.12, 1.85]], 12), 0.13, 14));
      p.add('paint', tube([[4.35, s * 0.62, 2.1], [5.75, s * 0.8, 1.38]], 0.04, 8));
      // Ladder up to the smokebox.
      for (const x of [4.75, 5.1]) p.add('steel', tube(bent([[x, s * 0.95, 1.36], [x, s * 0.95, 2.1], [x - 0.12, s * 0.93, 2.32], [x - 0.34, s * 0.88, 2.34]], 14), 0.015, 6));
    }
    p.add('guard', lathe([[2.0, 0.14], [2.1, 0.17], [2.45, 0.17], [2.5, 0.1], [2.6, 0.1], [2.65, 0.17], [2.95, 0.17], [3.05, 0.12], [3.06, 0.001]], [0.6, 1.15, 0], 'z', 24));
    // Running boards, frames, front deck and beam.
    p.add('guard', box([-0.85, 1.15, 2.03], [7.4, 0.66, 0.035], 0.006), true).add('steel', box([-0.85, 1.475, 2.0], [7.4, 0.02, 0.09], 0.004), true);
    for (const x of [2.4, 0.9, -0.3, -2.0, -3.7]) p.add('guard', box([x, 1.0, 1.88], [0.03, 0.4, 0.26], 0.004), true);
    side(p, 'guard', [[5.8, 0.88], [5.8, 1.36], [2.6, 1.5], [-5.0, 1.36], [-6.3, 1.36], [-6.3, 0.9], [-4.3, 0.78], [1.3, 0.78], [1.7, 1.02], [5.2, 1.02]], [soft(-0.55, 0.1, 1.0, 1.24, 0.1), soft(-2.3, -1.6, 1.0, 1.24, 0.1), soft(-4.3, -3.6, 1.0, 1.24, 0.1)], 0.72, 0.04);
    p.add('guard', box([5.1, 0, 1.37], [1.5, 2.6, 0.03], 0.004)).add('guard', box([3.6, 0, 1.68], [1.9, 1.35, 0.75], 0.06));
    for (const x of [3.4, 0.0, -1.9, -3.6]) p.add('dark', box([x, 0, 1.05], [0.12, 1.36, 0.4], 0.01));
    ends(p, 6.45, 1, 'second', 0.42); ends(p, -6.45, -1, 'guard');
    p.add('sign:front', picture([5.865, 0, 1.06], 1.5, 0.19, [1, 0, 0]));
    for (const s of [1, -1]) lantern(p, [5.72, s * 0.8, 1.72], 1, 0.15);
    lantern(p, [4.5, 0, 3.95], 1, 0.13);
    bogie(p, 3.45, [2.35, 4.55], 0.45);
    // Cylinders: the valve chest above and the high-pressure cylinder below, in one casing.
    for (const s of [1, -1]) {
      p.add('guard', lathe([[2.72, 0.001], [2.73, 0.14], [2.78, 0.3], [2.8, 0.345], [4.12, 0.345], [4.14, 0.3], [4.2, 0.14], [4.21, 0.001]], [0, s * 1.19, 0.8], 'x', 36)).add('guard', lathe([[2.55, 0.001], [2.56, 0.2], [2.62, 0.3], [4.24, 0.3], [4.32, 0.24], [4.36, 0.1], [4.37, 0.001]], [0, s * 1.12, 1.66], 'x', 36));
      p.add('steel', tube([[4.2, s * 1.19, 0.8], [4.75, s * 1.19, 0.8]], 0.045, 10)).add('steel', tube([[4.3, s * 1.12, 1.66], [4.55, s * 1.12, 1.66]], 0.03, 8));
      for (const x of [2.95, 3.95]) p.add('brass', tube([[x, s * 1.19, 0.47], [x, s * 1.19, 0.36]], 0.018, 6));
      for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; p.add('steel', ball([4.145, s * 1.19 + Math.cos(a) * 0.29, 0.8 + Math.sin(a) * 0.29], [0.014, 0.014, 0.014], 6)).add('steel', ball([4.3, s * 1.12 + Math.cos(a) * 0.25, 1.66 + Math.sin(a) * 0.25], [0.014, 0.014, 0.014], 6)); }
      // Guides of the crosshead, and what carries the valve gear.
      for (const z of [0.99, 0.61]) p.add('steel', box([1.95, s * 1.19, z], [1.65, 0.08, 0.05], 0.006));
      p.add('dark', box([1.12, s * 1.12, 1.2], [0.06, 0.3, 1.35], 0.01)).add('steel', box([1.3, s * 1.28, 1.73], [2.7, 0.07, 0.13], 0.02)).add('steel', tube([[2.6, s * 1.28, 1.5], [0.35, s * 1.28, 1.5]], 0.028, 8));
    }
    side(p, 'guard', [[2.85, 0.72], [4.08, 0.72], [4.08, 1.95], [2.85, 1.95]], [], 1.5, 0.035);
    for (const x of [2.93, 4.0]) for (const y of [1.505, -1.505]) rivets(p, [x, y, 0.8], [x, y, 1.9], 12, 'guard');
    // Splashers, sand pipes and brakes.
    for (const x of DRIVERS) {
      p.add('guard', turned(plate(Array.from({ length: 33 }, (_, i): P2 => { const a = 0.35 + ((i % 17) / 16) * (Math.PI - 0.7), r = i < 17 ? 0.9 : 0.87; const b = i < 17 ? a : Math.PI - a; return [Math.cos(b) * r, 0.8 + Math.sin(b) * r]; }), [], 0.24, 0), 'z', -Math.PI / 2).translate(x, GAUGE + 0.1, 0), true);
      p.add('dark', box([x + 0.86, GAUGE, 0.72], [0.09, 0.12, 0.42], 0.02), true);
    }
    for (const x of [1.45, -0.25]) p.add('steel', tube([[x, 0.86, 1.98], [x, GAUGE, 1.2], [x + 0.1, GAUGE, 0.12]], 0.02, 6), true);
    // Cab.
    side(p, 'paint', [[-4.5, 1.4], [-6.35, 1.4], [-6.35, 2.55], [-5.98, 2.7], [-5.98, 3.62], [-4.5, 3.62]], [soft(-5.2, -4.72, 2.72, 3.42, 0.08), soft(-5.86, -5.34, 2.72, 3.42, 0.08)], 1.45, 0.02);
    p.add('sign:plate', picture([-5.1, 1.456, 2.12], 0.3, 0.22, [0, 1, 0])).add('sign:plate', picture([-5.1, -1.456, 2.12], 0.3, 0.22, [0, -1, 0]));
    p.add('paint', plate([[1.45, 1.4], ...Array.from({ length: 21 }, (_, i): P2 => { const a = (i / 20) * Math.PI; return [1.45 * Math.cos(a), 3.6 + 0.4 * Math.sin(a) ** 0.8]; }), [-1.45, 1.4]], [soft(0.98, 1.36, 2.75, 3.4, 0.17), soft(-1.36, -0.98, 2.75, 3.4, 0.17)], 0.02, 0.002).translate(-4.53, 0, 0));
    for (const y of [1.17, -1.17]) p.add('brass', turned(tube(bent([[-0.33, 0, 0], [-0.2, 0.19, 0], [0.2, 0.19, 0], [0.33, 0, 0], [0.2, -0.19, 0], [-0.2, -0.19, 0]], 30, true), 0.012, 6, true), 'y', Math.PI / 2).translate(-4.5, y, 3.07));
    roof(p, 'guard', -6.65, -4.4, 1.55, 3.6, 0.42);
    p.add('dark', box([-5.5, 0, 1.42], [1.95, 2.8, 0.05], 0.005)).add('dark', lathe([[0, 0.001], [0.01, 0.8], [0.03, 0.8], [0.05, 0.001]], [-4.6, 0, AXIS], 'x', 30)).add('steel', tube([[-4.72, 0.3, 3.15], [-4.72, -0.3, 3.0]], 0.02, 6));
    for (const [y, z] of [[0.3, 2.95], [-0.25, 3.3], [0.05, 3.42], [-0.45, 2.9]]) p.add('brass', lathe([[0, 0.09], [-0.04, 0.09], [-0.045, 0.001]], [-4.62, y, z], 'x', 18));
    p.add('leather', box([-5.6, 1.1, 2.1], [0.4, 0.4, 0.06], 0.02), true);
    steps(p, -5.95, 1.36, [0.45, 0.8, 1.12]); for (const x of [-6.38, -5.98]) p.add('steel', tube([[x, 1.48, 1.5], [x, 1.48, 2.5]], 0.014, 6), true);
  },
  plain(p) {
    const tube8 = (x0: number, x1: number, r: number, y: number, z: number, n = 10) => p.add('paint', lathe([[x0, 0.001], [x0, r], [x1, r], [x1, 0.001]], [0, y, z], 'x', n));
    tube8(-4.5, 4.5, 0.88, 0, AXIS, 12);
    for (const [x, r, top] of [[3.6, 0.34, 4.3], [1.75, 0.42, 4.06], [-0.75, 0.46, 4.0]]) p.add('guard', lathe([[3.5, r], [top, r * 0.9], [top, 0.001]], [x, 0, 0], 'z', 7));
    block(p, 'paint', -6.3, -4.5, 1.45, 1.4, 3.6); cover(p, -6.6, -4.4, 1.55, 3.6, 0.4);
    block(p, 'guard', -4.5, 2.9, 1.47, 1.98, 2.05); block(p, 'guard', 2.8, 4.2, 1.5, 0.5, 1.95); block(p, 'guard', -6.2, 5.8, 0.75, 0.85, 1.9); block(p, 'second', 5.75, 5.85, 1.37, 0.85, 1.27);
    for (const x of DRIVERS) block(p, 'dark', x - 0.7, x + 0.7, 0.95, 0.12, 1.45);
    for (const x of [4.55, 2.35]) block(p, 'dark', x - 0.38, x + 0.38, 0.95, 0.05, 0.85);
    block(p, 'steel', -5.3, 0.7, 1.16, 0.74, 0.86);
  },
};

// ---------- Tender ----------
const tender: Vehicle = {
  id: 'tender', name: 'Tender', year: '1914', long: 8.1, about: 'Twenty-five thousand litres of water and six tonnes of coal, on two bogies.',
  paints: engine.paints, signs: { mza: letters('MZA', '#d9c48a', [256, 96]), rear: letters('1304', '#efe9d8', [256, 96]) },
  axles: [2.75, 1.05, -1.05, -2.75].map((x) => ({ x, r: 0.48, spokes: 10 })),
  build(p) {
    side(p, 'paint', [[-3.4, 1.32], [3.3, 1.32], [3.3, 2.95], [2.9, 3.12], [-3.4, 3.12]], [], 1.46, 0.03);
    for (const x of [3.28, -3.4]) p.add('paint', plate([[1.45, 1.32], [1.45, x > 0 ? 2.5 : 3.12], [-1.45, x > 0 ? 2.5 : 3.12], [-1.45, 1.32]], [], 0.03, 0.002).translate(x, 0, 0));
    for (const x of [-3.3, -1.1, 1.1, 3.2]) for (const y of [1.465, -1.465]) rivets(p, [x, y, 1.4], [x, y, 3.0], 20);
    for (const y of [1.465, -1.465]) { rivets(p, [-3.3, y, 1.4], [3.2, y, 1.4], 60); p.add('paint', tube([[-3.4, y, 3.12], [2.9, y, 3.12]], 0.025, 7)); p.add('sign:mza', picture([0, Math.sign(y) * 1.475, 2.25], 0.95, 0.36, [0, Math.sign(y), 0])); }
    p.add('sign:rear', picture([-3.415, 0, 2.3], 0.9, 0.34, [-1, 0, 0]));
    p.add('paint', box([-2.35, 0, 2.95], [2.05, 2.86, 0.06], 0.01)).add('black', lathe([[2.97, 0.3], [3.1, 0.3], [3.12, 0.33], [3.16, 0.33], [3.18, 0.001]], [-2.6, 0, 0], 'z', 28));
    // Coal, heaped.
    p.add('dark', box([0.9, 0, 2.6], [4.4, 2.8, 0.6], 0.02));
    let n = 5; const rnd = () => ((n = (n * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 620; i++) { const x = -1.2 + rnd() * 4.2, y = (rnd() - 0.5) * 2.7, h = 2.85 + 0.55 * Math.max(0, 1 - ((x - 0.4) / 2.4) ** 2) * (1 - (y / 1.6) ** 2), r = 0.06 + rnd() * 0.11; p.add('rubber', lump([x, y, h], r, rnd)); }
    p.add('guard', box([0, 0, 1.22], [7.0, 2.7, 0.18], 0.01));
    ends(p, 4.05, 1, 'guard'); ends(p, -4.05, -1, 'second');
    for (const s of [1, -1]) bogie(p, s * 1.9, [s * 1.05, s * 2.75], 0.48);
    for (const s of [1, -1]) lantern(p, [-3.52, s * 0.95, 1.55], -1, 0.11, true);
    steps(p, 3.2, 1.36, [0.45, 0.85]); for (const y of [0.55, 0.95]) p.add('steel', tube([[-3.46, y, 1.4], [-3.46, y, 3.1]], 0.014, 6));
    for (let i = 0; i < 5; i++) p.add('steel', tube([[-3.46, 0.55, 1.6 + i * 0.32], [-3.46, 0.95, 1.6 + i * 0.32]], 0.012, 6));
  },
  plain(p) {
    block(p, 'paint', -3.4, 3.3, 1.46, 1.32, 3.05); block(p, 'rubber', -1.3, 3.1, 1.25, 3.0, 3.3); block(p, 'guard', -3.9, 3.9, 1.3, 1.0, 1.32);
    for (const x of [1.9, -1.9]) block(p, 'dark', x - 1.25, x + 1.25, 1.05, 0.05, 1.0);
  },
};

// ---------- "Costa" coach ----------
const coach: Vehicle = {
  id: 'coach', wood: true, name: '“Costa” coach, third class', year: '1923', long: 18.7,
  about: 'Built in Barcelona for the trains along the Catalan coast: 92 seats of wooden slats, and an open platform at each end.',
  paints: [{ name: 'Dark green', paint: '#26402f', second: '#c9b98c', guard: '#4a4a46' }, { name: 'Varnished wood', paint: '#5e3418', second: '#c9a45c', guard: '#4a4a46' }, { name: 'Brown', paint: '#3d2a20', second: '#c2b288', guard: '#4a4a46' }],
  signs: { third: letters('3ª', '#d8c48c', [128, 96]), name: letters('M.Z.A.', '#d8c48c', [384, 96]), number: letters('CWffv 245', '#d8c48c', [512, 80]) },
  axles: [7.2, 4.7, -4.7, -7.2].map((x) => ({ x, r: 0.48, spokes: 10 })),
  build(p) {
    const Y = 1.53, BAY = 1.5, holes: P2[][] = [];
    for (let i = 0; i < 10; i++) for (const s of [-1, 1]) { const m = (i - 4.5) * BAY + s * 0.33; holes.push(soft(m - 0.28, m + 0.28, 2.0, 2.98, 0.03)); p.add('glass', box([m, Y - 0.035, 2.49], [0.6, 0.006, 1.0], 0), true).add('second', box([m, Y - 0.025, 2.52], [0.57, 0.014, 0.03], 0), true); }
    side(p, 'paint', rect(-7.7, 7.7, 1.16, 3.24), holes, Y, 0.05);
    // Upright boards under the windows, and the mouldings.
    for (let i = 0; i < 118; i++) p.add('paint', box([-7.64 + i * 0.1306, Y + 0.006, 1.55], [0.122, 0.014, 0.72], 0.004), true);
    for (const z of [1.19, 1.94, 3.06]) p.add('paint', box([0, Y + 0.012, z], [15.4, 0.03, 0.05], 0.008), true);
    for (let i = 0; i <= 10; i++) p.add('paint', box([(i - 5) * BAY, Y + 0.008, 2.5], [0.07, 0.02, 1.1], 0.005), true);
    for (const s of [1, -1]) {
      p.add('paint', plate([[Y, 1.16], ...Array.from({ length: 17 }, (_, i): P2 => { const a = (i / 16) * Math.PI; return [Y * Math.cos(a), 3.24 + 0.6 * Math.sin(a) ** 0.8]; }), [-Y, 1.16]], [soft(-0.38, 0.38, 1.24, 3.05, 0.03), soft(0.72, 1.3, 2.05, 2.95, 0.03), soft(-1.3, -0.72, 2.05, 2.95, 0.03)], 0.05, 0.003).translate(s > 0 ? 7.65 : -7.7, 0, 0));
      p.add('wood', box([s * 7.67, 0, 1.64], [0.03, 0.76, 0.8], 0.004)).add('glass', box([s * 7.67, 0, 2.55], [0.006, 0.76, 1.0], 0)).add('brass', ball([s * 7.72, 0.3, 2.0], [0.03, 0.03, 0.03], 10));
      for (const y of [1, -1]) p.add('glass', box([s * 7.67, y * 1.01, 2.5], [0.006, 0.6, 0.92], 0));
      // Platform with its railing, steps on both sides.
      p.add('wood', box([s * 8.2, 0, 1.14], [1.0, 2.7, 0.05], 0.006)).add('guard', box([s * 8.2, 0, 1.06], [1.0, 2.7, 0.1], 0.01));
      for (const z of [2.12, 1.66]) p.add('steel', tube([[s * 8.64, -1.3, z], [s * 8.64, -0.4, z]], 0.018, 6)).add('steel', tube([[s * 8.64, 0.4, z], [s * 8.64, 1.3, z]], 0.018, 6));
      for (let i = 0; i <= 7; i++) for (const y of [1, -1]) p.add('steel', tube([[s * 8.64, y * (0.4 + i * 0.1286), 1.16], [s * 8.64, y * (0.4 + i * 0.1286), 2.12]], 0.011, 5));
      for (const y of [1, -1]) p.add('steel', tube([[s * 8.64, y * 1.3, 1.16], [s * 8.64, y * 1.3, 3.3]], 0.024, 8));
      steps(p, s * 8.2, 1.42, [0.45, 0.8], 0.8);
      p.add('steel', tube([[s * 7.76, 1.42, 1.3], [s * 7.76, 1.42, 2.6]], 0.014, 6), true).add('steel', lathe([[2.2, 0.2], [2.23, 0.2], [2.24, 0.17]], [s * 8.5, 0.95, 0], 'z', 20)).add('steel', tube([[s * 8.5, 0.95, 1.16], [s * 8.5, 0.95, 2.23]], 0.016, 6));
      ends(p, s * 9.35, s, 'guard');
      bogie(p, s * 5.95, [s * 4.7, s * 7.2], 0.48);
    }
    roof(p, 'guard', -7.75, 7.75, 1.62, 3.26, 0.8);
    // Lower over the platforms.
    for (const s of [1, -1]) for (const under of [0, 0.05]) p.add('guard', sheet(Array.from({ length: 13 }, (_, i): P3[] => {
      const k = i / 12, half = 1.62 - under - 0.34 * k * k, rise = 0.8 - under - 0.42 * k * k;
      return Array.from({ length: 25 }, (_, j): P3 => { const a = (j / 24) * Math.PI; return [s * (7.74 + 1.06 * k), half * Math.cos(a), 3.26 + rise * Math.sin(a) ** 0.8]; });
    }), [s * 8.2, 0, under ? 6 : 2]));
    for (const x of [-6, -2, 2, 6]) p.add('black', lathe([[4.0, 0.09], [4.12, 0.09], [4.13, 0.17], [4.17, 0.17], [4.2, 0.05], [4.205, 0.001]], [x, 0, 0], 'z', 20));
    // Floor, sole bars and the rods that hold them up; battery box.
    p.add('wood', box([0, 0, 1.14], [15.3, 2.96, 0.05], 0.004)).add('guard', box([0, 1.32, 0.98], [17.4, 0.08, 0.26], 0.01), true);
    p.add('dark', tube([[4.1, 1.25, 0.9], [2.0, 1.25, 0.52], [-2.0, 1.25, 0.52], [-4.1, 1.25, 0.9]], 0.022, 7), true);
    for (const x of [2, -2]) p.add('dark', tube([[x, 1.25, 0.9], [x, 1.25, 0.52]], 0.03, 7), true);
    p.add('dark', box([0.2, 1.05, 0.68], [1.5, 0.45, 0.45], 0.02)).add('dark', lathe([[-0.8, 0.001], [-0.78, 0.18], [0.78, 0.18], [0.8, 0.001]], [-0.4, -0.8, 0.68], 'x', 24));
    // Benches back to back, seen through the windows.
    for (let i = 0; i < 10; i++) for (const y of [0.86, -0.72]) { const x = (i - 4.5) * BAY, w = y > 0 ? 1.25 : 1.45; p.add('wood', box([x, y, 1.98], [0.05, w, 0.9], 0.01)); for (const s of [1, -1]) p.add('wood', box([x + s * 0.24, y, 1.6], [0.42, w, 0.04], 0.01)); }
    for (const x of [-5, -1.7, 1.7, 5]) p.add('lens', ball([x, 0, 3.45], [0.09, 0.09, 0.09], 12));
    for (const s of [1, -1]) { for (const x of [7.25, -7.25]) p.add('sign:third', picture([x, s * (Y + 0.03), 2.45], 0.32, 0.26, [0, s, 0])); p.add('sign:name', picture([0, s * (Y + 0.03), 3.15], 0.7, 0.13, [0, s, 0])).add('sign:number', picture([3, s * (Y + 0.03), 1.55], 1.0, 0.15, [0, s, 0])); }
  },
  last(p) { for (const y of [1.38, -1.38]) lantern(p, [-8.75, y, 2.9], -1, 0.1, true); },
  plain(p) {
    block(p, 'paint', -7.7, 7.7, 1.53, 1.16, 3.26); cover(p, -8.75, 8.75, 1.62, 3.26, 0.78); block(p, 'guard', -8.75, 8.75, 1.4, 0.88, 1.16);
    for (let i = 0; i < 10; i++) block(p, 'glass', (i - 4.5) * 1.5 - 0.6, (i - 4.5) * 1.5 + 0.6, 1.55, 2.0, 2.96);
    for (const x of [5.95, -5.95]) block(p, 'dark', x - 1.6, x + 1.6, 1.05, 0.05, 0.9);
  },
};

// ---------- Goods wagons ----------
const under = (p: Parts, half: number, axles: number[]) => {
  p.add('guard', box([0, 0.92, 1.06], [2 * half, 0.09, 0.24], 0.01), true).add('guard', box([0, 0, 1.1], [2 * half, 1.8, 0.1], 0.01));
  for (const x of axles) {
    side(p, 'dark', [[x - 0.42, 0.96], [x + 0.42, 0.96], [x + 0.18, 0.36], [x - 0.18, 0.36]], [soft(x - 0.12, x + 0.12, 0.44, 0.8, 0.03)], 1.06, 0.03);
    p.add('black', box([x, 1.09, 0.48], [0.24, 0.18, 0.26], 0.03), true);
    for (let i = 0; i < 6; i++) p.add('dark', box([x, 1.12, 0.68 + i * 0.02], [1.2 - i * 0.18, 0.09, 0.015], 0), true);
  }
  p.add('dark', tube([[-half * 0.55, 1.1, 0.72], [half * 0.3, 1.1, 0.62]], 0.018, 6), true);
  for (const s of [1, -1]) ends(p, s * (half + 0.62), s, 'guard');
};
const paintsGoods = [{ name: 'Red oxide', paint: '#5e2a1f', second: '#d8d0bc', guard: '#1b1a19' }, { name: 'Grey', paint: '#55585a', second: '#d8d0bc', guard: '#1b1a19' }];
const van: Vehicle = {
  id: 'van', wood: true, name: 'Covered goods wagon', year: '1920s', long: 8.9, about: 'For all that must stay dry. The brakesman rode in the hut at the end, above the roof.',
  paints: paintsGoods, signs: { mza: letters('M Z A', '#ded6c2', [384, 96]), load: letters('CARGA 20.000 KG', '#ded6c2', [512, 64]) }, axles: [2.25, -2.25].map((x) => ({ x, r: 0.48, spokes: 10 })),
  build(p) {
    const Y = 1.38, X = 3.5;
    p.add('paint', box([0, 0, 2.2], [2 * X, 2 * Y, 2.1], 0.02));
    for (let i = 0; i < 14; i++) p.add('paint', box([0, Y + 0.008, 1.24 + i * 0.148], [2 * X, 0.02, 0.14], 0.004), true).add('paint', box([X + 0.008, 0, 1.24 + i * 0.148], [0.02, 2 * Y, 0.14], 0.004)).add('paint', box([-X - 0.008, 0, 1.24 + i * 0.148], [0.02, 2 * Y, 0.14], 0.004));
    for (const x of [-X + 0.05, -2.2, -0.95, 0.95, 2.2, X - 0.05]) p.add('paint', box([x, Y + 0.04, 2.2], [0.09, 0.05, 2.1], 0.006), true);
    for (const s of [1, -1]) p.add('paint', tube([[s * 0.98, Y + 0.04, 3.2], [s * 2.15, Y + 0.04, 1.2]], 0.03, 5), true).add('paint', tube([[s * 2.25, Y + 0.04, 3.2], [s * 3.42, Y + 0.04, 1.2]], 0.03, 5), true);
    // Sliding door on its rail.
    p.add('paint', box([0, Y + 0.075, 2.18], [1.75, 0.04, 2.0], 0.008), true).add('steel', box([0.8, Y + 0.09, 3.24], [3.5, 0.03, 0.07], 0.005), true).add('steel', tube([[-0.75, Y + 0.12, 1.9], [-0.75, Y + 0.12, 2.3]], 0.014, 6), true);
    for (const z of [1.45, 2.2, 2.95]) p.add('paint', box([0, Y + 0.1, z], [1.75, 0.03, 0.09], 0.005), true);
    roof(p, 'guard', -X - 0.08, X + 0.08, 1.48, 3.26, 0.42);
    // The hut.
    p.add('paint', box([-X - 0.38, 0, 2.85], [0.72, 1.1, 2.2], 0.02)).add('glass', box([-X - 0.38, 0, 3.55], [0.735, 0.6, 0.4], 0.004)).add('glass', box([-X - 0.38, 0, 3.55], [0.4, 1.115, 0.4], 0.004)); roof(p, 'guard', -X - 0.82, -X + 0.06, 0.64, 3.95, 0.14);
    for (const y of [1, -1]) p.add('sign:mza', picture([-1.6, y * (Y + 0.072), 2.7], 0.95, 0.25, [0, y, 0])).add('sign:load', picture([1.62, y * (Y + 0.072), 1.5], 1.0, 0.13, [0, y, 0]));
    under(p, 3.83, [2.25, -2.25]);
  },
  plain(p) {
    block(p, 'paint', -3.5, 3.5, 1.42, 1.16, 3.26); cover(p, -3.6, 3.6, 1.48, 3.26, 0.42); block(p, 'paint', -4.24, -3.5, 0.55, 1.75, 3.95); block(p, 'guard', -4.35, -3.4, 0.64, 3.95, 4.07); block(p, 'guard', -4.2, 4.2, 1.1, 0.92, 1.16);
    for (const x of [2.25, -2.25]) block(p, 'dark', x - 0.45, x + 0.45, 1.0, 0.05, 0.95);
  },
};
const open: Vehicle = {
  id: 'open', wood: true, name: 'Open wagon', year: '1920s', long: 8.0, about: 'Wooden sides and a load of coal, landed at the port or brought down from the mines.',
  paints: paintsGoods, signs: { mza: letters('M Z A', '#ded6c2', [384, 96]) }, axles: [2.0, -2.0].map((x) => ({ x, r: 0.48, spokes: 10 })),
  build(p) {
    const Y = 1.38, X = 3.3;
    for (let i = 0; i < 6; i++) { const z = 1.28 + i * 0.185; p.add('paint', box([0, Y, z], [2 * X, 0.05, 0.178], 0.006), true); for (const s of [1, -1]) p.add('paint', box([s * X, 0, z], [0.05, 2 * Y, 0.178], 0.006)); }
    for (const x of [-X + 0.04, -2.1, -0.8, 0.8, 2.1, X - 0.04]) p.add('guard', box([x, Y + 0.045, 1.74], [0.08, 0.05, 1.15], 0.006), true);
    p.add('wood', box([0, 0, 1.17], [2 * X, 2 * Y, 0.05], 0.004)).add('dark', box([0, 0, 1.7], [2 * X - 0.06, 2 * Y - 0.06, 0.9], 0.01));
    let n = 11; const rnd = () => ((n = (n * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 680; i++) { const x = (rnd() - 0.5) * 6.3, y = (rnd() - 0.5) * 2.5, h = 2.12 + 0.38 * (1 - (x / 3.4) ** 4) * (1 - (y / 1.4) ** 2), r = 0.06 + rnd() * 0.12; p.add('rubber', lump([x, y, h], r, rnd)); }
    for (const s of [1, -1]) p.add('sign:mza', picture([0, s * (Y + 0.03), 1.85], 1.0, 0.26, [0, s, 0]));
    under(p, 3.38, [2.0, -2.0]);
  },
  last(p) { for (const y of [1.1, -1.1]) lantern(p, [-3.42, y, 1.9], -1, 0.1, true); },
  plain(p) {
    block(p, 'paint', -3.32, 3.32, 1.42, 1.16, 2.28); block(p, 'rubber', -3.1, 3.1, 1.25, 2.2, 2.42); block(p, 'guard', -3.8, 3.8, 1.1, 0.92, 1.16);
    for (const x of [2.0, -2.0]) block(p, 'dark', x - 0.45, x + 0.45, 1.0, 0.05, 0.95);
  },
};

// ---------- Narrow gauge ----------
// The railway of Núria opened in 1931 with electric engines and a rack; the metre-gauge lines round Barcelona had electric trains too.
// These two are only of that kind, drawn without plans or measurements.
const NARROW = 0.53;
const paintsSmall = [{ name: 'Green and cream', paint: '#2c4a3a', second: '#d6c79c', guard: '#3b3a37' }, { name: 'Blue and cream', paint: '#27405f', second: '#d9cda6', guard: '#3b3a37' }];
const smallFrame = (p: Parts, half: number, pairs: number[]) => {
  p.add('guard', box([0, 0, 0.86], [2 * half, 2.0, 0.2], 0.01)).add('guard', box([0, 1.12, 0.84], [2 * half, 0.07, 0.24], 0.01), true);
  for (const x of pairs) { side(p, 'dark', [[x - 1.15, 0.45], [x - 0.95, 0.68], [x + 0.95, 0.68], [x + 1.15, 0.45], [x + 0.5, 0.3], [x - 0.5, 0.3]], [], NARROW + 0.24, 0.05); for (const dx of [0.75, -0.75]) p.add('black', box([x + dx, NARROW + 0.26, 0.38], [0.2, 0.12, 0.2], 0.02), true); }
  for (const s of [1, -1]) p.add('dark', box([s * (half + 0.12), 0, 0.8], [0.26, 0.42, 0.24], 0.03)).add('steel', box([s * (half + 0.27), 0, 0.8], [0.05, 0.5, 0.3], 0.02));
};
const smallBody = (p: Parts, half: number, windows: [number, number][], ends: boolean) => {
  const Y = 1.2, holes = windows.map(([a, b]) => soft(a, b, 1.78, 2.55, 0.05));
  side(p, 'paint', rect(-half, half, 0.96, 1.72), [], Y, 0.04); side(p, 'second', rect(-half, half, 1.72, 2.72), holes, Y, 0.04);
  for (const [a, b] of windows) p.add('glass', box([(a + b) / 2, Y - 0.03, 2.165], [b - a, 0.006, 0.77], 0), true);
  p.add('paint', box([0, Y + 0.01, 1.72], [2 * half, 0.03, 0.05], 0.008), true);
  for (const s of [1, -1]) {
    p.add('paint', box([s * (half - 0.02), 0, 1.34], [0.04, 2 * Y - 0.02, 0.76], 0.004));
    const panes = ends ? [[-1.05, -0.4], [-0.32, 0.32], [0.4, 1.05]] : [[-0.3, 0.3]];
    p.add('second', plate([[Y, 1.72], [Y, 2.72], [Y * 0.7, 2.96], [0, 3.05], [-Y * 0.7, 2.96], [-Y, 2.72], [-Y, 1.72]], panes.map(([a, b]) => soft(a, b, 1.8, 2.52, 0.05)), 0.04, 0.002).translate(s > 0 ? half - 0.04 : -half, 0, 0));
    for (const [a, b] of panes) p.add('glass', box([s * (half - 0.03), (a + b) / 2, 2.16], [0.006, b - a, 0.72], 0));
  }
  roof(p, 'guard', -half - 0.12, half + 0.12, Y + 0.08, 2.72, 0.42);
};
const smallAxles = (xs: number[]): Axle[] => xs.flatMap((x) => [x + 0.75, x - 0.75]).map((x) => ({ x, r: 0.38, spokes: 8, gauge: NARROW }));
const electric: Vehicle = {
  id: 'electric', name: 'Mountain electric engine', year: '1931', long: 8.2, about: 'As on the railway of Núria, electric since it opened: a toothed wheel under it climbs where wheels would slip.',
  paints: paintsSmall, signs: {}, axles: smallAxles([1.9, -1.9]),
  build(p) {
    smallBody(p, 3.8, [[-3.5, -2.8], [-1.6, -0.9], [-0.35, 0.35], [0.9, 1.6], [2.8, 3.5]], true); smallFrame(p, 3.8, [1.9, -1.9]);
    for (const s of [1, -1]) { p.add('steel', tube([[s * 2.55, 1.24, 1.1], [s * 2.55, 1.24, 2.5]], 0.014, 6), true); steps(p, s * 2.4, 1.08, [0.4, 0.68], 0.5); }
    for (let i = 0; i < 8; i++) p.add('dark', box([-0.9 + i * 0.26, 1.205, 1.35], [0.2, 0.02, 0.4], 0.004), true);
    lantern(p, [3.86, 0.75, 1.35], 1, 0.12); lantern(p, [3.86, -0.75, 1.35], 1, 0.12);
    // Pantograph on its insulators, and boxes on the roof.
    for (const x of [-0.7, 0.7]) for (const y of [0.45, -0.45]) p.add('brass', lathe([[3.02, 0.05], [3.2, 0.05], [3.21, 0.001]], [x, y, 0], 'z', 10));
    p.add('steel', tube([[-0.8, 0.45, 3.22], [0.8, 0.45, 3.22]], 0.02, 6), true);
    for (const s of [1, -1]) p.add('steel', tube([[s * 0.7, 0.45, 3.22], [s * 1.15, 0.4, 3.75], [0, 0.35, 4.3]], 0.016, 6), true);
    p.add('steel', tube([[0, -0.75, 4.24], [0, -0.55, 4.32], [0, 0.55, 4.32], [0, 0.75, 4.24]], 0.024, 6)).add('dark', box([-2.3, 0, 3.2], [1.3, 0.9, 0.22], 0.02));
    p.add('steel', lathe([[-0.05, 0.001], [-0.05, 0.3], [0.05, 0.3], [0.05, 0.001]], [1.9, 0, 0.32], 'y', 22));
  },
  plain(p) {
    block(p, 'paint', -3.8, 3.8, 1.2, 0.96, 1.72); block(p, 'second', -3.8, 3.8, 1.2, 1.72, 2.72); cover(p, -3.9, 3.9, 1.28, 2.72, 0.4); block(p, 'glass', -3.4, 3.4, 1.215, 1.8, 2.5); block(p, 'glass', -3.815, 3.815, 1.0, 1.8, 2.5); block(p, 'guard', -3.8, 3.8, 1.1, 0.74, 0.96);
    for (const x of [1.9, -1.9]) block(p, 'dark', x - 1.1, x + 1.1, 0.8, 0.04, 0.74);
    p.add('steel', tube([[0.9, 0, 3.2], [0, 0, 4.3]], 0.04, 4)).add('steel', tube([[-0.9, 0, 3.2], [0, 0, 4.3]], 0.04, 4)).add('steel', tube([[0, -0.75, 4.3], [0, 0.75, 4.3]], 0.03, 4));
  },
};
const small: Vehicle = {
  id: 'small', wood: true, name: 'Narrow-gauge coach', year: '1930s', long: 11.0, about: 'Lighter and narrower than those of the main lines, with large windows for the views.',
  paints: paintsSmall, signs: {}, axles: smallAxles([3.4, -3.4]),
  build(p) {
    smallBody(p, 5.2, Array.from({ length: 8 }, (_, i): [number, number] => [(i - 3.5) * 1.22 - 0.48, (i - 3.5) * 1.22 + 0.48]), false); smallFrame(p, 5.2, [3.4, -3.4]);
    for (let i = 0; i < 8; i++) for (const y of [0.66, -0.66]) p.add('wood', box([(i - 3.5) * 1.22, y, 1.7], [0.05, 0.9, 0.7], 0.01));
    for (const s of [1, -1]) steps(p, s * 4.7, 1.08, [0.4, 0.68], 0.6);
    for (const x of [-3, 0, 3]) p.add('black', lathe([[3.08, 0.07], [3.2, 0.07], [3.21, 0.13], [3.25, 0.001]], [x, 0, 0], 'z', 14));
  },
  plain(p) {
    block(p, 'paint', -5.2, 5.2, 1.2, 0.96, 1.72); block(p, 'second', -5.2, 5.2, 1.2, 1.72, 2.72); cover(p, -5.3, 5.3, 1.28, 2.72, 0.4); block(p, 'guard', -5.2, 5.2, 1.1, 0.74, 0.96);
    for (let i = 0; i < 8; i++) block(p, 'glass', (i - 3.5) * 1.22 - 0.48, (i - 3.5) * 1.22 + 0.48, 1.215, 1.8, 2.54);
    for (const x of [3.4, -3.4]) block(p, 'dark', x - 1.1, x + 1.1, 0.8, 0.04, 0.74);
  },
  last(p) { for (const y of [0.8, -0.8]) lantern(p, [-5.25, y, 1.4], -1, 0.09, true); },
};
export const VEHICLES = [engine, tender, coach, van, open, electric, small];
/** Trains to look at: vehicles by name, and which of its paints each has. */
export const TRAINS: { id: string; name: string; cars: [id: string, paint: number][] }[] = [
  { id: 'coast', name: 'Coast train', cars: [['engine', 0], ['tender', 0], ['coach', 0], ['coach', 0], ['coach', 0]] },
  { id: 'goods', name: 'Goods train', cars: [['engine', 1], ['tender', 1], ['open', 0], ['van', 0], ['open', 1], ['van', 1], ['open', 0]] },
  { id: 'mountain', name: 'Mountain train', cars: [['electric', 0], ['small', 0], ['small', 0]] },
];

/** A pair of wheels on its axle, about the middle of it; the right one a quarter of a turn behind. */
export function wheels(a: Axle): Parts {
  const p = new Parts(), { r, spokes, driven, gauge = GAUGE } = a;
  for (const s of [1, -1]) {
    const y = s * gauge, turn = s > 0 ? 0 : Math.PI / 2, l = (list: P2[]): P2[] => list.map(([b, q]): P2 => [b * s, q]);
    p.add('steel', lathe(l([[-0.05, r + 0.03], [-0.038, r + 0.004], [0.062, r - 0.004]]), [0, y, 0], 'y', 64)).add('dark', lathe(l([[-0.05, r + 0.03], [-0.075, r + 0.028], [-0.075, r - 0.07], [0.066, r - 0.07], [0.062, r - 0.004]]), [0, y, 0], 'y', 64));
    p.add('guard', lathe(l([[-0.05, r - 0.07], [-0.05, r - 0.125], [0.045, r - 0.125], [0.05, r - 0.07]]), [0, y, 0], 'y', 64)).add('guard', lathe(l([[-0.09, 0.001], [-0.09, 0.15], [0.08, 0.14], [0.1, 0.1], [0.105, 0.001]]), [0, y, 0], 'y', 28));
    for (let i = 0; i < spokes; i++) p.add('guard', turned(box([0, y, r / 2], [0.055, 0.05, r - 0.26], 0.018), 'y', (i / spokes) * Math.PI * 2 + 0.1, [0, y, 0]));
    if (!driven) continue;
    // Crank along x, weight opposite.
    p.add('guard', turned(box([CRANK / 2, y + s * 0.05, 0], [CRANK + 0.16, 0.09, 0.2], 0.05), 'y', turn, [0, y, 0])).add('steel', turned(turned(lathe([[-0.02, 0.055], [0.3, 0.055], [0.305, 0.001]], [0, 0, 0], 'y', 16), 'z', s > 0 ? 0 : Math.PI).translate(CRANK, y, 0), 'y', turn, [0, y, 0]));
    const inner = r - 0.36, arc = (q: number, from: number, to: number): P2[] => Array.from({ length: 13 }, (_, i) => { const b = from + ((to - from) * i) / 12; return [Math.cos(b) * q, Math.sin(b) * q]; });
    p.add('guard', turned(turned(plate([...arc(r - 0.1, Math.PI - 0.62, Math.PI + 0.62), ...arc(inner, Math.PI + 0.45, Math.PI - 0.45)], [], 0.1, 0.004), 'z', -Math.PI / 2).translate(0, y + 0.05, 0), 'y', turn, [0, y, 0]));
  }
  p.add('steel', tube([[0, -gauge, 0], [0, gauge, 0]], 0.08, 14));
  return p;
}
/** The rods of one side of the engine, each about the point that moves it. */
export function rods(): { coupling: Parts; main: Parts; cross: Parts; crank: Parts; eccentric: Parts; link: Parts } {
  const bar = (long: number, high: number, wide = 0.05) => box([long / 2, 0, 0], [long, wide, high], 0.012), eye = (x: number, r: number) => lathe([[-0.045, 0.001], [-0.045, r], [0.045, r], [0.045, 0.001]], [x, 0, 0], 'y', 20);
  const coupling = new Parts(), d = ENGINE.driven;
  for (let i = 0; i < 3; i++) coupling.add('steel', box([(DRIVERS[i] + DRIVERS[i + 1]) / 2 - d, 0, 0], [DRIVERS[i] - DRIVERS[i + 1], 0.045, 0.1], 0.012));
  for (const x of DRIVERS) coupling.add('steel', eye(x - d, 0.105)).add('brass', lathe([[0.02, 0.05], [0.05, 0.045], [0.052, 0.001]], [x - d, 0, 0], 'y', 14));
  const main = new Parts().add('steel', bar(ENGINE.rod, 0.115)).add('steel', eye(0, 0.13)).add('steel', eye(ENGINE.rod, 0.085));
  const cross = new Parts().add('steel', box([0, 0, 0], [0.32, 0.12, 0.3], 0.03)).add('steel', tube([[0.1, 0, 0], [1.1, 0, 0]], 0.036, 10)).add('steel', box([0, 0.08, -0.05], [0.06, 0.05, 0.55], 0.015));
  const crank = new Parts().add('steel', box([-0.13, 0, 0], [0.36, 0.05, 0.09], 0.02));
  const eccentric = new Parts().add('steel', bar(1, 0.06, 0.035)).add('steel', eye(0, 0.06)).add('steel', eye(1, 0.05));
  const link = new Parts().add('steel', tube(bent([[0.05, 0, 0.27], [0, 0, 0], [0.05, 0, -0.27]], 10), 0.04, 8)).add('steel', box([0.02, 0, -0.38], [0.05, 0.04, 0.26], 0.012));
  return { coupling, main, cross, crank, eccentric, link };
}
