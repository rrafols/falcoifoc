import * as THREE from 'three';
import { ARCADE_ABOUT, ARCADE_PLANES, ArcadeWorld, ARENAS, BLUE, QUICK, quickTypes, waveTypes } from './arcade';
import { Audio } from './audio';
import { BATTLES, type Battle } from './battles';
import { Effects } from './effects';
import { FpsHistory } from './fps';
import { Fleet } from './fleet';
import { setZone, toUTM } from './geo';
import { Hud } from './hud';
import { Input } from './input';
import { AutoQuality, SceneOutput } from './output';
import { steer } from './pilot';
import type { Plane } from './plane';
import type { ModelFactory } from './planes/model';
import { loadModel } from './planes/models';
import { enemyOf, SIDE_NAME, SPECS, type PlaneId, type Side } from './planes/specs';
import { Cities } from './cities';
import { PlaneBatch } from './planes/batch';
import { setReflections } from './planes/coded';
import { createSky, skyReflections, HORIZON, installHaze, skyTime, SUN_DIR } from './sky';
import { useModernPhotos } from './terrain/photos';
import { Terrain, terrainUniforms } from './terrain/terrain';
import { runUploads } from './uploads';
import { World, type WorldEvents } from './world';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------- Settings ----------
const settings = { side: 'rep' as Side, plane: '' as string, skill: '0.5', helper: true, mouse: 1, volume: 0.6, quickPlanes: 40, quickBlue: 50, quickGame: 'teams' as 'teams' | 'all' };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem('combat') ?? '{}'));
} catch {
  /* defaults */
}
settings.quickPlanes = THREE.MathUtils.clamp(Math.round((Number(settings.quickPlanes) || 40) / 10) * 10, 10, 150);
settings.quickBlue = THREE.MathUtils.clamp(Math.round((Number(settings.quickBlue) || 50) / 5) * 5, 10, 90);
/** Aircraft in the player's team; the setting is a share, so that it survives a change of the total. */
const blueOf = () => Math.round((settings.quickPlanes * settings.quickBlue) / 100);
const save = () => {
  try {
    localStorage.setItem('combat', JSON.stringify(settings));
  } catch {
    /* private window */
  }
};
// The page loads one battle's ground; choosing another reloads it.
const params = new URLSearchParams(location.search);
// The historical battles are off the menu for now; ?battle=madrid etc. still opens them.
/** ?wave=10 starts at that wave (arcade); such games set no record. */
const firstWave = Math.max(1, Math.floor(Number(params.get('wave'))) || 1);
/** ?planes=90: massive fights, that many aircraft in each wave (arcade); no record either. */
const massive = Math.min(200, Math.max(0, Math.floor(Number(params.get('planes'))) || 0));
const battle = [...ARENAS, ...QUICK, ...BATTLES].find((b) => b.id === params.get('battle')) ?? ARENAS[0];
const arcade = !!battle.arcade, quick = battle.arcade?.mode === 'quick';
const ranked = firstWave === 1 && !massive && !quick;
if (arcade) useModernPhotos();
const mySide = (): Side => (arcade ? BLUE : settings.side);
const bests: Record<string, number> = JSON.parse((() => {
  try {
    return localStorage.getItem('combat-best');
  } catch {
    return null;
  }
})() ?? '{}');

// ---------- Renderer, sky, ground ----------
installHaze();
const clipControl = !!document.createElement('canvas').getContext('webgl2')?.getExtension('EXT_clip_control');
const renderer = new THREE.WebGLRenderer({ antialias: false, depth: false, reversedDepthBuffer: clipControl, logarithmicDepthBuffer: !clipControl, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
$('app').appendChild(renderer.domElement);
// Pictures are not kept in main memory (uploads.ts): if the GPU loses them, only a new page has them.
renderer.domElement.addEventListener('webglcontextrestored', () => location.reload());
setReflections(skyReflections(renderer));
const output = new SceneOutput(renderer);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(HORIZON); // replaced by the haze in sky.ts
const FOV = 62, FOV_ZOOM = 27;
const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.4, 250_000);
camera.up.set(0, 0, 1);
const sky = createSky();
scene.add(sky, new THREE.HemisphereLight(0xdfe9f3, 0x8a8170, Math.PI * 0.8));
const sun = new THREE.DirectionalLight(0xfff4e0, Math.PI * 0.55);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 1500 });
sun.shadow.camera.up.set(0, 0, 1);
scene.add(sun, sun.target);

