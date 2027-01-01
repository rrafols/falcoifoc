#!/usr/bin/env python3
"""The outer walls of the buildings of Barcelona, for src/facades.ts: public/facades/barcelona.bin.

  python3 scripts/cadastre.py <building.gml> <buildingpart.gml> <barcelona.npz>
  python3 scripts/build-facades.py <barcelona.npz> <heights dir>
  node scripts/facade-colours.mjs <colours.rgb> <profile folder>
  python3 scripts/build-facades.py colours <colours.rgb>

Only some square kilometres again, the others as they are: put just those in <heights dir>, add `only` to the second and the names of the squares
(430582,431582) to the third.

Outlines, years and uses: the Spanish cadastre. Heights and ground: the ICGC's LiDAR, by build-trees.sh. Colours (RGB
of each wall, in the order of the file, from the photos of the 3D city) are put in last; what was not seen has the colour of the rest of its building.

File (gzip): E and N of the corner, and how many (3 × int32); then of all the walls, one after the other: x and y where it begins (uint16, 0.25 m),
to where it ends (2 × int16, cm), ground at its beginning and its end (int16, dm above the sea), the roof (int16, dm above the sea), the building (uint16), its kind (uint8, KINDS) and colour (3 × uint8).
Seen from outside, a wall runs from left to right. In order of squares of 100 m."""
import gzip, os, sys
from multiprocessing import Pool
import numpy as np

OLD, MIDDLE, MODERN, WORKS, OFFICE = range(5)
CORNER = (419000, 4573000)
# Known by their fronts: left as the photos have them (latitude, longitude, radius in m).
KNOWN = [(41.40363, 2.17436, 75), (41.39164, 2.16490, 32), (41.39530, 2.16190, 32), (41.38398, 2.17620, 60), (41.38756, 2.17530, 32), (41.40337, 2.18954, 40), (41.36840, 2.19010, 90),
         (41.38370, 2.18200, 45), (41.38240, 2.17380, 32), (41.41200, 2.17440, 170), (41.40350, 2.15070, 20), (41.39830, 2.16660, 30), (41.38270, 2.17700, 50), (41.38430, 2.18530, 80),
         (41.37600, 2.14930, 90), (41.36840, 2.15360, 130), (41.38090, 2.12280, 170), (41.38640, 2.17910, 45), (41.38680, 2.19610, 50), (41.41040, 2.22100, 100), (41.37140, 2.14960, 90),
         (41.38170, 2.17150, 60), (41.38010, 2.17330, 40), (41.37880, 2.17460, 22), (41.41360, 2.15290, 60), (41.42240, 2.11870, 60), (41.36370, 2.16620, 150)]
M = 24  # margin of the squares (m)
here = os.path.dirname(os.path.abspath(__file__))


def simpler(p, off):
    if len(p) < 3: return p
    d = p[-1] - p[0]; long = np.hypot(*d)
    far = np.hypot(*(p - p[0]).T) if long < 0.05 else np.abs(d[0] * (p[:, 1] - p[0, 1]) - d[1] * (p[:, 0] - p[0, 0])) / long
    k = int(np.argmax(far))
    return p[[0, -1]] if far[k] <= off else np.vstack([simpler(p[:k + 1], off)[:-1], simpler(p[k:], off)])


def raster(folder, tile, what, size, step):
    f = f'{folder}/{tile}_{what}.raw'
    if not os.path.exists(f): return None
    a = np.fromfile(f, '<f4'); n = int(round(len(a) ** 0.5)); return a.reshape(n, n)[-size:, :size][::-1]


