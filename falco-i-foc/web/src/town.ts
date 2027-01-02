// Buildings where there is no 3D city: houses with the outlines and roofs of public/towns/<place>.bin (scripts/build-towns.py),
// and the works of Vilanova (assets.ts). Walls and roofs are drawn by the shader: plaster, brick or stone with windows, tiles
// or slate. A picture of their heights from above gives their shadows, on the ground (terrain.ts) and on each other.
import * as THREE from 'three';
import { LAMP_LIGHT_GLSL, floodUniforms, nearLamps } from './citylights';
import { CLOUD_MAP_GLSL, cloudUniforms } from './clouds';
import { FALL_GLSL, pieces } from './collapse';
import { lite } from './device';

export const HOUSE = 0, BRICK = 1, WORKS = 2, SLATE = 3, STONE = 4, SHED = 5, MODERN = 6, FARM = 7, CIVIC = 8, LATER = 9;
/** Halls of about 1900: pale plaster between pilasters of brick, and tall windows under brick arches; roofs of tiles, or of pale sheets. */
export const HALL = 10, PALE_HALL = 11;
/** Added to a style: burnt out, with holes for windows. */
export const RUINED = 20;
/** A corner: x, y, and what is in the wall that begins there: 0 nothing, 1 windows, 2 all glass. */
export type Corner = [x: number, y: number, wall: number];
/** A roof is the lowest of its planes: a x + b y + c, from the first corner, m above the ground. */
export type Plane = [a: number, b: number, c: number];

const SIZE = lite ? 1024 : 3072, HIGHEST = 64;
const canvas = document.createElement('canvas');
canvas.width = canvas.height = SIZE;
const pen = canvas.getContext('2d', { willReadFrequently: true })!, picture = new THREE.CanvasTexture(canvas);
picture.colorSpace = THREE.NoColorSpace;
picture.flipY = false;
picture.format = THREE.RedFormat;
/** Where the picture is: middle x, y, half its side (m), and whether there is any. */
export const townUniforms = { uTown: { value: picture as THREE.Texture }, uTownRect: { value: new THREE.Vector4(0, 0, 1, 0) } };
/** Needs ATMOSPHERE_GLSL. */
export const TOWN_GLSL = /* glsl */ `
uniform sampler2D uTown;
uniform vec4 uTownRect;
float townHeight(vec2 p, float blur) { return textureLod(uTown, (p - uTownRect.xy) / (2.0 * uTownRect.z) + 0.5, blur).r * ${HIGHEST.toFixed(1)}; }
/** Share of the sunlight that reaches a place, up metres above the ground; y: of the sky. */
vec2 townLight(vec2 p, float up) {
  if (uTownRect.w < 0.5 || any(greaterThan(abs(p - uTownRect.xy), vec2(uTownRect.z * 0.99)))) return vec2(1.0);
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float flatway = max(length(SUN_DIR.xy), 1e-3), climb = max(SUN_DIR.z, 0.04) / flatway, away = 0.6 + 0.5 * dither, hidden = 0.0;
  vec2 to = SUN_DIR.xy / flatway;
  for (int i = 0; i < ${lite ? 14 : 24}; i++) {
    // Above all the roofs, or in full shade already.
    if (up + away * climb > ${HIGHEST.toFixed(1)} || hidden >= 1.0) break;
    hidden = max(hidden, smoothstep(0.0, 0.9 + 0.03 * away, townHeight(p + to * away, 0.6) - up - away * climb));
    away = away * ${lite ? '1.27 + 0.4' : '1.15 + 0.3'};
  }
  float cell = 2.0 * uTownRect.z / ${SIZE.toFixed(1)}, around = townHeight(p, log2(max(7.0 / cell, 1.0)));
  return vec2(1.0 - hidden, 1.0 - 0.5 * smoothstep(0.0, 9.0, around - up));
}`;

const { min, max, round } = Math;
/** Draws one building in the picture. */
/** The seed of the parts that make up a landmark (build-towns.py); the houses' are under 30000. */
const LANDMARK = 30777;
function within(corners: readonly Corner[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
    const [x1, y1] = corners[i], [x2, y2] = corners[j];
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) inside = !inside;
  }
  return inside;
}
function draw(corners: readonly Corner[], height: number): void {
  const { x, y, z } = townUniforms.uTownRect.value, k = SIZE / (2 * z);
  pen.fillStyle = `rgb(${round((min(height, HIGHEST) / HIGHEST) * 255)},0,0)`;
  pen.beginPath();
  for (const [cx, cy] of corners) pen.lineTo((cx - x + z) * k, (cy - y + z) * k);
  pen.fill();
}
/** The houses, and other buildings that somebody else draws: only for their shadows. */
let houses: [readonly Corner[], number][] = [];
const others = new Map<string, [readonly Corner[], number][]>();
function paint(): void {
  pen.globalCompositeOperation = 'source-over';
  pen.fillStyle = '#000';
  pen.fillRect(0, 0, SIZE, SIZE);
  // The higher of two that overlap.
  pen.globalCompositeOperation = 'lighten';
  if (townUniforms.uTownRect.value.w) for (const list of [houses, ...others.values()]) for (const [c, h] of list) draw(c, h);
  picture.needsUpdate = true;
}
const patch = document.createElement('canvas'), scrap = patch.getContext('2d')!;
/** Paints again the part of the picture round one building, and sends only that part. */
function reshade(corners: readonly Corner[], renderer: THREE.WebGLRenderer): void {
  const { x, y, z } = townUniforms.uTownRect.value, k = SIZE / (2 * z), px = (v: number) => (v + z) * k;
  const left = max(0, Math.floor(px(min(...corners.map((c) => c[0])) - x)) - 2), low = max(0, Math.floor(px(min(...corners.map((c) => c[1])) - y)) - 2);
  const w = min(SIZE, Math.ceil(px(max(...corners.map((c) => c[0])) - x)) + 2) - left, h = min(SIZE, Math.ceil(px(max(...corners.map((c) => c[1])) - y)) + 2) - low;
  if (w <= 0 || h <= 0) return;
  pen.save();
  pen.beginPath();
  pen.rect(left, low, w, h);
  pen.clip();
  pen.globalCompositeOperation = 'source-over';
  pen.fillStyle = '#000';
  pen.fillRect(left, low, w, h);
  pen.globalCompositeOperation = 'lighten';
  const inside = (c: Corner) => px(c[0] - x) > left - 80 && px(c[0] - x) < left + w + 80 && px(c[1] - y) > low - 80 && px(c[1] - y) < low + h + 80;
  for (const list of [houses, ...others.values()]) for (const [c, tall] of list) if (list !== houses || c.some(inside)) draw(c, tall);
  pen.restore();
  patch.width = w;
  patch.height = h;
  scrap.drawImage(canvas, left, low, w, h, 0, 0, w, h);
  const piece = new THREE.CanvasTexture(patch);
  piece.colorSpace = THREE.NoColorSpace;
  piece.flipY = false;
  piece.format = THREE.RedFormat;
  piece.generateMipmaps = false;
  piece.minFilter = THREE.LinearFilter;
  renderer.copyTextureToTexture(piece, picture, null, new THREE.Vector2(left, low));
  piece.dispose();
}
/** Buildings with a name, instead of those that had it. */
export function shadeOf(name: string, list: [readonly Corner[], number][]): void {
  if (list.length) others.set(name, list);
  else others.delete(name);
  paint();
}
/** Chooses the ground that the picture covers, with nothing on it. */
export function clearTown(x = 0, y = 0, half = 1, on = false): void {
  townUniforms.uTownRect.value.set(x, y, half, on ? 1 : 0);
  houses = [];
  others.clear();
  paint();
}

