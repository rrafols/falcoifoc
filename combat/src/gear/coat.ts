// What the things on the ground are made of. One material for all of it, like the ships' (ships/coat.ts), with the same list
// of stuffs under other names: painted steel with camouflage, tracks, rubber, canvas, sandbags, corrugated iron, brick and boards.
import * as THREE from 'three';
import type { ArmedMaterial } from '../armed';
import { NOISE } from '../planes/coat';
import { shipUniforms, TRAINED_GLSL, trainedUniforms } from '../ships/coat';
import { STUFFS, type Mount, type Stuff } from '../ships/kit';

/** What each of the ships' stuffs is here. */
export const M = {
  concrete: 'hull', paint: 'upper', boards: 'planks', track: 'iron', white: 'white', bags: 'buff', black: 'black', glass: 'glass',
  canvas: 'canvas', brass: 'brass', wood: 'timber', earth: 'rope', red: 'red', dark: 'dark', gun: 'gun', sheet: 'band',
} as const satisfies Record<string, Stuff>;
export type Matter = keyof typeof M;

export interface Coat {
  paint: string;
  /** Patches of two more colours over the paint, and how much of it they cover, 0..1. */
  second?: string; third?: string; camo?: number;
  canvas?: string; red?: string; white?: string;
  /** How far up the mud goes, m, and its colour. */
  mud?: number; soil?: string;
}
/** Colour, roughness, and how much of a metal it is. */
const USUAL: Record<Matter, [string, number, number]> = {
  concrete: ['#8e8a80', 0.95, 0], paint: ['#5b5d3f', 0.72, 0], boards: ['#8a6c45', 0.9, 0], track: ['#4a4139', 0.62, 0.45], white: ['#d8d4c6', 0.75, 0], bags: ['#94835d', 0.98, 0], black: ['#161617', 0.75, 0], glass: ['#10181c', 0.08, 0],
  canvas: ['#7b7656', 0.95, 0], brass: ['#a4803c', 0.35, 0.6], wood: ['#77562f', 0.85, 0], earth: ['#6d5c43', 1, 0], red: ['#8a2a20', 0.7, 0], dark: ['#1f2021', 0.88, 0], gun: ['#5b5d3f', 0.6, 0.05], sheet: ['#8b9194', 0.5, 0.35],
};
export type GearMaterial = THREE.MeshStandardMaterial & ArmedMaterial & { paint(c: Coat): void };
const id = (m: Matter) => STUFFS.indexOf(M[m]);

