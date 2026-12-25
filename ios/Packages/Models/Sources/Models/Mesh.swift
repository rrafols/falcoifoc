// Geometry: simple solids and surfaces with outward, counter-clockwise triangles (combat/src/planes/geometry.ts, and
// the parts of three.js that the web game uses).
import Core
import Foundation
import simd

let tau = Float.pi * 2
func V(_ x: Float, _ y: Float, _ z: Float) -> Vec3 { Vec3(x, y, z) }

struct Mesh {
    typealias Triangle = SIMD3<Int32>
    var points: [Vec3] = []
    var triangles: [Triangle] = []
    /// One per point; nil = from the triangles, sharp where they meet at more than `crease`.
    var normals: [Vec3]?
    /// Radians.
    var crease: Float = 0.75

    init(_ points: [Vec3] = [], _ triangles: [Triangle] = []) { self.points = points; self.triangles = triangles }

    mutating func tri(_ a: Int, _ b: Int, _ c: Int) { triangles.append(Triangle(Int32(a), Int32(b), Int32(c))) }
    func normal(_ t: Triangle) -> Vec3 {
        let a = points[Int(t[0])]
        return cross(points[Int(t[1])] - a, points[Int(t[2])] - a)
    }

    func map(_ f: (Vec3) -> Vec3) -> Mesh {
        var m = self
        m.points = points.map(f)
        m.normals = nil
        return m
    }
    func moved(_ d: Vec3) -> Mesh { var m = self; for i in m.points.indices { m.points[i] += d }; return m }
    func scaled(_ k: Vec3) -> Mesh {
        var m = map { $0 * k }
        if k.x * k.y * k.z < 0 { m.flip() }
        return m
    }
    func turned(_ angle: Float, _ axis: Vec3) -> Mesh { let q = Quat(angle: angle, axis: axis); return map { q.act($0) } }
    mutating func flip() {
        for i in triangles.indices { triangles[i] = Triangle(triangles[i][0], triangles[i][2], triangles[i][1]) }
        normals = normals?.map { -$0 }
    }
    var flipped: Mesh { var m = self; m.flip(); return m }
    /// Seen from both sides.
    var twoSided: Mesh {
        var m = self, back = flipped
        let n = Int32(points.count)
        for i in back.triangles.indices { back.triangles[i] &+= Triangle(n, n, n) }
        m.points += back.points; m.triangles += back.triangles
        if let a = m.normals, let b = back.normals { m.normals = a + b }
        return m
    }
    static func + (a: Mesh, b: Mesh) -> Mesh {
        var m = a
        let n = Int32(a.points.count)
        m.points += b.points
        m.triangles += b.triangles.map { $0 &+ Triangle(n, n, n) }
        m.normals = nil
        return m
    }
    /// Volume inside, if closed; negative = inside out.
    var volume: Float {
        let o = points.first ?? .zero
        return triangles.reduce(0) { $0 + dot(points[Int($1[0])] - o, cross(points[Int($1[1])] - o, points[Int($1[2])] - o)) } / 6
    }

    /// Calls `body` with each triangle's corners and their normals.
    func forEach(_ body: (_ p: (Vec3, Vec3, Vec3), _ n: (Vec3, Vec3, Vec3)) -> Void) {
        let area = triangles.map(normal)
        func at(_ t: Triangle) -> (Vec3, Vec3, Vec3) { (points[Int(t[0])], points[Int(t[1])], points[Int(t[2])]) }
        if let normals {
            for (i, t) in triangles.enumerated() where length(area[i]) > 1e-9 { body(at(t), (normals[Int(t[0])], normals[Int(t[1])], normals[Int(t[2])])) }
            return
        }
        // Triangles round each point.
        var start = [Int32](repeating: 0, count: points.count + 1)
        for t in triangles { for k in 0..<3 { start[Int(t[k]) + 1] += 1 } }
        for i in 1..<max(start.count, 1) { start[i] += start[i - 1] }
        var next = start, faces = [Int32](repeating: 0, count: triangles.count * 3)
        for (i, t) in triangles.enumerated() { for k in 0..<3 { faces[Int(next[Int(t[k])])] = Int32(i); next[Int(t[k])] += 1 } }
        let unit = area.map { let l = length($0); return l > 1e-12 ? $0 / l : .zero }, limit = cos(crease)
        for (i, t) in triangles.enumerated() where length(area[i]) > 1e-9 {
            func corner(_ k: Int) -> Vec3 {
                var sum = Vec3.zero
                for j in start[Int(t[k])]..<start[Int(t[k]) + 1] {
                    let f = Int(faces[Int(j)])
                    if dot(unit[f], unit[i]) > limit { sum += area[f] }
                }
                let l = length(sum)
                return l > 1e-12 ? sum / l : unit[i]
            }
            body(at(t), (corner(0), corner(1), corner(2)))
        }
    }
}

