// Paint and markings of the coded aircraft, drawn into one texture seen from above, below and the side
// (paint-map.ts), under joints, rivets and wear (paint-skin.ts).
//
// Republican: red bands around the fuselage and wing tips, rudder in the red-yellow-purple flag.
// Nationalist: black discs, white wing tips with a black saltire, white rudder with a black saltire.
import { compress, type Mip } from './compress';
import { Brush, type Sheet } from './paint-brush';
import { H, PaintMap, W, type P2, type View, type Zone } from './paint-map';
import { finsOf, SkinPainter } from './paint-skin';
import { weather } from './paint-tiles';
import { DIGITS, EMBLEMS, isOwn, parseOwn, type Emblem, type OwnName } from './own';
import type { PlaneShape } from './shapes';
import { SPECS, type PlaneId } from './specs';

type Known = 'rep' | 'nat-sand' | 'nat-grey' | 'nat-splinter' | 'nat-02' | 'nat-silver' | 'rep-silver' | National | 'blue' | 'red' | Scheme;
/** Camouflage and marks of the air forces of the Second World War. */
type National = 'raf' | 'raf-earth' | 'usaaf' | 'usaaf-bare' | 'usn' | 'vvs' | 'ijn' | 'lw-grey' | 'lw-green' | 'lw-late';
/** `real` and `real2`: what the type wore, for each of the two teams, which free their models on their own. */
export type Paint = Known | OwnName | 'real' | 'real2';
const REAL: Partial<Record<PlaneId, Known>> = {
  spitfire: 'raf', mosquito: 'raf', hurricane: 'raf-earth', b17: 'usaaf', p47: 'usaaf', p38: 'usaaf', p51: 'usaaf-bare', f4u: 'usn', yak3: 'vvs', zero: 'ijn',
  fw190: 'lw-grey', bf109g: 'lw-grey', bf110: 'lw-grey', ju87: 'lw-green', me323: 'lw-green', titan: 'lw-green', me262: 'lw-late', he162: 'lw-late', me163: 'lw-late', do335: 'lw-late', ho229: 'lw-late',
  sm79: 'nat-sand', sm81: 'nat-sand', sb2: 'rep',
};
/** The paint to draw on a type whose usual one is `usual`. */
export const paintOf = (id: PlaneId, paint: Paint | undefined, usual: Paint): Paint => (paint === 'real' || paint === 'real2' ? REAL[id] ?? usual : paint ?? usual);
/** Schemes the player can earn (progress.ts), with the colour of the bands. */
export const SCHEMES = { silver: '#1f5fae', desert: '#f2f1ea', forest: '#ffd166', night: '#8ecbff', sea: '#f2f1ea', gold: '#14202b' };
export type Scheme = keyof typeof SCHEMES;
const BANDS: Partial<Record<Known, string>> = { blue: '#f2f1ea', red: '#f2f1ea', ...SCHEMES };
/** CSS background with the colours of a scheme. */
export const swatch = (p: Paint): string => {
  const { top, blotches } = coloursOf(p), b = blotches[0] ?? top;
  return `linear-gradient(115deg, ${top} 38%, ${bandOf(p) ?? top} 38% 54%, ${b} 54%)`;
};
/** Paints of the fictional squadrons: all alike but for the colours. */
export const squadron = (p: Paint): boolean => isOwn(p) || p in BANDS;
const bandOf = (p: Paint): string | undefined => (isOwn(p) ? parseOwn(p).bands : BANDS[p as Known]);

export { H, W, viewAt, type View } from './paint-map';

