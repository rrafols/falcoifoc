// Sound, synthesised: engine, wind, guns, explosions. No samples to download.
import type * as THREE from 'three';
import { Music } from './music';

export type Sound = 'boom' | 'flak' | 'hit' | 'struck' | 'bomb' | 'gun' | 'cannon';

/** How loud one's own guns are. */
const GUNS = 0.75;
/** One round: the crack, the thump behind it and the rattle of the breech. */
function round(c: BaseAudioContext, heavy: boolean): AudioBuffer {
  const R = c.sampleRate, n = Math.floor(R * (heavy ? 0.3 : 0.2)), b = c.createBuffer(1, n, R), x = b.getChannelData(0);
  const [low, drop, thump, crack] = heavy ? [55, 150, 17, 32] : [80, 210, 30, 46];
  let phase = 0, smooth = 0, slow = 0;
  for (let i = 0; i < n; i++) {
    const t = i / R, white = Math.random() * 2 - 1;
    phase += (2 * Math.PI * (low + drop * Math.exp(-t * 60))) / R;
    smooth += (white - smooth) * (heavy ? 0.42 : 0.6);
    slow += (smooth - slow) * 0.03;
    const click = t > 0.022 && t < 0.03 ? 0.25 * white : 0;
    x[i] = Math.tanh(1.7 * (Math.sin(phase) * Math.exp(-t * thump) + 1.5 * (smooth - slow) * Math.exp(-t * crack) + click)) * Math.min(1, (n - i) / 400);
  }
  return b;
}

