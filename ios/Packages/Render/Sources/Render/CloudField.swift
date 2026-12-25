// Where the clouds are, for the renderer and for whoever needs to know what they hide: combat/src/clouds.ts.
import Core
import Foundation
import simd

/// The map is the same for everyone; what changes is how much of it is cloud, how high, and how far the wind has taken it.
public struct CloudField: Sendable {
    static let period: Float = 12_000, size = 128, thick: Float = 900
    static let low: Float = 260, round: Float = 110, soft: Float = 0.3

    /// Where the layer begins, m above the sea.
    public var base: Float = 1900
    /// 0..1, how cloudy.
    public var cover: Float = 0
    /// How far the wind has taken them, m.
    public var drift = Vec2.zero

    public init(base: Float = 1900, cover: Float = 0, drift: Vec2 = .zero) { self.base = base; self.cover = cover; self.drift = drift }

    /// Two bytes for each point: the more, the less cloudy it has to be for a cloud here; and how tall.
    static let map: [UInt8] = {
        var seed = 11
        func rnd() -> Double { seed = seed * 16807 % 2_147_483_647; return Double(seed) / 2_147_483_647 }
        struct Heap { var x, y, r, k, tall: Double }
        let n = Double(size)
        let heaps = (0..<150).map { _ in
            let x = rnd() * n, y = rnd() * n, a = rnd()
            return Heap(x: x, y: y, r: 3.5 + 8 * a * a, k: 0.5 + 0.5 * rnd(), tall: rnd())
        }
        func wrap(_ d: Double) -> Double { d - n * (d / n).rounded() }
        var out = [UInt8](repeating: 0, count: size * size * 2)
        for y in 0..<size {
            for x in 0..<size {
                var most = 0.0, tall = 0.0, sum = 1e-6
                for h in heaps {
                    let dx = wrap(Double(x) - h.x), dy = wrap(Double(y) - h.y), d2 = (dx * dx + dy * dy) / (h.r * h.r)
                    if d2 > 4 { continue }
                    let v = h.k * exp(-d2 * 0.9)
                    most = 1 - (1 - most) * (1 - v * 0.8)
                    tall += v * h.tall
                    sum += v
                }
                out[(y * size + x) * 2] = UInt8(min(255, most * 255))
                out[(y * size + x) * 2 + 1] = UInt8(min(255, tall / sum * 255))
            }
        }
        return out
    }()

    private func over(_ x: Float, _ y: Float) -> (amount: Float, tall: Float) {
        let n = Self.size, s = Float(n)
        func at(_ v: Float) -> Float { let q = v / Self.period * s - 0.5; return q - s * floorf(q / s) }
        let fx = at(x - drift.x), fy = at(y - drift.y), i = Int(fx) % n, j = Int(fy) % n, kx = fx - floorf(fx), ky = fy - floorf(fy)
        return Self.map.withUnsafeBufferPointer { m in
            func read(_ c: Int) -> Float {
                func v(_ a: Int, _ b: Int) -> Float { Float(m[((j + b) % n * n + (i + a) % n) * 2 + c]) / 255 }
                return (v(0, 0) * (1 - kx) + v(1, 0) * kx) * (1 - ky) + (v(0, 1) * (1 - kx) + v(1, 1) * kx) * ky
            }
            return (smoothstep(1 - cover, 1 - cover + Self.soft, read(0)), read(1))
        }
    }
    /// How thick the cloud is at a point, 0..1, without the small shapes.
    public func density(at p: Vec3) -> Float {
        guard cover > 0.01, p.z >= base, p.z <= base + Self.thick else { return 0 }
        let (m, tall) = over(p.x, p.y), h = (p.z - base - Self.low * (1 - tall) - Self.round * (1 - m)) / (Self.thick * (0.4 + 0.6 * tall) * (0.45 + 0.55 * m))
        if m <= 0 || h <= 0 || h >= 1 { return 0 }
        let c = m * smoothstep(0, 0.08, h) * (1 - h * h)
        return clamp((c - 0.42) / max(c, 0.1) * 2, 0, 1)
    }
    /// One can't see from one point to the other for the clouds.
    public func hides(_ a: Vec3, from b: Vec3) -> Bool {
        if cover <= 0.01 || max(a.z, b.z) < base || min(a.z, b.z) > base + Self.thick { return false }
        let d = distance(a, b), n = min(12, Int((d / 90).rounded(.up)))
        if n == 0 { return false }
        var sum: Float = 0
        for i in 0...n { sum += density(at: mix(a, b, Float(i) / Float(n))) }
        return sum * d / Float(n + 1) > 110
    }
    /// Share of the sun's light that doesn't reach a point.
    public func shade(at p: Vec3, sun: Vec3) -> Float {
        guard cover > 0.01 else { return 0 }
        let up = base + 0.2 * Self.thick - p.z
        if up < 0 { return density(at: p) }
        let k = up / max(sun.z, 0.25)
        return smoothstep(0.1, 0.75, over(p.x + sun.x * k, p.y + sun.y * k).amount)
    }
}
