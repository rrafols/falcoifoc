#!/usr/bin/env python3
"""Buildings for places that have no 3D city: public/towns/<place>.bin, read by src/town.ts.

  python3 scripts/build-towns.py vilanova <cadastre dir> <heights dir>
  python3 scripts/build-towns.py vilanova-works <cadastre dir> -                 only the houses beside the works, added to the others
  python3 scripts/build-towns.py nuria - <heights dir>
  python3 scripts/build-towns.py hospitalet <hospitalet.npz> <heights dir> [covered.raw]   L'Hospitalet, seen from Barcelona's battles; the npz is
                                                                                by cadastre.py with `parts`, and covered.raw, by scripts/city-cover.mjs, says where the 3D city is
  python3 scripts/build-towns.py mallorca <cadastre dir> <heights dir>          the houses of 1956
  python3 scripts/build-towns.py mallorca-today <cadastre dir> <heights dir>    all of today's
  python3 scripts/build-towns.py guixols <cadastre dir> <heights dir>           Sant Feliu in 1938, with its town hall and monastery
  python3 scripts/build-towns.py costabrava <cadastre dir> <heights dir>        l'Estartit as it is today, and the Medes; heights by build-trees.sh

Mallorca has no LiDAR here: the ground is the one that the game shows (Mapterhorn, downloaded into <heights dir>), and the roofs go by
the number of floors. If <heights dir> has a top.tif, the highest point of the buildings (UTM 31N, 0.5 m, from the LAZ of the IGN,
class 6), they are fitted to it, and only what lies in it is made again: the cadastre of that part is enough, and the rest of the
houses stay as they are in the file.

Outlines: the Spanish cadastre (INSPIRE buildings, BU.BUILDING and BU.BUILDINGPART as GML; the older ones for a battle of 1938),
or the rectangles below. Roofs: planes fitted to heights from the ICGC's LiDAR (territorial v3r1), as made by PDAL and gdal_translate:
<tile>_top.raw, the highest point of class 6 (0.5 m), and <tile>_gnd.raw, the ground (1 m), float32 with -99 for nothing.

All numbers are int16: for each building [corners, planes, style, seed, ground dm, height dm], its planes [a, b (thousandths), c (dm at
the first corner)], where the roof is the lowest of them, and its corners [x, y (dm from the middle of the battle), 1 if a
window can be in the wall that begins there].
"""
import glob, gzip, json, math, os, re, subprocess, sys, urllib.request
import numpy as np

place, cadastre, heights = sys.argv[1:4]
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
HOUSE, SLATE, STONE, SHED, MODERN = 0, 3, 4, 5, 6
CENTRE = {'vilanova': (41.2170, 1.7262), 'nuria': (42.397, 2.153), 'mallorca': (39.558, 3.365), 'hospitalet': (41.3597, 2.1003), 'guixols': (41.777, 3.035), 'costabrava': (42.055, 3.205)}[place.split('-')[0]]


def utm(lat, lon):
    a, f, k = 6378137, 1 / 298.257222101, 0.9996
    e = f * (2 - f); p = math.radians(lat); l = math.radians(lon - 3)
    n = a / math.sqrt(1 - e * math.sin(p) ** 2); t = math.tan(p) ** 2; q = e / (1 - e); C = q * math.cos(p) ** 2; A = l * math.cos(p)
    M = a * ((1 - e / 4 - 3 * e * e / 64 - 5 * e ** 3 / 256) * p - (3 * e / 8 + 3 * e * e / 32 + 45 * e ** 3 / 1024) * math.sin(2 * p) + (15 * e * e / 256 + 45 * e ** 3 / 1024) * math.sin(4 * p) - 35 * e ** 3 / 3072 * math.sin(6 * p))
    return 500000 + k * n * (A + (1 - t + C) * A ** 3 / 6), k * (M + n * math.tan(p) * (A * A / 2 + (5 - t + 9 * C + 4 * C * C) * A ** 4 / 24))


X0, Y0 = utm(*CENTRE)
# Far from the middle of the battles it is seen in: from here instead (AT in src/town.ts).
if place == 'hospitalet': X0, Y0 = 425600, 4579100
# The coast of Mallorca is longer than such numbers reach: counted from here instead (SHIFT in src/town.ts).
if place.startswith('mallorca'): X0, Y0 = X0 - 400, Y0 + 300
if place == 'costabrava': X0 -= 1500


class Grid:
    """A raster: value at a place, nan where there is none."""
    def __init__(self, x0, y1, step, data):
        self.x0, self.y1, self.step, self.data = x0, y1, step, np.where(data < -50, np.nan, data)

    def at(self, x, y):
        i = np.floor((self.y1 - np.asarray(y)) / self.step).astype(int); j = np.floor((np.asarray(x) - self.x0) / self.step).astype(int)
        ok = (i >= 0) & (j >= 0) & (i < self.data.shape[0]) & (j < self.data.shape[1])
        return np.where(ok, self.data[np.clip(i, 0, self.data.shape[0] - 1), np.clip(j, 0, self.data.shape[1] - 1)], np.nan)


def inside(poly, x, y):
    r = np.zeros(np.shape(x), bool)
    for (x1, y1), (x2, y2) in zip(poly, np.roll(poly, -1, 0)):
        if y1 != y2: r ^= ((y1 > y) != (y2 > y)) & (x < (x2 - x1) * (y - y1) / (y2 - y1) + x1)
    return r


def area(p):
    x, y = p[:, 0], p[:, 1]
    return 0.5 * np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y)


def tidy(p):
    """Counter-clockwise, without points that change nothing."""
    p = np.asarray(p, float)
    if np.allclose(p[0], p[-1]): p = p[:-1]
    if area(p) < 0: p = p[::-1]
    while len(p) > 3:
        a, b = np.roll(p, 1, 0), np.roll(p, -1, 0); d = b - a
        off = np.abs((p - a)[:, 0] * d[:, 1] - (p - a)[:, 1] * d[:, 0]) / np.maximum(np.hypot(*d.T), 1e-6)
        k = int(np.argmin(off))
        if off[k] > 0.18: break
        p = np.delete(p, k, 0)
    return p


