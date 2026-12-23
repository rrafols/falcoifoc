// Paint and markings of the coded aircraft, drawn into one texture seen from above, below and the side.
//
// Republican: red bands around the fuselage and wing tips, rudder in the red-yellow-purple flag.
// Nationalist: black discs, white wing tips with a black saltire, white rudder with a black saltire.
import { compress, type Mip } from './compress';
import type { PlaneShape } from './shapes';
import { SPECS } from './specs';

const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));

export type Paint = 'rep' | 'nat-sand' | 'nat-grey' | 'nat-splinter' | 'blue' | 'red' | Scheme;
/** Schemes the player can earn (progress.ts), with the colour of the bands. */
export const SCHEMES = { silver: '#1f5fae', desert: '#f2f1ea', forest: '#ffd166', night: '#8ecbff', sea: '#f2f1ea', gold: '#14202b' };
export type Scheme = keyof typeof SCHEMES;
const BANDS: Partial<Record<Paint, string>> = { blue: '#f2f1ea', red: '#f2f1ea', ...SCHEMES };
/** CSS background with the colours of a scheme. */
export const swatch = (p: Paint): string => {
  const { top, blotches } = COLOURS[p], b = blotches[0] ?? top;
  return `linear-gradient(115deg, ${top} 38%, ${BANDS[p] ?? top} 38% 54%, ${b} 54%)`;
};
/** Paints of the fictional squadrons: all alike but for the colours. */
export const squadron = (p: Paint): boolean => p in BANDS;

export const W = 2048, H = 3200; // top view | bottom view, then the side view, then plain patches
const VIEW_H = 2048, SIDE_H = 1024;

export type View = 'top' | 'bottom' | 'side' | 'plainTop' | 'plainBottom';

const COLOURS: Record<Paint, { top: string; blotches: string[]; bottom: string; splinter?: boolean }> = {
  rep: { top: '#4a5a34', blotches: [], bottom: '#9fb2bd' },
  'nat-sand': { top: '#c2a878', blotches: ['#5f6b3c', '#7a5636'], bottom: '#b9c0c0' },
  'nat-grey': { top: '#737c78', blotches: ['#68726e'], bottom: '#a9bbc4' },
  'nat-splinter': { top: '#6d7862', blotches: ['#4d5a48', '#6b5a48'], bottom: '#a3b6c0', splinter: true },
  // The fictional squadrons of the arcade mode.
  blue: { top: '#1f5fae', blotches: [], bottom: '#a9c8e6' },
  red: { top: '#b3241d', blotches: [], bottom: '#e0a49c' },
  silver: { top: '#b4bbc0', blotches: [], bottom: '#c6ccd0' },
  desert: { top: '#c6a56b', blotches: ['#8a6a3f', '#a98650'], bottom: '#9cc0d6' },
  forest: { top: '#4d6138', blotches: ['#37482a', '#6b6a3d'], bottom: '#a7b7b0' },
  night: { top: '#20262e', blotches: ['#2a323c'], bottom: '#171b21' },
  sea: { top: '#2f5b78', blotches: ['#4d7f98', '#244559'], bottom: '#c3d3da' },
  gold: { top: '#c79a2e', blotches: [], bottom: '#dcbf73' },
};

type Sheet = OffscreenCanvasRenderingContext2D;

/** The finished sheets, W × H each; or compressed ones, ready for the graphics card. */
export interface Packed {
  colour: Mip[];
  relief?: { normals: Mip[]; surface: Mip[] };
}
export interface Painted {
  colour: ImageBitmap;
  /** Panel lines, rivets and ribs as normals (RGBA); roughness (green) and metalness (blue). */
  relief?: { normals: Uint8Array<ArrayBuffer>; surface: ImageBitmap };
}

/** Where things are on the sheets, and how to paint them (paint.ts does it in a worker). */
export class Livery {
  private x0: number; // rear end
  private length: number;
  private half: number; // semi-span shown
  private z0: number;
  private height: number;

