// Ground photos: the "American flight, series B" of 1956-57 (IGN Spain), the first survey of the whole
// country and far closer to the 1930s than today's landscape. It is black and white, so its detail is
// combined with soft colour from the modern orthophoto.

const HISTORIC =
  'https://www.ign.es/wms/pnoa-historico?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=AMS_1956-1957' +
  '&STYLES=&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg';
const MODERN =
  'https://www.ign.es/wmts/pnoa-ma?layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible' +
  '&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image/jpeg';
const HALF = 20037508.342789244; // m, half the Web Mercator world

async function image(url: string, signal?: AbortSignal): Promise<ImageBitmap | null> {
  try {
    const res = await fetch(url, { signal });
    // The WMS reports errors as XML with status 200.
    if (!res.ok || !res.headers.get('content-type')?.startsWith('image/')) return null;
    return await createImageBitmap(await res.blob());
  } catch (err) {
    if (signal?.aborted) throw err;
    return null;
  }
}

/** One coarse modern tile colours the 64 tiles three levels below it. */
const COLOUR_LEVELS = 3;
const colours = new Map<string, Promise<ImageBitmap | null>>();

function colourTile(z: number, x: number, y: number): Promise<ImageBitmap | null> {
  const key = `${z}/${x}/${y}`;
  let p = colours.get(key);
  if (!p) {
    p = image(`${MODERN}&TileMatrix=${z}&TileCol=${x}&TileRow=${y}`);
    colours.set(key, p);
    if (colours.size > 120) colours.delete(colours.keys().next().value!);
  }
  return p;
}

const canvas = new OffscreenCanvas(256, 256);
const ctx = canvas.getContext('2d')!;

let modern = false;
/** Today's colour photos, or the 1956-57 ones. */
export function useModernPhotos(on: boolean): void {
  modern = on;
}

const BLOCKS = 32, coarse = new OffscreenCanvas(BLOCKS, BLOCKS).getContext('2d', { willReadFrequently: true })!;
/** Where the survey didn't reach, over the sea, its photos are pure white: as dark as the water round it. */
function fillBlank(photo: ImageBitmap): void {
  coarse.drawImage(photo, 0, 0, BLOCKS, BLOCKS);
  const { data } = coarse.getImageData(0, 0, BLOCKS, BLOCKS), size = 256 / BLOCKS;
  let blank = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i] > 252) blank++;
  if (blank < 20) return; // a few white roofs
  ctx.fillStyle = '#2c2c2c';
  // And half a block more, for the edges.
  for (let i = 0; i < BLOCKS * BLOCKS; i++) if (data[i * 4] > 252) ctx.fillRect((i % BLOCKS) * size - 6, Math.floor(i / BLOCKS) * size - 6, size + 12, size + 12);
}

export async function loadPhoto(z: number, x: number, y: number, signal: AbortSignal): Promise<ImageBitmap | null> {
  if (modern) return image(`${MODERN}&TileMatrix=${z}&TileCol=${x}&TileRow=${y}`, signal);
  const size = (2 * HALF) / 2 ** z;
  const bbox = [-HALF + x * size, HALF - (y + 1) * size, -HALF + (x + 1) * size, HALF - y * size].join(',');
  const up = Math.min(COLOUR_LEVELS, z - 5);
  const [photo, colour] = await Promise.all([image(`${HISTORIC}&BBOX=${bbox}`, signal), colourTile(z - up, x >> up, y >> up)]);
  if (!photo) return null;
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.drawImage(photo, 0, 0);
  fillBlank(photo);
  photo.close();
  if (colour) {
    const n = 256 >> up, sx = (x & ((1 << up) - 1)) * n, sy = (y & ((1 << up) - 1)) * n;
    const paint = () => ctx.drawImage(colour, sx, sy, n, n, 0, 0, 256, 256);
    ctx.globalAlpha = 0.3; // evens out brightness steps between the survey's photos
    paint();
    ctx.globalAlpha = 0.85;
    ctx.globalCompositeOperation = 'color';
    paint();
  }
  return canvas.transferToImageBitmap();
}
