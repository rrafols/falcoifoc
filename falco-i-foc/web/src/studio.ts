// Photo mode: the battle stands still, or its last kill is played again, and the camera goes where the player wants.
import * as THREE from 'three';
import type { Replay } from './replay';
import { t } from './i18n';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const FAR = 900, WIDE = 7000; // m from the aircraft; from the middle of the place, without a battle
const SPEED = 24, FAST = 130; // m/s, ×5 in a hurry
const fwd = new THREE.Vector3(), left = new THREE.Vector3(), move = new THREE.Vector3(), UP = new THREE.Vector3(0, 0, 1);

export class Studio {
  open = false;
  replay: Replay | null = null;
  /** The next picture drawn has to be saved. */
  wanted = false;
  /** A film is being made: nobody else touches the camera. */
  busy = false;
  private playing = false;
  /** The player has taken the camera of the replay. */
  private free = true;
  private pos = new THREE.Vector3();
  private yaw = 0;
  private pitch = 0;
  private fov = 50;
  private focus = new THREE.Vector3();
  private keys = new Set<string>();
  private fingers = new Map<number, { x: number; y: number }>();
  private scrubbing = false;
  /** A picture of the place alone. */
  private wide = false;

  constructor(private camera: THREE.PerspectiveCamera, private surface: (x: number, y: number) => number | null, private closed: () => void) {
    const pad = $('st-view');
    pad.addEventListener('pointerdown', (e) => {
      pad.setPointerCapture(e.pointerId);
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      (document.activeElement as HTMLElement | null)?.blur();
    });
    pad.addEventListener('pointermove', (e) => this.drag(e));
    pad.addEventListener('lostpointercapture', (e) => this.fingers.delete(e.pointerId));
    pad.addEventListener('contextmenu', (e) => e.preventDefault());
    pad.addEventListener('wheel', (e) => {
      e.preventDefault();
      this.zoom(this.fov * Math.exp(THREE.MathUtils.clamp(e.deltaY, -120, 120) * 0.0012));
    }, { passive: false });
    window.addEventListener('keydown', (e) => {
      if (!this.open || this.busy || e.metaKey || e.ctrlKey) return;
      this.keys.add(e.code);
      if (e.code === 'Escape') this.close();
      else if (e.target instanceof HTMLButtonElement || e.repeat) return;
      else if (e.code === 'Space') this.toggle();
      else if (e.code === 'Enter') this.wanted = true;
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    $('st-play').onclick = () => this.toggle();
    $('st-film').onclick = () => {
      if (this.free) this.free = false;
      else this.take();
      this.label();
    };
    $('st-save').onclick = () => (this.wanted = true);
    $('st-done').onclick = () => this.close();
    const time = $<HTMLInputElement>('st-time'), zoom = $<HTMLInputElement>('st-zoom');
    time.oninput = () => {
      this.playing = false;
      this.replay?.seek((Number(time.value) / 1000) * this.replay.long);
      this.scrubbing = true;
      this.label();
    };
    zoom.oninput = () => this.zoom(90 - Number(zoom.value));
  }

  /** From where the camera is now. */
  enter(focus: THREE.Vector3, replay: Replay | null, place = false): void {
    this.open = true;
    this.wide = place;
    this.wanted = false;
    this.replay = replay;
    this.playing = !!replay;
    this.focus.copy(replay ? replay.focus : focus);
    this.keys.clear();
    this.fingers.clear();
    this.take();
    this.free = !replay;
    this.zoom(this.camera.fov);
    this.free = !replay;
    $('studio').hidden = false;
    $('studio').classList.toggle('film', !!replay);
    this.label();
  }
  close(): void {
    if (!this.open) return;
    this.open = false;
    $('studio').hidden = true;
    this.replay?.dispose();
    this.replay = null;
    this.closed();
  }

  get rolling(): boolean {
    return this.playing && !!this.replay && !this.replay.over;
  }
  /** Plays from this moment on, or stands still there. */
  cue(time: number, playing: boolean): void {
    this.replay?.seek(time);
    this.playing = playing;
    this.keys.clear();
    this.label();
  }

  /** The player's camera starts from the one of the film. */
  private take(): void {
    this.free = true;
    this.pos.copy(this.camera.position);
    this.camera.getWorldDirection(fwd);
    this.yaw = Math.atan2(fwd.y, fwd.x);
    this.pitch = Math.asin(THREE.MathUtils.clamp(fwd.z, -1, 1));
    this.fov = this.camera.fov;
  }
  private hold(): void {
    if (this.free) return;
    this.take();
    this.label();
  }
  private toggle(): void {
    const r = this.replay;
    if (!r) return;
    if (r.over) r.seek(0);
    this.playing = r.time === 0 || !this.playing;
    this.label();
  }
  private zoom(fov: number): void {
    this.hold();
    this.fov = THREE.MathUtils.clamp(fov, 12, 85);
    $<HTMLInputElement>('st-zoom').value = String(90 - this.fov);
  }
  private label(): void {
    $('st-play').textContent = this.playing ? t('Stop') : t('Play');
    $('st-film').textContent = this.free ? t('Film camera') : t('Free camera');
  }

  /** One finger or the mouse looks round; two move: together to go sideways, apart to go forward. */
  private drag(e: PointerEvent): void {
    const was = this.fingers.get(e.pointerId);
    if (!was) return;
    this.hold();
    const dx = e.clientX - was.x, dy = e.clientY - was.y, one = this.fingers.size === 1, k = (this.fov * Math.PI) / 180 / window.innerHeight;
    if (one && !(e.buttons & 6)) this.turn(dx * k, dy * k);
    else {
      const near = Math.min(1500, Math.max(6, this.pos.distanceTo(this.focus)));
      const other = [...this.fingers].find(([id]) => id !== e.pointerId)?.[1];
      this.axes();
      this.pos.addScaledVector(left, dx * k * near * 0.6).addScaledVector(UP, dy * k * near * 0.6);
      if (other) this.pos.addScaledVector(fwd, (Math.hypot(e.clientX - other.x, e.clientY - other.y) - Math.hypot(was.x - other.x, was.y - other.y)) * k * near);
    }
    was.x = e.clientX;
    was.y = e.clientY;
  }
  private turn(x: number, y: number): void {
    this.yaw += x;
    this.pitch = THREE.MathUtils.clamp(this.pitch + y, -1.5, 1.5);
  }
  private axes(): void {
    fwd.set(Math.cos(this.yaw) * Math.cos(this.pitch), Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch));
    left.set(-Math.sin(this.yaw), Math.cos(this.yaw), 0);
  }

  /** Each picture: `dt` in real seconds; `ok` and `play` come from the gamepad. */
  update(dt: number, ok: boolean, play: boolean, back: boolean): void {
    if (back) return this.close();
    if (ok) this.wanted = true;
    if (play) this.toggle();
    const key = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    move.set(key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown'), key('KeyA', 'ArrowLeft') - key('KeyD', 'ArrowRight'), key('KeyE') - key('KeyQ'));
    let quick = key('ShiftLeft', 'ShiftRight');
    if (document.activeElement instanceof HTMLInputElement) move.set(0, 0, 0);
    for (const gp of navigator.getGamepads?.() ?? []) {
      if (!gp) continue;
      const axis = (i: number) => (Math.abs(gp.axes[i] ?? 0) > 0.15 ? gp.axes[i] : 0), turn = (dt * 1.6 * this.fov) / 60;
      move.x -= axis(1);
      move.y -= axis(0);
      move.z += (gp.buttons[7]?.value ?? 0) - (gp.buttons[6]?.value ?? 0);
      if (axis(2) || axis(3)) {
        this.hold();
        this.turn(-axis(2) * turn, -axis(3) * turn);
      }
      quick ||= gp.buttons[10]?.pressed ? 1 : 0;
    }
    if (move.lengthSq() > 0) {
      this.hold();
      this.axes();
      const v = (this.wide ? FAST : SPEED) * dt * (quick ? 5 : 1);
      this.pos.addScaledVector(fwd, move.x * v).addScaledVector(left, move.y * v).addScaledVector(UP, move.z * v);
    }
    const r = this.replay;
    if (!r) return;
    const step = dt * r.pace;
    if (this.playing) r.advance(step, this.camera);
    else r.smoke(this.camera);
    if (this.playing && r.over) {
      this.playing = false;
      this.label();
    }
    // The player's camera goes along with the aircraft.
    if (this.free) this.pos.add(r.focus).sub(this.focus);
    this.focus.copy(r.focus);
    if (!this.scrubbing) $<HTMLInputElement>('st-time').value = String((r.time / r.long) * 1000);
    this.scrubbing = false;
  }

  /** Gives the field of view. */
  place(dt: number): number {
    const { camera, pos } = this;
    camera.near = 0.3;
    if (this.replay && !this.free) {
      const fov = this.replay.film(camera, this.playing ? dt : 0);
      this.replay.draw(camera);
      return fov;
    }
    move.copy(pos).sub(this.focus);
    const far = this.wide ? WIDE : FAR;
    if (move.length() > far) pos.copy(this.focus).add(move.setLength(far));
    const g = this.surface(pos.x, pos.y);
    if (g !== null) pos.z = Math.max(pos.z, g + 1.5);
    this.axes();
    camera.position.copy(pos);
    camera.up.set(0, 0, 1);
    camera.lookAt(move.copy(pos).add(fwd));
    this.replay?.draw(camera);
    return this.fov;
  }
}

/** Saves what has just been drawn, with the credits its data ask for. Call before the canvas is shown. */
export function savePicture(canvas: HTMLCanvasElement, name: string, credits: string, share: boolean): void {
  const c = document.createElement('canvas'), g = c.getContext('2d')!, size = Math.max(11, Math.round(canvas.height / 75));
  c.width = canvas.width;
  c.height = canvas.height;
  g.drawImage(canvas, 0, 0);
  g.font = `${size}px ui-sans-serif, system-ui, sans-serif`;
  g.textAlign = 'right';
  g.shadowColor = 'rgba(0,0,0,0.8)';
  g.shadowBlur = size / 3;
  g.fillStyle = 'rgba(255,255,255,0.8)';
  g.fillText(credits, c.width - size, c.height - size, c.width - 2 * size);
  keep(c, name, share);
}
/** Saves a picture, or on a phone opens the sheet to share it or keep it among the photos. */
export function keep(c: HTMLCanvasElement, name: string, share: boolean): void {
  c.toBlob((blob) => {
    if (!blob) return;
    const file = new File([blob], `${name}.jpg`, { type: 'image/jpeg' });
    if (share && navigator.canShare?.({ files: [file] })) return void navigator.share({ files: [file] }).catch((err: Error) => err.name !== 'AbortError' && download(file));
    download(file);
  }, 'image/jpeg', 0.93);
}
export function download(file: File): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}
