// Sound: what is heard, from where and how loud. The sounds themselves are made in sound/ when the
// page opens: engines, guns, explosions, weather. No samples to download.
//
//   engines, guns, effects, air ─→ veil (slow motion, clouds) ─┐
//   cockpit: hits, clicks, radio ──────────────────────────────┼─→ volume ─→ glue ─→ limiter
//   music ─────────────────────────────────────────────────────┘
import * as THREE from 'three';
import { touch } from './device';
import { Music } from './music';
import type { Controls, Plane } from './plane';
import type { PlaneId } from './planes/specs';
import { Bank } from './sound/bank';
import { engineOf } from './sound/engines';
import type { Bullet } from './tracers';

export type Sound = 'boom' | 'flak' | 'hit' | 'struck' | 'bomb' | 'cannon' | 'missile' | 'drop' | 'splash' | 'dirt' | 'stone' | 'drip';

/** What is heard of an aircraft: the aircraft itself, or whoever plays it in a replay. */
export type Heard = Pick<Plane, 'spec' | 'side' | 'pos' | 'vel' | 'speed' | 'alive' | 'state' | 'ammo' | 'load' | 'damage'> extends infer P ? { -readonly [K in keyof P]: P[K] } & { controls: Pick<Controls, 'throttle' | 'fire'>; arcade: { boosting: boolean; jammed: boolean } | null } : never;

/** What the ear needs to know, every frame. */
export interface Scene {
  camera: THREE.Camera;
  /** False in the menus and in the pause: nothing of the battle is heard. */
  running: boolean;
  me: Heard | null;
  /** How fast the ears move, without an aircraft of their own; none = they are still. */
  ear?: THREE.Vector3;
  /** The player's engine, 0..1; 0 = none (a gunner on the ground, or shot down). */
  power: number;
  firing: boolean;
  cockpit: boolean;
  planes: readonly Heard[];
  /** Dive bombers with the siren on. */
  divers: readonly Heard[];
  bullets: readonly Bullet[];
  /** 1 = as it is; less = slow motion. */
  slow: number;
  /** In a film slow motion doesn't close the world so much: the blow is what it is about. */
  film?: boolean;
  /** Inside a cloud, 0..1. */
  veiled: number;
  /** Someone speaks on the radio. */
  talking: boolean;
  /** The player's side: friends in formation are not to drown everything. */
  friend: (p: Heard) => boolean;
}

/** How loud one's own guns are, and how many engines of others are heard at once. */
const GUNS = 0.8, NEAR = touch ? 3 : 5;
const SOUND = 340; // m/s
const { min, max, abs } = Math;
const clamp = (x: number, a: number, b: number): number => min(b, max(a, x));
const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), still = new THREE.Vector3();

/** By what they fire: 0 rifle calibre, 1 heavy machine guns, 2 20 mm, 3 30 mm. */
function calibre(p: Heard | null): number {
  const g = p?.spec.guns.reduce((a, b) => (b.damage > a.damage ? b : a), p.spec.guns[0]);
  if (!g) return 2;
  return g.damage >= 9 || (g.damage >= 5 && g.speed <= 720) ? 3 : g.damage >= 4 || (g.damage > 2 && g.speed === 780) ? 2 : g.damage > 1.2 ? 1 : 0;
}

/** Two loops of the same engine, at ease and at full power, and where they are heard. */
class Engine {
  readonly out: GainNode;
  private dull: BiquadFilterNode;
  private pan: StereoPannerNode;
  private mix: GainNode[];
  private playing: AudioBufferSourceNode[] = [];
  private id: PlaneId | null = null;
  private pitch = 1;
  /** Whose it is. */
  of: Heard | null = null;
  /** The last time that it went past. */
  passed = -9;

