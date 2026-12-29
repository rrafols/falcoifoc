import type { Bit, Detail, P2, P3, Rib, Station } from './format';

// The Savoia S.62: the reconnaissance flying boat of the Spanish navy, built in Barcelona too. We found no drawing with
// measures: its proportions come from a photo from the side and from the published span and length.

const boat = (x: number, z: number, w: number, top: number, keel: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - keel, eTop: 2.8, eBottom: 1.25, ...more });
const at = (x: number, z: number, w: number, top: number, bottom: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - bottom, eTop: 2.4, eBottom: 2.1, ...more });
const rib = (y: number, lead: number, trail: number, z: number, t: number, camber = 0.03): Rib => ({ y, lead, chord: lead - trail, z: z - camber * (lead - trail), thick: t / (lead - trail) });
const strut = (from: P3, to: P3, wide = 0.07, r = 0.028, more: Partial<Bit> = {}): Bit => ({ kind: 'strut', from, to, r, wide, finish: 'paint', ...more });
const wire = (from: P3, to: P3): Bit => ({ kind: 'wire', from, to, r: 0.006 });
/** The end of a wing: share of the way out along the last metre and a half, then how much is cut in front and behind. */
const tip = (half: number, z: (y: number) => number, t: number): Rib[] => ([[0, 0, 0], [0.35, 0.02, 0.05], [0.6, 0.12, 0.2], [0.8, 0.32, 0.46], [0.93, 0.6, 0.76], [1, 0.88, 1.05]] as P3[]).map(([k, a, b]) => rib(half - 1.4 * (1 - k), 1.15 - a, -1.0 + b, z(half), Math.max(0.015, t * (1 - ((a + b) / 2.1) ** 1.3))));
const low = (y: number) => 0.36 + 0.04 * y, up = () => 2.62;
const SPARS = [0.82, -0.52], OUT = 5.35, MID = 2.55;
const ring = (x: number, z: number): Bit[] => Array.from({ length: 16 }, (_, k): Bit => {
  const p = (i: number): P3 => [x + 0.38 * Math.cos((i * Math.PI) / 8), 0.36 * Math.sin((i * Math.PI) / 8), z];
  return { kind: 'strut', from: p(k), to: p(k + 1), r: 0.022, wide: 0.032, finish: 'black', single: true };
});

