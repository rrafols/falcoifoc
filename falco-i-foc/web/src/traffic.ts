// What moves without taking part: vehicles of the thirties on every road and street (src/cars/roads.ts), boats off the port
// of Barcelona, and the beams of its two lighthouses.
import * as THREE from 'three';
import { VEIL_GLSL, veilUniforms } from './clouds';
import { CarLamps, LAMP_GLSL } from './cars/lamps';
import { CarPool, LONG, MODELS } from './cars/pool';
import { AVENUE, free, type Height, LANE, level, MOTORWAY, readRoads, type Road, STREET } from './cars/roads';
import { lite } from './device';
import type { Effects } from './effects';
import type { Sea } from './sea';
import { ATMOSPHERE_GLSL, uAtm } from './sky';
import { toUTM } from './geo';

const CELL = 400; // m, squares to look for roads in
/** Cars that there is a thought for at once, and how far from the camera there are any (m): by night their lamps are seen from farther. */
const MOST = lite ? 1200 : 5500;
/** Wrecks at once, and how many of them burn. */
const WRECKS = lite ? 12 : 48, BURNING = lite ? 3 : 9;
const REACH = { day: lite ? 1200 : 2200, night: lite ? 2200 : 4200 };
/** By kind of road (country, street, avenue, motorway): metres of road per car with a lane each way in the middle of a town, and speed (m/s). */
const KINDS = [{ apart: 260, speed: 14 }, { apart: 62, speed: 8 }, { apart: 26, speed: 11.5 }, { apart: 60, speed: 18 }];
/** Towns: the middle, how far they reach from it (m), and how much traffic there is. Elsewhere it is all country. */
const TOWNS: Record<string, { at: LatLon; reach: number; busy: number }> = {
  barcelona: { at: [41.3895, 2.168], reach: 4200, busy: 1 },
  tarragona: { at: [41.1165, 1.2515], reach: 1700, busy: 0.6 },
  girona: { at: [41.981, 2.8215], reach: 1700, busy: 0.6 },
};
/** Of every hundred or so, how many are of each kind: in avenues, streets, by factories and docks, on main roads out of town, and on country roads. */
const MIX: Record<string, [avenue: number, street: number, works: number, main: number, country: number]> = {
  taxi: [27, 14, 3, 5, 0], forda: [19, 24, 12, 22, 24], bus: [9, 0.6, 3, 8, 5], van: [9, 17, 22, 12, 16], topolino: [8, 14, 4, 9, 6],
  traction: [9, 10, 3, 14, 8], hispano: [4, 2, 0.3, 5, 1.5], zis5: [5, 5, 46, 19, 27], sidecar: [9, 11, 8, 8, 13],
};
const SHARES = MODELS.map((id) => MIX[id]);
/** Late in the evening there are taxis, and hardly any deliveries. */
const AT_NIGHT = MODELS.map((id) => ({ taxi: 2, hispano: 1.6, bus: 0.7, van: 0.25, zis5: 0.6 })[id] ?? 0.8);
/** How fast each goes, compared with the others. */
const PACE = MODELS.map((id) => ({ zis5: 0.78, bus: 0.8, van: 0.9, topolino: 0.92, traction: 1.12, hispano: 1.15, sidecar: 1.1 })[id] ?? 1);
const typeOf = (r: Road) => (r.works ? 2 : r.kind === AVENUE ? 0 : r.kind === STREET ? 1 : r.kind === MOTORWAY ? 3 : 4);

interface Car {
  road: Road | null;
  model: number;
  paint: number;
  dust: number;
  /** 1 as the road is drawn, -1 against it. */
  way: number;
  lane: number;
  /** Where its front axle is, m along the road; the point after it; and the way it is taking there. */
  at: number;
  part: number;
  next: Road | null;
  nextWay: number;
  /** 1 straight on, -1 back. */
  turn: number;
  speed: number;
  pace: number;
  /** From its lane to where it still is after a turn (m). */
  ox: number;
  oy: number;
  /** Rear axle: it follows the front one. */
  rx: number;
  ry: number;
  fresh: boolean;
  /** Seconds it has been standing. */
  stood: number;
  /** Seconds since it was last moved: those far away or out of sight, not in every picture. */
  late: number;
  /** Where it is drawn: its middle, the way it faces and how much it climbs. */
  x: number;
  y: number;
  z: number;
  fx: number;
  fy: number;
  up: number;
}

/** A car that an explosion has thrown over. */
interface Wreck {
  model: number;
  paint: number;
  x: number;
  y: number;
  z: number;
  fx: number;
  fy: number;
  up: number;
  vx: number;
  vy: number;
  vz: number;
  /** How it lies, how it will, and how fast it turns about the vertical. */
  roll: number;
  to: number;
  turn: number;
  /** Seconds that it still burns; whether it lies still. */
  fire: number;
  still: boolean;
}

