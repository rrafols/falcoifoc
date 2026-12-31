// The sounds of the battle, each made of the layers that a real one has: the crack, the blow, what
// falls afterwards. Several of each, so that no two in a row are the same.
import { add, bend, between, filter, finish, level, loop, make, metal, mix, noise, R, ring, rnd, shape, tone, uneven, type Wave } from './dsp';

const { exp, min, sin, PI } = Math;

// ---------- Guns ----------
/** Rifle calibre, heavy machine gun, 20 mm and 30 mm cannon. */
const CALIBRES = [
  { low: 92, drop: 230, thump: 30, crack: 62, bright: 7500, lasts: 0.2, breech: [2300, 3900], clank: 0.2 },
  { low: 68, drop: 190, thump: 21, crack: 42, bright: 5600, lasts: 0.27, breech: [1700, 3100], clank: 0.18 },
  { low: 54, drop: 165, thump: 15, crack: 30, bright: 4400, lasts: 0.36, breech: [1200, 2400], clank: 0.15 },
  { low: 41, drop: 130, thump: 10, crack: 20, bright: 3200, lasts: 0.5, breech: [820, 1700], clank: 0.12 },
];
function round(calibre: number): Wave {
  const c = CALIBRES[calibre], k = between(0.94, 1.06), long = c.lasts;
  const thump = shape(tone(long, (t) => k * (c.low + c.drop * exp(-t * 58))), (t) => exp(-t * c.thump));
  const crack = shape(filter(noise(long), 'low', (t) => 500 + c.bright * exp(-t * c.crack * 1.3)), (t) => exp(-t * c.crack));
  // What makes it sharp: the air itself, for a few thousandths of a second.
  const snap = shape(filter(noise(0.06), 'high', 3400 - 400 * calibre), (t) => exp(-t * (150 - 22 * calibre)));
  const gas = shape(filter(noise(long), 'band', 420 * k, 0.8), (t) => exp(-t * c.thump * 1.2) * min(1, t * 400));
  const breech = shape(ring(long, [[c.breech[0] * k, 0.05, 1], [c.breech[0] * 1.52 * k, 0.035, 0.6], [c.breech[1] * k, 0.03, 0.5]]), (t) => min(1, t * 2000));
  return finish(bend(mix(long, [thump, 1], [crack, 1.25], [snap, 1.5 - 0.2 * calibre], [gas, 0.8], [breech, c.clank * 1.6, 0.02]), 1.8), 0.95, 0.04);
}

