// The music, played by the browser's own synthesiser: nothing to download and nobody else's rights.
// A march in D minor in layers; how many of them sound follows the battle.

/** 0 menu, 1 between waves, 2 fight, 3 boss or last aircraft. */
export type Level = 0 | 1 | 2 | 3;

const BPM = 116, STEP = 60 / BPM / 4; // s per sixteenth
const AHEAD = 0.25; // s scheduled in advance
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Chords: root in the bass and the notes above it (MIDI). */
const CHORDS: Record<string, [bass: number, notes: number[]]> = {
  Dm: [38, [57, 62, 65]], Bb: [34, [58, 62, 65]], C: [36, [55, 60, 64]], F: [41, [57, 60, 65]], Gm: [31, [58, 62, 67]], A: [33, [57, 61, 64]], Eb: [39, [58, 63, 67]],
};
/** Tunes: note and length in sixteenths; 0 = silence. Each is eight bars. */
type Tune = [note: number, length: number][];
const PARTS: { chords: string[]; tune: Tune }[] = [
  {
    chords: ['Dm', 'Dm', 'Bb', 'C', 'Dm', 'F', 'Gm', 'A'],
    tune: [[62, 6], [65, 2], [69, 8], [67, 4], [65, 4], [64, 4], [62, 4], [65, 6], [67, 2], [70, 8], [67, 12], [64, 4], [62, 6], [65, 2], [69, 8], [72, 8], [69, 8], [70, 6], [69, 2], [67, 4], [65, 4], [69, 12], [0, 4]],
  },
  {
    chords: ['F', 'C', 'Gm', 'Dm', 'Bb', 'F', 'Eb', 'A'],
    tune: [[72, 8], [69, 4], [72, 4], [76, 6], [74, 2], [72, 8], [74, 8], [70, 4], [67, 4], [69, 12], [0, 4], [70, 4], [72, 4], [74, 8], [72, 6], [69, 2], [65, 8], [67, 8], [70, 8], [69, 14], [0, 2]],
  },
];
const FORM = [0, 0, 1, 0]; // which part follows which
const BASS = [1, 0, 0, 1, 1, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 1];
const SNARE = [0, 0, 0, 0, 1, 0, 0, 0.35, 0, 0, 0.35, 0, 1, 0, 0.3, 0.45];

export class Music {
  private out: GainNode;
  private hall: ConvolverNode;
  private noise: AudioBuffer;
  private step = 0;
  private next = 0;
  private level: Level = 0;
  /** Asked for; changes at the next bar. */
  wanted: Level = 0;
  private _volume = 0.5;

  constructor(private ctx: BaseAudioContext, to: AudioNode) {
    this.out = ctx.createGain();
    this.out.gain.value = this._volume * 0.55;
    this.out.connect(to);
    // A hall: noise that dies away.
    const long = Math.floor(ctx.sampleRate * 1.9), echo = ctx.createBuffer(2, long, ctx.sampleRate);
    for (const c of [0, 1]) echo.getChannelData(c).forEach((_, i, d) => (d[i] = (Math.random() * 2 - 1) * (1 - i / long) ** 3.2));
    this.hall = ctx.createConvolver();
    this.hall.buffer = echo;
    const wet = ctx.createGain();
    wet.gain.value = 0.32;
    this.hall.connect(wet).connect(this.out);
    this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    this.noise.getChannelData(0).forEach((_, i, d) => (d[i] = Math.random() * 2 - 1));
  }

  set volume(v: number) {
    this._volume = v;
    this.out.gain.setTargetAtTime(v * 0.55, this.ctx.currentTime, 0.1);
  }

  /** Call often: writes the notes of the next moments. */
  update(now = this.ctx.currentTime): void {
    if (this._volume <= 0) {
      this.next = 0;
      return;
    }
    if (this.next < now) this.next = now + 0.05; // at the start, and after a pause
    while (this.next < now + AHEAD) {
      this.play(this.step, this.next);
      this.next += STEP;
      this.step++;
    }
  }

  private play(step: number, t: number): void {
    const at = step % 16, bar = Math.floor(step / 16) % 8, part = PARTS[FORM[Math.floor(step / 128) % FORM.length]];
    if (at === 0) this.level = this.wanted;
    const { level } = this, [bass, notes] = CHORDS[part.chords[bar]];
    if (at === 0) for (const n of notes) this.pad(n, t, STEP * 16, level === 0 ? 0.05 : 0.036);
    // The tune: strings when it is calm, brass in a fight.
    let s = step % 128;
    for (const [n, length] of part.tune) {
      if (s === 0 && n) {
        if (level >= 2) this.brass(n - (level === 3 ? 12 : 0), t, length * STEP, 0.11);
        else if (level === 0 || step % 256 >= 128) this.pad(n + 12, t, length * STEP, 0.045);
      }
      s -= length;
      if (s < 0) break;
    }
    if (level === 0) {
      if (at === 0 || at === 8) this.low(bass, t, STEP * 7, 0.13);
      return;
    }
    if (level === 1 ? at % 8 === 0 : BASS[at]) this.low(bass + (level === 3 && at % 8 === 6 ? 1 : 0), t, STEP * (level === 1 ? 6 : 1.7), 0.17);
    if (at % 8 === 0 || (level === 3 && at % 2 === 0)) this.drum(t, at % 8 === 0 ? 0.5 : 0.2);
    if (level === 1) return;
    if (SNARE[at]) this.snare(t, 0.13 * SNARE[at]);
    // Strings running up and down the chord.
    if (at % 2 === 0) this.pluck(notes[[0, 1, 2, 1][(at / 2) % 4]] + 12, t, 0.035);
    if (at === 0 && bar % 4 === 0) this.crash(t);
  }

