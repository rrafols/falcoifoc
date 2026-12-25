# The trailer of Falcó & Foc

One minute, made only with the game's own engine: terrain, sky, clouds, sea, aircraft, smoke and tracers are the
ones of the game. The light, the lens (motion blur, bloom, grading, grain), the flight paths and the camera are the
trailer's. Nothing here is in the published game: `trailer/index.html` is not an input of the build.

    npm run trailer              # everything, in 4K, to trailer/out
    npm run trailer -- --draft   # small and quick

It needs a Mac with Xcode's Swift, Python 3 with numpy, Chrome and Node, and a connection for the map tiles.

| File | What it does |
| --- | --- |
| `timeline.json` | Length of each shot, and the texts in Catalan and English |
| `shots.ts` | Place, light, flight paths and camera of each shot |
| `stage.ts`, `path.ts`, `words.ts` | The engine without the game, smooth flight with the right bank, the letters |
| `render.mjs` | Draws the frames in several Chromes at once; `--check` tells where everything is on the screen |
| `score.py` | Music and effects |
| `encode.swift` | Films, H.264 at 60 frames a second |

## Storyboard

120 beats a minute: every cut falls on a half or quarter beat.

| s | Shot | Text | Sound |
| --- | --- | --- | --- |
| 0 | Pedraforca at sunrise | Hi ha una terra que coneixes de memòria. | Piano alone, wind |
| 3 | Montserrat out of the mist | Has pujat les seves muntanyes. | Strings; an engine, far off |
| 5.5 | An I-15 starts its engine | Però mai l’has vista… | Starter, coughs, nine cylinders |
| 7.5 | Black | Des del cel. | Nothing |
| 8 | A Spitfire tears out of the cloud and rolls over Montserrat | | The theme, whole orchestra |
| 10.25 | Three towards Pedraforca | PEDRAFORCA, behind the summits | |
| 12 | Through the saddle between the two summits, 6 m over the rock | | |
| 14.5 | Over the snow | VALL DE NÚRIA | |
| 16 | Two down a gorge, wing tips by the slopes | | The harmony holds |
| 18.5 | Over the sea, a few metres up | BARCELONA | The theme lifts |
| 20.5 | A Spitfire banks with its wing tip at the water | | Water |
| 22.5 | Straight over the camera, 4 m up | | |
| 23.25 | Between the two towers by the beach, and up | | |
| 25 | Seven enemies over the mountain | «Contacte! A les dotze!» «Prepareu-vos!» | A clock, a pedal note, radio crackle |
| 27 | Black | El cel té un preu. | One drum |
| 27.5 | Chase along the needles | | D minor, sixteenths |
| 29 | Between the two highest summits | | |
| 30.5 | Scissors in front of the wall of Pedraforca | | |
| 32.5 | A burst, seen from ahead of the hunted | | Guns |
| 33.75 | It loses a wing | | Explosion |
| 35 | Hunted down a gully | | The fight again |
| 37 | Hunted over the sea, shots raising the water | «En tinc un a la cua!» | |
| 39.5 | It turns hard; the hunter meets the sea | | Water |
| 41.5 | Bombers out of the clouds | «Bombarders! Van cap a la ciutat!» | The music breaks |
| 44 | Diving through them over the port of Barcelona | | A tone up |
| 46 | Everyone at once over Montserrat | | |
| 48.5 | Head-on over Barcelona | | |
| 49.5 | A bomber goes down into the sea | | |
| 51 | Aircraft cross the number | 20 avions històrics | Blow |
| 52 | Two over the city | 9 escenaris | Blow |
| 53 | One comes straight at the camera, firing | | Climb; cut to nothing |
| 54 | Title behind Pedraforca | FALCÓ & FOC · El cel és teu. | The theme, in the major |

The exact times are in `timeline.json`.

The numbers are counted from the game's own lists (`FACTS` in `shots.ts`), not written by hand.

## Known limits

- Ground photos and the 3D city are of today: this is not Barcelona or the mountains of the 1930s.
- The aircraft never met in one war over one place; the game mixes them on purpose.
- Nobody speaks: the radio calls are captions over static.

## Rights

- Ground photos: PNOA, CC BY 4.0 scne.es (IGN Spain). 3D city of Barcelona: © ICGC. Elevation: © Mapterhorn, with
  corrections © ICGC (CC BY 4.0). The film shows these credits under the title;
  repeat them in its description where it is published.
- Music and effects: synthesised by `score.py`, without samples or recordings.
- Letters of the title: drawn in `src/logo.ts`. Other texts use DIN Condensed, a font of macOS.
