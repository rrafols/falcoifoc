import * as THREE from 'three';
import { latToTileY, lonToTileX, toUTM, tileLat, tileLon, fromUTM } from '../geo';
import { CLOUD_MAP_GLSL, cloudUniforms } from '../clouds';
import { LAMP_LIGHT_GLSL, lampUniforms } from '../lamps';
import { ATMOSPHERE_GLSL, skyTime } from '../sky';
import { heightsOnParent, tileIndices, vertexCount } from './mesh';
import type { BuiltTile, TerrainWorkerMsg } from './terrain.worker';
import { sampleRegion, type DemRegion } from './dem';
import { elevationMaxZ, ICGC_ELEV_MAX_Z, inFrance } from './sources';
import TerrainWorker from './terrain.worker?worker';

const ORTHO_URL = 'https://geoserveis.icgc.cat/servei/catalunya/mapa-base/wmts/orto/MON3857NW';
// IGN France. Pixels outside France are white.
const FRANCE_URL =
  'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS' +
  '&STYLE=normal&FORMAT=image/jpeg&TILEMATRIXSET=PM';
/** Below this zoom ICGC's mosaic is as good everywhere. */
const FRANCE_MIN_Z = 12;
const ROOT_Z = 7;
// Catalonia, Aragon, Valencia, the Balearic Islands, Andorra and the south of France.
const AREA = { west: -2.2, east: 5.0, south: 38.5, north: 44.2 };

export const MOST_CASTLES = 32;
/** Uniforms shared by every terrain tile: towns with a 3D city mesh loaded (x, y, radius, fade). */
export const terrainUniforms = {
  uCities: { value: Array.from({ length: 40 }, () => new THREE.Vector4()) },
  uCityCount: { value: 0 },
  /** Top-down coverage of the loaded city meshes (cities.ts); r = 1 where a mesh is drawn. */
  uCityMask: { value: null as THREE.Texture | null },
  /** Mask placement: centre x, y and half-size (m); half-size 0 = no mask. */
  uMaskRect: { value: new THREE.Vector3() },
  /** 1 = wireframe view (key X): draw the tile grid as lines, nothing under city meshes. */
  uWire: { value: 0 },
  /** Castles (main.ts): middle x, y and half their size (m); and the colour of their stone, by which their steep faces are painted. */
  uCastles: { value: Array.from({ length: MOST_CASTLES }, () => new THREE.Vector4()) },
  uStone: { value: Array.from({ length: MOST_CASTLES }, () => new THREE.Color()) },
};

/** Per-tile uniforms. */
interface TileUniforms {
  /** 0 = the parent tile's shape and photo, 1 = the tile's own (fading in or out). */
  uMorph: { value: number };
  uNormals: { value: THREE.Texture | null };
  uParentMap: { value: THREE.Texture | null };
  uParentNormals: { value: THREE.Texture | null };
  /** Quadrant of the parent (0 or 1 each way). */
  uQuadrant: { value: THREE.Vector2 };
  /** Depth of the skirt (m). */
  uSkirt: { value: number };
  /** 1 = no orthophoto here. */
  uNoPhoto: { value: number };
}

/**
 * Water: the sea in the orthophotos is near-black and differs between zoom levels, which shows tile
 * seams. Where the terrain is at sea level and the photo is dark or blue, draw waves instead: a
 * reflection of the sky, the sun's glint and a deep-water colour.
 *
 * Towns: where a tile lies under a town that has a 3D city mesh loaded (define TERRAIN_CITY), its
 * depth is pushed back so the mesh (which has its own, sharper ground) wins wherever the two are
 * within a few tens of metres. That alone fails at grazing angles: a DEM that is 10 m off on a slope
 * sits 100+ m in front of the mesh along a low view ray. So wherever the coverage mask says a mesh is
 * drawn, the terrain is pushed behind everything. The mask is eroded by a texel or two so the mesh's
 * ragged edge keeps the plain bias and never shows a gap. Other tiles don't write their depth, which
 * lets the GPU skip hidden pixels.
 */
