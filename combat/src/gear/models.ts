// Vehicles, guns and stores of both sides, built in code. Those of 1936-39 and of the war after it, to their real sizes.
import type { Coat } from './coat';
import { ball, bent, box, crate, dice, drum, gable, headlamp, jerrycan, ladder, lathe, mudguard, plates, railing, ringOfBags, roadWheel, sheet, slab, track, tube, turned, vault, wallOfBags, wheel, Works, type P2, type P3 } from './kit';
import { camp, depot, hangars, radar, tower } from './places';

export type GearId = 'truck' | 'flak' | 'panzer' | 't34' | 'gun' | 'rockets' | 'fuel' | 'hangar' | 'camp' | 'hangars' | 'tower' | 'depot' | 'radar';
export interface GearModel { id: GearId; coats: [foc: Coat, falco: Coat]; build(w: Works): void }

const GREY: Coat = { paint: '#54585a', second: '#4b4335', camo: 0.42, canvas: '#7c7862', mud: 0.8 };
const SAND: Coat = { paint: '#a08a58', second: '#5c6338', third: '#6b4330', camo: 0.44, canvas: '#867c5c', mud: 0.8 };
const GREEN: Coat = { paint: '#4b5434', canvas: '#6f6c4a', mud: 0.8 };
const OLIVE: Coat = { paint: '#5a5d3c', second: '#6e5a3a', camo: 0.36, canvas: '#777250', mud: 0.8 };
const PI = Math.PI;

// ---------- Lorries ----------
/** Frame, engine, cab and wheels of a three-ton lorry; its back is empty from x = 0.35. */
function chassis(w: Works): void {
  const R = 0.47;
  w.box('paint', [-0.1, 0.42, 0.72], [5.7, 0.07, 0.17], 0.01, true).box('paint', [2.93, 0, 0.66], [0.08, 2.0, 0.17], 0.02);
  for (const x of [-2.9, -1.2, 0.2]) w.box('paint', [x, 0, 0.72], [0.08, 0.84, 0.14], 0.01);
  for (const s of [1, -1] as const) { wheel(w, 1.95, s * 0.86, R, 0.2, s); wheel(w, -1.75, s * 0.98, R, 0.2, s, true); }
  w.bar('dark', [1.95, -0.8, R], [1.95, 0.8, R], 0.05).bar('dark', [-1.75, -0.8, R], [-1.75, 0.8, R], 0.06).add('dark', ball([-1.75, 0, R], [0.2, 0.17, 0.19], 12));
  w.small('dark', () => tube([[1.2, 0, 0.68], [-1.6, 0, 0.5]], 0.045, 8));
  // Leaf springs.
  if (w.fine) for (const x of [1.95, -1.75]) for (let k = 0; k < 4; k++) w.add('dark', sheet([[-0.62 + k * 0.12, 0.62], [-0.3, 0.5], [0, 0.46], [0.3, 0.5], [0.62 - k * 0.12, 0.62]].map(([u, z]): P3[] => [[x + u, 0.5, z + k * 0.018], [x + u, 0.58, z + k * 0.018]])), true);
  // Bonnet, with its radiator and louvres.
  w.add('paint', vault([[2.62, 0.4, 0.82, 0.66, 3.4], [2.6, 0.44, 0.8, 0.7, 3.4], [2.0, 0.5, 0.78, 0.76, 3.2], [1.38, 0.6, 0.76, 0.84, 3]], w.fine ? 28 : 12));
  w.add('paint', gable(2.6, 0.43, 0.8, 0.69, 3.4)).box('black', [2.63, 0, 1.12], [0.03, 0.66, 0.6], 0.03);
  if (w.fine) {
    for (let i = 0; i < 13; i++) w.box('paint', [2.655, -0.3 + i * 0.05, 1.12], [0.02, 0.014, 0.58], 0);
    w.box('paint', [2.66, 0, 1.12], [0.02, 0.05, 0.6], 0.005).add('brass', lathe([[0, 0.05], [0.04, 0.05], [0.07, 0.02], [0.07, 0]], [2.58, 0, 1.5], 'z', 12));
    for (const s of [1, -1]) for (let i = 0; i < 9; i++) w.add('black', turned(box([1.55 + i * 0.09, s * (0.565 - i * 0.008), 1.14], [0.022, 0.03, 0.34], 0), 'y', 0.12, [1.55 + i * 0.09, 0, 1.14]));
    w.bar('gun', [2.1, 0.3, 1.56], [2.5, 0.27, 1.5], 0.012, true);
  }
  // Mudguards and running boards.
  const guard = mudguard(1.95, R, 0.62, -0.15, 2.65, 0.58, 1.06, w.fine ? 16 : 7);
  w.add('paint', guard, true).box('paint', [0.85, 0.86, 0.5], [1.2, 0.36, 0.04], 0.01, true);
  if (w.fine) for (let i = 0; i < 5; i++) w.box('gun', [0.85, 0.74 + i * 0.06, 0.525], [1.16, 0.014, 0.012], 0, true);
  for (const s of [1, -1]) { headlamp(w, [2.72, s * 0.62, 1.05], 0.12); w.bar('paint', [2.66, s * 0.62, 0.95], [2.6, s * 0.62, 0.7], 0.022); }
  // Cab.
  const side: P2[] = [[1.42, 0.62], [1.42, 1.5], [1.24, 2.16], [1.1, 2.2], [0.3, 2.2], [0.24, 2.14], [0.24, 0.62]];
  w.add('paint', slab(side, -0.93, 0.93, 0.05));
  w.add('canvas', vault([[1.26, 0.86, 2.16, 0.1, 5], [0.8, 0.9, 2.17, 0.13, 5], [0.27, 0.86, 2.16, 0.1, 5]], 12));
  const lean = -Math.atan2(0.18, 0.66);
  for (const s of [1, -1]) {
    w.add('glass', turned(box([1.34, s * 0.42, 1.83], [0.03, 0.74, 0.46], 0.01), 'y', lean, [1.34, 0, 1.83]));
    w.box('glass', [0.8, s * 0.925, 1.8], [0.66, 0.03, 0.46], 0.01);
    if (!w.fine) continue;
    for (const [x, z, l, h] of [[0.8, 2.05, 0.76, 0.045], [0.8, 1.55, 0.76, 0.045], [0.44, 1.8, 0.045, 0.5], [1.16, 1.8, 0.045, 0.5]]) w.box('paint', [x, s * 0.94, z], [l, 0.035, h], 0.008);
    // The door's edge, hinges and handle.
    for (const [x, z, l, h] of [[0.4, 1.15, 0.014, 1.0], [1.22, 1.15, 0.014, 1.0], [0.81, 0.66, 0.82, 0.014]]) w.box('black', [x, s * 0.932, z], [l, 0.012, h], 0);
    for (const z of [0.85, 1.42]) w.box('gun', [1.25, s * 0.945, z], [0.1, 0.03, 0.05], 0.008);
    w.bar('gun', [0.46, s * 0.965, 1.4], [0.6, s * 0.965, 1.4], 0.013);
    // Mirror and wiper.
    w.bar('gun', [1.36, s * 0.92, 1.66], [1.5, s * 1.18, 1.86], 0.01).box('gun', [1.5, s * 1.2, 1.92], [0.02, 0.12, 0.18], 0.015);
    w.add('dark', turned(box([1.37, s * 0.32, 1.76], [0.012, 0.012, 0.34], 0), 'x', s * 0.5, [1.37, s * 0.32, 1.66]));
  }
  if (w.fine) {
    w.add('dark', tube(bent([[1.1, -0.5, 0.62], [0.4, -0.62, 0.52], [-0.6, -0.64, 0.5]], 12), 0.035, 8)).add('track', lathe([[0, 0.03], [0.04, 0.09], [0.72, 0.09], [0.76, 0.03]], [-0.5, -0.64, 0.5], 'x', 14));
    w.add('paint', box([-0.35, 0.72, 0.6], [0.85, 0.34, 0.4], 0.05)).add('gun', lathe([[0, 0.05], [0.04, 0.05], [0.04, 0]], [-0.6, 0.72, 0.8], 'z', 12));
    for (const s of [1, -1]) w.add('track', tube(bent([[2.97, s * 0.5, 0.66], [3.08, s * 0.5, 0.7], [3.1, s * 0.5, 0.6], [3.0, s * 0.5, 0.56]], 8), 0.018, 6));
    w.box('white', [2.98, 0.0, 0.66], [0.012, 0.46, 0.11], 0);
    w.box('red', [-2.98, 0.6, 0.72], [0.03, 0.1, 0.07], 0.01);
  }
}
/** A covered lorry. */
function truck(w: Works): void {
  chassis(w);
  const X0 = -3.02, X1 = 0.12, top = 2.72, mid = (X0 + X1) / 2, long = X1 - X0;
  w.box('boards', [mid, 0, 1.02], [long, 2.12, 0.08], 0.01);
  for (const x of [-2.6, -1.75, -0.9, -0.1]) w.box('wood', [x, 0, 0.9], [0.09, 1.9, 0.16], 0.01);
  for (const s of [1, -1]) {
    w.box('boards', [mid, s * 1.06, 1.32], [long, 0.05, 0.52], 0.008);
    if (w.fine) for (const x of [-2.92, -2.15, -1.45, -0.75, 0.02]) w.box('gun', [x, s * 1.1, 1.3], [0.07, 0.03, 0.62], 0.006);
  }
  w.box('boards', [X0, 0, 1.32], [0.05, 2.12, 0.52], 0.008).box('boards', [X1, 0, 1.32], [0.05, 2.12, 0.52], 0.008);
  // Hoops, and the canvas that sags between them.
  const hoops = [-2.98, -2.2, -1.45, -0.7, 0.08];
  if (w.fine) for (const x of hoops) w.add('wood', tube(Array.from({ length: 17 }, (_, i): P3 => { const a = (i / 16) * PI, c = Math.cos(a), s = Math.sin(a); return [x, 1.03 * Math.sign(c) * Math.abs(c) ** 0.5, 1.5 + (top - 1.52) * s ** 0.5]; }), 0.018, 5));
  const ribs: [number, number, number, number, number][] = [];
  const steps = w.fine ? 6 : 1;
  for (let i = 0; i < hoops.length - 1; i++) for (let k = 0; k < steps; k++) { const t = k / steps, sag = Math.sin(t * PI); ribs.push([hoops[i] + (hoops[i + 1] - hoops[i]) * t, 1.07 - 0.03 * sag, 1.36, top - 1.36 - 0.055 * sag, 4]); }
  ribs.push([hoops[4], 1.07, 1.36, top - 1.36, 4]);
  w.add('canvas', vault(ribs, w.fine ? 30 : 12)).add('canvas', gable(hoops[4], 1.05, 1.36, top - 1.38, 4));
  // Open behind: dark inside, the flap rolled up.
  w.add('black', gable(X0 + 0.12, 1.0, 1.36, top - 1.44, 4)).add('canvas', tube(bent([[X0 - 0.04, 0.82, 2.44], [X0 - 0.07, 0.3, 2.6], [X0 - 0.07, -0.3, 2.6], [X0 - 0.04, -0.82, 2.44]], 10), 0.065, 7));
  if (!w.fine) return;
  for (const s of [1, -1]) for (let i = 0; i < 9; i++) { const x = -2.9 + i * 0.36; w.bar('bags', [x, s * 1.085, 1.5], [x + 0.03, s * 1.12, 1.2], 0.007, false, 4); }
  jerrycan(w, [0.3, 1.05, 0.55]); jerrycan(w, [0.66, 1.05, 0.55]);
  w.box('wood', [-2.4, 1.1, 0.8], [0.9, 0.04, 0.07], 0.01).box('gun', [-1.86, 1.1, 0.8], [0.26, 0.03, 0.2], 0.01);
  // The spare wheel under the back.
  w.add('dark', lathe([[-0.09, 0.28], [-0.09, 0.42], [-0.05, 0.46], [0.05, 0.46], [0.09, 0.42], [0.09, 0.28]], [-2.62, 0, 0.6], 'z', 24));
}

