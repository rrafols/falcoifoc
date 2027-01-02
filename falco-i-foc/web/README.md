# Falcó & Foc

Air combat over Catalonia.

A browser arcade game: a fictional blue squadron against a red one, over real terrain and the 3D city of
Barcelona. It shares the
terrain engine of [`flightsim/`](../../flightsim) (copied, so that neither project affects the other).

```sh
npm install
npm run dev     # http://localhost:5177
npm run dev:offline   # without internet, after `npm run fetch-data` (guides/data.md)
npm run build   # dist/
npm run build:pages   # static build for GitHub Pages → ../../docs/combat
npm run check:lang    # every text translated to Catalan and Spanish?
```

## Battles

| Battle | `?battle=` | |
|---|---|---|
| Battle of Barcelona | `barcelona` | Six waves. Keep the bombers off three supply ships anchored off the city |
| Pedraforca | `pedraforca` | Six waves. Keep the bombers off a camp at the foot of the mountain |
| Montserrat | `montserrat` | Six waves. Keep the bombers off an airfield on the plain below the mountain; dive bombers come early |
| Vall de Núria | `nuria` | Six waves. Keep the bombers off three radars at the bottom of a deep valley; faster fighters from the start |
| Costa Brava | `costabrava` | Six waves. Three ships in the bay of l’Estartit, between the Montgrí cliffs and the Medes islands |
| Ebro Delta | `delta` | Six waves. Three ships off the lagoons and the long sandbars |
| Tarragona | `tarragona` | Five waves. Your aircraft carries torpedoes: sink the convoys on their way to the port, through the fire of their escort. A cruiser comes last |
| Girona | `girona` | Five waves. Raid an airfield beside the city with bombs: guns, fuel, aircraft, hangars. While a hangar stands, fighters take off from it |
| The same two for Foc | `tarragona-red`, `girona-red` | The other way round: bring your own convoy to port, with two destroyers beside it; and defend the airfield, whose guns fire on your side |
| Historical | `hist-…`: `guixols`, `amposta`, `barcelona`, `rovira`, `segre`, `senia`, `campredo`, `ebro`, `penedes`, `nit`, `vilajuiga` | Eleven missions of 1938–39 with guns only (`HISTORIC` in `src/arcade.ts`). In `segre` you bomb a column of lorries; in `senia` you escort SB-2 bombers to an airfield, or fly as gunner in one; in `rovira` you serve the anti-aircraft battery; in `campredo` the battle starts at night and ends by day. What is invented is said in each `simplified`. |
| Campaign | `camp-…` | The same eleven missions in six stages, with two to choose from in all but the last (`STAGES` in `src/arcade.ts`); each brings something else if you win. The squadron has I-15s, I-16s and eight pilots with names: you choose who flies, they gain experience, get wounded (and miss a mission) or are lost. Saved in the browser (`src/campaign.ts`); campaigns from before are carried over. |
| Quick fight | `quick-barcelona`, `quick-pedraforca`, `quick-montserrat`, `quick-nuria`, `quick-costabrava`, `quick-mallorca`, `quick-delta` | One fight with everyone in the air from the start. The menu asks for the place, 10 to 150 aircraft, and two teams (with any split) or free for all |
| Endless | the eight places with `-endless`, `mallorca-endless`, and `rovira-endless` at the battery | Biplanes first, then faster fighters up to jets; bombers every third wave (every sixth, Stukas that dive on the target); an extra aircraft every fifth; Me 163 rocket fighters from wave 11; a boss every tenth, the Me 323 and an airship in turn |

| Daily challenge | `daily` | Five waves, the last with a super boss. Place, weather, aircraft, enemies and upgrades come from the date (UTC), so they are the same for everyone without a server. The best score of the day is kept |

The menu has two steps: the battle (mode, place, weather, enemy pilots and, in quick fights, teams and bosses) and
the aircraft, which flies over the chosen place; drag to turn it. There are twenty: I-15, CR.32, I-16, Bf 109 B and G, Hurricane, Spitfire, Fw 190, Zero, Yak-3, Mustang,
Lightning, Thunderbolt, Mosquito, Corsair, Bf 110 (its rear gunner fires by himself), Do 335, Me 262, He 162 and the Horten flying wing. Bombers (Ju 52, SM.79, SM.81, He 111, He 59 floatplanes, S.55 flying boats, B-17, Ju 87) and the Me 163 are only enemies.

You have three aircraft. A battle is lost when they are gone or everything you protect is destroyed. Each
battle has an edge and a ceiling: a red grid appears in the air and the aircraft turns back by itself.
Only bombers come in from outside.