// ---------- Explosions ----------
// After measuring recordings of real ones: most of it is between 150 and 400 Hz, all of it dies away
// together, and it is never smooth, as it arrives several times, by different ways. No tone in it.
const BANDS = [20, 60, 150, 400, 1000, 2500, 6000, 14000];
interface Blast {
  seconds: number;
  /** How loud each band is, dB. */
  bands: number[];
  /** How long it takes to lose two thirds, s; the lowest band lasts longer and the highest less. */
  lasts: number;
  /** Seconds until it is at its loudest. */
  rise: number;
  /** Times that it arrives again, within so many seconds, and how loud the first of them. */
  again: number;
  within: number;
  loud: number;
}
function roar({ seconds, bands, lasts, rise, again, within, loud }: Blast): Wave {
  const arrivals = [{ at: 0, g: 1, up: rise }];
  for (let i = 0; i < again; i++) {
    const at = within * between(0.06, 1) ** 1.4;
    arrivals.push({ at, g: loud * between(0.45, 1) * exp(-at / (lasts * 2.2)), up: rise + between(0.002, 0.05) });
  }
  const all = uneven(between(19, 27)), x = new Float32Array(make(seconds, () => 0).length) as Wave;
  bands.forEach((db, i) => {
    const low = BANDS[i], high = BANDS[i + 1], own = uneven(between(24, 42)), dies = lasts * [1.5, 1.25, 1.05, 1, 0.95, 0.8, 0.55][i];
    const band = filter(filter(filter(noise(seconds), 'high', low, 0.8), 'low', high, 0.8), 'low', high, 0.6);
    const loudness = (t: number) => {
      let e = 0;
      for (const a of arrivals) if (t > a.at) e += a.g * min(1, (t - a.at) / a.up) * exp(-(t - a.at - a.up) / dies);
      return e * 10 ** ((all(t) - 0.5) * 0.42 + (own(t) - 0.5) * 0.42);
    };
    // Worked out about two thousand times a second, and straight lines between.
    const STEP = 24;
    for (let n = 0, e0 = loudness(0); n < band.length; n += STEP) {
      const e1 = loudness((n + STEP) / R);
      for (let k = 0; k < STEP && n + k < band.length; k++) band[n + k] *= e0 + ((e1 - e0) * k) / STEP;
      e0 = e1;
    }
    add(x, level(band, 0.1 * 10 ** (db / 20)));
  });
  return level(x, 0.1);
}
/** The blow itself: the air pushed once and sucked back, `long` s in all. */
const push = (long: number): Wave => make(long * 3, (t) => min(1, t * 5000) * (1 - t / (long * 0.4)) * exp(-t / (long * 0.4)));
/** What falls: grit and scraps, each a tick of noise. */
function scraps(seconds: number, from: number, rate: number, low: number, high: number): Wave {
  const x = new Float32Array(make(seconds, () => 0).length) as Wave;
  for (let t = from; t < seconds - 0.1; t += -Math.log(1 - rnd()) / (rate * exp(-(t - from) * 1.7) + 0.3)) {
    const f = low * (high / low) ** rnd(), d = between(70, 260);
    add(x, shape(filter(noise(0.05), 'band', f, 1.6), (s) => exp(-s * d)), t, between(0.1, 1) ** 2 * exp(-(t - from) * 0.8));
  }
  return x;
}
/** Peaks may bend a little, as on a recording; no more than that. */
const master = (x: Wave, k: number, fade: number): Wave => finish(bend(finish(x, 1, 0), k), 0.95, fade);

/** An aircraft: the tanks go up, a second breath of fire after the first, and scraps. */
function planeBlast(): Wave {
  const k = between(0.8, 1.2), second = between(0.07, 0.19);
  return master(mix(2.7,
    [push(0.011 * k), 0.5],
    [roar({ seconds: 2.6, bands: [-9, -4, -2, -8, -13, -18, -24], lasts: 0.27 * k, rise: 0.002, again: 9, within: 0.75, loud: 0.62 }), 1],
    [roar({ seconds: 2.2, bands: [-10, -3, -2, -10, -19, -28, -40], lasts: 0.3 * k, rise: 0.06, again: 4, within: 0.5, loud: 0.5 }), 0.75, second],
    [scraps(2.7, 0.12, 34, 900, 5200), 0.07]), 1.5, 0.7);
}
/** A bomb: larger, lower, and the ground comes down again. */
function groundBlast(): Wave {
  const k = between(0.85, 1.2);
  return master(mix(4.2,
    [push(0.02 * k), 0.6],
    [roar({ seconds: 4, bands: [-5, -2, -3, -8, -14, -20, -27], lasts: 0.46 * k, rise: 0.003, again: 12, within: 1.3, loud: 0.6 }), 1],
    [roar({ seconds: 3.4, bands: [-6, -2, -4, -13, -24, -36, -50], lasts: 0.6, rise: 0.09, again: 5, within: 0.9, loud: 0.5 }), 0.7, 0.05],
    [scraps(4.2, 0.35, 90, 250, 2600), 0.1]), 1.5, 1);
}
/** From far off: no edge, little treble, and the hills give it back. */
const farBlast = (heavy: number): Wave => master(roar({ seconds: 4 + heavy, bands: [-7 + 2 * heavy, -2, -3, -12, -24, -40, -60], lasts: 0.42 + 0.2 * heavy, rise: 0.02, again: 11, within: 2.4, loud: 0.5 }), 1.1, 1.2);
/** A shell bursting: dry, short, all edge and body. */
function flak(): Wave {
  const k = between(0.8, 1.25);
  return master(mix(1.4, [push(0.007 * k), 0.6], [roar({ seconds: 1.3, bands: [-14, -6, -2, -5, -10, -15, -21], lasts: 0.1 * k, rise: 0.0015, again: 6, within: 0.4, loud: 0.4 }), 1]), 1.6, 0.4);
}
/** A gun on the ground, or the big one of a fort. */
function cannon(): Wave {
  const k = between(0.9, 1.1);
  return master(mix(1.8, [push(0.009 * k), 0.9], [roar({ seconds: 1.7, bands: [-9, -4, -2, -6, -10, -14, -20], lasts: 0.15 * k, rise: 0.001, again: 7, within: 0.8, loud: 0.4 }), 1]), 1.7, 0.5);
}

