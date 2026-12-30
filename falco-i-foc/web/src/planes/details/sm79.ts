import type { Detail, P2, P3, Rib, Station } from './format';

// The SM.79 of the first series: hump behind the cockpit, gondola below, Alfa Romeo 126 engines with exhaust collectors.
// Measured on the drawing with a grid of 0.1 m. The propellers are where the game has them: the outer ones 0.45 m further out
// and 0.2 m higher than on the drawing, and so the nacelles too.

/** x, height of the widest point, half-width, height of the top and of the bottom. */
const at = (x: number, z: number, w: number, top: number, bottom: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - bottom, eTop: 3.2, eBottom: 3.2, ...more });
const round = { eTop: 2, eBottom: 2 };
/** y, leading and trailing edge, height of the middle of the section (camber lifts it above the chord line), thickness in metres. */
const rib = (y: number, lead: number, trail: number, z: number, t: number, camber = 0.03): Rib => ({ y, lead, chord: lead - trail, z: z - camber * (lead - trail), thick: t / (lead - trail) });
/** Ring of the direction finder, upright. */
const ring = (x: number, z: number, r: number): Detail['bits'] => Array.from({ length: 14 }, (_, k) => {
  const p = (j: number): P3 => [x + r * Math.cos((j * Math.PI) / 7), 0, z + r * Math.sin((j * Math.PI) / 7)];
  return { kind: 'strut', from: p(k), to: p(k + 1), r: 0.018, finish: 'black', single: true };
});
const E = 2.6;
/** The big exhaust pipe that leaves the collector on the outer side of each engine. */
const pipe = (x: number, y: number, z: number, single: boolean): Detail['bits'] => [
  { kind: 'exhaust', from: [x, y + 0.5, z - 0.35], to: [x - 0.3, y + 0.66, z - 0.52], r: 0.075, single }, { kind: 'exhaust', from: [x - 0.28, y + 0.66, z - 0.51], to: [x - 0.75, y + 0.66, z - 0.57], r: 0.08, single },
];
/** Cowling, its lip rolled inwards. */
const cowl = (x: number, z: number, r: number, length: number): Station[] => [[-length, 0.97], [-length * 0.7, 0.995], [-length * 0.4, 1], [-0.24, 1], [-0.12, 0.985], [-0.04, 0.93], [0, 0.85]].map(([dx, k]) => at(x + dx, z, r * k, z + r * k, z - r * k, round));

