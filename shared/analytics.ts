// Visit statistics with Google Analytics, for the published site only. Nothing is loaded, stored or sent to Google
// until the player accepts, and it can be turned off again. Copies of the games on other sites count nothing: to use
// it on yours, put your own measurement ID and host here.

/** Measurement ID of the Google Analytics property (G-…). Empty: no statistics, and nobody is asked. */
const ID: string = 'G-526VBCC8JL';
const HOSTS = ['falcoifoc.cat', 'blog.rafols.org'];
/** Where the answer is kept: 'yes' or 'no', for both games. */
const KEY = 'statistics';

declare global {
  interface Window { dataLayer?: unknown[] }
}

/** Whether there are statistics on this site at all. */
export const available = !!ID && HOSTS.includes(location.hostname);
/** The answer is only asked for if the browser hasn't already given it (Global Privacy Control). */
const refused = (navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl === true;

function answer(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return 'no'; // it couldn't be remembered
  }
}
let on = false, loaded = false, bar: HTMLElement | null = null;
export const counting = (): boolean => on;
let told = (): void => {};
/** Called after each answer. */
export const changed = (f: () => void): void => { told = f; };

// Google's script reads the `arguments` object itself: an array won't do.
function gtag(..._: unknown[]): void {
  (window.dataLayer ??= []).push(arguments);
}

/** Cookies only for the folder that holds both games. */
const FOLDER = new URL('..', location.href).pathname;
function start(): void {
  on = true;
  (window as unknown as Record<string, unknown>)[`ga-disable-${ID}`] = false;
  if (loaded) return;
  loaded = true;
  gtag('consent', 'default', { analytics_storage: 'granted', ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });
  gtag('js', new Date());
  // Goes with everything that is counted. Both pages show it, written there by scripts/version.mjs.
  const version = /\d+\.\d+\.\w+/.exec(document.getElementById('version')?.textContent ?? '')?.[0] ?? 'unknown';
  gtag('set', { build_version: version });
  gtag('config', ID, { cookie_domain: 'none', cookie_path: FOLDER, allow_google_signals: false, allow_ad_personalization_signals: false });
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${ID}`;
  document.head.append(script);
}
function stop(): void {
  on = false;
  (window as unknown as Record<string, unknown>)[`ga-disable-${ID}`] = true;
  // Google's script names the host in them, whatever cookie_domain says: a cookie is only deleted by the same domain.
  for (const c of document.cookie.split('; ')) if (c.startsWith('_ga'))
    for (const domain of ['', `; domain=${location.hostname}`]) document.cookie = `${c.split('=')[0]}=; path=${FOLDER}${domain}; max-age=0`;
}

/** The player's answer, from the question or from the settings. */
export function allow(yes: boolean): void {
  if (!available) return;
  try {
    localStorage.setItem(KEY, yes ? 'yes' : 'no');
  } catch {
    /* private window */
  }
  bar?.remove();
  bar = null;
  if (yes) start();
  else stop();
  told();
}

/** Something that happened in the game. Never anything that tells who is playing. */
export function count(event: string, about: Record<string, string | number> = {}): void {
  if (on) gtag('event', event, about);
}

/** Starts counting if the player has accepted, or asks. Call it again to change the language of the question. */
export function ask(texts: { question: string; yes: string; no: string; more: string; link: string }): void {
  if (!available || on) return;
  const said = answer();
  if (said === 'yes') return start();
  if (said || refused) return;
  bar ??= document.body.appendChild(document.createElement('div'));
  bar.id = 'statistics-question';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', 'Google Analytics');
  bar.style.cssText = 'position:fixed;z-index:20;left:50%;bottom:12px;transform:translateX(-50%);box-sizing:border-box;width:min(620px,calc(100vw - 24px));padding:12px 16px;border:1px solid #ffffff40;border-radius:10px;background:#121920f5;color:#eef3f8;font:13px/1.5 system-ui,sans-serif;text-align:left';
  const link = document.createElement('a');
  link.href = texts.link;
  link.target = '_blank';
  link.rel = 'noopener';
  link.textContent = texts.more;
  link.style.color = '#8ecbff';
  const row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:10px;margin-top:10px';
  // Both the same, so that neither is easier to choose.
  row.append(...([[texts.no, false], [texts.yes, true]] as const).map(([text, yes]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    b.style.cssText = 'flex:1;padding:8px 12px;border:1px solid #ffffff40;border-radius:6px;background:#26384a;color:#eef3f8;font:inherit;text-align:center;cursor:pointer';
    b.onclick = () => allow(yes);
    return b;
  }));
  bar.replaceChildren(`${texts.question} `, link, row);
  // The games listen to every key and click.
  for (const e of ['keydown', 'pointerdown', 'mousedown', 'click', 'touchstart']) bar[`on${e}` as 'onclick'] = (ev: Event) => ev.stopPropagation();
}