function patchTerrain(shader: THREE.WebGLProgramParametersWithUniforms, seg: number, tile: TileUniforms): void {
  Object.assign(shader.uniforms, terrainUniforms, cloudUniforms, lampUniforms, tile);
  shader.uniforms.uTime = skyTime;
  shader.uniforms.uSeg = { value: seg };
  shader.uniforms.uGridVerts = { value: (seg + 1) * (seg + 1) };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nattribute float parentHeight;\nvarying vec3 vWorldPos;\nvarying float vSkirt;\nvarying float vSurfaceZ;\nuniform float uSkirt;\nuniform int uGridVerts;\nuniform float uMorph;')
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 0.0, 1.0); // the real one is a texture')
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      transformed.z = mix(parentHeight, transformed.z, uMorph);
      vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vSkirt = gl_VertexID >= uGridVerts ? 1.0 : 0.0;
      vSurfaceZ = transformed.z + vSkirt * uSkirt; // on a skirt, the height of the edge it hangs from`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      varying vec3 vWorldPos;
      varying float vSkirt;
      varying float vSurfaceZ;
      uniform vec4 uCities[40];
      uniform int uCityCount;
      uniform sampler2D uCityMask;
      uniform vec3 uMaskRect;
      uniform float uWire;
      #ifdef CASTLE
      uniform vec4 uCastles[CASTLE];
      uniform vec3 uStone[CASTLE];
      #endif
      uniform float uSeg;
      uniform float uTime;
      uniform float uMorph;
      uniform float uNoPhoto;
      uniform vec2 uQuadrant;
      uniform sampler2D uNormals;
      uniform sampler2D uParentMap;
      uniform sampler2D uParentNormals;
      ${ATMOSPHERE_GLSL}
      ${CLOUD_MAP_GLSL}
      ${LAMP_LIGHT_GLSL}

      /** The outer samples of a normal grid lie on the tile's edges, not half a texel inside. */
      vec2 normalXY(sampler2D grid, vec2 uv) {
        float n = float(textureSize(grid, 0).x);
        return (texture2D(grid, (uv * (n - 1.0) + 0.5) / n).rg * 255.0 - 128.0) / 127.0;
      }

      float hash(vec2 p) {
        vec3 q = fract(vec3(p.xyx) * 0.1031);
        q += dot(q, q.yzx + 33.33);
        return fract((q.x + q.y) * q.z);
      }
      /** Gradient of smooth value noise. */
      vec2 noiseSlope(vec2 p) {
        vec2 i = floor(p), f = p - i;
        vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0), du = 30.0 * f * f * (f * (f - 2.0) + 1.0);
        float a = hash(i), b = hash(i + vec2(1, 0)), c = hash(i + vec2(0, 1)), d = hash(i + vec2(1, 1));
        return du * (vec2(b - a, c - a) + (a - b - c + d) * u.yx);
      }
      /**
       * Slope of the waves at p: noise layers running with the wind at the speed of real waves of
       * their length. Adds the variance of those too small to see to \`rough\`.
       */
      vec2 waves(vec2 p, float footprint, inout float rough) {
        vec2 slope = vec2(0.0);
        float len = 26.0, dir = 0.5;
        for (int i = 0; i < 6; i++) {
          float seen = 1.0 - smoothstep(0.08, 0.35, footprint / len);
          if (seen > 0.0) {
            vec2 d = vec2(cos(dir), sin(dir)), s = vec2(-d.y, d.x);
            // Crests are longer across the wind than along it.
            vec2 q = vec2(dot(p, d) - sqrt(1.56 * len) * uTime, dot(p, s) * 0.45) / len;
            vec2 g = noiseSlope(q + float(i) * 17.3) * 0.075 * seen;
            slope += g.x * d + g.y * 0.45 * s;
          }
          rough += 0.0011 * (1.0 - seen * seen);
          len *= 0.5; dir += i % 2 == 0 ? 0.7 : -1.1;
        }
        return slope;
      }

      vec3 waterColor(vec3 view, float dist) {
        // Size of a pixel on a level sea. Not from vWorldPos: skirts showing through the hairline gaps
        // between tiles are vertical, and would come out as specks.
        float footprint = dist * length(fwidth(view)) / max(view.z, 0.003);
        float rough = 0.004;
        vec2 s = waves(vWorldPos.xy, footprint, rough);
        // Slow, broad patches of wind.
        float gust = 0.75 + 0.25 * sin(vWorldPos.x / 610.0 + 2.0 * sin(vWorldPos.y / 940.0)) * sin(vWorldPos.y / 730.0 + uTime * 0.02);
        gust *= uAtm[3].w;
        s *= gust;
        rough *= gust * gust;
        vec3 n = normalize(vec3(-s, 1.0));
        float nv = max(dot(n, view), 0.02);
        // Waves tilt towards the viewer at grazing angles, so distant water never becomes a mirror.
        float F = 0.02 + 0.98 * pow(1.0 - nv, 5.0) * mix(1.0, 0.55, smoothstep(0.0, 0.03, rough));
        vec3 r = reflect(-view, n);
        r.z = abs(r.z) + sqrt(rough) * 0.6;
        vec3 sky = atmSky(normalize(r));
        // The clouds in it: where the reflected ray meets their base.
        if (uCloud[0].w > 0.5) sky = mix(sky, uCloud[2].rgb, 0.3 * cloudOver(vWorldPos.xy + r.xy / max(r.z, 0.05) * uCloud[0].x).x * smoothstep(0.03, 0.3, r.z));
        vec3 c = mix(vec3(0.006, 0.035, 0.062) * DAYLIGHT, sky, F);
        // Sun: the share of wave facets tilted exactly right (Cox-Munk).
        vec3 h = normalize(view + SUN_DIR);
        vec2 t = h.xy / max(h.z, 0.05) + s;
        float facets = exp(-dot(t, t) / (2.0 * rough)) / (6.2831853 * rough);
        float FS = 0.02 + 0.98 * pow(1.0 - max(dot(h, view), 0.0), 5.0);
        c += uAtm[1].w * (1.0 - 0.85 * cloudShade(vWorldPos)) * mix(SUN_GLOW, vec3(1.0, 0.93, 0.8), DAYLIGHT) * min(facets * FS / (4.0 * max(nv, 0.08) * pow(h.z, 4.0)) * 0.9, 3.0);
        return c;
      }`,
    )
    .replace(
      '#include <map_fragment>',
      `vec4 photo = texture2D(map, vMapUv);
      vec2 parentUv = (vMapUv + uQuadrant) * 0.5;
      if (uMorph < 1.0) photo = mix(texture2D(uParentMap, parentUv), photo, uMorph);
      diffuseColor.rgb *= photo.rgb;
      // Judged on a blurred photo, so foam, glitter and boats don't punch holes in the sea.
      vec3 smoothed = texture2D(map, vMapUv, 3.0).rgb;
      float luma = dot(smoothed, vec3(0.2126, 0.7152, 0.0722)); // linear
      float blue = smoothstep(1.3, 1.8, smoothed.b / max(smoothed.r, 1e-3));
      float darkest = mix(0.055, 0.16, blue);
      // LiDAR surface models include the waves (and shallow terrain models their noise), so
      // sea-coloured ground counts up to 2 m; anything greener only at sea level.
      float top = mix(0.7, 2.2, smoothstep(0.8, 1.0, smoothed.b / max(smoothed.g, 1e-3)));
      float water = (1.0 - smoothstep(top * 0.5, top, vSurfaceZ)) * max(1.0 - smoothstep(darkest, darkest * 1.35, luma), uNoPhoto);
      // Wireframe: the tile's own triangles (mesh.ts: quads split from (i+1, j) to (i, j+1)), ~1 px
      // wide, where they are at least 3 px apart; tile borders always, so far away the view shows the
      // tile quadtree instead of a solid fill. Derivatives come before any discard (still defined).
      #ifdef TERRAIN_WIRE
      {
        vec2 wg = vMapUv * uSeg;
        vec2 wd = fwidth(wg);
        float wdd = fwidth(wg.x + wg.y);
        vec2 wt = fwidth(vMapUv);
        vec2 e = abs(fract(wg - 0.5) - 0.5) / max(wd, 1e-6);
        float diag = abs(fract(wg.x) + fract(wg.y) - 1.0) / max(wdd, 1e-6);
        vec2 edge = min(vMapUv, 1.0 - vMapUv) / max(wt, 1e-9);
        float d = min(edge.x, edge.y);
        if (wd.x < 0.34) d = min(d, e.x);
        if (wd.y < 0.34) d = min(d, e.y);
        if (wdd < 0.34) d = min(d, diag);
        if (vSkirt > 0.001 || d > 0.5) discard;
      }
      #endif`,
    )
    .replace(
      '#include <normal_fragment_begin>',
      `vec2 nxy = normalXY(uNormals, vMapUv);
      if (uMorph < 1.0) nxy = mix(normalXY(uParentNormals, parentUv), nxy, uMorph);
      #ifdef CASTLE
      // The photo is taken from above: on a wall it would be a smear. Stone instead, in rows of blocks.
      // Of the triangle itself too, or the roof would run down the top of its walls.
      vec3 face = normalize(cross(dFdx(vWorldPos), dFdy(vWorldPos)));
      float upright = max(smoothstep(0.5, 0.36, sqrt(max(1.0 - dot(nxy, nxy), 0.0))), smoothstep(0.55, 0.42, abs(face.z)));
      float rows = fwidth(vWorldPos.z) / 0.55;
      if (upright > 0.0) for (int i = 0; i < CASTLE; i++) {
        vec2 off = abs(vWorldPos.xy - uCastles[i].xy);
        if (any(greaterThan(off, uCastles[i].zw))) continue;
        float row = vWorldPos.z / 0.55, side = abs(face.x) > abs(face.y) ? vWorldPos.y : vWorldPos.x, along = side / 1.1 + 0.5 * mod(floor(row), 2.0);
        float seen = 1.0 - smoothstep(0.25, 0.7, rows);
        float block = hash(vec2(floor(row), floor(along))) - 0.5, joint = smoothstep(0.1, 0.03, min(fract(row), 1.0 - fract(row)));
        float worn = sin(side * 0.31 + sin(vWorldPos.z * 0.43)) * sin(vWorldPos.z * 0.37 + side * 0.07);
        vec3 stone = uStone[i] * (1.0 + seen * (0.28 * block - 0.17 * joint) + 0.07 * worn);
        diffuseColor.rgb = mix(diffuseColor.rgb, stone, upright);
        break;
      }
      #endif
      // Snow lies where it is flat, in patches; rain darkens the ground.
      diffuseColor.rgb *= 1.0 - 0.28 * uAtm[3].z;
      if (uAtm[3].y > 0.0 && water < 1.0) {
        float lies = smoothstep(0.5, 0.85, sqrt(max(1.0 - dot(nxy, nxy), 0.0)) + 0.12 * (hash(floor(vWorldPos.xy * 0.6)) - 0.5)) * (0.72 + 0.28 * smoothstep(0.02, 0.12, luma));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.78, 0.82, 0.88), uAtm[3].y * lies * 0.85);
      }
      vec3 normal = normalize((viewMatrix * vec4(nxy, sqrt(max(1.0 - dot(nxy, nxy), 0.01)), 0.0)).xyz);
      vec3 nonPerturbedNormal = normal;`,
    )
    .replace(
      '#include <opaque_fragment>',
      `if (water < 1.0) outgoingLight *= 1.0 - 0.58 * cloudShade(vWorldPos);
      float lampNight = lampsOn();
      if (lampNight > 0.0 && water < 1.0) outgoingLight += lampNight * (lampLight(vWorldPos, diffuseColor.rgb) + floodLight(vWorldPos, vec3(0.0, 0.0, 1.0), diffuseColor.rgb, true));
      if (water > 0.0) {
        vec3 toEye = cameraPosition - vWorldPos;
        float eyeDist = length(toEye);
        outgoingLight = mix(outgoingLight, waterColor(toEye / eyeDist, eyeDist), water);
      }
      #include <opaque_fragment>`,
    )
    .replace(
      '#include <logdepthbuf_fragment>',
      `#ifdef TERRAIN_CITY
      float viewDepth = 1.0 / gl_FragCoord.w;
      float inCity = 0.0;
      for (int i = 0; i < 40; i++) {
        if (i >= uCityCount) break;
        vec4 c = uCities[i];
        inCity = max(inCity, 1.0 - smoothstep(c.z, c.z + c.w, distance(vWorldPos.xy, c.xy)));
      }
      // Depth bias in metres along the view axis: enough to sink 30 m DEM bumps under the mesh,
      // and always more than any city tile's own bias (cities.ts, ≤ 25 m + 0.004 × depth).
      float bias = inCity * (40.0 + 0.01 * viewDepth);
      if (uMaskRect.z > 0.0 && inCity > 0.0) {
        vec2 uv = (vWorldPos.xy - uMaskRect.xy) / (2.0 * uMaskRect.z) + 0.5;
        if (all(greaterThan(uv, vec2(0.002))) && all(lessThan(uv, vec2(0.998)))) {
          vec2 t = 1.5 / vec2(textureSize(uCityMask, 0));
          float covered = min(
            min(texture(uCityMask, uv).r, min(texture(uCityMask, uv + vec2(t.x, 0.0)).r, texture(uCityMask, uv - vec2(t.x, 0.0)).r)),
            min(texture(uCityMask, uv + vec2(0.0, t.y)).r, texture(uCityMask, uv - vec2(0.0, t.y)).r));
          if (uWire > 0.5 && covered > 0.5) discard; // lines would show through the city's
          bias += step(0.5, covered) * (2000.0 + 3.0 * viewDepth);
        }
      }
      #if defined( USE_REVERSED_DEPTH_BUFFER )
        gl_FragDepth = gl_FragCoord.z * viewDepth / (viewDepth + bias); // depth ≈ near / distance
      #elif defined( USE_LOGARITHMIC_DEPTH_BUFFER )
        gl_FragDepth = log2( vFragDepth + bias ) * logDepthBufFC * 0.5;
      #endif
      #else
      #include <logdepthbuf_fragment>
      #endif`,
    );
}

