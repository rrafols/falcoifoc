// Trains that run on the railways of Catalonia (public/rails/catalonia.json, made by scripts/build-rails.mjs) round the battle:
// they keep to their track, slow down in curves, stop at stations and go through tunnels. Two that would meet are never out at once.
import * as THREE from 'three';
import { CarLamps } from '../cars/lamps';
import { CarPool } from '../cars/pool';
import type { Height } from '../cars/roads';
import { lite } from '../device';
import type { Effects, Puff } from '../effects';
import { uAtm } from '../sky';
import { lightTrains, LIT, type Lit } from './light';
import { VEHICLES } from './models';

const STEP = 0.2; // m, as in the file
/** m between the points that a track is kept as. */
const EVERY = 10;
/** Tracks are followed up to here from the middle of the battle, and trains seen up to REACH from the camera (m). */
const AROUND = 6500, REACH = lite ? 3500 : 5500;
const MOST = lite ? 4 : 10;
/** m, farther than which a train may come or go unseen. */
const UNSEEN = 2800;
/** How steep a railway may be: main lines, narrow gauge, rack. */
const STEEP = [0.035, 0.055, 0.19];
/** m, between two on the same track. */
const APART = 2600;
const BRIDGE = 1, TUNNEL = 2;
type Line = [kind: number, oneway: number, points: number[], marks: number[], stops: number[]];

interface Track {
  kind: number;
  oneway: boolean;
  /** Every EVERY metres: place, what it runs on, and the fastest that its curve allows. */
  x: Float32Array;
  y: Float32Array;
  what: Uint8Array;
  fast: Float32Array;
  /** m along it. */
  stops: number[];
  long: number;
  /** Whether the railway itself ends there, and not only what is followed of it. */
  ends: [boolean, boolean];
  /** Others that run over the same rails somewhere. */
  shares: Set<Track>;
  /** Where bombs have broken it, m along it. */
  cuts?: number[];
}
interface Train {
  track: Track;
  way: number;
  /** m along the track, of its front. */
  at: number;
  speed: number;
  top: number;
  long: number;
  cars: { model: number; paint: number; dust: number; from: number; x: number; y: number; /** NaN while it isn't seen. */ z: number; /** What its two ends are still off the rails, after these were measured again. */ off: [number, number] }[];
  /** Height of the rails under it and a little ahead, from this point of the track on; when to measure them again, s. */
  rails: Float32Array;
  first: number;
  again: number;
  /** Stops at stations. */
  calls: boolean;
  /** The next one: m along the track, or null. */
  stop: number | null;
  wait: number;
  puff: number;
  /** Has got to the end of the line. */
  done: boolean;
  /** Off the rails: from which of its cars on, since when (s), and how each of them ends up: m to the left, turned, tilted. */
  off: { from: number; age: number; how: { left: number; turn: number; roll: number; fire: boolean }[] } | null;
}
const index = (id: string) => VEHICLES.findIndex((v) => v.id === id);
const ENGINE = index('engine'), COACHES = [index('coach'), index('small')];
const CHIMNEY = VEHICLES[ENGINE].smoke!;
const pick = <T,>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

let file: Promise<Line[]> | null = null;
const read = () => (file ??= fetch(`${import.meta.env.BASE_URL}rails/catalonia.json`).then((r) => {
  if (!r.ok) throw new Error(`rails: ${r.status}`);
  return r.json() as Promise<Line[]>;
}).catch((err) => {
  file = null;
  throw err;
}));

