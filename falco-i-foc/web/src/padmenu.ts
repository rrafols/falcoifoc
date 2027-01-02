// The menus with a gamepad: the stick or the cross goes to the nearest thing on that side, A presses it.
import type { MenuPad } from './input';

const shown = (el: HTMLElement) => el.offsetParent !== null || el.getClientRects().length > 0;

/** What can be reached inside a screen. */
const reachable = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), select:not(:disabled), summary')].filter(shown);

function enter(el: HTMLElement): void {
  el.focus({ focusVisible: true } as FocusOptions);
  el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

/** The nearest in a direction: what is straight ahead comes before what is off to a side. */
function towards(from: DOMRect, all: HTMLElement[], x: number, y: number): HTMLElement | null {
  let best: HTMLElement | null = null, least = Infinity;
  const cx = from.left + from.width / 2, cy = from.top + from.height / 2;
  for (const el of all) {
    const r = el.getBoundingClientRect();
    const ahead = x > 0 ? r.left - from.right : x < 0 ? from.left - r.right : y > 0 ? r.top - from.bottom : from.top - r.bottom;
    if (ahead < -6) continue;
    const gap = x ? Math.max(0, r.top - from.bottom, from.top - r.bottom) : Math.max(0, r.left - from.right, from.left - r.right);
    const off = x ? Math.abs(r.top + r.height / 2 - cy) : Math.abs(r.left + r.width / 2 - cx);
    const cost = Math.max(0, ahead) + gap * 3 + off * 0.35;
    if (cost < least) [best, least] = [el, cost];
  }
  return best;
}

export function padMenu(root: HTMLElement, pad: MenuPad): void {
  if (root.inert) return;
  const at = document.activeElement as HTMLElement | null, here = at && root.contains(at) && shown(at) ? at : null;
  if (pad.x || pad.y) {
    const all = reachable(root);
    if (!here) {
      const first = root.querySelector<HTMLElement>('main:not([hidden]) [aria-checked=true], main:not([hidden]) [aria-pressed=true], .go') ?? all[0];
      if (first) enter(first);
      return;
    }
    if (pad.x && here instanceof HTMLInputElement && here.type === 'range') {
      if (pad.x > 0) here.stepUp();
      else here.stepDown();
      here.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    let to = towards(here.getBoundingClientRect(), all.filter((el) => el !== here), pad.x, pad.x ? 0 : pad.y);
    if (!to) return;
    const group = to.closest('[role=radiogroup]');
    if (group && !group.contains(here)) to = group.querySelector<HTMLElement>('[aria-checked=true]') ?? to; // not another choice by accident
    enter(to);
    if (group?.contains(here)) to.click();
  } else if (pad.ok && here instanceof HTMLSelectElement) {
    // Their lists can't be opened from here: on to the next one.
    here.selectedIndex = (here.selectedIndex + 1) % here.options.length;
    here.dispatchEvent(new Event('change', { bubbles: true }));
  } else if (pad.ok) here?.click();
}
