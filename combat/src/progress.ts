// The player's career, kept in this browser: points that open aircraft, and medals, some with a paint scheme.
import type { ArcadeWorld } from './arcade';
import type { Faction } from './factions';
import type { Scheme } from './planes/livery';
import { EMBLEMS, PATTERN_MEDALS, ownName, tidyOwn, type OwnName, type OwnPaint } from './planes/own';
import type { PlaneId } from './planes/specs';
import type { WeatherId } from './weather';

/** Points each aircraft needs; the rest are there from the start. */
export const NEEDS: Partial<Record<PlaneId, number>> = { bf109g: 5000, bf110: 10000, yak3: 15000, p38: 30000, fw190: 50000, mosquito: 75000, p47: 90000, p51: 110000, f4u: 150000, do335: 210000, me262: 280000, he162: 320000, ho229: 360000 };
/** Those that came with the medals: the only ones closed for whoever was already playing. */
const LATER: PlaneId[] = ['f4u', 'ho229'];

interface Flight {
  w: ArcadeWorld;
  won: boolean;
  mode: 'mission' | 'endless' | 'quick';
  weather: WeatherId;
  /** The day of the daily challenge, if it was one. */
  day: string | null;
  planes: number;
}
/** `own`: the one the player has painted. */
export type Chosen = Scheme | 'blue' | 'own';
/* @saved */
interface Saved {
  points: number;
  kills: number;
  bosses: PlaneId[];
  days: string[];
  medals: Record<string, string>;
  paint: Chosen;
  own: OwnPaint;
  /** Played before aircraft had to be earned. */
  veteran: boolean;
}

export interface Medal {
  id: string;
  icon: string;
  name: string;
  text: string;
  paint?: Scheme;
  earned(f: Flight, c: Saved): boolean;
}
export const MEDALS: Medal[] = [
  { id: 'ace', icon: '🎖️', name: 'Ace', text: 'Shoot down 5 aircraft in one game.', paint: 'silver', earned: ({ w }) => w.playerKills >= 5 },
  { id: 'terror', icon: '🔥', name: 'Terror of the skies', text: 'Shoot down 25 aircraft in one game.', paint: 'night', earned: ({ w }) => w.playerKills >= 25 },
  { id: 'hundred', icon: '💯', name: 'Centurion', text: 'Shoot down 100 aircraft in all.', earned: (_, c) => c.kills >= 100 },
  { id: 'combo', icon: '⚡', name: 'Unstoppable', text: 'Reach a combo of ×5.', earned: ({ w }) => w.bestCombo >= 5 },
  { id: 'clean', icon: '🕊️', name: 'Untouchable', text: 'Win without losing an aircraft.', paint: 'sea', earned: ({ w, won }) => won && w.ownLosses === 0 },
  { id: 'guard', icon: '🛡️', name: 'Guardian', text: 'Finish a mission with everything you defend still standing.', paint: 'forest', earned: ({ w, won }) => won && w.assets.length > 0 && w.assets.every((a) => a.hp > 0) },
  { id: 'giant', icon: '🏆', name: 'Giant killer', text: 'Bring down a super boss.', earned: ({ w }) => w.felled.size > 0 },
  { id: 'zoo', icon: '👑', name: 'Big game', text: 'Bring down each of the four super bosses.', paint: 'gold', earned: (_, c) => c.bosses.length >= 4 },
  { id: 'ground', icon: '💥', name: 'Low blow', text: 'Destroy 10 targets on the ground or at sea in one game.', paint: 'desert', earned: ({ w }) => w.playerGround >= 10 },
  { id: 'ten', icon: '🌊', name: 'Tenth wave', text: 'Clear ten waves in the endless mode.', earned: ({ w, mode }) => mode === 'endless' && w.wave > 10 },
  { id: 'twenty', icon: '🌋', name: 'Twentieth wave', text: 'Clear twenty waves in the endless mode.', earned: ({ w, mode }) => mode === 'endless' && w.wave > 20 },
  { id: 'storm', icon: '⛈️', name: 'Storm rider', text: 'Win in a thunderstorm.', earned: ({ won, weather }) => won && weather === 'storm' },
  { id: 'last', icon: '🦅', name: 'Lone eagle', text: 'Win a free for all of 40 aircraft or more.', earned: ({ w, won, planes }) => won && w.freeForAll && planes >= 40 },
  { id: 'daily', icon: '📅', name: 'Regular', text: 'Fly the daily challenge on five different days.', earned: (_, c) => c.days.length >= 5 },
];