  constructor(private c: BaseAudioContext, private bank: Bank, to: AudioNode, private own: boolean, private now: () => number) {
    this.out = c.createGain();
    this.out.gain.value = 0;
    this.dull = c.createBiquadFilter();
    this.dull.type = 'lowpass';
    this.dull.Q.value = 0;
    this.pan = c.createStereoPanner();
    this.mix = [c.createGain(), c.createGain()];
    for (const m of this.mix) m.connect(this.dull);
    this.dull.connect(this.pan).connect(this.out).connect(to);
  }
  /** Another aircraft: its engines, two of them if it has more than one, never quite in step. */
  take(id: PlaneId): void {
    if (id === this.id) return;
    const { family, count, pitch } = engineOf(id), loops = this.bank.engine(family);
    if (!loops) return;
    this.quiet();
    this.id = id;
    this.pitch = pitch;
    const t = this.now();
    for (let e = 0; e < (count > 1 ? 2 : 1); e++) {
      loops.forEach((buffer, i) => {
        const s = this.c.createBufferSource();
        s.buffer = buffer;
        s.loop = true;
        s.detune.value = e * 14;
        s.connect(this.mix[i]);
        s.start(t, Math.random() * buffer.duration);
        this.playing.push(s);
      });
    }
  }
  quiet(): void {
    for (const s of this.playing) s.stop(this.now());
    this.playing.length = 0;
    this.id = null;
  }
  /** `turns` 0..1.3 of full, `effort` 0..1, `clear` Hz that get here, `doppler` × pitch. */
  run(turns: number, effort: number, loud: number, clear: number, pan = 0, doppler = 1, soon = 0.08): void {
    const t = this.now(), k = clamp(effort, 0, 1);
    for (const s of this.playing) s.playbackRate.setTargetAtTime(this.pitch * turns * doppler, t, soon);
    this.mix[0].gain.setTargetAtTime(Math.cos((k * Math.PI) / 2) * 0.85, t, 0.1);
    this.mix[1].gain.setTargetAtTime(Math.sin((k * Math.PI) / 2), t, 0.1);
    this.dull.frequency.setTargetAtTime(clamp(clear, 60, 18000), t, 0.08);
    this.pan.pan.setTargetAtTime(pan, t, 0.06);
    this.out.gain.setTargetAtTime(loud * (this.playing.length > 2 ? 0.75 : 1), t, this.own ? 0.1 : 0.12);
  }
}
interface Loop {
  gain: GainNode;
  filter: BiquadFilterNode;
  source: AudioBufferSourceNode;
}

export class Audio {
  private ctx: BaseAudioContext | null = null;
  /** The time when what is asked for now will sound. */
  private now = (): number => this.ctx!.currentTime;
  private master!: GainNode;
  /** Buses. */
  private world!: BiquadFilterNode;
  private engines!: GainNode;
  private guns!: GainNode;
  private effects!: GainNode;
  private inside!: GainNode;
  /** Outdoors: what comes back from the ground and the hills. */
  private echo!: GainNode;
  music: Music | null = null;

  private mine!: Engine;
  private theirs: Engine[] = [];
  private loops: Partial<Record<'wind' | 'rush' | 'rain' | 'fire' | 'siren' | 'gust', Loop>> = {};
  /** When the next round goes off, by who fires. */
  private nextRound = 0;
  private rounds = new WeakMap<object, number>();
  private heard = new WeakSet<Bullet>();
  /** Of the player's guns: what their rounds do where they land. */
  private size = 1;
  private hitAgo = 0;
  private landed = 0;
  private struckAgo = 0;
  private whizAgo = 0;
  private creakAgo = 0;
  private booms: number[] = [];
  private time = 0;
  /** Rain and wind of the weather, 0..1. */
  private sky = { rain: 0, wind: 0 };
  private was = { boost: false, jammed: false, dry: false, target: false, load: 1 };
  private _volume = 0.6;
  private _musicVolume = 0.5;

  constructor(private bank = new Bank()) {}

  /** The sound of a film of so many seconds, worked out at once: `frame` says what is heard in each picture. */
  async film(seconds: number, fps: number, frame: (audio: Audio, i: number) => void): Promise<AudioBuffer> {
    await this.bank.ready;
    const c = new OfflineAudioContext(2, Math.ceil(seconds * 48000), 48000), mix = new Audio(this.bank);
    let i = 0;
    mix.now = () => i / fps;
    mix._volume = 0.75;
    mix._musicVolume = 0.42;
    mix.open(c);
    for (; i < Math.round(seconds * fps); i++) frame(mix, i);
    return c.startRendering();
  }

