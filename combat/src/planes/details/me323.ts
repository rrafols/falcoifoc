import type { Detail, P2, P3, Panels, Rib, Station } from './format';

// The D-1: a box of steel tube, cloth and plywood, whose nose opens in two halves, under a braced wing, with ten wheels
// in fairings along its sides. The nacelles are where the drawing has them, also in shapes.ts.

type View = 'top' | 'bottom' | 'side';
/** x, height of the widest point, half-width, height of the top and of the bottom. */
const at = (x: number, z: number, w: number, top: number, bottom: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - bottom, ...more });
/** y, leading and trailing edge, height of the chord line, thickness in metres. */
const rib = (y: number, lead: number, trail: number, z: number, t: number, twist = 0): Rib => ({ y, lead, chord: lead - trail, z, thick: t / (lead - trail), twist });
const line = (view: View, rivets: boolean, ...points: P2[]): Panels['lines'][number] => ({ view, points, rivets });
const both = (rivets: boolean, ...points: P2[]): Panels['lines'] => [line('top', rivets, ...points), line('bottom', rivets, ...points)];
const hatch = (view: View, screws: boolean, ...points: P2[]): Panels['hatches'][number] => ({ view, points, screws });

/** The hubs, as in shapes.ts. */
const ENGINES = [3.56, 7.43, 11.7].map((y): P3 => [6.7 - y * 0.076, y, 1.97 + y * 0.02]);

