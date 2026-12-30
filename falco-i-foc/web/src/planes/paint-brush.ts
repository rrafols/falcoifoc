// Draws on the three sheets at the same time (colours, relief, and what the surface is like), in metres of the
// aircraft but with widths in texels, so that a joint is as thin on a bomber's side as on its wing.
import type { P2, Zone } from './paint-map';
import type { Tile, Worn } from './paint-tiles';

export type Sheet = OffscreenCanvasRenderingContext2D;

/** Lines of a kind, collected to be drawn at once: many short strokes are slow. */
interface Lines {
  joints: Path2D;
  gaps: Path2D;
  flush: Path2D;
  raised: Path2D;
  screws: Path2D;
  tapes: Path2D;
}
const lines = (): Lines => ({ joints: new Path2D(), gaps: new Path2D(), flush: new Path2D(), raised: new Path2D(), screws: new Path2D(), tapes: new Path2D() });

export class Brush {
  private todo = lines();
  constructor(readonly g: Sheet, readonly relief: Sheet, readonly surf: Sheet, readonly rnd: () => number) {}

  /** Points of the aircraft on the sheet. Straight lines bend where the scale changes, so a point is put there. */
  private place(z: Zone, pts: P2[]): P2[] {
    const out: P2[] = [];
    pts.forEach((p, i) => {
      const q = pts[i - 1];
      if (q && (q[0] < z.knot) !== (p[0] < z.knot)) out.push([z.x(z.knot), z.y(q[1] + ((p[1] - q[1]) * (z.knot - q[0])) / (p[0] - q[0]))]);
      out.push([z.x(p[0]), z.y(p[1])]);
    });
    return out;
  }
  private trace(path: Path2D, pts: P2[], close = false): void {
    pts.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
    if (close) path.closePath();
  }
  shape(z: Zone, pts: P2[]): Path2D {
    const path = new Path2D();
    this.trace(path, this.place(z, pts), true);
    return path;
  }
  each(draw: (c: Sheet, which: 0 | 1 | 2) => void): void {
    draw(this.g, 0), draw(this.relief, 1), draw(this.surf, 2);
  }
  /** Draws only inside an outline, or inside the zone. */
  within(z: Zone, pts: P2[] | null, draw: () => void): void {
    const path = pts && this.shape(z, pts);
    this.each((c) => {
      c.save();
      c.beginPath();
      c.rect(...z.box);
      c.clip();
      if (path) c.clip(path);
    });
    draw();
    this.each((c) => c.restore());
  }

  /** A joint between two panels, with rivets on one side or both. */
  joint(z: Zone, pts: P2[], rivets: 0 | 1 | 2 = 2, raised = false): void {
    const p = this.place(z, pts);
    this.trace(this.todo.joints, p);
    const off = 4.2;
    if (rivets > 0) this.beside(p, off, raised);
    if (rivets > 1) this.beside(p, -off, raised);
  }
  /** The slit round a moving part. */
  gap(z: Zone, pts: P2[]): void {
    this.trace(this.todo.gaps, this.place(z, pts));
  }
  /** A row of rivets without a joint: a rib or a stringer underneath. */
  row(z: Zone, pts: P2[], raised = false): void {
    this.trace(raised ? this.todo.raised : this.todo.flush, this.place(z, pts));
  }
  tape(z: Zone, pts: P2[]): void {
    this.trace(this.todo.tapes, this.place(z, pts));
  }
  private beside(p: P2[], d: number, raised: boolean): void {
    const out = p.map(([x, y], i): P2 => {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      return [x - ((b[1] - a[1]) / l) * d, y + ((b[0] - a[0]) / l) * d];
    });
    this.trace(raised ? this.todo.raised : this.todo.flush, out);
  }
  /** A cover: its outline, fasteners inside it, and paint of its own. */
  hatch(z: Zone, pts: P2[], screws = true): void {
    const p = this.place(z, pts), n = p.length, path = new Path2D();
    this.trace(path, p, true);
    this.todo.joints.addPath(path);
    const v = this.rnd() - 0.5;
    this.g.fillStyle = v > 0 ? `rgba(255,250,236,${(v * 0.2).toFixed(3)})` : `rgba(0,0,0,${(-v * 0.24).toFixed(3)})`;
    this.g.fill(path);
    if (!screws) return;
    // Towards the middle by a few texels.
    const cx = p.reduce((s, q) => s + q[0], 0) / n, cy = p.reduce((s, q) => s + q[1], 0) / n;
    this.trace(this.todo.screws, p.map(([x, y]): P2 => [x + Math.sign(cx - x) * Math.min(3.6, Math.abs(cx - x) * 0.4), y + Math.sign(cy - y) * Math.min(3.6, Math.abs(cy - y) * 0.4)]), true);
  }
  round(z: Zone, x: number, y: number, r: number): P2[] {
    // Round on the aircraft, whatever the scale; never smaller than a few texels.
    const rx = Math.max(r, 3.2 / z.kx(x)), ry = Math.max(r, 3.2 / Math.abs(z.ky));
    return Array.from({ length: 14 }, (_, i): P2 => [x + rx * Math.cos((i / 7) * Math.PI), y + ry * Math.sin((i / 7) * Math.PI)]);
  }

