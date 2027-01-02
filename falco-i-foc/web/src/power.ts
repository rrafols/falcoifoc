// The power lines there are today (public/power/, made by scripts/build-power.mjs; shapes in shared/powerlines.ts): pylons, poles and
// the wires between them. Aircraft can hit them (ArcadeWorld.touchWires), and a wire that is hit is gone until the next battle.
import * as THREE from 'three';
import { DESIGNS, HOOKS, type Lines, pylon, readLines, SAG, width } from '../../../shared/powerlines';
import { lite } from './device';
import { barsApart } from './segment';

type HeightAt = (x: number, y: number) => number | null;
/** Places with a file. In the Ebro delta the map has none. */
const PLACES = ['barcelona', 'nuria', 'pedraforca', 'montserrat', 'costabrava', 'tarragona', 'girona', 'mallorca'];
/** Wires are drawn up to here (m), and pylons with all their bars; beyond, an outline. */
const WIRES = lite ? 2500 : 5000, NEAR = lite ? 350 : 900, PIECES = 12, MOST = lite ? 12_000 : 40_000;
/** Spans are looked for by squares of this side (m). Computer pilots stay above all there is this near to a line. */
const CELL = 200, ROOM = 80;
/** Orange and white balls on the topmost wire of the larger lines, as where aircraft fly low: how far apart, and up to where they are drawn (m). */
const APART = 65, BALLS = lite ? 1200 : 2200, MOST_BALLS = 1500;
/** Of the aircraft, as far from its axis as this there is something to hit (m). */
const WING = 0.35;

/** What an aircraft has run into. */
export interface Snag {
  /** A wire, a concrete pole, or a steel pylon. */
  what: 'wire' | 'pole' | 'pylon';
  at: THREE.Vector3;
  /** With a wing or with the fuselage, and where along it: m to the left, or forward. */
  wing: boolean;
  where: number;
  /** Of 132 kV or more. */
  thick: boolean;
}
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), mid = new THREE.Vector3(), ORANGE = new THREE.Color('#ff5a0a'), WHITE = new THREE.Color('#f2f2ee'), UP = new THREE.Vector3(0, 0, 1), dir = UP.clone();

export class Power extends THREE.Group {
  private lines: Lines | null = null;
  /** Height of the foot of each support; NaN until the ground is known. */
  private z = new Float32Array(0);
  /** By span (the support it starts from): its wires that are gone, a bit each. */
  private gone = new Uint8Array(0);
  /** Spans by square. */
  private cells = new Map<number, number[]>();
  private models: { near: THREE.InstancedMesh; far: THREE.InstancedMesh }[] = [];
  private wires!: THREE.LineSegments<THREE.InstancedBufferGeometry, THREE.LineBasicMaterial>;
  private from!: THREE.InstancedBufferAttribute;
  private to!: THREE.InstancedBufferAttribute;
  private balls!: THREE.InstancedMesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  private pixel = { value: 0.001 };
  private filled = new THREE.Vector3(1e9, 0, 0);
  private frame = 0;
  private next = 0;
  private unknown = 0;
  private placed = new THREE.Matrix4();
  private disposed = false;

  constructor(place: string, origin: [number, number]) {
    super();
    if (PLACES.includes(place)) void this.load(place, origin).catch((err) => console.warn('power lines unavailable', err));
  }

