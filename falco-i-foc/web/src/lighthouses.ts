// The lighthouses that can be seen from the battles (shared/lighthouses.ts).
// By day, a model of each; by night, unless it is the war, its beams or its flashes. Their shadow on flat ground is worked
// out from their outline, and aircraft hit that same outline.
import * as THREE from 'three';
import { BEAM_FRAGMENT, BEAM_VERTEX, beamsAt, beamSheet, flashAt, GLARE_FRAGMENT, GLARE_VERTEX, type Lighthouse, LIGHTHOUSES, type Row } from '../../../shared/lighthouses';
import { toUTM } from './geo';
import { open, Shape, stone } from './landmarks';
import { uAtm } from './sky';

const { hypot, max, min } = Math;

/** No farther than this from the middle of the battle (m). */
const NEAR = 15_000;
const STEPS = 24;

/** Those near a place, from its middle. */
function near(origin: [number, number], old: boolean): { spec: Lighthouse; x: number; y: number }[] {
  return (Object.values(LIGHTHOUSES) as Lighthouse[]).filter((spec) => spec.game).map((spec) => { const [e, n] = toUTM(...spec.at); return { spec, x: e - origin[0], y: n - origin[1] }; }).filter(({ spec, x, y }) => hypot(x, y) < NEAR && (!old || spec.since < 1936));
}
/** What other files have there, as x, y and how far around (m). */
export const standIns = (origin: [number, number], old: boolean): [x: number, y: number, r: number][] => near(origin, old).filter((l) => l.spec.clears).map(({ spec, x, y }) => [x, y, spec.clears!]);

/** How far out it is solid at a height. */
function wide(rows: Row[], z: number): number {
  for (let i = 1; i < rows.length; i++) if (z <= rows[i][0]) { const [a, b] = [rows[i - 1], rows[i]]; return a[1] + ((b[1] - a[1]) * (z - a[0])) / max(b[0] - a[0], 1e-3); }
  return 0;
}

interface Tower { spec: Lighthouse; at: THREE.Vector3; x: number; y: number; beams: THREE.Mesh[] }

