// Everything drawn over the view: sights, aircraft markers, instruments, map and messages.
import { onChart } from './chart';
import * as THREE from 'three';
import { ArcadeWorld } from './arcade';
import type { Boss } from './boss';
import { TORPEDO } from './torpedoes';
import { touch } from './device';
import { notch } from './touch';
import { FpsHistory } from './fps';
import { number, t } from './i18n';
import { leadPoint } from './pilot';
import type { Plane } from './plane';
import { enemyOf, type Side } from './planes/specs';
import type { World } from './world';

const INK = 'rgba(10, 16, 22, 0.55)';
let FRIEND = '#8ecbff', FOE = '#ff7b6b', BAD = '#ff7b6b', GOLD = '#ffd166', GOOD = '#7ee787', safe = false;
/** Blue and orange with white instead of red, green and yellow, for colour-blind players. `red`: the player's side is the red one. */
export function setColours(blindSafe: boolean, red = false): void {
  safe = blindSafe;
  [FRIEND, FOE, GOLD, GOOD] = safe ? ['#6cc0ff', '#ff8a1f', '#ffffff', '#6cc0ff'] : ['#8ecbff', '#ff7b6b', '#ffd166', '#7ee787'];
  BAD = FOE; // warnings and damage, whoever is red
  if (red) [FRIEND, FOE] = [FOE, FRIEND];
}
const MAP = 'https://www.ign.es/wms/pnoa-historico?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=AMS_1956-1957&STYLES=&CRS=EPSG:3857&WIDTH=1024&HEIGHT=1024&FORMAT=image/jpeg';
const MODERN_MAP = 'https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage&STYLES=&CRS=EPSG:3857&WIDTH=1024&HEIGHT=1024&FORMAT=image/jpeg';
const MAP_SIZE = 22000; // m

export interface HudState {
  camera: THREE.PerspectiveCamera;
  aim: THREE.Vector3 | null; // where the mouse points (direction)
  locked: Plane | null;
  helper: boolean; // aiming marker
  cockpit: boolean;
  fps: FpsHistory;
  message: string | null;
  /** The kill camera is on: nothing but the picture. */
  cinema: boolean;
  radio: { who: string; text: string } | null;
  keys: { boost: string; missile: string };
}

export class Hud {
  readonly canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d')!;
  /** On phones the panels are smaller and at the top: the thumbs are below. */
  private small = 1;
  private side = { left: 0, right: 0 };
  private feed: { text: string; color: string; at: number }[] = [];
  private banner: { text: string; until: number } | null = null;
  private struck = 0;
  private hit = 0;
  private map: HTMLImageElement | null = null;
  private wanted: HTMLImageElement | null = null;
  private w = 0;
  private h = 0;

  constructor(parent: HTMLElement) {
    this.canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none';
    parent.appendChild(this.canvas);
  }

  loadMap(centre: [number, number], modern = false): void {
    const R = 6378137;
    const [lat, lon] = centre;
    const x = THREE.MathUtils.degToRad(lon) * R, y = R * Math.asinh(Math.tan(THREE.MathUtils.degToRad(lat)));
    const half = MAP_SIZE / 2 / Math.cos(THREE.MathUtils.degToRad(lat));
    const img = new Image();
    this.map = null;
    img.onload = () => (this.wanted === img ? (this.map = img) : null);
    this.wanted = img;
    img.src = `${modern ? MODERN_MAP : MAP}&BBOX=${x - half},${y - half},${x + half},${y + half}`;
  }

  news(text: string, about: Side | null, mine: Side): void {
    this.feed.push({ text, color: about === null ? GOLD : about === mine ? FOE : FRIEND, at: performance.now() });
    if (this.feed.length > 6) this.feed.shift();
  }
  announce(text: string, seconds = 4): void {
    this.banner = { text, until: performance.now() + seconds * 1000 };
  }
  /** Red edges when hit; a cross when hitting. */
  flash(kind: 'struck' | 'hit'): void {
    this[kind] = performance.now();
  }

  private project(p: THREE.Vector3, cam: THREE.PerspectiveCamera): { x: number; y: number; behind: boolean } {
    const v = p.clone().applyMatrix4(cam.matrixWorldInverse);
    const behind = v.z > -0.1;
    const f = this.h / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    const z = Math.max(0.1, Math.abs(v.z));
    return { x: this.w / 2 + (v.x / z) * f, y: this.h / 2 - (v.y / z) * f, behind };
  }

