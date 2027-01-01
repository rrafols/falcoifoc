// The weather: what the air, the light and the ground look like, what falls from the sky, and what it
// does to the aircraft (WeatherRules, used by arcade.ts).
import * as THREE from 'three';
import { Moon } from './moon';
import { DAY_SUN, HORIZON, SUN_DIR, uAtm, uMoon, ZENITH } from './sky';

export type WeatherId = 'sunny' | 'cloudy' | 'low' | 'mist' | 'fog' | 'showers' | 'rain' | 'storm' | 'snow';
export const WEATHERS: WeatherId[] = ['sunny', 'cloudy', 'low', 'mist', 'fog', 'showers', 'rain', 'storm', 'snow'];
/** Those that come by themselves when it changes: thick fog has to be chosen. */
export const CHANGING = WEATHERS.filter((w) => w !== 'fog');
/** Of the daily challenge. Adding any would change the days there have been. */
export const DAILY: WeatherId[] = ['sunny', 'cloudy', 'rain', 'storm', 'snow'];

/** Time of day. */
export type TimeId = 'day' | 'dawn' | 'dusk' | 'night';
/** In the order they come; `clock` counts them, from 0 at dawn to 4, dawn again. */
export const TIMES: TimeId[] = ['dawn', 'day', 'dusk', 'night'];

/** What the battle feels. All of it changes gradually when the weather does. */
export interface WeatherRules {
  /** How far aircraft can be made out, m. */
  sight: number;
  /** Strength of the gusts, 0..1. */
  gust: number;
  /** Share left of the missiles' lock range. */
  seek: number;
  /** How much faster guns cool. */
  cool: number;
  /** How fast ice builds up, 0..1. */
  ice: number;
  /** Danger of being struck when flying high, 0..1. */
  lightning: number;
  /** Daylight, 0..1. */
  day: number;
}

