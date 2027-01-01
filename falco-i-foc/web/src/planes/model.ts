// What the game needs from an aircraft model, and nothing about where it comes from.
import type * as THREE from 'three';

export interface ModelState {
  dt: number; // s
  throttle: number; // 0..1; 0 with a dead engine
  /** Stick and pedals, -1..1: nose up, roll right, nose right. */
  pitch: number;
  roll: number;
  yaw: number;
  /** g: the wings bend with it. */
  load?: number;
  /** 0..1: damage and turbulence, which the wings show. */
  shake?: number;
  /** With everything it has: longer flames. */
  boost?: boolean;
  /** Where the pilot looks, body frame; null = ahead. */
  look?: THREE.Vector3 | null;
}

/**
 * One aircraft on screen. `root` is in the body frame: metres, +X forward, +Y left wing, +Z up,
 * origin near the centre of gravity. The game positions a parent of it, never `root` itself.
 */
export interface PlaneModel {
  root: THREE.Object3D;
  /** Propellers and control surfaces. */
  animate(s: ModelState): void;
  /** What can be shot off; missing in models that can't come apart. */
  sections?: Partial<Record<'wingL' | 'wingR' | 'tipL' | 'tipR' | 'tail', THREE.Object3D>>;
  /** Airships: the skin over a gas cell burns away and leaves the frame. */
  burnCell?(i: number): void;
  /** The fire goes on eating the skin; `animate` does it too. */
  smoulder?(dt: number): void;
  /** Airships: everything that was not skin is black too. */
  char?(): void;
  /** Stops an engine's propeller. */
  stopEngine?(i: number): void;
  /** Ends of the exhausts, for their smoke (body frame). */
  pipes?: THREE.Vector3[];
  /** After a repair. */
  startEngine?(i: number): void;
  /** Where the pilot's eyes are (body frame). */
  eye: THREE.Vector3;
}

/** Makes any number of independent instances (sharing geometry and textures). */
export interface ModelFactory {
  (): PlaneModel;
  /** Frees its memory; no instance may be drawn after that. Missing in models that always stay. */
  dispose?(): void;
  /** For the others in the squadron, if the player's has something of its own (the number); they share everything else. */
  mates?: ModelFactory;
}
