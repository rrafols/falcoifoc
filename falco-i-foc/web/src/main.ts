import * as THREE from 'three';
import { ARCADE_ABOUT, ARCADE_PLANES, ArcadeWorld, ARENAS, BLUE, BOSS_ABOUT, CAMPAIGN, BOSSES, handling, HISTORIC, QUICK, quickTypes, RED_ARENAS, RED_CAMPAIGN, RED_HISTORIC, strikeType, waveTypes, type Gift, type Reward } from './arcade';
import { Audio } from './audio';
import { canFilm, Ears, shoot, Stopped } from './clip';
import type { Mood } from './music';
import { BATTLES, type Battle } from './battles';
import { lite, touch } from './device';
import { Effects } from './effects';
import { FpsHistory } from './fps';
import { HERO, otherFaction, type Faction } from './factions';
import { Front } from './front';
import { Fleet } from './fleet';
import { setZone, toUTM } from './geo';
import { Hud, setColours } from './hud';
import { browserLanguage, FLAGS, LANGS, language, missing, number, setLanguage, t, translatePage, type Lang } from './i18n';
import { cleanKeys, cleanPad, ControlsPage, keysOf, schemeOf, type Flight } from './controls';
import { DEAD, START } from './gamepad';
import { Input, keyName, type Action, type Keys, type MenuPad } from './input';
import { dailyFor, today } from './daily';
import { KillCam } from './killcam';
import { Marks } from './marks';
import { Clouds } from './clouds';
import { Sea } from './sea';
import { AutoQuality, SceneOutput, type Quality } from './output';
import { Recorder, Replay } from './replay';
import { Birds } from './birds';
import { drawFrontPage, type Story } from './newspaper';
import { download, keep, savePicture, Studio } from './studio';
import { setCarReflections } from './cars/pool';
import { Traffic } from './traffic';
import { Trains } from './trains/run';
import { padMenu } from './padmenu';
import { leadPoint, steer } from './pilot';
import type { Plane } from './plane';
import type { ModelFactory } from './planes/model';
import { loadModel } from './planes/models';
import { enemyOf, SIDE_NAME, SPECS, type PlaneId, type Side } from './planes/specs';
import { Cities } from './cities';
import { hasTown, Town } from './town';
import { CityLights } from './citylights';
import { Facades } from './facades';
import { skipRepeatedUniforms } from './glsaver';
import { Landmarks } from './landmarks';
import { Lighthouses, standIns } from './lighthouses';
import { Streets } from './streets';
import { Power } from './power';
import { Trees } from './trees';
import { PlaneBatch } from './planes/batch';
import { setReflections } from './planes/coded';
import { useCompression } from './planes/paint';
import { SCHEMES, swatch, type Scheme } from './planes/livery';
import { EMBLEMS, emblemSvg, ownName, PALETTE, PATTERNS, type OwnPaint } from './planes/own';
import { Campaign, giftOf, honours, rankOf, STAGES, type Hangar, type Report, type Wingman } from './campaign';
import { Career, MEDALS, NEEDS, type Gains } from './progress';
import { Radio } from './radio';
import { Showcase, type Free } from './showcase';
import { TitleScreen } from './title';
import { drawTitle, TITLE_ASPECT } from './logo';
import { airUniforms } from './planes/coat';
import { createSky, daySun, skyReflections, HORIZON, installHaze, skyTime, SUN_DIR } from './sky';
import { useModernPhotos } from './terrain/photos';
import { isOut, openWater } from './water';
import { paleRock, Terrain, terrainUniforms } from './terrain/terrain';
import { runUploads } from './uploads';
import { TouchControls, wholeScreen } from './touch';
import { elongation, phaseIcon } from './moon';
import * as statistics from '../../../shared/analytics';
import { CHANGING, MIST, TIMES, Weather, WEATHERS, type TimeId, type WeatherId } from './weather';
import { World, type WorldEvents } from './world';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------- Settings ----------
const settings = { side: 'rep' as Side, faction: 'blue' as Faction, plane: '' as string, skill: '0.5', helper: true, real: false, mouse: 1, volume: 0.6, quickPlanes: 40, quickBlue: 50, quickGame: 'teams' as 'teams' | 'all', quickBosses: {} as Partial<Record<PlaneId, number>>, quickGround: 0, lang: browserLanguage(), time: 'day' as TimeId, passing: true, weather: 'sunny' as WeatherId | 'changing', music: 0.5, radio: 0.8, voice: true, invert: false, colours: false, killcam: true, quality: 'auto' as Quality, flown: false, realistic: false, keys: {} as Partial<Keys>, keyLayout: '', pads: {} as Record<string, unknown>, mouseFine: 0, zoomSlow: 1, keyForce: 1, keySpeed: 1, padTurn: 1, padCurve: 0.7, padDead: DEAD, padInvert: false, padShake: true, padHelp: true };
try {
  Object.assign(settings, JSON.parse(localStorage.getItem('combat') ?? '{}'));
} catch {
  /* defaults */
}
{
  // The start page says which language was chosen there (?lang=ca). Out of the address then, so that a change made in the game stays.
  const url = new URL(location.href), asked = LANGS.find((l) => l.id === url.searchParams.get('lang'));
  if (asked) settings.lang = asked.id;
  if (url.searchParams.has('lang')) {
    url.searchParams.delete('lang');
    history.replaceState(null, '', url);
  }
}
if (!LANGS.some((l) => l.id === settings.lang)) settings.lang = 'en';
if (settings.weather !== 'changing' && !WEATHERS.includes(settings.weather)) settings.weather = 'sunny';
if (!TIMES.includes(settings.time)) settings.time = 'day';
setLanguage(settings.lang);
translatePage();
/** The largest quick fight. */
const MOST = lite ? 60 : 150;
settings.quickPlanes = THREE.MathUtils.clamp(Math.round((Number(settings.quickPlanes) || 40) / 10) * 10, 10, MOST);
settings.quickBlue = THREE.MathUtils.clamp(Math.round((Number(settings.quickBlue) || 50) / 5) * 5, 10, 90);
const BOSS_MAX = 3; // of each type
settings.quickBosses = Object.fromEntries(BOSSES.map((id) => [id, THREE.MathUtils.clamp(Math.floor(Number(settings.quickBosses?.[id]) || 0), 0, BOSS_MAX)]));
settings.quickGround = THREE.MathUtils.clamp(Math.floor(Number(settings.quickGround) || 0), 0, 2);
/** The super bosses chosen for quick fights, one by one, mixing the types. */
const bossList = () => Array.from({ length: BOSS_MAX }, (_, i) => BOSSES.filter((id) => settings.quickBosses[id]! > i)).flat();
/** Aircraft in the player's team; the setting is a share, so that it survives a change of the total. */
const blueOf = () => Math.round((settings.quickPlanes * settings.quickBlue) / 100);
const save = () => {
  try {
    localStorage.setItem('combat', JSON.stringify(settings));
  } catch {
    /* private window */
  }
};
save(); // the language may come from the start page
const params = new URLSearchParams(location.search);
// The first historical battles (battles.ts), with a flight model closer to the real one, are off the menu; ?battle=madrid etc. still opens them.
/** ?wave=10 starts at that wave (arcade); such games set no record. */
const firstWave = Math.max(1, Math.floor(Number(params.get('wave'))) || 1);
/** ?planes=90: massive fights, that many aircraft in each wave (arcade); no record either. */
const massive = Math.min(200, Math.max(0, Math.floor(Number(params.get('planes'))) || 0));
let daily = dailyFor(today());
// The battle whose ground is loaded: `openBattle` changes them all.
const asked = [...ARENAS, ...RED_ARENAS, ...QUICK, ...HISTORIC, ...RED_HISTORIC, ...CAMPAIGN, ...RED_CAMPAIGN, ...BATTLES, daily.battle].find((b) => b.id === params.get('battle'));
/** What each faction can play. */
const SIDES = { blue: { arenas: ARENAS, historic: HISTORIC, campaign: CAMPAIGN }, red: { arenas: RED_ARENAS, historic: RED_HISTORIC, campaign: RED_CAMPAIGN } };
if (settings.faction !== 'red') settings.faction = 'blue';
const mine = () => SIDES[settings.faction];
let battle: Battle = asked ?? mine().arenas.find((b) => b.id.startsWith('pedraforca'))!; // where the title screen is
/** The faction the player flies for; the quick fight and the daily challenge are always flown in blue. */
const faction = (): Faction => battle.faction ?? 'blue';
/** Battles of the real war: the Republic and Franco's side. */
const isReal = (b = battle) => Object.values(SIDES).some((s) => s.historic.includes(b) || s.campaign.includes(b));
const twoSided = (b = battle) => isReal(b) || Object.values(SIDES).some((s) => s.arenas.includes(b));
if (twoSided()) settings.faction = faction();
/** The same battle from the other side. */
const twin = (b: Battle): Battle => {
  const id = b.faction ? b.id.replace(/-red$/, '') : `${b.id}-red`;
  return Object.values(SIDES).flatMap((s) => [...s.arenas, ...s.historic, ...s.campaign]).find((o) => o.id === id)!;
};
let arcade = false, quick = false;
/** Full games, not started halfway nor made larger from the address. */
const whole = firstWave === 1 && !massive;
const ranked = () => whole && !quick && !inCampaign();
const campaigns = { blue: new Campaign('blue'), red: new Campaign('red') };
/** The one of the side the player is on. */
let campaign = campaigns[settings.faction];
const inCampaign = () => CAMPAIGN.includes(battle) || RED_CAMPAIGN.includes(battle);
/** The mission that comes next; the last one once it is over. */
/** One of those to choose from: the one on the menu, if it is one of them. */
const nextMission = (): Battle => (campaign.options.includes(battle) ? battle : campaign.options[0]);
const isDaily = () => battle === daily.battle;
/** Campaign: the squadron has none of these any more. */
const gone = (id: PlaneId) => inCampaign() && !battle.arcade!.post && !campaign.hangar[id as keyof Hangar];
/** The daily challenge chooses the aircraft, the weather and the enemy's skill. */
const myPlane = (): PlaneId => {
  const all = battle.arcade?.planes, mine = settings.plane as PlaneId, left = all?.filter((id) => !gone(id));
  const only = left?.length ? left : all;
  return isDaily() ? daily.plane : only && !only.includes(mine) ? only[0] : mine;
};
/** Some missions have an hour of their own. */
const myTime = (): TimeId => (!arcade || isDaily() ? 'day' : battle.arcade!.time ?? settings.time);
/** Seconds from one hour to the next during the battle; Infinity = always the same. */
const pace = (): number => (!arcade || isDaily() ? Infinity : battle.arcade!.passes ?? (settings.passing && !battle.arcade!.time ? HOURS : Infinity));
const HOURS = 300;
/** Tonight's real moon, or that of the date of a historical battle; ?moon=90 chooses it (0 new, 90 first quarter, 180 full). */
const moonAhead = (): number => (params.has('moon') ? (((Number(params.get('moon')) || 0) % 360) + 360) % 360 : elongation(battle.arcade?.night ? new Date(`${battle.arcade.night}T22:00Z`) : opened));
const opened = new Date();
/** What the player's side flies: their aircraft, and in attacks the bombers of this wave and the next, and the gunner's escort. */
const blues = (n = firstWave): PlaneId[] => [...new Set<PlaneId>([myPlane(), ...(battle.arcade?.strike ? [...strikeType(battle.arcade, n), ...strikeType(battle.arcade, n + 1)] : []), ...(myPlane() === 'sb2' && !battle.arcade?.post ? ['i16' as const] : [])])];
/** Where one has to find something on the ground, or to shoot from it, there is no thick fog. */
const noFog = () => { const a = battle.arcade; return !!a && !!(a.strike || a.road || a.base || a.bombs || a.torpedoes || a.post); };
const myWeather = () => (isDaily() ? daily.weather : settings.weather === 'fog' && noFog() ? 'mist' : settings.weather);
const mySkill = () => (isDaily() ? '0.5' : settings.skill);
/** Flight and guns by the laws of physics; the older historical battles always are. */
const realistic = () => arcade && settings.realistic;
/** Missions without missiles. */
const gunsOnly = () => realistic() || !!battle.arcade?.gunsOnly;
const bestKey = () => (isDaily() ? `daily ${daily.day}` : battle.id) + (realistic() ? ' realistic' : '');
const mySide = (): Side => (arcade ? BLUE : settings.side);
const bests: Record<string, number> = JSON.parse((() => {
  try {
    return localStorage.getItem('combat-best');
  } catch {
    return null;
  }
})() ?? '{}');
/** ?unlock=all opens every aircraft and paint scheme, for this visit. */
const career = new Career(settings.flown ? Object.values(bests).reduce((a, b) => a + (Number(b) || 0), 0) : null, params.get('unlock') === 'all');

// ---------- Renderer, sky, ground ----------
installHaze();
const clipControl = !!document.createElement('canvas').getContext('webgl2')?.getExtension('EXT_clip_control');
const renderer = new THREE.WebGLRenderer({ antialias: false, depth: false, reversedDepthBuffer: clipControl, logarithmicDepthBuffer: !clipControl, powerPreference: 'high-performance' });
useCompression(renderer);
skipRepeatedUniforms(renderer);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, lite ? 1.5 : 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
// Front to back, whatever the material: every tile has its own, and what is hidden costs little that way.
renderer.setOpaqueSort((a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || a.z - b.z || a.id - b.id);
$('app').appendChild(renderer.domElement);
// Pictures are not kept in main memory (uploads.ts): if the GPU loses them, only a new page has them.
renderer.domElement.addEventListener('webglcontextrestored', () => location.reload());
const output = new SceneOutput(renderer);
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(HORIZON); // replaced by the haze in sky.ts
const FOV = 62, FOV_ZOOM = 27;
const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.4, 250_000);
camera.up.set(0, 0, 1);
const sky = createSky();
const skylight = new THREE.HemisphereLight(0xdfe9f3, 0x8a8170, Math.PI * 0.8);
scene.add(sky, skylight);
const sun = new THREE.DirectionalLight(0xfff4e0, Math.PI * 0.55);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 1500 });
sun.shadow.camera.up.set(0, 0, 1);
scene.add(sun, sun.target);
const weather = new Weather(sun, skylight), sunward = new THREE.Vector3();
scene.add(weather);
weather.onSettled = () => {
  const sky = skyReflections(renderer);
  setReflections(sky);
  setCarReflections(sky);
};
weather.onThunder = (at, delay) => audio.thunder(at.distanceTo(camera.position), delay);
/** Any other weather than the current one. */
const otherWeather = (): WeatherId => {
  const rest = CHANGING.filter((w) => w !== weather.kind);
  return rest[Math.floor(Math.random() * rest.length)];
};
/** The one chosen in the menu, at once or little by little. */
const setWeather = (smooth = false) => {
  weather.moonAhead = moonAhead();
  const wanted = myWeather(), was = shuffled;
  shuffled = wanted === 'changing';
  weather.set(!arcade ? 'sunny' : wanted !== 'changing' ? wanted : was && smooth ? weather.kind : otherWeather(), smooth, myTime());
};
let shuffled = false;
/** The menu is on the screen: what changes in the sky can be watched. */
let watched = false;

