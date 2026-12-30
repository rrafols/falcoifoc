// What the squadron says over the radio: watches the battle, picks what matters now, shows it as a
// caption and, if the browser has a voice for the language on this computer, says it.
import * as THREE from 'three';
import type { ArcadeWorld } from './arcade';
import type { Audio } from './audio';
import { language, t } from './i18n';
import type { Plane } from './plane';
import type { WeatherId } from './weather';

const SHOWN = 3.6; // s
const BASE = 'Tibidabo'; // the ground station
/** How long before the same kind of call again, s. */
const AGAIN: Record<string, number> = { tail: 11, kill: 14, lost: 9, hurt: 25, dive: 12, near: 18, low: 30, hidden: 22, found: 22 };
const pick = <T>(list: T[]): T => list[Math.floor(Math.random() * list.length)];
const v = new THREE.Vector3();

interface Call {
  who: string;
  text: string;
  /** Higher ones go first and cut off lower ones. */
  rank: number;
  until: number;
}

export class Radio {
  voice = true;
  volume = 0.8;
  caption: { who: string; text: string } | null = null;
  private time = 0;
  private quiet = 0;
  private queue: Call[] = [];
  private current = 0;
  private said = new Map<string, number>();
  private seen = { wave: 0, kills: 0, lives: 3, friends: 0, behind: 0, boss: false, standing: 0, bombers: false, hurt: false };
  private lines = new Map<Plane, boolean>();
  private unseen = 0;
  private hiding = false;

  constructor(private audio: Audio) {}

  reset(): void {
    this.queue.length = 0;
    this.caption = null;
    this.quiet = this.current = this.unseen = 0;
    this.hiding = false;
    this.said.clear();
    this.lines.clear();
    this.seen = { wave: 0, kills: 0, lives: 3, friends: 0, behind: 0, boss: false, standing: 0, bombers: false, hurt: false };
    this.hush();
  }
  hush(): void {
    if ('speechSynthesis' in window) speechSynthesis.cancel();
  }

  /** `text` is already translated. */
  say(kind: string, text: string, rank = 1, who = BASE): void {
    if (this.time - (this.said.get(kind) ?? -99) < (AGAIN[kind] ?? 4)) return;
    this.said.set(kind, this.time);
    if (rank > this.current + 1) this.quiet = 0; // urgent: cuts in
    this.queue.push({ who, text, rank, until: this.time + 2.5 + rank });
  }

  private speak(c: Call): void {
    this.caption = { who: c.who, text: c.text };
    this.current = c.rank;
    this.quiet = SHOWN;
    this.audio.squelch();
    if (!this.voice || this.volume <= 0 || !('speechSynthesis' in window)) return;
    // Only voices on this computer: some browsers offer others that send the text away.
    const l = language(), voices = speechSynthesis.getVoices().filter((x) => x.localService && x.lang.toLowerCase().startsWith(l));
    if (!voices.length) return;
    const say = new SpeechSynthesisUtterance(c.text), n = [...c.who].reduce((s, x) => s + x.charCodeAt(0), 0);
    say.voice = voices.find((x) => x.default) ?? voices[0];
    say.lang = say.voice.lang;
    say.rate = 1.2;
    say.pitch = 0.75 + (n % 5) * 0.1; // each pilot a little different
    say.volume = this.volume;
    say.onend = () => this.audio.squelch(true);
    speechSynthesis.cancel();
    speechSynthesis.speak(say);
  }

  weather(id: WeatherId): void {
    const text = { sunny: 'The sky is clearing.', cloudy: 'Clouds coming in.', low: 'Low clouds coming in. Watch who hides in them.', mist: 'Mist settling over the low ground.', fog: 'Fog on the ground. They won’t see you in it.', showers: 'Showers, with the sun still out.', rain: 'Rain on its way. You will see them later than usual.', storm: 'Thunderstorm! Stay low, lightning strikes high up.', snow: 'Snow. Boost now and then to melt the ice.' }[id];
    this.say('weather', t(text), 2);
  }

  /** Where something is, as on a clock face; 12 is straight ahead. */
  private clock(me: Plane, at: THREE.Vector3): number {
    v.copy(at).sub(me.pos);
    const a = Math.atan2(me.fwd.x * v.y - me.fwd.y * v.x, me.fwd.x * v.x + me.fwd.y * v.y);
    return ((Math.round((-a / (Math.PI * 2)) * 12) + 11) % 12) + 1;
  }

