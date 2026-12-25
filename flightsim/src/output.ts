// Off-screen scene target and automatic quality.
import * as THREE from 'three';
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

  constructor(private renderer: THREE.WebGLRenderer) {
    this.target = new THREE.WebGLRenderTarget(4, 4, {
      samples: 4,
      colorSpace: THREE.SRGBColorSpace, // stored gamma-encoded: 8 bits without banding in the darks
      depthTexture: new THREE.DepthTexture(4, 4, THREE.FloatType),
      resolveDepthBuffer: false,
    });
    this.quad = new FullScreenQuad(
      new THREE.ShaderMaterial({
        uniforms: { tMap: { value: this.target.texture } },
        vertexShader: 'varying vec2 vUv;\nvoid main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: 'uniform sampler2D tMap;\nvarying vec2 vUv;\nvoid main() { gl_FragColor = vec4(texture2D(tMap, vUv).rgb, 1.0);\n#include <colorspace_fragment>\n}',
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

  get height(): number {
    return this.target.height;
  }

  /** Call after the renderer's own size changes. */
  resize(): void {
    this.renderer.getDrawingBufferSize(this.size);
    this.target.setSize(Math.max(1, Math.round(this.size.x * this._scale)), Math.max(1, Math.round(this.size.y * this._scale)));
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderer.setRenderTarget(this.target);
    this.renderer.render(scene, camera);
    this.renderer.setRenderTarget(null);
    this.quad.render(this.renderer);
  }
}

/** Quality steps, best first: resolution scale, share of the "Detail" slider's setting and quality of the clouds. */
const STEPS = [
  { scale: 1, detail: 1, clouds: 1 },
  { scale: 0.85, detail: 1, clouds: 1 },
  { scale: 0.85, detail: 0.8, clouds: 0.9 },
  { scale: 0.7, detail: 0.8, clouds: 0.7 },
  { scale: 0.7, detail: 0.62, clouds: 0.5 },
  { scale: 0.58, detail: 0.5, clouds: 0.3 },
] as const;
const WINDOW = 60; // frames per decision

/**
 * Lowers the quality when the frame rate drops below 45 fps and raises it again above 57, waiting
 * longer after each raise that had to be undone. Decisions use the median of a second of frames, so
 * single loading hitches don't count.
 */
export class AutoQuality {
  enabled = true;
  level = 0;
  private times: number[] = [];
  private good = 0; // consecutive fast windows
  private patience = 4; // fast windows needed before raising
  private raisedAgo = Infinity; // windows since the last raise
  /** Median before a run of lowerings, to notice when they don't help (display or OS frame cap). */
  private before = 0;
  private lowered = 0;
  private hold = 0; // windows to leave things alone

  constructor(private apply: (scale: number, detail: number, clouds: number) => void) {}

  get step() {
    return STEPS[this.enabled ? this.level : 0];
  }

  reset(): void {
    this.times.length = 0;
    this.level = this.good = this.lowered = this.hold = 0;
    this.patience = 4;
    this.raisedAgo = Infinity;
    this.apply(this.step.scale, this.step.detail, this.step.clouds);
  }

  /** `ms`: time since the previous frame. */
  frame(ms: number): void {
    if (!this.enabled || ms > 500) return; // hidden tab, breakpoint
    this.times.push(ms);
    if (this.times.length < WINDOW) return;
    const median = this.times.sort((a, b) => a - b)[WINDOW >> 1];
    this.times.length = 0;
    this.raisedAgo++;
    if (this.hold > 0) {
      this.hold--;
      return;
    }
    if (median > 1000 / 45) {
      this.good = 0;
      if (this.raisedAgo <= 3) this.patience = Math.min(60, this.patience * 2);
      if (this.lowered === 0) this.before = median;
      if (this.lowered >= 2 && median > this.before * 0.92) {
        // Not limited by the GPU: a capped frame rate (battery saver, 30 Hz display). Undo and wait.
        this.set(Math.max(0, this.level - this.lowered));
        this.lowered = 0;
        this.hold = 60;
      } else if (this.level < STEPS.length - 1) {
        this.lowered++;
        this.set(this.level + 1);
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
    this.apply(this.step.scale, this.step.detail, this.step.clouds);
  }
}
