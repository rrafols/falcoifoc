#!/usr/bin/env python3
"""The trees of a place, one by one: public/trees/<place>.bin, read by src/trees.ts.

  python3 scripts/build-trees.py barcelona <lists dir> <heights dir>
  python3 scripts/build-trees.py barcelona <lists dir> <heights dir> only   (the squares in <heights dir> again; the others stay as they are)
  python3 scripts/build-trees.py girona|tarragona|montserrat|nuria|costabrava - <heights dir>
  python3 scripts/build-trees.py vilanova <photo.raw> <heights dir>
  python3 scripts/build-trees.py guixols <photo.raw> <heights dir>     after build-towns.py guixols, with the same heights

Trees that are in no list are looked for in the heights: the tops of the crowns. Where the whole ground is wood there are none in Barcelona (its 3D
city shows woods well). Vilanova is seen as it was in 1938: only where the photo of 1956 (8 bits, 1 m, squares 391-395 by 562-566, rows from the
north) is dark enough for a tree.

Sant Feliu de Guíxols has no LiDAR here: its trees are the dark spots of the photo of 1956 (8 bits, 1 m, squares 500-504 by 624-627), without
the houses of public/towns/guixols.bin and the shade they throw. Their heights are guessed from how wide they are.

<lists dir>: the lists of trees in streets, planted areas and parks of Open Data BCN (CC BY 4.0) as viari.csv, zona.csv and parcs.csv.
<heights dir>: for each square kilometre (named by its lower left corner, in km of UTM 31N) the ICGC's LiDAR (territorial v3r1, CC BY 4.0)
as <tile>_veg.raw (highest point of classes 4 and 5), <tile>_top.raw (class 6), both of 0.5 m, and <tile>_gnd.raw (class 2, 2 m), float32
with -99 for nothing: scripts/build-trees.sh makes them. They give the height and the width of each tree.

File, gzip: int32 squares; for each, int32 east, north (km) and trees; then, over all trees, uint16 x, uint16 y (1/50 m), uint8 height
(0.2 m), uint8 radius of the crown (0.1 m), uint8 kind, + 8 for those of parks and gardens; then for each square its ground (every 10 m, int16, 5 cm, each less the one
before, rows from the south), and for each square one bit a square metre: 1 where the trees of the ICGC's 3D city may be taken away.
"""
import re, csv, glob, gzip, os, subprocess, sys
from multiprocessing import Pool
import numpy as np

place, lists, heights = sys.argv[1:4]
ONLY = sys.argv[4:] == ['only']
SIDE, CELL = 1000, 10
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
PLANE, AIRY, ROUND, PALM, PINE, FIR = range(6)
# Centre (UTM, m) and how far from it, and the share of the ground under trees above which none are looked for.
PLACES = {'barcelona': (0, 0, 0, 0.6), 'girona': (483433, 4648130, 2700, 2), 'tarragona': (353563, 4552212, 2700, 2), 'montserrat': (401251, 4606266, 2600, 2), 'nuria': (430291, 4694204, 2300, 2), 'vilanova': (393222, 4563629, 2000, 2), 'guixols': (502350, 4625700, 2200, 2), 'costabrava': (515750, 4655500, 2700, 2)}
CX, CY, REACH, WOOD = PLACES[place]
KINDS = {'Platanus': PLANE, 'Celtis': AIRY, 'Tipuana': AIRY, 'Melia': AIRY, 'Jacaranda': AIRY, 'Styphnolobium': AIRY, 'Gleditsia': AIRY, 'Robinia': AIRY, 'Ulmus': AIRY, 'Koelreuteria': AIRY, 'Albizia': AIRY,
         'Washingtonia': PALM, 'Phoenix': PALM, 'Chamaerops': PALM, 'Trachycarpus': PALM, 'Syagrus': PALM, 'Populus': PLANE, 'Acer': PLANE, 'Firmiana': PLANE, 'Cocos': PALM, 'Butia': PALM, 'Brahea': PALM, 'Livistona': PALM}


def grid(tile, name, step):
    n = round(SIDE / step); a = np.fromfile(f'{heights}/{tile}_{name}.raw', np.float32)
    m = round(len(a) ** 0.5); assert m * m == len(a), (name, len(a))
    return a.reshape(m, m)[::-1][:n, :n]  # rows from the south


