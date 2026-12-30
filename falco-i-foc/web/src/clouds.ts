// Clouds with a volume: heaps to fly into, hide in and come out of. A map says where they are and how tall
// (the battle asks it too, on the CPU); noise in three dimensions gives them their shape. They are drawn at low resolution
// in the middle of each frame: after everything solid, whose depth they need, and before smoke, tracers and lights.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { lite } from './device';
import { ATMOSPHERE_GLSL, SUN_DIR, uAtm } from './sky';

const PERIOD = 12_000; // m, the map repeats
const SIZE = 128;
const FAR = 24_000; // m, none are drawn beyond
const THICK = 900; // m, from the base to the highest tops
const LOW = 260, ROUND = 110; // m: the small ones begin higher, and so do the edges of all. With one height for all, the far ones look like stripes that flicker
const SOFT = 0.3; // of the map: from the edge of a cloud to its middle
const NOISE = lite ? 64 : 128;

// ---------- The map ----------
/** r: 0..1, the more, the less cloudy it has to be for one here; g: how tall. The same for everyone. */
const field = new Uint8Array(SIZE * SIZE * 4);
(() => {
  let seed = 11;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const heaps = Array.from({ length: 150 }, () => ({ x: rnd() * SIZE, y: rnd() * SIZE, r: 3.5 + 8 * rnd() ** 2, k: 0.5 + 0.5 * rnd(), tall: rnd() }));
  const wrap = (d: number) => d - SIZE * Math.round(d / SIZE);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    let most = 0, tall = 0, sum = 1e-6;
    for (const h of heaps) {
      const d = Math.hypot(wrap(x - h.x), wrap(y - h.y)) / h.r;
      if (d > 2) continue;
      const v = h.k * Math.exp(-d * d * 0.9);
      most = 1 - (1 - most) * (1 - v * 0.8);
      tall += v * h.tall;
      sum += v;
    }
    field.set([Math.min(255, most * 255), Math.min(255, (tall / sum) * 255), 0, 255], (y * SIZE + x) * 4);
  }
})();
const map = new THREE.DataTexture(field, SIZE, SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
map.wrapS = map.wrapT = THREE.RepeatWrapping;
map.minFilter = map.magFilter = THREE.LinearFilter;
map.needsUpdate = true;

/**
 * For every shader that knows about them. 0: base (m), height of the layer (m), how cloudy (0..1), are there any (0 or 1) ·
 * 1: how far the wind has taken them (m), - , - · 2: their colour in the water, -
 */
export const uCloud = { value: new Float32Array(12) };
export const cloudUniforms = { uCloud, uCloudMap: { value: map } };
/** Needs ATMOSPHERE_GLSL. */
export const CLOUD_MAP_GLSL = /* glsl */ `
#ifndef CLOUD_MAP
#define CLOUD_MAP
uniform vec4 uCloud[3];
uniform sampler2D uCloudMap;
/** How much cloud there is over a place (0..1), and how tall. */
vec2 cloudOver(vec2 p) {
  vec4 m = texture2D(uCloudMap, (p - uCloud[1].xy) / ${PERIOD.toFixed(1)});
  return vec2(smoothstep(1.0 - uCloud[0].z, ${(1 + SOFT).toFixed(2)} - uCloud[0].z, m.r), m.g);
}
/** Share of the sun's light that they keep from a place below them. */
float cloudShade(vec3 p) {
  float up = uCloud[0].x + 0.2 * uCloud[0].y - p.z;
  if (uCloud[0].w < 0.5 || up < 0.0) return 0.0;
  return smoothstep(0.1, 0.75, cloudOver(p.xy + SUN_DIR.xy / max(SUN_DIR.z, 0.25) * up).x) * uAtm[1].w;
}
#endif`;

// ---------- Drawn clouds, for what comes behind them ----------
const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
blank.needsUpdate = true;
export const veilUniforms = { uVeil: { value: blank as THREE.Texture }, uVeilFar: { value: blank as THREE.Texture } };
/** For smoke, tracers and lights, in their vertex shader: how much of something `far` away gets through, given where it is on the screen. */
export const VEIL_GLSL = /* glsl */ `
#ifndef CLOUD_VEIL
#define CLOUD_VEIL
uniform sampler2D uVeil, uVeilFar;
float cloudVeil(vec4 clip, float far) {
  vec2 uv = clamp(clip.xy / max(clip.w, 0.01) * 0.5 + 0.5, 0.0, 1.0);
  float a = texture2D(uVeil, uv).a;
  vec4 d = texture2D(uVeilFar, uv);
  float at = (d.r * 255.0 * 256.0 + d.g * 255.0) / 65535.0 * ${FAR.toFixed(1)};
  return 1.0 - a * smoothstep(at * 0.85, at * 1.05 + 20.0, far);
}
#endif`;

/** The noise that shapes them, worked out once by the GPU: r heaps, g the frayed edges. Both repeat. */
function makeNoise(renderer: THREE.WebGLRenderer): THREE.WebGL3DRenderTarget {
  const target = new THREE.WebGL3DRenderTarget(NOISE, NOISE, NOISE, { depthBuffer: false });
  const { texture } = target;
  texture.wrapS = texture.wrapT = texture.wrapR = THREE.RepeatWrapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { uSlice: { value: 0 } }, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `
      varying vec2 vUv; uniform float uSlice;
      vec3 hash3(vec3 p) {
        uvec3 q = uvec3(p) * uvec3(1597334673u, 3812015801u, 2798796415u);
        uint n = q.x ^ q.y ^ q.z;
        return vec3((uvec3(n) * uvec3(1597334673u, 3812015801u, 2798796415u)) >> 8) / 16777215.0;
      }
      float worley(vec3 p, float n) {
        p *= n;
        vec3 i = floor(p), f = p - i;
        float d = 1.0;
        for (int x = -1; x < 2; x++) for (int y = -1; y < 2; y++) for (int z = -1; z < 2; z++) {
          vec3 o = vec3(x, y, z), v = o + hash3(mod(i + o + n, n) + 3.0) - f;
          d = min(d, dot(v, v));
        }
        return 1.0 - min(1.0, sqrt(d));
      }
      float corner(vec3 i, vec3 o, vec3 f, float n) { return dot(hash3(mod(i + o, n) + 91.0) * 2.0 - 1.0, f - o); }
      float perlin(vec3 p, float n) {
        p *= n;
        vec3 i = floor(p), f = p - i, u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
        vec2 e = vec2(0.0, 1.0);
        return mix(mix(mix(corner(i, e.xxx, f, n), corner(i, e.yxx, f, n), u.x), mix(corner(i, e.xyx, f, n), corner(i, e.yyx, f, n), u.x), u.y),
          mix(mix(corner(i, e.xxy, f, n), corner(i, e.yxy, f, n), u.x), mix(corner(i, e.xyy, f, n), corner(i, e.yyy, f, n), u.x), u.y), u.z);
      }
      void main() {
        vec3 p = vec3(vUv, uSlice);
        float smoke = 0.5 + 0.5 * (perlin(p, 4.0) + 0.5 * perlin(p, 8.0) + 0.25 * perlin(p, 16.0)) * 1.3;
        float heaps = 0.6 * worley(p, 5.0) + 0.27 * worley(p, 10.0) + 0.13 * worley(p, 20.0);
        float frayed = 0.6 * worley(p, 9.0) + 0.27 * worley(p, 18.0) + 0.13 * worley(p, 32.0);
        gl_FragColor = vec4(clamp(mix(heaps, smoke, 0.35) * 1.5 - 0.3, 0.0, 1.0), frayed, 0.0, 1.0);
      }`,
  }));
  const was = renderer.getRenderTarget();
  for (let z = 0; z < NOISE; z++) {
    (quad.material as THREE.ShaderMaterial).uniforms.uSlice.value = (z + 0.5) / NOISE;
    renderer.setRenderTarget(target, z);
    quad.render(renderer);
  }
  renderer.setRenderTarget(was);
  quad.material.dispose();
  quad.dispose();
  return target;
}

