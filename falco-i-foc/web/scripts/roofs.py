#!/usr/bin/env python3
"""The roofs of a tile where the ICGC has them among the trees (431582 and 433584 have no class 6): <tile>_top.raw.

  python3 scripts/roofs.py <heights dir> <tile>     (build-trees.sh does it where needed)

From <tile>_all.raw (highest point of what is 2.5 m above the ground) and <tile>_ret.raw (how many echoes of the laser it gives): a roof gives
one, a crown several. Where the ICGC does tell them apart (431583), this finds 97 % of the roofs and takes 3 % of the crowns for one."""
import sys
import numpy as np


def mean(a, r):
    """Mean within r cells, in a square."""
    n = 2 * r + 1; s = np.pad(np.pad(a.astype(float), r, mode='edge').cumsum(0).cumsum(1), ((1, 0), (1, 0))); return (s[n:, n:] - s[:-n, n:] - s[n:, :-n] + s[:-n, :-n]) / n / n


folder, tile = sys.argv[1:3]
high, echoes = (np.fromfile(f'{folder}/{tile}_{k}.raw', np.float32) for k in ('all', 'ret')); m = round(len(high) ** 0.5)
high, echoes = high.reshape(m, m), echoes.reshape(m, m); tall = high > -50
one = tall & (mean(np.where(tall, echoes - 1, 0), 3) < 0.45 * mean(tall, 3))
roof = tall & (mean(one, 10) > 0.5 * mean(tall, 10))
np.where(roof, high, -99).astype(np.float32).tofile(f'{folder}/{tile}_top.raw')
print(tile, f'{roof.mean():.0%} under roofs')
