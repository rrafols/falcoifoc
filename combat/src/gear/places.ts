// What there is to defend on land: a camp, an airfield and a radar station. The ground under them is at z = 0 (camp) or z = 1, on deep footings.
import { bag, ball, bent, box, crate, dice, drum, jerrycan, ladder, lathe, railing, ringOfBags, sheet, slab, tube, turned, wallOfBags, windowIn, Works, type P2, type P3 } from './kit';
import { shed } from './models';

const PI = Math.PI;
/** A ridge tent for a squad, its door to −y: walls, a roof that sags between its poles, ropes and pegs. */
function tent(w: Works, at: P3, turn: number, long = 9, half = 2.9, open = true): void {
  w.placed(at, turn, () => {
    const n = w.fine ? 14 : 2, eave = 1.35, ridge = 3.3, L = long / 2;
    const section = (y: number, sag: number): P3[] => [[-half - 0.15, y, 0], [-half, y, eave], [-half * 0.5, y, (eave + ridge) / 2 - 0.16 - sag * 0.6], [0, y, ridge - sag], [half * 0.5, y, (eave + ridge) / 2 - 0.16 - sag * 0.6], [half, y, eave], [half + 0.15, y, 0]];
    const rows = Array.from({ length: n + 1 }, (_, i) => section(-L + (long * i) / n, 0.16 * Math.sin((i / n) * PI * 3) ** 2));
    const side = (a: number, b: number) => sheet(rows.map((r) => r.slice(a, b + 1)), [0, 0, 0.6]);
    for (let k = 0; k < 6; k += 1) w.add('canvas', side(k, k + 1));
    // Ends: closed behind; in front, two flaps tied back round a dark inside.
    const end = section(L, 0);
    w.add('canvas', sheet([end, end.map(([, y]): P3 => [0, y, 0])], [0, 0, 1]));
    const front = section(-L, 0), gap = open ? 0.75 : 0.08;
    for (const s of [1, -1]) {
      const half1 = (s < 0 ? front.slice(0, 4) : front.slice(3).reverse());
      w.add('canvas', sheet([half1, half1.map(([, y, z]): P3 => [s * (z > 2 ? 0.02 : gap), y - 0.02, Math.min(z, z > 2 ? z : z * 0.6)])], [0, 0, 1]));
      if (w.fine && open) w.add('canvas', tube(bent([[s * 0.1, -L - 0.05, 2.9], [s * 0.7, -L - 0.12, 1.7], [s * 0.85, -L - 0.12, 0.9], [s * 0.8, -L - 0.08, 0]], 10), [0.05, 0.06, 0.08, 0.1, 0.12, 0.13, 0.12, 0.09, 0.08, 0.1, 0.13], 7));
    }
    if (open) w.add('black', sheet([[[-1.0, -L + 0.5, 0], [-0.2, -L + 0.5, 2.9]], [[1.0, -L + 0.5, 0], [0.2, -L + 0.5, 2.9]]], [0, 0, 0]));
    if (!w.fine) return;
    for (const y of [-L, L]) w.bar('wood', [0, y, 0], [0, y, ridge + 0.22], 0.035);
    // Seams, and the ropes with their pegs.
    w.add('canvas', tube(rows.map((r) => [r[3][0], r[3][1], r[3][2] + 0.02]), 0.03, 5));
    for (let i = 0; i <= 5; i++) for (const s of [1, -1]) { const y = -L + 0.1 + ((long - 0.2) * i) / 5; w.bar('bags', [s * half, y, eave], [s * (half + 1.45), y, 0.06], 0.012, false, 4); w.bar('wood', [s * (half + 1.42), y, -0.1], [s * (half + 1.52), y, 0.2], 0.025, false, 4); }
    for (const s of [1, -1]) { w.bar('bags', [0, s * L, ridge + 0.1], [0, s * (L + 2.3), 0.05], 0.012, false, 4); w.bar('wood', [0, s * (L + 2.28), -0.1], [0, s * (L + 2.36), 0.2], 0.025, false, 4); }
    // Duckboards at the door.
    for (let i = 0; i < 5; i++) w.box('boards', [0, -L - 0.3 - i * 0.24, 0.05], [1.3, 0.18, 0.05], 0.005);
  });
}
/** A mast of angle iron in three faces, with its stays. */
function mast(w: Works, at: P3, high: number, half = 0.28): void {
  w.placed(at, 0, () => {
    const legs = [0, 1, 2].map((k): P2 => [Math.cos((k * 2 * PI) / 3) * half, Math.sin((k * 2 * PI) / 3) * half]);
    for (const [x, y] of legs) w.bar('gun', [x, y, -1], [x, y, high], 0.03, false, 5);
    if (w.fine) for (let z = 0; z < high - 0.4; z += 0.8) for (let k = 0; k < 3; k++) { const [a, b] = [legs[k], legs[(k + 1) % 3]]; w.bar('gun', [...a, z], [...b, z + 0.8], 0.012, false, 4); w.bar('gun', [...a, z + 0.8], [...b, z + 0.8], 0.012, false, 4); }
    for (const z of [high * 0.55, high * 0.92]) for (let k = 0; k < 3; k++) { const a = (k * 2 * PI) / 3; w.bar('dark', [Math.cos(a) * half, Math.sin(a) * half, z], [Math.cos(a) * high * 0.5, Math.sin(a) * high * 0.5, 0], 0.014, false, 3); }
    w.bar('gun', [0, 0, high], [0, 0, high + 3.2], 0.03, false, 5);
    if (w.fine) for (const z of [0.6, 1.4, 2.2]) w.bar('gun', [-0.9 + z * 0.2, 0, high + z], [0.9 - z * 0.2, 0, high + z], 0.012, false, 4);
    w.add('red', lathe([[0, 0.1], [0.2, 0.1], [0.24, 0]], [0, 0, high], 'z', w.fine ? 12 : 5));
  });
}
/** A vertical tank on its ring, some 3.8 m in radius, simpler than the big one. */
function smallTank(w: Works, x: number, y: number, r: number, high: number, turn: number): void {
  const n = w.fine ? 40 : 14;
  w.placed([x, y, 0], turn, () => {
    w.add('concrete', lathe([[-5, r + 0.3], [0.2, r + 0.3], [0.22, 0]], [0, 0, 0], 'z', n));
    w.add('white', lathe([[0.2, r], [high * 0.68, r]], [0, 0, 0], 'z', n)).add('red', lathe([[high * 0.68, r + 0.003], [high * 0.8, r + 0.003]], [0, 0, 0], 'z', n)).add('white', lathe([[high * 0.8, r], [high, r], [high + 0.04, r + 0.05], [high + 0.1, r + 0.05], [high + 0.1, r - 0.02], [high + 0.5, r * 0.4], [high + 0.6, 0]], [0, 0, 0], 'z', n));
    if (!w.fine) return;
    for (const z of [high * 0.24, high * 0.46]) w.add('white', lathe([[-0.03, r], [-0.03, r + 0.012], [0.03, r + 0.012], [0.03, r]], [0, 0, z], 'z', n));
    ladder(w, [r + 0.16, 0, 0.2], [r + 0.16, 0, high + 0.9], 0.45, [0, 1]);
    for (const z of [1.2, 3.2, 5.2]) if (z < high) for (const s of [1, -1]) w.bar('gun', [r, s * 0.22, z], [r + 0.16, s * 0.22, z], 0.015, false, 4);
    railing(w, Array.from({ length: 18 }, (_, i): P3 => { const a = (i / 18) * PI * 2; return [Math.cos(a) * (r - 0.05), Math.sin(a) * (r - 0.05), high + 0.1]; }), 'gun', 0.85, 1.4, true);
    w.add('gun', tube(bent([[0, r - 0.1, 0.7], [0, r + 0.5, 0.7], [0, r + 0.75, 0.5], [0, r + 0.78, 0], [0, r + 0.78, -0.4]], 10), 0.09, 10)).add('gun', lathe([[-0.04, 0.15], [0.04, 0.15]], [0, r + 0.1, 0.7], 'y', 14)).add('red', tube(Array.from({ length: 14 }, (_, i): P3 => { const a = (i / 14) * PI * 2; return [0.14 * Math.cos(a), r + 0.38 + 0.14 * Math.sin(a), 1.05]; }), 0.014, 5, true)).bar('gun', [0, r + 0.38, 0.7], [0, r + 0.38, 1.05], 0.018);
    w.add('gun', lathe([[0, 0.12], [0.3, 0.12], [0.32, 0.22], [0.42, 0.16], [0.45, 0]], [r * 0.3, 0, high + 0.42], 'z', 12));
  });
}
function stores(w: Works, x0: number, y0: number, columns: number, rows: number, z: number, seed: number): void {
  const roll = dice(seed);
  for (let i = 0; i < columns; i++) for (let j = 0; j < rows; j++) {
    const kind = roll(), x = x0 + i * 2.5 + (roll() - 0.5) * 0.4, y = y0 - j * 2.4 + (roll() - 0.5) * 0.4, t = (roll() - 0.5) * 0.3;
    if (kind < 0.62) {
      const l = 1.3 + roll() * 0.6, h = 0.8 + roll() * 0.4;
      crate(w, [x, y, z], [l, 1.1, h], t);
      if (roll() < 0.6) crate(w, [x + 0.1, y, z + h + 0.03], [l * 0.8, 0.95, h * 0.8], t + 0.12);
    } else if (kind < 0.86) for (let k = 0; k < 6; k++) drum(w, [x - 0.62 + (k % 3) * 0.62, y - 0.32 + Math.floor(k / 3) * 0.62, z], k % 4 === 1 ? 'red' : 'paint');
    else {
      // A heap under a tarpaulin.
      w.placed([x, y, z], t, () => w.add('canvas', ball([0, 0, 0], [1.25, 0.95, 1.15], w.fine ? 18 : 8)));
    }
  }
}

