// The vehicles: nine that were seen in Catalan streets in the thirties, with sizes from the real ones.
import { across, ball, bent, board, bonnet, box, bumper, cabin, chassis, curve, cut, dashboard, door, fender, lamp, lathe, mirror, plates, puffed, radiator, rect, rolls, seat, spare, steering, tail, tube, turned, wipers, type Axle } from './body';
import { Outline, Parts, picture, sheet, Shell, type P2, type P3, type Rib, type Stuff } from './kit';
import { numberPlate, write, type Colours, type Sign } from './stuffs';
import type { WheelSpec } from './wheels';

export interface Paint extends Colours {
  name: string;
}
export interface CarModel {
  id: string;
  name: string;
  year: string;
  /** Length and height, for the camera, m. */
  long: number;
  high: number;
  about: string;
  paints: Paint[];
  axles: Axle[];
  signs: Record<string, Sign>;
  build(p: Parts): void;
}
const text = (words: string, color: string, back: string, size: [number, number], more?: (g: CanvasRenderingContext2D, w: number, h: number) => void): Sign => ({
  size,
  draw(g, w, h) {
    if (back) (g.fillStyle = back), g.fillRect(0, 0, w, h);
    more?.(g, w, h);
    write(g, words, w / 2, h / 2 + h * 0.03, w * 0.9, h * 0.66, color);
  },
});
const both = (p: Parts, name: string, x: number, y: number, z: number, wide: number, high: number) => { for (const s of [1, -1]) p.add(`sign:${name}`, picture([x, s * y, z], wide, high, [0, s, 0])); };
/** Lamps on a bar between the mudguards. */
const lampBar = (p: Parts, x: number, y: number, z: number, half: number, sag = 0.05) => p.add('chrome', tube(bent([[x, -half, z - sag - 0.03], [x, -y, z - sag], [x, 0, z - sag * 0.6], [x, y, z - sag], [x, half, z - sag - 0.03]], 20), 0.014, 8));

// ---------- Ford Model A, 1930 ----------
const FORD_WHEEL: WheelSpec = { r: 0.365, w: 0.125, rim: 0.262, kind: 'wire', spokes: 30, paint: 'black' };
const ford: CarModel = {
  id: 'forda', name: 'Ford Model A', year: '1930', long: 3.95, high: 1.8,
  about: 'The Barcelona factory of Ford put them together. Simple, tough, and seen on every road.',
  paints: [
    { name: 'Green and black', paint: '#2f4634', second: '#11150f', guard: '#0a0b0b' }, { name: 'Sand and brown', paint: '#a08c66', second: '#3a2c20', guard: '#17110d' },
    { name: 'Blue', paint: '#2b3f5c', second: '#0e141d', guard: '#090b0e' }, { name: 'Maroon', paint: '#4f1b1c', second: '#160a0a', guard: '#0b0909' }],
  axles: [{ x: 1.315, y: 0.71, spec: FORD_WHEEL, steers: true }, { x: -1.315, y: 0.71, spec: FORD_WHEEL }],
  signs: { number: numberPlate('41 873') },
  build(p) {
    const shell = new Shell({ slices: [{ z: 0.5, f: 0.56, r: -1.42, w: 0.59 }, { z: 0.72, f: 0.55, r: -1.53, w: 0.645, cr: 0.2 }, { z: 1.12, f: 0.5, r: -1.53, w: 0.67, cr: 0.22 }, { z: 1.2, f: 0.48, r: -1.5, w: 0.668, cr: 0.22 }, { z: 1.66, f: 0.37, r: -1.42, w: 0.63, cr: 0.24 }], dome: 0.12, slim: [0.1, 0.05], bow: [0.02, 0.05] });
    cabin(p, shell, [
      { on: 'side', points: rect(-0.3, 0.27, 1.21, 1.62, 0, -0.06), r: 0.03 }, { on: 'side', points: rect(-0.94, -0.42, 1.21, 1.62), r: 0.03 }, { on: 'side', points: rect(-1.27, -1.04, 1.21, 1.62), r: 0.04 },
      { on: 'front', points: across(0.5, 0.49, 1.23, 1.64), r: 0.03, wide: 0.012 }, { on: 'rear', points: across(0.33, 0.32, 1.27, 1.56), r: 0.05 }],
    { split: [1.165, 'second'], roof: { x0: -1.2, x1: 0.2, w: 0.46 } });
    // The moulding that parts the two colours.
    for (const s of [1, -1]) p.add('second', tube(Array.from({ length: 30 }, (_, i): P3 => shell.on('side', [0.44 - (i / 29) * 1.82, 1.165], 0.004, s)), 0.011, 7)).add('chrome', tube(Array.from({ length: 30 }, (_, i): P3 => shell.on('side', [0.44 - (i / 29) * 1.82, 1.14], 0.002, s)), 0.003, 5));
    door(p, shell, rect(-0.35, 0.36, 0.55, 1.66, 0, -0.03), { handle: [-0.23, 1.07], hinge: 0.37, hinges: [0.68, 1.02] });
    door(p, shell, rect(-0.99, -0.38, 0.55, 1.66, 0.16), { handle: [-0.5, 1.07], hinge: -1.0, hinges: [0.86, 1.05] });
    const ribs: Rib[] = [{ x: 1.27, w: 0.262, low: 0.56, shoulder: 0.93, top: 1.13, e: 2.7 }, { x: 0.86, w: 0.33, low: 0.55, shoulder: 0.96, top: 1.155, e: 2.7 }, { x: 0.55, w: 0.47, low: 0.53, shoulder: 0.99, top: 1.18, e: 2.8 }, { x: 0.3, w: 0.59, low: 0.52, shoulder: 1.0, top: 1.2, e: 3 }];
    bonnet(p, { ribs, back: 0.6, slits: [0.7, 1.16, 0.66, 0.88, 14] });
    radiator(p, { ...ribs[0], x: 1.265, w: 0.272, top: 1.14 }, { frame: 0.042, cap: 'plain', peak: -0.018 });
    fender(p, { path: [[1.77, 0.5], [1.73, 0.7], [1.55, 0.845], [1.31, 0.88], [1.06, 0.8], [0.84, 0.6], [0.66, 0.42], [0.55, 0.37]], y0: [[0, 0.5], [0.35, 0.4], [0.7, 0.46], [1, 0.56]], y1: 0.84, crown: 0.07, drop: 0.075 });
    fender(p, { path: [[-0.79, 0.37], [-0.87, 0.55], [-1.03, 0.77], [-1.29, 0.88], [-1.55, 0.81], [-1.72, 0.62], [-1.79, 0.45]], y0: 0.575, y1: 0.84, crown: 0.06, drop: 0.07 });
    board(p, 0.6, -0.84, 0.56, 0.85, 0.375);
    p.add('guard', box([-0.1, 0.57, 0.45], [1.5, 0.03, 0.17], 0.01), true);
    lampBar(p, 1.4, 0.36, 0.86, 0.6);
    for (const s of [1, -1]) lamp(p, [1.45, s * 0.36, 0.86], 0.112);
    tail(p, [-1.71, 0.52, 0.74], 0.042, [-1.6, 0.5, 0.7]);
    bumper(p, 1.98, 0.77, [0.42, 0.52], 0.3, 1.4);
    for (const s of [1, -1]) { p.add('chrome', box([-1.93, s * 0.62, 0.47], [0.02, 0.3, 0.12], 0.008)); p.add('black', tube([[-1.92, s * 0.5, 0.47], [-1.5, s * 0.42, 0.47]], 0.015, 6)); }
    spare(p, FORD_WHEEL, [-1.78, 0, 0.8], [-1, 0, 0.06]);
    chassis(p, { front: 1.315, rear: -1.315, x0: 1.55, x1: -1.6, y: 0.34, z: 0.46, track: 0.64, hub: 0.365 });
    p.add('carpet', box([-0.45, 0, 0.54], [1.9, 1.12, 0.03], 0));
    seat(p, -0.1, 0.29, 0.86, 0.5); seat(p, -0.1, -0.29, 0.86, 0.5); seat(p, -0.92, 0, 0.87, 1.1, { back: 0.6 });
    dashboard(p, 0.42, 0.5, 1.1, 'steel');
    steering(p, [0.17, 0.29, 1.15], 0.21, 0.72, [0.52, 0.29, 0.62]);
    wipers(p, shell, [{ y: 0.24, z: 1.62, to: [0.16, 1.4] }]);
    mirror(p, [0.44, 0.88, 1.36], [0.42, 0.66, 1.25]);
    plates(p, [1.9, 0, 0.66], [-1.93, 0.5, 0.65], 0.36);
    p.add('black', tube([[1.9, 0, 0.6], [1.5, 0, 0.5]], 0.008, 5)).add('black', tube([[-1.92, 0.5, 0.6], [-1.55, 0.44, 0.55]], 0.009, 5));
  },
};