export interface Gains {
  points: number;
  medals: Medal[];
  planes: PlaneId[];
}

const KEY = 'combat-career';
export class Career {
  private c: Saved = { points: 0, kills: 0, bosses: [], days: [], medals: {}, paint: 'blue', own: tidyOwn(null), veteran: false };
  private counted = new WeakSet<ArcadeWorld>();

  /** `before`: whoever had already flown keeps the aircraft there were, and starts with these points. `open`: everything, for this visit. */
  constructor(before: number | null, private open = false) {
    let saved: Partial<Saved> | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    } catch {
      /* starts again */
    }
    if (saved && typeof saved === 'object') {
      const list = <T>(v: unknown): T[] => (Array.isArray(v) ? v : []), count = (v: unknown) => Math.max(0, Math.floor(Number(v)) || 0);
      this.c = { points: count(saved.points), kills: count(saved.kills), bosses: list(saved.bosses), days: list(saved.days), medals: saved.medals && typeof saved.medals === 'object' ? saved.medals : {}, paint: saved.paint ?? 'blue', own: tidyOwn(saved.own), veteran: !!saved.veteran };
      if (!this.hasPaint(this.c.paint)) this.c.paint = 'blue';
    } else {
      this.c.veteran = before !== null;
      this.c.points = before ?? 0;
      this.save();
    }
  }
  private save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.c));
    } catch {
      /* private window */
    }
  }

  get points(): number {
    return this.c.points;
  }
  /** Points still missing for an aircraft; 0 = it can be flown. */
  missing(id: PlaneId): number {
    if (this.open || (this.c.veteran && !LATER.includes(id))) return 0;
    return Math.max(0, (NEEDS[id] ?? 0) - this.c.points);
  }
  /** The closed aircraft that comes next. */
  get next(): PlaneId | null {
    return (Object.keys(NEEDS) as PlaneId[]).filter((id) => this.missing(id)).sort((a, b) => NEEDS[a]! - NEEDS[b]!)[0] ?? null;
  }
  /** Daily challenges flown on consecutive days, up to today or yesterday. */
  get streak(): number {
    const DAY = 86_400_000, days = new Set(this.c.days), on = (t: number) => days.has(new Date(t).toISOString().slice(0, 10));
    let t = Date.now(), n = 0;
    if (!on(t)) t -= DAY;
    for (; on(t); t -= DAY) n++;
    return n;
  }
  dateOf(medal: string): string {
    return this.c.medals[medal] ?? '';
  }
  has(medal: string): boolean {
    return medal in this.c.medals;
  }
  hasPaint(p: Chosen): boolean {
    return p === 'blue' || p === 'own' || this.open || MEDALS.some((m) => m.paint === p && this.has(m.id));
  }
  get paint(): Chosen {
    return this.c.paint;
  }
  set paint(p: Chosen) {
    this.c.paint = p;
    this.save();
  }
  /** What the squadron wears. */
  coat(side: Faction): Scheme | Faction | OwnName {
    return this.c.paint === 'blue' ? side : this.c.paint === 'own' ? ownName(this.c.own) : this.c.paint;
  }
  get own(): OwnPaint {
    return this.c.own;
  }
  set own(o: OwnPaint) {
    this.c.own = tidyOwn(o);
    this.save();
  }
  /** Medals still missing for an emblem or a pattern of the player's own paint; 0 = it can be used. */
  sticker(id: string): number {
    if (this.open) return 0;
    const need = PATTERN_MEDALS[id as OwnPaint['pattern']] ?? EMBLEMS.find((e) => e.id === id)?.medals ?? 0;
    return Math.max(0, need - Object.keys(this.c.medals).length);
  }

  /** At the end of a game, or when leaving it: once for each. */
  finish(f: Flight): Gains {
    if (this.counted.has(f.w)) return { points: 0, medals: [], planes: [] };
    this.counted.add(f.w);
    const { c } = this, closed = (Object.keys(NEEDS) as PlaneId[]).filter((id) => this.missing(id));
    c.points += f.w.score;
    c.kills += f.w.playerKills;
    c.bosses = [...new Set([...c.bosses, ...f.w.felled])];
    if (f.day && !c.days.includes(f.day)) c.days = [...c.days, f.day].slice(-60);
    const medals = MEDALS.filter((m) => !this.has(m.id) && m.earned(f, c));
    for (const m of medals) c.medals[m.id] = new Date().toISOString().slice(0, 10);
    this.save();
    return { points: f.w.score, medals, planes: closed.filter((id) => !this.missing(id)) };
  }
}
