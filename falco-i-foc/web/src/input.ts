// Keyboard, mouse (pointer lock) and gamepad (gamepad.ts).
import * as THREE from 'three';
import { touch } from './device';
import { Pads, START } from './gamepad';

export type Action = 'fire' | 'missile' | 'zoom' | 'boost' | 'brake' | 'next' | 'look' | 'view' | 'rudderL' | 'rudderR' | 'pitchUp' | 'pitchDown' | 'rollL' | 'rollR' | 'pause';
export type Keys = Record<Action, string[]>;
export const DEFAULT_KEYS: Keys = {
  fire: ['Space'], missile: ['KeyF', 'KeyR'], zoom: ['KeyZ'], boost: ['ShiftLeft', 'KeyW', 'ShiftRight'], brake: ['KeyS'], next: ['Tab'], look: ['KeyV'], view: ['KeyC'],
  rudderL: ['KeyQ'], rudderR: ['KeyE'], pitchUp: ['ArrowDown'], pitchDown: ['ArrowUp'], rollL: ['ArrowLeft', 'KeyA'], rollR: ['ArrowRight', 'KeyD'], pause: ['KeyP'],
};
/** The button of each action on a controller (gamepad.ts has the numbers); -1, none. Start is always the pause. */
export type PadKeys = Record<Exclude<Action, 'pause'>, number>;
export const DEFAULT_PAD: PadKeys = { fire: 7, missile: 0, zoom: 6, boost: 5, brake: 4, next: 2, look: 3, view: 1, rudderL: -1, rudderR: -1, pitchUp: 13, pitchDown: 12, rollL: 14, rollR: 15 };
const SIGNS: Record<string, string> = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', ShiftLeft: 'Shift', ShiftRight: 'Shift', ControlLeft: 'Ctrl', ControlRight: 'Ctrl', AltLeft: 'Alt', AltRight: 'Alt' };
/** What is written on a key. */
export const keyName = (code: string): string => SIGNS[code] ?? code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ');

/** What a gamepad asks for in the menus: just pressed, or held and repeating (directions). */
export interface MenuPad {
  x: number;
  y: number;
  ok: boolean;
  back: boolean;
  start: boolean;
  /** Shoulder buttons: -1, 1. */
  page: number;
}

export interface PlayerInput {
  /** Direct stick, -1..1 (keys or gamepad); overrides the mouse while in use. */
  pitch: number;
  roll: number;
  yaw: number;
  stick: boolean;
  throttle: number; // change, -1..1
  fire: boolean;
  zoom: boolean;
}

/** Fastest turn of the aim with a stick, on the screen or on a controller (radians/s). */
const TOUCH_TURN = 1.9;

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

export class Input {
  sensitivity = 1;
  /** Pulling the mouse back lifts the nose. */
  invert = false;
  keysFor: Keys = structuredClone(DEFAULT_KEYS);
  readonly pads = new Pads();
  padFor: PadKeys = { ...DEFAULT_PAD };
  /** How fast a controller's stick moves the aim. */
  padTurn = 1;
  /** The controller's stick is that of the aircraft: it rolls and pulls, rather than pointing where to fly. */
  padDirect = false;
  /** At a gun there is nothing to roll. */
  atGun = false;
  onAction?: (action: Action) => void;
  /** Where the mouse points in the world: azimuth (radians from east) and elevation. */
  azimuth = 0;
  elevation = 0;
  /** Field of view relative to normal, so aiming slows down when zoomed in. */
  zoomFactor = 1;
  /** Steepest direction the mouse can point to (radians). */
  steepest = 1.45;
  onKey?: (code: string) => void;
  onLock?: (locked: boolean) => void;
  /** The controls on the screen (touch.ts): stick to the right and down, -1..1, and what is held. */
  readonly touch = { x: 0, y: 0, fire: false, boost: false, brake: false, look: false };
  private keys = new Set<string>();
  private buttons = new Set<number>();
  private smooth = { pitch: 0, roll: 0, yaw: 0 };