// ---------- Where rounds land ----------
/** Sheet metal, holed: a knock, damped at once by the rest of the aircraft. */
function hit(heavy: boolean): Wave {
  const k = between(0.8, 1.25);
  const knock = shape(filter(noise(0.2), 'band', 640 * k, 1.1), (t) => exp(-t * (heavy ? 42 : 62))), edge = shape(filter(noise(0.05), 'high', 2200), (t) => exp(-t * 210));
  const sheet = ring(0.2, [[330 * k, 0.07, 1], [517 * k, 0.06, 0.8], [871 * k, 0.05, 0.7], [1390 * k, 0.04, 0.5], [2240 * k, 0.03, 0.3]]);
  const parts: [Wave, number, number?][] = [[knock, 2.2], [edge, 1.1], [sheet, 0.2], [scraps(0.2, 0.025, 60, 1500, 5000), 0.25]];
  // A cannon's shell goes off inside.
  if (heavy) parts.push([roar({ seconds: 0.4, bands: [-20, -8, -3, -3, -7, -12, -18], lasts: 0.05, rise: 0.001, again: 3, within: 0.12, loud: 0.4 }), 5, 0.004]);
  return master(mix(heavy ? 0.42 : 0.2, ...parts), 1.4, 0.05);
}
/** Earth: a dull thud, and what it throws up. */
const dirt = (): Wave => {
  const k = between(0.75, 1.3);
  return master(mix(0.45, [shape(filter(noise(0.2), 'low', 420 * k, 0.9), (t) => min(1, t * 900) * exp(-t * 38)), 2.4], [shape(filter(noise(0.08), 'band', 1700 * k, 0.8), (t) => exp(-t * 95)), 0.8], [scraps(0.45, 0.03, 110, 700, 3800), 0.35]), 1.3, 0.1);
};
/** Walls and roofs: a crack, crumbs; now and then the round goes on, humming. */
const stone = (glances: boolean): Wave => {
  const k = between(0.8, 1.25), parts: [Wave, number, number?][] = [[shape(filter(noise(0.06), 'high', 1100 * k), (t) => exp(-t * 130)), 1.5], [shape(filter(noise(0.12), 'band', 780 * k, 1), (t) => exp(-t * 70)), 1.5], [scraps(0.6, 0.02, 120, 1300, 6000), 0.45]];
  if (glances) parts.push([shape(filter(filter(noise(0.6), 'band', (t) => k * (3100 * exp(-t * 1.9) + 60 * sin(t * 190)), 24), 'band', (t) => k * 3100 * exp(-t * 1.9), 10), (t) => min(1, t * 60) * exp(-t * 6)), 7, 0.012]);
  return master(mix(0.65, ...parts), 1.3, 0.12);
};
/** Water: it closes behind the round. */
const drip = (): Wave => {
  const k = between(0.8, 1.3);
  return master(mix(0.4, [shape(filter(noise(0.3), 'band', (t) => k * (620 + 1500 * min(1, t * 9)), 0.8), (t) => min(1, t * 160) * exp(-t * 17)), 1.6], [shape(filter(noise(0.1), 'low', 380), (t) => exp(-t * 60)), 1.5], [scraps(0.4, 0.09, 70, 1800, 6000), 0.3]), 1.2, 0.1);
};

