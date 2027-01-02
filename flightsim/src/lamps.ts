// Lights at night, from OpenStreetMap (scripts/build-lamps.mjs, which describes the files): street lamps, stadiums, churches
// and castles, runways, wind turbines, masts and lighthouses. All of those near the aircraft, a sample of the others up to
// the horizon, and what the nearest ones throw on the ground and on the walls (for the shaders of terrain.ts and cities.ts).
import * as THREE from 'three';
import { lite } from './device';
import { isLighthouse } from './lighthouses';
import { turbineSize } from './turbines';
import { ATMOSPHERE_GLSL, skyTime, uAtm } from './sky';

/** Side of a file's square (m). */
const SQUARE = 16384;
/** From far away one lamp in 8 stands for them all, this much brighter. Not 8 times: each would outshine those of the town below. */
const SAMPLE = 1.3;
/** All the lamps are drawn up to here (m); from FADE to it, the sample takes over. */
const DETAIL = lite ? 8000 : 12000, FADE = DETAIL * 0.75;
/** Height (m) and size of each kind; the order is that of the script. */
const KINDS: [tall: number, size: number][] = [
  [7, 2.4], [7, 3.2], [9, 3.2], [5, 2.4], // street, avenue, motorway, house
  [6, 4], [42, 6], [20, 6], [25, 230], [14, 100], // wall of a monument, roof of a great stadium, mast of a small one, glow over each
  [0.6, 4], [0.6, 4], [0.6, 2.2], // runway, its ends, taxiway
  [85, 7], [50, 6], [245, 9], [30, 14], // wind turbine, mast, very tall tower, lighthouse
];

// ---- For the shaders of the ground and the city ----
/** The lamps round the camera, one per cell; the grid repeats itself, so nothing has to be moved. */
const CELL = 20, CELLS = 400, HALF = (CELL * CELLS) / 2;
const grid = new Float32Array(CELLS * CELLS * 4);
const lamps = new THREE.DataTexture(grid, CELLS, CELLS, THREE.RGBAFormat, THREE.FloatType);
/** Floodlit places near the camera: centre, half of the square drawn round it (0 = none) and height of the ground; half sizes and
 * direction; 1 = a pitch and its stands, and how bright. */
const FLOODS = 28;
const floods = Array.from({ length: FLOODS * 3 }, () => new THREE.Vector4());
/** Of each, how far everything is from its outline, ±REACH m: tiles of SHAPE × SHAPE, 8 in a row. */
const SHAPE = 64, REACH = 16;
const shapes = new Uint8Array(SHAPE * 8 * SHAPE * 4);
const outlines = new THREE.DataTexture(shapes, SHAPE * 8, SHAPE * 4, THREE.RedFormat, THREE.UnsignedByteType);
outlines.minFilter = outlines.magFilter = THREE.LinearFilter;
/** Squares of 200 m that some of that light reaches; the shaders look no further in the others, nearly all. */
const PLOT = 200, PLOTS = 128;
const reached = new Uint8Array(PLOTS * PLOTS);
const reach = new THREE.DataTexture(reached, PLOTS, PLOTS, THREE.RedFormat, THREE.UnsignedByteType);
for (const t of [lamps, reach]) {
  t.minFilter = t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
}
export const lampUniforms = { uLamps: { value: lamps }, uFloods: { value: floods }, uFloodCount: { value: 0 }, uFloodReach: { value: reach }, uFloodShapes: { value: outlines } };

/** `lampSum(p)`: light of the nearest lamps at a place. Also for vertex shaders. */
export const LAMP_SUM_GLSL = /* glsl */ `
  uniform highp sampler2D uLamps;
  float lampSum(vec3 p) {
    ivec2 cell = ivec2(floor(p.xy / ${CELL.toFixed(1)}));
    float sum = 0.0;
    for (int i = 0; i < 9; i++) {
      ivec2 c = cell + ivec2(i % 3 - 1, i / 3 - 1);
      vec4 l = texelFetch(uLamps, ((c % ${CELLS}) + ${CELLS}) % ${CELLS}, 0);
      vec3 d = p - l.xyz;
      float r2 = dot(d.xy, d.xy);
      sum += l.w * exp(-r2 / 70.0) * smoothstep(400.0, 100.0, r2) * smoothstep(13.0, 3.0, abs(d.z));
    }
    return sum;
  }`;
