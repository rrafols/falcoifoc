// The lighthouses of the coast (shared/lighthouses.ts): a model of each and, when it gets dark, its beams or its flashes,
// with their real rhythm.
import * as THREE from 'three';
import { BEAM, BEAM_FRAGMENT, BEAM_VERTEX, beamsAt, flashAt, LIFT, type Lighthouse, LIGHTHOUSES } from '../../shared/lighthouses';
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
  private paint = new THREE.BufferAttribute(new Float32Array(ALL.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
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
      uniforms: { uAtm }, vertexShader: BEAM_VERTEX, fragmentShader: BEAM_FRAGMENT,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    });
    const cone = new THREE.CylinderGeometry(BEAM * 0.01, 0.8, BEAM, 24, 16, true).translate(0, BEAM / 2, 0).rotateZ(-Math.PI / 2 + LIFT);
    this.towers = ALL.map((spec, i) => {
      const x = PLACES[i][0] - origin[0], y = PLACES[i][1] - origin[1], at = new THREE.Vector3(x, y, spec.ground + spec.lamp), model = mesh(spec, walls);
      model.position.set(x, y, spec.ground);
      this.add(model);
      const beams = (spec.beams ? spec.flashes! : []).map(() => {
        const b = new THREE.Mesh(cone, light);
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

  /** What is seen of each lamp from far away. */
  private lamps(): THREE.Points {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.towers.flatMap(({ at }) => at.toArray()), 3));
    g.setAttribute('paint', this.paint);
    const points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uAtm, uHigh: this.high },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        ${ATMOSPHERE_GLSL}
        attribute vec3 paint; uniform float uHigh; varying mediump vec3 vColor;
        void main() {
          vec3 p = (modelMatrix * vec4(position, 1.0)).xyz, air, glow, to = cameraPosition - p;
          atmAir(cameraPosition, p, air, glow);
          // A little nearer than it is, out of its own lantern.
          vec4 mv = viewMatrix * vec4(p + to * min(0.5, 6.0 / length(to)), 1.0);
          gl_Position = projectionMatrix * mv;
          float px = 14.0 * uHigh / max(-mv.z, 0.1);
          gl_PointSize = clamp(px, 3.0, 40.0);
          vColor = paint * air * smoothstep(0.75, 0.5, DAYLIGHT) * smoothstep(${(FAR * 2).toFixed(1)}, ${FAR.toFixed(1)}, length(to)) * max(0.45, min(1.0, px / 3.0));
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: /* glsl */ `
        #include <logdepthbuf_pars_fragment>
        varying mediump vec3 vColor;
        void main() {
          #include <logdepthbuf_fragment>
          mediump vec2 q = gl_PointCoord * 2.0 - 1.0;
          mediump float r = max(0.0, 1.0 - dot(q, q));
          gl_FragColor = vec4(vColor * r * r, 1.0);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    points.frustumCulled = false; // all along the coast
    points.renderOrder = -1000;
    return points;
  }

  /** `high`: of the picture, in pixels. */
  update(camera: THREE.PerspectiveCamera, high: number): void {
    const dark = uAtm.value[16] < 0.75, time = skyTime.value;
    this.high.value = high / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    this.towers.forEach(({ spec, at, model, beams }, i) => {
      const far = at.distanceTo(camera.position), lit = dark && far < FAR * 2;
      model.visible = far < FAR;
      const to = lit ? beamsAt(spec, time) : [];
      beams.forEach((b, k) => {
        b.visible = lit && to[k] !== null;
        b.rotation.z = to[k] ?? 0;
      });
      if (!lit) return;
      const c = spec.hue ?? [1, 0.94, 0.8], bright = (spec.turn ? 0.3 : 0.9) + 2 * flashAt(spec, time, Math.atan2(camera.position.y - at.y, camera.position.x - at.x));
      this.paint.setXYZ(i, c[0] * bright, c[1] * bright, c[2] * bright);
      this.paint.needsUpdate = true;
    });
  }
}
