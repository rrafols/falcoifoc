// The battles. Positions are kilometres east and north of the battle's centre; altitudes are above sea
// level. Numbers of aircraft are scaled down from the real ones to keep the fights readable.
import type { Force } from './ground';
import type { Role } from './pilot';
import type { PlaneId, Side } from './planes/specs';
import type { ShipId } from './ships/models';
import type { TimeId } from './weather';

export interface Group {
  side: Side;
  plane: PlaneId;
  count: number;
  role: Role;
  at: [east: number, north: number];
  alt: number;
  /** Arrives this many seconds into the battle. */
  delay?: number;
  /** Small bombs carried by each fighter. */
  bombs?: number;
  /** Announced when it arrives. */
  news?: string;
}

export type TargetKind = 'parked' | 'bridge' | 'positions' | Force;

/** One wave of the arcade mode. */
export interface Wave {
  fighters: [PlaneId, count: number, aces?: boolean][];
  bombers?: [PlaneId, count: number];
  boss?: PlaneId;
  /** Attacks: bombers of the player's side in this wave. */
  strike?: [PlaneId, count: number];
  /** Attacks: enemy fighters that wait on the way of those bombers, and go for them instead of the player. */
  hunters?: Wave['fighters'];
  /** Red forces on the ground or at sea (ground.ts). */
  ground?: number;
  /** Lorries on `road`; the wave lasts until they are destroyed or have got through. */
  column?: number;
  /** Enemy ships on their way along `road`, the first ones ahead; the wave lasts until they are sunk or in port. */
  convoy?: Force[];
  /** What must be gone from `base` for the wave to be over. */
  raid?: Force[];
}

export interface TargetGroup {
  kind: TargetKind;
  side: Side;
  /** Trucks: spread along this line. Parked aircraft: rows from the first point along the heading. */
  line: [lat: number, lon: number][];
  count: number;
  plane?: PlaneId;
  /** Bridge: length (m) and heading (degrees). */
  length?: number;
  heading?: number;
}

export interface ArcadeRules {
  /** quick: one fight with everyone in the air from the start, as chosen in the menu. */
  mode: 'mission' | 'endless' | 'quick';
  /** The area: metres from the centre, and metres above sea level. */
  radius: number;
  ceiling: number;
  /** What the bombers go for, and where (m east and north of the centre). */
  assets: 'ships' | 'camp' | 'airfield' | 'station' | 'bridges' | 'suspension' | 'yards' | 'factory' | 'none';
  /** Where each of the three is: m east and north of the centre, and heading (radians). Otherwise around `at`. */
  sites?: [east: number, north: number, heading: number][];
  /** Which ships those are, instead of three freighters: model, number among its names, name, and half its length and width (m). */
  fleet?: [ship: ShipId, which: number, name: string, half: [number, number]][];
  at: [number, number];
  /** Bombers come from between these directions (degrees counter-clockwise from east), this high. */
  from: [number, number];
  bombersAt: number;
  /** Altitude of the fights where the ground isn't higher. */
  level: number;
  /** Missions: these waves instead of the usual ones, and upgrades that are the same for this seed (daily.ts). */
  waves?: Wave[];
  seed?: string;
  /** The enemy is this faction, with its own fighters (factions.ts); otherwise the waves are as written. */
  foes?: 'blue' | 'red';
  /** The only aircraft to choose from, and how many friends fly along (5 if not given). */
  planes?: PlaneId[];
  /** No missiles. */
  gunsOnly?: boolean;
  friends?: number;
  /** The aerial photos of 1956-57 instead of today's. */
  old?: boolean;
  /** Friendly aircraft lined up on the ground, only to be seen: m from the centre, and the direction of the row (radians). */
  parked?: [east: number, north: number, along: number];
  /** Where the sun is by day: degrees from north, clockwise, and above the horizon. As usual if not given. */
  sun?: [from: number, high: number];
  /** Always at this time of the day; otherwise as chosen in the menu. */
  time?: TimeId;
  /** Time goes by during the battle, and it takes this long from one hour (dawn, day, dusk, night) to the next, s. */
  passes?: number;
  /** Date whose moon it has, when the day is known (1938-07-25); otherwise tonight's. */
  night?: string;
  /** Searchlights at night, m from the centre; otherwise around `at`. */
  lights?: [east: number, north: number][];
  /** Attack: the three targets are the enemy's, and this many SB-2s come with each wave to bomb them, or those that the wave says. */
  strike?: number;
  /** Attacks: how many enemies wait for the bombers, against the usual (src/factions.ts). */
  ambush?: number;
  /** Bombs of the player's aircraft instead of missiles. */
  bombs?: number;
  /** The same, torpedoes. */
  torpedoes?: number;
  /** The road of the lorries or the course of the ships, and how many may get through. */
  road?: [east: number, north: number][];
  leak?: number;
  /** An enemy base to raid: what there is, m from the centre, and heading (radians). While its hangars stand, fighters take off from them. */
  /** The same for a base of the player's side: its guns fire at the enemy. What the enemy comes for are the `assets`. */
  guard?: ArcadeRules['base'];
  /** Warships of the player's side that sail with the `assets`, which follow the `road`. */
  escort?: Force[];
  /** Its runway: the middle, the heading (radians) and how long it is, m. */
  runway?: [east: number, north: number, heading: number, long: number];
  base?: [kind: Force, east: number, north: number, heading: number][];
  /** Show the 3D model of the city. */
  city?: boolean;
  /** By the sea: the enemy's forces are gunboats, not lorries. */
  coast?: boolean;
  /** Low rivers, but no sea, this far round the centre (m). */
  inland?: number;
  /** The player serves an anti-aircraft battery here, m from the centre (post.ts). */
  post?: [east: number, north: number];
}

