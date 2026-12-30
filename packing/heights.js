// Heights, 512 × 512: only how far each is from what the coarser tile above says, and only where that matters.
import { Coder, Models } from './coder.js';
export const newModels = () => new Models(64 * 700, 8);
const N = 512, bucket = (v) => (v < 1 ? 0 : v < 2 ? 1 : v < 3 ? 2 : v < 5 ? 3 : v < 9 ? 4 : v < 17 ? 5 : v < 40 ? 6 : 7);
/** The quarter (qx, qy) of a tile, at twice the size (Catmull-Rom). */
export function enlarge(p, qx, qy) {
  const o = new Float64Array(N * N), t = new Float64Array(N * (N / 2 + 3)), wt = (t) => [(-t + 2 * t * t - t * t * t) / 2, (2 - 5 * t * t + 3 * t * t * t) / 2, (t + 4 * t * t - 3 * t * t * t) / 2, (-t * t + t * t * t) / 2];
  const A = wt(0.75), B = wt(0.25), cl = (v) => (v < 0 ? 0 : v > 511 ? 511 : v);
  for (let j = 0; j < 259; j++) { const y = cl(qy * 256 + j - 2) * N; for (let i = 0; i < N; i++) { const a = qx * 256 + (i >> 1) - (i & 1 ? 0 : 1), w = i & 1 ? B : A; t[j * N + i] = w[0] * p[y + cl(a - 1)] + w[1] * p[y + cl(a)] + w[2] * p[y + cl(a + 1)] + w[3] * p[y + cl(a + 2)]; } }
  for (let j = 0; j < N; j++) { const a = (j >> 1) - (j & 1 ? 0 : 1) + 2, w = j & 1 ? B : A; for (let i = 0; i < N; i++) o[j * N + i] = w[0] * t[Math.max(0, a - 1) * N + i] + w[1] * t[a * N + i] + w[2] * t[Math.min(258, a + 1) * N + i] + w[3] * t[Math.min(258, a + 2) * N + i]; }
  return o;
}
/** Writes `h` or reads `bytes`; `up`: from the tile above, null for the first. Errors stay within `step` × 0.65. Returns the heights as they will be read. */
export function code(models, up, step, h, bytes) {
  const c = new Coder(models, bytes, 60), out = new Float64Array(N * N), D = new Int32Array((N + 2) * (N + 1)), S = N + 2;
  // Blocks of 16 without any change cost next to nothing.
  const Bn = 32, any = new Uint8Array((Bn + 1) * (Bn + 1));
  const dead = 0.65;
  const want = (k, guess) => { const v = (h[k] - guess) / step, a = Math.abs(v); return a < dead ? 0 : Math.sign(v) * Math.round(a); };
  for (let bj = 0; bj < Bn; bj++) for (let bi = 0; bi < Bn; bi++) {
    let some = 1;
    if (up) {
      some = 0; if (h) for (let j = bj * 16; j < bj * 16 + 16 && !some; j++) for (let i = bi * 16; i < bi * 16 + 16; i++) if (want(j * N + i, Math.max(0, up[j * N + i]))) { some = 1; break; }
      const l = any[(bj + 1) * (Bn + 1) + bi], t = any[bj * (Bn + 1) + bi + 1], q = 64 * 690; some = c.bit(some, q + l * 2 + t, q + 4 + l, q + 6 + t, 6);
    }
    any[(bj + 1) * (Bn + 1) + bi + 1] = some;
    for (let j = bj * 16; j < bj * 16 + 16; j++) for (let i = bi * 16; i < bi * 16 + 16; i++) {
      const k = j * N + i, s = (j + 1) * S + i + 1; let guess;
      if (up) guess = Math.max(0, up[k]);
      else { const w = i ? out[k - 1] : j ? out[k - N] : 0, n = j ? out[k - N] : w, nw = i && j ? out[k - N - 1] : n; guess = Math.max(w, n) <= nw ? Math.min(w, n) : Math.min(w, n) >= nw ? Math.max(w, n) : w + n - nw; }
      let v = 0;
      if (some) {
        const a = Math.abs(D[s - 1]), b = Math.abs(D[s - S]), d = Math.abs(D[s - S - 1]), e = Math.abs(D[s - S + 1]);
        const slope = up ? bucket((Math.abs(up[i ? k - 1 : k + 1] - up[k]) + Math.abs(up[j ? k - N : k + N] - up[k])) / step / 2) : 0, sg = Math.sign(D[s - 1]) * 3 + Math.sign(D[s - S]) + 4;
        const base = up ? 0 : 340;
        v = c.num(h ? want(k, guess) : 0, (base + bucket(a) * 8 + bucket(b)) * 64, (base + 64 + bucket(a + b + d + e) * 9 + sg) * 64, (base + 140 + bucket((a + b) * 1.5) * 8 + slope) * 64, up ? 0 : 0);
      }
      D[s] = v; out[k] = Math.max(0, guess + v * step);
    }
  }
  return { h: out, bytes: h ? c.end() : null };
}
