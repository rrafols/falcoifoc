# Catalonia flight · exploration mode

Arcade flight over real terrain in three.js (WebGL2). No crashes: you skim over the ground.

```sh
npm install
npm run dev      # http://localhost:5174
npm run build:pages   # static build for GitHub Pages → ../docs/flightsim (no LiDAR point clouds)
```

## Controls

| Input | Action |
|---|---|
| ↑ / ↓ | pitch (↑ = nose down, flight-stick style; "Invert pitch" in the menu) |
| ← / → or A / D | bank and turn (wings level when released) |
| Q / E | rudder |
| W / S | throttle |
| Shift | toggle turbo ×4 for fast travel |
| Space | toggle super turbo ×32 |
| C | camera: chase · cockpit · cinematic (scroll = chase distance) |
| click the view | mouse flight (Esc releases) |
| 1–9 / "Go to" menu | jump to a place |
| R / "Guided route" menu | start or stop route 1; follow the orange arrow and pillar |
| N | skip to the next route waypoint |
| F | save a screenshot (PNG) of the view, without the aircraft, route markers or panels |
| X | wireframe: city meshes as edges, terrain as its triangle grid (tile borders only where the grid is denser than 3 px) |
| L | copy the current position as a `places.ts` line (also `where()` in the browser console) |
| B | route to the nearest castles and monasteries not found yet (again: end it) |
| K | names of peaks and places on or off |
| G | go to a location: type the name of a peak, town or village of Catalonia, or paste what L copies, coordinates (latitude, longitude, altitude, heading) or a Google Maps link |
| P / H | pause / help |

A gamepad also works: left stick pitch/roll, right stick yaw, triggers throttle, A / B toggle turbo / super turbo.

## Data layers

1. **Everywhere** (streamed live, no preprocessing):
   - elevation from ICGC's terrain-RGB tiles (`terreny-5m-30m-rgb-extent` on tilemaps.icgc.cat: 5 m model of Catalonia, 30 m around it, up to z14, ~0.1 s a tile), [Mapterhorn](https://mapterhorn.com/attribution) outside Catalonia (`src/terrain/sources.ts` decides which), falling back to [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Terrarium, ~30 m, z12) where neither has data;
   - imagery from the ICGC orthophoto tiles (`geoserveis.icgc.cat/.../mapa-base/wmts/orto/MON3857NW`, zoom up to 19), IGN France's in France and Spain's PNOA through ICGC elsewhere (up to z17).
2. **LiDAR regions** (`public/regions/`, built offline):
   - a LiDAR elevation model replaces the 5 m elevation there. Built with `--surface` (both bundled regions), it is the highest return per cell, so buildings, trees and palms have real height in the textured terrain; a 3×3 median removes masts and wires;
   - cells with no returns (open sea) fall back to the global elevation;
   - terrain tiles over them use 64×64 grids at every close zoom level.
3. **LiDAR points:** vegetation and buildings from the region's COPC file, streamed with level of detail (`src/lidar/`). Ground and noise classes are hidden. Points fade out after ~0.9 km so the photo texture takes over.

4. **3D city models** (streamed live): ICGC's photo-textured meshes
   (`geoserveis.icgc.cat/servei/catalunya/ciutats/3dtiles/v1/tilesetV1.0.json`, 3D Tiles) for 29 towns,
   with Barcelona split into its 7 blocks (`src/cities.ts`, `3d-tiles-renderer`):
   - each town gets its own loader when the camera is within 9 km of it (dropped beyond 13 km);
   - every tile is placed with an ECEF → UTM transform linearised at its own centre, and heights go
     from ellipsoidal to sea level with an EGM2008 grid (`src/geoid.ts`, ~46–54 m here);
   - under loaded towns the terrain's depth is pushed back 40 m+ so the mesh's own ground wins, and
     wherever a top-down coverage mask of the loaded tiles (±4 km around the camera) shows a mesh,
     behind everything, so slopes seen at grazing angles don't poke through;
   - the visible ground (camera clamp, skimming) is the city mesh where there is one;
   - the "Detail" slider also sets their screen-space error (1.6 px at the starting, maximum setting; 3.6 on phones);
   - city tiles and orthophotos share ICGC's 6 HTTP/1.1 connections, so while city tiles download
     the terrain is held to 4 requests at a time;
   - coverage shows as blue circles on the minimap. Vilanova i la Geltrú is not covered (see
     below), nor is L'Hospitalet de Llobregat (a flat strip between Sant Joan Despí's and Barcelona's meshes).
