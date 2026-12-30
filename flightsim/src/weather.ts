// The weather: what the air, the light and the ground look like, what falls from the sky, and what it all
// looks like from above the clouds, where the sky is always clear.
import * as THREE from 'three';
import { DAY_SUN, HORIZON, SUN_DIR, uAtm, ZENITH } from './sky';

/** Clear: hardly a cloud, as in the photos. */
export type WeatherId = 'clear' | 'sunny' | 'cloudy' | 'low' | 'mist' | 'fog' | 'showers' | 'rain' | 'storm' | 'snow';
export const WEATHERS: WeatherId[] = ['clear', 'sunny', 'cloudy', 'low', 'mist', 'fog', 'showers', 'rain', 'storm', 'snow'];

/** Time of day. */
export type TimeId = 'day' | 'dawn' | 'dusk' | 'night';
export const TIMES: TimeId[] = ['day', 'dawn', 'dusk', 'night'];

/** Numbers only, so that one weather can be blended into another. */
interface Look {
  /** Strength of the gusts, 0..1, for the wind on the clouds. */
  gust: number;
  lightning: number;
  /** Daylight, 0..1. */
  day: number;
  horizon: string;
  zenith: string;
  cloud: string;
  /** Glow round the sun or the moon, and the colour of its light. */
  glow: string;
  beam: string;
  fog: number; // 1/m
  sun: number;
  cover: number;
  /** Clouds to fly into, 0..1 (clouds.ts). */
  heaps: number;
  /** Light of the sun and of the sky, relative to a sunny day. */
  light: number;
  ambient: number;
  snow: number;
  wet: number;
  waves: number;
  /** Drops or flakes, 0..1, and which of the two. */
  fall: number;
  flakes: number;
  wind: number; // m/s
  /** Fog lying on the ground, and the rainbow: 0..1. */
  mist: number;
  bow: number;
}

const CLEAR: Look = { horizon: `#${HORIZON.getHexString()}`, zenith: `#${ZENITH.getHexString()}`, cloud: '#c9ced4', glow: '#ffeed4', beam: '#fff4e0', day: 1, fog: 0, sun: 1, cover: 0, heaps: 0, light: 1, ambient: 1, snow: 0, wet: 0, waves: 1, fall: 0, flakes: 0, wind: 2, gust: 0, lightning: 0, mist: 0, bow: 0 };
const LOOKS: Record<WeatherId, Look> = {
  clear: CLEAR,
  sunny: { ...CLEAR, heaps: 0.4 },
  cloudy: { ...CLEAR, horizon: '#b7c1cb', zenith: '#8296ab', cloud: '#a7b0ba', fog: 3e-5, sun: 0.35, cover: 0.8, heaps: 0.66, light: 0.5, ambient: 0.98, waves: 1.15, wind: 6, gust: 0.15 },
  low: { ...CLEAR, horizon: '#aeb7bf', zenith: '#8b97a3', cloud: '#939ca5', fog: 9e-5, sun: 0.1, cover: 1, heaps: 0.8, light: 0.25, ambient: 0.92, waves: 1.1, wind: 4, gust: 0.1 },
  mist: { ...CLEAR, horizon: '#c0cad3', zenith: '#6f93b8', fog: 2e-5, sun: 0.6, light: 0.68, ambient: 0.95, waves: 0.8, wind: 1.5, mist: 0.22 },
  // Only what it is like inside: over it the sky is clear.
  fog: { ...CLEAR, horizon: '#bcc4ca', zenith: '#a9b3bc', sun: 0.15, light: 0.25, ambient: 0.95, wet: 0.25, waves: 0.6, wind: 1.5, mist: 1 },
  // Rain and sunshine at once.
  showers: { ...CLEAR, horizon: '#a9b6c2', zenith: '#61809e', cloud: '#8a949e', fog: 5e-5, sun: 0.7, cover: 0.5, heaps: 0.6, light: 0.7, ambient: 0.85, wet: 0.6, waves: 1.2, fall: 0.45, wind: 7, gust: 0.3, bow: 1 },
  rain: { ...CLEAR, horizon: '#98a3ad', zenith: '#6b757f', cloud: '#79828b', fog: 1.2e-4, sun: 0.05, cover: 1, heaps: 0.84, light: 0.16, ambient: 0.78, wet: 0.8, waves: 1.35, fall: 0.7, wind: 9, gust: 0.4 },
  storm: { ...CLEAR, horizon: '#707b86', zenith: '#3b444d', cloud: '#454d56', fog: 1.6e-4, sun: 0, cover: 1, heaps: 0.92, light: 0.07, ambient: 0.56, wet: 1, waves: 1.7, fall: 1, wind: 16, gust: 1, lightning: 1 },
  snow: { ...CLEAR, horizon: '#c0c7ce', zenith: '#a3acb5', cloud: '#aab2ba', fog: 2.2e-4, sun: 0.05, cover: 1, heaps: 0.78, light: 0.2, ambient: 0.95, snow: 1, waves: 1.1, fall: 1, flakes: 1, wind: 7, gust: 0.35 },
};
/** Height of the clouds over the land around, m. */
export const CLOUD_HEIGHT: Record<WeatherId, number> = { clear: 1400, sunny: 1400, cloudy: 1200, low: 200, mist: 1400, fog: 1400, showers: 1100, rain: 950, storm: 950, snow: 950 };
/** What stays of a weather above its clouds: they and the ground are as they are, the rest is a clear sky. */
const above = (l: Look): Look => ({ ...CLEAR, heaps: l.heaps, snow: l.snow, wet: l.wet, waves: l.waves, wind: l.wind, gust: l.gust, lightning: l.lightning, fog: l.fog * 0.1, mist: l.mist });
const COLOURS = ['horizon', 'zenith', 'cloud', 'glow', 'beam'] as const;
type Mixed = Omit<Look, (typeof COLOURS)[number]> & Record<(typeof COLOURS)[number], THREE.Color>;
const mixed = (l: Look): Mixed => ({ ...l, horizon: new THREE.Color(l.horizon), zenith: new THREE.Color(l.zenith), cloud: new THREE.Color(l.cloud), glow: new THREE.Color(l.glow), beam: new THREE.Color(l.beam) });

