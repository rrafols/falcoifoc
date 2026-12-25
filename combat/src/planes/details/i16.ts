import type { Detail, P2, P3, Rib, Station } from './format';

// Type 6 (M-25A of 730 hp, open cockpit, two ShKAS in the wings), the version that flew most in Spain.
// Measured on the drawing with a grid of 0.1 m; the hub of the propeller is where the game has it.

/** x, height of the widest point, half-width, height of the top and of the bottom. */
const at = (x: number, z: number, w: number, top: number, bottom: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - bottom, ...more });
/** y, leading and trailing edge, height of the middle of the section (camber lifts it above the chord line), thickness in metres. */
const rib = (y: number, lead: number, trail: number, z: number, t: number, camber = 0.03): Rib => ({ y, lead, chord: lead - trail, z: z - camber * (lead - trail), thick: t / (lead - trail) });
const round = (x: number, r: number, degrees: number): P3 => [x, r * Math.cos((degrees * Math.PI) / 180), r * Math.sin((degrees * Math.PI) / 180)];

export const detail: Detail | null = {
  hull: {
    stations: [
      at(-3.52, 0.12, 0.02, 0.15, 0.09), at(-3.4, 0.11, 0.09, 0.21, 0.01), at(-3.2, 0.11, 0.15, 0.33, -0.07), at(-3.0, 0.11, 0.2, 0.41, -0.13),
      at(-2.75, 0.11, 0.255, 0.49, -0.2), at(-2.5, 0.1, 0.305, 0.55, -0.27), at(-2.25, 0.09, 0.345, 0.59, -0.33), at(-2.0, 0.08, 0.38, 0.615, -0.38),
      at(-1.7, 0.06, 0.42, 0.63, -0.425), at(-1.35, 0.05, 0.445, 0.64, -0.467), at(-1.0, 0.03, 0.47, 0.645, -0.505), at(-0.7, 0.02, 0.495, 0.645, -0.53),
      at(-0.4, 0.01, 0.52, 0.645, -0.555), at(0, 0, 0.55, 0.65, -0.585), at(0.4, 0, 0.572, 0.665, -0.61), at(0.82, 0, 0.59, 0.665, -0.63, { edge: true }),
      // The cowling, a little wider than what it covers.
      at(0.84, 0, 0.635, 0.68, -0.645, { edge: true }), at(1.2, 0, 0.66, 0.685, -0.66), at(1.5, 0, 0.678, 0.685, -0.68), at(1.7, 0, 0.685, 0.685, -0.69),
      at(1.8, 0, 0.665, 0.665, -0.67), at(1.87, 0, 0.62, 0.62, -0.62), at(1.92, 0, 0.545, 0.545, -0.545), at(1.935, 0, 0.47, 0.47, -0.47),
    ],
  },
  pods: [
    // The headrest and the spine down to the fin.
    { stations: [at(-2.3, 0.52, 0.09, 0.67, 0.4), at(-2.0, 0.54, 0.15, 0.73, 0.4), at(-1.75, 0.55, 0.17, 0.79, 0.4), at(-1.5, 0.56, 0.185, 0.85, 0.4), at(-1.2, 0.56, 0.2, 0.895, 0.4), at(-0.94, 0.56, 0.21, 0.92, 0.4)] },
    // The plate behind the propeller, with nine openings for the air.
    { finish: 'metal', stations: [at(1.9, 0, 0.5, 0.5, -0.5), at(1.945, 0, 0.5, 0.5, -0.5, { edge: true }), at(1.95, 0, 0.47, 0.47, -0.47)] },
  ],
  wings: [{
    ribs: [
      // The fairing of the root reaches far back.
      rib(0, 1.36, -1.95, -0.26, 0.32), rib(0.4, 1.35, -1.9, -0.26, 0.32), rib(0.5, 1.335, -1.65, -0.265, 0.315), rib(0.6, 1.33, -1.36, -0.27, 0.31), rib(0.72, 1.32, -1.06, -0.275, 0.3), rib(0.85, 1.315, -0.88, -0.275, 0.295), rib(1.0, 1.305, -0.775, -0.275, 0.29),
      rib(1.25, 1.285, -0.68, -0.272, 0.28), rib(1.75, 1.255, -0.58, -0.268, 0.255), rib(2.25, 1.21, -0.48, -0.262, 0.225), rib(2.75, 1.175, -0.38, -0.255, 0.19),
      rib(3.25, 1.14, -0.28, -0.245, 0.155), rib(3.6, 1.115, -0.205, -0.237, 0.13), rib(3.8, 1.095, -0.15, -0.232, 0.115), rib(3.95, 1.085, -0.095, -0.228, 0.103),
      rib(4.1, 1.05, -0.015, -0.222, 0.092), rib(4.2, 1.005, 0.06, -0.218, 0.084), rib(4.3, 0.95, 0.145, -0.212, 0.074), rib(4.39, 0.87, 0.25, -0.205, 0.062),
      rib(4.46, 0.75, 0.39, -0.2, 0.045), rib(4.5, 0.62, 0.52, -0.197, 0.02),
    ],
    camber: 0.03, camberAt: 0.32, fillet: 0.12,
    // One long surface which was both aileron and flap.
    aileron: { from: 1.08, to: 3.98, hinge: [0.807, 0.857] },
    controls: 'fabric',
  }],
  tailplane: {
    ribs: [
      rib(0, -1.95, -3.44, 0.11, 0.15, 0), rib(0.2, -2.1, -3.46, 0.11, 0.145, 0), rib(0.32, -2.2, -3.52, 0.11, 0.14, 0), rib(0.45, -2.33, -3.72, 0.11, 0.135, 0), rib(0.624, -2.48, -3.745, 0.11, 0.125, 0), rib(0.832, -2.65, -3.74, 0.11, 0.11, 0),
      rib(1.04, -2.77, -3.72, 0.11, 0.095, 0), rib(1.248, -2.89, -3.67, 0.11, 0.08, 0), rib(1.456, -3.0, -3.59, 0.11, 0.062, 0), rib(1.581, -3.07, -3.51, 0.11, 0.05, 0), rib(1.664, -3.13, -3.43, 0.11, 0.038, 0), rib(1.721, -3.22, -3.33, 0.11, 0.02, 0),
    ],
    fillet: 0.15,
    elevator: { from: 0.2, to: 1.66, hinge: [0.83, 0.5] },
    controls: 'fabric',
  },
  fins: [{
    outline: [
      [-1.95, 0.66], [-2.05, 0.74], [-2.17, 0.83], [-2.37, 1.045], [-2.57, 1.275], [-2.72, 1.45], [-2.83, 1.575], [-2.9, 1.64], [-3.0, 1.672], [-3.105, 1.667], [-3.225, 1.605], [-3.375, 1.445], [-3.505, 1.23], [-3.595, 1.0], [-3.655, 0.75], [-3.67, 0.58], [-3.65, 0.38], [-3.6, 0.25], [-3.5, 0.19], [-3.42, 0.2], [-3.225, 0.31], [-3.0, 0.375], [-2.6, 0.45], [-2.0, 0.5],
    ],
    hinge: [[-3.0, 0.36], [-3.0, 1.68]],
    thick: [0.16, 0.05],
    controls: 'fabric',
  }],
  canopies: [{
    kind: 'open',
    // The windscreen, long and framed; behind it, the edge of the cockpit.
    sections: [{ x: -1.08, w: 0.24, sill: 0.63, top: 0.64 }, { x: -0.8, w: 0.29, sill: 0.62, top: 0.63 }, { x: -0.42, w: 0.27, sill: 0.61, top: 0.63 }, { x: -0.39, w: 0.21, sill: 0.62, top: 0.925, e: 2.8 }, { x: -0.07, w: 0.195, sill: 0.63, top: 0.95, e: 2.8 }, { x: 0.18, w: 0.16, sill: 0.65, top: 0.855, e: 2.6 }, { x: 0.41, w: 0.03, sill: 0.66, top: 0.69 }],
    windscreen: { from: -0.39, to: 0.41 },
    hoops: [{ x: -0.38, width: 0.03 }, { x: -0.07, width: 0.025 }, { x: 0.18, width: 0.03 }],
    rails: [{ angle: 0, from: -0.39, to: 0.41, width: 0.03 }, { angle: 50, from: -0.39, to: 0.18, width: 0.02 }],
    headrest: { x: -0.92, top: 0.9, w: 0.19 },
    eye: [-0.62, 0, 0.87],
  }],
  propellers: [{
    engine: 0,
    spinner: [[0.33, 0], [0.32, 0.035], [0.28, 0.04], [0.27, 0.08], [0.22, 0.17], [0.13, 0.245], [0.03, 0.288], [-0.06, 0.305]],
    blade: [[0.2, 0.08, 50], [0.3, 0.13, 44], [0.45, 0.185, 35], [0.6, 0.2, 28], [0.75, 0.185, 23], [0.88, 0.145, 20], [0.96, 0.09, 18], [1, 0.03, 17]],
    colour: '#23262a',
  }],
  cowlings: [],
  bits: [
    // Openings of the front plate: they were shut or opened to cool the engine.
    ...Array.from({ length: 9 }, (_, i): Detail['bits'][number] => ({ kind: 'strut', from: round(1.955, 0.33, 90 + i * 40), to: round(1.955, 0.45, 90 + i * 40), r: 0.055, wide: 0.004, finish: 'black', single: true })),
    // Exhausts, each through its own hole of the cowling.
    { kind: 'exhaust', from: [1.34, 0, 0.65], to: [1.17, 0, 0.695], r: 0.034, single: true },
    ...[45, 9, -39, -72].map((a): Detail['bits'][number] => ({ kind: 'exhaust', from: round(1.34, 0.64, a), to: round(1.17, 0.685, a), r: 0.034 })),
    { kind: 'gun', from: [1.1, 1.52, -0.26], to: [1.5, 1.52, -0.26], r: 0.018 },
    { kind: 'pitot', from: [1.2, -2.6, -0.25], to: [1.95, -2.6, -0.25], r: 0.014, single: true },
    // Tail skid.
    { kind: 'strut', from: [-2.95, 0, -0.12], to: [-3.2, 0, -0.27], r: 0.02, wide: 0.035, finish: 'metal', single: true },
    { kind: 'light', from: [0.82, 4.43, -0.2], to: [0.86, 4.46, -0.2], r: 0.022 },
    // Hinges of the ailerons, below the wing.
    ...[1.62, 3.05].map((y): Detail['bits'][number] => ({ kind: 'strut', from: [-0.15 + (y - 1.62) * 0.13, y, -0.27], to: [-0.2 + (y - 1.62) * 0.13, y, -0.36], r: 0.012, wide: 0.05, finish: 'metal' })),
  ],
  wheels: [],
  panels: {
    lines: [
      // Cowling: the ring, its two halves and the edge.
      ...(['top', 'bottom'] as const).flatMap((view) => [
        { view, points: [[1.66, 0], [1.66, 0.68]] as P2[], rivets: true }, { view, points: [[0.84, 0], [0.84, 0.635]] as P2[] }, { view, points: [[0.84, 0.29], [1.62, 0.31]] as P2[], rivets: true },
        // Metal leading edge, front spar cover, walkway and joint of the outer wing.
        { view, points: [[1.12, 1.68], [1.02, 2.6], [0.92, 3.9]] as P2[], rivets: true }, { view, points: [[0.86, 0.6], [0.86, 1.56]] as P2[], rivets: true },
        { view, points: [[1.27, 1.57], [-0.02, 1.57], [-0.2, 1.61]] as P2[], rivets: true }, { view, points: [[1.26, 1.68], [-0.02, 1.67], [-0.17, 1.65]] as P2[], rivets: true },
        { view, points: [[0.86, 1.06], [-0.12, 1.06]] as P2[] }, { view, points: [[1.33, 0.73], [0.86, 0.73]] as P2[] },
        { view, points: [[-0.02, 1.67], [0.1, 3.0], [0.24, 4.2]] as P2[], rivets: true },
        // Fairing of the tailplane.
        { view, points: [[-2.0, 0.33], [-2.5, 0.29], [-3.15, 0.17]] as P2[], rivets: true }, { view, points: [[-2.45, 0.6], [-2.8, 0.3], [-3.15, 0.18]] as P2[] },
      ]),
      { view: 'side', points: [[1.66, -0.68], [1.66, 0.68]], rivets: true }, { view: 'side', points: [[0.84, -0.64], [0.84, 0.68]], rivets: true },
      { view: 'side', points: [[1.62, 0.59], [0.84, 0.575]] }, { view: 'side', points: [[1.62, -0.08], [0.84, -0.075]], rivets: true }, { view: 'side', points: [[1.62, -0.6], [0.84, -0.56]] },
      // The wooden shell: joint along the back, and the metal part before the tail.
      { view: 'side', points: [[-0.9, 0.64], [-1.7, 0.625]] }, { view: 'side', points: [[-1.7, 0.78], [-1.7, 0.6], [-1.76, 0.58], [-2.96, 0.34]], rivets: true },
      { view: 'side', points: [[-2.2, 0.78], [-2.35, 0.65], [-2.6, 0.52], [-3.0, 0.4]] }, { view: 'side', points: [[-2.96, 0.34], [-2.96, -0.13]] }, { view: 'side', points: [[-3.13, 0.33], [-3.13, -0.07]] },
      // Oval base of the tailplane, and the fairing of the wing.
      { view: 'side', points: [[-3.13, 0.24], [-2.8, 0.27], [-2.4, 0.275], [-2.05, 0.22], [-1.92, 0.1], [-2.05, 0.0], [-2.4, -0.05], [-2.8, -0.04], [-3.13, -0.02]], rivets: true },
      { view: 'side', points: [[1.35, -0.27], [1.0, -0.12], [0.5, -0.06], [0, -0.055], [-0.6, -0.08], [-1.1, -0.12], [-1.55, -0.17], [-1.1, -0.28], [-0.5, -0.4], [0, -0.47], [0.3, -0.49]] },
    ],
    hatches: [
      // The two small doors of the cockpit, folded up in flight.
      { view: 'side', points: [[-0.4, 0.62], [-0.44, 0.53], [-0.55, 0.44], [-0.78, 0.44], [-0.86, 0.54], [-0.9, 0.63]] },
      { view: 'side', points: [[0.6, 0.63], [0.7, 0.63], [0.7, 0.66], [0.6, 0.66]] }, { view: 'top', points: [[0.62, 0.05], [0.5, 0.05], [0.5, 0.17], [0.62, 0.17]], screws: true },
      // Over the guns and their ammunition.
      { view: 'top', points: [[1.2, 0.8], [0.86, 0.8], [0.86, 1.54], [1.15, 1.54]], screws: true }, { view: 'top', points: [[0.8, 1.2], [0.2, 1.2], [0.2, 1.52], [0.8, 1.52]], screws: true },
      { view: 'top', points: [[-1.75, 0], [-1.75, 0.15], [-3.02, 0.13], [-3.02, 0]] },
      // The wheels, shut in.
      { view: 'bottom', points: [[1.08, 0.05], [0.9, 0.0], [0.52, 0.05], [0.4, 0.28], [0.5, 0.52], [0.8, 0.6], [1.05, 0.48], [1.14, 0.25]] }, { view: 'bottom', points: [[0.95, 0.58], [0.95, 1.4], [0.68, 1.4], [0.6, 0.58]] },
      { view: 'bottom', points: [[0.35, 0.0], [0.35, 0.2], [0.05, 0.2], [0.05, 0.0]], screws: true },
    ],
    fabric: [
      ...(['top', 'bottom'] as const).flatMap((view) => [
        { view, points: [[1.1, 1.7], [0.96, 3.95], [0.93, 4.2], [0.22, 4.2], [0.1, 3.0], [-0.02, 1.7]] as P2[], gap: 0.245 },
        { view, points: [[-0.23, 1.09], [0.0, 3.0], [0.13, 3.96], [-0.09, 3.96], [-0.28, 3.25], [-0.74, 1.09]] as P2[], gap: 0.245 },
        { view, points: [[-2.62, 0.62], [-3.05, 1.42], [-3.4, 1.6], [-3.72, 0.95], [-3.74, 0.5], [-3.2, 0.3], [-2.9, 0.4]] as P2[], gap: 0.19 },
      ]),
      { view: 'side', points: [[-2.25, 0.82], [-2.92, 1.6], [-3.1, 1.65], [-3.45, 1.28], [-3.63, 0.7], [-3.55, 0.24], [-3.0, 0.42]], gap: 0.21 },
    ],
    metal: [],
    soot: [{ view: 'side', at: [1.2, 0.48], length: 0.8, width: 0.12 }, { view: 'side', at: [1.2, 0.11], length: 1.0, width: 0.14 }, { view: 'side', at: [1.2, -0.45], length: 1.1, width: 0.14 }, { view: 'top', at: [1.2, 0], length: 0.7, width: 0.12 }, { view: 'bottom', at: [1.2, 0.22], length: 1.3, width: 0.16 }],
  },
  sources: [
    'Three-view drawing of the I-16 type 6, airwar.ru (Ugolok neba), http://www.airwar.ru/enc/fww2/i16-6.html',
    'Checked with the drawings of types 5 and 10 in the same place. Span 9.0 m and length 5.99 m: specs.ts',
    'Estimated: thickness and camber of the wing along the span, pitch of the blades, hatches below the wing',
  ],
};
