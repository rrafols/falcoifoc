// The light of trains by night: what falls out of the windows of their coaches on the ground and on the walls beside the
// line, and the fire of the engine. Added to that of the street lamps (citylights.ts), wherever these light something.
import * as THREE from 'three';
import { lite } from '../device';

/** Trains, and vehicles of all of them together, that light something at once. */
const RUNS = lite ? 2 : 4, MOST = lite ? 10 : 28;
/** m from the camera, up to which they do. */
export const LIT = lite ? 1200 : 2600;
const list = (n: number) => Array.from({ length: n }, () => new THREE.Vector4());
export const trainLightUniforms = {
  /** Middle of the vehicle on the rails, and half the length of its row of windows; 0 for the fire of an engine. */
  uCoach: { value: list(MOST) },
  /** Its direction, how bright it is, and from its middle to its windows (m). */
  uCoachWay: { value: list(MOST) },
  /** A circle round each train, and its vehicles: first + 100 * count. */
  uTrainRun: { value: list(RUNS) },
  uTrainRuns: { value: 0 },
};
export interface Lit { x: number; y: number; z: number; fx: number; fy: number; half: number; wide: number; bright: number }

/** The lit vehicles of each train, nearest train first. */
export function lightTrains(trains: Lit[][]): void {
  const { uCoach, uCoachWay, uTrainRun, uTrainRuns } = trainLightUniforms;
  let n = 0, runs = 0;
  for (const all of trains) {
    const cars = all.slice(0, MOST - n);
    if (!cars.length || runs === RUNS) break;
    let x = 0, y = 0;
    for (const c of cars) (x += c.x / cars.length), (y += c.y / cars.length);
    const r = Math.max(...cars.map((c) => Math.hypot(c.x - x, c.y - y))) + 42;
    uTrainRun.value[runs++].set(x, y, r, n + 100 * cars.length);
    for (const c of cars) {
      uCoach.value[n].set(c.x, c.y, c.z, c.half);
      uCoachWay.value[n++].set(c.fx, c.fy, c.bright, c.wide);
    }
  }
  uTrainRuns.value = runs;
}

/** `trainLight(p)`: what reaches p (world, m). */
export const TRAIN_LIGHT_GLSL = /* glsl */ `
  uniform vec4 uCoach[${MOST}], uCoachWay[${MOST}], uTrainRun[${RUNS}];
  uniform int uTrainRuns;
  vec3 trainLight(vec3 p) {
    vec3 c = vec3(0.0);
    if (uTrainRuns == 0) return c;
    float pixel = fwidth(p.x) + fwidth(p.y);
    for (int k = 0; k < ${RUNS}; k++) {
      if (k >= uTrainRuns) break;
      vec4 run = uTrainRun[k];
      vec2 to = p.xy - run.xy;
      if (dot(to, to) > run.z * run.z) continue;
      int first = int(mod(run.w, 100.0) + 0.5), last = first + int(run.w / 100.0);
      for (int i = first; i < last; i++) {
        vec4 at = uCoach[i], way = uCoachWay[i];
        vec3 d = p - at.xyz;
        float along = dot(d.xy, way.xy), side = abs(d.x * way.y - d.y * way.x);
        if (at.w <= 0.0) {
          // Between the wheels and out of the cab.
          float r2 = dot(d.xy, d.xy);
          c += way.z * vec3(1.0, 0.36, 0.08) * exp(-r2 / 16.0) * smoothstep(6.0, 1.0, abs(d.z));
          continue;
        }
        if (side > 38.0 || abs(along) > at.w + 30.0) continue;
        // From lamps under the roof, over the sill: next to the train it is dark, and the light begins some way off.
        float sill = 3.3 - side * 1.2 / way.w, over = smoothstep(-0.8, 1.0, d.z - sill) * smoothstep(way.w, way.w + 0.6, side) * smoothstep(9.0, 3.2, d.z);
        float ends = smoothstep(1.0 + side * 0.55, -1.0 - side * 0.35, abs(along) - at.w);
        float fall = 1.0 / (1.0 + side * side / 42.0) * smoothstep(38.0, 12.0, side);
        // Each window by itself while it is near, one band farther off.
        float panes = 0.5 + 0.5 * cos(along * 4.18879), sharp = 0.75 * smoothstep(11.0, 3.5, side) * smoothstep(1.2, 0.3, pixel);
        c += way.z * vec3(1.0, 0.7, 0.38) * over * ends * fall * mix(1.0, 1.5 * panes, sharp);
      }
    }
    return c;
  }`;