// ---------- Barcelona taxi, 1932 ----------
const TAXI_WHEEL: WheelSpec = { r: 0.37, w: 0.145, rim: 0.245, kind: 'disc', paint: 'second' };
const taxi: CarModel = {
  id: 'taxi', name: 'Barcelona taxi', year: '1932', long: 4.45, high: 1.8,
  about: 'Black and yellow, as they still are today. A saloon of the time with a rack on the roof and a meter by the door.',
  paints: [{ name: 'Black and yellow', paint: '#0f1012', second: '#e0a312', guard: '#0a0b0c' }, { name: 'Black and white', paint: '#101114', second: '#d8d4c6', guard: '#0a0b0c' }, { name: 'Black and red', paint: '#101113', second: '#8f1c18', guard: '#0a0b0c' }, { name: 'Black and blue', paint: '#101113', second: '#24508a', guard: '#0a0b0c' }],
  axles: [{ x: 1.44, y: 0.72, spec: TAXI_WHEEL, steers: true }, { x: -1.44, y: 0.72, spec: TAXI_WHEEL }],
  signs: {
    number: numberPlate('52 306'), taxi: text('TAXI', '#15130f', '#efe6c4', [256, 96]), free: text('LLIURE', '#f4efdf', '#1c5a34', [256, 80]),
    fare: { size: [384, 256], draw(g, w, h) { g.fillStyle = '#f0ead6'; g.fillRect(0, 0, w, h); write(g, 'TARIFA', w / 2, 44, w - 40, 50, '#15130f'); g.fillStyle = '#8f1c18'; g.fillRect(30, 76, w - 60, 5); write(g, '0,60', w / 2, 142, w - 60, 104, '#15130f'); write(g, 'PTES · KM', w / 2, 222, w - 60, 42, '#15130f'); } },
  },
  build(p) {
    const shell = new Shell({ slices: [{ z: 0.46, f: 0.62, r: -1.62, w: 0.61 }, { z: 0.7, f: 0.61, r: -1.78, w: 0.68, cr: 0.24 }, { z: 1.08, f: 0.55, r: -1.74, w: 0.705, cr: 0.28 }, { z: 1.15, f: 0.52, r: -1.7, w: 0.7, cr: 0.28 }, { z: 1.6, f: 0.34, r: -1.5, w: 0.64, cr: 0.32 }], dome: 0.15, slim: [0.1, 0.09], bow: [0.03, 0.06] });
    const front = rect(-0.362, 0.385, 0.52, 1.13), rear = rect(-1.1, -0.4, 0.52, 1.13, 0, 0);
    cabin(p, shell, [
      { on: 'side', points: rect(-0.31, 0.3, 1.17, 1.56, 0, -0.09), r: 0.045 }, { on: 'side', points: rect(-1.05, -0.44, 1.17, 1.56, 0.03), r: 0.045 }, { on: 'side', points: rect(-1.42, -1.16, 1.17, 1.54, 0.06), r: 0.07 },
      { on: 'front', points: across(0.53, 0.5, 1.18, 1.57), r: 0.05, wide: 0.012 }, { on: 'rear', points: across(0.31, 0.3, 1.24, 1.5), r: 0.07 }],
    { panels: [{ points: front, stuff: 'second' }, { points: rear, stuff: 'second' }] });
    door(p, shell, rect(-0.37, 0.41, 0.51, 1.6, 0, -0.11), { handle: [-0.26, 1.05], hinge: 0.42, hinges: [0.66, 0.98] });
    door(p, shell, rect(-1.11, -0.39, 0.51, 1.6, 0.04), { handle: [-0.52, 1.05], hinge: -1.12, hinges: [0.66, 0.98] });
    for (const s of [1, -1]) p.add('chrome', tube(Array.from({ length: 34 }, (_, i): P3 => shell.on('side', [0.48 - (i / 33) * 2.02, 1.142], 0.003, s)), 0.006, 6));
    const ribs: Rib[] = [{ x: 1.47, w: 0.265, low: 0.54, shoulder: 0.9, top: 1.13, e: 2.5 }, { x: 1.0, w: 0.35, low: 0.52, shoulder: 0.93, top: 1.15, e: 2.5 }, { x: 0.6, w: 0.52, low: 0.49, shoulder: 0.96, top: 1.17, e: 2.7 }, { x: 0.32, w: 0.61, low: 0.48, shoulder: 0.97, top: 1.18, e: 3 }];
    bonnet(p, { ribs, back: 0.64, slits: [0.8, 1.32, 0.64, 0.86, 16], lean: 0.05 });
    radiator(p, { ...ribs[0], x: 1.47, w: 0.275, top: 1.145 }, { frame: 0.05, bars: 11, cap: 'plain', lean: 0.05 });
    fender(p, { path: [[1.94, 0.44], [1.9, 0.66], [1.7, 0.84], [1.42, 0.885], [1.14, 0.79], [0.9, 0.58], [0.72, 0.4], [0.6, 0.35]], y0: [[0, 0.5], [0.35, 0.4], [0.7, 0.48], [1, 0.58]], y1: 0.865, crown: 0.09, drop: 0.11 });
    fender(p, { path: [[-0.9, 0.35], [-0.98, 0.55], [-1.15, 0.79], [-1.43, 0.9], [-1.72, 0.82], [-1.9, 0.62], [-1.97, 0.42]], y0: 0.59, y1: 0.865, crown: 0.08, drop: 0.1 });
    board(p, 0.65, -0.95, 0.58, 0.87, 0.355);
    p.add('guard', box([-0.12, 0.59, 0.42], [1.65, 0.03, 0.14], 0.01), true);
    lampBar(p, 1.58, 0.38, 0.84, 0.6);
    for (const s of [1, -1]) lamp(p, [1.64, s * 0.38, 0.845], 0.115, { stuff: 'black' }), tail(p, [-1.86, s * 0.6, 0.78], 0.038, [-1.72, s * 0.56, 0.74]);
    bumper(p, 2.17, 0.8, [0.4, 0.5], 0.32, 1.6); bumper(p, -2.24, 0.78, [0.4, 0.5], 0.34, -1.7);
    spare(p, TAXI_WHEEL, [-1.93, 0, 0.8], [-1, 0, 0.1]);
    chassis(p, { front: 1.44, rear: -1.44, x0: 1.72, x1: -1.8, y: 0.36, z: 0.43, track: 0.66, hub: 0.37 });
    p.add('carpet', box([-0.5, 0, 0.5], [2.1, 1.16, 0.03], 0));
    seat(p, 0, 0, 0.82, 1.16); seat(p, -1.0, 0, 0.84, 1.06, { back: 0.56 });
    // Two folding seats for a full load, and the wall behind the driver.
    for (const s of [1, -1]) p.add('leather', box([-0.48, s * 0.28, 0.79], [0.32, 0.34, 0.06], 0.028)).add('steel', tube([[-0.48, s * 0.28, 0.76], [-0.4, s * 0.28, 0.52]], 0.012, 6));
    dashboard(p, 0.46, 0.53, 1.07, 'wood');
    steering(p, [0.21, 0.3, 1.1], 0.21, 0.72, [0.57, 0.3, 0.58]);
    wipers(p, shell, [{ y: 0.26, z: 1.55, to: [0.18, 1.34] }, { y: -0.22, z: 1.55, to: [-0.3, 1.34] }]);
    // Meter with its flag, on the right by the driver.
    p.add('black', box([0.53, -0.76, 1.19], [0.13, 0.12, 0.17], 0.02)).add('steel', tube([[0.5, -0.7, 1.12], [0.44, -0.62, 1.06]], 0.014, 7)).add('dial', box([0.462, -0.76, 1.2], [0.004, 0.08, 0.07], 0)).add('chrome', tube([[0.53, -0.76, 1.27], [0.53, -0.76, 1.36]], 0.006, 6));
    for (const s of [1, -1]) p.add('sign:free', picture([0.53 + s * 0.006, -0.76, 1.385], 0.17, 0.055, [s, 0, 0]));
    p.add('second', box([0.53, -0.76, 1.385], [0.009, 0.18, 0.062], 0.003));
    // Roof rack with a trunk, and the sign over the windscreen.
    for (const s of [1, -1]) {
      p.add('steel', tube([[0.0, s * 0.45, 1.82], [-1.3, s * 0.45, 1.82]], 0.01, 7)).add('steel', tube([[0.0, s * 0.45, 1.88], [-1.3, s * 0.45, 1.88]], 0.008, 7));
      for (const x of [-0.05, -0.65, -1.25]) p.add('steel', tube([[x, s * 0.45, 1.88], [x, s * 0.48, 1.7]], 0.009, 6));
    }
    for (let i = 0; i < 7; i++) p.add('wood', box([-0.08 - i * 0.19, 0, 1.825], [0.06, 0.92, 0.014], 0.003));
    p.add('leather', box([-0.75, 0.08, 1.95], [0.5, 0.72, 0.22], 0.03)).add('brass', box([-0.49, 0.08, 1.97], [0.01, 0.06, 0.06], 0.003));
    for (const y of [-0.12, 0.28]) p.add('dark', box([-0.75, y, 1.952], [0.512, 0.035, 0.226], 0.012));
    p.add('second', box([0.14, 0, 1.815], [0.11, 0.42, 0.15], 0.03));
    for (const s of [1, -1]) p.add('sign:taxi', picture([0.14 + s * 0.0562, 0, 1.815], 0.34, 0.115, [s, 0, 0]));
    p.add('sign:fare', picture([-1.29, 0.709, 1.035], 0.21, 0.14, [0, 1, 0])).add('sign:fare', picture([-1.29, -0.709, 1.035], 0.21, 0.14, [0, -1, 0]));
    mirror(p, [0.5, 0.92, 1.32], [0.44, 0.69, 1.2]);
    plates(p, [2.12, 0, 0.61], [-2.2, 0, 0.61]);
    p.add('black', tube([[-2.19, 0, 0.56], [-1.9, 0, 0.46]], 0.01, 5));
  },
};

