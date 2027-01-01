// Tools to make sounds by calculation: noise, filters, bells of metal, and loops that never click.

/** Samples per second of what is being made. */
export let R = 44100;
export const setRate = (r: number): void => void (R = r);
export type Wave = Float32Array<ArrayBuffer>;

let state = 1936;
/** 0..1, the same ones every time: a sound is as it was when it was tuned. */
export function rnd(): number {
  state = (state + 0x6d2b79f5) | 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const seed = (n: number): void => void (state = n);
export const between = (a: number, b: number): number => a + (b - a) * rnd();

export const make = (seconds: number, f: (t: number, i: number) => number): Wave => {
  const x = new Float32Array(Math.round(seconds * R));
  for (let i = 0; i < x.length; i++) x[i] = f(i / R, i);
  return x;
};
export const noise = (seconds: number): Wave => make(seconds, () => rnd() * 2 - 1);
/** Louder and quieter by `f`. */
export const shape = (x: Wave, f: (t: number) => number): Wave => {
  for (let i = 0; i < x.length; i++) x[i] *= f(i / R);
  return x;
};
/** Adds `x` to `to` from second `at` on; `round` = what goes past the end comes in at the start. */
export function add(to: Wave, x: Wave, at = 0, gain = 1, round = false): Wave {
  const from = Math.round(at * R), n = to.length;
  if (round) for (let i = 0; i < x.length; i++) to[(((from + i) % n) + n) % n] += x[i] * gain;
  else for (let i = Math.max(0, -from); i < x.length && from + i < n; i++) to[from + i] += x[i] * gain;
  return to;
}
export const mix = (seconds: number, ...parts: [Wave, number, number?][]): Wave => {
  const x = new Float32Array(Math.round(seconds * R));
  for (const [p, gain, at] of parts) add(x, p, at ?? 0, gain);
  return x;
};
/** Drives it until it bends. */
export const bend = (x: Wave, k: number): Wave => {
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * k);
  return x;
};
/** To this peak, and without a click at the end. */
export function finish(x: Wave, peak = 0.95, fade = 0.03): Wave {
  let top = 1e-9;
  for (const v of x) top = Math.max(top, Math.abs(v));
  const n = Math.round(fade * R);
  for (let i = 0; i < x.length; i++) x[i] *= (peak / top) * (n ? Math.min(1, (x.length - i) / n) : 1);
  return x;
}
/** To this loudness (RMS): for loops and instruments. */
export function level(x: Wave, rms: number): Wave {
  let s = 0;
  for (const v of x) s += v * v;
  const k = rms / Math.sqrt(s / x.length + 1e-12);
  for (let i = 0; i < x.length; i++) x[i] *= k;
  return x;
}

type Kind = 'low' | 'high' | 'band';
/** A filter whose frequency may move; `round` = for a loop: it has already been going when it starts. */
export function filter(x: Wave, kind: Kind, f: number | ((t: number) => number), q = 0.7, round = false): Wave {
  const y = new Float32Array(x.length), k = 1 / q;
  let a = 0, b = 0, a1 = 0, a2 = 0, a3 = 0;
  for (let pass = round ? 0 : 1; pass < 2; pass++) {
    for (let i = 0; i < x.length; i++) {
      if (i % 16 === 0) {
        const g = Math.tan(Math.PI * Math.min(0.45, Math.max(10, typeof f === 'number' ? f : f(i / R)) / R));
        a1 = 1 / (1 + g * (g + k));
        a2 = g * a1;
        a3 = g * a2;
      }
      const v3 = x[i] - b, v1 = a1 * a + a2 * v3, v2 = b + a2 * a + a3 * v3;
      a = 2 * v1 - a;
      b = 2 * v2 - b;
      if (pass) y[i] = kind === 'low' ? v2 : kind === 'band' ? v1 * k : x[i] - k * v1 - v2;
    }
  }
  return y;
}
/** A tone whose pitch moves. */
export function tone(seconds: number, f: (t: number) => number): Wave {
  let phase = 0;
  return make(seconds, (t) => Math.sin((phase += (2 * Math.PI * f(t)) / R)));
}
/** What rings when it is struck: [Hz, seconds it lasts, loudness]. */
export function ring(seconds: number, modes: [number, number, number][]): Wave {
  const x = new Float32Array(Math.round(seconds * R));
  for (const [f, lasts, loud] of modes) {
    if (f > R * 0.45) continue;
    // A resonator: far cheaper than a sine each.
    const w = (2 * Math.PI * f) / R, r = Math.exp(-6.9 / (lasts * R)), c = 2 * r * Math.cos(w);
    let y1 = Math.sin(w) * loud, y2 = 0;
    for (let i = 1; i < x.length; i++) {
      x[i] += y1;
      const y = c * y1 - r * r * y2;
      y2 = y1;
      y1 = y;
    }
  }
  return x;
}
/** Sheet metal: `n` modes from `low` to `high` Hz, none in tune with another. */
export const metal = (seconds: number, n: number, low: number, high: number, lasts: number): Wave =>
  ring(seconds, Array.from({ length: n }, () => {
    const f = low * (high / low) ** rnd();
    return [f, lasts * between(0.4, 1.2) * (low / f) ** 0.4, between(0.3, 1)];
  }));
/** Its end melts into its start. */
export function loop(x: Wave, seconds: number): Wave {
  const n = Math.round(seconds * R), y = x.slice(0, x.length - n);
  for (let i = 0; i < n; i++) {
    const k = (i / n) * (Math.PI / 2);
    y[i] = x[i] * Math.sin(k) + x[y.length + i] * Math.cos(k);
  }
  return y;
}
/** Slow and uneven, 0..1, about `rate` times a second. */
export function uneven(rate: number): (t: number) => number {
  const v = Array.from({ length: 64 }, rnd);
  return (t) => {
    const p = t * rate, i = Math.floor(p), k = p - i, s = k * k * (3 - 2 * k);
    return v[i % 64] * (1 - s) + v[(i + 1) % 64] * s;
  };
}

/** From a spectrum (real and imaginary, in place) to a wave; length a power of two. */
export function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2, wr = new Float32Array(half), wi = new Float32Array(half);
    for (let k = 0; k < half; k++) {
      wr[k] = Math.cos((2 * Math.PI * k) / size);
      wi[k] = Math.sin((2 * Math.PI * k) / size);
    }
    for (let i = 0; i < n; i += size) {
      for (let k = 0; k < half; k++) {
        const a = i + k, b = a + half, x = re[b] * wr[k] - im[b] * wi[k], y = re[b] * wi[k] + im[b] * wr[k];
        re[b] = re[a] - x;
        im[b] = im[a] - y;
        re[a] += x;
        im[a] += y;
      }
    }
  }
}
