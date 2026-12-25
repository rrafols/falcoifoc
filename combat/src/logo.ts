// The title, FALCÓ & FOC: stencilled letters drawn here (no font to load), with the feathers of a wing on
// either side, as on a pilot's badge, and a flame for an accent. The title screen and the trailer stand it
// behind the mountains (titleSign).
import * as THREE from 'three';

const STROKE = 24; // of a capital 100 high
type Draw = (c: CanvasRenderingContext2D) => void;
const poly = (c: CanvasRenderingContext2D, ...pts: [number, number][]) => {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fill();
};
/** A ring with corners cut by arcs, open on the right (C) or closed (O). */
const ring = (c: CanvasRenderingContext2D, w: number, open: boolean) => {
  const a = STROKE / 2, r = 19, right = w - a;
  c.lineWidth = STROKE;
  c.beginPath();
  c.moveTo(right, open ? 34 : 50);
  c.lineTo(right, a + r);
  c.arcTo(right, a, right - r, a, r);
  c.arcTo(a, a, a, a + r, r);
  c.lineTo(a, 100 - a - r);
  c.arcTo(a, 100 - a, a + r, 100 - a, r);
  c.arcTo(right, 100 - a, right, 100 - a - r, r);
  c.lineTo(right, open ? 66 : 50);
  c.stroke();
};
/** The bridges of a stencil. */
const cut = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => c.clearRect(x, y, w, h);
const O: Draw = (c) => {
  ring(c, 66, false);
  cut(c, 30.5, -2, 5, 30);
  cut(c, 30.5, 72, 5, 30);
};
const GLYPHS: Record<string, [width: number, Draw]> = {
  F: [58, (c) => {
    c.fillRect(0, 0, STROKE, 100);
    c.fillRect(0, 0, 58, 22);
    c.fillRect(29, 42, 23, 21);
  }],
  A: [76, (c) => {
    poly(c, [0, 100], [25, 0], [51, 0], [76, 100], [51, 100], [38, 37], [25, 100]);
    poly(c, [35.4, 62], [40.6, 62], [46, 84], [30, 84]);
  }],
  L: [52, (c) => {
    c.fillRect(0, 0, STROKE, 100);
    c.fillRect(29, 78, 23, 22);
  }],
  C: [62, (c) => ring(c, 62, true)],
  Ó: [66, O],
  O: [66, O],
  '&': [80, (c) => {
    c.lineWidth = 19;
    c.lineCap = 'butt';
    c.beginPath();
    c.moveTo(78, 101);
    c.lineTo(24, 37);
    c.bezierCurveTo(12, 22, 20, 9.5, 35, 9.5);
    c.bezierCurveTo(52, 9.5, 56, 26, 43, 37);
    c.bezierCurveTo(30, 48, 9.5, 52, 9.5, 71);
    c.bezierCurveTo(9.5, 85, 19, 90.5, 32, 90.5);
    c.bezierCurveTo(52, 90.5, 64, 76, 66, 55);
    c.stroke();
  }],
};
const GAP = 11, SPACE = 30, TEXT = 'FALCÓ & FOC', FEATHERS = 150;
const letters = [...TEXT].map((g) => (g === ' ' ? null : GLYPHS[g]));
const LONG = letters.reduce((x, g) => x + (g ? g[0] + GAP : SPACE - GAP), -GAP);
/** Room for the flame above and for soft edges all round. */
const BOX = { w: LONG + 2 * FEATHERS + 60, h: 170, top: 52 };
export const TITLE_ASPECT = BOX.w / BOX.h;

/** A flame that leans back as if it flew. */
function flame(c: CanvasRenderingContext2D): void {
  const g = c.createLinearGradient(0, 0, 0, -44);
  g.addColorStop(0, '#ffb52e');
  g.addColorStop(0.45, '#f2641d');
  g.addColorStop(1, '#c3161c');
  c.fillStyle = g;
  c.beginPath();
  c.moveTo(20, -7);
  c.bezierCurveTo(12, -22, 26, -26, 30, -44);
  c.bezierCurveTo(38, -36, 36, -29, 41, -25);
  c.bezierCurveTo(45, -29, 49, -33, 58, -35);
  c.bezierCurveTo(50, -26, 53, -15, 45, -7);
  c.closePath();
  c.fill();
}

