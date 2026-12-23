// Sky, sun, high clouds and aerial perspective. One set of GLSL functions drives the sky dome, the
// haze on every fogged material and the reflections in the water, so they always agree.
import * as THREE from 'three';

export const HORIZON = new THREE.Color('#c3d3e2');
export const ZENITH = new THREE.Color('#3a6eaa');
/** Direction towards the sun: south-south-west, about 44° up, roughly as in the orthophotos. */
export const SUN_DIR = new THREE.Vector3(-0.4, -0.6, 0.7).normalize();
/** Seconds, for drifting clouds and waves. */
export const skyTime = { value: 0 };

/**
 * The air, shared by every shader that shows it (weather.ts changes it). A plain array, because
 * three.js copies vectors when it makes a material's uniforms, but keeps a typed array as it is.
 * 0 horizon, fog (1/m) · 1 zenith, sun (0..1) · 2 underside of the clouds, how much they cover (0..1)
 * · 3 lightning, snow on the ground, wet ground, height of the waves
 */
export const uAtm = { value: new Float32Array([...HORIZON.toArray(), 0, ...ZENITH.toArray(), 1, 0.6, 0.63, 0.67, 0, 0, 0, 0, 1]) };

const v3 = (x: number, y: number, z: number) => `vec3(${x.toFixed(6)}, ${y.toFixed(6)}, ${z.toFixed(6)})`;

export const ATMOSPHERE_GLSL = /* glsl */ `
#ifndef ATMOSPHERE
#define ATMOSPHERE
const vec3 SUN_DIR = ${v3(SUN_DIR.x, SUN_DIR.y, SUN_DIR.z)};
uniform vec4 uAtm[4];
const vec3 SUN_GLOW = vec3(1.0, 0.86, 0.66);
/** Clear-sky radiance towards a unit direction (Z up), without the sun's disc. */
vec3 atmSky(vec3 d) {
  float h = max(d.z, 0.0);
  vec3 c = mix(uAtm[0].rgb, uAtm[1].rgb, 1.0 - exp(-3.4 * h));
  float m = max(dot(d, SUN_DIR), 0.0), m2 = m * m, m8 = m2 * m2 * m2 * m2;
  return c + SUN_GLOW * uAtm[1].w * (0.10 * m2 * m2 + 0.16 * m8 * m8 * m8) + vec3(0.55, 0.6, 0.75) * uAtm[3].x;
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
  glow = atmSky(normalize(vec3(d.xy, max(d.z, 0.0)))) * (1.0 - T);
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
  for (const s of Object.values(THREE.ShaderLib)) s.uniforms.uAtm = uAtm;
  c.fog_pars_vertex = '#ifdef USE_FOG\n  varying vec3 vHazePos;\n#endif';
  c.fog_vertex = `#ifdef USE_FOG
    vec4 hazePos = vec4(transformed, 1.0);
    #ifdef USE_INSTANCING
      hazePos = instanceMatrix * hazePos;
    #endif
    vHazePos = (modelMatrix * hazePos).xyz;
  #endif`;
  c.fog_pars_fragment = `#ifdef USE_FOG\n  varying vec3 vHazePos;\n${ATMOSPHERE_GLSL}\n#endif`;
  c.fog_fragment = '#ifdef USE_FOG\n  gl_FragColor.rgb = atmHaze(gl_FragColor.rgb, cameraPosition, vHazePos);\n#endif';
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
        vec3 c = mix(atmSky(vec3(d.xy, max(d.z, 0.0))), vec3(0.12, 0.13, 0.09), smoothstep(0.02, -0.12, d.z));
        c += vec3(1.0, 0.93, 0.8) * 14.0 * uAtm[1].w * smoothstep(0.9965, 0.999, dot(d, SUN_DIR));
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
    uniforms: { uTime: skyTime, uAtm },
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
      void main() {
        vec3 d = normalize(vDir);
        vec3 c = atmSky(d);
        float m = max(dot(d, SUN_DIR), 0.0);
        // Thin high clouds on a plane at 11 km, always above the aircraft (9 km ceiling).
        if (d.z > 0.015) {
          vec2 p = (cameraPosition.xy + d.xy / d.z * (11000.0 - cameraPosition.z) + uTime * vec2(14.0, 5.0)) / 9000.0;
          float warp = fbm(p * 0.7 + 3.1);
          float n = fbm(vec2(p.x * 0.7 + warp, p.y * 1.7 - warp)); // stretched into streaks
          float cover = smoothstep(0.42, 0.62, fbm(p * 0.22 + 11.0)); // patches of cloud and clear sky
          float a = smoothstep(0.38, 0.85, n) * cover * smoothstep(0.015, 0.16, d.z) * 0.8 * (1.0 - uAtm[2].w);
          c = mix(c, vec3(0.86, 0.89, 0.93) + SUN_GLOW * 0.3 * pow(m, 12.0), a);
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
        c += uAtm[1].w * vec3(1.0, 0.95, 0.85) * (smoothstep(0.99985, 0.99995, m) * 4.0 + 0.5 * pow(m, 1500.0));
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