// ---------- Hispano-Suiza T56, 1929 ----------
const HISPANO_WHEEL: WheelSpec = { r: 0.42, w: 0.165, rim: 0.28, kind: 'wire', spokes: 72, paint: 'chrome' };
const hispano: CarModel = {
  id: 'hispano', name: 'Hispano-Suiza T56', year: '1929', long: 5.35, high: 1.9,
  about: 'Built in the Sagrera works of Barcelona: eight litres, six cylinders, and a limousine body made to order.',
  paints: [
    { name: 'Midnight blue', paint: '#16233f', second: '#0b0e15', guard: '#0a0c12' }, { name: 'Claret and black', paint: '#4a1119', second: '#0d0a0b', guard: '#0b0909' },
    { name: 'Ivory and brown', paint: '#d0c4a4', second: '#4b3324', guard: '#36251b' }, { name: 'Racing green', paint: '#143524', second: '#0a120d', guard: '#0a0e0b' }],
  axles: [{ x: 1.845, y: 0.73, spec: HISPANO_WHEEL, steers: true }, { x: -1.845, y: 0.73, spec: HISPANO_WHEEL }],
  signs: { number: numberPlate('38 114') },
  build(p) {
    const shell = new Shell({ slices: [{ z: 0.56, f: 0.72, r: -1.98, w: 0.62 }, { z: 0.8, f: 0.71, r: -2.13, w: 0.7, cr: 0.22 }, { z: 1.18, f: 0.64, r: -2.12, w: 0.735, cr: 0.26 }, { z: 1.26, f: 0.61, r: -2.09, w: 0.732, cr: 0.26 }, { z: 1.72, f: 0.42, r: -1.96, w: 0.68, cr: 0.28 }], dome: 0.14, slim: [0.12, 0.07], bow: [0.02, 0.05] });
    cabin(p, shell, [
      { on: 'side', points: rect(-0.33, 0.36, 1.27, 1.68, 0, -0.09), r: 0.04 }, { on: 'side', points: rect(-0.78, -0.45, 1.27, 1.68), r: 0.04 }, { on: 'side', points: rect(-1.52, -0.88, 1.27, 1.68), r: 0.04 },
      { on: 'front', points: across(0.54, 0.52, 1.29, 1.69), r: 0.03, wide: 0.012 }, { on: 'rear', points: across(0.27, 0.27, 1.36, 1.58), r: 0.1 }],
    { split: [1.225, 'second'], roof: { x0: -1.85, x1: 0.1, w: 0.5 } });
    for (const s of [1, -1]) {
      p.add('chrome', tube(Array.from({ length: 44 }, (_, i): P3 => shell.on('side', [0.56 - (i / 43) * 2.42, 1.225], 0.005, s)), 0.009, 7));
      // Irons of a hood that never opens.
      p.add('chrome', tube(bent([shell.on('side', [-1.62, 1.6], 0.022, s), shell.on('side', [-1.66, 1.42], 0.03, s), shell.on('side', [-1.78, 1.5], 0.03, s), shell.on('side', [-1.84, 1.34], 0.022, s)], 24), 0.011, 8));
      // Carriage lamps on the pillar.
      const [x, y] = shell.on('side', [-0.83, 1.5], 0.05, s);
      p.add('chrome', lathe([[-0.07, 0.001], [-0.06, 0.016], [-0.045, 0.03], [-0.04, 0.026]], [x, y, 1.5], 'z', 12)).add('lens', lathe([[-0.04, 0.026], [0.035, 0.032]], [x, y, 1.5], 'z', 12)).add('chrome', lathe([[0.035, 0.036], [0.055, 0.02], [0.075, 0.001]], [x, y, 1.5], 'z', 12));
    }
    door(p, shell, rect(-0.39, 0.46, 0.62, 1.72, 0, -0.1), { handle: [-0.27, 1.14], hinge: 0.47, hinges: [0.76, 1.08] });
    door(p, shell, rect(-1.57, -0.83, 0.62, 1.72, 0.0), { handle: [-0.96, 1.14], hinge: -1.58, hinges: [0.92, 1.12] });
    const ribs: Rib[] = [{ x: 1.93, w: 0.285, low: 0.62, shoulder: 1.0, top: 1.255, e: 2.2 }, { x: 1.3, w: 0.36, low: 0.6, shoulder: 1.03, top: 1.27, e: 2.3 }, { x: 0.76, w: 0.53, low: 0.58, shoulder: 1.05, top: 1.29, e: 2.6 }, { x: 0.45, w: 0.64, low: 0.58, shoulder: 1.05, top: 1.3, e: 3 }];
    bonnet(p, { ribs, back: 0.8, slits: [0.98, 1.76, 0.72, 0.97, 24] });
    radiator(p, { ...ribs[0], x: 1.93, w: 0.3, top: 1.27, low: 0.58 }, { frame: 0.055, bars: 19, cap: 'wing', peak: 0.035, thick: 0.085 });
    fender(p, { path: [[2.42, 0.5], [2.38, 0.76], [2.16, 0.95], [1.84, 1.0], [1.5, 0.9], [1.14, 0.66], [0.84, 0.47], [0.66, 0.42]], y0: [[0, 0.52], [0.35, 0.4], [0.7, 0.5], [1, 0.6]], y1: 0.9, crown: 0.1, drop: 0.12 }, 'guard');
    fender(p, { path: [[-1.2, 0.42], [-1.29, 0.62], [-1.5, 0.9], [-1.84, 1.02], [-2.18, 0.92], [-2.4, 0.68], [-2.47, 0.45]], y0: 0.6, y1: 0.9, crown: 0.09, drop: 0.12 });
    board(p, 0.72, -1.26, 0.6, 0.9, 0.425);
    p.add('guard', box([-0.25, 0.61, 0.5], [2.0, 0.03, 0.17], 0.01), true);
    for (const s of [1, -1]) spare(p, HISPANO_WHEEL, [1.02, s * 0.79, 0.86], [0, s, 0]);
    lampBar(p, 2.08, 0.42, 1.0, 0.62);
    for (const s of [1, -1]) lamp(p, [2.16, s * 0.42, 1.01], 0.155, { deep: 0.2 }), lamp(p, [1.98, s * 0.76, 1.1], 0.045), tail(p, [-2.33, s * 0.62, 0.84], 0.045, [-2.14, s * 0.58, 0.8]);
    lamp(p, [2.3, 0, 0.7], 0.085);
    for (const s of [1, -1]) p.add('chrome', lathe([[-0.3, 0.012], [-0.1, 0.016], [0, 0.03], [0.05, 0.06], [0.055, 0.062], [0.05, 0.055]], [2.2, s * 0.25, 0.82], 'x', 20)); // horns
    bumper(p, 2.62, 0.86, [0.45, 0.55], 0.36, 2.1); bumper(p, -2.72, 0.84, [0.45, 0.55], 0.38, -2.15);
    // A trunk for the journey to Paris.
    p.add('leather', box([-2.36, 0, 0.88], [0.38, 0.92, 0.5], 0.03));
    for (const y of [-0.28, 0.28]) p.add('dark', box([-2.36, y, 0.882], [0.392, 0.045, 0.512], 0.012)).add('brass', box([-2.56, y, 0.96], [0.012, 0.05, 0.06], 0.004));
    for (const s of [1, -1]) for (const z of [0.65, 1.11]) p.add('brass', ball([-2.54, s * 0.445, z], [0.024, 0.024, 0.024], 8));
    for (const s of [1, -1]) p.add('chrome', tube(bent([[-2.12, s * 0.42, 0.6], [-2.6, s * 0.42, 0.6], [-2.6, s * 0.42, 0.72]], 10), 0.011, 6));
    chassis(p, { front: 1.845, rear: -1.845, x0: 2.25, x1: -2.35, y: 0.38, z: 0.5, track: 0.66, hub: 0.42 });
    p.add('carpet', box([-0.65, 0, 0.6], [2.7, 1.2, 0.03], 0));
    seat(p, 0.05, 0, 0.94, 1.24); seat(p, -1.42, 0, 0.94, 1.24, { back: 0.64, deep: 0.56, stuff: 'lining' });
    p.add('wood', box([-0.42, 0, 0.95], [0.035, 1.3, 0.62], 0.01)).add('glass', box([-0.42, 0, 1.48], [0.008, 1.2, 0.4], 0));
    dashboard(p, 0.55, 0.58, 1.18, 'wood', -0.05);
    steering(p, [0.28, -0.32, 1.22], 0.225, 0.68, [0.68, -0.32, 0.68]);
    wipers(p, shell, [{ y: -0.26, z: 1.67, to: [-0.18, 1.45] }, { y: 0.24, z: 1.67, to: [0.32, 1.45] }]);
    for (const s of [1, -1]) mirror(p, [0.98, s * 0.8, 1.4], [0.98, s * 0.79, 1.25], 0.06);
    plates(p, [2.58, 0, 0.36], [-2.7, 0, 0.69]);
    p.add('black', tube([[-2.69, 0, 0.64], [-2.4, 0, 0.5]], 0.01, 5));
  },
};

// ---------- Citroën Traction Avant 11, 1937 ----------
const TRACTION_WHEEL: WheelSpec = { r: 0.345, w: 0.155, rim: 0.212, kind: 'disc', paint: 'second' };
const traction: CarModel = {
  id: 'traction', name: 'Citroën Traction Avant 11', year: '1937', long: 4.5, high: 1.54,
  about: 'Driven by its front wheels and with no frame: years ahead of the rest. Low, fast, and a favourite of both sides.',
  paints: [{ name: 'Black, cream wheels', paint: '#0d0e10', second: '#d6c79c', guard: '#0c0d0f' }, { name: 'Pearl grey', paint: '#7f8582', second: '#8f1f1a', guard: '#6f7573' }, { name: 'Maroon', paint: '#45161a', second: '#cdbf98', guard: '#1a0d0e' }],
  axles: [{ x: 1.455, y: 0.67, spec: TRACTION_WHEEL, steers: true }, { x: -1.455, y: 0.67, spec: TRACTION_WHEEL }],
  signs: { number: numberPlate('66 240') },
  build(p) {
    const shell = new Shell({ slices: [{ z: 0.27, f: 0.8, r: -1.98, w: 0.64, cr: 0.3 }, { z: 0.42, f: 0.8, r: -2.12, w: 0.71, cr: 0.36 }, { z: 0.7, f: 0.76, r: -2.13, w: 0.735, cr: 0.42 }, { z: 0.96, f: 0.68, r: -1.98, w: 0.715, cr: 0.46 }, { z: 1.18, f: 0.51, r: -1.76, w: 0.66, cr: 0.46 }, { z: 1.37, f: 0.35, r: -1.5, w: 0.585, cr: 0.44 }], dome: 0.165, slim: [0.12, 0.12], bow: [0.05, 0.06] });
    cabin(p, shell, [
      { on: 'side', points: rect(-0.26, 0.42, 1.0, 1.34, 0, -0.2), r: 0.05 }, { on: 'side', points: rect(-0.98, -0.36, 1.0, 1.34, 0.08), r: 0.05 }, { on: 'side', points: [[-1.36, 1.02], [-1.09, 1.0], [-1.03, 1.32], [-1.16, 1.33]], r: 0.05 },
      { on: 'front', points: across(0.52, 0.45, 1.03, 1.36), r: 0.05, wide: 0.011 }, { on: 'rear', points: across(0.33, 0.3, 1.14, 1.34), r: 0.07 },
      { on: 'side', points: Array.from({ length: 14 }, (_, i): P2 => { const a = (i / 14) * Math.PI * 2; return [-1.455 + Math.cos(a) * 0.4, 0.35 + Math.sin(a) * 0.4]; }), r: 0.02, trim: null, open: true }]);
    door(p, shell, rect(-0.31, 0.56, 0.34, 1.37, 0, -0.27), { handle: [0.42, 0.92], hinge: -0.31, hinges: [0.52, 0.86] });
    door(p, shell, [[-0.31, 0.34], [-0.31, 1.37], [-0.94, 1.37], [-1.03, 0.94], [-0.98, 0.62], [-0.88, 0.34]], { handle: [-0.9, 0.92] });
    const ribs: Rib[] = [{ x: 1.8, w: 0.3, low: 0.34, shoulder: 0.76, top: 1.0, e: 2.1 }, { x: 1.35, w: 0.42, low: 0.3, shoulder: 0.8, top: 1.03, e: 2.2 }, { x: 0.85, w: 0.61, low: 0.28, shoulder: 0.8, top: 1.05, e: 2.5 }, { x: 0.55, w: 0.68, low: 0.28, shoulder: 0.8, top: 1.06, e: 2.7 }];
    bonnet(p, { ribs, back: 0.86, lean: 0.2, slits: [1.02, 1.5, 0.6, 0.82, 4], flat: true });
    radiator(p, { ...ribs[0], x: 1.8, w: 0.31, top: 1.01 }, { frame: 0.035, bars: 21, lean: 0.2, cap: null, peak: 0.02 });
    fender(p, { path: [[1.98, 0.36], [1.96, 0.56], [1.8, 0.76], [1.47, 0.84], [1.14, 0.72], [0.92, 0.5], [0.76, 0.34], [0.62, 0.27]], y0: [[0, 0.42], [0.35, 0.38], [0.7, 0.52], [1, 0.62]], y1: [[0, 0.8], [0.7, 0.82], [1, 0.78]], crown: 0.12, drop: 0.16 });
    fender(p, { path: [[-0.98, 0.27], [-1.02, 0.45], [-1.14, 0.68], [-1.42, 0.82], [-1.76, 0.74], [-2.0, 0.54], [-2.1, 0.34]], y0: 0.62, y1: [[0, 0.78], [0.3, 0.83], [0.8, 0.8], [1, 0.72]], crown: 0.1, drop: 0.13 });
    lampBar(p, 1.6, 0.44, 0.84, 0.6, 0.09);
    for (const s of [1, -1]) lamp(p, [1.72, s * 0.45, 0.85], 0.108, { deep: 0.2, stuff: 'chrome' }), tail(p, [-2.03, s * 0.67, 0.64], 0.034);
    bumper(p, 2.18, 0.78, [0.43], 0.34, 1.7); bumper(p, -2.33, 0.76, [0.43], 0.36, -1.95);
    // Hubs driven at the front, a light tube behind.
    p.add('dark', tube([[1.455, -0.6, 0.345], [1.455, -0.2, 0.37], [1.455, 0.2, 0.37], [1.455, 0.6, 0.345]], 0.028, 9)).add('dark', box([1.55, 0, 0.42], [0.8, 0.34, 0.3], 0.06)).add('dark', tube([[-1.455, -0.62, 0.345], [-1.455, 0.62, 0.345]], 0.034, 10));
    p.add('black', box([-0.55, 0, 0.28], [2.6, 1.24, 0.05], 0.02)).add('steel', tube(bent([[1.0, -0.2, 0.26], [0, -0.24, 0.23], [-1.4, -0.24, 0.24], [-2.15, -0.3, 0.26]], 16), 0.021, 8)).add('dark', lathe([[-0.25, 0.02], [-0.22, 0.06], [0.22, 0.06], [0.25, 0.02]], [-0.5, -0.24, 0.23], 'x', 16));
    p.add('carpet', box([-0.4, 0, 0.33], [2.1, 1.24, 0.03], 0));
    seat(p, 0.02, 0.32, 0.62, 0.52, { stuff: 'lining' }); seat(p, 0.02, -0.32, 0.62, 0.52, { stuff: 'lining' }); seat(p, -0.98, 0, 0.64, 1.16, { stuff: 'lining' });
    dashboard(p, 0.58, 0.55, 0.93, 'black');
    steering(p, [0.27, 0.32, 0.92], 0.21, 0.5, [0.74, 0.32, 0.6]);
    wipers(p, shell, [{ y: 0.2, z: 1.03, to: [0.26, 1.18] }, { y: -0.26, z: 1.03, to: [-0.2, 1.18] }]);
    // The lid with the spare wheel under it, and its catch.
    const disc = Array.from({ length: 40 }, (_, i): P3 => { const a = (i / 40) * Math.PI * 2, y = Math.cos(a) * 0.33, z = 0.74 + Math.sin(a) * 0.32; return [shell.x(y, z, false) - 0.004, y, z]; });
    p.add('dark', tube(disc, 0.004, 5, true)).add('chrome', box([shell.x(0, 0.46, false) - 0.012, 0, 0.455], [0.02, 0.1, 0.025], 0.006));
    mirror(p, [0.7, 0.86, 1.1], [0.62, 0.68, 1.0]);
    plates(p, [2.1, 0, 0.57], [-2.3, 0, 0.58], 0.4);
    p.add('black', tube([[-2.29, 0, 0.53], [-2.08, 0, 0.44]], 0.01, 5));
  },
};

