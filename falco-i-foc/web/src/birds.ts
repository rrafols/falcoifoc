// Birds by the sea: flamingos and gulls in the Ebro Delta, gulls along the rest of the coast. Some stand in
// the shallows, others circle; when an aircraft comes close the whole flock takes off and scatters.
import * as THREE from 'three';
import { ATMOSPHERE_GLSL, uAtm } from './sky';

const FLOCKS = 16, EACH = 26, REACH = 1700; // m from the camera
const FRIGHT = 210, CALM = 9; // m, and s until they come down again
type Kind = 'flamingo' | 'gull';

interface Flock {
  kind: Kind;
  home: THREE.Vector3;
  /** They circle at this height over the ground; 0 = they stand. */
  high: number;
  /** False until the ground there is known. */
  placed: boolean;
  /** Time since they were frightened; Infinity = calm. */
  scared: number;
  from: THREE.Vector3;
}
interface Bird {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  /** Its place in the flock, and a number of its own. */
  slot: THREE.Vector3;
  own: number;
  flap: number;
}

/** 1 m of wingspan, nose towards +x. `part`: 0 body, 1 wing, 2 wingtip, 3 neck and legs. */
function shape(): THREE.BufferGeometry {
  const at: number[] = [], part: number[] = [];
  const tri = (k: [number, number, number], ...p: [number, number, number][]) => p.forEach((q, i) => (at.push(...q), part.push(k[i])));
  tri([0, 0, 0], [0.24, 0, 0], [-0.2, 0.05, 0], [-0.2, -0.05, 0]);
  tri([0, 0, 0], [0.24, 0, 0], [-0.2, 0, 0.05], [-0.2, 0, -0.05]);
  for (const s of [1, -1]) {
    tri([1, 1, 1], [0.1, 0, 0.01], [-0.09, 0, 0.01], [0.09, 0.27 * s, 0.01]);
    tri([1, 1, 1], [0.09, 0.27 * s, 0.01], [-0.09, 0, 0.01], [-0.06, 0.27 * s, 0.01]);
    tri([1, 1, 2], [0.09, 0.27 * s, 0.01], [-0.06, 0.27 * s, 0.01], [-0.02, 0.5 * s, 0.01]);
  }
  tri([3, 3, 3], [0.2, 0.012, 0], [0.2, -0.012, 0], [0.62, 0, 0.02]);
  tri([3, 3, 3], [-0.18, 0.012, 0], [-0.18, -0.012, 0], [-0.6, 0, -0.01]);
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(at, 3)).setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
}

const away = new THREE.Vector3(), want = new THREE.Vector3();

