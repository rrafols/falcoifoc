// The trees of a town without a 3D city, one by one (public/towns/<place>-trees.bin, from scripts/build-town.py), as in the combat game:
// with their leaves, with fewer and larger ones, and a picture of the first. Further away, those in the photo of the ground do.
import * as THREE from 'three';
import { CLOUD_MAP_GLSL, cloudUniforms } from './clouds';
import { LAMP_SUM_GLSL, lampUniforms } from './lamps';

/** How far each version is used (m). */
const UP_TO = [75, 230, 1400];
const MOST = [320, 2400, 20000];
/** The file is fetched when the camera is this near the trees (m). */
const NEAR = 4000;
/** Trees by squares of this side (m), to find those nearby. */
const SQUARE = 100;
/** The camera moves this far before they are chosen again (m). */
const AGAIN = 12;
/** Zoom level of the ground that is fine enough to put trees on, and how long they wait for it (s). */
const FINE = 16, PATIENCE = 4;
/** Of the file: squares of this side. */
const KM = 1000;
const { cos, sin, PI, sqrt, max, min, hypot } = Math;

/** Plane trees; nettle trees and others with thin crowns; round and dense ones; palms; pines; firs and mountain pines. */
interface Kind {
  /** Of the model: height, radius of the crown, where the crown begins (share of the height). */
  tall: number; wide: number; from: number;
  leaf: string[]; bark: string;
}
const KINDS: Kind[] = [
  { tall: 16, wide: 5, from: 0.3, leaf: ['#545d38', '#616a42', '#474f2f'], bark: '#9a9179' },
  { tall: 14, wide: 4.6, from: 0.28, leaf: ['#4c5836', '#59653f', '#40492d'], bark: '#7d776c' },
  { tall: 9, wide: 3, from: 0.24, leaf: ['#3d492b', '#485533', '#333d25'], bark: '#6b6054' },
  { tall: 12, wide: 2.8, from: 0.78, leaf: ['#525d38', '#606a44', '#454f2f'], bark: '#85735c' },
  { tall: 11, wide: 3.7, from: 0.42, leaf: ['#42502f', '#4e5c37', '#364428'], bark: '#6f5a49' },
  { tall: 11, wide: 2.5, from: 0.1, leaf: ['#34422c', '#3e4d33', '#2a3725'], bark: '#5f5248' },
];
/** Rows of the leaves' picture, two kinds in each. */
const ROWS = Math.ceil(KINDS.length / 2);
/** A sequence of its own for each model, so that they are the same every time. */
function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Sprays of leaves, one square for each kind. */
function leaves(): THREE.Texture {
  const S = 512, c = document.createElement('canvas'), pen = c.getContext('2d')!;
  c.width = S * 2;
  c.height = S * ROWS;
  KINDS.forEach((k, i) => {
    const r = dice(71 + i), ox = (i % 2) * S, oy = (i >> 1) * S;
    pen.save();
    pen.beginPath();
    pen.rect(ox, oy, S, S);
    pen.clip();
    pen.translate(ox, oy);
    pen.scale(S / 100, S / 100);
    if (i === 3) {
      // One frond, from the left to the right.
      for (let n = 0; n < 46; n++) {
        const t = n / 46, x = 4 + 90 * t, long = 30 * sin(PI * min(1, t * 0.86 + 0.16)) + 4;
        for (const s of [1, -1]) {
          pen.strokeStyle = k.leaf[Math.floor(r() * 3)];
          pen.lineWidth = 1.7;
          pen.beginPath();
          pen.moveTo(x, 50);
          pen.quadraticCurveTo(x + long * 0.35, 50 + s * long * 0.6, x + long * 0.55, 50 + s * long);
          pen.stroke();
        }
      }
      pen.strokeStyle = '#8a8350';
      pen.lineWidth = 2;
      pen.beginPath();
      pen.moveTo(0, 50);
      pen.lineTo(95, 50);
      pen.stroke();
    } else {
      pen.strokeStyle = k.bark;
      for (let n = 0; n < 7; n++) {
        const a = r() * 2 * PI;
        pen.lineWidth = 0.9;
        pen.beginPath();
        pen.moveTo(50, 50);
        pen.lineTo(50 + cos(a) * 36, 50 + sin(a) * 36);
        pen.stroke();
      }
      const size = [7.5, 5, 5.6, 0, 9, 9][i], count = [115, 200, 210, 0, 330, 360][i];
      for (let n = 0; n < count; n++) {
        const a = r() * 2 * PI, d = 43 * sqrt(r()) * (0.75 + 0.25 * sin(a * 3 + i)), q = size * (0.7 + 0.6 * r());
        pen.save();
        pen.translate(50 + cos(a) * d, 50 + sin(a) * d);
        pen.rotate(a + (r() - 0.5) * 2);
        pen.fillStyle = k.leaf[Math.floor(r() * 3)];
        pen.beginPath();
        if (i === 0) {
          // Five lobes.
          for (let j = 0; j <= 10; j++) {
            const b = (j / 10 - 0.5) * 1.5 * PI, m = j % 2 ? 0.55 : 1;
            pen.lineTo(cos(b) * q * m, sin(b) * q * m * 0.9);
          }
        } else pen.ellipse(0, 0, q, q * (i > 3 ? 0.13 : i === 1 ? 0.42 : 0.5), 0, 0, 2 * PI);
        pen.fill();
        pen.restore();
      }
    }
    pen.restore();
  });
  // Behind the leaves, their own colour: or the small copies would have dark edges.
  const image = pen.getImageData(0, 0, c.width, c.height), d = image.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] > 200) continue;
    const y = Math.floor(i / 4 / c.width), x = (i / 4) % c.width, k = new THREE.Color(KINDS[(x >= S ? 1 : 0) + 2 * Math.floor(y / S)].leaf[0]).getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace);
    d[i] = k.r * 255;
    d[i + 1] = k.g * 255;
    d[i + 2] = k.b * 255;
  }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer), c.width, c.height);
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** Triangles with a colour (its brightness is the light that gets there), and a place in the leaves' picture; wood has none (-1). */
class Shape {
  position: number[] = [];
  normal: number[] = [];
  colour: number[] = [];
  uv: number[] = [];
  index: number[] = [];
  corner(p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color, k: number, u: number, v: number): void {
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.colour.push(c.r * k, c.g * k, c.b * k);
    this.uv.push(u, v);
  }
  /** A branch, thinner towards its end. */
  wood(a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, sides: number, c: THREE.Color): void {
    const along = b.clone().sub(a).normalize(), x = new THREE.Vector3(1, 0, 0).cross(along).normalize(), y = along.clone().cross(x), o = this.position.length / 3;
    for (let i = 0; i <= sides; i++) {
      const t = (i / sides) * 2 * PI, n = x.clone().multiplyScalar(cos(t)).addScaledVector(y, sin(t));
      this.corner(a.clone().addScaledVector(n, ra), n, c, 1, -1, -1);
      this.corner(b.clone().addScaledVector(n, rb), n, c, 0.7, -1, -1);
    }
    for (let i = 0; i < sides; i++) this.index.push(o + 2 * i, o + 2 * i + 2, o + 2 * i + 1, o + 2 * i + 1, o + 2 * i + 2, o + 2 * i + 3);
  }
  /** A flat spray: its middle, two half sides, the way it takes the light. */
  card(at: THREE.Vector3, x: THREE.Vector3, y: THREE.Vector3, n: THREE.Vector3, kind: number, light: number): void {
    const o = this.position.length / 3, white = new THREE.Color(1, 1, 1);
    for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) this.corner(at.clone().addScaledVector(x, s).addScaledVector(y, t), n, white, light, ((kind % 2) + 0.5 + s * 0.49) / 2, ((kind >> 1) + 0.5 + t * 0.49) / ROWS);
    this.index.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    for (const [name, a, n] of [['position', this.position, 3], ['normal', this.normal, 3], ['color', this.colour, 3], ['uv', this.uv, 2]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(a, n));
    g.setIndex(this.index);
    return g;
  }
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A tree of a kind; `fine`: with all its leaves. */
function grow(kind: number, fine: boolean): THREE.BufferGeometry {
  const { tall, wide, from, bark } = KINDS[kind], s = new Shape(), r = dice(11 + kind), c = new THREE.Color(bark), sides = fine ? 7 : 4;
  const any = () => V(r() - 0.5, r() - 0.5, r() - 0.5).normalize();
  if (kind === 3) {
    const top = V(0.25, 0, tall * 0.84);
    s.wood(V(0, 0, -1.5), V(0.1, 0, tall * 0.45), 0.3, 0.22, sides, c);
    s.wood(V(0.1, 0, tall * 0.45), top, 0.22, 0.2, sides, c);
    const n = fine ? 34 : 15;
    for (let i = 0; i < n; i++) {
      // Two pieces each: up and out, then down.
      const a = i * 2.4, up = 1.15 - 1.75 * (i / n), out = V(cos(a), sin(a), 0), side = V(-sin(a), cos(a), 0), long = wide * 0.98, o = s.position.length / 3;
      const bend = (t: number) => top.clone().addScaledVector(out, long * t * cos(up * (1 - 0.3 * t))).add(V(0, 0, long * (t * sin(up) - 0.55 * t * t)));
      const light = 0.62 + 0.38 * (1 - i / n), half = fine ? 0.75 : 1.1, white = new THREE.Color(1, 1, 1);
      for (let j = 0; j <= 3; j++) for (const w of [-1, 1]) {
        const p = bend(j / 3).addScaledVector(side, w * half), nrm = V(out.x * 0.4, out.y * 0.4, 0.8).normalize();
        s.corner(p, nrm, white, light, (1 + 0.02 + (j / 3) * 0.96) / 2, (1 + 0.5 + w * 0.36) / ROWS);
      }
      for (let j = 0; j < 3; j++) s.index.push(o + 2 * j, o + 2 * j + 1, o + 2 * j + 2, o + 2 * j + 2, o + 2 * j + 1, o + 2 * j + 3);
    }
    return s.build();
  }
  if (kind === 5) {
    // Tier over tier, narrower and narrower, each hanging a little.
    s.wood(V(0, 0, -1.5), V(0, 0, tall * 0.97), 0.17, 0.02, sides, c);
    const tiers = fine ? 13 : 7;
    for (let i = 0; i < tiers; i++) {
      const t = i / tiers, z = tall * (from + (1 - from) * (t + 0.4 / tiers)), out = wide * (1 - t) ** 0.85 + 0.12, n = Math.round((fine ? 9 : 5) * (1 - 0.55 * t));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * 2 * PI + i * 1.9 + r() * 0.5, x = V(cos(a), sin(a), 0), half = out * (0.5 + 0.12 * r()), slope = -0.32 - 0.2 * r();
        const along = V(x.x, x.y, slope).normalize().multiplyScalar(half * 1.08), across = V(-x.y, x.x, 0.25 * (r() - 0.5)).multiplyScalar(max(half * 0.85, 0.35));
        s.card(V(x.x * half, x.y * half, z + slope * half * 0.5), along, across, V(x.x * 0.8, x.y * 0.8, 0.55).normalize(), kind, 0.6 + 0.4 * t);
        if (fine) s.card(V(x.x * half * 0.9, x.y * half * 0.9, z - 0.1), along, V(0, 0, half * 0.42), V(x.x, x.y, 0.3).normalize(), kind, 0.5 + 0.4 * t);
      }
    }
    return s.build();
  }
  const low = tall * from, mid = V(0, 0, (tall + low) / 2), half = (tall - low) / 2, fork = tall * [0.27, 0.26, 0.22, 0, 0.45][kind], girth = [0.3, 0.22, 0.14, 0, 0.19][kind];
  s.wood(V(0, 0, -1.5), V(0.08, 0.05, fork), girth, girth * 0.72, sides, c);
  // Boughs: masses of leaves over the shape of the crown, each on its limb.
  const boughs = [15, 17, 12, 0, 13][kind], golden = PI * (3 - sqrt(5)), sprays = (fine ? [30, 26, 24, 0, 24] : [6, 6, 6, 0, 6])[kind], size = [1.15, 0.95, 0.75, 0, 0.95][kind] * (fine ? 1 : 1.75);
  for (let b = 0; b < boughs; b++) {
    const z = 1 - (2 * b + 1) / boughs, a = b * golden + r() * 0.7, flat = sqrt(1 - z * z), out = V(cos(a) * flat, sin(a) * flat, z), far = 0.56 + 0.16 * r();
    // The crown is widest below its middle.
    const at = V(out.x * wide * far, out.y * wide * far, mid.z + z * half * 0.68 - half * 0.06);
    if (fine ? b % 2 === 0 || z < 0 : b % 4 === 0) s.wood(V(0.06, 0.04, fork * (0.8 + 0.2 * r())), at, girth * 0.42, 0.03, fine ? 5 : 3, c);
    const mass = V(wide * 0.42, wide * 0.42, half * 0.34);
    for (let i = 0; i < sprays; i++) {
      const d = any().multiplyScalar(0.55 + 0.45 * r()), p = at.clone().add(d.clone().multiply(mass)), open = V(p.x / wide, p.y / wide, (p.z - mid.z) / half);
      // Lit as the whole crown is, and a little as its bough.
      const n = open.clone().multiplyScalar(0.75).addScaledVector(d, 0.45).add(V(0, 0, 0.25)).normalize(), deep = min(1, open.length());
      const face = n.clone().multiplyScalar(0.6).add(any()).normalize(), x = V(-face.y, face.x, 0.01).normalize(), y = face.clone().cross(x), q = size * (0.75 + 0.5 * r());
      const turn = r() * PI, x1 = x.clone().multiplyScalar(cos(turn) * q).addScaledVector(y, sin(turn) * q), y1 = x.clone().multiplyScalar(-sin(turn) * q).addScaledVector(y, cos(turn) * q);
      s.card(p, x1, y1, n, kind, (0.3 + 0.7 * deep ** 1.6) * (0.72 + 0.28 * THREE.MathUtils.clamp(open.z * 0.5 + 0.5, 0, 1)));
    }
  }
  return s.build();
}

