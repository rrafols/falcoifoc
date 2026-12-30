// The vehicles of src/cars/models.ts as they are seen from the air: thousands of them, in three lighter versions each
// (public/cars/cars.bin, made by scripts/build-cars.mjs). One draw per vehicle and version; the colours come from a small texture.
import * as THREE from 'three';
import { lite } from '../device';
import { ATMOSPHERE_GLSL, uAtm } from '../sky';
import { CARRIAGE_GLSL } from '../trains/light';
import { CARS } from './models';
import { STUFFS, type Colours } from './stuffs';

/** Up to which distance each version is used (m). */
const UP_TO = lite ? [0, 160, Infinity] : [75, 420, Infinity];
/** Colour (as in CSS), roughness and metal of what isn't painted. */
const LOOKS: Partial<Record<(typeof STUFFS)[number], [string, number, number]>> = {
  chrome: ['#b9bcbf', 0.2, 1], black: ['#101113', 0.45, 0], dark: ['#1b1a19', 0.8, 0.1], steel: ['#6c6f72', 0.5, 0.7], rubber: ['#171717', 0.95, 0],
  glass: ['#1a2226', 0.08, 0], lens: ['#d9d6c4', 0.15, 0], reflector: ['#cfcfcb', 0.2, 1], red: ['#7a0f0c', 0.3, 0], leather: ['#4a2c1c', 0.7, 0],
  canvas: ['#8f8668', 0.95, 0], wood: ['#7d5c37', 0.85, 0], brass: ['#a98744', 0.35, 1], grille: ['#4b4e50', 0.5, 0.6],
  dial: ['#1a2226', 0.1, 0], // windows of coaches, lit by night
};
/** What a pool draws. */
export interface Kinds {
  models: readonly { id: string; long: number; paints: Colours[] }[];
  /** In public/. */
  file: string;
  /** Up to which distance each version is used (m). */
  upTo: readonly number[];
  /** Has coaches, with something to be seen through their windows by night. */
  coaches?: boolean;
  /** Of their shadow, m. */
  wide: number;
  /** Shadows and beams at once. */
  most: [number, number];
}
const CAR_KINDS: Kinds = { models: CARS, file: 'cars/cars.bin', upTo: UP_TO, wide: 2.5, most: lite ? [200, 250] : [900, 1200] };

let sky: THREE.Texture | null = null;
const painted = new Set<THREE.MeshStandardMaterial>();
/** The sky that they shine with. */
export function setCarReflections(t: THREE.Texture): void {
  sky = t;
  for (const m of painted) m.envMap = t;
}

interface Listed { id: string; ahead: number[][]; behind: number[][]; levels: Level[] }
interface Level { vertices: number; indices: number; position: number; normal: number; stuff: number; index: number }
type Batch = THREE.InstancedMesh & { paint: THREE.InstancedBufferAttribute };

