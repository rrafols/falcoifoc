// The 3D city seen from above, without asking the GPU: how high its roofs are, for dozens of aircraft and bullets, and
// where it hides the ground, for the terrain. Each tile is drawn once, when it arrives, in a small map of its own.
// (Reading such a picture back from the GPU stopped everything for a tenth of a second, several times a minute.)
import * as THREE from 'three';

/** Metres per texel, whole numbers of them from the origin, so that all maps line up. */
const TEXEL = 4;
/** Cover is kept by squares of 4 × 4 texels, a bit for each. */
const SQUARE = TEXEL * 4;
const FULL = 0xffff;
/** Side of the index of maps (m). */
const INDEX = 256;
/** Lowest height that is kept: heights are in tenths of a metre above it, 0 = nothing. */
const LOWEST = -100;

export interface Patch {
  box: THREE.Box3;
  /** First texel and how many. */
  x: number;
  y: number;
  w: number;
  h: number;
  high: Uint16Array;
  /** The same for the squares. */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  bits: Uint16Array;
  shown: boolean;
}

/** `world`: from the scene's own frame; its matrices have to be up to date. Below `sea` nothing counts as cover. */
export function patchOf(scene: THREE.Object3D, world: THREE.Matrix4, sea: number): Patch {
  const box = new THREE.Box3().makeEmpty(), at = new THREE.Matrix4(), pieces: { v: Float32Array; ix: THREE.BufferAttribute | null; n: number }[] = [];
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh, p = mesh.isMesh ? mesh.geometry.getAttribute('position') : null;
    if (!p) return;
    const e = at.multiplyMatrices(world, mesh.matrixWorld).elements, v = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
      v[i * 3] = X;
      v[i * 3 + 1] = Y;
      v[i * 3 + 2] = Z;
      if (X < box.min.x) box.min.x = X;
      if (X > box.max.x) box.max.x = X;
      if (Y < box.min.y) box.min.y = Y;
      if (Y > box.max.y) box.max.y = Y;
      if (Z < box.min.z) box.min.z = Z;
      if (Z > box.max.z) box.max.z = Z;
    }
    const ix = mesh.geometry.index;
    pieces.push({ v, ix, n: Math.floor((ix ? ix.count : p.count) / 3) });
  });
  if (!pieces.length || !(box.max.x > box.min.x)) return { box, x: 0, y: 0, w: 0, h: 0, high: new Uint16Array(0), sx: 0, sy: 0, sw: 0, sh: 0, bits: new Uint16Array(0), shown: false };
  const x = Math.floor(box.min.x / TEXEL), y = Math.floor(box.min.y / TEXEL), w = Math.floor(box.max.x / TEXEL) - x + 1, h = Math.floor(box.max.y / TEXEL) - y + 1, high = new Uint16Array(w * h);
  for (const { v, ix, n } of pieces) for (let i = 0; i < n; i++) {
    const a = (ix ? ix.getX(i * 3) : i * 3) * 3, b = (ix ? ix.getX(i * 3 + 1) : i * 3 + 1) * 3, c = (ix ? ix.getX(i * 3 + 2) : i * 3 + 2) * 3;
    // In texels, with their centres at whole numbers.
    const ax = v[a] / TEXEL - x - 0.5, ay = v[a + 1] / TEXEL - y - 0.5, bx = v[b] / TEXEL - x - 0.5, by = v[b + 1] / TEXEL - y - 0.5, cx = v[c] / TEXEL - x - 0.5, cy = v[c + 1] / TEXEL - y - 0.5;
    const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))), i1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx))), j0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), j1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy)));
    if (i0 > i1 || j0 > j1) continue;
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
      const s = ((k - ax) * (cy - ay) - (cx - ax) * (j - ay)) / area, t = ((bx - ax) * (j - ay) - (k - ax) * (by - ay)) / area;
      if (s < -1e-6 || t < -1e-6 || s + t > 1 + 1e-6) continue;
      const z = Math.min(65535, Math.max(1, Math.round((v[a + 2] * (1 - s - t) + v[b + 2] * s + v[c + 2] * t - LOWEST) * 10)));
      if (z > high[j * w + k]) high[j * w + k] = z;
    }
  }
  const sx = Math.floor(x / 4), sy = Math.floor(y / 4), sw = Math.floor((x + w - 1) / 4) - sx + 1, sh = Math.floor((y + h - 1) / 4) - sy + 1, bits = new Uint16Array(sw * sh), least = (sea - LOWEST) * 10;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    if (high[j * w + i] <= least) continue;
    const X = x + i, Y = y + j;
    bits[(Math.floor(Y / 4) - sy) * sw + Math.floor(X / 4) - sx] |= 1 << ((Y & 3) * 4 + (X & 3));
  }
  return { box, x, y, w, h, high, sx, sy, sw, sh, bits, shown: false };
}

