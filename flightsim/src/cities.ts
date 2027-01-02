// ICGC photo-textured 3D city models (3D Tiles 1.0/1.1, ContextCapture b3dm meshes in ECEF).
// One TilesRenderer per town, created when the camera comes near and disposed when it leaves.
// Each loaded tile is placed in the sim's UTM frame with its own linearised ECEF → UTM transform,
// so curvature and meridian convergence stay exact across a town (and across Barcelona's blocks).
import * as THREE from 'three';
import { TilesRenderer } from '3d-tiles-renderer';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { GLTFExtensionsPlugin } from '3d-tiles-renderer/plugins';
import { CLOUD_MAP_GLSL, cloudUniforms } from './clouds';
import { lite } from './device';
import { ecefToGeodetic, toUTM } from './geo';
import { geoidHeight } from './geoid';
import { LAMP_LIGHT_GLSL, lampUniforms } from './lamps';

const BASE = 'https://geoserveis.icgc.cat/servei/catalunya/ciutats/3dtiles/v1/';
const ROOT = `${BASE}tilesetV1.0.json`;
const ACTIVATE = 12_000; // load a town when the camera is this close to its edge (m)
const DEACTIVATE = 16_000;
/** Concurrent requests to ICGC: about the browser's HTTP/1.1 limit, so the nearest tiles go first. */
const MAX_DOWNLOADS = 8;
/** Memory for tiles, shared by all towns. Once it is full the library loads nothing more: low over Barcelona takes 0.3 GB. */
const CACHE_BYTES = lite ? 2.6e8 : 8e8;

const NAMES: Record<string, string> = {
  Rubi: 'Rubí', LloretdeMar: 'Lloret de Mar', Tarrega: 'Tàrrega', StaColomaFarners: 'Santa Coloma de Farners',
  LaBisbal: "La Bisbal d'Empordà", Vendrell: 'El Vendrell', Montornes: 'Montornès del Vallès',
  SantJoanDespi: 'Sant Joan Despí', RodaTer: 'Roda de Ter', Vallbona: 'Vallbona de les Monges',
  PinedaMar: 'Pineda de Mar', BorgesBlanques: 'Les Borges Blanques', StAdria: 'Sant Adrià de Besòs',
};

interface SphereJson {
  boundingVolume: { sphere: [number, number, number, number] };
  content?: { uri: string };
}

export interface City {
  name: string;
  year: string;
  url: string;
  /** Centre in the world frame and horizontal radius (m). */
  x: number;
  y: number;
  radius: number;
  ecef: [number, number, number];
  tiles: TilesRenderer | null;
}

/** ECEF → world frame (UTM relative to origin, Z = height above sea level). */
function ecefToWorld(origin: [number, number], X: number, Y: number, Z: number): [number, number, number] {
  const [lat, lon, h] = ecefToGeodetic(X, Y, Z);
  const [E, N] = toUTM(lat, lon);
  return [E - origin[0], N - origin[1], h - geoidHeight(lat, lon)];
}

/** Affine transform matching ecefToWorld to first order around an ECEF point. */
function placementAt(origin: [number, number], X: number, Y: number, Z: number): THREE.Matrix4 {
  const f0 = ecefToWorld(origin, X, Y, Z);
  const d = 2; // m; central differences, error ~ d²/R ≈ nothing
  const col = (dx: number, dy: number, dz: number) => {
    const a = ecefToWorld(origin, X + dx, Y + dy, Z + dz);
    const b = ecefToWorld(origin, X - dx, Y - dy, Z - dz);
    return [(a[0] - b[0]) / (2 * d), (a[1] - b[1]) / (2 * d), (a[2] - b[2]) / (2 * d)];
  };
  const cx = col(d, 0, 0), cy = col(0, d, 0), cz = col(0, 0, d);
  const m = new THREE.Matrix4().set(
    cx[0], cy[0], cz[0], 0,
    cx[1], cy[1], cz[1], 0,
    cx[2], cy[2], cz[2], 0,
    0, 0, 0, 1,
  );
  // Translation so that the centre maps exactly: t = f(c) − J·c.
  const jc = new THREE.Vector3(X, Y, Z).applyMatrix4(m);
  m.setPosition(f0[0] - jc.x, f0[1] - jc.y, f0[2] - jc.z);
  return m;
}

