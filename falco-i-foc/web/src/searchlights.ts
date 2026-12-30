// Searchlights: beams that sweep the night sky until they find an aircraft of the other side, and then hold it.
// An enemy in a beam can be seen from any distance (ArcadeWorld.seen); over an enemy base they look for the player.
import * as THREE from 'three';
import { VEIL_GLSL, veilUniforms } from './clouds';
import { lite } from './device';
import type { Plane } from './plane';

const REACH = 3300; // m
const HALF = 0.018; // radians, half the width of the beam
const TURN = 0.5; // rad/s
const SHORE = 1.5; // m over the sea: lower than this it is water
const HOLD = 14; // s on the same aircraft at most

interface Lamp {
  at: THREE.Vector3;
  dir: THREE.Vector3;
  beam: THREE.Mesh;
  disc: THREE.Sprite;
  prey: Plane | null;
  since: number;
  phase: number;
  /** When it may look for land again. */
  look: number;
  /** Until when it only sweeps: after losing somebody, or holding them for long enough. */
  rest: number;
}

const to = new THREE.Vector3(), axis = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

function spot(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!, fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class Searchlights extends THREE.Group {
  /** Aircraft in a beam. */
  readonly lit = new Set<Plane>();
  private lamps: Lamp[];
  private time = Math.random() * 50;
  private cone = new THREE.CylinderGeometry(REACH * Math.tan(HALF), 0.6, REACH, 28, 24, true).translate(0, REACH / 2, 0);
  private glass = new THREE.ShaderMaterial({
    uniforms: veilUniforms,
    vertexShader: `#include <common>
      #include <logdepthbuf_pars_vertex>
      ${VEIL_GLSL}
      varying vec3 vN, vV; varying float vAlong, vVeil;
      void main() {
        vAlong = position.y / ${REACH.toFixed(1)};
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalMatrix * vec3(normalize(position.xz + vec2(1e-5)), 0.0).xzy; vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
        vVeil = cloudVeil(gl_Position, -mv.z);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `#include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 vN, vV; varying float vAlong, vVeil;
      void main() {
        #include <logdepthbuf_fragment>
        float middle = abs(dot(normalize(vN), normalize(vV)));
        float a = 0.2 * vVeil * middle * middle * (1.0 - smoothstep(0.25, 1.0, vAlong)) * smoothstep(20.0, 160.0, length(vV));
        gl_FragColor = vec4(0.78, 0.88, 1.0, a);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  private map = spot();
  private shine = new THREE.SpriteMaterial({ map: this.map, color: 0xdfeaff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });

  constructor(places: [east: number, north: number][], private ground: (x: number, y: number) => number | null, /** s that each one gives up for, after holding somebody. */ private pause = 0) {
    super();
    this.lamps = places.slice(0, lite ? 3 : 6).map(([x, y], i) => {
      const beam = new THREE.Mesh(this.cone, this.glass), disc = new THREE.Sprite(this.shine);
      beam.frustumCulled = false;
      beam.renderOrder = disc.renderOrder = 7;
      this.add(beam, disc);
      return { at: new THREE.Vector3(x, y, 0), dir: new THREE.Vector3(0, 0.4, 1).normalize(), beam, disc, prey: null, since: 0, phase: i * 2.1, look: 0, rest: 0 };
    });
  }

  /** From the sea to the nearest land, and not beside another one. */
  private ashore(l: Lamp): void {
    l.look = this.time + 2;
    for (let r = 60; r < 4000; r += 60) for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2, x = l.at.x + Math.cos(a) * r, y = l.at.y + Math.sin(a) * r;
      if ((this.ground(x, y) ?? 0) < SHORE || this.lamps.some((o) => o !== l && Math.hypot(o.at.x - x, o.at.y - y) < 350)) continue;
      l.at.set(x, y, 0);
      return;
    }
  }

  step(dt: number, prey: Plane[], bomber: (p: Plane) => boolean): void {
    this.time += dt;
    this.lit.clear();
    for (const l of this.lamps) {
      const level = this.ground(l.at.x, l.at.y);
      if (level !== null && level < SHORE && this.time > l.look) this.ashore(l);
      l.beam.visible = level !== null && level >= SHORE;
      if (!l.beam.visible) {
        l.disc.visible = false;
        continue;
      }
      l.at.z = level! + 2;
      const near = (p: Plane) => p.alive && p.pos.distanceTo(l.at) < REACH * 0.85 && p.pos.z > l.at.z + 60;
      if (l.prey && (!near(l.prey) || this.time - l.since > HOLD)) {
        l.prey = null;
        l.rest = this.time + this.pause;
      }
      if (!l.prey && this.time > l.rest && Math.random() < dt * 0.6) {
        // Bombers first; not everyone on the same one.
        const rate = (p: Plane) => p.pos.distanceTo(l.at) * (bomber(p) ? 0.35 : 1) + this.lamps.filter((o) => o.prey === p).length * 1500;
        l.prey = prey.filter(near).sort((a, b) => rate(a) - rate(b))[0] ?? null;
        l.since = this.time;
      }
      const s = this.time + l.phase;
      if (l.prey) to.copy(l.prey.pos).addScaledVector(l.prey.vel, 0.15).sub(l.at).normalize();
      else to.set(Math.sin(s * 0.19 + l.phase) * 0.9, Math.cos(s * 0.13 + l.phase * 2) * 0.9, 0.9 + 0.35 * Math.sin(s * 0.11)).normalize();
      const off = l.dir.angleTo(to);
      if (off > 1e-4) l.dir.applyAxisAngle(axis.copy(l.dir).cross(to).normalize(), Math.min(off, TURN * dt * (l.prey ? 1 : 0.35))).normalize();
      l.beam.position.copy(l.at);
      l.beam.quaternion.setFromUnitVectors(UP, l.dir);
      l.disc.visible = false;
      for (const p of prey) {
        if (!p.alive || to.copy(p.pos).sub(l.at).length() > REACH || to.normalize().angleTo(l.dir) > HALF * 1.3) continue;
        this.lit.add(p);
        l.disc.visible = true;
        l.disc.position.copy(p.pos);
        l.disc.scale.setScalar(p.spec.span * 2.2);
      }
    }
  }

  dispose(): void {
    this.cone.dispose();
    this.glass.dispose();
    this.shine.dispose();
    this.map.dispose();
  }
}