/** What the hour does to any weather: factors for its colours (linear) and its light, and where the sun or the moon is. */
interface Hour {
  horizon: [number, number, number];
  zenith: [number, number, number];
  cloud: [number, number, number];
  glow: [number, number, number];
  beam: string;
  sun: number;
  light: number;
  ambient: number;
  day: number;
  from: THREE.Vector3;
}
const toSun = (east: number, north: number, up: number) => new THREE.Vector3(east, north, up).normalize();
const HOURS: Record<Exclude<TimeId, 'day'>, Hour> = {
  dawn: { horizon: [1.25, 0.72, 0.56], zenith: [1.2, 0.62, 0.5], cloud: [0.85, 0.5, 0.48], glow: [1.3, 0.62, 0.36], beam: '#ffbf94', sun: 0.85, light: 0.85, ambient: 0.6, day: 0.62, from: toSun(0.86, -0.42, 0.3) },
  dusk: { horizon: [1.15, 0.56, 0.36], zenith: [1.1, 0.46, 0.42], cloud: [0.8, 0.4, 0.34], glow: [1.45, 0.52, 0.2], beam: '#ffa76a', sun: 0.9, light: 0.85, ambient: 0.52, day: 0.55, from: toSun(-0.9, -0.33, 0.27) },
  night: { horizon: [0.05, 0.075, 0.115], zenith: [0.13, 0.085, 0.075], cloud: [0.035, 0.045, 0.06], glow: [0.16, 0.21, 0.3], beam: '#a9c2ff', sun: 0.6, light: 0.17, ambient: 0.14, day: 0.075, from: toSun(0.35, -0.75, 0.52) },
};
function atHour(l: Look, time: TimeId): Mixed {
  const m = mixed(l);
  if (time === 'day') return m;
  const h = HOURS[time], by = (c: THREE.Color, [r, g, b]: [number, number, number]) => c.setRGB(c.r * r, c.g * g, c.b * b);
  by(m.horizon, h.horizon);
  by(m.zenith, h.zenith);
  by(m.cloud, h.cloud);
  m.glow.setRGB(...h.glow);
  m.beam.set(h.beam);
  m.sun *= h.sun;
  m.light *= h.light;
  m.ambient *= h.ambient;
  m.day = h.day;
  return m;
}

