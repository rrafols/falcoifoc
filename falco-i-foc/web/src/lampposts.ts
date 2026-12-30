// The posts under the lights of src/citylights.ts, seen from nearby: four models, in three versions each. They stand where the
// lamps do, pointing over the street, and those that would come out of a roof or a tree of the 3D city are left out.
import * as THREE from 'three';
import { lite } from './device';
import { uAtm } from './sky';

/** How far each version is used (m): whole, plain, and no more than a pole. The last stretch of each fades into the next. */
const UP_TO = lite ? [0, 110, 200] : [60, 350, 700];
/** Lamps by squares of this side (m), to find those nearby. */
const SQUARE = 100;
/** The camera moves this far before they are chosen again (m). */
const AGAIN = 12;
const MOST = lite ? [1, 350, 500] : [160, 1600, 4200];

/** Street, avenue, motorway, and the iron lantern of promenades and of old streets. */
export type PostModel = 0 | 1 | 2 | 3;
/** Height of the light of each (m). */
export const POST_TALL = [7, 7, 9, 4.9];

/** Triangles with a colour, how much of the lamp's light they give off, and the axis of the pole they belong to. */
class Shape {
  position: number[] = [];
  normal: number[] = [];
  colour: number[] = [];
  glow: number[] = [];
  spine: number[] = [];
  add(g: THREE.BufferGeometry, colour: string, glow = 0, spine: [number, number] | null = null): this {
    const flat = g.index ? g.toNonIndexed() : g, p = flat.getAttribute('position'), n = flat.getAttribute('normal'), c = new THREE.Color(colour);
    for (let i = 0; i < p.count; i++) {
      this.position.push(p.getX(i), p.getY(i), p.getZ(i));
      this.normal.push(n.getX(i), n.getY(i), n.getZ(i));
      this.colour.push(c.r, c.g, c.b);
      this.glow.push(glow);
      this.spine.push(spine?.[0] ?? 0, spine?.[1] ?? 0, spine ? 1 : 0);
    }
    return this;
  }
  /** Upright, from z0 to z1. */
  pole(x: number, z0: number, z1: number, r0: number, r1: number, sides: number, colour: string, thin = false): this {
    return this.add(new THREE.CylinderGeometry(r1, r0, z1 - z0, sides, 1, thin).rotateX(Math.PI / 2).translate(x, 0, (z0 + z1) / 2), colour, 0, thin ? [x, 0] : null);
  }
  /** From one point to another of the plane that the post is in. */
  arm(x0: number, z0: number, x1: number, z1: number, r: number, sides: number, colour: string): this {
    const long = Math.hypot(x1 - x0, z1 - z0);
    return this.add(new THREE.CylinderGeometry(r * 0.8, r, long, sides, 1, true).rotateX(Math.PI / 2).rotateY(Math.atan2(x1 - x0, z1 - z0)).translate((x0 + x1) / 2, 0, (z0 + z1) / 2), colour);
  }
  box(x: number, z: number, long: number, wide: number, high: number, colour: string, glow = 0): this {
    return this.add(new THREE.BoxGeometry(long, wide, high).translate(x, 0, z), colour, glow);
  }
  build(): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    for (const [name, a, n] of [['position', this.position, 3], ['normal', this.normal, 3], ['color', this.colour, 3], ['glow', this.glow, 1], ['spine', this.spine, 3]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
    return g;
  }
}
const GREY = '#7c8286', DARK = '#3f4548', IRON = '#20282a', GLASS = '#e9e2cf', DEEP = -2.5; // they go some way into the ground, which is uneven
/** A head that hangs over the street, with its glass below; x: its middle. */
function head(s: Shape, x: number, z: number, long: number, fine: boolean): void {
  if (!fine) return void s.box(x, z + 0.06, long, 0.26, 0.12, DARK).box(x, z - 0.02, long * 0.7, 0.2, 0.04, GLASS, 1);
  const top = new THREE.CylinderGeometry(0.11, 0.19, 0.13, 8).rotateX(Math.PI / 2).scale(long / 0.38, 0.85, 1).translate(x, 0, z + 0.09);
  s.add(top, DARK).add(new THREE.CylinderGeometry(0.155, 0.11, 0.06, 8).rotateX(Math.PI / 2).scale(long / 0.38, 0.85, 1).translate(x, 0, z - 0.005), GLASS, 1);
}
/** Of a model, version by version. The light is over the origin; the street, towards +x. */
function shapes(model: PostModel): THREE.InstancedBufferGeometry[] {
  const tall = POST_TALL[model];
  return [0, 1, 2].map((level) => {
    const s = new Shape(), fine = level === 0, sides = [12, 5, 3][level];
    if (model === 3) {
      s.pole(0, DEEP, tall - 0.35, fine ? 0.06 : 0.07, 0.045, sides, IRON, !fine);
      if (level === 2) return s.box(0, tall, 0.36, 0.36, 0.5, GLASS, 0.8).build();
      if (fine) {
        // Cast iron: a foot in steps, rings, and the bar for the ladder.
        for (const [z0, z1, r0, r1] of [[DEEP, 0.16, 0.21, 0.2], [0.16, 0.75, 0.15, 0.1], [0.75, 0.83, 0.13, 0.13], [2.5, 2.58, 0.085, 0.085], [tall - 0.55, tall - 0.42, 0.06, 0.12]]) s.pole(0, z0, z1, r0, r1, 10, IRON);
        s.add(new THREE.CylinderGeometry(0.016, 0.016, 0.62, 6).translate(0, 0, tall - 0.72), IRON);
      }
      // The lantern: four panes that open upwards, with a roof and a knob.
      s.add(new THREE.CylinderGeometry(0.23, 0.135, 0.5, 4, 1, true).rotateX(Math.PI / 2).rotateZ(Math.PI / 4).translate(0, 0, tall - 0.08), GLASS, 0.8);
      s.add(new THREE.CylinderGeometry(0.05, 0.28, 0.2, 4).rotateX(Math.PI / 2).rotateZ(Math.PI / 4).translate(0, 0, tall + 0.27), IRON);
      if (fine) {
        s.add(new THREE.SphereGeometry(0.045, 8, 6).translate(0, 0, tall + 0.41), IRON).box(0, tall - 0.34, 0.24, 0.24, 0.04, IRON);
        for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) s.add(new THREE.CylinderGeometry(0.012, 0.012, 0.52, 4).rotateX(Math.PI / 2).translate(x * 0.13, y * 0.13, tall - 0.08), IRON);
      }
      return s.build();
    }
    const back = [1.5, 1.9, 2.4][model], top = tall + [0.35, 0.5, 0.6][model], long = [0.62, 0.7, 0.85][model];
    s.pole(-back, DEEP, top, fine ? 0.085 : 0.09, 0.05, sides, GREY, !fine);
    if (level === 2) return s.box(-0.1, tall + 0.04, long, 0.26, 0.12, GREY, 0.35).build();
    if (fine) {
      s.pole(-back, DEEP, 1.05, 0.13, 0.12, 12, GREY).pole(-back, 1.05, 1.13, 0.13, 0.085, 12, DARK).box(-back + 0.115, 0.62, 0.03, 0.12, 0.34, DARK);
      // The arm bends over the street.
      let [x, z] = [-back, top - 0.02];
      for (let i = 1; i <= 5; i++) {
        const k = i / 5, nx = -back + (back - long * 0.35) * k, nz = top - 0.02 + 0.16 * Math.sin(k * Math.PI * 0.8) - (top - tall - 0.12) * k ** 3;
        s.arm(x, z, nx, nz, 0.042, 8, GREY);
        [x, z] = [nx, nz];
      }
    } else s.arm(-back, top - 0.05, -long * 0.35, tall + 0.1, 0.045, 3, GREY);
    head(s, 0, tall + 0.03, long, fine);
    if (model === 1) {
      // A second, lower one over the pavement.
      s.arm(-back, tall - 2.1, -back - 0.95, tall - 1.95, 0.035, fine ? 8 : 3, GREY);
      head(s, -back - 1.1, tall - 2.05, 0.46, fine);
    }
    return s.build();
  });
}