export const detail: Detail | null = {
  hull: {
    stations: [
      at(-9.3, 0.28, 0.02, 0.45, -0.05), at(-9.0, 0.27, 0.07, 0.62, -0.2), at(-8.6, 0.26, 0.13, 0.75, -0.3), at(-8.0, 0.24, 0.23, 0.79, -0.33), at(-7.4, 0.22, 0.31, 0.83, -0.36), at(-6.7, 0.2, 0.4, 0.89, -0.4), at(-6.0, 0.18, 0.475, 0.945, -0.45), at(-5.0, 0.16, 0.565, 1.03, -0.51), at(-4.0, 0.13, 0.64, 1.12, -0.575),
      at(-3.0, 0.1, 0.69, 1.2, -0.64), at(-2.0, 0.08, 0.72, 1.28, -0.7), at(-1.2, 0.06, 0.745, 1.34, -0.76), at(-0.4, 0.05, 0.755, 1.39, -0.81), at(0.4, 0.04, 0.76, 1.4, -0.84), at(1.4, 0.02, 0.76, 1.38, -0.85), at(1.95, 0.02, 0.76, 1.32, -0.85), at(2.05, 0.02, 0.76, 0.98, -0.85), at(2.8, 0.01, 0.755, 0.9, -0.84),
      at(3.6, 0, 0.74, 0.88, -0.82), at(4.1, 0, 0.715, 0.83, -0.78, { eTop: 2.7, eBottom: 2.7 }), at(4.6, 0, 0.68, 0.77, -0.73, { eTop: 2.3, eBottom: 2.3 }), at(5.0, 0, 0.645, 0.7, -0.68, round), at(5.15, 0, 0.6, 0.62, -0.61, round),
    ],
  },
  pods: [
    // The hump, "il gobbo".
    { stations: [at(-1.15, 1.2, 0.06, 1.345, 1.1, round), at(-0.7, 1.2, 0.26, 1.455, 1.0), at(-0.2, 1.2, 0.4, 1.565, 1.0), at(0.3, 1.2, 0.49, 1.665, 1.0), at(0.8, 1.2, 0.54, 1.745, 1.0), at(1.3, 1.2, 0.56, 1.8, 1.0), at(1.7, 1.2, 0.565, 1.825, 1.0), at(1.98, 1.2, 0.565, 1.82, 1.0)] },
    // The gondola of the bomb aimer, glazed in front.
    { stations: [at(-5.6, -0.52, 0.04, -0.48, -0.56, round), at(-5.0, -0.52, 0.17, -0.4, -0.76), at(-4.2, -0.54, 0.29, -0.4, -0.95), at(-3.6, -0.56, 0.34, -0.4, -1.06), at(-2.9, -0.6, 0.36, -0.4, -1.16), at(-2.2, -0.62, 0.36, -0.4, -1.215), at(-1.95, -0.62, 0.35, -0.4, -1.2), at(-1.75, -0.66, 0.32, -0.5, -1.02), at(-1.58, -0.7, 0.26, -0.6, -0.8)] },
    // Engines.
    { stations: cowl(6.24, 0, 0.745, 1.2), intake: 0.55 },
    { y: E, stations: cowl(4.4, -0.55, 0.745, 1.08), intake: 0.55 },
    // The bays of the wheels, with a point behind the wing.
    { y: E, stations: [
      at(-0.85, -0.42, 0.02, -0.4, -0.46, round), at(-0.4, -0.45, 0.2, -0.27, -0.68, round), at(0.2, -0.48, 0.4, -0.12, -1.0, round), at(0.8, -0.48, 0.54, 0.02, -1.24, round), at(1.4, -0.46, 0.63, 0.14, -1.36, round), at(2.0, -0.43, 0.67, 0.24, -1.36, round), at(2.6, -0.45, 0.68, 0.23, -1.29, round), at(3.1, -0.51, 0.67, 0.17, -1.21, round), at(3.45, -0.55, 0.62, 0.07, -1.18, round), at(3.6, -0.55, 0.57, 0.02, -1.12, round),
    ] },
  ],
  wings: [{
    ribs: [
      rib(0, 3.52, -1.7, -0.33, 0.84), rib(0.72, 3.52, -1.68, -0.33, 0.84), rib(0.85, 3.51, -1.3, -0.325, 0.83), rib(1.0, 3.5, -0.95, -0.32, 0.82), rib(1.2, 3.48, -0.63, -0.315, 0.81), rib(1.5, 3.46, -0.41, -0.305, 0.79), rib(2.0, 3.43, -0.31, -0.29, 0.765), rib(2.8, 3.37, -0.18, -0.265, 0.72), rib(3.5, 3.32, -0.06, -0.245, 0.68),
      rib(5.0, 3.22, 0.18, -0.215, 0.595), rib(6.0, 3.165, 0.335, -0.2, 0.525), rib(7.0, 3.1, 0.51, -0.18, 0.455), rib(8.0, 3.03, 0.675, -0.15, 0.39), rib(9.0, 2.965, 0.845, -0.125, 0.33), rib(9.5, 2.93, 0.935, -0.118, 0.295), rib(9.85, 2.89, 1.01, -0.115, 0.265), rib(10.1, 2.82, 1.09, -0.115, 0.225), rib(10.25, 2.73, 1.19, -0.115, 0.19), rib(10.38, 2.63, 1.31, -0.115, 0.15),
      rib(10.48, 2.51, 1.45, -0.115, 0.11), rib(10.55, 2.37, 1.6, -0.115, 0.07), rib(10.6, 2.18, 1.79, -0.115, 0.015),
    ],
    camber: 0.03, camberAt: 0.35, fillet: 0.12,
    flap: { from: 3.7, to: 6.15, hinge: [0.785, 0.775] }, aileron: { from: 6.2, to: 10.05, hinge: [0.775, 0.7] },
    controls: 'fabric',
  }],
  tailplane: {
    ribs: [
      rib(0, -6.18, -8.0, 0.69, 0.27, 0), rib(0.1, -6.2, -8.35, 0.69, 0.27, 0), rib(0.25, -6.25, -8.62, 0.69, 0.27, 0), rib(0.6, -6.35, -8.685, 0.69, 0.255, 0), rib(1.0, -6.475, -8.68, 0.69, 0.235, 0), rib(1.5, -6.67, -8.67, 0.69, 0.205, 0), rib(2.0, -6.955, -8.665, 0.69, 0.165, 0), rib(2.4, -7.26, -8.65, 0.69, 0.13, 0),
      rib(2.65, -7.52, -8.615, 0.69, 0.1, 0), rib(2.82, -7.74, -8.565, 0.69, 0.075, 0), rib(2.95, -7.94, -8.5, 0.69, 0.05, 0), rib(3.03, -8.12, -8.41, 0.69, 0.025, 0), rib(3.06, -8.22, -8.32, 0.69, 0.008, 0),
    ],
    elevator: { from: 0.2, to: 2.9, hinge: [0.74, 0.2] }, controls: 'fabric', finish: 'fabric',
  },
  fins: [{
    outline: [
      [-6.25, 0.95], [-6.45, 1.18], [-6.75, 1.5], [-7.1, 1.82], [-7.45, 2.05], [-7.8, 2.21], [-8.15, 2.31], [-8.55, 2.35], [-8.95, 2.345], [-9.2, 2.32], [-9.32, 2.25], [-9.37, 2.1], [-9.375, 1.4], [-9.37, 0.2], [-9.33, 0.0], [-9.22, -0.16], [-9.08, -0.27], [-8.9, -0.33], [-8.62, -0.32], [-8.5, 0.3], [-6.4, 0.75],
    ],
    hinge: [[-8.62, -0.4], [-8.62, 2.4]], thick: [0.22, 0.1], controls: 'fabric',
  }],
  canopies: [{
    kind: 'framed',
    sections: [{ x: 1.98, w: 0.6, sill: 0.98, top: 1.82, e: 3 }, { x: 2.35, w: 0.6, sill: 0.95, top: 1.74, e: 3 }, { x: 2.72, w: 0.59, sill: 0.92, top: 1.6, e: 3 }, { x: 3.2, w: 0.54, sill: 0.89, top: 1.24, e: 2.8 }, { x: 3.66, w: 0.4, sill: 0.87, top: 0.9, e: 2.5 }],
    windscreen: { from: 2.75, to: 3.66 },
    hoops: [{ x: 2.0, width: 0.07 }, { x: 2.38, width: 0.05 }, { x: 2.75, width: 0.07 }, { x: 3.2, width: 0.05 }], rails: [{ angle: 0, from: 1.98, to: 3.66, width: 0.06 }, { angle: 48, from: 1.98, to: 3.6, width: 0.05 }, { angle: 72, from: 1.98, to: 3.6, width: 0.16 }, { angle: 90, from: 1.98, to: 3.6, width: 0.12 }],
    eye: [2.4, 0, 1.38],
  }],
  propellers: [0, 1, 2].map((engine) => ({
    engine,
    spinner: [[0.43, 0], [0.4, 0.05], [0.3, 0.12], [0.16, 0.185], [0.0, 0.225], [-0.08, 0.235]] as P2[],
    blade: [[0.14, 0.09, 52], [0.22, 0.13, 47], [0.36, 0.195, 39], [0.5, 0.215, 32], [0.65, 0.2, 27], [0.8, 0.165, 23], [0.93, 0.105, 20], [1, 0.03, 18]] as P3[],
    colour: '#8d9296',
  })),
  cowlings: [{ engine: 0, cylinders: 9, rows: 1, opening: 0.6 }, { engine: 1, cylinders: 9, rows: 1, opening: 0.6 }, { engine: 2, cylinders: 9, rows: 1, opening: 0.6 }],
  bits: [
    ...pipe(5.9, 0, 0, true), ...pipe(4.05, E, -0.55, false),
    // The fixed gun for the pilot on the hump, and the one at its rear end, moved to where the game fires it.
    { kind: 'gun', from: [2.6, 0, 1.67], to: [3.22, 0, 1.6], r: 0.03, single: true }, { kind: 'gun', from: [-1.15, 0, 1.4], to: [-2.1, 0, 1.56], r: 0.028, single: true }, { kind: 'gun', from: [-3.5, 0, -0.98], to: [-4.3, 0, -1.2], r: 0.026, single: true },
    { kind: 'mast', from: [-1.25, 0, 1.32], to: [-1.32, 0, 1.52], r: 0.014, single: true }, { kind: 'wire', from: [-1.32, 0, 1.52], to: [-7.7, 0, 2.2], r: 0.005, single: true },
    // The ring of the direction finder.
    ...ring(-3.05, 1.43, 0.21),
    // Struts and wires of the tail.
    { kind: 'strut', from: [-6.88, 0.36, -0.2], to: [-6.95, 1.72, 0.6], r: 0.03, wide: 0.09, finish: 'paint' }, { kind: 'strut', from: [-7.82, 0.22, -0.22], to: [-7.82, 1.72, 0.62], r: 0.03, wide: 0.09, finish: 'paint' },
    { kind: 'wire', from: [-7.85, 0.05, 1.95], to: [-7.75, 1.75, 0.76], r: 0.007 }, { kind: 'wire', from: [-8.5, 0.05, 1.95], to: [-7.9, 1.75, 0.76], r: 0.007 },
    // Balances of the ailerons and brackets of the flaps, below the wing.
    ...[4.0, 5.75, 7.2, 8.4, 9.75].map((y) => ({ kind: 'strut' as const, from: [1.05 + (y - 4) * 0.13, y, -0.4 + (y - 4) * 0.03] as P3, to: [0.4 + (y - 4) * 0.15, y, -0.5 + (y - 4) * 0.045] as P3, r: 0.02, wide: 0.05, finish: 'paint' as const })),
    { kind: 'pitot', from: [2.85, 9.88, -0.12], to: [3.9, 9.88, -0.12], r: 0.018 }, { kind: 'mast', from: [2.3, 0.75, 0.55], to: [2.3, 0.82, 0.55], r: 0.03 },
  ],
  wheels: [
    { at: [1.35, E, -1.12], radius: 0.4, width: 0.26 },
    { at: [-8.38, 0, -0.38], radius: 0.24, width: 0.16, spat: { stations: [at(-8.75, -0.15, 0.04, 0.0, -0.3, round), at(-8.6, -0.15, 0.11, 0.02, -0.42, round), at(-8.35, -0.15, 0.14, 0.03, -0.46, round), at(-8.05, -0.15, 0.12, 0.02, -0.4, round), at(-7.8, -0.15, 0.04, 0.0, -0.32, round)] } },
  ],
  panels: {
    lines: [
      ...[4.75, 3.25, 0.8, -1.2].flatMap((x) => (['side', 'top', 'bottom'] as const).map((view) => ({ view, points: (view === 'side' ? [[x, -0.85], [x, 1.5]] : [[x, 0], [x, 0.76]]) as P2[], rivets: true }))),
      // Stringers of the fuselage below the fabric.
      ...[[0.95, 1.0, 0.72], [0.75, 0.72, 0.55], [0.5, 0.45, 0.35], [0.25, 0.2, 0.14], [0.0, 0.0, -0.04], [-0.25, -0.2, -0.16], [-0.5, -0.4, -0.26]].map(([a, b, c]) => ({ view: 'side' as const, points: [[3.3, a], [-2.5, b], [-8.2, c]] as P2[] })), ...[0.2, 0.42].map((y) => ({ view: 'top' as const, points: [[-1.2, y], [-8.0, y * 0.35]] as P2[] })),
      { view: 'side', points: [[4.95, 0.35], [3.3, 0.45]], rivets: true }, { view: 'side', points: [[4.95, -0.25], [3.3, -0.3]], rivets: true }, { view: 'side', points: [[3.25, 0.2], [0.8, 0.5]] }, { view: 'side', points: [[1.8, 1.35], [1.65, 0.95], [1.8, -0.1]] },
      { view: 'side', points: [[1.45, 1.79], [1.35, 1.4]] }, { view: 'side', points: [[1.0, 1.76], [0.95, 1.4]] }, { view: 'side', points: [[0.55, 1.68], [0.6, 1.4]] },
      { view: 'side', points: [[-1.95, -0.7], [-1.95, -1.2]] }, { view: 'side', points: [[-3.95, -0.58], [-3.95, -0.98]] },
      ...(['top', 'bottom'] as const).flatMap((view) => [
        // Slats, and the plywood of the wing.
        { view, points: [[3.12, 3.75], [2.76, 9.88]] as P2[] }, { view, points: [[2.9, 9.88], [1.62, 9.88]] as P2[], rivets: true }, { view, points: [[3.0, 6.68], [2.93, 6.68]] as P2[] }, { view, points: [[2.35, 0.8], [2.35, 3.7], [2.2, 9.88]] as P2[], rivets: true }, { view, points: [[1.0, 0.8], [1.0, 3.7], [1.55, 9.88]] as P2[], rivets: true },
        ...[0.95, 1.6, 3.85, 4.6, 5.4, 6.2, 7.0, 7.8, 8.6, 9.3].map((y) => ({ view, points: [[3.05, y], [0.72 + (y - 3.7) * 0.13, y]] as P2[] })), ...[3.75, 3.35, 2.4].map((x) => ({ view, points: [[x, E - 0.72], [x, E + 0.72]] as P2[], rivets: true })),
        { view, points: [[5.6, 0], [5.6, 0.74]] as P2[] }, { view, points: [[3.3, E], [0.0, E]] as P2[] },
      ]),
    ],
    hatches: [
      // Door, windows, and the hatches of the side guns.
      { view: 'side', points: [[-1.95, 0.72], [-2.15, 0.74], [-2.35, 0.74], [-2.72, 0.62], [-2.8, 0.4], [-2.8, -0.35], [-2.7, -0.6], [-2.1, -0.62], [-1.97, -0.4]] }, { view: 'side', points: [[-3.0, 0.56], [-3.58, 0.55], [-3.58, 0.1], [-3.2, 0.1], [-3.0, 0.3]] }, { view: 'side', points: [[1.9, 1.32], [1.43, 1.34], [1.43, 0.92], [1.85, 0.92]] }, { view: 'side', points: [[1.38, 1.34], [1.05, 1.34], [1.0, 0.95], [1.38, 0.95]] },
      { view: 'side', points: [[-2.82, -0.32], [-3.42, -0.3], [-3.42, -0.58], [-2.85, -0.62]] }, { view: 'side', points: [[-3.65, -0.28], [-4.25, -0.25], [-4.25, -0.5], [-3.65, -0.53]] }, { view: 'side', points: [[2.4, 1.23], [2.25, 1.23], [2.25, 1.17], [2.4, 1.17]] },
      // The bombs hung upright on the right: doors below.
      { view: 'bottom', points: [[1.2, 0.05], [1.2, 0.55], [-0.6, 0.55], [-0.6, 0.05]] }, { view: 'bottom', points: [[2.3, E - 0.35], [2.3, E + 0.35], [0.3, E + 0.3], [0.3, E - 0.3]] }, { view: 'top', points: [[2.25, 3.9], [2.1, 3.9], [2.1, 4.02], [2.25, 4.02]], screws: true }, { view: 'top', points: [[2.4, 7.05], [2.28, 7.05], [2.28, 7.17], [2.4, 7.17]], screws: true },
      { view: 'top', points: [[4.35, 0.2], [4.35, 0.5], [4.0, 0.5], [4.0, 0.2]], screws: true },
    ],
    grilles: [{ view: 'side', at: [4.8, -0.25], size: [0.18, 0.4], slots: 5 }, { view: 'top', at: [3.32, E - 0.35], size: [0.1, 0.7], slots: 2 }],
    fabric: [
      { view: 'side', points: [[0.7, 0.9], [-8.2, 0.72], [-8.2, -0.27], [-2.0, -0.66], [0.7, -0.4]], gap: 0.75 }, { view: 'side', points: [[-6.5, 1.1], [-7.4, 1.97], [-8.5, 2.3], [-9.3, 2.25], [-9.33, 0.1], [-8.7, -0.25], [-8.6, 0.8]], gap: 0.29 },
      ...(['top', 'bottom'] as const).flatMap((view) => [{ view, points: [[0.98, 6.2], [1.5, 10.0], [1.05, 9.9], [0.4, 6.2]] as P2[], gap: 0.33 }, { view, points: [[-6.4, 0.3], [-6.7, 1.5], [-7.3, 2.4], [-8.0, 2.95], [-8.5, 2.8], [-8.65, 0.3]] as P2[], gap: 0.3 }]),
    ],
    metal: [{ view: 'side', points: [[6.05, -0.25], [5.75, -0.25], [5.6, -0.62], [6.05, -0.6]] }],
    soot: [{ view: 'side', at: [5.1, -0.55], length: 4.5, width: 0.35 }, { view: 'top', at: [3.2, E + 0.62], length: 3.2, width: 0.25 }, { view: 'bottom', at: [3.2, E + 0.5], length: 4.0, width: 0.45 }],
  },
  sources: [
    'Four-view drawing of the SM.79 "Sparviero", airwar.ru (Ugolok neba), http://www.airwar.ru/enc/bww2/sm79.html',
    'Span 21.2 m and length 16.2 m: specs.ts',
    'Estimated: section of the wing, blades, stringers and spacing of the ribs, doors below; the rear gun of the hump stands 1.5 m further back than on the real one',
  ],
};
