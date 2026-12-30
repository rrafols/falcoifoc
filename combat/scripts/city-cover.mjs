// Where the ICGC's 3D city of Barcelona has something, for the houses beside it (build-towns.py hospitalet).
//   node scripts/city-cover.mjs <covered.raw> <profile folder> [port]     needs the game's server (npm run dev)
// One byte for each 4 m of E 423-429 km, N 4576-4582 km (UTM 31N), rows from the south: 1 where there is a mesh.
import { writeFileSync } from 'node:fs';
import { open, sleep } from '../trailer/chrome.mjs';
const [out, profile, port = '9891'] = process.argv.slice(2);
const c = await open('about:blank', { profile, port: +port });
await c.page('Page.navigate', { url: 'http://localhost:5177/?battle=barcelona&unlock=all&trees=0&fronts=0' });
await sleep(1500);
for (let i = 0; i < 100 && !(await c.run('return !!window.combat').catch(() => false)); i++) await sleep(200);
await c.run(`const c = combat; c.auto.enabled = false; const THREE = window.T3 = await import('/node_modules/.vite/deps/three.js'); window.eye = null; const ct = c.terrain.update.bind(c.terrain);
  c.terrain.update = (cam) => { if (eye) { cam.position.set(...eye); cam.lookAt(eye[0], eye[1] + 1, 0); cam.updateMatrixWorld(); } return ct(cam); };
  window.busy = () => { let b = 0; for (const t of c.cities.list) if (t.tiles) { const s = t.tiles.stats; b += (s.queued ?? 0) + s.downloading + s.parsing; } return b; };`);
const all = Buffer.alloc(1500 * 1500);
for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
  await c.run(`const x = 424000 + ${i} * 2000 - combat.origin[0], y = 4577000 + ${j} * 2000 - combat.origin[1]; eye = [x, y, 1500]; combat.cities.preload = { x, y, radius: 1450, detail: 8, near: new T3.Vector3(x, y, 0), nearRadius: 1, nearDetail: 8 };`);
  await sleep(700);
  for (let k = 0, calm = 0; k < 100 && calm < 4; k++) { calm = (await c.run('return busy()')) ? 0 : calm + 1; await sleep(150); }
  const row = await c.run(`const R = combat.renderer, T = T3, S = 500, t = new T.WebGLRenderTarget(S, S), scene = new T.Scene(), parent = combat.cities.parent, x = 424000 + ${i} * 2000 - combat.origin[0], y = 4577000 + ${j} * 2000 - combat.origin[1];
    const cam = new T.OrthographicCamera(-1000, 1000, 1000, -1000, 1, 9000); cam.up.set(0, 1, 0); cam.position.set(x, y, 5000); cam.lookAt(x, y, 0); cam.updateMatrixWorld();
    scene.overrideMaterial = new T.MeshBasicMaterial({ color: 0xffffff, fog: false, toneMapped: false, side: T.DoubleSide }); scene.add(combat.cities); const was = R.getRenderTarget(), col = R.getClearColor(new T.Color()), al = R.getClearAlpha();
    R.setClearColor(0, 0); R.setRenderTarget(t); R.clear(); R.render(scene, cam); const px = new Uint8Array(S * S * 4); R.readRenderTargetPixels(t, 0, 0, S, S, px); R.setRenderTarget(was); R.setClearColor(col, al); parent.add(combat.cities);
    let s = ''; for (let k = 0; k < S * S; k++) s += px[k * 4] > 100 ? '1' : '0'; return s;`);
  for (let v = 0; v < 500; v++) for (let u = 0; u < 500; u++) all[(j * 500 + v) * 1500 + i * 500 + u] = row[v * 500 + u] === '1' ? 1 : 0;
}
writeFileSync(out, all);
console.log(all.reduce((a, b) => a + b, 0) / all.length, 'covered');
await c.close();
process.exit(0);
