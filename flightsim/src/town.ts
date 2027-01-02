// Buildings of a town without a 3D city from the ICGC (public/towns/<place>.bin, from scripts/build-town.py): outlines of the land
// registry and roofs measured by LiDAR. Roofs wear the same air photo as the ground; plaster, windows and balconies are invented.
import * as THREE from 'three';
import { CLOUD_MAP_GLSL, cloudUniforms } from './clouds';
import { lite } from './device';
import { fromUTM, latToTileY, lonToTileX } from './geo';
import { LAMP_LIGHT_GLSL, lampUniforms } from './lamps';

const PHOTOS = 'https://geoserveis.icgc.cat/servei/catalunya/mapa-base/wmts/orto/MON3857NW';
/** Loaded when the camera is this near (m), and drawn up to there. */
const NEAR = 14_000;
/** Roofs go by tiles of this zoom, about 230 m. */
const ROOF_Z = 17;
/** Up to how far (m) a roof has photos this many levels finer. */
const FINER: [number, number][] = lite ? [[500, 1]] : [[450, 2], [1300, 1]];
/** Side of the squares in which buildings are looked up (m). */
const CELL = 32;

/** a x + b y + c, from the first corner; m above the ground. The roof is the lowest of them. */
type Plane = [a: number, b: number, c: number];
/** x, y, and whether nothing stands against the wall that begins there. */
type Corner = [x: number, y: number, free: number];
interface House {
  corners: Corner[];
  planes: Plane[];
  ground: number;
}
interface Roofs {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  x: number;
  y: number;
  centre: THREE.Vector3;
  /** Levels finer than ROOF_Z that it has, or that are on their way. −1: none. */
  has: number;
  busy: boolean;
  retryAt: number;
}

const { min, max, floor, hypot } = Math;
const pause = () => new Promise<void>((done) => setTimeout(done));

/** Weather, clouds and lamps, as on the ground. `paint`: GLSL that sets the colour. */
function patchLight(shader: THREE.WebGLProgramParametersWithUniforms, paint: string): void {
  Object.assign(shader.uniforms, cloudUniforms, lampUniforms);
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec4 aWall;\nattribute vec4 aKind;\nvarying vec4 vWall;\nflat varying vec4 vKind;\nvarying vec3 vTown;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTown = (modelMatrix * vec4(position, 1.0)).xyz;\n#ifdef TOWN_WALLS\nvWall = aWall;\nvKind = aKind;\n#endif');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec4 vWall;\nflat varying vec4 vKind;\nvarying vec3 vTown;\n/** How much of a lit window is here. */\nfloat townLit = 0.0, townTint = 0.0;\nfloat townHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }')
    .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${CLOUD_MAP_GLSL}\n${LAMP_LIGHT_GLSL}`)
    .replace('#include <map_fragment>', `#include <map_fragment>
      vec3 townDx = dFdx(vTown), townDy = dFdy(vTown), townFace = cross(townDx, townDy);
      townFace /= max(length(townFace), 1e-9);
      ${paint}
      diffuseColor.rgb *= 1.0 - 0.28 * uAtm[3].z;
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.82, 0.88), uAtm[3].y * smoothstep(0.55, 0.9, abs(townFace.z)) * 0.8);`)
    .replace('#include <opaque_fragment>', `{
        outgoingLight *= 1.0 - 0.58 * cloudShade(vTown);
        float night = lampsOn();
        if (night > 0.0) outgoingLight += night * (lampLight(vTown, diffuseColor.rgb) + floodLight(vTown, townFace, diffuseColor.rgb, false) + 1.1 * townLit * mix(vec3(1.0, 0.62, 0.28), vec3(0.9, 0.92, 1.0), step(0.9, townTint)));
      }
      #include <opaque_fragment>`);
}

function roofMaterial(): THREE.MeshLambertMaterial {
  // Until the photo is there: tiles seen from afar.
  const m = new THREE.MeshLambertMaterial({ color: 0x8d7463 });
  m.onBeforeCompile = (shader) => patchLight(shader, '');
  m.customProgramCacheKey = () => 'town-roof';
  return m;
}

