import type { Detail, P2, Panels, Rib, Station } from './format';

// The A-1a: four 30 mm guns in the nose, triangular fuselage with the widest point low down, Jumo 004 engines under the wing.
// The nacelles are where the real ones are, also in shapes.ts.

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
      at(-5.17, 0.05, 0.11, 0.33, -0.158), at(-4.5, 0.03, 0.2, 0.35, -0.23), at(-4.0, 0, 0.292, 0.37, -0.275), at(-3.4, -0.05, 0.4, 0.393, -0.335), at(-2.79, -0.1, 0.497, 0.45, -0.395, { eTop: 1.9 }), at(-2.35, -0.14, 0.565, 0.503, -0.44, { eTop: 1.85 }),
      at(-1.82, -0.19, 0.655, 0.553, -0.488, { eTop: 1.8 }), at(-1.38, -0.24, 0.725, 0.595, -0.53, { eTop: 1.72 }), at(-1.1, -0.27, 0.77, 0.622, -0.553, { eTop: 1.65 }), at(-0.85, -0.29, 0.805, 0.7, -0.57, { eTop: 1.55 }), at(-0.66, -0.3, 0.825, 0.765, -0.58, { eTop: 1.5, edge: true }),
      at(-0.4, -0.32, 0.845, 0.685, -0.592, { eTop: 1.62 }), at(0, -0.33, 0.862, 0.55, -0.605, { eTop: 1.85 }), at(0.45, -0.33, 0.868, 0.537, -0.615, { eTop: 1.9 }), at(0.85, -0.33, 0.868, 0.53, -0.62, { eTop: 1.9, edge: true }), at(1.1, -0.33, 0.866, 0.632, -0.62, { eTop: 1.7 }), at(1.37, -0.32, 0.862, 0.698, -0.618, { eTop: 1.6, edge: true }),
      at(1.63, -0.31, 0.857, 0.705, -0.612, { eTop: 1.58 }), at(2.0, -0.28, 0.846, 0.683, -0.598, { eTop: 1.58, eBottom: 2.1 }), at(2.46, -0.23, 0.82, 0.642, -0.565, { eTop: 1.6, eBottom: 2.1 }), at(2.92, -0.17, 0.745, 0.585, -0.515, { eTop: 1.65 }), at(3.35, -0.11, 0.645, 0.535, -0.455, { eTop: 1.75 }),
      at(3.7, -0.06, 0.556, 0.478, -0.405, { eTop: 1.85 }), at(4.0, -0.02, 0.466, 0.413, -0.36, { eTop: 1.95 }), at(4.35, 0.01, 0.338, 0.318, -0.28), at(4.6, 0.02, 0.237, 0.235, -0.185), at(4.72, 0.03, 0.178, 0.185, -0.125), at(4.8, 0.035, 0.12, 0.135, -0.065), at(4.838, 0.04, 0.065, 0.09, -0.012), at(4.85, 0.04, 0.02, 0.055, 0.02),
    ],
  },
  pods: [
    { y: 2.29, intake: 0.75, outlet: 0.5, stations: [
      at(-1.1, -0.81, 0.255, -0.56, -1.065), at(-0.95, -0.8, 0.325, -0.48, -1.12), at(-0.72, -0.785, 0.4, -0.392, -1.17), at(-0.5, -0.775, 0.435, -0.35, -1.187), at(-0.2, -0.765, 0.455, -0.32, -1.193), at(0.5, -0.76, 0.463, -0.3, -1.194), at(1.2, -0.76, 0.463, -0.295, -1.194), at(1.7, -0.76, 0.457, -0.305, -1.192),
      at(2.0, -0.763, 0.44, -0.325, -1.185), at(2.28, -0.77, 0.4, -0.368, -1.17), at(2.5, -0.777, 0.337, -0.437, -1.12), at(2.64, -0.783, 0.283, -0.497, -1.065), at(2.72, -0.785, 0.25, -0.535, -1.035),
    ] },
    // The fairings that join the nacelle to the wing, in front of it and behind.
    { y: 2.29, stations: [at(0.6, -0.38, 0.3, -0.24, -0.6), at(1.2, -0.4, 0.33, -0.205, -0.6), at(1.6, -0.42, 0.29, -0.235, -0.6), at(1.9, -0.44, 0.19, -0.295, -0.6), at(2.1, -0.45, 0.06, -0.345, -0.6)] },
    { y: 2.29, stations: [at(-1.05, -0.6, 0.03, -0.55, -0.72), at(-0.75, -0.5, 0.15, -0.39, -0.7), at(-0.4, -0.42, 0.3, -0.32, -0.7), at(0, -0.4, 0.36, -0.27, -0.7)] },
  ],
  wings: [{
    ribs: [
      rib(0, 2.19, -0.72, -0.46, 0.3, 1), rib(0.8, 1.915, -0.675, -0.39, 0.275, 1), rib(1.5, 1.665, -0.588, -0.327, 0.25, 0.8), rib(2.3, 1.385, -0.475, -0.257, 0.222, 0.6), rib(2.8, 1.21, -0.487, -0.212, 0.203, 0.5), rib(3.9, 0.838, -0.598, -0.115, 0.162, 0.2), rib(4.9, 0.485, -0.695, -0.026, 0.128),
      rib(5.6, 0.248, -0.785, 0.036, 0.106), rib(5.95, 0.13, -0.818, 0.067, 0.096), rib(6.05, 0.09, -0.8, 0.076, 0.088), rib(6.13, 0.06, -0.75, 0.083, 0.078), rib(6.2, 0.026, -0.63, 0.089, 0.062), rib(6.26, -0.02, -0.47, 0.094, 0.04), rib(6.3, -0.1, -0.29, 0.097, 0.012),
    ],
    camber: 0.012, camberAt: 0.4, fillet: 0.3,
    flap: { from: 0.95, to: 3.86, hinge: [0.857, 0.82] },
    aileron: { from: 3.88, to: 5.98, hinge: [0.845, 0.8] },
  }],
  tailplane: {
    ribs: [
      rib(0, -3.83, -5.18, 0.73, 0.13), rib(0.08, -3.87, -5.215, 0.73, 0.13), rib(0.22, -3.935, -5.345, 0.73, 0.125), rib(0.7, -4.145, -5.345, 0.73, 0.105), rib(1.2, -4.372, -5.324, 0.73, 0.08), rib(1.65, -4.573, -5.31, 0.73, 0.06), rib(1.74, -4.62, -5.3, 0.73, 0.055),
      rib(1.8, -4.66, -5.27, 0.73, 0.045), rib(1.85, -4.71, -5.22, 0.73, 0.034), rib(1.885, -4.79, -5.13, 0.73, 0.02), rib(1.9, -4.9, -5.03, 0.73, 0.01),
    ],
    camber: 0, elevator: { from: 0.09, to: 1.72, hinge: [0.735, 0.68] },
  },
  fins: [{
    outline: [
      [-3.36, 0.385], [-3.52, 0.56], [-4.0, 1.045], [-4.5, 1.545], [-4.83, 1.87], [-4.95, 1.95], [-5.07, 1.99], [-5.18, 2.0], [-5.3, 1.98], [-5.4, 1.925], [-5.48, 1.84], [-5.53, 1.72], [-5.6, 1.27], [-5.66, 0.72], [-5.72, 0.3],
      [-5.75, 0.09], [-5.73, 0.01], [-5.65, -0.055], [-5.5, -0.1], [-5.3, -0.135], [-5.16, -0.15], [-5.14, -0.1], [-5.14, 0.25], [-4.4, 0.28], [-3.6, 0.33],
    ],
    // The end of the fuselage and the tip of the fin don't move.
    hinge: [[-5.9, -0.2], [-5.9, 0.1214], [-5.22, 0.1214], [-5.22, 1.7314], [-5.9, 1.7314], [-5.9, 2.1]], thick: [0.15, 0.06],
  }],
  canopies: [{
    kind: 'framed',
    sections: [
      { x: -0.65, w: 0.14, sill: 0.765, top: 0.785, e: 2 }, { x: -0.45, w: 0.24, sill: 0.7, top: 0.858, e: 2.1 }, { x: -0.2, w: 0.315, sill: 0.617, top: 0.925, e: 1.85 }, { x: 0.02, w: 0.35, sill: 0.548, top: 0.975, e: 1.75 }, { x: 0.3, w: 0.362, sill: 0.535, top: 1.022, e: 1.75 },
      { x: 0.6, w: 0.365, sill: 0.533, top: 1.04, e: 1.75 }, { x: 0.8, w: 0.363, sill: 0.53, top: 1.025, e: 1.8 }, { x: 0.915, w: 0.355, sill: 0.56, top: 0.995, e: 1.9 }, { x: 1.15, w: 0.28, sill: 0.655, top: 0.85, e: 2.1 }, { x: 1.36, w: 0.2, sill: 0.694, top: 0.71, e: 3 },
    ],
    windscreen: { from: 0.915, to: 1.36, flat: 0.155 },
    hoops: [{ x: 0.05, width: 0.045 }, { x: 0.86, width: 0.055 }],
    rails: [{ angle: 0, from: -0.64, to: 0.9, width: 0.06 }, { angle: 90, from: -0.64, to: 0.88, width: 0.03 }],
    headrest: { x: 0.18, top: 0.9, w: 0.17 },
    eye: [0.4, 0, 0.85],
  }],
  propellers: [],
  cowlings: [],
  bits: [
    // The four MK 108, deep in their ports.
    { kind: 'gun', from: [3.6, 0.155, 0.345], to: [4.14, 0.155, 0.335], r: 0.026 }, { kind: 'gun', from: [3.6, 0.37, 0.18], to: [4.13, 0.37, 0.165], r: 0.026 },
    // Inside the nose, near where the game fires from, so that no other barrels are drawn.
        { kind: 'pitot', from: [0.1, -5.85, 0.06], to: [0.62, -5.85, 0.06], r: 0.014, single: true },
    { kind: 'mast', from: [-2.07, 0, 0.51], to: [-2.075, 0, 0.8], r: 0.018, wide: 0.03, single: true }, { kind: 'mast', from: [-1.92, 0.42, -0.42], to: [-1.915, 0.44, -0.68], r: 0.014, wide: 0.025, single: true },
    { kind: 'wire', from: [-0.02, 0, 0.98], to: [-4.86, 0, 1.9], r: 0.004, single: true }, { kind: 'wire', from: [-3.02, 0, 1.55], to: [-3.01, 0, 0.43], r: 0.004, single: true },
    // Actuators of the elevator.
    { kind: 'strut', from: [-4.9, 1.53, 0.77], to: [-5.13, 1.53, 0.77], r: 0.02, wide: 0.03, finish: 'paint' },
    { kind: 'light', from: [0.02, 6.2, 0.09], to: [-0.12, 6.24, 0.09], r: 0.022 }, { kind: 'light', from: [-5.74, 0, 0.06], to: [-5.76, 0, 0.06], r: 0.02, single: true },
  ],
  wheels: [],
  panels: {
    lines: [
      // Nose: cone, gun bay, tank, cockpit.
      line('side', true, [4.71, -0.12], [4.69, 0.12], [4.73, 0.18]), line('side', true, [4.35, -0.28], [4.35, 0.32]), line('side', false, [4.35, 0.2], [3.35, 0.36]), line('side', false, [4.35, 0.01], [2.46, 0.01]), line('side', false, [3.35, -0.46], [3.35, 0.53]), line('side', false, [2.93, -0.5], [2.92, 0.58]), line('side', false, [2.46, -0.4], [2.46, 0.64]), line('side', false, [3.89, 0.12], [3.89, -0.37]),
      line('side', true, [4.35, -0.12], [2.46, -0.21]), line('side', true, [4.35, -0.22], [2.46, -0.43]), line('side', true, [3.25, 0.47], [2.5, 0.55]), line('side', true, [3.33, 0.17], [2.5, 0.165]), line('side', false, [1.62, 0.7], [1.63, -0.14]), line('side', true, [2.03, 0.68], [2.04, -0.25]), line('side', false, [1.6, 0.53], [0.85, 0.52], [0.05, 0.54], [-1.1, 0.62]),
      line('side', true, [2.45, 0.32], [0.9, 0.31], [-0.7, 0.26], [-2.35, 0.17], [-3.75, 0.1], [-5.07, 0.02]), line('side', true, [2.45, 0.51], [1.62, 0.53]), line('side', true, [0, 0.5], [-1.4, 0.4], [-2.8, 0.31], [-5.07, 0.18]), line('side', true, [2.45, 0.02], [0.4, 0.03]), line('side', true, [-0.8, -0.01], [-3.7, -0.03]), line('side', true, [-0.6, -0.25], [-1.8, -0.17], [-2.79, -0.1]), line('side', true, [-1.1, -0.42], [-2.4, -0.28], [-3.6, -0.15]),
      line('side', true, [0.95, 0.51], [0.95, -0.1]), line('side', true, [0.32, 0.52], [0.32, 0.12]), line('side', true, [1.26, 0.52], [1.26, -0.12]),
      ...([[0, 0.55, 0.1], [-0.45, 0.57, 0.12], [-0.84, 0.59, -0.33], [-1.38, 0.59, -0.53], [-1.82, 0.55, -0.49], [-2.35, 0.5, -0.44], [-2.79, 0.45, -0.395], [-3.26, 0.4, -0.345]] as const).map(([x, a, b]) => line('side', false, [x, a], [x, b])),
      // Tail.
      line('side', false, [-3.26, 0.315], [-3.93, 0.285], [-4.18, 0.58]), line('side', true, [-3.55, -0.31], [-3.92, 0.28]), line('side', true, [-4.51, 0.58], [-4.51, -0.23]), line('side', true, [-5.09, 0.58], [-5.09, -0.16]), line('side', false, [-4.62, 1.65], [-5.19, 1.65]), line('side', false, [-4.05, 0.88], [-4.8, 1.63]), line('side', false, [-4.36, 0.88], [-4.9, 1.63]), line('side', true, [-4.24, 1.05], [-5.18, 1.03]), line('side', true, [-4.5, 1.32], [-5.18, 1.32]), line('side', true, [-4.73, 0.87], [-4.97, 1.62]),
      line('side', false, [-3.88, 0.6], [-3.9, 0.83], [-3.98, 0.88], [-5.18, 0.84]), line('side', false, [-3.88, 0.6], [-5, 0.58], [-5.18, 0.6]), line('side', false, [-5.3, 1.66], [-5.42, 1.66], [-5.48, 0.77], [-5.64, 0.77]),
      // Nacelles.
      line('side', true, [2.28, -0.4], [2.28, -1.17]), line('side', false, [2.28, -0.745], [-1.1, -0.755]), line('side', false, [1.86, -0.33], [1.86, -0.74]), line('side', false, [1.72, -0.74], [1.72, -1.19]), line('side', false, [1.6, -0.3], [1.6, -0.74]), line('side', false, [-0.2, -0.33], [-0.2, -1.19]), line('side', false, [-0.72, -0.66], [-0.72, -1.16]), line('side', false, [-0.32, -0.745], [-1.1, -0.55]),
      ...[1.08, 0.53, -0.03].map((x) => line('side', true, [x, -0.41], [x, -1.19])), ...[-0.9, -1.01, -1.1].map((z) => line('side', true, [2.2, z], [-0.2, z])), line('side', false, [1.2, -0.41], [-0.2, -0.41]),
      // From above and below: fuselage.
      ...both(true, [4.71, 0], [4.71, 0.18]), ...both(true, [4.35, 0], [4.35, 0.34]), line('top', false, [4.35, 0.23], [3.35, 0.37]), ...both(false, [3.35, 0], [3.35, 0.645]), ...both(false, [2.92, 0.06], [2.92, 0.745]), ...both(false, [2.46, 0], [2.46, 0.82]), line('top', false, [3.35, 0.06], [2.46, 0.06]), line('top', false, [1.62, 0], [1.62, 0.86]), line('top', false, [1.62, 0.365], [-0.01, 0.36], [-0.45, 0.335], [-0.84, 0.24], [-1.1, 0.08], [-1.17, 0]),
      line('top', true, [2.02, 0], [2.02, 0.84]), line('top', true, [1.62, 0.625], [0, 0.615], [-1.8, 0.47], [-3.8, 0.22]), ...[-0.01, -0.45, -0.84, -1.38, -1.82, -2.35, -2.79, -3.26].flatMap((x) => both(false, [x, x > -0.5 ? 0.36 : 0], [x, x > -0.9 ? 0.83 : 0.95 + x * 0.165])),
      line('bottom', false, [3.89, 0.14], [3.89, 0.5]), line('bottom', true, [4.35, 0.19], [2.5, 0.31]), line('bottom', true, [4.35, 0.28], [2.5, 0.52]), line('bottom', false, [-0.03, 0.7], [-0.84, 0.665], [-0.84, 0]), line('bottom', true, [-0.86, 0.22], [-3.2, 0.13], [-5.1, 0.04]), line('bottom', true, [-0.86, 0.5], [-3.7, 0.18]),
      // Wing: slats, spar, ribs.
      line('top', false, [1.5, 0.96], [0.2, 5.1], [-0.05, 6.12]), line('top', false, [0.62, 0.97], [0.25, 2.5]), line('top', false, [0.6, 2.52], [0.02, 4.8], [-0.31, 6.12]), line('top', true, [1.0, 1.0], [0.5, 2.8], [0.12, 5.05]), line('top', true, [0.35, 2.7], [-0.42, 6.05]), line('top', false, [1.03, 2.45], [0, 2.47], [-0.02, 2.57], [-0.13, 2.6]), line('top', false, [0.35, 5.15], [-0.42, 4.95]), line('top', false, [0.61, 4.52], [0.45, 4.47]), line('top', false, [0.22, 4.01], [-0.24, 3.88]),
      ...[2.83, 3.07, 3.33, 3.58, 3.86, 4.15, 4.36, 4.64, 4.88, 5.38, 5.65, 5.9].map((y) => line('top', true, [2.15 - 0.348 * y, y], [0.62 - 0.235 * y, y - 0.28])), ...[1.1, 1.38, 1.7, 1.95].map((y) => line('top', true, [1.6 - (y - 1.1) * 0.3, y], [0, y - 0.02])),
      line('bottom', false, [1.77, 0.93], [0.02, 6.15]), line('bottom', false, [1.72, 1.07], [0.81, 1.07]), line('bottom', false, [1.52, 1.64], [0.85, 1.64], [0.61, 1.5]), ...([[3.06, 1.02, 2.8], [3.83, 0.77, 3.58], [4.13, 0.66, 3.9], [4.84, 0.44, 4.63], [5.16, 0.33, 4.96], [5.89, 0.09, 5.72]] as const).map(([y, x, y2]) => line('bottom', false, [x, y], [x - (y < 4 ? 0.97 : 0.7), y2])),
      line('bottom', false, [-0.02, 2.75], [-0.6, 6.0]), line('bottom', true, [0.95, 3.3], [-0.08, 3.04]), line('bottom', true, [0.86, 3.54], [-0.1, 3.3]), line('bottom', true, [0.6, 4.32], [-0.25, 4.1]), line('bottom', true, [0.5, 4.57], [-0.3, 4.36]), line('bottom', true, [0.27, 5.35], [-0.43, 5.17]), line('bottom', true, [0.18, 5.6], [-0.48, 5.44]),
      // Nacelles from above and below; tailplane.
      ...[2.25, 1.68].flatMap((x) => both(false, [x, 1.86], [x, 2.72])), line('bottom', false, [-0.24, 1.84], [-0.24, 2.74]), line('bottom', false, [-0.77, 1.9], [-0.77, 2.68]), line('bottom', false, [-0.24, 2.29], [-1.1, 2.29]), ...[2.0, 2.13, 2.29, 2.45, 2.57].map((y) => line('bottom', true, [2.2, y], [-0.22, y])),
      ...[0.58, 1.27, 1.72].flatMap((y) => both(false, [-3.84 - 0.45 * y, y], [-4.97 - 0.06 * y, y])), ...both(true, [-4.47, 0.15], [-4.88, 1.7]), ...[0.33, 0.8, 1.04, 1.48].flatMap((y) => both(true, [-3.84 - 0.45 * y, y], [-4.97 - 0.06 * y, y])),
    ],
    hatches: [
      // Ports of the guns.
      hatch('side', false, [4.16, 0.32], [4.12, 0.36], [3.8, 0.44], [3.72, 0.44], [3.69, 0.39], [3.75, 0.36], [4.08, 0.29]), hatch('side', false, [4.15, 0.16], [4.1, 0.2], [3.8, 0.255], [3.68, 0.25], [3.66, 0.2], [3.72, 0.17], [4.05, 0.12]),
      hatch('top', false, [4.14, 0.18], [4.08, 0.25], [3.7, 0.25], [3.65, 0.18], [3.7, 0.11], [4.08, 0.11]), hatch('top', false, [4.16, 0.35], [4.1, 0.32], [3.75, 0.38], [3.66, 0.43], [3.7, 0.46], [4.0, 0.41]),
      hatch('side', false, [3.02, 0.37], [2.94, 0.38], [2.86, 0.35], [2.81, 0.29], [2.87, 0.24], [2.94, 0.21], [3.01, 0.22]), hatch('side', false, ...oval(4.62, 0.015, 0.075)), hatch('side', false, ...oval(1.45, -0.075, 0.08)), hatch('side', false, [1.27, 0.26], [1.02, 0.26], [1.02, 0.13], [1.27, 0.13]), hatch('side', false, [1.38, 0.64], [1.23, 0.64], [1.23, 0.57], [1.38, 0.57]), hatch('side', false, [0.6, 0.14], [0.55, 0.22], [0.48, 0.25], [0.42, 0.22], [0.38, 0.14]),
      hatch('side', false, ...oval(-1.95, -0.24, 0.1, 0.045)), hatch('side', false, ...oval(-2.18, -0.22, 0.1, 0.045)), hatch('top', true, [-1.86, 0.36], [-1.86, 0.58], [-2.29, 0.52], [-2.29, 0.34]), hatch('top', false, ...oval(2.25, 0.03, 0.14, 0.06)), hatch('top', false, ...oval(1.77, 0.03, 0.14, 0.06)),
      hatch('top', false, ...oval(0.89, 2.2, 0.18)), hatch('top', false, ...oval(0.53, 2.08, 0.115)), hatch('top', false, ...oval(-0.27, 2.23, 0.11)), hatch('top', false, ...oval(2.4, 2.41, 0.09, 0.05)),
      hatch('side', false, [2.2, -0.41], [2.12, -0.41], [2.12, -0.57], [2.2, -0.57]), hatch('side', false, ...oval(2.41, -0.44, 0.07, 0.035)), hatch('side', false, [1.55, -0.6], [1.53, -0.54], [1.46, -0.5], [1.39, -0.54], [1.36, -0.6]), hatch('side', false, [1.85, -0.91], [1.82, -0.85], [1.76, -0.82], [1.7, -0.85], [1.67, -0.91]),
      // Wheels, legs, and the nose wheel; round covers under the wing.
      hatch('bottom', false, [4.23, 0], [4.23, 0.14], [2.5, 0.14], [2.5, 0]), hatch('bottom', true, [2.45, 0], [2.45, 0.65], [1.63, 0.71], [1.63, 0]), hatch('bottom', false, [0.88, 0], [0.95, 0.4], [0.88, 0.65], [0.7, 0.82], [0.35, 0.84], [0.17, 0.68], [0.08, 0.4], [0.18, 0]), hatch('bottom', false, [0.8, 1.07], [0.65, 0.85], [0.42, 0.85], [0.33, 1.6], [0.53, 1.62]),
      hatch('bottom', true, ...oval(0.81, 2.88, 0.09)), hatch('bottom', true, ...oval(-0.14, 4.81, 0.105)), hatch('bottom', true, ...oval(-0.12, 5.98, 0.105)), hatch('bottom', true, ...oval(-0.4, 5.91, 0.105)), hatch('bottom', false, ...oval(-1.93, 0.3, 0.1, 0.065)), hatch('bottom', false, [3.16, 0.52], [3.16, 0.61], [2.92, 0.61], [2.92, 0.52]), hatch('bottom', false, [2.88, 0.57], [2.88, 0.66], [2.64, 0.66], [2.64, 0.57]),
    ],
    grilles: [
      { view: 'side', at: [-0.34, -0.99], size: [0.06, 0.28], slots: 3 }, { view: 'side', at: [-0.63, -0.9], size: [0.06, 0.4], slots: 4 }, { view: 'bottom', at: [-0.35, 2.29], size: [0.06, 0.7], slots: 7 }, { view: 'bottom', at: [-0.64, 2.29], size: [0.06, 0.66], slots: 7 },
    ],
    fabric: [],
    // The hot end of the engines.
    metal: [{ view: 'side', points: [[-0.72, -0.6], [-1.12, -0.55], [-1.12, -1.09], [-0.72, -1.19]] }, { view: 'bottom', points: [[-0.77, 1.84], [-1.12, 1.99], [-1.12, 2.59], [-0.77, 2.74]] }],
    soot: [{ view: 'side', at: [4.1, 0.34], length: 1.1, width: 0.1 }, { view: 'side', at: [4.1, 0.17], length: 1.1, width: 0.1 }, { view: 'bottom', at: [-0.2, 2.29], length: 0.9, width: 0.5 }, { view: 'bottom', at: [2.3, 0], length: 2, width: 0.2 }],
  },
  sources: [
    'Me 262 A-1a, three-view drawing, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Messerschmitt_Me_262_Schwalbe_3d_drawing.svg',
    'Span 12.6 m and length 10.6 m: specs.ts. Thickness of the wing 11 % at the root and 9 % at the tip',
    'Estimated: camber and twist of the wing, bottom of the fuselage between the engines (hidden on the side view, taken from the front view)',
  ],
};
