// What a battle leaves on the city: chips where bullets hit, and fires where missiles and aircraft did
// (their soot is drawn by the city itself: Cities.burn). To be seen; and what it does to the town is written down (harm.ts).
import * as THREE from 'three';
import type { Cities } from './cities';
import { lite } from './device';
import type { Effects } from './effects';
import { Harm } from './harm';
import { LOWEST } from './ruins';
import { clearScorches, scorch, type Scorch, showScorches } from './scorch';
import { ATMOSPHERE_GLSL, uAtm } from './sky';
import type { House, Town } from './town';
import type { Traffic } from './traffic';
import type { Trains } from './trains/run';
import type { Trees } from './trees';

const MAX_CHIPS = lite ? 200 : 800;
const MAX_FIRES = lite ? 6 : 18;
/** Wrecks that burn on open ground, counted apart: an airship is several. */
const MAX_PYRES = lite ? 6 : 20;
/** A fire on a house may jump to one this near, this many times one after another. */
const JUMP = 17, JUMPS = 3;
/** Fires in the woods at once, how far each may get (m), and how fast it goes (m/s). */
const WILD = lite ? 2 : 5, FAR = [35, 85], PACE = 1.15;
/** Exact points of impact worked out per step; other bullets only raise dust. */
const RAYS = lite ? 1 : 2;
const STILL = new THREE.Vector3(), X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const dir = new THREE.Vector3(), from = new THREE.Vector3(), scale = new THREE.Vector3(), q = new THREE.Quaternion(), spin = new THREE.Quaternion(), m = new THREE.Matrix4();

/** A fire that eats its way through the trees, in a circle that the wind pushes. */
interface Wild {
  from: { x: number; y: number };
  /** Its trees, those that it gets to first at the front: place, height, and how large the circle is by then. */
  trees: { x: number; y: number; z: number; tall: number; at: number }[];
  next: number;
  burning: { x: number; y: number; z: number; tall: number; left: number }[];
  radius: number;
  far: number;
  push: [number, number];
  black: Scorch;
}

