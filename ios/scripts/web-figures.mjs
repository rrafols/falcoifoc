// Figures of the web game, for the tests that compare the Swift one with it (Sim/Tests/SimTests/web.json): node ios/scripts/web-figures.mjs
// Run it after changing the flight, the aircraft, the waves, the challenge or the clouds in combat/src.
import { createRequire } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { pathToFileURL, fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../combat/', import.meta.url)), target = new URL('../Packages/Sim/Tests/SimTests/web.json', import.meta.url), cache = mkdtempSync(`${tmpdir()}/web-figures-`);
const { createServer } = await import(pathToFileURL(createRequire(root + 'package.json').resolve('vite')).href);
const nothing = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'length' ? 0 : k === Symbol.iterator ? () => [][Symbol.iterator]() : nothing), apply: () => nothing, construct: () => nothing, set: () => true });
for (const k of ['document', 'window', 'localStorage', 'location', 'matchMedia', 'addEventListener', 'screen']) if (!(k in globalThis) || k === 'localStorage') Object.defineProperty(globalThis, k, { value: k === 'localStorage' ? { getItem: () => null, setItem() {} } : nothing, configurable: true });
const server = await createServer({ root, configFile: false, cacheDir: cache, server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } });
const out = { arcade: {}, real: {}, specs: {}, waves: [], daily: {}, clouds: [], offers: {} };
try {
  const load = (f) => server.ssrLoadModule(`/src/${f}.ts`);
  const [THREE, plane, pilot, arcade, daily, specs, upgrades, damage] = await Promise.all([server.ssrLoadModule('three'), load('plane'), load('pilot'), load('arcade'), load('daily'), load('planes/specs'), load('upgrades'), load('damage')]);
  const W = arcade.ArcadeWorld.prototype, DT = 1 / 60, X = new THREE.Vector3(1, 0, 0);
  const mods = new upgrades.Loadout().mods;
  const fakes = (id, real, quick = false, wave = 0, mode = 'mission', cast = 'player') => ({ choice: { plane: id }, loadout: { mods }, gunner: false, post: null, crew: null, real, quick, wave, rules: { mode }, cast, scripted: (p) => cast === 'boss' || p === 'ju87', playerSpec: W.playerSpec, spec: null });
  const player = (id, real) => { const f = fakes(id, real); return W.playerSpec.call(f); };
  const make = (spec, real) => {
    const p = new plane.Plane({ ...spec }, 'rep', { root: new THREE.Object3D() }, 'x');
    p.arcade = plane.newArcadeState(); p.arcade.real = real;
    p.place(new THREE.Vector3(0, 0, 1000), 90, spec.vmax * 0.85);
    p.controls.throttle = real ? 1 : 0.85;
    return p;
  };
  const headed = (p) => Math.atan2(p.fwd.y, p.fwd.x);
  const circle = (p, turn) => { let sum = 0, last = headed(p), n = 0; while (sum < Math.PI * 2 && n < 60 * 90) { turn(p); p.step(DT); let d = headed(p) - last; d -= 2 * Math.PI * Math.round(d / (2 * Math.PI)); sum += d; last = headed(p); n++; } return n * DT; };
  for (const id of arcade.ARCADE_PLANES) {
    {
      const s = player(id, false), p = make(s, false), a = p.arcade;
      a.aim = X.clone(); for (let i = 0; i < 1200; i++) p.step(DT);
      const top = p.speed; a.boosting = true; for (let i = 0; i < 600; i++) p.step(DT); const boost = p.speed; a.boosting = false; for (let i = 0; i < 600; i++) p.step(DT);
      const time = circle(p, () => { const h = headed(p) + 1; a.aim = new THREE.Vector3(Math.cos(h), Math.sin(h), 0); });
      out.arcade[id] = { top, boost, turn: time, bank: p.left.z, z: p.pos.z, hp: s.hp };
      // Stick: a loop and rolls, end position as a trace.
      const q = make(s, false); q.controls.pitch = 1; for (let i = 0; i < 90; i++) q.step(DT); q.controls.pitch = 0.2; q.controls.roll = 1; for (let i = 0; i < 40; i++) q.step(DT);
      out.arcade[id].trace = [...q.pos.toArray(), ...q.fwd.toArray(), q.speed];
    }
    {
      const s = player(id, true), p = make(s, true);
      for (let i = 0; i < 60 * 60; i++) { pilot.steer(p, X, 1, 3); p.step(DT); }
      const top = p.speed, time = circle(p, () => { const h = headed(p) + 1; pilot.steer(p, new THREE.Vector3(Math.cos(h), Math.sin(h), 0).normalize(), 1, 3); });
      out.real[id] = { top, turn: time, z: p.pos.z, speed: p.speed };
      const q = make(s, true); q.controls.pitch = 0.6; for (let i = 0; i < 120; i++) q.step(DT); q.controls.roll = 0.5; for (let i = 0; i < 60; i++) q.step(DT);
      out.real[id].trace = [...q.pos.toArray(), ...q.fwd.toArray(), q.speed];
    }
  }
  for (const [cast, id, quick, wave, mode] of [['grunt', 'i16', false, 1, 'mission'], ['grunt', 'zero', false, 12, 'endless'], ['ace', 'yak3', false, 5, 'mission'], ['ace', 'p51', true, 1, 'quick'], ['grunt', 'zero', true, 1, 'quick'], ['bomber', 'he111', false, 12, 'endless'], ['bomber', 'ju87', false, 3, 'mission'], ['wingman', 'spitfire', false, 1, 'mission'], ['striker', 'sb2', false, 1, 'mission'], ['boss', 'me323', false, 10, 'endless'], ['boss', 'zeppelin', true, 1, 'quick'], ['boss', 'titan', true, 1, 'quick']]) {
    const s = W.specFor.call(fakes(id, false, quick, wave, mode, cast), { plane: id });
    out.specs[`${cast} ${id} ${quick ? 'quick' : mode} ${wave}`] = [s.vmax, s.gMax, s.rollRate, s.hp, s.guns[0]?.damage ?? 0];
  }
  const flat = (w) => [w.fighters.map(([p, n, a]) => `${p} ${n}${a ? ' aces' : ''}`).join(', '), w.bombers?.join(' ') ?? '', w.boss ?? '', w.ground ?? 0].join(' | ');
  for (let n = 1; n <= 45; n++) out.waves.push(flat(arcade.endlessWave(n)));
  for (const day of ['2026-12-24', '2026-12-25', '2027-01-01', '2027-02-14', '2025-06-30', '2027-07-19']) {
    const d = daily.dailyFor(day); out.daily[day] = [d.place, d.plane, d.weather, ...d.battle.arcade.waves.map(flat)].join(' / ');
    const l = new upgrades.Loadout(daily.dice(`${day} upgrades`));
    out.offers[day] = [0, 1, 2].map(() => { const o = l.offer(3, () => true); l.add(o[0].id); return o.map((u) => u.id).join(' '); }).join(' / ');
  }
  try {
    const c = await load('clouds'), C = c.Clouds.prototype; c.uCloud.value.set([1000, 900, 0.66, 1, 300, -200]);
    for (let i = 0; i < 400; i++) { const p = new THREE.Vector3(Math.sin(i) * 6000, Math.cos(i * 1.7) * 6000, 1300 + 200 * Math.sin(i * 0.3)); out.clouds.push(C.at.call({ over: C.over }, p)); }
  } catch (e) { console.log('clouds:', e.message); }
} finally { await server.close(); rmSync(cache, { recursive: true, force: true }); }
writeFileSync(target, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out.arcade.spitfire), JSON.stringify(out.real.spitfire), out.waves[6], out.daily['2026-12-24'], out.offers['2026-12-24'], out.clouds.filter((v) => v > 0).length);
process.exit(0);
