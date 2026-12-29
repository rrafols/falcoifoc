// Lamps by night: round lights, each where it is on its car or train.
import * as THREE from 'three';
import { VEIL_GLSL, veilUniforms } from '../clouds';
import { ATMOSPHERE_GLSL, uAtm } from '../sky';

/** A round light. */
export const LAMP_GLSL = /* glsl */ `
  #include <logdepthbuf_pars_fragment>
  varying mediump vec3 vColor;
  void main() {
    #include <logdepthbuf_fragment>
    mediump vec2 q = gl_PointCoord * 2.0 - 1.0;
    mediump float r = max(0.0, 1.0 - dot(q, q));
    gl_FragColor = vec4(vColor * r * (0.4 + 0.6 * r), 1.0);
  }`;
/** The lamps of the cars, each where it is on its model. From afar those of one end run together into a single light. */
export class CarLamps extends THREE.Points {
  readonly at: THREE.InstancedBufferAttribute;
  /** The way it faces, and how much it climbs. */
  readonly heading: THREE.InstancedBufferAttribute;
  readonly model: THREE.InstancedBufferAttribute;
  declare geometry: THREE.InstancedBufferGeometry;
  constructor(count: number, spots: THREE.Vector4[]) {
    const geometry = new THREE.InstancedBufferGeometry();
    super(geometry, new THREE.ShaderMaterial({
      uniforms: { ...veilUniforms, uAtm, uScale: { value: 1 }, uReach: { value: 1e6 }, uSpots: { value: spots } },
      vertexShader: /* glsl */ `
        #include <common>
        #include <logdepthbuf_pars_vertex>
        ${ATMOSPHERE_GLSL}
        ${VEIL_GLSL}
        attribute vec3 at, heading; attribute float model; uniform float uScale, uReach; uniform vec4 uSpots[${spots.length}];
        varying mediump vec3 vColor;
        void main() {
          vec4 spot = uSpots[int(model + 0.5) * 4 + gl_VertexID];
          vec3 front = normalize(heading), left = vec3(-heading.y, heading.x, 0.0);
          // Relative to the camera, as the cars are.
          vec3 lamp = at + front * spot.x + left * spot.y + cross(front, left) * spot.z;
          float far = length(lamp), ahead = -dot(front, lamp) / far;
          // As far as it looks: nearer with the zoom.
          float seen = far * 900.0 / uScale;
          vec3 c = spot.w > 0.0 ? vec3(1.0, 0.88, 0.62) * 2.35 * smoothstep(-0.05, 0.7, ahead) : vec3(2.4, 0.12, 0.06) * smoothstep(0.05, -0.4, ahead);
          if (spot.w == 0.0 || c.r <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; vColor = vec3(0.0); return; }
          vec3 air, glow;
          atmAir(cameraPosition, cameraPosition + lamp, air, glow);
          // A little nearer than they are, or the uneven streets of the 3D city would cover them.
          vec4 mvPosition = vec4(mat3(viewMatrix) * (lamp * (1.0 - min(0.5, min(6.0, 0.6 + 0.02 * far) / far))), 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float wide = mix(spot.w > 0.0 ? 0.55 : 0.32, 4.0, smoothstep(150.0, 700.0, seen)), px = wide * uScale / far;
          gl_PointSize = clamp(px, 2.0, 40.0);
          // Two in one spot shine as one.
          float together = smoothstep(1.0, 0.3, 2.0 * abs(spot.y) * uScale / far / gl_PointSize);
          vColor = c * air / mix(1.0, abs(spot.w), together) * smoothstep(0.7, 0.4, DAYLIGHT) * max(0.5, pow(min(1.0, px / 2.0), 0.8)) * smoothstep(uReach, uReach * 0.75, far) * cloudVeil(gl_Position, far);
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader: LAMP_GLSL,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    }));
    const add = (name: string, n: number) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(count * n), n).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      geometry.setAttribute(name, a);
      return a;
    };
    this.at = add('at', 3);
    this.heading = add('heading', 3);
    this.model = add('model', 1);
    geometry.setDrawRange(0, 4);
    geometry.instanceCount = 0;
    this.frustumCulled = false;
    this.renderOrder = 4;
  }  /** Before the lamps of a picture; `reach`: how far they are seen, m. */
  begin(camera: THREE.PerspectiveCamera, pixelHeight: number, reach: number): void {
    const { uniforms } = this.material as THREE.ShaderMaterial;
    uniforms.uScale.value = pixelHeight / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    uniforms.uReach.value = reach;
    this.geometry.instanceCount = 0;
  }
  /** Those of one: where it is from the camera, the way it faces and how much it climbs. */
  put(dx: number, dy: number, dz: number, fx: number, fy: number, up: number, model: number): void {
    const n = this.geometry.instanceCount;
    if (n >= this.model.count) return;
    (this.at.array as Float32Array).set([dx, dy, dz], n * 3);
    (this.heading.array as Float32Array).set([fx, fy, up], n * 3);
    this.model.array[n] = model;
    this.geometry.instanceCount = n + 1;
  }
  end(): void {
    for (const a of [this.at, this.heading, this.model]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.geometry.instanceCount * a.itemSize);
      a.needsUpdate = true;
    }
  }
}
