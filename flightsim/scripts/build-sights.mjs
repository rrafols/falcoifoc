// Castles, monasteries and well-known churches of Catalonia to find from the air (public/sights.json), from OpenStreetMap.
//   node scripts/build-sights.mjs <folder>     needs GDAL (ogr2ogr), and the map that build-names.mjs leaves in that folder
// Each is [0 castle, 1 church, name, E, N (UTM 31N, m), which one it is on the map, 1 = in Wikidata, so better known].
import { execFile } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { toUTM } from '../src/geo.ts';

const folder = process.argv[2], pbf = folder && join(folder, 'cataluna.osm.pbf');
if (!folder || !existsSync(pbf)) throw new Error('Which folder? node scripts/build-names.mjs <folder> first: it downloads the map');

const config = join(folder, 'sights.ini'), tags = 'name,name:ca,historic,castle_type,building,amenity,wikidata';
writeFileSync(config, `closed_ways_are_polygons=amenity,building,historic\n[points]\nosm_id=yes\nattributes=${tags}\nother_tags=no\n[multipolygons]\nosm_id=yes\nosm_way_id=yes\nattributes=${tags}\nother_tags=no\n`);
const WHERE = `historic IS NOT NULL OR amenity IN ('monastery','place_of_worship') OR building = 'cathedral'`;
const read = async (layer) => {
  const { stdout } = await promisify(execFile)('ogr2ogr', ['-f', 'GeoJSONSeq', '-lco', 'COORDINATE_PRECISION=6', '/vsistdout/', pbf, layer, '-oo', `CONFIG_FILE=${config}`, '-where', WHERE], { maxBuffer: 1e9 });
  return stdout.split('\n').filter(Boolean).map((l) => JSON.parse(l));
};

const CASTLE = /(^|\s|'|’)(castell|castellot|castellet|fortalesa|ciutadella|suda)(\s|$)/i;
const CHURCH = /(monestir|abadia|catedral|cartoixa|canònica|seu vella|sagrada família|santuari)/i;
/** Houses, cave paintings, signs or streets that only have a castle in their name. */
const NOT = /barraca|poblat|refugi|església|portal|porta |mas |pintures|escut|desaparegut|torrent|restes|claustre|ling$|missioner|cascada|^muralla|bateries|masia|^can |^casa|jardins|^(la )?sagrada família$|església sagrada/i;
function kindOf(p) {
  if (NOT.test(p.name)) return -1;
  const h = p.historic ?? '';
  // Palaces in a street aren't told from other roofs.
  if (h === 'castle' || h === 'fort') return /palace|manor/.test(p.castle_type ?? '') && !CASTLE.test(p.name) ? -1 : 0;
  if (/^(ruins|archaeological_site|monument|heritage|tower)$/.test(h) && CASTLE.test(p.name)) return 0;
  const church = p.amenity === 'place_of_worship' || p.amenity === 'monastery' || p.building === 'cathedral' || /^(monastery|church|yes|monument|heritage)$/.test(h);
  return church && p.wikidata && (CHURCH.test(p.name) || (/^(place_of_worship|monastery)$/.test(p.amenity ?? '') && h === 'heritage') || h === 'monastery') ? 1 : -1;
}

const all = [];
for (const { properties: p, geometry } of (await Promise.all(['multipolygons', 'points'].map(read))).flat()) {
  if (!p.name) continue;
  const kind = kindOf(p);
  if (kind < 0) continue;
  const line = geometry.type === 'Point' ? [geometry.coordinates] : geometry.coordinates[0][0];
  const lon = line.map((c) => c[0]), lat = line.map((c) => c[1]), mid = (v) => (Math.min(...v) + Math.max(...v)) / 2;
  const [E, N] = toUTM(mid(lat), mid(lon)).map(Math.round);
  const id = geometry.type === 'Point' ? `n${p.osm_id}` : p.osm_way_id ? `w${p.osm_way_id}` : `r${p.osm_id}`;
  all.push([kind, (p.name.includes(' / ') ? p.name_ca ?? p.name.split(' / ')[0] : p.name).trim(), E, N, id, p.wikidata ? 1 : 0]);
}
// Once each: the map often has a castle as a point and as a building, or its parts. The main one stays.
/** The castle before its towers, and before the park around it. */
const main = (s) => +/^(el |la )?(castell|castellot|ciutadella|força|reial|monestir|catedral|basílica)/i.test(s[1]);
all.sort((a, b) => main(b) - main(a) || b[5] - a[5] || (a[4] < b[4] ? -1 : 1));
const sights = all.filter((a, i) => !all.slice(0, i).some((b) => b[0] === a[0] && Math.hypot(a[2] - b[2], a[3] - b[3]) < 250));

writeFileSync(fileURLToPath(new URL('../public/sights.json', import.meta.url)), `[\n${sights.map((s) => JSON.stringify(s)).join(',\n')}\n]\n`);
console.log(`${sights.filter((s) => !s[0]).length} castles, ${sights.filter((s) => s[0]).length} monasteries and churches (${all.length - sights.length} repeated)`);