def spread(a, r):
    """True within r cells of a true one."""
    out = a.copy(); n = int(np.ceil(r))
    for i in range(-n, n + 1):
        for j in range(-n, n + 1):
            if i * i + j * j > r * r: continue
            b = np.zeros_like(a); b[max(i, 0):a.shape[0] + min(i, 0), max(j, 0):a.shape[1] + min(j, 0)] = a[max(-i, 0):a.shape[0] + min(-i, 0), max(-j, 0):a.shape[1] + min(-j, 0)]; out |= b
    return out


def fill(a):
    """No gaps: each takes the mean of its neighbours."""
    a = a.copy()
    for _ in range(600):
        gap = np.isnan(a)
        if not gap.any() or gap.all(): break
        q = np.pad(a, 1, constant_values=np.nan); near = np.stack([q[:-2, 1:-1], q[2:, 1:-1], q[1:-1, :-2], q[1:-1, 2:]]); ok = ~np.isnan(near)
        a = np.where(gap & ok.any(0), np.where(ok, near, 0).sum(0) / np.maximum(ok.sum(0), 1), a)
    return np.nan_to_num(a)


def around(a, r, f=np.maximum):
    """Highest (or f) within r cells, in a square."""
    for axis in (0, 1):
        b = a.copy()
        for i in range(1, r + 1):
            for k in (i, -i):
                c = np.roll(a, k, axis); edge = [slice(None)] * 2; edge[axis] = slice(0, k) if k > 0 else slice(k, None); c[tuple(edge)] = a[tuple(edge)]; b = f(b, c)
        a = b
    return a


def tops(high, listed):
    """Where the crowns of trees that are not in the lists have their tops: x, y (m), height."""
    a = np.where(listed, 0, high).reshape(SIDE, 2, SIDE, 2).max((1, 3)); q = np.pad(a, 1, mode='edge')
    soft = sum(q[1 + i:SIDE + 1 + i, 1 + j:SIDE + 1 + j] * (2 - abs(i)) * (2 - abs(j)) for i in (-1, 0, 1) for j in (-1, 0, 1)) / 16
    peak = (soft > 2.6) & np.where(soft > 11, soft >= around(soft, 4), np.where(soft > 6, soft >= around(soft, 3), soft >= around(soft, 2)))
    if WOOD < 1:
        s = np.pad((a > 2.5).astype(float), ((61, 60), (61, 60)), mode='edge').cumsum(0).cumsum(1); n = 121
        peak &= (s[n:, n:] - s[:-n, n:] - s[n:, :-n] + s[:-n, :-n])[:SIDE, :SIDE] / 14400 < WOOD
    i, j = np.nonzero(peak); order = np.argsort(-soft[i, j]); taken = np.zeros((SIDE, SIDE), bool); out = []
    for k in order:
        if taken[i[k], j[k]]: continue
        z = soft[i[k], j[k]]; r = int(round(1.9 + 0.17 * min(z, 18))); taken[max(0, i[k] - r):i[k] + r + 1, max(0, j[k] - r):j[k] + r + 1] = True; out.append((j[k] + 0.5, i[k] + 0.5, a[i[k], j[k]]))
    return np.array(out).reshape(-1, 3)


def sort_of(x, y, h):
    """A guess at the kinds, by the place and the height."""
    luck = np.modf(np.abs(np.sin(x * 12.9898 + y * 78.233)) * 43758.5453)[0]
    if place == 'nuria': return np.where(luck < 0.8, FIR, PINE)
    if place == 'montserrat': return np.where((h > 5.5) & (luck < 0.62), PINE, np.where(luck > 0.93, FIR, ROUND))
    if place == 'costabrava': return np.where(h > 14, np.where(luck < 0.4, PLANE, PINE), np.where(luck < 0.55, PINE, np.where(luck < 0.9, ROUND, AIRY)))
    if place == 'vilanova': return np.where(h > 11, PLANE, np.where(luck < 0.4, PINE, ROUND))
    return np.where((h > 13) & (luck < (0.85 if place == 'girona' else 0.35)), PLANE, np.where(luck < 0.4, PINE, np.where(h > 7, AIRY, ROUND)))