// ---------- Fiat 500 Topolino, 1936 ----------
const MOUSE_WHEEL: WheelSpec = { r: 0.29, w: 0.108, rim: 0.194, kind: 'disc', paint: 'second' };
const topolino: CarModel = {
  id: 'topolino', name: 'Fiat 500 “Topolino”', year: '1936', long: 3.25, high: 1.38,
  about: 'The little mouse: two seats, 570 cubic centimetres and a cloth roof that rolls back.',
  paints: [{ name: 'Cream and red', paint: '#c9b98d', second: '#7c1a16', guard: '#1a0e0c' }, { name: 'Light blue', paint: '#6f8ea0', second: '#d6cba8', guard: '#20303a' }, { name: 'Dark red', paint: '#6b1a18', second: '#cbbf9b', guard: '#130b0b' }, { name: 'Grey green', paint: '#66705c', second: '#a9a68c', guard: '#1b1f18' }],
  axles: [{ x: 1.0, y: 0.545, spec: MOUSE_WHEEL, steers: true }, { x: -1.0, y: 0.54, spec: MOUSE_WHEEL }],
  signs: { number: numberPlate('62 951') },
  build(p) {
    const shell = new Shell({ slices: [{ z: 0.27, f: 0.44, r: -1.36, w: 0.47, cr: 0.24 }, { z: 0.42, f: 0.44, r: -1.5, w: 0.53, cr: 0.3 }, { z: 0.64, f: 0.41, r: -1.48, w: 0.555, cr: 0.34 }, { z: 0.86, f: 0.34, r: -1.3, w: 0.548, cr: 0.36 }, { z: 1.05, f: 0.21, r: -1.06, w: 0.51, cr: 0.36 }, { z: 1.22, f: 0.08, r: -0.82, w: 0.455, cr: 0.34 }], dome: 0.15, slim: [0.12, 0.16], bow: [0.04, 0.06] });
    cabin(p, shell, [
      { on: 'side', points: [[-0.6, 0.9], [0.12, 0.89], [-0.06, 1.2], [-0.52, 1.2]], r: 0.05 }, { on: 'front', points: across(0.41, 0.35, 0.92, 1.21), r: 0.05 }, { on: 'rear', points: across(0.22, 0.2, 1.04, 1.2), r: 0.06 },
      { on: 'side', points: Array.from({ length: 14 }, (_, i): P2 => { const a = (i / 14) * Math.PI * 2; return [-1 + Math.cos(a) * 0.335, 0.295 + Math.sin(a) * 0.335]; }), r: 0.02, trim: null, open: true }],
    { roof: { x0: -0.74, x1: 0.02, w: 0.36 }, step: 0.022 });
    // Seams of the cloth, and the straps that hold it when it is rolled back.
    const crown = (x: number, y: number): P3 => { const q = (Math.abs(x + 0.37) / 0.45) ** 2.2 + (Math.abs(y) / 0.45) ** 2.2; return [x, y, 1.226 + 0.15 * Math.sqrt(Math.max(0, 1 - Math.min(1, q) ** 1.2))]; };
    for (const x of [-0.62, -0.46, -0.3, -0.14]) p.add('canvas', tube(Array.from({ length: 11 }, (_, i) => crown(x, -0.3 + i * 0.06)), 0.007, 6));
    door(p, shell, [[-0.66, 0.34], [0.33, 0.34], [0.27, 0.86], [-0.03, 1.235], [-0.57, 1.235], [-0.67, 0.86]], { handle: [0.18, 0.82], hinge: -0.66, hinges: [0.48, 0.78] });
    const ribs: Rib[] = [{ x: 1.26, w: 0.2, low: 0.32, shoulder: 0.62, top: 0.83, e: 2 }, { x: 0.95, w: 0.29, low: 0.29, shoulder: 0.66, top: 0.89, e: 2.1 }, { x: 0.5, w: 0.44, low: 0.28, shoulder: 0.68, top: 0.93, e: 2.3 }, { x: 0.24, w: 0.5, low: 0.28, shoulder: 0.69, top: 0.945, e: 2.5 }];
    bonnet(p, { ribs, back: 0.52, lean: 0.34, slits: [0.62, 0.9, 0.52, 0.68, 8] });
    radiator(p, { ...ribs[0], x: 1.26, w: 0.205, top: 0.835 }, { frame: 0.022, bars: 5, across: 13, lean: 0.34, cap: null });
    fender(p, { path: [[1.44, 0.32], [1.42, 0.5], [1.27, 0.65], [1.0, 0.7], [0.74, 0.6], [0.56, 0.42], [0.44, 0.29], [0.32, 0.25]], y0: [[0, 0.34], [0.35, 0.28], [0.7, 0.42], [1, 0.46]], y1: [[0, 0.61], [0.7, 0.637], [1, 0.6]], crown: 0.1, drop: 0.12 }, 'paint');
    fender(p, { path: [[-0.6, 0.25], [-0.64, 0.4], [-0.75, 0.59], [-1.0, 0.7], [-1.27, 0.63], [-1.45, 0.46], [-1.52, 0.3]], y0: 0.46, y1: [[0, 0.6], [0.3, 0.637], [0.8, 0.62], [1, 0.55]], crown: 0.085, drop: 0.1 }, 'paint');
    p.add('black', box([-0.12, 0.52, 0.255], [0.96, 0.17, 0.02], 0.007), true);
    for (const s of [1, -1]) lamp(p, [0.98, s * 0.36, 0.77], 0.082, { deep: 0.2, stuff: 'paint' }), tail(p, [-1.44, s * 0.5, 0.56], 0.028);
    bumper(p, 1.56, 0.56, [0.35], 0.24, 1.25); bumper(p, -1.69, 0.54, [0.35], 0.24, -1.4);
    spare(p, MOUSE_WHEEL, [-1.55, 0, 0.62], [-1, 0, 0.42]);
    chassis(p, { front: 1.0, rear: -1.0, x0: 1.2, x1: -1.4, y: 0.27, z: 0.31, track: 0.49, hub: 0.29, beam: 0.07 });
    p.add('carpet', box([-0.35, 0, 0.32], [1.5, 0.92, 0.02], 0));
    seat(p, -0.2, 0.23, 0.52, 0.4, { back: 0.46, deep: 0.42 }); seat(p, -0.2, -0.23, 0.52, 0.4, { back: 0.46, deep: 0.42 });
    p.add('canvas', box([-0.85, 0, 0.6], [0.4, 0.8, 0.2], 0.07));
    dashboard(p, 0.26, 0.4, 0.83, 'paint');
    steering(p, [0.03, 0.23, 0.82], 0.18, 0.55, [0.42, 0.23, 0.5]);
    wipers(p, shell, [{ y: 0.17, z: 0.92, to: [0.22, 1.05] }]);
    mirror(p, [0.36, 0.7, 0.98], [0.32, 0.53, 0.88], 0.045);
    plates(p, [1.52, 0, 0.47], [-1.78, 0, 0.5], 0.34);
    p.add('black', tube([[-1.77, 0, 0.46], [-1.45, 0, 0.38]], 0.008, 5));
  },
};