// MARK: Solids

extension Mesh {
    /// l, w, h along x, y, z, round a centre.
    static func box(_ l: Float, _ w: Float, _ h: Float, at c: Vec3 = .zero) -> Mesh {
        var m = Mesh()
        for i in 0..<8 { m.points.append(c + V(i & 1 == 0 ? -l : l, i & 2 == 0 ? -w : w, i & 4 == 0 ? -h : h) / 2) }
        for (a, b, c, d) in [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)] { m.tri(a, b, c); m.tri(a, c, d) }
        return m
    }

    /// Surface of revolution round the X axis: [x, radius] in the order that has the outside on the outside, rear to front.
    static func lathe(_ profile: [(Float, Float)], at c: Vec3 = .zero, _ n: Int) -> Mesh {
        var m = Mesh()
        for (x, r) in profile { for j in 0..<n { let a = Float(j) / Float(n) * tau; m.points.append(c + V(x, cos(a) * r, sin(a) * r)) } }
        for i in 0..<profile.count - 1 {
            for j in 0..<n {
                let a = i * n + j, b = i * n + (j + 1) % n
                m.tri(a, b, a + n); m.tri(b, b + n, a + n)
            }
        }
        return m
    }

    /// A cone or cylinder along X, from x = 0 to l, closed.
    static func drum(_ r0: Float, _ r1: Float, _ l: Float, _ n: Int) -> Mesh { lathe([(0, 0), (0, r0), (l, r1), (l, 0)], n) }

    /// A rod from a to b; `flat` < 1 makes it streamlined, thin across the airflow.
    static func rod(_ a: Vec3, _ b: Vec3, _ width: Float, flat: Float = 1, _ n: Int = 5) -> Mesh {
        let l = distance(a, b)
        guard l > 1e-5 else { return Mesh() }
        let d = (b - a) / l
        var x = V(1, 0, 0) - d * d.x
        if length(x) < 1e-3 { x = V(0, 0, 1) }
        x = normalize(x)
        let z = cross(x, d), r = width / 2
        var m = Mesh()
        for e in [a, b] { for j in 0..<n { let k = (Float(j) + 0.5) / Float(n) * tau; m.points.append(e + x * cos(k) * r + z * sin(k) * r * flat) } }
        for j in 0..<n {
            let q = (j + 1) % n
            m.tri(j, n + j, q); m.tri(q, n + j, n + q)
        }
        for j in 1..<n - 1 { m.tri(0, j, j + 1); m.tri(n, n + j + 1, n + j) }
        if m.volume < 0 { m.flip() }
        return m
    }

    /// Scaled as one likes: `r` are the half-axes.
    static func ball(_ r: Vec3, at c: Vec3 = .zero, _ n: Int, _ rows: Int) -> Mesh {
        var m = Mesh([V(0, 0, 1)])
        for i in 1..<rows { let t = Float(i) / Float(rows) * .pi; for j in 0..<n { let a = Float(j) / Float(n) * tau; m.points.append(V(sin(t) * cos(a), sin(t) * sin(a), cos(t))) } }
        m.points.append(V(0, 0, -1))
        let last = m.points.count - 1
        for j in 0..<n {
            let q = (j + 1) % n
            m.tri(0, 1 + j, 1 + q)
            for i in 0..<rows - 2 { let a = 1 + i * n; m.tri(a + j, a + n + j, a + q); m.tri(a + q, a + n + j, a + n + q) }
            m.tri(last, last - n + q, last - n + j)
        }
        m.normals = m.points.map { normalize($0 / r) }
        m.points = m.points.map { c + $0 * r }
        return m
    }

    /// In the XY plane, round Z.
    static func torus(_ radius: Float, _ tube: Float, _ around: Int, _ section: Int) -> Mesh {
        var m = Mesh()
        m.crease = 2
        for i in 0..<around { for j in 0..<section {
            let a = Float(i) / Float(around) * tau, b = Float(j) / Float(section) * tau, r = radius + tube * cos(b)
            m.points.append(V(cos(a) * r, sin(a) * r, tube * sin(b)))
        } }
        for i in 0..<around { for j in 0..<section {
            let a = i * section + j, b = i * section + (j + 1) % section, c = (i + 1) % around * section + j, d = (i + 1) % around * section + (j + 1) % section
            m.tri(a, c, b); m.tri(b, c, d)
        } }
        return m
    }

    /// Along X, round ends, `l` long without them.
    static func capsule(_ r: Float, _ l: Float, _ n: Int, _ rows: Int = 4) -> Mesh {
        var p: [(Float, Float)] = []
        for i in 0...rows { let a = Float(i) / Float(rows) * .pi / 2; p.append((-l / 2 - cos(a) * r, sin(a) * r)) }
        for i in 0...rows { let a = Float(i) / Float(rows) * .pi / 2; p.append((l / 2 + sin(a) * r, cos(a) * r)) }
        return lathe(p, n)
    }

    /// Flat, facing +X, in one piece.
    static func disc(_ r: Float, _ n: Int) -> Mesh {
        var m = Mesh((0..<n).map { let a = Float($0) / Float(n) * tau; return V(0, cos(a) * r, sin(a) * r) })
        for j in 1..<n - 1 { m.tri(0, j, j + 1) }
        return m
    }

    /// An outline in the XY plane, raised from z = 0 to `depth`; `bevel` widens the middle and rounds both edges.
    static func extrude(_ outline: [Vec2], _ depth: Float, bevel: Float = 0) -> Mesh {
        var o = outline
        if o.indices.reduce(Float(0), { let a = o[$1], b = o[($1 + 1) % o.count]; return $0 + a.x * b.y - b.x * a.y }) < 0 { o.reverse() }
        let n = o.count
        let wide = o.indices.map { i -> Vec2 in
            let a = normalize(o[i] - o[(i + n - 1) % n]), b = normalize(o[(i + 1) % n] - o[i]), m = normalize(Vec2(a.y + b.y, -a.x - b.x))
            return o[i] + m * bevel
        }
        var layers: [([Vec2], Float)] = [(o, -bevel), (o, depth + bevel)]
        if bevel > 0 { layers.insert(contentsOf: [(wide, Float(0)), (wide, depth)], at: 1) }
        var m = Mesh()
        for (ring, z) in layers { m.points += ring.map { V($0.x, $0.y, z) } }
        for i in 0..<layers.count - 1 { for j in 0..<n {
            let a = i * n + j, b = i * n + (j + 1) % n
            m.tri(a, b, a + n); m.tri(b, b + n, a + n)
        } }
        let top = (layers.count - 1) * n
        for t in ears(o) { m.tri(t[0], t[2], t[1]); m.tri(top + t[0], top + t[1], top + t[2]) }
        return m
    }

    /// Triangles of a simple counter-clockwise polygon.
    static func ears(_ p: [Vec2]) -> [[Int]] {
        var left = Array(p.indices), out: [[Int]] = []
        func area(_ a: Vec2, _ b: Vec2, _ c: Vec2) -> Float { (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) }
        while left.count > 3 {
            let n = left.count
            var best = -1
            for i in 0..<n {
                let a = p[left[(i + n - 1) % n]], b = p[left[i]], c = p[left[(i + 1) % n]]
                guard area(a, b, c) > 1e-7 else { continue }
                let clear = left.indices.allSatisfy { k in
                    if k == i || k == (i + 1) % n || k == (i + n - 1) % n { return true }
                    let q = p[left[k]]
                    return area(a, b, q) < 0 || area(b, c, q) < 0 || area(c, a, q) < 0
                }
                if clear { best = i; break }
            }
            if best < 0 { best = 0 }
            out.append([left[(best + n - 1) % n], left[best], left[(best + 1) % n]])
            left.remove(at: best)
        }
        out.append(left)
        return out
    }
}