def square(tile):
    E, N = int(tile[:3]) * 1000, 4000000 + int(tile[3:]) * 1000
    veg, top, gnd = grid(tile, 'veg', 0.5), grid(tile, 'top', 0.5), grid(tile, 'gnd', 2)
    if place == 'barcelona' and not (top > -50).any(): sys.exit(f'{tile}: without buildings, its roofs would be woods; run build-trees.sh on it again')
    gnd = np.where(gnd < -50, np.nan, gnd)
    G = SIDE // CELL + 1  # corners
    ground = np.zeros((G, G))
    for i in range(G):
        for j in range(G):
            for r in (3, 6, 12, 25, 60, 150):
                w = gnd[max(0, i * 5 - r):i * 5 + r, max(0, j * 5 - r):j * 5 + r]
                if np.isfinite(w).sum() > 6: ground[i, j] = np.nanmedian(w); break


    def ground_at(x, y):
        u, v = np.clip(np.asarray(x) / CELL, 0, G - 1.001), np.clip(np.asarray(y) / CELL, 0, G - 1.001); j, i = u.astype(int), v.astype(int); u, v = u - j, v - i
        return (ground[i, j] * (1 - u) + ground[i, j + 1] * u) * (1 - v) + (ground[i + 1, j] * (1 - u) + ground[i + 1, j + 1] * u) * v

    x, y = EVERY[:, 0] - E, EVERY[:, 1] - N; m = (x > -10) & (x < SIDE + 10) & (y > -10) & (y < SIDE + 10)
    T = np.stack([x[m], y[m], EVERY[m, 2]], 1); n = len(T)
    c = (np.arange(2 * SIDE) + 0.5) / 2; X, Y = np.meshgrid(c, c)
    # On slopes the ground every 10 m is too coarse to measure from.
    fine = np.kron(fill(gnd), np.ones((4, 4))) if place != 'barcelona' else ground_at(X, Y)
    high = np.where(veg > -50, veg - fine, 0); roof = np.where(top > -50, top - fine, 0); high[high > 45] = 0
    # Not the plants of roofs and balconies.
    high[spread(roof > 3.5, 2)] = 0
    # Whose crown each half metre is: that of the nearest trunk, up to 9 m.
    near, whose = np.full(X.shape, 9.0), np.full(X.shape, -1)
    for k, (x, y, _) in enumerate(T):
        j0, j1, i0, i1 = max(0, int(2 * x) - 18), max(0, int(2 * x) + 19), max(0, int(2 * y) - 18), max(0, int(2 * y) + 19)
        d = np.hypot(X[i0:i1, j0:j1] - x, Y[i0:i1, j0:j1] - y); m = d < near[i0:i1, j0:j1]; near[i0:i1, j0:j1][m] = d[m]; whose[i0:i1, j0:j1][m] = k
    if place != 'barcelona': whose[:] = -1
    found = tops(high, spread(whose >= 0, 1) & (near < 6.5) if len(T) else np.zeros(high.shape, bool)); wx, wy = found[:, 0] + E, found[:, 1] + N
    ok = np.hypot(wx - CX, wy - CY) < REACH if REACH else np.ones(len(found), bool)
    if place == 'vilanova':
        i, j = (4567000 - wy).astype(int), (wx - 391000).astype(int); ok &= DARK[np.clip(i, 0, len(DARK) - 1), np.clip(j, 0, DARK.shape[1] - 1)]
        # Nor on the quays and the beach, or where the halls of the works stood.
        ok &= ~works(wx, wy) & (fine[np.clip((2 * found[:, 1]).astype(int), 0, 2 * SIDE - 1), np.clip((2 * found[:, 0]).astype(int), 0, 2 * SIDE - 1)] > 2.6)
    if place == 'costabrava':
        # Not the masts in the harbour, nor the sunshades and bars of the beach.
        out_at = COAST[np.clip(((wy - 4655903 + 4096) / 8192 * len(COAST)).astype(int), 0, len(COAST) - 1), np.clip(((wx - 516963 + 4096) / 8192 * len(COAST)).astype(int), 0, len(COAST) - 1)]
        low = fine[np.clip((2 * found[:, 1]).astype(int), 0, 2 * SIDE - 1), np.clip((2 * found[:, 0]).astype(int), 0, 2 * SIDE - 1)] < 2.6
        ok &= (out_at < 0) & ~(low & (out_at > -115) & (found[:, 2] < 4.5))
        # Nor the walls of the clock tower, the church's and the lighthouse, which the scan has as plants.
        for x, y, r in ((-219.2, 32, 5), (-475.2, 44.4, 4), (1381.1, -783.3, 5)): ok &= np.hypot(wx - 516963 - x, wy - 4655903 - y) > r
    found, wx, wy = found[ok], wx[ok], wy[ok]; kinds = sort_of(wx, wy, found[:, 2]) + 8; first = len(T)
    T = np.concatenate([T, np.stack([found[:, 0], found[:, 1], kinds], 1)])
    for k in range(first, len(T)):
        x, y, _ = T[k]; R = int(min(4 + found[k - first, 2] * 0.45, 13)); j0, j1, i0, i1 = max(0, int(2 * x) - R), int(2 * x) + R + 1, max(0, int(2 * y) - R), int(2 * y) + R + 1
        d = np.hypot(X[i0:i1, j0:j1] - x, Y[i0:i1, j0:j1] - y); m = (d < near[i0:i1, j0:j1]) & (d < R / 2); near[i0:i1, j0:j1][m] = d[m]; whose[i0:i1, j0:j1][m] = k
    out, small = [], 0
    for k, (x, y, kind) in enumerate(T):
        if not (0 <= x < SIDE and 0 <= y < SIDE): continue
        j0, j1, i0, i1 = max(0, int(2 * x) - 18), max(0, int(2 * x) + 19), max(0, int(2 * y) - 18), max(0, int(2 * y) + 19)
        mine = high[i0:i1, j0:j1][(whose[i0:i1, j0:j1] == k) & (high[i0:i1, j0:j1] > 2)]
        if len(mine) < 6 and k >= first: continue
        if len(mine) < 6: h, r, small = 3.6, 1.0, small + 1  # young ones, or planted after the scan
        else: h = float(np.percentile(mine, 96)) + 0.2; r = (len(mine) / 4 / np.pi) ** 0.5 * 1.12
        h = min(h, 27 if k < first else 38); out.append((x, y, h, float(np.clip(r, 0.9, 8.5 if int(kind) % 8 != PALM else 3)), int(kind)))
    o = np.array(out).reshape(-1, 5)
    building = roof > 3.5; b1 = building.reshape(SIDE, 2, SIDE, 2).sum((1, 3)) >= 2
    crowns = (high > 2).reshape(SIDE, 2, SIDE, 2).any((1, 3)); mine = ((whose >= 0) & (near < 9)).reshape(SIDE, 2, SIDE, 2).any((1, 3))
    free = spread(crowns & mine, 2.3) & ~spread(b1, 1)
    if not REACH or place in ('girona', 'tarragona'): return E, N, o, small, ground, free, len(found)
    return E, N, o, small, ground, np.zeros_like(free), len(found)  # nothing to take away: there is no 3D city