export const detail: Detail | null = {
  hull: {
    stations: [
      at(-16.45, -0.45, 0.2, 0.1, -1.03, { eTop: 3.5, eBottom: 3.5 }), at(-15.4, -0.5, 0.31, 0.11, -1.2, { eTop: 3.5, eBottom: 3.5 }), at(-14.2, -0.5, 0.42, 0.14, -1.35, { eTop: 3.5, eBottom: 4 }), at(-13.0, -0.5, 0.53, 0.18, -1.47, { eTop: 3.5, eBottom: 4 }), at(-11.8, -0.5, 0.655, 0.23, -1.57, { eTop: 3.5, eBottom: 4.5 }), at(-10, -0.5, 0.82, 0.295, -1.74, { eTop: 3.6, eBottom: 5 }),
      at(-8.2, -0.5, 1.0, 0.36, -1.89, { eTop: 3.6, eBottom: 5 }), at(-6.4, -0.5, 1.17, 0.5, -2.05, { eTop: 3.6, eBottom: 5 }), at(-4.6, -0.5, 1.34, 0.69, -2.2, { eTop: 3.4, eBottom: 6 }), at(-4, -0.5, 1.4, 0.8, -2.25, { eTop: 3.2, eBottom: 6 }), at(-2.8, -0.5, 1.51, 1.1, -2.35, { eTop: 3, eBottom: 6 }), at(-1.5, -0.5, 1.63, 1.45, -2.45, { eTop: 3, eBottom: 6 }),
      at(0, -0.5, 1.77, 1.75, -2.55, { eTop: 3.2, eBottom: 6 }), at(1.7, -0.5, 1.87, 1.95, -2.63, { eTop: 3.2, eBottom: 7 }), at(3.4, -0.5, 1.88, 2.0, -2.61, { eTop: 3.2, eBottom: 7 }), at(5.0, -0.5, 1.87, 1.96, -2.57, { eTop: 3.2, eBottom: 7 }), at(5.75, -0.5, 1.865, 1.82, -2.54, { eTop: 3, eBottom: 7 }), at(6.1, -0.5, 1.86, 1.66, -2.52, { eTop: 2.8, eBottom: 7 }),
      at(6.8, -0.5, 1.855, 1.29, -2.47, { eTop: 2.8, eBottom: 6 }), at(7.4, -0.5, 1.84, 1.03, -2.39, { eTop: 2.8, eBottom: 5.5 }), at(8.0, -0.52, 1.8, 0.79, -2.24, { eTop: 2.8, eBottom: 5 }), at(8.6, -0.55, 1.68, 0.54, -2.03, { eTop: 2.7, eBottom: 4 }), at(9.1, -0.57, 1.43, 0.31, -1.82, { eTop: 2.6, eBottom: 3.2 }), at(9.5, -0.6, 1.08, 0.04, -1.47, { eTop: 2.4, eBottom: 2.8 }),
      at(9.75, -0.62, 0.7, -0.24, -1.09), at(9.87, -0.64, 0.38, -0.42, -0.88), at(9.91, -0.65, 0.05, -0.62, -0.68),
    ],
  },
  pods: [
    // Fairings of the wheels.
    { y: 2.12, stations: [at(-1.05, -2.35, 0.03, -2.3, -2.42), at(-0.75, -2.2, 0.16, -2.0, -2.47, { eTop: 4, eBottom: 5 }), at(-0.2, -2.0, 0.34, -1.68, -2.53, { eTop: 5, eBottom: 7 }), at(0.3, -2.0, 0.46, -1.4, -2.57, { eTop: 5, eBottom: 8 }), at(0.7, -2.0, 0.48, -1.32, -2.59, { eTop: 5, eBottom: 8 }), at(2.5, -2.0, 0.48, -1.32, -2.62, { eTop: 5, eBottom: 8 }), at(4.8, -2.0, 0.475, -1.36, -2.58, { eTop: 5, eBottom: 8 }), at(6.8, -2.0, 0.47, -1.42, -2.49, { eTop: 5, eBottom: 8 }), at(7.2, -2.02, 0.455, -1.51, -2.45, { eTop: 5, eBottom: 7 }), at(7.55, -2.12, 0.4, -1.78, -2.37, { eTop: 4, eBottom: 5 }), at(7.78, -2.2, 0.25, -2.02, -2.32, { eTop: 3, eBottom: 3 }), at(7.85, -2.22, 0.06, -2.17, -2.27)] },
    // Nacelles, and the oil coolers below them.
    ...ENGINES.flatMap(([x, y, z]): Detail['pods'] => [
      { y, intake: 0.5, stations: [at(x - 4.0, z - 0.25, 0.03, z - 0.2, z - 0.3), at(x - 3.6, z - 0.2, 0.24, z + 0.1, z - 0.42), at(x - 3.1, z - 0.13, 0.43, z + 0.33, z - 0.52), at(x - 2.65, z - 0.04, 0.55, z + 0.52, z - 0.58, { edge: true }), at(x - 2.0, z, 0.595, z + 0.6, z - 0.595), at(x - 1.78, z, 0.6, z + 0.605, z - 0.6, { edge: true }), at(x - 1.76, z, 0.62, z + 0.625, z - 0.62, { edge: true }), at(x - 1.45, z, 0.62, z + 0.625, z - 0.62), at(x - 1.12, z, 0.6, z + 0.6, z - 0.6), at(x - 0.94, z, 0.55, z + 0.55, z - 0.55), at(x - 0.85, z, 0.49, z + 0.49, z - 0.49), at(x - 0.83, z, 0.45, z + 0.45, z - 0.45)] },
      // Gear case between engine and propeller.
      { y, stations: [at(x - 1.0, z, 0.3, z + 0.3, z - 0.3), at(x - 0.75, z, 0.28, z + 0.28, z - 0.28), at(x - 0.45, z, 0.2, z + 0.2, z - 0.2), at(x - 0.15, z, 0.18, z + 0.18, z - 0.18)] },
      { y, intake: 0.2, outlet: 0.15, stations: [at(x - 2.2, z - 0.62, 0.15, z - 0.45, z - 0.77), at(x - 1.7, z - 0.66, 0.18, z - 0.5, z - 0.85), at(x - 1.2, z - 0.67, 0.18, z - 0.5, z - 0.85), at(x - 1.0, z - 0.67, 0.15, z - 0.53, z - 0.81)] },
    ]),
    // Position of the rear gun, right of the centre line like the real one.
    { y: -0.7, single: true, finish: 'paint', stations: [at(-5.4, 0.45, 0.42, 0.88, 0.2), at(-5.1, 0.45, 0.38, 0.86, 0.25), at(-4.8, 0.5, 0.26, 0.8, 0.3), at(-4.55, 0.55, 0.05, 0.68, 0.45)] },
    { y: -0.7, single: true, finish: 'glass', stations: [at(-6.15, 0.45, 0.24, 0.62, 0.25), at(-5.98, 0.45, 0.38, 0.83, 0.2), at(-5.75, 0.45, 0.43, 0.89, 0.2), at(-5.42, 0.45, 0.42, 0.88, 0.2)] },
    // Fairings of the guns in the nose.
    { y: 1.36, stations: [at(6.45, 0.95, 0.03, 0.99, 0.9), at(6.8, 0.92, 0.17, 1.12, 0.75), at(7.1, 0.88, 0.22, 1.13, 0.68), at(7.3, 0.86, 0.2, 1.08, 0.68)] },
    { y: 1.36, finish: 'glass', stations: [at(7.3, 0.86, 0.2, 1.08, 0.68), at(7.45, 0.84, 0.14, 0.99, 0.7), at(7.53, 0.83, 0.03, 0.87, 0.78)] },
  ],
  wings: [{
    ribs: [
      rib(0, 4.33, -4.0, 1.6, 1.9, 9.9), rib(1.9, 4.33, -4.0, 1.61, 1.9, 9.9), rib(5.2, 4.158, -3.48, 1.72, 1.7, 10.1), rib(9.7, 3.915, -2.685, 1.87, 1.43, 10.5), rib(14.9, 3.631, -1.75, 2.04, 1.13, 10.8), rib(15.2, 3.615, -1.7, 2.06, 1.115, 10.8), rib(20, 3.35, -0.875, 2.48, 0.87, 9.9), rib(25, 3.08, -0.015, 2.92, 0.62, 8.7), rib(26.9, 2.975, 0.31, 3.09, 0.53, 8.3), rib(27.2, 2.94, 0.4, 3.115, 0.49, 8.3), rib(27.42, 2.82, 0.55, 3.13, 0.38, 8.3), rib(27.56, 2.5, 0.85, 3.13, 0.2, 8.3), rib(27.6, 2.1, 1.2, 3.13, 0.05, 8.3),
    ],
    camber: 0.022, camberAt: 0.35, fillet: 0.25,
    flap: { from: 2.1, to: 9.6, hinge: [0.69, 0.68] }, aileron: { from: 9.7, to: 26.9, hinge: [0.68, 0.65] },
  }],
  tailplane: {
    ribs: [rib(0, -14.42, -17.3, 0.33, 0.44), rib(0.45, -14.46, -17.36, 0.33, 0.43), rib(1.05, -14.54, -17.86, 0.335, 0.42), rib(1.3, -14.57, -17.83, 0.335, 0.415), rib(4, -14.9, -17.35, 0.36, 0.34), rib(7.2, -15.28, -16.77, 0.39, 0.25), rib(7.45, -15.36, -16.7, 0.392, 0.21), rib(7.64, -15.55, -16.52, 0.394, 0.13), rib(7.72, -15.8, -16.3, 0.395, 0.04)],
    camber: 0, fillet: 0.08, elevator: { from: 0.45, to: 7.2, hinge: [0.7, 0.55] },
  },
  fins: [{
    outline: [
      [-13.6, 0.1], [-13.95, 0.18], [-14.2, 0.3], [-14.4, 0.52], [-14.53, 1.0], [-14.78, 2.2], [-15.02, 3.4], [-15.27, 4.6], [-15.36, 5.04], [-15.74, 5.05], [-15.79, 5.28], [-15.88, 5.4], [-16.03, 5.46], [-16.3, 5.47], [-16.7, 5.42], [-17.1, 5.33], [-17.24, 5.24], [-17.31, 5.08],
      [-17.45, 4.6], [-17.68, 3.0], [-17.93, 1.4], [-18.11, 0.2], [-18.24, -0.7], [-18.22, -0.79], [-18.1, -0.82], [-16.45, -1.02], [-15.6, -0.7], [-14.2, -0.4],
    ],
    hinge: [[-16.45, -1.2], [-16.45, 5.048], [-15.7, 5.048], [-15.7, 5.6]], thick: [0.42, 0.24],
  }],
  canopies: [{
    kind: 'framed',
    sections: [
      { x: 3.15, w: 0.92, sill: 1.98, top: 2.72, e: 2.3 }, { x: 3.7, w: 0.92, sill: 1.97, top: 2.72, e: 2.3 }, { x: 4.6, w: 0.92, sill: 1.95, top: 2.7, e: 2.3 }, { x: 5.12, w: 0.91, sill: 1.93, top: 2.66, e: 2.3 }, { x: 5.28, w: 0.905, sill: 1.9, top: 2.62, e: 2.3 }, { x: 5.62, w: 0.89, sill: 1.82, top: 2.22, e: 2.3 }, { x: 5.95, w: 0.87, sill: 1.72, top: 1.77, e: 2.3 },
    ],
    windscreen: { from: 5.28, to: 5.95, flat: 0.45 },
    hoops: [{ x: 3.25, width: 0.07 }, { x: 3.68, width: 0.05 }, { x: 4.13, width: 0.05 }, { x: 4.6, width: 0.07 }, { x: 4.97, width: 0.06 }],
    roof: 0.72,
    rails: [{ angle: 0, from: 3.15, to: 5.28, width: 0.09 }, { angle: 90, from: 3.15, to: 5.28, width: 0.05 }, { angle: 60, from: 3.15, to: 5.28, width: 0.06 }],
    headrest: { x: 4.02, top: 2.42, w: 0.2 },
    eye: [4.5, 0, 2.38],
  }],
  propellers: [0, 1, 2, 3, 4, 5].map((engine) => ({
    engine,
    spinner: [[0.34, 0], [0.325, 0.05], [0.27, 0.11], [0.18, 0.17], [0.06, 0.215], [-0.08, 0.235], [-0.2, 0.24]] as P2[],
    blade: [[0.13, 0.12, 54], [0.26, 0.19, 46], [0.42, 0.24, 37], [0.6, 0.245, 29], [0.76, 0.22, 24], [0.9, 0.16, 20], [0.97, 0.1, 19], [1, 0.03, 18]] as P3[], colour: '#23291f', tips: '#23291f',
  })),
  cowlings: [0, 1, 2, 3, 4, 5].map((engine) => ({ engine, cylinders: 14, rows: 2, opening: 0.45, flaps: { count: 14, length: 0.2, gap: 0.03 } })),
  bits: [
    ...ENGINES.flatMap(([x, y, z]) => [0.36, -0.36].map((s): Detail['bits'][number] => ({ kind: 'exhaust', from: [x - 1.7, y + s, z - 0.46], to: [x - 2.25, y + s * 1.1, z - 0.62], r: 0.06 }))),
    // Braces of the wing and what holds them.
    { kind: 'strut', from: [1.66, 2.4, -2.2], to: [1.62, 10.7, 1.2], r: 0.075, wide: 0.19, finish: 'paint' },
    { kind: 'strut', from: [1.72, 5.02, -1.1], to: [2.85, 4.25, 1.0], r: 0.05, wide: 0.1, finish: 'paint' }, { kind: 'strut', from: [1.56, 5.02, -1.1], to: [0.72, 4.25, 0.8], r: 0.05, wide: 0.1, finish: 'paint' },
    { kind: 'strut', from: [1.74, 8.33, 0.26], to: [2.5, 8.33, 1.2], r: 0.04, wide: 0.08, finish: 'paint' }, { kind: 'strut', from: [1.56, 8.33, 0.26], to: [0.85, 8.33, 1.1], r: 0.04, wide: 0.08, finish: 'paint' },
    // Braces of the tailplane.
    { kind: 'strut', from: [-15.55, 0.27, -0.75], to: [-15.6, 2.9, 0.2], r: 0.045, wide: 0.1, finish: 'paint' },
    // Arms of the flaps and ailerons.
    ...([[5.3, -2.55, 0.65], [9.65, -1.05, 0.95], [15.1, 0.1, 1.35], [15.9, 0.15, 1.42], [21.2, 0.85, 2.15], [26.7, 1.35, 2.85]] as const).map(([y, x, z]): Detail['bits'][number] => ({ kind: 'mast', from: [x, y, z + 0.1], to: [x - 0.35, y, z - 0.5], r: 0.03, finish: 'paint' })),
    // Guns of the crew: nose, behind the wing, sides, and through the rear hatch.
    { kind: 'gun', from: [7.0, 1.36, 0.86], to: [8.1, 1.36, 0.95], r: 0.025 }, { kind: 'gun', from: [-5.75, -0.7, 0.68], to: [-6.95, -0.7, 0.78], r: 0.025, single: true }, { kind: 'gun', from: [-0.9, 1.55, 0.14], to: [-1.2, 2.3, 0.1], r: 0.022 }, { kind: 'gun', from: [-6.4, 0, -1.9], to: [-7.2, 0, -2.3], r: 0.022, single: true },
    // Skid below the tail.
    { kind: 'strut', from: [-12.75, 0, -1.48], to: [-14.6, 0, -1.93], r: 0.06, wide: 0.1, finish: 'wood', single: true }, { kind: 'strut', from: [-14.45, 0, -1.3], to: [-14.55, 0, -1.92], r: 0.05, wide: 0.08, finish: 'metal', single: true },
    { kind: 'pitot', from: [3.2, 20.5, 2.55], to: [4.3, 20.5, 2.55], r: 0.025, single: true }, { kind: 'wire', from: [3.0, 0, 2.7], to: [-15.38, 0, 5.02], r: 0.008, single: true },
    { kind: 'light', from: [2.55, 27.52, 3.17], to: [2.3, 27.6, 3.17], r: 0.05 }, { kind: 'light', from: [-18.17, 0, 0], to: [-18.24, 0, 0], r: 0.05, single: true },
  ],
  wheels: [
    { at: [7.33, 2.23, -2.56], radius: 0.48, width: 0.4 }, { at: [5.97, 2.23, -2.56], radius: 0.48, width: 0.4 },
    ...[4.38, 2.6, 0.83].map((x) => ({ at: [x, 2.23, -2.36] as P3, radius: 0.68, width: 0.44 })),
  ],
  panels: {
    lines: [
      // The two doors of the nose: along the middle, and where they meet the hold.
      ...[-0.035, 0.035].map((d) => line('side', false, [8.0 + d, -2.24], [7.45 + d, -1.35], [6.78 + d, -0.2], [6.13 + d, 0.72], [5.75 + d, 1.35], [5.98 + d, 1.72])), line('top', false, [9.9, 0], [5.95, 0]), line('bottom', false, [9.9, 0], [8.0, 0]), line('bottom', false, [8.0, 0], [8.0, 1.75]), line('top', false, [6.05, 1.84], [5.68, 1.5], [5.95, 0.85], [5.97, 0]),
      // Floor of the hold.
      ...[6.68, 4.93, 3.42].map((x) => line('bottom', false, [x, 0], [x, 1.8])), line('bottom', false, [1.93, 0], [1.93, 1.84]),
      // The strips that give the cloth its edges.
      line('side', false, [9.2, 0.2], [6.5, 0.05], [3.0, -0.08], [-1, 0], [-6, 0.1]), line('side', false, [9.6, -0.2], [6.5, -0.36], [2.5, -0.5], [-2, -0.36], [-9, -0.22], [-14.4, -0.02]), line('side', false, [9.8, -0.6], [6.5, -0.74], [2.5, -0.86], [-2, -0.74], [-9, -0.6], [-14.5, -0.32]), line('side', false, [9.7, -1.0], [6.5, -1.13], [2.5, -1.2], [-2, -1.1], [-9, -0.95], [-14.6, -0.68]), line('side', false, [9.4, -1.45], [7.6, -1.53]), line('side', false, [0.1, -1.53], [-4, -1.45], [-10, -1.28], [-14.7, -1.04]), line('side', false, [8.4, 0.57], [6.2, 0.49], [3, 0.35]), line('side', false, [5.6, 0.86], [3.6, 0.7]), line('side', false, [8.8, -1.85], [7.85, -1.95]), line('side', false, [-0.5, -1.86], [-4, -1.75]),
      line('side', false, [-14.45, 0.5], [-14.55, -0.3], [-14.72, -1.27]), line('side', false, [-15.3, -1.15], [-15.35, 0.4], [-15.65, 2.35], [-15.9, 5.03]), line('side', false, [-15.6, 2.35], [-15.75, 2.35], [-15.5, -1.1]), line('side', false, [-17.2, 4.95], [-17.98, -0.8]), line('side', false, [-17.55, 2.1], [-17.8, 2.1]), line('side', false, [-15.8, 5.05], [-17.3, 5.05]),
      // Rear fuselage from above and below.
      ...[0.35, 0.72, 1.08].map((y) => line('bottom', false, [1.9, y], [-4, y * 0.92], [-10, y * 0.62])), ...[0.37, 0.75].map((y) => line('top', false, [-4.5, y], [-10, y * 0.6])), line('top', false, [-4.55, 0], [-4.55, 1.33]), line('top', false, [-6.8, 0], [-6.8, 1.1]), line('bottom', false, [-6.0, 0], [-6.0, 1.15]), line('bottom', false, [-7.15, 0], [-7.15, 1.05]), line('bottom', false, [-6.05, 1.1], [-7.6, 0]),
      // Wing: plywood in front, joint of the outer panels, tabs.
      ...both(false, [3.35, 2.2], [2.72, 26.9]), ...both(false, [1.1, 2.0], [1.45, 15], [1.85, 27.1]), ...both(false, [3.62, 15.05], [-1.7, 15.05]), ...both(false, [2.96, 27.0], [0.32, 27.0]), ...both(false, [-3.42, 3.6], [-1.55, 13.65], [-1.88, 13.65]), ...both(false, [-1.32, 15.5], [-0.8, 18.4], [-1.1, 18.4]), line('top', false, [0.95, 0.85], [0.95, 2]), line('top', false, [4.3, 1.0], [3.4, 0.85], [0.95, 0.85]),
      // Tailplane.
      ...both(false, [-15.45, 0.5], [-15.45, 3.42], [-15.3, 3.42], [-15.22, 0.5]), ...both(false, [-17.5, 1.3], [-16.98, 4.45], [-17.2, 4.45]), ...both(false, [-15.3, 7.2], [-16.72, 7.2]),
    ],
    hatches: [
      // Windows and doors of the hold.
      hatch('side', false, [6.46, -0.35], [5.92, -0.35], [5.92, -0.73], [6.46, -0.73]), hatch('side', false, [4.8, -0.42], [3.88, -0.42], [3.88, -0.78], [4.8, -0.78]), hatch('side', false, [1.35, -0.84], [0.36, -0.84], [0.36, -1.15], [1.35, -1.15]), hatch('side', false, [1.02, -0.84], [1.02, -1.15]), hatch('side', false, [0.62, 0.31], [-0.72, 0.31], [-0.72, -0.02], [0.62, -0.02]), hatch('side', false, [-1.28, 0.31], [-1.75, 0.31], [-1.75, -0.02], [-1.28, -0.02]),
      hatch('side', false, [-0.74, -0.66], [-1.16, -0.66], [-1.16, -1.04], [-0.74, -1.04]), hatch('side', false, [-2.37, -0.6], [-2.76, -0.6], [-2.76, -0.98], [-2.37, -0.98]), hatch('side', false, [-4.02, -1.85], [-4.02, -0.65], [-4.2, -0.35], [-4.6, -0.24], [-4.95, -0.35], [-5.12, -0.65], [-5.12, -1.85]), hatch('side', false, [-4.57, -0.24], [-4.57, -1.88]), hatch('side', false, [-8.2, 0.22], [-8.7, 0.22], [-8.7, -0.13], [-8.2, -0.13]), hatch('side', false, [-10.45, -1.18], [-11.2, -1.14], [-11.2, -1.42], [-10.45, -1.46]), hatch('side', false, [5.7, 1.25], [5.15, 1.22], [5.15, 0.86], [5.7, 0.88]),
      hatch('bottom', false, [9.42, 0.48], [8.98, 0.48], [8.9, 1.05], [9.2, 1.05]), hatch('top', false, [4.1, 5.35], [3.4, 5.35], [3.45, 6.1], [4.05, 6.1]),
    ],
    fabric: [],
    metal: [],
    soot: ENGINES.flatMap(([x, y]): NonNullable<Panels['soot']> => [{ view: 'bottom', at: [x - 2.2, y], length: 3.6, width: 0.7 }, { view: 'top', at: [x - 2.6, y], length: 1.6, width: 0.5 }]),
  },
  sources: [
    'Me 323 D-1, three-view drawing, https://airpages.ru/eng/draw/me323d1.shtml (913 x 831 pixels: 3 cm a pixel)',
    'Dimensions, wheels and covering: https://airpages.ru/eng/lw/me323.shtml',
    'Me 323 Gigant transport, Tactical and Technical Trends (U.S. War Department, 1942), https://lonesentry.com/articles/ttt07/me323-gigant-transport.html',
    'Span 55.2 m and length 28.2 m: specs.ts. Estimated: wing section, exhausts, side and lower guns, sections of the fuselage between the drawn ones',
  ],
};
