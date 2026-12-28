// The garage: every car on show, one at a time (cars.html?car=taxi). Drag to turn, scroll to zoom. The panel sets paint, speed, dust, rain
// and night; from the address too: &paint=1&speed=30&steer=0.5&dirt=1&wear=0.7&rain=1&night=1&lamps=1&turn=0&view=side&zoom=2&wire=1.
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { SceneOutput } from '../output';
import { buildCar } from './car';
import { CARS } from './models';
import { lightUp, roadUniforms, setCarSky } from './stuffs';

const params = new URLSearchParams(location.search), model = CARS.find((c) => c.id === params.get('car')) ?? CARS[0];
const at = (id: string) => document.getElementById(`t-${id}`) as HTMLInputElement;
document.getElementById('list')!.innerHTML = CARS.map((c) => `<a href="?car=${c.id}" class="${c === model ? 'on' : ''}">${c.name.replace(/ (T56|11)$/, ' $1')}<small>${c.year}</small></a>`).join('') + '<a href="hangar.html">Aircraft hangar</a><a href="./">← Back to the battles</a>';
const about = document.getElementById('about')!;
about.children[0].textContent = `${model.name}, ${model.year}`;
about.children[1].textContent = model.about;

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene(), day = new THREE.Color('#4b453e'), dark = new THREE.Color('#10141d');
scene.background = day.clone();
const room = new RoomEnvironment(), pmrem = new THREE.PMREMGenerator(renderer);
room.rotation.x = Math.PI / 2; // up is z here
const sky = pmrem.fromScene(room, 0.02).texture;
setCarSky(sky);
const ambient = new THREE.HemisphereLight(0xf2efe8, 0x5a5046, 0.35), sun = new THREE.DirectionalLight(0xfff1dc, 2.1);
sun.position.set(5, 6, 9);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 1, far: 30 });
sun.shadow.normalBias = 0.012;
sun.shadow.radius = 4;
scene.add(ambient, sun);