const CHANGE = 5; // s to go from one weather to another
const LINGER = 90; // s that the rainbow stays when the sun comes out after rain
const MIST = 0.0045; // 1/m, the thickest fog: one sees some 700 m
const copyOf = (m: Mixed): Mixed => ({ ...m, horizon: m.horizon.clone(), zenith: m.zenith.clone(), cloud: m.cloud.clone(), glow: m.glow.clone(), beam: m.beam.clone() });
function blend(out: Mixed, from: Mixed, to: Mixed, k: number): void {
  for (const key of Object.keys(to) as (keyof Mixed)[]) {
    const a = from[key], b = to[key];
    if (typeof b === 'number') (out[key] as number) = (a as number) + (b - (a as number)) * k;
    else (out[key] as THREE.Color).lerpColors(a as THREE.Color, b, k);
  }
}
/** Light on level ground, from the sun and from the sky. */
const SKY = new THREE.Color(0xdfe9f3).multiplyScalar(0.8), BEAM = new THREE.Color(0xfff4e0).multiplyScalar(0.55 * DAY_SUN.z);

export class Weather extends THREE.Group {
  kind: WeatherId = 'clear';
  time: TimeId = 'day';
  /** As it is right now where the camera is: below, among or above the clouds. */
  readonly now: Mixed = mixed(CLEAR);
  readonly wind = new THREE.Vector3();
  /** Light on level ground compared with a clear day, for what three.js's lights don't reach (unlit city models, LiDAR points). */
  readonly light = { value: new THREE.Color(1, 1, 1) };
  /** Heights of the clouds' base and of the land around, m; main.ts keeps them. */
  base = 1500;
  land = 0;
  /** Top of the fog on the ground, m; main.ts keeps it too. */
  mistTop = 150;
  private drift = 0;
  /** s left of the rainbow after the rain. */
  private after = 0;
  /** Under the clouds and over them: before the change and after it. */
  private from = [mixed(CLEAR), mixed(CLEAR)];
  private to = [mixed(CLEAR), mixed(CLEAR)];
  private low = mixed(CLEAR);
  private high = mixed(CLEAR);
  private k = 1;
  private flash = 0;
  private nextBolt = 3;
  private drops = new Precipitation();
  private bolt = new Bolt();
  private full: { sun: number; sky: number };

  constructor(private sun: THREE.DirectionalLight, private sky: THREE.HemisphereLight) {
    super();
    this.full = { sun: sun.intensity, sky: sky.intensity };
    this.add(this.drops, this.bolt);
  }

  /** The hour changes at once, and so does the weather with it unless `gradually`. */
  set(id: WeatherId, time: TimeId, gradually: boolean): void {
    if (id === this.kind && time === this.time) return;
    this.after = gradually && LOOKS[this.kind].fall > 0.3 && !LOOKS[this.kind].flakes && !LOOKS[id].fall && LOOKS[id].sun > 0.5 ? LINGER : 0;
    this.kind = id;
    this.time = time;
    SUN_DIR.copy(time === 'day' ? DAY_SUN : HOURS[time].from);
    this.from = [copyOf(this.low), copyOf(this.high)];
    this.to = [atHour(LOOKS[id], time), atHour(above(LOOKS[id]), time)];
    this.k = gradually ? 0 : 1;
  }

  /** A flash of lightning somewhere around. */
  private strike(camera: THREE.Vector3): void {
    const a = Math.random() * Math.PI * 2, d = 1500 + Math.random() * 5000;
    const end = new THREE.Vector3(camera.x + Math.cos(a) * d, camera.y + Math.sin(a) * d, this.land);
    this.bolt.show(end, this.base + 150, camera);
    this.flash = Math.min(1.1, 1500 / Math.max(end.distanceTo(camera), 900));
  }

