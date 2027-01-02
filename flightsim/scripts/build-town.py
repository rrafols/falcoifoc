#!/usr/bin/env python3
"""Buildings and trees of a town that has no 3D city from the ICGC: public/towns/<place>.bin, read by src/town.ts, and <place>-trees.bin, by
src/trees.ts.

  python3 scripts/build-town.py vilanova <folder> [--download]

<folder> has the land registry's files, *.building.gml and *.buildingpart.gml, from the zip of each municipality (for Vilanova, 08308
and 08231, Sant Pere de Ribes, whose Roquetes adjoins it) in
https://www.catastro.hacienda.gob.es/INSPIRE/buildings/08/ES.SDGC.bu.atom_08.xml
and the ICGC's LiDAR (territorial v3r1, 300 MB per km²), which --download fetches. Needs NumPy and PDAL. The heights that are taken from
each LiDAR tile stay in <folder>, and the tile isn't needed again.

Outlines and floors are the land registry's; the roofs, planes fitted to the LiDAR, as in falco-i-foc/web/scripts/build-towns.py.

The file is int16. For each square km: [E, N (km), buildings], and for each of those [corners, planes, style, seed, ground dm], its
planes [a, b (thousandths), c (dm above the ground, at the first corner)], where the roof is the lowest of them, and its corners
[x, y (in 5 cm, from the corner of the km), 1 if nothing stands against the wall that begins there].

Trees are the tops of what the LiDAR has as plants (classes 4 and 5), as in falco-i-foc/web/scripts/build-trees.py; their kinds are a guess.
Their file, gzip: int32 squares; for each, int32 E, N (km) and trees; then, over all trees, uint16 x, uint16 y (1/50 m), uint8 height (0.2 m),
uint8 radius of the crown (0.1 m), uint8 kind.
"""
import glob, gzip, json, math, os, re, subprocess, sys, urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import numpy as np

# Squares of 1 km, by their south-west corner (UTM 31N, km): first and last easting of each row.
PLACES = {'vilanova': {4562: (389, 391), 4563: (389, 394), 4564: (389, 395), 4565: (389, 395), 4566: (389, 393)}}
HOME, OLD, SHED = 0, 1, 2
PLANE, AIRY, ROUND, PALM, PINE, FIR = range(6)
# What is taken from the LiDAR: classes, cell and radius (m), and which of the points in it.
RASTERS = {'top': ((6, 6), 0.5, 0.4, 'max'), 'gnd': ((2, 2), 2, 2, 'mean'), 'veg': ((4, 5), 0.5, 0.4, 'max')}
MARGIN = 60  # m round each square, for buildings on its edge


class Grid:
    """A raster, rows from the north: value at a place, nan where there is none."""
    def __init__(self, x0, y1, step, data): self.x0, self.y1, self.step, self.data = x0, y1, step, data

    def at(self, x, y):
        i = np.floor((self.y1 - np.asarray(y)) / self.step).astype(int); j = np.floor((np.asarray(x) - self.x0) / self.step).astype(int)
        ok = (i >= 0) & (j >= 0) & (i < self.data.shape[0]) & (j < self.data.shape[1])
        return np.where(ok, self.data[np.clip(i, 0, self.data.shape[0] - 1), np.clip(j, 0, self.data.shape[1] - 1)], np.nan)