def fit(p, top, step, kinds=('flat', 'gable', 'shed'), turn=None):
    """Planes (a, b, c at the first corner) whose lowest is nearest to the measured roof; its height above sea level."""
    lo, hi = p.min(0), p.max(0)
    X, Y = np.meshgrid(np.arange(lo[0] + step / 2, hi[0], step), np.arange(lo[1] + step / 2, hi[1], step))
    ok = inside(p, X, Y); x, y = X[ok], Y[ok]
    if len(x) < 8: return None
    z = top.at(x, y); seen = ~np.isnan(z)
    if seen.sum() < max(8, 0.35 * len(x)): return None
    x, y, z = x[seen] - p[0][0], y[seen] - p[0][1], z[seen]
    # Chimneys, dishes and stairwells aside, and what is seen of the yard.
    m = np.median(z); keep = np.abs(z - m) < 3.5 if len(kinds) == 3 else z > np.percentile(z, 12)
    x, y, z = x[keep], y[keep], z[keep]
    flat = float(np.median(z)); best = (np.mean(np.abs(z - flat)) * (0.72 if len(kinds) == 3 else 1), [(0, 0, flat)]) if 'flat' in kinds else (1e9, None)
    d = np.roll(p, -1, 0) - p; k = int(np.argmax(np.hypot(*d.T))); main = math.atan2(d[k][1], d[k][0]) if turn is None else turn
    for th in (main, main + math.pi / 2):
        nx, ny = -math.sin(th), math.cos(th); u = x * nx + y * ny; w = x * math.cos(th) + y * math.sin(th)
        a, b = np.percentile(u, [2, 98]); a2, b2 = np.percentile(w, [2, 98])
        if b - a < 2: continue
        ways = []
        if 'shed' in kinds: ways.append(('shed', a)); ways.append(('shed', b))
        if 'gable' in kinds: ways += [('gable', a + (b - a) * f) for f in (0.35, 0.42, 0.5, 0.58, 0.65)]
        if 'hip' in kinds: ways += [('hip', (a + b) / 2)]
        for kind, c in ways:
            v = np.abs(u - c)
            if kind == 'hip':
                if b - a > b2 - a2: continue
                v = np.maximum(v, np.abs(w - (a2 + b2) / 2) - ((b2 - a2) - (b - a)) / 2)
            for _ in range(2):
                A = np.stack([np.ones_like(v), -v], 1); (r, s), *_ = np.linalg.lstsq(A, z, rcond=None)
                e = np.abs(z - r + s * v)
            if not 0.1 < s < 1.6: continue
            err = float(np.mean(np.minimum(e, 2)))
            if err < best[0] - 0.03:
                planes = [(-s * nx, -s * ny, r + s * c), (s * nx, s * ny, r - s * c)]
                if kind == 'shed': planes = [planes[0] if c == a else planes[1]]
                if kind == 'hip':
                    q = (a2 + b2) / 2; h = ((b2 - a2) - (b - a)) / 2; cx, cy = math.cos(th), math.sin(th)
                    planes += [(-s * cx, -s * cy, r + s * (q + h)), (s * cx, s * cy, r - s * (q - h))]
                best = (err, planes)
    return best[1], flat, best[0]


# The land of the places without LiDAR: a box in UTM (m), and the corners of the tiles that cover it.
if place.startswith('mallorca'): (W, E, S, N), NORTHWEST, SOUTHEAST = (527500, 535000, 4375500, 4382500), (39.60, 3.315), (39.525, 3.412)
if place == 'guixols': (W, E, S, N), NORTHWEST, SOUTHEAST = (499000, 505000, 4623500, 4627800), (41.803, 2.985), (41.762, 3.062)


def raster(name, tif, step):
    raw = f'{heights}/{name}-{place}.raw'
    subprocess.run(['gdalwarp', '-q', '-overwrite', '-t_srs', 'EPSG:25831', '-te', *map(str, (W, S, E, N)), '-tr', str(step), str(step), '-r', 'bilinear' if step > 0.5 else 'near', '-dstnodata', '-99', '-ot', 'Float32', '-of', 'ENVI', tif, raw], check=True)
    return Grid(W, N, step, np.fromfile(raw, np.float32).reshape(round((N - S) / step), round((E - W) / step)))

def ground():
    z, n = 15, 2 ** 15; tif = f'{heights}/gnd.tif'; R = 20037508.342789244
    tile = lambda lat, lon: (int((lon + 180) / 360 * n), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n))
    (x0, y0), (x1, y1) = tile(*NORTHWEST), tile(*SOUTHEAST)
    if not os.path.exists(tif):
        big = np.zeros(((y1 - y0 + 1) * 512, (x1 - x0 + 1) * 512), np.float32)
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                f = f'{heights}/{z}_{x}_{y}'
                if not os.path.exists(f + '.webp'):
                    try: data = urllib.request.urlopen(urllib.request.Request(f'https://tiles.mapterhorn.com/{z}/{x}/{y}.webp', headers={'User-Agent': 'town-bake/1.0'}), timeout=30).read()
                    except urllib.error.HTTPError as e:
                        if e.code == 404: continue
                        raise
                    open(f + '.webp', 'wb').write(data)
                subprocess.run(['gdal_translate', '-q', '-of', 'ENVI', '-co', 'INTERLEAVE=BSQ', f + '.webp', f + '.raw'], check=True)
                r, g, b = np.fromfile(f + '.raw', np.uint8)[:3 * 512 * 512].reshape(3, 512, 512).astype(np.float32)
                big[(y - y0) * 512:(y - y0 + 1) * 512, (x - x0) * 512:(x - x0 + 1) * 512] = np.maximum(r * 256 + g + b / 256 - 32768, 0)
        big.tofile(f'{heights}/merc.raw')
        open(f'{heights}/merc.hdr', 'w').write(f'ENVI\nsamples = {big.shape[1]}\nlines = {big.shape[0]}\nbands = 1\nheader offset = 0\nfile type = ENVI Standard\ndata type = 4\ninterleave = bsq\nbyte order = 0\n')
        side = 2 * R / n
        subprocess.run(['gdal_translate', '-q', '-a_srs', 'EPSG:3857', '-a_ullr', *map(str, (x0 * side - R, R - y0 * side, (x1 + 1) * side - R, R - (y1 + 1) * side)), f'{heights}/merc.raw', tif], check=True)
    return raster('gnd', tif, 1)


out, log = [], []


def put(p, planes, style, ground, flags, seed, tall):
    p = np.round((p - [X0, Y0]) * 10).astype(int)
    if np.abs(p).max() > 32760: return
    out.extend([len(p), len(planes), style, seed, round(ground * 10), round(tall * 10)])
    for a, b, c in planes: out.extend([round(a * 1000), round(b * 1000), round((c - ground) * 10)])
    for (x, y), f in zip(p, flags): out.extend([x, y, int(f)])