/** Pixels a city tile may be off before a finer one is loaded. */
const CITY_ERROR = lite ? 5 : 1.6;
let origin: [number, number] = [0, 0], terrain: Terrain, cities: Cities | null = null, houses: Town | null = null, lamps: CityLights | null = null, trees: Trees | null = null, fronts: Facades | null = null, streets: Streets | null = null, pylons: Power | null = null, landmarks: Landmarks | null = null, lighthouses: Lighthouses | null = null, share = 1;
/** Detail of the ground: less when the computer can't keep up. */
function setDetail(): void {
  terrain.lodFactor = Math.max(lite ? 0.85 : 1.2, (lite ? 2.2 : 3.2) * share);
  // Rocks close by; the photos of 1956 have nothing sharper.
  terrain.closeUp = lite || share < 0.75 || !battle.arcade || battle.arcade.old ? 17 : 19;
  if (!cities) return;
  cities.errorTarget = CITY_ERROR / share;
  cities.preload!.nearDetail = lite ? 2 : share < 0.8 ? 1 : 0.5;
}
/** Places with a file of lamps (scripts/build-lamps.mjs). */
const LIT = ['barcelona', 'nuria', 'pedraforca', 'montserrat', 'costabrava', 'mallorca', 'delta', 'tarragona', 'girona'];
/** Another place: its ground instead of the one there was. */
function openGround(): void {
  terrain?.removeFromParent();
  terrain?.dispose();
  cities?.removeFromParent();
  cities?.dispose();
  houses?.removeFromParent();
  houses?.dispose();
  houses = null;
  setZone(battle.zone);
  useModernPhotos(arcade && !battle.arcade!.old);
  origin = toUTM(...battle.centre);
  terrainUniforms.uPale.value = paleRock(battle.id);
  void openWater(battle.id);
  lamps?.removeFromParent();
  lamps?.dispose();
  lamps = null;
  trees?.removeFromParent();
  trees?.dispose();
  trees = null;
  fronts?.removeFromParent();
  fronts?.dispose();
  fronts = null;
  streets?.removeFromParent();
  streets?.dispose();
  streets = null;
  pylons?.removeFromParent();
  pylons?.dispose();
  pylons = null;
  landmarks?.removeFromParent();
  landmarks?.dispose();
  landmarks = null;
  lighthouses?.removeFromParent();
  lighthouses?.dispose();
  // In the war they were kept dark.
  const old = !battle.arcade || !!battle.arcade.old, taken = battle.zone === 31 ? standIns(origin, old) : [];
  lighthouses = battle.zone === 31 ? new Lighthouses(origin, old) : null;
  if (lighthouses) scene.add(lighthouses);
  terrain = new Terrain(renderer, origin, battle.zone, battle.centre);
  scene.add(terrain);
  // Today's streets: not over the photos of 1956.
  const lit = battle.arcade && !battle.arcade.old ? (LIT.find((p) => battle.id.includes(p)) ?? (battle.arcade.city && battle !== daily.battle ? 'barcelona' : undefined)) ?? (battle === daily.battle ? daily.place : undefined) : undefined;
  if (lit) {
    scene.add((lamps = new CityLights(lit, origin, () => output.height)));
    void lamps.load().catch((err) => console.warn('street lamps unavailable', err));
    if (params.get('power') !== '0') scene.add((pylons = new Power(lit, origin)));
  }
  traffic.open(lit ?? null, origin);
  trains.open(battle.zone === 31 ? origin : null);
  const place = battle.id.replace(/^(hist|camp|quick)-|-(red|endless)$/g, '');
  // Where there are fights in both times, today's houses have a file of their own.
  const town = !battle.arcade?.old && hasTown(`${place}-today`) ? `${place}-today` : place;
  // Beside Barcelona, whose 3D city ends at the border.
  const beside = lit === 'barcelona' && battle.arcade?.city && !lite ? 'hospitalet' : null;
  if (beside || hasTown(town)) {
    scene.add((houses = beside ? new Town(beside, origin) : new Town(town)));
    houses.taken = taken;
    void houses.load().catch((err) => console.warn('houses unavailable', err));
  }
  // Today's trees; those of Vilanova, where the photo of 1956 has them too; and those of Sant Feliu, as in that photo.
  const wood = ['vilanova', 'guixols', 'costabrava'].includes(place) ? place : lit && ['barcelona', 'girona', 'tarragona', 'montserrat', 'nuria'].includes(lit) ? lit : null, solid = !!battle.arcade?.city, land = terrain;
  if (wood && battle.arcade && (solid || !['barcelona', 'girona', 'tarragona'].includes(wood)) && !lite && params.get('trees') !== '0') {
    scene.add((trees = new Trees(renderer, origin, wood, solid ? undefined : (x, y) => land.heightAt(x, y), solid ? undefined : (x, y) => land.zoomAt(x, y))));
  }
  const city = (cities = battle.arcade?.city ? new Cities(renderer, camera, origin, terrainUniforms) : null);
  if (city) {
    scene.add(city, city.ruins);
    city.trees = trees;
    if (lit === 'barcelona' && !lite && params.get('fronts') !== '0') scene.add((fronts = new Facades(origin, city.ruins, taken)), (landmarks = new Landmarks(origin)), (streets = new Streets(city.ruins, (x, y, r) => traffic.roadsNear(x, y, r))));
    // The whole area at 1 m (4 m on phones) from the moment the menu opens, and twice as fine around the aircraft.
    const r = battle.arcade!.radius;
    city.preload = { x: 0, y: 0, radius: r + 300, detail: lite ? 4 : 1, near: new THREE.Vector3(...battle.arcade!.at, 0), nearRadius: 700, nearDetail: 0.5 };
    terrain.isCovered = (box) => city.covers(box);
    terrain.hasCity = (box) => city.touches(box);
    void city.load().catch((err) => console.warn('3D city unavailable', err));
  }
  nesting = battle.arcade && (battle.arcade.coast || battle.arcade.city) && !battle.arcade.inland ? battle.arcade.radius : 0;
  setDetail();
  hud.loadMap(battle.centre, arcade && !battle.arcade!.old);
}
/** How far from the middle there may be birds; 0 = none, inland. They are put there once, when the ground has changed. */
let nesting: number | null = null;
/** How low the clouds hang: 0 as usual, 1 at the height of the fight. In a battle they get there little by little. */
let hanging = 0;
/** Low clouds behind the menu: how far above the ground (m), how many are left out (0..1), and how much of that there is now. */
const LOW_IN_MENU = 220, FEWER = 0.32;
let sparse = 0;
const cloudBase = ({ arcade: a }: Battle) => (a ? THREE.MathUtils.lerp(a.level + 0.5 * (a.ceiling - a.level), a.level - 40, THREE.MathUtils.smoothstep(hanging, 0, 1)) : 1900);
/** Heights of the ground around, measured one after another: the fog fills the lowest. */
const lie = new Array<number | null>(24).fill(null);
let nextLie = 0;
function layFog(dt: number): void {
  const eye = world?.player?.pos ?? camera.position;
  for (let k = 0; k < (mode === 'flying' ? 1 : 4); k++) {
    const i = nextLie++ % lie.length, a = i * 2.4, r = 5000 * Math.sqrt((i + 0.5) / lie.length);
    lie[i] = terrain.heightAt((world ? eye.x * 0.3 : 0) + Math.cos(a) * r, (world ? eye.y * 0.3 : 0) + Math.sin(a) * r);
  }
  const known = lie.filter((h) => h !== null).map((h) => Math.max(0, h)).sort((a, b) => a - b), { now } = weather;
  if (known.length > 5) {
    const top = known[Math.floor(known.length * 0.3)] + (weather.kind === 'mist' ? 260 : 120), by = top - weather.mistTop;
    weather.mistTop += !world || now.mist < 0.02 ? by : THREE.MathUtils.clamp(by, -5 * dt, 5 * dt);
  }
  clouds.fog.top = weather.mistTop;
  clouds.fog.thick = now.mist * MIST;
}
const groundOf = (b: Battle) => `${b.zone} ${b.centre} ${b.arcade?.city} ${!!b.arcade && !b.arcade.old}`;
let ground = '';
/** Chooses a battle; only a different place has to be loaded. */
function openBattle(b: Battle): void {
  battle = b;
  if (twoSided(b)) settings.faction = faction();
  campaign = campaigns[settings.faction];
  setColours(settings.colours, faction() === 'red');
  arcade = !!b.arcade;
  daySun(b.arcade?.sun);
  quick = b.arcade?.mode === 'quick';
  input.steepest = arcade && !settings.realistic ? 1.15 : 1.45;
  clouds.base = cloudBase(b);
  if (ground !== groundOf(b)) {
    ground = groundOf(b);
    sea.reset();
    sea.inland = terrainUniforms.uInland.value = b.arcade?.inland ?? 0;
    openGround();
  }
  showcase.level = b.arcade?.level ?? 1200;
  setWeather(watched && !world);
}
/** The ground, or the roofs where the city is loaded. */
function surfaceAt(x: number, y: number): number | null {
  const g = isOut(x, y) ? 0 : terrain.heightAt(x, y), roof = lighthouses?.roofAt(x, y) ?? cities?.roofAtPoint(x, y) ?? houses?.roofAt(x, y) ?? null;
  return roof !== null && g !== null && roof > g + 3 ? roof : g;
}
const effects = new Effects(() => output.height);
scene.add(effects);
/** What the battle leaves on the city. */
const marks = new Marks(effects, () => cities, (x, y) => terrain.heightAt(x, y), camera.position, () => houses, weather.wind);
marks.trees = () => trees;
scene.add(marks);
const clouds = new Clouds(), sea = new Sea(surfaceAt, effects);
effects.sea = sea;
scene.add(clouds, sea);
const traffic = new Traffic(() => output.height, sea);
scene.add(traffic);
const trains = new Trains(() => output.height, effects);
traffic.effects = effects;
traffic.roofAt = (x, y) => houses?.roofAt(x, y) ?? null;
marks.traffic = traffic;
marks.trains = trains;
scene.add(trains);
const birds = new Birds();
scene.add(birds);
const batch = new PlaneBatch();
scene.add(batch);
scene.onBeforeRender = (_renderer, _scene, cam) => batch.update(world?.planes ?? [], world?.player ?? null, cam);
scene.onAfterRender = () => batch.restore();
const auto = new AutoQuality(({ scale, detail, extras, smooth, glow }) => {
  output.scale = scale;
  output.glowing = glow;
  output.smooth = smooth;
  share = detail;
  effects.limit = traffic.share = trains.share = extras;
  clouds.quality = extras < 0.3 ? 0 : extras; // the slowest phones go without
  setDetail();
});

const input = new Input(renderer.domElement);
document.body.classList.toggle('fingers', touch);
const hud = new Hud($('app'));
const audio = new Audio(), radio = new Radio(audio), killcam = new KillCam(surfaceAt);
const recorder = new Recorder(effects), studio = new Studio(camera, surfaceAt, () => {
  $('pause').hidden = mode !== 'paused' && mode !== 'over';
  $('menu').hidden = mode !== 'menu';
  sharpen(false);
});

// ---------- Game state ----------
type Mode = 'menu' | 'flying' | 'paused' | 'over';
let mode: Mode = 'menu';
let world: World | null = null;
let locked: Plane | null = null;
let cockpit = false;
let downFor = 0; // s since the player was shot down
let endIn = 0; // s until the result screen
let cards = 0; // s since the wave was over: the upgrades come a moment later
let choosing = false; // between upgrades: the battle waits
let hour: TimeId = 'day'; // the last one announced
let nextWeather = 0; // s, in quick fights with changing weather
const models = new Map<PlaneId, ModelFactory>();
const fleet = new Fleet();
/** Red types of a wave and the next one. */
const redsFor = (n: number) => quick ? [...quickTypes(myPlane()), ...new Set(bossList())] : battle.arcade ? [...waveTypes(battle.arcade, n), ...waveTypes(battle.arcade, n + 1)] : [];
/** The chosen aircraft, on show in the menu. */
const showcase = new Showcase(1200, surfaceAt);
openBattle(battle);
auto.mode = settings.quality;
auto.reset();
weather.onSettled();
let wanted = 0, queue: Promise<void> = Promise.resolve();
/** Loads the player's aircraft, shows it, and then the rest unless something else is asked for meanwhile. */
function prepare(all = true): Promise<void> {
  const mine = ++wanted;
  return (queue = queue.catch(() => {}).then(() => (mine === wanted ? load(mine, all) : undefined)));
}
async function load(mine: number, all: boolean): Promise<void> {
  const id = myPlane();
  if (arcade) {
    const coat = settings.real ? 'real' : career.coat(faction());
    if (fleet.paint.rep !== coat && !world) {
      showcase.take(); // its textures go
      fleet.paint.rep = coat;
    }
    if (!world) fleet.paint.nat = settings.real ? 'real2' : otherFaction(faction());
    await fleet.load('rep', [id]);
    if (mine !== wanted) return;
    showcase.put(id, fleet.teams.rep.get(id)!);
    if (!world) fleet.keep('rep', [id]); // each one takes a lot of memory
    if (!all) return;
    if (!world) fleet.keep('nat', redsFor(firstWave));
    for (const id of blues()) {
      if (mine !== wanted) return;
      await fleet.load('rep', [id]);
    }
    for (const red of redsFor(firstWave)) {
      if (mine !== wanted) return;
      await fleet.load('nat', [red]);
    }
    return;
  }
  showcase.put(id, await loadModel(id));
  if (!all) return;
  for (const id of new Set([...battle.groups.map((g) => g.plane), ...battle.ground.flatMap((g) => g.plane ?? [])])) {
    models.set(id, await loadModel(id));
    await new Promise((done) => setTimeout(done, 0));
  }
}

function closeWorld(): void {
  studio.close();
  if (!world) return;
  tally();
  scene.remove(world);
  world.dispose();
  world = null;
  effects.reset();
  recorder.reset();
  marks.reset();
  if (weather.pace < Infinity) {
    weather.pace = Infinity;
    setWeather();
  }
}

async function startBattle(): Promise<void> {
  if (inCampaign()) {
    closeWorld(); // its losses count
    if (campaign.over || !campaign.options.includes(battle)) return leave();
  }
  if (closed()) return;
  if (isDaily() && daily.day !== today()) {
    // Past midnight: another challenge.
    closeWorld();
    daily = dailyFor(today());
    openBattle(daily.battle);
    drawMenu();
  }
  audio.start();
  input.lock();
  if (touch) wholeScreen();
  closeChoice();
  killcam.stop();
  clearTimeout(rest);
  $('menu').inert = true; // nothing else may be chosen while it loads
  $('fly').textContent = $('to-plane').textContent = t('Loading…');
  try {
    await prepare();
    await output.warm(scene, camera).catch(() => {}); // only a hitch later on
  } finally {
    $('menu').inert = false;
    drawFly();
  }
  showcase.take();
  if (!settings.flown) {
    settings.flown = true;
    save();
  }
  closeWorld();
  gains = null;
  moved = false;
  if (arcade) {
    fleet.keep('rep', blues());
    fleet.keep('nat', redsFor(firstWave));
  }
  downFor = endIn = cards = 0;
  nextWeather = CHANGES;
  radio.reset();
  weather.pace = pace();
  setWeather();
  hour = weather.time;
  locked = null;
  const events: WorldEvents = {
    news: (text, about) => hud.news(text, about, mySide()),
    sound: (kind, at) => {
      // Into the sea: water, not earth.
      const wet = (kind === 'boom' || kind === 'bomb' || kind === 'dirt') && at.z < 4 && sea.isSea(at.x, at.y), heard = !wet ? kind : kind === 'dirt' ? 'drip' : 'splash';
      audio.play(heard, at, camera);
      recorder.heard(heard, at);
      if (kind === 'hit' || kind === 'struck') hud.flash(kind);
      if (kind === 'struck') input.pads.shake(0.7, 0.5, 170);
    },
    playerDown: () => {
      downFor = 0.001;
      input.pads.shake(1, 1, 600);
    },
    announce: (text, seconds) => hud.announce(text, seconds),
    bounced: () => input.aimAt(world!.player!.fwd),
    struckByLightning: (at) => weather.strike(camera.position, at),
    wave: (n) => {
      if (myWeather() === 'changing' && n > firstWave) changeWeather();
      // Pieces of the last wave are still falling; and of the one before, if the last one was over in no time.
      const now = world?.time ?? 0, rules = battle.arcade!, old = [n - 1, ...(now - waveAt < 45 ? [n - 2, n - 3] : [])].filter((k) => k > 0);
      waveAt = now;
      fleet.keep('nat', [...(world instanceof ArcadeWorld ? world.wrecks('nat') : []), ...old.flatMap((k) => [...waveTypes(battle.arcade!, k)]), ...redsFor(n)]);
      void fleet.load('nat', redsFor(n));
      if (rules.strike) {
        fleet.keep('rep', [...(world instanceof ArcadeWorld ? world.wrecks('rep') : []), ...old.flatMap((k) => strikeType(rules, k)), ...blues(n)]);
        void fleet.load('rep', blues(n));
      }
    },
  };
  pylons?.mend();
  world = arcade
    ? new ArcadeWorld(battle, { realistic: realistic(), plane: myPlane(), skill: Number(mySkill()), planes: quick ? settings.quickPlanes : massive, freeForAll: settings.quickGame === 'all', blue: quick ? blueOf() : undefined, bosses: quick ? bossList() : undefined, ground: quick ? GROUND[settings.quickGround] : undefined, stock: inCampaign() && !battle.arcade!.post ? campaign.hangar[myPlane() as keyof Hangar] : undefined, crew: inCampaign() ? campaign.crew(battle, myPlane()) : undefined, weather: weather.now, clouds }, terrain, origin, fleet.teams, effects, events, surfaceAt, marks, pylons)
    : new World(battle, settings.side, myPlane(), { enemy: Number(settings.skill), friend: 0.5 }, terrain, origin, models, effects, events);
  if (world instanceof ArcadeWorld) {
    world.wave = Math.min(firstWave, world.waves) - 1;
    if (!quick) world.catchUp(world.wave);
  }
  scene.add(world);
  face(world.player!);
  if (!quick) hud.announce(`${tb(battle.name)}\n${tb(battle.orders[mySide()])}`, arcade ? 3 : 9);
  show('flying');
  statistics.count('battle_start', aboutBattle());
}

/** For the statistics. */
const aboutBattle = () => ({ battle: isDaily() ? 'daily' : battle.id, flight: realistic() ? 'realistic' : 'arcade', aircraft: myPlane(), quality: auto.mode });
function countEnd(result: string): void {
  if (world) statistics.count('battle_end', { ...aboutBattle(), result, seconds: Math.round(world.time), ...(world instanceof ArcadeWorld ? { wave: world.wave } : {}) });
}

/** Looks where the aircraft is going; a gunner, at what comes from behind. */
function face(p: Plane): void {
  look.copy(p.fwd);
  if (atPost()) {
    // Where the bombers come from.
    const { from, at } = battle.arcade!, a = THREE.MathUtils.degToRad((from[0] + from[1]) / 2);
    look.set(at[0] + Math.cos(a) * 3000 - p.pos.x, at[1] + Math.sin(a) * 3000 - p.pos.y, 0).normalize().setZ(0.16).normalize();
  } else if (isGunner()) look.negate().setZ(0.12).normalize();
  input.aimAt(look);
  camDir.copy(look);
}
const isGunner = () => world instanceof ArcadeWorld && world.gunner;
/** Flying on after winning a quick fight. */
const roaming = () => world instanceof ArcadeWorld && world.freeFlight;
/** The player has the aircraft in hand: the battle goes on, or it is won and they fly on. */
const playing = () => world?.outcome === 'running' || roaming();
/** Serving the anti-aircraft battery. */
const atPost = () => world instanceof ArcadeWorld && !!world.post;