setZone(battle.zone);
const origin = toUTM(...battle.centre);
const terrain = new Terrain(renderer, origin, battle.zone, battle.centre);
scene.add(terrain);
/** Pixels a city tile may be off before a finer one is loaded. */
const CITY_ERROR = 1.6;
const cities = battle.arcade?.city ? new Cities(renderer, camera, origin, terrainUniforms) : null;
if (cities) {
  scene.add(cities);
  cities.errorTarget = CITY_ERROR;
  // The whole area at 1 m from the moment the menu opens, and twice as fine around the aircraft.
  const r = battle.arcade!.radius;
  cities.preload = { x: 0, y: 0, radius: r + 300, detail: 1, near: new THREE.Vector3(...battle.arcade!.at, 0), nearRadius: 700, nearDetail: 0.5 };
  terrain.isCovered = (box) => cities.covers(box);
  void cities.load().catch((err) => console.warn('3D city unavailable', err));
}
/** The ground, or the roofs where the city is loaded. */
function surfaceAt(x: number, y: number): number | null {
  const g = terrain.heightAt(x, y), roof = cities?.roofAtPoint(x, y) ?? null;
  return roof !== null && g !== null && roof > g + 3 ? roof : g;
}
const effects = new Effects(() => output.height);
scene.add(effects);
const batch = new PlaneBatch();
scene.add(batch);
scene.onBeforeRender = (_renderer, _scene, cam) => batch.update(world?.planes ?? [], world?.player ?? null, cam);
const auto = new AutoQuality((scale, share) => {
  output.scale = scale;
  terrain.lodFactor = Math.max(1.2, 3.2 * share);
  if (cities) {
    cities.errorTarget = CITY_ERROR / share;
    cities.preload!.nearDetail = share < 0.8 ? 1 : 0.5;
  }
});
auto.reset();

const input = new Input(renderer.domElement);
if (arcade) input.steepest = 1.15;
const hud = new Hud($('app'));
hud.loadMap(battle.centre, arcade);
const audio = new Audio();

// ---------- Game state ----------
type Mode = 'menu' | 'flying' | 'paused' | 'over';
let mode: Mode = 'menu';
let world: World | null = null;
let locked: Plane | null = null;
let cockpit = false;
let downFor = 0; // s since the player was shot down
let endIn = 0; // s until the result screen
const models = new Map<PlaneId, ModelFactory>();
const fleet = new Fleet();
/** Red types of a wave and the next one. */
const redsFor = (n: number) => quick ? quickTypes(settings.plane as PlaneId) : battle.arcade ? [...waveTypes(battle.arcade.mode, n), ...waveTypes(battle.arcade.mode, n + 1)] : [];
/** Everything the battle needs to begin. */
async function prepare(): Promise<void> {
  if (arcade) {
    await fleet.load('rep', [settings.plane as PlaneId]);
    await fleet.load('nat', redsFor(firstWave));
    return;
  }
  for (const id of new Set([...battle.groups.map((g) => g.plane), ...battle.ground.flatMap((g) => g.plane ?? [])])) {
    models.set(id, await loadModel(id));
    await new Promise((done) => setTimeout(done, 0));
  }
}

