// The page of the controls: ready-made layouts for controllers and keys, each button and key by itself, and how sensitive
// everything is. Controllers have one layout for arcade flight and another for realistic flight, where the same buttons ask for other things.
import { START } from './gamepad';
import { DEFAULT_KEYS, DEFAULT_PAD, keyName, type Action, type Input, type Keys, type PadKeys, type RightStick } from './input';
import { t } from './i18n';

/** What a controller does in flight. */
export interface Scheme {
  /** The left stick rolls and pulls; otherwise it points where to fly. */
  direct: boolean;
  right: RightStick;
  buttons: PadKeys;
}
export type Flight = 'arcade' | 'real';
/** What is kept: a layout of the list, or `own`, which isn't lost when another one is chosen. */
export interface KeptPad { layout: string; own: Scheme | null }
export interface KeptKeys { layout: string; own: Keys | null }

const TRIGGERS: PadKeys = { fire: 0, missile: 1, boost: 7, brake: 6, next: 3, look: 2, view: 11, zoom: 10, around: -1, rudderL: 4, rudderR: 5, pitchUp: 13, pitchDown: 12, rollL: 14, rollR: 15 };
interface Layout { id: string; name: () => string; about: (real: boolean) => string; scheme: Scheme }
export const LAYOUTS: Layout[] = [
  { id: 'aim', name: () => t('Point and fly'), about: () => t('The left stick points where you want to fly, and the right one aims finely. The right trigger fires. The easiest.'), scheme: { direct: false, right: 'aim', buttons: DEFAULT_PAD } },
  { id: 'triggers', name: () => t('Speed on the triggers'), about: (real) => (real ? t('The left stick points where you want to fly. The triggers open and close the throttle, the shoulder buttons are the rudder and the right stick looks round.') : t('The left stick points where you want to fly. The triggers boost and brake, the shoulder buttons turn flat and the right stick looks round.')), scheme: { direct: false, right: 'look', buttons: TRIGGERS } },
  { id: 'pilot', name: () => t('Roll and pull'), about: (real) => (real ? t('The same buttons, but the left stick is the aircraft’s: it rolls and pulls. Pull too hard and you stall.') : t('The same buttons, but the left stick is the aircraft’s: it rolls and pulls, for loops and rolls.')), scheme: { direct: true, right: 'look', buttons: TRIGGERS } },
  { id: 'rudder', name: () => t('Stick and rudder'), about: () => t('The left stick rolls and pulls, and the right one is rudder and throttle. The right trigger fires.'), scheme: { direct: true, right: 'rudder', buttons: DEFAULT_PAD } },
];
interface KeyLayout { id: string; name: () => string; about: () => string; keys: Keys }
export const KEY_LAYOUTS: KeyLayout[] = [
  { id: 'mouse', name: () => t('Mouse and left hand'), about: () => t('The mouse points where you want to fly; speed, turns and the rest round W A S D.'), keys: DEFAULT_KEYS },
  {
    id: 'left', name: () => t('Mouse in the left hand'), about: () => t('The same for the right hand, round I J K L.'),
    keys: { ...DEFAULT_KEYS, missile: ['KeyH'], zoom: ['KeyN'], boost: ['KeyI'], brake: ['KeyK'], next: ['KeyY'], look: ['KeyM'], view: ['KeyP'], around: ['ShiftRight'], rudderL: ['KeyU'], rudderR: ['KeyO'], rollL: ['KeyJ', 'ArrowLeft'], rollR: ['KeyL', 'ArrowRight'], pause: ['Backspace'] },
  },
  {
    id: 'keys', name: () => t('Keys only'), about: () => t('Without a mouse: W and S lower and raise the nose, A and D roll, Shift and X for speed.'),
    keys: { ...DEFAULT_KEYS, boost: ['ShiftLeft', 'ShiftRight'], brake: ['KeyX'], around: ['KeyG'], pitchUp: ['KeyS', 'ArrowDown'], pitchDown: ['KeyW', 'ArrowUp'], rollL: ['KeyA', 'ArrowLeft'], rollR: ['KeyD', 'ArrowRight'] },
  },
];

