// Builds an aircraft from its paint (livery.ts) and its measured details (detailed.ts) or, without them, its simple shape (shapes.ts).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { lite } from '../device';
import { airUniforms, coatPaint, coatSolid, markHome, pipesOf } from './coat';
import { buildDetailed, type Section } from './detailed';
import { FLAMES, flameGeometry } from './flames';
import { airfoil, loft, surface, type Station } from './geometry';
import { Livery, type View } from './livery';
import type { ModelFactory, PlaneModel } from './model';
import { isOwn, ownName, parseOwn } from './own';
import { paintTextures, type PaintTextures } from './paint';
import type { PlaneShape, WingShape } from './shapes';
import { SPECS } from './specs';

type Material = 'paint' | 'metal' | 'dark' | 'glass' | 'leather' | 'steel' | 'yellow' | 'glow';
type V3 = [number, number, number];
const v = (p: V3) => new THREE.Vector3(...p);
const HINGE = 0.72; // control surfaces behind this fraction of the chord

/** Parts that move together, as geometry per material. */
class Part {
  private geoms: Record<Material, THREE.BufferGeometry[]> = { paint: [], metal: [], dark: [], glass: [], leather: [], steel: [], yellow: [], glow: [] };
  constructor(private livery: Livery, readonly pivot: THREE.Vector3 = new THREE.Vector3()) {}

  add(mat: Material, g: THREE.BufferGeometry, view: 'plan' | 'body' | 'side' | 'plain' = 'body'): this {
    const flat = g.index ? g.toNonIndexed() : g;
    const pos = flat.getAttribute('position');
    const uv = new Float32Array(pos.count * 2);
    if (mat === 'paint') {
      const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
      for (let i = 0; i < pos.count; i += 3) {
        a.fromBufferAttribute(pos, i);
        b.fromBufferAttribute(pos, i + 1).sub(a);
        c.fromBufferAttribute(pos, i + 2).sub(a);
        const n = b.cross(c);
        const up = n.z >= 0;
        let w: View;
        if (view === 'plain') w = up ? 'plainTop' : 'plainBottom';
        else if (view === 'side' || (view === 'body' && Math.abs(n.y) > Math.abs(n.z) * 0.8)) w = 'side';
        else w = up ? 'top' : 'bottom';
        for (let k = i; k < i + 3; k++) uv.set(this.livery.uv(w, pos.getX(k), pos.getY(k), pos.getZ(k)), k * 2);
      }
    }
    flat.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    flat.translate(-this.pivot.x, -this.pivot.y, -this.pivot.z);
    this.geoms[mat].push(flat);
    return this;
  }

  /** Geometries ready to be shared by every instance. */
  finish(): { mat: Material; geometry: THREE.BufferGeometry }[] {
    return (Object.keys(this.geoms) as Material[])
      .filter((m) => this.geoms[m].length)
      .map((mat) => ({ mat, geometry: mergeGeometries(this.geoms[mat])! }));
  }
}

export const MATERIALS: Omit<Record<Material | 'dome', THREE.Material>, 'paint'> = {
  metal: new THREE.MeshStandardMaterial({ color: 0x5c6166, metalness: 0.75, roughness: 0.42 }),
  steel: new THREE.MeshStandardMaterial({ color: 0xb9bec2, metalness: 1, roughness: 0.25 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x17181a, metalness: 0.1, roughness: 0.62 }),
  leather: new THREE.MeshStandardMaterial({ color: 0x4a2f1c, roughness: 0.7 }),
  yellow: new THREE.MeshStandardMaterial({ color: 0xe0a81c, roughness: 0.5 }),
  glow: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.3, 0.35) }),
  glass: new THREE.MeshStandardMaterial({ color: 0x9fb8c6, metalness: 0.1, roughness: 0.03, transparent: true, opacity: 0.24, envMapIntensity: 2.2, depthWrite: false }),
  // Noses and turrets of the measured aircraft: they must read as a surface, not as a hole.
  dome: new THREE.MeshStandardMaterial({ color: 0x86a4b4, metalness: 0.35, roughness: 0.04, transparent: true, opacity: 0.4, envMapIntensity: 2.6, depthWrite: false }),
};

// Glass seen at a slant hides what is behind it: that gives a dome its outline.
MATERIALS.dome.onBeforeCompile = (s) => {
  s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a = mix(diffuseColor.a, 0.92, pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.5));\n#include <opaque_fragment>');
};

for (const m of Object.values(MATERIALS)) if (m instanceof THREE.MeshStandardMaterial) coatSolid(m);

let reflections: THREE.Texture | null = null;
/** Sky reflections for every aircraft; call before building models. */
export function setReflections(t: THREE.Texture): void {
  reflections = t;
  for (const m of Object.values(MATERIALS)) if (m instanceof THREE.MeshStandardMaterial) m.envMap = t;
}

export function between(a: THREE.Vector3, b: THREE.Vector3, width: number, flat: number): THREE.BufferGeometry {
  const dir = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(width / 2, width / 2, dir.length(), 8);
  g.scale(1, 1, flat); // streamlined: long axis along X
  const y = dir.normalize();
  const x = new THREE.Vector3(1, 0, 0).addScaledVector(y, -y.x).normalize();
  g.applyMatrix4(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)).setPosition(a.clone().add(b).multiplyScalar(0.5)));
  return g;
}

/** Surface of revolution along X: [x, radius] pairs. */
export function turned(profile: [number, number][], at: V3, segments = 44): THREE.BufferGeometry {
  const g = new THREE.LatheGeometry(profile.map(([x, r]) => new THREE.Vector2(r, x)), segments);
  g.rotateZ(-Math.PI / 2);
  g.translate(...at);
  return g;
}

