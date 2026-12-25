// Everything that isn't an aircraft in flight: missiles and bombs, and what stands on the ground or floats
// (combat/src/targets.ts, assets.ts, ground.ts, missiles.ts, searchlights.ts). Each is one part, its colours on a tiny palette.
import Core
import CoreGraphics
import Foundation
import simd

/// sRGB.
private enum Tone: Int, CaseIterable {
    case olive = 0x5a5a42, cover = 0x8a8468, black = 0x1c1c1a, planks = 0x8b7350, earth = 0x7a6448
    case hull = 0x2b3a47, red = 0x7e2a22, deck = 0x8b6f4a, white = 0xe4e1d6, buff = 0xc89b4a, canvas = 0x7d7a58, steel = 0x9aa3a8, wood = 0x7a5c39, concrete = 0x8f8c84
    case redHull = 0x5b1f1b, blueHull = 0x1b3a5b, grey = 0x6d747a, dark = 0x1d1f21, sand = 0x9c8a62, orange = 0xd8571c, bomb = 0x33362f, lamp = 0xf4f6ee
    case masonry = 0x8d877b, gunmetal = 0x4c5348, muzzle = 0x24272a, crate = 0x7a6244, brass = 0xb08a3c, stone = 0xb5a888

    static let palette: CGImage? = {
        let c = Canvas(allCases.count * 8, 8)
        for (i, t) in allCases.enumerated() { c.fill(t.rawValue); c.rect(Float(i) * 8, 0, 8, 8) }
        return c.g.makeImage()
    }()
    var uv: Vec2 { [(Float(Tone.allCases.firstIndex(of: self)!) + 0.5) / Float(Tone.allCases.count), 0.5] }
}

struct Objects {
    private let all = Piece()
    private var glow: [ModelPart] = []

    private func add(_ t: Tone, _ m: Mesh...) { for q in m { all.add(q, .paint, at: t.uv) } }
    /// `cell`: details smaller than this vanish in the version for far away.
    private func model(cell: Float, roughness: Float = 0.75) -> Model {
        var parts = all.parts
        for i in parts.indices { parts[i].roughness = roughness }
        return Model(parts: parts + glow, far: parts.compactMap { simplified($0, cell: cell) } + glow, livery: Tone.palette, eye: .zero, exhausts: [])
    }

    /// Standing on z.
    private static func box(_ l: Float, _ w: Float, _ h: Float, _ x: Float, _ y: Float, _ z: Float) -> Mesh { .box(l, w, h, at: V(x, y, z + h / 2)) }
    private static func tube(_ r: Float, _ h: Float, _ x: Float, _ y: Float, _ z: Float, _ n: Int = 18, top: Float? = nil) -> Mesh {
        Mesh.drum(r, top ?? r, h, n).turned(-.pi / 2, V(0, 1, 0)).moved(V(x, y, z))
    }
    private static func barrel(_ r: Float, _ l: Float, _ tilt: Float, _ x: Float, _ y: Float, _ z: Float) -> Mesh { .rod(V(x, y, z), V(x + cos(tilt) * l, y, z + sin(tilt) * l), r * 2, 8) }
    private static func curve(_ p: Vec2, _ c: Vec2..., steps: Int = 6) -> [Vec2] {
        // Quadratic or cubic Bézier, without its first point.
        (1...steps).map { i in
            let t = Float(i) / Float(steps), s = 1 - t
            return c.count == 2 ? p * s * s + c[0] * 2 * s * t + c[1] * t * t : p * s * s * s + c[0] * 3 * s * s * t + c[1] * 3 * s * t * t + c[2] * t * t * t
        }
    }

    // MARK: In the air

