// Controllers, by cable or Bluetooth: which one is in use, where its buttons are, what is written on them, and its vibration.
// Everything here is numbered as in the browsers' "standard" layout: 0–3 the four buttons (bottom, right, left, top), 4–5 shoulders,
// 6–7 triggers, 8–9 the small ones in the middle, 10–11 the sticks pressed, 12–15 the cross (up, down, left, right).
export const START = 9;
const LABELS = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS', 'RS', '↑', '↓', '←', '→', 'Xbox'],
  sony: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Create', 'Options', 'L3', 'R3', '↑', '↓', '←', '→', 'PS', 'Touchpad'],
  nintendo: ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'LS', 'RS', '↑', '↓', '←', '→', 'Home'],
};
type Brand = keyof typeof LABELS;
/** Chrome writes "Vendor: 054c", Firefox "54c-ce6-…". */
const brandOf = (id: string): Brand => (/\b0?54c\b|dualsense|dualshock|playstation/i.test(id) ? 'sony' : /\b0?57e\b|nintendo|joy-?con|switch/i.test(id) ? 'nintendo' : 'xbox');
/** Sony's own order, when the browser doesn't know the controller: where each standard button is. */
const SONY_RAW = [1, 2, 0, 3, 4, 5, 6, 7, 8, 9, 10, 11, -1, -1, -1, -1, 12, 13];
/** Sticks at rest are never quite in the middle, and worn ones less so. */
export const DEAD = 0.14;

export interface Sticks { lx: number; ly: number; rx: number; ry: number; lt: number; rt: number }

/** The cross of a controller that the browser doesn't know: one axis, clockwise from -1 (up), and beyond 1 or exactly 0 at rest. */
function hat(v: number | undefined, way: number): number {
  if (v === undefined || v === 0 || v > 1.05 || v < -1.05) return 0;
  const n = Math.round((v + 1) * 3.5);
  return [n === 7 || n <= 1, n >= 3 && n <= 5, n >= 5, n >= 1 && n <= 3][way] ? 1 : 0;
}
function valuesOf(gp: Gamepad): number[] {
  const known = gp.mapping === 'standard', order = !known && brandOf(gp.id) === 'sony' ? SONY_RAW : null;
  return Array.from({ length: 18 }, (_, i) => {
    const b = gp.buttons[order ? order[i] : i], v = b ? b.value || (b.pressed ? 1 : 0) : 0; // triggers count as pressed long before they are all the way down
    return !known && i >= 12 && i <= 15 ? Math.max(order ? 0 : v, hat(gp.axes[9], i - 12)) : v;
  });
}
/** From 0 at the edge of the dead zone, whatever the direction. */
function lean(x = 0, y = 0, dead = DEAD): [number, number] {
  const far = Math.hypot(x, y);
  if (!(far > dead)) return [0, 0];
  const k = Math.min(1, (far - dead) / (0.97 - dead)) / far;
  return [x * k, y * k];
}

export class Pads {
  /** It was the last thing touched: not the mouse nor the screen. */
  inUse = false;
  vibrate = true;
  /** How far a stick has to move before it counts, 0..1. */
  dead = DEAD;
  /** The sticks as they are, without that: x and y of the left one, and of the right one. */
  raw: number[] = [0, 0, 0, 0];
  readonly sticks: Sticks = { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0 };
  /** Buttons just pressed, in the last `poll`. */
  fresh: number[] = [];
  /** Another device is in use, or a controller of another make. */
  onChange?: () => void;
  onNote?: (what: 'on' | 'off', name: string) => void;
  /** Out of battery or out of reach while it was in use. */
  onLost?: () => void;
  private at: number | null = null;
  private id = '';
  /** Of each controller by itself: many systems show one twice, or others that don't exist. */
  private was = new Map<number, boolean[]>();
  private down: boolean[] = [];
  private values: number[] = [];
  private shaking = { until: 0, force: 0 };