/** Tents, fuel, stores and a wireless mast. */
export function camp(w: Works): void {
  [-26, -15, -4].forEach((x, i) => { tent(w, [x, 10, 0], 0.03 * (i - 1), 10); tent(w, [x + 0.4, -8, 0], PI + 0.04 * (1 - i), 10, 2.9, i !== 1); });
  for (const x of [14, 24]) for (const y of [9, -2]) smallTank(w, x, y, 3.8, 6.5, x + y);
  stores(w, 8.6, -12.6, 6, 2, 0, 5);
  mast(w, [4, 0, 0], 20);
  // The wireless hut at its foot, a table under an awning, a kitchen with its chimney and a fire.
  w.placed([1.2, -1.2, 0], 0.2, () => {
    w.box('boards', [0, 0, 1.1], [2.6, 2.2, 2.2], 0.02).add('canvas', slab([[-1.5, 2.2], [1.5, 2.2], [1.5, 2.28], [0, 2.7], [-1.5, 2.28]], -1.3, 1.3));
    if (w.fine) { windowIn(w, [1.3, 0.3, 1.1], 0, 0.7, 0.6, { bars: [2, 2], sill: false }); w.box('wood', [-0.4, -1.12, 0.98], [0.85, 0.05, 1.9], 0.01); }
  });
  if (!w.fine) return;
  w.placed([-10, 1, 0], 0, () => {
    for (const [x, y] of [[-2, -1.5], [2, -1.5], [-2, 1.5], [2, 1.5]]) w.bar('wood', [x, y, 0], [x, y, 2.3 + (y > 0 ? 0.3 : 0)], 0.04);
    w.add('canvas', sheet(Array.from({ length: 9 }, (_, i) => Array.from({ length: 7 }, (_, j): P3 => { const u = i / 8, v = j / 6; return [-2.2 + 4.4 * u, -1.7 + 3.4 * v, 2.28 + 0.3 * v - 0.22 * Math.sin(u * PI) * Math.sin(v * PI)]; }))));
    w.box('boards', [0, 0, 0.78], [2.6, 0.9, 0.05]); for (const s of [1, -1]) { w.box('wood', [s, 0, 0.39], [0.08, 0.8, 0.78]); w.box('boards', [0, s * 0.85, 0.45], [2.4, 0.3, 0.05]); for (const x of [-0.9, 0.9]) w.box('wood', [x, s * 0.85, 0.22], [0.06, 0.26, 0.44]); }
  });
  w.placed([-18.5, 1.2, 0], 0.4, () => {
    w.box('track', [0, 0, 0.75], [1.5, 0.8, 0.7], 0.05).add('track', lathe([[1.1, 0.09], [2.6, 0.09], [2.62, 0.16], [2.7, 0.02]], [-0.5, 0, 0], 'z', 12));
    for (const x of [0, 0.5]) w.add('gun', lathe([[1.1, 0.2], [1.32, 0.21], [1.33, 0.05], [1.4, 0.03]], [x, 0, 0], 'z', 16));
    for (const s of [1, -1]) { w.add('wood', lathe([[-0.04, 0.4], [-0.04, 0.46], [0.04, 0.46], [0.04, 0.4]], [0, s * 0.55, 0.46], 'y', 24)); for (let k = 0; k < 4; k++) { const a = (k / 4) * PI; w.bar('wood', [Math.cos(a) * 0.42, s * 0.55, 0.46 + Math.sin(a) * 0.42], [-Math.cos(a) * 0.42, s * 0.55, 0.46 - Math.sin(a) * 0.42], 0.022, false, 5); } }
  });
  const roll = dice(3);
  for (let i = 0; i < 11; i++) { const a = (i / 11) * PI * 2; w.add('concrete', ball([-13.6 + Math.cos(a) * 0.7, 0.6 + Math.sin(a) * 0.7, 0.08], [0.2, 0.16, 0.14], 7)); if (i < 6) w.add('black', turned(tube([[-0.55, 0, 0.1], [0.5, 0, 0.22]], 0.06, 6), 'z', a * 1.4 + roll()).translate(-13.6, 0.6, 0)); }
  for (const [x, y] of [[-21, 3.5], [-9.8, 4], [-20.5, -2]]) { jerrycan(w, [x, y, 0], 0.4); jerrycan(w, [x + 0.3, y + 0.35, 0], 1); drum(w, [x + 0.9, y, 0]); }
  // Washing on a line.
  w.bar('wood', [-21.5, -1, 0], [-21.5, -1, 2.1], 0.04).bar('wood', [-15.5, -1.4, 0], [-15.5, -1.4, 2.1], 0.04).bar('bags', [-21.5, -1, 2.05], [-15.5, -1.4, 2.05], 0.01);
  for (let i = 0; i < 5; i++) { const x = -20.6 + i * 1.0; w.add(i % 2 ? 'white' : 'canvas', sheet([0, 0.25, 0.5, 0.75].map((u): P3[] => [[x + u, -1.06 - (x + 21.5) * 0.066, 2.04], [x + u, -1.02 - (x + 21.5) * 0.066 + 0.05 * Math.sin(u * 9 + i), 1.2 + 0.1 * (i % 3)]]))); }
  ringOfBags(w.placed([0, 0, 0], 0, () => undefined), 2.4, 3, PI * 0.8, PI * 1.7, 21);
}

