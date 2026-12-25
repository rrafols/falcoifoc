// Collects meshes into the parts of a model: what moves together and looks alike is drawn together.
import Core
import simd

/// How a surface looks, apart from its colour.
enum Finish: Int, CaseIterable, Sendable { case paint, metal, glass, glow }

final class Piece {
    var motion = ModelPart.Motion.fixed, section: Section?
    var pivot = Vec3.zero, axis = Vec3(1, 0, 0), maxAngle: Float = 0
    /// Bare metal in a part of its own; small pieces do without, to save a draw call.
    var ownMetal = false
    /// Three vertices per triangle, until `parts`.
    private var soup: [[ModelVertex]] = Array(repeating: [], count: Finish.allCases.count)

    init(motion: ModelPart.Motion = .fixed, section: Section? = nil, pivot: Vec3 = .zero, axis: Vec3 = [1, 0, 0], maxAngle: Float = 0, ownMetal: Bool = false) {
        self.motion = motion; self.section = section; self.pivot = pivot; self.axis = axis; self.maxAngle = maxAngle; self.ownMetal = ownMetal
    }

    func add(_ m: Mesh, _ finish: Finish, uv: (_ p: (Vec3, Vec3, Vec3)) -> (Vec2, Vec2, Vec2)) {
        m.forEach { p, n in
            let t = uv(p)
            soup[finish.rawValue] += [ModelVertex(position: p.0, normal: n.0, uv: t.0), ModelVertex(position: p.1, normal: n.1, uv: t.1), ModelVertex(position: p.2, normal: n.2, uv: t.2)]
        }
    }
    func add(_ m: Mesh, _ finish: Finish, at uv: Vec2) { add(m, finish) { _ in (uv, uv, uv) } }

    /// Turns everything, e.g. to stand an aircraft on its wheels.
    func transform(_ q: Quat, _ d: Vec3) {
        for i in soup.indices { for j in soup[i].indices {
            let v = soup[i][j]
            soup[i][j] = ModelVertex(position: q.act(V(v.px, v.py, v.pz)) + d, normal: q.act(V(v.nx, v.ny, v.nz)), uv: [v.u, v.v])
        } }
    }
    /// How far it can lean back on its main wheels until something far enough behind them touches the ground.
    func lean(_ main: Vec3) -> Float {
        let rear = soup.joined().reduce(Float.infinity) { min($0, $1.px) }, from = main.x - (main.x - rear) * 0.5
        return soup.joined().reduce(Float.infinity) { $1.px < from ? min($0, atan2($1.pz - main.z, main.x - $1.px)) : $0 }
    }
    /// Takes over the triangles of another piece.
    func absorb(_ other: Piece) { for i in soup.indices { soup[i] += other.soup[i] } }

    var parts: [ModelPart] {
        Finish.allCases.compactMap { f in
            guard !soup[f.rawValue].isEmpty else { return nil }
            let (vertices, indices) = Piece.weld(soup[f.rawValue])
            guard !indices.isEmpty else { return nil }
            var p = ModelPart(motion: motion, section: section, vertices: vertices, indices: indices, textured: true)
            p.pivot = pivot; p.axis = axis; p.maxAngle = maxAngle
            switch f {
            case .paint: p.roughness = 0.5
            case .metal: p.roughness = 0.4; p.metallic = 0.7
            case .glass: p.textured = false; p.color = linear(0x9fb8c6); p.roughness = 0.05; p.metallic = 0.1; p.opacity = 0.26
                if case .propellerDisc = motion { p.color = linear(0x20201c); p.roughness = 1; p.metallic = 0; p.opacity = 0.13 }
            // Brighter than white: the renderer should show it as light, not as a lit surface.
            case .glow: p.textured = false; p.color = [3.2, 1.3, 0.35]; p.roughness = 1
            }
            return p
        }
    }

    /// Equal vertices become one, and triangles without area disappear.
    static func weld(_ soup: [ModelVertex]) -> ([ModelVertex], [UInt32]) {
        struct Key: Hashable { var a: SIMD4<Int32>, b: SIMD4<Int32> }
        var known: [Key: UInt32] = [:], out: [ModelVertex] = [], indices: [UInt32] = []
        known.reserveCapacity(soup.count / 3); indices.reserveCapacity(soup.count)
        for i in stride(from: 0, to: soup.count, by: 3) {
            var t = SIMD3<UInt32>()
            for k in 0..<3 {
                let v = soup[i + k]
                let a = (SIMD4(v.px, v.py, v.pz, v.u * 2) * 5000).rounded(.toNearestOrEven), b = (SIMD4(v.nx, v.ny, v.nz, v.v * 20) * 500).rounded(.toNearestOrEven)
                let key = Key(a: SIMD4<Int32>(a), b: SIMD4<Int32>(b))
                if let at = known[key] { t[k] = at } else { t[k] = UInt32(out.count); known[key] = t[k]; out.append(v) }
            }
            if t[0] == t[1] || t[1] == t[2] || t[0] == t[2] { continue }
            func p(_ k: Int) -> Vec3 { let v = out[Int(t[k])]; return V(v.px, v.py, v.pz) }
            if length(cross(p(1) - p(0), p(2) - p(0))) < 1e-8 { continue }
            indices += [t[0], t[1], t[2]]
        }
        return (out, indices)
    }
}
