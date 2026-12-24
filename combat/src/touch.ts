// Controls on the screen, for phones and tablets: a stick under the left thumb, buttons under the right one.
import type { Action, Input } from './input';

/** How far the stick goes (px). */
const REACH = 52;
type Hold = 'fire' | 'boost' | 'brake';

const ICONS: Record<string, string> = {
  fire: '<circle cx="12" cy="12" r="6.5"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/>',
  missile: '<path d="M12 2.5c2.4 2.6 3 5 3 8V17H9v-6.5c0-3 .6-5.4 3-8zM9 12.5 5.5 17v2.5L9 18M15 12.5l3.5 4.5v2.5L15 18M12 19.5V22"/>',
  boost: '<path d="m5 12 7-7 7 7M5 19l7-7 7 7"/>',
  brake: '<path d="m5 5 7 7 7-7M5 12l7 7 7-7"/>',
  next: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/><circle cx="12" cy="12" r="2.5"/>',
  view: '<path d="M4 7h4l1.5-2.5h5L16 7h4v12H4z"/><circle cx="12" cy="13" r="3.5"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
};

export class TouchControls {
  readonly root = document.createElement('div');
  private stick = document.createElement('div');
  private knob = document.createElement('i');
  private stickBy: number | null = null;
  private from = { x: 0, y: 0 };

  /** `tap`: something else wants the touch (the kill camera is on), and it does nothing more. */
  constructor(private input: Input, private names: Record<string, () => string>, private act: (a: Action) => void, tap: () => boolean) {
    const { root, stick } = this;
    root.id = 'touch';
    root.hidden = true;
    const area = document.createElement('div');
    area.className = 'area';
    stick.className = 'stick';
    stick.appendChild(this.knob);
    root.append(area, stick);
    // Before anything else, and without the mouse events that browsers make up after a touch.
    root.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (tap()) e.stopPropagation();
    }, true);
    for (const type of ['touchstart', 'touchmove', 'contextmenu']) root.addEventListener(type, (e) => e.preventDefault(), { passive: false });

    // The stick is wherever the thumb lands.
    area.addEventListener('pointerdown', (e) => {
      if (this.stickBy !== null) return;
      this.stickBy = e.pointerId;
      area.setPointerCapture(e.pointerId);
      this.from = { x: e.clientX, y: e.clientY };
      stick.style.left = `${e.clientX}px`;
      stick.style.top = `${e.clientY}px`;
      stick.style.bottom = 'auto';
      stick.classList.add('on');
      this.lean(0, 0);
    });
    area.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.stickBy) this.lean((e.clientX - this.from.x) / REACH, (e.clientY - this.from.y) / REACH);
    });
    area.addEventListener('lostpointercapture', (e) => {
      if (e.pointerId === this.stickBy) this.drop();
    });

    this.hold('fire', true);
    this.hold('boost');
    this.hold('brake');
    for (const a of ['missile', 'view', 'pause'] as const) this.button(a).addEventListener('pointerdown', () => this.act(a));
    // A tap takes the next enemy; held, the view turns to it.
    const next = this.button('next');
    let since = 0;
    next.addEventListener('pointerdown', (e) => {
      next.setPointerCapture(e.pointerId);
      since = performance.now();
      this.input.touch.look = true;
    });
    next.addEventListener('lostpointercapture', () => {
      this.input.touch.look = false;
      if (performance.now() - since < 250) this.act('next');
    });
    this.label();
  }

  /** In the language of the page. */
  label(): void {
    for (const el of this.root.querySelectorAll<HTMLElement>('button')) el.setAttribute('aria-label', this.names[el.classList[0]]());
  }
  show(on: boolean, missiles = true, bombs = false, gunner = false): void {
    const missile = this.root.querySelector<HTMLElement>('.missile')!;
    missile.hidden = !missiles;
    missile.classList.toggle('bomb', bombs);
    for (const a of ['boost', 'brake']) this.root.querySelector<HTMLElement>(`.${a}`)!.hidden = gunner;
    if (this.root.hidden !== on) return;
    this.root.hidden = !on;
    if (!on) {
      this.drop();
      Object.assign(this.input.touch, { fire: false, boost: false, brake: false, look: false });
    }
  }

  private button(name: string): HTMLButtonElement {
    const el = document.createElement('button');
    el.className = name;
    el.tabIndex = -1;
    el.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;
    this.root.appendChild(el);
    return el;
  }
  /** On while pressed; `steers`: sliding the thumb aims, too. */
  private hold(name: Hold, steers = false): void {
    const el = this.button(name);
    let x = 0, y = 0;
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      this.input.touch[name] = true;
      el.classList.add('on');
      [x, y] = [e.clientX, e.clientY];
    });
    el.addEventListener('pointermove', (e) => {
      if (!steers || !el.hasPointerCapture(e.pointerId)) return;
      this.input.turn((e.clientX - x) * 1.6, (e.clientY - y) * 1.6);
      [x, y] = [e.clientX, e.clientY];
    });
    el.addEventListener('lostpointercapture', () => {
      this.input.touch[name] = false;
      el.classList.remove('on');
    });
  }
  private lean(x: number, y: number): void {
    const r = Math.hypot(x, y), k = r > 1 ? 1 / r : 1;
    this.input.touch.x = x * k;
    this.input.touch.y = y * k;
    this.knob.style.transform = `translate(${x * k * REACH}px, ${y * k * REACH}px)`;
  }
  private drop(): void {
    this.stickBy = null;
    this.lean(0, 0);
    this.stick.classList.remove('on');
    this.stick.removeAttribute('style');
  }
}

/** Room taken by the notch and the rounded corners, left and right (px). */
export function notch(): { left: number; right: number } {
  // env() can't be read directly, but the properties made from it can (index.html).
  const s = getComputedStyle(document.documentElement);
  return { left: parseFloat(s.getPropertyValue('--notch-left')) || 0, right: parseFloat(s.getPropertyValue('--notch-right')) || 0 };
}

/** Full screen and sideways, where the phone allows it; only after a touch. */
export function wholeScreen(): void {
  const page = document.documentElement;
  if (document.fullscreenElement || !page.requestFullscreen) return;
  page.requestFullscreen({ navigationUI: 'hide' }).then(() => (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape')).catch(() => {});
}
