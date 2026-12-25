// What the player can choose between waves. Each upgrade changes a few numbers of `Mods`, which
// arcade.ts reads; texts are in English here and translated where they are shown.
export type Kind = 'guns' | 'missiles' | 'armour' | 'engine' | 'team' | 'skill';

/** The player's advantages. 1 = as it comes, except where noted. */
export interface Mods {
  damage: number;
  rate: number;
  heat: number; // how fast the guns heat up
  ease: number; // m added to the size of targets
  incendiary: number; // chance per hit, from 0
  rack: number; // missiles added
  reload: number; // s per missile, relative
  salvo: number; // missiles fired at other targets, from 0
  seeker: number; // range and turning of missiles
  armour: number; // share of the damage taken
  regen: number; // share of the airframe per second, from 0
  leech: number; // share of the airframe per kill, from 0
  speed: number;
  turn: number;
  boost: number; // how long it lasts
  daring: number; // boost won by near misses and low flying, from 0
  combo: number; // s added
  comboMax: number; // added
  wingmen: number; // added
  assets: number; // share of the damage taken by what is defended
  proof: number; // share of the weather's effects that is gone, from 0
  burst: number; // reach of the battery's shells
  loading: number; // shots per second of the battery
}
const NONE: Mods = { damage: 1, rate: 1, heat: 1, ease: 0, incendiary: 0, rack: 0, reload: 1, salvo: 0, seeker: 1, armour: 1, regen: 0, leech: 0, speed: 1, turn: 1, boost: 1, daring: 0, combo: 0, comboMax: 0, wingmen: 0, assets: 1, proof: 0, burst: 1, loading: 1 };

export interface Upgrade {
  id: string;
  kind: Kind;
  name: string;
  text: string;
  /** How many times it can be chosen. */
  max: number;
  /** Turns up less often. */
  rare?: boolean;
  /** Only at an anti-aircraft battery. */
  post?: boolean;
  /** Once per level. */
  apply(m: Mods): void;
}