/** The pieces of a line that are near enough. */
function near([kind, oneway, points, marks, stops]: Line, [e, n]: [number, number]): Track[] {
  const out: Track[] = [];
  let x = points[0] * STEP - e, y = points[1] * STEP - n, m = 0, first = -1, xs: number[] = [], ys: number[] = [];
  const close = (end: boolean) => {
    const count = xs.length, from = first * EVERY;
    if (count * EVERY > 700) {
      const track: Track = {
        kind, oneway: !!oneway, x: Float32Array.from(xs), y: Float32Array.from(ys), what: new Uint8Array(count), fast: new Float32Array(count).fill(40),
        stops: stops.map((s) => s - from).filter((s) => s > 0 && s < (count - 1) * EVERY), long: (count - 1) * EVERY, ends: [first === 0, end], shares: new Set(),
      };
      for (let i = 0; i < marks.length; i += 3) for (let k = Math.max(0, Math.floor((marks[i] - from) / EVERY)); k < count && k * EVERY <= marks[i + 1] - from; k++) track.what[k] = marks[i + 2];
      for (let i = 3; i < count - 3; i++) {
        const a = Math.atan2(ys[i] - ys[i - 3], xs[i] - xs[i - 3]), b = Math.atan2(ys[i + 3] - ys[i], xs[i + 3] - xs[i]);
        track.fast[i] = Math.max(5, Math.sqrt((0.65 * 3 * EVERY) / Math.max(1e-4, Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))))));
      }
      // Stations under the ground aren't seen.
      track.stops = track.stops.filter((s) => track.what[Math.round(s / EVERY)] !== TUNNEL);
      if (track.what.some((w) => w !== TUNNEL)) out.push(track);
    }
    xs = [];
    ys = [];
  };
  for (let i = 2; i < points.length; i += 2) {
    const dx = points[i] * STEP, dy = points[i + 1] * STEP, d = Math.hypot(dx, dy);
    if (d > 0 && Math.hypot(x, y) < AROUND + d) for (let k = Math.ceil(m / EVERY); k * EVERY < m + d; k++) {
      const t = (k * EVERY - m) / d, px = x + dx * t, py = y + dy * t;
      if (px * px + py * py > AROUND * AROUND) { if (xs.length) close(false); continue; }
      if (!xs.length) first = k;
      xs.push(px);
      ys.push(py);
    } else if (xs.length) close(false);
    x += dx;
    y += dy;
    m += d;
  }
  if (xs.length) close(true);
  return out;
}
/** Leaves out those that are hardly more than a piece of another, and finds which share rails. */
function sort(all: Track[]): Track[] {
  const kept: Track[] = [], cells = new Map<string, [Track, number][]>(), key = (x: number, y: number) => `${Math.floor(x / 12)} ${Math.floor(y / 12)}`;
  for (const t of all.sort((a, b) => b.long - a.long)) {
    const same = new Map<Track, number>(), n = t.x.length;
    for (let i = 0; i < n; i++) {
      const found = new Set<Track>();
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const [o, k] of cells.get(key(t.x[i] + a * 12, t.y[i] + b * 12)) ?? []) {
        const j = Math.min(k, o.x.length - 2), ex = (o.x[j + 1] - o.x[j]) / EVERY, ey = (o.y[j + 1] - o.y[j]) / EVERY, dx = t.x[i] - o.x[j], dy = t.y[i] - o.y[j];
        if (Math.abs(dx * ey - dy * ex) < 1.2 && Math.abs(dx * ex + dy * ey) < EVERY) found.add(o);
      }
      for (const o of found) same.set(o, (same.get(o) ?? 0) + 1);
    }
    if ([...same.values()].some((c) => c > n * 0.85)) continue;
    kept.push(t);
    for (const [o, c] of same) if (c > 1) { o.shares.add(t); t.shares.add(o); }
    for (let i = 0; i < n; i++) { const k = key(t.x[i], t.y[i]), there = cells.get(k); if (there) there.push([t, i]); else cells.set(k, [[t, i]]); }
  }
  return kept;
}

const STEAM: Puff = { size: 1.3, grow: 2.1, life: 4.5, color: [0.13, 0.125, 0.12], to: [0.42, 0.42, 0.42], alpha: 0.6, drag: 1.1, rise: 0.5 };
const IDLE: Puff = { ...STEAM, size: 0.8, grow: 1.1, life: 3.5, alpha: 0.28 };

