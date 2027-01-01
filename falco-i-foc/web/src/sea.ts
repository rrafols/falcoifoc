// The sea: one set of waves for the colour of the water everywhere (terrain.ts) and for the shape of the surface near the
// camera, with white crests, the wakes of ships, and rings and spray where something falls in.
import * as THREE from 'three';
import { CLOUD_MAP_GLSL, cloudUniforms } from './clouds';
import { lite } from './device';
import type { Effects } from './effects';
import { Horizon, HORIZON_GLSL, horizonUniforms } from './horizon';
import { ATMOSPHERE_GLSL, skyTime, uAtm } from './sky';
import { waterAt, waterUniforms } from './water';

const RINGS = 10, WAKES = 6;
const RING_LIFE = 9; // s
/** Places round a point where the shadow of the clouds is looked at. */
const AROUND = lite ? 3 : 6;
/** Swell: length (m), height (m), direction (radians). In a storm nearly three times as high. */
const SWELL = [[88, 0.5, 0.35], [61, 0.34, 0.95], [41, 0.22, -0.15], [27, 0.13, 0.6]] as const;
/** Where the waves run to, on the whole (radians). */
const WIND = 0.4;

export const seaUniforms = {
  ...cloudUniforms,
  ...horizonUniforms,
  /** Where, seconds since (< 0 = none), and size (m). */
  uRings: { value: Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -1, 1)) },
  /** Of two each: where the stern is and which way it goes; length (m, 0 = none) and speed (m/s). */
  uWakes: { value: Array.from({ length: WAKES * 2 }, () => new THREE.Vector4()) },
};

const SWELL_GLSL = /* glsl */ `
/** Slope and height of the swell. Waves shorter than what can be seen are left out. */
vec3 seaSwell(vec2 p, float footprint) {
  // Crests that aren't quite straight, or the four of them would weave a cloth.
  p += 9.0 * vec2(sin(p.y / 71.0 + 1.3 * sin(p.x / 113.0)), sin(p.x / 83.0 + 1.1 * sin(p.y / 131.0)));
  float high = uAtm[3].w * uAtm[3].w * 0.9;
  vec3 s = vec3(0.0);
  ${SWELL.map(([long, high, a]) => {
    const k = (2 * Math.PI) / long, f = (n: number) => n.toFixed(5);
    return `{ float a = dot(p, vec2(${f(k * Math.cos(a))}, ${f(k * Math.sin(a))})) - uTime * ${f(Math.sqrt(9.81 * k))}, seen = 1.0 - smoothstep(${f(long * 0.1)}, ${f(long * 0.4)}, footprint);
    s += vec3(${f(high * k * Math.cos(a))} * cos(a), ${f(high * k * Math.sin(a))} * cos(a), ${f(high)} * sin(a)) * seen; }`;
  }).join('\n  ')}
  // They come in groups.
  return s * high * (0.62 + 0.38 * sin(p.x / 97.0 + 1.7 * sin(p.y / 143.0) - uTime * 0.06) * sin(p.y / 118.0 + 1.3 * sin(p.x / 171.0)));
}`;

