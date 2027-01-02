// Sky, sun, high clouds and aerial perspective. One set of GLSL functions drives the sky dome, the
// haze on every fogged material and the reflections in the water, so they always agree.
import * as THREE from 'three';
import { FIRE_COLOUR, FIRELIGHT_GLSL, uFires } from './firelight';
import { POLE } from './moon';

export const HORIZON = new THREE.Color('#c3d3e2');
export const ZENITH = new THREE.Color('#3a6eaa');
/** Direction towards the sun: by day south-south-west, about 44° up, roughly as in the orthophotos. weather.ts moves it, and at night points it to the moon. */
export const DAY_SUN = new THREE.Vector3(-0.4, -0.6, 0.7).normalize();
const USUAL = DAY_SUN.clone();
/** The sun of the day of a battle: degrees from north, clockwise, and above the horizon; the usual one if not given. */
export function daySun(at?: [from: number, high: number]): void {
  if (!at) return void DAY_SUN.copy(USUAL);
  const [from, high] = at.map((d) => (d * Math.PI) / 180);
  DAY_SUN.set(Math.sin(from) * Math.cos(high), Math.cos(from) * Math.cos(high), Math.sin(high));
}
export const SUN_DIR = DAY_SUN.clone();
/** Seconds, for drifting clouds and waves. */
export const skyTime = { value: 0 };

/**
 * The air, shared by every shader that shows it (weather.ts changes it). A plain array, because
 * three.js copies vectors when it makes a material's uniforms, but keeps a typed array as it is.
 * 0 horizon, fog (1/m) · 1 zenith, sun (0..1) · 2 underside of the clouds, how much they cover (0..1)
 * · 3 lightning, snow on the ground, wet ground, height of the waves · 4 daylight (0..1), colour of the
 * sun's or the moon's glow · 5 direction towards it · 6 the fog on the ground: its top (m), how thick
 * (1/m), how far the wind has taken it (m) · 7 its colour, strength of the rainbow (0..1)
 */
export const uAtm = { value: new Float32Array([...HORIZON.toArray(), 0, ...ZENITH.toArray(), 1, 0.6, 0.63, 0.67, 0, 0, 0, 0, 1, 1, 1, 0.86, 0.66, ...DAY_SUN.toArray(), 0, 0, 0, 0, 0, 1, 1, 1, 0]) };

/** Towards the moon, whether there is one (0 or 1) · towards the sun that lights it. weather.ts moves it. */
export const uMoon = { value: new Float32Array(8) };
/** Radius of its disc: three times the real one, to match the sun's and to make out its phase. */
const MOON_SIZE = 0.0135;

