import type { Bit, Detail, P2, P3, Rib, Station } from './format';

// The Savoia-Marchetti S.55X: two hulls under one thick wing, the pilots in its leading edge, two engines back to back
// above them and a tail on booms. Measured on the drawing of NACA Aircraft Circular 33 (the earlier S.55); the longer
// bows, the round radiators and the three-bladed propellers of the X, by eye on photos.

const boat = (x: number, z: number, w: number, top: number, keel: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - keel, eTop: 3, eBottom: 1.2, ...more });
const at = (x: number, z: number, w: number, top: number, bottom: number, more: Partial<Station> = {}): Station => ({ x, z, w, top: top - z, bottom: z - bottom, eTop: 2.2, eBottom: 2.2, ...more });
const round = (x: number, z: number, r: number, more: Partial<Station> = {}): Station => at(x, z, r, z + r, z - r, { eTop: 2, eBottom: 2, ...more });
const rib = (y: number, lead: number, trail: number, z: number, t: number, camber = 0.04): Rib => ({ y, lead, chord: lead - trail, z: z - camber * (lead - trail), thick: t / (lead - trail), twist: 1.5 });
const strut = (from: P3, to: P3, wide = 0.1, r = 0.04, more: Partial<Bit> = {}): Bit => ({ kind: 'strut', from, to, r, wide, finish: 'paint', ...more });
const wire = (from: P3, to: P3): Bit => ({ kind: 'wire', from, to, r: 0.008 });
const F = 2.0;
const ring = (x: number, z: number): Bit[] => Array.from({ length: 16 }, (_, k): Bit => {
  const p = (i: number): P3 => [x + 0.36 * Math.cos((i * Math.PI) / 8), F + 0.36 * Math.sin((i * Math.PI) / 8), z];
  return { kind: 'strut', from: p(k), to: p(k + 1), r: 0.025, wide: 0.035, finish: 'black' };
});

