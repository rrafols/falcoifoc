# TODO

## 3D city models: follow-ups

Done 2026-12-11 (`src/cities.ts`, see README). Possible improvements:

- Coverage is approximated by each town's bounding circle (minimap, terrain depth bias, and the
  tie-break between equally detailed overlapping meshes; finer tiles always win, see cities.ts).
  The terrain additionally uses a top-down coverage mask of the loaded tiles (±4 km around the
  camera, ~4 m/texel) and is pushed behind the mesh wherever the mask is set; beyond the mask only
  the circle bias applies, so grazing views of a town more than 4 km away can still show terrain.
- `public/cities/` is baked by `node scripts/build-cities.mjs` (60 MB); rerun if ICGC updates.
- Where the mesh ends, the terrain shows a step of a few metres.
- The 2014–2016 captures (Girona, Lleida, Tarragona…) are coarse; the 2019–2020 ones
  (Olot, Figueres, Reus…) are much sharper.
- Barcelona's blocks are 3D Tiles 1.1, so the library logs a "limited support" warning;
  they render fine.

## Loading

- Elevation tiles come from ICGC (~0.1 s each; AWS us-east-1 at ~0.6 s only outside Catalonia); terrain settle time after a teleport is
  ~4–6 s and is limited by orthophoto requests to ICGC (HTTP/1.1, 6 connections) and the level-by-level
  refinement. Tiles ahead of the aircraft are prefetched and stale requests cancelled (2026-12-22).
- A cold Barcelona view (2026-12-12, max detail): ~1,000 requests, 43 MB, of which 806 orthophotos
  (26 MB) and 106 city tiles (6 MB). Holding the terrain to 4 requests while city tiles download cut
  the city's load from ~1.9 s to ~1.0 s (terrain done ~0.5 s later). Orthophotos
  under a city mesh now stop at z16 (2026-12-22). Further ideas: a service worker cache, and a
  look-ahead camera for the city tiles (TilesRenderer supports several cameras).

## Smaller items

- Boats and other objects over water show as spikes in surface models (Vilanova's harbour), and the
  water shader leaves them as photo: consider masking water cells (low z + no ground return) to sea level.
- Rivers, reservoirs and lakes above sea level are still plain photo: they need a water mask.
- Test in a real browser (only headless Chrome so far) and with a gamepad.

## More from OpenStreetMap

One at a time, each tried by a person before the next. Counts are of Catalonia, 2027-01-02.

- [x] **Names of peaks and places** (flight sim).
- [x] **Castles and monasteries** (flight sim).
- [x] **Castles in 3D** (flight sim): Cardona, as a trial.
- [x] **Power lines** (both): in combat, not where the photos are of 1956, and aircraft can hit them.
- [ ] **History of the castles** (flight sim): a card when one is found; to be tried.
- [ ] **Woods, crops and fields** (both): trees beyond the areas made from LiDAR, vineyards in rows, fires only where there is forest.
- [ ] **Airfields** (both): 38 aerodromes, 60 runways. For taking off and landing.
- [ ] **Rivers and reservoirs** (both): water inland.
- [ ] **Chimneys and masts** (both): 303 chimneys, 80 with a height; 268 masts.
- [ ] **Ski lifts and cable cars** (flight sim): 136 lifts, 614 pistes.
- [x] **All the lighthouses** (both): made in the branch `lighthouses`.
- [ ] **Real sizes of wind turbines** (flight sim): 109 of 840 have one, 270 a maker or model.
- [ ] **A batch of castles in 3D** (flight sim), for later: some 25 more, a line each in `scripts/build-castles.py`. About 300 MB of LiDAR to download for each km², 9 GB or more in all,
  and some 10 MB for the site: first make each load only when one flies near it. Candidates: Sant Ferran (Figueres), Ciutadella de Roses, Hostalric, La Suda, Miravet, Gardeny, Montsoriu,
  Requesens, Escornalbou, Palafolls, Burriac, Peratallada, Sant Pere de Rodes, Poblet. Walls and trees could be told apart better; small ruins may come out as lumps.
