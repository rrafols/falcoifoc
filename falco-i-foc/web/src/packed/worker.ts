/// <reference lib="webworker" />
// Unpacks the tiles of the 3D cities away from the page (packing/ writes them): the mesh with packing/unpack.c, the photo with the browser.
export interface Common {
  sizes: [chances: number, counts: number, weights: number];
  boxes: { head: string; at: number }[];
  towns: Record<string, { R: number[]; centre: [number, number, number]; book: number[][] }>;
}
export type Ask = { common: Common; models: ArrayBuffer; wasm: ArrayBuffer } | { id: number; town: string; tile: ArrayBuffer };
export interface Unpacked {
  id: number;
  error?: string;
  pos: Float32Array<ArrayBuffer>;
  uv: Float32Array<ArrayBuffer>;
  idx: Uint16Array<ArrayBuffer> | Uint32Array<ArrayBuffer>;
  /** What the positions are measured from, in the frame of the town. */
  from: [number, number, number];
  image: ImageBitmap;
  mips: boolean;
  /** Milliseconds that the mesh took. */
  ms: number;
}
interface Reader { memory: WebAssembly.Memory; where(i: number): number; result(i: number): number; start(directions: number): void; unpack(bytes: number, step: number): number }

let ready: Promise<Reader>, common: Common, town = '', at: number[] = [];

async function open(models: ArrayBuffer, wasm: ArrayBuffer): Promise<Reader> {
  const none = new Proxy({}, { get: () => new Proxy({}, { get: () => () => 0 }) }), x = (await WebAssembly.instantiate(wasm, none as WebAssembly.Imports)).instance.exports as unknown as Reader;
  at = Array.from({ length: 8 }, (_, i) => x.where(i));
  const [p, n, w] = common.sizes, put = (to: number, from: number, bytes: number) => new Uint8Array(x.memory.buffer, to, bytes).set(new Uint8Array(models, from, bytes));
  put(at[0], 0, p * 2);
  put(at[1], p * 2, n);
  put(at[2], p * 2 + n, w * 4);
  return x;
}

async function unpack(id: number, name: string, tile: ArrayBuffer): Promise<Unpacked> {
  const x = await ready, begin = performance.now(), head = new DataView(tile), step = head.getFloat32(4, true), size = head.getUint32(8, true), box = common.boxes[head.getUint8(12)];
  if (name !== town) {
    const { book } = common.towns[name];
    new Float64Array(x.memory.buffer, at[4], book.length * 6).set(book.flat());
    x.start(book.length);
    town = name;
  }
  new Uint8Array(x.memory.buffer, at[3], size).set(new Uint8Array(tile, 16, size));
  const corners = x.unpack(size, step);
  if (corners < 0) throw new Error('A tile could not be unpacked');
  const count = x.result(1), long = new Uint32Array(x.memory.buffer, at[7], count), idx = corners < 65536 ? Uint16Array.from(long) : long.slice();
  const pos = new Float32Array(x.memory.buffer, at[5], corners * 3).slice(), uv = new Float32Array(x.memory.buffer, at[6], corners * 2).slice();
  // Near its own corner, as graphics cards count with few digits.
  const from: [number, number, number] = [Math.round(pos[0] ?? 0), Math.round(pos[1] ?? 0), Math.round(pos[2] ?? 0)];
  for (let i = 0; i < pos.length; i++) pos[i] -= from[i % 3];
  const ms = performance.now() - begin;
  // The box round the picture, the same for all of a size, except for two lengths.
  const frame = Uint8Array.from(atob(box.head), (c) => c.charCodeAt(0)), v = new DataView(frame.buffer), bytes = tile.byteLength - 16 - size;
  v.setUint32(box.at, bytes);
  v.setUint32(frame.length - 8, bytes + 8);
  const image = await createImageBitmap(new Blob([frame, new Uint8Array(tile, 16 + size)], { type: 'image/avif' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  return { id, pos, uv, idx, from, image, mips: head.getUint8(13) > 0, ms };
}

self.onmessage = ({ data }: MessageEvent<Ask>) => {
  if ('common' in data) {
    common = data.common;
    ready = open(data.models, data.wasm);
  } else unpack(data.id, data.town, data.tile).then((u) => self.postMessage(u, [u.pos.buffer, u.uv.buffer, u.idx.buffer, u.image]), (err) => self.postMessage({ id: data.id, error: String(err) }));
};
