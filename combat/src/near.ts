// Which aircraft a bullet could be touching: a grid of squares on the ground, each with the aircraft whose
// surroundings reach into it. Filled again on every step.
import type * as THREE from 'three';
import type { Plane } from './plane';
import type { Side } from './planes/specs';

const NONE: readonly Plane[] = [];
const key = (x: number, y: number) => (x + 32768) * 65536 + y + 32768;

/** How far from its centre an aircraft can be hit in this step, along each axis. */
export const reachOf = (p: Plane): number => Math.max(p.spec.span * 0.6, p.spec.hull?.half ?? 0) + 16;

export class Near {
  private cells: Record<Side, Map<number, Plane[]>> = { rep: new Map(), nat: new Map() };
  private spare: Plane[][] = [];

  /** Size of the squares (m), and how far round an aircraft counts as near it. */
  constructor(private cell = 80, private reach: (p: Plane) => number = reachOf) {}

  fill(flying: Record<Side, readonly Plane[]>): void {
    for (const side of ['rep', 'nat'] as const) {
      const cells = this.cells[side];
      for (const list of cells.values()) {
        list.length = 0;
        this.spare.push(list);
      }
      cells.clear();
      for (const p of flying[side]) {
        const { cell: CELL } = this, r = this.reach(p), x1 = Math.floor((p.pos.x + r) / CELL), y1 = Math.floor((p.pos.y + r) / CELL);
        for (let x = Math.floor((p.pos.x - r) / CELL); x <= x1; x++) {
          for (let y = Math.floor((p.pos.y - r) / CELL); y <= y1; y++) {
            const k = key(x, y);
            let list = cells.get(k);
            if (!list) cells.set(k, (list = this.spare.pop() ?? []));
            list.push(p);
          }
        }
      }
    }
  }

  at(side: Side, pos: THREE.Vector3): readonly Plane[] {
    return this.cells[side].get(key(Math.floor(pos.x / this.cell), Math.floor(pos.y / this.cell))) ?? NONE;
  }
}
