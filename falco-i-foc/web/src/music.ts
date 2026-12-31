// The conductor: plays the score (sound/score.ts) with the orchestra that was made when the page
// opened (sound/orchestra.ts), and lets more of it in as the battle heats up.
import type { Bank } from './sound/bank';
import type { Instrument } from './sound/orchestra';
import { BOSS, CALM, CUES, FIGHTS, HIDDEN, MENU, type Section, type Song } from './sound/score';

/** hidden = they are looking for the player; boss = that, or the last aircraft. */
export type Mood = 'menu' | 'calm' | 'hidden' | 'fight' | 'boss';

const BEAT = 0.5, STEP = BEAT / 4; // s; 120 a minute
const AHEAD = 0.25; // s scheduled in advance
const NAMES: Record<string, number> = { C: 0, 'C#': 1, Db: 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, Ab: 8, A: 9, Bb: 10, B: 11 };
const { min, max } = Math;

interface Chord {
  bass: number;
  /** The three notes, from the G below middle C up, and the first again. */
  up: number[];
}
function chord(name: string): Chord {
  const [, root, minor, , under] = /^([A-G][#b]?)(m?)(\/([A-G][#b]?))?$/.exec(name)!, r = NAMES[root];
  const up = [r, r + (minor ? 3 : 4), r + 7].map((n) => 55 + ((((n - 55) % 12) + 12) % 12)).sort((a, b) => a - b);
  return { bass: 29 + ((((NAMES[under ?? root] - 29) % 12) + 12) % 12), up: [...up, up[0] + 12] };
}
interface Note {
  /** Sixteenths from the start, and how many it lasts. */
  at: number;
  long: number;
  midi: number;
}
function tune(text = ''): Note[] {
  let at = 0;
  return text.split(' ').filter(Boolean).flatMap((w) => {
    const [name, beats] = w.split(':'), long = Number(beats) * 4, here = at;
    at += long;
    return name === 'r' ? [] : [{ at: here, long, midi: NAMES[name.slice(0, -1)] + 12 * (Number(name.at(-1)) + 1) }];
  });
}
interface Part {
  chords: Chord[];
  tune: Map<number, Note>;
  under: Map<number, Note>;
  steps: number;
}
const parts = new Map<Section, Part>();
function read(s: Section): Part {
  let p = parts.get(s);
  if (!p) {
    const by = (t?: string) => new Map(tune(t).map((n) => [n.at, n]));
    const chords = s.chords.split(' ').map(chord);
    parts.set(s, (p = { chords, tune: by(s.tune), under: by(s.under), steps: chords.length * 8 }));
  }
  return p;
}
/** Where notes of one song go; when another starts, all of it fades at once. */
interface Bed {
  dry: GainNode;
  wet: GainNode;
}
interface How {
  loud: number;
  up?: number;
  down?: number;
  /** Everything above is taken away, Hz; `opens` = brass: dark, open, and half closed again. */
  bright?: number;
  opens?: boolean;
  pan?: number;
  hall?: number;
}

export class Music {
  private out: GainNode;
  private room: GainNode;
  private veil: BiquadFilterNode;
  private hall: ConvolverNode;
  private bed: Bed;
  private song: Song = MENU;
  /** Section of the form, and the sixteenth of it. */
  private section = 0;
  private step = 0;
  private next = 0;
  private mood: Mood | null = null;
  private wanted: Mood = 'menu';
  private since = 0;
  private heat = 0;
  private fights = Math.floor(Math.random() * FIGHTS.length);
  private left: { song: Song; section: number } | null = null;
  private struck = 0;
  /** Quiet music is written quiet; not so much that it is lost. */
  private gain = 1;
  private _volume = 0.5;

  constructor(private ctx: BaseAudioContext, to: AudioNode, private bank: Bank, private now: () => number) {
    this.veil = ctx.createBiquadFilter();
    this.veil.type = 'lowpass';
    this.veil.frequency.value = 18000;
    this.room = ctx.createGain(); // makes way for the battle
    this.out = ctx.createGain();
    this.out.gain.value = this._volume;
    // Nothing below what loudspeakers can give.
    const floor = ctx.createBiquadFilter();
    floor.type = 'highpass';
    floor.frequency.value = 42;
    this.veil.connect(floor).connect(this.room).connect(this.out).connect(to);
    this.hall = ctx.createConvolver();
    this.hall.buffer = hall(ctx);
    this.hall.connect(this.veil);
    this.bed = this.make();
  }

  set volume(v: number) {
    this._volume = v;
    this.out.gain.setTargetAtTime(v, this.now(), 0.1);
  }
  /** What is going on, and how hot it is, 0..1. */
  follow(mood: Mood, heat: number): void {
    if (mood !== this.wanted) this.since = this.now();
    this.wanted = mood;
    this.heat += (min(1, max(0, heat)) - this.heat) * (this.mood ? 0.03 : 1);
  }
  /** 1 = as it is … 0 = behind a wall: slow motion, or inside a cloud. */
  clear(k: number): void {
    this.veil.frequency.setTargetAtTime(450 * 40 ** k, this.now(), 0.12);
  }
  /** Steps back for a moment: `to` of its loudness. */
  yield(to: number, seconds: number): void {
    const t = this.now(), g = this.room.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(to, t, 0.03);
    g.setTargetAtTime(1, t + seconds * 0.3, seconds * 0.4);
  }

  /** Call often: writes the notes of the next moments. */
  update(): void {
    const now = this.now();
    if (this._volume <= 0 || !this.bank.complete) {
      this.next = 0;
      return;
    }
    if (this.next < now) this.next = now + 0.05; // at the start, and after a pause
    while (this.next < now + AHEAD) {
      if (this.step % 8 === 0) this.turn(this.next);
      this.play(this.next);
      this.next += STEP;
      this.step++;
    }
  }

  private make(): Bed {
    const dry = this.ctx.createGain(), wet = this.ctx.createGain();
    dry.connect(this.veil);
    wet.connect(this.hall);
    return { dry, wet };
  }
  /** Another bed; what sounded in the last one dies away in `seconds`. */
  private fresh(t: number, seconds: number): void {
    const { dry, wet } = this.bed;
    for (const g of [dry, wet]) {
      g.gain.setValueAtTime(1, t);
      g.gain.linearRampToValueAtTime(0, t + seconds);
    }
    if (this.ctx instanceof AudioContext) setTimeout(() => (dry.disconnect(), wet.disconnect()), (t - this.now() + seconds) * 1000 + 500);
    this.bed = this.make();
  }
  /** On the beat: is it time for another song, or for the next section of this one? */
  private turn(t: number): void {
    const { wanted, mood } = this;
    // Being seen and lost again, every few seconds, doesn't change the music each time.
    const sure = mood === null || t - this.since > (wanted === 'hidden' || mood === 'hidden' ? 1.2 : 0.1);
    if (wanted !== mood && sure) {
      if (mood) this.fresh(t, wanted === 'fight' || wanted === 'boss' ? 0.35 : 1.4);
      if (mood === 'fight' && wanted === 'hidden') this.left = { song: this.song, section: this.section };
      else if (wanted !== 'fight' && wanted !== 'hidden') this.left = null;
      this.mood = wanted;
      this.step = this.section = 0;
      if (wanted === 'fight' && this.left) ({ song: this.song, section: this.section } = this.left);
      else this.song = wanted === 'fight' ? FIGHTS[this.fights++ % FIGHTS.length] : { menu: MENU, calm: CALM, hidden: HIDDEN, boss: BOSS }[wanted];
      if (wanted === 'fight' || wanted === 'boss') {
        this.drum('boomDrum', t, 0.55, 0.3);
        this.drum('crash', t, 0.22, 0.4);
        if (wanted === 'boss') this.drum('braam', t, 0.6, 0.4);
      }
    } else if (this.step >= this.part.steps) {
      this.step = 0;
      this.section++;
      if (this.section >= this.song.form.length) {
        this.section = 0;
        if (this.mood === 'fight') this.song = FIGHTS[this.fights++ % FIGHTS.length];
      }
    }
  }
  private get part(): Part {
    return read(this.song.sections[this.song.form[this.section]]);
  }

  private play(t: number): void {
    this.gain = this.mood === 'menu' ? 1.35 : this.mood === 'calm' || this.mood === 'hidden' ? 1.4 : 1;
    const { step, song, part, mood, heat } = this, at = step % 16, bar = Math.floor(step / 16), now = part.chords[Math.floor(step / 8)];
    const fresh = step % 8 === 0 && (at === 0 || part.chords[Math.floor(step / 8) - 1] !== now);
    if (mood === 'menu') return this.land(t, now);
    const fight = mood === 'fight' || mood === 'boss', h = mood === 'boss' ? max(0.6, heat) : heat, last = bar % 4 === 3 && at >= 12;

    // What it stands on.
    const bass = song.bass[at];
    if (bass === 'X' || bass === 'x') {
      const loud = (bass === 'X' ? 1 : 0.6) * (fight ? 0.34 : 0.3);
      this.note('strings', now.bass + 12, t, STEP * 1.3, { loud, up: 0.006, down: 0.09, bright: fight ? 1500 + 900 * h : 700, pan: 0.2, hall: 0.2 });
      this.note('strings', now.bass, t, STEP * 1.5, { loud: loud * 0.8, up: 0.006, down: 0.1, bright: 700, pan: 0.25, hall: 0.12 });
      if (fight && h > 0.5 && bass === 'X') this.note('brass', now.bass + 12, t, STEP * 1.5, { loud: 0.16, up: 0.01, down: 0.08, bright: 1100, pan: 0.3, hall: 0.2 });
    }
    // Strings that run.
    const run = song.run[at];
    if (run !== '-' && run !== undefined) {
      const n = now.up[Number(run)] + (mood === 'boss' ? 0 : fight ? 0 : 12);
      if (fight) {
        this.note('strings', n, t, STEP * 0.8, { loud: (at % 4 ? 0.2 : 0.3) * (0.7 + 0.5 * h), up: 0.005, down: 0.07, bright: 3200 + 4200 * h, pan: -0.35, hall: 0.3 });
        if (h > 0.55) this.note('strings', n + 12, t, STEP * 0.7, { loud: at % 4 ? 0.09 : 0.15, up: 0.005, down: 0.06, bright: 8000, pan: -0.55, hall: 0.35 });
      } else this.note('harp', n, t, 1.5, { loud: mood === 'hidden' ? 0.3 : 0.26, down: 0.8, pan: -0.25, hall: 0.6 });
    }
    // Long chords underneath.
    if (fresh) {
      let long = 8;
      while (step + long < part.steps && part.chords[Math.floor((step + long) / 8)] === now) long += 8;
      this.pad(now, t, this.held(step) * STEP, mood === 'hidden' ? 0.09 : fight ? 0.07 + 0.08 * h : 0.13, mood === 'hidden' ? 900 : fight ? 2000 + 2600 * h : 1500);
      if (mood === 'boss' || h > 0.72) for (const n of now.up.slice(0, 3)) this.note('choir', n + (mood === 'boss' ? 0 : 12), t, long * STEP, { loud: 0.13, up: 0.12, down: 0.35, hall: 0.8 });
    }
    if (mood === 'hidden') {
      // A clock, a heart, and a note that stays.
      if (at % 4 === 2) this.drum('tick', t, 0.12, 0.2, 0.4);
      if (at === 0 || at === 3) this.drum('taiko', t, at ? 0.2 : 0.32, 0.25);
      if (at === 0 && bar % 2 === 0) for (const n of [74, 75]) this.note('strings', n, t, STEP * 30, { loud: 0.045, up: 1.2, down: 0.8, bright: 2600, pan: n === 74 ? -0.6 : 0.6, hall: 0.8 });
    } else if (mood === 'calm') {
      if (at === 0 || at === 6 || at === 8) this.drum('tambori', t, at ? 0.08 : 0.14, 0.4, 0.4);
      if (at === 0 && bar % 2 === 0) this.kettle(now, t, 0.24);
    } else this.battery(t, at, bar, h, last, now);

    const n = part.tune.get(step), u = part.under.get(step);
    if (n) this.sing(n, t, h);
    if (u && h > 0.42) this.note(song.lead === 'brass' ? 'strings' : 'brass', u.midi, t, u.long * STEP * 0.95, { loud: song.lead === 'brass' ? 0.24 : 0.15, up: 0.05, down: 0.15, bright: song.lead === 'brass' ? 3200 : 1500, pan: 0.4, hall: 0.45 });
    if (!part.tune.size && fight && at === 0 && bar % 4 === 0 && (mood === 'boss' || h > 0.5)) this.drum('braam', t, 0.32, 0.4);
  }
  /** Steps for which the chord that begins here lasts. */
  private held(step: number): number {
    const { chords } = this.part, i = Math.floor(step / 8);
    let k = i + 1;
    while (k < chords.length && same(chords[k], chords[i])) k++;
    return (k - i) * 8;
  }

  /** The tune, by whoever has it. */
  private sing(n: Note, t: number, h: number): void {
    const long = n.long * STEP, { mood, song } = this;
    if (mood === 'calm') return this.note('tenora', n.midi + 12, t, long * 0.96, { loud: 0.2, up: 0.05, down: 0.16, bright: 3600, pan: 0.15, hall: 0.8 });
    if (mood === 'boss') {
      for (const [o, loud] of [[0, 0.46], [-12, 0.34]] as const) this.note('brass', n.midi + o, t, long * 0.92, { loud, up: 0.02, down: 0.12, opens: true, bright: 2600, pan: 0.25, hall: 0.4 });
      return;
    }
    if (h < 0.22) return this.note('strings', n.midi, t, long * 0.97, { loud: 0.44, up: 0.05, down: 0.2, bright: 2600, pan: -0.2, hall: 0.5 });
    if (song.lead === 'tenora') {
      this.note('tenora', n.midi, t, long * 0.9, { loud: 0.6, up: 0.018, down: 0.08, bright: 7000, pan: 0.1, hall: 0.35 });
      this.note('strings', n.midi, t, long * 0.9, { loud: 0.32, up: 0.03, down: 0.1, bright: 5200, pan: -0.3, hall: 0.4 });
    } else this.note('brass', n.midi, t, long * 0.9, { loud: 0.54, up: 0.022, down: 0.1, opens: true, bright: 3400 + 1800 * h, pan: 0.15, hall: 0.4 });
    if (h > 0.6) {
      this.note('brass', n.midi - 12, t, long * 0.9, { loud: 0.3, up: 0.025, down: 0.1, opens: true, bright: 2200, pan: 0.35, hall: 0.35 });
      this.note('strings', n.midi + 12, t, long * 0.95, { loud: 0.22, up: 0.04, down: 0.15, bright: 6000, pan: -0.35, hall: 0.5 });
    }
  }
  private battery(t: number, at: number, bar: number, h: number, last: boolean, now: Chord): void {
    const { song } = this, k = song.drum[at];
    if (k === 'X') this.drum('taiko', t, 0.27 + 0.2 * h, 0.22, -0.05);
    else if (k === 'x' && h > 0.2) this.drum('tom', t, 0.14 + 0.2 * h, 0.25, 0.25);
    const s = song.snare[at];
    if (h > 0.33 && (s === 'X' || s === 'x')) this.drum('snare', t, (s === 'X' ? 0.17 : 0.07) * (0.6 + 0.6 * h), 0.3, -0.15);
    if (song.lead === 'tenora' && k === 'X') this.drum('tambori', t, 0.13, 0.3, 0.45);
    if (h > 0.5 && at % 2 === 0) this.drum('tick', t, at % 4 ? 0.09 : 0.05, 0.1, 0.5);
    if (at === 0 && bar % 2 === 0) this.kettle(now, t, 0.22 + 0.12 * h);
    // Every four bars they call for the next four.
    if (last && h > 0.25) this.drum(at % 2 ? 'tom' : 'taiko', t, 0.2 + 0.09 * (at - 12), 0.25, (at - 13.5) * 0.3);
    if (bar % 8 === 7 && at === 0) this.drum('swell', t, 0.14 + 0.12 * h, 0.3);
    if (bar % 8 === 0 && at === 0 && this.step + this.section > 0) this.drum('crash', t, 0.12 + 0.12 * h, 0.4);
  }
  /** The menu: the land, before anything happens. Each section, someone else's. */
  private land(t: number, now: Chord): void {
    const { step, part, section } = this, at = step % 16, bar = Math.floor(step / 16);
    const starts = step === 0 || (step % 8 === 0 && !same(part.chords[step / 8 - 1], now));
    if (starts) {
      const long = this.held(step) * STEP;
      this.pad(now, t, long, 0.16, 1100 + 350 * section);
      this.note('strings', now.bass + 12, t, long, { loud: 0.26, up: 0.3, down: 0.6, bright: 700, pan: 0.2, hall: 0.4 });
      this.note('harp', now.bass + 12, t, 2.4, { loud: 0.36, down: 1, pan: -0.2, hall: 0.6 });
      if (section >= 3) for (const n of now.up.slice(0, 3)) this.note('choir', n + (section === 4 ? 12 : 0), t, long, { loud: 0.12, up: 0.5, down: 0.8, hall: 0.9 });
    }
    const run = MENU.run[at];
    if (run !== '-') this.note('harp', now.up[Number(run)] + 12, t, 1.6, { loud: at % 8 ? 0.17 : 0.24, down: 0.9, pan: -0.3 + (Number(run) / 3) * 0.5, hall: 0.7 });
    if (section >= 3 && at === 0 && bar % 2 === 0) this.kettle(now, t, 0.26);
    if (section >= 2 && bar === 7 && at === 0) this.drum('swell', t, 0.11, 0.4);
    const n = part.tune.get(step), u = part.under.get(step);
    if (n) {
      const long = n.long * STEP * 0.98, horn = { loud: 0.34, up: 0.09, down: 0.3, bright: 1250, pan: 0.3, hall: 0.8 };
      if (section === 1) this.note('brass', n.midi, t, long, horn);
      else if (section === 2) this.note('tenora', n.midi, t, long, { loud: 0.27, up: 0.06, down: 0.22, bright: 4200, pan: 0.1, hall: 0.8 });
      else {
        this.note('strings', n.midi + (section === 4 ? 0 : 12), t, long, { loud: 0.3, up: 0.09, down: 0.3, bright: 3600, pan: -0.25, hall: 0.7 });
        this.note('brass', n.midi - (section === 4 ? 12 : 0), t, long, { ...horn, bright: 1700 });
      }
    }
    if (u && section >= 2) this.note(section === 2 ? 'strings' : 'brass', u.midi, t, u.long * STEP, { loud: 0.17, up: 0.15, down: 0.3, bright: 1300, pan: 0.4, hall: 0.6 });
  }

  /** A few bars of their own: a wave cleared, victory or defeat. What was playing stops for them. */
  fanfare(kind: keyof typeof CUES): void {
    if (this._volume <= 0 || !this.bank.complete) return;
    const c = CUES[kind], t = this.now() + 0.06, lost = kind === 'lost', chords = c.chords.split(' ').map(chord);
    this.fresh(t - 0.03, lost ? 1.2 : 0.3);
    this.gain = lost ? 1.5 : 2.1;
    if (lost) this.drum('boomDrum', t, 0.7, 0.5);
    else if (kind === 'won') this.drum('crash', t, 0.3, 0.4);
    chords.forEach((x, i) => {
      if (i && same(x, chords[i - 1])) return;
      let k = i + 1;
      while (k < chords.length && same(chords[k], x)) k++;
      const at = t + i * 2 * BEAT, long = (k - i) * 2 * BEAT - 0.05;
      this.pad(x, at, long, lost ? 0.18 : 0.2, lost ? 1300 : 3200);
      this.note('strings', x.bass + 12, at, long, { loud: 0.4, up: 0.03, down: 0.4, bright: 900, hall: 0.4 });
      this.kettle(x, at, lost ? 0.3 : 0.5);
      if (kind === 'won') for (const n of x.up.slice(0, 3)) this.note('choir', n + 12, at, long, { loud: 0.16, up: 0.08, down: 0.5, hall: 0.8 });
    });
    for (const n of tune(c.tune)) {
      const at = t + n.at * STEP, long = n.long * STEP * 0.94;
      if (lost) this.note('tenora', n.midi, at, long, { loud: 0.3, up: 0.05, down: 0.3, bright: 3200, hall: 0.9 });
      else {
        this.note('brass', n.midi, at, long, { loud: 0.4, up: 0.02, down: 0.15, opens: true, bright: 4800, pan: 0.15, hall: 0.5 });
        this.note('brass', n.midi - 12, at, long, { loud: 0.28, up: 0.02, down: 0.15, opens: true, bright: 2600, pan: 0.35, hall: 0.4 });
      }
    }
    if (kind === 'won') for (let i = 0; i < 8; i++) this.drum('snare', t + (6 + i / 4) * BEAT, 0.06 + 0.02 * i, 0.3);
    if (kind === 'won') this.drum('crash', t + 8 * BEAT, 0.34, 0.5);
    this.gain = 1;
    this.next = t + c.beats * BEAT;
    this.step = 0;
    this.mood = this.left = null;
  }
  /** The player shoots one down: the orchestra strikes with it, on the beat, higher with each in a row. */
  strike(combo: number): void {
    const now = this.now();
    if (this._volume <= 0 || !this.bank.complete || (this.mood !== 'fight' && this.mood !== 'boss' && this.mood !== 'hidden') || now - this.struck < 0.4) return;
    this.struck = now;
    let t = this.next - (this.step % 2) * STEP;
    while (t - 2 * STEP > now + 0.02) t -= 2 * STEP;
    if (t < now) t += 2 * STEP;
    const { chords } = this.part, c = chords[min(chords.length - 1, Math.floor(this.step / 8))], n = min(6, max(0, combo - 1));
    this.kettle(c, t, 0.6);
    this.drum('crash', t, 0.13 + 0.02 * n, 0.4);
    for (let i = 0; i < 3; i++) this.note('brass', c.up[(n + i) % 3] + 12 * Math.floor((n + i) / 3), t, 0.24, { loud: 0.27, up: 0.012, down: 0.2, opens: true, bright: 5200, pan: 0.3 - 0.25 * i, hall: 0.6 });
  }

  // ---------- Instruments ----------
  private pad(c: Chord, t: number, long: number, loud: number, bright: number): void {
    c.up.slice(0, 3).forEach((n, i) => {
      for (const side of [-1, 1]) this.note('strings', n, t, long, { loud: loud * 0.75, up: 0.22, down: 0.45, bright, pan: side * (0.75 - 0.2 * i), hall: 0.5 });
    });
  }
  private kettle(c: Chord, t: number, loud: number): void {
    // It is tuned to D: to the root, up or down, by the shortest way.
    const by = ((((c.bass - 38) % 12) + 18) % 12) - 6;
    this.drum('kettle', t, loud, 0.35, -0.2, 2 ** (by / 12));
  }
  private drum(name: string, t: number, loud: number, hall: number, pan = 0, speed = 1): void {
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = this.bank.one(name);
    s.playbackRate.value = speed;
    g.gain.value = loud * this.gain;
    s.connect(g);
    this.place(g, pan, hall);
    s.start(t);
  }
  private note(who: Instrument, midi: number, t: number, long: number, how: How): void {
    const { buffer, speed, loop } = this.bank.note(who, midi), c = this.ctx, s = c.createBufferSource(), g = c.createGain();
    const { up = 0.004, down = 0.1, bright, opens } = how, loud = how.loud * this.gain, end = t + max(up, long);
    s.buffer = buffer;
    s.playbackRate.value = speed;
    s.loop = loop;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(loud, t + up);
    if (opens) g.gain.setTargetAtTime(loud * 0.72, t + up, 0.25);
    else g.gain.setValueAtTime(loud, end);
    g.gain.setTargetAtTime(0, end, down / 3);
    if (bright) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 0;
      if (opens) {
        f.frequency.setValueAtTime(bright * 0.22, t);
        f.frequency.linearRampToValueAtTime(bright, t + up * 2 + 0.03);
        f.frequency.setTargetAtTime(bright * 0.5, t + up * 2 + 0.05, 0.3);
      } else f.frequency.value = bright;
      s.connect(f).connect(g);
    } else s.connect(g);
    this.place(g, how.pan ?? 0, how.hall ?? 0.3);
    // Not from the same place every time: no two bows alike.
    s.start(t, loop ? Math.random() * buffer.duration : 0);
    s.stop(end + down * 2);
  }
  private place(from: AudioNode, pan: number, hall: number): void {
    const p = this.ctx.createStereoPanner(), w = this.ctx.createGain();
    p.pan.value = max(-1, min(1, pan));
    w.gain.value = hall;
    from.connect(p).connect(this.bed.dry);
    p.connect(w).connect(this.bed.wet);
  }
}
const same = (a: Chord, b: Chord): boolean => a.bass === b.bass && a.up[0] === b.up[0] && a.up[1] === b.up[1] && a.up[2] === b.up[2];

/** A concert hall: the first echoes from the walls, then a tail that loses its brightness as it goes. */
function hall(ctx: BaseAudioContext): AudioBuffer {
  const R = ctx.sampleRate, long = Math.floor(R * 2.3), b = ctx.createBuffer(2, long, R);
  for (const c of [0, 1]) {
    const x = b.getChannelData(c);
    let low = 0;
    for (let i = 0; i < long; i++) {
      const t = i / R, k = 0.12 + 0.55 * Math.exp(-t * 2.6);
      low += (Math.random() * 2 - 1 - low) * k;
      x[i] = low * Math.exp(-t * 3) * min(1, t / 0.02);
    }
    for (let i = 0; i < 9; i++) x[Math.floor(R * (0.011 + 0.009 * i + Math.random() * 0.007))] += (Math.random() < 0.5 ? -1 : 1) * 0.8 * 0.8 ** i;
  }
  return b;
}
