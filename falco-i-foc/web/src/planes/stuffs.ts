// What each aircraft is covered with: for its paint (paint-skin.ts) and for how it tears (torn.ts).
import type { PlaneId } from './specs';

export type Stuff = 'metal' | 'fabric' | 'wood';
export interface Skin {
  wing: Stuff;
  /** The fuselage in front of `back`, and behind it. */
  nose: Stuff;
  tail: Stuff;
  back?: number;
  /** Rudder, ailerons and elevators. */
  controls: Stuff;
  /** Rivets with domed heads. */
  domed?: boolean;
  /** Corrugated all over. */
  waves?: boolean;
  /** Under the paint. */
  primer: string;
}
const RLM = '#75806a', ZINC = '#8b8d46';
export const GREY = '#8d948f';
export const metal = (primer: string, more: Partial<Skin> = {}): Skin => ({ wing: 'metal', nose: 'metal', tail: 'metal', controls: 'fabric', primer, ...more });
export const SKINS: Record<Exclude<PlaneId, 'zeppelin' | 'hydra'>, Skin> = {
  i15: { wing: 'fabric', nose: 'metal', tail: 'fabric', back: 0.35, controls: 'fabric', domed: true, primer: GREY },
  i16: { wing: 'fabric', nose: 'metal', tail: 'wood', back: 0.75, controls: 'fabric', domed: true, primer: GREY },
  cr32: { wing: 'fabric', nose: 'metal', tail: 'fabric', back: -1.7, controls: 'fabric', domed: true, primer: '#8f9a80' },
  bf109: metal(RLM), bf109g: metal(RLM),
  ju52: metal(RLM, { waves: true, controls: 'metal', domed: true }),
  he111: metal(RLM), me262: metal(RLM, { controls: 'metal' }), ju87: metal(RLM, { controls: 'metal', domed: true }), do335: metal(RLM), fw190: metal(RLM),
  me163: metal(RLM, { wing: 'wood' }),
  ho229: metal(GREY, { wing: 'wood', tail: 'wood', back: 1.4, controls: 'wood' }),
  me323: metal(RLM, { wing: 'fabric', tail: 'fabric', back: 8.6, domed: true }),
  spitfire: metal(GREY), p51: metal(ZINC), p38: metal(ZINC, { controls: 'metal' }), f4u: metal(ZINC),
  b17: metal(ZINC, { domed: true }), titan: metal(ZINC, { domed: true }), sb2: metal(GREY, { domed: true }), zero: metal('#7d5a48'),
  mosquito: metal(GREY, { wing: 'wood', nose: 'wood', tail: 'wood' }),
  hurricane: metal(GREY, { tail: 'fabric', back: -1.5 }), p47: metal(ZINC), bf110: metal(RLM), he162: metal(RLM, { wing: 'wood', controls: 'metal' }),
  yak3: metal(GREY, { wing: 'wood', tail: 'wood', back: 0.4 }),
  he59: { wing: 'fabric', nose: 'metal', tail: 'fabric', back: -1.8, controls: 'fabric', domed: true, primer: RLM },
  m41: { wing: 'fabric', nose: 'wood', tail: 'wood', controls: 'fabric', primer: '#8f9a80' }, s55: { wing: 'wood', nose: 'wood', tail: 'wood', controls: 'fabric', primer: '#8f9a80' }, s62: { wing: 'fabric', nose: 'wood', tail: 'wood', controls: 'fabric', primer: '#8f9a80' },
  sm79: metal('#8f9a80', { wing: 'wood', tail: 'fabric', back: 2.2, domed: true }), sm81: metal('#8f9a80', { wing: 'wood', tail: 'fabric', back: 2.4, domed: true }),
};