  update(dt: number, camera: THREE.PerspectiveCamera, pixels: number): void {
    this.k = Math.min(1, this.k + dt / CHANGE);
    const k = THREE.MathUtils.smoothstep(this.k, 0, 1), { now } = this, z = camera.position.z - this.base;
    blend(this.low, this.from[0], this.to[0], k);
    blend(this.high, this.from[1], this.to[1], k);
    // Out of the fog the sky is clear at once; out of the clouds, little by little.
    blend(now, this.low, this.high, THREE.MathUtils.lerp(THREE.MathUtils.smoothstep(z, 350, 1250), THREE.MathUtils.smoothstep(camera.position.z - this.mistTop, -70, 50), Math.min(1, this.low.mist * 5)));
    this.after = Math.max(0, this.after - dt);
    now.bow = Math.max(now.bow, THREE.MathUtils.smoothstep(this.after, 0, LINGER * 0.6) * k * (1 - THREE.MathUtils.smoothstep(z, 100, 900)));
    this.drift = (this.drift + now.wind * dt) % 1e5;
    if (now.lightning > 0.5 && (this.nextBolt -= dt) <= 0) {
      this.nextBolt = 3 + Math.random() * 8;
      this.strike(camera.position);
    }
    // Flickers as it fades.
    this.flash = Math.max(0, this.flash - dt * 2.6);
    const light = this.flash * (0.65 + 0.35 * Math.sin(performance.now() * 0.09)) * (z > 900 ? 0.25 : 1);
    this.bolt.fade(this.flash);
    const gusty = 1 + 0.35 * Math.sin(performance.now() / 2300) * now.gust;
    this.wind.set(now.wind * 0.92 * gusty, now.wind * 0.39 * gusty, 0);
    this.paint(light);
    this.drops.update(dt, camera, this.low.fall * (1 - THREE.MathUtils.smoothstep(z, 100, 600)), now.flakes, this.wind, pixels, now.day);
  }

  /** Tells the shaders and the lights. */
  private paint(light: number): void {
    const { now } = this, u = uAtm.value;
    now.horizon.toArray(u, 0);
    u[3] = now.fog;
    now.zenith.toArray(u, 4);
    u[7] = now.sun;
    now.cloud.toArray(u, 8);
    u[11] = now.cover;
    u.set([light, now.snow, now.wet, now.waves, now.day, now.glow.r, now.glow.g, now.glow.b, SUN_DIR.x, SUN_DIR.y, SUN_DIR.z], 12);
    // The fog has the colour of the light on it.
    const lit = 0.42 * now.light, colour = now.horizon.clone().multiplyScalar(0.62).add(now.beam.clone().multiplyScalar(lit)), grey = colour.r * 0.3 + colour.g * 0.59 + colour.b * 0.11;
    colour.lerp(new THREE.Color(grey, grey, grey), 0.55);
    u.set([this.mistTop, now.mist * MIST, this.drift, 0, colour.r, colour.g, colour.b, now.bow * now.light ** 0.5 * THREE.MathUtils.smoothstep(now.day, 0.2, 0.5)], 24);
    this.sun.color.copy(now.beam);
    this.sun.intensity = this.full.sun * now.light;
    const sky = now.ambient + light * 1.6, sun = 0.55 * now.light * SUN_DIR.z, { beam } = now;
    this.sky.intensity = this.full.sky * sky;
    this.light.value.setRGB((SKY.r * sky + beam.r * sun) / (SKY.r + BEAM.r), (SKY.g * sky + beam.g * sun) / (SKY.g + BEAM.g), (SKY.b * sky + beam.b * sun) / (SKY.b + BEAM.b));
  }
}

// ---------- Rain and snow ----------

const COUNT = 7000, BOX = 56; // m, the cube round the camera that is full of them