export class Trains extends THREE.Group {
  /** How many of them, 0..1: fewer on slow devices (output.ts). */
  share = 1;
  readonly pool = new CarPool({ models: VEHICLES, file: 'trains/trains.bin', coaches: true, upTo: lite ? [40, 350, Infinity] : [130, 650, Infinity], wide: 3.3, most: [120, 24] });
  private lamps = new CarLamps(MOST * 2, this.pool.spots);
  tracks: Track[] = [];
  trains: Train[] = [];
  private around: [number, number] | null = null;
  private wait = 0;
  private eye = new THREE.Vector3();
  private ahead = new THREE.Vector3();
  private spot = new THREE.Vector3();
  private drift = new THREE.Vector3();

  constructor(private pixelHeight: () => number, private effects: Effects) {
    super();
    this.add(this.lamps, this.pool);
  }

  /** Another place; null where there is no map of the railways. */
  open(origin: [number, number] | null): void {
    this.around = origin;
    this.tracks = [];
    this.trains = [];
    this.wait = 0;
    if (!origin) return;
    void read().then((lines) => {
      if (this.around !== origin) return;
      this.tracks = sort(lines.flatMap((l) => near(l, origin)));
      if (!this.tracks.length) return;
      this.pool.start();
      // The first ones are already on their way.
      for (let i = 0; i < MOST * 6; i++) this.send(true);
    }).catch((err) => console.warn('trains unavailable', err));
  }

  /** One more, if there is a free track. */
  private send(begun = false): void {
    if (this.trains.length >= Math.max(1, Math.round(MOST * this.share))) return;
    const track = pick(this.tracks), { long, kind, ends } = track;
    if (track.cuts?.length || this.trains.some((t) => t.off && track.shares.has(t.track))) return;
    if (this.trains.some((t) => track.shares.has(t.track) || (t.track === track && !track.oneway))) return;
    const way = track.oneway || Math.random() < 0.5 ? 1 : -1, calls = kind !== 0 || Math.random() < 0.6;
    const ids: [string, number][] = kind !== 0 ? [['electric', 0]] : [['engine', 0], ['tender', 0]];
    if (kind !== 0) { const paint = kind === 2 ? 1 : 0; ids[0][1] = paint; for (let i = kind === 2 ? 2 : 3; i > 0; i--) ids.push(['small', paint]); }
    else if (calls) { const paint = pick([0, 0, 1, 2]); for (let i = 3 + Math.floor(Math.random() * 4); i > 0; i--) ids.push(['coach', paint]); }
    else for (let i = 7 + Math.floor(Math.random() * 9); i > 0; i--) ids.push([pick(['van', 'open', 'van']), Math.random() < 0.6 ? 0 : 1]);
    let total = 0;
    const cars = ids.map(([id, paint]) => {
      const model = index(id), v = VEHICLES[model], from = total + v.long / 2;
      total += v.long;
      return { model, paint, dust: 0.25 + Math.random() * 0.4, from, x: 0, y: 0, z: NaN, off: [0, 0] as [number, number] };
    });
    if (total > long * 0.6) return;
    // From the start of what is followed, or the whole of it standing where the railway begins.
    const fromEnd = ends[way > 0 ? 0 : 1];
    let gone = fromEnd ? total + 5 : 0;
    if (begun) {
      gone = Math.random() * long;
      const i = Math.round((way > 0 ? gone : long - gone) / EVERY);
      if ((gone < total && fromEnd) || track.what[i] === TUNNEL) return;
      if (Math.hypot(track.x[i], track.y[i]) > AROUND * 0.75) return;
    }
    const at = way > 0 ? gone : long - gone, i = Math.min(track.x.length - 1, Math.max(0, Math.round(at / EVERY)));
    if (!begun && track.what[i] !== TUNNEL && Math.hypot(track.x[i] - this.eye.x, track.y[i] - this.eye.y) < UNSEEN) return;
    if (this.trains.some((t) => t.track === track && Math.abs(t.at - at) < APART + total)) return;
    const top = kind === 2 ? 5 : kind === 1 ? 11 : calls ? 19 : 12.5, train: Train = { track, way, at, off: null, top, speed: fromEnd && !begun ? 0 : Math.min(top, track.fast[i]), long: total, cars, calls, stop: null, wait: 0, puff: 0, done: false, rails: new Float32Array(0), first: 0, again: 0 };
    this.next(train);
    this.trains.push(train);
  }
  private next(t: Train): void {
    t.stop = null;
    if (!t.calls) return;
    // The middle of the train by the middle of the station.
    const stops = t.track.stops.map((s) => s + t.way * t.long * 0.5).filter((s) => (s - t.at) * t.way > 60 && s > 0 && s < t.track.long);
    if (stops.length) t.stop = stops.reduce((a, b) => ((b - a) * t.way < 0 ? b : a));
  }

