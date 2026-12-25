// The aircraft of the web game as files for the app: the meshes that combat/src/planes builds from its measured drawings, and
// the paint of each squadron. The app draws the same aircraft without a second version of the code that makes them.
//   node ios/scripts/export-models.mjs [--url http://localhost:5177] [--own] [names…]
// `--own`: only what the player's own paint is made from.
// All of them if none is given. Needs Chrome. `--url`: a server of combat/ that is running already (Vite allows only one).
//
// <id>.plane: "PLN1", length of the JSON, the JSON (parts), then 20 bytes a vertex (3 floats; 3 bytes of normal and a spare
// one; 2 shares of 65535 of the paint) and 4 bytes an index. <id>-<paint>.webp: what is painted on it.
// The player's own paint is put together by the app (Models/OwnCoat.swift), as wear and tear only darkens or lightens what is
// under it: picture = <id>-worn.webp + coat × share. <id>-coat.webp: that share for the top, the bottom and the bands, one
// below the other, in grey; <id>-patterns.webp: how much of the second colour there is, in the same way for each pattern.
// <id>-stickers.json: where emblems and numbers go, as shares of the picture.
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { open, sleep } from '../../combat/trailer/chrome.mjs';

const root = fileURLToPath(new URL('../../combat/', import.meta.url)), out = fileURLToPath(new URL('../Packages/Models/Sources/Models/Planes/', import.meta.url)), PORT = 5197, JOBS = 3;
const names = process.argv.slice(2), onlyOwn = names.includes('--own') && !!names.splice(names.indexOf('--own'), 1);
const work = mkdtempSync(join(tmpdir(), 'models-')), given = names.indexOf('--url'), url = given >= 0 ? names.splice(given, 2)[1] : `http://localhost:${PORT}`;
mkdirSync(out, { recursive: true });
const vite = given >= 0 ? null : spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], { cwd: root, stdio: 'ignore', detached: true });
const post = createServer((req, res) => {
  const parts = [];
  req.on('data', (d) => parts.push(d));
  req.on('end', () => {
    if (/^\/[a-z0-9]+(-[a-z]+)?\.(plane|webp|json)$/.test(req.url)) writeFileSync(join(out, req.url.slice(1)), Buffer.concat(parts));
    res.end();
  });
});
await new Promise((r) => post.listen(PORT + 1, '127.0.0.1', r));

