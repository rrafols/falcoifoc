// Frame times and memory over Barcelona with 90 aircraft in view and heavy smoke, in headless Chrome.
//   npm run dev    (in another terminal)
//   npm run bench -- [--url http://localhost:5177] [--shots folder] [--profile folder]
// Needs Chrome (CHROME=path if it isn't in the usual place). Takes about a minute, less with a
// --profile folder, which keeps the downloaded tiles for the next time.
import { execSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const arg = (name, usual) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : usual);
const url = arg('--url', 'http://localhost:5177'), shots = arg('--shots', null), kept = arg('--profile', null), PORT = 9399;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = kept ?? mkdtempSync(join(tmpdir(), 'combat-bench-'));
const chrome = spawn(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', [
  '--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--window-size=1920,1080', '--force-device-scale-factor=2',
  '--disable-frame-rate-limit', '--disable-gpu-vsync', '--no-first-run', '--disk-cache-size=2000000000', 'about:blank',
], { stdio: 'ignore' });

function connect(address) {
  const ws = new WebSocket(address), waiting = new Map();
  let id = 0;
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) waiting.get(d.id)(d.result ?? d);
    else if (d.method === 'Runtime.exceptionThrown') console.log('page error:', d.params.exceptionDetails.exception?.description);
    else if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) console.log('page:', d.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300));
  };
  return new Promise((open) => (ws.onopen = () => open((method, params = {}) => new Promise((r) => {
    waiting.set(++id, r);
    ws.send(JSON.stringify({ id, method, params }));
  }))));
}

