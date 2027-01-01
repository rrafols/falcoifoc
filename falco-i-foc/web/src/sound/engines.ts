// The engines, one explosion after another: each cylinder in its turn, none quite like the rest, through
// its exhaust; the propeller that beats the air; and the whine of the gears. Every kind has two loops:
// as it runs when it is not asked for much, and at full power.
import type { PlaneId } from '../planes/specs';
import { add, bend, between, filter, level, loop, make, noise, R, rnd, shape, tone, uneven, type Wave } from './dsp';

interface Piston {
  cylinders: number;
  /** Turns per minute at full power, blades, and turns of the propeller for each of the engine. */
  rpm: number;
  blades: number;
  gear: number;
  /** How unlike its cylinders are (0..1), what its exhausts ring at (Hz), and how bright it is. */
  lumpy: number;
  pipes: [number, number, number];
  bright: number;
  /** Supercharger: loudness. */
  whine: number;
  prop: number;
}
const PISTONS = {
  /** British and American V12: a deep, even roar with a howl on top. */
  merlin: { cylinders: 12, rpm: 2850, blades: 4, gear: 0.45, lumpy: 0.42, pipes: [165, 410, 980], bright: 3000, whine: 0.05, prop: 0.8 },
  /** German V12, injected: harder, more metal in it. */
  daimler: { cylinders: 12, rpm: 2600, blades: 3, gear: 0.59, lumpy: 0.6, pipes: [140, 520, 1350], bright: 3500, whine: 0.085, prop: 0.7 },
  /** Nine cylinders in a star, in the thirties: one can almost count them. */
  star: { cylinders: 9, rpm: 2050, blades: 2, gear: 1, lumpy: 0.85, pipes: [118, 300, 760], bright: 2300, whine: 0.012, prop: 0.95 },
  /** Fourteen or eighteen: a waterfall. */
  double: { cylinders: 18, rpm: 2600, blades: 4, gear: 0.5, lumpy: 0.5, pipes: [125, 340, 820], bright: 2500, whine: 0.035, prop: 1 },
  /** The V12 of the thirties, open exhausts. */
  early: { cylinders: 12, rpm: 2500, blades: 2, gear: 0.66, lumpy: 0.72, pipes: [150, 450, 1150], bright: 3200, whine: 0.02, prop: 0.85 },
  /** The airships' diesels. */
  diesel: { cylinders: 12, rpm: 1350, blades: 3, gear: 0.5, lumpy: 0.7, pipes: [75, 190, 470], bright: 1300, whine: 0, prop: 1.2 },
} satisfies Record<string, Piston>;
export type Family = keyof typeof PISTONS | 'jet' | 'rocket';