  update(dt: number, w: ArcadeWorld | null): void {
    this.time += dt;
    this.quiet -= dt;
    if (this.quiet <= 0) {
      this.caption = null;
      this.current = 0;
      this.queue = this.queue.filter((c) => c.until > this.time).sort((a, b) => b.rank - a.rank);
      const c = this.queue.shift();
      if (c) this.speak(c);
    }
    const me = w?.player;
    if (!w || !me) return;
    const { seen } = this, friends = w.planes.filter((p) => p.side === me.side && p !== me && p.alive);
    const friend = friends.length ? pick(friends).pilot : BASE;
    const raid = w.planes.filter((p) => p.alive && p.side !== me.side && w.isBomber(p) && !w.pilots.get(p)!.bombed);

    if (w.wave !== seen.wave) {
      seen.wave = w.wave;
      seen.bombers = seen.boss = false;
      if (w.boss) this.say('boss', t('What is that thing? All guns on it!'), 4, friend);
      else if (raid.length) this.say('bombers', t(pick(['Bombers, {clock} o’clock! Stop them!', 'Bombers at your {clock} o’clock!']), { clock: this.clock(me, raid[0].pos) }), 4);
      else this.say('wave', t(pick(['Here they come!', 'Enemy fighters. Stay together!', 'Contacts ahead. Good hunting!'])), 2, friend);
    }
    if (!me.alive) {
      seen.behind = 0;
      return;
    }
    // Someone on the tail with the guns on us.
    const hunter = w.planes.find((p) => p.alive && p.side !== me.side && w.targetOf(p) === me && p.spec.guns.length && v.copy(me.pos).sub(p.pos).length() < 480 && v.normalize().dot(p.fwd) > 0.96 && v.dot(me.fwd) > 0.4);
    seen.behind = hunter ? seen.behind + dt : 0;
    if (seen.behind > 0.6) this.say('tail', t(pick(['On your six! Break!', 'Watch your tail!', 'Behind you! Turn!'])), 5, friend);
    // They have lost us, or found us again. A moment out of sight doesn't count.
    this.unseen = w.stalk.state === 'hidden' ? this.unseen + dt : 0;
    if (this.unseen > 1.5 && !this.hiding) {
      this.hiding = true;
      this.say('hidden', t(pick(['They have lost you!', 'They can’t see you. Pick your moment!'])), 3, friend);
    } else if (this.hiding && w.stalk.state !== 'hidden') {
      this.hiding = false;
      if (w.stalk.state === 'seen') this.say('found', t(pick(['They have seen you!', 'You have been spotted!'])), 3, friend);
    }
    if (w.divers.length) this.say('dive', t(pick(['Stuka going down!', 'Dive bomber! Get it!'])), 4, friend);
    const standing = w.assets.filter((a) => a.hp > 0).length;
    if (standing < seen.standing && !w.rules.strike) this.say('asset', t(pick(['We have lost one! Protect the others!', 'That one is gone. Do not let them through again!'])), 4);
    seen.standing = standing;
    if (w.playerKills > seen.kills) this.say('kill', t(w.combo >= 4 ? pick(['Unstoppable!', 'What a streak!']) : pick(['Good shot!', 'Got one!', 'That one is not going home!'])), 1, friend);
    seen.kills = w.playerKills;
    for (const p of w.planes) {
      if (p.side !== me.side || p === me) continue;
      if (this.lines.get(p) && !p.alive && !w.quick) this.say('lost', t(pick(['{name} is down!', 'We have lost {name}!']), { name: p.pilot }), 2, friend);
      this.lines.set(p, p.alive);
    }
    for (const p of this.lines.keys()) if (p.state === 'gone') this.lines.delete(p);
    if (me.damage > 0.65 && !seen.hurt) this.say('hurt', t(pick(['You are trailing smoke. Be careful!', 'You are badly hit. Keep your distance!'])), 3, friend);
    seen.hurt = me.damage > 0.65;
    if (w.lives < seen.lives && w.lives === 1) this.say('last', t('That is our last aircraft. Bring it back!'), 4);
    seen.lives = w.lives;
  }

  /** The wave is over. */
  cleared(w: ArcadeWorld): void {
    this.queue.length = 0;
    this.say('cleared', t(pick(['Sky is clear. Well done!', 'That was the last one!', 'All down. Regroup!'])), 3, w.planes.find((p) => p.side === w.side && p !== w.player && p.alive)?.pilot);
  }
}
