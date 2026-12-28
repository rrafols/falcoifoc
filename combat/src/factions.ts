// The two factions. Falcó, the birds, is blue and holds the sky of Catalonia; Foc, the fire, is red and comes to
// take it. Each has its own aircraft. In the historical battles they are the Republic and Franco's side.
import type { ArcadeRules, Battle, Wave } from './battles';
import type { PlaneId } from './planes/specs';

export type Faction = 'blue' | 'red';
export const otherFaction = (f: Faction): Faction => (f === 'blue' ? 'red' : 'blue');
/** The player's name on each side. */
export const HERO: Record<Faction, string> = { blue: 'Falcó', red: 'Foc' };

/** Their fighters, from the slowest to the fastest. */
export const ROSTER: Record<Faction, PlaneId[]> = {
  blue: ['i15', 'i16', 'hurricane', 'spitfire', 'yak3', 'mosquito', 'p38', 'f4u', 'p47', 'p51'],
  red: ['cr32', 'bf109', 'zero', 'bf110', 'bf109g', 'fw190', 'do335', 'he162', 'me262', 'ho229'],
};
/** For each fighter, the one on the other side that is a match for it. */
export const MATCH: Partial<Record<PlaneId, PlaneId>> = {
  i15: 'cr32', i16: 'bf109', hurricane: 'bf110', spitfire: 'bf109g', yak3: 'zero', mosquito: 'me262', p38: 'fw190', f4u: 'bf109g', p47: 'fw190', p51: 'do335',
  cr32: 'i15', bf109: 'i16', zero: 'yak3', bf110: 'hurricane', bf109g: 'spitfire', fw190: 'p47', do335: 'p51', he162: 'f4u', me262: 'p51', ho229: 'p38', me163: 'p51',
};
/** Bombers of an attack in the waves where the defenders had none to stop. */
const SMALL_RAID: [PlaneId, number] = ['ju87', 3];

/** A wave as it is for the side that the player is on. */
export function facing(w: Wave, { foes, strike }: ArcadeRules): Wave {
  if (!foes) return w;
  const others = foes === 'blue' ? ROSTER.red : ROSTER.blue;
  const fighters = w.fighters.map(([p, n, ace]): Wave['fighters'][0] => [others.includes(p) || (foes === 'blue' && p === 'me163') ? MATCH[p]! : p, n, ace]);
  // Nobody meets a giant of its own.
  if (!strike) return { ...w, fighters, boss: w.boss && foes === 'blue' ? 'titan' : w.boss };
  // The bombers they came with are the player's now; and a fortress defends the place.
  return { ...w, fighters, bombers: undefined, strike: w.bombers ?? SMALL_RAID, boss: w.boss && 'titan' };
}

