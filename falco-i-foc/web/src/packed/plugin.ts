// A trial (npm run dev:packed): the 3D cities from local-data/packed/, made by packing/pack-cities.mjs, a tenth of their size.
// A tile that isn't there comes from where it always did; or, with `npm run dev:packed-only`, isn't used, and the coarser one stays.
import * as THREE from 'three';
import UnpackWorker from './worker?worker';
import wasmUrl from './unpack.wasm?url';
import type { Common, Unpacked } from './worker';

const BASE = '/packed/', MARK = 'geoserveis.icgc.cat/';
type Node = { content?: { uri?: string; url?: string }; children?: Node[] };
type Places = Record<string, [at: number, bytes: number]>;

/** What has arrived so far, for comparing; also `packedCities` in the console. */
export const packedStats = { tiles: 0, bytes: 0, others: 0, mesh: 0 };

export class PackedCities {
  private places = new Map<string, { town: string; at: number; bytes: number }>();
  private towns = new Set<string>();
  private workers: Worker[] = [];
  private waiting = new Map<number, { done: (u: Unpacked) => void; failed: (err: Error) => void }>();
  private next = 0;
  private constructor(private common: Common) {}

  static async open(): Promise<PackedCities | null> {
    const get = async (file: string) => {
      const res = await fetch(file);
      if (!res.ok) throw new Error(`${file}: ${res.status}`);
      return res;
    };
    try {
      const common: Common = await (await get(`${BASE}common.json`)).json(), me = new PackedCities(common), [models, wasm] = await Promise.all([get(`${BASE}models.bin`), get(wasmUrl)].map(async (r) => (await r).arrayBuffer()));
      await Promise.all(Object.keys(common.towns).map(async (town) => {
        const res = await fetch(`${BASE}${town}.json`);
        if (!res.ok) return; // not packed yet
        me.towns.add(town);
        for (const [url, [at, bytes]] of Object.entries((await res.json()).tiles as Places)) me.places.set(url.slice(url.indexOf(MARK)), { town, at, bytes });
      }));
      for (let i = 0; i < Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) >> 1)); i++) {
        const w = new UnpackWorker();
        w.postMessage({ common, models, wasm });
        w.onmessage = ({ data }: MessageEvent<Unpacked>) => {
          const asked = me.waiting.get(data.id);
          me.waiting.delete(data.id);
          if (data.error) asked?.failed(new Error(data.error));
          else asked?.done(data);
        };
        me.workers.push(w);
      }
      Object.assign(window, { packedCities: packedStats });
      console.info(`Packed 3D cities: ${me.places.size} tiles`);
      return me;
    } catch (err) {
      console.warn('No packed 3D cities (packing/pack-cities.mjs makes them)', err);
      return null;
    }
  }

  // ---- For 3d-tiles-renderer ----
  hasTown = (town: string): boolean => this.towns.has(town);

  /** One for each town. `source`: where its short addresses lead (SourcePlugin in cities.ts). `only`: nothing but packed tiles. */
  plugin = (source: { from: string; to: string } | undefined, only: boolean) => ({
    name: 'PACKED_CITIES',
    // A tile gives way to all of its children at once: if one is missing, to none.
    preprocessNode: (tile: Node, folder: string) => {
      if (!only || !tile.children?.length) return;
      const there = (t: Node) => {
        const uri = t.content?.uri ?? t.content?.url;
        if (!uri) return true;
        const url = new URL(uri, `${folder}/`).href.replace(/\.json$/, '.b3dm'); // a list has the name of its first tile
        return !!this.place(source && url.startsWith(source.from) ? source.to + url.slice(source.from.length) : url);
      };
      if (tile.content) tile.children = tile.children.every(there) ? tile.children : [];
      else tile.children = tile.children.filter(there);
    },
    fetchData: (url: string, options: RequestInit) => this.fetchData(url, options),
    parseToMesh: (tile: ArrayBuffer, _: unknown, __: string, url: string) => this.parseToMesh(tile, url),
  });
  private place = (url: string) => this.places.get(url.slice(Math.max(0, url.indexOf(MARK))));

  private fetchData(url: string, options: RequestInit): Promise<ArrayBuffer> | null {
    const p = this.place(url);
    if (!p) {
      if (url.includes('.b3dm')) packedStats.others++;
      return null;
    }
    if (!p.bytes) return Promise.resolve(new TextEncoder().encode('FPCK').buffer);
    return fetch(`${BASE}${p.town}.pack`, { signal: options.signal, headers: { Range: `bytes=${p.at}-${p.at + p.bytes - 1}` } }).then((res) => {
      if (res.status !== 206) throw new Error(`${p.town}.pack: ${res.status}`);
      packedStats.tiles++;
      packedStats.bytes += p.bytes;
      return res.arrayBuffer();
    });
  }

  private async parseToMesh(tile: ArrayBuffer, url: string): Promise<THREE.Object3D | null> {
    const p = this.place(url), scene = new THREE.Group();
    if (!p) return null;
    if (!p.bytes) return scene;
    const id = this.next++, u = await new Promise<Unpacked>((done, failed) => {
      this.waiting.set(id, { done, failed });
      this.workers[id % this.workers.length].postMessage({ id, town: p.town, tile }, [tile]);
    });
    packedStats.mesh += u.ms;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(u.pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(u.uv, 2));
    g.setIndex(new THREE.BufferAttribute(u.idx, 1));
    const map = new THREE.Texture(u.image as unknown as HTMLImageElement);
    map.flipY = false;
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.minFilter = u.mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
    map.generateMipmaps = u.mips;
    map.needsUpdate = true;
    scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: 1, metalness: 0, flatShading: true })));
    // From the frame of the town (east, north, up) to the centre of the Earth.
    const { R, centre } = this.common.towns[p.town], [x, y, z] = u.from, at = [0, 1, 2].map((i) => centre[i] + R[i] * x + R[i + 3] * y + R[i + 6] * z);
    scene.matrix.set(R[0], R[3], R[6], at[0], R[1], R[4], R[7], at[1], R[2], R[5], R[8], at[2], 0, 0, 0, 1);
    scene.matrixAutoUpdate = false;
    return scene;
  }
}
