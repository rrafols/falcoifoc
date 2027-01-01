# Falcó & Foc, and a flight sim over Catalonia

![Falcó & Foc: a dogfight at sunset over the mountains of Catalonia](docs/home/share.jpg)

Two games in the browser over the real Catalonia, made from open data. Free, open source and without ads.

**Play at [falcoifoc.cat](https://falcoifoc.cat)**: [Falcó & Foc](https://falcoifoc.cat/combat/) · [flight sim](https://falcoifoc.cat/flightsim/)

- **Falcó & Foc** ([`falco-i-foc/`](falco-i-foc/README.md)): arcade air combat between two fictional squadrons. Missions, a campaign,
  endless waves and quick fights with up to 150 aircraft, over Barcelona in 3D, Montserrat, the Costa Brava and more.
  There is also an [app for iPhone and iPad](falco-i-foc/ios/README.md), to build yourself.
- **Flight sim** ([`flightsim/`](flightsim/README.md)): all of Catalonia to explore at your own pace, with 3D towns, mountains
  measured by laser and a guided route. No enemies and no crashes.

| | |
|:---:|:---:|
| ![Dozens of aircraft over the port and the beaches of Barcelona at sunset](guides/pictures/barcelona.jpg)<br>Barcelona | ![A fighter dives over the Medes islands, with tracers and splashes in the sea](guides/pictures/illes-medes.jpg)<br>Illes Medes |
| ![A damaged fighter trails smoke over the mountains](guides/pictures/pedraforca.jpg)<br>Pedraforca | ![The mountain of Montserrat from the air at dusk](guides/pictures/montserrat.jpg)<br>Montserrat |

Both are written in TypeScript with three.js (WebGL2) and Vite; the iOS app, in Swift and Metal.

## Run it

You need [Node](https://nodejs.org) 22.18 or newer, and a browser with WebGL2.

```sh
git clone https://github.com/rrafols/falcoifoc.git
cd falcoifoc/falco-i-foc/web      # or falcoifoc/flightsim
npm install
npm run dev                       # http://localhost:5177 (the flight sim: 5174)
```

There is nothing else to download: elevation, photos and 3D cities come from public servers while you fly.

## What is where

| Folder | What it holds |
|---|---|
| [`falco-i-foc/web/`](falco-i-foc/web/README.md) | The combat game, and the scripts that make its data |
| [`falco-i-foc/ios/`](falco-i-foc/ios/README.md) | The same game for iPhone and iPad |
| [`flightsim/`](flightsim/README.md) | The flight sim |
| `shared/` | Code used by both web games (visit statistics) |
| `scripts/` | Vite plugins used by both builds |
| `guides/` | [Building and publishing](guides/building.md) · [Data: sources, licences and how to make it again](guides/data.md) |
| `docs/` | The published site. `docs/flightsim/` and `docs/combat/` are builds: don't edit them by hand |

## Taking part

Problems, ideas and changes are welcome: see [CONTRIBUTING.md](CONTRIBUTING.md).

## Licence

The code is under the [Apache License 2.0](LICENSE). Some data in the repository has other licences, which ask for credit:
CC BY 4.0 for what comes from the ICGC and others, and ODbL 1.0 for what comes from OpenStreetMap.
[NOTICE](NOTICE) lists the files, and the [data guide](guides/data.md) the sources.

Data: © Institut Cartogràfic i Geològic de Catalunya (ICGC) · PNOA and historical photos, CC BY 4.0 scne.es (IGN Spain) ·
© IGN France · © Mapterhorn · © OpenStreetMap contributors · © Dirección General del Catastro · Ajuntament de Barcelona, Open Data BCN

## Thanks

To [Volta](https://github.com/jcllobet/volta), where the idea of planting Barcelona's real street trees from the city's open list comes from.
None of its code or files are used here.
