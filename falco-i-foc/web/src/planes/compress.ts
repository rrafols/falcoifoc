// Compressed textures made on the spot, in the paint worker: the graphics card keeps them compressed, a
// quarter to an eighth of the memory. Blocks of 4 × 4 texels, 16 bytes each (8 for the surface).

/** A picture and its halvings, down to a single texel. */
export interface Mip {
  data: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
}
export type Kind = 'colour' | 'normals' | 'surface';

const OPAQUE = 0xff000000;
const LIGHT = Uint16Array.from({ length: 256 }, (_, i) => i * i), NUMBER = Uint8Array.from({ length: 4096 }, (_, i) => Math.sqrt(i * 16 + 8) + 0.5);
/** `px`: RGBA. Colours are averaged as light, not as numbers, or fine lines would darken with distance. */
export function halve({ data, width, height }: Mip, colour: boolean): Mip {
  const w = Math.max(1, width >> 1), h = Math.max(1, height >> 1), out = new Uint8Array(w * h * 4);
  const from = new Uint32Array(data.buffer, data.byteOffset, width * height), to = new Uint32Array(out.buffer);
  for (let y = 0, o = 0; y < h; y++) {
    const r0 = Math.min(height - 1, y * 2) * width, r1 = Math.min(height - 1, y * 2 + 1) * width;
    for (let x = 0; x < w; x++, o++) {
      const x0 = Math.min(width - 1, x * 2), x1 = Math.min(width - 1, x * 2 + 1), a = from[r0 + x0], b = from[r0 + x1], c = from[r1 + x0], d = from[r1 + x1];
      if (a === b && a === c && a === d) to[o] = a;
      else if (colour) {
        const R = LIGHT[a & 255] + LIGHT[b & 255] + LIGHT[c & 255] + LIGHT[d & 255], G = LIGHT[(a >>> 8) & 255] + LIGHT[(b >>> 8) & 255] + LIGHT[(c >>> 8) & 255] + LIGHT[(d >>> 8) & 255], B = LIGHT[(a >>> 16) & 255] + LIGHT[(b >>> 16) & 255] + LIGHT[(c >>> 16) & 255] + LIGHT[(d >>> 16) & 255];
        to[o] = NUMBER[R >> 6] | (NUMBER[G >> 6] << 8) | (NUMBER[B >> 6] << 16) | OPAQUE;
      } else {
        // Two channels at a time: there is room for the sums between them.
        const rb = (a & 0xff00ff) + (b & 0xff00ff) + (c & 0xff00ff) + (d & 0xff00ff) + 0x20002, g = ((a >>> 8) & 255) + ((b >>> 8) & 255) + ((c >>> 8) & 255) + ((d >>> 8) & 255) + 2;
        to[o] = ((rb >>> 2) & 0xff00ff) | ((g >> 2) << 8) | OPAQUE;
      }
    }
  }
  return { data: out, width: w, height: h };
}

/** The 16 texels of a block, repeating the edge. */
const block = new Uint8Array(64);
function fetch({ data, width, height }: Mip, bx: number, by: number): void {
  for (let y = 0; y < 4; y++) {
    const row = Math.min(height - 1, by * 4 + y) * width;
    for (let x = 0; x < 4; x++) {
      const from = (row + Math.min(width - 1, bx * 4 + x)) * 4, to = (y * 4 + x) * 4;
      block[to] = data[from];
      block[to + 1] = data[from + 1];
      block[to + 2] = data[from + 2];
    }
  }
}

/** Ends of the block's range of colours, along its longest diagonal. */
const lo = new Int32Array(3), hi = new Int32Array(3), mean = new Float64Array(3);
function ends(): void {
  lo.fill(255);
  hi.fill(0);
  mean.fill(0);
  for (let i = 0; i < 64; i += 4) for (let k = 0; k < 3; k++) {
    const v = block[i + k];
    if (v < lo[k]) lo[k] = v;
    if (v > hi[k]) hi[k] = v;
    mean[k] += v / 16;
  }
  const main = hi[0] - lo[0] >= hi[1] - lo[1] && hi[0] - lo[0] >= hi[2] - lo[2] ? 0 : hi[1] - lo[1] >= hi[2] - lo[2] ? 1 : 2;
  for (let k = 0; k < 3; k++) {
    if (k === main) continue;
    let together = 0;
    for (let i = 0; i < 64; i += 4) together += (block[i + k] - mean[k]) * (block[i + main] - mean[main]);
    if (together < 0) [lo[k], hi[k]] = [hi[k], lo[k]]; // grows while the main one falls
  }
}