def window(folder, e, n, what, step):
    """Heights of a square and what is round it; row 0 is the south."""
    size, m = int(1000 / step), int(M / step); out = np.full((size + 2 * m,) * 2, np.nan, np.float32)
    for i in (-1, 0, 1):
        for j in (-1, 0, 1):
            a = raster(folder, f'{e + i}{n + j - 4000}', what, size, step)
            if a is None: continue
            x0, y0 = m + i * size, m + j * size; X0, Y0, X1, Y1 = max(x0, 0), max(y0, 0), min(x0 + size, len(out)), min(y0 + size, len(out))
            out[Y0:Y1, X0:X1] = a[Y0 - y0:Y1 - y0, X0 - x0:X1 - x0]
    out[out < -50] = np.nan
    return out


def paint(path, colours):
    """Puts the colours in the file."""
    raw = bytearray(gzip.decompress(open(path, 'rb').read())); n = int(np.frombuffer(raw, '<i4', 3)[2]); c = np.fromfile(colours, np.uint8).reshape(-1, 3).astype(float); assert len(c) == n
    way = np.frombuffer(bytes(raw), '<i2', 2 * n, 12 + 4 * n).reshape(2, n).astype(float); b = np.frombuffer(bytes(raw), '<u2', n, 12 + 14 * n).astype(int); seen = c.sum(1) > 0
    was = np.frombuffer(bytes(raw), np.uint8, 3 * n, 12 + 17 * n).reshape(3, n).T
    long = np.hypot(*way) * seen; weight = np.bincount(b, long, 65536); mean = np.stack([np.bincount(b, long * c[:, k], 65536) for k in range(3)], 1) / np.maximum(weight, 1e-9)[:, None]
    # One building, one paint, but for what the sun does to each side.
    mixed = np.where((weight > 0)[b][:, None], mean[b], c); c = np.where(seen[:, None], 0.6 * c + 0.4 * mixed, np.where(was.any(1)[:, None], was, mixed)).round().astype(np.uint8)
    raw[12 + 17 * n:12 + 20 * n] = c.T.tobytes(); open(path, 'wb').write(gzip.compress(bytes(raw), 9, mtime=0))
    print(n, 'walls,', f'{seen.mean():.0%} seen, {(c.sum(1) > 0).mean():.0%} with a colour;', os.path.getsize(path), 'bytes')


def fill(a):
    a = a.copy()
    while np.isnan(a).any() and not np.isnan(a).all():
        q = np.pad(a, 1, constant_values=np.nan); near = np.stack([q[:-2, 1:-1], q[2:, 1:-1], q[1:-1, :-2], q[1:-1, 2:]])
        ok = ~np.isnan(near); mean = np.where(ok, near, 0).sum(0) / np.maximum(ok.sum(0), 1)
        a = np.where(np.isnan(a) & ok.any(0), mean, a)
        if not (np.isnan(a) & ok.any(0)).any() and not ok.any(): break
    return a


def utm(lat, lon):
    a, f, k = 6378137, 1 / 298.257222101, 0.9996
    e = f * (2 - f); p = np.radians(lat); l = np.radians(lon - 3)
    n = a / np.sqrt(1 - e * np.sin(p) ** 2); t = np.tan(p) ** 2; q = e / (1 - e); C = q * np.cos(p) ** 2; A = l * np.cos(p)
    M = a * ((1 - e / 4 - 3 * e * e / 64 - 5 * e ** 3 / 256) * p - (3 * e / 8 + 3 * e * e / 32 + 45 * e ** 3 / 1024) * np.sin(2 * p) + (15 * e * e / 256 + 45 * e ** 3 / 1024) * np.sin(4 * p) - 35 * e ** 3 / 3072 * np.sin(6 * p))
    return 500000 + k * n * (A + (1 - t + C) * A ** 3 / 6), k * (M + n * np.tan(p) * (A * A / 2 + (5 - t + 9 * C + 4 * C * C) * A ** 4 / 24))


KEEP = [(*utm(a, b), r) for a, b, r in KNOWN]


