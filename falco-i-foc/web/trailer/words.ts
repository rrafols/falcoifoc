// What is written over the picture. Each text is drawn once, large, and then only shown, a little larger from frame to frame:
// letters that are set anew in every frame jump from pixel to pixel. Texts that follow each other dissolve into one another.
import timeline from './timeline.json';

export interface Words {
  from: number;
  to: number;
  style: string;
  ca: string;
  en: string;
}
/** The last text stays. */
const END = timeline.seconds;
export type Lang = 'ca' | 'en';
const FONT = '"DIN Condensed", "Avenir Next Condensed", sans-serif';
const CREDITS: Record<Lang, string> = {
  ca: 'Fotos aèries: PNOA, CC BY 4.0 scne.es  ·  Barcelona en 3D i LiDAR: © ICGC  ·  Relleu: © Mapterhorn, © ICGC  ·  Edificis: © Dirección General del Catastro  ·  Carrers i vies: © OpenStreetMap  ·  Arbres: Open Data BCN',
  en: 'Aerial photos: PNOA, CC BY 4.0 scne.es  ·  3D Barcelona and LiDAR: © ICGC  ·  Elevation: © Mapterhorn, © ICGC  ·  Buildings: © Dirección General del Catastro  ·  Streets and railways: © OpenStreetMap  ·  Trees: Open Data BCN',
};
/** Rows of each style: size and spacing (of the height, and of the size), and where its middle is. */
interface Style { size: number; track: number; y: number; colour?: string; in?: number; out?: number }
const STYLES: Record<string, Style> = {
  line: { size: 0.066, track: 0.16, y: 0.86 },
  card: { size: 0.105, track: 0.2, y: 0.51 },
  tag: { size: 0.066, track: 0.4, y: 0.872 },
  place: { size: 0.074, track: 0.18, y: 0.83 },
  radio: { size: 0.062, track: 0.07, y: 0.865, colour: '#ffe2a0', in: 0.3, out: 0.35 },
};
const smooth = (k: number) => { const c = Math.min(1, Math.max(0, k)); return c * c * c * (c * (c * 6 - 15) + 10); };
const FINE = 2; // times the pixels of the picture

const drawn = new Map<string, HTMLCanvasElement>();
/** A row of letters with its shadow, with room around it. */
function row(text: string, h: number, size: number, track: number, colour: string, weight = 700): HTMLCanvasElement {
  const id = [text, h, size, track, colour].join('|'), known = drawn.get(id);
  if (known) return known;
  const c = document.createElement('canvas'), g = c.getContext('2d')!, px = h * size * FINE, set = () => {
    g.font = `${weight} ${px}px ${FONT}`;
    g.letterSpacing = `${px * track}px`;
    g.textBaseline = 'middle';
  };
  set();
  const wide = g.measureText(text).width, room = h * 0.07 * FINE;
  c.width = Math.ceil(wide - px * track + 2 * room);
  c.height = Math.ceil(px * 1.3 + 2 * room);
  set();
  g.fillStyle = colour;
  // Twice: a wide veil, so that it can be read over anything, and a close edge.
  for (const [blur, dark] of [[0.035, 0.6], [0.01, 0.75]]) {
    g.shadowColor = `rgba(6,8,14,${dark})`;
    g.shadowBlur = h * blur * FINE;
    g.fillText(text, room, c.height / 2);
  }
  drawn.set(id, c);
  return c;
}

export function write(canvas: HTMLCanvasElement, time: number, words: Words[], lang: Lang): void {
  const g = canvas.getContext('2d')!, { width: w, height: h } = canvas;
  g.clearRect(0, 0, w, h);
  g.imageSmoothingQuality = 'high';
  for (const word of words) {
    if (time < word.from || time >= word.to) continue;
    const t = time - word.from, s = STYLES[word.style], came = smooth(t / (s.in ?? 0.75)), stays = word.to >= END ? 1 : smooth((word.to - time) / (s.out ?? 0.6)), there = came * stays;
    const show = (pic: HTMLCanvasElement, y: number, grow: number, alpha: number, soft = 0) => {
      const k = grow / FINE, across = pic.width * k, high = pic.height * k;
      g.save();
      g.globalAlpha = alpha;
      if (soft > 0.05) g.filter = `blur(${soft}px)`;
      g.drawImage(pic, (w - across) / 2, h * y - high / 2, across, high);
      g.restore();
    };
    // Out of focus as it comes and goes, and never quite still.
    const grow = 0.985 + 0.009 * t, soft = (1 - there) * h * 0.009;
    const [first, second] = word[lang].split('|');
    show(row(word.style === 'radio' ? `FALCÓ 2  ·  “${first}”` : first, h, s.size, s.track, s.colour ?? '#fff6e6'), s.y, grow, there, soft);
    if (second) show(row(second, h, s.size * 0.62, 0.34, '#fff6e6', 500), s.y + 0.078, grow, there * smooth((t - 0.5) / 0.7), soft);
    // The licence of the photos asks for it.
    if (word.style === 'tag') show(row(CREDITS[lang], h, 0.0185, 0.03, '#fff6e6', 500), 0.972, 1, there * 0.9);
  }
}