  private async load(place: string, origin: [number, number]): Promise<void> {
    const res = await fetch(`${import.meta.env.BASE_URL}power/${place}.bin`);
    if (!res.ok || res.headers.get('content-type')?.includes('html')) throw new Error(`${res.status}`);
    const lines = readLines(await res.arrayBuffer(), origin);
    if (this.disposed) return;
    const { x, y, goesOn } = (this.lines = lines);
    this.unknown = x.length;
    this.z = new Float32Array(x.length).fill(NaN);
    this.gone = new Uint8Array(x.length);
    for (let k = 0; k < x.length; k++) {
      if (!goesOn[k]) continue;
      const long = Math.hypot(x[k + 1] - x[k], y[k + 1] - y[k]), steps = Math.ceil(long / 60) || 1;
      for (let i = 0; i <= steps; i++) {
        const px = x[k] + ((x[k + 1] - x[k]) * i) / steps, py = y[k] + ((y[k + 1] - y[k]) * i) / steps;
        for (const dx of [-ROOM, 0, ROOM]) for (const dy of [-ROOM, 0, ROOM]) {
          const key = this.cell(px + dx, py + dy), there = this.cells.get(key);
          if (!there) this.cells.set(key, [k]);
          else if (!there.includes(k)) there.push(k);
        }
      }
    }
    this.build();
  }
  private cell(x: number, y: number): number {
    return Math.floor(x / CELL) * 4096 + Math.floor(y / CELL);
  }

