import type { Detail, P2, Panels, Rib, Station } from './format';

// The third prototype: all wing, with two Jumo 004 buried beside the cockpit, breathing through the leading edge
// and blowing over the top. The leading edge is cut away behind the intakes, so that they are really open.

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
  // The strip with the cockpit, from the nose to the tip of the tail: the wing begins beside it.
  hull: {
    stations: [
      at(-4.5, -0.125, 0.012, -0.115, -0.135), at(-4.3, -0.12, 0.155, -0.085, -0.16, { eTop: 3, eBottom: 3 }), at(-4.08, -0.11, 0.3, -0.05, -0.185, { eTop: 3.4, eBottom: 3.4 }), at(-3.88, -0.105, 0.42, -0.02, -0.205, { eTop: 4, eBottom: 4 }), at(-3.5, -0.09, 0.43, 0.035, -0.242, { eTop: 4, eBottom: 4 }), at(-3.0, -0.07, 0.43, 0.125, -0.28, { eTop: 5, eBottom: 4 }),
      at(-2.2, -0.05, 0.43, 0.24, -0.328, { eTop: 5, eBottom: 4 }), at(-1.4, -0.03, 0.43, 0.345, -0.362, { eTop: 5, eBottom: 4 }), at(-0.6, 0, 0.43, 0.42, -0.385, { eTop: 4.4, eBottom: 4 }), at(0.05, 0, 0.43, 0.477, -0.395, { eTop: 3.6, eBottom: 4, edge: true }), at(0.5, 0, 0.43, 0.48, -0.395, { eTop: 3, eBottom: 4 }), at(1.05, 0, 0.43, 0.487, -0.39, { eTop: 3, eBottom: 4 }),
      at(1.5, 0.01, 0.43, 0.473, -0.375, { eTop: 3, eBottom: 3.6 }), at(1.9, 0.01, 0.43, 0.45, -0.35, { eTop: 2.8, eBottom: 3.2 }), at(2.2, 0.01, 0.43, 0.42, -0.31, { eTop: 2.5, eBottom: 2.8 }), at(2.36, 0.01, 0.405, 0.39, -0.285, { eTop: 2.3, eBottom: 2.5 }), at(2.5, 0.015, 0.335, 0.36, -0.255), at(2.64, 0.015, 0.24, 0.325, -0.215), at(2.77, 0.02, 0.155, 0.255, -0.165), at(2.88, 0.02, 0.08, 0.175, -0.1), at(2.96, 0.025, 0.028, 0.1, -0.04), at(2.99, 0.03, 0.006, 0.045, 0.015),
    ],
  },
  pods: [
    { y: 0.8, intake: 0.5, outlet: 0.45, stations: [
      at(-1.45, 0.39, 0.265, 0.655, 0.125), at(-1.25, 0.37, 0.3, 0.665, 0.08), at(-0.9, 0.33, 0.345, 0.665, 0), at(-0.4, 0.26, 0.38, 0.65, -0.12), at(0.2, 0.2, 0.395, 0.62, -0.22), at(0.9, 0.16, 0.4, 0.58, -0.27), at(1.5, 0.13, 0.4, 0.535, -0.285), at(1.95, 0.11, 0.396, 0.485, -0.28), at(2.2, 0.1, 0.385, 0.455, -0.265), at(2.36, 0.09, 0.367, 0.428, -0.25), at(2.42, 0.09, 0.355, 0.412, -0.24), at(2.45, 0.09, 0.335, 0.39, -0.22),
    ] },
  ],
  wings: [{
    ribs: [
      rib(0.3, 1.88, -3.8, -0.03, 0.4, 1), rib(0.42, 1.92, -3.89, 0.01, 0.73, 1), rib(0.6, 1.9, -3.59, 0.015, 0.7, 1), rib(0.9, 1.9, -3.185, 0.02, 0.65, 1), rib(1.17, 1.88, -2.905, 0.022, 0.61, 1), rib(1.205, 2.155, -2.875, 0.022, 0.62, 1), rib(1.35, 2.05, -2.75, 0.022, 0.6, 1),
      rib(1.6, 1.872, -2.57, 0.022, 0.56, 1), rib(1.85, 1.72, -2.455, 0.023, 0.54, 0.9), rib(2.1, 1.566, -2.373, 0.025, 0.515, 0.8), rib(2.4, 1.382, -2.308, 0.028, 0.485, 0.7), rib(2.75, 1.17, -2.28, 0.032, 0.445, 0.6), rib(3.12, 0.94, -2.29, 0.038, 0.405, 0.5), rib(4.36, 0.18, -2.61, 0.075, 0.32, 0),
      rib(4.42, 0.145, -2.68, 0.077, 0.315, 0), rib(5.92, -0.775, -3.095, 0.145, 0.25, -0.7), rib(5.95, -0.79, -2.985, 0.147, 0.248, -0.7), rib(6.35, -1.035, -3.095, 0.168, 0.232, -0.9), rib(7.5, -1.8, -3.415, 0.228, 0.175, -1.4), rib(7.7, -1.94, -3.467, 0.238, 0.163, -1.4), rib(7.9, -2.115, -3.525, 0.248, 0.147, -1.4),
      rib(8.05, -2.27, -3.557, 0.256, 0.13, -1.4), rib(8.17, -2.42, -3.557, 0.263, 0.11, -1.4), rib(8.28, -2.61, -3.52, 0.269, 0.083, -1.4), rib(8.35, -2.78, -3.455, 0.274, 0.055, -1.4), rib(8.4, -3.0, -3.33, 0.277, 0.015, -1.4),
    ],
    camber: 0.012, camberAt: 0.3, fillet: 0,
    flap: { from: 1.66, to: 4.34, hinge: [0.915, 0.775] },
    aileron: { from: 4.42, to: 7.9, hinge: [0.812, 0.775] },
  }],
  fins: [],
  canopies: [{
    kind: 'bubble',
    sections: [
      { x: 0.05, w: 0.04, sill: 0.465, top: 0.485, e: 2 }, { x: 0.2, w: 0.14, sill: 0.468, top: 0.555, e: 2 }, { x: 0.45, w: 0.225, sill: 0.47, top: 0.645, e: 2 }, { x: 0.75, w: 0.3, sill: 0.475, top: 0.72, e: 2 }, { x: 1.05, w: 0.36, sill: 0.475, top: 0.775, e: 2 }, { x: 1.4, w: 0.385, sill: 0.462, top: 0.803, e: 2 },
      { x: 1.7, w: 0.395, sill: 0.448, top: 0.794, e: 2 }, { x: 1.95, w: 0.393, sill: 0.432, top: 0.758, e: 2 }, { x: 2.15, w: 0.37, sill: 0.41, top: 0.7, e: 2 }, { x: 2.33, w: 0.3, sill: 0.388, top: 0.62, e: 2 }, { x: 2.5, w: 0.19, sill: 0.355, top: 0.505, e: 2 }, { x: 2.64, w: 0.06, sill: 0.325, top: 0.35, e: 2 },
    ],
    windscreen: { from: 2.15, to: 2.64 },
    hoops: [{ x: 1.03, width: 0.05 }, { x: 2.17, width: 0.045 }],
    rails: [{ angle: 0, from: 0.1, to: 2.6, width: 0.05 }, { angle: 90, from: 0.1, to: 2.15, width: 0.03 }],
    headrest: { x: 1.13, top: 0.7, w: 0.17 },
    eye: [1.5, 0, 0.64],
  }],
  propellers: [],
  cowlings: [],
  bits: [
    // The two 30 mm guns beside the engines.
    { kind: 'gun', from: [1.75, 1.35, -0.03], to: [2.16, 1.35, -0.03], r: 0.024 },     { kind: 'pitot', from: [-2.0, -7.55, 0.21], to: [-1.3, -7.55, 0.21], r: 0.014, single: true },
    { kind: 'light', from: [-2.75, 8.33, 0.27], to: [-2.86, 8.36, 0.27], r: 0.022 }, { kind: 'light', from: [-4.48, 0, -0.12], to: [-4.52, 0, -0.12], r: 0.02, single: true },
  ],
  wheels: [],
  panels: {
    lines: [
      // The joints of the outer wings.
      ...both(false, [1.86, 1.6], [-2.57, 1.6]), line('top', false, [1.86, 1.54], [1.05, 1.54], [1.0, 1.47], [0.9, 1.44], [0.78, 1.49], [0.74, 1.6]), ...both(false, [-0.7, 1.6], [-0.7, 1.43], [-0.9, 1.43], [-0.92, 1.6]),
      // Centre section.
      ...both(false, [2.77, 0.03], [2.62, 0.2], [2.45, 0.31], [2.3, 0.33]), ...both(false, [2.3, 0.34], [1.5, 0.33], [0.5, 0.31], [-0.6, 0.34], [-1.5, 0.42]), ...both(false, [2.12, 1.23], [1.6, 1.24], [0.6, 1.24], [-0.6, 1.2], [-1.5, 1.1]), line('top', false, [1.9, 0.4], [1.86, 0.8], [1.9, 1.2]), line('top', false, [0.5, 0.4], [0.5, 1.2]), line('top', false, [-0.6, 0.42], [-0.6, 1.17]),
      ...both(false, [-1.5, 0], [-1.5, 1.6]), ...both(true, [-2.1, 0], [-2.1, 1.6]), ...both(true, [-2.76, 0], [-2.76, 1.35]), ...both(true, [-3.5, 0], [-3.5, 0.66]), line('top', false, [-1.5, 0], [-4.4, 0]), ...both(false, [-0.7, 1.2], [-0.7, 1.43]), line('top', false, [0.05, 0], [-1.5, 0]),
      // Outer wings: plywood, few joints.
      ...both(false, [0.95, 1.62], [-2.7, 8.28]), ...both(false, [0.88, 1.62], [-2.68, 8.24]), ...both(false, [-0.93, 1.62], [-1.82, 4.38], [-3.13, 8.36]), ...both(false, [-1.84, 4.38], [-2.6, 4.38]), ...both(false, [-1.87, 3.14], [-2.28, 3.14]), ...both(false, [-2.22, 5.6], [-2.6, 5.6]), ...both(false, [-2.3, 4.86], [-2.38, 4.86]), ...both(false, [-3.01, 7.27], [-3.1, 7.27]),
      ...both(false, [1.05, 2.92], [0.3, 2.85]), ...both(false, [0.38, 4.0], [-0.33, 3.95]), ...both(false, [-0.4, 5.3], [-1.05, 5.25]), ...both(false, [-1.12, 6.5], [-1.7, 6.46]),
      line('side', false, [2.64, 0.34], [2.44, 0.27], [2.68, 0.13], [2.76, 0.02], [2.69, -0.09], [2.8, -0.15]),
      // Below: doors of the wheels and covers of the engines.
      line('bottom', false, [2.4, 0], [2.4, 0.25], [0.2, 0.25], [0.2, 0]), line('bottom', false, [1.3, 0.36], [1.3, 1.17]), line('bottom', false, [0.2, 0.36], [0.2, 1.17]), line('bottom', false, [-0.75, 0.25], [-0.75, 1.4], [-2.0, 1.2], [-2.0, 0.25], [-0.75, 0.25]),
    ],
    hatches: [
      ...(['top', 'bottom'] as const).flatMap((view) => [hatch(view, false, ...oval(-1.17, 3.15, 0.1)), hatch(view, false, [-2.04, 6.53], [-2.42, 7.19], [-2.36, 7.26], [-1.97, 6.59]), hatch(view, false, [-2.33, 7.32], [-2.5, 7.65], [-2.47, 7.67], [-2.3, 7.34])]),
      hatch('top', true, [-1.63, 1.14], [-1.63, 1.37], [-2.0, 1.37], [-2.0, 1.14]), hatch('top', false, ...oval(1.62, 0.74, 0.075, 0.09)), hatch('top', false, ...oval(1.42, 0.92, 0.09, 0.07)), hatch('top', true, [0.35, 0.6], [0.35, 1.0], [-0.45, 1.0], [-0.45, 0.6]), hatch('top', true, [1.2, 1.28], [1.2, 1.5], [0.2, 1.5], [0.2, 1.28]),
      // The braking parachute.
      hatch('bottom', false, [-2.76, 0], [-2.76, 0.16], [-3.47, 0.16], [-3.47, 0]), hatch('bottom', true, ...oval(0.75, 0.8, 0.16)), hatch('bottom', true, ...oval(-0.35, 0.8, 0.12)),
    ],
    grilles: [],
    fabric: [],
    // Steel sheet behind the nozzles, where the wing is of wood.
    metal: [{ view: 'top', points: [[-1.35, 0.48], [-1.35, 1.12], [-3.0, 1.0], [-3.3, 0.8], [-3.45, 0.45]] }],
    soot: [{ view: 'top', at: [-1.4, 0.8], length: 2.0, width: 0.5 }, { view: 'top', at: [2.05, 1.35], length: 0.8, width: 0.08 }, { view: 'bottom', at: [0.4, 0.8], length: 1.8, width: 0.22 }],
  },
  sources: [
    'Horten H.IX, three-view drawing (simplified, after the second prototype), Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Horten_H.IX_line_drawing.svg: outline, canopy, thickness, elevons',
    'Photos of the third prototype at the Smithsonian and of the copy in San Diego: intakes, humps and nozzles of the engines, https://commons.wikimedia.org/wiki/File:Horten_Ho_229_Smithsonian_front.jpg, https://commons.wikimedia.org/wiki/File:Horten_Ho_229_Smithsonian_rear.jpg, https://commons.wikimedia.org/wiki/File:Horten_Ho_229_V3_(27574666023).jpg',
    'Estimated from those photos, not measured: size and height of the nacelles, place of the nozzles, joints of the centre section, doors. Estimated: twist of the wing. No prototype carried guns: they are where the game has them',
  ],
};
