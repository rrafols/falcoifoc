import type { Detail, P2, P3, Rib, Station } from './format';

// The B of the Legion Condor: stepped windscreen, short glazed nose, elliptical wing with its two notches beside the fuselage.
// Measured on the drawing with a grid of 0.1 m; the propellers are where the game has them.

/** x, height of the widest point, half-width, height of the top and of the bottom. */
const at = (x: number, z: number, w: number, top: number, bottom: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - bottom, eTop: 2.1, eBottom: 2.1, ...more });
const round = { eTop: 2, eBottom: 2 };
/** y, leading and trailing edge, height of the middle of the section (camber lifts it above the chord line), thickness in metres. */
const rib = (y: number, lead: number, trail: number, z: number, t: number, camber = 0.03): Rib => ({ y, lead, chord: lead - trail, z: z - camber * (lead - trail), thick: t / (lead - trail) });
/** The metal frame of a glazed part: rings at some stations, and bars along at some angles (90 = top). Only the left; it is mirrored. */
const cage = (s: Station[], rings: number[], bars: number[], r = 0.014): Detail['bits'] => {
  const on = (k: Station, degrees: number): P3 => {
    const a = (degrees * Math.PI) / 180, e = 2 / ((degrees > 0 ? k.eTop : k.eBottom) ?? 2);
    return [k.x, Math.max(0.001, k.w * Math.abs(Math.cos(a)) ** e), k.z + (degrees > 0 ? k.top : -k.bottom) * Math.abs(Math.sin(a)) ** e];
  };
  const bar = (from: P3, to: P3): Detail['bits'][number] => ({ kind: 'strut', from, to, r, finish: 'paint' });
  return [...rings.flatMap((i) => Array.from({ length: 10 }, (_, j) => bar(on(s[i], j * 18 - 90), on(s[i], j * 18 - 72)))), ...bars.flatMap((a) => s.slice(1).map((k, i) => bar(on(s[i], a), on(k, a))))];
};
const nose: Station[] = [
  at(4.62, -0.04, 0.745, 0.69, -0.76, round), at(5.0, -0.05, 0.68, 0.6, -0.69, round), at(5.3, -0.06, 0.62, 0.515, -0.61, round), at(5.6, -0.07, 0.535, 0.42, -0.52, round), at(5.78, -0.07, 0.455, 0.34, -0.46, round), at(5.9, -0.07, 0.35, 0.24, -0.37, round), at(5.98, -0.07, 0.21, 0.12, -0.25, round), at(6.01, -0.07, 0.03, -0.04, -0.1, round),
];
const E = 2.55;