  private build(): void {
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 });
    // From afar the bars are thinner than a pixel: as much fainter.
    const thin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1, transparent: true });
    thin.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFaint;')
        .replace('#include <project_vertex>', `#include <project_vertex>\nvFaint = mix(0.85, 0.4, smoothstep(${NEAR.toFixed(1)}, 6000.0, length(mvPosition.xyz)));`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFaint;').replace('#include <opaque_fragment>', 'diffuseColor.a *= vFaint;\n#include <opaque_fragment>');
    };
    const used = new Set(this.lines!.design), count = this.lines!.x.length;
    for (let i = 0; i < DESIGNS.length; i++) {
      const mesh = (near: boolean) => {
        const m = used.has(i) ? pylon(i, near) : null, g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(m?.at ?? [], 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(m?.paint ?? [], 3));
        g.computeVertexNormals();
        const all = new THREE.InstancedMesh(g, near ? material : thin, m ? count : 1);
        all.count = 0;
        all.frustumCulled = false;
        this.add(all);
        return all;
      };
      this.models.push({ near: mesh(true), far: mesh(false) });
    }

    const paint = new THREE.MeshStandardMaterial({ roughness: 0.6 });
    // Never smaller than a few pixels: they are there to be seen.
    paint.onBeforeCompile = (shader) => {
      shader.uniforms.uPixel = this.pixel;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uPixel;')
        .replace('#include <begin_vertex>', `vec3 transformed = position * max(1.0, 3.2 * uPixel * distance(instanceMatrix[3].xyz, cameraPosition)) * smoothstep(${BALLS.toFixed(1)}, ${(BALLS * 0.7).toFixed(1)}, distance(instanceMatrix[3].xyz, cameraPosition));`);
      // By night they are lamps.
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * 1.6 * (1.0 - DAYLIGHT);\n#include <opaque_fragment>');
    };
    this.balls = new THREE.InstancedMesh(new THREE.SphereGeometry(0.45, 10, 7), paint, MOST_BALLS);
    this.balls.setColorAt(0, ORANGE);
    this.balls.count = 0;
    this.balls.frustumCulled = false;
    this.add(this.balls);

    const g = new THREE.InstancedBufferGeometry(), along: number[] = [];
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
        // A line is always a pixel wide, and a wire some centimetres: the rest is see-through. More than it should be seen from nearby: one can crash into it.
        .replace('#include <project_vertex>', `#include <project_vertex>
          float away = length(mvPosition.xyz);
          // Dark against the sky, and shining against the ground.
          vLight = smoothstep(0.01, -0.03, ((modelMatrix * vec4(transformed, 1.0)).z - cameraPosition.z) / away);
          vFaint = clamp(0.3 / (away * uPixel), 0.0, 0.95) * smoothstep(${WIRES.toFixed(1)}, ${(WIRES * 0.6).toFixed(1)}, away);`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFaint, vLight;')
        .replace('#include <opaque_fragment>', 'outgoingLight = (outgoingLight + vec3(0.5, 0.52, 0.54) * vLight) * mix(0.12, 1.0, DAYLIGHT);\ndiffuseColor.a *= vFaint;\n#include <opaque_fragment>');
    };
    this.wires = new THREE.LineSegments(g, line);
    this.wires.frustumCulled = false;
    this.add(this.wires);
  }

  /** `height`: of the picture (px). */
  update(camera: THREE.PerspectiveCamera, height: number, heightAt: HeightAt): void {
    const l = this.lines, n = this.z.length;
    if (!l || !this.models.length || !n) return;
    this.pixel.value = (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / height;
    // The ground gets finer as the aircraft comes near: a few are put on it again in every frame, and more while some have none.
    for (let i = this.unknown ? 400 : 60; i > 0; i--) {
      const k = (this.next = (this.next + 1) % n);
      if (!k) this.unknown = this.z.reduce((s, v) => s + +Number.isNaN(v), 0);
      const g = heightAt(l.x[k], l.y[k]);
      if (g !== null) this.z[k] = g;
    }
    if (this.frame++ % 30 === 0 || camera.position.distanceToSquared(this.filled) > 250 ** 2) this.fill(camera.position);
  }

  private fill(eye: THREE.Vector3): void {
    const l = this.lines!;
    this.filled.copy(eye);
    for (const m of this.models) m.near.count = m.far.count = 0;
    let wires = 0, balls = 0;
    const from = this.from.array as Float32Array, to = this.to.array as Float32Array;
    for (let k = 0; k < l.x.length; k++) {
      if (Number.isNaN(this.z[k])) continue;
      const d = Math.hypot(l.x[k] - eye.x, l.y[k] - eye.y, this.z[k] - eye.z), i = l.design[k];
      if (!l.twin[k] && d < DESIGNS[i].far) {
        const m = this.models[i][d < NEAR ? 'near' : 'far'];
        m.setMatrixAt(m.count++, this.placed.makeRotationZ(l.turn[k]).setPosition(l.x[k], l.y[k], this.z[k]));
      }
      if (!l.goesOn[k] || d > WIRES || Number.isNaN(this.z[k + 1])) continue;
      for (let w = this.wiresOf(k) - 1; w >= 0 && wires < MOST; w--) {
        if (this.gone[k] & (1 << w)) continue;
        this.hook(a, k, w).toArray(from, wires * 3);
        this.hook(b, k + 1, w).toArray(to, wires++ * 3);
        // From a pylon to the next, on the earth wire.
        if (w || d > BALLS + 300 || !(l.design[k] & l.design[k + 1] & 3)) continue;
        const long = a.distanceTo(b), n = Math.round(long / APART);
        for (let i = 1; i < n && balls < MOST_BALLS; i++) {
          const t = i / n;
          this.balls.setColorAt(balls, i % 2 ? ORANGE : WHITE);
          this.balls.setMatrixAt(balls++, this.placed.makeTranslation(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t - long * long * SAG * 4 * t * (1 - t)));
        }
      }
    }
    for (const { near, far } of this.models) near.instanceMatrix.needsUpdate = far.instanceMatrix.needsUpdate = true;
    this.balls.count = balls;
    this.balls.instanceMatrix.needsUpdate = this.balls.instanceColor!.needsUpdate = true;
    this.wires.geometry.instanceCount = wires;
    for (const v of [this.from, this.to]) {
      v.clearUpdateRanges();
      v.addUpdateRange(0, wires * 3);
      v.needsUpdate = true;
    }
  }
  /** From a pylon to a pole, as many wires as both have. */
  private wiresOf(k: number): number {
    const { design } = this.lines!;
    return Math.min(HOOKS[design[k]].length, HOOKS[design[k + 1]].length);
  }
  /** Where a wire hangs from a support; down to the frames of a substation. */
  private hook(out: THREE.Vector3, k: number, w: number): THREE.Vector3 {
    const l = this.lines!, [side, up] = HOOKS[l.design[k]][w];
    return out.set(l.x[k] - Math.sin(l.turn[k]) * side, l.y[k] + Math.cos(l.turn[k]) * side, this.z[k] + (l.bare[k] ? Math.min(up, 9) : up));
  }

  // ---- What can be hit ----

  /** Height of the top of the lines near a point, or -Infinity. */
  topAt(x: number, y: number): number {
    const l = this.lines, near = l && this.cells.get(this.cell(x, y));
    let top = -Infinity;
    if (near) for (const k of near) {
      const ux = l.x[k + 1] - l.x[k], uy = l.y[k + 1] - l.y[k], t = THREE.MathUtils.clamp(((x - l.x[k]) * ux + (y - l.y[k]) * uy) / (ux * ux + uy * uy || 1), 0, 1);
      if (Math.hypot(l.x[k] + ux * t - x, l.y[k] + uy * t - y) > ROOM) continue;
      const z = (this.z[k] + DESIGNS[l.design[k]].high) * (1 - t) + (this.z[k + 1] + DESIGNS[l.design[k + 1]].high) * t;
      if (z > top) top = z; // never if the ground isn't known
    }
    return top;
  }

  /** Whether someone who flies straight on will be among the wires of a line, or a few metres from them, in `time` seconds or less. */
  ahead(pos: THREE.Vector3, vel: THREE.Vector3, time: number): boolean {
    const l = this.lines, vx = vel.x * time, vy = vel.y * time, steps = Math.ceil(Math.hypot(vx, vy) / 100);
    if (!l) return false;
    for (let i = 0; i <= steps; i++) for (const k of this.cells.get(this.cell(pos.x + (vx * i) / steps, pos.y + (vy * i) / steps)) ?? []) {
      const ux = l.x[k + 1] - l.x[k], uy = l.y[k + 1] - l.y[k], rx = pos.x - l.x[k], ry = pos.y - l.y[k], det = ux * vy - uy * vx;
      if (Math.abs(det) < 1e-6) continue;
      const t = (rx * vy - ry * vx) / det, s = (rx * uy - ry * ux) / det;
      if (t < 0 || t > 1 || s < 0 || s > 1) continue;
      const low = (j: number) => this.z[j] + (l.bare[j] ? 5 : Math.min(...HOOKS[l.design[j]].map(([, up]) => up))), high = (j: number) => this.z[j] + DESIGNS[l.design[j]].high;
      const z = pos.z + vel.z * time * s, sag = (ux * ux + uy * uy) * SAG * 4 * t * (1 - t);
      if (z > low(k) * (1 - t) + low(k + 1) * t - sag - 5 && z < high(k) * (1 - t) + high(k + 1) * t + 4) return true;
    }
    return false;
  }
  /** What an aircraft has run into in its last `dt` seconds. A wire breaks. */
  strike(p: { pos: THREE.Vector3; vel: THREE.Vector3; fwd: THREE.Vector3; left: THREE.Vector3; spec: { span: number; length: number } }, dt: number): Snag | null {
    const near = this.lines && this.cells.get(this.cell(p.pos.x, p.pos.y));
    if (!near) return null;
    const room = Math.max(p.spec.span, p.spec.length) / 2 + 1, moved = p.vel.length() * dt, looks = Math.ceil(moved / 0.5) || 1;
    if (p.pos.z - room - moved > this.topAt(p.pos.x, p.pos.y) + 15) return null;
    for (let i = looks - 1; i >= 0; i--) {
      c.copy(p.pos).addScaledVector(p.vel, (-dt * i) / looks);
      for (const k of near) {
        const hit = this.support(p, k, room) ?? this.support(p, k + 1, room) ?? this.wire(p, k, room);
        if (hit) return hit;
      }
    }
    return null;
  }
  /** A wing or the fuselage, with its middle at `c`, against a bar `half` m to each side of `mid`. */
  private touches(p: Parameters<Power['strike']>[0], half: number, thick: (t: number) => number, what: Snag['what'], big: boolean): Snag | null {
    const near = { s: 0, t: 0 };
    for (const wing of [true, false]) {
      const axis = wing ? p.left : p.fwd, apart = barsApart(c, axis, (wing ? p.spec.span : p.spec.length) / 2, mid, dir, half, near);
      if (apart < thick(near.t) + (wing ? WING : p.spec.length * 0.06)) return { what, at: c.clone().addScaledVector(axis, near.s), wing, where: near.s, thick: big };
    }
    return null;
  }
  private support(p: Parameters<Power['strike']>[0], k: number, room: number): Snag | null {
    const l = this.lines!, d = DESIGNS[l.design[k]], big = (l.design[k] & 3) > 0, z = this.z[k], wide = Math.max(...d.arms.map(([, left, right]) => Math.max(left, right)));
    if (l.bare[k] || !(c.z - room < z + d.high) || Math.hypot(c.x - l.x[k], c.y - l.y[k]) > wide + room) return null;
    const what = big ? 'pylon' : 'pole';
    mid.set(l.x[k], l.y[k], z + d.high / 2);
    const body = this.touches(p, d.high / 2, (t) => width(d, t + d.high / 2), what, big);
    if (body) return body;
    for (const [up, left, right] of d.arms) {
      const at = (left - right) / 2, sin = Math.sin(l.turn[k]), cos = Math.cos(l.turn[k]);
      mid.set(l.x[k] - sin * at, l.y[k] + cos * at, z + up);
      dir.set(-sin, cos, 0);
      const arm = this.touches(p, (left + right) / 2, () => 0.2, what, big);
      dir.copy(UP);
      if (arm) return arm;
    }
    return null;
  }
  private wire(p: Parameters<Power['strike']>[0], k: number, room: number): Snag | null {
    const l = this.lines!;
    if (!l.goesOn[k]) return null;
    for (let w = this.wiresOf(k) - 1; w >= 0; w--) {
      if (this.gone[k] & (1 << w)) continue;
      this.hook(a, k, w);
      this.hook(b, k + 1, w);
      const ux = b.x - a.x, uy = b.y - a.y, flat = Math.hypot(ux, uy), t = ((c.x - a.x) * ux + (c.y - a.y) * uy) / (flat * flat || 1);
      if (!(Math.abs(((c.x - a.x) * uy - (c.y - a.y) * ux) / (flat || 1)) < room) || t * flat < -room || (t - 1) * flat > room) continue;
      // Near the aircraft the wire is as good as straight: a piece of it as long as the aircraft can reach.
      const long = a.distanceTo(b), half = Math.min(room, long / 2), m = THREE.MathUtils.clamp(t, half / long, 1 - half / long), deep = long * long * SAG * 4;
      mid.lerpVectors(a, b, m).z -= deep * m * (1 - m);
      dir.subVectors(b, a).z -= deep * (1 - 2 * m);
      dir.normalize();
      const hit = Math.abs(mid.z - c.z) < room * 2 + Math.abs(dir.z) * half ? this.touches(p, half, () => 0.05, 'wire', (l.design[k] & 3) > 0) : null;
      dir.copy(UP);
      if (!hit) continue;
      this.gone[k] |= 1 << w;
      this.frame = 0;
      return hit;
    }
    return null;
  }
  /** Every wire in its place again. */
  mend(): void {
    this.gone.fill(0);
    this.frame = 0;
  }

  get stats(): { supports: number; wires: number; cut: number; unknown: number } {
    return { supports: this.z.length, wires: this.wires?.geometry.instanceCount ?? 0, cut: this.gone.reduce((s, v) => s + +(v > 0), 0), unknown: this.unknown };
  }
  dispose(): void {
    this.disposed = true;
    for (const { near, far } of this.models) for (const m of [near, far]) {
      m.geometry.dispose();
      m.dispose();
    }
    if (!this.models.length) return;
    (this.models[0].near.material as THREE.Material).dispose();
    (this.models[0].far.material as THREE.Material).dispose();
    this.balls.geometry.dispose();
    this.balls.material.dispose();
    this.balls.dispose();
    this.wires.geometry.dispose();
    this.wires.material.dispose();
  }
}
