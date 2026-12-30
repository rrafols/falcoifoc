// Puts a thing on the ground together: its two versions (near and far), its paint, and the guns that follow whoever comes.
import * as THREE from 'three';
import { Armed } from '../armed';
import type { Mount } from '../ships/kit';
import { gearMaterial, type Coat, type GearMaterial } from './coat';
import { Works } from './kit';
import { GEAR, type GearId } from './models';
import { bay } from './places';

interface Kept { near: THREE.BufferGeometry; far: THREE.BufferGeometry; mounts: Mount[] }
const kept = new Map<string, Kept>();
function shapes(id: string, build: (w: Works) => void): Kept {
  let k = kept.get(id);
  if (!k) {
    const [near, far] = [true, false].map((fine) => { const w = new Works(fine); build(w); return w.yard; });
    kept.set(id, (k = { near: near.finish(), far: far.finish(), mounts: near.mounts }));
    for (const g of [k.near, k.far]) g.userData.shared = true;
  }
  return k;
}
const lod = ({ near, far }: Kept, m: THREE.Material): THREE.LOD => {
  const o = new THREE.LOD(), r = near.boundingSphere!.radius;
  o.addLevel(new THREE.Mesh(near, m), 0, 0.05);
  // As far as its small things can be told apart.
  o.addLevel(new THREE.Mesh(far, m), THREE.MathUtils.clamp(90 + r * 9, 130, 480), 0.05);
  return o;
};
export class Gear extends Armed {
  readonly material: GearMaterial;
  readonly mounts: Mount[];
  readonly triangles: number;
  constructor(readonly type: GearId, red = true) {
    super();
    const model = GEAR.find((g) => g.id === type)!, k = shapes(type, model.build);
    this.mounts = k.mounts;
    this.material = gearMaterial(model.coats[red ? 0 : 1], k.mounts);
    this.add(lod(k, this.material));
    this.triangles = k.near.index!.count / 3;
  }
  /** Destroyed: burnt, down on its wheels, its guns drooping. */
  wreck(): void {
    this.char(1);
    this.mounts.forEach((_, i) => { const a = this.material.aim[i]; a.x += 0.5; a.y = -0.1; });
    if (this.mounts.length) this.rotation.x += 0.05;
    this.position.z -= 0.1;
  }
  dispose(): void {
    this.material.dispose();
  }
}
const RAFT: Coat = { paint: '#4c5356', mud: 0 };
let raft: GearMaterial | null = null;
/** A bridge of boats: its bays, one by one, are the children. */
export function pontoons(count: number, long: number): THREE.Group {
  const o = new THREE.Group(), k = shapes(`bay ${long}`, (w) => bay(w, long));
  raft ??= gearMaterial(RAFT, []);
  for (let i = 0; i < count; i++) {
    const one = new THREE.Group().add(lod(k, raft));
    one.position.x = (i - (count - 1) / 2) * long;
    o.add(one);
  }
  return o;
}