  /** Browsers allow sound only after a click. */
  start(): void {
    if (this.ctx) void (this.ctx as AudioContext).resume();
    else this.open(new AudioContext());
  }
  private open(c: BaseAudioContext): void {
    this.ctx = c;
    this.master = c.createGain();
    this.master.gain.value = this._volume;
    // Holds it together, and then nothing goes over the top.
    const glue = c.createDynamicsCompressor(), limit = c.createDynamicsCompressor();
    glue.threshold.value = -16;
    glue.knee.value = 14;
    glue.ratio.value = 2.6;
    glue.attack.value = 0.012;
    glue.release.value = 0.22;
    limit.threshold.value = -4;
    limit.knee.value = 3;
    limit.ratio.value = 20;
    limit.attack.value = 0.001;
    limit.release.value = 0.09;
    this.master.connect(glue).connect(limit).connect(c.destination);
    this.music = new Music(c, this.master, this.bank, () => this.now());
    this.music.volume = this._musicVolume;

    const bus = (to: AudioNode, gain = 1) => {
      const g = c.createGain();
      g.gain.value = gain;
      g.connect(to);
      return g;
    };
    this.world = c.createBiquadFilter();
    this.world.type = 'lowpass';
    this.world.Q.value = 0;
    this.world.frequency.value = 20000;
    this.world.connect(this.master);
    this.engines = bus(this.world);
    this.guns = bus(this.world, GUNS);
    this.effects = bus(this.world);
    this.inside = bus(this.master);
    const land = c.createConvolver();
    land.buffer = outdoors(c);
    land.connect(this.world);
    this.echo = bus(land);

    this.mine = new Engine(c, this.bank, this.engines, true, () => this.now());
    this.theirs = Array.from({ length: NEAR }, () => new Engine(c, this.bank, this.engines, false, () => this.now()));
  }

  set volume(x: number) {
    this._volume = x;
    if (this.ctx) this.master.gain.value = x;
  }
  set musicVolume(x: number) {
    this._musicVolume = x;
    if (this.music) this.music.volume = x;
  }
  get running(): boolean {
    return this.ctx?.state === 'running' || this.ctx instanceof OfflineAudioContext;
  }

  /** Rain on the canopy and wind, 0..1 each. */
  weather(rain: number, wind: number): void {
    this.sky.rain = rain;
    this.sky.wind = wind;
  }
  thunder(distance: number, delay: number): void {
    if (!this.running) return;
    const near = 1 / (1 + distance / 1400);
    this.one(distance < 1100 ? 'thunder' : 'farThunder', { loud: 1.5 * near, delay, clear: 700 + 14000 * near ** 2, pan: (Math.random() - 0.5) * 0.9, to: this.effects });
    if (distance < 1100) this.duck(0.5, 1.2);
  }
  /** The click and hiss of a radio before (or after) someone speaks. */
  squelch(end = false): void {
    this.one(end ? 'over' : 'squelch', { loud: 0.3 });
  }
  /** Something has been chosen in a menu. */
  click(): void {
    this.one('click', { loud: 0.22 });
  }
  /** An upgrade has been chosen. */
  chime(): void {
    if (!this.running || !this.bank.complete) return;
    [62, 66, 69, 74, 78].forEach((n, i) => {
      const { buffer, speed } = this.bank.note('harp', n + 12);
      this.sound(buffer, { loud: 0.5, speed, delay: i * 0.065, pan: (i - 2) * 0.2, to: this.inside, echo: 0.3 });
    });
  }

  private one(name: string, how: How): void {
    if (!this.running) return;
    const b = this.bank.one(name);
    if (b) this.sound(b, how);
  }
  private sound(buffer: AudioBuffer, { loud, delay = 0, pan = 0, speed = 1, clear, echo = 0, to = this.inside, at }: How): void {
    const c = this.ctx!, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner();
    s.buffer = buffer;
    s.playbackRate.value = speed;
    g.gain.value = loud;
    p.pan.value = clamp(pan, -1, 1);
    if (clear && clear < 16000) {
      const f = c.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = 0;
      f.frequency.value = clear;
      s.connect(f).connect(g);
    } else s.connect(g);
    g.connect(p).connect(to);
    if (echo) {
      const e = c.createGain();
      e.gain.value = echo;
      p.connect(e).connect(this.echo);
    }
    s.start((at ?? this.now()) + delay);
  }
  /** The rest steps back for something big: to `to` of its loudness. */
  private duck(to: number, seconds: number): void {
    const t = this.now(), g = this.engines.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(to, t, 0.015);
    g.setTargetAtTime(1, t + seconds * 0.25, seconds * 0.35);
    this.music?.yield(0.35 + 0.65 * to, seconds);
  }
  /** Where it is from the ears, -1..1. */
  private side(at: THREE.Vector3, camera: THREE.Camera): number {
    v.copy(at).sub(camera.position);
    const d = max(1, v.length());
    return clamp((v.applyQuaternion(q.copy(camera.quaternion).invert()).x / d) * 0.9, -0.85, 0.85);
  }

