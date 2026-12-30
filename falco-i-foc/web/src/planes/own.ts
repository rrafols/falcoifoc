// The player's own paint: colours, a pattern, an emblem and a number. Written in one line (`own:…`), so that it can
// be used wherever the name of a paint scheme can. The emblems are vector drawings: only M, L, Q, C and Z, always absolute.

export type Pattern = 'plain' | 'blotches' | 'splinter' | 'tiger';
/* @saved */
export interface OwnPaint {
  top: string;
  /** Second colour, of the pattern. */
  second: string;
  bottom: string;
  bands: string;
  pattern: Pattern;
  /** One of EMBLEMS, or none. */
  emblem: string;
  /** 1 to 99; 0 = none. Only on the player's own aircraft. */
  number: number;
}
export type OwnName = `own:${string}`;

/** Colours to choose from. */
export const PALETTE = ['#f2f1ea', '#b4bbc0', '#5c656d', '#1c2128', '#b3241d', '#d8641f', '#e8b92e', '#c6a56b', '#7a5636', '#4d6138', '#2e8b57', '#2a9d8f', '#8ecbff', '#1f5fae', '#263a73', '#7b3f98', '#d9588f'];
export const PATTERNS: Pattern[] = ['plain', 'blotches', 'splinter', 'tiger'];
export const FIRST: OwnPaint = { top: '#d8641f', second: '#1c2128', bottom: '#f2f1ea', bands: '#1c2128', pattern: 'plain', emblem: 'falcon', number: 7 };

export const ownName = (o: OwnPaint): OwnName => `own:${[o.top, o.second, o.bottom, o.bands, o.pattern, o.emblem, o.number].join()}`;
export const isOwn = (p: string): p is OwnName => p.startsWith('own:');
/** Whatever is wrong or missing is replaced: it may come from an old or damaged save. */
export function tidyOwn(o: Partial<Record<keyof OwnPaint, unknown>> | null | undefined): OwnPaint {
  const colour = (k: 'top' | 'second' | 'bottom' | 'bands') => (typeof o?.[k] === 'string' && PALETTE.includes(o[k] as string) ? (o[k] as string) : FIRST[k]);
  return {
    top: colour('top'), second: colour('second'), bottom: colour('bottom'), bands: colour('bands'),
    pattern: PATTERNS.includes(o?.pattern as Pattern) ? (o!.pattern as Pattern) : FIRST.pattern,
    emblem: o?.emblem === '' || EMBLEMS.some((e) => e.id === o?.emblem) ? (o!.emblem as string) : FIRST.emblem,
    number: Math.min(99, Math.max(0, Math.floor(Number(o?.number ?? FIRST.number)) || 0)),
  };
}
export function parseOwn(name: string): OwnPaint {
  const [top, second, bottom, bands, pattern, emblem, number] = name.slice(4).split(',');
  return tidyOwn({ top, second, bottom, bands, pattern, emblem, number });
}

