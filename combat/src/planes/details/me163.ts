import type { Detail, P2, Panels, Rib, Station } from './format';

// The B-1a: a short round body with a small propeller for the generator, no tailplane, and a skid in a keel below.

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
    outlet: 0.4,
    stations: [
      at(-2.85, 0, 0.095, 0.095, -0.09), at(-2.83, 0, 0.1, 0.1, -0.095, { edge: true }), at(-2.72, 0, 0.13, 0.122, -0.115), at(-2.5, 0, 0.186, 0.172, -0.165), at(-2.3, 0, 0.229, 0.212, -0.205), at(-2.1, 0, 0.264, 0.245, -0.245), at(-1.9, 0, 0.294, 0.29, -0.272), at(-1.65, 0, 0.34, 0.38, -0.305), at(-1.33, 0, 0.395, 0.515, -0.345),
      at(-0.9, 0, 0.445, 0.578, -0.398), at(-0.4, 0, 0.485, 0.662, -0.445), at(0, 0, 0.51, 0.713, -0.472), at(0.4, 0, 0.53, 0.748, -0.49), at(0.84, 0, 0.545, 0.762, -0.5, { edge: true }), at(0.9, 0, 0.547, 0.61, -0.499, { eTop: 2.4 }), at(0.98, 0, 0.55, 0.422, -0.498, { eTop: 3, edge: true }),
      at(1.4, 0, 0.548, 0.42, -0.47, { eTop: 2.9 }), at(1.66, 0, 0.522, 0.42, -0.45, { eTop: 2.6 }), at(1.86, 0, 0.486, 0.42, -0.432, { eTop: 2.3 }), at(2.09, 0, 0.42, 0.42, -0.396, { edge: true }), at(2.28, 0, 0.352, 0.352, -0.335), at(2.45, 0, 0.268, 0.272, -0.262), at(2.61, 0, 0.158, 0.165, -0.157), at(2.7, 0, 0.075, 0.075, -0.07), at(2.715, 0, 0.06, 0.06, -0.06),
    ],
  },
  pods: [
    // Hub of the generator.
    { y: 0, stations: [at(2.7, 0, 0.06, 0.06, -0.06, { edge: true }), at(2.77, 0, 0.058, 0.058, -0.058), at(2.81, 0, 0.04, 0.04, -0.04), at(2.828, 0, 0.014, 0.014, -0.014, { edge: true }), at(2.85, 0, 0.014, 0.014, -0.014)] },
    // The keel with the skid and the tail wheel.
    { y: 0, stations: [
      at(-2.78, -0.4, 0.012, -0.15, -0.565), at(-2.7, -0.4, 0.05, -0.1, -0.563), at(-2.4, -0.4, 0.075, -0.1, -0.545), at(-2.15, -0.45, 0.095, -0.1, -0.592), at(-1.83, -0.4, 0.115, -0.1, -0.553), at(-1.3, -0.4, 0.14, -0.1, -0.595), at(-0.8, -0.45, 0.16, -0.1, -0.647), at(-0.3, -0.5, 0.175, -0.1, -0.725), at(0.1, -0.52, 0.185, -0.1, -0.785, { eBottom: 2.6 }),
      at(0.8, -0.55, 0.185, -0.1, -0.822, { eBottom: 3 }), at(1.15, -0.55, 0.18, -0.1, -0.81, { eBottom: 3 }), at(1.45, -0.52, 0.17, -0.1, -0.76, { eBottom: 2.6 }), at(1.7, -0.45, 0.15, -0.1, -0.64), at(1.87, -0.4, 0.1, -0.1, -0.525), at(1.93, -0.38, 0.03, -0.1, -0.43),
    ] },
    // The windows behind the canopy.
    { y: 0.385, finish: 'glass', stations: [at(0.43, 0.5, 0.012, 0.52, 0.45), at(0.5, 0.5, 0.05, 0.57, 0.435), at(0.62, 0.52, 0.062, 0.645, 0.43), at(0.72, 0.54, 0.065, 0.69, 0.43), at(0.78, 0.54, 0.055, 0.7, 0.44), at(0.8, 0.55, 0.02, 0.67, 0.46)] },
  ],
  wings: [{
    // Thin inside the body, below the seat.
    ribs: [
      rib(0, 1.72, -1.95, -0.1, 0.3, 1), rib(0.36, 1.67, -1.65, -0.1, 0.3, 1.4), rib(0.42, 1.63, -1.42, 0.02, 0.64, 1.6), rib(0.5, 1.575, -1.22, 0.028, 0.61, 1.8), rib(0.58, 1.49, -1.1, 0.03, 0.55, 2), rib(0.67, 1.4, -1.015, 0.033, 0.46, 2), rib(0.77, 1.335, -0.96, 0.035, 0.39, 2), rib(0.88, 1.28, -0.932, 0.038, 0.345, 2), rib(1.0, 1.223, -0.93, 0.04, 0.335, 1.9),
      rib(1.6, 0.94, -1.022, 0.05, 0.292, 1.1), rib(2.7, 0.417, -1.198, 0.066, 0.217, -0.4), rib(4.35, -0.364, -1.466, 0.092, 0.11, -2.7), rib(4.45, -0.412, -1.473, 0.094, 0.1, -2.7), rib(4.52, -0.468, -1.44, 0.095, 0.086, -2.7), rib(4.58, -0.53, -1.33, 0.096, 0.066, -2.7), rib(4.62, -0.6, -1.21, 0.097, 0.045, -2.7), rib(4.65, -0.72, -1.05, 0.098, 0.012, -2.7),
    ],
    camber: 0.01, camberAt: 0.3, fillet: 0.08,
    flap: { from: 1.09, to: 2.62, hinge: [0.84, 0.796] },
    aileron: { from: 2.83, to: 4.44, hinge: [0.775, 0.67] },
    controls: 'fabric',
  }],
  fins: [{
    outline: [
      [-1.22, 0.45], [-1.34, 0.522], [-1.4, 0.57], [-1.46, 0.69], [-1.6, 1.01], [-1.78, 1.42], [-1.84, 1.505], [-1.93, 1.553], [-2.1, 1.58], [-2.33, 1.59], [-2.47, 1.578], [-2.57, 1.535], [-2.625, 1.47], [-2.655, 1.38], [-2.703, 0.86], [-2.755, 0.33], [-2.775, 0.22], [-2.83, 0.1], [-2.6, 0.05], [-2, 0.1], [-1.4, 0.25],
    ],
    hinge: [[-2.95, 0], [-2.95, 0.3307], [-2.325, 0.3307], [-2.325, 1.7]], thick: [0.13, 0.08], controls: 'fabric',
  }],
  canopies: [{
    kind: 'bubble',
    sections: [
      { x: 0.845, w: 0.1, sill: 0.745, top: 0.764, e: 2 }, { x: 0.9, w: 0.3, sill: 0.605, top: 0.764, e: 2 }, { x: 0.98, w: 0.4, sill: 0.425, top: 0.762, e: 2.1 }, { x: 1.15, w: 0.393, sill: 0.42, top: 0.754, e: 2.1 }, { x: 1.4, w: 0.364, sill: 0.42, top: 0.73, e: 2.1 },
      { x: 1.6, w: 0.326, sill: 0.42, top: 0.692, e: 2.1 }, { x: 1.8, w: 0.263, sill: 0.42, top: 0.622, e: 2 }, { x: 1.95, w: 0.18, sill: 0.42, top: 0.54, e: 2 }, { x: 2.04, w: 0.1, sill: 0.42, top: 0.475, e: 2 }, { x: 2.085, w: 0.03, sill: 0.415, top: 0.43, e: 2 },
    ],
    windscreen: { from: 2.04, to: 2.085 },
    hoops: [{ x: 0.93, width: 0.055 }],
    rails: [{ angle: 0, from: 0.9, to: 2.07, width: 0.05 }],
    headrest: { x: 0.88, top: 0.7, w: 0.2 },
    eye: [1.2, 0, 0.62],
  }],
  propellers: [],
  cowlings: [],
  bits: [
    // Blades of the generator.
    { kind: 'strut', from: [2.76, 0, 0.05], to: [2.76, 0, 0.225], r: 0.006, wide: 0.02, finish: 'metal' }, { kind: 'strut', from: [2.76, 0, -0.05], to: [2.76, 0, -0.225], r: 0.006, wide: 0.02, finish: 'metal' },
    // MK 108 in the wing roots.
    { kind: 'gun', from: [1.2, 0.71, 0.06], to: [1.4, 0.71, 0.06], r: 0.025 },
    // Inside the wing: where the game fires from, so that no other barrels are drawn there.
        { kind: 'pitot', from: [0.55, 2.19, 0.062], to: [2.1, 2.19, 0.062], r: 0.022, single: true },
    { kind: 'mast', from: [0.71, 0, 0.75], to: [0.605, 0, 1.175], r: 0.014, wide: 0.04, single: true }, { kind: 'wire', from: [0.605, 0, 1.175], to: [0.46, 0, 1.43], r: 0.004, single: true },
    { kind: 'strut', from: [2.52, 0, -0.22], to: [2.52, 0, -0.25], r: 0.01, wide: 0.03, single: true }, { kind: 'strut', from: [0.45, 1.75, -0.08], to: [0.42, 1.75, -0.24], r: 0.012, wide: 0.06, single: true },
    { kind: 'light', from: [-0.5, 4.53, 0.09], to: [-0.6, 4.56, 0.09], r: 0.018 }, { kind: 'light', from: [-2.7, 0, 0.9], to: [-2.715, 0, 0.9], r: 0.016, single: true },
  ],
  wheels: [],
  panels: {
    lines: [
      // Nose, cockpit, fuel, engine.
      line('side', false, [2.615, -0.16], [2.615, 0.165]), line('side', false, [2.09, -0.4], [2.09, 0.42]), line('side', false, [1.63, -0.45], [1.63, 0.42]), line('side', true, [1.21, -0.22], [1.21, -0.48]), line('side', false, [0.835, 0.76], [0.835, 0.4]), line('side', false, [0.835, 0.4], [-0.88, 0.4]), line('side', false, [0.41, 0.75], [0.41, 0.42]), line('side', false, [0, 0.71], [0, 0.4]), line('side', false, [-0.42, 0.66], [-0.42, 0.4]), line('side', false, [-0.47, 0.4], [-0.47, 0.26]),
      line('side', true, [0.41, 0.42], [0, 0.42]), line('side', true, [-0.42, 0.42], [-0.88, 0.42]), line('side', false, [-0.88, 0.58], [-0.88, 0.18]), line('side', false, [-1.31, 0.52], [-1.31, 0.36]), line('side', false, [-0.88, 0.38], [-1.3, 0.355], [-1.9, 0.27], [-2.38, 0.2], [-2.83, 0.1]), line('side', false, [0.4, -0.33], [0.4, -0.49]), line('side', false, [-0.82, -0.21], [-0.82, -0.4]), line('side', false, [-2.09, 0.245], [-2.09, -0.245]),
      line('side', false, [1.93, -0.43], [0.9, -0.5], [0.2, -0.48], [-0.9, -0.395], [-2.1, -0.25], [-2.83, -0.095]), line('side', false, [1.69, -0.45], [1.69, -0.63]), line('side', false, [0.83, -0.5], [0.83, -0.82]), line('side', false, [0.17, -0.48], [0.17, -0.79]), line('side', false, [-0.88, -0.4], [-0.88, -0.64]), line('side', false, [-2.14, -0.24], [-2.14, -0.59]), line('side', false, [0.17, -0.715], [-1, -0.61], [-2.14, -0.5]), line('side', false, [1.7, -0.635], [1.45, -0.72], [1.1, -0.755], [0.2, -0.765]),
      // Root fairing.
      line('side', true, [1.56, 0.12], [1.4, 0.29], [1, 0.375], [0.4, 0.36], [-0.3, 0.29], [-0.9, 0.18], [-1.78, -0.01]), line('side', true, [1.56, 0.02], [1.4, -0.14], [1, -0.27], [0.4, -0.325], [-0.4, -0.27], [-1.0, -0.17], [-1.78, -0.03]),
      // Fin.
      line('side', false, [-1.43, 0.62], [-1.56, 0.565], [-1.57, 0.525], [-1.66, 0.52], [-1.91, 0.405], [-2.32, 0.405]), line('side', false, [-1.91, 0.4], [-1.91, 0.275]), line('side', false, [-1.78, 1.425], [-2.32, 1.425]), line('side', true, [-1.5, 0.59], [-1.86, 1.42]), line('side', false, [-2.32, 1.035], [-2.18, 1.035], [-2.18, 0.86], [-2.32, 0.86]), line('side', false, [-2.375, 0.33], [-2.375, 0.2]), line('side', false, [-1.95, 0.355], [-2.0, 0.385], [-2.12, 0.385], [-2.45, 0.355], [-2.1, 0.32], [-2.0, 0.325], [-1.95, 0.355]),
      // From above and below.
      ...both(false, [2.615, 0], [2.615, 0.155]), ...both(false, [2.09, 0], [2.09, 0.42]), ...both(false, [1.63, 0.32], [1.63, 0.525]), line('top', false, [0.835, 0], [0.835, 0.44]), line('top', false, [0.41, 0], [0.41, 0.41]), line('top', false, [-0.005, 0], [-0.005, 0.39]), line('top', false, [-0.425, 0], [-0.425, 0.33]), line('top', false, [-0.875, 0], [-0.875, 0.39]), line('top', false, [1.1, 0.41], [0.4, 0.42], [-0.4, 0.34], [-0.88, 0.26], [-1.3, 0.16], [-1.9, 0.065]),
      line('top', true, [1.63, 0.52], [1.3, 0.45], [0.9, 0.44], [0.2, 0.46], [-0.88, 0.39], [-1.6, 0.33]), line('top', false, [-1.31, 0], [-1.31, 0.16]), ...both(false, [-2.09, 0], [-2.09, 0.265]), ...both(false, [0.88, 0.45], [0.88, 0.87]), ...both(false, [-0.42, 0.42], [-0.42, 0.87]), ...both(true, [1.3, 0.81], [0.88, 0.82]), ...both(false, [1.28, 0.88], [-0.83, 0.88], [-0.83, 0.845], [-0.93, 0.845]),
      ...both(false, [0.72, 0.89], [-0.73, 4.45]), ...both(false, [0.14, 2.42], [0.32, 2.42], [-0.55, 4.4], [-0.66, 4.4]), ...both(false, [-0.41, 4.45], [-1.1, 4.45]), ...both(false, [-1.09, 4.24], [-1.19, 4.22], [-1.19, 4.27], [-1.1, 4.29]), ...both(false, [-1.38, 3.81], [-1.47, 4.38]),
      line('bottom', false, [1.93, 0], [1.7, 0.15], [0.8, 0.185], [0.1, 0.185], [-0.8, 0.16], [-2.15, 0.095]), line('bottom', false, [0.83, 0], [0.83, 0.18]), line('bottom', false, [0.17, 0], [0.17, 0.18]),
    ],
    hatches: [
      hatch('side', false, [0.8, 0.74], [0.74, 0.74], [0.6, 0.65], [0.46, 0.5], [0.42, 0.44], [0.45, 0.41], [0.77, 0.41], [0.8, 0.44]), hatch('side', false, ...oval(2.0, -0.155, 0.06)), hatch('side', false, ...oval(1.16, -0.38, 0.022)), hatch('side', false, ...oval(0.715, -0.37, 0.043, 0.065)), hatch('side', false, ...oval(-0.355, 0.345, 0.03)), hatch('side', false, ...oval(-0.715, 0.31, 0.11, 0.065)), hatch('side', false, ...oval(-0.545, -0.57, 0.065, 0.044)), hatch('side', false, ...oval(-1.99, -0.38, 0.027)), hatch('side', false, ...oval(-2.32, -0.29, 0.027)),
      hatch('side', false, [-0.9, 0.57], [-1.16, 0.54], [-1.16, 0.43], [-1.12, 0.4], [-0.94, 0.4], [-0.9, 0.43]), hatch('side', false, [-1.6, 0.63], [-1.72, 0.63], [-1.72, 0.585], [-1.66, 0.55], [-1.6, 0.55]), hatch('side', false, [0.5, 0.315], [-0.11, 0.245], [-0.11, 0.18], [0.5, 0.2]),
      ...[0.36, 0.055, -0.49, -0.795].map((x) => hatch('side', true, [x + 0.02, 0.56], [x - 0.02, 0.56], [x - 0.02, 0.43], [x + 0.02, 0.43])), hatch('top', false, ...oval(0.5, 0, 0.09)), hatch('top', false, ...oval(-0.205, 0, 0.09)), hatch('top', false, [-0.895, 0.03], [-1.16, 0.03], [-1.16, 0.14], [-1.1, 0.18], [-0.93, 0.22], [-0.9, 0.2]), hatch('top', false, ...oval(-0.695, 0.35, 0.13, 0.03)),
      hatch('top', false, ...oval(0.99, 0.5, 0.04)), ...(['top', 'bottom'] as const).flatMap((view) => [hatch(view, true, [0.5, 0.61], [-0.115, 0.61], [-0.115, 0.87], [0.5, 0.87]), hatch(view, false, ...oval(-0.645, 0.675, 0.085, 0.042)), hatch(view, false, ...oval(-0.43, 1.495, 0.043, 0.065)), hatch(view, false, ...oval(0.015, 2.14, 0.064, 0.042)), hatch(view, false, ...oval(-0.455, 2.14, 0.064, 0.042)), hatch(view, false, ...oval(-0.555, 2.985, 0.072))]),
      hatch('top', false, [1.39, 0.665], [1.335, 0.665], [1.285, 0.755], [1.35, 0.755]),
    ],
    grilles: [{ view: 'side', at: [-2.56, -0.012], size: [0.07, 0.05], slots: 2 }],
    fabric: [
      ...(['top', 'bottom'] as const).flatMap((view) => [{ view, points: [[-0.68, 1.11], [-0.92, 1.12], [-1.14, 2.58], [-0.92, 2.58]] as P2[], gap: 0.19 }, { view, points: [[-1.02, 2.86], [-1.2, 2.86], [-1.43, 4.4], [-1.26, 4.42]] as P2[], gap: 0.195 }]),
      { view: 'side', points: [[-2.375, 0.36], [-2.375, 1.57], [-2.55, 1.53], [-2.64, 1.4], [-2.74, 0.36]], gap: 0.145 },
    ],
    metal: [],
    soot: [{ view: 'side', at: [-2.4, -0.05], length: 0.45, width: 0.14 }, { view: 'top', at: [1.35, 0.71], length: 0.8, width: 0.07 }],
  },
  sources: [
    'Me 163 B, three-view drawing, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Messerschmitt_Me_163_3-view.svg',
    'Span 9.3 m and length 5.7 m: specs.ts',
    'Estimated: width of the keel (the skid is drawn down, the same shape is kept here), camber, split of the washout along the wing (5.7 degrees between the root and the tip on the drawing, as published)',
  ],
};
