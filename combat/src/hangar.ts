// Model viewer for checking aircraft: hangar.html?plane=i16 (or all of them), &holes=1 for bullet holes,
// &wire=1 for the wireframe, drag to turn, scroll to zoom. The panel tries out what a battle does to them:
// &wear=7&hits=8&night=1&boost=1&load=8&shake=1&rain=1&fire=1 set it from the address.
import * as THREE from 'three';
import { bulletHole, type Damage } from './damage';
import { Casings } from './casings';
import { Effects } from './effects';
import { meetSkin } from './planes/skin';
import { farther, orbit } from './orbit';
import { SceneOutput } from './output';
import type { Plane } from './plane';
import { airUniforms, setWear } from './planes/coat';
import { Tracers } from './tracers';
import { setReflections } from './planes/coded';
import { loadModel } from './planes/models';
import { useCompression } from './planes/paint';
import type { Paint } from './planes/livery';
import { skyReflections } from './sky';
import { SPECS, type PlaneId } from './planes/specs';

const params = new URLSearchParams(location.search);
const ids = Object.keys(SPECS) as PlaneId[];
const only = params.get('plane') as PlaneId | null;
const shown = only && ids.includes(only) ? [only] : ids;
document.getElementById('list')!.innerHTML =
  [`<a href="?"${shown.length > 1 ? ' class="on"' : ''}>All of them</a>`, ...ids.map((id) => `<a href="?plane=${id}"${shown.length === 1 && id === shown[0] ? ' class="on"' : ''}>${SPECS[id].name}</a>`)].join('');

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
if (!params.has('plain')) useCompression(renderer);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#c3d3e2');
setReflections(skyReflections(renderer));
const ambient = new THREE.HemisphereLight(0xdfe9f3, 0x8a8170, 0.6);
scene.add(ambient);
const output = new SceneOutput(renderer), casings = new Casings(), tracers = new Tracers(), effects = new Effects(() => output.height);
scene.add(casings, tracers, effects);
const paint = (params.get('paint') ?? 'blue') as Paint;
const sun = new THREE.DirectionalLight(0xfff4e0, Math.PI * 0.9);
sun.position.set(4, 6, 8);
scene.add(sun);
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 1500);
camera.up.set(0, 0, 1);
const view = params.get('view') ?? 'front';
const from: Record<string, [number, number, number]> = { front: [1.1, 0.85, 0.55], top: [0.01, 0, 1.6], side: [0, 1.6, 0.05], rear: [-1.1, 0.8, 0.5], below: [0.7, 0.5, -1.2] };
const places: Record<PlaneId, [number, number]> = { i15: [14, 12], i16: [14, 0], cr32: [14, -12], bf109: [4, 9], ju52: [-14, 14], he111: [-14, -15], spitfire: [4, -4], fw190: [4, -18], me262: [4, 22], b17: [-38, 0], ju87: [14, 24], mosquito: [4, -32], me163: [14, -24], p51: [24, -10], p38: [24, 8], bf109g: [24, -22], yak3: [34, 14], zero: [34, 0], do335: [34, -16], sm79: [-14, 45], sm81: [-14, 72], sb2: [-14, 98], me323: [-75, 0], zeppelin: [-140, 110], hydra: [-140, 170], titan: [-75, -60], f4u: [24, 26], ho229: [34, 32], hurricane: [46, -14], p47: [46, 2], bf110: [46, 20], he162: [46, -28], he59: [-14, 126], m41: [46, 36], s62: [34, 48], s55: [-14, 154] };
const models = await Promise.all(shown.map(async (id) => {
  const m = (await loadModel(id, paint))();
  const holder = new THREE.Group();
  if (shown.length > 1) holder.position.set(...places[id], 0);
  holder.add(m.root);
  scene.add(holder);
  return m;
}));
const size = shown.length > 1 ? 42 : (Math.max(SPECS[shown[0]].span, SPECS[shown[0]].length) * 1.02) / Number(params.get('zoom') ?? 1);
camera.position.set(...(from[view] ?? from.front)).multiplyScalar(size * farther());
const controls = orbit(camera, renderer.domElement);
const resize = () => {
  renderer.setSize(innerWidth, innerHeight);
  output.resize();
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
addEventListener('resize', resize);
resize();
const at = <T extends HTMLElement = HTMLInputElement>(id: string) => document.getElementById(`t-${id}`) as T;
for (const id of ['wear', 'hits', 'load', 'shake', 'rain']) if (params.has(id)) at(id).value = params.get(id)!;
for (const id of ['boost', 'night', 'glow', 'look']) if (params.has(id)) at(id).checked = params.get(id) !== '0';
// The same aircraft in the colours of the other side.
for (const side of ['blue', 'red'] as const) {
  at(side).classList.toggle('on', paint === side);
  at(side).onclick = () => {
    params.set('paint', side);
    location.search = String(params);
  };
}
let wasNight = false, last = performance.now(), engine = true, firing = params.has('fire'), wait = 0;
const day = scene.background as THREE.Color, dark = new THREE.Color('#0a111b'), WIND = new THREE.Vector3(-26, 0, 0);
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const smoke = (much: number, grey: number) => models.forEach((m) => m.pipes?.forEach((p) => {
  for (let i = 0; i < much * 2; i++) effects.puff(m.root.parent!.localToWorld(p.clone()), WIND.clone().multiplyScalar(0.25), { size: 0.3, grow: 1.5 + 0.5 * much, life: 0.45 + 0.35 * much * Math.random(), color: [grey, grey, grey], to: [grey + 0.15, grey + 0.15, grey + 0.17], alpha: 0.42, drag: 1 }, 0.08, 0.8);
}));
at('start').onclick = () => {
  engine = !engine;
  at('start').textContent = engine ? 'Stop engine' : 'Start engine';
  if (engine) smoke(3, 0.24);
};
at('boost').onchange = () => at('boost').checked && engine && smoke(1, 0.06);
at('fire').onpointerdown = () => void (firing = true);
addEventListener('pointerup', () => void (firing = false));
const wear = () => {
  models.forEach((m) => setWear(m.root, Number(at('wear').value)));
  wasNight = !at('night').checked; // new materials: their reflections too
};
at('wear').oninput = wear;
wear();
/** Bullet holes, from none to riddled: as many more as it takes, or the last ones taken away. */
const hurt = models.map((m, i) => ({ m, damage: { holes: [] as Damage['holes'] }, plane: { holder: m.root.parent!, vel: new THREE.Vector3(), model: m, spec: SPECS[shown[i]] } as unknown as Plane }));
const hits = () => {
  const level = Number(at('hits').value);
  for (const { m, damage, plane } of hurt) {
    const wanted = Math.round(level * 3 + level ** 2 * 0.7), root = m.root;
    while (damage.holes.length > wanted) damage.holes.pop()!.remove();
    root.parent!.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root), size = box.getSize(new THREE.Vector3()), far = size.length(), r = () => Math.random() - 0.5;
    for (let i = 0; i < 900 && damage.holes.length < wanted; i++) {
      const dir = new THREE.Vector3(r(), r(), r()).normalize(), aim = new THREE.Vector3(r(), r(), r()).multiply(size).add(box.getCenter(new THREE.Vector3()));
      const hit = meetSkin(root, aim.addScaledVector(dir, -far), dir, far * 2);
      // Those that come late are of cannons.
      if (hit) bulletHole(plane, damage as unknown as Damage, hit.point, dir.multiplyScalar(700), (damage.holes.length > 30 && i % 3 === 0 ? 0.42 : i % 3 ? 0.2 : 0.3) * (SPECS[plane.spec.id].hull ? 2.5 : 1));
    }
    // The last step costs it a wingtip.
    const tip = m.sections?.tipL;
    if (tip) tip.visible = level < 10;
  }
};
at('hits').oninput = hits;
hits();
/** Every gun of every aircraft on show, as often as it fires. */
function fire(dt: number): void {
  for (wait -= dt; wait <= 0; wait += 0.07) {
    if (!firing) return void (wait = 0);
    models.forEach((m, i) => {
      for (const g of SPECS[shown[i]].guns) {
        const from = m.root.parent!.localToWorld(new THREE.Vector3(...g.at)), vel = new THREE.Vector3(420, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3);
        casings.eject(from, new THREE.Vector3(-3, 0, 0), X, Y, Z);
        tracers.list.push({ pos: from, prev: from.clone(), vel, life: 1, damage: g.damage, by: { arcade: null, side: 'rep' } as unknown as Plane, tracer: Math.random() < 0.5, ground: Infinity });
      }
    });
  }
}
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000), t = now / 1000;
  last = now;
  const night = at('night').checked, eye = new THREE.Vector3();
  for (const m of models) m.animate({
    dt, throttle: engine ? 0.7 : 0, pitch: Math.sin(t), roll: Math.sin(t * 0.8), yaw: Math.sin(t * 1.3), load: Number(at('load').value), shake: Number(at('shake').value), boost: engine && at('boost').checked,
    look: at('look').checked ? m.root.parent!.worldToLocal(eye.copy(camera.position)).sub(m.eye) : null,
  });
  fire(dt);
  casings.step(dt, 4);
  tracers.step(dt);
  tracers.draw(camera);
  effects.update(dt, camera);
  airUniforms.uAirTime.value = t % 1000;
  airUniforms.uRainOn.value = Number(at('rain').value);
  airUniforms.uDusk.value = output.glow.dusk = night ? 1 : 0;
  scene.background = night ? dark : day;
  if (night !== wasNight) scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m?.envMap) m.envMapIntensity = (m.userData.shine ??= m.envMapIntensity) * (night ? 0.07 : 1);
  });
  wasNight = night;
  ambient.intensity = night ? 0.12 : 0.6;
  sun.intensity = Math.PI * (night ? 0.06 : 0.9);
  document.body.classList.toggle('night', night);
  output.glowing = at('glow').checked;
  controls.keep();
  output.render(scene, camera);
});