export const ATMOSPHERE_GLSL = /* glsl */ `
#ifndef ATMOSPHERE
#define ATMOSPHERE
uniform vec4 uAtm[8];
#define SUN_DIR uAtm[5].xyz
#define SUN_GLOW uAtm[4].yzw
#define DAYLIGHT uAtm[4].x
/** Clear-sky radiance towards a unit direction (Z up), without the sun's disc. */
vec3 atmSky(vec3 d) {
  float h = max(d.z, 0.0);
  vec3 c = mix(uAtm[0].rgb, uAtm[1].rgb, 1.0 - exp(-3.4 * h));
  float m = max(dot(d, SUN_DIR), 0.0), m2 = m * m, m8 = m2 * m2 * m2 * m2;
  return c + SUN_GLOW * uAtm[1].w * (0.10 * m2 * m2 + 0.16 * m8 * m8 * m8) + vec3(0.55, 0.6, 0.75) * uAtm[3].x;
}
/** Height of the waves on top of the fog, about -1..1. */
float mistWaves(vec2 p) {
  p = (p - uAtm[6].z) / 520.0;
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    p += 0.7 * sin(p.yx * 0.8 + float(i) * 1.7);
    s += a * sin(p.x) * sin(p.y + 0.6);
    p = mat2(1.5, 1.2, -1.2, 1.5) * p + 2.3;
    a *= 0.55;
  }
  return s;
}
/** How much fog lies below a height, m: as thick as it gets under its top, fading out within some 60 m. */
float mistBelow(float z, float top) {
  float x = (z - top) / 14.0;
  return x > 20.0 ? top : x < -20.0 ? z : z - 14.0 * log(1.0 + exp(x));
}
/** The fog on the ground: what it lets through, how far along the way it begins (0..1) and its colour. */
void atmMist(vec3 cam, vec3 pos, out float through, out float begins, out vec3 color) {
  through = 1.0; begins = 0.0; color = uAtm[7].rgb;
  if (uAtm[6].y <= 0.0) return;
  float top = uAtm[6].x, dz = pos.z - cam.z, dist = length(pos - cam);
  if (cam.z > top && dz < 0.0) {
    begins = min((top - cam.z) / dz, 1.0);
    float waves = mistWaves(cam.xy + (pos.xy - cam.xy) * begins) * exp(-dist * begins / 12000.0) * smoothstep(0.0, 120.0, cam.z - top);
    top += 24.0 * waves;
    color *= 1.0 + 0.16 * waves;
  }
  float thick = abs(dz) < 0.5 ? 1.0 / (1.0 + exp(clamp((cam.z - top) / 14.0, -20.0, 20.0))) : (mistBelow(pos.z, top) - mistBelow(cam.z, top)) / dz;
  through = exp(-uAtm[6].y * max(thick, 0.0) * dist);
}
/** Light of a rainbow towards a direction: 42 degrees from the point opposite the sun, and the weak second one at 51, the other way round. */
vec3 atmBow(vec3 d) {
  float a = degrees(acos(clamp(-dot(d, SUN_DIR), -1.0, 1.0)));
  if (uAtm[7].w <= 0.0 || a > 56.0) return vec3(0.0);
  vec3 one = (a - vec3(42.2, 41.4, 40.5)) / vec3(0.75, 0.7, 0.75), two = (a - vec3(50.7, 51.9, 53.2)) / 1.1;
  return uAtm[7].w * mix(SUN_GLOW, vec3(0.9), 0.65) * (vec3(0.17, 0.15, 0.2) * exp(-one * one) + 0.035 * exp(-two * two) + 0.025 * smoothstep(42.0, 39.0, a));
}
/**
 * Aerial perspective: air density falls off exponentially with altitude, so valleys fill with haze
 * while summits stay crisp. Blue is scattered most: distant ground first turns blue, then fades into
 * the sky's own colour in that direction, which brightens towards the sun.
 */
/** What the air lets through and what it adds; atmHaze applies them. */
void atmAir(vec3 cam, vec3 pos, out vec3 T, out vec3 glow) {
  const float H = 1900.0; // m, scale height of the haze
  vec3 v = pos - cam;
  float dist = max(length(v), 0.01);
  float k = v.z / H;
  float avg = abs(k) < 1e-3 ? 1.0 - 0.5 * k : (1.0 - exp(-k)) / k;
  float od = exp(-max(cam.z, 0.0) / H) * avg * dist;
  T = exp(-vec3(1.3e-5, 1.8e-5, 2.9e-5) * od) * (1.0 - smoothstep(80000.0, 165000.0, dist)) * exp(-uAtm[0].w * dist);
  vec3 d = v / dist;
  vec3 sky = atmSky(normalize(vec3(d.xy, max(d.z, 0.0))));
  glow = sky * (1.0 - T);
  if (uAtm[7].w > 0.0) glow += atmBow(d) * (1.0 - exp(-dist / 2500.0));
  if (uAtm[6].y > 0.0) {
    float through, begins;
    vec3 color;
    atmMist(cam, pos, through, begins, color);
    vec3 before = pow(max(T, 1e-6), vec3(begins));
    glow = glow * through + (color * before + sky * (1.0 - before)) * (1.0 - through);
    T *= through;
  }
}
vec3 atmHaze(vec3 color, vec3 cam, vec3 pos) {
  vec3 T, glow;
  atmAir(cam, pos, T, glow);
  return color * T + glow;
}
#endif
`;

/**
 * Replaces three.js's distance fog with the haze above in every built-in material with fog enabled
 * (terrain, aircraft, ground targets). Must run before any material compiles.
 */
export function installHaze(): void {
  const c = THREE.ShaderChunk as Record<string, string>;
  for (const s of Object.values(THREE.ShaderLib)) Object.assign(s.uniforms, { uAtm, uFires });
  c.fog_pars_vertex = '#ifdef USE_FOG\n  varying vec3 vHazePos;\n#endif';
  c.fog_vertex = `#ifdef USE_FOG
    vec4 hazePos = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      hazePos = instanceMatrix * hazePos;
    #endif
    vHazePos = (modelMatrix * hazePos).xyz;
  #endif`;
  c.fog_pars_fragment = `#ifdef USE_FOG\n  varying vec3 vHazePos;\n${ATMOSPHERE_GLSL}\n${FIRELIGHT_GLSL}\n#endif`;
  c.fog_fragment = '#ifdef USE_FOG\n  gl_FragColor.rgb = atmHaze(gl_FragColor.rgb, cameraPosition, vHazePos);\n#endif';
  // And the light of the fires, on all of them.
  c.opaque_fragment = `#ifdef USE_FOG
    if (uFires[0].w > 0.0) {
      vec3 litFace = cross(dFdx(vHazePos), dFdy(vHazePos));
      litFace *= (dot(litFace, cameraPosition - vHazePos) < 0.0 ? -1.0 : 1.0) / max(length(litFace), 1e-9);
      outgoingLight += diffuseColor.rgb * ${FIRE_COLOUR} * 3.6 * firesAt(vHazePos, litFace, 0.25);
    }
  #endif
  ${c.opaque_fragment}`;
}

