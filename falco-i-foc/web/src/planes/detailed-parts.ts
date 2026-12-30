// The pieces a measured aircraft is put together from: painted skin, and everything else in one small palette of colours,
// so that a piece takes two or three draws whatever is on it.
import * as THREE from 'three';
import { Mesh } from './detailed-geometry';
import type { Finish } from './details/format';
import type { Livery, View } from './livery';

/** Colour, roughness and metalness. */
const COLOURS = {
  dark: ['#111213', 0.8, 0], black: ['#17181a', 0.5, 0.1], metal: ['#5c6166', 0.42, 0.75], steel: ['#b9bec2', 0.28, 1], alloy: ['#8d9296', 0.5, 0.8],
  burnt: ['#54443a', 0.6, 0.65], leather: ['#4a2f1c', 0.7, 0], yellow: ['#e0a81c', 0.5, 0], cabin: ['#59644f', 0.8, 0.1], rubber: ['#1d1d1e', 0.9, 0],
  wood: ['#6d4527', 0.45, 0], cloth: ['#6b6247', 0.95, 0], strap: ['#b8ab86', 0.9, 0], skin: ['#b98468', 0.65, 0], dial: ['#070808', 0.2, 0], white: ['#dcd9cc', 0.6, 0],
  red: ['#c21f1a', 0.35, 0], green: ['#1d8a4a', 0.35, 0], engine: ['#6a6e70', 0.55, 0.5], frame: ['#4d5257', 0.5, 0.5],
} as const;
export type Colour = keyof typeof COLOURS | `#${string}`;
const SLOTS = 64;

/** The colours an aircraft uses. The colour itself goes in the vertices; a texture of one row says how it shines. */
export class Palette {
  private slots = new Map<string, number>();
  private surface = new Uint8Array(SLOTS * 4).fill(255);
  private rgb: number[][] = [];

  /** Texture coordinate and colour (linear, 0..65535). */
  look(name: Colour): [u: number, rgb: number[]] {
    let i = this.slots.get(name);
    if (i === undefined) {
      i = Math.min(SLOTS - 1, this.slots.size);
      this.slots.set(name, i);
      const [hex, rough, metal] = name in COLOURS ? COLOURS[name as keyof typeof COLOURS] : [name, 0.45, 0.1] as const;
      this.rgb[i] = new THREE.Color(hex).toArray().map((c) => Math.round(c * 65535));
      this.surface.set([255, rough * 255, metal * 255, 255], i * 4);
    }
    return [(i + 0.5) / SLOTS, this.rgb[i]];
  }
  material(reflections: THREE.Texture | null): THREE.MeshStandardMaterial {
    const t = new THREE.DataTexture(this.surface, SLOTS, 1);
    t.needsUpdate = true;
    // Without a `map`, bullets know that this isn't the skin (skin.ts).
    return new THREE.MeshStandardMaterial({ vertexColors: true, roughnessMap: t, metalnessMap: t, roughness: 1, metalness: 1, envMap: reflections });
  }
}

/** `dome`: glass one looks at rather than through (noses, turrets). */
export type DetailMaterial = 'paint' | 'solid' | 'glass' | 'dome' | 'glow';

/** The x a point at x, z takes its paint from. */
export type PaintFrom = (x: number, z: number) => number;

/** `plan`: always seen from above or below; `side`: always from the side; `body`: whichever faces it more; `plain`: without markings.
 *  `above`, `plainAbove`: the same, but never in the colours of the underside. */
export type PaintView = 'plan' | 'body' | 'above' | 'side' | 'plain' | 'plainAbove';

/** The sheets have fewer texels per metre behind some x: triangles that cross it are cut there, or the paint would be pulled along them. */
function split(m: Mesh, x: number): Mesh {
  const { p, idx } = m, side = (i: number) => (p[i * 3] > x + 1e-4 ? 1 : p[i * 3] < x - 1e-4 ? -1 : 0);
  let crosses = false;
  for (let t = 0; t < idx.length && !crosses; t += 3) {
    const [a, b, c] = [side(idx[t]), side(idx[t + 1]), side(idx[t + 2])];
    crosses = Math.min(a, b, c) < 0 && Math.max(a, b, c) > 0;
  }
  if (!crosses) return m;
  const out = new Mesh(), cuts = new Map<string, number>();
  out.p.push(...p), out.n.push(...m.n);
  const cut = (a: number, b: number): number => {
    const key = a < b ? `${a} ${b}` : `${b} ${a}`;
    let v = cuts.get(key);
    if (v === undefined) {
      const k = (x - p[a * 3]) / (p[b * 3] - p[a * 3]), at = (q: number[], j: number) => q[a * 3 + j] + (q[b * 3 + j] - q[a * 3 + j]) * k;
      cuts.set(key, (v = out.v([x, at(p, 1), at(p, 2)], [at(m.n, 0), at(m.n, 1), at(m.n, 2)])));
    }
    return v;
  };
  for (let t = 0; t < idx.length; t += 3) {
    const tri = [idx[t], idx[t + 1], idx[t + 2]], s = tri.map(side);
    if (Math.min(...s) >= 0 || Math.max(...s) <= 0) {
      out.idx.push(...tri);
      continue;
    }
    for (const half of [1, -1]) {
      const poly: number[] = [];
      for (let k = 0; k < 3; k++) {
        const j = (k + 1) % 3;
        if (s[k] !== -half) poly.push(tri[k]);
        if (s[k] * s[j] < 0) poly.push(cut(tri[k], tri[j]));
      }
      for (let k = 2; k < poly.length; k++) out.idx.push(poly[0], poly[k - 1], poly[k]);
    }
  }
  return out;
}

