// Power lines: pylons and poles where OpenStreetMap has them, and the wires between them (power.bin, from scripts/build-power.mjs).
// The map says where each stands and the voltage of the line, seldom its height or its shape: those are usual ones for that voltage.
import * as THREE from 'three';
import { DESIGNS, HOOKS, type Hook, pylon, readLines, SAG, SIZES, SQUARE } from '../../shared/powerlines';

type HeightAt = (x: number, y: number) => number | null;
/** Wires are drawn up to here (m). Every piece of a line this long is a span that sags: they weigh the same everywhere. */
const WIRES = 5000, PIECES = 12;
/** Pylons have all their bars up to here; beyond, an outline. */
const NEAR = 900;

function shape(i: number, near: boolean): THREE.BufferGeometry {
  const m = pylon(i, near), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(m.at, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(m.paint, 3));
  g.computeVertexNormals();
  return g;
}

export class Power extends THREE.Group {
  /** Of each support: where it stands, which way the line goes there (an angle), its design, and the height of its foot. */
  private x = new Float32Array(0);
  private y = new Float32Array(0);
  private turn = new Float32Array(0);
  private design = new Uint8Array(0);
  private z = new Float32Array(0);
  /** Whether there is nothing to draw: another line drew this support already, or none stands here. */
  private twin = new Uint8Array(0);
  /** Whether a wire goes from this support to the next one. */
  private goesOn = new Uint8Array(0);
  private squares = new Map<string, number[]>();
  private close: number[] = [];
  private models: { near: THREE.InstancedMesh; far: THREE.InstancedMesh }[] = [];
  private wires!: THREE.LineSegments<THREE.InstancedBufferGeometry, THREE.ShaderMaterial | THREE.LineBasicMaterial>;
  private from!: THREE.InstancedBufferAttribute;
  private to!: THREE.InstancedBufferAttribute;
  private pixel = { value: 0.001 };
  /** Daylight, 0..1. */
  private day = { value: 1 };
  private filled = new THREE.Vector3(1e9, 0, 0);
  private frame = 0;
  private next = 0;
  /** Wires that end in a substation. */
  private bare = new Uint8Array(0);
  private placed = new THREE.Matrix4();

  constructor(private origin: [number, number], base: string) {
    super();
    void this.load(`${base}power.bin`).catch((err) => console.warn('Power lines unavailable', err));
  }

  private async load(url: string): Promise<void> {
    const res = await fetch(url);
    if (!res.ok || res.headers.get('content-type')?.includes('html')) throw new Error(`${res.status}`);
    const lines = readLines(await res.arrayBuffer(), this.origin);
    Object.assign(this, lines, { z: new Float32Array(lines.x.length).fill(NaN) });
    this.build();
  }

