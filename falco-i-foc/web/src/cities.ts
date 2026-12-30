// ICGC photo-textured 3D city models (3D Tiles 1.0/1.1, ContextCapture b3dm meshes in ECEF).
// One TilesRenderer per town, created when the camera comes near and disposed when it leaves.
// Each loaded tile is placed in the sim's UTM frame with its own linearised ECEF → UTM transform,
// so curvature and meridian convergence stay exact across a town (and across Barcelona's blocks).
import * as THREE from 'three';
import { CITY_LIGHTS_GLSL, floodUniforms, nearLamps } from './citylights';
import { TilesRenderer } from '3d-tiles-renderer';
import { GLTFExtensionsPlugin } from '3d-tiles-renderer/plugins';
import { ecefToGeodetic, toUTM } from './geo';
import { geoidHeight } from './geoid';
import { BURN_GLSL, Burns } from './burns';
import { RUIN_GLSL, Ruins } from './ruins';
import { packTexture } from './citypack';
import { CLOUD_MAP_GLSL, cloudUniforms } from './clouds';
import { lite } from './device';
import { landsAt } from './fall';
import { CityMap, type Patch, patchOf } from './citymap';
import { GONE_GLSL, goneIn, goneUniforms } from './landmarks';
import { TREE_FRAGMENT_GLSL, TREE_VERTEX_GLSL, treeUniforms, type Trees } from './trees';
import type { PackedCities } from './packed/plugin';
import { forgetUpload, freeAfterUpload, uploadSoon } from './uploads';

const BASE = 'https://geoserveis.icgc.cat/servei/catalunya/ciutats/3dtiles/v1/';
const ROOT = `${BASE}tilesetV1.0.json`;
/** A trial: no city tiles but those of local-data/packed/. */
const PACKED_ONLY = import.meta.env.MODE === 'packed-only';
const ACTIVATE = 12_000; // load a town when the camera is this close to its edge (m)
const DEACTIVATE = 16_000;
/** Concurrent requests to ICGC: about the browser's HTTP/1.1 limit, so the nearest tiles go first. */
const MAX_DOWNLOADS = 8;

/**
 * The baked index (scripts/build-city-index.mjs) has short addresses, cities/barcelona-4/Data/…:
 * this sends them to the server that has the files, `source` in cities/index.json.
 */
class SourcePlugin {
  name = 'CITY_SOURCE';
  constructor(private from: string, private to: string) {}
  preprocessURL(url: string): string {
    return url.startsWith(this.from) ? this.to + url.slice(this.from.length) : url;
  }
}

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
  /** Folder of its tiles on the server that has them; missing without the baked index. */
  source?: { from: string; to: string };
  /** Centre in the world frame and horizontal radius (m). */
  x: number;
  y: number;
  radius: number;
  ecef: [number, number, number];
  tiles: TilesRenderer | null;
  /** When it last chose its tiles (ms). */
  chosenAt: number;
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

/** What is kept loaded whatever the camera looks at, so that turning round never shows coarse blocks. */
export interface Preload {
  /** Centre (world frame, m) and radius of the area kept at `detail` metres of error. */
  x: number;
  y: number;
  radius: number;
  detail: number;
  /** Around the aircraft: finer. */
  near: THREE.Vector3;
  nearRadius: number;
  nearDetail: number;
}

/** Asks the tiles library for the tiles of a `Preload`, on top of what the camera needs. */
class PreloadPlugin {
  private spots = new WeakMap<object, [number, number, number, number]>();
  private at = new THREE.Vector3();
  /** `coarse`: metres of error that nobody can see from a metre away from the camera, `eye`. */
  constructor(private group: THREE.Matrix4, private wanted: () => Preload | null, private errorTarget: () => number, private eye: THREE.Vector3, private coarse: () => number) {}
  calculateTileViewError(tile: { boundingVolume?: { sphere?: number[] }; geometricError: number }, target: { inView: boolean; error: number; distance: number }): boolean {
    const p = this.wanted(), s = tile.boundingVolume?.sphere;
    if (!p || !s) return false;
    let spot = this.spots.get(tile);
    if (!spot) {
      this.at.set(s[0], s[1], s[2]).applyMatrix4(this.group);
      this.spots.set(tile, (spot = [this.at.x, this.at.y, s[3], this.at.z]));
    }
    const near = Math.hypot(spot[0] - p.near.x, spot[1] - p.near.y) - spot[2];
    const detail = near < p.nearRadius ? p.nearDetail : Math.hypot(spot[0] - p.x, spot[1] - p.y) - spot[2] < p.radius ? p.detail : 0;
    if (!detail) return false;
    // As fine all round as what is looked at, but no finer: farther away it would only cost time to draw. Finer ones that have been loaded stay in memory.
    const enough = Math.max(detail, (Math.hypot(spot[0] - this.eye.x, spot[1] - this.eye.y, spot[3] - this.eye.z) - spot[2]) * this.coarse() * 0.9);
    target.inView = true;
    // Refined while its own error is above the one wanted.
    target.error = tile.geometricError > enough * 1.01 ? this.errorTarget() * 1.01 : 0;
    target.distance = Math.max(0, near);
    return true;
  }
}