  constructor(private shape: PlaneShape) {
    const spec = SPECS[shape.id];
    const hulls = [...shape.fuselage, ...(shape.bodies ?? []).flatMap((b) => b.sections)];
    const xs = [...hulls.map((s) => s[0]), ...shape.engines.map((e) => e.at[0])];
    this.x0 = Math.min(...xs, shape.fin.x - shape.fin.chord - 0.2) - 0.1;
    this.length = Math.max(...xs) + 0.1 - this.x0;
    this.half = spec.span / 2 + 0.05;
    this.z0 = -Math.max(...hulls.map((s) => s[3] - s[4]), (shape.fin.below ?? 0) - shape.fin.z) - 0.1;
    this.height = Math.max(shape.fin.z + shape.fin.height, ...hulls.map((s) => s[2] + s[4])) + 0.2 - this.z0;
  }

  /** Paints the aircraft. `withRelief`: also the sheets that don't depend on the colours. */
  paint(withRelief: boolean): Painted {
    const { g, relief, surf } = this.draw();
    return {
      colour: g.canvas.transferToImageBitmap(),
      relief: withRelief ? { normals: reliefNormals(relief), surface: surf.canvas.transferToImageBitmap() } : undefined,
    };
  }
  /** The same, compressed. */
  pack(withRelief: boolean): Packed {
    const { g, relief, surf } = this.draw(), pixels = (s: Sheet) => new Uint8Array(s.getImageData(0, 0, W, H).data.buffer);
    return {
      colour: compress(pixels(g), W, H, 'colour'),
      relief: withRelief ? { normals: compress(reliefNormals(relief), W, H, 'normals'), surface: compress(pixels(surf), W, H, 'surface') } : undefined,
    };
  }

  private draw(): { g: Sheet; relief: Sheet; surf: Sheet } {
    const { shape } = this, spec = SPECS[shape.id];
    const c = new OffscreenCanvas(W, H);
    const g = c.getContext('2d')!;
    const col = COLOURS[shape.paint];
    g.fillStyle = col.top;
    g.fillRect(0, 0, W, H);
    g.fillStyle = col.bottom;
    g.fillRect(W / 2, 0, W / 2, VIEW_H);
    g.fillRect(W / 2, VIEW_H + SIDE_H, W / 2, H - VIEW_H - SIDE_H);

    // Camouflage on the top and side views, always the same for a type.
    let seed = 7 + shape.id.charCodeAt(0) * 31 + shape.id.charCodeAt(1);
    const rnd = () => ((seed = (seed * 16807) % 2147483647) & 0xffff) / 0xffff;
    this.view(g, 'top', () => this.camouflage(g, col.blotches, !!col.splinter, rnd, this.x0, -this.half, this.length, this.half * 2));
    this.view(g, 'side', () => {
      this.camouflage(g, col.blotches, !!col.splinter, rnd, this.x0, this.z0, this.length, this.height);
      // Lighter underside, softly blended.
      const grad = g.createLinearGradient(0, -0.32 * (shape.fuselage[4]?.[3] ?? 1), 0, -0.62 * (shape.fuselage[4]?.[3] ?? 1));
      grad.addColorStop(0, `${col.bottom}00`);
      grad.addColorStop(1, col.bottom);
      g.fillStyle = grad;
      g.fillRect(this.x0, this.z0, this.length, -this.z0);
    });
    if (squadron(shape.paint)) this.squadron(g, shape, spec.span);
    else if (shape.side === 'rep') this.republican(g, shape, spec.span);
    else this.nationalist(g, shape, spec.span);
    const relief = this.sheet('#808080'), surf = this.sheet('#007a00');
    this.detail(g, relief, surf, shape, rnd);
    return { g, relief, surf };
  }

