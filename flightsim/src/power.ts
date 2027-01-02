// Power lines: pylons and poles where OpenStreetMap has them, and the wires between them (power.bin, from scripts/build-power.mjs).
// The map says where each stands and the voltage of the line, seldom its height or its shape: those are usual ones for that voltage.
import * as THREE from 'three';
import { Mould, type P3 } from '../../shared/mould';

type HeightAt = (x: number, y: number) => number | null;
/** Where a wire hangs: m to the left of the line, and above the foot. */
type Hook = readonly [side: number, up: number];

interface Design {
  high: number;
  /** Half the width at the foot, the waist and the top; the waist's height. */
  foot: number; waist: number; top: number; waistAt: number;
  /** Arms: height, and how far they reach to the left and right. */
  arms: readonly (readonly [up: number, left: number, right: number])[];
  /** Length of the insulators. */
  drop: number;
  /** Seen from up to here (m). */
  far: number;
}
/** By kind: poles, and pylons of 132, 220 and 400 kV. */
const SIZES = [
  { high: 11, foot: 0.16, waist: 0.14, top: 0.1, waistAt: 6, drop: 0.25, far: 3500, arm: 1.3, arms: [10.4] },
  { high: 27, foot: 1.7, waist: 0.65, top: 0.4, waistAt: 15, drop: 1.4, far: 8000, arm: 3.1, arms: [17, 20, 23] },
  { high: 37, foot: 2.7, waist: 0.9, top: 0.5, waistAt: 21, drop: 2.4, far: 10_000, arm: 4.8, arms: [23, 27.5, 32] },
  { high: 48, foot: 3.9, waist: 1.25, top: 0.6, waistAt: 26, drop: 3.8, far: 13_000, arm: 7.6, arms: [29, 35.5, 42] },
];
/** kind, +4 with two circuits: with one, the arms take turns. */
const DESIGNS: Design[] = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
  const s = SIZES[i & 3], two = i >= 4;
  return { ...s, arms: s.arms.map((up, k) => (i & 3 ? [up, two || k !== 1 ? s.arm * (k === 1 ? 1.15 : 1) : 0, two || k === 1 ? s.arm * (k === 1 ? 1.15 : 1) : 0] : [up, s.arm, s.arm])) };
});
const HOOKS: Hook[][] = DESIGNS.map((d, i) => {
  if (!(i & 3)) return [[1.2, 10.7], [0, 11.2], [-1.2, 10.7]];
  const out: Hook[] = [[0, d.high]]; // the earth wire, on top
  for (const [up, left, right] of d.arms) {
    if (left) out.push([left, up - d.drop]);
    if (right) out.push([-right, up - d.drop]);
  }
  return out;
});
/** Wires are drawn up to here (m). Every piece of a line this long is a span that sags: they weigh the same everywhere. */
const WIRES = 5000, SAG = 1 / (8 * 1500), PIECES = 12;
/** Pylons have all their bars up to here; beyond, an outline. */
const NEAR = 900;
const SQUARE = 4000;
const STEEL = 0x8b9196, CONCRETE = 0xa9a49a, GLASS = 0x4a5a58;

const width = (d: Design, z: number) => z < d.waistAt ? d.foot + ((d.waist - d.foot) * z) / d.waistAt : d.waist + ((d.top - d.waist) * (z - d.waistAt)) / (d.high - d.waistAt);

