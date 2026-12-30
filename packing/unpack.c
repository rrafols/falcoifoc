// Reads what mesh.js writes: the same steps, and the same numbers to the last bit. See mesh.js and coder.js for what they mean.
// build-wasm.sh makes unpack.wasm, without any library.
#include <stdint.h>
#define EXPORT __attribute__((visibility("default")))
#define MODELS (64 * 1200 + 4096)
#define MIXERS 64
#define MAX_F 180000
#define MAX_V 180000
#define MAX_G (MAX_F * 3)
#define MAX_C 6000
#define DIRS 96
#define Q (64 * 1200)

static int32_t SQ[4096], ST[4096], RATE[64];
static uint16_t p0[MODELS], p[MODELS]; static uint8_t n0[MODELS], n[MODELS]; static int32_t w0[MIXERS * 3], w[MIXERS * 3];
static uint8_t input[1 << 21]; static uint32_t len, at, x1, x2, x;
static double book[DIRS * 6], axes[DIRS * 3]; static int nd;
static int32_t P[MAX_V * 3], F[MAX_F * 3], C[MAX_F]; static uint8_t deg[MAX_V]; static int nv, nf, nc;
static struct { int dir; float rows[8]; } charts[MAX_C];
static int8_t fracs[DIRS * 2];
static struct { int a, b, d, f, from, into; } gates[MAX_G]; static uint8_t isopen[MAX_G]; static int stack[MAX_G], ng, ns, from[MAX_V], into[MAX_V];
static int W, H, big, op1, op2, failed; static double density, step;
static float pos[MAX_F * 9], uv[MAX_F * 6]; static uint32_t idx[MAX_F * 3]; static int first[MAX_V], nextv[MAX_F * 3], chartOf[MAX_F * 3], nout;

EXPORT void *where(int i) { void *a[] = {p0, n0, w0, input, book, pos, uv, idx}; return a[i]; }
EXPORT int result(int i) { int a[] = {nout, nf * 3, W, H}; return a[i]; }

static inline double dsqrt(double v) { return __builtin_sqrt(v); }
static inline double dfloor(double v) { return __builtin_floor(v); }
static inline double dabs(double v) { return __builtin_fabs(v); }
static inline int32_t iabs(int32_t v) { return v < 0 ? -v : v; }
static inline double rnd(double v) { return dfloor(v + 0.5); }
static inline int lg(double v) { int r = 0; while (v >= 1) { v /= 2; r++; } return r; }
static inline int min(int a, int b) { return a < b ? a : b; }

EXPORT void start(int directions) {
  static const int t[33] = {1, 2, 3, 6, 10, 16, 27, 45, 73, 120, 194, 310, 488, 747, 1101, 1546, 2047, 2549, 2994, 3348, 3607, 3785, 3901, 3975, 4022, 4050, 4068, 4079, 4085, 4089, 4092, 4093, 4094};
  for (int i = 0; i < 4096; i++) { int k = i & 127, d = i >> 7; SQ[i] = (t[d] * (128 - k) + t[d + 1] * k + 64) >> 7; }
  int pi = 0; for (int v = -2047; v <= 2047; v++) { int s = SQ[v + 2048]; for (int i = pi; i <= s; i++) ST[i] = v; pi = s + 1; }
  for (int i = pi; i < 4096; i++) ST[i] = 2047;
  for (int i = 0; i < 64; i++) RATE[i] = (int32_t)dfloor(65536 / (i + 1.6));
  nd = directions;
  for (int i = 0; i < nd; i++) { double *r = book + i * 6; axes[i * 3] = r[1] * r[5] - r[2] * r[4]; axes[i * 3 + 1] = r[2] * r[3] - r[0] * r[5]; axes[i * 3 + 2] = r[0] * r[4] - r[1] * r[3]; }
}