/** Fuselage sections with smooth ones between them (Catmull-Rom). */
function smooth(sections: PlaneShape['fuselage']): PlaneShape['fuselage'] {
  const out: PlaneShape['fuselage'] = [], n = sections.length;
  for (let i = 0; i < n - 1; i++) {
    const [p0, p1, p2, p3] = [sections[Math.max(0, i - 1)], sections[i], sections[i + 1], sections[Math.min(n - 1, i + 2)]];
    for (let k = 0; k < 5; k++) {
      const t = k / 5;
      const mix = (c: number) => {
        // Slopes per metre, so unevenly spaced sections don't overshoot.
        const h = p2[0] - p1[0], m1 = c ? (p2[c] - p0[c]) / (p2[0] - p0[0] || 1) : 1, m2 = c ? (p3[c] - p1[c]) / (p3[0] - p1[0] || 1) : 1;
        const t2 = t * t, t3 = t2 * t;
        return (2 * t3 - 3 * t2 + 1) * p1[c] + (t3 - 2 * t2 + t) * h * m1 + (3 * t2 - 2 * t3) * p2[c] + (t3 - t2) * h * m2;
      };
      out.push([mix(0), Math.max(0.02, mix(1)), Math.max(0.03, mix(2)), Math.max(0.03, mix(3)), mix(4)]);
    }
  }
  out.push(sections[n - 1]);
  return out;
}

/** Half-width of the fuselage at x. */
function widthAt(s: PlaneShape, x: number): number {
  const f = s.fuselage;
  let i = 1;
  while (i < f.length - 1 && f[i][0] < x) i++;
  return THREE.MathUtils.lerp(f[i - 1][1], f[i][1], THREE.MathUtils.clamp((x - f[i - 1][0]) / (f[i][0] - f[i - 1][0]), 0, 1));
}

/** Height of the top (or bottom) of the fuselage at x. */
function skinAt(s: PlaneShape, x: number, top: boolean): number {
  const f = s.fuselage;
  let i = 1;
  while (i < f.length - 1 && f[i][0] < x) i++;
  const z = (q: PlaneShape['fuselage'][number]) => (top ? q[4] + q[2] : q[4] - q[3]);
  return THREE.MathUtils.lerp(z(f[i - 1]), z(f[i]), THREE.MathUtils.clamp((x - f[i - 1][0]) / (f[i][0] - f[i - 1][0]), 0, 1));
}

/** Surface through open rows of points (a canopy). */
function openLoft(rows: THREE.Vector3[][]): THREE.BufferGeometry {
  const m = rows[0].length, g = new THREE.BufferGeometry().setFromPoints(rows.flat()), idx: number[] = [];
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < m - 1; j++) {
    const a = i * m + j;
    idx.push(a, a + m, a + 1, a + 1, a + m, a + m + 1);
  }
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Head with helmet and goggles, and shoulders; (x, z) is the centre of the head. */
function pilot(on: Part, x: number, z: number, head: Part): void {
  head.add('leather', new THREE.SphereGeometry(0.125, 20, 14).scale(1, 0.88, 1.08).translate(x, 0, z));
  for (const s of [1, -1]) head.add('steel', new THREE.SphereGeometry(0.042, 12, 8).scale(0.5, 1, 0.8).translate(x + 0.112, s * 0.045, z + 0.025));
  head.add('dark', new THREE.TorusGeometry(0.119, 0.014, 6, 24).scale(1, 0.9, 1).translate(x, 0, z + 0.028));
  on.add('leather', new THREE.SphereGeometry(1, 18, 12).scale(0.15, 0.245, 0.15).translate(x - 0.03, 0, z - 0.24));
  on.add('yellow', new THREE.TorusGeometry(0.085, 0.035, 8, 18).translate(x, 0, z - 0.12)); // scarf
}

type Prepared = { pivot: THREE.Vector3; meshes: { mat: string; geometry: THREE.BufferGeometry }[] };
/** An aircraft in parts, ready to be put together any number of times. */
interface Kit {
  fixed: Prepared;
  loose: Record<Section, Prepared>;
  /** Control surfaces, the axis they turn about and what they hang from. */
  surfaces: (Prepared & { role: 'left' | 'right' | 'elevator' | 'rudder'; axis: THREE.Vector3; on: Section })[];
  /** With their engine: they go with the wing if it comes off. */
  props: (Prepared & { on: Section | null })[];
  head: Prepared | null;
  eye: THREE.Vector3;
}
const Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);

/** `skinOf`: bullets tear holes in it (torn.ts). */
const skin = (textures: PaintTextures, shape: PlaneShape) => {
  const m = Object.assign(new THREE.MeshStandardMaterial({
  map: textures.map, normalMap: textures.normals, roughnessMap: textures.surface, metalnessMap: textures.surface,
  normalScale: new THREE.Vector2(1, -1), roughness: 1, metalness: 1, side: THREE.DoubleSide, envMap: reflections,
}), { userData: { skinOf: shape.id } });
  coatPaint(m, shape);
  return m;
};

