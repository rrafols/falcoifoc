// Real holes in the skin. A mesh that is hit gets its own copy of the paint material, which doesn't draw what lies
// inside its holes, and one more mesh with what the hole uncovers: torn edges bent in or out, and the ribs, spars
// and frames under the skin near it. The shape of an edge is worked out the same way here and in the shader.
import * as THREE from 'three';
import { coatOf, coatShader, firstOf, WORN } from './coat';
import { SHAPES } from './shapes';
import { meetMesh } from './skin';
import { GREY, metal, SKINS, type Stuff } from './stuffs';
import type { PlaneId } from './specs';

/** Holes in one mesh; further hits make the nearest one larger. */
const MOST = 16;
/** Beyond this distance the skin is drawn whole, together with the others of its type, m. */
export const TORN_TO = 260;
const STYLE: Record<Stuff, number> = { metal: 0, fabric: 1, wood: 2 };

const GLSL = /* glsl */ `
uniform vec4 uHoleAt[${MOST}];   // middle, radius
uniform vec4 uHoleOut[${MOST}];  // way out of the skin, how deep it cuts
uniform vec4 uHoleEdge[${MOST}]; // seed, raggedness, what the skin is made of, how far the soot reaches
uniform vec3 uHoleIn[${MOST}];   // colour of the inside
uniform int uHoles;
uniform mat4 uSkinFrame;
varying vec3 vSkinAt;
float tornJag(float a, float s) {
  // Uneven, with a few narrow cracks running outwards.
  float c = 1.0 - abs(sin(2.5 * a + s * 1.3 + 0.35 * sin(2.0 * a + s))), k = 1.0 - abs(sin(5.5 * a + s * 2.9 + 0.3 * sin(3.0 * a)));
  return 0.42 * sin(2.0 * a + s) + 0.3 * sin(3.0 * a + s * 1.7) + 0.22 * sin(7.0 * a + s * 2.3) + 0.12 * sin(17.0 * a + s * 3.1) + 1.5 * c * c * c * c + 0.7 * k * k * k - 0.4;
}
float tornHash(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float tornNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(tornHash(i), tornHash(i + vec3(1,0,0)), f.x), mix(tornHash(i + vec3(0,1,0)), tornHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(tornHash(i + vec3(0,0,1)), tornHash(i + vec3(1,0,1)), f.x), mix(tornHash(i + vec3(0,1,1)), tornHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
`;
const jag = (a: number, s: number): number => {
  const { sin, abs } = Math, c = 1 - abs(sin(2.5 * a + s * 1.3 + 0.35 * sin(2 * a + s))), k = 1 - abs(sin(5.5 * a + s * 2.9 + 0.3 * sin(3 * a)));
  return 0.42 * sin(2 * a + s) + 0.3 * sin(3 * a + s * 1.7) + 0.22 * sin(7 * a + s * 2.3) + 0.12 * sin(17 * a + s * 3.1) + 1.5 * c ** 4 + 0.7 * k ** 3 - 0.4;
};

