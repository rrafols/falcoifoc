// The front page of a made-up newspaper with how the game went, to keep or to share.
import { drawPlan, sign, type Plan } from './cityplan';
import { HERO, otherFaction, type Faction } from './factions';
import { NAME, t } from './i18n';
import type { HarmKind } from './harm';

export interface Story {
  /** Whose paper it is. */
  side: Faction;
  /** The player's side attacked. */
  attack: boolean;
  /** The player's own errand, if there was one. */
  errand?: 'convoy' | 'raid';
  place: string;
  date: string;
  won: boolean;
  /** Battles that did happen: no jokes. */
  sober: boolean;
  night: boolean;
  kills: number;
  /** Aircraft the player has lost. */
  downs: number;
  /** Super bosses brought down. */
  giants: number;
  /** Of what there was to defend, how much is left; null = nothing to defend. */
  standing: 'all' | 'some' | 'none' | null;
  /** Campaign: friends with victories, and those who didn't come back. */
  heroes: string[];
  lost: string[];
  figures: [string, string][];
  weather: string;
  photo: HTMLCanvasElement | null;
  /** Over a town: what happened to it, and what it meant for the score. */
  harm: { plan: Plan; counts: Record<HarmKind, number>; points: string } | null;
  credits: string;
}

const W = 1000, H = 1400, EDGE = 56, INK = '#211c15';
const SERIF = 'Georgia, "Times New Roman", "Noto Serif", serif';

const names = (list: string[]): string => (list.length < 2 ? list.join('') : t('{list} and {last}', { list: list.slice(0, -1).join(', '), last: list[list.length - 1] }));

function headline(s: Story): [string, string] {
  const { place } = s, hero = HERO[s.side];
  const top = s.won && s.errand && !s.giants ? (s.errand === 'convoy' ? t('The convoy never arrived') : t('Not a hangar left standing')) : s.won ? (s.sober ? (s.attack ? t('The raid on {place} gets through', { place }) : t('The sky of {place} holds', { place })) : s.giants ? t('The giant has fallen') : s.kills >= 10 ? t('{hero}, master of the sky', { hero }) : t('Victory over {place}', { place }))
    : s.sober ? t('Hard fighting over {place}', { place }) : t('Black day over {place}', { place });
  return [top, s.won ? (s.errand === 'convoy' ? t('Our torpedoes find their mark off {place}', { place }) : s.errand ? t('Our pilots raid the airfield of {place}', { place }) : s.attack ? t('The bombers reach their targets after a hard fight') : t('The enemy turns back after a hard fight')) : t('Outnumbered, our pilots fought to the last')];
}
function harmText({ place }: Story, n: Record<HarmKind, number>): string {
  if (!n.blast && !n.fire) return t('Not a single roof of {place} has been touched.', { place });
  if (!n.hit && !n.down) return t('{place} has had a fright, but its buildings are still whole.', { place });
  return n.down ? t('{place} counts its wounds today: buildings in ruins, others damaged, and smoke over the roofs.', { place }) : t('{place} counts its wounds today: no building has fallen, but more than one will need a mason.', { place });
}
function paragraphs(s: Story): string[] {
  const { place } = s, hero = HERO[s.side];
  return [
    `${s.night ? t('It was night over {place}, and the searchlights swept the sky.', { place }) : t('All of {place} was looking up.', { place })} ${s.errand === 'convoy' ? t('Our pilots went out a few metres above the waves, straight at the guns of the escort.') : s.errand ? t('Our pilots came in over the roofs, straight at the guns of the airfield.') : s.attack ? t('Our bombers set out with an escort all round them, and the enemy was already waiting.') : t('Our fighters took off as soon as the alarm was given, and met the enemy before it could reach its target.')}`,
    `${s.kills === 0 ? t('{hero} came back without a victory, but with more than one scare to tell.', { hero }) : s.kills === 1 ? t('{hero} shot down one aircraft.', { hero }) : t('{hero} alone shot down {n} aircraft.', { hero, n: s.kills })} ${s.downs === 0 ? t('And came home in the same aircraft as ever.') : t('It wasn’t for free: it took more than one aircraft to see it through.')}`,
    ...(s.giants ? [t('From far away people saw something enormous come down in flames.')] : []),
    ...(s.standing ? [s.standing === 'all' ? t('Everything there was to defend is still standing.') : s.standing === 'some' ? t('Not everything there was to defend is still standing.') : t('Little is left of what there was to defend.')] : []),
    ...(s.harm ? [harmText(s, s.harm.counts)] : []),
    ...(s.heroes.length ? [t('Also back with victories: {names}.', { names: names(s.heroes) })] : []),
    ...(s.lost.length ? [t('An empty place at the table tonight for {names}. We won’t forget.', { names: names(s.lost) })] : []),
    ...(s.sober ? [] : [s.won ? t('“I have never seen anyone fly like that”, says a baker who watched it all from the roof.') : t('“They’ll be back tomorrow”, says a baker who watched it all from the roof. “And so will we.”')]),
    s.won ? t('Tonight the squadron sleeps. Tomorrow, who knows.') : t('The mechanics are already at work. Tomorrow there will be aircraft again.'),
  ];
}

