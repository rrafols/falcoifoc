# Falcó & Foc

An arcade air combat game over Catalonia: two fictional squadrons, one blue and one red, over real terrain and the 3D
city of Barcelona. It is a different game from the [flight sim](../flightsim), which has no fighting.

| Folder | What it is |
|---|---|
| [`web/`](web/README.md) | The browser game (TypeScript, three.js), and the scripts that make its data |
| [`ios/`](ios/README.md) | The iPhone and iPad app (Swift, Metal). It runs none of the web's code, but its data is exported from `web/` |

```sh
cd web
npm install
npm run dev     # http://localhost:5177
```

The scripts in `ios/scripts/` bring aircraft, battles and texts from `web/` to the app. Before you run them, see what fails now in the
[data guide](../guides/data.md#iphone-and-ipad-app).

One link to the flight sim remains: `web/scripts/build-city-index.mjs` starts from the index of 3D cities in
`flightsim/public/cities/`. It is only needed to make that index again.

Where the data comes from, and its licences: [`NOTICE`](../NOTICE).