interface Coat {
  top: string;
  blotches: string[];
  bottom: string;
  splinter?: boolean;
  tiger?: boolean;
}
const COLOURS: Record<Known, Coat> = {
  rep: { top: '#4a5a34', blotches: [], bottom: '#9fb2bd' },
  'nat-sand': { top: '#c2a878', blotches: ['#5f6b3c', '#7a5636'], bottom: '#b9c0c0' },
  'nat-grey': { top: '#737c78', blotches: ['#68726e'], bottom: '#a9bbc4' },
  'nat-splinter': { top: '#6d7862', blotches: ['#4d5a48', '#6b5a48'], bottom: '#a3b6c0', splinter: true },
  // One grey all over, as it left the German factories.
  'nat-02': { top: '#8b8f80', blotches: [], bottom: '#8f9486' },
  // The silver of the seaplanes.
  'nat-silver': { top: '#a9adab', blotches: [], bottom: '#a3a8a8' },
  'rep-silver': { top: '#b0b2ac', blotches: [], bottom: '#34383a' },
  raf: { top: '#4c5643', blotches: ['#6d7679'], bottom: '#929c9f' },
  'raf-earth': { top: '#4c5643', blotches: ['#6e5b3f'], bottom: '#a9b9b4' },
  usaaf: { top: '#504d35', blotches: [], bottom: '#8b9092' },
  'usaaf-bare': { top: '#b7babb', blotches: [], bottom: '#b7babb' },
  usn: { top: '#22324a', blotches: [], bottom: '#22324a' },
  vvs: { top: '#667075', blotches: ['#434c51'], bottom: '#94b2c2' },
  ijn: { top: '#3c4b36', blotches: [], bottom: '#a9aca1' },
  'lw-grey': { top: '#7c858a', blotches: ['#586168'], bottom: '#a5b5be', splinter: true },
  'lw-green': { top: '#4d5a45', blotches: ['#3b473b'], bottom: '#9db4c0', splinter: true },
  'lw-late': { top: '#5f6c40', blotches: ['#4b4f3c'], bottom: '#a6b8b3', splinter: true },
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

function coloursOf(p: Paint): Coat {
  if (!isOwn(p)) return COLOURS[p as Known];
  const { top, second, bottom, pattern } = parseOwn(p);
  if (pattern === 'plain') return { top, bottom, blotches: [] };
  return { top, bottom, blotches: pattern === 'splinter' ? [second, blend(top, second, 0.5)] : [second], splinter: pattern === 'splinter', tiger: pattern === 'tiger' };
}
const blend = (a: string, b: string, k: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')}`;

/** The finished sheets, W × H each (the surface half as wide and high); or compressed ones, ready for the graphics card. */
export interface Packed {
  colour: Mip[];
  relief?: { normals: Mip[]; surface: Mip[] };
}
export interface Painted {
  colour: ImageBitmap;
  /** Panel lines, rivets and ribs as normals (RGBA); roughness (green) and metalness (blue). */
  relief?: { normals: Mip; surface: ImageBitmap };
}
/** Share of the size for phones: no more memory than before the sheets grew. */
export const SMALL = 15 / 32;

/** Where things are on the sheets, and how to paint them (paint.ts does it in a worker). */
export class Livery {
  private map: PaintMap;

  constructor(private shape: PlaneShape) {
    this.map = new PaintMap(shape);
  }

  /** Paints the aircraft. `withRelief`: also the sheets that don't depend on the colours. */
  paint(withRelief: boolean, scale = 1): Painted {
    const { g, relief, surf } = this.draw(scale, withRelief);
    return {
      colour: g.canvas.transferToImageBitmap(),
      relief: withRelief ? { normals: { data: reliefNormals(relief), width: W * scale, height: H * scale }, surface: surf.canvas.transferToImageBitmap() } : undefined,
    };
  }
  /** The same, compressed. */
  pack(withRelief: boolean): Packed {
    const { g, relief, surf } = this.draw(1, withRelief), pixels = (s: Sheet) => new Uint8Array(s.getImageData(0, 0, s.canvas.width, s.canvas.height).data.buffer);
    return {
      colour: compress(pixels(g), W, H, 'colour'),
      relief: withRelief ? { normals: compress(reliefNormals(relief), W, H, 'normals'), surface: compress(pixels(surf), W / 2, H / 2, 'surface') } : undefined,
    };
  }

  private draw(scale: number, withRelief: boolean): { g: Sheet; relief: Sheet; surf: Sheet } {
    const { shape, map } = this, { zones } = map, spec = SPECS[shape.id], col = coloursOf(shape.paint);
    // Always the same for a type, whatever its colours: the relief is shared.
    const first = 7 + shape.id.charCodeAt(0) * 31 + shape.id.charCodeAt(1);
    let seed = first;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) & 0xffff) / 0xffff;
    const g = sheet(scale, col.top), relief = sheet(scale, '#808080', withRelief), surf = sheet(scale / 2, '#007a00', withRelief);
    g.fillStyle = col.bottom;
    g.fillRect(W / 2, 0, W / 2, zones.side.box[1] - 4);

    const hard = !!col.splinter || !!col.tiger, big = map.x1 - map.x0 > 10.2;
    const spots = camouflage(col, rnd, map.x0, map.x1, map.z0, map.z1, big);
    if (spots.length) {
      // The tailplane and the lower wing have spots of their own, on the plain colour.
      for (const z of [zones.top, zones.tailTop, zones.lowTop]) within(g, z, () => {
        if (z !== zones.top) g.fillStyle = col.top, g.fillRect(...z.box);
        for (const s of camouflage(col, rnd, map.x0, map.x1, -map.half, map.half, big)) blot(g, z, s.colour, s.points.map(([x, y]) => [z.x(x), z.y(y)]), hard);
      });
      this.spine(g, zones.top, spots, col.top, hard);
    }
    within(g, zones.side, () => {
      for (const s of spots) blot(g, zones.side, s.colour, s.points.map(([x, y]) => [zones.side.x(x), zones.side.y(y)]), hard);
      this.belly(g, zones.side, col.bottom);
    });
    if (squadron(shape.paint)) {
      this.squadron(g, shape, spec.span);
      if (isOwn(shape.paint)) this.stickers(g, shape, spec.span);
    } else if (/^(raf|us|vvs|ijn|lw)/.test(shape.paint)) this.national(g, shape, spec.span);
    else if (shape.side === 'rep') this.republican(g, shape, spec.span);
    else this.nationalist(g, shape, spec.span);
    // Paint that has been in the sun and the rain, markings and all.
    g.fillStyle = g.createPattern(weather(), 'repeat')!;
    g.fillRect(0, 0, W, H);
    seed = first * 7;
    new SkinPainter(shape, map, new Brush(g, relief, surf, rnd), luminance(col.top) < 0.55).paint();
    return { g, relief, surf };
  }

  /** Texture coordinates of a body-frame point in one of the views. */
  uv(view: View, x: number, y: number, z: number): [number, number] {
    return this.map.uv(view, x, y, z);
  }

  /** The back of the fuselage carries on with the spots of its sides, so that nothing ends where the two views meet. */
  private spine(g: Sheet, z: Zone, spots: Spot[], base: string, hard: boolean): void {
    const { map } = this, xs = Array.from({ length: 33 }, (_, i) => map.x0 + ((map.x1 - map.x0) * i) / 32), half = (x: number) => map.hullAt(x).w + 0.02;
    const area = new Path2D();
    [...xs.map((x): P2 => [x, half(x)]), ...xs.map((x): P2 => [x, -half(x)]).reverse()].forEach(([x, y]) => area.lineTo(z.x(x), z.y(y)));
    within(g, z, () => {
      g.clip(area);
      g.fillStyle = base;
      g.fillRect(...z.box);
      for (const side of [1, -1]) {
        g.save();
        g.beginPath();
        const mid = z.y(0), edge = z.y(side * map.half);
        g.rect(z.box[0], Math.min(mid, edge), z.box[2], Math.abs(edge - mid));
        g.clip();
        const seams = xs.map((x) => map.seam(x));
        for (const s of spots) {
          // Only what comes up to where the views meet.
          const [w, top] = seams[Math.max(0, Math.min(32, Math.round(((s.points[0][0] - map.x0) / (map.x1 - map.x0)) * 32)))];
          if (s.points.every(([, h]) => h < top - 0.35 * w)) continue;
          blot(g, z, s.colour, s.points.map(([x, h]) => {
            const [a, b] = map.seam(x);
            return [z.x(x), z.y(side * (a + b - h))];
          }), hard);
        }
        g.restore();
      }
    });
  }

  /** The colour of the underside comes up the sides to about a third, sprayed without a mask. */
  private belly(g: Sheet, z: Zone, colour: string): void {
    const { map } = this, n = 72, xs = Array.from({ length: n + 1 }, (_, i) => map.x0 + ((map.x1 - map.x0) * i) / n), soft = 0.13 * Math.min(2, this.shape.fuselage[4]?.[3] ?? 1);
    g.fillStyle = colour;
    for (let k = 0; k < 9; k++) {
      g.globalAlpha = 0.3;
      g.beginPath();
      for (const x of xs) {
        const { mid, bottom } = map.hullAt(x), low = Math.max(0.03, mid - bottom);
        g.lineTo(z.x(x), z.y(mid - low * 0.36 - soft * (k / 8) + Math.sin(x * (map.x1 - map.x0 > 15 ? 0.9 : 2.3)) * low * 0.035));
      }
      g.lineTo(z.box[0] + z.box[2], z.box[1] + z.box[3]);
      g.lineTo(z.box[0], z.box[1] + z.box[3]);
      g.fill();
    }
    g.globalAlpha = 1;
  }

  /** Bands on the wings, fuselage and rudder. */
  private squadron(g: Sheet, s: PlaneShape, span: number): void {
    const { top, bottom, side } = this.map.zones;
    g.fillStyle = bandOf(s.paint)!;
    for (const z of [top, bottom]) within(g, z, () => {
      for (const k of [-1, 1]) bar(g, z, this.wingBack(), this.map.x1, k * span * 0.36 - span * 0.035, k * span * 0.36 + span * 0.035);
      this.band(g, z, 0.45);
    });
    within(g, side, () => {
      this.band(g, side, 0.45);
      if (!s.fin.hidden) for (const r of this.rudders()) g.fill(r.path);
    });
  }

  /** The player's own emblem, on the right wing and both sides, and the number on the left one. */
  private stickers(g: Sheet, s: PlaneShape, span: number): void {
    const { top, bottom, side } = this.map.zones, own = parseOwn((s.paint as OwnName)), emblem = EMBLEMS.find((e) => e.id === own.emblem);
    const wing = this.map.wings[0], out = span * 0.225, r = Math.min(wing.chord(out) * 0.36, span * 0.085, 1.1), x = wing.lead(out) - wing.chord(out) * 0.47;
    /** Seen from above or below, with the nose up. */
    const flat = (z: Zone, y: number, right: number) => g.transform(0, (right * 2 * r * z.ky) / 100, (-2 * r * z.kx(x)) / 100, 0, z.x(x), z.y(y));
    const on = (z: Zone, place: () => void, draw: () => void) => within(g, z, () => {
      place();
      g.translate(-50, -50);
      draw();
    });
    if (emblem) {
      on(top, () => flat(top, -out, -1), () => sticker(g, emblem));
      on(bottom, () => flat(bottom, out, 1), () => sticker(g, emblem));
      // On the sides, between the cockpit and the band, or behind it if there is no room.
      const { map } = this, cabin = s.cockpit.x - s.cockpit.length / 2 - 0.1, room = cabin + 1.65;
      let cx = -1.65 + room / 2, { mid, top: high, bottom: low } = map.hullAt(cx), size = Math.min((high - low) * 0.4, room / 2, 0.75);
      if (size < 0.24) {
        const back = map.hullAt(-2.6);
        size = Math.min((back.top - back.bottom) * 0.4, 0.75);
        cx = -2.25 - size;
        ({ mid, top: high, bottom: low } = map.hullAt(cx));
      }
      const middle = (high + low) / 2 + (high - low) * 0.05;
      if (mid > -90) on(side, () => g.transform((2 * size * side.kx(cx)) / 100, 0, 0, (-2 * size * side.ky) / 100, side.x(cx), side.y(middle)), () => sticker(g, emblem));
    }
    if (!own.number) return;
    // In the colour of the bands, unless it would hardly be seen.
    const seen = (paper: string) => (Math.abs(luminance(own.bands) - luminance(paper)) > 0.18 ? own.bands : luminance(paper) > 0.5 ? '#1c2128' : '#f2f1ea');
    on(top, () => flat(top, out, -1), () => figures(g, own.number, seen(own.top), own.pattern === 'plain' ? null : own.top));
    on(bottom, () => flat(bottom, -out, 1), () => figures(g, own.number, seen(own.bottom)));
  }

  /** Marks of the air forces of the Second World War. The Germans' tails stay without theirs. */
  private national(g: Sheet, s: PlaneShape, span: number): void {
    const { map } = this, { top, bottom, side } = map.zones, of = s.paint.split('-')[0], wing = map.wings[0];
    const blue = '#1f2d4d', white = '#e6e5dd', red = '#a3262a', black = '#17181a';
    const disc = (r: number, c: string) => (g.fillStyle = c, g.beginPath(), g.arc(0, 0, r, 0, Math.PI * 2), g.fill());
    const star = (r: number, c: string) => {
      g.fillStyle = c;
      g.beginPath();
      for (let i = 0; i < 10; i++) g.lineTo(Math.sin((i * Math.PI) / 5) * r * (i % 2 ? 0.382 : 1), -Math.cos((i * Math.PI) / 5) * r * (i % 2 ? 0.382 : 1));
      g.fill();
    };
    const cross = (r: number, t: number, c: string) => (g.fillStyle = c, g.fillRect(-r, -t, 2 * r, 2 * t), g.fillRect(-t, -r, 2 * t, 2 * r));
    /** In a circle of radius 1, upright. */
    const mark = (where: 'top' | 'bottom' | 'side') => {
      if (of === 'raf') {
        if (where === 'side') disc(1.12, '#c9a53a');
        disc(1, blue);
        if (where !== 'top') disc(0.62, white);
        disc(where === 'top' ? 0.42 : 0.44, red);
      } else if (of === 'usaaf' || of === 'usn') {
        g.fillStyle = blue;
        g.fillRect(-2.1, -0.36, 4.2, 0.72);
        disc(1.1, blue);
        g.fillStyle = white;
        for (const x of [-2, 0.95]) g.fillRect(x, -0.26, 1.05, 0.52);
        disc(0.98, blue);
        star(0.98, white);
      } else if (of === 'vvs') star(1.25, white), star(1.05, red);
      else if (of === 'ijn') {
        if (where !== 'bottom') disc(1.1, white);
        disc(1, red);
      } else cross(1, 0.34, white), cross(1, 0.2, black);
    };
    const out = span * 0.34, r = Math.min(span * 0.062, wing.chord(out) * 0.36, 1.5), x = wing.lead(out) - wing.chord(out) * 0.48;
    for (const z of [top, bottom]) for (const k of [-1, 1]) {
      // The Americans' only on one wing above and the other below; the Russians' only below.
      if ((of.startsWith('us') && (z === top) !== (k > 0)) || (of === 'vvs' && z === top)) continue;
      within(g, z, () => {
        const right = z === top ? -1 : 1;
        g.transform(0, right * r * z.ky, -r * z.kx(x), 0, z.x(x), z.y(k * out));
        mark(z === top ? 'top' : 'bottom');
      });
    }
    const long = map.x1 - map.x0, at = map.x0 + long * 0.31, hull = map.hullAt(at), tall = hull.top - hull.bottom, size = Math.min(tall * (of.startsWith('us') ? 0.3 : 0.36), 1.1);
    if (hull.mid > -90 && tall > 0.3 && !s.fin.hidden) within(g, side, () => {
      g.transform(size * side.kx(at), 0, 0, -size * side.ky, side.x(at), side.y((hull.top + hull.bottom) / 2));
      mark('side');
    });
    if (s.fin.hidden) return;
    within(g, side, () => {
      for (const { x0, x1, z0, z1 } of this.rudders()) {
        const h = z1 - z0;
        if (of === 'raf') [red, white, blue].forEach((c, i) => {
          g.fillStyle = c;
          bar(g, side, x1 + 0.04 + (2 - i) * h * 0.1, x1 + 0.04 + (3 - i) * h * 0.1, z0 + h * 0.4, z0 + h * 0.72);
        });
        if (of === 'vvs') {
          g.save();
          g.transform(h * 0.2 * side.kx(x1), 0, 0, -h * 0.2 * side.ky, side.x((x0 + x1) / 2 + h * 0.12), side.y(z0 + h * 0.55));
          mark('side');
          g.restore();
        }
      }
    });
  }

  private republican(g: Sheet, s: PlaneShape, span: number): void {
    const red = '#b3261e', { top, bottom, side } = this.map.zones;
    for (const z of [top, bottom]) within(g, z, () => {
      g.fillStyle = red;
      for (const k of [-1, 1]) bar(g, z, this.wingBack(), this.map.x1, k * span * 0.37, k * span * 0.46);
      this.band(g, z, 0.6);
    });
    within(g, side, () => {
      g.fillStyle = red;
      this.band(g, side, 0.6);
      if (s.fin.hidden) return;
      for (const { path, z0, z1, x0, x1 } of this.rudders()) {
        g.save();
        g.clip(path);
        ['#5b2a6e', '#d9a520', red].forEach((c, i) => {
          g.fillStyle = c;
          bar(g, side, x0 - 0.1, x1 + 0.1, z0 + ((z1 - z0) * i) / 3 - (i ? 0 : 0.2), z0 + ((z1 - z0) * (i + 1)) / 3 + (i > 1 ? 0.2 : 0.01));
        });
        g.restore();
      }
    });
  }

  private nationalist(g: Sheet, s: PlaneShape, span: number): void {
    const { top, bottom, side } = this.map.zones, big = span > 15, white = '#e9e8e0', black = '#17181a';
    // On measured wings, in the middle of them.
    const wing = this.map.wings[0], at = span * 0.33;
    const chordAt = s.detail ? wing.lead(at) - wing.chord(at) * 0.48 : s.wings[0].x - s.wings[0].chord * (big ? 0.62 : 0.5);
    /** Two crossed bars `t` metres wide. */
    const saltire = (z: Zone, x: number, y: number, rx: number, ry: number, t: number) => {
      const l = Math.hypot(rx, ry), nx = ((ry / l) * t) / 2, ny = ((rx / l) * t) / 2;
      for (const k of [1, -1]) {
        g.beginPath();
        for (const [a, b] of [[-rx - nx, -ry + ny], [-rx + nx, -ry - ny], [rx + nx, ry - ny], [rx - nx, ry + ny]]) g.lineTo(z.x(x + a), z.y(y + k * b));
        g.fill();
      }
    };
    const disc = (z: Zone, x: number, y: number, r: number) => {
      g.beginPath();
      g.ellipse(z.x(x), z.y(y), r * z.kx(x), r * Math.abs(z.ky), 0, 0, Math.PI * 2);
      g.fill();
    };
    const r = Math.min(big ? 1.05 : 0.55, s.detail ? wing.chord(at) * 0.44 : 9);
    for (const z of [top, bottom]) within(g, z, () => {
      for (const k of [-1, 1]) {
        const tip = span * 0.5, w = span * 0.085;
        g.fillStyle = white;
        bar(g, z, this.wingBack(), this.map.x1, k * (tip - w), k * (tip + 1));
        g.fillStyle = black;
        disc(z, chordAt, k * span * 0.33, r);
        g.fillStyle = white;
        saltire(z, chordAt, k * span * 0.33, r * 0.62, r * 0.62, r * 0.2);
      }
    });
    within(g, side, () => {
      g.fillStyle = black;
      disc(side, big ? -4.6 : -1.95, big ? 0.2 : 0.06, big ? 0.62 : 0.3);
      if (s.fin.hidden) return;
      for (const { path, x0, x1, z0, z1 } of this.rudders()) {
        const w = x1 - x0, h = z1 - z0;
        g.fillStyle = white;
        g.fill(path);
        g.fillStyle = black;
        saltire(side, x0 + w / 2, z0 + h / 2, w * 0.42, h * 0.36, w * 0.16);
      }
    });
  }

  /** Round the fuselage, all the way. */
  private band(g: Sheet, z: Zone, wide: number): void {
    const { map, shape } = this, { w, top, mid, bottom } = map.hullAt(-1.9), { detail } = shape;
    if (z === map.zones.side) {
      // As high as what lies on the fuselage here, but not up the fin.
      const over = detail
        ? detail.pods.filter((p) => p.stations.some((s) => s.x < -1.7) && p.stations.some((s) => s.x > -2.15)).flatMap((p) => p.stations.map((s) => s.z + s.top))
        : (shape.bodies ?? []).filter((p) => p.sections.some((s) => s[0] < -1.7) && p.sections.some((s) => s[0] > -2.15)).flatMap((p) => p.sections.map((s) => s[4] + s[2]));
      bar(g, z, -2.15, wide - 2.15, Math.min(-1, bottom - 0.1), Math.max(top, ...over) + 0.06);
      return;
    }
    // A wing on top of the fuselage covers it.
    const wing = map.wings[0];
    if (z === map.zones.top && shape.wings[0].z > mid + (top - mid) * 0.7 && wing.lead(0) - wing.chord(0) < -1.5) return;
    const y = detail || shape.boxiness > 2.6 ? w + 0.02 : Math.min(w, map.seam(-1.9)[0] * 1.3);
    bar(g, z, -2.15, wide - 2.15, -y, y);
  }
  /** Markings of the wings stop behind them: what is further back belongs to other parts. */
  private wingBack(): number {
    return Math.max(this.map.x0, this.map.zones.top.knot);
  }

  /** The rudders: a little more than their outline, for the edges. */
  private rudders(): { path: Path2D; x0: number; x1: number; z0: number; z1: number }[] {
    const { map } = this, z = map.zones.side;
    return finsOf(this.shape).map(({ hinge, back }) => {
      const all = [...hinge, ...back], x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...hinge.map((p) => p[0])), z0 = Math.min(...all.map((p) => p[1])), z1 = Math.max(...all.map((p) => p[1]));
      const path = new Path2D(), [low, high] = [hinge[0], hinge[hinge.length - 1]];
      // In the simple shapes it reaches into the fuselage: it ends on its back.
      const foot = (x: number) => (this.shape.detail || this.shape.fin.below || x < map.x0 + 0.3 ? z0 - 0.02 : Math.max(z0 - 0.02, map.hullAt(x).top - 0.03));
      const under = [0, 0.25, 0.5, 0.75, 1].map((k): P2 => [x0 - 0.06 + (low[0] - x0 + 0.06) * k, 0]).map(([x]): P2 => [x, foot(x)]);
      for (const [x, h] of [...hinge.filter((p) => p[1] > under[4][1]), [high[0], z1 + 0.15], [x0 - 0.06, z1 + 0.15], ...under]) path.lineTo(z.x(x), z.y(h));
      path.closePath();
      return { path, x0, x1, z0, z1 };
    });
  }
}

