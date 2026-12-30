// The trains on show (hangar.html?train=coast): drag to turn, scroll to zoom. From the address too:
// &look=0..n (which vehicle), &speed=40&night=1&paint=1&dirt=0.3&view=side&zoom=2&turn=0.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { lightUp, railUniforms, roadUniforms, setCarSky } from '../cars/stuffs';
import { farther, orbit } from '../orbit';
import { SceneOutput } from '../output';
import { buildVehicle } from './build';
import { GAUGE, TRAINS, VEHICLES } from './models';

const params = new URLSearchParams(location.search), train = TRAINS.find((t) => t.id === params.get('train')) ?? TRAINS[0];
const at = (id: string) => document.getElementById(`t-${id}`) as HTMLInputElement, el = (id: string) => document.getElementById(id)!;
el('list').innerHTML = TRAINS.map((t) => `<a href="?train=${t.id}" class="${t === train ? 'on' : ''}">${t.name}</a>`).join('');

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(), day = new THREE.Color('#a9b7bd'), dark = new THREE.Color('#0d121c');
scene.background = day.clone();
scene.fog = new THREE.Fog(day.clone(), 60, 170);
const room = new RoomEnvironment(), pmrem = new THREE.PMREMGenerator(renderer);
room.rotation.x = Math.PI / 2; // up is z here
setCarSky(pmrem.fromScene(room, 0.02).texture);
const ambient = new THREE.HemisphereLight(0xdfe8f0, 0x6a5d48, 1.1), sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 12, bottom: -12, near: 1, far: 70 });
sun.shadow.normalBias = 0.03;
scene.add(ambient, sun, sun.target);

// ---------- Track ----------
const speckled = (base: string, stones: string[], size: number, n: number, tile: number) => {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = c.height = 512;
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < n; i++) { g.fillStyle = stones[Math.floor(Math.random() * stones.length)]; const x = Math.random() * 512, y = Math.random() * 512, r = size * (0.5 + Math.random()); for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) { g.beginPath(); g.ellipse(x + dx, y + dy, r, r * 0.7, i, 0, 7); g.fill(); } }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 16;
  t.repeat.setScalar(1 / tile);
  return t;
};
railUniforms.uRail.value = 1;
const LONG = 340, TILE = 3, SLEEPERS = 0.62;
const stones = speckled('#4f4a43', ['#6f695f', '#827b70', '#5d574e', '#3b3732', '#948d80'], 7, 5200, TILE), grass = speckled('#6f6a43', ['#767146', '#69643e', '#7b754a', '#646340', '#7f774d'], 2.2, 26000, TILE * 2);
const lay = (points: [number, number][], map: THREE.Texture) => {
  // A section across the track, y and z, all along it; the picture is in metres.
  const p: number[] = [], uv: number[] = [], idx: number[] = [];
  let m = 0;
  points.forEach(([y, z], i) => {
    if (i) m += Math.hypot(y - points[i - 1][0], z - points[i - 1][1]);
    p.push(-LONG / 2, y, z, LONG / 2, y, z);
    uv.push(0, m, LONG, m);
    if (i) idx.push(2 * i - 2, 2 * i, 2 * i - 1, 2 * i - 1, 2 * i, 2 * i + 1);
  });
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)).setIndex(idx);
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: 1, side: THREE.DoubleSide }));
  mesh.receiveShadow = true;
  scene.add(mesh);
};
lay([[-3.3, -0.75], [-1.75, -0.2], [1.75, -0.2], [3.3, -0.75]], stones);
lay([[-120, -0.8], [-3, -0.72]], grass);
lay([[3, -0.72], [120, -0.8]], grass);
const rail = new THREE.MeshStandardMaterial({ color: '#6a5648', roughness: 0.6, metalness: 0.5 }), shiny = new THREE.MeshStandardMaterial({ color: '#c4c8cb', roughness: 0.22, metalness: 0.9 });
const bar = (y: number, z: number, wide: number, high: number, m: THREE.Material) => { const mesh = new THREE.Mesh(new THREE.BoxGeometry(LONG, wide, high), m); mesh.position.set(0, y, z); mesh.receiveShadow = mesh.castShadow = true; scene.add(mesh); };
const wide = VEHICLES.find((v) => v.id === train.cars[0][0])!.axles[0].gauge ?? GAUGE;
for (const s of [1, -1]) { bar(s * wide, -0.02, 0.066, 0.035, shiny); bar(s * wide, -0.075, 0.018, 0.09, rail); bar(s * wide, -0.13, 0.13, 0.025, rail); }
// The rack in the middle.
if (wide !== GAUGE) bar(0, -0.02, 0.09, 0.12, rail);
const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.24, 1.5 * wide * 2, 0.16), new THREE.MeshStandardMaterial({ color: '#3a2d22', roughness: 0.95 }), Math.floor(LONG / SLEEPERS)), m4 = new THREE.Matrix4();
for (let i = 0; i < sleepers.count; i++) {
  sleepers.setMatrixAt(i, m4.makeTranslation((i - sleepers.count / 2) * SLEEPERS, 0, -0.215));
  sleepers.setColorAt(i, new THREE.Color().setScalar(0.8 + 0.4 * Math.abs(Math.sin(i * 12.9))));
}
sleepers.receiveShadow = true;
scene.add(sleepers);

