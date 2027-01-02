// The fronts of Barcelona's buildings from close by, where the photos on the 3D city are only a blur: flat walls on the
// outlines of the cadastre, as high as the LiDAR says, with doors, windows, shutters, balconies and cornices after the age
// and the use of each building, in the colour that the photos have there. File: scripts/build-facades.py. The 3D city
// stays behind them (its depth is pushed back, src/cities.ts), and is what one hits.
import * as THREE from 'three';
import { CITY_LIGHTS_GLSL, floodUniforms, nearLamps } from './citylights';
import { CLOUD_MAP_GLSL, cloudUniforms } from './clouds';
import { RUIN_GLSL, type Ruins } from './ruins';

const { min, hypot, floor } = Math;
/** How far there are any, and how far with balconies and cornices that stand out (m); how far the camera goes before they are chosen again. */
const REACH = 420, DEEP = 170, AGAIN = 14;
const MOST = { flat: 9000, deep: 2600 };
const SQUARE = 100;
/** Floors with a balcony of their own shape: the rest are painted. */
const FLOORS = 8;

/** What a wall is like, in both shaders. Kinds: 0 before 1945, 1 to 1977, 2 after, 3 works and sheds, 4 offices and public buildings. */
const PLAN_GLSL = /* glsl */ `
  float fHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  /** Height of the ground floor, of the others, how many there are, width of a bay. */
  vec4 planOf(float kind, float seed, float high, float span) {
    float a = fHash(vec2(seed, 3.0)), base = kind < 0.5 ? 4.3 : kind < 2.5 ? 3.7 : kind < 3.5 ? 0.3 : 4.4, storey = kind < 0.5 ? 3.55 : kind < 2.5 ? 2.95 : kind < 3.5 ? 4.6 : 3.6;
    float bay = kind < 0.5 ? 2.9 + 0.7 * a : kind < 1.5 ? 3.0 + a : kind < 2.5 ? 3.6 + 1.2 * a : kind < 3.5 ? 4.4 : 1.5 + a;
    base = min(base, high - 0.3);
    float n = floor(max(high - base - 0.7, 0.0) / storey + 0.35);
    return vec4(base, n > 0.5 ? (high - base - 0.7) / n : 99.0, n, span / max(floor(span / bay + 0.15), 1.0));
  }
  /** Kind of balcony of a floor: 0 none, 1 one for each window, 2 from side to side. */
  float balconyOf(float kind, float seed, float level, float n, float span) {
    float a = fHash(vec2(seed, 5.0));
    if (level < 0.0 || level > n - 0.5 || span < 2.6) return 0.0;
    if (kind < 0.5) return level < 0.5 ? (a < 0.45 ? 2.0 : 1.0) : level > n - 1.5 && a > 0.8 ? 0.0 : a < 0.12 ? 0.0 : 1.0;
    if (kind < 1.5) return a < 0.35 ? 0.0 : a < 0.7 ? 1.0 : 2.0;
    return kind < 2.5 && a > 0.4 ? 2.0 : 0.0;
  }`;

export const facadeUniforms = { uFrontReach: { value: 0 } };