/** The paint material with holes. */
function cutMaterial(paint: THREE.MeshStandardMaterial): { material: THREE.MeshStandardMaterial; uniforms: Uniforms } {
  const vec4s = () => ({ value: Array.from({ length: MOST }, () => new THREE.Vector4()) });
  const uniforms: Uniforms = { uHoleAt: vec4s(), uHoleOut: vec4s(), uHoleEdge: vec4s(), uHoleIn: { value: Array.from({ length: MOST }, () => new THREE.Color()) }, uHoles: { value: 0 }, uSkinFrame: { value: new THREE.Matrix4() } };
  const material = paint.clone(), coat = coatOf(paint);
  if (coat) Object.assign(uniforms, { uWorn: { value: coat.uWorn.value } });
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSkinAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSkinAt = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GLSL}`)
      .replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
        float tornTo = 1e3, tornNear = 1e3, tornSoot = 0.0; int tornBy = 0; vec3 tornAway = vec3(0.0);
        for (int i = 0; i < uHoles; i++) {
          vec3 v = vSkinAt - uHoleAt[i].xyz, n = uHoleOut[i].xyz;
          float whole = length(v), r = uHoleAt[i].w;
          if (whole - r < tornNear) { tornNear = whole - r; tornBy = i; }
          float h = dot(v, n);
          if (abs(h) > uHoleOut[i].w || whole > r * 2.0 + 1.6) continue;
          vec3 q = v - n * h, u = normalize(cross(n, abs(n.x) < 0.8 ? vec3(1, 0, 0) : vec3(0, 1, 0)));
          float l = length(q), e = l - r * (1.0 + uHoleEdge[i].y * tornJag(atan(dot(q, cross(n, u)), dot(q, u)), uHoleEdge[i].x));
          tornSoot = max(tornSoot, 1.0 - e / max(uHoleEdge[i].w, 0.001));
          if (e < tornTo) tornAway = q / max(l, 1e-4);
          float k = r * 0.3, m = max(k - abs(tornTo - e), 0.0) / k;
          tornTo = min(tornTo, e) - m * m * k * 0.25;
        }
        if (tornTo < 0.0) discard;
        float tornStyle = uHoleEdge[tornBy].z, tornBare = 0.0, tornBurnt = 0.0;
        bool tornInside = !gl_FrontFacing;
        if (tornInside) {
          diffuseColor.rgb = uHoleIn[tornBy] * (0.72 + 0.4 * tornNoise(vSkinAt * 9.0));
        } else if (tornSoot > 0.0 || tornTo < 0.12) {
          float n = tornNoise(vSkinAt * 34.0), wide = tornNoise(vSkinAt * 7.0);
          tornBare = smoothstep(0.004, 0.0, tornTo - 0.045 * n * n * n * (0.3 + 1.6 * wide));
          vec3 under = tornStyle < 0.5 ? vec3(0.42, 0.44, 0.46) : tornStyle < 1.5 ? vec3(0.42, 0.34, 0.22) : vec3(0.42, 0.27, 0.13);
          diffuseColor.rgb = mix(diffuseColor.rgb, under * (0.75 + 0.5 * n), tornBare);
          tornBurnt = clamp(tornSoot, 0.0, 1.0);
          tornBurnt = clamp(tornBurnt * tornBurnt * (0.35 + 1.1 * wide), 0.0, 0.88) * (1.0 - 0.6 * tornBare);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.014, 0.012, 0.01), tornBurnt);
        }`)
      .replace('#include <metalnessmap_fragment>', /* glsl */ `#include <metalnessmap_fragment>
        if (tornInside) { roughnessFactor = 0.75; metalnessFactor = 0.0; }
        roughnessFactor = mix(mix(roughnessFactor, tornStyle < 0.5 ? 0.38 : 0.9, tornBare), 0.92, tornBurnt);
        metalnessFactor = mix(metalnessFactor, tornStyle < 0.5 ? 0.85 : 0.0, tornBare) * (1.0 - tornBurnt);`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        // The skin sinks towards the hole.
        if (!tornInside && tornTo < 0.12) normal = normalize(normal - normalize(mat3(viewMatrix) * mat3(uSkinFrame) * tornAway + 1e-5) * 0.7 * smoothstep(0.1, 0.0, tornTo));`)
      .replace('#include <opaque_fragment>', 'if (tornInside) outgoingLight *= 0.3;\n#include <opaque_fragment>');
    if (coat) coatShader(s, { ...coat, uWorn: uniforms.uWorn });
  };
  material.customProgramCacheKey = () => (coat ? 'torn-coat' : 'torn');
  return { material, uniforms };
}
interface Uniforms {
  [name: string]: THREE.IUniform;
  uHoleAt: { value: THREE.Vector4[] };
  uHoleOut: { value: THREE.Vector4[] };
  uHoleEdge: { value: THREE.Vector4[] };
  uHoleIn: { value: THREE.Color[] };
  uHoles: { value: number };
  uSkinFrame: { value: THREE.Matrix4 };
}

/** Edges and structure: everything a hole uncovers, in one material. */
const bones = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.55, metalness: 0.35 });

/** In the mesh's frame. */
interface Hole {
  at: THREE.Vector3;
  out: THREE.Vector3;
  u: THREE.Vector3;
  w: THREE.Vector3;
  radius: number;
  most: number;
  /** How deep it cuts. */
  depth: number;
  /** To the skin on the other side. */
  thick: number;
  seed: number;
  ragged: number;
  soot: number;
  stuff: Stuff;
  /** The bullet came out here. */
  exit: boolean;
  /** What lies under it: positions and colours. */
  under: { p: number[]; c: number[] };
  owner: Torn;
}
export interface Mark {
  /** Body frame of the aircraft, m. */
  at: THREE.Vector3;
  /** On the underside. */
  below: boolean;
  /** It grows. */
  readonly radius: number;
  remove(): void;
}

const inverse = new THREE.Matrix4(), back = new THREE.Matrix4(), color = new THREE.Color();
const V = () => new THREE.Vector3();
const from = V(), way = V();

/** The holes of one mesh. */
export class Torn {
  private holes: Hole[] = [];
  paint: THREE.MeshStandardMaterial;
  /** As it left the factory: gone with it (coat.ts). */
  private first: THREE.Material;
  private cut: ReturnType<typeof cutMaterial>;
  private edges = new THREE.Mesh(new THREE.BufferGeometry(), bones);
  /** Drawn with its holes: near enough. */
  near = true;

  constructor(readonly mesh: THREE.Mesh, private root: THREE.Object3D, private id: PlaneId) {
    this.paint = mesh.material as THREE.MeshStandardMaterial;
    this.first = firstOf(this.paint);
    this.cut = cutMaterial(this.paint);
    if (!bones.envMap) bones.envMap = this.paint.envMap;
    this.edges.userData.mark = true;
    mesh.userData.torn = this;
    mesh.add(this.edges);
    mesh.material = this.cut.material;
    const { uniforms } = this.cut;
    mesh.onBeforeRender = () => void uniforms.uSkinFrame.value.copy(mesh.matrixWorld);
    this.first.addEventListener('dispose', this.dispose);
  }

  /** The paint gets older. */
  wear(paint: THREE.MeshStandardMaterial, level: number): void {
    this.paint = paint;
    if (this.cut.uniforms.uWorn) this.cut.uniforms.uWorn.value = level / (WORN - 1);
    if (!this.near) this.mesh.material = paint;
  }

  /** Far away, holes can't be seen. */
  show(near: boolean): void {
    if (near === this.near) return;
    this.near = near;
    this.mesh.material = near ? this.cut.material : this.paint;
    this.edges.visible = near;
  }

  /** Whether it is still part of an aircraft. */
  on(root: THREE.Object3D): boolean {
    let o: THREE.Object3D | null = this.mesh;
    while (o && o !== root) o = o.parent;
    return o !== null;
  }

  readonly dispose = (): void => {
    this.first.removeEventListener('dispose', this.dispose);
    this.cut.material.dispose();
    this.edges.geometry.dispose();
  };

  /**
   * A hole of this radius at a point of the skin, with the way out of it (both in the world frame). One that falls on
   * another makes it larger. Returns the new one, if any.
   */
  add(at: THREE.Vector3, normal: THREE.Vector3, radius: number, most: number, soot: number, exit: boolean): Mark | null {
    inverse.copy(this.mesh.matrixWorld).invert();
    const here = at.clone().applyMatrix4(inverse), out = normal.clone().transformDirection(inverse);
    const close = (h: Hole) => (h.out.dot(out) < 0.3 ? Infinity : h.at.distanceTo(here) - h.radius);
    const next = this.holes.reduce<Hole | null>((a, h) => (close(h) < (a ? close(a) : 1) ? h : a), null);
    if (next && (close(next) < radius * 0.35 || this.holes.length >= MOST)) {
      // Torn further, towards the new hit.
      if (next.radius < next.most) {
        next.radius = Math.min(next.most, Math.hypot(next.radius, radius * 0.75));
        next.soot = Math.min(1.1, Math.max(next.soot, soot) + soot * 0.15);
        this.size(next);
        this.rebuild();
      }
      return null;
    }
    if (this.holes.length >= MOST) return null;
    const u = V().crossVectors(out, Math.abs(out.x) < 0.8 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
    const hole: Hole = {
      at: here, out, u, w: V().crossVectors(out, u), radius, most, depth: 0, thick: 0, seed: Math.random() * 6.28, ragged: 0, soot, stuff: this.stuffAt(at), exit, under: { p: [], c: [] }, owner: this,
    };
    hole.ragged = { metal: 0.36, fabric: 0.42, wood: 0.5 }[hole.stuff];
    const other = this.meet(V().copy(here).addScaledVector(out, -0.012), way.copy(out).negate().clone(), 6);
    hole.thick = other ? other.distanceTo(here) : 6;
    this.size(hole);
    this.holes.push(hole);
    this.rebuild();
    const root = this.root, up = normal.clone().transformDirection(back.copy(root.matrixWorld).invert()).z;
    return { at: root.worldToLocal(at.clone()), below: up < -0.3, get radius() { return hole.radius; }, remove: () => this.remove(hole) };
  }

  private remove(h: Hole): void {
    const i = this.holes.indexOf(h);
    if (i < 0) return;
    this.holes.splice(i, 1);
    this.rebuild();
  }

  /** The depth it needs for its size on a curved skin, without reaching the other side; and what it uncovers. */
  private size(h: Hole): void {
    h.depth = Math.max(0.02, Math.min(h.radius * 0.9, h.thick * 0.48));
    this.structure(h);
  }

  /** What the skin is made of at a point (world frame). */
  private stuffAt(at: THREE.Vector3): Stuff {
    const p = this.root.worldToLocal(at.clone()), skin = SKINS[this.id as keyof typeof SKINS] ?? metal(GREY), shape = SHAPES[this.id];
    if (this.mesh.parent?.userData.hinged) return skin.controls;
    return Math.abs(p.y) > shape.fuselage.reduce((a, f) => Math.max(a, f[1]), 0) * 1.05 ? skin.wing : p.x < (skin.back ?? -1e3) ? skin.tail : skin.nose;
  }
  private inside(h: Hole): THREE.Color {
    if (h.stuff === 'fabric') return color.set('#8d7d5c');
    if (h.stuff === 'wood') return color.set('#8a6a42');
    return color.set((SKINS[this.id as keyof typeof SKINS] ?? metal(GREY)).primer).multiplyScalar(0.7);
  }

  /** Where a line in the mesh's frame meets its skin. */
  private meet(p: THREE.Vector3, dir: THREE.Vector3, far: number): THREE.Vector3 | null {
    const hit = meetMesh(this.mesh, from.copy(p).applyMatrix4(this.mesh.matrixWorld), dir.clone().transformDirection(this.mesh.matrixWorld), far);
    return hit && hit.point.applyMatrix4(inverse);
  }
  /** The skin above or below a point beside a hole. */
  private skinAt(h: Hole, a: number, b: number): THREE.Vector3 | null {
    const lift = Math.max(0.05, h.radius * 0.6);
    return this.meet(V().copy(h.at).addScaledVector(h.u, a).addScaledVector(h.w, b).addScaledVector(h.out, lift), way.copy(h.out).negate().clone(), lift + h.radius * 0.9);
  }

  /** How far a point is from the edge of the holes on its side of the skin; the same as in the shader. */
  private toEdge(p: THREE.Vector3): number {
    let to = 1e3;
    const v = V();
    for (const h of this.holes) {
      v.subVectors(p, h.at);
      const up = v.dot(h.out);
      if (Math.abs(up) > h.depth) continue;
      v.addScaledVector(h.out, -up);
      const e = v.length() - h.radius * (1 + h.ragged * jag(Math.atan2(v.dot(h.w), v.dot(h.u)), h.seed)), k = h.radius * 0.3, m = Math.max(k - Math.abs(to - e), 0) / k;
      to = Math.min(to, e) - m * m * k * 0.25;
    }
    return to;
  }

  /** Ribs, spars, frames and stringers just under the skin round a hole, on a grid fixed to the aircraft. */
  private structure(h: Hole): void {
    const p: number[] = [], c: number[] = [], reach = h.radius * 1.5, thin = h.thick < 0.75;
    h.under = { p, c };
    const tint = this.inside(h).clone(), wood = h.stuff !== 'metal';
    // The two directions along the skin, as near as they go to forward and across.
    const fore = new THREE.Vector3(1, 0, 0).addScaledVector(h.out, -h.out.x);
    if (fore.lengthSq() < 0.05) return;
    fore.normalize();
    const side = V().crossVectors(h.out, fore), origin = this.mesh.parent!.position;
    const strip = (along: THREE.Vector3, off: THREE.Vector3, d: number, deep: number, shade: number) => {
      let before: THREE.Vector3[] | null = null;
      for (let i = 0; i <= 8; i++) {
        const t = (i / 4 - 1) * reach, q = V().copy(along).multiplyScalar(t).addScaledVector(off, d);
        const top = this.skinAt(h, q.dot(h.u), q.dot(h.w));
        // Never through the skin on the other side, nor across to another part.
        const under = top && this.meet(V().copy(top).addScaledVector(h.out, -0.01), way.copy(h.out).negate().clone(), deep + 0.05), room = top && under ? Math.min(deep, top.distanceTo(under) - 0.02) : thin ? 0 : deep;
        const now = top && room > 0.006 ? [V().copy(top).addScaledVector(h.out, -0.01), V().copy(top).addScaledVector(h.out, -0.01 - room)] : null;
        if (now && before && Math.abs(V().subVectors(now[0], before[0]).dot(h.out)) < reach * 0.3) {
          const flange = V().copy(off).multiplyScalar(0.022);
          const lip = [V().copy(before[0]).add(flange), V().copy(now[0]).add(flange)];
          quad(p, c, before[0], now[0], now[1], before[1], tint, shade * 0.6, shade * 0.18);
          quad(p, c, before[0], now[0], lip[1], lip[0], tint, shade * 0.85, shade * 0.85);
        }
        before = now;
      }
    };
    const lines = (across: THREE.Vector3, gap: number, use: (d: number) => void) => {
      const at = h.at.dot(across) + origin.dot(across);
      for (let k = Math.ceil((at - reach) / gap); k * gap < at + reach; k++) use(k * gap - at);
    };
    // Ribs run fore and aft in a wing; frames run round a fuselage.
    const web = thin ? h.thick * 1.3 : 0.07;
    if (thin) {
      lines(side, wood ? 0.24 : 0.34, (d) => strip(fore, side, d, web, 1));
      lines(fore, 0.62, (d) => strip(side, fore, d, web, 0.8));
    } else {
      lines(fore, 0.46, (d) => strip(side, fore, d, web, 1));
      lines(side, 0.2, (d) => strip(fore, side, d, 0.026, 1.1));
    }
  }

  /** The torn edges, and everything passed on to the shader. */
  private rebuild(): void {
    const { uniforms: q } = this.cut, p: number[] = [], c: number[] = [];
    inverse.copy(this.mesh.matrixWorld).invert();
    q.uHoles.value = this.holes.length;
    this.holes.forEach((h, i) => {
      q.uHoleAt.value[i].set(h.at.x, h.at.y, h.at.z, h.radius);
      q.uHoleOut.value[i].set(h.out.x, h.out.y, h.out.z, h.depth);
      q.uHoleEdge.value[i].set(h.seed, h.ragged, STYLE[h.stuff], h.soot);
      q.uHoleIn.value[i].copy(this.inside(h));
    });
    for (const h of this.holes) {
      p.push(...h.under.p);
      c.push(...h.under.c);
      this.petals(h, p, c);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
    g.computeVertexNormals();
    this.edges.geometry.dispose();
    this.edges.geometry = g;
  }

  private petals(h: Hole, p: number[], c: number[]): void {
    const cloth = h.stuff === 'fabric', wood = h.stuff === 'wood', n = Math.round((cloth ? 11 : wood ? 24 : 17) * Math.sqrt(Math.max(1, h.radius / 0.13)));
    const tint = cloth ? new THREE.Color('#9a8a68') : wood ? new THREE.Color('#a07c4c') : new THREE.Color('#a9afb3');
    // The same petals each time the hole is built.
    let s = Math.floor(h.seed * 1e5);
    const r = () => ((s = (Math.imul(s, 1103515245) + 12345) >>> 0) >>> 8) / 0xffffff;
    const rim = (a: number): THREE.Vector3 | null => {
      let l = h.radius * (1 + h.ragged * jag(a, h.seed));
      for (let i = 0; i < 5; i++) {
        const q = this.skinAt(h, Math.cos(a) * l, Math.sin(a) * l);
        if (!q) return null;
        const e = this.toEdge(q);
        if (Math.abs(e) < 0.006) return q;
        l -= e * 0.8;
        if (l > h.radius * 2 || l < h.radius * 0.3) return null;
      }
      return null;
    };
    const turns = Array.from({ length: n }, (_, i) => ((i + (r() - 0.5) * 0.85) / n) * Math.PI * 2), rims = turns.map(rim);
    for (let i = 0; i < n; i++) {
      const long = h.radius * (cloth ? 0.35 + r() * 0.6 : wood ? 0.15 + r() * 0.5 : 0.12 + r() ** 2 * 0.75), curl = r(), stray = r() < 0.18;
      const a = rims[i], b = rims[(i + 1) % n];
      if (!a || !b || a.distanceTo(b) > h.radius * 1.2) continue;
      const mid = V().addVectors(a, b).multiplyScalar(0.5), inward = V().subVectors(h.at, mid);
      inward.addScaledVector(h.out, -inward.dot(h.out)).normalize();
      // Out where the bullet left, in where it came in; cloth hangs more loosely.
      const bend = (h.exit !== stray ? 1 : -1) * Math.min(long, h.exit !== stray ? 1 : h.thick * 0.4), lean = cloth ? 0.75 : 0.45;
      const knee = V().copy(mid).addScaledVector(inward, long * lean * 0.6).addScaledVector(h.out, bend * 0.3);
      const half = V().subVectors(b, a).multiplyScalar(0.18 + r() * 0.24), tip = V().copy(knee).addScaledVector(inward, long * lean * (0.5 - curl * 0.7)).addScaledVector(h.out, bend * 0.6).addScaledVector(half, (r() - 0.5) * 1.2);
      const k0 = V().copy(knee).sub(half), k1 = V().copy(knee).add(half), dark = 0.35 + r() * 0.5;
      quad(p, c, a, b, k1, k0, tint, dark, dark * 0.8);
      p.push(k0.x, k0.y, k0.z, k1.x, k1.y, k1.z, tip.x, tip.y, tip.z);
      for (let k = 0; k < 3; k++) c.push(tint.r * dark * 0.7, tint.g * dark * 0.7, tint.b * dark * 0.7);
    }
  }
}

/** Two triangles, shaded from the first edge to the opposite one. */
function quad(p: number[], c: number[], a: THREE.Vector3, b: THREE.Vector3, d: THREE.Vector3, e: THREE.Vector3, tint: THREE.Color, near: number, far: number): void {
  for (const [v, k] of [[a, near], [b, near], [d, far], [a, near], [d, far], [e, far]] as const) {
    p.push(v.x, v.y, v.z);
    c.push(tint.r * k, tint.g * k, tint.b * k);
  }
}

/** Whether it is the painted skin of an aircraft. */
export const tears = (mesh: THREE.Mesh): boolean => !!mesh.userData.torn || !!(mesh.material as THREE.Material).userData.skinOf;
/** The holes of a mesh for which `tears` is true, starting them if it has none. */
export const tornOf = (mesh: THREE.Mesh, root: THREE.Object3D): Torn =>
  (mesh.userData.torn as Torn | undefined) ?? new Torn(mesh, root, (mesh.material as THREE.Material).userData.skinOf as PlaneId);

/** Has the shaders of the holes compiled with everything else, not at the first hit: puts a hole in nothing into the world. */
export function warmTorn(root: THREE.Object3D, world: THREE.Object3D): void {
  const paints: THREE.MeshStandardMaterial[] = [];
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m?.userData?.skinOf) paints.push(m);
  });
  const paint = paints[0];
  if (!paint) return;
  const g = new THREE.BufferGeometry(), zero = () => new THREE.Float32BufferAttribute(new Float32Array(9), 3);
  g.setAttribute('position', zero()).setAttribute('normal', zero()).setAttribute('color', zero()).setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(6), 2));
  const { material } = cutMaterial(paint);
  bones.envMap ??= paint.envMap;
  paint.addEventListener('dispose', () => {
    material.dispose();
    g.dispose();
  });
  for (const m of [material, bones]) {
    const o = new THREE.Mesh(g, m);
    o.frustumCulled = false;
    o.userData.mark = true;
    world.add(o);
  }
}
