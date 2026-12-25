// What is written over the picture.
export interface Words {
  from: number;
  to: number;
  style: string;
  ca: string;
  en: string;
}
const FONT = '"DIN Condensed", "Avenir Next Condensed", sans-serif';
const CREDITS = 'Fotos aèries: PNOA, CC BY 4.0 scne.es  ·  Barcelona en 3D: © ICGC  ·  Relleu: © Mapterhorn, © ICGC';
const ease = (k: number) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;

export function write(canvas: HTMLCanvasElement, time: number, words: Words[], subtitles: 'ca' | 'en'): void {
  const g = canvas.getContext('2d')!, { width: w, height: h } = canvas;
  g.clearRect(0, 0, w, h);
  for (const word of words) {
    if (time < word.from - 1e-6 || time >= word.to - 1e-6) continue;
    const t = time - word.from, left = word.to - time, card = word.style === 'card';
    g.save();
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.globalAlpha = card ? 1 : Math.min(ease(t / 0.35), ease(left / 0.22));
    g.fillStyle = '#fff6e6';
    g.shadowColor = 'rgba(8,10,16,0.75)';
    g.shadowBlur = h * 0.018;
    // The letters drift apart a little, slowly.
    const put = (text: string, size: number, track: number, y: number, weight = 700) => {
      g.font = `${weight} ${h * size}px ${FONT}`;
      g.letterSpacing = `${h * size * track}px`;
      g.fillText(text, w / 2 + (h * size * track) / 2, h * y);
    };
    const drift = 0.012 * t;
    if (word.style === 'line') put(word.ca, 0.052, 0.16 + drift, 0.845);
    else if (card) put(word.ca, 0.105, 0.2 + drift * 2, 0.51);
    else if (word.style === 'tag') {
      put(word.ca, 0.062, 0.42 + drift, 0.875);
      // The licence of the photos asks for it.
      put(CREDITS, 0.0165, 0.04, 0.978, 500);
    } else {
      // Radio: said by someone, and not quite steady.
      g.globalAlpha *= 0.86 + 0.14 * Math.sin(time * 97) * Math.sin(time * 41);
      g.fillStyle = '#ffe2a0';
      g.shadowColor = 'rgba(0,0,0,0.95)';
      g.shadowBlur = h * 0.03;
      put(`FALCÓ 2  ·  «${word.ca}»`, 0.056, 0.08, 0.865);
    }
    if (subtitles === 'en') {
      g.fillStyle = '#ffffff';
      g.globalAlpha *= 0.92;
      put(word.en, 0.044, 0.03, card ? 0.63 : 0.935, 500);
    }
    g.restore();
  }
}
