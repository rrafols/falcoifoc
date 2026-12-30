// The aircraft: performance and armament. Independent of how they look (models.ts).
// Figures are rounded from published ones, which differ between sources and versions.

export type Side = 'rep' | 'nat';
export type PlaneId = 'i15' | 'i16' | 'cr32' | 'bf109' | 'ju52' | 'he111' | 'spitfire' | 'fw190' | 'me262' | 'b17' | 'ju87' | 'mosquito' | 'me163' | 'p51' | 'p38' | 'bf109g' | 'yak3' | 'zero' | 'do335' | 'sm79' | 'sm81' | 'me323' | 'zeppelin' | 'titan' | 'hydra' | 'f4u' | 'ho229' | 'sb2' | 'hurricane' | 'p47' | 'bf110' | 'he162' | 'he59' | 'm41' | 's55' | 's62';

export interface Gun {
  /** Muzzle in the body frame (m): x forward, y left, z up. The same place as the barrel in details/. */
  at: [number, number, number];
  rate: number; // rounds per second
  damage: number;
  speed: number; // m/s
}

/** A defensive gun with its own gunner. */
export interface Turret {
  at: [number, number, number];
  /** Centre of its field of fire (body frame) and half-angle in degrees. */
  dir: [number, number, number];
  cone: number;
}

export interface PlaneSpec {
  id: PlaneId;
  name: string;
  nick: string;
  side: Side;
  about: string;
  span: number; // m
  length: number; // m
  mass: number; // kg
  area: number; // m², wings
  power: number; // W, all engines
  /** Top speed near the ground, m/s. */
  vmax: number;
  /** Speed at which it breaks up in a dive, m/s. */
  vne: number;
  clMax: number;
  gMax: number;
  rollRate: number; // rad/s
  hp: number;
  guns: Gun[];
  ammo: number; // rounds per gun
  turrets: Turret[];
  /** An airship: its hull is an ellipsoid of this half-length and radius (m). */
  hull?: { half: number; radius: number };
}

const pv1 = { rate: 12.5, damage: 1, speed: 850 }; // 7.62 mm
const shkas = { rate: 28, damage: 1, speed: 850 }; // 7.62 mm, very fast firing
const vickers = { rate: 10, damage: 1, speed: 760 }; // 7.7 mm
const breda = { rate: 11.5, damage: 2.6, speed: 760 }; // 12.7 mm
const mg17 = { rate: 18, damage: 1, speed: 850 }; // 7.92 mm, some firing through the propeller

const hispano = { rate: 10, damage: 5, speed: 840 }; // 20 mm
const m2 = { rate: 13, damage: 1.3, speed: 880 }; // 12.7 mm, the Americans' .50
const mg151 = { rate: 11, damage: 2.6, speed: 780 }; // 20 mm, four of them

/** The hull that both airships share. */
const AIRSHIP = {
  side: 'nat' as Side, about: '',
  span: 34, length: 190, mass: 200000, area: 60, power: 4_000_000, vmax: 30, vne: 60, clMax: 1, gMax: 0.35, rollRate: 0.1, hp: 660,
  guns: [], ammo: 0,
  turrets: [
    { at: [58, 0, 11.6], dir: [0.3, 0, 1], cone: 75 }, { at: [0, 0, 14.4], dir: [0, 0, 1], cone: 75 }, { at: [-50, 0, 10.6], dir: [-0.3, 0, 1], cone: 75 },
    { at: [44, 0, -18.6], dir: [0.5, 0, -0.85], cone: 75 }, { at: [-20, 0, -14.4], dir: [-0.2, 0, -1], cone: 75 },
    { at: [10, 14.2, 0], dir: [0, 1, 0], cone: 70 }, { at: [10, -14.2, 0], dir: [0, -1, 0], cone: 70 },
  ],
  hull: { half: 95, radius: 14 },
} satisfies Partial<PlaneSpec>;