/** Four barrels of 20 mm on one mount. */
function vierling(w: Works, at: P3): void {
  w.mount({ at, rest: 0, pin: [0, 1.05], arc: PI, high: 1.45, long: 2, idle: 0.5 }, () => {
    w.add('gun', lathe([[0, 0.72], [0.1, 0.72], [0.14, 0.5], [0.42, 0.34], [0.46, 0.42], [0.56, 0.42], [0.56, 0]], [0, 0, 0], 'z', w.fine ? 28 : 10));
    for (const s of [1, -1]) {
      w.add('gun', slab([[-0.34, 0.5], [0.3, 0.5], [0.16, 1.2], [-0.18, 1.2]], s * 0.3 - 0.03, s * 0.3 + 0.03));
      // The shield, in two halves with a gap for the barrels.
      w.add('paint', plates([[0.74, s * 0.34, 0.42], [0.62, s * 1.02, 0.42], [0.59, s * 1.02, 0.42], [0.71, s * 0.34, 0.42]].map(([x, y, z]): P3 => [x, y, z]), [[0.52, s * 0.34, 1.72], [0.36, s * 0.98, 1.62], [0.33, s * 0.98, 1.62], [0.49, s * 0.34, 1.72]]));
      if (w.fine) {
        w.add('gun', lathe([[-0.012, 0.15], [0.012, 0.15], [0.012, 0.13], [-0.012, 0.13]], [-0.1, s * 0.4, 0.86], 'y', 18));
        w.bar('gun', [0.6, s * 0.7, 0.6], [0.1, s * 0.34, 0.6], 0.02);
      }
    }
    w.box('gun', [0.62, 0, 0.62], [0.03, 0.66, 0.4], 0.01);
    // The gunner's seat, with its back, on an arm behind.
    w.bar('gun', [-0.2, 0, 0.42], [-1.05, 0, 0.42], 0.04).box('dark', [-1.0, 0, 0.52], [0.36, 0.42, 0.07], 0.03).box('dark', [-1.2, 0, 0.76], [0.06, 0.4, 0.3], 0.025);
    if (w.fine) for (const s of [1, -1]) w.bar('gun', [-0.75, s * 0.12, 0.4], [-0.45, s * 0.2, 0.2], 0.02).box('gun', [-0.42, s * 0.22, 0.2], [0.24, 0.12, 0.03], 0.01);
  }, () => {
    for (const s of [1, -1]) for (const z of [0.16, -0.16]) {
      const y = s * (z > 0 ? 0.24 : 0.34);
      w.box('gun', [-0.18, y, z], [0.86, 0.11, 0.15], 0.015);
      w.add('gun', tube([[0.25, y, z], [0.62, y, z], [0.63, y, z], [1.86, y, z], [1.87, y, z], [2.02, y, z]], [0.045, 0.04, 0.026, 0.021, 0.034, 0.03], w.fine ? 10 : 4));
      // Magazines, curved, to the outside.
      if (w.fine) w.box('dark', [-0.02, y + s * 0.14, z + 0.02], [0.17, 0.2, 0.09], 0.02).add('dark', tube([[-0.62, y, z], [-0.78, y, z]], 0.035, 8));
    }
    w.box('gun', [-0.1, 0, 0], [0.4, 0.62, 0.1], 0.02);
    if (w.fine) w.box('gun', [0.05, 0, 0.36], [0.24, 0.1, 0.1], 0.02).add('glass', lathe([[0, 0.035], [0.01, 0]], [0.17, 0, 0.36], 'x', 10)).add('gun', lathe([[-0.005, 0.11], [0.005, 0.11], [0.005, 0.1], [-0.005, 0.1]], [0.5, 0, 0.38], 'x', 18)).bar('gun', [0.5, -0.1, 0.38], [0.5, 0.1, 0.38], 0.004).bar('gun', [0.5, 0, 0.28], [0.5, 0, 0.48], 0.004);
  });
}
function flakLorry(w: Works): void {
  chassis(w);
  w.box('boards', [-1.45, 0, 1.02], [3.16, 2.12, 0.08], 0.01);
  for (const x of [-2.6, -1.75, -0.9, -0.1]) w.box('wood', [x, 0, 0.9], [0.09, 1.9, 0.16], 0.01);
  // Sides let down, for the crew to stand on.
  for (const s of [1, -1]) {
    w.box('boards', [-1.55, s * 1.34, 1.02], [2.8, 0.5, 0.05], 0.008);
    if (w.fine) for (const x of [-2.8, -1.55, -0.3]) w.box('gun', [x, s * 1.32, 0.985], [0.06, 0.52, 0.02], 0).bar('gun', [x, s * 1.56, 1.04], [x, s * 1.04, 1.36], 0.007);
  }
  w.box('boards', [0.1, 0, 1.34], [0.05, 2.1, 0.56], 0.008);
  vierling(w, [-1.5, 0, 1.06]);
  if (!w.fine) return;
  // Boxes of magazines, spent cases underfoot, helmets on the rail.
  for (const [x, y, t] of [[-0.12, 0.72, 0], [-0.12, -0.7, 0.1], [-2.8, 0.7, 0.2], [-2.75, -0.75, -0.15]]) crate(w, [x, y, 1.06], [0.36, 0.56, 0.26], t);
  const roll = dice(5);
  for (let i = 0; i < 46; i++) { const a = roll() * 6.28, r = 0.8 + roll() * 0.3; w.add('brass', turned(tube([[0, 0, 0], [0.1, 0, 0]], 0.012, 5), 'z', roll() * 6).translate(-1.5 + Math.cos(a) * r, Math.sin(a) * r * 0.9, 1.075)); }
  jerrycan(w, [0.3, 1.05, 0.55]); jerrycan(w, [0.3, -1.05, 0.55]);
}