- **Vilanova i la Geltrú** (`src/town.ts`), with les Roquetes: 30,000 parts of buildings, with the outlines and floors of the land
  registry and roofs fitted to the ICGC's LiDAR. Roofs wear the same orthophoto as the ground (0.9 m per pixel, 0.22 m nearby); walls, windows
  and balconies are invented. `python3 scripts/build-town.py vilanova <folder> --download` makes `public/towns/vilanova.bin` (1.6 MB) from
  8 GB of LiDAR. Its 100,000 trees (`src/trees.ts`, `public/towns/vilanova-trees.bin`, 0.5 MB, by the same script) have their places, heights
  and widths from the LiDAR and a guessed kind, and are drawn as in the combat game: full near the camera, pictures up to 1.4 km. Not on phones. With the LiDAR region of Vilanova built (below), its points are shown instead.

5. **Names** (`src/names.ts`, `public/names.json`): peaks with their height, cities, towns, villages and hamlets of Catalonia, over the view.
   Places are seen from farther the larger they are, and peaks the farther they are from a higher one; not behind hills, and from nearer in bad
   weather. Key G searches them, and the panel below says which town is nearest. From OpenStreetMap (© OpenStreetMap contributors, ODbL) with
   `node scripts/build-names.mjs <folder>`, which needs GDAL.
6. **Castles and monasteries** (`public/sights.json`, `node scripts/build-sights.mjs <folder>`): to be found by flying within 700 m of them, less than
   1,000 m above the ground. Orange in the view and on the minimap, green once found; the browser remembers them. Key B makes a route over the
   eight nearest ones left. Their places and names are OpenStreetMap's too; some are only a few stones.
7. **Castles in 3D** (`public/castles/`, `python3 scripts/build-castles.py <folder>`): the shape of Cardona's, half a metre fine, from the ICGC's LiDAR,
   which the terrain takes instead of its own heights. The photo lies on roofs and yards; steep faces are painted as stone, as neither the
   photo nor the laser see them: gates and windows are missing.
8. **Power lines** (`src/power.ts`, `public/power.bin`, `node scripts/build-power.mjs <folder>`): about 48,800 pylons and poles where OpenStreetMap has
   them, and their wires up to 5 km away. Their size and shape are usual ones for their voltage, or for the distance between them where
   the map has no voltage. Flying under the wires of a line of pylons is noticed; they don't stop the aircraft.

The world frame is ETRS89 / UTM 31N metres (`src/geo.ts`), the LiDAR's own CRS. Web Mercator tile vertices are projected into it.

## Rendering

- **Detail levels** (`src/terrain/`): orthophotos up to z19 (0.22 m per pixel) near the camera, but only z15 over
  open sea and z16 where a city mesh hides the ground. New tiles morph from their parent's shape and photo
  into their own over 0.25 s. Lighting normals are textures sampled from the full elevation tiles, with a
  border from the neighbouring tiles so there are no seams.
- **Streaming:** the most visibly coarse tiles load first, then those around where the camera will be in 3 s.
  Requests nobody needs any more are cancelled, and close-up tiles are skipped when flying too fast to see them.
