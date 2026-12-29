#!/usr/bin/env python3
"""Where the water is, for places that lie so low that heights don't tell: public/water/<place>.png, read by src/water.ts.

  python3 scripts/build-water.py delta <directory with the .json answers of Overpass>

They hold natural=coastline and natural=water of OpenStreetMap (ways and relations, `out geom`), for more than the area.
Red: distance to the shore, 128 + metres, more than that in the water. Green: above 128 where the water is a river or a lagoon, not the open sea.
The first row is the southernmost.
"""
import glob, json, math, os, re, struct, sys, zlib
import numpy as np

place, source = sys.argv[1:3]
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
CENTRE = {'delta': (40.72, 0.862), 'costabrava': (42.055, 3.205), 'guixols': (41.777, 3.035), 'mallorca': (39.558, 3.365)}[place]
HALF, SIZE = 4096, 4096  # m, and pixels while it is worked out; half as many are written
CELL = 2 * HALF / SIZE

# The same projection as the buildings.
exec(re.search(r'def utm\(.*?\n\n', open(os.path.join(ROOT, 'scripts/build-towns.py')).read(), re.S).group(0))
E0, N0 = utm(*CENTRE)


def pixels(points):
    return [((e - E0 + HALF) / CELL, (n - N0 + HALF) / CELL) for e, n in (utm(p['lat'], p['lon']) for p in points)]


def fill(rings):
    """What is inside an odd number of the rings (closed lines)."""
    flips = np.zeros((SIZE, SIZE + 1), np.uint8)
    for ring in rings:
        for (x0, y0), (x1, y1) in zip(ring, ring[1:]):
            if y0 == y1: continue
            if y0 > y1: x0, y0, x1, y1 = x1, y1, x0, y0
            rows = np.arange(max(0, math.ceil(y0 - 0.5)), min(SIZE, math.ceil(y1 - 0.5)))
            if len(rows):
                x = x0 + (rows + 0.5 - y0) * (x1 - x0) / (y1 - y0)
                np.add.at(flips, (rows, np.clip(np.ceil(x - 0.5), 0, SIZE).astype(int)), 1)
    return (np.cumsum(flips, 1, dtype=np.int64)[:, :SIZE] & 1).astype(bool)


def chains(lines, turn=False):
    """Joins lines end to end; with `turn`, whichever way each was drawn."""
    lines, done = [list(l) for l in lines], []
    while lines:
        c = lines.pop(); again = True
        while again and c[0] != c[-1]:
            again = False
            for i, l in enumerate(lines):
                if l[0] == c[-1]: c += l[1:]
                elif l[-1] == c[0]: c = l[:-1] + c
                elif turn and l[-1] == c[-1]: c += l[-2::-1]
                elif turn and l[0] == c[0]: c = l[:0:-1] + c
                else: continue
                lines.pop(i); again = True; break
        done.append(c)
    return done


things = {}
for f in glob.glob(source + '/*.json'):
    for e in json.load(open(f))['elements']:
        if e['type'] == 'way' or 'members' in e: things[e['type'], e['id']] = e
coast = [e['geometry'] for e in things.values() if e.get('tags', {}).get('natural') == 'coastline']
land = chains([[(p['lat'], p['lon']) for p in g] for g in coast])
rings = []
for c in land:
    p = pixels([{'lat': a, 'lon': b} for a, b in c])
    if p[0] != p[-1]:
        print('open coast from', c[0], 'to', c[-1], len(c), 'points')
        # The mainland is to the west: closed far out there.
        p = p + [(-9 * SIZE, p[-1][1]), (-9 * SIZE, p[0][1]), p[0]]
    rings.append(p)
sea = ~fill(rings)
fresh = np.zeros_like(sea)
for e in things.values():
    if e.get('tags', {}).get('natural') != 'water': continue
    lines = [e['geometry']] if e['type'] == 'way' else [m['geometry'] for m in e['members'] if m['type'] == 'way' and m.get('geometry')]
    whole = chains([[(p['lat'], p['lon']) for p in l] for l in lines], True)
    bad = [c for c in whole if c[0] != c[-1]]
    if bad: print('not closed', e['id'], e['tags'].get('name'), len(bad)); whole = [c for c in whole if c[0] == c[-1]]
    fresh |= fill([pixels([{'lat': a, 'lon': b} for a, b in c]) for c in whole])
water = sea | fresh


def distance(to):
    """Metres to the nearest pixel of `to`, up to 130."""
    reach = int(130 / CELL)
    across = np.full(to.shape, 9999, np.int32)
    for side in (1, -1):
        d = np.full(SIZE, 9999, np.int32)
        for i in range(SIZE)[::side]:
            d = np.where(to[:, i], 0, d + 1); across[:, i] = np.minimum(across[:, i], d)
    across = np.minimum(across, 9999).astype(np.float32) ** 2
    best = across.copy()
    for k in range(1, reach + 1):
        best[k:] = np.minimum(best[k:], across[:-k] + k * k)
        best[:-k] = np.minimum(best[:-k], across[k:] + k * k)
    return np.minimum(np.sqrt(best), reach) * CELL


def still():
    """Sea that the waves don't reach: behind a passage less than 250 m wide."""
    k = 8
    wide = (distance(~sea) > 125).reshape(SIZE // k, k, SIZE // k, k).all((1, 3))
    open_, n = np.zeros_like(wide), 0
    open_[:, -1] = wide[:, -1]
    while open_.sum() != n:
        n = open_.sum()
        for _ in range(8):
            g = open_.copy(); g[1:] |= open_[:-1]; g[:-1] |= open_[1:]; g[:, 1:] |= open_[:, :-1]; g[:, :-1] |= open_[:, 1:]
            open_ = g & wide
    return sea & (distance(open_.repeat(k, 0).repeat(k, 1)) > 128)


fresh |= still()
shore = distance(~water) - distance(water)
half = lambda a: a.reshape(SIZE // 2, 2, SIZE // 2, 2).mean((1, 3))
red = np.clip(np.round(128 + half(shore)), 0, 255).astype(np.uint8)
# Whichever kind of water is nearer, also a little inland, so that nothing changes at the shore itself.
green = np.clip(np.round(128 + half(np.clip(distance(sea & ~fresh) - distance(fresh), -127, 127))), 0, 255).astype(np.uint8)
print(f'water {water.mean():.0%}, of it the open sea {(sea & ~fresh).sum() / water.sum():.0%}')
raw = np.zeros((SIZE // 2, 1 + 3 * (SIZE // 2)), np.uint8)
raw[:, 1::3], raw[:, 2::3] = red, green
raw[1:, 1:] -= raw[:-1, 1:].copy()  # each row as the difference to the one before, which packs better
raw[1:, 0] = 2
chunk = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d))
out = os.path.join(ROOT, 'public/water', place + '.png')
os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, 'wb') as f:
    f.write(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', SIZE // 2, SIZE // 2, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(raw.tobytes(), 9)) + chunk(b'IEND', b''))
print(out, os.path.getsize(out) // 1000, 'kB')