  /** Draws what has been collected. */
  flush(): void {
    const { joints, gaps, flush, raised, screws, tapes } = this.todo, { g, relief, surf } = this;
    this.todo = lines();
    const stroke = (c: Sheet, path: Path2D, style: string, width: number, dash: number[] = [], dx = 0, dy = 0) => {
      c.strokeStyle = style;
      c.lineWidth = width;
      c.setLineDash(dash);
      if (dx || dy) c.translate(dx, dy);
      c.stroke(path);
      if (dx || dy) c.translate(-dx, -dy);
    };
    this.each((c) => ((c.lineJoin = 'round'), (c.lineCap = 'butt')));
    const flat = [1.7, 6.3], domed = [2.3, 6.7], screw = [2.4, 8.6];
    // Tapes over the ribs, with their stitches.
    stroke(g, tapes, 'rgba(255,255,255,0.03)', 6);
    stroke(relief, tapes, 'rgba(255,255,255,0.11)', 6);
    stroke(relief, tapes, 'rgba(255,255,255,0.32)', 2.4, [2.4, 8]);
    stroke(g, tapes, 'rgba(0,0,0,0.12)', 1.8, [2, 8.4]);
    // Joints: dirt round them, the groove, and the lip of the sheet that lies on top.
    stroke(g, joints, 'rgba(12,10,8,0.055)', 7);
    stroke(g, joints, 'rgba(255,255,255,0.16)', 1, [], -1.1, 1.1);
    stroke(g, joints, 'rgba(8,8,10,0.5)', 1.25);
    stroke(relief, joints, '#929292', 1.6, [], -1.3, 1.3);
    stroke(relief, joints, '#565656', 1.5);
    stroke(surf, joints, '#00b000', 2);
    // Rivets sunk into the skin, and those that stick out.
    stroke(g, flush, 'rgba(0,0,0,0.2)', 1.7, flat);
    stroke(relief, flush, '#6c6c6c', 1.9, flat);
    stroke(g, raised, 'rgba(0,0,0,0.26)', 2.3, domed, -0.6, 0.8);
    stroke(g, raised, 'rgba(255,255,255,0.13)', 1.8, domed);
    stroke(relief, raised, '#aeaeae', 2.3, domed);
    // Moving parts.
    stroke(g, gaps, 'rgba(10,9,8,0.1)', 9);
    stroke(g, gaps, 'rgba(255,255,255,0.2)', 1.2, [], -1.8, 1.8);
    stroke(g, gaps, 'rgba(5,5,6,0.78)', 2.5);
    stroke(relief, gaps, '#343434', 2.8);
    stroke(surf, gaps, '#00c000', 3);
    stroke(g, screws, 'rgba(0,0,0,0.42)', 2.4, screw);
    stroke(g, screws, 'rgba(255,255,255,0.2)', 1, [1, 10], -0.7, 0.7);
    stroke(relief, screws, '#646464', 2.4, screw);
    stroke(surf, screws, '#4070a0', 2.4, screw);
    this.each((c) => c.setLineDash([]));
  }