interface Tile {
  z: number;
  x: number;
  y: number;
  key: string;
  parent: Tile | null;
  children: Tile[] | null;
  state: 'idle' | 'loading' | 'ready' | 'error';
  mesh?: THREE.Mesh;
  box: THREE.Box3; // world frame
  sizeM: number; // approx. edge length in metres
  lastUsed: number;
  inLidar: boolean;
  lidarRes: number; // finest LiDAR model resolution under the tile (Infinity if none)
  retryAt: number;
  seg: number; // mesh cells per side
  uniforms?: TileUniforms;
  normals?: THREE.Texture;
  /** Drawn as its children (which may still be fading in or out). */
  open: boolean;
  /** 0..1 between the parent's appearance and its own. */
  fade: number;
  seen: number; // last frame it was visited inside the view
  wanted: number; // last frame its data was asked for
  abort?: AbortController;
  /** There are no sharper photos below this tile: don't split it. */
  finest: boolean;
}

/** A tile whose data has arrived, waiting for its turn to go to the GPU. */
interface Arrival {
  t: Tile;
  built: BuiltTile;
  bitmap: ImageBitmap | null;
  done: () => void;
}

const FADE_TIME = 0.25; // s
/** Arrivals sent to the GPU per frame: uploading dozens at once drops frames. */
const UPLOADS_PER_FRAME = 6;
/** Tiles that would be passed within this time (s) aren't worth fetching at the current speed. */
const MIN_USEFUL_TIME = 1.2;
/** How far ahead of the aircraft to fetch (s of flight). */
const LOOKAHEAD = 3;
/** Under a 3D city mesh nobody sees the ground: no need for sharper photos than this. */
const COVERED_MAX_Z = 16;
/** Open sea is drawn by the water shader: no need for photos of it closer than this. */
const SEA_MAX_Z = 15;

