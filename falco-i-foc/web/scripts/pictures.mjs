// The pictures of the menu (public/menu): aircraft from the hangar page, places from the game itself.
//   npm run dev    (in another terminal)
//   npm run pictures -- [--url http://localhost:5177] [names…]     all of them if none is given
// Needs Chrome (CHROME=path if it isn't in the usual place).
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2), at = args.indexOf('--url'), url = at >= 0 ? args.splice(at, 2)[1] : 'http://localhost:5177', PORT = 9398;
const out = fileURLToPath(new URL('../public/menu/', import.meta.url)), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BLUE = ['i15', 'i16', 'cr32', 'bf109', 'spitfire', 'fw190', 'me262', 'mosquito', 'zero', 'yak3', 'bf109g', 'p51', 'p38', 'do335', 'f4u', 'ho229', 'hurricane', 'p47', 'bf110', 'he162', 'sb2', 'm41'], RED = ['zeppelin', 'me323', 'titan', 'hydra'];
/** Those that Foc flies (src/factions.ts), also in its red. */
const FOC = ['cr32', 'm41', 'bf109', 'zero', 'bf110', 'bf109g', 'fw190', 'do335', 'he162', 'me262', 'ho229'].map((n) => `${n}-red`);
/** Where the camera is: degrees round the centre, distance and height in metres; and what it looks at, m from the centre, if not that. */
const PLACES = { tarragona: [-68, 1750, 460], girona: [-155, 1150, 260, 1850, 100], costabrava: [-20, 2600, 620], delta: [15, 3300, 900], rovira: [0, 0, 0], guixols: [-60, 1900, 560], vilanova: [0, 0, 0], mallorca: [-35, 1500, 420, 1150, 60], amposta: [-150, 620, 150], campredo: [-130, 2300, 620], barcelona: [-62, 1500, 420], pedraforca: [75, 2500, 900], montserrat: [-60, 2700, 700], nuria: [-100, 2600, 1000], penedes: [-150, 2300, 620], ebro: [-75, 2300, 700], vilajuiga: [-110, 2500, 520], segre: [-120, 2400, 620], senia: [-60, 1900, 620], nit: [-62, 1500, 420] };
/** Places that only a historical mission has. */
const HISTORIC = ['guixols', 'vilanova', 'mallorca', 'amposta', 'rovira', 'campredo', 'penedes', 'ebro', 'vilajuiga', 'segre', 'senia', 'nit'];
const wanted = (names) => names.filter((n) => !args.length || args.includes(n));

