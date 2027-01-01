// Animated pictures of fire for src/effects.ts: hot gas that burns, rises and turns into smoke, worked out in a small box of air and seen
// from the side. Two scenes, each 8 × 8 pictures: `flames`, a fire that stays where it is (it repeats), and `burst`, a ball of burning
// gas that ends as smoke. Each file has three grey planes, one above the other: heat, how much it hides, and the light on its smoke.
//   node scripts/bake-fire.mjs [--n 128] [--size 192] [--out public/fire] [--preview folder]
// Needs cwebp. Takes some minutes at full size; --n 48 --size 96 takes seconds.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const arg = (name, usual) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : usual);
const N = Number(arg('--n', 128)), SIZE = Number(arg('--size', 192)), OUT = arg('--out', 'public/fire'), PREVIEW = arg('--preview', ''), scene = arg('--scene', '');
const GRID = 8, FRAMES = GRID * GRID, OVERLAP = 16;

if (!scene) {
  mkdirSync(OUT, { recursive: true });
  const codes = await Promise.all(['flames', 'burst'].map((s) => new Promise((done) => spawn(process.execPath, [...process.argv.slice(1), '--scene', s], { stdio: 'inherit' }).on('exit', done))));
  process.exit(Math.max(...codes));
}

// ---------- The air ----------
const X = N, Y = N, Z = N, XY = X * Y, ALL = XY * Z;
const field = () => new Float32Array(ALL);
let u = field(), v = field(), w = field(), heat = field(), fuel = field(), soot = field();
let t1 = field(), t2 = field(), t3 = field();
const p = field(), div = field(), cx = field(), cy = field(), cz = field(), cl = field();
const STEPS = 4, H = N / 64; // steps per picture; cells of the box are 1/H of those of the smallest one
const DT = 0.25; // of a picture
const loop = scene === 'flames';

let seed = 7;
const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0), seed / 2 ** 32);
const lattice = Float32Array.from({ length: 4096 }, () => random());
const smooth = (t) => t * t * (3 - 2 * t), clamp = (x, a, b) => Math.min(b, Math.max(a, x)), step = (a, b, x) => smooth(clamp((x - a) / (b - a), 0, 1));
function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = smooth(x - i), g = smooth(y - j), h = smooth(z - k);
  const at = (a, b, c) => lattice[((a & 15) | ((b & 15) << 4) | ((c & 15) << 8))];
  const mix = (a, b, t) => a + (b - a) * t;
  return mix(mix(mix(at(i, j, k), at(i + 1, j, k), f), mix(at(i, j + 1, k), at(i + 1, j + 1, k), f), g), mix(mix(at(i, j, k + 1), at(i + 1, j, k + 1), f), mix(at(i, j + 1, k + 1), at(i + 1, j + 1, k + 1), f), g), h);
}
const turbulence = (x, y, z) => noise(x, y, z) * 0.55 + noise(x * 2.1, y * 2.1, z * 2.1) * 0.29 + noise(x * 4.3, y * 4.3, z * 4.3) * 0.16;

function sample(a, x, y, z) {
  x = x < 0 ? 0 : x > X - 1.001 ? X - 1.001 : x;
  y = y < 0 ? 0 : y > Y - 1.001 ? Y - 1.001 : y;
  z = z < 0 ? 0 : z > Z - 1.001 ? Z - 1.001 : z;
  const i = x | 0, j = y | 0, k = z | 0, f = x - i, g = y - j, h = z - k, o = i + j * X + k * XY;
  const c0 = a[o] + (a[o + 1] - a[o]) * f, c1 = a[o + X] + (a[o + X + 1] - a[o + X]) * f;
  const o2 = o + XY, d0 = a[o2] + (a[o2 + 1] - a[o2]) * f, d1 = a[o2 + X] + (a[o2 + X + 1] - a[o2 + X]) * f;
  const c = c0 + (c1 - c0) * g, d = d0 + (d1 - d0) * g;
  return c + (d - c) * h;
}
/** Carries a field along with the air; `sharp`: there and back again, to undo most of the blur. */
function carry(a, out, sharp) {
  const go = (from, to, dt) => {
    for (let k = 0, o = 0; k < Z; k++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++, o++) to[o] = sample(from, i - u[o] * dt, j - v[o] * dt, k - w[o] * dt);
  };
  go(a, out, DT);
  if (!sharp) return;
  go(out, t3, -DT);
  for (let k = 0, o = 0; k < Z; k++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++, o++) {
    const e = (a[o] - t3[o]) * 0.5;
    if (e === 0) continue;
    // Never beyond what was around where it came from.
    const x = clamp(i - u[o] * DT, 0, X - 1.001) | 0, y = clamp(j - v[o] * DT, 0, Y - 1.001) | 0, z = clamp(k - w[o] * DT, 0, Z - 1.001) | 0, q = x + y * X + z * XY;
    let lo = Infinity, hi = -Infinity;
    for (const d of [0, 1, X, X + 1, XY, XY + 1, XY + X, XY + X + 1]) {
      const c = a[q + d];
      if (c < lo) lo = c;
      if (c > hi) hi = c;
    }
    out[o] = clamp(out[o] + e, lo, hi);
  }
}