export function gearMaterial(coat: Coat, mounts: Mount[]): GearMaterial {
  const tints = STUFFS.map(() => new THREE.Vector3()), skin = STUFFS.map(() => new THREE.Vector2()), { aim, uniforms } = trainedUniforms(mounts), c = new THREE.Color();
  const second = new THREE.Vector4(), third = new THREE.Vector4(), soil = new THREE.Vector4();
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, side: THREE.DoubleSide }) as unknown as GearMaterial;
  m.aim = aim;
  m.char = { value: 0 };
  m.paint = (p) => {
    for (const k of Object.keys(M) as Matter[]) {
      const own = k === 'gun' ? p.paint : (p as unknown as Record<string, string | undefined>)[k];
      c.set(own ?? USUAL[k][0]);
      tints[id(k)].set(c.r, c.g, c.b);
      skin[id(k)].set(USUAL[k][1], USUAL[k][2]);
    }
    c.set(p.second ?? p.paint); second.set(c.r, c.g, c.b, p.second ? p.camo ?? 0.5 : 0);
    c.set(p.third ?? p.paint); third.set(c.r, c.g, c.b, p.third ? p.camo ?? 0.5 : 0);
    c.set(p.soil ?? '#75634a'); soil.set(c.r, c.g, c.b, p.mud ?? 0.9);
  };
  m.paint(coat);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms, { uLamps: shipUniforms.uLamps, uWet: shipUniforms.uWet, uTint: { value: tints }, uSkin: { value: skin }, uSecond: { value: second }, uThird: { value: third }, uSoil: { value: soil }, uChar: m.char });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec2 kind;\n${TRAINED_GLSL}\nvarying vec3 vGear, vGearN; varying float vUp; flat varying int vKind;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = trained(normal, false);\n')
      .replace('#include <begin_vertex>', 'vec3 transformed = trained(position, true);\nvGear = position; vGearN = normal; vUp = objectNormal.z; vKind = int(kind.x + 0.5);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec3 uTint[${STUFFS.length}]; uniform vec2 uSkin[${STUFFS.length}]; uniform vec4 uSecond, uThird, uSoil; uniform float uLamps, uWet, uChar;
uniform highp mat3 normalMatrix;
varying vec3 vGear, vGearN; varying float vUp; flat varying int vKind;
${NOISE}
float seam(float d, float w, float px) { return (1.0 - smoothstep(w, w + px, abs(d))) * min(1.0, w * 2.0 / px); }`)
      .replace('#include <map_fragment>', /* glsl */ `
        vec3 q = vGear, qn = normalize(vGearN), lean = vec3(0.0), tint = uTint[vKind];
        float px = length(fwidth(q)) + 1e-5, gloss = uSkin[vKind].x, metal = uSkin[vKind].y, lit = 0.0, wall = 1.0 - abs(qn.z);
        float big = coatNoise(q * 0.45 + 7.0), mid = coatNoise(q * 2.3 + 3.0), fine = px < 0.06 ? coatNoise(q * 17.0) : 0.5;
        // How sharply it bends: the edges of plates, where the paint goes first.
        float edge = px < 0.03 ? smoothstep(9.0, 40.0, length(fwidth(qn)) / px) : 0.0;
        if (vKind == ${id('canvas')} && uChar > 0.0 && uChar > 0.35 + 0.6 * mid) discard; // the canvas burns first
        if (vKind == ${id('paint')} || vKind == ${id('gun')}) {
          float a = coatNoise(q * vec3(0.8, 0.9, 1.0) + 31.0) + 0.12 * (mid - 0.5), b = coatNoise(q * vec3(0.9, 0.8, 1.1) + 67.0) + 0.12 * (mid - 0.5), soft = 0.012 + px;
          if (uSecond.w > 0.0) tint = mix(tint, uSecond.rgb, smoothstep(-soft, soft, a - 1.0 + uSecond.w));
          if (uThird.w > 0.0) tint = mix(tint, uThird.rgb, smoothstep(-soft, soft, b - 1.05 + uThird.w));
          // Faded by the sun, streaked by the rain.
          tint *= 0.86 + 0.3 * mid;
          tint = mix(tint, vec3(dot(tint, vec3(0.3333))) * 1.25 + 0.01, 0.22 * smoothstep(0.2, 1.0, qn.z) * (0.4 + big));
          float run = coatNoise(vec3(q.x * 7.0, q.y * 7.0, q.z * 0.6 + 9.0));
          tint *= 1.0 - 0.2 * wall * smoothstep(0.55, 0.85, run);
          // Chips: dark primer, then bare steel, along the edges and here and there.
          float chip = smoothstep(0.52, 0.6, 0.35 * edge + 0.55 * fine + 0.25 * mid - 0.12) * max(edge, 0.55 * smoothstep(0.7, 0.8, mid)) * smoothstep(0.05, 0.02, px);
          tint = mix(tint, mix(vec3(0.075, 0.042, 0.028), vec3(0.17, 0.165, 0.155), smoothstep(0.62, 0.72, fine)), 0.85 * chip);
          metal = mix(metal, 0.5, chip * 0.5);
          float rust = smoothstep(0.72, 0.86, mid * 0.6 + run * 0.4) * 0.45;
          tint = mix(tint, vec3(0.2, 0.085, 0.04), rust);
          gloss = mix(gloss, 0.95, rust);
        } else if (vKind == ${id('track')}) {
          // Rust in the hollows, bright where it runs on the ground.
          tint = mix(tint, vec3(0.17, 0.095, 0.055), 0.6 * smoothstep(0.35, 0.75, mid * 0.5 + fine * 0.5));
          tint = mix(tint, vec3(0.3, 0.29, 0.27), 0.65 * edge);
          tint *= 0.75 + 0.5 * fine;
        } else if (vKind == ${id('bags')}) {
          // Sacking: a weave, stains, and each bag of its own shade.
          float weave = px < 0.006 ? sin(q.x * 900.0 + q.y * 520.0) * sin(q.z * 1000.0) : 0.0;
          tint *= (0.62 + 0.75 * mix(coatNoise(floor(q * vec3(1.6, 1.6, 4.0)) * 3.1), mid, 0.4)) * (1.0 + 0.16 * weave) * (0.85 + 0.3 * fine);
          lean += (vec3(coatNoise(q * 9.0), coatNoise(q * 9.0 + 40.0), coatNoise(q * 9.0 + 80.0)) - 0.5) * 0.5 * smoothstep(0.08, 0.02, px);
        } else if (vKind == ${id('canvas')}) {
          float fold = coatNoise(q * vec3(1.3, 2.2, 5.0) + 11.0);
          lean += (vec3(fold, coatNoise(q * vec3(2.2, 1.3, 4.0) + 50.0), mid) - 0.5) * 0.42 * smoothstep(0.3, 0.05, px);
          tint *= (0.72 + 0.5 * fold) * (0.9 + 0.2 * fine);
          tint *= 1.0 - 0.3 * seam(fract(q.x / 1.1) * 1.1 - 0.55, 0.01, px);
          tint = mix(tint, vec3(dot(tint, vec3(0.3333))), 0.25 * big);
        } else if (vKind == ${id('sheet')}) {
          // Corrugated iron: waves along x, sheets of 3 m, rust where they overlap.
          float wave = 6.2832 * q.x / 0.15, near = smoothstep(0.07, 0.02, px);
          lean.x += 0.62 * cos(wave) * near;
          float joint = seam(fract(q.x / 0.9) * 0.9 - 0.45, 0.012, px), rust = smoothstep(0.5, 0.78, big * 0.5 + mid * 0.35 + 0.25 * joint);
          tint *= (0.8 + 0.35 * coatNoise(vec3(floor(q.x / 0.9) * 5.3, 1.0, 2.0))) * (1.0 - 0.3 * joint) * mix(0.93, 0.85 + 0.15 * sin(wave), near);
          tint = mix(tint, mix(vec3(0.15, 0.06, 0.03), vec3(0.3, 0.13, 0.06), fine), rust * 0.85);
          gloss = mix(gloss, 0.95, rust); metal *= 1.0 - rust;
        } else if (vKind == ${id('boards')} || vKind == ${id('wood')}) {
          bool boards = vKind == ${id('boards')};
          vec2 u = abs(qn.z) > 0.6 ? q.yx : abs(qn.y) > abs(qn.x) ? q.zx : q.zy;
          float wide = boards ? 0.2 : 0.6, k = floor(u.x / wide), gap = seam(fract(u.x / wide) * wide - wide * 0.5, 0.0, 1.0), near = smoothstep(0.08, 0.02, px);
          tint *= (0.72 + 0.55 * mix(0.5, coatHash(vec3(k, 3.0, 5.0)), boards ? 1.0 : 0.4)) * (0.8 + 0.4 * coatNoise(vec3(u.x * 34.0, u.y * 2.0, 1.0)) * near);
          gap = seam((0.5 - abs(fract(u.x / wide) - 0.5)) * wide, 0.007, px);
          tint *= 1.0 - (boards ? 0.75 : 0.0) * gap;
          tint = mix(tint, vec3(dot(tint, vec3(0.3333))) * vec3(1.03, 1.0, 0.95), 0.5 * big);
        } else if (vKind == ${id('concrete')}) {
          tint *= (0.7 + 0.35 * big + 0.2 * mid) * (0.92 + 0.16 * fine);
          tint *= 1.0 - 0.25 * wall * smoothstep(0.6, 0.85, coatNoise(vec3(q.x * 3.0, q.y * 3.0, q.z * 0.3)));
        } else if (vKind == ${id('white')}) {
          // Plaster or white paint, dirty from below and under whatever sticks out.
          tint *= 0.84 + 0.16 * mid + 0.08 * fine;
          tint *= 1.0 - 0.17 * wall * smoothstep(0.55, 0.95, coatNoise(vec3(q.x * 4.0, q.y * 4.0, q.z * 0.35 + 3.0)));
          tint = mix(tint, vec3(0.33, 0.27, 0.2), 0.6 * smoothstep(0.76, 0.8, big * 0.6 + mid * 0.4));
        } else if (vKind == ${id('glass')}) {
          lit = uLamps * step(0.5, coatHash(floor(q / vec3(2.1, 2.1, 3.0)) + 3.0));
          tint *= 0.6 + 0.8 * mid;
        } else if (vKind == ${id('earth')}) {
          tint *= 0.6 + 0.5 * mid + 0.35 * fine;
          lean += (vec3(mid, coatNoise(q * 2.3 + 60.0), fine) - 0.5) * 0.5 * smoothstep(0.2, 0.04, px);
        } else {
          tint *= 0.82 + 0.36 * mix(mid, fine, 0.5);
        }
        // Mud thrown up from the ground, and dust on whatever lies flat.
        float low = uSoil.w > 0.0 && vKind != ${id('earth')} && vKind != ${id('concrete')} && vKind != ${id('glass')} ? smoothstep(uSoil.w, 0.0, q.z + 0.5 * (mid - 0.5)) : 0.0;
        float dirt = max(low * smoothstep(0.25, 0.6, 0.6 * low + 0.35 * mid + 0.2 * fine) * 0.85, 0.3 * smoothstep(0.55, 1.0, vUp) * (0.4 + 0.6 * big));
        if (vKind != ${id('glass')}) { tint = mix(tint, uSoil.rgb * (0.7 + 0.6 * fine), dirt); gloss = mix(gloss, 0.98, dirt); metal *= 1.0 - dirt; }
        tint = mix(tint, vec3(0.78, 0.82, 0.88), uAtm[3].y * 0.9 * smoothstep(0.45, 0.85, vUp + 0.3 * (mid - 0.5)));
        tint *= 1.0 - 0.28 * uWet;
        if (uChar > 0.0) {
          tint = mix(tint, mix(vec3(0.014), vec3(0.07, 0.036, 0.022), smoothstep(0.5, 0.8, mid * 0.7 + fine * 0.3)), min(1.0, uChar * 1.4) * smoothstep(0.0, 0.4, uChar + 0.7 * (big - 0.5)) * 0.96);
          gloss = mix(gloss, 0.97, uChar); metal *= 1.0 - uChar; lit *= 1.0 - uChar;
        }
        diffuseColor.rgb *= tint;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(gloss, 0.22, 0.6 * uWet);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = metal;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + normalMatrix * lean * (gl_FrontFacing ? 1.0 : -1.0));')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += lit * vec3(1.0, 0.66, 0.3) * 1.3;');
  };
  m.customProgramCacheKey = () => 'gear';
  return m;
}
