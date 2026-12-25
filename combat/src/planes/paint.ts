// The textures of the coded aircraft. The blue and the red one of a type differ only in colour: they
// share the panel lines and rivets (normals) and the bare metal (surface).
import * as THREE from 'three';
import { lite } from '../device';
import { forgetUpload, freeAfterUpload, uploadSoon } from '../uploads';
import type { Mip } from './compress';
import { Livery, SMALL, squadron, type Packed, type Painted } from './livery';
import PaintWorker from './paint.worker?worker';
import type { PlaneShape } from './shapes';

type Sheets = { painted: Painted } | { packed: Packed };
let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, (p: Sheets | null) => void>();
let pack = false;
/** Compressed textures, where the graphics card has all three formats (computers do; phones don't). */
export function useCompression(renderer: THREE.WebGLRenderer): void {
  pack = ['EXT_texture_compression_bptc', 'EXT_texture_compression_rgtc', 'WEBGL_compressed_texture_s3tc'].every((name) => renderer.extensions.has(name));
}

async function paint(shape: PlaneShape, relief: boolean): Promise<Sheets> {
  if (!worker) {
    worker = new PaintWorker();
    worker.onmessage = (ev: MessageEvent<{ id: number; painted?: Painted; packed?: Packed }>) => {
      const { id, painted, packed } = ev.data;
      pending.get(id)?.(painted ? { painted } : packed ? { packed } : null);
      pending.delete(id);
    };
    worker.onerror = () => {
      for (const done of pending.values()) done(null);
      pending.clear();
    };
  }
  const id = nextId++;
  const sheets = await new Promise<Sheets | null>((done) => {
    pending.set(id, done);
    worker!.postMessage({ id, shape, relief, pack, small: lite });
  });
  return sheets ?? { painted: new Livery(shape).paint(relief, lite ? SMALL : 1) }; // no worker: here, then
}

const ready = <T extends THREE.Texture>(t: T): T => {
  t.flipY = false;
  t.anisotropy = 8;
  t.needsUpdate = true;
  uploadSoon(t);
  return freeAfterUpload(t);
};
function compressed(mips: Mip[], format: THREE.CompressedPixelFormat): THREE.CompressedTexture {
  const t = new THREE.CompressedTexture(mips, mips[0].width, mips[0].height, format, THREE.UnsignedByteType);
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  return t;
}
const drop = (t: THREE.Texture) => {
  forgetUpload(t);
  t.dispose();
};

interface Relief {
  normals: THREE.Texture;
  surface: THREE.Texture;
}
const reliefs = new Map<string, { made: Promise<Relief>; users: number }>();

export interface PaintTextures extends Relief {
  map: THREE.Texture;
  dispose(): void;
}

export async function paintTextures(shape: PlaneShape): Promise<PaintTextures> {
  const key = `${shape.id}/${squadron(shape.paint) ? 'blue' : shape.paint}`;
  const known = reliefs.get(key), painting = paint(shape, !known);
  const shared = known ?? {
    users: 0,
    made: painting.then((sheets) => {
      if ('packed' in sheets) {
        const { normals, surface } = sheets.packed.relief!;
        return { normals: ready(compressed(normals, THREE.RED_GREEN_RGTC2_Format)), surface: ready(compressed(surface, THREE.RGB_S3TC_DXT1_Format)) };
      }
      const { relief } = sheets.painted;
      const normals = new THREE.DataTexture(relief!.normals.data, relief!.normals.width, relief!.normals.height);
      normals.minFilter = THREE.LinearMipmapLinearFilter;
      normals.magFilter = THREE.LinearFilter;
      normals.generateMipmaps = true;
      return { normals: ready(normals), surface: ready(new THREE.Texture(relief!.surface)) };
    }),
  };
  shared.users++;
  reliefs.set(key, shared);
  const sheets = await painting, map = 'packed' in sheets ? compressed(sheets.packed.colour, THREE.RGBA_BPTC_Format) : new THREE.Texture(sheets.painted.colour);
  map.colorSpace = THREE.SRGBColorSpace;
  const relief = await shared.made;
  return {
    map: ready(map),
    ...relief,
    dispose() {
      drop(map);
      if (--shared.users) return;
      reliefs.delete(key);
      drop(relief.normals);
      drop(relief.surface);
    },
  };
}