/** Texts of the battles; the historical ones, off the menu, are only in English. */
const tb = (text: string) => (arcade ? t(text) : text);
const CHANGES = 70; // s
function changeWeather(): void {
  weather.set(otherWeather(), true);
  radio.weather(weather.kind);
}

const skillName = () => t({ '0.2': 'Novice enemy pilots', '0.5': 'Trained enemy pilots', '0.85': 'Veteran enemy pilots' }[mySkill()] ?? 'Trained enemy pilots');

/** What the last game has added to the player's career. */
let gains: Gains | null = null;
/** Campaign: missions already written down, and the aircraft that arrived after the last one. */
const counted = new WeakSet<World>();
let report: Report | null = null;
/** Who holds each place of the missions, and whether the last one has changed hands. */
const front = new Front(ARENAS.filter((b) => b.arcade!.mode === 'mission').map((b) => b.id));
let moved = false;
/** When the last wave began, in seconds of the battle. */
let waveAt = 0;
/** Counts a game, over or left halfway. */
function tally(): void {
  if (!(world instanceof ArcadeWorld)) return;
  world.countHarm();
  if (!whole) return;
  const over = world.outcome !== 'running';
  if (over && battle.arcade!.mode === 'mission' && !isReal() && !isDaily()) moved = front.fought(placeOf(battle), faction(), world.outcome === 'won');
  if (inCampaign() && !counted.has(world)) {
    counted.add(world);
    report = campaign.record(world.battle, over ? world.outcome === 'won' : null, world.choice.plane, world.stock, world.crew ?? [], world.score, { kills: world.playerKills, downs: world.ownLosses });
  }
  const got = career.finish({ w: world, won: world.outcome === 'won', mode: battle.arcade!.mode, weather: weather.kind, day: isDaily() && over ? daily.day : null, planes: quick ? settings.quickPlanes : 0 });
  if (got) gains = got;
}

function show(m: Mode): void {
  mode = m;
  if (m === 'over') {
    tally();
    countEnd(world!.outcome === 'won' ? 'won' : 'lost');
  }
  $('choice').hidden = m !== 'flying' || !choosing;
  if (m !== 'flying') radio.hush();
  $('menu').hidden = m !== 'menu';
  document.body.classList.toggle('flying', m === 'flying');
  $('pause').hidden = m !== 'paused' && m !== 'over';
  if (m === 'paused' || m === 'over') {
    const w = world!;
    const won = w.outcome === 'won';
    $('p-title').textContent = m === 'paused' ? t('Paused') : won ? t('Mission accomplished') : t('Mission failed');
    $('p-text').textContent = m === 'paused' ? tb(battle.orders[mySide()]) : `${battle.name}, ${battle.date}. ${battle.goal.what[0].toUpperCase()}${battle.goal.what.slice(1)}: ${w.progress} (needed: ${battle.goal.need}).`;
    let rows: [string, number][] = [
      [t('Aircraft you shot down'), w.playerKills], ['Ground targets you destroyed', w.playerGround],
      [`${SIDE_NAME[settings.side]} aircraft lost`, w.losses[settings.side]], [`${SIDE_NAME[enemyOf(settings.side)]} aircraft lost`, w.losses[enemyOf(settings.side)]],
    ];
    if (w instanceof ArcadeWorld) {
      const best = bests[bestKey()] ?? 0;
      if (w.quick) {
        const all = w.freeForAll;
        if (m === 'over') $('p-title').textContent = won ? (all ? t('The last one flying') : t('Victory')) : all ? t('Out of the fight') : t('Defeat');
        $('p-text').textContent = `${battle.name} · ${all ? t('Free for all, {n} aircraft', { n: settings.quickPlanes }) : t('{blue} blue against {red} red', { blue: blueOf(), red: settings.quickPlanes - blueOf() })} · ${bossList().length ? `${t('Super bosses')}: ${bossList().length} · ` : ''}${skillName()}`;
      } else if (m === 'over') {
        $('p-title').textContent = won ? t('All waves cleared') : t('Game over');
        $('p-text').textContent = w.score > best && ranked() ? t('A new record!') : `${w.ending || (won ? '' : t('You have no aircraft left.'))} ${tb(battle.name)} · ${w.waves < Infinity ? t('Wave {n} of {all}', { n: w.wave, all: w.waves }) : t('Wave {n}', { n: w.wave })}`;
        if (w.score > best && ranked()) {
          for (const k of Object.keys(bests)) if (k.startsWith('daily ') && !k.startsWith(`daily ${daily.day}`)) delete bests[k]; // only today's
          bests[bestKey()] = w.score;
          try {
            localStorage.setItem('combat-best', JSON.stringify(bests));
          } catch {
            /* private window */
          }
        }
      }
      rows = [[t('Score'), w.score], [t('Best score'), Math.max(best, m === 'over' && ranked() ? w.score : 0)], [t('Wave'), w.wave], [t('Aircraft you shot down'), w.playerKills], [t('Longest combo'), w.bestCombo]];
      if (inCampaign()) rows = [[t('Score'), w.score], [t('Wave'), w.wave], [t('Aircraft you shot down'), w.playerKills], ...(w.stock === null ? [] : [[t('Aircraft of the squadron lost'), w.losses.rep], [t('Aircraft left in the squadron'), m === 'over' ? campaign.aircraft : w.stock]] as [string, number][])];
      if (w.quick) {
        rows = [[t('Score'), w.score], [t('Aircraft you shot down'), w.playerKills], [t('Longest combo'), w.bestCombo]];
        if (w.freeForAll) rows.push([t('Your place by kills'), w.place], ...w.leaders.map((p): [string, number] => [`${p.pilot} (${p.spec.nick})`, p.kills]));
        else rows.push([t('Blue aircraft lost'), w.losses.rep], [t('Red aircraft lost'), w.losses.nat]);
      }
    }
    if (w instanceof ArcadeWorld && w.harmPoints) rows.splice(1, 0, [t('Damage to the town'), w.harmPoints]);
    $('stats').innerHTML = rows.map(([k, v]) => `<tr><td>${k}</td><td>${number(v)}</td></tr>`).join('');
    const got = w instanceof ArcadeWorld ? w.loadout.list : [];
    $('p-upgrades').textContent = got.length ? `${t('Upgrades')}: ${got.map(({ upgrade, level }) => t(upgrade.name) + (level > 1 ? ` ×${level}` : '')).join(' · ')}` : '';
    $('p-gains').innerHTML = (m === 'over' && report && inCampaign() ? reportHtml(report) : '') + (m === 'over' && moved ? `<div>⚑ <b>${t('{place} is now in the hands of {side}', { place: placeName(placeOf(battle)), side: HERO[front.holder(placeOf(battle))!] })}</b> · ${frontText()}</div>` : '') + (m === 'over' && gains ? gainsHtml(gains) : '');
    // A quick fight that is won can be flown on; the menu is then in the pause.
    const flyOn = m === 'over' && quick && won;
    $('resume').hidden = m === 'over' && !flyOn;
    $('resume').textContent = flyOn ? t('Continue flying') : t('Continue');
    $('quit').hidden = flyOn;
    $('replay').hidden = !lastKill();
    $('clip').hidden = !canFilm || !lastKill();
    $('front-page').hidden = m !== 'over' || !arcade;
    tellPaper(m === 'over' && arcade);
    $('again').hidden = inCampaign();
    $('quit').className = m === 'over' && inCampaign() ? $('resume').className : '';
    $('quit').textContent = !inCampaign() ? t('Choose a battle') : m === 'over' && !campaign.over ? t('Next mission') : t('Back to the campaign');
    if (m === 'over' && inCampaign() && campaign.over) $('p-text').textContent = verdict();
  }
  if (m !== 'flying' && document.pointerLockElement) document.exitPointerLock();
}

// ---------- Menu ----------
const options = (side: Side) => isDaily() ? [daily.plane] : arcade ? battle.arcade!.planes ?? ARCADE_PLANES : [...new Set(battle.groups.filter((g) => g.side === side && SPECS[g.plane].guns.length && !g.delay).map((g) => g.plane))];
type Step = 'battle' | 'plane';
let step: Step = 'battle', rest = 0;
const picture = (name: string) => `${import.meta.env.BASE_URL}menu/${name}.webp`;
/** The same place in another mode, or the first one it has. */
const MODES = [
  { of: () => mine().arenas.filter((b) => b.arcade!.mode === 'mission'), name: 'Mission', about: 'Five or six waves: defend or attack' },
  { of: () => mine().arenas.filter((b) => b.arcade!.mode === 'endless'), name: 'Endless', about: 'As long as you last' },
  { of: () => mine().historic, name: 'Historical', about: 'Real battles of the war, 1936–39' },
  { of: () => mine().campaign, name: 'Campaign', about: 'Choose your missions; what you lose stays lost' },
  { of: () => QUICK, name: 'Quick fight', about: 'One fight, your way' },
  { of: () => [daily.battle], name: 'Daily challenge', about: 'The same for everyone, new every day' },
];
const placeOf = (b: Battle) => b === daily.battle ? daily.place : b.id.replace(/-red$/, '').replace(/^(quick|hist|camp)-|-endless$/, '');
const PLACES: Record<string, string> = { barcelona: 'Barcelona', pedraforca: 'Pedraforca', montserrat: 'Montserrat', nuria: 'Vall de Núria', costabrava: 'Costa Brava', delta: 'Delta de l’Ebre', tarragona: 'Tarragona', girona: 'Girona', guixols: 'Sant Feliu de Guíxols', amposta: 'Amposta', vilanova: 'Vilanova i la Geltrú', mallorca: 'Mallorca', rovira: 'Turó de la Rovira', campredo: 'Campredó', penedes: 'Penedès', ebro: 'Ebre', vilajuiga: 'Vilajuïga', segre: 'Balaguer', senia: 'La Sénia', nit: 'Barcelona' };
/** The city in 3D that the battle is over. */
const cityName = () => ['tarragona', 'girona'].includes(placeOf(battle)) ? placeName(placeOf(battle)) : 'Barcelona';
const placeName = (place: string) => (place === 'nit' ? t('Barcelona by night') : PLACES[place]);
/** How the campaign ended. */
const verdict = () => `${t(campaign.aircraft <= 0 ? 'The squadron has no aircraft left.' : campaign.won >= 4 ? (settings.faction === 'red' ? 'The war was won. What it cost was seen from the air.' : 'The war was lost, but not in your sky.') : 'The squadron held out to the end.')} ${t('Missions won: {n} of {all}. Aircraft left: {k}. Points: {p}.', { n: campaign.won, all: STAGES, k: campaign.aircraft, p: number(campaign.score) })}`;
const goTo = (b: Battle) => {
  if (b === battle) return;
  const before = ground;
  openBattle(b);
  if (ground !== before) {
    // Hides the ground while the first of it arrives.
    $('veil').className = 'on';
    veiled = performance.now();
  }
  history.replaceState(null, '', `?battle=${b.id}${firstWave > 1 ? `&wave=${firstWave}` : ''}${massive ? `&planes=${massive}` : ''}${params.get('unlock') ? `&unlock=${params.get('unlock')}` : ''}`);
  drawMenu();
  void prepare();
};
let veiled = 0;
/** Targets on the ground in a quick fight. */
const GROUND = [0, 6, 14];
const SKIES: [WeatherId | 'changing', string][] = [['sunny', '☀️'], ['cloudy', '☁️'], ['low', '🌥️'], ['mist', '🌁'], ['fog', '🌫️'], ['showers', '🌦️'], ['rain', '🌧️'], ['storm', '⛈️'], ['snow', '❄️'], ['changing', '🔀']];

/** A button to choose something; `html` is what it shows. */
function option(html: string, on: boolean, pick: () => void, className = ''): HTMLButtonElement {
  const el = document.createElement('button');
  el.innerHTML = html;
  el.className = className;
  el.setAttribute('aria-pressed', String(on));
  el.onclick = pick;
  return el;
}
/** Fills a box again; the keyboard stays where it was. */
function fill(id: string, items: HTMLElement[]): void {
  const box = $(id), all = [...box.querySelectorAll('button')], at = all.indexOf(document.activeElement as HTMLButtonElement);
  box.replaceChildren(...items);
  if (at >= 0) box.querySelectorAll('button')[at]?.focus();
}
const changed = (then: () => void) => () => {
  then();
  save();
  drawMenu();
};

/** There is no aircraft to choose: straight from the battle to the guns. */
const straight = () => !!battle.arcade?.post;
function goStep(to: Step): void {
  if (to === 'plane' && straight()) return void startBattle();
  step = to;
  $('menu').dataset.step = to;
  $('step-battle').hidden = to !== 'battle';
  $('step-plane').hidden = to !== 'plane';
  for (const b of document.querySelectorAll<HTMLElement>('#steps button')) {
    if (b.dataset.go === to) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
  }
  if (to === 'plane') {
    ($<HTMLDetailsElement>('help')).open = !settings.flown && window.innerWidth > 760 && window.innerHeight > 760;
    $('planes').querySelector<HTMLElement>('[aria-checked=true]')?.focus();
  }
}

function choosePlane(id: PlaneId): void {
  if (isDaily()) return;
  settings.plane = id;
  save();
  drawPlanes();
  void prepare(false);
  // The enemies, once the player has stopped looking around.
  clearTimeout(rest);
  rest = window.setTimeout(() => void prepare(), 1500);
}
/** The aircraft before or after the chosen one. */
function nextPlane(by: number): void {
  const all = lined(), i = all.indexOf(myPlane());
  choosePlane(all[(i + by + all.length) % all.length]);
  $('planes').querySelector<HTMLElement>('[aria-checked=true]')?.focus();
}

/** The aircraft still has to be earned. */
const shut = (id: PlaneId) => arcade && !isDaily() && career.missing(id) > 0;
const closed = () => shut(myPlane());
/** The aircraft as the menu shows them: those that can be flown, then the closed ones, the next to open first. */
const lined = () => options(mySide()).map((id) => ({ id, need: shut(id) ? NEEDS[id] ?? 0 : 0 })).sort((a, b) => a.need - b.need).map(({ id }) => id);
const progressBar = (id: PlaneId) => `<progress max="${NEEDS[id]}" value="${NEEDS[id]! - career.missing(id)}"></progress>`;
function drawFly(): void {
  $<HTMLButtonElement>('fly').disabled = closed();
  $('fly').textContent = closed() ? `🔒 ${t('Locked')}` : t('Fly');
  $('to-plane').textContent = straight() ? t('To the guns') : t('Choose your aircraft');
  document.querySelector<HTMLElement>('#steps [data-go=plane]')!.hidden = straight();
  $('p-need').hidden = !closed();
  if (closed()) $('p-need').innerHTML = `<b>🔒 ${t('Locked')}</b>${t('Opens with {n} more points', { n: number(career.missing(myPlane())) })}${progressBar(myPlane())}<small>${number(career.points)} / ${number(NEEDS[myPlane()]!)} · ${t('Every fight earns more.')}</small>`;
}
/** Paint schemes, the ones to earn too. */
function drawPaints(): void {
  $('paints').hidden = !arcade;
  if (!arcade) return;
  fill('paint', (['blue', ...(Object.keys(SCHEMES) as Scheme[]), 'own'] as const).map((p) => {
    const medal = MEDALS.find((m) => m.paint === p), mine = career.hasPaint(p), name = t({ own: 'Your own', blue: faction() === 'red' ? 'Red' : 'Blue', silver: 'Silver', desert: 'Desert', forest: 'Forest', night: 'Night', sea: 'Sea', gold: 'Gold' }[p]);
    const el = option(p === 'own' ? '✎' : mine ? '' : '🔒', career.paint === p, () => {
      career.paint = p;
      drawPaints();
      void prepare(false);
    });
    el.disabled = !mine;
    el.style.background = swatch(p === 'own' ? ownName(career.own) : p === 'blue' ? faction() : p);
    el.title = mine || !medal ? name : `${name}: ${t('medal “{name}”', { name: t(medal.name) })}`;
    el.setAttribute('aria-label', el.title);
    return el;
  }));
  drawOwn();
}
let repaint = 0;
/** The player's own colours and stickers. */
function drawOwn(): void {
  const on = career.paint === 'own', { own } = career;
  $('own').hidden = !on;
  $('info').classList.toggle('painting', on);
  if (!on) return;
  const change = (what: Partial<OwnPaint>) => {
    career.own = { ...career.own, ...what };
    drawPaints();
    clearTimeout(repaint);
    repaint = window.setTimeout(() => void prepare(false), 250);
  };
  const NAMES: Record<string, string> = { '#f2f1ea': t('White'), '#b4bbc0': t('Silver'), '#5c656d': t('Grey'), '#1c2128': t('Black'), '#b3241d': t('Red'), '#d8641f': t('Orange'), '#e8b92e': t('Yellow'), '#c6a56b': t('Sand'), '#7a5636': t('Brown'), '#4d6138': t('Olive'), '#2e8b57': t('Green'), '#2a9d8f': t('Turquoise'), '#8ecbff': t('Sky blue'), '#1f5fae': t('Blue'), '#263a73': t('Navy blue'), '#7b3f98': t('Purple'), '#d9588f': t('Pink') };
  const colours = (key: 'top' | 'second' | 'bottom' | 'bands') => fill(`own-${key}`, PALETTE.map((c) => {
    const el = option('', own[key] === c, () => change({ [key]: c }));
    el.style.background = c;
    el.title = NAMES[c];
    el.setAttribute('aria-label', el.title);
    return el;
  }));
  for (const key of ['top', 'second', 'bottom', 'bands'] as const) colours(key);
  $('own-second').hidden = $('own-second-title').hidden = own.pattern === 'plain';
  /** Closed until there are enough medals. */
  const earned = (el: HTMLButtonElement, id: string, name: string) => {
    const missing = career.sticker(id);
    el.disabled = missing > 0;
    el.title = missing ? `${name}: ${missing === 1 ? t('one more medal') : t('{n} more medals', { n: missing })}` : name;
    el.setAttribute('aria-label', el.title);
    return el;
  };
  const patterns = { plain: t('Plain'), blotches: t('Blotches'), splinter: t('Splinter'), tiger: t('Tiger') };
  fill('own-pattern', PATTERNS.map((p) => earned(option(`${career.sticker(p) ? '🔒 ' : ''}${patterns[p]}`, own.pattern === p, () => change({ pattern: p })), p, patterns[p])));
  const emblems: Record<string, string> = { falcon: t('Falcon'), flame: t('Flame'), star: t('Star'), bolt: t('Lightning'), stripes: t('Four stripes'), sun: t('Sun'), moon: t('Moon'), rose: t('Rose'), shark: t('Shark'), bull: t('Bull'), dragon: t('Dragon'), skull: t('Skull'), crown: t('Crown') };
  fill('own-emblem', ['', ...EMBLEMS.map((e) => e.id)].map((id) => earned(option(id ? emblemSvg(id) + (career.sticker(id) ? '<i aria-hidden="true">🔒</i>' : '') : '✕', own.emblem === id, () => change({ emblem: id })), id, id ? emblems[id] : t('None'))));
  const number = $<HTMLInputElement>('own-number');
  number.value = String(own.number);
  $('own-figures').textContent = own.number ? String(own.number) : t('None');
  number.oninput = () => change({ number: Number(number.value) });
}