function piston(e: Piston, full: boolean): Wave {
  // Forty cycles of two turns each: long enough not to be heard repeating.
  const cycles = 40, second = e.rpm / 120, seconds = cycles / second, x = make(seconds, () => 0), n = x.length;
  const each = Array.from({ length: e.cylinders }, () => ({ loud: 1 + e.lumpy * between(-0.55, 0.55), late: e.lumpy * between(-0.16, 0.16), dark: between(0.7, 1.35) }));
  const pulse = Math.round(R * 0.009);
  for (let c = 0; c < cycles; c++) {
    for (let i = 0; i < e.cylinders; i++) {
      const { loud, late, dark } = each[i], from = Math.round(((c + (i + late + between(-0.03, 0.03)) / e.cylinders) / cycles) * n), g = loud * between(0.86, 1.14) * (full ? 1 : between(0.6, 1.1));
      for (let k = 0; k < pulse; k++) {
        const t = k / R;
        x[(from + k + n) % n] += g * (Math.exp(-t * 900 * dark) * Math.min(1, t * 6000) * 1.5 - Math.exp(-t * 330) * 0.42 * Math.min(1, t * 2500) + (full ? 0.5 : 0.25) * (rnd() * 2 - 1) * Math.exp(-t * 480));
      }
    }
  }
  const [a, b, c] = e.pipes, y = new Float32Array(n) as Wave;
  add(y, filter(x, 'low', a * 1.5, 1.6, true), 0, 1.1);
  add(y, filter(x, 'band', b, 1.4, true), 0, full ? 1.15 : 0.7);
  add(y, filter(x, 'band', c, 1.8, true), 0, full ? 0.8 : 0.25);
  const roar = bend(level(filter(y, 'low', full ? e.bright : e.bright * 0.42, 0.7, true), 0.42), full ? 1.7 : 1.1);
  // The propeller: whole beats in the loop.
  const beats = Math.round((e.rpm / 60) * e.gear * e.blades * seconds), hiss = filter(noise(seconds), 'band', 700, 0.6, true);
  const prop = make(seconds, (t, i) => {
    const p = (2 * Math.PI * beats * t) / seconds;
    let s = 0;
    for (let k = 1; k <= 7; k++) s += Math.sin(k * p + k * k) / k ** 0.75;
    return 0.42 * s + hiss[i] * (0.5 + 0.5 * Math.sin(p)) ** 3 * 2.4;
  });
  add(roar, filter(prop, 'low', full ? 1500 : 800, 0.7, true), 0, e.prop * 0.36);
  if (e.whine) {
    const turns = Math.round(second * 2 * 27.4 * seconds);
    add(roar, make(seconds, (t) => Math.sin((2 * Math.PI * turns * t) / seconds + 0.4 * Math.sin((2 * Math.PI * 3 * t) / seconds)) + 0.4 * Math.sin((4 * Math.PI * turns * t) / seconds)), 0, e.whine * (full ? 1 : 0.5));
  }
  return level(filter(roar, 'high', 32, 0.7, true), 0.2);
}
function jet(full: boolean): Wave {
  const slow = uneven(3), x = shape(filter(noise(3.4), 'low', full ? 900 : 480, 0.8), (t) => 0.8 + 0.4 * slow(t));
  add(x, filter(noise(3.4), 'band', full ? 2300 : 1500, 1.1), 0, full ? 0.5 : 0.22);
  for (const [f, g] of [[1960, 0.075], [2935, 0.05], [3920, 0.03], [610, 0.06]]) add(x, tone(3.4, (t) => f * (1 + 0.0016 * Math.sin(t * 7 + f))), 0, g * (full ? 1 : 0.7));
  return level(loop(x, 0.4), 0.2);
}
function rocket(full: boolean): Wave {
  const tear = uneven(47), x = bend(shape(filter(noise(3.4), 'low', full ? 1500 : 700, 0.9), (t) => 0.35 + 1.4 * tear(t) ** 2), 2.4);
  add(x, filter(noise(3.4), 'low', 110, 1.1), 0, 2.4);
  return level(loop(x, 0.4), 0.2);
}

/** [when it is not asked for much, at full power]. */
export const ENGINES: Record<Family, (() => Wave)[]> = {
  ...(Object.fromEntries(Object.entries(PISTONS).map(([id, e]) => [id, [() => piston(e, false), () => piston(e, true)]])) as Record<keyof typeof PISTONS, (() => Wave)[]>),
  jet: [() => jet(false), () => jet(true)],
  rocket: [() => rocket(false), () => rocket(true)],
};

/** What each aircraft has: the kind, how many, and how much higher or lower than others of its kind. */
export function engineOf(id: PlaneId): { family: Family; count: number; pitch: number } {
  const of = (family: Family, count = 1, pitch = 1) => ({ family, count, pitch });
  switch (id) {
    case 'i15': return of('star', 1, 1.02);
    case 'i16': return of('star', 1, 1.1);
    case 'cr32': return of('early', 1, 1.04);
    case 'bf109': return of('early', 1, 0.96);
    case 'sb2': return of('early', 2, 0.92);
    case 'spitfire': return of('merlin', 1, 1.03);
    case 'hurricane': return of('merlin', 1, 0.95);
    case 'p51': return of('merlin');
    case 'yak3': return of('merlin', 1, 1.08);
    case 'mosquito': return of('merlin', 2, 0.97);
    case 'p38': return of('merlin', 2, 0.93);
    case 'bf109g': return of('daimler');
    case 'bf110': return of('daimler', 2, 0.95);
    case 'do335': return of('daimler', 2, 1.03);
    case 'ju87': return of('daimler', 1, 0.88);
    case 'he111': return of('daimler', 2, 0.86);
    case 'zero': return of('double', 1, 1.1);
    case 'fw190': return of('double', 1, 1.05);
    case 'f4u': return of('double', 1, 0.98);
    case 'p47': return of('double', 1, 0.94);
    case 'ju52': return of('star', 3, 0.9);
    case 'sm79': case 'sm81': return of('star', 3, 0.94);
    case 'b17': return of('double', 4, 0.86);
    case 'me323': return of('double', 6, 0.82);
    case 'titan': return of('diesel', 6, 1.05);
    case 'zeppelin': case 'hydra': return of('diesel', 4);
    case 'me262': case 'ho229': return of('jet', 2);
    case 'he162': return of('jet', 1, 1.1);
    case 'me163': return of('rocket');
    default: return of('merlin');
  }
}