/** One that isn't wanted is a single texel: what is drawn on it costs nearly nothing. */
function sheet(scale: number, fill: string, wanted = true): Sheet {
  const g = new OffscreenCanvas(wanted ? Math.round(W * scale) : 1, wanted ? Math.round(H * scale) : 1).getContext('2d', { willReadFrequently: true })!;
  g.scale(scale, scale);
  g.fillStyle = fill;
  g.fillRect(0, 0, W, H);
  return g;
}
function within(g: Sheet, z: Zone, draw: () => void): void {
  g.save();
  g.beginPath();
  g.rect(...z.box);
  g.clip();
  draw();
  g.restore();
}
/** A rectangle in metres. */
function bar(g: Sheet, z: Zone, x0: number, x1: number, y0: number, y1: number): void {
  const x = z.x(x0), y = Math.min(z.y(y0), z.y(y1));
  g.fillRect(x, y, z.x(x1) - x, Math.abs(z.y(y1) - z.y(y0)));
}
const luminance = (hex: string) => [0.3, 0.59, 0.11].reduce((s, k, i) => s + (k * parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)) / 255, 0);

interface Spot {
  colour: string;
  points: P2[];
}
function sticker(g: Sheet, e: Emblem): void {
  g.fillStyle = e.disc;
  g.beginPath();
  g.arc(50, 50, 50, 0, Math.PI * 2);
  g.fill();
  g.translate(13, 13);
  g.scale(0.74, 0.74);
  for (const [colour, path] of e.layers) {
    g.fillStyle = colour;
    g.fill(new Path2D(path));
  }
}
/** `round`: colour of the edge, if they are on a pattern. */
function figures(g: Sheet, n: number, colour: string, round: string | null = null): void {
  const all = [...String(n)], k = all.length > 1 ? 0.78 : 0.95, wide = (all.length * 70 - 10) * k;
  g.translate(50 - wide / 2, 50 - 50 * k);
  g.scale(k, k);
  for (const [paint, width] of [[round, 36], [colour, 15]] as const) {
    if (!paint) continue;
    g.save();
    g.strokeStyle = paint;
    g.lineWidth = width;
    g.lineJoin = 'miter';
    for (const d of all) {
      g.stroke(new Path2D(DIGITS[Number(d)]));
      g.translate(70, 0);
    }
    g.restore();
  }
}

