# Catalonia LiDAR: point-cloud viewers and flight sim

Two different games and a tool share this repository:

- **Flight sim** (`flightsim/`): explore Catalonia at your own pace. No fighting.
- **Falcó & Foc** (`falco-i-foc/`): an arcade air combat game, for the browser (`web/`) and for iPhone and iPad (`ios/`).
- **LiDAR viewer** (`viewer/`, and two copies of it for other data).

Browser apps (three.js, WebGL2, TypeScript, Vite) built around the ICGC's open LiDAR data for
Catalonia. Each web app is a separate npm project with its own README.

| App | Port | What it is |
|---|---|---|
| [`viewer/`](viewer/README.md) | 5173 | COPC point-cloud viewer: streams a COPC file with HTTP Range requests and decodes LAZ in Web Workers (laz-perf). LOD streaming, eye-dome lighting, colour modes, picking, measuring. Data: 12 tiles around Pedraforca (228.6 M points). |
| [`viewer2/`](viewer2/README.md) | 5175 | Copy of the viewer for a single tile (393563, Vilanova i la Geltrú, 16.1 M points). |
| [`viewer3/`](viewer3/README.md) | 5176 | Copy of the viewer for 64 older ICGC "lidarcat v01" 2 km tiles (2015, no RGB). |
| [`flightsim/`](flightsim/README.md) | 5174 | Arcade flight over all of Catalonia: streamed elevation and orthophotos, LiDAR detail regions (Pedraforca, Vilanova), ICGC 3D city models for 30 towns, guided routes, minimap, weather and time of day. Photos and elevation also cover Aragon, Valencia, the Balearics, Andorra and southern France. |
| [`falco-i-foc/web/`](falco-i-foc/web/README.md) | 5177 | Falcó & Foc in the browser. Arcade air combat between two fictional squadrons over 1956–57 aerial photos and the 3D city of Barcelona: missions, endless waves, and quick fights with up to 150 aircraft. |
| [`falco-i-foc/ios/`](falco-i-foc/ios/README.md) | – | The same game for iPhone and iPad, in Swift and Metal. |

## Live demo

The flight sim and the air combat are published with GitHub Pages from the `docs/` folder (once Pages is
enabled; see below):

- **https://rrafols.github.io/cat_flight_sim/flightsim/**
- **https://rrafols.github.io/cat_flight_sim/combat/**

The web build of the flight sim has the 3D cities and the Pedraforca LiDAR elevation model, but no LiDAR point clouds
(too large for GitHub Pages).

## Quick start

```sh
cd flightsim          # or falco-i-foc/web, viewer, viewer2, viewer3
npm install
npm run dev
```

The flight sim and the combat work straight after cloning: elevation, imagery and 3D cities stream from public
servers. The sim's LiDAR detail regions and the viewers need local data (see below).

Requirements: Node 20+ and a WebGL2 browser. Building data also needs PDAL and GDAL
(`brew install pdal gdal`).

### GitHub Pages

`docs/` has a build of each app in its own folder and a start page (`docs/index.html`, written by hand),
committed so GitHub Pages can serve them. Rebuild an app after changing it:

```sh
cd flightsim && npm run build:pages    # → ../docs/flightsim
cd falco-i-foc/web && npm run build:pages   # → ../../docs/combat
```

Every build (`build` or `build:pages`) has a version, `major.minor.yymmddhhmmssSSS`: the last part is the time of
the build, to the millisecond, and the first two come from `version` in the app's `package.json`. It is printed when
building and shown in the credits of the combat menu and in the flight sim's help (`H`).

Production builds go through `scripts/obfuscate.mjs`: our property names are replaced and texts and shaders
scrambled (not the libraries, and at no cost per frame). `npm run dev` is not affected. Anything kept in
localStorage must be marked `/* @saved */` where its keys are written, or players lose it with the next build.
To read an error report, look the names up in `<app>/node_modules/.obfuscate/names.json` from that build.

The builds use relative paths. The flight sim's copies the 3D city index, and keeps only LiDAR elevation models
under 50 MB (point clouds are left out). To publish: repository **Settings → Pages → Build and
deployment → Deploy from a branch → `main` / `/docs`**.

## Data that is not in the repository

LiDAR tiles and everything derived from them are several GB, so `.gitignore` keeps them out:

| Missing after a clone | Rebuild with |
|---|---|
| ICGC LiDAR tiles `*.laz` in the repository root (Pedraforca) and in `vilanova/` | Download from ICGC (`datacloud.icgc.cat`), or `flightsim/scripts/build-region.sh … --download` |
| `viewer/public/data/cloud.copc.laz` (and viewer2/viewer3) | `npm run build:copc` in each viewer |
| `flightsim/public/regions/*.copc.laz`, `*.dem.bin` | `flightsim/scripts/build-region.sh` (commands in flightsim's README) |
| `flightsim/.cache/` | Recreated by `build-region.sh` |

`flightsim/public/cities/` (the baked index of ICGC's 3D city tilesets) is committed; regenerate it
with `node flightsim/scripts/build-cities.mjs` if ICGC updates the models.

Coordinates throughout are ETRS89 / UTM zone 31N (EPSG:25831), the CRS of the ICGC LiDAR.

## Repository layout

```
.
├── README.md, LICENSE, NOTICE, .gitignore
├── docs/                 GitHub Pages: flightsim/ and combat/ (Falcó & Foc), made by build:pages
├── *.laz                 ICGC LiDAR tiles, Pedraforca (ignored)
├── vilanova/             ICGC LiDAR tiles, Vilanova i la Geltrú (ignored)
├── viewer/  viewer2/  viewer3/
│   ├── src/              COPC reader, decoder worker, LOD, shaders, UI
│   ├── scripts/          build-copc.sh (PDAL)
│   └── public/data/      cloud.copc.laz (ignored)
├── flightsim/
│   ├── src/              terrain, LiDAR regions, 3D cities, aircraft, routes, minimap
│   ├── scripts/          build-region.sh (LiDAR regions), build-cities.mjs (3D city index)
│   └── public/           regions/ (ignored data + regions.json), cities/ (baked index)
├── falco-i-foc/          arcade air combat
│   ├── web/              browser game: terrain, aircraft models, flight, computer pilots, battles
│   └── ios/              iPhone and iPad app, with data exported from web/
└── scripts/              Vite plugins shared by flightsim/ and falco-i-foc/web/
```

## Data sources, licences and attribution

ICGC states that its geoinformation is licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), "with some exceptions, such as the orthophotos
of American flights, certain topographic maps 1:1,000, etc."
([Re-use of the information](https://www.icgc.cat/en/ICGC/Public-Information/Transparency/Re-use-information)).
CC BY 4.0 allows any use, including commercial, if you credit the source, link the licence and say
what you changed. ICGC's page does not mention the 3D city models specifically, nor terms for its
web services beyond warning that exceptionally heavy use may be slowed or blocked.

| Data | Source | Used by |
|---|---|---|
| LiDAR territorial v3r1 (2021–2023), lidarcat v01 (2015) | ICGC, `datacloud.icgc.cat`; LiDAR territorial is CC BY 4.0, as [its page](https://www.icgc.cat/ca/Geoinformacio-i-mapes/Dades-i-productes/Elevacions/Elevacions-territorial/LiDAR-Territorial) says | viewers; flightsim LiDAR regions; heights of trees, roofs and façades in combat |
| Orthophotos, topographic map tiles | ICGC WMTS, `geoserveis.icgc.cat` | flightsim terrain and minimap |
| Streets, stadiums, monuments, airports (lights at night); in combat also roads, railways and shorelines | © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/); extract by Geofabrik (flightsim), Overpass API (combat) | flightsim, combat, ios |
| Photo-textured 3D city models (3D Tiles) | ICGC, `geoserveis.icgc.cat/servei/catalunya/ciutats/3dtiles` | flightsim |
| Elevation model of Catalonia, 5 m (terrain-RGB tiles) | ICGC, `tilemaps.icgc.cat` (`terreny-5m-30m-rgb-extent`) | flightsim terrain |
| Orthophotos of France | IGN France, [Géoplateforme](https://geoservices.ign.fr/), Licence Ouverte 2.0 | flightsim terrain in France |
| Elevation outside Catalonia, and in the combat sim | [Mapterhorn](https://mapterhorn.com/attribution): IGN Spain MDT (CC BY 4.0 scne.es), IGN France RGE ALTI and LiDAR HD (Licence Ouverte 2.0), Copernicus GLO-30 | flightsim, combat |
| Aerial photos of 1956–57 and PNOA orthophotos | IGN Spain, CC BY 4.0 scne.es, [WMS](https://www.ign.es/wms/pnoa-historico) and WMTS | combat |
| Simplified borders | [Natural Earth](https://www.naturalearthdata.com/), public domain | flightsim (`src/terrain/borders.ts`) |
| Global elevation (Terrarium) | [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), several sources | flightsim and combat terrain (fallback) |

Credit lines, following the format on ICGC's page:

> LiDAR territorial v3r1, Elevation model of Catalonia, Orthophoto of Catalonia and 3D city models of the Institut Cartogràfic i
> Geològic de Catalunya (ICGC), used under a CC BY 4.0 license. Point clouds converted to COPC;
> 3D city tileset indexes merged; meshes reprojected to ETRS89 / UTM 31N in the browser.

The derived data (`flightsim/public/cities/` in this repository, and the COPC files and DEM grids the
scripts build) needs the same credit. The 3D city models are assumed to fall under ICGC's general
CC BY 4.0 terms; ICGC does not state this for them explicitly, so confirm with ICGC before publishing. For the Terrain Tiles, follow
the attribution listed on the AWS registry page. The apps show © ICGC on screen.

## License

The code is licensed under the [Apache License 2.0](LICENSE). The ICGC-derived data
(the city indexes in `flightsim/public/cities/` and `falco-i-foc/web/public/cities/`, the LiDAR heights in `falco-i-foc/web/public/trees/`,
`towns/` and `facades/`, and anything else the scripts build from ICGC LiDAR) stays under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and needs the credit above.
The data derived from OpenStreetMap (roads, railways, lamps and shorelines) is under the
[ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). [NOTICE](NOTICE) lists the files.
