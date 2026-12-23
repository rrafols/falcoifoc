// Aircraft models from glTF files.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { ModelFactory } from './model';
import type { GltfOptions } from './models';

export async function gltfModel(o: GltfOptions): Promise<ModelFactory> {
  const { scene } = await new GLTFLoader().loadAsync(new URL(o.url, new URL(import.meta.env.BASE_URL, location.href)).href);
  // file → turned → scaled and centred
  const turned = new THREE.Group();
  const d = THREE.MathUtils.degToRad;
  const [x, y, z] = o.turn ?? [90, 0, 90];
  turned.quaternion
    .setFromAxisAngle(new THREE.Vector3(1, 0, 0), d(x))
    .premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), d(y)))
    .premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), d(z)));
  turned.add(scene);
  const template = new THREE.Group();
  template.add(turned);
  const box = new THREE.Box3().setFromObject(template);
  const scale = o.length / (box.max.x - box.min.x);
  turned.scale.setScalar(scale);
  turned.position.copy(box.getCenter(new THREE.Vector3())).multiplyScalar(-scale).add(new THREE.Vector3(...(o.offset ?? [0, 0, 0])));
  const height = (box.max.z - box.min.z) * scale;
  const eye = new THREE.Vector3(...(o.eye ?? [0, 0, height * 0.3]));

  return () => {
    const root = template.clone(true);
    root.updateMatrixWorld(true);
    /** Named nodes with a body axis expressed in their parent's frame. */
    const hinges = (names: string[] | undefined, axis: THREE.Vector3) =>
      (names ?? []).flatMap((name) => {
        const node = root.getObjectByName(name) ?? root.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
        if (!node) {
          console.warn(`${o.url}: no node called "${name}"`);
          return [];
        }
        const toParent = node.parent!.getWorldQuaternion(new THREE.Quaternion()).invert();
        return [{ node, rest: node.quaternion.clone(), axis: axis.clone().applyQuaternion(toParent) }];
      });
    const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
    const props = hinges(o.propellers, X), elevators = hinges(o.elevators, Y), rudders = hinges(o.rudders, Z);
    const left = hinges(o.aileronsLeft, Y), right = hinges(o.aileronsRight, Y);
    const q = new THREE.Quaternion();
    const set = (hs: typeof props, angle: number) => {
      for (const h of hs) h.node.quaternion.copy(h.rest).premultiply(q.setFromAxisAngle(h.axis, angle));
    };
    let spin = 0;
    return {
      root,
      eye,
      animate(s) {
        spin += s.dt * (4 + 60 * s.throttle);
        set(props, spin);
        set(elevators, s.pitch * d(20));
        set(left, -s.roll * d(18));
        set(right, s.roll * d(18));
        set(rudders, s.yaw * d(22));
      },
    };
  };
}