// ---------- Tanks ----------
/** Panzer IV with the long gun. */
function panzer(w: Works): void {
  const tw = 0.4, ty = 1.2, wheels = Array.from({ length: 8 }, (_, i) => -1.86 + i * 0.5);
  // Lower hull; the box over the tracks; the engine deck behind.
  w.add('paint', slab([[-2.62, 0.62], [-2.2, 0.4], [2.2, 0.4], [2.72, 0.78], [2.5, 1.06], [1.62, 1.2], [-2.7, 1.2]], -0.9, 0.9));
  w.add('paint', slab([[-2.72, 1.18], [1.42, 1.18], [1.3, 1.66], [-0.92, 1.66], [-1.0, 1.6], [-2.62, 1.52]], -1.42, 1.42, 0.02));
  // Mudguards along the whole side, turned up at the ends.
  w.add('paint', sheet([[2.95, 0.98], [2.72, 1.12], [2.4, 1.16], [-2.6, 1.16], [-2.85, 1.05], [-2.98, 0.86]].map(([x, z]): P3[] => [[x, 0.94, z], [x, 1.44, z]])), true);
  for (const x of wheels) roadWheel(w, x, 0.27, 0.235, ty, 0.24);
  roadWheel(w, 2.42, 0.72, 0.3, ty, 0.3, { teeth: 18, rubber: false, holes: 8 });
  roadWheel(w, -2.52, 0.58, 0.29, ty, 0.24, { rubber: false, holes: 7 });
  for (const x of [1.55, 0.5, -0.55, -1.6]) roadWheel(w, x, 0.93, 0.12, ty, 0.2);
  track(w, [[wheels[0], 0.27, 0.235], [wheels[7], 0.27, 0.235], [2.42, 0.72, 0.3], [-2.52, 0.58, 0.29]], ty, tw, 0.12, 0.025);
  if (w.fine) for (let i = 0; i < 4; i++) { const x = wheels[i * 2] + 0.25; w.add('gun', tube([[x, 0.92, 0.5], [x, 1.02, 0.5]], 0.11, 12), true).add('gun', slab([[x - 0.32, 0.24], [x - 0.24, 0.24], [x + 0.04, 0.5], [x - 0.04, 0.56]], 1.0, 1.06), true); }
  // The front: visor, machine gun in its ball, spare links, headlamp.
  w.add('paint', plates([[1.4, -1.3, 1.24], [1.44, -1.3, 1.24], [1.44, 1.3, 1.24], [1.4, 1.3, 1.24]], [[1.3, -1.3, 1.64], [1.34, -1.3, 1.64], [1.34, 1.3, 1.64], [1.3, 1.3, 1.64]]));
  w.add('gun', ball([1.4, -0.62, 1.43], [0.14, 0.16, 0.16], 14)).add('dark', tube([[1.5, -0.62, 1.43], [1.92, -0.62, 1.45]], 0.02, 6)).box('gun', [1.42, 0.62, 1.48], [0.09, 0.4, 0.13], 0.02);
  if (w.fine) {
    w.box('black', [1.47, 0.62, 1.47], [0.01, 0.26, 0.025], 0);
    for (let i = 0; i < 9; i++) w.add('track', turned(box([2.12, -0.62 + i * 0.155, 1.15], [0.3, 0.13, 0.05], 0.008), 'y', 0.2, [2.12, 0, 1.15]));
    for (const s of [1, -1]) { w.add('paint', turned(box([2.0, s * 0.58, 1.19], [0.5, 0.44, 0.04], 0.012), 'y', 0.15, [2, 0, 1.19])); w.add('track', tube(bent([[2.68, s * 0.68, 0.72], [2.84, s * 0.68, 0.74], [2.84, s * 0.68, 0.6], [2.68, s * 0.68, 0.62]], 8), 0.028, 6)); }
    for (const s of [1, -1]) { headlamp(w, [2.4, s * 1.18, 1.3], 0.085); w.bar('gun', [2.36, s * 1.18, 1.1], [2.36, s * 1.18, 1.26], 0.02); }
    // Tools on the mudguards.
    w.box('wood', [0.2, 1.36, 1.24], [1.1, 0.035, 0.035], 0.01).box('gun', [0.82, 1.36, 1.24], [0.2, 0.05, 0.18], 0.01).box('wood', [-1.2, 1.36, 1.24], [0.8, 0.04, 0.04], 0.01).box('gun', [-1.62, 1.36, 1.25], [0.24, 0.13, 0.03], 0.01);
    w.add('gun', lathe([[0, 0.09], [0.5, 0.09]], [-0.9, -1.33, 1.28], 'x', 12)).box('gun', [0.7, -1.33, 1.25], [0.5, 0.15, 0.14], 0.02);
    w.add('track', tube(bent([[1.0, -1.38, 1.2], [-0.2, -1.4, 1.22], [-1.6, -1.38, 1.2], [-2.4, -1.3, 1.2]], 16), 0.018, 6));
    // Air intakes and the engine's hatches.
    for (const s of [1, -1]) for (let i = 0; i < 7; i++) w.box('black', [-1.28 - i * 0.16, s * 1.2, 1.575 - i * 0.004], [0.06, 0.36, 0.03], 0);
    for (const s of [1, -1]) w.box('paint', [-1.8, s * 0.44, 1.565], [1.1, 0.78, 0.045], 0.015).bar('gun', [-1.5, s * 0.3, 1.61], [-1.5, s * 0.58, 1.61], 0.012);
    w.bar('dark', [-2.4, 1.36, 1.3], [-2.4, 1.36, 3.0], 0.007, false, 4);
  }
  // Silencer across the rear.
  w.add('track', lathe([[-0.62, 0], [-0.62, 0.16], [0.62, 0.16], [0.62, 0]], [-2.82, 0, 0.98], 'y', w.fine ? 20 : 8)).small('track', () => tube(bent([[-2.82, -0.66, 1.0], [-2.95, -0.7, 1.1], [-2.98, -0.7, 1.28]], 8), 0.045, 8));
  w.mount({ at: [-0.05, 0, 1.66], rest: 0, pin: [0.86, 0.36], arc: PI, high: 0.36, long: 3.4 }, () => {
    const ring = (z: number, k: number): P3[] => [[0.98, -0.62, z], [0.98, 0.62, z], [0.5, 1.02, z], [-0.62, 0.98, z], [-1.02, 0.62, z], [-1.02, -0.62, z], [-0.62, -0.98, z], [0.5, -1.02, z]].map(([x, y, h]): P3 => [x * k - (1 - k) * 0.1, y * k, h]);
    w.add('gun', lathe([[-0.04, 0.95], [0.03, 0.95]], [0, 0, 0], 'z', 24)).add('paint', plates(ring(0.02, 1), ring(0.68, 0.87))).add('paint', plates(ring(0.68, 0.87), ring(0.72, 0.8)));
    // Stowage behind, commander's cupola, hatches in the cheeks.
    w.add('paint', slab([[-1.62, 0.12], [-0.95, 0.1], [-0.9, 0.56], [-1.55, 0.52]], -0.72, 0.72, 0.03));
    w.add('paint', lathe([[0.66, 0.37], [0.92, 0.33], [0.95, 0.27], [0.96, 0]], [-0.42, 0, 0], 'z', w.fine ? 24 : 9));
    if (!w.fine) return;
    for (let i = 0; i < 5; i++) { const a = (i / 5) * PI * 2; w.add('black', turned(box([-0.42 + 0.345, 0, 0.8], [0.03, 0.2, 0.045], 0), 'z', a, [-0.42, 0, 0])); }
    for (const s of [1, -1]) {
      w.add('paint', turned(box([-0.05, s * 0.93, 0.36], [0.52, 0.03, 0.44], 0.01), 'x', s * 0.19, [0, s * 0.93, 0.36])).box('gun', [0.2, s * 0.97, 0.4], [0.05, 0.05, 0.1], 0.01).box('black', [0.52, s * 0.88, 0.44], [0.16, 0.05, 0.02], 0);
      for (let i = 0; i < 3; i++) w.add('gun', turned(lathe([[0, 0.045], [0.2, 0.045], [0.2, 0.036], [0.02, 0]], [0.62, s * (0.86 + i * 0.015), 0.3 + i * 0.1], 'x', 10), 'z', s * 0.5, [0.62, s * 0.88, 0]));
      w.bar('gun', [0.2, s * 0.62, 0.74], [0.2, s * 0.32, 0.74], 0.014);
    }
    w.box('paint', [0.3, -0.42, 0.72], [0.46, 0.4, 0.03], 0.012).box('red', [-1.61, 0, 0.32], [0.012, 0.3, 0.2], 0);
  }, () => {
    w.add('gun', slab([[-0.1, -0.24], [0.2, -0.24], [0.26, -0.12], [0.26, 0.14], [0.18, 0.26], [-0.1, 0.26]], -0.46, 0.46, 0.03));
    const n = w.fine ? 18 : 6;
    w.add('gun', lathe([[0.2, 0.17], [0.55, 0.15], [0.6, 0.085], [1.9, 0.075], [1.91, 0.064], [3.0, 0.058], [3.01, 0.1], [3.1, 0.12], [3.16, 0.12], [3.17, 0.075], [3.24, 0.075], [3.25, 0.12], [3.32, 0.12], [3.38, 0.09], [3.38, 0.04], [3.2, 0.037]], [0, 0, 0], 'x', n)).add('dark', tube([[0.22, -0.3, 0.02], [0.5, -0.3, 0.02]], 0.018, 6));
    w.small('black', () => lathe([[0, 0.035], [0.003, 0]], [3.0, 0, 0], 'x', 12));
  });
}
/** T-34 of the first years. */
function t34(w: Works): void {
  const ty = 1.25, tw = 0.5, wheels = [-1.98, -1.02, -0.06, 0.92, 1.9];
  w.add('paint', slab([[-2.72, 0.75], [-2.4, 0.42], [2.4, 0.42], [2.72, 0.86], [1.5, 1.1], [-2.5, 1.1]], -0.98, 0.98));
  // Sloped all round, over the tracks.
  const low = 0.92, top = 1.58;
  w.add('paint', plates([[2.9, -0.98, 0.86], [2.9, 0.98, 0.86], [2.35, 1.5, low + 0.12], [-2.66, 1.5, low + 0.12], [-2.9, 0.98, 0.98], [-2.9, -0.98, 0.98], [-2.66, -1.5, low + 0.12], [2.35, -1.5, low + 0.12]], [[1.3, -0.92, top], [1.3, 0.92, top], [1.24, 1.02, top], [-1.9, 1.02, top - 0.02], [-2.05, 0.95, top - 0.04], [-2.05, -0.95, top - 0.04], [-1.9, -1.02, top - 0.02], [1.24, -1.02, top]]));
  w.add('paint', sheet([[2.98, 0.86], [2.8, 1.02], [2.4, 1.06], [-2.6, 1.06], [-2.9, 0.92]].map(([x, z]): P3[] => [[x, 0.96, z], [x, 1.5, z]])), true);
  for (const x of wheels) roadWheel(w, x, 0.45, 0.415, ty, 0.36, { holes: 10 });
  roadWheel(w, 2.62, 0.64, 0.25, ty, 0.3, { rubber: false, holes: 6 });
  roadWheel(w, -2.62, 0.68, 0.29, ty, 0.36, { rubber: false, teeth: 6 });
  track(w, [[wheels[0], 0.45, 0.415], [wheels[4], 0.45, 0.415], [2.62, 0.64, 0.25], [-2.62, 0.68, 0.29]], ty, tw, 0.17, 0.0);
  w.mount({ at: [0.5, 0, top], rest: 0, pin: [0.78, 0.36], arc: PI, high: 0.45, long: 2.6 }, () => {
    const ring = (z: number, k: number): P3[] => [[0.86, -0.4, z], [0.86, 0.4, z], [0.4, 0.86, z], [-0.5, 0.84, z], [-1.0, 0.5, z], [-1.0, -0.5, z], [-0.5, -0.84, z], [0.4, -0.86, z]].map(([x, y, h]): P3 => [x * k, y * k, h]);
    w.add('gun', lathe([[-0.05, 0.8], [0.04, 0.8]], [0, 0, 0], 'z', 24)).add('paint', plates(ring(0.03, 1), ring(0.6, 0.79))).add('paint', plates(ring(0.6, 0.79), ring(0.66, 0.66)));
    // The big hatch, ajar.
    w.add('paint', turned(box([-0.28, 0, 0.7], [0.72, 0.9, 0.05], 0.025), 'y', -0.05, [0.1, 0, 0.7]));
    if (!w.fine) return;
    w.add('gun', lathe([[0, 0.07], [0.16, 0.07], [0.2, 0.09], [0.24, 0.05], [0.24, 0]], [0.32, 0.36, 0.64], 'z', 14)).add('gun', lathe([[0, 0.1], [0.1, 0.1], [0.13, 0.05], [0.13, 0]], [0.32, -0.36, 0.64], 'z', 14)).box('white', [-0.2, 0.795, 0.33], [0.36, 0.012, 0.34], 0);
    for (const s of [1, -1]) w.add('gun', tube(bent([[0.35, s * 0.78, 0.36], [0.3, s * 0.86, 0.4], [-0.35, s * 0.84, 0.4], [-0.42, s * 0.76, 0.36]], 10), 0.014, 6)).box('black', [0.52, s * 0.66, 0.42], [0.14, 0.03, 0.02], 0);
    for (const s of [1, -1]) w.box('gun', [-0.62, s * 0.3, 0.7], [0.08, 0.14, 0.05], 0.01);
  }, () => {
    w.add('gun', slab([[-0.12, -0.22], [0.12, -0.26], [0.34, -0.14], [0.34, 0.16], [0.1, 0.24], [-0.12, 0.22]], -0.24, 0.24, 0.04));
    w.add('gun', lathe([[0.3, 0.15], [0.62, 0.13], [0.64, 0.075], [2.6, 0.058], [2.61, 0.066], [2.68, 0.066], [2.68, 0.038], [2.5, 0.036]], [0, 0, 0.02], 'x', w.fine ? 18 : 6)).add('dark', tube([[0.3, -0.18, 0], [0.55, -0.18, 0]], 0.018, 6));
  });
  if (!w.fine) return;
  // Driver's hatch on the slope, the machine gun's ball, lamp, hooks; handrails, fuel drums, mesh and exhausts behind.
  const slope = Math.atan2(top - 0.86, 1.3 - 2.9), lay = (g: Parameters<typeof turned>[0], x: number) => turned(g, 'y', -(slope - PI), [x, 0, 0.86 + ((2.9 - x) / 1.6) * 0.72]);
  const zAt = (x: number) => 0.86 + ((2.9 - x) / 1.6) * 0.72;
  w.add('paint', lay(box([1.72, 0.42, zAt(1.72) + 0.03], [0.68, 0.62, 0.07], 0.03), 1.72));
  for (const s of [1, -1]) w.add('gun', lay(box([1.62, 0.42 + s * 0.17, zAt(1.62) + 0.09], [0.12, 0.14, 0.08], 0.02), 1.62));
  w.add('gun', ball([1.86, -0.42, zAt(1.86) + 0.02], [0.2, 0.22, 0.17], 16)).add('dark', tube([[1.95, -0.42, zAt(1.86) + 0.08], [2.3, -0.42, zAt(1.86) + 0.1]], 0.022, 6));
  headlamp(w, [2.2, 0.98, zAt(2.0) + 0.02], 0.09);
  for (const s of [1, -1]) {
    w.add('track', tube(bent([[2.72, s * 0.62, 0.95], [2.96, s * 0.62, 0.98], [2.98, s * 0.62, 0.82], [2.82, s * 0.62, 0.8]], 8), 0.03, 6));
    w.add('gun', tube(bent([[0.0, s * 1.24, 1.32], [-0.04, s * 1.32, 1.38], [-1.0, s * 1.32, 1.38], [-1.04, s * 1.24, 1.32]], 10), 0.014, 6));
    for (const x of [-1.5, -0.42]) { w.placed([x, s * 1.3, 1.24], 0, () => w.add('paint', lathe([[-0.44, 0], [-0.44, 0.17], [-0.42, 0.185], [0.42, 0.185], [0.44, 0.17], [0.44, 0]], [0, 0, 0], 'x', 20))); for (const u of [-0.25, 0.25]) w.add('gun', lathe([[-0.02, 0.192], [0.02, 0.192]], [x + u, s * 1.3, 1.24], 'x', 20)); }
    w.add('track', tube(bent([[-2.5, s * 0.55, 1.3], [-2.74, s * 0.55, 1.28], [-2.88, s * 0.55, 1.16]], 8), 0.075, 10));
  }
  for (let i = 0; i < 12; i++) w.box('black', [-1.0 - i * 0.075, 0, top + 0.012], [0.035, 1.3, 0.03], 0);
  w.box('paint', [-0.75, 0, top + 0.02], [0.4, 1.5, 0.05], 0.015);
  for (let i = 0; i < 5; i++) w.add('track', lay(box([2.36, -0.42 + i * 0.21, zAt(2.36) + 0.03], [0.17, 0.19, 0.05], 0.008), 2.36));
  w.add('canvas', turned(lathe([[-0.5, 0], [-0.5, 0.12], [0.5, 0.13], [0.5, 0]], [-2.35, 0, 1.52], 'y', 12), 'x', 0));
}