// ---------- Train ----------
let x = 0, triangles = 0;
const inside: THREE.PointLight[] = [];
const cars = train.cars.map(([id, paint], i) => {
  const v = VEHICLES.find((o) => o.id === id)!, r = buildVehicle(v, paint, i === train.cars.length - 1);
  r.root.position.x = x - v.long / 2;
  x -= v.long;
  triangles += r.triangles;
  scene.add(r.root);
  // By night there is light inside the coaches.
  if (id === 'coach' || id === 'small') for (const dx of [-4, 4]) { const l = new THREE.PointLight(0xffc37a, 0, 9, 1.2); l.position.set(id === 'small' ? dx * 0.7 : dx, 0, id === 'small' ? 2.6 : 3.2); r.root.add(l); inside.push(l); }
  return { v, r, paint };
});
const head = new THREE.SpotLight(0xffd596, 0, 60, 0.5, 0.9, 1);
head.position.set(0.1, 0, 2);
head.target.position.set(20, 0, 0);
scene.add(head, head.target);

// ---------- Smoke ----------
const soft = document.createElement('canvas'), sg = soft.getContext('2d')!;
soft.width = soft.height = 128;
for (let i = 0; i < 26; i++) { const a = i * 2.4, d = 4 + (i % 7) * 4.5, px = 64 + Math.cos(a) * d, py = 64 + Math.sin(a) * d, g = sg.createRadialGradient(px, py, 0, px, py, 30); g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(1, 'rgba(255,255,255,0)'); sg.fillStyle = g; sg.fillRect(0, 0, 128, 128); }
const cloud = new THREE.CanvasTexture(soft), puffs = Array.from({ length: 90 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: cloud, transparent: true, depthWrite: false, rotation: Math.random() * 6 })); s.visible = false; scene.add(s); return { s, age: 9, life: 1, vx: 0, vy: 0, vz: 0 }; });
let next = 0, wait = 0;
const chimney = cars[0].v.smoke;
function smoke(dt: number, speed: number, night: boolean): void {
  wait -= dt;
  if (chimney && wait <= 0 && at('smoke').checked) {
    // Four beats for each turn of the driving wheels; standing, only a little.
    wait = speed > 0.3 ? Math.max(0.045, (Math.PI * 1.6) / speed / 4) : 0.4;
    const p = puffs[next++ % puffs.length];
    p.age = 0;
    p.life = speed > 0.3 ? 2.6 + Math.random() * 1.4 : 3;
    p.vx = (Math.random() - 0.5) * 0.5; p.vy = (Math.random() - 0.5) * 0.6 + 0.2; p.vz = (speed > 0.3 ? 4.4 : 1.2) + Math.random();
    p.s.position.set(cars[0].r.root.position.x + chimney[0], chimney[1], chimney[2] + 0.1);
    p.s.visible = true;
  }
  for (const p of puffs) {
    p.age += dt;
    if (p.age > p.life) { p.s.visible = false; continue; }
    const k = p.age / p.life, slow = Math.exp(-p.age * 1.5);
    p.s.position.x += (p.vx - speed * Math.min(1, p.age * 3)) * dt;
    p.s.position.y += (p.vy + 0.5 * k) * dt;
    p.s.position.z += (p.vz * slow + 0.5) * dt;
    p.s.scale.setScalar(0.75 + 4.2 * k ** 0.7);
    const v = (0.16 + 0.42 * k) * (night ? 0.12 : 1);
    p.s.material.color.setRGB(v, v, v);
    p.s.material.opacity = Math.min(1, p.age * 12) * (1 - k) ** 1.3 * (speed > 0.3 ? 0.95 : 0.4);
  }
}