/** Its foot at the origin; the line goes along +x, and its left is +y. */
function pylon(i: number, near: boolean): THREE.BufferGeometry {
  const d = DESIGNS[i], m = new Mould();
  if (!(i & 3)) {
    m.tower(0, 0, [[-3, 0.17], [d.high, 0.1]], near ? 8 : 4, CONCRETE);
    m.box(0, 0, 10.3, 10.45, 0.06, 1.35, 0, STEEL);
    if (near) for (const [side, up] of HOOKS[i]) m.tower(0, side, [[up - 0.3, 0.05], [up - 0.15, 0.1], [up, 0.05]], 6, GLASS);
  } else {
    const thick = (i & 3) * 0.035 + 0.05, corner = (k: number, z: number): P3 => { const w = width(d, z); return [k === 0 || k === 3 ? -w : w, k < 2 ? -w : w, z]; };
    // Panels about as high as they are wide, closer together towards the top.
    const levels = [-4, 0];
    while (levels.at(-1)! < d.high - 1) levels.push(Math.min(d.high, levels.at(-1)! + Math.max(1.5, width(d, levels.at(-1)!) * 1.9)));
    for (let k = 0; k < 4; k++) {
      if (!near) m.rod(corner(k, -4), corner(k, d.waistAt), thick * 1.6, STEEL, 3), m.rod(corner(k, d.waistAt), corner(k, d.high), thick * 1.6, STEEL, 3);
      else for (let l = 1; l < levels.length; l++) {
        const a = levels[l - 1], b = levels[l], e = (k + 1) % 4;
        m.rod(corner(k, a), corner(k, b), thick, STEEL);
        if (l === 1) continue;
        m.rod(corner(k, a), corner(e, b), thick * 0.55, STEEL, 3);
        m.rod(corner(e, a), corner(k, b), thick * 0.55, STEEL, 3);
      }
    }
    for (const [up, left, right] of d.arms) for (const reach of [left, -right]) {
      if (!reach) continue;
      const w = width(d, up), s = Math.sign(reach), tip: P3 = [0, reach, up], rise = d.drop * 0.6 + 0.6;
      for (const x of [-w, w]) {
        m.rod([x, s * w, up], tip, thick * 0.8, STEEL, 3);
        m.rod([x, s * w, up + rise], tip, thick * 0.8, STEEL, 3);
        if (near) for (const t of [0.3, 0.62]) {
          const at = (z: number, u: number): P3 => [x * (1 - u), s * w + (reach - s * w) * u, z * (1 - u) + up * u];
          m.rod(at(up, t), at(up + rise, t), thick * 0.5, STEEL, 3);
          m.rod(at(up + rise, t), at(up, t + 0.3), thick * 0.5, STEEL, 3);
        }
      }
      m.rod(tip, [0, reach, up - d.drop], near ? 0.1 : 0.14, GLASS, near ? 6 : 3);
    }
  }
  const g = new THREE.BufferGeometry();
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
    const data = new DataView(await res.arrayBuffer()), count = (data.byteLength / 4) | 0;
    const x = new Float32Array(count), y = new Float32Array(count), turn = new Float32Array(count), design = new Uint8Array(count), goesOn = new Uint8Array(count), twin = new Uint8Array(count), bare = new Uint8Array(count);
    const first = new Map<string, number>();
    let n = 0;
    for (let o = 0; o < data.byteLength; ) {
      const head = data.getInt32(o, true), corners = head >> 3, start = n;
      let e = data.getInt32(o + 4, true) / 10 - this.origin[0], m = data.getInt32(o + 8, true) / 10 - this.origin[1];
      o += 12;
      for (let i = 0; i < corners; i++, n++) {
        if (i) {
          e += data.getInt16(o, true) / 4;
          m += data.getInt16(o + 2, true) / 4;
          o += 4;
        }
        x[n] = e;
        y[n] = m;
        design[n] = head & 3 ? head & 7 : 0;
        goesOn[n] = +(i < corners - 1);
      }
      for (let i = 0; i < corners; i++) {
        const mark = data.getUint8(o + i), k = start + i;
        if (!mark) bare[k] = twin[k] = 1;
        // Poles carry the smaller lines.
        else if (mark === 2 && (design[k] & 3) < 2) design[k] = 0;
      }
      o += Math.ceil(corners / 4) * 4;
      for (let i = start; i < n; i++) {
        // Half way between where it comes from and where it goes.
        let a = 0, b = 0;
        for (const [p, q] of [[i - 1, i], [i, i + 1]]) {
          if (p < start || q >= n) continue;
          const l = Math.hypot(x[q] - x[p], y[q] - y[p]) || 1;
          a += (x[q] - x[p]) / l;
          b += (y[q] - y[p]) / l;
        }
        turn[i] = Math.atan2(b, a);
        // Where lines meet there is one support, the largest.
        const square = `${Math.floor(x[i] / SQUARE)} ${Math.floor(y[i] / SQUARE)}`;
        this.squares.set(square, [...(this.squares.get(square) ?? []), i]);
        if (bare[i]) continue;
        const key = `${Math.round(x[i])} ${Math.round(y[i])}`, other = first.get(key);
        if (other === undefined) first.set(key, i);
        else {
          const [small, large] = (design[i] & 3) > (design[other] & 3) ? [other, i] : [i, other];
          twin[small] = 1;
          design[small] = design[large];
          first.set(key, large);
        }
      }
    }
    Object.assign(this, { x, y, turn, design, goesOn, twin, bare, z: new Float32Array(n).fill(NaN) });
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
        const m = new THREE.InstancedMesh(pylon(i, near), near ? material : thin, near ? 400 : 4000);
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