export const detail: Detail | null = {
  hull: {
    stations: [
      boat(-5.85, 0.2, 0.04, 0.42, 0.02), boat(-5.3, 0.14, 0.12, 0.4, -0.05), boat(-4.5, 0.06, 0.22, 0.36, -0.14), boat(-3.6, -0.04, 0.33, 0.32, -0.25), boat(-2.6, -0.17, 0.46, 0.29, -0.37), boat(-2.35, -0.2, 0.49, 0.28, -0.4), boat(-1.5, -0.31, 0.58, 0.28, -0.5), boat(-0.7, -0.42, 0.66, 0.29, -0.59), boat(-0.02, -0.5, 0.7, 0.3, -0.67, { edge: true }),
      boat(0, -0.8, 0.7, 0.3, -1.05, { edge: true }), boat(0.8, -0.8, 0.72, 0.31, -1.06), boat(1.5, -0.77, 0.72, 0.32, -1.04), boat(2.1, -0.7, 0.69, 0.32, -0.98), boat(2.7, -0.58, 0.62, 0.3, -0.87), boat(3.25, -0.42, 0.51, 0.26, -0.71), boat(3.7, -0.26, 0.36, 0.2, -0.52), boat(4.0, -0.13, 0.21, 0.12, -0.34), boat(4.17, -0.05, 0.08, 0.05, -0.17), boat(4.22, -0.03, 0.01, -0.01, -0.07),
    ],
  },
  pods: [
    // The engine, with the radiator in front.
    { intake: 0.14, stations: [at(-0.55, 1.5, 0.17, 1.72, 1.3), at(-0.3, 1.5, 0.27, 1.88, 1.17), at(0.2, 1.52, 0.33, 1.98, 1.08), at(0.9, 1.56, 0.36, 2.04, 1.06), at(1.35, 1.6, 0.38, 2.12, 1.08), at(1.6, 1.62, 0.4, 2.14, 1.12), at(1.78, 1.62, 0.38, 2.1, 1.18)] },
    { finish: 'black', stations: [at(1.6, 1.63, 0.33, 2.04, 1.24), at(1.72, 1.63, 0.33, 2.04, 1.24)] },
    { y: 0.21, finish: 'metal', stations: [at(-0.25, 1.88, 0.06, 2.0, 1.75), at(-0.2, 1.9, 0.1, 2.12, 1.72), at(1.15, 1.95, 0.1, 2.17, 1.75), at(1.2, 1.95, 0.06, 2.1, 1.8)] },
    // Floats at the ends of the lower wing.
    { y: OUT, stations: [boat(-1.05, -0.02, 0.02, 0.02, -0.06), boat(-0.7, -0.08, 0.16, 0.1, -0.18), boat(-0.2, -0.14, 0.25, 0.15, -0.3), boat(0.4, -0.15, 0.28, 0.15, -0.35), boat(0.85, -0.12, 0.23, 0.11, -0.31), boat(1.12, -0.06, 0.11, 0.05, -0.19), boat(1.2, -0.02, 0.01, 0, -0.05)] },
  ],
  wings: [
    { ribs: [rib(0, 1.15, -0.5, 2.62, 0.2), rib(1.0, 1.15, -0.5, 2.62, 0.2), rib(1.3, 1.15, -0.62, 2.62, 0.2), rib(1.5, 1.15, -0.85, 2.62, 0.21), rib(1.7, 1.15, -1.0, 2.62, 0.21), rib(4, 1.15, -1.0, 2.62, 0.21), ...tip(7.75, up, 0.2)], camber: 0.035, camberAt: 0.35, aileron: { from: 4.2, to: 7.1, hinge: [0.76, 0.8] }, finish: 'fabric', controls: 'fabric' },
    { ribs: [rib(0.5, 1.15, -1.0, low(0.5), 0.2), rib(2, 1.15, -1.0, low(2), 0.2), rib(4, 1.15, -1.0, low(4), 0.2), ...tip(7.0, low, 0.19)], camber: 0.035, camberAt: 0.35, finish: 'fabric' },
  ],
  tailplane: {
    ribs: [rib(0, -4.95, -5.95, 0.98, 0.14, 0), rib(0.1, -4.95, -6.0, 0.98, 0.14, 0), rib(0.35, -4.95, -6.45, 0.98, 0.14, 0), rib(1.3, -4.97, -6.45, 0.98, 0.13, 0), rib(1.85, -5.05, -6.38, 0.98, 0.11, 0), rib(2.1, -5.2, -6.22, 0.98, 0.08, 0), rib(2.26, -5.45, -5.95, 0.98, 0.04, 0), rib(2.31, -5.62, -5.8, 0.98, 0.015, 0)],
    elevator: { from: 0.12, to: 2.0, hinge: [0.7, 0.74] }, finish: 'fabric', controls: 'fabric',
  },
  fins: [{
    outline: [[-4.7, 0.36], [-5.05, 0.9], [-5.35, 1.4], [-5.6, 1.74], [-5.9, 1.95], [-6.2, 2.0], [-6.5, 1.9], [-6.72, 1.6], [-6.8, 1.15], [-6.78, 0.65], [-6.65, 0.28], [-6.4, 0.06], [-6.05, 0.0], [-5.88, 0.02], [-5.8, 0.38]],
    hinge: [[-5.95, -0.1], [-5.95, 2.1]], thick: [0.14, 0.05], controls: 'fabric',
  }],
  canopies: [
    {
      kind: 'open',
      sections: [{ x: 1.45, w: 0.5, sill: 0.3, top: 0.31 }, { x: 2.1, w: 0.5, sill: 0.3, top: 0.31 }, { x: 2.12, w: 0.46, sill: 0.3, top: 0.6, e: 3 }, { x: 2.25, w: 0.38, sill: 0.3, top: 0.52, e: 3 }, { x: 2.45, w: 0.2, sill: 0.3, top: 0.34 }],
      windscreen: { from: 2.12, to: 2.45 }, hoops: [{ x: 2.13, width: 0.025 }, { x: 2.26, width: 0.02 }], rails: [{ angle: 0, from: 2.12, to: 2.45, width: 0.025 }], eye: [1.78, 0.2, 0.62],
    },
    { kind: 'open', gunner: 'bare', sections: [{ x: 2.92, w: 0.34, sill: 0.27, top: 0.28 }, { x: 3.6, w: 0.28, sill: 0.21, top: 0.22 }], windscreen: { from: 3.58, to: 3.6 }, hoops: [], rails: [], eye: [3.2, 0, 0.75] },
    { kind: 'open', gunner: 'bare', sections: [{ x: -2.3, w: 0.36, sill: 0.28, top: 0.29 }, { x: -1.6, w: 0.36, sill: 0.28, top: 0.29 }], windscreen: { from: -1.62, to: -1.6 }, hoops: [], rails: [], eye: [-1.95, 0, 0.8] },
  ],
  propellers: [{
    engine: 0,
    spinner: [[-0.24, 0], [-0.18, 0.08], [-0.05, 0.14], [0.1, 0.16], [0.2, 0.17]],
    blade: [[0.1, 0.1, 50], [0.22, 0.16, 42], [0.4, 0.2, 34], [0.6, 0.19, 27], [0.78, 0.155, 22], [0.92, 0.1, 19], [1, 0.03, 18]],
    colour: '#7a5534', tips: '#b98f4c',
  }],
  cowlings: [],
  bits: [
    ...SPARS.flatMap((x) => [
      strut([x, OUT, low(OUT) + 0.05], [x, OUT, 2.57]), strut([x, MID, low(MID) + 0.05], [x, MID, 2.57]), wire([x, MID, 2.55], [x, OUT, low(OUT) + 0.1]), wire([x, MID, low(MID) + 0.1], [x, OUT, 2.55]), wire([x, 0.65, 0.35], [x, MID, 2.55]),
    ]),
    strut([0.82, 0.6, 0.28], [0.8, 0.3, 1.15], 0.08, 0.034), strut([-0.52, 0.55, 0.27], [-0.05, 0.24, 1.25], 0.08, 0.034), strut([0.82, 0.3, 1.8], [0.82, 1.0, 2.56], 0.05, 0.022), strut([-0.15, 0.22, 1.75], [-0.4, 0.9, 2.56], 0.05, 0.022),
    strut([0.75, 0.5, 0.28], [0.1, 0.26, 1.2], 0.06, 0.026), strut([1.3, 0.55, 0.3], [1.35, 0.3, 1.15], 0.07, 0.03), wire([0.82, OUT, 0.65], [-0.52, OUT, 2.5]), wire([-0.52, OUT, 0.65], [0.82, OUT, 2.5]),
    { kind: 'exhaust', from: [1.05, 0.28, 1.85], to: [1.0, 0.44, 1.86], r: 0.036, more: 5, step: [-0.22, 0, -0.004] },
    strut([0.7, OUT, low(OUT) - 0.05], [0.6, OUT, 0.12], 0.05, 0.024), strut([-0.5, OUT, low(OUT) - 0.05], [-0.45, OUT, 0.1], 0.05, 0.024),
    strut([-5.1, 0.12, 0.05], [-5.25, 1.35, 0.92], 0.05, 0.02), strut([-5.75, 0.06, 0.08], [-5.9, 1.35, 0.92], 0.05, 0.02), wire([-5.9, 0.02, 1.8], [-5.7, 1.4, 1.02]),
    ...ring(3.2, 0.31), ...ring(-1.95, 0.35),
    { kind: 'gun', from: [3.1, 0, 0.5], to: [4.15, 0, 0.56], r: 0.024, single: true }, strut([3.15, 0, 0.1], [3.15, 0, 0.5], 0.03, 0.02, { single: true, finish: 'metal' }), { kind: 'gun', from: [-1.9, 0, 0.52], to: [-2.95, 0, 0.72], r: 0.024, single: true }, strut([-1.95, 0, 0.1], [-1.95, 0, 0.52], 0.03, 0.02, { single: true, finish: 'metal' }),
    { kind: 'mast', from: [3.9, 0, 0.1], to: [3.9, 0, 0.3], r: 0.03, single: true }, { ...wire([-0.3, 0, 2.7], [-5.95, 0, 1.98]), single: true }, { kind: 'light', from: [0.2, 7.74, 2.62], to: [0.1, 7.75, 2.62], r: 0.03 },
  ],
  wheels: [],
  panels: {
    lines: [
      ...[3.8, 3.35, 2.75, 1.25, 0.6, -0.5, -1.2, -2.6, -3.2, -3.9, -4.6].map((x) => ({ view: 'side' as const, points: [[x, -1.05], [x, 0.4]] as P2[], rivets: true })), { view: 'side', points: [[4.1, -0.08], [3.25, -0.42], [2.1, -0.7], [0, -0.8]] }, { view: 'side', points: [[-0.02, -0.5], [-2.6, -0.17], [-5.3, 0.14]] },
      ...(['top', 'bottom'] as const).flatMap((view) => SPARS.map((x) => ({ view, points: [[x, 0.7], [x, 7]] as P2[] }))),
    ],
    hatches: [...[0.9, -0.9].map((x) => ({ view: 'side' as const, points: Array.from({ length: 10 }, (_, k) => [x + 0.11 * Math.cos(k * 0.628), -0.1 + 0.11 * Math.sin(k * 0.628)] as P2) })), { view: 'top', points: [[-2.6, 0.25], [-3.2, 0.22], [-3.2, 0], [-2.6, 0]], screws: true }],
    fabric: [
      ...(['top', 'bottom'] as const).flatMap((view) => [{ view, points: [[1.1, 0.75], [1.1, 6.6], [0.5, 7.6], [-0.4, 7.6], [-0.95, 6.8], [-0.97, 1.7], [-0.5, 1.0]] as P2[], gap: 0.33 }, { view, points: [[-5.0, 0.15], [-5.0, 1.8], [-5.5, 2.25], [-6, 2.2], [-6.42, 1.8], [-6.42, 0.4], [-5.95, 0.15]] as P2[], gap: 0.3 }]),
      { view: 'side', points: [[-5.97, 0.05], [-5.97, 1.96], [-6.5, 1.85], [-6.78, 1.2], [-6.65, 0.35], [-6.3, 0.05]], gap: 0.3 },
    ],
    grilles: [{ view: 'side', at: [0.8, 1.25], size: [0.7, 0.14], slots: 8 }],
    soot: [{ view: 'side', at: [-0.1, 1.86], length: 0.9, width: 0.35 }],
  },
  sources: [
    'Photo of an S.62 from the side, Wikimedia Commons: every proportion. No measured drawing found',
    'Span 15.5 m, length 11 m: https://en.wikipedia.org/wiki/Savoia-Marchetti_SM.62',
    'Estimated: widths of the hull, sections of the wings, the tail seen from above, the propeller',
  ],
};
