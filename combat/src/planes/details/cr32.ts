import type { Detail, P2, P3, Rib, Station } from './format';

// The CR.32 with two 12.7 mm guns above the engine, spats and the W of struts, as flown in Spain.
// Measured on the drawings with a grid of 0.1 m; the hub of the propeller is where the game has it.

/** x, height of the widest point, half-width, height of the top and of the bottom. */
const at = (x: number, z: number, w: number, top: number, bottom: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - bottom, eTop: 2.3, eBottom: 3, ...more });
const round = { eTop: 2, eBottom: 2 };
/** y, leading and trailing edge, height of the middle of the section (camber lifts it above the chord line), thickness in metres. */
const rib = (y: number, lead: number, trail: number, z: number, t: number, camber = 0.03): Rib => ({ y, lead, chord: lead - trail, z: z - camber * (lead - trail), thick: t / (lead - trail) });
/** A strut of the truss between the wings: streamlined tube with a wider end piece at each wing. */
const truss = (from: P3, to: P3): Detail['bits'] => {
  const k = (t: number): P3 => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t, from[2] + (to[2] - from[2]) * t];
  return [{ kind: 'strut', from, to, r: 0.018, wide: 0.05, finish: 'paint' }, { kind: 'strut', from, to: k(0.08), r: 0.026, wide: 0.068, finish: 'paint' }, { kind: 'strut', from: k(0.92), to, r: 0.026, wide: 0.068, finish: 'paint' }];
};