function burner(time) {
  const r0 = X * 0.2, m = (X - 1) / 2;
  for (let k = 1; k < 5 * H; k++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) {
    const dx = i - m, dy = j - m, d = Math.hypot(dx, dy) / r0;
    if (d > 1.25) continue;
    const n = turbulence(i / (7 * H), j / (7 * H), time * 0.22 + k / (9 * H)), on = step(1.2, 0.75, d + (n - 0.5) * 1.5), o = i + j * X + k * XY;
    fuel[o] = Math.max(fuel[o], on * 0.95);
    heat[o] = Math.max(heat[o], on * 0.75);
    u[o] += (n - 0.5) * 0.9 * H;
    v[o] += (noise(j / (6 * H), i / (6 * H), time * 0.3 + 40) - 0.5) * 0.9 * H;
  }
}
function ball() {
  const m = (X - 1) / 2, r = X * 0.17;
  for (let k = 0, o = 0; k < Z; k++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++, o++) {
    const dx = i - m, dy = j - m, dz = k - Z * 0.4, d = Math.hypot(dx, dy, dz) / r, n = turbulence(i / (8 * H) + 5, j / (8 * H) + 3, k / (8 * H));
    const on = step(1.15, 0.8, d + (n - 0.5) * 1.9);
    fuel[o] = on * (0.9 + 0.8 * n);
    heat[o] = on;
    const out = (on * 3.6 * H * (0.4 + 1.2 * n)) / Math.max(0.3, d) / r;
    u[o] = dx * out;
    v[o] = dy * out;
    w[o] = dz * out;
  }
}

