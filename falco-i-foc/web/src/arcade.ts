// Arcade mode: fictional blue and red squadrons over real places. Easy handling, missions with waves of
// fighters and bombers, an endless mode, missiles, damage by parts, lives and a score. Everything that
// differs from the historical battles is here, except the arcade branches of the flight model
// (plane.ts) and of the pilots' ground avoidance (pilot.ts).
import * as THREE from 'three';
import { makeAssets, type Asset } from './assets';
import { shipUniforms } from './ships/coat';
import { Armed } from './armed';
import { Gear } from './gear/gear';
import { Ship } from './ships/ship';
import type { ArcadeRules, Battle, Group, Wave } from './battles';
import { dice } from './daily';
import { facing, HERO, ROSTER, turn, type Faction } from './factions';
import { FORCES, makeForce, runway, type Force, type ForceSpec } from './ground';
import type { GroundTarget } from './targets';
import { Boss, type Part } from './boss';
import { Near } from './near';
import { barsApart, segmentBox } from './segment';
import { AIRSHIP_BURNS, bulletHole, BURNS, holeScale, Damage, Debris, type Loose } from './damage';
import type { Clouds } from './clouds';
import { lite } from './device';
import type { Marks } from './marks';
import type { Bullet } from './tracers';
import type { Effects } from './effects';
import { t } from './i18n';
import { Missiles, type Prey } from './missiles';
import { meeting, TORPEDO, Torpedoes } from './torpedoes';
import { leadPoint, steer } from './pilot';
import { newArcadeState, type Plane } from './plane';
import type { ModelFactory } from './planes/model';
import { SPECS, type PlaneId, type PlaneSpec, type Side } from './planes/specs';
import { warmTorn } from './planes/torn';
import type { Terrain } from './terrain/terrain';
import { Loadout, type Upgrade } from './upgrades';
import { Post, SHELL } from './post';
import type { Power } from './power';
import { Searchlights } from './searchlights';
import { Stalk } from './stalk';
import type { WeatherRules } from './weather';
import { World, type WorldEvents } from './world';

/** The player's side; the other one is red. The names of the sides mean nothing here. */
export const BLUE: Side = 'rep';
const RED: Side = 'nat';
export const ARCADE_PLANES: PlaneId[] = ['i15', 'cr32', 'i16', 'bf109', 'spitfire', 'fw190', 'me262', 'mosquito', 'zero', 'yak3', 'bf109g', 'p51', 'p38', 'do335', 'f4u', 'ho229', 'hurricane', 'bf110', 'p47', 'he162'];
export const ARCADE_ABOUT: Partial<Record<PlaneId, string>> = {
  i15: 'Biplane. Tightest turns, slowest.',
  sb2: 'Bomber. The pilot flies: you are the gunner, and look after its tail.',
  cr32: 'Biplane. Turns well, two heavy guns.',
  m41: 'Flying boat with its engine between the wings. Turns tightly; slow, with two light guns.',
  i16: 'Quick roll, very fast-firing guns.',
  bf109: 'Fast and steady.',
  spitfire: 'Good at everything. Cannons.',
  fw190: 'Tough, four cannons.',
  me262: 'Jet. Fastest, widest turns, hits hardest.',
  mosquito: 'Heavy fighter. Four cannons, eight missiles, two engines.',
  zero: 'Light and very nimble. Cannons, but it can’t take many hits.',
  yak3: 'Small, quick to roll and turns tightly.',
  bf109g: 'Faster and better armed than the B. A cannon in the nose.',
  p51: 'Very fast, six heavy machine guns.',
  p38: 'Two engines, and all its guns together in the nose.',
  do335: 'A propeller at each end. Almost as fast as a jet, heavy in turns.',
  f4u: 'Six heavy machine guns and eight rockets, twice as hard on targets on the ground.',
  hurricane: 'Steady and tough. Eight machine guns, and tighter turns than the Spitfire.',
  bf110: 'Two engines, all its guns in the nose, and a gunner who guards your tail.',
  p47: 'The toughest fighter. Eight heavy machine guns, wide turns.',
  he162: 'Tiny jet with the engine on its back. Rolls fast, breaks easily.',
  ho229: 'Flying wing with two jets. Almost as fast as the Me 262, and turns better.',
};

/** Against Foc, with Falcó's aircraft. */
const FALCO = { planes: ROSTER.blue, foes: 'red' as const };
const BARCELONA: ArcadeRules = { lights: [[-1900, -500], [-1200, 600], [-500, 1200], [300, 1700], [900, 2400], [-900, 1900]], mode: 'mission', ...FALCO, radius: 3600, ceiling: 1500, assets: 'ships', at: [900, -900], from: [-75, 10], bombersAt: 620, level: 450, city: true };
const ROVIRA: ArcadeRules = {
  mode: 'mission', radius: 3700, ceiling: 1500, assets: 'yards', at: [1000, 100], sites: [[1600, 1262, 0.9], [1419, -180, 0.9], [1246, -845, 0.9]], from: [-75, 10], bombersAt: 700, level: 620, city: true,
  post: [-852, 941], planes: ['sb2'], gunsOnly: true, friends: 0, lights: [[-577, -5246], [900, 1900], [2300, 600], [1900, -1200], [200, 300], [-300, 1900]],
};
const PEDRAFORCA: ArcadeRules = { mode: 'mission', ...FALCO, radius: 2900, ceiling: 3300, assets: 'camp', at: [1100, -1500], from: [-140, -30], bombersAt: 2250, level: 2250 };
const MONTSERRAT: ArcadeRules = {
  mode: 'mission', ...FALCO, radius: 3200, ceiling: 2300, assets: 'airfield', at: [-1160, -2010], sites: [[-1520, -1750, 0.6], [-1160, -2060, -0.5], [-800, -2180, 0.2]], from: [-165, -75], bombersAt: 1150, level: 1300,
  waves: [
    { fighters: [['cr32', 5], ['i16', 5]] },
    { fighters: [['i16', 5], ['zero', 4]], bombers: ['ju87', 4] },
    { fighters: [['zero', 7], ['bf109', 2, true]], ground: 6 },
    { fighters: [['bf109g', 8], ['zero', 4]], bombers: ['sm79', 5] },
    { fighters: [['yak3', 7], ['f4u', 5], ['f4u', 1, true]], bombers: ['ju87', 5] },
    { fighters: [['p38', 5], ['f4u', 4], ['ho229', 3, true]], bombers: ['b17', 5] },
  ],
};
const NURIA: ArcadeRules = {
  mode: 'mission', ...FALCO, radius: 3400, ceiling: 4000, assets: 'station', at: [40, 90], sites: [[110, -50, 0.3], [-130, 180, 2.4], [180, 185, 1.2]], from: [-150, -30], bombersAt: 3050, level: 2850,
  waves: [
    { fighters: [['i16', 6], ['bf109', 4]] },
    { fighters: [['bf109', 9]], bombers: ['ju52', 4] },
    { fighters: [['yak3', 7], ['bf109g', 3], ['p38', 2, true]], ground: 6 },
    { fighters: [['fw190', 7], ['yak3', 5]], bombers: ['he111', 5] },
    { fighters: [['p51', 7], ['do335', 3], ['me262', 2, true]], bombers: ['ju87', 5] },
    { fighters: [['do335', 4], ['ho229', 3], ['me262', 3, true]], boss: 'me323' },
  ],
};
const COSTA_BRAVA: ArcadeRules = {
  mode: 'mission', ...FALCO, radius: 3500, ceiling: 1700, assets: 'ships', at: [550, -1450], from: [-70, 40], bombersAt: 620, level: 480, coast: true,
  waves: [
    { fighters: [['cr32', 5], ['i15', 4]] },
    { fighters: [['i15', 4], ['bf109', 5]], bombers: ['sm79', 3] },
    { fighters: [['zero', 8], ['hurricane', 2, true]], ground: 4 },
    { fighters: [['f4u', 6], ['zero', 5]], bombers: ['ju87', 5] },
    { fighters: [['spitfire', 7], ['bf110', 4], ['p47', 2, true]], ground: 5 },
    { fighters: [['p47', 5], ['he162', 4], ['he162', 2, true]], boss: 'zeppelin' },
  ],
};
/** Endless only: the landing of 1936 is the mission here. */
const MALLORCA: ArcadeRules = { mode: 'endless', ...FALCO, radius: 3900, ceiling: 1700, assets: 'ships', at: [1200, 100], sites: [[1560, 560, 1.15], [1130, -480, 0.95], [900, 40, 2.9]], from: [150, 215], bombersAt: 580, level: 480, coast: true };
const DELTA: ArcadeRules = {
  mode: 'mission', ...FALCO, radius: 3500, ceiling: 1500, assets: 'ships', at: [1750, 300], from: [-55, 50], bombersAt: 540, level: 380, coast: true,
  waves: [
    { fighters: [['i16', 5], ['cr32', 5]], ground: 3 },
    { fighters: [['bf109', 8]], bombers: ['ju52', 5] },
    { fighters: [['hurricane', 6], ['bf110', 3], ['bf110', 1, true]], ground: 5 },
    { fighters: [['fw190', 6], ['yak3', 5]], bombers: ['he111', 6] },
    { fighters: [['p38', 5], ['p51', 5], ['do335', 2, true]], bombers: ['ju87', 5] },
    { fighters: [['me262', 5], ['p51', 4], ['ho229', 3, true]], bombers: ['b17', 6] },
  ],
};
/** Foc's convoys come from the east, along the coast, for the port of Tarragona. */
const TARRAGONA: ArcadeRules = {
  mode: 'mission', ...FALCO, radius: 3700, ceiling: 1500, assets: 'none', at: [900, -1300], from: [-75, 10], bombersAt: 600, level: 420, city: true, gunsOnly: true, torpedoes: 2,
  road: [[3300, -700], [-2300, -2300]], leak: 3,
  waves: [
    { fighters: [['cr32', 5]], convoy: ['freighter', 'freighter', 'boat'] },
    { fighters: [['cr32', 4], ['bf109', 4]], convoy: ['freighter', 'freighter', 'destroyer', 'boat'] },
    { fighters: [['zero', 6], ['bf109', 2, true]], convoy: ['freighter', 'freighter', 'freighter', 'destroyer', 'boat', 'boat'] },
    { fighters: [['fw190', 6], ['bf110', 4]], convoy: ['freighter', 'freighter', 'freighter', 'destroyer', 'destroyer'] },
    { fighters: [['bf109g', 6], ['do335', 3], ['me262', 2, true]], convoy: ['cruiser', 'destroyer', 'destroyer', 'boat', 'boat'] },
  ],
};
/** An airfield on the plain beside the city: a runway, with everything else along one side of it. */
const STRIP: [number, number, number, number] = [-235, -2110, -0.08, 560];
const FIELD: NonNullable<ArcadeRules['base']> = (() => {
  const [x0, y0, way] = STRIP, c = Math.cos(way), s = Math.sin(way);
  const at = (kind: Force, along: number, aside: number, turn = 0): NonNullable<ArcadeRules['base']>[0] => [kind, Math.round(x0 + along * c - aside * s), Math.round(y0 + along * s + aside * c), way + turn];
  return [
    ...[-60, 0, 60].map((x) => at('hangar', x, 95, -Math.PI / 2)),
    ...[-150, -134, -118].flatMap((x) => [at('fuel', x, 100), at('fuel', x, 116)]),
    ...[110, 128, 146, 164, 182].map((x) => at('plane', x, 60, -Math.PI / 2)),
    at('gun', -260, 60), at('gun', 280, 90), at('gun', 20, 230), at('gun', 0, -170),
    at('flak', -210, -60), at('flak', 240, -40, 2),
    at('tank', -90, -110, 0.6), at('tank', 120, -130, 2.4),
    at('rockets', -190, 210, 1), at('rockets', 230, 220, 2.2),
  ];
})();
/** What else is brought up to defend it from these waves on: closer to what there is to bomb. */
const DUG_IN: [from: number, ...NonNullable<ArcadeRules['base']>[0]][] = (() => {
  const [x0, y0, way] = STRIP, c = Math.cos(way), s = Math.sin(way);
  return ([[2, 'flak', -90, 140, 0.4], [2, 'flak', 150, 105, 1.9], [3, 'gun', -170, 150, 0], [3, 'gun', 95, 150, 0], [4, 'flak', 30, 60, 2.6], [4, 'rockets', 60, 260, 1.2], [5, 'gun', -40, 170, 0]] as [number, Force, number, number, number][])
    .map(([n, kind, u, v, turn]) => [n, kind, Math.round(x0 + u * c - v * s), Math.round(y0 + u * s + v * c), way + turn]);
})();
/** Whoever defends it: hangars, tower and fuel, beside the runway. */
const YARD: [number, number, number][] = ([[0, 100], [105, 95], [-125, 105]] as const).map(([u, v]) => [Math.round(STRIP[0] + u * Math.cos(STRIP[2]) - v * Math.sin(STRIP[2])), Math.round(STRIP[1] + u * Math.sin(STRIP[2]) + v * Math.cos(STRIP[2])), STRIP[2] - Math.PI / 2]);
const GIRONA: ArcadeRules = {
  mode: 'mission', ...FALCO, radius: 3500, ceiling: 1900, assets: 'none', at: [-235, -2110], from: [-170, -60], bombersAt: 800, level: 620, city: true, inland: 9000, gunsOnly: true, bombs: 6, base: FIELD, runway: STRIP, sites: YARD,
  waves: [
    { fighters: [['cr32', 5]], raid: ['gun', 'flak'] },
    { fighters: [['cr32', 3], ['bf109', 5]], raid: ['fuel', 'plane'] },
    { fighters: [['bf110', 5], ['zero', 4]], raid: ['rockets', 'tank'], ground: 4 },
    { fighters: [['bf109g', 7], ['fw190', 2, true]], raid: ['hangar'] },
    { fighters: [['fw190', 6], ['do335', 3], ['me262', 2, true]], raid: ['hangar'], boss: 'me323' },
  ],
};
const common = {
  zone: 31 as const, simplified: '', sources: [] as [string, string][], attacker: BLUE,
  goal: { kind: 'destroy' as const, need: 1, what: 'waves cleared', minutes: 60 },
  target: [0, 0] as [number, number], groups: [], ground: [], flak: [],
};

export const ARENAS: Battle[] = [
  {
    ...common, id: 'barcelona', name: 'Battle of Barcelona', date: 'Mission · 6 waves', centre: [41.376, 2.194], arcade: BARCELONA,
    history: 'Red bombers are coming in from the sea for three supply ships anchored off Barcelona. Shoot them down before they reach the ships, over the real city in 3D. Lose all three ships, or your three aircraft, and it’s over.',
    orders: { rep: 'Protect the supply ships.', nat: '' },
  },
  {
    ...common, id: 'pedraforca', name: 'Pedraforca', date: 'Mission · 6 waves', centre: [42.2395, 1.7055], arcade: PEDRAFORCA,
    history: 'Hold the sky around the twin peaks and keep the bombers off the camp at the foot of the mountain. Fly low between the ridges for extra points.',
    orders: { rep: 'Protect the camp.', nat: '' },
  },
  {
    ...common, id: 'montserrat', name: 'Montserrat', date: 'Mission · 6 waves', centre: [41.602, 1.815], arcade: MONTSERRAT,
    history: 'The squadron’s airfield lies on the plain below the mountain, and the red bombers know it. Dive bombers come early, so be quick. The needles of rock are a good place to shake off whoever is behind you.',
    orders: { rep: 'Protect the airfield.', nat: '' },
  },
  {
    ...common, id: 'nuria', name: 'Vall de Núria', date: 'Mission · 6 waves', centre: [42.397, 2.153], arcade: NURIA,
    history: 'Three radars at the bottom of a deep valley, almost 2,000 m up and ringed by peaks of 2,900. The fighters are faster here from the start, and a giant transport comes last.',
    orders: { rep: 'Protect the radar station.', nat: '' },
  },
  {
    ...common, id: 'costabrava', name: 'Costa Brava', date: 'Mission · 6 waves', centre: [42.055, 3.205], arcade: COSTA_BRAVA,
    history: 'Three ships lie at anchor in the bay of l’Estartit, between the long beach and the Medes Islands. To the north, the cliffs of the Montgrí drop straight into the sea: hug them, and few will follow you. A Zeppelin comes last.',
    orders: { rep: 'Protect the supply ships.', nat: '' },
  },
  {
    ...common, id: 'delta', name: 'Ebro Delta', date: 'Mission · 6 waves', centre: [40.72, 0.862], arcade: DELTA,
    history: 'Rice fields, lagoons and beaches, and not a hill to hide behind. The ships wait off the mouth of the Ebro, and gunboats come for them from the first wave. The lower you fly, the better.',
    orders: { rep: 'Protect the supply ships.', nat: '' },
  },
  {
    ...common, id: 'tarragona', name: 'Tarragona', date: 'Mission · 5 waves', centre: [41.108, 1.256], arcade: TARRAGONA,
    history: 'Foc’s convoys come along the coast for the port of Tarragona, and your aircraft carries torpedoes. Come in low over the waves, side on to the ships, and let go when the circle turns green. The escort will throw everything at you, and a cruiser comes last.',
    orders: { rep: 'Sink the convoys before they reach port.', nat: '' },
  },
  {
    ...common, id: 'girona', name: 'Girona', date: 'Mission · 5 waves', centre: [41.985, 2.80], arcade: GIRONA,
    history: 'Foc has built an airfield on the plain beside Girona. Each wave has something there to destroy, from its guns to its hangars. As long as a hangar stands, fighters keep taking off from it: you choose what goes first. Fuel burns, and takes with it whatever is close.',
    orders: { rep: 'Raid the airfield, and leave no hangar standing.', nat: '' },
  },
  {
    ...common, id: 'barcelona-endless', name: 'Endless · Barcelona', date: 'As long as you last', centre: [41.376, 2.194], arcade: { ...BARCELONA, mode: 'endless' },
    history: 'Wave after wave, each harder: from biplanes to monoplanes, cannon fighters and jets, with bigger and bigger bombers. Every fifth wave brings an extra aircraft and a new ship.',
    orders: { rep: 'Survive, and keep the ships afloat.', nat: '' },
  },
  {
    ...common, id: 'pedraforca-endless', name: 'Endless · Pedraforca', date: 'As long as you last', centre: [42.2395, 1.7055], arcade: { ...PEDRAFORCA, mode: 'endless' },
    history: 'Wave after wave, each harder: from biplanes to monoplanes, cannon fighters and jets, with bigger and bigger bombers. Every fifth wave brings an extra aircraft and rebuilds part of the camp.',
    orders: { rep: 'Survive, and keep the camp standing.', nat: '' },
  },
  {
    ...common, id: 'montserrat-endless', name: 'Endless · Montserrat', date: 'As long as you last', centre: [41.602, 1.815], arcade: { ...MONTSERRAT, mode: 'endless' },
    history: 'Wave after wave, each harder: from biplanes to monoplanes, cannon fighters and jets, with bigger and bigger bombers. Every fifth wave brings an extra aircraft and rebuilds part of the airfield.',
    orders: { rep: 'Survive, and keep the airfield standing.', nat: '' },
  },
  {
    ...common, id: 'nuria-endless', name: 'Endless · Vall de Núria', date: 'As long as you last', centre: [42.397, 2.153], arcade: { ...NURIA, mode: 'endless' },
    history: 'Wave after wave, each harder: from biplanes to monoplanes, cannon fighters and jets, with bigger and bigger bombers. Every fifth wave brings an extra aircraft and rebuilds part of the radar station.',
    orders: { rep: 'Survive, and keep the radars standing.', nat: '' },
  },
  {
    ...common, id: 'costabrava-endless', name: 'Endless · Costa Brava', date: 'As long as you last', centre: [42.055, 3.205], arcade: { ...COSTA_BRAVA, mode: 'endless' },
    history: 'Wave after wave, each harder: from biplanes to monoplanes, cannon fighters and jets, with bigger and bigger bombers. Every fifth wave brings an extra aircraft and a new ship.',
    orders: { rep: 'Survive, and keep the ships afloat.', nat: '' },
  },
  {
    ...common, id: 'mallorca-endless', name: 'Endless · Mallorca', date: 'As long as you last', centre: [39.558, 3.365], arcade: MALLORCA,
    history: 'Wave after wave, each harder: from biplanes to monoplanes, cannon fighters and jets, with bigger and bigger bombers. Every fifth wave brings an extra aircraft and a new ship.',
    orders: { rep: 'Survive, and keep the ships afloat.', nat: '' },
  },
  {
    ...common, id: 'delta-endless', name: 'Endless · Ebro Delta', date: 'As long as you last', centre: [40.72, 0.862], arcade: { ...DELTA, mode: 'endless' },
    history: 'Wave after wave, each harder: from biplanes to monoplanes, cannon fighters and jets, with bigger and bigger bombers. Every fifth wave brings an extra aircraft and a new ship.',
    orders: { rep: 'Survive, and keep the ships afloat.', nat: '' },
  },
  {
    ...common, id: 'tarragona-endless', name: 'Endless · Tarragona', date: 'As long as you last', centre: [41.108, 1.256], arcade: { ...TARRAGONA, mode: 'endless', leak: 5 },
    history: 'Convoy after convoy on its way to the port, each with a stronger escort. It’s over when more than five ships have got through. Every fifth wave brings an extra aircraft, and one of those ships is forgiven.',
    orders: { rep: 'Survive, and sink the convoys.', nat: '' },
  },
  {
    ...common, id: 'girona-endless', name: 'Endless · Girona', date: 'As long as you last', centre: [41.985, 2.80], arcade: { ...GIRONA, mode: 'endless' },
    history: 'The airfield again and again: first its guns, then its fuel and aircraft, then the hangars. Every third wave it has been built anew, and every fifth brings an extra aircraft.',
    orders: { rep: 'Survive, and keep raiding the airfield.', nat: '' },
  },
  {
    ...common, id: 'rovira-endless', name: 'Endless · Turó de la Rovira', date: 'As long as you last', centre: [41.411, 2.172], arcade: { ...ROVIRA, mode: 'endless' },
    history: 'Four big guns and a machine gun on the hill with the best view of Barcelona, and wave after wave of aircraft. You don’t fly here: turn, aim ahead of them, and fire.',
    orders: { rep: 'Man the guns.', nat: '' },
  },
];