export const detail: Detail | null = {
  // The middle of the wing, with the cabin.
  hull: {
    stations: [
      at(-2.6, 0.08, 0.1, 0.16, 0), at(-2.2, 0.08, 0.35, 0.28, -0.12), at(-1.4, 0.06, 0.56, 0.46, -0.3), at(-0.5, 0.04, 0.68, 0.58, -0.45), at(0.4, 0.02, 0.74, 0.62, -0.5), at(1.0, 0, 0.75, 0.6, -0.5), at(1.5, -0.02, 0.72, 0.5, -0.46), at(1.9, -0.05, 0.64, 0.33, -0.38), at(2.15, -0.06, 0.45, 0.16, -0.27), at(2.28, -0.06, 0.2, 0.04, -0.15), at(2.31, -0.06, 0.02, -0.04, -0.08),
    ],
  },
  pods: [
    { y: F, stations: [
      boat(-5.12, -1.15, 0.03, -1.05, -1.28), boat(-4.75, -1.28, 0.24, -0.92, -1.52), boat(-4.2, -1.4, 0.46, -0.76, -1.78), boat(-3.5, -1.48, 0.63, -0.56, -1.85), boat(-2.6, -1.53, 0.76, -0.35, -1.88), boat(-1.5, -1.58, 0.82, -0.2, -1.92), boat(-0.02, -1.64, 0.83, -0.1, -1.96, { edge: true }),
      boat(0, -1.76, 0.83, -0.1, -2.12, { edge: true }), boat(1.0, -1.76, 0.83, -0.03, -2.12), boat(1.9, -1.7, 0.81, 0.0, -2.08), boat(2.7, -1.58, 0.74, -0.04, -1.97), boat(3.4, -1.42, 0.62, -0.16, -1.79), boat(3.95, -1.24, 0.44, -0.36, -1.56), boat(4.3, -1.1, 0.26, -0.55, -1.34), boat(4.5, -1.0, 0.1, -0.72, -1.14), boat(4.56, -0.94, 0.01, -0.88, -0.99),
    ] },
    // Pits of the gunners, in the bows and behind the wing.
    ...[[3.35, -0.12], [-3.7, -0.58]].map(([x, z]) => ({ y: F, finish: 'black' as const, stations: [at(x - 0.36, z, 0.03, z + 0.02, z - 0.1), at(x - 0.25, z, 0.25, z + 0.06, z - 0.1), at(x, z, 0.35, z + 0.07, z - 0.1), at(x + 0.25, z, 0.25, z + 0.06, z - 0.1), at(x + 0.36, z, 0.03, z + 0.02, z - 0.1)] })),
    // The engines, one behind the other, with a round radiator at each end.
    { intake: 0.3, stations: [round(-1.98, 1.62, 0.58, { edge: true }), round(-1.6, 1.65, 0.6), round(-1.45, 1.67, 0.55), at(-0.8, 1.76, 0.48, 2.3, 1.22), at(0, 1.87, 0.48, 2.42, 1.3), at(0.8, 1.98, 0.5, 2.54, 1.42), round(1.4, 2.07, 0.63), round(1.6, 2.1, 0.7), round(1.86, 2.14, 0.69)] },
    // The dark blades of the radiators, inside.
    { finish: 'black', stations: [round(1.5, 2.12, 0.6), round(1.68, 2.13, 0.62)] },
    { finish: 'black', stations: [round(-2.0, 1.62, 0.5), round(-1.9, 1.62, 0.5)] },
    // Tanks of oil under the wing are not drawn; the tail booms are.
    { y: F, stations: [round(-11.05, 0.42, 0.05), round(-10, 0.42, 0.09), round(-6, 0.42, 0.115), round(-2, 0.42, 0.12), round(-0.9, 0.42, 0.1), round(-0.7, 0.42, 0.04)] },
  ],
  wings: [{
    ribs: [
      rib(0, 1.94, -3.0, 0, 1.0), rib(0.35, 1.94, -3.22, 0, 1.0), rib(1.2, 1.9, -3.25, 0.01, 1.0), rib(2.0, 1.78, -3.26, 0.04, 0.98), rib(3.05, 1.63, -3.22, 0.12, 0.93), rib(4.5, 1.31, -3.1, 0.33, 0.82), rib(6.5, 0.87, -2.92, 0.63, 0.67), rib(8.5, 0.42, -2.75, 0.92, 0.51), rib(10.3, 0.02, -2.6, 1.19, 0.37),
      rib(10.95, -0.12, -2.53, 1.28, 0.31), rib(11.35, -0.27, -2.42, 1.33, 0.25), rib(11.65, -0.5, -2.22, 1.37, 0.18), rib(11.85, -0.8, -1.98, 1.4, 0.11), rib(11.96, -1.08, -1.72, 1.41, 0.05), rib(12, -1.3, -1.5, 1.42, 0.015),
    ],
    camber: 0.04, camberAt: 0.33, aileron: { from: 7.35, to: 11.3, hinge: [0.8, 0.74] }, finish: 'wood', controls: 'fabric',
  }],
  tailplane: {
    ribs: [rib(0, -8.91, -12.1, 0.46, 0.24, 0), rib(1.2, -8.91, -12.05, 0.46, 0.24, 0), rib(2.1, -8.92, -11.9, 0.46, 0.23, 0), rib(2.7, -8.98, -11.68, 0.46, 0.21, 0), rib(2.95, -9.1, -11.56, 0.46, 0.19, 0), rib(3.05, -10.05, -11.5, 0.46, 0.1, 0), rib(3.4, -10.02, -11.28, 0.46, 0.09, 0), rib(3.68, -10.1, -10.98, 0.46, 0.06, 0), rib(3.82, -10.3, -10.72, 0.46, 0.025, 0)],
    elevator: { from: 0.05, to: 2.9, hinge: [0.65, 0.76] }, finish: 'wood', controls: 'fabric',
  },
  fins: [{
    y: F,
    outline: [[-8.75, 0.5], [-9.1, 0.98], [-9.5, 1.5], [-9.9, 1.93], [-10.3, 2.24], [-10.7, 2.4], [-11.1, 2.38], [-11.36, 2.25], [-11.48, 1.98], [-11.5, 1.2], [-11.42, 0.92], [-11.2, 0.72], [-10.95, 0.6], [-10.9, 0.48]],
    hinge: [[-10.92, 0.3], [-10.92, 2.6]], thick: [0.17, 0.06], controls: 'fabric',
  }],
  canopies: [{
    kind: 'framed', roof: 0.7,
    sections: [{ x: 0.55, w: 0.6, sill: 0.56, top: 0.66, e: 3 }, { x: 0.8, w: 0.63, sill: 0.54, top: 0.93, e: 4 }, { x: 1.35, w: 0.64, sill: 0.48, top: 0.95, e: 4 }, { x: 1.62, w: 0.6, sill: 0.42, top: 0.82, e: 3.5 }, { x: 1.95, w: 0.5, sill: 0.3, top: 0.42, e: 3 }],
    windscreen: { from: 1.36, to: 1.95 }, hoops: [{ x: 0.8, width: 0.04 }, { x: 1.08, width: 0.035 }, { x: 1.36, width: 0.045 }], rails: [{ angle: 0, from: 0.55, to: 1.95, width: 0.04 }, { angle: 60, from: 0.8, to: 1.9, width: 0.035 }, { angle: 90, from: 0.8, to: 1.95, width: 0.035 }], eye: [1.12, 0.28, 0.8],
  }],
  propellers: [
    { engine: 0, spinner: [[0.3, 0], [0.22, 0.09], [0.08, 0.15], [-0.1, 0.17], [-0.2, 0.17]] as P2[], blade: [[0.1, 0.12, 52], [0.2, 0.2, 45], [0.4, 0.27, 34], [0.6, 0.25, 27], [0.8, 0.19, 22], [0.93, 0.12, 19], [1, 0.04, 18]] as P3[], colour: '#9ba0a3' },
    { engine: 1, spinner: [[-0.3, 0], [-0.22, 0.09], [-0.08, 0.15], [0.1, 0.17], [0.2, 0.17]] as P2[], blade: [[0.1, 0.12, 52], [0.2, 0.2, 45], [0.4, 0.27, 34], [0.6, 0.25, 27], [0.8, 0.19, 22], [0.93, 0.12, 19], [1, 0.04, 18]] as P3[], colour: '#9ba0a3' },
  ],
  cowlings: [],
  bits: [
    // What the engines stand on.
    ...([[1.25, 1.55, 1.55], [0.95, 0.15, 1.5], [-0.35, 0.15, 1.4], [-1.05, -0.6, 1.3], [-1.55, -1.35, 1.2]] as P3[]).map(([low, high, z]) => strut([low, 0.98, 0.42 - Math.max(0, -low) * 0.08], [high, 0.36, z], 0.09, 0.04)),
    wire([1.25, 0.98, 0.42], [-0.35, 0.4, 1.4]), wire([-1.55, 0.98, 0.35], [0.15, 0.4, 1.45]), wire([0.3, 2.0, 0.55], [0.9, 0.5, 1.95]), wire([-1.3, 2.0, 0.5], [-0.9, 0.48, 1.75]),
    { kind: 'exhaust', from: [1.15, 0.42, 2.3], to: [1.1, 0.6, 2.36], r: 0.05, more: 5, step: [-0.17, 0, -0.023] }, { kind: 'exhaust', from: [-0.3, 0.42, 2.1], to: [-0.35, 0.6, 2.16], r: 0.05, more: 5, step: [-0.17, 0, -0.023] },
    // The lower booms, from the stern of each hull, and the wires between them.
    strut([-5.0, F, -1.12], [-10.9, F, 0.3], 0.1, 0.07, { finish: 'paint' }), strut([-5.05, F, -1.1], [-5.05, F, 0.4], 0.09, 0.035), strut([-7.9, F, -0.42], [-7.9, F, 0.4], 0.05, 0.025),
    { ...wire([-5.05, F, 0.4], [-8.9, -F, 0.42]) }, { ...wire([-5.05, F, -1.0], [-8.9, -F, 0.35]) }, wire([-1.2, F, 0.45], [-5.0, F, -1.05]), wire([-5.05, F, 0.35], [-7.9, F, -0.4]),
    // Guns of the four pits, with their rings.
    ...ring(3.35, -0.03), ...ring(-3.7, -0.48),
    { kind: 'gun', from: [3.35, F, 0.12], to: [4.45, F, 0.26], r: 0.026 }, strut([3.4, F, -0.1], [3.4, F, 0.12], 0.03, 0.02, { finish: 'metal' }), { kind: 'gun', from: [-3.7, F, -0.3], to: [-4.75, F, -0.12], r: 0.026 }, strut([-3.75, F, -0.6], [-3.75, F, -0.3], 0.03, 0.02, { finish: 'metal' }),
    // Bollards on the bows, and the aerial.
    { kind: 'mast', from: [4.15, F, -0.5], to: [4.15, F, -0.3], r: 0.035 }, { ...wire([-0.2, 0, 2.5], [-10.9, 0, 0.6]), single: true }, { kind: 'light', from: [-1.2, 11.98, 1.41], to: [-1.3, 11.99, 1.41], r: 0.035 },
  ],
  wheels: [],
  panels: {
    lines: [
      ...[4.2, 3.7, 2.95, 2.4, 1.7, 0.8, -0.6, -1.2, -1.9, -2.7, -3.3, -4.2].map((x) => ({ view: 'side' as const, points: [[x, -2.1], [x, 0]] as P2[], rivets: true })), { view: 'side', points: [[4.5, -1.0], [3.4, -1.42], [1.9, -1.7], [0, -1.76]] },
      ...(['top', 'bottom'] as const).flatMap((view) => [...[3.05, 5.2, 7.35, 9.3].map((y) => ({ view, points: [[1.6, y], [-3.2, y]] as P2[], rivets: true })), { view, points: [[1.0, 1.0], [0.75, 3.05], [-0.7, 11]] as P2[] }, { view, points: [[-1.6, 1.0], [-1.7, 3.05], [-1.9, 11]] as P2[] }]),
    ],
    hatches: [
      // Portholes along the hulls, and the door in the bow.
      ...[2.75, 2.15, 1.4, 0.7].map((x) => ({ view: 'side' as const, points: Array.from({ length: 10 }, (_, k) => [x + 0.11 * Math.cos(k * 0.628), -0.85 + 0.11 * Math.sin(k * 0.628)] as P2) })), { view: 'side', points: [[3.75, -0.75], [3.55, -0.7], [3.55, -1.15], [3.75, -1.15]], screws: true },
    ],
    fabric: [
      ...(['top', 'bottom'] as const).map((view) => ({ view, points: [[-11, 0.1], [-11, 2.9], [-11.5, 3], [-12, 1.3], [-12.08, 0.1]] as P2[], gap: 0.4 })), { view: 'side', points: [[-10.95, 0.62], [-10.95, 2.38], [-11.36, 2.2], [-11.48, 1.9], [-11.48, 1.2]], gap: 0.35 },
    ],
    grilles: [{ view: 'side', at: [0.3, 1.75], size: [0.6, 0.18], slots: 8 }],
    soot: [{ view: 'side', at: [-1.2, 2.0], length: 1.4, width: 0.4 }, { view: 'top', at: [-2.0, 0.3], length: 1.2, width: 0.8 }],
  },
  sources: [
    'Three-view drawing of the military S.55, NACA Aircraft Circular No. 33 (public domain), Wikimedia Commons',
    'Photos “Savoia Marchetti S.55X 02” and “S.55 a terra di profilo”, Wikimedia Commons: cabin, radiators, engine struts',
    'Span 24 m: https://en.wikipedia.org/wiki/Savoia-Marchetti_S.55',
  ],
};
