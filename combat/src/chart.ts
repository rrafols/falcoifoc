// Where a point of an aircraft falls on the small drawing of it in the corner (hud.ts), which is the same for all of them:
// by its place on the wing, the tail or the fuselage, not in metres. The same as ios/Packages/Core/Sources/Core/Chart.swift.
import { SHAPES, type WingShape } from './planes/shapes';
import type { PlaneId } from './planes/specs';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** Front and rear edge of a wing at a share of the semi-span. */
function edges(w: WingShape, f: number): [number, number] {
  const st = w.stations;
  let i = 1;
  while (i < st.length - 1 && st[i][0] < f) i++;
  const a = st[i - 1], b = st[i], k = clamp((f - a[0]) / (b[0] - a[0]), 0, 1), front = w.x - (a[1] + (b[1] - a[1]) * k);
  return [front, front - (a[2] + (b[2] - a[2]) * k) * w.chord];
}

/** Body frame, m -> across and down from the middle of the drawing, nose up. */
export function onChart(id: PlaneId, x: number, y: number, z: number): [number, number] {
  const s = SHAPES[id], side = y > 0 ? -1 : 1, off = Math.abs(y);
  const wing = s.wings.reduce((a, w) => (Math.abs(w.z - z) < Math.abs(a.z - z) ? w : a)), t = s.tailplane;
  const half = s.fuselage.reduce((a, f) => Math.max(a, f[1]), 0) * 1.05;
  if (t && x < t.x && (off > half * 0.3 || x < t.x - t.chord)) return [side * clamp(off / t.semispan, 0, 0.95) * 15, clamp(34 + ((t.x - x) / t.chord) * 5, 34, 38)];
  if (off > half) {
    const f = clamp(off / wing.semispan, 0, 0.98), [front, rear] = edges(wing, f), a = 5 + clamp((off - half) / (wing.semispan - half), 0, 0.98) * 35;
    // The edges of the drawing there.
    const out = a > 29.5, k = out ? (a - 29.5) / 10.5 : (a - 5) / 24.5, top = out ? -9.1 + 2.1 * k : -14 + 4.9 * k, end = out ? 0.6 - 0.6 * k : 2 - 1.4 * k;
    return [side * a, top + (end - top) * clamp((front - x) / (front - rear), 0.08, 0.92)];
  }
  const [front, rear] = edges(s.wings[0], 0), nose = Math.max(...s.fuselage.map((f) => f[0]), ...s.engines.filter((e) => !e.at[1]).map((e) => e.at[0]), front + 0.1), end = Math.min(...s.fuselage.map((f) => f[0]), rear - 0.2);
  const stops = [[nose, -30], [front, -14], [rear, 2], ...(t && t.x < rear - 0.1 && t.x > end + 0.1 ? [[t.x, 28]] : []), [end, 37]];
  let i = 1;
  while (i < stops.length - 1 && stops[i][0] > x) i++;
  const [p, q] = [stops[i - 1], stops[i]];
  return [side * clamp(off / half, 0, 1) * 3, p[1] + (q[1] - p[1]) * clamp((p[0] - x) / (p[0] - q[0]), 0, 1)];
}