async function startBattle(): Promise<void> {
  audio.start();
  input.lock();
  await prepare();
  if (world) {
    scene.remove(world);
    world.dispose();
    effects.reset();
  }
  if (arcade) {
    fleet.keep('rep', [settings.plane as PlaneId]);
    fleet.keep('nat', redsFor(firstWave));
  }
  downFor = endIn = 0;
  locked = null;
  const events: WorldEvents = {
    news: (text, about) => hud.news(text, about, mySide()),
    sound: (kind, at) => {
      audio.play(kind, at, camera);
      if (kind === 'hit' || kind === 'struck') hud.flash(kind);
    },
    playerDown: () => (downFor = 0.001),
    announce: (text, seconds) => hud.announce(text, seconds),
    bounced: () => input.aimAt(world!.player!.fwd),
    wave: (n) => {
      fleet.keep('nat', [...(n > 1 ? waveTypes(battle.arcade!.mode, n - 1) : []), ...redsFor(n)]); // pieces of the last wave are still falling
      void fleet.load('nat', redsFor(n));
    },
  };
  world = arcade
    ? new ArcadeWorld(battle, { plane: settings.plane as PlaneId, skill: Number(settings.skill), planes: quick ? settings.quickPlanes : massive, freeForAll: settings.quickGame === 'all', blue: quick ? blueOf() : undefined }, terrain, origin, fleet.teams, effects, events, surfaceAt)
    : new World(battle, settings.side, settings.plane as PlaneId, { enemy: Number(settings.skill), friend: 0.5 }, terrain, origin, models, effects, events);
  if (world instanceof ArcadeWorld) world.wave = Math.min(firstWave, world.waves) - 1;
  scene.add(world);
  input.aimAt(world.player!.fwd);
  camDir.copy(world.player!.fwd);
  if (!quick) hud.announce(`${battle.name}\n${battle.orders[mySide()]}`, arcade ? 3 : 9);
  show('flying');
}

function show(m: Mode): void {
  mode = m;
  $('menu').hidden = m !== 'menu';
  $('pause').hidden = m !== 'paused' && m !== 'over';
  if (m === 'paused' || m === 'over') {
    const w = world!;
    const won = w.outcome === 'won';
    $('p-title').textContent = m === 'paused' ? 'Paused' : won ? 'Mission accomplished' : 'Mission failed';
    $('p-text').textContent = m === 'paused' ? battle.orders[mySide()] : `${battle.name}, ${battle.date}. ${battle.goal.what[0].toUpperCase()}${battle.goal.what.slice(1)}: ${w.progress} (needed: ${battle.goal.need}).`;
    let rows: [string, number][] = [
      ['Aircraft you shot down', w.playerKills], ['Ground targets you destroyed', w.playerGround],
      [`${SIDE_NAME[settings.side]} aircraft lost`, w.losses[settings.side]], [`${SIDE_NAME[enemyOf(settings.side)]} aircraft lost`, w.losses[enemyOf(settings.side)]],
    ];
    if (w instanceof ArcadeWorld) {
      const best = bests[battle.id] ?? 0;
      if (w.quick) {
        const all = w.freeForAll;
        if (m === 'over') $('p-title').textContent = won ? (all ? 'The last one flying' : 'Victory') : all ? 'Out of the fight' : 'Defeat';
        $('p-text').textContent = `${battle.name}, ${all ? `free for all, ${settings.quickPlanes} aircraft` : `${blueOf()} blue against ${settings.quickPlanes - blueOf()} red`}, ${$<HTMLSelectElement>('skill').selectedOptions[0].text.toLowerCase()} enemies.`;
      } else if (m === 'over') {
        $('p-title').textContent = won ? 'All waves cleared' : 'Game over';
        $('p-text').textContent = w.score > best && ranked ? 'A new record!' : `${w.ending || (won ? '' : 'You have no aircraft left.')} ${battle.name}, wave ${w.wave}${w.waves < Infinity ? ` of ${w.waves}` : ''}.`;
        if (w.score > best && ranked) {
          bests[battle.id] = w.score;
          try {
            localStorage.setItem('combat-best', JSON.stringify(bests));
          } catch {
            /* private window */
          }
        }
      }
      rows = [['Score', w.score], ['Best score', Math.max(best, m === 'over' && ranked ? w.score : 0)], ['Wave', w.wave], ['Aircraft you shot down', w.playerKills], ['Longest combo', w.bestCombo]];
      if (w.quick) {
        rows = [['Score', w.score], ['Aircraft you shot down', w.playerKills], ['Longest combo', w.bestCombo]];
        if (w.freeForAll) rows.push(['Your place by kills', w.place], ...w.leaders.map((p): [string, number] => [`${p.pilot} (${p.spec.nick})`, p.kills]));
        else rows.push(['Blue aircraft lost', w.losses.rep], ['Red aircraft lost', w.losses.nat]);
      }
    }
    $('stats').innerHTML = rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('');
    $('resume').hidden = m === 'over';
  }
  if (m !== 'flying' && document.pointerLockElement) document.exitPointerLock();
}