/** Of the pictures of whole trees: from four heights (0, 30, 60 and 90 degrees), a row for each kind. */
const VIEWS = 4, PICTURE = 256;
/** Half the side of the square that a picture shows (m). */
const frame = (k: Kind) => max(k.tall / 2, k.wide) * 1.12;
/** Same test for the leaves at any size: what the small copies lose, they get back. */
const ALPHA = /* glsl */ `float treeAlpha(float a, vec2 uv, float side) { return a * (1.0 + 0.22 * max(0.0, 0.5 * log2(max(dot(dFdx(uv * side), dFdx(uv * side)), dot(dFdy(uv * side), dFdy(uv * side))) + 1e-6))); }`;

function photograph(renderer: THREE.WebGLRenderer, models: THREE.BufferGeometry[], map: THREE.Texture): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(PICTURE * VIEWS, PICTURE * KINDS.length, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4 });
  const material = new THREE.ShaderMaterial({
    uniforms: { map: { value: map } }, side: THREE.DoubleSide, vertexColors: true,
    vertexShader: 'varying vec2 vAt; varying vec3 vC;\nvoid main() { vAt = uv; vC = color; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    // Square roots, or eight bits would not do for the dark.
    fragmentShader: 'uniform sampler2D map; varying vec2 vAt; varying vec3 vC;\nvoid main() { vec4 c = vec4(1.0); if (vAt.x >= 0.0) { c = texture2D(map, vAt); if (c.a < 0.45) discard; } gl_FragColor = vec4(sqrt(c.rgb * vC), 1.0); }',
  });
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(), mesh = new THREE.Mesh(models[0], material);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const was = renderer.getRenderTarget(), clear = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha(), auto = renderer.autoClear;
  renderer.setRenderTarget(target);
  renderer.autoClear = false;
  KINDS.forEach((k, i) => {
    const f = frame(k), green = new THREE.Color(k.leaf[0]);
    mesh.geometry = models[i];
    renderer.setClearColor(new THREE.Color(sqrt(green.r) * 0.75, sqrt(green.g) * 0.75, sqrt(green.b) * 0.75), 0);
    for (let v = 0; v < VIEWS; v++) {
      const e = (v / (VIEWS - 1)) * (PI / 2);
      [camera.left, camera.right, camera.top, camera.bottom, camera.near, camera.far] = [-f, f, f, -f, 1, 200];
      camera.up.set(sin(e) > 0.99 ? 0 : 0, sin(e) > 0.99 ? 1 : 0, sin(e) > 0.99 ? 0 : 1);
      camera.position.set(0, -cos(e) * 100, k.tall / 2 + sin(e) * 100);
      camera.lookAt(0, 0, k.tall / 2);
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      target.viewport.set(v * PICTURE, i * PICTURE, PICTURE, PICTURE);
      target.scissor.copy(target.viewport);
      target.scissorTest = true;
      renderer.setRenderTarget(target);
      renderer.clear();
      renderer.render(scene, camera);
    }
  });
  target.scissorTest = false;
  target.viewport.set(0, 0, target.width, target.height);
  renderer.setRenderTarget(was);
  renderer.setClearColor(clear, alpha);
  renderer.autoClear = auto;
  material.dispose();
  return target;
}

