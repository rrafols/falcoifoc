// Sharp streets under the cars, where the photos on the 3D city are a blur: asphalt with its lanes, kerbs, stop lines and
// zebra crossings, along the same roads that the cars take (src/cars/roads.ts). Only close to the camera.
import * as THREE from 'three';
import { type Height, LANE, level, type Road, STREET } from './cars/roads';
import { LAMP_LIGHT_GLSL, floodUniforms, nearLamps } from './citylights';
import { CLOUD_MAP_GLSL, cloudUniforms } from './clouds';
import { RUIN_GLSL, type Ruins } from './ruins';

/** How far there are any (m), corners at most, and how far the camera goes before they are laid again. */
const REACH = 420, MOST = 60_000, AGAIN = 22;
const uReach = { value: 0 };

function asphalt(ruins: Ruins): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.93, metalness: 0 });
  m.customProgramCacheKey = () => 'streets';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, floodUniforms, cloudUniforms, ruins.uniforms, { uLamps: nearLamps, uReach });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 lane, sort; varying vec4 vLane; flat varying vec4 vSort; varying vec3 vWorld;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLane = lane; vSort = sort; vWorld = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vLane; // m from the middle, m from each end, half the width
        flat varying vec4 vSort; // lanes, one-way, a crossing at each end
        varying vec3 vWorld; uniform float uReach;
        ${RUIN_GLSL}`)
      .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${LAMP_LIGHT_GLSL}\n${CLOUD_MAP_GLSL}`)
      .replace('#include <map_fragment>', `{
        float away = distance(vWorld, cameraPosition);
        if (away > uReach * (0.75 + 0.25 * ruinHash(floor(gl_FragCoord.xy) + 0.5)) || ruined(vWorld - vec3(0.0, 0.0, 0.4))) discard;
        float s = vLane.x, h = vLane.w, side = h - abs(s), lanes = vSort.x, one = vSort.y;
        float px = fwidth(s) + 1e-3, py = fwidth(vLane.y) + 1e-3, fine = smoothstep(0.35, 0.05, max(px, py));
        float grain = mix(0.5, ruinNoise(vWorld.xy * 23.0), fine), patches = ruinNoise(vWorld.xy * 0.31), worn = ruinNoise(vec2(s * 1.1, vLane.y * 0.04));
        vec3 c = mix(vec3(0.115, 0.115, 0.12), vec3(0.17, 0.167, 0.163), patches * 0.6 + worn * 0.4) * (0.86 + 0.28 * grain);
        // Mended here and there.
        c *= 1.0 - 0.22 * step(0.86, ruinHash(floor(vWorld.xy / vec2(5.3, 3.7))));
        float white = 0.0, use = 0.62 + 0.38 * ruinNoise(vWorld.xy * 2.1);
        float end0 = vSort.z > 0.5 ? vLane.y : 1e3, end1 = vSort.w > 0.5 ? vLane.z : 1e3, end = min(end0, end1);
        // Between the lanes: all of it but the parked cars' strip at each side.
        float wide = ${LANE.toFixed(1)}, road = lanes * wide, across = s + road * 0.5, line = abs(across - floor(across / wide + 0.5) * wide), number = floor(across / wide + 0.5);
        if (end > 15.5 && number > 0.5 && number < lanes - 0.5) {
          bool middle = one < 0.5 && abs(number - lanes * 0.5) < 0.25;
          float dash = middle && lanes > 2.5 ? 1.0 : smoothstep(0.02 + py, 0.0, abs(fract(vLane.y / 7.0) - 0.5) * 7.0 - 1.5);
          white = smoothstep(0.06 + px, 0.05, line) * dash;
        }
        if (end > 9.0 && end < 13.0 && side > 0.45) white = max(white, smoothstep(0.02 + px, 0.0, abs(fract(s) - 0.5) - 0.25) * smoothstep(0.0, py, end - 9.0) * smoothstep(0.0, py, 13.0 - end));
        // The line to stop at, for those who arrive.
        bool mine = end1 < end0 ? (one > 0.5 || s > 0.0) : (one < 0.5 && s < 0.0);
        if (mine && side > 0.45) white = max(white, smoothstep(0.2 + py, 0.2, abs(end - 14.3)));
        if (side < 0.34) c = vec3(0.3, 0.29, 0.275) * (0.8 + 0.3 * grain) * (1.0 - 0.45 * smoothstep(0.3, 0.34, side));
        else c = mix(c, vec3(0.62, 0.61, 0.58), white * use);
        c *= 1.0 - 0.28 * uAtm[3].z;
        diffuseColor.rgb = mix(c, vec3(0.78, 0.82, 0.88), uAtm[3].y * 0.6);
      }`)
      .replace('#include <opaque_fragment>', `outgoingLight *= 1.0 - 0.58 * cloudShade(vWorld);
        if (cityNight() > 0.0) outgoingLight += cityNight() * (lampLight(vWorld) * (0.35 + 1.6 * diffuseColor.rgb) + floodLight(vWorld, diffuseColor.rgb));
        #include <opaque_fragment>`);
  };
  return m;
}