/** Two arched hangars side by side. */
export function hangars(w: Works): void {
  for (const y of [-15, 15]) w.placed([0, y, 1], 0, () => shed(w, 34, 11, 11, y > 0 ? 0.55 : 0.12));
  w.add('concrete', slab([[17, 0.4], [30, -5], [30, 0.92], [17, 0.98]], -26, 26, 0.02));
  if (!w.fine) return;
  // Between them, what doesn't fit inside.
  w.placed([0, 0, 1], 0, () => {
    for (const [x, y, t] of [[14, 0.4, 0.1], [12.2, -0.6, 0.3], [10.6, 0.5, -0.1]]) crate(w, [x, y, 0], [1.5, 1.1, 0.95], t);
    for (let i = 0; i < 9; i++) drum(w, [7 - (i % 5) * 0.64, (i > 4 ? 0.62 : 0) - 0.4, 0], i % 4 === 2 ? 'red' : 'paint');
    // Trestles, a ladder on wheels, wheel chocks.
    for (const x of [1, 2.2]) for (const s of [1, -1]) w.bar('wood', [x, s * 0.5, 0], [x, 0, 1.1], 0.045); w.box('boards', [1.6, 0, 1.12], [1.8, 0.34, 0.07]);
    ladder(w, [20.5, 3, 0], [19.2, 3, 2.6], 0.6, [0, 1], 'wood'); w.bar('wood', [18.6, 2.75, 0], [19.2, 2.75, 2.6], 0.03).bar('wood', [18.6, 3.25, 0], [19.2, 3.25, 2.6], 0.03);
    for (const y of [-8, -7.6, 9]) w.add('red', slab([[24, 0], [24.4, 0], [24, 0.24]], y - 0.12, y + 0.12));
  });
}

