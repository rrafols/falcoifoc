// The lights of towns and villages when it gets dark: lamps along the real streets
// (scripts/build-lamps.mjs takes them from OpenStreetMap), the light they throw on the ground and the walls next
// to them, and windows. The last two are drawn by the shaders of the ground and of the 3D city.
import * as THREE from 'three';
import { VEIL_GLSL, veilUniforms } from './clouds';
import { FLOODLIT } from './floodlit';
import { LampPosts } from './lampposts';
import { ATMOSPHERE_GLSL, uAtm } from './sky';
import { TRAIN_LIGHT_GLSL, trainLightUniforms } from './trains/light';

const STEP = 0.4; // m, as in the file
/** The lamps near the battle, one per cell, in a texture for the city's shader. */
const CELL = 20, SIZE = 400, HALF = (CELL * SIZE) / 2;
const near = new Float32Array(SIZE * SIZE * 4);
const texture = new THREE.DataTexture(near, SIZE, SIZE, THREE.RGBAFormat, THREE.FloatType);
texture.minFilter = texture.magFilter = THREE.NearestFilter;
texture.needsUpdate = true;
export const nearLamps = { value: texture };
/** Height (m) and size of each kind: street, avenue, motorway, pedestrian, floodlit building, roof of a great stadium, mast of a small one, and the glow in the air over stadiums and buildings. */
const KINDS: [tall: number, size: number][] = [[7, 2.4], [7, 3.2], [9, 3.2], [5, 2.4], [6, 4.5], [42, 6], [20, 6], [30, 230], [16, 110]];
/** Floodlit places near the battle: centre and half sizes, then direction and what it is. */
const FLOODS = 20;
const floods = Array.from({ length: FLOODS * 2 }, () => new THREE.Vector4());
/** Squares of 200 m that some of that light reaches; the shader looks no further in the others, nearly all. */
const SQUARE = 200, ACROSS = 128;
const reached = new Uint8Array(ACROSS * ACROSS);
const reach = new THREE.DataTexture(reached, ACROSS, ACROSS, THREE.RedFormat, THREE.UnsignedByteType);
reach.minFilter = reach.magFilter = THREE.NearestFilter;
reach.needsUpdate = true;
export const floodUniforms = { uFloods: { value: floods }, uFloodCount: { value: 0 }, uFloodReach: { value: reach }, ...trainLightUniforms };

export class CityLights extends THREE.Points {
  private next = 0;
  /** All of them have had a height. */
  private ready = false;
  private total = 0;
  private kinds = new Uint8Array();
  private closed = false;
  /** What they stand on. */
  private posts: LampPosts | null = null;