export interface TerrainStats {
  rendered: number;
  loaded: number;
  loading: number;
  maxZ: number;
}

/**
 * Quadtree terrain over Web Mercator XYZ tiles, rendered in the UTM world frame.
 * Elevation: ICGC or Terrarium tiles (+ LiDAR DEMs); texture: ICGC orthophoto tiles.
 * Tiles fade between levels: a new tile starts with its parent's shape and photo and morphs into its
 * own, and does the reverse before its parent takes over again.
 */
export class Terrain extends THREE.Group {
  lodFactor = 2.4; // split a tile when the camera is closer than lodFactor × its size
  /** Orthophotos: 0.9 m per pixel at z17, 0.45 m at z18, 0.22 m at z19 (all real detail). */
  maxZ = 19;
  maxConcurrent = 20;
  /**
   * Tile loads allowed at once right now (≤ maxConcurrent). Each load fetches an orthophoto from the
   * same ICGC host as the 3D cities, which allows only 6 connections, so main.ts lowers this while
   * city tiles are downloading to let them go first.
   */
  concurrency = 20;
  maxTiles = 1300;
  /** Whether something hides the ground everywhere in a box (3D cities; set by main.ts). */
  isCovered: (box: THREE.Box3) => boolean = () => false;
  /**
   * Draw only the triangle edges (key X). Done in the fragment shader along the tile grid: real
   * line rendering of ~2 M terrain edges drops to a few fps.
   */
  get wireframe() {
    return terrainUniforms.uWire.value > 0.5;
  }
  set wireframe(v: boolean) {
    terrainUniforms.uWire.value = v ? 1 : 0;
    this.variantsStale = true;
  }

