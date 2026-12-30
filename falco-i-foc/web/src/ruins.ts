// Buildings that come down. The city is a hollow shell with photos on it: a hole takes away whatever part of the
// shell is above an uneven bowl, and a mesh in the shape of that bowl fills it with rubble and what is left of the
// floors. Both use the same formula, so they fit. A small picture of the heights, taken from above before
// the fall, tells the mesh where there was a building and where only a street.
import * as THREE from 'three';
import { CLOUD_MAP_GLSL, cloudUniforms } from './clouds';
import { lite } from './device';

export const MOST_RUINS = lite ? 12 : 24;
/** Buildings lower than this don't collapse, m. */
export const LOWEST = 7;
const FALL = 2.4; // s
const RELIEF = 96; // texels
/** Added to the heights in the picture: 0 = nothing there. */
const LIFT = 10;

/** `bowlAt(place, hole, top)` and `ruined(position)`: above any of the bowls. */
export const RUIN_GLSL = /* glsl */ `
  uniform vec4 uHoles[${MOST_RUINS}]; // x, y, radius, height of the rubble
  uniform vec4 uHoleTops[${MOST_RUINS}]; // height of the roofs, seed
  uniform int uHoleCount;
  float ruinHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float ruinNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(ruinHash(i), ruinHash(i + vec2(1, 0)), f.x), mix(ruinHash(i + vec2(0, 1)), ruinHash(i + vec2(1, 1)), f.x), f.y);
  }
  float bowlAt(vec2 p, vec4 h, vec4 t) {
    vec2 d = p - h.xy;
    float r = length(d) / h.z;
    if (r >= 1.0) return 1e5;
    r += 0.3 * (ruinNoise(d * 0.16 + t.y) - 0.5) + 0.07 * (ruinNoise(d * 0.9 + t.y) - 0.5);
    float z = mix(h.w + (ruinNoise(d * 0.3 + t.y) - 0.35) * 3.2 + (ruinNoise(d * 1.1 + t.y) - 0.5) * 1.5, t.x + 3.0, smoothstep(0.7, 0.93, r));
    // What is left of each floor sticks out.
    float storey = (z - h.w) / 3.2, level = floor(storey);
    return z > h.w + 3.0 ? h.w + 3.2 * (level + smoothstep(0.6, 0.95, storey - level)) : z;
  }
  bool ruined(vec3 at) {
    for (int i = 0; i < ${MOST_RUINS}; i++) {
      if (i >= uHoleCount) break;
      vec2 d = at.xy - uHoles[i].xy;
      if (dot(d, d) < uHoles[i].z * uHoles[i].z && at.z > bowlAt(at.xy, uHoles[i], uHoleTops[i]) + 0.12) return true;
    }
    return false;
  }`;

interface Hole {
  at: THREE.Vector3;
  radius: number;
  floor: number;
  ground: number;
  top: number;
  seed: number;
  /** 0 = standing, 1 = fallen; negative = the heights are not known yet. */
  down: number;
  tries: number;
  wait: number;
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial> | null;
  relief: THREE.WebGLRenderTarget;
}