const masthead = (s: Story) => (s.sober ? t('The Air Courier') : s.side === 'red' ? t('The Daily Flame') : t('The Falcon’s Gazette'));
/** The same fight as the other side's paper tells it, which never lost one. */
function rival(s: Story): { top: string; under: string; text: string[]; losses: number } {
  const { place } = s, losses = Math.ceil(s.kills / 4), hero = HERO[s.side], paper = masthead(s);
  return {
    top: s.won ? t('Orderly withdrawal from {place}', { place }) : t('{place} is ours', { place }), under: s.won ? t('Everything has gone according to plan') : t('Our pilots return singing'), losses,
    text: [
      s.won ? t('Our squadrons have left the sky of {place} because they had seen all of it already.', { place }) : t('It took our squadrons no effort at all to win the sky of {place}. They were back for lunch.', { place }),
      s.kills ? t('The enemy speaks of {n} of our aircraft lost. We have counted {m}, and some of them were old.', { n: s.kills, m: losses }) : t('We have lost no aircraft. Not even the enemy says otherwise.'),
      t('As for the one they call {hero}, those who were there say that the sun was in everyone’s eyes.', { hero }),
      s.downs ? t('What is certain is that {hero} went home on foot at least once.', { hero }) : t('That {hero} went home in the same aircraft only shows how little there was to do.', { hero }),
      t('Our readers are kindly asked not to believe {paper}.', { paper }),
    ],
  };
}

/** An old photograph: grey, with the dots of the press. */
function print(photo: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!;
  c.width = w;
  c.height = h;
  const k = Math.max(w / photo.width, h / photo.height);
  g.drawImage(photo, (w - photo.width * k) / 2, (h - photo.height * k) / 2, photo.width * k, photo.height * k);
  const data = g.getImageData(0, 0, w, h), p = data.data;
  let least = 255, most = 0;
  const grey = new Float32Array(w * h);
  for (let i = 0; i < grey.length; i++) {
    const v = (grey[i] = p[i * 4] * 0.3 + p[i * 4 + 1] * 0.59 + p[i * 4 + 2] * 0.11);
    if (i % 97 === 0) [least, most] = [Math.min(least, v), Math.max(most, v)];
  }
  for (let i = 0; i < grey.length; i++) {
    const x = i % w, y = Math.floor(i / w), dots = Math.sin((x + y) * 1.35) * Math.sin((x - y) * 1.35);
    const v = Math.min(1, Math.max(0, (grey[i] - least) / Math.max(40, most - least) + dots * 0.1));
    p[i * 4] = 38 + 187 * v;
    p[i * 4 + 1] = 33 + 180 * v;
    p[i * 4 + 2] = 26 + 163 * v;
  }
  g.putImageData(data, 0, 0);
  return c;
}