/** Collects buildings into one mesh. */
export class Builder {
  private at: number[] = [];
  private facing: number[] = [];
  private wall: number[] = [];
  private kind: number[] = [];

  private corner(x: number, y: number, z: number, n: readonly number[], u: number, v: number, top: number, long: number, kind: readonly number[]): void {
    this.at.push(x, y, z);
    this.facing.push(n[0], n[1], n[2]);
    this.wall.push(u, v, top, long);
    this.kind.push(kind[0], kind[1], kind[2]);
  }
  /** `ground`: its height; `from`: where the walls begin, above it. */
  add(corners: readonly Corner[], planes: readonly Plane[], ground: number, style: number, seed: number, from = -5): this {
    const [x0, y0] = corners[0], h = (p: Plane, x: number, y: number) => p[0] * (x - x0) + p[1] * (y - y0) + p[2];
    planes.forEach((p, i) => {
      // The part of the outline where this plane is the lowest.
      let part: Corner[] = corners.map((c) => [...c]);
      planes.forEach((q, j) => {
        if (i === j) return;
        const over = (c: Corner) => h(p, c[0], c[1]) - h(q, c[0], c[1]), next: Corner[] = [];
        part.forEach((a, k) => {
          const b = part[(k + 1) % part.length], da = over(a), db = over(b);
          if (da <= 1e-6) next.push(a);
          if ((da < -1e-6 && db > 1e-6) || (da > 1e-6 && db < -1e-6)) {
            const t = da / (da - db);
            // Where the outline leaves this part there is no wall, only the ridge.
            next.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, da < 0 ? -1 : a[2]]);
          }
        });
        part = next;
      });
      if (part.length < 3) return;
      const n = new THREE.Vector3(-p[0], -p[1], 1).normalize().toArray(), sloping = Math.hypot(p[0], p[1]) > 0.09 ? 1 : 0;
      const dots = part.map((c) => new THREE.Vector2(c[0], c[1]));
      for (const t of THREE.ShapeUtils.triangulateShape(dots, [])) {
        const [a, b, c] = t.map((k) => dots[k]), turned = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) < 0;
        for (const q of turned ? [a, c, b] : [a, b, c]) this.corner(q.x, q.y, ground + h(p, q.x, q.y), n, p[0], p[1], h(p, q.x, q.y), 0, [style, seed, 3 + sloping]);
      }
      part.forEach((a, k) => {
        if (a[2] < 0) return;
        const b = part[(k + 1) % part.length], dx = b[0] - a[0], dy = b[1] - a[1], long = Math.hypot(dx, dy);
        // The whole wall that this is a piece of, so that the windows go on across the ridge.
        const own = corners.findIndex((c, m) => { const d = corners[(m + 1) % corners.length], ex = d[0] - c[0], ey = d[1] - c[1], l = Math.hypot(ex, ey) || 1, off = (q: Corner) => Math.abs((q[0] - c[0]) * ey - (q[1] - c[1]) * ex) / l, on = ((a[0] + b[0]) / 2 - c[0]) * ex + ((a[1] + b[1]) / 2 - c[1]) * ey; return off(a) < 0.03 && off(b) < 0.03 && on > 0 && on < l * l; });
        if (long < 0.05 || own < 0) return;
        const c = corners[own], d = corners[(own + 1) % corners.length], all = Math.hypot(d[0] - c[0], d[1] - c[1]), u0 = Math.hypot(a[0] - c[0], a[1] - c[1]), u1 = u0 + long;
        const ha = h(p, a[0], a[1]), hb = h(p, b[0], b[1]), eave = min(...planes.map((q) => min(h(q, c[0], c[1]), h(q, d[0], d[1])))), face = [dy / long, -dx / long, 0], kind = [style, seed, c[2]];
        const put = (q: Corner, u: number, v: number) => this.corner(q[0], q[1], ground + v, face, u, v, eave, all, kind);
        put(a, u0, from); put(b, u1, from); put(b, u1, hb);
        put(a, u0, from); put(b, u1, hb); put(a, u0, ha);
      });
    });
    return this;
  }
  /** Corners so far. */
  get count(): number {
    return this.at.length / 3;
  }
  get empty(): boolean {
    return !this.at.length;
  }
  mesh(): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.at, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.facing, 3));
    g.setAttribute('aWall', new THREE.Float32BufferAttribute(this.wall, 4));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.kind, 3));
    return new THREE.Mesh(g, townMaterial);
  }
}