def measure(folder, e, n, download):
    """Highest point of the buildings and of the plants, every 0.5 m, and the ground, every 2 m."""
    out = f'{folder}/{e}{n % 1000}'; missing = {k: v for k, v in RASTERS.items() if not os.path.exists(f'{out}_{k}.npy')}
    if not missing: return
    name = f'lidar-territorial-v3r1-full1km{e}{n % 1000:03d}-2021-2023.laz'; laz = f'{folder}/{name}'
    if not os.path.exists(laz):
        if not download: sys.exit(f'{name} is missing: --download fetches it')
        urllib.request.urlretrieve(f'https://datacloud.icgc.cat/datacloud/lidar-territorial/laz_unzip/full10km{e // 10}{n // 10 % 100:02d}/{name}', laz + '.part')
        os.rename(laz + '.part', laz)
    W, S = e * 1000, n * 1000; writers = []
    for kind, ((low, high), step, radius, what) in missing.items():
        writers.append({'type': 'writers.gdal', 'filename': f'{out}_{kind}.raw', 'gdaldriver': 'ENVI', 'where': f'Classification >= {low} && Classification <= {high}', 'resolution': step, 'radius': radius,
                        'output_type': what, 'bounds': f'([{W},{W + 1000 - step / 2}],[{S},{S + 1000 - step / 2}])', 'nodata': -99, 'data_type': 'float'})
    subprocess.run(['pdal', 'pipeline', '--stdin'], input=json.dumps([laz, *writers]), text=True, check=True)
    for kind, (_, step, _, _) in missing.items():
        k = round(1000 / step); a = np.fromfile(f'{out}_{kind}.raw', np.float32); m = round(len(a) ** 0.5)
        a = a.reshape(m, m)[-k:, :k]; np.save(f'{out}_{kind}.npy', np.where(a < -50, np.nan, a).astype(np.float32))


def around(folder, kind, step, e, n):
    """The raster of a square and the edge of those next to it."""
    k, m = round(1000 / step), round(MARGIN / step); big = np.full((3 * k, 3 * k), np.nan, np.float32)
    for i in range(3):
        for j in range(3):
            f = f'{folder}/{e - 1 + j}{(n + 1 - i) % 1000}_{kind}.npy'
            if os.path.exists(f): big[i * k:(i + 1) * k, j * k:(j + 1) * k] = np.load(f)
    return Grid(e * 1000 - MARGIN, n * 1000 + 1000 + MARGIN, step, big[k - m:2 * k + m, k - m:2 * k + m])


def inside(poly, x, y):
    r = np.zeros(np.shape(x), bool)
    for (x1, y1), (x2, y2) in zip(poly, np.roll(poly, -1, 0)):
        if y1 != y2: r ^= ((y1 > y) != (y2 > y)) & (x < (x2 - x1) * (y - y1) / (y2 - y1) + x1)
    return r


def area(p):
    x, y = p[:, 0], p[:, 1]
    return 0.5 * np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y)


def tidy(p, least=0.4):
    """Counter-clockwise, without corners that nobody would see from an aircraft."""
    if np.allclose(p[0], p[-1]): p = p[:-1]
    if area(p) < 0: p = p[::-1]
    while len(p) > 4:
        a, b = np.roll(p, 1, 0), np.roll(p, -1, 0); d = b - a
        off = np.abs((p - a)[:, 0] * d[:, 1] - (p - a)[:, 1] * d[:, 0]) / np.maximum(np.hypot(*d.T), 1e-6); k = int(np.argmin(off))
        if off[k] > least: break
        p = np.delete(p, k, 0)
    return p


def fit(p, top, step):
    """Planes (a, b, c at the first corner) whose lowest is nearest to the measured roof, and its usual height; None if there is no roof."""
    lo, hi = p.min(0), p.max(0)
    X, Y = np.meshgrid(np.arange(lo[0] + step / 2, hi[0], step), np.arange(lo[1] + step / 2, hi[1], step)); ok = inside(p, X, Y); x, y = X[ok], Y[ok]
    if len(x) < 8: return None
    z = top.at(x, y); seen = ~np.isnan(z)
    if seen.sum() < max(8, 0.35 * len(x)): return None
    x, y, z = x[seen] - p[0][0], y[seen] - p[0][1], z[seen]
    # Chimneys, dishes and stairwells aside, and what is seen of the yard.
    keep = np.abs(z - np.median(z)) < 3.5; x, y, z = x[keep], y[keep], z[keep]
    if len(z) < 8: return None
    flat = float(np.median(z)); best = np.mean(np.abs(z - flat)) * 0.72, [(0, 0, flat)]
    d = np.roll(p, -1, 0) - p; k = int(np.argmax(np.hypot(*d.T))); main = math.atan2(d[k][1], d[k][0])
    for th in (main, main + math.pi / 2):
        nx, ny = -math.sin(th), math.cos(th); u = x * nx + y * ny; a, b = np.percentile(u, [2, 98])
        if b - a < 2: continue
        for kind, c in [('shed', a), ('shed', b)] + [('gable', a + (b - a) * f) for f in (0.35, 0.42, 0.5, 0.58, 0.65)]:
            v = np.abs(u - c); mv, mz = v.mean(), z.mean(); s = -np.sum((v - mv) * (z - mz)) / max(np.sum((v - mv) ** 2), 1e-6); r = mz + s * mv
            if not 0.1 < s < 1.6: continue
            err = float(np.mean(np.minimum(np.abs(z - r + s * v), 2)))
            if err < best[0] - 0.03:
                planes = [(-s * nx, -s * ny, r + s * c), (s * nx, s * ny, r - s * c)]
                best = err, planes if kind == 'gable' else [planes[0] if c == a else planes[1]]
    return best[1], flat


