# Air combat over Catalonia

A browser arcade game: a fictional blue squadron against a red one, over real terrain and the 3D city of
Barcelona. It shares the
terrain engine of [`flightsim/`](../flightsim) (copied, so that neither project affects the other).

```sh
npm install
npm run dev     # http://localhost:5177
npm run build   # dist/
npm run build:pages   # static build for GitHub Pages → ../docs/combat
```

## Battles

| Battle | `?battle=` | |
|---|---|---|
| Battle of Barcelona | `barcelona` | Six waves. Keep the bombers off three supply ships anchored off the city |
| Pedraforca | `pedraforca` | Six waves. Keep the bombers off a camp at the foot of the mountain |
| Jump into action | `quick-barcelona`, `quick-pedraforca`, `quick-montserrat`, `quick-nuria` | One fight with everyone in the air from the start. The menu asks for the place, 10 to 150 aircraft, and two teams (with any split) or free for all |
| Endless · Barcelona, Endless · Pedraforca | `barcelona-endless`, `pedraforca-endless` | Biplanes first, then faster fighters up to jets; bombers every third wave (every sixth, Stukas that dive on the target); an extra aircraft every fifth; Me 163 rocket fighters from wave 11; a boss every tenth, the Me 323 and an airship in turn |

You have three aircraft. A battle is lost when they are gone or everything you protect is destroyed. Each
battle has an edge and a ceiling: a red grid appears in the air and the aircraft turns back by itself.
Only bombers come in from outside.

**Damage** goes by parts: engines lose power and burn, a damaged wing drops and can break off, a hit tail
makes the aircraft wander, tanks leak and catch fire (boost blows the flames out). The panel next to the
instruments shows the state of each part and where the bullets went in. Aircraft can collide: a graze damages,
a hard knock tears off the wing or tail that was hit. What is left breaks up on the ground.
A wing loses its tip first: the aircraft still flies, but pulls to that side. With all engines dead it glides, and touching
the ground is a crash. Without a wing it spins, without a tail it tumbles, otherwise it dives.

Add `&wave=10` to the address to start at that wave, for example `?battle=barcelona-endless&wave=20` for the
airship. `&planes=90` makes massive fights: that many aircraft in each wave, a third of them on your side
(up to 200). Those games don't count for the best score.

The historical battles of the Spanish Civil War are off the menu for now, but still in the code:
`?battle=madrid`, `jarama`, etc. (ids in `src/battles.ts`). The rest of the menu is written for the arcade.

## Controls

Point the mouse where you want to fly. Left button or Space fires, F or the middle button launches a missile
at the enemy in the diamond, right button or Z zooms, Shift or W boosts, S brakes, arrows are the stick (for
loops and rolls), Q/E rudder, Tab selects an enemy and V looks at it, C changes view, Esc pauses.

## How it works

| File | What it does |
|---|---|
| `src/battles.ts` | The battles as data: history, aims, aircraft, targets, guns |
| `src/planes/specs.ts` | Performance and armament of each type |
| `src/planes/models.ts` | **Where each aircraft's 3D model comes from** |
| `src/planes/shapes.ts`, `livery.ts`, `coded.ts` | The models built in code: dimensions, paint, assembly |
| `src/planes/zeppelin.ts` | The airship's model, with a frame under the skin of each gas cell |
| `src/plane.ts` | Flight: lift, drag, thrust and gravity on a point mass |
| `src/pilot.ts` | Computer pilots; `steer()` flies them (the player's mouse flight in arcade is `flyTo()` in `plane.ts`) |
| `src/world.ts` | The battle: guns, bombs, hits, anti-aircraft fire, result |
| `src/arcade.ts` | Arcade mode: arenas, area limits, waves, bombers, score, handling of each aircraft |
| `src/boss.ts` | The bosses: engines or gas cells and gunners, each with its own strength |
| `src/damage.ts` | Damage by parts, bullet holes, parts breaking off |
| `src/missiles.ts`, `src/assets.ts` | Homing missiles; the ships and the camp to protect |
| `src/fleet.ts` | Which aircraft models are in memory: those of this wave and the next |
| `src/planes/paint.ts`, `paint.worker.ts` | Textures of the coded aircraft, painted in a worker; blue and red share all but the colour |
| `src/planes/batch.ts` | Draws the same part of all aircraft of a type in one go |
| `src/planes/skin.ts`, `src/near.ts` | Fast searches: where a bullet meets the skin, and which aircraft it is near |
| `src/fps.ts` | Frame rate panel with its history |
| `src/uploads.ts` | Sends textures to the GPU a few per frame and frees their copies in main memory |
| `src/cities.ts` | 3D city (from `flightsim/`), plus the roof heights used for collisions |
| `src/terrain/photos.ts` | 1956–57 aerial photos with colour from modern ones; only modern ones in arcade |

## Measuring

With `npm run dev` running, `npm run bench` shows frame times and memory over Barcelona with 90 aircraft and
heavy smoke, in headless Chrome. `--shots folder` saves pictures from fixed places to compare two versions.
Other programs using the GPU change the times a lot: compare runs made one after the other.

## Replacing a model

The game only knows the interface in `src/planes/model.ts`. To use a downloaded model, put its `.glb`
in `public/models/` and change that aircraft's line in `src/planes/models.ts`:

```ts
i16: gltf({
  url: 'models/i16.glb',
  length: 5.99,                 // real length in metres; the model is scaled to it
  turn: [90, 0, 90],            // degrees about X, Y, Z to get nose = +X, up = +Z (this is the default)
  propellers: ['Propeller'],    // names of the nodes that spin
  elevators: [], rudders: [], aileronsLeft: [], aileronsRight: [],
  eye: [-0.7, 0, 0.9],          // pilot's eyes, for the cockpit view
  credit: 'Model by …, CC BY 4.0',
}),
```

Check it at `hangar.html?plane=i16`. If the file fails to load, the coded model is used instead. Add the
author's credit to the menu footer (`index.html`) and to [`NOTICE`](../NOTICE) if the licence asks for it.

## Data

- Photos: IGN Spain, "Vuelo Americano serie B" 1956–57 (`pnoa-historico` WMS) and PNOA, CC BY 4.0 scne.es,
  combined and coloured.
- Elevation: [Mapterhorn](https://mapterhorn.com/attribution) (in Spain, IGN's 2 m and 5 m models,
  CC BY 4.0 scne.es), with AWS Terrain Tiles as a fallback. It is today's ground: reservoirs, motorway
  cuttings and quarries newer than the photos are in it.
- A few false peaks in that model, around Núria and south-west of Montserrat, are replaced with ICGC's 5 m
  elevation model (CC BY 4.0): `src/terrain/patches.ts`.
- 3D city of Barcelona: © Institut Cartogràfic i Geològic de Catalunya (ICGC), streamed from its servers;
  `public/cities/` holds only the index of tiles.
  The whole flight area loads at 1 m detail while the menu is open, 0.5 m around the aircraft, finer still in
  view (`preload` and `CITY_ERROR` in `main.ts`); tiles take up to 1.6 GB of memory (`CACHE_BYTES` in `cities.ts`).
