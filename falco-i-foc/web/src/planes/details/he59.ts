import type { Bit, Detail, P2, P3, Rib, Station } from './format';

// The He 59 B-2: a twin-engined biplane on two floats, with three open cockpits.
// Measured on the drawing with a grid of 0.2 m: heights and lengths on the side view, widths on the other two.

/** x, height of the widest point, half-width, height of the top and of the bottom. */
const at = (x: number, z: number, w: number, top: number, bottom: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - bottom, eTop: 2.2, eBottom: 3, ...more });
const round = { eTop: 2, eBottom: 2 };
/** Outline of both wings from the rounded end: y, leading and trailing edge. */
const TIP: P3[] = [[9.2, 1.4, -1.9], [9.86, 1.4, -1.86], [10.36, 1.4, -1.7], [10.7, 1.39, -1.56], [10.95, 1.37, -1.43], [11.15, 1.28, -1.26], [11.32, 1.16, -1.1], [11.48, 1.01, -0.93], [11.62, 0.8, -0.73], [11.73, 0.58, -0.5], [11.81, 0.35, -0.25], [11.845, 0.17, -0.06]];
/** A wing: height of its middle at the root, how much it rises, and how far its leading edge is moved. */
const wing = (z: number, rise: number, dx: number): Rib[] => {
  // The middle part is narrower behind, and the step is rounded.
  const outline: P3[] = [[0, 1.4, -1.36], [1.9, 1.4, -1.36], [2.2, 1.4, -1.42], [2.5, 1.4, -1.55], [2.72, 1.4, -1.74], [2.85, 1.4, -1.9], [4.5, 1.4, -1.9], [6.5, 1.4, -1.9], [8, 1.4, -1.9], ...TIP];
  return outline.map(([y, lead, trail]) => {
    const chord = lead - trail, thick = y < 9.5 ? 0.4 - Math.max(0, y - 2.85) * 0.005 : 0.367 * Math.min(1, (chord / 3.3) ** 1.15);
    return { y, lead: lead + dx, chord, z: z + Math.max(0, y - 2.85) * rise - 0.03 * chord, thick: thick / chord, twist: 2.5 };
  });
};
const E = 2.8, F = 2.48;
const tail = (y: number, lead: number, trail: number, t: number): Rib => ({ y, lead, chord: lead - trail, z: 0.71, thick: t / (lead - trail) });
/** The layers of the nose: x, half-width, and the bottom of the chin or the top of the brow. */
const chin = (x: number, w: number, bottom: number): Station => at(x, -0.16, w, -0.125, bottom, { eTop: 8, eBottom: 2.6 });
const brow = (x: number, w: number, top: number): Station => at(x, 0.36, w, top, 0.31, { eTop: 2, eBottom: 8 });
/** The window between them: x, half-width, lower edge. */
const PANES: P3[] = [[5.33, 0.515, -0.15], [5.44, 0.495, -0.14], [5.53, 0.468, -0.035], [5.62, 0.43, 0.07], [5.71, 0.375, 0.175], [5.78, 0.31, 0.257], [5.82, 0.24, 0.3], [5.83, 0.05, 0.31]];
const ring = (k: number): P3 => [4.9 + 0.39 * Math.cos((k * Math.PI) / 12), 0.37 * Math.sin((k * Math.PI) / 12), 0.65];
/** A float: x, half-width at the chine, height of the deck, of the chine and of the keel. The keel has a step in the middle. */
const float = (x: number, w: number, deck: number, chine: number, keel: number, more: Partial<Station> = {}): Station => ({ x, z: chine, w, top: deck - chine, bottom: chine - keel, eTop: 2.3, eBottom: 1.12, ...more });
const strut = (from: P3, to: P3, wide = 0.08, r = 0.028, more: Partial<Bit> = {}): Bit => ({ kind: 'strut', from, to, r, wide, finish: 'paint', ...more });
const wire = (from: P3, to: P3): Bit => ({ kind: 'wire', from, to, r: 0.006 });
/** The front and the rear spar, where the struts are. */
const SPARS = [1.08, -0.68];