/** The terminal of an airfield of the thirties: two floors, a round end, and a tower with a glass top. */
export function tower(w: Works): void {
  w.add('concrete', slab([[-15, -6], [15, -6], [15, 1], [-15, 1]], -9, 9, 0.05));
  w.placed([0, 0, 1], 0, () => {
    const X0 = -13, X1 = 3, W = 5.5, H = 7, n = w.fine ? 24 : 8;
    // The body, rounded at the far end.
    const round: P2[] = [[X1, W], ...Array.from({ length: n + 1 }, (_, i): P2 => { const a = PI / 2 + (i / n) * PI; return [X0 + W + Math.cos(a) * W, Math.sin(a) * W]; }), [X1, -W]];
    const band = (z0: number, z1: number, out: number, m: 'white' | 'paint' | 'concrete' | 'glass') => w.add(m, sheet(round.map(([x, y]): P3[] => { const c = X0 + W, r = x < c ? Math.hypot(x - c, y) : 0, k = x < c ? (r + out) / r : 1; return [[x < c ? c + (x - c) * k : x, y * (x < c ? k : (W + out) / W), z0], [x < c ? c + (x - c) * k : x, y * (x < c ? k : (W + out) / W), z1]]; }), [X0 + W, 0, 3]));
    band(-0.2, 0.6, 0.06, 'concrete'); band(0.6, H, 0, 'white'); band(H, H + 0.7, 0.12, 'white'); band(3.42, 3.62, 0.1, 'paint'); band(H - 0.1, H + 0.02, 0.3, 'paint');
    w.add('white', sheet([[[X1, -W, 0], [X1, -W, H + 0.7]], [[X1, W, 0], [X1, W, H + 0.7]]], [0, 0, 3]));
    w.add('concrete', turned(sheet([round.map(([x, y]): P3 => [x, y, H + 0.15]), round.map(([x]): P3 => [x, 0, H + 0.15])]), 'z', 0));
    // Windows: along both sides, and in a ribbon round the end.
    for (const s of [1, -1]) for (let i = 0; i < 4; i++) for (const z of [1.1, 4.4]) if (!(s < 0 && i === 2 && z < 2)) windowIn(w, [-6.2 + i * 2.45, s * W, z], s, 1.5, 1.7, { bars: [3, 3], frame: 'paint' });
    for (const z of [1.3, 4.5]) for (let i = 0; i < 5; i++) { const a = PI + (i - 2) * 0.5; w.placed([X0 + W, 0, 0], a, () => windowIn(w, [W + 0.02, 0, z], 0, 1.7, 1.4, { bars: [3, 2], frame: 'paint', sill: false })); }
    // Door with its canopy and steps.
    w.box('paint', [-1.3, -W - 0.03, 1.25], [1.8, 0.1, 2.5], 0.02).box('concrete', [-1.3, -W - 0.9, 2.95], [3.4, 1.9, 0.18], 0.05).box('concrete', [-1.3, -W - 0.7, 0.06], [2.6, 1.3, 0.16], 0.02);
    if (w.fine) { for (const s of [1, -1]) w.box('glass', [-1.3 + s * 0.42, -W - 0.09, 1.5], [0.6, 0.03, 1.5], 0).bar('brass', [-1.3 + s * 0.08, -W - 0.13, 1.0], [-1.3 + s * 0.08, -W - 0.13, 1.4], 0.018).bar('gun', [-1.3 + s * 1.5, -W - 1.7, 2.9], [-1.3 + s * 1.5, -W, 4.2], 0.02); }
    // The tower.
    const T = 3.5, cx = 6, top = 13.2;
    w.box('white', [cx, 0, top / 2], [2 * T, 2 * T, top], 0.08);
    for (const s of [1, -1]) w.box('white', [cx, s * (T + 0.06), top / 2], [1.0, 0.16, top], 0.02).box('white', [cx + T + 0.06, s * 2.4, top / 2], [0.16, 0.7, top], 0.02);
    for (const z of [1.6, 5.2, 8.8]) windowIn(w, [cx + T, 0, z], 0, 1.4, 2.0, { bars: [2, 4], frame: 'paint' });
    for (const s of [1, -1]) for (const z of [8.8]) for (const x of [-1.9, 1.9]) windowIn(w, [cx + x, s * T, z], s, 1.0, 1.7, { bars: [2, 3], frame: 'paint' });
    // Gallery, and the glass room: eight sides that lean out, with a flat hat.
    const ring = (r: number, z: number): P3[] => Array.from({ length: 9 }, (_, i) => { const a = (i + 0.5) * (PI / 4); return [cx + Math.cos(a) * r, Math.sin(a) * r, z]; });
    w.add('concrete', lathe([[top, 0], [top, 4.9], [top + 0.25, 4.9], [top + 0.25, 0]], [cx, 0, 0], 'z', w.fine ? 32 : 10));
    railing(w, Array.from({ length: 20 }, (_, i): P3 => { const a = (i / 20) * PI * 2; return [cx + Math.cos(a) * 4.8, Math.sin(a) * 4.8, top + 0.25]; }), 'gun', 1.05, 1.6, true);
    w.add('white', sheet([ring(3.3, top + 0.2), ring(3.35, top + 1.1)], [cx, 0, top + 0.6])).add('glass', sheet([ring(3.35, top + 1.1), ring(3.75, top + 2.9)], [cx, 0, top + 2]));
    const [a, b] = [ring(3.37, top + 1.1), ring(3.77, top + 2.9)];
    for (let i = 0; i < 8; i++) { w.bar('paint', a[i], b[i], 0.07); w.bar('paint', a[i], a[i + 1], 0.06).bar('paint', b[i], b[i + 1], 0.06); if (w.fine) { const mid = (p: P3, q: P3): P3 => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, p[2]]; w.bar('paint', mid(a[i], a[i + 1]), mid(b[i], b[i + 1]), 0.035); } }
    w.add('concrete', lathe([[top + 2.9, 0], [top + 2.9, 4.5], [top + 3.05, 4.6], [top + 3.2, 4.5], [top + 3.45, 0]], [cx, 0, 0], 'z', w.fine ? 32 : 10));
    // On the roof: mast, lamp, loudspeakers, wind vane.
    w.bar('gun', [cx, 0, top + 3.4], [cx, 0, top + 11], 0.06);
    if (!w.fine) return;
    for (const z of [6, 8]) w.bar('gun', [cx - 1.4, 0, top + z], [cx + 1.4, 0, top + z], 0.025); for (const k of [0, 1, 2]) w.bar('dark', [cx, 0, top + 9.4], [cx + 4 * Math.cos(k * 2.09), 4 * Math.sin(k * 2.09), top + 3.15], 0.012, false, 3);
    w.add('red', lathe([[0, 0.14], [0.26, 0.14], [0.32, 0]], [cx, 0, top + 11], 'z', 12)).add('gun', lathe([[0, 0.5], [0.12, 0.5], [0.14, 0.12], [0.6, 0.1]], [cx + 2.4, 0, top + 3.2], 'z', 14)).add('glass', lathe([[-0.4, 0.44], [0.4, 0.44], [0.42, 0]], [cx + 2.4, 0, top + 4.1], 'x', 20)).add('gun', lathe([[-0.42, 0], [-0.4, 0.47], [0.3, 0.47]], [cx + 2.4, 0, top + 4.1], 'x', 20));
    // A clock over the canopy; a balustrade, chimney and cowls on the lower roof; a bench and a flag.
    w.add('white', lathe([[0, 0.62], [0.1, 0.62], [0.11, 0]].map(([l, r]): P2 => [-l, r]), [cx, -T - 0.14, 6.6], 'y', 28)).add('black', lathe([[-0.02, 0.66], [-0.13, 0.66], [-0.13, 0.61]], [cx, -T - 0.14, 6.6], 'y', 28)).bar('black', [cx, -T - 0.27, 6.6], [cx, -T - 0.27, 7.08], 0.022).bar('black', [cx, -T - 0.27, 6.6], [cx + 0.3, -T - 0.27, 6.44], 0.028);
    for (let i = 0; i < 12; i++) { const h = (i / 12) * PI * 2; w.box('black', [cx + Math.sin(h) * 0.52, -T - 0.255, 6.6 + Math.cos(h) * 0.52], [0.04, 0.02, 0.04], 0); }
    railing(w, [[X1 - 0.2, -W + 0.2, H + 0.7], [X0 + W, -W + 0.2, H + 0.7]], 'gun', 0.7); railing(w, [[X1 - 0.2, W - 0.2, H + 0.7], [X0 + W, W - 0.2, H + 0.7]], 'gun', 0.7);
    for (const [x, y] of [[-3, 2.4], [-6.5, -1.5]]) w.box('white', [x, y, H + 0.9], [0.8, 0.8, 1.6], 0.03).add('red', lathe([[0, 0.2], [0.5, 0.17]], [x, y, H + 1.7], 'z', 12));
    ladder(w, [cx - T - 0.12, 2, H + 0.2], [cx - T - 0.12, 2, top + 1.2], 0.45, [0, 1]);
    for (const x of [-7.5, -5]) { w.box('boards', [x, -W - 0.5, 0.45], [1.8, 0.4, 0.06]); for (const s of [1, -1]) w.box('gun', [x + s * 0.7, -W - 0.5, 0.21], [0.06, 0.36, 0.42]); }
    w.bar('white', [12, -6, 0], [12, -6, 9], 0.05).add('red', sheet(Array.from({ length: 9 }, (_, i): P3[] => { const u = i / 8, y = 0.16 * Math.sin(u * 7) * u; return [[12 + u * 2.4, -6 + y, 8.9 - 0.15 * u], [12 + u * 2.4, -6 + y, 7.4 - 0.2 * u]]; })));
  });
}

