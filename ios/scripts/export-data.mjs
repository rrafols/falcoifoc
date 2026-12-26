// Writes the data of the web game (combat/src) as JSON for the iOS app, so that it is kept in one place.
//   node ios/scripts/export-data.mjs
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../combat/', import.meta.url)), out = fileURLToPath(new URL('../Packages/Core/Sources/Core/Resources/', import.meta.url));
const { createServer } = await import(pathToFileURL(createRequire(root + 'package.json').resolve('vite')).href);
// Some modules look at the page when they load.
const nothing = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'length' ? 0 : k === Symbol.iterator ? () => [][Symbol.iterator]() : nothing), apply: () => nothing, construct: () => nothing, set: () => true });
for (const k of ['document', 'window', 'localStorage', 'location', 'matchMedia', 'addEventListener', 'screen']) if (!(k in globalThis) || k === 'localStorage') Object.defineProperty(globalThis, k, { value: k === 'localStorage' ? { getItem: () => null, setItem() {} } : nothing, configurable: true });

const server = await createServer({ root, configFile: false, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
mkdirSync(out, { recursive: true });
const save = (name, data) => {
  const lost = new Set();
  const text = JSON.stringify(data, (k, v) => (typeof v === 'function' ? (lost.add(k), undefined) : v === Infinity ? 1e9 : Array.isArray(v) && v.length && v.at(-1) === undefined ? v.slice(0, -1) : v), 1);
  writeFileSync(`${out}${name}.json`, text + '\n');
  console.log(`${name}.json: ${Math.round(text.length / 1024)} kB${lost.size ? `; functions left out: ${[...lost].join(', ')}` : ''}`);
};
try {
  const load = (f) => server.ssrLoadModule(`/src/${f}.ts`);
  const [specs, shapes, arcade, progress, upgrades, ca, es, own, stuffs] = await Promise.all(['planes/specs', 'planes/shapes', 'arcade', 'progress', 'upgrades', 'lang/ca', 'lang/es', 'planes/own', 'planes/stuffs'].map(load));
  save('specs', specs.SPECS);
  save('shapes', shapes.SHAPES);
  save('battles', { arenas: arcade.ARENAS, historic: arcade.HISTORIC, campaign: arcade.CAMPAIGN, quick: arcade.QUICK });
  save('arcade', { planes: arcade.ARCADE_PLANES, about: arcade.ARCADE_ABOUT, bosses: arcade.BOSSES, bossAbout: arcade.BOSS_ABOUT, needs: progress.NEEDS, stages: arcade.STAGES,
    handling: Object.fromEntries(arcade.ARCADE_PLANES.map((p) => [p, { arcade: arcade.handling(p), realistic: arcade.handling(p, true) }])) });
  save('own', { palette: own.PALETTE, patterns: own.PATTERNS, first: own.FIRST, emblems: own.EMBLEMS.map((e) => ({ ...e, layers: e.layers.map(([colour, path]) => ({ colour, path })) })), digits: own.DIGITS, patternMedals: own.PATTERN_MEDALS });
  // What each aircraft is covered with, and how wide its fuselage is: how it tears.
  save('skins', Object.fromEntries(Object.entries(stuffs.SKINS).map(([id, { wing, nose, tail, back, controls, primer }]) =>
    [id, { wing, nose, tail, back: back ?? -1000, controls, primer, half: Math.max(...shapes.SHAPES[id].fuselage.map((f) => f[1])) }])));
  save('medals', progress.MEDALS);
  save('upgrades', upgrades.UPGRADES);
  save('ca', ca.ca);
  save('es', es.es);
} finally { await server.close(); }
process.exit(0);
