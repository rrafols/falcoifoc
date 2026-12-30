import type { Detail, P2, P3, Rib, Station } from './format';

// The SB-2 with M-100 engines behind flat radiators, as flown in Spain ("Katiuska").
// Measured on the drawing with a grid of 0.1 m; the propellers are where the game has them.

/** x, height of the widest point, half-width, height of the top and of the bottom. */
const at = (x: number, z: number, w: number, top: number, bottom: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - bottom, eTop: 2.2, eBottom: 2.4, ...more });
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
/** The glazed nose of the gunner and bomb aimer. */
const nose: Station[] = [
  at(3.86, -0.4, 0.52, 0.17, -1.0, round), at(4.02, -0.4, 0.5, 0.12, -0.97, round), at(4.18, -0.4, 0.44, 0.03, -0.9, round), at(4.3, -0.4, 0.36, -0.07, -0.79, round), at(4.39, -0.4, 0.25, -0.18, -0.65, round), at(4.44, -0.4, 0.13, -0.29, -0.52, round), at(4.455, -0.4, 0.02, -0.38, -0.42, round),
];
const E = 2.55;

export const detail: Detail | null = {
  hull: {
    stations: [
      at(-6.5, 0.13, 0.03, 0.36, -0.37), at(-6.0, 0.08, 0.12, 0.37, -0.43), at(-5.5, 0.04, 0.24, 0.38, -0.5), at(-5.0, 0, 0.32, 0.395, -0.57), at(-4.5, -0.03, 0.365, 0.415, -0.63), at(-4.0, -0.06, 0.41, 0.44, -0.7), at(-3.5, -0.1, 0.45, 0.465, -0.76),
      at(-3.0, -0.13, 0.485, 0.49, -0.83), at(-2.68, -0.15, 0.505, 0.505, -0.86, { edge: true }),
      // Lower under the glass of the gunner.
      at(-2.6, -0.15, 0.51, 0.3, -0.87), at(-1.72, -0.2, 0.55, 0.3, -0.96), at(-1.62, -0.2, 0.55, 0.56, -0.97, { edge: true }),
      at(-1.0, -0.24, 0.57, 0.585, -1.01), at(0, -0.28, 0.58, 0.59, -1.055), at(1.0, -0.3, 0.585, 0.59, -1.05), at(1.55, -0.32, 0.585, 0.585, -1.05, { edge: true }), at(1.63, -0.32, 0.585, 0.33, -1.05), at(2.4, -0.35, 0.575, 0.33, -1.05), at(2.75, -0.37, 0.565, 0.33, -1.045),
      at(3.1, -0.38, 0.555, 0.285, -1.03), at(3.5, -0.39, 0.54, 0.225, -1.02), at(3.84, -0.4, 0.52, 0.172, -1.0, round),
    ],
  },
  pods: [
    { stations: nose, finish: 'glass' },
    // Dark bulkhead and seat behind the glass.
    { stations: [at(3.8, -0.4, 0.46, 0.1, -0.94, round), at(3.88, -0.4, 0.44, 0.07, -0.92, round)], finish: 'black' },
    // Nacelles: the radiator is an oval in front; behind, the bay of the wheel.
    { y: E, stations: [
      at(-0.42, -0.4, 0.04, -0.34, -0.46, round), at(-0.2, -0.42, 0.17, -0.22, -0.62, round), at(0.1, -0.44, 0.27, -0.12, -0.75, round), at(0.5, -0.43, 0.35, 0.0, -0.86), at(1.0, -0.4, 0.42, 0.08, -0.92), at(1.6, -0.36, 0.465, 0.2, -0.95), at(2.2, -0.32, 0.485, 0.33, -0.955),
      at(2.8, -0.28, 0.49, 0.385, -0.945), at(3.1, -0.27, 0.488, 0.39, -0.935), at(3.28, -0.27, 0.465, 0.37, -0.91), at(3.37, -0.27, 0.425, 0.325, -0.865), at(3.41, -0.27, 0.385, 0.285, -0.825),
    ], intake: 0.16 },
    // Outlets of the radiator on the sides.
    { y: E + 0.47, stations: [at(1.55, -0.62, 0.015, -0.56, -0.68, round), at(1.7, -0.62, 0.05, -0.52, -0.72, round), at(1.9, -0.62, 0.015, -0.56, -0.68, round)] },
  ],
  wings: [{
    ribs: [
      rib(0, 2.35, -2.0, -0.14, 0.6), rib(0.5, 2.35, -2.0, -0.14, 0.6), rib(0.62, 2.35, -1.95, -0.14, 0.6), rib(0.8, 2.35, -1.83, -0.135, 0.6), rib(1.0, 2.35, -1.62, -0.13, 0.6), rib(1.25, 2.35, -1.45, -0.125, 0.59), rib(1.5, 2.35, -1.375, -0.12, 0.585), rib(2.0, 2.35, -1.31, -0.115, 0.575), rib(3.0, 2.34, -1.12, -0.1, 0.55), rib(3.4, 2.32, -1.05, -0.09, 0.53),
      rib(4.0, 2.27, -0.925, -0.065, 0.5), rib(5.0, 2.19, -0.735, -0.015, 0.45), rib(6.0, 2.11, -0.535, 0.07, 0.385), rib(7.0, 2.02, -0.345, 0.15, 0.32), rib(8.0, 1.96, -0.13, 0.225, 0.26), rib(8.7, 1.91, 0.01, 0.275, 0.215), rib(9.1, 1.87, 0.1, 0.305, 0.185), rib(9.4, 1.815, 0.21, 0.325, 0.16),
      rib(9.6, 1.76, 0.31, 0.34, 0.14), rib(9.78, 1.68, 0.45, 0.35, 0.115), rib(9.92, 1.58, 0.61, 0.36, 0.09), rib(10.03, 1.46, 0.8, 0.365, 0.06), rib(10.1, 1.33, 0.98, 0.37, 0.03), rib(10.14, 1.2, 1.1, 0.37, 0.008),
    ],
    camber: 0.03, camberAt: 0.35, fillet: 0.15,
    flap: { from: 0.95, to: 5.05, hinge: [0.8, 0.81] }, aileron: { from: 5.1, to: 9.55, hinge: [0.815, 0.77] },
    controls: 'fabric',
  }],
  tailplane: {
    ribs: [
      rib(0, -4.95, -6.9, 0.27, 0.17, 0), rib(0.2, -5.0, -6.95, 0.27, 0.17, 0), rib(0.35, -5.055, -7.06, 0.27, 0.165, 0), rib(0.6, -5.16, -7.11, 0.27, 0.155, 0), rib(1.0, -5.33, -7.06, 0.27, 0.14, 0), rib(1.5, -5.54, -6.96, 0.27, 0.115, 0), rib(2.0, -5.76, -6.86, 0.27, 0.09, 0),
      rib(2.25, -5.9, -6.79, 0.27, 0.075, 0), rib(2.38, -6.03, -6.72, 0.27, 0.06, 0), rib(2.47, -6.16, -6.62, 0.27, 0.042, 0), rib(2.53, -6.32, -6.48, 0.27, 0.015, 0),
    ],
    elevator: { from: 0.22, to: 2.36, hinge: [0.635, 0.28] }, controls: 'fabric',
  },
  fins: [{
    outline: [
      [-4.75, 0.36], [-4.95, 0.45], [-5.1, 0.64], [-5.35, 1.0], [-5.6, 1.37], [-5.8, 1.66], [-5.9, 1.79], [-6.02, 1.89], [-6.17, 1.935], [-7.0, 1.935], [-7.14, 1.905], [-7.28, 1.83], [-7.39, 1.68], [-7.52, 1.4], [-7.645, 1.02], [-7.735, 0.6], [-7.785, 0.3], [-7.79, 0.2],
      [-7.75, 0.11], [-7.63, 0.0], [-7.45, -0.08], [-7.2, -0.185], [-6.8, -0.3], [-6.5, -0.37], [-6.3, 0.0], [-4.9, 0.25],
    ],
    hinge: [[-6.52, -0.4], [-6.52, 1.95]], thick: [0.17, 0.09], controls: 'fabric',
  }],
  canopies: [
    {
      kind: 'framed',
      sections: [{ x: 1.6, w: 0.37, sill: 0.33, top: 0.585, e: 3 }, { x: 2.3, w: 0.36, sill: 0.33, top: 0.585, e: 3 }, { x: 2.42, w: 0.33, sill: 0.33, top: 0.57, e: 3 }, { x: 2.72, w: 0.05, sill: 0.33, top: 0.35, e: 2.5 }],
      windscreen: { from: 2.38, to: 2.72 },
      hoops: [{ x: 1.63, width: 0.04 }, { x: 1.98, width: 0.03 }, { x: 2.32, width: 0.035 }], rails: [{ angle: 0, from: 1.6, to: 2.72, width: 0.035 }, { angle: 60, from: 1.6, to: 2.36, width: 0.03 }, { angle: 90, from: 1.6, to: 2.72, width: 0.03 }],
      headrest: { x: 1.66, top: 0.52, w: 0.14 }, eye: [1.95, 0, 0.4],
    },
    {
      kind: 'framed',
      sections: [{ x: -2.65, w: 0.36, sill: 0.3, top: 0.5, e: 3 }, { x: -1.65, w: 0.39, sill: 0.3, top: 0.555, e: 3 }],
      windscreen: { from: -1.65, to: -1.65 },
      hoops: [{ x: -2.62, width: 0.04 }, { x: -2.3, width: 0.03 }, { x: -1.98, width: 0.03 }, { x: -1.68, width: 0.04 }], rails: [{ angle: 0, from: -2.65, to: -1.65, width: 0.035 }, { angle: 58, from: -2.65, to: -1.65, width: 0.03 }],
      eye: [-2.1, 0, 0.36],
    },
  ],
  propellers: [0, 1].map((engine) => ({
    engine,
    spinner: [[0.36, 0], [0.34, 0.045], [0.24, 0.085], [0.05, 0.13], [-0.1, 0.15], [-0.15, 0.15]] as P2[],
    blade: [[0.1, 0.07, 52], [0.2, 0.1, 46], [0.35, 0.165, 38], [0.5, 0.19, 31], [0.65, 0.185, 26], [0.8, 0.155, 22], [0.93, 0.1, 19], [1, 0.03, 18]] as P3[],
    colour: '#8d9296',
  })),
  cowlings: [],
  bits: [
    ...cage(nose, [0, 2, 4], [-60, -30, 0, 30, 60]),
    // The two guns of the nose; about 0.3 m too long, to reach the turret of specs.ts.
    { kind: 'gun', from: [4.2, 0.115, -0.2], to: [5.04, 0.115, -0.15], r: 0.022 },
    { kind: 'gun', from: [-2.45, 0, 0.45], to: [-3.05, 0, 0.62], r: 0.02, single: true }, { kind: 'gun', from: [-2.4, 0, -0.86], to: [-2.95, 0, -1.02], r: 0.02, single: true },
    // Shutters in front of the radiators.
    ...[-0.3, -0.2, -0.1, 0.1, 0.2, 0.3].map((y) => ({ kind: 'strut' as const, from: [3.36, E + y, -0.27 - 0.52 * Math.sqrt(1 - (y / 0.4) ** 2)] as P3, to: [3.36, E + y, -0.27 + 0.52 * Math.sqrt(1 - (y / 0.4) ** 2)] as P3, r: 0.012, wide: 0.05, finish: 'metal' as const })),
    // Exhausts in a row along the upper side of the nacelle.
    ...[-0.37, 0.37].map((y) => ({ kind: 'exhaust' as const, from: [2.75, E + y, 0.09] as P3, to: [2.66, E + y * 1.17, 0.12] as P3, r: 0.034, more: 5, step: [-0.17, 0, 0] as P3 })),
    { kind: 'mast', from: [2.0, 0.42, -0.92], to: [2.0, 0.42, -1.12], r: 0.012, single: true }, { kind: 'wire', from: [-6.3, 0.03, 1.2], to: [-6.2, 1.27, 0.33], r: 0.006 }, { kind: 'strut', from: [-5.55, 0.2, -0.32], to: [-6.15, 1.4, 0.22], r: 0.018, wide: 0.05, finish: 'paint' },
    { kind: 'pitot', from: [1.95, 7.2, 0.12], to: [2.35, 7.2, 0.1], r: 0.014, single: true }, { kind: 'strut', from: [-5.95, 0, -0.42], to: [-6.1, 0, -0.68], r: 0.03, wide: 0.05, finish: 'metal', single: true },
  ],
  wheels: [
    // Half out below the nacelle, also when retracted.
    { at: [-0.02, E, -0.6], radius: 0.44, width: 0.24 }, { at: [-6.12, 0, -0.78], radius: 0.155, width: 0.11 },
  ],
  panels: {
    lines: [
      ...[3.1, 2.75, 1.5, 0.55, -0.45, -1.55, -2.72, -3.1, -4.2, -4.95].flatMap((x) => (['side', 'top', 'bottom'] as const).map((view) => ({ view, points: (view === 'side' ? [[x, -1.04], [x, 0.6]] : [[x, 0], [x, 0.6]]) as P2[], rivets: true }))),
      { view: 'side', points: [[3.84, -0.12], [1.5, -0.12]], rivets: true }, { view: 'side', points: [[2.7, 0.3], [-1.5, 0.27], [-4.9, 0.16]], rivets: true }, { view: 'side', points: [[-1.5, -0.38], [-6.4, -0.37]], rivets: true }, { view: 'side', points: [[3.84, -0.62], [-2.7, -0.62], [-5.5, -0.4]], rivets: true },
      { view: 'top', points: [[1.5, 0.2], [-1.6, 0.22]], rivets: true }, { view: 'top', points: [[-2.7, 0.14], [-4.9, 0.1]], rivets: true }, { view: 'bottom', points: [[3.6, 0], [-5.2, 0]], rivets: true },
      { view: 'side', points: [[-5.3, 0.9], [-6.5, 0.9]], rivets: true }, { view: 'side', points: [[-5.68, 1.45], [-6.5, 1.45]], rivets: true },
      ...(['top', 'bottom'] as const).flatMap((view) => [
        // Spars, and the ribs between them.
        { view, points: [[1.63, 0.6], [1.63, 3.3], [1.46, 9.5]] as P2[], rivets: true }, { view, points: [[0.47, 0.6], [0.47, 3.3], [0.95, 9.5]] as P2[], rivets: true }, { view, points: [[1.9, 3.3], [1.63, 9.5]] as P2[], rivets: true }, { view, points: [[1.8, 9.5], [0.4, 9.5]] as P2[], rivets: true },
        ...[0.95, 1.4, 1.9, 3.2, 3.55, 3.9, 4.25, 4.6, 4.9, 5.25, 5.6, 6.0, 6.45, 6.9, 7.35, 7.8, 8.25, 8.75, 9.2].map((y) => ({ view, points: [[1.7 - Math.max(0, y - 3.3) * 0.03, y], [y < 5 ? -0.55 + Math.max(0, y - 2) * 0.12 : -0.2 + (y - 5) * 0.12, y]] as P2[], rivets: true })),
        ...[3.05, 2.45, 1.8].map((x) => ({ view, points: [[x, E - 0.48], [x, E + 0.48]] as P2[], rivets: true })), { view, points: [[3.3, E], [0.6, E]] as P2[] },
      ]),
    ],
    hatches: [
      // Bomb doors.
      { view: 'bottom', points: [[1.5, 0], [1.5, 0.36], [-0.4, 0.36], [-0.4, 0]] }, { view: 'top', points: [[3.5, 0], [3.5, 0.17], [3.17, 0.17], [3.17, 0]], screws: true },
      ...[1.45, 1.75].map((y) => ({ view: 'top' as const, points: [[1.38, y], [1.22, y], [1.22, y + 0.11], [1.38, y + 0.11]] as P2[], screws: true })), ...[3.95, 4.32].map((y) => ({ view: 'top' as const, points: [[1.55, y], [1.32, y], [1.32, y + 0.12], [1.55, y + 0.12]] as P2[], screws: true })),
      { view: 'top', points: [[1.56, 2.4], [1.24, 2.4], [1.24, 2.7], [1.56, 2.7]], screws: true }, { view: 'side', points: [[-1.7, -0.45], [-1.85, -0.45], [-1.85, -0.55], [-1.7, -0.55]] }, { view: 'side', points: [[-2.3, -0.45], [-2.42, -0.45], [-2.42, -0.55], [-2.3, -0.55]] },
      { view: 'side', points: [[-0.3, 0.45], [-0.45, 0.45], [-0.45, 0.3], [-0.3, 0.3]] }, { view: 'bottom', points: [[-2.2, 0], [-2.2, 0.28], [-2.75, 0.28], [-2.75, 0]] },
    ],
    grilles: [{ view: 'side', at: [2.85, -0.75], size: [0.22, 0.32], slots: 4 }, ...[1.35, 1.0, 0.68].map((x) => ({ view: 'top' as const, at: [x, 0.23] as P2, size: [0.2, 0.05] as P2, slots: 2 }))],
    fabric: [
      ...(['top', 'bottom'] as const).flatMap((view) => [{ view, points: [[-0.23, 5.12], [0.78, 9.5], [0.24, 9.4], [-0.7, 5.12]] as P2[], gap: 0.3 }, { view, points: [[-6.24, 0.24], [-6.24, 2.4], [-6.8, 2.2], [-7.1, 0.5]] as P2[], gap: 0.3 }]),
      { view: 'side', points: [[-6.54, -0.33], [-6.54, 1.92], [-7.1, 1.9], [-7.4, 1.5], [-7.7, 0.25], [-7.4, -0.08]], gap: 0.3 },
    ],
    soot: [{ view: 'top', at: [2.6, E - 0.4], length: 3.2, width: 0.2 }, { view: 'top', at: [2.6, E + 0.4], length: 3.2, width: 0.2 }, { view: 'bottom', at: [1.5, E], length: 2.4, width: 0.4 }],
  },
  sources: [
    'Four-view drawing of the ANT-40 / SB, airwar.ru (Ugolok neba), http://www.airwar.ru/enc/bww2/sb2.html',
    'Span 20.3 m and length 12.3 m: specs.ts',
    'Estimated: section of the wing, pitch of the blades, exhausts, bomb doors and hatches below',
  ],
};
