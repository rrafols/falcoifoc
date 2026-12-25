// The campaign: six stages, and in all but the last one a choice of two missions, each with its own reward.
// The squadron has so many aircraft of each type and a few pilots with names. Those who fly gain experience;
// those shot down may jump and come back, be wounded and miss the next mission, or be lost for good.
import { CAMPAIGN, STAGES, type CrewMember, type Reward } from './arcade';
import type { Battle } from './battles';

const KEY = 'combat-campaign';
/** The pilots in the order they arrive; the player is Falcó. */
const NAMES = ['Oreneta', 'Voltor', 'Xoriguer', 'Milà', 'Trencalòs', 'Àliga', 'Esparver', 'Astor', 'Mussol', 'Gavina', 'Corb', 'Merla'];
const FIRST = 8, MOST = 18;
export type Hangar = Record<'i15' | 'i16', number>;
export const TYPES = ['i15', 'i16'] as const;
const NEW: Hangar = { i15: 12, i16: 10 };
/** Experience for each rank: novice, trained, veteran, ace. */
const RANKS = [0, 3, 7, 13];

/* @saved */
export interface Wingman {
  name: string;
  xp: number;
  /** wounded: misses the next mission. */
  state: 'ok' | 'hurt' | 'lost';
}
/* @saved */
interface Saved {
  version: 2;
  stage: number;
  hangar: Hangar;
  pilots: Wingman[];
  score: number;
  /** The mission played in each stage, and how it went. */
  played: { id: string; won: boolean }[];
}
export interface Report {
  won: boolean;
  reward: Reward | null;
  pilots: { name: string; kills: number; fate: CrewMember['fate']; /** The rank it has just reached, or 0. */ risen: number }[];
}
export const rankOf = (xp: number): number => RANKS.filter((n) => xp >= n).length - 1;

const count = (v: unknown, most: number): number => Math.min(most, Math.max(0, Math.floor(Number(v)) || 0));
const recruits = (n: number): Wingman[] => NAMES.slice(0, n).map((name, i) => ({ name, xp: i < 2 ? 7 : i < 5 ? 3 : 0, state: 'ok' }));
const fresh = (): Saved => ({ version: 2, stage: 0, hangar: { ...NEW }, pilots: recruits(FIRST), score: 0, played: [] });

/** Campaigns of before there were choices: seven missions in a row, and only so many aircraft. */
function upgrade(s: { results?: unknown; stock?: unknown; score?: unknown }): Saved {
  const c = fresh();
  if (!Array.isArray(s.results) || !s.results.length || s.results.length > 7) return c;
  const old = ['barcelona', 'segre', 'senia', 'ebro', 'penedes', 'nit', 'vilajuiga'], n = s.results.length;
  const stageOf = (id: string) => STAGES.findIndex((all) => all.some((o) => o.id === `camp-${id}`));
  c.stage = n === 7 ? STAGES.length : stageOf(old[n]);
  // One of the two in each stage that is behind.
  s.results.forEach((won, i) => {
    const at = stageOf(old[i]);
    if (at < c.stage && !c.played.some((p) => stageOf(p.id.slice(5)) === at)) c.played.push({ id: `camp-${old[i]}`, won: !!won });
  });
  const stock = count(s.stock, 30);
  c.hangar = { i15: Math.ceil(stock / 2), i16: Math.floor(stock / 2) };
  c.score = count(s.score, 1e9);
  return c;
}

export class Campaign {
  private s = fresh();
  /** Who has been chosen to fly; null = the best ones. */
  private picked: Set<string> | null = null;
  /** What the last mission brought. */
  report: Report | null = null;