export class Lighthouses extends THREE.Group {
  private towers: Tower[];
  private paint: THREE.BufferAttribute;
  /** The lamps, and how they dazzle when a beam goes by. */
  private glare: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private shades: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  private walls = stone(null, 0.16);
  private time = { value: 0 };
  private glass = new THREE.ShaderMaterial({
    uniforms: { uAtm, uTime: this.time },
    vertexShader: BEAM_VERTEX,
    fragmentShader: BEAM_FRAGMENT,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  });
  private sheet = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(beamSheet(), 3));

  /** `old`: in the war, when they were kept dark. */
  constructor(origin: [number, number], private old: boolean) {
    super();
    const here = near(origin, old);
    this.paint = new THREE.BufferAttribute(new Float32Array(here.length * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.glare = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      uniforms: { uAtm, uHigh: { value: 1 } }, vertexShader: GLARE_VERTEX, fragmentShader: GLARE_FRAGMENT,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    this.glare.geometry.setAttribute('position', new THREE.Float32BufferAttribute(here.flatMap(({ spec, x, y }) => [x, y, spec.ground + spec.lamp]), 3)).setAttribute('paint', this.paint);
    this.glare.frustumCulled = false;
    this.glare.renderOrder = 7;
    this.add(this.glare);
    this.towers = here.map(({ spec, x, y }) => {
      const s = new Shape();
      spec.build(s);
      const g = s.build();
      open(g, null);
      const m = new THREE.Mesh(g, this.walls), at = new THREE.Vector3(x, y, spec.ground + spec.lamp);
      m.position.set(x, y, spec.ground);
      this.add(m);
      if (spec.flat) this.shade(spec, x, y);
      const beams = (!old && spec.beams ? spec.flashes! : []).map(() => {
        const b = new THREE.Mesh(this.sheet, this.glass);
        b.position.copy(at);
        b.frustumCulled = false;
        b.renderOrder = 7;
        this.add(b);
        return b;
      });
      return { spec, at, x, y, beams };
    });
  }

  /** A sheet on the ground, from the foot away from the sun; dark where the outline is in the way. */
  private shade(spec: Lighthouse, x: number, y: number): void {
    const top = spec.solid![spec.solid!.length - 1][0];
    const m = new THREE.ShaderMaterial({
      uniforms: { uSun: { value: new THREE.Vector3(0, 0, 1) }, uDark: { value: 0 }, uWide: { value: Array.from({ length: STEPS }, (_, i) => wide(spec.solid!, (i / (STEPS - 1)) * top)) } },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        uniform vec3 uSun; varying vec2 vAt;
        void main() {
          float flat1 = max(length(uSun.xy), 1e-3), reach = min(${(top * 6).toFixed(1)}, ${top.toFixed(1)} * flat1 / max(uSun.z, 0.05));
          vec2 away = -uSun.xy / flat1;
          vAt = vec2(mix(-14.0, reach + 2.0, position.x + 0.5), position.y * 28.0);
          vec4 mv = modelViewMatrix * vec4(away * vAt.x + vec2(-away.y, away.x) * vAt.y, 0.25, 1.0);
          // A little nearer than it is, or the uneven ground would cover it.
          mv.xyz *= 1.0 - min(0.02, 1.5 / length(mv.xyz));
          gl_Position = projectionMatrix * mv;
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_fragment>
        uniform vec3 uSun; uniform float uDark, uWide[${STEPS}]; varying vec2 vAt;
        void main() {
          #include <logdepthbuf_fragment>
          float climb = max(uSun.z, 0.05) / max(length(uSun.xy), 1e-3), side = abs(vAt.y), dark = 0.0;
          for (int i = 0; i < ${STEPS}; i++) {
            // Each slice of it throws a disc; the farther, the softer its edge.
            float far = float(i) / ${(STEPS - 1).toFixed(1)} * ${top.toFixed(2)} / climb, r = uWide[i], next = far + ${(top / (STEPS - 1)).toFixed(3)} / climb, soft = 0.25 + 0.012 * far;
            float along = vAt.x - clamp(vAt.x, far, next);
            dark = max(dark, smoothstep(r + soft, r - soft, length(vec2(along, side))));
          }
          gl_FragColor = vec4(0.03, 0.045, 0.08, dark * uDark);
        }`,
      transparent: true, depthWrite: false,
    });
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m);
    sheet.position.set(x, y, spec.ground);
    sheet.frustumCulled = false;
    sheet.renderOrder = 1;
    this.shades.push(sheet);
    this.add(sheet);
  }

  /** Top of the lighthouse over a place, if there is one: aircraft hit it. */
  roofAt(x: number, y: number): number | null {
    for (const t of this.towers) {
      const d = hypot(x - t.x, y - t.y), { solid = [], ground } = t.spec;
      if (d > 13) continue;
      for (let i = solid.length - 1; i >= 0; i--) if (d < solid[i][1]) return ground + solid[i][0];
    }
    return null;
  }

  /** `high`: of the picture, in pixels. `sun`: towards it, of length 1, and how strong it is, 0..1. */
  update(dt: number, camera: THREE.Camera, high: number, sun: THREE.Vector3, bright: number): void {
    for (const s of this.shades) {
      s.visible = sun.z > 0.03 && bright > 0.02 && camera.position.distanceTo(s.position) < 5000;
      s.material.uniforms.uSun.value.copy(sun);
      s.material.uniforms.uDark.value = 0.55 * min(1, bright);
    }
    this.glare.visible = !this.old && this.towers.length > 0;
    if (!this.glare.visible) return;
    this.time.value += dt;
    this.glare.material.uniforms.uHigh.value = high;
    this.towers.forEach(({ at, spec, beams }, n) => {
      const to = beamsAt(spec, this.time.value), flash = flashAt(spec, this.time.value, Math.atan2(camera.position.y - at.y, camera.position.x - at.x));
      beams.forEach((m, i) => {
        m.visible = to[i] !== null;
        m.rotation.z = to[i] ?? 0;
      });
      const c = spec.hue ?? [1, 0.92, 0.76];
      this.paint.setXYZW(n, c[0], c[1], c[2], min(1, 0.12 + flash));
    });
    this.paint.needsUpdate = true;
  }

  dispose(): void {
    this.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Points) o.geometry.dispose(); });
    for (const s of this.shades) s.material.dispose();
    this.glare.material.dispose();
    this.sheet.dispose();
    this.glass.dispose();
    this.walls.dispose();
  }
}
