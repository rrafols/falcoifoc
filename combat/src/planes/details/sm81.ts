import type { Detail, P2, P3, Rib, Station } from './format';

// The SM.81 "Pipistrello" with radial engines: thick wing, fixed wheels in big spats, turret behind the cockpit.
// Measured on the drawing with a grid of 0.1 m. The airframe follows the propeller of the nose; the outer ones are, in the game,
// 0.65 m further forward and 0.55 m further out than on the drawing: the nacelles reach out to them.

/** x, height of the widest point, half-width, height of the top and of the bottom. */
const at = (x: number, z: number, w: number, top: number, bottom: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - bottom, eTop: 3, eBottom: 3.2, ...more });
const round = { eTop: 2, eBottom: 2 };
/** y, leading and trailing edge, height of the middle of the section (camber lifts it above the chord line), thickness in metres. */
const rib = (y: number, lead: number, trail: number, z: number, t: number, camber = 0.03): Rib => ({ y, lead, chord: lead - trail, z: z - camber * (lead - trail), thick: t / (lead - trail) });
/** The metal frame of a glazed part: rings at some stations, and bars along at some angles (90 = top). Only the left; it is mirrored. */
const cage = (s: Station[], rings: number[], bars: number[], r = 0.014): Detail['bits'] => {
  const on = (k: Station, degrees: number): P3 => {
    const a = (degrees * Math.PI) / 180, e = 2 / ((degrees > 0 ? k.eTop : k.eBottom) ?? 2);
    return [k.x, Math.max(0.001, k.w * Math.abs(Math.cos(a)) ** e), k.z + (degrees > 0 ? k.top : -k.bottom) * Math.abs(Math.sin(a)) ** e];
  };
  const bar = (from: P3, to: P3): Detail['bits'][number] => ({ kind: 'strut', from, to, r, finish: 'paint' });
  return [...rings.flatMap((i) => Array.from({ length: 10 }, (_, j) => bar(on(s[i], j * 18 - 90), on(s[i], j * 18 - 72)))), ...bars.flatMap((a) => s.slice(1).map((k, i) => bar(on(s[i], a), on(k, a))))];
};
const E = 2.85, X = 4.1;
/** The turret on its back, half sunk in the fuselage. */
const dome: Station[] = [
  at(1.42, 1.44, 0.1, 1.47, 1.41, round), at(1.52, 1.44, 0.32, 1.55, 1.4, round), at(1.7, 1.44, 0.46, 1.64, 1.4, round), at(1.98, 1.44, 0.52, 1.7, 1.4, round), at(2.26, 1.44, 0.46, 1.65, 1.4, round), at(2.44, 1.44, 0.32, 1.56, 1.4, round), at(2.54, 1.44, 0.1, 1.47, 1.41, round),
];
const cowl = (x: number, z: number, r: number, length: number): Station[] => [[-length, 1], [-length * 0.6, 1], [-0.22, 1], [-0.12, 0.985], [-0.04, 0.94], [0, 0.86]].map(([dx, k]) => at(x + dx, z, r * k, z + r * k, z - r * k, round));

