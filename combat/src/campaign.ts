// The campaign: six stages, and in all but the last one a choice of two missions, each with its own reward.
// The squadron has so many aircraft of each type and a few pilots with names. Those who fly gain experience;
// those shot down may jump and come back, be wounded and miss the next mission, or be lost for good.
import { CAMPAIGN, RED_CAMPAIGN, STAGES as BLUE_STAGES, type CrewMember, type Gift, type Reward } from './arcade';
import type { Battle } from './battles';
import type { Faction } from './factions';

const KEY = 'combat-campaign';
/** The pilots in the order they arrive; the player is Falcó, or Foc on the other side. */
const BIRDS = ['Oreneta', 'Voltor', 'Xoriguer', 'Milà', 'Trencalòs', 'Àliga', 'Esparver', 'Astor', 'Mussol', 'Gavina', 'Corb', 'Merla'], FIRES = ['Brasa', 'Guspira', 'Llamp', 'Tro', 'Espurna', 'Cendra', 'Flama', 'Caliu', 'Fum', 'Torxa', 'Metxa', 'Teia'];
/** What each of them is good at, always the same. */
const GIFTS: Gift[] = ['eyes', 'tough', 'aim', 'guard', 'lucky', 'aim', 'quick', 'guard', 'eyes', 'lucky', 'tough', 'quick'];
export const giftOf = (name: string): Gift => GIFTS[Math.max(BIRDS.indexOf(name), FIRES.indexOf(name))] ?? 'aim';
const FIRST = 8, MOST = 18;
export type Type = 'i15' | 'i16' | 'cr32' | 'bf109';
export type Hangar = Partial<Record<Type, number>>;
const NEW: Record<Faction, Hangar> = { blue: { i15: 12, i16: 10 }, red: { cr32: 12, bf109: 10 } };
export const STAGES = BLUE_STAGES.length;
/** Experience for each rank: novice, trained, veteran, ace. */
const RANKS = [0, 3, 7, 13];

/* @saved */
export interface Wingman {
  name: string;
  xp: number;
  /** wounded: misses the next mission. */
  state: 'ok' | 'hurt' | 'lost';
  /** The logbook: aircraft shot down, missions flown, times wounded, and the mission they didn't come back from. */
  kills: number;
  flown: number;
  wounds: number;
  end: string;
}
/** The player's own page. */
/* @saved */
export interface Own {
  kills: number;
  flown: number;
  /** Aircraft lost. */
  downs: number;
}
/* @saved */
interface Saved {
  version: 2;
  stage: number;
  hangar: Hangar;
  pilots: Wingman[];
  score: number;
  own: Own;
  /** The mission played in each stage, and how it went. */
  played: { id: string; won: boolean }[];
}
export interface Report {
  won: boolean;
  reward: Reward | null;
  pilots: { name: string; kills: number; fate: CrewMember['fate']; /** The rank it has just reached, or 0. */ risen: number }[];
}
/** Decorations, from the logbook. */
export function honours(p: { kills: number; flown: number; wounds?: number }): { icon: string; id: 'ace' | 'double' | 'wound' | 'faithful' }[] {
  return [
    ...(p.kills >= 10 ? [{ icon: '🏅', id: 'double' as const }] : p.kills >= 5 ? [{ icon: '🎖️', id: 'ace' as const }] : []),
    ...(p.flown >= 4 ? [{ icon: '🕊️', id: 'faithful' as const }] : []), ...(p.wounds ? [{ icon: '🩹', id: 'wound' as const }] : []),
  ];
}
export const rankOf = (xp: number): number => RANKS.filter((n) => xp >= n).length - 1;

const count = (v: unknown, most: number): number => Math.min(most, Math.max(0, Math.floor(Number(v)) || 0));
const BLANK = { kills: 0, flown: 0, wounds: 0, end: '' };
const recruits = (names: string[], n: number): Wingman[] => names.slice(0, n).map((name, i) => ({ name, xp: i < 2 ? 7 : i < 5 ? 3 : 0, state: 'ok', ...BLANK }));
const fresh = (f: Faction): Saved => ({ version: 2, stage: 0, hangar: { ...NEW[f] }, pilots: recruits(f === 'red' ? FIRES : BIRDS, FIRST), score: 0, own: { kills: 0, flown: 0, downs: 0 }, played: [] });

