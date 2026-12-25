// Model viewer for checking aircraft: hangar.html?plane=i16 (or all of them), &holes=1 for bullet holes,
// &wire=1 for the wireframe, drag to turn, scroll to zoom.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { bulletHole, type Damage } from './damage';
import type { Plane } from './plane';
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
document.getElementById('label')!.innerHTML =
  ['<a href="?">All</a>', ...ids.map((id) => `<a href="?plane=${id}">${SPECS[id].name}</a>`)].join('') + '<a href="./">← Back to the battles</a>';

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
if (!params.has('plain')) useCompression(renderer);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#c3d3e2');
setReflections(skyReflections(renderer));
scene.add(new THREE.HemisphereLight(0xdfe9f3, 0x8a8170, 0.6));
const paint = (params.get('paint') ?? 'blue') as Paint;
const sun = new THREE.DirectionalLight(0xfff4e0, Math.PI * 0.9);
sun.position.set(4, 6, 8);
scene.add(sun);
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 1500);
camera.up.set(0, 0, 1);
const view = params.get('view') ?? 'front';
const from: Record<string, [number, number, number]> = { front: [1.1, 0.85, 0.55], top: [0.01, 0, 1.6], side: [0, 1.6, 0.05], rear: [-1.1, 0.8, 0.5], below: [0.7, 0.5, -1.2] };
const places: Record<PlaneId, [number, number]> = { i15: [14, 12], i16: [14, 0], cr32: [14, -12], bf109: [4, 9], ju52: [-14, 14], he111: [-14, -15], spitfire: [4, -4], fw190: [4, -18], me262: [4, 22], b17: [-38, 0], ju87: [14, 24], mosquito: [4, -32], me163: [14, -24], p51: [24, -10], p38: [24, 8], bf109g: [24, -22], yak3: [34, 14], zero: [34, 0], do335: [34, -16], sm79: [-14, 45], sm81: [-14, 72], sb2: [-14, 98], me323: [-75, 0], zeppelin: [-140, 110], hydra: [-140, 170], titan: [-75, -60], f4u: [24, 26], ho229: [34, 32], hurricane: [46, -14], p47: [46, 2], bf110: [46, 20], he162: [46, -28] };
const models = await Promise.all(shown.map(async (id) => {
  const m = (await loadModel(id, paint))();
  const holder = new THREE.Group();
  if (shown.length > 1) holder.position.set(...places[id], 0);
  holder.add(m.root);
  scene.add(holder);
  return m;
}));
const size = shown.length > 1 ? 42 : (Math.max(SPECS[shown[0]].span, SPECS[shown[0]].length) * 1.25) / Number(params.get('zoom') ?? 1);
camera.position.set(...(from[view] ?? from.front)).multiplyScalar(size);
const controls = new OrbitControls(camera, renderer.domElement);
const resize = () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
addEventListener('resize', resize);
resize();
let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000), t = now / 1000;
  last = now;
  for (const m of models) m.animate({ dt, throttle: 0.7, pitch: Math.sin(t), roll: Math.sin(t * 0.8), yaw: Math.sin(t * 1.3) });
  controls.update();
  renderer.render(scene, camera);
});

/** Shoots at a model from the front, rear, side and top with the game's own bullet holes. */
function shoot(root: THREE.Object3D, perSide = 6): number {
  const plane = { holder: root.parent!, vel: new THREE.Vector3(), model: { root }, spec: SPECS[shown[0]] } as unknown as Plane;
  const damage = { holes: [] as { remove(): void }[] };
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
