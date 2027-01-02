// The stage of the trailer: the game's own ground, sky, clouds, sea, aircraft, smoke and tracers, without the game.
// Time moves only when a frame asks for it, so a frame may take as long as it needs, and every frame is the mean of
// several moments (the blur of a real shutter).
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { ARENAS, HISTORIC } from '../src/arcade';
import { makeAssets, type Asset } from '../src/assets';
import type { Battle } from '../src/battles';
import { Cities } from '../src/cities';
import { CityLights } from '../src/citylights';
import { Clouds } from '../src/clouds';
import { bulletHole, Damage, holeScale } from '../src/damage';
import { Effects } from '../src/effects';
import { Facades } from '../src/facades';
import { Fleet } from '../src/fleet';
import { setZone, toUTM } from '../src/geo';
import { Landmarks, SITES } from '../src/landmarks';
import { Lighthouses, standIns } from '../src/lighthouses';
import { SceneOutput } from '../src/output';
import type { Plane } from '../src/plane';
import type { Torn } from '../src/planes/torn';
import { setReflections } from '../src/planes/coded';
import type { PlaneModel } from '../src/planes/model';
import { useCompression } from '../src/planes/paint';
import { SPECS, type PlaneId, type PlaneSpec, type Side } from '../src/planes/specs';
import { Sea } from '../src/sea';
import { createSky, HORIZON, installHaze, skyReflections, skyTime, SUN_DIR } from '../src/sky';
import { useModernPhotos } from '../src/terrain/photos';
import { Streets } from '../src/streets';
import { hasTown, Town } from '../src/town';
import { openWater } from '../src/water';
import { paleRock, Terrain, terrainUniforms } from '../src/terrain/terrain';
import { Tracers, type Bullet } from '../src/tracers';
import { Traffic } from '../src/traffic';
import { VEHICLES } from '../src/trains/models';
import { Trains } from '../src/trains/run';
import { Trees } from '../src/trees';
import { runUploads } from '../src/uploads';
import { MIST, Weather, type TimeId, type WeatherId } from '../src/weather';
import type { Path } from './path';

const V = THREE.Vector3;
const G = 9.81;

