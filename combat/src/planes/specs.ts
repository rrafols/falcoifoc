// The aircraft: performance and armament. Independent of how they look (models.ts).
// Figures are rounded from published ones, which differ between sources and versions.

export type Side = 'rep' | 'nat';
export type PlaneId = 'i15' | 'i16' | 'cr32' | 'bf109' | 'ju52' | 'he111' | 'spitfire' | 'fw190' | 'me262' | 'b17' | 'ju87' | 'mosquito' | 'me163' | 'me323' | 'zeppelin';

export interface Gun {
  /** Muzzle in the body frame (m): x forward, y left, z up. */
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
const breda = { rate: 11.5, damage: 2.6, speed: 760 }; // 12.7 mm
const mg17 = { rate: 18, damage: 1, speed: 850 }; // 7.92 mm, some firing through the propeller

const hispano = { rate: 10, damage: 5, speed: 840 }; // 20 mm
const mg151 = { rate: 11, damage: 2.6, speed: 780 }; // 20 mm, four of them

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
    guns: [[0.6, 1.9, -0.3], [0.6, -1.9, -0.3]].map((at) => ({ at: at as [number, number, number], ...shkas })),
    ammo: 900, turrets: [],
  },
  cr32: {
    id: 'cr32', name: 'Fiat CR.32', nick: 'Chirri', side: 'nat',
    about: 'Strong biplane. Nimble, dives well, two heavy 12.7 mm guns.',
    span: 9.5, length: 7.47, mass: 1865, area: 22.1, power: 447_000, vmax: 92, vne: 160, clMax: 1.35, gMax: 7.5, rollRate: 2.7, hp: 38,
    guns: [[2.2, 0.2, 0.5], [2.2, -0.2, 0.5]].map((at) => ({ at: at as [number, number, number], ...breda })),
    ammo: 350, turrets: [],
  },
  bf109: {
    id: 'bf109', name: 'Messerschmitt Bf 109 B', nick: 'Bf 109', side: 'nat',
    about: 'The most modern fighter of the war. Fast, dives and climbs away; avoid slow turning fights.',
    span: 9.9, length: 8.55, mass: 2150, area: 16.4, power: 520_000, vmax: 119, vne: 190, clMax: 1.35, gMax: 7.5, rollRate: 3.0, hp: 38,
    guns: [[2.0, 0.2, 0.45], [2.0, -0.2, 0.45], [2.9, 0, 0.1]].map((at) => ({ at: at as [number, number, number], ...mg17 })),
    ammo: 700, turrets: [],
  },
  ju52: {
    id: 'ju52', name: 'Junkers Ju 52/3m', nick: 'Ju 52', side: 'nat',
    about: 'Three-engined transport used as a bomber.',
    span: 29.25, length: 18.9, mass: 9500, area: 110.5, power: 1_500_000, vmax: 72, vne: 95, clMax: 1.5, gMax: 2.5, rollRate: 0.5, hp: 150,
    guns: [], ammo: 0,
    turrets: [{ at: [-3.4, 0, 1.6], dir: [-0.8, 0, 0.6], cone: 65 }, { at: [-1.5, 0, -1.5], dir: [-0.7, 0, -0.7], cone: 45 }],
  },
  he111: {
    id: 'he111', name: 'Heinkel He 111 B', nick: 'He 111', side: 'nat',
    about: 'Fast twin-engined bomber of the Condor Legion.',
    span: 22.6, length: 17.5, mass: 9300, area: 87.6, power: 1_400_000, vmax: 98, vne: 135, clMax: 1.4, gMax: 3, rollRate: 0.7, hp: 160,
    guns: [], ammo: 0,
    turrets: [{ at: [-1.5, 0, 1.2], dir: [-0.8, 0, 0.6], cone: 60 }, { at: [-1.8, 0, -1.2], dir: [-0.75, 0, -0.66], cone: 50 }],
  },
  // Later types, only in the arcade mode.
  spitfire: {
    id: 'spitfire', name: 'Supermarine Spitfire IX', nick: 'Spitfire', side: 'rep', about: '',
    span: 11.23, length: 9.47, mass: 3350, area: 22.5, power: 1_250_000, vmax: 150, vne: 200, clMax: 1.4, gMax: 8, rollRate: 3.4, hp: 42,
    guns: [[0.75, 2.15, -0.32], [0.75, -2.15, -0.32]].map((at) => ({ at: at as [number, number, number], ...hispano })),
    ammo: 500, turrets: [],
  },
  fw190: {
    id: 'fw190', name: 'Focke-Wulf Fw 190 A', nick: 'Fw 190', side: 'nat', about: '',
    span: 10.5, length: 8.95, mass: 3900, area: 18.3, power: 1_270_000, vmax: 156, vne: 215, clMax: 1.35, gMax: 8, rollRate: 4.4, hp: 48,
    guns: [[0.9, 0.85, -0.42], [0.9, -0.85, -0.42], [0.5, 2.3, -0.3], [0.5, -2.3, -0.3]].map((at) => ({ at: at as [number, number, number], ...mg151 })),
    ammo: 500, turrets: [],
  },
  me262: {
    id: 'me262', name: 'Messerschmitt Me 262', nick: 'Me 262', side: 'nat', about: '',
    span: 12.6, length: 10.6, mass: 6000, area: 21.7, power: 3_000_000, vmax: 195, vne: 260, clMax: 1.3, gMax: 7.5, rollRate: 3.2, hp: 55,
    guns: [[4.6, 0.2, 0.2], [4.6, -0.2, 0.2]].map((at) => ({ at: at as [number, number, number], rate: 11, damage: 5, speed: 700 })),
    ammo: 300, turrets: [],
  },
  b17: {
    id: 'b17', name: 'Boeing B-17 Flying Fortress', nick: 'B-17', side: 'rep', about: '',
    span: 31.6, length: 22.7, mass: 24000, area: 131.9, power: 3_600_000, vmax: 105, vne: 140, clMax: 1.5, gMax: 2.5, rollRate: 0.5, hp: 330,
    guns: [], ammo: 0,
    turrets: [{ at: [4.3, 0, 1.75], dir: [-0.5, 0, 0.8], cone: 70 }, { at: [-2.4, 0, -1.7], dir: [-0.4, 0, -0.9], cone: 70 }, { at: [-10.6, 0, 0.45], dir: [-1, 0, 0.1], cone: 45 }],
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
    guns: [[4.4, 0.18, -0.45], [4.4, -0.18, -0.45], [4.4, 0.42, -0.4], [4.4, -0.42, -0.4]].map((at) => ({ at: at as [number, number, number], ...hispano })),
    ammo: 500, turrets: [],
  },
  me163: {
    id: 'me163', name: 'Messerschmitt Me 163 Komet', nick: 'Komet', side: 'nat', about: '',
    span: 9.3, length: 5.7, mass: 3500, area: 18.5, power: 6_000_000, vmax: 255, vne: 290, clMax: 1.3, gMax: 8, rollRate: 3.6, hp: 40,
    guns: [[1.3, 1.2, -0.15], [1.3, -1.2, -0.15]].map((at) => ({ at: at as [number, number, number], rate: 11, damage: 5, speed: 700 })),
    ammo: 300, turrets: [],
  },
  // Bosses. Their strength is shared out among the parts that keep them in the air (boss.ts).
  me323: {
    id: 'me323', name: 'Messerschmitt Me 323 Gigant', nick: 'Gigant', side: 'nat', about: '',
    span: 55.2, length: 28.2, mass: 43000, area: 300, power: 5_000_000, vmax: 62, vne: 90, clMax: 1.5, gMax: 2, rollRate: 0.5, hp: 420,
    guns: [], ammo: 0,
    turrets: [
      { at: [8.6, 0, 2.2], dir: [0.6, 0, 0.8], cone: 65 }, { at: [-5.5, 0, 2.1], dir: [-0.6, 0, 0.8], cone: 70 },
      { at: [-1.0, 1.7, 0.2], dir: [-0.35, 0.9, 0], cone: 60 }, { at: [-1.0, -1.7, 0.2], dir: [-0.35, -0.9, 0], cone: 60 },
      { at: [-7.0, 0, -1.5], dir: [-0.6, 0, -0.8], cone: 65 },
    ],
  },
  zeppelin: {
    id: 'zeppelin', name: 'Armoured airship', nick: 'Zeppelin', side: 'nat', about: '',
    span: 34, length: 190, mass: 200000, area: 60, power: 4_000_000, vmax: 30, vne: 60, clMax: 1, gMax: 0.35, rollRate: 0.1, hp: 660,
    guns: [], ammo: 0,
    turrets: [
      { at: [58, 0, 11.6], dir: [0.3, 0, 1], cone: 75 }, { at: [0, 0, 14.4], dir: [0, 0, 1], cone: 75 }, { at: [-50, 0, 10.6], dir: [-0.3, 0, 1], cone: 75 },
      { at: [44, 0, -18.6], dir: [0.5, 0, -0.85], cone: 75 }, { at: [-20, 0, -14.4], dir: [-0.2, 0, -1], cone: 75 },
      { at: [10, 14.2, 0], dir: [0, 1, 0], cone: 70 }, { at: [10, -14.2, 0], dir: [0, -1, 0], cone: 70 },
    ],
    hull: { half: 95, radius: 14 },
  },
};

export const SIDE_NAME: Record<Side, string> = { rep: 'Republican', nat: 'Nationalist' };
export const enemyOf = (s: Side): Side => (s === 'rep' ? 'nat' : 'rep');