// ---------- Metal ----------
/** Being hit: a hammer on the sheet that one sits in. */
const struck = (): Wave => {
  const k = between(0.85, 1.15), rattle = shape(metal(0.42, 7, 600, 3300, 0.12), (t) => 0.5 + 0.5 * sin(t * 2 * PI * 31));
  return finish(bend(mix(0.45, [shape(noise(0.03), (t) => exp(-t * 190)), 1.1], [shape(tone(0.25, (t) => k * (75 + 110 * exp(-t * 45))), (t) => exp(-t * 18)), 1.3], [metal(0.45, 8, 170 * k, 1500, 0.3), 0.42], [rattle, 0.16, 0.03]), 1.7), 0.95, 0.06);
};
/** A round that has just missed: its own small thunderclap, and it goes. */
const whiz = (): Wave => {
  const k = between(0.8, 1.25);
  return finish(mix(0.3, [shape(filter(noise(0.02), 'high', 1500), (t) => exp(-t * 420)), 1.2], [shape(filter(noise(0.3), 'band', (t) => k * (900 + 3600 * exp(-t * 13)), 5), (t) => min(1, t * 180) * exp(-t * 15)), 1.6]), 0.9, 0.05);
};
/** The frame of the aircraft complains in a tight turn. */
const creak = (): Wave => {
  const x = new Float32Array(make(1.1, () => 0).length) as Wave, bent = uneven(5);
  for (let t = 0.02; t < 0.85; t += 1 / (34 + 46 * bent(t))) add(x, ring(0.12, [[210, 0.07, 1], [390, 0.06, 0.7], [745, 0.04, 0.5], [1240, 0.03, 0.25]]), t, sin((PI * t) / 0.87) * between(0.6, 1));
  return finish(filter(x, 'low', 1500), 0.9, 0.1);
};

// ---------- Air and water ----------
/** Someone goes past at arm's length. */
const whoosh = (): Wave => {
  const k = between(0.85, 1.2);
  return finish(mix(1.3, [shape(filter(noise(1.3), 'band', (t) => k * (260 + 1500 * exp(-(((t - 0.45) / 0.2) ** 2))), 0.9), (t) => exp(-(((t - 0.48) / (t < 0.48 ? 0.17 : 0.26)) ** 2))), 1], [shape(filter(noise(1.3), 'low', 160), (t) => exp(-(((t - 0.55) / 0.2) ** 2))), 1.4]), 0.95, 0.1);
};
const missile = (): Wave => {
  const flutter = uneven(38);
  return finish(bend(mix(2,
    [shape(noise(0.06), (t) => exp(-t * 100)), 0.7],
    [shape(filter(noise(2), 'band', (t) => 500 + 1900 * exp(-t * 2.4), 0.6), (t) => min(1, t / 0.05) * exp(-t * 2.2) * (0.6 + 0.4 * flutter(t))), 2],
    [shape(filter(noise(2), 'low', 240), (t) => min(1, t / 0.04) * exp(-t * 2.8)), 2.2]), 1.4), 0.95, 0.4);
};
/** The hook lets go, and what it held goes down whistling. */
const drop = (): Wave => mix(2.6,
  [metal(0.2, 6, 320, 2200, 0.13), 0.35],
  [shape(tone(0.15, () => 105), (t) => exp(-t * 30)), 0.6],
  [shape(tone(2.5, (t) => 1850 - 420 * t + 14 * sin(t * 40)), (t) => 0.1 * min(1, t / 0.35) * min(1, (2.5 - t) / 0.7)), 1, 0.1],
  [shape(filter(noise(2.5), 'band', (t) => 1850 - 420 * t, 7), (t) => 0.4 * min(1, t / 0.35) * min(1, (2.5 - t) / 0.7)), 1, 0.1]);
