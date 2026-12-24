// What moves without taking part: at night, cars on the main roads (public/lamps/<place>-roads.bin, from OpenStreetMap by
// scripts/build-lamps.mjs), boats off the port of Barcelona, and the beams of its two lighthouses.
import * as THREE from 'three';
import { VEIL_GLSL, veilUniforms } from './clouds';
import { lite } from './device';
import type { Sea } from './sea';
import { ATMOSPHERE_GLSL, uAtm } from './sky';
import { toUTM } from './geo';

const STEP = 0.4; // m, as in the file
const CELL = 400; // m, squares to look for roads in
const MOST = lite ? 1500 : 5000;
const REACH = lite ? 2600 : 4200; // m from the camera
/** By kind of road (country, avenue, motorway): metres of road per car, speed (m/s), and width of the lanes of one way. */
const KINDS = [
  { apart: 260, speed: 14, wide: 0 },
  { apart: 24, speed: 11, wide: 3 },
  { apart: 30, speed: 24, wide: 5.5 },
];

interface Road {
  kind: number;
  oneway: boolean;
  /** x and y of each point, and how far along it is. */
  x: Float32Array;
  y: Float32Array;
  at: Float32Array;
  long: number;
  /** Its first and last points, to go on along another one. */
  ends: [string, string];
}
interface Car {
  road: Road | null;
  /** 1 as the road is drawn, -1 against it. */
  way: number;
  at: number;
  part: number;
  speed: number;
  aside: number;
  z: number;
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
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        varying mediump vec3 vColor;
        void main() {
          #include <logdepthbuf_fragment>
          mediump vec2 q = gl_PointCoord * 2.0 - 1.0;
          mediump float r = max(0.0, 1.0 - dot(q, q));
          gl_FragColor = vec4(vColor * r * (0.4 + 0.6 * r), 1.0);
        }`,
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
      uniform vec4 uAtm[6];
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
  private lamps = new Lamps(MOST, 4, 0.5);
  private cars: Car[] = Array.from({ length: MOST }, () => ({ road: null, way: 1, at: 0, part: 0, speed: 0, aside: 0, z: 0 }));
  private cells = new Map<string, { road: Road; from: number; long: number }[]>();
  /** Roads by the point where they start or end. */
  private joins = new Map<string, Road[]>();
  /** Pieces of road near the camera, and the cars there are for them, added up. */
  private near: { road: Road; from: number; long: number }[] = [];
  private sums: number[] = [];
  private around = '';
  private wanted = 0;
  private next = 0;
  private place: string | null = null;
  private coast: Coast | null = null;

  constructor(private pixelHeight: () => number, private sea: Sea) {
    super();
    (this.lamps.material as THREE.ShaderMaterial).uniforms.uReach.value = REACH;
    this.add(this.lamps);
  }

  /** Another place, or one without street lights. */
  open(place: string | null, origin: [number, number]): void {
    this.place = place;
    this.cells.clear();
    this.joins.clear();
    this.near = [];
    this.sums = [];
    this.around = '';
    this.wanted = 0;
    for (const c of this.cars) c.road = null;
    this.coast?.removeFromParent();
    this.coast?.dispose();
    this.coast = null;
    if (!place) return;
    if (place === 'barcelona') this.add((this.coast = new Coast(origin, this.sea)));
    void this.load(place, origin).catch((err) => console.warn('traffic unavailable', err));
  }

  private async load(place: string, origin: [number, number]): Promise<void> {
    const get = async (name: string) => {
      const res = await fetch(`${import.meta.env.BASE_URL}lamps/${name}.bin`);
      if (!res.ok) throw new Error(`${name}: ${res.status}`);
      return res.arrayBuffer();
    };
    const [lamps, file] = await Promise.all([get(place), get(`${place}-roads`)]);
    if (this.place !== place) return;
    // Both files count from the same corner.
    const [e, n] = new Int32Array(lamps, 0, 2), view = new DataView(file);
    let to = 4;
    for (let r = view.getInt32(0, true); r > 0; r--) {
      const flags = view.getUint8(to), count = view.getUint8(to + 1);
      to += 2;
      const road: Road = { kind: flags & 3, oneway: (flags & 4) > 0, x: new Float32Array(count), y: new Float32Array(count), at: new Float32Array(count), long: 0, ends: ['', ''] };
      for (let i = 0; i < count; i++, to += 4) {
        const x = view.getUint16(to, true), y = view.getUint16(to + 2, true);
        if (i === 0) road.ends[0] = `${x} ${y}`;
        road.ends[1] = `${x} ${y}`;
        road.x[i] = e - origin[0] + x * STEP;
        road.y[i] = n - origin[1] + y * STEP;
        if (!i) continue;
        const long = Math.hypot(road.x[i] - road.x[i - 1], road.y[i] - road.y[i - 1]);
        const cell = `${Math.floor((road.x[i] + road.x[i - 1]) / 2 / CELL)} ${Math.floor((road.y[i] + road.y[i - 1]) / 2 / CELL)}`;
        if (!this.cells.has(cell)) this.cells.set(cell, []);
        this.cells.get(cell)!.push({ road, from: road.long, long });
        road.at[i] = road.long += long;
      }
      if (road.long < 1) continue;
      for (const end of road.ends) {
        if (!this.joins.has(end)) this.joins.set(end, []);
        this.joins.get(end)!.push(road);
      }
    }
  }

  /** Looks for the roads within reach. */
  private survey(x: number, y: number): void {
    const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL), key = `${cx} ${cy}`;
    if (key === this.around) return;
    this.around = key;
    this.near = [];
    this.sums = [];
    let sum = 0;
    const r = Math.ceil(REACH / CELL);
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      if (Math.hypot(i, j) * CELL > REACH) continue;
      for (const piece of this.cells.get(`${cx + i} ${cy + j}`) ?? []) {
        this.near.push(piece);
        this.sums.push((sum += (piece.long / KINDS[piece.road.kind].apart) * (piece.road.oneway ? 0.8 : 1)));
      }
    }
    this.wanted = Math.min(MOST, Math.round(sum));
  }

  /** Puts a car somewhere on the roads within reach. */
  private settle(c: Car): boolean {
    if (!this.near.length) return false;
    const goal = Math.random() * this.sums[this.sums.length - 1];
    let a = 0, b = this.sums.length - 1;
    while (a < b) {
      const m = (a + b) >> 1;
      if (this.sums[m] < goal) a = m + 1;
      else b = m;
    }
    const piece = this.near[a];
    this.enter(c, piece.road, piece.road.oneway || Math.random() < 0.5 ? 1 : -1, piece.from + Math.random() * piece.long);
    c.z = -1e3;
    return true;
  }

  private enter(c: Car, road: Road, way: number, at: number): void {
    const k = KINDS[road.kind];
    c.road = road;
    c.way = way;
    c.at = at;
    c.part = 1;
    c.speed = k.speed * (0.75 + Math.random() * 0.5);
    // On the right; where all go the same way, over the whole width.
    c.aside = road.oneway ? (Math.random() - 0.5) * 2 * k.wide : 2 + Math.random() * k.wide;
  }

  /** `heightAt` gives the ground. */
  update(dt: number, camera: THREE.PerspectiveCamera, heightAt: (x: number, y: number) => number | null): void {
    this.visible = this.place !== null;
    if (!this.visible) return;
    const night = uAtm.value[16] < 0.7, scale = this.pixelHeight() / (2 * Math.tan((30 * Math.PI) / 180)), { lamps } = this;
    (lamps.material as THREE.ShaderMaterial).uniforms.uScale.value = scale;
    this.coast?.update(dt, camera, scale); // by day, too
    lamps.visible = night;
    if (!night) return;
    const eye = camera.position;
    this.survey(eye.x, eye.y);
    const total = Math.round(this.wanted * this.share), at = lamps.at.array as Float32Array, heading = lamps.heading.array as Float32Array, paint = lamps.paint.array as Float32Array;
    let heights = 400;
    for (let i = 0; i < total; i++) {
      const c = this.cars[i];
      let fresh = false;
      if (!c.road) {
        if (!this.settle(c)) break;
        fresh = true;
        paint.set(Math.random() < 0.3 ? [0.85, 0.94, 1] : [1, 0.95, 0.82], i * 3);
      }
      c.at += c.speed * dt * c.way;
      if (c.at < 0 || c.at > c.road!.long) {
        // On along another road that starts here, or else elsewhere.
        const end = c.road!.ends[c.at < 0 ? 0 : 1], ways = this.joins.get(end)!.filter((r) => r !== c.road && (!r.oneway || r.ends[0] === end));
        const r = ways[Math.floor(Math.random() * ways.length)];
        if (r) this.enter(c, r, r.ends[0] === end ? 1 : -1, r.ends[0] === end ? 0 : r.long);
        else if (!this.settle(c)) continue;
        else fresh = true;
      }
      const r = c.road!;
      while (c.part < r.at.length - 1 && r.at[c.part] < c.at) c.part++;
      while (c.part > 1 && r.at[c.part - 1] > c.at) c.part--;
      const p = c.part, long = Math.max(r.at[p] - r.at[p - 1], 0.01), k = (c.at - r.at[p - 1]) / long;
      const fx = ((r.x[p] - r.x[p - 1]) / long) * c.way, fy = ((r.y[p] - r.y[p - 1]) / long) * c.way;
      const x = r.x[p - 1] + (r.x[p] - r.x[p - 1]) * k + fy * c.aside, y = r.y[p - 1] + (r.y[p] - r.y[p - 1]) * k - fx * c.aside;
      if (Math.abs(x - eye.x) > REACH + CELL || Math.abs(y - eye.y) > REACH + CELL) c.road = null;
      if (heights > 0 && (fresh || c.z < -900 || (i + this.next) % 24 === 0)) {
        heights--;
        c.z = (heightAt(x, y) ?? -1e3) + 2;
      }
      at[i * 3] = x;
      at[i * 3 + 1] = y;
      at[i * 3 + 2] = c.z;
      heading[i * 2] = fx;
      heading[i * 2 + 1] = fy;
    }
    this.next++;
    lamps.geometry.setDrawRange(0, total);
    for (const a of [lamps.at, lamps.heading, lamps.paint]) a.needsUpdate = true;
  }
}
