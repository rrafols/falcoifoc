import type { Detail, P2, Rib, Station } from './format';

// The B of the Legion Condor: Jumo 210, the radiator in the chin, two blades, struts below the tailplane.
// Measured on the drawing with a grid of 0.1 m; the hub of the propeller is where the game has it, and so the wing and the
// pilot come out about half a metre further forward than in shapes.ts.

/** x, height of the widest point, half-width, height of the top and of the bottom. */
const at = (x: number, z: number, w: number, top: number, bottom: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - bottom, eTop: 2.3, eBottom: 2.5, ...more });
const round = { eTop: 2, eBottom: 2 };
/** y, leading and trailing edge, height of the middle of the section (camber lifts it above the chord line), thickness in metres. */
const rib = (y: number, lead: number, trail: number, z: number, t: number, camber = 0.025): Rib => ({ y, lead, chord: lead - trail, z: z - camber * (lead - trail), thick: t / (lead - trail) });

export const detail: Detail | null = {
  hull: {
    stations: [
      at(-4.63, 0.32, 0.045, 0.48, 0.165), at(-4.25, 0.28, 0.1, 0.51, 0.11), at(-4.0, 0.24, 0.135, 0.56, 0.055), at(-3.72, 0.2, 0.158, 0.625, -0.002), at(-3.5, 0.17, 0.18, 0.642, -0.05), at(-3.0, 0.1, 0.222, 0.688, -0.15), at(-2.5, 0.05, 0.262, 0.72, -0.24),
      at(-2.0, 0, 0.297, 0.75, -0.32), at(-1.5, -0.03, 0.33, 0.777, -0.385), at(-1.0, -0.06, 0.352, 0.802, -0.44), at(-0.73, -0.07, 0.362, 0.815, -0.465, { edge: true }),
      // Lower where the canopy stands.
      at(-0.42, -0.08, 0.372, 0.47, -0.485, { eTop: 5 }), at(0, -0.09, 0.38, 0.47, -0.5, { eTop: 5, eBottom: 2.8 }), at(0.45, -0.1, 0.385, 0.475, -0.505, { eTop: 5, eBottom: 3 }), at(0.6, -0.1, 0.386, 0.54, -0.505, { eTop: 3, eBottom: 3 }), at(0.7, -0.1, 0.386, 0.598, -0.505, { eBottom: 3 }),
      at(1.1, -0.1, 0.385, 0.587, -0.497, { eBottom: 3 }), at(1.5, -0.1, 0.383, 0.57, -0.475, { eBottom: 2.8 }), at(1.9, -0.08, 0.378, 0.546, -0.447), at(2.25, -0.05, 0.37, 0.51, -0.42), at(2.5, -0.02, 0.36, 0.468, -0.385), at(2.7, 0, 0.343, 0.42, -0.34),
      at(2.85, 0.01, 0.31, 0.35, -0.295, round), at(2.93, 0.02, 0.285, 0.31, -0.268, round), at(2.96, 0.02, 0.275, 0.296, -0.256, round),
    ],
  },
  pods: [
    // The bath of the radiator, its opening like a smile.
    { stations: [at(1.05, -0.38, 0.3, -0.33, -0.495, { eBottom: 4 }), at(1.5, -0.36, 0.35, -0.3, -0.51, { eBottom: 4 }), at(1.9, -0.34, 0.37, -0.27, -0.528, { eBottom: 3.6 }), at(2.15, -0.34, 0.372, -0.26, -0.525, { eBottom: 3.2 }), at(2.28, -0.34, 0.362, -0.26, -0.505, { eBottom: 3 })], intake: 0.16 },
    // Oil cooler below the left wing, and the intake of the supercharger on the right of the nose.
    { y: 0.8, single: true, stations: [at(0.72, -0.4, 0.045, -0.3, -0.45, { eTop: 6, eBottom: 5 }), at(0.85, -0.42, 0.06, -0.3, -0.545, { eTop: 6, eBottom: 5 }), at(1.0, -0.43, 0.06, -0.3, -0.55, { eTop: 6, eBottom: 5 })], intake: 0.06 },
    { y: -0.21, single: true, stations: [at(1.5, 0.47, 0.03, 0.52, 0.42, round), at(1.65, 0.51, 0.055, 0.585, 0.44, round), at(1.81, 0.53, 0.068, 0.625, 0.45, round)], intake: 0.1 },
  ],
  wings: [{
    ribs: [
      rib(0, 1.545, -0.66, -0.35, 0.29), rib(0.38, 1.54, -0.62, -0.33, 0.28), rib(0.52, 1.53, -0.535, -0.318, 0.262), rib(1.0, 1.5, -0.462, -0.272, 0.245), rib(2.0, 1.44, -0.285, -0.175, 0.218), rib(3.0, 1.382, -0.105, -0.07, 0.183),
      rib(4.0, 1.322, 0.065, 0.042, 0.142), rib(4.5, 1.292, 0.155, 0.098, 0.115), rib(4.8, 1.265, 0.21, 0.13, 0.09), rib(4.86, 1.245, 0.235, 0.137, 0.082), rib(4.9, 1.2, 0.42, 0.142, 0.066), rib(4.925, 1.145, 0.66, 0.145, 0.044), rib(4.945, 1.07, 0.86, 0.147, 0.016),
    ],
    camber: 0.025, camberAt: 0.35, fillet: 0.2,
    flap: { from: 0.52, to: 2.9, hinge: [0.832, 0.86] },
    aileron: { from: 2.93, to: 4.8, hinge: [0.84, 0.822] },
    controls: 'fabric',
  }],
  tailplane: {
    ribs: [
      rib(0, -3.93, -4.64, 0.77, 0.095, 0), rib(0.05, -3.93, -4.65, 0.77, 0.095, 0), rib(0.27, -3.955, -4.86, 0.77, 0.09, 0), rib(0.5, -3.985, -4.852, 0.77, 0.082, 0), rib(1.0, -4.045, -4.815, 0.77, 0.062, 0), rib(1.25, -4.08, -4.785, 0.77, 0.052, 0),
      rib(1.33, -4.105, -4.765, 0.77, 0.046, 0), rib(1.38, -4.15, -4.71, 0.77, 0.038, 0), rib(1.41, -4.22, -4.63, 0.77, 0.028, 0), rib(1.428, -4.33, -4.5, 0.77, 0.012, 0),
    ],
    elevator: { from: 0.06, to: 1.39, hinge: [0.835, 0.66] },
    controls: 'fabric',
  },
  fins: [{
    outline: [
      [-3.7, 0.61], [-3.78, 0.675], [-3.88, 0.8], [-4.0, 0.98], [-4.15, 1.22], [-4.26, 1.39], [-4.31, 1.43], [-4.42, 1.462], [-4.55, 1.476], [-4.7, 1.462], [-4.87, 1.395], [-5.0, 1.275], [-5.11, 1.1], [-5.19, 0.88], [-5.245, 0.65], [-5.285, 0.42],
      [-5.27, 0.37], [-5.18, 0.315], [-4.9, 0.225], [-4.64, 0.165], [-4.55, 0.45], [-3.75, 0.5],
    ],
    // The balance of the rudder makes the corner at the top.
    hinge: [[-4.65, 0.15], [-4.65, 1.16], [-4.31, 1.425], [-4.2, 1.5]],
    thick: [0.12, 0.05],
    controls: 'fabric',
  }],
  canopies: [{
    kind: 'framed',
    sections: [
      { x: -0.71, w: 0.15, sill: 0.74, top: 0.81 }, { x: -0.6, w: 0.22, sill: 0.64, top: 0.8, e: 2.5 }, { x: -0.42, w: 0.285, sill: 0.43, top: 0.765, e: 3 }, { x: -0.3, w: 0.29, sill: 0.42, top: 0.758, e: 3 }, { x: 0.35, w: 0.288, sill: 0.42, top: 0.758, e: 3 },
      { x: 0.52, w: 0.26, sill: 0.44, top: 0.775, e: 3 }, { x: 0.68, w: 0.17, sill: 0.575, top: 0.6, e: 3 },
    ],
    windscreen: { from: 0.52, to: 0.68, flat: 0.12 },
    hoops: [{ x: -0.42, width: 0.04 }, { x: -0.36, width: 0.03 }, { x: 0.02, width: 0.03 }, { x: 0.35, width: 0.045 }, { x: 0.52, width: 0.035 }],
    rails: [{ angle: 0, from: -0.7, to: 0.68, width: 0.035 }, { angle: 58, from: -0.6, to: 0.52, width: 0.03 }],
    headrest: { x: -0.44, top: 0.68, w: 0.14 },
    eye: [-0.16, 0, 0.6],
  }],
  propellers: [{
    engine: 0,
    // Blunt, with the opening for a gun through the hub.
    spinner: [[0.17, 0.045], [0.205, 0.06], [0.205, 0.105], [0.18, 0.13], [0.1, 0.19], [0.02, 0.235], [-0.05, 0.263], [-0.085, 0.27]],
    blade: [[0.16, 0.1, 50], [0.24, 0.12, 46], [0.36, 0.18, 39], [0.5, 0.215, 32], [0.65, 0.21, 27], [0.8, 0.175, 23], [0.92, 0.115, 20], [1, 0.03, 18]],
    colour: '#2f3a30',
  }],
  cowlings: [],
  bits: [
    { kind: 'gun', from: [1.55, 0.115, 0.545], to: [2.02, 0.115, 0.545], r: 0.022 },
    { kind: 'gun', from: [3.0, 0, 0.02], to: [3.24, 0, 0.02], r: 0.024, single: true },
    // Exhausts, six short ones on each side.
    { kind: 'exhaust', from: [2.58, 0.335, -0.09], to: [2.49, 0.378, -0.095], r: 0.028, more: 5, step: [-0.145, 0.0045, 0] },
    { kind: 'strut', from: [-4.05, 0.11, 0.16], to: [-4.2, 0.64, 0.75], r: 0.016, wide: 0.045, finish: 'paint' },
    { kind: 'mast', from: [-0.7, 0, 0.8], to: [-0.7, 0, 1.26], r: 0.014, wide: 0.024, single: true }, { kind: 'wire', from: [-0.7, 0, 1.25], to: [-4.27, 0, 1.42], r: 0.004, single: true },
    { kind: 'pitot', from: [1.05, 3.35, -0.1], to: [1.55, 3.35, -0.13], r: 0.012, single: true },
    // Balances of the ailerons.
    { kind: 'strut', from: [0.33, 3.82, -0.02], to: [0.45, 3.82, -0.15], r: 0.008, wide: 0.014 }, { kind: 'strut', from: [0.4, 3.82, -0.16], to: [0.52, 3.82, -0.16], r: 0.026, wide: 0.03 },
    { kind: 'strut', from: [-4.18, 0, 0.12], to: [-4.33, 0, -0.08], r: 0.022, wide: 0.03, finish: 'metal', single: true },
  ],
  // The tail wheel stays out.
  wheels: [{ at: [-4.36, 0, -0.11], radius: 0.13, width: 0.09 }],
  panels: {
    lines: [
      // Joints of the fuselage, made of halves that overlap.
      ...[-0.73, -1.23, -1.73, -2.23, -2.73, -3.23, -3.67].flatMap((x) => (['side', 'top', 'bottom'] as const).map((view) => ({ view, points: (view === 'side' ? [[x, -0.5], [x, 0.85]] : [[x, 0], [x, 0.36]]) as P2[], rivets: true }))),
      { view: 'side', points: [[-0.4, 0.42], [-3.67, 0.41]], rivets: true }, { view: 'side', points: [[-0.73, 0.7], [-3.67, 0.55]], rivets: true }, { view: 'side', points: [[0.2, 0.04], [-1.5, 0.12], [-4.0, 0.29]], rivets: true }, { view: 'side', points: [[-0.73, -0.31], [-2.2, -0.16], [-4.0, 0.12]], rivets: true },
      { view: 'side', points: [[1.17, 0.4], [-0.4, 0.41]], rivets: true }, { view: 'side', points: [[1.17, 0.58], [1.17, 0.05]], rivets: true }, { view: 'side', points: [[0.53, 0.42], [0.53, 0.09]], rivets: true }, { view: 'side', points: [[-0.36, 0.41], [-0.36, -0.2]], rivets: true },
      // Cowling of the engine.
      { view: 'side', points: [[2.9, 0.33], [2.9, -0.28]] }, { view: 'side', points: [[2.68, 0.43], [2.68, 0.08]], rivets: true }, { view: 'side', points: [[1.8, 0.55], [1.8, -0.02]], rivets: true }, { view: 'side', points: [[2.68, 0.08], [1.86, 0.08], [1.84, -0.02]] },
      { view: 'side', points: [[2.9, -0.04], [2.68, -0.04]] }, { view: 'side', points: [[2.68, -0.15], [1.52, -0.15]] }, { view: 'side', points: [[1.8, -0.02], [1.17, -0.02]], rivets: true }, { view: 'side', points: [[2.33, -0.15], [2.28, -0.24], [2.28, -0.46]] }, { view: 'side', points: [[2.13, -0.15], [2.13, -0.52]], rivets: true }, { view: 'side', points: [[1.82, -0.15], [1.93, -0.35], [1.95, -0.52]], rivets: true },
      { view: 'side', points: [[-3.75, 0.65], [-3.9, 0.55], [-4.1, 0.5], [-4.63, 0.47]] }, { view: 'side', points: [[-4.1, 1.17], [-4.63, 1.16]], rivets: true }, { view: 'side', points: [[-3.95, 0.82], [-4.63, 0.82]], rivets: true },
      { view: 'top', points: [[2.68, 0], [2.68, 0.35]], rivets: true }, { view: 'top', points: [[1.8, 0], [1.8, 0.38]], rivets: true }, { view: 'top', points: [[1.17, 0], [1.17, 0.28], [0.7, 0.28]] }, { view: 'bottom', points: [[2.68, 0], [2.68, 0.35]], rivets: true }, { view: 'bottom', points: [[1.17, 0], [1.17, 0.38]], rivets: true },
      // Wing: spar, ribs, the slats that opened by themselves, and the tip.
      ...(['top', 'bottom'] as const).flatMap((view) => [
        { view, points: [[1.24, 0.52], [1.2, 2.5]] as P2[], rivets: true }, { view, points: [[0.72, 0.52], [0.72, 4.75]] as P2[], rivets: true }, { view, points: [[0.46, 2.1], [0.46, 4.75]] as P2[], rivets: true }, { view, points: [[0.97, 1.8], [0.97, 4.75]] as P2[], rivets: true },
        { view, points: [[1.41, 2.52], [1.2, 2.52], [1.14, 4.8]] as P2[] }, { view, points: [[1.27, 4.8], [0.2, 4.8]] as P2[], rivets: true }, { view, points: [[1.5, 0.46], [-0.55, 0.46]] as P2[], rivets: true },
        ...[0.75, 0.93, 1.05, 1.14, 1.43, 1.78].map((y) => ({ view, points: [[1.48, y], [-0.13, y]] as P2[], rivets: true })), ...[2.58, 2.88, 3.16, 3.42, 3.67, 3.92, 4.18, 4.44].map((y) => ({ view, points: [[1.19, y], [0.1 + (y - 2.6) * 0.14, y]] as P2[], rivets: true })),
        ...[0.27, 0.5, 0.74, 0.98, 1.22].map((y) => ({ view, points: [[-3.96 - y * 0.09, y], [-4.53, y]] as P2[], rivets: true })),
      ]),
    ],
    hatches: [
      { view: 'side', points: [[-2.29, 0.28], [-2.65, 0.28], [-2.65, -0.02], [-2.29, -0.02]], screws: true }, { view: 'side', points: [[-0.14, 0.36], [-0.2, 0.35], [-0.2, 0.24], [-0.14, 0.23]] }, { view: 'side', points: [[1.14, 0.33], [1.06, 0.33], [1.06, 0.24], [1.14, 0.24]] },
      { view: 'side', points: [[0.26, 0.21], [0.22, 0.21], [0.22, 0.15], [0.26, 0.15]] }, { view: 'side', points: [[-0.75, -0.36], [-0.9, -0.36], [-0.88, -0.42], [-0.77, -0.42]] }, { view: 'side', points: [[-1.26, 0.77], [-1.42, 0.76], [-1.42, 0.72], [-1.26, 0.73]] },
      { view: 'top', points: [[0.56, 1.8], [-0.04, 1.8], [-0.02, 2.05], [0.56, 2.05]], screws: true }, { view: 'top', points: [[0.57, 0.98], [0.46, 0.98], [0.46, 1.09], [0.57, 1.09]] }, { view: 'top', points: [[1.17, 0.75], [1.04, 0.75], [1.04, 0.88], [1.17, 0.88]] }, { view: 'top', points: [[0.75, 0.4], [0.58, 0.4], [0.58, 0.49], [0.75, 0.49]] },
      // The wheels, half covered.
      { view: 'bottom', points: [[1.42, 1.45], [1.33, 1.67], [1.1, 1.76], [0.87, 1.67], [0.78, 1.45], [0.87, 1.22], [1.1, 1.13], [1.33, 1.22]] }, { view: 'bottom', points: [[1.22, 0.55], [1.22, 1.2], [0.98, 1.2], [0.98, 0.55]] },
      { view: 'bottom', points: [[0.3, 0], [0.3, 0.2], [-0.1, 0.2], [-0.1, 0]], screws: true },
    ],
    grilles: [{ view: 'side', at: [2.62, 0.16], size: [0.05, 0.05], slots: 3 }, { view: 'top', at: [2.86, 0.08], size: [0.04, 0.12], slots: 1 }],
    fabric: [
      ...(['top', 'bottom'] as const).flatMap((view) => [
        { view, points: [[0.12, 2.95], [0.38, 4.78], [0.23, 4.78], [-0.1, 2.95]] as P2[], gap: 0.27 }, { view, points: [[-4.55, 0.12], [-4.55, 1.38], [-4.76, 1.33], [-4.85, 0.3]] as P2[], gap: 0.22 },
      ]),
      { view: 'side', points: [[-4.67, 0.2], [-4.67, 1.17], [-4.45, 1.4], [-4.8, 1.4], [-5.05, 1.1], [-5.2, 0.45], [-5.1, 0.32]], gap: 0.15 },
    ],
    metal: [{ view: 'side', points: [[2.66, -0.03], [1.66, -0.03], [1.66, -0.14], [2.66, -0.14]] }, { view: 'top', points: [[2.42, 0.09], [1.84, 0.07], [1.84, 0.16], [2.42, 0.12]] }],
    soot: [{ view: 'side', at: [2.5, -0.09], length: 2.6, width: 0.2 }, { view: 'top', at: [2.0, 0.115], length: 0.8, width: 0.08 }, { view: 'bottom', at: [1.1, 0.12], length: 2.2, width: 0.25 }],
  },
  sources: [
    'Three-view drawing of the Bf 109 B-3, airwar.ru (Ugolok neba), http://www.airwar.ru/enc/fww2/bf109b.html',
    'Section along the fuselage, same place (bf109b-3.gif). Span 9.9 m and length 8.55 m: specs.ts',
    'Estimated: camber of the wing, pitch of the blades, hatches below',
  ],
};
