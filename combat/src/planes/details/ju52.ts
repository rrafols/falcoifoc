import type { Detail, P2, P3, Rib, Station } from './format';

// The Ju 52/3m g4e of the Legion Condor: corrugated skin, "double wing", three BMW 132, spats, open gun position on the back.
// Measured on the drawing with a grid of 0.1 m. The airframe follows the propeller of the nose; shapes.ts has the outer ones
// where the drawing does; the front of their nacelles is estimated.

/** x, height of the widest point, half-width, height of the top and of the bottom. */
const at = (x: number, z: number, w: number, top: number, bottom: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - bottom, eTop: 3, eBottom: 3, ...more });
const round = { eTop: 2, eBottom: 2 };
/** y, leading and trailing edge, height of the middle of the section (camber lifts it above the chord line), thickness in metres. */
const rib = (y: number, lead: number, trail: number, z: number, t: number, camber = 0.03): Rib => ({ y, lead, chord: lead - trail, z: z - camber * (lead - trail), thick: t / (lead - trail) });
/** Ring of the direction finder, upright. */
const ring = (x: number, z: number, r: number): Detail['bits'] => Array.from({ length: 14 }, (_, k) => {
  const p = (j: number): P3 => [x + r * Math.cos((j * Math.PI) / 7), 0, z + r * Math.sin((j * Math.PI) / 7)];
  return { kind: 'strut', from: p(k), to: p(k + 1), r: 0.018, finish: 'black', single: true };
});
const E = 3.9, X = 5.3, Z = -0.55;
/** The ring of the cowling. */
const cowl = (x: number, z: number, r: number, length: number): Station[] => [[-length, 0.94], [-length * 0.75, 0.975], [-length * 0.45, 1], [-0.2, 1], [-0.1, 0.98], [-0.03, 0.93], [0, 0.87]].map(([dx, k]) => at(x + dx, z, r * k, z + r * k, z - r * k, round));
const roof = { eTop: 3, eBottom: 7 };
/** The brackets that hold the second wing behind the first. */
const hinge = (y: number): number => -0.92 + (y - 1.6) * 0.106;

