// City photos: what no face shows is filled with something smooth, which costs nothing, before they are written as AVIF.
import sharp from 'sharp';
export async function smooth(m) {
  const { W, H } = m, { data } = await sharp(m.jpg).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true }), used = new Uint8Array(W * H);
  for (let i = 0; i < m.idx.length; i += 3) {
    const [a, b, c] = [m.idx[i], m.idx[i + 1], m.idx[i + 2]], ax = m.uv[a * 2] * W, ay = m.uv[a * 2 + 1] * H, bx = m.uv[b * 2] * W, by = m.uv[b * 2 + 1] * H, cx = m.uv[c * 2] * W, cy = m.uv[c * 2 + 1] * H;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 1)), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx) + 1)), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy) - 1)), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy) + 1)), s = Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) || 1;
    const e = (px, py, qx, qy, x, y) => (s * ((qx - px) * (y - py) - (qy - py) * (x - px))) / (Math.hypot(qx - px, qy - py) || 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (e(ax, ay, bx, by, x + 0.5, y + 0.5) > -1.6 && e(bx, by, cx, cy, x + 0.5, y + 0.5) > -1.6 && e(cx, cy, ax, ay, x + 0.5, y + 0.5) > -1.6) used[y * W + x] = 1;
  }
  // Down, averaging what is used, and up again into the gaps.
  const levels = []; let w = W, h = H, c = new Float32Array(W * H * 4); let n = 0;
  for (let i = 0; i < W * H; i++) if (used[i]) { n++; c[i * 4] = data[i * 3]; c[i * 4 + 1] = data[i * 3 + 1]; c[i * 4 + 2] = data[i * 3 + 2]; c[i * 4 + 3] = 1; }
  for (;;) { levels.push([w, h, c]); if (w === 1 && h === 1) break; const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1), d = new Float32Array(nw * nh * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, o = (Math.min(nh - 1, y >> 1) * nw + Math.min(nw - 1, x >> 1)) * 4, k = c[i + 3]; if (k) for (let q = 0; q < 3; q++) d[o + q] += c[i + q]; d[o + 3] += k; } for (let i = 0; i < d.length; i += 4) if (d[i + 3]) { for (let q = 0; q < 3; q++) d[i + q] /= d[i + 3]; d[i + 3] = 1; } w = nw; h = nh; c = d; }
  for (let l = levels.length - 2; l >= 0; l--) { const [w, h, c] = levels[l], [pw, ph, p] = levels[l + 1]; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; if (c[i + 3]) continue; const o = (Math.min(ph - 1, y >> 1) * pw + Math.min(pw - 1, x >> 1)) * 4; for (let q = 0; q < 4; q++) c[i + q] = p[o + q]; } }
  const out = Buffer.alloc(W * H * 3), f = levels[0][2]; for (let i = 0; i < W * H; i++) for (let q = 0; q < 3; q++) out[i * 3 + q] = used[i] ? data[i * 3 + q] : Math.round(f[i * 4 + q]);
  return { raw: out, used, share: n / (W * H), before: data };
}
export const avif = (raw, W, H, quality, effort = 5) => sharp(raw, { raw: { width: W, height: H, channels: 3 } }).avif({ quality, effort, chromaSubsampling: '4:2:0' }).toBuffer();
/** The AV1 picture itself, without the box round it (the reader puts it back). */
export function inside(b) { for (let o = 0; o < b.length; ) { const n = b.readUInt32BE(o); if (b.toString('latin1', o + 4, o + 8) === 'mdat') return b.subarray(o + 8, n ? o + n : b.length); o += n; } }
