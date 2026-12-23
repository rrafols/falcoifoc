// What a battle leaves on the city: chips where bullets hit, and fires where missiles and aircraft did
// (their soot is drawn by the city itself: Cities.burn). Only to be seen: nothing depends on it.
import * as THREE from 'three';
import type { Cities } from './cities';
import { lite } from './device';
import type { Effects } from './effects';
import { ATMOSPHERE_GLSL, uAtm } from './sky';

const MAX_CHIPS = lite ? 200 : 800;
const MAX_FIRES = lite ? 4 : 10;
/** Exact points of impact worked out per step; other bullets only raise dust. */
const RAYS = lite ? 1 : 2;
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
const dir = new THREE.Vector3(), from = new THREE.Vector3(), scale = new THREE.Vector3(), q = new THREE.Quaternion(), spin = new THREE.Quaternion(), m = new THREE.Matrix4();

export class Marks extends THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  private next = 0;
  private rays = 0;
  private fires: { at: THREE.Vector3; size: number; left: number; whole: number }[] = [];

  constructor(private effects: Effects, private city: () => Cities | null) {
    super(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      uniforms: { uAtm },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        ${ATMOSPHERE_GLSL}
        varying vec2 vAt; varying vec3 vAir, vGlow; varying float vSeed;
        void main() {
          vAt = uv * 2.0 - 1.0;
          vSeed = float(gl_InstanceID % 97) * 0.37;
          vec4 at = instanceMatrix * vec4(position, 1.0);
          atmAir(cameraPosition, at.xyz, vAir, vGlow);
          gl_Position = projectionMatrix * viewMatrix * at;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        varying vec2 vAt; varying vec3 vAir, vGlow; varying float vSeed;
        void main() {
          #include <logdepthbuf_fragment>
          // A dark hole in chipped plaster with a ragged edge; only darkens, so it suits any light.
          float a = atan(vAt.y, vAt.x), edge = 0.76 + 0.09 * sin(a * 2.0 + vSeed * 5.0) + 0.07 * sin(a * 5.0 + vSeed * 11.0) + 0.05 * sin(a * 11.0 + vSeed * 3.0), r = length(vAt) / edge;
          float hole = 1.0 - smoothstep(0.3, 0.6, r);
          gl_FragColor = vec4(vec3(0.02, 0.018, 0.015) * vAir + vGlow, max(hole * 0.9, 0.38 * (1.0 - smoothstep(0.5, 1.0, r))));
          #include <colorspace_fragment>
        }`,
      transparent: true, depthWrite: false,
    }), MAX_CHIPS);
    this.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.frustumCulled = false;
    this.count = 0;
    this.renderOrder = 1; // before the smoke
  }

  /** Below the roofs of the city? */
  under(p: THREE.Vector3): boolean {
    const roof = this.city()?.roofAtPoint(p.x, p.y);
    return roof != null && p.z < roof;
  }

  /** A bullet is about to meet a building, or just has: marks the spot. False if there is none so close. */
  bullet(pos: THREE.Vector3, vel: THREE.Vector3, reach: number, cannon: boolean): boolean {
    const city = this.city();
    if (!city) return false;
    dir.copy(vel).normalize();
    if (this.rays >= RAYS) {
      this.effects.chip(pos, dir);
      return true;
    }
    this.rays++;
    const hit = city.strike(from.copy(pos).addScaledVector(dir, -reach), dir, reach * 2);
    if (!hit) return false;
    this.chip(hit.point, hit.normal, cannon ? 1.2 : 0.65);
    this.effects.chip(hit.point, hit.normal);
    return true;
  }

  private chip(at: THREE.Vector3, normal: THREE.Vector3, size: number): void {
    const i = this.next;
    this.next = (i + 1) % MAX_CHIPS;
    q.setFromUnitVectors(Z, normal).multiply(spin.setFromAxisAngle(Z, Math.random() * Math.PI * 2));
    // The city is drawn a little further than it is (cities.ts), so this wins without being lifted much.
    this.setMatrixAt(i, m.compose(from.copy(at).addScaledVector(normal, 0.08), q, scale.setScalar(size * (0.75 + Math.random() * 0.5))));
    this.count = Math.max(this.count, i + 1);
    this.instanceMatrix.needsUpdate = true;
  }

  /** An explosion on a building: soot `size` metres around, rubble, and fire for `burns` seconds. False if there is no building. */
  blast(pos: THREE.Vector3, vel: THREE.Vector3, size: number, burns: number): boolean {
    const city = this.city();
    if (!city) return false;
    const roof = city.roofAtPoint(pos.x, pos.y);
    dir.copy(vel);
    if (dir.lengthSq() < 1) dir.copy(X).setZ(-1);
    dir.normalize();
    // Where it came in; otherwise straight down on the roof.
    const hit = city.strike(from.copy(pos).addScaledVector(dir, -40), dir, 60) ?? (roof === null ? null : city.strike(from.set(pos.x, pos.y, roof + 30), dir.set(0, 0, -1), 60));
    if (!hit) return false;
    city.burn(hit.point, size);
    this.effects.rubble(hit.point, hit.normal, size);
    if (burns) {
      if (this.fires.length >= MAX_FIRES) this.fires.shift();
      this.fires.push({ at: hit.point.addScaledVector(hit.normal, 0.8), size: size * 0.28, left: burns, whole: burns });
    }
    return true;
  }

  step(dt: number): void {
    this.rays = 0;
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i];
      if ((f.left -= dt) <= 0) this.fires.splice(i, 1);
      else this.effects.blaze(f.at, f.size, f.left / f.whole, dt);
    }
  }

  /** A new game: the city as it was. */
  reset(): void {
    this.next = this.count = 0;
    this.fires.length = 0;
    this.city()?.clearBurns();
  }
}
