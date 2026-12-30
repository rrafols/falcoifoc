// What cars are made of: small pictures painted once (grain, weave, planks, writing), and the dust and rain on everything.
import * as THREE from 'three';
import { airUniforms, COAT_NOISE } from '../planes/coat';
import type { Stuff } from './kit';

/** All of them, in the order of public/cars/cars.bin. */
export const STUFFS: Stuff[] = ['paint', 'second', 'guard', 'chrome', 'black', 'dark', 'steel', 'rubber', 'glass', 'lens', 'reflector', 'red', 'leather', 'lining', 'canvas', 'wood', 'brass', 'carpet', 'dial', 'grille'];
/** 0 = just washed, 1 = after a month of unpaved roads. */
export const roadUniforms = { ...airUniforms, uDirt: { value: 0.25 }, /** 0 = out of the factory, 1 = a wreck that still runs. */ uWear: { value: 0 }, /** How many times each wheel is drawn, along what it turns in a frame. */ uCopies: { value: 1 } };
/** 1 for trains, which get dirty in another way: soot from above, dust of the brakes from below, and rain that runs down between them. */
export const railUniforms = { uRail: { value: 0 } };
/** What wear does to it. */
type Ages = 'paint' | 'metal' | 'glass' | 'soft' | 'sign';
const AGES: Ages[] = ['paint', 'metal', 'glass', 'soft', 'sign'];

