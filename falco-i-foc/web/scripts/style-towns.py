#!/usr/bin/env python3
"""Tells the houses of Vilanova apart by their use and age: writes only the style in public/towns/vilanova.bin, after build-towns.py.

  python3 scripts/style-towns.py <building.gml> <buildingpart.gml>

Source: INSPIRE buildings, Dirección General del Catastro (Ministerio de Hacienda), transformed. The seed of a house is made from the
reference of its parcel, and its place says which one, if several have the same. The styles are those of src/town.ts; which works are
of brick is invented. Large works with a flat roof of one floor are cut into bays, each a building of the file: teeth with glass to the
north, or a row of gables on the smaller ones. Those roofs are invented too, about the height that was measured. Run it on a file just made
by build-towns.py: it stops if there are styles in it already. Houses newer than 1956, that stand for those that were there, stay plain old ones."""
import os, re, sys
from collections import Counter, defaultdict
import numpy as np

HOUSE, BRICK, WORKS, SHED, FARM, CIVIC, LATER = 0, 1, 2, 5, 7, 8, 9
NAMES = {0: 'old house', 1: 'brick works', 2: 'works', 5: 'shed', 7: 'farm', 8: 'public', 9: 'house of 1920-56'}
X0, Y0 = 393222.415, 4563628.734  # the middle of the battle, as build-towns.py has it
FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../public/towns/vilanova.bin')


def features(path, tag):
    end, rest = f'</bu-ext2d:{tag}>', ''
    with open(path, encoding='latin1') as f:
        while chunk := f.read(1 << 24):
            *whole, rest = (rest + chunk).split(end)
            yield from whole


def style(year, use, size, floors, seed):
    if not 1000 < year <= 1956: return HOUSE
    if use == '3_industrial': return SHED if size < 60 else BRICK if seed % 3 == 0 else WORKS
    if use == '2_agriculture': return FARM
    if use == '4_3_publicServices': return CIVIC if size >= 60 else HOUSE
    # Markets, garages and stores: too wide for a house of one floor.
    if use in ('4_2_retail', '4_1_office') and floors == 1 and size > 250: return WORKS
    return LATER if year >= 1920 else HOUSE


def split(p, c, above, cut):
    """The pieces of an outline [across, along, wall] on one side of across = c; `cut` is the wall along the line. c is on no corner."""
    ring, side = [], [(q[0] > c) == above for q in p]
    for i, q in enumerate(p):
        ring.append((*q, side[i], False)); b = p[(i + 1) % len(p)]
        if side[i] != side[(i + 1) % len(p)]: ring.append((c, q[1] + (b[1] - q[1]) * (c - q[0]) / (b[0] - q[0]), q[2], side[i], True))
    cross = sorted((k for k, q in enumerate(ring) if q[4]), key=lambda k: ring[k][1])
    if not cross: return [p] if side[0] else []
    other = {}
    for a, b in zip(cross[::2], cross[1::2]): other[a], other[b] = b, a
    made, left = [], {k for k in cross if not ring[k][3]}  # where the outline comes in
    while left:
        start = k = min(left); piece = []
        while True:
            left.discard(k); piece.append(ring[k][:3]); k = (k + 1) % len(ring)
            while not ring[k][4]: piece.append(ring[k][:3]); k = (k + 1) % len(ring)
            piece.append((*ring[k][:2], cut)); k = other[k]
            if k == start: break
        made.append(piece)
    return made


def spread(p):
    u, w = np.array([q[:2] for q in p]).T
    return abs(np.sum(u * np.roll(w, -1) - np.roll(u, -1) * w)) / 2