/** Parts that move together. */
export class Piece {
  private meshes: Record<DetailMaterial, Mesh> = { paint: new Mesh(), solid: new Mesh(), glass: new Mesh(), dome: new Mesh(), glow: new Mesh() };
  private uv: Record<'paint' | 'solid', number[]> = { paint: [], solid: [] };
  private colours: number[] = [];
  /** The line it turns about, through the pivot. */
  axis = new THREE.Vector3(0, 1, 0);

  /** `knot`: where the sheets change scale (paint-map.ts). */
  constructor(private livery: Livery, private palette: Palette, private knot: number, readonly pivot = new THREE.Vector3()) {}

  /** Painted skin. `from`: where on the sheets a point takes its paint, if not where it is. */
  paint(m: Mesh, view: PaintView = 'body', from?: PaintFrom): this {
    const to = this.meshes.paint, uv = this.uv.paint, made = new Map<number, number>();
    const VIEWS: View[] = ['top', 'bottom', 'side', 'plainTop', 'plainBottom'], plain = view === 'plain' || view === 'plainAbove', turns = view === 'body' || view === 'above';
    const { idx, p, n } = plain || view === 'side' ? m : split(m, this.knot);
    for (let t = 0; t < idx.length; t += 3) {
      const [a, b, c] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3];
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], wx = p[c] - p[a], wy = p[c + 1] - p[a + 1], wz = p[c + 2] - p[a + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, up = nz >= 0 || view === 'above' || view === 'plainAbove' ? 0 : 1;
      const w = plain ? 3 + up : view === 'side' || (turns && (Math.abs(ny) > Math.abs(nz) * 0.8 || Math.abs(nx) > Math.abs(nz) * 4)) ? 2 : up;
      for (let k = 0; k < 3; k++) {
        const i = idx[t + k], key = i * 5 + w;
        let v = made.get(key);
        if (v === undefined) {
          const [x, y, z] = [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
          made.set(key, (v = to.v([x, y, z], [n[i * 3], n[i * 3 + 1], n[i * 3 + 2]])));
          uv.push(...this.livery.uv(VIEWS[w], from ? from(x, z) : x, y, z));
        }
        to.idx.push(v);
      }
    }
    return this;
  }
  solid(colour: Colour, m: Mesh): this {
    const [u, rgb] = this.palette.look(colour);
    for (let i = 0; i < m.size; i++) {
      this.uv.solid.push(u, 0.5);
      this.colours.push(...rgb);
    }
    this.meshes.solid.append(m);
    return this;
  }
  glass(m: Mesh): this {
    this.meshes.glass.append(m);
    return this;
  }
  dome(m: Mesh): this {
    this.meshes.dome.append(m);
    return this;
  }
  glow(m: Mesh): this {
    this.meshes.glow.append(m);
    return this;
  }
  /** With whatever it is made of. */
  finish(f: Finish | undefined, m: Mesh, view: PaintView = 'body', from?: PaintFrom): this {
    if (f === 'glass') return this.dome(m);
    if (f === 'metal') return this.solid('alloy', m);
    if (f === 'rubber' || f === 'black') return this.solid(f, m);
    // Wooden wings and hulls were painted as well.
    return this.paint(m, view, from);
  }

  /** Geometries ready to be shared by every instance. */
  build(): { mat: DetailMaterial; geometry: THREE.BufferGeometry }[] {
    return (Object.keys(this.meshes) as DetailMaterial[]).filter((k) => this.meshes[k].idx.length).map((mat) => {
      const m = this.meshes[mat], geometry = new THREE.BufferGeometry(), { x, y, z } = this.pivot;
      const at = new Float32Array(m.p);
      for (let i = 0; i < at.length; i += 3) at[i] -= x, at[i + 1] -= y, at[i + 2] -= z;
      geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
      geometry.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(m.n), 3));
      geometry.setAttribute('uv', new THREE.BufferAttribute(mat === 'paint' || mat === 'solid' ? new Float32Array(this.uv[mat]) : new Float32Array(m.size * 2), 2));
      geometry.setIndex(new THREE.BufferAttribute(m.size > 65535 ? new Uint32Array(m.idx) : new Uint16Array(m.idx), 1));
      if (mat === 'solid') geometry.setAttribute('color', new THREE.BufferAttribute(new Uint16Array(this.colours), 3, true));
      return { mat, geometry };
    });
  }
}
