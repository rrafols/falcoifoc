// Bullets: straight flight with drop and drag, drawn as tracers (every third round): a hot core in an amber
// or red glow that fades as it burns out.
import * as THREE from 'three';
import { VEIL_GLSL, veilUniforms } from './clouds';
import { BULLET_DRAG, G, type Plane } from './plane';

export interface Bullet {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  damage: number;
  by: Plane;
  tracer: boolean;
  /** Seconds until it meets the ground, if worth knowing. */
  ground: number;
}

const MAX_DRAWN = 900;
const LENGTH = 9; // m, streak
const BURN = 0.45; // s, fading at the end of its life
// Core and glow. Never above 1: brighter colours clip to white.
const srgb = (hex: number) => new THREE.Color(hex);
const AMBER = { core: srgb(0xffe9a8), glow: srgb(0xff8a1c) }, RED = { core: srgb(0xffc09a), glow: srgb(0xf0301a) };

export class Tracers extends THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  readonly list: Bullet[] = [];
  private m = new THREE.Matrix4();
  private axis = new THREE.Vector3();
  private side = new THREE.Vector3();
  private view = new THREE.Vector3();
  private core = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DRAWN * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private glow = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DRAWN * 3), 3).setUsage(THREE.DynamicDrawUsage);
  /** Opacity, and length over width. */
  private look = new THREE.InstancedBufferAttribute(new Float32Array(MAX_DRAWN * 2), 2).setUsage(THREE.DynamicDrawUsage);

  constructor() {
    super(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: veilUniforms,
      vertexShader: /* glsl */ `
        #include <common>
        ${VEIL_GLSL}
        #include <logdepthbuf_pars_vertex>
        attribute vec3 aCore, aGlow; attribute vec2 aLook;
        varying vec3 vCore, vGlow; varying vec2 vLook, vAt;
        void main() {
          vCore = aCore; vGlow = aGlow; vLook = aLook; vAt = uv * 2.0 - 1.0;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          vLook.x *= cloudVeil(gl_Position, gl_Position.w);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        varying vec3 vCore, vGlow; varying vec2 vLook, vAt;
        void main() {
          #include <logdepthbuf_fragment>
          // Distance from the middle line of a capsule, in half-widths.
          float r = length(vec2(max(abs(vAt.x) * vLook.y - (vLook.y - 1.0), 0.0), vAt.y));
          if (r >= 1.0) discard;
          float tail = mix(0.25, 1.0, smoothstep(-1.0, 0.5, vAt.x)); // brightest at the bullet
          vec3 c = mix(vCore, vGlow, smoothstep(0.12, 0.5, r));
          gl_FragColor = vec4(c, vLook.x * tail * (1.0 - smoothstep(0.35, 1.0, r)));
          #include <colorspace_fragment>
        }`,
      side: THREE.DoubleSide, transparent: true, depthWrite: false,
    }), MAX_DRAWN);
    this.geometry.setAttribute('aCore', this.core).setAttribute('aGlow', this.glow).setAttribute('aLook', this.look);
    this.frustumCulled = false;
    this.count = 0;
  }

  step(dt: number): void {
    const l = this.list;
    for (let i = l.length - 1; i >= 0; i--) {
      const b = l[i];
      b.life -= dt;
      b.ground -= dt;
      if (b.life <= 0) {
        l[i] = l[l.length - 1];
        l.pop();
        continue;
      }
      b.prev.copy(b.pos);
      b.vel.multiplyScalar(1 - (b.by.arcade?.real ? BULLET_DRAG : 0.28) * dt);
      b.vel.z -= G * dt;
      b.pos.addScaledVector(b.vel, dt);
    }
  }

  draw(camera: THREE.Camera): void {
    let n = 0;
    for (const b of this.list) {
      if (!b.tracer || n >= MAX_DRAWN) continue;
      this.view.copy(b.pos).sub(camera.position);
      const d = this.view.length(), cannon = b.damage >= 4;
      const w = Math.max(cannon ? 0.13 : 0.09, d * (cannon ? 0.0042 : 0.003));
      this.view.divideScalar(Math.max(d, 1e-3));
      // Always facing the camera; seen from behind, the streak shortens to a dot.
      this.axis.copy(b.vel).normalize();
      this.axis.addScaledVector(this.view, -this.axis.dot(this.view));
      const across = this.axis.length(), len = LENGTH * across + w;
      if (across > 1e-3) this.axis.divideScalar(across);
      else this.axis.set(this.view.y, -this.view.x, 0).normalize();
      this.side.copy(this.view).cross(this.axis).normalize();
      this.m.makeBasis(this.axis.multiplyScalar(len), this.side.multiplyScalar(w), this.view);
      this.m.setPosition(b.pos);
      this.setMatrixAt(n, this.m);
      // Red for the enemy, only in the arcade: the real ones didn't differ by side.
      const c = b.by.arcade && b.by.side === 'nat' ? RED : AMBER;
      c.core.toArray(this.core.array, n * 3);
      c.glow.toArray(this.glow.array, n * 3);
      this.look.setXY(n, Math.min(1, b.life / BURN) * (cannon ? 1 : 0.9) / (1 + d / 2500), len / w);
      n++;
    }
    this.count = n;
    for (const a of [this.instanceMatrix, this.core, this.glow, this.look]) a.needsUpdate = true;
  }
}
