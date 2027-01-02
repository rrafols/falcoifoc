// The map of the damage in the newspaper: the town as an old engraving, with its streets, its blocks and the sea in ink, and on
// top, in the paper's second colour, what fell on it.
import type { HarmKind, Spot } from './harm';

export interface Plan {
  /** Middle, and half of what is seen from side to side (m). */
  at: [number, number];
  half: number;
  /** Streets: their points, and how wide they are (m). */
  streets: { x: ArrayLike<number>; y: ArrayLike<number>; wide: number }[];
  /** Houses whose walls are known, and whether there is one in a place of the 3D cities. */
  houses: (readonly (readonly [number, number, ...number[]])[])[];
  built: (x: number, y: number) => boolean;
  sea: (x: number, y: number) => boolean;
  spots: Spot[];
}

const INK = '33,28,21', PAPER = '#efe6d0', RED = '#a32a1a';

/** One of the signs of the map; also for its legend. */
export function sign(g: CanvasRenderingContext2D, kind: HarmKind, x: number, y: number, r: number): void {
  const path = (points: [number, number][]) => {
    g.beginPath();
    points.forEach(([a, b], i) => (i ? g.lineTo(x + a * r, y + b * r) : g.moveTo(x + a * r, y + b * r)));
    g.closePath();
  };
  g.save();
  g.lineJoin = 'round';
  g.strokeStyle = PAPER;
  g.lineWidth = r * 0.45;
  if (kind === 'blast') path(Array.from({ length: 16 }, (_, i): [number, number] => { const a = (i * Math.PI) / 8, k = i % 2 ? 0.36 : 0.85; return [Math.cos(a) * k, Math.sin(a) * k]; }));
  else if (kind === 'fire') {
    g.beginPath();
    g.moveTo(x + 0.1 * r, y - 1.25 * r);
    g.bezierCurveTo(x + 0.2 * r, y - 0.6 * r, x + 0.95 * r, y - 0.3 * r, x + 0.75 * r, y + 0.4 * r);
    g.bezierCurveTo(x + 0.6 * r, y + 1.05 * r, x - 0.6 * r, y + 1.05 * r, x - 0.75 * r, y + 0.4 * r);
    g.bezierCurveTo(x - 0.85 * r, y, x - 0.5 * r, y - 0.25 * r, x - 0.42 * r, y - 0.6 * r);
    g.bezierCurveTo(x - 0.2 * r, y - 0.45 * r, x - 0.1 * r, y - 0.7 * r, x + 0.1 * r, y - 1.25 * r);
    g.closePath();
  } else path([[-0.75, -0.75], [0.75, -0.75], [0.75, 0.75], [-0.75, 0.75]]);
  g.stroke();
  g.fillStyle = kind === 'hit' ? PAPER : kind === 'down' ? `rgb(${INK})` : RED;
  g.fill();
  if (kind === 'hit' || kind === 'down') {
    // Half black where it still stands, and crossed out where it doesn't.
    g.strokeStyle = kind === 'hit' ? `rgb(${INK})` : PAPER;
    g.lineWidth = r * 0.24;
    if (kind === 'hit') {
      g.stroke();
      path([[-0.75, 0.75], [0.75, -0.75], [0.75, 0.75]]);
      g.fillStyle = `rgb(${INK})`;
      g.fill();
    } else {
      g.beginPath();
      for (const s of [-1, 1]) {
        g.moveTo(x - 0.45 * r, y - 0.45 * r * s);
        g.lineTo(x + 0.45 * r, y + 0.45 * r * s);
      }
      g.stroke();
    }
  }
  g.restore();
}