/**
 * `carriage(p, d, seed, pixel)`: what is seen through a window at p, looking along d, both in the frame of the coach: benches
 * every 1.5 m with people on some, lamps under the roof, the wall across. `pixel`: its size (m), to blur what is too small.
 */
export const CARRIAGE_GLSL = /* glsl */ `
  float seatHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec3 carriage(vec3 p, vec3 d, float seed, float pixel) {
    const float TOP = 3.72, FLOOR = 1.18, BAY = 1.5, EVERY = 3.4;
    float wide = max(1.05, min(1.42, abs(p.y) + 0.5));
    d += vec3(1e-4);
    float ty = ((d.y > 0.0 ? wide : -wide) - p.y) / d.y, tz = ((d.z > 0.0 ? TOP : FLOOR) - p.z) / d.z;
    float t = max(0.0, min(ty, tz));
    vec3 paint = tz < ty ? (d.z > 0.0 ? vec3(0.85, 0.74, 0.55) : vec3(0.16, 0.1, 0.06)) : vec3(0.42, 0.24, 0.11);
    if (ty <= tz) {
      // The windows across, black by night, and the rack above them.
      vec3 h = p + d * t;
      float bay = abs(abs(fract(h.x / BAY) - 0.5) * BAY - 0.33);
      paint *= 1.0 - 0.9 * smoothstep(0.31, 0.27, bay) * smoothstep(1.96, 2.02, h.z) * smoothstep(3.0, 2.94, h.z);
      paint *= 1.0 - 0.5 * smoothstep(0.05, 0.02, abs(h.z - 3.12));
    }
    // The backs of the next benches, with who sits there.
    float way = d.x > 0.0 ? 1.0 : -1.0, first = way > 0.0 ? ceil(p.x / BAY) : floor(p.x / BAY);
    for (int i = 0; i < 3; i++) {
      float n = first + float(i) * way, tx = (n * BAY - p.x) / d.x;
      if (tx < 0.0) continue;
      if (tx > t) break;
      vec3 h = p + d * tx;
      if (abs(h.y) > 0.18 && h.z < 2.42) { t = tx; paint = vec3(0.5, 0.29, 0.13) * (0.75 + 0.25 * smoothstep(0.02, 0.035, abs(fract(h.z * 9.0) - 0.5))); break; }
      float seat = floor(h.y / 0.48), who = seatHash(vec2(n * 7.0 + seat, floor(seed * 97.0)));
      if (who > 0.42) {
        vec2 q = vec2(h.y - (seat + 0.5) * 0.48, h.z - 2.52 - 0.1 * fract(who * 13.0));
        if (length(q * vec2(1.15, 0.9)) < 0.115 || (abs(q.x) < 0.2 && q.y < -0.13)) { t = tx; paint = mix(vec3(0.05, 0.045, 0.04), vec3(0.2, 0.13, 0.09), fract(who * 31.0)); break; }
      }
    }
    vec3 h = p + d * t;
    // Lit by the nearest two lamps.
    float lamp = (floor(h.x / EVERY) + 0.5) * EVERY, light = 0.0;
    vec3 a = vec3(lamp, 0.0, 3.45) - h, b = vec3(lamp + (h.x > lamp ? EVERY : -EVERY), 0.0, 3.45) - h;
    light = 1.0 / (0.5 + dot(a, a)) + 1.0 / (0.5 + dot(b, b)) + 0.16;
    vec3 seen = paint * light * 2.6;
    // The lamps themselves.
    for (int i = -1; i <= 1; i++) {
      vec3 to = vec3((floor(p.x / EVERY) + 0.5 + float(i)) * EVERY, 0.0, 3.45) - p;
      float s = dot(to, d) / dot(d, d);
      if (s > 0.0 && s < t + 0.1) seen += vec3(5.0, 4.2, 2.9) * exp(-pow(length(to - d * s) / 0.1, 2.0)) ;
    }
    // Some compartments are nearly dark, and some have the curtain drawn.
    float bay = floor(p.x / BAY + 0.5), luck = seatHash(vec2(bay + 40.0, floor(seed * 211.0) + step(0.0, p.y) * 9.0));
    float dim = luck < 0.1 ? 0.12 : 0.65 + 0.5 * fract(luck * 17.0);
    if (luck > 0.84) seen = vec3(0.62, 0.36, 0.16) * (0.75 + 0.25 * sin(p.x * 55.0)) * smoothstep(1.9, 2.3, p.z);
    return mix(seen, vec3(0.72, 0.5, 0.27), smoothstep(0.08, 0.5, pixel)) * dim * vec3(1.0, 0.8, 0.55);
  }`;