/** Streaks in a cube that moves with the camera and wraps round, so that a few thousand are enough. */
class Precipitation extends THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
  private fallen = new THREE.Vector3();
  private last = new THREE.Vector3(NaN, 0, 0);
  private moving = new THREE.Vector3();

  constructor() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: COUNT * 3 }, Math.random), 3));
    super(g, new THREE.ShaderMaterial({
      uniforms: { uShift: { value: new THREE.Vector3() }, uStreak: { value: new THREE.Vector3() }, uWidth: { value: 0.01 }, uPixel: { value: 0.001 }, uColor: { value: new THREE.Vector4() } },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec3 seed;
        uniform vec3 uShift, uStreak;
        uniform float uWidth, uPixel;
        varying float vAlpha; varying vec2 vAt;
        void main() {
          vec3 p = (fract(seed + uShift) - 0.5) * ${BOX.toFixed(1)};
          vec3 a = mat3(viewMatrix) * p, b = mat3(viewMatrix) * (p + uStreak);
          vec3 at = mix(a, b, position.x), along = b - a;
          float d = max(length(at), 0.1), thin = d * uPixel, w = max(uWidth, thin);
          vec3 side = cross(along, at);
          float s = length(side);
          at += (s > 1e-5 ? side / s : vec3(1.0, 0.0, 0.0)) * position.y * w;
          at += normalize(along + vec3(1e-5)) * (position.x * 2.0 - 1.0) * w;
          vAt = vec2(position.x * 2.0 - 1.0, position.y);
          vAlpha = (1.0 - smoothstep(0.3, 0.5, length(p) / ${BOX.toFixed(1)})) * smoothstep(0.6, 2.5, d) * min(1.0, 0.35 + uWidth / thin);
          gl_Position = projectionMatrix * vec4(at, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform vec4 uColor;
        varying float vAlpha; varying vec2 vAt;
        void main() {
          #include <logdepthbuf_fragment>
          gl_FragColor = vec4(uColor.rgb, uColor.a * vAlpha * (1.0 - vAt.y * vAt.y) * (1.0 - pow(abs(vAt.x), 6.0)));
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    }));
    this.frustumCulled = false;
    this.renderOrder = 8;
    this.visible = false;
  }

  update(dt: number, camera: THREE.PerspectiveCamera, amount: number, flakes: number, wind: THREE.Vector3, pixels: number, day: number): void {
    this.visible = amount > 0.02;
    const cam = camera.position, u = this.material.uniforms;
    if (dt > 0) {
      this.moving.copy(cam).sub(this.last).divideScalar(dt);
      if (!(this.moving.length() < 450)) this.moving.set(0, 0, 0); // the first frame, or a jump
      this.last.copy(cam);
    }
    if (!this.visible) return;
    const fall = u.uStreak.value.copy(wind).setZ(-(9 + (1.6 - 9) * flakes)) as THREE.Vector3;
    this.fallen.addScaledVector(fall, dt);
    const wrap = (v: number) => v - Math.floor(v);
    u.uShift.value.set(...(['x', 'y', 'z'] as const).map((a) => wrap((this.fallen[a] - cam[a]) / BOX)));
    // What the eye sees in a hundredth of a second, from a moving aircraft.
    fall.sub(this.moving).multiplyScalar(0.013 - 0.0095 * flakes);
    u.uWidth.value = 0.006 + 0.016 * flakes;
    u.uPixel.value = (0.55 * 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / pixels;
    const bright = (0.55 + 0.4 * flakes) * Math.max(day, 0.12);
    u.uColor.value.set(bright, bright * 1.03, bright * 1.07, (0.42 + 0.5 * flakes) * Math.min(1, amount * 1.4));
    this.geometry.instanceCount = Math.round(COUNT * amount);
  }
}

// ---------- Lightning ----------

class Bolt extends THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  constructor() {
    super(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 2.6, 3.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    this.frustumCulled = this.visible = false;
    this.renderOrder = 6;
  }

  show(end: THREE.Vector3, top: number, camera: THREE.Vector3): void {
    const pos: number[] = [], d = end.distanceTo(camera), r = () => Math.random() - 0.5;
    const view = new THREE.Vector3(), side = new THREE.Vector3();
    const run = (from: THREE.Vector3, to: THREE.Vector3, n: number, wide: number, branches: number) => {
      const step = to.clone().sub(from).divideScalar(n), jag = step.length() * 0.7;
      let a = from.clone();
      for (let i = 1; i <= n; i++) {
        const b = from.clone().addScaledVector(step, i);
        if (i < n) b.add(view.set(r() * jag, r() * jag, r() * jag * 0.4));
        side.copy(b).sub(a).cross(view.copy(a).sub(camera)).setLength(wide * (1 - (0.5 * i) / n));
        const [p, q, s, t] = [a.clone().add(side), a.clone().sub(side), b.clone().add(side), b.clone().sub(side)];
        for (const v of [p, q, s, s, q, t]) pos.push(v.x, v.y, v.z);
        if (branches && Math.random() < 0.28) run(b, b.clone().add(new THREE.Vector3(r() * 900, r() * 900, -250 - Math.random() * 350)), 6, wide * 0.45, 0);
        a = b;
      }
    };
    run(new THREE.Vector3(end.x + r() * 700, end.y + r() * 700, top), end, 22, Math.max(0.6, d * 0.0016), 1);
    this.geometry.dispose();
    this.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.visible = true;
  }
  fade(k: number): void {
    this.visible = k > 0.03;
    this.material.opacity = Math.min(1, k * 1.6);
  }
}