function advance(time) {
  if (loop) burner(time);
  // Burning: heat, soot and room for the hot gas.
  const RATE = loop ? 0.17 : 0.1;
  for (let o = 0; o < ALL; o++) {
    const T = heat[o], F = fuel[o];
    let b = 0;
    if (F > 0.002 && T > 0.12) {
      b = Math.min(F, RATE * (0.35 + T) * DT * 2);
      fuel[o] = F - b;
    }
    // It cools faster the hotter it is, and where there is nothing left to burn.
    const cool = (0.03 + 0.24 * T * T) * DT * (loop ? 1.25 : 0.62);
    heat[o] = clamp(T + b * 2.7 - cool, 0, 1.35);
    soot[o] = Math.max(0, (soot[o] + b * (loop ? 0.5 : 0.95)) * (loop ? 0.988 : 0.9975));
    cl[o] = b;
    w[o] += (heat[o] * (loop ? 1.25 : 0.62) + (loop ? 0 : soot[o] * 0.02)) * H * DT;
  }
  // Small eddies, that the grid would lose.
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1, o = 1 + j * X + k * XY; i < X - 1; i++, o++) {
    const a = (w[o + X] - w[o - X] - v[o + XY] + v[o - XY]) * 0.5, b = (u[o + XY] - u[o - XY] - w[o + 1] + w[o - 1]) * 0.5, c = (v[o + 1] - v[o - 1] - u[o + X] + u[o - X]) * 0.5;
    cx[o] = a; cy[o] = b; cz[o] = c;
    t1[o] = Math.sqrt(a * a + b * b + c * c);
  }
  const CURL = (loop ? 0.34 : 0.3) * DT * 2;
  for (let k = 2; k < Z - 2; k++) for (let j = 2; j < Y - 2; j++) for (let i = 2, o = 2 + j * X + k * XY; i < X - 2; i++, o++) {
    let a = t1[o + 1] - t1[o - 1], b = t1[o + X] - t1[o - X], c = t1[o + XY] - t1[o - XY];
    const l = CURL / (Math.sqrt(a * a + b * b + c * c) + 1e-5);
    a *= l; b *= l; c *= l;
    u[o] += b * cz[o] - c * cy[o];
    v[o] += c * cx[o] - a * cz[o];
    w[o] += a * cy[o] - b * cx[o];
  }
  // What flows in flows out, except where gas is burning.
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1, o = 1 + j * X + k * XY; i < X - 1; i++, o++) div[o] = (u[o + 1] - u[o - 1] + v[o + X] - v[o - X] + w[o + XY] - w[o - XY]) * 0.5 - cl[o] * (loop ? 1.3 : 1.5);
  for (let n = 0; n < 24; n++) for (const odd of [0, 1]) for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1 + ((j + k + odd) & 1), o = i + j * X + k * XY; i < X - 1; i += 2, o += 2)
    p[o] += 1.72 * ((p[o + 1] + p[o - 1] + p[o + X] + p[o - X] + p[o + XY] + p[o - XY] - div[o]) / 6 - p[o]);
  for (let k = 1; k < Z - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1, o = 1 + j * X + k * XY; i < X - 1; i++, o++) {
    u[o] -= (p[o + 1] - p[o - 1]) * 0.5;
    v[o] -= (p[o + X] - p[o - X]) * 0.5;
    w[o] -= (p[o + XY] - p[o - XY]) * 0.5;
  }
  if (loop) for (let k = 0; k < 2; k++) for (let o = k * XY; o < (k + 1) * XY; o++) w[o] = Math.max(0, w[o]);
  else {
    // The box goes up with the ball.
    let up = 0, all = 1e-6, high = 0;
    for (let k = 0, o = 0; k < Z; k++) for (let q = 0; q < XY; q++, o++) {
      const m = soot[o] + heat[o];
      up += w[o] * m;
      high += k * m;
      all += m;
    }
    const shift = up / all + (high / all - Z * 0.49) * 0.1;
    for (let o = 0; o < ALL; o++) w[o] -= shift;
  }
  for (const [name, sharp] of [['heat', 1], ['fuel', 1], ['soot', 1]]) {
    const a = name === 'heat' ? heat : name === 'fuel' ? fuel : soot;
    carry(a, t2, sharp);
    if (name === 'heat') [heat, t2] = [t2, heat];
    else if (name === 'fuel') [fuel, t2] = [t2, fuel];
    else [soot, t2] = [t2, soot];
  }
  const a = field(), b = field(), c = field();
  carry(u, a); carry(v, b); carry(w, c);
  [u, v, w] = [a, b, c];
  // Nothing touches the sides of the box.
  const edge = Math.max(3, N * 0.07);
  for (let k = 0, o = 0; k < Z; k++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++, o++) {
    const d = Math.min(i, X - 1 - i, j, Y - 1 - j, Z - 1 - k, loop ? 99 : k);
    if (d >= edge) continue;
    const f = 1 - 0.3 * (1 - d / edge);
    heat[o] *= f; soot[o] *= f; fuel[o] *= f;
  }
}