/** What changes in a battle seen from the other side, besides turning it round. */
interface Turned {
  orders: string;
  history?: string;
  simplified?: string;
  rules?: Partial<ArcadeRules>;
  /** Endless, when this side defends. */
  endless?: { orders: string; history: string };
}
const FRANCO: PlaneId[] = ['cr32', 'bf109'], ITALY: PlaneId[] = ['cr32'];
const TURNED: Record<string, Turned> = {
  barcelona: { orders: 'Sink the supply ships.', history: 'Falcó lives on what those three ships bring. Your bombers come in from the sea, over the real city in 3D: keep the blue fighters off them until all three are at the bottom.' },
  pedraforca: { orders: 'Destroy the camp.', history: 'Falcó has hidden a camp at the foot of the mountain, and thinks that nobody dares to come between the peaks. Clear the way for your bombers. Fly low between the ridges for extra points.' },
  montserrat: { orders: 'Destroy the airfield.', history: 'Without its airfield on the plain, Falcó has nowhere to land. Your dive bombers know the way; the blue fighters are waiting for them behind the needles of rock.' },
  nuria: { orders: 'Destroy the radar station.', history: 'Three radars at the bottom of a deep valley see everything you do. They are almost 2,000 m up and ringed by peaks of 2,900: your bombers have to come in high, in full view, and a giant fortress guards the last approach.' },
  costabrava: { orders: 'Sink the supply ships.', history: 'Three ships in the bay of l’Estartit, between the long beach and the Medes Islands. Bring your bombers in from the sea. The cliffs of the Montgrí are a good place to shake off whoever is behind you, and a giant fortress comes last.' },
  delta: { orders: 'Sink the supply ships.', history: 'The ships wait off the mouth of the Ebro, and there is not a hill to hide behind: they will see you coming from far away. Stay close to your bombers.' },
  tarragona: {
    orders: 'Bring the convoy to port.', history: 'Three of your ships are steaming along the coast to the port of Tarragona, with everything that Foc needs to stay. Falcó’s bombers come for them again and again. Your destroyers fire at whatever comes near; the rest is up to you.',
    endless: { orders: 'Survive, and keep the ships afloat.', history: 'Wave after wave, each harder: from biplanes to monoplanes, cannon fighters and jets, with bigger and bigger bombers. Every fifth wave brings an extra aircraft and a new ship.' },
    rules: {
      strike: undefined, torpedoes: undefined, gunsOnly: undefined, leak: undefined, assets: 'ships', at: [1000, -1360], from: [20, 160], escort: ['destroyer', 'destroyer'],
      waves: [
        { fighters: [['i15', 6]], bombers: ['sb2', 3] },
        { fighters: [['i16', 6], ['i15', 3]], bombers: ['sb2', 4], ground: 3 },
        { fighters: [['hurricane', 6], ['spitfire', 2, true]], bombers: ['sb2', 6] },
        { fighters: [['yak3', 6], ['p38', 4]], bombers: ['b17', 4], ground: 4 },
        { fighters: [['f4u', 6], ['p47', 4], ['p51', 2, true]], bombers: ['b17', 6] },
      ],
    },
  },
  girona: {
    orders: 'Protect the airfield.', history: 'Falcó has found your airfield on the plain beside Girona, and wants to see it burn. The guns, the flak lorries and the rockets round the runway are yours: draw the blue fighters over them, and go for the bombers.',
    endless: { orders: 'Survive, and keep the airfield standing.', history: 'Wave after wave, each harder: from biplanes to monoplanes, cannon fighters and jets, with bigger and bigger bombers. Every fifth wave brings an extra aircraft and rebuilds part of the airfield.' },
    rules: {
      strike: undefined, base: undefined, bombs: undefined, gunsOnly: undefined, assets: 'airfield', from: [-20, 110],
      waves: [
        { fighters: [['i15', 5], ['i16', 3]], bombers: ['sb2', 3] },
        { fighters: [['i16', 6], ['hurricane', 3]], ground: 4 },
        { fighters: [['hurricane', 5], ['spitfire', 4]], bombers: ['sb2', 6] },
        { fighters: [['yak3', 6], ['p47', 3], ['f4u', 2, true]], bombers: ['b17', 4] },
        { fighters: [['p38', 5], ['p51', 3], ['p51', 2, true]], boss: 'titan' },
      ],
    },
  },
  rovira: { orders: 'Bomb the railways, under fire from the hill.', simplified: 'On this side you escort the bombers. The battery of the Turó de la Rovira fires at you from its hill. Not a recorded raid: the railway targets, the fighters and the number of aircraft are invented. The city is today’s.', rules: { planes: ITALY, friends: 5, time: 'dusk' } },
  guixols: { orders: 'Escort the bombers to the port.', simplified: 'On this side you escort the bombers. Here they aim at three ships in the port; on 22 January 1938 the bombs fell on the square and the town hall. The fighters on both sides, the number of waves and the names of the ships are invented.', rules: { planes: ITALY } },
  amposta: { orders: 'Escort the bombers to the bridge.', simplified: 'On this side you escort the bombers. We don’t know whether anyone defended the bridge from the air that day: the fighters on both sides are invented. The photos, of 1956, show the one that was rebuilt.', rules: { planes: ITALY, strike: 3 } },
  'hist-barcelona': { orders: 'Escort the bombers from Mallorca.', simplified: 'On this side you escort the bombers. Here they aim at three ships off the port. In March 1938 the bombs fell on the city and killed around a thousand people, most of them civilians. The Italian fighters are added for the game, and the city is today’s.', rules: { planes: ITALY } },
  segre: {
    orders: 'Protect the supplies of the bridgehead.', simplified: 'On this side you defend. We found no record of this attack: the offensive is real; the depot by the road, the Katiuskas and the fighters of each wave are invented.',
    rules: {
      road: undefined, leak: undefined, bombs: undefined, strike: undefined, assets: 'camp', at: [300, 100], from: [-35, 45], planes: ['bf109', 'cr32'],
      waves: [
        { fighters: [['i15', 4]], bombers: ['sb2', 3] },
        { fighters: [['i16', 6]], ground: 3 },
        { fighters: [['i15', 4], ['i16', 4]], bombers: ['sb2', 4] },
        { fighters: [['i16', 7], ['i16', 1, true]], bombers: ['sb2', 5] },
      ],
    },
  },
  senia: {
    orders: 'Defend the airfield from the Katiuskas.', simplified: 'On this side you defend. We found no record of a raid like this one, only that a Katiuska was shot down over La Sénia. The field is in its real place, still to be seen in the photos of 1956; the buildings are not.',
    rules: {
      strike: undefined, planes: ['bf109', 'cr32'],
      waves: [
        { fighters: [['i15', 5]], bombers: ['sb2', 3] },
        { fighters: [['i16', 6]], bombers: ['sb2', 4] },
        { fighters: [['i15', 5], ['i16', 4]], bombers: ['sb2', 4] },
        { fighters: [['i16', 8], ['i16', 1, true]], bombers: ['sb2', 5] },
        { fighters: [['i16', 9], ['i16', 2, true]], bombers: ['sb2', 6] },
      ],
    },
  },
  campredo: { orders: 'Escort the bombers: cut the bridges.', simplified: 'On this side you escort the bombers. We found nothing about aircraft at this crossing, nor about bridges like these: both are invented. The night, the dawn and the place are real.', rules: { planes: FRANCO } },
  ebro: { orders: 'Escort the bombers: cut the bridges.', simplified: 'On this side you escort the bombers. A day like many others by Móra d’Ebre, not a recorded action. The places of the bridges are approximate.', rules: { planes: FRANCO } },
  penedes: { orders: 'Escort the raid on the wasps’ nest.', simplified: 'On this side you escort the bombers. One airfield stands for all four, on flat ground west of Els Monjos: we don’t know its exact place. Which aircraft flew in each wave is invented.', rules: { planes: FRANCO } },
  nit: { orders: 'Escort the bombers through the night.', simplified: 'On this side you escort the bombers. Not a recorded night, and in those raids the bombers flew alone. Here they aim at ships; the real bombs fell on the city. Its lights are on, as today; then it was blacked out.', rules: { planes: ITALY } },
  vilajuiga: { orders: 'Attack the last Republican airfield.', simplified: 'On this side you escort the bombers. Only four Republican aircraft got into the air that morning, José Falcó’s among them: those that come later are invented, and so are the bombers. The airfield’s exact place is approximate.', rules: { planes: ['bf109'], waves: [{ fighters: [['i15', 2], ['i16', 2]], strike: ['he111', 3] }, { fighters: [['i16', 5], ['i16', 1, true]], strike: ['he111', 3] }, { fighters: [['i15', 5]], strike: ['he111', 4] }, { fighters: [['i15', 4], ['i16', 2], ['i16', 2, true]], strike: ['he111', 5] }] } },
};
const ENDLESS = { orders: 'Keep attacking for as long as you can.', history: 'Wave after wave, each harder, and your bombers with every one. Whatever they destroy is rebuilt somewhere under your nose: go on for as long as you have aircraft. Every fifth wave brings an extra one.' };

