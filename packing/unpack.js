// The quick reader of the meshes, in WebAssembly: `await reader(wasm, models, book)` gives a function (bytes, step) → { pos, uv, idx }.
export async function reader(wasm, models, book) {
  const { instance } = await WebAssembly.instantiate(wasm, new Proxy({}, { get: () => new Proxy({}, { get: () => () => 0 }) })), x = instance.exports, m = () => x.memory.buffer, at = Array.from({ length: 8 }, (_, i) => x.where(i));
  new Uint16Array(m(), at[0], models.p.length).set(models.p); new Uint8Array(m(), at[1], models.n.length).set(models.n); new Int32Array(m(), at[2], models.w.length).set(models.w);
  book.forEach((b, i) => new Float64Array(m(), at[4] + i * 48, 6).set(b)); x.start(book.length);
  return (bytes, step) => {
    new Uint8Array(m(), at[3], bytes.length).set(bytes);
    const v = x.unpack(bytes.length, step); if (v < 0) throw new Error('a mesh could not be unpacked');
    const i = x.result(1);
    return { pos: new Float32Array(m(), at[5], v * 3).slice(), uv: new Float32Array(m(), at[6], v * 2).slice(), idx: v < 65536 ? Uint16Array.from(new Uint32Array(m(), at[7], i)) : new Uint32Array(m(), at[7], i).slice() };
  };
}
