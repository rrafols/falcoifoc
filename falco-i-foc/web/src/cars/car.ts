// Puts a car together: one mesh for each material, and its wheels apart, to turn and steer them.
import * as THREE from 'three';
import { Parts } from './kit';
import type { P3 } from './kit';
import type { CarModel } from './models';
import { materials, roadUniforms, type Colours } from './stuffs';
import { wheel, type WheelSpec } from './wheels';

const COPIES = 10, turn1 = new THREE.Matrix4();
export interface Car {
  root: THREE.Group;
  /** Lamps, in the car's frame. */
  ahead: P3[];
  behind: P3[];
  /** Where the rear axle is, and how far from the front one. */
  rear: number;
  base: number;
  paint(c: Colours): void;
  /** Metres it has rolled, how many of them in this frame, and how far the front wheels are turned, radians. */
  roll(metres: number, step: number, turn: number): void;
  triangles: number;
  dispose(): void;
}
export function buildCar(model: CarModel): Car {
  const root = new THREE.Group(), parts = new Parts(), stuff = materials(model.paints[0], model.signs), geometries: THREE.BufferGeometry[] = [];
  model.build(parts);
  let triangles = 0;
  const blurred: THREE.InstancedMesh[] = [];
  const show = (list: ReturnType<Parts['finish']>, to: THREE.Object3D, wheel = false) => {
    for (const { stuff: name, geometry } of list) {
      const mesh = wheel ? new THREE.InstancedMesh(geometry, stuff.of(name), COPIES) : new THREE.Mesh(geometry, stuff.of(name));
      if (mesh instanceof THREE.InstancedMesh) blurred.push(mesh);
      mesh.name = name;
      const clear = name === 'glass' || name === 'lens';
      mesh.castShadow = !clear;
      mesh.receiveShadow = !clear;
      if (clear) mesh.renderOrder = 2;
      to.add(mesh);
      geometries.push(geometry);
      triangles += geometry.index!.count / 3;
    }
  };
  show(parts.finish(), root);
  const wheels: { spin: THREE.Group; steer: THREE.Group; r: number; side: number; steers: boolean; parts: THREE.InstancedMesh[] }[] = [], made = new Map<WheelSpec, ReturnType<Parts['finish']>>();
  for (const { x, y, spec, steers, only } of model.axles) for (const side of only ? [only] : [1, -1]) {
    const steer = new THREE.Group(), spin = new THREE.Group();
    if (!made.has(spec)) made.set(spec, wheel(spec).finish());
    blurred.length = 0;
    show(made.get(spec)!, spin, true);
    steer.position.set(x, only ? y : side * y, spec.r);
    // The outside of the wheel looks outwards on both sides.
    const turned = new THREE.Group();
    turned.rotation.z = side < 0 ? Math.PI : 0;
    turned.add(spin);
    steer.add(turned);
    root.add(steer);
    wheels.push({ spin, steer, r: spec.r, side, steers: !!steers, parts: [...blurred] });
  }
  return {
    root, triangles, paint: stuff.paint, ahead: parts.ahead, behind: parts.behind,
    rear: Math.min(...model.axles.map((a) => a.x)), base: Math.max(...model.axles.map((a) => a.x)) - Math.min(...model.axles.map((a) => a.x)),
    roll(metres, step, turn) {
      const n = Math.abs(step) > 0.004 ? COPIES : 1;
      roadUniforms.uCopies.value = n;
      for (const w of wheels) {
        w.spin.rotation.y = ((w.side * metres) / w.r) % (Math.PI * 2);
        for (const m of w.parts) m.count = n;
        for (let i = 0; i < n; i++) {
          turn1.makeRotationY((-w.side * step * i) / n / w.r);
          for (const m of w.parts) m.setMatrixAt(i, turn1);
        }
        for (const m of w.parts) m.instanceMatrix.needsUpdate = true;
        if (w.steers) w.steer.rotation.z = turn;
      }
    },
    dispose() {
      for (const g of new Set(geometries)) g.dispose();
      stuff.dispose();
    },
  };
}
