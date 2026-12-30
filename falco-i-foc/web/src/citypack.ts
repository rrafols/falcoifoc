// The photos of the 3D city, compressed as they arrive: a quarter of the graphics memory.
import * as THREE from 'three';
import { lite } from './device';
import PackWorker from './citypack.worker?worker';
import type { Mip } from './planes/compress';

let workers: Worker[] | null = null, nextId = 1;
const pending = new Map<number, (mips: Mip[] | null) => void>();

function start(): Worker[] {
  return Array.from({ length: Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 4) >> 1)) }, () => {
    const w = new PackWorker();
    w.onmessage = (ev: MessageEvent<{ id: number; packed?: Mip[] }>) => {
      pending.get(ev.data.id)?.(ev.data.packed ?? null);
      pending.delete(ev.data.id);
    };
    return w;
  });
}

const MIPS: THREE.TextureFilter[] = [THREE.LinearMipmapLinearFilter, THREE.LinearMipmapNearestFilter, THREE.NearestMipmapLinearFilter, THREE.NearestMipmapNearestFilter];

/** The same texture, compressed; or itself where that can't be done. Its picture is used up. */
export async function packTexture(renderer: THREE.WebGLRenderer, t: THREE.Texture): Promise<THREE.Texture> {
  const image = t.image as unknown;
  if (lite || !(image instanceof ImageBitmap) || image.width % 4 || image.height % 4 || t.flipY || !renderer.extensions.has('EXT_texture_compression_bptc')) return t;
  const { width, height } = image, id = nextId++;
  workers ??= start();
  const mips = await new Promise<Mip[] | null>((done) => {
    pending.set(id, done);
    workers![id % workers!.length].postMessage({ id, image, mips: MIPS.includes(t.minFilter) }, [image]);
  });
  if (!mips) throw new Error('City photo could not be compressed');
  const out = new THREE.CompressedTexture(mips, width, height, THREE.RGBA_BPTC_Format, THREE.UnsignedByteType, t.mapping as THREE.Mapping, t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.anisotropy, t.colorSpace);
  out.channel = t.channel;
  out.needsUpdate = true;
  t.dispose();
  return out;
}