if place == 'vilanova-works':
    # The rows of houses between the works and the rambla, that the rest of the script leaves out with the works themselves.
    place, path = 'vilanova', f'{ROOT}/public/towns/vilanova.bin'
    a, k, around = np.fromfile(path, np.int16).tolist(), 0, []
    ROWS = np.array([(-22, 2), (12, 7), (50, -80), (-2, -80)])  # m from the middle
    while k < len(a):
        n, m = a[k], a[k + 1]; end = k + 6 + 3 * m + 3 * n; c = np.array(a[k + 6 + 3 * m:end]).reshape(n, 3)[:, :2].mean(0) / 10
        if not inside(ROWS + [X0, Y0], np.array([c[0] + X0]), np.array([c[1] + Y0]))[0]: out.extend(a[k:end])
        around.append((*c, a[k + 4] / 10)); k = end
    around, done, seen = np.array(around), [], set()
    for f in sorted(glob.glob(f'{cadastre}/BUILDINGPART_*.xml')):
        for m in re.finditer(r'<bu-ext2d:BuildingPart gml:id="ES\.SDGC\.BU\.(\w+?)_part(\d+)">.*?</bu-ext2d:BuildingPart>', open(f, encoding='latin1').read(), re.S):
            floors = re.search(r'numberOfFloorsAboveGround>(\d+)', m[0]); c = [float(v) for v in re.search(r'<gml:posList[^>]*>([^<]*)', m[0])[1].split()]
            if (m[1], m[2]) in seen or not floors or int(floors[1]) < 1: continue
            seen.add((m[1], m[2])); p = tidy(np.array(c).reshape(-1, 2)); mid = p.mean(0)
            if len(p) > 30 or not 12 < abs(area(p)) < 420 or not inside(ROWS + [X0, Y0], mid[:1], mid[1:])[0]: continue
            near = around[np.argsort(np.hypot(*(around[:, :2] - (mid - [X0, Y0])).T))[:6]]; done.append((p, min(int(floors[1]), 3), float(np.median(near[:, 2])), int(m[1][:7], 36) % 30000))
    for p, floors, g, seed in done:
        tall = 3.2 * floors + 0.5; d = np.roll(p, -1, 0) - p; k = int(np.argmax(np.hypot(*d.T))); n = np.array([-d[k][1], d[k][0]]) / np.hypot(*d[k])
        across = (p - p[0]) @ n; mid = (across.min() + across.max()) / 2; ridge = g + tall + 0.32 * (across.max() - mid)
        flat = seed % 5 < 2 or len(p) > 8 or floors == 1
        out_ = np.stack([d[:, 1], -d[:, 0]], 1) / np.maximum(np.hypot(*d.T), 1e-6)[:, None]; probe = p + d / 2 + out_ * 1.2
        free = [not any(q is not p and h >= floors and inside(q, x[:1], x[1:])[0] for q, h, _, _ in done) for x in probe]
        put(p, [(0, 0, g + tall)] if flat else [(-0.32 * n[0], -0.32 * n[1], ridge + 0.32 * mid), (0.32 * n[0], 0.32 * n[1], ridge - 0.32 * mid)], HOUSE, g, free, seed, tall)
    print(len(done), 'houses beside the works')
elif place == 'nuria':
    top = Grid(430180, 4694400.4, 0.4, np.fromfile(f'{heights}/top.raw', np.float32).reshape(901, 801))
    gnd = Grid(430180, 4694401, 1, np.fromfile(f'{heights}/gnd.raw', np.float32).reshape(361, 321))
    # Middle (cells of 0.4 m from the corner of the heights, right and down), length, width, turn, style, roof.
    BLOCKS = [
        (383, 442, 290, 37, 27.5, SLATE, 'gable'), (540, 458, 165, 34, -63, SLATE, 'gable'), (297, 555, 90, 34, -63, SLATE, 'gable'), (362, 410, 86, 42, -63, STONE, 'gable'),
        (448, 350, 90, 54, 27.5, SLATE, 'hip'), (432, 384, 108, 36, 27.5, STONE, 'flat'), (303, 455, 90, 22, 27.5, STONE, 'flat'), (335, 506, 76, 20, 27.5, STONE, 'flat'), (457, 440, 74, 20, 27.5, STONE, 'flat'),
        (537, 418, 82, 14, -63, STONE, 'flat'), (627, 410, 78, 40, -82, STONE, 'flat'), (627, 411, 46, 28, -82, SLATE, 'gable'), (722, 462, 56, 27, -57, SHED, 'gable'), (647, 125, 34, 24, 0, SHED, 'gable'),
        (393, 468, 15, 15, 27.5, STONE, 'tower'), (400, 474, 34, 46, -63, STONE, 'gable'),
        (122, 660, 134, 27, -84, SLATE, 'gable'), (119, 555, 30, 26, 0, SHED, 'flat'), (119, 803, 26, 42, 0, SHED, 'gable'),
    ]
    for i, (cx, cy, L, W, deg, style, roof) in enumerate(BLOCKS):
        t = math.radians(deg); u = np.array([math.cos(t), math.sin(t)]) * L * 0.2; v = np.array([-math.sin(t), math.cos(t)]) * W * 0.2
        c = np.array([430180 + cx * 0.4, 4694400.4 - cy * 0.4]); p = np.array([c - u - v, c + u - v, c + u + v, c - u + v])
        got = fit(p, top, 0.4, ('flat' if roof == 'tower' else roof,), t)
        g = np.nanmin(gnd.at(p[:, 0], p[:, 1]))
        if not got: print('nothing at', i); continue
        planes, flat, err = got
        if roof == 'tower':
            # A pointed roof on the bell tower; the scan caught little more than its top.
            r = W * 0.2; flat = np.nanmax(top.at(*(c + np.random.default_rng(1).uniform(-r, r, (400, 2))).T)); s = 1.1
            planes = [(s * m[0], s * m[1], flat - s * float(np.dot(m, c - p[0]))) for m in (u / np.hypot(*u), -u / np.hypot(*u), v / np.hypot(*v), -v / np.hypot(*v))]
        log.append((p, planes)); print(i, roof, 'ground', round(g, 1), 'height', round(flat - g, 1), 'off by', round(err, 2), 'planes', len(planes))
        put(p, planes, style, g, [1] * 4, i, flat - g)