  private sheet(fill: string): Sheet {
    const g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true })!;
    g.fillStyle = fill;
    g.fillRect(0, 0, W, H);
    return g;
  }

  /** Panel lines, rivets, fabric ribs, scratches, soot and dirt, all three sheets together. */
  private detail(g: Sheet, relief: Sheet, surf: Sheet, s: PlaneShape, rnd: () => number): void {
    const big = this.length > 14, fabric = !!s.wheels && !big;
    const px = this.length / (W / 2); // m per texel along the plan views
    const span = this.half * 2, w = s.wings[0];
    const line = (x0: number, y0: number, x1: number, y1: number) => {
      for (const [c, style, width] of [[relief, '#3a3a3a', 2.4], [g, 'rgba(0,0,0,0.34)', 1.5], [surf, '#00b800', 2]] as const) {
        c.strokeStyle = style;
        c.lineWidth = width * px;
        c.beginPath();
        c.moveTo(x0, y0);
        c.lineTo(x1, y1);
        c.stroke();
      }
      // Rivets on both sides of the joint.
      const len = Math.hypot(x1 - x0, y1 - y0), n = Math.floor(len / (big ? 0.16 : 0.075)), nx = -(y1 - y0) / len, ny = (x1 - x0) / len;
      relief.fillStyle = '#b4b4b4';
      g.fillStyle = 'rgba(0,0,0,0.16)';
      for (let i = 1; i < n; i++) for (const d of [-1, 1]) {
        const x = x0 + ((x1 - x0) * i) / n + nx * d * 5 * px, y = y0 + ((y1 - y0) * i) / n + ny * d * 5 * px;
        relief.fillRect(x - px, y - px, 2 * px, 2 * px);
        g.fillRect(x - px * 0.7, y - px * 0.7, 1.4 * px, 1.4 * px);
      }
    };
    const each = (view: 'top' | 'bottom' | 'side', draw: () => void) => {
      // The same transform on every sheet, one inside the other.
      this.view(g, view, () => this.view(relief, view, () => this.view(surf, view, draw)));
    };
    const gap = big ? 0.75 : fabric ? 0.32 : 0.62;
    for (const v of ['top', 'bottom'] as const) {
      each(v, () => {
        const back = w.x - w.chord * 1.05, front = w.x + 0.05;
        for (let y = -this.half + gap / 2; y < this.half; y += gap) {
          if (Math.abs(y) < s.fuselage[Math.floor(s.fuselage.length / 2)][1]) continue;
          if (fabric) {
            // Fabric over ribs: soft ridges.
            relief.fillStyle = 'rgba(255,255,255,0.2)';
            relief.fillRect(back, y - 0.03, front - back, 0.06);
            relief.fillStyle = 'rgba(255,255,255,0.32)';
            relief.fillRect(back, y - 0.01, front - back, 0.02);
            g.fillStyle = 'rgba(0,0,0,0.09)';
            g.fillRect(back, y + 0.02, front - back, 0.015);
          } else line(back, y, front, y);
        }
        if (!fabric) {
          // Along the span: spars and flaps follow the sweep.
          const tip = w.stations[Math.max(0, w.stations.length - 2)];
          for (const k of [0.17, 0.42, 0.7]) for (const sgn of [-1, 1]) line(w.x - k * w.chord, 0, w.x - tip[1] - k * w.chord * tip[2], sgn * tip[0] * w.semispan);
        }
        for (let x = this.x0 + gap; x < w.x - w.chord * 1.05; x += gap * 1.3) line(x, -0.9, x, 0.9);
        // Access panels.
        for (let i = 0; i < (big ? 26 : 12); i++) {
          const y = (rnd() - 0.5) * span * 0.8, x = w.x - w.chord * (0.2 + 0.45 * rnd()), a = 0.1 + rnd() * 0.12, b = 0.08 + rnd() * 0.1;
          line(x, y, x + a, y), line(x, y + b, x + a, y + b), line(x, y, x, y + b), line(x + a, y, x + a, y + b);
        }
        // Bare metal along the leading edge and where people walk.
        for (let i = 0; i < 1500; i++) {
          const sgn = rnd() < 0.5 ? -1 : 1, f = rnd(), root = rnd() < 0.3;
          const [x, y] = root ? [w.x - rnd() * w.chord * 0.8, sgn * (0.45 + rnd() * 0.5)] : [edge(w, f) - rnd() ** 3 * 0.22, sgn * f * w.semispan];
          const d = (0.3 + rnd() ** 2 * 1.9) * px * 1.5;
          g.fillStyle = '#aab0b3';
          surf.fillStyle = '#0050e0';
          g.globalAlpha = surf.globalAlpha = 0.75;
          for (const c of [g, surf]) {
            c.beginPath();
            c.ellipse(x, y, d * (0.8 + (i % 5) * 0.25), d * 0.6, i, 0, Math.PI * 2);
            c.fill();
          }
        }
        g.globalAlpha = surf.globalAlpha = 1;
        // Soot behind the engines, oil and dirt running back.
        for (const e of s.engines) streak(g, e.at[0] - (e.jet ? e.length : e.radius ? e.length + 0.3 : 1.6), e.at[1], big ? 5 : 3.2, Math.max(0.28, e.radius * 0.7), 0.2);
        for (const e of s.engines) for (let i = 0; i < 9; i++) streak(g, e.at[0] - (e.jet ? e.length : e.radius ? e.length + 0.3 : 1.6) - rnd() * 0.5, e.at[1] + (rnd() - 0.5) * Math.max(0.5, e.radius * 1.5), 1.5 + rnd() * 2.5, 0.05 + rnd() * 0.12, 0.2);
        for (let i = 0; i < 70; i++) streak(g, w.x - rnd() * w.chord, (rnd() - 0.5) * span * 0.95, 0.3 + rnd() * 0.9, 0.012 + rnd() * 0.03, 0.1 + rnd() * 0.12);
      });
    }
    each('side', () => {
      for (let x = this.x0 + gap; x < this.x0 + this.length; x += gap * 1.25) line(x, this.z0, x, this.z0 + this.height * 0.75);
      for (const z of [0.24, -0.22]) line(this.x0, z + 0.12, this.x0 + this.length, z * (big ? 1.8 : 1));
      if (!s.engines[0].radius) streak(g, s.engines[0].at[0] - 0.8, 0.1, 3.8, 0.3, 0.45);
      for (let i = 0; i < 60; i++) streak(g, this.x0 + rnd() * this.length, this.z0 + rnd() * this.height * 0.6, 0.3 + rnd() * 1.1, 0.01 + rnd() * 0.03, 0.08 + rnd() * 0.14);
      for (let i = 0; i < 300; i++) {
        const x = this.x0 + rnd() * this.length, z = this.z0 + rnd() * this.height * 0.6, d = (1 + rnd() * 2) * px;
        g.fillStyle = 'rgba(170,176,179,0.6)';
        surf.fillStyle = '#0060d0';
        g.fillRect(x, z, d * 1.5, d);
        surf.fillRect(x, z, d * 1.5, d);
      }
    });
    // Sun-bleached and uneven paint.
    for (let i = 0; i < 260; i++) {
      const x = rnd() * W, y = rnd() * H, q = 40 + rnd() * 190, grad = g.createRadialGradient(x, y, 0, x, y, q), light = rnd() < 0.5;
      grad.addColorStop(0, light ? 'rgba(255,250,235,0.07)' : 'rgba(0,0,0,0.08)');
      grad.addColorStop(1, light ? 'rgba(255,250,235,0)' : 'rgba(0,0,0,0)');
      g.fillStyle = grad;
      g.fillRect(x - q, y - q, q * 2, q * 2);
    }
  }

  /** Texture coordinates of a body-frame point in one of the views. */
  uv(view: View, x: number, y: number, z: number): [number, number] {
    const u = clamp((x - this.x0) / this.length, 0.002, 0.998);
    const v = clamp((y + this.half) / (2 * this.half), 0.001, 0.999);
    if (view === 'top') return [u / 2, (v * VIEW_H) / H];
    if (view === 'bottom') return [0.5 + u / 2, (v * VIEW_H) / H];
    if (view === 'side') return [u, (VIEW_H + 2 + clamp(1 - (z - this.z0) / this.height, 0, 1) * (SIDE_H - 4)) / H];
    return [view === 'plainTop' ? 0.25 : 0.75, (VIEW_H + SIDE_H + 32) / H];
  }

  /** Draws in metres: (x, y) seen from above or below, (x, z) from the side. */
  private view(g: Sheet, view: 'top' | 'bottom' | 'side', draw: () => void): void {
    g.save();
    g.beginPath();
    if (view === 'side') {
      g.rect(0, VIEW_H, W, SIDE_H);
      g.clip();
      g.setTransform(W / this.length, 0, 0, -(SIDE_H - 4) / this.height, (-this.x0 * W) / this.length, VIEW_H + 2 + ((SIDE_H - 4) * (this.z0 + this.height)) / this.height);
    } else {
      const ox = view === 'top' ? 0 : W / 2;
      g.rect(ox, 0, W / 2, VIEW_H);
      g.clip();
      g.setTransform(W / 2 / this.length, 0, 0, VIEW_H / (2 * this.half), ox - (this.x0 * W) / 2 / this.length, VIEW_H / 2);
    }
    draw();
    g.restore();
  }

  private camouflage(g: Sheet, colours: string[], splinter: boolean, rnd: () => number, x: number, y: number, w: number, h: number): void {
    const size = splinter ? 1.7 : this.length > 10 ? 1 : 0.42;
    for (const c of colours) {
      g.fillStyle = c;
      for (let i = 0; i < (w * h) / (size * size * 5); i++) {
        const cx = x + rnd() * w, cy = y + rnd() * h;
        g.beginPath();
        const n = splinter ? 4 : 9, r = size * (0.6 + rnd());
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2, q = r * (splinter ? 0.8 + rnd() * 0.9 : 0.7 + rnd() * 0.5);
          g.lineTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q);
        }
        g.fill();
      }
    }
  }

  /** Bands on the wings, fuselage and rudder. */
  private squadron(g: Sheet, s: PlaneShape, span: number): void {
    g.fillStyle = BANDS[s.paint]!;
    for (const v of ['top', 'bottom'] as const) {
      this.view(g, v, () => {
        for (const sgn of [-1, 1]) g.fillRect(this.x0, sgn * span * 0.36 - span * 0.035, this.length, span * 0.07);
        g.fillRect(-2.15, -0.6, 0.45, 1.2);
      });
    }
    this.view(g, 'side', () => {
      g.fillRect(-2.15, -1, 0.45, 2.2);
      if (s.fin.hidden) return;
      const [x, w, z, h] = rudder(s);
      g.fillRect(x, z, w, h);
    });
  }

  private republican(g: Sheet, s: PlaneShape, span: number): void {
    const red = '#b3261e';
    for (const v of ['top', 'bottom'] as const) {
      this.view(g, v, () => {
        g.fillStyle = red;
        for (const sgn of [-1, 1]) g.fillRect(this.x0, sgn > 0 ? span * 0.37 : -span * 0.37 - span * 0.09, this.length, span * 0.09);
        g.fillRect(-2.15, -0.6, 0.6, 1.2);
      });
    }
    this.view(g, 'side', () => {
      g.fillStyle = red;
      g.fillRect(-2.15, -1, 0.6, 2.2);
      const [x, w, z, h] = rudder(s);
      ['#5b2a6e', '#d9a520', red].forEach((c, i) => {
        g.fillStyle = c;
        g.fillRect(x, z + (h * i) / 3, w, h / 3 + 0.01);
      });
    });
  }

  private nationalist(g: Sheet, s: PlaneShape, span: number): void {
    const big = span > 15;
    const chordAt = s.wings[0].x - s.wings[0].chord * (big ? 0.62 : 0.5);
    const saltire = (x: number, y: number, rx: number, ry: number, t: number) => {
      g.lineWidth = t;
      g.beginPath();
      g.moveTo(x - rx, y - ry);
      g.lineTo(x + rx, y + ry);
      g.moveTo(x - rx, y + ry);
      g.lineTo(x + rx, y - ry);
      g.stroke();
    };
    const r = big ? 1.05 : 0.55;
    for (const v of ['top', 'bottom'] as const) {
      this.view(g, v, () => {
        for (const sgn of [-1, 1]) {
          const tip = span * 0.5, w = span * 0.085;
          g.fillStyle = '#e9e8e0';
          g.fillRect(this.x0, sgn > 0 ? tip - w : -tip, this.length, w);
          g.fillStyle = '#17181a';
          g.beginPath();
          g.arc(chordAt, sgn * span * 0.33, r, 0, Math.PI * 2);
          g.fill();
          g.strokeStyle = '#e9e8e0';
          saltire(chordAt, sgn * span * 0.33, r * 0.62, r * 0.62, r * 0.2);
        }
      });
    }
    this.view(g, 'side', () => {
      const x = big ? -4.6 : -1.95, z = big ? 0.2 : 0.06, q = big ? 0.62 : 0.3;
      g.fillStyle = '#17181a';
      g.beginPath();
      g.arc(x, z, q, 0, Math.PI * 2);
      g.fill();
      const [rx, w, rz, h] = rudder(s);
      g.fillStyle = '#e9e8e0';
      g.fillRect(rx, rz, w, h);
      g.strokeStyle = '#17181a';
      saltire(rx + w / 2, rz + h / 2, w * 0.42, h * 0.36, w * 0.16);
    });
  }
}