/** What is drawn flat on the road: a shadow under each car by day, the light of its lamps ahead of it by night. */
class Ground extends THREE.InstancedMesh {
  constructor(most: number, light: boolean) {
    super(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: { uAtm },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        ${ATMOSPHERE_GLSL}
        varying mediump vec2 vAt; varying mediump float vFade;
        void main() {
          vAt = uv;
          vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vec3 to = cameraPosition - world.xyz;
          float far = length(to);
          vFade = smoothstep(${light ? '1500.0, 700.0' : '900.0, 450.0'}, far) * ${light ? 'smoothstep(0.7, 0.4, DAYLIGHT)' : 'smoothstep(0.4, 0.8, DAYLIGHT)'};
          // Nearer than it is, or uneven streets would cover it.
          gl_Position = projectionMatrix * viewMatrix * vec4(world.xyz + to * min(0.3, ${light ? '1.6' : '0.5'} / far), 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        varying mediump vec2 vAt; varying mediump float vFade;
        void main() {
          #include <logdepthbuf_fragment>
          mediump vec2 q = vAt * 2.0 - 1.0;
          ${light
            ? 'mediump float along = vAt.x, wide = 0.22 + 0.78 * along; mediump float a = smoothstep(0.0, 0.12, along) * pow(1.0 - along, 1.4) * exp(-3.0 * q.y * q.y / (wide * wide)) * vFade; gl_FragColor = vec4(vec3(1.0, 0.86, 0.6) * a * 0.5, 1.0);'
            : 'mediump float a = smoothstep(1.0, 0.55, abs(q.x)) * smoothstep(1.0, 0.45, abs(q.y)) * vFade; gl_FragColor = vec4(0.0, 0.0, 0.0, 0.6 * a);'}
        }`,
      transparent: true, depthWrite: false, blending: light ? THREE.AdditiveBlending : THREE.NormalBlending,
    }), most);
    this.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.frustumCulled = false;
    this.renderOrder = 3;
    this.count = 0;
  }
}

export class CarPool extends THREE.Group {
  /** By model and version. */
  private batches: Batch[][] = [];
  private shadows: Ground;
  private beams: Ground;
  /** First row of each model in the texture; one row per paint. */
  private rows: number[] = [];
  private eye = new THREE.Vector3();
  private night = false;
  private frustum = new THREE.Frustum();
  private view = new THREE.Matrix4();
  private ball = new THREE.Sphere();
  private zoom = 1;
  private materials: THREE.MeshStandardMaterial[];
  private started = false;
  /** Four lamps for each model: where they are in its frame (m), and how many there are at that end, negative behind; 0 for none. */
  readonly spots: THREE.Vector4[];
  /** Triangles in the last picture. */
  triangles = 0;

  constructor(private kinds = CAR_KINDS) {
    super();
    this.matrixAutoUpdate = false;
    const { models, most } = kinds, { rows } = this;
    let count = 0;
    for (const { paints } of models) {
      rows.push(count);
      count += paints.length;
    }
    this.shadows = new Ground(most[0], false);
    this.beams = new Ground(most[1], true);
    this.spots = models.flatMap(() => [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 0, 0)));
    const data = new Uint8Array(STUFFS.length * count * 4), c = new THREE.Color(), extra = new Uint8Array(STUFFS.length * 4);
    STUFFS.forEach((s, i) => {
      const look = LOOKS[s];
      extra.set([255 * (look?.[1] ?? 0.32), 255 * (look?.[2] ?? 0), s === 'lens' ? 255 : s === 'dial' ? 70 : 0, s === 'red' ? 255 : 0], i * 4);
      models.forEach((car, k) => car.paints.forEach((p, j) => {
        c.set(look?.[0] ?? (s === 'second' ? p.second ?? p.paint : s === 'guard' ? p.guard ?? p.paint : p.paint)).convertLinearToSRGB();
        data.set([c.r * 255, c.g * 255, c.b * 255, 255], ((rows[k] + j) * STUFFS.length + i) * 4);
      }));
    });
    const texture = (d: Uint8Array<ArrayBuffer>, h: number) => Object.assign(new THREE.DataTexture(d, STUFFS.length, h), { needsUpdate: true });
    const uniforms = { uPaints: { value: texture(data, count) }, uLooks: { value: texture(extra, 1) } };
    this.materials = [new THREE.MeshStandardMaterial(), new THREE.MeshStandardMaterial()];
    for (const m of this.materials) {
      m.envMap = sky;
      painted.add(m);
      m.side = THREE.DoubleSide; // simplified shapes have a few triangles the wrong way round
      m.customProgramCacheKey = () => (kinds.coaches ? 'coaches' : 'cars');
      m.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
          .replace('#include <common>', `#include <common>
            attribute float stuff; attribute vec3 paint; uniform sampler2D uPaints, uLooks;
            varying mediump vec3 vPaint; varying mediump vec4 vLook; varying mediump float vDust;
            ${kinds.coaches ? 'varying vec3 vIn, vSight; varying mediump float vSeed;' : ''}`)
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            vPaint = texelFetch(uPaints, ivec2(int(stuff + 0.5), int(paint.x + 0.5)), 0).rgb;
            vPaint *= vPaint * (0.3 * vPaint + 0.7); // from sRGB
            vLook = texelFetch(uLooks, ivec2(int(stuff + 0.5), 0), 0);
            vDust = paint.y < 0.0 ? -1.0 : paint.y * (0.35 + 0.65 * smoothstep(1.3, 0.2, position.z));
            ${kinds.coaches ? 'vIn = position; vSeed = paint.y; vSight = transpose(mat3(instanceMatrix)) * (instanceMatrix * vec4(position, 1.0)).xyz;' : ''}
            if (vLook.w > 0.5 || vLook.z > 0.1) vLook.zw *= paint.z; // lamps on`);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying mediump vec3 vPaint; varying mediump vec4 vLook; varying mediump float vDust;' + (kinds.coaches ? `\nvarying vec3 vIn, vSight; varying mediump float vSeed;\n${CARRIAGE_GLSL}` : ''))
          .replace('#include <color_fragment>', 'bool burnt = vDust < 0.0; float dusty = max(vDust, 0.0); diffuseColor.rgb = burnt ? vPaint * 0.06 + vec3(0.02, 0.016, 0.013) : mix(vPaint, vec3(0.2, 0.17, 0.125), dusty);')
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = burnt ? 0.95 : mix(vLook.x, 0.95, dusty);')
          .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = burnt ? 0.0 : vLook.y * (1.0 - dusty);')
          .replace('#include <emissivemap_fragment>', `${kinds.coaches ? 'float pixel = length(fwidth(vIn)); if (vLook.z > 0.1 && vLook.z < 0.6) totalEmissiveRadiance += carriage(vIn, normalize(vSight), vSeed, pixel); else' : ''}
            totalEmissiveRadiance += vLook.z * vec3(2.6, 2.2, 1.5);
            totalEmissiveRadiance += vLook.w * vec3(1.6, 0.06, 0.03);`);
      };
    }
    this.add(this.shadows, this.beams);
  }