// ---------- Guns ----------
/** An 88 mm gun against aircraft, on its cross, in a ring of sandbags. */
function gun(w: Works): void {
  ringOfBags(w, 3.05, 4, 0.36, PI * 2 - 0.36);
  w.add('earth', lathe([[-2.2, 4.9], [0.0, 4.15], [0.12, 3.95], [0.3, 3.72], [0.3, 3.5], [0.03, 3.3], [0.03, 0]], [0, 0, -0.02], 'z', w.fine ? 40 : 14));
  // The cross it stands on, with jacks at the ends.
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    w.placed([0, 0, 0], Math.atan2(y, x), () => {
      w.add('paint', slab([[0.3, 0.2], [2.35, 0.16], [2.35, 0.32], [0.3, 0.5]], -0.13, 0.13));
      w.add('gun', lathe([[0.03, 0.24], [0.06, 0.24], [0.08, 0.07], [0.55, 0.055], [0.58, 0.02]], [2.25, 0, 0], 'z', w.fine ? 16 : 6));
      if (w.fine) w.bar('gun', [2.25, -0.14, 0.5], [2.25, 0.14, 0.5], 0.014).bar('track', [1.4, 0.18, 0.0], [1.4, 0.2, 0.6], 0.018);
    });
  }
  w.add('paint', lathe([[0.18, 0.62], [0.5, 0.56], [0.56, 0.4], [1.0, 0.3], [1.04, 0.42], [1.12, 0.42]], [0, 0, 0], 'z', w.fine ? 28 : 10));
  w.mount({ at: [0, 0, 1.12], rest: 0, pin: [-0.32, 0.62], arc: PI, high: 1.45, long: 4.4, idle: 0.75 }, () => {
    w.add('gun', lathe([[0, 0.46], [0.08, 0.46], [0.1, 0]], [0, 0, 0], 'z', 20));
    for (const s of [1, -1]) {
      w.add('paint', slab([[-0.62, 0.06], [0.42, 0.06], [-0.1, 0.78], [-0.5, 0.78]], s * 0.3 - 0.04, s * 0.3 + 0.04, 0.012)).add('gun', lathe([[-0.05, 0.12], [0.05, 0.12], [0.06, 0]], [-0.32, s * 0.36, 0.62], 'y', 14));
      // Balancing springs, sloping forward.
      w.add('gun', tube([[-0.1, s * 0.2, 0.3], [0.85, s * 0.2, 0.42]], 0.085, w.fine ? 12 : 5));
      // The shield: a front that leans back and wings folded round the crew.
      const f = (y: number, z: number, back = 0): P3 => [0.92 - 0.26 * (z + 0.1) - back, s * y, z - 0.1];
      w.add('paint', sheet([[f(0.2, 0.1), f(0.2, 1.4)], [f(0.86, 0.0), f(0.78, 1.4)], [f(1.2, 0.02, 0.36), f(1.02, 1.25, 0.3)]], [0, 0, 0.6]));
      if (w.fine) {
        w.bar('paint', [0.6, s * 0.6, 0.5], [0.1, s * 0.3, 0.2], 0.022).bar('paint', [0.55, s * 0.6, 1.1], [-0.05, s * 0.32, 0.6], 0.018);
        // Seats, handwheels and the dials that are fed by wire.
        w.bar('gun', [-0.3, s * 0.35, 0.1], [-0.72, s * 0.78, -0.12], 0.025).add('dark', lathe([[0, 0.17], [0.04, 0.18], [0.06, 0.1], [0.06, 0]], [-0.76, s * 0.82, -0.12], 'z', 14)).add('gun', tube(Array.from({ length: 18 }, (_, i): P3 => { const a = (i / 18) * PI * 2; return [-0.3 + 0.17 * Math.cos(a), s * 0.62, 0.42 + 0.17 * Math.sin(a)]; }), 0.012, 5, true)).bar('gun', [-0.3, s * 0.34, 0.42], [-0.3, s * 0.62, 0.42], 0.018);
        w.add('gun', lathe([[-0.05, 0.14], [0.05, 0.14], [0.05, 0]], [0.12, s * 0.42, 0.62], 'y', 16)).add('white', lathe([[0, 0.11], [0.003, 0]].map(([a, b]): P2 => [a * s, b]), [0.12, s * 0.473, 0.62], 'y', 16));
      }
    }
    w.box('paint', [0.78, 0, 0.2], [0.03, 0.44, 0.3], 0.005).box('paint', [0.46, 0, 1.28], [0.03, 0.44, 0.12], 0.005);
  }, () => {
    const n = w.fine ? 20 : 7;
    // Barrel in steps, the breech, and the recoil cylinders over and under it.
    w.add('gun', lathe([[-0.6, 0.0], [-0.6, 0.13], [0.35, 0.135], [0.4, 0.115], [1.9, 0.105], [1.92, 0.085], [3.3, 0.07], [3.32, 0.062], [4.46, 0.056], [4.47, 0.066], [4.56, 0.066], [4.56, 0.044], [4.4, 0.042]], [0, 0, 0], 'x', n));
    w.box('gun', [-0.72, 0, 0], [0.42, 0.36, 0.4], 0.03).add('paint', tube([[-0.5, 0, 0.23], [1.35, 0, 0.23]], 0.085, w.fine ? 14 : 5)).add('paint', slab([[-0.4, -0.28], [1.5, -0.2], [1.5, -0.09], [-0.4, -0.09]], -0.13, 0.13, 0.02));
    if (!w.fine) return;
    w.add('black', lathe([[0, 0.041], [0.003, 0]], [4.42, 0, 0], 'x', 12)).box('track', [-0.74, 0.02, 0.0], [0.2, 0.42, 0.22], 0.02).add('gun', tube([[1.35, 0, 0.23], [1.7, 0, 0.18]], 0.03, 8)).box('gun', [-0.95, 0.26, -0.05], [0.7, 0.05, 0.12], 0.015).box('gun', [-1.05, 0, -0.2], [0.8, 0.22, 0.03], 0.01);
    w.box('gun', [0, 0.24, 0.16], [0.3, 0.12, 0.14], 0.02).add('glass', lathe([[0, 0.03], [0.005, 0]], [0.155, 0.24, 0.16], 'x', 10));
    // White rings: what it has shot down.
    for (let i = 0; i < 4; i++) w.add('white', lathe([[0, 0.092 - i * 0.0006], [0.035, 0.0915 - i * 0.0006]], [2.05 + i * 0.09, 0, 0], 'x', 20));
  });
  // Baskets and boxes of shells against the wall, and spent cases.
  if (!w.fine) return;
  const roll = dice(11);
  for (const [a, t] of [[1.9, 0.3], [2.35, 0.9], [-2.2, -0.6]]) crate(w, [Math.cos(a) * 2.45, Math.sin(a) * 2.45, 0.02], [1.05, 0.42, 0.3], t + a);
  crate(w, [Math.cos(1.95) * 2.45, Math.sin(1.95) * 2.45, 0.34], [1.05, 0.42, 0.3], 2.4);
  const shell = (at: P3, turn: number, full: boolean) => w.placed(at, turn, () => { w.add('brass', lathe([[0, 0], [0, 0.056], [0.02, 0.056], [0.03, 0.051], [0.48, 0.046], [0.54, 0.044], [0.54, 0.04]], [0, 0, 0.056], 'x', 12)); if (full) w.add('track', lathe([[0.54, 0.044], [0.72, 0.042], [0.84, 0.026], [0.92, 0]], [0, 0, 0.056], 'x', 12)); });
  for (let i = 0; i < 6; i++) shell([-1.75 + 0.02 * i, 1.35 + i * 0.12, 0.02 + (i > 3 ? 0.1 : 0)], 0.6, true);
  for (let i = 0; i < 9; i++) { const a = PI + (roll() - 0.5) * 2, r = 1.2 + roll() * 1.1; shell([Math.cos(a) * r, Math.sin(a) * r, 0.02], roll() * 6, false); }
}