/** Shoots at a model from the front, rear, side and top with the game's own bullet holes. */
function shoot(root: THREE.Object3D, perSide = 6): number {
  const plane = { holder: root.parent!, vel: new THREE.Vector3(), model: { root }, spec: SPECS[shown[0]] } as unknown as Plane;
  const damage = { holes: [] as Damage['holes'] };
  root.parent!.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root), ray = new THREE.Raycaster(), r = () => Math.random() - 0.5;
  for (const v of ['front', 'rear', 'side', 'top']) {
    const wanted = damage.holes.length + perSide;
    for (let i = 0; i < 1500 && damage.holes.length < wanted; i++) {
      const dir = new THREE.Vector3(...from[v]).normalize().negate().add(new THREE.Vector3(r(), r(), r()).multiplyScalar(0.4)).normalize();
      const aim = new THREE.Vector3(r(), r(), r()).multiply(box.getSize(new THREE.Vector3())).add(box.getCenter(new THREE.Vector3()));
      ray.set(aim.addScaledVector(dir, -Math.max(60, SPECS[shown[0]].length * 1.2)), dir);
      const hit = ray.intersectObject(root, true)[0];
      if (hit) bulletHole(plane, damage as unknown as Damage, hit.point, dir.multiplyScalar(700), (i % 3 ? 0.22 : 0.34) * (SPECS[shown[0]].hull ? 2.5 : 1));
    }
  }
  return damage.holes.length;
}
const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 2 });
const edges = new THREE.MeshBasicMaterial({ color: 0x10233f, wireframe: true });
/** Draws only the edges, without the ones behind the surface. Returns the number of triangles. */
function wireframe(root: THREE.Object3D): number {
  const meshes: THREE.Mesh[] = [];
  let triangles = 0;
  root.traverse((o) => o instanceof THREE.Mesh && meshes.push(o));
  for (const m of meshes) {
    if (!m.visible) continue;
    const clear = (m.material as THREE.Material).transparent, g = m.geometry as THREE.BufferGeometry;
    if (g instanceof THREE.CircleGeometry || (clear && (m.material as THREE.MeshBasicMaterial).opacity < 0.2)) {
      m.visible = false; // the blur of the propeller
      continue;
    }
    triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
    const lines = new THREE.Mesh(g, edges);
    lines.renderOrder = 2;
    m.add(lines);
    // Glass hides nothing.
    m.material = clear ? edges : depthOnly;
  }
  return triangles;
}
if (params.has('holes')) for (const m of models) shoot(m.root);
if (params.has('wire')) for (const m of models) wireframe(m.root);
Object.assign(window, { hangar: { controls, models, THREE, renderer, scene, camera, from, shoot, wireframe } });