const copy = <T>(v: T): T => structuredClone(v);
const RIGHTS: RightStick[] = ['aim', 'look', 'rudder'];
/** What was kept may be from another version, or broken. */
export function cleanPad(kept: unknown): KeptPad {
  const k = (kept ?? {}) as Partial<KeptPad>, own = k.own as Partial<Scheme> | null | undefined;
  let mine: Scheme | null = null;
  if (own && typeof own === 'object') {
    const buttons = { ...DEFAULT_PAD };
    for (const a of Object.keys(buttons) as (keyof PadKeys)[]) { const b = own.buttons?.[a]; if (Number.isInteger(b) && b! >= -1 && b! < 18 && b !== START) buttons[a] = b!; }
    mine = { direct: !!own.direct, right: RIGHTS.includes(own.right!) ? own.right! : 'aim', buttons };
  }
  return { layout: LAYOUTS.some((l) => l.id === k.layout) || (k.layout === 'own' && mine) ? k.layout! : 'aim', own: mine };
}
/** `old`: the keys as they were kept before there were layouts. */
export function cleanKeys(layout: unknown, old: unknown): KeptKeys {
  const keys = old && typeof old === 'object' ? (old as Partial<Keys>) : {}, own = copy(DEFAULT_KEYS);
  let some = false;
  for (const a of Object.keys(own) as Action[]) { const k = keys[a]; if (Array.isArray(k) && k.length && k.every((c) => typeof c === 'string')) { own[a] = k; some = true; } }
  const known = KEY_LAYOUTS.some((l) => l.id === layout);
  return { layout: known ? (layout as string) : some ? 'own' : 'mouse', own: some ? own : null };
}
export const schemeOf = (k: KeptPad): Scheme => (k.layout === 'own' && k.own) || (LAYOUTS.find((l) => l.id === k.layout) ?? LAYOUTS[0]).scheme;
export const keysOf = (k: KeptKeys): Keys => (k.layout === 'own' && k.own) || (KEY_LAYOUTS.find((l) => l.id === k.layout) ?? KEY_LAYOUTS[0]).keys;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
interface Host {
  input: Input;
  actions: [Action, string][];
  kept: { pads: Record<Flight, KeptPad>; keys: KeptKeys };
  /** How the next battle will be flown. */
  flight: () => Flight;
  /** Something has changed: to be kept, and used. */
  changed: () => void;
}
export class ControlsPage {
  private asking: Action | null = null; // waiting for its new key
  private askingPad: keyof PadKeys | null = null; // or its new button
  private tab: 'pad' | 'keys' = 'keys';
  private flight: Flight = 'arcade';
  private back: Element | null = null;
  constructor(private h: Host) {
    for (const id of ['pad', 'keys'] as const) $(`k-tab-${id}`).onclick = () => this.show(id);
    for (const f of ['arcade', 'real'] as const) $(`k-${f}`).onclick = () => { this.flight = f; this.calm(); this.draw(); };
    $('k-direct').onchange = () => this.change((s) => (s.direct = $<HTMLSelectElement>('k-direct').value === 'roll'));
    $('k-right').onchange = () => this.change((s) => (s.right = $<HTMLSelectElement>('k-right').value as RightStick));
    $('k-close').onclick = () => this.close();
    // Before the game or the page sees it.
    window.addEventListener('keydown', (e) => this.key(e), true);
  }
  get open(): boolean {
    return !$('controls-page').hidden;
  }
  get waiting(): boolean {
    return this.askingPad !== null;
  }
  start(): void {
    this.back = document.activeElement;
    this.flight = this.h.flight();
    $('controls-page').hidden = false;
    this.show(this.h.input.pads.inUse ? 'pad' : 'keys');
    $(`k-tab-${this.tab}`).focus();
  }
  close(): void {
    this.calm();
    $('controls-page').hidden = true;
    (this.back as HTMLElement | null)?.focus?.();
  }
  show(tab: 'pad' | 'keys'): void {
    this.tab = tab;
    this.calm();
    for (const id of ['pad', 'keys'] as const) { $(`k-${id}-tab`).hidden = id !== tab; $(`k-tab-${id}`).setAttribute('aria-pressed', String(id === tab)); }
    this.draw();
  }
  private calm(): void {
    this.asking = this.askingPad = null;
  }
  private get pad(): KeptPad {
    return this.h.kept.pads[this.flight];
  }
  /** Changes the player's own layout: that of now, if it was another one. */
  private change(how: (s: Scheme) => void): void {
    const own = copy(schemeOf(this.pad));
    how(own);
    Object.assign(this.pad, { layout: 'own', own });
    this.h.changed();
    this.draw();
  }
  private key(e: KeyboardEvent): void {
    if (this.askingPad) {
      this.askingPad = null;
      this.draw();
      if (e.code === 'Escape') return e.stopImmediatePropagation();
    }
    if (!this.asking) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.code !== 'Escape' && e.code) {
      const { input, kept } = this.h;
      input.keysFor = copy(keysOf(kept.keys));
      input.assign(this.asking, e.code);
      Object.assign(kept.keys, { layout: 'own', own: input.keysFor });
      this.h.changed();
    }
    this.asking = null;
    this.draw();
  }
  /** A button for the action that waits for one; Start leaves it as it was. */
  takeButton(): void {
    const [b] = this.h.input.pads.fresh, a = this.askingPad;
    if (!a || b === undefined) return;
    this.askingPad = null;
    if (b === START) return this.draw();
    this.change(({ buttons }) => {
      // Whoever had it gets this action's old one.
      for (const other of Object.keys(buttons) as (keyof PadKeys)[]) if (other !== a && buttons[other] === b) buttons[other] = buttons[a];
      buttons[a] = b;
    });
  }

  /** What an action is called: in realistic flight the throttle stays where it is left, and there are no missiles. */
  name(a: Action, flight: Flight | 'both'): string {
    if (a === 'boost') return flight === 'real' ? t('Throttle up') : flight === 'both' ? t('Boost, or throttle up') : t('Boost');
    if (a === 'brake') return flight === 'real' ? t('Throttle down') : flight === 'both' ? t('Brake, or throttle down') : t('Brake');
    if (a === 'missile') return flight === 'real' ? t('Bomb or torpedo') : flight === 'both' ? t('Missile, bomb or torpedo') : t('Missile');
    return t(this.h.actions.find(([id]) => id === a)![1]);
  }
  private cards(box: HTMLElement, list: { id: string; name: string; about: string }[], now: string, pick: (id: string) => void): void {
    const had = box.contains(document.activeElement);
    box.replaceChildren(...list.map(({ id, name, about }) => {
      const el = document.createElement('button'), b = document.createElement('b'), small = document.createElement('small');
      b.textContent = name;
      small.textContent = about;
      el.append(b, small);
      el.dataset.layout = id;
      el.setAttribute('role', 'radio');
      el.setAttribute('aria-checked', String(id === now));
      el.onclick = () => pick(id);
      return el;
    }));
    if (had) box.querySelector<HTMLElement>('[aria-checked=true]')?.focus();
  }
  draw(): void {
    const { input, actions, kept } = this.h, { pads } = input, real = this.flight === 'real', scheme = schemeOf(this.pad), mine = { id: 'own', name: t('Your own'), about: t('As you have changed it below.') };
    for (const f of ['arcade', 'real'] as const) $(`k-${f}`).setAttribute('aria-pressed', String(this.flight === f));
    $('k-flight-text').textContent = real
      ? t('In realistic flight the throttle stays where you leave it; fully open, pressing on gives emergency power. The aim has no help.')
      : t('In arcade flight, boost lasts while you hold it and its bar lasts, and brake lets you turn tighter.');
    $('pad-name').textContent = pads.name || t('Connect it to the computer by Bluetooth or cable, and press any of its buttons.');
    this.cards($('k-layouts'), [...LAYOUTS.map((l) => ({ id: l.id, name: l.name(), about: l.about(real) })), ...(this.pad.own ? [mine] : [])], this.pad.layout, (layout) => {
      this.pad.layout = layout;
      this.calm();
      this.h.changed();
      this.draw();
    });
    $<HTMLSelectElement>('k-direct').value = scheme.direct ? 'roll' : 'aim';
    $<HTMLSelectElement>('k-right').value = scheme.right;
    $('k-help-row').hidden = real;
    const row = (box: string, a: Action, name: string, value: string, waiting: boolean, ask: () => void) => {
      const el = document.createElement('button'), span = document.createElement('span'), kbd = document.createElement('kbd');
      span.textContent = name;
      kbd.textContent = value;
      el.append(span, kbd);
      el.dataset.action = a;
      el.setAttribute('aria-pressed', String(waiting));
      el.onclick = () => { ask(); this.draw(); };
      return el;
    };
    const fill = (id: string, rows: HTMLElement[]) => {
      const had = (document.activeElement as HTMLElement | null)?.closest(`#${id}`) ? (document.activeElement as HTMLElement).dataset.action : null;
      $(id).replaceChildren(...rows);
      if (had) rows.find((r) => r.dataset.action === had)?.focus();
    };
    fill('pad-keys', actions.flatMap(([a]) => (a === 'pause' ? [] : [row('pad-keys', a, this.name(a, this.flight), this.askingPad === a ? t('Press a button') : pads.label(scheme.buttons[a]), this.askingPad === a, () => { this.askingPad = a; })])));
    this.cards($('k-key-layouts'), [...KEY_LAYOUTS.map((l) => ({ id: l.id, name: l.name(), about: l.about() })), ...(kept.keys.own ? [mine] : [])], kept.keys.layout, (layout) => {
      kept.keys.layout = layout;
      this.calm();
      this.h.changed();
      this.draw();
    });
    const keys = keysOf(kept.keys);
    fill('keys', actions.map(([a]) => row('keys', a, this.name(a, 'both'), this.asking === a ? t('Press a key') : [...new Set(keys[a].map(keyName))].join(' / '), this.asking === a, () => { this.asking = a; })));
    this.live();
  }
  /** What the controller is doing now: the sticks, with what the game makes of them, and the buttons. */
  live(): void {
    if (!this.open || this.tab !== 'pad') return;
    const { pads } = this.h.input, { raw, sticks: s } = pads;
    $('k-live').classList.toggle('off', !pads.name);
    for (const [id, i, x, y] of [['k-left-stick', 0, s.lx, s.ly], ['k-right-stick', 2, s.rx, s.ry]] as const) {
      const g = $(id), [u, v] = this.h.input.shaped(x, y);
      g.querySelector('.dead')!.setAttribute('r', String(40 * pads.dead));
      g.querySelector('.raw')!.setAttribute('cx', String(40 * (raw[i] ?? 0)));
      g.querySelector('.raw')!.setAttribute('cy', String(40 * (raw[i + 1] ?? 0)));
      g.querySelector('.out')!.setAttribute('x2', String(40 * u));
      g.querySelector('.out')!.setAttribute('y2', String(40 * v));
    }
    $('k-lt').style.setProperty('--v', String(s.lt));
    $('k-rt').style.setProperty('--v', String(s.rt));
    const down = Array.from({ length: 18 }, (_, i) => i).filter((i) => pads.held(i)), text = down.map((i) => pads.label(i)).join('  ');
    if ($('k-down').textContent !== text) $('k-down').textContent = text;
    for (const el of $('pad-keys').children) { const a = (el as HTMLElement).dataset.action as keyof PadKeys; el.classList.toggle('down', pads.held(schemeOf(this.pad).buttons[a])); }
  }
}