/** Six rockets on a ramp that turns, with the hut of those who guide them. */
function rockets(w: Works): void {
  for (const s of [1, -1]) wallOfBags(w, [-3.2, s * 2.35], [2.6, s * 2.35], 4, s + 5);
  wallOfBags(w, [-3.4, 2.2], [-3.4, 0.5], 4, 9);
  w.add('earth', slab([[-4.3, -2], [3.6, -2], [3.2, 0.03], [-3.9, 0.03]], -2.95, 2.95, 0.05)).box('concrete', [0, 0, 0.0], [4.6, 3.4, 0.2], 0.03).add('gun', lathe([[0.1, 1.05], [0.22, 1.05], [0.26, 0.8], [0.4, 0.75]], [0, 0, 0], 'z', w.fine ? 32 : 12));
  if (w.fine) for (let i = 0; i < 16; i++) { const a = (i / 16) * PI * 2; w.add('gun', lathe([[0, 0.035], [0.04, 0.035], [0.04, 0]], [Math.cos(a) * 0.96, Math.sin(a) * 0.96, 0.22], 'z', 6)); }
  w.mount({ at: [0, 0, 0.4], rest: 0, pin: [-0.9, 0.62], arc: PI, high: 1.25, long: 3, idle: 0.6 }, () => {
    w.add('paint', slab([[-1.35, 0], [1.15, 0], [1.15, 0.16], [-0.6, 0.2], [-0.78, 0.72], [-1.02, 0.72], [-1.35, 0.2]], -0.62, -0.5)).add('paint', slab([[-1.35, 0], [1.15, 0], [1.15, 0.16], [-0.6, 0.2], [-0.78, 0.72], [-1.02, 0.72], [-1.35, 0.2]], 0.5, 0.62));
    w.box('paint', [0, 0, 0.06], [2.4, 1.1, 0.08], 0.01).bar('gun', [-0.9, -0.66, 0.62], [-0.9, 0.66, 0.62], 0.07, false, 12);
    // The ram that raises it, motors and a case of relays.
    w.add('gun', tube([[0.85, 0, 0.12], [0.3, 0, 0.62]], 0.09, w.fine ? 12 : 5)).box('paint', [-1.1, 0.95, 0.2], [0.7, 0.42, 0.5], 0.03);
    if (w.fine) { w.box('gun', [-0.2, -0.86, 0.12], [0.5, 0.34, 0.3], 0.03).add('gun', lathe([[0, 0.13], [0.36, 0.13], [0.38, 0]], [0.05, -0.86, 0.14], 'x', 14)); for (let i = 0; i < 3; i++) w.add('dark', tube(bent([[-1.3, 0.9 + i * 0.06, 0.1], [-1.7, 0.7 + i * 0.1, -0.34], [-2.4, 0.9 + i * 0.12, -0.38], [-3.1, 0.6 + i * 0.1, -0.38]], 14), 0.018, 5)); }
  }, () => {
    // Two girders with their lattice, and three pairs of rails.
    for (const s of [1, -1]) {
      for (const z of [-0.02, 0.24]) w.box('paint', [1.15, s * 0.5, z], [4.3, 0.08, 0.07], 0.008);
      if (w.fine) for (let i = 0; i < 10; i++) w.bar('paint', [-0.95 + i * 0.42, s * 0.5, i % 2 ? 0.24 : -0.02], [-0.53 + i * 0.42, s * 0.5, i % 2 ? -0.02 : 0.24], 0.016, false, 4);
    }
    for (const x of [-0.9, 0.5, 1.9, 3.2]) w.box('paint', [x, 0, 0.29], [0.1, 1.75, 0.07], 0.01);
    for (const y of [-0.62, 0, 0.62]) {
      for (const z of [0.36, 0.98]) w.box('gun', [1.2, y, z], [4.2, 0.07, 0.07], 0.008);
      for (const x of [-0.8, 1.2, 3.1]) w.box('gun', [x, y - 0.27, 0.66], [0.06, 0.05, 0.68], 0.005).box('gun', [x, y - 0.13, 0.98], [0.06, 0.3, 0.05], 0.005);
      for (const z of [0.6, 1.22]) missile(w, [1.25, y, z]);
    }
  });
  if (!w.fine) return;
  crate(w, [-2.6, 1.2, 0.02], [0.9, 0.6, 0.5], 0.2); crate(w, [-2.5, -1.5, 0.02], [1.1, 0.7, 0.55], -0.1); drum(w, [2.2, 1.6, 0.0], 'red'); drum(w, [2.55, 1.05, 0.0]);
}
/** 3.4 m long, with four wings and four fins, about its middle. */
function missile(w: Works, at: P3): void {
  const n = w.fine ? 20 : 7, r = 0.15;
  w.add('white', lathe([[-1.55, r * 0.72], [-1.3, r], [0.95, r]], at, 'x', n)).add('red', lathe([[0.95, r], [1.02, r]], at, 'x', n)).add('white', lathe([[1.02, r], [1.3, r * 0.86], [1.56, r * 0.5], [1.7, 0.012]], at, 'x', n)).add('black', lathe([[-1.55, r * 0.72], [-1.4, r * 0.4], [-1.4, 0]], at, 'x', n));
  const fin = (x: number, l: number, high: number, m: 'red' | 'white', k: number) => {
    const g = slab([[x - l / 2, r * 0.9], [x + l / 2, r * 0.9], [x + l * 0.02, r + high], [x - l / 2, r + high]], -0.008, 0.008, 0.002);
    w.add(m, turned(g, 'x', PI / 4 + (k * PI) / 2).translate(...at));
  };
  for (let k = 0; k < 4; k++) { fin(-1.2, 0.5, 0.17, 'red', k); if (w.fine) fin(0.25, 0.34, 0.13, 'white', k); }
  if (w.fine) { w.add('red', lathe([[-0.7, r + 0.001], [-0.62, r + 0.001]], at, 'x', n)); w.add('dark', tube([[at[0] - 1.1, at[1], at[2] + r], [at[0] + 0.7, at[1], at[2] + r]], 0.012, 5)); }
}