/** Real raids and battles over Catalonia, flown with the rules of the game: only aircraft of the time. */
const REPUBLIC: PlaneId[] = ['i15', 'i16'];
export const HISTORIC: Battle[] = [
  {
    ...common, id: 'hist-guixols', name: 'Sant Feliu de Guíxols, winter 1938', date: 'January–February 1938 · 4 waves', centre: [41.777, 3.035],
    history: 'Italian aircraft based in Mallorca raided the ports of the Costa Brava again and again. In January 1938 the alarm sounded in Sant Feliu de Guíxols every day. On the 22nd, about midday, three aircraft dropped ten bombs on the square and the town hall: 13 people were killed and 45 wounded. On 27 February the merchant ship Cabo Tres Forcas was hit in the port.',
    simplified: 'We found no record of fighters defending the town: your squadron, the escorts and the number of waves are invented, and so are the names of the ships. The houses are those from before 1939 that still stand, as the land registry has them, with others by guess where there are newer ones; their heights go by the number of floors. The old town hall and the towers of the monastery follow photos, with approximate heights. The guns are on Puig Gustinoi, where the town’s battery was, but the real ones could hardly reply: from mid-1937 it had three old bronze cannons, and its men fired at aircraft with rifles and a machine gun. That unit left in November 1937, and we don’t know what guns were there afterwards.',
    sources: [['Arxiu Municipal de Sant Feliu de Guíxols: la Guerra Civil', 'https://www.arxiumunicipal.guixols.cat/attachments/arxiu_guixols_jimenez_guerra_civil.pdf'], ['Estudis del Baix Empordà', 'https://raco.cat/index.php/EBE/article/download/365012/497485/588274']],
    orders: { rep: 'Defend the port of Sant Feliu.', nat: '' },
    // The battery on Puig Gustinoi.
    flak: [{ side: BLUE, at: [0.17, 1.66] }, { side: BLUE, at: [0.2, 1.65] }],
    arcade: {
      mode: 'mission', radius: 3300, ceiling: 1700, assets: 'ships', at: [150, -200], sites: [[20, 170, 0.32], [110, -260, 0.6], [440, -480, 0.95]], from: [-110, -40], bombersAt: 560, level: 520, planes: REPUBLIC, gunsOnly: true, friends: 4, old: true, coast: true, sun: [180, 28],
      waves: [
        { fighters: [['cr32', 3]], bombers: ['sm81', 3] },
        { fighters: [['cr32', 5]], ground: 3 },
        { fighters: [['cr32', 4]], bombers: ['sm79', 4] },
        { fighters: [['cr32', 5], ['cr32', 1, true]], bombers: ['sm79', 5] },
      ],
    },
  },
  {
    ...common, id: 'hist-mallorca', name: 'Mallorca: the landing, August 1936', date: '16 August–4 September 1936 · 4 waves', centre: [39.558, 3.365],
    history: 'On 16 August 1936 some thousands of militia under Captain Alberto Bayo landed between Porto Cristo and the Punta de n’Amer to take Mallorca back for the Republic. Ships of the mail line brought them, barges put them ashore, and flying boats of the navy, Savoia S.62s, held the sky. On the 19th three Italian Savoia S.55s bombed them. On the 27th three Fiat CR.32s and three Macchi flying boat fighters came by sea from Italy; the next morning they were in the air, and the sky changed hands. In early September three SM.81s joined them. On the night of 3 September the men went back on board and left the island.',
    simplified: 'You fly an I-15, which didn’t come to Spain until that autumn: here the Republic had only flying boats. The number of waves and of aircraft, and where each ship lies, are invented. Sources differ on the Macchis: M.41 for some, another type for others. The photos are of 1956.',
    sources: [['M. Aguilera Povedano: Italia en la Guerra Civil Española: Mallorca (UCM)', 'https://revistas.ucm.es/index.php/CHCO/article/download/66105/4564456552793/4564456577949'], ['Studia Historica (Universidad de Salamanca)', 'https://revistas.usal.es/uno/index.php/0213-2087/article/download/31383/29658/122229'], ['Wikipedia: Desembarco de Mallorca', 'https://es.wikipedia.org/wiki/Desembarco_de_Mallorca']],
    orders: { rep: 'Protect the ships of the landing.', nat: '' },
    flak: [{ side: BLUE, at: [1.35, -0.1] }, { side: BLUE, at: [0.7, 0.1] }],
    arcade: {
      mode: 'mission', radius: 3900, ceiling: 1700, assets: 'ships', at: [1200, 100], sites: [[1560, 560, 1.15], [1130, -480, 0.95], [900, 40, 2.9]], from: [150, 215], bombersAt: 560, level: 520, planes: ['i15'], gunsOnly: true, friends: 4, old: true, coast: true,
      fleet: [['liner', 1, 'Ciudad de Mahón', [50, 7]], ['liner', 2, 'Ciudad de Cádiz', [50, 7]], ['barge', 1, 'Barge K-26', [16, 3.5]]], guard: [['destroyer', 2250, 60, 1.2]],
      waves: [
        { fighters: [['m41', 3]], bombers: ['s55', 3] },
        { fighters: [['m41', 3], ['cr32', 2]], bombers: ['s55', 4] },
        { fighters: [['cr32', 4], ['m41', 3]], bombers: ['s55', 4] },
        { fighters: [['cr32', 5], ['cr32', 1, true]], bombers: ['sm81', 5] },
      ],
    },
  },
  {
    ...common, id: 'hist-vilanova', name: 'Vilanova, February 1938', date: '4–7 February 1938 · 4 waves', centre: [41.217, 1.7262],
    history: 'The Pirelli works of Vilanova i la Geltrú made electric cable and rubber, and in the war they worked for the Republic. On 4 February 1938 Heinkel 59 floatplanes of the Condor Legion, based in Mallorca, bombed them; Amàlia Albà, a worker aged 21, was killed as she left work. The station and the works were bombed again the next day, and the works once more on the 7th. The raids on the town killed 17 people up to January 1939. On the 21st of that month, hours before Franco’s troops arrived, the retreating Republicans blew the works up.',
    simplified: 'We found no record of fighters defending the town: your squadron, the escorts and the number of waves are invented. The east side of the works follows photos and a postcard from before the war, with approximate heights and invented signs. The west side and the covered bridge over the rambla are of 1939–44: in 1938 there were fields there. The houses are those from before 1956 that still stand, as the land registry has them, with a few by guess. The roofs of other factories and the heights of the church are a guess.',
    sources: [['Albert Tubau: La Pirelli i Vilanova i la Geltrú, una història compartida', 'https://alberttubau.cat/wp-content/uploads/La-Pirelli-i-Vilanova-4.pdf'], ['Crònica de la Guerra Civil a Vilanova i la Geltrú', 'https://guerracivilvilanova.wordpress.com/wp-content/uploads/2012/08/crc3b2nica-de-la-guerra-civil-a-vilanova-i-la-geltrc3ba.pdf']],
    orders: { rep: 'Defend the Pirelli works.', nat: '' },
    flak: [{ side: BLUE, at: [-0.35, -0.02] }, { side: BLUE, at: [0.62, 0] }],
    arcade: {
      mode: 'mission', radius: 3300, ceiling: 1700, assets: 'factory', at: [40, 60], from: [-110, -20], bombersAt: 560, level: 520, planes: REPUBLIC, gunsOnly: true, friends: 4, old: true, coast: true, sun: [187, 32],
      waves: [
        { fighters: [['cr32', 3]], bombers: ['he59', 3] },
        { fighters: [['cr32', 5]], bombers: ['he59', 3] },
        { fighters: [['cr32', 4]], bombers: ['he59', 4], ground: 3 },
        { fighters: [['cr32', 5], ['cr32', 1, true]], bombers: ['he59', 5] },
      ],
    },
  },
  {
    ...common, id: 'hist-amposta', name: 'Amposta, March 1938', date: '10 March 1938 · 4 waves', centre: [40.7147, 0.581],
    history: 'The suspension bridge of Amposta, 134 metres long between two stone arches, carried the coast road over the Ebro. Italian aircraft attacked it, and on 10 March 1938 incendiary bombs destroyed it. It opened again in October 1939, and still stands.',
    simplified: 'We don’t know whether anyone defended it from the air that day: the fighters on both sides are invented. The bridge is drawn from its measurements; the photos, of 1956, show the one that was rebuilt.',
    sources: [['Wikipedia: Puente colgante de Amposta', 'https://es.wikipedia.org/wiki/Puente_colgante_de_Amposta']],
    orders: { rep: 'Save the bridge.', nat: '' },
    flak: [{ side: BLUE, at: [-0.35, 0.35] }, { side: BLUE, at: [0.4, -0.3] }],
    arcade: {
      night: '1938-03-10',
      mode: 'mission', radius: 3300, ceiling: 1600, assets: 'suspension', at: [60, 22], sites: [[60, 22, 0.958]], from: [-50, 30], bombersAt: 520, level: 460, planes: REPUBLIC, gunsOnly: true, old: true, inland: 6000,
      waves: [
        { fighters: [['cr32', 4]], bombers: ['sm79', 3] },
        { fighters: [['cr32', 6], ['cr32', 1, true]] },
        { fighters: [['cr32', 5]], bombers: ['sm81', 5] },
        { fighters: [['cr32', 6], ['cr32', 2, true]], bombers: ['sm79', 5] },
      ],
    },
  },
  {
    ...common, id: 'hist-barcelona', name: 'Barcelona, March 1938', date: '16–18 March 1938 · 5 waves', centre: [41.376, 2.194],
    history: 'Italian bombers based in Mallorca raided Barcelona many times between 1937 and 1939. In the worst raids, from 16 to 18 March 1938, SM.79s and SM.81s came every few hours for three days and killed around a thousand people. They came in fast from the sea, and the I-15s and I-16s often arrived too late. This time, be there before them.',
    simplified: 'The bombs fell on the city itself; here you defend three ships off the port. The fighters that escort the bombers are added for the game, and the city is today’s.',
    sources: [['Wikipedia: Bombing of Barcelona', 'https://en.wikipedia.org/wiki/Bombing_of_Barcelona'], ['Il Post: Quando gli italiani bombardarono Barcellona', 'https://www.ilpost.it/2013/03/17/quando-gli-italiani-bombardarono-barcellona/']],
    orders: { rep: 'Stop the bombers from Mallorca.', nat: '' },
    flak: [{ side: BLUE, at: [-1.4, 0.2] }, { side: BLUE, at: [-0.6, 1.1] }, { side: BLUE, at: [0.5, 1.6] }],
    arcade: {
      night: '1938-03-16',
      ...BARCELONA, foes: undefined, planes: REPUBLIC, gunsOnly: true,
      waves: [
        { fighters: [['cr32', 3]], bombers: ['sm81', 3] },
        { fighters: [['cr32', 4]], bombers: ['sm79', 4] },
        { fighters: [['cr32', 5]], bombers: ['sm81', 6] },
        { fighters: [['cr32', 5], ['cr32', 1, true]], bombers: ['sm79', 6] },
        { fighters: [['cr32', 6], ['cr32', 2, true]], bombers: ['sm79', 8] },
      ],
    },
  },
  {
    ...common, id: 'hist-rovira', name: 'Turó de la Rovira, 1938', date: 'Spring of 1938 · 5 waves', centre: [41.411, 2.172],
    history: 'After the first raids, an anti-aircraft battery was built on the highest hill of the Carmel, 262 metres up, with the whole city at its feet. It was ready in early 1938, with four Vickers 105 mm guns and a machine gun. It fired until the end of the war in Barcelona, in January 1939. People later lived among its walls, and today everyone goes up there for the view.',
    simplified: 'Not a recorded raid: the railway targets, the escort and the number of aircraft are invented. The real guns reached much higher, against bombers that flew at thousands of metres; here everything happens closer. The city is today’s.',
    sources: [['MUHBA: the anti-aircraft battery of the Turó de la Rovira', 'https://barcelona.cat/museuhistoria/en/muhba-turo-de-la-rovira/51-active-defence-civil-war-anti-aircraft-battery'], ['MUHBA: guide to the defence of Barcelona', 'https://ajuntament.barcelona.cat/museuhistoria/sites/default/files/guiadefensa.pdf']],
    orders: { rep: 'Man the guns: keep the bombers off the railways.', nat: '' },
    flak: [],
    arcade: {
      ...ROVIRA, time: 'dusk', passes: 200,
      waves: [
        { fighters: [['cr32', 2]], bombers: ['sm81', 3] },
        { fighters: [['cr32', 4]], bombers: ['sm79', 4] },
        { fighters: [['cr32', 5]], bombers: ['sm81', 6] },
        { fighters: [['cr32', 6], ['cr32', 1, true]], bombers: ['sm79', 6] },
        { fighters: [['cr32', 7], ['cr32', 2, true]], bombers: ['sm79', 8] },
      ],
    },
  },
  {
    ...common, id: 'hist-segre', name: 'Balaguer, May 1938', date: '22–29 May 1938 · 4 waves', centre: [41.7687, 0.7858],
    history: 'In April 1938 Franco’s troops crossed the Segre and held on to a bridgehead at Balaguer, on the way to Barcelona. On 22 May the Republican army attacked to throw them back, with tanks and some eighty aircraft. It failed after a week, but the road that fed the bridgehead was worth fighting for.',
    simplified: 'You carry four small bombs, and new ones are ready every few seconds. We found no record of this attack on a column: the offensive is real, the lorries are invented. The road is the one seen in the photos of 1956.',
    sources: [['Wikipedia: Balaguer Offensive', 'https://en.wikipedia.org/wiki/Balaguer_Offensive']],
    orders: { rep: 'Destroy the lorries before they reach Balaguer.', nat: '' },
    flak: [{ side: RED, at: [1.3, 1.6] }],
    arcade: {
      night: '1938-05-22',
      mode: 'mission', radius: 3300, ceiling: 1900, assets: 'none', at: [300, 100], from: [150, 220], bombersAt: 650, level: 620, planes: REPUBLIC, gunsOnly: true, old: true, bombs: 4, leak: 12,
      road: [[-1640, -1990], [-1270, -1340], [-838, -845], [-282, -474], [274, 20], [460, 175], [830, 453], [1140, 670], [1290, 978], [1450, 1500], [1480, 2000]],
      waves: [
        { fighters: [['cr32', 4]], column: 6 },
        { fighters: [['cr32', 6]], column: 8, ground: 3 },
        { fighters: [['cr32', 4], ['bf109', 4]], column: 9 },
        { fighters: [['bf109', 7], ['bf109', 1, true]], column: 12, ground: 3 },
      ],
    },
  },
  {
    ...common, id: 'hist-senia', name: 'La Sénia, summer 1938', date: 'Summer of 1938 · 5 waves', centre: [40.6255, 0.3083],
    history: 'Franco’s troops took the airfield of La Sénia in April 1938 and it became a main base of the Condor Legion, with its Bf 109s, He 111s and the first Stukas. The Republic’s fast bombers were the Tupolev SB-2s, known as Katiuskas. By 1938 the Bf 109s could catch them, and they needed an escort.',
    simplified: 'We found no record of a raid like this one, only that a Katiuska was shot down over La Sénia. The field is in its real place, still to be seen in the photos of 1956; the buildings are not.',
    sources: [['Diari de Tarragona: el Túpolev SB-2 a la Sénia', 'https://www.diaridetarragona.com/ebre/57401/el-tupolev-sb-2-cobra-forma-a-la-senia-20181206-0010-drdt201812060010.html'], ['Wikipedia: Tupolev SB', 'https://en.wikipedia.org/wiki/Tupolev_SB']],
    orders: { rep: 'Help the Katiuskas destroy the airfield: escort them, or be a gunner in one.', nat: '' },
    flak: [{ side: RED, at: [0.6, 0.6] }, { side: RED, at: [-0.5, -0.4] }],
    arcade: {
      mode: 'mission', radius: 3300, ceiling: 2100, assets: 'airfield', at: [0, 0], sites: [[-280, -150, 0.8], [100, 300, 0.8], [200, -300, 0.8]], from: [15, 75], bombersAt: 860, level: 880, planes: [...REPUBLIC, 'sb2'], gunsOnly: true, old: true, strike: 4,
      waves: [
        { fighters: [['cr32', 5]] },
        { fighters: [['bf109', 6]] },
        { fighters: [['bf109', 5], ['cr32', 4]] },
        { fighters: [['bf109', 8], ['bf109', 1, true]] },
        { fighters: [['bf109', 9], ['bf109', 2, true]] },
      ],
    },
  },
  {
    ...common, id: 'hist-campredo', name: 'Campredó, 25 July 1938', date: '25 July 1938 · 5 waves', centre: [40.737, 0.5725],
    history: 'While the Republican army crossed the Ebro farther up, the XIV International Brigade, most of them French and Belgian, tried to cross here, near Amposta, to draw troops away. They started in the dark. After eighteen hours the attempt had failed, with huge losses: more than 1,600 dead, according to local sources.',
    simplified: 'We found nothing about aircraft at this crossing, nor about bridges like these: both are invented. The night, the dawn and the place are real.',
    sources: [['Wikipedia: Battle of the Ebro', 'https://en.wikipedia.org/wiki/Battle_of_the_Ebro'], ['Ebre Digital', 'https://ebredigital.cat/?p=53787']],
    orders: { rep: 'Cover the crossing until daylight.', nat: '' },
    flak: [{ side: BLUE, at: [0.5, 0.4] }],
    arcade: {
      night: '1938-07-25',
      mode: 'mission', radius: 3400, ceiling: 1700, assets: 'bridges', at: [-95, 0], sites: [[-285, 900, 0.19], [-95, 0, 0.19], [62, -900, 0.19]], from: [150, 230], bombersAt: 560, level: 520, planes: REPUBLIC, gunsOnly: true, friends: 6, old: true, inland: 6000, time: 'night', passes: 170,
      waves: [
        { fighters: [['cr32', 3]], bombers: ['sm81', 3] },
        { fighters: [['cr32', 6]], ground: 4 },
        { fighters: [['cr32', 5], ['bf109', 2]], bombers: ['ju87', 4] },
        { fighters: [['bf109', 6], ['bf109', 1, true]], ground: 6 },
        { fighters: [['cr32', 6], ['bf109', 4], ['bf109', 1, true]], bombers: ['he111', 6] },
      ],
    },
  },
  {
    ...common, id: 'hist-ebro', name: 'The Ebro, summer 1938', date: 'July–November 1938 · 5 waves', centre: [41.105, 0.64],
    history: 'On the night of 25 July 1938 the Republican army crossed the Ebro. Everything it needed came over pontoon bridges, bombed day after day and repaired by night. Above them the war’s largest air battles were fought, sometimes with a hundred aircraft or more: I-15s and I-16s against Fiat CR.32s and Bf 109s.',
    simplified: 'A day like many others by Móra d’Ebre, not a recorded action. The places of the bridges are approximate.',
    sources: [['Wikipedia: Battle of the Ebro', 'https://en.wikipedia.org/wiki/Battle_of_the_Ebro'], ['HistoryNet: Messerschmitt Bf 109', 'https://www.historynet.com/messerschmitt-bf-109.htm']],
    orders: { rep: 'Keep the bridges standing.', nat: '' },
    flak: [{ side: BLUE, at: [-0.1, 1.5] }, { side: BLUE, at: [0.5, -0.9] }],
    arcade: {
      mode: 'mission', radius: 3500, ceiling: 2000, assets: 'bridges', at: [-190, 730], sites: [[-320, 2000, -0.2], [-420, 1200, 0], [170, -1000, 0.35]], from: [145, 215], bombersAt: 620, level: 720, planes: REPUBLIC, gunsOnly: true, friends: 11, old: true,
      waves: [
        { fighters: [['cr32', 14]] },
        { fighters: [['cr32', 9], ['bf109', 5]], bombers: ['ju87', 4] },
        { fighters: [['bf109', 12], ['bf109', 2, true]], ground: 6 },
        { fighters: [['cr32', 10], ['bf109', 7]], bombers: ['he111', 6] },
        { fighters: [['cr32', 11], ['bf109', 8], ['bf109', 3, true]], bombers: ['sm79', 6] },
      ],
    },
  },
  {
    ...common, id: 'hist-penedes', name: 'Penedès, November 1938', date: '5 November 1938 · 5 waves', centre: [41.322, 1.665],
    history: 'Four Republican airfields around Vilafranca, Els Monjos, Santa Oliva, Sabanell and Pacs, were so close together that they were known as the Vesper de la Gloriosa, the wasps’ nest of the Republican air force. Their fighters defended the coast and flew to the Ebro. On 5 November 1938, with the battle of the Ebro nearly lost, a large raid came for the nest itself.',
    simplified: 'One airfield stands for all four, on flat ground west of Els Monjos: we don’t know its exact place. Which aircraft came in each wave is invented.',
    sources: [['femturisme: El Vesper de la Gloriosa', 'https://femturisme.cat/ca/rutes/el-vesper-de-la-gloriosa'], ['Diari de Tarragona: Santa Oliva', 'https://www.diaridetarragona.com/costa/160110/82-anos-del-ataque-al-campo-de-aviacion-de-santa-oliva-20201105-0021-fidt202011050021.html']],
    orders: { rep: 'Defend the wasps’ nest.', nat: '' },
    flak: [{ side: BLUE, at: [-0.7, 0.5] }],
    arcade: {
      night: '1938-11-05',
      mode: 'mission', radius: 3300, ceiling: 2000, assets: 'airfield', at: [-1030, 180], sites: [[-1100, 480, 0.5], [-950, 180, 0.3], [-1050, -130, -0.3]], parked: [-800, 60, 1.4], from: [170, 235], bombersAt: 720, level: 780, planes: REPUBLIC, gunsOnly: true, old: true,
      waves: [
        { fighters: [['cr32', 7]] },
        { fighters: [['cr32', 4], ['bf109', 3]], bombers: ['sm79', 4] },
        { fighters: [['bf109', 7], ['bf109', 1, true]] },
        { fighters: [['cr32', 6], ['bf109', 3]], bombers: ['he111', 5] },
        { fighters: [['bf109', 7], ['bf109', 2, true]], bombers: ['sm79', 6] },
      ],
    },
  },
  {
    ...common, id: 'hist-nit', name: 'Barcelona by night, winter 1938', date: 'December 1938 · 4 waves', centre: [41.376, 2.194],
    history: 'Many raids on Barcelona came at night, when there was little to stop them: the city went dark, searchlights looked for the bombers and a few I-15s went up to find them. From November 1938 the night fighters were led by José Falcó, after Walter Katz, their leader until then, was shot down.',
    simplified: 'Not a recorded night. The night fighters flew alone or in pairs, and here you have three friends; the bombers had no escort. As in March, you defend ships, and the city is today’s, with its lights on; then it was blacked out.',
    sources: [['Wikipedia: José Falcó Sanmartín', 'https://en.wikipedia.org/wiki/Jos%C3%A9_Falc%C3%B3_Sanmart%C3%ADn'], ['Wikipedia: Bombing of Barcelona', 'https://en.wikipedia.org/wiki/Bombing_of_Barcelona']],
    orders: { rep: 'Follow the searchlights and stop the bombers.', nat: '' },
    flak: [{ side: BLUE, at: [-1.4, 0.2] }, { side: BLUE, at: [-0.6, 1.1] }, { side: BLUE, at: [0.5, 1.6] }],
    arcade: {
      ...BARCELONA, foes: undefined, planes: ['i15'], gunsOnly: true, friends: 3, time: 'night',
      waves: [
        { fighters: [['cr32', 2]], bombers: ['sm81', 3] },
        { fighters: [['cr32', 3]], bombers: ['sm81', 4] },
        { fighters: [['cr32', 4]], bombers: ['sm79', 4] },
        { fighters: [['cr32', 4], ['cr32', 1, true]], bombers: ['sm81', 6] },
      ],
    },
  },
  {
    ...common, id: 'hist-vilajuiga', name: 'Vilajuïga, February 1939', date: '6 February 1939 · 4 waves', centre: [42.333, 3.078],
    history: 'Barcelona has fallen and the last Republican aircraft in Catalonia, some thirty of them, are at Vilajuïga, ready to leave for France. At dawn on 6 February 1939 Bf 109s surprise them on the ground. Only four get into the air. One of the pilots, José Falcó, is credited with two of the attackers. It was one of the last air combats of the war in Catalonia.',
    simplified: 'You take off with three friends, as few as there were. The bombers of the third wave are invented, and the airfield’s exact place is approximate.',
    sources: [['Wikipedia: José Falcó Sanmartín', 'https://en.wikipedia.org/wiki/Jos%C3%A9_Falc%C3%B3_Sanmart%C3%ADn'], ['Gran Enciclopèdia Catalana: Josep Maria Falcó', 'https://www.enciclopedia.cat/gran-enciclopedia-catalana/josep-maria-falco-i-sanmarti']],
    orders: { rep: 'Four against the Condor Legion: hold the airfield.', nat: '' },
    flak: [],
    arcade: {
      night: '1939-02-06',
      mode: 'mission', radius: 3300, ceiling: 1900, assets: 'airfield', at: [-740, -870], sites: [[-600, -620, 0.4], [-930, -900, 0.2], [-600, -1090, -0.2]], parked: [-560, -900, 1.5], from: [215, 285], bombersAt: 560, level: 640, planes: REPUBLIC, gunsOnly: true, friends: 3, old: true, time: 'dawn',
      waves: [
        { fighters: [['bf109', 4]] },
        { fighters: [['bf109', 5], ['bf109', 1, true]] },
        { fighters: [['bf109', 5]], bombers: ['he111', 4] },
        { fighters: [['bf109', 6], ['bf109', 2, true]] },
      ],
    },
  },
];

/** What a mission of the campaign brings if it is won; for the other side, its own two types. */
export interface Reward {
  cr32?: number;
  bf109?: number;
  i15?: number;
  i16?: number;
  /** New pilots. */
  pilots?: number;
  /** The wounded are well again at once. */
  rest?: boolean;
}
/** The campaign (campaign.ts): one of the missions in each stage. */
export const STAGES: { id: string; reward: Reward }[][] = [
  [{ id: 'camp-guixols', reward: { i15: 4 } }, { id: 'camp-amposta', reward: { i16: 3 } }],
  [{ id: 'camp-barcelona', reward: { i16: 5, pilots: 1 } }, { id: 'camp-rovira', reward: { i15: 2, rest: true } }],
  [{ id: 'camp-segre', reward: { i15: 3, pilots: 1 } }, { id: 'camp-senia', reward: { i16: 6 } }],
  [{ id: 'camp-ebro', reward: { i16: 5, pilots: 1 } }, { id: 'camp-campredo', reward: { i15: 6 } }],
  [{ id: 'camp-penedes', reward: { i16: 4, rest: true } }, { id: 'camp-nit', reward: { i15: 5 } }],
  [{ id: 'camp-vilajuiga', reward: {} }],
];
/** Its missions: the historical ones, with only the aircraft of the squadron, and fewer enemies where it can't fill the sky. */
export const CAMPAIGN: Battle[] = STAGES.flat().map(({ id }) => {
  const b = HISTORIC.find((h) => h.id === id.replace('camp-', 'hist-'))!, a = b.arcade!, fewer = (a.friends ?? 0) > 8 ? 0.65 : 1;
  return {
    ...b, id,
    arcade: { ...a, planes: a.post ? a.planes : a.planes!.filter((p) => p !== 'sb2'), friends: Math.min(8, a.friends ?? 5), waves: a.waves!.map((w) => ({ ...w, fighters: w.fighters.map(([p, n, ace]): Wave['fighters'][0] => [p, Math.ceil(n * fewer), ace]) })) },
  };
});
/** All of them for whoever flies on the other side. */
export const RED_ARENAS = ARENAS.map(turn), RED_HISTORIC = HISTORIC.map(turn), RED_CAMPAIGN = CAMPAIGN.map(turn);
/** A friend with a name in the campaign. */
export interface CrewMember {
  name: string;
  /** Experience: 0 novice … 3 ace. */
  rank: number;
  /** What they are good at. */
  gift: Gift;
  fate: 'ok' | 'hurt' | 'lost';
  kills: number;
  plane: Plane | null;
}
export type Gift = 'eyes' | 'aim' | 'tough' | 'lucky' | 'guard' | 'quick';

/** Quick fights: only the place is fixed; the menu asks for the rest. */
const quickAt = (id: string, name: string, centre: [number, number], area: Pick<ArcadeRules, 'radius' | 'ceiling' | 'level' | 'city' | 'coast' | 'inland'>): Battle => ({
  ...common, id: `quick-${id}`, name, date: 'Quick fight', centre,
  arcade: { mode: 'quick', assets: 'none', at: [0, 0], from: [0, 0], bombersAt: area.level, ...area },
  history: 'No waves and nothing to protect: everyone is in the air from the start. You have three aircraft.',
  orders: { rep: '', nat: '' },
});
export const QUICK: Battle[] = [
  quickAt('barcelona', 'Barcelona', [41.386, 2.18], { radius: 3600, ceiling: 1500, level: 450, city: true }),
  quickAt('pedraforca', 'Pedraforca', [42.2395, 1.7055], { radius: 2900, ceiling: 3300, level: 2250 }),
  quickAt('montserrat', 'Montserrat', [41.602, 1.815], { radius: 3200, ceiling: 2300, level: 1300 }),
  quickAt('nuria', 'Vall de Núria', [42.397, 2.153], { radius: 3400, ceiling: 4000, level: 2850 }),
  quickAt('costabrava', 'Costa Brava', [42.055, 3.205], { radius: 3500, ceiling: 1700, level: 480, coast: true }),
  quickAt('mallorca', 'Mallorca', [39.558, 3.365], { radius: 3900, ceiling: 1700, level: 480, coast: true }),
  quickAt('delta', 'Ebro Delta', [40.72, 0.862], { radius: 3500, ceiling: 1500, level: 380, coast: true }),
  quickAt('tarragona', 'Tarragona', [41.108, 1.256], { radius: 3700, ceiling: 1500, level: 420, city: true }),
  quickAt('girona', 'Girona', [41.985, 2.80], { radius: 3500, ceiling: 1900, level: 620, city: true, inland: 9000 }),
];

const MISSION: Wave[] = [
  { fighters: [['cr32', 6], ['i15', 4]] },
  { fighters: [['i15', 6], ['i16', 3]], bombers: ['sm81', 3] },
  { fighters: [['i16', 9], ['bf109', 2, true]], bombers: ['ju87', 4], ground: 5 },
  { fighters: [['bf109', 9], ['zero', 4]], bombers: ['sm79', 5] },
  { fighters: [['fw190', 6], ['bf109g', 7], ['yak3', 3, true]], ground: 7 },
  { fighters: [['p51', 5], ['do335', 3], ['me262', 4, true]], bombers: ['b17', 5] },
];

/** Fighters of each wave, older and newer; from the last one on, the last three take turns. */
const LADDER: PlaneId[][] = [
  ['cr32', 'i15'], ['i15', 'cr32'], ['i15', 'i16'], ['i16', 'i15'], ['i16', 'bf109'], ['i16', 'zero'], ['bf109', 'spitfire'], ['zero', 'bf109g'], ['spitfire', 'fw190'], ['bf109g', 'yak3'],
  ['hurricane', 'bf110'], ['fw190', 'me262'], ['p47', 'fw190'], ['do335', 'p51'], ['p38', 'me262'], ['do335', 'he162'], ['me262', 'ho229'],
];
const BOMBERS: PlaneId[] = ['sm81', 'ju52', 'sm79', 'he111', 'b17'];

/** Red fighters of a quick fight: a match for the player's. */
const RIVALS: Record<string, PlaneId[]> = {
  i15: ['cr32', 'i15', 'i16'], cr32: ['i15', 'cr32', 'i16'], i16: ['i16', 'cr32', 'bf109'], bf109: ['zero', 'bf109', 'spitfire'],
  hurricane: ['bf109', 'bf110', 'zero'], bf110: ['hurricane', 'spitfire', 'bf109g'], p47: ['fw190', 'bf109g', 'me262'], he162: ['p51', 'p47', 'me262'],
  f4u: ['zero', 'bf109g', 'fw190'], ho229: ['me262', 'p51', 'do335'],
  spitfire: ['bf109g', 'zero', 'fw190'], fw190: ['spitfire', 'yak3', 'p51'], me262: ['p51', 'me262', 'do335'], mosquito: ['bf109g', 'fw190', 'do335'],
  zero: ['p38', 'f4u', 'p51'], yak3: ['bf109g', 'fw190', 'yak3'], bf109g: ['yak3', 'spitfire', 'p51'], p51: ['bf109g', 'fw190', 'me262'], p38: ['zero', 'bf109g', 'fw190'], do335: ['p51', 'do335', 'me262'],
};
export const quickTypes = (mine: PlaneId): PlaneId[] => RIVALS[mine] ?? RIVALS.bf109;
/** Half of the first type, and the rest of the others; one in eight is an ace. */
function quickWave(mine: PlaneId, reds: number): Wave {
  const [a, b, c] = quickTypes(mine), aces = Math.floor(reds / 8), second = Math.floor((reds - aces) * 0.45);
  return { fighters: ([[a, reds - aces - second], [b, second], [c, aces, true]] as Wave['fighters']).filter((f) => f[1] > 0) };
}