export class Ruins extends THREE.Group {
  readonly uniforms = {
    uHoles: { value: Array.from({ length: MOST_RUINS }, () => new THREE.Vector4()) },
    uHoleTops: { value: Array.from({ length: MOST_RUINS }, () => new THREE.Vector4()) },
    uHoleCount: { value: 0 },
  };
  private holes: Hole[] = [];
  private disc = new THREE.RingGeometry(0, 1, lite ? 56 : 84, lite ? 20 : 34);
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 20_000);
  private heights = new THREE.ShaderMaterial({
    uniforms: { uBase: { value: 0 } },
    vertexShader: 'varying float vZ;\nvoid main() { vec4 p = modelMatrix * vec4(position, 1.0); vZ = p.z; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: 'varying float vZ; uniform float uBase;\nvoid main() { gl_FragColor = vec4(max(0.0, vZ - uBase)); }',
    side: THREE.DoubleSide, depthTest: false, depthWrite: false, transparent: true,
    blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  });
  /** Those falling now, for the dust. */
  get falling(): { at: THREE.Vector3; radius: number; top: number; down: number }[] {
    return this.holes.filter((h) => h.down > 0 && h.down < 1);
  }

  /** `draw`: draws the city alone with a material, from above. */
  constructor(private renderer: THREE.WebGLRenderer, private draw: (camera: THREE.Camera, material: THREE.Material, target: THREE.WebGLRenderTarget) => void) {
    super();
  }

  /** Brings down what stands `radius` metres round a point. False if there is no room for another. */
  collapse(at: THREE.Vector3, radius: number, roof: number, ground: number, viewer: THREE.Vector3): boolean {
    if (roof - ground < LOWEST) return false;
    for (const h of this.holes) if (Math.hypot(h.at.x - at.x, h.at.y - at.y) < Math.max(h.radius * 0.75, 7)) return false;
    if (this.holes.length >= MOST_RUINS) {
      const far = this.holes.reduce((a, b) => (a.at.distanceTo(viewer) > b.at.distanceTo(viewer) ? a : b));
      if (far.at.distanceTo(viewer) < 1300) return false;
      this.forget(far);
    }
    // All the way down, or the top floors only, if it is tall for the bomb.
    const floor = Math.max(ground + 1.2 + (roof - ground) * 0.12, roof - 7 - radius);
    const relief = new THREE.WebGLRenderTarget(RELIEF, RELIEF, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false, generateMipmaps: false });
    this.holes.push({ at: at.clone().setZ(roof), radius, floor, ground, top: roof, seed: Math.random() * 90, down: -1, tries: 0, wait: 0, mesh: null, relief });
    return true;
  }

  step(dt: number): void {
    for (const h of [...this.holes]) {
      if (h.down < 0) {
        // Until the city is there to be measured: it is not drawn where nobody looks.
        if (h.wait === Infinity || (h.wait -= dt) > 0) continue;
        h.wait = Infinity;
        if (h.tries++ > 40) this.forget(h);
        else this.measure(h);
      } else if (h.down < 1) h.down = Math.min(1, h.down + dt / FALL);
    }
    const all = this.holes.filter((h) => h.down >= 0);
    this.uniforms.uHoleCount.value = all.length;
    all.forEach((h, i) => {
      this.uniforms.uHoles.value[i].set(h.at.x, h.at.y, h.radius, floorNow(h));
      this.uniforms.uHoleTops.value[i].set(h.top, h.seed, 0, 0);
      (h.mesh!.userData.index as { value: number }).value = i;
    });
  }

  /** The height of what is left at a point, from the height of the roof there. */
  cut(x: number, y: number, roof: number): number {
    for (const h of this.holes) {
      if (h.down < 0) continue;
      const r = Math.hypot(x - h.at.x, y - h.at.y) / h.radius;
      if (r < 1) roof = Math.min(roof, THREE.MathUtils.lerp(floorNow(h), h.top + 3, THREE.MathUtils.smoothstep(r, 0.7, 0.93)));
    }
    return roof;
  }

  /** Part of a building that isn't there any more. */
  gone({ x, y, z }: THREE.Vector3): boolean {
    return this.holes.length > 0 && z > this.cut(x, y, 1e4) + 0.5;
  }

  private measure(h: Hole): void {
    const half = h.radius * 1.02, { camera: c } = this;
    [c.left, c.right, c.top, c.bottom] = [-half, half, half, -half];
    c.position.set(h.at.x, h.at.y, 10_000);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    this.heights.uniforms.uBase.value = h.ground - LIFT;
    this.draw(c, this.heights, h.relief);
    const px = new Uint16Array(RELIEF * RELIEF * 4);
    this.renderer.readRenderTargetPixelsAsync(h.relief, 0, 0, RELIEF, RELIEF, px).then(() => {
      if (!this.holes.includes(h)) return;
      let seen = 0, top = 0;
      for (let i = 0; i < px.length; i += 4) {
        const v = THREE.DataUtils.fromHalfFloat(px[i]);
        if (v > 0) seen++;
        top = Math.max(top, v);
      }
      if (seen < RELIEF * RELIEF * 0.6) return void (h.wait = 1.5);
      h.top = Math.max(h.top, Math.min(h.ground + top - LIFT, h.at.z + 25));
      h.mesh = this.fill(h);
      this.add(h.mesh);
      h.down = 0;
    }, () => (h.wait = 1.5));
  }

  private fill(h: Hole): NonNullable<Hole['mesh']> {
    const index = { value: 0 }, material = new THREE.MeshLambertMaterial({ flatShading: true, side: THREE.DoubleSide });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms, cloudUniforms, { uMe: index, uRelief: { value: h.relief.texture }, uBase: { value: h.ground - LIFT } });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform int uMe;\nvarying vec3 vAt;\nvarying float vBias;\n${RUIN_GLSL}`)
        .replace('#include <begin_vertex>', `vec4 hole = uHoles[uMe], tops = uHoleTops[uMe];
          vec3 transformed = vec3(hole.xy + position.xy * hole.z, 0.0);
          transformed.z = min(tops.x + 3.0, bowlAt(hole.xy + position.xy * hole.z * 0.999, hole, tops));
          vAt = transformed;`)
        // As far back in depth as the city (cities.ts), or it would show through its walls.
        .replace('#include <logdepthbuf_vertex>', `#include <logdepthbuf_vertex>
          {
            float w = max(gl_Position.w, 1.0);
            vBias = 1.0 + 0.004 * w;
            #ifdef USE_REVERSED_DEPTH_BUFFER
              gl_Position.z *= w / (w + vBias);
            #endif
          }`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform int uMe;\nuniform sampler2D uRelief;\nuniform float uBase;\nvarying vec3 vAt;\nvarying float vBias;\n${RUIN_GLSL}`)
        .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${CLOUD_MAP_GLSL}`)
        .replace('#include <logdepthbuf_fragment>', `
          vec4 hole = uHoles[uMe], tops = uHoleTops[uMe];
          vec2 off = (vAt.xy - hole.xy) / hole.z;
          // Only where the shell has gone.
          vec2 spot = off / 2.04 + 0.5, texel = vec2(${(1.2 / RELIEF).toFixed(5)}, 0.0);
          float roof = max(texture2D(uRelief, spot).r, max(max(texture2D(uRelief, spot + texel).r, texture2D(uRelief, spot - texel).r), max(texture2D(uRelief, spot + texel.yx).r, texture2D(uRelief, spot - texel.yx).r)));
          if (roof <= 0.0 || roof + uBase < vAt.z + 0.05 || dot(off, off) >= 0.998) discard;
          for (int i = 0; i < ${MOST_RUINS}; i++) {
            if (i >= uHoleCount) break;
            if (i != uMe && distance(vAt.xy, uHoles[i].xy) < uHoles[i].z && vAt.z > bowlAt(vAt.xy, uHoles[i], uHoleTops[i]) + 0.3) discard;
          }
          #if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
          gl_FragDepth = vIsPerspective == 0.0 ? gl_FragCoord.z : log2( vFragDepth + vBias ) * logDepthBufFC * 0.5;
          #endif`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          {
            vec3 face = normalize(cross(dFdx(vAt), dFdy(vAt)));
            float steep = 1.0 - smoothstep(0.45, 0.75, abs(face.z)), big = ruinNoise(vAt.xy * 0.35 + 7.0), fine = ruinNoise(vAt.xy * 2.3 + vAt.z), grit = ruinNoise(vAt.xy * 7.0 - vAt.z * 3.0);
            // Bricks, plaster and dust.
            vec3 rubble = mix(vec3(0.33, 0.17, 0.115), vec3(0.42, 0.37, 0.31), smoothstep(0.25, 0.7, big * 0.6 + fine * 0.5)) * (0.45 + 0.75 * grit) * (0.75 + 0.5 * fine);
            // The rooms that have been cut open, each with its own paint, under the edge of a floor.
            float up = (vAt.z - hole.w) / 3.2, storey = fract(up), along = atan(off.y, off.x) * hole.z / 4.2;
            vec2 cell = vec2(floor(along), floor(up));
            float room = ruinHash(cell + tops.y), door = ruinHash(cell * 1.7 + tops.y + 5.0), side = fract(along);
            vec3 paint = room < 0.4 ? vec3(0.5, 0.46, 0.38) : room < 0.6 ? vec3(0.37, 0.43, 0.45) : room < 0.75 ? vec3(0.5, 0.41, 0.26) : room < 0.88 ? vec3(0.4, 0.45, 0.36) : vec3(0.47, 0.34, 0.3);
            paint *= 0.62 + 0.38 * smoothstep(1.0, 0.45, storey);
            if (door < 0.55 && abs(side - 0.3 - door * 0.7) < 0.12 && storey < 0.62) paint *= 0.12; // a way through to the dark
            paint = mix(paint, vec3(0.13, 0.12, 0.11), step(side, 0.06)); // the walls between them, end on
            paint = mix(paint, vec3(0.34, 0.32, 0.29), step(0.88, storey)); // the edge of the floor above
            paint *= 0.75 + 0.35 * fine;
            vec3 c = mix(rubble, paint, steep);
            // Less light the deeper it is.
            c *= mix(0.55, 1.0, smoothstep(hole.w - 1.0, tops.x, vAt.z)) * mix(1.0, 0.5, smoothstep(0.55, 0.9, ruinNoise(vAt.xy * 0.18 + 31.0)));
            diffuseColor.rgb = c;
          }`)
        .replace('#include <opaque_fragment>', 'outgoingLight *= 1.0 - 0.58 * cloudShade(vAt);\n#include <opaque_fragment>');
    };
    material.customProgramCacheKey = () => 'ruin';
    const mesh = new THREE.Mesh(this.disc, material);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.userData.index = index;
    return mesh;
  }

  private forget(h: Hole): void {
    this.holes.splice(this.holes.indexOf(h), 1);
    h.mesh?.removeFromParent();
    h.mesh?.material.dispose();
    h.relief.dispose();
  }
  /** The city as it was. */
  rebuild(): void {
    while (this.holes.length) this.forget(this.holes[0]);
    this.uniforms.uHoleCount.value = 0;
  }
  dispose(): void {
    this.rebuild();
    this.disc.dispose();
    this.heights.dispose();
  }
}

/** The floors sink faster and faster. */
const floorNow = (h: Hole): number => THREE.MathUtils.lerp(h.top + 1, h.floor, h.down * h.down);