def features(path, tag):
    with open(path, encoding='utf-8', errors='replace') as f: text = f.read()
    return re.findall(rf'<bu-ext2d:{tag} .*?</bu-ext2d:{tag}>', text, re.S)


def read(folder, squares):
    """Parts of buildings above the ground, by the square where their middle is."""
    known, parts = {}, {s: [] for s in squares}
    for f in glob.glob(f'{folder}/**/*.building.gml', recursive=True):
        for m in features(f, 'Building'):
            k = re.search(r'gml:id="ES\.SDGC\.BU\.(\w+)"', m); y = re.search(r'dateOfConstruction>.*?beginning>(\d+)', m, re.S); u = re.search(r'currentUse>([^<]+)<', m)
            if k: known[k[1]] = (int(y[1]) if y else 9999, u[1].strip() if u else '')
    for f in glob.glob(f'{folder}/**/*.buildingpart.gml', recursive=True):
        for m in features(f, 'BuildingPart'):
            k = re.search(r'gml:id="ES\.SDGC\.BU\.(\w+?)_part(\d+)"', m); n = re.search(r'numberOfFloorsAboveGround>(\d+)<', m); line = re.search(r'<gml:posList[^>]*>([^<]+)<', m)
            if not (k and n and line and int(n[1]) > 0): continue
            p = tidy(np.array(line[1].split(), float).reshape(-1, 2)); c = p.mean(0); square = int(c[0] // 1000), int(c[1] // 1000)
            if square in parts and 3 <= len(p) <= 200: parts[square].append((p, int(n[1]), *known.get(k[1], (9999, '')), int(k[1][:7], 36) % 30000))
    return parts


def build(job):
    folder, (e, n), parts = job; top, gnd = around(folder, 'top', 0.5, e, n), around(folder, 'gnd', 2, e, n); done, gone = [], 0
    side = 1000 + 2 * MARGIN; W, N = e * 1000 - MARGIN, n * 1000 + 1000 + MARGIN; M = np.zeros((side, side), np.float32)
    for p, floors, built, use, seed in parts:
        size = area(p)
        if size < (9 if floors > 1 else 16): continue
        g = np.append(gnd.at(p[:, 0], p[:, 1]), gnd.at(*p.mean(0)))
        if np.isnan(g).all(): g = gnd.at(*(p.mean(0)[:, None] + np.mgrid[-20:21:4, -20:21:4].reshape(2, -1)))
        if np.isnan(g).all(): continue
        g = float(np.nanmedian(g)); got = fit(p, top, 0.5 if size < 900 else 1.5); tall = 3.0 * floors + 0.5; planes = [(0, 0, g + tall)]
        # Yards and car parks are parts of one floor too, without a roof over them; others are gone, or not there yet.
        if got and 2.0 < got[1] - g < 4.6 * floors + 9: planes, tall = got[0], got[1] - g
        elif size > 40: gone += 1; continue
        # A slope that would come down to the ground at a corner: flat, then.
        if min(min(a * x + b * y + h for a, b, h in planes) for x, y in p - p[0]) < g + 1.8: planes = [(0, 0, g + tall)]
        style = SHED if use in ('3_industrial', '2_agriculture') else OLD if 0 < built < 1940 else HOME
        done.append((p, planes, g, tall, seed, style))
        j0, j1 = int(p[:, 0].min() - W), int(p[:, 0].max() - W) + 1; i0, i1 = int(N - p[:, 1].max()), int(N - p[:, 1].min()) + 1
        J, I = np.meshgrid(np.arange(max(j0, 0), min(j1 + 1, side)), np.arange(max(i0, 0), min(i1 + 1, side))); ins = inside(p, W + 0.5 + J, N - 0.5 - I); M[I[ins], J[ins]] = np.maximum(M[I[ins], J[ins]], tall)
    H, out, count = Grid(W, N, 1, M), [], 0
    for p, planes, g, tall, seed, style in done:
        d = np.roll(p, -1, 0) - p; out_ = np.stack([d[:, 1], -d[:, 0]], 1) / np.maximum(np.hypot(*d.T), 1e-6)[:, None]; mid = p + d / 2 + out_ * 1.6
        free = ~(H.at(mid[:, 0], mid[:, 1]) >= tall - 1.5); q = np.round((p - [e * 1000, n * 1000]) * 20).astype(int)
        if np.abs(q).max() > 32760: continue
        count += 1; out += [len(p), len(planes), style, seed, round(g * 10)]
        for a, b, c in planes: out += [round(a * 1000), round(b * 1000), round((c - g) * 10)]
        for (x, y), f in zip(q, free): out += [x, y, int(f)]
    return [e, n, count, *out] if count else [], count, gone, [q[3] for q in done], sum(len(q[1]) > 1 or abs(q[1][0][0]) + abs(q[1][0][1]) > 0 for q in done)


def spread(a, r):
    """True within r cells of a true one."""
    out = a.copy(); n = int(r)
    for i in range(-n, n + 1):
        for j in range(-n, n + 1):
            if i * i + j * j <= r * r: out |= np.roll(a, (i, j), (0, 1))
    return out


def fill(a):
    """No gaps: each takes the mean of its neighbours."""
    for _ in range(600):
        gap = np.isnan(a)
        if not gap.any() or gap.all(): break
        q = np.pad(a, 1, constant_values=np.nan); near = np.stack([q[:-2, 1:-1], q[2:, 1:-1], q[1:-1, :-2], q[1:-1, 2:]]); ok = ~np.isnan(near)
        a = np.where(gap & ok.any(0), np.where(ok, near, 0).sum(0) / np.maximum(ok.sum(0), 1), a)
    return np.nan_to_num(a)


def highest(a, r):
    """Of those within r cells, in a square."""
    for axis in (0, 1): a = np.max([np.roll(a, k, axis) for k in range(-r, r + 1)], 0)
    return a


def plant(job):
    """The trees of a square: x, y (from its corner), height, radius of the crown (m), kind."""
    folder, (e, n) = job; veg, top, gnd = (around(folder, k, s, e, n).data[::-1] for k, s in (('veg', 0.5), ('top', 0.5), ('gnd', 2)))  # rows from the south
    land = fill(gnd); fine = np.kron(land, np.ones((4, 4), np.float32)); side = len(veg) // 2
    high = np.nan_to_num(veg - fine); high[(high > 45) | (high < 0)] = 0
    high[spread(np.nan_to_num(top - fine) > 3.5, 2)] = 0  # not the plants of roofs and balconies
    high[np.kron(~spread(~np.isnan(gnd), 2) & (land < 2.6), np.ones((4, 4), bool))] = 0  # nor the masts in the harbour, over water
    a = high.reshape(side, 2, side, 2).max((1, 3)); q = np.pad(a, 1, mode='edge')
    soft = sum(q[1 + i:side + 1 + i, 1 + j:side + 1 + j] * (2 - abs(i)) * (2 - abs(j)) for i in (-1, 0, 1) for j in (-1, 0, 1)) / 16
    peak = (soft > 2.6) & np.where(soft > 11, soft >= highest(soft, 4), np.where(soft > 6, soft >= highest(soft, 3), soft >= highest(soft, 2)))
    i, j = np.nonzero(peak); taken, T = np.zeros(a.shape, bool), []
    for k in np.argsort(-soft[i, j], kind='stable'):
        y, x = i[k], j[k]
        if taken[y, x]: continue
        r = int(round(1.9 + 0.17 * min(soft[y, x], 18))); taken[max(0, y - r):y + r + 1, max(0, x - r):x + r + 1] = True; T.append((x + 0.5, y + 0.5, a[y, x]))
    # Whose crown each half metre is: that of the nearest top.
    c = (np.arange(2 * side) + 0.5) / 2; near, whose = np.full(high.shape, 99.0), np.full(high.shape, -1); box = []
    for k, (x, y, h) in enumerate(T):
        R = int(min(4 + h * 0.45, 13)); at = slice(max(0, int(2 * y) - R), int(2 * y) + R + 1), slice(max(0, int(2 * x) - R), int(2 * x) + R + 1); box.append(at)
        d = np.hypot(c[at[1]] - x, c[at[0]][:, None] - y); m = (d < near[at]) & (d < R / 2); near[at][m] = d[m]; whose[at][m] = k
    out = []
    for k, (x, y, _) in enumerate(T):
        x0, y0 = x - MARGIN, y - MARGIN
        if not (0 <= x0 < 1000 and 0 <= y0 < 1000): continue
        mine = high[box[k]][(whose[box[k]] == k) & (high[box[k]] > 2)]
        if len(mine) < 6: continue
        h = min(float(np.percentile(mine, 96)) + 0.2, 38); r = float(np.clip((len(mine) / 4 / np.pi) ** 0.5 * 1.12, 0.9, 8.5)); low = land[int(y / 2), int(x / 2)]
        # A guess at the kinds, by the place and the height: tall thin ones by the sea are palms.
        luck = abs(math.sin((e * 1000 + x0) * 12.9898 + (n * 1000 + y0) * 78.233)) * 43758.5453 % 1
        if h > 3.3 * r and h > 4.5 and low < 8: kind, r = PALM, min(max(r, 1.6), 3)
        elif h > 11: kind = PLANE if luck < 0.5 else PINE
        else: kind = PINE if luck < 0.45 else AIRY if h > 7 else ROUND
        out.append((x0, y0, h, r, kind))
    return e, n, np.array(out).reshape(-1, 5)


if __name__ == '__main__':
    place, folder = sys.argv[1:3]; squares = [(e, n) for n, (a, b) in PLACES[place].items() for e in range(a, b + 1)]
    with ThreadPoolExecutor(4) as pool: list(pool.map(lambda s: measure(folder, *s, '--download' in sys.argv), squares))
    parts = read(folder, squares)
    with ProcessPoolExecutor() as pool: made = list(pool.map(build, [(folder, s, parts[s]) for s in squares]))
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'towns', f'{place}.bin'); os.makedirs(os.path.dirname(path), exist_ok=True)
    np.array([v for m in made for v in m[0]], np.int16).tofile(path); tall = np.concatenate([m[3] for m in made])
    print(sum(m[1] for m in made), 'of', sum(map(len, parts.values())), 'parts;', sum(m[2] for m in made), 'without a roof there;', sum(m[4] for m in made), 'sloping; heights', np.percentile(tall, [5, 50, 95, 100]).round(1), f'{os.path.getsize(path) / 1e6:.1f} MB')

    with ProcessPoolExecutor(6) as pool: woods = [w for w in pool.map(plant, [(folder, s) for s in squares]) if len(w[2])]
    T = np.concatenate([w[2] for w in woods]); out = np.array([len(woods)] + [v for e, n, t in woods for v in (e, n, len(t))], '<i4').tobytes()
    for k, by, t in ((0, 50, '<u2'), (1, 50, '<u2'), (2, 5, 'u1'), (3, 10, 'u1'), (4, 1, 'u1')): out += np.minimum((T[:, k] * by).round(), 255 if t == 'u1' else 65535).astype(t).tobytes()
    path = path.replace('.bin', '-trees.bin')
    with open(path, 'wb') as f: f.write(gzip.compress(out, 9, mtime=0))
    print(len(T), 'trees;', *(f'{k} {(T[:, 4] == i).sum()}' for i, k in enumerate(('plane', 'airy', 'round', 'palm', 'pine', 'fir'))), '; heights', np.percentile(T[:, 2], [5, 50, 95, 100]).round(1), 'radii', np.percentile(T[:, 3], [5, 50, 95]).round(1), f'{os.path.getsize(path) / 1e6:.1f} MB')