/** Needs uAtm. `lampLight` and `floodLight`: light given off at p (world) by something of this colour. */
export const LAMP_LIGHT_GLSL = /* glsl */ `
  ${LAMP_SUM_GLSL}
  uniform vec4 uFloods[${FLOODS * 3}];
  uniform sampler2D uFloodShapes;
  uniform int uFloodCount;
  uniform sampler2D uFloodReach;
  float lampsOn() { return smoothstep(0.75, 0.5, uAtm[4].x); }
  vec3 lampLight(vec3 p, vec3 paint) {
    // Little by little, or the last lit streets would end in a line.
    float near = smoothstep(${(HALF - 200).toFixed(1)}, ${(HALF * 0.3).toFixed(1)}, distance(p.xy, cameraPosition.xy));
    if (near <= 0.0) return vec3(0.0);
    return vec3(1.0, 0.66, 0.34) * lampSum(p) * near * 0.3 * (0.35 + 1.6 * paint);
  }
  /** Pitches and the stands that face them, and the walls of churches and castles, from below. n: the way the surface faces;
      flatly: it is only a photo on the ground, without walls. */
  vec3 floodLight(vec3 p, vec3 n, vec3 paint, bool flatly) {
    ivec2 plot = ivec2(floor(p.xy / ${PLOT.toFixed(1)}));
    if (uFloodCount == 0 || texelFetch(uFloodReach, ((plot % ${PLOTS}) + ${PLOTS}) % ${PLOTS}, 0).r < 0.5) return vec3(0.0);
    vec3 c = vec3(0.0);
    if (dot(n, cameraPosition - p) < 0.0) n = -n;
    float wall = flatly ? 0.0 : 1.0 - smoothstep(0.45, 0.8, abs(n.z));
    for (int i = 0; i < ${FLOODS}; i++) {
      vec4 f = uFloods[i * 3], g = uFloods[i * 3 + 1], k = uFloods[i * 3 + 2];
      vec2 d = p.xy - f.xy;
      if (max(abs(d.x), abs(d.y)) >= f.z) continue;
      vec2 at = (d / f.z * 0.5 + 0.5) * ${((SHAPE - 1) / SHAPE).toFixed(6)} + ${(0.5 / SHAPE).toFixed(6)};
      float off = (textureLod(uFloodShapes, (vec2(float(i % 8), float(i / 8)) + at) / vec2(8.0, 4.0), 0.0).r * 2.0 - 1.0) * ${REACH.toFixed(1)}, h = p.z - f.w;
      if (k.x > 0.5) {
        vec2 q = vec2(dot(d, g.zw), dot(d, vec2(-g.w, g.z))), o = max(abs(q) - g.xy, 0.0) * sign(q);
        float away = length(o), built = smoothstep(2.0, -1.0, off), low = smoothstep(9.0, 4.0, h);
        vec2 back = -(o.x * g.zw + o.y * vec2(-g.w, g.z)) / max(away, 0.01);
        float level = smoothstep(0.93, 0.98, abs(n.z));
        // Seats slope towards the pitch; roofs and the walls outside don't.
        float seats = flatly ? 0.55 : smoothstep(0.12, 0.4, dot(n.xy, back));
        vec3 pitch = min(paint, vec3(0.2)) * 3.4 + 0.02;
        c = max(c, vec3(0.92, 1.0, 1.0) * k.y * max(pitch * smoothstep(4.0, 0.0, away) * low, paint * max(2.8 * seats * built * smoothstep(95.0, 10.0, away), 1.5 * level * low * smoothstep(mix(16.0, 45.0, built), 2.0, away))));
      } else {
        // Up the walls, weaker with height; hardly on the roofs, and a little on the pavement round it.
        float lit = wall * smoothstep(4.5, 1.0, off) * mix(1.0, 0.35, smoothstep(3.0, 45.0, h))
          + (1.0 - wall) * (flatly ? 0.3 * smoothstep(1.0, -1.0, off) : 0.06 * smoothstep(1.0, -1.0, off)) + (1.0 - wall) * 0.22 * smoothstep(9.0, 0.0, off) * smoothstep(0.0, 1.0, off) * smoothstep(7.0, 3.0, h);
        c = max(c, vec3(1.0, 0.76, 0.44) * (paint * 2.5 + 0.05) * lit * k.y);
      }
    }
    return min(c, vec3(1.1));
  }`;