export interface Emblem {
  id: string;
  /** How many medals open it. */
  medals: number;
  /** Colour of the disc behind it. */
  disc: string;
  /** Colour and outline, in a square of 100 with Y down, the front to the right. */
  layers: [colour: string, path: string][];
}
export const EMBLEMS: Emblem[] = [
  { id: 'falcon', medals: 0, disc: '#f2f1ea', layers: [
    ['#1f5fae', 'M 84 38 Q 72 26 60 32 Q 52 20 24 12 Q 30 22 34 27 Q 22 24 12 25 Q 22 32 30 37 Q 20 39 14 44 Q 28 47 38 49 Q 32 60 14 74 L 28 73 L 26 84 L 40 72 L 44 80 Q 54 66 62 56 Q 72 54 76 47 Q 82 49 87 50 Q 88 43 84 38 Z'],
    ['#e8b92e', 'M 84 38 Q 92 41 87 51 Q 84 46 78 45 Z'], ['#1c2128', 'M 74 36 L 79 38 L 75 41 Z'],
  ] },
  { id: 'flame', medals: 0, disc: '#1c2128', layers: [
    ['#d8401f', 'M 50 8 Q 58 26 70 38 Q 84 54 76 72 Q 68 90 50 91 Q 30 90 24 72 Q 18 54 32 40 Q 34 50 40 53 Q 36 28 50 8 Z'],
    ['#f0902a', 'M 53 34 Q 56 46 64 55 Q 72 68 65 79 Q 60 87 50 88 Q 38 87 35 77 Q 32 66 41 57 Q 43 63 47 64 Q 46 48 53 34 Z'], ['#ffdf6b', 'M 51 58 Q 60 70 57 79 Q 55 85 50 85 Q 43 85 42 77 Q 42 68 51 58 Z'],
  ] },
  { id: 'star', medals: 0, disc: '#1f5fae', layers: [['#f2f1ea', 'M 50 8 L 60.3 35.8 L 89.9 37 L 66.6 55.4 L 74.7 84 L 50 67.5 L 25.3 84 L 33.4 55.4 L 10.1 37 L 39.7 35.8 Z']] },
  { id: 'bolt', medals: 1, disc: '#263a73', layers: [['#ffd84a', 'M 62 6 L 24 54 L 46 54 L 36 94 L 78 41 L 55 41 Z']] },
  { id: 'stripes', medals: 2, disc: '#e8b92e', layers: [['#b3241d', 'M 20 17 L 28 11 L 28 89 L 20 83 Z M 37 6 L 45 4 L 45 96 L 37 94 Z M 55 4 L 63 6 L 63 94 L 55 96 Z M 72 11 L 80 17 L 80 83 L 72 89 Z']] },
  { id: 'sun', medals: 3, disc: '#1f5fae', layers: [
    ['#ffd166', 'M 50 6 L 57 26 L 72 12 L 70 32 L 90 27 L 77 43 L 95 50 L 77 57 L 90 73 L 70 68 L 72 88 L 57 74 L 50 94 L 43 74 L 28 88 L 30 68 L 10 73 L 23 57 L 5 50 L 23 43 L 10 27 L 30 32 L 28 12 L 43 26 Z'],
    ['#f0902a', 'M 50 33 C 73 33 73 67 50 67 C 27 67 27 33 50 33 Z'],
  ] },
  { id: 'moon', medals: 4, disc: '#1c2128', layers: [
    ['#f2f1ea', 'M 62 12 Q 24 10 20 50 Q 24 90 62 88 Q 40 76 40 50 Q 40 24 62 12 Z'], ['#ffd84a', 'M 72 34 L 75.5 44 L 86 44.5 L 77.8 51 L 80.6 61.2 L 72 55.3 L 63.4 61.2 L 66.2 51 L 58 44.5 L 68.5 44 Z'],
  ] },
  { id: 'rose', medals: 5, disc: '#f2f1ea', layers: [
    ['#2e8b57', 'M 48 56 Q 46 76 38 94 L 44 94 Q 52 76 53 56 Z M 46 78 Q 28 78 20 64 Q 40 60 47 74 Z M 50 74 Q 62 62 80 68 Q 70 82 50 80 Z'],
    ['#b3241d', 'M 50 8 Q 64 8 68 18 Q 80 22 76 36 Q 80 50 66 54 Q 58 64 48 60 Q 32 62 30 48 Q 18 40 28 28 Q 30 14 42 14 Q 46 8 50 8 Z'],
    ['#7d120e', 'M 50 20 Q 64 20 64 34 Q 62 48 48 47 Q 36 45 37 33 Q 42 41 49 40 Q 57 39 56 32 Q 54 25 44 26 Q 45 20 50 20 Z'],
  ] },
  { id: 'shark', medals: 6, disc: '#8ecbff', layers: [
    ['#5c656d', 'M 95 46 Q 76 28 56 31 L 44 12 L 40 34 Q 26 38 16 44 L 5 28 L 9 50 L 4 68 L 18 55 Q 30 62 46 63 L 40 80 L 60 63 Q 74 62 84 57 Q 92 53 95 46 Z'],
    ['#f2f1ea', 'M 88 54 Q 66 56 60 50 L 64 58 L 67 52 L 71 59 L 74 52 L 78 58 L 81 52 Z M 80 57 Q 60 61 34 54 Q 26 56 18 55 Q 30 62 46 63 Q 68 64 80 57 Z'], ['#1c2128', 'M 77 40 L 83 42 L 78 45 Z'],
  ] },
  { id: 'bull', medals: 7, disc: '#d8641f', layers: [
    ['#1c2128', 'M 92 34 Q 86 38 80 34 Q 72 24 60 28 Q 40 34 22 32 Q 12 32 8 44 Q 6 54 10 62 L 13 50 Q 16 60 14 68 L 18 84 L 25 84 L 25 69 L 32 60 Q 44 62 54 60 L 58 70 L 56 84 L 63 84 L 67 68 L 70 58 Q 76 54 78 48 Q 84 54 89 50 Q 92 44 88 41 Q 95 40 92 34 Z'], ['#f2f1ea', 'M 84 36 Q 90 34 94 24 Q 98 36 88 41 Z'],
  ] },
  { id: 'dragon', medals: 9, disc: '#f2f1ea', layers: [
    ['#2e8b57', 'M 90 30 Q 82 18 70 22 L 64 12 L 62 25 Q 54 32 58 44 Q 48 40 42 44 L 14 14 L 18 38 L 8 40 L 22 54 L 16 62 L 32 64 Q 34 78 48 80 Q 34 88 18 78 L 20 70 L 8 78 L 16 90 L 20 85 Q 44 96 62 82 L 62 92 L 70 92 L 70 74 Q 80 58 70 44 Q 68 38 72 38 Q 80 42 86 40 L 80 35 Z'],
    ['#b3241d', 'M 88 38 Q 96 36 98 44 Q 94 42 92 48 Q 90 42 84 42 Z'], ['#ffd84a', 'M 73 27 L 79 29 L 74 32 Z M 60 50 Q 68 60 60 74 Q 50 72 48 62 Z'],
  ] },
  { id: 'skull', medals: 11, disc: '#1c2128', layers: [
    ['#f2f1ea', 'M 50 10 C 84 10 88 46 74 60 L 72 74 L 64 72 L 62 82 L 54 78 L 50 84 L 46 78 L 38 82 L 36 72 L 28 74 L 26 60 C 12 46 16 10 50 10 Z'],
    ['#1c2128', 'M 27 40 Q 38 32 45 44 Q 42 57 32 55 Q 26 50 27 40 Z M 73 40 Q 62 32 55 44 Q 58 57 68 55 Q 74 50 73 40 Z M 50 54 L 55 65 L 45 65 Z'],
  ] },
  { id: 'crown', medals: 13, disc: '#7b3f98', layers: [
    ['#ffd166', 'M 14 28 L 30 48 L 50 16 L 70 48 L 86 28 L 79 76 L 21 76 Z'], ['#f2f1ea', 'M 21 80 L 79 80 L 78 88 L 22 88 Z'], ['#b3241d', 'M 50 54 L 56 63 L 50 72 L 44 63 Z'], ['#1f5fae', 'M 30 57 L 35 64 L 30 71 L 25 64 Z M 70 57 L 75 64 L 70 71 L 65 64 Z'],
  ] },
];
/** Medals that each pattern needs. */
export const PATTERN_MEDALS: Record<Pattern, number> = { plain: 0, blotches: 1, splinter: 3, tiger: 5 };

