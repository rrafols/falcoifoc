// The camera of the hangar: drag to go round, scroll to come closer, drag with the right button (or two fingers) to move along.
// With a floor it never goes under it, nor does the point that it looks at.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

export interface Room {
  /** Lowest that the camera may be at a place, m; without it, the camera goes anywhere. */
  floor?: (x: number, y: number) => number;
  /** Where the point that it looks at may be, m. */
  x?: [number, number];
  y?: number;
  z?: [number, number];
}
/** How much farther the camera starts on a narrow screen, for the whole model to fit. */
export const farther = () => Math.max(1, (1.25 * innerHeight) / innerWidth);
/** Call `keep` in every frame, in place of the controls' own update. */
export function orbit(camera: THREE.PerspectiveCamera, canvas: HTMLElement, { floor, x, y, z }: Room = {}): OrbitControls & { keep(): void } {
  // Before the controls, which look at it only once: they turn round it.
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, canvas), was = new THREE.Vector3();
  controls.enableDamping = true;
  controls.zoomSpeed = 1.2;
  const keep = () => {
    const { target } = controls, at = camera.position;
    // It stops turning down where it would meet the floor, instead of being pushed out of it.
    if (floor) controls.maxPolarAngle = Math.acos(THREE.MathUtils.clamp((floor(at.x, at.y) - target.z) / Math.max(0.1, at.distanceTo(target)), -1, 0.98));
    controls.update();
    // Target and camera move together, or the view would turn at the edges.
    was.copy(target);
    if (x) target.x = THREE.MathUtils.clamp(target.x, ...x);
    if (y !== undefined) target.y = THREE.MathUtils.clamp(target.y, -y, y);
    if (z) target.z = THREE.MathUtils.clamp(target.z, ...z);
    camera.position.add(target).sub(was);
    const least = floor?.(at.x, at.y) ?? -Infinity;
    if (at.z < least) {
      at.z = least;
      camera.lookAt(target);
    }
  };
  return Object.assign(controls, { keep });
}