/** Rectangle around the rudder in the side view: x, width, z, height. */
export function rudder(s: PlaneShape): [number, number, number, number] {
  const f = s.fin;
  const hinge = f.x - f.chord * 0.55;
  const back = Math.min(f.x - f.chord, f.x - f.sweep - f.tipChord);
  return [back - 0.05, hinge - back + 0.05, f.z - (f.below ?? 0), f.height + (f.below ?? 0) + 0.1];
}

/** Leading edge of a wing at a fraction of its semi-span. */
function edge(w: PlaneShape['wings'][0], f: number): number {
  const st = w.stations;
  let i = 1;
  while (i < st.length - 1 && st[i][0] < f) i++;
  const a = st[i - 1], b = st[i], k = clamp((f - a[0]) / (b[0] - a[0]), 0, 1);
  return w.x - (a[1] + (b[1] - a[1]) * k);
}

/** Dirt carried back by the airflow from (x, y). */
function streak(g: Sheet, x: number, y: number, length: number, width: number, alpha: number): void {
  const grad = g.createLinearGradient(x, 0, x - length, 0);
  grad.addColorStop(0, 'rgba(18,15,12,0)');
  grad.addColorStop(0.12, `rgba(18,15,12,${alpha})`);
  grad.addColorStop(1, 'rgba(18,15,12,0)');
  g.fillStyle = grad;
  g.beginPath();
  g.moveTo(x, y - width / 2);
  g.lineTo(x, y + width / 2);
  g.lineTo(x - length, y + width);
  g.lineTo(x - length, y - width);
  g.fill();
}

/** Normal map from a grey relief (mid grey = flat). */
function reliefNormals(g: Sheet): Uint8Array<ArrayBuffer> {
  const px = g.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) {
    const up = (y ? y - 1 : y) * W, dn = (y < H - 1 ? y + 1 : y) * W, row = y * W;
    for (let x = 0; x < W; x++) {
      const i = (row + x) * 4;
      const dx = px[(row + (x ? x - 1 : x)) * 4] - px[(row + (x < W - 1 ? x + 1 : x)) * 4], dy = px[(up + x) * 4] - px[(dn + x) * 4];
      out[i] = 128 + dx * 0.38;
      out[i + 1] = 128 + dy * 0.38;
      out[i + 2] = 255;
      out[i + 3] = 255;
    }
  }
  return out;
}
