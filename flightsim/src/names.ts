// Names of peaks and places over the view, from OpenStreetMap (names.json, from scripts/build-names.mjs). They are text over the
// picture, not part of it: so they stay sharp, and out of screenshots. The ones that matter most are seen from farthest.
import * as THREE from 'three';

type Kind = 'city' | 'town' | 'village' | 'hamlet' | 'peak' | 'castle' | 'church';
/** As in scripts/build-names.mjs. */
/** As in scripts/build-sights.mjs. */
const SIGHTS: Kind[] = ['castle', 'church'];
const KINDS: Kind[] = ['city', 'town', 'village', 'hamlet', 'peak'];
const MOST = 26, CANDIDATES = 90;
/** Samples of the ground between the camera and a place, to know whether a hill hides it; and how many places to look at in a frame. */
const STEPS = 28, LOOKS = 5;

/** A castle is found from this near (m), and no higher over the ground. */
const CLOSE = 700, LOW = 1000, FOUND = 'flightsim-found';

type HeightAt = (x: number, y: number) => number | null;

export interface Named {
  kind: Kind;
  name: string;
  /** World frame (m). */
  x: number;
  y: number;
  /** m above sea level; 0 if the map doesn't say. */
  ele: number;
  /** People of a place, or m from a peak to the nearest higher one. */
  weight: number;
  /** Seen from up to here (m). */
  far: number;
  plain: string;
  z: number | null;
  clear: boolean;
  label: HTMLDivElement | null;
  /** Castles and churches: which one it is on the map, to remember those already found. */
  id?: string;
  found?: boolean;
}

/** Without accents, capitals or punctuation: how people type. */
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function reach(kind: Kind, weight: number): number {
  if (kind === 'city') return 90_000;
  if (kind === 'town') return weight > 20_000 ? 50_000 : 32_000;
  if (kind === 'village') return weight > 2000 ? 18_000 : 12_000;
  if (kind === 'hamlet') return 5000;
  if (kind === 'castle' || kind === 'church') return weight ? 14_000 : 8000;
  return THREE.MathUtils.clamp(weight * 4, 4500, 80_000);
}

export class Names {
  /** How far can be seen in this weather, 0..1. */
  clearness = 1;
  /** Top of the fog seen from above (m): what lies under it has no name. */
  fogTop = -Infinity;
  private list: Named[] = [];
  /** Castles, monasteries and churches, to be found by flying over them. */
  sights: Named[] = [];
  private near: Named[] = [];
  private shown = new Set<Named>();
  private on = true;
  private frame = 0;
  private next = 0;
  private at = new THREE.Vector3();

  constructor(private root: HTMLElement, private origin: [number, number], base: string) {
    void this.load(base).catch((err) => console.warn('Names unavailable', err));
  }

  private async load(base: string): Promise<void> {
    const get = async (file: string) => {
      const res = await fetch(`${base}${file}`);
      if (!res.ok) throw new Error(`${file}: ${res.status}`);
      return res.json();
    };
    const [names, sights] = await Promise.all([get('names.json'), get('sights.json')]);
    const found = new Set(JSON.parse(localStorage.getItem(FOUND) ?? '[]') as string[]);
    this.sights = (sights as [number, string, number, number, string, number][]).map(([k, name, E, N, id, known]) => ({
      kind: SIGHTS[k], name, x: E - this.origin[0], y: N - this.origin[1], ele: 0, weight: known, far: reach(SIGHTS[k], known), plain: plain(name), z: null, clear: false, label: null,
      id, found: found.has(id),
    }));
    this.list = (names as [number, string, number, number, number, number][]).map(([k, name, E, N, ele, weight]) => ({
      kind: KINDS[k], name, x: E - this.origin[0], y: N - this.origin[1], ele, weight, far: reach(KINDS[k], weight), plain: plain(name), z: null, clear: false, label: null,
    }));
    this.list.push(...this.sights);
  }

  /** The castle or church flown over just now, if it is the first time. */
  discover(p: THREE.Vector3, ground: number | null): Named | null {
    if (ground === null || p.z - ground > LOW) return null;
    const n = this.sights.find((s) => !s.found && Math.hypot(s.x - p.x, s.y - p.y) < CLOSE);
    if (!n) return null;
    n.found = true;
    this.passed.add(n);
    n.label?.classList.add('found');
    localStorage.setItem(FOUND, JSON.stringify(this.sights.filter((s) => s.found).map((s) => s.id)));
    return n;
  }

  private passed = new Set<Named>();
  /** One found before that is flown over again: once each time, until it is left well behind. */
  again(p: THREE.Vector3, ground: number | null): Named | null {
    const away = (s: Named) => Math.hypot(s.x - p.x, s.y - p.y);
    for (const s of this.passed) if (away(s) > 2500) this.passed.delete(s);
    if (ground === null || p.z - ground > LOW) return null;
    const n = this.sights.find((s) => s.found && !this.passed.has(s) && away(s) < CLOSE);
    if (n) this.passed.add(n);
    return n ?? null;
  }

  /** Up to `most` of those not found yet: the nearest, then the nearest to that one, and so on. */
  trip(x: number, y: number, most: number): Named[] {
    const left = this.sights.filter((s) => !s.found), out: Named[] = [];
    while (out.length < most && left.length) {
      const d = left.map((s) => Math.hypot(s.x - x, s.y - y)), i = d.indexOf(Math.min(...d));
      const [next] = left.splice(i, 1);
      out.push(next);
      ({ x, y } = next);
    }
    return out;
  }

  get visible(): boolean {
    return this.on;
  }
  set visible(v: boolean) {
    this.on = v;
    this.root.hidden = !v;
  }