// ---------- Bakery van, 1933 ----------
const VAN_WHEEL: WheelSpec = { r: 0.375, w: 0.15, rim: 0.248, kind: 'spokes', spokes: 12, paint: 'second' };
const van: CarModel = {
  id: 'van', name: 'Bakery delivery van', year: '1933', long: 4.35, high: 2.02,
  about: 'Out of the oven at four, at every door by seven. Painted by a sign writer, with the bread in trays behind the driver.',
  paints: [{ name: 'Cream and green', paint: '#d5c9a3', second: '#1f4a36', guard: '#0e1512' }, { name: 'Blue and cream', paint: '#2d5270', second: '#d8cca6', guard: '#0c1116' }, { name: 'Ochre and brown', paint: '#c08a3a', second: '#432a1a', guard: '#17100b' }],
  axles: [{ x: 1.35, y: 0.7, spec: VAN_WHEEL, steers: true }, { x: -1.35, y: 0.7, spec: VAN_WHEEL }],
  signs: {
    number: numberPlate('47 529'),
    side: { size: [1024, 512], draw(g, w, h) {
      g.strokeStyle = '#7d3a16'; g.lineWidth = 8;
      g.beginPath(); g.roundRect(14, 14, w - 28, h - 28, 46); g.stroke();
      g.lineWidth = 2.5; g.beginPath(); g.roundRect(30, 30, w - 60, h - 60, 34); g.stroke();
      write(g, 'FORN DE PA', w / 2, 104, 660, 88, '#7d3a16');
      write(g, 'L’Espiga', w / 2, 250, 720, 190, '#8f1c18', 'italic 700', '"Snell Roundhand", "Apple Chancery", "Brush Script MT", cursive');
      write(g, 'PA DE PAGÈS · COQUES · ENSAÏMADES', w / 2, 394, 800, 44, '#4a2a14');
      write(g, 'Carrer del Pi, 14   ·   Tel. 21 407', w / 2, 448, 700, 34, '#4a2a14', '500');
      // An ear of wheat on each side.
      for (const s of [1, -1]) for (let i = 0; i < 9; i++) for (const q of [1, -1]) { g.save(); g.translate(w / 2 + s * 420, 210 + i * 21); g.rotate(q * 0.6); g.fillStyle = '#b9862a'; g.beginPath(); g.ellipse(q * 13, -7, 7, 17, 0, 0, 7); g.fill(); g.restore(); }
      for (const s of [1, -1]) { g.strokeStyle = '#b9862a'; g.lineWidth = 4; g.beginPath(); g.moveTo(w / 2 + s * 420, 190); g.lineTo(w / 2 + s * 420, 440); g.stroke(); }
    } },
    head: { size: [768, 128], draw(g, w, h) { write(g, 'PA CALENT CADA DIA', w / 2, h / 2 + 5, w - 50, 86, '#8f1c18'); } },
  },
  build(p) {
    const shell = new Shell({ slices: [{ z: 0.5, f: 0.56, r: -1.98, w: 0.69, cr: 0.1 }, { z: 0.66, f: 0.55, r: -2.0, w: 0.76, cr: 0.1 }, { z: 1.16, f: 0.48, r: -2.0, w: 0.785, cr: 0.1 }, { z: 1.76, f: 0.36, r: -1.98, w: 0.775, cr: 0.1 }], dome: 0.2, slim: [0.13, 0.02], bow: [0.02, 0.03] });
    cabin(p, shell, [
      { on: 'side', points: rect(-0.33, 0.24, 1.24, 1.66, 0, -0.06), r: 0.04 }, { on: 'front', points: across(0.53, 0.51, 1.24, 1.68), r: 0.04, wide: 0.012 },
      { on: 'rear', points: [[0.08, 1.24], [0.5, 1.24], [0.5, 1.6], [0.08, 1.6]], r: 0.06 }, { on: 'rear', points: [[-0.5, 1.24], [-0.08, 1.24], [-0.08, 1.6], [-0.5, 1.6]], r: 0.06 }],
    { panels: [{ points: rect(-1.88, 0.46, 0.52, 0.8), r: 0.03, stuff: 'second' }] });
    door(p, shell, rect(-0.39, 0.34, 0.56, 1.71, 0, -0.03), { handle: [-0.29, 1.12], hinge: 0.35, hinges: [0.72, 1.08] });
    // The doors at the back.
    const back = (y: number, z: number, o = 0.004): P3 => [shell.x(y, z, false) - o, y, z];
    p.add('dark', tube([back(0, 0.56), back(0, 1.2), back(0, 1.74)], 0.0045, 5));
    for (const s of [1, -1]) {
      p.add('dark', tube([back(s * 0.01, 1.74), back(s * 0.3, 1.74), back(s * 0.62, 1.74), back(s * 0.62, 1.2), back(s * 0.62, 0.56), back(s * 0.3, 0.56), back(s * 0.01, 0.56)], 0.0045, 5));
      for (const z of [0.76, 1.12, 1.64]) p.add('steel', box([-2.01, s * 0.56, z], [0.018, 0.2, 0.03], 0.005));
    }
    p.add('chrome', tube([[-2.045, 0.06, 1.02], [-2.045, 0.06, 1.18]], 0.009, 7)).add('chrome', box([-2.02, 0.06, 1.1], [0.05, 0.03, 0.04], 0.006));
    both(p, 'side', -1.16, 0.789, 1.24, 1.42, 0.71);
    p.add('sign:head', picture([shell.x(0, 1.735, true) + 0.022, 0, 1.79], 0.7, 0.117, [1, 0, 0.35]));
    for (const s of [1, -1]) for (const z of [0.82, 1.735]) p.add('second', tube(Array.from({ length: 34 }, (_, i): P3 => shell.on('side', [0.36 - (i / 33) * 2.24, z], 0.004, s)), 0.01, 6));
    const ribs: Rib[] = [{ x: 1.36, w: 0.27, low: 0.56, shoulder: 0.93, top: 1.15, e: 2.6 }, { x: 0.9, w: 0.36, low: 0.54, shoulder: 0.96, top: 1.18, e: 2.6 }, { x: 0.55, w: 0.54, low: 0.52, shoulder: 0.98, top: 1.21, e: 2.8 }, { x: 0.28, w: 0.66, low: 0.51, shoulder: 0.99, top: 1.22, e: 3 }];
    bonnet(p, { ribs, back: 0.6, slits: [0.74, 1.22, 0.66, 0.9, 13] });
    radiator(p, { ...ribs[0], x: 1.36, w: 0.28, top: 1.165 }, { frame: 0.046, cap: 'plain', stuff: 'chrome' });
    fender(p, { path: [[1.83, 0.5], [1.78, 0.71], [1.6, 0.86], [1.34, 0.9], [1.08, 0.81], [0.86, 0.6], [0.68, 0.43], [0.56, 0.38]], y0: [[0, 0.5], [0.35, 0.4], [0.7, 0.48], [1, 0.58]], y1: 0.86, crown: 0.075, drop: 0.08 });
    fender(p, { path: [[-0.83, 0.38], [-0.91, 0.56], [-1.07, 0.79], [-1.34, 0.9], [-1.62, 0.81], [-1.79, 0.6], [-1.85, 0.45]], y0: 0.62, y1: 0.87, crown: 0.06, drop: 0.08 });
    board(p, 0.62, -0.88, 0.58, 0.87, 0.385);
    p.add('guard', box([-0.12, 0.6, 0.45], [1.6, 0.03, 0.15], 0.01), true);
    lampBar(p, 1.48, 0.37, 0.88, 0.6);
    for (const s of [1, -1]) lamp(p, [1.54, s * 0.37, 0.885], 0.112);
    tail(p, [-2.05, 0.7, 0.62], 0.042, [-1.95, 0.66, 0.6]);
    bumper(p, 2.06, 0.78, [0.47], 0.3, 1.5);
    spare(p, VAN_WHEEL, [0.86, 0.76, 0.86], [0, 1, 0]);
    chassis(p, { front: 1.35, rear: -1.35, x0: 1.62, x1: -1.9, y: 0.36, z: 0.46, track: 0.64, hub: 0.375 });
    p.add('wood', box([-0.72, 0, 0.55], [2.5, 1.34, 0.03], 0));
    seat(p, -0.12, 0.31, 0.88, 0.5); seat(p, -0.12, -0.31, 0.88, 0.5);
    dashboard(p, 0.42, 0.52, 1.13, 'black');
    steering(p, [0.16, 0.31, 1.16], 0.21, 0.74, [0.52, 0.31, 0.64]);
    // Racks with loaves and long bread.
    for (let k = 0; k < 4; k++) {
      const z = 0.68 + k * 0.26;
      p.add('wood', box([-1.22, 0, z], [1.36, 1.3, 0.02], 0.004)).add('wood', box([-1.9, 0, z + 0.03], [0.02, 1.3, 0.07], 0.004));
      for (let i = 0; i < 6; i++) for (let j = 0; j < 5; j++) if ((i * 7 + j * 3 + k) % 9) p.add('leather', k % 2 ? ball([-1.78 + i * 0.22, -0.52 + j * 0.26, z + 0.055], [0.095, 0.105, 0.058], 10) : ball([-1.78 + i * 0.22, -0.52 + j * 0.26, z + 0.045], [0.045, 0.125, 0.036], 8));
    }
    for (const x of [-0.56, -1.88]) for (const s of [1, -1]) p.add('wood', box([x, s * 0.65, 1.12], [0.04, 0.03, 1.1], 0.004));
    wipers(p, shell, [{ y: 0.26, z: 1.66, to: [0.18, 1.42] }]);
    mirror(p, [0.46, 0.99, 1.4], [0.4, 0.75, 1.28]);
    plates(p, [2.09, 0, 0.62], [-2.06, 0.3, 0.52], 0.38);
  },
};

