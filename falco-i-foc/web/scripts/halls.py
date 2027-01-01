"""What the towns of the cadastre have in common: the kind of each building by its use and age, and large works cut into bays.

Used by build-towns.py (guixols) and style-towns.py (vilanova). The styles are those of src/town.ts."""
import numpy as np

HOUSE, BRICK, WORKS, SHED, FARM, CIVIC, LATER = 0, 1, 2, 5, 7, 8, 9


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