/**
 * Rotation + uniform scale nearest to placementAt (the tiles library needs a uniform scale on its
 * group to compute screen-space error). Used only for the town's culling/LOD frame.
 */
function groupFrameAt(origin: [number, number], X: number, Y: number, Z: number): THREE.Matrix4 {
  const pos = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
  placementAt(origin, X, Y, Z).decompose(pos, q, sc);
  q.normalize(); // the Jacobian is only nearly orthogonal (horizontal scale k ≠ vertical 1)
  const k = (sc.x + sc.y + sc.z) / 3;
  const m = new THREE.Matrix4().compose(new THREE.Vector3(), q, new THREE.Vector3(k, k, k));
  const f0 = ecefToWorld(origin, X, Y, Z);
  const c = new THREE.Vector3(X, Y, Z).applyMatrix4(m);
  return m.setPosition(f0[0] - c.x, f0[1] - c.y, f0[2] - c.z);
}

type CityUniforms = {
  uCities: { value: THREE.Vector4[] };
  uCityCount: { value: number };
  uCityMask: { value: THREE.Texture | null };
  uMaskRect: { value: THREE.Vector3 };
};

/** Coverage mask (terrain.ts): a top-down render of the city tiles around the camera. */
const MASK_SIZE = 2048; // texels
const MASK_HALF = 4000; // m; ~3.9 m per texel
/** Reduced copy read back to the CPU, so the terrain skips detail nobody can see under the meshes. */
const COVER_SIZE = 256; // ~31 m per texel

/**
 * Neighbouring meshes overlap (Barcelona's blocks, Sant Adrià, Badalona…) with the same ground a
 * metre apart, which z-fights; and a block often has only a coarse edge tile where its neighbour
 * has full detail. So each tile is pushed back in depth by an amount that grows with its geometric
 * error: finer tiles win wherever meshes overlap. Between equally fine tiles, the town whose centre
 * is nearest (relative to its radius) wins. Nothing is cut away, so there are no holes; the terrain
 * is pushed back further than any city tile.
 */
/** Light on level ground, 1 on a clear day (weather.ts): Barcelona's models are unlit. */
export const cityLight = { value: new THREE.Color(1, 1, 1) };
/** Lit windows, on walls only and not on the trees, which are part of the same mesh. From far away, their average. */
const WINDOWS_GLSL = /* glsl */ `
  float cityHash(vec2 p) {
    vec3 q = fract(vec3(p.xyx) * 0.1031);
    q += dot(q, q.yzx + 33.33);
    return fract((q.x + q.y) * q.z);
  }
  vec3 cityWindows(vec3 p, vec3 n, vec3 paint, vec2 dx, vec2 dy, float dz) {
    vec3 c = lampLight(p, paint) + floodLight(p, n, paint, false);
    float wall = smoothstep(0.4, 0.25, abs(n.z)) * smoothstep(1.12, 1.0, paint.g / max(max(paint.r, paint.b), 1e-3));
    if (wall <= 0.0) return c;
    // Along the wall, whichever way it faces, in steps of 15° so that a wall is all one.
    float a = floor(atan(n.y, n.x) / 0.2617994 + 0.5) * 0.2617994;
    vec2 along = vec2(-sin(a), cos(a));
    vec2 q = vec2(dot(p.xy, along) / 3.4, p.z / 3.3), cell = floor(q), f = abs(fract(q) - 0.5);
    float wide = max(max(abs(dot(dx, along)), abs(dot(dy, along))) / 3.4, dz / 3.3);
    float pick = cityHash(cell + floor(dot(p.xy, vec2(along.y, -along.x)) / 9.0) * 7.0);
    vec2 soft = vec2(0.03 + wide * 0.5);
    vec2 pane = smoothstep(vec2(0.2, 0.24) + soft, vec2(0.2, 0.24) - soft, f);
    float lit = step(0.8, pick) * pane.x * pane.y * (0.3 + 0.7 * fract(pick * 91.7));
    vec3 tint = mix(vec3(1.0, 0.62, 0.28), vec3(0.9, 0.92, 1.0), step(0.95, pick));
    return c + wall * mix(lit * tint, vec3(1.0, 0.66, 0.34) * 0.045, smoothstep(0.35, 0.9, wide)) * 1.3;
  }`;