elif place == 'hospitalet':
    # Squares of 0.5 m (roofs) and 2 m (ground), rows from the north.
    W, E, S, N = 423000, 429000, 4576000, 4582000

    def mosaic(name, step):
        n = round(1000 / step); big = np.full((6 * n, 6 * n), -99, np.float32)
        for i in range(6):
            for j in range(6):
                f = f'{heights}/{423 + i}{581 - j}_{name}.raw'
                if not os.path.exists(f): continue
                a = np.fromfile(f, np.float32); m = round(len(a) ** 0.5); big[j * n:(j + 1) * n, i * n:(i + 1) * n] = a.reshape(m, m)[-n:, :n]
        return Grid(W, N, step, big)
    top, gnd = mosaic('top', 0.5), mosaic('gnd', 2); z = {k: v for k, v in np.load(cadastre).items()}; done = []
    # Where the 3D city of Barcelona has them already: squares of 4 m, rows from the south.
    city = np.fromfile(sys.argv[4], np.uint8).reshape(1500, 1500) if len(sys.argv) > 4 else np.zeros((1500, 1500), np.uint8)
    M = np.zeros((N - S, E - W), np.float32)
    for k in range(len(z['part_floors'])):
        p = tidy(z['part_xy'][z['part_at'][k]:z['part_at'][k + 1]]); floors, b = int(z['part_floors'][k]), int(z['part_owner'][k]); size = abs(area(p))
        if size < (14 if floors > 1 else 45) or len(p) < 3 or len(p) > 200: continue
        while len(p) > 4:  # nothing that is not seen from an aircraft
            a, c = np.roll(p, 1, 0), np.roll(p, -1, 0); d = c - a; off = np.abs((p - a)[:, 0] * d[:, 1] - (p - a)[:, 1] * d[:, 0]) / np.maximum(np.hypot(*d.T), 1e-6); i = int(np.argmin(off))
            if off[i] > 0.7: break
            p = np.delete(p, i, 0)
        c = p.mean(0)
        if city[min(max(int((c[1] - S) / 4), 0), 1499), min(max(int((c[0] - W) / 4), 0), 1499)]: continue
        g = np.append(gnd.at(p[:, 0], p[:, 1]), gnd.at(*c)); 
        if np.isnan(g).all(): continue
        g = float(np.nanmedian(g)); year, use = int(z['year'][b]), int(z['use'][b]); got = fit(p, top, 0.5 if size < 900 else 1.5)
        tall = 3.0 * floors + 0.7; planes = [(0, 0, g + tall)]
        if got and 2.2 < got[1] - g < 4.6 * floors + 6: planes, flat, _ = got; tall = flat - g
        elif got is None and size > 60 and np.isnan(top.at(*c)): continue  # gone, or not there yet
        done.append((p, planes, g, tall, b % 30000, SHED if use in (1, 2) else HOUSE if 0 < year < 1950 else MODERN))
        j0, j1 = int(p[:, 0].min() - W), int(p[:, 0].max() - W) + 1; i0, i1 = int(N - p[:, 1].max()), int(N - p[:, 1].min()) + 1
        J, I = np.meshgrid(np.arange(j0, j1 + 1), np.arange(i0, i1 + 1)); ins = inside(p, W + 0.5 + J, N - 0.5 - I); M[I[ins], J[ins]] = np.maximum(M[I[ins], J[ins]], tall)
    H = Grid(W, N, 1, M)
    for p, planes, g, tall, seed, style in done:
        d = np.roll(p, -1, 0) - p; n = np.stack([d[:, 1], -d[:, 0]], 1) / np.maximum(np.hypot(*d.T), 1e-6)[:, None]; mid = p + d / 2 + n * 1.6
        put(p, planes, style, g, ~(H.at(mid[:, 0], mid[:, 1]) >= tall - 1.5), seed, tall)
    t = np.array([q[3] for q in done]); print(len(done), 'of', len(z['part_floors']), 'parts; heights', np.percentile(t, [5, 50, 95, 100]).round(1), 'walls', sum(len(q[0]) for q in done), 'sloping', sum(len(q[1]) > 1 for q in done))
