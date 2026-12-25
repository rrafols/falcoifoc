// The airships: a fabric hull in six sections, one per gas cell; under the skin of each, the frame that is left when it
// burns (combat/src/planes/zeppelin.ts).
import Core
import CoreGraphics
import Foundation
import simd

struct Airship {
    static let cells = 6
    private static let gores = 24, around = 40
    let half: Float, radius: Float, spec: PlaneSpec, shape: Shape

    init(_ id: PlaneID) {
        spec = id.spec; shape = Shape.all[id]!
        half = spec.hull?.half ?? 95; radius = spec.hull?.radius ?? 13
    }

    /// Radius of the hull at x: a blunt nose and a longer, thinner tail.
    func hull(_ x: Float) -> Float {
        let t = min(1, abs(x) / half)
        return radius * (x > 0 ? pow(1 - pow(t, 2.7), 0.5) : pow(1 - pow(t, 2.1), 0.72))
    }
    private func cellAt(_ i: Int) -> Float { half * 0.86 - (Float(i) + 0.5) * half * 1.72 / Float(Airship.cells) }

    // MARK: Fabric

    private static let W: Float = 2048, H: Float = 576, cloth: Float = 512
    private enum Tint: Int, CaseIterable { case hull, white, metal, dark, glass, leather, charred }
    private static func uv(_ t: Tint) -> Vec2 { [(Float(t.rawValue) + 0.5) * 128 / W, (H - 24) / H] }

    static func color(_ id: PlaneID, _ paint: Paint) -> Int {
        if id == .hydra { return 0x3b3034 }
        switch paint {
        case .blue: return 0x1f5fae
        case .red, .rep, .natSand, .natGrey, .natSplinter: return 0xa5251e
        default: return Livery.colours(paint).top
        }
    }

    /// Seams between gores, frames showing through, stains and white bands.
    static func fabric(_ color: Int, width: Int) -> CGImage? {
        let c = Canvas(width, Int(H) * width / Int(W), scale: CGFloat(width) / CGFloat(W))
        var dice = Dice(seed: 4711)
        c.fill(color); c.rect(0, 0, W, H)
        c.fill(0xf2f1ea)
        for x: Float in [0.2, 0.8, 0.965] { c.rect(W * x, 0, W * 0.035, cloth) }
        for _ in 0..<2600 {
            c.fill(dice.roll() < 0.6 ? 0x19120e : 0xffebd7, CGFloat(dice.roll() * 0.055))
            c.rect(dice.roll() * W, dice.roll() * cloth, 10 + dice.roll() * 80, 1 + dice.roll() * 7)
        }
        for j in 0...gores {
            let y = Float(j) / Float(gores) * cloth
            c.fill(0x000000, 0.3); c.rect(0, y - 0.6, W, 1.2)
            c.fill(0xffffff, 0.1); c.rect(0, y + 0.6, W, 1.2)
        }
        for i in 0...60 {
            let x = Float(i) / 60 * W, main = i % 5 == 0
            c.fill(0x000000, main ? 0.26 : 0.12); c.rect(x - 0.6, 0, main ? 2.2 : 1.2, cloth)
            c.fill(0xffffff, main ? 0.12 : 0.06); c.rect(x + (main ? 1.6 : 0.6), 0, 1.4, cloth)
        }
        c.fill(color); c.rect(0, cloth, W, H - cloth)
        for t in Tint.allCases {
            switch t { case .hull: c.fill(color); case .white: c.fill(0xf2f1ea); case .metal: c.fill(Swatch.metal.rawValue); case .dark: c.fill(Swatch.dark.rawValue)
            case .glass: c.fill(Swatch.canopy.rawValue); case .leather: c.fill(Swatch.leather.rawValue); case .charred: c.fill(Swatch.charred.rawValue) }
            c.rect(Float(t.rawValue) * 128, H - 48, 128, 48)
        }
        return c.g.makeImage()
    }

    // MARK: Hull