/** Has cannon, that sound deeper than machine guns. */
const gainsHtml = (g: Gains) => [
  `<b>${t('+{n} career points', { n: number(g.points) })}</b> (${number(career.points)})`,
  ...g.medals.map((m) => `${m.icon} ${t('New medal: {name}', { name: `<b>${t(m.name)}</b>` })}${m.paint ? ` · ${t('and a new paint scheme')}` : ''}`),
  ...g.planes.map((id) => `✈️ ${t('New aircraft: {name}', { name: `<b>${SPECS[id].name}</b>` })}`),
].join('<br />');
function drawMedals(): void {
  const { next } = career, need = next ? NEEDS[next]! : 0;
  $('m-points').innerHTML = `<b>${number(career.points)}</b> ${t('career points')}${next ? ` · ${t('Next aircraft: {name}, at {n}', { name: SPECS[next].name, n: number(need) })}<progress max="${need}" value="${career.points}"></progress>` : ''}`;
  $('m-news').innerHTML = gains && (gains.medals.length || gains.planes.length) ? gainsHtml(gains) : '';
  $('m-list').innerHTML = MEDALS.map((m) => `<div class="medal${career.has(m.id) ? ' got' : ''}"><i aria-hidden="true">${m.icon}</i><div><b>${t(m.name)}</b><small>${t(m.text)}</small>${m.paint ? `<small><em style="background:${swatch(m.paint)}"></em>${t('Paint scheme')}</small>` : ''}</div></div>`).join('');
}
const openMedals = () => {
  drawMedals();
  $('medals').hidden = false;
  $('m-close').focus();
};

/** The older ones are better known by their type than by their nickname. */
const shortName = (id: PlaneId) => (/^(Polikarpov|Fiat|Messerschmitt Bf) /.test(SPECS[id].name) ? SPECS[id].name.replace(/^\w+ /, '') : SPECS[id].nick);
function drawPlanes(): void {
  const all = lined(), ready = all.filter((id) => !shut(id) && !gone(id)).length, waiting = all.filter(shut);
  if (!all.includes(myPlane())) settings.plane = all[0];
  const mine = myPlane();
  /** Stands before its aircraft, as one more card. */
  const heading = (icon: string, text: string, n: number, more = '', className = '') => {
    const el = document.createElement('div');
    el.className = `group ${className}`;
    el.innerHTML = `<b><i aria-hidden="true">${icon}</i> ${n}</b>${text}${more && `<span>${more}</span>`}`;
    return el;
  };
  const cards: HTMLElement[] = all.map((id) => {
    const need = shut(id) ? `<i aria-hidden="true">🔒</i>` : '', points = shut(id) ? `<small>${t('{n} points', { n: number(NEEDS[id]!) })}</small>${progressBar(id)}` : '';
    const el = option(`<span class="pic"><img src="${picture(faction() === 'red' ? `${id}-red` : id)}" alt="" />${need}</span>${shortName(id)}${inCampaign() ? ` × ${campaign.hangar[id as keyof Hangar] ?? 0}` : ''}${points}`, false, () => choosePlane(id), shut(id) || gone(id) ? 'shut' : '');
    el.disabled = gone(id);
    el.removeAttribute('aria-pressed');
    el.setAttribute('role', 'radio');
    el.setAttribute('aria-checked', String(id === mine));
    el.tabIndex = id === mine ? 0 : -1;
    el.title = shut(id) ? `${SPECS[id].name}: ${t('Locked')}. ${t('Opens with {n} more points', { n: number(career.missing(id)) })}` : SPECS[id].name;
    el.setAttribute('aria-label', el.title);
    return el;
  });
  if (waiting.length) {
    cards.splice(all.length - waiting.length, 0, heading('🔒', t('Still locked'), waiting.length, t('You have {n} points', { n: number(career.points) }), all.length > 10 ? 'closed first' : 'closed'));
    if (ready) cards.unshift(heading('✓', t('Ready to fly'), ready));
  }
  fill('planes', cards);
  $('p-name').textContent = SPECS[mine].name;
  $('p-about').textContent = arcade ? t(ARCADE_ABOUT[mine]!) : SPECS[mine].about;
  const h = handling(mine, realistic()), bar = (name: string, v: number) => `<span>${name}</span><i style="--v:${Math.round(14 + v * 86)}%"></i>`;
  $('p-stats').hidden = !arcade || mine === 'sb2';
  $('p-stats').innerHTML = `<span>${t('Top speed')}</span><b>${number(h.kmh)} km/h</b>${bar(t('Speed'), h.speed)}${bar(t('Turning'), h.turn)}${bar(t('Rolling'), h.roll)}${bar(t('Firepower'), h.fire)}${bar(t('Toughness'), h.strength)}${battle.arcade?.gunsOnly ? '' : `<span>${t('Missiles')}</span><b>${h.missiles}</b>`}`;
  drawFly();
  drawPaints();
  drawCrew();
}

/** What the squadron gets for a mission that is won. */
function rewardText(r: Reward): string {
  const all = [...campaign.types.flatMap((id) => (r[id] ? [t('{n} × {type}', { n: r[id]!, type: shortName(id) })] : [])), ...(r.pilots ? [t('a new pilot')] : []), ...(r.rest ? [t('the wounded come back')] : [])];
  return all.join(' · ');
}
const RANK_NAMES = () => [t('novice'), t('trained'), t('veteran'), t('ace')];
/** After a mission: who has shot down what, who hasn't come back, and what has arrived. */
function reportHtml(r: Report): string {
  const lines = r.pilots.filter((p) => p.kills || p.fate !== 'ok' || p.risen).map((p) => {
    const what = [...(p.fate === 'lost' ? [t('lost')] : p.fate === 'hurt' ? [t('wounded: misses the next mission')] : []), ...(p.kills ? [t(p.kills === 1 ? '1 shot down' : '{n} shot down', { n: p.kills })] : []), ...(p.risen ? [t('now {rank}', { rank: RANK_NAMES()[p.risen] })] : [])];
    return `${p.fate === 'lost' ? '✝' : p.fate === 'hurt' ? '✚' : '✈️'} <b>${p.name}</b>: ${what.join(', ')}`;
  });
  if (r.reward && rewardText(r.reward)) lines.push(`🎁 ${t('For the squadron')}: <b>${rewardText(r.reward)}</b>`);
  return lines.map((l) => `<div>${l}</div>`).join('');
}
function drawCampaign(): void {
  $('b-campaign').hidden = !inCampaign();
  $('c-log').hidden = !inCampaign();
  if (!inCampaign()) return;
  drawLog();
  $('c-state').textContent = campaign.over ? verdict() : `${t('Stage {n} of {all}', { n: campaign.stage + 1, all: STAGES })} · ${campaign.types.map((id) => `${campaign.hangar[id] ?? 0} × ${shortName(id)}`).join(', ')} · ${((n) => (n === 1 ? t('1 pilot') : t('{n} pilots', { n })))(campaign.pilots.filter((p) => p.state !== 'lost').length)}`;
  $('c-path').replaceChildren(...Array.from({ length: STAGES }, (_, i) => {
    const el = document.createElement('li'), p = campaign.playedIn(i);
    el.className = p ? (p.won ? 'won' : 'lost') : i === campaign.stage && !campaign.over ? 'now' : '';
    el.textContent = p ? `${p.won ? '✓' : '✗'} ${placeName(placeOf(p.battle))}` : String(i + 1);
    if (p) el.title = p.won ? t('Won') : t('Lost');
    return el;
  }));
  $('c-restart').hidden = !campaign.started;
  $('c-restart').textContent = campaign.over ? t('New campaign') : t(sure ? 'Click again to lose this campaign' : 'Start again');
}
const GIFT_TEXT = (): Record<Gift, [icon: string, name: string, text: string]> => ({
  eyes: ['👁️', t('Sharp eyes'), t('While they fly with you, you see aircraft from farther away.')],
  aim: ['🎯', t('Marksman'), t('Their hits do more damage.')],
  tough: ['🛡️', t('Tough'), t('Their aircraft takes more hits.')],
  lucky: ['🍀', t('Lucky'), t('More likely to come back after being shot down.')],
  guard: ['🤝', t('Guardian'), t('Goes for whoever is chasing you.')],
  quick: ['📖', t('Fast learner'), t('Gains experience faster.')],
});
/** Campaign: a page for the player and for each pilot; those who didn't come back, at the end. */
function drawLog(): void {
  const gifts = GIFT_TEXT(), names = RANK_NAMES(), titles = { ace: t('Ace: five victories'), double: t('Double ace: ten victories'), faithful: t('Four missions flown'), wound: t('Wounded in action') };
  const medals = (p: { kills: number; flown: number; wounds?: number }) => honours(p).map((h) => `<span title="${titles[h.id]}">${h.icon}</span>`).join('');
  const { own } = campaign, row = (name: string, what: string, p: { kills: number; flown: number; wounds?: number }, state = '') => `<tr class="${state}"><th scope="row">${name}</th><td>${what}</td><td>${p.flown}</td><td>${p.kills}</td><td>${medals(p)}</td></tr>`;
  const head = `<tr><th scope="col">${t('Pilot')}</th><th scope="col"></th><th scope="col">${t('Missions')}</th><th scope="col">${t('Victories')}</th><th scope="col"></th></tr>`;
  const page = (p: Wingman) => {
    const [icon, gift, about] = gifts[giftOf(p.name)];
    return `<span title="${about}">${icon} ${gift}</span> · ${names[rankOf(p.xp)]}${p.state === 'hurt' ? ` · ✚ ${t('wounded')}` : ''}`;
  };
  const here = campaign.pilots.filter((p) => p.state !== 'lost').sort((a, b) => b.kills - a.kills || b.xp - a.xp), gone = campaign.pilots.filter((p) => p.state === 'lost');
  $('c-pages').innerHTML = `<table>${head}${row(HERO[settings.faction], `${t('You')} · ${t('aircraft lost: {n}', { n: own.downs })}`, own, 'me')}${here.map((p) => row(p.name, page(p), p)).join('')}</table>`
    + (gone.length ? `<h3>${t('In memory')}</h3><table>${gone.map((p) => {
      const b = mine().campaign.find((c) => c.id === p.end);
      return row(`✝ ${p.name}`, b ? t('Lost over {place}', { place: placeName(placeOf(b)) }) : t('lost'), p, 'gone');
    }).join('')}</table>` : '');
}
/** Campaign: the pilots, to choose who flies. */
function drawCrew(): void {
  const on = inCampaign() && !battle.arcade!.post;
  $('crew').hidden = !on;
  if (!on) return;
  const plane = myPlane(), flying = campaign.flying(battle, plane), seats = campaign.seats(battle, plane), names = RANK_NAMES(), gifts = GIFT_TEXT();
  $('crew-title').textContent = t('Who flies with you: {n} of {all}', { n: flying.length, all: seats });
  fill('pilots', campaign.pilots.map((p) => {
    const rank = rankOf(p.xp), state = p.state === 'lost' ? t('lost') : p.state === 'hurt' ? t('wounded') : names[rank];
    const el = option(`<b>${p.name}</b><small>${p.state === 'ok' ? `<i aria-hidden="true">${'★'.repeat(rank)}${'☆'.repeat(3 - rank)}</i> ` : p.state === 'hurt' ? '✚ ' : '✝ '}${state}</small><small>${gifts[giftOf(p.name)][0]} ${gifts[giftOf(p.name)][1]}</small>`, flying.includes(p), () => {
      campaign.toggle(p.name, battle, plane);
      drawCrew();
    });
    el.title = gifts[giftOf(p.name)][2];
    el.disabled = p.state !== 'ok' || (!flying.includes(p) && flying.length >= seats);
    return el;
  }));
}
/** Which faction to fly for: both play every battle, one defending and the other attacking. */
function drawSides(): void {
  $('side-title').hidden = $('sides').hidden = arcade ? !twoSided() : false;
  if (!arcade) {
    fill('sides', (['rep', 'nat'] as const).map((s) => option(`${SIDE_NAME[s]}<small>${battle.orders[s]}</small>`, settings.side === s, changed(() => {
      settings.side = s;
      drawPlanes();
      void prepare();
    }))));
    return;
  }
  $('front').hidden = !twoSided() || isReal();
  $('front').textContent = frontText();
  if (!twoSided()) return;
  const names = isReal() ? { blue: t('Republic'), red: t('Franco’s side') } : HERO;
  fill('sides', (['blue', 'red'] as const).map((f) => option(`${names[f]}<small>${t((f === faction() ? battle : twin(battle)).orders.rep)}</small>`, faction() === f, () => {
    if (f === faction()) return;
    sure = false;
    settings.faction = f;
    campaign = campaigns[f];
    goTo(inCampaign() ? nextMission() : twin(battle));
    save();
  }, `side ${f}`)));
}
const frontText = () => `${t('The front')}: ${HERO.blue} ${front.count('blue')} · ${HERO.red} ${front.count('red')}`;
/** Starting again has been asked for once. */
let sure = false;