elif place == 'costabrava':
    from halls import CIVIC, LATER, features
    W, E, S, N = 513000, 519000, 4654000, 4657000

    def mosaic(name, step):
        n = round(1000 / step); big = np.full((3 * n, 6 * n), -99, np.float32)
        for i in range(6):
            for j in range(3):
                f = f'{heights}/{513 + i}{656 - j}_{name}.raw'
                if not os.path.exists(f): continue
                a = np.fromfile(f, np.float32); m = round(len(a) ** 0.5); big[j * n:(j + 1) * n, i * n:(i + 1) * n] = a.reshape(m, m)[-n:, :n]
        return Grid(W, N, step, big)
    top, gnd, known, done, M = mosaic('top', 0.5), mosaic('gnd', 2), {}, [], np.zeros((N - S, E - W), np.float32); gone = measured = 0
    for f in glob.glob(f'{cadastre}/*.building.gml'):
        for m in features(f, 'Building'):
            k = re.search(r'gml:id="ES\.SDGC\.BU\.(\w+)"', m); y = re.search(r'dateOfConstruction>.*?beginning>(\d+)', m, re.S); u = re.search(r'currentUse>([^<]+)<', m)
            if k: known[k[1]] = (int(y[1]) if y else 9999, u[1].strip() if u else '')
    for f in glob.glob(f'{cadastre}/*.buildingpart.gml'):
        for m in features(f, 'BuildingPart'):
            k = re.search(r'gml:id="ES\.SDGC\.BU\.(\w+?)_part(\d+)"', m); n = re.search(r'numberOfFloorsAboveGround>(\d+)<', m); line = re.search(r'<gml:posList[^>]*>([^<]+)<', m)
            if not (k and n and line and int(n[1]) > 0 and k[1] in known): continue
            p = tidy(np.array(line[1].split(), float).reshape(-1, 2)); floors, size, c = int(n[1]), abs(area(p)), p.mean(0)
            if not (W < p[:, 0].min() and p[:, 0].max() < E - 2 and S + 2 < p[:, 1].min() and p[:, 1].max() < N) or size < 9 or len(p) > 200: continue
            while len(p) > 4:  # nothing that is not seen from an aircraft
                a, b = np.roll(p, 1, 0), np.roll(p, -1, 0); d = b - a; off = np.abs((p - a)[:, 0] * d[:, 1] - (p - a)[:, 1] * d[:, 0]) / np.maximum(np.hypot(*d.T), 1e-6); i = int(np.argmin(off))
                if off[i] > 0.5: break
                p = np.delete(p, i, 0)
            g = np.append(gnd.at(p[:, 0], p[:, 1]), gnd.at(*c))
            if np.isnan(g).all(): continue
            if k[1][:7] in ('6861906', '0024001'): continue  # the clock tower and the lighthouse: below
            g = float(np.nanmedian(g)); got = fit(p, top, 0.5 if size < 900 else 1.5)
            # Camping sites and yards are parts of one floor too, without a roof over them.
            if got is None and size > 60: gone += 1; continue
            tall = 3.0 * floors + 0.5; planes = [(0, 0, g + tall)]
            if got and 2.0 < got[1] - g < 4.6 * floors + 6: planes, flat, _ = got; tall = flat - g; measured += 1
            elif size > 60: gone += 1; continue
            # A slope that would come down to the ground at a corner: flat, then.
            if min(min(a * x + b * y + h for a, b, h in planes) for x, y in p - p[0]) < g + 1.8: planes = [(0, 0, g + tall)]
            built, use = known[k[1]]
            style = CIVIC if use == '4_3_publicServices' and built < 1950 else SHED if use in ('3_industrial', '2_agriculture') else HOUSE if 0 < built < 1920 else LATER if built < 1957 else MODERN
            done.append((p, planes, g, tall, int(k[1][:7], 36) % 30000, style))
            j0, j1 = int(p[:, 0].min() - W), int(p[:, 0].max() - W) + 1; i0, i1 = int(N - p[:, 1].max()), int(N - p[:, 1].min()) + 1
            J, I = np.meshgrid(np.arange(j0, j1 + 1), np.arange(i0, i1 + 1)); ins = inside(p, W + 0.5 + J, N - 0.5 - I); M[I[ins], J[ins]] = np.maximum(M[I[ins], J[ins]], tall)
    H = Grid(W, N, 1, M)
    for p, planes, g, tall, seed, style in done:
        d = np.roll(p, -1, 0) - p; n = np.stack([d[:, 1], -d[:, 0]], 1) / np.maximum(np.hypot(*d.T), 1e-6)[:, None]; mid = p + d / 2 + n * 1.6
        put(p, planes, style, g, ~(H.at(mid[:, 0], mid[:, 1]) >= tall - 1.5), seed, tall)

    # Three landmarks: where they are and how high, from the scan; their shape and colours, from photos.
    WHITE, RED = 13, 14

    def ring(x, y, r, sides, turn=0.0):
        a = turn + (np.arange(sides) + 0.5) * 2 * np.pi / sides; return np.array([516963 + x, 4655903 + y]) + r / np.cos(np.pi / sides) * np.stack([np.cos(a), np.sin(a)], 1)

    def rise(p, top, style, open_=0, slope=0.0):
        """From the ground up to `top` (m); with a slope, a pointed roof that starts there."""
        g = float(np.nanmedian(gnd.at(*(p.mean(0)[:, None] + np.mgrid[-14:15:2, -14:15:2].reshape(2, -1))))); planes = [(0, 0, g + top)]; c = p.mean(0)
        if slope:
            mid = (p + np.roll(p, -1, 0)) / 2 - c; far = np.hypot(*mid.T); planes = [(-slope * x / f, -slope * y / f, g + top + slope * (f - float(np.array([x, y]) @ (p[0] - c)) / f)) for (x, y), f in zip(mid, far)]
            top += slope * far.max()
        put(p, [(a, b, h) for a, b, h in planes], style, g, [open_] * len(p), 30777, top)
    # Santa Anna: the tower over its door, with four corners of battlements, and the dome.
    turn = math.atan2(-0.22, 0.975); rise(ring(-475.2, 44.4, 1.65, 4, turn), 15.2, WHITE, 1); rise(ring(-490.9, 47.6, 4.2, 8, turn), 13.4, CIVIC, 0, 0.4)
    for a in range(4): x, y = ring(-475.2, 44.4, 1.35, 4, turn)[a] - [516963, 4655903]; rise(ring(x, y, 0.3, 4, turn), 15.9, WHITE)
    # The clock tower: its foot with a red cornice, the shaft, and a red gable for the bell.
    rise(ring(-219.2, 32, 1.6, 4), 5, WHITE); rise(ring(-219.2, 32, 1.5, 4), 5.4, RED); rise(ring(-219.2, 32, 1.2, 4), 13.2, WHITE)
    at = np.array([516963 - 219.2, 4655903 + 31.6]); rise(at + np.array([[-0.95, -0.35], [0.95, -0.35], [0.95, 0.35], [-0.95, 0.35]]), 14.8, RED)
    # The lighthouse of the Meda Gran, on the middle of its house; the land registry has that one 9 m away from where it is.
    house = np.array([[1375.8, -781.6], [1381.5, -801.7], [1399.7, -795.7], [1394.0, -776.8]]); house += [1381.1, -783.3] - house.mean(0)
    rise(house + [516963, 4655903], 5.3, WHITE); rise(ring(1381.1, -783.3, 2.3, 8), 7.6, WHITE); rise(ring(1381.1, -783.3, 1.6, 12), 10.1, WHITE); rise(ring(1381.1, -783.3, 1.05, 10), 12.3, RED, 0, 1.3)
    t = np.array([q[3] for q in done]); print(len(done), 'parts,', measured, 'measured,', gone, 'without a roof there; heights', np.percentile(t, [5, 50, 95, 100]).round(1), 'sloping', sum(len(q[1]) > 1 for q in done))
