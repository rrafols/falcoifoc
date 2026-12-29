// Every railway line of Catalonia and its edges that trains run on (public/rails/catalonia.json, for src/trains), from OpenStreetMap.
//   node scripts/build-rails.mjs [folder]    keeps what it downloads in the folder, and uses it if it is there
// File: a list of lines. Each: [kind (0 main line, 1 narrow gauge, 2 mountain railway with a rack), 1 if trains only go forward
// (double track), points (UTM 31N; x, y, x, y… in STEP m, each from the one before), what isn't on the ground (from, to in m,
// 1 bridge or 2 tunnel, …), stations (m along it)].
// High-speed lines, sidings, and what is no longer there are left out.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { simpler, utm } from './osm.mjs';

const STEP = 0.2, folder = process.argv[2] ?? mkdtempSync(join(tmpdir(), 'rails-')), SERVER = process.env.OVERPASS ?? 'https://overpass-api.de/api/interpreter';
/** Shorter lines than this are left out (m). */
const LEAST = 2500;
/** Asked for in squares, one at a time: the server gives up with large ones. */
const SQUARES = [];
for (let i = 0; i < 8; i++) for (let j = 0; j < 6; j++) { const y = 40.45 + j * 0.42, x = 0.1 + i * 0.415; SQUARES.push([`${i}${j}`, [y, x, y + 0.42, x + 0.415].map((v) => v.toFixed(3)).join()]); }
async function load(name, box) {
  const file = join(folder, `rails-${name}.json`);
  for (let i = 0; !existsSync(file); i++) {
    const data = `[out:json][timeout:60];way[railway~"^(rail|narrow_gauge)$"][!service](${box});out tags geom qt;node[railway~"^(station|halt)$"](${box});out;`;
    const res = await fetch(SERVER, { method: 'POST', headers: { 'User-Agent': 'street-lamp-bake/1.0' }, body: new URLSearchParams({ data }) });
    if (res.ok) writeFileSync(file, await res.text());
    else if (i === 4) throw new Error(`OpenStreetMap: ${res.status}; try again in a minute`);
    else await new Promise((r) => setTimeout(r, 8000));
  }
  return JSON.parse(readFileSync(file, 'utf8')).elements;
}
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const out = fileURLToPath(new URL('../public/rails/', import.meta.url));
mkdirSync(out, { recursive: true });
{
  const found = new Map();
  for (const [name, box] of SQUARES) for (const e of await load(name, box)) found.set(e.type + e.id, e);
  const all = [...found.values()];
  const ways = all.filter((w) => w.geometry && !w.tags.service && w.tags.highspeed !== 'yes' && (w.tags.rack || !/^(tourism|industrial|military)$/.test(w.tags.usage ?? '')));
  const used = new Map(), key = (g) => `${g.lat},${g.lon}`, ends = new Map(), pieces = [];
  for (const { geometry } of ways) geometry.forEach((g, i) => used.set(key(g), (used.get(key(g)) ?? 0) + (i === 0 || i === geometry.length - 1 ? 2 : 1)));
  for (const { tags, geometry } of ways) {
    const what = tags.tunnel && tags.tunnel !== 'no' ? 2 : tags.bridge && tags.bridge !== 'no' ? 1 : 0, narrow = tags.railway === 'narrow_gauge' || tags.gauge === '1000';
    let line = [], from = '';
    const close = (to) => {
      if (line.length > 1) {
        const piece = { line, what, narrow, rack: !!tags.rack && tags.rack !== 'no', ends: [from, to], taken: false };
        pieces.push(piece);
        for (const e of piece.ends) ends.set(e, [...(ends.get(e) ?? []), piece]);
      }
      line = [];
    };
    geometry.forEach((g, i) => {
      const p = utm(g.lat, g.lon);
      if (!line.length) from = key(g);
      line.push(p);
      if (i && (used.get(key(g)) > 1 || i === geometry.length - 1)) { close(key(g)); line = [p]; from = key(g); }
    });
  }
  const long = (l) => l.reduce((s, p, i) => s + (i ? far(p, l[i - 1]) : 0), 0);
  /** Direction of a line as it leaves its last point, over its last metres. */
  const leaves = (l) => { let i = l.length - 2; while (i > 0 && far(l[i], l[l.length - 1]) < 15) i--; const a = l[i], b = l[l.length - 1], d = far(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
  // From piece to piece, straight on, as far as it goes. `share`: over tracks that another line has as well, from where it joins them.
  const goOn = (parts, end, share) => {
    const seen = new Set(parts.map((p) => p.piece));
    for (;;) {
      const [dx, dy] = leaves(parts[parts.length - 1].line);
      let best = null, most = 0.9;
      for (const piece of ends.get(end) ?? []) {
        if (seen.has(piece) || (piece.taken && !share)) continue;
        for (const back of [false, true]) {
          if (piece.ends[back ? 1 : 0] !== end) continue;
          const line = back ? [...piece.line].reverse() : piece.line, [ex, ey] = leaves([...line].reverse()), same = -(dx * ex + dy * ey) + (piece.taken ? 0 : 0.05);
          if (same > most) [best, most] = [{ piece, line, end: piece.ends[back ? 0 : 1] }, same];
        }
      }
      if (!best) return end;
      seen.add(best.piece);
      parts.push(best);
      end = best.end;
    }
  };
  const lines = [];
  for (const first of [...pieces].sort((a, b) => long(b.line) - long(a.line))) {
    if (first.taken) continue;
    let parts = [{ piece: first, line: first.line }];
    const turn = () => (parts = parts.reverse().map((p) => ({ ...p, line: [...p.line].reverse() })));
    const e1 = goOn(parts, first.ends[1], false); turn();
    const e0 = goOn(parts, first.ends[0], false);
    for (const p of parts) p.piece.taken = true;
    lines.push({ parts, ends: [e1, e0] });
  }
  const done = [];
  for (const l of lines) {
    if (l.parts.reduce((s, p) => s + long(p.line), 0) < LEAST) continue;
    // One that joins another goes on over it.
    const turn = () => (l.parts = l.parts.reverse().map((p) => ({ ...p, line: [...p.line].reverse() })));
    const own = l.parts.length, before = l.ends;
    l.ends[1] = goOn(l.parts, l.ends[1], true); turn();
    l.ends[0] = goOn(l.parts, l.ends[0], true); turn();
    done.push({ ...l, shared: l.parts.length - own });
  }
  const flat = done.map(({ parts, ends, shared }) => {
    const line = [], marks = [];
    let m = 0;
    for (const { piece, line: l } of parts) {
      const from = m, some = simpler(l, 0.25);
      for (let i = 0; i < some.length; i++) { if (i) m += far(some[i], some[i - 1]); if (i || !line.length) line.push(some[i]); }
      if (piece.what) { const last = marks[marks.length - 1]; if (last && last[2] === piece.what && from - last[1] < 1) last[1] = m; else marks.push([from, m, piece.what]); }
    }
    const share = (f) => parts.reduce((s, p) => s + (f(p.piece) ? long(p.line) : 0), 0) / m;
    return { line, marks, long: m, shared, ends, kind: share((p) => p.rack) > 0.15 ? 2 : share((p) => p.narrow) > 0.5 ? 1 : 0 };
  });
  /** Every so many metres: where it is, and its direction. */
  const walk = (line, step) => { const all = []; let next = 0, m = 0; for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i], d = far(a, b); for (; next < m + d; next += step) { const k = (next - m) / d; all.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, (b[0] - a[0]) / d, (b[1] - a[1]) / d, next]); } m += d; } return all; };
  for (const l of flat) l.dots = walk(l.line, 20);
  const grid = new Map(), cell = (x, y) => `${Math.floor(x / 25)} ${Math.floor(y / 25)}`;
  flat.forEach((l, i) => l.dots.forEach((d) => { const k = cell(d[0], d[1]); grid.set(k, [...(grid.get(k) ?? []), [i, d]]); }));
  flat.forEach((l, i) => {
    // Double track: another one 3 to 9 m to a side for most of the way. Trains keep right.
    let left = 0, right = 0;
    for (const [x, y, dx, dy] of l.dots) {
      let side = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [j, [ox, oy, ex, ey]] of grid.get(cell(x + a * 25, y + b * 25)) ?? []) {
        if (j === i || Math.abs(dx * ex + dy * ey) < 0.97) continue;
        const across = -(ox - x) * dy + (oy - y) * dx, along = (ox - x) * dx + (oy - y) * dy;
        if (Math.abs(along) < 11 && Math.abs(across) > 2.5 && Math.abs(across) < 9) side = Math.sign(across);
      }
      if (side > 0) left++; else if (side < 0) right++;
    }
    l.pair = (left + right) / l.dots.length;
    l.oneway = l.pair > 0.5;
    if (l.oneway && right > left) {
      l.line.reverse();
      l.marks = l.marks.map(([a, b, w]) => [l.long - b, l.long - a, w]).reverse();
      l.dots = walk(l.line, 20);
    }
  });
  const stations = all.filter((n) => n.type === 'node' && !/subway|tram|funicular/.test(`${n.tags.station} ${n.tags.railway}`) && n.tags.subway !== 'yes').map((n) => ({ at: utm(n.lat, n.lon), name: n.tags.name }));
  for (const l of flat) {
    l.stops = [];
    for (const s of stations) {
      let best = null, d = 45;
      for (const p of l.dots) if (far(p, s.at) < d) [best, d] = [p[4], far(p, s.at)];
      if (best !== null && !l.marks.some(([a, b, w]) => w === 2 && best > a && best < b) && !l.stops.some((o) => Math.abs(o - best) < 400)) l.stops.push(Math.round(best));
    }
    l.stops.sort((a, b) => a - b);
  }
  const file = flat.map((l) => {
    let px = 0, py = 0;
    return [l.kind, l.oneway ? 1 : 0, l.line.flatMap(([x, y]) => { const a = Math.round(x / STEP), b = Math.round(y / STEP), d = [a - px, b - py]; [px, py] = [a, b]; return d; }), l.marks.flatMap(([a, b, w]) => [Math.round(a), Math.round(b), w]), l.stops];
  });
  const text = JSON.stringify(file);
  writeFileSync(join(out, 'catalonia.json'), text);
  const km = (f) => Math.round(flat.filter(f).reduce((sum, l) => sum + l.long, 0) / 1000);
  console.log(`${Math.round(pieces.filter((p) => p.taken).reduce((sum, p) => sum + long(p.line), 0) / 1000)} km of track; ${flat.length} lines over it, ${km(() => true)} km (main ${km((l) => l.kind === 0)}, narrow ${km((l) => l.kind === 1)}, rack ${km((l) => l.kind === 2)}), ${flat.reduce((n, l) => n + l.stops.length, 0)} stops, ${Math.round(text.length / 1024)} kB`);
  if (process.env.LIST) for (const l of flat) console.log(`  ${['main', 'narrow', 'rack'][l.kind]} ${(l.long / 1000).toFixed(1)} km, ${Math.round(100 * l.marks.reduce((s, [a, b, w]) => s + (w === 2 ? b - a : 0), 0) / l.long)}% tunnel, double ${Math.round(l.pair * 100)}%, ${l.shared} shared, stops ${l.stops.length}, from ${l.line[0].map((v) => Math.round(v / 1000))} to ${l.line.at(-1).map((v) => Math.round(v / 1000))}`);
}