// ---------- ZIS-5 lorry, 1937 ----------
const LORRY_WHEEL: WheelSpec = { r: 0.46, w: 0.2, rim: 0.29, kind: 'truck', paint: 'paint' };
const lorry: CarModel = {
  id: 'zis5', name: 'ZIS-5 lorry', year: '1937', long: 6.1, high: 2.2,
  about: 'Three tonnes from Moscow by ship. The Republic had them by the hundred: the front, the ports and the harvest rode on them.',
  paints: [{ name: 'Army green', paint: '#3c4430', guard: '#33392a' }, { name: 'Dark grey', paint: '#43474a', guard: '#2a2d2f' }, { name: 'Union red', paint: '#6a2019', guard: '#1b1412' }, { name: 'Dusty blue', paint: '#3e5566', guard: '#1b2228' }],
  axles: [{ x: 1.905, y: 0.77, spec: LORRY_WHEEL, steers: true }, { x: -1.905, y: 0.84, spec: { ...LORRY_WHEEL, twin: true } }],
  signs: { number: numberPlate('60 418'), door: { size: [384, 256], draw(g, w, h) { write(g, 'TRANSPORTS', w / 2, 62, w - 30, 54, '#e4dcc0'); write(g, 'Nº 27', w / 2, 150, w - 60, 100, '#e4dcc0'); write(g, 'TARA 3.100 K', w / 2, 226, w - 50, 34, '#e4dcc0', '500'); } } },
  build(p) {
    // The cab: planks and plates, flat all round.
    const shell = new Shell({ slices: [{ z: 0.86, f: 0.72, r: -0.42, w: 0.78, cf: 0.04, cr: 0.05 }, { z: 1.42, f: 0.71, r: -0.42, w: 0.8, cf: 0.04, cr: 0.05 }, { z: 2.06, f: 0.62, r: -0.42, w: 0.78, cf: 0.05, cr: 0.05 }], dome: 0.12, slim: [0.05, 0] });
    cabin(p, shell, [
      { on: 'side', points: rect(-0.2, 0.44, 1.46, 1.96, 0, -0.03), r: 0.02, trim: 'paint', wide: 0.012 }, { on: 'front', points: across(0.62, 0.61, 1.5, 1.98), r: 0.02, trim: 'paint', wide: 0.014 },
      { on: 'rear', points: across(0.26, 0.26, 1.58, 1.86), r: 0.03, trim: 'black' }], { roof: { x0: -0.36, x1: 0.56, w: 0.7 } });
    door(p, shell, rect(-0.28, 0.52, 0.92, 2.01, 0, -0.03), { r: 0.02, handle: [-0.17, 1.32], hinge: 0.53, hinges: [1.02, 1.36, 1.82] });
    for (const s of [1, -1]) for (const z of [1.02, 1.14, 1.26]) p.add('dark', tube([[-0.26, s * (shell.y(-0.26, z) + 0.001), z], [0.1, s * (shell.y(0.1, z) + 0.001), z], [0.5, s * (shell.y(0.5, z) + 0.001), z]], 0.0028, 4));
    p.add('paint', box([0.79, 0, 2.0], [0.24, 1.5, 0.02], 0.006)); // over the windscreen
    p.add('dark', tube([[shell.x(0, 1.52, true) + 0.002, 0, 1.5], [shell.x(0, 1.96, true) + 0.002, 0, 1.98]], 0.012, 6));
    both(p, 'door', 0.12, 0.806, 1.14, 0.42, 0.28);
    const ribs: Rib[] = [{ x: 2.05, w: 0.34, low: 0.86, shoulder: 1.26, top: 1.42, e: 4 }, { x: 1.4, w: 0.41, low: 0.86, shoulder: 1.29, top: 1.45, e: 4 }, { x: 0.86, w: 0.55, low: 0.86, shoulder: 1.32, top: 1.48, e: 4 }, { x: 0.66, w: 0.66, low: 0.86, shoulder: 1.33, top: 1.485, e: 4.5 }];
    bonnet(p, { ribs, back: 0.88, slits: [1.02, 1.9, 0.94, 1.2, 14], strip: 'black' });
    radiator(p, { ...ribs[0], x: 2.05, w: 0.36, top: 1.44, low: 0.78 }, { frame: 0.055, stuff: 'paint', bars: 9, bar: 'black', cap: 'plain', thick: 0.1 });
    // Mudguards folded from flat plate: no money for curves.
    const fold = (pts: P2[], y0: number, y1: number, both_ = true) => { for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), at: P3 = [(a[0] + b[0]) / 2, (y0 + y1) / 2, (a[1] + b[1]) / 2]; p.add('guard', turned(box(at, [l + 0.006, y1 - y0, 0.012], 0.003), 'y', Math.atan2(-(b[1] - a[1]), b[0] - a[0]), at), both_).add('guard', turned(box([at[0], y1, at[2] - 0.02], [l + 0.004, 0.012, 0.05], 0.003), 'y', Math.atan2(-(b[1] - a[1]), b[0] - a[0]), [at[0], y1, at[2]]), both_); } };
    fold([[2.5, 0.72], [2.38, 1.03], [1.66, 1.06], [1.28, 0.9], [0.92, 0.66], [0.72, 0.62]], 0.42, 1.0);
    fold([[0.72, 0.62], [-0.42, 0.62]], 0.72, 1.0);
    p.add('guard', box([0.15, 0.74, 0.74], [1.14, 0.02, 0.24], 0.004), true);
    p.add('chrome', tube([[2.24, -0.62, 1.05], [2.24, 0.62, 1.05]], 0.016, 7));
    for (const s of [1, -1]) lamp(p, [2.32, s * 0.55, 1.15], 0.11, { stuff: 'paint' }), p.add('black', tube([[2.24, s * 0.55, 1.05], [2.25, s * 0.55, 1.12]], 0.013, 6));
    // Beam and hooks for towing.
    p.add('black', box([2.62, 0, 0.68], [0.07, 1.72, 0.15], 0.012));
    for (const s of [1, -1]) { p.add('black', box([2.35, s * 0.42, 0.68], [0.5, 0.06, 0.12], 0.006)); p.add('steel', tube(bent([[2.66, s * 0.5, 0.66], [2.76, s * 0.5, 0.66], [2.76, s * 0.5, 0.74], [2.69, s * 0.5, 0.74]], 10), 0.013, 7)); }
    // The bed: planks on beams, with sides that fold down.
    const x0 = -0.56, x1 = -3.42, w = 1.03, z = 1.08, long = x0 - x1, mid = (x0 + x1) / 2;
    for (let i = 0; i < 10; i++) p.add('wood', box([mid, -w + 0.103 + i * 0.206, z], [long, 0.2, 0.035], 0.004));
    for (let i = 0; i < 6; i++) p.add('wood', box([x0 - 0.2 - i * 0.49, 0, z - 0.08], [0.09, w * 1.96, 0.11], 0.005));
    for (let k = 0; k < 3; k++) {
      const zz = z + 0.115 + k * 0.193;
      for (const s of [1, -1]) p.add('paint', box([mid, s * w, zz], [long, 0.03, 0.185], 0.004));
      for (const x of [x0, x1]) p.add('paint', box([x, 0, zz], [0.03, w * 2 - 0.02, 0.185], 0.004));
    }
    for (const s of [1, -1]) for (const x of [x0 - 0.05, x0 - 0.98, x0 - 1.9, x1 + 0.05]) { p.add('black', box([x, s * (w + 0.021), z + 0.28], [0.05, 0.012, 0.64], 0.003)); for (const zz of [0.12, 0.31, 0.5]) p.add('steel', ball([x, s * (w + 0.03), z + zz], [0.011, 0.007, 0.011], 6)); p.add('steel', lathe([[-0.045, 0.014], [0.045, 0.014]], [x, s * (w + 0.026), z - 0.02], 'x', 8)); }
    for (const y of [-0.7, 0, 0.7]) p.add('black', box([x1 - 0.021, y, z + 0.28], [0.012, 0.05, 0.64], 0.003));
    // What it carries: sacks, crates and a drum.
    for (const [x, y, dz, a] of [[-0.98, -0.6, 0, 0.1], [-0.98, 0.02, 0, -0.1], [-1.0, 0.62, 0, 0.2], [-1.5, -0.55, 0, -0.2], [-1.52, 0.1, 0, 0.05], [-1.2, -0.28, 0.2, 0.3], [-1.24, 0.4, 0.2, -0.2]] as const) p.add('lining', turned(ball([x, y, z + 0.14 + dz], [0.23, 0.31, 0.125], 14), 'z', a, [x, y, 0])).add('lining', ball([x + 0.02, y + 0.31, z + 0.15 + dz], [0.05, 0.05, 0.035], 8));
    for (const [x, y, dz] of [[-2.2, 0.55, 0], [-2.2, -0.05, 0], [-2.21, 0.28, 0.41], [-2.95, 0.6, 0]] as const) { for (let k = 0; k < 3; k++) for (const s of [1, -1]) p.add('wood', box([x, y + s * 0.26, z + 0.09 + k * 0.128 + dz], [0.6, 0.016, 0.115], 0.003)).add('wood', box([x + s * 0.3, y, z + 0.09 + k * 0.128 + dz], [0.016, 0.52, 0.115], 0.003)); p.add('wood', box([x, y, z + 0.41 + dz], [0.61, 0.54, 0.016], 0.003)); }
    p.add('second', lathe([[0, 0.001], [0.002, 0.28], [0.02, 0.29], [0.26, 0.285], [0.28, 0.3], [0.3, 0.285], [0.56, 0.285], [0.58, 0.3], [0.6, 0.285], [0.84, 0.29], [0.86, 0.28], [0.845, 0.27], [0.845, 0.001]], [-2.9, -0.55, z + 0.02], 'z', 28));
    chassis(p, { front: 1.905, rear: -1.905, x0: 2.55, x1: -3.3, y: 0.42, z: 0.8, track: 0.7, hub: 0.46, beam: 0.17, pipe: 0.55 });
    spare(p, LORRY_WHEEL, [-2.85, 0, 0.6], [0, 0.02, -1]);
    p.add('black', box([-0.62, 0.72, 0.72], [0.62, 0.36, 0.34], 0.03)).add('steel', lathe([[0, 0.05], [0.03, 0.05], [0.035, 0.001]], [-0.45, 0.72, 0.89], 'z', 16));
    p.add('wood', box([-0.62, -0.74, 0.72], [0.66, 0.32, 0.28], 0.006));
    seat(p, 0.0, 0, 1.2, 1.3, { stuff: 'leather', n: 3 });
    p.add('wood', box([0.14, 0, 0.88], [1.1, 1.46, 0.03], 0));
    dashboard(p, 0.62, 0.68, 1.42, 'steel', 0.05);
    steering(p, [0.32, 0.36, 1.48], 0.24, 0.95, [0.6, 0.36, 0.96]);
    wipers(p, shell, [{ y: 0.32, z: 1.95, to: [0.24, 1.72] }]);
    tail(p, [-3.46, 0.8, 0.9], 0.05, [-3.3, 0.7, 0.86]);
    mirror(p, [0.72, 1.02, 1.72], [0.66, 0.79, 1.6], 0.065);
    plates(p, [2.67, 0, 0.7], [-3.47, 0.35, 0.86]);
  },
};

