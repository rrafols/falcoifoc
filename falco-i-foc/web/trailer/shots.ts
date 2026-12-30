// The shots, one by one: where, in which light, who flies and what the camera does. Lengths and texts are in timeline.json.
import { Ship } from '../src/ships/ship';
import { torpedo } from '../src/torpedoes';
import * as THREE from 'three';
import { ARCADE_PLANES, HISTORIC, QUICK } from '../src/arcade';
import { sign, stand, titleSign } from '../src/logo';
import { key, Path, type Point } from './path';
import type { PlaneId } from '../src/planes/specs';
import { LOOK, V, type Actor, type Stage } from './stage';

export interface Shot {
  /** Chooses the place and the light. */
  set(s: Stage): void;
  /** Once there is ground: aircraft and signs. */
  cast?(s: Stage): Promise<void> | void;
  /** Each moment: `t` s from the start of the shot (negative while it warms up), `k` 0..1 through it. */
  play(s: Stage, t: number, dt: number, k: number): void;
  /** s of flying before the first frame, for smoke that is already there. */
  before?: number;
}

/** From the game itself: aircraft of the menu, and places with battles of their own. */
export const FACTS = {
  aircraft: ARCADE_PLANES.filter((id) => id !== 'sb2').length,
  places: new Set([...QUICK.map((b) => b.id.replace('quick-', '')), ...HISTORIC.map((b) => b.id.replace('hist-', '')).map((p) => (p === 'nit' ? 'barcelona' : p))]).size,
};

/** Language of the letters that stand in the landscape. */
const ENGLISH = (new URLSearchParams(location.search).get('lang') ?? 'en') === 'en';
const FONT = '"DIN Condensed", "Avenir Next Condensed", sans-serif';
/** Letters as large as mountains. */
function monument(rows: [text: string, size: number][], width: number, colour = '#fff3dc', brightness = 1): THREE.Mesh {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = 4096;
  const measure = rows.map(([text, size]) => {
    g.font = `700 1000px ${FONT}`;
    g.letterSpacing = '30px';
    const px = (1000 * 4000 * size) / g.measureText(text).width;
    return { text, px };
  });
  // Room for the accents of the first row.
  const top = /[ÀÈÉÍÒÓÚ]/.test(rows[0][0]) ? measure[0].px * 0.2 : 0;
  c.height = Math.ceil(measure.reduce((h, m) => h + m.px * 0.82, top + 30));
  let y = top;
  for (const { text, px } of measure) {
    g.font = `700 ${px}px ${FONT}`;
    g.letterSpacing = `${px * 0.03}px`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillStyle = colour;
    y += px * 0.82;
    g.fillText(text, 2048 + px * 0.015, y - px * 0.08);
  }
  return sign(c, width, brightness);
}

const at = new V(), to = new V();
const noise = (t: number, n: number) => Math.sin(t * 7.3 + n * 5.1) * 0.5 + Math.sin(t * 13.7 + n * 2.3) * 0.3 + Math.sin(t * 29.1 + n * 7.7) * 0.2;
function aim(s: Stage, from: THREE.Vector3, target: THREE.Vector3, fov: number, t: number, shake = 0.02, roll = 0): void {
  const { camera: c } = s;
  c.near = 0.4;
  c.fov = fov;
  c.up.set(0, 0, 1);
  c.position.copy(from);
  c.lookAt(target);
  const r = shake * THREE.MathUtils.degToRad(fov) * 0.1;
  c.rotateX(noise(t, 1) * r);
  c.rotateY(noise(t, 2) * r);
  c.rotateZ(roll + noise(t, 3) * r * 0.6);
}
/** Straight on from `p` with a heading in degrees (from east, to the left) and a climb. */
const line = (p: THREE.Vector3, heading: number, climb: number, speed: number): Path => {
  const h = THREE.MathUtils.degToRad(heading), c = THREE.MathUtils.degToRad(climb), step = (t: number): Point => [t, p.x + Math.cos(h) * Math.cos(c) * speed * t, p.y + Math.sin(h) * Math.cos(c) * speed * t, p.z + Math.sin(c) * speed * t];
  return new Path([step(-1), step(1)]);
};
/** The same path, seen from beside it. */
const beside = (points: Point[], x: number, y: number, z: number, late = 0): Point[] => points.map(([t, a, b, c]) => [t + late, a + x, b + y, c + z]);

/** Sunrise: gold low down, blue above. */
function sunrise(s: Stage, azimuth: number, height: number): void {
  const { now } = s.weather;
  now.horizon.set('#e3b6a0');
  now.zenith.set('#2b4680');
  now.glow.setRGB(1.1, 0.56, 0.28);
  now.beam.set('#ffcb9c');
  now.light = 1.15;
  now.ambient = 0.56;
  s.sunAt(azimuth, height);
  s.look = { ...LOOK, exposure: 1.1, contrast: 1.14, saturation: 1.08 };
}
function clearDay(s: Stage, azimuth: number, height: number): void {
  s.sunAt(azimuth, height);
  s.look = { ...LOOK, exposure: 1.02, contrast: 1.16, saturation: 1.12 };
}
/** Combat: harder, darker, warmer lights. */
function battle(s: Stage): void {
  s.look = { ...s.look, contrast: 1.26, saturation: 1.02, low: [0.92, 1, 1.06], high: [1.08, 1, 0.9], vignette: 0.36, bloom: 0.4 };
}
type V3 = THREE.Vector3;
/** Nothing of the ground between them. */
export const clear = (s: Stage, a: V3, b: V3): boolean => {
  const n = Math.ceil(a.distanceTo(b) / 6), p = new V();
  for (let i = 1; i < n; i++) if ((s.surfaceAt(p.copy(a).lerp(b, i / n).x, p.y) ?? -1e9) > p.z) return false;
  return true;
};

/**
 * Low over the ground: places and times without heights. The aircraft keeps `over` metres above whatever lies beneath it, a
 * little to its sides and just ahead, as a pilot who sees the ridge come would.
 */
function hug(s: Stage, points: [t: number, x: number, y: number][], over: number, wide = 9): Point[] {
  const flat = new Path(points.map(([t, x, y]): Point => [t, x, y, 0]), [[0, 0]], 0.5), from = points[0][0], till = points[points.length - 1][0], step = 0.2, p = new V(), q = new V(), raw: number[] = [];
  const n = Math.round((till - from) / step);
  for (let i = 0; i <= n; i++) {
    let top = -1e9;
    for (let d = -0.2; d <= 0.31; d += 0.05) {
      flat.where(from + i * step + d, p);
      flat.where(from + i * step + d + 0.05, q).sub(p).normalize();
      for (const side of [-wide, 0, wide]) top = Math.max(top, s.surfaceAt(p.x - q.y * side, p.y + q.x * side) ?? -1e9);
    }
    raw.push(top + over);
  }
  // Rounded, but never lower than the ground asks for.
  let z = raw.slice();
  for (let k = 0; k < 6; k++) z = z.map((v, i) => Math.max(raw[i], (z[Math.max(0, i - 1)] + v * 2 + z[Math.min(n, i + 1)]) / 4));
  return z.map((v, i): Point => { flat.where(from + i * step, p); return [from + i * step, p.x, p.y, v]; });
}
/** The lowest way down a valley: for each y the x with the lowest ground between two limits, rounded. */
function bottom(s: Stage, ys: number[], x0: number, x1: number): [x: number, y: number][] {
  const xs = ys.map((y) => { let best = 1e9, at = x0; for (let x = x0; x <= x1; x += 15) { const h = s.surfaceAt(x, y) ?? 1e9; if (h < best) [best, at] = [h, x]; } return at; });
  return ys.map((y, i) => [(xs[Math.max(0, i - 1)] + 2 * xs[i] + xs[Math.min(xs.length - 1, i + 1)]) / 4, y]);
}
/** Times for places, at a constant speed; `t0`: when it is at the first. */
function timed(places: [x: number, y: number][], speed: number, t0: number): [t: number, x: number, y: number][] {
  let t = t0;
  return places.map(([x, y], i) => { if (i) t += Math.hypot(x - places[i - 1][0], y - places[i - 1][1]) / speed; return [t, x, y]; });
}
/** Behind an aircraft: `back`, `side` and `up` in metres; never into the ground. */
function follow(s: Stage, a: Actor, t: number, back: number, side: number, up: number, ahead: number, fov: number, shake = 0.08, roll = 0, late = 0): void {
  const here = late ? a.path.where(t - late) : a.pos.clone(), dir = a.path.where(t - late + 0.25).sub(a.path.where(t - late - 0.25)).normalize(), flat = new V(-dir.y, dir.x, 0).normalize();
  at.copy(here).addScaledVector(dir, -back).addScaledVector(flat, side);
  at.z += up;
  at.z = Math.max(at.z, (s.surfaceAt(at.x, at.y) ?? -1e9) + 2.5, 1.1);
  aim(s, at, to.copy(a.pos).addScaledVector(dir, ahead), fov, t, shake, roll);
}
/** Points of a turn or a corkscrew. */
const curve = (from: number, till: number, f: (t: number) => [number, number, number], step = 0.12): Point[] => Array.from({ length: Math.round((till - from) / step) + 1 }, (_, i): Point => [from + i * step, ...f(from + i * step)]);
/** The electric train of Núria, on its way up, with its front `at` m from the top of the line. */
async function rackTrain(s: Stage, at: number, coaches: number): Promise<void> {
  await s.roads();
  s.train(s.trains.tracks.find((t) => t.kind === 2)!, at, -1, 6, [['electric', 0], ...Array.from({ length: coaches }, (): [string, number] => ['small', 0])]);
}
/** A round that goes home, from behind and a little above: a spark, and a hole that stays. */
const holed = new WeakMap<Actor, number>();
function strike(s: Stage, a: Actor, x?: number, y?: number, size = 0.3): void {
  const { span, length } = a.spec, wing = Math.random() < 0.6, n = holed.get(a) ?? 0;
  x ??= wing ? 0.2 + (Math.random() - 0.5) * span * 0.09 : (Math.random() - 0.6) * length * 0.55;
  y ??= wing ? (Math.random() - 0.5) * span * 0.75 : (Math.random() - 0.5) * 0.5;
  if (n < 40) a.hole(x, y, 0.2, to.set(0.6, (Math.random() - 0.5) * 0.3, -0.75).normalize(), size), holed.set(a, n + 1);
  s.effects.spark(a.spot(x, y, 0.4), a.vel);
}
/** It has been in the fight for a while. */
function worn(s: Stage, a: Actor, n: number): void {
  for (let i = 0; i < n; i++) strike(s, a);
}
/** Goes to pieces in the air. */
function burst(s: Stage, a: Actor, size: number): void {
  const wing = a.model.sections?.wingR, w = a.spec.span / 11;
  s.effects.explosion(a.spot(0.4, -1.8 * w, 0), 6.5 * size, false);
  s.effects.explosion(a.spot(-1.2, 0.4, 0), 4 * size, false);
  if (wing) wing.visible = false;
  for (let i = 0; i < 40; i++) {
    const v = 0.55 + Math.random() * 0.42;
    s.effects.puff(a.spot(0.6, -1.4 * w, 0), a.vel.clone().multiplyScalar(v), { size: (1.6 + Math.random() * 1.6) * size, grow: 5, life: 0.25 + Math.random() * 0.45, color: [1.6, 0.42, 0.06], to: [0.55, 0.05, 0.01], alpha: 0.85 }, 0.8 * size, 7);
    s.effects.puff(a.spot(0, -1.4 * w, 0), a.vel.clone().multiplyScalar(v * 0.8), { size: (2 + Math.random() * 2) * size, grow: 3, life: 1 + Math.random(), color: [0.05, 0.045, 0.04], to: [0.2, 0.19, 0.18], alpha: 0.55, drag: 0.8 }, size, 6);
  }
  for (let i = 0; i < 22; i++) s.effects.puff(a.spot(0, -2 * w, 0), a.vel.clone().multiplyScalar(0.8), { size: 0.12 + Math.random() * 0.35 * size, life: 1.6, color: [0.1, 0.1, 0.11], alpha: 1, drag: 0.7, rise: -9 }, size, 13);
}
/** Late light over the sea. */
function gold(s: Stage, azimuth: number, height: number): void {
  s.weather.now.horizon.set('#ecc9a8');
  s.weather.now.beam.set('#ffcf9c');
  s.sunAt(azimuth, height);
  s.look = { ...LOOK, exposure: 1.1, contrast: 1.18 };
}
/** Winter sun over Vilanova, on old film. */
function old(s: Stage): void {
  s.open('hist-vilanova', 'day', 'sunny', 900);
  s.sunAt(208, 27);
  s.heaps = 0.4;
  s.look = { ...LOOK, exposure: 1.12, contrast: 1.24, bloom: 0.34, mono: 1 };
}
/** The chase along the Paral·lel: when the guns fire, and when it is seen from the front. score.py has the same times. */
const RIPS: [t: number, x: number, y: number][] = [[0.1, 0.1, -4.2], [0.15, 0.5, -3.8], [0.2, -0.1, -3.5], [0.26, 0.4, -3.1], [0.31, 0, -2.8], [0.36, 0.6, -2.5], [0.41, 0.1, -2.2], [0.46, 0.5, -1.9], [0.51, -0.2, -1.7], [0.56, 0.3, -1.4]];
const AVENUE_GUNS = [[0.15, 0.8], [1.15, 1.8], [2.3, 2.8], [3.3, 4.1], [4.6, 5.4]], AVENUE_TURN = 3;
/** The Paral·lel, a street due west: its middle, between the two directions of its traffic. */
const middle = (x: number): number => key([[1700, -121], [1900, -105], [2050, -95], [2400, -90], [2700, -84], [3100, -80]], -x);
let struck = 0;
let cast: Actor[] = [], thing: THREE.Object3D | null = null, spot = new V();
let eel: THREE.Object3D;

