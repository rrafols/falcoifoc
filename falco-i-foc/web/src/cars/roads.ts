// The roads that the cars use (public/roads/<place>.bin, made by scripts/build-roads.mjs from OpenStreetMap), where they
// meet, whose turn it is at each crossing, and how high the street is.
const STEP = 0.4; // m, as in the file
/** m, distance between heights along a road. */
const EVERY = 9;
export const COUNTRY = 0, STREET = 1, AVENUE = 2, MOTORWAY = 3;

/** One or more points where roads meet, close together: a crossing. */
export interface Crossing {
  /** Seconds that its turns are shifted by. */
  phase: number;
  /** Direction of the road that goes first, and its share of the time. */
  fx: number;
  fy: number;
  share: number;
  /** How many roads come to it from outside. */
  arms: number;
}
export interface Road {
  kind: number;
  oneway: boolean;
  bridge: boolean;
  works: boolean;
  /** Lanes each way. */
  lanes: number;
  /** x and y of each point, and how far along it is. */
  x: Float32Array;
  y: Float32Array;
  at: Float32Array;
  long: number;
  ends: [number, number];
  crossings: [Crossing | null, Crossing | null];
  /** Heights every `long / (n - 1)` m; `sure` counts those known: from the ground first, then from the 3D city. */
  z: Float32Array | null;
  sure: 0 | 1 | 2;
  /** When its heights were last looked for (s). */
  seen: number;
  /** Where it can't be passed, m along it: rubble and wrecks. */
  shut?: number[];
  /** The cars on it (src/traffic.ts). */
  cars: unknown[];
}
export const LANE = 3;

export function readRoads(file: ArrayBuffer, origin: [number, number], turns: boolean): { roads: Road[]; joins: Map<number, Road[]> } {
  const view = new DataView(file), e = view.getInt32(0, true) - origin[0], n = view.getInt32(4, true) - origin[1], roads: Road[] = [], joins = new Map<number, Road[]>();
  let to = 12;
  for (let r = view.getInt32(8, true); r > 0; r--) {
    const flags = view.getUint8(to), lanes = view.getUint8(to + 1), count = view.getUint8(to + 2), oneway = (flags & 4) > 0;
    to += 3;
    const road: Road = {
      kind: flags & 3, oneway, bridge: (flags & 8) > 0, works: (flags & 16) > 0, lanes: Math.min(3, oneway ? lanes : Math.max(1, lanes >> 1)),
      x: new Float32Array(count), y: new Float32Array(count), at: new Float32Array(count), long: 0, ends: [0, 0], crossings: [null, null], z: null, sure: 0, seen: -1e3, cars: [],
    };
    for (let i = 0; i < count; i++, to += 4) {
      const x = view.getUint16(to, true), y = view.getUint16(to + 2, true);
      if (!i) road.ends[0] = x * 65536 + y;
      road.ends[1] = x * 65536 + y;
      road.x[i] = e + x * STEP;
      road.y[i] = n + y * STEP;
      if (i) road.at[i] = road.long += Math.hypot(road.x[i] - road.x[i - 1], road.y[i] - road.y[i - 1]);
    }
    if (road.long < 1) continue;
    roads.push(road);
    for (const end of road.ends) {
      const there = joins.get(end);
      if (there) there.push(road);
      else joins.set(end, [road]);
    }
  }
  if (turns) cross(roads, joins);
  return { roads, joins };
}
/** Both carriageways of an avenue cross a street at different points: those joined by a short piece take turns together. */
function cross(roads: Road[], joins: Map<number, Road[]>): void {
  const up = new Map<number, number>(), find = (a: number): number => {
    let b = up.get(a) ?? a;
    if (b === a) return a;
    b = find(b);
    up.set(a, b);
    return b;
  };
  for (const { long, ends } of roads) if (long < 26 && (joins.get(ends[0])!.length > 2 || joins.get(ends[1])!.length > 2)) up.set(find(ends[0]), find(ends[1]));
  const all = new Map<number, Crossing & { best: number }>();
  for (const r of roads) for (const k of [0, 1]) {
    const id = find(r.ends[k]), last = r.x.length - 1, a = k ? last - 1 : 0, long = r.at[a + 1] - r.at[a] || 1;
    let c = all.get(id);
    if (!c) all.set(id, (c = { phase: (id * 7.13) % 40, fx: 1, fy: 0, share: 0.5, arms: 0, best: -1 }));
    r.crossings[k] = c;
    if (find(r.ends[1 - k]) === id && r.long < 26) continue;
    c.arms++;
    const worth = r.kind * 4 + r.lanes;
    if (worth <= c.best) continue;
    c.best = worth;
    c.fx = (r.x[a + 1] - r.x[a]) / long;
    c.fy = (r.y[a + 1] - r.y[a]) / long;
    c.share = r.kind === AVENUE ? 0.6 : 0.5;
  }
  // Two roads that go on from each other are not a crossing.
  for (const r of roads) for (const k of [0, 1]) if (r.crossings[k]!.arms < 3) r.crossings[k] = null;
}
const TURN = 34; // s, both ways
/** Whether a car that goes in the direction fx, fy may cross now. */
export function free(c: Crossing, time: number, fx: number, fy: number): boolean {
  const t = ((time + c.phase) % TURN) / TURN, first = Math.abs(fx * c.fx + fy * c.fy) > 0.7;
  return first ? t < c.share - 0.07 : t > c.share && t < 0.93;
}