static inline int put(uint32_t pr) {
  uint32_t r = x2 - x1, mid = x1 + (r >> 12) * pr + (((r & 4095) * pr) >> 12); int y = x <= mid;
  if (y) x2 = mid; else x1 = mid + 1;
  while (((x1 ^ x2) & 0xff000000u) == 0) { x = (x << 8) | (at < len ? input[at] : 0); at++; x1 <<= 8; x2 = (x2 << 8) | 255; }
  return y;
}
static inline void learn(int i, int32_t t) { p[i] += ((t - p[i]) * RATE[n[i]]) >> 16; if (n[i] < 50) n[i]++; }
static int bit(int a, int b, int c, int mix) {
  int32_t s0 = ST[p[a] >> 4], s1 = ST[p[b] >> 4], s2 = ST[p[c] >> 4], *k = w + mix * 3;
  int64_t sum = ((int64_t)s0 * k[0] + (int64_t)s1 * k[1] + (int64_t)s2 * k[2]) / 65536;
  int32_t d = sum > 2047 ? 2047 : sum < -2047 ? -2047 : (int32_t)sum, q = SQ[d + 2048]; q = q < 1 ? 1 : q > 4095 ? 4095 : q;
  int y = put(q); int32_t e = ((y << 12) - q) * 10, t = y ? 65535 : 0;
  k[0] += (s0 * e + 0x8000) >> 16; k[1] += (s1 * e + 0x8000) >> 16; k[2] += (s2 * e + 0x8000) >> 16;
  learn(a, t); if (b != a) learn(b, t); if (c != a && c != b) learn(c, t);
  return y;
}
static uint32_t raw(int bits) { uint32_t r = 0; while (bits-- > 0) r = r * 2 + put(2048); return r; }
static int num(int a, int b, int c, int mix, int sign) {
  if (bit(a, b, c, mix)) return 0;
  int neg = sign ? bit(a + 1, b + 1, c + 1, mix + 1) : 0, e = 0;
  while (e < 30 && bit(a + 2 + e, b + 2 + e, c + 2 + e, mix + 2)) e++;
  int r = 1; for (int i = e - 1; i >= 0; i--) { int d = e - 1 - i; if (d < 2) { int s = 22 + min(e, 10) * 3 + (d ? r & 1 : 2); r = r * 2 + bit(a + s, b + s, c + s, mix + 3); } else r = r * 2 + put(2048); }
  return neg ? -r : r;
}

static void normal(int a, int b, int d, double *o) {
  double ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[d * 3] - P[a * 3], vy = P[d * 3 + 1] - P[a * 3 + 1], vz = P[d * 3 + 2] - P[a * 3 + 2];
  double nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = dsqrt(nx * nx + ny * ny + nz * nz); if (l == 0) l = 1;
  o[0] = nx / l; o[1] = ny / l; o[2] = nz / l;
}
static void add(int a, int b, int d, int f) {
  if (ng >= MAX_G) { failed = 1; return; }
  int g = ng++; gates[g].a = a; gates[g].b = b; gates[g].d = d; gates[g].f = f; gates[g].from = from[a]; gates[g].into = into[b]; from[a] = into[b] = g; isopen[g] = 1; stack[ns++] = g;
}
static int lastFrom(int v) { int g = from[v]; while (g >= 0 && !isopen[g]) g = gates[g].from; return from[v] = g; }
static int lastInto(int v) { int g = into[v]; while (g >= 0 && !isopen[g]) g = gates[g].into; return into[v] = g; }
static int find(int a, int b) { for (int g = from[a]; g >= 0; g = gates[g].from) if (isopen[g] && gates[g].b == b) return g; return -1; }

static int vertex(int px, int py, int pz, const double *nn, double l, int kind) {
  if (nv >= MAX_V) { failed = 1; return 0; }
  int v = nv++, t[3] = {px, py, pz}, L = min(9, lg(l)), sum = 0, k1 = kind * 500;
  for (int k = 0; k < 3; k++) {
    int nb = nn ? min(3, (int)dfloor(dabs(nn[k]) * 4)) : 0, B = min(7, lg(big)), s = min(5, lg(sum));
    int r = num((k1 + k * 32 + nb * 8 + B) * 64, (k1 + 100 + k * 40 + nb * 10 + L) * 64, (k1 + 220 + k * 48 + s * 8 + B) * 64, kind * 12 + k * 4, 1);
    P[v * 3 + k] = t[k] + r; sum += iabs(r);
  }
  big = (big + sum) >> 1; deg[v] = 0; from[v] = into[v] = -1; first[v] = -1;
  return v;
}

