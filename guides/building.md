# Building and publishing

## What you need

| For | Tools |
|---|---|
| Either web game | Node 22.18 or newer (`.nvmrc` has the version of the automatic checks) and a browser with WebGL2 |
| Some of the combat scripts (bench, pictures, trailer) | Google Chrome too |
| Making the data again | See the [data guide](data.md). Not needed to run or change the games |
| The iPhone and iPad app | A Mac with Xcode and [XcodeGen](https://github.com/yonaskolb/XcodeGen): [its README](../falco-i-foc/ios/README.md) |

## Commands

Each web game is an npm project of its own. In `flightsim/` or in `falco-i-foc/web/`:

```sh
npm install
npm run dev           # http://localhost:5174 (flight sim) or http://localhost:5177 (combat)
npm run build         # checks the types and builds into dist/
npm run build:pages   # the same for the published site: docs/flightsim or docs/combat
```

To play the combat game without internet, or without asking the public servers each time: [data guide](data.md#playing-from-your-own-disk).

Useful addresses of the combat game while developing:

- `/?battle=barcelona&unlock=all`: that battle chosen, with everything open.
- `/hangar.html`: aircraft, cars, trains, ships, buildings and objects, one by one.

## Builds

- **Version**: `major.minor.yymmddhhmmssSSS`. The first two come from `version` in `package.json`, the rest is the time of the build.
  It is printed when building, and shown in the credits of the combat menu and in the flight sim's help (`H`).
- **Size**: Vite minifies the code, and `scripts/small-shaders.mjs` takes comments and indentation out of the shaders marked
  `/* glsl */`. Nothing is obfuscated.
- **Paths** are relative, so `docs/` works in any folder of any server.
- **LiDAR**: the flight sim's published build has elevation models of less than 50 MB and no point clouds, which are too large for
  GitHub Pages. Where `flightsim/public/regions/` doesn't have them, the ones already in `docs/flightsim/regions/` are kept.

## The published site

`.github/workflows/publish.yml` builds both games from `main` and publishes them with the rest of `docs/` at https://falcoifoc.cat.
**It only runs by hand**: on GitHub, **Actions → Publish site → Run workflow**, or `gh workflow run publish.yml`. A push alone doesn't
change the site. The builds needn't be committed: those in `docs/flightsim/` and `docs/combat/` are replaced during the run, only there.

| | |
|---|---|
| `docs/index.html`, `docs/home/` | The start page and its pictures, written by hand |
| `docs/privacy.html` | The privacy page, written by hand |
| `docs/flightsim/`, `docs/combat/` | Builds, by `npm run build:pages` |
| `docs/CNAME` | The domain |

### Your own copy

1. Delete `docs/CNAME`, or put your domain in it.
2. In `shared/analytics.ts`, empty `ID`, or use your own and put your address in `HOSTS`.
3. Change `docs/privacy.html`, which says who runs the site and how to contact them.
4. On GitHub: **Settings → Pages → Source: GitHub Actions**, and your domain there, if you have one.
5. Run the workflow **Publish site**. Any other server will do too: `npm run build:pages` in both games, and copy `docs/` to it.

Keep the credits of the data on screen: their licences ask for them.

## Visit statistics

`shared/analytics.ts` counts visits, and which battles, places and routes are played, with Google Analytics. Nothing is loaded from
Google until the player accepts, and it can be turned off in the settings. It works only on the addresses in `HOSTS`, so never while
developing. With an empty `ID` nobody is asked.

## Automatic checks

`.github/workflows/checks.yml` builds both web games and checks the translations at each push to `main` and in each pull request.
The iOS app isn't among them: run its tests on a Mac.