// MARK: Lofted bodies and airfoils

/// A closed surface through rings of points, and its two ends apart (they may be another colour).
struct Loft {
    var side: Mesh, start: Mesh, end: Mesh
    init(_ rings: [[Vec3]]) {
        let m = rings[0].count, n = rings.count
        var all = Mesh(rings.flatMap { $0 })
        for i in 0..<n - 1 { for j in 0..<m {
            let a = i * m + j, d = i * m + (j + 1) % m
            all.tri(a, a + m, d + m); all.tri(a, d + m, d)
        } }
        let sides = all.triangles.count
        for i in [0, n - 1] {
            let c = all.points.count
            all.points.append(rings[i].reduce(.zero, +) / Float(m))
            for j in 0..<m { let a = i * m + j, b = i * m + (j + 1) % m; if i == 0 { all.tri(c, a, b) } else { all.tri(c, b, a) } }
        }
        if all.volume < 0 { all.flip() }
        let t = all.triangles
        side = Mesh(all.points, Array(t[..<sides])); start = Mesh(all.points, Array(t[sides..<sides + m])); end = Mesh(all.points, Array(t[(sides + m)...]))
    }
    var closed: Mesh { Mesh(side.points, side.triangles + start.triangles + end.triangles) }
}

/// NACA 4-digit airfoil between chord stations a and b (0 = leading edge), as a closed loop of [u, z / chord].
func airfoil(_ camber: Float, _ camberAt: Float, _ thick: Float, _ a: Float, _ b: Float, _ n: Int) -> [Vec2] {
    func yt(_ x: Float) -> Float { let r = 0.2969 * x.squareRoot() - 0.126 * x, q = -0.3516 * x * x + 0.2843 * x * x * x; return 5 * thick * (r + q - 0.1036 * x * x * x * x) }
    func yc(_ x: Float) -> Float {
        if camber == 0 { return 0 }
        return x < camberAt ? camber / (camberAt * camberAt) * (2 * camberAt * x - x * x) : camber / ((1 - camberAt) * (1 - camberAt)) * (1 - 2 * camberAt + 2 * camberAt * x - x * x)
    }
    // Points crowd at the leading edge.
    let us = (0..<n).map { i -> Float in let k = Float(i) / Float(n - 1); return a + (b - a) * (a == 0 ? 1 - cos(k * .pi / 2) : k) }
    let upper = us.reversed().map { Vec2($0, yc($0) + yt($0)) }
    var lower = us.dropFirst(a == 0 ? 1 : 0).map { Vec2($0, yc($0) - yt($0)) }
    if b == 1 { lower.removeLast() } // the two surfaces meet at the trailing edge
    return upper + lower
}

