/// <reference lib="webworker" />
// Paints aircraft off the main thread: it takes tenths of a second, too long in the middle of a battle.
import { halve, type Mip } from './compress';
import { H, Livery, W, type Painted } from './livery';
import type { PlaneShape } from './shapes';

/** Half as wide and high, for phones. */
async function smaller({ colour, relief }: Painted): Promise<Painted> {
  const half = async (b: ImageBitmap) => {
    const out = await createImageBitmap(b, { resizeWidth: W / 2, resizeHeight: H / 2, resizeQuality: 'high' });
    b.close();
    return out;
  };
  return { colour: await half(colour), relief: relief && { normals: halve({ data: relief.normals, width: W, height: H }, false).data, surface: await half(relief.surface) } };
}

self.onmessage = async (ev: MessageEvent<{ id: number; shape: PlaneShape; relief: boolean; pack: boolean; small: boolean }>) => {
  const { id, shape, relief, pack, small } = ev.data;
  try {
    const livery = new Livery(shape);
    if (pack) {
      const packed = livery.pack(relief), sheets: Mip[] = [...packed.colour, ...(packed.relief ? [...packed.relief.normals, ...packed.relief.surface] : [])];
      self.postMessage({ id, packed }, sheets.map((m) => m.data.buffer));
      return;
    }
    const painted = small ? await smaller(livery.paint(relief)) : livery.paint(relief);
    self.postMessage({ id, painted }, [painted.colour, ...(painted.relief ? [painted.relief.normals.buffer, painted.relief.surface] : [])]);
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
