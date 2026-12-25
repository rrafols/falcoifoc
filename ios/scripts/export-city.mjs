// Packs the index of Barcelona's 3D model (combat/public/cities, 23 MB of JSON) into 2 MB for the iOS app.
//   node ios/scripts/export-city.mjs
// city.bin: "CITY", number of blocks, number of tiles (u32); per block: root tile (u32), what to add to the number of digits to
// get the level (u32), 120 bytes of address; per tile, 40 bytes: centre (ECEF, 3 f64), radius (f32), geoid (f32),
// first child (u32), children (u8), log2 of the geometric error + 8 (u8), digit (ASCII), 1 = with a file (u8).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ecefToGeodetic } from '../../combat/src/geo.ts';
import { geoidHeight } from '../../combat/src/geoid.ts';

const cities = new URL('../../combat/public/cities/', import.meta.url), out = new URL('../Packages/Terrain/Sources/Terrain/Resources/', import.meta.url);
const FINEST = 0.25; // m; the 12 cm level is three quarters of the files, and not worth its memory on a phone
const parse = (uri) => /^(?:.*\/)?Data\/((?:\d+\/)*)L(\d+)_(\d+)\.(b3dm|json)$/.exec(uri);
const tiles = [], blocks = [];
/** An empty corner, or an index of its own with nothing in it. */
const useful = (t) => t.boundingVolume.sphere[3] > 0 && t.geometricError >= FINEST && (t.content || t.children?.some(useful));

/** Some branches are in files of their own, on the survey's server; kept in ios/build so that they are only asked for once. */
const kept = new URL('../build/city/', import.meta.url);
mkdirSync(kept, { recursive: true });
async function branches(root, base, id) {
  const all = [], open = [root];
  while (open.length) {
    const t = open.pop();
    if (t.content?.uri.endsWith('.json')) all.push(t);
    open.push(...(t.children ?? []));
  }
  const one = async (t) => {
    const path = t.content.uri.slice(t.content.uri.indexOf('/') + 1), file = path.slice(0, -5) + '.b3dm';
    // No finer level below: the file has the name of its index.
    if (t.geometricError > FINEST && t.boundingVolume.sphere[3] > 0) {
      const copy = new URL(`${id}-${path.split('/').at(-1)}`, kept);
      if (!existsSync(copy)) {
        const r = await fetch(base + path, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(20_000) });
        if (!r.ok) throw new Error(`${r.status} ${path}`);
        writeFileSync(copy, await r.text());
      }
      const { root: r } = JSON.parse(readFileSync(copy, 'utf8')), folder = path.slice(0, path.lastIndexOf('/') + 1);
      const move = (q) => {
        if (q.content) {
          q.content.uri = `${id}/${folder}${q.content.uri}`;
          if (q !== r && q.content.uri.endsWith('.json')) all.push(q);
        }
        q.children?.forEach(move);
      };
      move(r);
      if (r.content?.uri !== `${id}/${file}`) throw new Error(`${path} holds something else`);
      t.children = r.children;
    }
    t.content.uri = `${id}/${file}`;
  };
  await Promise.all(Array.from({ length: 8 }, async () => { while (all.length) await one(all.pop()); }));
}

for (const { source, tileset } of JSON.parse(readFileSync(new URL('index.json', cities)))) {
  const { root } = JSON.parse(readFileSync(new URL(tileset.replace('cities/', ''), cities)));
  await branches(root, source.replace(/root\.json$/, ''), tileset.slice(7, -5));
  const block = { root: tiles.length, add: null, base: source.replace(/root\.json$/, '') };
  blocks.push(block);
  const queue = [];
  const put = (t, digits) => {
    const m = t.content && digits !== null ? parse(t.content.uri) : null;
    if (t.content && digits !== null) {
      if (!m || m[4] !== 'b3dm') throw new Error(`unexpected file ${t.content.uri}`);
      let left = m[3], folders = '';
      while (left.length > 3) { folders += left.slice(0, 3) + '/'; left = left.slice(3); }
      block.add ??= m[2] - m[3].length;
      if (folders !== m[1] || +m[2] !== m[3].length + block.add || m[3].slice(0, -1) !== digits) throw new Error(`the address of ${t.content.uri} doesn't follow the rule`);
    }
    const [X, Y, Z, r] = t.boundingVolume.sphere, [lat, lon] = ecefToGeodetic(X, Y, Z);
    const e = Math.log2(t.geometricError);
    if (e % 1) throw new Error('an error that is no power of two');
    const me = { X, Y, Z, r, n: geoidHeight(lat, lon), first: 0, count: 0, e: e + 8, digit: m ? m[3].at(-1) : '\0', file: t.content ? 1 : 0 };
    tiles.push(me);
    queue.push([t, me, m ? m[3] : '']);
  };
  put(root, null);
  while (queue.length) {
    const [t, me, digits] = queue.shift(), kids = (t.children ?? []).filter(useful);
    me.first = tiles.length;
    me.count = kids.length;
    for (const k of kids) put(k, digits);
  }
}
const HEAD = 12, BLOCK = 128, TILE = 40, b = Buffer.alloc(HEAD + blocks.length * BLOCK + tiles.length * TILE);
b.write('CITY', 0); b.writeUInt32LE(blocks.length, 4); b.writeUInt32LE(tiles.length, 8);
blocks.forEach(({ root, add, base }, i) => { const o = HEAD + i * BLOCK; b.writeUInt32LE(root, o); b.writeUInt32LE(add, o + 4); if (b.write(base, o + 8) > 119) throw new Error('address too long'); });
tiles.forEach((t, i) => {
  const o = HEAD + blocks.length * BLOCK + i * TILE;
  b.writeDoubleLE(t.X, o); b.writeDoubleLE(t.Y, o + 8); b.writeDoubleLE(t.Z, o + 16); b.writeFloatLE(t.r, o + 24); b.writeFloatLE(t.n, o + 28);
  b.writeUInt32LE(t.first, o + 32); b[o + 36] = t.count; b[o + 37] = t.e; b[o + 38] = t.digit.charCodeAt(0); b[o + 39] = t.file;
});
mkdirSync(out, { recursive: true });
writeFileSync(new URL('city.bin', out), b);
console.log(`city.bin: ${tiles.length} tiles, ${Math.round(b.length / 1024)} kB`);