    static func missile() -> Model {
        var o = Objects()
        o.add(.white, Mesh.drum(0.09, 0.09, 1.7, 12).moved(V(-0.85, 0, 0)))
        o.add(.orange, Mesh.drum(0.09, 0.002, 0.32, 12).moved(V(0.85, 0, 0)), Mesh.box(0.34, 0.62, 0.02, at: V(-0.7, 0, 0)), Mesh.box(0.34, 0.02, 0.62, at: V(-0.7, 0, 0)))
        let flame = Piece()
        flame.add(Mesh.lathe([(-1.75, 0.002), (-0.86, 0.08)], 10), .glow, at: .zero)
        o.glow = flame.parts
        for i in o.glow.indices { o.glow[i].color = [3, 1.8, 0.6] }
        return o.model(cell: 0.1, roughness: 0.5)
    }
    static func bomb() -> Model {
        let o = Objects()
        o.add(.bomb, Mesh.capsule(0.16, 0.8, 12, 3), Mesh.box(0.3, 0.4, 0.015, at: V(-0.5, 0, 0)), Mesh.box(0.3, 0.015, 0.4, at: V(-0.5, 0, 0)))
        return o.model(cell: 0.15)
    }

    // MARK: On the ground

    static func truck() -> Model {
        let o = Objects()
        o.add(.olive, .box(1.9, 1.7, 1, at: V(1.9, 0, 1)), .box(1.3, 1.9, 1.7, at: V(0.7, 0, 1.45)), .box(5.6, 1.7, 0.25, at: V(0, 0, 0.65)))
        // The cover is round on top.
        let section: [Vec2] = [[-1.05, 0], [1.05, 0], [1.05, 1.25], [0.8, 1.6], [0.35, 1.75], [-0.35, 1.75], [-0.8, 1.6], [-1.05, 1.25]]
        o.add(.cover, Mesh.extrude(section, 3.3).map { V($0.z - 3.2, $0.x, $0.y + 0.875) })
        o.add(.black, .box(0.03, 1.5, 0.55, at: V(1.355, 0, 1.95)))
        for x: Float in [1.9, -1.7] { for y: Float in [0.85, -0.85] { o.add(.black, Mesh.drum(0.42, 0.42, 0.3, 12).turned(.pi / 2, V(0, 0, 1)).moved(V(x, y - 0.15, 0.42))) } }
        return o.model(cell: 0.6)
    }

    static func gun() -> Model {
        let o = Objects()
        for i in 0..<22 {
            let a = Float(i) / 11 * tau + (i > 10 ? 0.28 : 0)
            o.add(.sand, Mesh.ball(V(0.36, 0.72, 0.26), 8, 5).turned(a, V(0, 0, 1)).moved(V(cos(a) * 2.45, sin(a) * 2.45, i > 10 ? 0.62 : 0.2)))
        }
        o.add(.grey, tube(0.95, 0.9, 0, 0, 0, 14, top: 0.5), box(1.1, 0.9, 0.7, -0.1, 0, 0.85))
        o.add(.dark, barrel(0.09, 3.6, 0.95, 0.1, 0, 1.3), barrel(0.16, 0.9, 0.95, 0.1, 0, 1.3))
        return o.model(cell: 0.55)
    }

    /// Zigzag trench with its parapet.
    static func trench() -> Model {
        let o = Objects()
        for i in -4...4 { o.add(.earth, Mesh.box(7, 1.4, 0.9).turned(i % 2 != 0 ? 0.6 : -0.6, V(0, 0, 1)).moved(V(Float(i) * 5.6, 0, 0.2))) }
        return o.model(cell: 0.8)
    }

