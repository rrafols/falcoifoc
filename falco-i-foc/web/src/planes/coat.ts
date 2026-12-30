// What a battle and the weather do to the surface of an aircraft, over its paint: soot behind the exhausts and the guns,
// oil under the engines, mud thrown up by the wheels, paint gone from the front edges; and rain. It is worked out in the
// shader from where each point is on the aircraft. All those of a type that are equally worn share one material, so that
// they can still be drawn together (batch.ts).
import * as THREE from 'three';
import { lite } from '../device';
import type { PlaneShape } from './shapes';
import { SPECS } from './specs';
import { GREY, metal, SKINS } from './stuffs';
import type { Torn } from './torn';

/** How many degrees of wear there are, from as good as new to the last. */
export const WORN = 8;
const PIPES = lite ? 4 : 6, GUNS = lite ? 2 : 4;

/** The same for every aircraft: how wet it is, 0..1, how dark, 0..1, and the time, s. */
export const airUniforms = { uRainOn: { value: 0 }, uDusk: { value: 0 }, uAirTime: { value: 0 } };

type V3 = [number, number, number];
/** Where one side's exhausts come out, front to rear and how thick; body frame. */
export interface Pipe {
  at: V3;
  dir: V3;
  r: number;
}
/** Every exhaust there is, on both sides. */
export function pipesOf(shape: PlaneShape): Pipe[] {
  const out: Pipe[] = [];
  if (shape.detail) {
    for (const b of shape.detail.bits) if (b.kind === 'exhaust') for (let k = 0; k <= (b.more ?? 0); k++) {
      const s = b.step ?? [0, 0, 0], to: V3 = [b.to[0] + s[0] * k, b.to[1] + s[1] * k, b.to[2] + s[2] * k], dir = new THREE.Vector3(b.to[0] - b.from[0], b.to[1] - b.from[1], b.to[2] - b.from[2]).normalize();
      // One that goes on in another isn't an end.
      if (shape.detail.bits.some((o) => o !== b && o.kind === 'exhaust' && Math.hypot(o.from[0] - to[0], o.from[1] - to[1], o.from[2] - to[2]) < b.r)) continue;
      for (const y of b.single || !to[1] ? [1] : [1, -1]) out.push({ at: [to[0], to[1] * y, to[2]], dir: [dir.x, dir.y * y, dir.z], r: b.r });
    }
    if (out.length) return out;
  }
  for (const e of shape.engines) {
    if (e.jet || e.rocket) continue;
    const [x, y, z] = e.at;
    if (e.radius) for (const s of [1, -1]) out.push({ at: [x - 0.3 - e.length, y + s * e.radius * 0.78, z - e.radius * 0.45], dir: [-1, s * 0.2, 0], r: 0.05 });
    else if (e.exhaust !== null) for (const s of [1, -1]) for (let k = 0; k < 6; k++) {
      const ex = (e.exhaust ?? x - 0.72) - k * 0.2 - 0.13, f = shape.fuselage;
      let i = 1;
      while (i < f.length - 1 && f[i][0] < ex) i++;
      const w = THREE.MathUtils.lerp(f[i - 1][1], f[i][1], THREE.MathUtils.clamp((ex - f[i - 1][0]) / (f[i][0] - f[i - 1][0]), 0, 1));
      out.push({ at: [ex, y + s * (w + 0.08), z + 0.12], dir: [-0.85, s * 0.5, 0], r: 0.036 });
    }
  }
  return out;
}

