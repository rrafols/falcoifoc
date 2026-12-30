// Reads the tiles as they come (b3dm, photogrammetry of the ICGC) and prepares them for mesh.js.
import fs from 'node:fs';
import { MeshoptSimplifier as MS } from 'meshoptimizer';
await MS.ready;

export function load(file) {
  const b = fs.readFileSync(file), jf = b.readUInt32LE(12), o = 28 + jf + b.readUInt32LE(16) + b.readUInt32LE(20) + b.readUInt32LE(24), jl = b.readUInt32LE(o + 12);
  const g = JSON.parse(b.toString('utf8', o + 20, o + 20 + jl)), B = o + 28 + jl;
  if (!g.meshes?.length) return null;
  const view = (i) => { const v = g.bufferViews[i], s = B + (v.byteOffset ?? 0); return b.subarray(s, s + v.byteLength); };
  const read = (i, T, n) => { const a = g.accessors[i]; return new T(Uint8Array.from(view(a.bufferView).subarray(a.byteOffset ?? 0)).buffer, 0, a.count * n); };
  if (g.meshes[0].primitives.length > 1 || g.meshes.length > 1) throw new Error('more than one part: ' + file);
  const p = g.meshes[0].primitives[0], jpg = view(g.images[0].bufferView);
  const rtc = (jf ? JSON.parse(b.toString('utf8', 28, 28 + jf)).RTC_CENTER : null) ?? g.extensions?.CESIUM_RTC?.center ?? [0, 0, 0];
  let W = 0, H = 0;
  for (let q = 2; q < jpg.length; ) { const m = jpg[q + 1]; if (m >= 0xc0 && m <= 0xc2) { W = jpg.readUInt16BE(q + 7); H = jpg.readUInt16BE(q + 5); break; } q += 2 + jpg.readUInt16BE(q + 2); }
  return { bytes: b.length, pos: read(p.attributes.POSITION, Float32Array, 3), uv: read(p.attributes.TEXCOORD_0, Float32Array, 2), idx: Uint32Array.from(read(p.indices, g.accessors[p.indices].componentType === 5123 ? Uint16Array : Uint32Array, 1)), jpg, W, H, rtc, node: g.nodes?.[0]?.matrix };
}

/** East, north and up at a place on the Earth (ECEF): rows. */
export function frame([X, Y, Z]) {
  const lon = Math.atan2(Y, X), lat = Math.atan2(Z * 1.00673949674, Math.hypot(X, Y)), sl = Math.sin(lon), cl = Math.cos(lon), sp = Math.sin(lat), cp = Math.cos(lat);
  return [-sl, cl, 0, -sp * cl, -sp * sl, cp, cp * cl, cp * sl, sp];
}
/** Positions as doubles, in the frame of the town and from its centre. */
export function turn(m, R, centre) {
  const n = m.pos.length, p = new Float64Array(n), d = m.rtc.map((v, i) => v - centre[i]);
  for (let i = 0; i < n; i += 3) {
    // The ones with CESIUM_RTC have y up: x, −z, y.
    const a = m.pos[i], b = m.yUp ? -m.pos[i + 2] : m.pos[i + 1], c = m.yUp ? m.pos[i + 1] : m.pos[i + 2], x = a + d[0], y = b + d[1], z = c + d[2];
    p[i] = R[0] * x + R[1] * y + R[2] * z; p[i + 1] = R[3] * x + R[4] * y + R[5] * z; p[i + 2] = R[6] * x + R[7] * y + R[8] * z;
  }
  return p;
}

