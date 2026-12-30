// Lighter versions of the cars of src/cars/models.ts, to be seen from the air: public/cars/cars.bin (read by src/cars/pool.ts).
//   node scripts/build-cars.mjs
import { bake } from './bake.mjs';

await bake({
  file: 'cars/cars.bin',
  levels: [{ most: 9000, least: 0.09, error: 0.02 }, { most: 1300, least: 0.3, sloppy: true }, { most: 190, least: 0.7, sloppy: true }],
  inside: /^(lining|carpet|dial|sign:(side|door|head|fare|free|line|taxi|number))$/,
  async gather(load, THREE) {
    const [{ CARS }, { Parts }, { wheel }] = await Promise.all(['models', 'kit', 'wheels'].map((m) => load(`/src/cars/${m}.ts`)));
    return CARS.map((car) => {
      const parts = new Parts();
      car.build(parts);
      for (const { x, y, spec, only } of car.axles) for (const side of only ? [only] : [1, -1]) parts.join(wheel(spec), new THREE.Matrix4().makeRotationZ(side < 0 ? Math.PI : 0).setPosition(x, only ? y : side * y, spec.r));
      return { id: car.id, parts };
    });
  },
});