  /** What is called so, or begins so; the most important first. */
  find(text: string, most = 7): Named[] {
    const q = plain(text);
    if (q.length < 2) return [];
    const found: [number, Named][] = [];
    for (const n of this.list) {
      const at = ` ${n.plain}`.indexOf(` ${q}`);
      if (at < 0) continue;
      found.push([(n.plain === q ? 1.6 : at === 0 ? 1 : 0) + Math.log10(n.far) + Math.min(1, n.weight / 2e6), n]);
    }
    return found.sort((a, b) => b[0] - a[0]).slice(0, most).map(([, n]) => n);
  }

  /** The nearest city, town or village, and how far it is (m). */
  nearest(x: number, y: number): { place: Named; distance: number } | null {
    let place: Named | null = null, distance = Infinity;
    for (const n of this.list) {
      if (n.kind !== 'city' && n.kind !== 'town' && n.kind !== 'village') continue;
      const d = Math.hypot(n.x - x, n.y - y);
      if (d < distance) [place, distance] = [n, d];
    }
    return place && { place, distance };
  }

  update(camera: THREE.PerspectiveCamera, heightAt: HeightAt): void {
    if (!this.on || !this.list.length) return;
    camera.updateMatrixWorld();
    const c = camera.position;
    if (this.frame++ % 20 === 0) this.choose(c);
    for (let i = 0; i < Math.min(LOOKS, this.near.length); i++) {
      const n = this.near[(this.next = (this.next + 1) % this.near.length)];
      n.z = heightAt(n.x, n.y) ?? (n.ele || null);
      n.clear = n.z !== null && n.z > this.fogTop && this.sees(c, n, heightAt);
    }
    if (this.frame % 10 === 5) this.arrange(camera);
    for (const n of this.shown) this.place(camera, n);
  }

  /** Those near enough, by how much they matter from here. */
  private choose(c: THREE.Vector3): void {
    const worth: [number, Named][] = [];
    for (const n of this.list) {
      const d = Math.hypot(n.x - c.x, n.y - c.y), far = n.far * this.clearness;
      if (d < far) worth.push([d / far, n]);
    }
    this.near = worth.sort((a, b) => a[0] - b[0]).slice(0, CANDIDATES).map(([, n]) => n);
  }

  /** Whether no hill stands in between. Far ground is coarse, so it has to stand out a little. */
  private sees(c: THREE.Vector3, n: Named, heightAt: HeightAt): boolean {
    const d = Math.hypot(n.x - c.x, n.y - c.y), top = n.z! + 30;
    for (let i = 1; i < STEPS; i++) {
      // Closer together near the camera, where a hill hides more.
      const t = (i / STEPS) ** 1.5 * 0.97, h = heightAt(c.x + (n.x - c.x) * t, c.y + (n.y - c.y) * t);
      if (h !== null && h > c.z + (top - c.z) * t + 6 + d * 0.0015) return false;
    }
    return true;
  }

  /** Where it is on the screen (px); null behind the camera or outside. */
  private screen(camera: THREE.PerspectiveCamera, n: Named): [number, number] | null {
    const p = this.at.set(n.x, n.y, n.z! + (n.kind === 'peak' ? 5 : 25)).applyMatrix4(camera.matrixWorldInverse);
    if (p.z > -50) return null;
    const k = 1 / (Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * -p.z), w = window.innerWidth, h = window.innerHeight;
    const x = ((p.x * k) / camera.aspect / 2 + 0.5) * w, y = (0.5 - (p.y * k) / 2) * h;
    return x < -60 || x > w + 60 || y < 0 || y > h + 20 ? null : [x, y];
  }

  /** Chooses those that fit without covering each other. The most important first; those already there count for a little more, or they would come and go. */
  private arrange(camera: THREE.PerspectiveCamera): void {
    const taken: [number, number, number][] = [], keep = new Set<Named>();
    const c = camera.position, order = this.near.filter((n) => n.clear && n.z !== null)
      .map((n): [number, Named] => [(Math.hypot(n.x - c.x, n.y - c.y) / n.far) * (this.shown.has(n) ? 0.75 : 1), n]).sort((a, b) => a[0] - b[0]);
    for (const [, n] of order) {
      if (keep.size >= MOST) break;
      const at = this.screen(camera, n);
      if (!at) continue;
      const half = n.name.length * (n.kind === 'city' ? 5 : 3.7) + 8;
      if (taken.some(([x, y, r]) => Math.abs(x - at[0]) < r + half && Math.abs(y - at[1]) < 32)) continue;
      taken.push([at[0], at[1], half]);
      keep.add(n);
    }
    for (const n of this.shown)
      if (!keep.has(n)) {
        const label = n.label!;
        n.label = null;
        this.shown.delete(n);
        label.classList.remove('in');
        setTimeout(() => label.remove(), 300);
      }
    for (const n of keep)
      if (!n.label) {
        const label = (n.label = document.createElement('div')), text = document.createElement('span');
        label.className = n.found ? `${n.kind} found` : n.kind;
        text.textContent = n.name;
        if (n.kind === 'peak' && n.ele) text.append(Object.assign(document.createElement('small'), { textContent: `${n.ele.toLocaleString('en')} m` }));
        label.append(text);
        this.root.append(label);
        this.shown.add(n);
        this.place(camera, n);
        requestAnimationFrame(() => label.classList.add('in'));
      }
  }

  private place(camera: THREE.PerspectiveCamera, n: Named): void {
    const at = this.screen(camera, n);
    n.label!.style.visibility = at ? '' : 'hidden';
    if (at) n.label!.style.transform = `translate(${at[0].toFixed(1)}px, ${at[1].toFixed(1)}px)`;
  }
}
