// How the real aircraft look, measured on drawings: one file per type in this folder. Only for drawing (coded.ts, livery.ts):
// the rules of the game (damage, engines, crew) go on using the simple shapes of shapes.ts, which these must match in place
// and size. Everything in metres in the body frame: +X forward, +Y left, +Z up, the same origin as in shapes.ts.
// What has a y other than 0 is mirrored to the other side, unless `single`.

export type P2 = [number, number];
export type P3 = [number, number, number];

/** A cross-section of a hull. Between them the surface is smooth, except at `edge`. */
export interface Station {
  x: number;
  /** Height of the widest point. */
  z: number;
  /** Half-width there, and how far the hull goes above and below it. */
  w: number;
  top: number;
  bottom: number;
  /** Superellipse exponents of the upper and lower half: 2 = elliptical (default), 1.2 nearly a triangle, 4 a rounded box. */
  eTop?: number;
  eBottom?: number;
  /** A crease here: the surface isn't smoothed across this station. */
  edge?: boolean;
}

export interface Hull {
  /** From the rear to the front, 15 to 30 for a fuselage. */
  stations: Station[];
  /** Centre line: y of the whole hull. */
  y?: number;
  single?: boolean;
  /** Open at the front (air intake) or at the back (exhaust, radiator outlet), with a dark inside this deep (m). */
  intake?: number;
  outlet?: number;
  /** Degrees: how far the plane of the intake leans, its upper lip forwards. */
  rake?: number;
  finish?: Finish;
  /** Smooth sheet on an aircraft that is corrugated elsewhere: takes the colours only, no markings or panels. */
  smooth?: boolean;
  /** Metal rings round a hull of glass. */
  hoops?: { x: number; width: number }[];
}
/** What it is made of: decides roughness, metalness and relief. `glass` is see-through. */
export type Finish = 'paint' | 'fabric' | 'metal' | 'glass' | 'rubber' | 'black' | 'wood';

/** A section of a wing, of the tailplane, or (with z as y) of a fin. */
export interface Rib {
  /** Distance from the centre line. */
  y: number;
  /** x of the leading edge, chord, height of the chord line, thickness as a share of the chord. */
  lead: number;
  chord: number;
  z: number;
  thick: number;
  /** Degrees, leading edge up. */
  twist?: number;
}
export interface Surface {
  /** From the root to the tip, as many as the outline needs (elliptical wings: 12 or more). */
  ribs: Rib[];
  /** Camber as a share of the chord, and where it is greatest (0..1). 0 = symmetrical. */
  camber?: number;
  camberAt?: number;
  /** Radius of the fairing between root and hull. */
  fillet?: number;
  /** Moving or separate parts: from y to y, and the hinge as a share of the chord from the leading edge (at each end). */
  aileron?: { from: number; to: number; hinge: P2 };
  flap?: { from: number; to: number; hinge: P2 };
  elevator?: { from: number; to: number; hinge: P2 };
  finish?: Finish;
  /** Also of the moving parts, often covered with fabric on metal aircraft. */
  controls?: Finish;
}
export interface Fin {
  /** Outline seen from the side, (x, z), fin and rudder together, clockwise from the front of the root. */
  outline: P2[];
  /** The hinge of the rudder, from the bottom to the top. */
  hinge: P2[];
  /** Thickness at the root and at the tip (m). */
  thick: P2;
  y?: number;
  /** Leaning outwards, degrees. */
  lean?: number;
  controls?: Finish;
}

export interface Canopy {
  kind: 'open' | 'framed' | 'bubble';
  /** Cross-sections of the glass from the rear to the front: x, half-width at the sill, height of the sill, height of the top, and exponent of the arch (2 = round, 4 = square with flat sides). */
  sections: { x: number; w: number; sill: number; top: number; e?: number }[];
  /** The windscreen: its flat front pane begins at the first of the last sections and ends at the front. */
  windscreen: { from: number; to: number; flat?: number };
  /** Of a gunner in the open: no instruments or levers, and `bare`: no windscreen either. */
  gunner?: 'bare' | 'screened';
  /** Straight sides and a flat roof, this wide as a share of the sill: the corner is at 60 degrees, where a rail belongs. */
  roof?: number;
  /** Metal frames: across at x, with their width; along at an angle (0 = sill, 90 = top) between two x. */
  /** `lean`: degrees, the top backwards. */
  hoops: { x: number; width: number; lean?: number }[];
  rails: { angle: number; from: number; to: number; width: number }[];
  /** Solid behind the head: armour plate and headrest. */
  headrest?: { x: number; top: number; w: number };
  /** The pilot's eyes. */
  eye: P3;
}

export interface Propeller {
  /** Number of the engine in shapes.ts. */
  engine: number;
  /** (x from the hub, radius) from the tip to the back plate. */
  spinner: P2[];
  /** Of a blade, from root to tip: share of the radius, chord (m), pitch in degrees. */
  blade: [r: number, chord: number, pitch: number][];
  tips?: string;
  colour?: string;
}
export interface Cowling {
  engine: number;
  /** Radial engines: cylinders per row, rows, and radius of the opening. */
  cylinders?: number;
  rows?: number;
  opening?: number;
  /** Cooling flaps at the rear edge: how many, their length, and how far open (m). */
  flaps?: { count: number; length: number; gap: number };
}

/** Small things: tubes and boxes. */
export interface Bit {
  kind: 'gun' | 'pitot' | 'mast' | 'wire' | 'exhaust' | 'strut' | 'light' | 'step' | 'horn' | 'loop';
  from: P3;
  to: P3;
  /** Radius, or half of the thickness for struts; `wide` = half of their chord. */
  r: number;
  wide?: number;
  /** Repeated: how many more, and the step between them (exhaust stubs). */
  more?: number;
  step?: P3;
  finish?: Finish;
  single?: boolean;
}
/** Only for aircraft whose wheels are down in flight. */
export interface Wheel {
  at: P3;
  radius: number;
  width: number;
  spat?: Hull;
}

/** Drawn on the paint. Views: above and below in (x, y), y ≥ 0 and mirrored; side in (x, z). */
export interface Panels {
  /** Real joints between panels. */
  lines: { view: 'top' | 'bottom' | 'side'; points: P2[]; rivets?: boolean }[];
  /** Hatches, gun bays, fuel caps, access doors: outline closed. */
  hatches: { view: 'top' | 'bottom' | 'side'; points: P2[]; screws?: boolean }[];
  /** Grilles and louvres: rectangle, number of slots. */
  grilles?: { view: 'top' | 'bottom' | 'side'; at: P2; size: P2; slots: number }[];
  /** Covered with fabric over ribs, and the distance between them. */
  fabric?: { view: 'top' | 'bottom' | 'side'; points: P2[]; gap: number }[];
  /** Bare or differently finished metal: exhaust shields, gun troughs, unpainted cowlings. */
  metal?: { view: 'top' | 'bottom' | 'side'; points: P2[] }[];
  /** Where soot and oil run back from: start, length and width. */
  soot?: { view: 'top' | 'bottom' | 'side'; at: P2; length: number; width: number }[];
}

export interface Detail {
  hull: Hull;
  /** Nacelles, booms, scoops, radiators, blisters, gondolas, turrets. */
  pods: Hull[];
  wings: Surface[];
  tailplane?: Surface;
  fins: Fin[];
  canopies: Canopy[];
  propellers: Propeller[];
  cowlings: Cowling[];
  bits: Bit[];
  wheels: Wheel[];
  panels: Panels;
  /** What the figures were measured on: title, author, address. */
  sources: string[];
}