/** In the page: see above. Returns how far off a picture put together in this way is from one painted at once. */
const ownInPage = `
const own = await import('/src/planes/own.ts'), livery = await import('/src/planes/livery.ts');
for (const c of ['#000000', '#808080', '#ffffff']) if (!own.PALETTE.includes(c)) own.PALETTE.push(c);
window.ownExporter = async (id, to) => {
  const send = (name, body) => fetch(to + name, { method: 'POST', body, mode: 'no-cors' }), K = '#000000', G = '#808080', scale = WIDE / 3072, high = 3200 * scale;
  const make = (o) => new livery.Livery({ ...SHAPES[id], paint: own.ownName({ top: K, second: K, bottom: K, bands: K, pattern: 'plain', emblem: '', number: 0, ...o }), detail: DETAILS[id] });
  const pixels = (o) => { const { colour } = make(o).paint(false, scale), c = new OffscreenCanvas(WIDE, high), g = c.getContext('2d'); g.drawImage(colour, 0, 0); return g.getImageData(0, 0, WIDE, high).data; };
  const save = async (name, wide, tall, layers, grey) => {
    const c = new OffscreenCanvas(wide, tall * layers.length), g = c.getContext('2d');
    layers.forEach((l, k) => { const d = new ImageData(wide, tall); for (let i = 0; i < wide * tall; i++) { for (let j = 0; j < 3; j++) d.data[i * 4 + j] = grey ? l[i] : l[i * 4 + j]; d.data[i * 4 + 3] = 255; } g.putImageData(d, 0, tall * k); });
    await send(id + name, await c.convertToBlob({ type: 'image/webp', quality: 0.9 }));
  };
  const D = pixels({}), n = WIDE * high, share = (o) => { const p = pixels(o), out = new Uint8ClampedArray(n); for (let i = 0; i < n; i++) out[i] = ((p[i * 4] - D[i * 4] + p[i * 4 + 1] - D[i * 4 + 1] + p[i * 4 + 2] - D[i * 4 + 2]) / 3 / 128) * 255; return out; };
  const coat = [share({ top: G }), share({ bottom: G }), share({ bands: G })], half = [];
  for (const pattern of ['blotches', 'splinter', 'tiger']) {
    const s = share({ pattern, second: G }), h = new Uint8ClampedArray(n / 4), w = WIDE / 2;
    for (let y = 0; y < high / 2; y++) for (let x = 0; x < w; x++) {
      let a = 0, b = 0;
      for (const o of [0, 1, WIDE, WIDE + 1]) { const i = y * 2 * WIDE + x * 2 + o; a += s[i]; b += coat[0][i]; }
      h[y * w + x] = b > 40 ? (a / b) * 255 : 0;
    }
    half.push(h);
  }
  await save('-worn.webp', WIDE, high, [D], false);
  await save('-coat.webp', WIDE, high, coat, true);
  await save('-patterns.webp', WIDE / 2, high / 2, half, true);
  // Where the stickers go: from what is done to the canvas.
  const places = [], one = make({ emblem: 'falcon', number: 7 });
  let m = new DOMMatrix(), stack = [], box = null, drawn = '';
  const fake = new Proxy({}, { set: () => true, get: (_, k) => (...a) => {
    if (k === 'save') stack.push(m); else if (k === 'restore') { m = stack.pop(); if (!stack.length) drawn = ''; }
    else if (k === 'transform') m = m.multiply(new DOMMatrix(a)); else if (k === 'translate') m = m.translate(...a); else if (k === 'scale') m = m.scale(...a);
    else if (k === 'rect') box = a;
    else if ((k === 'arc' || k === 'stroke') && !drawn) {
      drawn = k;
      const q = k === 'arc' ? m : m.multiply(new DOMMatrix().translate(21.5, 2.5).scale(0.95).inverse());
      places.push({ number: k === 'stroke', under: box[0] >= 1536 && box[1] < 2300, box: [box[0] / 3072, box[1] / 3200, box[2] / 3072, box[3] / 3200], at: [q.a / 3072, q.b / 3200, q.c / 3072, q.d / 3200, q.e / 3072, q.f / 3200] });
    }
  } });
  one.stickers(fake, SHAPES[id], SPECS[id].span);
  await send(id + '-stickers.json', JSON.stringify(places));
  // The check.
  const C = { top: '#4d6138', second: '#c6a56b', bottom: '#8ecbff', bands: '#b3241d' }, rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), c = Object.fromEntries(Object.entries(C).map(([k, v]) => [k, rgb(v)])), want = pixels({ ...C, pattern: 'splinter' });
  let sum = 0, far = 0;
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) {
    const w = half[1][(Math.floor(i / WIDE) >> 1) * (WIDE / 2) + ((i % WIDE) >> 1)] / 255, got = D[i * 4 + j] + (coat[0][i] * (c.top[j] * (1 - w) + c.second[j] * w) + coat[1][i] * c.bottom[j] + coat[2][i] * c.bands[j]) / 255, e = Math.abs(got - want[i * 4 + j]);
    sum += e; if (e > 12) far++;
  }
  return id + ': off by ' + (sum / n / 3).toFixed(2) + ' of 255, ' + ((far / n / 3) * 100).toFixed(2) + '% by more than 12; ' + places.length + ' stickers';
};`;