elif place == 'guixols':
    from halls import BRICK, CIVIC, WORKS, bays, features, style
    RUBBLE = 12; gnd = ground(); known, parts = {}, {}
    for f in glob.glob(f'{cadastre}/*.building.gml'):
        for m in features(f, 'Building'):
            k = re.search(r'gml:id="ES\.SDGC\.BU\.(\w+)"', m); y = re.search(r'dateOfConstruction>.*?beginning>(\d+)', m, re.S); u = re.search(r'currentUse>([^<]+)<', m)
            if k: known[k[1]] = (int(y[1]) if y else 9999, u[1].strip() if u else '')
    for f in glob.glob(f'{cadastre}/*.buildingpart.gml'):
        for m in features(f, 'BuildingPart'):
            k = re.search(r'gml:id="ES\.SDGC\.BU\.(\w+?)_part(\d+)"', m); n = re.search(r'numberOfFloorsAboveGround>(\d+)<', m); line = re.search(r'<gml:posList[^>]*>([^<]+)<', m)
            if k and n and line and int(n[1]) > 0 and k[1] in known: parts[k[1], k[2]] = (tidy(np.array(line[1].split(), float).reshape(-1, 2)), int(n[1]))
    M, done = np.zeros((N - S, E - W), np.float32), []

    def level(p):
        g = np.append(gnd.at(p[:, 0], p[:, 1]), gnd.at(*p.mean(0)))
        return None if np.isnan(g).all() else float(np.nanmedian(g))

    def mark(p, tall):
        j0, j1 = int(p[:, 0].min() - W), int(p[:, 0].max() - W) + 1; i0, i1 = int(N - p[:, 1].max()), int(N - p[:, 1].min()) + 1
        if i0 < 0 or j0 < 0 or i1 >= N - S or j1 >= E - W: return False
        J, I = np.meshgrid(np.arange(j0, j1 + 1), np.arange(i0, i1 + 1)); ins = inside(p, W + 0.5 + J, N - 0.5 - I); M[I[ins], J[ins]] = np.maximum(M[I[ins], J[ins]], tall)
        return True

    def add(p, planes, g, tall, seed, kind, blind=False):
        if mark(p, tall): done.append((p, planes, g, tall, seed, kind, blind))

    def gable(p, eave, s, along=None):
        """Two slopes down to the long walls, or to those along a direction."""
        if along is None: d = np.roll(p, -1, 0) - p; along = d[int(np.argmax(np.hypot(*d.T)))]
        n = np.array([-along[1], along[0]]) / np.hypot(*along); across = (p - p[0]) @ n; lo, hi = across.min(), across.max()
        return [(-s * n[0], -s * n[1], eave + s * hi), (s * n[0], s * n[1], eave - s * lo)]

    def block(at, e, d, e0, e1, d0, d1): return tidy([at + e * u + d * v for u, v in ((e0, d0), (e1, d0), (e1, d1), (e0, d1))])

    HALL, MONASTERY, CHURCH = '2555301', ('2255103', '2255109'), {('2255109', '6'), ('2255109', '4'), ('2255103', '9')}
    halls = cut = 0
    for key, (p, floors) in sorted(parts.items()):
        built, use = known[key[0]]; size = abs(area(p)); parcel = key[0][:7]; seed = int(parcel, 36) % 30000
        if not 1000 < built <= 1938 or len(p) > 90 or size < 7 or (parcel, key[1]) in CHURCH: continue
        g = level(p)
        if g is None: continue
        # Storeys added since: in the photos hardly any house has more than four.
        floors = min(floors, 4); tall = 3.3 * floors + 0.7
        if (parcel, key[1]) == ('2255103', '4'):
            # Its two wings, each under a roof of its own.
            at, e, d = np.array([X0 - 720.6, Y0 + 294.5]), np.array([0.893, -0.45]), np.array([0.45, 0.893])
            for q, along in ((block(at, e, d, 0, 11.6, 0, 48), d), (block(at, e, d, -25.8, 0, 34.5, 47.5), e)): add(q, gable(q, g + 13.2, 0.3, along), g, 13.9, seed, CIVIC)
            continue
        if parcel in MONASTERY: add(p, gable(p, g + tall, 0.25) if size > 60 and len(p) < 12 else [(0, 0, g + tall)], g, tall, seed, CIVIC if floors > 1 else RUBBLE, floors == 1); continue
        # The cork factories and their stores are also among the dwellings, as halls too wide for a house of one floor.
        kind = (BRICK if seed % 3 == 0 else WORKS) if use == '1_residential' and floors == 1 and size > 250 else style(built, use, size, floors, seed)
        if kind in (WORKS, BRICK) and floors == 1 and size > 350:
            halls += 1
            for at, walls, slopes, high in bays(p - [X0, Y0], [1] * len(p), 5.2, size):
                q = at / 10 + [X0, Y0]; cut += 1
                if mark(q, high): done.append((q, [(a, b, g + c) for a, b, c in slopes], g, high, seed, kind, walls))
            continue
        d = np.roll(p, -1, 0) - p; n = d[int(np.argmax(np.hypot(*d.T)))]; across = (p - p[0]) @ np.array([-n[1], n[0]]) / np.hypot(*n); wide = np.ptp(across)
        tiled = len(p) <= 8 and 3.5 < wide < 16 and (kind in (WORKS, BRICK) or seed % 10 < 8)
        add(p, gable(p, g + tall, 0.27) if tiled else [(0, 0, g + tall)], g, tall, seed, kind)
    kept = len(done)

    # The old town hall, as in a photo of the end of the 19th century: a low front of ashlar with a gable, the tower of the clock to its
    # right and a higher house behind. The bombs of 22 January 1938 brought it down, and the one of 1950 stands on the whole plot.
    at, e, d = np.array([X0 - 514.5, Y0 + 361.9]), np.array([0.796, 0.606]), np.array([0.606, -0.796]); g = level(block(at, e, d, 0, 25.8, 0, 23.9))
    front, tower, back = block(at, e, d, 4.6, 23.5, 0, 13), block(at, e, d, 0, 4.6, 0, 4.6), block(at, e, d, 0, 25.8, 13, 23.9)
    add(front, gable(front, g + 8, 0.31, d), g, 9.5, 555, CIVIC); add(tower, [(0, 0, g + 18)], g, 18, 555, CIVIC); add(back, gable(back, g + 11.5, 0.27, e), g, 12.5, 555, HOUSE)
    # The monastery: its church, the Porta Ferrada before it and its two towers. That of Fum is 25 m high (campaners.com); the rest by photos.
    part = {(k[0][:7], k[1]): v[0] for k, v in parts.items()}; church, corn, porta = part['2255109', '6'], part['2255109', '4'], part['2255103', '9']; g = level(church)
    axis = np.array([0.88, -0.475]); add(church, gable(church, g + 16, 0.4, axis), g, 18, 666, RUBBLE, True); add(corn, [(0, 0, g + 17)], g, 17, 666, RUBBLE, True); add(porta, [(0, 0, g + 9)], g, 9, 666, RUBBLE, True)
    turn = np.arange(14) * 2 * np.pi / 14; fum = np.array([X0 - 697, Y0 + 359.5]) + 5.1 * np.stack([np.cos(turn), np.sin(turn)], 1); add(fum, [(0, 0, g + 25)], g, 25, 666, RUBBLE, True)

    # In streets that are still mostly old, a new block has taken the place of a house, by guess: see vilanova.
    Q = np.zeros((N - S + 1, E - W + 1)); Q[1:, 1:] = (M > 0).cumsum(0).cumsum(1); r, before = 32, len(done)
    for key, (p, floors) in sorted(parts.items()):
        if 1000 < known[key[0]][0] <= 1938 or key[0][:7] == HALL or len(p) > 30 or not 25 < abs(area(p)) < 420: continue
        c = p.mean(0); j, i = int(c[0] - W), int(N - c[1])
        if not (r < i < N - S - r and r < j < E - W - r) or M[i, j] > 0: continue
        if (Q[i + r, j + r] - Q[i - r, j + r] - Q[i + r, j - r] + Q[i - r, j - r]) / (4 * r * r) < 0.2: continue
        g = level(p); seed = int(key[0][:7], 36) % 30000; tall = (6.4, 6.9, 9.6, 7.2)[seed % 4]
        if g is not None: add(p, [(0, 0, g + tall)] if seed % 5 < 1 or len(p) > 8 else gable(p, g + tall, 0.27), g, tall, seed, HOUSE)
    H = Grid(W, N, 1, M)
    for p, planes, g, tall, seed, kind, blind in done:
        d = np.roll(p, -1, 0) - p; n = np.stack([d[:, 1], -d[:, 0]], 1) / np.maximum(np.hypot(*d.T), 1e-6)[:, None]; mid = p + d / 2 + n * 1.6
        free = ~(H.at(mid[:, 0], mid[:, 1]) >= tall - 1.5)
        put(p, planes, kind, g, [0] * len(p) if blind is True else free if blind is False else [f and (f == 2 or o) and f for f, o in zip(blind, free)], seed, tall)
    t = np.array([q[3] for q in done]); c = np.array([q[0].mean(0) - [X0, Y0] for q in done]); low = np.array([q[2] for q in done])
    print(len(known), 'buildings;', kept, 'old pieces,', halls, 'halls in', cut, 'bays;', len(done) - before, 'by guess; heights', np.percentile(t, [5, 50, 95, 100]).round(1), 'ground', np.percentile(low, [0, 5, 50, 100]).round(1), 'from', c.min(0).round(), 'to', c.max(0).round())