/** The same "chance" every time. */
export function repeatable(seed: number): void {
  let s = seed;
  Math.random = () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Look {
  exposure: number;
  contrast: number;
  saturation: number;
  /** Colour of the darks and of the lights. */
  low: [number, number, number];
  high: [number, number, number];
  bloom: number;
  vignette: number;
  /** An old film: 1 = black and white, with its scratches; as it falls to 0, colour spreads from the middle. */
  mono?: number;
}
const LAMPS = ['barcelona', 'nuria', 'pedraforca', 'montserrat', 'tarragona', 'girona'];
const WOODS = ['vilanova', 'montserrat', 'nuria', 'barcelona'];
export const LOOK: Look = { exposure: 1.06, contrast: 1.12, saturation: 1.1, low: [0.96, 1, 1.07], high: [1.05, 1, 0.94], bloom: 0.3, vignette: 0.26 };

/** An aircraft on a path. */
export class Actor {
  readonly holder = new THREE.Group();
  readonly pos = new V();
  readonly vel = new V();
  readonly fwd = new V(1, 0, 0);
  readonly left = new V(0, 1, 0);
  readonly up = new V(0, 0, 1);
  readonly quat = new THREE.Quaternion();
  throttle = 0.9;
  /** Smoke 0..1, and fire. */
  smoke = 0;
  burning = false;
  /** Its bullet holes. */
  torn?: Torn[];
  marked = false;
  private damage: Damage | null = null;
  private rolled = 0;
  constructor(readonly spec: PlaneSpec, readonly side: Side, readonly model: PlaneModel, public path: Path) {
    this.holder.add(model.root);
  }
  place(t: number, dt: number): void {
    this.path.at(t, this);
    this.holder.position.copy(this.pos);
    this.holder.quaternion.copy(this.quat);
    // The ailerons do what the roll asks for.
    const roll = Math.atan2(this.left.z, this.up.z), turn = dt > 0 ? THREE.MathUtils.clamp((((roll - this.rolled + Math.PI * 3) % (Math.PI * 2)) - Math.PI) / dt / 2.5, -1, 1) : 0;
    this.rolled = roll;
    this.model.animate({ dt, throttle: this.throttle, pitch: 0.15, roll: -turn, yaw: 0 });
  }
  /** A bullet goes through at a point of its own frame, coming from `way`, also in that frame. */
  hole(x: number, y: number, z: number, way: THREE.Vector3, size = 0.3): void {
    const me = this as unknown as Plane;
    this.damage ??= new Damage(me);
    bulletHole(me, this.damage, this.spot(x, y, z), way.clone().applyQuaternion(this.quat).multiplyScalar(700).add(this.vel), size * holeScale(this.spec));
  }
  /** A place on the aircraft, in the world. */
  spot(x: number, y: number, z: number, out = new V()): THREE.Vector3 {
    return out.set(x, y, z).applyQuaternion(this.quat).add(this.pos);
  }
}

export class Stage {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;
  readonly output: SceneOutput;
  readonly weather: Weather;
  readonly clouds = new Clouds();
  readonly sea: Sea;
  readonly effects: Effects;
  readonly tracers = new Tracers();
  /** The cars of the roads, and the railways; only the trains that a shot asks for run on them. */
  readonly traffic: Traffic;
  readonly trains: Trains;
  private time = 0;
  readonly actors: Actor[] = [];
  terrain!: Terrain;
  private houses: Town | null = null;
  private housed = false;
  private trees: Trees | null = null;
  private streets: Streets | null = null;
  private fronts: Facades | null = null;
  private landmarks: Landmarks | null = null;
  private lighthouses: Lighthouses | null = null;
  /** False before `open`: a place without its trees. */
  wooded = true;
  /** Trees and house fronts have been read. */
  private planted = true;
  /** Top of the fog on the ground, m, and how thick it is (1 = as in the game). */
  mist = { top: 150, thick: 1 };
  cities: Cities | null = null;
  battle!: Battle;
  /** How many clouds to fly into, instead of the weather's. */
  heaps: number | null = null;
  /** Share of the spray under aircraft that skim the sea: near the camera, all of it hides them. */
  spray = 1;
  look: Look = { ...LOOK };
  /** 0 = black. */
  light = 1;
  /** The same, between shots (timeline.json). */
  fade = 1;
  /** What there is to defend. */
  assets: Asset[] = [];
  private lamps: CityLights | null = null;
  /** What is written over the picture. */
  readonly words: HTMLCanvasElement;
  private wordsMap: THREE.CanvasTexture;
  private sky = createSky();
  private sun = new THREE.DirectionalLight(0xfff4e0, Math.PI * 0.55);
  /** Everybody wears what they really wore. */
  private fleet = Object.assign(new Fleet(), { paint: { rep: 'real', nat: 'real2' } });
  private shots = 0;
  private timers = new Map<Actor, number>();
  private sum: THREE.WebGLRenderTarget;
  private small: THREE.WebGLRenderTarget[];
  private add: FullScreenQuad;
  private blur: FullScreenQuad;
  private grade: FullScreenQuad;

  constructor(readonly width: number, readonly height: number) {
    installHaze();
    const canvas = document.createElement('canvas'), clip = !!canvas.getContext('webgl2')?.getExtension('EXT_clip_control');
    this.renderer = new THREE.WebGLRenderer({ antialias: false, depth: false, reversedDepthBuffer: clip, logarithmicDepthBuffer: !clip, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    const { renderer, scene } = this;
    useCompression(renderer);
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = true;
    document.body.appendChild(renderer.domElement);
    this.output = new SceneOutput(renderer);
    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.4, 250_000);
    this.camera.up.set(0, 0, 1);
    scene.fog = new THREE.Fog(HORIZON);
    const skylight = new THREE.HemisphereLight(0xdfe9f3, 0x8a8170, Math.PI * 0.8), { sun } = this;
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 1500 });
    sun.shadow.camera.up.set(0, 0, 1);
    this.weather = new Weather(sun, skylight);
    this.effects = new Effects(() => this.output.height);
    this.sea = new Sea((x, y) => this.surfaceAt(x, y), this.effects);
    this.effects.sea = this.sea;
    this.traffic = new Traffic(() => this.output.height, this.sea);
    this.trains = new Trains(() => this.output.height, this.effects);
    this.clouds.quality = 2; // finer than in the game
    scene.add(this.sky, skylight, sun, sun.target, this.weather, this.effects, this.clouds, this.sea, this.tracers, this.traffic, this.trains);

    const words = (this.words = document.createElement('canvas'));
    words.width = width;
    words.height = height;
    this.wordsMap = new THREE.CanvasTexture(words);
    this.wordsMap.colorSpace = THREE.NoColorSpace;
    this.wordsMap.premultiplyAlpha = true;
    this.wordsMap.generateMipmaps = false;
    this.wordsMap.minFilter = THREE.LinearFilter;
    const half = { type: THREE.HalfFloatType, depthBuffer: false };
    this.sum = new THREE.WebGLRenderTarget(width, height, half);
    this.small = [0, 1].map(() => new THREE.WebGLRenderTarget(width >> 3, height >> 3, half));
    const vertexShader = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', flat = { depthTest: false, depthWrite: false };
    this.add = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tMap: { value: this.output.target.texture }, uShare: { value: 1 } }, vertexShader, ...flat, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      fragmentShader: 'uniform sampler2D tMap; uniform float uShare; varying vec2 vUv;\nvoid main() { gl_FragColor = vec4(texture2D(tMap, vUv).rgb * uShare, uShare); }',
    }));
    this.blur = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: { tMap: { value: null }, uStep: { value: new THREE.Vector2() }, uFloor: { value: 0 } }, vertexShader, ...flat,
      fragmentShader: `uniform sampler2D tMap; uniform vec2 uStep; uniform float uFloor; varying vec2 vUv;
        void main() {
          vec3 c = vec3(0.0); float w = 0.0;
          for (int i = -12; i <= 12; i++) {
            float k = exp(-float(i * i) / 52.0);
            c += max(texture2D(tMap, vUv + uStep * float(i)).rgb - uFloor, 0.0) * k; w += k;
          }
          gl_FragColor = vec4(c / w, 1.0);
        }`,
    }));
    this.grade = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: {
        tMap: { value: this.sum.texture }, tBloom: { value: this.small[1].texture }, tWords: { value: this.wordsMap }, uA: { value: new THREE.Vector4() }, uB: { value: new THREE.Vector4() },
        uC: { value: new THREE.Vector4() }, uLow: { value: new V() }, uHigh: { value: new V() }, uSeed: { value: 0 },
      },
      vertexShader, ...flat,
      fragmentShader: `uniform sampler2D tMap, tBloom, tWords; uniform vec4 uA, uB, uC; uniform vec3 uLow, uHigh; uniform float uSeed; varying vec2 vUv;
        float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        vec3 toScreen(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
        void main() {
          // Old film: it trembles in the gate, and colour comes back from the middle outwards.
          float reach = (1.0 - uC.x) * 1.25, far = length((vUv - 0.5) * vec2(1.6, 1.0));
          float mono = uC.x >= 1.0 ? 1.0 : uC.x <= 0.0 ? 0.0 : smoothstep(reach - 0.3, reach, far);
          float turn = floor(uC.y / 3.0); // twenty pictures a second
          vec2 at = vUv + mono * vec2(hash(vec2(turn, 1.0)) - 0.5, hash(vec2(turn, 2.0)) - 0.5) * 0.0022;
          vec3 c = texture2D(tMap, at).rgb + texture2D(tBloom, at).rgb * uB.x;
          c = toScreen(c * uA.x);
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          c = mix(vec3(l), c, uA.z);
          c *= mix(uLow, uHigh, smoothstep(0.1, 0.85, l));
          c = mix(c, vec3(dot(c, vec3(0.34, 0.52, 0.14))) * vec3(1.03, 1.0, 0.94), mono);
          c = (c - 0.45) * uA.y + 0.45;
          // The lights roll off softly instead of clipping.
          c = mix(c, 1.0 - exp(-(c - 0.8) / 0.2) * 0.2, step(0.8, c));
          vec2 d = vUv - 0.5;
          c *= 1.0 - uB.y * smoothstep(0.25, 0.95, length(d * vec2(1.25, 1.0)) * 1.25);
          if (mono > 0.0) {
            float grain = hash(floor(gl_FragCoord.xy / max(1.0, uC.z / 900.0)) + turn * 7.3) - 0.5, old = 1.0 + 0.07 * (hash(vec2(turn, 3.0)) - 0.5);
            old *= 1.0 - 0.45 * smoothstep(0.32, 0.75, length(d));
            // Two scratches that wander, and now and then a hair or a speck.
            for (int i = 0; i < 2; i++) {
              float n = float(i), x = hash(vec2(floor(turn / 14.0), 5.0 + n)) + 0.004 * sin(turn * 0.7 + n), on = step(0.45, hash(vec2(floor(turn / 5.0), 8.0 + n)));
              old += on * 0.16 * smoothstep(0.0009, 0.0, abs(vUv.x - x)) * hash(vec2(floor(vUv.y * 40.0), turn));
            }
            for (int i = 0; i < 4; i++) {
              float n = float(i);
              vec2 p = vec2(hash(vec2(turn, 11.0 + n)), hash(vec2(turn, 21.0 + n))), q = (vUv - p) * vec2(1.78, 1.0);
              old -= step(0.6, hash(vec2(turn, 31.0 + n))) * 0.5 * smoothstep(0.0035, 0.0015, length(q) * (0.7 + 0.6 * hash(floor(vUv * 500.0))));
            }
            c = mix(c, c * old + grain * 0.1, mono);
          }
          c *= uB.z;
          c += (hash(gl_FragCoord.xy + uSeed * 917.0) - 0.5) * 0.022 * uB.z;
          vec4 w = texture2D(tWords, vUv);
          gl_FragColor = vec4(max(c, 0.0) * (1.0 - w.a) + w.rgb, 1.0);
        }`,
    }));
  }

  /** The ground of one of the game's places. `base`: where the clouds begin, m. */
  open(id: string, time: TimeId, weather: WeatherId, base: number, sight = 0): void {
    const b = (this.battle = [...ARENAS, ...HISTORIC].find((a) => a.id === id)!), a = b.arcade!, place = id.replace('hist-', '');
    setZone(b.zone);
    useModernPhotos(!a.old);
    const origin = toUTM(...b.centre);
    terrainUniforms.uPale.value = paleRock(id);
    void openWater(id);
    this.terrain = new Terrain(this.renderer, origin, b.zone, b.centre);
    this.terrain.lodFactor = this.height > 1200 ? 5.2 : 4;
    this.terrain.closeUp = 19;
    this.terrain.maxTiles = 3600;
    this.scene.add(this.terrain);
    if (a.city) {
      const town = (this.cities = new Cities(this.renderer, this.camera, origin, terrainUniforms));
      this.scene.add(town);
      town.preload = { x: 0, y: 0, radius: a.radius + 300, detail: 1, near: new V(0, 0, 0), nearRadius: 700, nearDetail: 0.5 };
      this.terrain.isCovered = (box) => town.covers(box);
      this.terrain.hasCity = (box) => town.touches(box);
      town.errorTarget = 1.4;
      this.scene.add(town.ruins);
      void town.load();
      this.scene.add((this.fronts = new Facades(origin, town.ruins, standIns(origin, !!a.old))), (this.landmarks = new Landmarks(origin)), (this.streets = new Streets(town.ruins, (x, y, r) => this.traffic.roadsNear(x, y, r))));
    }
    if (this.wooded && WOODS.includes(place)) {
      const land = this.terrain;
      this.scene.add((this.trees = new Trees(this.renderer, origin, place, a.city ? undefined : (x, y) => land.heightAt(x, y))));
      if (this.cities) this.cities.trees = this.trees;
    }
    this.scene.add((this.lighthouses = new Lighthouses(origin, !!a.old)));
    this.planted = false;
    void Promise.all([this.trees?.ready, this.fronts?.ready]).then(() => (this.planted = true));
    if (hasTown(place) || a.city) {
      this.houses = a.city ? new Town('hospitalet', origin) : new Town(place);
      this.houses.taken = standIns(origin, !!a.old);
      this.scene.add(this.houses);
      void this.houses.load().then(() => (this.housed = true));
    } else this.housed = true;
    this.traffic.open(a.old ? null : id, origin);
    this.trains.open(origin);
    this.weather.onSettled = () => setReflections(skyReflections(this.renderer));
    this.weather.set(weather, false, time);
    this.weather.now.fog += sight;
    setReflections(skyReflections(this.renderer));
    this.clouds.base = base;
    if ((time === 'dusk' || time === 'night') && LAMPS.includes(place)) {
      this.scene.add((this.lamps = new CityLights(place, origin, () => this.output.height)));
      void this.lamps.load();
    }
  }
  /** Moves the sun: degrees from north, clockwise, and above the horizon. */
  sunAt(azimuth: number, height: number): void {
    const a = THREE.MathUtils.degToRad(azimuth), h = THREE.MathUtils.degToRad(height);
    SUN_DIR.set(Math.sin(a) * Math.cos(h), Math.cos(a) * Math.cos(h), Math.sin(h));
    this.weather.update(0, this.camera, this.height);
    setReflections(skyReflections(this.renderer));
  }

  /** Until the maps of roads and railways are here. */
  async roads(): Promise<void> {
    const { traffic, trains } = this;
    for (let i = 0; i < 100 && !(traffic.pool.ready && trains.pool.ready && trains.tracks.length); i++) await new Promise((r) => setTimeout(r, 100));
  }
  /** Rush hour on some roads. */
  rush(roads: ReturnType<Traffic['roadsNear']>, times: number): void {
    const t = this.traffic as unknown as { cells: Map<string, { road: unknown; cars: number }[]>; around: string; cars: unknown[] }, some = new Set<unknown>(roads);
    for (const pieces of t.cells.values()) for (const piece of pieces) if (some.has(piece.road)) piece.cars *= times;
    t.around = '';
    for (const r of roads) (r as unknown as { cars: unknown[] }).cars.length = 0;
    t.cars.length = 0;
  }
  /** One train, with its front at `at` m along a track when the shot starts. */
  train(track: Trains['tracks'][number], at: number, way: 1 | -1, speed: number, ids: [id: string, paint: number][]): Trains['trains'][number] {
    let long = 0;
    const cars = ids.map(([id, paint]) => {
      const model = VEHICLES.findIndex((v) => v.id === id), from = long + VEHICLES[model].long / 2;
      long += VEHICLES[model].long;
      return { model, paint, dust: 0.3, from, x: 0, y: 0, z: NaN, off: [0, 0] as [number, number] };
    });
    const train = { track, way, at, speed, top: speed, long, cars, calls: false, stop: null, wait: 0, puff: 0, done: false, rails: new Float32Array(0), first: 0, again: 0 };
    // Nobody else sets out, and it is where the time of the shot says.
    Object.assign(this.trains, { send: () => {}, drive: () => { train.at = at + way * speed * this.time; train.again = 0; } });
    this.trains.trains = [train];
    return train;
  }

  /** What the battle of this place defends, standing on its ground. */
  works(): Asset[] {
    this.assets = makeAssets(this.battle.arcade!);
    for (const a of this.assets) {
      a.pos.z = this.terrain.heightAt(a.pos.x, a.pos.y) ?? 0;
      a.object.position.copy(a.pos);
      a.object.userData.stand?.(true);
      this.scene.add(a.object);
    }
    return this.assets;
  }

  /** Where one of Barcelona's landmarks stands. */
  at(which: keyof typeof SITES): [number, number] {
    const [x, y] = toUTM(...this.battle.centre);
    return [SITES[which].at[0] - x, SITES[which].at[1] - y];
  }

  surfaceAt(x: number, y: number): number | null {
    const g = this.terrain?.heightAt(x, y) ?? null, roof = this.cities?.roofAtPoint(x, y) ?? this.houses?.roofAt(x, y) ?? null;
    return roof !== null && g !== null && roof > g + 3 ? roof : g;
  }

  async actor(id: PlaneId, side: Side, path: Path): Promise<Actor> {
    await this.fleet.load(side, [id]);
    const actor = new Actor(SPECS[id], side, this.fleet.teams[side].get(id)!(), path);
    this.actors.push(actor);
    this.scene.add(actor.holder);
    actor.place(0, 0);
    return actor;
  }

  /** Its guns for one step, all of them together at the rate of the first; `at`: where the bullets go. */
  fire(a: Actor, dt: number, at?: THREE.Vector3, spread = 0.004): void {
    const { guns } = a.spec;
    let left = (this.timers.get(a) ?? 0) - dt;
    while (left <= 0) {
      left += 1 / guns[0].rate;
      for (const g of guns) {
        const from = a.spot(...g.at), dir = (at ? at.clone() : a.spot(260, 0, 0)).sub(from).normalize();
        dir.x += (Math.random() - 0.5) * spread;
        dir.y += (Math.random() - 0.5) * spread;
        dir.z += (Math.random() - 0.5) * spread;
        this.bullet(from.addScaledVector(dir, Math.random() * 8), dir.multiplyScalar(g.speed).add(a.vel), g.damage, a.side, this.shots++ % 2 === 0);
        if (Math.random() < 0.5) this.effects.puff(a.spot(g.at[0] + 0.25, g.at[1], g.at[2]), a.vel, { size: 0.34, grow: 1, life: 0.05, color: [1, 0.78, 0.4], alpha: 0.95 }, 0.03, 0.5);
      }
    }
    this.timers.set(a, left);
  }
  bullet(pos: THREE.Vector3, vel: THREE.Vector3, damage: number, side: Side, tracer = true): void {
    this.tracers.list.push({ pos: pos.clone(), prev: pos.clone(), vel: vel.clone(), life: 1.7, damage, by: { arcade: { real: false }, side } as unknown as Bullet['by'], tracer, ground: Infinity });
  }

  /** Everything that flies, burns or drifts goes on by `dt`; `t`: time in the shot. */
  step(t: number, dt: number): void {
    skyTime.value += dt;
    this.time = t;
    this.tracers.step(dt);
    for (const a of this.actors) {
      a.place(t, dt);
      const s = a.spec;
      if (a.smoke > 0 && dt > 0) this.effects.trail(a.spot(s.length * 0.22, 0, 0.1), a.vel, a.smoke, a.burning, Math.min(3, s.length / 6), dt);
      if (a.pos.z < 15 && dt > 0) this.sea.skim({ pos: a.pos, vel: a.vel, left: a.left, spec: s }, dt * this.spray);
    }
  }

  /** Goes on without drawing. */
  warm(dt: number): void {
    this.settle(dt);
  }
  private settle(dt: number): void {
    const { camera, weather, sun } = this;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    this.sky.position.copy(camera.position);
    this.effects.wind.copy(weather.wind);
    this.effects.update(dt, camera);
    const fog = weather.now.fog;
    weather.mistTop = this.mist.top;
    weather.update(dt, camera, this.output.height);
    this.clouds.fog.top = this.mist.top;
    this.clouds.fog.thick = weather.now.mist * MIST;
    weather.now.fog = fog;
    const { now } = weather, near = this.actors.length ? this.actors.reduce((a, b) => (a.pos.distanceTo(camera.position) < b.pos.distanceTo(camera.position) ? a : b)).pos : camera.position;
    this.clouds.update(dt, weather.wind, this.heaps ?? weather.heaps, now.beam, now.zenith, now.horizon, now.light, now.day, now.cloud, now.cover);
    sun.intensity *= 1 - 0.6 * this.clouds.shadeAt(near) * Math.min(1, now.sun * 2);
    sun.target.position.copy(near);
    sun.position.copy(near).addScaledVector(SUN_DIR, 60);
    this.sea.update(dt, camera.position);
    const { ground, mesh } = this;
    this.dress(dt);
    this.traffic.update(dt, camera, ground, mesh);
    this.trains.update(dt, camera, ground, mesh);
    this.tracers.draw(camera);
  }

  private readonly ground = (x: number, y: number) => this.terrain.heightAt(x, y);
  private get mesh(): ((x: number, y: number) => number | null) | null {
    return this.cities && ((x, y) => (this.trees?.cleared(x, y) ? null : this.cities!.heightAt(x, y)));
  }
  /** Trees, streets and house fronts for this view. */
  private dress(dt: number): void {
    const { camera } = this;
    this.trees?.update(camera, this.time + 100, 1);
    this.fronts?.update(camera, 1);
    this.landmarks?.update(SUN_DIR);
    this.lighthouses?.update(dt, camera, this.output.height, SUN_DIR, this.sun.intensity / (Math.PI * 0.55));
    if (this.streets) this.streets.update(camera, dt, 1, this.ground, this.mesh!);
  }

  /** Lets the ground and the city load what this view needs. Gives how much is still on its way. */
  load(): number {
    const { cities, terrain } = this;
    this.camera.updateMatrixWorld();
    if (cities) {
      cities.preload!.near.copy(this.camera.position);
      cities.update();
    }
    terrain.update(this.camera);
    this.lamps?.update((x, y) => terrain.heightAt(x, y), this.camera, (x, y) => (this.trees?.cleared(x, y) ? null : (cities?.roofAtPoint(x, y) ?? this.houses?.roofAt(x, y) ?? null)));
    // The streets look for the height of one road at a time.
    for (let i = 0; i < (this.streets ? 25 : 1); i++) this.dress(1);
    for (let i = 0; i < 6; i++) runUploads(this.renderer);
    return terrain.stats.loading + (cities ? cities.stats.loading + (cities.progress < 0.999 ? 1 : 0) : 0) + (terrain.stats.rendered < 8 ? 1 : 0) + (this.housed ? 0 : 1) + (this.planted ? 0 : 1);
  }

  /** One moment, added to the frame. */
  expose(dt: number, share: number, first: boolean): void {
    const { renderer } = this;
    this.settle(dt);
    renderer.setRenderTarget(this.output.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(this.sum);
    renderer.autoClear = false;
    if (first) {
      renderer.setClearColor(0, 0);
      renderer.clear();
    }
    (this.add.material as THREE.ShaderMaterial).uniforms.uShare.value = share;
    this.add.render(renderer);
    renderer.autoClear = true;
  }
  /** The frame is complete: glow, colours and words. */
  develop(frame: number): void {
    const { renderer, small, look, light } = this, b = (this.blur.material as THREE.ShaderMaterial).uniforms, g = (this.grade.material as THREE.ShaderMaterial).uniforms;
    b.tMap.value = this.sum.texture;
    b.uFloor.value = 0.62;
    b.uStep.value.set(1 / small[0].width, 0);
    renderer.setRenderTarget(small[0]);
    this.blur.render(renderer);
    b.tMap.value = small[0].texture;
    b.uFloor.value = 0;
    b.uStep.value.set(0, 1 / small[0].height);
    renderer.setRenderTarget(small[1]);
    this.blur.render(renderer);
    renderer.setRenderTarget(null);
    g.uA.value.set(look.exposure, look.contrast, look.saturation, 0);
    g.uB.value.set(look.bloom, look.vignette, light * this.fade, 0);
    g.uC.value.set(look.mono ?? 0, frame, this.height, 0);
    g.uLow.value.set(...look.low);
    g.uHigh.value.set(...look.high);
    g.uSeed.value = (frame % 64) / 64;
    this.wordsMap.needsUpdate = true;
    this.grade.render(renderer);
  }
}
export { G, V };
