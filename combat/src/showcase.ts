// The chosen aircraft in the menu: it flies in wide circles over the place of the battle while the
// camera goes round it. Dragging turns the view.
import * as THREE from 'three';
import type { ModelFactory, PlaneModel } from './planes/model';
import { SPECS, type PlaneId } from './planes/specs';

const RADIUS = 1000, SPEED = 48, BANK = 0.2; // m, m/s, rad
const FIRST = { turn: 0.72, rise: 0.24 }; // rad: from the front left, a little above
const Z = new THREE.Vector3(0, 0, 1), X = new THREE.Vector3(1, 0, 0);

/** The part of the window that the panels leave free, in pixels. */
export interface Free {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export class Showcase extends THREE.Group {
  shown: PlaneId | null = null;
  private model: PlaneModel | null = null;
  private along = 0; // rad, on the circle
  private turn = FIRST.turn;
  private rise = FIRST.rise;
  private idle = 0; // s since the last drag
  private time = 0;
  private arrive = 0; // 1 = just chosen, flies into place
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** `level`: height of the flight, m. */
  constructor(public level: number, private ground: (x: number, y: number) => number | null) {
    super();
    this.position.z = level;
  }

  put(id: PlaneId, make: ModelFactory): void {
    if (this.shown === id && this.model) return;
    this.take();
    this.model = make();
    this.shown = id;
    this.add(this.model.root);
    this.arrive = this.still ? 0 : 1;
  }
  take(): void {
    this.model?.root.removeFromParent();
    this.model = null;
    this.shown = null;
  }

  drag(dx: number, dy: number): void {
    this.idle = 0;
    this.turn -= dx * 0.008;
    this.rise = THREE.MathUtils.clamp(this.rise + dy * 0.006, -0.6, 1.2);
  }

  update(dt: number): void {
    this.time += dt;
    this.idle += dt;
    if (!this.still) {
      this.along += (SPEED / RADIUS) * dt;
      if (this.idle > 2.5) this.turn += dt * 0.16;
    }
    this.arrive *= Math.exp(-dt * 5);
    const { along } = this, x = Math.cos(along) * RADIUS, y = Math.sin(along) * RADIUS;
    // Over whatever is ahead.
    const top = Math.max(...[0, 0.2, 0.45].map((a) => this.ground(Math.cos(along + a) * RADIUS, Math.sin(along + a) * RADIUS) ?? -1e4));
    this.position.set(x, y, this.position.z + (Math.max(this.level, top + 260) - this.position.z) * (1 - Math.exp(-dt * 0.6)));
    const sway = this.still ? 0 : Math.sin(this.time * 0.7);
    this.quaternion.setFromAxisAngle(Z, along + Math.PI / 2).multiply(new THREE.Quaternion().setFromAxisAngle(X, -BANK + sway * 0.05 - this.arrive * 0.9));
    this.model?.animate({ dt, throttle: 0.7, pitch: 0.12 * sway, roll: 0.2 * Math.cos(this.time * 0.7), yaw: 0.1 * sway });
  }

  /** Where the title screen has put it, with its nose towards `heading` (radians from east). */
  fly(heading: number, dt: number): void {
    this.time += dt;
    const sway = this.still ? 0 : Math.sin(this.time * 0.7);
    this.quaternion.setFromAxisAngle(Z, heading).multiply(new THREE.Quaternion().setFromAxisAngle(X, -0.1 + sway * 0.06));
    this.model?.animate({ dt, throttle: 0.7, pitch: 0.12 * sway, roll: 0.2 * Math.cos(this.time * 0.7), yaw: 0.1 * sway });
  }

  /** Looks at the aircraft, in the middle of the free part of a window of w × h. */
  frame(camera: THREE.PerspectiveCamera, free: Free, w: number, h: number): void {
    const s = SPECS[this.shown ?? 'spitfire'], size = Math.hypot(s.span, s.length) * 0.5;
    const perPixel = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2)) / h;
    const wide = Math.max(120, free.right - free.left), high = Math.max(90, free.bottom - free.top);
    const dist = Math.max(size / ((wide / 2) * perPixel), (size * 0.62) / ((high / 2) * perPixel)) * (1.02 + this.arrive * 0.6);
    const a = this.along + Math.PI / 2 + this.turn;
    camera.position.set(Math.cos(a) * Math.cos(this.rise), Math.sin(a) * Math.cos(this.rise), Math.sin(this.rise)).multiplyScalar(dist).add(this.position);
    camera.up.copy(Z);
    camera.lookAt(this.position);
    camera.near = 0.6;
    camera.setViewOffset(w, h, w / 2 - (free.left + free.right) / 2, h / 2 - (free.top + free.bottom) / 2, w, h);
  }
}