export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private noise!: AudioBuffer;
  private engine!: { osc: OscillatorNode[]; gain: GainNode; filter: BiquadFilterNode };
  private wind!: { gain: GainNode; filter: BiquadFilterNode };
  private rain!: { gain: GainNode; filter: BiquadFilterNode };
  music: Music | null = null;
  private howl!: { osc: OscillatorNode[]; gain: GainNode };
  /** One round each: [machine guns, cannon], a few of each so that they don't sound like a machine. */
  private rounds: AudioBuffer[][] = [[], []];
  private guns!: GainNode;
  /** When the next round goes off, by who fires. */
  private nextRound = 0;
  private theirs = new WeakMap<object, number>();
  private hitAgo = 0;
  private booms: number[] = [];
  private _volume = 0.6;
  private _musicVolume = 0.5;

  /** Browsers allow sound only after a click. */
  start(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    const c = (this.ctx = new AudioContext());
    this.master = c.createGain();
    this.master.gain.value = this._volume;
    const limiter = c.createDynamicsCompressor();
    this.master.connect(limiter).connect(c.destination);
    this.music = new Music(c, limiter);
    this.music.volume = this._musicVolume;
    this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

    this.guns = c.createGain();
    this.guns.gain.value = GUNS;
    this.guns.connect(this.master);
    this.rounds = [false, true].map((heavy) => Array.from({ length: 4 }, () => round(c, heavy)));

    const gain = c.createGain(), filter = c.createBiquadFilter();
    gain.gain.value = 0;
    filter.type = 'lowpass';
    filter.frequency.value = 500;
    filter.connect(gain).connect(this.master);
    const osc = [1, 0.5, 1.51].map((_, i) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = i === 2 ? 'square' : 'sawtooth';
      g.gain.value = [0.5, 0.6, 0.12][i];
      o.connect(g).connect(filter);
      o.start();
      return o;
    });
    this.engine = { osc, gain, filter };

    const hg = c.createGain(), hf = c.createBiquadFilter();
    hg.gain.value = 0;
    hf.type = 'bandpass';
    hf.frequency.value = 900;
    hf.connect(hg).connect(this.master);
    this.howl = {
      gain: hg,
      osc: [1, 1.012].map(() => {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.connect(hf);
        o.start();
        return o;
      }),
    };

    const w = c.createBufferSource(), wf = c.createBiquadFilter(), wg = c.createGain();
    w.buffer = this.noise;
    w.loop = true;
    wf.type = 'bandpass';
    wf.Q.value = 0.5;
    wg.gain.value = 0;
    w.connect(wf).connect(wg).connect(this.master);
    w.start();
    this.wind = { gain: wg, filter: wf };

    const r = c.createBufferSource(), rf = c.createBiquadFilter(), rg = c.createGain();
    r.buffer = this.noise;
    r.loop = true;
    rf.type = 'highpass';
    rf.frequency.value = 1400;
    rg.gain.value = 0;
    r.connect(rf).connect(rg).connect(this.master);
    r.start(0, 0.7);
    this.rain = { gain: rg, filter: rf };
  }

  set volume(v: number) {
    this._volume = v;
    if (this.ctx) this.master.gain.value = v;
  }

  set musicVolume(v: number) {
    this._musicVolume = v;
    if (this.music) this.music.volume = v;
  }
  get running(): boolean {
    return this.ctx?.state === 'running';
  }

  /** Rain on the canopy and wind, 0..1 each. */
  weather(rain: number, wind: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.rain.gain.gain.setTargetAtTime(rain * 0.11 + wind * 0.02, t, 0.5);
    this.rain.filter.frequency.setTargetAtTime(rain > 0.1 ? 1400 : 500, t, 0.5);
  }
  thunder(distance: number, delay: number): void {
    if (!this.running) return;
    const near = 1 / (1 + distance / 1400);
    if (distance < 900) this.burst(3800, 0.5, 0.35, 0.9 * near, 'lowpass', 0, delay);
    for (let i = 0; i < 4; i++) this.burst(130 + 260 * near * Math.random(), 0.5, 1.8 + Math.random() * 2, (1.5 - i * 0.25) * near, 'lowpass', (Math.random() - 0.5) * 0.7, delay + i * (0.18 + Math.random() * 0.4));
  }
  /** The click and hiss of a radio before (or after) someone speaks. */
  squelch(end = false): void {
    if (!this.running) return;
    this.burst(end ? 1900 : 2600, 1.6, end ? 0.12 : 0.16, 0.12, 'bandpass', 0);
    this.burst(1200, 9, 0.05, 0.2, 'bandpass', 0, end ? 0.1 : 0.14);
  }
  /** An upgrade has been chosen. */
  chime(): void {
    if (!this.running) return;
    const c = this.ctx!, t = c.currentTime;
    [74, 78, 81, 86].forEach((n, i) => {
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'triangle';
      o.frequency.value = 440 * 2 ** ((n - 69) / 12);
      g.gain.setValueAtTime(0.16, t + i * 0.07);
      g.gain.exponentialRampToValueAtTime(0.001, t + i * 0.07 + 0.5);
      o.connect(g).connect(this.master);
      o.start(t + i * 0.07);
      o.stop(t + i * 0.07 + 0.55);
    });
  }

  private burst(freq: number, q: number, length: number, level: number, type: BiquadFilterType = 'lowpass', pan = 0, delay = 0): void {
    const c = this.ctx!;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner();
    const t = c.currentTime + delay;
    s.buffer = this.noise;
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(30, freq * 0.25), t + length);
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    p.pan.value = pan;
    s.connect(f).connect(g).connect(p).connect(this.master);
    s.start(t, Math.random() * 1.5, length);
  }

  /** `camera` hears `at`: distance dulls and delays, position pans. */
  play(kind: Sound, at: THREE.Vector3, camera: THREE.Camera): void {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const v = at.clone().sub(camera.position), d = v.length();
    if (kind === 'boom' || kind === 'flak') {
      // In huge fights only the closest explosions: dozens at once are just noise, and work.
      const now = this.ctx.currentTime;
      this.booms = this.booms.filter((b) => now - b < 0.6);
      if (d > 3500 || (this.booms.length >= 5 && d > 350) || this.booms.length >= 12) return;
      this.booms.push(now);
    }
    const pan = Math.max(-0.8, Math.min(0.8, (v.applyQuaternion(camera.quaternion.clone().invert()).x / Math.max(d, 1)) * 0.9));
    const near = 1 / (1 + d / 160), delay = Math.min(2.5, d / 340);
    if (kind === 'cannon') {
      this.burst(2600, 0.6, 0.12, 1.1 * near, 'lowpass', pan, delay);
      this.burst(320 * near + 80, 0.7, 0.8, 1.8 * near, 'lowpass', pan, delay);
    } else if (kind === 'boom') this.burst(900 * near + 120, 0.6, 1.6, 1.5 * near + 0.03, 'lowpass', pan, delay);
    else if (kind === 'bomb') this.burst(600 * near + 80, 0.7, 2.4, 2.2 * near + 0.05, 'lowpass', pan, delay);
    else if (kind === 'flak') this.burst(500 * near + 150, 0.8, 0.5, 0.9 * near, 'lowpass', pan, delay);
    else if (kind === 'struck') this.burst(1800, 2, 0.09, 0.5, 'bandpass', (Math.random() - 0.5) * 0.8);
    else if (kind === 'hit' && this.hitAgo > 0.06) {
      this.hitAgo = 0;
      this.burst(2600, 5, 0.06, 0.22, 'bandpass', 0);
    }
  }

  /** A dive bomber's siren: distance in metres (Infinity = none), its speed sets the pitch. */
  siren(distance: number, speed: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.howl.gain.gain.setTargetAtTime(distance < Infinity ? 0.35 / (1 + distance / 500) : 0, t, 0.25);
    if (speed > 0) this.howl.osc.forEach((o, i) => o.frequency.setTargetAtTime((250 + speed * 4.5) * (1 + i * 0.012), t, 0.2));
  }

  /** Continuous sounds. `power` 0..1 (0 = silent), `speed` in m/s. */
  update(dt: number, power: number, speed: number, firing: boolean, rate: number, heavy = false): void {
    this.hitAgo += dt;
    if (!this.ctx) return;
    const t = this.ctx.currentTime, e = this.engine;
    const f = 42 + 48 * power + speed * 0.12;
    e.osc[0].frequency.setTargetAtTime(f, t, 0.1);
    e.osc[1].frequency.setTargetAtTime(f * 0.5, t, 0.1);
    e.osc[2].frequency.setTargetAtTime(f * 1.51, t, 0.1);
    e.filter.frequency.setTargetAtTime(220 + 520 * power, t, 0.1);
    // One's own guns drown the engine a little.
    e.gain.gain.setTargetAtTime(power > 0 ? (0.07 + 0.11 * power) * (firing ? 0.7 : 1) : 0, t, firing ? 0.03 : 0.15);
    this.wind.filter.frequency.setTargetAtTime(300 + speed * 6, t, 0.2);
    this.wind.gain.gain.setTargetAtTime(power > 0 ? Math.min(0.35, (speed / 170) ** 2 * 0.3) : 0, t, 0.2);
    if (firing) this.nextRound = this.fire(this.nextRound, rate, heavy, 1, 0, 0);
  }

  /** The guns of the others, the three nearest: from their side, later and duller the farther they are. */
  others<T extends { pos: THREE.Vector3; spec: { guns: { rate: number }[] } }>(firing: T[], camera: THREE.Camera, heavy: (p: T) => boolean): void {
    if (!this.ctx) return;
    const near = firing.map((p) => ({ p, d: p.pos.distanceTo(camera.position) })).filter(({ d }) => d < 900).sort((a, b) => a.d - b.d).slice(0, 3);
    for (const { p, d } of near) {
      const x = p.pos.clone().sub(camera.position).applyQuaternion(camera.quaternion.clone().invert()).x / Math.max(d, 1);
      this.theirs.set(p, this.fire(this.theirs.get(p) ?? 0, p.spec.guns[0].rate, heavy(p), Math.min(0.8, 1.7 / (1 + d / 130)), x * 0.8, d));
    }
  }
  /** The rounds of the next moments, on the beat whatever the frame rate; returns when the following one is due. */
  private fire(next: number, rate: number, heavy: boolean, level: number, pan: number, distance: number): number {
    const c = this.ctx!, t = c.currentTime, step = 1 / Math.min(rate, 20);
    for (next = Math.max(next, t); next < t + 0.05; next += step) {
      const s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner(), of = this.rounds[+heavy];
      s.buffer = of[Math.floor(Math.random() * of.length)];
      s.playbackRate.value = 0.95 + Math.random() * 0.1;
      g.gain.value = level * (0.85 + Math.random() * 0.15);
      p.pan.value = Math.max(-1, Math.min(1, pan + (Math.random() - 0.5) * 0.15));
      if (distance > 60) {
        const f = c.createBiquadFilter();
        f.frequency.value = 7000 / (1 + distance / 150);
        s.connect(f).connect(g);
      } else s.connect(g);
      g.connect(p).connect(this.guns);
      s.start(next + distance / 340);
    }
    return next;
  }
}
