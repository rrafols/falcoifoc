// Compares an aircraft of the game with a drawing: its outline over it, how much they overlap and where they differ most.
//   npx vite --port N --strictPort    (in another terminal)
//   node scripts/silhouette.mjs <id> <drawing.png> --view top|bottom|side|front --box x0,y0,x1,y1 --out file.png --url http://localhost:N
// --box: pixels of the aircraft in the drawing (its real extent, without the propeller's blades). The scale comes from its span
// (top, front) or its length (side) in specs.ts; the place, from the best overlap.
//   --nose left|right|up|down   where it points; usually left from the side and up from above. --flip turns it round.
//   --scale n                   pixels per metre, instead of the one of the box
//   --origin x,y                pixel of the drawing where the origin of the body frame is, instead of the best overlap
//   --close n                   closes gaps of up to n pixels in the lines of the drawing (default 3)
//   --threshold n               how far from the colour of the paper a line is, 0..255 (default 60)
//   --ignore x0,y0,x1,y1        leaves out a part: a propeller, a dimension line. As many as needed.
//   --props                     with the propeller's blades
//   --table n                   also prints both edges at n places along the aircraft, in metres
// In the picture: red = outline of the model, blue = only the drawing has it, orange = only the model does; below, the model itself.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';

const args = process.argv.slice(2), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const take = (name, usual = null) => {
  const i = args.indexOf(name);
  return i < 0 ? usual : args.splice(i, 2)[1];
};
const has = (name) => {
  const i = args.indexOf(name);
  return i >= 0 && !!args.splice(i, 1);
};
const numbers = (s, n, name) => {
  const all = s?.split(',').map(Number);
  if (all && (all.length !== n || all.some(Number.isNaN))) throw new Error(`${name} needs ${n} numbers separated by commas`);
  return all ?? null;
};
const ignore = [];
for (let s; (s = take('--ignore')); ) ignore.push(numbers(s, 4, '--ignore'));
const view = take('--view', 'side'), flip = has('--flip'), out = take('--out', 'silhouette.png'), url = take('--url', 'http://localhost:5177');
const opposite = { left: 'right', right: 'left', up: 'down', down: 'up' };
let nose = take('--nose', view === 'side' ? 'left' : 'up');
if (flip) nose = opposite[nose];
const asked = {
  view, nose, flip, ignore, props: has('--props'), box: numbers(take('--box'), 4, '--box'), origin: numbers(take('--origin'), 2, '--origin'),
  scale: Number(take('--scale', 0)), close: Number(take('--close', 3)), threshold: Number(take('--threshold', 60)), table: Number(take('--table', 0)),
};
const [id, drawing] = args;
if (!id || !drawing || !existsSync(drawing) || !asked.box || !['top', 'bottom', 'side', 'front'].includes(view)) {
  console.error(readFileSync(new URL(import.meta.url), 'utf8').split('\nimport')[0]);
  process.exit(1);
}
const TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.gif': 'image/gif' };
asked.image = `data:${TYPES[extname(drawing).toLowerCase()] ?? 'image/png'};base64,${readFileSync(drawing).toString('base64')}`;

