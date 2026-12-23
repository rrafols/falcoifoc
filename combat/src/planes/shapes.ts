// Shapes of the coded aircraft, in metres in the body frame (+X forward, +Y left, +Z up, origin near
// the centre of gravity). Drawn from the types' published dimensions; details are simplified.
import type { PlaneId, Side } from './specs';
import type { Paint } from './livery';

/** Fuselage cross-section: x, half-width, height above and below the centre line, and its height. */
export type Section = [x: number, halfWidth: number, top: number, bottom: number, z: number];

export interface WingShape {
  z: number; // height at the root
  x: number; // leading edge at the root
  chord: number;
  /** Semi-span stations as fractions: [span, leading edge shift (m, + = back), chord fraction, height (m)]. */
  stations: [number, number, number, number][];
  semispan: number;
  thickness: number;
  ailerons?: [from: number, to: number]; // fractions of the semi-span
  /** Lower wing of a biplane: doesn't repeat the markings of the upper one. */
  plain?: boolean;
}

export interface EngineShape {
  /** Propeller hub. */
  at: [number, number, number];
  prop: number; // radius
  blades: number;
  /** Half-width of the nacelle or cowling; 0 = part of the fuselage (inline engine). */
  radius: number;
  length: number;
  radial: boolean;
  /** Jet: a nacelle with an intake, no propeller. */
  jet?: boolean;
  /** Rocket motor in the tail: `at` is the nozzle. */
  rocket?: boolean;
}

export interface PlaneShape {
  id: PlaneId;
  side: Side;
  paint: Paint;
  boxiness: number; // superellipse exponent: 2 = elliptical
  fuselage: Section[];
  wings: WingShape[];
  /** None on tailless aircraft. */
  tailplane?: WingShape;
  fin: { x: number; z: number; height: number; chord: number; tipChord: number; sweep: number };
  engines: EngineShape[];
  /** Streamlined struts: from, to, thickness; mirrored to both sides. */
  struts: [from: [number, number, number], to: [number, number, number], width: number][];
  wheels?: { at: [number, number, number]; radius: number; spat: boolean; row?: number }; // row: wheels one behind the other
  /** Open cockpit (windscreen and pilot) or a glazed canopy: centre, length, half-width, height. */
  cockpit: { open: boolean; x: number; z: number; length: number; width: number; height: number };
  /** Extra glazing on a bomber's nose. */
  glassNose?: { x: number; length: number; radius: number; z: number };
}

const ROUND: [number, number, number, number][] = [
  [0, 0, 1, 0], [0.75, 0.02, 0.98, 0], [0.88, 0.07, 0.9, 0], [0.96, 0.2, 0.68, 0], [1, 0.42, 0.34, 0],
];
const lift = (st: [number, number, number, number][], dihedral: number, semispan: number): [number, number, number, number][] =>
  st.map(([s, dx, c, h]) => [s, dx, c, h + s * semispan * Math.tan((dihedral * Math.PI) / 180)]);