export interface Battle {
  id: string;
  name: string;
  date: string;
  zone: 30 | 31;
  centre: [lat: number, lon: number];
  /** Played with the rules of arcade.ts, over modern photos. */
  arcade?: ArcadeRules;
  /** The player is on the red side; otherwise on the blue one. */
  faction?: 'red';
  /** What happened, and what is simplified here. */
  history: string;
  simplified: string;
  sources: [label: string, url: string][];
  attacker: Side;
  /**
   * raid: `need` bombers must reach the target and bomb it.
   * destroy: `need` ground targets must be destroyed before time runs out or the attack is spent.
   */
  goal: { kind: 'raid' | 'destroy'; need: number; what: string; minutes: number };
  orders: Record<Side, string>;
  /** Bombers' target and centre of the fighting, km from the centre. */
  target: [east: number, north: number];
  groups: Group[];
  ground: TargetGroup[];
  /** Anti-aircraft guns, km from the centre. */
  flak: { side: Side; at: [number, number] }[];
}

export const BATTLES: Battle[] = [
  {
    id: 'madrid', name: 'Madrid: the Chatos arrive', date: '4 November 1936', zone: 30, centre: [40.36, -3.745],
    history:
      'Franco’s columns are at the edge of Madrid and Junkers bombers have been flying over almost unopposed. On 4 November Polikarpov I-15s, just arrived and flown by Soviet pilots led by Pavel Rychagov, fight over the city for the first time. Accounts credit them with two Ju 52s and two CR.32s that day.',
    simplified: 'One raid stands in for the day’s fights. The bombers here attack Republican lines south-west of the city.',
    sources: [['Wikipedia: Polikarpov I-15', 'https://www.wikiwand.com/en/articles/Polikarpov_I-15'], ['WW2DB: 4 Nov 1936', 'https://ww2db.com/event/today/11/04/1936']],
    attacker: 'nat',
    goal: { kind: 'raid', need: 3, what: 'bombers over the target', minutes: 9 },
    orders: { rep: 'Stop the Junkers before they reach the front line. At most 2 of the 6 may bomb.', nat: 'Escort 6 Junkers to the Republican lines. At least 3 must bomb.' },
    target: [0, 0],
    groups: [
      { side: 'nat', plane: 'ju52', count: 6, role: 'bomber', at: [-9.5, -8], alt: 2100 },
      { side: 'nat', plane: 'cr32', count: 5, role: 'escort', at: [-9, -8.6], alt: 2450 },
      { side: 'rep', plane: 'i15', count: 7, role: 'intercept', at: [-3.2, -2.2], alt: 2500 },
    ],
    ground: [{ kind: 'positions', side: 'rep', line: [[40.36, -3.75], [40.36, -3.74]], count: 6 }],
    flak: [{ side: 'rep', at: [0.6, 0.8] }],
  },
  {
    id: 'jarama', name: 'Jarama: the Blue Patrol', date: '18 February 1937', zone: 30, centre: [40.3, -3.5],
    history:
      'The Nationalists have crossed the Jarama to cut the Madrid–Valencia road. Italian fighters are under orders not to cross the front, so the bombers have been going without cover. Joaquín García Morato takes three Junkers over the lines with only the two wingmen of his Patrulla Azul, against some 36 I-15s. Seeing him attack, 21 Italian CR.32s join in. He receives the Laureate Cross of Saint Ferdinand for it.',
    simplified: 'Eight I-15s stand in for 36, and six Italian CR.32s for 21. The exact target is an assumption.',
    sources: [['Wikipedia: Joaquín García Morato', 'https://en.wikipedia.org/wiki/Joaqu%C3%ADn_Garc%C3%ADa_Morato'], ['Wikipedia: Battle of Jarama', 'https://en.wikipedia.org/wiki/Battle_of_Jarama']],
    attacker: 'nat',
    goal: { kind: 'raid', need: 2, what: 'bombers over the target', minutes: 9 },
    orders: { rep: 'Break through the escort. At most 1 of the 3 Junkers may bomb.', nat: 'Three against eight: keep the I-15s busy until help arrives. At least 2 Junkers must bomb.' },
    target: [0, 0],
    groups: [
      { side: 'nat', plane: 'ju52', count: 3, role: 'bomber', at: [-10.5, -3], alt: 2200 },
      { side: 'nat', plane: 'cr32', count: 3, role: 'escort', at: [-10, -3.4], alt: 2600 },
      { side: 'nat', plane: 'cr32', count: 6, role: 'escort', at: [-6.5, 1], alt: 2900, delay: 55, news: 'Italian CR.32s are joining the fight!' },
      { side: 'rep', plane: 'i15', count: 8, role: 'intercept', at: [0, 1], alt: 2500 },
    ],
    ground: [{ kind: 'positions', side: 'rep', line: [[40.3, -3.505], [40.3, -3.495]], count: 6 }],
    flak: [{ side: 'rep', at: [0.5, 0.6] }],
  },
  {
    id: 'guadalajara', name: 'Guadalajara: the road to Madrid', date: 'March 1937', zone: 30, centre: [40.795, -2.965],
    history:
      'Italian motorised divisions drive on Madrid along the Aragón road in rain and sleet. Nationalist airfields are waterlogged, but Republican aircraft can use the concrete runway at Albacete, and their attacks help to stop the offensive around Trijueque and Brihuega. The battle ends in a clear Republican victory.',
    simplified: 'A column caught on the road just north-east of Trijueque. The weather here is much better than it was.',
    sources: [['Wikipedia: Battle of Guadalajara', 'https://en.wikipedia.org/wiki/Battle_of_Guadalajara'], ['Smithsonian: The War Between the Wars', 'https://www.smithsonianmag.com/air-space-magazine/the-war-between-the-wars-57934780/']],
    attacker: 'rep',
    goal: { kind: 'destroy', need: 12, what: 'trucks destroyed', minutes: 6 },
    orders: { rep: 'Attack the column on the road with guns and bombs. Destroy 12 of the 20 trucks.', nat: 'The few fighters that could take off are yours. Keep the Republicans from destroying 12 trucks until they give up.' },
    target: [0, 0],
    groups: [
      { side: 'rep', plane: 'i15', count: 6, role: 'strafe', at: [-5, -5], alt: 1500, bombs: 2 },
      { side: 'rep', plane: 'i16', count: 3, role: 'escort', at: [-5.5, -4.6], alt: 2000 },
      { side: 'nat', plane: 'cr32', count: 7, role: 'intercept', at: [2.5, 3], alt: 2100 },
    ],
    ground: [{ kind: 'truck', side: 'nat', line: [[40.80605, -2.947], [40.79033, -2.9708]], count: 20 }],
    flak: [{ side: 'nat', at: [0.25, -0.2] }],
  },
  {
    id: 'garrapinillos', name: 'Garrapinillos: dawn raid', date: '15 October 1937', zone: 30, centre: [41.6655, -1.032],
    history:
      'I-15s from three squadrons, covered by about forty I-16s, surprise the crowded airfield outside Zaragoza at dawn and set parked aircraft on fire. The Republic claimed about thirty destroyed. That is a wartime figure and probably too high, but several Ju 52s and CR.32s are recorded as lost on the ground.',
    simplified: 'The aircraft stand where the 1956 photo shows the later air base; the 1937 layout is unknown to us.',
    sources: [['Aviation Safety Network: CR.32, 15 Oct 1937', 'https://aviation-safety.net/wikibase/274867'], ['Aviation Safety Network: Ju 52 22-62', 'https://aviation-safety.net/wikibase/274871']],
    attacker: 'rep',
    goal: { kind: 'destroy', need: 8, what: 'aircraft destroyed on the ground', minutes: 6 },
    orders: { rep: 'Burn 8 of the 12 parked aircraft, before and after the defenders get airborne.', nat: 'Get at the raiders. Fewer than 8 of the 12 parked aircraft may be lost.' },
    target: [0, 0],
    groups: [
      { side: 'rep', plane: 'i15', count: 7, role: 'strafe', at: [7, 2], alt: 750 },
      { side: 'rep', plane: 'i16', count: 4, role: 'escort', at: [7.5, 2.8], alt: 1300 },
      { side: 'nat', plane: 'cr32', count: 4, role: 'intercept', at: [-2.5, 1.5], alt: 1000 },
      { side: 'nat', plane: 'cr32', count: 3, role: 'intercept', at: [-3.5, -2], alt: 700, delay: 50, news: 'More CR.32s have taken off!' },
    ],
    ground: [
      { kind: 'parked', side: 'nat', plane: 'ju52', line: [[41.6695, -1.0365], [41.6635, -1.0255]], count: 7 },
      { kind: 'parked', side: 'nat', plane: 'cr32', line: [[41.6668, -1.0385], [41.6618, -1.0295]], count: 5 },
    ],
    flak: [{ side: 'nat', at: [0.5, -0.4] }, { side: 'nat', at: [-0.7, 0.5] }],
  },
  {
    id: 'ebro', name: 'The Ebro: the bridges', date: 'Summer 1938', zone: 31, centre: [41.105, 0.64],
    history:
      'On the night of 25 July 1938 the Republican army crosses the Ebro. Everything it needs has to come over improvised bridges, which German and Italian bombers attack day after day while engineers repair them by night. Bf 109s, I-16s, I-15s and CR.32s fight above them in the largest air battles of the war.',
    simplified: 'One typical raid on a pontoon bridge just upstream of Móra d’Ebre, rather than a recorded action.',
    sources: [['Wikipedia: Battle of the Ebro', 'https://en.wikipedia.org/wiki/Battle_of_the_Ebro'], ['HistoryNet: Messerschmitt Bf 109', 'https://www.historynet.com/messerschmitt-bf-109.htm']],
    attacker: 'nat',
    goal: { kind: 'destroy', need: 1, what: 'bridge cut', minutes: 9 },
    orders: { rep: 'Keep the bridge standing: get the Heinkels before they drop.', nat: 'Get the 5 Heinkels to the bridge. Cut it.' },
    target: [0.17, -1.0],
    groups: [
      { side: 'nat', plane: 'he111', count: 5, role: 'bomber', at: [-13, -4.5], alt: 1700 },
      { side: 'nat', plane: 'bf109', count: 4, role: 'escort', at: [-12.5, -4], alt: 2500 },
      { side: 'nat', plane: 'cr32', count: 3, role: 'escort', at: [-12, -5.5], alt: 2100 },
      { side: 'rep', plane: 'i16', count: 6, role: 'intercept', at: [-3.5, 0.5], alt: 2300 },
      { side: 'rep', plane: 'i15', count: 3, role: 'intercept', at: [-4, -2], alt: 1900 },
    ],
    ground: [{ kind: 'bridge', side: 'rep', line: [[41.09614, 0.6425]], count: 1, length: 210, heading: 70 }],
    flak: [{ side: 'rep', at: [0.6, -0.8] }, { side: 'rep', at: [-0.3, -1.2] }],
  },
];