export const CITY_MAX_BIAS = 25; // m; keep below the terrain's bias (terrain.ts)
function patchOwnership(material: THREE.Material, self: THREE.Vector3, shared: CityUniforms, geometricError: number): void {
  const unlit = (material as THREE.MeshBasicMaterial).isMeshBasicMaterial === true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, cloudUniforms, lampUniforms, { uCityLight: cityLight });
    shader.uniforms.uCities = shared.uCities;
    shader.uniforms.uCityCount = shared.uCityCount;
    shader.uniforms.uSelf = { value: self };
    shader.uniforms.uLodBias = { value: Math.min(CITY_MAX_BIAS - 3, 2.5 * geometricError) };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec4 uCities[40];\nuniform int uCityCount;\nuniform vec3 uSelf;\nuniform float uLodBias;\nvarying float vBias;\nvarying vec3 vCity;',
      )
      .replace(
        '#include <logdepthbuf_vertex>',
        `#include <logdepthbuf_vertex>
        {
          // Per vertex, so that the fragment shader leaves the depth alone (with a reversed depth
          // buffer) and the GPU can reject hidden pixels early.
          vCity = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vec2 cityPos = vCity.xy;
          float w = max(gl_Position.w, 1.0); // view depth
          float selfScore = distance(cityPos, uSelf.xy) / uSelf.z;
          vBias = uLodBias + 0.004 * w;
          for (int i = 0; i < 40; i++) {
            if (i >= uCityCount) break;
            vec4 c = uCities[i];
            if (distance(cityPos, c.xy) / c.z < selfScore - 1e-4) { vBias += 3.0; break; }
          }
          #ifdef USE_REVERSED_DEPTH_BUFFER
            gl_Position.z *= w / (w + vBias); // depth ≈ near / distance: same pixel, vBias metres further
          #endif
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBias;\nvarying vec3 vCity;\nuniform vec3 uCityLight;')
      .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>\n${CLOUD_MAP_GLSL}\n${LAMP_LIGHT_GLSL}\n${WINDOWS_GLSL}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 cityDx = dFdx(vCity), cityDy = dFdy(vCity), cityFace = cross(cityDx, cityDy);
        cityFace /= max(length(cityFace), 1e-9);
        diffuseColor.rgb *= 1.0 - 0.28 * uAtm[3].z;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.82, 0.88), uAtm[3].y * smoothstep(0.55, 0.9, abs(cityFace.z)) * 0.78);`)
      .replace('#include <opaque_fragment>', `{
          ${unlit ? 'outgoingLight *= uCityLight;' : ''}
          outgoingLight *= 1.0 - 0.58 * cloudShade(vCity);
          float night = lampsOn();
          if (night > 0.0) outgoingLight += night * cityWindows(vCity, cityFace, diffuseColor.rgb, cityDx.xy, cityDy.xy, abs(cityDx.z) + abs(cityDy.z));
        }
        #include <opaque_fragment>`)
      .replace(
        '#include <logdepthbuf_fragment>',
        `#if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
        gl_FragDepth = vIsPerspective == 0.0 ? gl_FragCoord.z : log2( vFragDepth + vBias ) * logDepthBufFC * 0.5;
        #endif`,
      );
  };
  material.customProgramCacheKey = () => (unlit ? 'city-unlit' : 'city-lit');
}

/**
 * Wireframe view: city meshes swap to one unlit, solid-colour material. Their own materials give
 * black lines: textured edges lie on the atlas's dark gutters, and the lit material derives normals
 * from screen-space derivatives, which are degenerate on lines.
 */
const WIRE_MATERIAL = new THREE.MeshBasicMaterial({ color: 0xffc870, wireframe: true, fog: true });
function setWire(scene: THREE.Object3D, on: boolean): void {
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (on && mesh.material !== WIRE_MATERIAL) {
      mesh.userData.material = mesh.material;
      mesh.material = WIRE_MATERIAL;
    } else if (!on && mesh.userData.material) {
      mesh.material = mesh.userData.material;
      delete mesh.userData.material;
    }
  });
}