def bays(c, walls, tall, size):
    """Outlines and planes of the bays of a hall, across its longest wall or along it: whichever looks more to the north."""
    d = np.roll(c, -1, 0) - c; k = int(np.argmax(np.hypot(*d.T))); e = d[k] / np.hypot(*d[k])
    n = max((e, -e, np.array([-e[1], e[0]]), np.array([e[1], -e[0]])), key=lambda v: v[1]); t = np.array([n[1], -n[0]])
    # Seen along (n, t) an outline turns the other way; that changes nothing in split().
    p = [(float(q @ n), float(q @ t), int(f)) for q, f in zip(c, walls)]; us = [q[0] for q in p]; lo, hi = min(us), max(us)
    teeth = size > 900; many = max(round((hi - lo) / (7 if teeth else 11)), 1); wide = (hi - lo) / many; rise = wide * (0.36 if teeth else 0.16)
    cuts = [lo + wide * i for i in range(1, many)]
    for i in range(len(cuts)):
        while min(abs(u - cuts[i]) for u in us) < 0.06: cuts[i] += 0.05
    edges = [lo, *cuts, hi]; base = max(tall - rise / 2, 3.2)
    for i in range(many):
        some = [p]
        if i: some = [q for s in some for q in split(s, edges[i], True, 0)]
        if i < many - 1: some = [q for s in some for q in split(s, edges[i + 1], False, 2 if teeth else 0)]
        for q in some:
            if spread(q) < 0.5: continue
            at = np.round([(u * n + w * t) * 10 for u, w, _ in q]).astype(int); u0 = float(at[0] @ n) / 10; s = rise / wide * (1 if teeth else 2)
            # Up to the north; or up to the middle and down again.
            planes = [(s * n[0], s * n[1], base + s * (u0 - edges[i]))]
            if not teeth: planes.append((-s * n[0], -s * n[1], base + s * (edges[i + 1] - u0)))
            yield at, [f for *_, f in q], planes, base + rise / 2


def church(out):
    """The church of Sant Antoni Abat, whose walls the heights had lost (3.9 m), and its tower, that stands apart.

    The tower is 52.4 m high with the angel, on a square of 8.65 m (campaners.com); square below, then of eight sides, narrower at each
    floor, as in a photo of the 1920s. The heights of its floors are read off that photo, and that of the nave is a guess."""
    at, ground = np.array([-190.2, 1104.3]), None
    i = 0
    while i < len(out):
        n, m = out[i], out[i + 1]; c = np.array(out[i + 6 + 3 * m:i + 6 + 3 * m + 3 * n]).reshape(-1, 3)[:, :2] / 10
        if n == 18 and np.hypot(*(c.mean(0) - [-198, 1078])) < 3: out[i + 2] = CIVIC; out[i + 5] = 80; out[i + 6:i + 9] = [0, 0, 80]; ground = out[i + 4]
        i += 6 + 3 * m + 3 * n
    assert ground, 'no church'
    turn = np.arctan2(1.1, 6.9)
    # The nave over the chapels, and the transept: where they are is a guess too.
    e, f = np.array([np.cos(turn), np.sin(turn)]), np.array([-np.sin(turn), np.cos(turn)])
    for mid, wide, long, top, lie in ((np.array([-196, 1056]), 15, 58, 15, 0), (np.array([-196, 1056]) - 12 * f, 13, 34, 14.5, 1)):
        a, b = (e, f) if not lie else (f, -e); q = np.round(np.array([mid - a * wide / 2 - b * long / 2, mid + a * wide / 2 - b * long / 2, mid + a * wide / 2 + b * long / 2, mid - a * wide / 2 + b * long / 2]) * 10).astype(int)
        s = 0.45; out += [4, 2, CIVIC, 777, ground, round((top + s * wide / 4) * 10)]
        for g, h in ((a, top), (-a, top + s * wide)): out += [round(s * g[0] * 1000), round(s * g[1] * 1000), round(h * 10)]
        for x, y in q: out += [int(x), int(y), 1]
    for sides, r, top, pointed in ((4, 4.32, 20, 0), (8, 4.3, 33, 0), (8, 3.7, 42, 0), (8, 2.4, 46.5, 0), (8, 2.0, 51, 1.9)):
        a = turn + (np.arange(sides) + 0.5) * 2 * np.pi / sides; c = at + r / np.cos(np.pi / sides) * np.stack([np.cos(a), np.sin(a)], 1); q = np.round(c * 10).astype(int); planes = []
        if pointed:
            for k in range(sides):
                n = np.array([np.cos(turn + k * 2 * np.pi / sides), np.sin(turn + k * 2 * np.pi / sides)]); planes.append((-pointed * n[0], -pointed * n[1], top - pointed * float((q[0] / 10 - at) @ n)))
        else: planes.append((0, 0, top))
        out += [sides, len(planes), CIVIC, 777, ground, round(top * 10)]
        for x, y, h in planes: out += [round(x * 1000), round(y * 1000), round(h * 10)]
        for x, y in q: out += [int(x), int(y), 1 if 30 < top < 47 else 0]