export async function codedModel(shape: PlaneShape): Promise<ModelFactory> {
  const own = isOwn(shape.paint) ? parseOwn(shape.paint) : null;
  if (!own?.number) return (await build(shape)).make;
  const first = await build(shape), plain = await paintTextures({ ...shape, paint: ownName({ ...own, number: 0 }) });
  return Object.assign(first.make, { mates: first.again(skin(plain, shape), () => plain.dispose()) });
}
async function build(shape: PlaneShape): Promise<{ make: ModelFactory; again(paint: THREE.Material, release: () => void): ModelFactory }> {
  const livery = new Livery(shape), textures = await paintTextures(shape), paint = skin(textures, shape);
  const mats: Record<string, THREE.Material> = { ...MATERIALS, paint };
  /** All of it once more, with another skin on the same parts; it is freed with the first one. */
  const both = (kit: Kit, all: Record<string, THREE.Material>, release: () => void) => {
    let more = () => {};
    return {
      make: assemble(shape, kit, all, () => {
        release();
        more();
      }),
      again(other: THREE.Material, free: () => void) {
        more = () => {
          other.dispose();
          free();
        };
        return assemble(shape, kit, { ...all, paint: other }, () => {});
      },
    };
  };
  if (!shape.detail) return both(simple(shape, livery), mats, () => textures.dispose());
  const built = buildDetailed(shape, shape.detail, livery, lite), solid = built.palette.material(reflections);
  coatSolid(solid);
  const ready = (p: { pivot: THREE.Vector3; build(): Prepared['meshes'] }): Prepared => ({ pivot: p.pivot, meshes: p.build() });
  const { wingL, wingR, tipL, tipR, tail } = built.sections;
  return both({
    fixed: ready(built.body), loose: { wingL: ready(wingL), wingR: ready(wingR), tipL: ready(tipL), tipR: ready(tipR), tail: ready(tail) },
    surfaces: built.hinged.map((h) => ({ ...ready(h.part), role: h.role, axis: h.part.axis, on: h.on })), props: built.props.map((q) => ({ ...ready(q.part), on: q.on })), head: built.head && ready(built.head), eye: built.eye,
  }, { ...mats, solid }, () => {
    textures.dispose();
    solid.roughnessMap!.dispose();
    solid.dispose();
  });
}

