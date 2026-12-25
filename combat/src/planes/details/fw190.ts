import type { Detail, P2, P3, Panels, Rib, Station } from './format';

// The A-8: four 20 mm guns in the wing and two of 13 mm over the engine, the low flat-topped canopy.

type View = 'top' | 'bottom' | 'side';
/** x, height of the widest point, half-width, height of the top and of the bottom. */
const at = (x: number, z: number, w: number, top: number, bottom: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - bottom, ...more });
/** y, leading and trailing edge, height of the chord line, thickness in metres. */
const rib = (y: number, lead: number, trail: number, z: number, t: number, twist = 0): Rib => ({ y, lead, chord: lead - trail, z, thick: t / (lead - trail), twist });
const line = (view: View, rivets: boolean, ...points: P2[]): Panels['lines'][number] => ({ view, points, rivets });
const both = (rivets: boolean, ...points: P2[]): Panels['lines'] => [line('top', rivets, ...points), line('bottom', rivets, ...points)];
const hatch = (view: View, screws: boolean, ...points: P2[]): Panels['hatches'][number] => ({ view, points, screws });
const oval = (x: number, y: number, a: number, b = a, n = 14): P2[] => Array.from({ length: n }, (_, i) => [x + a * Math.cos((i / n) * 2 * Math.PI), y + b * Math.sin((i / n) * 2 * Math.PI)]);

/** On a circle around the axis of the engine. */
const round = (x: number, r: number, degrees: number, z = 0): [number, number, number] => [x, r * Math.cos((degrees * Math.PI) / 180), z + r * Math.sin((degrees * Math.PI) / 180)];

