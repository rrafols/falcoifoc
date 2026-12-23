/// <reference lib="webworker" />
// Compresses the photos of the 3D city, off the main thread.
import { compress } from './planes/compress';

self.onmessage = (ev: MessageEvent<{ id: number; image: ImageBitmap; mips: boolean }>) => {
  const { id, image, mips } = ev.data, { width, height } = image;
  try {
    const g = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
    g.drawImage(image, 0, 0);
    image.close();
    const packed = compress(new Uint8Array(g.getImageData(0, 0, width, height).data.buffer), width, height, 'colour', mips);
    self.postMessage({ id, packed }, packed.map((m) => m.data.buffer));
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