/** Needs ATMOSPHERE_GLSL and `uTime`. Gives hash() and waterColor(). */
export const SEA_GLSL = /* glsl */ `
${CLOUD_MAP_GLSL}
${HORIZON_GLSL}
uniform vec4 uRings[${RINGS}];
uniform vec4 uWakes[${WAKES * 2}];
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
/** Gradient of smooth value noise, and its value. */
vec3 noiseSlope(vec2 p) {
  vec2 i = floor(p), f = p - i;
  vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
  float a = hash(i), b = hash(i + vec2(1, 0)), c = hash(i + vec2(0, 1)), d = hash(i + vec2(1, 1));
  return vec3(du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx), a + (b - a) * u.x + (c - a) * u.y + (a - b - c + d) * u.x * u.y);
}
${SWELL_GLSL}
/**
 * Slope of the waves at p: noise layers running with the wind at the speed of real waves of
 * their length. Adds the variance of those too small to see to \`rough\`.
 */
vec2 waves(vec2 p, float footprint, inout float rough) {
  vec2 slope = vec2(0.0);
  float len = 74.0, dir = 0.15;
  for (int i = 0; i < 7; i++) {
    float seen = 1.0 - smoothstep(0.08, 0.35, footprint / len);
    if (seen > 0.0) {
      vec2 d = vec2(cos(dir), sin(dir)), s = vec2(-d.y, d.x);
      // Crests are longer across the wind than along it; the short ones are choppy, and cross each other.
      float wide = i < 2 ? 0.45 : 0.72;
      vec2 q = vec2(dot(p, d) - sqrt(1.56 * len) * uTime, dot(p, s) * wide) / len;
      vec2 g = noiseSlope(q + float(i) * 17.3).xy * 0.075 * seen;
      // The longest is for a calm sea: in a storm the swell is bigger, and it would only draw blotches.
      if (i == 0) g *= 1.0 - smoothstep(1.0, 1.6, uAtm[3].w);
      slope += g.x * d + g.y * wide * s;
    }
    rough += 0.0021 * (1.0 - seen * seen);
    len *= i == 0 ? 0.4 : 0.5; dir += i % 2 == 0 ? 0.9 : -1.35;
  }
  return slope;
}
/** Wakes of ships and rings of what has fallen in: slope and foam. */
vec3 seaMarks(vec2 p, float footprint) {
  vec3 s = vec3(0.0);
  for (int i = 0; i < ${WAKES}; i++) {
    vec4 w = uWakes[i * 2], e = uWakes[i * 2 + 1];
    vec2 d = p - w.xy;
    float back = -dot(d, w.zw), side = dot(d, vec2(-w.w, w.z)), y = abs(side), reach = e.x * 11.0;
    if (e.x <= 0.0 || back < -e.x || back > reach || y > back * 0.4 + e.x) continue;
    float fade = 1.0 - max(back, 0.0) / reach, wide = e.x * 0.11 + max(back, 0.0) * 0.035, arm = (y - max(back + e.x * 0.8, 0.0) * 0.32) / (1.5 + max(back, 0.0) * 0.05);
    float arms = exp(-arm * arm) * fade;
    s.z += (0.95 * exp(-(y * y) / (wide * wide)) * smoothstep(-e.x * 0.1, e.x * 0.1, back) * fade * fade + 0.5 * arms * fade) * smoothstep(0.0, 3.0, e.y);
    if (footprint < 5.0) s.xy += normalize(vec2(-w.w, w.z) * sign(side) + w.zw) * arms * 0.16 * cos(6.2832 * (back * 0.5 + y) / (2.5 + e.y * 0.9));
  }
  for (int i = 0; i < ${RINGS}; i++) {
    vec4 o = uRings[i];
    if (o.z < 0.0) continue;
    vec2 d = p - o.xy;
    float r = length(d), at = o.w * 0.5 + o.z * (4.0 + o.w * 0.25), wide = 2.0 + o.w * 0.25, k = (r - at) / wide, fade = 1.0 - o.z / ${RING_LIFE.toFixed(1)};
    if (r > at + wide * 3.0) continue;
    s.xy += d / max(r, 0.5) * 0.3 * fade * exp(-k * k) * cos(k * 2.6);
    s.z += fade * (exp(-k * k * 2.0) * 0.45 * fade + smoothstep(o.w * (1.0 + 0.12 * o.z), o.w * 0.3, r));
  }
  return s;
}
/** The shadow of the clouds on the water. The sun is no point and the light gets round them: from up here it has no edge. */
float seaShade(vec2 p) {
  float s = 2.0 * cloudShade(vec3(p, 0.0));
  for (int i = 0; i < ${AROUND}; i++) { float a = float(i) * ${((2 * Math.PI) / AROUND).toFixed(4)}; s += cloudShade(vec3(p + 260.0 * vec2(cos(a), sin(a)), 0.0)); }
  return s / ${(AROUND + 2).toFixed(1)};
}
/** White crests, few on a fine day and many in a storm: short, thin and ragged, across the wind, with torn foam left behind them. 0..1. */
float whitecaps(vec2 p, float height, float wind, float footprint) {
  const vec2 W = vec2(${Math.cos(WIND).toFixed(5)}, ${Math.sin(WIND).toFixed(5)});
  float far = 0.035 * wind * smoothstep(3.0, 14.0, footprint), near = 1.0 - smoothstep(mix(1.0, 3.0, wind), mix(3.0, 14.0, wind), footprint);
  if (near <= 0.0) return far;
  vec2 q = vec2(dot(p, W), dot(p, vec2(-W.y, W.x)));
  // Where the sea is breaking: places that come and go, more of them on the swell.
  float place = noiseSlope(vec2(q.x - uTime * 3.0, q.y) / 47.0 + 3.7).z + height / (uAtm[3].w * uAtm[3].w) * 0.16, much = mix(0.74, 0.3, wind);
  float here = smoothstep(much, much + 0.3, place);
  if (here <= 0.0) return far;
  // What can't be seen of the small bits is left at its mean, and the edges as soft as a pixel.
  float fine = footprint < 1.5 ? mix(noiseSlope(q * vec2(1.1, 0.8) + vec2(-uTime * 0.5, uTime * 0.2)).z * 0.6 + noiseSlope(q * 2.9 + 9.1).z * 0.4, 0.5, smoothstep(0.4, 1.5, footprint)) : 0.5;
  float bend = noiseSlope(q / 13.0 + 5.3).z, rag = noiseSlope(q / vec2(3.1, 4.3) + 21.0).z;
  // Rows of crests running with the wind: steep in front, the foam trailing behind.
  float row = (q.x - uTime * 5.5 + 15.0 * bend + 2.2 * rag) / 21.0, at = fract(row), behind = 1.0 - at;
  float part = noiseSlope(vec2(q.y / 9.0, floor(row) * 7.31 + 0.5)).z;
  float alive = here * smoothstep(mix(0.45, 0.3, wind), mix(0.7, 0.5, wind), part), soft = 0.1 + 0.25 * smoothstep(0.3, 3.0, footprint);
  float lip = alive * smoothstep(0.0, 0.03 + footprint / 21.0, behind) * (1.0 - smoothstep(0.03, 0.06 + 0.16 * rag, behind));
  float tail = alive * smoothstep(0.02, 0.1, behind) * (1.0 - smoothstep(0.1, 0.75, behind));
  float foam = smoothstep(0.42 - soft, 0.42 + soft, lip * (0.1 + 1.7 * fine)) * 0.95;
  // Holes in it, like lace, along the wind.
  float lace = 1.0 - abs(2.0 * noiseSlope(q / vec2(3.6, 2.1) + vec2(1.5 * rag, 1.5 * bend + 0.9 * fine)).z - 1.0);
  foam = max(foam, 0.5 * tail * smoothstep(0.6, 1.05, lace * 0.65 + fine * 0.6));
  return foam * near + far;
}
/** \`p\` on the surface, \`view\` from there to the eye, \`footprint\` the size of a pixel on it (m). */
vec3 waterColor(vec2 p, vec3 view, float footprint) {
  float rough = 0.005;
  vec2 s = waves(p, footprint, rough);
  // Slow, broad patches of wind.
  float gust = 0.87 + 0.13 * sin(p.x / 610.0 + 2.0 * sin(p.y / 940.0)) * sin(p.y / 730.0 + uTime * 0.02);
  gust *= uAtm[3].w;
  s *= gust;
  rough *= gust * gust;
  vec3 swell = seaSwell(p, footprint), marks = seaMarks(p, footprint);
  s += swell.xy + marks.xy;
  // The swell too far away to be seen still scatters the light.
  rough += 0.0035 * uAtm[3].w * smoothstep(3.0, 26.0, footprint);
  float wind = smoothstep(0.85, 1.75, uAtm[3].w), grain = 0.5;
  if (footprint < 1.2) grain = mix(noiseSlope(p * 1.3 + vec2(uTime * 0.35)).z * 0.65 + noiseSlope(p * 3.7).z * 0.35, 0.5, smoothstep(0.3, 1.2, footprint));
  float foam = clamp(whitecaps(p, swell.z, wind, footprint) + marks.z * smoothstep(0.12, 0.7, grain + marks.z * 0.4), 0.0, 1.0);
  vec3 n = normalize(vec3(-s, 1.0));
  float nv = max(dot(n, view), 0.02), shade = seaShade(p);
  // Waves tilt towards the viewer at grazing angles, so distant water never becomes a mirror.
  float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0) * mix(1.0, 0.55, smoothstep(0.0, 0.03, rough));
  vec3 r = reflect(-view, n);
  r.z = abs(r.z) + sqrt(rough) * 0.6;
  r = normalize(r);
  vec3 sky = atmSky(r);
  if (uCloud[0].w > 0.5) sky = mix(sky, uCloud[2].rgb, 0.6 * cloudOver(p + r.xy / max(r.z, 0.05) * uCloud[0].x).x * smoothstep(0.03, 0.3, r.z));
  // Where there is land that way, the land: in the shade, for it stands against the light, or lit a little.
  float hid = sunHidden(p);
  sky = mix(sky, atmSky(vec3(0.0, 0.0, 1.0)) * vec3(0.24, 0.21, 0.16) + SUN_GLOW * uAtm[1].w * 0.05, landTowards(p, r) * 0.85);
  // Light comes through the crests.
  vec3 deep = vec3(0.006, 0.035, 0.062) * (1.0 - 0.35 * shade) + vec3(0.004, 0.05, 0.045) * smoothstep(0.1, 1.6, swell.z) * (0.35 + 0.65 * (1.0 - nv));
  // And more of it on one side of each wave than on the other: from above there is little else to see them by. Always the same side: one that
  // went with the eye would draw rings round the point below it.
  deep *= clamp(1.0 + 3.2 * dot(s, vec2(0.8, 0.6)), 0.5, 1.8);
  vec3 c = mix(deep * DAYLIGHT, sky, F);
  // Sun: the share of wave facets tilted exactly right (Cox-Munk).
  vec3 h = normalize(view + SUN_DIR);
  vec2 t = h.xy / max(h.z, 0.05) + s;
  float facets = exp(-dot(t, t) / (2.0 * rough)) / (6.2831853 * rough);
  float FS = 0.02 + 0.98 * pow(1.0 - max(dot(h, view), 0.0), 5.0);
  float glint = facets * FS / (4.0 * max(nv, 0.08) * pow(h.z, 4.0)) * 0.9 * (1.0 - 0.94 * shade) * (1.0 - hid);
  // Brighter and brighter, but never cut off at white: the edges of whatever crosses it would be sharp.
  c += uAtm[1].w * mix(SUN_GLOW, vec3(1.0, 0.93, 0.8), DAYLIGHT * 0.7) * 1.7 * (1.0 - exp(-glint / 1.7));
  return mix(c, (uAtm[0].rgb * 0.55 + SUN_GLOW * uAtm[1].w * 0.42 * (1.0 - 0.6 * shade)) * (0.8 + 0.2 * grain), foam * 0.92);
}`;

