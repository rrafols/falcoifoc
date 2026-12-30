// Arithmetic coder that learns as it goes: each yes/no is guessed by three contexts, whose opinions are weighed by how right they
// have been (as in lpaq, or the packers of 4k intros). Integers only, so that every browser decodes the same.
// The same calls write and read: `bit(v, …)` returns v when writing, and what was written when reading.
const SQ = new Int32Array(4096), ST = new Int32Array(4096);
{
  const t = [1, 2, 3, 6, 10, 16, 27, 45, 73, 120, 194, 310, 488, 747, 1101, 1546, 2047, 2549, 2994, 3348, 3607, 3785, 3901, 3975, 4022, 4050, 4068, 4079, 4085, 4089, 4092, 4093, 4094];
  for (let i = 0; i < 4096; i++) { const w = i & 127, d = i >> 7; SQ[i] = (t[d] * (128 - w) + t[d + 1] * w + 64) >> 7; }
  let pi = 0;
  for (let x = -2047; x <= 2047; x++) { const v = SQ[x + 2048]; for (let i = pi; i <= v; i++) ST[i] = x; pi = v + 1; }
  for (let i = pi; i < 4096; i++) ST[i] = 2047;
}
const RATE = new Int32Array(64);
for (let i = 0; i < 64; i++) RATE[i] = Math.floor(65536 / (i + 1.6));

export class Models {
  constructor(size, mixers) {
    this.p = new Uint16Array(size).fill(32768); this.n = new Uint8Array(size); this.w = new Int32Array(mixers * 3).fill(26000);
  }
  copy() { const m = Object.create(Models.prototype); m.p = this.p.slice(); m.n = this.n.slice(); m.w = this.w.slice(); return m; }
  /** After training: what was learnt, but ready to change its mind. */
  settle(most) { for (let i = 0; i < this.n.length; i++) if (this.n[i] > most) this.n[i] = most; return this; }
}

export class Coder {
  /** `input`: bytes to read; none to write. */
  constructor(models, input, limit = 50) {
    this.m = models; this.x1 = 0; this.x2 = 0xffffffff; this.limit = limit;
    this.out = input ? null : []; this.in = input; this.at = 0; this.x = 0;
    if (input) for (let i = 0; i < 4; i++) this.x = ((this.x << 8) | (this.in[this.at++] ?? 0)) >>> 0;
  }
  put(y, p) { // p: chance of 1 in 4096
    const r = this.x2 - this.x1, mid = this.x1 + Math.floor(r / 4096) * p + (((r % 4096) * p) >>> 12);
    if (this.in) y = this.x <= mid ? 1 : 0;
    if (y) this.x2 = mid; else this.x1 = mid + 1;
    while (((this.x1 ^ this.x2) & 0xff000000) === 0) {
      if (this.in) this.x = ((this.x << 8) | (this.in[this.at++] ?? 0)) >>> 0; else this.out.push(this.x2 >>> 24);
      this.x1 = (this.x1 << 8) >>> 0; this.x2 = ((this.x2 << 8) | 255) >>> 0;
    }
    return y;
  }
  bit(y, a, b, c, mix) {
    const { p, n, w } = this.m, s0 = ST[p[a] >> 4], s1 = ST[p[b] >> 4], s2 = ST[p[c] >> 4], k = mix * 3;
    let d = (s0 * w[k] + s1 * w[k + 1] + s2 * w[k + 2]) / 65536 | 0;
    d = d > 2047 ? 2047 : d < -2047 ? -2047 : d;
    let q = SQ[d + 2048]; q = q < 1 ? 1 : q > 4095 ? 4095 : q;
    y = this.put(y, q);
    const e = ((y << 12) - q) * 10;
    w[k] += (s0 * e + 0x8000) >> 16; w[k + 1] += (s1 * e + 0x8000) >> 16; w[k + 2] += (s2 * e + 0x8000) >> 16;
    const t = y ? 65535 : 0;
    p[a] += ((t - p[a]) * RATE[n[a]]) >> 16; if (n[a] < this.limit) n[a]++;
    if (b !== a) { p[b] += ((t - p[b]) * RATE[n[b]]) >> 16; if (n[b] < this.limit) n[b]++; }
    if (c !== a && c !== b) { p[c] += ((t - p[c]) * RATE[n[c]]) >> 16; if (n[c] < this.limit) n[c]++; }
    return y;
  }
  /** `bits` that nobody can guess. */
  raw(v, bits) { let r = 0; for (let i = bits - 1; i >= 0; i--) r = r * 2 + this.put(Math.floor(v / 2 ** i) & 1, 2048); return r; }
  /** A number: contexts a, b, c are where 64 places of each begin. */
  num(v, a, b, c, mix, signed = true) {
    const zero = this.bit(v === 0 ? 1 : 0, a, b, c, mix); if (zero) return 0;
    let neg = 0; if (signed) neg = this.bit(v < 0 ? 1 : 0, a + 1, b + 1, c + 1, mix + 1);
    const m = Math.abs(v); let e = 0;
    while (this.bit(m >> (e + 1) ? 1 : 0, a + 2 + e, b + 2 + e, c + 2 + e, mix + 2)) e++;
    let r = 1;
    for (let i = e - 1; i >= 0; i--) {
      const y = (m >> i) & 1, d = e - 1 - i;
      if (d < 2) { const at = 22 + Math.min(e, 10) * 3 + (d ? r & 1 : 2); r = r * 2 + this.bit(y, a + at, b + at, c + at, mix + 3); } else r = r * 2 + this.put(y, 2048);
    }
    return neg ? -r : r;
  }
  end() { const x = this.x1; this.out.push(x >>> 24, (x >>> 16) & 255, (x >>> 8) & 255, x & 255); while (this.out.length && this.out.at(-1) === 0) this.out.pop(); return Uint8Array.from(this.out); }
}