export const SHAPES: Record<PlaneId, PlaneShape> = {
  i15: {
    id: 'i15', side: 'rep', paint: 'rep', boxiness: 2.3,
    fuselage: [
      [-3.95, 0.04, 0.1, 0.08, 0.16], [-3.2, 0.14, 0.24, 0.2, 0.12], [-2.2, 0.28, 0.38, 0.36, 0.06], [-1.2, 0.4, 0.5, 0.5, 0],
      [-0.4, 0.46, 0.56, 0.56, 0], [0.4, 0.48, 0.56, 0.58, 0], [1.0, 0.5, 0.53, 0.56, 0],
    ],
    wings: [
      // The upper wing is "gulled": it dips into the fuselage in front of the pilot.
      { z: 0.42, x: 0.95, chord: 1.6, semispan: 4.88, thickness: 0.1, ailerons: [0.45, 0.88],
        stations: [[0.07, 0, 0.95, 0], [0.19, 0, 1, 0.52], [0.75, 0.02, 0.98, 0.62], [0.88, 0.08, 0.9, 0.645], [0.96, 0.22, 0.68, 0.655], [1, 0.45, 0.34, 0.66]] },
      { z: -0.5, x: 0.45, chord: 1.25, semispan: 3.75, thickness: 0.1, plain: true, stations: lift(ROUND, 2, 3.75) },
    ],
    tailplane: { z: 0.2, x: -2.85, chord: 1.05, semispan: 1.6, thickness: 0.08, stations: ROUND, plain: true },
    fin: { x: -2.75, z: 0.2, height: 1.05, chord: 1.25, tipChord: 0.6, sweep: 0.55 },
    engines: [{ at: [2.05, 0, 0], prop: 1.45, blades: 2, radius: 0.6, length: 0.95, radial: true }],
    struts: [[[0.35, 2.75, -0.4], [0.55, 2.95, 1.0], 0.17], [[0.7, 0.42, -0.45], [0.55, 0.95, -1.25], 0.09], [[0.1, 0.42, -0.45], [0.5, 0.95, -1.25], 0.07]],
    wheels: { at: [0.55, 0.98, -1.3], radius: 0.35, spat: false },
    cockpit: { open: true, x: -0.85, z: 0.52, length: 0.7, width: 0.27, height: 0.32 },
  },
  i16: {
    id: 'i16', side: 'rep', paint: 'rep', boxiness: 2,
    fuselage: [
      [-3.8, 0.03, 0.08, 0.06, 0.24], [-3.1, 0.12, 0.26, 0.2, 0.2], [-2.2, 0.27, 0.48, 0.38, 0.12], [-1.3, 0.43, 0.68, 0.56, 0.04],
      [-0.7, 0.52, 0.72, 0.64, 0], [0, 0.58, 0.64, 0.66, 0], [0.7, 0.62, 0.64, 0.66, 0], [1.0, 0.63, 0.64, 0.65, 0],
    ],
    wings: [{ z: -0.42, x: 0.95, chord: 2.2, semispan: 4.5, thickness: 0.13, ailerons: [0.35, 0.9],
      stations: [[0, -0.05, 1.05, 0], [0.2, 0, 1, 0.03], [0.6, 0.22, 0.79, 0.1], [0.82, 0.36, 0.64, 0.14], [0.93, 0.5, 0.48, 0.16], [1, 0.8, 0.18, 0.17]] }],
    tailplane: { z: 0.22, x: -2.6, chord: 1.15, semispan: 1.68, thickness: 0.08, stations: ROUND, plain: true },
    fin: { x: -2.35, z: 0.28, height: 1.15, chord: 1.55, tipChord: 0.6, sweep: 0.75 },
    engines: [{ at: [2.02, 0, 0], prop: 1.4, blades: 2, radius: 0.66, length: 0.95, radial: true }],
    struts: [],
    cockpit: { open: true, x: -0.72, z: 0.62, length: 0.75, width: 0.28, height: 0.34 },
  },
  cr32: {
    id: 'cr32', side: 'nat', paint: 'nat-sand', boxiness: 2.6,
    fuselage: [
      [-4.75, 0.04, 0.12, 0.08, 0.2], [-4.0, 0.12, 0.24, 0.2, 0.16], [-2.8, 0.24, 0.38, 0.36, 0.1], [-1.6, 0.35, 0.52, 0.46, 0.04],
      [-0.6, 0.42, 0.58, 0.52, 0], [0.4, 0.43, 0.56, 0.56, 0], [1.3, 0.4, 0.5, 0.72, 0], [2.0, 0.33, 0.4, 0.7, 0], [2.35, 0.24, 0.28, 0.42, 0],
    ],
    wings: [
      { z: 0.98, x: 1.25, chord: 1.6, semispan: 4.75, thickness: 0.09, stations: ROUND, ailerons: [0.5, 0.88] },
      { z: -0.48, x: 0.55, chord: 1.2, semispan: 3.35, thickness: 0.09, stations: lift(ROUND, 2, 3.35), plain: true },
    ],
    tailplane: { z: 0.3, x: -3.55, chord: 1.1, semispan: 1.7, thickness: 0.07, stations: ROUND, plain: true },
    fin: { x: -3.45, z: 0.25, height: 1.2, chord: 1.35, tipChord: 0.7, sweep: 0.45 },
    engines: [{ at: [2.6, 0, 0.05], prop: 1.4, blades: 2, radius: 0, length: 0, radial: false }],
    // The Warren truss, a zigzag of struts between the wings.
    struts: [
      [[0.2, 0.5, -0.42], [0.7, 1.35, 0.94], 0.07], [[0.7, 1.35, 0.94], [0.2, 2.75, -0.36], 0.07], [[0.2, 2.75, -0.36], [0.7, 3.3, 0.94], 0.07],
      [[-0.3, 0.5, -0.42], [0.1, 1.35, 0.94], 0.07], [[-0.3, 2.75, -0.36], [0.1, 3.3, 0.94], 0.07],
      [[0.9, 0.36, 0.42], [0.8, 0.6, 0.95], 0.06], [[0.9, 0.36, -0.5], [0.85, 0.95, -1.25], 0.1], [[0.1, 0.4, -0.5], [0.75, 0.95, -1.25], 0.07],
    ],
    wheels: { at: [0.85, 0.97, -1.3], radius: 0.36, spat: true },
    cockpit: { open: true, x: -1.0, z: 0.5, length: 0.75, width: 0.25, height: 0.34 },
  },
  bf109: {
    id: 'bf109', side: 'nat', paint: 'nat-grey', boxiness: 2.2,
    fuselage: [
      [-5.35, 0.03, 0.1, 0.08, 0.2], [-4.6, 0.11, 0.22, 0.2, 0.17], [-3.4, 0.23, 0.35, 0.36, 0.12], [-2.2, 0.34, 0.48, 0.5, 0.05],
      [-1.0, 0.41, 0.56, 0.6, 0], [0, 0.43, 0.54, 0.64, 0], [1.0, 0.42, 0.46, 0.62, 0], [1.9, 0.39, 0.4, 0.86, 0], [2.6, 0.32, 0.32, 0.8, 0], [2.85, 0.24, 0.24, 0.42, 0],
    ],
    wings: [{ z: -0.46, x: 0.75, chord: 2.15, semispan: 4.93, thickness: 0.125, ailerons: [0.5, 0.92],
      stations: [[0, 0, 1, 0], [0.12, 0.02, 0.97, 0.06], [0.9, 0.38, 0.56, 0.5], [0.97, 0.45, 0.48, 0.54], [1, 0.58, 0.34, 0.555]] }],
    tailplane: { z: 0.72, x: -4.15, chord: 0.95, semispan: 1.5, thickness: 0.08, plain: true,
      stations: [[0, 0, 1, 0], [0.88, 0.22, 0.66, 0], [1, 0.36, 0.42, 0]] },
    fin: { x: -4.0, z: 0.25, height: 1.2, chord: 1.35, tipChord: 0.65, sweep: 0.6 },
    engines: [{ at: [3.05, 0, 0.02], prop: 1.5, blades: 2, radius: 0, length: 0, radial: false }],
    struts: [[[-4.55, 0.12, 0.05], [-4.6, 0.95, 0.68], 0.05]],
    cockpit: { open: false, x: -0.65, z: 0.42, length: 2.0, width: 0.33, height: 0.5 },
  },
  ju52: {
    id: 'ju52', side: 'nat', paint: 'nat-grey', boxiness: 4,
    fuselage: [
      [-11.0, 0.1, 0.25, 0.15, 0.7], [-9, 0.45, 0.6, 0.55, 0.5], [-6.5, 0.75, 0.95, 0.95, 0.25], [-3.5, 0.9, 1.15, 1.25, 0.05],
      [0, 0.92, 1.2, 1.35, 0], [3.4, 0.92, 1.2, 1.35, 0], [4.6, 0.82, 0.95, 1.2, 0], [5.8, 0.68, 0.72, 0.8, 0.05],
    ],
    wings: [{ z: -0.95, x: 2.1, chord: 4.9, semispan: 14.6, thickness: 0.16, ailerons: [0.45, 0.96],
      stations: [[0, 0, 1, 0], [0.2, 0.25, 0.94, 0.2], [0.94, 2.65, 0.4, 1.55], [1, 3.0, 0.3, 1.66]] }],
    tailplane: { z: 0.95, x: -8.3, chord: 2.3, semispan: 4.8, thickness: 0.1, plain: true,
      stations: [[0, 0, 1, 0], [0.94, 0.35, 0.7, 0], [1, 0.5, 0.55, 0]] },
    fin: { x: -8.4, z: 0.8, height: 2.55, chord: 2.4, tipChord: 1.6, sweep: 0.6 },
    engines: [
      { at: [7.45, 0, 0.05], prop: 1.45, blades: 2, radius: 0.74, length: 1.5, radial: true },
      { at: [4.3, 3.9, -0.55], prop: 1.45, blades: 2, radius: 0.7, length: 2.4, radial: true },
      { at: [4.3, -3.9, -0.55], prop: 1.45, blades: 2, radius: 0.7, length: 2.4, radial: true },
    ],
    struts: [[[1.0, 1.6, -1.1], [1.0, 1.95, -2.35], 0.3], [[1.0, 0.7, -1.2], [1.0, 1.85, -2.35], 0.12]],
    wheels: { at: [1.0, 2.05, -2.45], radius: 0.6, spat: true },
    cockpit: { open: false, x: 4.0, z: 0.85, length: 1.7, width: 0.74, height: 0.62 },
  },
  he111: {
    id: 'he111', side: 'nat', paint: 'nat-splinter', boxiness: 2.1,
    fuselage: [
      [-9.9, 0.05, 0.15, 0.12, 0.45], [-8.2, 0.3, 0.42, 0.4, 0.35], [-5.5, 0.62, 0.72, 0.72, 0.2], [-2.5, 0.84, 0.95, 0.95, 0.05],
      [0.5, 0.88, 1.05, 1.02, 0], [2.6, 0.84, 1.0, 1.0, 0], [4.0, 0.74, 0.72, 0.9, -0.05], [5.6, 0.62, 0.55, 0.72, -0.12],
    ],
    wings: [{ z: -0.55, x: 2.3, chord: 5.2, semispan: 11.3, thickness: 0.14, ailerons: [0.55, 0.92],
      stations: [[0, 0, 1, 0], [0.22, 0.15, 0.95, 0.12], [0.5, 0.75, 0.75, 0.55], [0.75, 1.55, 0.53, 0.95], [0.92, 2.35, 0.31, 1.2], [1, 3.1, 0.1, 1.3]] }],
    tailplane: { z: 0.55, x: -7.0, chord: 2.3, semispan: 4.0, thickness: 0.09, plain: true,
      stations: [[0, 0, 1, 0], [0.5, 0.2, 0.86, 0], [0.8, 0.55, 0.6, 0], [1, 1.2, 0.2, 0]] },
    fin: { x: -7.0, z: 0.55, height: 2.3, chord: 2.7, tipChord: 0.9, sweep: 1.3 },
    engines: [
      { at: [4.75, 2.55, -0.35], prop: 1.7, blades: 3, radius: 0.55, length: 3.6, radial: false },
      { at: [4.75, -2.55, -0.35], prop: 1.7, blades: 3, radius: 0.55, length: 3.6, radial: false },
    ],
    struts: [],
    cockpit: { open: false, x: 3.1, z: 0.72, length: 2.3, width: 0.62, height: 0.62 },
    glassNose: { x: 5.55, length: 1.6, radius: 0.6, z: -0.15 },
  },
  spitfire: {
    id: 'spitfire', side: 'rep', paint: 'blue', boxiness: 2.1,
    fuselage: [
      [-5.9, 0.03, 0.1, 0.08, 0.3], [-5.0, 0.13, 0.26, 0.22, 0.24], [-3.8, 0.25, 0.42, 0.4, 0.14], [-2.4, 0.37, 0.58, 0.54, 0.05],
      [-1.2, 0.43, 0.62, 0.62, 0], [0, 0.45, 0.54, 0.64, 0], [1.2, 0.44, 0.5, 0.62, 0], [2.3, 0.4, 0.46, 0.58, 0], [3.1, 0.31, 0.34, 0.42, 0], [3.35, 0.25, 0.27, 0.32, 0],
    ],
    // The elliptical wing: chord follows an ellipse, the quarter-chord line stays straight.
    wings: [{ z: -0.42, x: 0.95, chord: 2.55, semispan: 5.6, thickness: 0.12, ailerons: [0.55, 0.9],
      stations: [[0, 0, 1, 0], [0.2, 0.03, 0.985, 0.1], [0.4, 0.1, 0.925, 0.21], [0.6, 0.23, 0.81, 0.32], [0.75, 0.4, 0.68, 0.41], [0.86, 0.58, 0.53, 0.47], [0.94, 0.8, 0.37, 0.51], [0.985, 1.02, 0.2, 0.535], [1, 1.2, 0.08, 0.54]] }],
    tailplane: { z: 0.36, x: -4.55, chord: 1.15, semispan: 1.65, thickness: 0.08, plain: true, stations: ROUND },
    fin: { x: -4.4, z: 0.3, height: 1.3, chord: 1.5, tipChord: 0.75, sweep: 0.65 },
    engines: [{ at: [3.5, 0, 0], prop: 1.62, blades: 4, radius: 0, length: 0, radial: false }],
    struts: [],
    cockpit: { open: false, x: -0.95, z: 0.5, length: 1.75, width: 0.33, height: 0.5 },
  },
  fw190: {
    id: 'fw190', side: 'nat', paint: 'red', boxiness: 2.1,
    fuselage: [
      [-5.6, 0.03, 0.12, 0.08, 0.3], [-4.7, 0.13, 0.27, 0.22, 0.24], [-3.4, 0.27, 0.42, 0.42, 0.13], [-2.0, 0.41, 0.58, 0.56, 0.04],
      [-0.8, 0.5, 0.6, 0.66, 0], [0.4, 0.56, 0.58, 0.68, 0], [1.4, 0.6, 0.6, 0.66, 0], [1.75, 0.6, 0.6, 0.64, 0],
    ],
    wings: [{ z: -0.4, x: 0.95, chord: 2.3, semispan: 5.25, thickness: 0.13, ailerons: [0.54, 0.95],
      stations: [[0, 0, 1, 0], [0.15, 0.02, 0.96, 0.07], [0.92, 0.32, 0.56, 0.44], [0.98, 0.42, 0.46, 0.47], [1, 0.52, 0.34, 0.48]] }],
    tailplane: { z: 0.42, x: -4.2, chord: 1.1, semispan: 1.83, thickness: 0.08, plain: true, stations: [[0, 0, 1, 0], [0.9, 0.25, 0.68, 0], [1, 0.4, 0.42, 0]] },
    fin: { x: -4.05, z: 0.35, height: 1.35, chord: 1.5, tipChord: 0.75, sweep: 0.55 },
    engines: [{ at: [2.85, 0, 0], prop: 1.65, blades: 3, radius: 0.65, length: 1.15, radial: true }],
    struts: [],
    cockpit: { open: false, x: -0.75, z: 0.5, length: 1.9, width: 0.34, height: 0.5 },
  },
  me262: {
    id: 'me262', side: 'nat', paint: 'red', boxiness: 2.5,
    fuselage: [
      [-5.4, 0.03, 0.1, 0.06, 0.45], [-4.3, 0.17, 0.3, 0.26, 0.34], [-3.0, 0.34, 0.48, 0.44, 0.2], [-1.6, 0.52, 0.6, 0.6, 0.07],
      [0, 0.62, 0.62, 0.68, 0], [1.4, 0.6, 0.56, 0.66, 0], [2.8, 0.47, 0.46, 0.55, 0], [4.0, 0.3, 0.33, 0.37, 0], [4.7, 0.16, 0.18, 0.2, 0], [5.0, 0.04, 0.05, 0.05, 0],
    ],
    wings: [{ z: -0.48, x: 1.15, chord: 2.45, semispan: 6.3, thickness: 0.11, ailerons: [0.55, 0.93],
      stations: [[0, 0, 1, 0], [0.3, 0.55, 0.76, 0.2], [0.93, 1.95, 0.42, 0.62], [1, 2.2, 0.26, 0.66]] }],
    tailplane: { z: 1.0, x: -4.0, chord: 1.15, semispan: 1.95, thickness: 0.08, plain: true, stations: [[0, 0, 1, 0], [0.9, 0.55, 0.55, 0], [1, 0.75, 0.35, 0]] },
    fin: { x: -3.6, z: 0.5, height: 1.75, chord: 1.95, tipChord: 0.7, sweep: 1.15 },
    engines: [
      { at: [1.75, 2.05, -0.62], prop: 0, blades: 0, radius: 0.44, length: 3.9, radial: false, jet: true },
      { at: [1.75, -2.05, -0.62], prop: 0, blades: 0, radius: 0.44, length: 3.9, radial: false, jet: true },
    ],
    struts: [],
    cockpit: { open: false, x: 0.15, z: 0.5, length: 2.1, width: 0.36, height: 0.52 },
  },
  b17: {
    id: 'b17', side: 'rep', paint: 'blue', boxiness: 2.1,
    fuselage: [
      [-11.6, 0.12, 0.3, 0.2, 0.55], [-10, 0.42, 0.6, 0.5, 0.45], [-7.5, 0.75, 0.9, 0.85, 0.28], [-4.5, 1.0, 1.15, 1.15, 0.1],
      [-1.5, 1.12, 1.28, 1.3, 0], [2, 1.13, 1.3, 1.32, 0], [4.8, 1.08, 1.2, 1.26, 0], [6.6, 0.98, 0.98, 1.12, -0.02], [8.0, 0.82, 0.78, 0.9, -0.06],
    ],
    wings: [{ z: -0.62, x: 3.3, chord: 5.8, semispan: 15.8, thickness: 0.16, ailerons: [0.58, 0.94],
      stations: [[0, 0, 1, 0], [0.12, 0.12, 0.96, 0.15], [0.9, 2.1, 0.45, 1.3], [0.97, 2.55, 0.33, 1.42], [1, 3.0, 0.18, 1.46]] }],
    tailplane: { z: 0.6, x: -8.0, chord: 3.0, semispan: 6.5, thickness: 0.1, plain: true, stations: ROUND },
    fin: { x: -6.2, z: 0.8, height: 3.7, chord: 5.0, tipChord: 1.7, sweep: 2.5 },
    engines: ([[3.4, 4.9], [-3.4, 4.9], [7.1, 4.45], [-7.1, 4.45]] as const).map(([y, x]) => ({ at: [x, y, Math.abs(y) > 5 ? -0.12 : -0.42] as [number, number, number], prop: 1.75, blades: 3, radius: 0.72, length: 2.3, radial: true })),
    struts: [],
    cockpit: { open: false, x: 5.6, z: 0.85, length: 2.4, width: 0.75, height: 0.72 },
    glassNose: { x: 7.95, length: 1.3, radius: 0.82, z: -0.06 },
  },
  ju87: {
    id: 'ju87', side: 'nat', paint: 'red', boxiness: 2.4,
    fuselage: [
      [-7.1, 0.04, 0.14, 0.1, 0.34], [-6.0, 0.17, 0.3, 0.26, 0.26], [-4.6, 0.32, 0.46, 0.44, 0.15], [-3.0, 0.45, 0.6, 0.6, 0.05],
      [-1.6, 0.52, 0.66, 0.7, 0], [0, 0.54, 0.62, 0.74, 0], [1.4, 0.52, 0.56, 0.78, 0], [2.6, 0.46, 0.5, 0.84, 0], [3.4, 0.4, 0.42, 0.76, 0], [3.65, 0.32, 0.34, 0.5, 0],
    ],
    // The bent "inverted gull" wing.
    wings: [{ z: -0.42, x: 0.95, chord: 3.0, semispan: 6.9, thickness: 0.14, ailerons: [0.55, 0.96],
      stations: [[0, 0, 1, 0], [0.12, 0, 1, -0.22], [0.27, 0.02, 0.97, -0.55], [0.36, 0.08, 0.93, -0.42], [0.94, 0.62, 0.55, 0.3], [0.985, 0.74, 0.46, 0.35], [1, 0.9, 0.32, 0.36]] }],
    tailplane: { z: 0.62, x: -5.3, chord: 1.35, semispan: 2.5, thickness: 0.09, plain: true, stations: [[0, 0, 1, 0], [0.95, 0.1, 0.86, 0], [1, 0.18, 0.74, 0]] },
    fin: { x: -5.4, z: 0.35, height: 1.6, chord: 1.6, tipChord: 0.95, sweep: 0.5 },
    engines: [{ at: [3.8, 0, 0], prop: 1.68, blades: 3, radius: 0, length: 0, radial: false }],
    struts: [[[0.35, 1.86, -0.95], [0.35, 1.86, -1.75], 0.34], [[-5.6, 0.12, 0.05], [-5.7, 1.3, 0.6], 0.06]],
    wheels: { at: [0.35, 1.86, -1.95], radius: 0.42, spat: true },
    cockpit: { open: false, x: -0.75, z: 0.55, length: 3.3, width: 0.42, height: 0.58 },
  },
  mosquito: {
    id: 'mosquito', side: 'rep', paint: 'blue', boxiness: 2.1,
    fuselage: [
      [-8.1, 0.04, 0.12, 0.1, 0.28], [-6.9, 0.2, 0.3, 0.27, 0.22], [-5.0, 0.42, 0.54, 0.52, 0.12], [-2.8, 0.6, 0.74, 0.76, 0.03],
      [-0.6, 0.68, 0.84, 0.86, 0], [1.4, 0.68, 0.82, 0.86, 0], [2.8, 0.62, 0.68, 0.8, -0.02], [3.8, 0.46, 0.48, 0.58, -0.06], [4.3, 0.26, 0.28, 0.32, -0.1], [4.5, 0.05, 0.06, 0.06, -0.12],
    ],
    wings: [{ z: -0.05, x: 1.75, chord: 4.1, semispan: 8.25, thickness: 0.14, ailerons: [0.58, 0.94],
      stations: [[0, 0, 1, 0], [0.24, 0.1, 0.9, 0.05], [0.9, 1.15, 0.42, 0.42], [0.97, 1.4, 0.3, 0.46], [1, 1.65, 0.15, 0.48]] }],
    tailplane: { z: 0.36, x: -6.3, chord: 1.65, semispan: 3.1, thickness: 0.09, plain: true, stations: [[0, 0, 1, 0], [0.9, 0.4, 0.6, 0], [1, 0.62, 0.34, 0]] },
    fin: { x: -6.0, z: 0.35, height: 2.15, chord: 2.0, tipChord: 0.85, sweep: 0.9 },
    engines: [
      { at: [3.75, 2.55, -0.22], prop: 1.83, blades: 3, radius: 0.52, length: 3.4, radial: false },
      { at: [3.75, -2.55, -0.22], prop: 1.83, blades: 3, radius: 0.52, length: 3.4, radial: false },
    ],
    struts: [],
    cockpit: { open: false, x: 1.75, z: 0.66, length: 2.2, width: 0.52, height: 0.6 },
  },
  me163: {
    id: 'me163', side: 'nat', paint: 'red', boxiness: 2.1,
    fuselage: [
      [-2.85, 0.2, 0.2, 0.22, 0.05], [-2.2, 0.34, 0.38, 0.4, 0.03], [-1.2, 0.52, 0.6, 0.6, 0], [0, 0.6, 0.7, 0.72, 0],
      [1.0, 0.58, 0.62, 0.7, 0], [1.9, 0.44, 0.42, 0.52, 0], [2.5, 0.24, 0.24, 0.28, -0.02], [2.8, 0.05, 0.05, 0.06, -0.04],
    ],
    // Tailless: swept wings carry all the controls.
    wings: [{ z: -0.15, x: 1.15, chord: 2.55, semispan: 4.65, thickness: 0.12, ailerons: [0.5, 0.94],
      stations: [[0, 0, 1, 0], [0.12, 0.25, 0.92, 0.01], [0.93, 2.0, 0.42, 0.08], [0.98, 2.15, 0.33, 0.085], [1, 2.35, 0.2, 0.09]] }],
    fin: { x: -1.0, z: 0.3, height: 1.5, chord: 1.95, tipChord: 0.85, sweep: 1.15 },
    engines: [{ at: [-2.85, 0, 0.05], prop: 0, blades: 0, radius: 0.2, length: 1, radial: false, rocket: true }],
    struts: [],
    cockpit: { open: false, x: 0.35, z: 0.55, length: 1.55, width: 0.36, height: 0.5 },
  },
  me323: {
    id: 'me323', side: 'nat', paint: 'red', boxiness: 4.5,
    fuselage: [
      [-17.4, 0.12, 0.35, 0.25, 1.05], [-14.5, 0.5, 0.75, 0.7, 0.85], [-10.5, 1.0, 1.25, 1.35, 0.5], [-6.0, 1.45, 1.75, 1.95, 0.15], [-1.5, 1.62, 1.95, 2.2, 0],
      [4.0, 1.65, 1.95, 2.25, 0], [7.6, 1.6, 1.85, 2.2, 0], [9.4, 1.35, 1.35, 1.9, -0.1], [10.5, 0.85, 0.7, 1.2, -0.3], [10.8, 0.3, 0.25, 0.4, -0.4],
    ],
    wings: [{ z: 1.75, x: 4.4, chord: 7.6, semispan: 27.6, thickness: 0.17, ailerons: [0.55, 0.96],
      stations: [[0, 0, 1, 0], [0.42, 0.3, 0.92, 0.35], [0.95, 2.6, 0.42, 1.2], [1, 3.1, 0.26, 1.27]] }],
    tailplane: { z: 1.55, x: -13.4, chord: 3.6, semispan: 8.2, thickness: 0.1, plain: true, stations: [[0, 0, 1, 0], [0.93, 0.9, 0.62, 0], [1, 1.3, 0.4, 0]] },
    fin: { x: -11.8, z: 1.3, height: 5.2, chord: 5.4, tipChord: 2.4, sweep: 2.4 },
    engines: ([5.2, -5.2, 9.7, -9.7, 14.2, -14.2] as const).map((y) => ({ at: [6.7 - Math.abs(y) * 0.05, y, 1.85 + Math.abs(y) * 0.025] as [number, number, number], prop: 1.65, blades: 3, radius: 0.72, length: 2.3, radial: true })),
    // Braces from the bottom of the fuselage to the wings.
    struts: [[[1.6, 1.5, -1.7], [2.2, 9.4, 1.55], 0.3], [[-0.6, 1.5, -1.7], [-1.0, 9.4, 1.6], 0.24]],
    wheels: { at: [4.4, 2.05, -2.25], radius: 0.62, spat: false, row: 5 },
    cockpit: { open: false, x: 7.4, z: 1.55, length: 2.3, width: 0.95, height: 0.85 },
  },
  // Built by zeppelin.ts; only the engines are used from here.
  zeppelin: {
    id: 'zeppelin', side: 'nat', paint: 'red', boxiness: 2, fuselage: [[-95, 0.1, 0.1, 0.1, 0], [95, 0.1, 0.1, 0.1, 0]], wings: [],
    fin: { x: -70, z: 6, height: 14, chord: 20, tipChord: 10, sweep: 8 },
    engines: ([[34, 12.5], [34, -12.5], [-30, 12.5], [-30, -12.5]] as const).map(([x, y]) => ({ at: [x, y, -13] as [number, number, number], prop: 3, blades: 4, radius: 1.3, length: 6, radial: false })),
    struts: [], cockpit: { open: false, x: 48, z: -17, length: 6, width: 1.6, height: 1 },
  },
};
