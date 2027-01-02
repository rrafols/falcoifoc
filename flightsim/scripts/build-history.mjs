// A few lines about the castles and monasteries of sights.json, when they were built, and a photo (public/history.json), from Wikipedia, Wikidata and Commons.
//   node scripts/build-history.mjs <folder>     needs GDAL (ogr2ogr), and the map that build-names.mjs leaves in that folder
// By place, as it is called in sights.json: { text: { ca, es, en: [title, first lines] }, built, photo: [address, its page, author, licence] }.
// Wikimedia wants few requests from whoever doesn't say who they are: one at a time, some seconds apart (about ten minutes). Answers stay in the folder.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const folder = process.argv[2], pbf = folder && join(folder, 'cataluna.osm.pbf'), kept = folder && join(folder, 'wikimedia');
if (!folder || !existsSync(pbf)) throw new Error('Which folder? node scripts/build-names.mjs <folder> first: it downloads the map');
mkdirSync(kept, { recursive: true });
const sleep = (s) => new Promise((r) => setTimeout(r, s * 1000)), APART = 5;
let asked = 0;
async function ask(host, query) {
  const url = `https://${host}/w/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', maxlag: '5', ...query })}`, file = join(kept, `${createHash('sha1').update(url).digest('hex')}.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
  for (let i = 0; i < 6; i++) {
    await sleep(APART);
    const res = await fetch(url, { headers: { 'User-Agent': 'castle-history-bake/1.0' } }), text = await res.text();
    const answer = res.ok ? JSON.parse(text) : null;
    if (answer && !answer.error) {
      writeFileSync(file, text);
      if (++asked % 10 === 0) console.log(`${asked} answers`);
      return answer;
    }
    if (answer && answer.error.code !== 'maxlag') throw new Error(JSON.stringify(answer.error));
    await sleep(+res.headers.get('retry-after') || 30 * (i + 1));
  }
  throw new Error(`${host} is busy: try again later, what there is is kept`);
}
const parts = (list, n) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, (i + 1) * n));

// Which article each place has: the map says so.
const config = join(folder, 'history.ini');
writeFileSync(config, 'closed_ways_are_polygons=amenity,building,historic\n[points]\nosm_id=yes\nattributes=name,wikidata\nother_tags=no\n[multipolygons]\nosm_id=yes\nosm_way_id=yes\nattributes=name,wikidata\nother_tags=no\n');
const item = new Map();
await Promise.all(['points', 'multipolygons'].map(async (layer) => {
  const { stdout } = await promisify(execFile)('ogr2ogr', ['-f', 'CSV', '/vsistdout/', pbf, layer, '-oo', `CONFIG_FILE=${config}`, '-select', layer === 'points' ? 'osm_id,wikidata' : 'osm_id,osm_way_id,wikidata', '-where', 'wikidata IS NOT NULL'], { maxBuffer: 1e9 });
  for (const line of stdout.split('\n').slice(1)) {
    const c = line.replaceAll('"', '').split(','), q = /Q\d+/.exec(c.at(-1))?.[0];
    if (q) item.set(layer === 'points' ? `n${c[0]}` : c[1] ? `w${c[1]}` : `r${c[0]}`, q);
  }
}));
const sights = JSON.parse(readFileSync(fileURLToPath(new URL('../public/sights.json', import.meta.url)), 'utf8')).map(([kind, name, , , id]) => ({ kind, name, id, q: item.get(id) })).filter((s) => s.q);
const entities = {};
for (const ids of parts([...new Set(sights.map((s) => s.q))], 50)) Object.assign(entities, (await ask('www.wikidata.org', { action: 'wbgetentities', props: 'claims|sitelinks', sitefilter: 'cawiki|eswiki|enwiki', ids: ids.join('|') })).entities);

/** Towns, villages, mountains and people: the article isn't about the castle. */
const NOT = new Set(['Q33146843', 'Q2074737', 'Q484170', 'Q515', 'Q532', 'Q486972', 'Q5084', 'Q8502', 'Q5', 'Q3957', 'Q12813115', 'Q1549591']);
const value = (e, p) => (e.claims?.[p] ?? []).filter((c) => c.rank !== 'deprecated').sort((a, b) => +(b.rank === 'preferred') - +(a.rank === 'preferred')).map((c) => c.mainsnak?.datavalue?.value)[0];
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI'];
function built(e) {
  const v = value(e, 'P571');
  const year = v && +/^([+-]\d+)/.exec(v.time)[1];
  if (!year || year < 600 || v.precision < 7) return undefined;
  return v.precision === 7 ? `${ROMAN[Math.ceil(year / 100)]}` : v.precision === 8 ? `${year}s` : `${year}`;
}
const ours = sights.filter((s) => entities[s.q] && !(entities[s.q].claims?.P31 ?? []).some((c) => NOT.has(c.mainsnak?.datavalue?.value?.id)));
console.log(`${sights.length} places in Wikidata, ${sights.length - ours.length} of them not about the place itself`);

/** Whole sentences, as many as fit; without what is between brackets at the start: names in other languages, and sounds. */
function short(text) {
  // Centuries are in small capitals there, which here come out as small letters.
  const t = text.replace(/(?<=(?:segles?|siglos?|centúri\w*)[^.;]{0,24}?\b)[xvi]+\b(?=[\s,.;:)\-–]|$)/g, (c, i, all) => (/^(i|vi|xi)$/.test(c) && / i $/.test(all.slice(i - 1, i + 2)) ? c : c.toUpperCase())).replace(/\s+/g, ' ').replace(/\s*\((?=[^)]*(?:\[|en |cast|cat|franc|ʎ|listen|pronun))[^)]*\)/g, '').replace(/\(\s*[,;]?\s*\)/g, '').replace(/ ([,.;])/g, '$1').replace(/^([^()]*)\)/, '$1').trim();
  const out = [];
  let long = 0;
  for (const { segment } of new Intl.Segmenter('ca', { granularity: 'sentence' }).segment(t)) {
    if (long && long + segment.length > 420) break;
    out.push(segment);
    long += segment.length;
  }
  const all = out.join('').trim();
  return all.length > 620 ? `${all.slice(0, 600).replace(/\s\S*$/, '')}…` : all;
}
const texts = {};
for (const lang of ['ca', 'en', 'es']) for (const titles of parts([...new Set(ours.map((s) => entities[s.q].sitelinks?.[`${lang}wiki`]?.title).filter(Boolean))], 20)) {
  const { query } = await ask(`${lang}.wikipedia.org`, { action: 'query', prop: 'extracts', exintro: '1', explaintext: '1', exlimit: '20', titles: titles.join('|') });
  for (const p of query.pages) if (p.extract && short(p.extract).length > 40) texts[`${lang} ${p.title}`] = short(p.extract);
}
const plain = (html) => html?.replace(/<[^>]*>/g, '').replace(/&amp;/g, '&').replace(/&#?\w+;/g, ' ').replace(/\s+/g, ' ').trim();
const photos = {};
for (const files of parts([...new Set(ours.map((s) => value(entities[s.q], 'P18')).filter(Boolean))], 50)) {
  const { query } = await ask('commons.wikimedia.org', { action: 'query', prop: 'imageinfo', iiprop: 'url|extmetadata', iiurlwidth: '500', iiextmetadatafilter: 'Artist|LicenseShortName', titles: files.map((f) => `File:${f}`).join('|') });
  for (const p of query.pages) {
    const i = p.imageinfo?.[0], who = plain(i?.extmetadata?.Artist?.value), licence = plain(i?.extmetadata?.LicenseShortName?.value);
    if (i?.thumburl && licence) photos[p.title.slice(p.title.indexOf(':') + 1)] = [i.thumburl, i.descriptionurl, (who || '?').slice(0, 60), licence];
  }
}

/** The first year that a text speaks of: as the map of dates is often about a later building, one that comes after it isn't shown. */
function earliest(text) {
  const years = [...text.matchAll(/\b(\d{3,4})\b(?! ?(?:m|km|ha|metres|metros)\b)/g)].map((m) => +m[1]).filter((y) => y > 600 && y < 2030);
  return Math.min(Infinity, ...years, ...[...text.matchAll(/\b([XVI]{1,5})\b/g)].map((m) => ROMAN.indexOf(m[1]) * 100 - 100).filter((y) => y >= 0));
}
const start = (b) => (/^[XVI]+$/.test(b) ? ROMAN.indexOf(b) * 100 : parseInt(b));
/** Of a village, though Wikidata takes it for the castle. */
const VILLAGE = /^.{0,60} (és|fou) (un|una) (poble|nucli|entitat|municipi)/;
const out = {};
for (const s of ours) {
  const e = entities[s.q], text = {}, photo = photos[(value(e, 'P18') ?? '').replaceAll('_', ' ')];
  for (const lang of ['ca', 'es', 'en']) {
    const title = e.sitelinks?.[`${lang}wiki`]?.title;
    if (title && texts[`${lang} ${title}`]) text[lang] = [title, texts[`${lang} ${title}`]];
  }
  if (text.ca && VILLAGE.test(text.ca[1])) continue;
  const since = built(e), sure = since && start(since) <= earliest(Object.values(text).map((v) => v[1]).join(' ')) + 99;
  if (Object.keys(text).length || photo) out[s.id] = { text, built: sure ? since : undefined, photo };
}
writeFileSync(fileURLToPath(new URL('../public/history.json', import.meta.url)), `{\n${Object.entries(out).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n')}\n}\n`);
const count = (f) => Object.values(out).filter(f).length;
console.log(`${Object.keys(out).length} places; in Catalan ${count((o) => o.text.ca)}, Spanish ${count((o) => o.text.es)}, English ${count((o) => o.text.en)}; built ${count((o) => o.built)}, photo ${count((o) => o.photo)}; ${asked} new answers`);