/** Campaigns of before there were choices: seven missions in a row, and only so many aircraft. */
function upgrade(s: { results?: unknown; stock?: unknown; score?: unknown }): Saved {
  const c = fresh('blue');
  if (!Array.isArray(s.results) || !s.results.length || s.results.length > 7) return c;
  const old = ['barcelona', 'segre', 'senia', 'ebro', 'penedes', 'nit', 'vilajuiga'], n = s.results.length;
  const stageOf = (id: string) => BLUE_STAGES.findIndex((all) => all.some((o) => o.id === `camp-${id}`));
  c.stage = n === 7 ? STAGES : stageOf(old[n]);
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
  readonly types: readonly Type[];
  private s: Saved;
  private names: string[];
  private key: string;
  /** Its missions, and those of each stage with their rewards. */
  private battles: Battle[];
  private stages: { id: string; reward: Reward }[][];
  /** Who has been chosen to fly; null = the best ones. */
  private picked: Set<string> | null = null;
  /** What the last mission brought. */
  report: Report | null = null;

  constructor(private faction: Faction) {
    const red = faction === 'red';
    this.types = red ? ['cr32', 'bf109'] : ['i15', 'i16'];
    this.names = red ? FIRES : BIRDS;
    this.key = red ? `${KEY}-red` : KEY;
    this.battles = red ? RED_CAMPAIGN : CAMPAIGN;
    this.stages = !red ? BLUE_STAGES : BLUE_STAGES.map((all) => all.map(({ id, reward: { i15, i16, ...rest } }) => ({ id: `${id}-red`, reward: { ...rest, cr32: i15, bf109: i16 } })));
    this.s = fresh(faction);
    try {
      const s = JSON.parse(localStorage.getItem(this.key) ?? 'null');
      if (!s) return;
      if (s.version !== 2) {
        this.s = upgrade(s);
        return;
      }
      const c = fresh(faction);
      c.stage = count(s.stage, STAGES);
      for (const id of this.types) c.hangar[id] = count(s.hangar?.[id], MOST);
      c.score = count(s.score, 1e9);
      if (Array.isArray(s.pilots)) c.pilots = s.pilots.filter((p: Wingman) => this.names.includes(p?.name)).map((p: Wingman) => ({ name: p.name, xp: count(p.xp, 999), state: p.state === 'hurt' || p.state === 'lost' ? p.state : 'ok', kills: count(p.kills, 999), flown: count(p.flown, 99), wounds: count(p.wounds, 99), end: this.battles.some((b) => b.id === p.end) ? p.end : '' }));
      c.own = { kills: count(s.own?.kills, 9999), flown: count(s.own?.flown, 99), downs: count(s.own?.downs, 999) };
      if (Array.isArray(s.played)) c.played = s.played.filter((p: { id: string }) => this.battles.some((b) => b.id === p?.id)).map((p: { id: string; won: boolean }) => ({ id: p.id, won: !!p.won }));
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
    return this.types.reduce((sum, id) => sum + (this.s.hangar[id] ?? 0), 0);
  }
  get pilots(): readonly Wingman[] {
    return this.s.pilots;
  }
  get own(): Readonly<Own> {
    return this.s.own;
  }
  get started(): boolean {
    return this.s.stage > 0 || this.aircraft !== 22 || this.s.pilots.some((p) => p.state !== 'ok');
  }
  get over(): boolean {
    return this.s.stage >= STAGES || this.aircraft <= 0;
  }
  get won(): number {
    return this.s.played.filter((p) => p.won).length;
  }
  /** The missions to choose from now. */
  get options(): Battle[] {
    return this.stages[Math.min(this.s.stage, STAGES - 1)].map((o) => this.battles.find((b) => b.id === o.id)!);
  }
  /** The mission played in a stage, or null. */
  playedIn(stage: number): { battle: Battle; won: boolean } | null {
    const p = this.s.played.find((q) => this.stages[stage].some((o) => o.id === q.id));
    return p ? { battle: this.battles.find((b) => b.id === p.id)!, won: p.won } : null;
  }
  rewardOf(b: Battle): Reward {
    return this.stages.flat().find((o) => o.id === b.id)!.reward;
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
    return this.flying(b, plane).map((p) => ({ name: p.name, rank: rankOf(p.xp), gift: giftOf(p.name), fate: 'ok', kills: 0, plane: null }));
  }

  /**
   * After a mission; `won` null = left halfway: its losses count, and it is still to be done.
   * `left`: aircraft of that type afterwards; null = none was used.
   */
  record(b: Battle, won: boolean | null, plane: string, left: number | null, crew: readonly CrewMember[], score: number, mine: { kills: number; downs: number }): Report {
    const { s } = this, report: Report = { won: !!won, reward: null, pilots: [] };
    if (left !== null) s.hangar[plane as 'i15'] = Math.max(0, left);
    s.own.kills += mine.kills;
    s.own.downs += mine.downs;
    if (won !== null) s.own.flown++;
    // Those who have missed this one are well again.
    if (won !== null) for (const p of s.pilots) if (p.state === 'hurt') p.state = 'ok';
    for (const c of crew) {
      const p = s.pilots.find((q) => q.name === c.name);
      if (!p) continue;
      const before = rankOf(p.xp);
      p.state = c.fate;
      if (won !== null) {
        p.xp += Math.round((c.kills + (won ? 2 : 1)) * (c.gift === 'quick' ? 1.5 : 1));
        p.flown++;
      }
      p.kills += c.kills;
      if (c.fate === 'hurt') p.wounds++;
      if (c.fate === 'lost') p.end = b.id;
      report.pilots.push({ name: c.name, kills: c.kills, fate: c.fate, risen: c.fate !== 'lost' && rankOf(p.xp) > before ? rankOf(p.xp) : 0 });
    }
    if (won !== null) {
      s.played.push({ id: b.id, won });
      s.stage++;
      s.score += score;
      if (won && s.stage < STAGES) {
        report.reward = this.rewardOf(b);
        for (const id of this.types) s.hangar[id] = Math.min(MOST, (s.hangar[id] ?? 0) + (report.reward[id] ?? 0));
        if (report.reward.rest) for (const p of s.pilots) if (p.state === 'hurt') p.state = 'ok';
        for (let i = 0; i < (report.reward.pilots ?? 0); i++) {
          const name = this.names.find((n) => !s.pilots.some((p) => p.name === n));
          if (name) s.pilots.push({ name, xp: 3, state: 'ok', ...BLANK });
        }
      }
    }
    this.picked = null;
    this.save();
    return (this.report = report);
  }
  restart(): void {
    this.s = fresh(this.faction);
    this.picked = this.report = null;
    this.save();
  }
  private save(): void {
    try {
      localStorage.setItem(this.key, JSON.stringify(this.s));
    } catch {
      /* private window */
    }
  }
}
