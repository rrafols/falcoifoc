// Wind turbines, where OpenStreetMap has them (lamps/turbines.bin, from scripts/build-lamps.mjs). The map seldom says how large
// they are: a white tower of 82 m with three blades of 40 m, or smaller where they stand close together, as the old ones do.
// Their red lights are in lamps.ts, just above.
import * as THREE from 'three';

const HUB = 82, BLADE = 40;
/** Drawn up to here (m); before that they shrink into the ground, thinner than a pixel. */
const FAR = 26_000;

/** How large each is, 0..1, by its place (E, N). */
const sizes = new Map<string, number>();
export const turbineSize = (e: number, n: number): number => sizes.get(`${Math.round(e)} ${Math.round(n)}`) ?? 1;

type HeightAt = (x: number, y: number) => number | null;

/** One turbine, facing −y, its foot at the origin. `turns`: 1 for what goes round with the hub. */
function shape(): THREE.BufferGeometry {
  const at: number[] = [], normal: number[] = [], turns: number[] = [];
  const add = (g: THREE.BufferGeometry, turning: number) => {
    const p = g.index ? g.toNonIndexed() : g;
    at.push(...p.getAttribute('position').array);
    normal.push(...p.getAttribute('normal').array);
    for (let i = 0; i < p.getAttribute('position').count; i++) turns.push(turning);
  };
  // Down below the ground, as slopes are steep.
  add(new THREE.CylinderGeometry(1.15, 2.1, HUB + 6, 12, 1, true).rotateX(Math.PI / 2).translate(0, 0, (HUB - 6) / 2), 0);
  add(new THREE.BoxGeometry(3.2, 9.5, 3.4).translate(0, 1.8, HUB + 0.4), 0);
  add(new THREE.ConeGeometry(1.7, 3, 10).rotateX(Math.PI).translate(0, -4.4, HUB), 1);
  // A blade: narrow at the hub, widest near it, and thin at its end; seen from both sides.
  const outline: [r: number, back: number, front: number][] = [[1, -0.7, 0.7], [8, -2.3, 0.9], [22, -1.4, 0.6], [BLADE, -0.25, 0.15]];
  const blade: number[] = [];
  for (let i = 1; i < outline.length; i++) {
    const [r0, a0, b0] = outline[i - 1], [r1, a1, b1] = outline[i], y0 = -4.2 - r0 * 0.02, y1 = -4.2 - r1 * 0.02, thick = 0.5;
    for (const [s, flip] of [[-1, false], [1, true]] as const) {
      const c = [[a0, y0, r0], [(a0 + b0) / 2, y0 + s * thick * (1 - r0 / 50), r0], [b0, y0, r0], [a1, y1, r1], [(a1 + b1) / 2, y1 + s * thick * (1 - r1 / 50), r1], [b1, y1, r1]];
      for (const t of [[0, 1, 3], [1, 4, 3], [1, 2, 4], [2, 5, 4]]) for (const k of flip ? [t[0], t[2], t[1]] : t) blade.push(...c[k]);
    }
  }
  const one = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(blade, 3));
  one.computeVertexNormals();
  for (let i = 0; i < 3; i++) add(one.clone().rotateY((i * 2 * Math.PI) / 3).translate(0, 0, HUB), 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('turns', new THREE.Float32BufferAttribute(turns, 1));
  return g;
}

export class Turbines extends THREE.Group {
  private at: Int32Array | null = null;
  private mesh: THREE.InstancedMesh | null = null;
  private angle = { value: 0 };
  private next = 0;
  private size = new THREE.Vector3();
  private place = new THREE.Matrix4();

  constructor(private origin: [number, number], base: string) {
    super();
    fetch(`${base}lamps/turbines.bin`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then((b) => this.build(new Int32Array(b)), (err) => console.warn('Wind turbines unavailable', err));
  }

  private build(at: Int32Array): void {
    const material = new THREE.MeshStandardMaterial({ color: 0xe9ebec, roughness: 0.6, metalness: 0, side: THREE.DoubleSide });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTurn = this.angle;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          attribute float turns; uniform float uTurn;
          /** Every one at its own angle, and not all at the same speed. */
          mat2 spin() {
            float own = fract(sin(dot(instanceMatrix[3].xy, vec2(0.0129, 0.0782))) * 437.5), a = own * 6.283 + uTurn * (0.85 + 0.3 * fract(own * 7.0));
            return mat2(cos(a), sin(a), -sin(a), cos(a));
          }`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nif (turns > 0.5) objectNormal.xz = spin() * objectNormal.xz;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          if (turns > 0.5) transformed.xz = spin() * (transformed.xz - vec2(0.0, ${HUB.toFixed(1)})) + vec2(0.0, ${HUB.toFixed(1)});
          transformed *= smoothstep(${FAR.toFixed(1)}, ${(FAR * 0.8).toFixed(1)}, distance((modelMatrix * instanceMatrix[3]).xyz, cameraPosition));`);
    };
    this.mesh = new THREE.InstancedMesh(shape(), material, at.length / 2);
    this.mesh.frustumCulled = false; // they are all over the country
    this.mesh.instanceMatrix.array.fill(0); // unseen until its ground is known
    for (let i = 0; i < at.length; i += 2) {
      let room = Infinity;
      for (let j = 0; j < at.length; j += 2) if (j !== i) room = Math.min(room, Math.hypot(at[i] - at[j], at[i + 1] - at[j + 1]));
      sizes.set(`${at[i]} ${at[i + 1]}`, THREE.MathUtils.clamp(room / 130, 0.4, 1));
    }
    this.at = at;
    this.add(this.mesh);
  }

  /** `wind`: m/s. The ground gets finer as the aircraft comes near: some are put on it again in every frame. */
  update(camera: THREE.PerspectiveCamera, wind: number, dt: number, heightAt: HeightAt): void {
    if (!this.at || !this.mesh) return;
    // From 8 to 17 turns a minute.
    this.angle.value += dt * THREE.MathUtils.clamp(0.7 + wind * 0.09, 0.8, 1.8);
    let moved = false;
    for (let n = 0; n < 40; n++) {
      const i = (this.next = (this.next + 1) % this.mesh.count), x = this.at[i * 2] - this.origin[0], y = this.at[i * 2 + 1] - this.origin[1];
      if (Math.hypot(x - camera.position.x, y - camera.position.y) > FAR + 2000) continue;
      const z = heightAt(x, y);
      if (z === null || z === this.mesh.instanceMatrix.array[i * 16 + 14]) continue;
      // Facing the north-west, where the wind mostly comes from here, each a little to one side.
      this.mesh.setMatrixAt(i, this.place.makeRotationZ((Math.PI * 5) / 4 + Math.sin(x + y) * 0.12).scale(this.size.setScalar(turbineSize(this.at[i * 2], this.at[i * 2 + 1]))).setPosition(x, y, z));
      moved = true;
    }
    if (moved) this.mesh.instanceMatrix.needsUpdate = true;
  }
}
