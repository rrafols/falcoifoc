// Who holds each place. The missions move the front, for both factions: whoever wins one keeps the place or takes it.
import { otherFaction, type Faction } from './factions';

const KEY = 'combat-front';

export class Front {
  /** Places that Foc has taken; all are Falcó's at first. */
  private taken = new Set<string>();

  constructor(private places: string[]) {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
      if (Array.isArray(saved)) for (const p of saved) if (places.includes(p)) this.taken.add(p);
    } catch {
      /* as at first */
    }
  }

  holder(place: string): Faction | null {
    return !this.places.includes(place) ? null : this.taken.has(place) ? 'red' : 'blue';
  }
  count(f: Faction): number {
    return f === 'red' ? this.taken.size : this.places.length - this.taken.size;
  }
  /** After a mission; true if the place has changed hands. */
  fought(place: string, who: Faction, won: boolean): boolean {
    const before = this.holder(place), now = won ? who : otherFaction(who);
    if (!before || before === now) return false;
    if (now === 'red') this.taken.add(place);
    else this.taken.delete(place);
    try {
      localStorage.setItem(KEY, JSON.stringify([...this.taken]));
    } catch {
      /* private window */
    }
    return true;
  }
}