const WEAR = /* glsl */ `
struct Worn { float faded; float bare; float rust; vec3 dent; };
vec3 rustColour(vec3 p) { return mix(vec3(0.13, 0.045, 0.018), vec3(0.36, 0.14, 0.045), coatNoise(p * 55.0)) * (0.7 + 0.6 * coatNoise(p * 17.0)); }
Worn wornAt(vec3 p, vec3 n) {
  Worn w;
  float w1 = uWear, big = coatNoise(p * 2.3 + 11.0), mid = coatNoise(p * 9.0 + 3.0), fine = coatNoise(p * 46.0), grain = coatNoise(p * 130.0);
  float low = smoothstep(0.95, 0.25, p.z), size = length(fwidth(p)) + 1e-5;
  // Edges take the knocks: where the surface turns quickly.
  float edge = smoothstep(7.0, 45.0, length(fwidth(n)) / size) * (1.0 - smoothstep(0.004, 0.02, size));
  w.faded = clamp(w1 * (0.35 + 0.75 * smoothstep(0.0, 1.0, n.z) + 0.6 * (big - 0.5)), 0.0, 0.9);
  float knocks = fine * 0.5 + mid * 0.33 + grain * 0.17 + 0.2 * edge + 0.1 * low, from = mix(1.02, 0.67, w1);
  w.bare = smoothstep(from, from + 0.025, knocks) * step(0.01, w1);
  // Scratches: long and thin, most of them along the car.
  float line = coatNoise(vec3(p.x * 2.6, p.y * 9.0, p.z * 150.0 + 9.0 * coatNoise(p * 1.7))), some = smoothstep(0.5, 0.75, coatNoise(p * 3.3 + 31.0));
  w.bare = max(w.bare, 0.8 * smoothstep(0.86 - 0.12 * w1, 0.9 - 0.1 * w1, line) * some * smoothstep(0.05, 0.4, w1) * (1.0 - smoothstep(0.002, 0.008, size)));
  float eaten = big * 0.34 + mid * 0.36 + fine * 0.22 + 0.2 * low + 0.1 * edge, rot = mix(1.05, 0.62, w1);
  w.rust = smoothstep(rot, rot + 0.07, eaten) * smoothstep(0.12, 0.5, w1);
  // It bleeds down from the holes.
  float bleed = coatNoise(vec3(p.x * 34.0, p.y * 34.0, p.z * 1.6)), above = coatNoise((p + vec3(0.0, 0.0, 0.07)) * 9.0 + 3.0);
  w.rust = max(w.rust, 0.5 * smoothstep(0.62, 0.8, bleed) * smoothstep(0.6, 0.75, above) * smoothstep(0.35, 1.0, w1) * (1.0 - abs(n.z)));
  // Dents: shallow and as wide as a hand.
  vec2 e = vec2(0.02, 0.0);
  float d = coatNoise(p * 5.0);
  w.dent = -vec3(coatNoise((p + e.xyy) * 5.0) - d, coatNoise((p + e.yxy) * 5.0) - d, coatNoise((p + e.yyx) * 5.0) - d) * 2.2 * w1 * w1 * smoothstep(0.35, 0.7, big);
  return w;
}`;
const RAIL = /* glsl */ `
        if (uRail > 0.5) {
          vec3 q = vCar;
          float big = coatNoise(q * 0.8 + 4.0), mid = coatNoise(q * 2.9 + 9.0), fine = coatNoise(q * 12.0), up = vCarN.z, wall = 1.0 - abs(up);
          float run = coatNoise(vec3(q.x * 8.0, q.y * 8.0, q.z * 0.45)), thin = coatNoise(vec3(q.x * 27.0, q.y * 27.0, q.z * 0.8 + 3.0));
          float light = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)), low = smoothstep(1.75, 0.35, q.z + 0.5 * (mid - 0.5));
          bool clear = uAges == 2;
          // The sun takes the shine first, then the colour.
          worn.faded = clear ? 0.0 : clamp(uWear * (0.3 + 0.35 * max(up, 0.0) + 0.7 * (big - 0.35)), 0.0, 0.8);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(light) * 0.6 + diffuseColor.rgb * 0.45 + 0.022, worn.faded * 0.75);
          if (!clear && uWood < 0.5 && uAges != 4) {
            // Rust in soft patches where water stays, and weeping from them.
            float eaten = big * 0.4 + mid * 0.38 + fine * 0.22 + 0.1 * low, from = mix(0.86, 0.56, uWear);
            worn.rust = clamp(smoothstep(from, from + 0.2, eaten) * 0.75 + 0.35 * uWear * wall * smoothstep(0.55, 0.85, thin) * smoothstep(from - 0.12, from + 0.1, eaten), 0.0, 0.85) * smoothstep(0.0, 0.25, uWear);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.055, 0.026, 0.015), vec3(0.15, 0.065, 0.028), fine * 0.6 + mid * 0.4), worn.rust);
          } else if (uWood > 0.5) {
            // Painted boards go pale and dry in upright bands.
            float dry = uWear * smoothstep(0.42, 0.85, run * 0.55 + thin * 0.25 + big * 0.3) * wall;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(light) * 0.7 + diffuseColor.rgb * 0.4 + 0.012, dry * 0.6);
          }
          float soot = smoothstep(-0.05, 0.75, up) * smoothstep(1.3, 3.0, q.z) * (0.5 + 0.7 * mid);
          float wash = wall * (0.2 + 0.8 * smoothstep(0.35, 0.8, run * 0.65 + thin * 0.35)) * (0.35 + 0.5 * big);
          float brakes = low * (0.55 + 0.5 * mid + 0.25 * (fine - 0.5));
          float a = clamp(soot * 0.85 * uDirt, 0.0, 0.85), b = clamp(wash * 0.75 * uDirt, 0.0, 0.7), c = clamp(brakes * 1.05 * uDirt, 0.0, 0.88);
          if (clear) { a *= 0.4; b *= 0.45; c *= 0.4; }
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.034, 0.031, 0.028) * (0.8 + 0.4 * fine), a);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.043, 0.035), b);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.075, 0.052, 0.034), vec3(0.125, 0.09, 0.06), 0.6 * mid + 0.4 * fine), c);
          road = clamp(a + b + c, 0.0, 0.92) * (1.0 - 0.45 * uRainOn);
          diffuseColor.a = max(diffuseColor.a, road * 0.6);
          diffuseColor.rgb *= 1.0 - 0.16 * uRainOn;
        } else {`;