/** From the simple shape alone. */
function simple(shape: PlaneShape, livery: Livery): Kit {
  const spec = SPECS[shape.id];
  const body = new Part(livery);
  // What can be shot off.
  const outer = { 1: new Part(livery), [-1]: new Part(livery) } as Record<number, Part>, tail = new Part(livery);
  // The wingtips go first, and come off with the wing if they are still on it.
  const tips = { 1: new Part(livery), [-1]: new Part(livery) } as Record<number, Part>;
  const CUT = 0.42, TIP = 0.74; // of the semi-span

  // --- Fuselage
  const N = 48, e = 2 / shape.boxiness;
  const pow = (t: number) => Math.sign(t) * Math.abs(t) ** e;
  const hull = (sections: PlaneShape['fuselage'], y: number, n: number) => loft(smooth(sections).map(([x, w, top, bottom, z]) =>
    Array.from({ length: n }, (_, j) => {
      const a = (j / n) * Math.PI * 2, s = Math.sin(a);
      return new THREE.Vector3(x, y + w * pow(Math.cos(a)), z + (s >= 0 ? top : bottom) * pow(s));
    }),
  ), { capStart: true, capEnd: true });
  body.add('paint', hull(shape.fuselage, 0, N));
  for (const b of shape.bodies ?? []) for (const y of b.y ? [b.y, -b.y] : [0]) {
    body.add('paint', hull(b.sections, y, 32));
    if (!b.intake) continue;
    const [x, w, top, bottom, z] = b.sections[b.sections.length - 1], h = (top + bottom) / 2;
    body.add('dark', new THREE.CircleGeometry(1, 28).rotateY(Math.PI / 2).scale(1, w * 0.84, h * 0.8).translate(x + 0.012, y, z + (top - bottom) / 2));
  }

  // --- Wings and tailplane
  const place = (x: number, s: number, t: number) => new THREE.Vector3(x, s, t);
  const at = (w: WingShape, side: number, f: number): Station => {
    const st = w.stations;
    let i = 1;
    while (i < st.length - 1 && st[i][0] < f) i++;
    const a = st[i - 1], b = st[i], k = THREE.MathUtils.clamp((f - a[0]) / (b[0] - a[0]), 0, 1);
    const mix = (n: 0 | 1 | 2 | 3) => a[n] + (b[n] - a[n]) * k;
    return { s: side * f * w.semispan, le: w.x - mix(1), chord: mix(2) * w.chord, off: w.z + mix(3), tScale: f >= 1 ? 0.5 : 1 };
  };
  const hinged: { part: Part; role: 'left' | 'right' | 'elevator'; on: Part }[] = [];
  const wing = (w: WingShape, control: 'aileron' | 'elevator' | null) => {
    const camber = control === 'elevator' ? 0 : 0.02;
    const full = airfoil(camber, 0.4, w.thickness, 0, 1, 24), front = airfoil(camber, 0.4, w.thickness, 0, HINGE, 20), rear = airfoil(camber, 0.4, w.thickness, HINGE, 1, 5);
    const [c0, c1] = control === 'elevator' ? [0.08, 0.86] : (w.ailerons ?? [2, 2]);
    const cuts = [...new Set([...w.stations.map((s) => s[0]), ...(control ? [c0, c1] : []), ...(control === 'elevator' ? [] : [CUT, TIP])])].sort((a, b) => a - b);
    const view = w.plain ? 'plain' : 'plan';
    for (const side of [1, -1]) {
      const run = (from: number, to: number) => cuts.filter((f) => f >= from && f <= to).map((f) => at(w, side, f));
      const tip = control === 'elevator' ? tail : outer[side], root = control === 'elevator' ? tail : body;
      // A stretch of the wing, split where the outer part can break off.
      const skin = (from: number, to: number, foil: [number, number][]) => {
        for (const [a, b, part] of control === 'elevator' ? [[from, to, tail] as const] : [[from, Math.min(to, CUT), root] as const, [Math.max(from, CUT), Math.min(to, TIP), tip] as const, [Math.max(from, TIP), to, tips[side]] as const]) {
          if (b > a && run(a, b).length > 1) part.add('paint', surface(run(a, b), foil, place), view);
        }
      };
      if (!control || !(c0 < 1)) {
        skin(0, 1, full);
        continue;
      }
      skin(0, c0, full);
      skin(c0, c1, front);
      skin(c1, 1, full);
      const a = at(w, side, (c0 + c1) / 2), hinge = new THREE.Vector3(a.le - HINGE * a.chord, a.s, a.off);
      for (const [from, to, on] of control === 'elevator' ? [[c0, c1, tail] as const] : [[c0, Math.min(c1, TIP), tip] as const, [Math.max(c0, TIP), c1, tips[side]] as const]) {
        if (to <= from) continue;
        const part = new Part(livery, hinge);
        part.add('paint', surface(run(from, to), rear, place), view);
        hinged.push({ part, role: control === 'elevator' ? 'elevator' : side > 0 ? 'left' : 'right', on });
      }
    }
  };
  for (const w of shape.wings) wing(w, w.ailerons ? 'aileron' : null);
  if (shape.tailplane) wing(shape.tailplane, 'elevator');

  // --- Fin and rudder
  const f = shape.fin;
  const finAt = (k: number, chordScale = 1): Station => ({
    s: f.z + f.height * k,
    le: f.x - f.sweep * Math.max(0, k) ** 1.3 - ((1 - chordScale) * f.tipChord) / 2,
    chord: (f.chord + (f.tipChord - f.chord) * k) * chordScale,
    off: 0,
    tScale: k >= 1 ? 0.5 : 1,
  });
  const finStations = [finAt(-0.12), finAt(0.2), finAt(0.5), finAt(0.8), finAt(0.94, 0.88), finAt(1, 0.6)];
  const mid = finAt(0.5);
  const rudders = (f.y ? [f.y, -f.y] : [0]).map((y) => {
    const upright = (x: number, s: number, t: number) => new THREE.Vector3(x, y + t, s);
    const rudder = new Part(livery, new THREE.Vector3(mid.le - 0.55 * mid.chord, y, mid.s));
    // The part below is the same upside down.
    for (const stations of f.below ? [finStations, finStations.map((s) => ({ ...s, s: f.z - (s.s - f.z) * (f.below! / f.height) })).reverse()] : [finStations]) {
      tail.add('paint', surface(stations, airfoil(0, 0.3, 0.09, 0, 0.55), upright), 'side');
      rudder.add('paint', surface(stations, airfoil(0, 0.3, 0.09, 0.55, 1, 5), upright), 'side');
    }
    return rudder;
  });

  // --- Engines and propellers
  const props: Part[] = [];
  for (const en of shape.engines) {
    const [x, y, z] = en.at, r = en.radius;
    if (en.jet) {
      const l = en.length;
      body.add('paint', turned([[x - l * 0.86, r * 0.66], [x - l * 0.6, r * 0.94], [x - l * 0.3, r], [x - 0.35, r * 0.88], [x - 0.04, r * 0.72], [x, r * 0.66], [x - 0.06, r * 0.6]], [0, y, z], 36));
      body.add('dark', turned([[x - 0.06, r * 0.6], [x - 0.7, r * 0.58], [x - 0.72, 0.02]], [0, y, z], 30));
      body.add('steel', turned([[x - 0.5, 0.17], [x - 0.2, 0.13], [x - 0.02, 0.01]], [0, y, z], 20));
      body.add('steel', turned([[x - l, r * 0.5], [x - l * 0.93, r * 0.6], [x - l * 0.86, r * 0.66]], [0, y, z], 30));
      body.add('dark', turned([[x - l, r * 0.49], [x - l * 0.86, r * 0.5]], [0, y, z], 30));
      body.add('steel', turned([[x - l - 0.28, 0.01], [x - l * 0.95, 0.16], [x - l * 0.86, 0.18]], [0, y, z], 20));
      body.add('glow', turned([[x - l * 0.88, 0.17], [x - l * 0.88, r * 0.49]], [0, y, z], 30));
      props.push(new Part(livery, v(en.at)));
      continue;
    } else if (en.rocket) {
      body.add('steel', turned([[x + 0.3, r * 1.02], [x - 0.1, r], [x - 0.12, r * 0.86], [x + 0.25, r * 0.5]], [0, y, z], 28));
      body.add('glow', turned([[x + 0.22, 0.005], [x + 0.2, r * 0.52]], [0, y, z], 20));
      props.push(new Part(livery, v(en.at)));
      continue;
    } else if (en.radial) {
      // Cowling open at the front, with the engine inside.
      const l = en.length, nose = x - 0.18;
      body.add('paint', turned([[nose - l, r * 0.86], [nose - l * 0.75, r * 0.99], [nose - l * 0.3, r], [nose - 0.06, r * 0.93], [nose, r * 0.8], [nose - 0.05, r * 0.72]], [0, y, z]));
      body.add('dark', turned([[nose - 0.24, r * 0.93], [nose - 0.2, 0.01]], [0, y, z]));
      for (let k = 0; k < 9; k++) {
        const a = (k / 9) * Math.PI * 2;
        const at = (q: number, dx = 0) => new THREE.Vector3(nose - 0.14 + dx, y + Math.cos(a) * r * q, z + Math.sin(a) * r * q);
        body.add('metal', between(at(0.2), at(0.74), r * 0.2, 1));
        for (let i = 0; i < 6; i++) body.add('metal', between(at(0.36 + i * 0.062), at(0.375 + i * 0.062), r * 0.29, 1)); // cooling fins
        body.add('steel', between(at(0.22, 0.09), at(0.72, 0.07), 0.018, 1)); // pushrod
        const b = a + 0.3;
        body.add('metal', between(new THREE.Vector3(nose - l + 0.05, y + Math.cos(b) * r * 0.86, z + Math.sin(b) * r * 0.86), new THREE.Vector3(nose - l - 0.14, y + Math.cos(b) * r * 0.92, z + Math.sin(b) * r * 0.92), 0.085, 1)); // exhaust
      }
      body.add('steel', turned([[nose - 0.18, r * 0.24], [nose - 0.05, r * 0.2], [nose + 0.02, r * 0.1]], [0, y, z], 20));
      if (l > 2) body.add('paint', turned([[nose - l - 1.3, 0.05], [nose - l, r * 0.86]], [0, y, z]));
    } else if (r > 0) {
      const l = en.length;
      body.add('paint', turned([[x - l - 1.6, 0.04], [x - l, r * 0.8], [x - l * 0.6, r], [x - 0.7, r * 0.95], [x - 0.12, r * 0.5]], [0, y, z]));
      body.add('dark', new THREE.BoxGeometry(1.1, r * 1.1, 0.4).translate(x - 1.3, y, z - r * 0.95));
    } else {
      // Exhaust stubs of an inline engine.
      if (en.ring) body.add('dark', turned([[x - 0.19, en.ring], [x - 0.18, 0.01]], [0, y, z]));
      if (en.exhaust !== null) for (const side of [1, -1]) for (let k = 0; k < 6; k++) {
        const ex = (en.exhaust ?? x - 0.72) - k * 0.2, w = widthAt(shape, ex);
        body.add('metal', between(new THREE.Vector3(ex, side * (w - 0.05), z + 0.14), new THREE.Vector3(ex - 0.13, side * (w + 0.075), z + 0.12), 0.075, 1));
      }
    }
    const prop = new Part(livery, v(en.at));
    const cone: [number, number][] = [[-0.14, r ? 0.14 : 0.26], [0.02, r ? 0.135 : 0.245], [0.15, r ? 0.11 : 0.19], [0.26, r ? 0.06 : 0.11], [r ? 0.28 : 0.36, 0.005]];
    // Backwards for a pusher, in the order that keeps the outside out.
    const spinner = turned(en.pusher ? cone.map(([dx, q]): [number, number] => [x - dx * 1.4, q]).reverse() : cone.map(([dx, q]): [number, number] => [x + dx, q]), [0, y, z], 28);
    prop.add(r ? 'steel' : 'yellow', spinner);
    const foil = airfoil(0.03, 0.4, 0.12, 0, 1, 7);
    for (let b = 0; b < en.blades; b++) {
      const angle = (b / en.blades) * Math.PI * 2, ca = Math.cos(angle), sa = Math.sin(angle);
      const blade = Array.from({ length: 13 }, (_, i) => {
        const t = i / 12, rad = en.prop * (0.08 + 0.92 * t), chord = en.prop * 0.15 * (0.75 + t * 0.7 - t * t * 1.05), tw = THREE.MathUtils.degToRad(48 - 30 * t);
        return foil.map(([u, h]) => {
          const cx = (0.4 - u) * chord, cz = h * chord;
          const across = cx * Math.cos(tw) - cz * Math.sin(tw), along = cx * Math.sin(tw) + cz * Math.cos(tw);
          return new THREE.Vector3(x + along, y + rad * ca - across * sa, z + rad * sa + across * ca);
        });
      });
      prop.add('dark', loft(blade.slice(0, 12), { capStart: true, capEnd: true }));
      prop.add('yellow', loft(blade.slice(11), { capStart: true, capEnd: true }));
    }
    props.push(prop);
  }

  // --- Struts and wheels, on both sides
  for (const side of [1, -1]) {
    const m = (p: V3) => new THREE.Vector3(p[0], p[1] * side, p[2]);
    for (const [a, b, w] of shape.struts) (Math.min(a[1], b[1]) > TIP * shape.wings[0].semispan ? tips[side] : Math.min(a[1], b[1]) > CUT * shape.wings[0].semispan ? outer[side] : body).add('metal', between(m(a), m(b), w, 0.4));
    if (shape.wheels) {
      const { at: w, radius: r, spat, row = 1 } = shape.wheels;
      for (let k = 0; k < row; k++) {
      const c = m([w[0] - k * r * 2.15, w[1], w[2]]);
      body.add('dark', new THREE.TorusGeometry(r * 0.76, r * 0.24, 14, 36).rotateX(Math.PI / 2).translate(c.x, c.y, c.z));
      body.add('metal', new THREE.CylinderGeometry(r * 0.62, r * 0.62, r * 0.3, 24).translate(c.x, c.y, c.z));
      if (spat) body.add('paint', new THREE.SphereGeometry(1, 16, 10).scale(r * 1.55, r * 0.42, r * 0.95).translate(c.x - r * 0.25, c.y, c.z + r * 0.3), 'plain');
      }
    }
  }
  if (!shape.noseWheel && (shape.wings.length === 1 || shape.wheels)) body.add('dark', new THREE.CylinderGeometry(0.11, 0.11, 0.07, 10).translate(shape.fuselage[1][0], 0, shape.fuselage[1][4] - shape.fuselage[1][3] - 0.12));

  // --- Guns, aerials, lights, rigging
  for (const gun of spec.guns) {
    const p = v(gun.at);
    const on = Math.abs(p.y) > CUT * shape.wings[0].semispan ? outer[Math.sign(p.y)] : body;
    on.add('metal', between(p.clone().add(new THREE.Vector3(-0.75, 0, 0)), p, 0.05, 1));
    on.add('dark', between(p.clone().add(new THREE.Vector3(-0.1, 0, 0)), p.clone().add(new THREE.Vector3(0.02, 0, 0)), 0.066, 1));
  }
  for (const t of spec.turrets) {
    const p = v(t.at), dir = v(t.dir).normalize(), r = spec.span < 18 ? 0.26 : 0.5;
    if (Math.abs(dir.z) > 0.3) p.z = skinAt(shape, p.x, dir.z > 0) + 0.04 * Math.sign(dir.z); // half sunk into the skin
    body.add('glass', new THREE.SphereGeometry(r, 20, 14).translate(p.x, p.y, p.z));
    body.add('metal', new THREE.TorusGeometry(r, 0.03, 8, 28).translate(p.x, p.y, p.z));
    body.add('leather', new THREE.SphereGeometry(0.14, 12, 10).translate(p.x, p.y, p.z));
    for (const k of [0.1, -0.1]) body.add('metal', between(p.clone().add(new THREE.Vector3(0, k, 0)), p.clone().addScaledVector(dir, 1.15).add(new THREE.Vector3(0, k, 0)), 0.045, 1));
  }
  const ck = shape.cockpit, finTop = new THREE.Vector3(f.x - f.sweep - 0.05, f.y ?? 0, f.z + f.height - 0.04);
  const mast = new THREE.Vector3(ck.x - ck.length * 0.75, 0, ck.z + ck.height + 0.42);
  if (!f.hidden) body.add('metal', between(new THREE.Vector3(mast.x + 0.04, 0, ck.z - 0.1), mast, 0.05, 0.6));
  if (!f.hidden) tail.add('dark', between(mast, finTop, 0.012, 1));
  for (const side of [1, -1]) {
    const w = shape.wings[0], tipAt = at(w, side, 0.97);
    tips[side].add('steel', new THREE.SphereGeometry(0.05, 10, 8).scale(1.6, 1, 1).translate(tipAt.le - 0.02, tipAt.s, tipAt.off));
    if (side > 0) {
      const p = at(w, 1, 0.8), a = new THREE.Vector3(p.le - 0.1, p.s, p.off - 0.03);
      tips[1].add('steel', between(a, a.clone().add(new THREE.Vector3(0.55, 0, 0)), 0.028, 1)); // pitot tube
    }
    if (shape.wings.length > 1) {
      // Bracing wires.
      const [up, low] = shape.wings;
      for (const [k0, k1] of [[0.14, 0.62], [0.62, 0.14]]) for (const dx of [0.25, 0.6]) {
        const a = at(low, side, k0), b = at(up, side, (k1 * low.semispan) / up.semispan);
        body.add('steel', between(new THREE.Vector3(a.le - dx * a.chord, a.s, a.off + 0.03), new THREE.Vector3(b.le - dx * b.chord, b.s, b.off - 0.03), 0.014, 1));
      }
    }
  }

  // --- Cockpit
  const c = shape.cockpit;
  let head: Part;
  const eye = new THREE.Vector3(c.x + 0.05, 0, c.z + c.height * 0.85);
  if (c.open) {
    body.add('dark', new THREE.CylinderGeometry(1, 1, 0.05, 20).rotateX(Math.PI / 2).scale(c.length / 2, c.width, 1).translate(c.x, 0, c.z + 0.03));
    pilot(body, c.x - 0.08, c.z + 0.2, head = new Part(livery, new THREE.Vector3(c.x - 0.08, 0, c.z + 0.08)));
    body.add('leather', new THREE.TorusGeometry(1, 0.075, 8, 32).scale(c.length / 2, c.width, 0.5).translate(c.x, 0, c.z + 0.05)); // padded rim
    body.add('leather', new THREE.SphereGeometry(1, 14, 10).scale(0.26, 0.13, 0.17).translate(c.x - c.length * 0.62, 0, c.z + 0.1)); // headrest
    // Windscreen: three panes.
    const x = c.x + c.length * 0.52, h = c.height;
    const pane = (pts: V3[]) => new THREE.BufferGeometry().setFromPoints([pts[0], pts[1], pts[2], pts[0], pts[2], pts[3]].map(v));
    const panes: V3[][] = [
      [[x + 0.16, c.width * 0.6, c.z], [x + 0.16, -c.width * 0.6, c.z], [x, -c.width * 0.5, c.z + h], [x, c.width * 0.5, c.z + h]],
      [[x + 0.16, c.width * 0.6, c.z], [x, c.width * 0.5, c.z + h], [x - 0.16, c.width * 0.85, c.z + h * 0.75], [x - 0.12, c.width * 1.05, c.z]],
      [[x + 0.16, -c.width * 0.6, c.z], [x - 0.12, -c.width * 1.05, c.z], [x - 0.16, -c.width * 0.85, c.z + h * 0.75], [x, -c.width * 0.5, c.z + h]],
    ];
    for (const p of panes) {
      const g = pane(p);
      g.computeVertexNormals();
      body.add('glass', g);
    }
  } else {
    // Framed canopy: a flattened half-cylinder with sloping ends.
    const M = 24;
    const arch = (x: number, k: number) => Array.from({ length: M }, (_, j) => {
      const a = (j / (M - 1)) * Math.PI;
      return new THREE.Vector3(x, Math.cos(a) * c.width * (0.75 + 0.25 * k), c.z + Math.sin(a) ** 0.7 * c.height * k);
    });
    const x0 = c.x - c.length / 2, x1 = c.x + c.length / 2;
    const ribs: [number, number][] = [[x0, 0.12], [x0 + c.length * 0.16, 0.6], [x0 + c.length * 0.32, 0.92], [x0 + c.length * 0.5, 1], [x0 + c.length * 0.68, 0.98], [x1, 0.1]];
    if (c.bubble) ribs.splice(3, 3, [x0 + c.length * 0.46, 1], [x0 + c.length * 0.62, 0.92], [x0 + c.length * 0.8, 0.66], [x0 + c.length * 0.92, 0.36], [x1, 0.08]);
    body.add('glass', openLoft(ribs.map(([x, k]) => arch(x, k))));
    for (const j of [7, 16]) for (let i = 1; i < (c.bubble ? 3 : ribs.length); i++) body.add('metal', between(arch(...ribs[i - 1])[j], arch(...ribs[i])[j], 0.03, 1));
    for (const j of [0, M - 1]) body.add('metal', between(arch(x0, 0.12)[j], arch(x1, 0.1)[j], 0.05, 1));
    body.add('dark', new THREE.CylinderGeometry(1, 1, 0.04, 28).rotateX(Math.PI / 2).scale(c.length * 0.46, c.width * 0.92, 1).translate(c.x, 0, c.z + 0.02));
    body.add('dark', new THREE.BoxGeometry(0.1, c.width * 1.5, 0.24).translate(c.x + c.length * 0.27, 0, c.z + 0.12)); // instrument panel
    body.add('dark', new THREE.BoxGeometry(0.1, c.width * 0.9, c.height * 0.75).translate(c.x - c.length * 0.2, 0, c.z + c.height * 0.36)); // armoured seat back
    for (const [x, k] of c.bubble ? [ribs[2]] : [ribs[2], ribs[3], ribs[4]]) {
      const pts = arch(x, k);
      for (let j = 1; j < pts.length; j++) body.add('metal', between(pts[j - 1], pts[j], 0.028, 1));
    }
    pilot(body, c.x - 0.06, c.z + c.height * 0.52, head = new Part(livery, new THREE.Vector3(c.x - 0.06, 0, c.z + c.height * 0.52 - 0.12)));
  }
  if (shape.glassNose) {
    const { x, length, radius, z } = shape.glassNose;
    const profile: [number, number][] = [[0, radius], [length * 0.45, radius * 0.86], [length * 0.8, radius * 0.5], [length, 0.01]];
    body.add('glass', turned(profile, [x, 0, z], 32));
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + 0.26;
      for (let i = 1; i < profile.length; i++) {
        const p = (q: [number, number]) => new THREE.Vector3(x + q[0], Math.cos(a) * q[1], z + Math.sin(a) * q[1]);
        body.add('metal', between(p(profile[i - 1]), p(profile[i]), 0.045, 1));
      }
    }
  }

  const prepared = (p: Part): Prepared => ({ pivot: p.pivot, meshes: p.finish() });
  const on = (p: Part): Section => (p === outer[1] ? 'wingL' : p === outer[-1] ? 'wingR' : p === tips[1] ? 'tipL' : p === tips[-1] ? 'tipR' : 'tail');
  return {
    fixed: prepared(body), head: prepared(head), eye,
    loose: { wingL: prepared(outer[1]), wingR: prepared(outer[-1]), tipL: prepared(tips[1]), tipR: prepared(tips[-1]), tail: prepared(tail) },
    surfaces: [...rudders.map((r) => ({ ...prepared(r), role: 'rudder' as const, axis: Z, on: 'tail' as const })), ...hinged.map((h) => ({ ...prepared(h.part), role: h.role, axis: Y, on: on(h.on) }))],
    props: props.map((p) => ({ ...prepared(p), on: null })),
  };
}