export const detail: Detail | null = {
  hull: {
    stations: [
      at(-11.2, 0.85, 0.02, 1.0, 0.7, round), at(-10.8, 0.8, 0.07, 1.08, 0.48, { eTop: 3, eBottom: 3 }), at(-10.2, 0.7, 0.15, 1.15, 0.15, { eTop: 3, eBottom: 4 }), at(-9.5, 0.62, 0.27, 1.19, 0.05, roof), at(-8.8, 0.55, 0.38, 1.21, -0.04, roof), at(-8.0, 0.5, 0.49, 1.225, -0.165, roof), at(-7.0, 0.45, 0.585, 1.26, -0.32, roof), at(-6.0, 0.4, 0.67, 1.3, -0.47, roof),
      at(-5.0, 0.35, 0.745, 1.34, -0.62, roof), at(-4.0, 0.3, 0.805, 1.38, -0.77, roof), at(-3.0, 0.25, 0.85, 1.42, -0.92, roof), at(-2.0, 0.2, 0.88, 1.45, -1.08, roof), at(-1.4, 0.2, 0.89, 1.465, -1.17, roof), at(-0.5, 0.2, 0.9, 1.49, -1.24, roof), at(0.6, 0.2, 0.9, 1.52, -1.29, roof), at(2.0, 0.2, 0.9, 1.54, -1.3, roof), at(3.2, 0.2, 0.89, 1.5, -1.29, roof),
      at(4.1, 0.2, 0.875, 1.4, -1.27, roof), at(4.32, 0.2, 0.87, 1.36, -1.25, { ...roof, edge: true }), at(4.4, 0.2, 0.865, 0.72, -1.24, roof), at(5.0, 0.1, 0.84, 0.72, -1.05, { eTop: 3.5, eBottom: 4.5 }), at(5.6, 0.05, 0.79, 0.74, -0.9, { eTop: 2.6, eBottom: 3 }), at(6.1, 0.05, 0.68, 0.68, -0.72, round), at(6.45, 0.05, 0.58, 0.6, -0.54, round), at(6.7, 0.05, 0.47, 0.51, -0.41, round), at(6.95, 0.05, 0.4, 0.45, -0.35, round),
    ],
  },
  pods: [
    // Rings of the cowlings.
    { smooth: true, stations: cowl(7.28, 0.05, 0.7, 0.44), intake: 0.4, outlet: 0.05 },
    { y: E, smooth: true, stations: cowl(X - 0.1, Z, 0.7, 0.82), intake: 0.5, outlet: 0.05 },
    { y: E, stations: [at(0.9, -0.62, 0.03, -0.52, -0.72, round), at(1.6, -0.62, 0.24, -0.32, -0.92, round), at(2.3, -0.61, 0.4, -0.14, -1.06, round), at(3.0, -0.6, 0.47, -0.06, -1.12, round), at(3.8, -0.58, 0.52, -0.01, -1.12, round), at(4.5, -0.56, 0.55, 0.0, -1.1, round)] },
    // The "dustbin" of the lower gunner, half let down. The drawing has it 2.4 m further forward; here the game fires.
    { stations: [at(-1.66, -1.5, 0.05, -1.1, -1.85, { eTop: 6, eBottom: 6 }), at(-1.6, -1.5, 0.24, -1.1, -1.88, { eTop: 6, eBottom: 6 }), at(-1.4, -1.5, 0.35, -1.1, -1.9, { eTop: 6, eBottom: 6 }), at(-1.0, -1.5, 0.35, -1.1, -1.9, { eTop: 6, eBottom: 6 }), at(-0.8, -1.5, 0.24, -1.1, -1.88, { eTop: 6, eBottom: 6 }), at(-0.74, -1.5, 0.05, -1.1, -1.85, { eTop: 6, eBottom: 6 })] },
    // Oil cooler below the nose.
    { stations: [at(5.35, -1.0, 0.1, -0.9, -1.1), at(5.65, -1.0, 0.13, -0.88, -1.12)], intake: 0.1 },
  ],
  wings: [{
    ribs: [
      rib(0, 4.01, -1.56, -0.87, 0.86, 0.02), rib(0.9, 4.01, -1.56, -0.87, 0.86, 0.02), rib(1.6, 4.01, -1.5, -0.86, 0.85, 0.02), rib(2.0, 3.94, -1.47, -0.835, 0.835, 0.02), rib(3.0, 3.78, -1.335, -0.765, 0.8, 0.02), rib(4.0, 3.63, -1.215, -0.69, 0.765, 0.02), rib(5.0, 3.47, -1.085, -0.61, 0.73, 0.02), rib(6.0, 3.32, -0.96, -0.51, 0.655, 0.02), rib(7.0, 3.17, -0.835, -0.42, 0.59, 0.02),
      rib(8.0, 3.01, -0.7, -0.33, 0.535, 0.02), rib(9.0, 2.86, -0.57, -0.245, 0.48, 0.02), rib(10.0, 2.7, -0.435, -0.165, 0.42, 0.02), rib(11.0, 2.54, -0.32, -0.07, 0.36, 0.02), rib(12.0, 2.38, -0.185, 0.01, 0.305, 0.02), rib(13.0, 2.23, -0.065, 0.095, 0.255, 0.02), rib(14.0, 2.07, 0.075, 0.17, 0.2, 0.02), rib(14.25, 2.03, 0.13, 0.185, 0.18, 0.02),
      rib(14.4, 1.99, 0.24, 0.195, 0.15, 0.02), rib(14.5, 1.93, 0.4, 0.2, 0.11, 0.02), rib(14.57, 1.84, 0.62, 0.205, 0.07, 0.02), rib(14.62, 1.7, 0.95, 0.205, 0.015, 0.02),
    ],
    camber: 0.02, camberAt: 0.35, fillet: 0.03,
    // The whole trailing edge is the second wing: flaps inside, ailerons outside.
    flap: { from: 1.62, to: 6.25, hinge: [0.895, 0.88] }, aileron: { from: 6.32, to: 14.3, hinge: [0.88, 0.76] },
  }],
  tailplane: {
    ribs: [
      rib(0, -7.95, -10.35, 0.98, 0.25, 0), rib(0.3, -7.97, -10.38, 0.98, 0.25, 0), rib(1.0, -8.04, -10.37, 0.98, 0.24, 0), rib(2.0, -8.165, -10.32, 0.98, 0.215, 0), rib(3.0, -8.275, -10.285, 0.98, 0.185, 0), rib(4.0, -8.4, -10.26, 0.98, 0.15, 0), rib(4.1, -8.45, -10.255, 0.98, 0.14, 0), rib(4.14, -8.6, -10.25, 0.98, 0.12, 0),
      // The elevator is longer than the tailplane and has a balance at its end.
      rib(4.17, -9.27, -10.24, 0.98, 0.1, 0), rib(4.4, -9.3, -10.2, 0.98, 0.09, 0), rib(4.55, -9.34, -10.14, 0.98, 0.07, 0), rib(4.63, -9.45, -10.02, 0.98, 0.04, 0), rib(4.66, -9.62, -9.88, 0.98, 0.012, 0),
    ],
    elevator: { from: 0.3, to: 4.62, hinge: [0.66, 0.1] },
  },
  fins: [{
    outline: [
      [-8.1, 1.15], [-8.25, 1.25], [-8.5, 1.72], [-8.8, 2.3], [-9.1, 2.88], [-9.3, 3.27], [-9.37, 3.36], [-9.5, 3.385], [-10.5, 3.4], [-10.75, 3.375], [-10.95, 3.29], [-11.12, 3.12], [-11.23, 2.88], [-11.29, 2.55], [-11.3, 1.2], [-11.3, 0.8], [-11.26, 0.62], [-11.17, 0.52], [-11.05, 0.49], [-10.4, 0.49], [-10.02, 0.5], [-9.9, 0.9], [-8.3, 1.05],
    ],
    hinge: [[-10.02, 0.4], [-10.02, 3.45]], thick: [0.2, 0.1],
  }],
  canopies: [
    {
      kind: 'framed',
      sections: [{ x: 4.36, w: 0.8, sill: 0.72, top: 1.36, e: 5 }, { x: 4.75, w: 0.79, sill: 0.72, top: 1.32, e: 5 }, { x: 5.08, w: 0.74, sill: 0.73, top: 1.25, e: 4.5 }, { x: 5.4, w: 0.6, sill: 0.74, top: 0.98, e: 4 }, { x: 5.6, w: 0.45, sill: 0.735, top: 0.77, e: 3.5 }],
      windscreen: { from: 5.08, to: 5.6 },
      hoops: [{ x: 4.38, width: 0.06 }, { x: 4.72, width: 0.06 }, { x: 5.08, width: 0.07 }], rails: [{ angle: 0, from: 4.36, to: 5.6, width: 0.07 }, { angle: 38, from: 4.36, to: 5.08, width: 0.06 }, { angle: 62, from: 4.36, to: 5.6, width: 0.05 }, { angle: 90, from: 4.36, to: 5.6, width: 0.06 }],
      eye: [4.68, 0, 1.02],
    },
    // The gunner, in the open behind a windscreen.
    {
      kind: 'open',
      sections: [{ x: -4.8, w: 0.42, sill: 1.24, top: 1.25 }, { x: -4.05, w: 0.42, sill: 1.28, top: 1.29 }, { x: -4.03, w: 0.42, sill: 1.28, top: 1.62 }, { x: -3.8, w: 0.36, sill: 1.32, top: 1.6 }, { x: -3.5, w: 0.2, sill: 1.36, top: 1.42 }],
      windscreen: { from: -4.03, to: -3.5 }, hoops: [{ x: -4.02, width: 0.03 }, { x: -3.8, width: 0.02 }], rails: [{ angle: 0, from: -4.03, to: -3.5, width: 0.03 }], eye: [-4.4, 0, 1.56],
    },
  ],
  propellers: [0, 1, 2].map((engine) => ({
    engine,
    // Only a hub, without spinner.
    spinner: [[0.19, 0], [0.185, 0.05], [0.12, 0.075], [0.1, 0.12], [-0.02, 0.13], [-0.14, 0.13]] as P2[],
    blade: [[0.08, 0.06, 55], [0.18, 0.1, 48], [0.33, 0.16, 38], [0.5, 0.185, 31], [0.68, 0.18, 25], [0.84, 0.145, 21], [0.95, 0.09, 19], [1, 0.03, 18]] as P3[],
    colour: '#8d9296',
  })),
  cowlings: [{ engine: 0, cylinders: 9, rows: 1, opening: 0.6 }, { engine: 1, cylinders: 9, rows: 1, opening: 0.6 }, { engine: 2, cylinders: 9, rows: 1, opening: 0.6 }],
  bits: [
    { kind: 'gun', from: [-4.55, 0, 1.55], to: [-5.05, 0, 1.95], r: 0.024, single: true }, { kind: 'gun', from: [-1.5, 0, -1.7], to: [-2.35, 0, -1.95], r: 0.024, single: true },
    // Exhausts of the nose go back along both sides, those of the wing below it.
    { kind: 'exhaust', from: [6.75, 0.52, -0.38], to: [6.3, 0.74, -0.5], r: 0.06 }, { kind: 'exhaust', from: [6.32, 0.735, -0.5], to: [5.75, 0.93, -0.64], r: 0.065 }, { kind: 'exhaust', from: [4.4, E + 0.25, -1.14], to: [3.2, E + 0.25, -1.24], r: 0.06 }, { kind: 'exhaust', from: [4.4, E - 0.25, -1.14], to: [3.2, E - 0.25, -1.24], r: 0.06 },
    // Undercarriage: the leg, and the V below the fuselage.
    { kind: 'strut', from: [2.75, 1.85, -1.2], to: [2.8, 2.0, -2.3], r: 0.075, wide: 0.17, finish: 'paint' }, { kind: 'strut', from: [2.95, 0.8, -1.25], to: [2.85, 2.1, -2.5], r: 0.045, wide: 0.11, finish: 'paint' }, { kind: 'strut', from: [1.45, 0.8, -1.27], to: [2.6, 2.1, -2.5], r: 0.045, wide: 0.11, finish: 'paint' },
    // Tail: struts below, and the wire of the aerial.
    { kind: 'strut', from: [-8.17, 0.48, 0.05], to: [-8.35, 1.7, 0.88], r: 0.04, wide: 0.1, finish: 'paint' }, { kind: 'mast', from: [4.0, 0, 1.4], to: [4.03, 0, 2.6], r: 0.022, wide: 0.06, single: true }, { kind: 'wire', from: [4.03, 0, 2.58], to: [-9.4, 0, 3.37], r: 0.006, single: true },
    ...ring(3.52, 1.81, 0.28), { kind: 'strut', from: [-9.95, 0, 0.12], to: [-10.1, 0, -0.03], r: 0.05, wide: 0.1, finish: 'paint', single: true },
    { kind: 'pitot', from: [2.8, 9.05, -0.42], to: [4.4, 9.05, -0.42], r: 0.02, single: true },
    ...[1.75, 3.1, 4.7, 6.28, 8.9, 11.55, 14.15].map((y) => ({ kind: 'strut' as const, from: [hinge(y) + 0.42, y, -1.13 + y * 0.083] as P3, to: [hinge(y) - 0.12, y, -1.1 + y * 0.086] as P3, r: 0.025, wide: 0.11, finish: 'paint' as const })),
  ],
  wheels: [
    { at: [2.8, 2.35, -2.5], radius: 0.6, width: 0.3, spat: { smooth: true, stations: [
      at(1.32, -2.3, 0.02, -2.27, -2.33, round), at(1.6, -2.29, 0.1, -2.12, -2.45, round), at(2.0, -2.27, 0.2, -1.95, -2.63), at(2.4, -2.25, 0.25, -1.84, -2.72), at(2.8, -2.24, 0.265, -1.8, -2.75), at(3.15, -2.25, 0.25, -1.84, -2.74), at(3.45, -2.28, 0.2, -1.98, -2.66), at(3.6, -2.3, 0.12, -2.12, -2.52, round), at(3.66, -2.3, 0.03, -2.25, -2.36, round),
    ] } },
    { at: [-10.14, 0, -0.05], radius: 0.19, width: 0.13 },
  ],
  panels: {
    lines: [
      // The painter draws the corrugation itself.
      ...(['top', 'bottom'] as const).flatMap((view) => [
        // The step where the outer wing is bolted on.
        { view, points: [[3.95, 1.68], [-1.4, 1.68]] as P2[], rivets: true }, { view, points: [[4.0, 0.92], [-1.5, 0.92]] as P2[], rivets: true },
      ]),
      ...[6.2, 5.55, 4.12, -7.65].flatMap((x) => (['side', 'top', 'bottom'] as const).map((view) => ({ view, points: (view === 'side' ? [[x, -1.3], [x, 1.42]] : [[x, 0], [x, 0.9]]) as P2[], rivets: true }))), { view: 'side', points: [[4.12, 0.8], [-7.65, 0.8]], rivets: true }, { view: 'side', points: [[-7.65, 0.8], [-10.0, 0.8]], rivets: true },
    ],
    hatches: [
      // Windows and the door on the left.
      ...[3.65, 2.8, 1.9, 1.0, 0.1, -0.83].map((x) => ({ view: 'side' as const, points: [[x, 0.72], [x - 0.52, 0.72], [x - 0.52, 0.36], [x, 0.36]] as P2[] })), { view: 'side', points: [[-1.55, 0.76], [-2.42, 0.76], [-2.42, -0.52], [-1.55, -0.52]], screws: true }, { view: 'side', points: [[-1.73, 0.72], [-2.3, 0.72], [-2.3, 0.33], [-1.73, 0.33]] }, { view: 'side', points: [[3.1, 1.05], [2.95, 1.05], [2.95, 0.95], [3.1, 0.95]] },
      { view: 'top', points: [[1.3, 0], [1.3, 0.55], [-0.4, 0.55], [-0.4, 0]] }, { view: 'top', points: [[2.75, 1.95], [2.4, 1.9], [2.35, 3.0], [2.65, 3.05]] }, { view: 'top', points: [[2.4, 4.75], [2.05, 4.75], [2.05, 5.1], [2.4, 5.1]], screws: true },
      // Bomb cells below the hold.
      { view: 'bottom', points: [[3.2, 0.1], [3.2, 0.7], [1.6, 0.7], [1.6, 0.1]] }, { view: 'bottom', points: [[1.2, 0.1], [1.2, 0.7], [-0.4, 0.7], [-0.4, 0.1]] },
    ],
    metal: [{ view: 'side', points: [[6.2, 0.2], [5.7, 0.2], [5.7, 0.05], [6.2, 0.05]] }],
    soot: [{ view: 'side', at: [5.8, -0.6], length: 4.5, width: 0.4 }, { view: 'bottom', at: [3.2, E + 0.25], length: 4.5, width: 0.3 }, { view: 'bottom', at: [3.2, E - 0.25], length: 4.5, width: 0.3 }, { view: 'top', at: [3.9, E], length: 2.6, width: 0.3 }],
  },
  sources: [
    'Four-view drawing of the Ju 52/3m, airwar.ru (Ugolok neba), http://www.airwar.ru/enc/cww2/ju52.html',
    'Span 29.25 m and length 18.9 m: specs.ts',
    'Estimated: section of the wing, blades, spacing of the drawn ribs, bomb cells; place of the lower gunner moved to where the game fires',
  ],
};