**Flight: arcade or realistic**, chosen in the menu; arcade is the default. In realistic (`ArcadeState.real`, `physical` in
`src/plane.ts`) everyone, friend and foe, flies on lift, drag, thrust and gravity with the figures of `specs.ts`:

- Turning costs speed. Too slow, or pulling the stick too hard, the aircraft stalls and drops a wing; ease off to recover. With the
  mouse the pilot never pulls too hard, but can still get too slow.
- Beyond its limit in a dive it loses a wing. Long turns above 5.5 g darken the sight and then weaken the pull.
- W opens the throttle and S closes it; W held at full throttle gives emergency power, for up to 40 s.
- Guns don't overheat but run out, and are loaded again after 40 s or at the end of the wave. Bullets slow down, drop, and hurt
  less from afar. No missiles, no help with aiming, and touching the ground is a crash.
- Bosses and dive bombers, and the bomber whose gunner you are, still fly by the arcade rules. Best scores are kept apart.

**Damage** goes by parts: engines lose power and burn, a damaged wing drops and can break off, a hit tail
makes the aircraft wander, tanks leak and catch fire (boost blows the flames out). The panel next to the
instruments shows the state of each part and where the bullets went in. Aircraft can collide: a graze damages,
a hard knock tears off the wing or tail that was hit. What is left breaks up on the ground.
A wing loses its tip first: the aircraft still flies, but pulls to that side. With all engines dead it glides, and touching
the ground is a crash. Without a wing it spins, without a tail it tumbles, otherwise it dives.

**Career** (`src/progress.ts`): every game's score adds up. Six aircraft are open from the start and the rest open one by one;
fourteen medals, six of which bring a paint scheme for your squadron. It is kept in the browser. Whoever had played before
keeps all the aircraft there were. `?unlock=all` opens everything for that visit.

**Targets on the ground and at sea** (`src/ground.ts`, one line for each in `FORCES`), in some waves and, if you ask for them, in
quick fights, for extra points. Missiles lock onto them when no aircraft is in front; the Corsair's rockets do twice the damage.
Most of them fire back:

| Target | What it does |
|---|---|
| Lorry, fuel tank, parked aircraft | Nothing. Burning fuel sets off whatever is within 38 m |
| Gun, gunboat | Shells that burst near you |
| Tank, flak lorry | Streams of tracers aimed ahead of you: keep turning. Bullets do little to a tank |
| Rocket battery | A rocket that follows you, slowly: turn hard and it loses you. Not below 40 m |
| Hangar | Sends up fighters, three for each hangar in every wave (Girona). The airfield's lost guns are replaced every wave, and more are brought up |
| Freighter, destroyer, cruiser | Tracers; the warships burst shells too, and the cruiser launches rockets. Torpedoes sink them; bullets hardly scratch them |

**Torpedoes** (`src/torpedoes.ts`): let go below 60 m, or they break. The circle shows where to aim, ahead of the ship, and turns
green when the crew can do the rest (not with realistic flight: there it runs straight ahead). A wave of a convoy ends when its
freighters are sunk or in port; more than three in port (five in endless) and the battle is lost. The escort doesn't count.

**Large quick fights** have up to 100 aircraft in the air; the rest arrive in flights as others fall. The losing team takes a
bit less damage, so that even fights stay close. After a victory you can go on flying over the place for as long as you like.

**Upgrades**: after each wave of a mission or endless battle you choose one of three (`src/upgrades.ts`), by
mouse, keys 1 to 3 or gamepad, while the battle waits. They last until the game ends, also with your next aircraft.

**Weather**, chosen in the menu, or changing with every wave (every 70 s in quick fights):

| | You see | Effects |
|---|---|---|
| Sunny | everything | none |
| Cloudy | 6 km | light gusts |
| Low clouds | 5 km | the clouds hang at the height of the fight |
| Mist | 7 km, some 3 km through it | a thin layer over the lowest ground |
| Fog | 12 km, some 500 m in it | a thick layer, some 120 m deep; missiles lock from 15% closer |
| Sunny showers | 6 km | light gusts, guns cool a little faster; a rainbow opposite the sun |
| Rain | 2.7 km | gusts, missiles lock from 20% closer, guns cool faster |
| Thunderstorm | 2.1 km | strong gusts, missiles lock from 35% closer, lightning hits those near the ceiling |
| Snow | 1.7 km | gusts, missiles lock from 30% closer, ice that slows you until you boost |

Fog hides everyone alike: enemy pilots lose you in it, and guns on the ground don't aim through it (`fogged` in
`src/clouds.ts`). It isn't offered where there is something to attack on the ground or a battery to man (`noFog` in
`src/main.ts`), which get mist instead, and doesn't come by itself when the weather changes. The daily challenge keeps its
five weathers, so that no day's changes. A rainbow also stays for a minute when the sun comes out after rain.

