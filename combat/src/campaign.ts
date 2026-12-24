// The campaign: the historical missions in order of date. The squadron has so many aircraft, and those that are
// lost stay lost; a few new ones arrive after each mission
// that is won. Missions that go wrong are not repeated.
import { CAMPAIGN } from './arcade';

const KEY = 'combat-campaign';
export const START = 24;
const MOST = 30, WON = 4; // aircraft

export class Campaign {
  /** The next mission, from 0. */
  at = 0;
  stock = START;
  score = 0;
  results: boolean[] = [];

  constructor() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
      if (!s || !Array.isArray(s.results) || s.results.length > CAMPAIGN.length) return;
      const count = (v: unknown) => Math.max(0, Math.floor(Number(v)) || 0);
      this.results = s.results.map(Boolean);
      this.at = this.results.length;
      this.stock = Math.min(MOST, count(s.stock));
      this.score = count(s.score);
    } catch {
      /* a new one */
    }
  }
  get over(): boolean {
    return this.at >= CAMPAIGN.length || this.stock <= 0;
  }
  get won(): number {
    return this.results.filter(Boolean).length;
  }
  /** After a mission; `won` null = left halfway: its losses count, and it is still to be done. Returns the new aircraft. */
  record(won: boolean | null, stock: number, score: number): number {
    this.stock = Math.max(0, stock);
    let fresh = 0;
    if (won !== null) {
      this.results.push(won);
      this.at++;
      this.score += score;
      if (this.stock > 0 && this.at < CAMPAIGN.length) {
        fresh = Math.min(MOST - this.stock, won ? WON : 0);
        this.stock += fresh;
      }
    }
    this.save();
    return fresh;
  }
  restart(): void {
    this.at = this.score = 0;
    this.stock = START;
    this.results = [];
    this.save();
  }
  private save(): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(/* @saved */ { stock: this.stock, score: this.score, results: this.results }));
    } catch {
      /* private window */
    }
  }
}