/** Re-places each loaded tile with the transform linearised at its own centre. */
class PlacementPlugin {
  name = 'UTM_PLACEMENT';
  private groupInverse: THREE.Matrix4;
  constructor(
    private origin: [number, number],
    group: THREE.Matrix4,
    private self: THREE.Vector3,
    private shared: CityUniforms,
    private wireframe: () => boolean,
  ) {
    this.groupInverse = group.clone().invert();
  }
  processTileModel(scene: THREE.Object3D, tile: { boundingVolume?: { sphere?: number[] }; geometricError?: number }) {
    const s = tile.boundingVolume?.sphere;
    const e = scene.matrix.elements;
    const [X, Y, Z] = s ? s : [e[12], e[13], e[14]];
    const place = placementAt(this.origin, X, Y, Z);
    scene.matrix.premultiply(this.groupInverse.clone().multiply(place));
    scene.matrixAutoUpdate = false;
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m && 'map' in m) {
        (m as THREE.MeshBasicMaterial).fog = true;
        o.receiveShadow = true; // the aircraft's
        patchOwnership(m, this.self, this.shared, tile.geometricError ?? 0);
      }
    });
    if (this.wireframe()) setWire(scene, true);
  }
}

export class Cities extends THREE.Group {
  list: City[] = [];
  private _errorTarget = 6;
  /** Screen-space error target in pixels (lower = more detail). */
  get errorTarget() {
    return this._errorTarget;
  }
  set errorTarget(v: number) {
    this._errorTarget = v;
    for (const c of this.list) if (c.tiles) c.tiles.errorTarget = v;
  }
  private _wireframe = false;
  /** Draw only the triangle edges (key X). */
  get wireframe() {
    return this._wireframe;
  }
  set wireframe(v: boolean) {
    this._wireframe = v;
    for (const c of this.list)
      c.tiles?.forEachLoadedModel((scene) => setWire(scene, v));
  }
  private raycaster = new THREE.Raycaster();
  private down = new THREE.Vector3(0, 0, -1);
  private mask = new THREE.WebGLRenderTarget(MASK_SIZE, MASK_SIZE, {
    format: THREE.RedFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    generateMipmaps: false,
    depthBuffer: false,
  });
  private maskCam = new THREE.OrthographicCamera(-MASK_HALF, MASK_HALF, MASK_HALF, -MASK_HALF, 1, 20_000);
  private maskScene = new THREE.Scene();
  private maskCentre = new THREE.Vector2(Infinity, Infinity);
  private maskDirty = true;
  private cover = new THREE.WebGLRenderTarget(COVER_SIZE, COVER_SIZE, {
    minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, depthBuffer: false,
  });
  /** 1 only where every sample of the mask inside the texel is covered. */
  private coverQuad = new FullScreenQuad(
    new THREE.ShaderMaterial({
      uniforms: { tMask: { value: this.mask.texture } },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D tMask;
        void main() {
          ivec2 b = ivec2(gl_FragCoord.xy) * ${MASK_SIZE / COVER_SIZE};
          float m = 1.0;
          for (int y = 0; y < ${MASK_SIZE / COVER_SIZE}; y++)
            for (int x = 0; x < ${MASK_SIZE / COVER_SIZE}; x++) m = min(m, texelFetch(tMask, b + ivec2(x, y), 0).r);
          gl_FragColor = vec4(m);
        }`,
      depthTest: false, depthWrite: false,
    }),
  );
  private coverPixels = new Uint8Array(COVER_SIZE * COVER_SIZE * 4);
  /** Centre of the last copy read back; null = none. */
  private coverCentre: THREE.Vector2 | null = null;
  private coverBusy = false;
  private coverStale = false;
  private coverAt = 0;
  private markDirty = () => (this.maskDirty = true);
  constructor(
    private renderer: THREE.WebGLRenderer,
    private camera: THREE.PerspectiveCamera,
    private origin: [number, number],
    /** Shared with the terrain and city shaders: (x, y, radius, fade) of loaded towns. */
    private uniforms: CityUniforms,
  ) {
    super();
    (this.raycaster as THREE.Raycaster & { firstHitOnly: boolean }).firstHitOnly = true;
    this.maskScene.overrideMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff, side: THREE.DoubleSide, fog: false, depthTest: false, depthWrite: false,
    });
    uniforms.uCityMask.value = this.mask.texture;
  }

  async load(): Promise<void> {
    // Baked index (scripts/build-cities.mjs): one local JSON per town, far fewer requests.
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}cities/index.json`);
      if (res.ok) {
        const index: { file?: string; name?: string; tileset: string; sphere: [number, number, number, number] }[] =
          await res.json();
        for (const t of index) this.addTown(t.sphere, `${import.meta.env.BASE_URL}${t.tileset}`, t.file ?? '', t.name);
        return;
      }
    } catch {
      /* fall back to the live tileset */
    }
    const root = await (await fetch(ROOT)).json();
    const entries: { node: SphereJson; base: string; name?: string }[] = [];
    for (const c of root.root.children as SphereJson[]) {
      if (!c.content) continue;
      if (c.content.uri.endsWith('/tileset.json')) {
        // Barcelona: a nested tileset of blocks, each loaded on its own.
        const sub = `${BASE}${c.content.uri}`;
        const json = await (await fetch(sub)).json();
        const dir = sub.slice(0, sub.lastIndexOf('/') + 1);
        (json.root.children as SphereJson[]).forEach((b, i) =>
          entries.push({ node: b, base: dir, name: `Barcelona · ${i + 1}` }),
        );
      } else entries.push({ node: c, base: BASE });
    }
    for (const { node, base, name } of entries) {
      const uri = node.content!.uri;
      this.addTown(node.boundingVolume.sphere, `${base}${uri}`, uri.split('/').pop()!.replace(/\.json$/, ''), name);
    }
  }