/** The n-th wave (from 1) of the endless mode. */
export function endlessWave(n: number): Wave {
  const [old, young] = LADDER[n <= LADDER.length ? n - 1 : LADDER.length - 3 + ((n - LADDER.length - 1) % 3)];
  // Every tenth wave: a boss with a small escort.
  if (n % 10 === 0) return { fighters: [[old, 5], [young, Math.min(5, 2 + n / 10), true]], boss: n % 20 === 10 ? 'me323' : 'zeppelin' };
  const raid = n % 3 === 0 || (n > 10 && n % 2 === 0);
  const count = Math.min(24, 9 + n) - (raid ? 2 : 0), aces = Math.min(6, Math.floor(n / 2.5)), later = Math.min(count - aces, Math.floor((count - aces) * (n % 2 ? 0.35 : 0.7)));
  const ground = n % 4 === 0 ? Math.min(9, 4 + Math.floor(n / 8)) : undefined;
  const fighters: Wave['fighters'] = [[old, count - aces - later], [young, later], [young, aces, true]];
  // Rocket fighters join in after the first boss.
  if (n > 10 && n % 2) fighters.push(['me163', Math.min(5, 2 + Math.floor((n - 11) / 4))]);
  return {
    ground,
    fighters: fighters.filter((f) => f[1] > 0),
    bombers: raid ? n % 6 === 0 ? ['ju87', Math.min(8, 3 + Math.floor(n / 6))] : [BOMBERS[Math.min(3, Math.floor((n - 1) / 4.5))], Math.min(7, 2 + Math.ceil(n / 4))] : undefined,
  };
}

/** Endless, where there is something to sink or to raid instead of something to defend. */
function errand(rules: ArcadeRules, n: number): Wave {
  const w = endlessWave(n);
  if (!rules.torpedoes && !rules.base) return w;
  // Fewer fighters: there is more to do, and it shoots too.
  const fighters = w.fighters.map(([p, count, ace]): Wave['fighters'][0] => [p, Math.max(1, Math.round(count * 0.6)), ace]), at = (list: Force[], from: number, every: number, most: number) => Array.from({ length: THREE.MathUtils.clamp(1 + Math.floor((n - from) / every), 0, most) }, () => list).flat();
  if (rules.base) return { ...w, fighters, bombers: undefined, raid: ([['gun', 'flak', 'rockets'], ['fuel', 'plane', 'tank'], ['hangar']] as Force[][])[(n - 1) % 3] };
  return { ...w, fighters, bombers: undefined, ground: undefined, convoy: [...at(['freighter'], 0, 3, 4), ...(n % 6 === 0 ? ['cruiser' as const] : []), ...at(['destroyer'], 2, 5, 3), ...at(['boat'], 1, 4, 3)] };
}
/** The n-th wave (from 1) of a mission or of the endless mode; none after the last one. */
export function waveOf(rules: ArcadeRules, n: number): Wave | undefined {
  const w = rules.mode === 'endless' ? errand(rules, n) : rules.mode === 'mission' ? (rules.waves ?? MISSION)[n - 1] : undefined;
  return w && facing(w, rules);
}
/** Attacks: the bombers that fly with the player in a wave. */
export const strikeType = (rules: ArcadeRules, n: number): PlaneId[] => (rules.strike && waveOf(rules, n) ? [waveOf(rules, n)!.strike?.[0] ?? 'sb2'] : []);
/** Enemy types of a wave (from 1); none after the last one. */
export function waveTypes(rules: ArcadeRules, n: number): PlaneId[] {
  const w = waveOf(rules, n);
  return w ? [...new Set([...[...w.fighters, ...(w.hunters ?? [])].map((f) => f[0]), ...(w.bombers ? [w.bombers[0]] : []), ...(w.boss ? [w.boss] : [])])] : [];
}

const SQUADRON = 5; // friends flying with the player
const FLIGHT = 6; // fighters per group in massive fights
/** Computer pilots stay in the outer fifth of the area no longer than this (s). */
const LINGER = 5;
/** Quick fights: aircraft in the air at once; the rest arrive in flights as others fall, every so many seconds. */
const AIRBORNE = lite ? 40 : 100, ARRIVALS = 2.5;
/** The dorsal gun of the SB-2, when the player fires it. */
/** Guns of an anti-aircraft battery. */
const BATTERY = 4;
const turned = new THREE.Euler();
const TURRET = { rate: 20, damage: 2.1, speed: 850 };
const miss = new THREE.Vector3();
const NOT_GUNNER = ['speed', 'turn', 'boost', 'daring', 'proof'];
/** Nor these at an anti-aircraft battery. */
const NOT_POST = ['regen', 'leech', 'wingman', 'life'];
/** Upgrades that mean nothing with realistic flight. */
const ARCADE_ONLY = ['barrels', 'sight', 'daring'];
const LORRY = 19, SHIP = 14, STEAM = 5; // m/s
const RELIEF = 18; // s until a lost friend is replaced
const BREAK = 5; // s between waves
const CHOICES = 3; // upgrades to choose from
const ICING = 28; // s until the ice is as thick as it gets
const VAPOUR = 480; // m below the ceiling where aircraft leave a trail
const CLOUDS = 420; // m below the ceiling where lightning strikes
const COMBO_TIME = 10; // s to get the next kill
const COMBO_MAX = 5;
/** Skill of the player's team in quick fights: the menu only changes the enemy's. */
const FRIENDS = 0.5;
/** Quick fights, between computer pilots of average skill. Share of the damage, how far off they shoot, and
 * the chance that a hit breaks the part, per point of damage (per bullet, the fastest-firing guns would win every fight): without it nobody falls until all are worn down, and then the larger team
 * wins without a loss. `gang` = most pilots after the same one, besides the first. */
export const EVEN = { teams: { grip: 0.3, miss: 0.04, lucky: 1 / 270, gang: 2 }, all: { grip: 0.15, miss: 0.014, lucky: 0 } };
/** Better pilots shoot closer. */
const spread = (skill: number): number => 1.4 - 0.8 * skill;
/** Wings (true) or fuselage of each of two aircraft. */
const BARS = [[true, true], [true, false], [false, true], [false, false]] as const;
const REAL_EASE = 0.3, REARM = 40; // m, and s without ammunition
/** What is left of the player's bullets against fighters; not in quick fights, where these take more. */
const BURST = 0.5;
const EASE = 1.6; // m, how much larger targets are for the player
const LOW = 35; // m above the ground
const LOW_MAX = 300; // points per wave
const MISSILES = 4, HEAVY = 8; // the heavy fighter carries more
const RELOAD = 9; // s per missile
/** Super bosses that a quick fight can have. */
export const BOSSES: PlaneId[] = ['zeppelin', 'me323', 'titan', 'hydra'];
export const BOSS_ABOUT: Partial<Record<PlaneId, string>> = {
  zeppelin: 'Airship. Six gas cells to burn, one after another.',
  me323: 'Giant transport. Six engines and five gunners.',
  titan: 'Giant fortress. Faster, six engines and seven gunners.',
  hydra: 'Carrier airship. Launches fighters until you bring it down.',
};
const LAUNCH = { every: 14, together: 2, most: 6 }; // s, fighters at a time, and of each Hydra in the air
/** How straight into it (sine of the angle) an aircraft can touch the ground or the water and go on flying. */
const SCRAPE = { land: 0.2, water: 0.08 };
const FUEL = 26; // s, rocket fighters
const LOCK_RANGE = 1700, LOCK_CONE = Math.cos(THREE.MathUtils.degToRad(16));
const TURN: Partial<Record<PlaneId, number>> = { i15: 15, cr32: 14, m41: 14.2, s62: 9, i16: 13, bf109: 12.5, spitfire: 14, fw190: 13, me262: 12.5, mosquito: 10.5, zero: 15, yak3: 14.5, bf109g: 13, p51: 12.5, p38: 11.5, do335: 10.5, f4u: 12.5, ho229: 13.5, hurricane: 14.4, bf110: 10.8, p47: 11.4, he162: 12.8 }; // g
const CALLSIGNS = {
  rep: ['Falcó', 'Oreneta', 'Voltor', 'Xoriguer', 'Milà', 'Trencalòs', 'Àliga', 'Esparver', 'Astor', 'Mussol'],
  nat: ['Brasa', 'Guspira', 'Foc', 'Llamp', 'Tro', 'Espurna', 'Roig', 'Cendra', 'Flama', 'Caliu', 'Fum', 'Sutge', 'Carbó', 'Encenall', 'Torxa', 'Foguera', 'Incendi', 'Metxa', 'Pólvora', 'Cremall', 'Teia', 'Fornal'],
};

/** Damage per second of all its guns. */
const firepower = (s: PlaneSpec): number => s.guns.reduce((sum, g) => sum + g.rate * g.damage, 0);
/** Carries eight rockets. */
const heavy = (id: PlaneId) => id === 'mosquito' || id === 'f4u';
/** How much the player's aircraft takes: 100 for an average one. */
const strength = (id: PlaneId): number => Math.round(100 * (SPECS[id].hp / 42) ** 0.35);
/** What the player's aircraft are like, for the menu: top speed in km/h and the rest from 0 to 1, against each other. */
export function handling(id: PlaneId, real = false): { kmh: number; speed: number; turn: number; roll: number; fire: number; strength: number; missiles: number } {
  const vmax = (p: PlaneId) => (real ? SPECS[p].vmax : SPECS[p].vmax * 0.5 + 65);
  const against = (of: (p: PlaneId) => number) => {
    const all = ARCADE_PLANES.map(of), least = Math.min(...all), most = Math.max(...all);
    return THREE.MathUtils.clamp((of(id) - least) / (most - least), 0, 1);
  };
  return {
    kmh: Math.round((vmax(id) * 3.6) / 5) * 5, missiles: heavy(id) ? HEAVY : MISSILES,
    speed: against(vmax), turn: against((p) => (real ? (SPECS[p].area * SPECS[p].clMax) / SPECS[p].mass : (TURN[p] ?? 12) / vmax(p))), roll: against((p) => (real ? SPECS[p].rollRate : Math.max(4.5, SPECS[p].rollRate * 1.5))),
    fire: against((p) => firepower(SPECS[p])), strength: against(real ? (p) => SPECS[p].hp : strength),
  };
}

type Cast = 'player' | 'striker' | 'wingman' | 'grunt' | 'ace' | 'bomber' | 'boss';

export interface ArcadeSettings {
  plane: PlaneId;
  /** 0..1 */
  skill: number;
  /** Aircraft in the air at the start of each wave, a third of them blue; 0 = the normal waves. In a quick fight, all there are. */
  planes?: number;
  /** Quick fights: everyone against everyone instead of two teams. */
  freeForAll?: boolean;
  /** Quick fights with two teams: how many of them are blue, with the player. */
  blue?: number;
  /** Quick fights: super bosses on the enemy's side, on top of the aircraft. */
  bosses?: PlaneId[];
  /** Quick fights: targets on the ground or at sea. */
  ground?: number;
  /** Campaign: aircraft the squadron has left, those in the air included. Whatever is lost is lost. */
  stock?: number;
  /** Campaign: the friends who fly, instead of anyone. */
  crew?: CrewMember[];
  /** Flight and guns by the laws of physics, for everyone. */
  realistic?: boolean;
  /** Read all the time: it may change during the battle. */
  weather: WeatherRules;
  /** To hide in. */
  clouds: Clouds;
}

const aimed = new THREE.Vector3(), tmp = new THREE.Vector3(), normal = new THREE.Vector3(), lead = new THREE.Vector3(), out = new THREE.Vector3(), place = new THREE.Vector3();

export class ArcadeWorld extends World {
  readonly real: boolean;
  /** Realistic: when those out of ammunition will have more. */
  private rearm = new Map<Plane, number>();
  readonly rules: ArcadeRules;
  /** Number of waves; Infinity in the endless mode. */
  readonly waves: number;
  readonly faction: Faction;
  private callsigns: Record<Side, string[]>;
  readonly quick: boolean;
  wave = 0;
  lives = 3;
  score = 0;
  /** Multiplier of the next kill. */
  combo = 1;
  bestCombo = 1;
  popups: { text: string; at: number }[] = [];
  /** Flying low enough to earn points. */
  low = false;
  /** Points multiplier of the chosen difficulty. */
  readonly factor: number;
  readonly assets: Asset[];
  /** The player is flying into a power line. */
  wiresAhead = false;
  missiles = MISSILES;
  readonly bosses = new Map<Plane, Boss>();
  /** Fighters launched by each carrier airship, and when the next ones leave. */
  private brood = new Map<Plane, { out: Plane[]; next: number }>();
  /** Whom a missile would chase. */
  lock: Plane | null = null;
  /** The same, on the ground: only when no aircraft is in front, or before them with rockets. */
  groundLock: GroundTarget | null = null;
  /** Super bosses brought down, and aircraft the player has lost. */
  readonly felled = new Set<PlaneId>();
  ownLosses = 0;
  /** Quick fights: flying on after the victory, with nobody left to fight and as many aircraft as it takes. */
  freeFlight = false;
  /** Quick fights: fighters that haven't arrived yet. */
  private reserve: Record<Side, [plane: PlaneId, ace: boolean][]> = { rep: [], nat: [] };
  private room: Record<Side, number> = { rep: 0, nat: 0 };
  private nextArrival = 0;
  private gunTimers = new Map<GroundTarget, { flak: number; stream: number; rocket: number }>();
  /** Things that the fire next to them is about to reach. */
  private fires: { q: GroundTarget; by: Plane; at: number }[] = [];
  /** What has been chosen between waves, and what there is to choose from now. */
  readonly loadout: Loadout;
  offer: Upgrade[] | null = null;
  /** The aircraft whose fall ended the wave or the game, until someone takes note (killcam). */
  finale: Plane | null = null;
  /** While the camera is elsewhere nothing can happen to the player. */
  shielded = false;
  /** Ice on the player's aircraft, 0..1. */
  ice = 0;
  private lastDown: { p: Plane; at: number } | null = null;
  private exposed = 0;
  /** Why the game ended. */
  ending = '';
  readonly damages = new Map<Plane, Damage>();
  protected override hitEase = EASE;
  private flying: Missiles;
  private torpedoes: Torpedoes;
  private debris = new Debris();
  private fence: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  private reload = 0;
  private comboLeft = 0;
  private lowPoints = 0;
  private lowTotal = 0;
  private fighting = false;
  private pause = 3;
  private waveTime = 0;
  private safeUntil = 0;
  private lastBounce = new Map<Plane, number>();
  private passed = new Map<Plane, number>();
  private aces = new Set<Plane>();
  private shooters = new Map<Plane, number>();
  private aims = new Map<Plane, Asset>();
  /** Enemies after the player who have to wait for their turn. */
  private queue = new Set<Plane>();
  /** Who knows where the player is. */
  readonly stalk = new Stalk();
  /** Those attacking now, and until when they may. */
  private turns = new Map<Plane, number>();
  private queueTimer = 0;
  private raidSize = 1;
  private thin = 1;
  private relief = 0;
  private fuel = new Map<Plane, number>();
  private cast: Cast = 'player';
  /** The player is the gunner of a bomber, and its pilot flies. */
  readonly gunner: boolean;
  /** The player serves an anti-aircraft battery on the ground instead of flying. */
  readonly post: Post | null = null;
  private heavy = false;
  private trigger = false;
  private turretTimer = 0;
  private turretAim = new THREE.Vector3(-1, 0, 0);
  /** Campaign: see ArcadeSettings. */
  stock: number | null;
  readonly crew: CrewMember[] | null;
  /** Lorries on the road: how far along it each one is (m), and how many have got through. */
  private convoy = new Map<GroundTarget, number>();
  leaked = 0;
  private lights: Searchlights | null = null;

  constructor(
    battle: Battle, readonly choice: ArcadeSettings, terrain: Terrain, origin: [number, number],
    private teams: Record<Side, Map<PlaneId, ModelFactory>>, effects: Effects, events: WorldEvents,
    /** Height of the ground or of the roofs. */
    private surface: (x: number, y: number) => number | null,
    private marks: Marks | null = null,
    private power: Power | null = null,
  ) {
    super(battle, BLUE, choice.plane, { enemy: choice.skill, friend: battle.arcade!.mode === 'quick' ? FRIENDS : 0.55 }, terrain, origin, teams[BLUE], effects, events);
    this.real = !!choice.realistic;
    this.faction = battle.faction ?? 'blue';
    this.callsigns = this.faction === 'red' ? { rep: CALLSIGNS.nat, nat: CALLSIGNS.rep } : CALLSIGNS;
    this.rules = this.real ? { ...battle.arcade!, gunsOnly: true } : battle.arcade!;
    if (this.real) this.hitEase = REAL_EASE;
    this.loadout = new Loadout(this.rules.seed ? dice(`${this.rules.seed} upgrades`) : undefined);
    this.quick = this.rules.mode === 'quick';
    this.gunner = choice.plane === 'sb2';
    this.stock = choice.stock ?? null;
    this.crew = choice.crew ?? null;
    if (this.stock !== null) this.lives = Math.min(this.lives, this.stock);
    this.freeForAll = this.quick && !!choice.freeForAll;
    this.waves = this.quick ? 1 : this.rules.mode === 'endless' ? Infinity : (this.rules.waves ?? MISSION).length;
    if (this.quick) this.pause = 0.4;
    this.factor = choice.skill < 0.35 ? 1 : choice.skill < 0.7 ? 1.5 : 2;
    this.assets = makeAssets(this.rules);
    for (const a of this.assets) this.add(a.object);
    this.flying = new Missiles(effects, (x, y) => this.ground(x, y), (p, by, dir, at) => this.struckByMissile(p, by, dir, at), () => this.loadout.mods.seeker, (at, dir) => this.marks?.blast(at, dir, 9, 8));
    this.fence = makeFence(this.rules);
    this.torpedoes = new Torpedoes(effects, (x, y) => this.terrainAt(x, y), () => this.targets, (q, by, at) => {
      this.events.sound('bomb', at);
      if (by === this.player) this.events.sound('hit', at);
      this.damageTarget(q, TORPEDO.damage, by);
    }, (by) => void (by === this.player && this.events.announce?.(t('The torpedo broke: let it go lower'), 2.5)));
    this.add(this.flying, this.torpedoes, this.debris, this.fence);
    if (this.rules.base) this.build(this.rules.base);
    if (this.rules.guard) this.build(this.rules.guard, BLUE);
    this.setOut();
    if (this.rules.runway) this.add((this.strip = runway(this.rules.runway[3], 30)));
    this.light();
    if (this.rules.post) {
      this.post = new Post(this.rules.post, (x, y) => this.ground(x, y), effects, (at) => this.burstShell(at), (at) => this.events.sound('cannon', at));
      this.add(this.post);
      this.lives = BATTERY;
    }
    if (this.rules.parked) this.park(this.rules.parked, teams[BLUE].get(choice.plane)!.mates ?? teams[BLUE].get(choice.plane)!, SPECS[choice.plane].span);
    this.takeOver(this.newPlayer());
  }

  /** The place is the enemy's, and so are its searchlights: they look for the player's side. */
  private get hostile(): boolean {
    return !!(this.rules.base || this.rules.torpedoes);
  }
  /** The player is in one of their beams. */
  get caught(): boolean {
    return this.hostile && this.dark && !!this.player?.alive && !!this.lights?.lit.has(this.player);
  }
  /** How badly the guns on the ground aim at somebody: worse in the dark, unless a beam holds them. */
  private gloom(p: Plane): number {
    return !this.hostile || !this.dark ? 1 : this.lights?.lit.has(p) ? 0.8 : 1.6;
  }
  /** Searchlights, for as long as it is dark. */
  private light(): void {
    if (this.dark && !this.lights && !this.rules.strike && !this.freeForAll) {
      const [x, y] = this.rules.at;
      this.lights = new Searchlights(this.rules.lights ?? Array.from({ length: 5 }, (_, i): [number, number] => [x + Math.cos(i * 1.257) * 800, y + Math.sin(i * 1.257) * 800]), (e, n) => this.ground(e, n), this.hostile ? 10 : 0);
      this.add(this.lights);
    }
    if (!this.lights) return;
    this.lights.visible = this.dark;
    if (!this.dark) this.lights.lit.clear();
  }

  /** What flies about besides aircraft and bullets (replay.ts). */
  props(): THREE.Object3D[] {
    return [...this.debris.children, ...this.flying.children, ...this.torpedoes.children, ...this.bombs.map((b) => b.mesh)];
  }

  override dispose(): void {
    for (const p of this.planes) for (const t of p.torn ?? []) t.dispose();
    super.dispose();
    this.lights?.dispose();
    this.post?.dispose();
    this.debris.dispose();
    this.fence.geometry.dispose();
    (this.fence.material as THREE.Material).dispose();
  }

  override ground(x: number, y: number): number | null {
    return this.surface(x, y);
  }
  override floor(x: number, y: number): number | null {
    const g = this.ground(x, y);
    return g === null || !this.power ? g : Math.max(g, this.power.topAt(x, y));
  }
  get comboTime(): number {
    return this.combo > 1 ? this.comboLeft / (COMBO_TIME + this.loadout.mods.combo) : 0;
  }
  get enemies(): number {
    return this.planes.filter((p) => p.side === RED && p.alive).length + this.reserve.nat.length;
  }
  get allies(): number {
    return this.friends + this.reserve.rep.length + (this.player?.alive ? 1 : 0);
  }
  /** Free for all: the player's place by aircraft shot down, from 1, and the best of the rest. */
  get place(): number {
    return 1 + this.planes.filter((p) => p.side === RED && !this.bosses.has(p) && p.kills > this.playerKills).length;
  }
  get leaders(): Plane[] {
    return this.planes.filter((p) => p.side === RED && !this.bosses.has(p) && p.kills > 0).sort((a, b) => b.kills - a.kills || a.id - b.id).slice(0, 5);
  }
  get safe(): boolean {
    return this.shielded || this.time < this.safeUntil;
  }
  /** Share of the damage the player takes; grows in the endless mode. */
  private get toll(): number {
    return this.loadout.mods.armour * (this.real ? 1 : this.exposure);
  }
  private get exposure(): number {
    return this.rules.mode === 'endless' ? Math.min(1, 0.42 + 0.03 * this.wave) : 0.45 + 0.25 * this.tough;
  }
  /** Quick fights against veterans: 0 up to trained pilots, 1 for veterans. */
  private get tough(): number {
    return this.quick ? THREE.MathUtils.clamp((this.choice.skill - 0.5) / 0.35, 0, 1) : 0;
  }
  isBomber(p: Plane): boolean {
    return this.pilots.get(p)?.orders.role === 'bomber';
  }
  /** Progress of the missile being reloaded, 0..1. */
  get reloading(): number {
    return this.missiles < this.magazine ? this.reload / this.reloadTime : 0;
  }
  /** Missiles the player's aircraft carries. */
  get magazine(): number {
    if (this.gunner) return 0;
    return this.rules.bombs ?? this.rules.torpedoes ?? (this.rules.gunsOnly ? 0 : this.ownRack + this.loadout.mods.rack);
  }
  /** It carries missiles, not bombs or torpedoes. */
  get guided(): boolean {
    return this.magazine > 0 && !this.rules.bombs && !this.rules.torpedoes;
  }
  private get ownRack(): number {
    return heavy(this.choice.plane) ? HEAVY : MISSILES;
  }
  private get reloadTime(): number {
    return ((RELOAD * MISSILES) / this.ownRack) * this.loadout.mods.reload;
  }
  bossOf(p: Plane): Boss | null {
    return this.bosses.get(p) ?? null;
  }
  /** Those still flying, the closest to the player first. */
  get flyingBosses(): Boss[] {
    const at = this.player?.pos;
    const list = [...this.bosses.values()].filter((b) => b.plane.alive);
    return at ? list.sort((a, b) => a.plane.pos.distanceToSquared(at) - b.plane.pos.distanceToSquared(at)) : list;
  }
  get boss(): Boss | null {
    return this.flyingBosses[0] ?? null;
  }
  /** Where to aim at an aircraft: on a boss, the working part closest to the player's line of sight. */
  aimPoint(p: Plane): THREE.Vector3 {
    const b = this.bossOf(p), me = this.player, part = b && me ? b.facing(me.pos, me.fwd, false) : null;
    return part ? b!.where(part) : p.pos;
  }
  /** Dive bombers on their way down. */
  get divers(): Plane[] {
    return this.planes.filter((p) => p.alive && p.side === RED && this.pilots.get(p)?.diving);
  }

  // ---- The area ----

  /** 0 = well inside, 1 = at the edge or the ceiling. */
  nearEdge(p: Plane): number {
    const r = Math.hypot(p.pos.x, p.pos.y);
    return Math.max(THREE.MathUtils.smoothstep(r, this.rules.radius * 0.86, this.rules.radius), THREE.MathUtils.smoothstep(p.pos.z, this.rules.ceiling - 180, this.rules.ceiling));
  }
  /** Bends a direction so that the aircraft stays inside. */
  confine(p: Plane, dir: THREE.Vector3): THREE.Vector3 {
    const r = Math.hypot(p.pos.x, p.pos.y), k = THREE.MathUtils.smoothstep(r, this.rules.radius * 0.86, this.rules.radius);
    if (k > 0) {
      out.set(p.pos.x / r, p.pos.y / r, 0);
      const away = dir.dot(out), most = 1 - 1.5 * k; // from "any way" to "at least half inwards"
      if (away > most) {
        dir.addScaledVector(out, most - away);
        if (Math.hypot(dir.x, dir.y) < 0.3) dir.addScaledVector(tmp.set(-out.y, out.x, 0), p.fwd.x * -out.y + p.fwd.y * out.x >= 0 ? 0.6 : -0.6);
      }
    }
    const h = THREE.MathUtils.smoothstep(p.pos.z, this.rules.ceiling - 180, this.rules.ceiling);
    if (h > 0) dir.z = Math.min(dir.z, 0.8 - 1.05 * h);
    return dir.normalize();
  }
  /** Who is on the way back from the edge. */
  private back = new Set<Plane>();
  /** Who is in the outer part of the area, and since when. */
  private outer = new Map<Plane, number>();
  override keepIn(p: Plane): void {
    this.dodge(p);
    if (this.bossOf(p) || this.pilots.get(p)?.orders.attack === 'boss') {
      if (this.nearEdge(p) >= 0.35) this.pilots.get(p)!.comeBack();
      this.confine(p, p.arcade!.aim!);
      return;
    }
    if (this.isBomber(p) || this.pilots.get(p)?.orders.leaving) return;
    // Well back inside before anything else: only turning away from the edge, whoever flees or chases there
    // would follow it for ever.
    const { radius, ceiling, level } = this.rules, r = Math.hypot(p.pos.x, p.pos.y) / radius;
    if (r < 0.8) this.outer.delete(p);
    else if (!this.outer.has(p)) this.outer.set(p, this.time);
    // The turn takes seconds: from where they are going to be.
    const soon = Math.hypot(p.pos.x + p.vel.x * 2.5, p.pos.y + p.vel.y * 2.5) / radius;
    if (soon > 0.93 || this.nearEdge(p) >= 0.2 || this.time - (this.outer.get(p) ?? this.time) > LINGER) this.back.add(p);
    else if (r < 0.7 && soon < 0.75 && p.pos.z < ceiling - 220) this.back.delete(p);
    if (!this.back.has(p)) return;
    // Towards the player, where the fight is, unless that is by the edge too.
    const me = this.player;
    if (me?.alive && !this.quick) tmp.copy(me.pos).setZ(0).clampLength(0, radius * 0.5);
    else tmp.set(0, 0, 0);
    // At a gentle slope, or they would crawl uphill; steeper only over the ground ahead.
    tmp.sub(p.pos).setZ(0).normalize().setZ(Math.max(THREE.MathUtils.clamp((level - p.pos.z) / 700, -0.35, 0.3), this.pilots.get(p)!.slope));
    tmp.normalize();
    steer(p, this.confine(p, tmp).clone(), 1, 3);
    p.controls.fire = false;
  }