/** Numbers only, so that one weather can be blended into another. */
interface Look extends WeatherRules {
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

const SUNNY: Look = { horizon: `#${HORIZON.getHexString()}`, zenith: `#${ZENITH.getHexString()}`, cloud: '#c9ced4', glow: '#ffeed4', beam: '#fff4e0', day: 1, fog: 0, sun: 1, cover: 0, heaps: 0.32, light: 1, ambient: 1, snow: 0, wet: 0, waves: 1, fall: 0, flakes: 0, wind: 2, sight: 20000, gust: 0, seek: 1, cool: 1, ice: 0, lightning: 0, mist: 0, bow: 0 };
const LOOKS: Record<WeatherId, Look> = {
  sunny: SUNNY,
  cloudy: { ...SUNNY, horizon: '#aab4be', zenith: '#7f8d9b', cloud: '#9aa3ad', fog: 1.1e-4, sun: 0.12, cover: 0.92, heaps: 0.72, light: 0.3, ambient: 0.92, waves: 1.15, wind: 6, sight: 6000, gust: 0.15 },
  low: { ...SUNNY, horizon: '#aeb7bf', zenith: '#8b97a3', cloud: '#939ca5', fog: 1.4e-4, sun: 0.1, cover: 1, heaps: 0.8, light: 0.26, ambient: 0.92, waves: 1.1, wind: 4, sight: 5000, gust: 0.1 },
  mist: { ...SUNNY, horizon: '#c3cdd6', zenith: '#6f93b8', fog: 6e-5, sun: 0.7, heaps: 0.15, light: 0.72, ambient: 0.95, waves: 0.8, wind: 1.5, sight: 7000, mist: 0.22 },
  // Seen from above: inside, `paint` takes the sun away.
  fog: { ...SUNNY, fog: 2e-5, heaps: 0.1, light: 0.9, wet: 0.25, waves: 0.6, wind: 1.5, sight: 12000, seek: 0.85, mist: 1 },
  // Rain and sunshine at once.
  showers: { ...SUNNY, horizon: '#a9b6c2', zenith: '#61809e', cloud: '#8a949e', fog: 9e-5, sun: 0.7, cover: 0.5, heaps: 0.58, light: 0.7, ambient: 0.85, wet: 0.6, waves: 1.2, fall: 0.45, wind: 7, sight: 6000, gust: 0.25, cool: 1.2, bow: 1 },
  rain: { ...SUNNY, horizon: '#98a3ad', zenith: '#6b757f', cloud: '#79828b', fog: 4.6e-4, sun: 0.05, cover: 1, heaps: 0.84, light: 0.16, ambient: 0.78, wet: 0.8, waves: 1.35, fall: 0.7, wind: 9, sight: 2700, gust: 0.4, seek: 0.8, cool: 1.45 },
  storm: { ...SUNNY, horizon: '#707b86', zenith: '#3b444d', cloud: '#454d56', fog: 6.2e-4, sun: 0, cover: 1, heaps: 0.92, light: 0.07, ambient: 0.56, wet: 1, waves: 1.7, fall: 1, wind: 16, sight: 2100, gust: 1, seek: 0.65, cool: 1.6, lightning: 1 },
  snow: { ...SUNNY, horizon: '#c0c7ce', zenith: '#a3acb5', cloud: '#aab2ba', fog: 9e-4, sun: 0.05, cover: 1, heaps: 0.78, light: 0.2, ambient: 0.95, snow: 1, waves: 1.1, fall: 1, flakes: 1, wind: 7, sight: 1700, gust: 0.35, seek: 0.7, cool: 1.8, ice: 1 },
};
const COLOURS = ['horizon', 'zenith', 'cloud', 'glow', 'beam'] as const;
type Mixed = Omit<Look, (typeof COLOURS)[number]> & Record<(typeof COLOURS)[number], THREE.Color>;
const mixed = (l: Look): Mixed => ({ ...l, horizon: new THREE.Color(l.horizon), zenith: new THREE.Color(l.zenith), cloud: new THREE.Color(l.cloud), glow: new THREE.Color(l.glow), beam: new THREE.Color(l.beam) });

/** What the hour does to any weather: factors for its colours (linear) and its light, and where the sun is. Night: under a full moon. */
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
  /** Aircraft can't be made out from farther than this, m. */
  sight: number;
  from?: THREE.Vector3;
}
const toSun = (east: number, north: number, up: number) => new THREE.Vector3(east, north, up).normalize();
const HOURS: Record<Exclude<TimeId, 'day'>, Hour> = {
  dawn: { horizon: [1.25, 0.72, 0.56], zenith: [1.2, 0.62, 0.5], cloud: [0.85, 0.5, 0.48], glow: [1.3, 0.62, 0.36], beam: '#ffbf94', sun: 0.85, light: 0.85, ambient: 0.6, day: 0.62, sight: 9000, from: toSun(0.86, -0.42, 0.3) },
  dusk: { horizon: [1.15, 0.56, 0.36], zenith: [1.1, 0.46, 0.42], cloud: [0.8, 0.4, 0.34], glow: [1.45, 0.52, 0.2], beam: '#ffa76a', sun: 0.9, light: 0.85, ambient: 0.52, day: 0.55, sight: 9000, from: toSun(-0.9, -0.33, 0.27) },
  night: { horizon: [0.05, 0.075, 0.115], zenith: [0.13, 0.085, 0.075], cloud: [0.035, 0.045, 0.06], glow: [0.16, 0.21, 0.3], beam: '#a9c2ff', sun: 0.6, light: 0.34, ambient: 0.14, day: 0.075, sight: 1300 },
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
  m.sight = Math.min(m.sight, h.sight);
  return m;
}

const LOW_BEAM = new THREE.Color('#ffb87a'), LOW_GLOW = new THREE.Color(0.3, 0.17, 0.08);
/** Night as the moon makes it: without one there are only the stars. What pilots can see (`day`, `sight`) stays the same, so that the date doesn't change how hard it is. */
function atNight(l: Look, moon: Moon): Mixed {
  const m = atHour(l, 'night'), { light } = moon;
  m.horizon.multiplyScalar(0.6 + 0.4 * light);
  m.zenith.multiplyScalar(0.5 + 0.5 * light);
  m.cloud.multiplyScalar(0.55 + 0.45 * light);
  m.glow.lerp(LOW_GLOW, moon.low);
  m.beam.lerp(LOW_BEAM, moon.low * 0.8);
  m.sun *= light;
  m.light *= light;
  m.ambient *= 0.65 + 0.35 * light;
  return m;
}

