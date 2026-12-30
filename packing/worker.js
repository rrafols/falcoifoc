// Unpacks tiles away from the page: the mesh with mesh.js, the photo by the browser.
import { Models } from './coder.js'; import { code, unpack } from './mesh.js';
let models, book, boxes;
onmessage = async ({ data: d }) => {
  if (d.models) {
    const [a, b, c] = d.sizes, m = Object.create(Models.prototype); m.p = new Uint16Array(d.models.slice(0, a * 2)); m.n = new Uint8Array(d.models.slice(a * 2, a * 2 + b)); m.w = new Int32Array(d.models.slice(a * 2 + b));
    models = m; book = d.book; boxes = d.boxes; return;
  }
  const t0 = performance.now(), u = unpack(code(models.copy(), book, d.step, null, new Uint8Array(d.mesh)), d.step), t1 = performance.now();
  const box = boxes[d.box], head = Uint8Array.from(atob(box.head), (c) => c.charCodeAt(0)), v = new DataView(head.buffer), n = d.tex.byteLength;
  v.setUint32(box.at, n); v.setUint32(head.length - 8, n + 8);
  const image = await createImageBitmap(new Blob([head, d.tex], { type: 'image/avif' }));
  postMessage({ id: d.id, ...u, image, ms: t1 - t0, photo: performance.now() - t1 }, [u.pos.buffer, u.uv.buffer, u.idx.buffer, image]);
};
