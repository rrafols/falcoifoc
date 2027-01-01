// Everything that has to be made before it can be heard, in the order in which it is needed.
import { type Wave, setRate } from './dsp';
import { EFFECTS } from './effects';
import { ENGINES } from './engines';
import { DRUMS, PITCHED } from './orchestra';

/** Samples per second: of the effects, of what has little up there, and of what has nothing: less memory. */
const FINE = 44100, PLAIN = 32000, DULL = 16000;
const LOW = new Set(['farBoom', 'farBomb', 'farThunder', 'kettle', 'boomDrum', 'braam', 'engine diesel']);
export interface Made {
  /** Its name, and for notes the pitch: `strings 40`. */
  name: string;
  rate: number;
  data: Wave;
}
export function* render(): Generator<Made> {
  const all = (of: Record<string, (() => Wave)[]>, rate: number, prefix = '') => Object.entries(of).flatMap(([name, ways]) => ways.map((f) => ({ name: prefix + name, rate: LOW.has(prefix + name) ? DULL : rate, f })));
  const jobs = [
    ...all(EFFECTS, FINE), ...all(ENGINES, PLAIN, 'engine '), ...all(DRUMS, PLAIN),
    ...Object.entries(PITCHED).flatMap(([name, p]) => p.notes.map((n) => ({ name: `${name} ${n}`, rate: PLAIN, f: () => p.make(n) }))),
  ];
  for (const { name, rate, f } of jobs) {
    setRate(rate);
    yield { name, rate, data: f() };
  }
}