/** Points with a direction, seen as two lamps: white or yellow from the front, red from behind. */
class Lamps extends THREE.Points {
  readonly at: THREE.BufferAttribute;
  readonly heading: THREE.BufferAttribute;
  readonly paint: THREE.BufferAttribute;
  constructor(count: number, size: number, floor: number) {
    const geometry = new THREE.BufferGeometry();
    super(geometry, new THREE.ShaderMaterial({
      uniforms: { ...veilUniforms, uAtm, uScale: { value: 1 }, uReach: { value: 1e6 } },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        ${ATMOSPHERE_GLSL}
        ${VEIL_GLSL}
        attribute vec2 heading; attribute vec3 paint; uniform float uScale, uReach;
        varying mediump vec3 vColor;
        void main() {
          vec3 air, glow;
          atmAir(cameraPosition, position, air, glow);
          vec3 to = cameraPosition - position;
          float far = length(to), ahead = dot(heading, to.xy) / far;
          // Without a direction, the same from everywhere.
          vec3 c = dot(heading, heading) < 0.1 ? paint : paint * (0.15 + 2.2 * smoothstep(0.0, 0.7, ahead)) + vec3(2.4, 0.12, 0.06) * smoothstep(0.05, -0.4, ahead);
          // A little nearer than they are, or the uneven streets of the 3D city would cover them.
          vec4 mvPosition = viewMatrix * vec4(position + to * min(0.5, 6.0 / far), 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float px = ${size.toFixed(1)} * uScale / max(-mvPosition.z, 0.1);
          gl_PointSize = clamp(px, 2.0, 30.0);
          vColor = c * air * smoothstep(0.7, 0.4, DAYLIGHT) * max(${floor.toFixed(2)}, pow(min(1.0, px / 2.0), 0.8)) * smoothstep(uReach, uReach * 0.75, far) * cloudVeil(gl_Position, far);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: LAMP_GLSL,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    const add = (name: string, n: number) => {
      const a = new THREE.BufferAttribute(new Float32Array(count * n), n).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute(name, a);
      return a;
    };
    this.at = add('position', 3);
    this.heading = add('heading', 2);
    this.paint = add('paint', 3);
    geometry.setDrawRange(0, 0);
    this.frustumCulled = false;
    this.renderOrder = 4;
  }
}

// ---------- Boats and lighthouses ----------
type LatLon = [lat: number, lon: number];
/** Courses at sea off Barcelona, back and forth. */
const COURSES: { line: LatLon[]; speed: number; size: number }[] = [
  { line: [[41.3195, 2.176], [41.314, 2.19], [41.318, 2.225], [41.345, 2.27]], speed: 7, size: 60 },
  { line: [[41.351, 2.187], [41.348, 2.2], [41.36, 2.225], [41.385, 2.25]], speed: 5, size: 22 },
  { line: [[41.372, 2.2035], [41.366, 2.213], [41.38, 2.232], [41.394, 2.236]], speed: 3, size: 12 },
  { line: [[41.382, 2.206], [41.376, 2.222], [41.362, 2.23], [41.351, 2.215]], speed: 3, size: 12 },
  { line: [[41.336, 2.21], [41.35, 2.24], [41.368, 2.26]], speed: 9, size: 90 },
  { line: [[41.355, 2.206], [41.365, 2.22], [41.372, 2.243]], speed: 4, size: 14 },
];
/** Light over the sea (m), seconds per turn, where its beams are (turns), and the bearings it is seen in, from the lists of lights. */
const LIGHTHOUSES: { at: LatLon; high: number; turn: number; beams: number[]; from: number; to: number }[] = [
  { at: [41.3609689, 2.1660227], high: 108, turn: 15, beams: [0, 3.7 / 15], from: 60.5, to: 246.6 },
  { at: [41.3250599, 2.1522632], high: 32, turn: 5, beams: [0], from: 60, to: 210 },
];
const BEAM = 2600; // m
const LAMPS_PER_BOAT = 7;

const hull = new THREE.MeshLambertMaterial({ color: 0x4a5056 });
/** A simple hull, bow towards +x, 1 m long. */
function boat(): THREE.Mesh {
  const s = new THREE.Shape();
  s.moveTo(-0.5, -0.09);
  s.lineTo(0.2, -0.1);
  s.quadraticCurveTo(0.42, -0.07, 0.5, 0);
  s.quadraticCurveTo(0.42, 0.07, 0.2, 0.1);
  s.lineTo(-0.5, 0.09);
  return new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 0.1, bevelEnabled: false }).translate(0, 0, -0.02), hull);
}

class Coast extends THREE.Group {
  private boats: { line: THREE.Vector2[]; at: number[]; speed: number; size: number; phase: number; mesh: THREE.Mesh }[];
  private lamps = new Lamps(COURSES.length * LAMPS_PER_BOAT + LIGHTHOUSES.length, 5, 0.5);
  /** The flash of a lighthouse when its beam goes by. */
  private glare = new Lamps(LIGHTHOUSES.length, 45, 0.7);
  private glass = new THREE.ShaderMaterial({
    uniforms: { uAtm },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vN, vV; varying float vAlong;
      void main() {
        vAlong = position.x / ${BEAM.toFixed(1)};
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalMatrix * vec3(0.0, normalize(position.yz + vec2(1e-5))); vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform vec4 uAtm[8];
      varying vec3 vN, vV; varying float vAlong;
      void main() {
        #include <logdepthbuf_fragment>
        float middle = abs(dot(normalize(vN), normalize(vV)));
        float a = 0.12 * middle * middle * pow(1.0 - vAlong, 1.5) * smoothstep(20.0, 160.0, length(vV)) * smoothstep(0.7, 0.4, uAtm[4].x);
        gl_FragColor = vec4(1.0, 0.94, 0.8, a);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  private cone = new THREE.CylinderGeometry(BEAM * 0.01, 0.8, BEAM, 24, 16, true).translate(0, BEAM / 2, 0).rotateZ(-Math.PI / 2 + 0.012); // its lower edge doesn't touch the sea
  private towers: { at: THREE.Vector3; spec: (typeof LIGHTHOUSES)[number]; beams: THREE.Mesh[] }[];
  private time = 0;

  constructor(origin: [number, number], private sea: Sea) {
    super();
    const here = ([lat, lon]: LatLon) => {
      const [e, n] = toUTM(lat, lon);
      return new THREE.Vector2(e - origin[0], n - origin[1]);
    };
    this.add(this.lamps, this.glare);
    this.glare.geometry.setDrawRange(0, LIGHTHOUSES.length);
    this.boats = COURSES.map(({ line, speed, size }, i) => {
      const points = line.map(here), at = [0];
      for (let k = 1; k < points.length; k++) at.push(at[k - 1] + points[k].distanceTo(points[k - 1]));
      const mesh = boat();
      mesh.scale.setScalar(size);
      this.add(mesh);
      return { line: points, at, speed, size, phase: i * 777, mesh };
    });
    this.towers = LIGHTHOUSES.map((spec) => {
      const p = here(spec.at), at = new THREE.Vector3(p.x, p.y, spec.high);
      const beams = spec.beams.map(() => {
        const m = new THREE.Mesh(this.cone, this.glass);
        m.position.copy(at);
        m.frustumCulled = false;
        m.renderOrder = 7;
        this.add(m);
        return m;
      });
      return { at, spec, beams };
    });
  }

  update(dt: number, camera: THREE.Camera, scale: number): void {
    this.time += dt;
    for (const l of [this.lamps, this.glare]) (l.material as THREE.ShaderMaterial).uniforms.uScale.value = scale;
    let n = 0;
    const lamp = (x: number, y: number, z: number, r: number, g: number, b: number) => {
      this.lamps.at.setXYZ(n, x, y, z);
      this.lamps.paint.setXYZ(n++, r, g, b);
    };
    this.boats.forEach((b, i0) => {
      const long = b.at[b.at.length - 1], gone = (this.time * b.speed + b.phase) % (2 * long), back = gone > long, d = back ? 2 * long - gone : gone;
      let i = 1;
      while (i < b.at.length - 1 && b.at[i] < d) i++;
      const p = b.line[i - 1], q = b.line[i], k = (d - b.at[i - 1]) / (b.at[i] - b.at[i - 1]), l = q.distanceTo(p) * (back ? -1 : 1);
      const x = p.x + (q.x - p.x) * k, y = p.y + (q.y - p.y) * k, fx = (q.x - p.x) / l, fy = (q.y - p.y) / l, s = b.size;
      b.mesh.position.set(x, y, 0.3);
      b.mesh.rotation.z = Math.atan2(fy, fx);
      const on = (along: number, left: number, up: number, c: [number, number, number]) => lamp(x + (fx * along - fy * left) * s, y + (fy * along + fx * left) * s, up * s + 1, ...c);
      on(0.2, 0, 0.3, [1, 0.95, 0.85]); // masthead
      on(0.05, 0.11, 0.14, [0.9, 0.06, 0.04]); // port
      on(0.05, -0.11, 0.14, [0.05, 0.8, 0.25]); // starboard
      on(-0.5, 0, 0.12, [0.8, 0.75, 0.65]); // stern
      for (const a of [-0.35, -0.2, -0.05]) on(a, 0, 0.13, s > 30 ? [1, 0.75, 0.42] : [0.25, 0.19, 0.1]); // on deck
      this.sea.wake(i0, x, y, fx, fy, s, b.speed);
    });
    this.towers.forEach(({ at, spec, beams }, tower) => {
      let flash = 0;
      beams.forEach((m, i) => {
        // Bearings go clockwise from north; towards the land the lantern is covered.
        const bearing = (360 * (this.time / spec.turn - spec.beams[i])) % 360, turned = (bearing + 360) % 360, a = ((90 - turned) * Math.PI) / 180;
        m.visible = turned > spec.from && turned < spec.to;
        m.rotation.z = a;
        if (!m.visible) return;
        const to = Math.atan2(camera.position.y - at.y, camera.position.x - at.x), off = Math.atan2(Math.sin(to - a), Math.cos(to - a));
        flash += Math.exp(-((off / 0.05) ** 2));
      });
      lamp(at.x, at.y, at.z, 0.4, 0.38, 0.33);
      this.glare.at.setXYZ(tower, at.x, at.y, at.z);
      this.glare.paint.setXYZ(tower, flash * 1.5, flash * 1.4, flash * 1.2);
    });
    for (const a of [this.lamps.at, this.lamps.paint, this.glare.at, this.glare.paint]) a.needsUpdate = true;
    this.lamps.geometry.setDrawRange(0, n);
  }

  dispose(): void {
    for (const b of this.boats) b.mesh.geometry.dispose();
    for (const l of [this.lamps, this.glare]) {
      l.geometry.dispose();
      (l.material as THREE.Material).dispose();
    }
    this.cone.dispose();
    this.glass.dispose();
  }
}

// ---------- Cars ----------
export class Traffic extends THREE.Group {
  /** How much of it, 0..1: less on slow devices (output.ts). */
  share = 1;
  readonly pool = new CarPool();
  private lamps = new CarLamps(MOST, this.pool.spots);
  private cars: Car[] = [];
  private cells = new Map<string, { road: Road; from: number; long: number; cars: number }[]>();
  /** Roads by the point where they start or end. */
  private joins = new Map<number, Road[]>();
  /** Pieces of road near the camera, and the cars there are for them, added up. */
  private near: { road: Road; from: number; long: number; cars: number }[] = [];
  private sums: number[] = [];
  private around = '';
  private wanted = 0;
  private time = 0;
  private frame = 0;
  private place: string | null = null;
  private coast: Coast | null = null;
  private camera = new THREE.Vector3();
  private ahead = new THREE.Vector3();
  private reach = REACH.day;
  private night = false;
  private wrecks: Wreck[] = [];
  private shut = new Set<Road>();
  /** For the smoke of wrecks. */
  effects: Effects | null = null;
  /** Of the houses of a town, that the ground knows nothing of. */
  roofAt: (x: number, y: number) => number | null = () => null;

  constructor(private pixelHeight: () => number, private sea: Sea) {
    super();
    this.add(this.lamps, this.pool);
  }

  /** Another place, or one without cars. */
  open(place: string | null, origin: [number, number]): void {
    this.place = place;
    this.cells.clear();
    this.joins.clear();
    this.near = [];
    this.sums = [];
    this.around = '';
    this.wanted = 0;
    this.cars = [];
    this.mend();
    this.coast?.removeFromParent();
    this.coast?.dispose();
    this.coast = null;
    if (!place) return;
    if (place === 'barcelona') this.add((this.coast = new Coast(origin, this.sea)));
    this.pool.start();
    void this.load(place, origin).catch((err) => console.warn('traffic unavailable', err));
  }

  private async load(place: string, origin: [number, number]): Promise<void> {
    const res = await fetch(`${import.meta.env.BASE_URL}roads/${place}.bin`);
    if (!res.ok) throw new Error(`roads: ${res.status}`);
    const file = await res.arrayBuffer();
    if (this.place !== place) return;
    const town = TOWNS[place], { roads, joins } = readRoads(file, origin, !!town), [e, n] = town ? toUTM(...town.at) : origin;
    this.joins = joins;
    for (const road of roads) {
      const { apart } = KINDS[road.kind];
      for (let i = 1; i < road.x.length; i++) {
        const long = road.at[i] - road.at[i - 1], x = (road.x[i] + road.x[i - 1]) / 2, y = (road.y[i] + road.y[i - 1]) / 2;
        // Busier towards the middle of a town; villages are quiet.
        const busy = town ? town.busy * (0.22 + 0.78 * Math.exp(-(((x + origin[0] - e) ** 2 + (y + origin[1] - n) ** 2) / town.reach ** 2))) : road.kind === STREET ? 0.3 : 1;
        const cars = (long / apart) * busy * (road.oneway ? 0.5 : 1) * (0.6 + 0.4 * road.lanes) * (road.works ? 0.7 : 1);
        // A long straight is in several squares.
        const parts = Math.ceil(long / CELL);
        for (let k = 0; k < parts; k++) {
          const f = (k + 0.5) / parts, cell = `${Math.floor((road.x[i - 1] + (road.x[i] - road.x[i - 1]) * f) / CELL)} ${Math.floor((road.y[i - 1] + (road.y[i] - road.y[i - 1]) * f) / CELL)}`;
          if (!this.cells.has(cell)) this.cells.set(cell, []);
          this.cells.get(cell)!.push({ road, from: road.at[i - 1] + (k * long) / parts, long: long / parts, cars: cars / parts });
        }
      }
    }
  }

  /** The roads that come within `r` metres of a place, more or less. */
  roadsNear(x: number, y: number, r: number): Road[] {
    const some = new Set<Road>(), far = r + CELL * 0.71, k = Math.ceil(r / CELL), cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
    for (let i = cx - k; i <= cx + k; i++) for (let j = cy - k; j <= cy + k; j++) {
      if (Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - y) > far) continue;
      for (const { road } of this.cells.get(`${i} ${j}`) ?? []) some.add(road);
    }
    return [...some].filter((q) => q.x.some((_, i) => Math.hypot(q.x[i] - x, q.y[i] - y) < r + 60));
  }
  /** An explosion this big (m): cars near it are thrown over, some of them burn, and nobody drives through what is left. */
  blast(at: THREE.Vector3, size: number): void {
    const reach = size * 0.55 + 1.5;
    for (const c of [...this.cars]) {
      const dx = c.x - at.x, dy = c.y - at.y, d = Math.hypot(dx, dy);
      if (!c.road || d > reach || Number.isNaN(c.z) || Math.abs(c.z - at.z) > size) continue;
      const hard = 1 - d / (reach * 1.3), out = 3 + 8 * hard, n = Math.max(d, 0.5), side = dx * -c.fy + dy * c.fx > 0 ? -1 : 1;
      if (this.wrecks.length >= WRECKS) this.wrecks.shift();
      const w: Wreck = {
        model: c.model, paint: c.paint, x: c.x, y: c.y, z: c.z, fx: c.fx, fy: c.fy, up: c.up, vx: (dx / n) * out + c.fx * c.speed * 0.6, vy: (dy / n) * out + c.fy * c.speed * 0.6, vz: 3 + 6 * hard * Math.random(),
        roll: 0, to: side * (hard > 0.3 ? [0, Math.PI / 2, Math.PI, Math.PI, Math.PI * 1.5][Math.floor(Math.random() * 5)] : 0), turn: (Math.random() - 0.5) * 5 * hard, still: false,
        fire: Math.random() < 0.6 && this.wrecks.filter((o) => o.fire > 0).length < BURNING ? 18 + Math.random() * 20 : 0,
      };
      this.wrecks.push(w);
      this.leave(c);
      this.cars.splice(this.cars.indexOf(c), 1);
      if (w.fire) this.effects?.explosion(new THREE.Vector3(w.x, w.y, w.z + 1), 3, false);
    }
  }
  /** Nobody gets through here any more: rubble or wrecks `r` metres around. */
  block(x: number, y: number, r: number): void {
    const roads = new Set<Road>(), i = Math.floor(x / CELL), j = Math.floor(y / CELL);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const { road } of this.cells.get(`${i + a} ${j + b}`) ?? []) roads.add(road);
    for (const road of roads) {
      if (road.bridge) continue;
      let near = r + 1.5, at = -1;
      for (let p = 1; p < road.x.length; p++) {
        const ex = road.x[p] - road.x[p - 1], ey = road.y[p] - road.y[p - 1], l = Math.hypot(ex, ey) || 1, k = Math.min(1, Math.max(0, ((x - road.x[p - 1]) * ex + (y - road.y[p - 1]) * ey) / (l * l)));
        const d = Math.hypot(road.x[p - 1] + ex * k - x, road.y[p - 1] + ey * k - y);
        if (d < near) [near, at] = [d, road.at[p - 1] + l * k];
      }
      if (at < 0) continue;
      (road.shut ??= []).push(at);
      this.shut.add(road);
    }
  }
  /** As before the battle. */
  mend(): void {
    this.wrecks.length = 0;
    for (const r of this.shut) delete r.shut;
    this.shut.clear();
  }
  private tumble(w: Wreck, dt: number, floor: (x: number, y: number) => number | null): void {
    if (!w.still) {
      w.vz -= 9.8 * dt;
      const nx = w.x + w.vx * dt, ny = w.y + w.vy * dt, top = Math.max(floor(nx, ny) ?? -1e3, this.roofAt(nx, ny) ?? -1e3);
      if (top > w.z + 1.5) {
        // Against a wall.
        w.vx *= -0.3;
        w.vy *= -0.3;
      } else {
        w.x = nx;
        w.y = ny;
      }
      w.z += w.vz * dt;
      w.roll += (w.to - w.roll) * (1 - Math.exp(-dt * 4.5));
      const a = w.turn * dt, c = Math.cos(a), s = Math.sin(a), g = floor(w.x, w.y);
      [w.fx, w.fy] = [w.fx * c - w.fy * s, w.fx * s + w.fy * c];
      if (g !== null && w.z <= g) {
        w.z = g;
        // It slides on, slower and slower.
        const rub = Math.exp(-dt * 3.5);
        w.vz = w.vz < -3 ? -w.vz * 0.25 : 0;
        w.vx *= rub;
        w.vy *= rub;
        w.turn *= rub;
        if (Math.hypot(w.vx, w.vy) < 0.25 && Math.abs(w.to - w.roll) < 0.03) {
          w.still = true;
          this.block(w.x, w.y, 2.5);
        }
      }
    }
    if (w.fire > 0) {
      w.fire -= dt;
      const { effects } = this;
      if (effects) effects.blaze(this.ahead2.set(w.x, w.y, w.z + 1), 1.7, Math.min(1, w.fire / 12), dt * 0.7);
    }
  }
  private ahead2 = new THREE.Vector3();

  /** Looks for the roads within reach. */
  private survey(x: number, y: number): void {
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL), key = `${cx} ${cy} ${this.reach} ${this.cells.size}`;
    if (key === this.around) return;
    this.around = key;
    this.near = [];
    this.sums = [];
    let sum = 0;
    const r = Math.ceil(this.reach / CELL);
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.hypot(i, j) * CELL > this.reach) continue;
      for (const piece of this.cells.get(`${cx + i} ${cy + j}`) ?? []) {
        this.near.push(piece);
        this.sums.push((sum += piece.cars));
      }
    }
    // By night there is less traffic, but it is seen from farther.
    this.wanted = Math.min(MOST, Math.round(sum * (this.night ? 0.45 : 1)));
  }

  private leave(c: Car): void {
    const there = c.road && (c.road.cars as Car[]);
    if (there) there.splice(there.indexOf(c), 1);
    c.road = null;
  }
  private enter(c: Car, road: Road, way: number, at: number): void {
    this.leave(c);
    c.road = road;
    c.way = way;
    c.at = at;
    c.part = 1;
    road.cars.push(c);
    this.plan(c);
    // To the outside before turning right, and never in a lane that isn't there.
    c.lane = Math.min(c.lane, road.lanes - 1);
  }
  /** Which road it takes at the end of this one. */
  private plan(c: Car): void {
    const r = c.road!, last = r.x.length - 1, end = r.ends[c.way > 0 ? 1 : 0], p = c.way > 0 ? last : 1, long = (r.at[p] - r.at[p - 1] || 1) * c.way;
    const fx = (r.x[p] - r.x[p - 1]) / long, fy = (r.y[p] - r.y[p - 1]) / long;
    let sum = 0;
    c.next = null;
    for (const o of this.joins.get(end) ?? []) for (const way of o.oneway ? [1] : [1, -1]) {
      if (o === r || o.ends[way > 0 ? 0 : 1] !== end) continue;
      const q = way > 0 ? 1 : o.x.length - 1, l = (o.at[q] - o.at[q - 1] || 1) * way, turn = (fx * (o.x[q] - o.x[q - 1]) + fy * (o.y[q] - o.y[q - 1])) / l;
      const weight = (0.3 + SHARES[c.model][typeOf(o)]) * (turn > 0.7 ? 5 : turn > -0.4 ? 1 : 0.02);
      if (Math.random() * (sum += weight) < weight) {
        c.next = o;
        c.nextWay = way;
        c.turn = turn;
      }
    }
    if (c.next || r.oneway) return;
    c.next = r;
    c.nextWay = -c.way;
    c.turn = -1;
  }

  /** Puts a car somewhere on the roads within reach; out of sight, if `hidden`. */
  private settle(c: Car, hidden: boolean): boolean {
    if (!this.near.length) return false;
    this.leave(c);
    for (let attempt = 0; attempt < 6; attempt++) {
      const goal = Math.random() * this.sums[this.sums.length - 1];
      let a = 0, b = this.sums.length - 1;
      while (a < b) {
        const m = (a + b) >> 1;
        if (this.sums[m] < goal) a = m + 1;
        else b = m;
      }
      const { road, from, long } = this.near[a], at = from + Math.random() * long, p = Math.max(1, road.at.findIndex((v) => v >= at));
      const dx = road.x[p] - this.camera.x, dy = road.y[p] - this.camera.y;
      if (hidden && Math.hypot(dx, dy) < 0.7 * this.reach && dx * this.ahead.x + dy * this.ahead.y > 0) continue;
      const way = road.oneway || Math.random() < 0.5 ? 1 : -1, lane = Math.floor(Math.random() * road.lanes);
      if ((road.cars as Car[]).some((o) => o.way === way && o.lane === lane && Math.abs(o.at - at) < 12)) continue;
      // What there is depends on the road and the hour.
      const type = typeOf(road), much = (i: number) => SHARES[i][type] * (this.night ? AT_NIGHT[i] : 1);
      let pick = Math.random() * SHARES.reduce((s, _, i) => s + much(i), 0), model = 0;
      while (model < SHARES.length - 1 && (pick -= much(model)) > 0) model++;
      c.model = model;
      c.paint = Math.floor(Math.random() * CarPool.paints(model));
      c.dust = Math.min(0.75, 0.08 + Math.random() ** 2 * 0.4 + (type === 4 ? 0.2 : type === 2 ? 0.15 : 0));
      c.pace = PACE[model] * (0.85 + Math.random() * 0.3);
      c.speed = KINDS[road.kind].speed * c.pace * 0.7;
      c.lane = lane;
      c.ox = c.oy = c.stood = 0;
      c.fresh = true;
      c.z = NaN;
      c.late = 0;
      this.enter(c, road, way, at);
      return true;
    }
    return false;
  }

  /** How far the car ahead is: on this road or, near its end, on the next one. */
  private gap(c: Car): number {
    const r = c.road!, s = c.way > 0 ? c.at : r.long - c.at;
    let gap = Infinity;
    for (const o of c.stood > 40 && !r.shut ? [] : r.cars as Car[]) {
      if (o === c || o.way !== c.way || o.lane !== c.lane) continue;
      const d = (o.way > 0 ? o.at : r.long - o.at) - s;
      if (d > 0 || (d === 0 && o.model < c.model)) gap = Math.min(gap, d - (LONG[o.model] + LONG[c.model]) / 2 - 1.6);
    }
    for (const at of r.shut ?? []) {
      const d = (c.way > 0 ? at : r.long - at) - s;
      if (d > 0) gap = Math.min(gap, Math.max(0, d - LONG[c.model] / 2 - 5));
    }
    const left = r.long - s;
    if (gap < Infinity || left > 40 || !c.next || c.next === r) return gap;
    const lane = Math.min(c.lane, c.next.lanes - 1);
    // Not into a street that is shut near its beginning: it waits at the corner.
    for (const at of c.next.shut ?? []) {
      const d = c.nextWay > 0 ? at : c.next.long - at;
      if (d < 14) gap = Math.min(gap, Math.max(0, left + d - 14));
    }
    for (const o of c.stood > 40 ? [] : c.next.cars as Car[]) {
      if (o.way !== c.nextWay || o.lane !== lane) continue;
      gap = Math.min(gap, left + (o.way > 0 ? o.at : c.next.long - o.at) - (LONG[o.model] + LONG[c.model]) / 2 - 1.6);
    }
    return gap;
  }

  /** `heightAt` gives the ground, and `mesh` the 3D city from above, where it is loaded. */
  update(dt: number, camera: THREE.PerspectiveCamera, heightAt: Height, mesh: Height | null): void {
    this.visible = this.place !== null;
    if (!this.visible) return;
    const scale = this.pixelHeight() / (2 * Math.tan((30 * Math.PI) / 180)), { lamps, cars } = this, eye = this.camera.copy(camera.position);
    camera.getWorldDirection(this.ahead);
    this.night = uAtm.value[16] < 0.7;
    this.reach = this.night ? REACH.night : REACH.day;
    lamps.begin(camera, this.pixelHeight(), this.reach);
    this.coast?.update(dt, camera, scale);
    lamps.visible = this.night;
    if (!this.cells.size) return;
    this.survey(eye.x, eye.y);
    this.time += dt;
    // Those left behind go somewhere else. When they are most of them, the camera has jumped: anywhere will do.
    const lost: Car[] = [];
    for (const c of cars) if (!c.road || Math.hypot(c.rx - eye.x, c.ry - eye.y) > this.reach + CELL) lost.push(c);
    const total = Math.round(this.wanted * this.share), jump = cars.length - lost.length < total * 0.5;
    for (const c of lost) if (cars.length > total || !this.settle(c, !jump)) {
      this.leave(c);
      cars.splice(cars.indexOf(c), 1);
    }
    for (let k = jump ? MOST : 12; k > 0 && cars.length < total; k--) {
      const c: Car = { road: null, model: 0, paint: 0, dust: 0, way: 1, lane: 0, at: 0, part: 1, next: null, nextWay: 1, turn: 1, speed: 0, pace: 1, ox: 0, oy: 0, rx: 0, ry: 0, fresh: true, stood: 0, late: 0, x: 0, y: 0, z: NaN, fx: 1, fy: 0, up: 0 };
      if (this.settle(c, !jump)) cars.push(c);
    }
    // Too many (another hour, or a slower device): those out of sight first.
    for (let k = 40; k > 0 && cars.length > total * 1.02 + 5; k--) {
      const i = Math.floor(Math.random() * cars.length), c = cars[i];
      if ((c.rx - eye.x) * this.ahead.x + (c.ry - eye.y) * this.ahead.y > 0 && Math.hypot(c.rx - eye.x, c.ry - eye.y) < this.reach * 0.6) continue;
      this.leave(c);
      cars.splice(i, 1);
    }

    const began = performance.now();
    let i = 0, busy = false;
    this.frame++;
    this.pool.begin(camera, this.night);
    for (const c of cars) {
      c.late += dt;
      const away = Math.hypot(c.x - eye.x, c.y - eye.y), often = c.fresh || Number.isNaN(c.z) || (away < 700 && (away < 60 || (c.x - eye.x) * this.ahead.x + (c.y - eye.y) * this.ahead.y > 0));
      if (often || (i++ + this.frame) % 5 === 0) this.move(c, eye, heightAt, mesh, () => (busy ||= performance.now() - began > (jump ? 12 : 2.5)));
      if (!c.road || Number.isNaN(c.z)) continue;
      const far = Math.hypot(c.x - eye.x, c.y - eye.y, c.z - eye.z);
      this.pool.put(c.model, c.paint, c.dust, c.x, c.y, c.z, c.fx, c.fy, c.up, Math.min(1, Math.max(0, (this.reach - far) / (this.reach * 0.12))), far);
      if (this.night) lamps.put(c.x - eye.x, c.y - eye.y, c.z - eye.z, c.fx, c.fy, c.up, c.model);
    }
    const floor = (x: number, y: number) => mesh?.(x, y) ?? heightAt(x, y);
    for (const w of this.wrecks) {
      this.tumble(w, dt, floor);
      const far = Math.hypot(w.x - eye.x, w.y - eye.y, w.z - eye.z), lift = 0.75 * (1 - Math.cos(w.roll)) + 0.75 * Math.abs(Math.sin(w.roll));
      this.pool.put(w.model, w.paint, 0.5, w.x, w.y, w.z + lift, w.fx, w.fy, w.up, Math.min(1, Math.max(0, (this.reach - far) / (this.reach * 0.12))), far, false, false, w.roll, w.fire > 0 || w.to !== 0);
    }
    this.pool.end();
    if (this.night) lamps.end();
  }

  /** Moves a car, and finds out how high it is. */
  private move(c: Car, eye: THREE.Vector3, heightAt: Height, mesh: Height | null, spent: () => boolean): void {
    if (c.late > 0) this.drive(c, Math.min(c.late, 0.25));
    c.late = 0;
    const r = c.road;
    if (!r) return;
    while (c.part < r.at.length - 1 && r.at[c.part] < c.at) c.part++;
    while (c.part > 1 && r.at[c.part - 1] > c.at) c.part--;
    const p = c.part, long = Math.max(r.at[p] - r.at[p - 1], 0.01), k = (c.at - r.at[p - 1]) / long;
    const tx = ((r.x[p] - r.x[p - 1]) / long) * c.way, ty = ((r.y[p] - r.y[p - 1]) / long) * c.way;
    // On the right; where all go the same way, over the whole width.
    const aside = (r.oneway ? c.lane - (r.lanes - 1) / 2 : c.lane + 0.55) * LANE, axles = LONG[c.model] * 0.6;
    const x = r.x[p - 1] + (r.x[p] - r.x[p - 1]) * k + ty * aside + c.ox, y = r.y[p - 1] + (r.y[p] - r.y[p - 1]) * k - tx * aside + c.oy;
    if (c.fresh) {
      c.rx = x - tx * axles;
      c.ry = y - ty * axles;
      c.fresh = false;
    }
    let fx = x - c.rx, fy = y - c.ry;
    const l = Math.hypot(fx, fy);
    if (l > 0.01) { fx /= l; fy /= l; } else { fx = tx; fy = ty; }
    c.rx = x - fx * axles;
    c.ry = y - fy * axles;
    c.x = x - fx * axles * 0.5;
    c.y = y - fy * axles * 0.5;
    c.fx = fx;
    c.fy = fy;
    const flat = Math.hypot(c.x - eye.x, c.y - eye.y);
    // The ground gets finer as tiles arrive: look again now and then.
    const near = mesh !== null && flat < 900;
    if (!r.sure || ((this.time - r.seen > (near ? 5 : 20) || (near && r.sure === 1 && this.time === r.seen)) && !spent())) {
      level(r, heightAt, near && !spent() ? mesh : null);
      r.seen = near && r.sure === 1 ? this.time - 4 : this.time + Math.random();
    }
    if (!r.z) return;
    const f = Math.min(1, Math.max(0, c.at / r.long)) * (r.z.length - 1), j = Math.min(r.z.length - 2, Math.floor(f)), up = ((r.z[j + 1] - r.z[j]) * (r.z.length - 1) * c.way) / r.long;
    c.up += (Math.max(-0.3, Math.min(0.3, up)) - c.up) * (Number.isNaN(c.z) ? 1 : 0.25);
    c.z = r.z[j] + (r.z[j + 1] - r.z[j]) * (f - j) - c.up * axles * 0.5;
  }

  private drive(c: Car, dt: number): void {
    let r = c.road!;
    const { speed } = KINDS[r.kind], left = c.way > 0 ? r.long - c.at : c.at;
    let top = speed * c.pace;
    // Slower into a turn, and stopped where it is the others' go.
    const bend = c.next ? (c.turn > 0.85 ? top : c.turn > 0.4 ? 7 : c.turn > -0.6 ? 4.2 : 2) : 3;
    top = Math.min(top, Math.sqrt(bend * bend + 4 * Math.max(0, left - 4)));
    let gap = this.gap(c);
    // Whoever has waited long enough at the rubble turns round.
    if (r.shut && !r.oneway && c.stood > 5 && gap < 1.5 && r.shut.some((at) => { const d = (at - c.at) * c.way; return d > 0 && d < 40; }) && Math.random() < dt * 0.4) {
      const [x0, y0] = this.lane(c);
      this.enter(c, r, -c.way, c.at);
      const [x1, y1] = this.lane(c);
      c.ox += x0 - x1;
      c.oy += y0 - y1;
      c.stood = 0;
      gap = this.gap(c);
    }
    const crossing = r.crossings[c.way > 0 ? 1 : 0], line = left - 7;
    if (crossing && line > -1 && line < 60 && r.crossings[c.way > 0 ? 0 : 1] !== crossing) {
      const p = c.way > 0 ? r.x.length - 1 : 1, long = r.at[p] - r.at[p - 1] || 1;
      if (!free(crossing, this.time, (r.x[p] - r.x[p - 1]) / long, (r.y[p] - r.y[p - 1]) / long) && line > (c.speed * c.speed) / 9 - 1) gap = Math.min(gap, line);
    }
    if (gap < 80) top = Math.min(top, Math.sqrt(5 * Math.max(0, gap)));
    c.speed += Math.max(-7 * dt, Math.min(1.7 * dt, top - c.speed));
    if (c.speed < 0.15 && top < 0.15) c.speed = 0;
    c.stood = c.speed < 0.3 ? c.stood + dt : c.stood > 40 && c.stood < 43 ? c.stood + dt : 0;
    const step = c.speed * dt, fade = Math.exp(-step / 5);
    c.ox *= fade;
    c.oy *= fade;
    c.at += step * c.way;
    for (let k = 0; k < 4 && (c.at < 0 || c.at > r.long); k++) {
      const { next } = c, over = c.at < 0 ? -c.at : c.at - r.long;
      if (!next) return void this.leave(c);
      const [x0, y0] = this.lane(c);
      this.enter(c, next, c.nextWay, c.nextWay > 0 ? over : next.long - over);
      r = next;
      const [x1, y1] = this.lane(c);
      c.ox += x0 - x1;
      c.oy += y0 - y1;
    }
  }
  /** Where its lane is at the end of the road that it is nearest to. */
  private lane(c: Car): [number, number] {
    const r = c.road!, last = c.at > r.long / 2, p = last ? r.x.length - 1 : 1, q = last ? p : 0, long = (r.at[p] - r.at[p - 1] || 1) * c.way;
    const aside = (r.oneway ? c.lane - (r.lanes - 1) / 2 : c.lane + 0.55) * LANE;
    return [r.x[q] + ((r.y[p] - r.y[p - 1]) / long) * aside, r.y[q] - ((r.x[p] - r.x[p - 1]) / long) * aside];
  }
}
