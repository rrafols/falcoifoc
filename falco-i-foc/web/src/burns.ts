// Soot on the city: spheres that darken whatever is inside, so it goes round corners by itself. A table in a
// texture has a row for each piece of the city that has any; the others only check that they have none.
import * as THREE from 'three';

const ACROSS = 16, ROWS = 512;
/** The oldest go first. */
const MOST = 400;

/** `burnt(colour)`; needs `vCity`, the position in the world. */
export const BURN_GLSL = /* glsl */ `
  uniform highp sampler2D uBurns;
  uniform int uBurnRow;
  float burnHash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float burnNoise(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(burnHash(i), burnHash(i + vec3(1, 0, 0)), f.x), mix(burnHash(i + vec3(0, 1, 0)), burnHash(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(burnHash(i + vec3(0, 0, 1)), burnHash(i + vec3(1, 0, 1)), f.x), mix(burnHash(i + vec3(0, 1, 1)), burnHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
  }
  vec3 burnt(vec3 c) {
    // The nearest first of all: most of a piece is far from any.
    float near = 9.0;
    for (int i = 0; i < ${ACROSS}; i++) {
      vec4 b = texelFetch(uBurns, ivec2(i, uBurnRow), 0);
      if (b.w <= 0.0) break;
      vec3 d = (vCity - b.xyz) / b.w;
      d.z *= d.z > 0.0 ? 0.6 : 1.0; // smoke stains upwards
      near = min(near, length(d));
    }
    if (near > 1.35) return c;
    near += (0.65 * burnNoise(vCity * 0.55) + 0.35 * burnNoise(vCity * 1.9) - 0.5) * 0.7;
    float soot = 1.0 - smoothstep(0.4, 1.1, near), core = 1.0 - smoothstep(0.15, 0.62, near);
    return mix(c * (1.0 - 0.88 * soot), vec3(0.012, 0.011, 0.01), core * 0.9);
  }`;

interface Piece {
  row: { value: number; used?: () => void };
  at: THREE.Vector3;
  radius: number;
}

export class Burns {
  private data = new Float32Array(ACROSS * ROWS * 4);
  private texture = new THREE.DataTexture(this.data, ACROSS, ROWS, THREE.RGBAFormat, THREE.FloatType);
  readonly uniform = { value: this.texture };
  private rows = new WeakMap<THREE.Material, { value: number; used?: () => void }>();
  private pieces = new Map<THREE.Object3D, Piece[]>();
  private free = Array.from({ length: ROWS }, (_, i) => ROWS - 1 - i);
  private all: { at: THREE.Vector3; radius: number }[] = [];

  constructor() {
    this.texture.needsUpdate = true;
  }

  /** The uniform that says which row a material has. */
  rowOf(material: THREE.Material): { value: number; used?: () => void } {
    let row = this.rows.get(material);
    if (!row) this.rows.set(material, (row = { value: -1 }));
    return row;
  }

  /** A piece of the city has arrived, perhaps a finer version of one that had burns. */
  add(scene: THREE.Object3D, group: THREE.Matrix4): void {
    const list: Piece[] = [];
    scene.updateMatrixWorld(true);
    // On its own or already in its group?
    const world = scene.parent ? new THREE.Matrix4() : group;
    scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      const s = mesh.geometry.boundingSphere!.clone().applyMatrix4(mesh.matrixWorld).applyMatrix4(world);
      const piece = { row: this.rowOf((mesh.userData.material ?? mesh.material) as THREE.Material), at: s.center, radius: s.radius };
      list.push(piece);
      if (this.all.some((b) => this.touches(piece, b))) this.fill(piece);
    });
    this.pieces.set(scene, list);
  }
  drop(scene: THREE.Object3D): void {
    for (const p of this.pieces.get(scene) ?? []) this.release(p);
    this.pieces.delete(scene);
  }

  burn(at: THREE.Vector3, radius: number): void {
    const b = { at: at.clone(), radius };
    this.all.push(b);
    if (this.all.length > MOST) this.all.shift();
    for (const list of this.pieces.values()) for (const p of list) if (this.touches(p, b)) this.fill(p);
  }
  clear(): void {
    if (!this.all.length) return;
    this.all.length = 0;
    for (const list of this.pieces.values()) for (const p of list) this.release(p);
  }
  dispose(): void {
    this.texture.dispose();
  }

  private touches(p: Piece, b: { at: THREE.Vector3; radius: number }): boolean {
    return p.at.distanceTo(b.at) < p.radius + b.radius * 2.3;
  }
  private release(p: Piece): void {
    if (p.row.value >= 0) this.free.push(p.row.value);
    p.row.value = -1;
  }
  private fill(p: Piece): void {
    if (p.row.value < 0) {
      const row = this.free.pop();
      if (row === undefined) return;
      p.row.value = row;
      p.row.used?.();
    }
    // The largest, if there are too many.
    const list = this.all.filter((b) => this.touches(p, b)).sort((a, b) => b.radius - a.radius).slice(0, ACROSS), from = p.row.value * ACROSS * 4;
    this.data.fill(0, from, from + ACROSS * 4);
    list.forEach((b, i) => this.data.set([b.at.x, b.at.y, b.at.z, b.radius], from + i * 4));
    this.texture.needsUpdate = true;
  }
}