interface Patch {
  points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  at: Float32Array;
  kinds: Uint8Array;
  /** Next lamp to be put on the ground, and whether all have been once. */
  next: number;
  settled: boolean;
  /** Centre. */
  x: number;
  y: number;
}
type HeightAt = (x: number, y: number) => number | null;
interface Floodlit {
  x: number;
  y: number;
  /** Half length and width, and direction. */
  l: number;
  w: number;
  a: number;
  stadium: number;
  /** x, y, x, y… from the centre. */
  lines: number[][];
  half: number;
}

/** Draws how far each point round a place is from its outlines, inside them less than nothing. */
function drawShape(slot: number, { lines, half }: Floodlit): void {
  for (let j = 0; j < SHAPE; j++) for (let i = 0; i < SHAPE; i++) {
    const x = ((i / (SHAPE - 1)) * 2 - 1) * half, y = ((j / (SHAPE - 1)) * 2 - 1) * half;
    let near = REACH;
    for (const q of lines) {
      let inside = false, least = Infinity;
      for (let k = 0, m = q.length - 2; k < q.length; m = k, k += 2) {
        const ax = q[m], ay = q[m + 1], dx = q[k] - ax, dy = q[k + 1] - ay, t = THREE.MathUtils.clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
        least = Math.min(least, Math.hypot(x - ax - t * dx, y - ay - t * dy));
        if (ay > y !== q[k + 1] > y && x < (dx * (y - ay)) / dy + ax) inside = !inside;
      }
      near = Math.min(near, inside ? -least : least);
    }
    shapes[((slot >> 3) * SHAPE + j) * SHAPE * 8 + (slot & 7) * SHAPE + i] = Math.round((THREE.MathUtils.clamp(near / REACH, -1, 1) * 0.5 + 0.5) * 255);
  }
  outlines.needsUpdate = true;
}

export class Lamps extends THREE.Group {
  private index: Record<string, [count: number, far: number]> | null = null;
  private asked = false;
  private far: Patch[] = [];
  private near = new Map<string, Patch | null>();
  private floodlit: Floodlit[] = [];
  /** Which of them each tile of the shader has. */
  private slots: (Floodlit | null)[] = Array.from({ length: FLOODS }, () => null);
  private filled = new THREE.Vector3(Infinity, 0, 0);
  private turn = 0;
  private size = { value: 1 };
  private materials: [near: THREE.ShaderMaterial, far: THREE.ShaderMaterial];

  constructor(private origin: [number, number], private base: string) {
    super();
    this.renderOrder = -1001; // before the clouds, which hide them
    this.materials = [this.material(false), this.material(true)];
  }