/** Puddles and islets smaller than this many squares are only mistakes of the heights. */
function tidy(wet: Uint8Array, across: number, least: number): void {
  const seen = new Uint8Array(wet.length);
  for (let from = 0; from < wet.length; from++) {
    if (seen[from]) continue;
    const kind = wet[from], patch = [from];
    seen[from] = 1;
    for (let k = 0; k < patch.length; k++) {
      const at = patch[k], i = at % across;
      for (const to of [i ? at - 1 : -1, i < across - 1 ? at + 1 : -1, at - across, at + across]) if (to >= 0 && to < wet.length && !seen[to] && wet[to] === kind) {
        seen[to] = 1;
        patch.push(to);
      }
    }
    if (patch.length < least) for (const at of patch) wet[at] = 1 - kind;
  }
}
/** The same, 0..1, with its steps rounded off. */
function soften(wet: Uint8Array, across: number): Float32Array {
  let now = Float32Array.from(wet);
  const down = wet.length / across;
  for (let pass = 0; pass < 2; pass++) now = now.map((_, at) => {
    const i = at % across, j = Math.floor(at / across);
    let sum = 0, n = 0;
    for (let b = Math.max(0, j - 1); b <= Math.min(down - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(across - 1, i + 1); a++, n++) sum += now[b * across + a];
    return sum / n;
  });
  return now;
}

export function drawPlan(g: CanvasRenderingContext2D, left: number, top: number, w: number, h: number, p: Plan, name: string, font: string): void {
  const k = w / 2 / p.half, X = (x: number) => left + w / 2 + (x - p.at[0]) * k, Y = (y: number) => top + h / 2 - (y - p.at[1]) * k;
  const east = (px: number) => p.at[0] + (px - w / 2) / k, north = (py: number) => p.at[1] - (py - h / 2) / k;
  g.save();
  g.beginPath();
  g.rect(left, top, w, h);
  g.clip();
  g.fillStyle = PAPER;
  g.fillRect(left, top, w, h);

  // What is built: a tone, and the strokes of the engraver over it.
  for (let j = 0; j < h; j += 2) for (let i = 0; i < w; i += 2) {
    if (!p.built(east(i + 1), north(j + 1))) continue;
    g.fillStyle = `rgba(${INK},${(i + j) % 6 === 0 ? 0.62 : 0.3})`;
    g.fillRect(left + i, top + j, 2, 2);
  }
  g.fillStyle = `rgba(${INK},0.72)`;
  for (const house of p.houses) {
    g.beginPath();
    for (const [x, y] of house) g.lineTo(X(x), Y(y));
    g.fill();
  }

  // The sea: fine lines that wave a little, and the coast.
  const S = 3, across = Math.ceil(w / S) + 2, down = Math.ceil(h / S) + 2, wet = new Uint8Array(across * down);
  for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) wet[j * across + i] = p.sea(east(i * S), north(j * S)) ? 1 : 0;
  tidy(wet, across, 110);
  const tide = soften(wet, across);
  for (let j = 0; j < down; j++) for (let i = 0; i < across; i++) {
    if (tide[j * across + i] < 0.5) continue;
    g.fillStyle = PAPER;
    g.fillRect(left + i * S - S / 2, top + j * S - S / 2, S, S);
  }
  // Streets: paper between two lines of ink.
  const wide = (s: { wide: number }) => Math.max(0.7, s.wide * k);
  g.lineCap = g.lineJoin = 'round';
  for (const casing of [true, false]) {
    g.strokeStyle = casing ? `rgba(${INK},0.5)` : PAPER;
    for (const s of p.streets) {
      g.beginPath();
      for (let i = 0; i < s.x.length; i++) g.lineTo(X(s.x[i]), Y(s.y[i]));
      g.lineWidth = wide(s) + (casing ? 1 : 0);
      g.stroke();
    }
  }
  g.fillStyle = `rgba(${INK},0.5)`;
  for (let j = 0; j < down; j += 2) for (let i = 0; i < across; i++) if (tide[j * across + i] >= 0.5) g.fillRect(left + i * S, top + j * S + Math.sin(i * 0.55 + j) * 0.9, S, 0.8);
  // The coast goes through each square where the tide is at a half.
  g.strokeStyle = `rgba(${INK},0.9)`;
  g.lineWidth = 1.5;
  g.beginPath();
  for (let j = 1; j < down; j++) for (let i = 1; i < across; i++) {
    const at = j * across + i, a = tide[at - across - 1], b = tide[at - across], c = tide[at], d = tide[at - 1], x = left + (i - 1) * S, y = top + (j - 1) * S;
    const cut = (from: number, to: number) => ((0.5 - from) / (to - from)) * S, ends: [number, number][] = [];
    if (a < 0.5 !== b < 0.5) ends.push([x + cut(a, b), y]);
    if (b < 0.5 !== c < 0.5) ends.push([x + S, y + cut(b, c)]);
    if (d < 0.5 !== c < 0.5) ends.push([x + cut(d, c), y + S]);
    if (a < 0.5 !== d < 0.5) ends.push([x, y + cut(a, d)]);
    for (let e = 0; e + 1 < ends.length; e += 2) {
      g.moveTo(...ends[e]);
      g.lineTo(...ends[e + 1]);
    }
  }
  g.stroke();

  // The damage: the worst on top, and nothing twice in the same place.
  const order: HarmKind[] = ['down', 'fire', 'hit', 'blast'], shown: Spot[] = [];
  for (const kind of order) for (const s of p.spots) if (s.kind === kind && !shown.some((o) => Math.hypot(o.x - s.x, o.y - s.y) * k < (o.kind === kind ? 5 : 8))) shown.push(s);
  for (const s of shown.reverse()) sign(g, s.kind, X(s.x), Y(s.y), 8);

  // The name, a scale and the north.
  const label = (text: string, x: number, y: number, size: number, style: string, align: CanvasTextAlign) => {
    g.font = `${style} ${size}px ${font}`;
    g.textAlign = align;
    g.strokeStyle = PAPER;
    g.lineWidth = 4;
    g.strokeText(text, x, y);
    g.fillStyle = `rgb(${INK})`;
    g.fillText(text, x, y);
  };
  label(name, left + 12, top + 27, 22, 'italic 700', 'left');
  const long = [2000, 1000, 500, 200, 100].find((m) => m * k < w * 0.3) ?? 100, right = left + w - 14, low = top + h - 12;
  g.fillStyle = PAPER;
  g.fillRect(right - long * k - 7, low - 23, long * k + 14, 30);
  g.fillStyle = `rgb(${INK})`;
  g.fillRect(right - long * k, low - 2, long * k, 2);
  for (const x of [right - long * k, right - 1.5]) g.fillRect(x, low - 7, 1.5, 7);
  label(long < 1000 ? `${long} m` : `${long / 1000} km`, right - (long * k) / 2, low - 7, 13, '400', 'center');
  label('N', right - 6, top + 46, 16, '700', 'center');
  g.beginPath();
  for (const [x, y] of [[0, 9], [5, 30], [0, 25], [-5, 30]]) g.lineTo(right - 6 + x, top + y);
  g.fill();
  g.restore();
  g.lineWidth = 1.5;
  g.strokeStyle = `rgb(${INK})`;
  g.strokeRect(left, top, w, h);
}