/** Runs in the hangar page. */
async function compare(o) {
  const { models: [m], THREE: T, renderer, scene } = hangar, { SPECS } = await import('/src/planes/specs.ts');
  const spec = SPECS[new URLSearchParams(location.search).get('plane')];
  const image = new Image();
  image.src = o.image;
  await image.decode();
  let [x0, y0, x1, y1] = o.box;
  const across = o.view === 'front' || ((o.view === 'top' || o.view === 'bottom') && (o.nose === 'up' || o.nose === 'down')) ? 'x' : 'y';
  // The scale: pixels per metre of the drawing.
  const length = o.view === 'front' ? 0 : across === 'x' ? (y1 - y0) / spec.length : (x1 - x0) / spec.length;
  const span = o.view === 'side' ? 0 : across === 'x' ? (x1 - x0) / spec.span : (y1 - y0) / spec.span;
  const scale = o.scale || span || length;
  // A margin round the box, and at most 1800 pixels.
  const margin = Math.max(x1 - x0, y1 - y0) * 0.06;
  [x0, y0, x1, y1] = [x0 - margin, y0 - margin, x1 + margin, y1 + margin].map(Math.round);
  const k = Math.min(1, 1800 / Math.max(x1 - x0, y1 - y0)), W = Math.round((x1 - x0) * k), H = Math.round((y1 - y0) * k), perMetre = scale * k;
  const sheet = () => new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true });

  // --- The drawing: whatever the paper outside can't be reached from.
  const g = sheet();
  g.fillStyle = '#fff';
  g.fillRect(0, 0, W, H);
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, x0, y0, x1 - x0, y1 - y0, 0, 0, W, H);
  const px = g.getImageData(0, 0, W, H).data, N = W * H;
  const edge = [];
  for (let x = 0; x < W; x += 3) edge.push(x, (H - 1) * W + x);
  for (let y = 0; y < H; y += 3) edge.push(y * W, y * W + W - 1);
  const paper = [0, 1, 2].map((c) => edge.map((i) => px[i * 4 + c]).sort((a, b) => a - b)[edge.length >> 1]);
  let ink = new Uint8Array(N);
  for (let i = 0; i < N; i++) ink[i] = Math.max(...[0, 1, 2].map((c) => Math.abs(px[i * 4 + c] - paper[c]))) > o.threshold ? 1 : 0;
  const cut = [[-1e6, -1e6, x0 + margin * 0.75, 1e6], [x1 - margin * 0.75, -1e6, 1e6, 1e6], [-1e6, -1e6, 1e6, y0 + margin * 0.75], [-1e6, y1 - margin * 0.75, 1e6, 1e6], ...o.ignore]
    .map(([a, b, c, d]) => [(a - x0) * k, (b - y0) * k, (c - x0) * k, (d - y0) * k]);
  const left = (i) => cut.some(([a, b, c, d]) => i % W >= a && i % W <= c && i / W >= b && i / W <= d);
  for (let i = 0; i < N; i++) if (ink[i] && left(i)) ink[i] = 0;
  // Grown to close the gaps, and shrunk again.
  const grow = (from, on) => {
    const r = Math.round(o.close / 2), next = from.slice();
    for (let step = 0; step < r; step++) {
      const now = next.slice();
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        if (now[i] !== on && (now[i - 1] === on || now[i + 1] === on || now[i - W] === on || now[i + W] === on)) next[i] = on;
      }
    }
    return next;
  };
  const wall = grow(ink, 1), outside = new Uint8Array(N), queue = [0];
  for (const i of edge) if (!wall[i]) queue.push(i);
  while (queue.length) {
    const i = queue.pop();
    if (outside[i] || wall[i]) continue;
    outside[i] = 1;
    const x = i % W;
    if (x) queue.push(i - 1);
    if (x < W - 1) queue.push(i + 1);
    if (i >= W) queue.push(i - W);
    if (i < N - W) queue.push(i + W);
  }
  let drawn = grow(outside.map((q) => 1 - q), 0);
  // Only the largest piece: numbers and dimension lines go.
  const piece = new Int32Array(N), sizes = [0];
  for (let s = 0; s < N; s++) {
    if (!drawn[s] || piece[s]) continue;
    const n = sizes.length, todo = [s];
    sizes.push(0);
    while (todo.length) {
      const i = todo.pop();
      if (!drawn[i] || piece[i]) continue;
      piece[i] = n;
      sizes[n]++;
      const x = i % W;
      if (x) todo.push(i - 1);
      if (x < W - 1) todo.push(i + 1);
      if (i >= W) todo.push(i - W);
      if (i < N - W) todo.push(i + W);
    }
  }
  const largest = sizes.indexOf(Math.max(...sizes));
  drawn = piece.map((p) => (p === largest ? 1 : 0));

  // --- The model, from the same side.
  const V = (...a) => new T.Vector3(...a);
  let u, v, towards;
  const screen = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1] }[o.nose];
  if (o.view === 'front') [towards, v, u] = [V(1, 0, 0), V(0, 0, 1), V(0, 1, 0)];
  else if (o.view === 'side') {
    [u, v] = [V(screen[0] || -1, 0, 0), V(0, 0, 1)];
    towards = u.clone().cross(v);
  } else {
    towards = V(0, 0, o.view === 'top' ? 1 : -1);
    // The nose on the screen is n = a·u + b·v, with v = towards × u.
    const n = V(1, 0, 0), side = towards.clone().cross(n);
    u = n.clone().multiplyScalar(screen[0]).addScaledVector(side, -screen[1]);
    v = towards.clone().cross(u);
  }
  renderer.setAnimationLoop(null);
  m.animate({ dt: 0, throttle: 0, pitch: 0, roll: 0, yaw: 0 });
  const spinning = new Set(m.root.children.filter((c) => c.userData.propeller));
  // Models without marks: a propeller is a group beside a see-through disc in the same place.
  if (!spinning.size) for (const d of m.root.children) if (d.isMesh && d.geometry.type === 'CircleGeometry') for (const c of m.root.children) if (!c.isMesh && c.position.lengthSq() && c.position.distanceTo(d.position) < 1e-6) spinning.add(c);
  const undo = [];
  m.root.traverse((q) => {
    if (!q.isMesh) return;
    if (q.geometry.type === 'CircleGeometry') q.visible = false;
    let up = q;
    while (up && !spinning.has(up)) up = up.parent;
    if (!up || o.props) return;
    // The blades go, the spinner stays.
    const full = q.geometry, flat = full.index ? full.toNonIndexed() : full, pos = flat.getAttribute('position'), keep = [];
    const far = (i) => Math.hypot(pos.getY(i), pos.getZ(i)) > 0.055 * spec.length;
    for (let i = 0; i < pos.count; i += 3) if (!far(i) && !far(i + 1) && !far(i + 2)) keep.push(i, i + 1, i + 2);
    const part = flat.clone();
    part.setIndex(keep);
    q.geometry = part;
    undo.push(() => (q.geometry = full));
  });
  const middle = new T.Box3().setFromObject(m.root).getCenter(V()), halfW = W / 2 / perMetre, halfH = H / 2 / perMetre;
  const camera = new T.OrthographicCamera(-halfW, halfW, halfH, -halfH, 0.1, 400);
  const picture = (centre, material) => {
    camera.up.copy(v);
    camera.position.copy(centre).addScaledVector(towards, 150);
    camera.lookAt(centre);
    scene.overrideMaterial = material;
    renderer.setPixelRatio(1);
    renderer.setSize(W, H, false);
    renderer.render(scene, camera);
    const c = sheet();
    c.drawImage(renderer.domElement, 0, 0);
    return c;
  };
  const before = scene.background;
  scene.background = new T.Color(0xffffff);
  const mask = (centre) => {
    const d = picture(centre, new T.MeshBasicMaterial({ color: 0, side: T.DoubleSide })).getImageData(0, 0, W, H).data, q = new Uint8Array(N);
    for (let i = 0; i < N; i++) q[i] = d[i * 4] < 128 ? 1 : 0;
    return q;
  };
  let model = mask(middle);
  // Which translation (pixels) of the model covers the drawing best.
  const overlap = (a, b, w, h, dx, dy) => {
    let both = 0, any = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = a[y * w + x], X = x - dx, Y = y - dy, q = X >= 0 && Y >= 0 && X < w && Y < h ? b[Y * w + X] : 0;
      both += p & q;
      any += p | q;
    }
    return both / any;
  };
  let shift = [0, 0];
  if (o.origin) {
    const [X, Y] = [(o.origin[0] - x0) * k, (o.origin[1] - y0) * k];
    shift = [Math.round(X - (W / 2 - middle.dot(u) * perMetre)), Math.round(Y - (H / 2 + middle.dot(v) * perMetre))];
  } else {
    for (const small of [8, 3, 1]) {
      const w = Math.floor(W / small), h = Math.floor(H / small), less = (q) => Uint8Array.from({ length: w * h }, (_, i) => q[Math.floor(i / w) * small * W + (i % w) * small]);
      const a = less(drawn), b = less(model), start = shift.map((s) => Math.round(s / small)), reach = small === 8 ? Math.ceil(0.12 * Math.max(w, h)) : small === 3 ? 3 : 2;
      let best = -1;
      for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
        const s = overlap(a, b, w, h, start[0] + dx, start[1] + dy);
        if (s > best) [best, shift] = [s, [(start[0] + dx) * small, (start[1] + dy) * small]];
      }
    }
  }
  const centre = middle.clone().addScaledVector(u, -shift[0] / perMetre).addScaledVector(v, shift[1] / perMetre);
  model = mask(centre);
  const iou = overlap(drawn, model, W, H, 0, 0);
  scene.background = new T.Color('#c3d3e2');
  const shaded = picture(centre, null);
  scene.background = before;
  for (const f of undo) f();
  const metres = (i) => {
    const p = centre.clone().addScaledVector(u, (i % W + 0.5 - W / 2) / perMetre).addScaledVector(v, -(Math.floor(i / W) + 0.5 - H / 2) / perMetre);
    return o.view === 'side' ? [p.x, p.z] : o.view === 'front' ? [p.y, p.z] : [p.x, p.y];
  };

  // --- How far each point of the drawing's outline is from the model's.
  const outline = (q) => {
    const r = [];
    for (let i = W + 1; i < N - W - 1; i++) if (q[i] && (!q[i - 1] || !q[i + 1] || !q[i - W] || !q[i + W])) r.push(i);
    return r;
  };
  const away = new Float32Array(N).fill(1e6), line = outline(model);
  for (const i of line) away[i] = 0;
  for (const [from, to, step] of [[W + 1, N - W - 1, 1], [N - W - 2, W, -1]]) for (let i = from; i !== to; i += step) {
    away[i] = Math.min(away[i], away[i - step] + 1, away[i - step * W] + 1, away[i - step * W - step] + 1.414, away[i - step * W + step] + 1.414);
  }
  const points = outline(drawn).map((i) => ({ i, d: away[i] / perMetre, out: !model[i] })).sort((a, b) => b.d - a.d), worst = [], apart = 0.05 * Math.max(spec.length, spec.span) * perMetre;
  for (const p of points) {
    if (worst.length >= 10 || p.d * perMetre < 2) break;
    if (worst.every((q) => Math.hypot((q.i % W) - (p.i % W), Math.floor(q.i / W) - Math.floor(p.i / W)) > apart)) worst.push(p);
  }
  const at = (part) => points[Math.floor(points.length * (1 - part))]?.d ?? 0;

  // --- Both edges, place by place.
  const table = [];
  if (o.table) {
    const along = o.view === 'front' || across === 'x' && o.view !== 'side' ? 'rows' : 'columns', n = along === 'rows' && o.view !== 'front' ? H : W;
    let first = n, last = 0;
    for (let i = 0; i < N; i++) if (drawn[i]) {
      const q = n === H && along === 'rows' && o.view !== 'front' ? Math.floor(i / W) : i % W;
      first = Math.min(first, q), last = Math.max(last, q);
    }
    for (let r = 0; r < o.table; r++) {
      const q = Math.round(first + ((last - first) * r) / (o.table - 1)), rows = along === 'rows' && o.view !== 'front', limit = rows ? W : H, idx = (s) => (rows ? q * W + s : s * W + q);
      const ends = (what) => {
        let a = -1, b = -1;
        for (let s = 0; s < limit; s++) if (what[idx(s)]) a < 0 ? (a = b = s) : (b = s);
        return a < 0 ? null : [a, b].map((s) => metres(idx(s))[1]).sort((p, q) => p - q);
      };
      table.push([metres(idx(0))[0], ends(drawn), ends(model)]);
    }
  }

  // --- The picture.
  const page = new OffscreenCanvas(W, H * 2).getContext('2d');
  page.drawImage(g.canvas, 0, 0);
  const tint = page.getImageData(0, 0, W, H), mix = (i, c, a) => [0, 1, 2].forEach((j) => (tint.data[i * 4 + j] = tint.data[i * 4 + j] * (1 - a) + c[j] * a));
  for (let i = 0; i < N; i++) if (drawn[i] !== model[i]) mix(i, drawn[i] ? [30, 90, 255] : [255, 140, 0], 0.45);
  for (const i of line) for (const j of [i, i + 1, i + W]) mix(j, [230, 0, 0], 0.9);
  page.putImageData(tint, 0, 0);
  page.font = '600 15px system-ui';
  page.textAlign = 'center';
  worst.forEach((p, n) => {
    const x = p.i % W, y = Math.floor(p.i / W);
    page.fillStyle = page.strokeStyle = '#7a00a8';
    page.beginPath();
    page.arc(x, y, 11, 0, 7);
    page.stroke();
    page.fillText(String(n + 1), x + 18, y - 8);
  });
  page.drawImage(shaded.canvas, 0, H);
  const blob = await page.canvas.convertToBlob({ type: 'image/png' }), bytes = new Uint8Array(await blob.arrayBuffer());
  let text = '';
  for (let i = 0; i < bytes.length; i += 8192) text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  const zero = centre.clone().negate();
  return {
    iou, median: at(0.5), most: at(0.95), table, png: btoa(text), scale, length, span,
    origin: [x0 + (W / 2 + zero.dot(u) * perMetre) / k, y0 + (H / 2 - zero.dot(v) * perMetre) / k],
    worst: worst.map((p) => ({ at: metres(p.i), d: p.d, out: p.out })),
  };
}