/** The sign of the shot, if it has one. */
export const inScene = (): THREE.Object3D | null => thing;
export const SHOTS: Record<string, Shot> = {
  // ---------- A land you know ----------
  pedraforca: {
    set(s) {
      s.open('pedraforca', 'dawn', 'sunny', 1150);
      sunrise(s, 100, 9);
      s.heaps = 0.62;
    },
    play(s, t, _dt, k) {
      aim(s, at.set(4500 - 170 * k, -650 + 210 * k, 2060 + 40 * k), to.set(0, -170, 2170), 27 - 1.2 * k, t, 0.006);
      s.light = key([[0.1, 0], [1.3, 1]], t);
    },
  },
  montserrat: {
    set(s) {
      s.open('montserrat', 'dawn', 'fog', 330);
      sunrise(s, 104, 12);
      Object.assign(s.weather.now, { light: 0.95, mist: 1.6 });
      s.mist.top = 800;
      s.heaps = 0.05;
    },
    play(s, t, _dt, k) {
      aim(s, at.set(3300 - 90 * k, -1350 + 130 * k, 1080 + 60 * k), to.set(-200, 260, 900), 31, t, 0.006);
    },
  },
  engine: {
    before: 0.4,
    set(s) {
      s.wooded = false; // a clearing
      s.open('montserrat', 'dawn', 'sunny', 1500);
      sunrise(s, 72, 13);
      s.heaps = 0.4;
      aim(s, at.set(-1150, -2016, 620), to.set(-1160, -2010, 500), 60, 0);
    },
    async cast(s) {
      const g = s.surfaceAt(-1160, -2010)!;
      spot.set(-1160, -2010, g);
      cast = [await s.actor('i15', 'rep', new Path([[0, -1160, -2010, g + 1.72], [1, -1159.99, -2010, g + 1.72]]))];
    },
    play(s, t, dt, k) {
      const a = cast[0];
      // It catches at the third turn; before that the starter drags it round.
      const turn = key([[0, 2.5], [0.45, 5], [0.75, 14], [1.3, 60]], t);
      a.throttle = 0.6;
      a.model.root.traverse((o) => {
        if (o.userData.propeller) o.rotation.x += turn * dt - dt * (18 + 45 * a.throttle);
        const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
        if (m?.type === 'MeshBasicMaterial' && m.transparent) m.opacity = 0.16 * key([[0.7, 0], [1.4, 1]], t);
      });
      if (dt > 0 && t > 0.3) for (const side of [-0.55, 0.55]) for (const z of [0.35, -0.35]) if (Math.random() < dt * (t < 1.1 ? 75 : 30)) {
        const g = 0.07 + Math.random() * 0.08;
        s.effects.puff(a.spot(0.95, side, z), new V(-5 - 6 * Math.random(), side * 3, 0.6), { size: 0.12, grow: 1.7, life: 0.9, color: [g, g, g * 1.08], to: [0.2, 0.2, 0.22], alpha: t < 1.1 ? 0.3 : 0.12, drag: 2.2, rise: 0.7 }, 0.05, 0.6);
        if (t < 0.95 && Math.random() < 0.3) s.effects.puff(a.spot(1.0, side, z), new V(-3, side, 0), { size: 0.18, grow: 0.5, life: 0.09, color: [1, 0.6, 0.2], alpha: 0.9 }, 0.03, 0.5);
      }
      aim(s, at.set(spot.x + 4.4 - 0.5 * k, spot.y - 3.5 + 0.9 * k, spot.z + 1.5 + 0.12 * k), to.set(spot.x + 1.35, spot.y - 0.1, spot.z + 1.95), 36, t, 0.02 + 0.09 * key([[0.5, 0], [1.2, 1]], t));
    },
  },
  // ---------- From the sky ----------
  clouds: {
    before: 0.3,
    set(s) {
      s.open('montserrat', 'dawn', 'sunny', 1250);
      sunrise(s, 112, 17);
      s.heaps = 0.55;
      s.look.exposure = 1.04;
      aim(s, at.set(2600, -900, 1900), to.set(-200, 200, 900), 50, 0);
    },
    async cast(s) {
      // A cloud with clear air behind it, on the way to the mountain.
      const best = { score: -1, p: new V() }, goal = new V(-300, 250, 1000), q = new V();
      for (let x = 1400; x <= 3800; x += 60) for (let y = -2400; y <= 600; y += 60) for (const z of [1560, 1640, 1720]) {
        const p = new V(x, y, z), d = goal.clone().setZ(z - 60).sub(p).normalize();
        let score = 0;
        for (const m of [-40, 0, 30]) score += Math.min(0.6, s.clouds.at(q.copy(p).addScaledVector(d, m)));
        for (const m of [110, 150, 200, 270, 340]) score -= 1.5 * s.clouds.at(q.copy(p).addScaledVector(d, m));
        if (score > best.score) Object.assign(best, { score, p });
      }
      spot.copy(best.p);
      const h = goal.clone().sub(spot).setZ(0).normalize();
      stand((thing = monument([['MONTSERRAT', 1]], 2100)), new V(goal.x, goal.y, 2120).addScaledVector(h, 900), Math.atan2(-h.y, -h.x));
      s.scene.add(thing);
      const along = (t: number, up: number, side = 0): Point => [t, spot.x + h.x * 132 * t - h.y * side, spot.y + h.y * 132 * t + h.x * side, spot.z + up];
      cast = [await s.actor('spitfire', 'rep', new Path([along(-1, -6), along(0.5, 0), along(1.7, 5), along(2.3, -14, 8), along(3.6, -170, 36)], [[1.5, 0], [2.5, 180], [3.1, 212]], 0.4))];
    },
    play(s, t, dt) {
      // The wall of cloud that it comes out of, torn open by the propeller.
      if (dt > 0 && t < 0.1) for (let i = 0; i < 26; i++) {
        const a = cast[0], w = 0.86 + Math.random() * 0.14;
        s.effects.puff(a.spot(12 + Math.random() * 16, (Math.random() - 0.5) * 34, (Math.random() - 0.5) * 20), a.vel.clone().multiplyScalar(0.1), { size: 5 + Math.random() * 5, grow: 9, life: 0.42 + Math.random() * 0.4, color: [w, w * 0.93, w * 0.88], alpha: 0.5, drag: 0.6 }, 1, 9);
      }
      const a = cast[0], back = key([[0, 24], [0.6, 15], [1.2, 19], [2.3, 30]], t), side = key([[0, -7], [1, -9], [2.3, 5]], t);
      // Behind a point on the path, not on the aircraft: the picture stays level while it rolls.
      const dir = a.vel.clone().normalize(), flat = new V(-dir.y, dir.x, 0).normalize();
      at.copy(a.pos).addScaledVector(dir, -back * (t < 0.75 ? 1 : 1)).addScaledVector(flat, side);
      at.z += key([[0, 2.2], [1, 3.4], [2.3, 9]], t);
      aim(s, at, to.copy(a.pos).addScaledVector(dir, 34).setZ(a.pos.z + dir.z * 34 - 1), key([[0, 44], [0.7, 52], [2.3, 58]], t), t, 0.05, -0.04);
      s.look.exposure = 1.04 + 0.25 * Math.exp(-Math.max(0, t) * 5);
    },
  },
  formation: {
    set(s) {
      s.open('pedraforca', 'dawn', 'sunny', 1150);
      sunrise(s, 98, 12);
      s.heaps = 0.6;
      const words = (thing = monument([['PEDRAFORCA', 1]], 2500));
      stand(words, new V(-950, -190, 2760), 0);
      s.scene.add(words);
    },
    async cast(s) {
      const lead: Point[] = [[-2, 2900, -520, 2170], [0, 2650, -470, 2190], [2, 2400, -420, 2230], [4, 2150, -370, 2290]];
      cast = [await s.actor('spitfire', 'rep', new Path(lead)), await s.actor('hurricane', 'rep', new Path(beside(lead, -14, -21, 3, 0.02))), await s.actor('p51', 'rep', new Path(beside(lead, -2, 20, -0.5, -0.03)))];
    },
    play(s, t, _dt, k) {
      const a = cast[0];
      aim(s, at.copy(a.pos).add(to.set(47 - 5 * k, -7 + 11 * k, 8.5 - 2 * k)), to.set(0, -190, 2330), 36, t, 0.03);
    },
  },
  sea: {
    before: 0.8,
    set(s) {
      s.open('barcelona', 'day', 'sunny', 1900);
      clearDay(s, 128, 24);
      s.weather.now.horizon.set('#d9d2c6');
      s.heaps = 0.16;
      const words = (thing = monument([['BARCELONA', 1]], 5400, '#ffffff', 1.15));
      stand(words, new V(-5200, 4300, 1180), Math.atan2(-1, 1.2));
      s.scene.add(words);
    },
    async cast(s) {
      const lead: Point[] = [[-2, 1520, -1320, 9], [0, 1335, -1160, 6.5], [1.5, 1196, -1040, 6], [4, 965, -840, 14]];
      cast = [await s.actor('spitfire', 'rep', new Path(lead)), await s.actor('hurricane', 'rep', new Path(beside(lead, 3, 15, 3.5, 0)))];
    },
    play(s, t, _dt, k) {
      const a = cast[0];
      aim(s, at.copy(a.pos).add(to.set(25 - 3 * k, -13 + 5 * k, 1.6 + 1.2 * k)), to.copy(a.pos).add(new V(-60, 46, 5.5)), 46, t, 0.05);
      at.z = Math.max(at.z, 1.2);
    },
  },
  nuria: {
    before: 0.3,
    set(s) {
      s.open('nuria', 'day', 'snow', 3700);
      // Snow that falls from thin cloud: the valley can still be seen.
      Object.assign(s.weather.now, { fog: 1.1e-4, snow: 0.8, light: 0.62, sun: 0.35, cover: 0.55 });
      clearDay(s, 150, 30);
      s.look.high = [1, 1, 1.03];
      s.heaps = 0.3;
      const words = (thing = monument([['VALL DE NÚRIA', 1]], 1800, '#ffffff', 1.5));
      stand(words, new V(-2500, 3900, 3600), -Math.PI / 2 + 0.2);
      s.scene.add(words);
    },
    async cast(s) {
      await rackTrain(s, 790, 5);
      // Up the valley, over the train that climbs it.
      const lead: Point[] = [[-1.5, 448, -1204, 1926], [0, 361, -1048, 1926], [0.8, 308, -953, 1932], [1.6, 240, -845, 1943], [3, 142, -668, 1985]];
      cast = [await s.actor('p51', 'rep', new Path(lead, [[0, 0]], 0.4)), await s.actor('yak3', 'rep', new Path(beside(lead, 14, -34, 6, 0.06), [[0, 0]], 0.4))];
    },
    play(s, t, _dt, k) {
      const a = cast[0], b = cast[1];
      aim(s, at.copy(b.pos).add(to.set(13 - 6 * k, -27, 9)), to.copy(a.pos).add(new V(-150, 130, 10)), 48, t, 0.05, 0.05 * k);
    },
  },
  // ---------- Low over the mountains ----------
  saddle: {
    before: 0.4,
    set(s) {
      s.open('pedraforca', 'dawn', 'sunny', 1150);
      sunrise(s, 104, 20);
      s.heaps = 0.5;
      aim(s, at.set(500, -300, 2420), to.set(-100, -260, 2300), 60, 0);
    },
    async cast(s) {
      // The gap between the two summits: the lowest point of the crest.
      let low = 1e9;
      for (let y = -430; y <= 0; y += 10) {
        let top = -1e9, x0 = 0;
        for (let x = -420; x <= 420; x += 10) { const h = s.surfaceAt(x, y) ?? -1e9; if (h > top) [top, x0] = [h, x]; }
        if (top < low) [low, spot] = [top, new V(x0, y, top)];
      }
      const { x, y } = spot, way: [number, number, number][] = [[-2, x + 395, y - 52], [-0.6, x + 238, y - 30], [0.5, x + 112, y - 4], [1.45, x, y], [2.1, x - 76, y + 6], [4, x - 300, y + 40]];
      const lead = hug(s, way, 7, 7).map(([t, a, b, z]): Point => [t, a, b, t > 1.7 ? Math.max(z, spot.z + 8 - (t - 1.7) ** 2 * 26) : z]);
      cast = [await s.actor('spitfire', 'rep', new Path(lead, [[1.1, 0], [1.75, -62], [2.6, -95]], 0.5)), await s.actor('hurricane', 'rep', new Path(beside(lead, 2, -13, 7, 0.32), [[1.6, 0], [2.4, -40]], 0.5))];
    },
    play(s, t) {
      follow(s, cast[0], t, 21 - 3 * Math.min(1, t / 1.5), 5 - 1.5 * t, 5.5, 60, key([[0, 48], [1.4, 60], [2.4, 66]], t), 0.16 + 0.2 * key([[1, 0], [1.5, 1], [2, 0]], t), 0.05 * t);
    },
  },
  gorge: {
    before: 0.4,
    set(s) {
      s.open('nuria', 'day', 'sunny', 3700);
      // From the side: it models the slopes, the trees and the aircraft.
      clearDay(s, 78, 40);
      Object.assign(s.weather.now, { light: 1.15, ambient: 0.8 });
      Object.assign(s.look, { exposure: 1.62, contrast: 1.04, saturation: 0.98 });
      s.heaps = 0.3;
      aim(s, at.set(420, -1250, 2150), to.set(600, -2100, 1700), 60, 0);
    },
    async cast(s) {
      const floor = bottom(s, [-900, -1050, -1200, -1350, -1500, -1650, -1800, -1950, -2100, -2250], 150, 1000), way = timed(floor.map(([x, y], i) => [x + (i % 2 ? 9 : -9), y] as [number, number]), 135, -2.2), lead = hug(s, way, 21, 9);
      const mate = hug(s, way.map(([t, x, y]) => [t + 0.42, x + 11, y] as [number, number, number]), 28, 9);
      await rackTrain(s, 1665, 3);
      cast = [await s.actor('p51', 'rep', new Path(lead, [[0, 0]], 0.9, 0.7)), await s.actor('yak3', 'rep', new Path(mate, [[0, 0]], 0.9, 0.7))];
    },
    play(s, t) {
      follow(s, cast[1], t, 19, 5 - 3 * t, 5, 70, 56 + 4 * t, 0.2, 0.05 * Math.sin(t * 2.2));
    },
  },
  // ---------- Touching the sea ----------
  train: {
    before: 1.4,
    set(s) {
      s.open('tarragona', 'night', 'sunny', 1500);
      s.look = { ...LOOK, exposure: 1.75, contrast: 1.16, saturation: 1.05, bloom: 0.5 };
      s.heaps = 0.3;
      aim(s, at.set(4700, 2430, 60), to.set(4000, 2350, 0), 60, 0);
    },
    async cast(s) {
      await s.roads();
      // West along the beach, towards the old town; one hunts the other along it, by the light of the moon.
      const track = s.trains.tracks[1], front = 1800, rail = 25, v = 116, p = new V();
      s.train(track, front, 1, rail, [['engine', 0], ['tender', 0], ...Array.from({ length: 7 }, (): [string, number] => ['coach', 1])]);
      const along = (t: number, m: number, side: number, up: number): Point => {
        const i = Math.max(1, Math.min(track.x.length - 2, Math.round(m / 10))), dx = track.x[i + 1] - track.x[i - 1], dy = track.y[i + 1] - track.y[i - 1], l = Math.hypot(dx, dy), k = (m - i * 10) / l;
        p.set(track.x[i] + dx * k * 1 - (dy / l) * side, track.y[i] + dy * k + (dx / l) * side, 0);
        return [t, p.x, p.y, Math.max(1, s.terrain.heightAt(p.x, p.y) ?? 3) + up];
      };
      const fly = (from: number, side: number, up: number, late: number): Point[] => [-2, -1, 0, 0.7, 1.4, 2.1].map((t) => along(t + late, from + v * t, side, up)).concat([along(2.8 + late, from + v * 2.8, side * 0.5, up + 8), along(4.4 + late, from + v * 4.4, -side, up + 60)]);
      cast = [await s.actor('spitfire', 'rep', new Path(fly(front - 232, 8.2, 8, 0), [[0.3, 0], [0.9, 16], [1.6, -12], [2.4, 10]], 0.5)), await s.actor('bf109g', 'nat', new Path(fly(front - 186, 11, 7.5, 0), [[0.1, 0], [0.7, -30], [1.4, 26], [2.2, -24], [2.9, 0]], 0.5))];
    },
    play(s, t, dt) {
      const [me, foe] = cast;
      if (dt > 0 && ((t > 0.2 && t < 0.8) || (t > 1.25 && t < 2.2))) {
        s.fire(me, dt, at.copy(foe.pos).addScaledVector(foe.vel, 0.09).add(to.set(1.4, -1.2, 0.8)), 0.012);
        if (t > 1.4 && Math.random() < dt * 40) strike(s, foe);
      }
      foe.smoke = key([[1.7, 0], [2.1, 0.8]], t);
      foe.burning = t > 1.95;
      follow(s, me, t, 25 - 2 * t, 7 - 2 * t, 5, 60, key([[0, 46], [2.8, 56]], t), 0.16, -0.03);
    },
  },
  skim: {
    before: 0.9,
    set(s) {
      s.open('barcelona', 'day', 'sunny', 1900);
      gold(s, 190, 16);
      Object.assign(s.look, { exposure: 0.96, contrast: 1.26, bloom: 0.2 });
      s.spray = 0.5;
      s.heaps = 0.3;
    },
    async cast(s) {
      const v = 150;
      cast = [await s.actor('f4u', 'rep', new Path([[-1.5, 1200 - v * 2.05 * 0.72, -1000 + v * 2.05 * 0.69, 3.6], [0.55, 1200, -1000, 4.3], [2, 1200 + v * 1.45 * 0.72, -1000 - v * 1.45 * 0.69, 9]], [[0, -6], [0.5, 4]], 0.4))];
    },
    play(s, t) {
      const a = cast[0];
      aim(s, at.set(1201.4, -1001.6, 1.15), to.copy(a.path.where(Math.min(t, 0.5))).add(new V(0, 0, 0.6)), 44, t, 0.06 + 1.1 * Math.exp(-(((t - 0.56) / 0.1) ** 2)));
    },
  },
  towers: {
    before: 0.4,
    set(s) {
      s.open('barcelona', 'dusk', 'sunny', 1900);
      s.sunAt(262, 7);
      s.look = { ...LOOK, exposure: 1.5, contrast: 1.1 };
      s.heaps = 0.3;
      aim(s, at.set(700, 850, 60), to.set(200, 1400, 60), 60, 0);
    },
    async cast(s) {
      // The two towers by the port: the highest roofs near the beach.
      const high: V3[] = [];
      for (let x = -100; x <= 800; x += 8) for (let y = 900; y <= 1700; y += 8) { const z = s.surfaceAt(x, y) ?? 0; if (z > 125) high.push(new V(x, y, z)); }
      const one = high.sort((a, b) => b.z - a.z)[0] ?? new V(260, 1270, 150), near = high.filter((p) => p.distanceTo(one) < 25), two = high.filter((p) => p.distanceTo(one) > 60);
      const mean = (l: V3[], or: V3) => (l.length ? l.reduce((a, b) => a.add(b), new V()).divideScalar(l.length) : or), A = mean(near, one.clone()), B = mean(two, one.clone().add(new V(80, 90, 0)));
      console.warn(`towers ${A.toArray().map(Math.round)} / ${B.toArray().map(Math.round)}, ${high.length} points`);
      const mid = A.clone().add(B).multiplyScalar(0.5), d = B.clone().sub(A).setZ(0).normalize(), dir = new V(-d.y, d.x, 0);
      if (dir.x - dir.y > 0) dir.negate(); // inland
      spot.copy(mid);
      const go = (t: number, z: number, side = 0): Point => [t, mid.x + dir.x * 122 * (t - 1.05) + d.x * side, mid.y + dir.y * 122 * (t - 1.05) + d.y * side, z];
      const lead = [go(-2, 7), go(-0.4, 9), go(0.35, 34), go(1.05, 74), go(1.9, 135), go(4, 260)];
      cast = [await s.actor('spitfire', 'rep', new Path(lead, [[0.4, 0], [1, 82], [1.35, 86], [2.1, 10]], 0.45)), await s.actor('hurricane', 'rep', new Path([go(-2, 12, 4), go(-0.1, 14, 3), go(0.7, 40, 3), go(1.4, 88, 3), go(2.3, 150, 3), go(4, 260, 3)], [[0.7, 0], [1.35, -80], [1.7, -80], [2.4, 0]], 0.45))];
    },
    play(s, t) { follow(s, cast[0], t, 25, 4, 3.5, 40, key([[0, 46], [1.1, 62]], t), 0.14 + 0.25 * Math.exp(-(((t - 1.15) / 0.2) ** 2)), 0.04); },
  },
  // ---------- 1938, in black and white ----------
  // The works of Vilanova were bombed on 4 February 1938, by Heinkel 59s from Mallorca; fighters that defend them are the game's idea.
  raid: {
    before: 0.5,
    set(s) { old(s); aim(s, at.set(420, -760, 520), to.set(-40, 60, 60), 60, 0); },
    async cast(s) {
      s.works();
      cast = [];
      const v = 62;
      for (const [x, y, z] of [[0, 0, 0], [-26, 25, 4], [-28, -25, 3], [-58, 50, 8], [-60, -48, 7]]) cast.push(await s.actor('he59', 'nat', new Path([-2, 5].map((t): Point => { const f = v * t + x - 700; return [t, 0.5 * f - 0.866 * y + 20, 0.866 * f + 0.5 * y + 40, 430 + z]; }).map(([t, a, b, z]): Point => [t, -a, b, z]))));
    },
    play(s, t, _dt, k) {
      // Behind them and a little lower: they against the sky, the town underneath.
      const p = cast[0].path.where(t);
      aim(s, at.set(p.x + 0.5 * 104 + 30 - 18 * k, p.y - 0.866 * 104 + 12, p.z - 9 - 3 * k), to.set(p.x - 0.5 * 150, p.y + 0.866 * 150, p.z - 26), 50, t, 0.05);
    },
  },
  roofs: {
    before: 7,
    set(s) { old(s); aim(s, at.set(700, 330, 120), to.set(0, 60, 40), 60, 0); },
    async cast(s) {
      s.works();
      for (const [i, a] of s.assets.entries()) if (i !== 1) a.object.userData.stand(false);
      // Low over the roofs, towards the smoke of the works, and up over it.
      const way: [number, number, number][] = [[-2.8, 760, 330], [-1.8, 650, 292], [-0.8, 540, 250], [0.2, 432, 205], [1.2, 325, 165], [2.2, 215, 135], [3.2, 105, 118], [4.2, -5, 105]];
      const lead = hug(s, way, 15, 9), mate = hug(s, way.map(([t, x, y]) => [t - 0.5, x + 5, y - 4] as [number, number, number]), 12, 9);
      cast = [await s.actor('i16', 'rep', new Path(lead, [[0.2, 0], [0.8, -24], [1.6, 28], [2.5, -10], [3.2, 12]], 0.6, 0.8)), await s.actor('cr32', 'nat', new Path(mate, [[0, 0], [0.6, 34], [1.3, -38], [2.1, 26], [2.9, -40]], 0.6, 0.8))];
    },
    play(s, t, dt) {
      const [me, foe] = cast;
      for (const [i, a] of s.assets.entries()) if (dt > 0 && i !== 1) s.effects.blaze(a.pos.clone().add(new V(0, 0, 8)), 9, 1, dt);
      if (dt > 0 && ((t > 0.3 && t < 1) || (t > 1.7 && t < 2.7))) {
        s.fire(me, dt, at.copy(foe.pos).addScaledVector(foe.vel, 0.09).add(to.set(1, -1, 1)), 0.014);
        if (t > 2 && Math.random() < dt * 40) strike(s, foe);
      }
      foe.smoke = key([[2.1, 0], [2.6, 0.8]], t);
      follow(s, me, t, 17, 3.5 - 2 * t, 3.6, 55, 50 + 2 * t, 0.16, 0.04 * Math.sin(t * 2));
      // And the film is no longer old.
      s.look.mono = 1 - key([[1.5, 0], [2.7, 1]], t);
    },
  },
  // ---------- Contact ----------
  contact: {
    before: 0.5,
    set(s) {
      s.open('pedraforca', 'dawn', 'sunny', 1150);
      sunrise(s, 84, 15);
      s.heaps = 0.6;
      battle(s);
    },
    async cast(s) {
      const me: Point[] = [[-1, 3310, 1530, 2430], [0, 3190, 1475, 2432], [1.2, 3046, 1409, 2436], [2, 2952, 1362, 2415], [3, 2850, 1270, 2330]];
      const mate = beside(me, -13, 17, -1, 0.04);
      cast = [await s.actor('spitfire', 'rep', new Path(me, [[1.15, 0], [1.95, 118], [2.6, 170]], 0.3)), await s.actor('hurricane', 'rep', new Path([...mate.slice(0, 3), [2, mate[2][1] - 76, mate[2][2] + 32, 2450], [3, mate[2][1] - 130, mate[2][2] + 150, 2500]], [[1.2, 0], [1.95, -105]], 0.3))];
      // Seven, out of the mountain, straight at them.
      const from = new Path(me).where(0), dir = new V(-1, -0.46, 0).normalize(), flat = new V(-dir.y, dir.x, 0);
      for (let i = 0; i < 7; i++) {
        const row = Math.ceil(i / 2), p = from.clone().addScaledVector(dir, 390 + row * 20).addScaledVector(flat, (i % 2 ? 1 : -1) * row * 19 + 9);
        p.z += 17 + row * 3;
        cast.push(await s.actor(i % 3 === 2 ? 'fw190' : 'bf109g', 'nat', new Path([[-1, p.x + dir.x * 112, p.y + dir.y * 112, p.z + 2], [1, p.x - dir.x * 112, p.y - dir.y * 112, p.z - 2]])));
      }
    },
    play(s, t, dt) {
      const [me] = cast, dir = new V(-1, -0.46, 0).normalize(), flat = new V(-dir.y, dir.x, 0);
      if (dt > 0 && t > 0.95 && t < 1.7) cast.slice(2, 6).forEach((e, i) => s.fire(e, dt, at.copy(me.pos).addScaledVector(me.vel, 0.3).add(to.set((i - 1.5) * 2, 5 * (i % 2 ? 1 : -1), 1.5 + i * 0.5)), 0.01));
      // Behind the pair; when they break, it goes straight on.
      const p = cast[0].path.where(Math.min(t, 1.15)).addScaledVector(dir, Math.max(0, t - 1.15) * 105);
      at.copy(p).addScaledVector(dir, -21).addScaledVector(flat, 5.5).add(new V(0, 0, 3.4 - 0.6 * t));
      aim(s, at, to.copy(p).addScaledVector(dir, 120).add(new V(0, 0, 11)), key([[0, 44], [1, 38], [1.5, 54]], t), t, 0.04 + 0.35 * key([[1, 0], [1.4, 1]], t));
    },
  },
  chase: {
    before: 1,
    set(s) {
      s.open('montserrat', 'dawn', 'sunny', 330);
      sunrise(s, 60, 24);
      s.heaps = 0.5;
      battle(s);
    },
    async cast(s) {
      const me: Point[] = [[-2, -60, 1510, 1155], [0, -245, 1230, 1120], [0.8, -330, 1105, 1112], [1.6, -400, 985, 1122], [3, -480, 720, 1160]];
      cast = [await s.actor('spitfire', 'rep', new Path(me, [[0, 0], [0.4, 38], [0.95, -46], [1.5, 14]], 0.32)), await s.actor('bf109g', 'nat', new Path(beside(me, 3, 2, 1, 0.27), [[0.3, 0], [0.8, 26], [1.3, -30]], 0.36))];
    },
    play(s, t, dt) {
      const [me, foe] = cast;
      if (dt > 0 && ((t > -0.3 && t < 0.42) || (t > 0.75 && t < 1.35))) s.fire(foe, dt, at.copy(me.pos).addScaledVector(me.vel, 0.09).add(to.set(2, -2.5, 2 - 2 * t)), 0.012);
      const dir = foe.vel.clone().normalize(), flat = new V(-dir.y, dir.x, 0).normalize();
      aim(s, at.copy(foe.pos).addScaledVector(dir, -17).addScaledVector(flat, 6 - 2 * t).add(to.set(0, 0, 5.4)), to.copy(me.pos).addScaledVector(dir, 20).add(new V(0, 0, 1.5)), 42, t, 0.12, 0.06 * noise(t * 0.4, 9));
    },
  },
  notch: {
    before: 0.8,
    set(s) {
      s.open('montserrat', 'dawn', 'sunny', 330);
      sunrise(s, 140, 24);
      s.heaps = 0.5;
      battle(s);
    },
    async cast(s) {
      // Between the two highest summits, from the north to the south.
      const me: Point[] = [[-1.6, -455, 660, 1160], [-0.6, -475, 500, 1138], [0, -487, 402, 1127], [0.45, -500, 330, 1126], [0.9, -512, 258, 1112], [1.5, -530, 150, 1075], [3, -560, -120, 980]];
      cast = [await s.actor('spitfire', 'rep', new Path(me, [[-0.5, 0], [0.1, 78], [0.75, 82], [1.4, -10]], 0.3, 0.3)), await s.actor('bf109g', 'nat', new Path(beside(me, 3, 6, 5, 0.36), [[0, 0], [0.7, 50], [1.3, 66], [1.9, 0]], 0.3, 0.3))];
      // From below, where the rocks leave both in sight.
      let best = -1;
      const seen: V3[] = [];
      for (let t = 0.1; t <= 1.45; t += 0.15) for (const a of cast) a.place(t, 0), seen.push(a.pos.clone());
      for (let x = -700; x <= -340; x += 12) for (let y = -160; y <= 260; y += 12) for (const up of [9, 20, 36]) {
        const p = new V(x, y, (s.surfaceAt(x, y) ?? 9999) + up);
        let score = 0;
        for (const q of seen) score += clear(s, p, q) ? 1 : 0;
        const mid = seen[8], d = p.distanceTo(mid), rise = (mid.z - p.z) / d;
        score -= Math.abs(d - 125) / 40 + Math.abs(rise - 0.22) * 6;
        if (score > best) [best, spot] = [score, p];
      }
      // The sun behind the camera's shoulder.
      const mid = seen[8];
      s.sunAt((Math.atan2(spot.x - mid.x, spot.y - mid.y) * 180) / Math.PI + 48, 24);
    },
    play(s, t, dt) {
      const [me, foe] = cast;
      if (dt > 0 && t > -0.2 && t < 1.2) s.fire(foe, dt, at.copy(me.pos).addScaledVector(me.vel, 0.12).add(to.set(1, 0, 3)), 0.02);
      aim(s, at.copy(spot), to.copy(me.pos).lerp(foe.pos, key([[0.7, 0], [1.4, 0.45]], t)), key([[0, 22], [1.2, 40]], t), t, 0.1 + 0.5 * Math.exp(-(((t - 1.35) / 0.18) ** 2)));
    },
  },
  burst: {
    before: 0.9,
    set(s) {
      s.open('montserrat', 'dawn', 'sunny', 330);
      sunrise(s, 128, 20);
      s.heaps = 0.5;
      battle(s);
    },
    async cast(s) {
      const foe: Point[] = [[-2, 520, 700, 1090], [0, 730, 540, 1075], [0.7, 806, 486, 1076], [1.5, 890, 420, 1068], [3, 1050, 300, 1040]];
      cast = [await s.actor('spitfire', 'rep', new Path(beside(foe, 1, 2, 4.5, 0.3), [[0, 0], [0.5, -12], [1.1, 14]], 0.45, 0.35)), await s.actor('bf109g', 'nat', new Path(foe, [[0, 0], [0.5, -34], [1.25, 26]], 0.6, 0.3))];
    },
    play(s, t, dt) {
      const [me, foe] = cast;
      // From just ahead of the hunted, looking back at both.
      if (dt > 0 && t > 0.1 && t < 1.1) {
        s.fire(me, dt, at.copy(foe.pos).addScaledVector(foe.vel, 0.07).add(to.set(1.5, 1.5, 0.8)), 0.014);
        if (t > 0.3 && Math.random() < dt * 34) strike(s, foe);
      }
      foe.smoke = key([[0.45, 0], [0.9, 0.8]], t);
      const dir = foe.vel.clone().normalize(), flat = new V(-dir.y, dir.x, 0).normalize();
      aim(s, at.copy(foe.pos).addScaledVector(dir, 15 - 2 * t).addScaledVector(flat, -6 + 1.5 * t).add(to.set(0, 0, -0.8)), to.copy(foe.pos).lerp(me.pos, 0.35).add(new V(0, 0, 0.6)), 46, t, 0.14);
    },
  },
  // Slowly, from beside the wing: the rounds walk along it, and it goes.
  hit: {
    before: 0.7,
    set(s) {
      s.open('montserrat', 'dawn', 'sunny', 330);
      sunrise(s, 200, 26);
      s.heaps = 0.4;
      battle(s);
    },
    async cast(s) {
      const foe: Point[] = [[-2, 1560, -2560, 1080], [0, 1380, -2400, 1075], [0.6, 1322, -2350, 1070], [1.4, 1250, -2290, 1040], [3, 1130, -2190, 900]];
      cast = [await s.actor('bf109g', 'nat', new Path(foe, [[-0.2, 30], [0.55, 36], [1.2, -80]], 0.4)), await s.actor('spitfire', 'rep', new Path(beside(foe, 3, -3, 7, 0.5), [[0, 0]], 0.4))];
      struck = 0;
    },
    play(s, t, dt) {
      const [foe, me] = cast;
      if (dt > 0) {
        if (t < 0.55) s.fire(me, dt, foe.spot(0.3, -3.4 + 3 * t, 0.2), 0.012);
        // Rounds along the right wing, from the tip inwards.
        while (struck < RIPS.length && t >= RIPS[struck][0]) {
          const [, x, y] = RIPS[struck++], p = foe.spot(x, y, 0.35);
          strike(s, foe, x, y, 0.62);
          for (let i = 0; i < 7; i++) s.effects.puff(p, foe.vel.clone().multiplyScalar(0.86), { size: 0.05 + Math.random() * 0.09, life: 0.5, color: [0.3, 0.31, 0.32], alpha: 1, drag: 0.5, rise: -4 }, 0.08, 5);
          s.effects.puff(p, foe.vel.clone().multiplyScalar(0.93), { size: 0.12, grow: 1.6, life: 0.3, color: [0.55, 0.55, 0.55], alpha: 0.3, drag: 1 }, 0.05, 1);
        }
        if (t >= 0.66 && !foe.holder.userData.lost) { foe.holder.userData.lost = true; burst(s, foe, 1); }
      }
      foe.smoke = key([[0.5, 0], [0.7, 1]], t);
      foe.burning = t > 0.62;
      const dir = foe.vel.clone().normalize(), flat = new V(-dir.y, dir.x, 0).normalize(), far = key([[0, 1], [0.6, 1.05], [1, 2.1]], t);
      aim(s, at.copy(foe.pos).addScaledVector(dir, (3.4 - 2.2 * t) * far).addScaledVector(flat, -7.6 * far).add(to.set(0, 0, 3.4 * far)), foe.spot(-0.2, key([[0, -2.4], [0.7, -1.4]], t), 0), 44, t, 0.05 + 0.6 * Math.exp(-(((t - 0.7) / 0.08) ** 2)));
    },
  },
  // Along the Passeig de Colom, over its traffic, towards the column of Columbus.
  road: {
    before: 1.6,
    set(s) {
      s.open('barcelona', 'day', 'sunny', 1500);
      gold(s, 128, 34);
      s.heaps = 0.35;
      battle(s);
      Object.assign(s.look, { exposure: 1.06, contrast: 1.2 });
      aim(s, at.set(-1100, 380, 40), to.set(-1357, -9, 20), 60, 0);
    },
    async cast(s) {
      await s.roads();
      const dir = new V(-0.528, -0.849, 0), flat = new V(0.849, -0.528, 0);
      s.rush(s.traffic.roadsNear(-1170, 270, 260).filter((r) => r.kind >= 2), 2.5);
      const go = (late: number, side: number, up: number) => curve(-2, 4, (t) => { const f = 215 + 118 * (t + late), w = side + 3 * Math.sin((t + late) * 2.4), x = -1015 + dir.x * f + flat.x * w, y = 517 + dir.y * f + flat.y * w; return [x, y, (s.terrain.heightAt(x, y) ?? 4) + up + key([[1.6, 0], [2.6, 16]], t + late)]; }, 0.3);
      cast = [await s.actor('p51', 'rep', new Path(go(0, -1, 15), [[0, 0]], 0.6, 0.8)), await s.actor('fw190', 'nat', new Path(go(0.38, 1, 12.5), [[0, 0]], 0.6, 0.8))];
    },
    play(s, t, dt) {
      const [me, foe] = cast;
      if (dt > 0 && ((t > 0.2 && t < 0.8) || (t > 1.15 && t < 1.8))) {
        s.fire(me, dt, at.copy(foe.pos).addScaledVector(foe.vel, 0.09).add(to.set(1.2, -1, 1.6)), 0.012);
        if (Math.random() < dt * 34) strike(s, foe);
      }
      foe.smoke = key([[1.2, 0], [1.6, 0.6]], t);
      follow(s, me, t, 18, 5 - 2 * t, 4, 50, 52 + 3 * t, 0.16, 0.04 * Math.sin(t * 2.4));
    },
  },
  // Fog over the city: only its highest towers are left, and somewhere to hide.
  fog: {
    before: 0.6,
    set(s) {
      s.open('barcelona', 'dawn', 'fog', 1900);
      sunrise(s, 96, 13);
      Object.assign(s.weather.now, { light: 1, mist: 3.2 });
      s.mist.top = 92;
      s.heaps = 0.05;
      s.look.exposure = 1.0;
      aim(s, at.set(1100, 1500, 260), to.set(-1500, 3000, 60), 60, 0);
    },
    async cast(s) {
      const [x, y] = s.at('sagrada'), dir = new V(-0.86, 0.5, 0).normalize(), flat = new V(-dir.y, dir.x, 0), go = (t: number, side: number, z: number): Point => { const f = -430 + 118 * t; return [t, x + dir.x * f + flat.x * side, y + dir.y * f + flat.y * side, z]; };
      cast = [await s.actor('spitfire', 'rep', new Path([go(-2, -52, 178), go(0, -50, 158), go(1, -50, 140), go(2, -54, 132), go(4, -70, 160)], [[0.8, 0], [1.6, -18]], 0.45)),
        await s.actor('bf109g', 'nat', new Path([go(-2, -50, 190), go(0, -48, 172), go(0.9, -47, 148), go(1.6, -48, 106), go(2.15, -50, 64), go(4, -60, 58)].map(([t, a, b, c]): Point => [t - 0.5, a, b, c]), [[0, 0], [0.7, 24], [1.3, -10]], 0.45))];
      worn(s, cast[1], 10);
    },
    play(s, t, dt) {
      const [me, foe] = cast;
      if (dt > 0 && t > 0.15 && t < 0.75) s.fire(me, dt, at.copy(foe.pos).addScaledVector(foe.vel, 0.09).add(to.set(1.5, -1.5, 2)), 0.014);
      foe.smoke = 0.35;
      follow(s, me, t, 20, 6 - 2 * t, 5, 60, 50 + 2 * t, 0.1, 0.03);
    },
  },
  crossing: {
    before: 1.2,
    set(s) {
      s.open('barcelona', 'day', 'sunny', 1100);
      s.weather.now.horizon.set('#e6cdb4');
      s.weather.now.beam.set('#ffd9ae');
      s.sunAt(238, 20);
      s.heaps = 0.5;
      s.look = { ...LOOK, exposure: 1.1 };
      battle(s);
    },
    async cast(s) {
      const mid = new V(-560, 160, 330), out = new V(-0.72, 0.69, 0);
      const go = (side: number, up: number, sign: number, v: number, late: number): Path => {
        const p = mid.clone().add(new V(out.y * side, -out.x * side, up));
        return new Path([-2, 0.5, 1, 3].map((t): Point => [t, p.x + out.x * sign * v * (t - 0.5 - late), p.y + out.y * sign * v * (t - 0.5 - late), p.z + (t > 0.5 ? (t - 0.5) * 22 * -sign : 0)]), sign > 0 ? [[0.4, -30], [1, 40]] : [[0.3, 25], [1, -70]], 0.3);
      };
      cast = [await s.actor('p47', 'rep', go(-7, 0, 1, 128, 0)), await s.actor('fw190', 'nat', go(8, 3, -1, 126, 0.02)), await s.actor('bf110', 'nat', go(26, 20, -1, 112, 0.2)), await s.actor('hurricane', 'rep', go(-24, 12, 1, 112, 0.3))];
      cast[2].smoke = 0.8;
      cast[2].burning = true;
    },
    play(s, t, dt) {
      const [me, foe] = cast;
      if (dt > 0 && t < 0.42) {
        s.fire(me, dt, at.copy(foe.pos).add(to.set(1, 1, 3)), 0.02);
        s.fire(foe, dt, at.copy(me.pos).add(to.set(-1, -1, 3)), 0.02);
      }
      if (dt > 0 && Math.random() < dt * 9) s.effects.flak(new V(-900 + Math.random() * 500, 350 + Math.random() * 600, 330 + Math.random() * 160));
      aim(s, at.set(-537, 124, 330).add(to.set(4 * t, -4 * t, 0)), to.set(-900, 500, 346), 60, t, 0.08 + 0.7 * Math.exp(-(((t - 0.5) / 0.09) ** 2)), 0.05);
    },
  },
  scissors: {
    before: 1.2,
    set(s) {
      s.open('pedraforca', 'day', 'storm', 1500);
      Object.assign(s.weather.now, { fog: 1.9e-4, light: 0.2 });
      s.sunAt(118, 24);
      s.heaps = 0.5;
      s.look = { ...LOOK, exposure: 1.25 };
      battle(s);
    },
    async cast(s) {
      struck = 0;
      // Round each other, each waiting for the other to come out in front.
      const dir = new V(-0.94, 0.12, -0.04).normalize(), flat = new V(-dir.y, dir.x, 0).normalize(), base = new V(2300, -480, 2190);
      const twist = (phase: number, late: number) => curve(-2, 4, (t) => { const u = t * 2.5 + phase, p = base.clone().addScaledVector(dir, 100 * (t - late)).addScaledVector(flat, Math.cos(u) * 13); return [p.x, p.y, p.z + Math.sin(u) * 13]; });
      cast = [await s.actor('yak3', 'rep', new Path(twist(0.6, 0.05), [[0, 0]], 0.2, 1, true)), await s.actor('bf109g', 'nat', new Path(twist(0.6 + Math.PI, 0), [[0, 0]], 0.2, 1, true))];
    },
    play(s, t, dt, k) {
      const [me, foe] = cast, dir = new V(-0.94, 0.12, -0.04).normalize(), mid = new V(2300, -480, 2190).addScaledVector(dir, 100 * t);
      // Lightning behind them, twice.
      for (const [n, when, y] of [[0, 0.55, 500], [1, 1.7, -900]]) if (dt > 0 && t >= when && struck === n) { struck++; s.weather.strike(s.camera.position, to.set(300, y, 2100)); }
      if (dt > 0 && ((t > 0.35 && t < 0.75) || (t > 1.35 && t < 1.8))) s.fire(t < 1 ? foe : me, dt, undefined, 0.012);
      aim(s, at.copy(mid).addScaledVector(dir, -44 + 8 * k).add(to.set(4, -13 + 10 * k, 5 + 3 * k)), to.copy(mid).addScaledVector(dir, 20), 36, t, 0.12, 0.16 * Math.sin(t * 1.6));
    },
  },
  avenue: {
    before: 0.9,
    set(s) {
      s.open('barcelona', 'dusk', 'rain', 900);
      s.weather.now.fog = 3e-4;
      s.heaps = 0.4;
      battle(s);
      Object.assign(s.look, { exposure: 1.75, contrast: 1.16 });
      aim(s, at.set(-1950, -100, 60), to.set(-2400, -100, 20), 60, 0);
    },
    async cast(s) {
      await s.roads();
      const v = 118, street = (late: number, side: number, up: number) => curve(-2, 7.6, (t) => { const x = -1980 - v * t, y = middle(x), w = 4.5 * Math.sin((t + late) * 2.3); return [x, y + side + w, (s.terrain.heightAt(x, y) ?? 10) + up + key([[0.7, 0], [1.9, 9], [3.4, 11], [6, 16]], t) + 2 * Math.sin((t + late) * 1.7)]; }, 0.4);
      cast = [await s.actor('hurricane', 'rep', new Path(street(0.4, 1, 14), [[0, 0]], 0.6, 0.8)), await s.actor('bf109g', 'nat', new Path(street(0, 0, 12).map(([t, x, a, z]): Point => [t - 0.42, x, a, z]), [[0, 0]], 0.6, 0.8))];
    },
    play(s, t, dt) {
      const [me, foe] = cast;
      if (dt > 0 && AVENUE_GUNS.some(([a, z]) => t > a && t < z)) {
        s.fire(me, dt, at.copy(foe.pos).addScaledVector(foe.vel, 0.09).add(to.set(1.6, -1.2, 1.2)), 0.012);
        if (((t > 1.2 && t < 2) || t > 3.4) && Math.random() < dt * 40) strike(s, foe);
      }
      foe.smoke = key([[1.3, 0], [1.7, 0.5], [4.6, 0.6], [5, 1]], t);
      foe.burning = t > 4.9;
      const second = t - AVENUE_TURN;
      if (second < 0) follow(s, me, t, 19, 4 - 1.6 * t, 4.6, 60, 52 + 3 * t, 0.18, 0.04 * Math.sin(t * 2));
      else {
        // Ahead of both and looking back: the hunted one fills the street, and the guns flash behind it.
        const lead = foe.path.where(t + 0.17 - 0.012 * second);
        at.set(lead.x, middle(lead.x) + 3 - second, lead.z - 2.5 + 0.8 * second);
        at.z = Math.max(at.z, (s.surfaceAt(at.x, at.y) ?? -1e9) + 3);
        aim(s, at, to.copy(foe.pos).lerp(me.pos, 0.3).add(new V(0, 0, 1)), 54 - 2 * second, t, 0.16, -0.05 * Math.sin(second * 1.7));
      }
    },
  },
  // Hunted, and one cloud to hide in.
  hide: {
    before: 1,
    set(s) {
      s.open('barcelona', 'day', 'low', 330);
      s.sunAt(152, 34);
      Object.assign(s.weather.now, { light: 0.85, fog: 6e-5, cover: 0.35, sun: 0.8 });
      s.weather.now.cloud.set('#c4ccd4');
      s.heaps = 0.5;
      s.look = { ...LOOK, exposure: 1.05 };
      battle(s);
      aim(s, at.set(900, 300, 380), to.set(-700, 1500, 380), 60, 0);
    },
    async cast(s) {
      // A cloud with clear air before it.
      s.warm(0);
      const best = { score: -1e9, p: new V() }, dir = new V(-0.8, 0.6, 0.1).normalize(), q = new V();
      for (let x = -900; x <= 1500; x += 50) for (let y = -900; y <= 1500; y += 50) for (const z of [480, 540, 600, 660, 720, 780]) {
        const p = new V(x, y, z);
        let score = 0;
        for (const m of [25, 60, 100, 140]) score += Math.min(0.7, s.clouds.at(q.copy(p).addScaledVector(dir, m)));
        for (const m of [-15, -50, -90, -130, -180, -230]) score -= 1.6 * s.clouds.at(q.copy(p).addScaledVector(dir, m));
        if (score > best.score) Object.assign(best, { score, p });
      }
      spot.copy(best.p);
      console.warn(`cloud ${best.score.toFixed(1)} at ${best.p.toArray().map(Math.round)}`);
      const flat = new V(-dir.y, dir.x, 0).normalize(), go = (late: number, side: number, up: number) => curve(-2, 4, (t) => { const w = side + 5 * Math.sin((t + late) * 2.2), p = spot.clone().addScaledVector(dir, 125 * (t - 1.35)).addScaledVector(flat, w); return [p.x, p.y, p.z + up - 10 + 62 * Math.max(0, t - 0.4) ** 1.5]; }, 0.25).map(([t, x, y, z]): Point => [t + late, x, y, z]);
      cast = [await s.actor('p51', 'rep', new Path(go(0, 0, 0), [[0, 0]], 0.6, 0.8)), await s.actor('fw190', 'nat', new Path(go(0.32, 2, 4), [[0, 0]], 0.6, 0.8))];
      worn(s, cast[0], 26);
    },
    play(s, t, dt) {
      const [me, foe] = cast;
      if (dt > 0 && ((t > -0.2 && t < 0.6) || (t > 0.95 && t < 1.7))) s.fire(foe, dt, at.copy(me.pos).addScaledVector(me.vel, 0.09).add(to.set(1.4, 1.6, 1.6)), 0.014);
      me.smoke = 0.3;
      // It is gone into the white.
      if (dt > 0 && t > 1.2) for (let i = 0; i < 3; i++) {
        const w = 0.8 + Math.random() * 0.12;
        s.effects.puff(me.spot(-3 - Math.random() * 6, (Math.random() - 0.5) * 12, (Math.random() - 0.5) * 5), me.vel.clone().multiplyScalar(0.9), { size: 5 + Math.random() * 3, grow: 9, life: 0.7, color: [w, w * 0.97, w * 0.9], alpha: Math.min(0.55, (t - 1.2) * 1.3), drag: 0.3 }, 1, 2);
      }
      follow(s, me, t, 17 + 3 * t + 30 * Math.max(0, t - 1.1) ** 2, 5 - 1.5 * t, 5, 40, 46 + 3 * t, 0.14, 0.04 * Math.sin(t * 2.2));
    },
  },
  // A torpedo let go just over the water, and the destroyer that it was meant for. It runs faster than a real one: there are 3 seconds.
  torpedo: {
    before: 0.9,
    set(s) {
      s.open('barcelona', 'day', 'sunny', 1500);
      gold(s, 250, 15);
      s.heaps = 0.5;
      s.spray = 0.12;
      battle(s);
      thing = new Ship('destroyer', 1);
      thing.position.set(1575, -1262, 0);
      thing.rotation.z = Math.PI / 2;
      s.scene.add(thing, (eel = torpedo()));
    },
    async cast(s) {
      const x = (t: number) => 1396 + 95 * (t - 0.1), go = (t: number, z: number, y = -1256): Point => [t, x(t), y, z];
      cast = [await s.actor('p51', 'rep', new Path([go(-2, 9), go(-0.5, 7.5), go(0.6, 7), go(1.1, 11), go(1.55, 23), go(2, 41, -1258), go(3.2, 88, -1275)], [[1.7, 0], [2.6, 50]], 0.3))];
      spot.set(0, 0, 0);
    },
    play(s, t, dt) {
      const me = cast[0], ship = thing as Ship, drop = 0.1, wet = 1, hit = 2.1, from = me.path.where(drop), side = ship.position.x - 4.5;
      ship.position.y = -1262 + 9 * t;
      s.sea.wake(0, ship.position.x, ship.position.y, 0, 1, 98, 9);
      ship.updateMatrixWorld();
      // Under the belly, through the air, then just below the surface.
      const splash = from.x + 95 * (wet - drop), k = (t - wet) / (hit - wet);
      eel.visible = t < hit;
      if (t < drop) eel.position.copy(me.spot(0.2, 0, -1.25));
      else if (t < wet) eel.position.set(from.x + 95 * (t - drop), from.y, (from.z - 1.25) * (1 - ((t - drop) / (wet - drop)) ** 2));
      else eel.position.set(splash + (side - splash) * k, from.y, -0.4);
      eel.rotation.set(0, t > drop && t < wet ? 0.14 * (t - drop) : 0, 0);
      if (dt > 0) {
        ship.follow(ship.worldToLocal(at.copy(me.pos)), dt);
        s.effects.puff(ship.localToWorld(to.set(4, 0, 15)).clone(), new V(3, -4, 3), { size: 2.2, grow: 5, life: 3.5, color: [0.07, 0.065, 0.06], to: [0.3, 0.28, 0.26], alpha: 0.4, drag: 0.5, rise: 1 }, 1, 1);
        if (t < hit && Math.random() < dt * 14) s.effects.puff(ship.localToWorld(ship.muzzle(Math.floor(Math.random() * ship.mounts.length), new V())), new V(-14, 0, 6), { size: 2.6, grow: 14, life: 0.14, color: [3, 1.7, 0.6], to: [0.8, 0.3, 0.1], alpha: 1 }, 0.4, 2);
        if (t < hit && Math.random() < dt * 7) s.effects.flak(me.pos.clone().add(new V(20 + Math.random() * 60, (Math.random() - 0.5) * 90, 10 + Math.random() * 30)));
        if (t - dt < wet && t >= wet) s.sea.splash(eel.position.clone().setZ(0), 4);
        if (t >= wet && t < hit) for (let i = 0; i < 4; i++) s.effects.puff(eel.position.clone().add(new V(-Math.random() * 80 * dt, 0, 0.7)), null, { size: 0.9, grow: 1, life: 4.5, color: [0.86, 0.93, 0.95], alpha: 0.4, drag: 2 }, 0.4, 0.2);
        if (t - dt < hit && t >= hit) {
          const p = new V(side - 1, from.y, 1);
          s.effects.explosion(p.clone().setZ(4), 17, false);
          s.sea.splash(p.clone().setZ(0), 34);
          ship.char(0.5);
          // A column of water, higher than the masts.
          for (let i = 0; i < 150; i++) {
            const up = Math.random();
            s.effects.puff(p, new V((Math.random() - 0.5) * 12 - 3, (Math.random() - 0.5) * (22 - 12 * up), 8 + 44 * up), { size: 1.6 + Math.random() * 2.6, grow: 5, life: 1.4 + Math.random(), color: [0.8, 0.84, 0.86], to: [0.6, 0.66, 0.7], alpha: 0.6, drag: 0.7, rise: -12 }, 1.5, 3);
          }
        }
      }
      aim(s, at.set(1371 + 31 * t, -1264 + 1.5 * t, 2.7 + 0.5 * t), to.set(1575, -1257, key([[0, 9], [1.2, 13], [2.2, 24], [3, 27]], t)), key([[0, 46], [3, 40]], t), t, 0.08 + 0.9 * Math.exp(-(((t - hit - 0.08) / 0.18) ** 2)));
    },
  },
  // ---------- The bombers ----------
  bombers: {
    before: 0.5,
    set(s) {
      s.open('barcelona', 'day', 'sunny', 1250);
      gold(s, 246, 13);
      s.heaps = 0.72;
      battle(s);
      s.look.exposure = 1.0;
    },
    async cast(s) {
      cast = [];
      const v = 70, spots = [[0, 0, 0], [-24, 24, 3], [-24, -24, 2], [-50, 47, 6], [-50, -48, 5], [-54, 0, 9], [-84, 26, 13], [-84, -26, 12]];
      for (const [x, y, z] of spots) cast.push(await s.actor('he111', 'nat', new Path([-2, 4].map((t): Point => [t, 700 - 0.72 * (v * t + x) - 0.69 * y, -760 + 0.69 * (v * t + x) - 0.72 * y, 1010 + z]))));
      for (const [x, y, z] of [[-30, 58, 34], [-44, 70, 36], [-34, -62, 31]]) cast.push(await s.actor('bf109g', 'nat', new Path([-2, 4].map((t): Point => [t, 700 - 0.72 * (v * 1.15 * t + x) - 0.69 * y, -760 + 0.69 * (v * 1.15 * t + x) - 0.72 * y, 1010 + z]))));
    },
    play(s, t, _dt, k) {
      // Under them and ahead: they fill the sky.
      const p = cast[0].path.where(t);
      aim(s, at.copy(p).add(to.set(-0.72 * (47 - 17 * k) + 9, 0.69 * (47 - 17 * k) + 7, -13 + 3 * k)), to.copy(p).add(new V(10, -10, 3)), 50 - 4 * k, t, 0.04);
    },
  },
  attack: {
    before: 0.7,
    set(s) {
      s.open('barcelona', 'day', 'sunny', 700);
      gold(s, 232, 22);
      s.heaps = 0.5;
      battle(s);
      s.look.exposure = 1.3;
    },
    async cast(s) {
      const v = 70, X = (f: number, side: number): [number, number] => [500 - 0.72 * f - 0.69 * side, -560 + 0.69 * f - 0.72 * side];
      cast = [];
      // Down from behind, through the middle of them and out below.
      const dive = [[-2, -420, 6, 1330], [0, -128, 4, 1118], [1, 24, 1, 1036], [1.45, 96, -3, 1002], [2, 180, -8, 985], [4, 480, -30, 1080]].map(([t, f, side, z]): Point => [t, ...X(f, side), z]);
      cast.push(await s.actor('spitfire', 'rep', new Path(dive, [[0.7, 0], [1.3, 95], [1.9, 170]], 0.45)));
      for (const [f, side, z] of [[24, -17, 0], [2, 14, 3], [-20, -36, 5], [-24, 38, 7], [48, 6, -4]]) cast.push(await s.actor('he111', 'nat', new Path([-2, 4].map((t): Point => [t, ...X(f + v * t, side), 1010 + z]))));
    },
    play(s, t, dt) {
      const [me, ...them] = cast, prey = them[1];
      if (dt > 0) {
        if (t < 0.95) s.fire(me, dt, prey.spot(1, 3, 0.4), 0.012);
        if (t > 0.25 && t < 0.95 && Math.random() < dt * 40) strike(s, prey);
        // Their gunners answer.
        for (const b of them) if (t < 1.2 && Math.random() < dt * 11) {
          const from = b.spot(-1.5, 0, 1.6), d = me.pos.clone().addScaledVector(me.vel, 0.12).sub(from).normalize();
          d.x += (Math.random() - 0.5) * 0.07; d.y += (Math.random() - 0.5) * 0.07; d.z += (Math.random() - 0.5) * 0.07;
          s.bullet(from, d.multiplyScalar(620).add(b.vel), 1, 'nat');
        }
      }
      prey.smoke = key([[0.45, 0], [0.9, 1]], t);
      prey.burning = t > 0.6;
      follow(s, me, t, 21, 4.5, 4, 46, key([[0, 46], [1.1, 58], [2, 62]], t), 0.16 + 0.3 * Math.exp(-(((t - 1.1) / 0.2) ** 2)), 0.05);
    },
  },
  melee: {
    before: 1.6,
    set(s) {
      s.open('montserrat', 'dusk', 'sunny', 330);
      s.sunAt(296, 9);
      s.look = { ...LOOK, exposure: 1.35 };
      s.heaps = 0.55;
      battle(s);
    },
    async cast(s) {
      // Pairs that chase each other round and round, near and far.
      const mid = new V(1500, -1750, 1330), pairs: [PlaneId, PlaneId, x: number, y: number, z: number, r: number, w: number, a: number][] = [
        ['spitfire', 'bf109g', 25, -8, 0, 52, 1.6, 3.6], ['p47', 'fw190', -35, 45, 20, 60, -1.45, 5.4], ['bf109g', 'hurricane', -45, -35, -14, 58, 1.45, 0.4], ['p38', 'bf110', -110, 10, 30, 80, 1.1, 2.2], ['fw190', 'yak3', -130, 90, 4, 70, -1.3, 1], ['i16', 'bf109', -120, -75, 14, 60, 1.3, 4.4]];
      cast = [];
      for (const [hunter, hunted, x, y, z, r, w, a] of pairs) for (const [i, id] of [hunted, hunter].entries()) {
        const red = (['bf109g', 'fw190', 'bf110', 'bf109'] as PlaneId[]).includes(id);
        cast.push(await s.actor(id, red ? 'nat' : 'rep', new Path(curve(-3, 4, (t) => { const u = a + w * (t - i * 0.42); return [mid.x + x + Math.cos(u) * r, mid.y + y + Math.sin(u) * r, mid.z + z + 14 * Math.sin(u * 1.3 + a)]; }, 0.2), [[0, 0]], 0.35)));
      }
      cast[2].smoke = 0.9; cast[2].burning = true;
      cast[6].smoke = 0.7;
    },
    play(s, t, dt, k) {
      if (dt > 0) for (let i = 0; i < cast.length; i += 2) if (Math.sin(t * 4.3 + i * 1.9) > -0.1) s.fire(cast[i + 1], dt, at.copy(cast[i].pos).addScaledVector(cast[i].vel, 0.1), 0.02);
      if (dt > 0 && t > 1.05 && !cast[8].holder.userData.lost) { cast[8].holder.userData.lost = true; burst(s, cast[8], 1.3); cast[8].smoke = 1; cast[8].burning = true; }
      aim(s, at.set(1625 - 26 * k, -1800 + 22 * k, 1322 + 8 * k), to.set(1400, -1725 + 30 * k, 1342), 50, t, 0.1, -0.07 + 0.14 * k);
    },
  },
  bomberdown: {
    before: 0.9,
    set(s) {
      s.open('barcelona', 'day', 'sunny', 1100);
      gold(s, 236, 17);
      s.heaps = 0.55;
      battle(s);
    },
    async cast(s) {
      struck = 0;
      const v = 72, go = (t: number, f: number, side: number, z: number): Point => [t, 900 - 0.72 * f - 0.69 * side, -900 + 0.69 * f - 0.72 * side, z];
      cast = [await s.actor('he111', 'nat', new Path([go(-2, -2 * v, 0, 742), go(0, 0, 0, 736), go(0.6, 0.6 * v, 0, 728), go(1.5, 1.5 * v, -4, 688), go(3, 2.9 * v, -14, 580)], [[0.35, 0], [1.6, -58]], 0.5)),
        await s.actor('spitfire', 'rep', new Path([go(-2, -300, 34, 800), go(0, -58, 17, 760), go(0.7, 28, 11, 750), go(1.5, 128, -4, 757), go(3, 310, -60, 800)], [[0.5, 0], [1.1, -64], [1.6, -80]], 0.4))];
      worn(s, cast[0], 26);
    },
    play(s, t, dt) {
      const [foe, me] = cast;
      foe.smoke = 1;
      foe.burning = true;
      if (dt > 0 && t < 0.35) s.fire(me, dt, foe.spot(0.5, -3, 0.3), 0.012);
      if (dt > 0 && t >= 0.4 && !foe.holder.userData.lost) { foe.holder.userData.lost = true; burst(s, foe, 2); }
      const p = foe.path.where(t);
      aim(s, at.set(p.x - 0.72 * (52 - 9 * t) - 16, p.y + 0.69 * (52 - 9 * t) - 14, 738 + 3 * t), to.copy(p).lerp(me.pos, 0.3), 42, t, 0.1 + 0.7 * Math.exp(-(((t - 0.45) / 0.15) ** 2)));
    },
  },
  // ---------- After the storm ----------
  // Rain and sun at once, over the cliffs: those who are left fly home together.
  rainbow: {
    before: 0.8,
    set(s) {
      s.open('costabrava', 'day', 'showers', 1500);
      s.sunAt(238, 15);
      s.weather.now.beam.set('#ffd9ae');
      s.heaps = 0.42;
      s.look = { ...LOOK, exposure: 1.32, contrast: 1.14, saturation: 1.2 };
      aim(s, at.set(-900, -1500, 420), to.set(600, 0, 500), 60, 0);
    },
    async cast(s) {
      const lead: Point[] = [[-2, -1100, -1880, 402], [0, -940, -1720, 410], [2, -780, -1560, 420], [4, -620, -1400, 432]];
      cast = [await s.actor('spitfire', 'rep', new Path(lead, [[0, 0]], 0.5)), await s.actor('hurricane', 'rep', new Path(beside(lead, 4, 15, 2.5, 0.05), [[0, 0]], 0.5)), await s.actor('p51', 'rep', new Path(beside(lead, 24, -9, -1.5, 0.08), [[0, 0]], 0.5))];
      for (const a of cast) worn(s, a, 9);
    },
    play(s, t, _dt, k) {
      const p = cast[0].path.where(t);
      aim(s, at.copy(p).add(to.set(-19 + 3 * k, -21 - 2 * k, 2.6 + 1.5 * k)), to.copy(p).add(new V(150, 150, 34)), 62, t, 0.04, 0.03);
    },
  },
  // ---------- The scale ----------
  aircraft: {
    before: 0.5,
    set(s) {
      s.open('montserrat', 'dawn', 'sunny', 330);
      sunrise(s, 118, 15);
      s.heaps = 0.6;
      stand((thing = monument([[String(FACTS.aircraft), 0.62], [ENGLISH ? 'HISTORIC AIRCRAFT' : 'AVIONS HISTÒRICS', 0.98]], 2350, '#fff0d2')), new V(-900, 1500, 2080), Math.atan2(-3700, 1500));
      s.scene.add(thing);
    },
    async cast(s) {
      const p = new V(160, -1524, 1231), ids = ['spitfire', 'p38', 'me262', 'f4u', 'i16'] as const;
      cast = [];
      for (const [i, id] of ids.entries()) cast.push(await s.actor(id, 'rep', line(p.clone().add(new V([0, -18, -14, -36, -34][i], [0, 24, -26, 44, 2][i], [0, 5, -3, 9, 12][i])), 12, 4, 125)));
    },
    play(s, t, _dt, k) {
      aim(s, at.set(230, -1590 - 0 * k, 1236), to.set(-320 + 40 * k, -150, 1400), 48 - 2 * k, t, 0.05);
    },
  },
  places: {
    before: 0.5,
    set(s) {
      s.open('barcelona', 'night', 'sunny', 2300);
      s.heaps = 0.3;
      s.look = { ...LOOK, exposure: 1.8, bloom: 0.45 };
      stand((thing = monument([[String(FACTS.places), 0.3], [ENGLISH ? 'BATTLEGROUNDS' : 'ESCENARIS', 0.8]], 5000, '#fff0d2', 1.6)), new V(-4100, 3900, 1620), Math.atan2(-1, 1.02));
      s.scene.add(thing);
    },
    async cast(s) {
      const p = new V(262, -226, 187);
      cast = [await s.actor('fw190', 'rep', line(p, 148, 3, 150)), await s.actor('yak3', 'rep', line(p.clone().add(new V(-22, -14, -2)), 147, 3, 150))];
    },
    play(s, t, _dt, k) {
      aim(s, at.set(260 - 14 * k, -240 + 14 * k, 182), to.set(-1900, 1770, 500), 50, t, 0.05);
    },
  },
  flyby: {
    before: 0.3,
    set(s) {
      s.open('pedraforca', 'dawn', 'sunny', 1250);
      sunrise(s, 100, 14);
      s.heaps = 0.55;
      battle(s);
    },
    async cast(s) {
      const eye = new V(2300, -200, 2230);
      spot.copy(eye);
      cast = [await s.actor('spitfire', 'rep', new Path([[-1, 2300 - 262, -224, 2212], [0.72, 2300 - 1, -200.4, 2230.9], [2, 2300 + 210, -181, 2248]], [[0, 24], [0.6, 0]], 0.2))];
    },
    play(s, t, dt) {
      if (dt > 0 && t < 0.42) s.fire(cast[0], dt, at.copy(spot).add(to.set(8, 0, 5.5)), 0.012);
      aim(s, at.copy(spot), to.set(0, -190, 2150).lerp(cast[0].pos, key([[0.1, 0.1], [0.5, 0.75]], t)), 40, t, 0.05 + 1.1 * key([[0.4, 0], [0.74, 0.6]], t));
    },
  },
  // ---------- The title ----------
  title: {
    before: 0.5,
    set(s) {
      s.open('pedraforca', 'dawn', 'sunny', 1150);
      sunrise(s, 100, 9);
      s.heaps = 0.62;
      stand((thing = titleSign(4300)), new V(-900, -140, 2850), -0.13);
      s.scene.add(thing);
    },
    async cast(s) {
      const lead: Point[] = [[-1, 4365, -842, 2126], [0, 4255, -812, 2139], [1.2, 4125, -786, 2166], [2.4, 3995, -762, 2205], [4, 3825, -735, 2262]];
      cast = [await s.actor('spitfire', 'rep', new Path(lead, [[0, 0]], 0.5)), await s.actor('hurricane', 'rep', new Path(beside(lead, 17, -17, -4, 0.05), [[0, 0]], 0.5)), await s.actor('p51', 'rep', new Path(beside(lead, 22, 15, 2, 0.08), [[0, 0]], 0.5))];
    },
    play(s, t, _dt, k) {
      aim(s, at.set(4300 - 60 * k, -780 + 60 * k, 2150), to.set(0, -170, 2500), 33, t, 0.006);
      s.light = key([[0, 0.12], [0.16, 1.5], [0.7, 1]], t);
    },
  },
};