static int chart(int f, int g, int l, int r) {
  int a = F[f * 3]; double nn[3]; normal(a, F[f * 3 + 1], F[f * 3 + 2], nn);
  if (g >= 0) {
    double z[3] = {0, 0, 1}, *ax = charts[g].dir >= 0 ? axes + charts[g].dir * 3 : z, tf = dfloor((nn[0] * ax[0] + nn[1] * ax[1] + nn[2] * ax[2]) * 8); int turn = tf < 0 ? 0 : tf > 7 ? 7 : (int)tf;
    int side = (l < 0 ? 0 : l == g ? 1 : 2) * 3 + (r < 0 ? 0 : r == g ? 1 : 2), q = Q + 1024;
    if (bit(q + side, q + 16 + side * 8 + turn, q + 100 + op1 * 8 + turn, 40)) return g;
    if (l >= 0 && l != g && bit(q + 200 + side * 2, q + 230, q + 240 + turn, 41)) return l;
    if (r >= 0 && r != g && r != l && bit(q + 200 + side * 2 + 1, q + 231, q + 240 + turn, 41)) return r;
  }
  if (nc && bit(Q + 1400, Q + 1401 + min(7, lg(nc)), Q + 1400, 42)) { int b = 0; while ((1 << b) < nc) b++; int c = raw(b); return c < nc ? c : (failed = 1, 0); }
  if (nc >= MAX_C) { failed = 1; return 0; }
  int own = bit(Q + 1420, Q + 1420, Q + 1420, 43), c = nc++;
  if (own) { charts[c].dir = -1; union { uint32_t u; float f; } u; for (int i = 0; i < 8; i++) { u.u = raw(32); charts[c].rows[i] = u.f; } return c; }
  double score[DIRS]; for (int i = 0; i < nd; i++) score[i] = axes[i * 3] * nn[0] + axes[i * 3 + 1] * nn[1] + axes[i * 3 + 2] * nn[2];
  int k = num(1100 * 64, 1101 * 64, 1101 * 64, 44, 0), dir = 0; if (k >= nd) { failed = 1; k = 0; }
  for (int i = 0; i <= k; i++) { dir = -1; for (int j = 0; j < nd; j++) if (score[j] > -1e8 && (dir < 0 || score[j] > score[dir])) dir = j; if (i < k) score[dir] = -1e9; }
  int full = bit(Q + 1421, Q + 1421, Q + 1421, 48); double scale = full ? 1 : raw(16) / 32768.0, row[6], sd[3] = {P[a * 3] * step, P[a * 3 + 1] * step, P[a * 3 + 2] * step};
  for (int i = 0; i < 6; i++) row[i] = book[dir * 6 + i] * density * scale;
  charts[c].dir = dir;
  for (int i = 0; i < 2; i++) {
    double pr = row[i * 3] * sd[0] + row[i * 3 + 1] * sd[1] + row[i * 3 + 2] * sd[2]; int S = i ? H : W, bits = 1, was = full ? fracs[dir * 2 + i] : -1, fr; while ((1 << (bits - 1)) < S) bits++;
    if (was < 0 || !bit(Q + 1430, Q + 1430, Q + 1430, 49)) fr = raw(4); else fr = was;
    if (full) fracs[dir * 2 + i] = fr;
    double o = (double)raw(bits) - 8 - pr, v = rnd(o) + fr / 16.0; v += num(1102 * 64, 1102 * 64, 1102 * 64, 60, 1);
    for (int j = 0; j < 3; j++) charts[c].rows[i * 4 + j] = (float)row[i * 3 + j];
    charts[c].rows[i * 4 + 3] = (float)v;
  }
  return c;
}
static int face(int a, int b, int d, int g, int l, int r) {
  if (nf >= MAX_F) { failed = 1; return 0; }
  int f = nf++; F[f * 3] = a; F[f * 3 + 1] = b; F[f * 3 + 2] = d; if (deg[a] < 200) deg[a]++; if (deg[b] < 200) deg[b]++; if (deg[d] < 200) deg[d]++;
  C[f] = chart(f, g, l, r); return f;
}
static int nearness(int v, double gx, double gy, double gz, double l2) {
  if (v < 0) return 6;
  double a = P[v * 3] - gx, b = P[v * 3 + 1] - gy, c = P[v * 3 + 2] - gz, d = a * a + b * b + c * c;
  return d < 0.02 * l2 ? 0 : d < 0.08 * l2 ? 1 : d < 0.25 * l2 ? 2 : d < 0.7 * l2 ? 3 : d < 2 * l2 ? 4 : 5;
}