export class Streets extends THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> {
  private laid = new THREE.Vector3(Infinity, 0, 0);
  private roads: Road[] = [];
  private known = -1;
  private wait = 0;

  /** `near`: the roads within so many metres of a place. */
  constructor(ruins: Ruins, private near: (x: number, y: number, r: number) => Road[]) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MOST * 3), 3).setUsage(THREE.DynamicDrawUsage));
    for (const name of ['lane', 'sort']) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(MOST * 3).map((_, i) => (i % 3 === 2 ? 127 : 0)), 3, true));
    g.setDrawRange(0, 0);
    super(g, asphalt(ruins));
    this.frustumCulled = false;
    this.receiveShadow = true;
  }

  update(camera: THREE.Camera, dt: number, share: number, ground: Height, mesh: Height): void {
    this.visible = share >= 0.3;
    uReach.value = this.visible ? REACH * Math.min(1, share) : 0;
    if (!this.visible) return;
    const eye = camera.position;
    if (eye.distanceTo(this.laid) > AGAIN || !this.roads.length) {
      this.laid.copy(eye);
      this.roads = this.near(eye.x, eye.y, REACH + AGAIN);
      this.known = -1;
    }
    // Their heights, one in each picture: the cars look for them too, but only where there are cars.
    const now = performance.now();
    let looked = 0, sure = 0;
    for (const r of this.roads) {
      if (r.sure === 2) sure++;
      else if (looked < 1 && now - (this.later.get(r) ?? -1e9) > 1500) {
        looked++;
        this.later.set(r, now);
        level(r, ground, mesh);
      }
    }
    this.wait -= dt;
    if (sure === this.known || (this.known >= 0 && this.wait > 0)) return;
    this.known = sure;
    this.wait = 0.5;
    this.lay();
  }
  /** When the heights of each were last looked for (ms). */
  private later = new WeakMap<Road, number>();

  private lay(): void {
    const g = this.geometry, at = g.getAttribute('position') as THREE.BufferAttribute, lane = g.getAttribute('lane') as THREE.BufferAttribute, sort = g.getAttribute('sort') as THREE.BufferAttribute;
    const P = at.array as Float32Array, L = lane.array as Float32Array, S = sort.array as Float32Array;
    let n = 0;
    for (const r of this.roads) {
      if (r.sure !== 2 || !r.z || r.long < 4) continue;
      const lanes = r.oneway ? r.lanes : r.lanes * 2, half = (lanes * LANE + (r.kind === STREET ? 2.4 : 1.2)) / 2, z = r.z;
      const high = (d: number) => { const f = (Math.min(1, Math.max(0, d / r.long))) * (z.length - 1), j = Math.min(z.length - 2, Math.floor(f)); return z[j] + (z[j + 1] - z[j]) * (f - j) + 0.03; };
      // Cut where the line bends and where its height is known.
      const cuts = new Set<number>([...r.at]);
      for (let i = 0; i < z.length; i++) cuts.add((r.long * i) / (z.length - 1));
      const all = [...cuts].sort((a, b) => a - b).filter((d, i, a) => !i || d - a[i - 1] > 0.3);
      if (n + all.length * 6 > MOST) break;
      let before: number[] | null = null, part = 1;
      for (const d of all) {
        while (part < r.at.length - 1 && r.at[part] < d) part++;
        const long = Math.max(r.at[part] - r.at[part - 1], 0.01), k = (d - r.at[part - 1]) / long, x = r.x[part - 1] + (r.x[part] - r.x[part - 1]) * k, y = r.y[part - 1] + (r.y[part] - r.y[part - 1]) * k;
        let tx = (r.x[part] - r.x[part - 1]) / long, ty = (r.y[part] - r.y[part - 1]) / long;
        // At a bend, halfway between both directions.
        if (part < r.at.length - 1 && Math.abs(r.at[part] - d) < 0.01) {
          const l2 = Math.max(r.at[part + 1] - r.at[part], 0.01), ux = tx + (r.x[part + 1] - r.x[part]) / l2, uy = ty + (r.y[part + 1] - r.y[part]) / l2, l = Math.hypot(ux, uy) || 1;
          [tx, ty] = [ux / l, uy / l];
        }
        const h = high(d), now = [x - ty * half, y + tx * half, x + ty * half, y - tx * half, h, d];
        if (before) for (const [q, s] of [[before, -1], [before, 1], [now, 1], [before, -1], [now, 1], [now, -1]] as [number[], number][]) {
          P.set(s < 0 ? [q[0], q[1], q[4]] : [q[2], q[3], q[4]], n * 3);
          L.set([s * half, q[5], r.long - q[5], half], n * 4);
          S.set([lanes, r.oneway ? 1 : 0, r.crossings[0] ? 1 : 0, r.crossings[1] ? 1 : 0], n * 4);
          n++;
        }
        before = now;
      }
    }
    g.setDrawRange(0, n);
    for (const a of [at, lane, sort]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, n * a.itemSize);
      a.needsUpdate = true;
    }
  }
  /** Triangles, for tests. */
  get drawn(): number {
    return this.geometry.drawRange.count / 3;
  }
  dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}