/** Stencilled figures: lines to be drawn 14 wide, in a box of 60 × 100. */
export const DIGITS = [
  'M 30 8 L 14 8 L 8 14 L 8 86 L 14 92 L 46 92 L 52 86 L 52 14 L 46 8 L 30 8', 'M 14 22 L 32 8 L 32 92', 'M 8 18 L 16 8 L 44 8 L 52 16 L 52 38 L 8 92 L 53 92', 'M 7 8 L 52 8 L 28 42 L 44 42 L 52 50 L 52 84 L 44 92 L 16 92 L 8 82',
  'M 40 96 L 40 8 L 8 68 L 56 68', 'M 51 8 L 11 8 L 11 44 L 44 44 L 52 52 L 52 84 L 44 92 L 16 92 L 8 82', 'M 46 8 L 16 8 L 8 16 L 8 84 L 16 92 L 44 92 L 52 84 L 52 54 L 44 46 L 8 46', 'M 7 8 L 52 8 L 24 95',
  'M 16 8 L 44 8 L 51 15 L 51 40 L 44 47 L 16 47 L 9 40 L 9 15 L 16 8 M 16 47 L 8 55 L 8 84 L 16 92 L 44 92 L 52 84 L 52 55 L 44 47', 'M 14 92 L 44 92 L 52 84 L 52 16 L 44 8 L 16 8 L 8 16 L 8 46 L 16 54 L 52 54',
];

/** The emblem on its disc, as a picture for the menu. */
export const emblemSvg = (id: string): string => {
  const e = EMBLEMS.find((x) => x.id === id);
  return e ? `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="50" fill="${e.disc}"/><g transform="translate(13 13) scale(0.74)">${e.layers.map(([c, d]) => `<path fill="${c}" d="${d}"/>`).join('')}</g></svg>` : '';
};
