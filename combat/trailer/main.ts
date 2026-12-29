// The page that Chrome draws the trailer in; render.mjs asks for one frame after another.
// ?shot=title plays one shot on the screen, as fast as it can.
import * as THREE from 'three';
import { titleSign, stand } from '../src/logo';
import { Path } from './path';
import { clear, FACTS, inScene, SHOTS } from './shots';
import { repeatable, Stage } from './stage';
import timeline from './timeline.json';
import { write, type Lang } from './words';

const q = new URLSearchParams(location.search), width = Number(q.get('w')) || 1280, height = Math.round((width * 9) / 16);
/** Moments per frame, and how much of the frame the shutter is open. */
const MOMENTS = (Number(q.get('moments')) || 4) * (['engine', 'burst', 'flyby', 'crossing', 'skim', 'train', 'avenue', 'roofs'].includes(q.get('shot') ?? '') ? 2 : 1), SHUTTER = 0.55, FRAME = 1 / timeline.fps;
const lang = (q.get('lang') ?? 'en') as Lang;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const id = q.get('shot') ?? '', entry = (timeline.shots as { id: string; from: number; to: number; pace?: number; in?: number; out?: number }[]).find((s) => s.id === id), shot = SHOTS[id];
repeatable(20261225 + [...id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 100_000);
const stage = new Stage(width, height);
/** How fast time runs in the shot (slow motion), and how long it lasts by its own clock. */
const pace = entry?.pace ?? 1, long = entry ? (entry.to - entry.from) * pace : 1;

/** Tiles that hang and never arrive: the coarser ones behind them are shown, and waiting for them again in every frame would take hours. */
let hung = 0;
/** Until all that this view needs has arrived, or nothing else does for a while. */
async function arrive(limit: number): Promise<number> {
  const t0 = performance.now();
  let calm = 0, left = Infinity, since = t0;
  while (calm < 3 && performance.now() - t0 < limit) {
    const now = stage.load();
    if (now < hung) hung = now;
    calm = now <= hung ? calm + 1 : 0;
    if (now !== left) [left, since] = [now, performance.now()];
    else if (now > hung && now <= 3 && performance.now() - since > 5000) hung = now;
    await wait(calm ? 8 : 40);
  }
  return calm < 3 ? stage.load() : hung;
}
async function ready(): Promise<string> {
  if (!shot) return 'black';
  shot.set(stage);
  if (stage.actors.length === 0 && shot.cast) {
    if (stage.camera.position.lengthSq() === 0) stage.camera.position.set(0, 0, 4000);
    await arrive(40_000);
    await shot.cast(stage);
  }
  // Once along the way, so that everything has been downloaded.
  let late = 0;
  for (let i = 0; i <= 8; i++) {
    const t = (long * i) / 8;
    stage.step(t, 0);
    shot.play(stage, t, 0, i / 8);
    stage.camera.updateProjectionMatrix();
    late = await arrive(i === 0 ? 45_000 : 15_000);
  }
  // How close do they get to the ground?
  let low = Infinity, who = '';
  for (let t = 0; t < long; t += 0.05) for (const a of stage.actors) {
    a.place(t, 0);
    const g = stage.surfaceAt(a.pos.x, a.pos.y);
    if (g !== null && a.pos.z - g < low) [low, who] = [a.pos.z - g, `${a.spec.id} at ${t.toFixed(2)} s`];
  }
  const before = shot.before ?? 0;
  if (q.has('check')) report();
  for (let t = -before; t < -1e-6; t += FRAME * pace) {
    stage.step(t, FRAME * pace);
    shot.play(stage, t, FRAME * pace, 0);
    stage.warm(FRAME * pace);
  }
  return `${late ? `${late} still loading; ` : ''}lowest ${low.toFixed(0)} m (${who})`;
}
/** Where everything is in the picture: -1..1 from left to right and from below, width in % of the picture, and what hides it. */
function report(): void {
  const v = new THREE.Vector3(), rows: string[] = [];
  for (let i = 0; i <= 4; i++) {
    const t = (long * i) / 4;
    stage.step(t, 0);
    shot.play(stage, t, 0, i / 4);
    const { camera: c } = stage;
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    const row = stage.actors.map((a) => {
      const d = a.pos.distanceTo(c.position), wide = (a.spec.span ?? 11) / (2 * d * Math.tan((c.fov * Math.PI) / 360) * c.aspect);
      v.copy(a.pos).project(c);
      let fog = 0;
      for (let k = 1; k < 20; k++) fog += stage.clouds.at(new THREE.Vector3().copy(c.position).lerp(a.pos, k / 20));
      return `${a.spec.id} ${v.z > 1 ? 'BEHIND' : `${v.x.toFixed(2)},${v.y.toFixed(2)}`} ${(wide * 100).toFixed(0)}%${clear(stage, c.position, a.pos) ? '' : ' ROCK'}${fog > 1 ? ' CLOUD' : ''}`;
    });
    const sign = inScene();
    if (sign) {
      const box = new THREE.Box3().setFromObject(sign), lo = new THREE.Vector2(9, 9), hi = new THREE.Vector2(-9, -9);
      for (const x of [box.min.x, box.max.x]) for (const z of [box.min.z, box.max.z]) {
        // A sign stands across the box: of its two diagonals, the one it lies on.
        for (const y of [box.min.y, box.max.y]) {
          const p = sign.worldToLocal(v.set(x, y, z));
          if (Math.abs(p.z) > 5) continue;
          sign.localToWorld(p).project(c);
          lo.min(new THREE.Vector2(p.x, p.y));
          hi.max(new THREE.Vector2(p.x, p.y));
        }
      }
      row.push(`SIGN x ${lo.x.toFixed(2)}..${hi.x.toFixed(2)} y ${lo.y.toFixed(2)}..${hi.y.toFixed(2)}`);
    }
    rows.push(`  ${t.toFixed(2)}: ${row.join(' | ')}`);
  }
  // How fast they roll: more than 250 degrees a second looks like a mistake.
  for (const a of stage.actors) {
    let worst = 0, when = 0, was = NaN, turns = 0, sense = 0;
    for (let t = 0; t <= long; t += 1 / 60) {
      a.place(t, 0);
      const roll = (Math.atan2(a.left.z, a.up.z) * 180) / Math.PI;
      let d = roll - was;
      if (d > 180) d -= 360;
      if (d < -180) d += 360;
      if (Math.abs(d) * 60 > worst) [worst, when] = [Math.abs(d) * 60, t];
      if (Math.abs(d) > 0.6 && Math.sign(d) !== sense) [sense, turns] = [Math.sign(d), turns + 1];
      was = roll;
    }
    rows.push(`  ROLL ${a.spec.id} ${worst.toFixed(0)} deg/s at ${when.toFixed(2)} s, ${turns} senses`);
  }
  console.warn(`${id}\n${rows.join('\n')}`);
}
let clock = 0;
async function draw(frame: number): Promise<void> {
  const t0 = frame * FRAME * pace, time = (entry?.from ?? 0) + frame * FRAME;
  if (shot) {
    const dt = (FRAME * SHUTTER * pace) / MOMENTS;
    for (let i = 0; i < MOMENTS; i++) {
      const t = t0 + i * dt, step = t - clock;
      clock = t;
      stage.step(t, Math.max(0, step));
      shot.play(stage, t, Math.max(0, step), t / long);
      if (i === 0) {
        stage.camera.updateProjectionMatrix();
        await arrive(6000);
      }
      stage.expose(Math.max(0, step), 1 / MOMENTS, i === 0);
    }
  } else stage.light = 0;
  const soft = (k: number) => THREE.MathUtils.smoothstep(k, 0, 1);
  stage.fade = !entry ? 1 : (entry.in ? soft((time - entry.from) / entry.in) : 1) * (entry.out ? soft((entry.to - FRAME - time) / entry.out) : 1);
  write(stage.words, time, timeline.words, lang);
  stage.develop(frame);
}
/** Draws a frame and sends it to render.mjs. */
async function send(frame: number, number: number, to: string): Promise<void> {
  const post = async (name: string) => {
    const blob = await new Promise<Blob>((r) => stage.renderer.domElement.toBlob((b) => r(b!), 'image/jpeg', 0.97));
    await fetch(`${to}${name}${String(number).padStart(5, '0')}.jpg`, { method: 'POST', body: blob, mode: 'no-cors' });
  };
  await draw(frame);
  await post('f');
}
Object.assign(window, { stage, THREE, Path, titleSign, stand, SHOTS, FACTS, trailer: { ready, draw, send } });
if (q.has('play')) void ready().then(async (r) => {
  console.log(r);
  for (let f = 0; f < long / pace / FRAME; f++) await draw(f), await wait(0);
});
