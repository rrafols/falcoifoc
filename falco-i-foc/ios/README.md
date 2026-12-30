# Falcó & Foc for iPhone and iPad

The air combat game of `../web`, written again in Swift and Metal. It runs none of the web's code: only data comes
from there (aircraft shapes and paint, places, texts, figures to compare with), exported by the scripts below.
iOS 18 or later.

From `falco-i-foc/`:

    (cd ios && xcodegen)        # writes Combat.xcodeproj, which isn't in git
    ios/scripts/install.sh      # builds, installs and opens it on the connected device

## On your own device

1. Xcode → Settings → Accounts: sign in with an Apple Account, then Manage Certificates → + → Apple Development.
2. Connect the device by cable, unlock it and tap Trust. Turn on Settings → Privacy & Security → Developer Mode; it restarts.
3. `ios/scripts/install.sh`, or `install.sh "name of the device"` if there are several.
4. The first time, on the device: Settings → General → VPN & Device Management → trust the developer.

With a free account the app stops opening after 7 days: install it again. If the bundle id is taken, copy
`Signing.example.xcconfig` to `Signing.xcconfig` and write another there.

## Parts

| Package | What it holds |
| --- | --- |
| `Core` | The types that the others share |
| `Sim` | Flight, pilots, damage, waves, anti-aircraft battery, campaign, replay |
| `Terrain` | Ground tiles, 3D Barcelona and its ruins, street lamps |
| `Models` | Aircraft and ships |
| `Render` | Metal: sky, clouds, sea, ground, smoke, night |
| `GameUI` | Menus, touch controls, HUD, photo mode, texts |
| `Audio` | Synthesised sound |
| `App` | Joins them |

Tests: `swift test` in each package, and the `Combat` scheme's UI test (title, menu, flight, pause, photo mode, quit).
The packages with heavy loops are compiled with `-O` in Debug too (`fast` in their `Package.swift`): without it the
simulator needs six times the processor. Remove it for a while to debug step by step.

## Scripts

| | |
| --- | --- |
| `export-data.mjs`, `export-models.mjs`, `export-city.mjs` | Bring the data from the web game after it changes |
| `web-figures.mjs` | Flight figures of the web game, which Sim's tests compare with |
| `install.sh` | Installs on a device |

Arguments to try things in the simulator: `-battle barcelona -plane bf110 -time night -pilot YES -tour YES -log YES`,
`-passing YES` (time goes by), `-paint own` (an example of own paint), `-ruins YES -tour YES` (watches a building fall), `-holes YES` (an aircraft full of holes), `-page aircraft` (straight to the menu).
How long the GPU takes over each pass, on the Mac: `TIMING=1 swift test --filter passTimes` in `Packages/Render`.

## Not there yet

Floodlit buildings and stadiums, lit boats and lighthouses, which the web game has at night.
