// Names of peaks and places of Catalonia (public/names.json), from OpenStreetMap.
//   node scripts/build-names.mjs <folder>     needs GDAL (ogr2ogr); downloads the map (280 MB) if it isn't there
// The folder can be the one of build-lamps.mjs. Each name is [kind, name, E, N, height, weight]: UTM 31N in m; the height in m, 0 if
// the map doesn't say; and how much it matters: people of a place, or m from a peak to the nearest higher one.
import { execFileSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { toUTM } from '../src/geo.ts';

const folder = process.argv[2];
if (!folder) throw new Error('Which folder? node scripts/build-names.mjs <folder>');
/** As in src/names.ts. */
const KINDS = ['city', 'town', 'village', 'hamlet', 'peak'];

const pbf = join(folder, 'cataluna.osm.pbf');
if (!existsSync(pbf)) {
  const res = await fetch('https://download.geofabrik.de/europe/spain/cataluna/cataluna-latest.osm.pbf', { headers: { 'User-Agent': 'street-lamp-bake/1.0' } });
  if (!res.ok) throw new Error(`Geofabrik: ${res.status}`);
  writeFileSync(pbf, Buffer.from(await res.arrayBuffer()));
}

// GDAL's own settings leave heights out.
const config = join(folder, 'names.ini');
writeFileSync(config, '[points]\nosm_id=yes\nattributes=name,name:ca,place,natural,ele,population\nother_tags=no\n');
function points(where) {
  const text = execFileSync('ogr2ogr', ['-f', 'GeoJSONSeq', '-lco', 'COORDINATE_PRECISION=6', '/vsistdout/', pbf, 'points', '-oo', `CONFIG_FILE=${config}`, '-where', where], { maxBuffer: 1e9, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  return text.split('\n').filter(Boolean).map((line) => {
    const { properties: p, geometry } = JSON.parse(line);
    const [lon, lat] = geometry.coordinates, [E, N] = toUTM(lat, lon);
    // On a border, one name for each side: "Pica d'Estats / Pique d'Estats".
    const name = p.name?.includes(' / ') ? p.name_ca ?? p.name.split(' / ')[0] : p.name;
    return { name: name?.trim(), tags: p, E: Math.round(E), N: Math.round(N), ele: Math.round(parseFloat(String(p.ele ?? '').replace(',', '.'))) || 0 };
  }).filter((p) => p.name);
}

const places = points(`place IN ('city','town','village','hamlet')`).map((p) => ({ ...p, kind: p.tags.place, weight: parseInt(String(p.tags.population ?? '').replace(/[.,\s]/g, ''), 10) || 0 }));
const peaks = points(`natural = 'peak'`).filter((p) => p.ele < 3500);
// Highest first, so that whatever is higher comes before.
peaks.sort((a, b) => b.ele - a.ele);
peaks.forEach((p, i) => {
  let d = 60_000;
  for (let j = 0; j < i; j++) if (peaks[j].ele > p.ele) d = Math.min(d, Math.hypot(peaks[j].E - p.E, peaks[j].N - p.N));
  p.kind = 'peak';
  p.weight = p.ele ? Math.round(d) : 0;
});

// The map names its two summits, not the mountain, which is known from farther than its height tells.
const pedraforca = peaks.find((p) => p.name === 'Pollegó Superior');
if (pedraforca) Object.assign(pedraforca, { name: 'Pedraforca', weight: 15_000 });
const montserrat = peaks.find((p) => p.name === 'Sant Jeroni' && p.ele > 1200);
if (montserrat) montserrat.name = 'Montserrat · Sant Jeroni';

const all = [...places, ...peaks], out = fileURLToPath(new URL('../public/names.json', import.meta.url));
writeFileSync(out, `[\n${all.map((p) => JSON.stringify([KINDS.indexOf(p.kind), p.name, p.E, p.N, p.ele, p.weight])).join(',\n')}\n]\n`);
console.log(KINDS.map((k) => `${all.filter((p) => p.kind === k).length} ${k}`).join(', '), `· without height: ${places.filter((p) => !p.ele).length} places, ${peaks.filter((p) => !p.ele).length} peaks`);
