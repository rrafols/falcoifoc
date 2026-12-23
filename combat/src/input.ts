// Keyboard, mouse (pointer lock) and gamepad.
import * as THREE from 'three';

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

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

export class Input {
  sensitivity = 1;
  /** Where the mouse points in the world: azimuth (radians from east) and elevation. */
  azimuth = 0;
  elevation = 0;
  /** Field of view relative to normal, so aiming slows down when zoomed in. */
  zoomFactor = 1;
  /** Steepest direction the mouse can point to (radians). */
  steepest = 1.45;
  onKey?: (code: string) => void;
  onLock?: (locked: boolean) => void;
  private keys = new Set<string>();
  private buttons = new Set<number>();
  private pad: boolean[] = [];
  private smooth = { pitch: 0, roll: 0, yaw: 0 };

  constructor(private element: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (!this.keys.has(e.code) && !e.repeat) this.onKey?.(e.code);
      this.keys.add(e.code);
      if (e.code.startsWith('Arrow') || ['Space', 'Tab'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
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
      const k = 0.0021 * this.sensitivity * this.zoomFactor;
      this.azimuth -= (e.movementX * k) / Math.max(0.3, Math.cos(this.elevation));
      this.elevation = THREE.MathUtils.clamp(this.elevation - e.movementY * k, -this.steepest, this.steepest);
    });
    document.addEventListener('pointerlockchange', () => {
      this.buttons.clear();
      this.onLock?.(this.locked);
    });
  }

  get locked(): boolean {
    return document.pointerLockElement === this.element;
  }
  lock(): void {
    // Refused without a recent click, or just after Esc: the keyboard works meanwhile.
    void Promise.resolve(this.element.requestPointerLock() as unknown).catch(() => {});
  }
  held(code: string): boolean {
    return this.keys.has(code);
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

  read(dt: number): PlayerInput {
    const k = (...codes: string[]) => (codes.some((c) => this.keys.has(c)) ? 1 : 0);
    let pitch = k('ArrowDown') - k('ArrowUp'); // stick back = nose up
    let roll = k('ArrowRight', 'KeyD') - k('ArrowLeft', 'KeyA');
    let yaw = k('KeyE') - k('KeyQ');
    let throttle = k('KeyW', 'Equal', 'NumpadAdd') - k('KeyS', 'Minus', 'NumpadSubtract');
    let fire = this.buttons.has(0) || !!k('Space');
    let zoom = this.buttons.has(2) || !!k('KeyZ');
    for (const gp of navigator.getGamepads?.() ?? []) {
      if (!gp) continue;
      const dz = (v: number | undefined) => (Math.abs(v ?? 0) < 0.12 ? 0 : v!);
      roll += dz(gp.axes[0]);
      pitch += dz(gp.axes[1]);
      yaw += dz(gp.axes[2]);
      throttle -= dz(gp.axes[3]);
      fire ||= (gp.buttons[7]?.value ?? 0) > 0.3;
      zoom ||= (gp.buttons[6]?.value ?? 0) > 0.3;
      // A = missile (or bomb), B = camera, X = next target.
      (['KeyF', 'KeyC', 'Tab'] as const).forEach((code, i) => {
        const down = !!gp.buttons[i]?.pressed;
        if (down && !this.pad[i]) this.onKey?.(code);
        this.pad[i] = down;
      });
    }
    const a = 1 - Math.exp(-dt * 9), s = this.smooth;
    s.pitch += (clamp(pitch) - s.pitch) * a;
    s.roll += (clamp(roll) - s.roll) * a;
    s.yaw += (clamp(yaw) - s.yaw) * a;
    return { ...s, stick: pitch !== 0 || roll !== 0, throttle: clamp(throttle), fire, zoom };
  }
}