const uTime = { value: 0 }, uShare = { value: 1 };
const FADE = /* glsl */ `
  float dots = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  if (vFade <= dots) discard;`;
/**
 * A crown is not lit all over alike: little of the sky gets under it and between it and its neighbours, the side of the sun
 * stands out against the other, and leaves with the sun behind them glow yellow.
 */
const CROWN_LIGHT = /* glsl */ `
  if (vWood < 0.5) {
    vec3 sunlight = directionalLights[0].color, way = normalize(vWay);
    float up = clamp(vHigh, 0.0, 1.0), open = mix(0.3, 1.0, up * up * (3.0 - 2.0 * up)), side = dot(normalize(vFacing), SUN_DIR);
    float behind = pow(clamp(dot(way, SUN_DIR) * 0.5 + 0.5, 0.0, 1.0), 5.0) * smoothstep(-0.9, 0.3, side) * smoothstep(0.25, 0.95, up);
    vec3 warm = mix(vec3(1.0), vec3(1.16, 1.05, 0.72), DAYLIGHT * (1.0 - vSnow));
    outgoingLight = reflectedLight.directDiffuse * warm * 1.45 * mix(0.45, 1.0, up) + reflectedLight.indirectDiffuse * open * mix(0.62, 0.95, smoothstep(-0.7, 0.8, side))
      + diffuseColor.rgb * sunlight * vec3(0.5, 0.42, 0.12) * behind * (1.0 - vSnow) + totalEmissiveRadiance;
  }
  outgoingLight *= 1.0 - 0.58 * cloudShade(vWay + cameraPosition);
  #include <opaque_fragment>`;