  constructor(private place: string, private origin: [number, number], private pixelHeight: () => number) {
    super(
      new THREE.BufferGeometry(),
      new THREE.ShaderMaterial({
        uniforms: { ...veilUniforms, uAtm, uScale: { value: 1 }, uPosts: { value: 0 } },
        vertexShader: /* glsl */ `
          #include <common>
          #include <logdepthbuf_pars_vertex>
          ${ATMOSPHERE_GLSL}
          ${VEIL_GLSL}
          attribute float kind; attribute float size; uniform float uScale, uPosts;
          varying mediump vec3 vColor; varying mediump float vSoft, vNear;
          void main() {
            vec3 air, glow;
            atmAir(cameraPosition, position, air, glow);
            vec3 c = kind < 0.5 ? vec3(1.0, 0.68, 0.36) : kind < 1.5 ? vec3(1.0, 0.8, 0.55) : kind < 2.5 ? vec3(1.0, 0.62, 0.28) : kind < 3.5 ? vec3(1.0, 0.74, 0.45)
              : kind < 4.5 || kind > 7.5 ? vec3(1.0, 0.8, 0.5) : vec3(0.93, 0.98, 1.0);
            vSoft = kind > 6.5 ? 1.0 : 0.0;
            vec4 mvPosition = viewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mvPosition;
            float px = size * uScale / max(-mvPosition.z, 0.1);
            // Where the lamp itself can be seen, no more than a haze around it.
            vNear = kind < 3.5 ? uPosts * smoothstep(170.0, 60.0, -mvPosition.z) : 0.0;
            gl_PointSize = clamp(px * (1.0 + 0.5 * vNear), 2.0, vSoft > 0.0 ? 420.0 : mix(40.0, 260.0, vNear));
            // Too small to fill its pixels: dimmer, though less than it should be, as the eye sees them.
            vColor = c * air * smoothstep(0.7, 0.4, DAYLIGHT) * pow(min(1.0, px / 2.0), kind > 3.5 ? 0.35 : 0.9);
            if (vSoft > 0.0) vColor *= 0.2 * smoothstep(900.0, 300.0, px); // not from inside it
            vColor *= cloudVeil(gl_Position, -mvPosition.z);
            #include <logdepthbuf_vertex>
          }`,
        fragmentShader: /* glsl */ `
          #include <logdepthbuf_pars_fragment>
          varying mediump vec3 vColor; varying mediump float vSoft, vNear;
          void main() {
            #include <logdepthbuf_fragment>
            mediump vec2 q = gl_PointCoord * 2.0 - 1.0;
            mediump float r = max(0.0, 1.0 - dot(q, q));
            gl_FragColor = vec4(vColor * r * (vSoft > 0.0 ? r * r : mix(0.4 + 0.6 * r, 0.34 * r * r * r * r, vNear)), 1.0);
          }`,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    );
    this.frustumCulled = false;
    this.renderOrder = 4;
    const lit = (FLOODLIT[place] ?? []).map(([e, n, ...rest]) => [e - origin[0], n - origin[1], ...rest]).sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1])).slice(0, FLOODS);
    lit.forEach(([x, y, l, w, a, stadium], i) => {
      floods[i * 2].set(x, y, l, w);
      for (const dx of [-175, 0, 175]) for (const dy of [-175, 0, 175]) {
        const cx = Math.floor((x + dx) / SQUARE) + ACROSS / 2, cy = Math.floor((y + dy) / SQUARE) + ACROSS / 2;
        if (cx >= 0 && cy >= 0 && cx < ACROSS && cy < ACROSS) reached[cy * ACROSS + cx] = 255;
      }
      floods[i * 2 + 1].set(Math.cos(a), Math.sin(a), stadium, 0);
    });
    floodUniforms.uFloodCount.value = lit.length;
    reach.needsUpdate = true;
  }

  async load(): Promise<void> {
    const res = await fetch(`${import.meta.env.BASE_URL}lamps/${this.place}.bin`);
    if (!res.ok) throw new Error(`lamps: ${res.status}`);
    const file = await res.arrayBuffer(), [e, n, count] = new Int32Array(file, 0, 3);
    const x = new Uint16Array(file, 12, count), y = new Uint16Array(file, 12 + 2 * count, count), both = new Uint8Array(file, 12 + 4 * count, count);
    if (this.closed) return;
    const kind = both.map((k) => k & 15);
    const at = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) at.set([e - this.origin[0] + x[i] * STEP, n - this.origin[1] + y[i] * STEP, -1e3], i * 3);
    this.geometry.setAttribute('position', new THREE.BufferAttribute(at, 3));
    this.geometry.setAttribute('kind', new THREE.BufferAttribute(new Float32Array(kind), 1));
    this.geometry.setAttribute('size', new THREE.BufferAttribute(Float32Array.from(kind, (k) => KINDS[k][1]), 1));
    this.kinds = kind;
    this.total = count;
    this.posts = new LampPosts({ at, model: kind.map((k) => (k > 3 ? 255 : k)), turn: both.map((k) => k >> 4) });
    this.add(this.posts);
  }

  /** Puts the lamps on the ground, some in every frame, again and again as finer ground arrives. */
  update(heightAt: (x: number, y: number) => number | null, camera: THREE.PerspectiveCamera, roof: (x: number, y: number) => number | null, share = 1): void {
    if (!this.total) return;
    const { uniforms } = this.material as THREE.ShaderMaterial, night = THREE.MathUtils.smoothstep(0.7 - uAtm.value[16], 0, 0.3), posts = this.posts!;
    // By day only the posts are left: nothing of this is drawn.
    this.geometry.setDrawRange(0, night > 0 ? this.total : 0);
    posts.visible = share >= 0.3;
    posts.share = Math.min(1, share);
    uniforms.uPosts.value = posts.visible ? 1 : 0;
    // Haze (1/m), snow and rain.
    if (posts.visible) posts.update(camera, this.pixelHeight(), night, Math.min(1, uAtm.value[3] * 900 + Math.max(uAtm.value[13], uAtm.value[14]) * 0.6), roof);
    uniforms.uScale.value = this.pixelHeight() / (2 * Math.tan((30 * Math.PI) / 180));
    const at = this.geometry.getAttribute('position') as THREE.BufferAttribute, a = at.array as Float32Array;
    for (const end = Math.min(this.total, this.next + (this.ready ? 400 : 3000)); this.next < end; this.next++) {
      const i = this.next * 3, x = a[i], y = a[i + 1], g = heightAt(x, y);
      if (g === null) continue;
      a[i + 2] = g + KINDS[this.kinds[this.next]][0];
      if (this.kinds[this.next] > 4) continue; // their light is worked out from the outline
      const cx = Math.floor((x + HALF) / CELL), cy = Math.floor((y + HALF) / CELL);
      if (cx >= 0 && cy >= 0 && cx < SIZE && cy < SIZE) near.set([x, y, g, 1], (cy * SIZE + cx) * 4);
    }
    if (this.next < this.total) return;
    this.next = 0;
    this.ready = true;
    at.needsUpdate = texture.needsUpdate = true;
  }

  dispose(): void {
    this.closed = true;
    this.posts?.dispose();
    near.fill(0);
    floodUniforms.uFloodCount.value = 0;
    reached.fill(0);
    reach.needsUpdate = true;
    texture.needsUpdate = true;
    this.geometry.dispose();
    (this.material as THREE.Material).dispose();
  }
}