  private drive(t: Train, dt: number): void {
    const { track, way } = t, last = way > 0 ? track.long : 0;
    if (t.off) {
      // Ploughing through the ballast.
      t.speed = Math.max(0, t.speed - (2.2 + t.speed * 0.12) * dt);
      t.at += t.speed * dt * way;
      return;
    }
    if (t.wait > 0) {
      t.wait -= dt;
      if (t.wait <= 0 && !t.done) this.next(t);
      return;
    }
    if (t.done) return;
    let v = t.top;
    const within = (far: number, then = 0) => (v = Math.min(v, Math.sqrt(then * then + 0.8 * Math.max(0, far))));
    // The whole train is in the curve, not only its front.
    for (let k = -Math.ceil(t.long / EVERY); k < 30; k += 2) {
      const i = Math.round(t.at / EVERY) + k * way;
      if (i >= 0 && i < track.fast.length) within(k * EVERY, track.fast[i]);
    }
    if (t.stop !== null) within((t.stop - t.at) * way);
    if (track.ends[way > 0 ? 1 : 0]) within((last - t.at) * way - 12);
    for (const o of this.trains) if (o !== t && o.track === track && (o.at - t.at) * way > 0) within((o.at - t.at) * way - o.long - 250);
    // Rails gone: whoever sees it in time stops.
    let hard = 0.6;
    for (const cut of track.cuts ?? []) {
      const far = (cut - t.at) * way;
      if (far > 0 && far < 450) (within(far - 25), (hard = 1.1));
    }
    t.speed += Math.max(-hard * dt, Math.min(0.22 * dt, v - t.speed));
    if (t.speed < 0.12 && v < 0.4) {
      t.speed = 0;
      if (t.stop !== null && Math.abs(t.stop - t.at) < 4) t.wait = 25 + Math.random() * 20;
      else if (track.ends[way > 0 ? 1 : 0] && (last - t.at) * way < 16) (t.done = true), (t.wait = 40);
    }
    const was = t.at;
    t.at += t.speed * dt * way * (this.under(t) ? 8 : 1);
    if (track.cuts?.some((cut) => (cut - was) * way >= 0 && (cut - t.at) * way < 0)) this.derail(t, 0, false);
  }
  /** Off the rails from one of its cars on: the ones behind run into it, this way and that. */
  private derail(t: Train, from: number, struck: boolean): void {
    if (t.off) return void (t.off.from = Math.min(t.off.from, from));
    const quick = Math.min(1, 0.25 + t.speed / 14), side = Math.random() < 0.5 ? 1 : -1;
    t.off = {
      from, age: 0,
      how: t.cars.map((_, k) => {
        const much = k < from ? 0 : quick * Math.exp(-(k - from) * 0.28) * (0.7 + Math.random() * 0.5), s = side * ((k - from) % 2 ? -1 : 1);
        // The struck one is thrown on its side; others lean.
        return { left: s * much * 4.2, turn: s * much * 0.62, roll: -s * (k === from && (struck || t.speed > 9) ? 1.45 : much > 0.5 ? 0.35 + Math.random() * 1.1 : much * 0.5), fire: k >= from && k - from < 3 && (struck ? k === from || Math.random() < 0.4 : Math.random() < 0.3) };
      }),
    };
  }
  /** An explosion this big (m): throws a train off its rails, or breaks them. */
  blast(at: THREE.Vector3, size: number): void {
    for (const t of this.trains) {
      let hit = -1, near = size * 0.42 + 2;
      t.cars.forEach((c, k) => {
        if (Number.isNaN(c.z) || Math.abs(c.z - at.z) > size) return;
        const d = Math.hypot(c.x - at.x, c.y - at.y) - VEHICLES[c.model].long * 0.4;
        if (d < near) [hit, near] = [k, d];
      });
      if (hit < 0) continue;
      this.derail(t, hit, true);
      if (VEHICLES[t.cars[hit].model].smoke) {
        // The boiler bursts.
        for (let i = 0; i < 40; i++) this.effects.puff(this.spot.set(t.cars[hit].x, t.cars[hit].y, t.cars[hit].z + 2), this.drift.set(0, 0, 9), { size: 2.5, grow: 5, life: 3 + Math.random() * 4, color: [0.75, 0.75, 0.76], to: [0.6, 0.6, 0.62], alpha: 0.6, drag: 1.3, rise: 1 }, 1.5, 9);
      }
      this.effects.explosion(this.spot.set(t.cars[hit].x, t.cars[hit].y, t.cars[hit].z + 1.5).clone(), VEHICLES[t.cars[hit].model].smoke ? 11 : 7, false);
    }
    const reach = Math.max(4, size * 0.3);
    for (const track of this.tracks) for (let i = 0; i < track.x.length - 1; i++) {
      if (Math.abs(track.x[i] - at.x) > reach + EVERY || Math.abs(track.y[i] - at.y) > reach + EVERY || track.what[i] === TUNNEL) continue;
      const ex = track.x[i + 1] - track.x[i], ey = track.y[i + 1] - track.y[i], k = Math.min(1, Math.max(0, ((at.x - track.x[i]) * ex + (at.y - track.y[i]) * ey) / (ex * ex + ey * ey || 1)));
      if (Math.hypot(track.x[i] + ex * k - at.x, track.y[i] + ey * k - at.y) > reach) continue;
      (track.cuts ??= []).push((i + k) * EVERY);
      break;
    }
  }
  /** As before the battle. */
  mend(): void {
    this.trains = this.trains.filter((t) => !t.off);
    for (const t of this.tracks) delete t.cuts;
  }
  /** Deep in a long tunnel, with nothing near ahead: nobody will miss it, and it is out again sooner. */
  private under({ track, at, way, long, stop }: Train): boolean {
    for (let m = -long - 20; m < 400; m += EVERY) if (track.what[Math.round((at + m * way) / EVERY)] !== TUNNEL) return false;
    return (stop === null || Math.abs(stop - at) > 900) && !this.trains.some((o) => o.track === track && (o.at - at) * way > 0 && (o.at - at) * way < o.long + 1500);
  }