function islands(m) {
  const V = m.pos.length / 3, par = new Uint32Array(V).map((_, i) => i), find = (x) => { while (par[x] !== x) x = par[x] = par[par[x]]; return x; };
  for (let i = 0; i < m.idx.length; i += 3) { const a = find(m.idx[i]); par[find(m.idx[i + 1])] = a; par[find(m.idx[i + 2])] = a; }
  const of = new Int32Array(V), list = [], names = new Map();
  for (let i = 0; i < V; i++) { const r = find(i); if (!names.has(r)) (names.set(r, list.length), list.push([])); of[i] = names.get(r); list[of[i]].push(i); }
  return { of, list };
}
/** Projection of a chart by least squares: rows of 3 and offset (px), or null. `ridge` also takes flat ones. */
export function fit(p, uv, S, L, ridge = 0) {
  const out = [], c = [0, 0, 0]; let worst = 0;
  for (const i of L) for (let q = 0; q < 3; q++) c[q] += p[i * 3 + q] / L.length;
  for (let ax = 0; ax < 2; ax++) {
    const A = Array.from({ length: 4 }, () => new Float64Array(5));
    for (const i of L) { const r = [p[i * 3] - c[0], p[i * 3 + 1] - c[1], p[i * 3 + 2] - c[2], 1, uv[i * 2 + ax] * S[ax]]; for (let a = 0; a < 4; a++) for (let b = 0; b < 5; b++) A[a][b] += r[a] * r[b]; }
    for (let a = 0; a < 3; a++) A[a][a] += ridge;
    for (let a = 0; a < 4; a++) {
      let k = a; for (let b = a + 1; b < 4; b++) if (Math.abs(A[b][a]) > Math.abs(A[k][a])) k = b;
      [A[a], A[k]] = [A[k], A[a]];
      if (Math.abs(A[a][a]) < (ridge ? 1e-12 : 1e-3 * L.length)) return null;
      for (let b = 0; b < 4; b++) if (b !== a) { const q = A[b][a] / A[a][a]; for (let e = a; e < 5; e++) A[b][e] -= q * A[a][e]; }
    }
    const x = A.map((r, i) => r[4] / r[i]);
    for (const i of L) worst = Math.max(worst, Math.abs((p[i * 3] - c[0]) * x[0] + (p[i * 3 + 1] - c[1]) * x[1] + (p[i * 3 + 2] - c[2]) * x[2] + x[3] - uv[i * 2 + ax] * S[ax]));
    out.push(x[0], x[1], x[2], x[3] - x[0] * c[0] - x[1] * c[1] - x[2] * c[2]);
  }
  return { r: out, worst };
}
/** The directions that a town's photos are projected in: unit rows. */
export function addToBook(book, m, p) {
  for (const L of islands(m).list) {
    if (L.length < 12) continue;
    const f = fit(p, m.uv, [m.W, m.H], L); if (!f || f.worst > 0.05) continue;
    const s = Math.hypot(f.r[0], f.r[1], f.r[2]), u = [0, 1, 2, 4, 5, 6].map((i) => f.r[i] / s);
    const b = book.find((b) => b.u.every((v, i) => Math.abs(v - u[i]) < 0.004));
    if (b) { b.n++; if (L.length > b.best) (b.u = u), (b.best = L.length); } else book.push({ u, n: 1, best: L.length });
  }
}