/** Instances share everything but the transforms of their moving parts. */
function assemble(shape: PlaneShape, { fixed, loose, surfaces, props, head, eye }: Kit, mats: Record<string, THREE.Material>, release: () => void): ModelFactory {
  const disc = new THREE.MeshBasicMaterial({ color: 0x20201c, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide });
  const discs = shape.engines.map((en) => new THREE.CircleGeometry(Math.max(en.prop, 0.01), 48).rotateY(Math.PI / 2));

  for (const p of [...Object.values(loose), fixed, ...props, ...surfaces]) for (const m of p.meshes) if (m.mat === 'paint') markHome(m.geometry, p.pivot);
  // Where each part of the wing begins, which is where it bends.
  const inner = (p: Prepared): THREE.Vector3 => {
    const box = new THREE.Box3(), at = new THREE.Vector3();
    for (const m of p.meshes) {
      m.geometry.computeBoundingBox();
      box.union(m.geometry.boundingBox!);
    }
    return box.isEmpty() ? at : at.set(0, box.min.y > 0 ? box.min.y : box.max.y, (box.min.z + box.max.z) / 2);
  };
  const bends = { wingL: inner(loose.wingL), wingR: inner(loose.wingR), tipL: inner(loose.tipL), tipR: inner(loose.tipR) };
  // Struts and wires hold a biplane; long wings give more.
  const soft = THREE.MathUtils.clamp(SPECS[shape.id].span / 11, 0.8, 1.9) * (shape.wings.length > 1 ? 0.3 : 1);
  const pipes = pipesOf(shape), semi = shape.wings[0].semispan;
  const burning = shape.engines.map((_, i) => pipes.filter((p) => shape.engines.reduce((best, e, k) => (Math.abs(e.at[1] - p.at[1]) + 0.2 * Math.abs(e.at[0] - p.at[0]) < Math.abs(shape.engines[best].at[1] - p.at[1]) + 0.2 * Math.abs(shape.engines[best].at[0] - p.at[0]) ? k : best), 0) === i)).map((own) => (own.length ? flameGeometry(own) : null));

  const create = (): PlaneModel => {
    const root = new THREE.Group();
    const make = (p: Prepared, parent: THREE.Object3D = root) => {
      const g = new THREE.Group();
      g.position.copy(p.pivot);
      for (const { mat, geometry } of p.meshes) {
        const mesh = new THREE.Mesh(geometry, mats[mat]);
        mesh.castShadow = mat !== 'glass' && mat !== 'dome';
        g.add(mesh);
      }
      parent.add(g);
      return g;
    };
    make(fixed);
    const wingL = make(loose.wingL), wingR = make(loose.wingR);
    const sections = { wingL, wingR, tipL: make(loose.tipL, wingL), tipR: make(loose.tipR, wingR), tail: make(loose.tail) };
    const moving = surfaces.map((s) => ({ node: make(s, sections[s.on]), role: s.role, axis: s.axis }));
    for (const { node } of moving) node.userData.hinged = true;
    const stopped = new Set<number>();
    const spinning = props.map((p, i) => {
      const parent = p.on ? sections[p.on] : root, blades = make(p, parent);
      blades.userData.propeller = true;
      const d = new THREE.Mesh(discs[i], disc);
      d.position.copy(p.pivot);
      parent.add(d);
      return { blades, d };
    });
    const deg = THREE.MathUtils.degToRad;
    const flames = burning.map((g, i) => {
      if (!g) return null;
      const f = new THREE.Mesh(g, FLAMES[0]), y = Math.abs(shape.engines[i].at[1]), side = shape.engines[i].at[1] > 0;
      f.renderOrder = 6;
      f.userData.flame = true;
      (y > 0.74 * semi ? sections[side ? 'tipL' : 'tipR'] : y > 0.42 * semi ? sections[side ? 'wingL' : 'wingR'] : root).add(f);
      return f;
    });
    const face = head && make(head), wings = [['wingL', root, 1], ['wingR', root, -1], ['tipL', wingL, 1], ['tipR', wingR, -1]] as const;
    let bend = 0, time = 0, turn = 0, nod = 0;
    return {
      root,
      eye,
      pipes: pipes.map((p) => new THREE.Vector3(...p.at)),
      sections,
      stopEngine: (i) => void stopped.add(i),
      startEngine: (i) => void stopped.delete(i),
      animate(s) {
        spinning.forEach(({ blades, d }, i) => {
          const on = s.throttle > 0 && !stopped.has(i);
          blades.rotation.x += s.dt * (on ? 18 + 45 * s.throttle : 1.5); // stroboscopic on purpose
          d.visible = on && shape.engines[i].prop > 0;
          const f = flames[i];
          if (f) {
            f.visible = on && (airUniforms.uDusk.value > 0.15 || !!s.boost);
            f.material = FLAMES[s.boost ? 1 : 0];
          }
        });
        time += s.dt;
        bend += (THREE.MathUtils.clamp((s.load ?? 1) - 1, -2, 8) - bend) * (1 - Math.exp(-s.dt * 7));
        const shake = s.shake ?? 0;
        for (const [name, parent, side] of wings) {
          const node = sections[name];
          // Not once it has come off.
          if (node.parent !== parent) continue;
          const tip = parent !== root, at = bends[name], quiver = shake * 0.011 * Math.sin(time * (tip ? 71 : 53) + side) * Math.sin(time * 7.3 + side * 2);
          const a = side * (deg((tip ? 0.55 : 0.3) * bend) * soft + quiver), c = Math.cos(a), z = Math.sin(a);
          node.rotation.x = a;
          node.position.set(0, at.y - (at.y * c - at.z * z), at.z - (at.y * z + at.z * c));
        }
        if (face) {
          const l = s.look, ease = 1 - Math.exp(-s.dt * 5);
          turn += ((l ? THREE.MathUtils.clamp(Math.atan2(l.y, l.x), -1.5, 1.5) : -0.25 * s.roll) - turn) * ease;
          nod += ((l ? THREE.MathUtils.clamp(Math.atan2(l.z, Math.hypot(l.x, l.y)), -0.5, 0.9) : 0) - nod) * ease;
          face.rotation.set(0, -nod, turn, 'ZYX');
        }
        for (const { node, role, axis } of moving) {
          node.quaternion.setFromAxisAngle(axis, role === 'rudder' ? s.yaw * deg(22) : role === 'elevator' ? s.pitch * deg(20) : s.roll * deg(role === 'left' ? -18 : 18));
        }
      },
    };
  };
  return Object.assign(create, {
    dispose() {
      for (const p of [...Object.values(loose), fixed, ...props, ...surfaces, ...(head ? [head] : [])]) for (const m of p.meshes) m.geometry.dispose();
      for (const g of burning) g?.dispose();
      for (const g of discs) g.dispose();
      mats.paint.dispose();
      disc.dispose();
      release();
    },
  });
}
