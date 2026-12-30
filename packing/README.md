# Packing the 3D cities

A trial, not used by the published games: the ICGC's 3D cities in about a tenth of their size.

    npm install
    node list-tiles.mjs                 # what there is in local-data/ → tiles.json
    UV_THREADPOOL_SIZE=16 node pack-cities.mjs barcelona-1 …   # → local-data/packed/; it can be stopped and run again
    node check-photos.mjs               # every photo opens
    npm run demo                        # before and after, side by side (node area.mjs first)

To play with them: `npm run dev:packed` in `falco-i-foc/web`. Tiles that aren't packed yet come from where they always did.
With `npm run dev:packed-only` they are left out: the coarser tile stays, and towns that aren't packed don't appear. Photos and
heights come from `local-data/`, and nothing is asked of other servers.

- `mesh.js`, `coder.js`: the format of the meshes, writer and reader. Positions are rounded, triangles that nobody would miss
  are left out, and the place of each corner on the photo isn't stored, as it follows from its position.
- `unpack.c`: the same reader for WebAssembly (`build-wasm.sh`), 5 to 6 times faster. `check-wasm.mjs`: that both give the same.
- `texture.mjs`: the photos, AVIF without the box round it.

The plan for hosting the data ourselves, on hold: [HOSTING.md](HOSTING.md). The games still stream everything as before.
