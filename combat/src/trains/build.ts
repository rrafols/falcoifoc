// Puts trains together: one mesh for each material, wheels that turn, and the rods of the engine.
import * as THREE from 'three';
import { Parts } from '../cars/kit';
import { materials } from '../cars/stuffs';
import { CRANK, ENGINE, rods, wheels, type Vehicle } from './models';

export interface Rolling { root: THREE.Group; triangles: number; paint(i: number): void; /** Metres it has rolled. */ roll(metres: number): void }
const kept = new Map<string, { stuff: string; geometry: THREE.BufferGeometry }[]>();
/** The same vehicle twice shares its shapes. */
const shape = (id: string, make: () => Parts) => {
  if (!kept.has(id)) kept.set(id, make().finish());
  return kept.get(id)!;
};
export function buildVehicle(v: Vehicle, paint = 0, last = false): Rolling {
  const root = new THREE.Group(), stuff = materials(v.paints[paint], v.signs, v.wood), spins: { group: THREE.Group; r: number }[] = [];
  let triangles = 0;
  const show = (list: { stuff: string; geometry: THREE.BufferGeometry }[], to: THREE.Object3D) => {
    for (const { stuff: name, geometry } of list) {
      const mesh = new THREE.Mesh(geometry, stuff.of(name)), clear = name === 'glass' || name === 'lens' || name.startsWith('sign:');
      mesh.castShadow = !clear;
      mesh.receiveShadow = !clear;
      if (clear) mesh.renderOrder = 2;
      to.add(mesh);
      triangles += geometry.index!.count / 3;
    }
    return to;
  };
  show(shape(v.id, () => { const p = new Parts(); v.build(p); return p; }), root);
  if (last && v.last) show(shape(`${v.id} last`, () => { const p = new Parts(); v.last!(p); return p; }), root);
  for (const a of v.axles) {
    const group = new THREE.Group();
    show(shape(`${a.r} ${a.spokes} ${!!a.driven} ${a.gauge ?? 0}`, () => wheels(a)), group);
    group.position.set(a.x, 0, a.r);
    root.add(group);
    spins.push({ group, r: a.r });
  }
  const sides = v.id !== 'engine' ? [] : [1, -1].map((s) => {
    const all = rods(), of = (k: keyof typeof all) => { const g = new THREE.Group(); show(shape(`rod ${k}`, () => all[k]), g); root.add(g); return g; };
    return { s, coupling: of('coupling'), main: of('main'), cross: of('cross'), crank: of('crank'), eccentric: of('eccentric'), link: of('link') };
  });
  return {
    root, triangles, paint: (i) => stuff.paint(v.paints[i]),
    roll(metres) {
      // Forward is +x, so the top of a wheel goes that way: turned about +y.
      for (const { group, r } of spins) group.rotation.y = (metres / r) % (Math.PI * 2);
      const { driven, rod, y, z } = ENGINE;
      for (const { s, coupling, main, cross, crank, eccentric, link } of sides) {
        const a = -(metres / 0.8) - (s > 0 ? 0 : Math.PI / 2), px = driven + Math.cos(a) * CRANK, pz = z + Math.sin(a) * CRANK;
        coupling.position.set(px, s * (y - 0.12), pz);
        const head = px + Math.sqrt(rod * rod - (pz - z) ** 2);
        main.position.set(px, s * y, pz);
        main.rotation.y = Math.atan2(pz - z, head - px);
        cross.position.set(head, s * y, z);
        cross.rotation.x = s > 0 ? 0 : Math.PI;
        // The small crank at the end of the pin, a quarter of a turn from it, moves the link of the valves.
        crank.position.set(px, s * (y + 0.09), pz);
        crank.rotation.y = -a - 0.65;
        const ex = px - 0.29 * Math.cos(a + 0.65), ez = pz - 0.29 * Math.sin(a + 0.65), tx = 0.42, swing = (ex - driven) * 0.75, lx = tx + swing * 0.5, lz = 1.02, far = Math.hypot(lx - ex, lz - ez);
        eccentric.position.set(ex, s * (y + 0.13), ez);
        eccentric.rotation.y = -Math.atan2(lz - ez, lx - ex);
        eccentric.scale.x = far;
        link.position.set(tx, s * (y + 0.1), 1.5);
        link.rotation.y = -Math.atan2(lx - tx, 0.48);
      }
    },
  };
}