/** The mesh that mesh.js wants. `error`: m that it may move away when simplified; 0 = as it comes. */
export function prepare(m, p, book, step, error) {
  const S = [m.W, m.H], { of, list } = islands(m), stats = { own: 0, charts: list.length, uv: 0 };
  // Pixels per metre: the power of two of most charts.
  const votes = new Map(), fits = list.map((L) => (L.length >= 5 ? fit(p, m.uv, S, L) : null));
  fits.forEach((f, i) => { if (f) { const e = Math.log2(Math.hypot(f.r[0], f.r[1], f.r[2])), k = Math.abs(e - Math.round(e)) < 0.003 ? Math.round(e) : Math.ceil(e); votes.set(k, (votes.get(k) ?? 0) + list[i].length); } });
  let density = 2 ** Math.max(-4, Math.min(8, [...votes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 3));
  const charts = [], known = new Map(), nameOf = new Int32Array(list.length);
  list.forEach((L, c) => {
    // Try every direction: its scale, and how far off it leaves the pixels.
    let best = null;
    for (let d = 0; d < book.length; d++) {
      const b = book[d]; let n = 0, xy = 0, xx = 0; const mx = [0, 0], mu = [0, 0], q = [];
      for (const i of L) { const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], a = [b[0] * x + b[1] * y + b[2] * z, b[3] * x + b[4] * y + b[5] * z]; q.push(a); n++; for (let k = 0; k < 2; k++) (mx[k] += a[k]), (mu[k] += m.uv[i * 2 + k] * S[k]); }
      for (let k = 0; k < 2; k++) (mx[k] /= n), (mu[k] /= n);
      L.forEach((i, j) => { for (let k = 0; k < 2; k++) { const a = q[j][k] - mx[k], u = m.uv[i * 2 + k] * S[k] - mu[k]; xy += a * u; xx += a * a; } });
      let s = xx ? xy / xx / density : 1; const plain = Math.abs(s - 1) < 0.004 || xx * density * density < 4; if (plain) s = 1; else s = Math.round(s * 32768) / 32768;
      if (s <= 0 || s >= 1.99) continue;
      let e = 0; L.forEach((i, j) => { for (let k = 0; k < 2; k++) e = Math.max(e, Math.abs((q[j][k] - mx[k]) * s * density - (m.uv[i * 2 + k] * S[k] - mu[k]))); });
      const cost = e + (s === 1 ? 0 : 0.02); if (!best || cost < best.cost) best = { cost, e, dir: d, scale: s, o: [0, 1].map((k) => mu[k] - mx[k] * s * density) };
    }
    let ch;
    if (best && best.e < 0.12) ch = { dir: best.dir, scale: best.scale, o: best.o.map((v) => Math.round(v * 16) / 16) };
    else { stats.own++; const f = (fits[c]?.worst < 0.1 ? fits[c] : null) ?? fit(p, m.uv, S, L, 1e-7); ch = { dir: -1, rows: f.r }; }
    const key = ch.dir < 0 ? 'x' + c : `${ch.dir} ${ch.scale} ${ch.o}`;
    if (!known.has(key)) (known.set(key, charts.length), charts.push(ch));
    nameOf[c] = known.get(key);
  });
  let idx = m.idx;
  if (error > 0) {
    const f = Float32Array.from(p), o = [p[0], p[1], p[2]]; for (let i = 0; i < f.length; i++) f[i] = p[i] - o[i % 3];
    [idx] = MS.simplifyWithAttributes(idx, f, 3, m.uv, 2, [0.5, 0.5], null, 3, error, ['ErrorAbsolute', 'LockBorder']);
  }
  // Whole positions, the same ones only once.
  const P = [], names = new Map(), at = new Int32Array(p.length / 3).fill(-1), F = [], C = [];
  const vert = (i) => { if (at[i] < 0) { const x = Math.round(p[i * 3] / step), y = Math.round(p[i * 3 + 1] / step), z = Math.round(p[i * 3 + 2] / step), k = `${x},${y},${z}`; if (!names.has(k)) (names.set(k, P.length / 3), P.push(x, y, z)); at[i] = names.get(k); } return at[i]; };
  for (let i = 0; i < idx.length; i += 3) { const a = vert(idx[i]), b = vert(idx[i + 1]), c = vert(idx[i + 2]); if (a === b || b === c || a === c) continue; F.push(a, b, c); C.push(nameOf[of[idx[i]]]); }
  return { ...manifold(P, F), C, charts, W: m.W, H: m.H, density, stats };
}

/** Splits corners where surfaces only touch, so that round each one there is a single fan. */
function manifold(P, F) {
  const n = F.length, next = (c) => c - (c % 3) + ((c + 1) % 3), prev = (c) => c - (c % 3) + ((c + 2) % 3);
  let p = P, f = F.slice();
  for (let turn = 0; turn < 4; turn++) {
    const N = p.length / 3, edge = new Map(), opp = new Int32Array(n).fill(-1);
    const twice = new Set();
    for (let c = 0; c < n; c++) { const k = f[next(c)] * N + f[prev(c)]; if (edge.has(k)) twice.add(Math.floor(c / 3)); else edge.set(k, c); }
    for (let c = 0; c < n; c++) { if (twice.has(Math.floor(c / 3))) continue; const o = edge.get(f[prev(c)] * N + f[next(c)]); if (o !== undefined && !twice.has(Math.floor(o / 3))) opp[c] = o; }
    const g = new Int32Array(n).fill(-1), q = []; let used = new Set();
    for (let c = 0; c < n; c++) {
      if (g[c] >= 0) continue;
      const v = q.length / 3; q.push(p[f[c] * 3], p[f[c] * 3 + 1], p[f[c] * 3 + 2]);
      let k = c; do { g[k] = v; const o = opp[next(k)]; k = o < 0 ? -1 : next(o); } while (k >= 0 && k !== c);
      if (k < 0) { k = c; for (;;) { const o = opp[prev(k)]; if (o < 0) break; k = prev(o); if (g[k] === v) break; g[k] = v; } }
    }
    const stop = twice.size === 0 && turn > 0; p = q; f = Array.from(g); if (stop) break;
  }
  return { P: p, F: f };
}
