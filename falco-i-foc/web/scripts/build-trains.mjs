// Lighter versions of the trains of src/trains/models.ts, to be seen from the air: public/trains/trains.bin (read by src/cars/pool.ts).
//   node scripts/build-trains.mjs
import { bake } from './bake.mjs';

await bake({
  file: 'trains/trains.bin',
  levels: [{ most: 16000, least: 0.12, error: 0.02 }, { most: 2600, least: 0.75, sloppy: true }, { plain: true, least: 0 }],
  inside: /^(sign:.*|dial|leather)$/,
  // What is inside a coach isn't seen; its windows are lit by night, and stand out a little, for a simplified wall not to cover them.
  keep(id, stuff, box, pos, list) {
    const coach = id === 'coach' || id === 'small', half = id === 'coach' ? 1.45 : 1.1, long = id === 'coach' ? 7.55 : 5.1;
    if (!coach && id !== 'electric') return stuff;
    if (coach && stuff !== 'glass' && box.max.x < long && box.min.x > -long && box.max.y < half && box.min.y > -half && box.min.z > 1.2 && box.max.z < 3.7) return null;
    if (stuff !== 'glass') return stuff;
    const size = box.max.clone().sub(box.min), across = size.y < 0.05 ? 1 : size.x < 0.05 ? 0 : -1, out = Math.sign(across === 1 ? box.max.y : box.max.x) * 0.055;
    if (across >= 0) for (const i of new Set(list)) pos[i * 3 + across] += out;
    return 'dial';
  },
  async gather(load, THREE) {
    const [{ VEHICLES, wheels, rods, ENGINE, CRANK }, { Parts }] = await Promise.all([load('/src/trains/models.ts'), load('/src/cars/kit.ts')]);
    return VEHICLES.map((v) => {
      const parts = new Parts(), plain = new Parts(), at = (x, y, z) => new THREE.Matrix4().setPosition(x, y, z);
      v.build(parts);
      for (const a of v.axles) parts.join(wheels(a), at(a.x, 0, a.r));
      // The rods, standing still.
      if (v.id === 'engine') for (const s of [1, -1]) {
        const r = rods(), x = ENGINE.driven + (s > 0 ? CRANK : 0), z = ENGINE.z - (s > 0 ? 0 : CRANK);
        parts.join(r.coupling, at(x, s * (ENGINE.y - 0.12), z)).join(r.main, at(x, s * ENGINE.y, z)).join(r.cross, at(x + ENGINE.rod, s * ENGINE.y, ENGINE.z));
      }
      const { ahead } = parts, last = new Parts();
      (v.last ?? (() => {}))(last);
      v.plain(plain);
      return { id: v.id, parts: Object.assign(parts, { behind: last.behind, ahead }), plain };
    });
  },
});