Enemies farther away than that have no marker, but bombers do and the map still shows everyone. Gusts shake all
aircraft and spoil the enemy's aim too.

**Kill camera**: slow motion round the aircraft whose fall ends a wave or the game, never in the middle of a fight.

**Photo mode** (pause → Photo mode, or beside “Choose your aircraft”, for the place alone in the weather and at the hour chosen): the battle stands still and the camera is free, with mouse and keys, gamepad or fingers.
*Save the picture* writes it in full resolution, without the display and with the credits of the data; on phones it opens the share
sheet. **Watch the last kill** plays the last aircraft you shot down again, from five seconds before, with a film camera or your own;
stop it anywhere and save a picture.
Meanwhile your aircraft flies itself and nothing can hurt it. A click skips it; Settings turns it off.

**Video of the last kill** (pause or end of a battle → Video of the last kill, or Make a video in the replay): about 14 seconds in MP4 with sound,
to share, save or post on X. In the replay, the video follows your own camera if you have taken it. It needs a browser that can encode H.264 (WebCodecs).

**Super bosses** in quick fights: the menu adds up to three of each to the enemy's side. They have no overall
strength: burn every gas cell or stop every engine. They roam the area instead of bombing.

| | |
|---|---|
| Zeppelin | Armoured airship: six gas cells, seven gunners |
| Gigant | Me 323: six engines, five gunners |
| Titan | An invented fortress, twice the size of a B-17: six engines, seven gunners, faster |
| Hydra | A dark airship that launches two fighters every 14 s, up to six in the air at once |

Add `&wave=10` to the address to start at that wave, for example `?battle=barcelona-endless&wave=20` for the
airship, with a random upgrade for each wave skipped. `&planes=90` makes massive fights: that many aircraft in each wave, a third of them on your side
(up to 200). Those games don't count for the best score.

**Clouds** are real volumes, more of them the worse the weather, from halfway between the usual height of the fight and the ceiling. You can fly in
and hide: enemies hold their fire if a cloud is in between, and you lose sight of them too (bombers are always reported). They throw shade on the
ground and show in the water. The slowest phones go without.

**The sea** has swell and white crests that grow with the wind, wakes behind the boats, and columns of water where bombs, bullets or aircraft
fall in. Below 15 m aircraft raise spray.

**The anti-aircraft battery** (`src/post.ts`): in `rovira` you have no aircraft. You aim a machine gun, and the four 105 mm guns fire
where you look, their shells bursting near whoever is close to the line of sight. Upgrades of its own between waves.

**Your own aircraft** (`src/planes/own.ts`): in the paint chooser, the pencil. Colours above, below and on the bands, a pattern, an
emblem and a number; emblems and patterns open with medals. The rest of the squadron wears it too, without the number.

**Buildings come down** (`src/ruins.ts`) in 3D Barcelona under large bombs and falling aircraft: the floors sink in dust and leave
a gap with the rooms showing. Up to 24 at a time (12 on phones); you can fly through what is left.

**Everything else breaks too.** Houses in Vilanova, Núria, Mallorca and L'Hospitalet fall to pieces, wall by wall, and leave a heap
(`src/collapse.ts`; 60 at a time, 16 on phones). Fire jumps from house to house with the wind, and eats its way through the woods in
a black circle that grows. Bombs throw trains off the rails, or break the rails before them, and turn cars over; traffic stops at the
rubble and turns round. Bridges fall bay by bay. The next game starts with all of it whole.

**Time of day**, also in the menu: dawn, day, dusk or night (some missions have their own; the daily challenge is always by day).
With *Time goes by during the battle*, each lasts five minutes and leads to the next.
**Hide and hunt** (`src/stalk.ts`). Enemy fighters only know where you are while they can see you. Clouds, hills, the sun behind you, flying close to the ground below them and, at night, distance all hide you; firing at night gives you away from farther. Whoever loses you guesses for a second or three, then circles wider and wider round the place where you were last seen; after 25 s with nobody seeing you, the ground reports roughly where you are. Hitting someone who hadn't noticed you and shooting them down within 6 s is an ambush, for extra points. It doesn't apply to the bomber's gunner or the battery, nor to bombers and bosses.

**The logbook** of the campaign (`src/campaign.ts`) has a page for you and one for each pilot: missions, victories, decorations and, for those who didn't come back, where. Each pilot is also good at something: seeing farther, aim, toughness, luck, guarding you or learning fast.