const CELLS = 40, CELL = 24; // m: where there is sea round the camera
const ACROSS = lite ? 128 : 256, EVERY = lite ? 5 : 3; // m between points of the surface
const HIGH = 320; // m: from higher up the shape can't be made out

export class Sea extends THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  private wet = new Uint8Array(CELLS * CELLS);
  private filling = new Uint8Array(CELLS * CELLS);
  private filled = 0;
  private corner = new THREE.Vector2(NaN, 0);
  private mask: THREE.DataTexture;
  private any = false;
  private ring = 0;
  private horizon: Horizon;

  /** `level`: height of the ground there, or null. */
  constructor(private level: (x: number, y: number) => number | null, private effects: Effects) {
    const wet = new Uint8Array(CELLS * CELLS), mask = new THREE.DataTexture(wet, CELLS, CELLS, THREE.RedFormat, THREE.UnsignedByteType);
    mask.minFilter = mask.magFilter = THREE.LinearFilter;
    super(new THREE.PlaneGeometry(ACROSS * EVERY, ACROSS * EVERY, ACROSS, ACROSS), new THREE.ShaderMaterial({
      uniforms: { ...seaUniforms, uAtm, uTime: skyTime, uMask: { value: mask }, uCorner: { value: new THREE.Vector2() } },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        uniform vec4 uAtm[8]; uniform float uTime; uniform sampler2D uMask; uniform vec2 uCorner;
        varying vec2 vSea; varying vec3 vAt; varying float vSwell;
        ${SWELL_GLSL}
        void main() {
          vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
          vSea = p.xy;
          float sea = smoothstep(0.75, 1.0, texture2D(uMask, (p.xy - uCorner) / ${(CELLS * CELL).toFixed(1)}).r), edge = 1.0 - smoothstep(0.6, 0.95, length(position.xy) / ${((ACROSS * EVERY) / 2).toFixed(1)});
          float k = vSwell = sea * edge;
          // A little higher than the flat water there is under it, and well below the land.
          p.z = k > 0.002 ? (seaSwell(p.xy, 0.0).z + 0.8 * uAtm[3].w * uAtm[3].w) * k : -4.0;
          vAt = p;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform float uTime;
        varying vec2 vSea; varying vec3 vAt; varying float vSwell;
        ${ATMOSPHERE_GLSL}
        ${SEA_GLSL}
        void main() {
          // Not over land, nor through it: under the 3D city the terrain lies farther back than it is (terrain.ts).
          if (vSwell < 0.02) discard;
          #include <logdepthbuf_fragment>
          vec3 to = cameraPosition - vAt;
          float far = length(to);
          vec3 view = to / far;
          gl_FragColor = vec4(atmHaze(waterColor(vSea, view, far * length(fwidth(view)) / max(view.z, 0.003)), cameraPosition, vAt), 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    this.mask = mask;
    this.horizon = new Horizon(level);
    this.wet = wet;
    this.frustumCulled = false;
    this.visible = false;
  }

  /** No sea this near the centre (m), only rivers. */
  inland = 0;

  isSea(x: number, y: number): boolean {
    const known = waterAt(x, y);
    if (known) return known.shore > 0;
    const g = this.level(x, y);
    return g !== null && g < 0.35;
  }

  /** Waves with a shape only far enough out for the water to hide the bottom (terrain.ts). */
  private isOpen(x: number, y: number): boolean {
    const known = waterAt(x, y);
    return !known || (known.sea && known.shore > waterUniforms.uShelf.value + 5);
  }

  /** Something heavy falls in: a column of water and rings. */
  splash(at: THREE.Vector3, size: number): void {
    seaUniforms.uRings.value[(this.ring = (this.ring + 1) % RINGS)].set(at.x, at.y, 0, size);
    const { effects } = this, n = Math.min(34, 10 + size * 1.6), from = new THREE.Vector3(at.x, at.y, 0.5), up = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      const high = Math.sqrt(size) * (3 + 7 * Math.random());
      effects.puff(from, up.set(0, 0, high), { size: size * 0.22, grow: size * 0.26, life: 1.3 + Math.random() * 1.3, color: [0.62, 0.68, 0.71], to: [0.5, 0.57, 0.6], alpha: 0.75, drag: 0.35, rise: -9.8 }, size * 0.14, size * 0.16);
    }
    for (let i = 0; i < n / 2; i++) effects.puff(from, up.set(0, 0, 2), { size: size * 0.4, grow: size * 0.35, life: 1.6 + Math.random(), color: [0.6, 0.66, 0.69], alpha: 0.45, drag: 1.6, rise: -1 }, size * 0.4, size * 0.45);
  }
  /** A bullet. */
  drip(at: THREE.Vector3): void {
    for (let i = 0; i < 2; i++) this.effects.puff(at, new THREE.Vector3(0, 0, 7), { size: 0.5, grow: 1.7, life: 0.75, color: [0.65, 0.71, 0.74], alpha: 0.7, drag: 0.6, rise: -9.8 }, 0.2, 0.9);
  }
  /** Spray behind an aircraft that skims the water. */
  skim(p: { pos: THREE.Vector3; vel: THREE.Vector3; left: THREE.Vector3; spec: { span: number } }, dt: number): void {
    const near = 1 - p.pos.z / 15;
    if (near <= 0 || !this.isSea(p.pos.x, p.pos.y)) return;
    // Two sheets of droplets from under the wings, outwards; nearly as fast as the aircraft, and from a little ahead
    // of it, or whoever flies it would never see them.
    const sea = 0.6 * uAtm.value[15];
    for (const side of [-1, 1]) {
      for (let n = dt * (lite ? 110 : 330) * near; n > Math.random(); n--) {
        const out = Math.random(), at = p.pos.clone().addScaledVector(p.left, side * p.spec.span * (0.2 + 0.3 * out)).addScaledVector(p.vel, 0.06 + Math.random() * 0.09).setZ(sea);
        const vel = p.vel.clone().multiplyScalar(0.9 - 0.08 * out).addScaledVector(p.left, side * (3 + 6 * out)).setZ((4 + 5 * Math.random()) * (0.5 + 0.7 * near));
        this.effects.puff(at, vel, { size: 0.3 + 0.5 * Math.random(), grow: 3.2, life: 0.5 + 0.4 * Math.random(), color: [0.7, 0.76, 0.79], alpha: 0.1 + 0.16 * near, drag: 0.25, rise: -9.8 }, 0.3, 1);
      }
    }
  }
  /** The ships under way: `i` its number. */
  wake(i: number, x: number, y: number, fx: number, fy: number, long: number, speed: number): void {
    if (i >= WAKES) return;
    seaUniforms.uWakes.value[i * 2].set(x - fx * long * 0.45, y - fy * long * 0.45, fx, fy);
    seaUniforms.uWakes.value[i * 2 + 1].set(long, speed, 0, 0);
  }
  /** Another place, or the battle is over. */
  reset(): void {
    for (const r of seaUniforms.uRings.value) r.z = -1;
    for (const w of seaUniforms.uWakes.value) w.set(0, 0, 0, 0);
    this.corner.set(NaN, 0);
    this.any = false;
    this.filled = 0;
    this.horizon.reset();
  }

  update(dt: number, camera: THREE.Vector3): void {
    if (!this.inland) this.horizon.update(dt);
    for (const r of seaUniforms.uRings.value) if (r.z >= 0 && (r.z += dt) > RING_LIFE) r.z = -1;
    // Where the sea is, a few points in each frame; the new map takes over once it is complete.
    if (camera.z < HIGH) {
      if (this.filled === 0) this.corner.set(Math.round(camera.x / CELL - CELLS / 2) * CELL, Math.round(camera.y / CELL - CELLS / 2) * CELL);
      for (const end = Math.min(CELLS * CELLS, this.filled + 200); this.filled < end; this.filled++) {
        const x = this.filled % CELLS, y = Math.floor(this.filled / CELLS);
        const [e, n] = [this.corner.x + (x + 0.5) * CELL, this.corner.y + (y + 0.5) * CELL];
        this.filling[this.filled] = Math.hypot(e, n) >= this.inland * 1.2 && this.isSea(e, n) && this.isOpen(e, n) ? 255 : 0;
      }
      if (this.filled === CELLS * CELLS) {
        // Not where there is land in the next cell: there the water is flat, and ends where the photo says.
        const { filling } = this;
        for (let i = 0; i < filling.length; i++) {
          const x = i % CELLS, y = Math.floor(i / CELLS);
          let all = x > 0 && y > 0 && x < CELLS - 1 && y < CELLS - 1;
          for (let k = 0; all && k < 9; k++) all = filling[i + (k % 3) - 1 + (Math.floor(k / 3) - 1) * CELLS] > 0;
          this.wet[i] = all ? 255 : 0;
        }
        this.any = this.wet.includes(255);
        this.mask.needsUpdate = true;
        this.material.uniforms.uCorner.value.copy(this.corner);
        this.filled = 0;
      }
    }
    this.visible = this.any && camera.z < HIGH;
    this.position.set(Math.round(camera.x / EVERY) * EVERY, Math.round(camera.y / EVERY) * EVERY, 0);
    this.updateMatrixWorld();
  }
}