  /** Cloth over ribs that run along the airflow: it hangs between them. `at`: where one of the ribs is. */
  cloth(z: Zone, pts: P2[], gap: number, at = 0, taped = true): void {
    const ys = pts.map((p) => p[1]), xs = pts.map((p) => p[0]), px = Math.max(gap * Math.abs(z.ky), 9), step = px / Math.abs(z.ky);
    const lo = Math.min(...ys), hi = Math.max(...ys), left = z.x(Math.min(...xs)), wide = z.x(Math.max(...xs)) - left, high = px * Math.max(1, Math.round((hi - lo) / step) + 2);
    const sag = (c: Sheet, stops: [number, string][]) => {
      const grad = c.createLinearGradient(0, 0, 0, px);
      for (const [k, s] of stops) grad.addColorStop(k, s), grad.addColorStop(1 - k, s);
      return grad;
    };
    this.within(z, pts, () => {
      this.surf.fillStyle = '#009800';
      this.surf.fillRect(left, Math.min(z.y(lo), z.y(hi)), wide, Math.abs(z.y(hi) - z.y(lo)));
      const hollow = sag(this.relief, [[0, '#9a9a9a'], [0.1, '#8a8a8a'], [0.3, '#787878'], [0.5, '#727272']]), shade = sag(this.g, [[0, 'rgba(255,255,255,0.035)'], [0.14, 'rgba(255,255,255,0)'], [0.5, 'rgba(0,0,0,0.055)']]);
      const first = Math.floor((lo - at) / step), rows = Math.ceil(high / px) + 1;
      for (let i = 0; i < rows; i++) {
        const y = z.y(at + (first + i) * step), top = z.ky > 0 ? y : y - px;
        for (const [c, fill] of [[this.relief, hollow], [this.g, shade]] as const) {
          c.translate(0, top);
          c.fillStyle = fill;
          c.fillRect(left, 0, wide, px);
          c.translate(0, -top);
        }
      }
    });
    if (!taped || px < 16) return;
    // Tapes only as far as the cloth goes: where each rib enters and leaves the outline.
    for (let y = at + Math.ceil((lo - at) / step) * step; y < hi; y += step) {
      const cuts: number[] = [];
      pts.forEach((p, i) => {
        const q = pts[(i + 1) % pts.length];
        if (p[1] <= y !== q[1] <= y) cuts.push(p[0] + ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]));
      });
      cuts.sort((a, b) => a - b);
      for (let i = 0; i + 1 < cuts.length; i += 2) this.tape(z, [[cuts[i], y], [cuts[i + 1], y]]);
    }
  }

  /** Corrugated sheet, like the skin of a Junkers. */
  waves(z: Zone, pts: P2[], pitch: number): void {
    const ys = pts.map((p) => z.y(p[1])), xs = pts.map((p) => z.x(p[0])), px = Math.max(pitch * Math.abs(z.ky), 7), y0 = Math.min(...ys), y1 = Math.max(...ys), x0 = Math.min(...xs), wide = Math.max(...xs) - x0;
    this.within(z, pts, () => {
      const wave = (c: Sheet, stops: string[]) => {
        const t = new OffscreenCanvas(4, 32), q = t.getContext('2d', { willReadFrequently: true })!, grad = q.createLinearGradient(0, 0, 0, 32);
        stops.forEach((s, i) => grad.addColorStop(i / (stops.length - 1), s));
        q.fillStyle = grad;
        q.fillRect(0, 0, 4, 32);
        const p = c.createPattern(t, 'repeat')!;
        p.setTransform(new DOMMatrix([1, 0, 0, px / 32, 0, 0]));
        c.fillStyle = p;
        c.fillRect(x0, y0, wide, y1 - y0);
      };
      wave(this.relief, ['#a2a2a2', '#969696', '#7a7a7a', '#686868', '#7a7a7a', '#969696', '#a2a2a2']);
      wave(this.g, ['rgba(255,255,255,0.07)', 'rgba(0,0,0,0.02)', 'rgba(0,0,0,0.2)', 'rgba(0,0,0,0.02)', 'rgba(255,255,255,0.07)']);
    });
  }

  /** Louvres or a grille. */
  slots(z: Zone, x: number, y: number, w: number, h: number, n: number): void {
    const x0 = z.x(x), x1 = z.x(x + w), y0 = Math.min(z.y(y), z.y(y + h)), y1 = Math.max(z.y(y), z.y(y + h));
    // Across the longer side.
    const along = x1 - x0 > y1 - y0, step = (along ? x1 - x0 : y1 - y0) / n;
    for (let i = 0; i < n; i++) {
      const at = i * step, rect = (from: number, share: number): [number, number, number, number] => (along ? [x0 + at + from * step, y0, step * share, y1 - y0] : [x0, y0 + at + from * step, x1 - x0, step * share]);
      this.each((c, k) => {
        c.fillStyle = ['rgba(6,7,8,0.74)', '#303030', '#00b000'][k];
        c.fillRect(...rect(0.15, 0.45));
        c.fillStyle = ['rgba(255,255,255,0.2)', '#a6a6a6', '#008000'][k];
        c.fillRect(...rect(0.62, 0.22));
      });
    }
    this.joint(z, [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], 0);
  }

  /** Smoke, soot or oil from (x, y) back. Colours only, and a rougher surface. */
  smoke(z: Zone, tile: Tile, x: number, y: number, length: number, width: number, strength: number): void {
    const front = z.x(x), back = z.x(x - length), h = Math.max(2, width * Math.abs(z.ky)), top = z.y(y) - h / 2;
    this.g.globalAlpha = Math.min(1, strength);
    this.g.drawImage(tile, back, top, front - back, h);
    this.g.globalAlpha = 1;
  }
  /** Thin lines of oil or water carried back. */
  runs(z: Zone, x: number, y: number, wide: number, length: number, n: number, colour: string, strength: number): void {
    const { g, rnd } = this;
    for (let i = 0; i < n; i++) {
      const x0 = x - rnd() * length * 0.15, y0 = y + (rnd() - 0.5) * wide, l = length * (0.25 + 0.75 * rnd()), a = z.x(x0), b = z.x(x0 - l), t = Math.max(0.9, (0.004 + rnd() * 0.012) * Math.abs(z.ky)), py = z.y(y0), dy = z.y(y0 + (rnd() - 0.5) * 0.06 * l) - py;
      const grad = g.createLinearGradient(a, 0, b, 0);
      grad.addColorStop(0, colour), grad.addColorStop(0.35, colour), grad.addColorStop(1, `${colour}00`);
      g.fillStyle = grad;
      g.globalAlpha = strength * (0.35 + 0.65 * rnd());
      g.beginPath();
      g.moveTo(a, py - t / 2);
      g.lineTo(a, py + t / 2);
      g.lineTo(b, py + dy + t);
      g.lineTo(b, py + dy - t);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  private each3(worn: Worn, draw: (c: Sheet, tile: Tile) => void): void {
    draw(this.g, worn.colour), draw(this.relief, worn.relief), draw(this.surf, worn.surf);
  }
  /** Worn paint along an edge that faces the wind. `pts` follow it; `depth` in metres. */
  edge(z: Zone, pts: P2[], worn: Worn, depth: number): void {
    const p = this.place(z, pts);
    let u = Math.floor(this.rnd() * 1000);
    for (let i = 1; i < p.length; i++) {
      const [ax, ay] = p[i - 1], [bx, by] = p[i], l = Math.abs(by - ay), n = Math.max(1, Math.ceil(l / 200));
      if (l < 2) continue;
      for (let k = 0; k < n; k++) {
        const x = ax + ((bx - ax) * k) / n, y = ay + ((by - ay) * k) / n, dx = (bx - ax) / n, dy = (by - ay) / n, part = Math.max(1, Math.round(l / n)), deep = Math.max(depth * z.kx(pts[0][0]), 13);
        const from = Math.min(1024 - part, u % 1024);
        this.each3(worn, (c, tile) => {
          c.save();
          c.transform(dx / part, dy / part, -deep / 40, 0, x + 1, y); // along the edge, and back from it
          c.drawImage(tile, from, 0, part, 40, 0, 0, part + 0.5, 40);
          c.restore();
        });
        u += part;
      }
    }
  }
  /** Worn by hands or boots round (x, y). */
  scuff(z: Zone, x: number, y: number, w: number, h: number, worn: Worn, strength = 1): void {
    const px = z.x(x - w / 2), wide = z.x(x + w / 2) - px, high = h * Math.abs(z.ky), py = z.y(y) - high / 2, flip = this.rnd() < 0.5 ? -1 : 1;
    this.each3(worn, (c, tile) => {
      c.save();
      c.globalAlpha = strength;
      c.translate(px + wide / 2, py + high / 2);
      c.scale(flip, 1);
      c.drawImage(tile, -wide / 2, -high / 2, wide, high);
      c.restore();
    });
  }
  /** Writing too small to read. */
  stencil(z: Zone, x: number, y: number, light: boolean, rows = 2, length = 13): void {
    const { g } = this, px = z.x(x), py = z.y(y);
    g.strokeStyle = light ? 'rgba(240,238,228,0.6)' : 'rgba(18,18,20,0.62)';
    g.lineWidth = 1.5;
    for (let i = 0; i < rows; i++) {
      g.setLineDash([3 - i, 1.2, 1.6, 1, 4, 1.6, 2, 1]);
      g.beginPath();
      g.moveTo(px, py + i * 3.2);
      g.lineTo(px + length * (i % 2 ? 0.7 : 1), py + i * 3.2);
      g.stroke();
    }
    g.setLineDash([]);
  }
}
