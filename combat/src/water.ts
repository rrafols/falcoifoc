// Where the water is, in places where heights and colours don't tell: the Ebro delta, as low as the sea, and coasts with cliffs,
// where the terrain slopes out over the water and the photo of the water lies on the rock.
// Outlines of OpenStreetMap, as distances to the shore (public/water/<place>.png, scripts/build-water.py).
import * as THREE from 'three';

/** How far out (m) the bottom can be seen. */
const PLACES: Record<string, number> = { delta: 110, costabrava: 40, guixols: 50, mallorca: 60 }, HALF = 4096; // m
const none = new THREE.DataTexture(new Uint8Array(4), 1, 1);
none.needsUpdate = true;
/** `uWaterMap`: red 128 + metres to the shore, green above 128 for rivers and lagoons. `uWaterOn`: 1 when there is one. `uShelf`: see PLACES. */
export const waterUniforms = { uWaterMap: { value: none as THREE.Texture }, uWaterOn: { value: 0 }, uShelf: { value: 110 } };

export const WATER_GLSL = /* glsl */ `
uniform sampler2D uWaterMap;
uniform float uWaterOn, uShelf;
/** Metres to the shore (more than 0 in the water), how much it is a river or a lagoon, and how much the map counts here. */
vec3 mappedWater(vec2 p) {
  vec2 a = abs(p);
  float counts = uWaterOn * (1.0 - smoothstep(${(HALF - 300).toFixed(1)}, ${(HALF - 20).toFixed(1)}, max(a.x, a.y)));
  // Read everywhere: skipped for some of four neighbouring pixels, the others would get it from far too coarse a level.
  vec2 m = texture2D(uWaterMap, p / ${(2 * HALF).toFixed(1)} + 0.5).rg * 255.0 - 128.0;
  return vec3(m.x, smoothstep(-100.0, 60.0, m.y), counts);
}`;

let pixels: Uint8ClampedArray | null = null, size = 0, wanted = '';

/** The map of a battle's place, or none. */
export async function openWater(battle: string): Promise<void> {
  const place = Object.keys(PLACES).find((p) => battle.includes(p)) ?? '';
  if (place === wanted) return;
  wanted = place;
  pixels = null;
  waterUniforms.uWaterOn.value = 0;
  if (waterUniforms.uWaterMap.value !== none) waterUniforms.uWaterMap.value.dispose();
  waterUniforms.uWaterMap.value = none;
  if (!place) return;
  waterUniforms.uShelf.value = PLACES[place];
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}water/${place}.png`);
    if (!res.ok) throw new Error(`${res.status}`);
    const image = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    if (wanted !== place) return;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size = image.width;
    const pen = canvas.getContext('2d', { willReadFrequently: true })!;
    pen.drawImage(image, 0, 0);
    pixels = pen.getImageData(0, 0, size, size).data;
    const map = new THREE.DataTexture(pixels, size, size);
    map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true;
    map.needsUpdate = true;
    waterUniforms.uWaterMap.value = map;
    waterUniforms.uWaterOn.value = 1;
  } catch (err) {
    if (wanted === place) wanted = '';
    console.warn('map of the water unavailable', err);
  }
}

/** Metres from (x, y) to the shore, negative on land, and whether it is the open sea; null where there is no map. */
export function waterAt(x: number, y: number): { shore: number; sea: boolean } | null {
  if (!pixels || Math.max(Math.abs(x), Math.abs(y)) > HALF - 150) return null;
  const o = 4 * (Math.floor(((y + HALF) / (2 * HALF)) * size) * size + Math.floor(((x + HALF) / (2 * HALF)) * size));
  return { shore: pixels[o] - 128, sea: pixels[o + 1] < 128 };
}

/** Out at sea, whatever the terrain says: it slopes out from the foot of the cliffs. */
export const isOut = (x: number, y: number): boolean => {
  const w = waterAt(x, y);
  return !!w && w.sea && w.shore > 6;
};
