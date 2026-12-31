// The last kill as a video, to share it: played again picture by picture, however long each one takes, so that
// it is smooth on any computer; with its sound, the credits of the data and the name of the game at the end.
import * as THREE from 'three';
import type { Audio } from './audio';
import { drawTitle, TITLE_ASPECT } from './logo';
import type { Replay } from './replay';

const BEFORE = 3.4; // s of the battle before it goes down
const AFTER = 2.6, CARD = 2.8; // s of the battle after it; s of the film with the name of the game over it
const FONT = 'ui-sans-serif, system-ui, sans-serif';

export const canFilm = 'VideoEncoder' in window && 'OfflineAudioContext' in window;

/** Hears a replay from where the camera is: each picture, in its order. */
export class Ears {
  private last = new THREE.Vector3();
  private vel = new THREE.Vector3();
  private time = -1;

  /** `dt` is of the film; `music` = it has its own. */
  hear(audio: Audio, r: Replay, camera: THREE.PerspectiveCamera, dt: number, rolling: boolean, music: boolean): void {
    const step = r.time - this.time, fresh = this.time < 0 || step < 0 || step > 0.5;
    if (step > 1e-4 && !fresh) {
      // Where the film cuts to another place the camera hasn't moved: it is another one.
      this.vel.copy(camera.position).sub(this.last).divideScalar(step);
      if (this.vel.length() > 420) this.vel.set(0, 0, 0);
    }
    if (rolling && !fresh) for (const n of r.noises(this.time)) if (n.kind !== 'struck') audio.play(n.kind, n.at, camera);
    if (music) {
      if (rolling && this.time < r.kill && r.time >= r.kill) audio.music?.strike(3);
      audio.music?.follow('fight', 0.75);
      audio.music?.update();
    }
    this.last.copy(camera.position);
    this.time = r.time;
    audio.update(dt, { camera, running: rolling, me: null, ear: this.vel, power: 0, firing: false, cockpit: false, planes: r.onStage, divers: [], bullets: [], slow: r.pace < 0.5 ? r.pace : 1, film: true, veiled: 0, talking: false, friend: () => false });
  }
}

/** What is written on the film. */
export interface Words {
  /** Who shot down whom, and where. */
  about: string;
  place: string;
  credits: string;
  /** Under the name of the game, at the end. */
  call: string;
}
export interface Shoot {
  replay: Replay;
  audio: Audio;
  camera: THREE.PerspectiveCamera;
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  fps: number;
  words: Words;
  /** Puts the replay at a moment and lets it run, or not. */
  cue: (time: number, playing: boolean) => void;
  /** Draws the next picture, `dt` s of the film later. */
  draw: (dt: number) => void;
  /** Is the landscape still coming in? */
  waiting: () => boolean;
  /** 0..1. */
  progress: (done: number) => void;
  stopped: () => boolean;
}
export class Stopped extends Error {}

/** Lets the page breathe; unlike a timer, also when it is behind others. */
const breath = (): Promise<void> => new Promise((done) => {
  const c = new MessageChannel();
  c.port1.onmessage = () => (c.port1.close(), done());
  c.port2.postMessage(0);
});