try {
  let tabs;
  for (let i = 0; i < 50 && !tabs; i++) tabs = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json(), () => sleep(200));
  const page = await connect(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl);
  const run = async (code) => {
    const r = await page('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result.value;
  };
  await page('Runtime.enable');
  await page('Page.enable');
  await page('Page.navigate', { url: `${url}/?battle=barcelona-endless` });
  for (let i = 0; i < 50 && !(await run('return !!window.combat')); i++) await sleep(200);
  const t0 = Date.now();
  while (Date.now() - t0 < 60_000 && (await run('return combat.cities.progress')) < 0.999) await sleep(500);
  console.log(`city: ${Math.round((await run('return combat.cities.progress')) * 100)}% after ${((Date.now() - t0) / 1000).toFixed(0)} s`);

  await run(`
    const c = combat, V = c.THREE.Vector3;
    c.auto.enabled = false;
    c.auto.reset();
    await c.start();
    const w = c.world, me = w.player, ids = ['fw190', 'bf109', 'spitfire', 'me262', 'i16'];
    w.step = () => {}; // the battle stands still
    await c.fleet?.load('nat', ids);
    const gl = c.terrain.renderer.getContext(), pixel = new Uint8Array(4), scene = c.terrain.parent;
    const B = (window.B = { frame: [], puffs: 0, last: performance.now() });
    B.render = c.output.render.bind(c.output);
    c.output.render = (...a) => {
      const t = performance.now();
      B.frame.push(t - B.last);
      B.last = t;
      B.render(...a);
    };
    // Reading a pixel waits for the GPU. Timer queries count overlapping frames twice.
    const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    B.time = (frames = 8) => {
      B.render(scene, c.camera);
      wait();
      const t = performance.now();
      for (let i = 0; i < frames; i++) B.render(scene, c.camera);
      const cpu = (performance.now() - t) / frames;
      wait();
      return [(performance.now() - t) / frames, cpu];
    };
    B.fill = () => {
      for (const [side, cast, n] of [['rep', 'wingman', 30], ['nat', 'grunt', 60]]) for (let i = 0; i < n; i++) w.send(cast, side, side === 'rep' ? w.choice.plane : ids[i % 5], 1, me.pos.clone().add(new V(300 + i, i, 0)), me.pos);
    };
    // Every aircraft in the view cone, 40 to 900 m away.
    const draw = w.draw.bind(w);
    B.still = false;
    w.draw = (dt, cam) => {
      draw(B.still ? 0 : dt, cam);
      const f = cam.getWorldDirection(new V()), r = new V().crossVectors(f, new V(0, 0, 1)).normalize(), u = new V().crossVectors(r, f);
      w.planes.filter((p) => p !== me).forEach((p, i) => {
        const d = 40 + 860 * ((i * 0.618) % 1) ** 1.5;
        p.holder.position.copy(cam.position).addScaledVector(f, d).addScaledVector(r, (((i * 0.381) % 1) - 0.5) * 1.5 * d).addScaledVector(u, (((i * 0.733) % 1) - 0.5) * 0.8 * d);
      });
    };
    const update = c.effects.update.bind(c.effects);
    c.effects.update = (dt, cam) => {
      while (c.effects.n < B.puffs) c.effects.puff(w.planes[Math.floor(Math.random() * w.planes.length)].holder.position, null, { size: 4, grow: 4, life: 3, color: [0.1, 0.1, 0.1], alpha: 0.4 }, 6, 2);
      update(dt, cam);
    };`);
  const measure = async (name) => {
    await sleep(1500);
    console.log(name.padEnd(28), JSON.stringify(await run(`
      const all = [], info = combat.terrain.renderer.info;
      for (let i = 0; i < 15; i++) {
        all.push(B.time());
        await new Promise((r) => setTimeout(r, 5));
      }
      const mid = (k) => +all.map((a) => a[k]).sort((x, y) => x - y)[7].toFixed(1), o = { drawMs: mid(0), ofWhichCpuMs: mid(1) };
      info.autoReset = false;
      info.reset();
      B.render(combat.terrain.parent, combat.camera);
      info.autoReset = true;
      return { ...o, calls: info.render.calls, Mtriangles: +(info.render.triangles / 1e6).toFixed(2), cityLoading: combat.cities.stats.loading };`)));
  };
  await measure('Barcelona from the sea');
  // Over the Eixample, where the fighting is: most of the city is behind or beside the camera.
  const look = (heading) => run(`const me = combat.world.player; me.place(new combat.THREE.Vector3(-900, 1300, 330), ${heading}, 90); combat.input.aimAt(me.fwd);`);
  await look(315);
  await measure('Over the city');
  await run('B.frame.length = 0');
  await look(135);
  await sleep(700);
  console.log('Turning round: longest frames', await run('return [...B.frame].sort((a, b) => b - a).slice(0, 3).map((t) => Math.round(t)).join(", ")'), 'ms');
  await run('B.fill()');
  await measure('+ 90 aircraft');
  await run('B.puffs = 6000');
  await measure('+ 90 aircraft, 6000 puffs');

  if (process.platform === 'darwin') {
    const { webSocketDebuggerUrl } = await fetch(`http://127.0.0.1:${PORT}/json/version`).then((r) => r.json());
    const { processInfo } = await (await connect(webSocketDebuggerUrl))('SystemInfo.getProcessInfo');
    const sizes = processInfo.filter((p) => ['renderer', 'GPU'].includes(p.type)).map((p) => [p.type, /phys_footprint: (.*)/.exec(execSync(`footprint -p ${p.id}`).toString())?.[1]]);
    console.log('memory:', sizes.filter(([, s]) => /GB|\d{3} MB/.test(s)).map((s) => s.join(' ')).join(', '));
  }
  if (shots) {
    // The same picture every time: no smoke, clouds, waves or propellers moving.
    mkdirSync(shots, { recursive: true });
    await run(`B.puffs = 0; combat.effects.reset(); B.still = true; const { skyTime } = await import('/src/sky.ts'); Object.defineProperty(skyTime, 'value', { get: () => 100, set() {} });
      for (const c of document.querySelectorAll('canvas')) if (c !== combat.terrain.renderer.domElement) c.style.visibility = 'hidden'; const w = combat.world; w.player.holder.visible = true;`);
    for (const planes of [false, true]) {
      await run(`for (const p of combat.world.planes) if (p !== combat.world.player) p.holder.visible = ${planes}`);
      await sleep(1500);
      writeFileSync(join(shots, planes ? 'planes.png' : 'city.png'), Buffer.from((await page('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
    }
  }
} finally {
  const gone = new Promise((r) => chrome.on('exit', r));
  chrome.kill();
  await Promise.race([gone, sleep(4000)]);
  if (!kept) rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(0);
