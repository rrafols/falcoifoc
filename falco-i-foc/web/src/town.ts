// Buildings where there is no 3D city: houses with the outlines and roofs of public/towns/<place>.bin (scripts/build-towns.py),
// and the works of Vilanova (assets.ts). Walls and roofs are drawn by the shader: plaster, brick or stone with windows, tiles
// or slate. A picture of their heights from above gives their shadows, on the ground (terrain.ts) and on each other.
import * as THREE from 'three';
import { LAMP_LIGHT_GLSL, floodUniforms, nearLamps } from './citylights';
import { CLOUD_MAP_GLSL, cloudUniforms } from './clouds';
import { lite } from './device';

export const HOUSE = 0, BRICK = 1, WORKS = 2, SLATE = 3, STONE = 4, SHED = 5, MODERN = 6;
/** Added to a style: burnt out, with holes for windows. */
export const RUINED = 10;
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
      bool burnt = vKind.x > 9.5;
      float style = burnt ? vKind.x - 10.0 : vKind.x, seed = vKind.y, dice = tHash(vec2(seed, 3.0)), dice2 = tHash(vec2(seed, 7.0));
      float blotch = tNoise(vTown.xy * 0.23 + vTown.z * 0.31 + seed) * 0.6 + tNoise(vTown.xy * 1.3 + vTown.z * 1.1) * 0.4;
      vec3 c;
      if (vKind.z > 2.5) {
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
          vec3 clay = mix(vec3(0.24, 0.13, 0.085), vec3(0.34, 0.225, 0.15), dice);
          if (style == 1.0 || style == 2.0) clay = vec3(0.19, 0.115, 0.085);
          if (style == 5.0) clay = vec3(0.13, 0.12, 0.12);
          if (style == 6.0) clay = mix(vec3(0.36, 0.18, 0.1), vec3(0.42, 0.27, 0.17), dice);
          // Each tile its own shade; lichen and soot in patches.
          vec2 tile = vec2(along / 0.24, fall / 0.4);
          c = clay * (0.72 + 0.5 * mix(0.5, tHash(floor(tile)), smoothstep(0.3, 0.1, max(pa, pf)))) * rows(along, 0.24, pa);
          c = mix(c, vec3(0.2, 0.17, 0.12), 0.6 * smoothstep(0.4, 0.8, blotch));
        } else {
          c = style == 0.0 ? mix(vec3(0.27, 0.165, 0.12), vec3(0.36, 0.32, 0.265), step(0.45, dice)) : style == 6.0 ? mix(vec3(0.42, 0.4, 0.37), vec3(0.4, 0.22, 0.15), step(0.62, dice)) : vec3(0.25, 0.235, 0.215);
          c *= 0.7 + 0.55 * blotch;
        }
      } else {
        float u = vWall.x, v = vWall.y, top = max(vWall.z, 2.0), all = vWall.w;
        vec2 px = vec2(fwidth(u), fwidth(v)) * 0.6 + 1e-3;
        bool works = style == 1.0 || style == 2.0;
        if (style == 0.0) {
          c = mix(vec3(0.62, 0.55, 0.44), vec3(0.55, 0.38, 0.23), smoothstep(0.45, 0.6, dice));
          c = mix(c, vec3(0.7, 0.67, 0.6), smoothstep(0.66, 0.72, dice));
          c = mix(c, vec3(0.45, 0.25, 0.17), step(0.92, dice));
          // A party wall shows its rubble and brick.
          if (vKind.z < 0.5) c = mix(c, vec3(0.36, 0.25, 0.17), 0.55);
        } else if (style == 1.0) c = vec3(0.32, 0.135, 0.08);
        else if (style == 2.0) c = vec3(0.56, 0.48, 0.36);
        else if (style == 5.0) c = vec3(0.3, 0.27, 0.23);
        else if (style == 6.0) c = mix(mix(vec3(0.74, 0.72, 0.68), vec3(0.68, 0.58, 0.44), step(0.6, dice)), vec3(0.6, 0.47, 0.34), step(0.86, dice));
        else c = vec3(0.39, 0.372, 0.34);
        if (style == 1.0) {
          vec2 b = vec2(u / 0.29 + 0.5 * mod(floor(v / 0.075), 2.0), v / 0.075);
          c *= mix(1.0, 0.75 + 0.5 * tHash(floor(b)), smoothstep(0.12, 0.03, max(px.x, px.y)));
          c *= 0.8 + 0.4 * tHash(floor(b / vec2(5.0, 14.0)));
        }
        if (style == 3.0 || style == 4.0) {
          float row = floor(v / 0.24);
          vec2 b = vec2(u / 0.46 + tHash(vec2(row, 1.0)), v / 0.24);
          float joint = min(min(fract(b.x), 1.0 - fract(b.x)) * 0.46, min(fract(b.y), 1.0 - fract(b.y)) * 0.24);
          c *= mix(1.0, (0.84 + 0.32 * tHash(floor(b))) * (0.82 + 0.18 * smoothstep(0.008, 0.03, joint)), smoothstep(0.16, 0.05, max(px.x, px.y)));
        }
        // Damp from below, soot and rust that the rain washes down from the eaves.
        float streak = tNoise(vec2(u * 1.7 + seed, v * 0.12));
        c *= 0.8 + 0.4 * blotch;
        c *= 1.0 - (style == 6.0 ? 0.35 : 1.0) * (0.4 * smoothstep(1.8, 0.0, v + blotch) + 0.38 * streak * smoothstep(3.5, 0.0, top - v));
        // The plaster has come off here and there.
        if (style == 0.0 || style == 2.0) c = mix(c, vec3(0.33, 0.23, 0.16), 0.75 * smoothstep(0.7, 0.76, tNoise(vec2(u, v) * 0.55 + seed * 1.7)));
        vec3 pane = vec3(0.035, 0.042, 0.047);
        if (vKind.z > 1.5) {
          // Glazing from side to side, in small panes.
          vec2 g = abs(fract(vec2(u / 0.8, v / 0.7)) - 0.5);
          float bars = max(smoothstep(0.44, 0.47, g.x), smoothstep(0.43, 0.46, g.y));
          c = mix(mix(vec3(0.17, 0.2, 0.2), vec3(0.075, 0.09, 0.095), tHash(floor(vec2(u / 0.8, v / 0.7)))), vec3(0.16, 0.13, 0.11), mix(0.15, bars, smoothstep(0.4, 0.1, px.x)));
          gleam = 0.7;
        } else if (vKind.z > 0.5 && all > 2.2 && v < top - 0.3) {
          float storey = works ? 4.4 : style == 5.0 ? 3.4 : style == 6.0 ? 3.0 : 3.15, floors = max(floor(top / storey + 0.25), 1.0), tall = burnt ? storey : top / floors, level = floor(v / tall);
          float bay = works ? 4.2 : style == 0.0 ? 2.9 + 0.8 * dice2 : style == 6.0 ? 3.6 + 0.8 * dice2 : 3.3, bays = max(floor(all / bay), 1.0), wide = all / bays, number = floor(u / wide);
          vec2 p = vec2((fract(u / wide) - 0.5) * wide, (fract(v / tall) - 0.5) * tall);
          float own = tHash(vec2(number + seed * 3.1, level + 11.0));
          vec2 size = works ? vec2(1.35, min(1.45, tall * 0.34)) : style == 0.0 ? vec2(0.48, level == 1.0 ? 1.05 : 0.72) : style == 6.0 ? vec2(own < 0.6 ? 1.15 : 0.6, own < 0.6 ? 1.05 : 0.62) : vec2(0.52, 0.78);
          p.y -= works ? -0.1 : 0.1;
          bool door = style == 0.0 && level == 0.0;
          if (door) { size = own < 0.35 ? vec2(0.95, 1.15) : vec2(0.55, 1.1); p.y += tall * 0.5 - 1.2; }
          bool there = door || own < 0.93;
          if (there) {
            // Arched where the bay is wide.
            float arch = works && style == 1.0 ? 0.35 * p.x * p.x : 0.0;
            float frame = slab(p + vec2(0.0, arch), size + 0.16, px), hole = slab(p + vec2(0.0, arch), size, px);
            vec3 trim = style == 0.0 ? mix(c * 1.25, vec3(0.62, 0.58, 0.5), 0.5) : style == 1.0 ? c * 0.65 : style == 2.0 ? c * 1.2 : vec3(0.5, 0.48, 0.44);
            c = mix(c, trim, frame * (1.0 - hole));
            vec3 fill = pane * (0.7 + 0.8 * own);
            if (works) {
              vec2 g = abs(fract(p / vec2(0.54, 0.48)) - 0.5);
              fill = mix(fill, vec3(0.2, 0.18, 0.15), max(smoothstep(0.42, 0.46, g.x), smoothstep(0.42, 0.46, g.y)) * smoothstep(0.3, 0.08, px.x) + 0.12);
            } else if (door) fill = mix(vec3(0.13, 0.075, 0.04), vec3(0.08, 0.1, 0.07), step(0.5, dice2));
            else if (style == 0.0 && own < 0.55) {
              // Louvred shutters, closed.
              fill = (dice2 < 0.4 ? vec3(0.1, 0.15, 0.09) : dice2 < 0.75 ? vec3(0.2, 0.12, 0.07) : vec3(0.32, 0.3, 0.26)) * rows(v, 0.12, px.y);
            } else fill = mix(fill, vec3(0.5, 0.48, 0.44), 0.8 * smoothstep(0.05 + px.x, 0.02, abs(p.x)));
            if (burnt && hole > 0.5) discard;
            // In the thickness of the wall: shaded from above.
            fill *= 0.6 + 0.4 * smoothstep(0.0, 0.5, size.y - p.y);
            c = mix(c, fill, hole);
            gleam = door || (style == 0.0 && own < 0.55) ? 0.0 : hole * 0.8;
            lit = !works && style != 0.0 && own < 0.42 ? hole : 0.0;
            if (style == 6.0 && level > 0.5 && dice2 > 0.35) {
              // Terraces from side to side: the slab, the shade under it and a railing of glass or bars.
              float foot = p.y + tall * 0.5;
              c *= 1.0 - 0.5 * smoothstep(1.0, 0.0, tall - foot);
              c = mix(c, dice < 0.5 ? vec3(0.72, 0.71, 0.68) : mix(vec3(0.16, 0.22, 0.24), c, 0.35), 0.85 * smoothstep(1.05 + px.y, 1.0, foot));
              c = mix(c, vec3(0.74, 0.72, 0.68), smoothstep(0.2 + px.y, 0.16, foot));
              gleam *= smoothstep(1.0, 1.1, foot);
              lit *= smoothstep(1.0, 1.1, foot);
            }
            if (style == 0.0 && level == 1.0 && dice > 0.3) {
              // A balcony: its slab, the railing and the shadow below.
              float slabAt = p.y + size.y + 0.05;
              c = mix(c, vec3(0.5, 0.47, 0.4), slab(vec2(p.x, slabAt), vec2(size.x + 0.4, 0.07), px));
              c *= 1.0 - 0.45 * slab(vec2(p.x, slabAt + 0.32), vec2(size.x + 0.4, 0.25), px + 0.1);
              c = mix(c, vec3(0.04), 0.55 * slab(vec2(p.x, slabAt - 0.5), vec2(size.x + 0.4, 0.45), px) * mix(0.5, step(0.6, fract(u / 0.13)), smoothstep(0.1, 0.03, px.x)));
            }
          }
          // Pilasters and a course of stone at each floor, on the works and the hotel.
          if (works) {
            float edge = min(fract(u / wide), 1.0 - fract(u / wide)) * wide, course = abs(fract(v / tall + 0.5) - 0.5) * tall;
            c *= 1.0 + 0.16 * smoothstep(0.34 + px.x, 0.3, edge) - 0.3 * smoothstep(0.1 + px.x, 0.0, abs(edge - 0.4));
            c *= 1.0 + 0.14 * smoothstep(0.2 + px.y, 0.15, course) - 0.28 * smoothstep(0.1 + px.y, 0.0, abs(course - 0.25));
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

/** Where there is a file, and half the side of the ground that it covers (m). */
const TOWNS: Record<string, [half: number, x?: number, y?: number]> = { vilanova: [1700], nuria: [230, 30, 20], mallorca: [900, -2550, -2000], 'mallorca-today': [3450, -400, 300] };
/** Where the numbers of a file are counted from, if not from the middle of the battle (m). */
const SHIFT: Record<string, [number, number]> = { mallorca: [-400, 300], 'mallorca-today': [-400, 300] };
/** Beside a battle, and not under it: where the numbers are counted from (UTM, m). They throw no shade. */
const AT: Record<string, [number, number]> = { hospitalet: [425600, 4579100] };
export const hasTown = (place: string): boolean => place in TOWNS;

/** The houses of a place. */
export class Town extends THREE.Group {
  private gone = false;
  /** Height above sea level of the roofs near each place, by squares of 24 m. */
  private readonly cells = new Map<number, { corners: Corner[]; planes: Plane[]; ground: number }[]>();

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
    const far = AT[this.place], [east, north] = far && this.origin ? [far[0] - this.origin[0], far[1] - this.origin[1]] : (SHIFT[this.place] ?? [0, 0]), blocks = new Map<string, Builder>();
    if (this.gone) return;
    for (let i = 0; i < d.length; ) {
      const [n, k, style, seed, g, tall] = d.subarray(i, i + 6), planes: Plane[] = [], corners: Corner[] = [], ground = g / 10;
      i += 6;
      for (let j = 0; j < k; j++, i += 3) planes.push([d[i] / 1000, d[i + 1] / 1000, d[i + 2] / 10]);
      for (let j = 0; j < n; j++, i += 3) corners.push([d[i] / 10 + east, d[i + 1] / 10 + north, d[i + 2]]);
      const key = `${Math.floor(corners[0][0] / 450)} ${Math.floor(corners[0][1] / 450)}`;
      if (!blocks.has(key)) blocks.set(key, new Builder());
      blocks.get(key)!.add(corners, planes, ground, style, seed);
      if (!far) houses.push([corners, tall / 10]);
      this.note(corners, planes, ground);
    }
    if (!far) paint();
    for (const b of blocks.values()) if (!b.empty) this.add(b.mesh());
  }
  private note(corners: Corner[], planes: Plane[], ground: number): void {
    const xs = corners.map((c) => c[0]), ys = corners.map((c) => c[1]), one = { corners, planes, ground };
    for (let i = Math.floor(min(...xs) / 24); i <= Math.floor(max(...xs) / 24); i++) for (let j = Math.floor(min(...ys) / 24); j <= Math.floor(max(...ys) / 24); j++) {
      const key = i * 4096 + j;
      if (!this.cells.has(key)) this.cells.set(key, []);
      this.cells.get(key)!.push(one);
    }
  }
  /** Where each building stands, and the height of its ground. */
  feet(): [x: number, y: number, ground: number][] {
    return [...new Set([...this.cells.values()].flat())].map(({ corners, ground }) => [corners[0][0], corners[0][1], ground]);
  }
  /** Height of the roof over a place, if there is any. */
  roofAt(x: number, y: number): number | null {
    let best: number | null = null;
    for (const { corners, planes, ground } of this.cells.get(Math.floor(x / 24) * 4096 + Math.floor(y / 24)) ?? []) {
      let within = false;
      for (let i = 0, j = corners.length - 1; i < corners.length; j = i++) {
        const [x1, y1] = corners[i], [x2, y2] = corners[j];
        if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) within = !within;
      }
      if (within) best = max(best ?? -Infinity, ground + min(...planes.map((p) => p[0] * (x - corners[0][0]) + p[1] * (y - corners[0][1]) + p[2])));
    }
    return best;
  }
  dispose(): void {
    this.gone = true;
    if (!(this.place in AT)) clearTown();
    this.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
}