/** Distance along the camera's axis from what the depth buffer holds. */
const DEPTH_GLSL = /* glsl */ `
  uniform highp sampler2D uDepth; uniform mat4 uProjection; uniform float uLogFar;
  float viewDepth(vec2 uv) {
    float d = textureLod(uDepth, uv, 0.0).r;
    #ifdef USE_REVERSED_DEPTH_BUFFER
      return d <= 0.0 ? 1e7 : uProjection[3][2] / (d + uProjection[2][2]);
    #else
      return d >= 1.0 ? 1e7 : exp2(d * uLogFar) - 1.0;
    #endif
  }`;

export class Clouds extends THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  /** Resolution and steps: 0 none, 1 all. */
  quality = 1;
  private noise: THREE.WebGL3DRenderTarget | null = null;
  private depth = new THREE.WebGLRenderTarget(4, 4, { samples: 0, depthTexture: new THREE.DepthTexture(4, 4, THREE.FloatType) });
  private drawn = new THREE.WebGLRenderTarget(4, 4, { count: 2, depthBuffer: false });
  private drift = new THREE.Vector2();
  private march: FullScreenQuad;
  private light = { sun: new THREE.Color(), high: new THREE.Color(), low: new THREE.Color() };

  constructor() {
    const depth = { uDepth: { value: null as THREE.Texture | null }, uProjection: { value: new THREE.Matrix4() }, uLogFar: { value: 1 } }, size = { value: new THREE.Vector2() };
    super(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      uniforms: { ...veilUniforms, ...depth, uSmall: size },
      vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.5, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D uVeil; uniform vec2 uSmall;
        ${DEPTH_GLSL}
        void main() {
          // The four nearest pixels, those at the same distance above all: sharp edges against aircraft and mountains.
          vec2 at = vUv * uSmall - 0.5, i = floor(at), f = at - i;
          float here = min(viewDepth(vUv), 3e4), sum = 1e-5;
          vec4 c = vec4(0.0);
          for (int k = 0; k < 4; k++) {
            vec2 o = vec2(k & 1, k >> 1), uv = (i + o + 0.5) / uSmall;
            float there = min(viewDepth(uv), 3e4), w = mix(1.0 - f.x, f.x, o.x) * mix(1.0 - f.y, f.y, o.y) + 1e-3;
            w /= 1.0 + 60.0 * abs(here - there) / min(here, there);
            c += textureLod(uVeil, uv, 0.0) * w;
            sum += w;
          }
          gl_FragColor = c / sum;
          if (gl_FragColor.a < 0.003) discard;
        }`,
      transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, premultipliedAlpha: true,
    }));
    this.frustumCulled = false;
    this.renderOrder = -1000; // the first of the see-through ones
    for (const t of this.drawn.textures) t.generateMipmaps = false;
    this.drawn.textures[0].colorSpace = THREE.SRGBColorSpace; // the darks need it
    this.drawn.textures[1].minFilter = this.drawn.textures[1].magFilter = THREE.NearestFilter;
    depth.uDepth.value = this.depth.depthTexture;
    this.march = new FullScreenQuad(new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { ...cloudUniforms, ...depth, uAtm, uNoise: { value: null }, uEye: { value: new THREE.Vector3() }, uTurn: { value: new THREE.Matrix3() }, uSteps: { value: 48 }, uFine: { value: 0.01 }, uSun: { value: this.light.sun }, uHigh: { value: this.light.high }, uLow: { value: this.light.low } },
      depthTest: false, depthWrite: false,
      vertexShader: 'out vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        precision highp sampler3D;
        in vec2 vUv;
        layout(location = 0) out vec4 outColor;
        layout(location = 1) out vec4 outFar;
        uniform sampler3D uNoise; uniform vec3 uEye, uSun, uHigh, uLow; uniform mat3 uTurn; uniform int uSteps; uniform float uFine;
        ${ATMOSPHERE_GLSL}
        ${CLOUD_MAP_GLSL}
        ${DEPTH_GLSL}
        const float THICK_AIR = 0.03; // 1/m in the densest part
        float gap; // m, from the last place looked at to the nearest cloud, at least
        /** 0..1; h: height in the cloud. */
        float density(vec3 p, bool fine, out float h) {
          vec2 m = cloudOver(p.xy);
          h = (p.z - uCloud[0].x - ${LOW.toFixed(1)} * (1.0 - m.y) - ${ROUND.toFixed(1)} * (1.0 - m.x)) / (uCloud[0].y * mix(0.4, 1.0, m.y) * mix(0.45, 1.0, m.x));
          gap = max(0.0, h - 1.0) * uCloud[0].y * 0.2;
          if (m.x <= 0.0 || h <= 0.0 || h >= 1.0) return 0.0;
          float cover = m.x * smoothstep(0.0, 0.08, h) * (1.0 - h * h);
          vec3 q = vec3(p.xy - uCloud[1].xy, p.z) / 1700.0;
          float d = textureLod(uNoise, q, 0.0).r - 1.0 + cover;
          if (d <= 0.0) { gap = -d * 60.0; return 0.0; }
          d /= max(cover, 0.1);
          if (fine) d -= (1.0 - textureLod(uNoise, q * 5.3 + vec3(0.0, 0.0, -uCloud[1].z * 0.0006), 0.0).g) * 0.55 * (1.0 - d);
          return clamp(d * 1.6, 0.0, 1.0);
        }
        void main() {
          outColor = vec4(0.0);
          outFar = vec4(1.0);
          vec3 v = vec3((vUv * 2.0 - 1.0 + vec2(uProjection[2][0], uProjection[2][1])) / vec2(uProjection[0][0], uProjection[1][1]), -1.0);
          float along = length(v);
          vec3 d = uTurn * v / along;
          float solid = viewDepth(vUv) * along, bottom = uCloud[0].x, top = bottom + uCloud[0].y;
          float dz = abs(d.z) < 1e-4 ? 1e-4 : d.z, a = (bottom - uEye.z) / dz, b = (top - uEye.z) / dz;
          float from = max(min(a, b), 0.0), to = min(min(max(a, b), solid), ${FAR.toFixed(1)});
          to = min(to, 4.0 / max(uAtm[0].w, 1e-5)); // the fog hides the rest
          if (to <= from) return;
          float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          float inside = 0.0, last = from, through = 1.0, far = 0.0, weight = 0.0, t = from, coarse = 1.0;
          vec3 sum = vec3(0.0);
          bool known = false;
          float shade = 0.0;
          float m = dot(d, SUN_DIR), forward = pow(max(m, 0.0), 8.0);
          for (int i = 0; i < uSteps + 40; i++) {
            if (t >= to) break;
            // Long steps through clear air, looking only at the map; short ones inside, longer the farther away.
            float dt = clamp(t * uFine, 12.0, 120.0);
            // Few steps left: longer ones, or the clouds at the back would be cut off.
            if (i * 2 > uSteps) dt = max(dt, (to - t) / float(max(uSteps - i, 1)) * 0.6);
            if (coarse > 0.5) {
              vec3 p = uEye + d * (t + dt * 3.0);
              if (cloudOver(p.xy).x <= 0.0 && cloudOver(uEye.xy + d.xy * (t + dt * 1.5)).x <= 0.0) { t += dt * 3.5; continue; }
              coarse = 0.0;
              t += dt * noise;
            }
            vec3 p = uEye + d * t;
            float h, k = density(p, t < 12000.0, h);
            if (k > 0.0) {
              if (inside <= 0.0) {
                // Just come in: back to the very edge, or the steps would show as slices. Then short ones, longer and longer.
                float lo = max(last, t - 400.0), hi = t;
                for (int j = 0; j < 5; j++) {
                  float mid = 0.5 * (lo + hi);
                  if (density(uEye + d * mid, mid < 12000.0, h) > 0.0) hi = mid; else lo = mid;
                }
                t = hi;
                p = uEye + d * t;
                k = density(p, t < 12000.0, h);
                inside = 8.0;
              }
              dt = min(min(dt, inside), 0.5 / (THICK_AIR * max(k, 0.02)));
              inside *= 1.25;
            } else {
              inside = 0.0;
              last = t;
            }
            t += dt;
            if (k <= 0.0) {
              known = false;
              if (cloudOver(p.xy).x <= 0.0) { coarse = 1.0; t -= dt * noise; }
              else t += min(gap, 250.0);
              continue;
            }
            // The light that gets here from the sun changes slowly: worked out every other step.
            if (!known) { shade = 0.0; float hh, reach = 45.0;
            for (int j = 0; j < ${lite ? 2 : 4}; j++) {
              shade += density(p + SUN_DIR * reach, false, hh) * reach * ${lite ? '1.2' : '0.75'};
              reach *= ${lite ? '4.0' : '2.0'};
            }
            shade *= THICK_AIR; }
            known = !known;
            // What comes straight through, and what has bounced about inside. Thin edges glow against the sun.
            float lit = 0.75 * exp(-shade) + 0.32 * exp(-shade * 0.22);
            vec3 c = uSun * lit * (0.95 + 1.1 * forward * exp(-shade * 0.6)) + mix(uLow, uHigh, smoothstep(0.0, 0.8, h)) * (0.55 + 0.5 * h) * (1.12 - 0.5 * k * (1.0 - h));
            c += vec3(0.75, 0.8, 1.0) * uAtm[3].x * (0.5 + 0.8 * hash21(floor(p.xy / 900.0)));
            float stay = exp(-k * THICK_AIR * dt), part = through * (1.0 - stay);
            sum += c * part;
            far += t * part;
            weight += part;
            through *= stay;
            if (through < 0.015) { through = 0.0; break; }
          }
          if (weight < 0.002) return;
          far /= weight;
          float alpha = (1.0 - through) * (1.0 - smoothstep(${(FAR * 0.55).toFixed(1)}, ${(FAR * 0.95).toFixed(1)}, far));
          vec3 air, glow;
          atmAir(uEye, uEye + d * far, air, glow);
          vec3 c = sum / weight * air + glow;
          outColor = vec4(c * (1.0 + (noise - 0.5) * 0.02), 1.0) * alpha;
          float e = far / ${FAR.toFixed(1)} * 65535.0;
          outFar = vec4(floor(e / 256.0) / 255.0, mod(e, 256.0) / 255.0, 0.0, 1.0);
        }`.replace('const float THICK_AIR', 'float hash21(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }\n        const float THICK_AIR'),
    }));
    this.onBeforeRender = (renderer, _scene, camera) => this.paint(renderer as THREE.WebGLRenderer, camera as THREE.PerspectiveCamera);
  }

  /** Where the layer begins, m above the sea. */
  set base(z: number) {
    uCloud.value[0] = z;
    uCloud.value[1] = THICK;
  }

  /** `cover` 0..1; `dull`: the colour of bad weather, and how much of it; `sun`: light of the sun, `high` and `low`: of the sky over them and at the horizon. */
  update(dt: number, wind: THREE.Vector3, cover: number, sun: THREE.Color, high: THREE.Color, low: THREE.Color, beam: number, day: number, dull: THREE.Color, dullness: number): void {
    const u = uCloud.value;
    this.drift.x = (this.drift.x + wind.x * dt) % PERIOD;
    this.drift.y = (this.drift.y + wind.y * dt) % PERIOD;
    this.visible = this.quality > 0 && cover > 0.01;
    u.set([cover, this.visible ? 1 : 0, this.drift.x, this.drift.y, (u[6] + dt) % 3000], 2);
    const { light } = this;
    light.sun.copy(sun).multiplyScalar(beam);
    light.high.copy(high).lerp(low, 0.45).multiplyScalar(0.95);
    light.low.copy(low).lerp(dull, dullness).multiplyScalar(0.63 + 0.1 * (1 - day) + 0.2 * dullness);
    light.high.lerp(dull, dullness * 0.6);
    const white = light.sun.g * 0.42; // hardly the colour of the sun: most of them is in the shade
    u[8] = white + light.low.r * 0.9;
    u[9] = white + light.low.g * 0.9;
    u[10] = white + light.low.b * 0.9;
    if (!this.visible) veilUniforms.uVeil.value = veilUniforms.uVeilFar.value = blank;
  }

  /** In the middle of the frame: copies the depth there is so far and draws the clouds in their own picture. */
  private paint(renderer: THREE.WebGLRenderer, camera: THREE.PerspectiveCamera): void {
    const main = renderer.getRenderTarget();
    if (!main) return;
    const { depth, drawn } = this, { width, height } = main;
    if (depth.width !== width || depth.height !== height) depth.setSize(width, height);
    const tall = Math.max(120, Math.round(Math.min(height / 2, lite ? 300 : 560) * (0.55 + 0.45 * this.quality))), wide = Math.round((tall * width) / height);
    if (drawn.width !== wide || drawn.height !== tall) drawn.setSize(wide, tall);
    this.noise ??= makeNoise(renderer);
    renderer.initRenderTarget(depth);
    const gl = renderer.getContext() as WebGL2RenderingContext, { state } = renderer;
    const buffers = renderer.properties.get(main) as { __webglFramebuffer: WebGLFramebuffer; __webglMultisampledFramebuffer?: WebGLFramebuffer };
    const source = main.samples > 0 && buffers.__webglMultisampledFramebuffer ? buffers.__webglMultisampledFramebuffer : buffers.__webglFramebuffer;
    state.bindFramebuffer(gl.READ_FRAMEBUFFER, source);
    state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, (renderer.properties.get(depth) as typeof buffers).__webglFramebuffer);
    gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    const u = (this.march.material as THREE.ShaderMaterial).uniforms;
    u.uNoise.value = this.noise.texture;
    u.uEye.value.setFromMatrixPosition(camera.matrixWorld);
    u.uTurn.value.setFromMatrix4(camera.matrixWorld);
    u.uProjection.value.copy(camera.projectionMatrix);
    u.uLogFar.value = Math.log2(camera.far + 1);
    u.uSteps.value = Math.round((lite ? 80 : 190) * (0.5 + 0.5 * this.quality));
    u.uFine.value = (lite ? 0.017 : 0.008) / (0.4 + 0.6 * this.quality);
    this.material.uniforms.uSmall.value.set(wide, tall);
    const { autoUpdate } = renderer.shadowMap;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(drawn);
    this.march.render(renderer);
    renderer.shadowMap.autoUpdate = autoUpdate;
    renderer.setRenderTarget(main);
    veilUniforms.uVeil.value = drawn.textures[0];
    veilUniforms.uVeilFar.value = drawn.textures[1];
  }

  // ---------- For the battle ----------
  /** The fog on the ground: its top, m, and how thick it is, 1/m. main.ts keeps it as it is drawn. */
  readonly fog = { top: 0, thick: 0 };
  /** One can't see from one point to the other for the fog. */
  fogged(a: THREE.Vector3, b: THREE.Vector3): boolean {
    const { top, thick } = this.fog, low = Math.min(a.z, b.z), high = Math.max(a.z, b.z);
    if (thick <= 0 || low >= top) return false;
    return thick * a.distanceTo(b) * (high <= top ? 1 : (top - low) / (high - low)) > 2.4;
  }
  private over(x: number, y: number): [amount: number, tall: number] {
    const u = uCloud.value, at = (v: number) => ((v / PERIOD) * SIZE - 0.5 + SIZE * 8) % SIZE;
    const fx = at(x - u[4]), fy = at(y - u[5]), i = Math.floor(fx), j = Math.floor(fy), kx = fx - i, ky = fy - j;
    const read = (c: number) => {
      const v = (a: number, b: number) => field[(((j + b) % SIZE) * SIZE + ((i + a) % SIZE)) * 4 + c] / 255;
      return (v(0, 0) * (1 - kx) + v(1, 0) * kx) * (1 - ky) + (v(0, 1) * (1 - kx) + v(1, 1) * kx) * ky;
    };
    return [THREE.MathUtils.smoothstep(read(0), 1 - u[2], 1 - u[2] + SOFT), read(1)];
  }
  /** How thick the cloud is at a point, 0..1, without the small shapes. */
  at(p: THREE.Vector3): number {
    const u = uCloud.value;
    if (u[3] < 0.5 || p.z < u[0] || p.z > u[0] + u[1]) return 0;
    const [m, tall] = this.over(p.x, p.y), h = (p.z - u[0] - LOW * (1 - tall) - ROUND * (1 - m)) / (u[1] * (0.4 + 0.6 * tall) * (0.45 + 0.55 * m));
    if (m <= 0 || h <= 0 || h >= 1) return 0;
    const cover = m * THREE.MathUtils.smoothstep(h, 0, 0.08) * (1 - h * h);
    return THREE.MathUtils.clamp(((cover - 0.42) / Math.max(cover, 0.1)) * 2, 0, 1);
  }
  /** One can't see from one point to the other for the clouds or the fog. */
  between(a: THREE.Vector3, b: THREE.Vector3): boolean {
    if (this.fogged(a, b)) return true;
    const u = uCloud.value;
    if (u[3] < 0.5 || Math.max(a.z, b.z) < u[0] || Math.min(a.z, b.z) > u[0] + u[1]) return false;
    const d = a.distanceTo(b), n = Math.min(12, Math.ceil(d / 90));
    let sum = 0;
    for (let i = 0; i <= n; i++) sum += this.at(spot.lerpVectors(a, b, i / n));
    return (sum * d) / (n + 1) > 110;
  }
  /** Share of the sun's light that doesn't reach a point. */
  shadeAt(p: THREE.Vector3): number {
    const u = uCloud.value, up = u[0] + 0.2 * u[1] - p.z;
    if (u[3] < 0.5) return 0;
    if (up < 0) return this.at(p);
    const k = up / Math.max(SUN_DIR.z, 0.25);
    return THREE.MathUtils.smoothstep(this.over(p.x + SUN_DIR.x * k, p.y + SUN_DIR.y * k)[0], 0.1, 0.75);
  }
}
const spot = new THREE.Vector3();
