// How high the land stands above the sea around each point of it: a cliff hides the sun from the water at its foot, so that
// nothing glitters there, and the water mirrors the cliff instead of the sky behind it. Worked out a little in each frame.
import * as THREE from 'three';
import { lite } from './device';
import { SUN_DIR } from './sky';

const N = lite ? 128 : 192, HALF = 4600, CELL = (2 * HALF) / N, DIRS = 8;
const STEEPEST = 0.8; // tangent that a full byte stands for
const REST = 10; // s until it is looked at again: the ground gets its details little by little

/** `uHorizonMap`: three squares one above the other: the tangent of the horizon to 4 + 4 sides, and towards the sun. */
export const horizonUniforms = { uHorizonMap: { value: null as THREE.Texture | null }, uHorizonOn: { value: 0 } };

export const HORIZON_GLSL = /* glsl */ `
uniform sampler2D uHorizonMap;
uniform float uHorizonOn;
vec4 horizonAt(vec2 p, float square) {
  vec2 uv = clamp(p / ${(2 * HALF).toFixed(1)} + 0.5, ${(0.5 / N).toFixed(5)}, ${(1 - 0.5 / N).toFixed(5)});
  return textureLod(uHorizonMap, vec2(uv.x, (uv.y + square) / 3.0), 0.0) * ${STEEPEST.toFixed(2)};
}
float horizonCounts(vec2 p) { return uHorizonOn * (1.0 - smoothstep(${(HALF - 700).toFixed(1)}, ${(HALF - 50).toFixed(1)}, max(abs(p.x), abs(p.y)))); }
/** How much of the sun the land hides from the water at p. */
float sunHidden(vec2 p) {
  float sun = SUN_DIR.z / max(length(SUN_DIR.xy), 0.05), land = horizonAt(p, 2.0).r;
  return horizonCounts(p) * smoothstep(sun - 0.012, sun + 0.03, land) * smoothstep(0.004, 0.02, land);
}
/** How much of what is seen from p towards d is land. */
float landTowards(vec2 p, vec3 d) {
  float a = fract(atan(d.y, d.x) / 6.2831853) * ${DIRS.toFixed(1)}, i = floor(a);
  vec4 near = horizonAt(p, 0.0), far = horizonAt(p, 1.0);
  int k = int(i) % ${DIRS}, l = (k + 1) % ${DIRS};
  float land = mix(k < 4 ? near[k] : far[k - 4], l < 4 ? near[l] : far[l - 4], a - i);
  return horizonCounts(p) * (1.0 - smoothstep(land * 0.8 - 0.01, land * 1.1 + 0.015, d.z / max(length(d.xy), 0.05))) * smoothstep(0.006, 0.03, land);
}`;

export class Horizon {
  private heights = new Float32Array(N * N);
  private data = new Uint8Array(N * N * 3 * 4);
  private map = new THREE.DataTexture(this.data, N, N * 3);
  private at = 0;
  private wait = 0;

  constructor(private level: (x: number, y: number) => number | null) {
    this.map.minFilter = this.map.magFilter = THREE.LinearFilter;
    horizonUniforms.uHorizonMap.value = this.map;
    this.map.needsUpdate = true;
  }

  reset(): void {
    this.at = this.wait = 0;
    horizonUniforms.uHorizonOn.value = 0;
  }

  update(dt: number): void {
    if ((this.wait -= dt) > 0) return;
    const { heights } = this, all = N * N, first = horizonUniforms.uHorizonOn.value === 0;
    if (this.at < all) {
      for (const end = Math.min(all, this.at + (first ? 1200 : 250)); this.at < end; this.at++) {
        const h = this.level(((this.at % N) + 0.5) * CELL - HALF, (Math.floor(this.at / N) + 0.5) * CELL - HALF);
        heights[this.at] = h === null || h < 1.5 ? 0 : h;
      }
      return;
    }
    const row = this.at - all;
    for (let y = row; y < Math.min(N, row + (first ? 8 : 3)); y++, this.at++) this.look(y);
    if (this.at < all + N) return;
    this.map.needsUpdate = true;
    horizonUniforms.uHorizonOn.value = 1;
    this.at = 0;
    this.wait = first ? 3 : REST;
  }

  /** One row of the three squares. */
  private look(y: number): void {
    const { heights, data } = this, sun = Math.atan2(SUN_DIR.y, SUN_DIR.x);
    for (let x = 0; x < N; x++) {
      // On land, as seen from the nearest water: the colours of the map run into each other at the shore.
      let px = x, py = y;
      if (heights[y * N + x] > 0) search: for (let r = 1; r < 4; r++) for (let k = 0; k < 8; k++) {
        const qx = x + r * Math.round(Math.cos((k * Math.PI) / 4)), qy = y + r * Math.round(Math.sin((k * Math.PI) / 4));
        if (qx < 0 || qy < 0 || qx >= N || qy >= N || heights[qy * N + qx] > 0) continue;
        [px, py] = [qx, qy];
        break search;
      }
      for (let d = 0; d <= DIRS; d++) {
        const a = d < DIRS ? (d / DIRS) * 2 * Math.PI : sun, c = Math.cos(a), s = Math.sin(a);
        let most = 0;
        for (let far = 0.8; far < N * 0.45; far = far * 1.09 + 0.35) {
          const i = Math.round(px + c * far), j = Math.round(py + s * far);
          if (i < 0 || j < 0 || i >= N || j >= N) break;
          most = Math.max(most, heights[j * N + i] / (far * CELL));
        }
        const square = d < 4 ? 0 : d < DIRS ? 1 : 2;
        data[((square * N + y) * N + x) * 4 + (d < DIRS ? d % 4 : 0)] = Math.min(255, Math.round((most / STEEPEST) * 255));
      }
    }
  }
}