/** BC7, mode 6: 16 steps between two colours of 8 bits. For what is looked at from nearby. */
function bc7(m: Mip): Uint8Array<ArrayBuffer> {
  const bw = Math.ceil(m.width / 4), bh = Math.ceil(m.height / 4), out = new Uint8Array(bw * bh * 16);
  const steps = new Uint8Array(16), R = new Uint8Array(16), G = new Uint8Array(16), B = new Uint8Array(16), { width, height } = m;
  const texels = new Uint32Array(m.data.buffer, m.data.byteOffset, width * height);
  let at = 0;
  // Written out, without `fetch` and `ends`: most of the painting time goes by here.
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++, at += 16) {
    let r0 = 255, r1 = 0, g0 = 255, g1 = 0, c0 = 255, c1 = 0, sr = 0, sg = 0, sb = 0;
    const whole = bx * 4 + 3 < width;
    for (let y = 0, i = 0; y < 4; y++) {
      const row = Math.min(height - 1, by * 4 + y) * width + bx * 4;
      for (let x = 0; x < 4; x++, i++) {
        const q = texels[whole ? row + x : Math.min(row - bx * 4 + width - 1, row + x)], r = q & 255, g = (q >>> 8) & 255, b = (q >>> 16) & 255;
        R[i] = r, G[i] = g, B[i] = b;
        sr += r, sg += g, sb += b;
        if (r < r0) r0 = r;
        if (r > r1) r1 = r;
        if (g < g0) g0 = g;
        if (g > g1) g1 = g;
        if (b < c0) c0 = b;
        if (b > c1) c1 = b;
      }
    }
    // Channels that fall while the widest one grows go from their highest to their lowest.
    const wr = r1 - r0, wg = g1 - g0, wb = c1 - c0, M = wr >= wg && wr >= wb ? R : wg >= wb ? G : B, mean = (M === R ? sr : M === G ? sg : sb) / 16;
    let kr = 0, kg = 0, kb = 0;
    for (let i = 0; i < 16; i++) {
      const d = M[i] - mean;
      kr += R[i] * d, kg += G[i] * d, kb += B[i] * d;
    }
    if (kr < 0) [r0, r1] = [r1, r0];
    if (kg < 0) [g0, g1] = [g1, g0];
    if (kb < 0) [c0, c1] = [c1, c0];
    // Seven bits each, and an eighth that is always 1: opaque needs it.
    let a0 = r0 >> 1, a1 = g0 >> 1, a2 = c0 >> 1, b0 = r1 >> 1, b1 = g1 >> 1, b2 = c1 >> 1;
    const dx = (b0 - a0) * 2, dy = (b1 - a1) * 2, dz = (b2 - a2) * 2, len = dx * dx + dy * dy + dz * dz, k = len ? 15 / len : 0;
    const base = (a0 * 2 + 1) * dx + (a1 * 2 + 1) * dy + (a2 * 2 + 1) * dz;
    for (let i = 0; i < 16; i++) {
      const t = (R[i] * dx + G[i] * dy + B[i] * dz - base) * k;
      steps[i] = t <= 0 ? 0 : t >= 15 ? 15 : t + 0.5;
    }
    if (steps[0] > 7) {
      // The first step is stored without its top bit: swap the ends.
      [a0, b0, a1, b1, a2, b2] = [b0, a0, b1, a1, b2, a2];
      for (let i = 0; i < 16; i++) steps[i] = 15 - steps[i];
    }
    // From the lowest bit: mode (7), red, green, blue and alpha of both ends (7 each), the eighth bits, the steps.
    const w0 = 0x40 | (a0 << 7) | (b0 << 14) | (a1 << 21) | (b1 << 28);
    const w1 = (b1 >>> 4) | (a2 << 3) | (b2 << 10) | (127 << 17) | (127 << 24) | (1 << 31);
    const w2 = 1 | (steps[0] << 1) | (steps[1] << 4) | (steps[2] << 8) | (steps[3] << 12) | (steps[4] << 16) | (steps[5] << 20) | (steps[6] << 24) | (steps[7] << 28);
    let w3 = 0;
    for (let i = 0; i < 8; i++) w3 |= steps[8 + i] << (i * 4);
    put(out, at, w0);
    put(out, at + 4, w1);
    put(out, at + 8, w2);
    put(out, at + 12, w3);
  }
  return out;
}
function put(out: Uint8Array, at: number, w: number): void {
  out[at] = w;
  out[at + 1] = w >>> 8;
  out[at + 2] = w >>> 16;
  out[at + 3] = w >>> 24;
}

