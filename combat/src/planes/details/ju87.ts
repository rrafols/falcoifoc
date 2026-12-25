import type { Detail, P2, Panels, Rib, Station } from './format';

// The B-2 with the Jumo 211: cranked wing with separate flaps hanging behind it (the Junkers double wing), trousered
// wheels with the sirens on their legs, square tail with braces.
// The rear end of the canopy is stretched by 0.29 m, so that the gunner has room where the game has his gun.

type View = 'top' | 'bottom' | 'side';
/** x, height of the widest point, half-width, height of the top and of the bottom. */
const at = (x: number, z: number, w: number, top: number, bottom: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - bottom, ...more });
/** y, leading and trailing edge, height of the chord line, thickness in metres. */
const rib = (y: number, lead: number, trail: number, z: number, t: number, twist = 0): Rib => ({ y, lead, chord: lead - trail, z, thick: t / (lead - trail), twist });
const line = (view: View, rivets: boolean, ...points: P2[]): Panels['lines'][number] => ({ view, points, rivets });
const both = (rivets: boolean, ...points: P2[]): Panels['lines'] => [line('top', rivets, ...points), line('bottom', rivets, ...points)];
const hatch = (view: View, screws: boolean, ...points: P2[]): Panels['hatches'][number] => ({ view, points, screws });
const oval = (x: number, y: number, a: number, b = a, n = 14): P2[] => Array.from({ length: n }, (_, i) => [x + a * Math.cos((i / n) * 2 * Math.PI), y + b * Math.sin((i / n) * 2 * Math.PI)]);