def load():
    if place != 'barcelona': return np.zeros((0, 3))
    seen, out = set(), []
    for f in ('viari', 'zona', 'parcs'):
        for q in csv.DictReader(open(f'{lists}/{f}.csv', encoding='utf-8-sig')):
            if not q['x_etrs89'] or q['codi'] in seen: continue
            seen.add(q['codi']); out.append((float(q['x_etrs89']), float(q['y_etrs89']), KINDS.get((q['cat_nom_cientific'].split() or [''])[0], ROUND) + (0 if f == 'viari' else 8)))
    return np.array(out)


def dark():
    """Of the photo of 1956: darker than what is round it."""
    a = np.fromfile(lists, np.uint8).reshape(5000, 5000).astype(np.float32); s = np.pad(a, ((41, 40), (41, 40)), mode='edge').cumsum(0).cumsum(1); n = 81
    mean = (s[n:, n:] - s[:-n, n:] - s[n:, :-n] + s[:-n, :-n]) / 6561; q = np.pad(a, 1, mode='edge'); soft = sum(q[1 + i:5001 + i, 1 + j:5001 + j] for i in (-1, 0, 1) for j in (-1, 0, 1)) / 9
    return around((soft < np.minimum(mean * 0.72, 95)).astype(np.uint8), 1) > 0


def works(x, y):
    """On the halls of the Pirelli works, that are not there any more: middle (pixels of the air photo), size (m) and turn from src/assets.ts."""
    text = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../src/assets.ts')).read(); part = text[text.index('const WORKS:'):]; part = part[:part.index('\n];')]
    halls = re.findall(r"\[(-?[\d.]+), (-?[\d.]+), ([\d.]+), ([\d.]+), (-?[\d.]+), [\d.]+, '", part); assert len(halls) > 9
    x, y, on, north = x - 393222.4, y - 4563628.7, np.zeros(len(x), bool), np.radians(-0.84)
    for px, py, long, wide, turn in np.array(halls, float):
        cx, cy = (px * np.cos(north) + py * np.sin(north)) * 500 / 1400, (px * np.sin(north) - py * np.cos(north)) * 500 / 1400; a = np.radians(turn) + north
        on |= (abs((x - cx) * np.cos(a) + (y - cy) * np.sin(a)) < long / 2 + 2) & (abs((y - cy) * np.cos(a) - (x - cx) * np.sin(a)) < wide / 2 + 2)
    return on


