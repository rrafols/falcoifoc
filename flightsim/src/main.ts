import * as THREE from 'three';
import { Aircraft, BOOST } from './aircraft';
import { Input } from './input';
import { MOST_CASTLES, Terrain, terrainUniforms } from './terrain/terrain';
import { Cities, cityLight } from './cities';
import { lite } from './device';
import { Lamps } from './lamps';
import { Town } from './town';
import { Trees } from './trees';
import { Turbines } from './turbines';
import { Power } from './power';
import { HistoryCard } from './history';
import { Names, type Named } from './names';
import { Lighthouses } from './lighthouses';
import { ROUTES, RouteGuide } from './route';
import type { DemRegion } from './terrain/dem';
import { PointCloud } from './lidar/pointcloud';
import { SizeMode } from './lidar/material';
import { LIGHTS, PLACES } from './places';
import { createSky, HORIZON, installHaze, skyTime, SUN_DIR } from './sky';
import { Clouds } from './clouds';
import { CLOUD_HEIGHT, TIMES, Weather, WEATHERS, type TimeId, type WeatherId } from './weather';
import { AutoQuality, SceneOutput } from './output';
import { Minimap } from './minimap';
import { WORLD_ORIGIN, fromUTM, toUTM } from './geo';
import { readLocation } from './location';
import * as statistics from '../../shared/analytics';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------- Renderer & scene ----------
installHaze();
// Reversed depth where the browser supports it (EXT_clip_control), logarithmic otherwise: the
// logarithmic one writes depth in every fragment shader, which keeps the GPU from skipping hidden pixels.
const clipControl = !!document.createElement('canvas').getContext('webgl2')?.getExtension('EXT_clip_control');
const renderer = new THREE.WebGLRenderer({
  antialias: false, // the scene target is multisampled (output.ts)
  depth: false,
  reversedDepthBuffer: clipControl,
  logarithmicDepthBuffer: !clipControl,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true; // the aircraft's shadow on the ground
$('app').appendChild(renderer.domElement);
const output = new SceneOutput(renderer);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(HORIZON); // enables the haze that replaces three.js's fog (sky.ts)
const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 250_000);
camera.up.set(0, 0, 1);

const sky = createSky();
scene.add(sky);
const skylight = new THREE.HemisphereLight(0xdfe9f3, 0x8a8170, Math.PI * 0.8);
scene.add(skylight);
const sun = new THREE.DirectionalLight(0xfff4e0, Math.PI * 0.55);
sun.position.copy(SUN_DIR);
scene.add(sun, sun.target);
// Only the aircraft casts a shadow (the orthophotos contain the terrain's): a small box around it,
// stretched along the sun's direction down to the ground.
sun.castShadow = true;
sun.shadow.mapSize.set(512, 512);
Object.assign(sun.shadow.camera, { left: -11, right: 11, top: 11, bottom: -11, near: 1, far: 1500 });
sun.shadow.camera.up.set(0, 0, 1);
const weather = new Weather(sun, skylight), heaps = new Clouds();
weather.light.value = cityLight.value;
scene.add(weather, heaps);
function updateShadow() {
  sun.target.position.copy(aircraft.position);
  sun.position.copy(aircraft.position).addScaledVector(SUN_DIR, 60);
  const h = agl ?? 1e4;
  // The sun is half a degree wide: the higher the aircraft, the softer and fainter its shadow.
  sun.shadow.intensity = 1 - THREE.MathUtils.smoothstep(h, 120, 650);
  sun.shadow.radius = THREE.MathUtils.clamp(h * 0.12, 1, 14);
}

const terrain = new Terrain(renderer, WORLD_ORIGIN);
scene.add(terrain);

const aircraft = new Aircraft();
scene.add(aircraft.model);

const cities = new Cities(renderer, camera, WORLD_ORIGIN, terrainUniforms);
scene.add(cities);
terrain.isCovered = (box) => cities.covers(box);
/** Towns that the ICGC has no 3D city of. */
const towns = [new Town('Vilanova i la Geltrú', `${import.meta.env.BASE_URL}towns/vilanova.bin`, [392500, 4564500], 4200, WORLD_ORIGIN, renderer.capabilities.getMaxAnisotropy())];
scene.add(...towns);
/** And their trees; too many for a phone. */
const woods = lite ? [] : [new Trees(renderer, `${import.meta.env.BASE_URL}towns/vilanova-trees.bin`, [392500, 4564500], 4200, WORLD_ORIGIN, (x, y) => terrain.heightAt(x, y), (x, y) => terrain.zoomAt(x, y))];
if (woods.length) scene.add(...woods);
/** Share of the distance that they are seen at, from the automatic quality control. */
let treeShare = 1;
void cities.load().then(
  () => (minimap.cities = [...cities.list, ...towns]),
  (err) => console.warn('3D city models unavailable', err),
);

const lamps = new Lamps(WORLD_ORIGIN, import.meta.env.BASE_URL);
scene.add(lamps);
const turbines = new Turbines(WORLD_ORIGIN, import.meta.env.BASE_URL);
scene.add(turbines);
const power = new Power(WORLD_ORIGIN, import.meta.env.BASE_URL);
scene.add(power);
const names = new Names($('names'), WORLD_ORIGIN, import.meta.env.BASE_URL);
const lighthouses = new Lighthouses(WORLD_ORIGIN);
scene.add(lighthouses);

/** Visible ground: the 3D city mesh where one is loaded, otherwise the terrain. */
function groundAt(x: number, y: number): number | null {
  const ground = (cities.visible ? cities.heightAt(x, y) : null) ?? terrain.heightAt(x, y);
  for (const t of towns) {
    const roof = t.heightAt(x, y);
    if (roof !== null) return ground === null ? roof : Math.max(roof, ground);
  }
  return ground;
}

const guide = new RouteGuide(WORLD_ORIGIN);
scene.add(guide);

const input = new Input(renderer.domElement);
const clouds: PointCloud[] = [];
let showPoints = true;
const minimap = new Minimap($('minimap'), WORLD_ORIGIN);

// ---------- LiDAR regions ----------
interface RegionManifest {
  name: string;
  bounds: [number, number, number, number];
  dem: { url: string; width: number; height: number; resolution: number; originE: number; originN: number };
  copc?: string; // absent in the GitHub Pages build (too large to host)
}

/** Castles in 3D (scripts/build-castles.py): the terrain takes their shape, half a metre fine. */
async function loadCastles(): Promise<DemRegion[]> {
  const base = `${import.meta.env.BASE_URL}castles/`;
  const list = (await (await fetch(`${base}index.json`)).json()) as (Omit<DemRegion, 'data'> & { base: number; stone: string })[];
  return Promise.all(list.slice(0, MOST_CASTLES).map(async ({ base: low, stone, ...c }, i) => {
    const packed = (await fetch(`${base}${c.name}.bin`)).body!;
    const cm = new Int16Array(await new Response(packed.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    const e = (c.width * c.resolution) / 2, n = (c.height * c.resolution) / 2;
    terrainUniforms.uCastles.value[i].set(c.originE + e - WORLD_ORIGIN[0], c.originN - n - WORLD_ORIGIN[1], e, n);
    terrainUniforms.uStone.value[i].set(stone);
    return { ...c, data: Float32Array.from(cm, (v) => low + v / 100) };
  }));
}

async function loadRegions() {
  let manifest: RegionManifest[] = [];
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}regions/regions.json`);
    if (res.ok) manifest = await res.json();
  } catch {
    /* no regions: global terrain only */
  }
  const dems: DemRegion[] = [], there: RegionManifest[] = [];
  for (const r of manifest) {
    const buf = await (await fetch(`${import.meta.env.BASE_URL}${r.dem.url}`)).arrayBuffer();
    // Not in the repository: until it is built (scripts/build-region.sh) the answer is an error or the page itself.
    if (buf.byteLength !== r.dem.width * r.dem.height * 4) {
      console.info(`Region ${r.name}: not built, so the 5 m elevation is used there`);
      continue;
    }
    there.push(r);
    dems.push({ name: r.name, ...r.dem, data: new Float32Array(buf) });
    if (!r.copc) continue;
    try {
      const pc = await PointCloud.load(`${import.meta.env.BASE_URL}${r.copc}`);
      pc.position.set(pc.origin[0] - WORLD_ORIGIN[0], pc.origin[1] - WORLD_ORIGIN[1], pc.origin[2]);
      const u = pc.uniforms, pr = renderer.getPixelRatio();
      pc.pointBudget = 3_000_000;
      pc.cacheBudget = 6_000_000;
      u.uSizeMode.value = SizeMode.Adaptive;
      u.uPointSize.value = 0.9;
      u.uMinSize.value = 1.5 * pr;
      u.uMaxSize.value = 14 * pr;
      u.uBrightness.value = 1.35;
      u.uGamma.value = 1.15;
      u.uLight.value = weather.light.value;
      pc.visible = showPoints;
      clouds.push(pc);
      scene.add(pc);
    } catch (err) {
      console.warn(`Region ${r.name}: point cloud unavailable`, err);
    }
  }
  // First, so that they win over a region around them.
  terrain.setRegions([...(await loadCastles().catch((err) => (console.warn('Castles in 3D unavailable', err), []))), ...dems]);
  // The LiDAR has the same buildings, as points.
  if (there.some((r) => r.name === 'vilanova')) {
    scene.remove(...towns.splice(0), ...woods.splice(0));
    minimap.cities = cities.list;
  }
  regionNames = there.map((r) => ({ name: r.name, b: r.bounds }));
  minimap.regions = regionNames;
}
let regionNames: { name: string; b: [number, number, number, number] }[] = [];

// ---------- Places & menu ----------
const placeSel = $<HTMLSelectElement>('place');
PLACES.forEach((p, i) => placeSel.add(new Option(p.name, String(i))));
const lightGroup = document.createElement('optgroup');
lightGroup.label = 'Lighthouses';
LIGHTS.forEach((p, i) => lightGroup.append(new Option(p.name, String(PLACES.length + i))));
placeSel.add(lightGroup);
placeSel.addEventListener('change', () => {
  goTo(Number(placeSel.value));
  placeSel.blur();
});
let detail = Number($<HTMLInputElement>('quality').value); // starts at maximum (index.html)
/** Resolution scale and share of the chosen detail, from the automatic quality control. */
const auto = new AutoQuality((scale, share, clouds) => {
  heaps.quality = clouds;
  output.scale = scale;
  treeShare = share;
  const v = Math.max(1.2, detail * share);
  terrain.lodFactor = v;
  cities.errorTarget = (lite ? 14.4 : 6.4) / v; // 1.6 px at full detail, as in the combat game
});
auto.reset();
$<HTMLInputElement>('quality').addEventListener('input', (e) => {
  detail = Number((e.target as HTMLInputElement).value);
  auto.reset();
});
$<HTMLInputElement>('auto').addEventListener('change', (e) => {
  auto.enabled = (e.target as HTMLInputElement).checked;
  auto.reset();
});
$<HTMLInputElement>('points').addEventListener('change', (e) => {
  showPoints = (e.target as HTMLInputElement).checked;
  clouds.forEach((c) => (c.visible = showPoints));
});
$<HTMLInputElement>('cities').addEventListener('change', (e) => {
  cities.visible = (e.target as HTMLInputElement).checked;
  for (const t of [...towns, ...woods]) t.visible = cities.visible;
  if (!cities.visible) {
    terrainUniforms.uCityCount.value = 0;
    terrainUniforms.uMaskRect.value.z = 0;
  }
});
$<HTMLInputElement>('invert').addEventListener('change', (e) => {
  input.invertPitch = (e.target as HTMLInputElement).checked;
});

{
  const box = $<HTMLInputElement>('power');
  power.visible = box.checked = localStorage.getItem('flightsim-power') !== '0';
  box.addEventListener('change', () => {
    power.visible = box.checked;
    localStorage.setItem('flightsim-power', box.checked ? '1' : '0');
  });
}
const namesBox = $<HTMLInputElement>('show-names');
function showNames(on: boolean) {
  names.visible = namesBox.checked = on;
  localStorage.setItem('flightsim-names', on ? '1' : '0');
}
showNames(localStorage.getItem('flightsim-names') !== '0');
namesBox.addEventListener('change', () => {
  showNames(namesBox.checked);
  namesBox.blur();
});

// ---------- Visit statistics ----------
statistics.ask({
  question: 'May we count visits with Google Analytics? It uses cookies, and tells Google which places and routes are flown, on what kind of device and roughly from where. There are no ads, and the flight sim is the same without it.',
  yes: 'Accept', no: 'No, thanks', more: 'Privacy', link: '../privacy.html#en',
});
$('statistics-row').hidden = !statistics.available;
{
  const box = $<HTMLInputElement>('statistics');
  box.checked = statistics.counting();
  box.addEventListener('change', () => statistics.allow(box.checked));
  statistics.changed(() => (box.checked = statistics.counting()));
}

// ---------- Weather and time of day ----------
const weatherSel = $<HTMLSelectElement>('weather'), timeSel = $<HTMLSelectElement>('time');
let changing = 0; // s in which the clouds may move faster, after a change of weather
function setWeather(id: WeatherId, time: TimeId, gradually = true) {
  weatherSel.value = id;
  timeSel.value = time;
  if (time !== weather.time) gradually = false;
  if (id !== weather.kind) changing = 12;
  weather.set(id, time, gradually);
  localStorage.setItem('flightsim-weather', id);
  localStorage.setItem('flightsim-time', time);
}
for (const el of [weatherSel, timeSel])
  el.addEventListener('change', () => {
    setWeather(weatherSel.value as WeatherId, timeSel.value as TimeId);
    el.blur();
  });
{
  const id = localStorage.getItem('flightsim-weather') as WeatherId, time = localStorage.getItem('flightsim-time') as TimeId;
  setWeather(WEATHERS.includes(id) ? id : 'clear', TIMES.includes(time) ? time : 'day', false);
}

/** Heights of the ground up to 9 km around the aircraft, measured one after another: the clouds hang over them. */
const heights = new Array<number | null>(24).fill(null);
let nextHeight = 0, settling = 4; // s left in which the clouds jump to their height, after going to another place
function resetClouds() {
  heights.fill(null);
  settling = 4;
}
function updateWeather(dt: number, frame: number) {
  if (frame % 5 === 0) {
    const i = nextHeight++ % heights.length, a = i * 2.4, r = 9000 * Math.sqrt((i + 0.5) / heights.length);
    heights[i] = terrain.heightAt(aircraft.position.x + Math.cos(a) * r, aircraft.position.y + Math.sin(a) * r);
  }
  const known = heights.filter((h) => h !== null);
  if (known.length > 3) {
    const land = known.reduce((s, h) => s + Math.max(0, h), 0) / known.length;
    const wanted = THREE.MathUtils.clamp(land + CLOUD_HEIGHT[weather.kind], weather.kind === 'low' ? 200 : 1000, 3700), most = settling > 0 ? Infinity : (8 + aircraft.speed * 0.05) * (changing > 0 ? 12 : 1) * dt;
    // The fog fills the low ground: the hills around stick out of it.
    const low = known.map((h) => Math.max(0, h)).sort((a, b) => a - b)[Math.floor(known.length * 0.3)] + (weather.kind === 'mist' ? 280 : 130);
    weather.mistTop += settling > 0 || weather.now.mist < 0.02 ? low - weather.mistTop : THREE.MathUtils.clamp(low - weather.mistTop, -6 * dt, 6 * dt);
    changing -= dt;
    weather.land = land;
    weather.base += THREE.MathUtils.clamp(wanted - weather.base, -most, most);
    settling -= dt;
  }
  weather.update(dt, camera, output.height);
  const { now } = weather;
  heaps.base = weather.base;
  heaps.update(dt, weather.wind, now.heaps, now.beam, now.zenith, now.horizon, now.light, now.day, now.cloud, now.cover);
  sun.intensity *= 1 - 0.6 * heaps.shadeAt(aircraft.position) * Math.min(1, now.sun * 2);
}

// ---------- Routes ----------
const routeSel = $<HTMLSelectElement>('route');
ROUTES.forEach((r, i) => routeSel.add(new Option(r.name, String(i))));
routeSel.add(new Option('Castles near here', 'castles'));
routeSel.addEventListener('change', () => {
  if (routeSel.value === '') stopRoute();
  else if (routeSel.value === 'castles') castleTrip();
  else startRoute(Number(routeSel.value));
  routeSel.blur();
});
const toastEl = $('toast'), routeEl = $('routehud');
let toastTimer = 0;
function toast(html: string, ms = 3500) {
  toastEl.innerHTML = html;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => (toastEl.hidden = true), ms);
}
const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Starts a route over its first waypoint, heading for the second. */
function startRoute(i: number) {
  const r = ROUTES[i];
  guide.start(r, 1);
  const [a, b] = guide.points;
  const heading = (THREE.MathUtils.radToDeg(Math.atan2(b.x - a.x, b.y - a.y)) + 360) % 360;
  aircraft.reset(new THREE.Vector3(a.x, a.y, a.z), heading, 60);
  resetClouds();
  camInit = false;
  routeSel.value = String(i);
  minimap.route = guide.points;
  statistics.count('route_start', { route: r.name });
  toast(`<b>${r.name}</b><br>${r.waypoints[0].name} → <b>${r.waypoints[1].name}</b><br><small>Follow the arrow · N skips a waypoint · Space toggles turbo ×32</small>`, 5000);
}
function stopRoute() {
  guide.stop();
  routeSel.value = '';
  minimap.route = [];
  routeEl.hidden = true;
}
// ---------- Castles and monasteries to find ----------
const TRIP = 8, foundEl = $('found');
let trip: Named[] = [];
const htmlOf = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);
const countFound = () => `${names.sights.filter((s) => s.found).length} of ${names.sights.length}`;
/** A route over the nearest ones not found yet, from where the aircraft is. */
function castleTrip() {
  const near = (trip = names.trip(aircraft.position.x, aircraft.position.y, TRIP));
  stopRoute();
  if (!near.length) return toast(names.sights.length ? '🏰 You have found them all' : 'The castles are not loaded yet');
  guide.start({
    name: 'Castles near here',
    waypoints: near.map((s) => {
      const [lat, lon] = fromUTM(s.x + WORLD_ORIGIN[0], s.y + WORLD_ORIGIN[1]);
      // Reached only when it is found (below), and not by flying high over it.
      return { name: s.name, lat, lon, alt: Math.round((terrain.heightAt(s.x, s.y) ?? 300) + 250), radius: 0 };
    }),
  });
  routeSel.value = 'castles';
  minimap.route = guide.points;
  toast(`<b>${near.length} castles and monasteries near here</b><br>First: <b>${htmlOf(near[0].name)}</b><br><small>Fly low over each · N skips one · B ends</small>`, 5000);
}
const card = new HistoryCard($('card'), import.meta.env.BASE_URL);
/** Key I: what is known of the nearest one, found or not. */
async function aboutNearest() {
  if (card.open) return card.close();
  const { x, y } = aircraft.position, away = (s: Named) => Math.hypot(s.x - x, s.y - y);
  const s = names.sights.reduce<Named | null>((a, b) => (a && away(a) < away(b) ? a : b), null);
  if (!s || away(s) > 5000) return toast('No castle or monastery within 5 km<br><small>B: a route to the nearest ones</small>');
  if (!(await card.show(s, s.found ? 'Already found' : 'Not found yet: fly low over it'))) toast(`<b>${htmlOf(s.name)}</b><br>Nothing written about it`);
}
let counted = -1;
function updateSights() {
  const s = names.discover(aircraft.position, agl === null ? null : aircraft.position.z - agl);
  if (s) {
    const note = `Found · ${countFound()}`;
    void card.show(s, note).then((known) => known || toast(`${s.kind === 'castle' ? '🏰' : '⛪'} <b>${htmlOf(s.name)}</b><br>${note}`, 4000));
  }
  const old = s ? null : names.again(aircraft.position, agl === null ? null : aircraft.position.z - agl);
  if (old && !card.open) void card.show(old, 'Already found');
  // Also those found out of turn.
  while (routeSel.value === 'castles' && trip[guide.index]?.found) guide.skip();
  const n = names.sights.length && names.sights.filter((v) => v.found).length;
  if (!names.sights.length || n === counted) return;
  counted = n;
  foundEl.textContent = countFound();
  minimap.sights = names.sights;
}

guide.onReach = (wp, next) => {
  const st = guide.current;
  if (routeSel.value === 'castles') {
    if (!next) toast(`🏰 <b>${htmlOf(wp.name)}</b> was the last of this route<br>${countFound()} found · B for more`, 6000);
    return;
  }
  if (next) toast(`✓ <b>${wp.name}</b><br>Next: <b>${next.name}</b>`);
  else {
    statistics.count('route_end', { route: guide.route!.name });
    toast(`🏁 <b>${guide.route!.name}</b> complete<br>${wp.name} · ${st ? fmtTime(st.elapsed) : ''}`, 8000);
  }
};

function goTo(i: number, chosen = true) {
  const p = PLACES[i] ?? LIGHTS[i - PLACES.length];
  if (chosen) statistics.count('place_visit', { place: p.name });
  const [E, N] = toUTM(p.lat, p.lon);
  aircraft.reset(new THREE.Vector3(E - WORLD_ORIGIN[0], N - WORLD_ORIGIN[1], p.alt), p.heading, 60);
  resetClouds();
  camInit = false;
}

// ---------- To any location (key G): a name, what key L copies, coordinates or a map link ----------
const gotoEl = $('goto'), gotoText = $<HTMLInputElement>('goto-text'), gotoError = $('goto-error'), gotoNames = $('goto-names');
let found: Named[] = [], picked = 0;
function askLocation() {
  document.exitPointerLock();
  gotoEl.hidden = false;
  gotoError.hidden = true;
  suggest();
  // Later, or the G itself would be written there.
  setTimeout(() => (gotoText.focus(), gotoText.select()));
}
/** The names that match what is written; the one picked goes with Enter. */
function suggest() {
  gotoError.hidden = true;
  found = readLocation(gotoText.value) ? [] : names.find(gotoText.value);
  picked = 0;
  gotoNames.replaceChildren(...found.map((n) => {
    const b = Object.assign(document.createElement('button'), { type: 'button' });
    const near = n.kind === 'city' || n.kind === 'town' ? null : names.nearest(n.x, n.y)?.place;
    b.textContent = `${n.name} · ${n.kind}${n.kind === 'peak' && n.ele ? ` ${n.ele.toLocaleString('en')} m` : ''}${near && near !== n ? ` · near ${near.name}` : ''}`;
    b.setAttribute('role', 'option');
    b.addEventListener('click', () => visit(n));
    return b;
  }));
  gotoNames.hidden = !found.length;
  pick(0);
}
function pick(i: number) {
  picked = found.length ? (i + found.length) % found.length : 0;
  [...gotoNames.children].forEach((b, k) => b.setAttribute('aria-selected', String(k === picked)));
}
gotoText.addEventListener('input', suggest);
/** From the south, with the sun behind, looking at it. */
function visit(n: Named) {
  const peak = n.kind === 'peak', y = n.y - (peak ? 4000 : 2500), ground = terrain.heightAt(n.x, n.y) ?? 0;
  const z = Math.max(peak ? Math.max(n.ele, ground) + 150 : (n.ele || ground) + 450, (terrain.heightAt(n.x, y) ?? 0) + 200);
  aircraft.reset(new THREE.Vector3(n.x, y, z), 0, 60);
  resetClouds();
  camInit = false;
  closeLocation();
  toastEl.hidden = true;
}
function closeLocation() {
  gotoEl.hidden = true;
  gotoText.blur();
}
gotoEl.addEventListener('submit', (e) => {
  e.preventDefault();
  if (found.length) return visit(found[picked]);
  const at = readLocation(gotoText.value), there = at && at.lat > 39 && at.lat < 44.5 && at.lon > -2 && at.lon < 5.5;
  if (!there) {
    gotoError.textContent = at ? 'That is too far from Catalonia' : 'Neither a name on the map nor a location. Try Puigmal, or 41.2106, 1.6581';
    gotoError.hidden = false;
    return;
  }
  const [E, N] = toUTM(at.lat, at.lon), heading = at.heading ?? aircraft.heading, alt = at.alt ?? aircraft.position.z;
  aircraft.reset(new THREE.Vector3(E - WORLD_ORIGIN[0], N - WORLD_ORIGIN[1], alt), heading, 60);
  resetClouds();
  camInit = false;
  closeLocation();
  toast(`${at.lat.toFixed(4)}, ${at.lon.toFixed(4)}`, 1500);
});
gotoText.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeLocation();
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    pick(picked + (e.key === 'ArrowDown' ? 1 : -1));
  }
});
$('goto-close').addEventListener('click', closeLocation);

// ---------- Cameras ----------
type CamMode = 'chase' | 'cockpit' | 'cinematic';
const camModes: CamMode[] = ['chase', 'cockpit', 'cinematic'];
let camMode: CamMode = 'chase';
let chaseDist = 28;
let camInit = false;
const camPos = new THREE.Vector3();
const camLook = new THREE.Vector3();
// Camera looks down its -Z with +Y up; the body frame has +X forward and +Z up.
const cockpitRot = new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().makeBasis(new THREE.Vector3(0, -1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(-1, 0, 0)),
);

renderer.domElement.addEventListener('wheel', (e) => {
  chaseDist = THREE.MathUtils.clamp(chaseDist * (e.deltaY > 0 ? 1.12 : 0.89), 12, 400);
}, { passive: true });

function updateCamera(dt: number) {
  const fwd = aircraft.forward;
  const up = aircraft.up;
  aircraft.shadowOnly = camMode === 'cockpit';
  if (camMode === 'cockpit') {
    camera.position.copy(aircraft.position).addScaledVector(fwd, 1.4).addScaledVector(up, 0.9);
    camera.quaternion.copy(aircraft.quaternion).multiply(cockpitRot);
    camera.near = 0.3;
  } else {
    // Follow behind, using a level version of the heading so rolls don't swing the view.
    const flat = new THREE.Vector3(fwd.x, fwd.y, 0).normalize();
    const dist = camMode === 'chase' ? chaseDist : chaseDist * 3.5;
    const side = camMode === 'cinematic' ? new THREE.Vector3(-flat.y, flat.x, 0).multiplyScalar(dist * 0.6) : new THREE.Vector3();
    const target = aircraft.position.clone().addScaledVector(flat, -dist).add(side);
    target.z += dist * (camMode === 'chase' ? 0.28 : 0.15) + fwd.z * dist * -0.3;
    const ground = groundAt(target.x, target.y);
    if (ground !== null) target.z = Math.max(target.z, ground + 3);
    const look = aircraft.position.clone().addScaledVector(fwd, 20);
    const k = camInit ? 1 - Math.exp(-dt * 5) : 1;
    camPos.lerp(target, k);
    camLook.lerp(look, k);
    if (!camInit) {
      camPos.copy(target);
      camLook.copy(look);
    }
    camera.position.copy(camPos);
    camera.up.set(0, 0, 1);
    camera.lookAt(camLook);
    camera.near = 1;
  }
  camInit = true;
  camera.updateProjectionMatrix();
  sky.position.copy(camera.position);
}

// ---------- Keys ----------
let paused = false;
const help = $('help');
input.onKey = (code) => {
  if (code === 'KeyC') {
    camMode = camModes[(camModes.indexOf(camMode) + 1) % camModes.length];
    camInit = false;
  } else if (code === 'KeyP') paused = !paused;
  else if (code === 'KeyH') help.hidden = !help.hidden;
  else if (code === 'KeyM') minimap.visible = !minimap.visible;
  else if (code === 'KeyX') {
    terrain.wireframe = cities.wireframe = !terrain.wireframe;
    for (const t of [...towns, ...woods]) t.wireframe = terrain.wireframe;
    toast(terrain.wireframe ? 'Wireframe on' : 'Wireframe off', 1200);
  }
  else if (code === 'KeyR') (guide.route ? stopRoute() : startRoute(0));
  else if (code === 'KeyV' || code === 'KeyT') {
    const next = <T,>(list: T[], v: T) => list[(list.indexOf(v) + 1) % list.length];
    if (code === 'KeyV') setWeather(next(WEATHERS, weather.kind), weather.time);
    else setWeather(weather.kind, next(TIMES, weather.time));
    toast(`${weatherSel.selectedOptions[0].text} · ${timeSel.selectedOptions[0].text.toLowerCase()}`, 1500);
  }
  else if (code === 'KeyN') guide.skip();
  else if (code === 'KeyF') screenshot();
  else if (code === 'KeyL') {
    const w = where();
    console.log(w.place, w);
    void navigator.clipboard?.writeText(w.place).catch(() => {});
    toast(`Position copied<br><small class="mono">${w.place}</small>`);
  }
  else if (code === 'KeyG') askLocation();
  else if (code === 'KeyB') (routeSel.value === 'castles' ? stopRoute() : castleTrip());
  else if (code === 'KeyI') void aboutNearest();
  else if (code === 'KeyK') {
    showNames(!names.visible);
    toast(names.visible ? 'Names on' : 'Names off', 1200);
  }
  else if (/^Digit[1-9]$/.test(code)) goTo(Number(code.slice(5)) - 1);
  if (!help.hidden && code !== 'KeyH') help.hidden = true;
};

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  output.resize();
});

// ---------- HUD ----------
const flightEl = $('flight'), whereEl = $('where'), perfEl = $('perf'), compassEl = $('compass');
let fps = 0, frames = 0, fpsT0 = performance.now();
let agl: number | null = null;

/** Compass strip; `turn` (degrees, + = right) marks the route target with ◆, or ◀/▶ off-scale. */
function compass(h: number, turn: number | null = null): string {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const mark = turn === null || Math.abs(turn) > 44 ? null : Math.round(turn / 10) * 10;
  let s = turn !== null && turn < -44 ? '◀' : ' ';
  for (let d = -40; d <= 40; d += 10) {
    const v = Math.round((h + d) / 10) * 10;
    const deg = ((v % 360) + 360) % 360;
    s += d === mark ? (d === 0 ? ' ▼◆ ' : ' ◆  ') : deg % 45 === 0 ? ` ${names[deg / 45].padEnd(2)} ` : d === 0 ? ' ▼  ' : ' ·  ';
  }
  s += turn !== null && turn > 44 ? '▶' : ' ';
  return `${s}\n             ${String(Math.round(h)).padStart(3, '0')}°`;
}

const SIDES = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
/** "Ripoll", or "2.4 km NE of Ripoll". Names come from a map that anyone can edit: no HTML in them. */
function placeAt(x: number, y: number): string {
  const near = names.nearest(x, y);
  if (!near || near.distance > 25_000) return ' ';
  const name = htmlOf(near.place.name);
  if (near.distance < 800) return `<b>${name}</b>`;
  const side = SIDES[Math.round(((Math.atan2(x - near.place.x, y - near.place.y) * 180) / Math.PI + 360) / 45) % 8];
  return `${(near.distance / 1000).toFixed(1)} km ${side} of <b>${name}</b>`;
}

function updateHud(now: number) {
  frames++;
  if (now - fpsT0 < 250) return;
  fps = (frames * 1000) / (now - fpsT0);
  frames = 0;
  fpsT0 = now;

  const p = aircraft.position;
  const E = p.x + WORLD_ORIGIN[0], N = p.y + WORLD_ORIGIN[1];
  const [lat, lon] = fromUTM(E, N);
  const kmh = aircraft.speed * 3.6;
  flightEl.innerHTML =
    `SPD  <b>${kmh.toFixed(0).padStart(5)}</b> km/h${aircraft.boost ? `  TURBO ×${BOOST[aircraft.boost]}` : ''}\n` +
    `THR  ${'█'.repeat(Math.round(aircraft.throttle * 10)).padEnd(10, '░')} ${(aircraft.throttle * 100).toFixed(0)}%\n` +
    `ALT  <b>${p.z.toFixed(0).padStart(5)}</b> m\n` +
    `AGL  ${agl === null ? '    …' : agl.toFixed(0).padStart(5)} m\n` +
    `V/S  ${aircraft.verticalSpeed >= 0 ? '+' : ''}${aircraft.verticalSpeed.toFixed(1).padStart(5)} m/s\n` +
    `PIT  ${aircraft.pitch.toFixed(0).padStart(4)}°   BNK ${THREE.MathUtils.radToDeg(aircraft.bank).toFixed(0).padStart(4)}°`;
  const rs = guide.current;
  compassEl.textContent = compass(aircraft.heading, rs && !rs.done ? rs.turn : null);
  routeEl.hidden = !rs;
  if (rs) {
    const n = rs.route.waypoints.length;
    routeEl.innerHTML = rs.done
      ? `🏁 ${rs.route.name} · complete in <b>${fmtTime(rs.elapsed)}</b>   (${routeSel.value === 'castles' ? 'B' : 'R'} to close)`
      : `${rs.route.name} · ${rs.index + 1}/${n}  ▸ <b>${htmlOf(rs.target.name)}</b>\n` +
        `${(rs.distance / 1000).toFixed(1).padStart(5)} km · ${String(Math.round(rs.bearing)).padStart(3, '0')}° · ` +
        `${Math.abs(rs.turn) < 5 ? 'ahead' : `turn ${rs.turn > 0 ? 'right' : 'left'} ${Math.abs(rs.turn).toFixed(0)}°`}` +
        `   ⏱ ${fmtTime(rs.elapsed)}` +
        (rs.climb > 300 && rs.distance < 25_000 ? `\n▲ climb to ~${rs.target.alt} m` : '');
  }
  const region = regionNames.find((r) => E >= r.b[0] && E <= r.b[2] && N >= r.b[1] && N <= r.b[3]);
  const town = cities.visible ? cities.list.find((c) => c.tiles && Math.hypot(p.x - c.x, p.y - c.y) < c.radius) : undefined;
  const built = towns.find((t) => t.has(p.x, p.y));
  whereEl.innerHTML =
    `${placeAt(p.x, p.y)}\n` +
    `${lat.toFixed(5)}°N  ${lon.toFixed(5)}°E\n` +
    `UTM 31N  E ${E.toFixed(0)}  N ${N.toFixed(0)}\n` +
    (town
      ? `<span id="city">■ 3D city: ${town.name}${town.year ? ` (${town.year})` : ''}</span>`
      : region
        ? `<span id="lidar">● LiDAR detail: ${region.name}</span>`
        : built
          ? `<span id="city">■ 3D buildings: ${built.title}</span>`
          : `○ ${terrain.sourceAt(p.x, p.y)}`) +
    `   cam: ${camMode}${input.mouseFlying ? ' · mouse flight' : ''}${paused ? ' · PAUSED' : ''}`;
  const ts = terrain.stats;
  const cs = cities.stats;
  let pts = 0;
  for (const c of clouds) if (c.visible) pts += c.stats.visiblePoints;
  perfEl.textContent =
    `${fps.toFixed(0)} fps${auto.enabled && auto.level ? ` · auto quality −${auto.level}` : ''}\n` +
    `tiles ${ts.rendered} drawn · ${ts.loaded} cached${ts.loading ? ` · ${ts.loading} loading` : ''} · z≤${ts.maxZ}\n` +
    `LiDAR points ${(pts / 1e6).toFixed(2)} M` +
    (cs.towns ? `\n3D city tiles ${cs.tiles}${cs.loading ? ` · ${cs.loading} loading` : ''} · ${cs.towns} town${cs.towns > 1 ? 's' : ''}` : '');
}

// ---------- Minimap ----------
const camDir = new THREE.Vector3();
function updateMinimap() {
  camera.getWorldDirection(camDir);
  const hfov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect);
  minimap.routeIndex = guide.index;
  minimap.update({
    x: aircraft.position.x,
    y: aircraft.position.y,
    heading: aircraft.heading,
    camX: camera.position.x,
    camY: camera.position.y,
    // Looking straight down has no heading: fall back to the aircraft's.
    camHeading: Math.hypot(camDir.x, camDir.y) < 1e-3 ? aircraft.heading : THREE.MathUtils.radToDeg(Math.atan2(camDir.x, camDir.y)),
    camFov: THREE.MathUtils.radToDeg(hfov),
  });
}

// ---------- Loop ----------
/** Names are not read through the rain and the fog. */
const SEEN: Partial<Record<WeatherId, number>> = { fog: 0.15, mist: 0.4, snow: 0.3, storm: 0.4, rain: 0.5, low: 0.6 };
const was = new THREE.Vector3();
let lastUnder = 0;
let last = performance.now(), frameCount = 0;
function tick(now: number) {
  requestAnimationFrame(tick);
  auto.frame(now - last);
  const dt = Math.min(0.05, (now - last) / 1000);
  if (!paused) skyTime.value += dt;
  last = now;

  const controls = input.read(dt);
  const ground = groundAt(aircraft.position.x, aircraft.position.y);
  was.copy(aircraft.position);
  if (!paused) aircraft.update(dt, controls, ground);
  const below = power.visible && now > lastUnder + 3000 ? power.under(was, aircraft.position) : null;
  if (below !== null) {
    lastUnder = now;
    toast(`⚡ Under the wires!<br><small>${below.toFixed(0)} m below them</small>`, 1800);
  }
  agl = ground === null ? null : aircraft.position.z - ground;

  updateCamera(dt);
  const overFog = (weather.kind === 'fog' || weather.kind === 'mist') && camera.position.z > weather.mistTop;
  names.clearness = overFog ? 1 : SEEN[weather.kind] ?? 1;
  names.fogTop = overFog ? weather.mistTop : -Infinity;
  names.update(camera, (x, y) => terrain.heightAt(x, y));
  if (frameCount % 6 === 0) updateSights();
  guide.update(aircraft.position, aircraft.heading, camera);
  // City tiles and orthophotos share ICGC's 6 connections: while city detail is downloading, keep
  // the terrain to a few requests so the city meshes aren't queued behind dozens of photos.
  terrain.concurrency = cities.visible && cities.stats.loading > 0 ? 4 : terrain.maxConcurrent;
  terrain.update(camera);
  if (cities.visible) cities.update();
  for (const t of towns) if (t.visible) t.update(camera);
  for (const w of woods) if (w.visible) w.update(camera, treeShare);
  for (const c of clouds) if (c.visible) c.update(camera, output.height);
  updateShadow();
  updateWeather(paused ? 0 : dt, frameCount++);
  lamps.update(camera, output.height, (x, y) => terrain.heightAt(x, y));
  turbines.update(camera, weather.wind.length(), paused ? 0 : dt, (x, y) => terrain.heightAt(x, y));
  lighthouses.update(camera, output.height);
  power.update(camera, output.height, weather.now.day, (x, y) => terrain.heightAt(x, y));
  output.render(scene, camera);
  updateHud(now);
  updateMinimap();
}

goTo(0, false);
requestAnimationFrame(tick);
void loadRegions();

// ---------- Screenshot (key F): the 3D view only ----------
/** Saves a PNG of the scene without the aircraft, the route arrow and pillar, or any panel. */
function screenshot() {
  const hidden = [aircraft.model, guide].filter((o) => o.visible);
  hidden.forEach((o) => (o.visible = false));
  const scale = output.scale;
  output.scale = 1; // full resolution whatever the automatic quality
  output.render(scene, camera);
  // Read the canvas in the same task as the render (the drawing buffer is not preserved).
  const canvas = renderer.domElement;
  const w = where();
  const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
  const name = `catalonia-${w.lat}N-${w.lon}E-hdg${w.heading}-${stamp}.png`;
  canvas.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
    toast(`📷 Saved ${canvas.width}×${canvas.height}<br><small>${name}</small>`, 2500);
  }, 'image/png');
  output.scale = scale;
  hidden.forEach((o) => (o.visible = true));
}

// ---------- Position export (console: where(), key L) ----------
/** Current aircraft position and heading, plus a line ready to paste into src/places.ts. */
function where() {
  const p = aircraft.position;
  const [lat, lon] = fromUTM(p.x + WORLD_ORIGIN[0], p.y + WORLD_ORIGIN[1]);
  const camDir = camera.getWorldDirection(new THREE.Vector3());
  const info = {
    lat: Number(lat.toFixed(5)),
    lon: Number(lon.toFixed(5)),
    alt: Math.round(p.z), // m above sea level
    heading: Math.round(aircraft.heading), // degrees clockwise from north, where the nose points
    pitch: Math.round(aircraft.pitch),
    cameraHeading: Math.round((THREE.MathUtils.radToDeg(Math.atan2(camDir.x, camDir.y)) + 360) % 360),
    utm: [Math.round(p.x + WORLD_ORIGIN[0]), Math.round(p.y + WORLD_ORIGIN[1])],
  };
  const place = `{ name: 'New place', lat: ${info.lat}, lon: ${info.lon}, heading: ${info.heading}, alt: ${info.alt} },`;
  return { ...info, place };
}
Object.assign(window, { where });

if (import.meta.env.DEV) {
  Object.assign(window, { sim: { towns, woods, power, castleTrip, lighthouses, lamps, turbines, names, visit, weather, heaps, setWeather, THREE, renderer, output, auto, scene, aircraft, terrain, cities, guide, startRoute, camera, clouds, goTo, where, screenshot, input, minimap, setCam: (m: CamMode) => { camMode = m; camInit = false; } } });
}