  private voice(type: OscillatorType, f: number, t: number, length: number, detune = 0): OscillatorNode {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    o.start(t);
    o.stop(t + length);
    return o;
  }
  /** Gain that rises to `loud`, holds and dies away. */
  private shape(t: number, up: number, hold: number, down: number, loud: number): GainNode {
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(loud, t + up);
    g.gain.setValueAtTime(loud, t + Math.max(up, hold));
    g.gain.linearRampToValueAtTime(0, t + Math.max(up, hold) + down);
    return g;
  }
  private filter(type: BiquadFilterType, f: number, q = 0.7): BiquadFilterNode {
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = f;
    b.Q.value = q;
    return b;
  }

  private pad(n: number, t: number, length: number, loud: number): void {
    const g = this.shape(t, 0.25, length, 0.5, loud), f = this.filter('lowpass', 1300);
    for (const d of [-9, 0, 8]) this.voice('sawtooth', hz(n), t, length + 0.6, d).connect(f);
    f.connect(g);
    g.connect(this.out);
    g.connect(this.hall);
  }
  private brass(n: number, t: number, length: number, loud: number): void {
    const g = this.shape(t, 0.035, length * 0.8, 0.12, loud), f = this.filter('lowpass', 700, 1.2);
    f.frequency.setValueAtTime(600, t);
    f.frequency.linearRampToValueAtTime(2600, t + 0.07);
    f.frequency.setTargetAtTime(1500, t + 0.1, 0.2);
    for (const [k, d] of [[n, -5], [n, 6], [n - 12, 0]]) this.voice('sawtooth', hz(k), t, length + 0.2, d).connect(f);
    f.connect(g);
    g.connect(this.out);
    g.connect(this.hall);
  }
  private low(n: number, t: number, length: number, loud: number): void {
    const g = this.shape(t, 0.008, length * 0.7, 0.06, loud), f = this.filter('lowpass', 420);
    this.voice('sawtooth', hz(n), t, length + 0.1).connect(f);
    this.voice('triangle', hz(n), t, length + 0.1).connect(f);
    f.connect(g).connect(this.out);
  }
  private pluck(n: number, t: number, loud: number): void {
    const g = this.shape(t, 0.005, 0.03, 0.12, loud);
    this.voice('sawtooth', hz(n), t, 0.2).connect(this.filter('lowpass', 2400)).connect(g);
    g.connect(this.out);
    g.connect(this.hall);
  }
  private drum(t: number, loud: number): void {
    const o = this.voice('sine', 95, t, 0.45), g = this.ctx.createGain();
    o.frequency.exponentialRampToValueAtTime(42, t + 0.16);
    g.gain.setValueAtTime(loud, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    o.connect(g).connect(this.out);
  }
  private hiss(t: number, length: number, f: BiquadFilterNode, loud: number): void {
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = this.noise;
    g.gain.setValueAtTime(loud, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + length);
    s.connect(f).connect(g).connect(this.out);
    s.start(t, Math.random() * 0.4, length);
  }
  private snare(t: number, loud: number): void {
    this.hiss(t, 0.13, this.filter('bandpass', 2100, 0.6), loud * 2);
  }
  private crash(t: number): void {
    this.hiss(t, 0.9, this.filter('highpass', 5200), 0.05);
  }

  /** A few notes on top: a wave cleared, victory or defeat. */
  fanfare(kind: 'cleared' | 'won' | 'lost'): void {
    if (this._volume <= 0) return;
    const t = this.ctx.currentTime + 0.05;
    const notes: [number, number, number][] = kind === 'lost' ? [[62, 0, 0.5], [60, 0.5, 0.5], [58, 1, 0.5], [57, 1.5, 1.6], [50, 1.5, 1.6]]
      : [[62, 0, 0.14], [62, 0.16, 0.14], [62, 0.32, 0.14], [66, 0.48, 0.3], [69, 0.8, kind === 'won' ? 0.3 : 1], ...(kind === 'won' ? [[74, 1.15, 1.6], [69, 1.15, 1.6], [66, 1.15, 1.6]] as [number, number, number][] : [])];
    for (const [n, at, length] of notes) this.brass(n, t + at, length, 0.12);
  }
}