**The moon** (`src/moon.ts`) has tonight's real phase, or that of the day of the historical battles whose date is known. It rises and sets on the same clock as the sun, is lit from the sun's side, and shows by day too. Its light on the ground, the clouds and the sea depends on its phase and height; with a new moon there are only stars. If the hour stands still, it is the one of the night when the moon is best seen. It doesn't change how far you see or how well anyone aims. `?moon=90` chooses it (0 new, 90 first quarter, 180 full, 270 last quarter).

Over an enemy place (Tarragona, Girona) the searchlights are the enemy's: they look for you, everyone sees whoever they catch, and
the guns aim better at them; in the dark, worse.
At night you see 1.3 km, except what a searchlight has caught and bombers, seen from a little farther, and everyone aims worse.
Off Barcelona there are boats. The lighthouses stand where they really are, from the Meda Gran to the Ebro Delta, and by night they have their real rhythm.
Vehicles of the thirties drive on every road and street, day and night (`src/traffic.ts`, `src/cars/`): avenues are busier than side streets, the middle of a town
than its edges, and there is less traffic by night. Taxis and buses are mostly in avenues, lorries and vans by the docks, factories and country roads, and there are few
Hispano-Suizas. They keep to the right, queue, and take turns at the crossings of the cities. In places with photos of 1956 there are none.
Barcelona has windows, and lamps along its real streets; so do the villages around Núria, Pedraforca and Montserrat, with a light at
lonely houses. Stadiums and the sanctuaries of Núria and Montserrat are floodlit (`src/citylights.ts`, `src/floodlit.ts`). Places with photos of 1956 have no lights: the streets known are today's.

The historical battles of the Spanish Civil War are off the menu for now, but still in the code:
`?battle=madrid`, `jarama`, etc. (ids in `src/battles.ts`). The rest of the menu is written for the arcade.