  /** `camera` hears `at`: distance dulls and delays, position pans. */
  play(kind: Sound, at: THREE.Vector3, camera: THREE.Camera): void {
    if (!this.running) return;
    if (kind === 'hit') {
      if (this.hitAgo < 0.05) return;
      this.hitAgo = 0;
      return this.one(this.size > 1 ? 'heavyHit' : 'hit', { loud: this.size > 1 ? 0.55 : 0.5, pan: this.side(at, camera) * 0.6, speed: 0.92 + Math.random() * 0.16, echo: 0.06 });
    }
    if (kind === 'struck') {
      if (this.struckAgo < 0.045) return;
      this.struckAgo = 0;
      this.duck(0.7, 0.35);
      return this.one('struck', { loud: 0.72, pan: (Math.random() - 0.5) * 0.9, echo: 0.1 });
    }
    const d = at.distanceTo(camera.position);
    if (kind === 'dirt' || kind === 'stone' || kind === 'drip') {
      if (d > 800 || this.landed < 0.045) return;
      this.landed = 0;
      return this.one(kind, { loud: 0.95 / (1 + d / 130), pan: this.side(at, camera), delay: d / SOUND, clear: 19000 / (1 + (d / 420) ** 1.3), speed: 0.88 + Math.random() * 0.24, to: this.effects, echo: 0.12 });
    }
    if (kind === 'boom' || kind === 'flak') {
      // In huge fights only the closest explosions: dozens at once are just noise, and work.
      const now = this.now();
      this.booms = this.booms.filter((b) => now - b < 0.6);
      if (d > 3500 || (this.booms.length >= 5 && d > 350) || this.booms.length >= 12) return;
      this.booms.push(now);
    }
    const pan = this.side(at, camera), delay = min(2.5, d / SOUND), near = 1 / (1 + d / 220), clear = 19000 / (1 + (d / 420) ** 1.3), speed = 0.92 + Math.random() * 0.16;
    const how = { pan, delay, clear, speed, to: this.effects, echo: 0.22 };
    if (kind === 'missile' || kind === 'drop') return this.one(kind, { ...how, loud: (kind === 'drop' ? 0.8 : 0.75) * near });
    if (kind === 'splash') return this.one('splash', { ...how, loud: 1.1 * near });
    const heavy = kind === 'bomb', loud = { boom: 1.15, bomb: 1.6, flak: 0.75, cannon: 1 }[kind];
    if (heavy || kind === 'boom') {
      // Near ones hit; from far off they roll. In between, some of each.
      const far = THREE.MathUtils.smoothstep(d, 350, 1500);
      if (far < 1) this.one(kind, { ...how, loud: loud * near * Math.sqrt(1 - far) });
      // Near ones fill both ears with what comes back, each its own.
      if (d < 700) for (const ear of [-0.85, 0.85]) this.one(heavy ? 'farBomb' : 'farBoom', { ...how, pan: ear, delay: delay + 0.03 + Math.random() * 0.05, speed: speed * (0.95 + Math.random() * 0.1), clear: 6000, loud: loud * near * 0.32 });
      if (far > 0) this.one(heavy ? 'farBomb' : 'farBoom', { ...how, clear: 9000, loud: loud * Math.sqrt(far) * (0.05 + 1.5 * near) });
      if (d < 420) this.duck(1 - 0.6 * near, heavy ? 1.3 : 0.8);
    } else this.one(kind, { ...how, loud: loud * near });
  }

  // ---------- What goes on and on ----------
  private loop(name: keyof typeof this.loops, from: string, type: BiquadFilterType, speed = 1, pan = 0): Loop | null {
    const had = this.loops[name];
    if (had) return had;
    const buffer = this.bank.one(from);
    if (!buffer) return null;
    const c = this.ctx!, source = c.createBufferSource(), filter = c.createBiquadFilter(), gain = c.createGain(), p = c.createStereoPanner();
    source.buffer = buffer;
    source.loop = true;
    source.playbackRate.value = speed;
    filter.type = type;
    filter.Q.value = type === 'bandpass' ? 0.5 : 0;
    gain.gain.value = 0;
    p.pan.value = pan;
    source.connect(filter).connect(gain).connect(p).connect(this.world);
    source.start(this.now(), Math.random() * buffer.duration);
    return (this.loops[name] = { gain, filter, source });
  }

