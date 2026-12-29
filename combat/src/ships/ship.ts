// Puts a ship together: its two versions (near and far), its paint, its name, and guns that can be pointed.
import * as THREE from 'three';
import { sheet, type P3 } from '../cars/kit';
import { shipMaterial, type ShipMaterial } from './coat';
import { Hull, Yard, type Mount } from './kit';
import { SHIPS, type ShipId, type ShipModel } from './models';

interface Kept { near: THREE.BufferGeometry; far: THREE.BufferGeometry; mounts: Mount[]; hull: Hull }
const kept = new Map<ShipId, Kept>();
/** The shapes of a kind of ship: made once. */
export function shapesOf(model: ShipModel): Kept {
  let k = kept.get(model.id);
  if (!k) {
    const hull = new Hull(model.lines), [near, far] = [true, false].map((fine) => { const y = new Yard(fine); model.build(y, hull); return y; });
    kept.set(model.id, (k = { near: near.finish(), far: far.finish(), mounts: near.mounts, hull }));
    for (const g of [k.near, k.far]) g.userData.shared = true;
  }
  return k;
}
const FAR = 520; // m
export class Ship extends THREE.Group {
  readonly model: ShipModel;
  readonly material: ShipMaterial;
  readonly mounts: Mount[];
  readonly near: THREE.Mesh;
  readonly triangles: number;
  private lod = new THREE.LOD();
  constructor(id: ShipId, paint = 0, which = 0) {
    super();
    const model = (this.model = SHIPS.find((s) => s.id === id)!), { near, far, mounts, hull } = shapesOf(model);
    this.mounts = mounts;
    this.material = shipMaterial(model.paints[paint] ?? model.paints[0], mounts, model.lines.draught);
    this.near = new THREE.Mesh(near, this.material);
    for (const m of names(model, hull, which)) this.near.add(m);
    this.lod.addLevel(this.near, 0, 0.05);
    this.lod.addLevel(new THREE.Mesh(far, this.material), FAR, 0.05);
    this.add(this.lod);
    this.triangles = near.index!.count / 3;
  }
  paint(i: number): void {
    this.material.paint(this.model.paints[i]);
  }
  /** How burnt it is, 0..1. */
  char(k: number): void {
    this.material.char.value = k;
  }
  /** Where a gun fires from, in the ship's frame. */
  muzzle(i: number, to: THREE.Vector3): THREE.Vector3 {
    const m = this.mounts[i], a = this.material.aim[i], w = m.rest + a.x, long = 2.2 * Math.cos(a.y) + m.pin[0];
    return to.set(m.at[0] + Math.cos(w) * long, m.at[1] + Math.sin(w) * long, m.at[2] + m.pin[1] + 2.2 * Math.sin(a.y));
  }
  /** Points gun `i`: to the left of where it rests, and up (radians), as far as it goes. */
  point(i: number, left: number, up: number): void {
    const m = this.mounts[i];
    if (m) this.material.aim[i].set(THREE.MathUtils.clamp(left, -m.arc, m.arc), THREE.MathUtils.clamp(up, -0.05, m.high));
  }
  /** Follows something with all its guns, as fast as they turn; `at` in the ship's frame, or null to go back to rest. */
  follow(at: THREE.Vector3 | null, dt: number): void {
    this.mounts.forEach((m, i) => {
      const a = this.material.aim[i];
      let left = 0, up = 0;
      if (at) {
        const dx = at.x - m.at[0], dy = at.y - m.at[1];
        left = THREE.MathUtils.euclideanModulo(Math.atan2(dy, dx) - m.rest + Math.PI, Math.PI * 2) - Math.PI;
        up = Math.atan2(at.z - m.at[2] - m.pin[1], Math.hypot(dx, dy));
        // Behind its own bridge a gun can't fire: it waits looking out.
        if (Math.abs(left) > m.arc) { left = 0; up = 0; }
      }
      const step = dt * (m.high > 1 ? 1.6 : 0.6);
      a.x += THREE.MathUtils.clamp(left - a.x, -step, step);
      a.y += THREE.MathUtils.clamp(THREE.MathUtils.clamp(up, 0, m.high) - a.y, -step, step);
    });
  }
  dispose(): void {
    this.material.dispose();
    this.near.children.forEach((c) => { const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial; m.map?.dispose(); m.dispose(); (c as THREE.Mesh).geometry.dispose(); });
  }
}
/** Letters painted on the plating. */
function names(model: ShipModel, hull: Hull, which: number): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const put = (text: string, x: number, z: number, wide: number, high: number, color: string, serif: boolean) => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!;
    c.width = 1024;
    c.height = Math.max(64, Math.min(512, Math.round((1024 * high) / wide)));
    g.font = `${serif ? '600' : '700'} ${c.height * (serif ? 0.8 : 0.98)}px ${serif ? '"Futura", "Gill Sans", "Trebuchet MS", sans-serif' : '"DIN Condensed", "Arial Narrow", Impact, sans-serif'}`;
    const w = g.measureText(text).width, k = Math.min(1, 1000 / w);
    g.setTransform(serif ? k : Math.min(1.6, 1000 / w), 0, 0, 1, 512, 0);
    g.fillStyle = color;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 0, c.height * (serif ? 0.6 : 0.54));
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const m = new THREE.MeshStandardMaterial({ map, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, depthWrite: false });
    for (const s of [1, -1]) {
      const N = 14, rows = Array.from({ length: N + 1 }, (_, i) => [0, 0.5, 1].map((v): P3 => hull.on(x + (i / N - 0.5) * wide, z + (v - 0.5) * high, 0.03, s))), geometry = sheet(rows, [x, 0, z]);
      // To port the bow is on the left.
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(rows.flatMap((_, i) => [0, 0.5, 1].flatMap((v) => [s > 0 ? 1 - i / N : i / N, v])), 2));
      const mesh = new THREE.Mesh(geometry, m);
      mesh.renderOrder = 1;
      out.push(mesh);
    }
  };
  if (model.mark) { const { x, z, wide, high, color, text } = model.mark; put(which && model.id === 'destroyer' ? 'AM' : which && model.id === 'barge' ? 'K-26' : text, x, z, wide, high, color, false); }
  if (model.names) { const { x, z, wide, high, color, text } = model.names; put(text[which % text.length], x, z, wide, high, color, true); }
  return out;
}
