// The buildings and objects on show (hangar.html?building=nuria, ?object=tank): the very models of the battles, under the sky
// of the game. Drag to turn, scroll to zoom. From the address too: &night=1&rain=1&ruins=1&view=side&zoom=2&turn=0.
import * as THREE from 'three';
import { Armed } from './armed';
import { makeAssets, WORKS_AT } from './assets';
import type { ArcadeRules } from './battles';
import { makeForce, type Force } from './ground';
import { LampPosts, POST_TALL } from './lampposts';
import { farther, orbit } from './orbit';
import type { Side } from './planes/specs';
import { SceneOutput } from './output';
import { createSky, HORIZON, installHaze, skyReflections, SUN_DIR } from './sky';
import { bridge, burn } from './targets';
import { Town, townUniforms } from './town';
import { Weather } from './weather';

/** Gives what to show, and the height of the ground at a place if it isn't flat. */
type Made = { object: THREE.Object3D; ground?: (x: number, y: number) => number; far?: number; lamp?: number; ruin?: (down: boolean) => void; aims?: Armed };
interface Thing { id: string; name: string; about: string; make: () => Made | Promise<Made> }

const asset = (assets: ArcadeRules['assets'], i: number) => (): Made => ({ object: makeAssets({ assets, at: [0, 0] } as unknown as ArcadeRules)[i].object });
const force = (kind: Force, side: Side = 'nat') => (): Made => {
  const q = makeForce(kind, side, new THREE.Vector3(), 0), object = new THREE.Group().add(q.object);
  return { object, aims: q.object instanceof Armed ? q.object : undefined, ruin: (down) => { if (down) burn(q); } };
};
/** Houses with the slope they stand on, made from the ground of each. */
const town = (place: string, far?: number) => async (): Promise<Made> => {
  const object = new Town(place);
  await object.load();
  const feet = object.feet(), low = Math.min(...feet.map((f) => f[2])), squares = new Map<string, number[][]>(), side = 60;
  for (const f of feet) {
    const key = `${Math.floor(f[0] / side)} ${Math.floor(f[1] / side)}`;
    if (!squares.has(key)) squares.set(key, []);
    squares.get(key)!.push(f);
  }
  // In the middle, where most houses are.
  const middle = new THREE.Vector3();
  let most = 0;
  for (const key of squares.keys()) {
    const [i, j] = key.split(' ').map(Number), near: number[][] = [];
    for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) near.push(...(squares.get(`${i + a} ${j + b}`) ?? []));
    if (near.length > most) {
      most = near.length;
      middle.set(near.reduce((q, f) => q + f[0], 0) / most, near.reduce((q, f) => q + f[1], 0) / most, 0);
    }
  }
  object.position.set(-middle.x, -middle.y, -low);
  return {
    object: new THREE.Group().add(object), far,
    ground(x, y) {
      let sum = 0, all = 0;
      const [px, py] = [x + middle.x, y + middle.y], i = Math.floor(px / side), j = Math.floor(py / side);
      for (let r = 1; r < 40 && !all; r = r * 2 + 1) for (let a = i - r; a <= i + r; a++) for (let b = j - r; b <= j + r; b++) for (const f of squares.get(`${a} ${b}`) ?? []) {
        const w = 1 / ((f[0] - px) ** 2 + (f[1] - py) ** 2 + 30) ** 1.5;
        sum += w * f[2];
        all += w;
      }
      return (all ? sum / all : low) - low - 0.3;
    },
  };
};
const lamp = (model: number) => (): Made => {
  const at = new Float32Array([0, 0, POST_TALL[model]]);
  return { object: new LampPosts({ at, model: new Uint8Array([model]), turn: new Uint8Array(1) }), far: 9, lamp: POST_TALL[model] };
};
const BUILDINGS: Thing[] = [
  { id: 'nuria', name: 'Núria sanctuary', about: 'The sanctuary and hotel at 1,960 m, the end of the rack railway. Outlines and roofs were measured from the air.', make: town('nuria') },
  {
    id: 'pirelli', name: 'Pirelli works', about: 'The cable works of Vilanova i la Geltrú, after old photographs: halls of plaster and brick, roofs with glass to the north, a chimney of 49 m, and the covered bridge over the rambla that people called "the tramway" (1944–2005).',
    make() {
      const parts = makeAssets({ assets: 'factory', at: [0, 0] } as unknown as ArcadeRules), object = new THREE.Group();
      const middle = WORKS_AT.reduce((a, [x, y]) => [a[0] + x / 3, a[1] + y / 3], [0, 0]);
      parts.forEach((p, i) => { p.object.position.set(WORKS_AT[i][0] - middle[0], WORKS_AT[i][1] - middle[1], 0); object.add(p.object); });
      const ruin = (down: boolean) => { for (const p of parts) p.object.userData.stand(!down); };
      return { object, ruin };
    },
  },
  { id: 'vilanova', name: 'Vilanova', about: 'The houses of Vilanova i la Geltrú, with their outlines from the land registry and their heights from laser measurements.', make: town('vilanova', 620) },
  { id: 'guixols', name: 'Sant Feliu de Guíxols, 1938', about: 'The town around the port, with the houses that the land registry dates from before 1939, the monastery and the old town hall.', make: town('guixols', 620) },
  { id: 'costabrava', name: 'L’Estartit', about: 'The seaside town of the Costa Brava mission as it is today: outlines from the land registry, and roofs measured by laser.', make: town('costabrava', 620) },
  { id: 'mallorca', name: 'Porto Cristo, 1936', about: 'The village of the landing: the houses that the land registry dates from before the war, with roofs measured by laser in its centre.', make: town('mallorca', 420) },
  { id: 'mallorca-today', name: 'Porto Cristo today', about: 'The same coast as it is now, for the quick and endless fights.', make: town('mallorca-today', 620) },
  { id: 'suspension', name: 'Bridge of Amposta', about: 'The suspension bridge over the Ebro.', make: asset('suspension', 0) },
  { id: 'pontoon', name: 'Pontoon bridge', about: 'The boats and planks that carried an army over the Ebro.', make: () => ({ object: bridge(200) }) },
  { id: 'hangars', name: 'Airfield hangars', about: 'To defend at the airfields.', make: asset('airfield', 0) },
  { id: 'tower', name: 'Control tower', about: 'To defend at the airfields.', make: asset('airfield', 1) },
  { id: 'depot', name: 'Fuel depot', about: 'To defend at the airfields.', make: asset('airfield', 2) },
  { id: 'radar', name: 'Radar station', about: 'To defend in the mountains.', make: asset('station', 0) },
  { id: 'camp', name: 'Camp', about: 'Tents and stores to defend in the mountains.', make: asset('camp', 0) },
];
const OBJECTS: Thing[] = [
  { id: 'truck', name: 'Lorry', about: 'Drives along the roads in convoys.', make: force('truck') },
  { id: 'tank', name: 'Panzer IV', about: 'Foc\'s tank. Armoured: bullets do little to it.', make: force('tank') },
  { id: 't34', name: 'T-34', about: 'Falcó\'s tank. Armoured: bullets do little to it.', make: force('tank', 'rep') },
  { id: 'flak', name: 'Flak lorry', about: 'Fires streams of tracer at whoever comes low.', make: force('flak') },
  { id: 'gun', name: 'Anti-aircraft gun', about: 'Behind sandbags; its shells burst near you.', make: force('gun') },
  { id: 'rockets', name: 'Rocket battery', about: 'Its rockets follow you: turn hard.', make: force('rockets') },
  { id: 'fuel', name: 'Fuel tank', about: 'Burns for a long time.', make: force('fuel') },
  { id: 'shed', name: 'Field hangar', about: 'While it stands, fighters take off from it.', make: force('hangar') },
  { id: 'street', name: 'Street lamp', about: 'In the streets of the 3D city.', make: lamp(0) },
  { id: 'avenue', name: 'Avenue lamp', about: 'One arm over the road and one over the pavement.', make: lamp(1) },
  { id: 'motorway', name: 'Motorway mast', about: 'Along the wide roads.', make: lamp(2) },
  { id: 'lantern', name: 'Iron lantern', about: 'In promenades and old streets.', make: lamp(3) },
];

