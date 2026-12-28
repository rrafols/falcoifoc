// Wheels, about their own middle, with the axle along y and the outside at +y.
import * as THREE from 'three';
import { ball, box, lathe, Parts, tube, type P2, type P3 } from './kit';

export interface WheelSpec {
  /** Of the tyre, and its width, m. */
  r: number;
  w: number;
  /** Of the rim. */
  rim: number;
  kind: 'wire' | 'disc' | 'spokes' | 'truck' | 'bike';
  /** Two tyres side by side. */
  twin?: boolean;
  paint?: 'paint' | 'second' | 'guard' | 'black' | 'chrome' | 'steel' | 'wood';
  spokes?: number;
}

function tyre(p: Parts, { r, w, rim }: WheelSpec, y: number): void {
  const h = w / 2, d = r - rim, groove = Math.min(0.008, d * 0.07);
  const side: P2[] = [[-h * 0.55, rim - 0.004], [-h * 0.72, rim + d * 0.08], [-h * 0.78, rim + d * 0.1], [-h * 0.8, rim + d * 0.16], [-h * 0.96, rim + d * 0.4], [-h, rim + d * 0.55], [-h * 0.94, rim + d * 0.76], [-h * 0.8, r - d * 0.09]];
  const tread: P2[] = [];
  // Ribs round it, with grooves between them.
  for (let i = 0; i < 5; i++) {
    const a = -0.72 + (i * 1.44) / 5, b = a + 1.44 / 5, crown = (k: number) => r - d * 0.1 * k * k;
    tread.push([h * (a + 0.03), crown(a) - groove], [h * (a + 0.05), crown(a)], [h * (b - 0.05), crown(b)], [h * (b - 0.03), crown(b) - groove]);
  }
  p.add('rubber', lathe([...side, ...tread, ...side.map(([a, b]): P2 => [-a, b]).reverse()], [0, y, 0], 'y', 56));
  // Blocks on the shoulders.
  const n = Math.round((r * Math.PI * 2) / 0.055);
  for (let i = 0; i < n; i++) for (const s of [1, -1]) {
    const a = ((i + (s > 0 ? 0 : 0.5)) / n) * Math.PI * 2, b = box([0, y + s * h * 0.8, r - d * 0.105], [0.03, h * 0.26, d * 0.1], 0).rotateY(0);
    p.add('rubber', b.applyMatrix4(new THREE.Matrix4().makeRotationY(a)));
  }
  // Valve.
  p.add('brass', tube([[rim - 0.004, y + h * 0.5, 0], [rim - 0.03, y + h * 0.7, 0]], 0.004, 5));
}
const rimOf = (p: Parts, s: WheelSpec, y: number, stuff: 'paint' | 'second' | 'guard' | 'black' | 'chrome' | 'steel' | 'wood') => {
  const h = s.w * 0.36, r = s.rim;
  p.add(stuff === 'wood' ? 'steel' : stuff, lathe([[-h * 1.12, r + 0.012], [-h, r + 0.014], [-h * 0.9, r], [-h * 0.55, r - 0.006], [-h * 0.4, r - 0.026], [h * 0.4, r - 0.026], [h * 0.55, r - 0.006], [h * 0.9, r], [h, r + 0.014], [h * 1.12, r + 0.012], [h * 1.02, r + 0.004], [h * 0.8, r - 0.012], [h * 0.45, r - 0.034], [-h * 0.45, r - 0.034], [-h * 0.8, r - 0.012], [-h * 1.02, r + 0.004], [-h * 1.12, r + 0.012]], [0, y, 0], 'y', 56));
};