export const detail: Detail | null = {
  hull: {
    stations: [
      at(-11.2, 0.05, 0.02, 0.18, -0.1), at(-10.7, 0.05, 0.1, 0.28, -0.42), at(-10.2, 0.06, 0.17, 0.35, -0.6), at(-9.6, 0.07, 0.25, 0.43, -0.7), at(-9.0, 0.08, 0.33, 0.53, -0.75), at(-8.3, 0.09, 0.42, 0.63, -0.8), at(-7.5, 0.1, 0.51, 0.73, -0.845), at(-6.5, 0.1, 0.61, 0.86, -0.905), at(-5.5, 0.1, 0.71, 0.99, -0.975), at(-4.5, 0.1, 0.78, 1.115, -1.04), at(-3.5, 0.1, 0.835, 1.23, -1.1),
      at(-2.5, 0.1, 0.875, 1.335, -1.17), at(-1.5, 0.1, 0.9, 1.4, -1.235), at(-0.5, 0.1, 0.91, 1.45, -1.28), at(0.5, 0.1, 0.915, 1.49, -1.3), at(1.3, 0.1, 0.915, 1.5, -1.3), at(2.3, 0.08, 0.9, 1.47, -1.29), at(2.68, 0.08, 0.89, 1.45, -1.28, { edge: true }),
      at(2.76, 0.06, 0.885, 0.98, -1.27), at(3.5, 0.02, 0.85, 0.95, -1.24), at(4.12, 0, 0.8, 0.88, -1.17), at(4.45, 0, 0.77, 0.8, -1.1, { eBottom: 2.6, eTop: 2.4 }), at(4.8, 0, 0.735, 0.715, -0.85, round), at(5.1, 0, 0.705, 0.66, -0.7, round), at(5.4, 0, 0.67, 0.6, -0.655, round), at(5.6, 0, 0.6, 0.54, -0.58, round),
    ],
  },
  pods: [
    { stations: dome, finish: 'glass' },
    { stations: cowl(6.2, 0, 0.72, 0.74), intake: 0.5 },
    { y: E, stations: cowl(X - 0.15, -0.45, 0.72, 0.66), intake: 0.5 },
    // Behind the engine, narrow, and on into the wing.
    { y: E, stations: [at(0.6, -0.5, 0.04, -0.42, -0.6, round), at(1.3, -0.48, 0.25, -0.18, -0.85, round), at(2.0, -0.46, 0.42, 0.0, -1.0, round), at(2.6, -0.45, 0.5, 0.07, -1.05, round), at(3.05, -0.45, 0.54, 0.1, -1.04, round), at(3.4, -0.45, 0.57, 0.13, -1.03, round)] },
    // Half-round fairing of the lower gun.
    { stations: [at(-4.95, -1.0, 0.03, -0.98, -1.04, round), at(-4.75, -1.0, 0.24, -0.9, -1.12, round), at(-4.4, -1.02, 0.36, -0.9, -1.185, round), at(-4.05, -1.04, 0.24, -0.9, -1.15, round), at(-3.85, -1.06, 0.03, -1.0, -1.09, round)] },
  ],
  wings: [{
    ribs: [
      rib(0, 2.95, -2.95, -0.57, 1.02), rib(0.85, 2.95, -2.92, -0.57, 1.02), rib(1.0, 2.95, -2.58, -0.57, 1.02), rib(1.2, 2.95, -2.16, -0.57, 1.02), rib(1.5, 2.95, -1.93, -0.57, 1.01), rib(2.0, 2.95, -1.87, -0.57, 1.0), rib(3.0, 2.95, -1.87, -0.57, 0.98), rib(3.4, 2.86, -1.845, -0.555, 0.965),
      rib(4.0, 2.72, -1.8, -0.52, 0.925), rib(5.0, 2.5, -1.7, -0.445, 0.85), rib(6.0, 2.29, -1.61, -0.355, 0.77), rib(7.0, 2.1, -1.5, -0.25, 0.68), rib(8.0, 1.89, -1.4, -0.15, 0.59), rib(9.0, 1.69, -1.31, -0.05, 0.495), rib(10.0, 1.49, -1.2, 0.04, 0.4), rib(10.6, 1.365, -1.14, 0.095, 0.34), rib(11.0, 1.255, -1.045, 0.13, 0.29), rib(11.3, 1.13, -0.91, 0.155, 0.24),
      rib(11.5, 1.02, -0.78, 0.17, 0.2), rib(11.68, 0.87, -0.62, 0.185, 0.155), rib(11.82, 0.7, -0.45, 0.195, 0.11), rib(11.93, 0.5, -0.26, 0.2, 0.06), rib(11.985, 0.28, -0.05, 0.205, 0.015),
    ],
    camber: 0.03, camberAt: 0.35, fillet: 0.12,
    flap: { from: 0.98, to: 7.62, hinge: [0.86, 0.82] }, aileron: { from: 7.68, to: 11.6, hinge: [0.805, 0.45] },
    controls: 'fabric',
  }],
  tailplane: {
    ribs: [
      rib(0, -7.35, -9.75, 0.3, 0.27, 0), rib(0.12, -7.37, -9.8, 0.3, 0.27, 0), rib(0.3, -7.41, -10.05, 0.3, 0.27, 0), rib(0.5, -7.47, -10.3, 0.3, 0.265, 0), rib(0.8, -7.59, -10.45, 0.3, 0.255, 0), rib(1.2, -7.755, -10.585, 0.3, 0.24, 0), rib(1.7, -7.96, -10.69, 0.3, 0.215, 0), rib(2.2, -8.23, -10.75, 0.3, 0.18, 0), rib(2.7, -8.61, -10.77, 0.3, 0.145, 0), rib(3.1, -8.97, -10.745, 0.3, 0.11, 0),
      rib(3.4, -9.31, -10.72, 0.3, 0.085, 0), rib(3.62, -9.6, -10.655, 0.3, 0.06, 0), rib(3.8, -9.86, -10.55, 0.3, 0.035, 0), rib(3.9, -10.06, -10.4, 0.3, 0.012, 0),
    ],
    elevator: { from: 0.32, to: 3.7, hinge: [0.87, 0.12] }, controls: 'fabric', finish: 'fabric',
  },
  fins: [{
    outline: [
      [-7.62, 0.68], [-7.8, 0.92], [-8.05, 1.24], [-8.35, 1.57], [-8.7, 1.87], [-9.1, 2.13], [-9.5, 2.31], [-9.9, 2.43], [-10.3, 2.49], [-10.65, 2.49], [-10.9, 2.42], [-11.07, 2.27], [-11.18, 2.03], [-11.22, 1.7], [-11.22, 0.3], [-11.24, 0.05], [-11.2, -0.2], [-11.08, -0.4], [-10.9, -0.51], [-10.6, -0.57], [-9.8, -0.65], [-9.7, 0.1], [-7.8, 0.45],
    ],
    hinge: [[-9.78, -0.8], [-9.78, 2.5]], thick: [0.24, 0.12], controls: 'fabric',
  }],
  canopies: [{
    kind: 'framed',
    sections: [{ x: 2.72, w: 0.72, sill: 0.98, top: 1.45, e: 3 }, { x: 3.25, w: 0.71, sill: 0.96, top: 1.395, e: 3 }, { x: 3.65, w: 0.68, sill: 0.93, top: 1.32, e: 3 }, { x: 3.95, w: 0.62, sill: 0.91, top: 1.17, e: 3 }, { x: 4.12, w: 0.55, sill: 0.89, top: 0.92, e: 3 }],
    windscreen: { from: 3.65, to: 4.12 },
    hoops: [{ x: 2.76, width: 0.06 }, { x: 3.2, width: 0.05 }, { x: 3.65, width: 0.06 }, { x: 3.95, width: 0.04 }], rails: [{ angle: 0, from: 2.72, to: 4.12, width: 0.06 }, { angle: 40, from: 2.72, to: 4.12, width: 0.05 }, { angle: 65, from: 2.72, to: 4.12, width: 0.05 }, { angle: 90, from: 2.72, to: 4.12, width: 0.07 }],
    eye: [3.2, 0, 1.14],
  }],
  propellers: [0, 1, 2].map((engine) => ({
    engine,
    spinner: [[0.16, 0], [0.155, 0.06], [0.13, 0.095], [0.02, 0.105], [-0.12, 0.11]] as P2[],
    blade: [[0.07, 0.05, 54], [0.16, 0.09, 48], [0.3, 0.17, 39], [0.45, 0.205, 32], [0.6, 0.2, 27], [0.78, 0.165, 23], [0.92, 0.105, 20], [1, 0.03, 18]] as P3[],
    colour: '#8d9296',
  })),
  cowlings: [{ engine: 0, cylinders: 9, rows: 1, opening: 0.61 }, { engine: 1, cylinders: 9, rows: 1, opening: 0.61 }, { engine: 2, cylinders: 9, rows: 1, opening: 0.61 }],
  bits: [
    ...cage(dome, [1, 2, 4], [0, 40, 90], 0.013),
    // The two guns of the turret and the one below.
    { kind: 'gun', from: [1.75, 0.13, 1.6], to: [0.75, 0.13, 1.85], r: 0.024 }, { kind: 'gun', from: [-3.95, 0, -1.08], to: [-4.75, 0, -1.35], r: 0.024, single: true },
    // Exhaust pipes, one below each cowling.
    { kind: 'exhaust', from: [5.55, 0.35, -0.6], to: [4.95, 0.38, -0.73], r: 0.06, single: true }, { kind: 'exhaust', from: [X - 0.75, E + 0.25, -1.0], to: [X - 1.75, E + 0.25, -1.16], r: 0.065 },
    // Legs of the wheels: one from the wing and a V from the fuselage.
    { kind: 'strut', from: [1.85, 2.42, -1.0], to: [1.85, 2.55, -1.95], r: 0.075, wide: 0.44, finish: 'paint' },
    { kind: 'strut', from: [2.25, 0.8, -1.2], to: [1.95, 2.5, -2.35], r: 0.06, wide: 0.24, finish: 'paint' }, { kind: 'strut', from: [0.45, 0.82, -1.25], to: [1.5, 2.5, -2.35], r: 0.05, wide: 0.18, finish: 'paint' }, { kind: 'strut', from: [0.15, 2.45, -1.0], to: [1.0, 2.6, -1.98], r: 0.045, wide: 0.17, finish: 'paint' },
    // Struts and wires of the tail.
    { kind: 'strut', from: [-8.3, 0.4, -0.45], to: [-8.42, 2.05, 0.2], r: 0.035, wide: 0.12, finish: 'paint' }, { kind: 'strut', from: [-9.6, 0.25, -0.5], to: [-9.6, 2.05, 0.2], r: 0.035, wide: 0.12, finish: 'paint' }, { kind: 'wire', from: [-9.65, 0.08, 2.1], to: [-9.6, 2.1, 0.4], r: 0.007 }, { kind: 'wire', from: [-9.65, 0.08, 2.1], to: [-8.4, 2.05, 0.4], r: 0.007 },
    { kind: 'wire', from: [0.5, 0, 1.5], to: [-9.3, 0, 2.2], r: 0.005, single: true }, { kind: 'pitot', from: [1.6, 10.35, 0.05], to: [2.45, 10.35, 0.05], r: 0.016, single: true },
    // Balances of the ailerons.
    ...[5.55, 10.45].map((y) => ({ kind: 'strut' as const, from: [-0.45 + (y - 5.5) * 0.09, y, -0.62 + (y - 5.5) * 0.11] as P3, to: [-0.75 + (y - 5.5) * 0.09, y, -0.88 + (y - 5.5) * 0.11] as P3, r: 0.02, wide: 0.08, finish: 'paint' as const })),
  ],
  wheels: [
    { at: [1.75, 2.62, -2.42], radius: 0.56, width: 0.24, spat: { stations: [
      at(0.08, -2.34, 0.01, -2.33, -2.36, round), at(0.35, -2.33, 0.07, -2.2, -2.46, round), at(0.8, -2.3, 0.16, -2.02, -2.6, round), at(1.3, -2.28, 0.21, -1.87, -2.7, round), at(1.75, -2.27, 0.225, -1.8, -2.75, round), at(2.15, -2.27, 0.21, -1.84, -2.75, round), at(2.45, -2.28, 0.17, -1.95, -2.7, round), at(2.65, -2.29, 0.1, -2.1, -2.55, round), at(2.73, -2.3, 0.02, -2.25, -2.36, round),
    ] } },
    { at: [-10.2, 0, -0.7], radius: 0.25, width: 0.15 },
  ],
  panels: {
    lines: [
      ...[5.1, 4.55, 3.7, 1.25, -2.85].flatMap((x) => (['side', 'top', 'bottom'] as const).map((view) => ({ view, points: (view === 'side' ? [[x, -1.3], [x, 1.5]] : [[x, 0], [x, 0.92]]) as P2[], rivets: true }))),
      // Stringers below the fabric.
      ...[[1.15, 0.9, 0.35], [0.6, 0.5, 0.25], [0.1, 0.1, 0.05], [-0.2, -0.2, -0.15], [-0.5, -0.45, -0.32], [-0.75, -0.7, -0.5], [-1.0, -0.9, -0.62]].map(([a, b, c]) => ({ view: 'side' as const, points: [[3.6, a], [-3.5, b], [-10.0, c]] as P2[] })), ...[0.25, 0.55].map((y) => ({ view: 'top' as const, points: [[1.2, y], [-9.5, y * 0.3]] as P2[] })),
      { view: 'side', points: [[5.4, 0.3], [3.7, 0.65], [1.5, 1.2]], rivets: true }, { view: 'side', points: [[5.4, -0.45], [3.6, -0.6]], rivets: true }, { view: 'side', points: [[2.05, -0.2], [1.2, 1.5]], rivets: true }, { view: 'side', points: [[-7.9, 0.75], [-9.75, 2.1]] },
      ...(['top', 'bottom'] as const).flatMap((view) => [
        // The three spars of the wooden wing.
        { view, points: [[1.8, 0.95], [1.8, 2.95], [0.8, 11.7]] as P2[], rivets: true }, { view, points: [[1.1, 0.95], [1.1, 2.95], [0.1, 11.7]] as P2[], rivets: true }, { view, points: [[-0.1, 0.95], [-0.1, 2.95], [-0.5, 9.0]] as P2[], rivets: true }, { view, points: [[2.9, 2.95], [-1.2, 2.95]] as P2[], rivets: true }, { view, points: [[0.85, 11.7], [-0.55, 11.7]] as P2[], rivets: true },
        ...[1.6, 2.25, 3.7, 4.5, 5.3, 6.1, 6.9, 7.7, 8.5, 9.3, 10.1, 10.9].map((y) => ({ view, points: [[2.8 - Math.max(0, y - 3) * 0.21, y], [-1.15 + Math.max(0, y - 3) * (y < 7.7 ? 0.05 : 0.09), y]] as P2[] })), { view, points: [[5.85, 0], [5.85, 0.7]] as P2[] }, { view, points: [[X - 0.35, E - 0.7], [X - 0.35, E + 0.7]] as P2[] },
      ]),
    ],
    hatches: [
      // Portholes, and the door on the left.
      ...[1.28, 0.48, -0.55, -1.55, -2.65, -3.65, -4.4, -5.27].map((x) => ({ view: 'side' as const, points: Array.from({ length: 10 }, (_, k) => [x + 0.15 * Math.cos(k * 0.628), 0.28 + 0.15 * Math.sin(k * 0.628)] as P2) })),
      { view: 'side', points: [[0.8, 0.96], [0.18, 0.96], [0.18, -0.02], [0.8, -0.02]] }, { view: 'side', points: [[-3.0, 0.42], [-3.25, 0.4], [-3.65, -0.1], [-3.65, -1.0], [-2.95, -1.05]] }, { view: 'side', points: [[-5.05, 0.5], [-5.8, 0.48], [-5.5, -0.08], [-5.05, -0.08]] },
      { view: 'side', points: [[3.0, 0.95], [3.0, 0.75], [3.6, 0.75], [3.6, 0.95]] }, { view: 'side', points: [[4.75, -0.9], [4.2, -0.9], [4.2, -1.12], [4.5, -1.12]] }, { view: 'bottom', points: [[0.15, 0.3], [0.15, 0.85], [-2.45, 0.85], [-2.45, 0.3]] }, { view: 'top', points: [[-0.4, 5.85], [-0.8, 5.85], [-0.8, 6.2], [-0.4, 6.2]], screws: true }, { view: 'bottom', points: [[4.5, 0], [4.5, 0.6], [4.0, 0.6], [4.0, 0]] },
    ],
    grilles: [{ view: 'bottom', at: [2.2, 1.4], size: [0.48, 0.55], slots: 8 }, { view: 'side', at: [2.95, 0.45], size: [0.2, 0.15], slots: 2 }],
    fabric: [
      { view: 'side', points: [[1.0, 1.1], [-2.8, 0.95], [-9.7, 0.35], [-9.7, -0.6], [-2.8, -1.0], [1.0, -0.2]], gap: 0.85 }, { view: 'side', points: [[-8.0, 1.05], [-8.7, 1.8], [-9.8, 2.35], [-10.7, 2.4], [-11.1, 2.0], [-11.15, -0.1], [-10.7, -0.5], [-9.85, -0.5], [-9.7, 0.6]], gap: 0.27 },
      ...(['top', 'bottom'] as const).flatMap((view) => [{ view, points: [[-1.24, 1.0], [-1.24, 2.95], [-0.8, 7.6], [0.05, 11.55], [-0.5, 11.55], [-1.05, 10.8], [-1.4, 7.7], [-1.83, 3.0], [-1.83, 1.0]] as P2[], gap: 0.32 }, { view, points: [[-7.55, 0.5], [-7.95, 1.6], [-8.6, 2.6], [-9.6, 3.55], [-10.4, 3.7], [-10.7, 2.6], [-10.5, 1.0], [-10.1, 0.4]] as P2[], gap: 0.33 }]),
    ],
    soot: [{ view: 'side', at: [5.0, -0.72], length: 4.0, width: 0.35 }, { view: 'bottom', at: [3.0, E + 0.25], length: 4.8, width: 0.45 }],
  },
  sources: [
    'Four-view drawing of the SM.81, airwar.ru (Ugolok neba), http://www.airwar.ru/enc/bww2/sm81.html',
    'Plate XXV of the SIAI manual with sections of the fuselage, scanned at the same address (sm81-3)',
    'Span 24 m and length 17.8 m: specs.ts',
    'Estimated: section of the wing, blades, stringers and spacing of the ribs, bomb doors',
  ],
};