def square(job):
    e, n, folder, rings = job
    top, gnd = window(folder, e, n, 'top', 0.5), window(folder, e, n, 'gnd', 2)
    if np.isnan(gnd).all(): return []
    gnd = fill(gnd); x0, y0 = e * 1000 - M, n * 1000 - M; size = len(top)
    full = np.zeros((size, size), bool)
    for xy, *_ in rings:  # even-odd, so that holes come out
        p = (xy - [x0, y0]) * 2 - 0.5; a, b = np.maximum(np.floor(p.min(0)).astype(int), 0), np.minimum(np.ceil(p.max(0)).astype(int) + 1, size)
        if (b <= a).any(): continue
        Y, X = np.mgrid[a[1]:b[1], a[0]:b[0]]; r = np.zeros(X.shape, bool)
        for (x1, y1), (x2, y2) in zip(p[:-1], p[1:]):
            if y1 != y2:
                k0, k1 = max(int(np.ceil(min(y1, y2))) - a[1], 0), min(int(np.ceil(max(y1, y2))) - a[1], r.shape[0])
                if k1 > k0: r[k0:k1] ^= X[k0:k1] < ((x2 - x1) * (Y[k0:k1] - y1) / (y2 - y1) + x1)
        full[a[1]:b[1], a[0]:b[0]] ^= r
    at = lambda g, p, step: g[np.clip(((p[..., 1] - y0) / step).astype(int), 0, len(g) - 1), np.clip(((p[..., 0] - x0) / step).astype(int), 0, len(g) - 1)]
    out = []
    for xy, b, year, use, floors, _ in rings:
        if use == 5 and year < 1945 and floors < 5: continue  # churches and palaces: better as they are
        m = (xy.min(0) + xy.max(0)) / 2
        if any((m[0] - x) ** 2 + (m[1] - y) ** 2 < r * r for x, y, r in KEEP): continue
        far = int(np.argmax(np.hypot(*(xy - xy[0]).T))); q = np.vstack([simpler(xy[:far + 1], 0.22)[:-1], simpler(xy[far:], 0.22)])
        kind = WORKS if use in (1, 2) else OFFICE if use in (3, 5) and year >= 1945 else OLD if year < 1945 else MIDDLE if year < 1978 else MODERN
        for p0, p1 in zip(q[:-1], q[1:]):
            d = p1 - p0; long = np.hypot(*d)
            if long < 1.4: continue
            d = d / long; o = np.array([d[1], -d[0]]); k = max(int(long / 0.5), 2); t = (np.arange(k) + 0.5) * long / k
            line = p0 + t[:, None] * d; free = ~at(full, line + o * 1.1, 0.5) & ~at(full, line + o * 2.6, 0.5)
            edges = np.flatnonzero(np.diff(np.concatenate([[0], free.astype(int), [0]]))).reshape(-1, 2)
            for i, j in edges:
                a, c = (0 if i == 0 else t[i] - long / k / 2), (long if j == k else t[j - 1] + long / k / 2)
                if c - a < 1.4: continue
                # The square that has its middle has it.
                mid = p0 + d * (a + c) / 2
                if int(mid[0] // 1000) != e or int(mid[1] // 1000) != n: continue
                inner = np.concatenate([at(top, line[i:j] - o * w, 0.5) for w in (0.8, 1.3, 1.8, 2.4)]); inner = inner[~np.isnan(inner)]
                if len(inner) < 3: continue
                g = float(np.median(np.concatenate([at(gnd, line[i:j] + o * w, 2) for w in (2.5, 5)]))); h = float(np.percentile(inner, 55)) - g
                if h < 2.6 or h > 170: continue
                w0, w1 = p0 + d * a, p0 + d * c; feet = [float(np.median([at(gnd, w + o * v, 2) for v in (2.5, 5)])) for w in (w0, w1)]
                # No steeper than a street, and never far from the rest of it.
                feet = [min(max(q, g - 0.13 * (c - a)), g + 0.13 * (c - a)) for q in feet]
                out.append((*w0, *(w1 - w0), g, h, b & 65535, kind, year, *feet))
    return out


TYPES = ['<u2', '<u2', '<i2', '<i2', '<i2', '<i2', '<i2', '<u2', 'u1', 'u1', 'u1', 'u1']


def others(path, squares):
    """The walls of the file there is that are not in these squares."""
    raw = gzip.decompress(open(path, 'rb').read()); n = int(np.frombuffer(raw, '<i4', 3)[2]); o, cols = 12, []
    for t in TYPES: cols.append(np.frombuffer(raw, t, n, o)); o += n * np.dtype(t).itemsize
    x, y = (CORNER[k] + cols[k] / 4 + cols[k + 2] / 200 for k in (0, 1)); keep = ~np.isin((x // 1000) * 10000 + y // 1000, [e * 10000 + k for e, k in squares])
    return [c[keep] for c in cols]


if __name__ == '__main__':
    if sys.argv[1] == 'colours': sys.exit(paint(os.path.join(here, '../public/facades/barcelona.bin'), sys.argv[2]))
    z = np.load(sys.argv[1]); at, xy, owner, year, use, floors, hole = (z[k] for k in ('at', 'xy', 'owner', 'year', 'use', 'floors', 'hole')); folder = sys.argv[2]
    jobs = {}
    for r in range(len(owner)):
        p = xy[at[r]:at[r + 1]]; lo, hi = np.floor((p.min(0) - M) / 1000).astype(int), np.floor((p.max(0) + M) / 1000).astype(int); b = owner[r]
        for e in range(lo[0], hi[0] + 1):
            for n in range(lo[1], hi[1] + 1): jobs.setdefault((e, n), []).append((p, int(b), int(year[b]), int(use[b]), int(floors[b]), bool(hole[r])))
    only = sys.argv[3:] == ['only']; out = os.path.join(here, '../public/facades')
    if only: jobs = {(e, n): v for (e, n), v in jobs.items() if os.path.exists(f'{folder}/{e}{n - 4000}_gnd.raw')}
    with Pool(6) as pool: got = pool.map(square, [(e, n, folder, v) for (e, n), v in jobs.items()], chunksize=1)
    f = np.array([w for s in got for w in s]); n = len(f); colour = np.zeros((n, 3), np.uint8)
    cols = [np.round((f[:, 0] - CORNER[0]) * 4).astype('<u2'), np.round((f[:, 1] - CORNER[1]) * 4).astype('<u2'), np.clip(np.round(f[:, 2] * 100), -32767, 32767).astype('<i2'), np.clip(np.round(f[:, 3] * 100), -32767, 32767).astype('<i2'),
            np.round(f[:, 9] * 10).astype('<i2'), np.round(f[:, 10] * 10).astype('<i2'), np.round((f[:, 4] + f[:, 5]) * 10).astype('<i2'), f[:, 6].astype('<u2'), f[:, 7].astype('u1'), *colour.T]
    if only: cols = [np.concatenate([a, b]) for a, b in zip(others(f'{out}/barcelona.bin', list(jobs)), cols)]; print(n, 'new ones in', *jobs)
    X, Y = cols[0] / 4, cols[1] / 4; order = np.lexsort((X, X // 100, Y // 100)); cols = [np.ascontiguousarray(c[order]) for c in cols]; n = len(order)
    raw = np.array([*CORNER, n], '<i4').tobytes() + b''.join(c.astype(t).tobytes() for c, t in zip(cols, TYPES)); os.makedirs(out, exist_ok=True)
    with open(f'{out}/barcelona.bin', 'wb') as g: g.write(gzip.compress(raw, 9, mtime=0))
    long = np.hypot(f[:, 2], f[:, 3]); print(n, 'walls,', round(long.sum() / 1000), 'km; kinds', np.bincount(f[:, 7].astype(int)), '; height', np.percentile(f[:, 5], [5, 50, 95]).round(1), '; packed', os.path.getsize(f'{out}/barcelona.bin'))
