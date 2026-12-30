// The Titan: a B-17 at twice the size with two more engines (shapes.ts), and so are its details.
import type { Detail, Hull, P2, P3, Surface } from './details/format';
import type { EngineShape } from './shapes';

const p2 = (p: P2, k: number): P2 => [p[0] * k, p[1] * k], p3 = (p: P3, k: number): P3 => [p[0] * k, p[1] * k, p[2] * k];

function hull(h: Hull, k: number): Hull {
  return {
    ...h, y: h.y && h.y * k, intake: h.intake && h.intake * k, outlet: h.outlet && h.outlet * k,
    stations: h.stations.map((s) => ({ ...s, x: s.x * k, z: s.z * k, w: s.w * k, top: s.top * k, bottom: s.bottom * k })),
  };
}
function surface(s: Surface, k: number): Surface {
  const part = <T extends { from: number; to: number }>(f: T | undefined): T | undefined => f && { ...f, from: f.from * k, to: f.to * k };
  return { ...s, fillet: s.fillet && s.fillet * k, aileron: part(s.aileron), flap: part(s.flap), elevator: part(s.elevator), ribs: s.ribs.map((r) => ({ ...r, y: r.y * k, lead: r.lead * k, chord: r.chord * k, z: r.z * k })) };
}

/** `more`: engines that the original doesn't have, copies of its engine number `like`; both as they are in the small one, on the left first. */
export function scaledDetail(d: Detail, k: number, engines: EngineShape[], more: number[], like: number): Detail {
  const model = engines[like].at, extra = more.map((i) => ({ i, by: [engines[i].at[0] / k - model[0] / k, Math.abs(engines[i].at[1]) / k - Math.abs(model[1]) / k, engines[i].at[2] / k - model[2] / k] as P3 })), y = Math.abs(model[1]) / k;
  // Whatever is on the axis of the engine goes with it; both sides at once, being mirrored.
  const near = (at: number) => Math.abs(Math.abs(at) - y) < 1.1, by = extra[0]?.by;
  const pods = [...d.pods, ...(by ? d.pods.filter((h) => h.y && near(h.y)).map((h): Hull => ({ ...h, y: h.y! + by[1], stations: h.stations.map((s) => ({ ...s, x: s.x + by[0], z: s.z + by[2] })) })) : [])];
  const bits = [...d.bits, ...(by ? d.bits.filter((b) => b.kind === 'exhaust' && near(b.from[1])).map((b) => ({ ...b, from: [b.from[0] + by[0], b.from[1] + by[1], b.from[2] + by[2]] as P3, to: [b.to[0] + by[0], b.to[1] + by[1], b.to[2] + by[2]] as P3 })) : [])];
  const copies = <T extends { engine: number }>(all: T[]): T[] => [...all, ...all.filter((e) => e.engine === like).flatMap((e) => extra.map(({ i }) => ({ ...e, engine: i })))];
  // The crew stays the size it is, only higher up.
  const lines = <T extends { points: P2[] }>(all: T[]): T[] => all.map((l) => ({ ...l, points: l.points.map((p) => p2(p, k)) }));
  return {
    ...d, hull: hull(d.hull, k), pods: pods.map((h) => hull(h, k)), wings: d.wings.map((w) => surface(w, k)), tailplane: d.tailplane && surface(d.tailplane, k),
    fins: d.fins.map((f) => ({ ...f, y: f.y && f.y * k, outline: f.outline.map((p) => p2(p, k)), hinge: f.hinge.map((p) => p2(p, k)), thick: p2(f.thick, k) })),
    canopies: d.canopies.map((c) => ({
      ...c, sections: c.sections.map((s) => ({ ...s, x: s.x * k, w: s.w * k, sill: s.sill * k, top: s.top * k })), windscreen: { from: c.windscreen.from * k, to: c.windscreen.to * k, flat: c.windscreen.flat && c.windscreen.flat * k },
      hoops: c.hoops.map((h) => ({ x: h.x * k, width: h.width * k })), rails: c.rails.map((r) => ({ ...r, from: r.from * k, to: r.to * k, width: r.width * k })),
      headrest: undefined, eye: p3(c.eye, k),
    })),
    propellers: copies(d.propellers).map((p) => ({ ...p, spinner: p.spinner.map((q) => p2(q, k)), blade: p.blade.map(([r, c, a]) => [r, c * k, a]) })),
    cowlings: copies(d.cowlings).map((c) => ({ ...c, opening: c.opening && c.opening * k, flaps: c.flaps && { ...c.flaps, length: c.flaps.length * k, gap: c.flaps.gap * k } })),
    bits: bits.map((b) => ({ ...b, from: p3(b.from, k), to: p3(b.to, k), r: b.r * k, wide: b.wide && b.wide * k, step: b.step && p3(b.step, k) })),
    wheels: d.wheels.map((w) => ({ ...w, at: p3(w.at, k), radius: w.radius * k, width: w.width * k, spat: w.spat && hull(w.spat, k) })),
    panels: {
      lines: lines(d.panels.lines), hatches: lines(d.panels.hatches), fabric: d.panels.fabric && lines(d.panels.fabric).map((f) => ({ ...f, gap: f.gap * k })), metal: d.panels.metal && lines(d.panels.metal),
      grilles: d.panels.grilles?.map((g) => ({ ...g, at: p2(g.at, k), size: p2(g.size, k) })), soot: d.panels.soot?.map((s) => ({ ...s, at: p2(s.at, k), length: s.length * k, width: s.width * k })),
    },
  };
}