const splash = (): Wave => {
  const x = mix(3.2,
    [shape(filter(noise(3.2), 'low', (t) => 300 + 3800 * exp(-t * 3.2)), (t) => min(1, t / 0.02) * exp(-t * 3)), 1.5],
    [shape(tone(0.6, (t) => 45 + 70 * exp(-t * 13)), (t) => exp(-t * 7)), 1],
    // The column comes down.
    [shape(filter(noise(3.2), 'high', 1700), (t) => 0.42 * exp(-(((t - 1.15) / 0.55) ** 2))), 1]);
  for (let i = 0; i < 46; i++) {
    const f = between(420, 1700);
    add(x, shape(tone(0.05, (t) => f * (1 + t * 9)), (t) => sin((PI * t) / 0.05)), between(0.5, 2.7), between(0.02, 0.1));
  }
  return finish(x, 0.95, 0.4);
};
/** `near`: the air tears before the roll. */
function thunder(near: boolean): Wave {
  const long = near ? 6 : 7.5, roll = uneven(3.1), fine = uneven(13), x = shape(filter(noise(long), 'low', (t) => (near ? 1300 : 330) * exp(-t * 0.9) + 95, 0.8), (t) => min(1, t / (near ? 0.01 : 0.7)) * exp(-t * (near ? 0.75 : 0.5)) * (0.12 + roll(t) ** 2 * (0.6 + 0.6 * fine(t))));
  add(x, shape(filter(noise(long), 'low', 75, 1.2), (t) => min(1, t / 0.4) * exp(-t * 0.55) * roll(t + 9)), 0, 1.6);
  if (near) for (let i = 0, t = 0; i < 26; i++, t += -Math.log(1 - rnd()) * 0.022) add(x, shape(filter(noise(0.14), 'high', 500), (s) => exp(-s * between(45, 60))), t, 0.85 * exp(-t * 2.4) * between(0.3, 1));
  return finish(bend(x, 1.4), 0.95, 1.2);
}

// ---------- In the cockpit ----------
const jam = (): Wave => mix(1.3, [metal(0.25, 7, 500, 2800, 0.16), 0.32], [shape(tone(0.12, () => 140), (t) => exp(-t * 34)), 0.5], [shape(filter(noise(1.2), 'high', 2600), (t) => min(1, t / 0.05) * exp(-t * 3.4)), 0.2, 0.09]);
const click = (): Wave => finish(mix(0.07, [ring(0.07, [[980, 0.03, 1], [2150, 0.02, 0.6]]), 1], [shape(noise(0.01), (t) => exp(-t * 500)), 0.4]), 0.6, 0.01);
const loaded = (): Wave => finish(mix(0.5, [metal(0.15, 6, 420, 2600, 0.1), 0.7], [metal(0.2, 7, 300, 2100, 0.14), 1, 0.17], [shape(tone(0.12, () => 120), (t) => exp(-t * 32)), 1, 0.17]), 0.8, 0.05);
const boost = (): Wave => {
  const f = uneven(30);
  return finish(mix(1.5, [shape(filter(noise(1.5), 'low', (t) => 260 + 2100 * min(1, t / 0.12) * exp(-t * 2.2), 1.1), (t) => min(1, t / 0.09) * exp(-t * 2.7) * (0.65 + 0.35 * f(t))), 1.5], [shape(tone(0.8, (t) => 52 + 40 * t), (t) => min(1, t / 0.04) * exp(-t * 4)), 0.8]), 0.95, 0.4);
};
const locked = (): Wave => make(0.17, (t) => (t % 0.09 < 0.055 ? 0.5 * sin(2 * PI * 1480 * t) * min(1, (t % 0.09) * 400, (0.055 - (t % 0.09)) * 400) : 0));
function squelch(end: boolean): Wave {
  const x = shape(filter(filter(noise(end ? 0.2 : 0.24), 'high', 900), 'low', 3300), (t) => (end ? min(1, t * 200) * exp(-t * 16) : min(1, t * 400) * exp(-t * 11)) * (0.75 + 0.25 * Math.sign(sin(t * 740))));
  return finish(add(x, ring(0.05, [[1250, 0.03, 1], [2400, 0.02, 0.5]]), end ? 0.12 : 0, 0.8), 0.5, 0.02);
}