const uNight = { value: 0 }, uPixel = { value: 0.001 }, uMist = { value: 0 };
/** Colours of the light, as in src/citylights.ts. */
const LIGHT = ['1.0, 0.68, 0.36', '1.0, 0.8, 0.55', '1.0, 0.62, 0.28', '1.0, 0.74, 0.45'];
/** Dots that let more or less of it be seen, for the places where one version gives way to the next. */
const FADE = /* glsl */ `
  float dots = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (vFade <= dots) discard;`;

function dress(model: PostModel, level: number): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25, side: THREE.DoubleSide });
  m.customProgramCacheKey = () => `lamppost ${model} ${level}`;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uNight, uPixel });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float glow; attribute vec3 spine; uniform float uPixel; varying mediump float vGlow, vFade, vHigh;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        float away = length((modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 4.0, 1.0)).xyz);
        // Never thinner than most of a pixel, or it would flicker; what it gains in width it loses in strength.
        float thin = spine.z > 0.5 ? max(1.0, away * uPixel * 0.35 / 0.07) : 1.0;
        transformed.xy = spine.xy + (transformed.xy - spine.xy) * (spine.z > 0.5 ? thin : 1.0);
        vGlow = glow; vHigh = position.z;
        vFade = ${level === 2 ? '1.0 / pow(thin, 0.7) *' : ''} smoothstep(${UP_TO[level].toFixed(1)}, ${(UP_TO[level] * (level === 2 ? 0.75 : 0.9)).toFixed(1)}, away)
          ${level && UP_TO[level - 1] ? `* smoothstep(${(UP_TO[level - 1] * 0.88).toFixed(1)}, ${(UP_TO[level - 1] * 0.92).toFixed(1)}, away)` : ''};`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uNight; varying mediump float vGlow, vFade, vHigh;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>${FADE}`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        // The lamp itself, and what it throws on its own post.
        totalEmissiveRadiance += uNight * vec3(${LIGHT[model]}) * (vGlow * 3.2 + diffuseColor.rgb * 0.5 * smoothstep(-1.0, ${POST_TALL[model].toFixed(1)}, vHigh) * (1.0 - vGlow));`);
  };
  return m;
}

/** Rain, snow and mist under a lamp, lit by it. */
function cone(model: PostModel, at: THREE.InstancedBufferAttribute): THREE.Mesh {
  const tall = POST_TALL[model], g = new THREE.InstancedBufferGeometry(), wide = model === 3 ? 2.2 : 3.4;
  const c = new THREE.CylinderGeometry(0.12, wide, tall, 20, 1, true).rotateX(Math.PI / 2).translate(0, 0, tall / 2);
  g.index = c.index;
  for (const n of ['position', 'normal']) g.setAttribute(n, c.getAttribute(n));
  g.setAttribute('place', at);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { uNight, uMist, uAtm },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec4 place; varying mediump float vHigh, vEdge, vFar;
      void main() {
        vec4 view = modelViewMatrix * vec4(position + place.xyz, 1.0);
        vHigh = position.z / ${tall.toFixed(1)};
        vEdge = abs(dot(normalize(normalMatrix * normal), normalize(view.xyz)));
        vFar = smoothstep(170.0, 70.0, -view.z) * smoothstep(2.0, 9.0, -view.z);
        gl_Position = projectionMatrix * view;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform float uNight, uMist; varying mediump float vHigh, vEdge, vFar;
      void main() {
        #include <logdepthbuf_fragment>
        gl_FragColor = vec4(vec3(${LIGHT[model]}) * uNight * uMist * vFar * vEdge * vEdge * vHigh * vHigh * 0.16, 1.0);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  return mesh;
}

type Batch = THREE.InstancedMesh;
export interface Lamps {
  /** x, y, z of the light, three by three. */
  at: Float32Array;
  /** Model of each, or 255 for the lights that have no post. */
  model: Uint8Array;
  /** Where each points, in sixteenths of a turn. */
  turn: Uint8Array;
}

export class LampPosts extends THREE.Group {
  private squares = new Map<number, number[]>();
  private batches: Batch[][];
  private cones: THREE.Mesh[];
  private chosen = new THREE.Vector3(Infinity, 0, 0);
  private since = 0;
  /** Share of the distance they are seen at, when the computer can't keep up. */
  share = 1;

  constructor(private lamps: Lamps) {
    super();
    const { at, model } = lamps;
    for (let i = 0; i < model.length; i++) {
      if (model[i] === 255) continue;
      const k = this.key(Math.floor(at[i * 3] / SQUARE), Math.floor(at[i * 3 + 1] / SQUARE)), list = this.squares.get(k);
      if (list) list.push(i);
      else this.squares.set(k, [i]);
    }
    this.batches = ([0, 1, 2, 3] as PostModel[]).map((m) => shapes(m).map((g, level) => {
      const mesh = new THREE.InstancedMesh(g, dress(m, level), MOST[level]);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.add(mesh);
      return mesh;
    }));
    this.cones = ([0, 1, 2, 3] as PostModel[]).map((m) => {
      const mesh = cone(m, new THREE.InstancedBufferAttribute(new Float32Array(400 * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute);
      this.add(mesh);
      return mesh;
    });
  }
  private key(i: number, j: number): number {
    return (i + 5000) * 10000 + j + 5000;
  }

  /** `night`: 0 by day, 1 with the lamps on; `mist`: how much there is in the air to be lit; `roof`: top of what stands at a place. */
  update(camera: THREE.PerspectiveCamera, pixels: number, night: number, mist: number, roof: (x: number, y: number) => number | null): void {
    uNight.value = night;
    uMist.value = mist;
    uPixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / pixels;
    for (const c of this.cones) c.visible = night > 0.02 && mist > 0.02 && (c.geometry as THREE.InstancedBufferGeometry).instanceCount > 0;
    const eye = camera.position;
    // Again every second even if the camera is still: finer ground and more of the city keep arriving.
    if (eye.distanceTo(this.chosen) < AGAIN && performance.now() - this.since < 1000) return;
    this.chosen.copy(eye);
    this.since = performance.now();
    this.position.copy(eye);
    const { at, model, turn } = this.lamps, reach = UP_TO[2] * this.share, counts = this.batches.map(() => [0, 0, 0]), wet = [0, 0, 0, 0];
    const i0 = Math.floor((eye.x - reach) / SQUARE), i1 = Math.floor((eye.x + reach) / SQUARE), j0 = Math.floor((eye.y - reach) / SQUARE), j1 = Math.floor((eye.y + reach) / SQUARE);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) for (const l of this.squares.get(this.key(i, j)) ?? []) {
      const x = at[l * 3], y = at[l * 3 + 1], z = at[l * 3 + 2], m = model[l], dx = x - eye.x, dy = y - eye.y, ground = z - POST_TALL[m], dz = ground - eye.z, d = Math.hypot(dx, dy, dz + 4);
      if (d > reach || z < -500) continue;
      // A tree or a house of the 3D city is there.
      const top = roof(x, y);
      if (top !== null && top > ground + 3.2) continue;
      const a = (turn[l] / 8) * Math.PI, c = Math.cos(a), s = Math.sin(a);
      // While the camera moves on, a post may need the version next to its own: it is in both, and the shader hides one.
      for (let level = 0; level < 3; level++) {
        if (d > UP_TO[level] + AGAIN || (level && d < UP_TO[level - 1] * 0.88 - AGAIN)) continue;
        const mesh = this.batches[m][level], n = counts[m][level];
        if (n >= MOST[level]) continue;
        const e = mesh.instanceMatrix.array as Float32Array, o = n * 16;
        e[o] = c; e[o + 1] = s; e[o + 2] = 0; e[o + 3] = 0;
        e[o + 4] = -s; e[o + 5] = c; e[o + 6] = 0; e[o + 7] = 0;
        e[o + 8] = 0; e[o + 9] = 0; e[o + 10] = 1; e[o + 11] = 0;
        e[o + 12] = dx; e[o + 13] = dy; e[o + 14] = dz; e[o + 15] = 1;
        counts[m][level] = n + 1;
      }
      if (d < 180 && wet[m] < 400) ((this.cones[m].geometry.getAttribute('place') as THREE.InstancedBufferAttribute).array as Float32Array).set([dx, dy, dz, 0], wet[m]++ * 4);
    }
    const send = (a: THREE.InstancedBufferAttribute, n: number) => {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    };
    this.batches.forEach((levels, m) => levels.forEach((mesh, level) => {
      mesh.count = counts[m][level];
      mesh.visible = mesh.count > 0;
      if (mesh.count) send(mesh.instanceMatrix, mesh.count);
    }));
    this.cones.forEach((c, m) => {
      (c.geometry as THREE.InstancedBufferGeometry).instanceCount = wet[m];
      if (wet[m]) send(c.geometry.getAttribute('place') as THREE.InstancedBufferAttribute, wet[m]);
    });
  }
  /** Posts and triangles in the last picture, for tests. */
  get drawn(): { posts: number[]; triangles: number } {
    const posts = [0, 1, 2].map((l) => this.batches.reduce((n, b) => n + b[l].count, 0));
    return { posts, triangles: this.batches.reduce((n, b) => n + b.reduce((k, mesh) => k + (mesh.count * mesh.geometry.getAttribute('position').count) / 3, 0), 0) };
  }

  dispose(): void {
    for (const m of [...this.batches.flat(), ...this.cones]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
      if (m instanceof THREE.InstancedMesh) m.dispose();
    }
  }
}
