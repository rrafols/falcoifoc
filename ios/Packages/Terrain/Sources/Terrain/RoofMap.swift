// Heights of the roofs, one every four metres, so that aircraft and bullets can ask for them at no cost.
import Core
import Foundation
import os
import simd

final class RoofMap: @unchecked Sendable {
    static let cell: Float = 4, count = 2048
    private static let half = Float(count) * cell / 2
    private let heights: UnsafeMutablePointer<Float16>
    /// Level of the tile that each height comes from (log2 of its error + 8); 255 = none yet.
    private let levels: UnsafeMutablePointer<UInt8>
    private let writing = OSAllocatedUnfairLock()

    // ---- Buildings that have come down ----

    /// Written on the main thread, read by all: at worst a moment late.
    nonisolated(unsafe) private var any = false
    private let ruins = OSAllocatedUnfairLock(initialState: [Ruin]())
    func set(_ all: [Ruin]) { ruins.withLock { $0 = all }; any = !all.isEmpty }
    /// The height of what is left at a point.
    private func cut(_ x: Float, _ y: Float) -> Float {
        ruins.withLock { all in
            var z = Float.infinity
            for h in all {
                let r = simd_distance(Vec2(x, y), h.at) / h.radius
                if r < 1 { let k = min(1, max(0, (r - 0.7) / 0.23)); z = min(z, h.now + (h.top + 3 - h.now) * k * k * (3 - 2 * k)) }
            }
            return z
        }
    }
    /// The highest roof near a point.
    func highest(_ p: Vec2, _ reach: Float) -> Float? {
        var top: Float?
        for i in stride(from: -reach, through: reach, by: Self.cell) { for j in stride(from: -reach, through: reach, by: Self.cell) where i * i + j * j <= reach * reach {
            if let z = height(p.x + i, p.y + j) { top = max(top ?? z, z) }
        } }
        return top
    }

    init() {
        let n = Self.count * Self.count
        heights = .allocate(capacity: n); heights.initialize(repeating: 0, count: n)
        levels = .allocate(capacity: n); levels.initialize(repeating: 255, count: n)
    }
    deinit { heights.deallocate(); levels.deallocate() }

    /// Read while others write: at worst a height that is a moment old.
    @inline(__always) private func index(_ x: Float, _ y: Float) -> Int? {
        let i = (x + Self.half) / Self.cell, j = (y + Self.half) / Self.cell
        guard i >= 0, j >= 0, i < Float(Self.count), j < Float(Self.count) else { return nil }
        return Int(j) * Self.count + Int(i)
    }
    func height(_ x: Float, _ y: Float) -> Float? {
        guard let i = index(x, y), levels[i] != 255 else { return nil }
        return min(Float(heights[i]), any ? cut(x, y) : .infinity)
    }
    func covers(_ x: Float, _ y: Float) -> Bool { index(x, y).map { levels[$0] != 255 } ?? false }

    /// Adds the highest points of a tile. Finer tiles replace coarser ones.
    func add(_ vertices: [CityVertex], _ indices: [UInt16], origin: Vec3, level: UInt8) {
        var lo = Vec2(repeating: .infinity), hi = -lo
        for v in vertices { let p = Vec2(v.px, v.py); lo = simd_min(lo, p); hi = simd_max(hi, p) }
        guard lo.x < hi.x else { return }
        func place(_ v: Float, _ o: Float) -> Int { min(Self.count, max(0, Int(((v + o + Self.half) / Self.cell).rounded(.down)))) }
        let x0 = place(lo.x, origin.x), y0 = place(lo.y, origin.y), w = place(hi.x, origin.x) + 1 - x0, h = place(hi.y, origin.y) + 1 - y0
        guard w > 0, h > 0 else { return }
        var top = [Float](repeating: -.infinity, count: w * h)
        // From the middle of the first cell, in cells.
        let from = Vec2((Float(x0) + 0.5) * Self.cell - Self.half - origin.x, (Float(y0) + 0.5) * Self.cell - Self.half - origin.y)
        for t in stride(from: 0, to: indices.count - 2, by: 3) {
            let A = vertices[Int(indices[t])], B = vertices[Int(indices[t + 1])], C = vertices[Int(indices[t + 2])]
            let a = (Vec2(A.px, A.py) - from) / Self.cell, b = (Vec2(B.px, B.py) - from) / Self.cell, c = (Vec2(C.px, C.py) - from) / Self.cell
            let area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
            guard abs(area) > 1e-6 else { continue } // a wall
            let i0 = max(0, Int(min(a.x, b.x, c.x).rounded(.up))), i1 = min(w - 1, Int(max(a.x, b.x, c.x).rounded(.down)))
            let j0 = max(0, Int(min(a.y, b.y, c.y).rounded(.up))), j1 = min(h - 1, Int(max(a.y, b.y, c.y).rounded(.down)))
            guard i0 <= i1, j0 <= j1 else { continue }
            for j in j0...j1 { for i in i0...i1 {
                let p = Vec2(Float(i), Float(j))
                let u = ((p.x - a.x) * (c.y - a.y) - (p.y - a.y) * (c.x - a.x)) / area, v = ((b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x)) / area
                guard u >= -0.001, v >= -0.001, u + v <= 1.001 else { continue }
                top[j * w + i] = max(top[j * w + i], A.pz + (B.pz - A.pz) * u + (C.pz - A.pz) * v)
            } }
        }
        let tops = top
        writing.withLock {
            for j in 0..<h where y0 + j < Self.count { for i in 0..<w where x0 + i < Self.count {
                let z = tops[j * w + i] + origin.z, k = (y0 + j) * Self.count + x0 + i
                // Patches of sea come with the model: those are left to the sea.
                guard z > 1.1, level <= levels[k] else { continue }
                heights[k] = Float16(level < levels[k] ? z : max(z, Float(heights[k])))
                levels[k] = level
            } }
        }
    }
}
