# Data

Where the data comes from, what its licences ask for, and how to make it again. **None of this is needed to run the games**: what they
need is in the repository or comes from public servers.

Coordinates are ETRS89 / UTM zone 31N (EPSG:25831), in metres, like the ICGC's LiDAR.

## Sources and licences

ICGC states that its geoinformation is licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), "with some exceptions, such as the orthophotos
of American flights, certain topographic maps 1:1,000, etc."
([Re-use of the information](https://www.icgc.cat/en/ICGC/Public-Information/Transparency/Re-use-information)).
CC BY 4.0 allows any use, including commercial, if you credit the source, link the licence and say
what you changed. ICGC's page does not mention the 3D city models specifically, nor terms for its
web services beyond warning that exceptionally heavy use may be slowed or blocked.

| Data | Source | Used by |
|---|---|---|
| LiDAR territorial v3r1 (2021–2023) | ICGC, `datacloud.icgc.cat`; LiDAR territorial is CC BY 4.0, as [its page](https://www.icgc.cat/ca/Geoinformacio-i-mapes/Dades-i-productes/Elevacions/Elevacions-territorial/LiDAR-Territorial) says | flightsim LiDAR regions; heights of trees, roofs and façades in combat; roofs and trees of Vilanova in flightsim |
| Orthophotos, topographic map tiles | ICGC WMTS, `geoserveis.icgc.cat` | flightsim terrain and minimap |
| Streets, stadiums, monuments, airports (lights at night); names of peaks and places (flightsim); in combat also roads, railways and shorelines | © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/); extract by Geofabrik (flightsim), Overpass API (combat) | flightsim, combat, ios |
| Photo-textured 3D city models (3D Tiles) | ICGC, `geoserveis.icgc.cat/servei/catalunya/ciutats/3dtiles` | flightsim, combat |
| Elevation model of Catalonia, 5 m (terrain-RGB tiles) | ICGC, `tilemaps.icgc.cat` (`terreny-5m-30m-rgb-extent`) | flightsim terrain; a few patches in combat |
| Orthophotos of France | IGN France, [Géoplateforme](https://geoservices.ign.fr/), Licence Ouverte 2.0 | flightsim terrain in France |
| Elevation outside Catalonia, and in combat | [Mapterhorn](https://mapterhorn.com/attribution): IGN Spain MDT (CC BY 4.0 scne.es), IGN France RGE ALTI and LiDAR HD (Licence Ouverte 2.0), Copernicus GLO-30 | flightsim, combat |
| Aerial photos of 1956–57 and PNOA orthophotos | IGN Spain, CC BY 4.0 scne.es, [WMS](https://www.ign.es/wms/pnoa-historico) and WMTS | combat |
| Simplified borders | [Natural Earth](https://www.naturalearthdata.com/), public domain | flightsim (`src/terrain/borders.ts`) |
| Global elevation (Terrarium) | [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/), several sources | flightsim and combat terrain (fallback) |
| Outlines, floors and dates of buildings | © Dirección General del Catastro, [INSPIRE buildings](https://www.catastro.hacienda.gob.es/webinspire/index.html), transformed | combat: façades of Barcelona, Vilanova, L'Hospitalet, Mallorca; flightsim: Vilanova |
| Street and park trees of Barcelona | Ajuntament de Barcelona, [Open Data BCN](https://opendata-ajuntament.barcelona.cat/), CC BY 4.0 | combat |

### Credit

> LiDAR territorial v3r1, Elevation model of Catalonia, Orthophoto of Catalonia and 3D city models of the Institut Cartogràfic i
> Geològic de Catalunya (ICGC), used under a CC BY 4.0 license. Point clouds converted to COPC;
> 3D city tileset indexes merged; meshes reprojected to ETRS89 / UTM 31N in the browser.

- What is made from this data needs the same credit. [NOTICE](../NOTICE) says which files have which licence.
- Files made from OpenStreetMap are under the ODbL: if you publish a changed version, offer it under the ODbL too.
- The 3D city models are assumed to be under the ICGC's general terms (CC BY 4.0). It doesn't say so for them explicitly: ask the ICGC
  if your use depends on it.
- The idea of using Barcelona's list of trees came from [Volta](https://github.com/jcllobet/volta) (MIT). None of its code or files are used, so
  its licence asks for nothing: this is a thank-you.
- For the Terrain Tiles, follow the attribution on their page.

## Tools

PDAL and GDAL (`brew install pdal gdal`) for LiDAR and maps, Python 3 with NumPy for the `.py` scripts, and Chrome for those that look at
the game. Each script says at its top what it reads, what it writes and the format of the file.

The public servers are shared by everybody: keep what you download (most scripts do, in the folder you give them) and don't ask for the same
again.

## Flight sim

Run in `flightsim/`.

| Data | Made by | From |
|---|---|---|
| `public/cities/` | `node scripts/build-cities.mjs` | ICGC, index of the 3D cities |
| `public/lamps/` | `node scripts/build-lamps.mjs <folder>` | OpenStreetMap, extract by Geofabrik (280 MB) |
| `public/towns/` | `python3 scripts/build-town.py vilanova <folder> --download` | Cadastre, and ICGC LiDAR (27 tiles, 8 GB) |
| `public/history.json` | `node scripts/build-history.mjs <folder>` | Wikipedia (CC BY-SA 4.0), Wikidata and Wikimedia Commons, for the places of `sights.json`; some ten minutes, for they want few requests |
| `public/names.json` | `node scripts/build-names.mjs <folder>` | The same extract of OpenStreetMap |
| `public/sights.json` | `node scripts/build-sights.mjs <folder>` | The same extract, after `build-names.mjs` |
| `public/power.bin` | `node scripts/build-power.mjs <folder>` | The same extract, after `build-names.mjs` |
| `public/castles/` | `python3 scripts/build-castles.py <folder>` | ICGC LiDAR, about 300 MB per km² |
| `public/regions/` (**not in the repository**) | `scripts/build-region.sh` | ICGC LiDAR, about 370 MB per km² |

The LiDAR regions, Pedraforca and Vilanova, are several GB, so git ignores them, their tiles (`*.laz`) and `flightsim/.cache/`. Without them the
sim shows the 5 m elevation there. To make them, downloading what is missing:

```sh
scripts/build-region.sh pedraforca 391 4675 395 4678 --surface --res 2 --download
LAZ_DIR=../vilanova scripts/build-region.sh vilanova 391 4562 396 4567 --surface --res 1 --download
```

These two are 36 tiles, 8.5 GB. More in [the flight sim's README](../flightsim/README.md#adding-a-lidar-region).

## Combat

Run in `falco-i-foc/web/`. All of it is in the repository.

| Data in `public/` | Made by | From |
|---|---|---|
| `cities/` | `node scripts/build-city-index.mjs` | `flightsim/public/cities/` and the ICGC |
| `roads/` | `node scripts/build-roads.mjs [folder [places…]]` | OpenStreetMap |
| `lamps/`, and `src/floodlit.ts` | `node scripts/build-lamps.mjs [folder [places…]]` | OpenStreetMap |
| `rails/` | `node scripts/build-rails.mjs [folder]` | OpenStreetMap |
| `power/` | `node scripts/build-power.mjs [mallorca.bin]` | `flightsim/public/power.bin`; Mallorca, from `flightsim/scripts/build-power.mjs` with the map of the Balearic Islands |
| `water/` | `python3 scripts/build-water.py <place> <folder>` | OpenStreetMap, answers of Overpass |
| `towns/` | `python3 scripts/build-towns.py <place> …` | Cadastre and LiDAR |
| `trees/` | `scripts/build-trees.sh`, then `python3 scripts/build-trees.py <place> …` | Open Data BCN and LiDAR |
| `facades/` | `scripts/build-trees.sh`, `cadastre.py`, `build-facades.py`, `facade-colours.mjs` | Cadastre, LiDAR and the 3D city |
| `cars/`, `trains/` | `node scripts/build-cars.mjs`, `node scripts/build-trains.mjs` | The models in `src/cars/` and `src/trains/` |
| `menu/` | `npm run pictures`, with the game running | The game |

`facade-colours.mjs` and `city-cover.mjs` also need the game running (`npm run dev`).

## Playing from your own disk

The combat game can take its photos, heights and 3D cities from a folder instead of other servers. In `falco-i-foc/web/`:

| Command | |
|---|---|
| `npm run fetch-data` | Downloads what every battle in the menus needs into `local-data/`, at the root of the repository, which git ignores. It shows what is done and what is left, and goes on where it was if you stop it |
| `npm run fetch-data -- girona nuria` | Only those places |
| `npm run fetch-data -- --count` | Only counts what is missing. For the cities it needs their indexes, and downloads those |
| `npm run dev:local` | The game with that folder; what isn't there is downloaded and kept |
| `npm run dev:offline` | The game with that folder and nothing else. The terminal names what is missing |

Everything is about 60 GB (543,000 files). `LOCAL_DATA=/another/folder` puts it elsewhere. Google Chrome is needed to download, as it reads the heights to
find the steep ground, which has more detail.

`npm run dev` and the published site don't change: they ask the servers. In photo mode the camera can come closer than what is downloaded: offline it
shows less detail there. The licences of the data are the same on your disk: see above.

## iPhone and iPad app

Its data is exported from the web game by the scripts in `falco-i-foc/ios/scripts/`, which write over the files in the packages.
**The web game now has aircraft that the app doesn't know** (`m41`, `he59`, `s55`, `s62`): after `export-data.mjs` the app stops at them,
until they are added to `PlaneID`. `export-city.mjs` fails at the moment. The files in the repository are good.
