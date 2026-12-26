// Where a line meets the painted skin of an aircraft (combat/src/planes/skin.ts). Each part has a tree of boxes, made with
// the model in the background. Everything in the body frame, with the controls centred.
import Core
import simd

final class Skin: Sendable {
    struct Meeting { var part: Int, at: Vec3, distance: Float, normal: Vec3 }
    /// One painted part. `index`: its place in the model's table.
    struct Sheet: Sendable {
        var index: Int, section: Section?, hinged: Bool
        fileprivate var nodes: [Node], corners: [Vec3]
    }
    /// A box, and its triangles, or (count 0) its second child; the first one comes next.
    fileprivate struct Node { var lo: Vec3, hi: Vec3, first: Int32, count: Int32 }
    let sheets: [Sheet]

    /// `parts`: in the order of the model's table.
    init(_ parts: [ModelPart]) {
        sheets = parts.enumerated().compactMap { i, p in
            guard p.textured, p.opacity >= 0.99 else { return nil }
            switch p.motion { case .propeller, .propellerDisc, .cell: return nil; default: break }
            var hinged = true
            if case .fixed = p.motion { hinged = false }
            return Self.sheet(i, p, hinged)
        }
    }

    private static func sheet(_ index: Int, _ p: ModelPart, _ hinged: Bool) -> Sheet {
        let n = p.indices.count / 3
        let points = p.vertices.map { Vec3($0.px, $0.py, $0.pz) }
        var raw: [(Vec3, Vec3, Vec3)] = []
        raw.reserveCapacity(n)
        for t in 0..<n {
            let (a, b, c) = (Int(p.indices[t * 3]), Int(p.indices[t * 3 + 1]), Int(p.indices[t * 3 + 2]))
            if a < points.count, b < points.count, c < points.count { raw.append((points[a], points[b], points[c])) }
        }
        let mid = raw.map { $0.0 + $0.1 + $0.2 }
        var order = Array(raw.indices), nodes: [Node] = []
        func build(_ from: Int, _ to: Int) {
            var lo = Vec3(repeating: .infinity), hi = -lo, low = lo, high = hi
            for i in order[from..<to] {
                let t = raw[i]
                lo = min(lo, min(t.0, min(t.1, t.2))); hi = max(hi, max(t.0, max(t.1, t.2)))
                low = min(low, mid[i]); high = max(high, mid[i])
            }
            let me = nodes.count, size = high - low, axis = size.x >= size.y && size.x >= size.z ? 0 : size.y >= size.z ? 1 : 2
            // Rounding must not lose a triangle lying on an edge.
            nodes.append(Node(lo: lo - 1e-4, hi: hi + 1e-4, first: Int32(from), count: Int32(to - from)))
            if to - from <= 8 || !(size[axis] > 0) { return }
            order[from..<to].sort { mid[$0][axis] < mid[$1][axis] }
            let half = (from + to) / 2
            build(from, half)
            nodes[me].first = Int32(nodes.count)
            nodes[me].count = 0
            build(half, to)
        }
        if !raw.isEmpty { build(0, raw.count) }
        return Sheet(index: index, section: p.section, hinged: hinged, nodes: nodes, corners: order.flatMap { [raw[$0].0, raw[$0].1, raw[$0].2] })
    }

    /// `part` is a place in `sheets`. From either side.
    func meet(_ part: Int, _ from: Vec3, _ way: Vec3, _ far: Float) -> Meeting? {
        let s = sheets[part]
        guard !s.nodes.isEmpty else { return nil }
        let one = 1 / way
        var best = far, found = -1, stack: [Int] = [0]
        while let i = stack.popLast() {
            let n = s.nodes[i], u = (n.lo - from) * one, v = (n.hi - from) * one, near = min(u, v), end = max(u, v)
            // `max` and `min` leave out what isn't a number: a line inside the plane of a side.
            if max(0, near.max()) > min(best, end.min()) { continue }
            if n.count == 0 { stack.append(Int(n.first)); stack.append(i + 1); continue }
            for t in Int(n.first)..<Int(n.first + n.count) {
                let a = s.corners[t * 3], e1 = s.corners[t * 3 + 1] - a, e2 = s.corners[t * 3 + 2] - a, p = cross(way, e2), d = dot(e1, p)
                if abs(d) < 1e-12 { continue }
                let w = from - a, x = dot(w, p) / d
                if x < 0 || x > 1 { continue }
                let q = cross(w, e1), y = dot(way, q) / d
                if y < 0 || x + y > 1 { continue }
                let z = dot(e2, q) / d
                if z >= 0, z < best { best = z; found = t }
            }
        }
        guard found >= 0 else { return nil }
        let a = s.corners[found * 3], normal = cross(s.corners[found * 3 + 1] - a, s.corners[found * 3 + 2] - a), l = length(normal)
        return Meeting(part: part, at: from + way * best, distance: best, normal: l > 0 ? normal / l : -way)
    }
    /// The first of all the parts that are still there.
    func meet(_ from: Vec3, _ way: Vec3, _ far: Float, missing: Set<Section>) -> Meeting? {
        var best: Meeting?
        for (i, s) in sheets.enumerated() {
            if let part = s.section {
                if missing.contains(part) || (part == .tipL && missing.contains(.wingL)) || (part == .tipR && missing.contains(.wingR)) { continue }
            }
            if let m = meet(i, from, way, best?.distance ?? far) { best = m }
        }
        return best
    }
}
