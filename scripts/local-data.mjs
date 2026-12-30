// The photos, heights and 3D cities that the games ask other servers for, kept in local-data/ (not in git).
// As a Vite plugin (`npm run dev:local`, `npm run dev:offline`) the game asks the dev server instead: what is in the folder comes
// from there; what isn't is downloaded and kept or, offline, is missing.
//
// A file is <host>/<path>, and <host>/<path>/<ab>/<hash of the query> if the address has a query. An empty one: the server said that
// there is nothing there (404), which the games also need to know.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, open, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';

export const FOLDER = process.env.LOCAL_DATA ?? path.join(import.meta.dirname, '..', 'local-data');
const ROUTE = '/local-data/', PACKED = /^\/packed\/([\w-]+\.(?:json|bin|pack))(?:\?|$)/;
/** What the games download, and nothing else: links in the credits are left alone. */
const SERVERS = [
  'geoserveis.icgc.cat/servei/', 'tilemaps.icgc.cat/tileserver/', 'www.ign.es/wms/', 'www.ign.es/wms-inspire/', 'www.ign.es/wmts/', 'tiles.mapterhorn.com',
  's3.amazonaws.com/elevation-tiles-prod', 'elevation-tiles-prod.s3.amazonaws.com', 'elevation-tiles-prod.s3.us-east-1.amazonaws.com',
];
const ADDRESS = new RegExp(`https://(?=${SERVERS.map((s) => s.replaceAll('.', '\\.')).join('|')})`, 'g');

/** Where the answer to an address is kept. */
export function fileOf(url) {
  const { host, pathname, search } = new URL(url);
  if (!search) return path.join(FOLDER, host, pathname);
  const hash = createHash('sha1').update(search).digest('hex').slice(0, 20);
  return path.join(FOLDER, host, pathname, hash.slice(0, 2), hash.slice(2));
}

export const has = (url) => existsSync(fileOf(url));

const type = (b) =>
  b[0] === 0xff && b[1] === 0xd8 ? 'image/jpeg' : b[0] === 0x89 && b[1] === 0x50 ? 'image/png' : b.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp' : b[0] === 0x7b ? 'application/json' : 'application/octet-stream';

let count = 0;
const asked = new Map();
/** Downloads an address and keeps it. Throws, keeping nothing, if the server fails: `status` is its answer. */
export function download(url) {
  let p = asked.get(url);
  if (!p) {
    p = (async () => {
      const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
      const body = res.status === 404 ? Buffer.alloc(0) : Buffer.from(await res.arrayBuffer());
      // Maps report their errors as XML with status 200; none of our data begins like that.
      if (res.status !== 404 && (!res.ok || !body.length || body[0] === 0x3c)) throw Object.assign(new Error(`HTTP ${res.status} ${url}`), { status: res.status });
      const file = fileOf(url), part = `${file}.${process.pid}-${count++}.part`;
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(part, body);
      await rename(part, file);
      return body;
    })().finally(() => asked.delete(url));
    asked.set(url, p);
  }
  return p;
}

/** From the folder or, if it isn't there, from its server. Empty: there is nothing at that address. */
export const load = (url) => readFile(fileOf(url)).catch(() => download(url));

/** `offline`: never asks other servers. `packedOnly`: nor gives the tiles of the 3D cities as they came. */
export function localData({ offline = false, packedOnly = false } = {}) {
  const missing = new Set();
  return {
    name: 'local-data',
    apply: 'serve',
    enforce: 'pre',
    transform: (code, id) => (/\/src\/.*\.ts(\?|$)/.test(id) && !id.includes('/node_modules/') ? { code: code.replace(ADDRESS, ROUTE), map: null } : null),
    configureServer(server) {
      server.config.logger.info(`\n  Data from ${FOLDER}${offline ? ', and nowhere else' : '; what is missing is downloaded and kept there'}`);
      server.middlewares.use(async (req, res, next) => {
        const send = (status, body, kind) => {
          res.writeHead(status, { 'Content-Type': kind ?? type(body), 'Content-Length': body.length, 'Cache-Control': 'no-store' });
          res.end(body);
        };
        try {
          // The index of the 3D cities says which server has them.
          if (/^\/cities\/index\.json(\?|$)/.test(req.url)) {
            const text = await readFile(path.join(server.config.publicDir, 'cities', 'index.json'), 'utf8');
            return send(200, Buffer.from(text.replace(ADDRESS, `http://${req.headers.host}${ROUTE}`)), 'application/json');
          }
          // Trial: the cities that packing/pack-cities.mjs has packed, a piece at a time.
          const packed = PACKED.exec(req.url);
          if (packed) {
            const file = path.join(FOLDER, 'packed', packed[1]), [, a, b] = /^bytes=(\d+)-(\d+)$/.exec(req.headers.range ?? '') ?? [];
            if (!existsSync(file)) return send(404, Buffer.alloc(0));
            if (a === undefined) return send(200, await readFile(file), file.endsWith('.json') ? 'application/json' : 'application/octet-stream');
            const f = await open(file);
            try {
              const { buffer, bytesRead } = await f.read(Buffer.alloc(Math.min(b - a + 1, 1 << 24)), 0, undefined, +a);
              return send(206, buffer.subarray(0, bytesRead), 'application/octet-stream');
            } finally {
              await f.close();
            }
          }
          if (!req.url.startsWith(ROUTE)) return next();
          if (packedOnly && /\.b3dm(\?|$)/.test(req.url)) return send(403, Buffer.from('only packed tiles here'), 'text/plain');
          const url = `https://${req.url.slice(ROUTE.length)}`;
          if (!SERVERS.some((s) => url.startsWith(`https://${s}`))) return send(403, Buffer.from('not one of the servers of the game'), 'text/plain');
          const body = offline ? await readFile(fileOf(url)).catch(() => null) : await load(url);
          if (!body && !missing.has(url)) {
            missing.add(url);
            server.config.logger.warn(`  not in local-data: ${url}`);
          }
          return body?.length ? send(200, body) : send(404, Buffer.alloc(0));
        } catch (err) {
          server.config.logger.warn(`  ${err.message}`);
          return send(err.status >= 400 ? err.status : 502, Buffer.alloc(0));
        }
      });
    },
  };
}