function dress(level: number, map: THREE.Texture): THREE.MeshLambertMaterial {
  const far = level === 2, m = new THREE.MeshLambertMaterial({ map, vertexColors: !far, side: THREE.DoubleSide, alphaTest: 0.45 });
  m.alphaToCoverage = true;
  m.customProgramCacheKey = () => `tree ${level}`;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, cloudUniforms, { uLamps: lampUniforms.uLamps, uTreeTime: uTime, uTreeShare: uShare });
    const edge = (v: number) => `(${v.toFixed(1)} * uTreeShare)`;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        #include <fog_pars_fragment>
        ${LAMP_SUM_GLSL}
        uniform float uTreeTime, uTreeShare; varying mediump float vFade, vWood, vSnow; varying mediump vec3 vLamp, vTint; varying mediump float vHigh; varying vec3 vWay, vFacing;
        ${far ? 'attribute vec4 place, form;' : ''}`)
      .replace('#include <fog_pars_vertex>', '')
      .replace('#include <beginnormal_vertex>', far ? /* glsl */ `
        // Turned to the camera; the picture of the height that it is seen from.
        vec3 middle = place.xyz + vec3(0.0, 0.0, form.x * 0.5), to = normalize(cameraPosition - (modelMatrix * vec4(middle, 1.0)).xyz);
        float e = asin(clamp(to.z, 0.0, 1.0)) / 1.5707963, view = clamp(floor(e * 3.0 + 0.2 + 0.6 * fract(place.w * 7.31)), 0.0, 3.0);
        vec3 right = normalize(vec3(-to.y, to.x, 1e-5)), above = cross(to, right);
        float slant = clamp(to.z, 0.0, 1.0), wide = form.y, high = sqrt((1.0 - slant * slant) * form.z * form.z + slant * slant * form.y * form.y);
        vec3 objectNormal = normalize(right * position.x * 1.3 + above * position.y * 1.3 + to * 0.55 + vec3(0.0, 0.0, 0.3));` : /* glsl */ `
        vec3 objectNormal = normal;`)
      .replace('#include <begin_vertex>', far ? /* glsl */ `
        vec3 transformed = middle + right * position.x * wide * (fract(place.w * 13.7) > 0.5 ? 1.0 : -1.0) + above * position.y * high;
        vec3 foot = (modelMatrix * vec4(place.xyz, 1.0)).xyz, spot = foot + vec3(0.0, 0.0, form.x * 0.4);
        vMapUv = vec2((view + 0.5 + position.x * 0.5) / ${VIEWS.toFixed(1)}, (form.w + 0.5 + position.y * 0.5) / ${KINDS.length.toFixed(1)});
        vWood = 0.0;
        float luck = place.w;` : /* glsl */ `
        vec3 transformed = position;
        vec3 foot = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz, spot = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
        vWood = uv.x < 0.0 ? 1.0 : 0.0;
        float luck = fract(dot(instanceMatrix[0].xy, vec2(13.7, 31.1)));
        // Air among the leaves.
        if (vWood < 0.5) transformed += 0.07 * sin(uTreeTime * vec3(1.3, 1.7, 2.1) + position.yzx * 1.4 + luck * 40.0) * smoothstep(2.0, 9.0, position.z);`)
      .replace('#include <fog_vertex>', /* glsl */ `#include <fog_vertex>
        float away = distance(foot + vec3(0.0, 0.0, 8.0), cameraPosition);
        vFade = smoothstep(${edge(UP_TO[level])}, ${edge(UP_TO[level] * 0.88)}, away) ${level && UP_TO[level - 1] ? `* smoothstep(${edge(UP_TO[level - 1] * 0.86)}, ${edge(UP_TO[level - 1] * 0.9)}, away)` : ''};
        vSnow = uAtm[3].y * smoothstep(0.1, 0.8, objectNormal.z);
        float night = smoothstep(0.75, 0.5, uAtm[4].x);
        vLamp = night > 0.0 ? night * vec3(0.3, 0.2, 0.1) * lampSum(vec3(spot.xy, foot.z + (spot.z - foot.z) * 0.75)) : vec3(0.0);
        // No two of quite the same green, nor as light.
        vTint = mix(vec3(0.8, 0.9, 0.84), vec3(1.2, 1.08, 0.86), luck) * (0.78 + 0.44 * fract(luck * 17.31));
        vec3 here = ${far ? '(modelMatrix * vec4(transformed, 1.0)).xyz' : 'spot'};
        vHigh = (here.z - foot.z) / ${far ? 'form.x' : 'max(length(instanceMatrix[2].xyz) * 12.0, 1.0)'};
        vWay = here - cameraPosition;
        vFacing = ${far ? 'objectNormal' : 'mat3(instanceMatrix) * objectNormal'};`);
    if (far) shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', '');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying mediump float vFade, vWood, vSnow; varying mediump vec3 vLamp, vTint; varying mediump float vHigh; varying vec3 vWay, vFacing;\n${ALPHA}`)
      .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${CLOUD_MAP_GLSL}`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>${FADE}`)
      .replace('#include <map_fragment>', /* glsl */ `
        if (vWood < 0.5) {
          vec4 leaf = texture2D(map, vMapUv);
          ${far ? 'leaf.rgb *= leaf.rgb;' : ''}
          leaf.a = treeAlpha(leaf.a, vMapUv, ${far ? (PICTURE * VIEWS).toFixed(1) : 'float(textureSize(map, 0).x)'});
          diffuseColor *= leaf;
        }
        diffuseColor.rgb = mix(diffuseColor.rgb * vTint, vec3(0.78, 0.82, 0.88), vSnow * 0.7);`)
      // Both sides of a leaf are lit as the crown is.
      .replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal), nonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * vLamp * 1.1;')
      .replace('#include <opaque_fragment>', CROWN_LIGHT);
  };
  return m;
}