/** Walls and roofs of all kinds. */
export const townMaterial = new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 });
townMaterial.onBeforeCompile = (shader) => {
  Object.assign(shader.uniforms, floodUniforms, cloudUniforms, townUniforms, { uLamps: nearLamps });
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec4 aWall;\nattribute vec3 aKind;\nvarying vec4 vWall;\nflat varying vec3 vKind;\nvarying vec3 vTown;\nvarying vec3 vFace;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = aWall;\nvKind = aKind;\nvTown = (modelMatrix * vec4(position, 1.0)).xyz;\nvFace = mat3(modelMatrix) * normal;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
varying vec4 vWall;
flat varying vec3 vKind;
varying vec3 vTown;
varying vec3 vFace;
float gleam = 0.0, lit = 0.0;
float tHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float tNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(tHash(i), tHash(i + vec2(1, 0)), f.x), mix(tHash(i + vec2(0, 1)), tHash(i + vec2(1, 1)), f.x), f.y); }
/** 1 inside a rectangle round 0, with edges as soft as a pixel. */
float slab(vec2 p, vec2 halfSize, vec2 soft) { vec2 d = smoothstep(halfSize + soft, halfSize - soft, abs(p)); return d.x * d.y; }
/** Rows this wide (m): darker at their edge; gone where they are thinner than a pixel. */
float rows(float x, float wide, float pixel) { return mix(1.0, 0.72 + 0.4 * abs(sin(3.14159 * x / wide)), smoothstep(0.5, 0.2, pixel / wide)); }`)
    .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${LAMP_LIGHT_GLSL}\n${CLOUD_MAP_GLSL}\n${TOWN_GLSL}`)
    .replace('#include <map_fragment>', `{
      bool burnt = vKind.x > 19.5;
      float style = burnt ? vKind.x - 20.0 : vKind.x, seed = vKind.y, dice = tHash(vec2(seed, 3.0)), dice2 = tHash(vec2(seed, 7.0));
      // Homes: old ones, and those of 1920 to 1956. Farms, and schools, churches and offices of the town.
      bool later = style == 9.0, home = style == 0.0 || later, farm = style == 7.0, civic = style == 8.0, hall = style == 10.0 || style == 11.0;
      float blotch = tNoise(vTown.xy * 0.23 + vTown.z * 0.31 + seed) * 0.6 + tNoise(vTown.xy * 1.3 + vTown.z * 1.1) * 0.4;
      vec3 c;
      if (vKind.z > 4.5) {
        // Broken masonry: brick, stone, plaster and dust.
        float bit = tHash(floor(vTown.xy * 6.1) + floor(vTown.z * 7.3) * 7.0 + seed), near = smoothstep(0.35, 0.08, max(fwidth(vTown.x), fwidth(vTown.y)));
        c = mix(vec3(0.33, 0.275, 0.215), bit < 0.25 ? vec3(0.27, 0.15, 0.1) : bit < 0.75 ? vec3(0.4, 0.355, 0.29) : vec3(0.22, 0.185, 0.15), 0.6 * near) * (0.55 + 0.7 * blotch);
      } else if (vKind.z > 2.5) {
        bool sloping = vKind.z > 3.5;
        vec2 down = sloping ? normalize(vWall.xy) : vec2(1.0, 0.0);
        float along = dot(vTown.xy, vec2(-down.y, down.x)), fall = dot(vTown.xy, down) * sqrt(1.0 + dot(vWall.xy, vWall.xy));
        float pa = fwidth(along), pf = fwidth(fall);
        if (style == 3.0 || style == 4.0) {
          // Slate, or the gravel of a terrace.
          vec2 tile = vec2(along * 2.6 + 0.5 * mod(floor(fall * 3.2), 2.0), fall * 3.2);
          c = sloping ? vec3(0.085, 0.092, 0.108) * (0.8 + 0.45 * mix(0.5, tHash(floor(tile)), smoothstep(0.35, 0.12, max(pa, pf)))) * rows(fall, 0.31, pf) : vec3(0.27, 0.26, 0.245);
          c *= 0.78 + 0.44 * blotch;
          gleam = sloping ? 0.35 : 0.0;
          if (sloping && style == 3.0) {
            // A row of windows in the roof.
            vec2 at = vec2((fract(along / 3.3) - 0.5) * 3.3, (vWall.z - 16.6) / max(length(vWall.xy), 0.1));
            float frame = slab(at, vec2(0.52, 0.72), vec2(pa, pf)), glass = slab(at, vec2(0.38, 0.58), vec2(pa, pf));
            c = mix(mix(c, vec3(0.3, 0.29, 0.27), frame), vec3(0.03, 0.04, 0.05), glass);
            gleam = max(gleam, glass * 0.85);
            lit = glass * step(0.6, tHash(vec2(floor(along / 3.3), seed)));
          }
        } else if (sloping) {
          vec3 clay = mix(vec3(0.31, 0.19, 0.13), vec3(0.45, 0.33, 0.235), dice);
          if (hall) clay = style == 11.0 ? vec3(0.56, 0.55, 0.51) : mix(vec3(0.31, 0.18, 0.125), vec3(0.37, 0.24, 0.17), tHash(vec2(floor(along / 4.0), seed)));
          if (style == 1.0 || style == 2.0) clay = vec3(0.19, 0.115, 0.085);
          if (style == 5.0) clay = vec3(0.13, 0.12, 0.12);
          if (style == 6.0) clay = mix(vec3(0.36, 0.18, 0.1), vec3(0.42, 0.27, 0.17), dice);
          if (later) clay = mix(vec3(0.33, 0.16, 0.095), vec3(0.4, 0.22, 0.14), dice);
          if (style == 14.0) clay = vec3(0.4, 0.06, 0.04);
          if (farm) clay = mix(vec3(0.27, 0.19, 0.125), vec3(0.34, 0.26, 0.18), dice);
          // Each tile its own shade; lichen and soot in patches.
          vec2 tile = vec2(along / 0.24, fall / 0.4);
          c = clay * (0.72 + 0.5 * mix(0.5, tHash(floor(tile)), smoothstep(0.3, 0.1, max(pa, pf)))) * rows(along, 0.24, pa);
          c = mix(c, style == 11.0 ? vec3(0.36, 0.34, 0.3) : vec3(0.2, 0.17, 0.12), (style == 11.0 ? 0.3 : 0.6) * smoothstep(0.4, 0.8, blotch));
        } else {
          c = home || farm ? mix(later ? vec3(0.4, 0.22, 0.15) : vec3(0.36, 0.23, 0.165), vec3(0.47, 0.425, 0.355), step(later ? 0.65 : 0.45, dice)) : civic ? vec3(0.33, 0.315, 0.29) : style == 13.0 ? vec3(0.56, 0.54, 0.5) : style == 14.0 ? vec3(0.34, 0.055, 0.04) : style == 6.0 ? mix(vec3(0.42, 0.4, 0.37), vec3(0.4, 0.22, 0.15), step(0.62, dice)) : vec3(0.25, 0.235, 0.215);
          c *= 0.7 + 0.55 * blotch;
        }
      } else {
        float u = vWall.x, v = vWall.y, top = max(vWall.z, 2.0), all = vWall.w;
        vec2 px = vec2(fwidth(u), fwidth(v)) * 0.6 + 1e-3;
        bool works = style == 1.0 || style == 2.0 || hall;
        if (style == 0.0) {
          // Whitewash on most, as the photos of 1908 to 1930 have them; then cream, ochre and a few of a faded red.
          c = dice < 0.5 ? mix(vec3(0.76, 0.73, 0.66), vec3(0.68, 0.64, 0.56), dice2) : dice < 0.76 ? vec3(0.69, 0.61, 0.47) : dice < 0.94 ? vec3(0.62, 0.48, 0.3) : vec3(0.52, 0.32, 0.23);
          if (vKind.z < 0.5 && dice2 < 0.7) {
            // A party wall is left in its rubble.
            vec2 b = vec2(u / 0.42 + tHash(vec2(floor(v / 0.24), 1.0)), v / 0.24);
            float joint = min(min(fract(b.x), 1.0 - fract(b.x)) * 0.42, min(fract(b.y), 1.0 - fract(b.y)) * 0.24);
            c = vec3(0.47, 0.405, 0.315) * mix(1.0, (0.72 + 0.56 * tHash(floor(b))) * (0.78 + 0.22 * smoothstep(0.01, 0.05, joint)), smoothstep(0.2, 0.05, max(px.x, px.y)));
          }
        } else if (later) {
          // Smooth plaster: cream, white, pale green, pink.
          c = dice < 0.35 ? vec3(0.7, 0.62, 0.46) : dice < 0.65 ? vec3(0.74, 0.72, 0.66) : dice < 0.82 ? vec3(0.52, 0.57, 0.47) : vec3(0.66, 0.46, 0.37);
          if (vKind.z < 0.5) c = mix(c, vec3(0.4, 0.21, 0.13), 0.6);
        } else if (farm) c = mix(vec3(0.4, 0.33, 0.24), vec3(0.72, 0.69, 0.62), step(0.55, dice));
        else if (civic) c = mix(vec3(0.6, 0.53, 0.41), vec3(0.68, 0.64, 0.55), dice);
        else if (style == 1.0) c = vec3(0.32, 0.135, 0.08);
        else if (style == 2.0) c = vec3(0.66, 0.61, 0.5);
        else if (hall) c = mix(vec3(0.7, 0.645, 0.535), vec3(0.64, 0.56, 0.43), dice2);
        else if (style == 5.0) c = vec3(0.3, 0.27, 0.23);
        else if (style == 6.0) c = mix(mix(vec3(0.74, 0.72, 0.68), vec3(0.68, 0.58, 0.44), step(0.6, dice)), vec3(0.6, 0.47, 0.34), step(0.86, dice));
        else if (style == 12.0) c = vec3(0.52, 0.425, 0.29);
        else if (style == 13.0) c = vec3(0.76, 0.74, 0.69);
        else if (style == 14.0) c = vec3(0.4, 0.06, 0.04);
        else c = vec3(0.39, 0.372, 0.34);
        if (style == 1.0) {
          vec2 b = vec2(u / 0.29 + 0.5 * mod(floor(v / 0.075), 2.0), v / 0.075);
          c *= mix(1.0, 0.75 + 0.5 * tHash(floor(b)), smoothstep(0.12, 0.03, max(px.x, px.y)));
          c *= 0.8 + 0.4 * tHash(floor(b / vec2(5.0, 14.0)));
        }
        if (style == 3.0 || style == 4.0 || style == 12.0) {
          float row = floor(v / 0.24);
          vec2 b = vec2(u / 0.46 + tHash(vec2(row, 1.0)), v / 0.24);
          float joint = min(min(fract(b.x), 1.0 - fract(b.x)) * 0.46, min(fract(b.y), 1.0 - fract(b.y)) * 0.24);
          c *= mix(1.0, (0.84 + 0.32 * tHash(floor(b))) * (0.82 + 0.18 * smoothstep(0.008, 0.03, joint)), smoothstep(0.16, 0.05, max(px.x, px.y)));
        }
        if (civic || (farm && dice < 0.55)) {
          // Dressed stone up to the first floor, or a farm's rubble.
          vec2 size = farm ? vec2(0.38, 0.22) : vec2(0.9, 0.42);
          float row = floor(v / size.y), joint;
          vec2 b = vec2(u / size.x + (farm ? tHash(vec2(row, 1.0)) : 0.5 * mod(row, 2.0)), v / size.y);
          joint = min(min(fract(b.x), 1.0 - fract(b.x)) * size.x, min(fract(b.y), 1.0 - fract(b.y)) * size.y);
          c *= mix(1.0, (farm ? 0.75 + 0.5 * tHash(floor(b)) : 0.94 + 0.12 * tHash(floor(b))) * (0.75 + 0.25 * smoothstep(0.01, 0.04, joint)), (farm ? 1.0 : step(v, 4.2)) * smoothstep(0.16, 0.05, max(px.x, px.y)));
        }
        // Damp from below, soot and rust that the rain washes down from the eaves.
        float streak = tNoise(vec2(u * 1.7 + seed, v * 0.12));
        c *= 0.8 + 0.4 * blotch;
        c *= 1.0 - (style == 6.0 ? 0.35 : later || civic || hall ? 0.6 : 0.75) * (0.4 * smoothstep(1.8, 0.0, v + blotch) + 0.38 * streak * smoothstep(3.5, 0.0, top - v));
        // The plaster has come off here and there.
        if ((style == 0.0 && vKind.z > 0.5) || style == 2.0) c = mix(c, vec3(0.42, 0.33, 0.24), 0.6 * smoothstep(0.76, 0.82, tNoise(vec2(u, v) * 0.55 + seed * 1.7)));
        vec3 pane = vec3(0.035, 0.042, 0.047);
        if (vKind.z > 1.5) {
          // Glazing from side to side, in small panes.
          vec2 g = abs(fract(vec2(u / 0.8, v / 0.7)) - 0.5);
          float bars = max(smoothstep(0.44, 0.47, g.x), smoothstep(0.43, 0.46, g.y));
          c = mix(mix(vec3(0.17, 0.2, 0.2), vec3(0.075, 0.09, 0.095), tHash(floor(vec2(u / 0.8, v / 0.7)))), vec3(0.16, 0.13, 0.11), mix(0.15, bars, smoothstep(0.4, 0.1, px.x)));
          gleam = 0.7;
        } else if (vKind.z > 0.5 && style == 13.0) {
          // A bell tower: an arch open at the top, edges and courses of stone.
          vec2 p = vec2(u - all * 0.5, v - (top - 2.6));
          float arch = p.y > 0.3 ? length(p - vec2(0.0, 0.3)) : abs(p.x), inside = step(-1.25, p.y), ring = smoothstep(0.95 + px.x, 0.95, arch) * inside, hole = smoothstep(0.66 + px.x, 0.66, arch) * inside;
          float edge = min(u, all - u), course = min(abs(v - (top - 0.15)), abs(v - (top - 4.3)));
          c = mix(c, vec3(0.5, 0.48, 0.45), max(ring, max(smoothstep(0.34 + px.x, 0.3, edge), smoothstep(0.2 + px.y, 0.15, course))));
          c = mix(c, pane, hole);
          // The bell.
          c = mix(c, vec3(0.13, 0.12, 0.08), hole * smoothstep(0.36 + px.x, 0.34, abs(p.x) - 0.12 * p.y + 0.06) * step(-0.75, p.y) * step(p.y, 0.1));
        } else if (vKind.z > 0.5 && style < 12.5 && all > 2.2 && v < top - 0.3) {
          float storey = hall ? 6.0 : works ? 4.4 : civic ? 4.3 : style == 5.0 ? 3.4 : style == 6.0 ? 3.0 : 3.15, floors = max(floor(top / storey + 0.25), 1.0), tall = burnt ? storey : top / floors, level = floor(v / tall);
          float bay = works ? 4.2 : farm ? 4.6 + dice2 : civic ? 3.4 : later ? 3.3 + 0.7 * dice2 : style == 0.0 ? 2.9 + 0.8 * dice2 : style == 6.0 ? 3.6 + 0.8 * dice2 : 3.3, bays = max(floor(all / bay), 1.0), wide = all / bays, number = floor(u / wide);
          vec2 p = vec2((fract(u / wide) - 0.5) * wide, (fract(v / tall) - 0.5) * tall);
          float own = tHash(vec2(number + seed * 3.1, level + 11.0));
          vec2 size = hall ? vec2(0.95, min(1.9, tall * 0.31)) : works ? vec2(1.35, min(1.45, tall * 0.34)) : farm ? vec2(0.36, 0.42) : civic ? vec2(0.66, min(1.35, tall * 0.32)) : later ? vec2(own < 0.5 ? 0.8 : 0.55, 0.72) : style == 0.0 ? vec2(0.48, level == 1.0 ? 1.05 : 0.72) : style == 6.0 ? vec2(own < 0.6 ? 1.15 : 0.6, own < 0.6 ? 1.05 : 0.62) : vec2(0.52, 0.78);
          p.y -= works ? -0.1 : 0.1;
          bool door = (home || (farm && number == floor(bays * dice2))) && level == 0.0;
          if (farm && door) { size = vec2(1.3, min(1.45, tall * 0.42)); p.y += tall * 0.5 - size.y - 0.1; }
          else if (door) { size = own < 0.35 ? vec2(0.95, 1.15) : vec2(0.55, 1.1); p.y += tall * 0.5 - 1.2; }
          bool there = door || own < (farm ? 0.6 : 0.93);
          if (there) {
            // Arched where the bay is wide.
            float arch = (works && style == 1.0) || (farm && door) ? 0.35 * p.x * p.x : hall ? 0.38 * p.x * p.x : style == 0.0 && door && own < 0.35 ? 0.5 * p.x * p.x : civic && dice > 0.5 ? 0.6 * p.x * p.x : 0.0;
            float frame = slab(p + vec2(0.0, arch), size + (hall ? 0.34 : 0.16), px), hole = slab(p + vec2(0.0, arch), size, px);
            vec3 trim = hall ? vec3(0.36, 0.165, 0.1) * (0.8 + 0.4 * tHash(floor(vec2(u / 0.29, v / 0.075)))) : home || civic ? mix(c * 1.25, vec3(0.62, 0.58, 0.5), 0.5) : style == 1.0 ? c * 0.65 : style == 2.0 ? c * 1.2 : vec3(0.5, 0.48, 0.44);
            c = mix(c, trim, frame * (1.0 - hole));
            vec3 fill = pane * (0.7 + 0.8 * own);
            if (works) {
              vec2 g = abs(fract(p / vec2(0.54, 0.48)) - 0.5);
              fill = mix(fill, vec3(0.2, 0.18, 0.15), max(smoothstep(0.42, 0.46, g.x), smoothstep(0.42, 0.46, g.y)) * smoothstep(0.3, 0.08, px.x) + 0.12);
            } else if (door) fill = mix(vec3(0.13, 0.075, 0.04), vec3(0.08, 0.1, 0.07), step(0.5, dice2));
            else if (home && own < 0.55) {
              // Louvred shutters, closed.
              fill = (dice2 < 0.4 ? vec3(0.1, 0.15, 0.09) : dice2 < 0.75 ? vec3(0.2, 0.12, 0.07) : vec3(0.32, 0.3, 0.26)) * rows(v, 0.12, px.y);
            } else fill = mix(fill, vec3(0.5, 0.48, 0.44), 0.8 * smoothstep(0.05 + px.x, 0.02, abs(p.x)));
            if (burnt && hole > 0.5) discard;
            // In the thickness of the wall: shaded from above.
            fill *= 0.6 + 0.4 * smoothstep(0.0, 0.5, size.y - p.y);
            c = mix(c, fill, hole);
            gleam = door || (home && own < 0.55) ? 0.0 : hole * 0.8;
            lit = !works && !home && !farm && own < 0.42 ? hole : 0.0;
            if (style == 6.0 && level > 0.5 && dice2 > 0.35) {
              // Terraces from side to side: the slab, the shade under it and a railing of glass or bars.
              float foot = p.y + tall * 0.5;
              c *= 1.0 - 0.5 * smoothstep(1.0, 0.0, tall - foot);
              c = mix(c, dice < 0.5 ? vec3(0.72, 0.71, 0.68) : mix(vec3(0.16, 0.22, 0.24), c, 0.35), 0.85 * smoothstep(1.05 + px.y, 1.0, foot));
              c = mix(c, vec3(0.74, 0.72, 0.68), smoothstep(0.2 + px.y, 0.16, foot));
              gleam *= smoothstep(1.0, 1.1, foot);
              lit *= smoothstep(1.0, 1.1, foot);
            }
            // Tall houses of the old town have one on every floor.
            if ((style == 0.0 && dice > 0.3 && (level == 1.0 || (level > 1.0 && top > 9.5))) || (later && level > 0.5 && dice2 > 0.5)) {
              // A balcony: its slab, the railing and the shadow below.
              float slabAt = p.y + size.y + 0.05;
              c = mix(c, vec3(0.5, 0.47, 0.4), slab(vec2(p.x, slabAt), vec2(size.x + 0.4, 0.07), px));
              c *= 1.0 - 0.45 * slab(vec2(p.x, slabAt + 0.32), vec2(size.x + 0.4, 0.25), px + 0.1);
              c = mix(c, vec3(0.04), 0.55 * slab(vec2(p.x, slabAt - 0.5), vec2(size.x + 0.4, 0.45), px) * mix(0.5, step(0.6, fract(u / 0.13)), smoothstep(0.1, 0.03, px.x)));
            }
          }
          // Pilasters and a course of stone at each floor, on the works and the hotel.
          if (works || civic) {
            float edge = min(fract(u / wide), 1.0 - fract(u / wide)) * wide, course = abs(fract(v / tall + 0.5) - 0.5) * tall;
            if (hall) {
              // Brick: pilasters, a foot, and under the eaves a band with teeth.
              float under = top - v, tooth = mix(0.5, step(0.5, fract(u / 0.6)), smoothstep(0.3, 0.1, px.x));
              float bricks = max(max(smoothstep(0.3 + px.x, 0.26, edge), smoothstep(0.7 + px.y, 0.65, v)), max(smoothstep(0.5 + px.y, 0.45, under), tooth * smoothstep(0.85 + px.y, 0.8, under)));
              c = mix(c, vec3(0.37, 0.17, 0.105) * (0.75 + 0.5 * mix(0.5, tHash(floor(vec2(u / 0.29 + 0.5 * mod(floor(v / 0.075), 2.0), v / 0.075))), smoothstep(0.12, 0.03, px.y))), step(0.0, under) * bricks);
            } else c *= 1.0 + 0.16 * smoothstep(0.34 + px.x, 0.3, edge) - 0.3 * smoothstep(0.1 + px.x, 0.0, abs(edge - 0.4));
            if (!hall) c *= 1.0 + 0.14 * smoothstep(0.2 + px.y, 0.15, course) - 0.28 * smoothstep(0.1 + px.y, 0.0, abs(course - 0.25));
          }
        }
        if (burnt) c *= mix(0.3, 0.85, smoothstep(0.25, 0.75, tNoise(vec2(u * 0.35 + seed, v * 0.3))));
        else {
        // The eaves: a pale moulding, and their shadow.
        c *= 1.0 - 0.42 * smoothstep(0.75, 0.2, top - v) * step(v, top);
        c = mix(c, c * 1.9, smoothstep(0.2 + px.y, 0.15, abs(top - v)));
        }
      }
      c *= 1.0 - 0.25 * uAtm[3].z;
      c = mix(c, vec3(0.78, 0.82, 0.88), uAtm[3].y * 0.85 * smoothstep(0.5, 0.9, vFace.z));
      diffuseColor.rgb = c;
    }`)
    .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.18, gleam);')
    .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      vec2 share = townLight(vTown.xy + normalize(vFace).xy * 1.6, vKind.z > 2.5 ? vWall.z + 0.4 : vWall.y);
      reflectedLight.directDiffuse *= share.x;
      reflectedLight.directSpecular *= share.x;
      reflectedLight.indirectDiffuse *= share.y;`)
    .replace('#include <opaque_fragment>', `outgoingLight *= 1.0 - 0.58 * cloudShade(vTown);
      if (cityNight() > 0.0) outgoingLight += cityNight() * (0.45 * lampLight(vTown) * (0.1 + 1.4 * diffuseColor.rgb) + 0.16 * floodLight(vTown, diffuseColor.rgb) * (vKind.z > 2.5 ? 0.15 : mix(1.0, 0.35, smoothstep(0.0, 14.0, vWall.y))) + lit * vec3(1.0, 0.62, 0.28) * 0.9);
      #include <opaque_fragment>`);
};