const params = new URLSearchParams(location.search), kind = params.has('object') ? 'object' : 'building', list = kind === 'object' ? OBJECTS : BUILDINGS, thing = list.find((t) => t.id === params.get(kind)) ?? list[0];
const at = (id: string) => document.getElementById(`t-${id}`) as HTMLInputElement, el = (id: string) => document.getElementById(id)!;
el('list').innerHTML = list.map((t) => `<a href="?${kind}=${t.id}" class="${t === thing ? 'on' : ''}">${t.name}</a>`).join('');
el('about').children[0].textContent = thing.name;
el('about').children[1].textContent = thing.about;

installHaze();
const clip = !!document.createElement('canvas').getContext('webgl2')?.getExtension('EXT_clip_control');
const renderer = new THREE.WebGLRenderer({ antialias: false, depth: false, reversedDepthBuffer: clip, logarithmicDepthBuffer: !clip, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(), sky = createSky(), sun = new THREE.DirectionalLight(0xfff4e0, Math.PI * 0.55), skylight = new THREE.HemisphereLight(0xdfe9f3, 0x8a8170, Math.PI * 0.8);
scene.fog = new THREE.Fog(HORIZON);
const weather = new Weather(sun, skylight), camera = new THREE.PerspectiveCamera(32, 1, 0.2, 250_000), output = new SceneOutput(renderer);
scene.add(sky, sun, sun.target, skylight, weather);
weather.preview = true;
weather.onSettled = () => (scene.environment = skyReflections(renderer));
scene.environmentIntensity = 0.35;

const { object, ground, far, lamp: tall, ruin, aims } = await thing.make();
scene.add(object);
object.traverse((o) => (o.castShadow = o.receiveShadow = true));
object.updateMatrixWorld(true);
// The shadows are those of the lamp above, not of the picture that the towns have in battle.
townUniforms.uTownRect.value.w = 0;
let triangles = 0;
object.traverseVisible((o) => { const g = (o as THREE.Mesh).geometry; if (g && !tall) triangles += (g.index?.count ?? g.getAttribute('position').count) / 3; });
el('about').children[2].textContent = triangles ? `${Math.round(triangles).toLocaleString('en')} triangles` : '';
const box = tall ? new THREE.Box3(new THREE.Vector3(-1.5, -1.5, 0), new THREE.Vector3(1.5, 1.5, tall)) : new THREE.Box3().setFromObject(object), size = box.getSize(new THREE.Vector3()), middle = box.getCenter(new THREE.Vector3());
const wide = Math.max(size.x, size.y) / 2, reach = far ?? Math.max(wide * 1.15, size.z * 0.8, 3), high = box.max.z;

// ---------- The ground ----------
{
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = c.height = 512;
  g.fillStyle = '#7d7862';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 16000; i++) {
    const v = Math.random();
    g.fillStyle = `rgba(${70 + v * 100},${70 + v * 88},${48 + v * 74},0.2)`;
    for (const [dx, dy] of [[0, 0]]) g.fillRect((Math.random() * 512 + dx) % 512, (Math.random() * 512 + dy) % 512, 1 + Math.random() * 4, 1 + Math.random() * 4);
  }
  const map = new THREE.CanvasTexture(c), half = Math.max(wide, reach) * 40, n = ground ? 260 : 1;
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 16;
  map.repeat.setScalar(Math.max(2, (half * 2) / (reach > 60 ? 40 : 7)));
  const plane = new THREE.PlaneGeometry(half * 2, half * 2, n, n), p = plane.getAttribute('position');
  // As far as the haze; finer where the houses are, and flat outside.
  if (ground) for (let i = 0, uv = plane.getAttribute('uv'); i < p.count; i++) {
    const [x, y] = [p.getX(i), p.getY(i)].map((v) => Math.sign(v) * (Math.abs(v) / half) ** 3 * half + (v / half) * wide * 2), k = Math.min(1, (wide * 1.05) / Math.max(Math.abs(x), Math.abs(y), 1));
    p.setXYZ(i, x, y, ground(x * k, y * k));
    uv.setXY(i, x / half / 2, y / half / 2);
  }
  plane.computeVertexNormals();
  const floor = new THREE.Mesh(plane, new THREE.MeshLambertMaterial({ map }));
  if (!ground) floor.position.set(middle.x, middle.y, 0);
  floor.receiveShadow = true;
  scene.add(floor);
}
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
const cover = Math.min(Math.max(wide * 1.45, high), reach * 2);
Object.assign(sun.shadow.camera, { left: -cover, right: cover, top: cover, bottom: -cover, near: 1, far: cover * 8 + 200 });
sun.shadow.camera.up.set(0, 0, 1);
sun.shadow.normalBias = cover / 1500;
// Under a street lamp.
const bulb = new THREE.SpotLight(0xffc98a, 0, 40, 1.15, 0.8, 1.6);
if (tall) {
  bulb.position.set(0, 0, tall - 0.1);
  scene.add(bulb, bulb.target);
}

// ---------- Panel ----------
for (const id of ['night', 'rain', 'turn', 'ruins', 'aim']) if (params.has(id)) at(id).checked = params.get(id) !== '0';
if (!ruin) at('ruins').parentElement!.style.display = 'none';
if (!aims?.mounts.length) at('aim').parentElement!.style.display = 'none';
const under = (x: number, y: number) => ground?.(x, y) ?? 0;
const controls = orbit(camera, renderer.domElement, { floor: (x, y) => under(x, y) + Math.min(1.5, reach * 0.06), x: [middle.x - wide, middle.x + wide], y: wide, z: [0, high] });
controls.minDistance = Math.max(2, reach * 0.12);
controls.maxDistance = reach * 7;
controls.autoRotateSpeed = -0.5;
const views: Record<string, [number, number, number]> = { front: [1.15, -1.45, 0.75], side: [0, -2, 0.2], over: [-0.7, -1, 1.7], low: [-1.2, -1.4, 0.22] };
const start = ground ? new THREE.Vector3() : new THREE.Vector3(middle.x, middle.y, 0);
controls.target.copy(start).setZ(tall ? tall * 0.55 : under(start.x, start.y) + Math.min(size.z * 0.4, reach * 0.25));
camera.position.set(...(views[params.get('view') ?? 'front'] ?? views.front)).multiplyScalar((farther() * reach * 1.5) / Number(params.get('zoom') ?? 1)).add(controls.target);
const dress = (gradually: boolean) => weather.set(at('rain').checked ? 'rain' : 'sunny', gradually, at('night').checked ? 'night' : 'day');
for (const id of ['night', 'rain']) at(id).onchange = () => dress(true);
at('ruins').onchange = () => {
  // What has burnt is not mended: another one takes its place.
  if (aims && !at('ruins').checked) {
    params.delete('ruins');
    return void (location.search = params.toString());
  }
  ruin?.(at('ruins').checked); 
  townUniforms.uTownRect.value.w = 0;
};
ruin?.(at('ruins').checked);
dress(false);
const resize = () => {
  renderer.setSize(innerWidth, innerHeight);
  output.resize();
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
addEventListener('resize', resize);
resize();

const eye = new THREE.Vector3();
let last = performance.now(), resting = 0;
controls.addEventListener('start', () => (resting = Infinity));
controls.addEventListener('end', () => (resting = 5));
renderer.setAnimationLoop((now) => {
  const dt = THREE.MathUtils.clamp((now - last) / 1000, 0, 0.05); // the first frame can be older than `last`
  last = now;
  resting -= dt;
  controls.autoRotate = at('turn').checked && resting <= 0 && !params.has('view');
  controls.keep();
  weather.update(dt, camera, output.height);
  sky.position.copy(camera.position);
  sun.target.position.copy(start);
  sun.position.copy(start).addScaledVector(SUN_DIR, cover * 3 + 60);
  const { day } = weather.now, night = 1 - THREE.MathUtils.smoothstep(day, 0.2, 0.7);
  if (object instanceof LampPosts) object.update(camera, output.height, night, at('rain').checked ? 0.7 : 0, () => null);
  // Its guns follow whoever looks.
  if (aims?.mounts.length && !at('ruins').checked) aims.follow(at('aim').checked ? aims.worldToLocal(eye.copy(camera.position)) : null, dt);
  bulb.intensity = night * 55;
  output.glow.dusk = night;
  output.render(scene, camera);
});
Object.assign(window, { things: { thing, object, scene, camera, controls, renderer, weather, THREE } });
