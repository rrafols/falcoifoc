import { WATER_GLSL, waterUniforms } from '../water';
import * as THREE from 'three';
import { SCORCH_GLSL, scorchUniforms } from '../scorch';
import { floodUniforms, LAMP_LIGHT_GLSL, nearLamps } from '../citylights';
import { lite } from '../device';
import { latToTileY, lonToTileX, toUTM, tileLat, tileLon, fromUTM } from '../geo';
import { SEA_GLSL, seaUniforms } from '../sea';
import { ATMOSPHERE_GLSL, skyTime } from '../sky';
import { freeAfterUpload } from '../uploads';
import { TOWN_GLSL, townUniforms } from '../town';
import { ELEV_FINE_Z, ELEV_MAX_Z, heightsOnParent, tileIndices, tileUVs, vertexCount } from './mesh';
import { loadPhoto } from './photos';
import type { BuiltTile, TerrainWorkerMsg } from './terrain.worker';
import TerrainWorker from './terrain.worker?worker';

const ROOT_Z = 7;

/** Uniforms shared by every terrain tile: towns with a 3D city mesh loaded (x, y, radius, fade). */
export const terrainUniforms = {
  uCities: { value: Array.from({ length: 40 }, () => new THREE.Vector4()) },
  uCityCount: { value: 0 },
  /** Top-down coverage of the loaded city meshes (cities.ts); r = 1 where they hide all of the ground. */
  uCityCover: { value: null as THREE.Texture | null },
  /** Where that is: centre x, y and half-size (m); half-size 0 = none. */
  uCoverRect: { value: new THREE.Vector3() },
  /** No sea this near the centre (m), only rivers. */
  ...waterUniforms,
  uInland: { value: 0 },
  /** 1 where the mountains are bare, pale rock: what is dark on their walls is only shadow. */
  uPale: { value: 0 },
};

/** The massifs of pale rock. Elsewhere dark slopes are mostly woods, which in the photos have the very same colour as shaded rock. */
export const paleRock = (id: string): number => (/montserrat|pedraforca/.test(id) ? 1 : 0);

/** Per-tile uniforms. */
interface TileUniforms {
  /** 0 = the parent tile's shape and photo, 1 = the tile's own (fading in or out). */
  uMorph: { value: number };
  uNormals: { value: THREE.Texture | null };
  uParentMap: { value: THREE.Texture | null };
  uParentNormals: { value: THREE.Texture | null };
  /** Quadrant of the parent (0 or 1 each way). */
  uQuadrant: { value: THREE.Vector2 };
  /** Size of its cells (m). */
  uCell: { value: number };
  /** Depth of the skirt (m). */
  uSkirt: { value: number };
  /** 1 = no orthophoto here. */
  uNoPhoto: { value: number };
}

/**
 * Water: the sea in the orthophotos is near-black and differs between zoom levels, which shows tile
 * seams. Where the terrain is at sea level and the photo is dark or blue, draw waves instead: a
 * reflection of the sky, the sun's glint and a deep-water colour.
 */
