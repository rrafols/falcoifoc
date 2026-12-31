// The airship: a fabric hull in six sections, one per gas cell. When a cell burns its skin goes and the
// metal frame underneath is left. Metres, body frame (+X forward, +Y left, +Z up).
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { between, MATERIALS, turned } from './coded';
import { forgetUpload, freeAfterUpload, uploadSoon } from '../uploads';
import type { ModelFactory, PlaneModel } from './model';
import { SHAPES } from './shapes';
import { SPECS } from './specs';

export const CELLS = 6;
const { half: HALF, radius: R } = SPECS.zeppelin.hull!;
const AROUND = 48, GORES = 24;

/** Radius of the hull at x: a blunt nose and a longer, thinner tail. */
export function hullRadius(x: number): number {
  const t = Math.min(1, Math.abs(x) / HALF);
  return R * (x > 0 ? (1 - t ** 2.7) ** 0.5 : (1 - t ** 2.1) ** 0.72);
}
/** Middle of a gas cell. */
export const cellAt = (i: number): number => HALF * 0.86 - ((i + 0.5) * HALF * 1.72) / CELLS;

function skin(from: number, to: number): THREE.BufferGeometry {
  const n = 14, pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const x = from + ((to - from) * i) / n, r = hullRadius(x), slope = (hullRadius(x + 0.2) - hullRadius(x - 0.2)) / 0.4;
    for (let j = 0; j <= AROUND; j++) {
      const a = (j / AROUND) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), l = Math.hypot(1, slope);
      pos.push(x, c * r, s * r);
      nor.push(-Math.max(-4, Math.min(4, slope)) / l, c / l, s / l);
      uv.push((x + HALF) / (2 * HALF), j / AROUND);
    }
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < AROUND; j++) {
    const a = i * (AROUND + 1) + j, b = a + AROUND + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Painted fabric: seams between gores, frames showing through, stains, white bands. */
function fabric(color: string): { map: THREE.Texture; bumpMap: THREE.Texture } {
  const W = 4096, H = 1024, canvas = () => Object.assign(document.createElement('canvas'), { width: W, height: H });
  const c = canvas(), g = c.getContext('2d')!, b = canvas(), h = b.getContext('2d')!;
  g.fillStyle = color;
  g.fillRect(0, 0, W, H);
  h.fillStyle = '#808080';
  h.fillRect(0, 0, W, H);
  g.fillStyle = '#f2f1ea';
  for (const x of [0.2, 0.8]) g.fillRect(W * x, 0, W * 0.035, H);
  g.fillRect(W * 0.965, 0, W * 0.035, H); // nose cap
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(${Math.random() < 0.6 ? '25,18,14' : '255,235,215'},${Math.random() * 0.055})`;
    g.fillRect(Math.random() * W, Math.random() * H, 20 + Math.random() * 160, 2 + Math.random() * 14);
  }
  for (let j = 0; j <= GORES; j++) {
    const y = (j / GORES) * H;
    g.fillStyle = 'rgba(0,0,0,0.28)';
    g.fillRect(0, y - 1, W, 2);
    h.fillStyle = '#c8c8c8';
    h.fillRect(0, y - 3, W, 6);
  }
  for (let i = 0; i <= 60; i++) {
    const x = (i / 60) * W, main = i % 5 === 0;
    g.fillStyle = `rgba(0,0,0,${main ? 0.24 : 0.1})`;
    g.fillRect(x - 1, 0, main ? 4 : 2, H);
    h.fillStyle = main ? '#e0e0e0' : '#a8a8a8';
    h.fillRect(x - 4, 0, 8, H);
  }
  const tex = (k: HTMLCanvasElement) => {
    const t = freeAfterUpload(Object.assign(new THREE.CanvasTexture(k), { anisotropy: 8, wrapT: THREE.RepeatWrapping }));
    uploadSoon(t);
    return t;
  };
  const map = tex(c);
  map.colorSpace = THREE.SRGBColorSpace;
  return { map, bumpMap: tex(b) };
}

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

function frame(from: number, to: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [], rings = 4;
  const at = (x: number, k: number) => v(x, Math.cos(k) * hullRadius(x) * 0.985, Math.sin(k) * hullRadius(x) * 0.985);
  for (let i = 0; i <= rings; i++) {
    const x = from + ((to - from) * i) / rings;
    for (let j = 0; j < GORES; j++) parts.push(between(at(x, (j / GORES) * Math.PI * 2), at(x, ((j + 1) / GORES) * Math.PI * 2), i % rings ? 0.28 : 0.5, 1));
    if (i < rings) for (let j = 0; j < GORES; j += 2) {
      const x2 = from + ((to - from) * (i + 1)) / rings, a = (j / GORES) * Math.PI * 2;
      parts.push(between(at(x, a), at(x2, a), 0.3, 1), between(at(x, a), at(x2, a + (Math.PI * 4) / GORES), 0.12, 1));
    }
  }
  return mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)))!;
}

export function zeppelin(color: string): ModelFactory {
  const envMap = (MATERIALS.metal as THREE.MeshStandardMaterial).envMap;
  const cloth = new THREE.MeshStandardMaterial({ ...fabric(color), bumpScale: 3, roughness: 0.62, metalness: 0.08, envMap, side: THREE.DoubleSide });
  const plain = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.1, envMap }), white = new THREE.MeshStandardMaterial({ color: '#f2f1ea', roughness: 0.6, envMap });
  const charred = new THREE.MeshStandardMaterial({ color: 0x2a2624, roughness: 0.8, metalness: 0.4, envMap });
  const edges = Array.from({ length: CELLS + 1 }, (_, i) => (i === 0 ? HALF : i === CELLS ? -HALF : (cellAt(i - 1) + cellAt(i)) / 2));
  const skins = Array.from({ length: CELLS }, (_, i) => skin(edges[i + 1], edges[i])), frames = Array.from({ length: CELLS }, (_, i) => frame(edges[i + 1] + 0.3, edges[i] - 0.3));

  // Everything rigid, by material.
  const fixed = new Map<THREE.Material, THREE.BufferGeometry[]>();
  const add = (m: THREE.Material, ...g: THREE.BufferGeometry[]) => fixed.set(m, [...(fixed.get(m) ?? []), ...g]);
  const outline = (inset: number, from: number, to: number) => {
    const s = new THREE.Shape();
    s.moveTo(-52 - inset, from);
    s.quadraticCurveTo(-63, to * 0.72, -71 - inset, to - inset);
    s.lineTo(-83 + inset, to - inset);
    s.lineTo(-86 + inset, from + 2);
    s.lineTo(-86 + inset, from);
    return new THREE.ExtrudeGeometry(s, { depth: 0.9, bevelEnabled: true, bevelSize: 0.35, bevelThickness: 0.35, bevelSegments: 2, curveSegments: 10 }).translate(0, 0, -0.45);
  };
  for (let k = 0; k < 4; k++) {
    // The outline lies in x-y: turn it round the hull.
    add(plain, outline(0, 1, 20).rotateX((k * Math.PI) / 2));
    add(white, new THREE.BoxGeometry(4.5, 11, 1.75).translate(-81.3, 11.5, 0).rotateX((k * Math.PI) / 2)); // rudders and elevators
  }
  // Control car with its windows.
  const car = (x0: number, x1: number, z: number, w: number) => {
    const m = (x0 + x1) / 2, l = (x1 - x0) / 2;
    add(plain, new THREE.CapsuleGeometry(w, l * 2 - w * 2, 6, 20).rotateZ(Math.PI / 2).scale(1, 1, 1.05).translate(m, 0, z));
    add(MATERIALS.glass, new THREE.CapsuleGeometry(w * 1.02, l * 2 - w * 2.2, 6, 20).rotateZ(Math.PI / 2).scale(1, 1, 0.34).translate(m, 0, z + 0.35));
    add(MATERIALS.dark, new THREE.CapsuleGeometry(w * 1.008, l * 2 - w * 2.1, 6, 20).rotateZ(Math.PI / 2).scale(1, 1, 0.3).translate(m, 0, z + 0.35));
    for (let x = x0 + 1.5; x < x1 - 1; x += 1.6) add(MATERIALS.metal, new THREE.TorusGeometry(w * 1.03, 0.07, 6, 28).rotateY(Math.PI / 2).translate(x, 0, z));
    for (const s of [1, -1]) for (const x of [x0 + 2.5, x1 - 2.5]) add(MATERIALS.metal, between(v(x, s * 0.9, z + w * 0.7), v(x, s * 1.6, -hullRadius(x) + 0.8), 0.25, 1));
  };
  car(36, 54, -16.4, 1.7);
  add(plain, new THREE.CapsuleGeometry(1.5, 70, 4, 16).rotateZ(Math.PI / 2).translate(0, 0, -13.4)); // keel walkway
  const engines = SHAPES.zeppelin.engines;
  for (const { at: [x, y, z], radius: r, length: l } of engines) {
    add(plain, turned([[x - l - 1.6, 0.1], [x - l, r * 0.75], [x - l * 0.55, r], [x - 0.8, r * 0.92], [x - 0.25, r * 0.5]], [0, y, z], 32));
    for (const dx of [1.4, 4.4]) for (const k of [0.35, 0.95]) {
      const a = Math.atan2(-Math.sin(k), Math.sign(y) * Math.cos(k)), hr = hullRadius(x) - 0.3;
      add(MATERIALS.metal, between(v(x - dx, y, z), v(x - dx, Math.cos(a) * hr, Math.sin(a) * hr), 0.3, 0.5));
    }
  }
  for (const t of SPECS.zeppelin.turrets) {
    const p = v(...t.at), d = v(...t.dir).normalize();
    add(MATERIALS.dark, new THREE.CylinderGeometry(1.7, 1.9, 0.8, 24).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), d)).translate(p.x - d.x * 0.5, p.y - d.y * 0.5, p.z - d.z * 0.5));
    add(MATERIALS.glass, new THREE.SphereGeometry(1.4, 20, 14).translate(p.x, p.y, p.z));
    add(MATERIALS.leather, new THREE.SphereGeometry(0.4, 12, 10).translate(p.x, p.y, p.z));
    const side = v(1, 0, 0).cross(d).normalize();
    for (const k of [0.3, -0.3]) add(MATERIALS.metal, between(p.clone().addScaledVector(side, k), p.clone().addScaledVector(side, k).addScaledVector(d, 3.2), 0.13, 1));
  }
  const merged = [...fixed].map(([m, g]) => [m, mergeGeometries(g.map((q) => {
    const n = q.index ? q.toNonIndexed() : q;
    if (!n.getAttribute('uv')) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.getAttribute('position').count * 2), 2));
    return n;
  }))!] as const);
  const blade = mergeGeometries([0, 1, 2, 3].map((k) => new THREE.BoxGeometry(0.16, 0.5, 2.9).rotateZ(0.5).translate(0, 0, 1.5).rotateX((k * Math.PI) / 2)))!;
  const disc = new THREE.MeshBasicMaterial({ color: 0x20201c, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.DoubleSide }), circle = new THREE.CircleGeometry(3, 40).rotateY(Math.PI / 2);

  const create = (): PlaneModel => {
    const root = new THREE.Group();
    const solid = merged.map(([m, g]) => new THREE.Mesh(g, m));
    root.add(...solid);
    const shell = skins.map((g) => new THREE.Mesh(g, cloth)), bones = frames.map((g) => new THREE.Mesh(g, charred));
    for (const b of bones) b.visible = false;
    root.add(...shell, ...bones);
    const props = engines.map((e) => {
      const p = new THREE.Mesh(blade, MATERIALS.dark), d = new THREE.Mesh(circle, disc);
      p.position.set(...e.at);
      d.position.set(...e.at);
      root.add(p, d);
      return { p, d };
    });
    return {
      root,
      eye: v(52, 0, -16),
      burnCell(i) {
        shell[i].visible = false;
        bones[i].visible = true;
      },
      char() {
        for (const s of solid) s.material = charred;
        for (const { p, d } of props) {
          p.material = charred;
          d.visible = false;
        }
      },
      animate(s) {
        for (const { p, d } of props) {
          p.rotation.x += s.dt * (s.throttle > 0 ? 14 : 0.6);
          d.visible = s.throttle > 0;
        }
      },
    };
  };
  return Object.assign(create, {
    dispose() {
      for (const g of [...merged.map(([, g]) => g), ...skins, ...frames, blade, circle]) g.dispose();
      for (const t of [cloth.map!, cloth.bumpMap!]) {
        forgetUpload(t);
        t.dispose();
      }
      for (const m of [cloth, plain, white, charred, disc]) m.dispose();
    },
  });
}