    /// Pontoon bridge along X; the bays near a gap are gone.
    static func bridge(_ length: Float, _ gaps: [Float]) -> Model {
        let o = Objects()
        let bay: Float = 7, n = max(1, Int((length / bay).rounded()))
        for i in 0..<n {
            let x = (Float(i) - Float(n - 1) / 2) * bay
            if gaps.contains(where: { abs(x - $0) < bay * 1.6 }) { continue }
            o.add(.planks, .box(bay - 0.15, 3.4, 0.25, at: V(x, 0, 1.25)), .box(bay, 0.12, 0.7, at: V(x, 1.6, 1.7)), .box(bay, 0.12, 0.7, at: V(x, -1.6, 1.7)))
            // A boat: the lower half of an egg.
            var hull = Mesh.ball(V(1.1, 4.2, 1.1), 12, 6)
            hull.points = hull.points.map { V($0.x, $0.y, min(0, $0.z)) }
            hull.normals = nil
            o.add(.black, hull.moved(V(x, 0, 1.1)))
        }
        return o.model(cell: 1.8)
    }

    /// The bridge of Amposta: two stone arches, and between them the deck, hung from cables. Broken, only its ends are left.
    static func suspension(_ broken: Bool) -> Model {
        let o = Objects(), L: Float = 134, N = 24, deck: Float = 7.5, top: Float = 23, bay = L / Float(N)
        func cable(_ x: Float) -> Float { let k = 2 * x / L; return deck + 2.2 + (top - deck - 2.2) * k * k }
        for i in 0..<N where !broken || abs(Float(i) - Float(N) / 2) > Float(N) * 0.4 {
            let x = (Float(i) + 0.5) * bay - L / 2
            o.add(.crate, box(bay - 0.08, 6.4, 0.3, x, 0, deck))
            for y: Float in [3.4, -3.4] {
                o.add(.gunmetal, box(bay, 0.35, 1.5, x, y, deck - 0.6), box(bay, 0.1, 0.1, x, y, deck + 1.5))
                o.add(.gunmetal, .rod(V(x - bay / 2, y, cable(x - bay / 2)), V(x + bay / 2, y, cable(x + bay / 2)), 0.34, 6), .rod(V(x, y, deck), V(x, y, cable(x)), 0.12, 4))
            }
        }
        for s: Float in [1, -1] {
            // A gate in the middle, on deep footings.
            let x = s * (L / 2 + 2.5)
            o.add(.stone, box(5, 3.6, 38, x, 5.6, -14), box(5, 3.6, 38, x, -5.6, -14), box(5, 14.8, 6, x, 0, 17), box(6, 16, 1, x, 0, 23), box(5.6, 15.4, 0.8, x, 0, 16.2), box(26, 9, 14, x + s * 15.5, 0, -6.2))
            for y: Float in [3.4, -3.4] { o.add(.gunmetal, .rod(V(s * L / 2, y, top), V(s * (L / 2 + 30), y, deck), 0.34, 6)) }
        }
        return o.model(cell: 1.2)
    }

    // MARK: The battery