function patchTerrain(shader: THREE.WebGLProgramParametersWithUniforms, seg: number, tile: TileUniforms): void {
  Object.assign(shader.uniforms, terrainUniforms, tile);
  shader.uniforms.uTime = skyTime;
  shader.uniforms.uLamps = nearLamps;
  Object.assign(shader.uniforms, floodUniforms, seaUniforms, townUniforms, scorchUniforms);
  shader.uniforms.uGridVerts = { value: (seg + 1) * (seg + 1) };
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n#ifdef TERRAIN_CITY\nuniform vec4 uCities[40];\nuniform int uCityCount;\nuniform sampler2D uCityCover;\nuniform vec3 uCoverRect;\nuniform float uCell;\nvarying float vBias;\n#endif\nuniform sampler2D uWaterMap;\nuniform float uWaterOn;\nattribute float parentHeight;\nattribute vec2 lean;\nvarying vec2 vLean;\nvarying vec3 vWorldPos;\nvarying float vSkirt;\nvarying float vSurfaceZ;\nuniform float uSkirt;\nuniform int uGridVerts;\nuniform float uMorph;')
    .replace(
      '#include <logdepthbuf_vertex>',
      `#include <logdepthbuf_vertex>
      #ifdef TERRAIN_CITY
      {
        // Behind the 3D city: for each corner, so that the GPU still knows the depth before it paints anything.
        float w = max(gl_Position.w, 1.0), inCity = 0.0;
        for (int i = 0; i < 40; i++) {
          if (i >= uCityCount) break;
          vec4 c = uCities[i];
          inCity = max(inCity, 1.0 - smoothstep(c.z, c.z + c.w, distance(vWorldPos.xy, c.xy)));
        }
        // Metres along the line of sight: enough to sink 30 m DEM bumps under the mesh,
        // and always more than any city tile's own bias (cities.ts, ≤ 25 m + 0.004 × depth).
        vBias = inCity * (40.0 + 0.01 * w);
        if (uCoverRect.z > 0.0 && inCity > 0.0) {
          // Far behind it, where all the ground up to the next corners is hidden: seen at a low angle a small bump would reach through.
          float covered = 1.0;
          for (int i = 0; i < 9; i++) {
            vec2 uv = (vWorldPos.xy + vec2(i % 3 - 1, i / 3 - 1) * uCell * 1.5 - uCoverRect.xy) / (2.0 * uCoverRect.z) + 0.5;
            covered = min(covered, any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0))) ? 0.0 : textureLod(uCityCover, uv, 0.0).r);
          }
          vBias += step(0.5, covered) * (2000.0 + 3.0 * w);
        }
        #ifdef USE_REVERSED_DEPTH_BUFFER
          gl_Position.z *= w / (w + vBias); // depth ≈ near / distance
        #endif
      }
      #endif`,
    )
    .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 0.0, 1.0); // the real one is a texture')
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      transformed.z = mix(parentHeight, transformed.z, uMorph);
      // Out at sea there is no ground above the water, whatever the terrain model says at the foot of the cliffs.
      if (uWaterOn > 0.0) {
        vec2 place = (modelMatrix * vec4(transformed, 1.0)).xy;
        vec2 shore = textureLod(uWaterMap, place / 8192.0 + 0.5, 0.0).rg * 255.0 - 128.0;
        float lip = gl_VertexID >= uGridVerts ? uSkirt : 0.0;
        if (max(abs(place.x), abs(place.y)) < 4000.0 && shore.y < 0.0) transformed.z = mix(transformed.z, min(transformed.z, -lip), smoothstep(1.0, 8.0, shore.x));
      }
      vLean = lean;
      vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
      vSkirt = gl_VertexID >= uGridVerts ? 1.0 : 0.0;
      vSurfaceZ = transformed.z + vSkirt * uSkirt; // on a skirt, the height of the edge it hangs from`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace(
      '#include <common>',
      `#include <common>
      #ifdef TERRAIN_CITY
        varying float vBias;
      #endif
      varying vec3 vWorldPos;
      varying float vSkirt;
      varying float vSurfaceZ;
      varying vec2 vLean;
      ${WATER_GLSL}
      uniform float uPale;
      uniform float uTime;
      uniform float uMorph;
      uniform float uNoPhoto, uInland, uSkirt;
      uniform vec2 uQuadrant;
      uniform sampler2D uNormals;
      uniform sampler2D uParentMap;
      uniform sampler2D uParentNormals;
      ${ATMOSPHERE_GLSL}
      ${LAMP_LIGHT_GLSL}
      ${TOWN_GLSL}
      ${SCORCH_GLSL}

      /** The outer samples of a normal grid lie on the tile's edges, not half a texel inside. */
      vec2 normalXY(sampler2D grid, vec2 uv) {
        float n = float(textureSize(grid, 0).x);
        return (texture2D(grid, (uv * (n - 1.0) + 0.5) / n).rg * 255.0 - 128.0) / 127.0;
      }

      ${SEA_GLSL}
      float rockNoise(vec3 p) {
        vec3 i = floor(p), f = p - i;
        f = f * f * (3.0 - 2.0 * f);
        vec2 a = i.xy + i.z * vec2(37.0, 17.0), b = a + vec2(37.0, 17.0);
        vec4 lo = vec4(hash(a), hash(a + vec2(1, 0)), hash(a + vec2(0, 1)), hash(a + vec2(1, 1))), hi = vec4(hash(b), hash(b + vec2(1, 0)), hash(b + vec2(0, 1)), hash(b + vec2(1, 1)));
        vec4 m = mix(lo, hi, f.z);
        return mix(mix(m.x, m.y, f.x), mix(m.z, m.w, f.x), f.y);
      }
      /** Light and shade of bare rock, about 1: ledges, cracks and grain, none smaller than a pixel. */
      float cliffRock(vec3 p, float pixel) {
        vec3 q = p + 5.0 * sin(p.yzx * 0.043 + p.zxy * 0.021);
        float sum = 0.0, size = 34.0, much = 0.42;
        for (int i = 0; i < ${lite ? 3 : 5}; i++) {
          float seen = 1.0 - smoothstep(0.25, 0.7, pixel / size);
          if (seen <= 0.0) break;
          vec3 s = q / size * vec3(1.0, 1.0, i < 2 ? 1.5 : 1.1); // layers lie down
          // Ridged: thin dark cracks between lumps; lit from above, so each lump is brighter on top.
          float n = rockNoise(s), up = i < 2 ? rockNoise(s + vec3(0.0, 0.0, 0.35)) : 0.5;
          sum += seen * much * ((n - up) * 1.5 + 0.55 - 1.35 * smoothstep(0.14, 0.0, abs(n - 0.5)) * 0.5 - 0.46);
          size *= 0.42;
          much *= 0.84;
          q = q.yxz + 13.7;
        }
        return clamp(1.0 + sum, 0.35, 1.7);
      }`,
    )
    .replace(
      '#include <map_fragment>',
      `// By the sea there are only hairline gaps to hide, and long skirts would stand in front of a neighbour under the 3D city.
      if (vSkirt * uSkirt > 2.0 && vSurfaceZ < 3.0) discard;
      vec4 photo = texture2D(map, vMapUv);
      // On a cliff a photo from above is smeared down the face: only its colour is good. The rock is made up, layer by layer.
      float cliff = length(normalXY(uNormals, vMapUv));
      cliff = smoothstep(0.7, 0.88, cliff) * smoothstep(20.0, 60.0, vSurfaceZ);
      vec2 parentUv = (vMapUv + uQuadrant) * 0.5;
      if (uMorph < 1.0) photo = mix(texture2D(uParentMap, parentUv), photo, uMorph);
      // How steep it is over some 20 m: judged bump by bump, a shaded wall comes out in patches.
      float wallish = smoothstep(0.64, 0.78, length(vLean)) * smoothstep(20.0, 60.0, vSurfaceZ);
      float slope = max(wallish, smoothstep(0.5, 0.72, length(normalXY(uNormals, vMapUv))) * smoothstep(20.0, 60.0, vSurfaceZ));
      if (slope > 0.0) {
        vec2 wide = max(fwidth(vWorldPos.xy), vec2(1e-3));
        float pixel = max(length(wide), fwidth(vWorldPos.z));
        // Colour of some 12 m around, not of the thin line that is stretched.
        float texel = float(textureSize(map, 0).x) * length(fwidth(vMapUv)), metres = pixel / max(texel, 1e-4);
        vec3 tone = textureLod(map, vMapUv, clamp(log2(7.0 / max(metres, 0.05)), 0.0, 5.0)).rgb;
        float grey = dot(tone, vec3(0.2126, 0.7152, 0.0722));
        // Dark and green is a wood; dark and blue, or dark on a cliff, is rock in the shadow of that day, which isn't today's: nearly as
        // light as the rest. Dark and brown is heather or a burnt meadow, and stays.
        float leafy = smoothstep(1.06, 1.25, tone.g / max(0.5 * (tone.r + tone.b), 1e-3)) * smoothstep(0.24, 0.12, grey);
        float shade = uPale * (1.0 - leafy) * max(wallish, smoothstep(0.95, 1.2, tone.b / max(tone.r, 1e-3)));
        float lit = mix(grey, mix(0.2, grey, smoothstep(0.08, 0.28, grey)), shade), gain = min(lit / max(grey, 4e-3), 9.0);
        vec3 hue = mix(tone / max(grey, 4e-3), vec3(1.07, 1.0, 0.9), mix(0.6, 1.0, smoothstep(1.3, 2.5, gain)) * shade);
        // The blue of that shadow goes too.
        photo.rgb = mix(photo.rgb, dot(photo.rgb, vec3(0.2126, 0.7152, 0.0722)) * hue, 0.8 * smoothstep(1.3, 2.5, gain));
        photo.rgb = mix(photo.rgb, mix(photo.rgb * gain, hue * lit, 1.0 - smoothstep(1.0, 4.0, 5.0 - gain)), slope);
        if (cliff > 0.0) {
          // A little of the photo stays: more where there are trees.
          vec3 face = mix(photo.rgb, hue * lit, mix(0.9, 0.5, leafy)) * cliffRock(vWorldPos, pixel);
          photo.rgb = mix(photo.rgb, face, cliff * (1.0 - smoothstep(25.0, 70.0, pixel)));
        }
      }
      // Among the houses of an old photo one flies lower than it was meant for: some grain, where its own runs out.
      if (uTownRect.w > 0.5 && uTownRect.z > 1000.0) {
        float grainy = fwidth(vWorldPos.x) + fwidth(vWorldPos.y), blur = float(textureSize(map, 0).x) * length(fwidth(vMapUv));
        float grain = 0.6 * rockNoise(vec3(vWorldPos.xy * 0.9, 0.0)) + 0.4 * rockNoise(vec3(vWorldPos.xy * 3.7, 5.0));
        photo.rgb *= 1.0 + 0.55 * (grain - 0.5) * smoothstep(0.8, 0.15, blur) * smoothstep(0.6, 0.15, grainy);
      }
      if (uScorches > 0) {
        float burnt = scorched(vWorldPos.xy, 0.0);
        if (burnt > 0.0) {
          float grain = rockNoise(vec3(vWorldPos.xy * 0.35, 2.0)) * 0.6 + rockNoise(vec3(vWorldPos.xy * 1.9, 8.0)) * 0.4;
          burnt = scorched(vWorldPos.xy, (grain - 0.35) * 0.7);
          photo.rgb = mix(photo.rgb, vec3(0.018, 0.016, 0.014) + 0.03 * grain, burnt);
        }
      }
      vec3 mapped = mappedWater(vWorldPos.xy);
      // The photo of the water that lies on the rock beside it: rock instead.
      if (mapped.z > 0.0 && mapped.y < 0.5 && mapped.x > -90.0 && vSurfaceZ > 1.0) {
        vec3 wet = textureLod(map, vMapUv, 1.0).rgb;
        float sunk = smoothstep(0.98, 1.12, wet.b / max(wet.g, 1e-3)) * smoothstep(0.13, 0.05, dot(wet, vec3(0.2126, 0.7152, 0.0722)));
        sunk *= mapped.z * smoothstep(1.0, 3.0, vSurfaceZ) * smoothstep(-90.0, -60.0, mapped.x);
        if (sunk > 0.0) photo.rgb = mix(photo.rgb, vec3(0.25, 0.225, 0.19) * cliffRock(vWorldPos, max(length(fwidth(vWorldPos)), 1e-3)), sunk);
      }
      diffuseColor.rgb *= photo.rgb;
      // Judged on a blurred photo, so foam, glitter and boats don't punch holes in the sea.
      vec3 smoothed = texture2D(map, vMapUv, 3.0).rgb;
      float luma = dot(smoothed, vec3(0.2126, 0.7152, 0.0722)); // linear
      float blue = smoothstep(1.06, 1.6, smoothed.b / max(smoothed.r, 1e-3));
      float darkest = mix(0.055, 0.24, blue);
      // Terrain models are noisy over shallow water, so
      // sea-coloured ground counts up to 2 m; anything greener only at sea level.
      float top = mix(0.7, 2.2, smoothstep(0.76, 0.96, smoothed.b / max(smoothed.g, 1e-3)));
      // At the foot of a cliff the terrain model slopes out over the sea, which is black in the photo, and bluer than any wood.
      vec2 lean = normalXY(uNormals, vMapUv);
      top = mix(top, 16.0, (1.0 - smoothstep(0.03, 0.05, luma)) * smoothstep(1.0, 1.15, smoothed.b / max(smoothed.g, 1e-3)) * blue * (1.0 - smoothstep(0.25, 0.5, dot(lean, lean))));
      float water = (1.0 - smoothstep(top * 0.5, top, vSurfaceZ)) * max(1.0 - smoothstep(darkest, darkest * 1.7, luma), uNoPhoto);
      // Rivers near the sea are nearly as low as it: there, only what the photo shows.
      if (uInland > 0.0) water *= smoothstep(uInland, uInland * 1.2, length(vWorldPos.xy));
      // Where there is a map of the water it decides: the bottom shows near the shore, and in rivers and lagoons all over.
      // Farther out than the map: old photos show the sea as pale as any field, but nothing on these coasts lies so low.
      if (uWaterOn > 0.5 && uShelf < 100.0) water = max(water, 1.0 - smoothstep(0.2, 0.7, vSurfaceZ));
      if (mapped.z > 0.0) {
        float deep = mix(0.25 + 0.75 * smoothstep(5.0 * uShelf / 110.0, uShelf, mapped.x), 0.25 + 0.3 * smoothstep(2.0, 60.0, mapped.x), mapped.y);
        water = mix(water, smoothstep(-2.0, 3.0, mapped.x) * max(deep, uNoPhoto), mapped.z);
      }`,
    )
    .replace(
      '#include <normal_fragment_begin>',
      `vec2 nxy = normalXY(uNormals, vMapUv);
      if (uMorph < 1.0) nxy = mix(normalXY(uParentNormals, parentUv), nxy, uMorph);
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
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
      if (uTownRect.w > 0.5) {
        vec2 share = townLight(vWorldPos.xy, 0.0);
        reflectedLight.directDiffuse *= share.x;
        reflectedLight.indirectDiffuse *= share.y;
      }
      #if NUM_DIR_LIGHTS > 0
      {
        // A ledge on a wall that looks away from the sun is in the shadow of the wall: judged on the slope of some 20 m around.
        vec2 wall = vLean;
        float facing = dot(normalize((viewMatrix * vec4(wall, sqrt(max(1.0 - dot(wall, wall), 0.01)), 0.0)).xyz), directionalLights[0].direction);
        float hidden = smoothstep(0.4, 0.65, length(wall)) * smoothstep(0.1, -0.12, facing);
        reflectedLight.directDiffuse *= 1.0 - hidden;
        reflectedLight.directSpecular *= 1.0 - hidden;
      }
      #endif`,
    )
    .replace(
      '#include <opaque_fragment>',
      `if (water < 1.0) outgoingLight *= 1.0 - 0.58 * cloudShade(vWorldPos);
      if (cityNight() > 0.0) {
        // Among buildings of its own (town.ts) the light is for the walls.
        float ours = uTownRect.w > 0.5 && all(lessThan(abs(vWorldPos.xy - uTownRect.xy), vec2(uTownRect.z))) ? 1.0 : 0.0;
        outgoingLight += cityNight() * (lampLight(vWorldPos) * (0.35 + 1.6 * diffuseColor.rgb) * mix(1.0, 0.4, ours) + floodLight(vWorldPos, diffuseColor.rgb) * mix(1.0, 0.1, ours));
      }
      if (water > 0.0) {
        vec3 toEye = cameraPosition - vWorldPos;
        float eyeDist = length(toEye);
        // Size of a pixel on a level sea. Not from vWorldPos: skirts showing through the hairline gaps
        // between tiles are vertical, and would come out as specks.
        vec3 view = toEye / eyeDist;
        // Nor the waves: where the line of sight meets the sea, so that they go on across the seams, at whatever height each tile is.
        vec2 at = view.z > 0.01 ? cameraPosition.xy - view.xy * (cameraPosition.z / view.z) : vWorldPos.xy;
        vec3 sea = waterColor(at, view, eyeDist * length(fwidth(view)) / max(view.z, 0.003));
        // Shallow water lets the bottom through.
        outgoingLight = mix(outgoingLight, sea, mapped.z > 0.0 ? water : smoothstep(0.0, 1.0, water));
      }
      #include <opaque_fragment>`,
    )
    .replace('#include <logdepthbuf_fragment>', `#if defined( TERRAIN_CITY ) && defined( USE_LOGARITHMIC_DEPTH_BUFFER )
        gl_FragDepth = log2( vFragDepth + vBias ) * logDepthBufFC * 0.5;
      #else
        #include <logdepthbuf_fragment>
      #endif`);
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
  retryAt: number;
  seg: number; // mesh cells per side
  /** On steep ground: finer heights, mesh and photos. */
  fine: boolean;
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

