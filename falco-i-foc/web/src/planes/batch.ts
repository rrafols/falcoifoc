// Draws the aircraft together. An aircraft has 20 to 40 meshes, but all those of a type share them: each
// distinct part is drawn once for the whole sky (instancing) instead of once per aircraft. The meshes
// stay in the scene, on a layer the camera doesn't see, because they carry the movement of the
// parts and bullets look for the skin on them (damage.ts).
import * as THREE from 'three';
import type { Plane } from '../plane';
import { SUN_DIR } from '../sky';
import { farGeometry, LEVELS } from './far';
import { TORN_TO, type Torn } from './torn';

/** Layer of the meshes drawn here: raycasts for them must enable it. */
export const BATCHED = 1;
/** Half the diagonal of the area with shadows round the player (main.ts), m. */
const SHADOWS = 20;

const frustum = new THREE.Frustum(), view = new THREE.Matrix4(), ball = new THREE.Sphere(), off = new THREE.Vector3();

/** One part of a type, wherever it is. */
interface Part {
  mesh: THREE.InstancedMesh;
  forget(): void;
}

function setLayer(root: THREE.Object3D, from: number, to: number): void {
  const mask = 1 << from;
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || m.layers.mask !== mask || (to === BATCHED && !canBatch(m))) return;
    m.layers.set(to);
  });
}
/** Bullet holes hang from the skin and are drawn by themselves; so are animated and mirrored meshes. */
function canBatch(m: THREE.Mesh): boolean {
  return !(m as THREE.SkinnedMesh).isSkinnedMesh && !m.morphTargetInfluences && !m.userData.mark && !(m.userData.torn as Torn | undefined)?.near && m.matrixWorld.determinant() > 0;
}
/** Gives a piece that has come off an aircraft back to the normal way of drawing. */
export const drawAlone = (piece: THREE.Object3D): void => setLayer(piece, BATCHED, 0);

export class PlaneBatch extends THREE.Group {
  enabled = true;
  private parts = new Map<string, Part>();
  private batched = new WeakSet<Plane>();
  private eye = new THREE.Vector3();
  /** Those whose own meshes three.js can skip while it draws. */
  private hidden: THREE.Object3D[] = [];

  constructor() {
    super();
    this.matrixAutoUpdate = false;
  }

  /** Call when the scene's matrices are up to date and before drawing it. */
  update(planes: readonly Plane[], player: Plane | null, camera: THREE.Camera): void {
    frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    // Positions relative to the camera: 32 bits are not enough for millimetres kilometres away from the origin.
    const eye = this.eye.setFromMatrixPosition(camera.matrixWorld); // its own: `shades` uses `off`
    const { x, y, z } = eye;
    this.matrix.makeTranslation(x, y, z);
    this.matrixWorld.copy(this.matrix);
    for (const p of this.parts.values()) p.mesh.count = 0;
    const zoom = (camera as THREE.PerspectiveCamera).isPerspectiveCamera ? Math.tan(THREE.MathUtils.degToRad((camera as THREE.PerspectiveCamera).fov / 2)) / 0.6 : 1;
    for (const p of planes) {
      if (p.state === 'gone') continue; // its wreck may still be on show (damage.ts)
      const alone = !this.enabled || (player !== null && this.shades(p, player));
      if (alone === this.batched.has(p)) {
        if (alone) this.batched.delete(p);
        else this.batched.add(p);
        setLayer(p.model.root, alone ? BATCHED : 0, alone ? 0 : BATCHED);
      }
      ball.center.setFromMatrixPosition(p.holder.matrixWorld);
      if (p.torn) {
        const near = p === player || ball.center.distanceTo(eye) * zoom < TORN_TO + p.spec.span;
        for (const t of p.torn) {
          if (t.near === near) continue;
          t.show(near);
          // What has come off the aircraft is always drawn by itself.
          if (!alone && t.on(p.model.root)) t.mesh.layers.set(near ? 0 : BATCHED);
        }
      }
      if (alone || !p.holder.visible) continue;
      ball.radius = Math.max(p.spec.span, p.spec.length, (p.spec.hull?.half ?? 0) * 2.2);
      if (!p.marked) {
        p.holder.visible = false; // until `restore`
        this.hidden.push(p.holder);
      }
      if (!frustum.intersectsSphere(ball)) continue;
      const far = (ball.center.distanceTo(eye) - ball.radius) * zoom, level = p.spec.hull ? -1 : far > LEVELS[1].from ? 1 : far > LEVELS[0].from ? 0 : -1;
      p.model.root.traverseVisible((o) => {
        if (o.layers.mask !== 1 << BATCHED) return;
        const m = o as THREE.Mesh, geometry = level < 0 ? m.geometry : farGeometry(m.geometry, level);
        if (!geometry) return;
        const { mesh } = this.partFor(m, geometry), i = mesh.count;
        if (i === mesh.instanceMatrix.count) this.grow(mesh);
        const to = mesh.instanceMatrix.array as Float32Array, at = i * 16;
        to.set(m.matrixWorld.elements, at);
        to[at + 12] = m.matrixWorld.elements[12] - x;
        to[at + 13] = m.matrixWorld.elements[13] - y;
        to[at + 14] = m.matrixWorld.elements[14] - z;
        mesh.count = i + 1;
      });
    }
    for (const { mesh } of this.parts.values()) {
      mesh.visible = mesh.count > 0;
      if (!mesh.visible) continue;
      mesh.matrixWorld.copy(this.matrixWorld);
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Call once the scene is drawn. */
  restore(): void {
    for (const o of this.hidden) o.visible = true;
    this.hidden.length = 0;
  }

  /** Aircraft whose shadow could fall near the player, and the player's, are drawn by themselves. */
  private shades(p: Plane, player: Plane): boolean {
    if (p === player) return true;
    off.copy(p.pos).sub(player.pos);
    return off.addScaledVector(SUN_DIR, -off.dot(SUN_DIR)).length() < SHADOWS + p.spec.span;
  }

  private partFor(m: THREE.Mesh, geometry: THREE.BufferGeometry): Part {
    const key = `${geometry.id}/${(m.material as THREE.Material).id}`;
    let part = this.parts.get(key);
    if (part) return part;
    const mesh = new THREE.InstancedMesh(geometry, m.material, 16);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = mesh.matrixAutoUpdate = false;
    mesh.count = 0;
    mesh.renderOrder = m.renderOrder;
    // The model has left the memory (fleet.ts).
    const forget = () => {
      geometry.removeEventListener('dispose', forget);
      this.parts.delete(key);
      this.remove(mesh);
      mesh.dispose();
    };
    geometry.addEventListener('dispose', forget);
    this.add(mesh);
    this.parts.set(key, (part = { mesh, forget }));
    return part;
  }

  private grow(mesh: THREE.InstancedMesh): void {
    const old = mesh.instanceMatrix, bigger = new Float32Array(old.array.length * 2);
    bigger.set(old.array);
    mesh.dispose(); // frees the old buffer
    mesh.instanceMatrix = new THREE.InstancedBufferAttribute(bigger, 16).setUsage(THREE.DynamicDrawUsage);
  }
}