// ---------- The picture ----------
const light = field();
function draw(n0) {
  // From above and a little to the left and the front.
  const thick = 0.26 / H;
  light.fill(1, ALL - XY);
  for (let k = Z - 2; k >= 0; k--) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) {
    const o = i + j * X + k * XY;
    light[o] = sample(light, i - 0.45, j - 0.35, k + 1) * Math.exp(-soot[o] * thick);
  }
  const out = new Float32Array(SIZE * SIZE * 3), FINE = 0.5, KF = 0.62 / H, KS = (loop ? 0.1 : 0.32) / H;
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const i = ((x + 0.5) / SIZE) * X - 0.5, k = (1 - (y + 0.5) / SIZE) * Z - 0.5;
    let through = 1, h = 0, l = 0;
    for (let j = random() * FINE; j < Y && through > 0.01; j += FINE) {
      const T = sample(heat, i, j, k), S = sample(soot, i, j, k);
      if (T < 0.05 && S < 0.004) continue;
      const hot = step(0.16, 0.62, T), af = hot * KF * FINE, as = S * KS * FINE, a = 1 - Math.exp(-af - as), part = af / (af + as + 1e-6);
      h += through * a * part * clamp(0.18 + T * 0.86, 0, 1);
      l += through * a * (1 - part) * sample(light, i, j, k);
      through *= 1 - a;
    }
    const o = (y * SIZE + x) * 3, ex = Math.min(x, SIZE - 1 - x, y, loop ? 99 : SIZE - 1 - y) / (SIZE * 0.06), f = clamp(ex, 0, 1) * (loop ? step(0, 0.13, 1 - y / (SIZE - 1) - 0.04 * (1 + Math.sin(x * 0.23) * 0.5 + Math.sin(x * 0.61 + n0) * 0.5)) : 1);
    out[o] = h * f;
    out[o + 1] = (1 - through) * f;
    out[o + 2] = l * f;
  }
  return out;
}

const t0 = Date.now(), pictures = [];
if (loop) for (let s = 0; s < 60 * STEPS; s++) advance(s * DT);
else ball();
const count = loop ? FRAMES + OVERLAP : FRAMES;
for (let n = 0; n < count; n++) {
  // A ball changes fast at first and slowly later on.
  const steps = loop ? STEPS : Math.round(STEPS * (0.6 + 1.1 * (n / FRAMES)));
  for (let s = 0; s < steps; s++) advance((loop ? 60 : 0) + n + s * DT);
  pictures.push(draw(n * 0.4));
}
// The end runs into the beginning.
if (loop) for (let n = 0; n < OVERLAP; n++) {
  const k = smooth((n + 1) / (OVERLAP + 1)), a = pictures[n], b = pictures[FRAMES + n];
  for (let o = 0; o < a.length; o++) a[o] = b[o] + (a[o] - b[o]) * k;
}
const W = GRID * SIZE, planes = Buffer.alloc(W * W * 3), colour = Buffer.alloc(W * W * 3);
const RAMP = [[0, 0, 0, 0], [0.12, 0.3, 0.05, 0.02], [0.32, 0.8, 0.22, 0.03], [0.58, 1, 0.5, 0.08], [0.82, 1, 0.76, 0.26], [1, 1, 0.94, 0.66]];
const ramp = (h, c) => { let i = 1; while (i < RAMP.length - 1 && h > RAMP[i][0]) i++; const a = RAMP[i - 1], b = RAMP[i], t = clamp((h - a[0]) / (b[0] - a[0]), 0, 1); return a[c] + (b[c] - a[c]) * t; };
for (let n = 0; n < FRAMES; n++) for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
  const from = (y * SIZE + x) * 3, px = (n % GRID) * SIZE + x, py = Math.floor(n / GRID) * SIZE + y, [h, a, l] = pictures[n].subarray(from, from + 3);
  for (let c = 0; c < 3; c++) {
    planes[py * W + px + c * W * W] = Math.round(clamp([h, a, l][c], 0, 1) * 255);
    colour[(py * W + px) * 3 + c] = Math.round(clamp(ramp(h, c + 1) + l * 0.3 + (1 - a) * [0.5, 0.63, 0.8][c], 0, 1) * 255);
  }
}
const tmp = path.join(tmpdir(), `fire-${process.pid}.pnm`), save = (head, data, to, ...how) => {
  writeFileSync(tmp, Buffer.concat([Buffer.from(head), data]));
  execFileSync('cwebp', ['-quiet', ...how, tmp, '-o', to]);
  rmSync(tmp);
};
save(`P5\n${W} ${W * 3}\n255\n`, planes, path.join(OUT, `${scene}.webp`), '-q', '82', '-m', '6');
if (PREVIEW) save(`P6\n${W} ${W}\n255\n`, colour, path.join(PREVIEW, `${scene}.webp`), '-q', '85');
console.log(`${scene}: ${((Date.now() - t0) / 1000).toFixed(0)} s`);