  private build(): void {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 });
    // From afar the bars are thinner than a pixel: as much fainter.
    const thin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1, transparent: true });
    thin.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFaint;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          float away = length(mvPosition.xyz), high = length(instanceMatrix[2].xyz);
          vFaint = mix(0.85, 0.4, smoothstep(${NEAR.toFixed(1)}, 6000.0, away)) * smoothstep(1.0, 0.8, away / uFar);`)
        .replace('void main() {', 'uniform float uFar;\nvoid main() {');
      shader.uniforms.uFar = { value: 13_000 };
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFaint;').replace('#include <opaque_fragment>', 'diffuseColor.a *= vFaint;\n#include <opaque_fragment>');
    };
    for (let i = 0; i < 8; i++) {
      const mesh = (near: boolean) => {
        const m = new THREE.InstancedMesh(shape(i, near), near ? material : thin, near ? 400 : 4000);
        m.count = 0;
        m.frustumCulled = false;
        this.add(m);
        return m;
      };
      this.models.push({ near: mesh(true), far: mesh(false) });
    }

    const g = new THREE.InstancedBufferGeometry(), along: number[] = [], MOST = 40_000;
    for (let i = 0; i < PIECES; i++) along.push(i / PIECES, 0, 0, (i + 1) / PIECES, 0, 0);
    g.setAttribute('position', new THREE.Float32BufferAttribute(along, 3));
    g.setAttribute('from', (this.from = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3).setUsage(THREE.DynamicDrawUsage)));
    g.setAttribute('to', (this.to = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 3), 3).setUsage(THREE.DynamicDrawUsage)));
    g.instanceCount = 0;
    const line = new THREE.LineBasicMaterial({ color: 0x24282b, transparent: true, depthWrite: false });
    line.onBeforeCompile = (shader) => {
      shader.uniforms.uPixel = this.pixel;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec3 from, to; uniform float uPixel; varying float vFaint, vLight;')
        .replace('#include <begin_vertex>', `float t = position.x, span = distance(from, to);
          vec3 transformed = mix(from, to, t) - vec3(0.0, 0.0, span * span * ${SAG.toFixed(8)} * 4.0 * t * (1.0 - t));`)
        // A line is always a pixel wide, and a wire some centimetres: the rest is see-through. A little more than it should, or it would hardly be seen.
        .replace('#include <project_vertex>', `#include <project_vertex>
          float away = length(mvPosition.xyz);
          // Dark against the sky, and shining against the ground.
          vLight = smoothstep(0.01, -0.03, ((modelMatrix * vec4(transformed, 1.0)).z - cameraPosition.z) / away);
          vFaint = clamp(0.16 / (away * uPixel), 0.0, 0.9) * smoothstep(${WIRES.toFixed(1)}, ${(WIRES * 0.6).toFixed(1)}, away);`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFaint, vLight;').replace('#include <opaque_fragment>', 'outgoingLight += vec3(0.5, 0.52, 0.54) * vLight * uDay;\ndiffuseColor.a *= vFaint;\n#include <opaque_fragment>').replace('void main() {', 'uniform float uDay;\nvoid main() {');
      shader.uniforms.uDay = this.day;
    };
    this.wires = new THREE.LineSegments(g, line);
    this.wires.frustumCulled = false;
    this.add(this.wires);
  }

  /** `height`: of the picture (px); `day`: how light it is, 0..1. */
  update(camera: THREE.PerspectiveCamera, height: number, day: number, heightAt: HeightAt): void {
    if (!this.visible || !this.models.length) return;
    this.day.value = day;
    this.pixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / height;
    const c = camera.position, moved = Math.hypot(c.x - this.filled.x, c.y - this.filled.y), jump = moved > 3000;
    if (jump || this.frame++ % 30 === 0) this.gather(c);
    // The ground gets finer as the aircraft comes near: a few are put on it again in every frame, and at once those that have none.
    for (let i = 0, looks = 0; i < this.close.length && looks < 120; i++) {
      const k = this.close[(this.next = (this.next + 1) % this.close.length)];
      const g = heightAt(this.x[k], this.y[k]);
      looks++;
      if (g !== null) this.z[k] = g;
    }
    if (jump || this.frame % 30 === 15 || moved > 250) this.fill(c);
  }

  private gather(c: THREE.Vector3): void {
    this.close = [];
    const r = Math.ceil(SIZES[3].far / SQUARE), cx = Math.floor(c.x / SQUARE), cy = Math.floor(c.y / SQUARE);
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++)
      for (const k of this.squares.get(`${cx + i} ${cy + j}`) ?? [])
        if (Math.hypot(this.x[k] - c.x, this.y[k] - c.y) < DESIGNS[this.design[k]].far) this.close.push(k);
    // The nearest first: they get their ground before the others.
    if (this.close.some((k) => Number.isNaN(this.z[k]))) this.close.sort((a, b) => +Number.isNaN(this.z[b]) - +Number.isNaN(this.z[a]) || Math.hypot(this.x[a] - c.x, this.y[a] - c.y) - Math.hypot(this.x[b] - c.x, this.y[b] - c.y)), (this.next = -1);
  }

  private fill(c: THREE.Vector3): void {
    this.filled.copy(c);
    for (const m of this.models) m.near.count = m.far.count = 0;
    let wires = 0;
    const a = this.from.array as Float32Array, b = this.to.array as Float32Array;
    for (const k of this.close) {
      if (Number.isNaN(this.z[k])) continue;
      const d = Math.hypot(this.x[k] - c.x, this.y[k] - c.y, this.z[k] - c.z), i = this.design[k];
      if (!this.twin[k]) {
        const m = this.models[i][d < NEAR ? 'near' : 'far'];
        if (m.count < m.instanceMatrix.count) m.setMatrixAt(m.count++, this.placed.makeRotationZ(this.turn[k]).setPosition(this.x[k], this.y[k], this.z[k]));
      }
      const e = k + 1;
      if (!this.goesOn[k] || d > WIRES || Number.isNaN(this.z[e])) continue;
      // From a pylon to a pole, as many wires as both have.
      const p = HOOKS[i], q = HOOKS[this.design[e]], n = Math.min(p.length, q.length);
      for (let w = 0; w < n && wires < this.from.count; w++, wires++) {
        this.hook(a, wires, k, p[w]);
        this.hook(b, wires, e, q[w]);
      }
    }
    for (const m of this.models) m.near.instanceMatrix.needsUpdate = m.far.instanceMatrix.needsUpdate = true;
    this.wires.geometry.instanceCount = wires;
    for (const v of [this.from, this.to]) {
      v.clearUpdateRanges();
      v.addUpdateRange(0, wires * 3);
      v.needsUpdate = true;
    }
  }

  private hook(out: Float32Array, i: number, k: number, [side, up]: Hook): void {
    out[i * 3] = this.x[k] - Math.sin(this.turn[k]) * side;
    out[i * 3 + 1] = this.y[k] + Math.cos(this.turn[k]) * side;
    // Down to the frames of a substation.
    out[i * 3 + 2] = this.z[k] + (this.bare[k] ? Math.min(up, 9) : up);
  }

  /** Flying from one place to another: how far below the lowest wire of a line of pylons it went (m), or null. */
  under(a: THREE.Vector3, b: THREE.Vector3): number | null {
    for (const k of this.close) {
      const i = this.design[k], e = k + 1;
      if (!(i & 3) || !this.goesOn[k] || Number.isNaN(this.z[k]) || Number.isNaN(this.z[e]) || Math.abs(this.x[k] - b.x) > 1600 || Math.abs(this.y[k] - b.y) > 1600) continue;
      const ux = this.x[e] - this.x[k], uy = this.y[e] - this.y[k], vx = b.x - a.x, vy = b.y - a.y, det = ux * vy - uy * vx;
      if (Math.abs(det) < 1e-6) continue;
      const t = ((a.x - this.x[k]) * vy - (a.y - this.y[k]) * vx) / det, s = ((a.x - this.x[k]) * uy - (a.y - this.y[k]) * ux) / det;
      if (t < 0 || t > 1 || s < 0 || s >= 1) continue;
      const low = (j: number) => this.z[j] + Math.min(...HOOKS[this.design[j]].map((h) => h[1]));
      const wire = low(k) * (1 - t) + low(e) * t - (ux * ux + uy * uy) * SAG * 4 * t * (1 - t), z = a.z + (b.z - a.z) * s;
      if (z < wire) return wire - z;
    }
    return null;
  }

  get stats(): { supports: number; wires: number } {
    return { supports: this.models.reduce((s, m) => s + m.near.count + m.far.count, 0), wires: this.wires?.geometry.instanceCount ?? 0 };
  }
}