const wallMaterial = new THREE.MeshLambertMaterial();
wallMaterial.defines = { TOWN_WALLS: 1 };
wallMaterial.customProgramCacheKey = () => 'town-wall';
wallMaterial.onBeforeCompile = (shader) =>
  patchLight(shader, /* glsl */ `{
    // m along the wall and above the ground; height of the eaves; length of the wall. Style, two dice, and whether it is free.
    float u = vWall.x, v = vWall.y, top = max(vWall.z, 2.0), all = vWall.w, dice = vKind.y, dice2 = vKind.z;
    bool shed = vKind.x > 1.5, old = vKind.x > 0.5 && !shed;
    vec3 c = dice < 0.3 ? vec3(0.66, 0.63, 0.57) : dice < 0.55 ? vec3(0.62, 0.53, 0.4) : dice < 0.72 ? vec3(0.58, 0.45, 0.31) : dice < 0.88 ? vec3(0.47, 0.25, 0.16) : vec3(0.5, 0.36, 0.28);
    if (old) c = mix(c, vec3(0.64, 0.59, 0.5), 0.4);
    if (shed) c = dice < 0.6 ? vec3(0.55, 0.54, 0.51) : vec3(0.5, 0.42, 0.33);
    // Party walls are left in brick, or rendered in grey.
    if (vKind.w < 0.5) c = dice2 < 0.4 ? vec3(0.4, 0.24, 0.16) : vec3(0.45, 0.42, 0.37);
    c *= 1.0 - 0.22 * smoothstep(2.5, 0.0, v);
    vec2 px = vec2(fwidth(u), fwidth(v)) * 0.6 + 1e-3;
    if (vKind.w > 0.5 && all > 2.2) {
      float storey = shed ? 4.5 : 3.0, floors = max(floor(top / storey + 0.25), 1.0), tall = top / floors, level = floor(v / tall);
      float wide = all / max(floor(all / (shed ? 5.0 : 3.1 + 0.9 * dice2)), 1.0), own = townHash(vec2(floor(u / wide) + dice * 97.0, level + 11.0 * dice2));
      vec2 p = vec2((fract(u / wide) - 0.5) * wide, (fract(v / tall) - 0.5) * tall - 0.1);
      vec2 size = shed ? vec2(1.3, 0.6) : old ? vec2(0.5, 0.85) : vec2(own < 0.5 ? 0.95 : 0.6, own < 0.5 ? 1.0 : 0.65);
      bool ground = level < 0.5 && !shed;
      // Shops, garages and doors.
      if (ground) { size = vec2(min(own < 0.5 ? 1.25 : 0.6, wide * 0.42), 1.1); p.y += 0.3; }
      vec2 soft = smoothstep(size + px, size - px, abs(p));
      float hole = soft.x * soft.y * step(v, top - 0.3) * step(own, shed ? 0.6 : 0.94);
      vec3 pane = ground && own < 0.7 ? mix(vec3(0.12, 0.09, 0.07), vec3(0.3, 0.3, 0.29), dice2) : own < 0.45 ? vec3(0.3, 0.27, 0.23) : vec3(0.05, 0.06, 0.07);
      // At night one in four or so has a light on; from far away, their average.
      if (!shed && level > 0.5) {
        townTint = townHash(vec2(own * 71.0, dice * 13.0 + 1.0));
        float on = townHash(vec2(own * 53.0, dice2 * 31.0 + 5.0));
        townLit = mix(hole * step(0.74, on) * (0.35 + 0.65 * fract(on * 37.0)), 0.035, smoothstep(0.35, 0.9, max(px.x / wide, px.y / tall)));
      }
      // Terraces of the newer blocks: a slab, its shade and the railing.
      if (!shed && !old && level > 0.5 && dice2 > 0.45) {
        float foot = fract(v / tall) * tall, slab = smoothstep(0.22 + px.y, 0.16, foot), rail = smoothstep(1.05 + px.y, 1.0, foot) * (1.0 - slab);
        c *= 1.0 - 0.35 * smoothstep(1.0, 0.0, tall - foot);
        c = mix(c, pane, hole);
        c = mix(mix(c, dice < 0.5 ? vec3(0.6, 0.58, 0.54) : c * 0.7, rail * 0.8), vec3(0.6, 0.58, 0.54), slab);
      } else c = mix(c, pane, hole);
    }
    c *= 1.0 - 0.35 * smoothstep(0.6, 0.15, top - v) * step(v, top);
    diffuseColor.rgb = c;
  }`);