/** Spots of a camouflage over an area in metres. */
function camouflage({ blotches: colours, splinter, tiger }: Coat, rnd: () => number, x0: number, x1: number, y0: number, y1: number, big: boolean): Spot[] {
  const size = splinter ? 1.7 : big ? 1 : 0.42, out: Spot[] = [];
  if (tiger) {
    // Crooked stripes across, pointed at both ends.
    const gap = big ? 1.1 : 0.62;
    for (let x = x0; x < x1; x += gap) for (let y = y0 - rnd(); y < y1; y += 1.1 + rnd() * 0.8) {
      const long = 0.6 + rnd() * 0.9, wide = gap * (0.16 + rnd() * 0.14), cx = x + rnd() * gap * 0.5, lean = (rnd() - 0.5) * 0.5;
      const at = (k: number, w: number): P2 => [cx + lean * k + w + Math.sin(k * 5) * wide * 0.5, y + k * long];
      out.push({ colour: colours[0], points: [at(0, 0), at(0.25, wide), at(0.6, wide * 0.8), at(1, 0), at(0.6, -wide * 0.5), at(0.25, -wide * 0.9)] });
    }
    return out;
  }
  for (const colour of colours) for (let i = 0; i < ((x1 - x0) * (y1 - y0)) / (size * size * 5); i++) {
    const cx = x0 + rnd() * (x1 - x0), cy = y0 + rnd() * (y1 - y0), n = splinter ? 4 : 9, r = size * (0.6 + rnd());
    out.push({ colour, points: Array.from({ length: n }, (_, k): P2 => {
      const a = (k / n) * Math.PI * 2, q = r * (splinter ? 0.8 + rnd() * 0.9 : 0.62 + rnd() * 0.66);
      return [cx + Math.cos(a) * q, cy + Math.sin(a) * q];
    }) });
  }
  return out;
}
/** A spot on the sheet: with the soft edge of a spray gun, or straight ones along a mask. */
function blot(g: Sheet, z: Zone, colour: string, p: P2[], hard: boolean): void {
  const n = p.length, [bx, by, bw, bh] = z.box;
  if (p.every(([x]) => x < bx) || p.every(([x]) => x > bx + bw) || p.every(([, y]) => y < by) || p.every(([, y]) => y > by + bh)) return;
  g.beginPath();
  if (hard) for (const [x, y] of p) g.lineTo(x, y);
  else for (let i = 0; i <= n; i++) {
    // Curves through the middles of the sides.
    const a = p[i % n], b = p[(i + 1) % n], mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    if (i) g.quadraticCurveTo(a[0], a[1], mx, my);
    else g.moveTo(mx, my);
  }
  g.closePath();
  g.fillStyle = g.strokeStyle = colour;
  g.lineJoin = 'round';
  for (const [w, a] of hard ? [[2, 0.5]] : [[10, 0.2], [5, 0.34]]) {
    g.globalAlpha = a;
    g.lineWidth = w;
    g.stroke();
  }
  g.globalAlpha = 1;
  g.fill();
}

/** Normal map from a grey relief (mid grey = flat). */
function reliefNormals(g: Sheet): Uint8Array<ArrayBuffer> {
  const { width: w, height: h } = g.canvas, px = new Uint32Array(g.getImageData(0, 0, w, h).data.buffer), out = new Uint8Array(w * h * 4), all = new Uint32Array(out.buffer).fill(0xffff8080);
  for (let y = 0; y < h; y++) {
    const up = (y ? y - 1 : y) * w, dn = (y < h - 1 ? y + 1 : y) * w, row = y * w;
    // Most of it is flat.
    for (let x = 1; x < w - 1; x++) {
      const l = px[row + x - 1], r = px[row + x + 1], u = px[up + x], d = px[dn + x];
      if (l !== r || u !== d) all[row + x] = 0xffff0000 | ((128 + ((u & 255) - (d & 255)) * 0.38) << 8) | (128 + ((l & 255) - (r & 255)) * 0.38);
    }
  }
  return out;
}