  private addTown(sphere: [number, number, number, number], url: string, file: string, name?: string): void {
    const m = /^(\d{4})?\d*_?([A-Za-z]+)(?:_zona(\d))?/.exec(file);
    const key = m?.[2] ?? file;
    const [X, Y, Z, r] = sphere;
    const [x, y] = ecefToWorld(this.origin, X, Y, Z);
    this.list.push({
      name: name ?? `${NAMES[key] ?? key}${m?.[3] ? ` (${m[3]})` : ''}`,
      year: name ? '' : m?.[1] ?? '',
      url,
      x, y, radius: r,
      ecef: [X, Y, Z],
      tiles: null,
    });
  }

  private activate(c: City): void {
    const t = new TilesRenderer(c.url);
    // Culling and LOD run in a frame linearised at the town centre; tiles are re-placed exactly.
    const [X, Y, Z] = c.ecef;
    const g = groupFrameAt(this.origin, X, Y, Z);
    t.group.matrixAutoUpdate = false;
    t.group.matrix.copy(g);
    t.group.matrixWorldNeedsUpdate = true;
    // Barcelona's blocks are glTF with CESIUM_RTC centres.
    t.registerPlugin(new GLTFExtensionsPlugin({ rtc: true, metadata: false }));
    t.registerPlugin(new PlacementPlugin(this.origin, g, new THREE.Vector3(c.x, c.y, c.radius), this.uniforms, () => this._wireframe));
    // The download queue is shared by all towns.
    (t.downloadQueue as unknown as { maxJobsPerOrigin: number }).maxJobsPerOrigin = MAX_DOWNLOADS;
    t.lruCache.maxBytesSize = CACHE_BYTES;
    t.lruCache.minBytesSize = CACHE_BYTES * 0.8;
    t.errorTarget = this.errorTarget;
    t.setCamera(this.camera);
    t.setResolutionFromRenderer(this.camera, this.renderer);
    t.fetchOptions = { mode: 'cors' };
    for (const ev of ['tile-visibility-change', 'load-model', 'dispose-model'] as const) t.addEventListener(ev, this.markDirty);
    c.tiles = t;
    this.add(t.group);
  }

  private deactivate(c: City): void {
    if (!c.tiles) return;
    this.remove(c.tiles.group);
    c.tiles.dispose();
    c.tiles = null;
    this.maskDirty = true;
  }

  /** Loaded and drawn towns. */
  get active(): City[] {
    return this.list.filter((c) => c.tiles);
  }

  update(): void {
    const cam = this.camera.position;
    let n = 0;
    for (const c of this.list) {
      const d = Math.hypot(cam.x - c.x, cam.y - c.y) - c.radius;
      if (!c.tiles && d < ACTIVATE) this.activate(c);
      else if (c.tiles && d > DEACTIVATE) this.deactivate(c);
      if (c.tiles) {
        c.tiles.setResolutionFromRenderer(this.camera, this.renderer);
        c.tiles.update();
        if (n < this.uniforms.uCities.value.length) this.uniforms.uCities.value[n++].set(c.x, c.y, c.radius, 300);
      }
    }
    this.uniforms.uCityCount.value = n;
    this.updateMask(n > 0);
  }