  private material(far: boolean): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms: { uAtm, uTime: skyTime, uScale: this.size },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        ${ATMOSPHERE_GLSL}
        attribute float kind; uniform float uScale, uTime;
        varying mediump vec3 vColor; varying mediump float vSoft;
        const vec2 KINDS[16] = vec2[16](${KINDS.map(([, size], i) => `vec2(${i}.0, ${size.toFixed(1)})`).join(', ')});
        void main() {
          vec3 p = (modelMatrix * vec4(position, 1.0)).xyz, air, glow;
          atmAir(cameraPosition, p, air, glow);
          int k = int(kind + 0.5);
          vec3 c = k == 0 ? vec3(1.0, 0.68, 0.36) : k == 1 ? vec3(1.0, 0.8, 0.55) : k == 2 ? vec3(1.0, 0.62, 0.28) : k == 3 ? vec3(1.0, 0.74, 0.45)
            : k == 4 || k == 8 ? vec3(1.0, 0.8, 0.5) : k == 10 ? vec3(1.0, 0.12, 0.06) : k == 11 ? vec3(0.12, 0.3, 1.0) : k > 11 && k < 15 ? vec3(1.0, 0.06, 0.03) : vec3(0.93, 0.98, 1.0);
          float each = fract(sin(dot(position.xy, vec2(0.0129, 0.0782))) * 437.5);
          // Turbines blink together in each wind farm, masts slowly, and every lighthouse in its own time.
          if (k == 12) c *= step(fract(uTime / 2.0), 0.5);
          if (k == 13 || k == 14) c *= 0.35 + 0.65 * smoothstep(-0.2, 0.6, sin(uTime * 3.0));
          if (k == 15) c *= 3.0 * exp(-90.0 * pow(fract(uTime / (6.0 + 6.0 * each)) - 0.5, 2.0) * 9.0);
          vSoft = k == 7 || k == 8 ? 1.0 : 0.0;
          vec4 mvPosition = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float d = distance(p, cameraPosition), px = KINDS[k].y * uScale / max(-mvPosition.z, 0.1);
          gl_PointSize = clamp(px, 2.0, vSoft > 0.5 ? 420.0 : 40.0);
          // Too small to fill its pixels: dimmer, though less than it should be, as the eye sees them.
          float all = k == 7 || k > 11 ? 1.0 : ${SAMPLE.toFixed(1)}, taken = smoothstep(${FADE.toFixed(1)}, ${DETAIL.toFixed(1)}, d);
          vColor = c * air * smoothstep(0.75, 0.5, DAYLIGHT) * pow(min(1.0, px / 2.0), k > 3 && k < 12 ? 0.5 : 0.3) * ${far ? 'all * taken' : '(1.0 - taken)'};
          // Low over a city, those near the horizon fall on the same pixels, and would add up to a white band brighter than the streets
          // below: each gives less, the more of them share its dot. As if there were one in every 25 m square.
          float crowd = pow(max(2.0, px) * d / uScale, 2.0) / max(abs(cameraPosition.z - p.z) / d, 0.01) / ${far ? (625 * 8).toFixed(1) : '625.0'};
          if (k < 12 && vSoft < 0.5) vColor *= pow(max(1.0, crowd), -0.6) * (1.0 + 0.6 * smoothstep(2.0, 7.0, px));
          if (vSoft > 0.5) vColor *= (k == 8 ? 0.07 : 0.2) * smoothstep(900.0, 300.0, px); // not from inside it
          vColor = min(vColor, vec3(1.5));
          if (max(vColor.r, max(vColor.g, vColor.b)) < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        varying mediump vec3 vColor; varying mediump float vSoft;
        void main() {
          #include <logdepthbuf_fragment>
          mediump vec2 q = gl_PointCoord * 2.0 - 1.0;
          mediump float r = max(0.0, 1.0 - dot(q, q));
          gl_FragColor = vec4(vColor * r * (vSoft > 0.5 ? r * r : 0.4 + 0.6 * r), 1.0);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    });
  }