/** `lampSum(p)`: light of the nearest lamps at a place. Also for vertex shaders. */
export const LAMP_SUM_GLSL = /* glsl */ `
  uniform highp sampler2D uLamps;
  float lampSum(vec3 p) {
    ivec2 cell = ivec2(floor((p.xy + ${HALF.toFixed(1)}) / ${CELL.toFixed(1)}));
    float sum = 0.0;
    if (cell.x < 1 || cell.y < 1 || cell.x > ${SIZE - 2} || cell.y > ${SIZE - 2}) return sum;
    for (int i = 0; i < 9; i++) {
      vec4 l = texelFetch(uLamps, cell + ivec2(i % 3 - 1, i / 3 - 1), 0);
      vec3 d = p - l.xyz;
      float r2 = dot(d.xy, d.xy);
      sum += l.w * exp(-r2 / 70.0) * smoothstep(400.0, 100.0, r2) * smoothstep(13.0, 3.0, abs(d.z));
    }
    return sum;
  }`;
/** Needs uAtm. For the 3D city, `cityGlow(p, n, …)`: light given off at p (world) by a surface with normal n. */
export const LAMP_LIGHT_GLSL = /* glsl */ `
  ${LAMP_SUM_GLSL}
  uniform vec4 uFloods[${FLOODS * 2}];
  uniform int uFloodCount;
  uniform sampler2D uFloodReach;
  float cityNight() { return smoothstep(0.7, 0.4, uAtm[4].x); }
  /** Floodlights: a stadium's pitch and its stands, and the walls and surroundings of a building. */
  vec3 floodLight(vec3 p, vec3 paint) {
    vec3 c = vec3(0.0);
    ivec2 square = ivec2(floor(p.xy / ${SQUARE.toFixed(1)})) + ${ACROSS / 2};
    if (square.x < 0 || square.y < 0 || square.x >= ${ACROSS} || square.y >= ${ACROSS} || texelFetch(uFloodReach, square, 0).r < 0.5) return c;
    for (int i = 0; i < ${FLOODS}; i++) {
      if (i >= uFloodCount) break;
      vec4 f = uFloods[i * 2], g = uFloods[i * 2 + 1];
      vec2 d = p.xy - f.xy;
      if (abs(d.x) + abs(d.y) > 260.0) continue;
      vec2 q = abs(vec2(dot(d, g.xy), dot(d, vec2(-g.y, g.x)))) - f.zw;
      float off = length(max(q, 0.0));
      if (g.z > 0.5) c += vec3(0.92, 1.0, 1.0) * ((min(paint, vec3(0.2)) * 3.4 + 0.02) * smoothstep(5.0, 0.0, off) + paint * 1.6 * smoothstep(75.0, 4.0, off));
      else c += vec3(1.0, 0.76, 0.44) * (paint * 1.5 + 0.03) * smoothstep(22.0, 0.0, off);
    }
    return min(c, vec3(1.1));
  }
  ${TRAIN_LIGHT_GLSL}
  /** What the nearest lamps, and passing trains, throw on the street and on the walls beside it. */
  vec3 lampLight(vec3 p) { return trainLight(p) + vec3(1.0, 0.66, 0.34) * lampSum(p) * 0.3; }`;
export const CITY_LIGHTS_GLSL = /* glsl */ `
  ${LAMP_LIGHT_GLSL}
  float cityHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  vec3 cityGlow(vec3 p, vec3 n, vec3 paint, vec2 dx, vec2 dy, float dz) {
    vec3 c = lampLight(p) * (0.35 + 1.6 * paint) + floodLight(p, paint);
    // Windows: walls only, and not the trees, which are part of the same mesh.
    float wall = smoothstep(0.4, 0.25, abs(n.z)) * smoothstep(1.12, 1.0, paint.g / max(max(paint.r, paint.b), 1e-3));
    if (wall > 0.0) {
      // The streets of the Eixample, and so most walls, run at 45°.
      float s = 0.70710678;
      vec2 along = abs(dot(n.xy, vec2(s))) > abs(dot(n.xy, vec2(s, -s))) ? vec2(s, -s) : vec2(s);
      vec2 q = vec2(dot(p.xy, along) / 3.4, p.z / 3.3), cell = floor(q), f = abs(fract(q) - 0.5);
      float wide = max(max(abs(dot(dx, along)), abs(dot(dy, along))) / 3.4, dz / 3.3);
      float pick = cityHash(cell + floor(dot(p.xy, vec2(along.y, -along.x)) / 9.0) * 7.0);
      vec2 soft = vec2(0.03 + wide * 0.5);
      vec2 pane = smoothstep(vec2(0.2, 0.24) + soft, vec2(0.2, 0.24) - soft, f);
      float lit = step(0.8, pick) * pane.x * pane.y * (0.3 + 0.7 * fract(pick * 91.7));
      vec3 tint = mix(vec3(1.0, 0.62, 0.28), vec3(0.9, 0.92, 1.0), step(0.95, pick));
      c += wall * mix(lit * tint, vec3(1.0, 0.66, 0.34) * 0.035, smoothstep(0.35, 0.9, wide)) * 0.6;
    }
    return c;
  }`;
