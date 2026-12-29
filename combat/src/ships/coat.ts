// What ships are made of. One material for a whole ship: each corner knows what it belongs to (kit.ts, STUFFS), and the shader
// draws the plates of the hull and their seams, the planks of the decks, the weed at the waterline, and the rust that runs down.
import * as THREE from 'three';
import { airUniforms, NOISE } from '../planes/coat';
import { MOUNTS, STUFFS, type Mount, type Stuff } from './kit';

export interface Paint {
  name: string;
  hull: string; upper: string;
  /** Between the red bottom and the hull's colour, and how high it goes, m; a line along the top of the hull. */
  boot?: string; line?: number;
  planks?: string; iron?: string; white?: string; buff?: string; band?: string; gun?: string;
}
const USUAL: Record<Stuff, [string, number, number]> = {
  hull: ['#39434a', 0.55, 0], upper: ['#d9d6c8', 0.5, 0], planks: ['#a98a5f', 0.85, 0], iron: ['#5d5a52', 0.85, 0], white: ['#dcd9cc', 0.5, 0], buff: ['#b98d47', 0.55, 0], black: ['#17181a', 0.6, 0], glass: ['#10181c', 0.06, 0],
  canvas: ['#8d876c', 0.95, 0], brass: ['#a07b39', 0.35, 0.35], timber: ['#7b542c', 0.6, 0], rope: ['#39342b', 0.95, 0], red: ['#7d2a20', 0.7, 0], dark: ['#232527', 0.65, 0.1], gun: ['#7f878b', 0.5, 0], band: ['#dcd9cc', 0.5, 0],
};
/** For all ships: rust and dirt, 0..1; how many windows are lit by night; and rain. */
export const shipUniforms = { uAge: { value: 0.45 }, uLamps: { value: 0 }, uWet: airUniforms.uRainOn };

/** `trained(position, true)`: where a corner is with its gun pointed. Needs `attribute vec2 kind`. */
export const TRAINED_GLSL = /* glsl */ `
uniform vec4 uMountAt[${MOUNTS}]; uniform vec2 uPin[${MOUNTS}], uAim[${MOUNTS}];
vec3 trained(vec3 p, bool point) {
  if (kind.y < 1.5) return p;
  int part = int(kind.y + 0.5), i = part / 2 - 1;
  vec4 m = uMountAt[i]; vec2 a = uAim[i];
  if (point) p -= m.xyz;
  if (part % 2 == 1) {
    vec2 o = point ? uPin[i] : vec2(0.0); float c = cos(a.y), s = sin(a.y);
    p.xz -= o; p.xz = vec2(p.x * c - p.z * s, p.x * s + p.z * c) + o;
  }
  float t = m.w + a.x, c = cos(t), s = sin(t);
  p.xy = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  return point ? p + m.xyz : p;
}`;
/** The uniforms of that, and where each gun points. */
export function trainedUniforms(mounts: Mount[]): { aim: THREE.Vector2[]; uniforms: Record<string, THREE.IUniform> } {
  const aim = Array.from({ length: MOUNTS }, (_, i) => new THREE.Vector2(0, mounts[i]?.idle ?? 0));
  const at = Array.from({ length: MOUNTS }, (_, i) => (mounts[i] ? new THREE.Vector4(...mounts[i].at, mounts[i].rest) : new THREE.Vector4())), pin = Array.from({ length: MOUNTS }, (_, i) => new THREE.Vector2(...(mounts[i]?.pin ?? [0, 0])));
  return { aim, uniforms: { uMountAt: { value: at }, uPin: { value: pin }, uAim: { value: aim } } };
}

export type ShipMaterial = THREE.MeshStandardMaterial & { aim: THREE.Vector2[]; char: { value: number }; paint(p: Paint): void };
/** Every ship has its own, because of where its guns look; the program is the same for all. */
export function shipMaterial(paint: Paint, mounts: Mount[], draught: number): ShipMaterial {
  const tints = STUFFS.map(() => new THREE.Vector3()), rough = STUFFS.map((s) => new THREE.Vector2(USUAL[s][1], USUAL[s][2])), { aim, uniforms } = trainedUniforms(mounts);
  const boot = new THREE.Vector4(), bootColour = new THREE.Vector3(), c = new THREE.Color();
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide }) as unknown as ShipMaterial;
  m.aim = aim;
  m.char = { value: 0 };
  m.paint = (p) => {
    STUFFS.forEach((s, i) => { c.set((p as unknown as Record<string, string | undefined>)[s] ?? (s === 'gun' ? p.upper : USUAL[s][0])); tints[i].set(c.r, c.g, c.b); });
    c.set(p.boot ?? '#141516');
    bootColour.set(c.r, c.g, c.b);
    // Red up to a little above the water, then the boot topping; the white line; and how deep it goes.
    boot.set(0.12, 0.85, p.line ?? 0, draught);
  };
  m.paint(paint);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shipUniforms, { uTint: { value: tints }, uSkin: { value: rough },...uniforms, uBoot: { value: boot }, uBootColour: { value: bootColour }, uChar: m.char });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec2 kind;