  private async fetch(file: string): Promise<Response> {
    const res = await fetch(`${this.base}lamps/${file}`);
    if (!res.ok) throw new Error(`${file}: ${res.status}`);
    return res;
  }
  /** Only when it gets dark for the first time. */
  private async load(): Promise<void> {
    const [index, floodlit, all] = await Promise.all([this.fetch('index.json').then((r) => r.json()), this.fetch('floodlit.json').then((r) => r.json()), this.fetch('far.bin').then((r) => r.arrayBuffer())]);
    this.floodlit = (floodlit as [number, number, number, number, number, number, ...number[][]][]).map(([e, n, l, w, a, stadium, ...lines]) => {
      let half = Math.hypot(l, w);
      for (const line of lines) for (const v of line) half = Math.max(half, Math.abs(v) / 10);
      return { x: e - this.origin[0], y: n - this.origin[1], l, w, a, stadium, lines: lines.map((line) => line.map((v) => v / 10)), half: half + REACH };
    });
    let from = 0;
    for (const [name, [, count]] of Object.entries(index as Record<string, [number, number]>)) {
      this.far.push(this.patch(name, new Uint32Array(all, from * 4, count), true));
      from += count;
    }
    this.index = index;
    this.filled.x = Infinity;
  }

  private corner(name: string): [number, number] {
    const [x, y] = name.split('_').map(Number);
    return [x * SQUARE - this.origin[0], y * SQUARE - this.origin[1]];
  }
  private patch(name: string, data: Uint32Array, far: boolean): Patch {
    const [x, y] = this.corner(name);
    // Those with a model shine on their own (lighthouses.ts).
    data = data.filter((l) => l >>> 28 !== 15 || !isLighthouse((l & 16383) + x + this.origin[0], ((l >>> 14) & 16383) + y + this.origin[1]));
    const at = new Float32Array(data.length * 3), kinds = new Uint8Array(data.length);
    data.forEach((l, i) => {
      at.set([l & 16383, (l >>> 14) & 16383, -1e4], i * 3);
      kinds[i] = l >>> 28;
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(at, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('kind', new THREE.BufferAttribute(kinds, 1));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(SQUARE / 2, SQUARE / 2, 1200), SQUARE * 0.72 + 1200);
    const points = new THREE.Points(g, this.materials[far ? 1 : 0]);
    points.position.set(x, y, 0);
    points.updateMatrixWorld();
    points.renderOrder = -1001;
    this.add(points);
    return { points, at, kinds, next: 0, settled: false, x: x + SQUARE / 2, y: y + SQUARE / 2 };
  }

  update(camera: THREE.PerspectiveCamera, height: number, heightAt: HeightAt): void {
    this.visible = uAtm.value[16] < 0.7;
    if (!this.visible) return;
    if (!this.asked) {
      this.asked = true;
      this.load().catch((err) => console.warn('Lights unavailable', err));
    }
    if (!this.index) return;
    this.size.value = height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    const { x, y } = camera.position;
    // Squares that come near, and those left behind.
    for (const name of Object.keys(this.index)) {
      const [x0, y0] = this.corner(name), off = Math.hypot(Math.max(x0 - x, 0, x - x0 - SQUARE), Math.max(y0 - y, 0, y - y0 - SQUARE)), p = this.near.get(name);
      if (p === undefined && off < DETAIL + 1500) {
        this.near.set(name, null);
        this.fetch(`${name}.bin`).then((r) => r.arrayBuffer()).then((b) => this.near.set(name, this.patch(name, new Uint32Array(b), false)), () => setTimeout(() => this.near.delete(name), 10_000));
      } else if (p && off > DETAIL + 6000) {
        this.remove(p.points);
        p.points.geometry.dispose();
        this.near.delete(name);
      }
    }
    // Puts them on the ground, some in every frame, again and again as finer ground arrives. The nearest square gets half of the turns.
    const near = [...this.near.values()].filter((p) => p !== null).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
    this.turn++;
    const some = lite ? 700 : 2000, first = near.find((p) => !p.settled);
    if (first) this.settle(first, some * 3, heightAt);
    else if (near.length) this.settle(this.turn % 2 ? near[0] : near[(this.turn >> 1) % near.length], some, heightAt);
    if (this.far.length) for (let i = 0, left = some / 2; i < 4 && left > 0; i++) left -= this.settle(this.far[(this.turn * 4 + i) % this.far.length], left, heightAt);
    if (this.turn % 20 === 0 || Math.hypot(this.filled.x - x, this.filled.y - y) > 800) this.surround(x, y, near, heightAt);
  }

  /** Heights for up to `most` lamps; returns how many. */
  private settle(p: Patch, most: number, heightAt: HeightAt): number {
    const { at, kinds } = p, x0 = p.x - SQUARE / 2, y0 = p.y - SQUARE / 2, from = p.next, end = Math.min(kinds.length, from + most);
    for (let i = from; i < end; i++) {
      const lx = x0 + at[i * 3], ly = y0 + at[i * 3 + 1], g = heightAt(lx, ly);
      if (g !== null) at[i * 3 + 2] = Math.max(g, 0) + KINDS[kinds[i]][0] * (kinds[i] === 12 ? turbineSize(lx + this.origin[0], ly + this.origin[1]) : 1);
    }
    const attribute = p.points.geometry.getAttribute('position') as THREE.BufferAttribute;
    attribute.addUpdateRange(from * 3, (end - from) * 3);
    attribute.needsUpdate = true;
    p.next = end < kinds.length ? end : 0;
    p.settled ||= p.next === 0;
    return end - from;
  }

  /** The lamps and floodlights round the camera, for the shaders. */
  private surround(x: number, y: number, near: Patch[], heightAt: HeightAt): void {
    this.filled.set(x, y, 0);
    for (const p of near) {
      const x0 = p.x - SQUARE / 2, y0 = p.y - SQUARE / 2;
      if (Math.max(Math.abs(p.x - x), Math.abs(p.y - y)) > SQUARE / 2 + HALF) continue;
      for (let i = 0; i < p.kinds.length; i++) {
        const k = p.kinds[i], z = p.at[i * 3 + 2];
        if (k > 4 || z < -1e3) continue; // the light of floodlit places is worked out from their outline
        const lx = x0 + p.at[i * 3], ly = y0 + p.at[i * 3 + 1];
        if (Math.abs(lx - x) >= HALF || Math.abs(ly - y) >= HALF) continue;
        const o = (THREE.MathUtils.euclideanModulo(Math.floor(ly / CELL), CELLS) * CELLS + THREE.MathUtils.euclideanModulo(Math.floor(lx / CELL), CELLS)) * 4;
        grid[o] = lx; grid[o + 1] = ly; grid[o + 2] = z - KINDS[k][0]; grid[o + 3] = 1;
      }
    }
    lamps.needsUpdate = true;
    const far = (f: Floodlit) => Math.hypot(f.x - x, f.y - y), limit = (PLOT * PLOTS) / 2 - 500, all = this.floodlit.filter((f) => far(f) < limit).sort((a, b) => far(a) - far(b)), lit = all.slice(0, FLOODS);
    // The last ones are dark: none goes on or off at once.
    const end = all.length > FLOODS ? far(all[FLOODS]) : limit;
    this.slots.forEach((f, i) => f && !lit.includes(f) && (this.slots[i] = null));
    for (const f of lit) if (!this.slots.includes(f)) {
      const i = this.slots.indexOf(null);
      this.slots[i] = f;
      drawShape(i, f);
    }
    reached.fill(0);
    this.slots.forEach((f, i) => {
      if (!f) return void floods[i * 3].set(0, 0, 0, 0);
      floods[i * 3].set(f.x, f.y, f.half, heightAt(f.x, f.y) ?? 0);
      floods[i * 3 + 1].set(f.l, f.w, Math.cos(f.a), Math.sin(f.a));
      floods[i * 3 + 2].set(f.stadium, THREE.MathUtils.smoothstep(end - far(f), 0, end * 0.25), 0, 0);
      const cell = (v: number) => Math.floor(v / PLOT);
      for (let j = cell(f.y - f.half); j <= cell(f.y + f.half); j++) for (let k = cell(f.x - f.half); k <= cell(f.x + f.half); k++)
        reached[THREE.MathUtils.euclideanModulo(j, PLOTS) * PLOTS + THREE.MathUtils.euclideanModulo(k, PLOTS)] = 255;
    });
    lampUniforms.uFloodCount.value = lit.length;
    reach.needsUpdate = true;
  }
}