export const detail: Detail | null = {
  hull: {
    // Open at the front, with the fan inside.
    intake: 0.6,
    stations: [
      at(-5.09, 0.14, 0.06, 0.42, -0.125), at(-4.9, 0.16, 0.08, 0.42, -0.09), at(-4.74, 0.16, 0.098, 0.42, -0.12), at(-4.6, 0.15, 0.113, 0.43, -0.215), at(-4.4, 0.14, 0.135, 0.44, -0.24), at(-4.05, 0.12, 0.17, 0.47, -0.27), at(-3.78, 0.1, 0.195, 0.482, -0.3),
      at(-3.4, 0.08, 0.232, 0.495, -0.336), at(-3.06, 0.06, 0.262, 0.535, -0.365), at(-2.67, 0.04, 0.298, 0.606, -0.39, { eTop: 1.85 }), at(-2.26, 0.02, 0.335, 0.684, -0.427, { eTop: 1.6 }), at(-1.78, 0.01, 0.38, 0.775, -0.458, { eTop: 1.45 }), at(-1.47, 0, 0.408, 0.836, -0.477, { eTop: 1.4, edge: true }),
      // Under the rear edge of the canopy.
      at(-1.35, 0, 0.42, 0.72, -0.484, { eTop: 1.7 }), at(-1.22, 0, 0.43, 0.598, -0.492, { eTop: 2.4, edge: true }), at(-0.8, 0, 0.468, 0.553, -0.52, { eTop: 2.8 }), at(-0.22, 0, 0.518, 0.503, -0.55, { eTop: 3, edge: true }), at(0, 0, 0.535, 0.645, -0.558, { eTop: 2.1 }), at(0.24, 0, 0.553, 0.785, -0.568, { eTop: 1.75, edge: true }),
      at(0.75, -0.01, 0.593, 0.772, -0.585, { eTop: 1.8 }), at(1.2, -0.01, 0.62, 0.752, -0.605, { eTop: 1.85 }), at(1.47, 0, 0.628, 0.735, -0.62, { eTop: 1.9, edge: true }),
      at(1.482, 0, 0.638, 0.7, -0.63, { edge: true }), at(1.9, 0, 0.638, 0.682, -0.628), at(2.2, 0, 0.637, 0.663, -0.618), at(2.38, 0, 0.622, 0.635, -0.603), at(2.5, 0, 0.59, 0.6, -0.565), at(2.6, 0, 0.535, 0.54, -0.52), at(2.66, 0, 0.485, 0.488, -0.475), at(2.7, 0, 0.45, 0.45, -0.445),
    ],
  },
  pods: [
    // Air ducts of the supercharger, on both sides of the cowling.
    { y: 0.6, stations: [at(1.5, -0.1, 0.03, -0.05, -0.15), at(1.75, -0.13, 0.075, -0.035, -0.235), at(2.0, -0.155, 0.107, -0.035, -0.285), at(2.18, -0.165, 0.108, -0.045, -0.29), at(2.28, -0.17, 0.085, -0.07, -0.27), at(2.335, -0.17, 0.02, -0.14, -0.2)] },
    // Bulges over the breeches of the 13 mm guns.
    { y: 0.2, stations: [at(0.3, 0.66, 0.05, 0.75, 0.62), at(0.55, 0.66, 0.11, 0.788, 0.6), at(0.9, 0.65, 0.12, 0.783, 0.58), at(1.2, 0.64, 0.09, 0.765, 0.58), at(1.45, 0.63, 0.04, 0.715, 0.58)] },
    // Blisters over the inner guns.
    { y: 0.905, stations: [at(-0.29, -0.2, 0.05, -0.2, -0.3), at(-0.2, -0.2, 0.13, -0.17, -0.3), at(0, -0.2, 0.18, -0.142, -0.3), at(0.3, -0.2, 0.185, -0.125, -0.3), at(0.45, -0.2, 0.15, -0.135, -0.3), at(0.7, -0.2, 0.11, -0.17, -0.3)] },
  ],
  wings: [{
    ribs: [
      rib(0, 1.64, -0.78, -0.4, 0.37, 2), rib(0.62, 1.63, -0.74, -0.358, 0.362, 2), rib(0.72, 1.587, -0.728, -0.348, 0.36, 2), rib(0.98, 1.468, -0.693, -0.321, 0.35, 2), rib(1.6, 1.408, -0.62, -0.257, 0.315, 1.7), rib(2.3, 1.332, -0.542, -0.184, 0.275, 1.3), rib(3, 1.266, -0.461, -0.111, 0.234, 0.9), rib(3.7, 1.2, -0.376, -0.038, 0.19, 0.5),
      rib(4.3, 1.133, -0.31, 0.024, 0.146, 0.1), rib(4.8, 1.085, -0.243, 0.076, 0.114), rib(4.9, 1.076, -0.215, 0.086, 0.106), rib(5, 1.066, -0.148, 0.095, 0.095), rib(5.08, 1.047, -0.06, 0.102, 0.082), rib(5.15, 0.985, 0.035, 0.107, 0.065), rib(5.2, 0.877, 0.174, 0.11, 0.045), rib(5.235, 0.72, 0.36, 0.111, 0.022), rib(5.25, 0.6, 0.5, 0.112, 0.008),
    ],
    camber: 0.018, camberAt: 0.2, fillet: 0.35,
    flap: { from: 0.64, to: 2.95, hinge: [0.775, 0.735] },
    aileron: { from: 2.97, to: 5.12, hinge: [0.8, 0.78] },
    controls: 'fabric',
  }],
  tailplane: {
    ribs: [
      rib(0, -4.07, -5.006, 0.285, 0.105), rib(0.1, -4.09, -5.006, 0.285, 0.104), rib(0.6, -4.142, -5.006, 0.285, 0.093), rib(1.1, -4.182, -5.006, 0.285, 0.08), rib(1.6, -4.228, -5.006, 0.285, 0.066), rib(1.7, -4.238, -4.985, 0.285, 0.06),
      rib(1.78, -4.272, -4.91, 0.285, 0.05), rib(1.84, -4.35, -4.82, 0.285, 0.036), rib(1.875, -4.46, -4.7, 0.285, 0.02), rib(1.885, -4.54, -4.62, 0.285, 0.01),
    ],
    camber: 0, fillet: 0.1, elevator: { from: 0.1, to: 1.62, hinge: [0.64, 0.59] }, controls: 'fabric',
  },
  fins: [{
    outline: [
      [-3.45, 0.48], [-3.8, 0.497], [-4.0, 0.55], [-4.13, 0.63], [-4.24, 0.76], [-4.38, 0.96], [-4.52, 1.17], [-4.64, 1.355], [-4.72, 1.44], [-4.83, 1.492], [-4.95, 1.51], [-5.06, 1.508], [-5.2, 1.468], [-5.32, 1.395], [-5.42, 1.3], [-5.475, 1.19],
      [-5.55, 0.76], [-5.6, 0.52], [-5.638, 0.38], [-5.63, 0.24], [-5.59, 0.12], [-5.5, 0.025], [-5.37, -0.06], [-5.22, -0.112], [-5.1, -0.13], [-5.075, -0.11], [-5.07, 0.3], [-4.4, 0.36], [-3.6, 0.42],
    ],
    hinge: [[-5.09, -0.14], [-5.09, 1.2], [-5.03, 1.22], [-5.03, 1.52]], thick: [0.12, 0.045], controls: 'fabric',
  }],
  canopies: [{
    kind: 'framed',
    sections: [
      { x: -1.465, w: 0.09, sill: 0.825, top: 0.838, e: 2 }, { x: -1.35, w: 0.185, sill: 0.715, top: 0.862, e: 2.1 }, { x: -1.22, w: 0.25, sill: 0.597, top: 0.89, e: 2.2 }, { x: -0.8, w: 0.285, sill: 0.552, top: 0.975, e: 1.9 },
      { x: -0.5, w: 0.305, sill: 0.525, top: 1.028, e: 1.9 }, { x: -0.35, w: 0.315, sill: 0.515, top: 1.038, e: 1.95 }, { x: -0.215, w: 0.32, sill: 0.504, top: 1.005, e: 2 }, { x: 0.02, w: 0.245, sill: 0.655, top: 0.9, e: 2.3 }, { x: 0.23, w: 0.17, sill: 0.775, top: 0.79, e: 3 },
    ],
    windscreen: { from: -0.215, to: 0.23, flat: 0.145 },
    hoops: [{ x: -0.235, width: 0.05 }],
    rails: [{ angle: 0, from: -1.22, to: -0.22, width: 0.07 }, { angle: 90, from: -1.45, to: -0.24, width: 0.045 }],
    headrest: { x: -0.86, top: 0.9, w: 0.17 },
    eye: [-0.64, 0, 0.85],
  }],
  propellers: [{
    engine: 0,
    spinner: [[0.44, 0], [0.425, 0.045], [0.38, 0.1], [0.32, 0.145], [0.24, 0.185], [0.16, 0.21], [0.05, 0.23], [-0.05, 0.243], [-0.13, 0.25]],
    blade: [[0.18, 0.12, 56], [0.27, 0.165, 52], [0.4, 0.21, 44], [0.55, 0.218, 36], [0.7, 0.2, 30], [0.83, 0.165, 26], [0.93, 0.118, 23], [0.98, 0.07, 22], [1, 0.03, 22]],
    colour: '#23291f', tips: '#23291f',
  }],
  cowlings: [{ engine: 0, cylinders: 14, rows: 1, opening: 0.45 }],
  bits: [
    // The cooling fan, twelve blades behind the propeller.
    ...Array.from({ length: 12 }, (_, i): Detail['bits'][number] => ({ kind: 'strut', from: round(2.65, 0.22, i * 30), to: round(2.65, 0.435, i * 30), r: 0.032, wide: 0.035, finish: 'metal', single: true })),
    // Exhausts behind the cowling, a bunch on either side and four below.
    ...[0.32, 0.2, 0.08, -0.04].map((z): Detail['bits'][number] => ({ kind: 'exhaust', from: [1.5, 0.56 - Math.abs(z) * 0.1, z], to: [1.3, 0.648 - Math.abs(z - 0.05) * 0.14, z], r: 0.045 })),
    { kind: 'exhaust', from: [1.6, 0.12, -0.56], to: [1.35, 0.12, -0.645], r: 0.045 }, { kind: 'exhaust', from: [1.6, 0.27, -0.52], to: [1.35, 0.28, -0.585], r: 0.045 },
    { kind: 'gun', from: [1.4, 0.905, -0.29], to: [1.83, 0.905, -0.29], r: 0.02 }, { kind: 'gun', from: [1.25, 2.44, -0.19], to: [1.62, 2.44, -0.19], r: 0.02 },
    // Inside the wing: where the game fires from, so that no other barrels are drawn there.
        { kind: 'gun', from: [1.35, 0.108, 0.7], to: [1.62, 0.108, 0.7], r: 0.022 },
    { kind: 'pitot', from: [1.1, -4.6, 0.055], to: [1.72, -4.6, 0.055], r: 0.013, single: true },
    { kind: 'mast', from: [-4.93, 0, 1.48], to: [-4.95, 0, 1.65], r: 0.022, single: true, finish: 'paint' },
    { kind: 'wire', from: [-0.8, 0, 0.985], to: [-4.95, 0, 1.635], r: 0.004, single: true }, { kind: 'wire', from: [-3.63, 0, 1.43], to: [-3.51, 0, 0.5], r: 0.004, single: true },
    { kind: 'strut', from: [-3.23, 0, -0.35], to: [-3.27, 0, -0.68], r: 0.006, wide: 0.012, single: true },
    // Loop of the direction finder.
    ...[[[-1.4, 0, -0.47], [-1.4, 0, -0.78]], [[-1.6, 0, -0.46], [-1.6, 0, -0.78]], [[-1.39, 0, -0.78], [-1.61, 0, -0.78]]].map(([from, to]): Detail['bits'][number] => ({ kind: 'mast', from: from as P3, to: to as P3, r: 0.012, single: true })),
    // Rods that show that the wheels are down.
    { kind: 'strut', from: [0.55, 1.6, -0.12], to: [0.55, 1.6, -0.03], r: 0.006, wide: 0.01 },
    { kind: 'strut', from: [-4.75, 0, -0.1], to: [-4.87, 0, -0.26], r: 0.03, wide: 0.05, single: true },
    { kind: 'light', from: [0.8, 5.2, 0.11], to: [0.72, 5.23, 0.11], r: 0.02 }, { kind: 'light', from: [-5.62, 0, 0.3], to: [-5.65, 0, 0.3], r: 0.02, single: true },
  ],
  wheels: [{ at: [-4.87, 0, -0.27], radius: 0.175, width: 0.12 }],
  panels: {
    lines: [
      // Cowling and gun cover.
      line('side', false, [2.6, -0.52], [2.6, 0.54]), line('side', true, [2.4, -0.6], [2.4, 0.63]), line('side', true, [2.01, -0.02], [2.01, 0.6]), line('side', true, [1.7, -0.02], [1.7, 0.62]), line('side', false, [1.48, -0.1], [1.48, 0.72]), line('side', false, [2.4, -0.025], [1.48, -0.025]), line('side', false, [2.38, 0.62], [1.95, 0.64], [1.48, 0.65]),
      line('side', false, [2.39, -0.32], [1.76, -0.32]), line('side', false, [1.48, -0.13], [1.64, -0.22], [1.74, -0.3], [1.77, -0.4], [1.72, -0.48], [1.6, -0.55], [1.54, -0.62]), line('side', true, [1.68, -0.5], [1.68, -0.62]), line('side', true, [2.01, -0.33], [2.01, -0.61]),
      line('side', true, [1.48, 0.45], [0.75, 0.48]), line('side', true, [0.72, 0.45], [-0.25, 0.485]), line('side', false, [0.745, 0.48], [0.745, 0.18]), line('side', false, [0.24, 0.78], [0.24, 0.52], [0.3, 0.465]), line('side', true, [1.23, 0.48], [1.23, 0.73]), line('side', true, [0.88, 0.49], [0.88, 0.75]), line('side', true, [0.64, 0.49], [0.64, 0.76]),
      // Fuselage.
      line('side', false, [-0.27, 0.5], [-1.4, 0.565], [-2.56, 0.62]), line('side', true, [-0.4, 0.58], [-1.4, 0.605], [-2.3, 0.64]), line('side', true, [0.41, 0.46], [0.41, 0.18]), line('side', true, [-0.18, 0.48], [-0.18, 0.13]), line('side', true, [-0.3, 0.48], [-0.3, 0]), line('side', true, [-0.35, -0.07], [-1.34, -0.07]),
      ...([[-1.34, 0.55, -0.48], [-1.77, 0.57, -0.46], [-2.26, 0.59, -0.43], [-2.67, 0.58, -0.39], [-3.06, 0.52, -0.37], [-3.4, 0.49, -0.34]] as const).map(([x, a, b]) => line('side', true, [x, a], [x, b])),
      line('side', true, [-3.76, 0.48], [-3.85, -0.29]), line('side', true, [-1.34, 0.4], [-2.26, 0.37], [-3.76, 0.34]), line('side', true, [-0.47, -0.17], [-1.1, -0.27], [-1.5, -0.36], [-0.72, -0.44]), line('side', true, [-1.48, -0.36], [-2.67, -0.29], [-3.85, -0.23]), line('side', true, [-0.9, 0.1], [-2.3, 0.1], [-3.8, 0.09]),
      // Tail.
      line('side', true, [-3.8, 0.375], [-5.08, 0.355]), line('side', true, [-3.82, 0.195], [-4.55, 0.18]), line('side', true, [-4.36, -0.23], [-4.98, 1.2]), line('side', false, [-4.62, 1.215], [-5.02, 1.215]), line('side', true, [-4.42, 1.03], [-4.9, 1.03]), line('side', true, [-4.3, 0.85], [-4.82, 0.86]), line('side', true, [-4.2, 0.75], [-4.75, 0.68]), line('side', true, [-4.1, 0.5], [-4.1, -0.26]), line('side', true, [-4.6, 0.12], [-5.08, -0.05]),
      line('side', false, [-4.03, 0.28], [-4.06, 0.36], [-4.15, 0.39], [-4.68, 0.37], [-4.68, 0.185], [-4.15, 0.18], [-4.05, 0.2], [-4.03, 0.28]),
      // From above and below.
      ...both(false, [2.6, 0], [2.6, 0.53]), ...both(true, [2.4, 0], [2.4, 0.61]), ...both(true, [2.01, 0], [2.01, 0.638]), ...both(true, [1.7, 0], [1.7, 0.638]), ...both(false, [1.48, 0], [1.48, 0.64]), line('top', false, [2.56, 0], [2.56, 0.24], [1.48, 0.24]), line('top', true, [1.48, 0.44], [0.75, 0.39], [0.3, 0.36], [0.25, 0.32], [0.25, 0]),
      line('top', true, [1.48, 0.32], [0.24, 0.16]), line('top', true, [1.23, 0], [1.23, 0.42]), line('top', true, [0.88, 0], [0.88, 0.4]), line('top', true, [0.64, 0], [0.64, 0.38]), line('top', false, [-0.25, 0.32], [-1.2, 0.26], [-1.9, 0.17], [-2.35, 0.08], [-2.54, 0]), ...[-1.34, -1.77, -2.26, -2.67, -3.06, -3.4, -3.78].flatMap((x) => both(true, [x, 0], [x, 0.51 + x * 0.082])),
      line('bottom', true, [-0.75, 0.3], [-3.8, 0.1]),
      // Wing: leading edge, ribs, spars, wheel legs, flaps.
      ...both(false, [1.48, 0.98], [1.0, 0.96], [0.9, 0.93], [0.87, 0.85], [0.87, 0.6]), ...both(false, [1.0, 0.97], [0.99, 1.03], [0.9, 1.08], [0.89, 1.2], [0.96, 1.75], [1.0, 1.98], [1.06, 2.28], [1.065, 2.56], [1.04, 3.42], [1.0, 5.01]),
      ...both(false, [1.35, 1.98], [1.0, 1.97]), ...both(false, [1.31, 2.48], [1.07, 2.47]), ...both(true, [1.07, 2.57], [-0.03, 2.59]), ...both(true, [1.21, 3.43], [-0.05, 3.44]), ...both(true, [1.13, 4.3], [0.06, 4.3]), ...both(true, [1.085, 4.73], [0.1, 4.74]), ...both(false, [1.05, 5.01], [0.23, 5.2]),
      ...both(true, [0.53, 1.06], [0.525, 2.58]), ...both(true, [0.78, 0.63], [0.78, 2.56]), ...both(true, [0.33, 1.1], [0.33, 5.15]), ...both(true, [0.14, 1.1], [0.14, 3.5], [0.2, 5]), ...both(true, [0.73, 2.6], [0.73, 5.2]), ...both(true, [0.52, 2.6], [0.52, 5.22]), ...both(true, [0.96, 2.6], [0.96, 5.1]),
      ...[1.48, 1.88, 2.2, 3.1, 3.88].flatMap((y) => both(true, [0.98, y], [y > 3 ? 0.05 : -0.1, y + 0.01])), ...both(false, [-0.16, 1.03], [-0.69, 1.04]), ...both(true, [-0.22, 0.615], [-0.72, 0.615]), ...[1.25, 1.56, 1.86, 2.15, 2.46, 2.76].flatMap((y) => both(true, [-0.2 + (y - 1.25) * 0.11, y], [-0.65 + (y - 1.25) * 0.11, y])),
      // Tailplane.
      ...[0.4, 0.71, 1.03, 1.34, 1.65].flatMap((y) => both(true, [-4.2 - y * 0.04, y], [-4.67, y])), ...both(true, [-4.54, 0.1], [-4.54, 1.75]), ...both(false, [-4.28, 1.76], [-4.58, 1.76]),
    ],
    hatches: [
      hatch('side', true, [-1.75, 0.2], [-1.78, 0.22], [-2.3, 0.22], [-2.33, 0.18], [-2.33, -0.14], [-2.29, -0.18], [-1.79, -0.19], [-1.75, -0.15]), hatch('side', false, [-1.8, 0.48], [-1.85, 0.54], [-1.97, 0.54], [-2.02, 0.48], [-1.96, 0.42], [-1.85, 0.42]), hatch('side', false, [-1.21, 0.475], [-1.31, 0.475], [-1.31, 0.425], [-1.21, 0.425]),
      hatch('side', false, [-0.77, 0.12], [-0.91, 0.12], [-0.91, 0.04], [-0.77, 0.04]), hatch('side', false, ...oval(-0.905, 0.41, 0.04)), hatch('side', false, ...oval(-3.4, 0.21, 0.025)), hatch('side', false, [0.08, 0.61], [0.035, 0.61], [0.035, 0.53], [0.08, 0.53]), hatch('side', false, ...oval(0.45, 0.535, 0.075, 0.035)),
      // Behind the window in the fin.
      hatch('side', false, [-4.72, 0.48], [-4.99, 1.15], [-5.03, 1.14], [-5.05, 0.44], [-4.98, 0.415], [-4.79, 0.42]),
      hatch('top', true, [0.68, 0.72], [0.68, 1.08], [0.42, 1.05], [0.3, 1.1], [0.05, 1.1], [-0.2, 1.04], [-0.29, 0.92], [-0.2, 0.78], [0, 0.72]),
      ...[2.4, 2.02, 1.7].flatMap((x) => [hatch('top', false, [x + 0.01, 0.24], [x + 0.01, 0.32], [x - 0.02, 0.32], [x - 0.02, 0.24])]), ...[1.25, 0.9, 0.65].map((x) => hatch('top', false, [x + 0.02, 0.33], [x + 0.02, 0.43], [x - 0.02, 0.43], [x - 0.02, 0.33])),
      // Troughs of the guns over the engine.
      hatch('top', false, [2.03, 0.105], [1.75, 0.135], [1.5, 0.135], [1.5, 0.075], [1.75, 0.075]),
      // Wheels, legs and the ammunition of the outer guns.
      hatch('bottom', false, [1.36, 0.08], [1.4, 0.35], [1.3, 0.62], [1.05, 0.72], [0.8, 0.6], [0.7, 0.35], [0.76, 0.08]), hatch('bottom', false, [1.28, 0.7], [1.24, 1.9], [1.02, 1.9], [0.98, 0.7]), hatch('bottom', true, [0.7, 2.2], [0.7, 2.6], [0.2, 2.6], [0.2, 2.2]), hatch('bottom', true, [0.55, 2.65], [0.55, 3.0], [0.25, 3.0], [0.25, 2.65]),
      hatch('bottom', true, [0.6, 0.05], [0.6, 0.35], [0.05, 0.35], [0.05, 0.05]), hatch('bottom', true, [-0.1, 0.05], [-0.1, 0.33], [-0.62, 0.3], [-0.62, 0.05]), hatch('bottom', false, ...oval(-1.98, 0, 0.2, 0.12)),
    ],
    // Slots that let the cooling air out.
    grilles: [{ view: 'side', at: [0.94, 0.24], size: [0.3, 0.19], slots: 3 }],
    fabric: [
      ...(['top', 'bottom'] as const).flatMap((view) => [{ view, points: [[-0.13, 3], [0.1, 4.8], [0.1, 5.1], [-0.05, 5.07], [-0.22, 4.85], [-0.45, 3]] as P2[], gap: 0.095 }, { view, points: [[-4.7, 0.12], [-4.7, 1.45], [-4.6, 1.47], [-4.6, 1.85], [-4.9, 1.75], [-5, 1.6], [-5, 0.1]] as P2[], gap: 0.21 }]),
      { view: 'side', points: [[-5.1, -0.12], [-5.1, 1.2], [-5.04, 1.22], [-5.04, 1.5], [-5.3, 1.4], [-5.46, 1.2], [-5.62, 0.4], [-5.58, 0.12], [-5.4, -0.04]], gap: 0.18 },
    ],
    metal: [{ view: 'side', points: [[1.47, 0.42], [1.1, 0.43], [1.1, -0.1], [1.47, -0.1]] }],
    soot: [{ view: 'side', at: [1.3, 0.2], length: 2.6, width: 0.42 }, { view: 'side', at: [1.3, 0], length: 1.6, width: 0.3 }, { view: 'top', at: [1.3, 0.56], length: 2.4, width: 0.16 }, { view: 'bottom', at: [1.35, 0.2], length: 3, width: 0.3 }, { view: 'top', at: [1.65, 0.108], length: 0.7, width: 0.06 }],
  },
  sources: [
    'Fw 190 A-5, three-view drawing, Björn Huber 2011, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:FW190_A5_3Seiten.jpg',
    'Fw 190 A-7 and A-8, comparison of the profiles, the same author, https://commons.wikimedia.org/wiki/File:Focke-Wulf_Fw_190_A-7_and_A-8_comparison_profile_line_drawing.jpg (cover of the 13 mm guns, tail wheel half drawn in)',
    'Span 10.5 m and length 8.95 m: specs.ts. Wing sections: NACA 23015 at the root to 23009 at the tip',
    'Estimated: twist of the wing, pitch of the blades, hatches below the wing',
  ],
};