  // ---- Aircraft ----

  protected override specFor(g: Group): PlaneSpec {
    const s = SPECS[g.plane], tougher = this.rules.mode === 'endless' ? 1 + 0.05 * this.wave + 0.0015 * this.wave ** 2 : 1; // upgrades add up too
    // Realistic: as they were. Those that follow a script, or are inventions, keep to the arcade rules.
    if (this.real && !this.scripted(g.plane)) return this.cast === 'player' ? this.playerSpec() : { ...s };
    // Quick fights: the same for both teams.
    if (this.quick && this.cast !== 'player' && this.cast !== 'boss') {
      // Large ones are easier to hit, and some have far more guns: evened out, or the types would decide the fight.
      const ace = this.cast === 'ace', guns = Math.pow(100 / firepower(s), 0.7);
      return { ...s, vmax: 115 + (s.vmax - 150) * 0.15 + (ace ? 5 : 0), gMax: ace ? 9 : 7.5, rollRate: 3.6, hp: ((ace ? 100 : 80) * s.span ** 0.6) / 10.5 ** 0.6, guns: s.guns.map((g) => ({ ...g, damage: g.damage * guns })) };
    }
    switch (this.cast) {
      case 'player':
        return this.playerSpec();
      case 'striker':
        return { ...s, vmax: s.vmax * 0.35 + 42, gMax: 2.2, hp: s.hp * 1.6 };
      case 'wingman':
        return { ...s, vmax: s.vmax * 0.4 + 62, gMax: 9, rollRate: 4, hp: 80 };
      case 'ace':
        return { ...s, vmax: s.vmax * 0.4 + 60, gMax: 9, rollRate: 4.2, hp: (30 + s.hp * 0.7) * tougher };
      case 'boss': {
        const hp = s.hp * (this.quick ? 1.4 : tougher);
        return s.hull ? { ...s, vmax: 24, hp } : { ...s, vmax: s.id === 'titan' ? 72 : 58, gMax: s.id === 'titan' ? 1.3 : 0.9, hp };
      }
      case 'bomber':
        if (s.id === 'ju87') return { ...s, vmax: s.vmax * 0.35 + 42, gMax: 5.5, hp: s.hp * tougher };
        return { ...s, vmax: s.vmax * 0.35 + 42, gMax: 2.2, hp: s.hp * tougher };
      default:
        if (s.id === 'me163') return { ...s, vmax: 205, gMax: 9, hp: s.hp * 0.8 * tougher };
        return { ...s, vmax: s.vmax * 0.4 + 48, gMax: 6, rollRate: 3, hp: s.hp * 0.75 * tougher };
    }
  }
  /** Bosses, dive bombers and the bomber whose gunner is the player are pointed where they have to go. */
  private scripted(id: PlaneId): boolean {
    return this.cast === 'boss' || id === 'ju87' || (this.cast === 'player' && this.gunner);
  }
  /** The player's aircraft with the upgrades. */
  private playerSpec(): PlaneSpec {
    const s = SPECS[this.choice.plane], m = this.loadout.mods;
    if (this.gunner) return { ...s, vmax: s.vmax * 0.35 + 42, gMax: 2.2, hp: s.hp * 2 };
    if (this.real) {
      // Power goes with the cube of the speed.
      return {
        ...s, vmax: s.vmax * m.speed, power: s.power * m.speed ** 3, clMax: s.clMax * m.turn,
        guns: s.guns.map((g) => ({ ...g, damage: g.damage * m.damage, rate: g.rate * m.rate })),
      };
    }
    return {
      ...s, vmax: (s.vmax * 0.5 + 65) * m.speed, gMax: (TURN[s.id] ?? 12) * m.turn, rollRate: Math.max(4.5, s.rollRate * 1.5), hp: strength(s.id),
      guns: s.guns.map((g) => ({ ...g, damage: g.damage * m.damage, rate: g.rate * m.rate })),
    };
  }
  /** Takes one of the upgrades on offer. */
  choose(u: Upgrade): void {
    this.offer = null;
    this.equip(u);
    this.pause = 2.5;
  }
  private equip(u: Upgrade): void {
    this.loadout.add(u.id);
    const me = this.player, { mods } = this.loadout;
    if (me?.alive) Object.assign(me.spec, this.playerSpec());
    this.hitEase = this.real ? REAL_EASE : EASE + mods.ease;
    if (u.id === 'life' || u.id === 'gun') this.lives++;
    if (u.id === 'rack') this.missiles = Math.min(this.magazine, this.missiles + 2);
    if (u.id === 'crews') for (const a of this.assets) if (a.hp > 0) a.hp = Math.min(100, a.hp + 40);
  }
  private pickFrom(): Upgrade[] {
    return this.loadout.offer(CHOICES, (u) => (!this.real || !ARCADE_ONLY.includes(u.id)) && (u.id !== 'crews' || (this.assets.length > 0 && !this.rules.strike)) && (u.kind !== 'missiles' || !this.rules.gunsOnly) && (!this.gunner || !NOT_GUNNER.includes(u.id)) && (this.post ? !NOT_POST.includes(u.id) : !u.post) && (u.id !== 'wingman' || !this.crew) && (u.id !== 'proof' || this.choice.weather.gust > 0.2));
  }
  /** Games that start at a later wave: some upgrades picked at random, one per wave skipped. */
  catchUp(waves: number): void {
    for (let i = 0; i < waves; i++) {
      const [u] = this.pickFrom();
      if (u) this.equip(u);
    }
  }
  protected override modelFor(g: Group): ModelFactory {
    const make = this.teams[g.side].get(g.plane)!;
    return this.cast === 'player' ? make : (make.mates ?? make);
  }

  private send(cast: Cast, side: Side, plane: PlaneId, count: number, at: THREE.Vector3, towards: THREE.Vector3): Plane[] {
    this.cast = cast;
    if (this.quick) this.names[side] = this.roster(side, count);
    else this.names[side] = this.crew && side === BLUE ? [this.boarding?.name ?? HERO[this.faction]] : [...this.callsigns[side]];
    const before = this.planes.length;
    this.spawn({ side, plane, count, role: cast === 'bomber' || cast === 'boss' || cast === 'striker' || (cast === 'player' && this.gunner) ? 'bomber' : 'intercept', at: [at.x / 1000, at.y / 1000], alt: at.z });
    const fresh = this.planes.slice(before);
    const heading = (THREE.MathUtils.radToDeg(Math.atan2(towards.x - at.x, towards.y - at.y)) + 360) % 360;
    for (const p of fresh) {
      p.arcade = newArcadeState();
      p.arcade.real = this.real && !this.scripted(plane);
      p.hp = p.spec.hp;
      p.pos.z = Math.max(p.pos.z, this.above(p.pos.x, p.pos.y, 120));
      if (p.arcade.real) {
        // Real aircraft can't jump over a mountain that is suddenly there: they come in above what lies ahead.
        const a = THREE.MathUtils.degToRad(90 - heading);
        for (let d = 300; d <= 2700; d += 300) p.pos.z = Math.max(p.pos.z, Math.min(this.rules.ceiling - 250, this.above(p.pos.x + Math.cos(a) * d, p.pos.y + Math.sin(a) * d, 130)));
      }
      p.place(p.pos.clone(), heading, p.spec.vmax * 0.85);
      this.damages.set(p, new Damage(p));
      if (this.damages.size === 1) warmTorn(p.model.root, this);
      if (cast === 'ace') this.aces.add(p);
      if (plane === 'me163') this.fuel.set(p, FUEL);
      if (plane === 'ju87') this.pilots.get(p)!.orders.attack = 'dive';
      if (cast === 'boss') {
        this.pilots.get(p)!.orders.attack = 'boss';
        this.bosses.set(p, new Boss(p));
      }
    }
    return fresh;
  }
  /** Quick fights: a name of its own for everyone, since they are ranked. */
  private roster(side: Side, count: number): string[] {
    const base = this.freeForAll ? [...CALLSIGNS.rep, ...CALLSIGNS.nat] : CALLSIGNS[side];
    return Array.from({ length: count }, () => {
      const i = this.named[side]++, round = Math.floor(i / base.length);
      return base[i % base.length] + (round ? ` ${round + 1}` : '');
    });
  }
  private named: Record<Side, number> = { rep: 0, nat: 0 };
  private above(x: number, y: number, height: number): number {
    return (this.ground(x, y) ?? this.rules.level - 250) + height;
  }

