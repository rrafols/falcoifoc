// The textures of the coded aircraft. The blue and the red one of a type differ only in colour: they
// share the panel lines and rivets (normals) and the bare metal (surface).
import * as THREE from 'three';
import { forgetUpload, freeAfterUpload, uploadSoon } from '../uploads';
import { H, Livery, W, type Painted } from './livery';
import PaintWorker from './paint.worker?worker';
import type { PlaneShape } from './shapes';

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, (p: Painted | null) => void>();

async function paint(shape: PlaneShape, relief: boolean): Promise<Painted> {
  if (!worker) {
    worker = new PaintWorker();
    worker.onmessage = (ev: MessageEvent<{ id: number; painted?: Painted }>) => {
      pending.get(ev.data.id)?.(ev.data.painted ?? null);
      pending.delete(ev.data.id);
    };
    worker.onerror = () => {
      for (const done of pending.values()) done(null);
      pending.clear();
    };
  }
  const id = nextId++;
  const painted = await new Promise<Painted | null>((done) => {
    pending.set(id, done);
    worker!.postMessage({ id, shape, relief });
  });
  return painted ?? new Livery(shape).paint(relief); // no worker: here, then
}

const ready = <T extends THREE.Texture>(t: T): T => {
  t.flipY = false;
  t.anisotropy = 8;
  t.needsUpdate = true;
  uploadSoon(t);
  return freeAfterUpload(t);
};
const drop = (t: THREE.Texture) => {
  forgetUpload(t);
  t.dispose();
};

interface Relief {
  normals: THREE.Texture;
  surface: THREE.Texture;
}
const reliefs = new Map<string, { made: Promise<Relief>; users: number }>();

export interface PaintTextures extends Relief {
  map: THREE.Texture;
  dispose(): void;
}

export async function paintTextures(shape: PlaneShape): Promise<PaintTextures> {
  const key = `${shape.id}/${shape.paint === 'red' ? 'blue' : shape.paint}`;
  const known = reliefs.get(key), painting = paint(shape, !known);
  const shared = known ?? {
    users: 0,
    made: painting.then(({ relief }) => {
      const normals = new THREE.DataTexture(relief!.normals, W, H);
      normals.minFilter = THREE.LinearMipmapLinearFilter;
      normals.magFilter = THREE.LinearFilter;
      normals.generateMipmaps = true;
      return { normals: ready(normals), surface: ready(new THREE.Texture(relief!.surface)) };
    }),
  };
  shared.users++;
  reliefs.set(key, shared);
  const map = new THREE.Texture((await painting).colour);
  map.colorSpace = THREE.SRGBColorSpace;
  const relief = await shared.made;
  return {
    map: ready(map),
    ...relief,
    dispose() {
      drop(map);
      if (--shared.users) return;
      reliefs.delete(key);
      drop(relief.normals);
      drop(relief.surface);
    },
  };
}