/** One channel of a BC5 block: 8 steps between two values of 8 bits. */
function channel(out: Uint8Array, at: number, k: number): void {
  let min = 255, max = 0;
  for (let i = k; i < 64; i += 4) {
    if (block[i] < min) min = block[i];
    if (block[i] > max) max = block[i];
  }
  out[at] = max;
  out[at + 1] = min;
  if (max === min) return; // all zeros: the first value
  let bits = 0, have = 0, to = at + 2;
  for (let i = 0; i < 16; i++) {
    const s = Math.round(((max - block[i * 4 + k]) * 7) / (max - min));
    bits |= (s === 0 ? 0 : s === 7 ? 1 : s + 1) << have;
    if ((have += 3) >= 24) {
      out[to++] = bits;
      out[to++] = bits >>> 8;
      out[to++] = bits >>> 16;
      bits = have = 0;
    }
  }
}
/** BC5: red and green, precisely. For normals. */
function bc5(m: Mip): Uint8Array<ArrayBuffer> {
  const bw = Math.ceil(m.width / 4), bh = Math.ceil(m.height / 4), out = new Uint8Array(bw * bh * 16);
  let at = 0;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++, at += 16) {
    fetch(m, bx, by);
    channel(out, at, 0);
    channel(out, at + 8, 1);
  }
  return out;
}

/** BC1: 4 steps between two colours of 16 bits. For roughness and metal, where nobody notices. */
function bc1(m: Mip): Uint8Array<ArrayBuffer> {
  const bw = Math.ceil(m.width / 4), bh = Math.ceil(m.height / 4), out = new Uint8Array(bw * bh * 8);
  const pack = (c: Int32Array) => (((c[0] * 31 + 127) / 255) << 11) | (((c[1] * 63 + 127) / 255) << 5) | ((c[2] * 31 + 127) / 255);
  let at = 0;
  for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++, at += 8) {
    fetch(m, bx, by);
    ends();
    let from = pack(hi), to = pack(lo), swap = false;
    if (from < to) [from, to, swap] = [to, from, true];
    out[at] = from;
    out[at + 1] = from >> 8;
    out[at + 2] = to;
    out[at + 3] = to >> 8;
    if (from === to) continue;
    const dx = lo[0] - hi[0], dy = lo[1] - hi[1], dz = lo[2] - hi[2], k = 3 / (dx * dx + dy * dy + dz * dz);
    let bits = 0;
    for (let i = 0; i < 16; i++) {
      const j = i * 4;
      let s = Math.max(0, Math.min(3, Math.round(((block[j] - hi[0]) * dx + (block[j + 1] - hi[1]) * dy + (block[j + 2] - hi[2]) * dz) * k)));
      if (swap) s = 3 - s;
      bits |= (s === 0 ? 0 : s === 3 ? 1 : s + 1) << (i * 2);
    }
    put(out, at + 4, bits);
  }
  return out;
}

const PACK = { colour: bc7, normals: bc5, surface: bc1 };
export function compress(px: Uint8Array<ArrayBuffer>, width: number, height: number, kind: Kind, mips = true): Mip[] {
  const out: Mip[] = [];
  for (let m: Mip = { data: px, width, height }; ; m = halve(m, kind === 'colour')) {
    out.push({ data: PACK[kind](m), width: m.width, height: m.height });
    if (!mips || (m.width === 1 && m.height === 1)) return out;
  }
}