// ---------- City bus, 1934 ----------
const BUS_WHEEL: WheelSpec = { r: 0.47, w: 0.21, rim: 0.29, kind: 'truck', paint: 'second' };
const bus: CarModel = {
  id: 'bus', name: 'City bus', year: '1934', long: 8.3, high: 2.95,
  about: 'Twenty-eight seats of varnished wood, straps for the rest, and a conductor with a roll of tickets.',
  paints: [{ name: 'Red and cream', paint: '#7d1b17', second: '#d6c8a0', guard: '#0d0c0c' }, { name: 'Green and cream', paint: '#254c38', second: '#d6cca8', guard: '#0b0f0d' }, { name: 'Blue and white', paint: '#24476b', second: '#d2d0c4', guard: '#0b0e12' }],
  axles: [{ x: 2.35, y: 0.88, spec: BUS_WHEEL, steers: true }, { x: -2.35, y: 0.86, spec: { ...BUS_WHEEL, twin: true } }],
  signs: {
    number: numberPlate('49 260'),
    front: text('GRÀCIA · PL. CATALUNYA · PORT', '#f2ecd8', '#111315', [1024, 112]), line: text('B', '#8f1c18', '#f0ead6', [128, 128]),
    side: { size: [1536, 128], draw(g, w, h) { write(g, 'AUTOBUSOS DE BARCELONA', w / 2, h / 2 + 5, w - 80, 78, '#d9bf72'); } },
    advert: { size: [1024, 150], draw(g, w, h) { g.fillStyle = '#e9dfbd'; g.fillRect(0, 0, w, h); g.strokeStyle = '#1c3f6b'; g.lineWidth = 8; g.strokeRect(8, 8, w - 16, h - 16); write(g, 'XOCOLATA DEL MIG MÓN', w / 2, h / 2 + 5, w - 90, 82, '#1c3f6b'); } },
  },
  build(p) {
    const shell = new Shell({ slices: [{ z: 0.62, f: 1.62, r: -3.92, w: 1.04, cf: 0.12, cr: 0.36 }, { z: 0.9, f: 1.62, r: -4.02, w: 1.12, cf: 0.12, cr: 0.42 }, { z: 1.5, f: 1.58, r: -4.02, w: 1.135, cf: 0.14, cr: 0.46 }, { z: 2.42, f: 1.4, r: -3.92, w: 1.1, cf: 0.16, cr: 0.46 }], dome: 0.34, slim: [0.05, 0.03], bow: [0.05, 0.06] });
    const row = [0.78, 0.02, -0.74, -1.5, -2.26].map((x) => rect(x - 0.68, x, 1.56, 2.3));
    cabin(p, shell, [
      ...row.map((points) => ({ on: 'side' as const, points, r: 0.05 })), { on: 'side', points: rect(0.92, 1.4, 1.56, 2.3, 0, -0.08), r: 0.05 }, { on: 'side', points: rect(-3.56, -3.04, 1.56, 2.3), r: 0.09 },
      { on: 'front', points: [[0.03, 1.6], [0.88, 1.6], [0.86, 2.2], [0.03, 2.2]], r: 0.04, wide: 0.012 }, { on: 'front', points: [[-0.88, 1.6], [-0.03, 1.6], [-0.03, 2.2], [-0.86, 2.2]], r: 0.04, wide: 0.012 },
      { on: 'rear', points: across(0.5, 0.48, 1.62, 2.16), r: 0.1 }], { split: [1.47, 'second'], step: 0.04 });
    for (const s of [1, -1]) {
      for (const [z, r, stuff] of [[1.47, 0.014, 'chrome'], [1.0, 0.011, 'second'], [2.4, 0.016, 'paint']] as [number, number, Stuff][]) p.add(stuff, tube(Array.from({ length: 60 }, (_, i): P3 => shell.on('side', [1.34 - (i / 59) * 4.84, z], 0.004, s)), r, 7));
      // Rain rail, and the bars across the lower part of the windows.
      for (const x of [0.78, 0.02, -0.74, -1.5, -2.26]) p.add('brass', tube([shell.on('side', [x - 0.04, 1.72], -0.03, s), shell.on('side', [x - 0.64, 1.72], -0.03, s)], 0.007, 6));
    }
    // The doors: the driver's, and folding ones for the passengers on the right.
    door(p, shell, rect(0.86, 1.47, 0.7, 2.36, 0, -0.06), { handle: [0.95, 1.4] });
    door(p, shell, rect(-3.62, -2.99, 0.7, 2.36), {});
    for (const s of [1, -1]) p.add('dark', tube([shell.on('side', [-3.3, 0.72], 0.001, s), shell.on('side', [-3.3, 1.5], 0.001, s)], 0.006, 5)), p.add('brass', tube([shell.on('side', [-3.7, 1.15], 0.04, s), shell.on('side', [-3.7, 1.9], 0.04, s)], 0.013, 8)), p.add('black', box([-3.3, s * 1.09, 0.5], [0.66, 0.26, 0.04], 0.01));
    both(p, 'side', -0.75, 1.142, 1.24, 2.9, 0.24);
    const ribs: Rib[] = [{ x: 2.72, w: 0.36, low: 0.72, shoulder: 1.18, top: 1.46, e: 2.7 }, { x: 2.1, w: 0.47, low: 0.7, shoulder: 1.22, top: 1.5, e: 2.8 }, { x: 1.66, w: 0.66, low: 0.66, shoulder: 1.25, top: 1.54, e: 3 }, { x: 1.46, w: 0.78, low: 0.66, shoulder: 1.26, top: 1.55, e: 3.4 }];
    bonnet(p, { ribs, back: 1.72, slits: [1.88, 2.56, 0.84, 1.12, 14] });
    radiator(p, { ...ribs[0], x: 2.72, w: 0.38, top: 1.48, low: 0.66 }, { frame: 0.06, bars: 15, cap: 'plain', thick: 0.09 });
    fender(p, { path: [[2.98, 0.5], [2.95, 0.8], [2.72, 1.04], [2.36, 1.1], [2.0, 0.98], [1.74, 0.76], [1.56, 0.62]], y0: [[0, 0.62], [0.35, 0.5], [0.8, 0.62], [1, 0.76]], y1: 1.09, crown: 0.09, drop: 0.11 });
    fender(p, { path: [[-1.72, 0.52], [-1.78, 0.72], [-1.98, 0.98], [-2.35, 1.1], [-2.72, 0.98], [-2.92, 0.72], [-2.98, 0.52]], y0: 0.98, y1: 1.2, crown: 0.06, drop: 0.07 });
    lampBar(p, 2.88, 0.54, 1.06, 0.84);
    for (const s of [1, -1]) lamp(p, [2.95, s * 0.54, 1.08], 0.13), tail(p, [-4.02, s * 0.74, 0.86], 0.05), p.add('red', ball([1.35, s * 0.82, 2.56], [0.03, 0.03, 0.03], 8));
    bumper(p, 3.32, 1.02, [0.58], 0.44, 2.9); bumper(p, -4.24, 1.0, [0.58], 0.5, -3.7);
    // Where it goes.
    const top = shell.x(0, 2.36, true);
    p.add('black', box([top + 0.02, 0, 2.36], [0.08, 1.42, 0.2], 0.02)).add('sign:front', picture([top + 0.0615, 0, 2.36], 1.34, 0.147, [1, 0, 0]));
    p.add('sign:line', picture([top + 0.2, 0, 2.63], 0.24, 0.24, [1, 0, 0])).add('black', lathe([[-0.02, 0.001], [-0.018, 0.17], [-0.002, 0.17], [-0.0015, 0.001]], [top + 0.2, 0, 2.63], 'x', 4)).add('black', box([top + 0.1, 0, 2.52], [0.2, 0.03, 0.03], 0.006));
    // Advertisements along the roof, and vents.
    for (const s of [1, -1]) { p.add('wood', box([-1.4, s * 0.86, 2.74], [3.1, 0.02, 0.36], 0.004)).add('sign:advert', picture([-1.4, s * 0.872, 2.74], 2.4, 0.34, [0, s, 0])); for (const x of [-0.1, -2.7]) p.add('steel', tube([[x, s * 0.85, 2.72], [x, s * 0.5, 2.7]], 0.012, 6)); }
    for (const x of [0.6, -0.9, -2.4]) p.add('second', ball([x, 0, 2.76], [0.24, 0.19, 0.08], 16));
    // Ladder and rail at the back.
    for (const y of [0.62, 0.86]) p.add('steel', tube(bent([[-3.98, y, 0.95], [-4.06, y, 1.6], [-3.98, y, 2.4], [-3.7, y, 2.62]], 14), 0.011, 6));
    for (let i = 0; i < 6; i++) p.add('steel', tube([[-4.04 + Math.abs(i - 2) * 0.012, 0.62, 1.05 + i * 0.25], [-4.04 + Math.abs(i - 2) * 0.012, 0.86, 1.05 + i * 0.25]], 0.01, 6));
    chassis(p, { front: 2.35, rear: -2.35, x0: 3.0, x1: -3.85, y: 0.48, z: 0.62, track: 0.78, hub: 0.47, beam: 0.18, tank: [0.7, 0.9, 0.24] });
    p.add('wood', box([-1.25, 0, 0.8], [5.4, 2.04, 0.04], 0));
    // Benches of slats, two by two; the poles, straps and lamps.
    const bench = (x: number, y: number) => { for (let i = 0; i < 5; i++) p.add('wood', box([x - 0.18 + i * 0.09, y, 1.24], [0.075, 0.84, 0.02], 0.004)); for (let i = 0; i < 5; i++) p.add('wood', turned(box([x - 0.25, y, 1.34 + i * 0.09], [0.018, 0.84, 0.075], 0.004), 'y', -0.12, [x - 0.23, y, 1.3])); for (const s of [1, -1]) p.add('steel', tube([[x + 0.16, y + s * 0.36, 1.23], [x + 0.16, y + s * 0.36, 0.82]], 0.014, 6)).add('steel', tube([[x - 0.2, y + s * 0.36, 1.23], [x - 0.24, y + s * 0.36, 0.82]], 0.014, 6)); p.add('brass', tube([[x - 0.29, y - 0.42, 1.8], [x - 0.29, y + 0.42, 1.8]], 0.013, 7)); };
    for (const x of [0.2, -0.55, -1.3, -2.05, -2.8]) for (const s of [1, -1]) if (x > -2.6) bench(x, s * 0.62);
    for (const s of [1, -1]) { p.add('brass', tube([[0.6, s * 0.32, 2.36], [-3.4, s * 0.32, 2.36]], 0.013, 7)); for (let i = 0; i < 11; i++) p.add('leather', tube([[0.4 - i * 0.36, s * 0.32, 2.35], [0.4 - i * 0.36, s * 0.32, 2.14]], 0.009, 5)); }
    for (const x of [0.62, -2.62, -3.3]) p.add('brass', tube([[x, 0.3, 0.82], [x, 0.3, 2.6]], 0.016, 8));
    seat(p, 0.98, 0.42, 1.24, 0.52);
    dashboard(p, 1.46, 0.75, 1.5, 'wood', 0.42);
    steering(p, [1.2, 0.42, 1.52], 0.26, 1.0, [1.48, 0.42, 0.94]);
    wipers(p, shell, [{ y: 0.46, z: 2.18, to: [0.38, 1.88] }, { y: -0.42, z: 2.18, to: [-0.5, 1.88] }]);
    mirror(p, [1.62, 1.38, 1.95], [1.5, 1.08, 1.8], 0.075);
    plates(p, [3.34, 0, 0.74], [-4.1, 0, 0.98]);
  },
};

