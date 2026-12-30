// Where each aircraft's model comes from. This is the only file to change to replace one:
//
//   i16: gltf({ url: 'models/i16.glb', length: 5.99, turn: [0, 90, 0], propellers: ['Prop'], credit: '…' }),
//
// See README.md, "Replacing a model".
import type { ModelFactory } from './model';
import type { Paint } from './livery';
import type { PlaneId } from './specs';
import { SHAPES } from './shapes';

export interface ModelSource {
  /** `paint` replaces the usual one; only the coded models can do it. */
  load(paint?: Paint): Promise<ModelFactory>;
  credit?: string;
}

/** Built by our own code from the shapes in shapes.ts, and the measured ones in details/ where there are. */
const coded = (id: PlaneId): ModelSource => ({
  load: async (paint) => {
    const [{ codedModel }, { DETAILS }, { scaledDetail }, { paintOf }] = await Promise.all([import('./coded'), import('./details'), import('./detailed-scale'), import('./livery')]);
    let detail = DETAILS[id];
    if (id === 'titan' && !detail && DETAILS.b17) detail = scaledDetail(DETAILS.b17, 2, SHAPES.titan.engines, [4, 5], 2);
    return codedModel({ ...SHAPES[id], paint: paintOf(id, paint, SHAPES[id].paint), detail });
  },
});

export interface GltfOptions {
  /** Relative to public/, or a full address. */
  url: string;
  /** Real length in metres: the model is scaled to it. */
  length: number;
  /**
   * Degrees about X, Y, Z (applied in that order) that bring the file into the body frame (+X
   * forward, +Z up). The default suits glTF's convention: Y up, nose towards +Z.
   */
  turn?: [number, number, number];
  /** Moves the origin to the centre of gravity (m, body frame), after centring on the bounding box. */
  offset?: [number, number, number];
  /** Names of nodes that spin about the body's X axis, and of control surfaces, if it has any. */
  propellers?: string[];
  elevators?: string[];
  aileronsLeft?: string[];
  aileronsRight?: string[];
  rudders?: string[];
  eye?: [number, number, number];
  credit?: string;
}

/** A glTF file (.glb), for example a downloaded model. */
export const gltf = (o: GltfOptions): ModelSource => ({
  load: async () => (await import('./gltf')).gltfModel(o),
  credit: o.credit,
});

export const MODELS: Record<PlaneId, ModelSource> = {
  i15: coded('i15'),
  i16: coded('i16'),
  cr32: coded('cr32'),
  bf109: coded('bf109'),
  ju52: coded('ju52'),
  he111: coded('he111'),
  spitfire: coded('spitfire'),
  fw190: coded('fw190'),
  me262: coded('me262'),
  b17: coded('b17'),
  ju87: coded('ju87'),
  mosquito: coded('mosquito'),
  me163: coded('me163'),
  p51: coded('p51'),
  p38: coded('p38'),
  bf109g: coded('bf109g'),
  yak3: coded('yak3'),
  zero: coded('zero'),
  do335: coded('do335'),
  sm79: coded('sm79'),
  sm81: coded('sm81'),
  sb2: coded('sb2'),
  f4u: coded('f4u'),
  ho229: coded('ho229'),
  hurricane: coded('hurricane'),
  p47: coded('p47'),
  bf110: coded('bf110'),
  he162: coded('he162'),
  me323: coded('me323'),
  he59: coded('he59'),
  m41: coded('m41'),
  s55: coded('s55'),
  s62: coded('s62'),
  zeppelin: { load: async (paint) => (await import('./zeppelin')).zeppelin(paint?.startsWith('real') ? '#a3a8a8' : paint === 'blue' ? '#1f5fae' : '#a5251e') },
  hydra: { load: async () => (await import('./zeppelin')).zeppelin('#3b3034') },
  titan: coded('titan'),
};

const loaded = new Map<string, Promise<ModelFactory>>();

/** The model of an aircraft; falls back to the coded one if its file can't be loaded. */
export function loadModel(id: PlaneId, paint?: Paint): Promise<ModelFactory> {
  const key = `${id}/${paint ?? ''}`;
  let p = loaded.get(key);
  if (!p) {
    p = MODELS[id].load(paint).catch((err) => {
      console.warn(`Model of ${id} unavailable, using the coded one:`, err);
      return (id === 'zeppelin' || id === 'hydra' ? MODELS[id] : coded(id)).load(paint);
    });
    loaded.set(key, p);
  }
  return p;
}

/** Frees a model's memory, if it can; `loadModel` builds it again. */
export function unloadModel(id: PlaneId, paint?: Paint): void {
  const key = `${id}/${paint ?? ''}`, p = loaded.get(key);
  if (!p) return;
  loaded.delete(key); // at once: whoever asks for it from now on gets a new one
  void p.then((make) => make.dispose?.());
}