// ---------- Stores ----------
/** A tank for fuel with its stair, its pipes and the wall that holds what may leak. */
export function fuelTank(w: Works, r = 5, high = 6.2): void {
  const n = w.fine ? 56 : 20;
  w.add('concrete', lathe([[-5, r + 0.7], [0.12, r + 0.7], [0.22, r + 0.55], [0.22, 0]], [0, 0, 0], 'z', n));
  w.add('white', lathe([[0.2, r], [high * 0.66, r]], [0, 0, 0], 'z', n)).add('red', lathe([[high * 0.66, r + 0.004], [high * 0.8, r + 0.004]], [0, 0, 0], 'z', n)).add('white', lathe([[high * 0.8, r], [high, r], [high + 0.05, r + 0.07], [high + 0.12, r + 0.07], [high + 0.12, r - 0.04]], [0, 0, 0], 'z', n));
  w.add('white', lathe([[high + 0.1, r - 0.02], [high + 0.62, r * 0.4], [high + 0.72, 0.5], [high + 0.74, 0]], [0, 0, 0], 'z', n));
  if (!w.fine) return;
  // Strakes, one over the other, with their rivets.
  const course = (high * 0.66) / 3;
  for (let i = 1; i < 3; i++) w.add('white', lathe([[-0.035, r + 0.002], [-0.03, r + 0.014], [0.03, r + 0.014], [0.035, r + 0.002]], [0, 0, course * i], 'z', n));
  for (let k = 0; k < 3; k++) for (let i = 0; i < 10; i++) { const a = ((i + 0.5 * (k % 2)) / 10) * PI * 2; w.add('white', turned(box([r + 0.006, 0, course * (k + 0.5) + (k ? 0 : 0.1)], [0.016, 0.07, course - 0.1 - (k ? 0 : 0.2)], 0), 'z', a)); }
  // The stair winds round it, with its rail; a platform at the top.
  const steps = Math.round(high / 0.24), a0 = -0.5, turn = (steps * 0.27) / (r + 0.4), out = r + 0.42;
  const on = (k: number, d: number, up: number): P3 => { const a = a0 + (turn * k) / steps; return [Math.cos(a) * d, Math.sin(a) * d, 0.25 + (high * k) / steps + up]; };
  for (let k = 0; k <= steps; k++) {
    const [x, y, z] = on(k, out, 0);
    w.add('gun', turned(box([out, 0, z], [0.72, 0.24, 0.03], 0), 'z', Math.atan2(y, x)));
    if (k % 3 === 0) w.bar('gun', on(k, out + 0.34, 0), on(k, out + 0.34, 1), 0.017, false, 5);
  }
  for (const [d, up, thick] of [[out + 0.35, 0.02, 0.05], [out + 0.34, 0.5, 0.016], [out + 0.34, 1, 0.022], [r + 0.08, 0.02, 0.04]] as const) w.add('gun', tube(Array.from({ length: 33 }, (_, i) => on((steps * i) / 32, d, up)), thick, 6));
  railing(w, Array.from({ length: 28 }, (_, i): P3 => { const a = (i / 28) * PI * 2; return [Math.cos(a) * (r - 0.05), Math.sin(a) * (r - 0.05), high + 0.12]; }), 'gun', 0.95, 1.2, true);
  // Manhole, vent, and the pipes with their valves.
  w.placed([0, 0, 0], 2.4, () => { w.add('gun', lathe([[0, 0.42], [0.1, 0.42], [0.12, 0.36], [0.12, 0]], [r - 0.01, 0, 1.0], 'x', 20)); for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2; w.add('gun', box([r + 0.12, Math.cos(a) * 0.38, 1 + Math.sin(a) * 0.38], [0.04, 0.045, 0.045], 0)); } });
  w.add('gun', lathe([[0, 0.16], [0.35, 0.16], [0.36, 0.3], [0.5, 0.24], [0.56, 0]], [0.9, 0, high + 0.64], 'z', 14));
  w.placed([0, 0, 0], 0.7, () => {
    for (const y of [-0.45, 0.45]) {
      w.add('gun', tube(bent([[r - 0.1, y, 0.75], [r + 0.6, y, 0.75], [r + 0.95, y, 0.62], [r + 1.0, y, 0.1], [r + 1.0, y, -0.6]], 14), 0.11, 12));
      w.add('gun', lathe([[-0.05, 0.19], [0.05, 0.19]], [r + 0.12, y, 0.75], 'x', 16)).add('red', box([r + 0.42, y, 0.78], [0.3, 0.26, 0.32], 0.05)).bar('gun', [r + 0.42, y, 0.9], [r + 0.42, y, 1.25], 0.02).add('red', tube(Array.from({ length: 16 }, (_, i): P3 => { const a = (i / 16) * PI * 2; return [r + 0.42 + 0.17 * Math.cos(a), y + 0.17 * Math.sin(a), 1.25]; }), 0.016, 5, true)).bar('red', [r + 0.25, y, 1.25], [r + 0.59, y, 1.25], 0.012);
    }
  });
}