/** Draws the title `width` pixels wide with its top left corner at 0, 0. */
export function drawTitle(c: CanvasRenderingContext2D, width: number, worn = true): void {
  const k = width / BOX.w, h = Math.round(BOX.h * k), sheet = document.createElement('canvas');
  sheet.width = width;
  sheet.height = h;
  const p = sheet.getContext('2d')!;
  p.scale(k, k);
  p.translate(30 + FEATHERS, BOX.top);
  p.fillStyle = p.strokeStyle = '#fff';
  // The wings: five feathers a side, shorter and shorter.
  for (const side of [1, -1]) {
    p.save();
    if (side < 0) {
      p.translate(LONG, 0);
      p.scale(-1, 1);
    }
    [138, 112, 86, 58, 32].forEach((long, i) => poly(p, [-14, i * 20.5], [-14 - long, i * 20.5 + 1], [-14 - long + 17, i * 20.5 + 13], [-14, i * 20.5 + 14.5]));
    p.restore();
  }
  let x = 0, accent = 0;
  [...TEXT].forEach((g, i) => {
    const glyph = letters[i];
    if (!glyph) return void (x += SPACE - GAP);
    p.save();
    p.translate(x, 0);
    // Each on its own, or the bridges would cut its neighbours.
    glyph[1](p);
    p.restore();
    if (g === 'Ó') accent = x;
    x += glyph[0] + GAP;
  });
  // Weathered metal: light from above, a dark waist like a horizon in it, scratches and chips.
  p.setTransform(1, 0, 0, 1, 0, 0);
  p.globalCompositeOperation = 'source-atop';
  const metal = p.createLinearGradient(0, BOX.top * k, 0, (BOX.top + 100) * k);
  for (const [at, colour] of [[0, '#fff6e2'], [0.42, '#f3dcb4'], [0.5, '#c79a63'], [0.56, '#e6c08a'], [1, '#fbe9c8']] as const) metal.addColorStop(at, colour);
  p.fillStyle = metal;
  p.fillRect(0, 0, width, h);
  if (worn) {
    let seed = 7;
    const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 900; i++) {
      p.fillStyle = r() < 0.6 ? `rgba(92,58,30,${0.05 + 0.13 * r()})` : `rgba(255,255,255,${0.05 + 0.15 * r()})`;
      p.save();
      p.translate(r() * width, r() * h);
      p.rotate(-0.5 + r() * 0.35);
      p.fillRect(0, 0, (4 + 40 * r() ** 3) * k, (0.25 + 0.5 * r()) * k);
      p.restore();
    }
  }
  p.globalCompositeOperation = 'source-over';
  p.setTransform(k, 0, 0, k, (30 + FEATHERS + accent) * k, BOX.top * k);
  flame(p);
  c.drawImage(sheet, 0, 0);
}

/** A flat sign cut out of `canvas`, `width` metres wide, that stands in the landscape: mountains, clouds and aircraft pass in front. */
export function sign(canvas: HTMLCanvasElement, width: number, brightness = 1): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, (width * canvas.height) / canvas.width), new THREE.MeshBasicMaterial({
    map, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, fog: false, color: new THREE.Color(brightness, brightness, brightness),
  }));
  mesh.frustumCulled = false;
  return mesh;
}
export function titleSign(width: number, pixels = 4096): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const canvas = document.createElement('canvas');
  canvas.width = pixels;
  canvas.height = Math.round(pixels / TITLE_ASPECT);
  drawTitle(canvas.getContext('2d')!, pixels);
  return sign(canvas, width);
}
/** Upright at `at`, facing the direction `towards` (radians from east). */
export function stand(mesh: THREE.Object3D, at: THREE.Vector3, towards: number): void {
  mesh.position.copy(at);
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(
    new THREE.Vector3(-Math.sin(towards), Math.cos(towards), 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(Math.cos(towards), Math.sin(towards), 0)));
}
