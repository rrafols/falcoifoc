// Frame rate over the last half minute: a small panel with the current rate, the lowest one and a bar per
// quarter of a second: bright up to the slowest frame in it, faint up to the average.
const BARS = 120, EVERY = 250; // ms per bar
const GOOD = '#7ee08a', FAIR = '#ffd166', POOR = '#ff7b6b';
const colorOf = (fps: number) => (fps >= 55 ? GOOD : fps >= 30 ? FAIR : POOR);

export class FpsHistory {
  static readonly width = 172;
  static readonly height = 62;
  private bars: { fps: number; low: number }[] = [];
  private frames = 0;
  private sum = 0;
  private longest = 0;

  /** A frame that took this long. */
  add(ms: number): void {
    this.frames++;
    this.sum += ms;
    this.longest = Math.max(this.longest, ms);
    if (this.sum < EVERY) return;
    this.bars.push({ fps: (this.frames * 1000) / this.sum, low: 1000 / this.longest });
    if (this.bars.length > BARS) this.bars.shift();
    this.frames = this.sum = this.longest = 0;
  }

  draw(g: CanvasRenderingContext2D, x: number, y: number): void {
    const { width: w, height: h } = FpsHistory, left = x + 10, bottom = y + h - 7, tall = 28, step = (w - 20) / BARS;
    g.save();
    g.fillStyle = 'rgba(10, 16, 22, 0.55)';
    g.beginPath();
    g.roundRect(x, y, w, h, 8);
    g.fill();
    const now = this.bars.at(-1);
    if (now) {
      const last = this.bars.slice(-4), fps = last.length / last.reduce((s, b) => s + 1 / b.fps, 0);
      // The scale follows the screen: 60, 120 or more.
      const top = Math.max(60, Math.ceil(Math.max(...this.bars.map((b) => b.fps)) / 30) * 30);
      const at = (v: number) => (Math.min(v, top) / top) * tall;
      this.bars.forEach((b, i) => {
        const bx = left + (BARS - this.bars.length + i) * step;
        g.fillStyle = colorOf(b.fps);
        g.globalAlpha = 0.35;
        g.fillRect(bx, bottom - at(b.fps), step, at(b.fps));
        g.fillStyle = colorOf(b.low);
        g.globalAlpha = 0.95;
        g.fillRect(bx, bottom - at(b.low), step, at(b.low));
      });
      g.globalAlpha = 0.45;
      g.fillStyle = '#fff';
      if (top > 60) g.fillRect(left, bottom - at(60), w - 20, 0.75);
      g.globalAlpha = 1;
      g.textAlign = 'left';
      g.font = '600 13px ui-sans-serif, system-ui, sans-serif';
      g.fillStyle = colorOf(fps);
      g.fillText(`${Math.round(fps)} fps`, left, y + 18);
      g.textAlign = 'right';
      g.font = '11px ui-sans-serif, system-ui, sans-serif';
      g.fillStyle = '#c9d4df';
      g.fillText(`lowest ${Math.round(Math.min(...this.bars.map((b) => b.low)))}`, x + w - 10, y + 18);
    }
    g.restore();
  }
}
