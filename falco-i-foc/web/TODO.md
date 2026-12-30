# To do

Ideas for the combat game, not started. Size in brackets. Suggested next: replay as a video, installable app.

## More to play
- [ ] **More gunner missions** (small): a night raid, a long flight home in a damaged bomber. Now only in La Sénia.
- [ ] **Take-off and landing** (medium): start from the airfield; land between waves to repair and rearm.

## More places
- [ ] **More locations** (small each, now that Tarragona and Girona are in): ICGC has 3D models of Lleida (2014–16, coarse) and of Reus, Figueres and Olot (2019–20, much sharper). See `TOWNS` in `scripts/build-city-index.mjs`.

## Sharing and coming back
- [ ] **Replay as a video** (small to medium): save the last kill as a short clip.
- [ ] **Installable app** (small): icon on the phone's home screen, full screen, faster loading after the first visit.
- [ ] **Online leaderboard for the daily challenge** (medium): needs a small server, protection against cheating and a privacy note.
- [ ] **Two-player co-op** (large).

## In progress (2026-12-26)

Written, not finished checking: bullet holes on iOS (`Render/Torn.swift`, `Render/Skin.swift`), holes on the corner drawing that match the aircraft (`src/chart.ts`, `Core/Chart.swift`), idle pilots of quick fights that roam instead of sharing one circle (`roam` in both pilots). `docs/` is not rebuilt yet: the live site is still the version before this.

- [ ] **Failing test:** iOS Sim `testLargest` never ends with seed 7, realistic. The test's robot player, last of its side, flies round and round just at the edge (3030 m out, 155 m/s) and never fires; the enemies wait for their turn or turn back from the edge about 1.2 km behind. No idle friend is alive by then, so roaming only led to it by another course of the battle. Fix: the robot (`Tests/SimTests/Bot.swift`) should head back inside; consider whether a real player could sit there too.
- [ ] iOS: run the whole Render suite again (its hole tests pass alone) and the UI tests.
- [ ] iOS: look at the iPad, and at holes in photo mode, replay and on broken-off wings; speed with holes; release build for a device.
- [ ] Web: compare holes and drawing on a Bf 109 G; build, try the build, publish `docs/`.
- [ ] A line about the holes in `ios/README.md`.

## Mallorca: real roofs from laser (2026-12-29)
The centre of Porto Cristo (tile 528500 4377500) is done. For more, optional:

- [ ] **By hand (captcha):** the LAZ files from https://centrodedescargas.cnig.es/CentroDescargas/lidar-tercera-cobertura. Filtrar > Ámbito > Coordenadas > UTM, Huso 31, then x and y; **Descargar** on the row; NPC03 if there is one, else NPC02.
  - Rest of Porto Cristo: 528500 4376500, 529500 4377500.
  - Resorts, only for today's version: 531500 with 4378500, 4379500, 4380500, 4381500; 532500 with 4379500, 4380500, 4381500, 4382500.
- [ ] Then `top.tif` with PDAL (highest point of class 6, 0.5 m, UTM 31N) in the heights folder of `scripts/build-towns.py`; only the buildings in its area are made again.

## Street lamps (2026-12-29)
- [ ] `node scripts/build-lamps.mjs <folder> girona delta mallorca`: OpenStreetMap's server refused; until then all their posts point east.
- [ ] iOS: the file change is in `TownLights.swift` (it compiles); no posts there.

## Vehicles, guns and places on land (2026-12-29)

- Not judged by a person yet. See them in `hangar.html?object=tank` (and the other objects), or in Girona, Montserrat and the Ebro.
- The trenches of the first historical battles are still the old simple ones.

## iOS: to bring over from the web (2026-12-28)

- The new vehicles, guns, camp, airfield, radar and pontoon bridge (`src/gear/`).
- [ ] The moon (`src/moon.ts`, `src/sky.ts`, `src/weather.ts`).
- [ ] Hide and hunt (`src/stalk.ts` and its uses in `src/arcade.ts`, `src/pilot.ts`).
- [ ] Pilots' skills and the campaign's logbook (`src/campaign.ts`).
- [ ] The two sides and the front (`src/factions.ts`, `src/front.ts`), with a campaign for each.
- [ ] Front page, birds, vapour trails (`src/newspaper.ts`, `src/birds.ts`, `trails` in `src/arcade.ts`).
- [ ] Gliding changes of weather and hour in the menu; the smoother sea, sun glitter and shoreline (`src/sea.ts`, `src/terrain/terrain.ts`).
- [ ] Tarragona and Girona, torpedoes, and the targets that fire back (`src/torpedoes.ts`, `src/ground.ts`).

## Cars (2026-12-28)
- [ ] In the game since 2026-12-29, on all roads. After changing `src/cars/models.ts`, run `node scripts/build-cars.mjs` (lighter versions, `public/cars/cars.bin`).
- [ ] None in places with photos of 1956, nor in tunnels.
- [ ] The parked modern cars in ICGC's 3D cities are still there. Not tried on a real phone, nor on iOS.

## To check
- [ ] Destruction (2026-12-30): houses, trains, cars, fires and bridges, by a person and on a real phone. Not on iOS. No sound of its own yet for falling houses and trains. A replay shows what has fallen as already fallen.
- [ ] Trains (2026-12-29): how many, their smoke and speed in a real battle; on a real phone; not on iOS. Wheels don't turn in the game. The network is today's: in Barcelona much of it is under the ground. One square of the French Pyrenees is missing (its server refused).
- [ ] Worn planes, flames, glow and rain (2026-12-28) on a real phone; not on airships nor iOS.
- [ ] Tarragona and Girona (2026-12-28) played by a person: how hard the convoys, the cruiser and the airfield are, and whether torpedoes feel right. Only a robot has flown them.
- [ ] How hide and hunt feels for a person: how soon enemies lose you and find you again.
- [ ] Foc's battles may be too easy: with a player who can't be hit and does nothing, its bombers won 11 of 15 (lost: Núria, Amposta, La Sénia; Montserrat not over after 10 minutes).
- [ ] Falcó's missions again, now that Foc only flies its own aircraft.
- [ ] The storm sea has blotches near the camera (it had them before the changes of 2026-12-28).
- [ ] Frame rate and quality level on a real phone (Settings → Graphics quality).
- [ ] Photo mode with a real gamepad.
- [ ] How hard the new missions, the battery and the campaign are for a person: only a robot pilot has played them.

## Optional

- [ ] **Hundreds of bombers overhead** (medium): a huge formation with vapour trails; the distant ones simplified.
- [ ] **Firefighting aircraft** (medium): fires in the woods are there since 2026-12-30; scoop water from the sea or a reservoir.
- [ ] **Bullet time** (small): fill a meter with good flying, then slow everything down.
- [ ] **Climb onto the zeppelin** (large): land on it, run along it, plant a charge and jump back.
- [ ] **A giant boss that uses the landscape** (medium to large): an armoured train in the valleys, or a fortress that hides behind the peaks.
- [ ] **Talk to your squadron** (medium): spoken orders; needs wingman orders first, and buttons too.
- [ ] **Today's real sky** (small to medium): the weather, sun and moon there now; needs a free weather service whose terms suit us.
- [ ] **An automatic film of the battle** (medium to large): the best moments cut into a 30-second trailer with music.

## Parked

- [ ] **Wingman orders** (small): attack my target, cover me, protect the bombers.