  /** Re-renders the coverage mask when tiles appear or go, or when the camera nears its edge. */
  private updateMask(any: boolean): void {
    const rect = this.uniforms.uMaskRect.value;
    if (!any) {
      rect.z = 0;
      this.coverCentre = null;
      return;
    }
    if (this.coverStale && !this.coverBusy && performance.now() - this.coverAt > 400) this.readCover();
    const cam = this.camera.position;
    if (!this.maskDirty && this.maskCentre.distanceTo(new THREE.Vector2(cam.x, cam.y)) < MASK_HALF / 4) return;
    this.maskDirty = false;
    // Snap to whole texels so a moving camera doesn't make the mask edges shimmer.
    const texel = (2 * MASK_HALF) / MASK_SIZE;
    this.maskCentre.set(Math.round(cam.x / texel) * texel, Math.round(cam.y / texel) * texel);
    // Looking straight down: screen right = +x, up = +y, so texture uv maps directly onto world xy.
    this.maskCam.position.set(this.maskCentre.x, this.maskCentre.y, 10_000);
    this.maskCam.updateMatrixWorld();
    const r = this.renderer;
    const parent = this.parent;
    const clear = r.getClearColor(new THREE.Color());
    const alpha = r.getClearAlpha();
    const target = r.getRenderTarget();
    this.maskScene.add(this); // a Scene is needed for overrideMaterial; moved back below
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(this.mask);
    r.render(this.maskScene, this.maskCam);
    r.setRenderTarget(target);
    r.setClearColor(clear, alpha);
    parent?.add(this);
    rect.set(this.maskCentre.x, this.maskCentre.y, MASK_HALF);
    this.coverStale = true;
  }

  private readCover(): void {
    this.coverBusy = true;
    this.coverStale = false;
    this.coverAt = performance.now();
    const centre = this.maskCentre.clone();
    const r = this.renderer;
    const target = r.getRenderTarget();
    r.setRenderTarget(this.cover);
    this.coverQuad.render(r);
    r.setRenderTarget(target);
    r.readRenderTargetPixelsAsync(this.cover, 0, 0, COVER_SIZE, COVER_SIZE, this.coverPixels)
      .then(() => (this.coverCentre = centre), () => (this.coverCentre = null))
      .finally(() => (this.coverBusy = false));
  }

  /** Whether loaded meshes hide the ground everywhere in a world-frame rectangle. */
  covers(box: THREE.Box3): boolean {
    const c = this.coverCentre;
    if (!c || !this.visible) return false;
    const texel = (2 * MASK_HALF) / COVER_SIZE;
    const x0 = Math.floor((box.min.x - c.x + MASK_HALF) / texel), x1 = Math.floor((box.max.x - c.x + MASK_HALF) / texel);
    const y0 = Math.floor((box.min.y - c.y + MASK_HALF) / texel), y1 = Math.floor((box.max.y - c.y + MASK_HALF) / texel);
    if (x0 < 0 || y0 < 0 || x1 >= COVER_SIZE || y1 >= COVER_SIZE) return false;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) if (this.coverPixels[(y * COVER_SIZE + x) * 4] < 128) return false;
    return true;
  }

  /** Height of the city mesh under a world position, or null if none is loaded there. */
  heightAt(x: number, y: number): number | null {
    // Same ownership as the shaders: try the owning town first, then the others.
    const towns = this.list
      .filter((c) => c.tiles && Math.hypot(x - c.x, y - c.y) <= c.radius)
      .sort((a, b) => Math.hypot(x - a.x, y - a.y) / a.radius - Math.hypot(x - b.x, y - b.y) / b.radius);
    this.raycaster.set(new THREE.Vector3(x, y, 6000), this.down);
    this.raycaster.far = 8000;
    for (const c of towns) {
      const hit = this.raycaster.intersectObject(c.tiles!.group, true)[0];
      if (hit) return hit.point.z;
    }
    return null;
  }

  get stats() {
    let tiles = 0, loading = 0;
    for (const c of this.list) {
      if (!c.tiles) continue;
      tiles += c.tiles.visibleTiles.size;
      const st = (c.tiles as unknown as { stats: { downloading: number; parsing: number } }).stats;
      loading += st.downloading + st.parsing;
    }
    return { towns: this.active.length, tiles, loading };
  }
}