export const detail: Detail | null = {
  hull: {
    stations: [
      at(-3.94, 0.15, 0.03, 0.46, -0.19), at(-3.7, 0.15, 0.07, 0.475, -0.21), at(-3.4, 0.14, 0.125, 0.49, -0.25), at(-3.05, 0.12, 0.19, 0.505, -0.3), at(-2.75, 0.1, 0.22, 0.52, -0.35), at(-2.4, 0.08, 0.26, 0.535, -0.405),
      at(-2.0, 0.05, 0.3, 0.545, -0.47), at(-1.6, 0.03, 0.345, 0.552, -0.525), at(-1.25, 0, 0.378, 0.56, -0.57), at(-0.9, 0, 0.405, 0.57, -0.6), at(-0.6, 0, 0.425, 0.6, -0.625), at(-0.3, 0, 0.44, 0.625, -0.648), at(0.1, 0, 0.452, 0.63, -0.675),
      at(0.5, 0, 0.46, 0.63, -0.695), at(0.9, 0, 0.462, 0.62, -0.705), at(1.25, 0, 0.458, 0.6, -0.71), at(1.6, 0, 0.445, 0.565, -0.705), at(1.9, 0, 0.415, 0.515, -0.695), at(2.1, 0, 0.378, 0.455, -0.69, { edge: true }),
      // The nose narrows to the ring of the radiator; below it the chin stays deep.
      at(2.25, 0, 0.335, 0.4, -0.683), at(2.36, 0, 0.29, 0.335, -0.676), at(2.41, 0, 0.265, 0.3, -0.66), at(2.44, 0, 0.24, 0.27, -0.61),
    ],
  },
  pods: [
    // The headrest.
    { stations: [at(-2.05, 0.45, 0.02, 0.56, 0.4, round), at(-1.8, 0.47, 0.06, 0.625, 0.4, round), at(-1.55, 0.48, 0.09, 0.69, 0.4, round), at(-1.33, 0.49, 0.11, 0.725, 0.4, round)] },
    // The opening of the radiator in the chin, in front of the flat end of the hull.
    { stations: [at(2.05, -0.41, 0.18, -0.23, -0.59, round), at(2.38, -0.41, 0.215, -0.195, -0.625, round), at(2.48, -0.41, 0.2, -0.21, -0.61, round)], intake: 0.035 },
    // The ring behind the spinner.
    { finish: 'black', stations: [at(2.38, 0.05, 0.225, 0.275, -0.175, round), at(2.47, 0.05, 0.215, 0.265, -0.165, round)] },
    // The second fuel tank, in the middle of the upper wing.
    { stations: [at(-0.05, 0.88, 0.1, 0.945, 0.83, round), at(0.4, 0.9, 0.16, 1.04, 0.79, round), at(0.85, 0.9, 0.17, 1.06, 0.775, round), at(1.2, 0.89, 0.165, 1.03, 0.775, round), at(1.42, 0.875, 0.115, 0.97, 0.79, round), at(1.53, 0.865, 0.05, 0.9, 0.83, round), at(1.565, 0.86, 0.01, 0.865, 0.855, round)] },
    // Oil cooler below, on the centre line.
    { stations: [at(0.25, -0.68, 0.03, -0.66, -0.7, round), at(0.38, -0.68, 0.09, -0.6, -0.725, round), at(0.5, -0.68, 0.03, -0.66, -0.7, round)] },
  ],
  wings: [
    {
      ribs: [
        rib(0, 1.29, -0.09, 0.875, 0.16), rib(0.15, 1.29, -0.1, 0.875, 0.16), rib(0.27, 1.29, -0.17, 0.875, 0.16), rib(0.4, 1.29, -0.27, 0.875, 0.16), rib(0.5, 1.29, -0.3, 0.875, 0.16), rib(1.5, 1.29, -0.305, 0.895, 0.16), rib(2.5, 1.29, -0.305, 0.918, 0.16), rib(3.3, 1.288, -0.31, 0.935, 0.155),
        rib(3.6, 1.278, -0.31, 0.941, 0.15), rib(3.85, 1.26, -0.295, 0.946, 0.143), rib(4.05, 1.23, -0.27, 0.95, 0.133), rib(4.2, 1.19, -0.23, 0.951, 0.123), rib(4.33, 1.145, -0.19, 0.951, 0.112), rib(4.44, 1.085, -0.11, 0.95, 0.1), rib(4.53, 1.015, -0.02, 0.949, 0.088),
        rib(4.6, 0.93, 0.065, 0.948, 0.075), rib(4.66, 0.84, 0.15, 0.947, 0.06), rib(4.71, 0.72, 0.265, 0.946, 0.042), rib(4.745, 0.56, 0.43, 0.945, 0.015),
      ],
      camber: 0.03, camberAt: 0.35,
      aileron: { from: 2.35, to: 4.47, hinge: [0.795, 0.965] },
      finish: 'fabric', controls: 'fabric',
    },
    {
      ribs: [
        rib(0, 0.93, -0.4, -0.5, 0.15), rib(0.45, 0.93, -0.4, -0.493, 0.15), rib(1.2, 0.93, -0.39, -0.478, 0.148), rib(1.9, 0.93, -0.38, -0.463, 0.143), rib(2.2, 0.925, -0.375, -0.456, 0.136), rib(2.4, 0.91, -0.36, -0.451, 0.126), rib(2.55, 0.885, -0.33, -0.447, 0.115),
        rib(2.7, 0.835, -0.265, -0.443, 0.1), rib(2.82, 0.77, -0.18, -0.44, 0.085), rib(2.92, 0.685, -0.08, -0.438, 0.068), rib(3.0, 0.585, 0.03, -0.436, 0.05), rib(3.06, 0.46, 0.15, -0.435, 0.03), rib(3.09, 0.35, 0.26, -0.435, 0.012),
      ],
      camber: 0.03, camberAt: 0.35, fillet: 0.12,
      finish: 'fabric',
    },
  ],
  tailplane: {
    ribs: [
      rib(0, -2.95, -3.88, 0.39, 0.1, 0), rib(0.06, -2.97, -3.92, 0.39, 0.1, 0), rib(0.16, -2.97, -4.08, 0.39, 0.1, 0), rib(0.26, -3.0, -4.215, 0.39, 0.1, 0), rib(0.42, -3.105, -4.375, 0.39, 0.1, 0), rib(0.7, -3.295, -4.38, 0.39, 0.1, 0), rib(0.9, -3.43, -4.385, 0.39, 0.098, 0), rib(1.0, -3.49, -4.39, 0.39, 0.095, 0),
      rib(1.08, -3.53, -4.37, 0.39, 0.09, 0), rib(1.2, -3.54, -4.335, 0.39, 0.08, 0), rib(1.3, -3.555, -4.27, 0.39, 0.068, 0), rib(1.4, -3.605, -4.17, 0.39, 0.052, 0), rib(1.47, -3.67, -4.06, 0.39, 0.036, 0), rib(1.515, -3.77, -3.93, 0.39, 0.015, 0),
    ],
    elevator: { from: 0.07, to: 1.21, hinge: [0.87, 0.33] },
    finish: 'fabric', controls: 'fabric',
  },
  fins: [{
    outline: [
      [-3.06, 0.5], [-3.25, 0.655], [-3.5, 0.875], [-3.68, 1.03], [-3.75, 1.072], [-3.785, 1.09], [-3.815, 1.19], [-3.88, 1.275], [-3.97, 1.32], [-4.08, 1.333], [-4.2, 1.31], [-4.32, 1.245], [-4.42, 1.145], [-4.5, 1.01], [-4.56, 0.89], [-4.61, 0.76], [-4.63, 0.6], [-4.63, 0.42],
      [-4.61, 0.24], [-4.55, 0.1], [-4.44, 0.0], [-4.32, -0.09], [-4.18, -0.155], [-4.05, -0.19], [-3.92, -0.19], [-3.85, 0.1], [-3.1, 0.35],
    ],
    // Its balance is in front of the hinge, over the fin.
    hinge: [[-3.97, -0.2], [-3.97, 1.068], [-3.6, 1.078], [-3.6, 1.4]],
    thick: [0.1, 0.04],
    controls: 'fabric',
  }],
  canopies: [{
    kind: 'open',
    sections: [{ x: -1.5, w: 0.2, sill: 0.54, top: 0.55 }, { x: -1.2, w: 0.26, sill: 0.48, top: 0.49 }, { x: -0.98, w: 0.27, sill: 0.47, top: 0.49 }, { x: -0.955, w: 0.27, sill: 0.47, top: 0.535, e: 3.5 }, { x: -0.86, w: 0.24, sill: 0.51, top: 0.7, e: 3.5 }, { x: -0.73, w: 0.17, sill: 0.56, top: 0.8, e: 3.5 }, { x: -0.62, w: 0.16, sill: 0.6, top: 0.615, e: 3.5 }],
    windscreen: { from: -0.955, to: -0.62 },
    hoops: [{ x: -0.95, width: 0.022 }, { x: -0.73, width: 0.022 }],
    rails: [{ angle: 0, from: -0.955, to: -0.62, width: 0.022 }],
    headrest: { x: -1.32, top: 0.72, w: 0.11 },
    eye: [-1.08, 0, 0.745],
  }],
  propellers: [{
    engine: 0,
    spinner: [[0.235, 0], [0.21, 0.03], [0.14, 0.1], [0.05, 0.185], [0, 0.205], [-0.1, 0.215], [-0.12, 0.215]],
    blade: [[0.15, 0.085, 52], [0.25, 0.12, 47], [0.4, 0.165, 38], [0.55, 0.18, 31], [0.7, 0.165, 26], [0.85, 0.125, 22], [0.95, 0.075, 20], [1, 0.025, 19]],
    colour: '#8d9296',
  }],
  cowlings: [],
  bits: [
    // The two Breda-SAFAT, their muzzles in troughs of the cowling.
    { kind: 'gun', from: [1.25, 0.15, 0.545], to: [1.9, 0.15, 0.53], r: 0.026, finish: 'black' },
    // Exhausts, six on each side.
    { kind: 'exhaust', from: [1.92, 0.4, 0.2], to: [1.83, 0.448, 0.195], r: 0.034, more: 5, step: [-0.157, 0.008, 0] },
    // The W between the wings, in front and behind.
    ...([[0.86, 1.03], [0.08, 0.28]] as P2[]).flatMap(([low, high]) => [
      ...truss([low, 0.42, 0.3], [high, 0.82, 0.8]), ...truss([high, 0.98, 0.8], [low, 1.86, -0.39]), ...truss([low, 2.04, -0.39], [high, 3.2, 0.87]),
    ]),
    // The cabane and the bracing wires inside the truss.
    { kind: 'strut', from: [0.8, 0.36, 0.45], to: [1.0, 0.13, 0.8], r: 0.016, wide: 0.035, finish: 'paint' }, { kind: 'strut', from: [0.77, 0.36, 0.45], to: [0.4, 0.13, 0.78], r: 0.016, wide: 0.035, finish: 'paint' }, { kind: 'strut', from: [0.0, 0.38, 0.35], to: [0.25, 0.13, 0.8], r: 0.016, wide: 0.035, finish: 'paint' },
    { kind: 'wire', from: [1.0, 0.85, 0.78], to: [0.1, 0.5, -0.4], r: 0.005 }, { kind: 'wire', from: [0.35, 0.85, 0.78], to: [0.8, 0.5, -0.4], r: 0.005 },
    // Undercarriage: the main leg, and the two braces that meet under the fuselage.
    { kind: 'strut', from: [0.88, 0.44, 0.12], to: [0.98, 0.72, -0.62], r: 0.026, wide: 0.05, finish: 'paint' }, { kind: 'strut', from: [0.96, 0.69, -0.55], to: [1.08, 0.93, -1.22], r: 0.034, wide: 0.075, finish: 'paint' },
    { kind: 'strut', from: [1.6, 0.03, -0.68], to: [1.3, 0.93, -1.28], r: 0.024, wide: 0.05, finish: 'paint' }, { kind: 'strut', from: [0.82, 0.03, -0.68], to: [0.98, 0.93, -1.28], r: 0.024, wide: 0.05, finish: 'paint' },
    // Struts of the tailplane, above and below.
    { kind: 'strut', from: [-3.95, 0.04, -0.15], to: [-3.82, 0.82, 0.36], r: 0.013, wide: 0.026, finish: 'paint' }, { kind: 'wire', from: [-3.83, 0.03, 1.0], to: [-3.8, 0.85, 0.43], r: 0.005 },
    { kind: 'strut', from: [-3.4, 0, -0.25], to: [-3.62, 0, -0.42], r: 0.05, wide: 0.12, finish: 'paint', single: true },
    // The balances of the ailerons, small wings on two posts.
    { kind: 'strut', from: [0.16, 3.29, 1.155], to: [0.16, 4.01, 1.17], r: 0.014, wide: 0.072, finish: 'paint' }, { kind: 'strut', from: [0.13, 3.44, 1.0], to: [0.16, 3.44, 1.15], r: 0.01, wide: 0.02 }, { kind: 'strut', from: [0.13, 3.86, 1.01], to: [0.16, 3.86, 1.16], r: 0.01, wide: 0.02 },
    { kind: 'mast', from: [0.88, 0.1, 1.04], to: [0.88, 0.1, 1.15], r: 0.014, single: true },
    // Step below the cockpit, a bent tube.
    { kind: 'step', from: [-1.27, 0.22, -0.57], to: [-1.28, 0.24, -0.66], r: 0.01, wide: 0.012 }, { kind: 'step', from: [-1.28, 0.24, -0.66], to: [-1.46, 0.24, -0.65], r: 0.01, wide: 0.012 }, { kind: 'step', from: [-1.46, 0.24, -0.65], to: [-1.46, 0.22, -0.54], r: 0.01, wide: 0.012 },
    { kind: 'light', from: [0.63, 4.72, 0.945], to: [0.67, 4.74, 0.945], r: 0.02 },
  ],
  wheels: [
    { at: [1.15, 1.06, -1.38], radius: 0.43, width: 0.14, spat: { stations: [
      at(0.4, -1.34, 0.01, -1.33, -1.35, round), at(0.5, -1.33, 0.04, -1.22, -1.38, round), at(0.65, -1.3, 0.075, -1.1, -1.43, round), at(0.82, -1.25, 0.105, -0.98, -1.48, round), at(1.0, -1.22, 0.123, -0.895, -1.525, round), at(1.2, -1.2, 0.128, -0.858, -1.555, round),
      at(1.38, -1.2, 0.12, -0.885, -1.57, round), at(1.52, -1.21, 0.1, -0.96, -1.57, round), at(1.62, -1.22, 0.07, -1.06, -1.48, round), at(1.68, -1.27, 0.02, -1.2, -1.36, round),
    ] } },
    { at: [-3.63, 0, -0.52], radius: 0.13, width: 0.09, spat: { stations: [at(-3.84, -0.45, 0.01, -0.44, -0.46, round), at(-3.72, -0.44, 0.05, -0.37, -0.52, round), at(-3.58, -0.43, 0.062, -0.35, -0.53, round), at(-3.47, -0.43, 0.045, -0.37, -0.52, round), at(-3.42, -0.45, 0.01, -0.43, -0.49, round)] } },
  ],
  panels: {
    lines: [
      // Metal sheets of the engine.
      { view: 'side', points: [[2.1, 0.45], [2.08, 0.3], [2.1, -0.05]], rivets: true }, { view: 'side', points: [[2.4, -0.05], [2.1, -0.05]] }, { view: 'side', points: [[2.42, -0.14], [0.95, -0.14]] }, { view: 'side', points: [[2.08, 0.27], [0.95, 0.27]], rivets: true },
      { view: 'side', points: [[2.08, 0.145], [0.95, 0.145]], rivets: true }, { view: 'side', points: [[1.93, -0.14], [1.93, -0.69]] }, { view: 'side', points: [[1.7, -0.14], [1.7, -0.7]] }, { view: 'side', points: [[1.3, -0.19], [1.3, -0.7]] }, { view: 'side', points: [[1.7, -0.19], [0.95, -0.19]] },
      { view: 'side', points: [[0.95, 0.27], [0.95, 0.6]] }, { view: 'side', points: [[0.42, 0.27], [0.42, -0.12], [0.25, -0.3], [0.12, -0.3]] }, { view: 'side', points: [[0.42, 0.27], [-3.95, 0.27]], rivets: true },
      { view: 'side', points: [[0.57, 0.38], [-0.43, 0.38], [-0.43, 0.63]] }, { view: 'side', points: [[-1.34, 0.72], [-1.34, -0.55]], rivets: true }, { view: 'side', points: [[-1.83, 0.55], [-1.83, -0.48]] }, { view: 'side', points: [[-2.3, 0.53], [-2.3, 0.27]] }, { view: 'side', points: [[-2.75, 0.52], [-2.75, 0.27]] },
      { view: 'side', points: [[-3.2, 0.27], [-3.2, -0.28]], rivets: true }, { view: 'side', points: [[-3.22, -0.23], [-3.94, -0.14]] }, { view: 'side', points: [[-2.75, 0.32], [-3.0, 0.42], [-3.6, 0.46], [-3.9, 0.45]] },
      // Stringers under the fabric.
      ...[[0.14, 0.14], [0.01, 0.01], [-0.15, -0.12], [-0.33, -0.24]].map(([a, b]) => ({ view: 'side' as const, points: [[-0.1, a], [-3.15, b]] as P2[] })), { view: 'side', points: [[-0.7, -0.46], [-1.8, -0.43]] },
      { view: 'top', points: [[2.1, 0], [2.1, 0.38]] }, { view: 'top', points: [[2.1, 0.33], [1.8, 0.4], [1.3, 0.41]] }, { view: 'top', points: [[0.02, 0], [0.02, 0.45]] }, { view: 'top', points: [[-1.33, 0], [-1.33, 0.36]] }, { view: 'top', points: [[-2.75, 0], [-2.75, 0.22]] },
      { view: 'top', points: [[1.15, 0.17], [-0.1, 0.17]] }, { view: 'top', points: [[0.41, 2.12], [0.41, 4.47]] }, { view: 'top', points: [[0.04, 2.12], [0.41, 2.12]] },
      ...[2.0, 1.7, 1.3, 0.4, -0.5].map((x) => ({ view: 'bottom' as const, points: [[x, 0], [x, 0.4]] as P2[], rivets: true })), { view: 'bottom', points: [[2.35, 0.22], [-0.5, 0.24]] },
    ],
    hatches: [
      { view: 'side', points: [[-0.84, 0.03], [-1.12, 0.03], [-1.12, -0.18], [-0.84, -0.18]], screws: true }, { view: 'side', points: [[-0.95, -0.01], [-1.08, -0.01], [-1.08, -0.11], [-0.95, -0.11]] }, { view: 'side', points: [[-2.75, 0.22], [-2.86, 0.22], [-2.93, 0.12], [-2.86, 0.02], [-2.75, 0.02]], screws: true },
      { view: 'side', points: [[-2.73, -0.2], [-2.82, -0.2], [-2.82, -0.27], [-2.73, -0.27]] }, { view: 'side', points: [[1.28, -0.3], [1.17, -0.3], [1.17, -0.39], [1.28, -0.39]], screws: true }, { view: 'side', points: [[0.42, 0.52], [0.32, 0.52], [0.32, 0.46], [0.42, 0.46]] },
      { view: 'top', points: [[2.35, 0], [2.35, 0.05], [2.25, 0.05], [2.25, 0]] }, { view: 'top', points: [[1.1, 0.9], [0.95, 0.9], [0.95, 1.04], [1.1, 1.04]], screws: true }, { view: 'top', points: [[1.1, 3.1], [0.95, 3.1], [0.95, 3.24], [1.1, 3.24]], screws: true }, { view: 'top', points: [[0.24, 0.93], [0.08, 0.93], [0.08, 0.98], [0.24, 0.98]] },
      { view: 'bottom', points: [[1.65, 0], [1.65, 0.2], [1.35, 0.2], [1.35, 0]], screws: true },
    ],
    grilles: [
      // The two halves of the radiator round the propeller, and the louvres.
      { view: 'side', at: [2.12, -0.04], size: [0.27, 0.4], slots: 18 }, { view: 'top', at: [2.13, 0.08], size: [0.25, 0.22], slots: 12 }, { view: 'side', at: [0.98, 0.32], size: [0.2, 0.17], slots: 5 }, { view: 'side', at: [0.98, -0.03], size: [0.1, 0.12], slots: 3 }, { view: 'side', at: [1.95, -0.01], size: [0.08, 0.1], slots: 2 },
    ],
    fabric: [
      ...(['top', 'bottom'] as const).flatMap((view) => [
        { view, points: [[1.2, 0.2], [1.2, 3.7], [1.1, 4.3], [0.85, 4.63], [0.4, 4.6], [0.44, 4.45], [0.44, 2.12], [-0.29, 2.12], [-0.29, 0.5]] as P2[], gap: 0.2 }, { view, points: [[0.4, 2.13], [0.4, 4.45], [0.1, 4.55], [-0.2, 4.25], [-0.3, 3.7], [-0.3, 2.13]] as P2[], gap: 0.2 },
      ]),
      { view: 'side', points: [[-0.05, 0.25], [-3.2, 0.25], [-3.2, -0.25], [-1.35, -0.53], [-0.05, -0.35]], gap: 0.6 }, { view: 'side', points: [[-3.3, 0.68], [-3.75, 1.05], [-4.05, 1.31], [-4.45, 1.08], [-4.61, 0.6], [-4.5, 0.08], [-4.05, -0.17], [-3.98, 0.5]], gap: 0.17 },
    ],
    metal: [{ view: 'side', points: [[2.0, 0.245], [0.98, 0.245], [0.98, 0.16], [2.0, 0.16]] }],
    soot: [{ view: 'side', at: [1.8, 0.2], length: 2.6, width: 0.24 }, { view: 'bottom', at: [1.3, 0.05], length: 2.0, width: 0.2 }, { view: 'top', at: [1.82, 0.15], length: 0.6, width: 0.08 }],
  },
  sources: [
    'Fiat CR.32 3-view line drawing.svg, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Fiat_CR.32_3-view_line_drawing.svg',
    'Three-view drawing and section of the CR.32, airwar.ru (Ugolok neba), http://www.airwar.ru/enc/fww2/cr32.html',
    'Span 9.5 m and length 7.47 m: specs.ts. Estimated: camber of the wings, pitch of the blades, chord of the lower wing near the tips, hatches below',
  ],
};
