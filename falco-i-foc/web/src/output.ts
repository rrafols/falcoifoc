// Off-screen scene target and automatic quality.
import * as THREE from 'three';
import { lite } from './device';
import { Glow } from './glow';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/**
 * The scene is drawn into a multisampled target with a 32-bit float depth buffer, then copied to
 * the canvas. A reversed depth buffer only gains its precision (millimetres nearby, metres at
 * 100 km) with float depth, which a canvas can't have; and the target can be smaller than the canvas,
 * so the resolution can follow the frame rate.
 */
export class SceneOutput {
  readonly target: THREE.WebGLRenderTarget;
  private _scale = 1;
  private size = new THREE.Vector2();
  private quad: FullScreenQuad;
  readonly glow: Glow;
  /** Halos round what shines: a little time of the GPU. */
  glowing = true;

  constructor(private renderer: THREE.WebGLRenderer) {
    this.target = new THREE.WebGLRenderTarget(4, 4, {
      samples: lite ? 2 : 4,
      colorSpace: THREE.SRGBColorSpace, // stored gamma-encoded: 8 bits without banding in the darks
      depthTexture: new THREE.DepthTexture(4, 4, THREE.FloatType),
      resolveDepthBuffer: false,
    });
    this.glow = new Glow(renderer);
    this.quad = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { tMap: { value: this.target.texture }, tGlow: { value: null }, uGlow: { value: 0 } },
        vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: 'uniform sampler2D tMap, tGlow;\nuniform float uGlow;\nvarying vec2 vUv;\nvoid main() { vec3 c = texture2D(tMap, vUv).rgb;\nif (uGlow > 0.0) c += texture2D(tGlow, vUv).rgb * uGlow;\ngl_FragColor = vec4(c, 1.0);\n#include <colorspace_fragment>\n}',
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.resize();
  }

  /** Resolution relative to the canvas, 0..1. */
  get scale(): number {
    return this._scale;
  }
  set scale(v: number) {
    if (v === this._scale) return;
    this._scale = v;
    this.resize();
  }

  /** Smooth edges cost memory and time. */
  set smooth(on: boolean) {
    const samples = on ? (lite ? 2 : 4) : 0;
    if (samples === this.target.samples) return;
    this.target.samples = samples;
    this.target.dispose(); // made again when it is next used
  }

  get height(): number {
    return this.target.height;
  }

  /** Call after the renderer's own size changes. */
  resize(): void {
    this.renderer.getDrawingBufferSize(this.size);
    this.target.setSize(Math.max(1, Math.round(this.size.x * this._scale)), Math.max(1, Math.round(this.size.y * this._scale)));
  }

  /** Compiles the shaders of all there is, also of what isn't in sight yet: the first car or lamp up close would stop the game for a moment. */
  async warm(scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    const was = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.target); // they depend on where they draw
    const done = this.renderer.compileAsync(scene, camera);
    this.renderer.setRenderTarget(was);
    await done;
  }
  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene, camera);
    const u = (this.quad.material as THREE.ShaderMaterial).uniforms;
    u.uGlow.value = this.glowing ? 0.75 : 0;
    if (this.glowing) u.tGlow.value = this.glow.of(this.target);
    this.renderer.setRenderTarget(null);
    this.quad.render(this.renderer);
  }
}

export interface QualityStep {
  /** Resolution relative to the canvas. */
  scale: number;
  /** Detail of the ground and the city. */
  detail: number;
  /** How much smoke and how many cars. */
  extras: number;
  /** Smooth edges. */
  smooth: boolean;
  /** Halos round lights. */
  glow: boolean;
}
/** Best first. The last two are only for phones: on a computer's large pixels they would look too coarse. */
const STEPS: QualityStep[] = [
  { scale: 1, detail: 1, extras: 1, smooth: true, glow: true },
  { scale: 0.85, detail: 1, extras: 1, smooth: true, glow: true },
  { scale: 0.85, detail: 0.8, extras: 1, smooth: true, glow: true },
  { scale: 0.7, detail: 0.8, extras: 0.8, smooth: true, glow: true },
  { scale: 0.7, detail: 0.62, extras: 0.7, smooth: true, glow: false },
  { scale: 0.58, detail: 0.5, extras: 0.5, smooth: true, glow: false },
  ...(lite ? [{ scale: 0.58, detail: 0.4, extras: 0.35, smooth: false, glow: false }, { scale: 0.46, detail: 0.32, extras: 0.25, smooth: false, glow: false }] : []),
];
export type Quality = 'auto' | 'high' | 'medium' | 'low';
const FIXED = { high: 0, medium: 3, low: STEPS.length - 1 };
const KEPT = 'combat-quality';
/** Where it starts: phones go up from the middle. */
const FIRST = lite ? 2 : 0;
const WINDOW = 60; // frames per decision,
const PATIENCE = 1200; // ms: or fewer, if they are so slow