// ---------- Panel ----------
/** How low the camera may go: over the stones, and over the train where it stands, gently up and down at its sides. */
const above = (cx: number, cy: number) => 0.15 + 4.8 * (1 - THREE.MathUtils.smoothstep(Math.abs(cy), 1.9, 4.5)) * (1 - THREE.MathUtils.smoothstep(Math.max(cx, x - cx), 0.6, 4));
let looked = Math.min(cars.length - 1, Number(params.get('look') ?? 0));
const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 400), output = new SceneOutput(renderer), controls = orbit(camera, renderer.domElement, { floor: above, x: [x, 0], y: 3, z: [0.4, 4] });
controls.minDistance = 3.5;
controls.maxDistance = 75;
controls.autoRotateSpeed = -0.8;
const views: Record<string, [number, number, number]> = { front: [1.2, 0.95, 0.33], side: [0, 1.75, 0.12], rear: [-1.2, 1.0, 0.4], top: [0.4, 0.6, 1.5], nose: [1.7, 0.25, 0.12] };
const paints = el('paints');
function look(i: number, move = true): void {
  looked = i;
  const { v, r } = cars[i], place = new THREE.Vector3(r.root.position.x, 0, 1.9);
  if (move) camera.position.add(place.clone().sub(controls.target));
  controls.target.copy(place);
  sun.target.position.copy(place);
  sun.position.set(place.x + 12, 17, 22);
  el('about').children[0].textContent = `${v.name}, ${v.year}`;
  el('about').children[1].textContent = v.about;
  el('about').children[2].textContent = `${Math.round(r.triangles).toLocaleString('en')} triangles · the whole train ${Math.round(triangles).toLocaleString('en')}`;
  [...el('looks').children].forEach((b, k) => b.classList.toggle('on', k === i));
  paints.replaceChildren(...v.paints.map((p, k) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.title = p.name;
    b.setAttribute('aria-label', p.name);
    b.style.background = `linear-gradient(135deg, ${p.paint} 50%, ${p.second ?? p.paint} 50%)`;
    b.classList.toggle('on', cars[i].paint === k);
    b.onclick = () => {
      // Engine and tender go together, and so do all the coaches.
      const pair = ['engine', 'tender'].includes(v.id) ? ['engine', 'tender'] : v.id === 'coach' ? ['coach'] : ['electric', 'small'].includes(v.id) ? ['electric', 'small'] : null;
      cars.forEach((c, n) => { if (pair ? pair.includes(c.v.id) : n === i) c.r.paint((c.paint = k)); });
      look(i, false);
    };
    return b;
  }));
}
cars.forEach(({ v }, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = { engine: 'Engine', tender: 'Tender', coach: 'Coach', van: 'Covered', open: 'Open', electric: 'Engine', small: 'Coach' }[v.id] ?? v.id;
  b.onclick = () => look(i);
  el('looks').append(b);
});
look(looked, false);
if (params.has('paint')) (paints.children[Number(params.get('paint'))] as HTMLButtonElement | undefined)?.click();
camera.position.set(...(views[params.get('view') ?? 'front'] ?? views.front)).multiplyScalar((farther() * cars[looked].v.long) / Number(params.get('zoom') ?? 1)).add(controls.target);
for (const id of ['speed', 'dirt', 'wear', 'rain']) if (params.has(id)) at(id).value = params.get(id)!;
for (const id of ['night', 'turn', 'smoke']) if (params.has(id)) at(id).checked = params.get(id) !== '0';
const resize = () => {
  renderer.setSize(innerWidth, innerHeight);
  output.resize();
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
addEventListener('resize', resize);
resize();

let last = performance.now(), metres = Number(params.get('at') ?? 0), resting = 0, wasNight: boolean | null = null;
controls.addEventListener('start', () => (resting = Infinity));
controls.addEventListener('end', () => (resting = 5));
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000), night = at('night').checked, speed = Number(at('speed').value) / 3.6;
  last = now;
  resting -= dt;
  metres += speed * dt;
  for (const { r } of cars) r.roll(metres);
  // The ground goes by, not the train.
  sleepers.position.x = -(metres % SLEEPERS);
  stones.offset.x = (metres / TILE) % 1;
  grass.offset.x = (metres / (TILE * 2)) % 1;
  cars.forEach(({ r }, i) => { r.root.rotation.x = Math.sin(metres * 0.35 + i * 1.7) * 0.0025 * Math.min(1, speed / 8); });
  smoke(dt, speed, night);
  controls.autoRotate = at('turn').checked && resting <= 0 && !params.has('view');
  roadUniforms.uAirTime.value = (now / 1000) % 1000;
  roadUniforms.uRainOn.value = Number(at('rain').value);
  roadUniforms.uDirt.value = Number(at('dirt').value);
  roadUniforms.uWear.value = Number(at('wear').value);
  if (night !== wasNight) {
    wasNight = night;
    lightUp(night);
    (scene.background as THREE.Color).copy(night ? dark : day);
    (scene.fog as THREE.Fog).color.copy(night ? dark : day);
    ambient.intensity = night ? 0.18 : 1.1;
    sun.intensity = night ? 0.25 : 2.6;
    head.intensity = night ? 30 : 0;
    for (const l of inside) l.intensity = night ? 7 : 0;
    scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.envMap) m.envMapIntensity = (m.userData.shine ??= m.envMapIntensity) * (night ? 0.1 : 0.7); });
  }
  output.glow.dusk = night ? 1 : 0;
  output.glowing = night;
  controls.keep();
  output.render(scene, camera);
});
Object.assign(window, { trains: { cars, scene, camera, controls, renderer, look, THREE } });