  draw(world: World | null, s: HudState): void {
    const dpr = Math.min(window.devicePixelRatio, 2);
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    if (this.canvas.width !== Math.round(this.w * dpr) || this.canvas.height !== Math.round(this.h * dpr)) {
      this.canvas.width = Math.round(this.w * dpr);
      this.canvas.height = Math.round(this.h * dpr);
      this.side = notch();
    }
    const g = this.g;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, this.w, this.h);
    if (!world) return;
    this.small = touch ? THREE.MathUtils.clamp(this.h / 620, 0.6, 1) : 1;
    s.camera.updateMatrixWorld();
    const me = world.player;
    if (s.cinema) {
      const bar = this.h * 0.09;
      g.fillStyle = '#000';
      g.fillRect(0, 0, this.w, bar);
      g.fillRect(0, this.h - bar, this.w, bar);
      return this.messages(s);
    }
    this.markers(world, s);
    if (me?.alive) {
      this.sights(me, s, world instanceof ArcadeWorld && world.gunner ? world : null);
      this.moved(14, this.h - 174, this.side.left + 8, 8, () => {
        this.instruments(me, s, world instanceof ArcadeWorld ? world : null);
        if (world instanceof ArcadeWorld) this.condition(world, me, s);
      });
      if (world instanceof ArcadeWorld) this.troubles(world, me);
      this.warnings(world, me);
    }
    if (world instanceof ArcadeWorld) this.moved(this.w / 2, 0, this.w / 2, 0, () => this.arcade(world), 0.85);
    else this.objective(world);
    this.moved(this.w - 18, this.h - 202, this.w - this.side.right - 10, 8, () => this.minimap(world));
    this.messages(s);
  }

  /** Draws something where it belongs, or on phones smaller and with its point (x, y) at (toX, toY). */
  private moved(x: number, y: number, toX: number, toY: number, draw: () => void, size = 1): void {
    if (!touch) return draw();
    const k = Math.min(1, this.small * (size === 1 ? 1 : 1.25)) * size;
    this.g.save();
    this.g.translate(toX - x * k, toY - y * k);
    this.g.scale(k, k);
    draw();
    this.g.restore();
  }

  private text(text: string, x: number, y: number, size = 13, color = '#fff', align: CanvasTextAlign = 'left', bold = false, room = Infinity): void {
    const g = this.g, font = (px: number) => (g.font = `${bold ? '600 ' : ''}${px}px ui-sans-serif, system-ui, sans-serif`);
    font(size);
    if (room < Infinity) font(size * Math.min(1, room / g.measureText(text).width));
    g.textAlign = align;
    g.lineWidth = 3;
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.lineJoin = 'round';
    g.strokeText(text, x, y);
    g.fillStyle = color;
    g.fillText(text, x, y);
  }

  private markers(world: World, s: HudState): void {
    const g = this.g, me = world.player;
    const from = me?.pos ?? s.camera.position, sight = world instanceof ArcadeWorld ? world.sight : Infinity;
    // With many aircraft about, only the closest enemies get a name and an aiming mark.
    const crowd = world instanceof ArcadeWorld ? world.planes.filter((p) => p.alive && p.side !== world.side).sort((a, b) => from.distanceToSquared(a.pos) - from.distanceToSquared(b.pos)).slice(0, 3) : null;
    const together = this.groups(world, s, from, sight, crowd);
    const arrows = world instanceof ArcadeWorld ? this.threats(world, s, from) : null;
    for (const p of world.planes) {
      if (p === me || !p.alive || together.has(p)) continue;
      const named = !crowd || crowd.includes(p) || p === s.locked || (world instanceof ArcadeWorld && (p === world.lock || world.isBomber(p)));
      const foe = p.side !== world.side, d = from.distanceTo(p.pos);
      // Bad weather hides them; bombers are reported from the ground.
      if (d > (foe ? 12000 : 6000) || (world instanceof ArcadeWorld && !world.seen(p, d))) continue;
      const at = this.project(p.pos, s.camera);
      const color = foe ? FOE : FRIEND;
      const inside = !at.behind && at.x > 20 && at.x < this.w - 20 && at.y > 20 && at.y < this.h - 20;
      const locked = p === s.locked;
      if (!inside) {
        // Arrow on the edge, for nearby enemies and the locked one.
        if (!foe || (arrows ? !arrows.has(p) : d > 1500 && !locked)) continue;
        let dx = at.x - this.w / 2, dy = at.y - this.h / 2;
        if (at.behind) {
          dx = -dx;
          dy = Math.abs(dy) + 1;
        }
        const a = Math.atan2(dy, dx), r = Math.min(this.w, this.h) * 0.4;
        g.save();
        g.translate(this.w / 2 + Math.cos(a) * r, this.h / 2 + Math.sin(a) * r);
        g.rotate(a);
        g.fillStyle = locked ? GOLD : color;
        g.beginPath();
        g.moveTo(12, 0);
        g.lineTo(-6, 7);
        g.lineTo(-6, -7);
        g.fill();
        g.restore();
        continue;
      }
      const f = this.h / 2 / Math.tan(THREE.MathUtils.degToRad(s.camera.fov / 2));
      const size = Math.max(9, (p.spec.span * f * 0.62) / s.camera.position.distanceTo(p.pos));
      g.strokeStyle = locked ? GOLD : color;
      g.lineWidth = locked ? 2 : 1.3;
      g.globalAlpha = foe ? 0.95 : 0.6;
      if (size < 90) {
        // Corner brackets.
        const k = size * 0.4;
        g.beginPath();
        for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          g.moveTo(at.x + sx * size, at.y + sy * (size - k));
          g.lineTo(at.x + sx * size, at.y + sy * size);
          g.lineTo(at.x + sx * (size - k), at.y + sy * size);
        }
        g.stroke();
        if (named && (locked || d < (foe ? 2000 : 900))) this.text(`${p.spec.nick} ${d > 950 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d / 10) * 10} m`}`, at.x, at.y - size - 6, 11, locked ? GOLD : color, 'center');
        if (foe && p.damage > 0.02 && d < 1500) {
          g.fillStyle = INK;
          g.fillRect(at.x - 16, at.y + size + 4, 32, 3);
          g.fillStyle = color;
          g.fillRect(at.x - 16, at.y + size + 4, 32 * (1 - p.damage), 3);
        }
      }
      g.globalAlpha = 1;
      const parts = world instanceof ArcadeWorld && d < 1600 ? world.bossOf(p) : null;
      if (parts) for (const part of parts.parts) {
        // What can be shot at: engines or gas cells as rings, gunners as dots.
        if (part.hp <= 0) continue;
        const q = this.project(parts.where(part), s.camera);
        if (q.behind) continue;
        g.beginPath();
        g.arc(q.x, q.y, part.kind === 'gunner' ? 3 : 9, 0, Math.PI * 2);
        g.strokeStyle = g.fillStyle = part.kind === 'gunner' ? GOLD : color;
        g.lineWidth = 2;
        if (part.kind === 'gunner') g.fill();
        else g.stroke();
      }
      if (world instanceof ArcadeWorld && p === world.lock && !world.groundLock && world.missiles > 0 && world.guided) {
        // Missile lock: a diamond.
        const boss = world.bossOf(p), at = this.project(world.aimPoint(p), s.camera), q = boss ? 22 : Math.max(16, size * 1.35);
        g.strokeStyle = GOLD;
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(at.x, at.y - q);
        g.lineTo(at.x + q, at.y);
        g.lineTo(at.x, at.y + q);
        g.lineTo(at.x - q, at.y);
        g.closePath();
        g.stroke();
      }
      // Where to aim.
      if (s.helper && named && foe && me?.alive && (world instanceof ArcadeWorld && world.post ? locked || p === world.lock : d < 650 && (locked || !s.locked))) {
        const l = this.project(world instanceof ArcadeWorld && world.gunner ? world.turretLead(p, new THREE.Vector3()) : leadPoint(me, { pos: world instanceof ArcadeWorld ? world.aimPoint(p) : p.pos, vel: p.vel }, me.spec.guns[0].speed, new THREE.Vector3()), s.camera);
        if (!l.behind) {
          g.strokeStyle = GOLD;
          g.lineWidth = 2;
          g.beginPath();
          g.arc(l.x, l.y, 7, 0, Math.PI * 2);
          g.moveTo(l.x + 1.5, l.y);
          g.arc(l.x, l.y, 1.5, 0, Math.PI * 2);
          g.stroke();
        }
      }
    }
    if (world instanceof ArcadeWorld) {
      const used: { x: number; y: number }[] = [];
      for (const a of world.assets) {
        if (a.hp <= 0) continue;
        const at = this.project(new THREE.Vector3(a.pos.x, a.pos.y, a.pos.z + 28), s.camera);
        if (at.behind) continue;
        while (used.some((u) => Math.abs(u.x - at.x) < 125 && Math.abs(u.y - at.y) < 13)) at.y -= 13;
        used.push({ x: at.x, y: at.y });
        this.text(`▼ ${t(a.name)} ${(from.distanceTo(a.pos) / 1000).toFixed(1)} km`, at.x, at.y, 11, world.rules.strike ? FOE : FRIEND, 'center');
      }
    }
    // The bombers to cover are named, however far they are.
    if (world instanceof ArcadeWorld) for (const p of world.charges) {
      const at = this.project(p.pos, s.camera);
      if (!at.behind) this.text(`▼ ${p.spec.nick} ${(from.distanceTo(p.pos) / 1000).toFixed(1)} km`, at.x, at.y - 26, 11, FRIEND, 'center');
    }
    // Ground targets.
    for (const q of world.targets) {
      if (q.hp <= 0 || q.kind === 'positions') continue;
      const d = from.distanceTo(q.pos);
      if (d > 4500 && q.kind !== 'bridge') continue;
      const at = this.project(new THREE.Vector3(q.pos.x, q.pos.y, q.pos.z + 5), s.camera);
      if (at.behind) continue;
      g.fillStyle = q.side === world.side ? FRIEND : FOE;
      g.globalAlpha = 0.85;
      g.beginPath();
      g.moveTo(at.x, at.y - 6);
      g.lineTo(at.x - 5, at.y - 14);
      g.lineTo(at.x + 5, at.y - 14);
      g.fill();
      g.globalAlpha = 1;
      if (world instanceof ArcadeWorld && q === world.groundLock && world.missiles > 0 && world.guided) {
        g.strokeStyle = GOLD;
        g.lineWidth = 2;
        g.beginPath();
        for (const [dx, dy] of [[0, -18], [18, 0], [0, 18], [-18, 0]]) g.lineTo(at.x + dx, at.y + dy);
        g.closePath();
        g.stroke();
      }
      if (q.vital) this.text(`${t(q.name)} ${(d / 1000).toFixed(1)} km`, at.x, at.y - 18, 11, FOE, 'center');
      if (q.kind === 'bridge') this.text(`${q.name} ${(d / 1000).toFixed(1)} km`, at.x, at.y - 20, 11, g.fillStyle as string, 'center');
    }
    // Where a torpedo would go: green when it is as good as aimed.
    const aim = world instanceof ArcadeWorld && world.missiles > 0 ? world.torpedoAim : null;
    if (aim && me) {
      const at = this.project(new THREE.Vector3(aim.at.x, aim.at.y, 1), s.camera), ship = this.project(new THREE.Vector3(aim.q.pos.x, aim.q.pos.y, 1), s.camera);
      if (!at.behind && !ship.behind) {
        g.strokeStyle = aim.good ? GOOD : '#ff9f43';
        g.lineWidth = aim.good ? 3.5 : 2;
        g.beginPath();
        g.arc(at.x, at.y, 13, 0, Math.PI * 2);
        g.moveTo(at.x + Math.sign(ship.x - at.x || 1) * 13, at.y);
        g.lineTo(ship.x, at.y);
        g.stroke();
        if (me.pos.z > TORPEDO.high && from.distanceTo(aim.q.pos) < 1500) this.text(t('TOO HIGH FOR A TORPEDO'), this.w / 2, this.h * 0.64, 15, GOLD, 'center', true);
      }
    }
    // Where a bomb dropped now would land.
    if (me?.alive && me.bombs > 0 && me.vel.z < 5) {
      const h = world.ground(me.pos.x, me.pos.y);
      if (h !== null && me.pos.z - h < 1200) {
        const { t } = world.bombRange(me, h);
        const x = me.pos.x + me.vel.x * t, y = me.pos.y + me.vel.y * t;
        const at = this.project(new THREE.Vector3(x, y, world.ground(x, y) ?? h), s.camera);
        if (!at.behind) {
          const good = world instanceof ArcadeWorld && !!world.bombTarget(me);
          g.strokeStyle = good ? GOOD : '#ff9f43';
          g.lineWidth = good ? 3.5 : 2;
          g.beginPath();
          g.arc(at.x, at.y, 11, 0, Math.PI * 2);
          g.moveTo(at.x - 16, at.y);
          g.lineTo(at.x + 16, at.y);
          g.moveTo(at.x, at.y - 16);
          g.lineTo(at.x, at.y + 16);
          g.stroke();
        }
      }
    }
  }

  /** The enemies out of sight that get an arrow: only the worst, so that the edge stays readable. */
  private threats(w: ArcadeWorld, s: HudState, from: THREE.Vector3): Set<Plane> {
    const me = w.player, out = new Set<Plane>(), rest: [Plane, number][] = [];
    for (const p of w.planes) {
      if (!p.alive || p.side === w.side) continue;
      const d = from.distanceTo(p.pos);
      if (!w.seen(p, d)) continue;
      if (p === s.locked) {
        out.add(p);
        continue;
      }
      const raid = w.isBomber(p) && !w.pilots.get(p)!.bombed;
      if (d > 1500 && !raid) continue;
      const at = this.project(p.pos, s.camera);
      if (!at.behind && at.x > 20 && at.x < this.w - 20 && at.y > 20 && at.y < this.h - 20) continue;
      // Whoever is after the player first, above all with the nose on them; and bombers.
      const aims = me && w.targetOf(p) === me, onUs = aims && p.fwd.dot(from.clone().sub(p.pos)) > d * 0.95;
      rest.push([p, d * (onUs ? 0.3 : aims ? 0.55 : raid ? 0.4 : 1)]);
    }
    for (const [p] of rest.sort((a, b) => a[1] - b[1]).slice(0, touch ? 4 : 6)) out.add(p);
    return out;
  }

  /** Huge fights: one mark with a number for enemies far away and close together in the view, and none for distant friends. */
  private groups(world: World, s: HudState, from: THREE.Vector3, sight: number, crowd: Plane[] | null): Set<Plane> {
    const out = new Set<Plane>();
    if (!(world instanceof ArcadeWorld) || world.planes.length < 45) return out;
    const spots: { x: number; y: number; all: Plane[] }[] = [];
    for (const p of world.planes) {
      if (!p.alive || p === world.player || p === s.locked || p === world.lock || world.isBomber(p) || crowd?.includes(p)) continue;
      const d = from.distanceTo(p.pos);
      if (p.side === world.side) {
        if (d > 1200) out.add(p);
        continue;
      }
      if (d < 800 || !world.seen(p, d)) continue;
      const at = this.project(p.pos, s.camera);
      if (at.behind || at.x < 20 || at.x > this.w - 20 || at.y < 20 || at.y > this.h - 20) continue;
      const spot = spots.find((q) => Math.abs(q.x - at.x) < 46 && Math.abs(q.y - at.y) < 30);
      if (spot) spot.all.push(p);
      else spots.push({ x: at.x, y: at.y, all: [p] });
    }
    const g = this.g;
    for (const { x, y, all } of spots) {
      if (all.length < 3) continue;
      for (const p of all) out.add(p);
      g.strokeStyle = FOE;
      g.lineWidth = 1.3;
      g.globalAlpha = 0.95;
      g.beginPath();
      g.roundRect(x - 24, y - 15, 48, 30, 8);
      g.stroke();
      this.text(String(all.length), x, y - 20, 12, FOE, 'center', true);
      g.globalAlpha = 1;
    }
    return out;
  }

  private sights(me: Plane, s: HudState, turret: ArcadeWorld | null): void {
    const g = this.g;
    const gun = turret ? { x: this.w / 2, y: this.h / 2, behind: false } : this.project(me.pos.clone().addScaledVector(me.fwd, 350), s.camera);
    if (turret && !turret.turretFree) this.text(turret.post ? t('The guns can’t point any lower') : t('Your own aircraft is in the way'), this.w / 2, this.h / 2 + 40, 13, BAD, 'center', true);
    if (!gun.behind) {
      g.strokeStyle = 'rgba(255,255,255,0.9)';
      g.lineWidth = 1.6;
      g.beginPath();
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        g.moveTo(gun.x + dx * 6, gun.y + dy * 6);
        g.lineTo(gun.x + dx * 15, gun.y + dy * 15);
      }
      g.stroke();
      const since = performance.now() - this.hit;
      if (since < 180) {
        g.strokeStyle = GOLD;
        g.lineWidth = 2.5;
        g.beginPath();
        for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
          g.moveTo(gun.x + dx * 8, gun.y + dy * 8);
          g.lineTo(gun.x + dx * 15, gun.y + dy * 15);
        }
        g.stroke();
      }
    }
    if (s.aim && !turret) {
      const a = this.project(s.camera.position.clone().addScaledVector(s.aim, 1000), s.camera);
      if (!a.behind) {
        g.strokeStyle = 'rgba(255,255,255,0.75)';
        g.lineWidth = 1.5;
        g.beginPath();
        g.arc(a.x, a.y, 17, 0, Math.PI * 2);
        g.stroke();
      }
    }
  }

  /** The state of the battery instead of an aircraft's. */
  private battery(w: ArcadeWorld, me: Plane, x: number, y: number): void {
    const g = this.g;
    g.fillStyle = INK;
    g.beginPath();
    g.roundRect(x - 10, y + 12, 206, 114, 8);
    g.fill();
    this.text(t('Anti-aircraft battery'), x, y + 32, 13, GOLD, 'left', true);
    const bar = (label: string, k: number, yy: number, color: string, value: string) => {
      this.text(label, x, yy + 7, 11, '#c9d4df');
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.fillRect(x + 82, yy, 64, 7);
      g.fillStyle = color;
      g.fillRect(x + 82, yy, 64 * THREE.MathUtils.clamp(k, 0, 1), 7);
      this.text(value, x + 186, yy + 7, 11, '#fff', 'right');
    };
    const left = 1 - me.damage, a = me.arcade!, ready = w.shellReady;
    bar(t('This gun'), left, y + 46, left > 0.6 ? GOOD : left > 0.3 ? GOLD : BAD, `${Math.round(left * 100)}%`);
    bar(t('Big guns'), ready, y + 66, ready >= 1 ? GOOD : GOLD, `× ${w.lives}`);
    bar(t('Gun heat'), a.heat, y + 86, a.jammed ? BAD : a.heat > 0.7 ? GOLD : '#fff', a.jammed ? t('HOT') : '');
  }

  private instruments(me: Plane, s: HudState, w: ArcadeWorld | null): void {
    const g = this.g, x = 24, y = this.h - 150;
    if (w?.post) return this.battery(w, me, x, y);
    g.fillStyle = INK;
    g.beginPath();
    g.roundRect(x - 10, y - 24, 206, 150, 8);
    g.fill();
    this.text(me.spec.name, x, y - 4, 13, GOLD, 'left', true);
    this.text(`${Math.round(me.speed * 3.6)}`, x + 54, y + 28, 24, me.stalling ? BAD : '#fff', 'right', true);
    this.text('km/h', x + 59, y + 28, 11, '#c9d4df');
    this.text(`${Math.round(me.pos.z)}`, x + 164, y + 28, 24, '#fff', 'right', true);
    this.text('m', x + 169, y + 28, 11, '#c9d4df');
    const bar = (label: string, k: number, yy: number, color: string, value: string) => {
      this.text(label, x, yy + 7, 11, '#c9d4df');
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.fillRect(x + 58, yy, 88, 7);
      g.fillStyle = color;
      g.fillRect(x + 58, yy, 88 * THREE.MathUtils.clamp(k, 0, 1), 7);
      this.text(value, x + 186, yy + 7, 11, '#fff', 'right');
    };
    const a = me.arcade;
    if (me.spec.id === 'sb2' && a) this.text(t('You are the gunner'), x, y + 51, 11, '#c9d4df');
    else if (a && !a.real) bar(t('Boost'), a.boost, y + 44, a.boosting ? GOLD : FRIEND, s.keys.boost);
    else bar(t('Throttle'), me.controls.throttle, y + 44, '#fff', `${Math.round(me.controls.throttle * 100)}%`);
    const left = 1 - me.damage;
    bar(t('Airframe'), left, y + 62, left > 0.6 ? GOOD : left > 0.3 ? GOLD : BAD, `${Math.round(left * 100)}%`);
    if (a && (!a.real || me.spec.id === 'sb2')) bar(t('Gun heat'), a.heat, y + 80, a.jammed ? BAD : a.heat > 0.7 ? GOLD : '#fff', a.jammed ? t('HOT') : '');
    else bar(t('Rounds'), me.ammo / me.spec.ammo, y + 80, me.ammo ? '#fff' : BAD, `${me.ammo * me.spec.guns.length}`);
    this.text(`${me.load.toFixed(1)} g${a?.real ? `  ·  ${t('Boost')} ${Math.round(a.boost * 100)}%` : a ? '' : me.bombs ? `  ·  ${t('Bombs')}: ${'●'.repeat(me.bombs)} (B)` : ''}`, x, y + 108, 12, a?.boosting && a.real ? GOLD : me.bombs ? '#ff9f43' : '#c9d4df');
  }

  private warnings(world: World, me: Plane): void {
    const y = this.h * 0.7;
    const h = world.ground(me.pos.x + me.vel.x * 3, me.pos.y + me.vel.y * 3);
    if (me.spec.id === 'sb2') void 0;
    else if (h !== null && me.pos.z + me.vel.z * 3 < h + 15) this.text(t('PULL UP'), this.w / 2, y, 26, BAD, 'center', true);
    else if (me.stalling) this.text(t('STALL · lower the nose'), this.w / 2, y, 20, BAD, 'center', true);
    else if (me.physical && me.speed > me.spec.vne * 0.95) this.text(t('TOO FAST'), this.w / 2, y, 20, BAD, 'center', true);
    const wait = world instanceof ArcadeWorld ? world.rearming : 0;
    if (wait) this.text(t('Out of ammunition · {n} s', { n: Math.ceil(wait) }), this.w / 2, this.h * 0.8, 16, GOLD, 'center', true);
    // Blacking out: the sight closes in from the sides.
    const dim = me.arcade?.real ? THREE.MathUtils.smoothstep(me.arcade.strain, 0.45, 1) : 0;
    if (dim > 0) {
      const g = this.g, far = Math.hypot(this.w, this.h) / 2, grad = g.createRadialGradient(this.w / 2, this.h / 2, far * (0.75 - 0.6 * dim), this.w / 2, this.h / 2, far * (1.25 - 0.55 * dim));
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${0.95 * Math.min(1, dim * 1.5)})`);
      g.fillStyle = grad;
      g.fillRect(0, 0, this.w, this.h);
    }
    const age = (performance.now() - this.struck) / 500;
    if (age < 1) {
      const g = this.g, grad = g.createRadialGradient(this.w / 2, this.h / 2, this.h * 0.35, this.w / 2, this.h / 2, this.h * 0.85);
      grad.addColorStop(0, 'rgba(190,20,10,0)');
      grad.addColorStop(1, `rgba(190,20,10,${(world instanceof ArcadeWorld ? 0.28 : 0.55) * (1 - age)})`);
      g.fillStyle = grad;
      g.fillRect(0, 0, this.w, this.h);
    }
  }

  private arcade(w: ArcadeWorld): void {
    const g = this.g, mid = this.w / 2;
    g.fillStyle = INK;
    g.beginPath();
    g.roundRect(mid - 150, 10, 300, 62, 8);
    g.fill();
    this.text(number(w.score), mid, 40, 28, GOLD, 'center', true);
    if (w.quick) this.text(t(w.freeForAll ? 'place {place}   ·   rivals {red}   ·   kills {kills}   ·   aircraft {lives}' : 'blue {blue}   ·   red {red}   ·   kills {kills}   ·   aircraft {lives}', { place: w.place, blue: w.allies, red: w.enemies, kills: w.playerKills, lives: w.lives }), mid, 61, 12, '#dfe7ee', 'center');
    else this.text(t(w.post ? 'Wave {n}   ·   enemies {red}   ·   guns {lives}' : 'Wave {n}   ·   enemies {red}   ·   aircraft {lives}', { n: `${w.wave}${w.waves < Infinity ? ` / ${w.waves}` : ''}`, red: w.enemies, lives: w.stock === null ? w.lives : `${w.lives} (${t('{n} in the squadron', { n: w.stock })})` }), mid, 61, 12, '#dfe7ee', 'center', false, 284);
    if (w.combo > 1) {
      this.text(`×${w.combo}`, mid + 166, 44, 28, GOLD, 'left', true);
      g.fillStyle = 'rgba(255,255,255,0.25)';
      g.fillRect(mid + 166, 54, 50, 4);
      g.fillStyle = GOLD;
      g.fillRect(mid + 166, 54, 50 * w.comboTime, 4);
    }
    const recent = w.popups.filter((p) => w.time - p.at < 1.8);
    recent.forEach((p, i) => {
      const k = (w.time - p.at) / 1.8;
      g.globalAlpha = Math.min(1, (1 - k) * 2.5);
      this.text(p.text, mid, this.h * 0.4 - (recent.length - 1 - i) * 24 - k * 14, 18, GOLD, 'center', true);
    });
    g.globalAlpha = 1;
    if (w.caught) this.text(t('CAUGHT IN A SEARCHLIGHT · get low, or into a cloud'), mid, 148, 15, BAD, 'center', true);
    else if (w.stalk.state && w.player && w.trails(w.player)) this.text(t('VAPOUR TRAIL · you can be seen from far away'), mid, 148, 14, GOLD, 'center', true);
    else if (w.stalk.state === 'hidden') this.text(t('HIDDEN · they are looking for you'), mid, 148, 15, GOOD, 'center', true);
    if (w.low) this.text(t('LOW FLYING'), mid, this.h * 0.64, 14, FRIEND, 'center', true);
    if (w.rocketNear < 1500 && w.time % 0.4 < 0.27) this.text(t('ROCKET AFTER YOU · turn hard'), mid, this.h * 0.58, 20, BAD, 'center', true);
    if (w.wiresAhead && w.time % 0.4 < 0.27) this.text(t('POWER LINE AHEAD'), mid, this.h * 0.7, 20, BAD, 'center', true);
    if (w.goals.length) this.text(t('To destroy: {list}', { list: w.listed }), mid, w.rules.torpedoes ? 108 : 92, 13, FOE, 'center', true);
    if (w.rules.torpedoes) this.text(t('Ships in port: {k}, {most} at most', { k: w.leaked, most: w.rules.leak ?? 0 }), mid, 92, 13, w.leaked > (w.rules.leak ?? 0) * 0.6 ? BAD : '#dfe7ee', 'center', true);
    else if (w.rules.leak) this.text(t('Lorries: {n} on the road   ·   {k} got through, {most} at most', { n: w.lorries, k: w.leaked, most: w.rules.leak ?? 0 }), mid, 92, 13, w.leaked > (w.rules.leak ?? 0) * 0.6 ? BAD : '#dfe7ee', 'center', true);
    if (w.player?.alive && !w.gunner && w.nearEdge(w.player) > 0.15) this.text(t('EDGE OF THE AREA'), mid, this.h * 0.75, 18, BAD, 'center', true);
    // What has to be protected.
    w.assets.forEach((a, i) => {
      const x = mid - 150 + i * 102, k = a.hp / 100, color = w.rules.strike ? FOE : k > 0.6 ? GOOD : k > 0.3 ? GOLD : BAD;
      g.fillStyle = INK;
      g.fillRect(x, 78, 96, 24);
      this.text(t(a.name), x + 48, 90, 11, a.hp > 0 ? '#dfe7ee' : '#8a94a0', 'center');
      g.fillStyle = 'rgba(255,255,255,0.2)';
      g.fillRect(x + 6, 94, 84, 4);
      g.fillStyle = color;
      g.fillRect(x + 6, 94, 84 * k, 4);
    });
    // Whom to cover: how many are left, how far and which way.
    const mine = w.charges, me = w.player;
    if (mine.length && me?.alive) {
      const near = mine.reduce((a, b) => (a.pos.distanceToSquared(me.pos) < b.pos.distanceToSquared(me.pos) ? a : b)), to = near.pos.clone().sub(me.pos), far = to.length();
      const hunted = w.planes.some((p) => p.alive && p.side !== w.side && mine.some((b) => b.pos.distanceToSquared(p.pos) < 600 ** 2));
      const way = Math.atan2(to.dot(me.left), to.dot(me.fwd)), arrow = Math.abs(way) < 0.5 ? '▲' : Math.abs(way) > 2.6 ? '▼' : way > 0 ? '◀' : '▶';
      this.text(`${arrow} ${hunted ? t('Your bombers are under attack: {n} left · {d} km', { n: mine.length, d: (far / 1000).toFixed(1) }) : t('Stay with your bombers: {n} · {d} km', { n: mine.length, d: (far / 1000).toFixed(1) })}`, mid, 120, 14, hunted ? BAD : FRIEND, 'center', true);
    }
    const raid = w.planes.filter((p) => p.alive && p.side !== w.side && w.isBomber(p) && !w.bossOf(p) && !w.pilots.get(p)!.bombed);
    if (w.divers.length && w.time % 0.5 < 0.32) this.text(t('DIVE BOMBER GOING DOWN'), mid, this.h * 0.26, 20, BAD, 'center', true);
    const bosses = w.flyingBosses;
    if (bosses.length === 1) this.boss(w, bosses[0]);
    else if (bosses.length) this.bossList(w, bosses);
    if (raid.length) {
      const near = Math.min(...raid.map((p) => Math.min(...w.assets.filter((a) => a.hp > 0).map((a) => Math.hypot(a.pos.x - p.pos.x, a.pos.y - p.pos.y) / p.speed))));
      this.text(t(raid.length > 1 ? '{n} bombers · {s} s to target' : '{n} bomber · {s} s to target', { n: raid.length, s: Math.max(0, Math.round(near)) }), mid, 122, 14, near < 20 && w.time % 0.6 < 0.3 ? '#fff' : BAD, 'center', true);
    }
  }

  /** A boss: what still keeps it in the air, and its gunners. */
  private boss(w: ArcadeWorld, b: Boss): void {
    const g = this.g, mid = this.w / 2, n = b.vital.length, wide = Math.min(520, this.w * 0.5), y = w.assets.length ? 116 : 84;
    g.fillStyle = INK;
    g.beginPath();
    g.roundRect(mid - wide / 2 - 12, y - 4, wide + 24, 44, 8);
    g.fill();
    this.text(t(b.plane.spec.name), mid - wide / 2, y + 12, 13, FOE, 'left', true);
    this.text(t(b.vital[0].kind === 'cell' ? '{n} gas cells   ·   {g} gunners' : '{n} engines   ·   {g} gunners', { n: b.working, g: b.gunners }), mid + wide / 2, y + 12, 12, '#dfe7ee', 'right');
    b.vital.forEach((p, i) => {
      const x = mid - wide / 2 + (i * (wide + 5)) / n, bw = (wide + 5) / n - 5;
      g.fillStyle = 'rgba(255,255,255,0.18)';
      g.fillRect(x, y + 20, bw, 12);
      g.fillStyle = p.hp / p.max < 0.35 && w.time % 0.4 < 0.2 ? GOLD : FOE;
      g.fillRect(x, y + 20, (bw * p.hp) / p.max, 12);
    });
  }

  /** Several bosses: a line for each of the closest ones. */
  private bossList(w: ArcadeWorld, all: Boss[]): void {
    const g = this.g, mid = this.w / 2, rows = all.slice(0, 4), wide = Math.min(420, this.w * 0.45), left = mid - wide / 2, y = w.assets.length ? 112 : 80;
    g.fillStyle = INK;
    g.beginPath();
    g.roundRect(left - 12, y - 4, wide + 24, rows.length * 19 + 6 + (all.length > rows.length ? 14 : 0), 8);
    g.fill();
    rows.forEach((b, k) => {
      const at = y + 12 + k * 19, n = b.vital.length, x0 = left + 78, each = (wide - 78 - 62 + 4) / n;
      this.text(b.plane.spec.nick, left, at, 12, b.plane === w.lock ? GOLD : FOE, 'left', true);
      b.vital.forEach((p, i) => {
        g.fillStyle = 'rgba(255,255,255,0.18)';
        g.fillRect(x0 + i * each, at - 8, each - 4, 8);
        g.fillStyle = FOE;
        g.fillRect(x0 + i * each, at - 8, ((each - 4) * p.hp) / p.max, 8);
      });
      const d = w.player ? w.player.pos.distanceTo(b.plane.pos) : 0;
      this.text(`${(d / 1000).toFixed(1)} km`, left + wide, at, 11, '#dfe7ee', 'right');
    });
    if (all.length > rows.length) this.text(`+${all.length - rows.length}`, mid, y + 12 + rows.length * 19 - 2, 11, '#dfe7ee', 'center');
  }

  /** State of each part, missiles and warnings. */
  private condition(w: ArcadeWorld, me: Plane, s: HudState): void {
    const d = w.damages.get(me);
    if (!d || w.post) return;
    const g = this.g, x = 262, y = this.h - 96;
    // From green through yellow to red, changing from the first hit.
    const color = (k: number) => (k <= 0 ? '#3a3f45' : safe ? (k > 0.8 ? '#e8f4ff' : k > 0.55 ? '#9fd4ff' : k > 0.3 ? '#ffc27a' : BAD) : `hsl(${Math.round(130 * THREE.MathUtils.clamp((k - 0.25) / 0.75, 0, 1) ** 1.6)} 75% 66%)`);
    g.fillStyle = INK;
    g.beginPath();
    g.roundRect(x - 50, y - 78, 100, w.magazine ? 150 : 112, 8);
    g.fill();
    // The aircraft from above, nose up.
    const shape = (k: number, pts: [number, number][]) => {
      g.fillStyle = color(k);
      g.beginPath();
      for (const [a, b] of pts) g.lineTo(x + a, y - 14 + b);
      g.fill();
    };
    for (const [k, tip, s] of [[d.wingL, 'tipL', -1], [d.wingR, 'tipR', 1]] as const) {
      shape(k, [[5 * s, -14], [29.5 * s, -9.1], [29.5 * s, 0.6], [5 * s, 2]]);
      shape(d.lost.has(tip) ? 0 : k, [[29.5 * s, -9.1], [40 * s, -7], [40 * s, 0], [29.5 * s, 0.6]]);
    }
    shape(d.tail, [[-3, 28], [-15, 34], [-15, 39], [0, 37], [15, 39], [15, 34], [3, 28]]);
    shape(d.tank, [[-4, -9], [4, -9], [4, 5], [-4, 5]]);
    shape(d.cockpit, [[-4, 6], [4, 6], [3, 27], [-3, 27]]);
    d.engines.forEach((k, i) => {
      const ex = d.engines.length > 1 ? -(d.enginesAt[i].y / me.spec.span) * 80 : 0, inline = d.engines.length === 2 && d.enginesAt[0].y === d.enginesAt[1].y, ey = inline ? [-21, 15][i] : d.engines.length > 1 ? -14 : -21;
      shape(k, [[ex - 4, ey - 10], [ex + 4, ey - 10], [ex + 4, ey + 10], [ex - 4, ey + 10]]);
    });
    // Bullet holes, where they went in.
    // The same as on the aircraft: the ones underneath are only rings.
    g.fillStyle = '#10161c';
    g.strokeStyle = 'rgba(16,22,28,0.6)';
    g.lineWidth = 0.8;
    for (const m of d.holes) {
      const [a, b] = onChart(me.spec.id, m.at.x, m.at.y, m.at.z);
      g.beginPath();
      g.arc(x + a, y - 14 + b, THREE.MathUtils.clamp(m.radius * 13, 1.1, 3.4), 0, Math.PI * 2);
      if (m.below) g.stroke();
      else g.fill();
    }
    if (!w.magazine) return;
    // Missiles.
    for (let i = 0; i < w.magazine; i++) {
      const mx = x - 33 + (i * 66) / Math.max(1, w.magazine - 1), have = i < w.missiles, part = i === w.missiles ? w.reloading : 0;
      g.fillStyle = have ? GOLD : 'rgba(255,255,255,0.18)';
      g.fillRect(mx - 3, y + 40, 6, 16);
      if (part) {
        g.fillStyle = GOLD;
        g.fillRect(mx - 3, y + 40 + 16 * (1 - part), 6, 16 * part);
      }
    }
    this.text(`${s.keys.missile && `${s.keys.missile} · `}${t(w.guided ? 'missiles' : w.rules.torpedoes ? 'torpedoes' : 'bombs')}`, x, y + 68, 10, '#c9d4df', 'center');
  }

  /** Warnings about the aircraft, in the middle. */
  private troubles(w: ArcadeWorld, me: Plane): void {
    const d = w.damages.get(me);
    if (!d) return;
    if (w.gunner) return;
    if (d.fire && w.time % 0.7 < 0.45) this.text(t('FIRE · boost to blow it out'), this.w / 2, this.h * 0.8 + 28, 20, '#ff9f43', 'center', true);
    else if (d.dead) this.text(t('ENGINE DEAD · you are gliding'), this.w / 2, this.h * 0.8 + 28, 18, BAD, 'center', true);
    else if (d.power < 0.35) this.text(t('ENGINE FAILING'), this.w / 2, this.h * 0.8 + 28, 16, BAD, 'center', true);
    if (w.inDanger && w.time % 0.6 < 0.4) this.text(t('LIGHTNING · fly lower'), this.w / 2, this.h * 0.22, 20, GOLD, 'center', true);
    if (w.ice > 0.35) this.text(t('ICE {n}% · boost to melt it', { n: Math.round(w.ice * 100) }), this.w / 2, this.h * 0.8, w.ice > 0.7 ? 18 : 14, '#d8f0ff', 'center', true);
  }

  private objective(world: World): void {
    const { goal, attacker } = world.battle, g = this.g;
    const mm = Math.floor(world.timeLeft / 60), ss = String(Math.floor(world.timeLeft % 60)).padStart(2, '0');
    const line = `${goal.what}: ${world.progress} / ${goal.need}`;
    g.fillStyle = INK;
    g.beginPath();
    g.roundRect(this.w / 2 - 170, 10, 340, 46, 8);
    g.fill();
    this.text(line[0].toUpperCase() + line.slice(1), this.w / 2, 29, 14, attacker === world.side ? FRIEND : FOE, 'center', true);
    const alive = (s: Side) => world.planes.filter((p) => p.side === s && p.alive).length;
    this.text(`${mm}:${ss}   ·   friends ${alive(world.side)}   ·   enemies ${alive(enemyOf(world.side))}   ·   your kills ${world.playerKills}`, this.w / 2, 47, 12, '#dfe7ee', 'center');
  }

  private minimap(world: World): void {
    const g = this.g, r = 92, cx = this.w - r - 18, cy = this.h - r - 18;
    const me = world.player, at = me?.pos ?? world.goalPoint;
    const reach = world instanceof ArcadeWorld ? world.rules.radius * 0.95 : 5000; // m from the centre to the edge
    const k = r / reach;
    const up = me ? Math.atan2(me.fwd.x, me.fwd.y) : 0; // heading: the map turns with the aircraft
    g.save();
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fillStyle = 'rgba(40,46,40,0.75)';
    g.fill();
    g.clip();
    g.translate(cx, cy);
    g.rotate(-up);
    if (this.map) {
      const size = MAP_SIZE * k; // centred on the battle, which is the world's origin
      g.globalAlpha = 0.75;
      g.drawImage(this.map, -at.x * k - size / 2, at.y * k - size / 2, size, size);
      g.globalAlpha = 1;
    }
    const spot = (p: THREE.Vector3): [number, number] => [(p.x - at.x) * k, -(p.y - at.y) * k];
    if (world instanceof ArcadeWorld) {
      const [x, y] = [-at.x * k, at.y * k];
      g.strokeStyle = FOE;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, world.rules.radius * k, 0, Math.PI * 2);
      g.stroke();
      for (const a of world.assets) {
        const [ax, ay] = spot(a.pos);
        g.fillStyle = a.hp <= 0 ? '#555' : world.rules.strike ? FOE : GOOD;
        g.fillRect(ax - 3, ay - 3, 6, 6);
      }
    }
    for (const q of world.targets) {
      if (q.hp <= 0) continue;
      const [x, y] = spot(q.pos);
      g.fillStyle = q.side === world.side ? FRIEND : FOE;
      g.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
    for (const p of world.planes) {
      if (!p.alive || p === me || (world instanceof ArcadeWorld && world.dark && !world.seen(p, at.distanceTo(p.pos)))) continue;
      let [x, y] = spot(p.pos);
      const d = Math.hypot(x, y);
      if (d > r - 5) {
        if (p.side === world.side) continue;
        x *= (r - 5) / d;
        y *= (r - 5) / d;
      }
      g.save();
      g.translate(x, y);
      g.rotate(Math.atan2(p.fwd.x, p.fwd.y));
      g.fillStyle = p.side === world.side ? FRIEND : FOE;
      const q = p.spec.guns.length ? 4.5 : 6.5;
      g.strokeStyle = 'rgba(0,0,0,0.7)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, -q);
      g.lineTo(q * 0.7, q * 0.8);
      g.lineTo(-q * 0.7, q * 0.8);
      g.closePath();
      g.fill();
      g.stroke();
      g.restore();
    }
    g.rotate(up);
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(0, -7);
    g.lineTo(5, 6);
    g.lineTo(0, 3);
    g.lineTo(-5, 6);
    g.fill();
    g.restore();
    this.text('N', cx + Math.sin(-up) * (r - 9), cy - Math.cos(-up) * (r - 9) + 4, 11, GOLD, 'center', true);
    g.strokeStyle = 'rgba(255,255,255,0.35)';
    g.lineWidth = 1;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.stroke();
  }

  private messages(s: HudState): void {
    const now = performance.now();
    this.feed = this.feed.filter((f) => now - f.at < 9000);
    this.feed.forEach((f, i) => {
      this.g.globalAlpha = Math.min(1, (9000 - (now - f.at)) / 1500);
      if (!touch) this.text(f.text, this.w - 18, FpsHistory.height + 38 + i * 19, 13, f.color, 'right');
      else if (i >= this.feed.length - 3) this.text(f.text, this.side.left + 10, 150 * this.small + 26 + (i - Math.max(0, this.feed.length - 3)) * 14, 11, f.color);
    });
    this.g.globalAlpha = 1;
    if (s.radio) {
      const g = this.g, who = `${s.radio.who}:`, size = touch ? 12 : 15, y = this.h - (touch ? 14 : 34);
      g.font = `${size}px ui-sans-serif, system-ui, sans-serif`;
      const b = g.measureText(s.radio.text).width;
      g.font = `600 ${size}px ui-sans-serif, system-ui, sans-serif`;
      const a = g.measureText(who).width + 7, x = this.w / 2 - (a + b) / 2;
      g.fillStyle = INK;
      g.beginPath();
      g.roundRect(x - 14, y - 20, a + b + 28, 30, 8);
      g.fill();
      this.text(who, x, y, size, FRIEND, 'left', true);
      this.text(s.radio.text, x + a, y, size);
    }
    if (!s.cinema && !touch) s.fps.draw(this.g, this.w - FpsHistory.width - 14, 10);
    const banner = s.message ?? (this.banner && now < this.banner.until ? this.banner.text : null);
    if (banner) banner.split('\n').forEach((l, i) => this.text(l, this.w / 2, this.h * 0.24 + i * 26, i ? 15 : 22, i ? '#fff' : GOLD, 'center', !i));
  }
}