/**
 * Lowers the quality when the frame rate drops below 45 fps and raises it again above 57, waiting
 * longer after each raise that had to be undone. Decisions use the median of a second of frames, so
 * single loading hitches don't count. Far too slow, it goes down two steps at once. Where it settles is
 * remembered for the next visit.
 */
export class AutoQuality {
  private _mode: Quality = 'auto';
  level = FIRST;
  /** Frames per second lately, for the settings. */
  rate = 0;
  private spent = 0;
  private times: number[] = [];
  private good = 0; // consecutive fast windows
  private patience = 4; // fast windows needed before raising
  private raisedAgo = Infinity; // windows since the last raise
  /** Median before a run of lowerings, to notice when they don't help (display or OS frame cap). */
  private before = 0;
  private lowered = 0;
  private hold = 0; // windows to leave things alone
  private _held = false;

  constructor(private apply: (step: QualityStep) => void) {}

  get step() {
    return STEPS[this._mode === 'auto' ? this.level : FIXED[this._mode]];
  }
  /** Which one it is, from 1 (the best), and how many there are. */
  get place(): [number, number] {
    return [STEPS.indexOf(this.step) + 1, STEPS.length];
  }
  get mode(): Quality {
    return this._mode;
  }
  /** Chosen in the settings: fixed, or by itself. */
  set mode(m: Quality) {
    if (m === this._mode || !(m === 'auto' || m in FIXED)) return;
    this._mode = m;
    this.reset();
  }

  /** At its best and left alone, as for a photo; then back to what it was. */
  get held(): boolean {
    return this._held;
  }
  set held(on: boolean) {
    if (on === this._held) return;
    this._held = on;
    this.times.length = this.spent = 0;
    this.apply(on ? STEPS[0] : this.step);
  }

  reset(): void {
    this.times.length = this.spent = 0;
    this.level = FIRST;
    try {
      const kept = localStorage.getItem(KEPT);
      if (kept !== null) this.level = Math.min(STEPS.length - 1, Math.max(0, Math.floor(Number(kept)) || 0));
    } catch {
      /* private window */
    }
    this.good = this.lowered = this.hold = 0;
    this.patience = 4;
    this.raisedAgo = Infinity;
    this.apply(this.step);
  }

  /** `ms`: time since the previous frame. */
  frame(ms: number): void {
    if (ms > 500 || this._held) return; // hidden tab, breakpoint
    this.times.push(ms);
    this.spent += ms;
    if (this.times.length < WINDOW && (this.spent < PATIENCE || this.times.length < 15)) return;
    const median = this.times.sort((a, b) => a - b)[this.times.length >> 1];
    this.times.length = this.spent = 0;
    this.rate = 1000 / median;
    if (this._mode !== 'auto') return;
    this.raisedAgo++;
    if (this.hold > 0) {
      this.hold--;
      return;
    }
    if (median > 1000 / 45) {
      this.good = 0;
      if (this.raisedAgo <= 3) this.patience = Math.min(60, this.patience * 2);
      if (this.lowered === 0) this.before = median;
      if (this.lowered >= 2 && median > this.before * 0.92 && median < 36) {
        // Not limited by the GPU: a capped frame rate (battery saver, 30 Hz display). Undo and wait.
        this.set(Math.max(0, this.level - this.lowered));
        this.lowered = 0;
        this.hold = 60;
      } else if (this.level < STEPS.length - 1) {
        const down = median > 1000 / 26 ? 2 : 1;
        this.lowered += down;
        this.set(Math.min(STEPS.length - 1, this.level + down));
      }
    } else {
      this.lowered = 0;
      if (median < 1000 / 57 && this.level > 0) {
        if (++this.good >= this.patience) {
          this.good = 0;
          this.raisedAgo = 0;
          this.set(this.level - 1);
        }
      } else this.good = 0;
    }
  }

  private set(level: number): void {
    if (level === this.level) return;
    this.level = level;
    try {
      localStorage.setItem(KEPT, String(level));
    } catch {
      /* private window */
    }
    this.apply(this.step);
  }
}
