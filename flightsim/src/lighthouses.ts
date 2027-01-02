// The lighthouses of the coast (shared/lighthouses.ts): a model of each and, when it gets dark, its beams or its flashes,
// with their real rhythm.
import * as THREE from 'three';
import { BEAM_FRAGMENT, BEAM_VERTEX, beamsAt, beamSheet, flashAt, GLARE_FRAGMENT, GLARE_VERTEX, type Lighthouse, LIGHTHOUSES } from '../../shared/lighthouses';
import { Mould } from '../../shared/mould';
import { toUTM } from './geo';
import { ATMOSPHERE_GLSL, skyTime, uAtm } from './sky';

const ALL = Object.values(LIGHTHOUSES) as Lighthouse[];
/** Drawn up to here (m); their light, twice as far. */
const FAR = 25_000;
const PLACES = ALL.map((spec) => toUTM(...spec.at));
/** Whether a light of the map at this place (UTM, m) is one of these: lamps.ts leaves it out. */
export const isLighthouse = (e: number, n: number): boolean => PLACES.some(([x, y]) => Math.hypot(x - e, y - n) < 120);

function mesh(spec: Lighthouse, material: THREE.Material): THREE.Mesh {
  const s = new Mould(), g = new THREE.BufferGeometry();
  spec.build(s);
  g.setAttribute('position', new THREE.Float32BufferAttribute(s.at, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(s.paint, 3));
  g.setAttribute('glass', new THREE.Float32BufferAttribute(s.glass, 1));
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

export class Lighthouses extends THREE.Group {
  private towers: { spec: Lighthouse; at: THREE.Vector3; model: THREE.Mesh; beams: THREE.Mesh[] }[];
  private paint = new THREE.BufferAttribute(new Float32Array(ALL.length * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private high = { value: 1 };

  constructor(origin: [number, number]) {
    super();
    const walls = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
    walls.onBeforeCompile = (shader) => {
      shader.uniforms.uAtm = uAtm;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float glass; varying float vGlass;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlass = glass;');
      // By night, a little light round the house and behind its windows.
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vGlass;')
        .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${ATMOSPHERE_GLSL}`)
        .replace('#include <opaque_fragment>', `outgoingLight += smoothstep(0.75, 0.5, DAYLIGHT) * (diffuseColor.rgb * vec3(0.09, 0.07, 0.045) + step(0.01, vGlass) * vec3(0.1, 0.055, 0.02));
          #include <opaque_fragment>`);
    };
    const light = new THREE.ShaderMaterial({
      uniforms: { uAtm, uTime: skyTime }, vertexShader: BEAM_VERTEX, fragmentShader: BEAM_FRAGMENT,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const sheet = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(beamSheet(), 3));
    this.towers = ALL.map((spec, i) => {
      const x = PLACES[i][0] - origin[0], y = PLACES[i][1] - origin[1], at = new THREE.Vector3(x, y, spec.ground + spec.lamp), model = mesh(spec, walls);
      model.position.set(x, y, spec.ground);
      this.add(model);
      const beams = (spec.beams ? spec.flashes! : []).map(() => {
        const b = new THREE.Mesh(sheet, light);
        b.position.copy(at);
        b.frustumCulled = false;
        b.renderOrder = -1000; // before the clouds, which hide them
        this.add(b);
        return b;
      });
      return { spec, at, model, beams };
    });
    this.add(this.lamps());
  }

  /** The lamps, and how they dazzle when a beam goes by. */
  private lamps(): THREE.Points {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.towers.flatMap(({ at }) => at.toArray()), 3));
    g.setAttribute('paint', this.paint);
    const points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uAtm, uHigh: this.high }, vertexShader: GLARE_VERTEX, fragmentShader: GLARE_FRAGMENT,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    points.frustumCulled = false; // all along the coast
    points.renderOrder = -1000;
    return points;
  }

  /** `high`: of the picture, in pixels. */
  update(camera: THREE.PerspectiveCamera, high: number): void {
    const dark = uAtm.value[16] < 0.75, time = skyTime.value;
    this.high.value = high;
    this.towers.forEach(({ spec, at, model, beams }, i) => {
      const far = at.distanceTo(camera.position), lit = dark && far < FAR * 2;
      model.visible = far < FAR;
      const to = lit ? beamsAt(spec, time) : [];
      beams.forEach((b, k) => {
        b.visible = lit && to[k] !== null;
        b.rotation.z = to[k] ?? 0;
      });
      if (!lit) return;
      const c = spec.hue ?? [1, 0.92, 0.76], flash = flashAt(spec, time, Math.atan2(camera.position.y - at.y, camera.position.x - at.x));
      this.paint.setXYZW(i, c[0], c[1], c[2], Math.min(1, 0.12 + flash));
      this.paint.needsUpdate = true;
    });
  }
}