// ---------- Menu ----------
const options = (side: Side) => arcade ? ARCADE_PLANES : [...new Set(battle.groups.filter((g) => g.side === side && SPECS[g.plane].guns.length && !g.delay).map((g) => g.plane))];
function drawMenu(): void {
  const entry = (b: Battle) => {
    const el = document.createElement('button');
    el.innerHTML = `${b.name}<small>${b.date}</small>`;
    el.setAttribute('aria-pressed', String(b === battle));
    el.onclick = () => {
      if (b !== battle) location.search = `?battle=${b.id}${firstWave > 1 ? `&wave=${firstWave}` : ''}${massive ? `&planes=${massive}` : ''}`;
    };
    return el;
  };
  const jump = document.createElement('button');
  jump.innerHTML = 'Jump into action<small>One fight, your way</small>';
  jump.setAttribute('aria-pressed', String(quick));
  jump.onclick = () => {
    // The place closest to the battle on screen.
    if (!quick) location.search = `?battle=${(QUICK.find((b) => battle.id.includes(b.id.slice(6))) ?? QUICK[0]).id}`;
  };
  $('arenas').replaceChildren(jump, ...ARENAS.map(entry));
  $('quick').hidden = !quick;
  $('side-title').hidden = $('sides').hidden = arcade;
  $('b-name').textContent = battle.name;
  $('b-date').textContent = battle.date;
  $('b-history').textContent = battle.history;
  $('b-simple').textContent = battle.simplified;
  $('b-sources').innerHTML = !battle.sources.length ? '' : 'Read more: ' + battle.sources.map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`).join(' · ');
  if (!options(mySide()).includes(settings.plane as PlaneId)) settings.plane = options(mySide())[0];
  const choice = (title: string, text: string, on: boolean, pick: () => void) => {
    const el = document.createElement('button');
    el.innerHTML = `${title}<small>${text}</small>`;
    el.setAttribute('aria-pressed', String(on));
    el.onclick = () => {
      pick();
      save();
      drawMenu();
      void prepare();
    };
    return el;
  };
  $('sides').replaceChildren(...(['rep', 'nat'] as const).map((s) => choice(SIDE_NAME[s], battle.orders[s], settings.side === s, () => (settings.side = s))));
  $('places').replaceChildren(...QUICK.map((b) => {
    const el = entry(b);
    el.textContent = b.name;
    return el;
  }));
  $('games').replaceChildren(
    choice('Two teams', 'Blue against red. You choose how many on each side.', settings.quickGame === 'teams', () => (settings.quickGame = 'teams')),
    choice('Free for all', 'Everyone against everyone. The last one flying wins.', settings.quickGame === 'all', () => (settings.quickGame = 'all')),
  );
  const number = $<HTMLInputElement>('number');
  const share = $<HTMLInputElement>('share');
  $('teams').hidden = settings.quickGame === 'all';
  const label = () => {
    const n = settings.quickPlanes, blue = blueOf();
    $('number-text').textContent = settings.quickGame === 'all' ? `${n}: you and ${n - 1} rivals` : String(n);
    $('share-text').textContent = `${blue} blue (with you) against ${n - blue} red`;
  };
  share.value = String(settings.quickBlue);
  share.oninput = () => {
    settings.quickBlue = Number(share.value);
    save();
    label();
  };
  number.value = String(settings.quickPlanes);
  number.oninput = () => {
    settings.quickPlanes = Number(number.value);
    save();
    label();
  };
  label();
  $('planes').replaceChildren(...options(mySide()).map((id) => choice(SPECS[id].name, (arcade && ARCADE_ABOUT[id]) || SPECS[id].about, settings.plane === id, () => (settings.plane = id))));
}
drawMenu();
void prepare();
$('fly').onclick = () => void startBattle();
$('again').onclick = () => void startBattle();
$('quit').onclick = () => {
  if (world) {
    scene.remove(world);
    world.dispose();
  }
  world = null;
  effects.reset();
  show('menu');
};
$('resume').onclick = () => {
  audio.start();
  input.lock();
  show('flying');
};
const bind = <K extends 'skill' | 'helper' | 'mouse' | 'volume'>(id: K, get: (el: HTMLInputElement) => (typeof settings)[K]) => {
  const el = $<HTMLInputElement>(id);
  if (el.type === 'checkbox') el.checked = settings[id] as boolean;
  else el.value = String(settings[id]);
  el.addEventListener('input', () => {
    settings[id] = get(el);
    apply();
    save();
  });
};
const apply = () => {
  input.sensitivity = settings.mouse;
  audio.volume = settings.volume;
};
bind('skill', (e) => e.value);
bind('helper', (e) => e.checked);
bind('mouse', (e) => Number(e.value));
bind('volume', (e) => Number(e.value));
apply();

// ---------- Keys ----------
input.onLock = (on) => {
  if (!on && mode === 'flying' && world?.outcome === 'running') show('paused');
};
input.onKey = (code) => {
  if (code === 'KeyP' || code === 'Escape') {
    if (mode === 'flying') show('paused');
    else if (mode === 'paused' && code === 'KeyP') $('resume').click();
    return;
  }
  if (mode !== 'flying' || !world) return;
  if (code === 'KeyC') cockpit = !cockpit;
  else if ((code === 'KeyF' || code === 'KeyR') && world instanceof ArcadeWorld) world.fireMissile(locked);
  else if ((code === 'KeyB' || code === 'KeyF') && world.player?.alive) world.dropBomb(world.player);
  else if (code === 'Tab') locked = nextTarget();
};
renderer.domElement.addEventListener('mousedown', (e) => {
  if (mode === 'flying' && input.locked && e.button === 1 && world instanceof ArcadeWorld) world.fireMissile(locked);
  if (mode === 'flying' && !input.locked) input.lock();
});

/** The enemy nearest to where the player looks, then the next ones. */
function nextTarget(): Plane | null {
  const w = world!, me = w.player!;
  const look = camera.getWorldDirection(new THREE.Vector3());
  const rank = (p: Plane) => {
    const v = p.pos.clone().sub(me.pos), d = v.length();
    return d * (2.2 - v.dot(look) / d);
  };
  const list = w.planes.filter((p) => p.side !== me.side && p.alive).sort((a, b) => rank(a) - rank(b));
  return list.length ? list[(list.indexOf(locked!) + 1) % list.length] : null;
}

// ---------- The player's aircraft ----------
const aim = new THREE.Vector3(1, 0, 0);
function flyPlayer(dt: number): void {
  const w = world!, me = w.player!, i = input.read(dt), c = me.controls;
  zoomed = i.zoom;
  if (!me.alive) return;
  const a = me.arcade;
  if (a) {
    // W or Shift boosts, S brakes. A spent boost needs a moment before it works again.
    const want = i.throttle > 0.3 || input.held('ShiftLeft') || input.held('ShiftRight');
    a.boosting = want && a.boost > (a.boosting ? 0 : 0.15);
    c.throttle = i.throttle < -0.3 ? 0.1 : 0.85;
    c.fire = i.fire && !a.jammed;
    if (w instanceof ArcadeWorld) {
      const edge = w.nearEdge(me);
      if (input.locked && !i.stick) {
        input.leash(me.fwd, 1.25);
        a.aim = w.confine(me, input.aim(aim)).clone();
        if (edge > 0.7) input.aimAt(a.aim); // the view turns back too
        return;
      }
      // With the keys, the edge takes over the stick.
      a.aim = edge > 0.6 ? w.confine(me, aim.copy(me.fwd)).clone() : null;
      if (a.aim) {
        input.aimAt(me.fwd);
        return;
      }
    }
  } else {
    c.throttle = THREE.MathUtils.clamp(c.throttle + i.throttle * dt * 0.8, 0, 1);
    c.fire = i.fire;
  }
  if (i.stick || !input.locked) {
    c.pitch = i.pitch;
    c.roll = i.roll;
    c.yaw = i.yaw;
    if (!i.stick && Math.abs(me.left.z) < 0.5 && me.up.z > 0) c.roll = THREE.MathUtils.clamp(-me.left.z * 1.5, -0.5, 0.5); // wings level by itself
    input.aimAt(me.fwd);
  } else {
    steer(me, input.aim(aim), 1, 3);
    if (Math.abs(i.yaw) > 0.05) c.yaw = i.yaw;
  }
}

// ---------- Camera ----------
const camDir = new THREE.Vector3(1, 0, 0), camUp = new THREE.Vector3(0, 0, 1), look = new THREE.Vector3();
const eyeTurn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0)));
let zoomed = false, fov = FOV, shake = 0;

function moveCamera(dt: number, now: number): void {
  const me = world?.player;
  if (!me) {
    // Menu: circle over the battlefield.
    const a = now / 26000, g = terrain.heightAt(0, 0) ?? 600;
    camera.position.set(Math.cos(a) * 2600, Math.sin(a) * 2600, g + 1100);
    camera.up.set(0, 0, 1);
    camera.lookAt(0, 0, g);
    camera.near = 1;
    fov = FOV;
  } else {
    const v = input.held('KeyV') && locked?.alive;
    if (v) look.copy(locked!.pos).sub(me.pos).normalize();
    else if (!me.alive || !input.locked) look.copy(me.fwd);
    else input.aim(look);
    camDir.lerp(look, 1 - Math.exp(-dt * (me.alive ? 9 : 2))).normalize();
    fov += ((zoomed ? FOV_ZOOM : FOV + 7 * THREE.MathUtils.smoothstep(me.speed, me.spec.vmax * 0.8, me.spec.vne)) - fov) * (1 - Math.exp(-dt * 10));
    shake = me.alive ? (me.controls.fire && me.ammo > 0 ? 0.05 : 0) + 0.035 * THREE.MathUtils.smoothstep(me.speed, me.spec.vne * 0.8, me.spec.vne) + (me.load > 5 ? 0.02 : 0) : 0;
    if (me.arcade && me.alive) shake = me.controls.fire ? 0.05 : me.arcade.boosting ? 0.04 : 0;
    const inside = cockpit && me.alive;
    if (inside) {
      camera.position.copy(me.model.eye).applyQuaternion(me.quat).add(me.pos);
      camera.near = 0.15;
      if (v) {
        camera.up.copy(me.up);
        camera.lookAt(look.copy(camDir).add(camera.position));
      } else camera.quaternion.copy(me.quat).multiply(eyeTurn);
    } else {
      const size = me.spec.length, dist = me.alive ? size * 2.1 : size * 4;
      // The horizon tilts a little with the aircraft.
      camUp.lerp(look.set(0, 0, 1).addScaledVector(me.up, 0.35).normalize(), 1 - Math.exp(-dt * 5));
      camera.up.copy(camUp);
      camera.position.copy(me.pos).addScaledVector(camDir, -dist).addScaledVector(camUp, size * 0.5);
      const g = surfaceAt(camera.position.x, camera.position.y);
      if (g !== null) camera.position.z = Math.max(camera.position.z, g + 2);
      camera.lookAt(look.copy(me.pos).addScaledVector(camUp, size * 0.5).addScaledVector(camDir, 400));
      camera.near = 0.6;
    }
    if (shake) {
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.z += (Math.random() - 0.5) * shake;
    }
  }
  camera.fov = fov;
  input.zoomFactor = fov / FOV;
  camera.updateProjectionMatrix();
  sky.position.copy(camera.position);
}

function updateSun(): void {
  const me = world?.player, at = me ? me.pos : camera.position;
  sun.target.position.copy(at);
  sun.position.copy(at).addScaledVector(SUN_DIR, 60);
  const h = me ? me.pos.z - (terrain.heightAt(at.x, at.y) ?? 0) : 1e4;
  sun.shadow.intensity = 1 - THREE.MathUtils.smoothstep(h, 150, 700) * 0.4;
  sun.shadow.radius = THREE.MathUtils.clamp(h * 0.05, 1, 8);
}

// ---------- Loop ----------
const STEP = 1 / 60;
let last = performance.now(), backlog = 0;
const fps = new FpsHistory();

function simulate(dt: number): void {
  const w = world!;
  flyPlayer(dt);
  w.step(dt);
  if (locked && !locked.alive) locked = null;
  if (downFor > 0) {
    downFor += dt;
    if (downFor > w.downTime) {
      const next = w.outcome === 'running' ? w.nextPlane() : null;
      downFor = 0;
      if (next) {
        w.takeOver(next);
        input.aimAt(next.fwd);
        camDir.copy(next.fwd);
        hud.announce(w.takeOverText(next), 3);
      } else if (w.outcome === 'running') w.outcome = 'lost';
    }
  }
  if (w.outcome !== 'running' && mode === 'flying') {
    if (!endIn) {
      endIn = 5;
      hud.announce(arcade ? (w.outcome === 'won' ? (!quick ? 'All waves cleared' : w.freeForAll ? 'The last one flying!' : 'Victory') : 'Game over') : w.outcome === 'won' ? 'Mission accomplished' : 'Mission failed', 5);
    }
    endIn -= dt;
    if (endIn <= 0) show('over');
  }
}

function tick(now: number): void {
  requestAnimationFrame(tick);
  const ms = now - last;
  last = now;
  auto.frame(ms);
  const dt = Math.min(0.1, ms / 1000);
  const running = mode === 'flying' && world;
  if (running && ms < 2000) fps.add(ms);
  if (running) {
    backlog += dt;
    while (backlog >= STEP) {
      backlog -= STEP;
      simulate(STEP);
    }
  }
  if (mode !== 'paused') skyTime.value += dt;
  world?.draw(running ? dt : 0, camera);
  moveCamera(dt, now);
  if (running || !world) effects.update(dt, camera);
  if (cities) {
    // Photos and city tiles share the connections: the city goes first.
    terrain.concurrency = cities.stats.loading > 0 ? 6 : terrain.maxConcurrent;
    if (world?.player) cities.preload!.near.copy(world.player.pos);
    cities.update();
    if (mode === 'menu') {
      const k = cities.progress;
      $('city').textContent = k < 0.995 ? `Loading Barcelona in 3D… ${Math.floor(k * 100)}%` : 'Barcelona in 3D is ready';
    }
  }
  terrain.update(camera);
  runUploads(renderer);
  updateSun();
  const me = world?.player;
  audio.update(dt, running && me?.alive && me.arcade?.power !== 0 ? Math.max(0.15, me.controls.throttle) : 0, me?.speed ?? 0, !!(running && me?.alive && me.controls.fire && me.ammo > 0), me?.spec.guns[0]?.rate ?? 10);
  // The siren of the nearest dive bomber.
  const diver = running && world instanceof ArcadeWorld ? Math.min(...world.divers.map((p) => p.pos.distanceTo(camera.position))) : Infinity;
  audio.siren(diver, running && world instanceof ArcadeWorld ? Math.max(0, ...world.divers.map((p) => p.speed)) : 0);
  output.render(scene, camera);
  hud.draw(mode === 'menu' ? null : world, {
    camera, locked, cockpit, fps, helper: settings.helper,
    aim: me?.alive && input.locked && !input.held('KeyV') ? input.aim(aim) : null,
    message: downFor > 0 ? 'Shot down' : null,
  });
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  output.resize();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'flying') show('paused');
});
requestAnimationFrame(tick);

if (import.meta.env.DEV) {
  Object.assign(window, {
    combat: {
      THREE, terrain, cities, surfaceAt, input, settings, battle, camera, output, auto, effects, fleet, batch, sky, start: startBattle, step: simulate, show, steer,
      get world() { return world; }, get mode() { return mode; }, set cockpit(v: boolean) { cockpit = v; },
    },
  });
}