/** The same for every tile with as many cells: one copy on the GPU. */
const shared = new Map<number, { index: THREE.BufferAttribute; uv: THREE.BufferAttribute }>();
function sharedAttributes(seg: number) {
  let a = shared.get(seg);
  if (!a) shared.set(seg, (a = { index: new THREE.BufferAttribute(tileIndices(seg), 1), uv: new THREE.BufferAttribute(tileUVs(seg), 2) }));
  return a;
}

const FADE_TIME = 0.25; // s
/** Arrivals sent to the GPU per frame: uploading dozens at once drops frames. */
const UPLOADS_PER_FRAME = 6;
/** Tiles that would be passed within this time (s) aren't worth fetching at the current speed. */
const MIN_USEFUL_TIME = 1.2;
/** How far ahead of the aircraft to fetch (s of flight). */
const LOOKAHEAD = 3;
/** Open sea is drawn by the water shader: no need for photos of it closer than this. */
/** Mountainsides: ground that climbs this much of the width of its tile. */
const STEEP = 0.22;
const steep = (t: Tile): boolean => t.state === 'ready' && t.box.max.z - t.box.min.z - 2 > t.sizeM * STEEP;
/** Fields, towns and beaches: ground that climbs less than this. */
const LEVEL = 0.07;
const level = (t: Tile): boolean => t.state === 'ready' && t.box.max.z - t.box.min.z - 2 < t.sizeM * LEVEL;
const SEA_MAX_Z = 15;
/** Under the 3D city nobody sees the ground. */
const COVERED_MAX_Z = 16;

