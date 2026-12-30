// Ground that has burnt: round patches, black in the middle, that the ground (terrain/terrain.ts) and the trees (trees.ts) share.
// A bomb leaves a small one; a fire in the woods, one that grows.
import * as THREE from 'three';
import { lite } from './device';

const MOST = lite ? 8 : 20;
export interface Scorch { x: number; y: number; radius: number; amount: number }
const list: Scorch[] = [];
/** x, y, radius and how black. */
export const scorchUniforms = { uScorch: { value: Array.from({ length: MOST }, () => new THREE.Vector4()) }, uScorches: { value: 0 } };
export const SCORCH_GLSL = /* glsl */ `
  uniform vec4 uScorch[${MOST}]; uniform int uScorches;
  /** How burnt a place is, 0..1; \`ragged\` = noise about 0 that breaks up the edge. */
  float scorched(vec2 at, float ragged) {
    float most = 0.0;
    for (int i = 0; i < ${MOST}; i++) {
      if (i >= uScorches) break;
      vec4 s = uScorch[i];
      most = max(most, s.w * (1.0 - smoothstep(0.55, 1.0, distance(at, s.xy) / max(s.z, 0.1) + ragged)));
    }
    return most;
  }`;

/** One more; the oldest goes when there are too many. Its values may change until the next `showScorches`. */
export function scorch(x: number, y: number, radius: number, amount: number): Scorch {
  // Another bomb on the same spot only makes it larger.
  const same = list.find((s) => Math.hypot(s.x - x, s.y - y) < Math.max(s.radius, radius) * 0.5);
  if (same) {
    same.radius = Math.max(same.radius, radius) * 1.08;
    same.amount = Math.max(same.amount, amount);
    return same;
  }
  if (list.length >= MOST) list.splice(list.reduce((a, s, i) => (s.radius < list[a].radius ? i : a), 0), 1);
  const s = { x, y, radius, amount };
  list.push(s);
  return s;
}
export function showScorches(): void {
  list.forEach((s, i) => scorchUniforms.uScorch.value[i].set(s.x, s.y, s.radius, s.amount));
  scorchUniforms.uScorches.value = list.length;
}
export function clearScorches(): void {
  list.length = 0;
  showScorches();
}