function drawMenu(): void {
  drawSides();
  drawCampaign();
  const place = placeOf(battle);
  fill('modes', MODES.map((m) => option(`<b>${t(m.name)}</b><small>${t(m.about)}</small>`, m.of().includes(battle), () => goTo(m.name === 'Campaign' ? nextMission() : m.of().find((b) => placeOf(b) === place) ?? m.of()[0]))));
  const inMode = inCampaign() ? (campaign.over ? [] : campaign.options) : MODES.find((m) => m.of().includes(battle))?.of() ?? [];
  document.querySelector('.panel')!.classList.toggle('stages', inCampaign());
  fill('places', inMode.map((b) => {
    const best = quick ? 0 : b === daily.battle ? bests[`daily ${daily.day}${realistic() ? ' realistic' : ''}`] : bests[b.id + (realistic() ? ' realistic' : '')];
    const el = option(`<span>${placeName(placeOf(b))}<small>${inCampaign() ? (rewardText(campaign.rewardOf(b)) && `${t('If you win')}: ${rewardText(campaign.rewardOf(b))}`) : best ? `${t('Best score')}: ${number(best)}` : ''}</small></span>`, b === battle, () => goTo(b), inMode.length > 2 ? 'small-one' : '');
    el.style.backgroundImage = `url("${picture(placeOf(b))}")`;
    const holder = twoSided(b) && !isReal(b) && front.holder(placeOf(b));
    if (holder) el.insertAdjacentHTML('beforeend', `<em class="${holder}">⚑ ${HERO[holder]}</em>`);
    return el;
  }));
  $('quick').hidden = !quick;
  document.querySelector('.panel')!.classList.toggle('wide', quick);
  $('b-text').hidden = quick;
  $('b-name').textContent = tb(battle.name);
  $('b-date').textContent = isDaily() ? new Date(daily.day).toLocaleDateString(language(), { dateStyle: 'long', timeZone: 'UTC' }) : tb(battle.date);
  $('b-daily').hidden = !isDaily();
  $('enemy').hidden = isDaily();
  $('b-history').textContent = tb(battle.history);
  $('b-simple').textContent = tb(battle.simplified);
  $('b-sources').innerHTML = !battle.sources.length ? '' : `${t('Read more')}: ` + battle.sources.map(([label, u]) => `<a href="${u}" target="_blank" rel="noopener">${label}</a>`).join(' · ');
  const choice = (title: string, text: string, on: boolean, pick: () => void) => option(`${title}<small>${text}</small>`, on, changed(pick));
  fill('games', [
    choice(t('Two teams'), t('Blue against red. You choose how many on each side.'), settings.quickGame === 'teams', () => (settings.quickGame = 'teams')),
    choice(t('Free for all'), t('Everyone against everyone. The last one flying wins.'), settings.quickGame === 'all', () => (settings.quickGame = 'all')),
  ]);
  const amount = $<HTMLInputElement>('number'), share = $<HTMLInputElement>('share');
  $('teams').hidden = settings.quickGame === 'all';
  const label = () => {
    const n = settings.quickPlanes, blue = blueOf();
    $('number-text').textContent = settings.quickGame === 'all' ? t('{n}: you and {m} rivals', { n, m: n - 1 }) : String(n);
    $('share-text').textContent = t('{blue} blue (with you) against {red} red', { blue, red: n - blue });
    drawSummary();
  };
  share.value = String(settings.quickBlue);
  share.oninput = () => {
    settings.quickBlue = Number(share.value);
    save();
    label();
  };
  amount.max = String(MOST);
  amount.value = String(settings.quickPlanes);
  amount.oninput = () => {
    settings.quickPlanes = Number(amount.value);
    save();
    label();
  };
  fill('grounds', [t('None'), t('Some'), t('Many')].map((name, i) => option(name, settings.quickGround === i, changed(() => (settings.quickGround = i)))));
  fill('bosses', BOSSES.map((id) => {
    const el = document.createElement('div'), n = settings.quickBosses[id]!;
    el.className = n ? 'boss on' : 'boss';
    el.innerHTML = `<img src="${picture(id)}" alt="" /><b>${SPECS[id].nick}</b><small>${t(BOSS_ABOUT[id]!)}</small><div></div>`;
    const button = (text: string, by: number) => {
      const b = option(text, false, changed(() => {
        settings.quickBosses[id] = n + by;
        void prepare();
      }));
      b.removeAttribute('aria-pressed');
      b.setAttribute('aria-label', `${SPECS[id].nick} ${text}1`);
      b.disabled = n + by < 0 || n + by > BOSS_MAX;
      return b;
    };
    const count = document.createElement('output');
    count.textContent = String(n);
    el.lastElementChild!.append(button('−', -1), count, button('+', 1));
    return el;
  }));
  const about: Record<WeatherId | 'changing', [string, string]> = {
    sunny: [t('Sunny'), t('Clear air and a calm flight.')],
    cloudy: [t('Cloudy'), t('Softer light, some haze and light gusts.')],
    low: [t('Low clouds'), t('Clouds at the height of the fight: hide in them, and mind who comes out.')],
    mist: [t('Mist'), t('A thin haze over the low ground. You see some 3 km through it.')],
    fog: [t('Fog'), t('Thick fog on the ground: nobody sees farther than 500 m in it, neither you nor them.')],
    showers: [t('Sunny showers'), t('Rain and sunshine at once. Look for the rainbow, opposite the sun.')],
    rain: [t('Rain'), realistic() ? t('You see less than 3 km and there are gusts.') : gunsOnly() ? t('You see less than 3 km and there are gusts, but guns cool faster.') : t('You see less than 3 km and there are gusts. Missiles lock from closer, but guns cool faster.')],
    storm: [t('Thunderstorm'), t('Strong gusts and about 2 km of sight. Lightning strikes those who fly high.')],
    snow: [t('Snow'), t('Less than 2 km of sight. Ice builds up and makes you slow and clumsy: boost to melt it.')],
    changing: [t('Changing'), quick ? t('A different one every so often.') : t('A different one in every wave.')],
  };
  $('weather').hidden = !arcade || isDaily();
  const hours: Record<TimeId, [string, string]> = { day: ['☀️', t('Day')], dawn: ['🌅', t('Dawn')], dusk: ['🌇', t('Dusk')], night: [phaseIcon(moonAhead()), t('Night')] };
  const fixed = battle.arcade?.time;
  fill('hours', (fixed ? [fixed] : TIMES).map((id) => option(`${hours[id][0]} ${hours[id][1]}`, myTime() === id, changed(() => {
    if (!fixed) settings.time = id;
    setWeather(true);
  }))));
  $('passing-row').hidden = !!fixed;
  $<HTMLInputElement>('passing').checked = settings.passing;
  $('hours-text').textContent = battle.arcade?.passes ? (battle.arcade.time === 'dusk' ? t('Night falls as you fight.') : t('The battle starts in the dark, and day breaks as you fight.')) : myTime() === 'night' ? `${t('You see little more than 1 km.')}${battle.arcade?.strike ? '' : ` ${battle.arcade?.base || battle.arcade?.torpedoes ? t('The searchlights are the enemy’s, and look for you.') : t('Searchlights look for the enemy.')}`}` : '';
  if (isDaily()) $('b-daily').innerHTML = [`✈️ <b>${SPECS[daily.plane].name}</b>`, `${SKIES.find(([id]) => id === daily.weather)![1]} <b>${about[daily.weather][0]}</b>`, ...(career.streak ? [`📅 ${t('Days in a row: {n}', { n: career.streak })}`] : [])].join(' &nbsp; ');
  fill('skies', SKIES.filter(([id]) => id !== 'fog' || !noFog()).map(([id, icon]) => option(`<i aria-hidden="true">${icon}</i>${about[id][0]}`, myWeather() === id, changed(() => {
    settings.weather = id;
    shuffled = false;
    setWeather(true);
  }), id)));
  $('sky-text').textContent = about[myWeather()][1];
  const skills: [string, string][] = [['0.2', t('Novice')], ['0.5', t('Trained')], ['0.85', t('Veteran')]];
  fill('skills', skills.map(([v, name]) => option(name, settings.skill === v, changed(() => (settings.skill = v)))));
  $('flight').hidden = !arcade;
  fill('flights', [false, true].map((v) => option(t(v ? 'Realistic' : 'Arcade'), settings.realistic === v, changed(() => {
    settings.realistic = v;
    input.steepest = arcade && !v ? 1.15 : 1.45;
  }))));
  $('flight-text').textContent = settings.realistic ? t('Everyone flies as in reality: aircraft stall, lose their wings if they dive too fast and run out of ammunition. No missiles, no help with aiming, and the ground kills.') : t('Easy to fly: no stalls, endless ammunition, missiles and some help with aiming.');
  /** What was chosen in the first step. */
  const drawSummary = () => {
    const mode = MODES.find((m) => m.of().includes(battle)), what = mode ? [t(mode.name), placeName(place)] : [battle.name];
    if (quick) what.push(settings.quickGame === 'all' ? t('Free for all, {n} aircraft', { n: settings.quickPlanes }) : t('{blue} blue against {red} red', { blue: blueOf(), red: settings.quickPlanes - blueOf() }));
    if (quick && bossList().length) what.push(`${t('Super bosses')}: ${bossList().length}`);
    if (quick && settings.quickGround) what.push(t('Targets on the ground'));
    if (arcade) what.push(...(myTime() === 'day' ? [] : [hours[myTime()][1]]), about[myWeather()][0]);
    if (realistic()) what.push(t('Realistic flight'));
    $('summary').textContent = [...what, skillName()].join(' · ');
  };
  label();
  drawPlanes();
  drawHelp();
  controls.draw();
}

$('steps').onclick = (e) => {
  const to = (e.target as HTMLElement).closest('button')?.dataset.go;
  if (to) goStep(to as Step);
};
$('to-plane').onclick = () => goStep('plane');
$('to-battle').onclick = () => goStep('battle');
// Dragging the sky turns the aircraft.
$('menu').addEventListener('pointerdown', (e) => {
  if (step !== 'plane' || !['menu', 'step-plane'].includes((e.target as HTMLElement).id)) return;
  $('menu').setPointerCapture(e.pointerId);
  $('menu').classList.add('dragging');
});
$('menu').addEventListener('pointermove', (e) => {
  if ($('menu').hasPointerCapture(e.pointerId)) showcase.drag(e.movementX, e.movementY);
});
$('menu').addEventListener('lostpointercapture', () => $('menu').classList.remove('dragging'));
/** Where the aircraft has room, between the panels. */
function freeRoom(): Free {
  const info = $('info').getBoundingClientRect(), strip = $('strip').getBoundingClientRect(), top = document.querySelector('.bar')!.getBoundingClientRect().bottom, w = window.innerWidth;
  const beside = info.width < w * 0.6;
  return { left: beside ? info.right : 0, right: w, top: beside ? top : info.bottom, bottom: strip.top };
}

// ---------- Settings, languages and keys ----------
const ACTIONS: [Action, string][] = [
  ['fire', 'Fire'], ['missile', 'Missile'], ['boost', 'Boost'], ['brake', 'Brake'], ['next', 'Next enemy'], ['look', 'Look at the enemy'], ['around', 'Look round'], ['view', 'Cockpit or chase view'], ['zoom', 'Zoom'],
  ['pitchUp', 'Nose up'], ['pitchDown', 'Nose down'], ['rollL', 'Roll left'], ['rollR', 'Roll right'], ['rudderL', 'Rudder left'], ['rudderR', 'Rudder right'], ['pause', 'Pause'],
];
const firstKey = (a: Action) => keyName(input.keysFor[a][0]);
/** Controls on the screen, with the same actions as the keys. */
const screenPad = touch ? new TouchControls(input, Object.fromEntries(ACTIONS.map(([a, name]) => [a, () => t(name)])), (a) => input.onAction?.(a), () => skipKillcam()) : null;
if (screenPad) document.body.insertBefore(screenPad.root, $('veil'));
/** A phone held upright has no room to fly: the battle waits. */
const upright = () => touch && window.innerHeight > window.innerWidth;
const flight = (): Flight => (realistic() ? 'real' : 'arcade');
const kept = { pads: { arcade: cleanPad(settings.pads?.arcade), real: cleanPad(settings.pads?.real) }, keys: cleanKeys(settings.keyLayout, settings.keys) };
/** The keys, and the layout of the controller for the flight there will be. */
function useControls(): void {
  const { direct, right, buttons } = schemeOf(kept.pads[flight()]);
  input.padDirect = direct;
  input.padRight = right;
  input.padFor = { ...buttons };
  input.keysFor = structuredClone(keysOf(kept.keys));
}
const controls = new ControlsPage({
  input, actions: ACTIONS, kept, flight,
  changed: () => {
    settings.pads = kept.pads;
    settings.keyLayout = kept.keys.layout;
    settings.keys = kept.keys.own ?? {};
    save();
    drawHelp();
  },
});
const padLabel = (a: Action) => input.pads.label(a === 'pause' ? START : input.padFor[a]);
/** What the controls are, for what the player has in their hands. */
function drawHelp(): void {
  useControls();
  const { pads } = input, button = (i: number) => `<kbd>${pads.label(i)}</kbd>`;
  document.body.classList.toggle('padded', pads.inUse);
  $('c-pad').innerHTML = t('Stick to choose, {ok} to take it', { ok: button(pads.yes) });
  $('st-pad').innerHTML = t('Left stick moves you, right stick looks round · {down} {up} down and up · {ok} picture · {back} done', { down: button(6), up: button(7), ok: button(pads.yes), back: button(1 - pads.yes) });
  if (pads.inUse) {
    const list = ACTIONS.filter(([a]) => a === 'pause' || (input.padFor[a] >= 0 && (a !== 'missile' || !gunsOnly() || !!(battle.arcade?.bombs || battle.arcade?.torpedoes))));
    $('controls').innerHTML = [
      `${input.padDirect ? t('<b>Left stick</b> rolls and pulls') : t('<b>Left stick</b> point where you want to fly')} · ${input.padRight === 'look' ? t('<b>Right stick</b> look round') : input.padRight === 'rudder' ? t('<b>Right stick</b> rudder and throttle') : input.padDirect ? '' : t('<b>Right stick</b> aim finely')}`.replace(/ · $/, ''),
      list.map(([a]) => `<kbd>${padLabel(a)}</kbd> ${controls.name(a, flight())}`).join(' · '),
    ].join('<br />');
    return;
  }
  const kbd = Object.fromEntries(ACTIONS.map(([a]) => [a, `<kbd>${firstKey(a)}</kbd>`]));
  $('controls').innerHTML = touch ? [
    t('<b>Left thumb</b> anywhere on the left: a stick to steer · <b>Right thumb</b> fire, and slide it to aim finely'),
    t('Missile at the enemy in the diamond · Boost · Brake, to turn tighter · Target: tap for the next enemy, hold to look at it'),
  ].join('<br />') : [
    realistic() ? t('<b>Mouse</b> point where you want to fly · <b>Left button</b> or {fire} fire · <b>Right button</b> or {zoom} zoom · with the stick you can pull too hard and stall', kbd) : t('<b>Mouse</b> point where you want to fly · <b>Left button</b> or {fire} fire · {missile} or <b>middle button</b> missile, at the enemy in the diamond · <b>Right button</b> or {zoom} zoom', kbd),
    realistic() ? t('{boost} throttle up, and hold for emergency power · {brake} throttle down · {next} next enemy · {look} look at it · {view} cockpit or chase view · <kbd>Esc</kbd> or {pause} pause', kbd) : t('{boost} boost · {brake} brake, to turn tighter · {next} next enemy · {look} look at it · {view} cockpit or chase view · <kbd>Esc</kbd> or {pause} pause', kbd),
    t('{rollL} {rollR} {pitchDown} {pitchUp} stick instead of the mouse, for loops and rolls · {rudderL} {rudderR} rudder · gamepads work too', kbd),
  ].join('<br />');
}
let padMade = '', noted = 0;
input.pads.onChange = () => {
  drawHelp();
  // Not each time: a click on one of the buttons would be lost.
  const made = `${input.pads.name}${input.pads.label(0)}`;
  if (made !== padMade) controls.draw();
  padMade = made;
};
input.pads.onNote = (what, name) => {
  const el = $('pad-note');
  el.textContent = t(what === 'on' ? 'Controller connected: {name}' : 'Controller disconnected: {name}', { name });
  el.classList.add('on');
  clearTimeout(noted);
  noted = window.setTimeout(() => el.classList.remove('on'), 4000);
};
const holdOn = () => {
  if (mode === 'flying' && !studio.open && playing()) show('paused');
};
input.pads.onLost = holdOn;
// With the mouse, letting go of the pointer does it.
window.addEventListener('blur', () => input.pads.inUse && holdOn());
for (const box of document.querySelectorAll('.langs')) {
  box.replaceChildren(...LANGS.map(({ id, name }) => {
    const el = document.createElement('button');
    el.innerHTML = `${FLAGS[id]}<span>${name}</span>`;
    el.dataset.lang = el.lang = id;
    el.onclick = () => speakIn(id);
    return el;
  }));
}
const markLanguage = () => document.querySelectorAll<HTMLElement>('.langs button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === language())));
function speakIn(lang: Lang): void {
  settings.lang = lang;
  save();
  setLanguage(lang);
  translatePage();
  screenPad?.label();
  markLanguage();
  drawMenu();
  askStatistics();
  if (mode === 'paused') show('paused');
}
markLanguage();
const askStatistics = () => {
  $<HTMLAnchorElement>('privacy').href = `../privacy.html#${settings.lang}`;
  statistics.ask({
    question: t('May we count visits with Google Analytics? It uses cookies, and tells Google which battles are played, on what kind of device and roughly from where. There are no ads, and the game is the same without it.'),
    yes: t('Accept'), no: t('No, thanks'), more: t('Privacy'), link: `../privacy.html#${settings.lang}`,
  });
};
askStatistics();
$('s-statistics').hidden = !statistics.available;
$('statistics').onchange = () => statistics.allow($<HTMLInputElement>('statistics').checked);
const openSettings = () => {
  $('settings').hidden = false;
  $<HTMLInputElement>('statistics').checked = statistics.counting();
  drawQuality();
  $('s-close').focus();
};
$('open-medals').onclick = openMedals;
$('m-close').onclick = () => {
  $('medals').hidden = true;
  $('open-medals').focus();
};
$('open-settings').onclick = $('p-settings').onclick = openSettings;
$('open-controls').onclick = $('p-controls').onclick = $('s-controls').onclick = () => controls.start();
$('s-close').onclick = () => {
  $('settings').hidden = true;
};
$('fullscreen').hidden = !document.fullscreenEnabled;
$('fullscreen').onclick = () => void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
document.addEventListener('fullscreenchange', () => {
  $('fullscreen').dataset.t = document.fullscreenElement ? 'Leave full screen' : 'Full screen';
  translatePage();
});
// Browsers allow sound only after a click.
for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, () => audio.start(), { once: true });
document.addEventListener('click', (e) => (e.target as Element).closest?.('button') && audio.click());
drawMenu();
goStep('battle');
{
  const logo = document.createElement('canvas');
  logo.width = 720;
  logo.height = Math.round(720 / TITLE_ASPECT);
  drawTitle(logo.getContext('2d')!, 720, false);
  $('logo').append(logo);
}
void prepare();
$('fly').onclick = () => void startBattle();
$('again').onclick = () => void startBattle();
$('c-restart').onclick = () => {
  if (!campaign.over && !sure) {
    sure = true;
    return drawCampaign();
  }
  sure = false;
  campaign.restart();
  goTo(nextMission());
  drawMenu();
};
$('quit').onclick = leave;
function leave(): void {
  gains = null;
  const counted = mode === 'over' || roaming();
  if (!counted) countEnd('left');
  closeWorld();
  show('menu');
  if (inCampaign()) {
    goTo(nextMission());
    goStep('battle');
  }
  drawMenu();
  void prepare(false);
  // Left halfway: what was earned hasn't been shown yet.
  const got = gains as Gains | null;
  if (!counted && got && (got.medals.length || got.planes.length)) openMedals();
}
$('resume').onclick = () => {
  if (mode === 'over' && world instanceof ArcadeWorld) {
    world.roam();
    if (!world.player?.alive) downFor ||= 0.001; // down when it was won: another aircraft
  }
  audio.start();
  input.lock();
  if (touch) wholeScreen();
  show('flying');
};
/** The model of an aircraft that can no longer play itself. */
const castOf = (p: Plane) => fleet.teams[p.side].get(p.spec.id);
/** The last one shot down, if its model is still in memory. */
const lastKill = () => {
  const c = world instanceof ArcadeWorld ? recorder.clip : null;
  return c && castOf(c.victim) ? c : null;
};
function openStudio(film: boolean): void {
  const w = world, clip = film ? lastKill() : null;
  if (!w?.player || (film && !clip)) return;
  let replay: Replay | null = null;
  if (clip) scene.add((replay = new Replay(clip, w as ArcadeWorld, effects, castOf, surfaceAt, () => output.height)));
  $('pause').hidden = true;
  studio.enter(w.player.pos, replay);
  sharpen(true);
}
/** Photo mode: nothing moves, so the picture gets all there is. */
function sharpen(on: boolean): void {
  auto.held = on;
  terrain.sharp = on ? output.height : 0;
  terrain.maxZ = on && arcade && !battle.arcade!.old ? 19 : 17;
  terrain.maxTiles = lite ? 320 : on ? 2600 : 1300;
  if (!on) setDetail();
  if (on && cities) cities.errorTarget = lite ? 3 : 0.9;
}
$('photo').onclick = () => openStudio(false);
/** Without a battle: the place, in the weather and at the hour chosen. */
$('place-photo').onclick = () => {
  if (world || title) return;
  if (camera.view) camera.clearViewOffset();
  camera.updateMatrixWorld();
  $('menu').hidden = true;
  studio.enter(new THREE.Vector3(0, 0, terrain.heightAt(0, 0) ?? 600), null, true);
  sharpen(true);
};
$('replay').onclick = () => openStudio(true);