/** Fuel of an airfield: tanks, a pump house, a loading rack, and stores behind a fence. */
export function depot(w: Works): void {
  w.add('concrete', slab([[-20, -6], [20, -6], [20, 1], [-20, 1]], -13, 13, 0.05));
  w.placed([0, 0, 1], 0, () => {
    for (const x of [-12, -2]) for (const y of [6, -6]) smallTank(w, x, y, 4, 7, x > -5 ? 0.4 : PI - 0.4);
    stores(w, 7, 7.4, 5, 3, 0, 9);
    // The pump house.
    w.placed([9.5, -6.5, 0], 0, () => {
      w.box('white', [0, 0, 1.5], [5, 3.6, 3], 0.03).add('sheet', slab([[-2.9, 3.0], [2.9, 3.0], [2.9, 3.1], [0, 3.95], [-2.9, 3.1]], -2.1, 2.1, 0.02));
      windowIn(w, [-1.3, 1.8, 1.1], 1, 1.1, 1.1, { bars: [2, 2] }); windowIn(w, [2.5, 0, 1.1], 0, 1.1, 1.1, { bars: [2, 2] });
      w.box('paint', [0.9, 1.83, 1.05], [1.1, 0.08, 2.1], 0.01);
      if (!w.fine) return;
      for (const y of [-0.8, 0.8]) { w.add('gun', tube(bent([[-2.4, y, 0.9], [-3.4, y, 0.9], [-3.8, y, 0.7], [-3.9, y, 0.2], [-5.4, y, 0.2]], 14), 0.1, 10)).add('red', box([-3.1, y, 0.92], [0.32, 0.3, 0.32], 0.05)); w.add('gun', lathe([[-0.05, 0.17], [0.05, 0.17]], [-2.75, y, 0.9], 'x', 14)); }
    });
    if (!w.fine) return;
    // Pipes from tank to tank on their saddles, extinguishers, and a hose on its reel.
    for (const y of [1.0, 0.5, -0.4]) { w.add('gun', tube([[-17, y, 0.35], [4.6, y, 0.35]], 0.09, 10)); for (let x = -16; x < 4; x += 4) w.box('concrete', [x, y, 0.13], [0.25, 0.4, 0.26], 0.02); }
    for (const x of [4.8, 5.2]) w.add('red', lathe([[0, 0.1], [0.55, 0.1], [0.62, 0.04], [0.7, 0.03]], [x, -9.3, 0], 'z', 12));
    w.add('dark', tube(Array.from({ length: 90 }, (_, i): P3 => { const a = i * 0.42; return [5.2 + 0.5 * Math.cos(a), -3.4 + ((i / 90) - 0.5) * 0.7, 0.75 + 0.5 * Math.sin(a)]; }), 0.045, 6)).bar('gun', [5.2, -4, 0.75], [5.2, -2.8, 0.75], 0.04); for (const y of [-4, -2.8]) w.bar('gun', [4.8, y, 0], [5.2, y, 0.8], 0.03).bar('gun', [5.6, y, 0], [5.2, y, 0.8], 0.03);
    // The fence: posts leaning out at the top, and wires.
    const line: P2[] = [[-19.3, -12.4], [19.3, -12.4], [19.3, 12.4], [-19.3, 12.4]];
    line.forEach((a, k) => { const b = line[(k + 1) % 4], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2.8); for (let i = 0; i < n; i++) { const x = a[0] + ((b[0] - a[0]) * i) / n, y = a[1] + ((b[1] - a[1]) * i) / n; w.box('concrete', [x, y, 1.1], [0.12, 0.12, 2.2], 0.01); } if (k !== 1) for (let j = 0; j < 7; j++) w.bar('gun', [...a, 0.3 + j * 0.3], [...b, 0.3 + j * 0.3], 0.009, false, 3); });
    wallOfBags(w, [14, -11], [18, -11], 4, 5); const roll = dice(4); for (let i = 0; i < 6; i++) bag(w, [15 + roll() * 2, -10 + roll(), 0.08], roll() * 3, roll);
  });
}

