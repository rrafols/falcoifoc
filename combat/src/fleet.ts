// The aircraft models of the arcade mode in memory: the player's type, and the enemy's types of this
// wave and the next. Each takes 25 to 100 MB on the GPU, so the rest wait until they are needed.
import type { ModelFactory } from './planes/model';
import { loadModel, unloadModel } from './planes/models';
import { prepareFar } from './planes/far';
import type { Paint } from './planes/livery';
import { prepareSkin } from './planes/skin';
import type { PlaneId, Side } from './planes/specs';

export class Fleet {
  /** By side: 'rep' is the player's, 'nat' the enemy's. */
  readonly teams: Record<Side, Map<PlaneId, ModelFactory>> = { rep: new Map(), nat: new Map() };

  /** Colours of each team, from the next time something is loaded. */
  readonly paint: Record<Side, Paint> = { rep: 'blue', nat: 'red' };
  private painted: Record<Side, Paint> = { rep: 'blue', nat: 'red' };

  /** Loads what is missing, one at a time so that the page stays responsive. */
  async load(side: Side, ids: Iterable<PlaneId>): Promise<void> {
    // Both sides before anything is loaded: when they swap colours, one would free the models the other has just taken.
    for (const s of ['rep', 'nat'] as const) {
      if (this.painted[s] === this.paint[s]) continue;
      this.keep(s, []);
      this.painted[s] = this.paint[s];
    }
    for (const id of ids) {
      if (this.teams[side].has(id)) continue;
      const make = await loadModel(id, this.painted[side]);
      const { root } = make();
      await prepareSkin(root);
      await prepareFar(root);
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
      unloadModel(id, this.painted[side]);
    }
  }
}
