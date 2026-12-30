// Shapes of the coded aircraft, in metres in the body frame (+X forward, +Y left, +Z up, origin near
// the centre of gravity). Drawn from the types' published dimensions; details are simplified.
import type { PlaneId, Side } from './specs';
import type { Paint } from './livery';
import type { Detail } from './details/format';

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
  /** Inline engines: where the first exhaust stub is (x), if not right behind the propeller; null = none. */
  exhaust?: number | null;
  /** Propeller at the rear, pushing. */
  pusher?: boolean;
  /** Ring-shaped radiator behind the propeller: its radius. */
  ring?: number;
}

/** Another body: a tail boom, a radiator, a gondola. On both sides if it isn't on the centre line. */
export interface BodyShape {
  y: number;
  sections: Section[];
  /** Open at the front. */
  intake?: boolean;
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
  fin: { x: number; z: number; height: number; chord: number; tipChord: number; sweep: number; /** Two fins, this far from the centre. */ y?: number; /** Height of the part below. */ below?: number; /** Flying wings have none: it is buried in the body. */ hidden?: boolean };
  engines: EngineShape[];
  bodies?: BodyShape[];
  /** Streamlined struts: from, to, thickness; mirrored to both sides. */
  struts: [from: [number, number, number], to: [number, number, number], width: number][];
  wheels?: { at: [number, number, number]; radius: number; spat: boolean; row?: number }; // row: wheels one behind the other
  /** Has no tail wheel. */
  noseWheel?: boolean;
  /** Open cockpit (windscreen and pilot) or a glazed canopy: centre, length, half-width, height. */
  cockpit: { open: boolean; /** One clear piece, no frames behind the windscreen. */ bubble?: boolean; x: number; z: number; length: number; width: number; height: number };
  /** Extra glazing on a bomber's nose. */
  glassNose?: { x: number; length: number; radius: number; z: number };
  /** How it really looks (details/), put in by models.ts: only for drawing. */
  detail?: Detail | null;
}

const ROUND: [number, number, number, number][] = [
  [0, 0, 1, 0], [0.75, 0.02, 0.98, 0], [0.88, 0.07, 0.9, 0], [0.96, 0.2, 0.68, 0], [1, 0.42, 0.34, 0],
];
const lift = (st: [number, number, number, number][], dihedral: number, semispan: number): [number, number, number, number][] =>
  st.map(([s, dx, c, h]) => [s, dx, c, h + s * semispan * Math.tan((dihedral * Math.PI) / 180)]);