// A workshop floor of worn cement tiles.
const paintFloor = () => {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = c.height = 1024;
  g.fillStyle = '#554e45';
  g.fillRect(0, 0, 1024, 1024);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const v = 98 + Math.random() * 18; g.fillStyle = `rgb(${v + 6},${v},${v - 11})`; g.fillRect(x * 128 + 2, y * 128 + 2, 124, 124); }
  for (let i = 0; i < 9000; i++) { const v = Math.random() < 0.5 ? 40 : 190; g.fillStyle = `rgba(${v},${v},${v},${Math.random() * 0.12})`; g.fillRect(Math.random() * 1024, Math.random() * 1024, 1 + Math.random() * 3, 1 + Math.random() * 3); }
  for (let i = 0; i < 26; i++) { const x = Math.random() * 1024, y = Math.random() * 1024, r = 12 + Math.random() * 60, s = g.createRadialGradient(x, y, 0, x, y, r); s.addColorStop(0, `rgba(24,20,16,${0.12 + Math.random() * 0.25})`); s.addColorStop(1, 'rgba(24,20,16,0)'); g.fillStyle = s; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(12, 12);
  t.anisotropy = 16;
  return t;
};
const road = paintFloor(), ground = new THREE.MeshStandardMaterial({ map: road, roughness: 0.7, envMap: sky, envMapIntensity: 0.35 });
road.matrixAutoUpdate = false; // laid by drive()
/** The floor is blurred along the way it has gone during the frame, or its tiles would seem to run backwards. */
const smear = { uFrom: { value: new THREE.Matrix3() } };
ground.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, smear);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform mat3 uFrom;\nvarying vec2 vFrom;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvFrom = (uFrom * vec3(uv, 1.0)).xy;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFrom;').replace('#include <map_fragment>', /* glsl */ `
    vec3 tiles = vec3(0.0);
    vec2 gx = dFdx(vMapUv), gy = dFdy(vMapUv);
    for (int i = 0; i < 16; i++) tiles += textureGrad(map, mix(vMapUv, vFrom, (float(i) + 0.5) / 16.0), gx, gy).rgb;
    diffuseColor.rgb *= tiles / 16.0;`);
};
const floor = new THREE.Mesh(new THREE.CircleGeometry(24, 64), ground);
floor.receiveShadow = true;
scene.add(floor);
scene.fog = new THREE.Fog(day.clone(), 9, 22);

const car = buildCar(model), holder = new THREE.Group();
holder.add(car.root);
car.root.position.x = -new THREE.Box3().setFromObject(car.root).getCenter(new THREE.Vector3()).x;
scene.add(holder);
about.children[2].textContent = `${Math.round(car.triangles).toLocaleString('en')} triangles`;
if (params.has('wire')) car.root.traverse((o) => { if (o instanceof THREE.Mesh) (o.material as THREE.MeshStandardMaterial).wireframe = true; });
// Light of its own lamps: on the floor, and a beam to be seen in the dust of the air.
const shift = car.root.position.x, haze = { uStrong: { value: 0 } };
const beam = new THREE.ShaderMaterial({
  uniforms: haze, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: 'varying float vFar; varying vec3 vN, vAt;\nvoid main() { vFar = position.x / 5.0; vN = normalize(normalMatrix * normal); vec4 p = modelViewMatrix * vec4(position, 1.0); vAt = p.xyz; gl_Position = projectionMatrix * p; }',
  fragmentShader: 'uniform float uStrong; varying float vFar; varying vec3 vN, vAt;\nvoid main() { float edge = abs(dot(normalize(vN), normalize(vAt))); gl_FragColor = vec4(vec3(1.0, 0.84, 0.6), uStrong * pow(1.0 - vFar, 2.2) * edge * edge * smoothstep(0.0, 0.03, vFar)); }',
});
const cone = new THREE.CylinderGeometry(1.15, 0.07, 5, 40, 24, true).rotateZ(-Math.PI / 2).translate(2.5, 0, 0);
const main = car.ahead.length > 2 ? car.ahead.slice(0, 2) : car.ahead;
const beams = main.map(([x, y, z]) => {
  const l = new THREE.SpotLight(0xffd596, 0, 30, 0.62, 0.9, 1), c = new THREE.Mesh(cone, beam);
  l.position.set(x + shift + 0.05, y, z);
  l.target.position.set(x + shift + 4, y * 1.15, z * 0.15);
  c.position.copy(l.position);
  c.rotation.y = 0.12;
  c.renderOrder = 5;
  holder.add(l, l.target, c);
  return l;
});
const rears = car.behind.slice(0, 2).map(([x, y, z]) => {
  const l = new THREE.PointLight(0xff2a12, 0, 4, 1.6);
  l.position.set(x + shift - 0.12, y, z);
  holder.add(l);
  return l;
});

const paints = document.getElementById('paints')!;
const choose = (i: number) => {
  car.paint(model.paints[i]);
  [...paints.children].forEach((b, k) => b.classList.toggle('on', k === i));
};
model.paints.forEach((p, i) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.title = p.name;
  b.setAttribute('aria-label', p.name);
  b.style.background = `linear-gradient(135deg, ${p.paint} 50%, ${p.second ?? p.guard ?? p.paint} 50%)`;
  b.onclick = () => choose(i);
  paints.append(b);
});
choose(Math.min(model.paints.length - 1, Number(params.get('paint') ?? 0)));
for (const id of ['speed', 'steer', 'dirt', 'wear', 'rain']) if (params.has(id)) at(id).value = params.get(id)!;
for (const id of ['night', 'lamps', 'turn']) if (params.has(id)) at(id).checked = params.get(id) !== '0';
if (at('night').checked && !params.has('lamps')) at('lamps').checked = true;
at('night').onchange = () => (at('lamps').checked = at('night').checked);

const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 80), output = new SceneOutput(renderer);
camera.up.set(0, 0, 1);
const views: Record<string, [number, number, number]> = { front: [1.25, 1.15, 0.52], side: [0, 1.95, 0.22], rear: [-1.3, 1.1, 0.55], top: [0.5, 0.5, 1.7], nose: [1.75, 0.25, 0.25], inside: [0.2, 1.05, 0.62], below: [0.9, 0.9, -0.5] };
const view = params.get('view') ?? 'front', size = (Math.max(model.long, 3) * 0.8) / Number(params.get('zoom') ?? 1), middle = new THREE.Vector3(0, 0, model.high * 0.42);
camera.position.set(...(views[view] ?? views.front)).multiplyScalar(size).add(middle);
if (view === 'below') floor.visible = false;
const controls = new OrbitControls(camera, renderer.domElement);
controls.target.copy(middle);
controls.enableDamping = true;
controls.minDistance = 0.8;
controls.maxDistance = 16;
if (view !== 'below') controls.maxPolarAngle = Math.PI / 2 - 0.02;
const resize = () => {
  renderer.setSize(innerWidth, innerHeight);
  output.resize();
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
addEventListener('resize', resize);
resize();
controls.autoRotateSpeed = -1.5;
/** Where the car has got to on the floor, and which way it looks: it turns about its rear axle. */
const place = { x: 0, y: 0, way: 0 }, TILE = 4, WIDE = 48;
const lay = (m: THREE.Matrix3, x: number, y: number, way: number) => {
  // From the disc's own coordinates, 0..1, to metres round the rear axle, to the floor.
  const c = (Math.cos(way) * WIDE) / TILE, s = (Math.sin(way) * WIDE) / TILE, ox = -0.5 - (car.rear + shift) / WIDE, oy = -0.5;
  m.set(c, -s, x / TILE + c * ox - s * oy, s, c, y / TILE + s * ox + c * oy, 0, 0, 1);
};
function drive(step: number, shown: number): void {
  const bend = Math.tan(steer) / car.base;
  place.way = (place.way + step * bend) % (Math.PI * 2);
  place.x = (place.x + Math.cos(place.way) * step) % (TILE * 64);
  place.y = (place.y + Math.sin(place.way) * step) % (TILE * 64);
  lay(road.matrix, place.x, place.y, place.way);
  lay(smear.uFrom.value, place.x - Math.cos(place.way) * shown, place.y - Math.sin(place.way) * shown, place.way - shown * bend);
}
let last = performance.now(), pace = 1 / 60, metres = 0, steer = 0, lit: boolean | null = null, wasNight: boolean | null = null, resting = 0;
controls.addEventListener('start', () => (resting = Infinity));
controls.addEventListener('end', () => (resting = 4));
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000), night = at('night').checked, lamps = at('lamps').checked, speed = Number(at('speed').value) / 3.6;
  last = now;
  resting -= dt;
  // As long as the screen takes, on average: a late frame doesn't jerk.
  pace += (dt - pace) * 0.1;
  const step = speed * dt;
  metres += step;
  steer += (Number(at('steer').value) * -0.55 - steer) * (1 - Math.exp(-dt * 8));
  car.roll(metres, speed * pace, steer);
  drive(step, speed * pace);
  // The engine and the road shake it a little on its springs, and it leans out of the curve.
  car.root.position.z = speed ? Math.sin(now * 0.02) * 0.0015 + Math.sin(metres * 1.7) * 0.003 * Math.min(1, speed / 6) : 0;
  car.root.rotation.x = steer * Math.min(1, speed / 9) * 0.05;
  // The camera goes round, not the car: it always runs straight along its floor.
  controls.autoRotate = at('turn').checked && resting <= 0 && !params.has('view');
  roadUniforms.uAirTime.value = (now / 1000) % 1000;
  roadUniforms.uRainOn.value = Number(at('rain').value);
  roadUniforms.uDirt.value = Number(at('dirt').value);
  roadUniforms.uWear.value = Number(at('wear').value);
  ground.roughness = 0.7 - 0.55 * roadUniforms.uRainOn.value;
  ground.color.setScalar(1 - 0.4 * roadUniforms.uRainOn.value);
  if (lamps !== lit) lightUp((lit = lamps));
  for (const b of beams) b.intensity = lamps ? (night ? 16 : 3) : 0;
  for (const l of rears) l.intensity = lamps ? (night ? 0.7 : 0.15) : 0;
  haze.uStrong.value = lamps ? (night ? 0.42 : 0.05) : 0;
  if (night !== wasNight) {
    wasNight = night;
    (scene.background as THREE.Color).copy(night ? dark : day);
    (scene.fog as THREE.Fog).color.copy(night ? dark : day);
    ambient.intensity = night ? 0.22 : 0.35;
    sun.intensity = night ? 0.4 : 2.1;
    scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (m?.envMap) m.envMapIntensity = (m.userData.shine ??= m.envMapIntensity) * (night ? 0.13 : 0.62); });
  }
  output.glow.dusk = night ? 1 : 0;
  output.glowing = lamps;
  controls.update();
  output.render(scene, camera);
});
Object.assign(window, { garage: { car, model, place, scene, camera, controls, renderer, holder, THREE } });