${TRAINED_GLSL}
varying vec3 vShip, vShipN; flat varying int vKind;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = trained(normal, false);\n')
      .replace('#include <begin_vertex>', 'vec3 transformed = trained(position, true);\nvShip = position; vShipN = normal; vKind = int(kind.x + 0.5);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uTint[${STUFFS.length}], uBootColour; uniform vec2 uSkin[${STUFFS.length}]; uniform vec4 uBoot; uniform float uAge, uLamps, uWet, uChar;
uniform highp mat3 normalMatrix;
varying vec3 vShip, vShipN; flat varying int vKind;
${NOISE}
/** 1 on a line of half the width w, smooth over a pixel. */
float seam(float d, float w, float px) { return (1.0 - smoothstep(w, w + px, abs(d))) * min(1.0, w * 2.0 / px); }`)
      .replace('#include <map_fragment>', /* glsl */ `
        vec3 q = vShip, qn = normalize(vShipN), lean = vec3(0.0);
        float px = length(fwidth(q)) + 1e-5, rust = 0.0, gloss = uSkin[vKind].x, wall = 1.0 - abs(qn.z), lit = 0.0;
        float big = coatNoise(q * 0.35 + 7.0), mid = coatNoise(q * 1.7 + 3.0), fine = px < 0.12 ? coatNoise(q * 11.0) : 0.5;
        vec3 tint = uTint[vKind];
        bool hull = vKind == 0, steel = hull || vKind == 1 || vKind == 14 || vKind == 4 || vKind == 5 || vKind == 15, iron = vKind == 3, gun = vKind == 14;
        if (hull) {
          if (q.z < uBoot.x) tint = uTint[12]; else if (q.z < uBoot.y) tint = uBootColour;
          else if (uBoot.z > 0.0) tint = mix(tint, uTint[4], seam(q.z - uBoot.z, 0.11, px));
        }
        if (steel || iron) {
          // Plates: strakes along the hull, their ends not in line, each of a slightly different tone, bent in between the frames.
          vec2 size = hull ? vec2(6.4, 1.75) : iron ? vec2(5.0, 1.6) : gun ? vec2(40.0) : vec2(3.6, 2.4), u = iron ? q.xy : abs(qn.x) > abs(qn.y) ? q.yz : q.xz;
          float row = floor(u.y / size.y), along = u.x / size.x + 0.5 * mod(row, 2.0) + 0.13 * row, col = floor(along);
          vec2 f = vec2((fract(along) - 0.5) * size.x, (fract(u.y / size.y) - 0.5) * size.y);
          float edge = max(seam(abs(f.x) - size.x * 0.5, 0.012, px), seam(abs(f.y) - size.y * 0.5, 0.018, px)), tone = coatHash(vec3(col, row, 3.0));
          tint *= 0.95 + 0.1 * tone;
          tint *= 1.0 - 0.35 * edge;
          // Rivets along the seams, near by.
          if (px < 0.02 && !iron) {
            vec2 r = vec2(abs(abs(f.y) - size.y * 0.5) - 0.07, fract(u.x / 0.16) * 0.16 - 0.08);
            tint *= 1.0 - 0.2 * smoothstep(0.024, 0.014, length(r)) * smoothstep(0.02, 0.008, px);
          }
          // The hungry horse: plating sinks between the frames.
          if (hull && px < 0.5) lean.x = 0.028 * sin(q.x * 6.2832 / 0.75) * smoothstep(0.5, 0.1, px) * smoothstep(0.0, 1.0, wall) * (0.4 + 0.6 * tone);
          lean += edge * 0.05 * vec3(0.0, 0.0, 1.0);
          // Rust: in patches, and weeping down from seams and from whatever sticks out.
          float run = coatNoise(vec3(q.x * 2.6, q.y * 2.6, q.z * 0.16 + 5.0)), thin = coatNoise(vec3(q.x * 9.0, q.y * 9.0, q.z * 0.3));
          float from = mix(1.0, 0.56, uAge), patches = smoothstep(from, from + 0.13, big * 0.4 + mid * 0.38 + fine * 0.22 + (hull ? 0.06 * smoothstep(2.4, 0.4, q.z) : 0.0));
          float weeps = wall * smoothstep(0.62, 0.9, run * 0.55 + thin * 0.45) * smoothstep(0.35, 0.7, big + 0.3 * mid) * uAge * 0.85;
          if (iron) { patches = max(patches, 0.35 * uAge * smoothstep(0.45, 0.8, mid)); weeps = 0.0; }
          rust = clamp(max(patches * (gun ? 0.35 : 0.8), weeps) + edge * 0.5 * uAge * step(0.4, mid), 0.0, 0.9);
          tint = mix(tint, mix(vec3(0.13, 0.045, 0.02), vec3(0.31, 0.12, 0.045), 0.55 * fine + 0.45 * mid), rust);
          // Chalk on what faces the sky, and salt in runs.
          float light = dot(tint, vec3(0.2126, 0.7152, 0.0722));
          tint = mix(tint, vec3(light) * 0.6 + tint * 0.5 + 0.02, uAge * (0.25 + 0.35 * big) * (1.0 - rust));
          tint = mix(tint, tint * 1.5 + 0.03, 0.4 * uAge * wall * smoothstep(0.55, 0.85, coatNoise(vec3(q.x * 5.0, q.y * 5.0, q.z * 0.22 + 40.0))) * (hull ? 1.0 : 0.4));
          if (hull) {
            // Weed and slime where it is always wet; below, barnacles.
            float wet = smoothstep(0.75, -0.1, q.z + 0.5 * (mid - 0.5) + 0.3 * (thin - 0.5));
            tint = mix(tint, vec3(0.045, 0.062, 0.03) * (0.7 + 0.7 * fine), wet * smoothstep(-1.8, 0.0, q.z) * (0.3 + 0.55 * uAge));
            tint = mix(tint, vec3(0.24, 0.22, 0.17) * (0.6 + 0.6 * fine), smoothstep(0.0, -0.6, q.z) * uAge * smoothstep(0.55, 0.8, mid * 0.5 + fine * 0.5) * 0.7);
            gloss = mix(gloss, 0.22, wet);
          }
          if (iron) tint *= 0.82 + 0.3 * mid;
        } else if (vKind == 2) {
          // Teak: planks along the ship, pitch between them, butts here and there, darker where people walk.
          float p = q.y / 0.15, k = floor(p), butt = (q.x + 5.0 * coatHash(vec3(k, 1.0, 2.0))) / 5.0, near = smoothstep(0.12, 0.03, px);
          float tone = coatHash(vec3(k, floor(butt), 9.0));
          tint *= mix(1.0, 0.8 + 0.4 * tone, 0.35 + 0.65 * near);
          tint *= 0.86 + 0.28 * coatNoise(vec3(q.x * 0.8, q.y * 26.0, 1.0)) * near;
          tint *= 1.0 - 0.75 * max(seam((fract(p) - 0.5 - sign(fract(p) - 0.5) * 0.5) * 0.15, 0.006, px), seam((fract(butt) - 0.5 - sign(fract(butt) - 0.5) * 0.5) * 5.0, 0.006, px));
          tint = mix(tint, vec3(dot(tint, vec3(0.33))) * vec3(1.02, 1.0, 0.95), 0.25 + 0.5 * uAge * big);
          tint *= 1.0 - 0.35 * uAge * smoothstep(0.5, 0.8, mid);
        } else if (vKind == 7) {
          // Some windows are lit by night.
          lit = uLamps * step(0.55, coatHash(floor(q / vec3(1.6, 1.0, 2.2)) + 3.0));
          tint *= 0.7 + 0.6 * mid;
        } else {
          tint *= 0.8 + 0.4 * mix(mid, fine, 0.5);
          if (vKind == 13 || vKind == 11) tint = mix(tint, vec3(0.2, 0.085, 0.035), 0.6 * uAge * smoothstep(0.45, 0.75, mid * 0.5 + fine * 0.5));
        }
        // Soot on top, behind the funnels most of all.
        tint *= 1.0 - 0.22 * uAge * smoothstep(0.5, 1.0, qn.z) * big;
        tint *= 1.0 - 0.25 * uWet;
        // Burnt: black, with the bare plate here and there.
        if (uChar > 0.0) { tint = mix(tint, mix(vec3(0.016), vec3(0.085, 0.05, 0.035), smoothstep(0.5, 0.75, mid)), uChar * smoothstep(0.0, 0.5, uChar + 0.6 * (big - 0.5) + 0.05 * q.z)); lit *= 1.0 - uChar; }
        diffuseColor.rgb *= tint;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(gloss, 0.92, max(rust, 0.4 * uAge * float(steel))), 0.18, 0.7 * uWet);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = uSkin[vKind].y * (1.0 - rust);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + normalMatrix * lean * (gl_FrontFacing ? 1.0 : -1.0));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lit * vec3(1.0, 0.66, 0.3) * 1.6;');
  };
  m.customProgramCacheKey = () => 'ship';
  return m;
}
