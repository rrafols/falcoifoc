// Lists of uniforms that haven't changed are not sent again. three.js sends every array to the GPU for every single
// object it draws; the lamps, holes, floodlights and towns are the same for hundreds of pieces of ground and city, and
// that took a third of the processor's time.
import type * as THREE from 'three';

type Kept = WebGLUniformLocation & { kept?: Float32Array };

/** A program keeps the values of its uniforms, so what each place was last given is what it still has. */
export function skipRepeatedUniforms(renderer: THREE.WebGLRenderer): void {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  for (const name of ['uniform2fv', 'uniform3fv', 'uniform4fv'] as const) {
    const send = gl[name].bind(gl) as (at: WebGLUniformLocation | null, data: Float32List) => void;
    gl[name] = (at: WebGLUniformLocation | null, data: Float32List) => {
      if (!at || data.length < 5) return send(at, data);
      const { kept } = at as Kept, n = data.length;
      if (kept?.length === n) {
        let i = 0;
        while (i < n && kept[i] === data[i]) i++;
        if (i === n) return;
        for (; i < n; i++) kept[i] = data[i];
      } else (at as Kept).kept = Float32Array.from(data);
      send(at, data);
    };
  }
}