export const UPGRADES: Upgrade[] = [
  { id: 'rounds', kind: 'guns', name: 'Heavy rounds', text: 'Your guns do 20% more damage.', max: 4, apply: (m) => (m.damage += 0.2) },
  { id: 'rate', kind: 'guns', name: 'Quick bolts', text: 'Your guns fire 18% faster.', max: 3, apply: (m) => (m.rate += 0.18) },
  { id: 'barrels', kind: 'guns', name: 'Cool barrels', text: 'Guns take 35% longer to overheat.', max: 3, apply: (m) => (m.heat /= 1.35) },
  { id: 'sight', kind: 'guns', name: 'Gyro sight', text: 'Near misses with your guns become hits.', max: 2, apply: (m) => (m.ease += 0.7) },
  { id: 'fire', kind: 'guns', name: 'Incendiary rounds', text: 'Each hit has a 5% chance of setting an engine on fire.', max: 2, rare: true, apply: (m) => (m.incendiary += 0.05) },
  { id: 'rack', kind: 'missiles', name: 'Longer racks', text: 'You carry two more missiles.', max: 3, apply: (m) => (m.rack += 2) },
  { id: 'reload', kind: 'missiles', name: 'Fast reload', text: 'Missiles come back 30% sooner.', max: 3, apply: (m) => (m.reload *= 0.7) },
  { id: 'seeker', kind: 'missiles', name: 'Better seekers', text: 'Missiles lock from 30% farther and turn harder.', max: 2, apply: (m) => (m.seeker += 0.3) },
  { id: 'salvo', kind: 'missiles', name: 'Double launch', text: 'Each launch sends a free second missile after another enemy.', max: 2, rare: true, apply: (m) => (m.salvo += 1) },
  { id: 'armour', kind: 'armour', name: 'Armour plate', text: 'You take 15% less damage.', max: 4, apply: (m) => (m.armour *= 0.85) },
  { id: 'regen', kind: 'armour', name: 'Mechanic on board', text: 'Your aircraft slowly mends when nobody has hit it for a while.', max: 2, rare: true, apply: (m) => (m.regen += 0.012) },
  { id: 'leech', kind: 'armour', name: 'Spare parts', text: 'Each kill repairs 5% of your aircraft.', max: 3, apply: (m) => (m.leech += 0.05) },
  { id: 'speed', kind: 'engine', name: 'Tuned engine', text: 'You fly 7% faster.', max: 3, apply: (m) => (m.speed += 0.07) },
  { id: 'turn', kind: 'engine', name: 'Light airframe', text: 'You turn 12% tighter.', max: 3, apply: (m) => (m.turn += 0.12) },
  { id: 'boost', kind: 'engine', name: 'Bigger boost', text: 'Boost lasts 40% longer.', max: 3, apply: (m) => (m.boost += 0.4) },
  { id: 'proof', kind: 'engine', name: 'All-weather kit', text: 'Gusts, ice and bad visibility affect you half as much.', max: 2, apply: (m) => (m.proof = 1 - (1 - m.proof) * 0.5) },
  { id: 'wingman', kind: 'team', name: 'One more friend', text: 'Another aircraft joins your squadron.', max: 3, apply: (m) => (m.wingmen += 1) },
  { id: 'crews', kind: 'team', name: 'Damage control', text: 'What you defend takes 25% less damage, and is repaired now.', max: 3, apply: (m) => (m.assets *= 0.75) },
  { id: 'life', kind: 'team', name: 'Reserve aircraft', text: 'One extra aircraft.', max: 3, rare: true, apply: () => {} },
  { id: 'combo', kind: 'skill', name: 'Hot streak', text: 'Combos last 4 seconds longer and go one step higher.', max: 3, apply: (m) => ((m.combo += 4), (m.comboMax += 1)) },
  { id: 'daring', kind: 'skill', name: 'Daredevil', text: 'Near misses and low flying refill your boost and cool your guns.', max: 1, rare: true, apply: (m) => (m.daring += 1) },
  { id: 'fuses', kind: 'missiles', name: 'Better fuses', text: 'Your shells burst 20% wider.', max: 3, post: true, apply: (m) => (m.burst += 0.2) },
  { id: 'loaders', kind: 'team', name: 'Drilled loaders', text: 'The big guns fire 20% faster.', max: 3, post: true, apply: (m) => (m.loading += 0.2) },
  { id: 'gun', kind: 'armour', name: 'A gun from the reserve', text: 'One extra gun for the battery.', max: 2, rare: true, post: true, apply: () => {} },
];

/** What the player has chosen in this game. */
export class Loadout {
  constructor(private random: () => number = Math.random) {}

  readonly levels = new Map<string, number>();
  mods: Mods = { ...NONE };

  level(id: string): number {
    return this.levels.get(id) ?? 0;
  }
  add(id: string): void {
    this.levels.set(id, this.level(id) + 1);
    this.mods = { ...NONE };
    for (const u of UPGRADES) for (let i = 0; i < this.level(u.id); i++) u.apply(this.mods);
  }
  /** Chosen ones, in the order of the list above. */
  get list(): { upgrade: Upgrade; level: number }[] {
    return UPGRADES.filter((u) => this.level(u.id)).map((upgrade) => ({ upgrade, level: this.level(upgrade.id) }));
  }
  /** Different upgrades to choose from, of different kinds while there are enough. */
  offer(n: number, allowed: (u: Upgrade) => boolean): Upgrade[] {
    const left = UPGRADES.filter((u) => this.level(u.id) < u.max && allowed(u)), out: Upgrade[] = [];
    while (out.length < n && left.length) {
      const fresh = left.filter((u) => !out.some((o) => o.kind === u.kind)), from = fresh.length ? fresh : left;
      const weight = (u: Upgrade) => (u.rare ? 0.4 : 1);
      let r = this.random() * from.reduce((s, u) => s + weight(u), 0);
      const u = from.find((x) => (r -= weight(x)) <= 0) ?? from[from.length - 1];
      out.push(u);
      left.splice(left.indexOf(u), 1);
    }
    return out;
  }
}