export class Marks extends THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  private next = 0;
  private rays = 0;
  private fires: { at: THREE.Vector3; size: number; left: number; whole: number; house?: House; jumps: number; next: number }[] = [];

  private pyres: { at: THREE.Vector3; size: number; left: number; whole: number }[] = [];
  private wild: Wild[] = [];
  private seen = new WeakSet<object>();
  /** What the town has been through in this battle. */
  readonly harm = new Harm();
  /** What else there is to be hit. */
  traffic: Traffic | null = null;
  trains: Trains | null = null;
  trees: () => Trees | null = () => null;

  /** `ground`: height of the ground under the buildings; `viewer`: where the camera is. */
  constructor(private effects: Effects, private city: () => Cities | null, private ground: (x: number, y: number) => number | null, private viewer: THREE.Vector3, private town: () => Town | null = () => null, private wind = new THREE.Vector3()) {
    super(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: { uAtm },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        ${ATMOSPHERE_GLSL}
        varying vec2 vAt; varying vec3 vAir, vGlow; varying float vSeed;
        void main() {
          vAt = uv * 2.0 - 1.0;
          vSeed = float(gl_InstanceID % 97) * 0.37;
          vec4 at = instanceMatrix * vec4(position, 1.0);
          atmAir(cameraPosition, at.xyz, vAir, vGlow);
          gl_Position = projectionMatrix * viewMatrix * at;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        varying vec2 vAt; varying vec3 vAir, vGlow; varying float vSeed;
        void main() {
          #include <logdepthbuf_fragment>
          // A dark hole in chipped plaster with a ragged edge; only darkens, so it suits any light.
          float a = atan(vAt.y, vAt.x), edge = 0.76 + 0.09 * sin(a * 2.0 + vSeed * 5.0) + 0.07 * sin(a * 5.0 + vSeed * 11.0) + 0.05 * sin(a * 11.0 + vSeed * 3.0), r = length(vAt) / edge;
          float hole = 1.0 - smoothstep(0.3, 0.6, r);
          gl_FragColor = vec4(vec3(0.02, 0.018, 0.015) * vAir + vGlow, max(hole * 0.9, 0.38 * (1.0 - smoothstep(0.5, 1.0, r))));
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    }), MAX_CHIPS);
    this.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.frustumCulled = false;
    this.count = 0;
    this.renderOrder = 1; // before the smoke
  }

  /** Below the roofs of the city? */
  under(p: THREE.Vector3): boolean {
    const roof = this.city()?.roofAtPoint(p.x, p.y);
    return roof != null && p.z < roof;
  }

  /** A bullet is about to meet a building, or just has: marks the spot. False if there is none so close. */
  bullet(pos: THREE.Vector3, vel: THREE.Vector3, reach: number, cannon: boolean): boolean {
    const city = this.city();
    if (!city) return false;
    dir.copy(vel).normalize();
    if (this.rays >= RAYS) {
      this.effects.chip(pos, dir);
      return true;
    }
    this.rays++;
    const hit = city.strike(from.copy(pos).addScaledVector(dir, -reach), dir, reach * 2);
    if (!hit) return false;
    this.chip(hit.point, hit.normal, cannon ? 1.2 : 0.65);
    this.effects.chip(hit.point, hit.normal);
    return true;
  }

  private chip(at: THREE.Vector3, normal: THREE.Vector3, size: number): void {
    const i = this.next;
    this.next = (i + 1) % MAX_CHIPS;
    q.setFromUnitVectors(Z, normal).multiply(spin.setFromAxisAngle(Z, Math.random() * Math.PI * 2));
    // The city is drawn a little further than it is (cities.ts), so this wins without being lifted much.
    this.setMatrixAt(i, m.compose(from.copy(at).addScaledVector(normal, 0.08), q, scale.setScalar(size * (0.75 + Math.random() * 0.5))));
    this.count = Math.max(this.count, i + 1);
    this.instanceMatrix.needsUpdate = true;
  }

  /** An explosion on a building: soot `size` metres around, rubble, and fire for `burns` seconds. False if there is no building. */
  blast(pos: THREE.Vector3, vel: THREE.Vector3, size: number, burns: number): boolean {
    this.traffic?.blast(pos, size);
    this.trains?.blast(pos, size);
    if (this.onTown(pos, size, burns)) return true;
    const city = this.city(), under = this.ground(pos.x, pos.y);
    if (!city) {
      // On open ground: a black patch, and the wood round it may catch fire.
      if (under !== null && under > 1 && pos.z < under + size) {
        scorch(pos.x, pos.y, size * 0.62, 0.8);
        if (burns) this.kindle(pos.x, pos.y, size);
      }
      return false;
    }
    const roof = city.roofAtPoint(pos.x, pos.y);
    dir.copy(vel);
    if (dir.lengthSq() < 1) dir.copy(X).setZ(-1);
    dir.normalize();
    // Where it came in; otherwise straight down on the roof.
    const hit = city.strike(from.copy(pos).addScaledVector(dir, -40), dir, 60) ?? (roof === null ? null : city.strike(from.set(pos.x, pos.y, roof + 30), dir.set(0, 0, -1), 60));
    if (!hit) return false;
    if (!(hit.point.z < 4 && this.effects.sea?.isSea(hit.point.x, hit.point.y))) {
      this.harm.add('blast', hit.point.x, hit.point.y);
      if (under === null || hit.point.z >= under + 3) this.harm.add('hit', hit.point.x, hit.point.y);
    }
    city.burn(hit.point, size);
    this.effects.rubble(hit.point, hit.normal, size);
    // Not every small bomb brings a house down.
    if (size >= 16 || (size >= 10 && burns && Math.random() < 0.45)) this.bringDown(city, hit.point, size);
    if (burns) {
      // In a street or a park, the trees; not whole avenues of them.
      if (under !== null && hit.point.z < under + 3) this.kindle(hit.point.x, hit.point.y, size, 0.5);
      this.light(hit.point.addScaledVector(hit.normal, 0.8), size * 0.28, burns);
    }
    return true;
  }

  /** Sets fire to the wood, if there is one. */
  private kindle(x: number, y: number, size: number, limit = 1): void {
    const trees = this.trees();
    if (!trees || this.wild.length >= WILD || this.wild.some((w) => Math.hypot(w.black.x - x, w.black.y - y) < w.radius + 15)) return;
    const near = trees.within(x, y, size + 6);
    if (near.length < 4) return;
    const speed = Math.hypot(this.wind.x, this.wind.y), lean = Math.min(0.55, speed * 0.09), push: [number, number] = speed > 0.1 ? [(this.wind.x / speed) * lean, (this.wind.y / speed) * lean] : [0, 0];
    const far = THREE.MathUtils.lerp(FAR[0], FAR[1], Math.random()) * limit;
    // When the circle, whose middle moves with the wind, gets to each.
    const list = trees.within(x + push[0] * far, y + push[1] * far, far).map(([tx, ty, z, tall]) => {
      const dx = tx - x, dy = ty - y, w = dx * push[0] + dy * push[1], a = 1 - lean * lean;
      return { x: tx, y: ty, z, tall, at: (-w + Math.sqrt(w * w + a * (dx * dx + dy * dy))) / a };
    }).sort((p, q) => p.at - q.at);
    this.wild.push({ from: { x, y }, trees: list, next: 0, burning: [], radius: size * 0.4, far, push, black: scorch(x, y, size * 0.5, 0.92) });
  }
  private wildfires(dt: number): void {
    const town = this.town();
    for (let i = this.wild.length - 1; i >= 0; i--) {
      const w = this.wild[i];
      if (w.radius < w.far && w.next < w.trees.length) w.radius += PACE * dt * (0.6 + 0.8 * Math.random());
      while (w.next < w.trees.length && w.trees[w.next].at < w.radius) {
        const t = w.trees[w.next++];
        w.burning.push({ ...t, left: 7 + Math.random() * 9 });
        // Houses at the edge of the wood.
        const h = town?.houseAt(t.x, t.y) ?? town?.around(t.x, t.y, 9)[0];
        if (town && h && h.hp > 0 && !h.burnt && Math.random() < 0.15 && !this.fires.some((f) => f.house === h)) this.light(new THREE.Vector3(h.x, h.y, (town.roofAt(h.x, h.y) ?? h.ground) + 0.4), 3.2, 28, h, 1);
      }
      // It is black some way behind the flames.
      const black = Math.max(4, w.radius - 1);
      w.black.radius = black / 0.8;
      w.black.x = w.from.x + w.push[0] * black;
      w.black.y = w.from.y + w.push[1] * black;
      // As many flames as there may be, each time others of the trees that burn.
      const n = Math.min(w.burning.length, lite ? 5 : 14), more = w.burning.length / Math.max(1, n);
      for (let k = 0; k < n; k++) {
        const t = w.burning[Math.floor(Math.random() * w.burning.length)];
        this.effects.blaze(from.set(t.x, t.y, t.z + t.tall * (0.25 + 0.6 * Math.random())), THREE.MathUtils.clamp(t.tall * 0.3, 1.4, 4), Math.min(1, t.left / 6), dt * Math.min(1.6, more));
      }
      w.burning = w.burning.filter((t) => (t.left -= dt) > 0);
      if (!w.burning.length && (w.next >= w.trees.length || w.radius >= w.far)) this.wild.splice(i, 1);
    }
  }

  /** Fuel that burns where a wreck lies, for `burns` seconds. `at` is not copied: the fire goes where the wreck slides. Without a size, an airship's gas cell. */
  pyre(at: THREE.Vector3, size: number, burns: number): void {
    if (this.pyres.length >= MAX_PYRES) this.pyres.shift();
    this.pyres.push({ at, size, left: burns, whole: burns });
  }

  private light(at: THREE.Vector3, size: number, burns: number, house?: House, jumps = 0): void {
    this.harm.add('fire', at.x, at.y);
    if (this.fires.length >= MAX_FIRES) this.fires.shift();
    this.fires.push({ at, size, left: burns, whole: burns, house, jumps, next: 5 + Math.random() * 6 });
  }
  /** The same on a house of a town, that may come down whole. */
  private onTown(pos: THREE.Vector3, size: number, burns: number): boolean {
    const house = this.town()?.blast(pos, size);
    if (!house) return false;
    this.harm.add('blast', pos.x, pos.y);
    if (house.hp > 0) this.harm.add('hit', house.x, house.y, 1);
    const top = this.town()!.roofAt(house.x, house.y) ?? house.ground;
    this.effects.rubble(from.set(pos.x, pos.y, Math.max(pos.z, top)), Z, size);
    scorch(pos.x, pos.y, size * 0.75, 0.7);
    if (burns) this.light(new THREE.Vector3(pos.x, pos.y, top + 0.6), size * 0.28, burns, house);
    return true;
  }
  /** Fire goes from house to house, more with the wind; and leaves them black, or brings them down. */
  private spread(f: (typeof this.fires)[number], dt: number): void {
    const town = this.town(), { house } = f;
    if (!town || !house) return;
    if (f.whole - f.left > 7) town.char(house);
    if ((f.next -= dt) > 0 || f.jumps >= JUMPS) return;
    f.next = 5 + Math.random() * 7;
    if (Math.random() < 0.3) this.kindle(house.x, house.y, Math.sqrt(house.size) * 0.5 + 5);
    const burning = new Set(this.fires.map((o) => o.house));
    const to = town.around(house.x, house.y, JUMP + Math.sqrt(house.size) * 0.5).find((o) => o !== house && o.hp > 0 && !o.burnt && !burning.has(o) && Math.random() < 0.3 + 0.05 * dir.set(o.x - house.x, o.y - house.y, 0).normalize().dot(this.wind));
    if (to) this.light(new THREE.Vector3(to.x, to.y, (town.roofAt(to.x, to.y) ?? to.ground) + 0.4), 3.2, 28, to, f.jumps + 1);
  }

  private bringDown(city: Cities, at: THREE.Vector3, size: number): void {
    const roof = city.roofAtPoint(at.x, at.y), ground = this.ground(at.x, at.y);
    if (roof === null || ground === null || roof - ground < LOWEST) return;
    const radius = THREE.MathUtils.clamp(size * 0.7 + 5 + Math.random() * 3, 12, 22);
    if (!city.ruins.collapse(at, radius, roof, ground, this.viewer)) return;
    this.harm.add('down', at.x, at.y);
    city.burn(at.clone().setZ(roof), radius * 0.95);
    this.traffic?.block(at.x, at.y, radius * 0.8);
  }

  step(dt: number): void {
    this.rays = 0;
    const ruins = this.city()?.ruins;
    ruins?.step(dt);
    for (const f of ruins?.falling ?? []) {
      // Dust that rolls out into the streets, and more that rises.
      const at = from.copy(f.at).setZ(f.top - 2), n = dt * (1 - f.down * 0.6);
      if (Math.random() < n * 26) this.effects.puff(at, new THREE.Vector3(0, 0, 3), { size: f.radius * 0.42, grow: f.radius * 0.4, life: 2.6 + Math.random() * 2.4, color: [0.105, 0.09, 0.072], to: [0.15, 0.135, 0.115], alpha: 0.75, drag: 1.1, rise: 0.6 }, f.radius * 0.7, f.radius * 0.35);
      if (Math.random() < n * 40) this.effects.puff(at, new THREE.Vector3(0, 0, 5), { size: 0.5 + Math.random() * 0.9, life: 1.6, color: [0.2, 0.16, 0.13], alpha: 0.95, rise: -9 }, f.radius * 0.6, f.radius * 0.5);
    }
    for (const { house: h, age } of this.town()?.falling ?? []) {
      if (!this.seen.has(h)) {
        // Rubble in the street: it buries the cars that are there, and stops the others.
        this.seen.add(h);
        this.harm.add('down', h.x, h.y, 1);
        const r = Math.min(14, Math.sqrt(h.size) * 0.5 + 2);
        this.traffic?.blast(from.set(h.x, h.y, h.ground), r);
        this.traffic?.block(h.x, h.y, r);
      }
      // Dust: up from the middle, and out along the streets close to the ground.
      const wide = Math.min(16, Math.sqrt(h.size)), at = from.set(h.x, h.y, h.ground + 1.5), n = dt * Math.max(0, 1 - age / 3.2), a = Math.random() * Math.PI * 2, fast = 5 + Math.random() * 9;
      if (Math.random() < n * 55) this.effects.puff(at, new THREE.Vector3(Math.cos(a) * fast, Math.sin(a) * fast, 0.8), { size: wide * 0.28, grow: wide * 0.42, life: 3 + Math.random() * 3, color: [0.17, 0.145, 0.115], to: [0.24, 0.215, 0.18], alpha: 0.9, drag: 0.9, rise: 0.25 }, wide * 0.4, 1);
      if (Math.random() < n * 40) this.effects.puff(at, new THREE.Vector3(0, 0, 4), { size: wide * 0.4, grow: wide * 0.45, life: 3 + Math.random() * 2.5, color: [0.13, 0.11, 0.085], to: [0.22, 0.195, 0.16], alpha: 0.92, drag: 0.9, rise: 0.7 }, wide * 0.35, 2);
      if (age < 1.6 && Math.random() < n * 45) this.effects.puff(at.setZ(h.ground + h.tall * 0.7), new THREE.Vector3(Math.cos(a) * 5, Math.sin(a) * 5, 3), { size: 0.35 + Math.random() * 0.6, life: 1.7, color: [0.22, 0.17, 0.13], alpha: 0.95, rise: -9 }, wide * 0.5, 2);
    }
    this.wildfires(dt);
    showScorches();
    this.pyres = this.pyres.filter((f) => (f.left -= dt) > 0);
    // Full for most of the time, then lower and lower.
    for (const f of this.pyres) {
      const k = Math.min(1, (f.left / f.whole) * 1.8);
      if (f.size) this.effects.blaze(f.at, f.size * (0.45 + 0.55 * k), k, dt);
      else this.effects.inferno(f.at, STILL, k, dt * 1.4);
    }
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      this.spread(f, dt);
      if ((f.left -= dt) <= 0) {
        this.fires.splice(i, 1);
        // What has burnt for long gives way.
        if (f.house && f.house.hp > 0 && Math.random() < 0.3) this.town()?.collapse(f.house, f.at);
      } else {
        if (f.house) f.at.z = Math.min(f.at.z, (this.town()?.roofAt(f.house.x, f.house.y) ?? f.at.z) + 0.6);
        this.effects.blaze(f.at, f.size, f.left / f.whole, dt);
      }
    }
  }

  /** A new game: the city as it was. */
  reset(): void {
    this.next = this.count = 0;
    this.fires.length = this.pyres.length = this.wild.length = 0;
    this.seen = new WeakSet();
    this.harm.clear();
    clearScorches();
    this.traffic?.mend();
    this.trains?.mend();
    this.city()?.clearBurns();
    this.town()?.mend();
  }
}