// ---------- The last kill as a video ----------
let filming = false, stopFilm = false, filmed: File | null = null, filmUrl = '';
const ears = new Ears();
/** Where whoever sees the video can play: the same place, without anything to learn first. */
function invitation(): string {
  const quick = QUICK.find((b) => placeOf(b) === placeOf(battle));
  return `https://falcoifoc.cat/combat/?${quick ? `battle=${quick.id}&` : ''}lang=${language()}&utm_source=share&utm_campaign=clip`;
}
async function makeFilm(): Promise<void> {
  if (filming) return;
  const alone = !studio.replay; // straight from the menu, not from the replay
  if (alone) openStudio(true);
  const { replay } = studio;
  if (!replay) return;
  const width = lite ? 1280 : 1920, height = (width * 9) / 16, fps = lite ? 30 : 60, ratio = renderer.getPixelRatio(), { scale } = output, { hero, victim } = replay.names;
  filming = studio.busy = true;
  stopFilm = false;
  $('film').hidden = $('f-work').hidden = false;
  $('f-done').hidden = true;
  $('f-stop').hidden = false;
  $('f-now').textContent = t('Making the video…');
  $('f-stop').focus();
  const bar = $<HTMLProgressElement>('f-bar'), was = replay.time;
  bar.value = 0;
  let at = performance.now(), result = 'made';
  try {
    renderer.setPixelRatio(1);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    output.scale = 1;
    output.resize();
    sharpen(true); // for this size
    const blob = await shoot({
      replay, audio, camera, canvas: renderer.domElement, width, height, fps,
      words: { about: hero === victim ? t('Shot down: {victim}', { victim }) : t('{hero} against {victim}', { hero, victim }), place: placeName(placeOf(battle)), credits: credits(), call: `${t('Play it free')} · falcoifoc.cat` },
      cue: (time, playing) => studio.cue(time, playing),
      draw: (dt) => nextPicture(dt * 1000, (at += dt * 1000)),
      waiting: () => terrain.stats.loading + (cities?.stats.loading ?? 0) >= 3,
      progress: (done) => (bar.value = done),
      stopped: () => stopFilm,
    });
    filmed = new File([blob], `falco-i-foc-${placeOf(battle)}-${stamp()}.mp4`, { type: 'video/mp4' });
    URL.revokeObjectURL(filmUrl);
    const video = $<HTMLVideoElement>('f-video');
    video.src = filmUrl = URL.createObjectURL(filmed);
    video.volume = settings.volume;
    $('f-share').hidden = !navigator.canShare?.({ files: [filmed] });
    $('f-work').hidden = true;
    $('f-done').hidden = false;
    void video.play().catch(() => {}); // or the player starts it
  } catch (e) {
    result = e instanceof Stopped ? 'stopped' : 'failed';
    if (result === 'failed') {
      console.warn(e);
      $('f-now').textContent = t('This browser could not make the video.');
      $('f-stop').hidden = false;
    } else $('film').hidden = true;
  } finally {
    filming = studio.busy = false;
    renderer.setPixelRatio(ratio);
    output.scale = scale;
    resize();
    studio.cue(was, false);
    if (alone) studio.close();
    statistics.count('clip', { result });
  }
}
$('clip').onclick = $('st-video').onclick = () => void makeFilm();
$('st-video').hidden = !canFilm;
$('f-stop').onclick = () => {
  if (filming) stopFilm = true;
  else $('film').hidden = true;
};
const closeFilm = () => {
  $<HTMLVideoElement>('f-video').pause();
  $('film').hidden = true;
};
$('f-close').onclick = closeFilm;
$('f-save').onclick = () => filmed && download(filmed);
const boast = () => t('Shot down over {place} in Falcó & Foc. Free, in your browser:', { place: placeName(placeOf(battle)) });
$('f-share').onclick = () => {
  if (filmed) void navigator.share({ files: [filmed], text: `${boast()} ${invitation()}` }).catch((e: Error) => e.name !== 'AbortError' && filmed && download(filmed));
};
$('f-x').onclick = () => {
  if (filmed) download(filmed);
  window.open(`https://x.com/intent/post?${new URLSearchParams({ text: boast(), url: invitation() })}`, '_blank', 'noopener');
};
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' || $('film').hidden) return;
  e.stopImmediatePropagation();
  if ($('f-done').hidden) $('f-stop').click();
  else closeFilm();
}, true);

const QUALITIES: Record<Quality, () => string> = { auto: () => t('Automatic'), high: () => t('High'), medium: () => t('Medium'), low: () => t('Low') };
function drawQuality(): void {
  $('quality').textContent = QUALITIES[auto.mode]();
  const [n, all] = auto.place;
  $('q-now').textContent = auto.rate ? t('Now: level {n} of {all} (1 is the best), {fps} frames per second', { n, all, fps: Math.round(auto.rate) }) : '';
}
$('quality').onclick = () => {
  const all = Object.keys(QUALITIES) as Quality[];
  settings.quality = auto.mode = all[(all.indexOf(auto.mode) + 1) % all.length];
  save();
  drawQuality();
};
setInterval(() => $('settings').hidden || drawQuality(), 1000);
/** Writes what there is in the settings on the page. */
const shown = new Map<string, () => void>();
const bind = <K extends 'helper' | 'mouse' | 'volume' | 'music' | 'radio' | 'voice' | 'invert' | 'colours' | 'killcam' | 'mouseFine' | 'zoomSlow' | 'keyForce' | 'keySpeed' | 'padTurn' | 'padCurve' | 'padDead' | 'padInvert' | 'padShake' | 'padHelp'>(id: K, get: (el: HTMLInputElement) => (typeof settings)[K]) => {
  const el = $<HTMLInputElement>(id);
  const show = () => {
    if (el.type === 'checkbox') el.checked = settings[id] as boolean;
    else el.value = String(settings[id]);
    const out = el.nextElementSibling;
    if (out?.tagName === 'OUTPUT') out.textContent = `${Math.round(Number(settings[id]) * 100)}%`;
  };
  show();
  shown.set(id, show);
  el.addEventListener('input', () => {
    settings[id] = get(el);
    show();
    apply();
    save();
  });
};
const apply = () => {
  input.sensitivity = settings.mouse;
  audio.volume = settings.volume;
  audio.musicVolume = settings.music;
  radio.volume = settings.radio;
  radio.voice = settings.voice;
  input.invert = settings.invert;
  input.fine = settings.mouseFine;
  input.zoomSlow = settings.zoomSlow;
  input.keyForce = settings.keyForce;
  input.keySpeed = settings.keySpeed;
  input.padTurn = settings.padTurn;
  input.padCurve = settings.padCurve;
  input.padInvert = settings.padInvert;
  input.pads.dead = settings.padDead;
  input.pads.vibrate = settings.padShake;
  drawHelp();
  setColours(settings.colours, faction() === 'red');
};
$('passing').addEventListener('input', () => {
  settings.passing = $<HTMLInputElement>('passing').checked;
  save();
});
bind('helper', (e) => e.checked);
$<HTMLInputElement>('real').checked = settings.real;
$('real').addEventListener('input', () => {
  settings.real = $<HTMLInputElement>('real').checked;
  save();
  if (!world) void prepare(); // or else from the next battle on
});
for (const id of ['mouse', 'mouseFine', 'zoomSlow', 'keyForce', 'keySpeed', 'padTurn', 'padCurve', 'padDead'] as const) bind(id, (e) => Number(e.value));
for (const id of ['volume', 'music', 'radio'] as const) bind(id, (e) => Number(e.value));
for (const id of ['voice', 'invert', 'colours', 'killcam', 'padInvert', 'padShake', 'padHelp'] as const) bind(id, (e) => e.checked);
for (const [button, first] of [
  ['k-pad-reset', { padTurn: 1, padCurve: 0.7, padDead: DEAD, padInvert: false, padShake: true, padHelp: true }],
  ['k-keys-reset', { mouse: 1, mouseFine: 0, zoomSlow: 1, keyForce: 1, keySpeed: 1, invert: false }],
] as const) $(button).onclick = () => {
  Object.assign(settings, first);
  for (const id of Object.keys(first)) shown.get(id)?.();
  apply();
  save();
};
apply();

// ---------- Keys ----------
input.onLock = (on) => {
  if (!on && mode === 'flying' && playing()) show('paused');
};
input.onKey = (code) => {
  if (studio.open) return; // it has its own
  if (title) {
    if (!/^(Meta|Control|Alt|OS)/.test(code)) leaveTitle();
    return;
  }
  if (code === 'Escape') {
    if (controls.open) controls.close();
    else if (!$('settings').hidden) $('s-close').click();
    else if (!$('paper').hidden) $('paper-close').click();
    else if (!$('medals').hidden) $('m-close').click();
    else if (mode === 'flying') show('paused');
    else if (mode === 'menu') goStep('battle');
    return;
  }
  if (mode === 'menu' && step === 'plane' && $('settings').hidden && !controls.open && $('medals').hidden && !$('menu').inert) {
    if (code === 'ArrowLeft' || code === 'ArrowUp') nextPlane(-1);
    else if (code === 'ArrowRight' || code === 'ArrowDown') nextPlane(1);
    return;
  }
  if (mode !== 'flying' || !world) return;
  if (choosing) {
    const n = /^(?:Digit|Numpad)([1-9])$/.exec(code);
    if (n) pickCard(Number(n[1]) - 1);
    else if (code === 'ArrowLeft' || code === 'KeyA') markCard(card - 1);
    else if (code === 'ArrowRight' || code === 'KeyD') markCard(card + 1);
    else if (code === 'Enter' || code === 'NumpadEnter' || code === 'Space') pickCard(card);
    return;
  }
  if (skipKillcam()) return;
  if (code === 'KeyB' && world.player?.alive) {
    if (!(world instanceof ArcadeWorld)) world.dropBomb(world.player);
    else if (!world.guided) world.fireMissile(null);
  }
};
input.onAction = (action) => {
  if (studio.open) return;
  if (action === 'pause') {
    if (mode === 'flying') show('paused');
    else if (mode === 'paused' && $('settings').hidden && !controls.open) $('resume').click();
    return;
  }
  if (mode !== 'flying' || !world || choosing || skipKillcam()) return;
  if (action === 'view') cockpit = !cockpit;
  else if (action === 'missile' && world instanceof ArcadeWorld) world.fireMissile(locked);
  else if (action === 'missile' && world.player?.alive) world.dropBomb(world.player);
  else if (action === 'next') locked = nextTarget();
};
renderer.domElement.addEventListener('mousedown', (e) => {
  if (mode === 'flying' && input.locked) {
    if (choosing) return pickCard(card);
    if (skipKillcam()) return;
  }
  if (mode === 'flying' && input.locked && e.button === 1 && world instanceof ArcadeWorld) world.fireMissile(locked);
  if (mode === 'flying' && !input.locked) input.lock();
});

// ---------- Kill camera and upgrades ----------
function skipKillcam(): boolean {
  if (!killcam.active) return false;
  if (killcam.skippable) endKillcam();
  return true;
}
function endKillcam(): void {
  killcam.stop();
  if (world instanceof ArcadeWorld) world.shielded = false;
  const me = world?.player;
  if (!me) return;
  face(me);
}

const CARDS_AFTER = 1.1; // s
const READY = 0.6; // s before a card can be chosen: the player may still be firing
let card = 0, cardSlide = 0, choiceAt = 0;
function openChoice(w: ArcadeWorld): void {
  choosing = true;
  choiceAt = performance.now();
  cardSlide = 0;
  input.menuPad(); // forgets what is held down
  $('c-title').textContent = t('Wave {n} cleared', { n: w.wave });
  $('cards').replaceChildren(...w.offer!.map((u, i) => {
    const el = document.createElement('button'), have = w.loadout.level(u.id);
    el.className = `card ${u.kind}`;
    const kind = t({ guns: 'Guns', missiles: 'Missiles', armour: 'Airframe', engine: 'Engine', team: 'Squadron', skill: 'Flying' }[u.kind]);
    const pips = u.max > 1 ? `<span class="pips" aria-label="${have + 1}/${u.max}">${'●'.repeat(have + 1)}${'○'.repeat(u.max - have - 1)}</span>` : '';
    el.innerHTML = `<small>${kind}${u.rare ? ` · ${t('Rare')}` : ''}</small><b>${t(u.name)}</b><span>${t(u.text)}</span><span class="end"><kbd>${i + 1}</kbd>${pips}</span>`;
    el.onclick = () => pickCard(i);
    el.onpointerenter = () => markCard(i);
    return el;
  }));
  markCard(Math.min(1, w.offer!.length - 1));
  $('choice').hidden = false;
}
function closeChoice(): void {
  choosing = false;
  cards = 0;
  $('choice').hidden = true;
}
function markCard(i: number): void {
  const all = [...$('cards').children];
  card = THREE.MathUtils.clamp(i, 0, all.length - 1);
  all.forEach((el, k) => el.setAttribute('aria-pressed', String(k === card)));
}
function pickCard(i: number): void {
  const w = world, u = w instanceof ArcadeWorld ? w.offer?.[i] : null;
  if (!choosing || !u || performance.now() - choiceAt < READY * 1000) return;
  (w as ArcadeWorld).choose(u);
  audio.chime();
  hud.announce(`${t(u.name)}\n${t(u.text)}`, 2.5);
  closeChoice();
  face(w!.player!);
  if (!input.locked) input.lock();
}
// The pointer is captured in flight: moving the mouse sideways goes from card to card.
window.addEventListener('mousemove', (e) => {
  if (!choosing || !input.locked) return;
  cardSlide += e.movementX;
  if (Math.abs(cardSlide) < 90) return;
  markCard(card + Math.sign(cardSlide));
  cardSlide = 0;
});