/** In the page. */
const inPage = `
const { loadModel, unloadModel } = await import('/src/planes/models.ts'), { farGeometry } = await import('/src/planes/far.ts'), { Livery } = await import('/src/planes/livery.ts'), { SHAPES } = await import('/src/planes/shapes.ts'), { DETAILS } = await import('/src/planes/details/index.ts'), { scaledDetail } = await import('/src/planes/detailed-scale.ts');
window.exporter = async (id, paints, to) => {
  const send = (name, body) => fetch(to + name, { method: 'POST', body, mode: 'no-cors' });
  let detail = DETAILS[id];
  if (id === 'titan') detail = scaledDetail(DETAILS.b17, 2, SHAPES.titan.engines, [4, 5], 2);
  for (const paint of paints) {
    const { colour } = new Livery({ ...SHAPES[id], paint, detail }).paint(false, WIDE / 3072), c = new OffscreenCanvas(WIDE, HIGH), g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    g.drawImage(colour, 0, 0, WIDE, HIGH);
    await send(id + '-' + paint + '.webp', await c.convertToBlob({ type: 'image/webp', quality: 0.86 }));
  }
  {
    const paint = 'blue', plane = (await loadModel(id, paint))(), { root } = plane;
    const head = { eye: plane.eye.toArray(), parts: [], far: [] }, V = [], X = [];
    let verts = 0, indices = 0;
    // What moves is found by moving it.
    plane.animate({ dt: 0, throttle: 1, pitch: 0, roll: 0, yaw: 0 });
    const still = new Map(); root.traverse((o) => still.set(o, o.quaternion.clone()));
    const motion = new Map();
    for (const [role, s] of [['elevator', { pitch: 1 }], ['aileron', { roll: 1 }], ['rudder', { yaw: 1 }]]) {
      plane.animate({ dt: 0, throttle: 1, pitch: 0, roll: 0, yaw: 0, ...s });
      root.traverse((o) => {
        const q = o.quaternion;
        if (q.angleTo(still.get(o)) < 0.01) return;
        const k = Math.hypot(q.x, q.y, q.z);
        motion.set(o, { role, axis: [q.x / k, q.y / k, q.z / k], angle: 2 * Math.atan2(k, q.w) });
      });
    }
    plane.animate({ dt: 0, throttle: 1, pitch: 0, roll: 0, yaw: 0 });
    let engine = 0;
    const engines = new Map();
    root.traverse((o) => { if (o.userData.propeller) engines.set(o, engine++); });
    const discs = new Map(); let d = 0;
    root.traverse((o) => { if (o.isMesh && o.geometry.type === 'CircleGeometry' && o.material.type === 'MeshBasicMaterial') discs.set(o, d++); });
    const add = (list, o, geometry, info, simple) => {
      const P = geometry.getAttribute('position'), N = geometry.getAttribute('normal'), U = geometry.getAttribute('uv'), C = geometry.getAttribute('color'), I = geometry.index, m = o.material, n = I ? I.count : P.count;
      // One part for each colour of the palette.
      const groups = new Map();
      for (let i = 0; i + 2 < n; i += 3) {
        const t = [0, 1, 2].map((k) => (I ? I.getX(i + k) : i + k)), slot = C ? Math.floor(U.getX(t[0]) * 64) : 0;
        if (!groups.has(slot)) groups.set(slot, []);
        groups.get(slot).push(t);
      }
      for (const [slot, triangles] of groups) {
        const map = new Map(), first = verts, start = indices, base = [m.color.r, m.color.g, m.color.b];
        let rough = m.roughness ?? 0.6, metal = m.metalness ?? 0, color = base;
        if (C) {
          const at = triangles[0][0], s = m.roughnessMap.image.data;
          color = [C.getX(at), C.getY(at), C.getZ(at)];
          rough = s[slot * 4 + 1] / 255; metal = s[slot * 4 + 2] / 255;
        }
        if (m.emissive && m.emissive.getHex() && (m.emissiveIntensity ?? 1) > 0) color = m.emissive.toArray().map((v) => Math.max(1.05, v * m.emissiveIntensity * 2.5));
        const at = o.matrixWorld, p = new V3(), q = new V3(), tri = [];
        const vertex = (i) => {
          let k = map.get(i);
          if (k !== undefined) return k;
          p.fromBufferAttribute(P, i).applyMatrix4(at); q.fromBufferAttribute(N, i).transformDirection(at);
          if (!(q.length() > 0.5)) q.set(0, 0, 1);
          map.set(i, (k = verts++ - first));
          const b = new ArrayBuffer(20), w = new DataView(b);
          [p.x, p.y, p.z].forEach((v, j) => w.setFloat32(j * 4, v, true)); [q.x, q.y, q.z].forEach((v, j) => w.setInt8(12 + j, Math.round(v * 127)));
          w.setUint16(16, Math.round(Math.min(1, Math.max(0, U?.getX(i) ?? 0)) * 65535), true); w.setUint16(18, Math.round(Math.min(1, Math.max(0, U?.getY(i) ?? 0)) * 65535), true);
          V.push(b); tri.push([p.clone(), q.clone()]);
          return k;
        };
        for (const t of triangles) {
          const k = t.map(vertex), [a, b, c] = k.map((i) => tri[i]), face = b[0].clone().sub(a[0]).cross(c[0].clone().sub(a[0]));
          if (face.length() < 1e-9) continue;
          if (face.dot(a[1].clone().add(b[1]).add(c[1])) < 0) k.reverse();
          X.push(...k); indices += 3;
        }
        if (indices === start) continue;
        list.push({ ...info, painted: !!(m.map && m.normalMap), color, rough, metal, opacity: m.transparent ? m.opacity : 1, v: [first, verts - first], i: [start, indices - start] });
      }
    };
    root.updateMatrixWorld(true);
    const sections = Object.entries(plane.sections ?? {}), reach = new hangar.THREE.Box3().setFromObject(root).getSize(new V3()).y;
    root.traverse((o) => {
      if (!o.isMesh) return;
      let section, move, moved, turning, x;
      for (let q = o; q && q !== root; q = q.parent) {
        section ??= sections.find(([, s]) => s === q)?.[0];
        if (motion.has(q) && !move) [move, moved] = [motion.get(q), q];
        if (engines.has(q)) [turning, x] = ['propeller', q];
        if (discs.has(q)) [turning, x] = ['disc', q];
      }
      const info = { section, motion: 'fixed', pivot: [0, 0, 0], axis: [1, 0, 0], angle: 0 };
      if (turning) Object.assign(info, { motion: turning, engine: (turning === 'disc' ? discs : engines).get(x), pivot: x.getWorldPosition(new V3()).toArray() });
      else if (move) Object.assign(info, { motion: move.role === 'aileron' ? (section?.endsWith('L') ? 'aileronL' : 'aileronR') : move.role, pivot: moved.getWorldPosition(new V3()).toArray(), axis: move.axis, angle: move.angle });
      if (turning === 'disc' && !(o.geometry.parameters.radius > 0.1)) return;
      add(head.parts, o, o.geometry, info);
      if (turning === 'disc') return;
      // Coarser than the web's: under 34 pixels wide on a phone.
      const less = 0.34 / Math.max(0.6, reach * 0.075), simple = farGeometry(o.geometry.clone().scale(less, less, less), 1)?.scale(1 / less, 1 / less, 1 / less);
      if (simple && !(o.material.transparent && !o.material.map)) add(head.far, o, simple, { motion: 'fixed', pivot: [0, 0, 0], axis: [1, 0, 0], angle: 0 });
    });
    const json = new TextEncoder().encode(JSON.stringify({ ...head, vertices: verts, indices }, (k, v) => (typeof v === 'number' ? Math.round(v * 1e5) / 1e5 : v))), pad = (4 - (json.length % 4)) % 4;
    await send(id + '.plane', new Blob(['PLN1', new Uint32Array([json.length + pad]), json, ' '.repeat(pad), ...V, new Uint32Array(X)]));
    const tri = (l) => l.reduce((a, b) => a + b.i[1] / 3, 0);
    window.said = id + ': ' + tri(head.parts) + ' triangles in ' + head.parts.length + ' parts, ' + tri(head.far) + ' far';
    unloadModel(id, paint);
  }
  return window.said;
};`;