const profile = mkdtempSync(join(tmpdir(), 'combat-silhouette-'));
const chrome = spawn(process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--window-size=1200,900', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
try {
  // Chrome picks a free port and writes it here.
  const note = join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 75 && !existsSync(note); i++) await sleep(200);
  await sleep(100);
  const port = readFileSync(note, 'utf8').split('\n')[0];
  let tabs;
  for (let i = 0; i < 50 && !tabs; i++) tabs = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json(), () => sleep(200));
  const ws = new WebSocket(tabs.find((t) => t.type === 'page').webSocketDebuggerUrl), waiting = new Map(), errors = [];
  let n = 0;
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id) waiting.get(d.id)(d.result ?? d);
    else if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description ?? d.params.exceptionDetails.text);
  };
  await new Promise((r) => (ws.onopen = r));
  const page = (method, params = {}) => new Promise((r) => {
    waiting.set(++n, r);
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  const run = async (code) => {
    const r = await page('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails || !r.result) throw new Error(r.exceptionDetails?.exception?.description ?? r.error?.message ?? 'The page went away');
    return r.result.value;
  };
  await page('Runtime.enable');
  let result;
  // Somebody saving a file reloads the page: once more, then.
  for (let attempt = 0; !result; attempt++) {
    errors.length = 0;
    await page('Page.navigate', { url: `${url}/hangar.html?plane=${id}&plain` });
    await sleep(300);
    let ready = false;
    for (let i = 0; i < 150 && !ready; i++) ready = await run('return !!window.hangar && location.search.includes("plane=")').catch(() => false) || (await sleep(200), false);
    try {
      if (!ready) throw new Error(`The hangar page doesn't load from ${url}: is the server running? ${errors.join('\n')}`);
      result = await run(`${compare}; return compare(${JSON.stringify(asked)});`);
    } catch (e) {
      if (attempt >= 2) throw e;
      await sleep(1500);
    }
  }
  writeFileSync(out, Buffer.from(result.png, 'base64'));
  const f = (x) => (x >= 0 ? ' ' : '') + x.toFixed(2), axes = { side: ['x', 'z'], front: ['y', 'z'], top: ['x', 'y'], bottom: ['x', 'y'] }[view];
  console.log(`${id}, ${view}: overlap ${(result.iou * 100).toFixed(1)} % (intersection over union); outlines apart: half of it under ${result.median.toFixed(3)} m, 95 % under ${result.most.toFixed(3)} m`);
  console.log(`scale ${result.scale.toFixed(2)} px/m${result.length && result.span ? ` (by length ${result.length.toFixed(2)}, by span ${result.span.toFixed(2)}: if they differ much, check the box)` : ''}; origin of the body frame at pixel ${result.origin.map((q) => q.toFixed(1)).join(',')}`);
  console.log('Largest differences:');
  result.worst.forEach((w, i) => console.log(`  ${String(i + 1).padStart(2)}. ${axes[0]} ${f(w.at[0])}, ${axes[1]} ${f(w.at[1])}: the drawing goes ${w.d.toFixed(2)} m ${w.out ? 'beyond' : 'short of'} the model`));
  if (result.table.length) {
    const pair = (p) => (p ? p.map(f).join(' … ') : 'nothing').padEnd(18);
    console.log(`${view === 'front' ? 'y' : 'x'}: ${axes[1]} from … to, drawing | model`);
    for (const [x, a, b] of result.table) console.log(`  ${f(x)}: ${pair(a)} | ${pair(b)}`);
  }
  console.log(out);
} finally {
  const gone = new Promise((r) => chrome.on('exit', r));
  chrome.kill();
  await Promise.race([gone, sleep(4000)]);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.exit(0);