/** After each step: does the kill camera start, or the choice of an upgrade? */
function betweenWaves(w: ArcadeWorld, dt: number): void {
  if (w.finale) {
    if (settings.killcam) {
      w.showWounds(w.finale);
      killcam.start(w.finale, w.player!.pos);
      w.shielded = true;
    }
    w.finale = null;
  }
  if (!w.offer) return;
  if (!cards) {
    audio.music?.fanfare('cleared');
    radio.cleared(w);
  }
  if (!killcam.active) cards += dt;
  else cards = 0.001;
  // Not while the player is falling: first the next aircraft.
  if (cards > CARDS_AFTER && w.player?.alive) openChoice(w);
}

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
/** How fast the rudder turns an aircraft that follows the aim, radians/s. */
const RUDDER = 0.3;
/** Sticks are less exact than a mouse. */
const helped = (real = false) => touch || (input.pads.inUse && !input.direct && settings.padHelp && !real);
function flyPlayer(dt: number): void {
  const w = world!, me = w.player!, c = me.controls;
  input.atGun = isGunner();
  const i = input.read(dt);
  zoomed = i.zoom;
  if (!me.alive) return;
  const a = me.arcade;
  if (w instanceof ArcadeWorld && w.gunner) {
    // The pilot flies; keys and sticks move the gun too.
    if (i.stick) input.turn(i.roll * dt * 900, -i.pitch * dt * 700);
    if (helped()) magnet(w, me, dt);
    w.aimTurret(input.aim(aim), i.fire && !a!.jammed && !killcam.active, i.fire && !killcam.active);
    return;
  }
  if (a && killcam.active && w instanceof ArcadeWorld) {
    // By itself: level, over whatever is ahead.
    aim.copy(me.fwd).setZ(0).normalize();
    const g = Math.max(...[120, 300, 600].map((d) => surfaceAt(me.pos.x + aim.x * d, me.pos.y + aim.y * d) ?? 0));
    w.confine(me, aim.setZ(THREE.MathUtils.clamp((g + 90 - me.pos.z) / 200, 0, a.real ? 0.4 : 0.9)).normalize());
    if (a.real) {
      a.raw = false;
      steer(me, aim, 0.8, 2);
    } else a.aim = aim.clone();
    a.boosting = c.fire = false;
    c.throttle = 0.85;
    return;
  }
  if (a?.real && w instanceof ArcadeWorld) {
    // The boost key opens the throttle, and once it is fully open gives emergency power for as long as there is some.
    c.throttle = THREE.MathUtils.clamp(c.throttle + i.throttle * dt * 0.8, 0, 1);
    a.boosting = i.boost && i.throttle > 0.3 && c.throttle >= 1 && a.boost > (a.boosting ? 0 : 0.1);
    c.fire = i.fire;
    const edge = w.nearEdge(me), mouse = input.aiming && !i.stick;
    a.raw = !mouse && edge <= 0.6;
    if (mouse) {
      if (helped(true)) magnet(w, me, dt); // it says that there is none
      input.leash(me.fwd, 1.25);
      steer(me, w.confine(me, input.aim(aim)), 1, 3);
      if (edge > 0.7) input.aimAt(aim); // the view turns back too
      if (Math.abs(i.yaw) > 0.05) c.yaw = i.yaw;
      return;
    }
    if (edge > 0.6) {
      steer(me, w.confine(me, aim.copy(me.fwd)), 1, 3);
      input.aimAt(me.fwd);
      return;
    }
  } else if (a) {
    // W or Shift boosts, S brakes. A spent boost needs a moment before it works again.
    const want = i.boost;
    a.boosting = want && a.boost > (a.boosting ? 0 : 0.15);
    c.throttle = THREE.MathUtils.lerp(0.85, 0.1, Math.max(0, -i.throttle)); // as far as the trigger goes
    c.fire = i.fire && !a.jammed;
    if (w instanceof ArcadeWorld) {
      const edge = w.nearEdge(me);
      if (input.aiming && !i.stick) {
        // The rudder turns it flat: what it points at goes to that side.
        input.azimuth -= i.yaw * RUDDER * dt;
        if (helped()) magnet(w, me, dt);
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
  if (i.stick || !input.aiming) {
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

/** Near the spot to aim at, the aim leans towards it. */
const MAGNET = 0.1; // radians
const lead = new THREE.Vector3();
function magnet(w: ArcadeWorld, me: Plane, dt: number): void {
  input.aim(aim);
  let best = MAGNET;
  const to = new THREE.Vector3();
  for (const p of w.planes) {
    if (!p.alive || p.side === me.side || p.pos.distanceToSquared(me.pos) > (w.post ? 3000 : 650) ** 2) continue;
    (w.gunner ? w.turretLead(p, lead) : leadPoint(me, { pos: w.aimPoint(p), vel: p.vel }, me.spec.guns[0].speed, lead)).sub(me.pos).normalize();
    const off = lead.angleTo(aim);
    if (off < best) {
      best = off;
      to.copy(lead);
    }
  }
  if (best < MAGNET) input.aimAt(aim.lerp(to, 1 - Math.exp(-dt * 3.5 * (1 - best / MAGNET))).normalize());
}

// ---------- Camera ----------
const camDir = new THREE.Vector3(1, 0, 0), camUp = new THREE.Vector3(0, 0, 1), look = new THREE.Vector3();
const eyeTurn = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0)));
let zoomed = false, fov = FOV, shake = 0;
/** Round the battlefield, in the first step of the menu; scripts/pictures.mjs holds it still. */
const orbit = { angle: null as number | null, radius: 2600, height: 1100 };

/** The aircraft is on show: second step of the menu. */
const showing = () => mode === 'menu' && step === 'plane' && !world && !title;
scene.add(showcase);

/** The title, unless the address asks for a battle. */
let title: TitleScreen | null = null;
if (!asked) {
  title = new TitleScreen(scene, showcase, effects, clouds, surfaceAt, lite, cloudBase(battle));
  weather.set('sunny', false, 'dawn');
  document.body.classList.add('titled');
  $('menu').inert = true;
  $('title').hidden = false;
  $('title-key').textContent = t(touch ? 'Tap to start' : 'Press any key');
  $('title').onclick = () => leaveTitle();
  title.onMenu = () => {
    document.body.classList.remove('titled');
    $('menu').inert = false;
    $('title').hidden = true;
  };
  $('veil').className = 'on';
  veiled = performance.now();
}
function leaveTitle(): void {
  $('title').classList.add('gone');
  title?.leave(() => {
    const wanted = myWeather();
    weather.moonAhead = moonAhead();
    weather.set(wanted === 'changing' ? otherWeather() : wanted, true, myTime());
  });
}

let aside = 0; // px, of the menu's view
/** Round the battlefield, behind the first step of the menu. */
function overBattle(dt: number, now: number): void {
  const a = orbit.angle ?? now / 26000, g = terrain.heightAt(0, 0) ?? 600;
  camera.position.set(Math.cos(a) * orbit.radius, Math.sin(a) * orbit.radius, g + orbit.height);
  camera.up.set(0, 0, 1);
  camera.lookAt(0, 0, g);
  camera.near = 1;
  camera.fov = fov = FOV;
  // The place in the middle of what the panels leave free, if that is much.
  const w = window.innerWidth, h = window.innerHeight, taken = document.querySelector('#step-battle .more')!.getBoundingClientRect().right;
  aside += ((taken > 0 && taken < w * 0.7 && !document.body.classList.contains('titled') ? taken / 2 : 0) - aside) * (dt > 0 ? 1 - Math.exp(-dt * 5) : 1);
  camera.setViewOffset(w, h, -aside, 0, w, h);
}
const glance = new THREE.Quaternion(), glanceBy = new THREE.Euler(), seen = new THREE.Vector3();
/** A direction, turned to where the player looks round. */
function lookRound(dir: THREE.Vector3): THREE.Vector3 {
  const { x, y } = input.around;
  if (Math.abs(x) + Math.abs(y) < 1e-4) return dir;
  const round = Math.atan2(dir.y, dir.x) - x, up = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(dir.z, -1, 1)) + y, -1.35, 1.35);
  return seen.set(Math.cos(round) * Math.cos(up), Math.sin(round) * Math.cos(up), Math.sin(up));
}
function moveCamera(dt: number, now: number): void {
  const me = world?.player;
  showcase.visible = showing() || !!title;
  if (!showcase.visible && world && camera.view) camera.clearViewOffset();
  if (studio.open) fov = studio.place(dt);
  else if (killcam.active) {
    killcam.place(camera);
    fov = 46;
  } else if (title) {
    title.update(dt, camera, () => overBattle(dt, now));
    fov = camera.fov;
    if (title.state === 'off') title = null;
  } else if (!me && showing()) {
    fov = 40;
    camera.fov = fov;
    showcase.update(dt);
    showcase.frame(camera, freeRoom(), window.innerWidth, window.innerHeight);
  } else if (!me) {
    overBattle(dt, now);
  } else {
    const v = input.held('look') && locked?.alive;
    if (v) look.copy(locked!.pos).sub(me.pos).normalize();
    else if ((!me.alive && !atPost()) || (!input.aiming && !isGunner())) look.copy(me.fwd);
    else input.aim(look);
    camDir.lerp(look, 1 - Math.exp(-dt * (me.alive ? 9 : 2))).normalize();
    fov += ((zoomed ? FOV_ZOOM : FOV + 7 * THREE.MathUtils.smoothstep(me.speed, me.spec.vmax * 0.8, me.spec.vne)) - fov) * (1 - Math.exp(-dt * 10));
    shake = me.alive ? (me.controls.fire && me.ammo > 0 ? 0.05 : 0) + 0.035 * THREE.MathUtils.smoothstep(me.speed, me.spec.vne * 0.8, me.spec.vne) + (me.load > 5 ? 0.02 : 0) : 0;
    if (me.arcade?.real && me.alive) shake += 0.12 * me.arcade.stall;
    else if (me.arcade && me.alive) shake = me.controls.fire ? 0.05 : me.arcade.boosting ? 0.04 : 0;
    const inside = cockpit && me.alive;
    if (world instanceof ArcadeWorld && world.post) {
      // At the machine gun; a little higher and farther back while there is nobody at it.
      camera.position.copy(world.post.eye);
      if (!me.alive) camera.position.z += Math.min(4, downFor * 3);
      camera.up.copy(camUp.set(0, 0, 1));
      camDir.copy(look);
      camera.lookAt(look.add(camera.position));
      camera.near = 0.1;
      if (shake) shake = 0.012;
    } else if (isGunner() && me.alive && !cockpit) {
      // Standing in the hatch.
      camera.position.set(...me.spec.turrets[0].at).applyQuaternion(me.quat).add(me.pos).addScaledVector(me.up, 0.85);
      camUp.lerp(me.up, 1 - Math.exp(-dt * 6)).normalize();
      camera.up.copy(camUp);
      camDir.copy(look);
      camera.lookAt(look.add(camera.position));
      camera.near = 0.15;
    } else if (inside && !isGunner()) {
      camera.position.copy(me.model.eye).applyQuaternion(me.quat).add(me.pos);
      camera.near = 0.15;
      const { around } = input;
      if (v) {
        camera.up.copy(me.up);
        camera.lookAt(look.copy(camDir).add(camera.position));
      } else camera.quaternion.copy(me.quat).multiply(glance.setFromEuler(glanceBy.set(0, -around.y, -around.x, 'ZYX'))).multiply(eyeTurn);
    } else {
      const size = me.spec.length, dist = me.alive ? size * 2.1 : size * 4;
      // The horizon tilts a little with the aircraft.
      camUp.lerp(look.set(0, 0, 1).addScaledVector(me.up, 0.35).normalize(), 1 - Math.exp(-dt * 5));
      camera.up.copy(camUp);
      const to = v ? camDir : lookRound(camDir);
      camera.position.copy(me.pos).addScaledVector(to, -dist).addScaledVector(camUp, size * 0.5);
      const g = surfaceAt(camera.position.x, camera.position.y);
      if (g !== null) camera.position.z = Math.max(camera.position.z, g + 2);
      camera.lookAt(look.copy(me.pos).addScaledVector(camUp, size * 0.5).addScaledVector(to, 400));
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
  const me = world?.player, at = me ? me.pos : showcase.visible ? showcase.position : camera.position;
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
  if (w instanceof ArcadeWorld) recorder.step(w, dt);
  if (w instanceof ArcadeWorld && !choosing) betweenWaves(w, dt);
  if (quick && myWeather() === 'changing' && (nextWeather -= dt) <= 0) {
    nextWeather = CHANGES;
    changeWeather();
  }
  if (weather.time !== hour) {
    hour = weather.time;
    hud.news(t({ dawn: 'Day is breaking', day: 'The sun is up', dusk: 'The sun is going down', night: 'Night has fallen' }[hour]), null, mySide());
  }
  if (locked && !locked.alive) locked = null;
  if (downFor > 0) {
    downFor += dt;
    if (downFor > w.downTime) {
      const next = playing() ? w.nextPlane() : null;
      downFor = 0;
      if (next) {
        w.takeOver(next);
        face(next);
        const text = w.takeOverText(next);
        if (text) hud.announce(text, 3);
      } else if (w.outcome === 'running') w.outcome = 'lost';
    }
  }
  if (!playing() && mode === 'flying') {
    if (!endIn) {
      endIn = 5;
      audio.music?.fanfare(w.outcome === 'won' ? 'won' : 'lost');
      hud.announce(arcade ? (w.outcome === 'won' ? (!quick ? t('All waves cleared') : w.freeForAll ? t('The last one flying') : t('Victory')) : t('Game over')) : w.outcome === 'won' ? t('Mission accomplished') : t('Mission failed'), 5);
    }
    endIn -= dt;
    if (endIn <= 0) show('over');
  }
}

/** What is going on, for the music: the more there is, the more instruments play. */
function updateMusic(): void {
  const { music } = audio, w = world;
  if (!music) return;
  let mood: Mood = 'menu', heat = 0.5;
  if (mode !== 'menu' && w) {
    mood = 'fight';
    if (mode !== 'flying') mood = 'calm';
    else if (w instanceof ArcadeWorld) {
      const me = w.player;
      if (w.outcome !== 'running' || w.offer || !w.enemies) mood = 'calm';
      else if (w.boss?.plane.alive || (w.lives === 1 && !w.quick)) mood = 'boss';
      else if (w.stalk.state === 'hidden') mood = 'hidden';
      if (me) {
        // Enemies around, someone behind, a streak, and wounds.
        let near = 0, hunted = 0;
        for (const p of w.planes) if (p.alive && p.side !== me.side && p.pos.distanceToSquared(me.pos) < 1100 ** 2) {
          near++;
          if (w.targetOf(p) === me) hunted++;
        }
        heat = 0.12 + Math.min(0.4, near * 0.08) + Math.min(0.25, hunted * 0.12) + Math.min(0.3, (w.combo - 1) * 0.08) + 0.25 * me.damage;
      }
      if (w.playerKills > killsHeard) music.strike(w.combo);
      killsHeard = w.playerKills;
    }
  }
  music.follow(mood, heat);
  music.update();
}
let killsHeard = 0;

/** The gamepad in the menus. */
function workMenu(pad: MenuPad): void {
  controls.live();
  if (controls.waiting) return controls.takeButton();
  if (pad.ok || pad.start) audio.start();
  if (title) {
    if (pad.ok || pad.start || pad.back || pad.page) leaveTitle();
    return;
  }
  const open = ['paper', 'controls-page', 'settings', 'medals'].find((id) => !$(id).hidden);
  if (pad.back) {
    if (open) $(open === 'paper' ? 'paper-close' : open === 'controls-page' ? 'k-close' : open === 'settings' ? 's-close' : 'm-close').click();
    else if (mode === 'paused') $('resume').click();
    else if (mode === 'menu' && !$('menu').inert) goStep('battle');
  } else if (open === 'controls-page' && pad.page) controls.show(pad.page > 0 ? 'keys' : 'pad');
  else if (!open && (pad.start || pad.page) && !$('menu').inert) {
    if (mode === 'menu' && pad.page) goStep(pad.page > 0 ? 'plane' : 'battle');
    else if (pad.start) $(mode === 'paused' ? 'resume' : mode === 'over' ? ($('resume').hidden ? 'again' : 'resume') : step === 'battle' ? 'to-plane' : 'fly').click();
  } else padMenu($(open ?? (mode === 'menu' ? 'menu' : 'pause')), pad);
}

const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
const credits = () => [t('Photos: {who}', { who: 'PNOA, CC BY 4.0 scne.es' }), ...(cities ? ['3D © ICGC'] : []), ...(trees?.place === 'barcelona' ? ['Open Data BCN'] : []), ...(houses || fronts ? ['LiDAR © ICGC', '© Dirección General del Catastro'] : []), ...(lamps?.visible || pylons?.visible || traffic.visible || trains.visible ? ['© OpenStreetMap'] : [])].join(' · ');

// ---------- The front page ----------
/** What was on the screen just after the player's last victory. */
let press: HTMLCanvasElement | null = null, pressed: World | null = null, victories = 0, clickIn = 0;
/** Call when the scene has just been drawn. */
function pressPhoto(dt: number): void {
  if (!(world instanceof ArcadeWorld)) return;
  if (pressed !== world) {
    pressed = world;
    press = null;
    victories = 0;
    clickIn = 6; // something, if there are no victories
  }
  if (mode !== 'flying' || choosing) return;
  if (world.playerKills > victories) {
    victories = world.playerKills;
    clickIn = 0.2;
  }
  if (clickIn <= 0 || (clickIn -= dt) > 0) return;
  press ??= document.createElement('canvas');
  press.width = 888;
  press.height = 480;
  const from = renderer.domElement, k = Math.max(press.width / from.width, press.height / from.height), w = press.width / k, h = press.height / k;
  press.getContext('2d')!.drawImage(from, (from.width - w) / 2, (from.height - h) / 2, w, h, 0, 0, press.width, press.height);
}
/** What happened to the town, and a map of it. Null where there is none. */
function damageReport(w: ArcadeWorld): Story['harm'] {
  if (!cities && !houses) return null;
  const { harm } = marks, { spots } = harm, all = houses?.all() ?? [];
  // The middle of the town, or of what has happened, with room around; as wide as the map in the paper (520 × 364).
  const shape = 364 / 520, spread = (list: { x: number; y: number }[], of: 'x' | 'y') => { let a = Infinity, b = -Infinity; for (const s of list) [a, b] = [Math.min(a, s[of]), Math.max(b, s[of])]; return [(a + b) / 2, (b - a) / 2]; };
  const seen = spots.length ? spots : cities || !all.length ? [{ x: 0, y: 0 }] : all;
  const [x, wide] = spread(seen, 'x'), [y, tall] = spread(seen, 'y'), half = Math.min(battle.arcade!.radius, Math.max(spots.length ? 750 : 1100, wide + 200, (tall + 200) / shape));
  const inside = (e: number, n: number) => Math.abs(e - x) < half + 60 && Math.abs(n - y) < half * shape + 60;
  return {
    plan: {
      at: [x, y], half, spots: [...spots],
      streets: traffic.roadsNear(x, y, half * 1.25).map((r) => ({ x: r.x, y: r.y, wide: r.lanes * (r.oneway ? 1 : 2) * 3.2 + 4 })),
      houses: all.filter((h) => inside(h.x, h.y)).map((h) => h.corners),
      built: (e, n) => { const roof = cities?.roofAtPoint(e, n) ?? null, g = roof === null ? null : terrain.heightAt(e, n); return g !== null && roof! > g + 3.5; },
      sea: (e, n) => sea.isSea(e, n),
    },
    counts: { blast: harm.count('blast'), hit: harm.count('hit'), fire: harm.count('fire'), down: harm.count('down') },
    points: w.harmPoints ? t('{n} points', { n: `${w.harmPoints > 0 ? '+' : '−'}${number(Math.abs(w.harmPoints))}` }) : '',
  };
}
function tell(w: ArcadeWorld): Story {
  const sober = isReal(), left = w.assets.filter((a) => a.hp > 0).length, crew = w.crew ?? [];
  const kinds: Record<WeatherId, string> = { sunny: t('Sunny'), cloudy: t('Cloudy'), low: t('Low clouds'), mist: t('Mist'), fog: t('Fog'), showers: t('Sunny showers'), rain: t('Rain'), storm: t('Thunderstorm'), snow: t('Snow') };
  const harm = damageReport(w), sources = credits();
  return {
    side: w.faction, attack: !!w.rules.strike, errand: w.quick ? undefined : w.rules.torpedoes ? 'convoy' : w.rules.base && 'raid', place: placeName(placeOf(battle)), won: w.outcome === 'won', sober, night: w.dark, kills: w.playerKills, downs: w.ownLosses, giants: w.felled.size,
    date: sober ? t(battle.date).split(' · ')[0] : new Date().toLocaleDateString(language(), { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    standing: !w.assets.length || w.rules.strike ? null : left === w.assets.length ? 'all' : left ? 'some' : 'none',
    heroes: crew.filter((c) => c.kills > 0 && c.fate !== 'lost').map((c) => c.name), lost: crew.filter((c) => c.fate === 'lost').map((c) => c.name),
    figures: [[t('Score'), number(w.score)], [t('Victories'), number(w.playerKills)], ...(w.quick ? [] : [[t('Wave'), number(w.wave)] as [string, string]]), [t('Longest combo'), `×${w.bestCombo}`]],
    weather: `${kinds[weather.kind]}. ${w.dark ? `${phaseIcon(moonAhead())} ${t('The moon tonight.')}` : ''}`.trim(), photo: press, harm, credits: harm?.plan.streets.length && !sources.includes('OpenStreetMap') ? `${sources} · © OpenStreetMap` : sources,
  };
}
/** What the paper says of the game that has just ended. */
let story: Story | null = null;
/** At the end of a game the paper comes spinning, with the figures and what to do next beside it. */
function tellPaper(on: boolean): void {
  story = on && world instanceof ArcadeWorld ? tell(world) : null;
  $('p-page').hidden = !story;
  $('pause').classList.toggle('told', !!story);
  $('pause').classList.toggle('spin', !!story);
  if (story) drawFrontPage($<HTMLCanvasElement>('p-page'), story);
}
// Only once: not again when it comes back from photo mode.
$('pause').addEventListener('animationend', (e) => (e.target as HTMLElement).classList.contains('sheet') && $('pause').classList.remove('spin'));
function openPaper(): void {
  if (!story || !(world instanceof ArcadeWorld)) return;
  const page = story, w = world;
  let other = false;
  const draw = () => {
    drawFrontPage($<HTMLCanvasElement>('paper-page'), page, other);
    $('paper-other').textContent = other ? t('Back to our paper') : t('What does the other side say?');
  };
  $('paper-other').hidden = page.sober || w.quick || isDaily();
  $('paper-other').onclick = () => {
    other = !other;
    draw();
  };
  draw();
  $('paper').hidden = false;
  $('paper-close').focus();
}
$('p-page').onclick = openPaper;
const savePaper = (page: string) => keep($<HTMLCanvasElement>(page), `${battle.id}-${stamp()}-front-page`, touch);
$('front-page').onclick = () => savePaper('p-page');
$('paper-save').onclick = () => savePaper('paper-page');
$('paper-close').onclick = () => {
  $('paper').hidden = true;
  $('front-page').focus();
};

/** Where the sun shines into the picture, for its halo. */
function aimGlow(): void {
  const { sun: at } = output.glow;
  sunAt.copy(SUN_DIR).transformDirection(camera.matrixWorldInverse);
  const ahead = sunAt.z < 0;
  sunAt.copy(camera.position).addScaledVector(SUN_DIR, 1000).project(camera);
  at.set(sunAt.x / 2 + 0.5, sunAt.y / 2 + 0.5, ahead ? weather.now.sun : 0);
}
let hung = 0; // m, where the clouds begin
const sunAt = new THREE.Vector3();
/** Also saves the picture, if photo mode has asked for one: in full resolution. */
function drawScene(): void {
  aimGlow();
  if (!studio.open || !studio.wanted) return output.render(scene, camera);
  studio.wanted = false;
  const { scale } = output;
  output.scale = 1;
  output.render(scene, camera);
  output.scale = scale;
  savePicture(renderer.domElement, `${battle.id}-${stamp()}`, credits(), touch);
  $('st-flash').animate([{ opacity: 0.8 }, { opacity: 0 }], 350);
}

function tick(now: number): void {
  requestAnimationFrame(tick);
  const ms = now - last;
  last = now;
  if (filming) return updateMusic(); // it draws its own pictures
  auto.frame(ms);
  nextPicture(ms, now);
}
/** The next picture on the screen, `ms` after the last one. */
function nextPicture(ms: number, now: number): void {
  const dt = Math.min(0.1, ms / 1000);
  const running = mode === 'flying' && world && !choosing && !upright();
  const dropping = !!(battle.arcade?.bombs || battle.arcade?.torpedoes);
  screenPad?.show(mode === 'flying' && !choosing && !input.pads.inUse, !isGunner() && (!gunsOnly() || dropping), dropping, isGunner());
  /** Smaller steps rather than fewer: slow motion stays smooth. */
  const slow = killcam.active ? KillCam.SLOW : 1;
  if (studio.open) {
    const pad = input.menuPad(), mine = !filming && $('film').hidden;
    studio.update(dt, mine && pad.ok, mine && pad.start, mine && pad.back, input.pads.sticks, input.pads.held(10));
    if (!filming && !$('film').hidden) {
      if (pad.back) $('f-close').click();
      else padMenu($('film'), pad);
    }
    $('st-wait').hidden = terrain.stats.loading + (cities?.stats.loading ?? 0) < 3;
  } else if (mode !== 'flying') workMenu(input.menuPad());
  else if (choosing) {
    const pad = input.menuPad();
    if (pad.x) markCard(card + pad.x);
    if (pad.ok) pickCard(card);
  }
  // The first of the new ground is there, or it takes too long.
  if (veiled && ((now - veiled > 250 && terrain.stats.rendered > 12) || now - veiled > 2500)) {
    veiled = 0;
    $('veil').className = '';
  }
  if (running && ms < 2000) fps.add(ms);
  if (running) {
    backlog += dt;
    while (backlog >= STEP && !choosing) {
      backlog -= STEP;
      simulate(STEP * slow);
    }
    if (killcam.active && killcam.update(dt)) endKillcam();
  }
  if (mode !== 'paused') skyTime.value += dt;
  if (!studio.replay) world?.draw(running ? dt * slow : 0, camera);
  moveCamera(dt, now);
  if (studio.open && !studio.replay) effects.update(0, camera);
  if (running || !world) {
    effects.wind.copy(weather.wind);
    effects.update(dt * slow, camera);
  }
  if (cities) {
    // Photos and city tiles share the connections: the city goes first.
    terrain.concurrency = cities.stats.loading > 0 ? 6 : terrain.maxConcurrent;
    if (world?.player) cities.preload!.near.copy(world.player.pos);
    cities.ahead = mode === 'menu';
    cities.update();
    if (mode === 'menu') {
      const k = cities.progress;
      $('city').textContent = k < 0.995 ? t('Loading {city} in 3D… {n}%', { city: cityName(), n: Math.floor(k * 100) }) : t('{city} in 3D is ready', { city: cityName() });
    }
  }
  $('city').hidden = !cities;
  terrain.update(camera);
  lamps?.update((x, y) => terrain.heightAt(x, y), camera, (x, y) => (trees?.cleared(x, y) ? null : (cities?.roofAtPoint(x, y) ?? houses?.roofAt(x, y) ?? null)), traffic.share);
  houses?.step(mode === 'paused' ? 0 : dt * slow, renderer);
  pylons?.update(camera, output.height, (x, y) => terrain.heightAt(x, y));
  trees?.update(camera, performance.now() / 1000, traffic.share);
  fronts?.update(camera, traffic.share);
  const streetAt = cities && ((x: number, y: number) => (trees?.cleared(x, y) ? null : cities!.heightAt(x, y)));
  sunward.subVectors(sun.position, sun.target.position).normalize();
  landmarks?.update(sunward);
  lighthouses?.update(mode === 'paused' ? 0 : dt * slow, camera, output.height, sunward, sun.intensity / (Math.PI * 0.55));
  if (streets && streetAt) streets.update(camera, dt, traffic.share, (x, y) => terrain.heightAt(x, y), streetAt);
  traffic.update(mode === 'paused' ? 0 : dt * slow, camera, (x, y) => terrain.heightAt(x, y), streetAt);
  trains.update(mode === 'paused' ? 0 : dt * slow, camera, (x, y) => terrain.heightAt(x, y), streetAt);
  if (nesting !== null) {
    birds.open(!nesting ? [] : placeOf(battle) === 'delta' || (battle === daily.battle && daily.place === 'delta') ? ['flamingo', 'flamingo', 'gull'] : ['gull'], nesting);
    nesting = null;
  }
  birds.update(mode === 'paused' || (studio.open && !studio.replay) ? 0 : dt * slow, camera.position, world?.planes ?? [], (x, y) => terrain.heightAt(x, y));
  runUploads(renderer);
  updateSun();
  weather.preview = !world;
  watched = mode === 'menu' && !title;
  const wantedLow = weather.kind === 'low' ? 1 : 0;
  hanging = world ? hanging + THREE.MathUtils.clamp(wantedLow - hanging, -dt / 25, dt / 25) : wantedLow;
  weather.update(mode === 'paused' ? 0 : dt * slow, camera, output.height);
  layFog(mode === 'paused' ? 0 : dt * slow);
  if (!title) {
    // In the menu they hang over the camera: they never hide the place, and the weather is seen in them. Low clouds are below it and round it,
    // for that is all that tells them from a cloudy sky, but fewer, with the place between them.
    const low = cloudBase(battle), g = terrain.heightAt(0, 0) ?? 600, among = !world && wantedLow > 0 && !studio.open && !showing();
    const wanted = world ? low : among ? g + LOW_IN_MENU : Math.max(low, g + orbit.height + 380);
    sparse += ((among ? 1 : 0) - sparse) * (world ? 1 : 1 - Math.exp(-dt * 1.8));
    clouds.base = hung = world || Math.abs(wanted - hung) > 4000 ? wanted : hung + (wanted - hung) * (1 - Math.exp(-dt * 1.8));
  } else hung = cloudBase(battle);
  const { now: sky } = weather;
  clouds.update(mode === 'paused' ? 0 : dt * slow, weather.wind, weather.heaps * (1 - FEWER * sparse), sky.beam, sky.zenith, sky.horizon, sky.light, sky.day, sky.cloud, sky.cover);
  airUniforms.uAirTime.value = skyTime.value % 1000;
  airUniforms.uRainOn.value = Math.max(sky.wet * 0.9, 0) * (sky.flakes > 0.5 ? 0 : 1);
  airUniforms.uDusk.value = output.glow.dusk = 1 - THREE.MathUtils.smoothstep(sky.day, 0.3, 0.85);
  sun.intensity *= 1 - 0.6 * clouds.shadeAt(world?.player ? world.player.pos : camera.position) * Math.min(1, sky.sun * 2);
  sea.update(mode === 'paused' ? 0 : dt * slow, camera.position);
  if (running) for (const p of world!.planes) if (p.alive && p.pos.z < 15 && p.pos.distanceToSquared(camera.position) < 7e5) sea.skim(p, dt * slow);
  const busy = !!running || mode === 'menu';
  audio.weather(busy ? sky.fall * (1 - sky.flakes) : 0, busy ? sky.wind / 16 : 0);
  if (running && !killcam.active) radio.update(dt, world instanceof ArcadeWorld ? world : null);
  updateMusic();
  const me = world?.player;
  const power = running && me?.alive && !me.fixed && me.arcade?.power !== 0 ? Math.max(0.15, me.controls.throttle) : 0, arena = running && world instanceof ArcadeWorld ? world : null;
  if (studio.replay && !filming) ears.hear(audio, studio.replay, camera, dt, studio.rolling, false);
  else audio.update(dt, {
    camera, running: !!running, me: me ?? null, power, cockpit, slow,
    firing: !!title?.firing || !!(running && me?.alive && me.controls.fire && me.ammo > 0 && !me.arcade?.jammed),
    planes: world?.planes ?? [], divers: arena?.divers ?? [], bullets: world?.tracers.list ?? [],
    veiled: running && me ? clouds.at(camera.position) : 0,
    talking: !!radio.caption, friend: (p) => p.side === me?.side && !arena?.freeForAll,
  });
  audio.lock(!!arena && arena.missiles > 0 && !!(arena.lock || arena.groundLock));
  if (running && me?.alive && me.controls.fire && me.ammo > 0 && !me.arcade?.jammed) input.pads.shake(0.08, 0.28, 90);
  drawScene();
  pressPhoto(dt);
  hud.draw(mode === 'menu' || studio.open ? null : world, {
    camera, locked, cockpit, fps, helper: settings.helper, cinema: killcam.active || choosing, radio: choosing || killcam.active ? null : radio.caption,
    keys: input.pads.inUse ? { boost: padLabel('boost'), missile: padLabel('missile') } : touch ? { boost: '', missile: '' } : { boost: firstKey('boost'), missile: firstKey('missile') },
    aim: me?.alive && input.aiming && !input.held('look') && Math.abs(input.around.x) + Math.abs(input.around.y) < 0.4 ? input.aim(aim) : null,
    message: choosing ? '' : downFor > 0 ? (atPost() ? t('Gun knocked out') : t('Shot down')) : null,
  });
}

function resize(): void {
  if (filming) return; // afterwards
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  output.resize();
}
window.addEventListener('resize', resize);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && mode === 'flying') show('paused');
});
// Closing the page halfway through a mission of the campaign doesn't bring back what it lost.
window.addEventListener('pagehide', () => {
  if (inCampaign() && mode !== 'menu') tally();
});
requestAnimationFrame(tick);

if (import.meta.env.DEV) {
  Object.assign(window, {
    combat: {
      THREE, surfaceAt, input, settings, camera, career, campaign, goTo, renderer, hud, output, auto, effects, marks, fleet, traffic, trains, birds, openPaper, clouds, sea, recorder, studio, openStudio, makeFilm, get filmed() { return filmed; }, sharpen, batch, sky, showcase, orbit, goStep, weather, radio, audio, killcam, missing, language: speakIn, get title() { return title; }, start: startBattle, step: simulate, show, steer,
      get terrain() { return terrain; }, get cities() { return cities; }, get houses() { return houses; }, get lamps() { return lamps; }, get trees() { return trees; }, get fronts() { return fronts; }, get streets() { return streets; }, get power() { return pylons; }, get lighthouses() { return lighthouses; }, get landmarks() { return landmarks; }, get origin() { return origin; }, get battle() { return battle; }, get daily() { return daily; },
      get world() { return world; }, get mode() { return mode; }, get choosing() { return choosing; }, get slow() { return killcam.active; }, pick: pickCard, set cockpit(v: boolean) { cockpit = v; },
    },
  });
}