/** Memory for tiles, shared by all towns; the library's 0.4 GB also stops loading once it is full. */
const CACHE_BYTES = lite ? 2.6e8 : 1.6e9;
type CityUniforms = {
  uCities: { value: THREE.Vector4[] };
  uCityCount: { value: number };
  uCityCover: { value: THREE.Texture | null };
  uCoverRect: { value: THREE.Vector3 };
};

/** How much the slope of each triangle counts in its light, 0..1. */
const FACE_SHADING = 0.2;

/** The meshes include patches of sea with sharp edges: below this height (m) the terrain's own water shows. */
const SEA_CUT = 1.1;
/**
 * Neighbouring meshes overlap (Barcelona's blocks, Sant Adrià, Badalona…) with the same ground a
 * metre apart, which z-fights; and a block often has only a coarse edge tile where its neighbour
 * has full detail. So each tile is pushed back in depth by an amount that grows with its geometric
 * error: finer tiles win wherever meshes overlap. Between equally fine tiles, the town whose centre
 * is nearest (relative to its radius) wins. Nothing is cut away, so there are no holes; the terrain
 * is pushed back further than any city tile.
 */
export const CITY_MAX_BIAS = 25; // m; keep below the terrain's bias (terrain.ts)
function patchOwnership(material: THREE.Material, self: THREE.Vector3, shared: CityUniforms, geometricError: number, burns: Burns, ruins: Ruins, pressed: boolean, holes: boolean): void {
  // Only where something may be cut away: what is solid lets the GPU skip whatever stands behind it.
  const cut = () => {
    if (material.defines?.CITY_HOLES) return;
    material.defines = { ...material.defines, CITY_HOLES: 1 };
    material.needsUpdate = true;
  };
  if (holes) cut();
  burns.rowOf(material).used = cut;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCities = shared.uCities;
    shader.uniforms.uCityCount = shared.uCityCount;
    shader.uniforms.uSelf = { value: self };
    Object.assign(shader.uniforms, floodUniforms, cloudUniforms, ruins.uniforms, treeUniforms, goneUniforms);
    shader.uniforms.uLamps = nearLamps;
    shader.uniforms.uBurns = burns.uniform;
    shader.uniforms.uBurnRow = burns.rowOf(material);
    shader.uniforms.uLodBias = { value: Math.min(CITY_MAX_BIAS - 3, 2.5 * geometricError) };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform vec4 uCities[40];\nuniform int uCityCount;\nuniform vec3 uSelf;\nuniform float uLodBias;\nvarying float vBias;\nvarying vec3 vCity;' + (pressed ? TREE_VERTEX_GLSL : ''),
      )
      .replace('#include <begin_vertex>', pressed ? `#include <begin_vertex>
        // Lumps where our own trees stand (trees.ts) go down to the street.
        float treeless = treeNear((modelMatrix * vec4(transformed, 1.0)).xyz);
        transformed += tree.xyz * treeless;
        vTree = tree.w * treeless;` : '#include <begin_vertex>')
      .replace(
        '#include <logdepthbuf_vertex>',
        `#include <logdepthbuf_vertex>
        {
          // Per vertex, so that the fragment shader leaves the depth alone (with a reversed depth
          // buffer) and the GPU can reject hidden pixels early.
          vec3 cityAt = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vec2 cityPos = cityAt.xy;
          vCity = cityAt;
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
      .replace('#include <common>', `#include <common>
varying float vBias;
varying vec3 vCity;
${BURN_GLSL}
${RUIN_GLSL}
${GONE_GLSL}
${pressed ? TREE_FRAGMENT_GLSL : ''}`)
      .replace('#include <fog_pars_fragment>', `#include <fog_pars_fragment>
${CITY_LIGHTS_GLSL}
${CLOUD_MAP_GLSL}
vec3 cityFace;`)
      .replace('#include <opaque_fragment>', `{
        vec2 dx = dFdx(vCity.xy), dy = dFdy(vCity.xy);
        float dz = fwidth(vCity.z), night = cityNight();
        outgoingLight *= 1.0 - 0.58 * cloudShade(vCity);
        if (night > 0.0) outgoingLight += night * cityGlow(vCity, cityFace, diffuseColor.rgb, dx, dy, dz);
      }
      #include <opaque_fragment>`)
      // The photos already have the light and shade of the day. The meshes have no normals either, and
      // lighting them triangle by triangle adds dark blotches: light them as nearly level ground.
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        {
          cityFace = (vec4(normal, 0.0) * viewMatrix).xyz;
          float up = abs(cityFace.z);
          ${pressed ? 'diffuseColor.rgb = underTree(diffuseColor.rgb, vCity, cityFace);' : ''}
          diffuseColor.rgb *= 1.0 - 0.28 * uAtm[3].z;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.82, 0.88), uAtm[3].y * smoothstep(0.55, 0.9, up) * 0.78);
          if (uBurnRow >= 0) diffuseColor.rgb = burnt(diffuseColor.rgb);
        }
        normal = normalize(mix(normalize((viewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz), normal, ${FACE_SHADING.toFixed(2)}));`)
      .replace(
        '#include <logdepthbuf_fragment>',
        `#ifdef CITY_HOLES
          if (vCity.z < ${SEA_CUT.toFixed(1)} || (uBurnRow >= 0 && ruined(vCity)) || gone(vCity)) discard;
        #endif
        #if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
        gl_FragDepth = vIsPerspective == 0.0 ? gl_FragCoord.z : log2( vFragDepth + vBias ) * logDepthBufFC * 0.5;
        #endif`,
      );
  };
  material.customProgramCacheKey = () => (pressed ? 'city-owner treeless' : 'city-owner');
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