/** An arched shed of corrugated iron, looking along +x; its floor is at z = 0. */
export function shed(w: Works, L: number, R: number, high: number, open: number): void {
  const n = w.fine ? 40 : 16, thick = 0.12, arch = (r: number): [number, number, number, number, number] => [0, r, 0, high - (R - r), 2.15], at = (x: number, r: number) => { const a = arch(r); a[0] = x; return a; };
  w.add('concrete', slab([[-L / 2 - 1, -6], [L / 2 + 7, -6], [L / 2 + 7, 0.02], [-L / 2 - 1, 0.02]], -R - 1.2, R + 1.2, 0.03));
  w.add('sheet', vault([at(-L / 2, R), at(L / 2, R)], n)).add('sheet', vault([at(-L / 2, R - thick), at(L / 2, R - thick)], n));
  // The wall at the back, and what is over the doors.
  w.add('sheet', gable(-L / 2 + 0.05, R - 0.05, 0, high - 0.05, 2.15, n));
  const door = high * 0.66, half = R * 0.84;
  const curve = (y: number) => high * (1 - (Math.abs(y) / R) ** 2.15) ** (1 / 2.15);
  const top: P3[][] = Array.from({ length: n + 1 }, (_, i) => { const y = -R + 0.06 + ((2 * R - 0.12) * i) / n; return [[L / 2, y, Math.min(Math.abs(y) > half ? 0 : door, curve(y))], [L / 2, y, curve(y)]]; });
  w.add('sheet', sheet(top, [0, 0, 0]));
  // Ribs inside and rafters at the front.
  const ribs = Math.round(L / 4.2);
  for (let i = 0; i <= ribs; i++) { const x = -L / 2 + 0.2 + ((L - 0.4) * i) / ribs; w.add('gun', tube(Array.from({ length: (w.fine ? 28 : 10) + 1 }, (_, k): P3 => { const a = (k / (w.fine ? 28 : 10)) * PI, c = Math.cos(a), s = Math.sin(a), q = 2 / 2.15; return [x, (R - 0.28) * Math.sign(c) * Math.abs(c) ** q, (high - 0.28) * Math.abs(s) ** q]; }), 0.1, w.fine ? 6 : 3)); }
  for (const x of [L / 2 + 0.05, -L / 2 - 0.05]) w.add('paint', tube(Array.from({ length: 33 }, (_, k): P3 => { const a = (k / 32) * PI, c = Math.cos(a), s = Math.sin(a), q = 2 / 2.15; return [x, R * Math.sign(c) * Math.abs(c) ** q, high * Math.abs(s) ** q]; }), 0.14, w.fine ? 6 : 3));
  // Doors that slide: leaves of boards on a frame, each with a window; `open` = share of the opening.
  const leaves = 6, wide = (2 * half) / leaves;
  w.box('gun', [L / 2 + 0.12, 0, door + 0.06], [0.3, 2 * half + 0.6, 0.16], 0.01).box('gun', [L / 2 + 0.2, 0, 0.03], [0.4, 2 * half + 0.6, 0.05], 0);
  for (let i = 0; i < leaves; i++) {
    const s = i < leaves / 2 ? -1 : 1, k = s < 0 ? i : leaves - 1 - i, shut = -half + wide * (i + 0.5), y = shut + (s * (half - wide * 0.5) - shut) * open, x = L / 2 + 0.12 + 0.09 * (k - 1);
    w.box('paint', [x, y, door / 2 + 0.05], [0.07, wide - 0.03, door], 0.01);
    if (!w.fine) continue;
    for (const z of [0.35, door * 0.52, door - 0.2]) w.box('paint', [x + 0.045, y, z], [0.04, wide - 0.06, 0.14], 0.008);
    for (const u of [-1, 1]) w.box('paint', [x + 0.045, y + u * (wide / 2 - 0.1), door / 2], [0.04, 0.12, door - 0.1], 0.008);
    w.box('glass', [x + 0.03, y, door * 0.76], [0.06, wide * 0.6, door * 0.24], 0);
    for (const u of [-0.1, 0.1]) w.box('paint', [x + 0.065, y + wide * u, door * 0.76], [0.02, 0.035, door * 0.24], 0);
  }
  if (!w.fine) return;
  // Skylights, a row of windows behind, a wind sock over the ridge.
  for (const s of [1, -1]) for (let i = 1; i < ribs; i += 2) { const x = -L / 2 + (L * (i + 0.5)) / ribs, a = 0.62, q = 2 / 2.15, y = s * (R + 0.02) * Math.sin(a) ** q, z = (high + 0.02) * Math.cos(a) ** q; w.add('glass', turned(box([x, y, z], [2.4, 1.3, 0.05], 0), 'x', -s * a, [x, y, z])).add('gun', turned(box([x, y, z + 0.01], [2.56, 0.07, 0.09], 0), 'x', -s * a, [x, y, z])); }
  w.bar('gun', [L / 2 - 1, 0, high], [L / 2 - 1, 0, high + 2.6], 0.03).add('white', lathe([[0, 0.24], [0.5, 0.22], [1.0, 0.18], [1.6, 0.12]], [L / 2 - 2.65, 0, high + 2.5], 'x', 12)).add('red', lathe([[0.5, 0.222], [1.0, 0.182]], [L / 2 - 2.65, 0, high + 2.5], 'x', 12));
}
/** A fighter's nose, as it is seen from outside the door. */
function nose(w: Works, x: number): void {
  const z = 1.75;
  w.add('paint', lathe([[-6, 0.1], [-3.5, 0.5], [-1, 0.62], [0.2, 0.6], [0.24, 0.5]], [x, 0, z], 'x', w.fine ? 28 : 10)).add('dark', lathe([[0.22, 0.5], [0.05, 0.4], [0.05, 0]], [x, 0, z], 'x', w.fine ? 28 : 10)).add('red', lathe([[0.1, 0.2], [0.3, 0.19], [0.5, 0.12], [0.6, 0]], [x, 0, z], 'x', w.fine ? 20 : 8));
  w.add('paint', slab([[x - 2.7, z - 0.32], [x - 1.0, z - 0.42], [x - 0.86, z - 0.36], [x - 1.0, z - 0.28]], -5, 5, 0.03)).add('paint', slab([[x - 5.9, z], [x - 5.0, z], [x - 5.5, z + 1.25], [x - 5.95, z + 1.25]], -0.05, 0.05, 0.01));
  for (const s of [1, -1]) { w.bar('gun', [x - 1.2, s * 1.1, z - 0.4], [x - 0.8, s * 1.25, 0.35], 0.05); w.add('dark', lathe([[-0.08, 0], [-0.08, 0.27], [-0.05, 0.33], [0.05, 0.33], [0.08, 0.27], [0.08, 0]], [x - 0.75, s * 1.3, 0.35], 'y', w.fine ? 20 : 8)); w.add('wood', turned(slab([[-0.03, 0.15], [0.03, 0.15], [0.05, 0.9], [0.0, 1.45], [-0.05, 0.9]], -0.02, 0.02, 0.005), 'x', s > 0 ? 0.35 : PI + 0.35).translate(x + 0.34, 0, z)); }
  if (w.fine) for (let i = 0; i < 9; i++) { const a = (i / 9) * PI * 2; w.add('gun', lathe([[0, 0.1], [0.24, 0.1], [0.24, 0]], [x - 0.02, Math.cos(a) * 0.34, z + Math.sin(a) * 0.34], 'x', 9)); }
}
function hangar(w: Works): void {
  w.placed([0, 0, 0.42], 0, () => {
    shed(w, 34, 11.5, 9.4, 0.78);
    nose(w, 13.4);
    if (!w.fine) return;
    // What a workshop has about it.
    for (const [x, y, t] of [[11.5, 6.5, 0.1], [11.3, 7.6, 0.2], [10.3, 7.0, -0.1]]) crate(w, [x, y, 0.02], [1.0, 0.8, 0.7], t);
    crate(w, [11.3, 7.0, 0.74], [0.9, 0.7, 0.5], 0.4);
    for (const [x, y] of [[19.0, 9.6], [19.6, 9.3], [19.2, 10.2], [20.1, 10.0]]) drum(w, [x, y, 0.02], x > 19.5 ? 'red' : 'paint');
    ladder(w, [12.2, 2.6, 0.02], [12.2, 1.2, 1.9], 0.6, [1, 0], 'wood');
    w.box('wood', [6, -8, 0.85], [6, 0.9, 0.08], 0.01); for (const x of [3.2, 6, 8.8]) w.box('wood', [x, -8, 0.42], [0.1, 0.8, 0.84], 0.01);
  });
}
export const GEAR: GearModel[] = [
  { id: 'truck', coats: [GREY, GREEN], build: truck },
  { id: 'flak', coats: [SAND, OLIVE], build: flakLorry },
  { id: 'panzer', coats: [SAND, OLIVE], build: panzer },
  { id: 't34', coats: [GREY, GREEN], build: t34 },
  { id: 'gun', coats: [{ ...SAND, mud: 0 }, { ...OLIVE, mud: 0 }], build: gun },
  { id: 'rockets', coats: [{ ...GREY, mud: 0.3 }, { ...GREEN, mud: 0.3 }], build: rockets },
  { id: 'fuel', coats: [{ paint: '#54585a', mud: 0.7 }, { paint: '#4b5434', mud: 0.7 }], build: (w) => fuelTank(w) },
  { id: 'hangar', coats: [{ paint: '#5f6b5a', mud: 0.8 }, { paint: '#4f6474', mud: 0.8 }], build: hangar },
  { id: 'camp', coats: [GREEN, GREEN], build: camp },
  { id: 'hangars', coats: [{ paint: '#4f6474', mud: 0 }, { paint: '#4f6474', mud: 0 }], build: hangars },
  { id: 'tower', coats: [{ paint: '#3f5a50', mud: 0 }, { paint: '#3f5a50', mud: 0 }], build: tower },
  { id: 'depot', coats: [GREEN, GREEN].map((c) => ({ ...c, mud: 0 })) as [Coat, Coat], build: depot },
  { id: 'radar', coats: [{ paint: '#5d6a63', mud: 0 }, { paint: '#5d6a63', mud: 0 }], build: radar },
];