known = {}
for t in features(sys.argv[1], 'Building'):
    k = re.search(r'gml:id="ES\.SDGC\.BU\.(\w+)"', t); y = re.search(r'dateOfConstruction>.*?beginning>(\d+)', t, re.S); u = re.search(r'currentUse>([^<]+)<', t)
    if k: known[k[1]] = (int(y[1]) if y else 0, u[1].strip() if u else '')
parts = defaultdict(list)
for t in features(sys.argv[2], 'BuildingPart'):
    k = re.search(r'gml:id="ES\.SDGC\.BU\.(\w+?)_part\d+"', t); n = re.search(r'numberOfFloorsAboveGround>(\d+)<', t); line = re.search(r'<gml:posList[^>]*>([^<]+)<', t)
    if not (k and n and line and int(n[1]) > 0 and k[1] in known): continue
    p = np.array(line[1].split(), float).reshape(-1, 2) - [X0, Y0]
    parts[int(k[1][:7], 36) % 30000].append((*(p.min(0) + p.max(0)) / 2, int(n[1]), k[1]))

data, i, found, area, lost = np.fromfile(FILE, np.int16), 0, Counter(), Counter(), 0
out, halls, made, ground = [], 0, 0, [0, 0]
k = 0
while k < len(data):
    if data[k + 2]: sys.exit('There are styles in it already: make it again with build-towns.py first.')
    k += 6 + 3 * int(data[k + 1]) + 3 * int(data[k])
while i < len(data):
    n, m, seed = int(data[i]), int(data[i + 1]), int(data[i + 3]); c = data[i + 6 + 3 * m:i + 6 + 3 * m + 3 * n].reshape(-1, 3)[:, :2] / 10
    x, y = c.T; size = abs(np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y)) / 2; mid = (c.min(0) + c.max(0)) / 2
    near = min(((np.hypot(a - mid[0], b - mid[1]), f, k) for a, b, f, k in parts[seed]), default=(99, 0, ''))
    s = HOUSE
    if near[0] < 2.5: s = style(*known[near[2]], size, near[1], seed)
    else: lost += 1
    found[NAMES[s]] += 1; area[NAMES[s]] += round(size); end = i + 6 + 3 * m + 3 * n; one = data[i:end].tolist(); one[2] = s; i = end
    planes = one[6:6 + 3 * m]
    if s in (WORKS, BRICK) and m == 1 and not any(planes[:2]) and near[1] == 1 and size > 350 and one[5] < 120:
        halls += 1; ground[0] += size
        for at, walls, slopes, tall in bays(c, one[8 + 3 * m::3], planes[2] / 10, size):
            out += [len(at), len(slopes), s, seed, one[4], round(tall * 10)]; made += 1
            for a, b, h in slopes: out += [round(a * 1000), round(b * 1000), round(h * 10)]
            for q, f in zip(at, walls): out += [int(q[0]), int(q[1]), f]
            x, y = at.T / 10; ground[1] += abs(np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y)) / 2
    else: out += one
assert abs(ground[0] - ground[1]) < 0.01 * ground[0] + 1, ground
church(out)
np.array(out, np.int16).tofile(FILE)
for k, v in found.most_common(): print(f'{v:5} {k}, {area[k]} m²')
print(sum(found.values()), 'in all;', lost, 'not found in the cadastre, left as old houses')
print(halls, 'halls in', made, 'bays,', round(ground[0]), 'm², and', round(ground[1]), 'm² once cut;', 2 * len(out), 'bytes')