/** A radar: a lattice tower with its aerial, and the hut of its crew. */
export function radar(w: Works): void {
  w.add('concrete', slab([[-15, -8], [15, -8], [15, 1], [-15, 1]], -10, 10, 0.05));
  const H = 26, legs: P2[] = [[1, 1], [1, -1], [-1, -1], [-1, 1]], wide = (z: number) => 3.4 - (2.2 * z) / H, at = (k: number, z: number): P3 => [7 + legs[k % 4][0] * wide(z), legs[k % 4][1] * wide(z), 1 + z], bays = w.fine ? 9 : 5;
  for (let k = 0; k < 4; k++) {
    w.bar('paint', at(k, 0), at(k, H), 0.16); w.box('concrete', [...at(k, 0).slice(0, 2), 1.2] as P3, [1.0, 1.0, 0.5], 0.04);
    for (let i = 0; i < bays; i++) { const z = (H * i) / bays, u = (H * (i + 1)) / bays; w.bar('paint', at(k, z), at(k + 1, u), 0.06, false, 4).bar('paint', at(k + 1, z), at(k, u), 0.06, false, 4).bar('paint', at(k, u), at(k + 1, u), 0.07, false, 4); if (w.fine) { const [p, q] = [at(k, z), at(k, u)]; w.box('gun', [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, u + 1], [0.45, 0.45, 0.04], 0); } }
  }
  ladder(w, [7 + 0.2, 3.0, 1], [7 + 0.2, 1.3, H + 1], 0.5, [1, 0]);
  // The gallery on top, and the head that turns with its aerial: a curved grid and rows of dipoles before it.
  w.box('gun', [7, 0, H + 1.05], [4.2, 4.2, 0.1], 0.01);
  railing(w, [[4.95, -2.05, H + 1.1], [9.05, -2.05, H + 1.1], [9.05, 2.05, H + 1.1], [4.95, 2.05, H + 1.1]], 'gun', 1, 1.0, true);
  w.add('paint', lathe([[H + 1.1, 1.0], [H + 1.4, 1.0], [H + 1.5, 0.45], [H + 2.8, 0.4], [H + 2.85, 0]], [7, 0, 0], 'z', w.fine ? 24 : 8)).box('paint', [6.1, 0, H + 3.2], [1.6, 1.3, 1.2], 0.06);
  const COLS = w.fine ? 25 : 9, ROWS = w.fine ? 13 : 5, z0 = H + 1.9, dish = (u: number, v: number): P3 => [7.7 + 1.9 * u * u + 0.5 * v * v, u * 7.8, z0 + 3.2 + v * 3.1];
  for (let i = 0; i < COLS; i++) w.add('gun', tube(Array.from({ length: 9 }, (_, j) => dish((i / (COLS - 1)) * 2 - 1, (j / 8) * 2 - 1)), i % 6 === 0 ? 0.07 : 0.022, w.fine ? 4 : 3));
  for (let j = 0; j < ROWS; j++) w.add('gun', tube(Array.from({ length: 17 }, (_, i) => dish((i / 16) * 2 - 1, (j / (ROWS - 1)) * 2 - 1)), j % 6 === 0 ? 0.08 : 0.022, w.fine ? 4 : 3));
  for (const u of [-0.66, 0, 0.66]) for (const v of [-0.6, 0.6]) w.bar('paint', [6.7, u * 1.6, H + 3.2 + v * 0.5], dish(u, v), 0.055);
  if (w.fine) { for (let i = 0; i < 6; i++) for (const v of [-0.45, 0.45]) { const p = dish((i - 2.5) * 0.3, v); w.bar('white', [p[0] + 0.7, p[1], p[2] - 0.75], [p[0] + 0.7, p[1], p[2] + 0.75], 0.035, false, 6).bar('gun', p, [p[0] + 0.7, p[1], p[2]], 0.025, false, 5); } w.add('red', lathe([[0, 0.14], [0.3, 0.14], [0.36, 0]], [7.6, 0, z0 + 6.5], 'z', 12)); }
  // The hut: plaster, a roof of corrugated iron, windows, a door, a stove pipe and a generator behind.
  w.placed([-8, 0, 1], 0, () => {
    w.box('concrete', [0, 0, 0.2], [11.3, 8.3, 0.5], 0.03).box('white', [0, 0, 2.2], [11, 8, 3.9], 0.03).add('sheet', slab([[-5.95, 0], [5.95, 0], [5.95, 0.12], [-5.95, 0.12]], -4.75, 0.25, 0.01).rotateX(0.38).translate(0, 0, 5.72)).add('sheet', slab([[-5.95, 0], [5.95, 0], [5.95, 0.12], [-5.95, 0.12]], -0.25, 4.75, 0.01).rotateX(-0.38).translate(0, 0, 5.72));
    for (const s of [1, -1]) { w.add('white', sheet([[[s * 5.5, -4, 4.1], [s * 5.5, -4, 4.15]], [[s * 5.5, 0, 4.1], [s * 5.5, 0, 5.7]], [[s * 5.5, 4, 4.1], [s * 5.5, 4, 4.15]]], [0, 0, 4])); for (const x of [-3.6, -0.6]) windowIn(w, [x, s * 4, 1.5], s, 1.4, 1.5, { bars: [3, 3] }); }
    w.box('paint', [5.52, -0.4, 1.5], [0.08, 1.15, 2.2], 0.01).box('concrete', [6.2, -0.4, 0.15], [1.3, 1.8, 0.3], 0.02); windowIn(w, [5.5, 2.1, 1.5], 0, 1.3, 1.5, { bars: [2, 3] });
    if (!w.fine) return;
    w.box('sheet', [6.1, -0.4, 2.95], [1.4, 1.7, 0.05], 0.005).bar('gun', [5.6, -1.2, 2.5], [6.7, -1.2, 2.93], 0.02).bar('gun', [5.6, 0.4, 2.5], [6.7, 0.4, 2.93], 0.02);
    w.add('track', lathe([[4.4, 0.13], [7.0, 0.13], [7.02, 0.24], [7.15, 0.03]], [-3, 2.2, 0], 'z', 14)); for (const s of [1, -1]) w.add('gun', tube([[-5.95, s * 4.72, 3.95], [5.95, s * 4.72, 3.95]], 0.07, 8)).add('gun', tube([[-5.7, s * 4.72, 3.95], [-5.6, s * 4.1, 3.6], [-5.6, s * 4.1, 0.3]], 0.05, 8));
    w.placed([-6.6, 1, 0], 0, () => { w.box('paint', [0, 0, 0.8], [1.5, 2.6, 1.3], 0.05); for (let i = 0; i < 8; i++) w.box('black', [-0.76, -0.9 + i * 0.25, 0.9], [0.02, 0.12, 0.7], 0); w.add('track', tube([[0.2, 0.8, 1.4], [0.2, 0.8, 2.3]], 0.05, 8)); });
    for (let i = 0; i < 4; i++) drum(w, [-6.4 + (i % 2) * 0.64, -2 - Math.floor(i / 2) * 0.64, 0], i === 1 ? 'red' : 'paint');
    // Cables to the tower.
    for (const y of [-0.3, 0, 0.3]) w.add('dark', tube(bent([[5.6, 1 + y, 3.6], [9, 0.6 + y, 2.5], [12.2, y, 3.2]], 14), 0.03, 5));
  });
  if (w.fine) wallOfBags(w.placed([0, 0, 1], 0, () => undefined), [1, -8.8], [12, -8.8], 1, 13);
}