export class Birds extends THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
  private flocks: Flock[] = [];
  private birds: Bird[] = [];
  private at = new THREE.InstancedBufferAttribute(new Float32Array(FLOCKS * EACH * 3), 3).setUsage(THREE.DynamicDrawUsage);
  /** Heading (x, y), climb and wings: how far up or down they are. */
  private way = new THREE.InstancedBufferAttribute(new Float32Array(FLOCKS * EACH * 4), 4).setUsage(THREE.DynamicDrawUsage);
  /** Wingspan, m; negative = a flamingo. */
  private size = new THREE.InstancedBufferAttribute(new Float32Array(FLOCKS * EACH), 1);
  private time = 0;
  private radius = 0;
  private tries = 0;

  constructor() {
    const g = new THREE.InstancedBufferGeometry(), one = shape();
    for (const name of ['position', 'part']) g.setAttribute(name, one.getAttribute(name));
    super(g, new THREE.ShaderMaterial({
      uniforms: { uAtm },
      side: THREE.DoubleSide,
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec3 at; attribute vec4 way; attribute float size, part;
        varying vec3 vTint, vAt;
        void main() {
          bool pink = size < 0.0;
          vec3 p = position;
          if (!pink && part > 2.5) p = vec3(0.1, 0.0, 0.0); // gulls have neither long necks nor legs
          float out1 = abs(p.y);
          p.z += out1 * way.w * (1.0 + out1);
          p.y *= 1.0 - 0.35 * abs(way.w);
          p *= abs(size);
          vec3 f = normalize(vec3(way.xy, way.z)), l = normalize(vec3(-f.y, f.x, 0.0)), u = cross(f, l);
          vec3 world = at + f * p.x + l * p.y + u * p.z;
          vTint = pink ? (part > 1.5 && part < 2.5 ? vec3(0.05) : part > 0.5 && part < 1.5 ? vec3(0.85, 0.27, 0.26) : vec3(0.88, 0.56, 0.53))
                       : (part > 1.5 && part < 2.5 ? vec3(0.08) : part > 0.5 && part < 1.5 ? vec3(0.5, 0.53, 0.57) : vec3(0.86));
          vAt = world;
          gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        ${ATMOSPHERE_GLSL}
        varying vec3 vTint, vAt;
        void main() {
          #include <logdepthbuf_fragment>
          gl_FragColor = vec4(atmHaze(vTint * mix(vec3(1.0), SUN_GLOW, 0.3) * 0.85 * DAYLIGHT, cameraPosition, vAt), 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    g.setAttribute('at', this.at);
    g.setAttribute('way', this.way);
    g.setAttribute('size', this.size);
    g.instanceCount = 0;
    this.frustumCulled = false;
  }

  /** Another place: `kinds` that live there (none inland), and how far the battle reaches. */
  open(kinds: Kind[], radius: number): void {
    this.flocks = [];
    this.birds = [];
    this.radius = radius;
    this.geometry.instanceCount = 0;
    if (!kinds.length) return;
    for (let i = 0; i < FLOCKS; i++) {
      const kind = kinds[i % kinds.length];
      this.flocks.push({ kind, home: new THREE.Vector3(), high: kind === 'flamingo' ? (i % 4 === 0 ? 45 : 0) : i % 3 === 0 ? 0 : 25 + Math.random() * 60, placed: false, scared: Infinity, from: new THREE.Vector3() });
      for (let k = 0; k < EACH; k++) {
        const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * (kind === 'flamingo' ? 28 : 34);
        this.birds.push({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), slot: new THREE.Vector3(Math.cos(a) * d, Math.sin(a) * d, (Math.random() - 0.5) * 12), own: Math.random(), flap: Math.random() * 6 });
        this.size.setX(i * EACH + k, kind === 'flamingo' ? -(1.4 + Math.random() * 0.3) : 1.15 + Math.random() * 0.25);
      }
    }
    this.size.needsUpdate = true;
  }

  /** A shore, or shallow water: low ground with more of the same around. */
  private settle(f: Flock, i: number, heightAt: (x: number, y: number) => number | null): void {
    const a = Math.random() * Math.PI * 2, d = Math.sqrt(Math.random()) * this.radius * 0.85, x = Math.cos(a) * d, y = Math.sin(a) * d;
    const g = heightAt(x, y);
    if (g === null || g > (f.kind === 'flamingo' ? 0.9 : 5)) return;
    if (f.high === 0) for (const [dx, dy] of [[40, 0], [-40, 0], [0, 40], [0, -40]]) if ((heightAt(x + dx, y + dy) ?? 99) > 3) return;
    f.home.set(x, y, Math.max(g, 0));
    f.placed = true;
    for (let k = 0; k < EACH; k++) {
      const b = this.birds[i * EACH + k];
      b.pos.copy(f.home).add(b.slot);
      b.pos.z = f.home.z + (f.high || 0.6);
      b.vel.set(Math.cos(b.own * 6.3), Math.sin(b.own * 6.3), 0).multiplyScalar(f.high ? 9 : 0.01);
    }
  }

  /** `planes`: whoever may frighten them. */
  update(dt: number, camera: THREE.Vector3, planes: Iterable<{ pos: THREE.Vector3; vel: THREE.Vector3; alive: boolean }>, heightAt: (x: number, y: number) => number | null): void {
    // Asleep at night.
    this.visible = this.flocks.length > 0 && uAtm.value[16] > 0.3;
    if (!this.visible) return;
    this.time += dt;
    // One flock without a place looks for one in each frame.
    const lost = this.flocks.findIndex((f, i) => !f.placed && i >= this.tries % FLOCKS);
    this.tries++;
    if (lost >= 0) this.settle(this.flocks[lost], lost, heightAt);
    const list = [...planes].filter((p) => p.alive);
    let n = 0;
    this.flocks.forEach((f, i) => {
      if (!f.placed || f.home.distanceToSquared(camera) > REACH * REACH) return;
      const middle = f.home.z + f.high;
      f.scared += dt;
      for (const p of list) {
        if (Math.abs(p.pos.z - middle) > FRIGHT || Math.hypot(p.pos.x - f.home.x, p.pos.y - f.home.y) > FRIGHT) continue;
        if (f.scared > 2) f.from.copy(p.pos);
        f.scared = Math.min(f.scared, 0.5);
        if (f.scared === 0.5 && dt > 0) f.from.lerp(p.pos, 0.1);
      }
      const fleeing = f.scared < CALM;
      for (let k = 0; k < EACH; k++) {
        const b = this.birds[i * EACH + k], late = b.own * 0.8; // not all at once
        if (dt > 0) {
          const spot = want.copy(f.home).add(b.slot);
          if (fleeing && f.scared > late * 0.5) {
            away.copy(b.pos).sub(f.from).setZ(0).normalize();
            const turn = (b.own - 0.5) * 2.2, x = away.x * Math.cos(turn) - away.y * Math.sin(turn), y = away.x * Math.sin(turn) + away.y * Math.cos(turn);
            want.set(x * 17, y * 17, f.scared < 4 ? 5 + b.own * 5 : 0);
            b.vel.lerp(want, Math.min(1, dt * 1.8));
          } else if (f.high) {
            // Round and round, each on a circle of its own.
            const a = this.time * 0.16 * (i % 2 ? 1 : -1) + b.own * 1.6 + i, r = 45 + b.own * 40;
            want.set(f.home.x + Math.cos(a) * r, f.home.y + Math.sin(a) * r, middle + b.slot.z).sub(b.pos).multiplyScalar(0.5).clampLength(0, 13);
            b.vel.lerp(want, Math.min(1, dt * 1.2));
          } else {
            const far = spot.setZ(f.home.z + 0.6).sub(b.pos).length();
            if (far < 1.2 || b.vel.lengthSq() < 0.01) b.vel.multiplyScalar(far < 1.2 ? Math.max(0, 1 - dt * 6) : 1).addScaledVector(spot, far > 1.2 ? dt : 0);
            else b.vel.lerp(spot.setLength(Math.min(12, 1 + far * 0.4)), Math.min(1, dt * 1.5));
          }
          b.pos.addScaledVector(b.vel, dt);
          if (b.pos.z < f.home.z + 0.6) {
            b.pos.z = f.home.z + 0.6;
            b.vel.z = Math.max(0, b.vel.z);
          }
        }
        const speed = Math.hypot(b.vel.x, b.vel.y), flying = speed > 1.5 || b.vel.z > 0.5;
        // Faster when climbing; gulls glide between whiles.
        const glide = f.kind === 'gull' && !fleeing && Math.sin(this.time * 0.7 + b.own * 40) > -0.2;
        b.flap += dt * (fleeing ? 17 : 11) * (0.85 + 0.3 * b.own);
        const wings = !flying ? -1.25 : glide ? 0.16 : Math.sin(b.flap) * 0.85;
        const c = Math.cos(b.own * 6.3), s = Math.sin(b.own * 6.3);
        this.at.setXYZ(n, b.pos.x, b.pos.y, b.pos.z);
        this.way.setXYZW(n, flying ? b.vel.x / Math.max(speed, 0.1) : c, flying ? b.vel.y / Math.max(speed, 0.1) : s, flying ? THREE.MathUtils.clamp(b.vel.z / 14, -0.5, 0.5) : 0.02, wings);
        this.size.setX(n++, f.kind === 'flamingo' ? -(1.4 + b.own * 0.3) : 1.15 + b.own * 0.25);
      }
    });
    this.geometry.instanceCount = n;
    for (const a of [this.at, this.way, this.size]) a.needsUpdate = true;
  }
}