/** The part of a polygon where a x + b y + c ≥ 0. */
function cut(p: number[][], a: number, b: number, c: number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < p.length; i++) {
    const q = p[i], r = p[(i + 1) % p.length], dq = a * q[0] + b * q[1] + c, dr = a * r[0] + b * r[1] + c;
    if (dq >= 0) out.push(q);
    if (dq >= 0 !== dr >= 0) {
      const t = dq / (dq - dr);
      out.push([q[0] + (r[0] - q[0]) * t, q[1] + (r[1] - q[1]) * t]);
    }
  }
  return out;
}

export class Town extends THREE.Group {
  private state: 'idle' | 'loading' | 'ready' = 'idle';
  private roofs: Roofs[] = [];
  private cells = new Map<number, House[]>();
  private retryAt = 0;
  private centre: THREE.Vector2;
  /** Middle, for the map. */
  get x(): number {
    return this.centre.x;
  }
  get y(): number {
    return this.centre.y;
  }
  private _wireframe = false;

  /** `at`: its middle, UTM (m). */
  constructor(readonly title: string, private url: string, at: [number, number], readonly radius: number, private origin: [number, number], private anisotropy: number) {
    super();
    this.centre = new THREE.Vector2(at[0] - origin[0], at[1] - origin[1]);
  }

  get wireframe(): boolean {
    return this._wireframe;
  }
  set wireframe(v: boolean) {
    this._wireframe = wallMaterial.wireframe = v;
    for (const r of this.roofs) r.mesh.material.wireframe = v;
  }
  /** Whether a place is in the town, and the town is drawn. */
  has(x: number, y: number): boolean {
    return this.visible && this.state === 'ready' && hypot(x - this.centre.x, y - this.centre.y) < this.radius;
  }

  update(camera: THREE.PerspectiveCamera): void {
    const away = hypot(camera.position.x - this.centre.x, camera.position.y - this.centre.y), now = performance.now();
    if (this.state === 'idle' && away < NEAR && now > this.retryAt) {
      this.state = 'loading';
      this.load().then(
        () => (this.state = 'ready'),
        (err) => {
          console.warn(`${this.title}: buildings unavailable`, err);
          this.state = 'idle';
          this.retryAt = performance.now() + 60_000;
        },
      );
    }
    if (this.state !== 'ready') return;
    const near = away < NEAR * 1.1;
    for (const o of this.children) o.visible = near;
    if (!near) return;
    // The nearest first, a few at a time: the ground needs the same connections.
    let busy = 0, next: Roofs | null = null, best = Infinity, wanted = 0;
    for (const r of this.roofs) {
      if (r.busy) busy++;
      const d = r.centre.distanceTo(camera.position), finer = max(0, ...FINER.filter(([far]) => d < far).map(([, z]) => z));
      // Sharp photos are heavy: back to coarser ones once well away.
      const want = r.has > finer && d > 1.3 * (FINER.find(([, z]) => z === r.has)?.[0] ?? 0) ? finer : max(finer, r.has);
      if (want !== r.has && !r.busy && now > r.retryAt && d < best) [next, best, wanted] = [r, d, want];
    }
    if (next && busy < 3) void this.dress(next, wanted);
  }