  constructor() {
    window.addEventListener('gamepadconnected', (e) => this.onNote?.('on', nameOf(e.gamepad.id)));
    window.addEventListener('gamepaddisconnected', (e) => {
      this.was.delete(e.gamepad.index);
      if (e.gamepad.index !== this.at) return;
      const used = this.inUse;
      this.release();
      this.at = null;
      this.onNote?.('off', nameOf(e.gamepad.id));
      this.use(false);
      if (used) this.onLost?.();
      this.onChange?.();
    });
  }

  /** The name of the one in use, if any. */
  get name(): string {
    return this.at === null ? '' : nameOf(this.id);
  }
  /** What is written on a button. */
  label(i: number): string {
    return LABELS[brandOf(this.id)][i] ?? (i < 0 ? '—' : String(i));
  }
  /** Yes and no in the menus: A and B, wherever they are. */
  get yes(): number {
    return brandOf(this.id) === 'nintendo' ? 1 : 0;
  }
  held(i: number): boolean {
    return !!this.down[i];
  }
  /** How far down a button is, 0..1: triggers can be pressed halfway. */
  value(i: number): number {
    return this.values[i] ?? 0;
  }

  use(on: boolean): void {
    if (this.inUse === on) return;
    this.inUse = on;
    this.onChange?.();
  }

  /** Looks at all of them; the last one with a button pressed is the one that counts. */
  poll(): void {
    this.fresh = [];
    let mine: { gp: Gamepad; values: number[] } | null = null;
    for (const gp of navigator.getGamepads?.() ?? []) {
      if (!gp?.connected) continue;
      const values = valuesOf(gp), now = values.map((v) => v > 0.3), was = this.was.get(gp.index), fresh = now.flatMap((d, i) => (d && !was?.[i] ? [i] : []));
      this.was.set(gp.index, now);
      // The axes of an unknown device may rest anywhere: only its buttons tell that somebody has it.
      const moved = gp.mapping === 'standard' && Math.max(...gp.axes.slice(0, 4).map(Math.abs)) > 0.5;
      if (fresh.length || (moved && this.at === null)) this.take(gp);
      if (gp.index !== this.at) continue;
      mine = { gp, values };
      this.fresh = fresh;
      if (fresh.length || moved) this.use(true);
    }
    if (!mine) return this.release();
    const { gp, values } = mine, s = this.sticks, far = gp.mapping !== 'standard' && brandOf(gp.id) === 'sony' ? 5 : 3;
    this.down = values.map((v) => v > 0.3);
    this.values = values;
    this.raw = [gp.axes[0] ?? 0, gp.axes[1] ?? 0, gp.axes[2] ?? 0, gp.axes[far] ?? 0];
    [s.lx, s.ly] = lean(this.raw[0], this.raw[1], this.dead);
    [s.rx, s.ry] = lean(this.raw[2], this.raw[3], this.dead);
    s.lt = values[6];
    s.rt = values[7];
  }
  private take(gp: Gamepad): void {
    if (this.at === gp.index && this.id === gp.id) return;
    this.at = gp.index;
    this.id = gp.id;
    this.onChange?.();
  }
  private release(): void {
    this.down = [];
    this.values = [];
    this.raw = [0, 0, 0, 0];
    this.fresh = [];
    Object.assign(this.sticks, { lx: 0, ly: 0, rx: 0, ry: 0, lt: 0, rt: 0 });
  }

  /** `heavy` and `light`, the two motors: 0..1. A weak shake doesn't cut short a strong one. */
  shake(heavy: number, light: number, ms: number): void {
    const now = performance.now(), force = heavy + light, s = this.shaking;
    if (!this.vibrate || !this.inUse || this.at === null || (now < s.until && force <= s.force)) return;
    const motor = navigator.getGamepads()[this.at]?.vibrationActuator;
    if (!motor?.playEffect) return;
    s.until = now + ms;
    s.force = force;
    motor.playEffect('dual-rumble', { duration: ms, strongMagnitude: heavy, weakMagnitude: light }).catch(() => {});
  }
}

const nameOf = (id: string): string => id.replace(/\s*\(.*$/, '').replace(/^[0-9a-f]{1,4}-[0-9a-f]{1,4}-/i, '').trim() || 'Gamepad';