  constructor() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (!s) return;
      if (s.version !== 2) {
        this.s = upgrade(s);
        return;
      }
      const c = fresh();
      c.stage = count(s.stage, STAGES.length);
      for (const id of TYPES) c.hangar[id] = count(s.hangar?.[id], MOST);
      c.score = count(s.score, 1e9);
      if (Array.isArray(s.pilots)) c.pilots = s.pilots.filter((p: Wingman) => NAMES.includes(p?.name)).map((p: Wingman) => ({ name: p.name, xp: count(p.xp, 999), state: p.state === 'hurt' || p.state === 'lost' ? p.state : 'ok' }));
      if (Array.isArray(s.played)) c.played = s.played.filter((p: { id: string }) => CAMPAIGN.some((b) => b.id === p?.id)).map((p: { id: string; won: boolean }) => ({ id: p.id, won: !!p.won }));
      this.s = c;
    } catch {
      /* a new one */
    }
  }

  get stage(): number {
    return this.s.stage;
  }
  get score(): number {
    return this.s.score;
  }
  get hangar(): Readonly<Hangar> {
    return this.s.hangar;
  }
  get aircraft(): number {
    return this.s.hangar.i15 + this.s.hangar.i16;
  }
  get pilots(): readonly Wingman[] {
    return this.s.pilots;
  }
  get started(): boolean {
    return this.s.stage > 0 || this.aircraft !== NEW.i15 + NEW.i16 || this.s.pilots.some((p) => p.state !== 'ok');
  }
  get over(): boolean {
    return this.s.stage >= STAGES.length || this.aircraft <= 0;
  }
  get won(): number {
    return this.s.played.filter((p) => p.won).length;
  }
  /** The missions to choose from now. */
  get options(): Battle[] {
    return STAGES[Math.min(this.s.stage, STAGES.length - 1)].map((o) => CAMPAIGN.find((b) => b.id === o.id)!);
  }
  /** The mission played in a stage, or null. */
  playedIn(stage: number): { battle: Battle; won: boolean } | null {
    const p = this.s.played.find((q) => STAGES[stage].some((o) => o.id === q.id));
    return p ? { battle: CAMPAIGN.find((b) => b.id === p.id)!, won: p.won } : null;
  }
  rewardOf(b: Battle): Reward {
    return STAGES.flat().find((o) => o.id === b.id)!.reward;
  }

  // ---- Who flies ----

  /** How many friends can fly in a mission with an aircraft: as many as there are pilots and aircraft for. */
  seats(b: Battle, plane: string): number {
    if (b.arcade!.post) return 0;
    const able = this.s.pilots.filter((p) => p.state === 'ok').length;
    return Math.max(0, Math.min(b.arcade!.friends ?? 5, able, (this.s.hangar[plane as 'i15'] ?? 0) - 1));
  }
  flying(b: Battle, plane: string): Wingman[] {
    const able = this.s.pilots.filter((p) => p.state === 'ok'), n = this.seats(b, plane);
    const chosen = this.picked ? able.filter((p) => this.picked!.has(p.name)) : [...able].sort((x, y) => y.xp - x.xp);
    return chosen.slice(0, n);
  }
  /** Adds a pilot to those who fly, or takes one away. False if there is no room. */
  toggle(name: string, b: Battle, plane: string): boolean {
    const now = this.flying(b, plane).map((p) => p.name);
    if (!now.includes(name) && now.length >= this.seats(b, plane)) return false;
    this.picked = new Set(now.includes(name) ? now.filter((n) => n !== name) : [...now, name]);
    return true;
  }
  crew(b: Battle, plane: string): CrewMember[] {
    return this.flying(b, plane).map((p) => ({ name: p.name, rank: rankOf(p.xp), fate: 'ok', kills: 0, plane: null }));
  }

  /**
   * After a mission; `won` null = left halfway: its losses count, and it is still to be done.
   * `left`: aircraft of that type afterwards; null = none was used.
   */
  record(b: Battle, won: boolean | null, plane: string, left: number | null, crew: readonly CrewMember[], score: number): Report {
    const { s } = this, report: Report = { won: !!won, reward: null, pilots: [] };
    if (left !== null) s.hangar[plane as 'i15'] = Math.max(0, left);
    // Those who have missed this one are well again.
    if (won !== null) for (const p of s.pilots) if (p.state === 'hurt') p.state = 'ok';
    for (const c of crew) {
      const p = s.pilots.find((q) => q.name === c.name);
      if (!p) continue;
      const before = rankOf(p.xp);
      p.state = c.fate;
      if (won !== null) p.xp += c.kills + (won ? 2 : 1);
      report.pilots.push({ name: c.name, kills: c.kills, fate: c.fate, risen: c.fate !== 'lost' && rankOf(p.xp) > before ? rankOf(p.xp) : 0 });
    }
    if (won !== null) {
      s.played.push({ id: b.id, won });
      s.stage++;
      s.score += score;
      if (won && s.stage < STAGES.length) {
        report.reward = this.rewardOf(b);
        for (const id of TYPES) s.hangar[id] = Math.min(MOST, s.hangar[id] + (report.reward[id] ?? 0));
        if (report.reward.rest) for (const p of s.pilots) if (p.state === 'hurt') p.state = 'ok';
        for (let i = 0; i < (report.reward.pilots ?? 0); i++) {
          const name = NAMES.find((n) => !s.pilots.some((p) => p.name === n));
          if (name) s.pilots.push({ name, xp: 3, state: 'ok' });
        }
      }
    }
    this.picked = null;
    this.save();
    return (this.report = report);
  }
  restart(): void {
    this.s = fresh();
    this.picked = this.report = null;
    this.save();
  }
  private save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(this.s));
    } catch {
      /* private window */
    }
  }
}