    /// Skin between two places; `inner` is its other side, coarser.
    private func skin(_ xs: [Float], _ n: Int, inner: Bool = false) -> Mesh {
        var m = Mesh(), normals: [Vec3] = []
        for x in xs {
            let r = hull(x) * (inner ? 0.993 : 1), x0 = max(-half, x - 0.2), x1 = min(half, x + 0.2), slope = abs(x) >= half ? (x > 0 ? -1e4 : 1e4) : (hull(x1) - hull(x0)) / (x1 - x0)
            for j in 0..<n {
                let a = Float(j) / Float(n) * tau
                m.points.append(V(x, cos(a) * r, sin(a) * r)); normals.append(normalize(V(-slope, cos(a), sin(a))))
            }
        }
        for i in 0..<xs.count - 1 { for j in 0..<n { let a = i * n + j, b = i * n + (j + 1) % n; m.tri(a, b, a + n); m.tri(b, b + n, a + n) } }
        m.normals = normals
        return inner ? m.flipped : m
    }
    private func addSkin(_ p: Piece, _ m: Mesh) {
        p.add(m, .paint) { t in
            // One turn of the texture round the hull, without going back at the seam.
            let mid = t.0 + t.1 + t.2, a = atan2(mid.z, mid.y)
            func uv(_ q: Vec3) -> Vec2 {
                var b = length(Vec2(q.y, q.z)) > 1e-3 ? atan2(q.z, q.y) : a
                if b - a > .pi { b -= tau } else if a - b > .pi { b += tau }
                let base = a < 0 ? b + tau : b
                return [simd_clamp((q.x + half) / (2 * half), 0.001, 0.999), simd_clamp(base / tau, 0, 1) * Airship.cloth / Airship.H]
            }
            return (uv(t.0), uv(t.1), uv(t.2))
        }
    }
    /// Closer together towards the ends, where the hull is round.
    private func rows(_ from: Float, _ to: Float, _ n: Int) -> [Float] {
        (0...n).map { i in
            let k = Float(i) / Float(n)
            if to >= half { return from + (to - from) * sin(k * .pi / 2) }
            if from <= -half { return from + (to - from) * (1 - cos(k * .pi / 2)) }
            return from + (to - from) * k
        }
    }
    private func frame(_ from: Float, _ to: Float) -> Mesh {
        var m = Mesh()
        let rings = 3, n = 20
        func at(_ x: Float, _ j: Int) -> Vec3 { let a = Float(j) / Float(n) * tau, r = hull(x) * 0.985 - 0.55; return V(x, cos(a) * r, sin(a) * r) }
        for i in 0...rings {
            let x = from + (to - from) * Float(i) / Float(rings)
            for j in 0..<n { m = m + .rod(at(x, j), at(x, j + 1), i % rings == 0 ? 0.5 : 0.28, 3) }
            guard i < rings else { continue }
            let x2 = from + (to - from) * Float(i + 1) / Float(rings)
            for j in stride(from: 0, to: n, by: 2) { m = m + .rod(at(x, j), at(x2, j), 0.3, 3) + .rod(at(x, j), at(x2, j + 2), 0.12, 3) }
        }
        return m
    }

