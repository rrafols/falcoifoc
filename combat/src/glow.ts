// A soft halo round what gives off light: tracers, fire, lamps, searchlights and the sun. What is bright is taken out of
// the picture at a quarter of its size, blurred at smaller and smaller sizes, and added back.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { lite } from './device';

const VERTEX = 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const pass = (uniforms: Record<string, THREE.IUniform>, fragmentShader: string, blending: THREE.Blending = THREE.NoBlending) =>
  new FullScreenQuad(new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader, depthTest: false, depthWrite: false, blending, transparent: blending !== THREE.NoBlending }));
const SIZES = lite ? 3 : 4;

export class Glow {
  /** 0 = noon, 1 = night: in the dark, less light is enough. */
  dusk = 0;
  /** Where the sun is in the picture (0..1), and how strong; 0 = not in it. */
  readonly sun = new THREE.Vector3(0, 0, 0);
  private levels: THREE.WebGLRenderTarget[] = [];
  private bright = pass({ tMap: { value: null }, uStep: { value: new THREE.Vector2() }, uDusk: { value: 0 }, uSun: { value: new THREE.Vector3() }, uWide: { value: 1 } }, /* glsl */ `
    uniform sampler2D tMap; uniform vec2 uStep; uniform float uDusk, uWide; uniform vec3 uSun; varying vec2 vUv;
    vec3 lit(vec2 at) {
      vec3 c = min(texture2D(tMap, at).rgb, vec3(1.0));
      float most = max(c.r, max(c.g, c.b)), warm = smoothstep(0.22, 0.6, c.r - c.b);
      // By day clouds and white walls are as bright as a flame: only what is orange, and what is round the sun.
      vec2 d = (vUv - uSun.xy) * vec2(uWide, 1.0);
      float near = uSun.z * exp(-dot(d, d) * 60.0);
      float day = smoothstep(0.82, 1.0, most) * max(warm, near), night = smoothstep(0.42, 0.95, most) * (0.55 + 0.45 * warm);
      return c * mix(day, night, uDusk);
    }
    void main() {
      vec3 c = lit(vUv + uStep) + lit(vUv - uStep) + lit(vUv + vec2(uStep.x, -uStep.y)) + lit(vUv + vec2(-uStep.x, uStep.y));
      gl_FragColor = vec4(c * 0.25, 1.0);
    }`);
  private down = pass({ tMap: { value: null }, uStep: { value: new THREE.Vector2() } }, /* glsl */ `
    uniform sampler2D tMap; uniform vec2 uStep; varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tMap, vUv).rgb * 4.0;
      c += texture2D(tMap, vUv + uStep).rgb + texture2D(tMap, vUv - uStep).rgb + texture2D(tMap, vUv + vec2(uStep.x, -uStep.y)).rgb + texture2D(tMap, vUv + vec2(-uStep.x, uStep.y)).rgb;
      gl_FragColor = vec4(c / 8.0, 1.0);
    }`);
  private up = pass({ tMap: { value: null }, uStep: { value: new THREE.Vector2() } }, /* glsl */ `
    uniform sampler2D tMap; uniform vec2 uStep; varying vec2 vUv;
    void main() {
      vec2 s = uStep; vec3 c = vec3(0.0);
      c += texture2D(tMap, vUv + vec2(-2.0 * s.x, 0.0)).rgb + texture2D(tMap, vUv + vec2(2.0 * s.x, 0.0)).rgb + texture2D(tMap, vUv + vec2(0.0, 2.0 * s.y)).rgb + texture2D(tMap, vUv + vec2(0.0, -2.0 * s.y)).rgb;
      c += 2.0 * (texture2D(tMap, vUv + s).rgb + texture2D(tMap, vUv - s).rgb + texture2D(tMap, vUv + vec2(s.x, -s.y)).rgb + texture2D(tMap, vUv + vec2(-s.x, s.y)).rgb);
      gl_FragColor = vec4(c / 12.0 * 0.85, 1.0);
    }`, THREE.AdditiveBlending);

  constructor(private renderer: THREE.WebGLRenderer) {}

  /** The halo of a picture, small: to be added to it. */
  of(picture: THREE.WebGLRenderTarget): THREE.Texture {
    const w = Math.max(8, picture.width >> 2), h = Math.max(8, picture.height >> 2);
    if (this.levels[0]?.width !== w || this.levels[0].height !== h) {
      this.dispose();
      this.levels = Array.from({ length: SIZES }, (_, i) => new THREE.WebGLRenderTarget(Math.max(4, w >> i), Math.max(4, h >> i), { type: THREE.HalfFloatType, depthBuffer: false }));
    }
    const run = (p: FullScreenQuad, from: THREE.WebGLRenderTarget, to: THREE.WebGLRenderTarget) => {
      const u = (p.material as THREE.ShaderMaterial).uniforms;
      u.tMap.value = from.texture;
      u.uStep.value.set(1 / from.width, 1 / from.height);
      this.renderer.setRenderTarget(to);
      p.render(this.renderer);
    };
    const u = (this.bright.material as THREE.ShaderMaterial).uniforms, { autoClear } = this.renderer, { levels } = this;
    u.uDusk.value = this.dusk;
    u.uSun.value.copy(this.sun);
    u.uWide.value = w / h;
    this.renderer.autoClear = false;
    run(this.bright, picture, levels[0]);
    for (let i = 1; i < SIZES; i++) run(this.down, levels[i - 1], levels[i]);
    for (let i = SIZES - 1; i > 0; i--) run(this.up, levels[i], levels[i - 1]);
    this.renderer.autoClear = autoClear;
    return levels[0].texture;
  }
  dispose(): void {
    for (const l of this.levels) l.dispose();
    this.levels = [];
  }
}