elif place.startswith('mallorca'):
    today = place.endswith('today')
    gnd = ground(); top = raster('top', f'{heights}/top.tif', 0.5) if os.path.exists(f'{heights}/top.tif') else None
    part, kept = None, []
    if top:
        at = json.loads(subprocess.run(['gdalinfo', '-json', f'{heights}/top.tif'], check=True, capture_output=True, text=True).stdout)['cornerCoordinates']
        (x0, y1), (x1, y0) = at['upperLeft'], at['lowerRight']; part = lambda x, y: x0 <= x < x1 and y0 <= y < y1
        old, i = np.fromfile(f'{ROOT}/public/towns/{place}.bin', np.int16), 0
        while i < len(old):
            n = 6 + 3 * int(old[i + 1]) + 3 * int(old[i]); one = old[i:i + n]; i += n
            c = one[6 + 3 * int(one[1]):].reshape(-1, 3)
            if not part(X0 + c[:, 0].mean() / 10, Y0 + c[:, 1].mean() / 10): kept.append(one)
        for one in kept: out.extend(one.tolist())
        print(len(kept), 'stay as they were')
    year, parts = {}, {}
    for f in glob.glob(f'{cadastre}/BUILDING_*.xml'):
        for m in re.finditer(r'<bu-ext2d:Building gml:id="ES\.SDGC\.BU\.(\w+)">(.*?)</bu-ext2d:Building>', open(f, encoding='latin1').read(), re.S):
            y = re.search(r'dateOfConstruction>.*?beginning>(\d+)', m[2], re.S); use = re.search(r'currentUse>([^<]*)', m[2])
            year[m[1]] = (int(y[1]) if y else 9999, use[1] if use else '')
    for f in glob.glob(f'{cadastre}/BUILDINGPART_*.xml'):
        for m in re.finditer(r'<bu-ext2d:BuildingPart gml:id="ES\.SDGC\.BU\.(\w+?)_part(\d+)">.*?</bu-ext2d:BuildingPart>', open(f, encoding='latin1').read(), re.S):
            floors, line = re.search(r'numberOfFloorsAboveGround>(\d+)', m[0]), re.search(r'<gml:posList[^>]*>([^<]*)', m[0])
            if floors and line and int(floors[1]) > 0: parts[m[1], m[2]] = (tidy(np.array([float(v) for v in line[1].split()]).reshape(-1, 2)), int(floors[1]))
    print(len(year), 'buildings,', len(parts), 'parts above ground')
    M, done, measured = np.zeros((N - S, E - W), np.float32), [], 0
    for key, (p, floors) in sorted(parts.items()):
        built, use = year.get(key[0], (9999, '')); old = 1000 < built <= 1956; size = abs(area(p))
        if (not today and not old) or len(p) > 90 or size < 7: continue
        if part and not part(*(np.round((p - [X0, Y0]) * 10).mean(0) / 10 + [X0, Y0])): continue
        # In 1956 nothing here had more than three floors: the rest was added on top.
        if not today: floors = min(floors, 3)
        g = np.append(gnd.at(p[:, 0], p[:, 1]), gnd.at(*p.mean(0)))
        if np.isnan(g).all(): continue
        g = float(np.nanmedian(g)); seed = int(key[0][:7], 36) % 30000; tall = (3.3 if old else 3.0) * floors + 0.7
        got = fit(p, top, 0.5) if top else None
        if got and 2.2 < got[1] - g < 3.9 * floors + 4.5: planes, flat, _ = got; tall = flat - g; measured += 1
        else:
            d = np.roll(p, -1, 0) - p; k = int(np.argmax(np.hypot(*d.T))); n = np.array([-d[k][1], d[k][0]]) / np.hypot(*d[k]); across = (p - p[0]) @ n
            wide = across.max() - across.min(); mid = (across.min() + across.max()) / 2; s = 0.27
            # Tiled roofs on houses; terraces on blocks of flats and hotels, and on some houses.
            tiled = len(p) <= 8 and 4 < wide < 13 and size < 260 and floors <= 3 and seed % 10 < (8 if old else 5)
            ridge = g + tall + s * wide / 2
            planes = [(-s * n[0], -s * n[1], ridge + s * mid), (s * n[0], s * n[1], ridge - s * mid)] if tiled else [(0, 0, g + tall)]
        style = HOUSE if old else SHED if 'industrial' in use or 'agriculture' in use else MODERN
        done.append((p, planes, g, tall, seed, style))
        j0, j1 = int(p[:, 0].min() - W), int(p[:, 0].max() - W) + 1; i0, i1 = int(N - p[:, 1].max()), int(N - p[:, 1].min()) + 1
        if i0 < 0 or j0 < 0 or i1 >= N - S or j1 >= E - W: continue
        J, I = np.meshgrid(np.arange(j0, j1 + 1), np.arange(i0, i1 + 1)); ins = inside(p, W + 0.5 + J, N - 0.5 - I); M[I[ins], J[ins]] = np.maximum(M[I[ins], J[ins]], tall)
    H = Grid(W, N, 1, M)
    for p, planes, g, tall, seed, style in done:
        d = np.roll(p, -1, 0) - p; n = np.stack([d[:, 1], -d[:, 0]], 1) / np.maximum(np.hypot(*d.T), 1e-6)[:, None]; mid = p + d / 2 + n * 1.6
        put(p, planes, style, g, ~(H.at(mid[:, 0], mid[:, 1]) >= tall - 1.5), seed, tall)
    t = np.array([q[3] for q in done]); c = np.array([q[0].mean(0) - [X0, Y0] for q in done])
    print(len(done), 'kept,', measured, 'measured; heights', np.percentile(t, [5, 50, 95, 100]).round(1), 'from', c.min(0).round(), 'to', c.max(0).round(), 'sloping', sum(len(q[1]) > 1 for q in done))