export function wheel(s: WheelSpec): Parts {
  const p = new Parts(), { rim, w } = s, stuff = s.paint ?? 'black', out = s.twin ? w * 0.56 : 0;
  for (const y of s.twin ? [out, -out] : [0]) tyre(p, s, y), rimOf(p, s, y, stuff);
  const around = (n: number, r: number, f: (at: P3, a: number) => void) => { for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; f([Math.cos(a) * r, 0, Math.sin(a) * r], a); } };
  // The drum of the brake behind it.
  if (s.kind !== 'bike') p.add('dark', lathe([[-w * 0.62, 0.02], [-w * 0.6, rim * 0.72], [-w * 0.2, rim * 0.74], [-w * 0.16, rim * 0.6], [-w * 0.12, 0.02]], [0, out, 0], 'y', 32));
  if (s.kind === 'wire' || s.kind === 'bike') {
    const n = s.spokes ?? 60, hub = s.kind === 'bike' ? 0.05 : rim * 0.24, wide = s.kind === 'bike' ? w * 0.42 : w * 0.5;
    p.add('steel', lathe([[-wide, 0.02], [-wide, hub], [-wide * 0.8, hub], [-wide * 0.7, hub * 0.7], [wide * 0.7, hub * 0.6], [wide * 0.8, hub * 0.86], [wide, hub * 0.86], [wide * 1.05, hub * 0.6], [wide * 1.1, 0.01]], [0, 0, 0], 'y', 28));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, front = i % 2 ? 1 : -1, lead = (i % 4 < 2 ? 1 : -1) * 0.34, r0 = hub * (front > 0 ? 0.84 : 0.98);
      p.add(stuff === 'black' ? 'black' : 'chrome', tube([[Math.cos(a + lead) * r0, front * wide * 0.9, Math.sin(a + lead) * r0], [Math.cos(a) * (rim - 0.028), front * w * 0.08, Math.sin(a) * (rim - 0.028)]], 0.0024, 4));
    }
    if (s.kind === 'wire') {
      // The nut in the middle, with two ears.
      p.add('chrome', lathe([[w * 0.5, 0.045], [w * 0.62, 0.044], [w * 0.7, 0.036], [w * 0.78, 0.03], [w * 0.8, 0.001]], [0, 0, 0], 'y', 24)).add('chrome', box([0, w * 0.68, 0], [0.13, 0.014, 0.024], 0.006));
    }
  } else if (s.kind === 'spokes') {
    const n = s.spokes ?? 12;
    around(n, 1, (_, a) => p.add(stuff, new THREE.CylinderGeometry(0.017, 0.024, rim - 0.07, 10).scale(1, 1, 0.75).translate(0, (rim - 0.07) / 2 + 0.045, 0).rotateX(Math.PI / 2).applyMatrix4(new THREE.Matrix4().makeRotationY(a)).translate(0, w * 0.1, 0)));
    p.add(stuff === 'wood' ? 'steel' : stuff, lathe([[-w * 0.1, 0.09], [w * 0.22, 0.088], [w * 0.28, 0.07], [w * 0.3, 0.04]], [0, 0, 0], 'y', 28)).add('chrome', lathe([[w * 0.26, 0.052], [w * 0.5, 0.05], [w * 0.6, 0.04], [w * 0.64, 0.001]], [0, 0, 0], 'y', 28));
    around(6, 0.07, (at) => p.add('steel', lathe([[w * 0.24, 0.008], [w * 0.34, 0.008], [w * 0.36, 0.001]], [at[0], 0, at[2]], 'y', 6)));
  } else {
    // Pressed steel: dished, with holes to let the brakes breathe.
    const deep = s.kind === 'truck' ? -w * 0.3 : w * 0.06, y = out, r = rim - 0.03;
    p.add(stuff, lathe([[y + w * 0.02, r], [y + deep * 0.4 + w * 0.05, r * 0.92], [y + deep + w * 0.16, r * 0.78], [y + deep + w * 0.2, r * 0.66], [y + deep + w * 0.08, r * 0.5], [y + deep + w * 0.08, r * 0.3], [y + deep + w * 0.14, r * 0.26]], [0, 0, 0], 'y', 48));
    const holes = s.kind === 'truck' ? 6 : 10;
    around(holes, r * 0.84, (at) => p.add('dark', ball([at[0], y + deep * 0.75 + w * 0.12, at[2]], s.kind === 'truck' ? [0.032, 0.012, 0.032] : [0.017, 0.008, 0.017], 10)));
    around(s.kind === 'truck' ? 8 : 5, r * 0.4, (at) => p.add('steel', lathe([[0, 0.011], [0.014, 0.011], [0.018, 0.007], [0.019, 0.001]], [at[0], y + deep + w * 0.08, at[2]], 'y', 6)));
    if (s.kind === 'truck') p.add('dark', lathe([[y + deep, 0.09], [y + deep + 0.12, 0.085], [y + deep + 0.14, 0.06], [y + deep + 0.145, 0.001]], [0, 0, 0], 'y', 24));
    else p.add('chrome', lathe([[y + deep + w * 0.1, r * 0.34], [y + deep + w * 0.26, r * 0.33], [y + deep + w * 0.38, r * 0.22], [y + deep + w * 0.42, 0.001]], [0, 0, 0], 'y', 32));
  }
  return p;
}