  private roots: Tile[] = [];
  private tiles = new Map<string, Tile>();
  private workers: Worker[] = [];
  private pending = new Map<number, { resolve: (t: BuiltTile) => void; reject: (e: Error) => void }>();
  private nextId = 1;
  private loading = 0;
  private frame = 0;
  private rendered: Tile[] = [];
  private inFlight = new Set<Tile>();
  private arrivals: Arrival[] = [];
  private lastUpdate = 0;
  private lastCam = new THREE.Vector3(NaN, 0, 0);
  private velocity = new THREE.Vector3();
  private aheadFrustum = new THREE.Frustum();
  private cityKey = '';
  private variantsStale = false;
  private fallbackTexture: THREE.Texture;
  private flatNormals: THREE.Texture;
  private frustum = new THREE.Frustum();
  private projScreen = new THREE.Matrix4();
  private maxAnisotropy: number;
  private lidarBoxes: THREE.Box2[] = [];
  private regions: DemRegion[] = [];
  onTileLoaded?: () => void;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private origin: [number, number],
  ) {
    super();
    this.maxAnisotropy = renderer.capabilities.getMaxAnisotropy();
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    c.getContext('2d')!.fillStyle = '#6f7a5e';
    c.getContext('2d')!.fillRect(0, 0, 1, 1);
    this.fallbackTexture = new THREE.CanvasTexture(c);
    this.fallbackTexture.colorSpace = THREE.SRGBColorSpace;
    this.flatNormals = normalTexture(new Uint8Array(8).fill(128), 2, 1);

    const n = Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 2));
    for (let i = 0; i < n; i++) {
      const w = new TerrainWorker();
      w.onmessage = (ev: MessageEvent<BuiltTile | { id: number; error: string }>) => {
        const p = this.pending.get(ev.data.id);
        this.pending.delete(ev.data.id);
        if (!p) return;
        if ('error' in ev.data) p.reject(new Error(ev.data.error));
        else p.resolve(ev.data);
      };
      this.workers.push(w);
    }

    const x0 = Math.floor(lonToTileX(AREA.west, ROOT_Z)), x1 = Math.floor(lonToTileX(AREA.east, ROOT_Z));
    const y0 = Math.floor(latToTileY(AREA.north, ROOT_Z)), y1 = Math.floor(latToTileY(AREA.south, ROOT_Z));
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) this.roots.push(this.getTile(ROOT_Z, x, y, null));
  }

  /** High-detail LiDAR ground models; tiles over them get extra depth and resolution. */
  setRegions(regions: DemRegion[]): void {
    this.regions = regions;
    this.lidarBoxes = regions.map(
      (r) =>
        new THREE.Box2(
          new THREE.Vector2(r.originE - this.origin[0], r.originN - r.height * r.resolution - this.origin[1]),
          new THREE.Vector2(r.originE + r.width * r.resolution - this.origin[0], r.originN - this.origin[1]),
        ),
    );
    for (const w of this.workers) {
      const msg: TerrainWorkerMsg = { type: 'regions', regions };
      w.postMessage(msg);
    }
    for (const t of this.tiles.values()) {
      t.lidarRes = this.lidarResolution(t.box);
      t.inLidar = t.lidarRes < Infinity;
    }
  }

  /** Name of the elevation source under a position. */
  sourceAt(wx: number, wy: number): string {
    const [lat, lon] = fromUTM(wx + this.origin[0], wy + this.origin[1]);
    const max = elevationMaxZ(ICGC_ELEV_MAX_Z, Math.floor(lonToTileX(lon, ICGC_ELEV_MAX_Z)), Math.floor(latToTileY(lat, ICGC_ELEV_MAX_Z)));
    return max === ICGC_ELEV_MAX_Z ? 'ICGC terrain (5 m)' : max === 16 ? 'IGN terrain (2–5 m)' : 'Terrain (~30 m)';
  }

  get stats(): TerrainStats {
    let loaded = 0, maxZ = 0;
    for (const t of this.tiles.values()) if (t.state === 'ready') loaded++;
    for (const t of this.rendered) maxZ = Math.max(maxZ, t.z);
    return { rendered: this.rendered.length, loaded, loading: this.loading, maxZ };
  }

  /** Finest resolution of the LiDAR models under a footprint, or Infinity. */
  private lidarResolution(box: THREE.Box3): number {
    let res = Infinity;
    this.lidarBoxes.forEach((b, i) => {
      if (box.min.x < b.max.x && box.max.x > b.min.x && box.min.y < b.max.y && box.max.y > b.min.y) {
        res = Math.min(res, this.regions[i].resolution);
      }
    });
    return res;
  }

  private getTile(z: number, x: number, y: number, parent: Tile | null): Tile {
    const key = `${z}/${x}/${y}`;
    let t = this.tiles.get(key);
    if (t) return t;
    // Footprint in the world frame from the four corners.
    const box = new THREE.Box3();
    for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const [E, N] = toUTM(tileLat(y + dy, z), tileLon(x + dx, z));
      box.expandByPoint(new THREE.Vector3(E - this.origin[0], N - this.origin[1], 0));
    }
    box.min.z = parent ? parent.box.min.z : -50;
    box.max.z = parent ? parent.box.max.z : 3500;
    t = {
      z, x, y, key, parent, children: null, state: 'idle', box,
      sizeM: box.max.x - box.min.x, lastUsed: 0, inLidar: false, lidarRes: Infinity, retryAt: 0,
      seg: 32, open: false, finest: false, fade: 1, seen: -10, wanted: -10,
    };
    t.lidarRes = this.lidarResolution(box);
    t.inLidar = t.lidarRes < Infinity;
    this.tiles.set(key, t);
    return t;
  }

  private childrenOf(t: Tile): Tile[] {
    if (!t.children) {
      t.children = [];
      for (let dy = 0; dy < 2; dy++)
        for (let dx = 0; dx < 2; dx++) t.children.push(this.getTile(t.z + 1, t.x * 2 + dx, t.y * 2 + dy, t));
    }
    return t.children;
  }

  update(camera: THREE.PerspectiveCamera): void {
    this.frame++;
    camera.updateMatrixWorld();
    this.projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.projScreen, camera.coordinateSystem, camera.reversedDepth);
    const cam = camera.position;
    const now = performance.now();
    const dt = Math.min(0.1, Math.max(0.001, (now - this.lastUpdate) / 1000));
    this.lastUpdate = now;
    this.trackVelocity(cam, dt);
    this.receive();

    const render: Tile[] = [];
    const want: { t: Tile; d: number }[] = [];
    const step = dt / FADE_TIME;
    const speed = this.velocity.length();
    const lod = this.lodFactor;

    // Most visibly coarse first: what is on screen in its place is `sizeM / d` too big.
    const request = (t: Tile, d: number) => {
      t.wanted = this.frame; // also keeps a load under way from being cancelled
      if (t.state === 'error' && now > t.retryAt) t.state = 'idle';
      if (t.state === 'idle') want.push({ t, d: d / t.sizeM });
    };
    const maxZ = (t: Tile) => {
      if (t.finest) return t.z;
      if (t.z >= SEA_MAX_Z && t.state === 'ready' && t.box.max.z < 1.05) return SEA_MAX_Z; // box has 1 m of margin
      if (t.z >= COVERED_MAX_Z && this.isCovered(t.box)) return COVERED_MAX_Z;
      return this.maxZ;
    };
    /** Flying fast, close-up tiles would be behind us before they arrive. */
    const worthIt = (t: Tile) => t.sizeM * lod > speed * MIN_USEFUL_TIME;

    const visit = (t: Tile) => {
      t.lastUsed = this.frame;
      if (!this.frustum.intersectsBox(t.box)) {
        t.open = false;
        return;
      }
      const fresh = t.seen !== this.frame - 1; // just came into view: no fading
      t.seen = this.frame;
      const d = t.box.distanceToPoint(cam);
      const split = t.z < maxZ(t) && d < t.sizeM * lod;
      const kids = split || t.open ? this.childrenOf(t) : null;
      const ready = kids?.every((k) => k.state === 'ready') ?? false;
      if (kids && split && !ready && worthIt(t)) {
        for (const k of kids) {
          k.lastUsed = this.frame;
          request(k, k.box.distanceToPoint(cam));
        }
      }
      if (!ready) t.open = false;
      else if (fresh || t.state !== 'ready') {
        t.open = split;
        for (const k of kids!) k.fade = 1;
      } else if (split && !t.open) {
        // One level at a time, or the starting shape wouldn't match what is on screen.
        if (t.fade >= 1) {
          t.open = true;
          for (const k of kids!) k.fade = 0;
        }
      } else if (split) {
        for (const k of kids!) k.fade = Math.min(1, k.fade + step);
      } else if (kids!.every((k) => !k.open)) {
        for (const k of kids!) k.fade -= step;
        if (kids!.every((k) => k.fade <= 0)) t.open = false;
      }
      if (t.open) kids!.forEach(visit);
      else if (t.state === 'ready') render.push(t);
      else request(t, d);
    };
    for (const r of this.roots) {
      r.lastUsed = this.frame;
      if (r.state !== 'ready') request(r, 0);
      else visit(r);
    }

    // Second pass from where the camera will be: fetches only, after everything needed right now.
    if (speed > 15) {
      const ahead = this.velocity.clone().multiplyScalar(LOOKAHEAD);
      const cam2 = cam.clone().add(ahead);
      this.aheadFrustum.copy(this.frustum);
      for (const p of this.aheadFrustum.planes) p.constant -= p.normal.dot(ahead);
      const scout = (t: Tile) => {
        t.lastUsed = this.frame;
        if (t.state !== 'ready' || !this.aheadFrustum.intersectsBox(t.box)) return;
        if (t.z >= maxZ(t) || t.box.distanceToPoint(cam2) >= t.sizeM * lod || !worthIt(t)) return;
        for (const k of this.childrenOf(t)) {
          k.lastUsed = this.frame;
          if (k.state === 'ready') scout(k);
          else request(k, 1e7 + k.box.distanceToPoint(cam2));
        }
      };
      this.roots.forEach(scout);
    }

    // Drop loads nobody has asked for in a third of a second (flown past, turned away).
    for (const t of this.inFlight) if (this.frame - t.wanted > 20) t.abort?.abort();

    for (const t of this.rendered) if (t.mesh) t.mesh.visible = false;
    for (const t of render) {
      t.mesh!.visible = true;
      const f = THREE.MathUtils.clamp(t.fade, 0, 1);
      t.uniforms!.uMorph.value = t.uniforms!.uParentMap.value ? f * f * (3 - 2 * f) : 1;
    }
    this.rendered = render;
    this.updateVariants();

    want.sort((a, b) => a.d - b.d);
    for (const { t } of want) {
      if (this.loading >= Math.min(this.concurrency, this.maxConcurrent)) break;
      if (t.state === 'idle') void this.load(t);
    }
    if (this.frame % 30 === 0) this.evict();
  }

  /** Smoothed camera velocity; a jump (teleport, camera change) resets it. */
  private trackVelocity(cam: THREE.Vector3, dt: number): void {
    const v = cam.clone().sub(this.lastCam).divideScalar(dt);
    this.lastCam.copy(cam);
    if (!(v.length() < 12_000)) this.velocity.set(0, 0, 0);
    else this.velocity.lerp(v, 1 - Math.exp(-dt * 4));
  }

  /** Tiles near towns with a 3D mesh need the depth-writing shader; wireframe has its own too. */
  private updateVariants(): void {
    const cities = terrainUniforms.uCities.value.slice(0, terrainUniforms.uCityCount.value);
    const key = cities.map((c) => `${c.x | 0},${c.y | 0}`).join(';');
    if (key === this.cityKey && !this.variantsStale) return;
    this.cityKey = key;
    this.variantsStale = false;
    for (const t of this.tiles.values()) if (t.mesh) this.setVariant(t);
  }

  private setVariant(t: Tile): void {
    const mat = t.mesh!.material as THREE.MeshLambertMaterial;
    let city = false;
    for (let i = 0; i < terrainUniforms.uCityCount.value && !city; i++) {
      const c = terrainUniforms.uCities.value[i];
      const dx = Math.max(t.box.min.x - c.x, 0, c.x - t.box.max.x), dy = Math.max(t.box.min.y - c.y, 0, c.y - t.box.max.y);
      city = Math.hypot(dx, dy) < c.z + c.w;
    }
    const wire = this.wireframe;
    const defs = (mat.defines ??= {});
    if ('TERRAIN_CITY' in defs === city && 'TERRAIN_WIRE' in defs === wire) return;
    if (city) defs.TERRAIN_CITY = 1;
    else delete defs.TERRAIN_CITY;
    if (wire) defs.TERRAIN_WIRE = 1;
    else delete defs.TERRAIN_WIRE;
    mat.needsUpdate = true;
  }

  private async load(t: Tile): Promise<void> {
    t.state = 'loading';
    t.wanted = this.frame;
    this.loading++;
    this.inFlight.add(t);
    const abort = (t.abort = new AbortController());
    try {
      // ICGC's elevation has ~7 m pixels: no point in smaller cells there. LiDAR models have 1-2 m,
      // and so does the elevation outside Catalonia.
      const fine = elevationMaxZ(t.z, t.x, t.y) === 16;
      if (t.inLidar && t.z >= 14) t.seg = 64;
      else if (fine) t.seg = t.z < 15 ? 32 : t.z <= 17 ? 64 : 32;
      else t.seg = t.z <= 17 ? 32 : t.z === 18 ? 16 : 8;
      // A castle, half a metre fine.
      if (t.lidarRes < 1 && t.z >= 19) t.seg = 128;
      const nres = t.z <= 14 ? 256 : t.lidarRes < 1 && t.z >= 18 ? 128 : t.inLidar || fine ? (t.z <= 17 ? 128 : 64) : Math.max(8, 256 >> (t.z - 14));
      const [built, bitmap] = await Promise.all([this.buildMesh(t, t.seg, nres, abort.signal), this.loadPhoto(t, abort.signal)]);
      if (!bitmap && t.parent && t.z > 12 && t.parent.uniforms?.uNoPhoto.value === 0) {
        // The photos end at the parent's zoom: keep showing it.
        t.parent.finest = true;
        t.state = 'idle';
        return;
      }
      await new Promise<void>((done) => this.arrivals.push({ t, built, bitmap, done }));
    } catch (err) {
      if (abort.signal.aborted) t.state = 'idle';
      else {
        console.warn(`Terrain tile ${t.key} failed:`, err);
        t.state = 'error';
        t.retryAt = performance.now() + 5000;
      }
    } finally {
      this.loading--;
      this.inFlight.delete(t);
      t.abort = undefined;
      this.onTileLoaded?.();
    }
  }

  /** Turns a few arrivals into meshes, uploading their textures now rather than when first drawn. */
  private receive(): void {
    for (const a of this.arrivals.splice(0, UPLOADS_PER_FRAME)) {
      this.finish(a);
      a.done();
    }
  }

  private finish({ t, built, bitmap }: Arrival): void {
    const seg = t.seg;
    let photo = this.fallbackTexture; // outside orthophoto coverage
    if (bitmap) {
      photo = new THREE.Texture(bitmap);
      photo.flipY = false;
      photo.colorSpace = THREE.SRGBColorSpace;
      photo.anisotropy = this.maxAnisotropy;
      photo.needsUpdate = true;
      this.renderer.initTexture(photo);
      bitmap.close(); // on the GPU now
    }
    const nsize = Math.round(Math.sqrt(built.normals.length / 2));
    t.normals = normalTexture(built.normals, nsize, this.maxAnisotropy);
    this.renderer.initTexture(t.normals);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(built.position, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(built.uv, 2));
    g.setIndex(new THREE.BufferAttribute(tileIndices(seg), 1));

    const p = t.parent?.state === 'ready' ? t.parent : null;
    let from: Float32Array;
    if (p) {
      const heights = p.mesh!.geometry.getAttribute('position').array as Float32Array;
      from = heightsOnParent(heights, p.seg, seg, t.x & 1, t.y & 1, built.skirt);
    } else {
      from = new Float32Array(vertexCount(seg));
      for (let k = 0; k < from.length; k++) from[k] = built.position[k * 3 + 2];
    }
    g.setAttribute('parentHeight', new THREE.BufferAttribute(from, 1));
    g.computeBoundingSphere();
    t.uniforms = {
      uMorph: { value: 1 },
      uNormals: { value: t.normals },
      uParentMap: { value: p ? (p.mesh!.material as THREE.MeshLambertMaterial).map : null },
      uParentNormals: { value: p?.normals ?? this.flatNormals },
      uQuadrant: { value: new THREE.Vector2(t.x & 1, t.y & 1) },
      uSkirt: { value: built.skirt },
      uNoPhoto: { value: bitmap ? 0 : 1 },
    };

    const mat = new THREE.MeshLambertMaterial({ map: photo, side: THREE.DoubleSide });
    if (t.lidarRes < 1) mat.defines = { ...mat.defines, CASTLE: MOST_CASTLES };
    const uniforms = t.uniforms;
    mat.onBeforeCompile = (shader) => patchTerrain(shader, seg, uniforms);
    mat.customProgramCacheKey = () => 'terrain-v8';
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true; // the aircraft's
    mesh.position.set(built.center[0], built.center[1], 0);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    mesh.visible = false;
    t.box.min.z = built.minH - 1;
    t.box.max.z = built.maxH + 1;
    t.mesh = mesh;
    t.fade = 1;
    t.open = false;
    t.state = 'ready';
    this.setVariant(t);
    this.add(mesh);
  }

  private buildMesh(t: Tile, seg: number, nres: number, signal: AbortSignal): Promise<BuiltTile> {
    // Workers run several builds at once (they mostly wait on the network). Tiles sharing an
    // elevation tile, and blocks of neighbouring ones, go to the same worker so its cache serves them.
    const sh = t.z - Math.min(t.z, elevationMaxZ(t.z, t.x, t.y)) + 1;
    const w = this.workers[(((t.x >> sh) * 7 + (t.y >> sh) * 13) >>> 0) % this.workers.length];
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      signal.addEventListener('abort', () => {
        if (!this.pending.delete(id)) return;
        w.postMessage({ type: 'cancel', id } satisfies TerrainWorkerMsg);
        reject(new Error('cancelled'));
      });
      const msg: TerrainWorkerMsg = { type: 'build', id, z: t.z, x: t.x, y: t.y, seg, nres, origin: this.origin };
      w.postMessage(msg);
    });
  }

  /** The tile's orthophoto, or null where there is none (or it doesn't cover the whole tile). */
  private async loadPhoto(t: Tile, signal: AbortSignal): Promise<ImageBitmap | null> {
    const get = async (url: string): Promise<ImageBitmap | null> => {
      try {
        const res = await fetch(url, { signal });
        if (!res.ok) return null;
        const blob = await res.blob();
        // Where ICGC has nothing it sends an empty 854-byte PNG; IGN's all-white JPEG has 1.6 kB.
        if (blob.size < 1000 || (blob.size < 1700 && url.startsWith(FRANCE_URL))) return null;
        return await createImageBitmap(blob, { imageOrientation: 'none' });
      } catch (err) {
        if (signal.aborted) throw err;
        return null;
      }
    };
    const icgc = () => get(`${ORTHO_URL}/${t.z}/${t.x}/${t.y}.png`);
    const where = t.z < FRANCE_MIN_Z ? 'outside' : inFrance(t.z, t.x, t.y);
    if (where === 'outside') return icgc();
    const france = get(`${FRANCE_URL}&TILEMATRIX=${t.z}&TILECOL=${t.x}&TILEROW=${t.y}`);
    if (where === 'inside') return (await france) ?? icgc();
    const [fr, es] = await Promise.all([france, icgc()]);
    if (!fr) return es;
    return joinPhotos(fr, es);
  }

  private evict(): void {
    let ready = 0;
    for (const t of this.tiles.values()) if (t.state === 'ready') ready++;
    if (ready <= this.maxTiles) return;
    const old = [...this.tiles.values()]
      .filter((t) => t.state === 'ready' && t.z > ROOT_Z && t.lastUsed < this.frame - 60)
      .sort((a, b) => a.lastUsed - b.lastUsed || b.z - a.z);
    for (const t of old) {
      if (ready <= this.maxTiles * 0.8) break;
      if (t.children?.some((c) => c.state !== 'idle')) continue; // drop leaves first
      this.disposeTile(t);
      ready--;
    }
  }

  private disposeTile(t: Tile): void {
    const m = t.mesh!;
    this.remove(m);
    m.geometry.dispose();
    const mat = m.material as THREE.MeshLambertMaterial;
    if (mat.map && mat.map !== this.fallbackTexture) {
      mat.map.dispose();
    }
    mat.dispose();
    t.normals?.dispose();
    t.mesh = t.normals = t.uniforms = undefined;
    t.open = false;
    t.state = 'idle';
    if (t.children?.every((c) => c.state === 'idle' && !c.children)) {
      for (const c of t.children) this.tiles.delete(c.key);
      t.children = null;
    }
  }

  /** Zoom of the finest tile loaded at a world-frame position; -1 if there is none. */
  zoomAt(wx: number, wy: number): number {
    const [lat, lon] = fromUTM(wx + this.origin[0], wy + this.origin[1]);
    for (let z = this.maxZ; z >= ROOT_Z; z--) {
      if (this.tiles.get(`${z}/${Math.floor(lonToTileX(lon, z))}/${Math.floor(latToTileY(lat, z))}`)?.state === 'ready') return z;
    }
    return -1;
  }

  /** Ground height (m above sea level) at a world-frame position, or null if no tile is loaded there. */
  heightAt(wx: number, wy: number): number | null {
    // Exact LiDAR model where available.
    for (const r of this.regions) {
      const h = sampleRegion(r, wx + this.origin[0], wy + this.origin[1]);
      if (h !== null) return h;
    }
    // Otherwise the finest loaded tile under the point, on its own triangles.
    const [lat, lon] = fromUTM(wx + this.origin[0], wy + this.origin[1]);
    let best: Tile | null = null, u = 0, v = 0;
    for (const root of this.roots) {
      let t: Tile | null = root;
      while (t) {
        const fx = lonToTileX(lon, t.z), fy = latToTileY(lat, t.z);
        if (Math.floor(fx) !== t.x || Math.floor(fy) !== t.y) break;
        if (t.state === 'ready') {
          best = t;
          u = fx - t.x;
          v = fy - t.y;
        }
        if (!t.children) break;
        t = t.children[(Math.floor(fy * 2) - t.y * 2) * 2 + (Math.floor(fx * 2) - t.x * 2)] ?? null;
      }
      if (best) break;
    }
    if (!best?.mesh) return null;
    const z = best.mesh.geometry.getAttribute('position').array, n = best.seg;
    const i = Math.min(n - 1, Math.floor(u * n)), j = Math.min(n - 1, Math.floor(v * n)), x = u * n - i, y = v * n - j, k = j * (n + 1) + i;
    const a = z[k * 3 + 2], b = z[k * 3 + 5], c = z[(k + n + 1) * 3 + 2], d = z[(k + n + 2) * 3 + 2];
    // Same diagonal as tileIndices (mesh.ts).
    return x + y <= 1 ? a + (b - a) * x + (c - a) * y : d + (c - d) * (1 - x) + (b - d) * (1 - y);
  }
}

