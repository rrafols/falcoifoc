// The ships on show (hangar.html?ship=destroyer), afloat or in dry dock: drag to turn, scroll to zoom. From the address too:
// &dock=1&night=1&paint=1&wear=0.3&view=side&zoom=2&turn=0&aim=0.5&raise=0.3&look=x,y,z.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { NOISE } from '../planes/coat';
import { farther, orbit } from '../orbit';
import { SceneOutput } from '../output';
import { shipUniforms } from './coat';
import { SHIPS } from './models';
import { Ship } from './ship';

const params = new URLSearchParams(location.search), model = SHIPS.find((s) => s.id === params.get('ship')) ?? SHIPS[0];
const at = (id: string) => document.getElementById(`t-${id}`) as HTMLInputElement, el = (id: string) => document.getElementById(id)!;
el('list').innerHTML = SHIPS.map((s) => `<a href="?ship=${s.id}" class="${s === model ? 'on' : ''}">${s.name}</a>`).join('');

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(), day = new THREE.Color('#b3c0c6'), dark = new THREE.Color('#0b1019'), long = model.lines.bow - model.lines.stern, high = Math.max(...(model.smoke.length ? model.smoke.map((s) => s[2]) : [6]));
scene.background = day.clone();
scene.fog = new THREE.Fog(day.clone(), long * 1.6, long * 6);
const room = new RoomEnvironment();
room.rotation.x = Math.PI / 2; // up is z here
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(room, 0.04).texture;
const ambient = new THREE.HemisphereLight(0xdfe8f0, 0x54606a, 0.9), sun = new THREE.DirectionalLight(0xfff0d8, 3.1);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -long * 0.56, right: long * 0.56, top: long * 0.35, bottom: -long * 0.35, near: 1, far: long * 3 });
sun.shadow.normalBias = 0.05;
sun.position.set(long * 0.42, -long * 0.8, long * 0.9);
scene.add(ambient, sun);

const ship = new Ship(model.id, 0), wash = { uTime: { value: 0 }, uNight: { value: 0 } };
ship.near.castShadow = ship.near.receiveShadow = true;
scene.add(ship);
// Always the near version, however far the camera goes.
ship.traverse((o) => { if (o instanceof THREE.LOD) { o.autoUpdate = false; o.levels[1].object.visible = false; } });

