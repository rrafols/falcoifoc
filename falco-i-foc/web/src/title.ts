// The title screen: dawn over Pedraforca. The camera flies slowly round the mountain beside the player's aircraft, with
// the title standing behind the summits. Any key: a burst of tracers, and the camera swings into the menu.
import * as THREE from 'three';
import type { Clouds } from './clouds';
import type { Effects } from './effects';
import { stand, titleSign } from './logo';
import { SPECS } from './planes/specs';
import type { Showcase } from './showcase';
import { SUN_DIR } from './sky';
import { Tracers, type Bullet } from './tracers';

const ROUND = 4300, SPEED = 46; // m, m/s
/** From the east, where both summits and the gap between them are in sight. */
const EAST = -0.16;
const SUMMIT = 2500, BEHIND = 900; // m: the higher summit, and how far behind the middle of the mountain the sign stands
const CLOUDS = 1150; // m: they fill the valleys and leave the mountain free
const BURST = 0.55, SWING = 2.4; // s
const Z = new THREE.Vector3(0, 0, 1);

export class TitleScreen {
  /** 'on' until a key; then 'leaving' while the camera swings; 'off' for good. */
  state: 'on' | 'leaving' | 'off' = 'on';
  private readonly sign: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly tracers = new Tracers();
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private angle = EAST - 0.05;
  private height = 2150;
  private time = 0;
  private gone = 0; // s since the key
  private shots = 0;
  private flown = 0; // m that the aircraft has pulled ahead
  private readonly vel = new THREE.Vector3();
  private readonly sun = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();
  private fov = 33;
  /** Called when the menu may appear, halfway through the swing. */
  onMenu: () => void = () => {};

  /** `base`: height of the clouds in the menu, m. */
  constructor(private scene: THREE.Scene, private plane: Showcase, private effects: Effects, private clouds: Clouds, private ground: (x: number, y: number) => number | null, small: boolean, private base: number) {
    this.sign = titleSign(1, small ? 2048 : 4096);
    scene.add(this.sign, this.tracers);
    clouds.base = CLOUDS;
  }

  /** The guns are heard while they fire. */
  get firing(): boolean {
    return this.state === 'leaving' && this.gone < BURST;
  }

  /** `weather` sets the one of the menu. A second key goes straight there. */
  leave(weather: () => void): void {
    if (this.state === 'leaving') this.gone = BURST + SWING;
    if (this.state !== 'on') return;
    this.state = 'leaving';
    const dawn = SUN_DIR.clone();
    weather();
    this.sun.copy(SUN_DIR);
    SUN_DIR.copy(dawn);
    if (this.still) this.gone = BURST + SWING;
  }

  /** Places aircraft, sign and camera. `menu` places the camera where the menu wants it. */
  update(dt: number, camera: THREE.PerspectiveCamera, menu: () => void): void {
    this.time += dt;
    if (!this.still) this.angle += (SPEED / ROUND) * dt;
    const { angle } = this, eye = this.eye, wide = camera.aspect > 1;
    this.fov = wide ? 33 : 50;
    // Above whatever is below and ahead.
    const at = (a: number) => this.ground(Math.cos(a) * ROUND, Math.sin(a) * ROUND) ?? 0;
    const level = Math.max(2150, at(angle) + 260, at(angle + 0.06) + 260, at(angle + 0.14) + 260);
    this.height += (level - this.height) * (1 - Math.exp(-dt * 0.35));
    eye.set(Math.cos(angle) * ROUND, Math.sin(angle) * ROUND, this.height + (this.still ? 0 : Math.sin(this.time * 0.37) * 6));
    const inward = new THREE.Vector3(-Math.cos(angle), -Math.sin(angle), 0), right = new THREE.Vector3(-Math.sin(angle), Math.cos(angle), 0);
    const tan = Math.tan(THREE.MathUtils.degToRad(this.fov / 2));

    // The sign: as wide as the window allows, its foot behind the summits.
    const far = ROUND + BEHIND, width = Math.min(4300, 2 * tan * camera.aspect * far * 0.9), high = width / (this.sign.geometry.parameters.width / this.sign.geometry.parameters.height);
    const foot = eye.z + ((SUMMIT - eye.z) * far) / ROUND;
    this.sign.scale.setScalar(width);
    stand(this.sign, new THREE.Vector3().copy(eye).addScaledVector(inward, far).setZ(foot + high * 0.47), angle);

    // The camera looks a little above the summits, so that sign and mountain share the window.
    camera.up.copy(Z);
    camera.position.copy(eye);
    camera.lookAt(new THREE.Vector3(0, 0, eye.z).setZ(foot * 0.985 + (wide ? 0 : high * 0.2)));
    this.turn.copy(camera.quaternion);

    // The aircraft, beside the camera: it wanders to and fro, in front of the title now and then.
    const spec = SPECS[this.plane.shown ?? 'spitfire'], near = Math.max(16, (Math.max(spec.span, spec.length) / (2 * tan * camera.aspect)) * (wide ? 3.4 : 1.7));
    const k = this.still ? 0 : this.time, x = -0.52 + 0.3 * Math.sin(k * 0.11 - 0.5), y = -0.3 + 0.3 * Math.sin(k * 0.15 - 0.7);
    if (this.state === 'leaving') this.flown += dt * 70 * Math.min(1, this.gone);
    this.plane.position.set(x * near * tan * camera.aspect, y * near * tan, -near).applyQuaternion(camera.quaternion).add(eye).addScaledVector(right, this.flown);
    this.plane.fly(Math.atan2(right.y, right.x) + 0.32, this.still ? 0 : dt);
    const fwd = new THREE.Vector3(1, 0, 0).applyQuaternion(this.plane.quaternion);
    this.vel.copy(right).multiplyScalar(SPEED);

    if (this.state === 'leaving') this.swing(dt, camera, menu, fwd);
    else camera.fov = this.fov;
    camera.near = 0.6;
    this.tracers.step(dt);
    this.tracers.draw(camera);
  }