/** The same battle for whoever flies on the other side: those who defended attack, and those who attacked defend. */
export function turn(b: Battle): Battle {
  const a = b.arcade!, place = b.id.replace(/^(hist|camp)-|-endless$/, ''), turned = (/^(hist|camp)-/.test(b.id) && TURNED[`hist-${place}`]) || TURNED[place], real = !!b.simplified;
  const endless = turned.endless ?? ENDLESS;
  const rules: ArcadeRules = {
    ...a, strike: 3, post: undefined, parked: undefined, lights: undefined, planes: ROSTER.red, foes: real ? undefined : 'blue',
    waves: real ? a.waves!.map((w) => ({ fighters: w.fighters.map(([p, n, ace]) => [MATCH[p] ?? p, n, ace]), strike: w.bombers ?? ['sm81', 3], ground: w.ground })) : a.waves,
    ...(real || turned.endless ? turned.rules : a.post && { gunsOnly: undefined, friends: undefined }),
    // The enemy's base is now the player's own.
    ...(turned.endless && a.base && { guard: a.base.filter(([kind]) => kind !== 'hangar' && kind !== 'fuel'), sites: a.sites }),
  };
  // The squadron of the campaign has both types.
  if (b.id.startsWith('camp-') && rules.planes === ITALY) rules.planes = FRANCO;
  return {
    ...b, id: `${b.id}-red`, faction: 'red', arcade: rules, attacker: b.attacker,
    orders: { rep: a.mode === 'endless' ? endless.orders : turned.orders, nat: b.orders.rep },
    history: a.mode === 'endless' ? endless.history : turned.history ?? b.history, simplified: turned.simplified ?? b.simplified,
    flak: [...b.flak.map((f) => ({ ...f, side: f.side === 'rep' ? 'nat' as const : 'rep' as const })), ...(a.post ? [{ side: 'nat' as const, at: [a.post[0] / 1000, a.post[1] / 1000] as [number, number] }] : [])],
  };
}