export class CityMap {
  /** Squares each way of the cover around the camera. */
  static readonly SIDE = 512;
  /** Half of it (m). */
  static readonly HALF = (CityMap.SIDE * SQUARE) / 2;
  /** For the terrain's shader: 1 where all of a square is hidden. */
  readonly texture = new THREE.DataTexture(new Uint8Array(CityMap.SIDE ** 2), CityMap.SIDE, CityMap.SIDE, THREE.RedFormat, THREE.UnsignedByteType);
  /** Its middle; far away until there is one. */
  readonly centre = new THREE.Vector2(Infinity, Infinity);
  private bits = new Uint16Array(CityMap.SIDE ** 2);
  private index = new Map<number, Patch[]>();
  private all = new Set<Patch>();
  private stale = false;
  private at = 0;

  constructor() {
    this.texture.unpackAlignment = 1;
  }
  private keys(p: Patch, use: (key: number) => void): void {
    if (!p.w) return;
    for (let j = Math.floor(p.box.min.y / INDEX); j <= Math.floor(p.box.max.y / INDEX); j++) for (let i = Math.floor(p.box.min.x / INDEX); i <= Math.floor(p.box.max.x / INDEX); i++) use(i * 65536 + j);
  }
  /** Whether a tile is drawn; one that no longer is still counts where nothing else does, as when nobody looks that way. */
  show(p: Patch, on: boolean): void {
    if (p.shown === on) return;
    p.shown = on;
    this.stale = true;
    if (!on || this.all.has(p)) return;
    this.all.add(p);
    this.keys(p, (k) => {
      const list = this.index.get(k);
      if (list) list.push(p);
      else this.index.set(k, [p]);
    });
  }
  drop(p: Patch): void {
    if (!this.all.delete(p)) return;
    this.stale ||= p.shown;
    this.keys(p, (k) => {
      const list = this.index.get(k)!;
      list.splice(list.indexOf(p), 1);
      if (!list.length) this.index.delete(k);
    });
  }

  /** Height of the roofs (m), or null. */
  roofAt(x: number, y: number): number | null {
    const list = this.index.get(Math.floor(x / INDEX) * 65536 + Math.floor(y / INDEX));
    if (!list) return null;
    const i = Math.floor(x / TEXEL), j = Math.floor(y / TEXEL);
    let best = 0, old = 0;
    for (const p of list) {
      const k = i - p.x, l = j - p.y;
      if (k < 0 || l < 0 || k >= p.w || l >= p.h) continue;
      const z = p.high[l * p.w + k];
      if (p.shown) best = Math.max(best, z);
      else old = Math.max(old, z);
    }
    return best || old ? (best || old) / 10 + LOWEST : null;
  }

  /** Puts the cover together again when the tiles have changed or the camera has moved on. True if it did. */
  update(x: number, y: number): boolean {
    const now = performance.now(), moved = Math.max(Math.abs(x - this.centre.x), Math.abs(y - this.centre.y)) > CityMap.HALF / 4;
    if (!moved && !(this.stale && now - this.at > 400)) return false;
    this.at = now;
    this.stale = false;
    const cx = Math.round(x / SQUARE), cy = Math.round(y / SQUARE), n = CityMap.SIDE, x0 = cx - n / 2, y0 = cy - n / 2, { bits } = this, data = this.texture.image.data as Uint8Array;
    this.centre.set(cx * SQUARE, cy * SQUARE);
    bits.fill(0);
    for (const p of this.all) {
      if (!p.shown) continue;
      const i0 = Math.max(0, x0 - p.sx), i1 = Math.min(p.sw, x0 + n - p.sx), j1 = Math.min(p.sh, y0 + n - p.sy);
      for (let j = Math.max(0, y0 - p.sy); j < j1; j++) for (let i = i0; i < i1; i++) bits[(p.sy + j - y0) * n + p.sx + i - x0] |= p.bits[j * p.sw + i];
    }
    for (let i = 0; i < bits.length; i++) data[i] = bits[i] === FULL ? 255 : 0;
    this.texture.needsUpdate = true;
    return true;
  }
  /** Whether something in a rectangle, or right beside it, is hidden; true if in doubt. */
  touches(box: THREE.Box3): boolean {
    return this.look(box, 1, true, (b) => b !== 0, true);
  }
  /** Whether all of a rectangle is hidden. */
  covers(box: THREE.Box3): boolean {
    return !this.look(box, 0, true, (b) => b !== FULL, true);
  }
  private look(box: THREE.Box3, more: number, outside: boolean, is: (bits: number) => boolean, unknown: boolean): boolean {
    const n = CityMap.SIDE, { x, y } = this.centre;
    if (!Number.isFinite(x)) return unknown;
    const x0 = Math.floor((box.min.x - x) / SQUARE) + n / 2 - more, x1 = Math.floor((box.max.x - x) / SQUARE) + n / 2 + more, y0 = Math.floor((box.min.y - y) / SQUARE) + n / 2 - more, y1 = Math.floor((box.max.y - y) / SQUARE) + n / 2 + more;
    if (x0 < 0 || y0 < 0 || x1 >= n || y1 >= n) return outside;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) if (is(this.bits[j * n + i])) return true;
    return false;
  }
  dispose(): void {
    this.texture.dispose();
    this.index.clear();
    this.all.clear();
  }
}