export const detail: Detail | null = {
  hull: {
    stations: [
      at(-6.05, 0.1, 0.085, 0.42, -0.1, { edge: true }), at(-5.5, 0.12, 0.13, 0.45, -0.15), at(-5.0, 0.12, 0.175, 0.475, -0.195), at(-4.4, 0.12, 0.228, 0.482, -0.25), at(-3.86, 0.12, 0.275, 0.49, -0.305), at(-3.25, 0.1, 0.32, 0.515, -0.362), at(-2.5, 0.08, 0.37, 0.543, -0.43, { eTop: 2.4, eBottom: 2.3 }),
      at(-1.98, 0.06, 0.392, 0.562, -0.47, { eTop: 3, eBottom: 2.5, edge: true }), at(-1.88, 0.06, 0.396, 0.58, -0.475, { eTop: 3.6, eBottom: 2.5, edge: true }), at(-1.3, 0.05, 0.415, 0.58, -0.505, { eTop: 3.8, eBottom: 2.6 }), at(-0.6, 0.03, 0.433, 0.58, -0.53, { eTop: 3.8, eBottom: 2.6 }), at(0, 0, 0.445, 0.58, -0.55, { eTop: 3.8, eBottom: 2.6 }),
      at(0.66, 0, 0.455, 0.585, -0.565, { eTop: 3.6, eBottom: 2.6, edge: true }), at(0.88, 0, 0.457, 0.71, -0.57, { eTop: 2.9, eBottom: 2.6 }), at(1.1, 0, 0.458, 0.798, -0.572, { eTop: 2.5, eBottom: 2.6, edge: true }), at(1.52, 0, 0.458, 0.732, -0.58, { eTop: 2.5, eBottom: 2.6 }), at(1.9, 0, 0.458, 0.672, -0.63, { eTop: 2.6, eBottom: 2.6 }),
      at(2.3, 0, 0.458, 0.613, -0.7, { eTop: 2.7, eBottom: 2.6 }), at(2.7, 0, 0.458, 0.556, -0.62, { eTop: 2.8, eBottom: 2.6, edge: true }), at(2.72, 0, 0.458, 0.517, -0.61, { eTop: 2.8, eBottom: 2.6, edge: true }), at(3.1, 0, 0.455, 0.462, -0.54, { eTop: 2.7, eBottom: 2.4 }), at(3.25, 0, 0.438, 0.441, -0.52, { eTop: 2.6, eBottom: 2.3 }),
      at(3.42, 0, 0.402, 0.416, -0.462, { eTop: 2.4, eBottom: 2.2 }), at(3.54, 0, 0.36, 0.388, -0.395), at(3.6, 0, 0.335, 0.355, -0.36), at(3.63, 0, 0.32, 0.31, -0.335),
    ],
  },
  pods: [
    // Radiator under the nose.
    { y: 0, intake: 0.45, outlet: 0.4, stations: [at(2.285, -0.5, 0.478, -0.3, -1.022, { eBottom: 2.1 }), at(2.65, -0.5, 0.482, -0.3, -0.966, { eBottom: 2.2, edge: true }), at(2.9, -0.5, 0.48, -0.3, -0.968, { eBottom: 2.2 }), at(3.1, -0.5, 0.472, -0.3, -0.94, { eBottom: 2.1 }), at(3.2, -0.5, 0.458, -0.3, -0.912), at(3.24, -0.5, 0.44, -0.3, -0.89)] },
    // Intake of the supercharger, on the right.
    { y: -0.47, single: true, intake: 0.3, stations: [at(1.68, 0.22, 0.02, 0.24, 0.2), at(1.85, 0.22, 0.07, 0.3, 0.14), at(2.05, 0.22, 0.1, 0.325, 0.115), at(2.18, 0.22, 0.108, 0.33, 0.11), at(2.21, 0.22, 0.1, 0.32, 0.12)] },
    // Strips the exhausts come out of.
    { y: 0.43, stations: [at(2.22, -0.145, 0.055, -0.09, -0.2, { eTop: 3, eBottom: 3 }), at(2.6, -0.145, 0.055, -0.09, -0.2, { eTop: 3, eBottom: 3 }), at(3.1, -0.145, 0.055, -0.085, -0.205, { eTop: 3, eBottom: 3 }), at(3.35, -0.145, 0.03, -0.085, -0.205), at(3.55, -0.145, 0.004, -0.13, -0.16)] },
    // The sirens.
    { y: 1.48, stations: [at(1.1, -0.765, 0.02, -0.745, -0.785), at(1.25, -0.77, 0.055, -0.715, -0.83), at(1.42, -0.775, 0.08, -0.695, -0.86), at(1.56, -0.78, 0.082, -0.7, -0.862), at(1.62, -0.78, 0.06, -0.72, -0.84), at(1.65, -0.78, 0.02, -0.76, -0.8)] },
    // Trouser of the leg, above the spat.
    { y: 1.48, stations: [at(0.62, -0.9, 0.02, -0.5, -1.07), at(0.72, -0.9, 0.085, -0.5, -1.09), at(0.95, -0.9, 0.13, -0.5, -1.065), at(1.2, -0.9, 0.135, -0.5, -1.03), at(1.38, -0.9, 0.095, -0.5, -1.01), at(1.46, -0.88, 0.02, -0.6, -0.99)] },
    // Fairing of the gun in the wing.
    { y: 1.97, stations: [at(1.05, -0.24, 0.01, -0.22, -0.26), at(1.2, -0.25, 0.05, -0.17, -0.3), at(1.4, -0.27, 0.06, -0.2, -0.33), at(1.5, -0.28, 0.035, -0.245, -0.315)] },
    // Balance weight on the tip of the elevator.
    { y: 2.39, stations: [at(-6.07, 0.628, 0.006, 0.634, 0.622), at(-5.82, 0.628, 0.01, 0.665, 0.59), at(-5.67, 0.628, 0.014, 0.79, 0.47), at(-5.62, 0.628, 0.014, 0.8, 0.455), at(-5.53, 0.628, 0.014, 0.69, 0.57), at(-5.3, 0.628, 0.012, 0.675, 0.585), at(-5.08, 0.628, 0.004, 0.635, 0.62)] },
  ],
  wings: [
    {
      ribs: [
        rib(0, 1.5, -1.6, -0.21, 0.52, 2.5), rib(0.46, 1.5, -1.45, -0.26, 0.52, 2.5), rib(1.0, 1.5, -1.275, -0.41, 0.52, 2.5), rib(1.42, 1.5, -1.14, -0.52, 0.52, 2.5), rib(1.49, 1.497, -1.12, -0.525, 0.515, 2.5), rib(1.56, 1.492, -1.1, -0.515, 0.505, 2.5), rib(2.65, 1.417, -0.845, -0.325, 0.405, 2), rib(4.05, 1.32, -0.52, -0.08, 0.295, 1.3),
        rib(5.5, 1.217, -0.04, 0.145, 0.205, 0.5), rib(6.65, 1.137, 0.315, 0.322, 0.125), rib(6.73, 1.122, 0.35, 0.334, 0.115), rib(6.8, 1.09, 0.46, 0.344, 0.092), rib(6.86, 1.02, 0.6, 0.352, 0.06), rib(6.9, 0.9, 0.78, 0.357, 0.015),
      ],
      camber: 0.028, camberAt: 0.35, fillet: 0.12,
    },
    // Flaps and ailerons, a small wing of their own under the rear edge.
    {
      ribs: [
        rib(0.47, -1.425, -1.835, -0.45, 0.055, -4), rib(1.4, -1.125, -1.525, -0.655, 0.055, -4), rib(1.43, -1.12, -1.49, -0.66, 0.05, -4), rib(1.46, -1.115, -1.17, -0.66, 0.012, -4), rib(1.49, -1.11, -1.17, -0.655, 0.012, -4), rib(1.52, -1.1, -1.49, -0.65, 0.05, -4), rib(4.02, -0.5, -0.885, -0.155, 0.045, -4),
        rib(4.05, -0.495, -0.85, -0.15, 0.045, -4), rib(4.08, -0.485, -0.54, -0.145, 0.012, -4), rib(4.1, -0.48, -0.54, -0.142, 0.012, -4), rib(4.13, -0.47, -0.84, -0.138, 0.045, -4), rib(4.18, -0.455, -0.87, -0.13, 0.045, -4), rib(4.61, -0.325, -0.715, -0.053, 0.042, -4), rib(4.65, -0.312, -0.67, -0.046, 0.042, -4),
        rib(6.72, 0.355, 0.125, 0.29, 0.028, -2), rib(6.78, 0.35, 0.18, 0.3, 0.02, -2), rib(6.81, 0.31, 0.25, 0.305, 0.008, -2),
      ],
      camber: 0.03, camberAt: 0.3,
      aileron: { from: 4.13, to: 6.7, hinge: [0.12, 0.12] },
    },
  ],
  tailplane: {
    ribs: [rib(0, -5.08, -6.085, 0.628, 0.125), rib(1.2, -5.08, -6.085, 0.628, 0.125), rib(2.36, -5.08, -6.085, 0.628, 0.125), rib(2.4, -5.11, -6.08, 0.628, 0.115), rib(2.44, -5.2, -5.75, 0.628, 0.08), rib(2.465, -5.32, -5.55, 0.628, 0.02)],
    camber: 0, fillet: 0.04, elevator: { from: 0.12, to: 2.37, hinge: [0.755, 0.755] },
  },
  fins: [{
    outline: [
      [-3.95, 0.47], [-4.1, 0.505], [-4.35, 0.568], [-4.6, 0.645], [-4.77, 0.698], [-4.82, 0.745], [-4.94, 1.01], [-5.1, 1.385], [-5.29, 1.8], [-5.34, 1.895], [-5.42, 1.945], [-5.55, 1.96], [-6.0, 1.96], [-6.4, 1.955], [-6.51, 1.925], [-6.58, 1.85], [-6.62, 1.72], [-6.64, 1.4], [-6.665, 0.9],
      [-6.695, 0.25], [-6.695, 0.12], [-6.65, 0.055], [-6.55, 0.02], [-6.3, -0.045], [-6.07, -0.108], [-6.0, -0.05], [-5.5, 0], [-4.5, 0.25],
    ],
    hinge: [[-6.05, -0.3], [-6.05, 2.1]], thick: [0.19, 0.09],
  }],
  canopies: [{
    kind: 'framed',
    sections: [
      { x: -1.91, w: 0.1, sill: 0.575, top: 0.6, e: 2 }, { x: -1.86, w: 0.23, sill: 0.578, top: 0.76, e: 2 }, { x: -1.77, w: 0.3, sill: 0.578, top: 0.9, e: 2.1 }, { x: -1.63, w: 0.35, sill: 0.578, top: 1.02, e: 2.1 }, { x: -1.4, w: 0.372, sill: 0.578, top: 1.07, e: 2.2 }, { x: -1.1, w: 0.382, sill: 0.578, top: 1.1, e: 2.2 },
      { x: -0.75, w: 0.387, sill: 0.578, top: 1.115, e: 2.3 }, { x: -0.5, w: 0.387, sill: 0.578, top: 1.095, e: 2.4 }, { x: -0.24, w: 0.4, sill: 0.578, top: 1.105, e: 2.4 }, { x: 0.2, w: 0.405, sill: 0.578, top: 1.113, e: 2.4 }, { x: 0.65, w: 0.405, sill: 0.58, top: 1.11, e: 2.4 }, { x: 0.8, w: 0.35, sill: 0.655, top: 1.095, e: 2.4 }, { x: 0.87, w: 0.31, sill: 0.69, top: 1.035, e: 2.4 }, { x: 1.095, w: 0.16, sill: 0.79, top: 0.81, e: 2.4 },
    ],
    windscreen: { from: 0.8, to: 1.095, flat: 0.15 },
    hoops: [{ x: 0.66, width: 0.05 }, { x: 0.385, width: 0.035 }, { x: 0.1, width: 0.035 }, { x: -0.16, width: 0.05 }, { x: -0.42, width: 0.035 }, { x: -0.74, width: 0.06 }, { x: -1.02, width: 0.035 }, { x: -1.6, width: 0.05 }],
    roof: 0.62,
    rails: [{ angle: 0, from: -1.88, to: 0.68, width: 0.05 }, { angle: 60, from: -1.62, to: 0.66, width: 0.035 }, { angle: 90, from: -1.6, to: -0.74, width: 0.035 }, { angle: 90, from: 0.1, to: 0.385, width: 0.03 }],
    headrest: { x: -0.13, top: 0.98, w: 0.18 },
    eye: [0.1, 0, 0.93],
  }],
  propellers: [{
    engine: 0,
    spinner: [[0.47, 0], [0.455, 0.05], [0.41, 0.1], [0.33, 0.152], [0.23, 0.2], [0.135, 0.236], [0.04, 0.256], [-0.06, 0.262], [-0.145, 0.285], [-0.155, 0.31]],
    blade: [[0.16, 0.16, 54], [0.28, 0.24, 48], [0.42, 0.31, 40], [0.58, 0.335, 33], [0.73, 0.32, 28], [0.86, 0.265, 24], [0.95, 0.175, 22], [1, 0.06, 21]], colour: '#23291f', tips: '#23291f',
  }],
  cowlings: [],
  bits: [
    { kind: 'exhaust', from: [3.24, 0.46, -0.145], to: [3.1, 0.548, -0.145], r: 0.046, more: 5, step: [-0.174, 0, 0] },
    // Propellers of the sirens.
    { kind: 'strut', from: [1.58, 1.23, -0.53], to: [1.58, 1.73, -1.03], r: 0.012, wide: 0.05, finish: 'wood' },
    // Leg, between trouser and spat.
    { kind: 'strut', from: [1.1, 1.48, -0.9], to: [1.12, 1.48, -1.46], r: 0.11, wide: 0.37, finish: 'paint' },
    // Air brakes folded down under the wings: two bars and three posts.
    ...[1.0, 0.88].map((x): Detail['bits'][number] => ({ kind: 'strut', from: [x, 1.76, -0.715], to: [x, 3.92, -0.36], r: 0.014, wide: 0.042, finish: 'paint' })),
    ...[1.95, 2.84, 3.74].map((y): Detail['bits'][number] => ({ kind: 'strut', from: [0.94, y, -0.695 + (y - 1.9) * 0.165], to: [0.94, y, -0.55 + (y - 1.9) * 0.165], r: 0.025, wide: 0.05, finish: 'paint' })),
    // Arms of the flaps and ailerons, with their weights.
    ...([[1.95, -1.08, -0.56], [3.0, -0.85, -0.36], [4.0, -0.6, -0.17], [4.6, -0.42, -0.08], [5.4, -0.14, 0.05], [6.27, 0.17, 0.2]] as const).map(([y, x, z]): Detail['bits'][number] => ({ kind: 'strut', from: [x, y, z + 0.05], to: [x, y, z - 0.08], r: 0.008, wide: 0.035, finish: 'paint' })),
    ...([[5.02, 0.0, -0.03], [6.25, 0.45, 0.2]] as const).map(([y, x, z]): Detail['bits'][number] => ({ kind: 'mast', from: [x - 0.2, y, z], to: [x + 0.08, y, z - 0.1], r: 0.012, finish: 'paint' })),
    // Braces of the tailplane.
    { kind: 'strut', from: [-4.96, 0.17, -0.05], to: [-5.14, 1.05, 0.575], r: 0.018, wide: 0.036, finish: 'paint' }, { kind: 'strut', from: [-5.17, 0.155, -0.06], to: [-5.18, 1.05, 0.575], r: 0.018, wide: 0.036, finish: 'paint' },
    { kind: 'gun', from: [1.35, 1.97, -0.28], to: [1.58, 1.97, -0.28], r: 0.018 },
    // The gunner's MG 15.
    { kind: 'gun', from: [-1.75, 0.02, 0.76], to: [-2.44, 0.08, 0.86], r: 0.02, single: true },
    { kind: 'pitot', from: [1.2, -4.87, 0.07], to: [2.36, -4.87, 0.07], r: 0.014, single: true },
    { kind: 'mast', from: [-0.54, 0, 1.07], to: [-0.54, 0, 1.23], r: 0.045, single: true }, { kind: 'mast', from: [-0.54, 0, 1.2], to: [-0.54, 0, 1.97], r: 0.024, single: true }, { kind: 'wire', from: [-0.54, 0, 1.96], to: [-5.42, 0, 1.94], r: 0.004, single: true },
    // Steps, trapeze lever, sight for diving.
    { kind: 'step', from: [-2.19, 0.38, -0.42], to: [-2.19, 0.47, -0.6], r: 0.018, wide: 0.03 }, { kind: 'step', from: [-2.05, 0.47, -0.6], to: [-2.22, 0.47, -0.6], r: 0.014, wide: 0.02 }, { kind: 'strut', from: [-0.45, -0.46, -0.6], to: [-0.57, -0.54, -1.12], r: 0.018, wide: 0.03, single: true },
    // Tail wheel, rudder weights.
    { kind: 'strut', from: [-5.66, 0, -0.12], to: [-5.7, 0, -0.38], r: 0.045, wide: 0.05, single: true, finish: 'metal' }, { kind: 'strut', from: [-5.68, 0, -0.36], to: [-5.86, 0, -0.5], r: 0.03, wide: 0.05, single: true, finish: 'metal' },
    { kind: 'mast', from: [-6.6, 0.03, 1.342], to: [-6.3, 0.09, 1.342], r: 0.014 }, { kind: 'mast', from: [-6.63, 0.03, 0.61], to: [-6.33, 0.09, 0.61], r: 0.014 },
    { kind: 'light', from: [0.95, 6.85, 0.355], to: [0.8, 6.89, 0.355], r: 0.022 }, { kind: 'light', from: [-6.69, 0, 0.14], to: [-6.73, 0, 0.14], r: 0.024, single: true },
  ],
  wheels: [
    { at: [1.44, 1.48, -1.87], radius: 0.41, width: 0.26, spat: { stations: [
      at(0.31, -1.64, 0.02, -1.6, -1.7), at(0.42, -1.64, 0.075, -1.55, -1.745), at(0.65, -1.65, 0.14, -1.47, -1.79), at(0.95, -1.67, 0.19, -1.36, -1.85), at(1.25, -1.7, 0.215, -1.31, -1.925), at(1.5, -1.72, 0.222, -1.35, -1.952), at(1.72, -1.73, 0.212, -1.43, -1.93), at(1.86, -1.74, 0.178, -1.54, -1.9), at(1.94, -1.76, 0.115, -1.65, -1.882), at(1.975, -1.78, 0.03, -1.74, -1.87),
    ] } },
    { at: [-5.86, 0, -0.505], radius: 0.15, width: 0.11 },
  ],
  panels: {
    lines: [
      // Engine.
      line('side', false, [3.62, 0.145], [1.65, 0.145], [1.5, 0.12], [1.05, 0.12]), line('side', false, [3.62, -0.27], [2.29, -0.27]), line('side', false, [2.65, 0.55], [2.65, 0.145]), line('side', false, [2.29, 0.14], [2.29, -1.02]), line('side', false, [2.65, -0.27], [2.65, -0.96]), line('side', false, [3.3, -0.27], [3.3, -0.5]), line('side', false, [3.14, -0.27], [3.14, -0.93]),
      ...[-0.4, -0.62, -0.83].map((z) => line('side', false, [2.65, z], [2.29, z - 0.01])), line('side', false, [2.72, 0.515], [2.78, 0.43], [2.95, 0.35], [3.15, 0.325], [3.42, 0.35]), line('side', false, [2.29, -0.62], [1.52, -0.54]),
      // Firewall.
      line('side', false, [1.55, 0.73], [1.9, -0.655]), line('side', false, [1.51, 0.73], [1.86, -0.65]), line('side', true, [1.55, 0.445], [0.05, 0.47]), line('side', false, [1.12, 0.79], [1.12, 0.45]), line('side', false, [1.99, -0.36], [1.83, -0.36], [1.88, -0.55], [2.04, -0.55], [1.99, -0.36]),
      // Rear fuselage.
      line('side', false, [0.65, 0.57], [0.65, 0.44], [-0.07, 0.44], [-0.11, 0.57]), line('side', false, [-0.07, 0.47], [-1.8, 0.47], [-1.8, 0.57]), line('side', false, [-0.74, 0.57], [-0.74, 0.47]), line('side', true, [-0.3, 0.13], [-5.0, 0.155], [-6.04, 0.165]), line('side', true, [-1.39, 0.46], [-1.39, 0.14]), line('side', true, [-0.66, 0.13], [-0.66, -0.05]), line('side', true, [-1.89, 0.14], [-1.89, -0.48]),
      line('side', false, [-1.8, 0.49], [-2.43, 0.485], [-2.43, 0.53]), line('side', true, [-2.43, 0.5], [-2.43, 0.14]), line('side', true, [-2.85, 0.14], [-2.85, -0.4]), line('side', true, [-3.25, 0.51], [-3.25, 0.14]), line('side', true, [-3.64, 0.14], [-3.64, -0.32]), line('side', true, [-3.85, 0.49], [-3.85, 0.14]), line('side', true, [-4.44, 0.14], [-4.44, -0.245]),
      line('side', false, [-5.3, -0.15], [-5.5, -0.12], [-5.75, -0.11]), line('side', true, [-5.75, -0.105], [-6.05, -0.07]),
      // Fin.
      line('side', true, [-4.78, 0.7], [-5.01, 0.7], [-5.05, 0.76], [-5.07, 1.0], [-5.35, 1.85]), line('side', true, [-5.01, 0.69], [-5.01, 0.16]), line('side', true, [-5.07, 1.005], [-6.0, 1.005]), line('side', true, [-5.05, 0.755], [-6.0, 0.755]), line('side', true, [-5.01, 0.47], [-6.0, 0.47]), line('side', true, [-6.0, 1.9], [-6.0, 0.16]), line('side', true, [-4.93, 0.975], [-5.06, 0.975]), line('side', true, [-6.1, 1.93], [-6.1, -0.05], [-6.68, 0.09]), line('side', false, [-6.55, 1.75], [-6.64, 0.17]), line('side', false, [-6.5, 1.9], [-6.6, 1.75]),
      // From above and below.
      ...both(false, [2.65, 0], [2.65, 0.45]), line('top', true, [3.62, 0.29], [3.4, 0.37], [3.1, 0.42], [1.7, 0.425]), line('top', false, [3.45, 0.19], [3.2, 0.29], [3.0, 0.325], [2.77, 0.295], [2.71, 0.22], [2.71, 0]), line('top', false, [1.55, 0], [1.56, 0.25], [1.62, 0.38], [1.7, 0.44]), line('top', false, [1.51, 0], [1.52, 0.26], [1.58, 0.39], [1.66, 0.45]), line('top', true, [1.48, 0.125], [1.12, 0.125]), line('top', false, [1.12, 0], [1.12, 0.37]),
      line('top', false, [1.65, 0.38], [0.7, 0.38]), line('top', false, [-1.8, 0], [-1.8, 0.39]), ...both(false, [-2.43, 0], [-2.43, 0.37]), ...both(true, [-3.25, 0], [-3.25, 0.32]), ...both(true, [-3.85, 0], [-3.85, 0.275]), line('top', true, [-2.0, 0], [-4.75, 0]), line('bottom', true, [-1.9, 0], [-1.9, 0.38]), line('bottom', true, [-2.85, 0], [-2.85, 0.34]), line('bottom', true, [-4.44, 0], [-4.44, 0.22]),
      // Wing: cover of the kink, leading edge, ribs, spar.
      ...both(false, [1.5, 1.4], [-1.14, 1.4]), ...both(false, [1.49, 1.55], [-1.1, 1.545]), ...both(true, [1.4, 1.55], [1.33, 2.65], [1.24, 4.09], [1.07, 6.72]), ...both(true, [-1.02, 1.55], [-0.76, 2.65], [-0.42, 4.09], [0.43, 6.72]), ...both(true, [-1.27, 0.68], [-1.04, 1.4]), ...both(false, [0.79, 0.52], [0.79, 1.4]),
      ...([[1.89, 1.12, -0.93], [2.65, 1.33, -0.76], [3.4, 1.28, -0.58], [4.09, 1.24, -0.42], [4.78, 1.19, -0.2], [5.61, 1.13, 0.08], [6.57, 1.07, 0.39]] as const).flatMap(([y, a, b]) => both(true, [a, y], [b, y])), ...both(true, [0, 1.89], [0.06, 2.64]), ...both(false, [1.1, 6.72], [0.36, 6.72]), ...both(false, [1.31, 4.04], [1.24, 4.04]), ...both(true, [1.5, 0.505], [0.8, 0.51], [0, 0.5], [-1.37, 0.46]),
      // Flaps.
      ...both(false, [-1.45, 0.5], [-1.24, 1.42]), ...both(false, [-1.22, 1.55], [-0.6, 4.0]), ...both(false, [-0.57, 4.15], [0.29, 6.7]), ...both(true, [-0.8, 2.9], [-0.88, 2.9]), ...both(true, [-0.07, 5.45], [-0.13, 5.45]), ...both(true, [0, 5.8], [-0.2, 5.8]),
      // Tailplane.
      ...both(true, [-5.175, 0.16], [-5.175, 2.37]), ...both(true, [-5.08, 0.155], [-5.81, 0.155]), ...both(false, [-6.07, 0.49], [-5.99, 0.49], [-5.99, 2.06], [-6.07, 2.06]), ...both(false, [-5.99, 1.255], [-6.07, 1.255]),
    ],
    hatches: [
      ...[3.5, 3.13, 2.74, 2.36].flatMap((x) => [hatch('side', false, ...oval(x, -0.24, 0.045, 0.017)), hatch('side', false, ...oval(x, 0.112, 0.045, 0.017))]), ...[2.22, 2.0, 1.78].map((x) => hatch('side', false, ...oval(x, 0.112, 0.045, 0.017))),
      hatch('side', false, ...oval(3.3, 0.23, 0.058)), hatch('side', false, ...oval(2.17, -0.375, 0.052)), hatch('side', false, ...oval(1.55, 0.16, 0.07)), hatch('side', false, ...oval(1.55, 0.33, 0.028)), hatch('side', false, [1.6, 0.35], [1.75, 0.355], [1.85, 0.4], [1.75, 0.44], [1.63, 0.45]), hatch('side', false, [2.2, -0.61], [2.14, -0.61], [2.14, -0.65], [2.2, -0.65]),
      hatch('side', false, [-0.13, 0.38], [-0.28, 0.38], [-0.28, 0.34], [-0.11, 0.34]), hatch('side', false, [-0.85, 0.38], [-0.99, 0.38], [-0.99, 0.34], [-0.85, 0.34]), hatch('side', false, [-1.71, 0.38], [-1.85, 0.38], [-1.85, 0.34], [-1.71, 0.34]), hatch('side', false, [-2.835, 0.36], [-3.05, 0.36], [-3.05, 0.245], [-2.835, 0.245]), hatch('side', false, [-2.86, 0.335], [-3.03, 0.335], [-3.03, 0.27], [-2.86, 0.27]), hatch('side', false, ...oval(-5.29, 0.345, 0.073)), hatch('side', false, ...oval(-5.83, 0.32, 0.073)),
      hatch('top', false, [2.44, 0], [2.44, 0.215], [2.07, 0.215], [2.07, 0]), hatch('top', false, ...oval(1.61, 0, 0.055)), hatch('top', false, ...oval(0.44, 0.63, 0.18, 0.095)), hatch('top', false, ...oval(0.565, 1.27, 0.18, 0.095)), hatch('top', false, ...oval(0.41, 1.475, 0.1, 0.022)), hatch('top', false, ...oval(0.08, 1.475, 0.07, 0.022)),
      // The walkways.
      hatch('top', false, [0.24, 0.57], [0.24, 0.775], [-1.33, 0.69], [-1.39, 0.5]), hatch('top', false, [1.28, 0.58], [1.28, 0.77], [0.66, 0.77], [0.66, 0.58]),
      ...(['top', 'bottom'] as const).flatMap((view) => [hatch(view, true, [0.86, 1.89], [0.86, 2.46], [0.34, 2.46], [0.34, 1.89]), hatch(view, false, ...oval(0.58, 2.16, 0.05)), hatch(view, false, ...oval(0.22, 2.03, 0.075, 0.14)), hatch(view, false, [0.97, 4.96], [0.97, 5.08], [0.64, 5.08], [0.64, 4.96]), hatch(view, false, [0.51, 5.12], [0.51, 5.22], [0.14, 5.22], [0.14, 5.12]), hatch(view, false, ...oval(-5.71, 1.07, 0.052, 0.09)), hatch(view, false, ...oval(-5.71, 1.885, 0.052, 0.09)), hatch(view, false, [1.4, 2.76], [1.35, 2.77], [1.34, 2.95], [1.38, 2.97])]),
      hatch('bottom', false, [0.7, 0], [0.7, 0.17], [0.1, 0.17], [0.1, 0]),
    ],
    grilles: [{ view: 'top', at: [2.35, 0], size: [0.13, 0.36], slots: 3 }],
    fabric: [],
    metal: [],
    soot: [{ view: 'side', at: [3.1, -0.13], length: 3.2, width: 0.26 }, { view: 'top', at: [1.45, 0.62], length: 2.4, width: 0.3 }, { view: 'bottom', at: [2.25, 0], length: 2, width: 0.3 }],
  },
  sources: [
    'Ju 87 B-2, three-view drawing, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Junkers_Ju_87B-2_Stuka.svg',
    'Span 13.8 m and length 11 m: specs.ts. The wheels are where the real ones are, 1.1 m ahead of those of shapes.ts',
    'Estimated: thickness and camber along the wing, sections of the flaps, sections of the cowling, pitch of the blades',
  ],
};
