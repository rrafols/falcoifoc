// The aircraft models of the arcade mode in memory: the player's blue type, and the red types of this
// wave and the next. Each takes about 100 MB on the GPU, so the rest wait until they are needed.
import type { ModelFactory } from './planes/model';
import { loadModel, unloadModel } from './planes/models';
import { prepareSkin } from './planes/skin';
import type { PlaneId, Side } from './planes/specs';

export class Fleet {
  /** By side: 'rep' is blue, 'nat' is red. */
  readonly teams: Record<Side, Map<PlaneId, ModelFactory>> = { rep: new Map(), nat: new Map() };

  /** Loads what is missing, one at a time so that the page stays responsive. */
  async load(side: Side, ids: Iterable<PlaneId>): Promise<void> {
    for (const id of ids) {
      if (this.teams[side].has(id)) continue;
      const make = await loadModel(id, side === 'rep' ? 'blue' : 'red');
      await prepareSkin(make().root);
      this.teams[side].set(id, make);
      await new Promise((done) => setTimeout(done, 0));
    }
  }

  /** Forgets every other type of a side. None of them may be on screen. */
  keep(side: Side, ids: Iterable<PlaneId>): void {
    const wanted = new Set(ids);
    for (const id of [...this.teams[side].keys()]) {
      if (wanted.has(id)) continue;
      this.teams[side].delete(id);
      unloadModel(id, side === 'rep' ? 'blue' : 'red');
    }
  }
}