export const detail: Detail | null = {
  hull: {
    stations: [
      at(-9.9, 0.3, 0.03, 0.86, -0.18), at(-9.4, 0.28, 0.09, 0.88, -0.22), at(-8.7, 0.25, 0.18, 0.9, -0.28), at(-7.85, 0.2, 0.29, 0.92, -0.34), at(-7.1, 0.15, 0.39, 0.94, -0.41), at(-6.3, 0.1, 0.48, 0.95, -0.48), at(-5.45, 0.02, 0.55, 0.97, -0.55), at(-5.05, -0.02, 0.58, 0.975, -0.76), at(-4.6, -0.08, 0.61, 0.98, -0.99), at(-4.2, -0.12, 0.64, 0.985, -1.17),
      at(-4.0, -0.13, 0.65, 0.985, -1.18), at(-3.72, -0.14, 0.66, 0.79, -1.18), at(-2.75, -0.16, 0.69, 0.79, -1.17), at(-2.45, -0.17, 0.7, 0.98, -1.17), at(-1.9, -0.18, 0.71, 1.02, -1.17), at(-1.0, -0.2, 0.72, 1.06, -1.16), at(0, -0.2, 0.72, 1.08, -1.14), at(1.2, -0.2, 0.71, 1.1, -1.08), at(2.2, -0.2, 0.68, 1.11, -1.04), at(2.75, -0.18, 0.665, 1.12, -1.02),
      at(2.95, -0.17, 0.66, 0.97, -1.01), at(3.4, -0.16, 0.645, 0.97, -0.98), at(3.65, -0.14, 0.635, 1.08, -0.96), at(3.95, -0.12, 0.625, 1.02, -0.92), at(4.25, -0.1, 0.61, 0.9, -0.86), at(4.45, -0.08, 0.6, 0.72, -0.82), at(4.56, -0.07, 0.595, 0.62, -0.8), at(5.0, -0.03, 0.565, 0.6, -0.73, { eTop: 2.4 }),
      // Closed here: the nose in front of it is drawn in three layers.
      at(5.34, 0, 0.53, 0.59, -0.655, { eTop: 2.6, edge: true }), at(5.36, 0, 0.03, 0.03, -0.03),
    ],
  },
  pods: [
    // The nose: a rounded chin, the slanting window of the bomb aimer with a pane on each side, and a brow over it.
    { stations: [chin(5.34, 0.53, -0.655), chin(5.42, 0.505, -0.645), chin(5.48, 0.455, -0.62), chin(5.53, 0.38, -0.575), chin(5.565, 0.28, -0.51), chin(5.585, 0.14, -0.42), chin(5.59, 0.02, -0.3)] },
    { stations: PANES.map(([x, w, bottom]) => at(x, 0.345, w, 0.37, bottom, { eTop: 8, eBottom: 9 })), finish: 'black' },
    { stations: [brow(5.34, 0.485, 0.59), brow(5.5, 0.475, 0.585), brow(5.64, 0.44, 0.575), brow(5.76, 0.375, 0.56), brow(5.85, 0.285, 0.53), brow(5.91, 0.17, 0.49), brow(5.94, 0.03, 0.42)] },
    // Engines, with the radiator in front.
    { y: E, intake: 0.35, stations: [
      at(-0.95, 0.03, 0.03, 0.08, -0.02, round), at(-0.6, 0.06, 0.2, 0.36, -0.2, round), at(-0.2, 0.08, 0.36, 0.62, -0.32, round), at(0.3, 0.1, 0.48, 0.77, -0.41, round), at(1.0, 0.13, 0.56, 0.86, -0.44, round), at(1.8, 0.16, 0.575, 0.9, -0.4, round), at(2.2, 0.2, 0.555, 0.9, -0.3, round), at(2.42, 0.25, 0.53, 0.88, -0.2, round), at(2.5, 0.27, 0.5, 0.86, -0.16, round),
    ] },
    // The front of the crankcase, that carries the propeller.
    { y: E, stations: [at(2.1, 0.12, 0.17, 0.29, -0.05, round), at(2.55, 0.12, 0.16, 0.28, -0.04, round), at(2.72, 0.12, 0.1, 0.22, 0.02, round)], finish: 'metal' },
    { y: F, stations: [
      float(-5.06, 0.04, -2.24, -2.48, -2.66), float(-4.75, 0.2, -2.22, -2.5, -2.76), float(-4.2, 0.34, -2.21, -2.54, -2.81), float(-3.4, 0.48, -2.2, -2.6, -2.88), float(-2.5, 0.58, -2.2, -2.68, -2.96), float(-1.5, 0.62, -2.19, -2.78, -3.06), float(-0.5, 0.64, -2.19, -2.9, -3.15), float(0.2, 0.645, -2.19, -3.0, -3.22), float(0.5, 0.645, -2.19, -3.05, -3.26, { edge: true }),
      float(0.52, 0.645, -2.19, -3.25, -3.47, { edge: true }), float(1.3, 0.645, -2.19, -3.25, -3.47), float(2.2, 0.635, -2.18, -3.23, -3.46), float(3.0, 0.61, -2.18, -3.19, -3.42), float(3.8, 0.55, -2.21, -3.11, -3.31), float(4.4, 0.47, -2.26, -3.01, -3.16), float(4.9, 0.36, -2.33, -2.89, -3.0), float(5.3, 0.23, -2.4, -2.77, -2.84), float(5.55, 0.12, -2.46, -2.67, -2.71), float(5.7, 0.02, -2.54, -2.59, -2.61),
    ] },
  ],
  wings: [
    { ribs: wing(2.22, 0.058, 0), camber: 0.045, camberAt: 0.35, aileron: { from: 5.6, to: 10.3, hinge: [0.862, 0.9] }, finish: 'fabric', controls: 'fabric' },
    { ribs: wing(-1.07, 0.088, 0.05), camber: 0.045, camberAt: 0.35, aileron: { from: 5.6, to: 10.3, hinge: [0.862, 0.9] }, finish: 'fabric', controls: 'fabric' },
  ],
  tailplane: {
    ribs: [
      // Cut away behind, beside the rudder.
      tail(0, -7.98, -9.55, 0.2), tail(0.16, -7.98, -9.55, 0.2), tail(0.36, -7.98, -9.95, 0.2), tail(0.56, -7.98, -10.36, 0.2), tail(1.4, -7.98, -10.38, 0.2), tail(2.6, -7.98, -10.38, 0.19), tail(3.4, -7.98, -10.34, 0.18), tail(3.9, -8.01, -10.22, 0.16), tail(4.2, -8.12, -10.06, 0.135), tail(4.4, -8.28, -9.88, 0.11), tail(4.55, -8.5, -9.67, 0.075), tail(4.64, -8.75, -9.42, 0.04), tail(4.665, -8.95, -9.2, 0.015),
    ],
    elevator: { from: 0.57, to: 4.05, hinge: [0.66, 0.71] }, finish: 'fabric', controls: 'fabric',
  },
  fins: [{
    outline: [
      [-7.2, 0.92], [-7.6, 1.45], [-8.0, 1.98], [-8.4, 2.5], [-8.66, 2.82], [-8.95, 3.08], [-9.35, 3.27], [-9.8, 3.35], [-10.15, 3.28], [-10.5, 3.08], [-10.8, 2.8], [-11.0, 2.55], [-11.15, 2.0], [-11.3, 1.3], [-11.42, 0.6], [-11.46, 0.33], [-11.37, 0.12], [-11.15, 0.02], [-10.6, -0.1], [-9.92, -0.19], [-9.88, 0.5], [-8.0, 0.7],
    ],
    hinge: [[-9.92, -0.3], [-9.99, 3.45]], thick: [0.2, 0.09], controls: 'fabric',
  }],
  canopies: [
    {
      kind: 'open',
      sections: [{ x: 2.86, w: 0.36, sill: 0.99, top: 1.0 }, { x: 3.41, w: 0.36, sill: 0.99, top: 1.0 }, { x: 3.43, w: 0.33, sill: 1.0, top: 1.31, e: 2.4 }, { x: 3.55, w: 0.26, sill: 1.04, top: 1.27, e: 2.4 }, { x: 3.72, w: 0.1, sill: 1.07, top: 1.12 }],
      windscreen: { from: 3.43, to: 3.72 }, hoops: [{ x: 3.44, width: 0.025 }, { x: 3.55, width: 0.02 }], rails: [{ angle: 0, from: 3.43, to: 3.72, width: 0.025 }], eye: [3.12, 0, 1.28],
    },
    // The gunner behind the wings, and the one in the nose, who has no windscreen but his gun.
    {
      kind: 'open', gunner: 'screened',
      sections: [{ x: -3.6, w: 0.42, sill: 0.82, top: 0.83 }, { x: -2.76, w: 0.42, sill: 0.83, top: 0.84 }, { x: -2.74, w: 0.36, sill: 0.84, top: 1.18, e: 2.4 }, { x: -2.6, w: 0.28, sill: 0.92, top: 1.14, e: 2.4 }, { x: -2.42, w: 0.1, sill: 0.99, top: 1.03 }],
      windscreen: { from: -2.74, to: -2.42 }, hoops: [{ x: -2.73, width: 0.025 }], rails: [{ angle: 0, from: -2.74, to: -2.42, width: 0.025 }], eye: [-3.0, 0, 1.22],
    },
    {
      kind: 'open', gunner: 'bare',
      sections: [{ x: 4.6, w: 0.35, sill: 0.61, top: 0.62 }, { x: 5.3, w: 0.35, sill: 0.61, top: 0.62 }],
      windscreen: { from: 5.28, to: 5.3 }, hoops: [], rails: [], eye: [4.86, 0, 1.06],
    },
  ],
  propellers: [0, 1].map((engine) => ({
    engine,
    spinner: [[0.16, 0], [0.15, 0.06], [0.1, 0.1], [0, 0.12], [-0.12, 0.13]] as P2[],
    blade: [[0.06, 0.09, 52], [0.16, 0.14, 46], [0.3, 0.21, 37], [0.45, 0.24, 30], [0.6, 0.235, 25], [0.78, 0.2, 21], [0.92, 0.13, 18], [1, 0.04, 16]] as P3[],
    colour: '#7b7468',
  })),
  cowlings: [],
  bits: [
    // Between the wings, on both spars: the outer pair, the pair that carries the engine and the ones over the fuselage.
    ...SPARS.flatMap((x, i) => [
      strut([x, 7.83, -0.55], [x - 0.03, 7.83, 2.4], 0.1, 0.032), strut([x, E, -1.0], [x, E, 2.15], 0.1, 0.035),
      wire([x, 2.88, 2.06], [x, 7.75, -0.45]), wire([x, 2.88, -0.88], [x, 7.75, 2.3]), wire([x, 0.72, -0.85], [x, 2.7, 2.02]), wire([x, 0.12, 2.0], [x, 2.7, -0.88]),
      strut([x - (i ? -0.3 : 0.2), 0.7, 0.3], [x, 2.35, 0.08], 0.06, 0.024), strut([x, 0.7, -0.2], [x, 2.4, -0.2], 0.06, 0.024),
    ]),
    strut([1.0, 0.05, 2.1], [0.75, 0.42, 0.9], 0.06, 0.026), strut([1.0, 0.05, 2.1], [0.12, 0.44, 0.85], 0.06, 0.026), strut([-0.6, 0.05, 2.1], [0.08, 0.44, 0.85], 0.06, 0.026), strut([-0.6, 0.05, 2.1], [-0.62, 0.42, 0.85], 0.06, 0.026),
    // Exhaust: a long pipe along each side of the engines.
    ...[-1, 1].map((k): Bit => ({ kind: 'exhaust', from: [2.1, E + k * 0.54, 0.6], to: [0.35, E + k * 0.56, 0.58], r: 0.06 })),
    // The legs of the floats.
    ...[F - 0.5, F + 0.5].flatMap((y) => [strut([1.32, E, -1.2], [2.2, y, -2.42], 0.09, 0.034), strut([0.95, E, -1.2], [-0.52, y, -2.4], 0.075, 0.03), strut([-0.6, E, -1.2], [-0.6, y, -2.4], 0.075, 0.03)]),
    strut([1.3, 0.6, -1.0], [2.2, F - 0.54, -2.5], 0.09, 0.034), strut([-0.6, 0.6, -1.05], [-0.6, F - 0.54, -2.5], 0.075, 0.03),
    wire([1.3, E, -1.2], [-0.6, F + 0.45, -2.35]), wire([2.2, F - 0.4, -2.4], [-0.6, 0.65, -1.1]),
    // The ladder up from the float.
    strut([-1.92, 1.98, -1.15], [-1.92, 2.2, -2.3], 0.022, 0.016), strut([-2.2, 1.98, -1.15], [-2.2, 2.2, -2.3], 0.022, 0.016),
    ...[0, 1, 2, 3].map((k): Bit => ({ kind: 'step', from: [-1.92, 2.03 + k * 0.045, -1.35 - k * 0.24], to: [-2.2, 2.03 + k * 0.045, -1.35 - k * 0.24], r: 0.012, wide: 0.018, finish: 'paint' })),
    // Frame of the window in the nose, and the ring that the front gun runs on.
    ...[0, 0.17].map((y) => strut([5.44, y, -0.135], [5.8, y, 0.285], 0.014, 0.014)), ...PANES.slice(2).map(([x, w, z], i) => strut([PANES[i + 1][0], PANES[i + 1][1] * 0.975, PANES[i + 1][2]], [x, w * 0.975, z], 0.016, 0.016)), strut([5.35, 0.515, -0.12], [5.35, 0.5, 0.32], 0.018, 0.01),
    ...Array.from({ length: 24 }, (_, k): Bit => ({ kind: 'strut', from: ring(k), to: ring(k + 1), r: 0.022, wide: 0.03, finish: 'black', single: true })),
    // Guns: in the nose, behind the wings and below.
    { kind: 'gun', from: [5.1, 0, 0.86], to: [6.35, 0, 0.98], r: 0.024, single: true }, strut([5.2, 0, 0.5], [5.2, 0, 0.88], 0.03, 0.02, { single: true, finish: 'metal' }),
    { kind: 'gun', from: [-3.3, 0, 0.98], to: [-4.4, 0, 1.32], r: 0.024, single: true }, strut([-3.45, 0, 0.7], [-3.45, 0, 1.0], 0.03, 0.02, { single: true, finish: 'metal' }),
    { kind: 'gun', from: [-3.0, 0, -1.12], to: [-3.6, 0, -1.62], r: 0.024, single: true },
    // The loop of the direction finder, the speed probe below the nose and the aerials.
    { kind: 'mast', from: [-2.17, 0, 0.95], to: [-2.17, 0, 1.66], r: 0.035, single: true }, { kind: 'loop', from: [-1.89, 0, 1.92], to: [-2.45, 0, 1.92], r: 0.02, single: true },
    { kind: 'strut', from: [4.92, 0, -0.72], to: [4.92, 0, -1.66], r: 0.018, wide: 0.022, finish: 'metal', single: true }, { kind: 'pitot', from: [4.9, 0, -1.67], to: [5.1, 0, -1.67], r: 0.02, single: true },
    { kind: 'mast', from: [-0.55, 11.1, 2.72], to: [-0.55, 11.1, 3.1], r: 0.014 }, wire([-0.55, 11.1, 3.1], [-4.8, 0.01, 3.05]), { ...wire([-4.8, 0, 3.05], [-9.5, 0, 3.3]), single: true }, { ...wire([-4.8, 0, 3.05], [-4.3, 0, 0.98]), single: true },
    // Struts and wires below the tailplane.
    strut([-8.15, 0.22, -0.28], [-8.15, 2.1, 0.62], 0.07, 0.026), strut([-9.3, 0.08, -0.2], [-9.3, 2.1, 0.62], 0.07, 0.026), strut([-8.15, 1.16, 0.17], [-9.3, 1.16, 0.25], 0.03, 0.016), wire([-8.15, 0.25, -0.2], [-9.3, 2.05, 0.6]), wire([-9.3, 0.1, -0.15], [-8.15, 2.05, 0.6]),
  ],
  wheels: [],
  panels: {
    lines: [
      ...[4.42, 2.86, 1.15, -1.2, -1.8].map((x) => ({ view: 'side' as const, points: [[x, -1.1], [x, 1.1]] as P2[], rivets: true })),
      // Stringers under the fabric of the fuselage.
      ...[[0.42, 0.36], [0.12, 0.05], [-0.18, -0.24], [-0.5, -0.45], [-0.8, -0.55]].map(([a, b]) => ({ view: 'side' as const, points: [[4.4, a], [1.4, a], [-1.8, a - 0.02], [-7.9, b]] as P2[] })), { view: 'side', points: [[5.8, 0.33], [2.9, 0.27]], rivets: true },
      { view: 'side', points: [[-7.6, 0.98], [-8.95, 2.75]] }, { view: 'side', points: [[-8.8, 2.8], [-10.8, 2.8]] },
      ...(['top', 'bottom'] as const).flatMap((view) => [
        ...[1.06, 0.18, -0.75].map((x) => ({ view, points: [[x, 0.3], [x, 10.3]] as P2[] })), ...[2.6, 2.98].map((y) => ({ view, points: [[1.35, y], [-1.6, y]] as P2[], rivets: true })), ...[5.6, 10.3].map((y) => ({ view, points: [[1.35, y], [-1.85, y]] as P2[] })), { view, points: [[0.18, 10.3], [0.18, 11.8]] as P2[] },
      ]),
      ...[4.0, 2.95, 1.9, 0.5, -0.6, -2.1, -3.6].map((x) => ({ view: 'side' as const, points: [[x, -2.2], [x, -3.3]] as P2[], rivets: true })),
    ],
    hatches: [
      // Windows of the wireless operator, and a porthole.
      ...[[-3.8, -4.14], [-4.24, -4.58]].flatMap(([a, b]) => [{ view: 'side' as const, points: [[a, -0.57], [b, -0.57], [b, -0.78], [a, -0.78]] as P2[] }, { view: 'side' as const, points: [[a, -0.85], [b, -0.85], [Math.max(b, -4.4), -1.02], [a, -1.08]] as P2[] }]),
      { view: 'side', points: Array.from({ length: 10 }, (_, k) => [-2.28 + 0.11 * Math.cos(k * 0.628), -0.02 + 0.11 * Math.sin(k * 0.628)] as P2) }, { view: 'side', points: [[5.3, -0.5], [4.8, -0.5], [4.8, -0.68], [5.3, -0.62]], screws: true },
    ],
    fabric: [
      ...(['top', 'bottom'] as const).map((view) => ({ view, points: [[1.38, 0.8], [1.38, 10.8], [0.9, 11.5], [-0.9, 11.5], [-1.85, 9.9], [-1.88, 2.9], [-1.33, 2.0], [-1.33, 0.8]] as P2[], gap: 0.39 })),
      ...(['top', 'bottom'] as const).map((view) => ({ view, points: [[-8.0, 0.3], [-8.0, 3.8], [-8.5, 4.5], [-9.6, 4.5], [-10.3, 3.6], [-10.35, 0.6], [-9.6, 0.3]] as P2[], gap: 0.37 })),
      { view: 'side', points: [[-7.4, 1.05], [-8.7, 2.8], [-9.8, 3.3], [-10.9, 2.7], [-11.4, 0.4], [-10.8, 0], [-9.95, 0]], gap: 0.38 }, { view: 'side', points: [[-1.9, 0.9], [-7.8, 0.85], [-7.8, -0.3], [-5.5, -0.5], [-4.3, -1.1], [-1.9, -1.1]], gap: 0.8 },
    ],
    soot: [{ view: 'side', at: [0.3, 0.55], length: 2.2, width: 0.4 }, { view: 'top', at: [0.3, E], length: 2.4, width: 0.5 }],
  },
  sources: [
    'Three-view drawing of the He 59 B-2, airwar.ru (Ugolok neba), http://www.airwar.ru/enc/sww2/he59.html',
    'Span 23.7 m, length 17.4 m, wooden propellers of four blades and 3.7 m across, colour in Spain (RLM 02): text of the same page',
    'Photo of one of the aircraft of Pollença with the disc on its nose: the same page (he59-26)',
    'Estimated: sections of the hull and of the wings, blades, crossing of the wires',
  ],
};