export type Height = (x: number, y: number) => number | null;
const spot = { x: 0, y: 0 };
/** Where a road is, `at` m along it. */
function along(r: Road, at: number): typeof spot {
  let p = 1;
  while (p < r.at.length - 1 && r.at[p] < at) p++;
  const k = (at - r.at[p - 1]) / Math.max(r.at[p] - r.at[p - 1], 0.01);
  spot.x = r.x[p - 1] + (r.x[p] - r.x[p - 1]) * k;
  spot.y = r.y[p - 1] + (r.y[p] - r.y[p - 1]) * k;
  return spot;
}
/**
 * Heights along a road. `mesh` is the 3D city from above: trees, roofs and whatever stood
 * in the street are over it, so what counts is how far it is over the bare ground in the lowest places nearby.
 */
export function level(r: Road, ground: Height, mesh: Height | null): void {
  const n = Math.max(2, Math.ceil(r.long / EVERY) + 1), z = new Float32Array(n), over: number[] = [];
  for (let i = 0; i < n; i++) {
    const { x, y } = along(r, (r.long * i) / (n - 1)), g = ground(x, y);
    if (g === null) return;
    z[i] = g;
    const m = mesh?.(x, y) ?? null;
    over.push(m === null ? NaN : m - g);
  }
  // The bare ground passes under bridges: straight from one end to the other.
  if (r.bridge) for (let i = 1; i < n - 1; i++) z[i] = Math.max(z[i], z[0] + ((z[n - 1] - z[0]) * i) / (n - 1));
  let known = false;
  if (mesh) {
    const most = r.bridge ? 14 : 2.2, d = over.map((o, i) => {
      const near = over.slice(Math.max(0, i - 2), i + 3).filter((v) => v > -4 && v < most).sort((a, b) => a - b);
      return near.length ? near[Math.floor((near.length - 1) * (r.bridge ? 0.5 : 0.3))] : NaN;
    });
    const some = d.filter((v) => !Number.isNaN(v)), usual = some.length ? some.reduce((a, b) => a + b, 0) / some.length : 0;
    known = some.length > 0;
    if (known) for (let i = 0; i < n; i++) {
      const at = (j: number) => { const v = d[Math.min(n - 1, Math.max(0, j))]; return Number.isNaN(v) ? usual : v; };
      z[i] += (at(i - 1) + 2 * at(i) + at(i + 1)) / 4;
    }
  }
  if (r.z?.length === n && r.sure === 2 && !known) return; // what was known is better
  r.z = z;
  r.sure = known ? 2 : 1;
}