    /// A tube along x.
    private static func pipe(_ r0: Float, _ r1: Float, _ long: Float, _ x: Float, _ y: Float = 0, _ z: Float = 0) -> Mesh { Mesh.drum(r0, r1, long, 14).moved(V(x, y, z)) }
    /// A round wall, open for `open` radians each side of -x.
    private static func wall(_ inner: Float, _ outer: Float, _ high: Float, _ z: Float, open: Float) -> [Mesh] {
        let n = 28, from = -Float.pi + open, step = (tau - 2 * open) / Float(n)
        return (0..<n).map { i in
            let a = from + Float(i) * step, b = a + step
            func p(_ r: Float, _ t: Float) -> Vec2 { [cos(t) * r, sin(t) * r] }
            return Mesh.extrude([p(inner, a), p(outer, a), p(outer, b), p(inner, b)], high).moved(V(0, 0, z))
        }
    }
    /// The pit of a 105 mm gun, its way in at the back (-x).
    static func pit() -> Model {
        let o = Objects()
        for w in wall(3.5, 4.1, 1.15, 0, open: 0.32) { o.add(.masonry, w) }
        o.add(.masonry, tube(4.4, 6, 0, 0, -5.85, 28, top: 4.1), tube(1.25, 0.35, 0, 0, 0.125, 20, top: 1.1))
        for i in 0..<9 {
            // Shells against the wall.
            let a = (Float(i) - 4) * 0.075, x = cos(a) * 3.2, y = sin(a) * 3.2
            o.add(.brass, tube(0.07, 0.6, x, y, 0.15, 8, top: 0.06))
            o.add(.muzzle, tube(0.055, 0.3, x, y, 0.75, 8, top: 0.01))
        }
        return o.model(cell: 0.5)
    }
    /// What turns with the gun: it points along x, and its barrel goes 2 m above the floor.
    static func carriage() -> Model {
        let o = Objects()
        o.add(.gunmetal, tube(0.75, 0.8, 0, 0, 0.4, 18, top: 0.55), .box(1.1, 0.14, 1.2, at: V(0, 0.48, 1.6)), .box(1.1, 0.14, 1.2, at: V(0, -0.48, 1.6)))
        for y: Float in [0.95, -0.95] { o.add(.gunmetal, .box(0.5, 0.5, 0.06, at: V(-0.9, y, 0.9)), .box(0.08, 0.5, 0.5, at: V(-1.15, y, 1.15))) }
        return o.model(cell: 0.3)
    }
    static func barrel() -> Model {
        let o = Objects()
        o.add(.gunmetal, .box(2.4, 0.42, 0.34, at: V(0.2, 0, -0.22)), pipe(0.1, 0.1, 1.9, 0.1, 0, 0.26), pipe(0.07, 0.07, 1.4, 0.1, 0.22, 0.12), pipe(0.2, 0.17, 1.7, -0.7), pipe(0.14, 0.085, 3.4, 1), pipe(0.11, 0.11, 0.2, 4.3))
        o.add(.muzzle, .box(0.6, 0.46, 0.46, at: V(-0.9, 0, 0)), pipe(0.054, 0.054, 0.04, 4.48))
        return o.model(cell: 0.25)
    }
    /// Where the player stands: the origin is the floor.
    static func platform() -> Model {
        let o = Objects()
        o.add(.masonry, tube(2.3, 8, 0, 0, -8, 24, top: 2.1))
        for w in wall(1.9, 2.1, 0.55, 0, open: 0) { o.add(.masonry, w) }
        o.add(.crate, .box(0.7, 0.45, 0.4, at: V(-1.2, 0.9, 0.2)), .box(0.7, 0.45, 0.4, at: V(-1.25, -0.8, 0.2)), .box(0.6, 0.4, 0.35, at: V(-1.15, 0.85, 0.58)))
        return o.model(cell: 0.5)
    }
    /// The machine gun, as seen from behind it: the eyes are at the origin.
    static func machineGun() -> Model {
        let o = Objects()
        o.add(.muzzle, .box(0.8, 0.09, 0.15, at: V(1, 0, -0.55)), pipe(0.045, 0.04, 0.5, 1.4, 0, -0.53), pipe(0.022, 0.018, 0.8, 1.9, 0, -0.53), pipe(0.03, 0.04, 0.09, 2.65, 0, -0.53), .box(0.012, 0.012, 0.34, at: V(0.95, 0, -0.27)))
        for r: Float in [0.09, 0.045] {
            for i in 0..<28 {
                func p(_ k: Int) -> Vec3 { let a = Float(k) / 28 * tau; return V(0.95, cos(a) * r, sin(a) * r) }
                o.add(.muzzle, .rod(p(i), p(i + 1), 0.007, 4))
            }
        }
        o.add(.muzzle, .box(0.006, 0.18, 0.004, at: V(0.95, 0, 0)), .box(0.006, 0.004, 0.3, at: V(0.95, 0, -0.06)))
        for y: Float in [0.09, -0.09] { o.add(.gunmetal, .box(0.34, 0.02, 0.2, at: V(1.05, y, -0.6))) }
        for i in 0..<6 { o.add(.brass, .box(0.012, 0.07, 0.012, at: V(1 + Float(i) * 0.022, 0.12, -0.5))) }
        return o.model(cell: 0.05)
    }