    func model(_ paint: Paint, width: Int) -> Model {
        let body = Piece(), glassy = Piece()
        var parts: [ModelPart] = [], exhausts: [Vec3] = []
        func add(_ m: Mesh, _ t: Tint) { body.add(m, .paint, at: Airship.uv(t)) }

        let n = Airship.cells, edges = (0...n).map { $0 == 0 ? half : $0 == n ? -half : (cellAt($0 - 1) + cellAt($0)) / 2 }
        for i in 0..<n {
            let cell = Piece(motion: .cell(i))
            let ends = i == 0 || i == n - 1
            addSkin(cell, skin(rows(edges[i + 1], edges[i], ends ? 10 : 5), Airship.around)); addSkin(cell, skin(rows(edges[i + 1], edges[i], ends ? 5 : 3), 24, inner: true))
            parts += cell.parts
            add(frame(max(-half * 0.94, edges[i + 1] + 0.3), min(half * 0.94, edges[i] - 0.3)), .charred)
        }

        // Four fins, each with its rudder or elevator.
        func curve(_ a: Vec2, _ b: Vec2, _ c: Vec2) -> [Vec2] { (0...6).map { let t = Float($0) / 6; return a * (1 - t) * (1 - t) + b * 2 * t * (1 - t) + c * t * t } }
        let outline = curve([-52, 1], [-63, 14.4], [-71, 20]) + [[-83, 20], [-86, 3], [-86, 1]]
        for k in 0..<4 {
            let a = Float(k) * .pi / 2
            add(Mesh.extrude(outline, 0.9, bevel: 0.35).moved(V(0, 0, -0.45)).turned(a, V(1, 0, 0)), .hull)
            add(Mesh.box(4.5, 11, 1.75, at: V(-81.3, 11.5, 0)).turned(a, V(1, 0, 0)), .white)
        }

        // Control car with its windows, and the walkway along the keel.
        let x0: Float = 36, x1: Float = 54, z: Float = -16.4, w: Float = 1.7, m = (x0 + x1) / 2, l = x1 - x0
        add(Mesh.capsule(w, l - w * 2, 16).scaled(V(1, 1, 1.05)).moved(V(m, 0, z)), .hull)
        add(Mesh.capsule(w * 1.05, l - w * 2.1, 16).scaled(V(1, 1, 0.36)).moved(V(m, 0, z + 0.35)), .glass)
        for x in stride(from: x0 + 1.5, to: x1 - 1, by: 1.6) { add(Mesh.torus(w * 1.03, 0.07, 18, 4).turned(.pi / 2, V(0, 1, 0)).moved(V(x, 0, z)), .metal) }
        for s: Float in [1, -1] { for x in [x0 + 2.5, x1 - 2.5] { add(.rod(V(x, s * 0.9, z + w * 0.7), V(x, s * 1.6, -hull(x) + 0.8), 0.25), .metal) } }
        add(Mesh.capsule(1.5, 70, 12, 3).moved(V(0, 0, -13.4)), .hull)

        for (i, e) in shape.engines.enumerated() {
            let x = e.at.x, r = e.radius, l = e.length, y = e.at.y
            add(.lathe([(x - l - 1.6, 0.1), (x - l, r * 0.75), (x - l * 0.55, r), (x - 0.8, r * 0.92), (x - 0.25, r * 0.5), (x - 0.25, 0.01)], at: V(0, y, e.at.z), 18), .hull)
            for dx: Float in [1.4, 4.4] { for k: Float in [0.35, 0.95] {
                let a = atan2(-sin(k), (y < 0 ? -1 : 1) * cos(k)), hr = hull(x) - 0.3
                add(.rod(V(x - dx, y, e.at.z), V(x - dx, cos(a) * hr, sin(a) * hr), 0.3, flat: 0.5), .metal)
            } }
            let prop = Piece(motion: .propeller(i), pivot: e.at)
            for k in 0..<4 { prop.add(Mesh.box(0.16, 0.5, 2.9).turned(0.5, V(0, 0, 1)).moved(V(0, 0, 1.5)).turned(Float(k) * .pi / 2, V(1, 0, 0)).moved(e.at), .paint, at: Airship.uv(.dark)) }
            prop.add(Mesh.lathe([(-0.4, 0.3), (0.1, 0.28), (0.45, 0.02)], at: e.at, 10), .paint, at: Airship.uv(.metal))
            parts += prop.parts + PlaneBuilder.disc(i, e.at, 3).parts
            exhausts.append(V(x - l * 0.6, y, e.at.z - r))
        }
        for t in spec.turrets {
            let d = normalize(t.dir), p = t.at, up = Quat(from: V(1, 0, 0), to: d)
            add(Mesh.drum(1.9, 1.7, 0.8, 16).map { up.act($0) }.moved(p - d * 0.9), .dark)
            glassy.add(.ball(V(1.4, 1.4, 1.4), at: p, 16, 9), .glass, at: .zero)
            add(.ball(V(0.4, 0.4, 0.4), at: p, 8, 6), .leather)
            var side = cross(V(1, 0, 0), d)
            side = length(side) > 1e-3 ? normalize(side) : V(0, 1, 0)
            for k: Float in [0.3, -0.3] { add(.rod(p + side * k, p + side * k + d * 3.2, 0.13), .metal) }
        }

        // From far away: the hull, the fins, the car and the engines.
        let far = Piece()
        addSkin(far, skin([-half, -half * 0.93, -half * 0.75, -half * 0.45, 0, half * 0.5, half * 0.8, half * 0.94, half], 12))
        for k in 0..<4 { far.add(Mesh.extrude([[-52, 1], [-71, 20], [-83, 20], [-86, 1]], 1.6).moved(V(0, 0, -0.8)).turned(Float(k) * .pi / 2, V(1, 0, 0)), .paint, at: Airship.uv(.hull)) }
        far.add(.box(l, w * 2, w * 2, at: V(m, 0, z)), .paint, at: Airship.uv(.hull))
        for e in shape.engines { far.add(.lathe([(e.at.x - e.length, 0.2), (e.at.x - e.length * 0.5, e.radius), (e.at.x, 0.3)], at: V(0, e.at.y, e.at.z), 6), .paint, at: Airship.uv(.hull)) }
        return Model(parts: body.parts + parts + glassy.parts, far: far.parts, livery: Airship.fabric(Airship.color(spec.id, paint), width: width), eye: V(52, 0, -16), exhausts: exhausts)
    }
}