export class Trees extends THREE.Group {
  private squares = new Map<number, number[]>();
  private at = new Float32Array();
  private kinds = new Uint8Array();
  private state: 'idle' | 'loading' | 'ready' = 'idle';
  private retryAt = 0;
  private near: THREE.InstancedMesh[][] = [];
  private far: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.MeshLambertMaterial> | null = null;
  private chosen = new THREE.Vector3(Infinity, 0, 0);
  private _wireframe = false;
  /** Heights from the ground that is drawn; NaN until they are needed. */
  private seen = new Float32Array();
  private crowd = 1;
  /** Of each square, how fine the ground was that its trees were put on, and since when (s). */
  private stood = new Map<number, { zoom: number; since: number }>();
  private looked = 0;

  /** `middle`: about it, UTM (m), and how far from it they go. `heightAt`: of the ground, and `zoomAt`: how fine it is there so far. */
  constructor(private renderer: THREE.WebGLRenderer, private url: string, private middle: [number, number], private radius: number, private origin: [number, number], private heightAt: (x: number, y: number) => number | null, private zoomAt: (x: number, y: number) => number) {
    super();
  }
  get wireframe(): boolean {
    return this._wireframe;
  }
  set wireframe(v: boolean) {
    this._wireframe = v;
    for (const m of [...this.near.flat(), ...(this.far ? [this.far] : [])]) (m.material as THREE.MeshLambertMaterial).wireframe = v;
  }
  private async load(): Promise<void> {
    const res = await fetch(this.url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const file = await new Response(res.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    const [squares] = new Int32Array(file, 0, 1), list = new Int32Array(file, 4, squares * 3);
    let count = 0, o = 4 + squares * 12;
    for (let q = 0; q < squares; q++) count += list[q * 3 + 2];
    const x = new Uint16Array(file, o, count), y = new Uint16Array(file, (o += count * 2), count), tall = new Uint8Array(file, (o += count * 2), count), wide = new Uint8Array(file, (o += count), count);
    this.kinds = new Uint8Array(file, o + count, count);
    this.at = new Float32Array(count * 4);
    this.seen = new Float32Array(count).fill(NaN);
    for (let q = 0, i = 0; q < squares; q++) for (const end = i + list[q * 3 + 2]; i < end; i++) {
      const px = list[q * 3] * KM - this.origin[0] + x[i] / 50, py = list[q * 3 + 1] * KM - this.origin[1] + y[i] / 50, k = this.key(Math.floor(px / SQUARE), Math.floor(py / SQUARE)), near = this.squares.get(k);
      this.at.set([px, py, tall[i] / 5, wide[i] / 10], i * 4);
      if (near) near.push(i);
      else this.squares.set(k, [i]);
    }
    this.plant();
  }
  private plant(): void {
    const whole = KINDS.map((_, k) => grow(k, true)), plain = KINDS.map((_, k) => grow(k, false)), sheet = leaves();
    const album = photograph(this.renderer, whole, sheet);
    this.near = [whole, plain].map((shapes, level) => {
      const material = dress(level, sheet);
      return shapes.map((g) => {
        const mesh = new THREE.InstancedMesh(g, material, MOST[level]);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.count = 0;
        this.add(mesh);
        return mesh;
      });
    });
    const g = new THREE.InstancedBufferGeometry(), square = new THREE.PlaneGeometry(2, 2);
    g.index = square.index;
    for (const name of ['position', 'normal', 'uv']) g.setAttribute(name, square.getAttribute(name));
    for (const name of ['place', 'form']) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(MOST[2] * 4), 4).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = 0;
    this.far = new THREE.Mesh(g, dress(2, album.texture));
    this.far.frustumCulled = false;
    this.add(this.far);
  }
  private key(i: number, j: number): number {
    return (i + 5000) * 10000 + j + 5000;
  }
  /** Height of the ground for a tree; far below where it is a rock face, that the scan's trees only hang over. */
  private standAt(x: number, y: number): number {
    const h = (a: number, b: number) => this.heightAt(x + a, y + b) ?? NaN, z = h(0, 0), steep = hypot(h(3, 0) - h(-3, 0), h(0, 3) - h(0, -3)) / 6;
    return steep > 1.75 ? -900 : z - 0.15 - min(1, steep) * 0.35;
  }
  /**
   * Whether the ground of a square is good enough to put trees on. While it loads it is coarse, and they would hang in the
   * air or sink; if it gets no finer in a few seconds, it is as good as it gets. They are put on it again when it changes.
   */
  private stands(i: number, j: number, key: number, seconds: number): boolean {
    const zoom = this.zoomAt((i + 0.5) * SQUARE, (j + 0.5) * SQUARE), known = this.stood.get(key);
    if (known?.zoom !== zoom) {
      this.stood.set(key, { zoom, since: seconds });
      for (const t of this.squares.get(key) ?? []) this.seen[t] = NaN;
    }
    return zoom >= FINE || seconds - (known?.zoom === zoom ? known.since : seconds) > PATIENCE;
  }
  /** `share`: of the distance they are seen at, when the computer can't keep up. */
  update(camera: THREE.PerspectiveCamera, share: number): void {
    const eye = camera.position, seconds = performance.now() / 1000, off = hypot(eye.x + this.origin[0] - this.middle[0], eye.y + this.origin[1] - this.middle[1]) - this.radius;
    if (this.state === 'idle' && off < NEAR && seconds > this.retryAt) {
      this.state = 'loading';
      this.load().then(
        () => (this.state = 'ready'),
        (err) => {
          console.warn('Trees unavailable', err);
          this.state = 'idle';
          this.retryAt = performance.now() / 1000 + 60;
        },
      );
    }
    if (this.state !== 'ready' || !this.far) return;
    const reach = UP_TO[2] * share, near = off < reach;
    for (const m of this.children) m.visible = near && m.userData.some;
    if (!near) return;
    uTime.value = seconds % 1000;
    if (uShare.value !== share) {
      uShare.value = share;
      this.chosen.x = Infinity;
    }
    // The ground gets finer even if the camera stays.
    if (eye.distanceTo(this.chosen) < AGAIN && seconds - this.looked < 0.5) return;
    this.looked = seconds;
    this.chosen.copy(eye);
    this.position.copy(eye);
    const counts = this.near.map(() => KINDS.map(() => 0)), place = this.far.geometry.getAttribute('place') as THREE.InstancedBufferAttribute, form = this.far.geometry.getAttribute('form') as THREE.InstancedBufferAttribute;
    let pictures = 0, inReach = 0;
    const i0 = Math.floor((eye.x - reach) / SQUARE), i1 = Math.floor((eye.x + reach) / SQUARE), j0 = Math.floor((eye.y - reach) / SQUARE), j1 = Math.floor((eye.y + reach) / SQUARE);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const square = this.key(i, j), here = this.squares.get(square);
      if (!here || !this.stands(i, j, square, seconds)) continue;
      for (const t of here) {
        const o = t * 4, x = this.at[o], y = this.at[o + 1], tall = this.at[o + 2], wide = this.at[o + 3], dx = x - eye.x, dy = y - eye.y;
        if (dx * dx + dy * dy > (reach + AGAIN) ** 2) continue;
        if (!(this.seen[t] > -1e3) || dx * dx + dy * dy < 200 ** 2) this.seen[t] = this.standAt(x, y);
        const z = this.seen[t];
        if (!(z > -900)) continue;
        const dz = z - eye.z, d = Math.hypot(dx, dy, dz + 8), kind = this.kinds[t], k = KINDS[kind];
        if (d > reach + AGAIN) continue;
        const up = tall / k.tall, out = wide / k.wide, a = t * 2.399, c = cos(a) * out, s = sin(a) * out;
        // While the camera moves on, a tree may need the version next to its own: it is in both, and the shader hides one.
        for (let level = 0; level < 2; level++) {
          if (d > UP_TO[level] * share + AGAIN || (level && d < UP_TO[level - 1] * share * 0.86 - AGAIN)) continue;
          const mesh = this.near[level][kind], m = counts[level][kind];
          if (m >= MOST[level]) continue;
          (mesh.instanceMatrix.array as Float32Array).set([c, s, 0, 0, -s, c, 0, 0, 0, 0, up, 0, dx, dy, dz, 1], m * 16);
          counts[level][kind]++;
        }
        if (d < UP_TO[1] * share * 0.86 - AGAIN) continue;
        // In woods there are more than can be drawn: a fair share of them, but for those close by.
        inReach++;
        if (pictures >= MOST[2] || (this.crowd < 1 && d > 300 && (t * 0.754877) % 1 > this.crowd)) continue;
        const f = frame(k) * (this.crowd < 1 && d > 300 ? min(1.35, 1 / sqrt(this.crowd)) : 1);
        (place.array as Float32Array).set([dx, dy, dz, (t * 0.618034) % 1], pictures * 4);
        (form.array as Float32Array).set([tall, f * out, f * up, kind], pictures++ * 4);
      }
    }
    this.crowd = min(1, (MOST[2] * 0.94) / max(1, inReach));
    const send = (q: THREE.InstancedBufferAttribute, n: number) => {
      q.clearUpdateRanges();
      q.addUpdateRange(0, n * q.itemSize);
      q.needsUpdate = true;
    };
    this.near.forEach((meshes, level) => meshes.forEach((mesh, kind) => {
      mesh.count = counts[level][kind];
      mesh.visible = mesh.userData.some = mesh.count > 0;
      if (mesh.count) send(mesh.instanceMatrix, mesh.count);
    }));
    this.far.geometry.instanceCount = pictures;
    this.far.visible = this.far.userData.some = pictures > 0;
    if (pictures) {
      send(place, pictures);
      send(form, pictures);
    }
  }
  /** Trees and triangles in the last picture, for tests. */
  get drawn(): { trees: number[]; triangles: number } {
    const trees = [...this.near.map((l) => l.reduce((n, m) => n + m.count, 0)), this.far?.geometry.instanceCount ?? 0];
    return { trees, triangles: this.near.flat().reduce((n, m) => n + (m.count * m.geometry.index!.count) / 3, 0) + trees[2] * 2 };
  }
}