    static func parked(_ id: PlaneID, _ side: Side, width: Int) -> Model {
        let s = Shape.all[id]!, livery = Livery(s, side == .rep ? .blue : .red), plane = PlaneBuilder(s, livery, standing: true)
        return Model(parts: plane.parked, far: plane.parkedFar, livery: livery.image(width: width), eye: .zero, exhausts: [])
    }

    /// The beam is the renderer's: it starts at `aim` 2 m above the ground.
    static func searchlight() -> Model {
        var o = Objects()
        o.add(.olive, .box(2.4, 1.6, 0.25, at: V(0, 0, 0.55)))
        for x: Float in [0.8, -0.8] { for y: Float in [0.75, -0.75] { o.add(.black, Mesh.drum(0.36, 0.36, 0.2, 10).turned(.pi / 2, V(0, 0, 1)).moved(V(x, y - 0.1, 0.36))) } }
        o.add(.olive, tube(0.45, 0.25, 0, 0, 0.67, 12), .box(0.14, 0.1, 1, at: V(0, 0.72, 1.35)), .box(0.14, 0.1, 1, at: V(0, -0.72, 1.35)), .box(0.14, 1.5, 0.12, at: V(0, 0, 0.92)))
        o.add(.grey, tube(0.5, 0.25, 0, 0, 1.1, 16, top: 0.62), tube(0.64, 0.75, 0, 0, 1.32, 16))
        let lens = Piece()
        lens.add(Mesh.disc(0.56, 16).turned(-.pi / 2, V(0, 1, 0)).moved(V(0, 0, 2.08)), .glow, at: .zero)
        o.glow = lens.parts
        for i in o.glow.indices { o.glow[i].color = [2.2, 2.5, 2.8] }
        return o.model(cell: 0.35)
    }

    // MARK: At sea

    /// A 24 m gunboat; the origin is at the waterline.
    static func boat(_ side: Side) -> Model {
        let o = Objects()
        func plan(_ k: Float) -> [Vec2] { [[-11.5, -2.4 * k], [4, -2.7 * k]] + curve([4, -2.7 * k], [9.5, -2.1 * k], [12.4, 0]) + curve([12.4, 0], [9.5, 2.1 * k], [4, 2.7 * k]) + [[-11.5, 2.4 * k]] }
        o.add(side == .rep ? .blueHull : .redHull, Mesh.extrude(plan(1), 2.1).moved(V(0, 0, -0.7)))
        o.add(.deck, Mesh.extrude(plan(0.95), 0.08).moved(V(0, 0, 1.4)))
        o.add(.grey, box(4.6, 3, 1.7, 0.4, 0, 1.45), box(2.4, 2.4, 1.1, 0.9, 0, 3.15), tube(0.09, 4, -0.6, 0, 3.6, 6, top: 0.05))
        o.add(.dark, box(0.08, 2.1, 0.55, 2.12, 0, 3.5), box(6.4, 0.75, 0.75, -4.6, 1.75, 1.45), box(6.4, 0.75, 0.75, -4.6, -1.75, 1.45))
        for x: Float in [6.6, -8.6] {
            o.add(.grey, tube(0.9, 0.8, x, 0, 1.45, 14, top: 0.75))
            o.add(.dark, barrel(0.07, 2.6, 0.7, x, 0.16, 2.4), barrel(0.07, 2.6, 0.7, x, -0.16, 2.4))
        }
        return o.model(cell: 0.9)
    }