function materialFor(ruins: Ruins): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, floodUniforms, cloudUniforms, ruins.uniforms, facadeUniforms, { uLamps: nearLamps });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        attribute float part;
        attribute vec4 from; // x, y, ground there, roof
        attribute vec4 to; // the way to its end, ground there, kind
        attribute vec4 paint; // colour, seed
        varying vec3 vWorld;
        varying vec4 vAt; // along the wall, height over its ground, part, out of the wall
        flat varying vec4 vWall; // span, high, kind, seed
        flat varying vec3 vPaint;
        flat varying vec3 vOut;
        varying vec3 vSide;
        ${PLAN_GLSL}`)
      .replace('#include <beginnormal_vertex>', `
        vec2 fAway = to.xy;
        float fLong = length(fAway), fGround = 0.5 * (from.z + to.z), fHigh = from.w - fGround, fSeed = paint.w * 255.0 + floor(from.x) * 0.0;
        vec2 fDir = fAway / fLong;
        vec3 outward = vec3(fDir.y, -fDir.x, 0.0), objectNormal = part > 0.5 ? mat3(vec3(fDir, 0.0), outward, vec3(0.0, 0.0, 1.0)) * normal : outward;
        vec4 plan = planOf(to.w, fSeed, fHigh, fLong);
        float fU = position.x * fLong, fV, fOff = 0.12;
        if (part < 0.5) fV = position.z > 0.5 ? fHigh : mix(from.z, to.z, position.x) - fGround - 0.25;
        else if (part < 1.5) {
          // The cornice.
          float deep = to.w < 0.5 ? 0.62 : to.w > 2.5 ? 0.16 : 0.3;
          fOff += position.y * deep;
          fV = fHigh + (position.z - 0.55) * (to.w < 0.5 ? 0.75 : 0.45);
          fU += (position.x - 0.5) * 0.1;
        } else {
          float level = part - 2.0, has = balconyOf(to.w, fSeed, level, plan.z, fLong), deep = to.w < 0.5 ? 0.78 : 1.15;
          fOff += position.y * deep;
          fV = plan.x + level * plan.y + position.z;
          if (has < 0.5) fV = fOff = -1.0;
        }
        vec3 fPlace = vec3(from.xy + fDir * fU + outward.xy * fOff, fGround + fV);
        vAt = vec4(fU, fV, part, position.y);
        vWall = vec4(fLong, fHigh, to.w, fSeed);
        vPaint = paint.rgb;
        vOut = outward;
        vSide = objectNormal;
        vWorld = fPlace;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = fPlace;')
      .replace('#include <logdepthbuf_vertex>', `#include <logdepthbuf_vertex>
        #ifdef USE_REVERSED_DEPTH_BUFFER
          // A little nearer than it is, so that what the city's own walls have too much stays behind.
          { float w = max(gl_Position.w, 1.0); gl_Position.z *= w / max(w - min(0.9, 0.2 * w), 0.5); }
        #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWorld;
        varying vec4 vAt;
        flat varying vec4 vWall;
        flat varying vec3 vPaint;
        flat varying vec3 vOut;
        varying vec3 vSide;
        uniform float uFrontReach;
        float fLit = 0.0, fGloss = 0.0;
        ${PLAN_GLSL}
        ${RUIN_GLSL}
        float fSlab(vec2 p, vec2 h, vec2 soft) { vec2 d = smoothstep(h + soft, h - soft, abs(p)); return d.x * d.y; }`)
      .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${CITY_LIGHTS_GLSL}\n${CLOUD_MAP_GLSL}`)
      .replace('#include <map_fragment>', `{
        float away = distance(vWorld, cameraPosition), grain = fHash(floor(gl_FragCoord.xy) + 0.5);
        if (away > uFrontReach * (0.82 + 0.18 * grain) || ruined(vWorld)) discard;
        float u = vAt.x, v = vAt.y, part = vAt.z, high = vWall.y, span = vWall.x, kind = vWall.z, seed = vWall.w;
        vec2 px = vec2(length(vec2(dFdx(u), dFdy(u))), length(vec2(dFdx(v), dFdy(v)))) * 0.6 + 1e-3;
        vec4 plan = planOf(kind, seed, high, span);
        float a = fHash(vec2(seed, 11.0)), b = fHash(vec2(seed, 17.0));
        float level = v < plan.x ? -1.0 : min(floor((v - plan.x) / plan.y), plan.z - 1.0), foot = level < 0.0 ? 0.0 : plan.x + level * plan.y, tall = level < 0.0 ? plan.x : plan.y;
        float wide = plan.w, number = floor(clamp(u, 0.01, span - 0.01) / wide), side = u - (number + 0.5) * wide, up = v - foot;
        float grime = ruinNoise(vWorld.xy * 0.35 + vWorld.z * 0.3) * 0.6 + ruinNoise(vec2(u, v) * 2.3 + seed) * 0.4;
        vec3 wall = vPaint * (0.88 + 0.24 * grime), stone = mix(vPaint * 1.18, vec3(dot(vPaint, vec3(0.34))) * 1.2, 0.35), c = wall;
        // Closer to the ground there is more dirt, and rain washes it down from the cornice.
        c *= 1.0 - 0.18 * smoothstep(2.2, 0.0, v) - 0.14 * smoothstep(3.0, 0.0, high - v) * ruinNoise(vec2(u * 2.1 + seed, v * 0.15));
        float has = balconyOf(kind, seed, level, plan.z, span);
        vec2 hole = kind < 0.5 ? vec2(0.56, 1.22) : kind < 1.5 ? vec2(0.72 + 0.3 * b, 0.68) : kind < 2.5 ? vec2(min(1.25, wide * 0.36), 0.74) : kind < 3.5 ? vec2(1.45, tall * 0.3) : vec2(wide * 0.44, tall * 0.38);
        float sill = kind < 0.5 ? 0.12 : kind < 3.5 ? 0.95 : 0.55;
        if (has > 0.5) { hole.y = min(1.18, tall * 0.4); sill = 0.1; }
        hole.x = min(hole.x, wide * 0.4);
        if (part < 0.5 && span > 1.9) {
          float own = fHash(vec2(number * 1.7 + seed, level + 23.0));
          if (level > -0.5 || kind > 2.5) {
            vec2 p = vec2(side, up - sill - hole.y);
            float open = fSlab(p, hole, px), frame = fSlab(p, hole + (kind < 0.5 ? 0.17 : 0.07), px);
            if (kind < 0.5) c = mix(c, stone, (frame - open) * 0.8 + 0.55 * smoothstep(0.13 + px.y, 0.1, abs(up - tall + 0.12)));
            else if (kind < 1.5 && b > 0.55) c *= mix(1.0, 0.86 + 0.24 * fHash(floor(vec2(u / 0.27 + 0.5 * mod(floor(v / 0.075), 2.0), v / 0.075))), smoothstep(0.09, 0.02, max(px.x, px.y)));
            else c = mix(c, stone, (frame - open) * 0.4);
            // Glass, with its sashes; a curtain behind some; shutters or blinds down over others.
            vec3 glass = mix(vec3(0.018, 0.024, 0.03), vec3(0.1, 0.13, 0.16), 0.35 + 0.4 * own) * (0.7 + 0.5 * clamp(p.y / hole.y, -1.0, 1.0));
            float sash = max(smoothstep(0.045 + px.x, 0.03, abs(abs(p.x) - hole.x + 0.04)), smoothstep(0.045 + px.x, 0.03, abs(p.x)));
            sash = max(sash, smoothstep(0.05 + px.y, 0.03, abs(p.y - hole.y * (kind < 0.5 ? 0.55 : -1.0) + 0.04)));
            vec3 fill = mix(glass, vec3(0.4, 0.38, 0.34) * (0.6 + 0.4 * own), step(0.62, fract(own * 7.3)) * 0.55);
            fill = mix(fill, kind < 0.5 ? mix(vec3(0.11, 0.075, 0.05), vec3(0.32, 0.31, 0.28), step(0.6, b)) : kind < 1.5 ? vec3(0.42, 0.42, 0.4) : vec3(0.06, 0.065, 0.07), sash * 0.85);
            float drawn = kind < 2.5 ? step(fract(own * 3.7), kind < 0.5 ? 0.42 : 0.3) * step(p.y, 9.0) * step(hole.y * (1.0 - 2.0 * fract(own * 13.1) * 1.2), p.y) : 0.0;
            vec3 cloth = kind < 0.5 ? (a < 0.4 ? vec3(0.07, 0.115, 0.07) : a < 0.7 ? vec3(0.14, 0.085, 0.05) : vec3(0.27, 0.26, 0.23)) : a < 0.6 ? vec3(0.4, 0.39, 0.35) : vec3(0.16, 0.12, 0.08);
            fill = mix(fill, cloth * mix(1.0, 0.72 + 0.5 * abs(sin(3.14159 * v / 0.09)), smoothstep(0.05, 0.015, px.y)), drawn);
            // The wall is thick: the window lies in its shade.
            fill *= 1.0 - 0.55 * smoothstep(0.42, 0.0, hole.y - p.y) - 0.25 * smoothstep(0.16, 0.0, hole.x - abs(p.x));
            c = mix(c, fill, open);
            c = mix(c, stone * 0.95, fSlab(p + vec2(0.0, hole.y + 0.06), vec2(hole.x + 0.14, 0.055), px) * step(has, 0.5));
            c *= 1.0 - 0.3 * fSlab(p + vec2(0.0, hole.y + 0.24), vec2(hole.x + 0.1, 0.12), px + 0.06) * step(has, 0.5);
            fGloss = open * (1.0 - drawn);
            fLit = fGloss * step(0.76, fHash(vec2(number + seed * 5.0, level * 3.0 + 1.0)));
            // Under a balcony.
            float over = balconyOf(kind, seed, level + 1.0, plan.z, span), reach = over > 1.5 ? 1.0 : smoothstep(hole.x + 0.65, hole.x + 0.35, abs(side));
            if (over > 0.5) c *= 1.0 - 0.38 * reach * smoothstep(1.1, 0.0, tall - up);
          } else {
            // Shops and doors.
            float door = step(0.5, fHash(vec2(number + 2.0, seed))) * step(number, 0.5);
            vec2 half2 = door > 0.5 ? vec2(0.75, min(1.55, tall * 0.42)) : vec2(wide * 0.39, min(1.5, tall * 0.4)), p = vec2(side, up - half2.y - 0.02);
            if (kind < 0.5) c = mix(c, stone * (0.84 + 0.16 * smoothstep(0.02, 0.05, abs(fract(v / 0.55) - 0.5) * 0.55)), 0.75);
            float open = fSlab(p, half2, px), shut = step(0.5, own), sash = max(smoothstep(0.05 + px.x, 0.035, abs(abs(p.x) - half2.x * 0.34)), smoothstep(0.06 + px.y, 0.04, abs(p.y - half2.y * 0.55)));
            vec3 fill = mix(vec3(0.025, 0.03, 0.035), vec3(0.17, 0.14, 0.1), 0.5 * own);
            fill = mix(fill, vec3(0.055, 0.05, 0.045), sash);
            fill = mix(fill, vec3(0.2, 0.2, 0.19) * (0.75 + 0.4 * abs(sin(3.14159 * v / 0.11)) * smoothstep(0.06, 0.02, px.y)), shut);
            fill = mix(fill, vec3(0.1, 0.055, 0.03) * (1.0 + 0.5 * smoothstep(0.03, 0.05, abs(abs(p.x) - 0.36))), door);
            fill *= 1.0 - 0.55 * smoothstep(0.5, 0.0, half2.y - p.y);
            c = mix(c, fill, open);
            // The board with the name over it.
            vec3 board = fHash(vec2(seed, number)) < 0.5 ? vec3(0.09, 0.05, 0.035) : fHash(vec2(number, seed)) < 0.5 ? vec3(0.04, 0.09, 0.07) : vec3(0.33, 0.28, 0.18);
            c = mix(c, board, fSlab(vec2(side, up - 2.0 * half2.y - 0.38), vec2(half2.x, 0.26), px) * (1.0 - door) * step(0.3, own) * step(2.0 * half2.y + 0.7, tall));
            fGloss = open * (1.0 - shut) * (1.0 - door);
            fLit = fGloss * step(0.62, fHash(vec2(number, seed * 3.0)));
            float over = balconyOf(kind, seed, 0.0, plan.z, span);
            if (over > 0.5) c *= 1.0 - 0.38 * smoothstep(1.2, 0.0, tall - up);
          }
        } else if (part > 0.5 && part < 1.5) {
          c = kind < 0.5 ? stone * 1.02 : mix(vPaint, vec3(0.5), 0.3);
          if (kind < 0.5 && vSide.z < -0.5) c *= 0.45 + 0.35 * step(0.5, fract(u / 0.5));
          else if (vSide.z < -0.5) c *= 0.55;
        } else if (part > 1.5) {
          float mine = part - 2.0, lift = v - (plan.x + mine * plan.y), kindOf = balconyOf(kind, seed, mine, plan.z, span), end = kindOf > 1.5 ? span * 0.5 - 0.12 : hole.x + 0.42;
          float across = kindOf > 1.5 ? u - span * 0.5 : side;
          if (abs(across) > end) discard;
          c = kind < 0.5 ? stone * 0.95 : mix(vPaint * 1.1, vec3(0.55), 0.35);
          if (vSide.z < -0.5) c *= 0.5;
          else if (vSide.z < 0.5 && lift > 0.02) {
            // The railing: iron bars, a wall or glass.
            bool solid = kind > 0.5 && a < 0.45;
            if (!solid) {
              float bars = smoothstep(0.018 + px.x, 0.012, abs(fract(u / 0.12) - 0.5) * 0.12), rail = max(smoothstep(0.03 + px.y, 0.02, abs(lift - 0.97)), smoothstep(0.02 + px.y, 0.012, abs(lift - 0.12)));
              float cover = max(rail, mix(bars, 0.3, smoothstep(0.02, 0.07, px.x)));
              cover = max(cover, smoothstep(0.03 + px.x, 0.02, end - abs(across)));
              if (cover < 0.12 + 0.8 * grain) discard;
              c = kind < 0.5 ? vec3(0.02, 0.022, 0.024) : vec3(0.12, 0.13, 0.14);
            } else c *= 1.0 - 0.2 * smoothstep(0.2, 0.0, lift);
          }
        }
        diffuseColor.rgb = c * (1.0 - 0.28 * uAtm[3].z);
        if (vSide.z > 0.5) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.82, 0.88), uAtm[3].y * 0.78);
      }`)
      // Lit as the city is (src/cities.ts): the colours have the light and shade of the day already.
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz), normalize((viewMatrix * vec4(vSide, 0.0)).xyz), 0.2));`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.35, fGloss);')
      .replace('#include <opaque_fragment>', `outgoingLight *= 1.0 - 0.58 * cloudShade(vWorld);
        {
          float night = cityNight();
          if (night > 0.0) {
            float pick = fHash(vec2(vWall.w, floor(vAt.y / 3.0) + floor(vAt.x / 3.0) * 7.0));
            outgoingLight += night * (lampLight(vWorld) * (0.2 + 1.6 * diffuseColor.rgb) + floodLight(vWorld, diffuseColor.rgb) + fLit * (0.25 + 0.5 * pick) * mix(vec3(1.0, 0.62, 0.28), vec3(0.9, 0.92, 1.0), step(0.93, pick)));
          }
        }
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'facades';
  return material;
}

/** Quads as (along 0..1, out 0..1, up), with the part that each is of. */
function shape(deep: boolean): THREE.InstancedBufferGeometry {
  const at: number[] = [], normal: number[] = [], part: number[] = [];
  const quad = (which: number, n: number[], ...c: number[][]) => {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      at.push(...c[k]);
      normal.push(...n);
      part.push(which);
    }
  };
  quad(0, [0, 1, 0], [0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]);
  if (deep) {
    const ledge = (which: number, low: number, high: number, top: number) => {
      quad(which, [0, 1, 0], [0, 1, low], [1, 1, low], [1, 1, high], [0, 1, high]);
      quad(which, [0, 0, 1], [0, 1, top], [1, 1, top], [1, 0, top], [0, 0, top]);
      quad(which, [0, 0, -1], [0, 0, low], [1, 0, low], [1, 1, low], [0, 1, low]);
    };
    ledge(1, 0, 1, 1);
    for (let f = 0; f < FLOORS; f++) ledge(2 + f, -0.14, 1, 0);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
  const most = deep ? MOST.deep : MOST.flat;
  for (const name of ['from', 'to']) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute('paint', new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage));
  g.instanceCount = 0;
  return g;
}
/** Where there is no colour from the photos: plaster, brick, concrete (linear). */
const PLAIN = [[0.42, 0.34, 0.24], [0.4, 0.3, 0.22], [0.45, 0.42, 0.36], [0.3, 0.24, 0.19], [0.36, 0.36, 0.36]];

export class Facades extends THREE.Group {
  /** Of each wall: x, y, ground, roof; the way to its end, the ground there, kind; colour and seed. */
  private from = new Float32Array();
  private to = new Float32Array();
  private paint = new Float32Array();
  /** The first wall of each square, and how many. */
  private squares = new Map<number, [number, number]>();
  private meshes: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.Material>[] = [];
  private chosen = new THREE.Vector3(Infinity, 0, 0);
  private gone = false;
  readonly ready: Promise<void>;

  /** `taken`: where something of ours stands instead (lighthouses.ts), as x, y and how far around. */
  constructor(private origin: [number, number], private ruins: Ruins, private taken: [x: number, y: number, r: number][] = []) {
    super();
    this.ready = this.load().catch((err) => console.warn('house fronts unavailable', err));
  }
  private key(i: number, j: number): number {
    return (i + 4096) * 8192 + j + 4096;
  }
  private async load(): Promise<void> {
    const res = await fetch(`${import.meta.env.BASE_URL}facades/barcelona.bin`);
    if (!res.ok || !res.body) throw new Error(`${res.status}`);
    const bytes = new Uint8Array(await res.arrayBuffer()), packed = bytes[0] === 0x1f && bytes[1] === 0x8b;
    const file = packed ? await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : bytes.buffer;
    if (this.gone) return;
    const [E, N, n] = new Int32Array(file, 0, 3), east = E - this.origin[0], north = N - this.origin[1];
    let o = 12;
    const words = () => new Uint16Array(file, (o += n * 2) - n * 2, n), signed = () => new Int16Array(file, (o += n * 2) - n * 2, n), small = () => new Uint8Array(file, (o += n) - n, n);
    const x = words(), y = words(), dx = signed(), dy = signed(), g0 = signed(), g1 = signed(), roof = signed(), of = words(), kind = small(), rgb = [small(), small(), small()];
    [this.from, this.to, this.paint] = [new Float32Array(n * 4), new Float32Array(n * 4), new Float32Array(n * 4)];
    const linear = Float32Array.from({ length: 256 }, (_, i) => new THREE.Color().setRGB(i / 255, 0, 0, THREE.SRGBColorSpace).r);
    for (let i = 0; i < n; i++) {
      const wx = east + x[i] / 4, wy = north + y[i] / 4, k = kind[i], known = rgb[0][i] + rgb[1][i] + rgb[2][i] > 0, tone = 0.8 + 0.4 * ((of[i] * 0.618034) % 1);
      const out = this.taken.some(([tx, ty, r]) => Math.hypot(wx - tx, wy - ty) < r) ? 1e3 : 0;
      this.from.set([wx, wy, g0[i] / 10 - out, roof[i] / 10 - out], i * 4);
      this.to.set([dx[i] / 100, dy[i] / 100, g1[i] / 10 - out, k], i * 4);
      this.paint.set([...[0, 1, 2].map((c) => (known ? linear[rgb[c][i]] : PLAIN[k][c] * tone)), of[i] / 255], i * 4);
      // As the file is in order, each square is one piece.
      const s = this.key(floor(x[i] / 4 / SQUARE), floor(y[i] / 4 / SQUARE)), known2 = this.squares.get(s);
      if (known2) known2[1]++;
      else this.squares.set(s, [i, 1]);
    }
    this.corner = [east, north];
    const material = materialFor(this.ruins);
    for (const deep of [true, false]) {
      const mesh = new THREE.Mesh(shape(deep), material);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      this.meshes.push(mesh);
      this.add(mesh);
    }
  }
  private corner: [number, number] = [0, 0];

  /** `share`: of the detail that the computer has room for. */
  update(camera: THREE.PerspectiveCamera, share: number): void {
    if (!this.meshes.length) return;
    this.visible = share >= 0.3;
    const eye = camera.position, k = min(1, share), reach = REACH * k;
    facadeUniforms.uFrontReach.value = this.visible ? reach : 0;
    if (!this.visible || eye.distanceTo(this.chosen) < AGAIN) return;
    this.chosen.copy(eye);
    const counts = [0, 0], most = [MOST.deep, MOST.flat], [cx, cy] = this.corner, far = reach + AGAIN;
    const i0 = floor((eye.x - cx - far) / SQUARE), i1 = floor((eye.x - cx + far) / SQUARE), j0 = floor((eye.y - cy - far) / SQUARE), j1 = floor((eye.y - cy + far) / SQUARE);
    for (let i = i0 - 1; i <= i1; i++) for (let j = j0 - 1; j <= j1 + 1; j++) {
      const s = this.squares.get(this.key(i, j));
      if (!s) continue;
      for (let w = s[0]; w < s[0] + s[1]; w++) {
        const a = w * 4, x = this.from[a], y = this.from[a + 1], dx = this.to[a], dy = this.to[a + 1], long = hypot(dx, dy) || 1;
        // Seen from behind there is nothing: and so by a margin, as the camera moves on.
        if (((eye.x - x) * dy - (eye.y - y) * dx) / long < -AGAIN) continue;
        const t = THREE.MathUtils.clamp(((eye.x - x) * dx + (eye.y - y) * dy) / (long * long), 0, 1), d = hypot(eye.x - x - t * dx, eye.y - y - t * dy, Math.max(0, eye.z - this.from[a + 3]));
        if (d > far) continue;
        const into = d < DEEP * k && counts[0] < most[0] ? 0 : 1, m = counts[into];
        if (m >= most[into]) continue;
        const g = this.meshes[into].geometry;
        for (const [name, from] of [['from', this.from], ['to', this.to], ['paint', this.paint]] as const) {
          const to = g.getAttribute(name).array as Float32Array;
          for (let c = 0; c < 4; c++) to[m * 4 + c] = from[a + c];
        }
        counts[into]++;
      }
    }
    this.meshes.forEach((mesh, i) => {
      mesh.geometry.instanceCount = counts[i];
      mesh.visible = counts[i] > 0;
      if (counts[i]) for (const name of ['from', 'to', 'paint']) {
        const q = mesh.geometry.getAttribute(name) as THREE.InstancedBufferAttribute;
        q.clearUpdateRanges();
        q.addUpdateRange(0, counts[i] * 4);
        q.needsUpdate = true;
      }
    });
  }
  /** For tests. */
  get drawn(): number[] {
    return this.meshes.map((m) => m.geometry.instanceCount);
  }
  dispose(): void {
    this.gone = true;
    for (const m of this.meshes) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}