  /** Every frame. */
  update(dt: number, s: Scene): void {
    this.hitAgo += dt;
    this.landed += dt;
    this.struckAgo += dt;
    this.whizAgo += dt;
    this.creakAgo += dt;
    this.time += dt;
    if (!this.ctx) return;
    const t = this.now(), { me } = s, a = me?.arcade, flying = s.running && s.power > 0, speed = me?.speed ?? 0, fast = speed / (me?.spec.vmax ?? 150);
    const set = (l: Loop | null, loud: number, f: number, soon = 0.2) => {
      if (!l) return;
      l.gain.gain.setTargetAtTime(loud, t, soon);
      l.filter.frequency.setTargetAtTime(f, t, soon);
    };
    // Slow motion and clouds close the world; in slow motion it also goes down.
    const open = s.slow < 1 ? (s.film ? 0.72 : 0.18) : 1 - 0.5 * s.veiled;
    this.world.frequency.setTargetAtTime(400 * 50 ** open, t, s.slow < 1 ? 0.08 : 0.25);
    this.music?.clear(s.slow < 1 ? (s.film ? 0.85 : 0.35) : 1 - 0.3 * s.veiled);
    const down = s.slow < 1 ? (s.film ? 0.7 : 0.55) : 1;

    // One's own engine: turns with the power and the speed, works harder in a climb and in a tight turn.
    const load = me && flying ? me.load : 1, hurt = me && flying ? clamp((me.damage - 0.45) / 0.5, 0, 1) : 0, boost = !!a?.boosting && flying;
    if (me && flying) this.mine.take(me.spec.id);
    // A sick engine misses: it falls for an instant, and catches again.
    const sick = hurt > 0 && Math.sin(this.time * 23) + Math.sin(this.time * 9.1) + Math.sin(this.time * 3.7) > 2.6 - 1.7 * hurt;
    const turns = (0.66 + 0.24 * s.power + 0.13 * clamp(fast, 0, 1.4) + (boost ? 0.07 : 0) - 0.006 * max(0, load - 2)) * (sick ? 0.86 : 1) * down;
    const effort = (0.25 + 0.6 * s.power + (boost ? 0.4 : 0) + 0.04 * max(0, load - 1)) * (sick ? 0.4 : 1);
    const loud = flying ? (0.24 + 0.19 * s.power + (boost ? 0.09 : 0)) * (s.cockpit ? 0.85 : 1) * (sick ? 0.5 : 1) * (s.firing ? 0.72 : 1) * (s.talking ? 0.8 : 1) : 0;
    this.mine.run(turns, effort, loud, s.cockpit ? 1500 + 900 * s.power : 3400 + 6000 * s.power, 0, 1, sick ? 0.02 : 0.09);

    // The air over the wings: a rush that grows with the square of the speed, and howls in a dive.
    const wind = flying ? min(1.2, (speed / 165) ** 2) : 0, tight = clamp((load - 3) / 5, 0, 1);
    set(this.loop('wind', 'air', 'lowpass', 1, -0.35), 0.34 * wind + (s.running ? 0.04 + 0.12 * this.sky.wind : 0), 260 + 900 * wind + 500 * tight);
    set(this.loop('rush', 'air', 'bandpass', 1.31, 0.4), 0.42 * wind * (0.45 + 0.8 * tight + max(0, fast - 1)), 900 + speed * 11 + 900 * tight, 0.12);
    set(this.loop('rain', 'rain', 'highpass'), this.sky.rain * (flying ? 0.75 : 0.4), 300, 0.5);
    set(this.loop('gust', 'air', 'bandpass', 0.6, 0.1), this.sky.wind * 0.35 * (0.6 + 0.4 * Math.sin(this.time * 0.9) * Math.sin(this.time * 0.37)), 240 + 120 * Math.sin(this.time * 0.6), 0.5);
    set(this.loop('fire', 'fire', 'lowpass'), flying ? 0.8 * clamp((me!.damage - 0.65) * 3, 0, 1) : 0, 5000, 0.4);

    if (flying && me) this.cockpit(me, load, boost);
    if (me) this.size = calibre(me);
    if (s.firing) this.nextRound = this.fire(this.nextRound, me?.spec.guns[0]?.rate ?? 10, calibre(me), 1, 0, 0, me?.spec.guns.length ?? 2);
    else if (this.nextRound > t - 0.1 && this.nextRound) {
      // The last one goes on over the land.
      this.one('farBoom', { loud: 0.1, clear: 2500, to: this.effects });
      this.nextRound = 0;
    }
    this.others(s, down);
    if (s.running && me?.alive) this.misses(s, me);
  }
  /** Small things that happen in one's own aircraft. */
  private cockpit(me: Heard, load: number, boost: boolean): void {
    const { was } = this, a = me.arcade, dry = me.ammo <= 0 && me.spec.guns.length > 0, jammed = !!a?.jammed;
    if (boost && !was.boost) this.one('boost', { loud: 0.5, echo: 0.1, to: this.effects });
    if (jammed && !was.jammed) this.one('jam', { loud: 0.6 });
    if (!jammed && was.jammed) this.one('loaded', { loud: 0.45 });
    if (dry && !was.dry) this.one('click', { loud: 0.7 });
    if (!dry && was.dry) this.one('loaded', { loud: 0.7 });
    if (load > 5.5 && this.creakAgo > 1.6 && load > was.load) {
      this.creakAgo = -Math.random() * 1.5;
      this.one('creak', { loud: 0.09 + 0.05 * min(3, load - 5.5), pan: (Math.random() - 0.5) * 0.8, speed: 0.85 + Math.random() * 0.3, to: this.effects });
    }
    Object.assign(was, { boost, jammed, dry, load });
  }
  /** The missiles have a target. */
  lock(on: boolean): void {
    if (on && !this.was.target) this.one('locked', { loud: 0.16 });
    this.was.target = on;
  }