export const SPECS: Record<PlaneId, PlaneSpec> = {
  i15: {
    id: 'i15', name: 'Polikarpov I-15', nick: 'Chato', side: 'rep',
    about: 'Biplane. Turns inside everything, four machine guns, slow in a chase.',
    span: 9.75, length: 6.1, mass: 1370, area: 21.9, power: 480_000, vmax: 88, vne: 135, clMax: 1.35, gMax: 7, rollRate: 2.6, hp: 34,
    guns: [[1.6, 0.25, 0.42], [1.6, -0.25, 0.42], [1.6, 0.25, 0.1], [1.6, -0.25, 0.1]].map((at) => ({ at: at as [number, number, number], ...pv1 })),
    ammo: 650, turrets: [],
  },
  i16: {
    id: 'i16', name: 'Polikarpov I-16', nick: 'Mosca', side: 'rep',
    about: 'Stubby monoplane with retractable gear. Fast, rolls quickly, needs speed to turn.',
    span: 9.0, length: 5.99, mass: 1600, area: 14.54, power: 540_000, vmax: 112, vne: 165, clMax: 1.2, gMax: 7.5, rollRate: 3.8, hp: 34,
    guns: [[1.5, 1.52, -0.26], [1.5, -1.52, -0.26]].map((at) => ({ at: at as [number, number, number], ...shkas })),
    ammo: 900, turrets: [],
  },
  cr32: {
    id: 'cr32', name: 'Fiat CR.32', nick: 'Chirri', side: 'nat',
    about: 'Strong biplane. Nimble, dives well, two heavy 12.7 mm guns.',
    span: 9.5, length: 7.47, mass: 1865, area: 22.1, power: 447_000, vmax: 92, vne: 160, clMax: 1.35, gMax: 7.5, rollRate: 2.7, hp: 38,
    guns: [[1.9, 0.15, 0.53], [1.9, -0.15, 0.53]].map((at) => ({ at: at as [number, number, number], ...breda })),
    ammo: 350, turrets: [],
  },
  bf109: {
    id: 'bf109', name: 'Messerschmitt Bf 109 B', nick: 'Bf 109', side: 'nat',
    about: 'The most modern fighter of the war. Fast, dives and climbs away; avoid slow turning fights.',
    span: 9.9, length: 8.55, mass: 2150, area: 16.4, power: 520_000, vmax: 119, vne: 190, clMax: 1.35, gMax: 7.5, rollRate: 3.0, hp: 38,
    guns: [[2.02, 0.12, 0.55], [2.02, -0.12, 0.55], [3.24, 0, 0.02]].map((at) => ({ at: at as [number, number, number], ...mg17 })),
    ammo: 700, turrets: [],
  },
  ju52: {
    id: 'ju52', name: 'Junkers Ju 52/3m', nick: 'Ju 52', side: 'nat',
    about: 'Three-engined transport used as a bomber.',
    span: 29.25, length: 18.9, mass: 9500, area: 110.5, power: 1_500_000, vmax: 72, vne: 95, clMax: 1.5, gMax: 2.5, rollRate: 0.5, hp: 150,
    guns: [], ammo: 0,
    turrets: [{ at: [-4.55, 0, 1.6], dir: [-0.8, 0, 0.6], cone: 65 }, { at: [-1.6, 0, -1.75], dir: [-0.7, 0, -0.7], cone: 45 }],
  },
  he111: {
    id: 'he111', name: 'Heinkel He 111 B', nick: 'He 111', side: 'nat',
    about: 'Fast twin-engined bomber of the Condor Legion.',
    span: 22.6, length: 17.5, mass: 9300, area: 87.6, power: 1_400_000, vmax: 98, vne: 135, clMax: 1.4, gMax: 3, rollRate: 0.7, hp: 160,
    guns: [], ammo: 0,
    turrets: [{ at: [-1.3, 0, 1.4], dir: [-0.8, 0, 0.6], cone: 60 }, { at: [-1.7, 0, -0.95], dir: [-0.75, 0, -0.66], cone: 50 }],
  },
  // Later types, only in the arcade mode.
  spitfire: {
    id: 'spitfire', name: 'Supermarine Spitfire IX', nick: 'Spitfire', side: 'rep', about: '',
    span: 11.23, length: 9.47, mass: 3350, area: 22.5, power: 1_250_000, vmax: 150, vne: 200, clMax: 1.4, gMax: 8, rollRate: 3.4, hp: 42,
    guns: [[2.6, 2.15, -0.52], [2.6, -2.15, -0.52]].map((at) => ({ at: at as [number, number, number], ...hispano })),
    ammo: 500, turrets: [],
  },
  fw190: {
    id: 'fw190', name: 'Focke-Wulf Fw 190 A', nick: 'Fw 190', side: 'nat', about: '',
    span: 10.5, length: 8.95, mass: 3900, area: 18.3, power: 1_270_000, vmax: 156, vne: 215, clMax: 1.35, gMax: 8, rollRate: 4.4, hp: 48,
    guns: [[1.83, 0.91, -0.29], [1.83, -0.91, -0.29], [1.62, 2.44, -0.19], [1.62, -2.44, -0.19]].map((at) => ({ at: at as [number, number, number], ...mg151 })),
    ammo: 500, turrets: [],
  },
  me262: {
    id: 'me262', name: 'Messerschmitt Me 262', nick: 'Me 262', side: 'nat', about: '',
    span: 12.6, length: 10.6, mass: 6000, area: 21.7, power: 3_000_000, vmax: 195, vne: 260, clMax: 1.3, gMax: 7.5, rollRate: 3.2, hp: 55,
    guns: [[4.14, 0.15, 0.34], [4.14, -0.15, 0.34]].map((at) => ({ at: at as [number, number, number], rate: 11, damage: 5, speed: 700 })),
    ammo: 300, turrets: [],
  },
  b17: {
    id: 'b17', name: 'Boeing B-17 Flying Fortress', nick: 'B-17', side: 'rep', about: '',
    span: 31.6, length: 22.7, mass: 24000, area: 131.9, power: 3_600_000, vmax: 105, vne: 140, clMax: 1.5, gMax: 2.5, rollRate: 0.5, hp: 330,
    guns: [], ammo: 0,
    turrets: [{ at: [2.75, 0, 1.9], dir: [-0.5, 0, 0.8], cone: 70 }, { at: [-3.5, 0, -1.6], dir: [-0.4, 0, -0.9], cone: 70 }, { at: [-14.8, 0, 0.32], dir: [-1, 0, 0.1], cone: 45 }],
  },
  ju87: {
    id: 'ju87', name: 'Junkers Ju 87 Stuka', nick: 'Stuka', side: 'nat', about: '',
    span: 13.8, length: 11.0, mass: 4300, area: 31.9, power: 890_000, vmax: 98, vne: 170, clMax: 1.4, gMax: 5, rollRate: 1.6, hp: 80,
    guns: [], ammo: 0,
    turrets: [{ at: [-2.1, 0, 1.0], dir: [-0.9, 0, 0.25], cone: 50 }],
  },
  mosquito: {
    id: 'mosquito', name: 'de Havilland Mosquito', nick: 'Mosquito', side: 'rep', about: '',
    span: 16.5, length: 12.5, mass: 9500, area: 42.2, power: 2_400_000, vmax: 165, vne: 215, clMax: 1.35, gMax: 7, rollRate: 2.4, hp: 90,
    guns: [[4.27, 0.12, -0.6], [4.27, -0.12, -0.6], [4.16, 0.32, -0.58], [4.16, -0.32, -0.58]].map((at) => ({ at: at as [number, number, number], ...hispano })),
    ammo: 500, turrets: [],
  },
  me163: {
    id: 'me163', name: 'Messerschmitt Me 163 Komet', nick: 'Komet', side: 'nat', about: '',
    span: 9.3, length: 5.7, mass: 3500, area: 18.5, power: 6_000_000, vmax: 255, vne: 290, clMax: 1.3, gMax: 8, rollRate: 3.6, hp: 40,
    guns: [[1.4, 0.71, 0.06], [1.4, -0.71, 0.06]].map((at) => ({ at: at as [number, number, number], rate: 11, damage: 5, speed: 700 })),
    ammo: 300, turrets: [],
  },
  p51: {
    id: 'p51', name: 'North American P-51D Mustang', nick: 'Mustang', side: 'rep', about: '',
    span: 11.28, length: 9.83, mass: 4300, area: 21.9, power: 1_280_000, vmax: 165, vne: 225, clMax: 1.35, gMax: 8, rollRate: 3.6, hp: 44,
    guns: [1.99, 2.18, 2.37, -1.99, -2.18, -2.37].map((y) => ({ at: [1.15, y, -0.39] as [number, number, number], ...m2 })),
    ammo: 600, turrets: [],
  },
  p38: {
    id: 'p38', name: 'Lockheed P-38 Lightning', nick: 'Lightning', side: 'rep', about: '',
    span: 15.85, length: 11.53, mass: 7900, area: 30.4, power: 2_100_000, vmax: 158, vne: 205, clMax: 1.4, gMax: 7.5, rollRate: 2.8, hp: 65,
    guns: [...[[4.42, 0.15, 0.14], [4.42, -0.15, 0.14], [4.42, 0.27, 0.01], [4.42, -0.27, 0.01]].map((at) => ({ at: at as [number, number, number], ...m2 })), { at: [4.45, 0, 0.04], ...hispano }],
    ammo: 500, turrets: [],
  },
  bf109g: {
    id: 'bf109g', name: 'Messerschmitt Bf 109 G', nick: 'Bf 109 G', side: 'nat', about: '',
    span: 9.92, length: 8.95, mass: 3150, area: 16.1, power: 1_085_000, vmax: 150, vne: 208, clMax: 1.35, gMax: 8, rollRate: 3.2, hp: 42,
    guns: [{ at: [3.6, 0, 0.02], rate: 11, damage: 5, speed: 780 }, ...[0.12, -0.12].map((y) => ({ at: [2.06, y, 0.51] as [number, number, number], rate: 15, damage: 1.5, speed: 750 }))],
    ammo: 450, turrets: [],
  },
  yak3: {
    id: 'yak3', name: 'Yakovlev Yak-3', nick: 'Yak-3', side: 'rep', about: '',
    span: 9.2, length: 8.5, mass: 2690, area: 14.85, power: 970_000, vmax: 154, vne: 195, clMax: 1.4, gMax: 8.5, rollRate: 3.9, hp: 36,
    guns: [{ at: [3.6, 0, 0], rate: 11, damage: 5, speed: 790 }, ...[0.19, -0.19].map((y) => ({ at: [2.42, y, 0.36] as [number, number, number], rate: 14, damage: 1.4, speed: 840 }))],
    ammo: 450, turrets: [],
  },
  zero: {
    id: 'zero', name: 'Mitsubishi A6M5 Zero', nick: 'Zero', side: 'nat', about: '',
    span: 11.0, length: 9.12, mass: 2740, area: 21.3, power: 843_000, vmax: 132, vne: 180, clMax: 1.45, gMax: 7.5, rollRate: 3.0, hp: 30,
    guns: [...[2.2, -2.2].map((y) => ({ at: [1.72, y, -0.23] as [number, number, number], rate: 8.5, damage: 4.5, speed: 700 })), ...[0.18, -0.18].map((y) => ({ at: [1.7, y, 0.5] as [number, number, number], ...pv1 }))],
    ammo: 450, turrets: [],
  },
  // Two engines in line: one propeller pulls, the other pushes.
  do335: {
    id: 'do335', name: 'Dornier Do 335 Pfeil', nick: 'Pfeil', side: 'nat', about: '',
    span: 13.8, length: 13.85, mass: 9600, area: 38.5, power: 2_650_000, vmax: 178, vne: 235, clMax: 1.35, gMax: 7, rollRate: 2.6, hp: 75,
    guns: [{ at: [6.46, 0, 0], rate: 8, damage: 9, speed: 720 }, ...[0.19, -0.19].map((y) => ({ at: [5.2, y, 0.57] as [number, number, number], ...mg151 }))],
    ammo: 350, turrets: [],
  },
  f4u: {
    id: 'f4u', name: 'Vought F4U Corsair', nick: 'Corsair', side: 'rep', about: '',
    span: 12.5, length: 10.2, mass: 5600, area: 29.2, power: 1_490_000, vmax: 162, vne: 220, clMax: 1.35, gMax: 7.5, rollRate: 3.5, hp: 62,
    guns: [2.48, 2.65, 2.83, -2.48, -2.65, -2.83].map((y) => ({ at: [1.53, y, -0.74] as [number, number, number], ...m2 })),
    ammo: 600, turrets: [],
  },
  // A flying wing: no fuselage to speak of, and no tail.
  ho229: {
    id: 'ho229', name: 'Horten Ho 229', nick: 'Horten', side: 'nat', about: '',
    span: 16.8, length: 7.5, mass: 7500, area: 52.8, power: 3_100_000, vmax: 188, vne: 255, clMax: 1.35, gMax: 7.5, rollRate: 2.8, hp: 56,
    guns: [[2.16, 1.35, -0.03], [2.16, -1.35, -0.03]].map((at) => ({ at: at as [number, number, number], rate: 11, damage: 5, speed: 700 })),
    ammo: 300, turrets: [],
  },
  hurricane: {
    id: 'hurricane', name: 'Hawker Hurricane', nick: 'Hurricane', side: 'rep', about: '',
    span: 12.19, length: 9.58, mass: 3000, area: 23.9, power: 830_000, vmax: 126, vne: 185, clMax: 1.45, gMax: 7.5, rollRate: 2.9, hp: 46,
    guns: [1.88, 2.05, 2.24, 2.41, -1.88, -2.05, -2.24, -2.41].map((y) => ({ at: [1.13, y, -0.565] as [number, number, number], rate: 12, damage: 0.8, speed: 750 })),
    ammo: 500, turrets: [],
  },
  p47: {
    id: 'p47', name: 'Republic P-47 Thunderbolt', nick: 'Thunderbolt', side: 'rep', about: '',
    span: 12.43, length: 10.99, mass: 6100, area: 27.9, power: 1_490_000, vmax: 156, vne: 245, clMax: 1.3, gMax: 7.5, rollRate: 3.2, hp: 78,
    guns: [[1.63, 2.74, -0.33], [1.57, 2.895, -0.315], [1.5, 3.04, -0.3], [1.38, 3.19, -0.285]].flatMap(([x, y, z]) => [y, -y].map((side) => ({ at: [x, side, z] as [number, number, number], ...m2 }))),
    ammo: 420, turrets: [],
  },
  // All its guns in the nose, and a gunner behind the pilot who fires by himself.
  bf110: {
    id: 'bf110', name: 'Messerschmitt Bf 110', nick: 'Bf 110', side: 'nat', about: '',
    span: 16.2, length: 12.1, mass: 6700, area: 38.4, power: 1_620_000, vmax: 133, vne: 195, clMax: 1.35, gMax: 6, rollRate: 1.9, hp: 82,
    guns: [...[0.11, -0.11].map((y) => ({ at: [3.56, y, -0.55] as [number, number, number], rate: 10, damage: 4, speed: 650 })), ...[[3.76, 0.1, 0.09], [3.76, -0.1, 0.09], [3.72, 0.225, 0], [3.72, -0.225, 0]].map((at) => ({ at: at as [number, number, number], rate: 10, damage: 1, speed: 850 }))],
    ammo: 500, turrets: [{ at: [-0.75, 0, 0.72], dir: [-0.93, 0, 0.36], cone: 55 }],
  },
  // Its only engine is on its back.
  he162: {
    id: 'he162', name: 'Heinkel He 162', nick: 'He 162', side: 'nat', about: '',
    span: 7.2, length: 9.05, mass: 2800, area: 11.2, power: 1_450_000, vmax: 190, vne: 250, clMax: 1.25, gMax: 7.5, rollRate: 4.2, hp: 32,
    guns: [[3.52, 0.37, -0.42], [3.52, -0.37, -0.42]].map((at) => ({ at: at as [number, number, number], rate: 11, damage: 4, speed: 780 })),
    ammo: 300, turrets: [],
  },
  sm79: {
    id: 'sm79', name: 'Savoia-Marchetti SM.79 Sparviero', nick: 'SM.79', side: 'nat', about: '',
    span: 21.2, length: 16.2, mass: 10500, area: 61.7, power: 1_750_000, vmax: 100, vne: 135, clMax: 1.45, gMax: 3, rollRate: 0.7, hp: 165,
    guns: [], ammo: 0,
    turrets: [{ at: [-1.3, 0, 1.45], dir: [-0.8, 0, 0.6], cone: 65 }, { at: [-3.6, 0, -1.05], dir: [-0.8, 0, -0.6], cone: 55 }],
  },
  sb2: {
    id: 'sb2', name: 'Tupolev SB-2 Katiuska', nick: 'SB-2', side: 'rep', about: '',
    span: 20.3, length: 12.3, mass: 5700, area: 56.7, power: 1_270_000, vmax: 117, vne: 160, clMax: 1.3, gMax: 3.5, rollRate: 1, hp: 130,
    guns: [], ammo: 0,
    // The first one is the player's, when flying as gunner.
    turrets: [{ at: [-2.2, 0, 1.1], dir: [-0.8, 0, 0.6], cone: 70 }, { at: [-2.6, 0, -0.8], dir: [-0.75, 0, -0.66], cone: 50 }, { at: [5.2, 0, 0], dir: [1, 0, 0], cone: 35 }],
  },
  sm81: {
    id: 'sm81', name: 'Savoia-Marchetti SM.81 Pipistrello', nick: 'SM.81', side: 'nat', about: '',
    span: 24, length: 17.8, mass: 9300, area: 93, power: 1_450_000, vmax: 88, vne: 115, clMax: 1.45, gMax: 2.8, rollRate: 0.6, hp: 155,
    guns: [], ammo: 0,
    turrets: [{ at: [1.2, 0, 1.75], dir: [-0.6, 0, 0.8], cone: 70 }, { at: [-3.95, 0, -1.15], dir: [-0.8, 0, -0.6], cone: 55 }],
  },
  he59: {
    id: 'he59', name: 'Heinkel He 59 B-2', nick: 'He 59', side: 'nat',
    about: 'Biplane on floats that the Condor Legion flew from Pollença, in Mallorca.',
    span: 23.7, length: 17.4, mass: 8900, area: 153, power: 985_000, vmax: 61, vne: 80, clMax: 1.5, gMax: 2.5, rollRate: 0.5, hp: 150,
    guns: [], ammo: 0,
    turrets: [{ at: [-3.2, 0, 1.0], dir: [-0.8, 0, 0.6], cone: 65 }, { at: [-3.0, 0, -1.15], dir: [-0.75, 0, -0.66], cone: 50 }, { at: [5.1, 0, 0.85], dir: [0.8, 0, 0.6], cone: 65 }],
  },
  m41: {
    id: 'm41', name: 'Macchi M.41bis', nick: 'M.41', side: 'nat',
    about: 'Flying boat fighter: three of them came to Mallorca with the first CR.32s, in August 1936.',
    span: 11.1, length: 8.7, mass: 1540, area: 31.9, power: 313_000, vmax: 72, vne: 105, clMax: 1.45, gMax: 6, rollRate: 1.7, hp: 38,
    guns: [{ at: [2.98, 0.24, -0.02], ...vickers }, { at: [2.98, -0.24, -0.02], ...vickers }], ammo: 500, turrets: [],
  },
  s55: {
    id: 's55', name: 'Savoia-Marchetti S.55X', nick: 'S.55', side: 'nat',
    about: 'Flying boat with two hulls: three of them bombed the landing of Bayo’s men in Mallorca.',
    span: 24, length: 16.7, mass: 8300, area: 93, power: 1_190_000, vmax: 73, vne: 95, clMax: 1.45, gMax: 2.6, rollRate: 0.5, hp: 150,
    guns: [], ammo: 0,
    turrets: [{ at: [3.35, 2, 0.12], dir: [0.8, 0.1, 0.55], cone: 65 }, { at: [3.35, -2, 0.12], dir: [0.8, -0.1, 0.55], cone: 65 }, { at: [-3.7, 2, -0.3], dir: [-0.8, 0.1, 0.55], cone: 62 }, { at: [-3.7, -2, -0.3], dir: [-0.8, -0.1, 0.55], cone: 62 }],
  },
  s62: {
    id: 's62', name: 'Savoia S.62', nick: 'S.62', side: 'rep',
    about: 'Flying boat of the Republic’s navy: from Mahón and Barcelona they covered the landing in Mallorca.',
    span: 15.5, length: 11, mass: 3800, area: 65, power: 410_000, vmax: 58, vne: 80, clMax: 1.5, gMax: 3.6, rollRate: 0.95, hp: 80,
    guns: [{ at: [4.15, 0, 0.56], ...vickers }], ammo: 700, turrets: [{ at: [-1.95, 0, 0.52], dir: [-0.8, 0, 0.6], cone: 70 }],
  },
  // Bosses. Their strength is shared out among the parts that keep them in the air (boss.ts).
  me323: {
    id: 'me323', name: 'Messerschmitt Me 323 Gigant', nick: 'Gigant', side: 'nat', about: '',
    span: 55.2, length: 28.2, mass: 43000, area: 300, power: 5_000_000, vmax: 62, vne: 90, clMax: 1.5, gMax: 2, rollRate: 0.5, hp: 420,
    guns: [], ammo: 0,
    turrets: [
      { at: [7.9, 0, 1.0], dir: [0.6, 0, 0.8], cone: 65 }, { at: [-6, -0.7, 0.75], dir: [-0.6, 0, 0.8], cone: 70 },
      { at: [-1.0, 1.7, 0.2], dir: [-0.35, 0.9, 0], cone: 60 }, { at: [-1.0, -1.7, 0.2], dir: [-0.35, -0.9, 0], cone: 60 },
      { at: [-6.8, 0, -2.0], dir: [-0.6, 0, -0.8], cone: 65 },
    ],
  },
  zeppelin: { id: 'zeppelin', name: 'Armoured airship', nick: 'Zeppelin', ...AIRSHIP },
  // Launches fighters (arcade.ts).
  hydra: { id: 'hydra', name: 'Hydra carrier airship', nick: 'Hydra', ...AIRSHIP },
  // Twice the size of a B-17, with six engines (shapes.ts).
  titan: {
    id: 'titan', name: 'Titan giant fortress', nick: 'Titan', side: 'nat', about: '',
    span: 63.2, length: 45.4, mass: 90000, area: 527, power: 12_000_000, vmax: 80, vne: 110, clMax: 1.5, gMax: 2, rollRate: 0.4, hp: 480,
    guns: [], ammo: 0,
    turrets: [
      { at: [5.5, 0, 3.8], dir: [0.3, 0, 1], cone: 75 }, { at: [-6, 0, 2.7], dir: [-0.5, 0, 0.85], cone: 70 },
      { at: [-7, 0, -3.2], dir: [-0.2, 0, -1], cone: 75 }, { at: [13.6, 0, -2.1], dir: [0.7, 0, -0.7], cone: 65 }, { at: [-29.6, 0, 0.65], dir: [-1, 0, 0.1], cone: 55 },
      { at: [-12.6, 1.8, 0.75], dir: [-0.2, 1, 0], cone: 65 }, { at: [-12.6, -1.8, 0.75], dir: [-0.2, -1, 0], cone: 65 },
    ],
  },
};

export const SIDE_NAME: Record<Side, string> = { rep: 'Republican', nat: 'Nationalist' };
export const enemyOf = (s: Side): Side => (s === 'rep' ? 'nat' : 'rep');