function eachMap(scene: THREE.Object3D, use: (map: THREE.Texture) => void): void {
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh, map = ((mesh.userData.material ?? mesh.material) as THREE.MeshBasicMaterial | undefined)?.map;
    if (map) use(map);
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
    private renderer: THREE.WebGLRenderer,
    private burns: Burns,
    private ruins: Ruins,
    private trees: Trees | null,
  ) {
    this.groupInverse = group.clone().invert();
  }
  async processTileModel(scene: THREE.Object3D, tile: { boundingVolume?: { sphere?: number[] }; geometricError?: number }) {
    const s = tile.boundingVolume?.sphere;
    const e = scene.matrix.elements;
    const [X, Y, Z] = s ? s : [e[12], e[13], e[14]];
    const place = placementAt(this.origin, X, Y, Z);
    scene.matrix.premultiply(this.groupInverse.clone().multiply(place));
    scene.matrixAutoUpdate = false;
    // Its trees, where we have our own.
    const pressed = new Set<THREE.Material>();
    if (this.trees) {
      await this.trees.ready;
      scene.updateMatrixWorld(true);
      const world = this.groupInverse.clone().invert(), at = new THREE.Matrix4();
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh || !this.trees!.press(mesh, at.multiplyMatrices(world, mesh.matrixWorld))) return;
        // Of its own, as others may share it.
        mesh.material = (mesh.material as THREE.Material).clone();
        pressed.add(mesh.material);
      });
    }
    scene.updateMatrixWorld(true);
    const patch = patchOf(scene, this.groupInverse.clone().invert(), SEA_CUT), { box } = patch, holes = box.min.z < SEA_CUT + 1.5 || goneIn(box);
    scene.userData.patch = patch;
    const lit = new Map<THREE.Material, THREE.Material>();
    scene.traverse((o) => {
      let m = (o as THREE.Mesh).material as THREE.Material | undefined;
      // The older towns (Tarragona, Girona) come without lighting, and would shine at night.
      if (m instanceof THREE.MeshBasicMaterial) {
        if (!lit.has(m)) lit.set(m, new THREE.MeshStandardMaterial({ map: m.map, color: m.color, side: m.side, roughness: 1, metalness: 0, flatShading: !(o as THREE.Mesh).geometry.attributes.normal }));
        (o as THREE.Mesh).material = m = lit.get(m)!;
      }
      if (m && 'map' in m) {
        (m as THREE.MeshBasicMaterial).fog = true;
        o.receiveShadow = true; // the aircraft's
        const map = (m as THREE.MeshBasicMaterial).map;
        if (map) map.anisotropy = 8; // streets and façades seen at low angles
        patchOwnership(m, this.self, this.shared, tile.geometricError ?? 0, this.burns, this.ruins, pressed.has(m), holes);
      }
    });
    const maps = new Map<THREE.Texture, Promise<THREE.Texture>>(), waiting: Promise<void>[] = [];
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined, map = m?.map;
      if (!m || !map) return;
      if (!maps.has(map)) maps.set(map, packTexture(this.renderer, map));
      waiting.push(maps.get(map)!.then((packed) => void (m.map = packed)));
    });
    await Promise.all(waiting);
    if (this.wireframe()) setWire(scene, true);
  }
}

