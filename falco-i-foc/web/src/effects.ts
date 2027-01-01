// Smoke, fire, explosions and dust, in one draw call. Fire and smoke are animated pictures of a simulated fire
// (scripts/bake-fire.mjs); what is small or far, soft round spots.
import * as THREE from 'three';
import type { Sea } from './sea';
import { VEIL_GLSL, veilUniforms } from './clouds';
import { ATMOSPHERE_GLSL, uAtm } from './sky';
import { lite } from './device';
import { FIRELIGHT_GLSL, gather, shine, uFires } from './firelight';

const MAX = 6000;
/** Beyond this many layers of smoke over the whole view, trails get thinner. */
const BUDGET = 2.2;
/** Beyond this many, only some of the puffs are drawn, denser. More layers can't be told apart, and each costs the same. */
const LAYERS = 4;

export interface Puff {
  size: number; // m
  grow?: number; // m/s
  life: number; // s
  color: [number, number, number]; // linear, 0..1: brighter is cut off and turns yellow
  /** Colour at the end of its life. */
  to?: [number, number, number];
  alpha?: number;
  drag?: number;
  rise?: number; // m/s²
  /** `flames` stay where they are and lick upwards; `burst` is a ball of burning gas that ends as smoke, in `color`. Otherwise by its colour and size. */
  kind?: 'flames' | 'burst' | 'smoke' | 'soft';
  /** Of a burst: the part of its life that is seen, 0..1. */
  from?: number;
  until?: number;
}

// ---------- The pictures ----------
const GRID = 8, FRAMES = GRID * GRID, RATE = 24; // pictures per second
const pictures = { uFlames: { value: null as THREE.Texture | null }, uBurst: { value: null as THREE.Texture | null }, uReady: { value: 0 } };
let asked = false;
/** Three grey planes, one above the other (heat, cover, light), become the channels of one texture. */
async function unfold(name: string): Promise<THREE.Texture> {
  const image = await new THREE.ImageLoader().loadAsync(`${import.meta.env.BASE_URL}fire/${name}.webp`);
  const w = lite ? image.width >> 1 : image.width, c = Object.assign(document.createElement('canvas'), { width: w, height: w * 3 }), g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(image, 0, 0, w, w * 3);
  const from = g.getImageData(0, 0, w, w * 3).data, n = w * w, to = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) to[i * 4 + k] = from[(i + k * n) * 4];
  const t = new THREE.DataTexture(to, w, w);
  Object.assign(t, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, needsUpdate: true });
  return t;
}
function load(): void {
  if (asked) return;
  asked = true;
  // Until they are there, or without them, everything is soft spots.
  void Promise.all([unfold('flames'), unfold('burst')]).then(([a, b]) => {
    pictures.uFlames.value = a;
    pictures.uBurst.value = b;
    pictures.uReady.value = 1;
  }).catch((err) => console.warn('pictures of fire unavailable', err));
}
const SOFT = 0, FLAMES = 1, BURST = 2, SMOKE = 3;
function kindOf({ kind, size, grow = 0, life, color: [r, g, b] }: Puff): number {
  if (kind) return { soft: SOFT, flames: FLAMES, burst: BURST, smoke: SMOKE }[kind];
  if (r > 0.7 && r > b * 2) return size > 1.2 && life > 0.25 ? BURST : SOFT;
  return Math.max(r, g, b) < 0.5 && size + grow * life > 3 ? SMOKE : SOFT;
}
const SHELVES = 1024;
/** Smoke of burning fuel, linear. */
const SOOT: [number, number, number] = [0.012, 0.011, 0.01];
const from = new THREE.Vector3(), away = new THREE.Vector3();

/** A puff as it was made, to make it again (replay.ts). */
export interface PuffLog {
  t: number;
  /** Position and velocity. */
  at: number[];
  rank: number;
  p: Puff;
}