// ---------- What goes on and on ----------
const rain = (): Wave => {
  const x = level(filter(filter(noise(3.4), 'high', 1100), 'low', 7000), 0.09);
  for (let i = 0; i < 520; i++) add(x, ring(0.03, [[between(500, 3000), 0.012, 1]]), between(0, 3.35), between(0.05, 0.42) ** 1.4);
  return level(loop(x, 0.4), 0.14);
};
const fire = (): Wave => {
  const f = uneven(6), x = shape(filter(noise(3.4), 'low', 420), (t) => 0.3 + f(t));
  for (let i = 0; i < 150; i++) add(x, shape(filter(noise(0.02), 'high', 1200), (t) => exp(-t * 260)), between(0, 3.3), between(0.2, 1.3));
  return level(loop(x, 0.4), 0.14);
};
/** Air: as much in every octave, and never quite steady. */
const air = (): Wave => {
  const a = uneven(1.7), x = noise(6.5);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < x.length; i++) {
    b0 = 0.99765 * b0 + x[i] * 0.099;
    b1 = 0.963 * b1 + x[i] * 0.2965;
    b2 = 0.57 * b2 + x[i] * 1.0527;
    x[i] = b0 + b1 + b2 + x[i] * 0.1848;
  }
  return level(loop(shape(x, (t) => 0.75 + 0.5 * a(t)), 0.5), 0.2);
};
/** The siren on the leg of a Stuka: a fan that chops the air, 8 times each turn. */
const siren = (): Wave => {
  const x = make(2, (t) => {
    const p = 2 * PI * 420 * t + 0.8 * sin(2 * PI * 6 * t);
    return sin(p) + 0.62 * sin(2 * p) + 0.45 * sin(3 * p) + 0.3 * sin(4 * p) + 0.18 * sin(5 * p) + 0.5 * sin(p * 1.5) + 0.22 * sin(p * 2.5);
  });
  return level(shape(x, (t) => 0.85 + 0.15 * sin(2 * PI * 17 * t)), 0.2);
};

const some = (n: number, f: (i: number) => Wave): (() => Wave)[] => Array.from({ length: n }, (_, i) => () => f(i));
/** By name, the ways it sounds. In the order in which they are needed. */
export const EFFECTS: Record<string, (() => Wave)[]> = {
  round0: some(5, () => round(0)), round1: some(5, () => round(1)), round2: some(5, () => round(2)), round3: some(4, () => round(3)),
  hit: some(6, () => hit(false)), heavyHit: some(5, () => hit(true)), struck: some(5, struck), boom: some(6, planeBlast), farBoom: some(4, () => farBlast(0)), air: some(1, air),
  flak: some(4, flak), bomb: some(4, groundBlast), farBomb: some(2, () => farBlast(1)), cannon: some(3, cannon), whiz: some(5, whiz), whoosh: some(3, whoosh),
  dirt: some(5, dirt), stone: some(6, (i) => stone(i > 3)), drip: some(4, drip),
  missile: some(2, missile), drop: some(1, drop), splash: some(2, splash), creak: some(3, creak), jam: some(1, jam), click: some(1, click), loaded: some(1, loaded),
  boost: some(2, boost), locked: some(1, locked), squelch: some(1, () => squelch(false)), over: some(1, () => squelch(true)),
  fire: some(1, fire), siren: some(1, siren), rain: some(1, rain), thunder: some(2, () => thunder(true)), farThunder: some(3, () => thunder(false)),
};