  /** A new aircraft for the player, where the enemy is farthest away. */
  private newPlayer(): Plane {
    const red = this.planes.filter((p) => p.side === RED && p.alive), d = this.rules.radius * 0.45;
    const room = ([x, y]: readonly [number, number]) => Math.min(...red.map((p) => Math.hypot(p.pos.x - x, p.pos.y - y)), 1e5);
    const [x, y] = ([[d, -d], [-d, -d], [d, d], [-d, d]] as [number, number][]).reduce((a, b) => (room(b) > room(a) ? b : a));
    const at = new THREE.Vector3(x, y, Math.max(this.rules.level, this.above(x, y, 220)));
    this.safeUntil = this.time + 3;
    this.missiles = this.magazine;
    if (this.post) return this.manPost(this.post);
    if (this.gunner) return this.newGunner();
    return this.send('player', BLUE, this.choice.plane, 1, at, new THREE.Vector3())[0];
  }
  /** The player at the battery: an aircraft that isn't there and doesn't move, for everyone else to aim at. */
  private manPost(post: Post): Plane {
    const [p] = this.send('player', BLUE, 'sb2', 1, post.eye.clone(), new THREE.Vector3(...this.rules.at, 0));
    p.silenced.add(0).add(1).add(2);
    p.fixed = true;
    p.speed = 0;
    p.vel.set(0, 0, 0);
    p.pos.copy(post.eye);
    p.holder.visible = false;
    return p;
  }
  /** A shell of the battery bursts. */
  private burstShell(at: THREE.Vector3): void {
    this.effects.flak(at);
    this.effects.puff(at, null, { size: 5, grow: 30, life: 0.1, color: [1, 0.8, 0.45], alpha: 0.95 });
    this.events.sound('flak', at);
    const { mods } = this.loadout, radius = SHELL.radius * mods.burst, me = this.player!;
    for (const p of this.planes) {
      if (p.side !== RED || !p.alive) continue;
      const boss = this.bossOf(p), d = Math.max(0, p.pos.distanceTo(at) - (p.spec.hull ? p.spec.hull.radius : p.spec.span * 0.3));
      if (d > radius || (p.spec.hull && Math.abs(tmp.copy(at).sub(p.pos).dot(p.fwd)) > p.spec.hull.half + radius)) continue;
      const damage = SHELL.damage * mods.damage * (1 - d / radius);
      this.events.sound('hit', at);
      if (boss) {
        this.hitBoss(boss, tmp.copy(at).sub(p.pos).applyQuaternion(p.quat.clone().invert()).clone(), boss.vital[0].max * 0.3 * (1 - d / radius), me);
        continue;
      }
      const harm = this.damages.get(p);
      for (let i = 0; harm && i < 3 && p.alive; i++) this.fails(p, harm.hit(tmp.set((Math.random() - 0.4) * p.spec.length * 0.6, (Math.random() - 0.5) * p.spec.span * 0.8, 0), true, (damage * 0.2) / p.spec.hp), me);
      super.hurt(p, damage, me);
    }
  }
  /** The player's bomber: its pilot goes from one target to the next, over and over. */
  private newGunner(): Plane {
    const a = THREE.MathUtils.degToRad((this.rules.from[0] + this.rules.from[1]) / 2), r = this.rules.radius * 0.8;
    const at = new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, this.rules.bombersAt);
    const [p] = this.send('player', BLUE, 'sb2', 1, at, new THREE.Vector3(...this.rules.at, 0));
    p.silenced.add(0); // that gun is the player's
    this.raids(p);
    return p;
  }
  /** Bombs one target after another for as long as it flies. */
  private raids(p: Plane): void {
    const { orders } = this.pilots.get(p)!;
    orders.attack = 'boss';
    orders.altitude = p.pos.z;
    const left = this.assets.filter((x) => x.hp > 0);
    if (left.length) this.target(p, left[this.strikers.length % left.length]);
  }
  protected override get flown(): boolean {
    return this.gunner && !this.post;
  }
  /** Where the gunner looks and whether they fire; every step. `heavy`: the big guns of the battery, which don't get hot. */
  aimTurret(dir: THREE.Vector3, fire: boolean, heavy = false): void {
    this.turretAim.copy(dir);
    this.trigger = fire;
    this.heavy = heavy;
  }
  /** The gun can't point down through its own aircraft. */
  get turretFree(): boolean {
    const me = this.player;
    return !!me && (this.post ? this.turretAim.z > -0.3 : this.turretAim.dot(me.up) > -0.22);
  }
  /** Where to aim from a moving turret at a moving target. */
  turretLead(e: Plane, to: THREE.Vector3): THREE.Vector3 {
    const me = this.player!, at = this.aimPoint(e);
    let s = at.distanceTo(me.pos) / TURRET.speed;
    for (let i = 0; i < (this.post ? 5 : 2); i++) {
      to.copy(at).addScaledVector(e.vel, s).addScaledVector(me.vel, -s);
      s = to.distanceTo(me.pos) / (TURRET.speed * (this.post && s > 1 ? 1 : 0.95));
    }
    to.z += 4.9 * s * s;
    return to;
  }
  /** How ready the next shell is, 0..1. */
  get shellReady(): number {
    return this.post?.loaded(this.lives, this.loadout.mods.loading) ?? 0;
  }
  /** The big guns, which bend towards whoever is close to the line of sight. */
  private serve(post: Post, me: Plane, dt: number): void {
    me.pos.copy(post.eye);
    me.quat.setFromEuler(turned.set(0, -Math.asin(THREE.MathUtils.clamp(this.turretAim.z, -1, 1)), Math.atan2(this.turretAim.y, this.turretAim.x), 'ZYX'));
    me.fwd.copy(this.turretAim);
    me.left.set(0, 1, 0).applyQuaternion(me.quat);
    me.up.set(0, 0, 1).applyQuaternion(me.quat);
    const reds = this.enemiesOf(BLUE);
    let heavy: THREE.Vector3 | null = null;
    if (this.heavy && this.turretFree) {
      heavy = this.turretAim.clone();
      let best = Math.cos(THREE.MathUtils.degToRad(this.real ? 0.6 : 1.8));
      for (const e of reds) {
        if (!e.alive || e.pos.distanceTo(me.pos) > SHELL.reach) continue;
        const off = this.turretLead(e, lead).sub(me.pos).normalize().dot(this.turretAim);
        if (off > best) [best] = [off, heavy.copy(lead)];
      }
    }
    post.step(dt, this.turretAim, heavy, this.lives, this.loadout.mods.loading, reds, SHELL.radius * this.loadout.mods.burst);
  }
  private fireTurret(dt: number): void {
    const me = this.player!;
    if (this.post) this.serve(this.post, me, dt);
    this.turretTimer = Math.max(0, this.turretTimer - dt);
    me.controls.fire = this.trigger && this.turretFree;
    if (!me.controls.fire) return;
    const { mods } = this.loadout;
    while (this.turretTimer < dt) {
      this.turretTimer += 1 / (TURRET.rate * mods.rate);
      const at = this.post ? me.pos.clone().addScaledVector(me.up, -0.53).addScaledVector(this.turretAim, 2.8) : new THREE.Vector3(...me.spec.turrets[0].at).applyQuaternion(me.quat).add(me.pos).addScaledVector(this.turretAim, 1.4);
      let best = Math.cos(THREE.MathUtils.degToRad((this.post ? 2.5 : 4) + mods.ease * 2));
      const dir = this.turretAim.clone();
      if (!this.real) for (const e of this.enemiesOf(BLUE)) {
        if (!e.alive || e.pos.distanceTo(me.pos) > (this.post ? 1000 : 650)) continue;
        this.turretLead(e, lead).sub(at).normalize();
        const off = lead.dot(this.turretAim);
        if (off > best) {
          best = off;
          dir.copy(lead);
        }
      }
      this.shoot(me, at, dir, TURRET.speed, TURRET.damage * mods.damage, 0.004);
    }
  }
  /** The fight is won, and the player stays in the air. */
  roam(): void {
    this.freeFlight = true;
    this.lives = Math.max(1, this.lives);
  }
  override nextPlane(): Plane | null {
    if (this.lives <= 0) return null;
    if (this.stock !== null && this.friends >= this.stock) {
      // No aircraft to spare: a friend hands over theirs.
      const f = this.planes.find((p) => p.side === BLUE && p !== this.player && p.alive && !this.isBomber(p));
      if (f) this.leave(f);
    }
    return this.newPlayer();
  }
  override get downTime(): number {
    return 2.5;
  }
  override takeOverText(): string {
    if (this.freeFlight) return '';
    if (this.post) return this.lives === 1 ? t('The last gun') : t('{n} guns left', { n: this.lives });
    return this.lives === 1 ? t('Last aircraft') : t('{n} aircraft left', { n: this.lives });
  }

  // ---- Waves ----

  /** Friends flying with the player. */
  private get squadron(): number {
    if (this.post) return 0;
    if (this.crew) return this.crew.filter((c) => c.fate === 'ok').length;
    if (this.quick) return this.freeForAll ? 0 : (this.choice.blue ?? Math.floor(this.choice.planes! / 2)) - 1;
    return (this.choice.planes ? Math.max(SQUADRON, Math.round(this.choice.planes / 3) - 1) : (this.rules.friends ?? SQUADRON)) + this.loadout.mods.wingmen;
  }
  /** How many of them there can be: in a campaign, no more than there are aircraft. */
  private get flight(): number {
    return this.stock === null ? this.squadron : Math.min(this.squadron, this.stock - 1);
  }
  private boarding: CrewMember | null = null;
  /** Campaign: the next pilot without an aircraft gets one. The better they are, the better they shoot and the more they take. */
  private board(at: THREE.Vector3, me: Plane): void {
    const c = (this.boarding = this.crew!.find((m) => m.fate === 'ok' && !m.plane?.alive) ?? null);
    if (!c) return;
    const [p] = this.send('wingman', BLUE, this.friendly, 1, at, at.clone().add(me.fwd));
    this.boarding = null;
    c.plane = p;
    this.pilots.get(p)!.orders.skill = 0.4 + 0.18 * c.rank;
    p.hp = (p.spec.hp *= (1 + 0.12 * c.rank) * (c.gift === 'tough' ? 1.4 : 1));
  }
  /** Campaign: what the pilot of this aircraft is good at. */
  private gifted(p: Plane, gift: Gift): boolean {
    return !!this.crew?.some((c) => c.plane === p && c.gift === gift);
  }
  /** What becomes of a pilot who has been shot down. */
  private fateOf(c: CrewMember, crashed: boolean): void {
    const luck = Math.random() + 0.05 * c.rank - (crashed ? 0.2 : 0) + (c.gift === 'lucky' ? 0.25 : 0);
    c.fate = luck > 0.52 ? 'ok' : luck > 0.2 ? 'hurt' : 'lost';
    const names = { name: c.name };
    this.events.news(c.fate === 'ok' ? t('{name} has bailed out unhurt', names) : c.fate === 'hurt' ? t('{name} is wounded', names) : t('{name} won’t be coming back', names), BLUE);
  }
  /** What they fly. */
  private get friendly(): PlaneId {
    return this.gunner ? 'i16' : this.choice.plane;
  }
  /** Massive fights: the same types in the same proportion, in groups at different heights. */
  private enlarge(w: Wave): Wave {
    const now = w.fighters.reduce((s, f) => s + f[1], 0), want = (this.choice.planes ?? 0) - this.squadron - 1 - (w.bombers?.[1] ?? 0) - (w.boss ? 1 : 0);
    if (want <= now) return w;
    const fighters: Wave['fighters'] = w.fighters.map(([plane, count, ace]) => [plane, ace ? count : Math.floor((count * want) / now), ace]);
    fighters[0][1] += want - fighters.reduce((s, f) => s + f[1], 0);
    return { ...w, fighters };
  }

  private startWave(): void {
    this.tidy();
    const me = this.player!, n = ++this.wave;
    const w = this.quick ? quickWave(this.choice.plane, this.choice.planes! - this.squadron - 1) : this.enlarge(waveOf(this.rules, n)!);
    // The largest fights: some of them come later.
    const later = Math.min(1, AIRBORNE / (this.choice.planes || 1));
    if (this.quick) {
      const all = w.fighters.flatMap(([plane, count, ace]) => Array.from({ length: count }, (): [PlaneId, boolean] => [plane, !!ace]));
      this.room = { rep: Math.round(this.squadron * later), nat: Math.ceil(all.length * later) };
      if (later < 1) {
        for (const f of w.fighters) f[1] = Math.ceil(f[1] * later);
        const now = new Map(w.fighters.map((f) => [f[0] + !!f[2], f[1]]));
        this.reserve.nat = all.filter(([plane, ace]) => (now.set(plane + ace, now.get(plane + ace)! - 1), now.get(plane + ace)! < 0));
        this.reserve.nat.sort(() => Math.random() - 0.5);
        this.reserve.rep = Array.from({ length: this.squadron - this.room.rep }, (_, i): [PlaneId, boolean] => [this.choice.plane, i % 8 === 7]);
      }
    }
    this.fighting = true;
    this.waveTime = this.lowTotal = 0;
    // Fighters come from ahead, or from the middle if the player is near the edge.
    const far = Math.hypot(me.pos.x, me.pos.y) > this.rules.radius * 0.5;
    const ahead = far ? Math.atan2(-me.pos.y, -me.pos.x) : Math.atan2(me.fwd.y, me.fwd.x);
    const massive = !!this.choice.planes;
    const flights = massive ? w.fighters.flatMap(([plane, count, ace]) => Array.from({ length: Math.ceil(count / FLIGHT) }, (_, k): Wave['fighters'][0] => [plane, Math.min(FLIGHT, count - k * FLIGHT), ace])) : w.fighters;
    if (this.freeForAll) this.scatterRivals(w.fighters);
    else flights.forEach(([plane, count, ace], i) => {
      const a = ahead + (i - (flights.length - 1) / 2) * (massive ? 2.4 / flights.length : 0.8), d = 1300 + (massive ? i % 3 : i) * 200;
      const at = new THREE.Vector3(me.pos.x + Math.cos(a) * d, me.pos.y + Math.sin(a) * d, 0).clampLength(0, this.rules.radius * 0.8);
      at.z = THREE.MathUtils.clamp(Math.max(this.above(at.x, at.y, 200), me.pos.z) + (massive ? (i % 4) * 90 : 0), 0, this.rules.ceiling - 250);
      this.send(ace ? 'ace' : 'grunt', RED, plane, count, at, me.pos);
    });
    this.raidSize = w.bombers?.[1] ?? 1;
    if (w.bombers) this.sendBombers(...w.bombers);
    if (w.boss && this.assets.length && !this.rules.strike) this.sendBombers(w.boss, 1, 'boss');
    else if (w.boss) this.sendBosses(ahead, [w.boss]);
    if (this.quick) this.sendBosses(ahead, this.choice.bosses ?? []);
    const below = this.landForces(this.quick ? (this.choice.ground ?? 0) : (w.ground ?? 0));
    const strike = this.rules.strike ? this.sendStrike(...(w.strike ?? ['sb2', this.rules.strike])) : 0, lorries = w.column ? this.sendColumn(w.column) : 0;
    this.sendHunters(w.hunters ?? []);
    if (w.convoy) this.sendConvoy(w.convoy);
    if (w.raid) {
      if (this.waves === Infinity && n > 1 && n % 3 === 1) this.rebuild();
      this.digIn(n);
      this.aimAt(w.raid);
    }
    // The squadron is brought back to strength, on both sides of the player.
    this.relief = RELIEF;
    for (let i = this.friends; i < (this.quick ? this.room.rep : this.flight); i++) {
      // Beyond the first ten, more lines behind and above.
      const row = 1 + ((i % 10) >> 1), line = Math.floor(i / 10);
      const at = me.pos.clone().addScaledVector(me.fwd, -50 * row - 120 * line).addScaledVector(me.left, (i % 2 ? -45 : 45) * row);
      at.z = Math.max(at.z, Math.min(at.z + 50 * line, this.rules.ceiling - 100));
      if (this.crew) this.board(at, me);
      else this.send(this.quick && i % 8 === 7 ? 'ace' : 'wingman', BLUE, this.friendly, 1, at, at.clone().add(me.fwd));
    }
    this.started = { rep: this.allies, nat: this.enemies - this.bosses.size };
    this.events.wave?.(n);
    const foes = [...w.fighters, ...(w.hunters ?? [])];
    const count = foes.reduce((s, f) => s + f[1], 0) + this.reserve.nat.length, aces = foes.reduce((s, f) => s + (f[2] ? f[1] : 0), 0);
    const fighters = aces === 0 ? t('{n} fighters', { n: count }) : aces === 1 ? t('{n} fighters, one an ace', { n: count }) : t('{n} fighters, {aces} of them aces', { n: count, aces });
    if (this.quick) {
      this.events.announce?.((this.freeForAll ? `${t('Free for all')}\n${t('{n} rivals: be the last one flying', { n: count })}` : `${t('{a} against {b}', { a: this.squadron + 1, b: count })}\n${t('Shoot them all down')}`) + this.bossNews, this.bosses.size ? 5 : 3);
      return;
    }
    if (w.boss) {
      const airship = w.boss === 'zeppelin';
      this.events.announce?.(`${t('Wave {n}', { n })}: ${t(SPECS[w.boss].name)}\n${airship ? t('Burn its six gas cells, one after another') : t('Knock out all six engines')}${this.assets.length && !strike ? `\n${t('It keeps bombing until it falls')}` : ''}${this.goals.length ? `\n${t('To destroy: {list}', { list: this.listed })}` : ''}`, 6);
      return;
    }
    const task = this.post ? `\n${t('Hold fire to use all the guns. Aim at the circle ahead of them.')}` : this.gunner ? `\n${t('Your pilot flies the bomber. Keep the fighters off its tail!')}` : strike ? `\n${t('{n} {type} on their way to the targets: cover them!', { n: strike, type: SPECS[w.strike?.[0] ?? 'sb2'].nick })}` : lorries ? `\n${t('{n} lorries on the road: don’t let them through!', { n: lorries })}` : w.convoy ? `\n${t('Convoy: {list}. Sink it before it reaches port!', { list: this.words([...this.convoy.keys()]) })}` : w.raid && this.goals.length ? `\n${t('To destroy: {list}', { list: this.listed })}` : '';
    const raid = w.bombers && { n: w.bombers[1], type: SPECS[w.bombers[0]].nick };
    const title = this.waves < Infinity ? t('Wave {n} of {all}', { n, all: this.waves }) : t('Wave {n}', { n });
    this.events.announce?.(`${title}\n${fighters}${raid ? `\n${w.bombers![0] === 'ju87' ? t('{n} {type} dive bombers: catch them before they dive!', raid) : t('{n} {type} bombers on their way: stop them!', raid)}` : ''}${below ? `\n${this.sea ? t('Extra points: {n} targets at sea', { n: below }) : t('Extra points: {n} targets on the ground', { n: below })}` : ''}${task}`, raid || below || task ? 5 : 3);
  }

  /** Attacks: blue bombers on their way to the enemy's targets. */
  private strikers: Plane[] = [];
  /** In attacks: the bombers that the player has to cover, until they have dropped their bombs. */
  get charges(): Plane[] {
    return this.rules.strike && !this.gunner && !this.quick ? this.strikers.filter((p) => p.alive && !this.pilots.get(p)?.bombed) : [];
  }
  /** Bombing runs of the blue side in this wave. */
  private runs = 0;
  private sendStrike(plane: PlaneId, count: number): number {
    this.strikers = this.strikers.filter((p) => p.alive && this.gunner);
    this.runs = 0;
    const me = this.player!, [from, to] = this.rules.from, goal = new THREE.Vector3(...this.rules.at, 0);
    const a = THREE.MathUtils.degToRad(from + Math.random() * (to - from)), dir = new THREE.Vector3(Math.cos(a), Math.sin(a), 0), left = this.assets.filter((x) => x.hp > 0);
    this.raidSize = count;
    for (let i = this.strikers.length; i < count; i++) {
      const off = (i - (count - 1) / 2) * 75;
      const at = this.gunner ? me.pos.clone().addScaledVector(me.left, (i % 2 ? -1 : 1) * 60 * (1 + (i >> 1))).addScaledVector(me.fwd, -50)
        : goal.clone().addScaledVector(dir, this.rules.radius * 0.95 + Math.abs(off) * 0.5).add(tmp.set(-dir.y * off, dir.x * off, this.rules.bombersAt));
      at.z = Math.min(this.rules.ceiling - 200, this.rules.bombersAt + (plane === 'ju87' ? 350 : 0) + ((i % 3) - 1) * 35);
      const [p] = this.send('striker', BLUE, plane, 1, at, goal);
      this.strikers.push(p);
      if (this.gunner) this.raids(p);
      else if (left.length) this.target(p, left[i % left.length]);
    }
    return this.strikers.length;
  }
  /** Enemies who leave the player alone and go for the bombers. */
  private lurkers = new Set<Plane>();
  private sendHunters(list: Wave['fighters']): void {
    this.lurkers.clear();
    const lead = this.strikers.find((p) => p.alive);
    if (!lead) return;
    list.forEach(([plane, count, ace], i) => {
      // Ahead of the bombers and to one side, so that there is time to get between them.
      const at = lead.pos.clone().addScaledVector(lead.fwd, 1500 + i * 350).addScaledVector(lead.left, (i % 2 ? -1 : 1) * 700);
      at.z = THREE.MathUtils.clamp(at.z + 150, this.above(at.x, at.y, 200), this.rules.ceiling - 150);
      for (const p of this.send(ace ? 'ace' : 'grunt', RED, plane, count, at, lead.pos)) this.lurkers.add(p);
    });
  }
  /** Lorries one behind the other, the first some way down the road. */
  private sendColumn(count: number): number {
    for (let i = 0; i < count; i++) {
      const q = makeForce('truck', RED, new THREE.Vector3(), 0);
      this.convoy.set(q, 2600 + (count - 1 - i) * 34 + (i % 3) * 6);
      this.targets.push(q);
      this.add(q.object);
    }
    this.driveColumn(0);
    return count;
  }
  /** Freighters in line, and their escort on both sides of them. Only those in line have to be sunk. */
  private sendConvoy(ships: Force[]): void {
    const line: Force[] = ships.filter((k) => k === 'freighter' || k === 'cruiser'), escort = ships.filter((k) => k !== 'freighter' && k !== 'cruiser'), head = 620 + line.length * 190;
    const put = (kind: Force, along: number, aside: number) => {
      const q = makeForce(kind, RED, new THREE.Vector3(), 0);
      Object.assign(q, { vital: line.includes(kind), aside });
      this.convoy.set(q, along);
      this.targets.push(q);
      this.add(q.object);
    };
    line.forEach((k, i) => put(k, head - i * 190, 0));
    escort.forEach((k, i) => put(k, head + 40 - (i >> 1) * 230, (i % 2 ? -1 : 1) * (k === 'boat' ? 150 : 105)));
    this.driveColumn(0);
  }
  /** What the wave is about. */
  private aimAt(kinds: Force[]): void {
    for (const q of this.targets) q.vital = q.hp > 0 && !!q.fixed && kinds.includes(q.kind as Force);
    this.sorties = 3 * this.hangars.length;
    this.nextSortie = this.time + 14;
  }
  /** What is left of it. */
  get goals(): GroundTarget[] {
    return this.targets.filter((q) => q.vital && q.hp > 0);
  }
  /** The same in words: 2 × freighter, 1 × destroyer. */
  get listed(): string {
    return this.words(this.goals);
  }
  private words(list: GroundTarget[]): string {
    const n = new Map<Force, number>();
    for (const q of list) n.set(q.kind as Force, (n.get(q.kind as Force) ?? 0) + 1);
    return [...n].map(([k, i]) => `${i} × ${t(FORCES[k].name)}`).join(', ');
  }
  /** The enemy's base, there from the start. */
  private build(base: NonNullable<ArcadeRules['base']>, side: Side = RED): void {
    for (const [kind, x, y, heading] of base) {
      const id = side === BLUE ? this.choice.plane : quickTypes(this.choice.plane)[0];
      let parked: THREE.Object3D | undefined;
      if (kind === 'plane') {
        // Whatever has already been loaded; another type is as good.
        const make = this.teams[side].get(id) ?? [...this.teams[side].values()][0];
        if (!make) continue;
        parked = new THREE.Group();
        const { root } = (make.mates ?? make)();
        root.rotation.y = -0.17; // tail on the ground
        root.position.z = 1.5;
        parked.add(root);
      }
      const q = makeForce(kind, side, new THREE.Vector3(x, y, this.terrainAt(x, y) ?? 0), heading, parked);
      q.fixed = true;
      q.object.position.copy(q.pos);
      this.settle(q);
      this.targets.push(q);
      this.add(q.object);
    }
  }
  /** A convoy of the player's side: its ships one behind the other on the road, and the escort beside them. */
  private setOut(): void {
    const { escort, road } = this.rules;
    if (!escort || !road) return;
    this.assets.forEach((a, i) => this.course.set(a, 1500 - i * 230));
    escort.forEach((kind, i) => {
      const q = makeForce(kind, BLUE, new THREE.Vector3(), 0);
      Object.assign(q, { fixed: true, aside: (i % 2 ? -1 : 1) * 130 });
      this.guards.push(q);
      this.targets.push(q);
      this.add(q.object);
    });
    this.steam(0);
  }
  /** Ships of the player's convoy: how far along the road each one is, m. */
  private course = new Map<Asset, number>();
  private guards: GroundTarget[] = [];
  private steam(dt: number): void {
    if (!this.course.size) return;
    const [[ax, ay], [bx, by]] = this.rules.road!, long = Math.hypot(bx - ax, by - ay), c = (bx - ax) / long, s = (by - ay) / long, way = Math.atan2(s, c);
    let first = -Infinity, speed = 0;
    for (const [a, before] of this.course) {
      // They wait off the port for the battle to end.
      const at = a.hp > 0 ? Math.min(before + STEAM * dt, long - 150 - 230 * this.assets.indexOf(a)) : before;
      if (at > before) speed = STEAM;
      this.course.set(a, at);
      a.pos.set(ax + c * at, ay + s * at, 0);
      a.heading = way;
      if (a.hp > 0) first = Math.max(first, at);
    }
    this.guards.forEach((q) => {
      if (q.hp <= 0) return;
      const at = Math.max(first, 900) - 200;
      q.heading = way;
      q.vel!.set(c * speed, s * speed, 0);
      q.pos.set(ax + c * at - s * q.aside!, ay + s * at + c * q.aside!, 0);
    });
  }
  /** Endless: it is built again. */
  private rebuild(): void {
    for (const q of this.targets.filter((o) => o.fixed)) this.forget(q);
    this.build(this.rules.base!);
  }
  /** Every wave the guns that were lost are replaced, and more are brought up; what they defend is not. */
  private digIn(n: number): void {
    if (n < 2) return;
    const armed = ([kind]: NonNullable<ArcadeRules['base']>[0]) => !!(FORCES[kind].range || FORCES[kind].stream || FORCES[kind].rocket);
    const wanted = [...this.rules.base!.filter(armed), ...DUG_IN.filter(([from]) => n >= from).map(([, ...it]) => it)];
    this.build(wanted.filter(([kind, x, y]) => {
      const old = this.targets.find((q) => q.fixed && q.kind === kind && Math.hypot(q.pos.x - x, q.pos.y - y) < 1);
      if (old && old.hp > 0) return false;
      if (old) this.forget(old);
      return true;
    }));
  }
  /** Somebody on the ground has the player in the sights, and tells the fighters. */
  private get reported(): boolean {
    const me = this.player;
    return !!this.rules.base && !this.dark && !!me?.alive && this.targets.some((q) => {
      const f = FORCES[q.kind as Force];
      return q.hp > 0 && q.side === RED && q.pos.distanceTo(me.pos) < Math.max(f.range ?? 0, f.stream ?? 0);
    });
  }
  private forget(q: GroundTarget): void {
    this.remove(q.object);
    this.gunTimers.delete(q);
    this.targets.splice(this.targets.indexOf(q), 1);
  }
  private get hangars(): GroundTarget[] {
    return this.targets.filter((q) => q.kind === 'hangar' && q.fixed && q.hp > 0);
  }
  /** Fighters that may still take off in this wave, and when the next one does. */
  private sorties = 0;
  private nextSortie = 0;
  /** While there are hangars, fighters come out of them. */
  private scramble(): void {
    if (!this.fighting || this.sorties <= 0 || this.time < this.nextSortie) return;
    const all = this.hangars, from = all[Math.floor(Math.random() * all.length)];
    if (!from) return void (this.sorties = 0);
    this.sorties--;
    this.nextSortie = this.time + 10;
    const w = waveOf(this.rules, this.wave)!, type = w.fighters[0][0], out = new THREE.Vector3(Math.cos(from.heading), Math.sin(from.heading), 0);
    const at = from.pos.clone().addScaledVector(out, 70);
    const [p] = this.send('grunt', RED, type, 1, at, at.clone().add(out));
    p.pos.z = this.above(at.x, at.y, 28);
    p.vel.copy(out).multiplyScalar(p.speed);
    if (p.model.pipes?.length) this.fumes(p, 3, 0.2);
    this.events.news(t('A fighter takes off from the hangars'), BLUE);
  }
  private driveColumn(dt: number): void {
    const road = this.rules.road;
    if (!road) return;
    // With nothing left to protect, the escort stays where it is.
    if (this.rules.torpedoes && !this.goals.length) this.convoy.clear();
    for (const [q, before] of this.convoy) {
      if (q.hp <= 0) {
        this.convoy.delete(q);
        continue;
      }
      const speed = q.afloat ? SHIP : LORRY;
      let left = before + speed * dt;
      this.convoy.set(q, left);
      let i = 0, long = 0;
      for (; i < road.length - 1; i++) {
        long = Math.hypot(road[i + 1][0] - road[i][0], road[i + 1][1] - road[i][1]);
        if (left < long) break;
        left -= long;
      }
      if (i === road.length - 1) {
        this.convoy.delete(q);
        this.targets.splice(this.targets.indexOf(q), 1);
        this.remove(q.object);
        if (q.vital || !q.afloat) this.leaked++;
        this.gunTimers.delete(q);
        this.events.news(q.afloat ? t('{name} has reached the port', { name: t(q.name) }) : t('A lorry has got through'), BLUE);
        continue;
      }
      const [ax, ay] = road[i], [bx, by] = road[i + 1], k = left / long, want = Math.atan2(by - ay, bx - ax);
      q.pos.set(ax + (bx - ax) * k - Math.sin(want) * (q.aside ?? 0), ay + (by - ay) * k + Math.cos(want) * (q.aside ?? 0), 0);
      if (!q.afloat) q.pos.z = this.terrainAt(q.pos.x, q.pos.y) ?? q.object.position.z;
      q.heading = want;
      q.vel!.set(Math.cos(want) * speed, Math.sin(want) * speed, 0);
      if (q.afloat) continue; // afloat()
      q.object.position.copy(q.pos);
      q.object.rotation.z = want;
      this.settle(q);
    }
  }
  get lorries(): number {
    return this.convoy.size;
  }

  /** Free for all: one by one, all round the player and at every height, each flying its own way. */
  private scatterRivals(fighters: Wave['fighters']): void {
    const me = this.player!, all = fighters.flatMap(([plane, count, ace]) => Array.from({ length: count }, () => [plane, ace] as const));
    all.forEach(([plane, ace], i) => {
      // The golden angle spreads them evenly over the disc, leaving some room round the player.
      const a = i * 2.39996, r = this.rules.radius * 0.8 * Math.sqrt((i + 0.5) / all.length);
      const at = new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0);
      if (Math.hypot(at.x - me.pos.x, at.y - me.pos.y) < 450) at.multiplyScalar(-1);
      at.z = THREE.MathUtils.clamp(Math.max(this.above(at.x, at.y, 200), me.pos.z - 100 + (i % 5) * 80), 0, this.rules.ceiling - 200);
      const way = Math.random() * Math.PI * 2;
      this.send(ace ? 'ace' : 'grunt', RED, plane, 1, at, at.clone().add(tmp.set(Math.cos(way) * 500, Math.sin(way) * 500, 0)));
    });
  }

  /** Quick fights: whoever was waiting takes the place of those shot down, from the edge of the area. */
  private arrive(): void {
    if (this.time < this.nextArrival || (!this.reserve.rep.length && !this.reserve.nat.length)) return;
    this.nextArrival = this.time + ARRIVALS;
    const me = this.player!;
    for (const side of [BLUE, RED]) {
      const waiting = this.reserve[side], flying = this.planes.filter((p) => p.side === side && p.alive && p !== me && !this.bosses.has(p)).length;
      const n = Math.min(FLIGHT, waiting.length, this.room[side] - flying);
      if (n <= 0 || (n < 3 && waiting.length >= 3)) continue;
      // Friends from behind the player, enemies from anywhere else.
      const home = Math.atan2(me.pos.y, me.pos.x), a = side === BLUE ? home : home + Math.PI + (Math.random() - 0.5) * 3, r = this.rules.radius * 0.82;
      const at = new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0);
      at.z = THREE.MathUtils.clamp(Math.max(this.above(at.x, at.y, 220), this.rules.level + Math.random() * 250), 0, this.rules.ceiling - 200);
      for (const [i, [plane, ace]] of waiting.splice(0, n).entries()) {
        const slot = at.clone().add(tmp.set((i % 3) * 40 - 40, Math.floor(i / 3) * 45, (i % 2) * 25));
        this.send(ace ? 'ace' : side === BLUE ? 'wingman' : 'grunt', side, plane, 1, slot, new THREE.Vector3());
      }
      this.events.news(side === BLUE ? t('{n} more blue aircraft arrive', { n }) : t('{n} more red aircraft arrive', { n }), null);
    }
  }

  // ---- On the ground and at sea ----

  /** Puts red forces where there is room: boats off the city, lorries and guns elsewhere. Returns how many are there. */
  private landForces(count: number): number {
    for (let i = this.targets.length - 1; i >= 0; i--) {
      if (this.targets[i].hp > 0 || this.targets[i].fixed) continue;
      this.forget(this.targets[i]);
    }
    const roaming = () => this.targets.filter((q) => !q.fixed && !q.vital && !this.convoy.has(q)).length;
    const { sea } = this;
    let left = count - roaming();
    for (let tries = 0; left > 0 && tries < 400; tries++) {
      const a = Math.random() * Math.PI * 2, r = this.rules.radius * 0.8 * Math.sqrt(Math.random()), x = Math.cos(a) * r, y = Math.sin(a) * r;
      const around = [[0, 0], [45, 0], [-45, 0], [0, 45], [0, -45]].map(([dx, dy]) => this.terrainAt(x + dx, y + dy));
      if (around.some((h) => h === null)) continue;
      const heights = around as number[], low = Math.min(...heights), high = Math.max(...heights);
      if (sea ? high > 0.8 : high - low > 16 || low < 1) continue;
      if (this.targets.some((q) => Math.hypot(q.pos.x - x, q.pos.y - y) < 260) || this.assets.some((q) => Math.hypot(q.pos.x - x, q.pos.y - y) < 420)) continue;
      // Not under the houses of a city.
      if (!sea && this.rules.city && (this.ground(x, y) ?? 0) > low + 6) continue;
      const heading = Math.random() * Math.PI * 2;
      const group = this.pickForces(sea).slice(0, left);
      group.forEach((kind, i) => {
        const pos = new THREE.Vector3(x + Math.cos(heading) * i * 17, y + Math.sin(heading) * i * 17, 0);
        pos.z = this.terrainAt(pos.x, pos.y) ?? low;
        const q = makeForce(kind, RED, pos, heading);
        q.object.position.copy(pos);
        this.settle(q);
        this.targets.push(q);
        this.add(q.object);
      });
      left -= group.length;
    }
    return count ? roaming() : 0;
  }
  /** One group of them: only lorries and guns at first, and then those that shoot better. */
  private pickForces(sea: boolean): Force[] {
    const hard = this.quick || this.wave > 2, k = Math.random();
    if (sea) return hard && k < 0.22 ? ['destroyer'] : hard && k < 0.45 ? ['freighter'] : ['boat'];
    if (!hard || k < 0.35) return ['gun', 'truck', 'truck'];
    return k < 0.6 ? ['tank', 'tank', 'flak'] : k < 0.8 ? ['rockets', 'truck', 'gun'] : ['flak', 'fuel', 'fuel'];
  }
  /** The enemy's forces are boats. */
  private get sea(): boolean {
    return !!(this.rules.city || this.rules.coast) && !this.rules.inland;
  }
  private workForces(dt: number): void {
    let wake = 0;
    for (const q of this.targets) {
      const spec = FORCES[q.kind as Force];
      if (q.afloat) this.sail(q, dt);
      // The nearest ship is number 0 only by chance; there are few, and all of them have a wake while there is room.
      if (q.afloat && q.hp > 0 && this.marine) this.effects.sea?.wake(wake++, q.pos.x, q.pos.y, Math.cos(q.heading), Math.sin(q.heading), q.half[0] * 2, q.vel!.length());
      if (q.hp > 0 && q.object instanceof Armed && q.object.mounts.length) {
        // Its guns follow whoever is near, a little before they can reach.
        const seen = this.nearest(q, 1.25 * Math.max(spec.range ?? 0, spec.stream ?? 0, spec.rocket ?? 0));
        q.object.follow(seen && q.object.worldToLocal(aimed.copy(seen.p.pos)), dt);
      }
      if (q.hp > 0 && q.object instanceof Ship) this.steamUp(q.object, dt, q.vel!.length());
      if (q.hp > 0) this.fight(q, spec, dt);
    }
    for (const [a, at] of this.course) if (a.hp > 0) this.effects.sea?.wake(wake++, a.pos.x, a.pos.y, Math.cos(a.heading), Math.sin(a.heading), 100, at > 0 && this.moving(a) ? STEAM : 0);
    if (this.marine) for (; wake < 6; wake++) this.effects.sea?.wake(wake, 0, 0, 1, 0, 0, 0);
    // Streams of tracers, a few bullets at a time.
    this.streams = this.streams.filter((s) => {
      if (s.from.hp <= 0 || !s.at.alive) return false;
      for (s.wait -= dt; s.wait <= 0 && s.left > 0; s.wait += 0.075, s.left--) this.spit(s.from, s.at);
      return s.left > 0;
    });
  }
  /** Smoke of the boilers. */
  private steamUp(ship: Ship, dt: number, speed: number): void {
    for (const at of ship.model.smoke) {
      if (Math.random() > dt * (speed > 1 ? 4 : 1.4)) continue;
      ship.localToWorld(aimed.set(...at));
      this.effects.puff(aimed, normal.set(2, 1, 3.2), { size: 1.1, grow: 0.5, life: 2.8, color: [0.05, 0.048, 0.045], to: [0.16, 0.16, 0.16], alpha: speed > 1 ? 0.13 : 0.08, drag: 0.5 }, 0.2, 0.3);
    }
  }
  /** The wakes on the sea are for its ships: other places have traffic of their own. */
  private get marine(): boolean {
    return !!this.rules.road && !!(this.rules.torpedoes || this.rules.escort);
  }
  private moving(a: Asset): boolean {
    const [[ax, ay], [bx, by]] = this.rules.road!;
    return this.course.get(a)! < Math.hypot(bx - ax, by - ay) - 151 - 230 * this.assets.indexOf(a);
  }
  /** Those of a convoy keep to its course; the rest go round in slow circles, but never ashore. */
  private sail(q: GroundTarget, dt: number): void {
    const up = q.hp > 0, big = q.half[0] > 30;
    if (!this.convoy.has(q) && !this.guards.includes(q)) {
      const speed = up ? (big ? 6 : 9) : 0;
      q.vel!.set(Math.cos(q.heading) * speed, Math.sin(q.heading) * speed, 0);
      const ahead = this.terrainAt(q.pos.x + q.vel!.x * (big ? 40 : 14), q.pos.y + q.vel!.y * (big ? 40 : 14));
      q.heading += dt * (ahead !== null && ahead > 0.8 ? (big ? 0.25 : 0.5) : big ? 0.012 : 0.03) * (up ? 1 : 0);
      q.pos.addScaledVector(q.vel!, dt);
    }
    q.pos.setZ(0);
    // Large ones go down slowly, by the stern.
    const down = q.burnt * (big ? 0.55 : 0.35);
    q.object.position.copy(q.pos).setZ(up ? Math.sin(this.time + q.heading * 5) * 0.15 : -Math.min(big ? 34 : 9, down));
    q.object.rotation.set(big && !up ? Math.min(0.35, q.burnt * 0.012) : 0, up ? (big ? 0 : -0.04) : big ? -Math.min(0.34, q.burnt * 0.014) : 0.25, q.heading, 'ZYX');
  }
  /** Bursts of bullets on their way. */
  private streams: { from: GroundTarget; at: Plane; left: number; wait: number }[] = [];
  /** Whoever is nearest within reach; the player counts as a little nearer. */
  private nearest(q: GroundTarget, range: number): { p: Plane; d: number } | null {
    let best: Plane | null = null, near = range;
    for (const p of this.enemiesOf(q.side)) {
      const d = p.alive ? p.pos.distanceTo(q.pos) * (p === this.player ? 0.8 : 1) : Infinity;
      if (d < near && !(d > 250 && this.choice.clouds.fogged(q.pos, p.pos))) [best, near] = [p, d];
    }
    return best && { p: best, d: near };
  }
  private fight(q: GroundTarget, { range, bursts = 1, stream, rounds = 0, rocket }: ForceSpec, dt: number): void {
    if (!range && !stream && !rocket) return;
    const { skill } = this.choice, timers = this.gunTimers.get(q) ?? { flak: 1 + Math.random() * 2, stream: 1 + Math.random() * 3, rocket: 4 + Math.random() * 6 };
    this.gunTimers.set(q, timers);
    if (range && (timers.flak -= dt) <= 0) {
      timers.flak = 1.5 + Math.random() * 1.3 - 0.6 * skill;
      const seen = this.nearest(q, range);
      if (seen && seen.p.pos.z >= q.pos.z + 15) for (let i = 0; i < bursts; i++) this.burstNear(seen.p, seen.d);
    }
    if (stream && (timers.stream -= dt) <= 0) {
      const seen = this.nearest(q, stream);
      timers.stream = seen ? 3.4 + Math.random() * 1.8 - 1.2 * skill : 0.6;
      if (seen) this.streams.push({ from: q, at: seen.p, left: rounds, wait: 0 });
    }
    if (rocket && (timers.rocket -= dt) <= 0) {
      const seen = this.nearest(q, rocket);
      timers.rocket = seen ? 11 + Math.random() * 5 - 4 * skill : 1;
      if (!seen || seen.p.pos.z < q.pos.z + 40 || (seen.p === this.player && this.safe)) return;
      const from = q.pos.clone().setZ(q.pos.z + 3 + q.half[2]), dir = tmp.copy(seen.p.pos).sub(from).normalize().setZ(0.75).clone();
      this.flying.launch(from, dir, seen.p);
      this.events.sound('missile', from);
    }
  }
  /** A shell that bursts near where the aircraft will be: turning throws them off. */
  private burstNear(p: Plane, d: number): void {
    const at = p.pos.clone().addScaledVector(p.vel, 0.25), off = (26 + d * 0.05 * (1.4 - this.choice.skill)) * this.gloom(p) * (this.rules.base ? 0.62 : 1), r = () => (Math.random() + Math.random() - 1) * off;
    at.add(tmp.set(r(), r(), r() * 0.7));
    this.effects.flak(at);
    this.events.sound('flak', at);
    const miss = at.distanceTo(p.pos);
    if (miss < 22) this.hurt(p, 13 * (1 - miss / 28), null);
  }
  /** Whoever fires from the ground, as far as bullets are concerned: an aircraft that isn't one. */
  private crewOf(q: GroundTarget): Plane {
    let by = this.gunners.get(q);
    if (!by) this.gunners.set(q, (by = { pilot: t(q.name), side: q.side, alive: true, kills: 0, vel: new THREE.Vector3(), arcade: { real: false }, spec: { nick: t(q.name) }, pos: q.pos } as unknown as Plane));
    return by;
  }
  private gunners = new WeakMap<GroundTarget, Plane>();
  private spit(q: GroundTarget, p: Plane): void {
    const SPEED = 620, from = q.pos.clone().setZ(q.pos.z + q.half[2] + (q.half[0] > 30 ? 5 : 1.4));
    if (q.object instanceof Armed && q.object.mounts.length) q.object.localToWorld(q.object.muzzle(Math.floor(Math.random() * q.object.mounts.length), from));
    else if (q.half[0] > 30) from.addScaledVector(tmp.set(Math.cos(q.heading), Math.sin(q.heading), 0), (Math.random() - 0.5) * q.half[0]);
    const d = from.distanceTo(p.pos);
    // They aim ahead, but don't follow a turn: whoever keeps on turning is hard to hit.
    const dir = p.pos.clone().addScaledVector(p.vel, (d / SPEED) * (0.8 + 0.2 * this.choice.skill)).sub(from);
    dir.z += 0.5 * 9.81 * (d / SPEED) ** 2;
    this.shoot(this.crewOf(q), from, dir.normalize(), SPEED, 1.1, (0.034 - 0.014 * this.choice.skill) * this.gloom(p));
  }
  protected override targetLost(q: GroundTarget, by: Plane): void {
    const name = t(FORCES[q.kind as Force].name);
    if (q.kind === 'fuel' || q.half[0] > 30) this.events.sound('bomb', q.pos);
    // Burning fuel takes with it whatever is beside it, one after another.
    if (q.kind === 'fuel') for (const o of [...this.targets]) if (o !== q && o.side === q.side && !o.afloat && o.pos.distanceTo(q.pos) < 38) this.fires.push({ q: o, by, at: this.time + 0.35 + Math.random() * 0.4 });
    this.events.news(by === this.player ? t('You destroyed: {name}', { name }) : t('{by} destroyed: {name}', { by: by.pilot, name }), q.side);
    if (by !== this.player) return;
    this.award(FORCES[q.kind as Force].points * this.combo, `${name}${this.combo > 1 ? ` ×${this.combo}` : ''}`);
    if (this.combo > 1) this.comboLeft = COMBO_TIME + this.loadout.mods.combo; // keeps it alive, but only kills raise it
  }

  /** Quick fights: the bosses, spread out on the far side of the area. */
  private sendBosses(ahead: number, all: PlaneId[]): void {
    all.forEach((plane, i) => {
      const a = ahead + (i - (all.length - 1) / 2) * Math.min(0.75, 4.4 / all.length), r = this.rules.radius * (0.5 + 0.18 * (i % 2));
      const at = new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0);
      at.z = THREE.MathUtils.clamp(Math.max(this.above(at.x, at.y, 260), this.rules.level + 60 + (i % 3) * 110), 0, this.rules.ceiling - 220);
      const [p] = this.send('boss', RED, plane, 1, at, new THREE.Vector3());
      const { orders } = this.pilots.get(p)!;
      orders.roam = true;
      orders.altitude = at.z;
      this.wander(p);
      if (plane === 'hydra') this.brood.set(p, { out: [], next: this.time + 8 });
    });
  }
  /** Somewhere else to go, across the area and not over the highest ground. */
  private wander(p: Plane): void {
    const { orders } = this.pilots.get(p)!, from = Math.atan2(p.pos.y, p.pos.x);
    let best = Infinity;
    for (let i = 0; i < 6; i++) {
      const a = from + Math.PI + (Math.random() - 0.5) * 2.2, r = this.rules.radius * (0.25 + 0.4 * Math.random()), x = Math.cos(a) * r, y = Math.sin(a) * r;
      const high = Math.max(...[0.25, 0.5, 0.75, 1].map((k) => this.ground(p.pos.x + (x - p.pos.x) * k, p.pos.y + (y - p.pos.y) * k) ?? 0));
      if (high >= best) continue;
      best = high;
      orders.goal = new THREE.Vector3(x, y, 0);
    }
  }
  /** Bosses of quick fights change course; carrier airships launch fighters from under the hull. */
  private leadBosses(): void {
    for (const p of this.bosses.keys()) {
      const { orders } = this.pilots.get(p) ?? {};
      if (!p.alive || !orders?.roam) continue;
      if (Math.hypot(orders.goal.x - p.pos.x, orders.goal.y - p.pos.y) < (p.spec.hull ? 250 : 600)) this.wander(p);
      const b = this.brood.get(p);
      if (!b || this.time < b.next) continue;
      b.next = this.time + LAUNCH.every;
      b.out = b.out.filter((q) => q.alive);
      for (let i = 0; i < LAUNCH.together && b.out.length < LAUNCH.most; i++) {
        const at = p.pos.clone().addScaledVector(p.fwd, 40 - i * 55);
        at.z -= p.spec.hull!.radius + 14;
        b.out.push(...this.send('grunt', RED, quickTypes(this.choice.plane)[0], 1, at, at.clone().add(p.fwd)));
      }
    }
  }
  private get bossNews(): string {
    const n = new Map<string, number>();
    for (const b of this.bosses.keys()) n.set(b.spec.nick, (n.get(b.spec.nick) ?? 0) + 1);
    return n.size ? `\n${t('Super bosses')}: ${[...n].map(([name, k]) => (k > 1 ? `${k} × ${name}` : name)).join(', ')}` : '';
  }

  /** Bombers fly in from outside the area, side by side, each towards its own target. */
  private sendBombers(plane: PlaneId, count: number, cast: 'bomber' | 'boss' = 'bomber'): void {
    const [from, to] = this.rules.from, a = THREE.MathUtils.degToRad(from + Math.random() * (to - from));
    const goal = new THREE.Vector3(this.rules.at[0], this.rules.at[1], 0), dir = new THREE.Vector3(Math.cos(a), Math.sin(a), 0);
    // Far enough for about a minute's flight.
    const speed = SPECS[plane].vmax * 0.35 + 42;
    const d = plane === 'zeppelin' ? 1500 : plane === 'ju87' ? speed * 48 : Math.max(this.rules.radius * 0.95, speed * 55);
    const high = Math.min(this.rules.ceiling - 200, this.rules.bombersAt + (plane === 'ju87' ? 350 : 0));
    for (let i = 0; i < count; i++) {
      const off = (i - (count - 1) / 2) * Math.max(90, SPECS[plane].span * 3.5);
      const at = goal.clone().addScaledVector(dir, d + Math.abs(off) * 0.6).add(new THREE.Vector3(-dir.y * off, dir.x * off, high + (i % 2) * 40));
      const [p] = this.send(cast, RED, plane, 1, at, goal);
      const asset = this.assets.filter((x) => x.hp > 0)[i % Math.max(1, this.assets.filter((x) => x.hp > 0).length)];
      if (asset) this.target(p, asset);
    }
  }
  private target(p: Plane, a: Asset): void {
    this.aims.set(p, a);
    this.pilots.get(p)!.orders.goal = a.pos;
  }

  /** Forgets aircraft that are gone. */
  private tidy(): void {
    for (let i = this.planes.length - 1; i >= 0; i--) {
      const p = this.planes[i];
      if (p.state !== 'gone' || p === this.player) continue;
      this.planes.splice(i, 1);
      this.remove(p.holder);
      this.pilots.delete(p);
      for (const m of [this.aces, this.lastBounce, this.passed, this.shooters, this.damages, this.aims, this.fuel, this.back, this.outer, this.lastBump, this.gliding]) m.delete(p);
      this.bosses.delete(p);
      this.brood.delete(p);
    }
  }

  protected override judge(): void {
    if (this.outcome !== 'running') return;
    if (this.rules.strike && this.fighting && this.assets.every((a) => a.hp <= 0)) {
      this.award(1000 + this.lives * 500, t('All the targets destroyed'));
      if (this.waves === Infinity) {
        // They are built again, and the attack goes on.
        for (const a of this.assets) [a.hp, a.gone] = [100, 0];
        return;
      }
      this.outcome = 'won';
      return;
    }
    if (this.leaked > (this.rules.leak ?? Infinity)) {
      this.ending = this.rules.torpedoes ? t('Too many ships have reached the port.') : t('Too many lorries have got through.');
      this.outcome = 'lost';
      return;
    }
    if (!this.rules.strike && this.assets.length && this.assets.every((a) => a.hp <= 0)) {
      this.ending = this.rules.assets === 'ships' ? t('All the ships have been sunk.') : this.rules.assets === 'airfield' ? t('The airfield has been destroyed.') : this.rules.assets === 'station' ? t('The radar station has been destroyed.') : this.rules.assets === 'bridges' ? t('All the bridges have been cut.') : this.rules.assets === 'suspension' ? t('The bridge has fallen.') : this.rules.assets === 'factory' ? t('The Pirelli works are in ruins.') : this.rules.assets === 'yards' ? t('Everything the battery defends has been destroyed.') : t('The camp has been destroyed.');
      this.outcome = 'lost';
      return;
    }
    if (!this.fighting || this.enemies || this.lives <= 0 || this.convoy.size || this.goals.length) return;
    // The bombers still have to drop their load.
    if (this.gunner && !this.post && this.runs < 1 + this.strikers.filter((p) => p.alive).length) return;
    if (this.rules.strike && !this.gunner && (this.strikers.some((p) => p.alive && !this.pilots.get(p)!.bombed) || this.bombs.length || this.pendingDrops.length)) return;
    this.fighting = false;
    if (this.lastDown && this.time - this.lastDown.at < 0.5) this.finale = this.lastDown.p;
    if (this.quick) {
      this.award(500 + this.lives * 500, this.freeForAll ? t('Last one flying') : t('Victory'));
      this.outcome = 'won';
      return;
    }
    const standing = this.rules.strike ? 0 : this.assets.filter((a) => a.hp > 0).length;
    if (this.rules.strike && this.wave >= this.waves) {
      this.ending = t('The targets are still standing.');
      this.outcome = 'lost';
      return;
    }
    this.award(200 + 100 * standing + Math.max(0, 600 - 6 * this.waveTime), t('Wave {n} cleared', { n: this.wave }));
    if (this.wave >= this.waves) {
      this.award(this.lives * 500, this.post ? t('{n} guns left', { n: this.lives }) : t('{n} aircraft left', { n: this.lives }));
      this.outcome = 'won';
      return;
    }
    const me = this.player!;
    if (me.alive) {
      me.hp = Math.min(me.spec.hp, me.hp + 40);
      this.damages.get(me)!.repair(0.45);
      this.gliding.delete(me);
      me.ammo = me.spec.ammo;
    }
    if (!this.rules.strike) for (const a of this.assets) if (a.hp > 0) a.hp = Math.min(100, a.hp + 25);
    let extra = this.post ? t('The battery has been repaired') : t('Your aircraft has been patched up');
    if (this.rules.mode === 'endless' && this.wave % 5 === 0) {
      this.lives++;
      extra = this.post ? t('One more gun') : t('An extra aircraft');
      this.leaked = Math.max(0, this.leaked - 1);
      const lost = this.rules.strike ? null : this.assets.find((a) => a.hp <= 0);
      if (lost) {
        lost.hp = 100;
        lost.gone = 0;
        extra = this.post ? t('One more gun, and a station rebuilt') : this.rules.assets === 'ships' ? t('An extra aircraft and a new ship') : this.rules.assets === 'camp' ? t('An extra aircraft and part of the camp rebuilt') : t('An extra aircraft and part of what you defend rebuilt');
      }
    }
    this.pause = BREAK;
    const offer = this.pickFrom();
    this.offer = offer.length ? offer : null;
    this.events.announce?.(`${t('Wave {n} cleared', { n: this.wave })}\n${extra}`, 3);
  }

  // ---- Score ----

  /** Points given (attacking) or taken away (defending) for the damage to the town. */
  harmPoints = 0;
  /** What has already been counted of it, and when to look again. */
  private harmSeen = 0;
  private harmAt = 0;
  /** In a free for all it is nobody's town. */
  countHarm(): void {
    this.harmAt = this.time + 2;
    if (!this.marks || this.freeForAll || this.freeFlight) return;
    const due = Math.round((this.marks.harm.worth * this.factor) / 10) * 10, more = due - this.harmSeen;
    if (more <= 0) return;
    this.harmSeen = due;
    // Never below nothing.
    const n = this.rules.strike ? more : -Math.min(more, this.score);
    if (!n) return;
    this.score += n;
    this.harmPoints += n;
    this.popups.push({ text: `${n > 0 ? '+' : '−'}${Math.abs(n)}  ${t('Damage to the town')}`, at: this.time });
    if (this.popups.length > 4) this.popups.shift();
  }
  private award(points: number, label: string): void {
    const n = Math.round((points * this.factor) / 10) * 10;
    if (n <= 0) return;
    this.score += n;
    this.popups.push({ text: `+${n}  ${label}`, at: this.time });
    if (this.popups.length > 4) this.popups.shift();
  }

  protected override down(p: Plane, crashed: boolean): void {
    const kills = this.playerKills, bomber = this.isBomber(p), boss = this.bossOf(p);
    super.down(p, crashed);
    if (this.stock !== null && p.side === BLUE && !this.strikers.includes(p)) this.stock = Math.max(0, this.stock - 1);
    const member = this.crew?.find((c) => c.plane === p), killer = p.side === RED ? this.crew?.find((c) => c.plane && c.plane === p.lastHitBy) : null;
    if (member) this.fateOf(member, crashed);
    if (killer && this.time - p.lastHitTime < 20) killer.kills++;
    if (p.side === RED || (p === this.player && this.lives <= 1)) this.lastDown = { p, at: this.time };
    if (p === this.player && this.post) {
      p.state = 'gone';
      this.lastDown = null;
    }
    if (boss) {
      if (this.playerKills > kills) this.felled.add(p.spec.id);
      if (!p.spec.hull) this.breakOff(p, Math.random() < 0.5 ? 'wingL' : 'wingR');
      this.award((p.spec.hull ? 3000 : 2000) * (this.playerKills > kills ? 1 : 0.5), t('{name} destroyed', { name: p.spec.nick }));
      this.events.announce?.(t('{name} destroyed', { name: p.spec.nick }), 4);
    }
    this.debris.scatter(p.pos, p.vel, bomber ? 16 : 9);
    if (p === this.player) {
      this.ice = 0;
      if (this.freeFlight) return;
      this.lives = Math.min(this.lives - 1, this.stock ?? Infinity);
      this.ownLosses++;
      if (this.lives <= 0 && !this.post) this.finale = p;
      this.combo = 1;
      return;
    }
    if (p.side !== RED) return;
    this.effects.explosion(p.pos, bomber ? 17 : 9, false);
    if (this.playerKills === kills) return;
    const me = this.player!, { mods } = this.loadout;
    if (mods.leech && me.alive) {
      me.hp = Math.min(me.spec.hp, me.hp + mods.leech * me.spec.hp);
      this.damages.get(me)!.mend(mods.leech);
    }
    if (boss) return;
    const ace = this.aces.has(p), stopped = bomber && !this.pilots.get(p)!.bombed;
    this.award((bomber ? (stopped ? 400 : 200) : ace ? 250 : 100) * this.combo, `${ace ? t('Ace') : stopped ? t('{name} stopped', { name: p.spec.nick }) : p.spec.nick}${this.combo > 1 ? ` ×${this.combo}` : ''}`);
    if (this.stalk.ambushed(p, this.time)) this.award(100, t('Ambush'));
    this.bestCombo = Math.max(this.bestCombo, this.combo);
    this.combo = Math.min(COMBO_MAX + mods.comboMax, this.combo + 1);
    this.comboLeft = COMBO_TIME + mods.combo;
  }

  // ---- Vapour ----

  /** High up the exhaust freezes into a white trail that everyone sees. */
  trails(p: Plane): boolean {
    return p.alive && !p.spec.hull && !p.fixed && p.pos.z > this.rules.ceiling - VAPOUR;
  }
  /** Trails high up, and threads from the wingtips in hard turns. Damp air makes more of them. */
  private vapour(p: Plane, dt: number): void {
    const far = this.player ? p.pos.distanceTo(this.player.pos) : Infinity;
    if (!p.alive || p.spec.hull || p.fixed || far > 2600 || this.time < this.safeUntil && p === this.player) return;
    const gone = p.speed * dt, at = (left: number, back: number) => out.set(-back, left, 0).applyQuaternion(p.quat).add(p.pos).addScaledVector(p.vel, -Math.random() * dt);
    if (this.trails(p)) {
      // One puff every so many metres, and more apart from far away.
      const deep = THREE.MathUtils.smoothstep(p.pos.z, this.rules.ceiling - VAPOUR, this.rules.ceiling - VAPOUR + 90);
      if (Math.random() < gone / (far > 1200 ? 26 : 13)) this.effects.puff(at(0, p.spec.length * 0.7), null, { size: 1.5, grow: 0.75, life: 7, color: [0.93, 0.95, 0.98], alpha: 0.42 * deep, drag: 1 }, 0.25, 0.25);
    }
    if (far > 900) return;
    const wet = 0.12 * Math.min(1, this.choice.weather.gust * 2), pull = THREE.MathUtils.smoothstep(p.load / p.spec.gMax, 0.72 - wet, 0.95 - wet);
    if (pull > 0 && p.speed > p.spec.vmax * 0.5) for (const s of [1, -1]) {
      if (Math.random() < gone / 2.2) this.effects.puff(at(s * p.spec.span * 0.49, p.spec.length * 0.12), null, { size: 0.16, grow: 0.5, life: 0.55, color: [0.94, 0.96, 1], alpha: 0.38 * pull, drag: 2 }, 0.02, 0.1);
    }
  }

  // ---- Damage ----

  /** A bullet hole, remembered for the replay. Far from the player it is only made when somebody can see it. */
  private pierce(p: Plane, d: Damage, at: THREE.Vector3, vel: THREE.Vector3, size: number, scorch = false, now = true): void {
    const back = p.quat.clone().invert();
    if (p.strikes.length < 120) p.strikes.push({ at: at.clone().sub(p.pos).applyQuaternion(back), way: vel.clone().sub(p.vel).applyQuaternion(back), size, scorch, shown: now });
    if (now) bulletHole(p, d, at, vel, size, scorch);
  }
  /** Makes the holes that aren't there yet, up to so many. */
  showWounds(p: Plane, most = 26): void {
    const d = this.damages.get(p);
    if (!d) return;
    for (const s of p.strikes) {
      if (s.shown) continue;
      if (most-- <= 0) return;
      s.shown = true;
      bulletHole(p, d, s.at.clone().applyQuaternion(p.quat).add(p.pos), s.way.clone().applyQuaternion(p.quat).add(p.vel), s.size, s.scorch);
    }
  }
  /** The player hits easily and often: against fighters each bullet does less, and more so with the heaviest guns, so that it takes a good burst. */
  protected override punch(b: Bullet, p: Plane): number {
    const full = super.punch(b, p);
    if (this.real || this.post || b.by !== this.player || this.isBomber(p) || this.bossOf(p)) return full;
    return full * (this.quick ? 1 : BURST) * Math.min(1, 60 / firepower(SPECS[this.choice.plane])) ** 0.4;
  }

  protected override impact(p: Plane, inside: THREE.Vector3, wing: boolean, damage: number, by: Plane, at: THREE.Vector3, vel: THREE.Vector3): void {
    if (p === this.player && (this.safe || this.post)) return;
    const d = this.damages.get(p);
    if (!d) return;
    const me = this.player, boss = this.bossOf(p), raw = damage;
    this.pierce(p, d, at, vel, (damage > 2 ? 0.34 : 0.22) * holeScale(p.spec), p === me, by === me || (!!me && at.distanceTo(me.pos) < 500));
    if (by === me && me && this.hides) this.stalk.struck(p, me, this.time);
    damage *= this.grip(p, by) * (by.side === BLUE && this.gifted(by, 'aim') ? 1.35 : 1);
    if (this.quick && !this.real && !boss && p !== me && by !== me && Math.random() < (raw * EVEN[this.freeForAll ? 'all' : 'teams'].lucky * 80 * this.hardship(p)) / p.spec.hp) damage = p.spec.hp * 0.7;
    if (boss) return this.hitBoss(boss, inside, damage, by);
    if (by === me && Math.random() < this.loadout.mods.incendiary) d.alight();
    const before = d.worst;
    this.fails(p, d.hit(inside, wing, (damage * (p === me ? this.toll : 1)) / p.spec.hp), by);
    // Panels fly off as a part gets worse, before it goes altogether.
    if ([0.7, 0.45, 0.2].some((k) => before > k && d.worst <= k)) this.debris.scatter(at, p.vel, 3);
  }
  /** Hits between computer pilots count for less: the kills are for the player, and friends last longer. */
  private grip(p: Plane, by: Plane | null): number {
    const me = this.player;
    if (this.real || !by || p === me || by === me) return 1;
    if (this.quick) return EVEN[this.freeForAll ? 'all' : 'teams'].grip * this.hardship(p);
    // Those who wait for the bombers do bring them down, unless somebody stops them.
    if (this.lurkers.has(by) && this.strikers.includes(p)) return 2;
    // In the campaign what is lost stays lost, so friends do fall.
    return by.side === BLUE ? 0.38 : this.stock !== null ? 0.8 : 0.28;
  }
  /** Quick fights: the team that is losing holds out better, so that they last; 1 = no help. */
  private hardship(p: Plane): number {
    if (this.freeForAll) return 1;
    const left = (side: Side) => this.standing[side] / Math.max(1, this.started[side]);
    return THREE.MathUtils.clamp(left(p.side) / Math.max(0.05, left(p.side === RED ? BLUE : RED)), 0.4, 1);
  }
  /** Fighters in the air now, and at the start. */
  private standing: Record<Side, number> = { rep: 0, nat: 0 };
  private started: Record<Side, number> = { rep: 0, nat: 0 };

  private hitBoss(b: Boss, at: THREE.Vector3, damage: number, by: Plane): void {
    const p = b.plane;
    if (!p.alive) return;
    p.lastHitBy = by;
    p.lastHitTime = this.time;
    const gone = b.hit(at, damage);
    p.hp = Math.max(1, b.left * p.spec.hp);
    if (!gone) return;
    this.loses(b, gone);
    if (by === this.player) this.award(gone.kind === 'gunner' ? 100 : 300, t({ gunner: 'Gunner', engine: 'Engine', cell: 'Gas cell' }[gone.kind]));
    if (b.working) return;
    p.hp = 0;
    this.down(p, false);
  }
  private loses(b: Boss, part: Part): void {
    const p = b.plane, at = b.where(part);
    if (part.kind === 'gunner') {
      p.silenced.add(part.i);
      this.effects.explosion(at, 2.5, false);
      return;
    }
    this.events.sound('boom', at);
    if (part.kind === 'engine') {
      p.model.stopEngine?.(part.i);
      this.damages.get(p)!.engines[part.i] = 0;
      this.effects.explosion(at, 6, false);
      this.debris.scatter(at, p.vel, 7);
      return;
    }
    p.model.burnCell?.(part.i);
    const r = p.spec.hull!.radius;
    for (const dx of [-9, 0, 9]) this.effects.explosion(at.clone().addScaledVector(p.fwd, dx).add(tmp.set(0, 0, r * 0.5)), r * 1.1, false);
    this.debris.scatter(at, p.vel, 12);
    if (p.alive) this.pilots.get(p)!.orders.altitude -= 18; // less gas, less lift
  }
  protected override trace(p: Plane, from: THREE.Vector3, to: THREE.Vector3, easy: number): number | null | undefined {
    // The battery: anything that comes close to the platform.
    if (p.fixed) return segmentBox(from, to, 0, 5, 5, 5);
    return this.bossOf(p)?.trace(from, to, easy);
  }
  /** Fire and smoke of a boss, and the end of it. */
  private wearBoss(b: Boss, dt: number): void {
    const p = b.plane, airship = !!p.spec.hull;
    for (const part of b.vital) {
      const at = b.where(part), k = part.hp / part.max;
      if (airship) {
        if (k < 0.5 && k > 0) this.effects.trail(at.add(tmp.set(0, 0, 12)), p.vel, 0.6, false, 5, dt);
        // Shot down, the fire goes through all of it, whatever was left.
        if (k > 0 && (p.alive || b.burning < 0.3 + part.i * 0.45)) continue;
        if (!p.alive) p.model.burnCell?.(part.i);
        at.addScaledVector(p.fwd, (Math.random() - 0.5) * 26);
        // The gas goes in seconds; then what burns is the skin, and what is left on the frame.
        part.burnt = (part.burnt ?? 0) + dt;
        this.effects.inferno(at, p.vel, p.alive ? 0.35 + 0.65 * Math.exp(-Math.max(0, part.burnt - 3) / 5) : 1, dt);
      } else if (k < 0.6) this.effects.trail(at, p.vel, 1 - k, k < 0.25, 2.2, dt);
    }
    if (p.alive) {
      p.arcade!.power = 0.55 + 0.45 * (b.working / b.vital.length);
      return;
    }
    // Falling: one thing after another blows up.
    b.burning += dt;
    if (Math.random() < dt * 2.2) {
      const at = p.pos.clone().addScaledVector(p.fwd, (Math.random() - 0.5) * p.spec.length * 0.8).addScaledVector(p.left, (Math.random() - 0.5) * p.spec.span * (airship ? 0.4 : 0.6));
      this.effects.explosion(at, airship ? 14 : 7, false);
      this.events.sound('boom', at);
    }
    if (!airship) this.effects.trail(p.pos, p.vel, 1, true, 5, dt);
  }

  // ---- Collisions ----

  /** Everyone within 150 m; filled at the start of each step. */
  private close = new Near(160, () => 150);
  private lastBump = new Map<Plane, number>();
  /** Computer pilots turn away from whoever they are about to fly into; better ones see it earlier. */
  private dodge(p: Plane): void {
    if (this.isBomber(p)) return;
    // Round the airships: not through where the hull will be in a second.
    for (const { plane: q } of this.bosses.values()) {
      const { hull } = q.spec;
      if (!hull || !q.alive || p.pos.distanceToSquared(q.pos) > (hull.half + 220) ** 2) continue;
      tmp.copy(p.vel).sub(q.vel).multiplyScalar(0.9).add(p.pos).sub(q.pos).applyQuaternion(q.quat.clone().invert());
      const a = hull.half + 22, r = hull.radius + 20;
      if (Math.hypot(tmp.x / a, Math.hypot(tmp.y, tmp.z) / r) > 1) continue;
      normal.set(tmp.x / a ** 2, tmp.y / r ** 2, tmp.z / r ** 2).normalize().applyQuaternion(q.quat);
      steer(p, tmp.copy(p.fwd).addScaledVector(normal, 1.3).normalize(), 1, 4);
      return;
    }
    const ahead = 0.45 + 0.6 * this.pilots.get(p)!.orders.skill;
    let soonest = ahead, from: Plane | null = null;
    for (const q of this.close.at(BLUE, p.pos)) {
      if (q === p || !q.alive) continue;
      const x = q.pos.x - p.pos.x, y = q.pos.y - p.pos.y, z = q.pos.z - p.pos.z, u = q.vel.x - p.vel.x, v = q.vel.y - p.vel.y, w = q.vel.z - p.vel.z;
      const closing = -(x * u + y * v + z * w), fast = u * u + v * v + w * w;
      if (closing <= 0 || fast < 25) continue;
      const t = closing / fast;
      if (t >= soonest || Math.hypot(x + u * t, y + v * t, z + w * t) > (p.spec.span + q.spec.span) * 0.5 + 3) continue;
      soonest = t;
      from = q;
    }
    if (!from) return;
    // Away from where the other one will pass; straight at each other, both break to their own right.
    normal.copy(from.pos).sub(p.pos).addScaledVector(from.vel, soonest).addScaledVector(p.vel, -soonest);
    if (normal.lengthSq() < 4) normal.copy(p.left);
    normal.normalize();
    steer(p, tmp.copy(p.fwd).addScaledVector(normal, -1.1).normalize(), 1, 4);
  }

  private collide(dt: number): void {
    const near = { s: 0, t: 0 };
    for (const p of this.planes) {
      if (!p.alive || p.spec.hull || (p === this.player && this.safe) || this.time - (this.lastBump.get(p) ?? -9) < 0.6) continue;
      for (const q of this.close.at(BLUE, p.pos)) {
        if (q.id <= p.id || !q.alive || (p.side === q.side && this.isBomber(p) && this.isBomber(q)) || (q === this.player && this.safe) || this.time - (this.lastBump.get(q) ?? -9) < 0.6) continue;
        const room = (Math.max(p.spec.span, p.spec.length) + Math.max(q.spec.span, q.spec.length)) * 0.5 + 1;
        if (p.pos.distanceToSquared(q.pos) > (room + 4) ** 2) continue;
        // Each aircraft is two bars, wings and fuselage. Head-on they move over 3 m per step: look in between too.
        const jump = tmp.copy(p.vel).sub(q.vel).length() * dt, looks = Math.min(8, Math.ceil(jump / 0.6)) || 1;
        search: for (let i = looks - 1; i >= 0; i--) {
          const before = (-dt * i) / looks;
          out.copy(p.pos).addScaledVector(p.vel, before);
          place.copy(q.pos).addScaledVector(q.vel, before);
          for (const [a, b] of BARS) {
            const thick = (a ? 0.35 : p.spec.length * 0.06) + (b ? 0.35 : q.spec.length * 0.06);
            const apart = barsApart(out, a ? p.left : p.fwd, (a ? p.spec.span : p.spec.length) / 2, place, b ? q.left : q.fwd, (b ? q.spec.span : q.spec.length) / 2, near);
            if (apart > thick) continue;
            this.crashInto(p, q, a, near.s, b, near.t);
            break search;
          }
        }
        if (!p.alive) break;
      }
    }
  }
  private crashInto(p: Plane, q: Plane, a: boolean, s: number, b: boolean, t: number): void {
    const speed = tmp.copy(p.vel).sub(q.vel).length(), at = p.pos.clone().addScaledVector(a ? p.left : p.fwd, s);
    this.lastBump.set(p, this.time).set(q, this.time);
    const away = p.pos.clone().sub(q.pos).normalize();
    this.effects.explosion(at, 2.5 + speed * 0.02, false);
    this.debris.scatter(at, tmp.copy(p.vel).add(q.vel).multiplyScalar(0.5).clone(), 7);
    this.events.sound('boom', at);
    if (p === this.player || q === this.player) this.events.sound('struck', at);
    const foes = p.side !== q.side || this.freeForAll;
    this.rammed = true;
    for (const [me, other, wing, where, sign] of [[p, q, a, s, 1], [q, p, b, t, -1]] as const) {
      // A heavier aircraft suffers less.
      const share = (speed / 170) * (0.75 + Math.random() * 0.5) * Math.min(1, (other.spec.span / me.spec.span) ** 1.5);
      if (!this.bossOf(me)) this.knock(me, wing, where, share, foes ? other : null);
      if (!me.alive) continue;
      me.pos.addScaledVector(away, sign * 1.2);
      me.deflect(tmp.copy(me.fwd).addScaledVector(away, sign * 0.22).normalize(), 0.9);
    }
    this.rammed = false;
    if (this.player?.alive && (p === this.player || q === this.player)) this.events.bounced?.();
  }
  /** Power lines: a pylon brings down whoever flies into it; a wire breaks, and costs part of a wing or more. */
  private touchWires(dt: number): void {
    const me = this.player;
    this.wiresAhead = !!me?.alive && !this.post && this.power!.ahead(me.pos, me.vel, 3.5);
    for (const p of this.planes) {
      if (!p.alive || p.fixed || this.bossOf(p) || (p === this.player && this.safe) || this.time - (this.lastBump.get(p) ?? -9) < 0.4) continue;
      const hit = this.power!.strike(p, dt);
      if (!hit) continue;
      this.lastBump.set(p, this.time);
      for (let i = 0; i < (hit.thick ? 5 : 2); i++) this.effects.spark(hit.at, tmp.copy(p.vel).multiplyScalar(0.3 + 0.12 * i).clone());
      this.events.sound('struck', hit.at);
      this.snagged = true;
      if (hit.what === 'pylon') this.fails(p, hit.wing && Math.abs(hit.where) > p.spec.span * 0.12 ? (hit.where > 0 ? 'wingL' : 'wingR') : !hit.wing && hit.where < -p.spec.length * 0.22 ? 'tail' : 'fatal', null);
      else {
        // A heavier aircraft suffers less.
        this.knock(p, hit.wing, hit.where, (hit.what === 'pole' ? 1 : hit.thick ? 0.7 : 0.4) * (p.speed / 110) * (0.8 + Math.random() * 0.4) * Math.min(1, (12 / p.spec.span) ** 1.5), null);
        // It pulls that side back.
        if (p.alive) p.deflect(tmp.copy(p.fwd).addScaledVector(p.left, hit.wing ? Math.sign(hit.where) * 0.1 : 0).normalize(), hit.thick ? 0.8 : 0.9);
      }
      this.snagged = false;
      if (p === this.player && p.alive) this.events.bounced?.();
    }
  }
  /** A blow to a wing or to the fuselage, `where` metres to the left or forward; 1 = enough to tear it off. */
  private knock(p: Plane, wing: boolean, where: number, share: number, by: Plane | null): void {
    const d = this.damages.get(p)!, { span, length } = p.spec;
    const part: Loose | null = wing && Math.abs(where) > span * 0.12 ? (where > 0 ? 'wingL' : 'wingR') : !wing && where < -length * 0.22 ? 'tail' : null;
    if (part) {
      if (d.lost.has(part)) return;
      let what: Loose | null = part;
      if (part === 'tail') d.tail = Math.max(0, d.tail - share);
      else what = d.wound(part as 'wingL' | 'wingR', share, share > 0.9 && Math.abs(where) < span * 0.36);
      if (part === 'tail' && d.tail > 0) what = null;
      if (what) this.fails(p, what, by);
      if (!p.alive) return;
    } else {
      d.engines[0] = Math.max(0, d.engines[0] - share);
      if (d.engines[0] <= 0) p.model.stopEngine?.(0);
      if (share > 0.9) return this.fails(p, Math.random() < 0.5 ? 'wingL' : 'wingR', by);
    }
    super.hurt(p, share * 45 * (p === this.player ? this.toll * 1.5 : 1), by);
  }

  private fails(p: Plane, what: Loose | 'fatal' | null, by: Plane | null): void {
    if (!what) return;
    if (what !== 'fatal') this.breakOff(p, what);
    if (what === 'tipL' || what === 'tipR') {
      // It can still fly without the tip.
      if (p === this.player) {
        this.events.sound('struck', p.pos);
        this.events.announce?.(t('Wingtip gone'), 1.5);
      }
      return;
    }
    this.effects.explosion(p.pos, p.spec.length * 0.35, false);
    super.hurt(p, 1e5, by);
  }
  private breakOff(p: Plane, part: Loose): void {
    const d = this.damages.get(p)!;
    if (d.lost.has(part)) return;
    d.lost.add(part);
    if (part !== 'tipL' && part !== 'tipR') d[part] = 0;
    this.debris.breakOff(p, part);
    p.spin = part === 'wingL' ? -1 : part === 'wingR' ? 1 : p.spin;
    if (part === 'tail') p.fall = 'tumble';
    else if (part === 'wingL' || part === 'wingR') p.fall = 'spin';
  }

  protected override hurt(p: Plane, damage: number, by: Plane | null): void {
    if (this.bossOf(p)) return; // only its parts count (hitBoss)
    if (p === this.player) {
      if (this.safe) return;
      damage *= this.toll;
    }
    super.hurt(p, damage * (damage < 1e4 ? this.grip(p, by) : 1), by);
  }

  private struckByMissile(prey: Prey, by: Plane | null, dir: THREE.Vector3, at: THREE.Vector3): void {
    const below = this.targets.find((q) => q.pos === prey.pos);
    if (!by) {
      // A rocket from the ground.
      this.events.sound('boom', at);
      this.debris.scatter(at, prey.vel, 4);
      return this.hurt(prey as Plane, prey === this.player ? 24 : 40, null);
    }
    if (below) {
      this.effects.explosion(at, 9, true);
      this.events.sound('boom', at);
      if (by === this.player) this.events.sound('hit', at);
      return this.damageTarget(below, by.spec.id === 'f4u' ? 130 : 65, by);
    }
    const p = prey as Plane;
    const d = this.damages.get(p);
    if (!d || !p.alive) return;
    const boss = this.bossOf(p);
    if (boss) {
      // A bit over half an engine or cell.
      this.hitBoss(boss, tmp.copy(at).sub(p.pos).applyQuaternion(p.quat.clone().invert()).clone(), boss.vital[0].max * 0.55, by);
      this.debris.scatter(at, p.vel, 6);
      this.events.sound('boom', at);
      if (by === this.player) this.events.sound('hit', at);
      return;
    }
    const damage = 150, side = Math.random() < 0.5 ? 1 : -1;
    if (damage >= p.hp && !this.isBomber(p)) this.breakOff(p, side > 0 ? 'wingL' : 'wingR');
    else {
      // Fragments: several hits around one engine or wing.
      const y = side * p.spec.span * (0.1 + Math.random() * 0.2);
      for (let i = 0; i < 5; i++) {
        this.fails(p, d.hit(tmp.set((Math.random() - 0.3) * 3, y + (Math.random() - 0.5) * 3, 0), true, (damage * 0.16) / p.spec.hp), by);
        this.pierce(p, d, p.pos.clone().addScaledVector(p.left, y + (Math.random() - 0.5) * 3), dir.clone().multiplyScalar(300).add(new THREE.Vector3((Math.random() - 0.5) * 200, (Math.random() - 0.5) * 200, 0)), 0.7);
      }
    }
    this.debris.scatter(p.pos, p.vel, 6);
    this.events.sound('boom', p.pos);
    if (by === this.player) this.events.sound('hit', p.pos);
    super.hurt(p, damage, by);
  }

  /** Smoke by what is broken: black oil from engines, white petrol from tanks, and fire. */
  protected override wear(p: Plane, dt: number): void {
    // Less smoke from far away, so that there is always enough for what is near.
    if (this.player && p !== this.player && !this.bossOf(p) && p.pos.distanceTo(this.player.pos) > 900) this.thin = 0.3;
    else this.thin = 1;
    const d = this.damages.get(p);
    if (!d) return super.wear(p, dt);
    const boss = this.bossOf(p);
    if (boss) return this.wearBoss(boss, dt);
    this.vapour(p, dt);
    if (this.fuel.has(p)) this.rocket(p, d, dt);
    const scale = Math.min(2.4, p.spec.length / 7);
    const from = (at: THREE.Vector3) => tmp.copy(at).applyQuaternion(p.quat).add(p.pos);
    d.engines.forEach((h, i) => {
      if (h < 0.65) this.effects.trail(from(d.enginesAt[i]), p.vel, Math.min(1, (0.75 - h) * 1.4), false, scale, dt * this.thin);
    });
    if (d.tank < 0.75 && Math.random() < dt * 60) {
      this.effects.puff(from(normal.set(-p.spec.length * 0.1, 0, -0.3)), tmp.copy(p.vel).multiplyScalar(0.2), { size: 0.35 * scale, grow: 1.5, life: 1.1, color: [0.9, 0.92, 0.95], alpha: 0.35 * (1.2 - d.tank), drag: 1 }, 0.15, 0.6);
    }
    if (p.state === 'falling') {
      this.effects.trail(from(normal.set(p.spec.length * 0.2, 0, 0)), p.vel, 1, true, scale * 1.4, dt * this.thin);
      for (const s of ['wingL', 'wingR'] as const) if (d.lost.has(s)) this.effects.trail(from(normal.set(0, (s === 'wingL' ? 1 : -1) * p.spec.span * 0.2, 0)), p.vel, 0.7, true, scale, dt);
      return;
    }
    // A thin white trail from a broken wingtip.
    for (const s of ['tipL', 'tipR'] as const) {
      if (d.lost.has(s) && Math.random() < dt * 40 * this.thin) this.effects.puff(from(normal.set(0, (s === 'tipL' ? 1 : -1) * p.spec.span * 0.37, 0)), tmp.copy(p.vel).multiplyScalar(0.1), { size: 0.3, grow: 0.9, life: 0.9, color: [0.9, 0.92, 0.95], alpha: 0.3, drag: 1 }, 0.08, 0.3);
    }
    // The player sees at a glance how bad it is.
    if (p === this.player && p.alive && p.damage > 0.45) this.effects.trail(from(d.enginesAt[0]), p.vel, (p.damage - 0.35) * 1.3, false, scale, dt);
    if (!p.alive) return;
    if (d.burn(dt, p.speed > p.spec.vmax * 1.2)) {
      this.effects.trail(from(d.fireAt), p.vel, 0.8, true, scale * 1.1, dt);
      super.hurt(p, dt * (p === this.player ? 3 : p.spec.hp * 0.07), p.lastHitBy);
      if (p.alive) p.lastHitTime = this.time - 1; // the fire is still the attacker's work
    }
    if (!p.alive) return;
    d.apply(this.time);
    if (!d.dead) return;
    // The shot that stopped the engine counts for as long as the glide lasts. Computer pilots bail out after a while.
    if (p.lastHitBy) p.lastHitTime = this.time;
    const since = this.gliding.get(p) ?? this.time;
    this.gliding.set(p, since);
    if (p !== this.player && this.time - since > 7) this.down(p, false);
  }
  /** Aircraft without an engine, and since when. */
  private gliding = new Map<Plane, number>();

  /** Rocket fighters: a white-hot tail for as long as the fuel lasts, then a glide home. */
  private rocket(p: Plane, d: Damage, dt: number): void {
    const left = this.fuel.get(p)! - dt;
    this.fuel.set(p, left);
    if (!p.alive) return;
    if (left <= 0) {
      if (d.dry) return;
      d.dry = true;
      this.pilots.get(p)!.orders.leaving = true;
      this.events.news(t('{name} ({type}) is out of fuel', { name: p.pilot, type: p.spec.nick }), BLUE);
      return;
    }
    const tail = normal.copy(p.pos).addScaledVector(p.fwd, -3);
    for (let i = 0; i < 2; i++) this.effects.puff(tmp.copy(tail).addScaledVector(p.vel, -Math.random() * dt), out.copy(p.vel).multiplyScalar(0.7), { size: 0.9, grow: -2, life: 0.28, color: [1, 0.8, 0.5], to: [1, 0.4, 0.15], alpha: 0.9 }, 0.08, 1);
    if (Math.random() < dt * 60) this.effects.puff(tmp.copy(tail).addScaledVector(p.vel, -Math.random() * dt), null, { size: 1.2, grow: 1.8, life: 3, color: [0.92, 0.92, 0.94], alpha: 0.42, drag: 1 }, 0.2, 0.5);
  }

  /** A line of bombs centred on the target (the pilot lets go 130 m before it). */
  override dropStick(p: Plane): void {
    if (p.side === BLUE) this.runs++;
    const gap = 13 / p.speed, first = (130 - 6 * 13) / p.speed;
    for (let i = 0; i < 12; i++) this.pendingDrops.push({ at: this.time + Math.max(0, first + i * gap), plane: p });
  }
  protected override bombLanded(at: THREE.Vector3, size: number, by: Plane): void {
    this.marks?.blast(at, normal.set(0, 0, -1), size > 20 ? 16 : 10, 15);
    for (const a of this.assets) {
      if (a.hp <= 0) continue;
      const c = Math.cos(a.heading), s = Math.sin(a.heading), dx = at.x - a.pos.x, dy = at.y - a.pos.y;
      const d = Math.hypot(Math.max(0, Math.abs(dx * c + dy * s) - a.half[0]), Math.max(0, Math.abs(-dx * s + dy * c) - a.half[1]));
      if (d > 28 || by.side === (this.rules.strike ? RED : BLUE)) continue;
      a.hp = Math.max(0, a.hp - (a.afloat ? 15 : 8) * (this.rules.strike ? 0.65 : 1) * (a.tough ?? 1) * (size > 20 ? 3 : 1) * Math.min(1, 3 / this.raidSize) ** 0.7 * (1 - d / 36) * this.loadout.mods.assets);
      if (a.hp > 0) continue;
      this.effects.explosion(tmp.copy(a.pos).setZ(a.pos.z + 6).clone(), 26, true);
      const lost = a.afloat ? t('{name} has been sunk', { name: a.name }) : t('{name} has been destroyed', { name: t(a.name) });
      if (this.rules.strike) this.award(500, t(a.name));
      this.events.news(lost, this.rules.strike ? RED : BLUE);
      this.events.announce?.(lost, 3);
    }
  }

  // ---- Missiles ----

  /** The lorry or gun that a bomb let go now would fall near, moving as it does. */
  bombTarget(p: Plane): GroundTarget | null {
    let best: GroundTarget | null = null, near = 45;
    for (const q of this.targets) {
      if (q.side === p.side || q.hp <= 0) continue;
      // What the wave is about goes first.
      const miss = this.bombMiss(p, q).length(), off = miss < 45 && q.vital ? miss * 0.5 : miss;
      if (off < near) [best, near] = [q, off];
    }
    return best;
  }
  /** From where the bomb would fall to where the target will be; horizontal. */
  private bombMiss(p: Plane, q: GroundTarget): THREE.Vector3 {
    const { t: s } = this.bombRange(p, q.pos.z);
    return miss.set(q.pos.x + (q.vel?.x ?? 0) * s - p.pos.x - p.vel.x * s, q.pos.y + (q.vel?.y ?? 0) * s - p.pos.y - p.vel.y * s, 0);
  }
  /** The ship that a torpedo let go now would head for, where they would meet, and whether it is as good as aimed. */
  get torpedoAim(): { q: GroundTarget; at: { x: number; y: number }; good: boolean } | null {
    const me = this.player;
    if (!me?.alive || !this.rules.torpedoes) return null;
    let best: { q: GroundTarget; at: { x: number; y: number }; good: boolean } | null = null, least = 0.6;
    for (const q of this.targets) {
      const at = q.afloat && q.hp > 0 && q.side === RED ? meeting(me, q) : null;
      if (!at) continue;
      const off = Math.abs(THREE.MathUtils.euclideanModulo(Math.atan2(at.y - me.pos.y, at.x - me.pos.x) - Math.atan2(me.fwd.y, me.fwd.x) + Math.PI, Math.PI * 2) - Math.PI);
      if (off < least) [best, least] = [{ q, at, good: off < 0.2 && me.pos.z < TORPEDO.high }, off];
    }
    // Beyond what the crew can correct, straight ahead.
    return best && (least < 0.2 ? best : { ...best, good: false });
  }
  /** m to a rocket that is after the player. */
  get rocketNear(): number {
    return this.player?.alive ? this.flying.after(this.player) : Infinity;
  }
  /** Bombs let go a little too soon or too late still hit. */
  private bomb(me: Plane): void {
    const q = this.bombTarget(me);
    this.release(me, 22, 0);
    if (q && !this.real) this.bombs[this.bombs.length - 1].vel.addScaledVector(this.bombMiss(me, q), 1 / Math.max(0.5, this.bombRange(me, q.pos.z).t));
  }
  fireMissile(chosen: Plane | null): void {
    const me = this.player!;
    if (!me.alive || this.missiles <= 0 || !this.magazine) return;
    this.missiles--;
    if (this.rules.bombs || this.rules.torpedoes) this.events.sound('drop', me.pos);
    if (this.rules.bombs) return this.bomb(me);
    if (this.rules.torpedoes) return this.torpedoes.drop(me, this.real ? null : (this.torpedoAim?.at ?? null));
    const below = this.groundLock;
    const target = this.canLock(chosen) ? chosen : this.lock;
    if (below) this.flying.fire(me, { get alive() { return below.hp > 0; }, pos: below.pos, vel: below.vel!, quat: new THREE.Quaternion(), spec: { length: 14 } });
    else this.flying.fire(me, target, target && this.bossOf(target)?.facing(me.pos, me.fwd, true));
    // Double launch: the best other targets, for free.
    const more = this.planes.filter((p) => p !== target && this.canLock(p)).sort((a, b) => a.pos.distanceToSquared(me.pos) - b.pos.distanceToSquared(me.pos)).slice(0, this.loadout.mods.salvo);
    for (const p of more) this.flying.fire(me, p, this.bossOf(p)?.facing(me.pos, me.fwd, true));
    this.events.sound('missile', me.pos);
  }
  private canLock(p: Plane | null): boolean {
    const me = this.player!;
    if (!p?.alive || p.side === BLUE) return false;
    const at = this.aimPoint(p), d = at.distanceTo(me.pos);
    if (this.post) return d < SHELL.reach && tmp.copy(at).sub(me.pos).dot(me.fwd) / d > 0.97;
    return d < LOCK_RANGE * this.loadout.mods.seeker * this.softened(this.choice.weather.seek) && tmp.copy(at).sub(me.pos).dot(me.fwd) / d > LOCK_CONE;
  }

  // ---- Weather ----

  /** An effect of the weather on the player (1 = none), with what the all-weather kit leaves of it. */
  private softened(k: number): number {
    return 1 + (k - 1) * (1 - this.loadout.mods.proof);
  }
  /** How far the player can make out aircraft, m. */
  get sight(): number {
    const eyes = this.crew?.some((c) => c.gift === 'eyes' && c.plane?.alive) ? 1.35 : 1;
    return this.choice.weather.sight * (1 + this.loadout.mods.proof) * eyes;
  }
  get dark(): boolean {
    return this.choice.weather.day < 0.3;
  }
  /** The player knows where it is. Bombers are reported from the ground; at night they have to be close or in a searchlight. */
  seen(p: Plane, d: number): boolean {
    if (p.side === BLUE || this.lights?.lit.has(p)) return true;
    // Behind or inside a cloud, unless it is very close.
    const veiled = d > 160 && this.player !== null && this.choice.clouds.between(this.player.pos, p.pos);
    if (d < this.sight && !veiled) return true;
    return this.isBomber(p) && (!this.dark || d < this.sight * 1.7);
  }
  /** Flying where lightning strikes. */
  get inDanger(): boolean {
    return this.choice.weather.lightning > 0.5 && !!this.player?.alive && this.player.pos.z > this.rules.ceiling - CLOUDS;
  }
  /** Gusts for everyone alike, ice and lightning. */
  private suffer(dt: number): void {
    const w = this.choice.weather, me = this.player!, left = 1 - this.loadout.mods.proof;
    // Somebody hit far away has come near: its holes, one at a time.
    for (const p of this.planes) if (p.state !== 'gone' && p.strikes.length && p.pos.distanceToSquared(me.pos) < 450 ** 2) this.showWounds(p, 1);
    for (const p of this.planes) {
      if (!p.alive || !p.arcade) continue;
      const k = p.spec.hull ? 0 : w.gust * (p === me ? left : 1) * Math.min(1, 12 / p.spec.span), s = this.time, i = p.id * 7.3;
      // Slow waves with short jolts on top.
      const jolt = 0.6 + 0.4 * Math.sin(s * 0.7 + i) + (Math.sin(s * 1.9 + i * 2) > 0.8 ? 0.8 : 0);
      p.arcade.gust.set(0.8 * (Math.sin(s * 2.3 + i) + 0.5 * Math.sin(s * 5.1 + i)), 0.13 * (Math.sin(s * 3.1 + i * 3) + 0.6 * Math.sin(s * 7.3 + i)), 0.1 * Math.sin(s * 2.7 + i * 5)).multiplyScalar(k * jolt);
      if (p !== me && !p.spec.hull) p.arcade.agility *= 1 - 0.1 * w.ice;
    }
    if (!me.alive) return;
    const a = me.arcade!;
    this.ice = THREE.MathUtils.clamp(this.ice + (a.boosting ? -dt / 2.5 : w.ice > 0.5 ? (dt / ICING) * w.ice * left : -dt / 12), 0, 1);
    a.power *= 1 - 0.18 * this.ice;
    a.agility *= 1 - 0.28 * this.ice;
    this.exposed = this.inDanger && this.fighting && !this.safe ? this.exposed + dt : 0;
    if (this.exposed < 2 || Math.random() > dt * 0.22) return;
    this.exposed = 0;
    this.events.struckByLightning?.(me.pos);
    this.effects.spark(me.pos, me.vel);
    this.events.sound('struck', me.pos);
    this.events.announce?.(t('Struck by lightning'), 2);
    if (!this.real) a.heat = 1;
    a.jammed = !this.real;
    super.hurt(me, 24 * this.loadout.mods.armour, null);
  }

  // ---- Simulation ----

  override step(dt: number): void {
    this.standing = { rep: this.allies, nat: this.enemies - this.flyingBosses.length };
    this.close.fill({ rep: this.planes.filter((p) => p.alive && !p.spec.hull), nat: [] });
    this.lookAround();
    super.step(dt);
    this.leadBosses();
    this.workForces(dt);
    this.driveColumn(dt);
    this.steam(dt);
    this.torpedoes.step(dt);
    this.scramble();
    for (const f of this.fires.filter((o) => this.time >= o.at)) this.damageTarget(f.q, 75, f.by);
    this.fires = this.fires.filter((o) => this.time < o.at);
    this.light();
    if (this.lights?.visible) this.lights.step(dt, this.planes.filter((p) => p.side === (this.hostile ? BLUE : RED) && p.alive && !(this.hostile && this.choice.clouds.between(place.copy(p.pos).setZ(this.rules.level - 200), p.pos))), (p) => (this.hostile ? p === this.player : this.isBomber(p)));
    if (this.fighting && this.quick) this.arrive();
    this.suffer(dt);
    this.collide(dt);
    if (this.power) this.touchWires(dt);
    if (this.real) this.strainOf(dt);
    this.flying.step(dt);
    this.debris.step(dt, (x, y) => this.ground(x, y));
    this.marks?.step(dt);
    this.keepAssets(dt);
    if (this.time >= this.harmAt) this.countHarm();
    if (this.outcome !== 'running' && !this.freeFlight) return;
    const me = this.player!;
    if (this.fighting) this.waveTime += dt;
    else if (!this.freeFlight && !this.offer && (this.pause -= dt) <= 0 && me.alive && (this.quick ? [...quickTypes(this.choice.plane), ...(this.choice.bosses ?? [])] : waveTypes(this.rules, this.wave + 1)).every((id) => this.teams[RED].has(id)) && strikeType(this.rules, this.wave + 1).every((id) => this.teams[BLUE].has(id))) this.startWave();
    if (this.combo > 1 && (this.comboLeft -= dt) <= 0) this.combo = 1;
    me.holder.visible = !this.post && me.state !== 'gone' && (this.time >= this.safeUntil || this.shielded || Math.floor(this.time * 8) % 2 === 0);

    for (const p of this.planes) {
      if (p.alive && this.pilots.get(p)?.orders.leaving && Math.hypot(p.pos.x, p.pos.y) > this.rules.radius * 1.05) this.leave(p);
      if (!p.alive || !this.isBomber(p)) continue;
      const pilot = this.pilots.get(p)!;
      if (pilot.bombed) {
        if (Math.hypot(p.pos.x, p.pos.y) > this.rules.radius * 1.15) this.leave(p);
      } else if ((this.aims.get(p)?.hp ?? 0) <= 0) {
        const next = this.assets.filter((a) => a.hp > 0).sort((a, b) => a.pos.distanceTo(p.pos) - b.pos.distanceTo(p.pos))[0];
        if (next) this.target(p, next);
      }
    }
    if (!me.alive) {
      this.post?.step(dt, null, null, this.lives, 1, this.enemiesOf(BLUE), SHELL.radius);
      this.low = false;
      this.lock = this.groundLock = null;
      return;
    }

    this.queueUp(dt);
    if (this.fighting && !this.quick && !this.crew && (this.relief -= dt) <= 0) {
      this.relief = (RELIEF * SQUADRON) / Math.max(SQUADRON, this.squadron);
      if (this.friends < this.flight) {
        const from = me.pos.clone().addScaledVector(me.fwd, -350).clampLength(0, this.rules.radius * 0.9).setZ(Math.min(me.pos.z + 60, this.rules.ceiling - 200));
        this.send('wingman', BLUE, this.friendly, 1, from, me.pos);
      }
    }
    for (const b of this.bosses.values()) this.touchHull(me, b);
    if (!me.alive) return;
    const a = me.arcade!;
    a.boost = THREE.MathUtils.clamp(a.boost + (a.boosting ? -dt / (this.real ? 40 : 3) / this.loadout.mods.boost : dt / (this.real ? 80 : 6)), 0, 1);
    const { cool } = this.choice.weather, { mods } = this.loadout;
    a.heat = THREE.MathUtils.clamp(a.heat + ((this.gunner ? this.trigger : me.controls.fire && !this.real) ? (dt / 4) * mods.heat / cool ** 0.5 : (-dt / 1.6) * cool), 0, 1);
    if (mods.regen && this.time - me.lastHitTime > 6 && me.hp < me.spec.hp) {
      me.hp = Math.min(me.spec.hp, me.hp + mods.regen * dt * me.spec.hp);
      this.damages.get(me)!.mend(mods.regen * dt);
    }
    if (this.gunner) this.fireTurret(dt);
    me.bombs = this.rules.bombs ? this.missiles : 0;
    if (a.heat >= 1) a.jammed = true;
    else if (a.heat < 0.25) a.jammed = false;
    if (this.missiles < this.magazine && (this.reload += dt) >= this.reloadTime) {
      this.reload = 0;
      this.missiles++;
    }
    // The enemy closest to straight ahead; bombers first.
    let best = -Infinity;
    this.lock = null;
    for (const p of this.planes) {
      if (!this.canLock(p)) continue;
      const s = tmp.copy(this.aimPoint(p)).sub(me.pos).normalize().dot(me.fwd) + (this.isBomber(p) ? 0.015 : 0);
      if (s > best) {
        best = s;
        this.lock = p;
      }
    }

    // On the ground: with rockets the closest to the line of sight wins, otherwise aircraft come first.
    this.groundLock = null;
    let straight = this.lock ? (this.choice.plane === 'f4u' ? best : Infinity) : 0.965;
    for (const q of this.targets) {
      if (q.hp <= 0 || q.side === BLUE) continue;
      const d = tmp.copy(q.pos).sub(me.pos).length(), s = tmp.dot(me.fwd) / d;
      if (d > 1300 || s < Math.max(0.965, straight)) continue;
      straight = s;
      this.groundLock = q;
    }

    // Low flying, only while there is someone to fight.
    const g = this.ground(me.pos.x, me.pos.y);
    this.low = !this.post && this.fighting && g !== null && me.pos.z - g < LOW && this.lowTotal < LOW_MAX;
    if (this.low) {
      this.lowPoints += dt * 20;
      this.lowTotal += dt * 20;
      this.thrill(dt * 0.35);
    }
    if (this.lowPoints >= 50 || (!this.low && this.lowPoints >= 10)) {
      this.award(this.lowPoints, t('Low flying'));
      this.lowPoints = 0;
    } else if (!this.low) this.lowPoints = 0;

    for (const p of this.planes) {
      if (p.side !== RED || !p.alive || p.pos.distanceTo(me.pos) > 24) continue;
      if (tmp.copy(p.vel).sub(me.vel).length() < 60 || this.time - (this.passed.get(p) ?? -10) < 4) continue;
      this.passed.set(p, this.time);
      this.award(50, t('Near miss'));
      this.thrill(0.35);
    }
  }

  /** Realistic: aircraft that dive too fast lose their wings, and ammunition runs out. */
  private strainOf(dt: number): void {
    for (const p of this.planes) {
      if (!p.alive || !p.arcade?.real || !p.physical) continue;
      const over = p.speed / p.spec.vne - 1;
      if (over > 0 && !(p === this.player && this.safe)) this.fails(p, this.damages.get(p)!.wound(p.id % 2 ? 'wingL' : 'wingR', dt * (0.15 + over * 9)), null);
      if (!p.spec.guns.length || p.ammo > 0) continue;
      const until = this.rearm.get(p) ?? this.time + REARM;
      this.rearm.set(p, until);
      if (this.time < until) continue;
      this.rearm.delete(p);
      p.ammo = p.spec.ammo;
      if (p === this.player) this.events.announce?.(t('Guns loaded again'), 1.5);
    }
  }
  /** Realistic: seconds until the player's guns are loaded again; 0 = they have ammunition. */
  get rearming(): number {
    const me = this.player;
    return me && me.ammo <= 0 && this.real && me.spec.guns.length ? Math.max(0, (this.rearm.get(me) ?? this.time + REARM) - this.time) : 0;
  }

  /** Daredevils get boost and cool guns out of danger. */
  private thrill(k: number): void {
    const a = this.player!.arcade!, d = this.loadout.mods.daring;
    a.boost = Math.min(1, a.boost + k * d);
    a.heat = Math.max(0, a.heat - k * d);
  }

  /** Flying into the airship: a crash, as on the ground, unless it is only a scrape. */
  private touchHull(me: Plane, b: Boss): void {
    const { hull } = b.plane.spec;
    if (!hull || !b.plane.alive || !me.alive) return;
    const q = b.plane.quat, at = tmp.copy(me.pos).sub(b.plane.pos).applyQuaternion(q.clone().invert());
    const k = Math.hypot(at.x / (hull.half + 2), Math.hypot(at.y, at.z) / (hull.radius + 2));
    if (k >= 1) return;
    normal.set(at.x / hull.half ** 2, at.y / hull.radius ** 2, at.z / hull.radius ** 2).normalize().applyQuaternion(q);
    me.pos.copy(b.plane.pos).add(at.divideScalar(Math.max(k, 0.05)).applyQuaternion(q));
    const into = -me.fwd.dot(normal);
    if (into > SCRAPE.land && !this.safe) {
      this.effects.explosion(me.pos, 9, false);
      return this.down(me, true);
    }
    if (into > 0) me.deflect(tmp.copy(me.fwd).addScaledVector(normal, into + 0.015).normalize(), 1 - 0.6 * into);
    if (this.time - (this.lastBounce.get(me) ?? -10) < 0.5) return;
    this.lastBounce.set(me, this.time);
    this.events.sound('struck', me.pos);
    this.events.bounced?.();
    this.hurt(me, (8 + 45 * Math.max(0, into)) / this.toll, null);
  }

  /** Ships and camp: on the ground, smoking when hit, sinking when lost. */
  /** Aircraft that didn't get into the air: two rows of them beside the airfield. */
  private parked: THREE.Object3D[] = [];
  private park([x, y, along]: [number, number, number], make: ModelFactory, span: number): void {
    for (let i = 0; i < (lite ? 4 : 8); i++) {
      const o = new THREE.Group(), { root } = make(), k = (i >> 1) * span * 1.5, side = i % 2 ? 1 : -1;
      root.rotation.y = -0.17; // tail on the ground
      o.add(root);
      o.position.set(x + Math.cos(along) * k - Math.sin(along) * side * 9, y + Math.sin(along) * k + Math.cos(along) * side * 9, 0);
      o.rotation.z = along + (side * Math.PI) / 2 + Math.sin(i * 5) * 0.08;
      this.parked.push(o);
      this.add(o);
    }
  }

  /** The runway, laid over the ground as that sharpens. */
  private strip: THREE.Mesh | null = null;
  private laid = 0;
  private lay(): void {
    if (!this.strip || this.time < this.laid) return;
    this.laid = this.time + 1.5;
    const [x0, y0, way] = this.rules.runway!, c = Math.cos(way), s = Math.sin(way), at = this.strip.geometry.getAttribute('position') as THREE.BufferAttribute, flat = this.strip.geometry.getAttribute('uv');
    let known = true;
    for (let i = 0; i < at.count; i++) {
      const u = (flat.getX(i) - 0.5) * this.rules.runway![3], v = (flat.getY(i) - 0.5) * 30, x = x0 + u * c - v * s, y = y0 + u * s + v * c, z = this.terrainAt(x, y);
      if (z === null) known = false;
      at.setXYZ(i, x, y, (z ?? 0) + 0.3);
    }
    at.needsUpdate = true;
    this.strip.visible = known;
  }
  private keepAssets(dt: number): void {
    shipUniforms.uLamps.value = this.dark ? 0.6 : 0;
    this.lay();
    for (const o of this.parked) o.position.z = (this.terrainAt(o.position.x, o.position.y) ?? o.position.z - 1.5) + 1.5;
    for (const a of this.assets) {
      const g = a.afloat ? 0 : this.terrainAt(a.pos.x, a.pos.y);
      if (g !== null) a.pos.z = g;
      const sunk = a.hp <= 0 ? (a.gone += dt) : 0;
      a.object.position.copy(a.pos);
      a.object.rotation.set(0, 0, a.heading);
      if (a.afloat) {
        a.object.position.z += Math.sin(this.time * 0.7 + a.heading * 20) * 0.25 - Math.min(26, sunk * 0.8);
        if (a.object instanceof Ship) {
          a.object.char(a.hp > 0 ? 0.55 * Math.max(0, 0.75 - a.hp / 100) : Math.min(1, 0.4 + sunk * 0.1));
          if (a.hp > 0) this.steamUp(a.object, dt, this.course.size && this.moving(a) ? STEAM : 0);
        }
        a.object.rotateX(Math.sin(this.time * 0.5 + a.heading * 9) * 0.012 + Math.min(0.5, sunk * 0.02)).rotateY(Math.min(0.3, sunk * 0.012));
      } else if (this.rules.assets === 'yards') {
        /* the buildings of the city itself */
      } else if (this.rules.assets === 'bridges' || this.rules.assets === 'suspension') {
        // The middle of it falls, bay after bay from where it broke.
        const bays = a.object.children, n = bays.length, reach = n * (this.rules.assets === 'suspension' ? 0.4 : 0.17);
        bays.forEach((bay, i) => {
          const off = Math.abs(i - n / 2), t = a.hp > 0 || off > reach ? 0 : Math.max(0, sunk - off * (this.rules.assets === 'suspension' ? 0.16 : 0.3));
          bay.visible = t < 4;
          if (!t) {
            bay.position.set(0, 0, 0);
            bay.rotation.set(0, 0, 0);
            return;
          }
          // About its own middle, wherever that is in the drawing of the bridge.
          const c = (bay.userData.middle ??= new THREE.Box3().setFromObject(bay).getCenter(new THREE.Vector3()).applyMatrix4(a.object.matrixWorld.clone().invert())) as THREE.Vector3, lean = Math.min(1.1, t * 0.7);
          bay.rotation.set(lean * Math.sin(i * 7.3), lean * 0.7 * Math.sin(i * 3.1 + 1), 0);
          bay.position.copy(c).sub(normal.copy(c).applyEuler(bay.rotation));
          bay.position.z -= 4.9 * t * t;
          if (t < 1.6 && Math.random() < dt * 9) this.effects.puff(tmp.copy(c).setZ(c.z - 4.9 * t * t).applyMatrix4(a.object.matrixWorld), null, { size: 3, grow: 4, life: 2.5, color: [0.24, 0.21, 0.17], alpha: 0.6, drag: 1.2 }, 2, 2);
        });
      } else if (this.rules.assets === 'factory') {
        // As it stood or in ruins, with the shadow that goes with it.
        const u = a.object.userData, up = a.hp > 0;
        if (u.up !== up) u.stand((u.up = up));
        // The boilers are lit: a dark plume from the tall chimney.
        if (up && u.smoke && Math.random() < dt * 7) this.effects.puff(tmp.copy(u.smoke).add(a.pos), normal.set(2.4, 1.2, 2.6), { size: 1.9, grow: 1.5, life: 8, color: [0.03, 0.028, 0.026], to: [0.1, 0.098, 0.095], alpha: 0.5, drag: 0.35 }, 0.3, 0.35);
      } else {
        a.object.scale.z = a.hp <= 0 ? 0.35 : 1;
        if (a.object instanceof Gear) a.object.char(a.hp <= 0 ? 1 : 0.5 * Math.max(0, 0.75 - a.hp / 100));
      }
      if (a.hp < 75 && sunk < 30 && Math.random() < dt * 12) {
        const bad = 1 - a.hp / 100;
        const at = tmp.copy(a.pos).add(normal.set((Math.random() - 0.5) * a.half[0], (Math.random() - 0.5) * a.half[1], 8));
        this.effects.puff(at, normal.set(3, 1.5, 11), { size: 5 + 5 * bad, grow: 4, life: 6, color: [0.06, 0.06, 0.06], to: [0.25, 0.25, 0.25], alpha: 0.3 + 0.3 * bad, drag: 0.4 }, 3, 1.5);
        if (bad > 0.4) this.effects.puff(at, null, { size: 5, grow: -4, life: 0.7, color: [1, 0.5, 0.1], to: [0.8, 0.12, 0.01], alpha: 0.8, rise: 8 }, 3, 2);
      }
    }
  }
  /** What has wheels or tracks leans with the slope it stands on. */
  private settle(q: GroundTarget): void {
    if (q.kind !== 'truck' && q.kind !== 'tank' && q.kind !== 'flak') return;
    const c = Math.cos(q.object.rotation.z), s = Math.sin(q.object.rotation.z), at = (a: number, l: number) => this.terrainAt(q.pos.x + c * a - s * l, q.pos.y + s * a + c * l) ?? q.pos.z;
    q.object.rotation.set(Math.atan2(at(0, 1.5) - at(0, -1.5), 3), -Math.atan2(at(2.5, 0) - at(-2.5, 0), 5), q.object.rotation.z, 'ZYX');
  }
  private terrainAt(x: number, y: number): number | null {
    return super.ground(x, y);
  }

  private get friends(): number {
    return this.planes.filter((p) => p.side === BLUE && p !== this.player && p.alive && !this.isBomber(p)).length;
  }
  private get attackers(): number {
    if (this.quick) return 2 + Math.round(this.choice.skill * 3 + 3 * this.tough);
    return Math.min(5, 1 + Math.ceil(this.wave / 2));
  }
  /** The fight is around the player: many enemies go for them, and friends for whoever is close to them. */
  override get roaming(): number | null {
    return this.quick ? this.rules.radius * 0.7 : null;
  }
  override worth(p: Plane, e: Plane, others: number): number | null {
    const me = this.player;
    if (!me) return null;
    const d = p.pos.distanceTo(e.pos);
    // No more than a few on the same one, or the larger team would sweep the other away; the rest wait nearby.
    if (this.quick && !this.freeForAll && e !== me && others >= EVEN.teams.gang) return Infinity;
    // Nobody is chased along the edge, except the player.
    if (e !== me) others += 4 * this.nearEdge(e);
    // Those who would have to wait for a turn at the player go for someone else.
    // Whoever is in front rather than on the tail: pilots being chased still get to shoot, often at someone
    // who is after a friend.
    const ahead = tmp.copy(e.pos).sub(p.pos).dot(p.fwd) / Math.max(d, 1);
    if (this.quick) return (d + 150) * (1.5 - ahead) * (e === me ? 0.85 : 1) + others * (this.freeForAll ? 250 : 350) + (e === me && others >= this.attackers ? 5000 : 0);
    if (this.lurkers.has(p) && this.strikers.includes(e)) return d * 0.25 + others * 60;
    if (p.side === RED) return e === me ? d * 0.6 + others * 150 : (d + others * 350) * (this.isBomber(e) ? 0.45 : 1);
    const guard = this.targetOf(e) === me && this.gifted(p, 'guard') ? 0.3 : 1;
    return (d * 0.5 + e.pos.distanceTo(me.pos) * 0.8 + others * 500) * (this.isBomber(e) ? 0.6 : 1) * guard;
  }
  /** The closest ones attack; the others cross in front of the player's guns meanwhile. */
  private queueUp(dt: number): void {
    if ((this.queueTimer -= dt) > 0) return;
    this.queueTimer = 1;
    this.queue.clear();
    const me = this.player!, after = this.planes.filter((p) => p.side === RED && p.alive && p.spec.id !== 'me163' && !this.isBomber(p) && this.targetOf(p) === me);
    for (const [p, until] of this.turns) if (until < this.time || !after.includes(p)) this.turns.delete(p);
    // The next ones: close, and with the nose towards the player.
    const rate = (p: Plane) => p.pos.distanceTo(me.pos) * (1.6 - tmp.copy(me.pos).sub(p.pos).normalize().dot(p.fwd));
    for (const p of after.sort((a, b) => rate(a) - rate(b))) {
      if (this.turns.has(p)) continue;
      if (this.turns.size < this.attackers) this.turns.set(p, this.time + 9);
      else this.queue.add(p);
    }
  }
  /** A bomber's gunner and a battery can't hide. */
  private get hides(): boolean {
    return !this.gunner && !this.post && !!this.player?.alive;
  }
  override knows(p: Plane, e: Plane): boolean {
    return e !== this.player || p.side !== RED || !this.hides || this.stalk.knows(p, this.time);
  }
  override searchPlace(p: Plane): THREE.Vector3 | null {
    if (p.side !== RED || !this.hides || !this.hunts(p) || this.stalk.knows(p, this.time)) return null;
    this.stalk.place(p, this.time, place);
    const { radius, ceiling } = this.rules, flat = Math.hypot(place.x, place.y), k = Math.min(1, (radius * 0.75) / Math.max(1, flat));
    place.x *= k;
    place.y *= k;
    place.z = Math.min(ceiling - 250, Math.max(place.z, this.above(place.x, place.y, 140)));
    return place;
  }
  private hunts(p: Plane): boolean {
    return p.side === RED && p.alive && !this.isBomber(p) && !this.bosses.has(p) && !!p.spec.guns.length && !this.pilots.get(p)!.orders.leaving;
  }
  private *hunters(): Generator<[Plane, number]> {
    for (const p of this.planes) if (this.hunts(p)) yield [p, this.pilots.get(p)!.orders.skill];
  }
  /** Before the pilots decide anything. */
  private lookAround(): void {
    if (!this.hides) return this.stalk.reset();
    this.stalk.step(this.player!, this.hunters(), { time: this.time, clouds: this.choice.clouds, sight: this.choice.weather.sight, dark: this.dark, trailing: this.trails(this.player!) || this.caught || this.reported, ground: (x, y) => this.ground(x, y) });
  }
  override waitingPlace(p: Plane): THREE.Vector3 | null {
    const me = this.player;
    if (!me?.alive || this.freeForAll || !this.queue.has(p)) return null;
    const t = this.time * 0.45 + p.id * 2.4;
    place.copy(me.pos).addScaledVector(me.fwd, 420 + (p.id % 5) * 110).addScaledVector(me.left, Math.sin(t) * 380);
    if (this.post) place.addScaledVector(me.fwd, 500).setZ(Math.max(place.z, me.pos.z + 220));
    place.z += Math.sin(t * 0.7 + p.id) * 130 + 30;
    return place;
  }

  /** Only a few enemies shoot at the player at a time, more in later waves. */
  override mayFire(p: Plane): boolean {
    const prey = this.targetOf(p);
    if (prey && prey.pos.distanceToSquared(p.pos) > 110 ** 2 && this.choice.clouds.between(p.pos, prey.pos)) return false;
    if (p.side !== RED || this.targetOf(p) !== this.player) return true;
    for (const [q, until] of this.shooters) if (until < this.time || !q.alive) this.shooters.delete(q);
    if (!this.shooters.has(p) && this.shooters.size >= this.attackers) return false;
    this.shooters.set(p, this.time + 1.5);
    return true;
  }

  /** The player's guns bend towards an enemy close to the line of fire. */
  protected override assist(p: Plane, from: THREE.Vector3, speed: number): THREE.Vector3 | null {
    if (this.real) return null;
    if (p !== this.player) {
      const t = this.targetOf(p);
      if (!t?.alive || t.pos.distanceTo(p.pos) > 450) return null;
      leadPoint(p, { pos: this.aimPoint(t), vel: t.vel }, speed * 0.93, lead);
      const d = lead.distanceTo(p.pos);
      if (tmp.copy(lead).sub(p.pos).dot(p.fwd) / d < 0.99) return null;
      let miss = d * (t === this.player ? 0.085 - 0.04 * this.choice.skill - 0.02 * this.tough : this.quick ? EVEN[this.freeForAll ? 'all' : 'teams'].miss * spread(p.side === BLUE ? FRIENDS : this.choice.skill) : p.side === BLUE ? 0.012 : this.stock !== null ? 0.014 : 0.03);
      miss *= 1 + 0.35 * this.choice.weather.gust + (this.dark ? 0.35 : 0); // gusts and the dark spoil everyone's aim
      lead.x += (Math.random() - 0.5) * miss;
      lead.y += (Math.random() - 0.5) * miss;
      lead.z += (Math.random() - 0.5) * miss;
      return lead.clone().sub(from).multiplyScalar((speed * 0.93 + p.speed) / d).sub(p.vel).normalize();
    }
    let best = Math.cos(THREE.MathUtils.degToRad(5)), found: THREE.Vector3 | null = null;
    for (const e of this.planes) {
      if (e.side === p.side || !e.alive || e.pos.distanceTo(p.pos) > 700 + (e.spec.hull?.half ?? 0)) continue;
      leadPoint(p, { pos: this.aimPoint(e), vel: e.vel }, speed * 0.93, lead); // bullets slow down a little on the way
      const d = lead.distanceTo(p.pos), off = tmp.copy(lead).sub(p.pos).dot(p.fwd) / d;
      if (off < best) continue;
      best = off;
      // The bullet also gets the aircraft's own speed: take it out of the direction.
      found = lead.clone().sub(from).multiplyScalar((speed * 0.93 + p.speed) / d).sub(p.vel).normalize();
    }
    for (const q of this.targets) {
      if (q.hp <= 0 || q.side === p.side || q.pos.distanceTo(p.pos) > 700) continue;
      leadPoint(p, { pos: tmp.copy(q.pos).setZ(q.pos.z + 1).clone(), vel: q.vel! }, speed * 0.93, lead);
      const d = lead.distanceTo(p.pos), off = tmp.copy(lead).sub(p.pos).dot(p.fwd) / d;
      if (off < best) continue;
      best = off;
      found = lead.clone().sub(from).multiplyScalar((speed * 0.93 + p.speed) / d).sub(p.vel).normalize();
    }
    return found;
  }

  // ---- Marks on the city ----
  protected override inTown(at: THREE.Vector3): boolean {
    return !!this.marks?.under(at);
  }
  protected override hitsTown(b: Bullet, reach: number): boolean {
    return !!this.marks?.bullet(b.pos, b.vel, reach, b.damage >= 4);
  }
  /** It landed on a building, which is what burns. */
  private onRoof = false;
  protected override crashed(p: Plane): void {
    this.onRoof = !!this.marks?.blast(p.pos, p.vel, THREE.MathUtils.clamp(p.spec.span * 1.1, 12, 24), 35);
  }
  private wet(at: THREE.Vector3): boolean {
    return at.z < 6 && !!this.effects.sea?.isSea(at.x, at.y);
  }
  /** Types whose wrecks still lie about. */
  wrecks(side: Side): PlaneId[] {
    return this.debris.types(side);
  }

  protected override checkGround(p: Plane): void {
    const { x, y } = p.pos, g = this.ground(x, y);
    if (!p.alive && this.bossOf(p)) {
      if (g === null || p.pos.z > g + (p.spec.hull ? p.spec.hull.radius * 0.7 : 2)) return;
      // No earth thrown up by an airship: it would hide the fire.
      for (let i = p.spec.hull ? -1 : -3; i <= (p.spec.hull ? 1 : 3); i++) this.effects.explosion(p.pos.clone().addScaledVector(p.fwd, (i / (p.spec.hull ? 3 : 7)) * p.spec.length).setZ(g + 4), p.spec.hull ? 20 : 16, !p.spec.hull);
      for (const k of [-0.3, 0, 0.3]) this.marks?.blast(tmp.copy(p.pos).addScaledVector(p.fwd, k * p.spec.length).setZ(g ?? 0).clone(), p.vel, 24, 60);
      this.events.sound('bomb', p.pos);
      p.state = 'gone';
      p.holder.visible = false;
      const at = p.pos.clone().setZ((g ?? 0) + 2), wet = this.wet(at);
      if (p.spec.hull) for (const f of this.debris.hulk(p, (e, n) => this.ground(e, n), wet)) this.marks?.pyre(f, 0, (wet ? 40 : AIRSHIP_BURNS) * (0.75 + 0.25 * Math.random()));
      else if (!wet) for (const k of [-0.3, 0, 0.3]) {
        const f = at.clone().addScaledVector(p.fwd, k * p.spec.length);
        this.marks?.pyre(f.setZ((this.ground(f.x, f.y) ?? at.z) + 1), 7, BURNS * 1.4);
      }
      if (!p.spec.hull) {
        // Without the wing that has already come off.
        const on = (part: Loose) => { let o: THREE.Object3D | null = p.model.sections?.[part] ?? null; while (o && o !== p.holder) o = o.parent; return !!o; };
        this.debris.wreck(p, new Set((['wingL', 'wingR', 'tail'] as const).filter((part) => !on(part))));
      }
      return;
    }
    const d = this.damages.get(p);
    if (!p.alive || d?.dead || p.arcade?.real) return this.smash(p);
    if (g === null || p.fixed || p.pos.z > g + 2.5) return;
    const h = (dx: number, dy: number) => this.ground(x + dx, y + dy) ?? g;
    const wall = g - p.pos.z > 6; // flew into the side of a building
    normal.set(h(-8, 0) - h(8, 0), h(0, -8) - h(0, 8), wall ? 3 : 16);
    if (wall && Math.hypot(normal.x, normal.y) < 2) normal.copy(p.fwd).negate().setZ(0.3);
    normal.normalize();
    const into = Math.max(0, -p.fwd.dot(normal));
    // Only what comes in almost level scrapes along; the rest crashes. Just after taking off nothing can happen.
    if (!(p === this.player && this.safe) && (wall || into > (this.wet(p.pos) ? SCRAPE.water : SCRAPE.land))) {
      p.pos.z = Math.min(p.pos.z, g + 1);
      return this.smash(p);
    }
    if (wall) p.pos.addScaledVector(p.vel, -0.08).z += 2;
    else p.pos.z = g + 2.5;
    // Along the surface, no more: it doesn't throw anyone back up.
    if (into > 0) p.deflect(tmp.copy(p.fwd).addScaledVector(normal, into + 0.015).normalize(), 1 - 0.6 * into);
    if (this.time - (this.lastBounce.get(p) ?? -10) < 0.5) return;
    this.lastBounce.set(p, this.time);
    for (let i = 0; i < 6; i++) this.effects.dust(p.pos);
    if (p === this.player) {
      this.events.sound('struck', p.pos);
      this.events.bounced?.();
      this.hurt(p, (8 + 60 * into) / this.toll, null);
      // A scrape takes a wing or the belly with it.
      if (p.alive) this.fails(p, this.damages.get(p)!.hit(tmp.set(0, (Math.random() - 0.5) * p.spec.span, -0.5), true, 0.08 + 0.45 * into), null);
    } else if (!this.isBomber(p)) this.hurt(p, 4, null);
  }
  /** Into the ground, the water or a building: what is left of it burns there. */
  private smash(p: Plane): void {
    super.checkGround(p);
    if ((p.state as string) !== 'gone') return;
    const d = this.damages.get(p), body = d && this.player && p.pos.distanceTo(this.player.pos) < 2500 ? this.debris.wreck(p, d.lost) : null;
    if (!this.onRoof && !this.wet(p.pos)) this.marks?.pyre(body ?? p.pos.clone(), THREE.MathUtils.clamp(p.spec.span * 0.27, 2.6, 6.5), BURNS * (0.75 + 0.25 * Math.random()));
  }

  override draw(dt: number, camera: THREE.Camera): void {
    super.draw(dt, camera);
    this.fence.material.uniforms.uTime.value = this.time;
  }
}

/** The edge of the area: a faint grid in the air, visible only from nearby. */
function makeFence(r: ArcadeRules): THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial> {
  const g = new THREE.CylinderGeometry(r.radius, r.radius, r.ceiling + 200, 128, 1, true).rotateX(Math.PI / 2).translate(0, 0, r.ceiling / 2);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uRadius: { value: r.radius } },
    vertexShader: `#include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vPos;
      void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `#include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 vPos; uniform float uTime, uRadius;
      void main() {
        #include <logdepthbuf_fragment>
        vec2 q = vec2(atan(vPos.y, vPos.x) * uRadius, vPos.z) / 50.0;
        vec2 e = abs(fract(q) - 0.5) / fwidth(q);
        float line = 1.0 - min(min(e.x, e.y) / 1.6, 1.0);
        float near = 1.0 - smoothstep(150.0, 850.0, distance(vPos, cameraPosition));
        float pulse = 0.75 + 0.25 * sin(uTime * 4.0 - vPos.z * 0.02);
        gl_FragColor = vec4(1.0, 0.32, 0.22, near * pulse * (0.07 + 0.5 * line));
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  }));
  mesh.renderOrder = 6;
  return mesh;
}
