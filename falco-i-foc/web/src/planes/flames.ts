// The short flames at the end of the exhausts: blue at the root and orange at the tip, hardly to be seen by day.
import * as THREE from 'three';
import { airUniforms, type Pipe } from './coat';

const flame = (hot: number) => new THREE.ShaderMaterial({
  uniforms: { ...airUniforms, uHot: { value: hot } },
  vertexShader: /* glsl */ `
    #include <common>
    #include <logdepthbuf_pars_vertex>
    uniform float uAirTime, uHot;
    varying vec2 vAt; varying float vBeat;
    void main() {
      vAt = uv;
      vec4 at = vec4(position, 1.0);
      #ifdef USE_INSTANCING
        at = instanceMatrix * at;
      #endif
      // Every pipe on its own, many times a second.
      float seed = floor(uv.x) * 7.31, beat = fract(sin(floor(uAirTime * 31.0 + seed) * 12.9898 + seed) * 43758.5453);
      vAt.x = fract(uv.x) * 1.0001;
      vBeat = 0.45 + 0.55 * beat;
      gl_Position = projectionMatrix * modelViewMatrix * at;
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: /* glsl */ `
    #include <common>
    #include <logdepthbuf_pars_fragment>
    uniform float uDusk, uHot;
    varying vec2 vAt; varying float vBeat;
    void main() {
      #include <logdepthbuf_fragment>
      float along = vAt.x / 0.9, across = abs(vAt.y * 2.0 - 1.0), reach = mix(0.45, 1.0, vBeat) * (0.62 + 0.38 * uHot);
      float body = smoothstep(1.0, 0.15, across / max(0.05, 1.0 - 0.75 * along / reach)) * smoothstep(reach, reach * 0.35, along);
      vec3 c = mix(vec3(0.35, 0.5, 1.0), vec3(1.0, 0.45, 0.12), smoothstep(0.05, 0.5, along + 0.25 * uHot));
      c = mix(c, vec3(1.0, 0.85, 0.6), smoothstep(0.5, 0.0, across) * smoothstep(0.5, 0.05, along) * (0.4 + 0.5 * uHot));
      gl_FragColor = vec4(c, body * vBeat * mix(0.1 + 0.3 * uHot, 0.85, uDusk));
      #include <colorspace_fragment>
    }`,
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
});
/** The engine as usual, and with everything it has. */
export const FLAMES = [flame(0), flame(1)] as const;

/** Two crossed leaves for each pipe. */
export function flameGeometry(pipes: Pipe[]): THREE.BufferGeometry {
  const P: number[] = [], U: number[] = [], N: number[] = [], idx: number[] = [], a = new THREE.Vector3(), side = new THREE.Vector3(), up = new THREE.Vector3(), d = new THREE.Vector3();
  pipes.forEach(({ at, dir, r }, i) => {
    // The wind bends it back.
    d.set(dir[0] - 0.9, dir[1] * 0.8, dir[2] * 0.8).normalize();
    side.set(0, 1, 0).cross(d).normalize();
    up.copy(d).cross(side);
    const long = 0.2 + r * 5.5, half = r * 1.5;
    for (const w of [side, up]) {
      const n = P.length / 3;
      for (const [u, v] of [[0, -1], [0, 1], [1, -1], [1, 1]]) {
        a.fromArray(at).addScaledVector(d, u * long - 0.01).addScaledVector(w, v * half * (1 - 0.3 * u));
        P.push(a.x, a.y, a.z);
        N.push(0, 0, 1);
        // The whole part says which pipe it is.
        U.push(i + u * 0.9, (v + 1) / 2);
      }
      idx.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
    }
  });
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(P, 3)).setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)).setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)).setIndex(idx);
}
