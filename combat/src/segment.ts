import type * as THREE from 'three';

/** Where a segment a→b enters a box centred on `c` with half extents `h`, as a fraction of it, or null. */
export function segmentBox(a: THREE.Vector3, b: THREE.Vector3, cx: number, hx: number, hy: number, hz: number, cz = 0): number | null {
  let t0 = 0, t1 = 1;
  const test = (p: number, d: number, h: number) => {
    if (Math.abs(d) < 1e-9) return Math.abs(p) <= h;
    let u = (-h - p) / d, w = (h - p) / d;
    if (u > w) [u, w] = [w, u];
    t0 = Math.max(t0, u);
    t1 = Math.min(t1, w);
    return t0 <= t1;
  };
  return test(a.x - cx, b.x - a.x, hx) && test(a.y, b.y - a.y, hy) && test(a.z - cz, b.z - a.z, hz) ? t0 : null;
}

/**
 * Closest approach of two bars, each given by its centre, unit direction and half length.
 * Returns the distance and where it is along each (m from its centre).
 */
export function barsApart(p: THREE.Vector3, d: THREE.Vector3, h: number, q: THREE.Vector3, e: THREE.Vector3, k: number, out: { s: number; t: number }): number {
  const rx = p.x - q.x, ry = p.y - q.y, rz = p.z - q.z;
  const b = d.x * e.x + d.y * e.y + d.z * e.z, c = d.x * rx + d.y * ry + d.z * rz, f = e.x * rx + e.y * ry + e.z * rz;
  const clamp = (x: number, m: number) => Math.max(-m, Math.min(m, x)), den = 1 - b * b;
  let s = den > 1e-6 ? clamp((b * f - c) / den, h) : 0;
  const t = clamp(b * s + f, k);
  s = clamp(b * t - c, h);
  out.s = s;
  out.t = t;
  return Math.hypot(rx + d.x * s - e.x * t, ry + d.y * s - e.y * t, rz + d.z * s - e.z * t);
}
