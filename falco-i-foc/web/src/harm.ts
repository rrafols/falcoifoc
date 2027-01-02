// What a battle has done to a town: where there were explosions, fires, and buildings hit or brought down. For the score
// (arcade.ts) and for the map in the newspaper (cityplan.ts). Marks (marks.ts) writes it down as it happens.

export type HarmKind = 'blast' | 'hit' | 'fire' | 'down';
/** Points of each: for whoever attacks, and against whoever defends. */
const WORTH: Record<HarmKind, number> = { blast: 10, hit: 25, fire: 40, down: 100 };
/** Nearer than this (m) it is the same building, or the same fire. The 3D cities don't say where one ends. */
const SAME: Record<HarmKind, number> = { blast: 0, hit: 12, fire: 8, down: 8 };

export interface Spot { kind: HarmKind; x: number; y: number }

export class Harm {
  spots: Spot[] = [];
  /** What it all comes to, in points. */
  worth = 0;

  /** `same`: another distance, where each house is known. */
  add(kind: HarmKind, x: number, y: number, same = SAME[kind]): void {
    const near = (k: HarmKind) => this.spots.findIndex((s) => s.kind === k && Math.hypot(s.x - x, s.y - y) < same);
    if (same && (near(kind) >= 0 || (kind === 'hit' && near('down') >= 0))) return;
    if (kind === 'down') {
      // It was only damaged until now.
      const before = near('hit');
      if (before >= 0) {
        this.spots.splice(before, 1);
        this.worth -= WORTH.hit;
      }
    }
    this.spots.push({ kind, x, y });
    this.worth += WORTH[kind];
  }
  count(kind: HarmKind): number {
    return this.spots.reduce((n, s) => n + (s.kind === kind ? 1 : 0), 0);
  }
  clear(): void {
    this.spots = [];
    this.worth = 0;
  }
}
