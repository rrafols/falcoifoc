# The trailer of Falcó & Foc

98 seconds, made only with the game's own engine: terrain, sky, clouds, sea, aircraft, smoke and tracers are the
ones of the game. The light, the lens (motion blur, bloom, grading, grain), the flight paths and the camera are the
trailer's. Nothing here is in the published game: `trailer/index.html` is not an input of the build.

    npm run trailer              # in English, 1080p, to trailer/out
    npm run trailer -- --lang ca --4k
    npm run trailer -- --draft   # small and quick

It needs a Mac with Xcode's Swift, Python 3 with numpy, Chrome and Node, and a connection for the map tiles.

| File | What it does |
| --- | --- |
| `timeline.json` | Length of each shot, how fast time runs in it (`pace`), how it fades, and the texts in Catalan and English |
| `shots.ts` | Place, light, flight paths and camera of each shot |
| `stage.ts`, `path.ts`, `words.ts` | The engine without the game, smooth flight with the right bank, the letters |
| `render.mjs` | Draws the frames in several Chromes at once; `--check` tells where everything is on the screen |
| `score.py` | Music and effects |
| `encode.swift` | Films, H.264 at 60 frames a second |

## Storyboard

120 beats a minute: every cut falls on a half or quarter beat. Texts dissolve into each other, across the cuts.

| s | Shot | Text | Sound |
| --- | --- | --- | --- |
| 0 | Pedraforca at sunrise | There is a land you know by heart. | Piano alone, wind |
| 4.5 | Montserrat, its peaks out of a sea of fog | You have climbed its mountains. | Strings; an engine, far off |
| 8.5 | An I-15 starts its engine | But you have never seen it… | Starter, coughs, nine cylinders |
| 11 | Black | From the sky. | Nothing |
| 12.5 | A Spitfire tears out of the cloud and rolls over the mountain | MONTSERRAT | The theme, whole orchestra |
| 16 | Three towards Pedraforca, then between its two summits | PEDRAFORCA | |
| 21.5 | Snow falling, over the rack train; then down the gorge | VALL DE NÚRIA | The harmony holds |
| 27.5 | Over the sea; at dusk between the two towers | BARCELONA | The theme lifts |
| 33.5 | Black | This sky remembers. | A piano on an old record |
| 35.5 | **Black and white:** bombers over the town, a chase over the roofs | Vilanova i la Geltrú, February 1938 | Projector, sirens |
| 40.5 | Colour comes back, over the Pirelli works | Now it is in your hands. | The orchestra comes back |
| 42.5 | Seven enemies over the mountain | “Contact! Twelve o’clock!” “Get ready!” | A clock, radio crackle |
| 45.5 | Black | The sky has a price. | One drum |
| 47 | Chase along the needles; a storm over Pedraforca | | D minor; thunder, guns |
| 53 | Slowly: rounds open one wing from its tip inwards, and it breaks | | Each of them is heard |
| 55.5 | Over the traffic of the Passeig de Colom | | Horns |
| 57.5 | A dogfight down the Paral·lel in the rain, at dusk | | Horns |
| 63.5 | Fog over Barcelona: the Sagrada Família stands out of it, and an enemy dives into it | | Dull, far off |
| 65.5 | By night along a steam train near Tarragona | | Its beat and its whistle |
| 69 | Hunted, into the low cloud | “There’s one on my tail!” | Everything goes dull |
| 71 | A torpedo for a destroyer | | Water |
| 74 | Bombers; through the middle of them; everyone at once, at sunset | “Bombers! Heading for the city!” | The music breaks, then everything |
| 83.5 | Rain and sun over the Costa Brava: a rainbow, and three with bullet holes fly home | | The theme, in the major |
| 86.5 | Two numbers, the second over Barcelona by night | 20 historic aircraft · 19 battlegrounds | Blows |
| 90.5 | One comes straight at the camera | | Cut to nothing |
| 91.5 | Title behind Pedraforca | FALCÓ & FOC · The sky is yours. | The theme, in the major |

Everybody wears the colours of their real air forces (`real` in `src/planes/livery.ts`).

The exact times are in `timeline.json`.

The numbers are counted from the game's own lists (`FACTS` in `shots.ts`), not written by hand.

## Known limits

- Ground photos and the 3D city are of today: this is not Barcelona or the mountains of the 1930s.
- The aircraft never met in one war over one place; the game mixes them on purpose.
- Vilanova was really bombed in February 1938, by Heinkel 59 floatplanes like these; but
  no record was found of fighters defending the town. Its houses are those of the land registry from before 1956.
- Nobody speaks: the radio calls are captions over static.

## Rights

- Ground photos: PNOA, CC BY 4.0 scne.es (IGN Spain). 3D city of Barcelona: © ICGC. Elevation: © Mapterhorn, with
  corrections © ICGC (CC BY 4.0). Vilanova: © Dirección General del Catastro, LiDAR © ICGC. Streets, railways: © OpenStreetMap
  contributors. Trees of Barcelona: Open Data BCN. The film shows these credits under the title;
  repeat them in its description where it is published.
- Music and effects: synthesised by `score.py`, without samples or recordings.
- Letters of the title: drawn in `src/logo.ts`. Other texts use DIN Condensed, a font of macOS.