// ---------- Water, and a dry dock ----------
const water = new THREE.Mesh(new THREE.PlaneGeometry(long * 16, long * 16), new THREE.MeshStandardMaterial({ color: 0x1d4655, roughness: 0.16, metalness: 0, envMapIntensity: 0.9, transparent: true, opacity: 0.93 }));
water.material.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, wash);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vSea;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea = position.xy;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vSea; uniform float uTime;\nuniform highp mat3 normalMatrix;\n${NOISE}
    float swell(vec2 p) { return coatNoise(vec3(p * 0.16 + uTime * 0.12, uTime * 0.16)) * 0.9 + coatNoise(vec3(p * 0.55 - uTime * 0.2, uTime * 0.3 + 9.0)) * 0.34 + coatNoise(vec3(p * 1.9 + uTime * 0.3, uTime * 0.6)) * 0.09; }`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { float e = 0.12, h = swell(vSea), far = smoothstep(1.2, 0.1, length(fwidth(vSea)));
        vec3 n = normalize(vec3(-(swell(vSea + vec2(e, 0.0)) - h) / e * 0.42 * far, -(swell(vSea + vec2(0.0, e)) - h) / e * 0.42 * far, 1.0));
        normal = normalize(normalMatrix * n); }`);
};
water.receiveShadow = true;
scene.add(water);
const dock = new THREE.Group(), floor = -model.lines.draught - 1.25;
{
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = c.height = 512;
  g.fillStyle = '#8b887e';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9000; i++) { const v = 90 + Math.random() * 90; g.fillStyle = `rgba(${v},${v * 0.97},${v * 0.9},0.22)`; g.fillRect(Math.random() * 512, Math.random() * 512, 2 + Math.random() * 5, 2 + Math.random() * 4); }
  for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(50,44,36,${0.03 + Math.random() * 0.07})`; g.beginPath(); g.ellipse(Math.random() * 512, Math.random() * 512, 10 + Math.random() * 60, 8 + Math.random() * 30, Math.random() * 3, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(40,38,34,0.6)';
  g.strokeRect(0, 0, 512, 512);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 16;
  map.repeat.setScalar(long / 6);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(long * 6, long * 6), new THREE.MeshStandardMaterial({ map, roughness: 0.95, envMapIntensity: 0.5 }));
  ground.position.z = floor;
  // Keel blocks.
  const n = Math.floor((long * 0.78) / 2.2), blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 2.2, 1.25), new THREE.MeshStandardMaterial({ color: '#6d5034', roughness: 0.95 }), n), m = new THREE.Matrix4();
  for (let i = 0; i < n; i++) blocks.setMatrixAt(i, m.makeTranslation((i - (n - 1) / 2) * 2.2, 0, floor + 0.61));
  for (const o of [ground, blocks]) { o.receiveShadow = true; dock.add(o); }
  blocks.castShadow = true;
  scene.add(dock);
}

// ---------- Smoke ----------
const soft = document.createElement('canvas'), sg = soft.getContext('2d')!;
soft.width = soft.height = 128;
for (let i = 0; i < 26; i++) { const a = i * 2.4, d = 4 + (i % 7) * 4.5, px = 64 + Math.cos(a) * d, py = 64 + Math.sin(a) * d, g = sg.createRadialGradient(px, py, 0, px, py, 30); g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(1, 'rgba(255,255,255,0)'); sg.fillStyle = g; sg.fillRect(0, 0, 128, 128); }
const cloud = new THREE.CanvasTexture(soft), puffs = model.smoke.flatMap((from) => Array.from({ length: 34 }, (_, i) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloud, transparent: true, depthWrite: false, rotation: Math.random() * 6 })); scene.add(s); return { s, from, age: (i / 34) * 9, off: Math.random() - 0.5 }; }));
function smoke(dt: number, night: boolean, on: boolean): void {
  for (const p of puffs) {
    p.age = (p.age + dt) % 9;
    const k = p.age / 9, r = 0.6 + (long / 100) * 0.4;
    p.s.visible = on;
    p.s.position.set(p.from[0] - (p.age * 2.4 + p.age ** 2 * 0.16) * r, p.from[1] + p.off * k * 4 * r + k * k * 5 * r, p.from[2] + 0.4 + (1 - Math.exp(-p.age * 0.7)) * 5.5 * r);
    p.s.scale.setScalar((1.4 + 8 * k ** 0.8) * r * (model.id === 'barge' ? 0.2 : 1));
    const v = (0.13 + 0.3 * k) * (night ? 0.14 : 1);
    p.s.material.color.setRGB(v, v, v);
    p.s.material.opacity = Math.min(1, p.age * 5) * (1 - k) ** 1.6 * 0.7;
  }
}

// ---------- Panel ----------
const docked = () => at('dock').checked, camera = new THREE.PerspectiveCamera(30, 1, 0.2, long * 14), output = new SceneOutput(renderer);
const controls = orbit(camera, renderer.domElement, { floor: () => (docked() ? floor + 0.4 : 0.5), x: [model.lines.stern, model.lines.bow], y: long * 0.09, z: [-model.lines.draught, high] });
controls.minDistance = Math.max(5, long * 0.06);
controls.maxDistance = long * 4;
controls.autoRotateSpeed = -0.55;
const views: Record<string, [number, number, number]> = { front: [1.25, 1.05, 0.36], side: [0, 2, 0.12], rear: [-1.3, 1, 0.45], top: [0.02, 0.5, 2], bow: [1.7, 0.4, 0.15], over: [0.8, 0.8, 0.9] };
controls.target.set(0, 0, high * 0.3);
camera.position.set(...(views[params.get('view') ?? 'front'] ?? views.front)).multiplyScalar((farther() * long * 0.98) / Number(params.get('zoom') ?? 1)).add(controls.target);
if (params.has('look')) { const to = new THREE.Vector3(...(params.get('look')!.split(',').map(Number) as [number, number, number])); camera.position.add(to).sub(controls.target); controls.target.copy(to); }
el('about').children[0].textContent = `${model.name}, ${model.year}`;
el('about').children[1].textContent = model.about;
el('about').children[2].textContent = `${Math.round(ship.triangles).toLocaleString('en')} triangles`;
el('paints').replaceChildren(...model.paints.map((p, k) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.title = p.name;
  b.setAttribute('aria-label', p.name);
  b.style.background = `linear-gradient(0deg, ${p.hull} 50%, ${p.upper} 50%)`;
  b.classList.toggle('on', !k);
  b.onclick = () => { ship.paint(k); [...el('paints').children].forEach((c) => c.classList.toggle('on', c === b)); };
  return b;
}));
if (params.has('paint')) (el('paints').children[Number(params.get('paint'))] as HTMLButtonElement | undefined)?.click();
for (const id of ['wear', 'rain', 'aim', 'raise']) if (params.has(id)) at(id).value = params.get(id)!;
for (const id of ['night', 'turn', 'smoke', 'dock']) if (params.has(id)) at(id).checked = params.get(id) !== '0';
el('guns').hidden = !ship.mounts.length;
const resize = () => {
  renderer.setSize(innerWidth, innerHeight);
  output.resize();
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
addEventListener('resize', resize);
resize();

let last = performance.now(), resting = 0;
controls.addEventListener('start', () => (resting = Infinity));
controls.addEventListener('end', () => (resting = 5));
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000), night = at('night').checked, dry = docked(), t = now / 1000;
  last = now;
  resting -= dt;
  water.visible = !dry;
  dock.visible = dry;
  wash.uTime.value = t % 3600;
  // She moves a little on the water, a small one more.
  const roll = dry ? 0 : THREE.MathUtils.clamp(0.7 / long, 0.004, 0.03);
  ship.rotation.set(Math.sin(t * 0.62) * roll, Math.sin(t * 0.47 + 1) * roll * 0.35, 0);
  ship.position.z = dry ? 0 : Math.sin(t * 0.55) * 0.08;
  ship.mounts.forEach((_, i) => ship.point(i, Number(at('aim').value), Number(at('raise').value)));
  smoke(dt, night, at('smoke').checked && !dry);
  shipUniforms.uAge.value = Number(at('wear').value);
  shipUniforms.uWet.value = Number(at('rain').value);
  shipUniforms.uLamps.value = night ? 1 : 0;
  (scene.background as THREE.Color).copy(night ? dark : day);
  (scene.fog as THREE.Fog).color.copy(night ? dark : day);
  scene.environmentIntensity = night ? 0.05 : 0.45;
  ambient.intensity = night ? 0.16 : 0.9;
  sun.intensity = night ? 0.22 : 3.1;
  controls.autoRotate = at('turn').checked && resting <= 0 && !params.has('view');
  output.glow.dusk = night ? 1 : 0;
  output.glowing = night;
  controls.keep();
  output.render(scene, camera);
});
Object.assign(window, { ships: { ship, scene, camera, controls, renderer, THREE } });