mkdirSync(out, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'combat-pictures-'));
const chrome = spawn(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--window-size=1280,800', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
try {
  let tabs;
  for (let i = 0; i < 50 && !tabs; i++) tabs = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json(), () => sleep(200));
  const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl), waiting = new Map();
  let id = 0;
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) waiting.get(d.id)(d.result ?? d);
  };
  await new Promise((r) => (ws.onopen = r));
  const page = (method, params = {}) => new Promise((r) => {
    waiting.set(++id, r);
    ws.send(JSON.stringify({ id, method, params }));
  });
  const run = async (code) => {
    const r = await page('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result.value;
  };
  const go = async (path, ready) => {
    await page('Page.navigate', { url: url + path });
    await sleep(300);
    for (let i = 0; i < 100 && !(await run(`return !!(${ready})`).catch(() => false)); i++) await sleep(200);
  };
  const store = (name, base64) => {
    const file = Buffer.from(base64, 'base64');
    writeFileSync(join(out, `${name}.webp`), file);
    console.log(name, `${Math.round(file.length / 1024)} kB`);
  };

  for (const name of wanted([...BLUE, ...RED, ...FOC])) {
    const plane = name.replace('-red', ''), paint = RED.includes(name) || FOC.includes(name) ? 'red' : 'blue';
    await go(`/hangar.html?plane=${plane}&paint=${paint}`, `window.hangar && location.search.includes('plane=${plane}&paint=${paint}')`);
    store(name, await run(`
      const { models: [m], THREE: T, renderer: r, scene, camera, from } = hangar, W = 1600, H = 1000, w = 420, h = 262;
      r.setAnimationLoop(null); scene.background = null; r.setClearColor(0, 0); r.setPixelRatio(1); r.setSize(W, H, false);
      camera.aspect = W / H; camera.updateProjectionMatrix();
      for (const dt of [0, 0.03]) m.animate({ dt, throttle: 0.7, pitch: 0, roll: 0, yaw: 0 });
      const size = new T.Box3().setFromObject(m.root).getSize(new T.Vector3());
      camera.position.set(...from.front).multiplyScalar(Math.max(size.x, size.y) * 1.25); camera.lookAt(0, 0, 0); r.render(scene, camera);
      const c = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true }); c.drawImage(r.domElement, 0, 0);
      const d = c.getImageData(0, 0, W, H).data; let x0 = W, x1 = 0, y0 = H, y1 = 0;
      for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (d[(y * W + x) * 4 + 3] > 8) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      const k = Math.min((w * 0.97) / (x1 - x0), (h * 0.97) / (y1 - y0)), o = document.createElement('canvas'); o.width = w; o.height = h;
      const g = o.getContext('2d'); g.imageSmoothingQuality = 'high';
      g.drawImage(c.canvas, x0, y0, x1 - x0, y1 - y0, (w - (x1 - x0) * k) / 2, (h - (y1 - y0) * k) / 2, (x1 - x0) * k, (y1 - y0) * k);
      return o.toDataURL('image/webp', 0.86).split(',')[1];`));
  }
  for (const name of wanted(Object.keys(PLACES))) {
    const [angle, radius, height, east = 0, north = 0] = PLACES[name];
    await go(`/?battle=${HISTORIC.includes(name) ? 'hist' : 'quick'}-${name}`, `window.combat && location.search.includes('${name}')`);
    await run(`document.getElementById('menu').style.visibility = 'hidden'; combat.auto.enabled = false; combat.auto.reset(); Object.assign(combat.orbit, { angle: ${(angle * Math.PI) / 180}, radius: ${radius}, height: ${height} })`);
    await sleep(6000);
    for (let i = 0; i < 80 && (await run('return combat.cities ? combat.cities.progress < 0.99 || combat.cities.stats.loading > 0 : false')); i++) await sleep(500);
    if (name === 'rovira') {
      // The battery itself, at daybreak: only there once the battle begins.
      await run(`combat.input.lock = () => {}; combat.start()`);
      for (let i = 0; i < 100 && !(await run(`return combat.mode === 'flying' && !!combat.world`)); i++) await sleep(300);
      await run(`const c = combat, k = c.camera, o = k.updateProjectionMatrix.bind(k), { eye } = c.world.post; document.querySelectorAll('#app canvas')[1].style.visibility = 'hidden';
        c.settings.radio = false; c.weather.set('sunny', false, 'dawn');
        k.updateProjectionMatrix = () => { k.position.set(eye.x - 24, eye.y + 13, eye.z + 5.5); k.up.set(0, 0, 1); k.lookAt(eye.x + 24, eye.y - 9, eye.z - 1); k.fov = 50; o(); c.world.post.mine.visible = false; };`);
      await sleep(5000);
    }
    if (name === 'vilanova') {
      // The Pirelli works, also there only during the battle.
      await run(`combat.input.lock = () => {}; combat.start()`);
      for (let i = 0; i < 100 && !(await run(`return combat.mode === 'flying' && !!combat.world`)); i++) await sleep(300);
      await run(`const c = combat, k = c.camera, o = k.updateProjectionMatrix.bind(k); document.querySelectorAll('#app canvas')[1].style.visibility = 'hidden'; c.settings.radio = false;
        k.updateProjectionMatrix = () => { k.position.set(-190, -330, 150); k.up.set(0, 0, 1); k.lookAt(20, 60, 25); k.fov = 45; o(); };`);
      await sleep(4000);
    }
    if (east || north) await run(`const k = combat.camera, o = k.updateProjectionMatrix.bind(k), g = combat.terrain.heightAt(${east}, ${north}) ?? 0;
      k.updateProjectionMatrix = () => { k.position.set(${Math.round(east + radius * Math.cos((angle * Math.PI) / 180))}, ${Math.round(north + radius * Math.sin((angle * Math.PI) / 180))}, g + ${height}); k.up.set(0, 0, 1); k.lookAt(${east}, ${north}, g); k.fov = 48; o(); };`), await sleep(8000);
    await sleep(1500);
    store(name, (await page('Page.captureScreenshot', { format: 'webp', quality: 80, clip: { x: 0, y: 0, width: 1280, height: 720, scale: 0.55 } })).data);
  }
} finally {
  const gone = new Promise((r) => chrome.on('exit', r));
  chrome.kill();
  await Promise.race([gone, sleep(4000)]);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(0);
