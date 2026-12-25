import type { Detail, P2, Panels, Rib, Station } from './format';

// The G-5/G-6: bulges over the breeches of its two 13 mm guns, armoured glass, short rudder and fixed tail wheel.
// The hub of the propeller is where the game has it; the pilot, 0.5 m further forward than in shapes.ts.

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
      at(-4.67, 0.36, 0.055, 0.49, 0.21), at(-4.3, 0.33, 0.085, 0.51, 0.13), at(-3.99, 0.31, 0.125, 0.56, 0.07), at(-3.65, 0.3, 0.158, 0.672, 0.0), at(-3.21, 0.27, 0.2, 0.702, -0.085),
      at(-2.71, 0.23, 0.236, 0.738, -0.18), at(-2.19, 0.18, 0.275, 0.773, -0.262), at(-1.69, 0.13, 0.31, 0.8, -0.338), at(-1.18, 0.09, 0.335, 0.828, -0.4), at(-0.67, 0.06, 0.355, 0.855, -0.455, { edge: true }),
      // The slanted bulkhead behind the pilot, up to the spine.
      at(-0.55, 0.05, 0.36, 0.71, -0.466, { eTop: 2.2 }), at(-0.42, 0.04, 0.363, 0.56, -0.476, { eTop: 2.5 }), at(-0.31, 0.03, 0.366, 0.43, -0.484, { eTop: 3, edge: true }),
      at(0, 0.02, 0.376, 0.43, -0.49, { eTop: 3 }), at(0.42, 0.01, 0.383, 0.435, -0.492, { eTop: 3, edge: true }), at(0.58, 0.01, 0.384, 0.535, -0.494, { eTop: 2.4 }), at(0.755, 0.01, 0.385, 0.628, -0.494, { eTop: 2.1, edge: true }),
      at(1.1, 0, 0.385, 0.62, -0.493, { eBottom: 2.4 }), at(1.55, 0, 0.383, 0.588, -0.484, { eBottom: 2.4 }), at(2, 0, 0.378, 0.548, -0.465, { eBottom: 2.4 }), at(2.45, 0, 0.363, 0.492, -0.434, { eBottom: 2.3 }),
      at(2.9, 0.01, 0.342, 0.423, -0.382, { eBottom: 2.1 }), at(3.09, 0.02, 0.328, 0.37, -0.342), at(3.15, 0.02, 0.322, 0.345, -0.315),
    ],
  },
  pods: [
    // Bulges over the breeches of the MG 131.
    { y: 0.225, stations: [at(1.0, 0.44, 0.02, 0.48, 0.41), at(1.05, 0.44, 0.08, 0.565, 0.32), at(1.13, 0.43, 0.125, 0.625, 0.25), at(1.26, 0.42, 0.145, 0.65, 0.215), at(1.4, 0.42, 0.14, 0.638, 0.22), at(1.52, 0.43, 0.108, 0.59, 0.27), at(1.6, 0.44, 0.06, 0.525, 0.35), at(1.64, 0.44, 0.015, 0.46, 0.42)] },
    // Intake of the supercharger, on the left only.
    { y: 0.455, single: true, intake: 0.32, stations: [at(1.22, 0.12, 0.03, 0.145, 0.09), at(1.35, 0.11, 0.058, 0.165, 0.045), at(1.5, 0.105, 0.08, 0.188, 0.018), at(1.68, 0.1, 0.092, 0.2, 0.0), at(1.83, 0.1, 0.092, 0.196, 0.005)] },
    // Oil cooler.
    { intake: 0.25, stations: [at(1.52, -0.44, 0.13, -0.4, -0.488), at(1.68, -0.45, 0.19, -0.4, -0.535, { eBottom: 2.6 }), at(1.9, -0.46, 0.232, -0.4, -0.57, { eBottom: 3 }), at(2.1, -0.46, 0.24, -0.4, -0.576, { eBottom: 3.2 }), at(2.3, -0.47, 0.235, -0.405, -0.562, { eBottom: 3.4 })] },
    // Radiators under the wing, with their outlet flaps.
    { y: 0.84, intake: 0.4, outlet: 0.3, stations: [at(-0.38, -0.42, 0.3, -0.37, -0.475, { eTop: 5, eBottom: 6 }), at(-0.02, -0.42, 0.31, -0.35, -0.53, { eTop: 5, eBottom: 6, edge: true }), at(0.2, -0.42, 0.315, -0.34, -0.53, { eTop: 5, eBottom: 6 }), at(0.47, -0.42, 0.315, -0.36, -0.52, { eTop: 5, eBottom: 6 })] },
    // Fairings over the exhausts.
    { y: 0.375, stations: [at(1.72, -0.095, 0.02, -0.08, -0.11), at(1.8, -0.095, 0.045, -0.075, -0.115), at(2.7, -0.095, 0.03, -0.075, -0.115), at(2.88, -0.095, 0.004, -0.085, -0.105)] },
  ],
  wings: [{
    ribs: [
      rib(0, 1.68, -0.55, -0.355, 0.3, 1.5), rib(0.4, 1.662, -0.52, -0.31, 0.298, 1.5), rib(0.52, 1.656, -0.452, -0.296, 0.295, 1.5), rib(1.2, 1.624, -0.334, -0.22, 0.268, 1.4), rib(1.8, 1.583, -0.221, -0.152, 0.243, 1.2),
      rib(2.4, 1.543, -0.116, -0.085, 0.217, 1), rib(3, 1.502, -0.01, -0.018, 0.19, 0.7), rib(3.6, 1.468, 0.1, 0.05, 0.162, 0.4), rib(4.2, 1.43, 0.212, 0.117, 0.135, 0.1), rib(4.4, 1.42, 0.25, 0.138, 0.124), rib(4.54, 1.397, 0.297, 0.15, 0.112),
      rib(4.64, 1.373, 0.362, 0.157, 0.1), rib(4.74, 1.324, 0.443, 0.163, 0.084), rib(4.8, 1.285, 0.52, 0.167, 0.072), rib(4.86, 1.226, 0.61, 0.169, 0.057), rib(4.91, 1.145, 0.71, 0.17, 0.042), rib(4.945, 1.05, 0.83, 0.171, 0.025), rib(4.96, 0.96, 0.92, 0.171, 0.01),
    ],
    camber: 0.02, camberAt: 0.35, fillet: 0.3,
    flap: { from: 0.5, to: 2.8, hinge: [0.74, 0.765] },
    aileron: { from: 2.82, to: 4.4, hinge: [0.793, 0.784] },
    controls: 'fabric',
  }],
  tailplane: {
    ribs: [
      rib(0, -3.94, -4.7, 0.795, 0.08), rib(0.08, -3.947, -4.73, 0.795, 0.08), rib(0.17, -3.96, -4.81, 0.795, 0.08), rib(0.275, -3.97, -4.91, 0.795, 0.079), rib(0.6, -4.015, -4.888, 0.795, 0.07), rib(0.93, -4.056, -4.862, 0.795, 0.06),
      rib(1.2, -4.09, -4.83, 0.795, 0.05), rib(1.34, -4.103, -4.812, 0.795, 0.045), rib(1.41, -4.13, -4.78, 0.795, 0.04), rib(1.46, -4.19, -4.7, 0.795, 0.032), rib(1.49, -4.27, -4.6, 0.795, 0.022), rib(1.5, -4.36, -4.48, 0.795, 0.01),
    ],
    camber: 0, elevator: { from: 0.06, to: 1.34, hinge: [0.78, 0.64] }, controls: 'fabric',
  },
  fins: [{
    outline: [
      [-3.65, 0.665], [-3.76, 0.695], [-3.83, 0.775], [-3.9, 0.88], [-4.1, 1.195], [-4.24, 1.41], [-4.3, 1.468], [-4.45, 1.506], [-4.6, 1.528], [-4.75, 1.512], [-4.9, 1.44], [-5.0, 1.355], [-5.08, 1.255], [-5.15, 1.13], [-5.21, 0.975],
      [-5.26, 0.8], [-5.295, 0.6], [-5.315, 0.43], [-5.255, 0.365], [-5.1, 0.305], [-4.9, 0.253], [-4.69, 0.208], [-4.66, 0.22], [-4.66, 0.46], [-4.0, 0.5], [-3.7, 0.6],
    ],
    hinge: [[-4.68, 0.2], [-4.68, 1.21], [-4.4, 1.44], [-4.3, 1.54]], thick: [0.095, 0.045], controls: 'fabric',
  }],
  canopies: [{
    kind: 'framed',
    sections: [
      { x: -0.66, w: 0.1, sill: 0.845, top: 0.858, e: 2.2 }, { x: -0.56, w: 0.2, sill: 0.73, top: 0.858, e: 2.6 }, { x: -0.44, w: 0.255, sill: 0.585, top: 0.858, e: 3.4 }, { x: -0.31, w: 0.275, sill: 0.43, top: 0.86, e: 4 },
      { x: 0.1, w: 0.277, sill: 0.43, top: 0.862, e: 4.2 }, { x: 0.42, w: 0.277, sill: 0.432, top: 0.86, e: 4.2 }, { x: 0.555, w: 0.25, sill: 0.51, top: 0.855, e: 4 }, { x: 0.745, w: 0.17, sill: 0.625, top: 0.64, e: 3.4 },
    ],
    windscreen: { from: 0.555, to: 0.745, flat: 0.13 },
    hoops: [{ x: -0.31, width: 0.045 }, { x: 0.04, width: 0.03 }, { x: 0.39, width: 0.05 }, { x: 0.555, width: 0.04 }],
    rails: [{ angle: 0, from: -0.31, to: 0.42, width: 0.06 }, { angle: 52, from: -0.31, to: 0.555, width: 0.035 }, { angle: 90, from: -0.64, to: -0.31, width: 0.03 }],
    headrest: { x: -0.24, top: 0.8, w: 0.15 },
    eye: [-0.06, 0, 0.72],
  }],
  propellers: [{
    engine: 0,
    spinner: [[0.39, 0], [0.387, 0.035], [0.36, 0.09], [0.31, 0.165], [0.25, 0.22], [0.15, 0.275], [0.05, 0.31], [-0.05, 0.332], [-0.1, 0.337]],
    // The broad blades of the VDM 9-12087.
    blade: [[0.2, 0.12, 56], [0.28, 0.185, 52], [0.4, 0.228, 44], [0.55, 0.236, 36], [0.7, 0.218, 30], [0.83, 0.18, 26], [0.93, 0.135, 23], [0.98, 0.09, 22], [1, 0.04, 22]],
    colour: '#23291f', tips: '#23291f',
  }],
  cowlings: [],
  bits: [
    { kind: 'exhaust', from: [2.72, 0.33, -0.165], to: [2.6, 0.415, -0.175], r: 0.04, more: 5, step: [-0.175, 0.005, 0] },
    { kind: 'gun', from: [3.5, 0, 0.02], to: [3.65, 0, 0.02], r: 0.022, single: true },
    { kind: 'gun', from: [1.85, 0.115, 0.5], to: [2.06, 0.115, 0.505], r: 0.022 },
    { kind: 'mast', from: [-0.6, 0, 0.84], to: [-0.595, 0, 1.31], r: 0.016, wide: 0.026, single: true },
    { kind: 'wire', from: [-0.595, 0, 1.31], to: [-4.31, 0, 1.485], r: 0.004, single: true }, { kind: 'wire', from: [-2.5, 0, 1.4], to: [-2.29, 0, 0.765], r: 0.004, single: true },
    { kind: 'pitot', from: [1.35, 4.44, 0.11], to: [1.8, 4.44, 0.11], r: 0.013, single: true },
    { kind: 'strut', from: [-4.18, 0, 0.12], to: [-4.33, 0, -0.06], r: 0.022, wide: 0.032, single: true },
    { kind: 'light', from: [1.15, 4.9, 0.17], to: [1.05, 4.94, 0.17], r: 0.02 }, { kind: 'light', from: [-5.29, 0, 0.44], to: [-5.32, 0, 0.44], r: 0.02, single: true },
    // Mass balances of the ailerons, and the step behind the left wing.
    { kind: 'strut', from: [0.42, 3.55, -0.02], to: [0.5, 3.55, -0.17], r: 0.007, wide: 0.012 }, { kind: 'step', from: [-0.62, 0.2, -0.42], to: [-0.72, 0.21, -0.52], r: 0.008, wide: 0.02, single: true },
  ],
  wheels: [{ at: [-4.36, 0, -0.09], radius: 0.143, width: 0.09 }],
  panels: {
    lines: [
      // Cowling.
      line('side', true, [2.89, -0.38], [2.89, 0.425]), line('side', true, [1.96, -0.06], [1.96, 0.55]), line('side', false, [3.09, -0.34], [3.09, 0.37]), line('side', false, [3.13, -0.33], [3.13, 0.35]),
      line('side', false, [3.09, -0.118], [2.9, -0.118], [2.9, -0.06], [1.42, -0.06]), line('side', false, [2.92, -0.22], [1.5, -0.22]), line('side', true, [2.45, -0.22], [2.45, -0.435]), line('side', false, [1.63, -0.1], [1.63, -0.49]), line('side', true, [2.93, -0.22], [2.93, -0.38]),
      // Cockpit and rear fuselage: joints of the nine rings, and the stringers between them.
      line('side', true, [1.05, 0.425], [-0.31, 0.425]), line('side', true, [0.605, 0.42], [0.605, 0.19]), line('side', false, [0.76, 0.43], [0.76, 0.63]), line('side', false, [1.26, 0.22], [1.26, 0.15]),
      ...([[-0.305, 0.43, -0.48], [-0.68, 0.85, -0.45], [-1.19, 0.83, -0.4], [-1.7, 0.8, -0.34], [-2.2, 0.77, -0.26], [-2.71, 0.74, -0.18], [-3.22, 0.7, -0.09], [-3.65, 0.67, 0]] as const).map(([x, a, b]) => line('side', true, [x, a], [x, b])),
      line('side', true, [-0.35, 0.45], [-3.98, 0.45]), line('side', true, [-0.65, 0.735], [-2.2, 0.685], [-3.62, 0.59]), line('side', true, [0.2, 0.06], [-1.2, 0.11], [-2.2, 0.18], [-3.64, 0.3]), line('side', true, [-0.67, -0.29], [-1.7, -0.19], [-3.2, 0.04], [-3.98, 0.15]),
      // Tail.
      line('side', true, [-3.71, 0.655], [-3.8, 0.58], [-3.9, 0.535], [-4.05, 0.515], [-4.68, 0.495]), line('side', true, [-3.98, 0.52], [-3.98, 0.08]), line('side', true, [-4.13, 1.21], [-4.66, 1.21]), line('side', true, [-4.01, 0.85], [-4.67, 0.85]), line('side', true, [-4.01, 0.74], [-4.67, 0.74]),
      line('side', true, [-4.34, 0.72], [-4.34, 0.17]), line('side', true, [-3.9, 0.86], [-4.09, 1.16]),
      // Fuselage from above and below.
      ...both(true, [2.89, 0], [2.89, 0.35]), line('top', true, [1.97, 0], [1.97, 0.38]), line('top', true, [2.89, 0], [1.28, 0]), ...[-0.68, -1.19, -1.7, -2.2, -2.71, -3.22, -3.65].flatMap((x) => both(true, [x, 0], [x, 0.37 + x * 0.055])), line('top', true, [-0.68, 0], [-3.6, 0]),
      line('top', true, [-0.68, 0.18], [-3.6, 0.07]), line('bottom', true, [-0.68, 0.2], [-3.6, 0.07]), line('bottom', false, [1.55, 0], [1.55, 0.36]),
      // Wing: slat, spar, ribs, joint with the fuselage.
      ...both(false, [1.525, 2.41], [1.32, 2.41], [1.275, 4.4], [1.42, 4.4]), ...both(true, [1.375, 0.5], [1.32, 2.4]), ...both(false, [1.66, 0.5], [-0.45, 0.5]), ...both(true, [1.66, 0.435], [-0.48, 0.45]),
      ...both(true, [0.84, 0.5], [0.83, 4.9]), ...both(true, [1.08, 1.75], [1.09, 4.85]), ...both(true, [0.56, 1.75], [0.565, 4.8]),
      ...([[0.72, 1.65, 0.12], [0.91, 1.64, 0.14], [1.01, 1.63, 0.15], [1.11, 1.62, 0.17], [1.4, 1.6, 0.14], [1.75, 1.58, 0.19], [2.55, 1.32, 0.3], [2.85, 1.31, 0.29], [3.12, 1.3, 0.33], [3.38, 1.3, 0.36], [3.63, 1.29, 0.4], [3.88, 1.28, 0.44], [4.13, 1.28, 0.48], [4.39, 1.275, 0.5]] as const).flatMap(([y, a, b]) => both(true, [a, y], [b, y])),
      ...both(true, [1.34, 4.65], [0.4, 4.65]), ...both(false, [0.18, 1.2], [-0.33, 1.2]), ...[1.6, 2.03, 2.45].flatMap((y) => both(true, [0.17 + (y - 1.6) * 0.14, y], [-0.23 + (y - 1.6) * 0.17, y + 0.03])),
      // Tailplane.
      ...[0.25, 0.5, 0.75, 1.0, 1.26].flatMap((y) => both(true, [-3.98 - y * 0.1, y], [-4.56, y])), ...both(false, [-4.24, 1.48], [-4.56, 1.27]),
    ],
    hatches: [
      // Radio, oxygen and jacking points, filler caps, first-aid.
      hatch('side', true, [-2.27, 0.35], [-2.65, 0.35], [-2.65, 0.02], [-2.27, 0.02]), hatch('side', true, [-3.72, 0.35], [-3.95, 0.35], [-3.95, 0.22], [-3.72, 0.22]), hatch('side', false, ...oval(-0.91, -0.1, 0.065)), hatch('side', false, ...oval(-1.43, 0.77, 0.06, 0.03)),
      hatch('side', false, ...oval(3, 0.23, 0.055)), hatch('side', false, [3.06, 0.03], [3.06, -0.04], [2.99, -0.005]), hatch('side', false, [2.69, 0.04], [2.69, -0.03], [2.62, 0.005]), hatch('side', false, [-0.52, 0.62], [-0.64, 0.68], [-0.64, 0.65], [-0.52, 0.59]),
      hatch('top', false, ...oval(0.93, 1.19, 0.048)), hatch('top', false, ...oval(0.62, 1.02, 0.058)), hatch('top', false, ...oval(1.23, 0.81, 0.07)), hatch('top', false, ...oval(0.77, 0.435, 0.075, 0.04)), hatch('top', true, [0.87, 0.375], [0.87, 0.5], [0.64, 0.5], [0.73, 0.375]),
      // Slight bulges above the wheels.
      hatch('top', false, [1.42, 1.27], [1.36, 1.3], [1.1, 1.28], [1.11, 1.23], [1.2, 1.17], [1.3, 1.155], [1.39, 1.2]),
      // The guns: troughs in the cowling.
      hatch('top', false, [2.56, 0.115], [2.35, 0.145], [2, 0.17], [1.88, 0.165], [1.85, 0.12], [1.88, 0.07], [2, 0.06], [2.35, 0.085]),
      // Wheels and legs, shut in.
      hatch('bottom', false, ...oval(1.2, 1.5, 0.32)), hatch('bottom', false, [1.3, 0.5], [1.3, 1.25], [1.1, 1.25], [1.1, 0.5]), hatch('bottom', true, [0.75, 0.05], [0.75, 0.3], [0.2, 0.3], [0.2, 0.05]), hatch('bottom', true, [-1.3, 0.03], [-1.3, 0.16], [-1.6, 0.16], [-1.6, 0.03]),
      ...[2.0, 2.9, 3.6].map((y) => hatch('bottom', true, [0.95, y], [0.95, y + 0.16], [0.72, y + 0.16], [0.72, y])),
    ],
    grilles: [{ view: 'side', at: [3.0, -0.27], size: [0.03, 0.06], slots: 2 }],
    fabric: [
      ...(['top', 'bottom'] as const).flatMap((view) => [{ view, points: [[0.29, 2.84], [0.5, 4.38], [0.25, 4.38], [-0.03, 2.84]] as P2[], gap: 0.32 }, { view, points: [[-4.57, 0.1], [-4.57, 1.33], [-4.81, 1.33], [-4.9, 0.3], [-4.72, 0.1]] as P2[], gap: 0.25 }]),
      { view: 'side', points: [[-4.69, 0.22], [-4.69, 1.2], [-4.5, 1.45], [-4.75, 1.5], [-5.05, 1.29], [-5.2, 1], [-5.3, 0.5], [-5.2, 0.35]], gap: 0.17 },
    ],
    metal: [{ view: 'side', points: [[2.85, -0.1], [1.75, -0.1], [1.75, -0.215], [2.85, -0.215]] }],
    soot: [{ view: 'side', at: [2.55, -0.17], length: 2.6, width: 0.22 }, { view: 'side', at: [1.8, -0.17], length: 2.8, width: 0.28 }, { view: 'bottom', at: [1.55, 0.1], length: 2.5, width: 0.16 }, { view: 'top', at: [2.05, 0.115], length: 0.9, width: 0.07 }],
  },
  sources: [
    'Bf 109 G-5, three-view drawing, Wikimedia Commons, https://commons.wikimedia.org/wiki/File:Messerschmitt_Bf_109_G-5_3-seiten_neu.jpg (its wing is 5 % too long for its fuselage: each was scaled to the published size)',
    'Span 9.92 m and length 8.95 m: specs.ts. Span of the tailplane 3.0 m',
    'Estimated: camber and twist of the wing, pitch of the blades, hatches below the wing and the fuselage',
  ],
};