/** Unpacks the `bytes` that are in `input`; returns how many corners there are, or −1. */
EXPORT int unpack(int bytes, double size) {
  __builtin_memcpy(p, p0, sizeof p); __builtin_memcpy(n, n0, sizeof n); __builtin_memcpy(w, w0, sizeof w); __builtin_memset(fracs, -1, sizeof fracs);
  len = bytes; at = 0; x1 = 0; x2 = 0xffffffffu; x = 0; for (int i = 0; i < 4; i++) { x = (x << 8) | (at < len ? input[at] : 0); at++; }
  step = size; nv = nf = nc = ng = ns = big = op1 = op2 = failed = nout = 0;
  W = 1 << raw(4); H = 1 << raw(4); int e = (int)raw(4) - 4; density = e < 0 ? 1.0 / (1 << -e) : 1 << e;
  while (!failed && at <= len + 8 && bit(Q + 1440, Q + 1440, Q + 1440, 51)) {
    int o[3] = {0, 0, 0}; if (nv) for (int i = 0; i < 3; i++) o[i] = P[nv * 3 - 3 + i];
    int a = vertex(o[0], o[1], o[2], 0, 0, 1), b = vertex(P[a * 3], P[a * 3 + 1], P[a * 3 + 2], 0, 0, 1), d = vertex(P[a * 3], P[a * 3 + 1], P[a * 3 + 2], 0, 0, 1), f = face(a, b, d, -1, -1, -1);
    add(d, a, b, f); add(b, d, a, f); add(a, b, d, f);
    while (ns && !failed) {
      int g = stack[--ns]; if (!isopen[g]) continue; isopen[g] = 0;
      int a = gates[g].a, b = gates[g].b, d = gates[g].d, L = lastInto(a), R = lastFrom(b), lv = L >= 0 ? gates[L].a : -1, rv = R >= 0 ? gates[R].b : -1;
      double ex = P[a * 3] - P[b * 3], ey = P[a * 3 + 1] - P[b * 3 + 1], ez = P[a * 3 + 2] - P[b * 3 + 2], l2 = ex * ex + ey * ey + ez * ez + 1, G[3];
      for (int k = 0; k < 3; k++) { double mid = ((double)P[a * 3 + k] + P[b * 3 + k]) / 2; G[k] = rnd(mid + 0.8 * (mid - P[d * 3 + k])); }
      int dl = nearness(lv, G[0], G[1], G[2], l2), dr = nearness(rv, G[0], G[1], G[2], l2), same = lv >= 0 && lv == rv;
      int A = Q + 2000 + (dl * 7 + dr) * 2 + same, B = Q + 2300 + (op1 * 5 + op2) * 7 + dl, D = Q + 2840 + min(7, deg[a]) * 8 + min(7, deg[b]), op;
      if (bit(A, B, D, 52)) op = 1; else if (lv >= 0 && bit(A + 100, B + 180, D + 64, 53)) op = 2; else if (rv >= 0 && !same && bit(A + 200, B + 360, D + 128, 54)) op = 3;
      else op = bit(Q + 3040, Q + 3041 + op1, Q + 3050 + min(7, deg[a]), 55) ? 0 : 4;
      op2 = op1; op1 = op; if (!op) continue;
      int t = op == 2 ? lv : rv;
      if (op == 1) { double nn[3]; normal(a, b, d, nn); t = vertex((int)G[0], (int)G[1], (int)G[2], nn, dsqrt(l2), 0); }
      else if (op == 4) {
        // The k-th nearest of the corners that still have an open edge.
        int k = num(1103 * 64, 1103 * 64, 1103 * 64, 56, 0); double after = -1; int afterV = -1;
        for (int i = 0; i <= k; i++) { double best = 1e300; t = -1; for (int v = 0; v < nv; v++) { if (v == a || v == b || (lastFrom(v) < 0 && lastInto(v) < 0)) continue; double u0 = P[v * 3] - G[0], u1 = P[v * 3 + 1] - G[1], u2 = P[v * 3 + 2] - G[2], s = u0 * u0 + u1 * u1 + u2 * u2; if ((s > after || (s == after && v > afterV)) && s < best) best = s, t = v; } if (t < 0) { failed = 1; break; } after = best; afterV = t; }
        if (failed) break;
      }
      int gl = t == lv || op == 4 ? find(t, a) : -1, gr = t == rv || op == 4 ? find(b, t) : -1, f = face(b, a, t, C[gates[g].f], gl >= 0 ? C[gates[gl].f] : -1, gr >= 0 ? C[gates[gr].f] : -1);
      if (gr >= 0) isopen[gr] = 0; else add(t, b, a, f);
      if (gl >= 0) isopen[gl] = 0; else add(a, t, b, f);
    }
  }
  if (failed) return -1;
  // For the graphics card: a corner for each chart that meets at a point.
  for (int i = 0; i < nf * 3; i++) {
    int v = F[i], c = C[i / 3], k = first[v]; while (k >= 0 && chartOf[k] != c) k = nextv[k];
    if (k < 0) {
      k = nout++; chartOf[k] = c; nextv[k] = first[v]; first[v] = k; double X = P[v * 3] * step, Y = P[v * 3 + 1] * step, Z = P[v * 3 + 2] * step; float *r = charts[c].rows;
      pos[k * 3] = X; pos[k * 3 + 1] = Y; pos[k * 3 + 2] = Z; uv[k * 2] = ((double)r[0] * X + (double)r[1] * Y + (double)r[2] * Z + r[3]) / W; uv[k * 2 + 1] = ((double)r[4] * X + (double)r[5] * Y + (double)r[6] * Z + r[7]) / H;
    }
    idx[i] = k;
  }
  return nout;
}
