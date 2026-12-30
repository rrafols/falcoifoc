// Meshes of the 3D cities. What is stored is only: where to go on from each edge, how far each corner is from the guess (the
// parallelogram), and which photo each face looks at. Texture coordinates are not stored: they are a projection of the position.
import { Coder, Models } from './coder.js';

export const DIRS = 96;
const KIND = 64 * 1200, SIZE = KIND + 4096;
export const newModels = () => new Models(SIZE, 64);
const near = (d2, l2) => (d2 < 0.02 * l2 ? 0 : d2 < 0.08 * l2 ? 1 : d2 < 0.25 * l2 ? 2 : d2 < 0.7 * l2 ? 3 : d2 < 2 * l2 ? 4 : 5);
const log = (v) => { let r = 0; while (v >= 1) { v /= 2; r++; } return r; };

/**
 * Writes (`mesh`) or reads (`bytes`). The mesh: { P: whole positions, F: corners of the faces, C: chart of each face,
 * charts: [{ dir, scale, o: [u, v] | rows }] , W, H }. `book`: directions of the town, 6 numbers each and pixels per metre 1.
 */
export function code(models, book, step, mesh, bytes) {
  const w = !bytes, c = new Coder(models, bytes), nd = book.length;
  // Contexts for single questions are after those for numbers.
  const q = KIND;
  const W = 2 ** c.raw(w ? Math.log2(mesh.W) : 0, 4), H = 2 ** c.raw(w ? Math.log2(mesh.H) : 0, 4), density = 2 ** (c.raw(w ? Math.log2(mesh.density) + 4 : 0, 4) - 4);
  const P = [], F = [], C = [], charts = [], fracs = new Map(), deg = [];
  const gates = [], into = [], from = []; // open edges: { a, b, d, f, open }
  let faceOf = null, order = null, seen = null, seeds = null, seedAt = 0;
  if (w) {
    faceOf = new Map(); const n = mesh.P.length / 3;
    for (let i = 0; i < mesh.F.length; i++) { const f = i - (i % 3); faceOf.set(mesh.F[i] * n + mesh.F[f + ((i + 1) % 3)], i); }
    order = new Int32Array(n).fill(-1); seen = new Uint8Array(mesh.F.length / 3); seeds = n;
  }
  const names = []; // when writing: the number that each corner has in `mesh`
  const normal = (a, b, d) => {
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[d * 3] - P[a * 3], vy = P[d * 3 + 1] - P[a * 3 + 1], vz = P[d * 3 + 2] - P[a * 3 + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.sqrt(x * x + y * y + z * z) || 1; return [x / l, y / l, z / l];
  };
  const axes = book.map((r) => [r[1] * r[5] - r[2] * r[4], r[2] * r[3] - r[0] * r[5], r[0] * r[4] - r[1] * r[3]]);
  const open = (a, b, d, f) => { const g = { a, b, d, f, open: true }; gates.push(g); (from[a] ??= []).push(g); (into[b] ??= []).push(g); };
  const last = (list) => { if (list) for (let i = list.length - 1; i >= 0; i--) { if (list[i].open) return list[i]; list.pop(); } return null; };
  const find = (a, b) => { const l = from[a]; if (l) for (let i = l.length - 1; i >= 0; i--) if (l[i].open && l[i].b === b) return l[i]; return null; };
  let big = 0, op1 = 0, op2 = 0, lastDir = 0;

  const vertex = (px, py, pz, n, len, name, kind) => {
    const v = P.length / 3, at = [px, py, pz], L = Math.min(9, log(len)); let sum = 0;
    if (w) { order[name] = v; names.push(name); }
    // The axis that the surface faces, last: by then the others say how big the steps are.
    for (let k = 0; k < 3; k++) {
      const nb = n ? Math.min(3, Math.floor(Math.abs(n[k]) * 4)) : 0, B = Math.min(7, log(big)), s = Math.min(5, log(sum));
      const r = c.num(w ? mesh.P[name * 3 + k] - at[k] : 0, (kind * 500 + k * 32 + nb * 8 + B) * 64, (kind * 500 + 100 + k * 40 + nb * 10 + L) * 64, (kind * 500 + 220 + k * 48 + s * 8 + B) * 64, kind * 12 + k * 4);
      P.push(at[k] + r); sum += Math.abs(r);
    }
    big = (big + sum) >> 1; deg.push(0);
    return v;
  };
  const chart = (f, g, l, r, src) => {
    const [a, b, d] = [F[f * 3], F[f * 3 + 1], F[f * 3 + 2]], n = normal(a, b, d);
    if (g >= 0) {
      const ch = charts[g], ax = ch.dir >= 0 ? axes[ch.dir] : [0, 0, 1], turn = Math.max(0, Math.min(7, Math.floor((n[0] * ax[0] + n[1] * ax[1] + n[2] * ax[2]) * 8)));
      const side = (l < 0 ? 0 : l === g ? 1 : 2) * 3 + (r < 0 ? 0 : r === g ? 1 : 2), Q = q + 1024;
      if (c.bit(w ? +(src === g) : 0, Q + side, Q + 16 + side * 8 + turn, Q + 100 + (op1 * 8 + turn), 40)) return g;
      for (const [s, o] of [[l, 0], [r, 1]]) if (s >= 0 && s !== g && !(o && s === l)) if (c.bit(w ? +(src === s) : 0, Q + 200 + side * 2 + o, Q + 230 + o, Q + 240 + turn, 41)) return s;
    }
    const nc = charts.length;
    if (nc && c.bit(w ? +(src < nc) : 0, q + 1400, q + 1401 + Math.min(7, log(nc)), q + 1400, 42)) return c.raw(w ? src : 0, Math.ceil(Math.log2(nc)) || 0);
    // A new one: which direction, from the best placed for this face to the worst.
    const want = w ? mesh.charts[mesh.C[mesh.now]] : null, own = c.bit(w ? +(want.dir < 0) : 0, q + 1420, q + 1420, q + 1420, 43);
    const rec = { dir: -1, rows: null, o: null }, seed = [P[a * 3] * step, P[a * 3 + 1] * step, P[a * 3 + 2] * step];
    if (own) {
      const x = new Float32Array(8), u = new Uint32Array(x.buffer); if (w) x.set(want.rows);
      for (let i = 0; i < 8; i++) u[i] = c.raw(u[i], 32);
      rec.rows = x;
    } else {
      const rank = axes.map((x, i) => [x[0] * n[0] + x[1] * n[1] + x[2] * n[2], i]).sort((x, y) => y[0] - x[0] || x[1] - y[1]);
      const k = c.num(w ? rank.findIndex((x) => x[1] === want.dir) : 0, 1100 * 64, 1101 * 64, 1101 * 64, 44, false);
      rec.dir = rank[k][1];
      const full = c.bit(w ? +(want.scale === 1) : 0, q + 1421, q + 1421, q + 1421, 48), scale = full ? 1 : c.raw(w ? Math.round(want.scale * 32768) : 0, 16) / 32768;
      const r = book[rec.dir].map((v) => v * density * scale), key = rec.dir * 2; rec.scale = scale; rec.o = [];
      rec.rows = new Float32Array(8);
      for (let i = 0; i < 2; i++) {
        const p = r[i * 3] * seed[0] + r[i * 3 + 1] * seed[1] + r[i * 3 + 2] * seed[2], S = i ? H : W, was = full ? fracs.get(key + i) : undefined;
        let fr = w ? ((Math.round(want.o[i] * 16) % 16) + 16) % 16 : 0;
        if (was === undefined || !c.bit(+(fr === was), q + 1430, q + 1430, q + 1430, 49)) fr = c.raw(fr, 4); else fr = was;
        if (full) fracs.set(key + i, fr);
        // The pixel of the first corner; the rest follows.
        const o = c.raw(w ? Math.round(want.o[i] - fr / 16 + p) + 8 : 0, Math.log2(S) + 1) - 8 - p;
        rec.o.push(Math.round(o) + fr / 16);
        // Exact despite rounding: a third choice would be a pixel away.
        if (w && Math.abs(rec.o[i] - Math.round(want.o[i] * 16) / 16) > 0.01) { const e = Math.round(want.o[i] - rec.o[i]); c.num(e, 1102 * 64, 1102 * 64, 1102 * 64, 60); rec.o[i] += e; } else rec.o[i] += c.num(0, 1102 * 64, 1102 * 64, 1102 * 64, 60);
        rec.rows.set([r[i * 3], r[i * 3 + 1], r[i * 3 + 2], rec.o[i]], i * 4);
      }
    }
    charts.push(rec); if (w) mesh.renamed[mesh.C[mesh.now]] = nc;
    return nc;
  };
  if (w) mesh.renamed = new Int32Array(mesh.charts.length).fill(-1);
  const face = (a, b, d, g, l, r, src) => {
    const f = F.length / 3; F.push(a, b, d); deg[a]++; deg[b]++; deg[d]++;
    if (w) { mesh.now = src; seen[src] = 1; }
    const k = w ? mesh.renamed[mesh.C[src]] : 0;
    C.push(chart(f, g, l, r, k < 0 ? charts.length : k));
    return f;
  };

  for (;;) {
    // Another piece?
    if (w) while (seedAt < seen.length && seen[seedAt]) seedAt++;
    if (!c.bit(w ? +(seedAt < seen.length) : 0, q + 1440, q + 1440, q + 1440, 51)) break;
    const o = P.length ? [P[P.length - 3], P[P.length - 2], P[P.length - 1]] : [0, 0, 0], N = w ? mesh.F.slice(seedAt * 3, seedAt * 3 + 3) : [0, 0, 0];
    const a = vertex(...o, null, 0, N[0], 1), b = vertex(P[a * 3], P[a * 3 + 1], P[a * 3 + 2], null, 0, N[1], 1), d = vertex(P[a * 3], P[a * 3 + 1], P[a * 3 + 2], null, 0, N[2], 1);
    const f = face(a, b, d, -1, -1, -1, seedAt);
    open(d, a, b, f); open(b, d, a, f); open(a, b, d, f);
    while (gates.length) {
      const g = gates.pop(); if (!g.open) continue;
      g.open = false;
      const { a, b, d } = g, L = last(into[a]), R = last(from[b]), lv = L ? L.a : -1, rv = R ? R.b : -1;
      const ex = P[a * 3] - P[b * 3], ey = P[a * 3 + 1] - P[b * 3 + 1], ez = P[a * 3 + 2] - P[b * 3 + 2], l2 = ex * ex + ey * ey + ez * ez + 1;
      const mid = (k) => (P[a * 3 + k] + P[b * 3 + k]) / 2, guess = (k) => Math.round(mid(k) + 0.8 * (mid(k) - P[d * 3 + k])), x = guess(0), y = guess(1), z = guess(2);
      const far = (v) => (v < 0 ? 6 : near((P[v * 3] - x) ** 2 + (P[v * 3 + 1] - y) ** 2 + (P[v * 3 + 2] - z) ** 2, l2)), dl = far(lv), dr = far(rv);
      // What is beyond this edge.
      let tip = -1, src = -1, op = 0;
      if (w) {
        const n = mesh.P.length / 3, i = faceOf.get(names[b] * n + names[a]);
        if (i !== undefined && !seen[Math.floor(i / 3)]) { src = Math.floor(i / 3); tip = mesh.F[src * 3 + ((i + 2) % 3)]; const t = order[tip]; op = t < 0 ? 1 : t === lv ? 2 : t === rv ? 3 : 4; }
      }
      const same = lv >= 0 && lv === rv ? 1 : 0, A = q + 2000 + (dl * 7 + dr) * 2 + same, B = q + 2300 + (op1 * 5 + op2) * 7 + dl, D = q + 2840 + Math.min(7, deg[a]) * 8 + Math.min(7, deg[b]);
      const ask = (y, i) => c.bit(y, A + i * 100, B + i * 180, D + i * 64, 52 + i);
      if (ask(+(op === 1), 0)) op = 1;
      else if (lv >= 0 && ask(+(op === 2), 1)) op = 2;
      else if (rv >= 0 && !same && ask(+(op === 3), 2)) op = 3;
      else if (c.bit(+(op === 0), q + 3040, q + 3041 + op1, q + 3050 + Math.min(7, deg[a]), 55)) op = 0;
      else op = 4;
      op2 = op1; op1 = op;
      if (op === 0) continue;
      let t;
      if (op === 1) t = vertex(x, y, z, normal(a, b, d), Math.sqrt(l2), tip, 0);
      else if (op === 2) t = lv;
      else if (op === 3) t = rv;
      else {
        const list = []; for (let v = 0; v < P.length / 3; v++) if ((last(from[v]) || last(into[v])) && v !== a && v !== b) list.push([(P[v * 3] - x) ** 2 + (P[v * 3 + 1] - y) ** 2 + (P[v * 3 + 2] - z) ** 2, v]);
        list.sort((p, r) => p[0] - r[0] || p[1] - r[1]);
        t = list[c.num(w ? list.findIndex((p) => p[1] === order[tip]) : 0, 1103 * 64, 1103 * 64, 1103 * 64, 56, false)][1];
      }
      const gl = t === lv || op === 4 ? find(t, a) : null, gr = t === rv || op === 4 ? find(b, t) : null;
      const f = face(b, a, t, C[g.f], gl ? C[gl.f] : -1, gr ? C[gr.f] : -1, src);
      if (gr) gr.open = false; else open(t, b, a, f);
      if (gl) gl.open = false; else open(a, t, b, f);
    }
  }
  return { P, F, C, charts, W, H, bytes: w ? c.end() : null };
}

/** For the graphics card: positions (m), texture coordinates and corners. */
export function unpack({ P, F, C, charts, W, H }, step) {
  const at = new Map(), pos = [], uv = [], idx = new Uint32Array(F.length);
  for (let i = 0; i < F.length; i++) {
    const c = C[Math.floor(i / 3)], key = F[i] * charts.length + c; let k = at.get(key);
    if (k === undefined) {
      const x = P[F[i] * 3] * step, y = P[F[i] * 3 + 1] * step, z = P[F[i] * 3 + 2] * step, r = charts[c].rows;
      at.set(key, (k = pos.length / 3)); pos.push(x, y, z); uv.push((r[0] * x + r[1] * y + r[2] * z + r[3]) / W, (r[4] * x + r[5] * y + r[6] * z + r[7]) / H);
    }
    idx[i] = k;
  }
  return { pos: new Float32Array(pos), uv: new Float32Array(uv), idx };
}