/** `wood`: painted boards, that don't rust. */
function dirty(m: THREE.MeshStandardMaterial, takes: number, ages: Ages = 'soft', wood = false): THREE.MeshStandardMaterial {
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, roadUniforms, railUniforms, { uWood: { value: wood ? 1 : 0 }, uTakes: { value: takes }, uAges: { value: AGES.indexOf(ages) } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCar; varying vec3 vCarN; varying mat3 vCarTurn;\n#ifdef USE_INSTANCING\nflat varying int vCopy;\n#endif')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvCar = position; vCarN = normal; vCarTurn = mat3(modelMatrix);\n#ifdef USE_INSTANCING\nvCopy = gl_InstanceID;\n#endif');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCar; varying vec3 vCarN; varying mat3 vCarTurn;\nuniform float uRail, uWood, uDirt, uTakes, uRainOn, uAirTime, uWear;\nuniform int uAges, uCopies;\n#ifdef USE_INSTANCING\nflat varying int vCopy;\n#endif\n${COAT_NOISE}
${WEAR}`)
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        #ifdef USE_INSTANCING
          // A turning wheel is blurred: each pixel shows one of its places during the frame.
          if (uCopies > 1) {
            float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588 * fract(uAirTime * 7.13) * 60.0, vec2(0.06711056, 0.00583715))));
            if (int(grain * float(uCopies)) != vCopy) discard;
          }
        #endif
        float road = 0.0;
        Worn worn = Worn(0.0, 0.0, 0.0, vec3(0.0));
${RAIL}
        if (uWear > 0.0) {
          worn = wornAt(vCar, vCarN);
          float light = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
          if (uAges == 0 || uAges == 4) {
            // Years of sun: chalky and paler above; then primer, and rust where it has gone through.
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(light) * 0.75 + diffuseColor.rgb * 0.3 + 0.055, worn.faded);
            if (uAges == 4) diffuseColor.a *= 1.0 - worn.bare;
            else diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.24, 0.21, 0.19), worn.bare);
            diffuseColor.rgb = mix(diffuseColor.rgb, rustColour(vCar), worn.rust);
          } else if (uAges == 1) {
            diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.3 * worn.faded), rustColour(vCar), worn.rust);
          } else if (uAges == 2) {
            diffuseColor.a = min(1.0, diffuseColor.a + 0.32 * worn.faded + 0.35 * worn.bare);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.46, 0.36), 0.6 * worn.faded);
          } else {
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(light) * 0.8 + diffuseColor.rgb * 0.35 + 0.03, worn.faded * 0.8);
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45, worn.bare * 0.8);
          }
        }
        {
          vec3 q = vCar;
          float low = smoothstep(1.15, 0.15, q.z), blot = coatNoise(q * 3.1 + 5.0), fine = coatNoise(q * vec3(38.0, 38.0, 24.0)), drip = coatNoise(vec3(q.x * 26.0, q.y * 26.0, q.z * 2.2));
          // Dust lies on what looks up, mud is thrown at what is low, and rain has washed it down in lines.
          float dust = (0.22 * smoothstep(0.2, 0.95, vCarN.z) + 0.5 * low) * (0.55 + 0.7 * blot) * (0.7 + 0.5 * drip);
          float mud = smoothstep(0.86 - 0.42 * low * uDirt, 0.93 - 0.36 * low * uDirt, fine * 0.62 + blot * 0.42) * smoothstep(0.75, 0.3, q.z);
          road = clamp((dust * 1.25 + mud * 0.9) * uDirt * uTakes, 0.0, 0.94) * (1.0 - 0.45 * uRainOn);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.36, 0.29, 0.2), vec3(0.15, 0.11, 0.07), clamp(mud + 0.4 * uRainOn, 0.0, 1.0)) * (0.8 + 0.4 * fine), road);
          diffuseColor.a = max(diffuseColor.a, road * 0.75);
          diffuseColor.rgb *= 1.0 - 0.16 * uRainOn;
        }
        }`)
      .replace('#include <metalnessmap_fragment>', /* glsl */ `#include <metalnessmap_fragment>
        if (uAges < 2 || uAges == 4) roughnessFactor = mix(mix(roughnessFactor, uAges == 1 ? 0.42 : 0.75, worn.faded), 0.92, max(worn.rust, worn.bare * 0.5));
        metalnessFactor *= 1.0 - worn.rust;
        roughnessFactor = mix(mix(roughnessFactor, 0.95, road), 0.14, 0.65 * uRainOn);
        metalnessFactor *= 1.0 - road;`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        if (uWear > 0.0 && uAges < 2) normal = normalize(normal + mat3(viewMatrix) * vCarTurn * worn.dent);
        if (uRainOn > 0.02) {
          float seen = 1.0 - smoothstep(0.006, 0.02, fwidth(vCar.x) + fwidth(vCar.y) + fwidth(vCar.z));
          vec4 drop = seen > 0.0 ? coatDrops(vCar, vCarN, 0.03) : vec4(0.0);
          normal = normalize(normal + mat3(viewMatrix) * vCarTurn * drop.xyz * drop.w * seen * 0.7);
          roughnessFactor = mix(roughnessFactor, 0.04, drop.w * seen);
          diffuseColor.a = min(1.0, diffuseColor.a + (diffuseColor.a < 0.9 ? 0.25 * drop.w * seen : 0.0));
        }`);
    // The lacquer goes dull under it too.
    s.fragmentShader = s.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n  material.clearcoat *= (1.0 - road) * (1.0 - max(0.85 * worn.faded, max(worn.bare, worn.rust)));\n#endif');
  };
  m.customProgramCacheKey = () => `road${m.transparent}`;
  return m;
}

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, tile: number | null, color = false): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  if (tile) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.setScalar(1 / tile);
  }
  t.anisotropy = 8;
  return t;
}
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
/** Lumps that go on past the edges of the tile. */
const lumps = (g: CanvasRenderingContext2D, size: number, n: number, r: number, light: number) => {
  for (let i = 0; i < n; i++) {
    const x = rnd() * size, y = rnd() * size, q = r * (0.5 + rnd()), v = 128 + (rnd() - 0.5) * light;
    g.fillStyle = `rgba(${v},${v},${v},0.5)`;
    for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) {
      if (x + dx < -q || x + dx > size + q || y + dy < -q || y + dy > size + q) continue;
      g.beginPath();
      g.ellipse(x + dx, y + dy, q, q * (0.6 + 0.4 * rnd()), rnd() * 3, 0, 7);
      g.fill();
    }
  }
};
const grain = () => canvas(256, 256, (g) => { g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256); lumps(g, 256, 3800, 4.5, 190); }, 0.16);
const weave = () => canvas(128, 128, (g) => {
  for (let y = 0; y < 128; y += 4) for (let x = 0; x < 128; x += 4) { const over = (x / 4 + y / 4) % 2, v = (over ? 170 : 95) + rnd() * 40; g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(x, y, over ? 4 : 3, over ? 3 : 4); }
}, 0.09);
const peel = () => canvas(256, 256, (g) => {
  g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  lumps(g, 256, 1500, 7, 26);
  // Hairlines left by years of polishing.
  for (let i = 0; i < 120; i++) { g.strokeStyle = `rgba(${rnd() < 0.5 ? 60 : 200},${rnd() < 0.5 ? 60 : 200},128,0.18)`; g.lineWidth = 0.6; const x = rnd() * 256, y = rnd() * 256, a = rnd() * 7, l = 8 + rnd() * 34; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
}, 0.42);
const planks = (color: boolean) => canvas(512, 512, (g) => {
  for (let k = 0; k < 4; k++) {
    const tone = 0.82 + rnd() * 0.36;
    g.fillStyle = color ? `rgb(${150 * tone},${112 * tone},${70 * tone})` : '#909090';
    g.fillRect(0, k * 128, 512, 128);
    for (let i = 0; i < 90; i++) {
      const y = k * 128 + rnd() * 128, d = rnd();
      g.strokeStyle = color ? `rgba(${60 + 40 * d},${36 + 26 * d},${16 + 14 * d},${0.12 + 0.22 * rnd()})` : `rgba(40,40,40,${0.1 + 0.2 * rnd()})`;
      g.lineWidth = 0.6 + rnd() * 1.6;
      g.beginPath();
      g.moveTo(0, y);
      g.bezierCurveTo(170, y + (rnd() - 0.5) * 9, 340, y + (rnd() - 0.5) * 9, 512, y);
      g.stroke();
    }
    for (let i = 0; i < 2; i++) { const x = rnd() * 512, y = k * 128 + 24 + rnd() * 80; g.fillStyle = color ? 'rgba(52,30,14,0.7)' : 'rgba(40,40,40,.6)'; g.beginPath(); g.ellipse(x, y, 8 + rnd() * 6, 3 + rnd() * 3, 0, 0, 7); g.fill(); }
    g.fillStyle = color ? '#2a1a0d' : '#000';
    g.fillRect(0, k * 128, 512, 3);
  }
}, 0.72, color);
const comb = () => canvas(64, 64, (g) => {
  g.fillStyle = '#c8ccd0'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#08090a';
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.beginPath(); g.arc(x * 16 + 8 + (y % 2) * 8, y * 16 + 8, 6.4, 0, 7); g.fill(); if (y % 2 && x === 3) { g.beginPath(); g.arc(0, y * 16 + 8, 6.4, 0, 7); g.fill(); } }
}, 0.028, true);
const dials = () => canvas(256, 256, (g) => {
  g.fillStyle = '#0b0c0d'; g.fillRect(0, 0, 256, 256);
}, 0.3, true);

export type Colours = { paint: string; second?: string; guard?: string };
let shared: Record<Exclude<Stuff, 'paint' | 'second' | 'guard'>, THREE.MeshStandardMaterial> | null = null, lacquer: THREE.Texture | null = null;
let sky: THREE.Texture | null = null;
export function setCarSky(t: THREE.Texture): void {
  sky = t;
}
const plain = (color: number, roughness: number, metalness = 0, more: THREE.MeshStandardMaterialParameters = {}) => dirty(new THREE.MeshStandardMaterial({ color, roughness, metalness, envMap: sky, ...more }), metalness > 0.8 ? 0.55 : 0.9, metalness > 0.3 ? 'metal' : 'soft');

function common(): NonNullable<typeof shared> {
  if (shared) return shared;
  const leather = grain(), cloth = weave(), boards = planks(true), rough = planks(false);
  return (shared = {
    chrome: plain(0xe4e7ea, 0.09, 1), steel: plain(0x8b9094, 0.42, 0.85), brass: plain(0xb58a3c, 0.3, 0.95), black: plain(0x0c0d0e, 0.22, 0.1), dark: plain(0x151617, 0.75, 0.25),
    rubber: plain(0x1a1a1b, 0.88, 0, { bumpMap: leather, bumpScale: 0.25 }), glass: dirty(new THREE.MeshStandardMaterial({ color: 0xa9bfc4, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.2, envMap: sky, envMapIntensity: 2, depthWrite: false, side: THREE.DoubleSide }), 0.35, 'glass'),
    lens: dirty(new THREE.MeshStandardMaterial({ color: 0xf2f0e4, roughness: 0.08, transparent: true, opacity: 0.4, envMap: sky, envMapIntensity: 1.6, depthWrite: false, emissive: 0xffd890, emissiveIntensity: 0 }), 0.4, 'glass'),
    reflector: plain(0xf4f4ee, 0.12, 1, { emissive: 0xffcf80, emissiveIntensity: 0, side: THREE.DoubleSide }), red: plain(0x8d0f0b, 0.15, 0, { emissive: 0xff1a08, emissiveIntensity: 0 }),
    leather: plain(0x5b3320, 0.5, 0, { bumpMap: leather, bumpScale: 1.1 }), lining: plain(0x8f8468, 0.95, 0, { bumpMap: cloth, bumpScale: 0.6, side: THREE.DoubleSide }),
    canvas: plain(0x2b2a27, 0.9, 0, { bumpMap: cloth, bumpScale: 1.1 }), wood: plain(0xffffff, 0.78, 0, { map: boards, bumpMap: rough, bumpScale: 1.4 }), carpet: plain(0x2f2a24, 1, 0, { bumpMap: cloth, bumpScale: 2 }),
    dial: plain(0xffffff, 0.3, 0, { map: dials() }), grille: plain(0xffffff, 0.35, 0.7, { map: comb() }),
  });
}
/** Lamps on or off. */
export function lightUp(on: boolean): void {
  const s = common();
  s.lens.emissiveIntensity = on ? 4 : 0;
  s.reflector.emissiveIntensity = on ? 7 : 0;
  s.red.emissiveIntensity = on ? 5 : 0;
}

export interface Sign {
  /** Pixels. */
  size: [number, number];
  draw(g: CanvasRenderingContext2D, w: number, h: number): void;
}
const FONT = '"Futura", "Gill Sans", "Century Gothic", "Trebuchet MS", sans-serif';
/** Letters as large as fit. */
export function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, wide: number, size: number, color: string, style = '700', font = FONT): void {
  g.font = `${style} ${size}px ${font}`;
  const w = g.measureText(text).width;
  if (w > wide) g.font = `${style} ${(size * wide) / w}px ${font}`;
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, x, y);
}
/** B for Barcelona and a number, as until 1971. */
export const numberPlate = (number: string): Sign => ({
  size: [512, 128],
  draw(g, w, h) {
    g.fillStyle = '#e9e6da';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = '#15130f';
    g.lineWidth = 7;
    g.strokeRect(6, 6, w - 12, h - 12);
    write(g, `B  ${number}`, w / 2, h / 2 + 5, w - 50, 100, '#15130f', '700', '"DIN Condensed", "Arial Narrow", "Helvetica Neue", sans-serif');
  },
});

/** The materials of one car. */
export function materials(colours: Colours, signs: Record<string, Sign>, wood = false): { of(stuff: string): THREE.Material; paint(c: Colours): void; dispose(): void } {
  lacquer ??= peel();
  const coat = (rough: number) => dirty(new THREE.MeshPhysicalMaterial({ roughness: rough, metalness: 0, clearcoat: 0.85, clearcoatRoughness: 0.09, envMap: sky, bumpMap: lacquer, bumpScale: 0.12, side: THREE.DoubleSide }), 1, 'paint', wood);
  const metal = () => dirty(new THREE.MeshPhysicalMaterial({ roughness: 0.35, metalness: 0, clearcoat: 0.85, clearcoatRoughness: 0.09, envMap: sky, bumpMap: lacquer, bumpScale: 0.12, side: THREE.DoubleSide }), 1, 'paint');
  const own: Record<string, THREE.MeshStandardMaterial> = { paint: coat(0.42), second: coat(0.42), guard: metal() }, pictures: THREE.MeshStandardMaterial[] = [];
  const paint = (c: Colours) => {
    own.paint.color.set(c.paint);
    own.second.color.set(c.second ?? c.paint);
    own.guard.color.set(c.guard ?? '#0b0c0e');
  };
  paint(colours);
  for (const [name, s] of Object.entries(signs)) {
    const m = dirty(new THREE.MeshStandardMaterial({ map: canvas(...s.size, (g) => s.draw(g, ...s.size), null, true), roughness: 0.45, envMap: sky, transparent: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 0.7, 'sign');
    pictures.push((own[`sign:${name}`] = m));
  }
  return {
    of: (stuff) => own[stuff] ?? common()[stuff as 'chrome'],
    paint,
    dispose() {
      for (const m of Object.values(own)) m.dispose();
      for (const m of pictures) m.map?.dispose();
    },
  };
}