def outlines():
    """Heights of the houses of Sant Feliu, by square metres, as the photo has them."""
    d, i, H = np.fromfile(f'{ROOT}/public/towns/guixols.bin', np.int16), 0, np.zeros((4000, 5000), np.float32)
    while i < len(d):
        n, m, tall = int(d[i]), int(d[i + 1]), d[i + 5] / 10; c = d[i + 6 + 3 * m:i + 6 + 3 * m + 3 * n].reshape(-1, 3)[:, :2] / 10 + [2909.2, 1017.8]; i += 6 + 3 * m + 3 * n
        lo, hi = np.floor(c.min(0)).astype(int), np.ceil(c.max(0)).astype(int)
        if lo.min() < 0 or hi[0] >= 5000 or hi[1] >= 4000: continue
        X, Y = np.meshgrid(np.arange(lo[0], hi[0]) + 0.5, np.arange(lo[1], hi[1]) + 0.5); r = np.zeros(X.shape, bool)
        for (x1, y1), (x2, y2) in zip(c, np.roll(c, -1, 0)):
            if y1 != y2: r ^= ((y1 > Y) != (y2 > Y)) & (X < (x2 - x1) * (Y - y1) / (y2 - y1) + x1)
        q = H[lo[1]:hi[1], lo[0]:hi[0]]; q[r] = np.maximum(q[r], tall)
    return H


def mean(a, r):
    n = 2 * r + 1; s = np.pad(a.astype(np.float64), ((r + 1, r), (r + 1, r)), mode='edge').cumsum(0).cumsum(1)
    return (s[n:, n:] - s[:-n, n:] - s[n:, :-n] + s[:-n, :-n]) / n ** 2


# The avenues of Sant Feliu, as seen in the photo: from, to (UTM less 502000 and 4625000, m), rows, and how far these are from the middle.
AVENUES = [((388, 328), (534, 446), (-4, 4)), ((540, 451), (624, 508), (0,)), ((402, 302), (665, 511), (-4.5, 4.5)),  # the promenade
           ((403, 568), (508, 458), (-5.5, 5.5)), ((610, 592), (638, 554), (-4, 4))]  # the Rambla, and the square at its other end
MARKET = (502386, 4625398, 37)  # open ground full of stalls


def coast(name):
    """The game's map of the sea (build-water.py): metres from the shore, more than 0 in the water; rows from the south."""
    raw = f'{heights}/water.raw'; subprocess.run(['gdal_translate', '-q', '-of', 'ENVI', '-b', '1', '-ot', 'Byte', f'{ROOT}/public/water/{name}.png', raw], check=True)
    a = np.fromfile(raw, np.uint8); n = round(len(a) ** 0.5); return a.reshape(n, n).astype(np.float32) - 128


def shore():
    """Metres to the sea, less than 0 in it; the same map as the game's (build-water.py), on the squares of the photo."""
    a = -coast('guixols'); step = 8192 / len(a)
    i, j = ((np.arange(4000) + 0.5 - 1017.8 + 4096) / step).astype(int), ((np.arange(5000) + 0.5 - 2909.2 + 4096) / step).astype(int)
    return a[i][:, j]