/** The look of a weather at any moment: between two of the hours, with the sun or, at night, the moon where it is then. */
const low = new THREE.Vector3();
function atClock(l: Look, clock: number, sun: THREE.Vector3, moon: Moon): Mixed {
  const c = ((clock % 4) + 4) % 4, i = Math.floor(c), u = c - i, a = TIMES[i], b = TIMES[(i + 1) % 4], look = (t: TimeId) => (t === 'night' ? atNight(l, moon) : atHour(l, t));
  // The moon gives no light when it is down, but shaders divide by the height of the light.
  const place = (t: TimeId) => (t === 'day' ? DAY_SUN : t === 'night' ? low.copy(moon.dir).setZ(Math.max(moon.dir.z, 0.03)).normalize() : HOURS[t].from!);
  const m = look(a);
  sun.copy(place(a));
  if (u < 1e-6) return m;
  const n = look(b), dark = a === 'night' || b === 'night';
  for (const key of Object.keys(m) as (keyof Mixed)[]) {
    const from = m[key], to = n[key];
    if (typeof to === 'number') (m[key] as number) = (from as number) + (to - (from as number)) * u;
    else (m[key] as THREE.Color).lerp(to, u);
  }
  if (!dark) {
    sun.lerp(place(b), u).normalize();
    return m;
  }
  // The sun sets before the moon comes out, and the other way round: in between there is only the sky's own light.
  const early = u < 0.5, k = Math.abs(2 * u - 1), one = look(early ? a : b), who = early ? a : b;
  // The moon pales only as the sky does, not from midnight on.
  const shine = who === 'night' ? Math.min(1, 2.2 * k) : k;
  m.glow.copy(one.glow);
  m.beam.copy(one.beam);
  m.sun = one.sun * shine;
  m.light = one.light * shine;
  sun.copy(place(who));
  if (who !== 'night') sun.lerp(low.copy(sun).setZ(-0.03).normalize(), 1 - k).normalize();
  return m;
}

const CHANGE = 7, QUICK = 3.2; // s to go from one weather to another, in the battle and in the menu
/** Seen from the first moment, and with a soft landing. */
const ease = (k: number) => { const s = 1 - (1 - k) ** 2.4; return s * Math.min(1, 0.35 + 3.5 * k); };
/** The clouds of the menu, which hang over its camera. */
const HEAPS: Record<WeatherId, number> = { sunny: 0.22, cloudy: 0.7, low: 0.78, mist: 0.12, fog: 0.08, showers: 0.5, rain: 0.82, storm: 0.92, snow: 0.76 };
const NEAR = 6; // s of thunder at most
const LINGER = 60; // s that the rainbow stays when the sun comes out after rain
export const MIST = 0.0045; // 1/m, the thickest fog: one sees some 700 m

const tint = new THREE.Color(), shade = new THREE.Color();

export class Weather extends THREE.Group {
  kind: WeatherId = 'sunny';
  /** Time of day, from 0 at dawn to 4, and the seconds it takes from one hour to the next; Infinity = it stands still. */
  clock = 1;
  pace = Infinity;
  /** How far the moon is ahead of the sun as the battle starts, degrees (moon.ts). */
  moonAhead = 180;
  private moon = new Moon();
  private passed = 0;
  /** In the menu: on the way to another hour, `by` hours away. */
  private glide: { from: number; by: number; k: number } | null = null;
  /** What `to` was made for. */
  private made = '';
  /** In the menu: thinner air, fewer clouds and a quieter fall, to see the place as well as its weather. The battle has it all. */
  preview = false;
  /** As it is right now; also read by the battle, which keeps this object. */
  readonly now: Mixed = mixed(SUNNY);
  readonly wind = new THREE.Vector3();
  /** Of the menu's clouds. */
  private puffs = [HEAPS.sunny, HEAPS.sunny];
  private from = mixed(SUNNY);
  private to = mixed(SUNNY);
  private k = 1;
  /** Top of the fog on the ground, m; main.ts keeps it. */
  mistTop = 150;
  private drift = 0;
  /** s left of the rainbow after the rain. */
  private after = 0;
  /** How deep in the fog the camera is, 0..1. */
  private deep = 0;
  private flash = 0;
  private nextBolt = 3;
  private turning = 0;
  private reflected = 0;
  private drops = new Precipitation();
  private bolt = new Bolt();
  /** The picture has settled: time to renew the reflections. */
  onSettled?: () => void;
  onThunder?: (at: THREE.Vector3, delay: number) => void;

  constructor(private sun: THREE.DirectionalLight, private sky: THREE.HemisphereLight) {
    super();
    this.full = { sun: sun.intensity, sky: sky.intensity };
    this.add(this.drops, this.bolt);
  }
  private full: { sun: number; sky: number };