  /**
   * Measures the rails under a train, all at once: the ground is known more finely where the camera is, and pieces of different
   * times wouldn't fit. Smoothed, without odd values, and never steeper than a railway.
   */
  private measure(t: Train, far: number, ground: Height, mesh: Height | null): void {
    const { track, way } = t, front = t.at / EVERY, tail = front - (way * t.long) / EVERY, ahead = far < 1500 ? 6 : 14;
    const a = Math.max(0, Math.floor(Math.min(front + (way > 0 ? 0 : -ahead), tail)) - 6), b = Math.min(track.x.length - 1, Math.ceil(Math.max(front + (way > 0 ? ahead : 0), tail)) + 6), n = b - a + 1;
    const raw = new Array<number>(n).fill(NaN);
    for (let k = 0; k < n; k++) {
      const what = track.what[a + k];
      if (what !== TUNNEL) raw[k] = (what === BRIDGE ? this.bridge(track, a + k, ground) : this.look(track, a + k, ground, far < 1500 ? mesh : null)) ?? NaN;
    }
    // Across what isn't known, straight on.
    const known = raw.flatMap((z, k) => (Number.isNaN(z) ? [] : [k]));
    if (!known.length) return void (t.rails = new Float32Array(0));
    let q = 0;
    const full = raw.map((_, k) => {
      while (q < known.length - 1 && known[q + 1] <= k) q++;
      const from = known[q], to = known[Math.min(known.length - 1, q + 1)];
      return k <= from || to === from ? raw[from] : raw[from] + ((raw[to] - raw[from]) * Math.min(1, (k - from) / (to - from)));
    });
    const calm = full.map((_, k) => full.slice(Math.max(0, k - 2), k + 3).sort((u, v) => u - v)[Math.min(5, k + 3, n - k + 2, n) >> 1]);
    const even = calm.map((_, k) => {
      let sum = 0, all = 0;
      for (let d = -5; d <= 5; d++) if (calm[k + d] !== undefined) (sum += calm[k + d] * (6 - Math.abs(d))), (all += 6 - Math.abs(d));
      return sum / all;
    });
    const most = STEEP[track.kind] * EVERY, high = even.slice(), low = even.slice();
    for (let k = 1; k < n; k++) (high[k] = Math.max(high[k], high[k - 1] - most)), (low[k] = Math.min(low[k], low[k - 1] + most));
    for (let k = n - 2; k >= 0; k--) (high[k] = Math.max(high[k], high[k + 1] - most)), (low[k] = Math.min(low[k], low[k + 1] + most));
    // Rather on a bank than in the ground.
    t.rails = Float32Array.from(high, (h, k) => h * 0.7 + low[k] * 0.3);
    t.first = a;
  }
  private look(t: Track, i: number, ground: Height, mesh: Height | null): number | null {
    const g = ground(t.x[i], t.y[i]);
    if (g === null || !mesh) return g;
    // The 3D city from above: only where it isn't a roof, a tree or a bridge over the line.
    const m = mesh(t.x[i], t.y[i]);
    return m !== null && m - g > -4 && m - g < 1.8 ? m : g;
  }
  /** Straight from one end of the bridge to the other, over whatever is below. */
  private bridge(t: Track, i: number, ground: Height): number | null {
    let a = i, b = i;
    while (a > 0 && t.what[a] === BRIDGE) a--;
    while (b < t.x.length - 1 && t.what[b] === BRIDGE) b++;
    const za = ground(t.x[a], t.y[a]), zb = ground(t.x[b], t.y[b]), g = ground(t.x[i], t.y[i]);
    return za === null || zb === null || g === null ? null : Math.max(g, za + ((zb - za) * (i - a)) / Math.max(1, b - a));
  }
  /** Point of the track under a train, m along it; whether it is known. */
  private point({ track: { x, y }, rails, first }: Train, at: number, to: THREE.Vector3): boolean {
    const f = at / EVERY, i = Math.floor(f), k = f - i, a = rails[i - first], b = rails[i - first + 1];
    if (a === undefined || b === undefined) return false;
    to.set(x[i] + (x[i + 1] - x[i]) * k, y[i] + (y[i + 1] - y[i]) * k, a + (b - a) * k + 0.35);
    return true;
  }

