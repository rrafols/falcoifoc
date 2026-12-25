// Languages. The English text is the key: t('Wave {n}', { n: 3 }). Catalan and Spanish are in lang/,
// and `npm run check:lang` tells what is missing there.
import { ca } from './lang/ca';
import { es } from './lang/es';

export type Lang = 'en' | 'ca' | 'es';
export const LANGS: { id: Lang; name: string }[] = [{ id: 'ca', name: 'Català' }, { id: 'es', name: 'Español' }, { id: 'en', name: 'English' }];
const TEXTS: Record<Lang, Record<string, string>> = { en: {}, ca, es };

let lang: Lang = 'en';
export const language = (): Lang => lang;
export function setLanguage(l: Lang): void {
  lang = l;
  document.documentElement.lang = l;
}
/** The first of the browser's languages that there is. */
export function browserLanguage(): Lang {
  for (const l of navigator.languages ?? []) {
    const id = l.slice(0, 2).toLowerCase();
    if (id === 'ca' || id === 'es' || id === 'en') return id;
  }
  return 'en';
}

/** Texts asked for without a translation, for the tests. */
export const missing = new Set<string>();

export function t(text: string, values?: Record<string, string | number>): string {
  let out = text;
  if (lang !== 'en' && text) {
    const found = TEXTS[lang][text];
    if (found === undefined) missing.add(text);
    else out = found;
  }
  return values ? out.replace(/\{(\w+)\}/g, (all, k) => String(values[k] ?? all)) : out;
}
export const number = (n: number): string => n.toLocaleString(lang === 'en' ? 'en' : 'es', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions);

/** Translates the page: elements with data-t have their English text (as HTML) as the key. */
/** The game's name, the same in every language: “hawk and fire”. */
export const NAME = 'Falcó & Foc';
export function translatePage(): void {
  for (const el of document.querySelectorAll<HTMLElement>('[data-t]')) {
    el.dataset.t ||= el.innerHTML.trim();
    el.innerHTML = t(el.dataset.t);
  }
  for (const el of document.querySelectorAll<HTMLElement>('[data-t-label]')) el.setAttribute('aria-label', t(el.dataset.tLabel!));
  document.title = `${NAME} · ${t('Air combat over Catalonia')}`;
}

const stripes = (n: number, h: number, colour: string) => Array.from({ length: n }, (_, i) => `<path fill="${colour}" d="M0 ${(2 * i + 1) * h}h60v${h}H0z"/>`).join('');
/** Flags, 3:2. Catalonia's senyera, Spain's civil flag and the Union Flag. */
export const FLAGS: Record<Lang, string> = {
  ca: `<svg viewBox="0 0 60 40" aria-hidden="true"><path fill="#fcdd09" d="M0 0h60v40H0z"/>${stripes(4, 40 / 9, '#da121a')}</svg>`,
  es: '<svg viewBox="0 0 60 40" aria-hidden="true"><path fill="#aa151b" d="M0 0h60v40H0z"/><path fill="#f1bf00" d="M0 10h60v20H0z"/></svg>',
  en: '<svg viewBox="0 0 60 40" preserveAspectRatio="none" aria-hidden="true"><clipPath id="uk"><path d="M30 20h30v20zv20H0zH0V0zV0h30z"/></clipPath><path fill="#012169" d="M0 0h60v40H0z"/><path stroke="#fff" stroke-width="8" d="M0 0l60 40m0-40L0 40"/><path clip-path="url(#uk)" stroke="#c8102e" stroke-width="5.3" d="M0 0l60 40m0-40L0 40"/><path stroke="#fff" stroke-width="13.3" d="M30 0v40M0 20h60"/><path stroke="#c8102e" stroke-width="8" d="M30 0v40M0 20h60"/></svg>',
};