export async function shoot(s: Shoot): Promise<Blob> {
  const { replay, camera, canvas, width, height, fps, words } = s, dt = 1 / fps;
  const { BufferTarget, CanvasSource, AudioBufferSource, Mp4OutputFormat, Output, canEncodeVideo, getFirstEncodableAudioCodec } = await import('mediabunny');
  const bitrate = Math.round(2.9e6 + width * height * fps * 0.06), sound = await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: 48000 });
  if (!(await canEncodeVideo('avc', { width, height, bitrate }))) throw new Error('no H.264 here');
  const go = () => {
    if (s.stopped()) throw new Stopped();
  };

  // How long it will be: slow round the moment it goes down.
  const from = Math.max(0, replay.kill - BEFORE), count = (to: number) => {
    let n = 0;
    for (let t = from; t < to; n++) t += replay.paceAt(t) * dt;
    return n;
  };
  const card = count(Math.min(replay.long, replay.kill + AFTER)), pictures = card + Math.round(CARD * fps);

  // Once through in large steps: the landscape of each part comes in before it is needed.
  const looks = 7;
  for (let i = 0; i < looks; i++) {
    s.cue(from + ((replay.long - from) * i) / looks, false);
    for (let k = 0; k < 14; k++) {
      s.draw(0);
      await new Promise((done) => setTimeout(done, 30));
      go();
      if (k > 1 && !s.waiting()) break;
    }
    s.progress((0.12 * (i + 1)) / looks);
  }

  const page = document.createElement('canvas'), g = page.getContext('2d', { alpha: false })!, name = title(width);
  page.width = width;
  page.height = height;
  const target = new BufferTarget(), out = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  const video = new CanvasSource(page, { codec: 'avc', bitrate, keyFrameInterval: 2 }), track = sound && new AudioBufferSource({ codec: sound, bitrate: 160_000 });
  out.addVideoTrack(video, { frameRate: fps });
  if (track) out.addAudioTrack(track);
  try {
    await out.start();
    // The camera of every picture, for the sound.
    const eyes: { pos: THREE.Vector3; quat: THREE.Quaternion; time: number }[] = [];
    s.cue(from, true);
    for (let i = 0; i < pictures; i++) {
      s.draw(i ? dt : 0);
      eyes.push({ pos: camera.position.clone(), quat: camera.quaternion.clone(), time: replay.time });
      g.drawImage(canvas, 0, 0, width, height);
      write(g, words, name, i * dt, (i - card) * dt, (pictures - i) * dt);
      await video.add(i * dt, dt);
      if (i % 3 === 0) await breath();
      go();
      s.progress(0.12 + (0.83 * i) / pictures);
    }
    if (track) {
      const eye = camera.clone(), ears = new Ears();
      let was = -1;
      await track.add(fadeOut(await s.audio.film(pictures * dt, fps, (audio, i) => {
        const e = eyes[i];
        eye.position.copy(e.pos);
        eye.quaternion.copy(e.quat);
        replay.seek(e.time);
        ears.hear(audio, replay, eye, dt, e.time > was || i < card, i < card);
        was = e.time;
        if (i === card) audio.music?.fanfare('cleared');
      })));
    }
    go();
    await out.finalize();
  } catch (e) {
    if (out.state === 'started') await out.cancel();
    throw e;
  }
  s.progress(1);
  return new Blob([target.buffer!], { type: 'video/mp4' });
}

function fadeOut(b: AudioBuffer): AudioBuffer {
  const n = Math.min(b.length, Math.round(b.sampleRate * 0.5));
  for (let c = 0; c < b.numberOfChannels; c++) {
    const x = b.getChannelData(c);
    for (let i = 0; i < n; i++) x[b.length - 1 - i] *= i / n;
  }
  return b;
}
function title(width: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.round(width * 0.62);
  c.height = Math.ceil(c.width / TITLE_ASPECT);
  drawTitle(c.getContext('2d')!, c.width);
  return c;
}
/** `t` from the start, `card` since the name of the game began to appear, `left` until the end (s). */
function write(g: CanvasRenderingContext2D, words: Words, name: HTMLCanvasElement, t: number, card: number, left: number): void {
  const { width: w, height: h } = g.canvas, u = h / 100, k = THREE.MathUtils.smoothstep(card, 0, 0.5), text = (s: string, x: number, y: number, size: number, weight = 400, alpha = 1) => {
    g.font = `${weight} ${size * u}px ${FONT}`;
    g.fillStyle = `rgba(255,255,255,${alpha})`;
    g.fillText(s, x, y, w - 6 * u);
  };
  g.save();
  g.shadowColor = 'rgba(0,0,0,0.75)';
  g.shadowBlur = u;
  // Small, all the time: where it comes from, and whose the data are.
  g.textAlign = 'right';
  text(words.credits, w - 2 * u, h - 2 * u, 1.5, 400, 0.8);
  g.globalAlpha = 1 - k;
  g.drawImage(name, 3 * u, 3 * u, 30 * u, (30 * u) / TITLE_ASPECT);
  // Who and where, at the start.
  g.globalAlpha = THREE.MathUtils.smoothstep(t, 0.2, 0.6) * (1 - THREE.MathUtils.smoothstep(t, 3.2, 3.7)) * (1 - k);
  g.textAlign = 'left';
  text(words.about, 4 * u, h - 11 * u, 5, 700);
  text(words.place, 4 * u, h - 6 * u, 3.2, 400, 0.9);
  if (k > 0) {
    g.globalAlpha = k;
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(6,10,14,0.5)';
    g.fillRect(0, 0, w, h);
    g.shadowBlur = 2 * u;
    const high = name.height * (w * 0.62 / name.width), y = h * 0.44 - high / 2;
    g.drawImage(name, w * 0.19, y, w * 0.62, high);
    g.textAlign = 'center';
    text(words.call, w / 2, y + high + 9 * u, 4.6, 600);
  }
  g.restore();
  if (left < 0.3) {
    g.fillStyle = `rgba(0,0,0,${1 - left / 0.3})`;
    g.fillRect(0, 0, w, h);
  }
}