  /** The hour it is, or is about to be. */
  get time(): TimeId {
    return TIMES[Math.round(this.clock) % 4];
  }
  /** `gradually`: the weather blends into the other, and the clock runs, the shorter way round, to the other hour. */
  set(id: WeatherId, gradually = false, time?: TimeId): void {
    const clock = time ? TIMES.indexOf(time) : this.clock;
    const make = `${id} ${clock} ${this.moonAhead} ${this.pace} ${DAY_SUN.x}`;
    if (make === this.made && (gradually || (clock === this.clock && this.k >= 1))) return;
    this.made = make;
    if (time) this.passed = 0;
    const same = this.kind === id, was = LOOKS[this.kind];
    if (!same) this.after = gradually && was.fall > 0.3 && !was.flakes && !LOOKS[id].fall && LOOKS[id].sun > 0.5 ? LINGER : 0;
    if (!same) this.puffs = [THREE.MathUtils.lerp(this.puffs[0], this.puffs[1], ease(this.k)), HEAPS[id]];
    this.kind = id;
    this.glide = null;
    if (gradually) {
      const by = ((((clock - this.clock) % 4) + 6) % 4) - 2; // two hours away: forwards
      if (Math.abs(by) > 1e-6) this.glide = { from: this.clock, by: by === -2 ? 2 : by, k: 0 };
      if (same && this.glide) return;
    } else this.clock = clock;
    this.from = { ...this.now, horizon: this.now.horizon.clone(), zenith: this.now.zenith.clone(), cloud: this.now.cloud.clone(), glow: this.now.glow.clone(), beam: this.now.beam.clone() };
    this.turn();
    this.k = gradually ? 0 : 1;
    this.blend();
    this.paint(0);
    if (!gradually) this.onSettled?.();
  }

  /** Sun, moon and light of this moment. */
  private turn(): void {
    this.moon.place(this.moonAhead, this.clock, this.passed, this.pace === Infinity);
    this.to = atClock(LOOKS[this.kind], this.clock, SUN_DIR, this.moon);
  }

  /** How much there is of the clouds to fly into. */
  get heaps(): number {
    return this.preview ? THREE.MathUtils.lerp(this.puffs[0], this.puffs[1], ease(this.k)) : this.now.heaps;
  }

  private blend(): void {
    const { now, from, to } = this, k = ease(this.k);
    for (const key of Object.keys(to) as (keyof Mixed)[]) {
      const a = from[key], b = to[key];
      if (typeof b === 'number') (now[key] as number) = (a as number) + (b - (a as number)) * k;
      else (now[key] as THREE.Color).lerpColors(a as THREE.Color, b, k);
    }
  }

  /** A flash of lightning, from the clouds to `at` or somewhere around. */
  strike(camera: THREE.Vector3, at?: THREE.Vector3): void {
    const a = Math.random() * Math.PI * 2, d = 1200 + Math.random() * 3200;
    const end = at?.clone() ?? new THREE.Vector3(camera.x + Math.cos(a) * d, camera.y + Math.sin(a) * d, camera.z - 700);
    this.bolt.show(end, camera);
    this.flash = Math.min(1.1, 1500 / Math.max(end.distanceTo(camera), 900));
    this.onThunder?.(end, Math.min(NEAR, end.distanceTo(camera) / 340));
  }

  update(dt: number, camera: THREE.PerspectiveCamera, pixels: number): void {
    if (this.k < 1) {
      this.k = Math.min(1, this.k + dt / (this.preview ? QUICK : CHANGE));
      this.blend();
      if (this.k === 1) this.onSettled?.();
    }
    const g = this.glide;
    if (g && dt > 0) {
      g.k = Math.min(1, g.k + dt / (1.4 + 1.3 * Math.abs(g.by)));
      this.clock = (g.from + g.by * THREE.MathUtils.smoothstep(g.k, 0, 1) + 4) % 4;
      if (g.k === 1) {
        this.clock = Math.round(this.clock) % 4;
        this.glide = null;
      }
      this.turn();
      this.blend();
      // The aircraft on show reflects the sky.
      if ((this.reflected += dt) > 0.6 || !this.glide) {
        this.reflected = 0;
        this.onSettled?.();
      }
    }
    if (this.pace < Infinity && dt > 0) {
      this.clock = (this.clock + dt / this.pace) % 4;
      this.passed += dt / this.pace;
      if ((this.turning += dt) > 0.1) {
        this.turning = 0;
        this.turn();
        if (this.k >= 1) this.blend();
      }
      if ((this.reflected += dt) > 15) {
        this.reflected = 0;
        this.onSettled?.();
      }
    }
    const { now } = this;
    this.after = Math.max(0, this.after - dt);
    this.drift = (this.drift + now.wind * dt) % 1e5;
    this.deep = now.mist * THREE.MathUtils.smoothstep(this.mistTop - camera.position.z, -50, 70);
    if (now.lightning > 0.5 && (this.nextBolt -= dt) <= 0) {
      this.nextBolt = 3 + Math.random() * 8;
      this.strike(camera.position);
    }
    // Flickers as it fades.
    this.flash = Math.max(0, this.flash - dt * 2.6);
    const light = this.flash * (0.65 + 0.35 * Math.sin(performance.now() * 0.09));
    this.bolt.fade(this.flash);
    const gusty = 1 + 0.35 * Math.sin(performance.now() / 2300) * now.gust;
    this.wind.set(now.wind * 0.92 * gusty, now.wind * 0.39 * gusty, 0);
    this.paint(light);
    this.drops.update(dt, camera, now.fall, now.flakes, this.wind, pixels, now.day, this.preview);
  }