/** The same, for the pieces of houses that come down. */
const clock = { value: 0 }, fallingMaterial = townMaterial.clone();
fallingMaterial.side = THREE.DoubleSide;
fallingMaterial.onBeforeCompile = (shader, renderer) => {
  townMaterial.onBeforeCompile(shader, renderer);
  shader.uniforms.uClock = clock;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${FALL_GLSL}`)
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normal, moved = position;\nfalling(moved, objectNormal);')
    .replace('#include <begin_vertex>', 'vec3 transformed = moved;')
    .replace('vTown = (modelMatrix * vec4(position, 1.0)).xyz;', 'vTown = (modelMatrix * vec4(moved, 1.0)).xyz;')
    .replace('vFace = mat3(modelMatrix) * normal;', 'vFace = mat3(modelMatrix) * objectNormal;');
};
fallingMaterial.customProgramCacheKey = () => 'falling';

/** A house: what it is like, where its corners are in the mesh of its block, and how it is. */
export interface House {
  corners: Corner[];
  planes: Plane[];
  ground: number;
  style: number;
  seed: number;
  tall: number;
  /** Middle and m² of ground. */
  x: number;
  y: number;
  size: number;
  mesh?: THREE.Mesh;
  from: number;
  count: number;
  /** 1 = whole, 0 = down. */
  hp: number;
  burnt: boolean;
  /** As drawn before anything happened to it. */
  was?: { at: Float32Array; kind: Float32Array };
  shadow?: [readonly Corner[], number];
}
/** Houses that can be down at once; from then on they only burn. */
const MOST_DOWN = lite ? 16 : 60;

/** Where there is a file, and half the side of the ground that it covers (m). */
const TOWNS: Record<string, [half: number, x?: number, y?: number]> = { vilanova: [1700], guixols: [1700, -750, 900], costabrava: [2600, -1500, -200], nuria: [230, 30, 20], mallorca: [900, -2550, -2000], 'mallorca-today': [3450, -400, 300] };
/** Where the numbers of a file are counted from, if not from the middle of the battle (m). */
const SHIFT: Record<string, [number, number]> = { costabrava: [-1500, 0], mallorca: [-400, 300], 'mallorca-today': [-400, 300] };
/** Beside a battle, and not under it: where the numbers are counted from (UTM, m). They throw no shade. */
const AT: Record<string, [number, number]> = { hospitalet: [425600, 4579100] };
export const hasTown = (place: string): boolean => place in TOWNS;

/** The houses of a place. */
export class Town extends THREE.Group {
  private gone = false;
  /** Where something of ours stands instead (lighthouses.ts): x, y and how far around. Its shade stays. */
  taken: [x: number, y: number, r: number][] = [];
  /** Height above sea level of the roofs near each place, by squares of 24 m. */
  private readonly cells = new Map<number, House[]>();
  private readonly hurt = new Set<House>();
  private readonly heaps: THREE.Mesh[] = [];
  /** Those that are coming down, for their dust. */
  readonly falling: { house: House; age: number }[] = [];

  /** `origin`: of the battle; for a town that lies at a place of its own, off to a side (AT). */
  constructor(private readonly place: string, private readonly origin?: [number, number]) {
    super();
    if (place in AT) return;
    const [half, x = 0, y = 0] = TOWNS[place];
    clearTown(x, y, half, true);
  }
  async load(): Promise<void> {
    const res = await fetch(`${import.meta.env.BASE_URL}towns/${this.place}.bin`);
    if (!res.ok) throw new Error(`${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer()), packed = bytes[0] === 0x1f && bytes[1] === 0x8b && this.place in AT;
    const d = new Int16Array(packed ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : bytes.buffer);
    const far = AT[this.place], [east, north] = far && this.origin ? [far[0] - this.origin[0], far[1] - this.origin[1]] : (SHIFT[this.place] ?? [0, 0]), blocks = new Map<string, Builder>(), members = new Map<Builder, House[]>();
    if (this.gone) return;
    for (let i = 0; i < d.length; ) {
      const [n, k, style, seed, g, tall] = d.subarray(i, i + 6), planes: Plane[] = [], corners: Corner[] = [], ground = g / 10;
      i += 6;
      for (let j = 0; j < k; j++, i += 3) planes.push([d[i] / 1000, d[i + 1] / 1000, d[i + 2] / 10]);
      for (let j = 0; j < n; j++, i += 3) corners.push([d[i] / 10 + east, d[i + 1] / 10 + north, d[i + 2]]);
      const midst = (c: 0 | 1) => corners.reduce((s, p) => s + p[c], 0) / n;
      if (this.taken.some(([x, y, r]) => Math.hypot(midst(0) - x, midst(1) - y) < r)) {
        if (!far) houses.push([corners, tall / 10]);
        continue;
      }
      const key = `${Math.floor(corners[0][0] / 450)} ${Math.floor(corners[0][1] / 450)}`;
      if (!blocks.has(key)) blocks.set(key, new Builder());
      const block = blocks.get(key)!, from = block.count, m = corners.length;
      block.add(corners, planes, ground, style, seed);
      const house: House = {
        corners, planes, ground, style, seed, tall: tall / 10, from, count: block.count - from, hp: 1, burnt: false,
        x: corners.reduce((s, c) => s + c[0], 0) / m, y: corners.reduce((s, c) => s + c[1], 0) / m,
        size: Math.abs(corners.reduce((s, a, j) => s + a[0] * corners[(j + 1) % m][1] - corners[(j + 1) % m][0] * a[1], 0)) / 2,
      };
      if (!far) houses.push((house.shadow = [corners, tall / 10]));
      this.note(house);
      members.set(block, [...(members.get(block) ?? []), house]);
    }
    if (!far) paint();
    for (const b of blocks.values()) {
      if (b.empty) continue;
      const mesh = b.mesh();
      for (const h of members.get(b)!) h.mesh = mesh;
      this.add(mesh);
    }
  }
  private note(one: House): void {
    const xs = one.corners.map((c) => c[0]), ys = one.corners.map((c) => c[1]);
    for (let i = Math.floor(min(...xs) / 24); i <= Math.floor(max(...xs) / 24); i++) for (let j = Math.floor(min(...ys) / 24); j <= Math.floor(max(...ys) / 24); j++) {
      const key = i * 4096 + j;
      if (!this.cells.has(key)) this.cells.set(key, []);
      this.cells.get(key)!.push(one);
    }
  }
  /** Where each building stands, and the height of its ground. */
  feet(): [x: number, y: number, ground: number][] {
    return this.all().map(({ corners, ground }) => [corners[0][0], corners[0][1], ground]);
  }
  /** All of them, once each. */
  all(): House[] {
    return [...new Set([...this.cells.values()].flat())];
  }
  /** The highest house over a place. */
  houseAt(x: number, y: number): House | null {
    let best: House | null = null, high = -Infinity;
    for (const h of this.cells.get(Math.floor(x / 24) * 4096 + Math.floor(y / 24)) ?? []) {
      const z = within(h.corners, x, y) ? this.topOf(h, x, y) : -Infinity;
      if (z > high) [best, high] = [h, z];
    }
    return best;
  }
  private topOf({ ground, planes, corners, hp }: House, x: number, y: number): number {
    return ground + (hp > 0 ? min(...planes.map((p) => p[0] * (x - corners[0][0]) + p[1] * (y - corners[0][1]) + p[2])) : 1.4);
  }
  /** Height of the roof over a place, if there is any; of the rubble, where a house has come down. */
  roofAt(x: number, y: number): number | null {
    const h = this.houseAt(x, y);
    return h && this.topOf(h, x, y);
  }
  /** Houses with their middle this near, the nearest first. */
  around(x: number, y: number, reach: number): House[] {
    const found = new Set<House>();
    for (let i = Math.floor((x - reach) / 24); i <= Math.floor((x + reach) / 24); i++) for (let j = Math.floor((y - reach) / 24); j <= Math.floor((y + reach) / 24); j++) for (const h of this.cells.get(i * 4096 + j) ?? []) found.add(h);
    const d = (h: House) => Math.hypot(h.x - x, h.y - y);
    return [...found].filter((h) => d(h) < reach).sort((a, b) => d(a) - d(b));
  }

  // ---- Damage ----
  private keep(h: House): THREE.BufferAttribute[] {
    const { position, aKind } = h.mesh!.geometry.attributes as Record<string, THREE.BufferAttribute>;
    h.was ??= { at: (position.array as Float32Array).slice(h.from * 3, (h.from + h.count) * 3), kind: (aKind.array as Float32Array).slice(h.from * 3, (h.from + h.count) * 3) };
    this.hurt.add(h);
    return [position, aKind] as THREE.BufferAttribute[];
  }
  private send(a: THREE.BufferAttribute, h: House): void {
    a.addUpdateRange(h.from * 3, h.count * 3);
    a.needsUpdate = true;
  }
  /** Burnt out: black, with holes for windows. */
  char(h: House): void {
    if (h.burnt || h.hp <= 0 || !h.mesh) return;
    h.burnt = true;
    const [, kind] = this.keep(h);
    for (let i = h.from; i < h.from + h.count; i++) kind.setX(i, h.style + RUINED);
    this.send(kind, h);
  }
  /** Down it comes, from the side of the explosion. */
  collapse(h: House, blow: THREE.Vector3): boolean {
    if (h.hp <= 0 || !h.mesh || h.tall < 2.5) return false;
    if (this.heaps.length >= MOST_DOWN) return this.char(h), false;
    h.hp = 0;
    const [at] = this.keep(h);
    // Its place in the mesh of the block shrinks to nothing.
    for (let i = h.from; i < h.from + h.count; i++) at.setXYZ(i, h.x, h.y, h.ground - 50);
    this.send(at, h);
    const heap = pieces(h.corners, h.planes, h.ground, h.style, h.seed, blow, clock.value, fallingMaterial);
    this.heaps.push(heap);
    this.add(heap);
    this.falling.push({ house: h, age: 0 });
    if (h.shadow) h.shadow[1] = 1.5;
    // A tower or a dome is made of several parts, one on another: they fall together, and with the house under them.
    for (const o of this.around(h.x, h.y, 30)) if (o.seed === LANDMARK && o.hp > 0 && (within(h.corners, o.x, o.y) || (h.seed === LANDMARK && Math.hypot(o.x - h.x, o.y - h.y) < 4))) this.collapse(o, blow);
    return true;
  }
  /** An explosion this big (m) at a place: hurts the house there, or the nearest wall. The house, if there is one. */
  blast(at: THREE.Vector3, size: number): House | null {
    const h = this.houseAt(at.x, at.y) ?? this.around(at.x, at.y, 14).find((o) => o.hp > 0 && Math.hypot(o.x - at.x, o.y - at.y) < Math.sqrt(o.size) * 0.5 + 4) ?? null;
    if (!h || h.hp <= 0) return h;
    // Large buildings take more.
    h.hp -= (size / 15) ** 2 / Math.max(1, Math.min(4, h.size / 260));
    if (h.hp <= 0.02) {
      h.hp = 1;
      this.collapse(h, at);
    }
    // The nearest ones lose their glass and their colour.
    if (size >= 15) for (const o of this.around(at.x, at.y, size * 0.9)) if (o !== h && Math.random() < 0.35) this.char(o);
    return h;
  }
  private warm = false;
  /** One corner of a heap, out of sight under the ground: so the GPU has the program ready before the first house falls. */
  private warmUp(): void {
    for (const list of this.cells.values()) for (const h of list) {
      if (!h.mesh || h.tall < 2.5) continue;
      const bit = pieces(h.corners, h.planes, h.ground, h.style, h.seed, new THREE.Vector3(h.x, h.y, h.ground), 0, fallingMaterial);
      bit.geometry.setDrawRange(0, 3);
      bit.position.z -= 3000;
      bit.frustumCulled = false;
      this.add(bit);
      this.warm = true;
      return;
    }
  }
  step(dt: number, renderer: THREE.WebGLRenderer): void {
    clock.value += dt;
    if (!this.warm) this.warmUp();
    for (const f of [...this.falling]) {
      const before = f.age;
      f.age += dt;
      // Its shadow goes with the roof.
      if (before < 1 && f.age >= 1 && f.house.shadow) reshade(f.house.corners, renderer);
      if (f.age > 7) this.falling.splice(this.falling.indexOf(f), 1);
    }
  }
  /** Whole again, for the next game. */
  mend(): void {
    this.falling.length = 0;
    for (const m of this.heaps.splice(0)) {
      m.removeFromParent();
      m.geometry.dispose();
    }
    if (!this.hurt.size) return;
    for (const h of this.hurt) {
      const { position, aKind } = h.mesh!.geometry.attributes as Record<string, THREE.BufferAttribute>;
      position.array.set(h.was!.at, h.from * 3);
      aKind.array.set(h.was!.kind, h.from * 3);
      this.send(position, h);
      this.send(aKind, h);
      h.hp = 1;
      h.burnt = false;
      if (h.shadow) h.shadow[1] = h.tall;
    }
    this.hurt.clear();
    paint();
  }
  dispose(): void {
    this.gone = true;
    if (!(this.place in AT)) clearTown();
    this.falling.length = 0;
    this.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
}
