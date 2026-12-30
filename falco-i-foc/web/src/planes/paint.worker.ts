/// <reference lib="webworker" />
// Paints aircraft off the main thread: it takes tenths of a second, too long in the middle of a battle.
import type { Mip } from './compress';
import { Livery, SMALL } from './livery';
import type { PlaneShape } from './shapes';

self.onmessage = (ev: MessageEvent<{ id: number; shape: PlaneShape; relief: boolean; pack: boolean; small: boolean }>) => {
  const { id, shape, relief, pack, small } = ev.data;
  try {
    const livery = new Livery(shape);
    if (pack) {
      const packed = livery.pack(relief), sheets: Mip[] = [...packed.colour, ...(packed.relief ? [...packed.relief.normals, ...packed.relief.surface] : [])];
      self.postMessage({ id, packed }, sheets.map((m) => m.data.buffer));
      return;
    }
    const painted = livery.paint(relief, small ? SMALL : 1); // fewer texels for phones
    self.postMessage({ id, painted }, [painted.colour, ...(painted.relief ? [painted.relief.normals.data.buffer, painted.relief.surface] : [])]);
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
