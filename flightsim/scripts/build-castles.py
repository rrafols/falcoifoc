#!/usr/bin/env python3
"""Castles in 3D: the shape that the ICGC's LiDAR saw from above, half a metre fine, which the terrain takes instead of its own heights.

  python3 scripts/build-castles.py <folder for the LiDAR> [castle…]     needs PDAL and NumPy; downloads the tiles that aren't there (about 300 MB each)

Writes public/castles/<castle>.bin, packed with gzip (not called .gz, or some servers would unpack it): int16, cm over `base`, row by row from the north-west; and public/castles/index.json. Without the trees:
they would be lumps. Where there are only trees, the ground below them.
"""
import gzip, json, struct, subprocess, sys
from pathlib import Path
import numpy as np

# West, south, east, north (EPSG:25831, m), and the colour of its stone.
CASTLES = {
    'cardona': ((390840, 4641000, 391170, 4641215), '#b39a78'),
}
STEP = 0.5
# 2, 8, 75: ground. 6: buildings. 1, 76, 77: unclassified and others, mostly walls. 3: low, and the tops of many walls too.
SOLID = (1, 2, 3, 6, 8, 75, 76, 77)
BASE = 'https://datacloud.icgc.cat/datacloud/lidar-territorial/laz_unzip'


def points(folder, box):
    w, s, e, n = box
    out = []
    for x in range(int(w // 1000), int((e - 0.01) // 1000) + 1):
        for y in range(int(s // 1000), int((n - 0.01) // 1000) + 1):
            name = f'lidar-territorial-v3r1-full1km{x}{y % 1000:03d}-2021-2023.laz'
            laz = folder / name
            if not laz.exists():
                part = laz.with_suffix('.part')
                subprocess.run(['curl', '-fsS', '-C', '-', '-o', part, f'{BASE}/full10km{x // 10}{y // 10 % 100:02d}/{name}'], check=True)
                part.rename(laz)
            las = folder / 'crop.las'
            subprocess.run(['pdal', 'translate', laz, las, 'crop', f'--filters.crop.bounds=([{w - 2},{e + 2}],[{s - 2},{n + 2}])'], check=True, stderr=subprocess.DEVNULL)
            f = las.read_bytes()
            las.unlink()
            start, size, count = struct.unpack_from('<I', f, 96)[0], struct.unpack_from('<H', f, 105)[0], struct.unpack_from('<Q', f, 247)[0]
            if not count:
                continue
            rows = np.frombuffer(f, np.uint8, count * size, start).reshape(count, size)
            out.append((rows[:, :12].copy().view('<i4') * np.array(struct.unpack_from('<3d', f, 131)) + np.array(struct.unpack_from('<3d', f, 155)), rows[:, 16]))
    return np.concatenate([p for p, _ in out]), np.concatenate([c for _, c in out])


def around(a):
    """The eight cells next to each, as layers."""
    p = np.pad(a, 1, mode='edge')
    h, w = a.shape
    return np.stack([p[1 + j:1 + j + h, 1 + i:1 + i + w] for j in (-1, 0, 1) for i in (-1, 0, 1) if i or j])


def build(folder, name, box, stone):
    w, s, e, n = box
    p, c = points(folder, box)
    p = p[np.isin(c, SOLID)]
    W, H = round((e - w) / STEP), round((n - s) / STEP)
    i, j = np.floor((p[:, 0] - w) / STEP).astype(int), np.floor((n - p[:, 1]) / STEP).astype(int)
    k = (i >= 0) & (i < W) & (j >= 0) & (j < H)
    z = np.full(W * H, -np.inf)
    np.maximum.at(z, j[k] * W + i[k], p[k, 2])
    z = z.reshape(H, W)
    z[~np.isfinite(z)] = np.nan
    empty = np.isnan(z).mean()
    while np.isnan(z).any():
        near = around(z)
        some = np.isnan(z) & ~np.isnan(near).all(0)
        z[some] = np.nanmean(near[:, some], 0)
    # Lamps, wires and birds: what stands over all but two of its neighbours.
    z = np.minimum(z, np.sort(around(z), 0)[-3] + 0.3)
    base = float(np.floor(z.min()))
    data = np.round((z - base) * 100).astype('<i2').tobytes()
    out = Path(__file__).parent.parent / 'public/castles'
    out.mkdir(exist_ok=True)
    (out / f'{name}.bin').write_bytes(gzip.compress(data, 9, mtime=0))
    print(f'{name}: {W} × {H}, {z.min():.0f} to {z.max():.0f} m, {empty:.1%} filled in, {(out / f"{name}.bin").stat().st_size / 1000:.0f} kB')
    return {'name': name, 'width': W, 'height': H, 'resolution': STEP, 'originE': w, 'originN': n, 'base': base, 'stone': stone}


folder = Path(sys.argv[1])
index = Path(__file__).parent.parent / 'public/castles/index.json'
have = {c['name']: c for c in json.loads(index.read_text())} if index.exists() else {}
for name in sys.argv[2:] or CASTLES:
    have[name] = build(folder, name, *CASTLES[name])
index.write_text('[\n' + ',\n'.join(json.dumps(have[k]) for k in CASTLES if k in have) + '\n]\n')