const DRAWN: Record<Exclude<PlaneId, 'titan' | 'hydra'>, PlaneShape> = {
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
    cockpit: { open: false, x: -0.16, z: 0.42, length: 2.0, width: 0.33, height: 0.5 },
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
      { at: [5.3, 3.9, -0.55], prop: 1.45, blades: 2, radius: 0.7, length: 2.4, radial: true },
      { at: [5.3, -3.9, -0.55], prop: 1.45, blades: 2, radius: 0.7, length: 2.4, radial: true },
    ],
    struts: [[[1.0, 1.6, -1.1], [1.0, 1.95, -2.35], 0.3], [[1.0, 0.7, -1.2], [1.0, 1.85, -2.35], 0.12]],
    wheels: { at: [1.0, 2.05, -2.45], radius: 0.6, spat: true },
    cockpit: { open: false, x: 4.68, z: 0.85, length: 1.7, width: 0.74, height: 0.62 },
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
    cockpit: { open: false, x: 2.22, z: 0.72, length: 2.3, width: 0.62, height: 0.62 },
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
    cockpit: { open: false, x: -0.24, z: 0.5, length: 1.75, width: 0.33, height: 0.5 },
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
      { at: [1.75, 2.29, -0.62], prop: 0, blades: 0, radius: 0.44, length: 3.9, radial: false, jet: true },
      { at: [1.75, -2.29, -0.62], prop: 0, blades: 0, radius: 0.44, length: 3.9, radial: false, jet: true },
    ],
    struts: [],
    cockpit: { open: false, x: 0.4, z: 0.5, length: 2.1, width: 0.36, height: 0.52 },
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
    engines: ([[3.03, 4.9], [-3.03, 4.9], [6.5, 4.45], [-6.5, 4.45]] as const).map(([y, x]) => ({ at: [x, y, Math.abs(y) > 5 ? -0.12 : -0.42] as [number, number, number], prop: 1.75, blades: 3, radius: 0.72, length: 2.3, radial: true })),
    struts: [],
    cockpit: { open: false, x: 4.31, z: 0.85, length: 2.4, width: 0.75, height: 0.72 },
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
    cockpit: { open: false, x: 0.1, z: 0.55, length: 3.3, width: 0.42, height: 0.58 },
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
      { at: [3.94, 2.42, -0.22], prop: 1.83, blades: 3, radius: 0.52, length: 3.4, radial: false },
      { at: [3.94, -2.42, -0.22], prop: 1.83, blades: 3, radius: 0.52, length: 3.4, radial: false },
    ],
    struts: [],
    cockpit: { open: false, x: 1.75, z: 0.66, length: 2.2, width: 0.52, height: 0.6 },
  },
  f4u: {
    id: 'f4u', side: 'rep', paint: 'blue', boxiness: 2,
    fuselage: [
      [-6.5, 0.03, 0.1, 0.08, 0.2], [-5.5, 0.16, 0.26, 0.24, 0.17], [-4.0, 0.33, 0.45, 0.46, 0.1], [-2.4, 0.48, 0.6, 0.6, 0.04],
      [-0.9, 0.58, 0.64, 0.68, 0], [0.5, 0.63, 0.63, 0.69, 0], [1.7, 0.66, 0.66, 0.68, 0], [2.2, 0.66, 0.66, 0.66, 0],
    ],
    // The gull wing: down to the wheels, then up, for the largest propeller of its time.
    wings: [{ z: -0.28, x: 1.35, chord: 2.75, semispan: 6.25, thickness: 0.14, ailerons: [0.58, 0.94],
      stations: [[0, 0, 1, 0], [0.1, 0, 1, -0.04], [0.2, 0, 0.99, -0.33], [0.29, 0.01, 0.97, -0.62], [0.36, 0.04, 0.94, -0.6], [0.6, 0.18, 0.8, -0.32], [0.88, 0.42, 0.6, 0.0], [0.95, 0.6, 0.46, 0.08], [0.985, 0.78, 0.3, 0.12], [1, 0.95, 0.14, 0.14]] }],
    tailplane: { z: 0.42, x: -4.75, chord: 1.35, semispan: 2.5, thickness: 0.08, plain: true, stations: ROUND },
    fin: { x: -4.0, z: 0.3, height: 1.6, chord: 1.75, tipChord: 0.75, sweep: 0.7 },
    engines: [{ at: [3.35, 0, 0], prop: 2.0, blades: 4, radius: 0.7, length: 1.2, radial: true }],
    struts: [],
    cockpit: { open: false, bubble: true, x: -1.2, z: 0.52, length: 2.0, width: 0.37, height: 0.56 },
  },

  hurricane: {
    id: 'hurricane', side: 'rep', paint: 'blue', boxiness: 2.2,
    fuselage: [
      [-5.6, 0.04, 0.2, 0.45, -0.1], [-4.4, 0.28, 0.27, 0.6, -0.08], [-3.0, 0.45, 0.48, 0.7, -0.08], [-1.5, 0.55, 0.65, 0.77, -0.1],
      [0, 0.55, 0.6, 0.78, -0.1], [1.37, 0.54, 0.56, 0.73, -0.1], [2.2, 0.45, 0.48, 0.56, -0.07], [2.65, 0.34, 0.31, 0.32, -0.01],
    ],
    wings: [{ z: -0.62, x: 1.19, chord: 2.6, semispan: 6.095, thickness: 0.17, ailerons: [0.53, 0.91],
      stations: [[0, 0, 1, 0], [0.24, 0, 0.92, 0], [0.82, 0.34, 0.55, 0.2], [0.93, 0.43, 0.43, 0.23], [0.98, 0.66, 0.23, 0.24], [1, 0.9, 0.06, 0.25]] }],
    tailplane: { z: 0.08, x: -4.6, chord: 1.2, semispan: 1.65, thickness: 0.09, stations: ROUND, plain: true },
    fin: { x: -4.4, z: 0.2, height: 1.13, chord: 1.8, tipChord: 0.7, sweep: 0.9 },
    engines: [{ at: [2.85, 0, 0], prop: 1.7, blades: 3, radius: 0, length: 0, radial: false, exhaust: 2.35 }],
    bodies: [{ y: 0, intake: true, sections: [[-1.2, 0.34, 0.06, 0.08, -0.93], [-0.4, 0.47, 0.18, 0.2, -1.07], [0.03, 0.45, 0.16, 0.16, -1.04]] }],
    struts: [],
    cockpit: { open: false, x: -0.5, z: 0.4, length: 1.7, width: 0.35, height: 0.38 },
  },
  p47: {
    id: 'p47', side: 'rep', paint: 'blue', boxiness: 2,
    fuselage: [
      [-7.2, 0.04, 0.1, 0.1, 0.2], [-6.0, 0.2, 0.4, 0.4, 0.08], [-4.5, 0.44, 0.7, 0.7, 0.04], [-3.0, 0.62, 0.95, 0.96, 0.04], [-1.9, 0.67, 1.1, 1.08, 0.07],
      [-1.0, 0.685, 0.78, 1.16, 0.08], [0.5, 0.7, 0.75, 1.23, 0.08], [1.7, 0.72, 0.76, 1.2, 0.05], [2.7, 0.68, 0.7, 1.03, 0], [3.05, 0.56, 0.6, 0.76, -0.1],
    ],
    // Nearly an ellipse, with a straight front.
    wings: [{ z: -0.565, x: 1.355, chord: 2.88, semispan: 6.215, thickness: 0.12, ailerons: [0.54, 0.94],
      stations: [[0, 0, 1, 0], [0.32, 0.03, 0.94, 0.19], [0.56, 0.07, 0.83, 0.33], [0.8, 0.1, 0.64, 0.47], [0.93, 0.2, 0.43, 0.55], [0.985, 0.42, 0.21, 0.575], [1, 0.62, 0.06, 0.58]] }],
    tailplane: { z: 0.26, x: -5.35, chord: 1.6, semispan: 2.5, thickness: 0.08, plain: true, stations: ROUND },
    fin: { x: -5.3, z: 0.6, height: 1.5, chord: 1.9, tipChord: 0.7, sweep: 0.9 },
    engines: [{ at: [3.22, 0, 0], prop: 1.83, blades: 4, radius: 0.71, length: 1.5, radial: true }],
    struts: [],
    cockpit: { open: false, x: -0.72, z: 0.73, length: 2.1, width: 0.42, height: 0.55 },
  },
  bf110: {
    id: 'bf110', side: 'nat', paint: 'red', boxiness: 2.6,
    fuselage: [
      [-8.0, 0.04, 0.05, 0.05, 0.21], [-7.0, 0.17, 0.28, 0.34, 0], [-5.0, 0.28, 0.51, 0.4, -0.08], [-3.0, 0.4, 0.71, 0.44, -0.16], [-1.4, 0.46, 0.84, 0.46, -0.23],
      [0.5, 0.47, 0.68, 0.47, -0.25], [2.1, 0.47, 0.72, 0.46, -0.25], [3.1, 0.38, 0.55, 0.43, -0.22], [3.7, 0.23, 0.31, 0.28, -0.2], [3.95, 0.06, 0.1, 0.08, -0.19],
    ],
    wings: [{ z: -0.42, x: 1.38, chord: 3.5, semispan: 8.1, thickness: 0.15, ailerons: [0.52, 0.97],
      stations: [[0, 0, 1, 0], [0.12, 0.12, 0.93, 0.045], [0.62, 0.56, 0.6, 0.29], [0.975, 0.88, 0.36, 0.5], [1, 1.1, 0.2, 0.51]] }],
    tailplane: { z: 0.24, x: -6.53, chord: 1.43, semispan: 2.2, thickness: 0.09, plain: true, stations: [[0, 0, 1, 0], [0.8, 0.14, 0.91, 0], [1, 0.18, 0.57, 0]] },
    fin: { x: -6.68, z: 0, height: 1.13, chord: 1.25, tipChord: 0.6, sweep: 0.45, y: 2.225, below: 0.35 },
    engines: [
      { at: [2.76, 2.3, -0.37], prop: 1.58, blades: 3, radius: 0.48, length: 3.9, radial: false, exhaust: 2.15 },
      { at: [2.76, -2.3, -0.37], prop: 1.58, blades: 3, radius: 0.48, length: 3.9, radial: false, exhaust: 2.15 },
    ],
    struts: [],
    cockpit: { open: false, x: 1.18, z: 0.35, length: 3.4, width: 0.39, height: 0.47 },
  },
  he162: {
    id: 'he162', side: 'nat', paint: 'red', boxiness: 2.1,
    fuselage: [
      [-4.45, 0.02, 0.03, 0.03, 0.08], [-3.5, 0.2, 0.2, 0.17, 0.04], [-2.1, 0.32, 0.5, 0.29, 0], [-1.0, 0.43, 0.64, 0.32, -0.08], [0.5, 0.53, 0.7, 0.38, -0.16],
      [2.0, 0.525, 0.6, 0.42, -0.18], [3.2, 0.44, 0.47, 0.4, -0.18], [4.0, 0.3, 0.33, 0.32, -0.17], [4.35, 0.19, 0.22, 0.2, -0.17], [4.53, 0.04, 0.05, 0.05, -0.165],
    ],
    // The tips are bent down.
    wings: [{ z: 0.2, x: 1.05, chord: 2.35, semispan: 3.6, thickness: 0.12, ailerons: [0.59, 0.89],
      stations: [[0, 0, 1, 0], [0.28, 0, 0.79, 0.08], [0.56, 0, 0.61, 0.185], [0.9, 0, 0.4, 0.277], [0.945, 0.03, 0.34, 0.21], [1, 0.3, 0.06, 0.015]] }],
    tailplane: { z: 0.07, x: -3.54, chord: 0.82, semispan: 1.66, thickness: 0.1, plain: true, stations: [[0, 0, 1, 0], [1, 0, 1, 0.41]] },
    fin: { x: -3.53, z: 0.48, height: 0.83, chord: 0.86, tipChord: 0.75, sweep: 0.05, y: 1.66, below: 0.6 },
    engines: [{ at: [1.7, 0, 0.9], prop: 0, blades: 0, radius: 0.37, length: 3.2, radial: false, jet: true }],
    struts: [], noseWheel: true,
    cockpit: { open: false, bubble: true, x: 2.6, z: 0.28, length: 1.5, width: 0.36, height: 0.38 },
  },

  ho229: {
    id: 'ho229', side: 'nat', paint: 'red', boxiness: 2,
    fuselage: [
      [-3.3, 0.04, 0.04, 0.04, 0.02], [-2.6, 0.5, 0.17, 0.15, 0.02], [-1.6, 1.0, 0.36, 0.3, 0.02], [-0.4, 1.2, 0.5, 0.42, 0.01],
      [0.8, 1.15, 0.52, 0.45, 0], [1.8, 0.88, 0.42, 0.4, 0], [2.6, 0.5, 0.27, 0.28, -0.02], [3.1, 0.06, 0.07, 0.07, -0.04],
    ],
    wings: [{ z: 0, x: 2.2, chord: 4.6, semispan: 8.4, thickness: 0.13, ailerons: [0.48, 0.94],
      stations: [[0, 0, 1, 0], [0.12, 0.55, 0.86, 0.02], [0.93, 4.35, 0.24, 0.26], [0.98, 4.65, 0.17, 0.28], [1, 4.9, 0.09, 0.285]] }],
    fin: { x: -1.2, z: -0.06, height: 0.12, chord: 0.4, tipChord: 0.3, sweep: 0.05, hidden: true },
    engines: [
      { at: [1.95, 0.68, 0.16], prop: 0, blades: 0, radius: 0.43, length: 3.6, radial: false, jet: true },
      { at: [1.95, -0.68, 0.16], prop: 0, blades: 0, radius: 0.43, length: 3.6, radial: false, jet: true },
    ],
    struts: [], noseWheel: true,
    cockpit: { open: false, bubble: true, x: 1.35, z: 0.42, length: 1.9, width: 0.35, height: 0.5 },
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
    cockpit: { open: false, x: 1.2, z: 0.55, length: 1.55, width: 0.36, height: 0.5 },
  },
  p51: {
    id: 'p51', side: 'rep', paint: 'blue', boxiness: 2.4,
    fuselage: [
      [-6.1, 0.03, 0.12, 0.1, 0.3], [-5.1, 0.14, 0.28, 0.26, 0.22], [-3.8, 0.27, 0.42, 0.44, 0.12], [-2.4, 0.38, 0.52, 0.6, 0.04],
      [-1.0, 0.44, 0.56, 0.66, 0], [0.3, 0.45, 0.55, 0.64, 0], [1.5, 0.43, 0.48, 0.6, 0], [2.5, 0.38, 0.42, 0.56, 0], [3.1, 0.3, 0.32, 0.42, 0], [3.35, 0.25, 0.26, 0.3, 0],
    ],
    wings: [{ z: -0.5, x: 1.05, chord: 2.75, semispan: 5.64, thickness: 0.12, ailerons: [0.56, 0.95],
      stations: [[0, -0.15, 1.05, 0], [0.18, 0.12, 0.93, 0.09], [0.96, 0.62, 0.5, 0.47], [1, 0.72, 0.42, 0.49]] }],
    tailplane: { z: 0.4, x: -4.55, chord: 1.2, semispan: 2.0, thickness: 0.08, plain: true, stations: [[0, 0, 1, 0], [0.94, 0.3, 0.62, 0], [1, 0.38, 0.5, 0]] },
    fin: { x: -4.35, z: 0.35, height: 1.5, chord: 1.65, tipChord: 0.85, sweep: 0.6 },
    engines: [{ at: [3.5, 0, 0], prop: 1.7, blades: 4, radius: 0, length: 0, radial: false }],
    // The radiator under the belly.
    bodies: [{ y: 0, intake: true, sections: [[-3.5, 0.12, 0.1, 0.06, -0.42], [-2.6, 0.26, 0.2, 0.26, -0.56], [-1.4, 0.32, 0.25, 0.36, -0.62], [-0.3, 0.3, 0.16, 0.24, -0.76]] }],
    struts: [],
    cockpit: { open: false, bubble: true, x: -0.4, z: 0.44, length: 2.5, width: 0.35, height: 0.58 },
  },
  p38: {
    id: 'p38', side: 'rep', paint: 'blue', boxiness: 2.1,
    // Only the pilot's pod; the engines are in the booms, which carry the tail.
    fuselage: [
      [-2.7, 0.04, 0.06, 0.06, 0.02], [-1.9, 0.26, 0.32, 0.3, 0.02], [-0.8, 0.43, 0.56, 0.52, 0], [0.4, 0.5, 0.62, 0.64, 0],
      [1.6, 0.48, 0.54, 0.64, 0], [2.7, 0.36, 0.38, 0.5, -0.04], [3.4, 0.2, 0.22, 0.28, -0.08], [3.65, 0.05, 0.05, 0.06, -0.1],
    ],
    wings: [{ z: -0.22, x: 1.45, chord: 3.1, semispan: 7.92, thickness: 0.14, ailerons: [0.6, 0.95],
      stations: [[0, 0, 1, 0], [0.31, 0.2, 0.87, 0.08], [0.94, 0.95, 0.44, 0.7], [0.98, 1.12, 0.33, 0.74], [1, 1.35, 0.16, 0.75]] }],
    tailplane: { z: 0.12, x: -6.75, chord: 1.05, semispan: 3.3, thickness: 0.08, plain: true, stations: [[0, 0, 1, 0], [0.93, 0, 1, 0], [1, 0.2, 0.6, 0]] },
    fin: { x: -6.35, z: 0.05, height: 1.3, chord: 1.65, tipChord: 0.8, sweep: 0.55, y: 2.44, below: 0.85 },
    engines: [2.44, -2.44].map((y) => ({ at: [3.05, y, -0.08] as [number, number, number], prop: 1.75, blades: 3, radius: 0, length: 0, radial: false, exhaust: null })),
    bodies: [
      { y: 2.44, sections: [[-7.95, 0.05, 0.12, 0.1, 0.05], [-6.6, 0.17, 0.24, 0.22, 0.03], [-4.6, 0.26, 0.32, 0.32, 0], [-2.6, 0.36, 0.42, 0.44, -0.03], [-0.6, 0.4, 0.5, 0.5, -0.06], [1.2, 0.42, 0.46, 0.6, -0.08], [2.3, 0.38, 0.38, 0.6, -0.08], [2.9, 0.26, 0.26, 0.34, -0.08]] },
      // Radiators on both sides of each boom.
      { y: 2.84, sections: [[-4.4, 0.03, 0.08, 0.08, -0.03], [-3.7, 0.12, 0.24, 0.24, -0.03], [-3.0, 0.16, 0.26, 0.26, -0.03]], intake: true },
      { y: 2.04, sections: [[-4.4, 0.03, 0.08, 0.08, -0.03], [-3.7, 0.12, 0.24, 0.24, -0.03], [-3.0, 0.16, 0.26, 0.26, -0.03]], intake: true },
    ],
    struts: [], noseWheel: true,
    cockpit: { open: false, x: 0.88, z: 0.5, length: 2.3, width: 0.4, height: 0.56 },
  },
  bf109g: {
    id: 'bf109g', side: 'nat', paint: 'red', boxiness: 2.2,
    fuselage: [
      [-5.6, 0.03, 0.1, 0.08, 0.22], [-4.8, 0.12, 0.23, 0.21, 0.18], [-3.5, 0.24, 0.37, 0.38, 0.12], [-2.2, 0.35, 0.5, 0.52, 0.05],
      [-1.0, 0.42, 0.56, 0.62, 0], [0, 0.44, 0.54, 0.66, 0], [1.0, 0.45, 0.5, 0.64, 0], [2.0, 0.41, 0.46, 0.6, 0], [2.8, 0.33, 0.36, 0.44, 0], [3.1, 0.26, 0.27, 0.3, 0],
    ],
    wings: [{ z: -0.46, x: 0.8, chord: 2.15, semispan: 4.96, thickness: 0.125, ailerons: [0.52, 0.92],
      stations: [[0, 0, 1, 0], [0.12, 0.02, 0.97, 0.06], [0.88, 0.36, 0.57, 0.49], [0.95, 0.46, 0.46, 0.53], [0.985, 0.6, 0.31, 0.55], [1, 0.76, 0.14, 0.555]] }],
    tailplane: { z: 0.55, x: -4.3, chord: 0.98, semispan: 1.5, thickness: 0.08, plain: true, stations: ROUND },
    fin: { x: -4.15, z: 0.28, height: 1.3, chord: 1.4, tipChord: 0.7, sweep: 0.5 },
    engines: [{ at: [3.25, 0, 0.02], prop: 1.5, blades: 3, radius: 0, length: 0, radial: false }],
    // Oil cooler under the nose and a radiator under each wing.
    bodies: [
      { y: 0, intake: true, sections: [[1.3, 0.1, 0.1, 0.04, -0.52], [2.0, 0.21, 0.14, 0.14, -0.6], [2.6, 0.2, 0.12, 0.13, -0.54]] },
      { y: 1.35, intake: true, sections: [[-1.15, 0.2, 0.04, 0.03, -0.44], [-0.7, 0.36, 0.09, 0.1, -0.46], [-0.15, 0.37, 0.09, 0.12, -0.47]] },
    ],
    struts: [],
    cockpit: { open: false, x: -0.06, z: 0.42, length: 1.9, width: 0.33, height: 0.5 },
  },
  yak3: {
    id: 'yak3', side: 'rep', paint: 'blue', boxiness: 2.2,
    fuselage: [
      [-5.3, 0.03, 0.1, 0.08, 0.24], [-4.5, 0.12, 0.24, 0.2, 0.18], [-3.3, 0.24, 0.36, 0.36, 0.1], [-2.0, 0.36, 0.47, 0.5, 0.03],
      [-0.8, 0.41, 0.52, 0.58, 0], [0.3, 0.42, 0.52, 0.58, 0], [1.3, 0.41, 0.47, 0.56, 0], [2.2, 0.36, 0.4, 0.48, 0], [2.8, 0.28, 0.3, 0.34, 0], [3.0, 0.24, 0.25, 0.28, 0],
    ],
    wings: [{ z: -0.42, x: 0.95, chord: 2.35, semispan: 4.6, thickness: 0.125, ailerons: [0.55, 0.93],
      stations: [[0, -0.1, 1.04, 0], [0.16, 0.06, 0.92, 0.07], [0.86, 0.5, 0.52, 0.42], [0.94, 0.62, 0.41, 0.46], [0.985, 0.78, 0.26, 0.48], [1, 0.95, 0.1, 0.485]] }],
    tailplane: { z: 0.38, x: -4.0, chord: 1.05, semispan: 1.6, thickness: 0.08, plain: true, stations: ROUND },
    fin: { x: -3.85, z: 0.28, height: 1.25, chord: 1.4, tipChord: 0.65, sweep: 0.65 },
    engines: [{ at: [3.15, 0, 0], prop: 1.5, blades: 3, radius: 0, length: 0, radial: false }],
    bodies: [{ y: 0, intake: true, sections: [[-2.6, 0.12, 0.1, 0.05, -0.38], [-1.9, 0.26, 0.18, 0.18, -0.48], [-1.0, 0.31, 0.18, 0.22, -0.55], [-0.4, 0.29, 0.12, 0.16, -0.6]] }],
    struts: [],
    cockpit: { open: false, bubble: true, x: -0.1, z: 0.42, length: 2.1, width: 0.33, height: 0.5 },
  },
  zero: {
    id: 'zero', side: 'nat', paint: 'red', boxiness: 2,
    fuselage: [
      [-6.0, 0.02, 0.05, 0.05, 0.16], [-5.1, 0.12, 0.2, 0.18, 0.14], [-3.8, 0.26, 0.38, 0.36, 0.09], [-2.3, 0.4, 0.52, 0.52, 0.03],
      [-0.9, 0.49, 0.56, 0.6, 0], [0.4, 0.53, 0.54, 0.6, 0], [1.4, 0.55, 0.55, 0.58, 0], [1.75, 0.55, 0.55, 0.56, 0],
    ],
    wings: [{ z: -0.4, x: 1.05, chord: 2.55, semispan: 5.5, thickness: 0.125, ailerons: [0.5, 0.92],
      stations: [[0, 0, 1, 0], [0.25, 0.08, 0.9, 0.14], [0.84, 0.42, 0.55, 0.52], [0.93, 0.58, 0.43, 0.58], [0.98, 0.78, 0.27, 0.61], [1, 0.98, 0.1, 0.62]] }],
    tailplane: { z: 0.28, x: -4.45, chord: 1.2, semispan: 2.05, thickness: 0.08, plain: true, stations: ROUND },
    fin: { x: -4.2, z: 0.2, height: 1.45, chord: 1.6, tipChord: 0.6, sweep: 0.85 },
    engines: [{ at: [2.75, 0, 0], prop: 1.52, blades: 3, radius: 0.6, length: 1.05, radial: true }],
    struts: [],
    // The long greenhouse canopy.
    cockpit: { open: false, x: -0.08, z: 0.46, length: 2.9, width: 0.37, height: 0.56 },
  },
  do335: {
    id: 'do335', side: 'nat', paint: 'red', boxiness: 2.1,
    fuselage: [
      [-7.0, 0.22, 0.24, 0.24, 0.12], [-6.0, 0.34, 0.4, 0.38, 0.1], [-4.4, 0.5, 0.6, 0.62, 0.06], [-2.4, 0.62, 0.76, 0.84, 0],
      [-0.4, 0.66, 0.84, 0.9, 0], [1.6, 0.65, 0.8, 0.88, 0], [3.4, 0.62, 0.7, 0.78, 0], [4.8, 0.62, 0.64, 0.66, 0], [5.75, 0.58, 0.58, 0.58, 0],
    ],
    wings: [{ z: -0.42, x: 2.0, chord: 3.9, semispan: 6.9, thickness: 0.14, ailerons: [0.56, 0.94],
      stations: [[0, 0, 1, 0], [0.12, 0.2, 0.93, 0.07], [0.94, 1.75, 0.42, 0.68], [1, 2.05, 0.27, 0.72]] }],
    tailplane: { z: 0.2, x: -4.75, chord: 1.6, semispan: 2.8, thickness: 0.09, plain: true, stations: [[0, 0, 1, 0], [0.92, 0.6, 0.58, 0], [1, 0.8, 0.38, 0]] },
    // Fins above and below: the lower one keeps the rear propeller off the runway.
    fin: { x: -4.3, z: 0.4, height: 1.95, chord: 2.1, tipChord: 0.95, sweep: 1.0, below: 1.95 },
    engines: [
      { at: [5.95, 0, 0], prop: 1.75, blades: 3, radius: 0, length: 0, radial: false, exhaust: 4.3, ring: 0.52 },
      { at: [-7.1, 0, 0.12], prop: 1.65, blades: 3, radius: 0, length: 0, radial: false, exhaust: -1.5, pusher: true },
    ],
    bodies: [{ y: 0, intake: true, sections: [[-4.6, 0.2, 0.1, 0.06, -0.55], [-3.4, 0.36, 0.2, 0.26, -0.72], [-2.0, 0.42, 0.2, 0.3, -0.86], [-1.2, 0.38, 0.12, 0.2, -0.94]] }],
    struts: [], noseWheel: true,
    cockpit: { open: false, x: 1.93, z: 0.68, length: 2.4, width: 0.42, height: 0.6 },
  },
  sm79: {
    id: 'sm79', side: 'nat', paint: 'red', boxiness: 3,
    fuselage: [
      [-9.3, 0.06, 0.2, 0.14, 0.5], [-7.8, 0.3, 0.46, 0.4, 0.4], [-5.4, 0.6, 0.74, 0.74, 0.22], [-2.6, 0.82, 0.98, 1.02, 0.06],
      [0.4, 0.9, 1.08, 1.12, 0], [2.6, 0.9, 1.06, 1.1, 0], [4.0, 0.82, 0.86, 0.98, 0], [5.0, 0.68, 0.68, 0.74, 0],
    ],
    wings: [{ z: -0.62, x: 2.55, chord: 4.55, semispan: 10.6, thickness: 0.15, ailerons: [0.55, 0.93],
      stations: [[0, 0, 1, 0], [0.24, 0.2, 0.9, 0.14], [0.9, 1.35, 0.44, 0.62], [0.97, 1.75, 0.28, 0.68], [1, 2.15, 0.12, 0.7]] }],
    tailplane: { z: 0.6, x: -6.4, chord: 2.3, semispan: 3.9, thickness: 0.09, plain: true, stations: ROUND },
    fin: { x: -6.3, z: 0.5, height: 2.3, chord: 2.7, tipChord: 1.2, sweep: 1.1 },
    engines: [
      { at: [6.35, 0, 0], prop: 1.6, blades: 3, radius: 0.72, length: 1.35, radial: true },
      { at: [4.5, 2.6, -0.55], prop: 1.6, blades: 3, radius: 0.7, length: 2.3, radial: true },
      { at: [4.5, -2.6, -0.55], prop: 1.6, blades: 3, radius: 0.7, length: 2.3, radial: true },
    ],
    // The hump that gave it its nickname, "gobbo", and the bomb aimer's gondola.
    bodies: [
      { y: 0, sections: [[-2.9, 0.3, 0.12, 0.3, 0.85], [-1.7, 0.5, 0.42, 0.4, 1.05], [-0.2, 0.55, 0.62, 0.4, 1.05], [1.4, 0.56, 0.6, 0.4, 1.05], [2.4, 0.5, 0.3, 0.4, 1.02]] },
      { y: 0, sections: [[-4.2, 0.2, 0.3, 0.08, -0.72], [-3.0, 0.4, 0.4, 0.4, -0.95], [-1.4, 0.45, 0.4, 0.5, -1.02], [-0.3, 0.3, 0.3, 0.12, -1.0]] },
    ],
    struts: [],
    cockpit: { open: false, x: 2.4, z: 0.9, length: 2.0, width: 0.66, height: 0.66 },
  },
  sb2: {
    id: 'sb2', side: 'rep', paint: 'blue', boxiness: 2.2,
    fuselage: [
      [-7.0, 0.05, 0.14, 0.1, 0.35], [-6.0, 0.2, 0.32, 0.28, 0.3], [-4.2, 0.4, 0.54, 0.5, 0.18], [-2.0, 0.54, 0.7, 0.68, 0.05],
      [0.4, 0.58, 0.76, 0.74, 0], [2.2, 0.56, 0.72, 0.72, 0], [3.4, 0.5, 0.52, 0.66, -0.02], [4.3, 0.44, 0.42, 0.52, -0.05],
    ],
    wings: [{ z: -0.2, x: 1.75, chord: 3.9, semispan: 10.15, thickness: 0.13, ailerons: [0.55, 0.93],
      stations: [[0, 0, 1, 0], [0.26, 0.1, 0.94, 0.03], [0.85, 0.95, 0.5, 0.62], [0.95, 1.25, 0.34, 0.74], [1, 1.75, 0.1, 0.8]] }],
    tailplane: { z: 0.45, x: -4.7, chord: 1.95, semispan: 3.2, thickness: 0.09, plain: true, stations: ROUND },
    fin: { x: -4.9, z: 0.45, height: 1.9, chord: 2.2, tipChord: 0.95, sweep: 0.95 },
    // Flat radiators in front of the engines, like radials from afar.
    engines: [
      { at: [3.55, 2.55, -0.18], prop: 1.65, blades: 2, radius: 0.55, length: 3.3, radial: true },
      { at: [3.55, -2.55, -0.18], prop: 1.65, blades: 2, radius: 0.55, length: 3.3, radial: true },
    ],
    // The gunner's hatch on its back.
    bodies: [{ y: 0, sections: [[-3.3, 0.16, 0.1, 0.2, 0.62], [-2.7, 0.36, 0.34, 0.3, 0.7], [-1.9, 0.38, 0.36, 0.3, 0.72], [-1.3, 0.2, 0.12, 0.2, 0.7]] }],
    struts: [],
    cockpit: { open: false, x: 2.0, z: 0.62, length: 1.9, width: 0.46, height: 0.5 },
    glassNose: { x: 4.25, length: 1.05, radius: 0.43, z: -0.06 },
  },
  sm81: {
    id: 'sm81', side: 'nat', paint: 'red', boxiness: 3.4,
    fuselage: [
      [-10.6, 0.06, 0.22, 0.16, 0.45], [-9.0, 0.3, 0.52, 0.46, 0.36], [-6.2, 0.62, 0.86, 0.86, 0.2], [-3.0, 0.88, 1.14, 1.16, 0.05],
      [0.4, 0.98, 1.24, 1.28, 0], [2.6, 0.98, 1.22, 1.26, 0], [4.0, 0.88, 0.95, 1.1, 0], [5.0, 0.7, 0.72, 0.8, 0],
    ],
    wings: [{ z: -0.78, x: 2.75, chord: 5.4, semispan: 12, thickness: 0.17, ailerons: [0.55, 0.92],
      stations: [[0, 0, 1, 0], [0.24, 0.2, 0.93, 0.12], [0.8, 1.25, 0.6, 0.62], [0.92, 1.7, 0.43, 0.74], [0.97, 2.05, 0.29, 0.78], [1, 2.5, 0.12, 0.8]] }],
    tailplane: { z: 0.55, x: -7.5, chord: 2.6, semispan: 4.4, thickness: 0.09, plain: true, stations: ROUND },
    fin: { x: -7.4, z: 0.5, height: 2.5, chord: 3.0, tipChord: 1.5, sweep: 1.1 },
    engines: [
      { at: [6.35, 0, 0], prop: 1.7, blades: 3, radius: 0.72, length: 1.35, radial: true },
      { at: [4.1, 2.85, -0.45], prop: 1.7, blades: 3, radius: 0.72, length: 2.5, radial: true },
      { at: [4.1, -2.85, -0.45], prop: 1.7, blades: 3, radius: 0.72, length: 2.5, radial: true },
    ],
    // The gunner's turret on its back and the bomb aimer's gondola.
    bodies: [
      { y: 0, sections: [[0.2, 0.2, 0.14, 0.2, 1.15], [0.7, 0.44, 0.4, 0.3, 1.25], [1.5, 0.46, 0.42, 0.3, 1.25], [2.1, 0.24, 0.16, 0.2, 1.15]] },
      { y: 0, sections: [[-4.4, 0.2, 0.3, 0.08, -0.86], [-3.2, 0.42, 0.4, 0.38, -1.08], [-1.6, 0.46, 0.4, 0.44, -1.12], [-0.4, 0.3, 0.3, 0.12, -1.1]] },
    ],
    // Fixed undercarriage in large spats, below the outer engines.
    struts: [[[3.5, 2.85, -0.9], [3.6, 2.85, -2.2], 0.42]],
    wheels: { at: [3.6, 3.4, -2.35], radius: 0.6, spat: true },
    cockpit: { open: false, x: 3.0, z: 1.05, length: 2.0, width: 0.72, height: 0.66 },
  },
  // A biplane on floats.
  he59: {
    id: 'he59', side: 'nat', paint: 'nat-02', boxiness: 2.6,
    fuselage: [
      [-9.9, 0.05, 0.55, 0.45, 0.3], [-7.85, 0.29, 0.75, 0.52, 0.18], [-5.45, 0.55, 0.9, 0.6, 0.05], [-4.2, 0.64, 1.0, 1.15, 0], [-1.9, 0.71, 1.02, 1.17, 0],
      [1.2, 0.71, 1.1, 1.08, 0], [3.4, 0.64, 1.0, 0.98, 0], [4.5, 0.6, 0.65, 0.8, 0], [5.4, 0.52, 0.59, 0.6, 0], [5.9, 0.2, 0.4, 0, 0.1],
    ],
    wings: [
      { z: 2.2, x: 1.4, chord: 3.3, semispan: 11.85, thickness: 0.12, ailerons: [0.47, 0.87], stations: [[0, 0, 0.84, 0], [0.24, 0, 1, 0], [0.8, 0, 1, 0.38], [0.92, 0.03, 0.85, 0.47], [0.98, 0.6, 0.45, 0.51], [1, 1.2, 0.08, 0.53]] },
      { z: -1.09, x: 1.45, chord: 3.3, semispan: 11.85, thickness: 0.12, plain: true, stations: [[0, 0, 0.84, 0], [0.24, 0, 1, 0], [0.8, 0, 1, 0.58], [0.92, 0.03, 0.85, 0.71], [0.98, 0.6, 0.45, 0.77], [1, 1.2, 0.08, 0.79]] },
    ],
    tailplane: { z: 0.71, x: -7.98, chord: 2.4, semispan: 4.66, thickness: 0.08, stations: ROUND, plain: true },
    fin: { x: -7.2, z: 0.92, height: 2.43, chord: 4.1, tipChord: 1.4, sweep: 1.9 },
    engines: [
      { at: [2.85, 2.8, 0.12], prop: 1.85, blades: 4, radius: 0.56, length: 2.4, radial: false },
      { at: [2.85, -2.8, 0.12], prop: 1.85, blades: 4, radius: 0.56, length: 2.4, radial: false },
    ],
    bodies: [{ y: 2.48, sections: [[-5.06, 0.05, 0.24, 0.18, -2.48], [-2.5, 0.58, 0.48, 0.28, -2.68], [0.5, 0.64, 0.95, 0.32, -3.15], [3, 0.61, 0.9, 0.34, -3.08], [4.9, 0.36, 0.5, 0.17, -2.83], [5.7, 0.03, 0.05, 0.05, -2.57]] }],
    struts: [
      [[1.08, 7.83, -0.55], [1.05, 7.83, 2.4], 0.09], [[-0.68, 7.83, -0.55], [-0.71, 7.83, 2.4], 0.09], [[1.08, 2.8, -1.0], [1.08, 2.8, 2.15], 0.1], [[-0.68, 2.8, -1.0], [-0.68, 2.8, 2.15], 0.1],
      [[1.32, 2.8, -1.2], [2.2, 2.98, -2.42], 0.1], [[1.32, 2.8, -1.2], [2.2, 1.98, -2.42], 0.1], [[-0.6, 2.8, -1.2], [-0.6, 2.98, -2.4], 0.09], [[1.3, 0.6, -1.0], [2.2, 1.94, -2.5], 0.1],
    ],
    cockpit: { open: true, x: 3.12, z: 0.99, length: 0.7, width: 0.36, height: 0.32 },
  },
  // Flying boats.
  m41: {
    id: 'm41', side: 'nat', paint: 'nat-silver', boxiness: 2.6,
    fuselage: [
      [-4.98, 0.05, 0.64, 0.24, 0.2], [-4.2, 0.12, 0.6, 0.27, 0.12], [-3.45, 0.2, 0.25, 0.28, 0], [-2.2, 0.36, 0.3, 0.34, -0.12], [-0.4, 0.55, 0.38, 0.52, -0.2],
      [0.5, 0.6, 0.45, 0.67, -0.26], [1.5, 0.57, 0.36, 0.69, -0.22], [2.2, 0.47, 0.32, 0.65, -0.13], [2.9, 0.24, 0.19, 0.36, -0.14], [3.19, 0.04, 0.05, 0.08, -0.12],
    ],
    wings: [
      { z: 2.14, x: 0.61, chord: 1.57, semispan: 5.56, thickness: 0.1, stations: ROUND, ailerons: [0.45, 0.9] },
      { z: 0.04, x: 0.61, chord: 1.57, semispan: 5.56, thickness: 0.1, stations: lift(ROUND, 3, 5.56), plain: true },
    ],
    tailplane: { z: 0.85, x: -4.25, chord: 1.0, semispan: 1.69, thickness: 0.09, stations: ROUND, plain: true },
    fin: { x: -4.1, z: 0.4, height: 1.37, chord: 1.35, tipChord: 0.6, sweep: 0.7 },
    engines: [{ at: [-0.6, 0, 1.43], prop: 1.2, blades: 2, radius: 0, length: 0, radial: false, exhaust: null, pusher: true }],
    bodies: [
      { y: 0, sections: [[-0.45, 0.16, 0.19, 0.19, 1.43], [0.1, 0.25, 0.33, 0.4, 1.47], [0.6, 0.32, 0.4, 0.49, 1.6], [1.02, 0.35, 0.4, 0.45, 1.67]] },
      { y: 3.87, sections: [[-0.85, 0.02, 0.02, 0.02, -0.2], [-0.1, 0.2, 0.18, 0.14, -0.24], [0.4, 0.2, 0.17, 0.14, -0.23], [0.65, 0.03, 0.03, 0.03, -0.19]] },
    ],
    struts: [[[0.45, 3.87, 0.18], [0.45, 3.87, 2.1], 0.06], [[-0.35, 3.87, 0.18], [-0.35, 3.87, 2.1], 0.06], [[0.98, 0.42, 0.05], [0.74, 0.2, 1.3], 0.08], [[0.45, 0.5, 0.14], [0.45, 1.0, 2.08], 0.05], [[-0.35, 0.5, 0.14], [-0.35, 1.0, 2.08], 0.05]],
    cockpit: { open: true, x: 1.32, z: 0.17, length: 0.55, width: 0.28, height: 0.28 },
  },
  s55: {
    id: 's55', side: 'nat', paint: 'nat-silver', boxiness: 2.4,
    fuselage: [[-2.6, 0.1, 0.1, 0.1, 0.08], [-1.4, 0.56, 0.42, 0.36, 0.05], [0.4, 0.74, 0.6, 0.52, 0.02], [1.5, 0.7, 0.5, 0.45, 0], [2.3, 0.04, 0.05, 0.05, -0.06]],
    wings: [{ z: 0, x: 1.94, chord: 5.1, semispan: 12, thickness: 0.18, ailerons: [0.61, 0.94], stations: [[0, 0, 1, 0], [0.25, 0.31, 0.95, 0.12], [0.91, 2.06, 0.47, 1.28], [0.97, 2.44, 0.34, 1.37], [1, 3.24, 0.05, 1.42]] }],
    tailplane: { z: 0.46, x: -8.91, chord: 3.0, semispan: 3.82, thickness: 0.08, stations: ROUND, plain: true },
    fin: { x: -8.75, z: 0.5, height: 1.9, chord: 2.7, tipChord: 1.0, sweep: 1.7, y: 2 },
    engines: [
      { at: [2.12, 0, 2.17], prop: 1.45, blades: 3, radius: 0, length: 0, radial: false, exhaust: null },
      { at: [-2.25, 0, 1.6], prop: 1.35, blades: 3, radius: 0, length: 0, radial: false, exhaust: null, pusher: true },
    ],
    bodies: [
      { y: 0, sections: [[-1.98, 0.58, 0.58, 0.58, 1.62], [-0.8, 0.48, 0.54, 0.54, 1.76], [0.8, 0.5, 0.56, 0.56, 1.98], [1.86, 0.69, 0.69, 0.69, 2.14]] },
      { y: 2, sections: [[-5.12, 0.04, 0.1, 0.12, -1.15], [-3.5, 0.6, 0.6, 0.65, -1.2], [0, 0.8, 1.0, 1.0, -1.12], [1.9, 0.8, 1.05, 1.0, -1.08], [3.4, 0.6, 0.8, 0.8, -1.0], [4.56, 0.04, 0.1, 0.1, -0.94]] },
      { y: 2, sections: [[-11.05, 0.05, 0.05, 0.05, 0.42], [-6, 0.12, 0.12, 0.12, 0.42], [-0.8, 0.08, 0.08, 0.08, 0.42]] },
    ],
    struts: [[[1.25, 0.98, 0.42], [1.55, 0.36, 1.55], 0.1], [[-0.35, 0.98, 0.42], [0.15, 0.36, 1.4], 0.1], [[-1.55, 0.98, 0.3], [-1.35, 0.36, 1.2], 0.1], [[-5.0, 2, -1.12], [-10.9, 2, 0.3], 0.12]],
    cockpit: { open: false, x: 1.2, z: 0.5, length: 1.4, width: 0.62, height: 0.42 },
  },
  s62: {
    id: 's62', side: 'rep', paint: 'rep-silver', boxiness: 2.6,
    fuselage: [
      [-5.85, 0.05, 0.22, 0.18, 0.2], [-4.5, 0.2, 0.26, 0.24, 0.1], [-2.6, 0.44, 0.32, 0.34, -0.03], [-0.4, 0.64, 0.45, 0.48, -0.15], [0.8, 0.7, 0.62, 0.75, -0.31],
      [2.1, 0.67, 0.58, 0.72, -0.26], [3.25, 0.48, 0.41, 0.56, -0.15], [4.0, 0.19, 0.2, 0.26, -0.08], [4.22, 0.04, 0.04, 0.04, -0.03],
    ],
    wings: [
      { z: 2.62, x: 1.15, chord: 2.15, semispan: 7.75, thickness: 0.1, stations: ROUND, ailerons: [0.55, 0.92] },
      { z: 0.36, x: 1.15, chord: 2.15, semispan: 7, thickness: 0.1, stations: lift(ROUND, 2.3, 7), plain: true },
    ],
    tailplane: { z: 0.98, x: -4.95, chord: 1.5, semispan: 2.31, thickness: 0.09, stations: ROUND, plain: true },
    fin: { x: -4.7, z: 0.38, height: 1.62, chord: 2.05, tipChord: 0.9, sweep: 0.9 },
    engines: [{ at: [-0.75, 0, 1.5], prop: 1.12, blades: 2, radius: 0, length: 0, radial: false, exhaust: null, pusher: true }],
    bodies: [
      { y: 0, sections: [[-0.55, 0.17, 0.22, 0.2, 1.5], [0.2, 0.33, 0.46, 0.44, 1.52], [1.78, 0.39, 0.48, 0.44, 1.62]] },
      { y: 5.35, sections: [[-1.05, 0.02, 0.03, 0.03, -0.02], [-0.2, 0.24, 0.25, 0.18, -0.1], [0.6, 0.26, 0.25, 0.22, -0.11], [1.2, 0.03, 0.03, 0.03, -0.02]] },
    ],
    struts: [[[0.82, 5.35, 0.62], [0.82, 5.35, 2.57], 0.08], [[-0.52, 5.35, 0.62], [-0.52, 5.35, 2.57], 0.08], [[0.82, 2.55, 0.5], [0.82, 2.55, 2.57], 0.08], [[-0.52, 2.55, 0.5], [-0.52, 2.55, 2.57], 0.08], [[0.82, 0.6, 0.3], [0.8, 0.3, 1.2], 0.09]],
    cockpit: { open: true, x: 1.8, z: 0.3, length: 0.65, width: 0.5, height: 0.3 },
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
    engines: ([3.56, -3.56, 7.43, -7.43, 11.7, -11.7] as const).map((y) => ({ at: [6.7 - Math.abs(y) * 0.076, y, 1.97 + Math.abs(y) * 0.02] as [number, number, number], prop: 1.65, blades: 3, radius: 0.72, length: 2.3, radial: true })),
    // Braces from the bottom of the fuselage to the wings.
    struts: [[[1.6, 1.5, -1.7], [2.2, 9.4, 1.55], 0.3], [[-0.6, 1.5, -1.7], [-1.0, 9.4, 1.6], 0.24]],
    wheels: { at: [4.4, 2.05, -2.25], radius: 0.62, spat: false, row: 5 },
    cockpit: { open: false, x: 4.5, z: 1.55, length: 2.3, width: 0.95, height: 0.85 },
  },
  // Built by zeppelin.ts; only the engines are used from here.
  zeppelin: {
    id: 'zeppelin', side: 'nat', paint: 'red', boxiness: 2, fuselage: [[-95, 0.1, 0.1, 0.1, 0], [95, 0.1, 0.1, 0.1, 0]], wings: [],
    fin: { x: -70, z: 6, height: 14, chord: 20, tipChord: 10, sweep: 8 },
    engines: ([[34, 12.5], [34, -12.5], [-30, 12.5], [-30, -12.5]] as const).map(([x, y]) => ({ at: [x, y, -13] as [number, number, number], prop: 3, blades: 4, radius: 1.3, length: 6, radial: false })),
    struts: [], cockpit: { open: false, x: 48, z: -17, length: 6, width: 1.6, height: 1 },
  },
};