    /// A 100 m cargo steamer; the origin is at the waterline.
    static func ship() -> Model {
        let o = Objects()
        func slab(_ k: Float, _ l: Float, _ h: Float, _ z: Float) -> Mesh {
            let a: Vec2 = [-l, -5 * k], b: Vec2 = [-l, 5 * k], c: Vec2 = [l - 8, 4.5 * k], d: Vec2 = [l + 4, 0], e: Vec2 = [l - 8, -4.5 * k]
            let p = curve(a, [-l - 5, 0], b) + curve(b, [-l + 14, 7.4 * k], [l - 26, 7.4 * k], c, steps: 10) + curve(c, [l + 1, 2 * k], d) + curve(d, [l + 1, -2 * k], e) + curve(e, [l - 26, -7.4 * k], [-l + 14, -7.4 * k], a, steps: 10)
            return Mesh.extrude(p, h).moved(V(0, 0, z))
        }
        o.add(.red, slab(0.95, 46, 2.6, -2))
        o.add(.hull, slab(1, 47, 5.4, 0.6))
        o.add(.white, slab(1.01, 47.1, 0.35, 5.6))
        o.add(.deck, slab(0.97, 46.6, 0.15, 6))
        // Raised forecastle and poop, hatches, cranes, bridge and funnel.
        o.add(.hull, box(13, 7, 2.4, 38, 0, 6), box(12, 9, 2.2, -41, 0, 6))
        for x: Float in [25, 14, -20, -31] { o.add(.black, box(7.5, 5.4, 1.2, x, 0, 6.1)) }
        o.add(.white, box(15, 10.5, 3, -2, 0, 6.1), box(12, 9.6, 2.8, -2, 0, 9.1), box(6.5, 11.5, 2.7, 1.2, 0, 11.9))
        o.add(.black, box(0.12, 9.6, 1, 4.5, 0, 13), box(8.6, 0.1, 0.8, -2, 4.86, 10.2), box(8.6, 0.1, 0.8, -2, -4.86, 10.2))
        o.add(.buff, tube(1.75, 7.5, -6, 0, 11.6)); o.add(.black, tube(1.8, 1.5, -6, 0, 18.2))
        for x: Float in [19.5, -25.5] {
            o.add(.buff, tube(0.42, 17, x, 0, 6, 10))
            for s: Float in [1, -1] { o.add(.buff, .rod(V(x + 4.6 * s, 0, 12) - V(sin(0.95), 0, cos(0.95) * s) * 5.5 * s, V(x + 4.6 * s, 0, 12) + V(sin(0.95), 0, cos(0.95) * s) * 5.5 * s, 0.32, 6)) }
        }
        for s: Float in [1, -1] { for x: Float in [-5.5, 1] { o.add(.white, .ball(V(3.2, 1, 0.9), at: V(x, s * 6, 10.4), 12, 7)) } } // lifeboats
        return o.model(cell: 2.6, roughness: 0.65)
    }

    // MARK: Camps, airfields and radar stations

    /// Tents, fuel tanks, crates and a radio mast.
    static func camp() -> Model {
        let o = Objects()
        let tent: [Vec2] = [[-3.4, 0], [3.4, 0], [2.9, 1.6], [0, 3.7], [-2.9, 1.6]]
        for x: Float in [-26, -15, -4] { for y: Float in [10, -8] { o.add(.canvas, Mesh.extrude(tent, 11).map { V(x + $0.x, y + 5.5 - $0.z, $0.y) }) } }
        for x: Float in [14, 24] { for y: Float in [9, -2] { o.add(.steel, tube(3.8, 6.5, x, y, 0)); o.add(.red, tube(3.86, 0.8, x, y, 4.4)) } }
        for i in 0..<16 { o.add(.wood, box(2, 2, 1.7, 9 + Float(i % 6) * 2.6, -13 - Float(i / 6) * 2.5, i % 5 == 0 ? 1.7 : 0)) }
        o.add(.steel, tube(0.16, 22, 4, 0, 0, 6))
        return o.model(cell: 1.6)
    }

