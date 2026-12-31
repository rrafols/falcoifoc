// The orchestra. Groups (strings, brass, choir) are made from their spectrum, each harmonic as wide as
// many players are out of tune with one another; the tenora of the Catalan cobla, the harp and the
// drums, one vibration at a time.
import { add, bend, between, fft, filter, finish, level, make, metal, mix, noise, R, ring, rnd, shape, tone, uneven, type Wave } from './dsp';

const hz = (midi: number): number => 440 * 2 ** ((midi - 69) / 12);
const { exp, min, sin, PI } = Math;
/** A bump at `f`, `w` octaves wide. */
const bump = (x: number, f: number, w: number): number => exp(-((Math.log2(x / f) / w) ** 2));

/** Many players on one note, for ever: `cents` out of tune, each harmonic as loud as `loud` says. */
function group(midi: number, cents: number, loud: (f: number, k: number) => number): Wave {
  const n = 65536, re = new Float32Array(n), im = new Float32Array(n), f = hz(midi), step = R / n;
  for (let k = 1; f * k < Math.min(11000, R * 0.45); k++) {
    const at = (f * k) / step, wide = Math.max(0.7, ((2 ** (cents / 1200) - 1) * f * k ** 0.85) / step), g = loud(f * k, k) / Math.sqrt(wide);
    for (let i = Math.max(1, Math.floor(at - wide * 3)); i <= at + wide * 3 + 1; i++) {
      const a = g * exp(-0.5 * ((i - at) / wide) ** 2), p = rnd() * 2 * PI;
      re[i] += a * Math.cos(p);
      im[i] += a * sin(p);
    }
  }
  fft(re, im);
  return level(re as Wave, 0.16);
}
const strings = (n: number): Wave => group(n, 15, (f, k) => (k ** -0.95 * (0.5 + bump(f, 290, 0.5) + 0.8 * bump(f, 560, 0.5) + 0.9 * bump(f, 1250, 0.6) + 0.75 * bump(f, 2700, 0.6))) / (1 + (f / 5200) ** 3));
const brass = (n: number): Wave => group(n, 6, (f, k) => (k ** -0.42 * (0.7 + 0.7 * bump(f, 620, 0.9) + 0.5 * bump(f, 1500, 0.8))) / (1 + (f / 3600) ** 2.4));
const choir = (n: number): Wave => group(n, 24, (f, k) => k ** -0.7 * (0.05 + bump(f, 610, 0.32) + 0.62 * bump(f, 1020, 0.26) + 0.2 * bump(f, 2500, 0.2) + 0.13 * bump(f, 3100, 0.2)));

/** One reed, loud and nasal, made to be heard across a square. */
function tenora(midi: number): Wave {
  const n = 65536, long = n / R, f = Math.round(hz(midi) * long) / long, turns = Math.round(5.6 * long), x = new Float32Array(n) as Wave;
  const loud: number[] = [];
  for (let k = 1; f * k < 9500; k++) loud.push(k ** -0.35 * (0.22 + bump(f * k, 1150, 0.55) + 0.75 * bump(f * k, 2850, 0.35) + 0.25 * bump(f * k, 520, 0.5)) * (k % 2 ? 1 : 0.8));
  for (let i = 0; i < n; i++) {
    const t = i / R, v = sin((2 * PI * turns * i) / n), p = 2 * PI * f * t + (f / 5.6) * 0.0062 * v;
    let s = 0;
    for (let k = 0; k < loud.length; k++) s += loud[k] * sin((k + 1) * p + k);
    x[i] = s * (1 + 0.1 * v);
  }
  add(x, filter(level(noise(n / R), 0.4), 'band', 2400, 1, true), 0, 0.12);
  return level(x, 0.15);
}
const harp = (n: number): Wave => {
  const f = hz(n), modes: [number, number, number][] = [];
  for (let k = 1; k < 16 && f * k < 8000; k++) modes.push([f * k * Math.sqrt(1 + 0.00025 * k * k), 4.2 / (1 + 0.45 * k), (sin(k * PI * 0.3) ** 2 + 0.12) / k ** 1.15]);
  return finish(mix(2.6, [ring(2.6, modes), 1], [shape(filter(noise(0.04), 'band', 1500), (t) => exp(-t * 130)), 0.12]), 0.7, 0.5);
};

