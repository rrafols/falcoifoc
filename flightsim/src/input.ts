// Keyboard, mouse (pointer lock) and gamepad, merged into one control state.

export interface ControlState {
  pitch: number; // -1..1, +1 = nose up
  roll: number; // -1..1, +1 = roll right
  yaw: number; // -1..1, +1 = nose right
  throttleDelta: number; // -1..1 per second
  /** 0 = off, 1 = turbo (Shift / pad A), 2 = super turbo ×32 (Space / pad B); each key toggles its level. */
  boost: 0 | 1 | 2;
}

export class Input {
  invertPitch = false;
  private keys = new Set<string>();
  private mouse = { x: 0, y: 0 }; // virtual stick from mouse movement, -1..1
  /** Latched turbo level: Shift / Space (pad A / B) switch it on, the same key again switches it off. */
  boost: 0 | 1 | 2 = 0;
  private padPressed = [false, false];
  private smoothed: ControlState = { pitch: 0, roll: 0, yaw: 0, throttleDelta: 0, boost: 0 };
  onKey?: (code: string) => void;

  constructor(private element: HTMLElement) {
    window.addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (!this.keys.has(e.code)) {
        if (e.code === 'Space') this.toggleBoost(2);
        else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.toggleBoost(1);
        this.onKey?.(e.code);
      }
      this.keys.add(e.code);
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    element.addEventListener('click', () => {
      if (document.pointerLockElement !== element) void element.requestPointerLock();
    });
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== element) return;
      this.mouse.x = clamp(this.mouse.x + e.movementX / 250);
      this.mouse.y = clamp(this.mouse.y + e.movementY / 250);
    });
    document.addEventListener('pointerlockchange', () => {
      this.mouse.x = this.mouse.y = 0;
    });
  }

  toggleBoost(level: 1 | 2): void {
    this.boost = this.boost === level ? 0 : level;
  }

  get mouseFlying(): boolean {
    return document.pointerLockElement === this.element;
  }

  read(dt: number): ControlState {
    const k = (c: string) => (this.keys.has(c) ? 1 : 0);
    // Flight-stick convention: arrow Up pushes the nose down.
    let pitch = k('ArrowDown') - k('ArrowUp');
    let roll = k('ArrowRight') - k('ArrowLeft') + k('KeyD') - k('KeyA');
    let yaw = k('KeyE') - k('KeyQ');
    let throttleDelta = k('KeyW') + k('Equal') + k('NumpadAdd') - k('KeyS') - k('Minus') - k('NumpadSubtract');

    if (this.mouseFlying) {
      pitch += this.mouse.y; // pull the mouse back = nose up
      roll += this.mouse.x;
      // Self-centring stick.
      const decay = Math.exp(-dt * 1.5);
      this.mouse.x *= decay;
      this.mouse.y *= decay;
    }

    for (const gp of navigator.getGamepads?.() ?? []) {
      if (!gp) continue;
      const dz = (v: number) => (Math.abs(v) < 0.12 ? 0 : v);
      roll += dz(gp.axes[0] ?? 0);
      pitch += dz(gp.axes[1] ?? 0); // stick back = nose up
      yaw += dz(gp.axes[2] ?? 0);
      throttleDelta += (gp.buttons[7]?.value ?? 0) - (gp.buttons[6]?.value ?? 0);
      // A / B toggle like Shift / Space (on the press edge).
      for (const [i, level] of [[0, 1], [1, 2]] as const) {
        const down = !!gp.buttons[i]?.pressed;
        if (down && !this.padPressed[i]) this.toggleBoost(level);
        this.padPressed[i] = down;
      }
    }

    if (this.invertPitch) pitch = -pitch;
    // Ease keyboard steps so the aircraft doesn't jerk.
    const a = 1 - Math.exp(-dt * 8);
    const s = this.smoothed;
    s.pitch += (clamp(pitch) - s.pitch) * a;
    s.roll += (clamp(roll) - s.roll) * a;
    s.yaw += (clamp(yaw) - s.yaw) * a;
    s.throttleDelta = clamp(throttleDelta);
    s.boost = this.boost;
    return s;
  }
}

const clamp = (v: number) => Math.max(-1, Math.min(1, v));
