// The daily challenge: place, weather, aircraft, enemies and upgrades come from the date (UTC), so they are
// the same for everyone, and nothing has to be downloaded.
import { ARCADE_PLANES, ARENAS } from './arcade';
import type { ArcadeRules, Battle, Wave } from './battles';
import type { PlaneId } from './planes/specs';
import { WEATHERS, type WeatherId } from './weather';

export const today = (): string => new Date().toISOString().slice(0, 10);

/** Random numbers that repeat for the same seed (mulberry32). */
export function dice(seed: string): () => number {
  let a = 2166136261;
  for (const c of seed) a = Math.imul(a ^ c.charCodeAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TIERS: PlaneId[][] = [['cr32', 'i15', 'i16'], ['i16', 'bf109', 'zero'], ['bf109', 'zero', 'hurricane', 'spitfire', 'bf110', 'bf109g'], ['yak3', 'bf109g', 'fw190', 'p38', 'p47', 'f4u'], ['p51', 'do335', 'me262', 'he162', 'ho229']];
const RAIDS: PlaneId[] = ['ju52', 'ju87', 'sm81', 'sm79', 'he111', 'b17'];

export interface Daily {
  day: string;
  /** `barcelona`, `montserrat`… */
  place: string;
  battle: Battle;
  plane: PlaneId;
  weather: WeatherId;
}

export function dailyFor(day: string): Daily {
  const r = dice(day), pick = <T>(list: readonly T[]): T => list[Math.floor(r() * list.length)];
  const place = pick(ARENAS.filter((b) => b.arcade!.mode === 'mission' && !b.arcade!.post && b.arcade!.assets !== 'none'));
  const plane = pick(ARCADE_PLANES), weather = pick(WEATHERS);
  const waves = TIERS.map((tier, i): Wave => {
    const a = pick(tier), b = pick(tier.filter((p) => p !== a)), n = 7 + i + Math.floor(r() * 3), last = i === TIERS.length - 1;
    return {
      fighters: ([[a, Math.ceil((n - i) * 0.6)], [b, Math.floor((n - i) * 0.4)], [b, i, true]] as Wave['fighters']).filter((f) => f[1] > 0),
      bombers: !last && i % 2 ? [RAIDS[Math.min(4, i + Math.floor(r() * 2))], 3 + Math.floor(r() * 3)] : undefined,
      boss: last ? pick(['me323', 'zeppelin'] as PlaneId[]) : undefined,
      ground: i === 1 || i === 3 ? 5 : undefined,
    };
  });
  const rules: ArcadeRules = { ...place.arcade!, mode: 'mission', waves, seed: day, foes: undefined, planes: undefined };
  return {
    day, plane, weather, place: place.id,
    battle: {
      ...place, id: 'daily', name: 'Daily challenge', date: day, arcade: rules,
      history: 'Five waves, the last one with a super boss. Place, weather, aircraft and enemies are the same for everyone, and change at midnight (UTC). Try as often as you like: your best score of the day counts.',
      orders: { rep: place.orders.rep, nat: '' },
    },
  };
}