else:
    def grid(suffix, step, n):
        big = np.full((3 * n, 4 * n), -99, np.float32)
        for i, e in enumerate(range(391, 395)):
            for j, m in enumerate(range(565, 562, -1)):
                big[j * n:(j + 1) * n, i * n:(i + 1) * n] = np.fromfile(f'{heights}/{e}{m}_{suffix}.raw', np.float32).reshape(n + 1, n + 1)[1:, :n]
        return Grid(391000, 4566000, step, big)
    top, gnd = grid('top', 0.5, 2000), grid('gnd', 1, 1000)
    year = {}
    for f in glob.glob(f'{cadastre}/BUILDING_*.xml'):
        for m in re.finditer(r'<bu-ext2d:Building gml:id="ES\.SDGC\.BU\.(\w+)">.*?dateOfConstruction>.*?beginning>(\d+)', open(f, encoding='latin1').read(), re.S): year[m[1]] = int(m[2])
    parts, newer = {}, {}
    for f in glob.glob(f'{cadastre}/BUILDINGPART_*.xml'):
        for m in re.finditer(r'<bu-ext2d:BuildingPart gml:id="ES\.SDGC\.BU\.(\w+?)_part(\d+)">.*?</bu-ext2d:BuildingPart>', open(f, encoding='latin1').read(), re.S):
            old = 1000 < year.get(m[1], 9999) <= 1956
            c = [float(v) for v in re.search(r'<gml:posList[^>]*>([^<]*)', m[0])[1].split()]
            floors = re.search(r'numberOfFloorsAboveGround>(\d+)', m[0])
            if floors and int(floors[1]) > 0: (parts if old else newer)[m[1], m[2]] = (tidy(np.array(c).reshape(-1, 2)), int(floors[1]))
    print(len(year), 'buildings,', len(parts), 'old parts')
    # Where there is an old building, and how high: a wall against another has no windows.
    M = np.zeros((3000 * 1, 4000), np.float32); done = []
    for key, (p, floors) in sorted(parts.items()):
        # The works are a model of their own (src/assets.ts).
        x, y = p.mean(0) - [X0, Y0]
        if -165 < x < 135 and -75 < y < 195: continue
        if len(p) > 60 or abs(area(p)) < 9: continue
        g = np.nanmedian(np.append(gnd.at(p[:, 0], p[:, 1]), gnd.at(*p.mean(0))))
        got = fit(p, top, 0.5)
        if np.isnan(g): continue
        # What stands there now is new, or gone, if it doesn't fit its floors.
        if not got or not 2.2 < got[1] - g < 3.9 * floors + 4.5: planes, flat = [(0, 0, g + 3.3 * min(floors, 3) + 0.6)], g + 3.3 * min(floors, 3) + 0.6
        else: planes, flat, _ = got
        # Storeys added since: hardly any house had more than four.
        if flat - g > 14.5 and abs(area(p)) < 500: planes, flat = [(0, 0, g + 12.5)], g + 12.5
        done.append((p, planes, g, flat - g, int(key[0][:7], 36) % 30000))
        j0, j1 = int(p[:, 0].min() - 391000), int(p[:, 0].max() - 391000) + 1; i0, i1 = int(4566000 - p[:, 1].max()), int(4566000 - p[:, 1].min()) + 1
        if i0 < 0 or j0 < 0 or i1 >= 3000 or j1 >= 4000: continue
        J, I = np.meshgrid(np.arange(j0, j1 + 1), np.arange(i0, i1 + 1)); ins = inside(p, 391000.5 + J, 4565999.5 - I)
        M[I[ins], J[ins]] = np.maximum(M[I[ins], J[ins]], flat - g)
    # In streets that are still mostly old, a new block has taken the place of a house: a plain one of two or three storeys, by guess.
    S = np.zeros((3001, 4001)); S[1:, 1:] = (M > 0).cumsum(0).cumsum(1); before, r = len(done), 32
    for key, (p, floors) in sorted(newer.items()):
        c = p.mean(0); x, y = c - [X0, Y0]; j, i = int(c[0] - 391000), int(4566000 - c[1])
        if (-165 < x < 135 and -75 < y < 195) or not (r < i < 3000 - r and r < j < 4000 - r) or len(p) > 30 or not 25 < abs(area(p)) < 420: continue
        if (S[i + r, j + r] - S[i - r, j + r] - S[i + r, j - r] + S[i - r, j - r]) / (4 * r * r) < 0.24 or M[i, j] > 0: continue
        g = np.nanmedian(np.append(gnd.at(p[:, 0], p[:, 1]), gnd.at(*c)))
        if np.isnan(g): continue
        seed = int(key[0][:7], 36) % 30000; tall = (6.4, 6.9, 9.6, 7.2)[seed % 4]
        d = np.roll(p, -1, 0) - p; k = int(np.argmax(np.hypot(*d.T))); n = np.array([-d[k][1], d[k][0]]) / np.hypot(*d[k])
        across = (p - p[0]) @ n; mid = (across.min() + across.max()) / 2; ridge = g + tall + 0.32 * (across.max() - mid)
        planes = [(0, 0, g + tall)] if seed % 5 < 2 or len(p) > 8 else [(-0.32 * n[0], -0.32 * n[1], ridge + 0.32 * mid), (0.32 * n[0], 0.32 * n[1], ridge - 0.32 * mid)]
        done.append((p, planes, g, tall, seed))
        j0, j1 = int(p[:, 0].min() - 391000), int(p[:, 0].max() - 391000) + 1; i0, i1 = int(4566000 - p[:, 1].max()), int(4566000 - p[:, 1].min()) + 1
        J, I = np.meshgrid(np.arange(j0, j1 + 1), np.arange(i0, i1 + 1)); ins = inside(p, 391000.5 + J, 4565999.5 - I); M[I[ins], J[ins]] = np.maximum(M[I[ins], J[ins]], tall)
    print(before, 'measured,', len(done) - before, 'by guess')
    H = Grid(391000, 4566000, 1, M)
    for p, planes, g, tall, seed in done:
        d = np.roll(p, -1, 0) - p; n = np.stack([d[:, 1], -d[:, 0]], 1) / np.maximum(np.hypot(*d.T), 1e-6)[:, None]; mid = p + d / 2 + n * 1.6
        put(p, planes, HOUSE, g, H.at(mid[:, 0], mid[:, 1]) < 2, seed, tall)
    t = np.array([q[3] for q in done]); print(len(done), 'kept; heights', np.percentile(t, [5, 50, 95, 100]).round(1), 'sloping', sum(len(q[1]) > 1 or q[1][0][:2] != (0, 0) for q in done))

os.makedirs(f'{ROOT}/public/towns', exist_ok=True)
a = np.array(out, np.int16); file = f'{ROOT}/public/towns/{place}.bin'
if place == 'hospitalet': open(file, 'wb').write(gzip.compress(a.tobytes(), 9, mtime=0))
else: a.tofile(file)
print(place, a.nbytes, 'bytes', os.path.getsize(file))
