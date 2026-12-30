// Geometry helpers for the coded aircraft: lofted bodies and airfoil surfaces.
import * as THREE from 'three';

/**
 * Builds a surface through rings of points (all the same length, each a closed loop), with
 * optional end caps. Faces are oriented outwards by majority vote, so ring direction doesn't matter.
 */
export function loft(rings: THREE.Vector3[][], opts: { capStart?: boolean; capEnd?: boolean; uv?: (i: number, j: number) => [number, number] } = {}) {
  const m = rings[0].length;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  rings.forEach((ring, i) =>
    ring.forEach((p, j) => {
      pos.push(p.x, p.y, p.z);
      uv.push(...(opts.uv ? opts.uv(i, j) : [i / (rings.length - 1), j / m]));
    }),
  );
  const v = (k: number) => new THREE.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
  const centroid = (ring: THREE.Vector3[]) => ring.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(ring.length);
  const centres = rings.map(centroid);

  // Adds triangles, flipped as a group if most of them face towards `inside(tri)`.
  const group = (tris: [number, number, number][], inside: (t: [number, number, number]) => THREE.Vector3) => {
    let vote = 0;
    for (const t of tris) {
      const [a, b, c] = t.map(v);
      const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
      const mid = a.clone().add(b).add(c).divideScalar(3);
      vote += Math.sign(n.dot(mid.sub(inside(t))));
    }
    for (const t of tris) idx.push(...(vote >= 0 ? t : [t[0], t[2], t[1]]));
  };

  const sides: [number, number, number][] = [];
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < m; j++) {
      const a = i * m + j, b = (i + 1) * m + j, c = (i + 1) * m + ((j + 1) % m), d = i * m + ((j + 1) % m);
      sides.push([a, b, c], [a, c, d]);
    }
  }
  group(sides, (t) => centres[Math.floor(t[0] / m)].clone().lerp(centres[Math.min(rings.length - 1, Math.floor(t[0] / m) + 1)], 0.5));

  const cap = (i: number, towards: number) => {
    const c = pos.length / 3;
    const ctr = centres[i];
    pos.push(ctr.x, ctr.y, ctr.z);
    uv.push(...(opts.uv ? opts.uv(i, 0) : [i / (rings.length - 1), 0]));
    const tris: [number, number, number][] = [];
    for (let j = 0; j < m; j++) tris.push([c, i * m + j, i * m + ((j + 1) % m)]);
    // "Inside" is a point towards the neighbouring ring.
    const inner = ctr.clone().lerp(centres[towards], 0.5);
    group(tris, () => inner);
  };
  if (opts.capStart) cap(0, 1);
  if (opts.capEnd) cap(rings.length - 1, rings.length - 2);

  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** NACA 4-digit airfoil loop between chord stations a…b (0 = leading edge): [u, z/chord][]. */
export function airfoil(camber: number, camberPos: number, thick: number, a = 0, b = 1, n = 14): [number, number][] {
  const yt = (x: number) =>
    5 * thick * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  const yc = (x: number) =>
    camber === 0
      ? 0
      : x < camberPos
        ? (camber / camberPos ** 2) * (2 * camberPos * x - x * x)
        : (camber / (1 - camberPos) ** 2) * (1 - 2 * camberPos + 2 * camberPos * x - x * x);
  // Cosine spacing clusters points at the leading edge.
  const us = Array.from({ length: n }, (_, i) => a + (b - a) * (a === 0 ? (1 - Math.cos((i / (n - 1)) * Math.PI)) / 2 : i / (n - 1)));
  const upper = us.map((u) => [u, yc(u) + yt(u)] as [number, number]).reverse(); // b → a
  const lower = us.slice(a === 0 ? 1 : 0).map((u) => [u, yc(u) - yt(u)] as [number, number]); // a → b
  // At a sharp trailing edge the two surfaces meet: drop the duplicate.
  if (b === 1) lower.pop();
  return [...upper, ...lower];
}

export interface Station {
  s: number; // span position
  le: number; // leading edge x
  chord: number;
  off: number; // offset across the span plane (dihedral height for wings, 0 for fins)
  tScale?: number; // thickness multiplier (rounded tips)
}

/**
 * A lifting surface from airfoil stations. `place(x, s, t)` maps chordwise x, span s and
 * thickness offset t (metres) into the body frame. Coordinates may be made relative to a hinge.
 */
export function surface(
  stations: Station[],
  foil: [number, number][],
  place: (x: number, s: number, t: number) => THREE.Vector3,
) {
  const rings = stations.map((st) =>
    foil.map(([u, z]) => place(st.le - u * st.chord, st.s, st.off + z * st.chord * (st.tScale ?? 1))),
  );
  return loft(rings, { capStart: true, capEnd: true });
}
