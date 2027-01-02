// Shapes made of flat pieces with a colour, for both games. Without three.js, that this folder doesn't have.
const { PI, cos, sin, hypot } = Math;
/** From sRGB to linear. */
const linear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

export type P3 = readonly [number, number, number];
/** Triangles with a colour and how much they are glass (lit from inside at night). */
export class Mould {
  readonly at: number[] = [];
  readonly paint: number[] = [];
  readonly glass: number[] = [];
  quad(a: P3, b: P3, c: P3, d: P3, hex: number, shade = [1, 1, 1, 1], glass = 0): void {
    const [r, g, b2] = [16, 8, 0].map((k) => linear(((hex >> k) & 255) / 255));
    const p = [a, b, c, d];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      this.at.push(...p[k]);
      this.paint.push(r * shade[k], g * shade[k], b2 * shade[k]);
      this.glass.push(glass);
    }
  }
  /** Turned round an upright axis: radius at each height; `sides` flat ones; `glass`: which of them are slits, by their side and row. */
  tower(x: number, y: number, rows: readonly (readonly [z: number, r: number])[], sides: number, hex: number, turn = 0, slit?: (side: number, row: number) => boolean): void {
    const p = (i: number, [z, r]: readonly [number, number]): P3 => [x + r * cos(turn + (i / sides) * 2 * PI), y + r * sin(turn + (i / sides) * 2 * PI), z];
    for (let j = 1; j < rows.length; j++) for (let i = 0; i < sides; i++) {
      const dark = slit?.(i, j) ?? false, k = 0.9 + 0.1 * ((i * 7 + j * 3) % 5) / 4;
      const a = p(i, rows[j - 1]), b = p(i + 1, rows[j - 1]), c = p(i + 1, rows[j]), d = p(i, rows[j]);
      this.quad(a, b, c, d, hex, [k, k, k, k]);
      if (!dark) continue;
      // The slit, a little in front of the wall: half as wide, with its top and bottom left out.
      const o = [cos(turn + ((i + 0.5) / sides) * 2 * PI) * 0.06, sin(turn + ((i + 0.5) / sides) * 2 * PI) * 0.06], q = (u: number, v: number): P3 => {
        const e = (m: 0 | 1 | 2) => (a[m] * (1 - u) + b[m] * u) * (1 - v) + (d[m] * (1 - u) + c[m] * u) * v;
        return [e(0) + o[0], e(1) + o[1], e(2)];
      };
      this.quad(q(0.27, 0.14), q(0.73, 0.14), q(0.73, 0.82), q(0.27, 0.82), 0x2b2622, [1, 1, 1, 1], 0.35);
    }
  }
  /** Centre, half sizes, turn; its foot darker by `foot`. */
  box(x: number, y: number, z0: number, z1: number, u: number, v: number, turn: number, hex: number, foot = 0.8): void {
    const c = cos(turn), s = sin(turn), q = (a: number, b: number, z: number): P3 => [x + a * u * c - b * v * s, y + a * u * s + b * v * c, z], e = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    for (let i = 0; i < 4; i++) { const [a, b] = e[i], [d, f] = e[(i + 1) % 4]; this.quad(q(a, b, z0), q(d, f, z0), q(d, f, z1), q(a, b, z1), hex, [foot, foot, 1, 1]); }
    this.quad(q(-1, -1, z1), q(1, -1, z1), q(1, 1, z1), q(-1, 1, z1), hex);
    this.quad(q(-1, 1, z0), q(1, 1, z0), q(1, -1, z0), q(-1, -1, z0), hex, [0.5, 0.5, 0.5, 0.5]);
  }
  /** A bar from one place to another. */
  rod(a: P3, b: P3, r: number, hex: number, sides = 4): void {
    const unit = ([x, y, z]: P3): P3 => { const l = hypot(x, y, z); return [x / l, y / l, z / l]; }, cross = (m: P3, n: P3): P3 => [m[1] * n[2] - m[2] * n[1], m[2] * n[0] - m[0] * n[2], m[0] * n[1] - m[1] * n[0]];
    const d = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]), u = cross([0, 0, 1], d), x = hypot(...u) < 0.01 ? ([1, 0, 0] as const) : unit(u), y = cross(d, x);
    const p = (o: P3, i: number): P3 => { const t = (i / sides) * 2 * PI + PI / 4, c = cos(t) * r, s = sin(t) * r; return [o[0] + x[0] * c + y[0] * s, o[1] + x[1] * c + y[1] * s, o[2] + x[2] * c + y[2] * s]; };
    for (let i = 0; i < sides; i++) this.quad(p(a, i), p(a, i + 1), p(b, i + 1), p(b, i), hex);
  }
}
