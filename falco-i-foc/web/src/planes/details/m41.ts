import type { Bit, Detail, P2, P3, Rib, Station } from './format';

// The Macchi M.41bis: a single-seat fighter that is a small flying boat, with the engine between the wings and the
// propeller behind it. Measured on the three-view drawing, 98.7 pixels to the metre; x = 0 at the step of the hull.

/** x, height of the chine, half-width there, height of the deck and of the keel. */
const boat = (x: number, z: number, w: number, top: number, keel: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - keel, eTop: 2.7, eBottom: 1.25, ...more });
const at = (x: number, z: number, w: number, top: number, bottom: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - bottom, eTop: 2.6, eBottom: 2, ...more });
const rib = (y: number, lead: number, trail: number, z: number, t: number, camber = 0.03): Rib => ({ y, lead, chord: lead - trail, z: z - camber * (lead - trail), thick: t / (lead - trail) });
const strut = (from: P3, to: P3, wide = 0.05, r = 0.02, more: Partial<Bit> = {}): Bit => ({ kind: 'strut', from, to, r, wide, finish: 'paint', ...more });
const wire = (from: P3, to: P3): Bit => ({ kind: 'wire', from, to, r: 0.005 });
/** Rounded ends of both wings: y, leading and trailing edge. */
const TIP: P3[] = [[4.7, 0.61, -0.96], [4.95, 0.58, -0.93], [5.15, 0.51, -0.86], [5.32, 0.4, -0.74], [5.44, 0.25, -0.58], [5.52, 0.08, -0.4], [5.555, -0.08, -0.24]];
const Y = 3.87, SPARS = [0.45, -0.35], HUB = 1.43;