/** Texture for a grid of (x, y) normals; see BuiltTile.normals. */
function normalTexture(data: Uint8Array, size: number, anisotropy: number): THREE.DataTexture {
  const tex = new THREE.DataTexture(data as Uint8Array<ArrayBuffer>, size, size, THREE.RGFormat, THREE.UnsignedByteType);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = Math.min(4, anisotropy);
  tex.needsUpdate = true;
  return tex;
}

const joinCanvas = new OffscreenCanvas(256, 256);

/** A French photo with its white (outside France) pixels taken from the other one. */
async function joinPhotos(fr: ImageBitmap, es: ImageBitmap | null): Promise<ImageBitmap | null> {
  const ctx = joinCanvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(fr, 0, 0);
  const a = ctx.getImageData(0, 0, 256, 256), p = a.data;
  // A few white pixels are roofs or snow, not the edge of the photo.
  const white = new Uint8Array(65536);
  let count = 0;
  for (let i = 0; i < 65536; i++) {
    if (p[i * 4] > 249 && p[i * 4 + 1] > 249 && p[i * 4 + 2] > 249) {
      white[i] = 1;
      count++;
    }
  }
  if (count < 300) {
    es?.close();
    return fr;
  }
  fr.close();
  if (!es) return null;
  ctx.drawImage(es, 0, 0);
  es.close();
  const q = ctx.getImageData(0, 0, 256, 256).data;
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const i = y * 256 + x;
      // JPEG blurs the edge of the white area: take one pixel more around it.
      if (white[i] || (x && white[i - 1]) || (x < 255 && white[i + 1]) || (y && white[i - 256]) || (y < 255 && white[i + 256])) {
        p.set(q.subarray(i * 4, i * 4 + 4), i * 4);
      }
    }
  }
  ctx.putImageData(a, 0, 0);
  return createImageBitmap(joinCanvas);
}