/** Needs uRainOn and uAirTime. */
/** Only the noise, for whatever has no rain of its own. */
export const NOISE = /* glsl */ `
float coatHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float coatNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(coatHash(i), coatHash(i + vec3(1,0,0)), f.x), mix(coatHash(i + vec3(0,1,0)), coatHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(coatHash(i + vec3(0,0,1)), coatHash(i + vec3(1,0,1)), f.x), mix(coatHash(i + vec3(0,1,1)), coatHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}`;
export const COAT_NOISE = /* glsl */ `${NOISE}
/** Drops on the surface: which way they bend the light, and how much of one there is. The wind drives them back. */
vec4 coatDrops(vec3 p, vec3 n, float size) {
  vec3 a = abs(n);
  // What faces the front or the back has no length to lay them along: there they run down.
  bool ends = a.x > a.y && a.x > a.z;
  vec2 q = (ends ? p.zy : a.z > a.y ? p.xy : p.xz) / size;
  float lane = floor(q.y), run = coatHash(vec3(lane, 3.0, 7.0));
  q.x += uAirTime * (run > 0.6 ? 9.0 * run : 0.25);
  vec2 c = vec2(floor(q.x), lane), o = vec2(coatHash(vec3(c, 1.0)), coatHash(vec3(c, 2.0))) * 0.5 + 0.25, d = fract(q) - o;
  if (run > 0.6) d.x *= d.x < 0.0 ? 1.0 : 0.35; // a tail behind those that run
  float r = 0.1 + 0.2 * coatHash(vec3(c, 5.0)), l = length(d), k = coatHash(vec3(c, 9.0)) < 0.75 * uRainOn ? smoothstep(r, r * 0.55, l) : 0.0;
  vec3 out3 = ends ? vec3(0.0, d.y, d.x) : a.z > a.y ? vec3(d, 0.0) : vec3(d.x, 0.0, d.y);
  return vec4(out3 / max(r, 0.01), k);
}`;
const HEAD = /* glsl */ `
varying vec3 vHome; varying vec3 vHomeN;
uniform float uWorn, uRainOn, uAirTime;
uniform vec4 uPipes[${PIPES}], uMuzzles[${GUNS}], uSumps[3], uTyres;
uniform vec4 uBare; // under the paint of the wings, and how much of a metal it is
uniform float uSize;
${COAT_NOISE}`;
const DIRT = /* glsl */ `
  float coatSoot = 0.0, coatOil = 0.0, coatMud = 0.0, coatBare = 0.0, coatNear = 1.0 - smoothstep(0.02, 0.09, fwidth(vHome.x) + fwidth(vHome.y));
  if (uWorn > 0.0) {
    vec3 q = vHome;
    float ay = abs(q.y), streak = coatNoise(vec3(q.x * 0.9, q.y * 17.0, q.z * 17.0)), blot = coatNoise(q * vec3(1.6, 3.2, 3.2) + 7.0);
    for (int i = 0; i < ${PIPES}; i++) {
      vec4 e = uPipes[i];
      float d = e.x - q.x;
      if (e.w <= 0.0 || d < -0.12) continue;
      float wide = e.w * 1.6 + 0.07 * max(d, 0.0) + 0.05, off = length(vec2(ay - e.y, (q.z - e.z) * 0.8)) / wide;
      coatSoot = max(coatSoot, exp(-off * off) * exp(-max(d, 0.0) / (1.1 + 2.2 * uWorn)) * smoothstep(-0.12, 0.05, d) * (0.45 + 0.8 * streak));
    }
    for (int i = 0; i < ${GUNS}; i++) {
      vec4 e = uMuzzles[i];
      float d = e.x - q.x;
      if (e.w <= 0.0 || d < 0.0) continue;
      float off = length(vec2(ay - e.y, (q.z - e.z) * 0.6)) / (0.05 + 0.05 * d);
      coatSoot = max(coatSoot, 0.8 * exp(-off * off) * exp(-d / (0.4 + 1.1 * uWorn)) * (0.5 + 0.7 * streak));
    }
    for (int i = 0; i < 3; i++) {
      vec4 e = uSumps[i];
      float d = e.x - q.x;
      if (e.w <= 0.0 || d < 0.0) continue;
      // It gathers underneath, and creeps back in threads.
      float under = smoothstep(e.z + 0.1, e.z - e.w * 0.7, q.z) * smoothstep(e.w * 1.5, e.w * 0.7, abs(ay - e.y)) * exp(-d / (0.8 + 4.5 * uWorn));
      coatOil = max(coatOil, under * smoothstep(0.78 - 0.42 * uWorn, 0.95 - 0.3 * uWorn, streak + 0.12 * blot));
    }
    if (uTyres.w > 0.0) {
      float d = uTyres.x - q.x;
      float splash = smoothstep(-0.2, 0.3, d) * exp(-max(d, 0.0) / 1.6) * smoothstep(0.35, -0.5, vHomeN.z) * smoothstep(uTyres.y + 0.7, uTyres.y * 0.3, ay);
      coatMud = splash * smoothstep(0.72 - 0.3 * uWorn, 0.8 - 0.24 * uWorn, coatNoise(q * 26.0) * 0.55 + blot * 0.5);
    }
    // Front edges: down to what is under the paint, in flakes.
    float front = smoothstep(0.5, 0.93, vHomeN.x), chip = coatNoise(q * vec3(34.0, 19.0, 34.0)) * 0.6 + coatNoise(q * vec3(80.0, 60.0, 80.0)) * 0.25 + blot * 0.3;
    coatBare = smoothstep(0.0, 0.05, chip - 1.02 + 0.52 * front * uWorn + 0.13 * uWorn * uWorn);
    coatSoot = clamp(coatSoot * (0.35 + 1.0 * uWorn), 0.0, 0.93);
    coatOil = clamp(coatOil, 0.0, 1.0) * min(1.0, 0.3 + uWorn);
    coatMud *= min(1.0, 1.3 * uWorn);
    // Tired paint: paler where the sun is on it, dull and uneven.
    float dull = uWorn * (0.1 + 0.32 * blot);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))) * vec3(0.92, 0.88, 0.8), dull);
    // Dirt carried back in long smears, here and there.
    float smear = coatNoise(vec3(q.x * 0.55, q.y * 5.0, q.z * 5.0) + 31.0);
    diffuseColor.rgb *= 1.0 - uWorn * (0.42 * smoothstep(0.5, 0.9, smear) * (0.55 + 0.45 * streak) + 0.12 * smoothstep(0.45, 0.8, blot));
    diffuseColor.rgb = mix(diffuseColor.rgb, uBare.rgb * (0.8 + 0.4 * streak), coatBare);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.095, 0.06) * (0.7 + 0.6 * blot), coatMud * 0.85);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.018, 0.012, 0.007), coatOil * 0.8);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.014, 0.013, 0.012), coatSoot);
  }
  diffuseColor.rgb *= 1.0 - 0.2 * uRainOn;`;