**Two sides** (`src/factions.ts`). Missions, endless, historical battles and the campaign can be flown for Falcó or for Foc (the Republic or Franco's side in the real ones). Each battle has a twin whose id ends in `-red`, turned round: who defended attacks, with bombers of its own to escort. In the code the player's team is always `rep`; `battle.faction` says which side it is. Each side flies its own ten fighters and has its own campaign. Quick fights offer every aircraft that the career points have opened.

**The front** (`src/front.ts`). Each of the eight mission places belongs to one side; winning or losing a mission there can change it.

**The front page** (`src/newspaper.ts`). After a battle, a made-up newspaper tells it, with a photo; and the other side's paper tells it its own way. It comes spinning as soon as the game ends, with the figures and the buttons beside it; *Save the picture* keeps it, and a click opens it large.
Over a town it has a damage report with a map (`src/cityplan.ts`): explosions, fires, and buildings damaged or destroyed (`src/harm.ts`). That damage counts for the score during the battle: against whoever defends, for whoever attacks, and for nobody in a free for all.

**Crashes.** Flying into the ground, the water, a building or an airship destroys the aircraft, for everyone. Only a touch that is almost level scrapes along, with damage (`SCRAPE` in `src/arcade.ts`).

**Vapour trails** behind aircraft high up, and **birds** (`src/birds.ts`) that fly off when an aircraft comes near.

**The sky of the menu** glides from one weather or hour to another (`glide` in `src/weather.ts`). In the menu the clouds hang over the camera and have their own amounts (`HEAPS`), so that each weather is told from the others and none hides the place.

**Sharper photos.** Photo mode runs at the best quality (`sharpen` in `src/main.ts`): full resolution, ground photos up to level 19, and tiles as fine as the lens needs (`sharp` in `src/terrain/terrain.ts`). On cliffs, where a photo from above is only smears, the rock is drawn by the shader (`cliffRock`) with the photo's colour.

## Controls

Point the mouse where you want to fly. Left button or Space fires, F or the middle button launches a missile
at the enemy in the diamond, right button or Z zooms, Shift or W boosts, S brakes, arrows are the stick (for
loops and rolls), Q/E rudder, Tab selects an enemy and V looks at it, C changes view, Esc pauses.

**Controllers** (`src/gamepad.ts`), by Bluetooth or cable: pair it in the system's Bluetooth settings, open the game and press any button,
since browsers hide controllers until then. Xbox, PlayStation and Switch buttons are called by their own names. The left stick points
where to fly, like the mouse, and the right one aims finely; near an enemy the aim leans a little towards it. RT fires, LT zooms, A
launches a missile or bomb, B changes view, X selects the next enemy and Y looks at it, LB boosts, RB brakes, the right stick pressed looks
round, the cross is the stick of the aircraft (for loops and rolls) and Start pauses. The battle pauses if the controller in use is lost.
In the menus: stick or cross to move, A to choose, B to go back, LB/RB to change step, Start to go on.

**Controls page** (menu, pause or Settings → Controls; `src/controls.ts`): ready-made layouts, and one of your own once you change
anything. Controllers have *Point and fly* (the usual one), *Speed on the triggers*, *Roll and pull* and *Stick and rudder*, chosen
separately for arcade and realistic flight; the keyboard has one for each hand on the mouse and one without it. Below are every button and
key, what each stick does, and the precision: sensitivity, curve and dead zone of the sticks, with a live picture of them; of the mouse,
sensitivity, finer when it moves slowly, and slower when zoomed in; of the keys, how far and how fast they push the stick. X (or the right stick
pressed) looks round while it is held. In arcade flight a trigger brakes as far as it is pressed, and boosts past the middle; in realistic flight it
moves the throttle, which stays there, and the aim has no help.

**Graphics quality** (Settings) is automatic: resolution, detail, smoke, traffic and smooth edges go down when the frame rate does, and up
again when there is room. Where it settles is remembered. High, medium and low fix it. The settings show the level and the frame rate now.

**Phones and tablets**, held sideways: the left thumb steers with a stick that appears where it lands; the right one has fire
(slide it to aim finely), missile, boost, brake and target (tap for the next enemy, hold to look at it). Near the spot to aim at,
the aim leans towards it a little. Graphics are lighter: fewer pixels, a coarser city, up to 60 aircraft in quick fights.
`?touch=1` and `?lite=1` try the controls and the graphics on a computer, `=0` turns them off.

Settings has volumes, colours for colour blindness, full screen and the language.

In missions with bombs, the missile key drops one: the cross shows where it would fall, and turns green over a target.
As gunner the pilot flies: aim with the mouse, fire as usual, C to look from outside.

## How it works

| File | What it does |
|---|---|
| `src/battles.ts` | The battles as data: history, aims, aircraft, targets, guns |
| `src/planes/specs.ts` | Performance and armament of each type |
| `src/planes/models.ts` | **Where each aircraft's 3D model comes from** |
| `src/planes/shapes.ts`, `livery.ts`, `coded.ts` | The models built in code: dimensions, paint, assembly |
| `src/planes/details/`, `detailed*.ts` | Aircraft measured on drawings (one file each, with its sources) and the meshes built from them. The engines, guns and pilot must be in the same place in `shapes.ts` and `specs.ts` |
| `src/planes/paint*.ts` | Panel lines, rivets, wear and markings painted on them |
| `src/effects.ts`, `scripts/bake-fire.mjs` | Fire and smoke: animated pictures of a fire simulated in 3D, in `public/fire/` (baking them takes about 4 minutes and needs `cwebp`) |
| `src/firelight.ts` | The light that the flames throw on the ground, the buildings, the aircraft and the smoke |
| `src/planes/zeppelin.ts` | The airship's model, with a frame under the skin of each gas cell |
| `src/plane.ts` | Flight: lift, drag, thrust and gravity on a point mass |
| `src/pilot.ts` | Computer pilots; `steer()` flies them (the player's mouse flight in arcade is `flyTo()` in `plane.ts`) |
| `src/world.ts` | The battle: guns, bombs, hits, anti-aircraft fire, result |
| `src/arcade.ts` | Arcade mode: arenas, area limits, waves, bombers, score, handling of each aircraft |
| `src/daily.ts`, `src/progress.ts` | The daily challenge; points, medals and what they open |
| `src/ground.ts` | Targets on the ground and at sea |
| `src/touch.ts`, `src/device.ts` | Controls on the screen; is this a phone? |
| `src/gamepad.ts` | Controllers: which one is in use, the order and names of its buttons, vibration |
| `src/controls.ts` | The page of the controls: layouts, buttons, keys and precision |
| `src/padmenu.ts` | The menus with a gamepad |
| `src/upgrades.ts` | The upgrades and what each one changes |
| `src/weather.ts` | Each weather's look and effects, rain, snow and lightning; `uAtm` in `sky.ts` takes it to every shader |
| `src/showcase.ts` | The chosen aircraft on show in the menu |
| `src/killcam.ts` | The kill camera |
| `src/clouds.ts` | Clouds with a volume: the map of where they are, their noise, how they are drawn, and who is hidden by them |
| `src/sea.ts` | The sea: waves, crests, wakes, rings, splashes and spray |
| `src/replay.ts` | The last kill again: keeps the last seconds of the battle and plays them back |
| `src/clip.ts` | The last kill as an MP4: the replay drawn picture by picture, with its sound, credits and the name of the game |
| `src/studio.ts` | Photo mode: free camera, controls of the replay, saved pictures |
| `src/traffic.ts` | The cars on all the roads: how many, which, and how they drive (`TOWNS`, `KINDS`, `MIX`); boats |
| `src/power.ts` | Power lines: pylons, wires, and what hits them (`strike`), warnings (`ahead`), and how high computer pilots stay (`topAt`) |
| `src/lighthouses.ts` | The lighthouses seen from the battles, and their light; places, shapes and rhythms are in `shared/lighthouses.ts` |
| `src/audio.ts` | What is heard, from where and how loud: engines with Doppler, guns by calibre, near and far explosions |
| `src/music.ts` | The conductor: plays the score, and more instruments join in as the fight heats up |
| `src/sound/` | Every sound, calculated in a worker when the page opens: `effects.ts`, `engines.ts`, `orchestra.ts`, and the music as written in `score.ts`. `npm run listen` records it all in WAV files |
| `src/radio.ts` | Radio calls: captions, spoken with the voices installed on the computer (nothing is sent anywhere) |
| `src/i18n.ts`, `src/lang/` | Languages; the English text is the key. The historical battles are only in English |
| `src/boss.ts` | The bosses: engines or gas cells and gunners, each with its own strength |
| `src/damage.ts` | Damage by parts, where bullets go in and out, parts breaking off |
| `src/chart.ts` | Where each hole falls on the small drawing of the aircraft in the corner |
| `src/planes/coat.ts` | Worn paint that grows in battle: dirt, oil, soot, chips, and raindrops. Every effect can be tried in the panel of `hangar.html` |
| `src/planes/flames.ts`, `src/casings.ts`, `src/glow.ts` | Exhaust flames, falling cartridge cases, halos round what shines |
| `src/cars/` | Nine vehicles of 1929–37 modelled in code (`models.ts`), on show in `hangar.html?car=taxi`. `pool.ts` draws the lighter versions of the game, `roads.ts` reads the roads, their crossings and heights |
| `src/ships/` | Ships modelled in code (`models.ts`), on show in `hangar.html?ship=destroyer`, and used in every battle at sea. |
| `src/trains/` | Trains of the 1930s modelled in code (`models.ts`), on show in `hangar.html?train=coast`. `run.ts` runs them on the railways of Catalonia (`public/rails/`, made by `scripts/build-rails.mjs` from OpenStreetMap). After changing a model: `node scripts/build-trains.mjs` |
| `src/hall.ts`, `src/orbit.ts` | The hangar page: aircraft, cars, trains, ships, buildings and objects, each with its panel; its camera, which stays above the floor |
| `src/assets.ts`: `WORKS`, `tramway` | The Pirelli works of Vilanova, over the air photo of 1956, with photos of 1969 and later for the shapes of the west side, and for the east side as it was before 1939 a postcard of about 1910, a photo of 1906 and an air photo of the 1930s. The houses beside it: `python3 scripts/build-towns.py vilanova-works <cadastre dir> -` |
| `src/trees.ts` | The street and park trees of Barcelona (`?trees=0` turns them off; not on phones), and `press`, which takes the melted ones out of the 3D city and lets the walls behind them down to the pavement. Data: for each square kilometre, `sh scripts/build-trees.sh <tile.laz> <heights dir> 430582` and `touch <heights dir>/430582.ok`; then `python3 scripts/build-trees.py barcelona <lists dir> <heights dir>` (`only` after it: just the squares in that folder again). The ICGC's tiles 431582 and 433584 have no buildings, so `scripts/roofs.py` finds their roofs by their echoes |
| `src/things.ts` | The buildings and objects of the hangar, the very models of the battles: `hangar.html?building=nuria`, `hangar.html?object=tank` |
| `src/gear/` | Vehicles, guns, stores and places on land modelled in code (`models.ts`, `places.ts`), from shared parts (`kit.ts`) and with one paint shader (`coat.ts`: camouflage, chips, mud, rust, burnt). Foc has the Panzer IV and grey or sand paint, Falcó the T-34 and green. `gear.ts` builds the near and far versions |
| `src/armed.ts` | What ships and land objects share: guns that turn to follow a target, muzzles, burning |
| `src/planes/torn.ts` | Real holes in the skin: the cut in the shader, torn edges, ribs and spars under it (`hangar.html?plane=i15&holes=1`) |
| `src/planes/stuffs.ts` | What each aircraft is covered with: metal, fabric or wood |
| `src/searchlights.ts`, `src/citylights.ts` | Beams that follow the enemy at night; the lights of the city |
| `src/lampposts.ts` | The posts under those lights, seen from nearby: four models in three versions each, down to a pole that fades away at 700 m (200 m on phones). Which way each points is in `public/lamps/` |
| `src/campaign.ts` | The campaign: stages, aircraft, pilots and what has been done |
| `src/post.ts`, `src/ruins.ts`, `src/marks.ts` | The battery on the ground; buildings that fall; burns, craters and fires that spread |
| `src/collapse.ts`, `src/scorch.ts` | A house of a town in pieces; burnt ground and trees |
| `src/torpedoes.ts` | Torpedoes: how they fall and run, and where to aim them |
| `src/missiles.ts`, `src/assets.ts` | Homing missiles; the ships, camp, airfield and radars to protect |
| `src/fleet.ts` | Which aircraft models are in memory: those of this wave and the next |
| `src/planes/paint.ts`, `paint.worker.ts` | Textures of the coded aircraft, painted in a worker; blue and red share all but the colour |
| `src/planes/compress.ts` | Compresses those textures in the worker (BC7, BC5, BC1): a quarter of the memory or less |
| `src/planes/far.ts` | Simpler versions of every part for aircraft in the distance |
| `src/planes/batch.ts` | Draws the same part of all aircraft of a type in one go |
| `src/planes/skin.ts`, `src/near.ts` | Fast searches: where a bullet meets the skin, and which aircraft it is near |
| `src/fps.ts` | Frame rate panel with its history |
| `src/uploads.ts` | Sends textures to the GPU a few per frame and frees their copies in main memory |
| `src/cities.ts` | 3D city (from `flightsim/`), plus the roof heights used for collisions |
| `src/citypack.ts`, `citypack.worker.ts` | Compresses the city's photos as they arrive, off the main thread |
| `src/terrain/photos.ts` | 1956–57 aerial photos with colour from modern ones; only modern ones in arcade |

## Measuring

With `npm run dev` running, `npm run bench` shows frame times and memory over Barcelona with 90 aircraft and
heavy smoke, in headless Chrome. `--shots folder` saves pictures from fixed places to compare two versions.
Other programs using the GPU change the times a lot: compare runs made one after the other.

## Pictures of the menu

With `npm run dev` running, `npm run pictures` makes those in `public/menu/` again: the aircraft, the bosses and the
places. Names after `--` make only those, for example `npm run pictures -- p51`. Run it when a model changes; a new aircraft
also needs its name in `scripts/pictures.mjs`.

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
author's credit to the menu footer (`index.html`) and to [`NOTICE`](../../NOTICE) if the licence asks for it.

## Data

- Photos: IGN Spain, "Vuelo Americano serie B" 1956–57 (`pnoa-historico` WMS) and PNOA, CC BY 4.0 scne.es,
  combined and coloured.
- Elevation: [Mapterhorn](https://mapterhorn.com/attribution) (in Spain, IGN's 2 m and 5 m models,
  CC BY 4.0 scne.es), with AWS Terrain Tiles as a fallback. It is today's ground: reservoirs, motorway
  cuttings and quarries newer than the photos are in it.
- A few false peaks in that model, around Núria and south-west of Montserrat, are replaced with ICGC's 5 m
  elevation model (CC BY 4.0): `src/terrain/patches.ts`.
- Trees of Barcelona's streets and parks: [Ajuntament de Barcelona, Open Data BCN](https://opendata-ajuntament.barcelona.cat/), CC BY 4.0; their heights from the ICGC's LiDAR, CC BY 4.0. The idea of using that list came from [Volta](https://github.com/jcllobet/volta) (MIT); none of its code or files are used.
  All other trees (gardens, woods, Girona, Tarragona, Vilanova, Núria, Montserrat) are the tops of crowns found in that LiDAR: `scripts/build-trees.py`, drawn by `src/trees.ts`. In Vilanova only where the photo of 1956 has one.
  Those of Sant Feliu de Guíxols are the dark spots of the photo of 1956 (IGN, CC BY 4.0 scne.es), without the houses and their shade; the rows of the promenade and the Rambla are planted along those in it (`build-trees.py guixols`). Heights and kinds are guessed.
- Façades of Barcelona up close (`public/facades/`, `src/facades.ts`): walls after the outlines, floors and dates © Dirección General del Catastro (INSPIRE buildings, transformed), heights from the LiDAR, colours from the ICGC's 3D city; windows, balconies and shops are invented after the age of each house. By night the lit windows are theirs.
  `python3 scripts/build-facades.py` makes the walls and `node scripts/facade-colours.mjs` the colours: after new walls, take the colours again. For some square kilometres only, see the top of `build-facades.py`.
- Streets up close (`src/streets.ts`): along the same roads as the cars, © OpenStreetMap contributors; markings are invented. L'Hospitalet, that the 3D city doesn't have, is made like Vilanova (`build-towns.py hospitalet`, `scripts/city-cover.mjs`), as it is today.
- The lighthouses are modelled in `shared/lighthouses.ts`, for the flight simulator too, which has more of them (here, only those with `game`, that can be seen from the battles): places from OpenStreetMap, heights and rhythms from the lists of lights, and shapes after photos. Battles of the war over old photos only have those that were already there, and dark; the height of the ground under each is written there too.
- The Sagrada Família, the Columbus monument, Montjuïc castle and the harbour cable car are modelled in `src/landmarks.ts`, on the places that the LiDAR gives them. `?fronts=0` leaves out façades, streets and landmarks, to compare.
- Power lines of today (`src/power.ts`, `public/power/`; shapes shared with the flight simulator, `shared/powerlines.ts`): places © OpenStreetMap contributors, ODbL; sizes are usual ones for the voltage, and the orange and white balls are invented, to see the wires in time. Aircraft can hit them: a pylon brings them down, a wire breaks and damages them. Not in battles over the photos of 1956, nor in the Ebro delta, where the map has none. `?power=0` leaves them out.
- Street lamps and night traffic: along the streets of © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, ODbL.
  `node scripts/build-roads.mjs` makes `public/roads/` (all the roads for cars), and `node scripts/build-lamps.mjs` makes `public/lamps/` and `src/floodlit.ts` from them, which is under the same licence.
- Houses of Sant Feliu de Guíxols in 1938 (`python3 scripts/build-towns.py guixols <cadastre dir> <heights dir>`, zip 17170 of the INSPIRE feed): outlines, floors, uses and dates © Dirección General del Catastro (Ministerio de Hacienda), transformed: only those of up to 1938, with plain houses by guess where newer ones stand in old streets. Heights go by the floors, on the ground of Mapterhorn. The town hall that the bombs of 22 January 1938 destroyed, and the monastery, are drawn after photos.
- Houses of l'Estartit and the Medes (`python3 scripts/build-towns.py costabrava <cadastre dir> <heights dir>`, zip 17212 of the INSPIRE feed), as they are today: outlines, floors, uses and dates © Dirección General del Catastro (Ministerio de Hacienda), transformed; roofs, and the trees (`build-trees.py costabrava`), from the ICGC's LiDAR territorial v3r1, CC BY 4.0.
- Houses of the coast of Mallorca, from Porto Cristo to Cala Millor: outlines, floors and dates © Dirección General del Catastro, transformed. Those of up to 1956 for the battle of 1936, all of today's for endless and quick fights. Roofs and heights are guessed from the floors until there is LiDAR (see `scripts/build-towns.py`).
- Shorelines of the Ebro delta, the Costa Brava, Sant Feliu de Guíxols and Mallorca, where heights and colours don't tell the sea from the land: outlines © OpenStreetMap contributors, ODbL. `python3 scripts/build-water.py delta <directory>` makes `public/water/delta.png`, drawn by `src/water.ts`. `src/horizon.ts` works out where cliffs hide the sun from the water.
- On steep ground near the aircraft the terrain is finer: heights 0.9 m apart where Mapterhorn has them (smoothed: they hold about 6 m of real detail), cells of 1.8 m
  and photos of 0.22 m per pixel (`steep`, `closeUp` in `src/terrain/terrain.ts`). Not on phones, nor over the photos of 1956.
- Buildings of Vilanova and of the Núria sanctuary (`public/towns/`, made by `scripts/build-towns.py`, drawn by `src/town.ts`):
  outlines © Dirección General del Catastro (INSPIRE buildings, transformed: only those from before 1956, some replaced ones guessed; `python3 scripts/style-towns.py <building.gml> <buildingpart.gml>`, after it, tells works, farms, public buildings and the houses of 1920–56 from the old ones) and
  roofs from the ICGC's LiDAR territorial v3r1 (CC BY 4.0). Walls, windows and colours are invented;
- 3D cities (Barcelona, Tarragona 2015, Girona 2014): © Institut Cartogràfic i Geològic de Catalunya (ICGC), streamed from its servers;
  `public/cities/` holds only the index of tiles.
  `node scripts/build-city-index.mjs` builds it from `flightsim/`'s, with everything within 5 km of the battles (1.2 km for Tarragona) in
  it, so that the game asks for meshes only. `source` in `cities/index.json` says which server has the meshes.
  The whole flight area loads at 1 m detail while the menu is open; in flight, detail goes down with the distance all round
  (`PreloadPlugin` in `cities.ts`, `CITY_ERROR` in `main.ts`); tiles take up to 1.6 GB of memory (`CACHE_BYTES` in `cities.ts`).
  Nothing about the city is read back from the GPU, which would stop the game: heights of roofs and what hides the ground come from
  `src/citymap.ts`, exact heights from `src/fall.ts`.