  /** Tells the shaders and the lights. */
  private paint(light: number): void {
    const { now } = this, u = uAtm.value;
    now.horizon.toArray(u, 0);
    u[3] = this.preview ? now.fog / (1 + now.fog / 1.6e-4) : now.fog;
    now.zenith.toArray(u, 4);
    u[7] = now.sun * (1 - 0.8 * this.deep);
    now.cloud.toArray(u, 8);
    u[11] = now.cover;
    u.set([light, now.snow, now.wet, now.waves, now.day, now.glow.r, now.glow.g, now.glow.b, SUN_DIR.x, SUN_DIR.y, SUN_DIR.z], 12);
    // The fog has the colour of the light on it, greyer.
    const colour = tint.copy(now.beam).multiplyScalar(0.42 * now.light * (1 - 0.6 * this.deep)).add(shade.copy(now.horizon).multiplyScalar(0.62)), grey = colour.r * 0.3 + colour.g * 0.59 + colour.b * 0.11;
    colour.lerp(shade.setRGB(grey, grey, grey), 0.55);
    const bow = Math.max(now.bow, THREE.MathUtils.smoothstep(this.after, 0, LINGER * 0.6) * ease(this.k));
    u.set([this.mistTop, now.mist * MIST, this.drift, 0, colour.r, colour.g, colour.b, bow * Math.sqrt(now.light) * THREE.MathUtils.smoothstep(now.day, 0.2, 0.5)], 24);
    const { dir, sun: lit } = this.moon;
    uMoon.value.set([dir.x, dir.y, dir.z, 1, lit.x, lit.y, lit.z, 0]);
    this.sun.color.copy(now.beam);
    this.sun.intensity = this.full.sun * now.light * (1 - 0.65 * this.deep);
    this.sky.intensity = this.full.sky * (now.ambient + light * 1.6);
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

  update(dt: number, camera: THREE.PerspectiveCamera, amount: number, flakes: number, wind: THREE.Vector3, pixels: number, day: number, still: boolean): void {
    if (still) amount *= 0.6 + 0.4 * flakes;
    this.visible = amount > 0.02;
    const cam = camera.position, u = this.material.uniforms;
    if (dt > 0) {
      this.moving.copy(cam).sub(this.last).divideScalar(dt);
      if (!(this.moving.length() < 450)) this.moving.set(0, 0, 0); // the first frame, or a jump
      this.last.copy(cam);
    }
    if (!this.visible) return;
    if (still) {
      // The menu's camera flies fast round the place, but it should look as if one stood there.
      this.fallen.addScaledVector(this.moving, dt);
      this.moving.set(0, 0, 0);
    }
    const fall = u.uStreak.value.copy(wind).multiplyScalar(still ? 0.35 : 1).setZ(-(9 + (1.6 - 9) * flakes)) as THREE.Vector3;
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

  show(end: THREE.Vector3, camera: THREE.Vector3): void {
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
    run(new THREE.Vector3(end.x + r() * 700, end.y + r() * 700, end.z + 2300), end, 22, Math.max(0.6, d * 0.0016), 1);
    this.geometry.dispose();
    this.geometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.visible = true;
  }
  fade(k: number): void {
    this.visible = k > 0.03;
    this.material.opacity = Math.min(1, k * 1.6);
  }
}