export interface TerrainStats {
  rendered: number;
  loaded: number;
  loading: number;
  maxZ: number;
}

/**
 * Quadtree terrain over Web Mercator XYZ tiles, rendered in the UTM world frame.
 * Elevation: Mapterhorn (terrain.worker.ts); texture: the 1956-57 aerial survey (photos.ts).
 * Tiles fade between levels: a new tile starts with its parent's shape and photo and morphs into its
 * own, and does the reverse before its parent takes over again.
 */
export class Terrain extends THREE.Group {
  lodFactor = 2.4; // split a tile when the camera is closer than lodFactor × its size
  /** The 1956-57 photos have about 1 m of detail: 0.9 m per pixel at z17. */
  maxZ = 17;
  /** Finest zoom on steep ground: its photos close by. */
  closeUp = 17;
  /** For a picture: pixels of the height of the screen; splits until every pixel has one of the photo. 0 = as `lodFactor` says. */
  sharp = 0;
  maxConcurrent = 20;
  /** Loads allowed at once right now: main.ts lowers it while city tiles are downloading. */
  concurrency = 20;
  /** Whether something hides the ground everywhere in a box (the 3D city; set by main.ts). */
  isCovered: (box: THREE.Box3) => boolean = () => false;
  /** Whether some of the 3D city stands inside a box (set by main.ts). */
  hasCity: (box: THREE.Box3) => boolean = () => true;
  private cityKey = '';
  private closed = false;
  maxTiles = lite ? 320 : 1300;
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
  private fallbackTexture: THREE.Texture;
  private flatNormals: THREE.Texture;
  private frustum = new THREE.Frustum();
  private projScreen = new THREE.Matrix4();
  private maxAnisotropy: number;
  onTileLoaded?: () => void;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private origin: [number, number],
    zone: number,
    centre: [lat: number, lon: number],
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
      w.postMessage({ type: 'zone', zone } satisfies TerrainWorkerMsg);
      this.workers.push(w);
    }

    const x0 = Math.floor(lonToTileX(centre[1] - 1.6, ROOT_Z)), x1 = Math.floor(lonToTileX(centre[1] + 1.6, ROOT_Z));
    const y0 = Math.floor(latToTileY(centre[0] + 1.2, ROOT_Z)), y1 = Math.floor(latToTileY(centre[0] - 1.2, ROOT_Z));
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) this.roots.push(this.getTile(ROOT_Z, x, y, null));
  }

  get stats(): TerrainStats {
    let loaded = 0, maxZ = 0;
    for (const t of this.tiles.values()) if (t.state === 'ready') loaded++;
    for (const t of this.rendered) maxZ = Math.max(maxZ, t.z);
    return { rendered: this.rendered.length, loaded, loading: this.loading, maxZ };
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
      sizeM: box.max.x - box.min.x, lastUsed: 0, retryAt: 0,
      seg: 32, fine: false, open: false, finest: false, fade: 1, seen: -10, wanted: -10,
    };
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
    // From the lens: closer looks need finer tiles, and there are fewer of them in sight.
    const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), lod = this.sharp ? Math.max(this.lodFactor, Math.min(this.sharp / (512 * half), (lite ? 1.6 : 3.2) / half)) : this.lodFactor;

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
      return Math.max(this.maxZ, t.z >= 16 && t.fine && steep(t) ? this.closeUp : 0);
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
      t.mesh!.visible = !(t.fade >= 1 && this.isCovered(t.box)); // nobody sees the ground under the city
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

  /** Tiles near towns with a 3D mesh need the depth-writing shader. */
  private updateVariants(): void {
    const cities = terrainUniforms.uCities.value.slice(0, terrainUniforms.uCityCount.value);
    const key = cities.map((c) => `${c.x | 0},${c.y | 0}`).join(';');
    if (key === this.cityKey && this.frame % 40) return; // the city also grows as it loads
    this.cityKey = key;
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
    city &&= this.hasCity(t.box);
    const defs = (mat.defines ??= {});
    if ('TERRAIN_CITY' in defs === city) return;
    if (city) defs.TERRAIN_CITY = 1;
    else delete defs.TERRAIN_CITY;
    mat.needsUpdate = true;
  }

  /** Smoothed camera velocity; a jump (teleport, camera change) resets it. */
  private trackVelocity(cam: THREE.Vector3, dt: number): void {
    const v = cam.clone().sub(this.lastCam).divideScalar(dt);
    this.lastCam.copy(cam);
    if (!(v.length() < 12_000)) this.velocity.set(0, 0, 0);
    else this.velocity.lerp(v, 1 - Math.exp(-dt * 4));
  }

  private async load(t: Tile): Promise<void> {
    t.state = 'loading';
    t.wanted = this.frame;
    this.loading++;
    this.inFlight.add(t);
    const abort = (t.abort = new AbortController());
    try {
      // Steep ground gets all the detail there is: cells of 1.8 m near by, and slopes from heights 0.9 m apart.
      t.fine = !lite && t.z >= 16 && !!t.parent && steep(t.parent);
      // Nearly level ground needs no more corners up close than from afar: its light and shade come from the picture of the slopes.
      t.seg = t.z <= 15 || (t.parent && level(t.parent)) ? 32 : t.fine && t.z === 17 ? 128 : 64;
      const nres = t.z <= 15 || (t.fine && t.z <= 17) ? 256 : 128;
      const [built, bitmap] = await Promise.all([this.buildMesh(t, t.seg, nres, abort.signal), loadPhoto(t.z, t.x, t.y, abort.signal)]);
      if (!bitmap && t.parent && t.z > 12 && t.parent.uniforms?.uNoPhoto.value === 0) {
        // The photos end at the parent's zoom: keep showing it.
        t.parent.finest = true;
        t.state = 'idle';
        return;
      }
      if (this.closed) {
        bitmap?.close();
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
    t.normals = freeAfterUpload(normalTexture(built.normals, nsize, this.maxAnisotropy));
    this.renderer.initTexture(t.normals);

    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(built.position, 3));
    g.setAttribute('uv', sharedAttributes(seg).uv);
    g.setIndex(sharedAttributes(seg).index);

    const p = t.parent?.state === 'ready' ? t.parent : null;
    let from: Float32Array;
    if (p) {
      const heights = p.mesh!.geometry.getAttribute('position').array as Float32Array;
      from = heightsOnParent(heights, p.seg, seg, t.x & 1, t.y & 1, built.skirt);
    } else {
      from = new Float32Array(vertexCount(seg));
      for (let k = 0; k < from.length; k++) from[k] = built.position[k * 3 + 2];
    }
    g.setAttribute('lean', new THREE.BufferAttribute(built.lean, 2));
    g.setAttribute('parentHeight', new THREE.BufferAttribute(from, 1));
    g.computeBoundingSphere();
    t.uniforms = {
      uMorph: { value: 1 },
      uNormals: { value: t.normals },
      uParentMap: { value: p ? (p.mesh!.material as THREE.MeshLambertMaterial).map : null },
      uParentNormals: { value: p?.normals ?? this.flatNormals },
      uQuadrant: { value: new THREE.Vector2(t.x & 1, t.y & 1) },
      uSkirt: { value: built.skirt },
      uCell: { value: t.sizeM / seg },
      uNoPhoto: { value: bitmap ? 0 : 1 },
    };

    const mat = new THREE.MeshLambertMaterial({ map: photo, side: THREE.DoubleSide });
    const uniforms = t.uniforms;
    mat.onBeforeCompile = (shader) => patchTerrain(shader, seg, uniforms);
    mat.customProgramCacheKey = () => 'terrain';
    const mesh = new THREE.Mesh(g, mat);
    mesh.receiveShadow = true; // the aircraft's
    mesh.renderOrder = 50; // after the city, which hides most of it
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
    const sh = t.z - Math.min(t.z, t.fine ? ELEV_FINE_Z : ELEV_MAX_Z) + 1;
    const w = this.workers[(((t.x >> sh) * 7 + (t.y >> sh) * 13) >>> 0) % this.workers.length];
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      signal.addEventListener('abort', () => {
        if (!this.pending.delete(id)) return;
        w.postMessage({ type: 'cancel', id } satisfies TerrainWorkerMsg);
        reject(new Error('cancelled'));
      });
      const msg: TerrainWorkerMsg = { type: 'build', id, z: t.z, x: t.x, y: t.y, seg, nres, top: t.fine ? ELEV_FINE_Z : ELEV_MAX_Z, origin: this.origin };
      w.postMessage(msg);
    });
  }

  /** For good: another place takes over. */
  dispose(): void {
    this.closed = true;
    for (const t of this.inFlight) t.abort?.abort();
    for (const a of this.arrivals.splice(0)) {
      a.bitmap?.close();
      a.done();
    }
    for (const w of this.workers) w.terminate();
    for (const t of [...this.tiles.values()]) if (t.mesh) this.disposeTile(t);
    this.tiles.clear();
    this.roots.length = this.rendered.length = 0;
    this.fallbackTexture.dispose();
    this.flatNormals.dispose();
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
    m.geometry.setIndex(null).deleteAttribute('uv'); // shared: disposing would delete them for all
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

  /** Ground height (m above sea level) at a world-frame position, or null if no tile is loaded there. */
  heightAt(wx: number, wy: number): number | null {
    // The finest loaded tile under the point, interpolated on its own vertex grid.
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
    const i = Math.min(n - 1, Math.floor(u * n)), j = Math.min(n - 1, Math.floor(v * n));
    const a = u * n - i, b = v * n - j, k = j * (n + 1) + i;
    const at = (q: number) => z[q * 3 + 2];
    return (at(k) * (1 - a) + at(k + 1) * a) * (1 - b) + (at(k + n + 1) * (1 - a) + at(k + n + 2) * a) * b;
  }

  /** Zoom level of the finest tile loaded under a position (-1: none). */
  zoomAt(wx: number, wy: number): number {
    const [lat, lon] = fromUTM(wx + this.origin[0], wy + this.origin[1]);
    for (let z = Math.max(this.maxZ, this.closeUp); z >= ROOT_Z; z--) {
      if (this.tiles.get(`${z}/${Math.floor(lonToTileX(lon, z))}/${Math.floor(latToTileY(lat, z))}`)?.state === 'ready') return z;
    }
    return -1;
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
