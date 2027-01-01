// The colour of each wall of public/facades/barcelona.bin, from the photos on the ICGC's 3D city: it is drawn from eight sides
// at a slant, one square kilometre after another, and the walls that can be seen are looked up in the pictures.
//   node scripts/facade-colours.mjs <colours.rgb> <profile folder> [port] [squares, as 431582,433584]     needs the game's server (npm run dev), and goes on where it stopped
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { open, sleep } from '../trailer/chrome.mjs';

const [out, profile, port = '9890', squares = ''] = process.argv.slice(2), SIDE = 1000;
const c = await open('about:blank', { profile, port: +port });
await c.page('Page.navigate', { url: (process.env.GAME ?? 'http://localhost:5177') + '/?battle=barcelona&unlock=all&trees=0' });
await sleep(1500);
for (let i = 0; i < 100 && !(await c.run('return !!window.combat').catch(() => false)); i++) await sleep(200);
const cells = await c.run(`const c = combat; c.auto.enabled = false; await c.fronts.ready; c.fronts.visible = false; c.fronts.update = () => {};
  const { from, to } = c.fronts, n = from.length / 4, by = new Map();
  const only = '${squares}'.split(',').filter(Boolean);
  for (let i = 0; i < n; i++) { if (only.length && !only.includes('' + Math.floor((from[i * 4] + to[i * 4] / 2 + c.origin[0]) / 1000) + (Math.floor((from[i * 4 + 1] + to[i * 4 + 1] / 2 + c.origin[1]) / 1000) - 4000))) continue; const k = Math.floor(from[i * 4] / ${SIDE}) + ',' + Math.floor(from[i * 4 + 1] / ${SIDE}); if (!by.has(k)) by.set(k, []); by.get(k).push(i); }
  const THREE = await import('/node_modules/.vite/deps/three.js'); const R = c.renderer, S = 2048;
  const target = () => new THREE.WebGLRenderTarget(S, S, { type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const shot = target(), deep = target(), paint = new Float32Array(S * S * 4), where = new Float32Array(S * S * 4), scene = new THREE.Scene();
  const depth = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying vec3 p; void main() { vec4 q = modelMatrix * vec4(position, 1.0); p = q.xyz; gl_Position = projectionMatrix * viewMatrix * q; }', fragmentShader: 'varying vec3 p; void main() { gl_FragColor = vec4(p, 1.0); }' });
  window.eye = null; const up = c.cities.update.bind(c.cities); c.cities.update = () => up();
  const ct = c.terrain.update.bind(c.terrain); c.terrain.update = (cam) => { if (eye) { cam.position.set(...eye); cam.lookAt(eye[0], eye[1] + 1, 0); cam.updateMatrixWorld(); } return ct(cam); };
  window.go = (k) => { const [i, j] = k.split(',').map(Number), x = (i + 0.5) * ${SIDE}, y = (j + 0.5) * ${SIDE}; eye = [x, y, 900]; c.cities.preload = { x, y, radius: ${SIDE * 0.75}, detail: 1, near: new THREE.Vector3(x, y, 0), nearRadius: 1, nearDetail: 1 }; };
  window.busy = () => { let b = 0, l = 0; for (const t of c.cities.list) if (t.tiles) { const s = t.tiles.stats; b += (s.queued ?? 0) + s.downloading + s.parsing; l += s.loaded ?? 0; } return b; };
  window.look = (k) => {
    const [ci, cj] = k.split(',').map(Number), x = (ci + 0.5) * ${SIDE}, y = (cj + 0.5) * ${SIDE}, walls = by.get(k), got = new Map(), parent = c.cities.parent, own = [];
    let z = 0; for (const w of walls) z += from[w * 4 + 2]; z /= walls.length;
    scene.add(c.cities); c.cities.updateMatrixWorld(true);
    c.cities.traverse((o) => { if (o.isMesh && o.material?.map) { own.push([o, o.material]); o.material = o.userData.plain ??= new THREE.MeshBasicMaterial({ map: o.material.map, fog: false, toneMapped: false }); } });
    const before = R.getRenderTarget(), cam = new THREE.OrthographicCamera(-720, 720, 720, -720, 1, 6000), v = new THREE.Vector3(), clear = R.getClearColor(new THREE.Color()), alpha = R.getClearAlpha(); R.setClearColor(0, 0);
    for (let a = 0; a < 8; a++) {
      const ax = Math.cos(a * Math.PI / 4), ay = Math.sin(a * Math.PI / 4);
      cam.up.set(0, 0, 1); cam.position.set(x + ax * 2300, y + ay * 2300, z + 2000); cam.lookAt(x, y, z); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      scene.overrideMaterial = null; R.setRenderTarget(shot); R.clear(); R.render(scene, cam); R.readRenderTargetPixels(shot, 0, 0, S, S, paint);
      scene.overrideMaterial = depth; R.setRenderTarget(deep); R.clear(); R.render(scene, cam); R.readRenderTargetPixels(deep, 0, 0, S, S, where); scene.overrideMaterial = null;
      for (const w of walls) {
        const q = w * 4, dx = to[q], dy = to[q + 1], long = Math.hypot(dx, dy), faces = (dy * ax - dx * ay) / long;
        if (faces < 0.6) continue;
        const list = got.get(w) ?? []; got.set(w, list);
        for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) {
          const s = 0.06 + 0.11 * i, wx = from[q] + dx * s, wy = from[q + 1] + dy * s, wz = from[q + 2] + (from[q + 3] - from[q + 2]) * (0.2 + 0.09 * j);
          v.set(wx, wy, wz).project(cam); const px = Math.floor((v.x + 1) / 2 * S), py = Math.floor((v.y + 1) / 2 * S);
          if (px < 0 || py < 0 || px >= S || py >= S) continue;
          const o = (py * S + px) * 4; if (where[o + 3] < 0.5) continue;
          // The place in the picture has to be on this wall, or close.
          if (Math.abs((where[o] - wx) * dy - (where[o + 1] - wy) * dx) / long > 1.6 || Math.abs(where[o + 2] - wz) > 2.5) continue;
          list.push([paint[o], paint[o + 1], paint[o + 2]]);
        }
      }
    }
    for (const [o, m] of own) { o.material = m; } parent.add(c.cities); R.setRenderTarget(before); R.setClearColor(clear, alpha);
    const line = [], f = (l) => Math.round(255 * Math.min(1, l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055));
    let seen = 0;
    for (const w of walls) { const list = got.get(w); if (!list || list.length < 6) { continue; }
      // The plaster: not the darkest (windows), nor the lightest.
      list.sort((p, q) => p[1] - q[1]); const some = list.slice(Math.floor(list.length * 0.4), Math.ceil(list.length * 0.9)), m = [0, 1, 2].map((i) => f(some.reduce((t, p) => t + p[i], 0) / some.length)); line.push(w, ...m.map((q) => Math.max(1, q))); seen++; }
    return { walls: walls.length, seen, meshes: own.length, line };
  };
  return [n, [...by].filter(([, v]) => v.length > 12).map(([k]) => k)];`);
const [n, keys] = cells, state = `${out}.json`, done = existsSync(state) ? JSON.parse(readFileSync(state, 'utf8')) : { n, cells: {} };
if (done.n !== n) throw new Error('the walls have changed: delete the colours');
const colours = existsSync(out) && Object.keys(done.cells).length ? readFileSync(out) : Buffer.alloc(n * 3), start = Date.now();
for (const k of keys) {
  if (done.cells[k]) continue;
  await c.run(`go('${k}')`);
  await sleep(700);
  for (let i = 0, calm = 0; i < 160 && calm < 4; i++) { calm = (await c.run('return busy()')) ? 0 : calm + 1; await sleep(150); }
  const r = await c.run(`return look('${k}')`);
  for (let i = 0; i < r.line.length; i += 4) r.line.slice(i + 1, i + 4).forEach((v, m) => (colours[r.line[i] * 3 + m] = v));
  done.cells[k] = [r.walls, r.seen];
  console.log(k, r.walls, 'walls', r.seen, 'seen', r.meshes, 'meshes', Math.round((Date.now() - start) / 1000), 's');
  writeFileSync(out, colours);
  writeFileSync(state, JSON.stringify(done));
}
await c.close();
process.exit(0);