/** How often each town chooses its tiles again (ms): the ones nearby, and the rest. It takes milliseconds in a whole city. */
const CHOOSE_NEAR = 110, CHOOSE_FAR = 330;
const size = new THREE.Vector2();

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
  preload: Preload | null = null;
  /** Loads all of `preload` at its full detail, wherever the camera is: before the battle, while there is time. */
  ahead = true;
  private pixels = 1080;
  /** Trees that take the place of the city's own; to be set before `load`. */
  trees: Trees | null = null;
  private burns = new Burns();
  /** Buildings that have come down; to be added to the scene by itself, as the city is drawn from above without it. */
  readonly ruins: Ruins;
  /** Its roofs, and what it hides. */
  private map = new CityMap();
  private raycaster = new THREE.Raycaster();
  private ball = new THREE.Sphere();
  private aboveScene = new THREE.Scene();
  constructor(
    private renderer: THREE.WebGLRenderer,
    private camera: THREE.PerspectiveCamera,
    private origin: [number, number],
    /** Shared with the terrain and city shaders: (x, y, radius, fade) of loaded towns. */
    private uniforms: CityUniforms,
  ) {
    super();
    this.ruins = new Ruins(renderer, (camera, material, target) => this.drawFromAbove(camera, material, target));
    (this.raycaster as THREE.Raycaster & { firstHitOnly: boolean }).firstHitOnly = true;
    uniforms.uCityCover.value = this.map.texture;
  }

  /** Only with `npm run dev:packed` or `dev:packed-only`. */
  private packed: PackedCities | null = null;

  async load(): Promise<void> {
    if (import.meta.env.MODE === 'packed' || PACKED_ONLY) this.packed = await (await import('./packed/plugin')).PackedCities.open();
    // Baked index (scripts/build-cities.mjs): one local JSON per town, far fewer requests.
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}cities/index.json`);
      if (res.ok) {
        const index: { id: string; source: string; file?: string; name?: string; tileset: string; sphere: [number, number, number, number] }[] =
          await res.json();
        for (const t of index) if (!PACKED_ONLY || this.packed?.hasTown(t.id)) this.addTown(t.sphere, `${import.meta.env.BASE_URL}${t.tileset}`, t.file ?? '', t.name, {
          from: new URL(`${import.meta.env.BASE_URL}cities/${t.id}/`, location.href).href,
          to: new URL('.', t.source).href,
        });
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

  private addTown(sphere: [number, number, number, number], url: string, file: string, name?: string, source?: City['source']): void {
    const m = /^(\d{4})?\d*_?([A-Za-z]+)(?:_zona(\d))?/.exec(file);
    const key = m?.[2] ?? file;
    const [X, Y, Z, r] = sphere;
    const [x, y] = ecefToWorld(this.origin, X, Y, Z);
    this.list.push({
      name: name ?? `${NAMES[key] ?? key}${m?.[3] ? ` (${m[3]})` : ''}`,
      year: name ? '' : m?.[1] ?? '',
      url,
      source,
      x, y, radius: r,
      ecef: [X, Y, Z],
      tiles: null,
      chosenAt: 0,
    });
  }

  private activate(c: City): void {
    const t = new TilesRenderer(c.source ? new URL(c.url, location.href).href : c.url);
    if (c.source) t.registerPlugin(new SourcePlugin(c.source.from, c.source.to));
    if (this.packed) t.registerPlugin(this.packed.plugin(c.source, PACKED_ONLY));
    // Culling and LOD run in a frame linearised at the town centre; tiles are re-placed exactly.
    const [X, Y, Z] = c.ecef;
    const g = groupFrameAt(this.origin, X, Y, Z);
    t.group.matrixAutoUpdate = false;
    t.group.matrix.copy(g);
    t.group.matrixWorldNeedsUpdate = true;
    // Barcelona's blocks are glTF with CESIUM_RTC centres.
    t.registerPlugin(new GLTFExtensionsPlugin({ rtc: true, metadata: false }));
    t.registerPlugin(new PlacementPlugin(this.origin, g, new THREE.Vector3(c.x, c.y, c.radius), this.uniforms, () => this._wireframe, this.renderer, this.burns, this.ruins, this.trees));
    t.registerPlugin(new PreloadPlugin(g, () => this.preload, () => this.errorTarget, this.camera.position, () => (this.ahead ? 0 : (2 * Math.tan(THREE.MathUtils.degToRad(Math.max(55, this.camera.getEffectiveFOV())) / 2) * this.errorTarget) / this.pixels)));
    t.lruCache.maxBytesSize = CACHE_BYTES;
    t.lruCache.minBytesSize = CACHE_BYTES * 0.8;
    // The download queue and the cache are shared by all towns.
    (t.downloadQueue as unknown as { maxJobsPerOrigin: number }).maxJobsPerOrigin = MAX_DOWNLOADS;
    // The library trusts its own culling, but `preload` keeps tiles all round: let three.js cull them.
    t.autoDisableRendererCulling = false;
    t.errorTarget = this.errorTarget;
    t.setCamera(this.camera);
    t.setResolutionFromRenderer(this.camera, this.renderer);
    t.fetchOptions = { mode: 'cors' };
    const patchIn = (scene: unknown) => (scene as THREE.Object3D | null)?.userData.patch as Patch | undefined;
    t.addEventListener('tile-visibility-change', ({ scene, visible }) => {
      const p = patchIn(scene);
      if (p) this.map.show(p, visible);
    });
    t.addEventListener('dispose-model', ({ scene }) => {
      const p = patchIn(scene);
      if (p) this.map.drop(p);
    });
    // Tiles behind the camera go to the GPU too, or turning round would send hundreds at once.
    t.addEventListener('load-model', ({ scene }) => eachMap(scene, (map) => uploadSoon(freeAfterUpload(map))));
    t.addEventListener('dispose-model', ({ scene }) => eachMap(scene, forgetUpload));
    t.addEventListener('load-model', ({ scene }) => this.burns.add(scene, t.group.matrixWorld));
    t.addEventListener('dispose-model', ({ scene }) => this.burns.drop(scene));
    c.tiles = t;
    this.add(t.group);
  }

  private deactivate(c: City): void {
    if (!c.tiles) return;
    this.remove(c.tiles.group);
    c.tiles.dispose();
    c.tiles = null;
  }

  /** For good: another place takes over. */
  dispose(): void {
    for (const c of this.list) this.deactivate(c);
    this.list = [];
    this.map.dispose();
    this.burns.dispose();
    this.ruins.dispose();
    this.ruins.removeFromParent();
    this.uniforms.uCityCount.value = 0;
    this.uniforms.uCityCover.value = null;
    this.uniforms.uCoverRect.value.z = 0;
  }

  /** Loaded and drawn towns. */
  get active(): City[] {
    return this.list.filter((c) => c.tiles);
  }

  update(): void {
    const cam = this.camera.position;
    let n = 0;
    const now = performance.now();
    let next: City | null = null, late = 1;
    for (const c of this.list) {
      const d = Math.hypot(cam.x - c.x, cam.y - c.y) - c.radius;
      const fresh = !c.tiles;
      if (!c.tiles && d < ACTIVATE) this.activate(c);
      else if (c.tiles && d > DEACTIVATE) this.deactivate(c);
      if (c.tiles) {
        // One town a frame, the one that has waited the longest.
        const wait = fresh ? Infinity : (now - c.chosenAt) / (d < 800 ? CHOOSE_NEAR : CHOOSE_FAR);
        if (wait >= late) [next, late] = [c, wait];
        if (n < this.uniforms.uCities.value.length) this.uniforms.uCities.value[n++].set(c.x, c.y, c.radius, 300);
      }
    }
    if (next?.tiles) {
      next.chosenAt = now;
      next.tiles.setResolutionFromRenderer(this.camera, this.renderer);
      this.pixels = this.renderer.getDrawingBufferSize(size).y;
      next.tiles.update();
    }
    this.uniforms.uCityCount.value = n;
    const rect = this.uniforms.uCoverRect.value;
    if (!n) rect.z = 0;
    else if (this.map.update(cam.x, cam.y)) rect.set(this.map.centre.x, this.map.centre.y, CityMap.HALF);
  }

  private drawFromAbove(camera: THREE.Camera, material: THREE.Material, to: THREE.WebGLRenderTarget): void {
    const r = this.renderer, parent = this.parent, target = r.getRenderTarget();
    const clear = r.getClearColor(new THREE.Color()), alpha = r.getClearAlpha();
    this.aboveScene.add(this);
    this.aboveScene.overrideMaterial = material;
    r.setClearColor(0x000000, 0);
    r.setRenderTarget(to);
    r.render(this.aboveScene, camera);
    r.setRenderTarget(target);
    r.setClearColor(clear, alpha);
    this.aboveScene.overrideMaterial = null;
    parent?.add(this);
  }

  /** First point of the city along a line, and which way it faces there. */
  strike(from: THREE.Vector3, dir: THREE.Vector3, far: number): { point: THREE.Vector3; normal: THREE.Vector3 } | null {
    const r = this.raycaster;
    r.set(from, dir);
    r.near = 0;
    r.far = far;
    let best: THREE.Intersection | null = null;
    for (const c of this.list) {
      if (!c.tiles || Math.hypot(from.x - c.x, from.y - c.y) > c.radius + far) continue;
      for (const hit of r.intersectObject(c.tiles.group, true)) if ((!best || hit.distance < best.distance) && !this.ruins.gone(hit.point)) best = hit;
    }
    r.far = Infinity;
    if (!best?.face) return null;
    const normal = best.face.normal.clone().transformDirection(best.object.matrixWorld);
    if (normal.dot(dir) > 0) normal.negate();
    return { point: best.point, normal };
  }
  /** Soot around a point. */
  burn(at: THREE.Vector3, radius: number): void {
    this.burns.burn(at, radius);
  }
  clearBurns(): void {
    this.burns.clear();
    this.ruins.rebuild();
  }

  /** Height of the city under a position near the camera, or null. */
  roofAtPoint(x: number, y: number): number | null {
    const z = this.map.roofAt(x, y);
    return z === null ? null : this.ruins.cut(x, y, z);
  }

  /** Whether a loaded mesh stands in a world-frame rectangle or right beside it; true if in doubt. */
  touches(box: THREE.Box3): boolean {
    return this.map.touches(box);
  }
  /** Whether loaded meshes hide the ground everywhere in a world-frame rectangle. */
  covers(box: THREE.Box3): boolean {
    return this.visible && this.map.covers(box);
  }

  /** Height of the city mesh under a world position, or null if none is loaded there. */
  heightAt(x: number, y: number): number | null {
    // Same ownership as the shaders: try the owning town first, then the others.
    const towns = this.list
      .filter((c) => c.tiles && Math.hypot(x - c.x, y - c.y) <= c.radius)
      .sort((a, b) => Math.hypot(x - a.x, y - a.y) / a.radius - Math.hypot(x - b.x, y - b.y) / b.radius);
    for (const c of towns) {
      let best: number | null = null;
      c.tiles!.group.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
        const s = this.ball.copy(mesh.geometry.boundingSphere!).applyMatrix4(mesh.matrixWorld);
        if ((x - s.center.x) ** 2 + (y - s.center.y) ** 2 > s.radius ** 2) return;
        const z = landsAt(mesh, x, y);
        if (z !== null && (best === null || z > best)) best = z;
      });
      if (best !== null) return best;
    }
    return null;
  }

  /** How much of what is wanted has arrived, 0..1. */
  get progress(): number {
    let done = 0, todo = 0;
    // Districts out of sight want nothing: they only have to have begun.
    const started = this.active.length > 0 && this.active.every((c) => c.tiles?.root);
    for (const c of this.active) {
      const st = (c.tiles as unknown as { stats: { queued: number; downloading: number; parsing: number; loaded: number } }).stats;
      todo += st.queued + st.downloading + st.parsing;
      done += st.loaded;
    }
    return started && done ? done / (done + todo) : 0;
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
