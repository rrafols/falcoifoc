// The sound of the game in WAV files, to listen to it and measure it without playing: the real code
// (src/audio.ts, src/music.ts) with aircraft that follow a script, in headless Chrome.
//   npm run dev    (in another terminal)
//   npm run listen -- [--url http://localhost:5177] [--out folder] [--only engines,fight] [--audio /src/audio.ts] [--port 9401]
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const arg = (name, usual) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : usual);
const url = arg('--url', 'http://localhost:5177'), out = arg('--out', 'listen'), only = arg('--only', '')?.split(',').filter(Boolean), code = arg('--audio', '/src/audio.ts'), PORT = Number(arg('--port', 9401));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const profile = mkdtempSync(join(tmpdir(), 'listen-'));
const chrome = spawn(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run', 'about:blank'], { stdio: 'ignore' });

/** Runs in the page. */
const PAGE = `
const { Audio } = await import('${code}'), THREE = await import('/node_modules/.vite/deps/three.js').catch(() => import('/@id/three')), { SPECS } = await import('/src/planes/specs.ts');
const V = THREE.Vector3, FPS = 60, R = 48000;
const plane = (id, side, pos, vel) => ({ spec: SPECS[id], side, pos: new V(...pos), vel: new V(...vel), get speed() { return this.vel.length(); }, alive: true, state: 'flying', ammo: 500, load: 1, damage: 0, controls: { throttle: 0.9, fire: false }, arcade: { boosting: false, jammed: false, power: 1 } });
window.record = async (name) => {
  const { seconds, start, step } = SCENES[name], off = new OfflineAudioContext(2, seconds * R, R);
  Object.defineProperty(off, 'state', { value: 'running' });
  window.AudioContext = function () { return off; };
  const audio = new Audio();
  audio.volume = 0.6; audio.musicVolume = 0.5;
  await audio.bank?.ready;
  audio.start();
  const camera = new THREE.PerspectiveCamera();
  camera.up.set(0, 0, 1); camera.position.set(-20, 0, 5); camera.lookAt(100, 0, 0); camera.updateMatrixWorld();
  const me = plane('spitfire', 'rep', [0, 0, 0], [130, 0, 0]);
  const s = { t: 0, audio, camera, me, planes: [me], divers: [], bullets: [], running: true, power: 0.9, firing: false, cockpit: false, slow: 1, veiled: 0, talking: false, friend: (p) => p.side === me.side && p !== me, mood: 'fight', heat: 0.6, music: true, V, plane, once: (k, f) => { if (!s.done.has(k)) { s.done.add(k); f(); } }, done: new Set() };
  s.play = (kind, x, y, z = 0) => audio.play(kind, new V(x, y, z).add(camera.position), camera);
  start?.(s);
  const frame = () => {
    step?.(s, 1 / FPS);
    // Everything moves as seen from the player, who stays.
    for (const p of s.planes) if (p !== me) p.pos.addScaledVector(p.vel.clone().sub(me.vel), 1 / FPS);
    const m = audio.music;
    if (m) {
      if (!s.music) m.volume = 0;
      if (m.follow) { m.follow(s.mood, s.heat); if (s.t === 0) m.heat = s.heat; } else m.wanted = { menu: 0, calm: 1, hidden: 2, fight: 2, boss: 3 }[s.mood];
      m.update();
    }
    if (audio.others.length === 3) { // as it was
      audio.update(1 / FPS, s.running ? s.power : 0, me.speed, s.firing, me.spec.guns[0].rate, me.spec.guns.some((g) => g.damage >= 4));
      audio.others(s.planes.filter((p) => p !== me && p.alive && p.controls.fire), camera, (p) => p.spec.guns.some((g) => g.damage >= 4));
    } else audio.update(1 / FPS, s);
    s.t += 1 / FPS;
  };
  frame();
  for (let i = 1; i < seconds * FPS; i++) void off.suspend(i / FPS).then(() => { try { frame(); } catch (e) { console.error(e.stack); } void off.__proto__.resume.call(off); });
  off.resume = () => Promise.resolve();
  const b = await off.startRendering(), L = b.getChannelData(0), Q = b.getChannelData(1), x = new Int16Array(L.length * 2);
  for (let i = 0; i < L.length; i++) { x[2 * i] = Math.max(-1, Math.min(1, L[i])) * 32767; x[2 * i + 1] = Math.max(-1, Math.min(1, Q[i])) * 32767; }
  const bytes = new Uint8Array(x.buffer); let text = '';
  for (let i = 0; i < bytes.length; i += 32768) text += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(text);
};
const past = (s, id, side, d = 30, from = 420) => { const p = s.plane(id, side, [from, d, 12], [-90, 0, 0]); s.planes.push(p); return p; };
const quiet = (s) => { s.music = false; s.power = 0; };
const only = (mood, heat) => ({ start: (s) => { s.running = false; s.power = 0; s.mood = mood; s.heat = heat; } });
const SCENES = {
  // Each kind of engine: at ease, at full power, with boost.
  engines: { seconds: 48, start: (s) => { s.music = false; }, step: (s) => {
    const i = Math.min(7, Math.floor(s.t / 6)), k = s.t % 6; s.me.spec = SPECS[['spitfire', 'bf109g', 'i16', 'f4u', 'cr32', 'zeppelin', 'me262', 'me163'][i]];
    s.me.vel.setLength(s.me.spec.vmax * (0.7 + 0.05 * k)); s.power = k < 2 ? 0.35 : 1; s.me.controls.throttle = s.power; s.me.arcade.boosting = k > 4; } },
  // The same ones, going past.
  passes: { seconds: 40, start: quiet, step: (s) => { const i = Math.floor(s.t / 5); s.once(i, () => { s.planes.length = 1; past(s, ['spitfire', 'bf109g', 'i16', 'fw190', 'b17', 'ju52', 'me262', 'me163'][i], 'nat', 28, 560); }); } },
  guns: { seconds: 24, start: quiet, step: (s) => {
    const i = Math.min(3, Math.floor(s.t / 4)), k = s.t % 4;
    if (s.t < 16) { s.me.spec = SPECS[['i16', 'p51', 'spitfire', 'me262'][i]]; s.firing = k < 1.3 || (k > 1.9 && k < 2.2); }
    else { s.firing = false; const p = s.planes[1] ?? past(s, 'bf109g', 'nat'); p.vel.copy(s.me.vel); p.pos.set([60, 250, 600][Math.min(2, Math.floor((s.t - 16) / 2.7))], 40, 10); p.controls.fire = (s.t - 16) % 2.7 < 1.4; } } },
  effects: { seconds: 46, start: quiet, step: (s) => {
    const list = [['boom', 60], ['boom', 400], ['boom', 1600], ['bomb', 120], ['bomb', 1300], ['flak', 90], ['flak', 500], ['cannon', 60], ['splash', 90], ['missile', 5], ['drop', 5], ['hit', 0], ['struck', 0]];
    const i = Math.floor(s.t / 3.2); if (list[i]) { const [k, d] = list[i]; if (i < 11) s.once(i, () => s.play(k, d, d * (i % 2 ? 0.4 : -0.4))); else for (let n = 0; n < 6; n++) if (s.t % 3.2 > n * 0.22) s.once(k + n, () => s.play(k, 10, 0)); }
    if (s.t > 42) s.once('th', () => s.audio.thunder(500, 0)); } },
  // Rounds that land: on metal, with machine guns and with cannon; on earth, stone and water.
  impacts: { seconds: 20, start: quiet, step: (s) => {
    const i = Math.min(4, Math.floor(s.t / 4)), k = s.t % 4; s.audio.size = i === 1 ? 2 : 0;
    if (k < 2.4 && Math.random() < (k < 1.2 ? 0.05 : 0.2)) s.play(['hit', 'hit', 'dirt', 'stone', 'drip'][i], 60, (Math.random() - 0.5) * 60); } },
  // A fight as it is played.
  fight: { seconds: 64, start: (s) => { s.mood = 'calm'; s.heat = 0.2; }, step: (s) => {
    const t = s.t, foe = (k, at, id, y, from) => { if (t > at) s.once('foe' + k, () => past(s, id, 'nat', y, from)); };
    if (t > 6) s.mood = 'fight'; s.heat = t < 6 ? 0.2 : Math.min(0.95, 0.3 + (t - 6) * 0.02);
    foe(1, 6, 'bf109g', 60, 900); foe(2, 13, 'fw190', -25, 700); foe(3, 24, 'bf109g', 30, 800); foe(4, 30, 'he111', -60, 700);
    s.firing = (t > 10 && t < 11.2) || (t > 12 && t < 13) || (t > 20 && t < 21.4) || (t > 33 && t < 34.6) || (t > 46 && t < 47) || (t > 50 && t < 51.5);
    s.me.arcade.boosting = t > 16 && t < 19; s.me.load = t > 21.5 && t < 24 ? 7 : 1.5;
    if (s.firing && Math.random() < 0.14) s.play('hit', 200, 0);
    for (const [at, d, combo] of [[13.1, 220, 1], [21.5, 160, 2], [34.7, 320, 3], [51.6, 90, 4]]) if (t > at) s.once('k' + at, () => { s.play('boom', d, d * 0.2); s.audio.music?.strike?.(combo); });
    if (t > 26 && t < 28 && Math.random() < 0.1) s.play('struck', 0, 0);
    if (t > 36 && t < 45) s.mood = 'hidden'; s.veiled = t > 37 && t < 44 ? 0.8 : 0;
    s.slow = t > 51.6 && t < 54.5 ? 0.32 : 1;
    if (t > 55) { s.mood = 'calm'; s.once('c', () => s.audio.music?.fanfare('cleared')); } } },
  menu: { seconds: 82, ...only('menu', 0.5) },
  hawk: { seconds: 98, start: (s) => { s.running = false; s.power = 0; if ('fights' in s.audio.music) s.audio.music.fights = 0; }, step: (s) => { s.heat = Math.min(1, 0.2 + s.t / 70); } },
  sardana: { seconds: 66, start: (s) => { s.running = false; s.power = 0; if ('fights' in s.audio.music) s.audio.music.fights = 1; s.heat = 0.7; } },
  clouds: { seconds: 64, start: (s) => { s.running = false; s.power = 0; if ('fights' in s.audio.music) s.audio.music.fights = 2; s.heat = 0.65; } },
  boss: { seconds: 34, ...only('boss', 0.9) },
  calm: { seconds: 34, ...only('calm', 0.2) },
  hidden: { seconds: 18, ...only('hidden', 0.3) },
  won: { seconds: 11, ...only('calm', 0.2), step: (s) => { if (s.t > 0.1) s.once('w', () => s.audio.music.fanfare('won')); } },
  lost: { seconds: 11, ...only('calm', 0.2), step: (s) => { if (s.t > 0.1) s.once('w', () => s.audio.music.fanfare('lost')); } },
};
window.scenes = Object.keys(SCENES);
`;

try {
  let tabs;
  for (let i = 0; i < 50 && !tabs; i++) tabs = await fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json(), () => sleep(200));
  const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl), waiting = new Map();
  let id = 0;
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) waiting.get(d.id)(d.result ?? d);
    else if (d.method === 'Runtime.exceptionThrown') console.log('page error:', d.params.exceptionDetails.exception?.description);
    else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') console.log('page:', d.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 400));
  };
  await new Promise((r) => (ws.onopen = r));
  const page = (method, params = {}) => new Promise((r) => (waiting.set(++id, r), ws.send(JSON.stringify({ id, method, params }))));
  const run = async (text) => {
    const r = await page('Runtime.evaluate', { expression: `(async () => { ${text} })()`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description);
    return r.result.value;
  };
  await page('Runtime.enable');
  await page('Page.navigate', { url: `${url}/src/audio.ts` }); // any page of the same place, with nothing in it
  await sleep(800);
  await run(PAGE);
  mkdirSync(out, { recursive: true });
  for (const name of (await run('return scenes')).filter((n) => !only.length || only.includes(n))) {
    const t0 = Date.now(), data = Buffer.from(await run(`return record('${name}')`), 'base64'), head = Buffer.alloc(44);
    head.write('RIFF'); head.writeUInt32LE(36 + data.length, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(2, 22);
    head.writeUInt32LE(48000, 24); head.writeUInt32LE(192000, 28); head.writeUInt16LE(4, 32); head.writeUInt16LE(16, 34); head.write('data', 36); head.writeUInt32LE(data.length, 40);
    writeFileSync(join(out, `${name}.wav`), Buffer.concat([head, data]));
    console.log(`${name}: ${(data.length / 192000).toFixed(0)} s, made in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  }
} finally {
  chrome.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
}
