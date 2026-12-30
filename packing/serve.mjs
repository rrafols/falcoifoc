#!/usr/bin/env node
// The demo: node serve.mjs, then http://localhost:5180
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = import.meta.dirname, three = path.join(root, '../falco-i-foc/web/node_modules/three/'), TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.png': 'image/png', '.avif': 'image/avif', '.webp': 'image/webp' };
http.createServer((q, r) => {
  const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), base = p.startsWith('/three/') ? three : root, f = path.join(base, p === '/' ? 'index.html' : p.startsWith('/three/') ? p.slice(7) : p);
  if (!f.startsWith(base) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return r.writeHead(404).end();
  const size = fs.statSync(f).size, m = /bytes=(\d+)-(\d+)/.exec(q.headers.range ?? ''), type = { 'content-type': TYPES[path.extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' };
  if (m) { r.writeHead(206, { ...type, 'content-range': `bytes ${m[1]}-${m[2]}/${size}`, 'content-length': m[2] - m[1] + 1 }); fs.createReadStream(f, { start: +m[1], end: +m[2] }).pipe(r); } else { r.writeHead(200, { ...type, 'content-length': size }); fs.createReadStream(f).pipe(r); }
}).listen(process.env.PORT ?? 5180, '127.0.0.1', () => console.log(`http://localhost:${process.env.PORT ?? 5180}`));