export class Effects extends THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
  /** Blows the smoke along, m/s. */
  readonly wind = new THREE.Vector3();
  private n = 0;
  /** How many times over smoke covers the view, and how much of it may be made (it takes the time of the GPU). */
  private cover = 0;
  private share = 1;
  /** Of that: less on slow devices (output.ts). */
  limit = 1;
  /** If there is a list, every puff is written down, with the time on `clock`. */
  log: PuffLog[] | null = null;
  clock = 0;
  /** What falls into the sea throws up water. */
  sea: Sea | null = null;
  private pos = new Float32Array(MAX * 3);
  private vel = new Float32Array(MAX * 3);
  private data: { age: number; rank: number; kind: number; p: Puff }[] = Array.from({ length: MAX }, () => ({ age: 1, rank: 0, kind: SOFT, p: { size: 1, life: 1, color: [0, 0, 0] } }));
  // As they are drawn, the farthest first.
  private place = new Float32Array(MAX * 3);
  private look = new Float32Array(MAX * 4); // r, g, b, alpha
  private shape = new Float32Array(MAX * 4); // m, a number of its own 0..1, how far it leans, and kind × 100 + picture
  private far = new Float32Array(MAX);
  private order = new Uint16Array(MAX);
  private shelves = new Uint32Array(SHELVES + 1);

  constructor(private pixelHeight: () => number) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    super(
      g,
      new THREE.ShaderMaterial({
        uniforms: { ...veilUniforms, ...pictures, uScale: { value: 1 }, uAtm, uFires },
        vertexShader: /* glsl */ `
          #include <common>
          #include <logdepthbuf_pars_vertex>
          ${ATMOSPHERE_GLSL}
          ${VEIL_GLSL}
          ${FIRELIGHT_GLSL}
          attribute vec3 place; attribute vec4 look, shape;
          uniform float uScale, uReady;
          // The scene's target holds sRGB (output.ts).
          vec3 encoded(vec3 c) { return mix(1.055 * pow(max(c, vec3(0.0)), vec3(0.41666)) - 0.055, 12.92 * c, vec3(lessThanEqual(c, vec3(0.0031308)))); }
          // The same all over a puff, so worked out here: the fragments, millions of them, only mix.
          varying mediump vec3 vTop, vBottom, vAir; varying mediump float vAlpha, vKind, vMix; varying vec2 vAt, vOne, vTwo;
          vec2 cell(float i) { return vec2(mod(i, ${GRID}.0), floor(i / ${GRID}.0)); }
          void main() {
            float kind = floor(shape.w / 100.0), picture = shape.w - kind * 100.0;
            if (uReady < 0.5) kind = 0.0;
            vec3 air, glow;
            atmAir(cameraPosition, place, air, glow);
            // Smoke and dust need light; fire (orange) has its own.
            bool fire = kind == 0.0 && look.r > 0.7 && look.r > look.b * 2.0;
            vec3 seen = look.rgb * (fire ? 1.0 : DAYLIGHT);
            float deep = kind > 0.0 ? 1.0 : 0.0;
            // The fire below shines on the smoke, which scatters it: more than its black would reflect.
            vec3 warm = fire || uFires[0].w <= 0.0 ? vec3(0.0) : (look.rgb + 0.012) * vec3(1.0, 0.3, 0.06) * 2.2 * min(1.2, firesAt(place, vec3(0.0), 0.8));
            vTop = encoded((seen * mix(1.18, 2.1, deep) + warm * 0.3) * air + glow); // lit from above
            vBottom = encoded((seen * mix(0.82, 0.3, deep) + warm) * air + glow);
            vAir = air;
            vec4 mvPosition = viewMatrix * vec4(place, 1.0);
            // Large ones as near as their front, or the ground would cut them along a straight line.
            float away = max(-mvPosition.z, 0.1), nearer = 1.0 - min(0.5, max(0.0, shape.x - 1.2) * (kind == 1.0 ? 0.5 : 0.95) / away);
            float px = shape.x * uScale / away, wide = max(shape.x, 1.5 * away / uScale) * 0.5;
            vec2 q = position.xy;
            vAt = q;
            float c = cos(shape.z), s = sin(shape.z);
            // Half of them the other way round, or one would notice that they are the same.
            vec2 uv = (vec2(fract(shape.y * 37.0) < 0.5 ? -q.x : q.x, -q.y) * 0.5 + 0.5) * 0.985 + 0.0075;
            float first = floor(picture), then = kind == 1.0 ? mod(first + 1.0, ${FRAMES}.0) : min(first + 1.0, ${FRAMES - 1}.0);
            vOne = (cell(first) + uv) / ${GRID}.0;
            vTwo = (cell(then) + uv) / ${GRID}.0;
            vMix = picture - first;
            vKind = kind;
            mvPosition.xyz *= nearer;
            mvPosition.xy += mat2(c, s, -s, c) * q * wide * nearer;
            gl_Position = projectionMatrix * mvPosition;
            // Gone before the camera flies through it: a picture that large hides everything.
            vAlpha = look.a * min(1.0, px / 1.5) * smoothstep(0.15, 0.7, away / shape.x) * cloudVeil(projectionMatrix * viewMatrix * vec4(place, 1.0), away);
            if (vAlpha <= 0.002) gl_Position = vec4(0.0, 0.0, 9.0, 1.0); // left out
            #include <logdepthbuf_vertex>
          }`,
        fragmentShader: /* glsl */ `
          #include <logdepthbuf_pars_fragment>
          uniform sampler2D uFlames, uBurst;
          varying mediump vec3 vTop, vBottom, vAir; varying mediump float vAlpha, vKind, vMix; varying vec2 vAt, vOne, vTwo;
          // From the soot that barely glows to the hottest gas, as a camera sees them.
          mediump vec3 burning(mediump float h) {
            mediump vec3 c = mix(vec3(0.0), vec3(0.36, 0.055, 0.012), smoothstep(0.0, 0.16, h));
            c = mix(c, vec3(0.8, 0.2, 0.02), smoothstep(0.1, 0.4, h));
            c = mix(c, vec3(0.93, 0.4, 0.045), smoothstep(0.36, 0.66, h));
            c = mix(c, vec3(0.97, 0.63, 0.15), smoothstep(0.62, 0.86, h));
            return mix(c, vec3(1.0, 0.86, 0.48), smoothstep(0.86, 1.0, h));
          }
          void main() {
            #include <logdepthbuf_fragment>
            // Colours are already multiplied by how much they hide: light adds to what is behind it.
            if (vKind < 0.5) {
              mediump float r = dot(vAt, vAt), a = vAlpha * max(0.0, 1.0 - r) * (1.0 - r * 0.5);
              gl_FragColor = vec4(mix(vBottom, vTop, vAt.y * 0.5 + 0.5) * a, a);
              return;
            }
            mediump vec3 s;
            if (vKind < 1.5) s = mix(texture2D(uFlames, vOne).rgb, texture2D(uFlames, vTwo).rgb, vMix) * smoothstep(-0.88, -0.3, vAt.y + 0.12 * sin(vAt.x * 5.0 + vTop.x * 40.0)); // no hard base
            else s = mix(texture2D(uBurst, vOne).rgb, texture2D(uBurst, vTwo).rgb, vMix);
            mediump float heat = vKind > 2.5 ? 0.0 : s.r, smoke = max(0.0, s.g - heat * 1.15);
            mediump vec3 c = vBottom * smoke + (vTop - vBottom) * min(s.b, smoke) + burning(heat) * vAir;
            gl_FragColor = vec4(c * vAlpha, s.g * vAlpha * (1.0 - 0.15 * heat));
          }`,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    load();
    for (const [name, arr, n] of [['place', this.place, 3], ['look', this.look, 4], ['shape', this.shape, 4]] as const) {
      g.setAttribute(name, new THREE.InstancedBufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage));
    }
    g.instanceCount = 0;
    this.frustumCulled = false;
    this.renderOrder = 5;
  }

  puff(at: THREE.Vector3, vel: THREE.Vector3 | null, p: Puff, spread = 0, speed = 0): void {
    const i = this.n < MAX ? this.n++ : Math.floor(Math.random() * MAX);
    const r = () => (Math.random() - 0.5) * 2;
    this.pos.set([at.x + r() * spread, at.y + r() * spread, at.z + r() * spread], i * 3);
    this.vel.set([(vel?.x ?? 0) + r() * speed, (vel?.y ?? 0) + r() * speed, (vel?.z ?? 0) + r() * speed], i * 3);
    this.data[i] = { age: 0, rank: Math.random(), kind: kindOf(p), p };
    this.log?.push({ t: this.clock, at: [...this.pos.subarray(i * 3, i * 3 + 3), ...this.vel.subarray(i * 3, i * 3 + 3)], rank: this.data[i].rank, p });
  }
  again({ at, rank, p }: PuffLog): void {
    const i = this.n < MAX ? this.n++ : Math.floor(Math.random() * MAX);
    this.pos.set([at[0], at[1], at[2]], i * 3);
    this.vel.set([at[3], at[4], at[5]], i * 3);
    this.data[i] = { age: 0, rank, kind: kindOf(p), p };
  }

  /** Fireball, smoke and debris; `size` in metres. */
  explosion(at: THREE.Vector3, size: number, ground: boolean): void {
    let fire = 9, smoke = 8;
    if (at.z < 4 && this.sea?.isSea(at.x, at.y)) {
      this.sea.splash(at, size);
      ground = false;
      fire = smoke = 4;
    }
    // One large ball, others that break out of it, and the smoke they turn into.
    for (let i = 0; i < fire; i++) this.puff(at, null, { kind: 'burst', size: size * (i ? 1.3 + Math.random() : 2.6), grow: size * 0.9, life: (i ? 0.8 + Math.random() * 0.9 : 1.5) * (0.75 + Math.min(0.9, size * 0.03)), color: SOOT, until: 0.5, drag: 2.2, rise: size * 0.35 }, i ? size * 0.35 : 0, i ? size * 1.1 : 0);
    for (let i = 0; i < smoke; i++) this.puff(at, null, { kind: 'smoke', size: size * 1.3, grow: size * 0.5, life: 2.5 + Math.random() * 3.5, color: [0.012, 0.011, 0.01], to: [0.03, 0.0285, 0.027], alpha: 0.8, drag: 1.4, rise: 1.5 }, size * 0.3, size * 0.75);
    for (let i = Math.min(14, size * 1.2); i > 0; i--) this.ember(at, null, size * 0.3, size * 2.4);
    if (ground) for (let i = 0; i < 16; i++) this.puff(at, new THREE.Vector3(0, 0, size * 1.6), { size: size * 0.5, grow: size * 0.4, life: 1.5 + Math.random() * 1.8, color: [0.17, 0.135, 0.09], alpha: 0.75, drag: 1.2, rise: -6 }, size * 0.2, size * 0.9);
  }

  /** Smoke and fire behind a damaged aircraft; `amount` 0..1. Call every step. */
  trail(at: THREE.Vector3, vel: THREE.Vector3, amount: number, burning: boolean, scale: number, dt: number): void {
    // Spread over the distance flown since the last step, or fast aircraft leave beads.
    dt *= this.share;
    const back = () => at.clone().addScaledVector(vel, -Math.random() * dt);
    if (Math.random() < dt * (25 + 35 * amount)) {
      const g = burning ? 0.014 : 0.2 - 0.14 * amount, pale = burning ? 0.03 : 0.09;
      this.puff(back(), vel.clone().multiplyScalar(0.12), { size: scale * (0.8 + amount * 0.8), grow: scale * 1.7, life: 1.6 + 2.6 * amount, color: [g, g, g], to: [g + pale, g + pale, g + pale], alpha: 0.2 + 0.32 * amount, drag: 1 }, scale * 0.15, 1);
    }
    if (burning && Math.random() < dt * 60) this.puff(back(), vel.clone().multiplyScalar(0.82), { kind: 'burst', size: scale * (1.6 + Math.random() * 1.4), grow: scale * 1.2, life: 0.35 + Math.random() * 0.3, color: SOOT, from: 0.02, until: 0.38 }, scale * 0.25, 2);
  }

  flak(at: THREE.Vector3): void {
    this.puff(at, null, { size: 5, grow: 30, life: 0.12, color: [1, 0.8, 0.45], alpha: 0.9 });
    for (let i = 0; i < 6; i++) this.puff(at, null, { size: 7, grow: 2.5, life: 5 + Math.random() * 4, color: [0.1, 0.1, 0.1], to: [0.4, 0.4, 0.42], alpha: 0.55, drag: 2 }, 2.5, 5);
  }

  dust(at: THREE.Vector3): void {
    if (at.z < 4 && this.sea?.isSea(at.x, at.y)) return this.sea.drip(at);
    this.puff(at, new THREE.Vector3(0, 0, 4), { size: 1.2, grow: 3, life: 0.9, color: [0.42, 0.34, 0.24], alpha: 0.6, drag: 2 }, 0.3, 1.5);
  }

  /** Plaster and stone where a bullet hits a building. */
  chip(at: THREE.Vector3, away: THREE.Vector3): void {
    this.puff(at, away.clone().multiplyScalar(3).setZ(2.5), { size: 0.7, grow: 2.6, life: 0.9, color: [0.34, 0.31, 0.27], alpha: 0.55, drag: 2 }, 0.2, 1.2);
    if (Math.random() < 0.4) this.puff(at, away.clone().multiplyScalar(6), { size: 0.5, grow: 1, life: 0.12, color: [1, 0.75, 0.35], alpha: 0.9 }, 0.1, 2);
  }
  /** A glowing scrap that flies off and falls. */
  private ember(at: THREE.Vector3, vel: THREE.Vector3 | null, spread: number, speed: number): void {
    this.puff(at, vel, { kind: 'soft', size: 0.3 + Math.random() * 0.45, grow: -0.12, life: 1 + Math.random() * 1.8, color: [1, 0.5, 0.12], to: [0.75, 0.1, 0.01], alpha: 1, drag: 0.9, rise: -3 }, spread, speed);
  }
  /** One gas cell of an airship on fire, in flight, as it falls and where it lies. `at`: anywhere in it. */
  inferno(at: THREE.Vector3, vel: THREE.Vector3, strength: number, dt: number): void {
    const big = 0.5 + 0.5 * strength, { share } = this;
    // Flames that hold on to it, and bend back with the wind.
    if (Math.random() < dt * 8.5 * big) this.puff(from.copy(at).setZ(at.z + 2 * big), vel, { kind: 'flames', size: (17 + Math.random() ** 2 * 32) * big, grow: 5, life: 0.9 + Math.random() * 0.7, color: SOOT, drag: 0.15 }, 8 * big, 1.5);
    // Burning gas that gets away, rolls up and goes black.
    if (Math.random() < dt * 6.5 * big) this.puff(from.copy(at).setZ(at.z + 11 * big), away.copy(vel).multiplyScalar(0.55).setZ(vel.z * 0.55 + 9), { kind: 'burst', size: (20 + Math.random() * 12) * big, grow: 8 * big, life: 1.5 + Math.random() * 0.9, color: SOOT, from: 0.03, until: 0.55, drag: 0.6, rise: 7 }, 7 * big, 3);
    if (Math.random() < dt * 5 * Math.max(0.5, share)) this.puff(from.copy(at).setZ(at.z + 24 * big), away.copy(vel).multiplyScalar(0.3).setZ(7), { kind: 'smoke', size: 26 * big, grow: 7 * big, life: 7 + Math.random() * 4, color: [0.006, 0.0055, 0.005], to: [0.02, 0.019, 0.018], alpha: 0.95 * big, drag: 0.5, rise: 3.5 }, 7 * big, 2.5);
    if (Math.random() < dt * 9 * strength) this.ember(at, away.copy(vel).multiplyScalar(0.6), 9, 7);
  }
  /** A fire that stays in one place, and its column of smoke. */
  blaze(at: THREE.Vector3, size: number, strength: number, dt: number): void {
    // Where there is too much smoke, there is less of it, but the flames stay.
    const k = dt * (0.4 + 0.6 * strength);
    if (Math.random() < dt * this.share * 5) this.puff(from.copy(at).setZ(at.z + size * 1.6), away.set(2, 1, 6 + size * 0.5), { kind: 'smoke', size: size * 2, grow: size * 0.55 + 1, life: 6 + 5 * strength, color: [0.006, 0.0055, 0.005], to: [0.02, 0.019, 0.018], alpha: 0.6 + 0.35 * strength, drag: 0.07 }, size * 0.4, 0.9);
    if (Math.random() < k * 8) this.puff(from.copy(at).setZ(at.z + size * 1.1), null, { kind: 'flames', size: size * (2.7 + Math.random() * 1.5) * (0.6 + 0.4 * strength), grow: size * 0.25, life: 0.9 + Math.random() * 0.8, color: SOOT }, size * 0.5, 0.5);
    if (Math.random() < k * 3) this.puff(from.copy(at).setZ(at.z + size * 1.5), away.set(1, 0.5, size * 1.2), { kind: 'burst', size: size * 2, grow: size * 0.6, life: 1.3 + Math.random() * 0.7, color: SOOT, from: 0.05, until: 0.5, drag: 0.5, rise: size * 0.4 }, size * 0.5, 0.8);
    if (Math.random() < k * 4) this.ember(at, away.set(1, 0.5, 6 + size), size * 0.6, 3);
  }
  /** Dust and rubble thrown out of a building. */
  rubble(at: THREE.Vector3, away: THREE.Vector3, size: number): void {
    for (let i = 0; i < 12; i++) this.puff(at, away.clone().multiplyScalar(size * (0.5 + Math.random())), { size: size * 0.35, grow: size * 0.3, life: 2 + Math.random() * 2.5, color: [0.27, 0.24, 0.2], to: [0.33, 0.3, 0.27], alpha: 0.5, drag: 1.6, rise: -0.6 }, size * 0.25, size * 0.5);
    for (let i = 0; i < 16; i++) this.puff(at, away.clone().multiplyScalar(size * (0.8 + Math.random())).setZ(size * (0.4 + Math.random())), { size: 0.35 + Math.random() * 0.5, life: 1.2 + Math.random(), color: [0.14, 0.12, 0.1], alpha: 1, drag: 0.3, rise: -9.8 }, size * 0.15, size * 0.7);
  }

  spark(at: THREE.Vector3, vel: THREE.Vector3): void {
    this.puff(at, vel, { size: 0.9, grow: 2, life: 0.14, color: [6, 4, 1.6], alpha: 1 });
    this.puff(at, vel.clone().multiplyScalar(0.5), { size: 0.7, grow: 3, life: 0.5, color: [0.25, 0.25, 0.25], alpha: 0.4 }, 0.3, 2);
  }

  update(dt: number, camera: THREE.PerspectiveCamera): void {
    const { pos, vel, data, far, order, shelves } = this;
    const blow = this.wind.toArray(), eye = camera.position.toArray(), e = camera.matrixWorld.elements;
    const wide = 1 / (4 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) ** 2 * camera.aspect);
    const keep = THREE.MathUtils.clamp((LAYERS * this.limit) / Math.max(this.cover, 0.01), 0.12, 1);
    let cover = 0;
    shelves.fill(0);
    for (let i = 0; i < this.n; i++) {
      const d = data[i], p = d.p;
      d.age += dt;
      if (d.age >= p.life) {
        // Swap with the last one.
        const j = --this.n;
        if (i !== j) {
          pos.copyWithin(i * 3, j * 3, j * 3 + 3);
          vel.copyWithin(i * 3, j * 3, j * 3 + 3);
          data[i] = data[j];
          data[j] = d;
        }
        i--;
        continue;
      }
      const k = Math.exp(-dt * (p.drag ?? 0.6));
      vel[i * 3] *= k;
      vel[i * 3 + 1] *= k;
      vel[i * 3 + 2] = vel[i * 3 + 2] * k + (p.rise ?? 0) * dt;
      for (let a = 0; a < 3; a++) pos[i * 3 + a] += (vel[i * 3 + a] + blow[a] * Math.min(1, d.age)) * dt;
      const ahead = (eye[0] - pos[i * 3]) * e[8] + (eye[1] - pos[i * 3 + 1]) * e[9] + (eye[2] - pos[i * 3 + 2]) * e[10];
      if (ahead > 1) cover += Math.min(0.5, (Math.max(0.05, p.size + (p.grow ?? 0) * d.age) / ahead) ** 2 * wide);
      // Shelves by distance, finer nearby.
      const shelf = (far[i] = SHELVES - 1 - Math.min(SHELVES - 1, Math.floor(Math.log2(1 + Math.max(0, ahead)) * 64)));
      shelves[shelf + 1]++;
    }
    for (let i = 0; i < SHELVES; i++) shelves[i + 1] += shelves[i];
    for (let i = 0; i < this.n; i++) order[shelves[far[i]]++] = i;
    for (let at = 0; at < this.n; at++) this.show(order[at], at, keep, e, blow);
    shine(eye);
    this.cover += (cover - this.cover) * Math.min(1, dt * 4);
    this.share = THREE.MathUtils.clamp((BUDGET * this.limit) / Math.max(this.cover, 0.01), 0.25, 1);
    this.material.uniforms.uScale.value = this.pixelHeight() / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    this.geometry.instanceCount = this.n;
    for (const [name, n] of [['place', 3], ['look', 4], ['shape', 4]] as const) {
      const a = this.geometry.getAttribute(name) as THREE.BufferAttribute;
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * n);
      a.needsUpdate = true;
    }
  }
  /** Writes down how puff `i` looks now, to be drawn in place `at`. `e`: the camera's axes. */
  private show(i: number, at: number, keep: number, e: number[], blow: number[]): void {
    const { pos, vel, place, look, shape } = this, { p, age, rank, kind } = this.data[i], t = age / p.life, own = (rank * 97.31) % 1;
    for (let a = 0; a < 3; a++) {
      place[at * 3 + a] = pos[i * 3 + a];
      look[at * 4 + a] = p.to ? p.color[a] + (p.to[a] - p.color[a]) * t : p.color[a];
    }
    let alpha = (p.alpha ?? 1) * (1 - t) * Math.min(1, 0.4 + age * 12), picture = 0, lean = 0, size = p.size + (p.grow ?? 0) * age;
    if (kind === FLAMES) {
      alpha = (p.alpha ?? 1) * Math.min(1, age * 7, (1 - t) * 3);
      picture = (own * FRAMES + age * RATE) % FRAMES;
      // Upwards, and back with the air that it moves through.
      const x = (blow[0] - vel[i * 3]) * 0.42, y = (blow[1] - vel[i * 3 + 1]) * 0.42, z = 11 + Math.max(0, -vel[i * 3 + 2]) * 0.6;
      lean = Math.atan2(-(x * e[0] + y * e[1] + z * e[2]), x * e[4] + y * e[5] + z * e[6]) + (own - 0.5) * 0.35;
    } else if (kind === BURST) {
      // Those that only give a colour are short flashes of fire.
      const a = p.from ?? 0.02, b = p.until ?? 0.3;
      alpha = (p.alpha ?? 1) * Math.min(1, 0.5 + age * 10, (1 - t) * 2.5);
      picture = (a + (b - a) * t) * (FRAMES - 1);
      lean = (own - 0.5) * 2.4;
      if (!p.kind) size = Math.max(size, p.size * 0.5) * 1.7; // the ball doesn't fill its picture
    } else if (kind === SMOKE) {
      alpha = Math.min(1, alpha * 1.35);
      picture = (0.42 + 0.2 * own + 0.38 * t) * (FRAMES - 1);
      lean = (own - 0.5) * 1.5 + (own - 0.5) * age * 0.12;
      size *= 1.25;
    }
    // Those left out fade away; the others make up for them.
    if (keep < 1) alpha = (1 - (1 - Math.min(alpha, 0.98)) ** Math.min(1 / keep, 3)) * THREE.MathUtils.clamp((keep - rank) * 6 + 1, 0, 1);
    // Hot gas gives light; black smoke no longer does.
    const hot = kind === FLAMES ? 1 : kind === BURST ? 1.4 * (1 - picture / 22) : 0;
    if (hot > 0) gather(place[at * 3], place[at * 3 + 1], place[at * 3 + 2], hot * alpha * size * size * 0.3);
    look[at * 4 + 3] = alpha;
    shape[at * 4] = Math.max(0.05, size);
    shape[at * 4 + 1] = own;
    shape[at * 4 + 2] = lean;
    shape[at * 4 + 3] = kind * 100 + Math.min(FRAMES - 0.01, picture);
  }

  reset(): void {
    this.n = 0;
  }
}
