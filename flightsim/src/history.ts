// The card of a castle or monastery: a photo and the first lines of its article (history.json, from scripts/build-history.mjs).
import type { Named } from './names';

const LANGS = ['ca', 'es', 'en'] as const, NAMES = { ca: 'Català', es: 'Castellano', en: 'English' }, CHOSEN = 'flightsim-card-language';
type Lang = (typeof LANGS)[number];
/** What is known of a place. Photo: address, its page, author and licence. */
interface Past {
  text: Partial<Record<Lang, [title: string, text: string]>>;
  /** A year, a decade (1340s) or a century (XI). */
  built?: string;
  photo?: [src: string, page: string, who: string, licence: string];
}
/** How long it stays by itself (s). */
const STAYS = 25;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] => {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...children);
  return e;
};
const link = (href: string, text: string) => el('a', { href, textContent: text, target: '_blank', rel: 'noopener noreferrer' });

export class HistoryCard {
  private all: Promise<Record<string, Past>> | null = null;
  private timer = 0;
  /** Of which place it is now. */
  private of: Named | null = null;

  constructor(private root: HTMLElement, private base: string) {
    // It waits for whoever is reading it.
    root.addEventListener('pointerenter', () => clearTimeout(this.timer));
    root.addEventListener('pointerleave', () => this.leaveSoon());
  }

  get open(): boolean {
    return !this.root.hidden;
  }
  close(): void {
    this.root.hidden = true;
    this.of = null;
    clearTimeout(this.timer);
  }
  private leaveSoon(): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.close(), STAYS * 1000);
  }

  /** False if nothing is known of it. `note`: a line under the name. */
  async show(n: Named, note: string): Promise<boolean> {
    this.of = n;
    this.all ??= fetch(`${this.base}history.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))));
    const past = await this.all.then((all) => all[n.id!], (err) => {
      console.warn('History unavailable', err);
      this.all = null; // another time
      return undefined;
    });
    // Another one was found meanwhile.
    if (this.of !== n) return true;
    if (!past) {
      this.close();
      return false;
    }
    this.fill(n, past, note);
    this.leaveSoon();
    return true;
  }

  private fill(n: Named, past: Past, note: string): void {
    const has = LANGS.filter((l) => past.text[l]), wanted = [localStorage.getItem(CHOSEN), ...navigator.languages.map((l) => l.slice(0, 2)), 'ca'], lang = (wanted.find((l) => has.includes(l as Lang)) ?? has[0]) as Lang | undefined;
    const close = el('button', { type: 'button', textContent: '×', title: 'Close (I)' });
    close.addEventListener('click', () => this.close());
    this.root.replaceChildren(close);
    if (past.photo) {
      const [src, page, who, licence] = past.photo, img = el('img', { src, alt: n.name, referrerPolicy: 'no-referrer' });
      const figure = el('figure', {}, img, el('figcaption', {}, 'Photo: ', link(page, `${who}, ${licence}`), ', Wikimedia Commons'));
      img.addEventListener('error', () => figure.remove());
      this.root.append(figure);
    }
    this.root.append(el('h3', { textContent: `${n.kind === 'castle' ? '🏰' : '⛪'} ${n.name}` }));
    this.root.append(el('small', { textContent: [note, past.built && (/^[IVX]+$/.test(past.built) ? `built in the ${century(past.built)} century` : `built ${/s$/.test(past.built) ? 'in the ' : 'in '}${past.built}`)].filter(Boolean).join(' · ') }));
    this.root.hidden = false;
    if (!lang) return;
    const [title, text] = past.text[lang]!;
    this.root.append(el('p', { textContent: text, lang }));
    const foot = el('small', {}, link(`https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replaceAll(' ', '_'))}`, 'Wikipedia'), ', ', link('https://creativecommons.org/licenses/by-sa/4.0/', 'CC BY-SA 4.0'));
    for (const l of has) {
      if (has.length < 2) break;
      const b = el('button', { type: 'button', textContent: NAMES[l] });
      b.setAttribute('aria-pressed', String(l === lang));
      b.addEventListener('click', () => {
        localStorage.setItem(CHOSEN, l);
        this.fill(n, past, note);
      });
      foot.append(' ', b);
    }
    this.root.append(foot);
  }
}
const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10 };
function century(roman: string): string {
  const n = [...roman].reduce((s, c, i, all) => s + (ROMAN[c] < (ROMAN[all[i + 1]] ?? 0) ? -ROMAN[c] : ROMAN[c]), 0);
  return `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
}
