// Which aircraft something could be touching (combat/src/near.ts): a grid of squares on the ground, each with the
// aircraft whose surroundings reach into it. Filled again on every step.
import Core
import simd

/// How far from its centre an aircraft can be hit in this step, along each axis.
@inline(__always) func reach(of p: Plane) -> Float { max(p.spec.span * 0.6, p.spec.hull?.half ?? 0) + 16 }

final class Near {
    private let cell: Float, fixed: Float?
    private var cells: [Int: Int] = [:], lists: [[Plane]] = [], used = 0
    private static let none: [Plane] = []

    /// Size of the squares (m), and how far round an aircraft counts as near it; nil = as far as it can be hit.
    init(cell: Float = 80, reach: Float? = nil) { self.cell = cell; fixed = reach }

    private func key(_ x: Int, _ y: Int) -> Int { (x + 32768) &* 65536 &+ y + 32768 }
    private func square(_ v: Float) -> Int { Int((clamp(v, -1e6, 1e6) / cell).rounded(.down)) }

    func fill(_ flying: [Plane]) {
        cells.removeAll(keepingCapacity: true)
        for i in 0..<used { lists[i].removeAll(keepingCapacity: true) }
        used = 0
        for p in flying {
            let r = fixed ?? reach(of: p)
            for x in square(p.pos.x - r)...square(p.pos.x + r) { for y in square(p.pos.y - r)...square(p.pos.y + r) {
                let k = key(x, y)
                if let i = cells[k] { lists[i].append(p); continue }
                if used == lists.count { lists.append([]) }
                cells[k] = used
                lists[used].append(p)
                used += 1
            } }
        }
    }
    func at(_ pos: Vec3) -> [Plane] {
        guard let i = cells[key(square(pos.x), square(pos.y))] else { return Near.none }
        return lists[i]
    }
}