/** One bay of a bridge of boats, `long` m of it, about its middle; the water is at z = 0. */
export function bay(w: Works, long: number): void {
  // The boat, pointed at both ends, across the bridge.
  const n = w.fine ? 14 : 6, rows = Array.from({ length: n + 1 }, (_, i): P3[] => { const y = -4.3 + (8.6 * i) / n, k = Math.abs(y) / 4.3, half = 1.05 * (1 - k ** 3.5) + 0.02, keel = -0.35 + 0.75 * k ** 3, top = 0.86 + 0.18 * k * k; return [[-half, y, top], [-half * 0.94, y, top - 0.12], [-half * 0.8, y, keel + 0.1], [0, y, keel], [half * 0.8, y, keel + 0.1], [half * 0.94, y, top - 0.12], [half, y, top]]; });
  w.add('paint', sheet(rows, [0, 0, 0.9])).add('wood', sheet(rows.map((r): P3[] => [[r[0][0] * 0.9, r[0][1], 0.35], [r[6][0] * 0.9, r[0][1], 0.35]])));
  for (const k of [0, 6]) w.add('wood', tube(rows.map((r) => r[k]), 0.045, w.fine ? 6 : 3));
  // Trestle, beams from boat to boat, and planks one by one.
  for (const y of [-1.4, 1.4]) w.box('wood', [0, y, 0.98], [0.24, 0.3, 0.5], 0.01); w.box('wood', [0, 0, 0.95], [0.22, 3.9, 0.2], 0.015);
  for (const y of [-1.45, -0.72, 0, 0.72, 1.45]) w.box('wood', [0, y, 1.14], [long + 0.1, 0.16, 0.2], 0.01);
  if (w.fine) { const roll = dice(17), m = Math.floor(long / 0.27); for (let i = 0; i < m; i++) w.add('boards', turned(box([0, (roll() - 0.5) * 0.16, 0], [0.245, 3.5 + roll() * 0.16, 0.06], 0.006), 'z', (roll() - 0.5) * 0.02).translate(-long / 2 + (i + 0.5) * (long / m), 0, 1.28 + roll() * 0.012)); } else w.box('boards', [0, 0, 1.28], [long - 0.05, 3.55, 0.06]);
  for (const s of [1, -1]) {
    w.box('wood', [0, s * 1.6, 1.38], [long - 0.1, 0.16, 0.14], 0.015);
    if (!w.fine) continue;
    for (const x of [-long / 2 + 0.6, 0, long / 2 - 0.6]) w.bar('wood', [x, s * 1.72, 1.2], [x, s * 1.72, 2.2], 0.035); 
    for (const z of [1.75, 2.15]) w.add('bags', tube(bent([[-long / 2, s * 1.72, z], [-long / 4, s * 1.72, z - 0.07], [0, s * 1.72, z], [long / 4, s * 1.72, z - 0.07], [long / 2, s * 1.72, z]], 16), 0.018, 5));
    // The anchor's rope, bollards.
    w.add('bags', tube(bent([[0, s * 3.9, 0.95], [0.1, s * 5.6, 0.2], [0.2, s * 7, -0.8]], 8), 0.02, 5)).add('gun', lathe([[0, 0.05], [0.18, 0.05], [0.2, 0.09], [0.24, 0.09], [0.25, 0]], [0, s * 3.7, 0.95], 'z', 10));
  }
}
