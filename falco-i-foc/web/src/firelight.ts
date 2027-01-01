// The light that fires throw on what is around them: ground, houses, trees, aircraft and their own smoke. Worked out anew for each picture
// from the flames there are (effects.ts), those close together as one light: it flickers as they do, and goes out with them.
import { lite } from './device';

const MOST = lite ? 4 : 10;
/** m: flames in the same cube of this size are one light. */
const CUBE = 34;
/** x, y, z and reach (m) of each, the strongest first; the first with reach 0 ends the list. A plain array: every material shares it. */
export const uFires = { value: new Float32Array(MOST * 4) };

/** `fireLight(albedo, p)`: to be added to a surface at p (world). Needs `uAtm`. `firesAt(p, n, wrap)`: only the light. */
export const FIRELIGHT_GLSL = /* glsl */ `
#ifndef FIRELIGHT
#define FIRELIGHT
uniform vec4 uFires[${MOST}];
float firesAt(vec3 p, vec3 n, float wrap) {
  float sum = 0.0;
  for (int i = 0; i < ${MOST}; i++) {
    vec4 f = uFires[i];
    if (f.w <= 0.0) break;
    vec3 to = f.xyz - p;
    float d2 = dot(to, to), far = d2 / (f.w * f.w);
    if (far >= 1.0) continue;
    // Flames are large: what is next to them is lit from many sides.
    sum += (1.0 - far) * (1.0 - far) / (1.0 + 14.0 * far) * mix(max(0.0, dot(n, to) / sqrt(d2 + 9.0)), 1.0, wrap);
  }
  sum /= 1.0 + 0.9 * sum; // many at once don't burn out the picture
  // Under the sun it hardly shows.
  return sum * mix(1.0, 0.2, smoothstep(0.2, 0.8, uAtm[4].x));
}
#endif`;
export const FIRE_COLOUR = 'vec3(1.0, 0.42, 0.1)';

interface Light { w: number; x: number; y: number; z: number; rank: number }
const cubes = new Map<number, Light>();

export function gather(x: number, y: number, z: number, power: number): void {
  if (!(power > 0.01)) return; // faded away
  const key = (Math.floor(x / CUBE) + 4096) * 67108864 + (Math.floor(y / CUBE) + 4096) * 8192 + Math.floor(z / CUBE) + 4096, l = cubes.get(key);
  if (!l) return void cubes.set(key, { w: power, x: x * power, y: y * power, z: z * power, rank: 0 });
  l.w += power;
  l.x += x * power;
  l.y += y * power;
  l.z += z * power;
}
/** After all the flames; `eye`: the nearest matter most. */
export function shine(eye: ArrayLike<number>): void {
  const list = [...cubes.values()], to = uFires.value;
  cubes.clear();
  for (const l of list) {
    l.x /= l.w;
    l.y /= l.w;
    l.z /= l.w;
    l.rank = l.w / (900 + (l.x - eye[0]) ** 2 + (l.y - eye[1]) ** 2 + (l.z - eye[2]) ** 2);
  }
  list.sort((a, b) => b.rank - a.rank);
  // The last one fades in and out, or it would come and go at once.
  const last = list[MOST]?.rank ?? 0;
  to.fill(0);
  for (let i = 0; i < Math.min(MOST, list.length); i++) {
    const l = list[i];
    to.set([l.x, l.y, l.z, Math.max(0.01, 2.9 * Math.sqrt(l.w) * Math.min(1, (1 - last / l.rank) * 4))], i * 4);
  }
}