  /** Paints there are of a model. */
  static paints(model: number): number {
    return CARS[model].paints.length;
  }

  /** The first time there is somewhere to drive. */
  start(): void {
    if (this.started) return;
    this.started = true;
    void this.load().catch((err) => {
      this.started = false;
      console.warn('cars unavailable', err);
    });
  }
  private async load(): Promise<void> {
    const res = await fetch(`${import.meta.env.BASE_URL}${this.kinds.file}`);
    if (!res.ok) throw new Error(`${this.kinds.file}: ${res.status}`);
    const file = await res.arrayBuffer(), head = new DataView(file).getUint32(0, true), from = 4 + head;
    const index = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 4, head))) as Listed[];
    this.kinds.models.forEach(({ id }, k) => {
      const { ahead, behind } = index.find((c) => c.id === id)!;
      ahead.forEach(([x, y, z], i) => this.spots[k * 4 + i].set(x, y, z, ahead.length));
      behind.forEach(([x, y, z], i) => this.spots[k * 4 + 2 + i].set(x, y, z, -behind.length));
    });
    this.batches = this.kinds.models.map(({ id }) => index.find((c) => c.id === id)!.levels.map((l, i) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(new Int16Array(file, from + l.position, l.vertices * 3), (v) => v / 1000), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(Float32Array.from(new Int8Array(file, from + l.normal, l.vertices * 3), (v) => v / 127), 3));
      g.setAttribute('stuff', new THREE.BufferAttribute(Float32Array.from(new Uint8Array(file, from + l.stuff, l.vertices)), 1));
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(file, from + l.index, l.indices), 1));
      const mesh = new THREE.InstancedMesh(g, this.materials[i ? 1 : 0], 32) as unknown as Batch;
      mesh.frustumCulled = mesh.matrixAutoUpdate = false;
      this.room(mesh, 32);
      mesh.count = 0;
      this.add(mesh);
      return mesh;
    }));
  }
  private room(mesh: Batch, n: number): void {
    const bigger = (old: THREE.BufferAttribute | undefined, size: number) => {
      const a = new Float32Array(n * size);
      if (old) a.set((old.array as Float32Array).subarray(0, a.length));
      return new THREE.InstancedBufferAttribute(a, size).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    };
    const old = mesh.paint as THREE.InstancedBufferAttribute | undefined;
    if (old) mesh.dispose(); // frees the old buffers
    mesh.instanceMatrix = bigger(old && mesh.instanceMatrix, 16);
    mesh.paint = bigger(old, 3);
    mesh.geometry.setAttribute('paint', mesh.paint);
  }

  /** Before the cars of a picture. */
  begin(camera: THREE.PerspectiveCamera, night: boolean): void {
    this.night = night;
    camera.updateMatrixWorld();
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.frustum.setFromProjectionMatrix(this.view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    this.zoom = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / 0.6;
    for (const levels of this.batches) for (const m of levels) m.count = 0;
    this.shadows.count = this.beams.count = 0;
  }
  /** Whether they are there to be drawn. */
  get ready(): boolean {
    return this.batches.length > 0;
  }
  /** A car with its middle on the road at x, y, z, facing fx, fy and climbing `up` per metre. `lit`: its lamps, by night; `beam`: they light the way. */
  put(model: number, paint: number, dust: number, x: number, y: number, z: number, fx: number, fy: number, up: number, size: number, far: number, lit = true, beam = true, roll = 0, burnt = false): void {
    const levels = this.batches[model];
    if (!levels || size <= 0) return;
    const { eye } = this, { upTo, wide } = this.kinds, long = this.kinds.models[model].long;
    this.ball.center.set(x, y, z);
    this.ball.radius = this.night ? 22 : long;
    if (!this.frustum.intersectsSphere(this.ball)) return;
    const seen = far * this.zoom, mesh = levels[seen < upTo[0] ? 0 : seen < upTo[1] ? 1 : 2], i = mesh.count;
    if (i === mesh.instanceMatrix.count) this.room(mesh, i * 2);
    // Relative to the camera: 32 bits are not enough far from the origin. The z axis stands on the slope.
    const l = Math.hypot(1, up), ax = fx / l, ay = fy / l, az = up / l, dx = x - eye.x, dy = y - eye.y, dz = z - eye.z;
    const co = Math.cos(roll), si = Math.sin(roll);
    const set = (to: Float32Array, at: number, a: number, b: number, h: number, ahead: number, lift: number, c = 1, s = 0) => {
      // Its left side and what is up for it, turned about the way it faces.
      const ux = -az * fx, uy = -az * fy, uz = 1 / l;
      to[at] = ax * a; to[at + 1] = ay * a; to[at + 2] = az * a; to[at + 3] = 0;
      to[at + 4] = (-fy * c + ux * s) * b; to[at + 5] = (fx * c + uy * s) * b; to[at + 6] = uz * s * b; to[at + 7] = 0;
      to[at + 8] = (ux * c + fy * s) * h; to[at + 9] = (uy * c - fx * s) * h; to[at + 10] = uz * c * h; to[at + 11] = 0;
      to[at + 12] = dx + ax * ahead; to[at + 13] = dy + ay * ahead; to[at + 14] = dz + az * ahead + lift; to[at + 15] = 1;
    };
    set(mesh.instanceMatrix.array as Float32Array, i * 16, size, size, size, 0, 0, co, si);
    (mesh.paint.array as Float32Array).set([this.rows[model] + paint, burnt ? -1 : dust, this.night && lit ? 1 : 0], i * 3);
    mesh.count = i + 1;
    const flat = this.night ? this.beams : this.shadows;
    if ((beam || !this.night) && seen < (this.night ? 1500 : 900) && flat.count < flat.instanceMatrix.count) set(flat.instanceMatrix.array as Float32Array, flat.count++ * 16, this.night ? 17 : long * 1.25, this.night ? 7 : wide, 1, this.night ? long / 2 + 8 : 0, 0.12);
  }
  end(): void {
    this.matrixWorld.copy(this.matrix.makeTranslation(this.eye.x, this.eye.y, this.eye.z));
    this.triangles = 0;
    const send = (a: THREE.InstancedBufferAttribute, n: number) => {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    };
    for (const m of [...this.batches.flat(), this.shadows, this.beams]) {
      m.visible = m.count > 0;
      if (!m.visible) continue;
      m.matrixWorld.copy(this.matrixWorld);
      send(m.instanceMatrix, m.count);
      if ((m as Batch).paint) send((m as Batch).paint, m.count);
      this.triangles += (m.count * m.geometry.index!.count) / 3;
    }
  }
}
export const MODELS = CARS.map(({ id }) => id);
export const LONG = CARS.map(({ long }) => long);
