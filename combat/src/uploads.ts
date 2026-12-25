// Textures waiting to go to the GPU, a few per frame, so that they are ready before they are first
// seen; and the release of their copies in main memory once they are there.
import type * as THREE from 'three';

const waiting = new Set<THREE.Texture>();
/** Sent per frame: at least one texture, then more up to this many bytes. */
const BYTES_PER_FRAME = 24e6;

export const uploadSoon = (t: THREE.Texture): void => void waiting.add(t);
export const forgetUpload = (t: THREE.Texture): void => void waiting.delete(t);

export function runUploads(renderer: THREE.WebGLRenderer): void {
  let sent = 0;
  for (const t of waiting) {
    const { width, height } = t.image as { width: number; height: number };
    waiting.delete(t);
    renderer.initTexture(t); // nothing happens if it has been drawn already
    if ((sent += width * height * ((t as unknown as THREE.CompressedTexture).isCompressedTexture ? 1 : 4)) >= BYTES_PER_FRAME) return;
  }
}

/**
 * Drops the picture in main memory after the upload. The texture can't be uploaded again after that:
 * if the GPU loses everything, the page has to be loaded again (main.ts).
 */
export function freeAfterUpload<T extends THREE.Texture>(t: T): T {
  t.onUpdate = () => {
    const image = t.image as unknown;
    t.onUpdate = null;
    // A shader may still refer to it for one picture more: with nothing to upload, three.js doesn't try.
    t.addEventListener('dispose', () => (t.version = 0));
    if (image instanceof ImageBitmap) image.close();
    else if ((t as unknown as THREE.CompressedTexture).isCompressedTexture) t.mipmaps = [];
    else if (image instanceof HTMLCanvasElement) image.width = image.height = 0;
    else (image as { data: unknown }).data = null;
  };
  return t;
}