  /** The nearest aircraft: engines that rise as they come and fall as they go, guns, and sirens. */
  private others(s: Scene, down: number): void {
    const { camera, me } = s, t = this.now(), ear = me?.alive ? me.vel : (s.ear ?? still);
    const near = s.running ? s.planes.filter((p) => p !== me && p.state !== 'gone').map((p) => ({ p, d: p.pos.distanceTo(camera.position) * (s.friend(p) ? 1.6 : 1) })).filter(({ d, p }) => d < (p.spec.hull ? 2500 : 1300)).sort((x, y) => x.d - y.d) : [];
    const chosen = near.slice(0, NEAR).map(({ p }) => p);
    for (const e of this.theirs) if (e.of && !chosen.includes(e.of)) {
      e.of = null;
      e.out.gain.setTargetAtTime(0, t, 0.1);
    }
    for (const p of chosen) {
      let e = this.theirs.find((x) => x.of === p);
      if (!e) {
        e = this.theirs.find((x) => !x.of)!;
        e.of = p;
        e.passed = -9;
        e.take(p.spec.id);
      }
      const d = max(4, p.pos.distanceTo(camera.position)), to = w.copy(p.pos).sub(camera.position).divideScalar(d);
      // Both move: towards each other the sound is squeezed, away from each other stretched.
      const doppler = clamp((SOUND + ear.dot(to)) / (SOUND + clamp(p.vel.dot(to), -230, 230)), 0.5, 2.1), falling = p.state === 'falling';
      const mass = clamp((p.spec.power / 1.1e6) ** 0.3, 0.75, 1.5) * (s.friend(p) ? 0.5 : 1);
      const effort = falling ? 0.9 : 0.3 + 0.6 * p.controls.throttle;
      e.run((falling ? 1.12 : 0.74 + 0.24 * p.controls.throttle) * down, effort, (0.85 * mass) / (1 + (d / 70) ** 1.35), 15000 / (1 + (d / 260) ** 1.2), this.side(p.pos, camera), doppler, 0.05);
      if (d < 48 && this.time - e.passed > 2.5 && w.copy(p.vel).sub(ear).lengthSq() > 75 ** 2) {
        e.passed = this.time;
        this.one('whoosh', { loud: 0.95 * (1 - d / 75), pan: this.side(p.pos, camera), speed: (0.9 + Math.random() * 0.25) * down, to: this.effects });
      }
    }
    // The guns of the three nearest that fire: from their side, later and duller the farther they are.
    let guns = 0;
    for (const { p } of near) {
      if (guns >= 3) break;
      if (!p.alive || !p.controls.fire || p.ammo <= 0 || !p.spec.guns.length) continue;
      const d = p.pos.distanceTo(camera.position);
      if (d > 900) continue;
      guns++;
      this.rounds.set(p, this.fire(this.rounds.get(p) ?? 0, p.spec.guns[0].rate, calibre(p), min(0.7, 1.5 / (1 + d / 130)), this.side(p.pos, camera) * 0.95, d, 1));
    }
    // The siren of the nearest dive bomber.
    let d = Infinity, diver: Heard | null = null;
    if (s.running) for (const p of s.divers) if (p.pos.distanceTo(camera.position) < d) [d, diver] = [p.pos.distanceTo(camera.position), p];
    const siren = diver || this.loops.siren ? this.loop('siren', 'siren', 'lowpass') : null;
    siren?.gain.gain.setTargetAtTime(diver ? 0.75 / (1 + d / 420) : 0, t, 0.25);
    if (siren && diver) {
      const to = w.copy(diver.pos).sub(camera.position).divideScalar(max(1, d));
      siren.source.playbackRate.setTargetAtTime(clamp(0.45 + diver.speed / 210, 0.4, 1.7) * ((SOUND + ear.dot(to)) / (SOUND + diver.vel.dot(to))) * down, t, 0.12);
      siren.filter.frequency.setTargetAtTime(9000 / (1 + d / 500), t, 0.2);
    }
  }
  /** Rounds that go past the player's ears. */
  private misses(s: Scene, me: Heard): void {
    if (this.whizAgo < 0.07) return;
    for (const b of s.bullets) {
      if ((b.by as Heard) === me || b.life <= 0 || abs(b.pos.x - me.pos.x) > 45 || abs(b.pos.y - me.pos.y) > 45 || abs(b.pos.z - me.pos.z) > 45 || this.heard.has(b)) continue;
      // As close as it gets on this stretch, and only once it is going away.
      w.copy(b.pos).sub(me.pos);
      const d = w.length();
      if (d > 26 || w.dot(v.copy(b.vel).sub(me.vel)) < 0) continue;
      this.heard.add(b);
      this.whizAgo = 0;
      this.one('whiz', { loud: 0.5 * (1 - d / 32), pan: this.side(b.pos, s.camera), speed: 0.85 + Math.random() * 0.3, to: this.effects, echo: 0.1 });
      return;
    }
  }
  /** The rounds of the next moments, on the beat whatever the frame rate; returns when the following one is due. */
  private fire(next: number, rate: number, size: number, level: number, pan: number, distance: number, guns: number): number {
    const t = this.now(), step = 1 / min(rate, 24);
    for (next = max(next, t); next < t + 0.05; next += step) {
      const one = (at: number, loud: number, to: number) => {
        const b = this.bank.one(`round${size}`);
        if (b && this.running) this.sound(b, { at, delay: distance / SOUND, loud: level * loud * (0.85 + Math.random() * 0.15), speed: 0.95 + Math.random() * 0.1, pan: pan + to + (Math.random() - 0.5) * 0.12, clear: distance > 60 ? 9000 / (1 + distance / 150) : undefined, to: this.guns, echo: 0.09 });
      };
      one(next, 1, guns > 1 ? -0.16 : 0);
      // The other wing, never quite at the same time.
      if (guns > 1) one(next + step * (0.35 + Math.random() * 0.2), guns > 3 ? 0.75 : 0.5, 0.2);
    }
    return next;
  }
}
interface How {
  loud: number;
  delay?: number;
  pan?: number;
  speed?: number;
  /** Hz that get here. */
  clear?: number;
  echo?: number;
  to?: AudioNode;
  at?: number;
}

/** Open land: no walls near, a few late returns from the slopes, and hardly any brightness in them. */
function outdoors(c: BaseAudioContext): AudioBuffer {
  const R = c.sampleRate, n = Math.floor(R * 2.2), b = c.createBuffer(2, n, R);
  for (const ear of [0, 1]) {
    const x = b.getChannelData(ear), back = Array.from({ length: 5 }, (_, i) => ({ at: 0.09 + 0.24 * i + Math.random() * 0.13, loud: 0.62 ** i }));
    let low = 0;
    for (let i = 0; i < n; i++) {
      const t = i / R;
      let e = 0.22 * Math.exp(-t * 3.2);
      for (const { at, loud } of back) if (t > at) e += loud * Math.exp(-(t - at) * 16);
      low += (Math.random() * 2 - 1 - low) * (0.05 + 0.3 * Math.exp(-t * 4));
      x[i] = low * e * min(1, t / 0.03);
    }
  }
  return b;
}