/** `other`: the paper of the other side. */
export function drawFrontPage(c: HTMLCanvasElement, s: Story, other = false): void {
  const lie = other ? rival(s) : null;
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#e9dfc7';
  g.fillRect(0, 0, W, H);
  // Paper: specks, and darker towards the edges.
  for (let i = 0; i < 5000; i++) {
    g.fillStyle = `rgba(${i % 3 ? '90,70,40' : '255,250,235'},${0.03 + Math.random() * 0.06})`;
    g.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  const shade = g.createRadialGradient(W / 2, H / 2, W * 0.45, W / 2, H / 2, W * 0.95);
  shade.addColorStop(0, 'rgba(120,90,40,0)');
  shade.addColorStop(1, 'rgba(110,78,30,0.28)');
  g.fillStyle = shade;
  g.fillRect(0, 0, W, H);

  g.fillStyle = g.strokeStyle = INK;
  const rule = (y: number, thick: number, x = EDGE, w = W - 2 * EDGE) => g.fillRect(x, y, w, thick);
  /** A line as large as fits, up to `size`; gives its size. */
  const line = (text: string, x: number, y: number, size: number, style: string, align: CanvasTextAlign, room: number) => {
    g.textAlign = align;
    do g.font = `${style} ${size}px ${SERIF}`;
    while (g.measureText(text).width > room && --size > 8);
    g.fillText(text, x, y);
    return size;
  };
  const wrap = (text: string, room: number): string[] => {
    const lines: string[] = [];
    let now = '';
    for (const word of text.split(' ')) {
      const next = now ? `${now} ${word}` : word;
      if (now && g.measureText(next).width > room) {
        lines.push(now);
        now = word;
      } else now = next;
    }
    return [...lines, now];
  };

  line(masthead(other ? { ...s, side: otherFaction(s.side) } : s), W / 2, 128, 88, '700', 'center', W - 2 * EDGE);
  rule(150, 4);
  line(s.date, EDGE, 176, 19, '400', 'left', 380);
  line(t('Price: one good story'), W - EDGE, 176, 19, 'italic 400', 'right', 380);
  rule(188, 1.5);
  const [top, under] = lie ? [lie.top, lie.under] : headline(s);
  const big = line(top.toUpperCase(), W / 2, 272, 78, '700', 'center', W - 2 * EDGE);
  line(under, W / 2, 272 + big * 0.35 + 28, 31, 'italic 400', 'center', W - 2 * EDGE);

  // Over a town, the photo makes room for the report.
  const harm = lie ? null : s.harm, reportW = 520, photoY = 352, photoH = 480, photoW = W - 2 * EDGE - (harm ? reportW + 20 : 0);
  if (s.photo) g.drawImage(print(s.photo, photoW, photoH), EDGE, photoY);
  else {
    g.fillStyle = '#b9ad92';
    g.fillRect(EDGE, photoY, photoW, photoH);
    g.fillStyle = INK;
  }
  g.lineWidth = 1.5;
  g.strokeRect(EDGE, photoY, photoW, photoH);
  line(lie ? t('The enemy, moments before running away') : t('The fight, seen from the air'), EDGE, photoY + photoH + 22, 17, 'italic 400', 'left', harm ? photoW : 430);
  g.globalAlpha = 0.75;
  line(s.credits, W - EDGE, photoY + photoH + 22, 13, '400', 'right', 440);
  g.globalAlpha = 1;

  if (harm) {
    const x = W - EDGE - reportW;
    g.fillRect(x, photoY - 1, reportW, 3);
    line(t('Damage report'), x, photoY + 33, 32, '700', 'left', harm.points ? 290 : reportW);
    if (harm.points) line(harm.points, x + reportW, photoY + 31, 19, 'italic 400', 'right', 215);
    drawPlan(g, x, photoY + 46, reportW, 364, harm.plan, s.place, SERIF);
    g.fillStyle = g.strokeStyle = INK;
    // What each sign is, and how many.
    ([['blast', t('Explosions')], ['fire', t('Fires')], ['hit', t('Buildings damaged')], ['down', t('Buildings destroyed')]] as [HarmKind, string][]).forEach(([kind, name], i) => {
      const half = reportW / 2, a = x + (i % 2) * (half + 8), b = photoY + 436 + (i >> 1) * 30;
      sign(g, kind, a + 11, b - 6, 10);
      g.fillStyle = INK;
      line(name, a + 30, b, 19, '400', 'left', half - 85);
      line(String(harm.counts[kind]), a + half - 8, b, 21, '700', 'right', 50);
    });
  }

  // Two columns of text, and a third with the figures.
  const y0 = photoY + photoH + 62, gap = 26, wide = (W - 2 * EDGE - 2 * gap) / 3, bottom = H - 78;
  const text = lie?.text ?? paragraphs(s);
  let size = 30, set: { text: string; last: boolean; first: boolean }[] = [];
  const perColumn = () => Math.floor((bottom - y0) / (size * 1.32));
  do {
    g.font = `400 ${size}px ${SERIF}`;
    set = text.flatMap((p) => wrap(p, wide - 14).map((l, i, all) => ({ text: l, first: i === 0, last: i === all.length - 1 })));
  } while (set.length > perColumn() * 2 && --size > 12);
  const half = Math.min(perColumn(), Math.ceil(set.length / 2));
  g.textAlign = 'left';
  set.forEach((l, i) => {
    const column = i < half ? 0 : 1, x = EDGE + column * (wide + gap) + (l.first ? 14 : 0), y = y0 + ((column ? i - half : i) + 0.8) * size * 1.32;
    const words = l.text.split(' '), room = wide - (l.first ? 14 : 0);
    const spare = room - words.reduce((sum, w) => sum + g.measureText(w).width, 0), space = l.last || words.length < 2 ? g.measureText(' ').width : Math.min(spare / (words.length - 1), size * 0.9);
    let at = x;
    for (const w of words) {
      g.fillText(w, at, y);
      at += g.measureText(w).width + space;
    }
  });
  g.fillRect(EDGE + wide + gap / 2, y0, 1, bottom - y0);
  g.fillRect(EDGE + 2 * wide + gap * 1.5, y0, 1, bottom - y0);
  const x = EDGE + 2 * (wide + gap);
  let y = y0 + 24;
  line(t('The figures'), x, y, 27, '700', 'left', wide);
  rule(y + 9, 2, x, wide);
  y += 42;
  for (const [what, value] of lie ? [[t('Our losses'), String(lie.losses)], [t('Theirs'), t('countless')], [t('Morale'), t('excellent')]] : s.figures) {
    line(what, x, y, 19, '400', 'left', wide - 78);
    line(value, x + wide, y, 21, '700', 'right', 90);
    y += 32;
  }
  y += 22;
  line(t('The weather'), x, y, 27, '700', 'left', wide);
  rule(y + 9, 2, x, wide);
  g.font = `400 20px ${SERIF}`;
  g.textAlign = 'left';
  for (const l of wrap(s.weather, wide)) g.fillText(l, x, (y += 28) + 12);

  rule(H - 60, 1.5);
  line(t('A made-up front page, from the game {name}', { name: NAME }), W / 2, H - 34, 16, 'italic 400', 'center', W - 2 * EDGE);
}