export const detail: Detail | null = {
  hull: {
    stations: [
      at(-11.5, 0.26, 0.02, 0.3, 0.22, round), at(-11.2, 0.25, 0.09, 0.38, 0.14), at(-10.7, 0.23, 0.18, 0.48, 0.01), at(-10.1, 0.21, 0.29, 0.57, -0.13), at(-9.5, 0.2, 0.39, 0.66, -0.24), at(-9.0, 0.19, 0.46, 0.735, -0.31), at(-8.5, 0.18, 0.51, 0.81, -0.355), at(-7.5, 0.16, 0.585, 0.94, -0.44), at(-6.5, 0.14, 0.645, 1.045, -0.54),
      at(-5.5, 0.13, 0.69, 1.125, -0.635), at(-4.5, 0.12, 0.74, 1.195, -0.71), at(-3.5, 0.1, 0.79, 1.235, -0.77), at(-2.5, 0.08, 0.83, 1.255, -0.82), at(-1.5, 0.06, 0.86, 1.26, -0.86), at(-0.3, 0.04, 0.875, 1.26, -0.885), at(1.0, 0.02, 0.875, 1.255, -0.895), at(1.83, 0.01, 0.87, 1.25, -0.9, { edge: true }),
      // Lower under the glass of the cockpit.
      at(1.92, 0.01, 0.87, 0.9, -0.9), at(2.6, 0, 0.862, 0.9, -0.895), at(3.02, -0.01, 0.855, 0.89, -0.885), at(3.5, -0.02, 0.84, 0.845, -0.87), at(4.0, -0.03, 0.81, 0.79, -0.835), at(4.6, -0.04, 0.75, 0.695, -0.765, round),
    ],
  },
  pods: [
    { stations: nose, finish: 'glass' },
    { stations: [at(4.5, -0.04, 0.7, 0.62, -0.7, round), at(4.66, -0.04, 0.66, 0.58, -0.67, round)], finish: 'black' },
    // The bath of the bomb aimer below the nose.
    { stations: [at(4.4, -0.62, 0.05, -0.56, -0.7, round), at(4.52, -0.6, 0.24, -0.5, -0.88, { eTop: 3, eBottom: 3 }), at(4.9, -0.6, 0.27, -0.5, -0.955, { eTop: 3, eBottom: 3 }), at(5.35, -0.55, 0.22, -0.45, -0.86, { eTop: 3, eBottom: 3 }), at(5.47, -0.52, 0.1, -0.46, -0.65, round)] },
    // Engines, and the bays of the wheels behind them.
    { y: E, stations: [
      at(-2.15, -0.28, 0.04, -0.23, -0.33, round), at(-1.6, -0.32, 0.2, -0.12, -0.52, round), at(-0.8, -0.35, 0.37, 0.0, -0.72, round), at(0.2, -0.38, 0.5, 0.1, -0.88), at(1.2, -0.38, 0.56, 0.2, -0.99), at(2.0, -0.37, 0.58, 0.28, -1.0), at(2.9, -0.35, 0.57, 0.3, -0.9),
      at(3.5, -0.34, 0.545, 0.255, -0.855), at(4.0, -0.34, 0.49, 0.17, -0.79), at(4.35, -0.345, 0.41, 0.06, -0.715), at(4.55, -0.35, 0.335, -0.02, -0.66), at(4.6, -0.35, 0.31, -0.045, -0.645),
    ] },
    // Radiators.
    { y: E, stations: [at(1.75, -0.85, 0.36, -0.7, -1.05, { eBottom: 3.5 }), at(1.95, -0.85, 0.44, -0.7, -1.13, { eBottom: 3.5 }), at(2.4, -0.84, 0.47, -0.65, -1.165, { eBottom: 3.5 }), at(2.75, -0.82, 0.47, -0.6, -1.14, { eBottom: 3.5 }), at(2.93, -0.8, 0.45, -0.6, -1.08, { eBottom: 3 })], intake: 0.2, outlet: 0.12 },
  ],
  wings: [{
    ribs: [
      rib(0, 2.77, -2.6, -0.2, 0.95, 0.02), rib(0.8, 2.77, -2.62, -0.2, 0.95, 0.02), rib(0.93, 2.77, -2.3, -0.17, 0.94, 0.02), rib(1.05, 2.77, -1.95, -0.14, 0.93, 0.02), rib(1.2, 2.77, -1.68, -0.13, 0.92, 0.02), rib(1.5, 2.77, -1.65, -0.13, 0.91, 0.02), rib(2.0, 2.775, -1.84, -0.13, 0.9, 0.02), rib(2.5, 2.775, -1.98, -0.13, 0.89, 0.02), rib(3.0, 2.77, -2.03, -0.13, 0.87, 0.02), rib(3.5, 2.75, -2.01, -0.125, 0.83, 0.02),
      rib(4.0, 2.64, -1.985, -0.09, 0.78, 0.02), rib(5.0, 2.43, -1.96, 0.02, 0.69, 0.02), rib(6.0, 2.18, -1.945, 0.15, 0.62, 0.02), rib(7.0, 1.92, -1.88, 0.27, 0.54, 0.02), rib(8.0, 1.625, -1.775, 0.395, 0.455, 0.02), rib(9.0, 1.295, -1.615, 0.52, 0.37, 0.02), rib(9.5, 1.105, -1.545, 0.585, 0.33, 0.02), rib(10.0, 0.895, -1.44, 0.65, 0.29, 0.02),
      rib(10.4, 0.7, -1.33, 0.7, 0.245, 0.02), rib(10.7, 0.54, -1.21, 0.735, 0.205, 0.02), rib(10.9, 0.41, -1.1, 0.76, 0.17, 0.02), rib(11.05, 0.28, -0.99, 0.775, 0.135, 0.02), rib(11.17, 0.13, -0.86, 0.79, 0.095, 0.02), rib(11.25, -0.04, -0.7, 0.8, 0.055, 0.02), rib(11.3, -0.3, -0.45, 0.805, 0.01, 0.02),
    ],
    camber: 0.02, camberAt: 0.35, fillet: 0.12,
    flap: { from: 1.22, to: 5.22, hinge: [0.855, 0.79] }, aileron: { from: 5.28, to: 10.85, hinge: [0.795, 0.7] },
    controls: 'fabric',
  }],
  tailplane: {
    ribs: [
      rib(0, -8.24, -10.95, 0.2, 0.33, 0), rib(0.2, -8.24, -11.0, 0.2, 0.33, 0), rib(0.4, -8.24, -11.07, 0.2, 0.32, 0), rib(1.0, -8.27, -11.01, 0.2, 0.295, 0), rib(1.5, -8.305, -10.94, 0.2, 0.27, 0), rib(2.0, -8.385, -10.88, 0.2, 0.24, 0), rib(2.5, -8.51, -10.81, 0.2, 0.2, 0), rib(3.0, -8.665, -10.69, 0.2, 0.16, 0), rib(3.3, -8.8, -10.59, 0.2, 0.135, 0),
      rib(3.55, -8.97, -10.46, 0.2, 0.105, 0), rib(3.75, -9.15, -10.31, 0.2, 0.08, 0), rib(3.9, -9.37, -10.12, 0.2, 0.05, 0), rib(3.98, -9.6, -9.9, 0.2, 0.02, 0),
    ],
    elevator: { from: 0.42, to: 3.85, hinge: [0.655, 0.63] }, controls: 'fabric',
  },
  fins: [{
    outline: [
      [-8.7, 0.78], [-8.78, 1.0], [-8.88, 1.4], [-9.0, 1.8], [-9.15, 2.2], [-9.32, 2.5], [-9.52, 2.74], [-9.75, 2.92], [-10.0, 3.02], [-10.25, 3.05], [-10.48, 3.0], [-10.68, 2.86], [-10.85, 2.6], [-11.0, 2.22], [-11.12, 1.75], [-11.22, 1.3], [-11.28, 0.95], [-11.25, 0.85],
      [-11.12, 0.76], [-10.9, 0.64], [-10.7, 0.56], [-10.25, 0.52], [-9.0, 0.6],
    ],
    hinge: [[-10.25, 0.4], [-10.25, 3.1]], thick: [0.22, 0.12], controls: 'fabric',
  }],
  canopies: [
    {
      kind: 'framed',
      sections: [{ x: 1.86, w: 0.53, sill: 0.9, top: 1.25, e: 2.8 }, { x: 2.45, w: 0.52, sill: 0.9, top: 1.235, e: 2.8 }, { x: 2.62, w: 0.5, sill: 0.89, top: 1.18, e: 2.8 }, { x: 2.98, w: 0.3, sill: 0.88, top: 0.9, e: 2.5 }],
      windscreen: { from: 2.55, to: 2.98, flat: 0.2 },
      hoops: [{ x: 1.88, width: 0.05 }, { x: 2.18, width: 0.04 }, { x: 2.5, width: 0.045 }], rails: [{ angle: 0, from: 1.86, to: 2.98, width: 0.045 }, { angle: 55, from: 1.86, to: 2.55, width: 0.04 }, { angle: 90, from: 1.86, to: 2.55, width: 0.04 }],
      eye: [2.22, 0, 1.03],
    },
    // The gunner on the back, in the open.
    {
      kind: 'open',
      sections: [{ x: -1.75, w: 0.4, sill: 1.12, top: 1.13 }, { x: -0.62, w: 0.42, sill: 1.12, top: 1.13 }, { x: -0.6, w: 0.42, sill: 1.12, top: 1.35 }, { x: -0.32, w: 0.34, sill: 1.16, top: 1.36 }, { x: -0.02, w: 0.2, sill: 1.2, top: 1.24 }],
      windscreen: { from: -0.6, to: -0.02 }, hoops: [{ x: -0.6, width: 0.03 }, { x: -0.32, width: 0.02 }], rails: [{ angle: 0, from: -0.6, to: -0.02, width: 0.03 }], eye: [-1.05, 0, 1.33],
    },
  ],
  propellers: [0, 1].map((engine) => ({
    engine,
    spinner: [[0.42, 0], [0.4, 0.06], [0.33, 0.13], [0.2, 0.21], [0.05, 0.265], [-0.08, 0.292], [-0.15, 0.3]] as P2[],
    blade: [[0.17, 0.12, 50], [0.26, 0.15, 45], [0.4, 0.22, 37], [0.55, 0.245, 31], [0.7, 0.225, 26], [0.85, 0.165, 22], [0.95, 0.095, 19], [1, 0.03, 18]] as P3[],
    colour: '#2f3a30',
  })),
  cowlings: [],
  bits: [
    ...cage(nose, [0, 1, 3], [-62, -36, -12, 12, 36, 62], 0.02),
    { kind: 'gun', from: [5.85, 0, -0.1], to: [6.5, 0, -0.2], r: 0.022, single: true }, { kind: 'mast', from: [5.0, 0, 0.58], to: [5.0, 0, 0.82], r: 0.012, single: true }, { kind: 'strut', from: [5.17, 0, 0.83], to: [4.9, 0, 0.83], r: 0.012, single: true },
    { kind: 'gun', from: [-1.3, 0, 1.36], to: [-1.98, 0, 1.68], r: 0.022, single: true },
    // The rail of the retracted "dustbin" and its gun.
    { kind: 'strut', from: [-1.0, 0.3, -0.88], to: [-3.3, 0.3, -0.83], r: 0.02, wide: 0.04, finish: 'paint' }, { kind: 'gun', from: [-1.6, 0, -0.9], to: [-2.3, 0, -0.98], r: 0.022, single: true },
    // Exhausts, six on each side of each engine.
    ...[-1, 1].map((k) => ({ kind: 'exhaust' as const, from: [4.12, E + k * 0.43, -0.62] as P3, to: [4.02, E + k * 0.5, -0.66] as P3, r: 0.036, more: 5, step: [-0.17, k * 0.012, -0.008] as P3 })),
    { kind: 'mast', from: [1.76, 0.42, 1.12], to: [1.74, 0.42, 2.03], r: 0.02, wide: 0.05, single: true }, { kind: 'wire', from: [1.74, 0.42, 2.02], to: [-10.2, 0, 3.05], r: 0.005, single: true },
    { kind: 'pitot', from: [1.1, 9.4, 0.55], to: [1.6, 9.4, 0.52], r: 0.016, single: true }, { kind: 'strut', from: [-9.6, 0, -0.2], to: [-9.8, 0, -0.55], r: 0.035, wide: 0.06, finish: 'metal', single: true },
  ],
  wheels: [{ at: [-9.82, 0, -0.55], radius: 0.23, width: 0.16 }],
  panels: {
    lines: [
      ...[4.2, 3.2, 1.8, 0.85, -0.3, -1.6, -2.2, -3.95, -5.05, -6.85, -8.55].flatMap((x) => (['side', 'top', 'bottom'] as const).map((view) => ({ view, points: (view === 'side' ? [[x, -0.9], [x, 1.27]] : [[x, 0], [x, 0.9]]) as P2[], rivets: true }))),
      { view: 'side', points: [[3.2, 0.93], [0.2, 0.96], [-3.0, 0.96], [-5.5, 0.84], [-8.5, 0.6]], rivets: true }, { view: 'side', points: [[4.5, 0.32], [-1.6, 0.4], [-8.5, 0.35]], rivets: true }, { view: 'side', points: [[-1.8, -0.5], [-5.5, -0.32], [-9.0, -0.05]], rivets: true },
      { view: 'top', points: [[1.8, 0.35], [-3.0, 0.34], [-8.5, 0.2]], rivets: true }, { view: 'bottom', points: [[4.2, 0], [-8.5, 0]], rivets: true }, { view: 'side', points: [[-8.95, 1.7], [-10.25, 1.7]], rivets: true }, { view: 'side', points: [[-8.8, 1.2], [-10.25, 1.2]], rivets: true },
      ...(['top', 'bottom'] as const).flatMap((view) => [
        { view, points: [[2.17, 0.9], [2.17, 3.1], [0.45, 10.35]] as P2[], rivets: true }, { view, points: [[0.2, 0.9], [0.15, 3.1], [-0.38, 10.35]] as P2[], rivets: true }, { view, points: [[0.6, 10.35], [-0.85, 10.35]] as P2[], rivets: true },
        ...[1.25, 1.75, 3.1, 4.0, 5.0, 6.15, 7.25, 8.3, 9.4].map((y) => ({ view, points: [[2.7 - Math.max(0, y - 3.2) * 0.26, y], [-1.02 + Math.max(0, y - 6) * 0.06, y]] as P2[], rivets: true })), ...[4.0, 3.5, 2.95, 2.2].map((x) => ({ view, points: [[x, E - 0.56], [x, E + 0.56]] as P2[], rivets: true })),
        ...Array.from({ length: 10 }, (_, k) => ({ view, points: [[-8.4 - (k / 9) ** 2 * 0.6, 0.55 + k * 0.33], [-10.0, 0.55 + k * 0.33]] as P2[], rivets: true })),
      ]),
    ],
    hatches: [
      // Windows of the fuselage.
      ...[1.45, 0.62, -1.65, -2.4].map((x) => ({ view: 'side' as const, points: [[x, 0.75], [x - 0.45, 0.75], [x - 0.45, 0.38], [x, 0.38]] as P2[] })),
      // Cooler in the leading edge, and the landing light.
      { view: 'top', points: [[2.65, 1.0], [2.28, 1.0], [2.28, 1.78], [2.65, 1.78]] }, { view: 'top', points: [[2.4, 3.85], [2.05, 3.78], [2.0, 4.55], [2.3, 4.65]] }, { view: 'top', points: [[1.0, 0], [1.0, 0.55], [0.45, 0.55], [0.45, 0]] }, { view: 'top', points: [[0.4, 0], [0.4, 0.55], [-0.02, 0.55], [-0.02, 0]] },
      // Bomb bay in eight cells, and the doors of the wheels.
      ...[0.95, 0.35, -0.25].map((x) => ({ view: 'bottom' as const, points: [[x, 0.05], [x, 0.55], [x - 0.55, 0.55], [x - 0.55, 0.05]] as P2[] })), { view: 'bottom', points: [[1.7, E - 0.42], [1.7, E + 0.42], [-0.6, E + 0.3], [-0.6, E - 0.3]] }, { view: 'side', points: [[-4.2, 0.7], [-4.9, 0.7], [-4.9, -0.35], [-4.2, -0.35]] },
    ],
    grilles: [{ view: 'top', at: [2.35, 1.05], size: [0.25, 0.65], slots: 5 }, { view: 'top', at: [3.0, E - 0.3], size: [0.3, 0.14], slots: 4 }],
    fabric: [
      ...(['top', 'bottom'] as const).flatMap((view) => [{ view, points: [[-1.03, 5.3], [-0.6, 10.7], [-1.2, 10.6], [-1.93, 5.3]] as P2[], gap: 0.35 }, { view, points: [[-10.1, 0.45], [-10.1, 3.8], [-10.6, 3.2], [-10.95, 1.2]] as P2[], gap: 0.33 }]),
      { view: 'side', points: [[-10.27, 0.6], [-10.27, 3.0], [-10.7, 2.8], [-11.05, 2.0], [-11.25, 0.95]], gap: 0.32 },
    ],
    soot: [{ view: 'side', at: [4.0, -0.68], length: 2.6, width: 0.25 }, { view: 'top', at: [3.2, E + 0.55], length: 4.0, width: 0.25 }, { view: 'top', at: [3.2, E - 0.55], length: 4.0, width: 0.25 }, { view: 'bottom', at: [2.8, E], length: 4.0, width: 0.6 }],
  },
  sources: [
    'Three-view drawing of the He 111 B-1, airwar.ru (Ugolok neba), http://www.airwar.ru/enc/bww2/he111.html',
    'Span 22.6 m and length 17.5 m: specs.ts',
    'Estimated: section of the wing, pitch of the blades, bomb bay, ribs of the control surfaces',
  ],
};
