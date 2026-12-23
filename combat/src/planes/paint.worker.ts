/// <reference lib="webworker" />
// Paints aircraft off the main thread: it takes tens of milliseconds, too long in the middle of a battle.
import { Livery } from './livery';
import type { PlaneShape } from './shapes';

self.onmessage = (ev: MessageEvent<{ id: number; shape: PlaneShape; relief: boolean }>) => {
  const { id, shape, relief } = ev.data;
  try {
    const painted = new Livery(shape).paint(relief);
    self.postMessage({ id, painted }, [painted.colour, ...(painted.relief ? [painted.relief.normals.buffer, painted.relief.surface] : [])]);
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