const SURFACE = /* glsl */ `
  roughnessFactor = mix(roughnessFactor, 0.36, coatBare * uBare.a);
  metalnessFactor = mix(metalnessFactor, 0.85 * uBare.a, coatBare);
  roughnessFactor = mix(mix(min(1.0, roughnessFactor + 0.16 * uWorn), 0.95, max(coatSoot, coatMud)), 0.22, coatOil * 0.8);
  metalnessFactor *= 1.0 - max(max(coatSoot, coatMud), coatOil);
  roughnessFactor = mix(roughnessFactor, 0.16, 0.8 * uRainOn);`;
const WET_NORMAL = /* glsl */ `
  if (uRainOn > 0.02) {
    float seen = 1.0 - smoothstep(0.006, 0.02, fwidth(vHome.x) + fwidth(vHome.y) + fwidth(vHome.z));
    if (seen > 0.0) {
      vec4 drop = coatDrops(vHome, vHomeN, 0.035);
      normal = normalize(normal + normalize(mat3(viewMatrix) * coatTurn * drop.xyz + 1e-5) * drop.w * seen * length(drop.xyz) * 0.75);
      roughnessFactor = mix(roughnessFactor, 0.04, drop.w * seen);
    }
  }`;

type Coat = Record<string, THREE.IUniform>;
const COATS = new WeakMap<THREE.Material, Coat>();
const versions = new WeakMap<THREE.Material, THREE.Material[]>();
const firsts = new WeakMap<THREE.Material, THREE.Material>();
type Program = { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string };

/** Adds the coat to a shader. Before the include of each step stay the changes of others (torn.ts), which go on top. */
export function coatShader(s: Program, coat: Coat): void {
  Object.assign(s.uniforms, coat);
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec3 home;\nvarying vec3 vHome; varying vec3 vHomeN; varying mat3 vHomeTurn;')
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vHome = home; vHomeN = normal;
      vHomeTurn = mat3(modelMatrix);
      #ifdef USE_INSTANCING
        vHomeTurn = vHomeTurn * mat3(instanceMatrix);
      #endif`);
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', `#include <common>\n${HEAD}\nvarying mat3 vHomeTurn;`)
    .replace('#include <map_fragment>', `#include <map_fragment>\n${DIRT}`)
    .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${SURFACE}`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\nmat3 coatTurn = vHomeTurn;\n${WET_NORMAL}`);
}
export const coatOf = (m: THREE.Material): Coat | undefined => COATS.get(m);
/** The same coat, more or less worn. */
export const coatAt = (coat: Coat, level: number): Coat => ({ ...coat, uWorn: { value: level / (WORN - 1) } });

function wrap(m: THREE.Material, coat: Coat): void {
  COATS.set(m, coat);
  m.onBeforeCompile = (s) => coatShader(s, coat);
  m.customProgramCacheKey = () => 'coat';
}
const FRESH = 1;