export const detail: Detail | null = {
  hull: {
    stations: [
      boat(-4.98, 0.15, 0.03, 0.84, -0.04), boat(-4.55, 0.08, 0.075, 0.83, -0.1), boat(-4.2, 0.03, 0.11, 0.72, -0.15), boat(-3.95, 0, 0.14, 0.52, -0.19), boat(-3.7, -0.04, 0.17, 0.35, -0.24), boat(-3.45, -0.08, 0.2, 0.25, -0.28), boat(-3.1, -0.13, 0.25, 0.19, -0.33), boat(-2.2, -0.26, 0.37, 0.175, -0.46),
      boat(-1.2, -0.42, 0.49, 0.175, -0.6), boat(-0.4, -0.55, 0.57, 0.18, -0.72), boat(-0.02, -0.61, 0.6, 0.18, -0.78, { edge: true }), boat(0, -0.76, 0.6, 0.18, -0.92, { edge: true }), boat(0.5, -0.76, 0.62, 0.19, -0.925), boat(0.95, -0.75, 0.62, 0.17, -0.92),
      boat(1.3, -0.72, 0.605, 0.13, -0.91), boat(1.75, -0.66, 0.565, 0.16, -0.87), boat(2.2, -0.55, 0.49, 0.19, -0.78), boat(2.6, -0.42, 0.38, 0.14, -0.65), boat(2.9, -0.29, 0.26, 0.05, -0.5), boat(3.08, -0.2, 0.15, -0.02, -0.35), boat(3.17, -0.14, 0.05, -0.08, -0.22), boat(3.19, -0.13, 0.01, -0.12, -0.15),
    ],
  },
  pods: [
    // The engine, with the radiator in front.
    { intake: 0.12, stations: [at(-0.45, HUB, 0.16, 1.62, 1.24), at(-0.2, HUB, 0.22, 1.73, 1.13), at(0.1, 1.47, 0.25, 1.8, 1.07), at(0.4, 1.52, 0.27, 1.86, 1.06), at(0.6, 1.58, 0.3, 1.96, 1.09, { edge: true }), at(0.63, 1.62, 0.34, 2.05, 1.1), at(0.85, 1.65, 0.36, 2.09, 1.14), at(1.02, 1.67, 0.35, 2.07, 1.22)] },
    // The grille of the radiator.
    { finish: 'black', stations: [at(0.86, 1.67, 0.3, 2.0, 1.27), at(0.97, 1.67, 0.3, 2.0, 1.27)] },
    // The two banks of cylinders.
    { y: 0.17, finish: 'metal', stations: [at(-0.32, 1.72, 0.06, 1.84, 1.6), at(-0.28, 1.74, 0.09, 1.92, 1.58), at(0.52, 1.76, 0.09, 1.94, 1.58), at(0.56, 1.76, 0.06, 1.88, 1.62)] },
    // The oil cooler below, and the headrest behind the pilot.
    { stations: [at(-0.2, 0.72, 0.02, 0.74, 0.7), at(0, 0.72, 0.075, 0.79, 0.65), at(0.55, 0.72, 0.08, 0.8, 0.64), at(0.68, 0.72, 0.07, 0.79, 0.65)], finish: 'metal' },
    { stations: [at(0.3, 0.1, 0.12, 0.2, 0), at(0.75, 0.15, 0.2, 0.33, 0), at(0.98, 0.18, 0.21, 0.4, 0), at(1.03, 0.18, 0.18, 0.36, 0)] },
    // The floats under the lower wing.
    { y: Y, stations: [boat(-0.85, -0.2, 0.02, -0.18, -0.22), boat(-0.5, -0.24, 0.13, -0.1, -0.3), boat(-0.1, -0.27, 0.2, -0.06, -0.39), boat(0.3, -0.27, 0.215, -0.06, -0.41), boat(0.5, -0.24, 0.17, -0.1, -0.36), boat(0.62, -0.2, 0.07, -0.16, -0.26), boat(0.65, -0.19, 0.01, -0.18, -0.2)] },
  ],
  wings: [
    {
      // Cut away in the middle, for the propeller.
      ribs: [rib(0, 0.61, -0.42, 2.14, 0.15), rib(0.6, 0.61, -0.42, 2.14, 0.15), rib(0.85, 0.61, -0.48, 2.14, 0.15), rib(1.05, 0.61, -0.72, 2.14, 0.155), rib(1.2, 0.61, -0.96, 2.14, 0.155), rib(3, 0.61, -0.96, 2.14, 0.155), ...TIP.map(([y, a, b]) => rib(y, a, b, 2.14, Math.max(0.012, 0.155 * Math.min(1, ((a - b) / 1.57) ** 1.2))))],
      camber: 0.035, camberAt: 0.35, finish: 'fabric',
    },
    {
      ribs: [rib(0.4, 0.61, -0.96, 0.04, 0.15), ...[1.2, 2.4, 3.6].map((y) => rib(y, 0.61, -0.96, 0.02 + 0.05 * y, 0.15)), ...TIP.map(([y, a, b]) => rib(y, a, b, 0.02 + 0.05 * y, Math.max(0.012, 0.15 * Math.min(1, ((a - b) / 1.57) ** 1.2))))],
      camber: 0.035, camberAt: 0.35, aileron: { from: 2.3, to: 5.1, hinge: [0.76, 0.8] }, finish: 'fabric', controls: 'fabric',
    },
  ],
  tailplane: {
    ribs: [rib(0, -4.25, -5.02, 0.85, 0.1, 0), rib(0.08, -4.25, -5.06, 0.85, 0.1, 0), rib(0.28, -4.25, -5.27, 0.85, 0.1, 0), rib(0.8, -4.25, -5.27, 0.85, 0.095, 0), rib(1.25, -4.27, -5.25, 0.85, 0.085, 0), rib(1.45, -4.34, -5.18, 0.85, 0.07, 0), rib(1.6, -4.47, -5.05, 0.85, 0.05, 0), rib(1.69, -4.65, -4.87, 0.85, 0.02, 0)],
    elevator: { from: 0.09, to: 1.4, hinge: [0.86, 0.8] }, finish: 'fabric', controls: 'fabric',
  },
  fins: [{
    outline: [[-4.1, 0.6], [-4.35, 0.95], [-4.6, 1.38], [-4.8, 1.62], [-5.0, 1.75], [-5.2, 1.77], [-5.35, 1.7], [-5.45, 1.5], [-5.48, 1.2], [-5.46, 0.8], [-5.38, 0.4], [-5.25, 0.15], [-5.1, 0.03], [-4.97, 0], [-4.9, 0.4], [-4.3, 0.5]],
    hinge: [[-4.96, -0.05], [-4.96, 1.9]], thick: [0.12, 0.05], controls: 'fabric',
  }],
  canopies: [{
    kind: 'open',
    sections: [{ x: 1.05, w: 0.28, sill: 0.16, top: 0.17 }, { x: 1.58, w: 0.29, sill: 0.17, top: 0.18 }, { x: 1.6, w: 0.27, sill: 0.17, top: 0.43, e: 3 }, { x: 1.75, w: 0.21, sill: 0.17, top: 0.36, e: 3 }, { x: 2.06, w: 0.05, sill: 0.19, top: 0.21 }],
    windscreen: { from: 1.6, to: 2.06 }, hoops: [{ x: 1.61, width: 0.022 }, { x: 1.76, width: 0.018 }], rails: [{ angle: 0, from: 1.6, to: 2.06, width: 0.02 }, { angle: 60, from: 1.6, to: 2.0, width: 0.016 }], eye: [1.32, 0, 0.44],
  }],
  propellers: [{
    engine: 0,
    spinner: [[-0.33, 0], [-0.26, 0.07], [-0.12, 0.13], [0.03, 0.17], [0.15, 0.18]],
    blade: [[0.12, 0.1, 50], [0.25, 0.15, 42], [0.42, 0.19, 34], [0.6, 0.18, 27], [0.78, 0.145, 22], [0.92, 0.095, 19], [1, 0.03, 18]],
    colour: '#7a5534', tips: '#b98f4c',
  }],
  cowlings: [],
  bits: [
    // The wings: two pairs of struts, wires across, and the ones that carry the engine.
    ...SPARS.flatMap((x) => [strut([x, Y, 0.18], [x, Y, 2.1], 0.055, 0.022), strut([x, 0.5, 0.14], [x, 1.0, 2.08], 0.045, 0.02), wire([x, 1.02, 2.07], [x, Y - 0.05, 0.25]), wire([x, 0.56, 0.12], [x, Y - 0.04, 2.05])]),
    wire([0.45, Y, 0.25], [-0.35, Y, 2.05]), wire([-0.35, Y, 0.25], [0.45, Y, 2.05]),
    strut([0.98, 0.42, 0.05], [0.74, 0.2, 1.3], 0.075, 0.03), strut([0.05, 0.42, 0.12], [0.42, 0.18, 1.15], 0.05, 0.022), strut([-0.35, 0.42, 0.12], [0.3, 0.18, 1.12], 0.05, 0.022),
    strut([0.62, 0.25, 1.35], [0.42, 1.0, 2.07], 0.04, 0.018), strut([0.66, 0.2, 1.45], [0.42, 0.45, 2.08], 0.035, 0.016), strut([-0.05, 0.2, 1.5], [-0.33, 0.45, 2.08], 0.035, 0.016),
    // Exhausts, six on each side.
    { kind: 'exhaust', from: [0.44, 0.22, 1.67], to: [0.4, 0.34, 1.66], r: 0.03, more: 5, step: [-0.145, 0, 0] },
    // The filler of the radiator and the little propeller of the dynamo.
    { kind: 'mast', from: [0.8, 0, 2.05], to: [0.8, 0, 2.22], r: 0.035, single: true }, { kind: 'mast', from: [0.4, -0.78, 2.28], to: [0.78, -0.78, 2.28], r: 0.045, single: true, finish: 'metal' }, strut([0.5, -0.78, 2.2], [0.5, -0.78, 2.28], 0.03, 0.015, { single: true }),
    // The floats hang from the wing.
    strut([0.42, Y, 0.18], [0.34, Y, -0.09], 0.04, 0.02), strut([-0.35, Y, 0.18], [-0.3, Y, -0.12], 0.04, 0.02), strut([0.4, Y - 0.32, 0.16], [0.3, Y - 0.1, -0.09], 0.03, 0.014), strut([0.4, Y + 0.32, 0.2], [0.3, Y + 0.1, -0.09], 0.03, 0.014),
    // Under the tailplane.
    strut([-4.4, 0.06, 0], [-4.5, 0.95, 0.81], 0.035, 0.014), strut([-4.85, 0.04, 0], [-4.95, 0.95, 0.81], 0.035, 0.014), wire([-4.9, 0.02, 1.6], [-4.8, 1.0, 0.88]),
    // Two machine guns whose muzzles come out at the bow, the bollard and the ring to tow it by.
    { kind: 'gun', from: [2.35, 0.24, 0.0], to: [2.98, 0.24, -0.02], r: 0.024 }, { kind: 'mast', from: [1.95, 0, 0.4], to: [2.3, 0, 0.4], r: 0.02, single: true, finish: 'black' }, strut([1.98, 0, 0.2], [1.98, 0, 0.4], 0.012, 0.01, { single: true, finish: 'metal' }),
    { kind: 'loop', from: [2.72, 0, -0.62], to: [2.84, 0, -0.62], r: 0.012, single: true }, { kind: 'light', from: [-5.2, 0, 1.8], to: [-5.25, 0, 1.84], r: 0.03, single: true }, { kind: 'light', from: [0.55, 5.1, 2.14], to: [0.6, 5.1, 2.14], r: 0.02 },
  ],
  wheels: [],
  panels: {
    lines: [
      // Plywood on frames: rows of screws round the hull, and the chine.
      ...[2.85, 2.55, 2.2, 1.9, 0.9, 0.6, 0.25, -0.4, -0.75, -1.1, -1.5, -1.9, -2.35, -2.75, -3.2, -3.6].map((x) => ({ view: 'side' as const, points: [[x, -0.95], [x, 0.4]] as P2[], rivets: true })),
      { view: 'side', points: [[3.1, -0.2], [2.6, -0.42], [1.75, -0.66], [0.95, -0.75], [0, -0.76]] }, { view: 'side', points: [[-0.02, -0.61], [-2.2, -0.26], [-4.5, 0.08]] },
      ...(['top', 'bottom'] as const).flatMap((view) => [...[0.42, -0.35].map((x) => ({ view, points: [[x, 0.6], [x, 5.2]] as P2[] })), { view, points: [[0.55, 1.05], [-0.9, 1.05]] as P2[], rivets: true }]),
    ],
    hatches: [{ view: 'side', points: [[2.5, 0.13], [2.2, 0.15], [2.2, 0.02], [2.5, 0.02]], screws: true }, { view: 'top', points: [[0.75, 0.2], [0.15, 0.2], [0.15, 0], [0.75, 0]], screws: true }],
    fabric: [
      ...(['top', 'bottom'] as const).flatMap((view) => [{ view, points: [[0.55, 0.65], [0.55, 4.9], [0.1, 5.5], [-0.4, 5.5], [-0.93, 4.9], [-0.93, 1.2], [-0.45, 0.7]] as P2[], gap: 0.24 }, { view, points: [[-4.3, 0.1], [-4.3, 1.3], [-4.6, 1.65], [-5, 1.6], [-5.25, 1.2], [-5.25, 0.3], [-5, 0.1]] as P2[], gap: 0.22 }]),
      { view: 'side', points: [[-4.98, 0.05], [-4.98, 1.74], [-5.3, 1.7], [-5.46, 1.2], [-5.4, 0.45], [-5.15, 0.05]], gap: 0.25 },
    ],
    grilles: [{ view: 'side', at: [0.1, 1.2], size: [0.55, 0.16], slots: 7 }],
    soot: [{ view: 'side', at: [-0.3, 1.66], length: 0.9, width: 0.3 }],
  },
  sources: [
    'Three-view drawing of the M.41bis and cutaway by Iulian Robanescu, airwar.ru (Ugolok neba), http://www.airwar.ru/enc/fww1/m41.html',
    'Span 11.12 m, length 8.66 m, height 3.12 m: https://en.wikipedia.org/wiki/Macchi_M.41',
    'Photo “Macchi M.41 idrovolante di profilo”, Wikimedia Commons',
  ],
};
