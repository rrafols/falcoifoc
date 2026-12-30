import type { Detail, P2, P3, Rib, Station } from './format';

// The I-15 with M-25 and ring cowling; without spats, as they were flown in Spain.
// Measured on the drawing with a grid of 0.1 m; the hub of the propeller is where the game has it.

/** x, height of the widest point, half-width, height of the top and of the bottom. */
const at = (x: number, z: number, w: number, top: number, bottom: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - bottom, eTop: 2.7, eBottom: 2.7, ...more });
const round = { eTop: 2, eBottom: 2 };
/** y, leading and trailing edge, height of the middle of the section (camber lifts it above the chord line), thickness in metres. */
const rib = (y: number, lead: number, trail: number, z: number, t: number, camber = 0.03): Rib => ({ y, lead, chord: lead - trail, z: z - camber * (lead - trail), thick: t / (lead - trail) });
const polar = (x: number, r: number, degrees: number): P3 => [x, r * Math.cos((degrees * Math.PI) / 180), r * Math.sin((degrees * Math.PI) / 180)];

export const detail: Detail | null = {
  hull: {
    stations: [
      at(-3.09, 0.25, 0.05, 0.6, -0.15), at(-3.0, 0.24, 0.09, 0.62, -0.17), at(-2.75, 0.2, 0.155, 0.64, -0.215), at(-2.5, 0.17, 0.205, 0.655, -0.27), at(-2.25, 0.14, 0.26, 0.67, -0.32),
      at(-2.0, 0.1, 0.305, 0.69, -0.365), at(-1.75, 0.08, 0.355, 0.705, -0.41), at(-1.5, 0.05, 0.395, 0.72, -0.45), at(-1.25, 0.03, 0.435, 0.73, -0.48), at(-1.0, 0.02, 0.46, 0.735, -0.51),
      at(-0.75, 0, 0.485, 0.735, -0.53), at(-0.5, 0, 0.5, 0.735, -0.54), at(-0.2, 0, 0.515, 0.76, -0.55), at(0.1, 0, 0.525, 0.72, -0.555), at(0.5, 0, 0.535, 0.7, -0.555), at(1.0, 0, 0.54, 0.68, -0.545),
      at(1.3, 0, 0.54, 0.665, -0.515), at(1.5, 0, 0.535, 0.65, -0.47, { edge: true }),
      // The ring round the engine.
      at(1.53, 0, 0.665, 0.67, -0.67, { ...round, edge: true }), at(1.65, 0, 0.682, 0.687, -0.687, round), at(1.78, 0, 0.685, 0.69, -0.69, round), at(1.86, 0, 0.678, 0.68, -0.68, round),
      at(1.92, 0, 0.655, 0.655, -0.655, round), at(1.95, 0, 0.615, 0.615, -0.615, round),
    ],
    intake: 0.36,
  },
  pods: [
    // The headrest, down to the fin.
    { stations: [at(-2.4, 0.6, 0.04, 0.7, 0.5, round), at(-2.0, 0.62, 0.11, 0.78, 0.5, round), at(-1.7, 0.63, 0.15, 0.845, 0.5, round), at(-1.4, 0.64, 0.18, 0.905, 0.5, round), at(-1.2, 0.64, 0.195, 0.93, 0.5, round), at(-1.07, 0.64, 0.2, 0.935, 0.5, round)] },
    // Where the lower wing meets the fuselage.
    { y: 0.5, stations: [at(-1.0, -0.42, 0.02, -0.38, -0.46, round), at(-0.6, -0.44, 0.1, -0.32, -0.53, round), at(0, -0.45, 0.13, -0.29, -0.555, round), at(0.4, -0.46, 0.12, -0.31, -0.555, round), at(0.68, -0.48, 0.03, -0.42, -0.54, round)] },
  ],
  wings: [
    {
      // The "gull": the upper wing comes down to the fuselage in front of the pilot, who sees over it.
      ribs: [
        rib(0, 1.33, -0.05, 0.7, 0.13), rib(0.1, 1.33, -0.05, 0.725, 0.14), rib(0.2, 1.335, -0.06, 0.79, 0.15), rib(0.3, 1.34, -0.08, 0.875, 0.14), rib(0.38, 1.34, -0.1, 0.92, 0.13), rib(0.5, 1.34, -0.11, 0.935, 0.128), rib(0.8, 1.34, -0.12, 0.955, 0.13),
        rib(1.5, 1.34, -0.12, 0.995, 0.135), rib(2.25, 1.34, -0.12, 1.035, 0.14), rib(3.0, 1.34, -0.12, 1.075, 0.142), rib(3.6, 1.34, -0.125, 1.112, 0.142), rib(3.85, 1.335, -0.12, 1.125, 0.138), rib(4.05, 1.325, -0.09, 1.137, 0.13),
        rib(4.25, 1.29, -0.03, 1.147, 0.12), rib(4.4, 1.24, 0.045, 1.155, 0.108), rib(4.52, 1.18, 0.13, 1.162, 0.096), rib(4.63, 1.1, 0.225, 1.17, 0.082), rib(4.72, 1.02, 0.34, 1.176, 0.066), rib(4.8, 0.9, 0.49, 1.182, 0.045), rib(4.87, 0.73, 0.65, 1.187, 0.015),
      ],
      camber: 0.03, camberAt: 0.35, fillet: 0,
      aileron: { from: 1.3, to: 4.4, hinge: [0.823, 0.93] },
      finish: 'fabric', controls: 'fabric',
    },
    {
      ribs: [
        rib(0, 0.53, -0.59, -0.5, 0.125), rib(0.5, 0.53, -0.59, -0.49, 0.125), rib(1.25, 0.53, -0.585, -0.462, 0.125), rib(2.0, 0.53, -0.585, -0.425, 0.125), rib(2.75, 0.52, -0.575, -0.388, 0.12), rib(3.05, 0.515, -0.55, -0.373, 0.112),
        rib(3.25, 0.5, -0.51, -0.363, 0.102), rib(3.4, 0.46, -0.435, -0.355, 0.09), rib(3.5, 0.41, -0.355, -0.35, 0.078), rib(3.6, 0.32, -0.245, -0.344, 0.06), rib(3.68, 0.2, -0.11, -0.339, 0.036), rib(3.73, 0.08, 0.0, -0.336, 0.012),
      ],
      camber: 0.03, camberAt: 0.35, fillet: 0.1,
      finish: 'fabric',
    },
  ],
  tailplane: {
    ribs: [
      rib(0, -2.55, -3.14, 0.62, 0.09, 0), rib(0.12, -2.57, -3.18, 0.62, 0.09, 0), rib(0.2, -2.57, -3.35, 0.62, 0.09, 0), rib(0.32, -2.57, -3.59, 0.62, 0.088, 0), rib(0.75, -2.57, -3.595, 0.62, 0.082, 0), rib(1.0, -2.58, -3.585, 0.62, 0.074, 0), rib(1.25, -2.61, -3.535, 0.62, 0.064, 0),
      rib(1.42, -2.65, -3.465, 0.62, 0.055, 0), rib(1.55, -2.7, -3.385, 0.62, 0.046, 0), rib(1.66, -2.78, -3.285, 0.62, 0.035, 0), rib(1.74, -2.87, -3.16, 0.62, 0.022, 0), rib(1.78, -2.97, -3.05, 0.62, 0.01, 0),
    ],
    elevator: { from: 0.13, to: 1.68, hinge: [0.82, 0.62] },
    finish: 'fabric', controls: 'fabric',
  },
  fins: [{
    outline: [
      [-2.38, 0.7], [-2.48, 0.8], [-2.56, 0.94], [-2.65, 1.12], [-2.75, 1.33], [-2.87, 1.53], [-2.97, 1.635], [-3.07, 1.69], [-3.18, 1.71], [-3.3, 1.69], [-3.42, 1.625], [-3.53, 1.52], [-3.64, 1.33], [-3.73, 1.1],
      [-3.79, 0.83], [-3.815, 0.6], [-3.8, 0.42], [-3.75, 0.25], [-3.66, 0.11], [-3.53, 0.0], [-3.35, -0.07], [-3.1, -0.13], [-3.02, 0.3], [-2.4, 0.5],
    ],
    hinge: [[-3.09, -0.14], [-3.09, 1.72]],
    thick: [0.1, 0.03],
    controls: 'fabric',
  }],
  canopies: [{
    kind: 'open',
    sections: [{ x: -1.2, w: 0.25, sill: 0.72, top: 0.73 }, { x: -0.9, w: 0.28, sill: 0.715, top: 0.725 }, { x: -0.63, w: 0.25, sill: 0.72, top: 0.74 }, { x: -0.6, w: 0.21, sill: 0.73, top: 0.99, e: 2.8 }, { x: -0.42, w: 0.165, sill: 0.74, top: 0.965, e: 2.8 }, { x: -0.22, w: 0.04, sill: 0.76, top: 0.8 }],
    windscreen: { from: -0.6, to: -0.22 },
    hoops: [{ x: -0.59, width: 0.022 }, { x: -0.42, width: 0.022 }],
    rails: [{ angle: 0, from: -0.6, to: -0.22, width: 0.022 }],
    headrest: { x: -1.06, top: 0.92, w: 0.18 },
    eye: [-0.8, 0, 0.95],
  }],
  propellers: [{
    engine: 0,
    // No spinner: the hub, with the dog for the starter.
    spinner: [[0.17, 0.0], [0.17, 0.03], [0.1, 0.032], [0.095, 0.065], [0.05, 0.075], [0.03, 0.1], [-0.05, 0.1], [-0.07, 0.07], [-0.12, 0.07]],
    blade: [[0.12, 0.085, 52], [0.2, 0.095, 50], [0.32, 0.135, 43], [0.46, 0.17, 35], [0.6, 0.18, 28], [0.75, 0.165, 23], [0.88, 0.13, 20], [0.96, 0.085, 18], [1, 0.03, 17]],
    colour: '#8d9296',
  }],
  cowlings: [{ engine: 0, cylinders: 9, rows: 1, opening: 0.6 }],
  bits: [
    ...[0.25, -0.25].flatMap((y): Detail['bits'] => [0.42, 0.1].map((z) => ({ kind: 'gun', from: [0.9, y, z], to: [1.6, y, z], r: 0.02, single: true }))),
    // Blast tubes of the upper ones, beside the engine.
    { kind: 'gun', from: [1.2, 0.2, 0.58], to: [1.97, 0.2, 0.58], r: 0.032, finish: 'black' },
    // Exhausts behind the ring.
    ...[90, 50, 10, -30, -70].map((a): Detail['bits'][number] => ({ kind: 'exhaust', from: polar(1.56, 0.6, a), to: polar(1.36, 0.63, a), r: 0.036, single: a === 90 })),
    // The one strut between the wings, wider at both ends.
    { kind: 'strut', from: [0.2, 2.42, -0.36], to: [0.52, 2.95, 1.03], r: 0.028, wide: 0.13, finish: 'paint' }, { kind: 'strut', from: [0.14, 2.38, -0.4], to: [0.25, 2.5, -0.15], r: 0.03, wide: 0.25, finish: 'paint' }, { kind: 'strut', from: [0.47, 2.88, 0.85], to: [0.56, 2.97, 1.05], r: 0.03, wide: 0.26, finish: 'paint' },
    // Bracing: two flying wires, one landing wire on each side, and the rod where they cross.
    { kind: 'wire', from: [0.46, 0.55, -0.42], to: [0.72, 2.9, 1.0], r: 0.006 }, { kind: 'wire', from: [0.34, 0.55, -0.42], to: [0.6, 2.9, 1.0], r: 0.006 }, { kind: 'wire', from: [0.85, 0.45, 0.86], to: [0.3, 2.36, -0.34], r: 0.005 },
    // Undercarriage: one leg each side.
    { kind: 'strut', from: [1.0, 0.36, -0.45], to: [1.03, 0.62, -0.95], r: 0.045, wide: 0.11, finish: 'paint' }, { kind: 'strut', from: [1.02, 0.6, -0.9], to: [1.1, 0.79, -1.32], r: 0.032, wide: 0.06, finish: 'metal' }, { kind: 'strut', from: [1.1, 0.76, -1.32], to: [1.1, 0.9, -1.32], r: 0.03, wide: 0.03, finish: 'metal' },
    { kind: 'wire', from: [0.98, 0.4, -0.4], to: [1.1, 0.42, 0.85], r: 0.012 },
    // Struts below the tailplane and the skid.
    { kind: 'strut', from: [-2.8, 0.13, -0.06], to: [-2.7, 0.85, 0.58], r: 0.014, wide: 0.028, finish: 'paint' }, { kind: 'strut', from: [-2.82, 0.13, -0.06], to: [-3.03, 0.85, 0.58], r: 0.014, wide: 0.028, finish: 'paint' },
    { kind: 'strut', from: [-2.98, 0, -0.14], to: [-3.36, 0, -0.33], r: 0.022, wide: 0.03, finish: 'metal', single: true },
    { kind: 'light', from: [-3.8, 0, 0.52], to: [-3.86, 0, 0.52], r: 0.03, single: true }, { kind: 'light', from: [0.78, 4.84, 1.185], to: [0.82, 4.87, 1.185], r: 0.022 },
    { kind: 'pitot', from: [1.3, -3.9, 1.12], to: [1.75, -3.9, 1.12], r: 0.013, single: true },
  ],
  wheels: [{ at: [1.1, 0.87, -1.32], radius: 0.35, width: 0.13 }],
  panels: {
    lines: [
      { view: 'side', points: [[1.86, -0.66], [1.86, 0.66]], rivets: true },
      // Metal sheets round the engine and the tanks, up to the cockpit.
      { view: 'side', points: [[1.48, 0.33], [0.9, 0.34]] }, { view: 'side', points: [[1.02, 0.85], [0.88, 0.42], [0.95, -0.05], [0.96, -0.38]] }, { view: 'side', points: [[0.9, 0.42], [-0.45, 0.42]], rivets: true },
      { view: 'side', points: [[-0.45, 0.42], [-0.45, -0.3]], rivets: true }, { view: 'side', points: [[0.26, 0.45], [0.26, 0.74], [-0.1, 0.77]] }, { view: 'side', points: [[-0.27, 0.42], [-0.27, 0.72]] },
      { view: 'side', points: [[-0.57, 0.72], [-0.57, 0.45], [-1.04, 0.45], [-1.08, 0.76]] }, { view: 'side', points: [[1.48, -0.35], [1.1, -0.38]] },
      { view: 'side', points: [[-2.32, 0.7], [-2.32, 0.42], [-3.08, 0.42]] }, { view: 'side', points: [[0.68, -0.5], [0.5, -0.32], [0.1, -0.28], [-0.45, -0.31], [-0.98, -0.42]], rivets: true },
      // Stringers under the fabric.
      ...[[0.72, 0.63], [0.63, 0.58], [0.5, 0.47]].map(([a, b]) => ({ view: 'side' as const, points: [[-1.08, a], [-2.32, b]] as P2[] })),
      ...[[0.35, 0.36], [0.17, 0.17], [0.01, 0.01], [-0.2, -0.09], [-0.34, -0.17]].map(([a, b]) => ({ view: 'side' as const, points: [[-0.48, a], [-2.85, b]] as P2[] })),
      ...[0.1, 0.2, 0.3].map((y) => ({ view: 'top' as const, points: [[-1.1, y * 1.35], [-2.32, y * 0.75]] as P2[] })), ...[0.1, 0.22].map((y) => ({ view: 'bottom' as const, points: [[-0.6, y * 1.6], [-2.8, y * 0.5]] as P2[] })),
      { view: 'top', points: [[1.02, 0], [1.1, 0.4]] }, { view: 'top', points: [[0.36, 0], [0.4, 0.4]] }, { view: 'top', points: [[1.34, 0.44], [-0.1, 0.44]], rivets: true },
      // Edge of the plywood of the leading edge, and the front of the ailerons.
      { view: 'top', points: [[1.12, 0.64], [1.12, 3.72], [1.27, 3.72]] }, { view: 'bottom', points: [[1.12, 0.6], [1.12, 3.72], [1.27, 3.72]] }, { view: 'top', points: [[0.17, 1.28], [0.17, 4.45]] },
      { view: 'bottom', points: [[0.31, 0.75], [0.31, 2.95]] }, { view: 'top', points: [[-2.72, 0.2], [-2.72, 1.4]] },
    ],
    hatches: [
      { view: 'side', points: [[1.48, 0.63], [1.26, 0.63], [1.26, 0.51], [1.48, 0.51]], screws: true }, { view: 'side', points: [[0.86, 0.61], [0.7, 0.61], [0.7, 0.52], [0.86, 0.52]], screws: true }, { view: 'side', points: [[0.7, -0.06], [0.55, -0.06], [0.55, -0.15], [0.7, -0.15]], screws: true },
      { view: 'side', points: [[-0.48, -0.04], [-0.67, 0.0], [-0.67, -0.1], [-0.52, -0.14]] }, { view: 'side', points: [[-1.1, -0.28], [-1.23, -0.25], [-1.25, -0.33], [-1.12, -0.36]] }, { view: 'side', points: [[-2.85, 0.4], [-3.03, 0.4], [-3.03, 0.1], [-2.9, 0.08], [-2.85, 0.16]] },
      { view: 'side', points: [[-0.3, 0.7], [-0.52, 0.7], [-0.54, 0.51], [-0.31, 0.5]] },
      { view: 'bottom', points: [[1.2, 0], [1.2, 0.24], [0.7, 0.24], [0.7, 0]], screws: true }, { view: 'bottom', points: [[0.3, 0], [0.3, 0.2], [-0.1, 0.2], [-0.1, 0]], screws: true },
      { view: 'top', points: [[0.4, 2.36], [0.14, 2.36], [0.14, 2.52], [0.4, 2.52]] },
    ],
    grilles: [
      { view: 'side', at: [1.02, 0.2], size: [0.4, 0.1], slots: 15 }, { view: 'side', at: [1.02, 0.0], size: [0.4, 0.15], slots: 15 }, { view: 'side', at: [1.02, -0.25], size: [0.4, 0.1], slots: 15 },
    ],
    fabric: [
      { view: 'top', points: [[1.12, 0.6], [1.12, 3.7], [1.25, 3.75], [1.2, 4.45], [0.75, 4.82], [0.25, 4.6], [-0.1, 3.95], [-0.12, 0.6]], gap: 0.245 }, { view: 'bottom', points: [[1.12, 0.6], [1.12, 3.7], [1.25, 3.75], [1.2, 4.45], [0.75, 4.82], [0.25, 4.6], [-0.1, 3.95], [-0.12, 0.6]], gap: 0.245 },
      { view: 'side', points: [[-0.48, 0.42], [-2.32, 0.42], [-2.32, -0.3], [-1.0, -0.5], [-0.48, -0.3]], gap: 0.62 },
      { view: 'side', points: [[-2.6, 0.95], [-3.0, 1.62], [-3.2, 1.69], [-3.6, 1.35], [-3.79, 0.6], [-3.6, 0.08], [-3.12, -0.1], [-3.12, 0.7]], gap: 0.2 },
    ],
    soot: [{ view: 'side', at: [1.36, 0.1], length: 1.4, width: 0.2 }, { view: 'side', at: [1.36, -0.3], length: 1.6, width: 0.2 }, { view: 'bottom', at: [1.36, 0.2], length: 2.2, width: 0.25 }],
  },
  sources: [
    'Three-view drawing of the I-15, airwar.ru (Ugolok neba), http://www.airwar.ru/enc/fww2/i15.html',
    'Section along the fuselage, same place (i15-2.gif). Span 9.75 m and length 6.1 m: specs.ts',
    'Estimated: camber of the wings, pitch of the blades, hatches below the fuselage',
  ],
};