const WIDE = 1440, HIGH = 1500, start = Date.now();
try {
  for (let i = 0; i < 60 && !(await fetch(`${url}/`).then((r) => r.ok, () => false)); i++) await sleep(200);
  const pages = [];
  for (let i = 0; i < JOBS; i++) {
    const c = await open(`${url}/hangar.html?lite=1&plane=i16`, { profile: join(work, String(i)), port: 9720 + i });
    for (let k = 0; k < 100 && !(await c.run('return !!window.hangar').catch(() => false)); k++) await sleep(200);
    await c.run(`const V3 = hangar.THREE.Vector3; ${(inPage + "const { SPECS } = await import('/src/planes/specs.ts');" + ownInPage).replaceAll('WIDE', WIDE).replaceAll('HIGH', HIGH)}`);
    pages.push(c);
  }
  const { all, player } = await pages[0].run(`const { ARCADE_PLANES } = await import('/src/arcade.ts'), { MODELS } = await import('/src/planes/models.ts'); return { all: Object.keys(MODELS).filter((n) => !['zeppelin', 'hydra'].includes(n)), player: ARCADE_PLANES };`);
  const queue = all.filter((n) => !names.length || names.includes(n));
  await Promise.all(pages.map(async (c) => {
    for (let id; (id = queue.shift()); ) {
      const paints = ['blue', 'red', ...(player.includes(id) ? ['silver', 'desert', 'forest', 'night', 'sea', 'gold'] : [])];
      if (player.includes(id)) try { console.log(await c.run(`return ownExporter('${id}', 'http://127.0.0.1:${PORT + 1}/')`)); } catch (e) { console.log(`${id} own paint FAILED: ${e.message.slice(0, 400)}`); process.exitCode = 1; }
      if (onlyOwn) continue;
      try { console.log(await c.run(`return exporter('${id}', ${JSON.stringify(paints)}, 'http://127.0.0.1:${PORT + 1}/')`), `${Math.round(statSync(join(out, `${id}.plane`)).size / 1024)} kB`); } catch (e) { console.log(`${id} FAILED: ${e.message.slice(0, 400)}`); process.exitCode = 1; }
    }
    await c.close();
  }));
} finally {
  if (vite) process.kill(-vite.pid);
  post.close();
  rmSync(work, { recursive: true, force: true });
}
console.log(`${Math.round((Date.now() - start) / 1000)} s`);
process.exit();
