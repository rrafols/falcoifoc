// Lighter versions of coded models, for src/cars/pool.ts: used by build-cars.mjs and build-trains.mjs.
// File: length of the index (uint32), the index (JSON), then for each version: positions (int16, mm), normals (int8 × 3) and
// material (uint8) of every vertex, padded to 4 bytes, and the triangles (uint16).
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { createServer } from 'vite';

/**
 * `levels`: triangles of each version, smallest part that it keeps (m), and whether its shape may be simplified without care;
 * `inside`: materials that aren't seen from outside; `gather`: the models, each with all its parts (`parts`), and with those of a
 * version made by hand (`plain`), if there is one; `keep`: whether a piece stays, and what it is made of then.
 */
export async function bake({ file, levels: LEVELS, inside: INSIDE, gather, keep }) {
const root = fileURLToPath(new URL('..', import.meta.url));
// What src/device.ts asks the browser.
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.location ??= new URL('http://localhost/');
const vite = await createServer({ root, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const { STUFFS } = await vite.ssrLoadModule('/src/cars/stuffs.ts');
  await MeshoptSimplifier.ready;
  const THREE = await vite.ssrLoadModule('three'), index = [], chunks = [];
  let at = 0;
  const push = (a) => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), pad = (4 - (b.length % 4)) % 4, from = at; chunks.push(b, Buffer.alloc(pad)); at += b.length + pad; return from; };
  for (const car of await gather((path) => vite.ssrLoadModule(path), THREE)) {
    const { parts } = car;
    // Pieces that hang together, each with its material.
    const collect = (from) => {
    const pieces = [];
    for (const { stuff, geometry } of from.finish()) {
      if (INSIDE.test(stuff)) continue;
      const p = geometry.getAttribute('position').array, n = geometry.getAttribute('normal').array, tri = geometry.index.array, ids = new Map(), pos = [], nor = [], to = new Uint32Array(p.length / 3);
      for (let i = 0; i < to.length; i++) {
        const k = [0, 1, 2].map((c) => Math.round(p[i * 3 + c] * 1000)).join() + [0, 1, 2].map((c) => Math.round(n[i * 3 + c] * 3)).join();
        if (!ids.has(k)) { ids.set(k, pos.length / 3); pos.push(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]); nor.push(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]); }
        to[i] = ids.get(k);
      }
      // By place alone, or every crease would part a piece in two.
      const spot = new Map(), up = Array.from({ length: pos.length / 3 }, (_, i) => i), find = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
      for (let i = 0; i < up.length; i++) { const k = `${Math.round(pos[i * 3] * 1000)},${Math.round(pos[i * 3 + 1] * 1000)},${Math.round(pos[i * 3 + 2] * 1000)}`; if (spot.has(k)) up[find(i)] = find(spot.get(k)); else spot.set(k, i); }
      for (let i = 0; i < tri.length; i += 3) { up[find(to[tri[i]])] = find(to[tri[i + 1]]); up[find(to[tri[i + 2]])] = find(to[tri[i + 1]]); }
      const groups = new Map();
      for (let i = 0; i < tri.length; i += 3) { const a = to[tri[i]], b = to[tri[i + 1]], c = to[tri[i + 2]], g = find(a); if (a === b || b === c || a === c) continue; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(a, b, c); }
      for (const list of groups.values()) { const box = new THREE.Box3(); for (const i of list) box.expandByPoint(new THREE.Vector3(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2])); const as = keep ? keep(car.id, stuff, box, pos, list) : stuff; if (as) pieces.push({ stuff: as, pos, nor, list, size: box.getSize(new THREE.Vector3()).length() }); }
    }
    return pieces;
    };
    const all = collect(parts), plain = car.plain && collect(car.plain);
    const levels = LEVELS.map(({ most, least, error, sloppy, plain: byHand }) => {
      const pieces = byHand ? plain : all;
      const P = [], N = [], M = [], I = [];
      for (const { stuff, pos, nor, list, size } of pieces) {
        if (size < least) continue;
        const seen = new Map();
        for (const i of list) { if (!seen.has(i)) { seen.set(i, P.length / 3); P.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); N.push(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]); M.push(STUFFS.indexOf(stuff.startsWith('sign:') ? (stuff === 'sign:front' ? 'black' : 'lens') : stuff)); } I.push(seen.get(i)); }
      }
      const positions = new Float32Array(P), tris = new Uint32Array(I), kept = [];
      // Each material on its own, so that colours don't run into each other; large ones keep more.
      const byStuff = new Map();
      for (let i = 0; i < tris.length; i += 3) { const m = M[tris[i]]; if (!byStuff.has(m)) byStuff.set(m, []); byStuff.get(m).push(tris[i], tris[i + 1], tris[i + 2]); }
      const area = (l) => { let s = 0; const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), v = (o, i) => o.fromArray(positions, i * 3); for (let i = 0; i < l.length; i += 3) { v(a, l[i]); v(b, l[i + 1]).sub(a); v(c, l[i + 2]).sub(a); s += b.cross(c).length(); } return s; };
      const areas = [...byStuff].map(([m, l]) => [m, l, Math.sqrt(area(l))]), sum = areas.reduce((s, a) => s + a[2], 0);
      for (const [, list, share] of areas) {
        const src = new Uint32Array(list), goal = Math.max(sloppy ? 12 : 60, Math.floor((most * share) / sum)) * 3;
        if (byHand || src.length <= goal) { kept.push(...src); continue; }
        let [res] = sloppy ? MeshoptSimplifier.simplifySloppy(src, positions, 3, null, goal, 1) : MeshoptSimplifier.simplifyWithAttributes(src, positions, 3, new Float32Array(N), 3, [0.05, 0.05, 0.05], null, goal, error, ['Prune', 'LockBorder'].slice(0, 1));
        if (!sloppy && res.length > goal * 1.5) [res] = MeshoptSimplifier.simplifySloppy(res, positions, 3, null, goal, 0.05);
        kept.push(...res);
      }
      const order = new Map(), idx = kept.map((i) => { if (!order.has(i)) order.set(i, order.size); return order.get(i); }), n = order.size;
      const p16 = new Int16Array(n * 3), n8 = new Int8Array(n * 3), m8 = new Uint8Array(n);
      // Few triangles: their own direction, not the one of the shape there was.
      const flat = sloppy || byHand ? new Float32Array(n * 3) : null;
      if (flat) for (let i = 0; i < kept.length; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => new THREE.Vector3().fromArray(positions, kept[i + k] * 3)); const f = b.sub(a).cross(c.sub(a)); for (let k = 0; k < 3; k++) { const j = idx[i + k] * 3; flat[j] += f.x; flat[j + 1] += f.y; flat[j + 2] += f.z; } }
      for (const [i, j] of order) { const f = flat ? new THREE.Vector3().fromArray(flat, j * 3).normalize() : null; for (let k = 0; k < 3; k++) { p16[j * 3 + k] = Math.round(positions[i * 3 + k] * 1000); n8[j * 3 + k] = Math.round(127 * (f ? f.getComponent(k) * 0.6 + N[i * 3 + k] * 0.4 : N[i * 3 + k])); } m8[j] = M[i]; }
      if (n > 65535) throw new Error(`${car.id}: too many vertices`);
      return { vertices: n, indices: idx.length, position: push(p16), normal: push(n8), stuff: push(m8), index: push(new Uint16Array(idx)) };
    });
    // Lamps that shine: where they are (m), two at most at each end.
    const lamps = (list) => list.slice(0, 2).map((at) => at.map((v) => Math.round(v * 1000) / 1000));
    index.push({ id: car.id, ahead: lamps(parts.ahead), behind: lamps(parts.behind), levels });
    console.log(car.id, all.length, 'pieces;', levels.map((l) => `${l.indices / 3} triangles`).join(', '));
  }
  const head = Buffer.from(JSON.stringify(index)), pad = Buffer.alloc((4 - (head.length % 4)) % 4, ' '), size = Buffer.alloc(4);
  size.writeUInt32LE(head.length + pad.length);
  mkdirSync(dirname(`${root}/public/${file}`), { recursive: true });
  writeFileSync(`${root}/public/${file}`, Buffer.concat([size, head, pad, ...chunks]));
  console.log(`${Math.round((4 + head.length + at) / 1024)} kB`);
} finally {
  await vite.close();
}
}