/** Reflections of the sky and the ground for physically based materials (the aircraft). */
let reflections: THREE.WebGLRenderTarget | null = null;
export function skyReflections(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 32), new THREE.ShaderMaterial({
    uniforms: { uAtm }, side: THREE.BackSide, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec3 vDir;\nvoid main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 vDir;\n${ATMOSPHERE_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = mix(atmSky(vec3(d.xy, max(d.z, 0.0))), vec3(0.12, 0.13, 0.09) * DAYLIGHT, smoothstep(0.02, -0.12, d.z));
        c += SUN_GLOW * 14.0 * uAtm[1].w * smoothstep(0.9965, 0.999, dot(d, SUN_DIR));
        gl_FragColor = vec4(c, 1.0);
      }`,
  }));
  scene.add(dome);
  const pmrem = new THREE.PMREMGenerator(renderer);
  reflections?.dispose();
  reflections = pmrem.fromScene(scene, 0, 1, 100);
  pmrem.dispose();
  dome.geometry.dispose();
  dome.material.dispose();
  return reflections.texture;
}

/** Sky dome that follows the camera; drawn after everything solid, only where nothing covers it. */
export function createSky(): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: skyTime, uAtm, uMoon },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        #ifdef USE_REVERSED_DEPTH_BUFFER
          gl_Position.z = 0.0; // as far as it goes
        #else
          gl_Position.z = gl_Position.w;
        #endif
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec4 uMoon[2];
      varying vec3 vDir;
      ${ATMOSPHERE_GLSL}
      float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float s = 0.0, a = 0.5;
        for (int i = 0; i < 5; i++) { s += a * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= 0.5; }
        return s;
      }
      /** A dark plain of the moon, at at of its disc. */
      float mare(vec2 p, vec2 at, vec2 size) {
        p = (p - at) / size;
        return smoothstep(1.45, 0.75, length(p));
      }
      /** The moon as it is seen towards d: its colour, and how much of the sky it hides. */
      vec4 moonDisc(vec3 d) {
        vec3 to = uMoon[0].xyz;
        float soft = max(length(fwidth(d)) / ${MOON_SIZE}, 0.01); // before any return: next to one it is undefined
        if (uMoon[0].w < 0.5 || dot(d, to) < 0.999) return vec4(0.0);
        vec3 right = normalize(cross(to, vec3(${POLE.toArray().map((v) => v.toFixed(5)).join(', ')}))), up = cross(right, to);
        vec2 p = vec2(dot(d, right), dot(d, up)) / ${MOON_SIZE};
        float r = length(p), cover = smoothstep(1.0 + soft, 1.0 - soft, r) * smoothstep(-0.02, 0.0, d.z);
        if (cover <= 0.0) return vec4(0.0);
        vec3 n = right * p.x + up * p.y - to * sqrt(max(1.0 - r * r, 0.0));
        float lit = smoothstep(-0.03, 0.3, dot(n, uMoon[1].xyz));
        vec2 q = p + 0.12 * (vec2(noise(p * 6.0), noise(p * 6.0 + 31.0)) - 0.5);
        float land = 1.0; // multiplied, so that plains that touch run into each other
        land *= 1.0 - mare(q, vec2(-0.28, 0.5), vec2(0.32, 0.28));
        land *= 1.0 - mare(q, vec2(0.27, 0.45), vec2(0.19, 0.17));
        land *= 1.0 - mare(q, vec2(0.46, 0.14), vec2(0.25, 0.2));
        land *= 1.0 - mare(q, vec2(0.8, 0.29), vec2(0.08, 0.12));
        land *= 1.0 - mare(q, vec2(0.72, -0.1), vec2(0.11, 0.2));
        land *= 1.0 - mare(q, vec2(0.5, -0.27), vec2(0.1, 0.1));
        land *= 1.0 - mare(q, vec2(-0.68, 0.2), vec2(0.22, 0.42));
        land *= 1.0 - mare(q, vec2(-0.56, -0.41), vec2(0.11, 0.11));
        land *= 1.0 - mare(q, vec2(-0.26, -0.3), vec2(0.26, 0.17));
        float face = (0.4 + 0.55 * land) * (0.86 + 0.28 * noise(p * 11.0)) + 0.25 * smoothstep(0.16, 0.02, length(p - vec2(-0.14, -0.68)));
        // The rest of it shows faintly, lit by the earth. Low down it is orange, like the sun.
        vec3 air = exp(-vec3(0.02, 0.055, 0.12) / (max(d.z, 0.0) + 0.05));
        vec3 light = vec3(1.0, 0.97, 0.9) * face * air * (lit * mix(0.85, 0.45, smoothstep(0.1, 0.6, DAYLIGHT)) + 0.012);
        return vec4(light, 1.0) * cover;
      }
      void main() {
        vec3 d = normalize(vDir);
        vec4 moon = moonDisc(d);
        vec3 c = atmSky(d) + moon.rgb; // the air is in front of it: by day it is pale, and its dark side blue
        float m = max(dot(d, SUN_DIR), 0.0);
        // Thin high clouds on a plane at 11 km, always above the aircraft (9 km ceiling).
        if (d.z > 0.015) {
          vec2 p = (cameraPosition.xy + d.xy / d.z * (11000.0 - cameraPosition.z) + uTime * vec2(14.0, 5.0)) / 9000.0;
          float warp = fbm(p * 0.7 + 3.1);
          float n = fbm(vec2(p.x * 0.7 + warp, p.y * 1.7 - warp)); // stretched into streaks
          float cover = smoothstep(0.42, 0.62, fbm(p * 0.22 + 11.0)); // patches of cloud and clear sky
          float a = smoothstep(0.38, 0.85, n) * cover * smoothstep(0.015, 0.16, d.z) * 0.8 * (1.0 - uAtm[2].w);
          c = mix(c, vec3(0.86, 0.89, 0.93) * DAYLIGHT + SUN_GLOW * uAtm[1].w * 0.3 * pow(m, 12.0), a);
        }
        // The low ones of bad weather, at 5 km. The horizon stays clear of them: the haze hides it.
        float over = uAtm[2].w;
        if (over > 0.0 && d.z > 0.01) {
          vec2 p = (cameraPosition.xy + d.xy / d.z * (5200.0 - cameraPosition.z) + uTime * vec2(26.0, 11.0)) / 3400.0;
          float n = fbm(p + 0.6 * fbm(p * 1.7 + 4.0)), a = smoothstep(0.72 - 0.75 * over, 1.0 - 0.75 * over, n) * smoothstep(0.02, 0.22, d.z);
          vec3 cloud = uAtm[2].rgb * (0.62 + 0.85 * n) + SUN_GLOW * uAtm[1].w * 0.35 * pow(m, 8.0) + vec3(0.7, 0.75, 0.95) * uAtm[3].x * (0.4 + n);
          c = mix(c, cloud, a);
          m *= 1.0 - 0.0006 * a; // no sun's disc through them
        }
        // Stars, where neither clouds nor haze hide them.
        float dark = smoothstep(0.3, 0.08, DAYLIGHT) * (1.0 - over) * smoothstep(0.05, 0.35, d.z) * (1.0 - moon.a);
        if (dark > 0.0) {
          vec3 q = d * 210.0, cell = floor(q);
          float pick = hash(cell.xy + cell.z * 17.3);
          vec3 at = fract(q) - 0.5 - 0.3 * (vec3(hash(cell.yz), hash(cell.zx), hash(cell.xy + 5.0)) - 0.5);
          c += vec3(0.85, 0.92, 1.0) * dark * step(0.988, pick) * (0.15 + 0.85 * fract(pick * 977.0)) * smoothstep(0.16, 0.03, length(at));
        }
        c += uAtm[1].w * mix(SUN_GLOW, vec3(1.0, 0.95, 0.85), 0.6 * DAYLIGHT) * (smoothstep(0.99985, 0.99995, m) * 4.0 * smoothstep(0.26, 0.33, DAYLIGHT) + 0.5 * pow(m, 1500.0));
        c += atmBow(d);
        float through, begins;
        vec3 mist;
        atmMist(cameraPosition, cameraPosition + d * 60000.0, through, begins, mist);
        c = mix(mist, c, through);
        c += (hash(gl_FragCoord.xy) - 0.5) / 400.0; // dither: no banding in the gradient
        gl_FragColor = vec4(max(c, 0.0), 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), mat);
  sky.renderOrder = 100; // among the opaque: the see-through ones always come later
  sky.frustumCulled = false;
  return sky;
}