    /// 0 = two hangars, 1 = the control tower, 2 = fuel and crates. They stand on deep footings: no field is quite level.
    static func airfield(_ i: Int) -> Model {
        let o = Objects()
        switch i {
        case 0:
            for y: Float in [-15, 15] {
                // An arch, its doors to the front.
                let arch = (0...18).map { k -> Vec2 in let a = Float(k) / 18 * .pi; return [cos(a) * 11, sin(a) * 11] }
                o.add(.steel, Mesh.extrude(arch, 34).map { V($0.z - 17, y + $0.x, $0.y + 1) })
                o.add(.concrete, box(36, 24, 8, 0, y, -7))
                o.add(.black, box(0.3, 14, 7, 17.1, y, 1))
                o.add(.white, box(0.35, 0.5, 7, 17.1, y, 1), box(0.35, 14.8, 0.5, 17.1, y, 8))
            }
        case 1:
            o.add(.concrete, box(30, 18, 8, 0, 0, -7))
            o.add(.white, box(20, 11, 7, -3, 0, 1), box(7, 7, 13, 6, 0, 1))
            o.add(.black, box(20.2, 11.2, 1.1, -3, 0, 3.6), box(8.6, 8.6, 2.6, 6, 0, 14.2))
            o.add(.red, box(9.2, 9.2, 0.6, 6, 0, 16.8), box(20.6, 11.6, 0.5, -3, 0, 8))
            o.add(.steel, tube(0.12, 9, 6, 0, 17.4, 6))
            for x: Float in [-12, -9, -6] { o.add(.steel, tube(0.7, 1.8, x, 8.2, 1, 12)) }
        default:
            o.add(.concrete, box(40, 26, 8, 0, 0, -7))
            for x: Float in [-12, -2] { for y: Float in [6, -6] { o.add(.steel, tube(4, 7, x, y, 1)); o.add(.red, tube(4.06, 0.8, x, y, 5.8)) } }
            for k in 0..<14 { o.add(.wood, box(2.2, 2.2, 1.9, 7 + Float(k % 5) * 2.7, 6 - Float(k / 5) * 4.4, 1 + (k % 4 == 0 ? 1.9 : 0))) }
        }
        return o.model(cell: 1.5)
    }

    /// A radar: a lattice tower with its aerial, and a hut.
    static func station() -> Model {
        let o = Objects()
        let H: Float = 26
        o.add(.concrete, box(30, 20, 9, 0, 0, -8))
        o.add(.white, box(11, 8, 4.2, -8, 0, 1))
        o.add(.red, box(11.8, 8.8, 0.5, -8, 0, 5.2))
        o.add(.black, box(0.1, 1.6, 2.6, -2.45, 0, 1), box(5, 0.1, 1.2, -9, 4.02, 2.8))
        let legs: [Vec2] = [[1, 1], [1, -1], [-1, -1], [-1, 1]]
        func at(_ k: Int, _ z: Float) -> Vec3 { let w = 3.4 - 2.2 * z / H; return V(7 + legs[k % 4].x * w, legs[k % 4].y * w, 1 + z) }
        for k in 0..<4 {
            o.add(.steel, .rod(at(k, 0), at(k, H), 0.4, 5))
            for i in 0..<6 {
                let z = Float(i) * H / 6, up = z + H / 6
                o.add(.steel, .rod(at(k, z), at(k + 1, up), 0.2, 4), .rod(at(k + 1, z), at(k, up), 0.2, 4), .rod(at(k, up), at(k + 1, up), 0.2, 4))
            }
        }
        // The aerial: a wide curved grid.
        func grid(_ i: Int, _ z: Float) -> Vec3 { let d = Float(i) - 4; return V(7 + d * d * 0.12, d * 1.9, H + 1 + z) }
        for i in 0..<9 { o.add(.buff, .rod(grid(i, 0), grid(i, 6), 0.22, 4)) }
        for j in 0..<5 { for i in 0..<8 { o.add(.buff, .rod(grid(i, Float(j) * 1.5), grid(i + 1, Float(j) * 1.5), 0.22, 4)) } }
        return o.model(cell: 1.3)
    }
}
