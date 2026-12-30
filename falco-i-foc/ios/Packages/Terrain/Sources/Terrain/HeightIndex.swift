// Height of the ground from any thread: a small quadtree in plain memory over the vertices already loaded.
import Core
import Foundation
import os

final class HeightIndex: @unchecked Sendable {
    private struct Node {
        /// First of four slots, or -1.
        var children: Int32 = -1
        var segments: Int32 = 0
        /// The heights inside the tile's vertices: a float, then seven of something else.
        var heights: UnsafePointer<Float>?
    }
    private static let stride = MemoryLayout<TerrainVertex>.stride / 4

    private let lock = UnsafeMutablePointer<os_unfair_lock>.allocate(capacity: 1)
    private var nodes: UnsafeMutablePointer<Node>
    private var capacity = 4096, used: Int
    private var free: [Int32] = []

    private let rootZoom: Int, x0: Int, y0: Int, nx: Int, ny: Int

    // From metres to the Mercator world (0..1), exact at the corners of 1 km squares and in between them bent by less
    // than 2 cm. Fifty times faster than the formulas.
    private static let cell = 1000.0, half = 66
    private let map: UnsafeMutablePointer<SIMD2<Double>>
    private let geo: Geo

    init(geo: Geo, rootZoom: Int, x: ClosedRange<Int>, y: ClosedRange<Int>) {
        self.geo = geo
        self.rootZoom = rootZoom
        x0 = x.lowerBound; y0 = y.lowerBound; nx = x.count; ny = y.count
        used = nx * ny
        lock.initialize(to: os_unfair_lock())
        nodes = .allocate(capacity: capacity)
        nodes.initialize(repeating: Node(), count: capacity)
        let n = 2 * Self.half + 1
        map = .allocate(capacity: n * n)
        for j in 0..<n { for i in 0..<n { (map + j * n + i).initialize(to: Self.world(geo, Double(i - Self.half) * Self.cell, Double(j - Self.half) * Self.cell)) } }
    }
    deinit { lock.deallocate(); nodes.deallocate(); map.deallocate() }

    private static func world(_ geo: Geo, _ x: Double, _ y: Double) -> SIMD2<Double> {
        let p = geo.latLon(x, y)
        return [Geo.tileX(p.y, 0), Geo.tileY(p.x, 0)]
    }
    func mercator(_ x: Float, _ y: Float) -> SIMD2<Double> {
        let u = Double(x) / Self.cell + Double(Self.half), v = Double(y) / Self.cell + Double(Self.half), n = 2 * Self.half + 1
        guard u >= 0, v >= 0, u < Double(n - 1), v < Double(n - 1) else { return Self.world(geo, Double(x), Double(y)) }
        let i = Int(u), j = Int(v), a = u - Double(i), b = v - Double(j), p = map + j * n + i
        return (p[0] * (1 - a) + p[1] * a) * (1 - b) + (p[n] * (1 - a) + p[n + 1] * a) * b
    }

    // MARK: kept up to date by the terrain, on the main thread

    func root(_ x: Int, _ y: Int) -> Int32 { Int32((y - y0) * nx + x - x0) }

    /// Four slots for the children of a tile, in the order of `TileID.children`.
    func split(_ slot: Int32) -> Int32 {
        os_unfair_lock_lock(lock)
        defer { os_unfair_lock_unlock(lock) }
        let first: Int32
        if let f = free.popLast() { first = f } else {
            if used + 4 > capacity {
                let more = UnsafeMutablePointer<Node>.allocate(capacity: capacity * 2)
                more.initialize(repeating: Node(), count: capacity * 2)
                more.update(from: nodes, count: used)
                nodes.deallocate()
                nodes = more
                capacity *= 2
            }
            first = Int32(used)
            used += 4
        }
        for i in 0..<4 { nodes[Int(first) + i] = Node() }
        nodes[Int(slot)].children = first
        return first
    }
    func merge(_ slot: Int32) {
        os_unfair_lock_lock(lock)
        defer { os_unfair_lock_unlock(lock) }
        guard nodes[Int(slot)].children >= 0 else { return }
        free.append(nodes[Int(slot)].children)
        nodes[Int(slot)].children = -1
    }
    /// `vertices` must stay alive until this is called again for the slot.
    func set(_ slot: Int32, _ vertices: UnsafeRawPointer?, segments: Int) {
        os_unfair_lock_lock(lock)
        nodes[Int(slot)].heights = vertices.map { $0.assumingMemoryBound(to: Float.self) + 2 }
        nodes[Int(slot)].segments = Int32(segments)
        os_unfair_lock_unlock(lock)
    }

    // MARK: asked from anywhere

    /// Height, and zoom level it came from.
    func lookup(_ x: Float, _ y: Float) -> (height: Float, zoom: Int)? {
        guard x.isFinite, y.isFinite else { return nil }
        let w = mercator(x, y), s = Double(1 << rootZoom)
        let rx = w.x * s, ry = w.y * s
        let i = Int(rx.rounded(.down)) - x0, j = Int(ry.rounded(.down)) - y0
        guard i >= 0, j >= 0, i < nx, j < ny else { return nil }
        var u = rx - Double(i + x0), v = ry - Double(j + y0), slot = j * nx + i, zoom = rootZoom
        var best: UnsafePointer<Float>?, segments = 0, bu = 0.0, bv = 0.0, bz = 0
        os_unfair_lock_lock(lock)
        defer { os_unfair_lock_unlock(lock) }
        while true {
            let n = nodes[slot]
            if let h = n.heights { best = h; segments = Int(n.segments); bu = u; bv = v; bz = zoom }
            guard n.children >= 0 else { break }
            u *= 2; v *= 2; zoom += 1
            let qx = u >= 1 ? 1 : 0, qy = v >= 1 ? 1 : 0
            u -= Double(qx); v -= Double(qy)
            slot = Int(n.children) + qy * 2 + qx
        }
        guard let best else { return nil }
        let fx = Float(bu) * Float(segments), fy = Float(bv) * Float(segments)
        let a = min(Int(fx), segments - 1), b = min(Int(fy), segments - 1), tx = fx - Float(a), ty = fy - Float(b)
        let k = (b * (segments + 1) + a) * Self.stride, r = (segments + 1) * Self.stride
        let top = best[k] * (1 - tx) + best[k + Self.stride] * tx, bottom = best[k + r] * (1 - tx) + best[k + r + Self.stride] * tx
        return (top * (1 - ty) + bottom * ty, bz)
    }
}
