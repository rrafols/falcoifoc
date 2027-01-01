// Smoke, fire, explosions and dust: soft round particles in one draw call.
import * as THREE from 'three';
import type { Sea } from './sea';
import { VEIL_GLSL, veilUniforms } from './clouds';
import { ATMOSPHERE_GLSL, uAtm } from './sky';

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
}

/** A puff as it was made, to make it again (replay.ts). */
export interface PuffLog {
  t: number;
  /** Position and velocity. */
  at: number[];
  rank: number;
  p: Puff;
}

export class Effects extends THREE.Points {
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
  private look = new Float32Array(MAX * 4); // r, g, b, alpha
  private size = new Float32Array(MAX * 2); // m, and a number of its own, 0..1
  private data: { age: number; rank: number; p: Puff }[] = Array.from({ length: MAX }, () => ({ age: 1, rank: 0, p: { size: 1, life: 1, color: [0, 0, 0] } }));

  constructor(private pixelHeight: () => number) {
    const g = new THREE.BufferGeometry();
    super(
      g,
      new THREE.ShaderMaterial({
        uniforms: { ...veilUniforms, uScale: { value: 1 }, uAtm },
        vertexShader: /* glsl */ `
          #include <common>
          #include <logdepthbuf_pars_vertex>
          ${ATMOSPHERE_GLSL}
          ${VEIL_GLSL}
          attribute vec4 look; attribute vec2 size;
          uniform float uScale;
          // The scene's target holds sRGB (output.ts).
          vec3 encoded(vec3 c) { return mix(1.055 * pow(max(c, vec3(0.0)), vec3(0.41666)) - 0.055, 12.92 * c, vec3(lessThanEqual(c, vec3(0.0031308)))); }
          // The same all over a puff, so worked out here: the fragments, millions of them, only mix.
          varying mediump vec3 vTop, vBottom; varying mediump float vAlpha; varying mediump vec2 vFire;
          void main() {
            float seed = size.y;
            vec3 air, glow;
            atmAir(cameraPosition, position, air, glow);
            // Smoke and dust need light; fire (orange) has its own.
            bool fire = look.r > 0.7 && look.r > look.b * 2.0;
            vec3 seen = look.rgb * (fire ? 1.0 : DAYLIGHT);
            vTop = encoded(seen * 1.18 * air + glow); // lit from above
            vBottom = encoded(seen * 0.82 * air + glow);
            vec4 mvPosition = viewMatrix * vec4(position, 1.0);
            // Large ones as near as their front, or the ground would cut them along a straight line.
            gl_Position = projectionMatrix * vec4(mvPosition.xyz * (1.0 - min(0.5, max(0.0, size.x - 1.2) * 0.95 / max(-mvPosition.z, 0.1))), 1.0);
            float px = size.x * uScale / max(-mvPosition.z, 0.1);
            gl_PointSize = clamp(px, 1.5, 700.0);
            // Flames large enough to have a shape: how much of one, and which.
            vFire = vec2(fire ? smoothstep(5.0, 14.0, px) : 0.0, seed * 40.0);
            vAlpha = look.a * min(1.0, px / 1.5) * cloudVeil(gl_Position, -mvPosition.z);
            if (look.a <= 0.0) gl_Position = vec4(0.0, 0.0, 9.0, 1.0); // left out
            #include <logdepthbuf_vertex>
          }`,
        fragmentShader: /* glsl */ `
          #include <logdepthbuf_pars_fragment>
          varying mediump vec3 vTop, vBottom; varying mediump float vAlpha; varying mediump vec2 vFire;
          void main() {
            #include <logdepthbuf_fragment>
            mediump vec2 q = gl_PointCoord * 2.0 - 1.0;
            if (vFire.x > 0.0) {
              // A tongue: ragged, narrow at the top, white-hot low in the middle and red at the edge.
              mediump float s = vFire.y, up = 0.5 - q.y * 0.5;
              mediump vec2 k = q;
              k.x += (sin(q.y * 4.3 + s) * 0.2 + sin(q.y * 9.1 - s * 1.7) * 0.1) * (0.3 + up);
              k.x *= 1.0 + up * up * 1.5;
              k.y = k.y * 1.05 + sin(k.x * 7.0 + s * 2.3) * 0.13 + sin(k.x * 15.0 - s) * 0.06;
              mediump float d = dot(k, k), body = 1.0 - smoothstep(0.25, 0.95, d), heat = clamp(1.0 - d * 1.5 - up * 0.35, 0.0, 1.0);
              mediump vec3 hot = mix(vTop * vec3(1.0, 0.72, 0.6), vec3(1.0, 0.9, 0.55), heat * heat);
              mediump float r0 = dot(q, q), soft = max(0.0, 1.0 - r0) * (1.0 - r0 * 0.5);
              gl_FragColor = vec4(mix(vTop, hot, vFire.x), vAlpha * mix(soft, body, vFire.x));
              return;
            }
            mediump float r = dot(q, q);
            gl_FragColor = vec4(mix(vTop, vBottom, gl_PointCoord.y), vAlpha * max(0.0, 1.0 - r) * (1.0 - r * 0.5));
          }`,
        transparent: true,
        depthWrite: false,
      }),
    );
    for (const [name, arr, n] of [['position', this.pos, 3], ['look', this.look, 4], ['size', this.size, 2]] as const) {
      g.setAttribute(name, new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage));
    }
    this.frustumCulled = false;
    this.renderOrder = 5;
  }

  puff(at: THREE.Vector3, vel: THREE.Vector3 | null, p: Puff, spread = 0, speed = 0): void {
    const i = this.n < MAX ? this.n++ : Math.floor(Math.random() * MAX);
    const r = () => (Math.random() - 0.5) * 2;
    this.pos.set([at.x + r() * spread, at.y + r() * spread, at.z + r() * spread], i * 3);
    this.vel.set([(vel?.x ?? 0) + r() * speed, (vel?.y ?? 0) + r() * speed, (vel?.z ?? 0) + r() * speed], i * 3);
    this.data[i] = { age: 0, rank: Math.random(), p };
    this.log?.push({ t: this.clock, at: [...this.pos.subarray(i * 3, i * 3 + 3), ...this.vel.subarray(i * 3, i * 3 + 3)], rank: this.data[i].rank, p });
  }
  again({ at, rank, p }: PuffLog): void {
    const i = this.n < MAX ? this.n++ : Math.floor(Math.random() * MAX);
    this.pos.set([at[0], at[1], at[2]], i * 3);
    this.vel.set([at[3], at[4], at[5]], i * 3);
    this.data[i] = { age: 0, rank, p };
  }

  /** Fireball, smoke and debris; `size` in metres. */
  explosion(at: THREE.Vector3, size: number, ground: boolean): void {
    let fire = 14, smoke = 18;
    if (at.z < 4 && this.sea?.isSea(at.x, at.y)) {
      this.sea.splash(at, size);
      ground = false;
      fire = smoke = 5;
    }
    for (let i = 0; i < fire; i++) this.puff(at, null, { size: size * 0.7, grow: size * 1.2, life: 0.35 + Math.random() * 0.35, color: [1, 0.62, 0.2], to: [0.75, 0.13, 0.02], alpha: 0.9, drag: 3 }, size * 0.25, size * 1.2);
    for (let i = 0; i < smoke; i++) this.puff(at, null, { size: size * 0.8, grow: size * 0.45, life: 2.5 + Math.random() * 3.5, color: [0.03, 0.027, 0.024], to: [0.12, 0.115, 0.11], alpha: 0.65, drag: 1.4, rise: 1.5 }, size * 0.3, size * 0.8);
    if (ground) for (let i = 0; i < 16; i++) this.puff(at, new THREE.Vector3(0, 0, size * 1.6), { size: size * 0.5, grow: size * 0.4, life: 1.5 + Math.random() * 1.8, color: [0.3, 0.24, 0.16], alpha: 0.75, drag: 1.2, rise: -6 }, size * 0.2, size * 0.9);
  }

  /** Smoke and fire behind a damaged aircraft; `amount` 0..1. Call every step. */
  trail(at: THREE.Vector3, vel: THREE.Vector3, amount: number, burning: boolean, scale: number, dt: number): void {
    // Spread over the distance flown since the last step, or fast aircraft leave beads.
    dt *= this.share;
    const back = () => at.clone().addScaledVector(vel, -Math.random() * dt);
    if (Math.random() < dt * (25 + 35 * amount)) {
      const g = burning ? 0.035 : 0.3 - 0.2 * amount;
      this.puff(back(), vel.clone().multiplyScalar(0.12), { size: scale * (0.8 + amount * 0.8), grow: scale * 1.7, life: 1.6 + 2.6 * amount, color: [g, g, g], to: [g + 0.12, g + 0.12, g + 0.12], alpha: 0.2 + 0.32 * amount, drag: 1 }, scale * 0.15, 1);
    }
    if (burning && Math.random() < dt * 60) this.puff(back(), vel.clone().multiplyScalar(0.75), { size: scale * 0.9, grow: -scale, life: 0.4, color: [1, 0.5, 0.1], to: [0.8, 0.12, 0.01], alpha: 0.8 }, scale * 0.25, 2);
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
  /** One gas cell of an airship on fire, as it falls and where it lies. */
  inferno(at: THREE.Vector3, vel: THREE.Vector3, strength: number, dt: number): void {
    const big = 0.55 + 0.45 * strength;
    if (Math.random() < dt * 75 * big) this.puff(at, vel.clone().multiplyScalar(0.6), { size: (17 + Math.random() * 10) * big, grow: -9 * big, life: 1.3, color: [1, 0.52, 0.12], to: [0.75, 0.12, 0.01], alpha: 0.85, rise: 16 * big }, 9 * big, 4);
    if (Math.random() < dt * 14 * Math.max(0.5, this.share)) this.puff(at.clone().setZ(at.z + 12 * big), vel.clone().multiplyScalar(0.4), { size: 16 * big, grow: 9 * big, life: 8, color: [0.004, 0.0037, 0.0034], to: [0.02, 0.019, 0.018], alpha: 0.8 * big, drag: 0.7, rise: 5 }, 8 * big, 3);
  }
  /** A fire that stays in one place, and its column of smoke. */
  blaze(at: THREE.Vector3, size: number, strength: number, dt: number): void {
    // Where there is too much smoke, there is less of it, but the flames stay.
    const flames = dt * Math.max(0.75, this.share) * strength;
    // Black and thick from below, and high before it thins out.
    if (Math.random() < dt * this.share * 10) this.puff(at, new THREE.Vector3(2.2, 1, 7 + size * 0.5), { size: size * 1.4, grow: size * 0.6 + 1, life: 5 + 5 * strength, color: [0.003, 0.0028, 0.0026], to: [0.014, 0.013, 0.012], alpha: 0.5 + 0.35 * strength, drag: 0.07 }, size * 0.45, 0.9);
    // Large flames low down, and tongues that get away.
    if (Math.random() < flames * 38) this.puff(at, new THREE.Vector3(0.6, 0.3, size * (0.7 + Math.random())), { size: size * (1.1 + Math.random() * 0.9), grow: -size * 0.8, life: 0.7 + Math.random() * 0.5, color: [1, 0.46, 0.08], to: [0.85, 0.14, 0.01], alpha: 0.9 }, size * 0.45, 1);
    if (Math.random() < flames * 20) this.puff(at, new THREE.Vector3(1, 0.5, size * 2.6), { size: size * 0.8, grow: -size * 0.45, life: 1 + Math.random() * 0.5, color: [1, 0.36, 0.05], to: [0.75, 0.09, 0.01], alpha: 0.8 }, size * 0.4, 1.5);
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
    const { pos, vel, look, size, data } = this;
    const blow = this.wind.toArray(), eye = camera.position.toArray(), e = camera.matrixWorld.elements;
    const wide = 1 / (4 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) ** 2 * camera.aspect);
    const keep = THREE.MathUtils.clamp((LAYERS * this.limit) / Math.max(this.cover, 0.01), 0.12, 1);
    let cover = 0;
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
      const k = Math.exp(-dt * (p.drag ?? 0.6)), t = d.age / p.life;
      vel[i * 3] *= k;
      vel[i * 3 + 1] *= k;
      vel[i * 3 + 2] = vel[i * 3 + 2] * k + (p.rise ?? 0) * dt;
      for (let a = 0; a < 3; a++) {
        pos[i * 3 + a] += (vel[i * 3 + a] + blow[a] * Math.min(1, d.age)) * dt;
        look[i * 4 + a] = p.to ? p.color[a] + (p.to[a] - p.color[a]) * t : p.color[a];
      }
      let alpha = (p.alpha ?? 1) * (1 - t) * Math.min(1, 0.4 + d.age * 12);
      // Those left out fade away; the others make up for them.
      if (keep < 1) alpha = (1 - (1 - Math.min(alpha, 0.98)) ** Math.min(1 / keep, 3)) * THREE.MathUtils.clamp((keep - d.rank) * 6 + 1, 0, 1);
      look[i * 4 + 3] = alpha;
      const wideNow = (size[i * 2] = Math.max(0.05, p.size + (p.grow ?? 0) * d.age));
      size[i * 2 + 1] = d.rank;
      const ahead = (eye[0] - pos[i * 3]) * e[8] + (eye[1] - pos[i * 3 + 1]) * e[9] + (eye[2] - pos[i * 3 + 2]) * e[10];
      if (ahead > 1) cover += Math.min(0.5, (wideNow / ahead) ** 2 * wide);
    }
    this.cover += (cover - this.cover) * Math.min(1, dt * 4);
    this.share = THREE.MathUtils.clamp((BUDGET * this.limit) / Math.max(this.cover, 0.01), 0.25, 1);
    (this.material as THREE.ShaderMaterial).uniforms.uScale.value = this.pixelHeight() / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    this.geometry.setDrawRange(0, this.n);
    for (const [name, n] of [['position', 3], ['look', 4], ['size', 2]] as const) {
      const a = this.geometry.getAttribute(name) as THREE.BufferAttribute;
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * n);
      a.needsUpdate = true;
    }
  }

  reset(): void {
    this.n = 0;
  }
}