def photographed():
    """The trees of Sant Feliu, and the squares for the file. Rows from the south."""
    a = np.fromfile(lists, np.uint8).reshape(4000, 5000)[::-1].astype(np.float32); H = outlines()
    land = np.fromfile(f'{heights}/gnd-guixols.raw', np.float32).reshape(4300, 6000)[::-1][500:4500, 1000:6000]; land = np.pad(land, ((0, 4000 - len(land)), (0, 0)), mode='edge')
    # The photo lies some 5 m to the south of the land registry; the shade falls to the north and a little to the east. Both fitted to the houses.
    OFF, AZ, SLOPE = 5, np.radians(30), 0.75; seen = np.roll(H, -OFF, 0); house = seen > 0; shade = house.copy()
    for t in range(1, 17): shade |= np.roll(seen, (round(t * np.cos(AZ)), round(t * np.sin(AZ))), (0, 1)) > t * SLOPE - 0.7
    soft, wide, town = mean(a, 1), mean(a, 40), mean(house, 30)
    dark = (soft < np.minimum(wide * 0.72, 95)) | ((soft < 74) & (wide < 88))
    # In 1956 the sea came further up the beach than on the map: its dark water, followed inwards.
    far = shore(); sea, water = far <= 0, (soft < 125) & (land < 5) & (far < 50)
    for _ in range(50): q = np.pad(sea, 1); sea = sea | ((q[:-2, 1:-1] | q[2:, 1:-1] | q[1:-1, :-2] | q[1:-1, 2:]) & water)
    dark &= ~shade & ~spread(house, 1.5) & (far > 9) & ~spread(sea, 4)
    deep, left = np.zeros(a.shape, np.int8), dark
    while left.any() and deep.max() < 6:  # how far in from the edge of the spot, m
        deep += left; q = np.pad(left, 1); left = left & q[:-2, 1:-1] & q[2:, 1:-1] & q[1:-1, :-2] & q[1:-1, 2:]
    # Among the houses a narrow strip is a street in the shade of one that is not in the file.
    i, j = np.nonzero(deep >= np.where(town > 0.12, 3, 2)); luck = np.random.default_rng(1938).random(len(i))
    ok = np.hypot(j + 500000 - CX, i + 4624000 - CY) < REACH; i, j, luck = i[ok], j[ok], luck[ok]; taken = np.zeros(a.shape, bool); T = []
    X, Y = np.meshgrid(np.arange(5000) + 0.5, np.arange(4000) + 0.5); taken |= np.hypot(X + 500000 - MARKET[0], Y + 4624000 - MARKET[1]) < MARKET[2]
    dice = np.random.default_rng(1956)
    for p, q, rows in AVENUES:
        p, q = np.array(p) + [2000.0, 1000], np.array(q) + [2000.0, 1000]; long = np.hypot(*(q - p)); e = (q - p) / long; n = np.array([-e[1], e[0]])
        u, v = (X - p[0]) * e[0] + (Y - p[1]) * e[1], (X - p[0]) * n[0] + (Y - p[1]) * n[1]; taken |= (u > -4) & (u < long + 4) & (abs(v) < max(rows) + 7)
        for side in rows:
            for t in np.arange(3, long, 7.5):
                x, y = p + e * t + n * side + dice.uniform(-0.4, 0.4, 2)
                if H[int(y), int(x)] == 0: T.append((x, y, 11 + dice.random() * 2.5, 3.7 + dice.random() * 0.7, PLANE + 8))
    for k in np.argsort(-(np.minimum(deep[i, j], 4) + 0.9 * luck)):
        y, x = i[k], j[k]
        if taken[y, x]: continue
        r = min(deep[y, x] * 1.05 + 0.6 * luck[k] * 1.5, 4.6); far = int(round(1.55 * r)); taken[max(0, y - far):y + far + 1, max(0, x - far):x + far + 1] = True
        crowd = min(town[y, x] / 0.12, 1); up = y + 0.5 + OFF * crowd  # to where the houses stand, in the town
        if H[int(up), x] > 0: continue
        street = town[y, x] > 0.05; kind = (PLANE if r > 2.6 else ROUND) if street else PINE if luck[k] * 7 % 1 < 0.45 else ROUND
        T.append((x + 0.5, up, (4.2 if kind == PLANE else 2.6) + r * (1.9 if kind != ROUND else 1.35) + luck[k] * 1.5, r, kind + 8))
    T = np.array(T); done = []
    for e in range(5):
        for n in range(4):
            m = (T[:, 0] // SIDE == e) & (T[:, 1] // SIDE == n)
            if not m.any(): continue
            at = np.minimum(np.arange(0, SIDE + 1, CELL), SIDE); g = np.maximum(land[np.minimum(at + n * SIDE, 3999)][:, np.minimum(at + e * SIDE, 4999)], 0)
            done.append((500000 + e * SIDE, 4624000 + n * SIDE, T[m] - [e * SIDE, n * SIDE, 0, 0, 0], 0, g, np.zeros((SIDE, SIDE), bool), int(m.sum())))
    return done


def replaced(done):
    """The squares of the file there is, with those of `done` instead of its own."""
    b = gzip.open(f'{ROOT}/public/trees/{place}.bin').read(); n = int(np.frombuffer(b, '<i4', 1)[0]); head = np.frombuffer(b, '<i4', n * 3, 4).reshape(n, 3)
    first = np.cumsum([0, *head[:, 2]]); m = first[-1]; o = 4 + n * 12; cols = []
    for t, by in (('<u2', 50), ('<u2', 50), ('u1', 5), ('u1', 10), ('u1', 1)): cols.append(np.frombuffer(b, t, m, o) / by); o += m * np.dtype(t).itemsize
    o += o % 2; T = np.stack(cols, 1); G = SIDE // CELL + 1; new = {(q[0] // 1000, q[1] // 1000): q for q in done}
    out = []
    for i, (e, k, _) in enumerate(head):
        ground = np.frombuffer(b, '<i2', G * G, o + i * G * G * 2).astype(int).cumsum().reshape(G, G) / 20
        free = np.unpackbits(np.frombuffer(b, 'u1', SIDE * SIDE // 8, o + n * G * G * 2 + i * SIDE * SIDE // 8), bitorder='little').reshape(SIDE, SIDE)
        out.append(new.pop((int(e), int(k)), None) or (int(e) * 1000, int(k) * 1000, T[first[i]:first[i + 1]], 0, ground, free, 0))
    return out + list(new.values())


EVERY = load()  # each worker reads them
COAST = coast(place) if place == 'costabrava' and __name__ == '__main__' else np.fromfile(f'{heights}/water.raw', np.uint8).reshape(2048, 2048).astype(np.float32) - 128 if place == 'costabrava' else None
DARK = dark() if place == 'vilanova' else None
if __name__ == '__main__':
    if place == 'guixols': tiles = []
    else: tiles = sorted(os.path.basename(f)[:6] for f in glob.glob(f'{heights}/*_gnd.raw') if os.path.exists(f'{heights}/{os.path.basename(f)[:6]}.ok'))
    if REACH: tiles = [t for t in tiles if np.hypot(int(t[:3]) * 1000 + 500 - CX, 4000500 + int(t[3:]) * 1000 - CY) < REACH + 710]
    elif place == 'barcelona': tiles = [t for t in tiles if np.hypot(EVERY[:, 0] - int(t[:3]) * 1000 - 500, EVERY[:, 1] - 4000500 - int(t[3:]) * 1000).min() < 600]
    if place == 'guixols': done = photographed()
    else:
        with Pool(6) as pool: done = [q for q in pool.map(square, tiles, chunksize=1) if len(q[2])]
    if ONLY: done = replaced(done)
    o = np.concatenate([q[2] for q in done]); sort = o[:, 4] % 8
    for k in np.unique(sort).astype(int): print(['plane', 'airy', 'round', 'palm', 'pine', 'fir'][k], int((sort == k).sum()), 'height', np.percentile(o[sort == k][:, 2], [5, 50, 95]).round(1), 'radius', np.percentile(o[sort == k][:, 3], [5, 50, 95]).round(1))
    print(len(done), 'squares,', len(o), 'trees of', len(EVERY), ',', sum(q[3] for q in done), 'without a crown in the scan;', sum(q[6] for q in done), 'in no list; most in a square', max(len(q[2]) for q in done))
    out = np.array([len(done)] + [v for q in done for v in (q[0] // 1000, q[1] // 1000, len(q[2]))], '<i4').tobytes()
    for k, by, t in ((0, 50, '<u2'), (1, 50, '<u2'), (2, 5, 'u1'), (3, 10, 'u1'), (4, 1, 'u1')): out += np.minimum((o[:, k] * by).round(), 255 if t == 'u1' else 65535).astype(t).tobytes()
    if len(out) % 2: out += b'\0'
    for q in done: out += np.diff((q[4].ravel() * 20).round().astype(int), prepend=0).astype('<i2').tobytes()
    for q in done: out += np.packbits(q[5], axis=1, bitorder='little').tobytes()
    os.makedirs(f'{ROOT}/public/trees', exist_ok=True)
    with open(f'{ROOT}/public/trees/{place}.bin', 'wb') as f: f.write(gzip.compress(out, 9, mtime=0))
    print(len(out), 'bytes,', os.path.getsize(f'{ROOT}/public/trees/{place}.bin'), 'packed')