/// Vertices closer than `cell` become one, and the triangles that vanish with it go: for objects far away.
func simplified(_ part: ModelPart, cell: Float) -> ModelPart? {
    struct Key: Hashable { var p: SIMD3<Int32>, face: Int32, uv: SIMD2<Int32> }
    var cells: [Key: Int] = [:], sum: [ModelVertex] = [], count: [Float] = []
    let to = part.vertices.map { v -> Int in
        let n = V(v.nx, v.ny, v.nz), a = abs(n), p = V(v.px, v.py, v.pz) / cell
        let face: Int32 = a.z >= a.x && a.z >= a.y ? (n.z > 0 ? 0 : 1) : a.y >= a.x ? (n.y > 0 ? 2 : 3) : n.x > 0 ? 4 : 5
        let key = Key(p: SIMD3(Int32(p.x.rounded()), Int32(p.y.rounded()), Int32(p.z.rounded())), face: face, uv: SIMD2(Int32(v.u * 64), Int32(v.v * 64)))
        let k = cells[key] ?? { cells[key] = sum.count; sum.append(ModelVertex(position: .zero, normal: .zero, uv: [v.u, v.v])); count.append(0); return sum.count - 1 }()
        sum[k].px += v.px; sum[k].py += v.py; sum[k].pz += v.pz; sum[k].nx += v.nx; sum[k].ny += v.ny; sum[k].nz += v.nz
        count[k] += 1
        return k
    }
    for i in sum.indices {
        let n = V(sum[i].nx, sum[i].ny, sum[i].nz), l = max(length(n), 1e-6)
        sum[i] = ModelVertex(position: V(sum[i].px, sum[i].py, sum[i].pz) / count[i], normal: length(n) > 1e-6 ? n / l : V(0, 0, 1), uv: [sum[i].u, sum[i].v])
    }
    var out = part
    out.vertices = sum; out.indices = []
    for i in stride(from: 0, to: part.indices.count, by: 3) {
        let a = to[Int(part.indices[i])], b = to[Int(part.indices[i + 1])], c = to[Int(part.indices[i + 2])]
        if a == b || b == c || a == c { continue }
        func p(_ k: Int) -> Vec3 { V(sum[k].px, sum[k].py, sum[k].pz) }
        func n(_ k: Int) -> Vec3 { V(sum[k].nx, sum[k].ny, sum[k].nz) }
        let g = cross(p(b) - p(a), p(c) - p(a))
        if length(g) > 1e-7, dot(g, n(a) + n(b) + n(c)) > 0 { out.indices += [UInt32(a), UInt32(b), UInt32(c)] }
    }
    return out.indices.isEmpty ? nil : out
}