  update(dt: number, camera: THREE.PerspectiveCamera, ground: Height, mesh: Height | null): void {
    this.visible = this.tracks.length > 0;
    if (!this.visible) return lightTrains([]);
    const { pool, lamps, trains } = this, eye = this.eye.copy(camera.position), night = uAtm.value[16] < 0.7, front = this.spot, back = new THREE.Vector3();
    camera.getWorldDirection(this.ahead);
    if ((this.wait -= dt) <= 0) {
      this.wait = 2;
      this.send();
    }
    lamps.visible = night;
    lamps.begin(camera, this.pixelHeight(), REACH);
    pool.begin(camera, night);
    const lit: { far: number; cars: Lit[] }[] = [];
    for (let i = trains.length - 1; i >= 0; i--) {
      const t = trains[i], { track, way } = t;
      this.drive(t, dt);
      if (t.off) t.off.age += dt;
      // Gone past the end of what is followed, or waiting at the end of the line until nobody looks.
      const tail = t.at - way * t.long, j = Math.min(track.x.length - 1, Math.max(0, Math.round(t.at / EVERY))), dx = track.x[j] - eye.x, dy = track.y[j] - eye.y;
      if (way > 0 ? tail > track.long : tail < 0) { trains.splice(i, 1); continue; }
      if (t.done && t.wait <= 0 && (Math.hypot(dx, dy) > UNSEEN || (dx * this.ahead.x + dy * this.ahead.y < 0 && Math.hypot(dx, dy) > 600))) { trains.splice(i, 1); continue; }
      const away = Math.max(0, Math.hypot(dx, dy) - t.long);
      if ((t.again -= dt) <= 0 && !(t.off && t.speed === 0 && t.off.age > 20)) {
        t.again = (away < 1500 ? 1 : 4) * (0.8 + 0.4 * Math.random());
        const ends = t.cars.map((c) => [1, -1].map((e) => (!Number.isNaN(c.z) && this.point(t, t.at - way * (c.from - e * VEHICLES[c.model].long * 0.34), front) ? front.z : NaN)));
        this.measure(t, away, ground, mesh);
        // From where it was seen to where it should be, little by little.
        t.cars.forEach((c, n) => [1, -1].forEach((e, q) => {
          const was = ends[n][q] + c.off[q], now = this.point(t, t.at - way * (c.from - e * VEHICLES[c.model].long * 0.34), front) ? front.z : NaN;
          c.off[q] = Math.abs(was - now) < 8 ? was - now : 0;
        }));
      }
      const calm = Math.exp(-dt * 2.5), shine: (typeof lit)[number] = { far: Infinity, cars: [] };
      // How far what is off the rails has got, and how much shorter the train is where it has folded.
      const gone = t.off ? 1 - Math.exp(-t.off.age * 1.3) : 0;
      let folded = 0;
      t.cars.forEach((c, k) => {
        const how = t.off?.how[k];
        if (how) folded += VEHICLES[c.model].long * (1 - Math.cos(how.turn * gone)) * 0.5;
        const v = VEHICLES[c.model], middle = t.at - way * (c.from - folded), half = v.long * 0.34, m = Math.round(middle / EVERY);
        if (track.what[m] === TUNNEL || !this.point(t, middle + way * half, front) || !this.point(t, middle - way * half, back)) return void (c.z = NaN);
        front.z += c.off[0] *= calm;
        back.z += c.off[1] *= calm;
        if (how) folded += VEHICLES[c.model].long * (1 - Math.cos(how.turn * gone)) * 0.5;
        let x = (front.x + back.x) / 2, y = (front.y + back.y) / 2, roll = 0;
        const flat = Math.hypot(front.x - back.x, front.y - back.y) || 1, up = (front.z - back.z) / flat;
        let fx = (front.x - back.x) / flat, fy = (front.y - back.y) / flat;
        c.z = (front.z + back.z) / 2;
        if (how && t.off) {
          const left = how.left * gone, a = how.turn * gone, co = Math.cos(a), si = Math.sin(a);
          x -= fy * left;
          y += fx * left;
          [fx, fy] = [fx * co - fy * si, fx * si + fy * co];
          roll = how.roll * gone;
          // Down the bank, or off the bridge.
          const g = ground(x, y), aside = Math.min(1, Math.max(0, (Math.abs(left) - 1) / 2.2));
          if (g !== null && g < c.z) c.z += (g - c.z) * aside * (1 - Math.exp(-t.off.age * 0.9));
          c.z += 1.35 * Math.abs(Math.sin(roll));
          if (dt > 0 && t.speed > 1 && k >= t.off.from && Math.random() < dt * 14) this.effects.puff(this.spot.set(x, y, c.z), this.drift.set(0, 0, 2), { size: 3, grow: 3.5, life: 2.5, color: [0.2, 0.17, 0.13], alpha: 0.6, drag: 1.2 }, 2.5, 2);
          if (how.fire && t.off.age < 70) this.effects.blaze(this.spot.set(x, y, c.z + 1.6), 2.6, Math.min(1, (70 - t.off.age) / 30), dt);
        }
        c.x = x;
        c.y = y;
        const far = Math.hypot(x - eye.x, y - eye.y, c.z - eye.z), size = Math.min(1, Math.max(0, (REACH - far) / (REACH * 0.12))), people = COACHES.includes(c.model);
        pool.put(c.model, c.paint, c.dust, x, y, c.z, fx, fy, up, size, far, (!k || people) && !t.off, !k && !t.off, roll, !!how?.fire && gone > 0.75);
        // The windows, and the fire between engine and tender; nothing that is far behind the camera.
        if (night && !t.off && (people || c.model === ENGINE) && far < LIT && (x - eye.x) * this.ahead.x + (y - eye.y) * this.ahead.y > -60) {
          const bright = Math.min(1, (LIT - far) / 500), back = people ? 0 : 4.2, small = c.model !== COACHES[0];
          shine.cars.push({ x: x - fx * back, y: y - fy * back, z: c.z - up * back, fx, fy, half: people ? (small ? 5 : 7.4) : 0, wide: small ? 1.2 : 1.53, bright: bright * (people ? 0.52 : 0.55 + 0.12 * Math.sin(t.at * 1.7) + 0.08 * Math.sin(t.at * 4.1)) });
          shine.far = Math.min(shine.far, far);
        }
        if (night && !t.off && (!k || k === t.cars.length - 1)) lamps.put(x - eye.x, y - eye.y, c.z - eye.z, fx, fy, up, c.model);
        if (c.model === ENGINE && !t.off && far < REACH * 0.8) this.smoke(t, dt, x + fx * CHIMNEY[0], y + fy * CHIMNEY[0], c.z + CHIMNEY[2] + up * CHIMNEY[0], fx, fy, far);
      });
      if (shine.cars.length) lit.push(shine);
    }
    lightTrains(lit.sort((a, b) => a.far - b.far).map((s) => s.cars));
    pool.end();
    if (night) lamps.end();
  }
  private smoke(t: Train, dt: number, x: number, y: number, z: number, fx: number, fy: number, far: number): void {
    if (dt <= 0 || (t.puff -= dt) > 0) return;
    // Fewer from afar, but larger. Each time that it pushes, a cloud.
    const thin = 1 + far / 1500, going = t.speed > 0.5;
    t.puff = going ? Math.max(0.13, 1.25 / t.speed) * thin : 0.8;
    const p = going ? STEAM : IDLE, { log } = this.effects;
    this.effects.log = null; // not part of what a replay shows again
    this.effects.puff(this.spot.set(x, y, z), this.drift.set(fx * t.speed * 0.5, fy * t.speed * 0.5, going ? 5 : 1.5), { ...p, size: p.size * thin ** 0.5, grow: p.grow! * thin ** 0.5 }, 0.12, 0.35);
    this.effects.log = log;
  }
}