- **Atmosphere** (`src/sky.ts`): one sky model gives the dome, the haze (density falls with altitude; replaces
  three.js's fog chunks) and the reflections on the water. High clouds are a procedural layer at 11 km.
- **Water:** drawn where the ground is at sea level and the (blurred) photo is dark or blue.
- **Shadow:** only the aircraft casts one; the orthophotos already contain the terrain's.
- **Depth:** reversed float depth buffer (needs `EXT_clip_control`), falling back to a logarithmic one. Only
  terrain tiles near a loaded 3D city write their depth in the shader.
- **Auto quality** (`src/output.ts`): below 45 fps the resolution and detail step down, above 57 fps they
  step back up. "Detail" sets the ceiling; the checkbox in the menu turns it off.

## Weather and time of day

**Weather** and **Time** in the menu, or `V` and `T`; both are remembered. The default, a clear day, has no clouds to draw.

- `src/weather.ts` blends the look of the air, the light and the ground. Above the clouds the sky is always clear, whatever
  falls below them. Rain darkens the ground; snow lies where it is flat; storms have lightning.
- Fog lies over the lowest ground around, some 130 m deep; hills and towers stick out of it, and over it the sky is clear.
  Mist is the same, thinner and deeper. It is part of the haze in `src/sky.ts`, worked out along each line of sight, and so are the rainbows: opposite the sun in
  sunny showers, and for a minute and a half when the sun comes out after rain. By day the sun is so high that they are seen
  only looking down; at dawn and dusk they stand in the sky.
- `src/clouds.ts` draws clouds with a volume, at low resolution. Their height follows the average height of the land
  within 9 km (`updateWeather` in `src/main.ts`), so they work on the coast and in the Pyrenees, where peaks may stick out.
- The 840 wind turbines of Catalonia stand where OpenStreetMap has them, and turn (`src/turbines.ts`). Their size is a guess.
- 23 lighthouses of the Catalan coast, and Porto Cristo's in Mallorca, stand where they really are (`src/lighthouses.ts`; their shapes are in `shared/lighthouses.ts`,
  with Falcó & Foc's). By night each has its own rhythm, and the main ones their beams. The menu's list of places has them all.
- At dusk, dawn and night the 3D towns have lit windows, and all of Catalonia its lights (`src/lamps.ts`): 760,000 along
  17,800 km of streets, stadiums, churches and castles floodlit along their real outlines, runways, wind turbines, masts and lighthouses. Every
  lamp is drawn up to 12 km away, and one in eight from there to the horizon. They light the ground and walls up to 4 km away.
  Their places come from OpenStreetMap (© OpenStreetMap contributors, ODbL) with `node scripts/build-lamps.mjs <folder>`,
  which needs GDAL and writes `public/lamps/` (3.5 MB). The map says where streets are, seldom where each lamp is: they are
  spaced regularly next to buildings. Nothing outside Catalonia.
- They look different, but the aircraft flies the same: there is no wind or turbulence.
- On a Mac they add about 3 ms a frame to a clear day's 6–8; Auto quality also lowers the clouds' resolution.

The three files come from `falco-i-foc/web/` and have changed since; fixes have to be carried over by hand.

## Adding a LiDAR region

```sh
scripts/build-region.sh <name> <minE_km> <minN_km> <maxE_km> <maxN_km> [--download] [--copc existing.copc.laz] [--surface] [--res m]
# the bundled ones:
scripts/build-region.sh pedraforca 391 4675 395 4678 --surface --res 2
LAZ_DIR=../vilanova scripts/build-region.sh vilanova 391 4562 396 4567 --surface --res 1
```

How the script works:
- It finds the 1 km tiles in ICGC's index and looks for them in `$LAZ_DIR` (default: the root of the repository). It lists any that are missing; `--download` fetches them from `datacloud.icgc.cat` (~370 MB per km²).
- It builds the DEM and COPC files with PDAL and GDAL, and registers the region in `public/regions/regions.json`.

ICGC server layout, for reference:
- file pattern: `laz_unzip/full10km{E//10}{(N//10)%100}/lidar-territorial-v3r1-full1km{E}{N%1000}-2021-2023.laz`;
- 33,122 tiles, 12.3 TB in total;
- no CORS headers, so the files can't be streamed into the browser directly.

## Guided routes

`src/route.ts` holds the routes. Route 1 runs Lleida → Balaguer → Pedraforca → Figueres → Girona →
Barcelona → Vilanova i la Geltrú → Reus → Tarragona. An arrow in the upper view points at the next waypoint
(tilted towards a suggested altitude), a light pillar marks it, the compass shows ◆ at its bearing, and the
minimap draws the route. Flying within 1.5 km (2.5 km at Pedraforca) ticks it off.