/** The same aircraft at another size. */
function scaled(s: PlaneShape, k: number, id: PlaneId): PlaneShape {
  type P3 = [number, number, number];
  const at = (p: P3) => p.map((n) => n * k) as P3;
  const wing = (w: WingShape): WingShape => ({ ...w, z: w.z * k, x: w.x * k, chord: w.chord * k, semispan: w.semispan * k, stations: w.stations.map(([y, dx, c, h]) => [y, dx * k, c, h * k]) });
  const all = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).map(([n, v]) => [n, typeof v === 'number' ? v * k : v])) as T;
  return {
    ...s, id, fuselage: s.fuselage.map((f) => f.map((n) => n * k) as Section), wings: s.wings.map(wing), tailplane: s.tailplane && wing(s.tailplane), fin: all(s.fin),
    engines: s.engines.map((e) => ({ ...e, at: at(e.at), prop: e.prop * k, radius: e.radius * k, length: e.length * k })), struts: s.struts.map(([a, b, w]) => [at(a), at(b), w * k]),
    wheels: s.wheels && { ...s.wheels, at: at(s.wheels.at), radius: s.wheels.radius * k }, cockpit: all(s.cockpit), glassNose: s.glassNose && all(s.glassNose),
  };
}
const outer = (y: number): EngineShape => ({ ...DRAWN.b17.engines[2], at: [3.95, y, 0.2] });

export const SHAPES: Record<PlaneId, PlaneShape> = {
  ...DRAWN,
  hydra: { ...DRAWN.zeppelin, id: 'hydra' },
  titan: scaled({ ...DRAWN.b17, side: 'nat', paint: 'red', engines: [...DRAWN.b17.engines, outer(10), outer(-10)] }, 2, 'titan'),
};