  private swing(dt: number, camera: THREE.PerspectiveCamera, menu: () => void, fwd: THREE.Vector3): void {
    const { guns } = SPECS[this.plane.shown ?? 'spitfire'];
    if (this.firing && dt > 0) {
      for (const due = this.gone * 22; this.shots < due; this.shots++) for (const g of guns) {
        const from = new THREE.Vector3(...g.at).applyQuaternion(this.plane.quaternion).add(this.plane.position);
        const vel = fwd.clone().multiplyScalar(g.speed).add(this.vel).add(new THREE.Vector3().randomDirection().multiplyScalar(4));
        this.tracers.list.push({ pos: from.clone(), prev: from.clone(), vel, life: 1.6, damage: g.damage, by: { arcade: { real: false }, side: 'rep' } as unknown as Bullet['by'], tracer: true, ground: Infinity });
        this.effects.puff(from, this.vel, { size: 0.4, grow: 1, life: 0.05, color: [1, 0.78, 0.4], alpha: 0.95 }, 0.03, 0.5);
      }
    }
    const was = this.gone;
    this.gone += dt;
    const k = THREE.MathUtils.smootherstep(this.gone, BURST * 0.7, BURST + SWING);
    if (was < BURST + SWING * 0.45 && this.gone >= BURST + SWING * 0.45) this.onMenu();
    menu();
    const { position, quaternion } = camera;
    // Round the mountain rather than through it: angle, distance and height each go their way.
    const a0 = this.angle, r0 = ROUND, a1 = Math.atan2(position.y, position.x), r1 = Math.hypot(position.x, position.y);
    const a = a0 + (THREE.MathUtils.euclideanModulo(a1 - a0 + Math.PI, 2 * Math.PI) - Math.PI) * k, r = r0 + (r1 - r0) * k;
    position.set(Math.cos(a) * r, Math.sin(a) * r, this.eye.z + (position.z - this.eye.z) * k);
    // Each view keeps its place relative to the way round.
    const spin = (q: THREE.Quaternion, by: number) => q.clone().premultiply(new THREE.Quaternion().setFromAxisAngle(Z, by));
    quaternion.copy(spin(this.turn, a - a0).slerp(spin(quaternion, a - a1), k));
    camera.fov = this.fov + (camera.fov - this.fov) * k;
    this.clouds.base = CLOUDS + (this.base - CLOUDS) * k;
    SUN_DIR.lerp(this.sun, k).normalize();
    this.sign.material.color.setScalar(1 - 0.4 * k);
    if (k >= 1) this.end();
  }

  private end(): void {
    if (this.state === 'off') return;
    this.state = 'off';
    this.onMenu();
    this.clouds.base = this.base;
    SUN_DIR.copy(this.sun);
    this.scene.remove(this.sign, this.tracers);
    this.sign.geometry.dispose();
    this.sign.material.map?.dispose();
    this.sign.material.dispose();
    this.tracers.geometry.dispose();
    this.tracers.material.dispose();
    this.tracers.dispose();
  }
}