// ---------- Motorbike with sidecar, 1935 ----------
const BIKE_WHEEL: WheelSpec = { r: 0.335, w: 0.09, rim: 0.245, kind: 'bike', spokes: 40, paint: 'black' };
const bike: CarModel = {
  id: 'sidecar', name: 'Motorbike with sidecar', year: '1935', long: 2.25, high: 1.1,
  about: 'Two flat cylinders of 750 cubic centimetres, and room for a passenger, the post, or a very proud dog.',
  paints: [{ name: 'Black, white lines', paint: '#0c0d0e', second: '#d8d4c4', guard: '#0b0c0d' }, { name: 'Dispatch green', paint: '#3d4632', second: '#20251a', guard: '#363e2c' }, { name: 'Maroon', paint: '#51171a', second: '#d2c394', guard: '#170b0c' }],
  axles: [{ x: 0.7, y: 0, spec: BIKE_WHEEL, steers: true, only: 1 }, { x: -0.68, y: 0, spec: BIKE_WHEEL, only: 1 }, { x: -0.52, y: -1.13, spec: BIKE_WHEEL, only: -1 }],
  signs: { number: numberPlate('58 702') },
  build(p) {
    // Frame of pressed steel and tubes.
    for (const s of [1, -1]) {
      p.add('paint', tube(bent([[0.36, s * 0.03, 0.8], [0.32, s * 0.08, 0.5], [0.2, s * 0.13, 0.26], [-0.3, s * 0.13, 0.25], [-0.68, s * 0.1, 0.335]], 24), 0.02, 9)).add('paint', tube(bent([[0.36, s * 0.03, 0.82], [0.05, s * 0.07, 0.72], [-0.3, s * 0.1, 0.62], [-0.68, s * 0.1, 0.36]], 20), 0.018, 9));
      // Fork, with the springs of the front wheel in it.
      p.add('paint', tube([[0.7, s * 0.075, 0.335], [0.6, s * 0.075, 0.6], [0.46, s * 0.075, 0.95]], [0.021, 0.024, 0.024], 10)).add('chrome', tube([[0.63, s * 0.075, 0.52], [0.59, s * 0.075, 0.63]], 0.029, 12));
      // The two cylinders, with their fins, pipes and covers.
      for (let i = 0; i < 9; i++) p.add('steel', lathe([[0, 0.05], [0.001, 0.085 - Math.abs(i - 5) * 0.002], [0.006, 0.085 - Math.abs(i - 5) * 0.002], [0.007, 0.05]].map(([a, b]): P2 => [s * a, b]), [0.1, s * (0.16 + i * 0.016), 0.36], 'y', 24));
      p.add('steel', box([0.1, s * 0.335, 0.36], [0.17, 0.08, 0.12], 0.03)).add('chrome', box([0.1, s * 0.378, 0.36], [0.12, 0.014, 0.08], 0.006));
      p.add('chrome', tube(bent([[0.17, s * 0.27, 0.34], [0.27, s * 0.27, 0.28], [0.2, s * 0.24, 0.18], [-0.2, s * 0.21, 0.165], [-0.55, s * 0.2, 0.19]], 24), 0.019, 9)).add('chrome', lathe([[-0.32, 0.012], [-0.31, 0.03], [-0.1, 0.042], [0.16, 0.036], [0.2, 0.02]], [-0.72, s * 0.2, 0.2], 'x', 18));
      p.add('dark', tube(bent([[0.02, s * 0.27, 0.42], [-0.12, s * 0.22, 0.46], [-0.16, s * 0.1, 0.42]], 8), 0.02, 8));
      p.add('rubber', box([-0.12, s * 0.24, 0.25], [0.28, 0.11, 0.02], 0.007)).add('steel', tube([[-0.12, s * 0.12, 0.24], [-0.12, s * 0.2, 0.24]], 0.014, 6));
      // Rubber for the knees.
      p.add('rubber', box([0.0, s * 0.137, 0.745], [0.2, 0.014, 0.09], 0.006));
    }
    p.add('steel', box([0.03, 0, 0.36], [0.4, 0.27, 0.26], 0.05)).add('steel', box([-0.28, 0, 0.36], [0.24, 0.2, 0.22], 0.05)).add('steel', lathe([[0, 0.11], [0.05, 0.1], [0.07, 0.05], [0.075, 0.001]], [0.22, 0, 0.36], 'x', 28)).add('dark', box([-0.02, 0, 0.53], [0.26, 0.14, 0.12], 0.03));
    p.add('steel', tube([[-0.38, -0.1, 0.34], [-0.68, -0.1, 0.335]], 0.02, 9)).add('steel', ball([-0.68, -0.09, 0.335], [0.09, 0.06, 0.09], 16));
    // The tank, a drop lying down.
    const tank = curve([[-0.3, 0.02], [-0.26, 0.07], [-0.12, 0.115], [0.1, 0.142], [0.28, 0.13], [0.38, 0.08], [0.41, 0.02]]);
    p.add('paint', sheet(Array.from({ length: 41 }, (_, i): P3[] => { const x = -0.3 + (i / 40) * 0.71, r = tank(x); return Array.from({ length: 29 }, (_, k): P3 => { const a = (k / 28) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [x, Math.sign(c) * Math.abs(c) ** 0.8 * r, 0.765 + Math.sign(s) * Math.abs(s) ** 0.8 * r * (s > 0 ? 0.85 : 0.6) + 0.05 * x]; }); }), [0.05, 0, 0.765]));
    for (const s of [1, -1]) p.add('second', tube(Array.from({ length: 26 }, (_, i): P3 => { const x = -0.2 + (i / 25) * 0.54; return [x, s * tank(x) * 0.93, 0.8 + 0.05 * x]; }), 0.0035, 5));
    p.add('chrome', lathe([[0, 0.034], [0.014, 0.034], [0.022, 0.02], [0.024, 0.001]], [0.18, 0, 0.892], 'z', 18));
    // Saddle on springs, handlebar, lamp and horn.
    p.add('leather', sheet(Array.from({ length: 17 }, (_, i): P3[] => { const k = i / 16, x = -0.16 - k * 0.32, w = 0.05 + 0.11 * Math.sin(k * 1.9) ** 1.5; return Array.from({ length: 15 }, (_, j): P3 => { const a = (j / 14) * Math.PI; return [x, Math.cos(a) * w, 0.79 + 0.03 * Math.cos(k * 3) + Math.sin(a) ** 0.5 * 0.035 - (Math.abs(Math.cos(a)) > 0.98 ? 0.05 : 0)]; }); }), [-0.3, 0, 0.7]));
    for (const s of [1, -1]) p.add('chrome', tube(Array.from({ length: 60 }, (_, i): P3 => [-0.43 + Math.cos(i * 0.7) * 0.022, s * 0.09 + Math.sin(i * 0.7) * 0.022, 0.62 + i * 0.0024]), 0.004, 5));
    p.add('chrome', tube(bent([[0.24, 0.38, 0.98], [0.32, 0.26, 1.0], [0.44, 0.1, 0.985], [0.45, 0, 0.98], [0.44, -0.1, 0.985], [0.32, -0.26, 1.0], [0.24, -0.38, 0.98]], 30), 0.0125, 9));
    for (const s of [1, -1]) { p.add('rubber', tube([[0.285, s * 0.31, 0.992], [0.2, s * 0.43, 0.966]], 0.018, 9)); p.add('chrome', tube(bent([[0.3, s * 0.27, 0.985], [0.33, s * 0.33, 0.975], [0.25, s * 0.42, 0.95]], 8), 0.0055, 5)); p.add('black', tube(bent([[0.3, s * 0.28, 0.99], [0.45, s * 0.16, 0.92], [0.4, s * 0.06, 0.72]], 12), 0.004, 5)); }
    lamp(p, [0.63, 0, 0.86], 0.09, { stuff: 'black', deep: 0.15 });
    p.add('chrome', lathe([[0, 0.022], [0.02, 0.026], [0.05, 0.045], [0.052, 0.04]], [0.42, -0.12, 0.6], 'x', 16));
    // Mudguards close to the wheels, and their stays.
    const wing = (cx: number, y: number, a0: number, a1: number, w: number) => { const rows: P3[][] = Array.from({ length: 41 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / 40; return Array.from({ length: 13 }, (_, k): P3 => { const b = (k / 12) * Math.PI, r = 0.375 + Math.sin(b) ** 0.7 * 0.035; return [cx + Math.cos(a) * r, y + Math.cos(b) * w, 0.335 + Math.sin(a) * r]; }); }); p.add('guard', sheet(rows, [cx, y, 0.335])); p.add('second', tube(rows.filter((_, i) => i % 2 === 0).map((r): P3 => [r[6][0], y + w * 0.62, r[6][2] - 0.004]), 0.0028, 4)); };
    wing(0.7, 0, 0.1, 2.75, 0.068); wing(-0.68, 0, 0.35, 3.35, 0.075); wing(-0.52, -1.13, 0.2, 2.95, 0.075);
    for (const s of [1, -1]) p.add('black', tube([[-0.68, s * 0.09, 0.335], [-1.04, s * 0.075, 0.42]], 0.007, 5)).add('black', tube([[0.7, s * 0.082, 0.335], [0.4, s * 0.068, 0.56]], 0.007, 5));
    // Rack with a pillion pad.
    p.add('leather', box([-0.68, 0, 0.83], [0.28, 0.24, 0.07], 0.032));
    for (const s of [1, -1]) p.add('black', tube([[-0.52, s * 0.09, 0.78], [-0.86, s * 0.09, 0.78], [-0.7, s * 0.09, 0.4]], 0.008, 6));
    tail(p, [-1.09, 0, 0.6], 0.032); p.add('black', box([-1.075, 0, 0.5], [0.006, 0.23, 0.11], 0.002)).add('sign:number', picture([-1.0795, 0, 0.5], 0.21, 0.06, [-1, 0, 0]));

    // The sidecar: a boat of steel plate on its own frame.
    const Y = -0.72, W = curve([[-0.86, 0.02], [-0.8, 0.13], [-0.6, 0.235], [-0.2, 0.275], [0.3, 0.255], [0.7, 0.17], [0.92, 0.07], [0.98, 0.01]]), low = curve([[-0.86, 0.5], [-0.75, 0.35], [-0.4, 0.27], [0.3, 0.27], [0.7, 0.34], [0.98, 0.53]]), top = curve([[-0.86, 0.6], [-0.7, 0.72], [-0.4, 0.78], [0, 0.755], [0.4, 0.7], [0.75, 0.63], [0.98, 0.55]]);
    const boat = sheet(Array.from({ length: 95 }, (_, i): P3[] => { const x = -0.86 + (i / 94) * 1.84, w = W(x), a = low(x), b = top(x); return Array.from({ length: 65 }, (_, k): P3 => { const q = (k / 64) * Math.PI * 2 - Math.PI / 2, c = Math.cos(q), s = Math.sin(q); return [x, Y + Math.sign(c) * Math.abs(c) ** 0.62 * w, (a + b) / 2 + (Math.sign(s) * Math.abs(s) ** 0.72 * (b - a)) / 2]; }); }), [0, Y, 0.5]);
    const hole = new Outline([[-0.52, -0.2], [0.02, -0.19], [0.02, 0.19], [-0.52, 0.2]], 0.13), [, body] = cut(boat, (q, n) => (n[2] > 0.1 && q[2] > 0.6 ? -hole.far(q[0], q[1] - Y) : -1));
    p.add('paint', body).add('lining', puffed(body, -0.016));
    const rim = hole.line(8, 0.05).map(([x, y]): P3 => [x, Y + y, top(x) - (Math.abs(y) / W(x)) ** 2.6 * 0.03 + 0.003]);
    p.add('leather', tube(rim, 0.016, 9, true));
    for (const s of [1, -1]) p.add('second', tube(Array.from({ length: 50 }, (_, i): P3 => { const x = -0.78 + (i / 49) * 1.68; return [x, Y + s * (W(x) * 0.985 + 0.001), (low(x) + top(x)) / 2 + (top(x) - low(x)) * 0.17]; }), 0.004, 5));
    rolls(p, [-0.24, Y, 0.46], [0.42, 0.42, 0.13], 4); rolls(p, [-0.5, Y, 0.65], [0.1, 0.42, 0.36], 4, -0.22);
    // Little windscreen.
    const screen = (y: number, k: number): P3 => [0.1 - (y / 0.21) ** 2 * 0.1 - k * 0.07, Y + y, top(0.05) - 0.025 - (y / 0.21) ** 2 * 0.02 + k * 0.2 * (1 - 0.35 * (y / 0.21) ** 2)];
    p.add('glass', sheet(Array.from({ length: 9 }, (_, i): P3[] => Array.from({ length: 17 }, (_, j): P3 => screen(-0.21 + (j / 16) * 0.42, i / 8)), 0)));
    p.add('chrome', tube([...Array.from({ length: 17 }, (_, j): P3 => screen(-0.21 + (j / 16) * 0.42, 1)), ...Array.from({ length: 17 }, (_, j): P3 => screen(0.21 - (j / 16) * 0.42, 0))], 0.0055, 6, true));
    // Its frame, tied to the bike, a step and a spring under the tail.
    p.add('black', tube(bent([[0.62, Y + 0.2, 0.27], [0.3, Y + 0.24, 0.22], [-0.5, Y + 0.24, 0.22], [-0.8, Y + 0.18, 0.26]], 20), 0.019, 9)).add('black', tube(bent([[0.62, Y - 0.2, 0.27], [0.3, Y - 0.24, 0.22], [-0.5, Y - 0.24, 0.22], [-0.8, Y - 0.18, 0.26]], 20), 0.019, 9));
    for (const [x, z] of [[0.3, 0.24], [-0.5, 0.26]]) p.add('black', tube([[x, 0, z], [x, Y - 0.24, 0.22]], 0.019, 9));
    p.add('black', tube([[-0.52, Y - 0.2, 0.23], [-0.52, -1.08, 0.335]], 0.022, 9)).add('black', tube([[0.3, Y + 0.26, 0.24], [0.33, -0.05, 0.72]], 0.013, 8)).add('black', tube([[-0.42, Y + 0.26, 0.24], [-0.36, -0.08, 0.6]], 0.013, 8));
    p.add('rubber', box([0.12, Y - 0.31, 0.25], [0.26, 0.1, 0.018], 0.007));
    lamp(p, [-0.22, -1.13, 0.77], 0.036, { stuff: 'black' }); tail(p, [-0.92, -1.13, 0.5], 0.026);
    p.add('black', tube([[-0.24, -1.13, 0.75], [-0.3, -1.13, 0.68]], 0.007, 5));
    spare(p, { ...BIKE_WHEEL }, [-0.93, Y, 0.62], [-1, 0, 0.35]);
  },
};

export const CARS: CarModel[] = [taxi, hispano, ford, traction, topolino, van, lorry, bus, bike];