  constructor(private element: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (!this.keys.has(e.code) && !e.repeat) {
        this.onKey?.(e.code);
        for (const a of Object.keys(this.keysFor) as Action[]) if (this.keysFor[a].includes(e.code)) this.onAction?.(a);
      }
      this.keys.add(e.code);
      if (e.code.startsWith('Arrow') || ['Space', 'Tab'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('pointerdown', () => this.pads.use(false), true);
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.buttons.clear();
    });
    element.addEventListener('mousedown', (e) => {
      if (this.locked) this.buttons.add(e.button);
    });
    window.addEventListener('mouseup', (e) => this.buttons.delete(e.button));
    element.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('mousemove', (e) => {
      if (!this.locked) return;
      // Browsers sometimes report one huge jump when the pointer is captured.
      if (Math.abs(e.movementX) > 250 || Math.abs(e.movementY) > 250) return;
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 4) this.pads.use(false);
      this.turn(e.movementX, e.movementY);
    });
    document.addEventListener('pointerlockchange', () => {
      this.buttons.clear();
      this.onLock?.(this.locked);
    });
  }

  /** Moves the aim, by so many pixels of the mouse. */
  turn(x: number, y: number): void {
    const k = 0.0021 * this.sensitivity * this.zoomFactor;
    this.azimuth -= (x * k) / Math.max(0.3, Math.cos(this.elevation));
    this.elevation = THREE.MathUtils.clamp(this.elevation - y * k * (this.invert ? -1 : 1), -this.steepest, this.steepest);
  }
  /** Moves the aim with a stick, by up to `most`: gentle near the middle, for aiming. */
  private push(x: number, y: number, most: number): void {
    const by = (most * Math.hypot(x, y) ** 0.7) / 0.0021; // in pixels of the mouse, so that its settings count too
    if (by) this.turn(x * by, y * by);
  }
  get direct(): boolean {
    return this.padDirect && !this.atGun;
  }
  /** The aircraft follows the aim: the mouse is captured, or a stick moves it. */
  get aiming(): boolean {
    return touch || this.locked || (this.pads.inUse && !this.direct);
  }
  get locked(): boolean {
    return document.pointerLockElement === this.element;
  }
  lock(): void {
    if (touch || this.pads.inUse) return;
    // Refused without a recent click, or just after Esc: the keyboard works meanwhile.
    void Promise.resolve(this.element.requestPointerLock() as unknown).catch(() => {});
  }
  held(action: Action): boolean {
    return this.keysFor[action].some((c) => this.keys.has(c)) || (this.touch as Partial<Record<Action, unknown>>)[action] === true || this.pads.held(action === 'pause' ? START : this.padFor[action]);
  }
  /** Gives a key to an action; whoever had it gets this action's old one. */
  assign(action: Action, code: string): void {
    for (const a of Object.keys(this.keysFor) as Action[]) {
      if (a === action || !this.keysFor[a].includes(code)) continue;
      const rest = this.keysFor[a].filter((c) => c !== code);
      this.keysFor[a] = rest.length ? rest : [this.keysFor[action][0]];
    }
    this.keysFor[action] = [code];
  }

  /** The same with the buttons of a controller. */
  assignPad(action: keyof PadKeys, button: number): void {
    for (const a of Object.keys(this.padFor) as (keyof PadKeys)[]) if (a !== action && this.padFor[a] === button) this.padFor[a] = this.padFor[action];
    this.padFor[action] = button;
  }

  aim(out: THREE.Vector3): THREE.Vector3 {
    const c = Math.cos(this.elevation);
    return out.set(Math.cos(this.azimuth) * c, Math.sin(this.azimuth) * c, Math.sin(this.elevation));
  }
  aimAt(dir: THREE.Vector3): void {
    this.azimuth = Math.atan2(dir.y, dir.x);
    this.elevation = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(dir.z, -1, 1)), -this.steepest, this.steepest);
  }
  /** Keeps the mouse within an angle of the nose, so "behind" never flips from side to side. */
  leash(nose: THREE.Vector3, angle: number): void {
    const a = this.aim(new THREE.Vector3()), off = a.angleTo(nose);
    if (off <= angle) return;
    const axis = nose.clone().cross(a);
    if (axis.lengthSq() < 1e-8) axis.set(0, 0, 1);
    this.aimAt(nose.clone().applyAxisAngle(axis.normalize(), angle));
  }

  private tilt = { x: 0, y: 0, again: 0 };
  /** The gamepad outside the flight. */
  menuPad(): MenuPad {
    const out: MenuPad = { x: 0, y: 0, ok: false, back: false, start: false, page: 0 }, side = { x: 0, y: 0 };
    const { pads } = this;
    pads.poll();
    const now = (b: number) => pads.fresh.includes(b), held = (b: number) => (pads.held(b) ? 1 : 0), stick = (v: number) => (Math.abs(v) > 0.5 ? Math.sign(v) : 0);
    side.x = held(15) - held(14) || stick(pads.sticks.lx);
    side.y = held(13) - held(12) || stick(pads.sticks.ly);
    out.ok = now(pads.yes);
    out.back = now(1 - pads.yes);
    out.start = now(START);
    out.page = (now(5) ? 1 : 0) - (now(4) ? 1 : 0);
    // Once, and again and again after a while.
    const t = this.tilt, time = performance.now(), fresh = side.x !== t.x || side.y !== t.y;
    if ((side.x || side.y) && (fresh || time > t.again)) {
      out.x = side.x;
      out.y = side.y;
      t.again = time + (fresh ? 380 : 130);
    }
    t.x = side.x;
    t.y = side.y;
    return out;
  }

  read(dt: number): PlayerInput {
    this.pads.poll();
    const { fresh, sticks: pad } = this.pads;
    if (fresh.includes(START)) this.onAction?.('pause');
    for (const a of Object.keys(this.padFor) as (keyof PadKeys)[]) if (fresh.includes(this.padFor[a])) this.onAction?.(a);
    const k = (a: Action) => (this.held(a) ? 1 : 0);
    let pitch = k('pitchUp') - k('pitchDown'); // stick back = nose up
    let roll = k('rollR') - k('rollL');
    let yaw = k('rudderR') - k('rudderL');
    let throttle = k('boost') - k('brake');
    const { x, y } = this.touch;
    if (Math.hypot(x, y) > 0.06) this.push(x, y, TOUCH_TURN * dt);
    const fire = this.buttons.has(0) || !!k('fire');
    const zoom = this.buttons.has(2) || !!k('zoom');
    if (this.direct) {
      roll += pad.lx;
      pitch += pad.ly * (this.invert ? -1 : 1);
      yaw += pad.rx;
      throttle -= pad.ry;
    } else {
      this.push(pad.lx, pad.ly, (TOUCH_TURN * this.padTurn * dt) / this.sensitivity);
      this.push(pad.rx, pad.ry, (TOUCH_TURN * 0.35 * this.padTurn * dt) / this.sensitivity);
    }
    const a = 1 - Math.exp(-dt * 9), s = this.smooth;
    s.pitch += (clamp(pitch) - s.pitch) * a;
    s.roll += (clamp(roll) - s.roll) * a;
    s.yaw += (clamp(yaw) - s.yaw) * a;
    return { ...s, stick: pitch !== 0 || roll !== 0, throttle: clamp(throttle), fire, zoom };
  }
}