// ---------- Drums ----------
const kettle = (): Wave => {
  const f = hz(38); // D
  return finish(mix(2.4, [ring(2.4, [[f, 2.1, 1], [f * 1.5, 1.5, 0.62], [f * 1.98, 1.1, 0.4], [f * 2.44, 0.8, 0.25], [f * 0.85, 0.25, 0.7]]), 1], [shape(filter(noise(0.2), 'low', 900), (t) => exp(-t * 45)), 0.9]), 0.9, 0.5);
};
/** A drum as large as a person. */
const taiko = (size: number) => (): Wave => {
  const k = between(0.97, 1.03) / size;
  return finish(bend(mix(1.5, [shape(tone(1.5, (t) => k * (60 + 90 * exp(-t * 26))), (t) => exp((-t * 5) / size)), 1.2], [shape(filter(noise(0.4), 'low', 1900 / size), (t) => exp(-t * 34)), 1], [ring(0.5, [[182 * k, 0.3, 1], [271 * k, 0.2, 0.6]]), 0.16]), 1.6), 0.95, 0.3);
};
const snare = (): Wave => finish(mix(0.32, [shape(filter(filter(noise(0.32), 'high', 1400), 'low', 9000), (t) => exp(-t * 21)), 1], [shape(tone(0.15, (t) => 185 + 70 * exp(-t * 60)), (t) => exp(-t * 30)), 0.75]), 0.85, 0.06);
/** The little drum that the player of the flabiol carries on the arm. */
const tambori = (): Wave => finish(mix(0.25, [ring(0.25, [[430, 0.13, 1], [655, 0.09, 0.6], [910, 0.06, 0.4]]), 0.8], [shape(filter(noise(0.05), 'high', 1800), (t) => exp(-t * 120)), 0.5]), 0.8, 0.04);
const tick = (): Wave => finish(shape(filter(noise(0.07), 'high', 5200), (t) => exp(-t * 75)), 0.5, 0.01);
const crash = (): Wave => {
  const x = shape(filter(noise(3.2), 'high', (t) => 2600 + 1500 * min(1, t)), (t) => exp(-t * 2) * min(1, t * 700));
  return finish(mix(3.2, [x, 1], [metal(2.6, 34, 900, 9500, 2), 0.1]), 0.8, 0.8);
};
const swell = (): Wave => finish(mix(2, [shape(filter(noise(2), 'high', (t) => 5200 - 1500 * t), (t) => (t / 2) ** 3), 1]), 0.7, 0.02);
const boom = (): Wave => finish(mix(3.4, [bend(mix(3.4, [shape(tone(3.4, (t) => 34 + 62 * exp(-t * 3.6)), (t) => exp(-t * 1.5)), 1.1], [shape(filter(noise(0.6), 'low', 1500), (t) => exp(-t * 17)), 1.2]), 1.6), 1], [shape(filter(noise(3), 'high', 3000), (t) => exp(-t * 2.6)), 0.1]), 0.95, 0.8);
/** All the low brass at once, too loud. */
const braam = (): Wave => {
  const x = make(2.6, () => 0), wob = uneven(3);
  for (const [n, g] of [[26, 1], [33, 0.5], [38, 0.8], [45, 0.3], [50, 0.35]]) for (const c of [-0.09, 0, 0.1]) {
    const f = hz(n + c), p0 = rnd() * 6;
    add(x, make(2.6, (t) => { let s = 0; for (let k = 1; k <= 14; k++) s += sin(k * (2 * PI * f * t + p0)) / k; return s; }), 0, g);
  }
  return finish(shape(filter(bend(level(x, 0.5), 2.4), 'low', (t) => 260 + 2300 * exp(-t * 2.1), 1), (t) => min(1, t / 0.025) * exp(-t * 1.25) * (0.85 + 0.3 * wob(t))), 0.95, 0.5);
};

/** Notes that are made; the ones between are these, a little faster or slower. */
const every = (from: number, to: number, step: number): number[] => Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);
export const PITCHED = {
  strings: { make: strings, notes: every(28, 88, 5), loop: true },
  brass: { make: brass, notes: every(31, 81, 5), loop: true },
  choir: { make: choir, notes: every(48, 78, 5), loop: true },
  tenora: { make: tenora, notes: every(58, 86, 4), loop: true },
  harp: { make: harp, notes: every(38, 90, 6), loop: false },
} satisfies Record<string, { make: (midi: number) => Wave; notes: number[]; loop: boolean }>;
export type Instrument = keyof typeof PITCHED;

export const DRUMS: Record<string, (() => Wave)[]> = {
  kettle: [kettle], taiko: [taiko(1), taiko(1)], tom: [taiko(0.62), taiko(0.62)], snare: [snare, snare, snare], tambori: [tambori, tambori], tick: [tick, tick],
  crash: [crash], swell: [swell], boomDrum: [boom], braam: [braam],
};
