// The sounds of the battle, each made of the layers that a real one has: the crack, the blow, what
// falls afterwards. Several of each, so that no two in a row are the same.
import { add, bend, between, filter, finish, level, loop, make, metal, mix, noise, ring, rnd, shape, tone, uneven, type Wave } from './dsp';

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
/** Bits that land after the blow. */
function debris(seconds: number, rate: number, low: number, high: number): Wave {
  const x = new Float32Array(make(seconds, () => 0).length) as Wave;
  for (let t = 0.12; t < seconds - 0.1; t += -Math.log(1 - rnd()) / (rate * exp(-t * 1.6) + 0.5)) add(x, metal(0.09, 3, low, high, 0.05), t, between(0.15, 1) * exp(-t * 0.9));
  return x;
}
/** `heavy` 0 = an aircraft in the air … 1 = a large bomb on the ground. */
function blast(heavy: number): Wave {
  const long = 2.6 + 1.6 * heavy, k = between(0.88, 1.12), roll = uneven(9), slow = 1 - 0.35 * heavy;
  const crack = shape(filter(noise(0.12), 'high', 900), (t) => exp(-t * 70));
  const body = bend(shape(filter(noise(long), 'low', (t) => k * (130 + (3600 - 1500 * heavy) * exp(-t * 8 * slow)), 0.8), (t) => exp(-t * 3.4 * slow)), 2.6);
  const floor = shape(tone(long, (t) => k * (27 + (78 - 20 * heavy) * exp(-t * 6))), (t) => exp(-t * 2.4 * slow) * min(1, t * 300));
  const rumble = shape(filter(noise(long), 'low', 150 * k, 0.9), (t) => min(1, t / 0.12) * exp(-t * 1.25 * slow) * (0.35 + roll(t)));
  const parts: [Wave, number, number?][] = [[crack, 0.8], [body, 0.9], [floor, 1.05], [rumble, 3.4 + heavy]];
  // An aircraft tears; the ground rains back down.
  if (heavy < 0.5) parts.push([metal(0.9, 9, 260, 2400, 0.5), 0.1, 0.015], [debris(long, 26, 700, 4200), 0.12]);
  else parts.push([filter(debris(long, 60, 300, 1800), 'low', 1700), 0.16, 0.2]);
  return finish(bend(mix(long, ...parts), 1.5), 0.95, 0.5);
}
/** From far off only the low part arrives, and again from the mountains. */
function farBlast(heavy: number): Wave {
  const long = 3.6 + heavy, x = new Float32Array(make(long, () => 0).length) as Wave;
  const one = shape(filter(noise(1.6), 'low', (t) => 90 + 420 * exp(-t * 5), 0.8), (t) => min(1, t / 0.018) * exp(-t * 4.2));
  add(one, tone(1.2, (t) => 34 + 40 * exp(-t * 5)).map((v, i) => v * 0.35 * exp(-i / 9000)) as Wave);
  add(x, one);
  for (let i = 0, t = 0.25; i < 6; i++, t += between(0.18, 0.5)) add(x, filter(one, 'low', 360 - i * 40), t, 0.5 * 0.68 ** i);
  return finish(x, 0.95, 0.8);
}
/** A shell bursting: dry, a cough with a hard edge. */
function flak(): Wave {
  const k = between(0.85, 1.2);
  return finish(bend(mix(1.5,
    [shape(filter(noise(0.1), 'high', 1200), (t) => exp(-t * 95)), 0.8],
    [shape(filter(noise(1.5), 'low', (t) => k * (170 + 2300 * exp(-t * 21)), 1), (t) => exp(-t * 7.5)), 2],
    [shape(tone(0.8, (t) => k * (44 + 120 * exp(-t * 24))), (t) => exp(-t * 7)), 1],
    [shape(filter(noise(1.5), 'low', 210), (t) => min(1, t / 0.1) * exp(-t * 3)), 1.3]), 1.9), 0.95, 0.3);
}
/** A gun on the ground, or the big one of a fort: the shot, and the barrel that rings. */
function cannon(): Wave {
  const k = between(0.93, 1.07);
  return finish(bend(mix(1.8,
    [shape(noise(0.08), (t) => exp(-t * 120)), 1],
    [shape(filter(noise(1.8), 'low', (t) => 160 + 5200 * exp(-t * 26)), (t) => exp(-t * 6)), 1.7],
    [shape(tone(1, (t) => k * (38 + 130 * exp(-t * 20))), (t) => exp(-t * 5)), 1.2],
    [ring(1.2, [[410 * k, 0.8, 1], [655 * k, 0.6, 0.6], [1130 * k, 0.4, 0.4]]), 0.05, 0.01]), 1.8), 0.95, 0.4);
}

// ---------- Metal ----------
/** One's own rounds on the enemy: short, clear, above everything else. */
const hit = (): Wave => {
  const k = between(0.88, 1.15);
  return finish(mix(0.16, [shape(filter(noise(0.05), 'high', 2600), (t) => exp(-t * 140)), 0.9], [ring(0.16, [[1650 * k, 0.09, 1], [2730 * k, 0.07, 0.8], [4380 * k, 0.05, 0.5]]), 0.45], [shape(tone(0.09, () => 230 * k), (t) => exp(-t * 60)), 0.7]), 0.95, 0.02);
};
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
  hit: some(5, hit), struck: some(5, struck), boom: some(5, () => blast(0)), farBoom: some(3, () => farBlast(0)), air: some(1, air),
  flak: some(4, flak), bomb: some(3, () => blast(1)), farBomb: some(2, () => farBlast(1)), cannon: some(3, cannon), whiz: some(5, whiz), whoosh: some(3, whoosh),
  missile: some(2, missile), drop: some(1, drop), splash: some(2, splash), creak: some(3, creak), jam: some(1, jam), click: some(1, click), loaded: some(1, loaded),
  boost: some(2, boost), locked: some(1, locked), squelch: some(1, () => squelch(false)), over: some(1, () => squelch(true)),
  fire: some(1, fire), siren: some(1, siren), rain: some(1, rain), thunder: some(2, () => thunder(true)), farThunder: some(3, () => thunder(false)),
};
