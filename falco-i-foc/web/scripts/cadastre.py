"""Reads the buildings of the Spanish cadastre (INSPIRE BU.BUILDING and BU.BUILDINGPART, GML in UTM 31N).

  python3 scripts/cadastre.py <building.gml> <buildingpart.gml> <out.npz> [parts]

Arrays in the file: `at` [rings + 1] (where each ring starts in `xy`), `xy` [points, 2] (closed rings, outer ones counter-clockwise, holes
clockwise), and of each ring `owner` (its building), `hole`; of each building `year` (0: unknown), `use` (index in USES) and `floors`.
With `parts`, also the outline of each part above ground, `part_at` and `part_xy`, and its `part_floors` and `part_owner`."""
import re, sys
import numpy as np

USES = ['1_residential', '2_agriculture', '3_industrial', '4_1_office', '4_2_retail', '4_3_publicServices']


def features(path, tag):
    """The text of each feature, without holding the whole file."""
    end, rest = f'</bu-ext2d:{tag}>', ''
    with open(path, encoding='utf-8', errors='replace') as f:
        while chunk := f.read(1 << 24):
            *whole, rest = (rest + chunk).split(end)
            yield from whole


def turn(p):
    x, y = p[:, 0], p[:, 1]
    return np.sum(x[:-1] * y[1:] - x[1:] * y[:-1]) / 2


if __name__ == '__main__':
    buildings, parts, out = sys.argv[1:4]; keep = sys.argv[4:] == ['parts']; pieces = []
    floors, ident = {}, re.compile(r'gml:id="ES\.SDGC\.BU\.(\w+?)(?:_part\d+)?"')
    for t in features(parts, 'BuildingPart'):
        n = re.search(r'numberOfFloorsAboveGround>(\d+)<', t)
        k = ident.search(t)
        if n and k: floors[k[1]] = max(floors.get(k[1], 0), int(n[1]))
        line = keep and n and k and int(n[1]) > 0 and re.search(r'<gml:exterior>.*?<gml:posList[^>]*>([^<]+)<', t, re.S)
        if line: pieces.append((k[1], int(n[1]), np.array(line[1].split(), float).reshape(-1, 2)))
    at, xy, owner, hole, year, use, tall, name = [0], [], [], [], [], [], [], {}
    for t in features(buildings, 'Building'):
        k = ident.search(t)
        if not k: continue
        y = re.search(r'dateOfConstruction>.*?<[\w:-]*(?:beginning|end|anyPoint)>(\d{4})', t, re.S); u = re.search(r'currentUse>([^<]+)<', t)
        b = len(year); any_ = False
        for m in re.finditer(r'<gml:(exterior|interior)>.*?<gml:posList[^>]*>([^<]+)<', t, re.S):
            p = np.array(m[2].split(), float).reshape(-1, 2)
            if len(p) < 4: continue
            if (turn(p) < 0) == (m[1] == 'exterior'): p = p[::-1]
            xy.append(p); at.append(at[-1] + len(p)); owner.append(b); hole.append(m[1] == 'interior'); any_ = True
        if not any_: continue
        name[k[1]] = b; year.append(int(y[1]) if y else 0); use.append(USES.index(u[1]) if u and u[1] in USES else 255); tall.append(floors.get(k[1], 0))
    more = {}
    if keep:
        pieces = [q for q in pieces if q[0] in name and len(q[2]) > 3]
        more = dict(part_at=np.cumsum([0] + [len(q[2]) for q in pieces]), part_xy=np.concatenate([q[2] for q in pieces]), part_floors=np.array([q[1] for q in pieces]), part_owner=np.array([name[q[0]] for q in pieces]))
    np.savez_compressed(out, **more, at=np.array(at), xy=np.concatenate(xy), owner=np.array(owner), hole=np.array(hole), year=np.array(year), use=np.array(use), floors=np.array(tall))
    print(len(year), 'buildings,', len(owner), 'rings,', at[-1], 'points; without year', year.count(0), '; before 1940', sum(0 < y < 1940 for y in year))