/** Gives the paint of an aircraft its coat. */
export function coatPaint(m: THREE.MeshStandardMaterial, shape: PlaneShape): void {
  const vec4s = (n: number, from: [number, number, number, number][]) => ({ value: Array.from({ length: n }, (_, i) => new THREE.Vector4(...(from[i] ?? [0, 0, 0, 0]))) });
  const spec = SPECS[shape.id], stuff = SKINS[shape.id as keyof typeof SKINS] ?? metal(GREY), size = THREE.MathUtils.clamp(spec.span / 11, 0.8, 2);
  // Those of one side; and of several in a row the last, where the smoke of all of them has come together.
  const pipes: Pipe[] = [];
  for (const p of pipesOf(shape).filter((q) => q.at[1] >= -0.01).sort((a, b) => a.at[0] - b.at[0])) if (!pipes.some((o) => Math.hypot(o.at[1] - p.at[1], o.at[2] - p.at[2]) < 0.16 && Math.abs(o.at[0] - p.at[0]) < 1.6)) pipes.push(p);
  const guns = spec.guns.filter((g) => g.at[1] >= -0.01).map((g): [number, number, number, number] => [g.at[0], g.at[1], g.at[2], 1]);
  const engines = shape.engines.filter((e) => !e.rocket && e.at[1] >= -0.01), wheel = shape.detail?.wheels.find((w) => w.at[1]) ?? (shape.wheels ? { at: shape.wheels.at } : null);
  wrap(m, {
    ...airUniforms, uSize: { value: size },
    uPipes: vec4s(PIPES, pipes.map((p) => [p.at[0], Math.abs(p.at[1]), p.at[2], p.r])), uMuzzles: vec4s(GUNS, guns),
    uSumps: vec4s(3, engines.map((e) => [e.at[0] - 0.5, e.at[1], e.at[2], e.radius || 0.42])),
    uTyres: { value: new THREE.Vector4(...(wheel ? [wheel.at[0], Math.abs(wheel.at[1]), wheel.at[2], 1] : [0, 0, 0, 0])) },
    uBare: { value: stuff.wing === 'metal' ? new THREE.Vector4(0.52, 0.53, 0.54, 1) : stuff.wing === 'wood' ? new THREE.Vector4(0.36, 0.24, 0.12, 0) : new THREE.Vector4(0.4, 0.37, 0.28, 0) },
    uWorn: { value: FRESH / (WORN - 1) },
  });
}
/** Everything else on it: rain only. */
export function coatSolid(m: THREE.Material): void {
  const drops = m.transparent, before = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    Object.assign(s.uniforms, { uRainOn: airUniforms.uRainOn, uAirTime: airUniforms.uAirTime });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uRainOn;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.18, 0.7 * uRainOn);');
    if (!drops) return;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHome; varying vec3 vHomeN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHome = position; vHomeN = normal;');
    s.fragmentShader = s.fragmentShader.replace('uniform float uRainOn;', HEAD)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        float glassDrop = 0.0;
        if (uRainOn > 0.02) {
          float seen = 1.0 - smoothstep(0.004, 0.016, fwidth(vHome.x) + fwidth(vHome.y) + fwidth(vHome.z));
          vec4 drop = coatDrops(vHome, vHomeN, 0.028);
          glassDrop = drop.w * seen;
          normal = normalize(normal + vec3(drop.x + drop.z, drop.y + drop.z, 0.0) * glassDrop * 0.6);
        }`)
      .replace('#include <opaque_fragment>', 'diffuseColor.a = min(1.0, diffuseColor.a + 0.3 * glassDrop);\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => (drops ? `wet-${m.opacity}` : 'wet');
}

/** The material of an aircraft as it left the factory. */
export const firstOf = (m: THREE.Material): THREE.Material => firsts.get(m) ?? m;
function version(first: THREE.Material, level: number): THREE.Material {
  if (level === FRESH) return first;
  let all = versions.get(first);
  if (!all) {
    const made: THREE.Material[] = (all = []);
    versions.set(first, made);
    const forget = () => {
      first.removeEventListener('dispose', forget);
      versions.delete(first);
      for (const m of made) m?.dispose();
    };
    first.addEventListener('dispose', forget);
  }
  if (!all[level]) {
    const m = first.clone();
    wrap(m, coatAt(COATS.get(first)!, level));
    firsts.set(m, first);
    all[level] = m;
  }
  return all[level];
}
/** `level`: 0 .. WORN - 1. */
export function setWear(root: THREE.Object3D, level: number): void {
  root.traverse((o) => {
    const mesh = o as THREE.Mesh, torn = mesh.userData.torn as Torn | undefined;
    if (!mesh.isMesh || mesh.userData.mark) return;
    const first = firstOf(torn ? torn.paint : (mesh.material as THREE.Material));
    if (!COATS.has(first)) return;
    const m = version(first, level) as THREE.MeshStandardMaterial;
    if (torn) torn.wear(m, level);
    else mesh.material = m;
  });
}
/** Tells every vertex where on the aircraft it is: hinged parts have their own origin. */
export function markHome(g: THREE.BufferGeometry, pivot: THREE.Vector3): void {
  if (g.getAttribute('home')) return;
  const at = g.getAttribute('position') as THREE.BufferAttribute;
  if (!pivot.lengthSq()) return void g.setAttribute('home', at);
  const home = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i++) home.set([at.getX(i) + pivot.x, at.getY(i) + pivot.y, at.getZ(i) + pivot.z], i * 3);
  g.setAttribute('home', new THREE.BufferAttribute(home, 3));
}