  /** Photos for the roofs of a tile, 1, 4 or 16 of them. */
  private async dress(r: Roofs, finer: number): Promise<void> {
    r.busy = true;
    try {
      const n = 2 ** finer, z = ROOF_Z + finer, canvas = document.createElement('canvas'), pen = canvas.getContext('2d')!;
      canvas.width = canvas.height = n * 256;
      await Promise.all(Array.from({ length: n * n }, async (_, i) => {
        const x = i % n, y = floor(i / n), res = await fetch(`${PHOTOS}/${z}/${r.x * n + x}/${r.y * n + y}.png`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const photo = await createImageBitmap(await res.blob());
        pen.drawImage(photo, x * 256, y * 256);
        photo.close();
      }));
      const map = new THREE.CanvasTexture(canvas), { material } = r.mesh;
      map.flipY = false;
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = this.anisotropy;
      // The copy in memory can go once the GPU has it.
      map.onUpdate = () => (canvas.width = canvas.height = 0);
      if (material.map) material.map.dispose();
      else material.needsUpdate = true;
      material.map = map;
      material.color.set(0xffffff);
      r.has = finer;
    } catch {
      r.retryAt = performance.now() + 5000;
    }
    r.busy = false;
  }

  private async load(): Promise<void> {
    const res = await fetch(this.url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const d = new Int16Array(await res.arrayBuffer()), roofs = new Map<string, { x: number; y: number; at: number[]; uv: number[] }>();
    const walls: THREE.Mesh[] = [];
    let rest = performance.now();
    for (let i = 0; i < d.length; ) {
      // A square of 1 km: its walls are one mesh.
      const e = d[i] * 1000, n = d[i + 1] * 1000, count = d[i + 2], x0 = e - this.origin[0], y0 = n - this.origin[1];
      i += 3;
      // Photo tiles against metres: straight enough within 1 km (to a few cm).
      const tile = (x: number, y: number) => {
        const [lat, lon] = fromUTM(x, y);
        return [lonToTileX(lon, ROOF_Z), latToTileY(lat, ROOF_Z)];
      };
      const o = tile(e + 500, n + 500), ex = tile(e + 1000, n + 500), ey = tile(e + 500, n + 1000);
      const A = [(ex[0] - o[0]) / 500, (ey[0] - o[0]) / 500], B = [(ex[1] - o[1]) / 500, (ey[1] - o[1]) / 500];
      const tx = (x: number, y: number) => o[0] + A[0] * (x - 500) + A[1] * (y - 500), ty = (x: number, y: number) => o[1] + B[0] * (x - 500) + B[1] * (y - 500);
      const at: number[] = [], facing: number[] = [], wall: number[] = [], kind: number[] = [], index: number[] = [];
      for (let b = 0; b < count; b++) {
        if (performance.now() - rest > 6) {
          await pause();
          rest = performance.now();
        }
        const [m, k, style, seed, g] = d.subarray(i, i + 5), ground = g / 10, planes: Plane[] = [], corners: Corner[] = [];
        i += 5;
        for (let j = 0; j < k; j++, i += 3) planes.push([d[i] / 1000, d[i + 1] / 1000, d[i + 2] / 10]);
        for (let j = 0; j < m; j++, i += 3) corners.push([d[i] / 20, d[i + 1] / 20, d[i + 2]]);
        const [cx, cy] = corners[0], h = (p: Plane, x: number, y: number) => p[0] * (x - cx) + p[1] * (y - cy) + p[2];
        const roof = (x: number, y: number) => min(...planes.map((p) => h(p, x, y)));
        this.note({ planes, ground, corners: corners.map(([x, y, f]) => [x + x0, y + y0, f]) });

        // The roof: each plane where it is the lowest, in pieces of one photo each.
        for (const t of THREE.ShapeUtils.triangulateShape(corners.map((c) => new THREE.Vector2(c[0], c[1])), [])) {
          const whole = t.map((j) => [corners[j][0], corners[j][1]]);
          for (const p of planes) {
            let part = whole;
            for (const q of planes) if (q !== p) part = cut(part, q[0] - p[0], q[1] - p[1], h(q, 0, 0) - h(p, 0, 0));
            if (part.length < 3) continue;
            const us = part.map((c) => tx(c[0], c[1])), vs = part.map((c) => ty(c[0], c[1]));
            for (let X = floor(min(...us)); X <= floor(max(...us)); X++) for (let Y = floor(min(...vs)); Y <= floor(max(...vs)); Y++) {
              const u0 = tx(0, 0) - X, v0 = ty(0, 0) - Y;
              let piece = part;
              for (const [a, c, f] of [[A[0], A[1], u0], [-A[0], -A[1], 1 - u0], [B[0], B[1], v0], [-B[0], -B[1], 1 - v0]]) piece = cut(piece, a, c, f);
              if (piece.length < 3) continue;
              const key = `${X} ${Y}`;
              if (!roofs.has(key)) roofs.set(key, { x: X, y: Y, at: [], uv: [] });
              const to = roofs.get(key)!;
              const turned = piece.reduce((s, c, j) => s + c[0] * piece[(j + 1) % piece.length][1] - piece[(j + 1) % piece.length][0] * c[1], 0) < 0;
              for (let j = 1; j + 1 < piece.length; j++) for (const c of turned ? [piece[0], piece[j + 1], piece[j]] : [piece[0], piece[j], piece[j + 1]]) {
                to.at.push(c[0] + x0 - this.centre.x, c[1] + y0 - this.centre.y, ground + h(p, c[0], c[1]));
                to.uv.push(tx(c[0], c[1]) - X, ty(c[0], c[1]) - Y);
              }
            }
          }
        }

        // The walls: in two pieces where a ridge meets them.
        const die = ((seed * 0.61803) % 1 + 1) % 1, die2 = ((seed * 0.7548777) % 1 + 1) % 1;
        corners.forEach((a, j) => {
          const c = corners[(j + 1) % corners.length], dx = c[0] - a[0], dy = c[1] - a[1], long = hypot(dx, dy);
          if (long < 0.05) return;
          const stops = [0, 1], first = planes[0], second = planes[1];
          if (second) {
            const da = h(first, a[0], a[1]) - h(second, a[0], a[1]), dc = h(first, c[0], c[1]) - h(second, c[0], c[1]);
            if (da * dc < 0) stops.splice(1, 0, da / (da - dc));
          }
          const eaves = min(roof(a[0], a[1]), roof(c[0], c[1])), base = at.length / 3;
          for (const t of stops) for (const foot of [true, false]) {
            const x = a[0] + dx * t, y = a[1] + dy * t, z = foot ? -4 : roof(x, y);
            at.push(x + x0 - this.centre.x, y + y0 - this.centre.y, ground + z);
            facing.push((dy / long) * 127, (-dx / long) * 127, 0);
            wall.push(t * long, z, eaves, long);
            kind.push(style, die, die2, a[2]);
          }
          for (let s = 0; s + 1 < stops.length; s++) {
            const q = base + s * 2;
            index.push(q, q + 2, q + 3, q, q + 3, q + 1);
          }
        });
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
      g.setAttribute('normal', new THREE.Int8BufferAttribute(facing, 3, true));
      g.setAttribute('aWall', new THREE.Float32BufferAttribute(wall, 4));
      g.setAttribute('aKind', new THREE.Float32BufferAttribute(kind, 4));
      g.setIndex(index);
      walls.push(new THREE.Mesh(g, wallMaterial));
    }
    for (const { x, y, at, uv } of roofs.values()) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      // The photo has its own light and shade: lit as level ground, as the terrain round it nearly is.
      const up = new Int8Array(at.length);
      for (let j = 2; j < up.length; j += 3) up[j] = 127;
      g.setAttribute('normal', new THREE.BufferAttribute(up, 3, true));
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, roofMaterial());
      mesh.material.wireframe = this._wireframe;
      this.roofs.push({ mesh, x, y, has: -1, busy: false, retryAt: 0, centre: g.boundingSphere!.center.clone().add(new THREE.Vector3(this.centre.x, this.centre.y, 0)) });
    }
    for (const m of [...walls, ...this.roofs.map((r) => r.mesh)]) {
      m.position.set(this.centre.x, this.centre.y, 0);
      m.receiveShadow = true; // the aircraft's
      this.add(m);
    }
  }

  private note(one: House): void {
    const xs = one.corners.map((c) => c[0]), ys = one.corners.map((c) => c[1]);
    for (let i = floor(min(...xs) / CELL); i <= floor(max(...xs) / CELL); i++) for (let j = floor(min(...ys) / CELL); j <= floor(max(...ys) / CELL); j++) {
      const key = i * 65536 + j, list = this.cells.get(key);
      if (list) list.push(one);
      else this.cells.set(key, [one]);
    }
  }

  /** Height of the roof over a place (m above the sea), or null. */
  heightAt(x: number, y: number): number | null {
    if (!this.has(x, y)) return null;
    let best: number | null = null;
    for (const { corners, planes, ground } of this.cells.get(floor(x / CELL) * 65536 + floor(y / CELL)) ?? []) {
      let inside = false;
      for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
        const [x1, y1] = corners[i], [x2, y2] = corners[j];
        if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) inside = !inside;
      }
      if (!inside) continue;
      const z = ground + min(...planes.map((p) => p[0] * (x - corners[0][0]) + p[1] * (y - corners[0][1]) + p[2]));
      if (best === null || z > best) best = z;
    }
    return best;
  }
}
