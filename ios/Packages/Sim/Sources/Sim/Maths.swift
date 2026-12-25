import Core
import Foundation
import simd

let G: Float = 9.81
let UP = Vec3(0, 0, 1)

@inline(__always) func clamp(_ v: Float, _ a: Float, _ b: Float) -> Float { min(max(v, a), b) }
@inline(__always) func lerp(_ a: Float, _ b: Float, _ k: Float) -> Float { a + (b - a) * k }
@inline(__always) func smoothstep(_ v: Float, _ a: Float, _ b: Float) -> Float {
    let t = clamp((v - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
}
/// Share of the way to go in `dt` with an exponential approach.
@inline(__always) func ease(_ dt: Float, _ rate: Float) -> Float { 1 - exp(-dt * rate) }
@inline(__always) func rad(_ degrees: Float) -> Float { degrees * .pi / 180 }
@inline(__always) func hypot3(_ x: Float, _ y: Float, _ z: Float) -> Float { (x * x + y * y + z * z).squareRoot() }
@inline(__always) func flatLength(_ x: Float, _ y: Float) -> Float { (x * x + y * y).squareRoot() }

extension Vec3 {
    /// Of length 1; zero stays zero.
    @inline(__always) var unit: Vec3 {
        let l = length_squared(self)
        return l > 1e-20 ? self / l.squareRoot() : .zero
    }
    @inline(__always) var len: Float { length(self) }
    /// On the ground plane.
    @inline(__always) var flat: Vec3 { Vec3(x, y, 0) }
    @inline(__always) var flatLen: Float { flatLength(x, y) }
    @inline(__always) func with(z: Float) -> Vec3 { Vec3(x, y, z) }
    /// No longer than this.
    @inline(__always) func limited(_ most: Float) -> Vec3 {
        let l = length(self)
        return l > most ? self * (most / l) : self
    }
    @inline(__always) func far(from v: Vec3) -> Float { distance(self, v) }
    var finite: Bool { x.isFinite && y.isFinite && z.isFinite }
}

@inline(__always) func turn(_ angle: Float, about axis: Vec3) -> Quat { Quat(angle: angle, axis: axis) }
/// The shortest turn from one unit vector to another.
func turn(from a: Vec3, to b: Vec3) -> Quat {
    let d = dot(a, b)
    if d < -0.99999 {
        let side = abs(a.x) > 0.9 ? cross(a, Vec3(0, 1, 0)) : cross(a, Vec3(1, 0, 0))
        return Quat(angle: .pi, axis: side.unit)
    }
    return simd_normalize(Quat(real: 1 + d, imag: cross(a, b)))
}
/// Angle between two unit vectors.
@inline(__always) func angle(_ a: Vec3, _ b: Vec3) -> Float { acos(clamp(dot(a, b), -1, 1)) }
/// Turns `v` round a unit axis.
@inline(__always) func rotate(_ v: Vec3, about axis: Vec3, by angle: Float) -> Vec3 { turn(angle, about: axis).act(v) }

/// Random numbers, 0 up to 1; the same ones for the same seed.
final class Dice {
    private var state: UInt64
    init(_ seed: UInt64) { state = seed }
    @inline(__always) func bits() -> UInt64 {
        state &+= 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return z ^ (z >> 31)
    }
    @inline(__always) func callAsFunction() -> Float { Float(bits() >> 40) * 0x1p-24 }
    /// -1..1
    @inline(__always) func both() -> Float { callAsFunction() * 2 - 1 }
    /// -1..1, mostly near 0.
    @inline(__always) func bell() -> Float { callAsFunction() + callAsFunction() - 1 }
    /// Each coordinate between -k and k.
    @inline(__always) func cube(_ k: Float) -> Vec3 { Vec3(both(), both(), both()) * k }
    func pick<T>(_ list: [T]) -> T { list[min(list.count - 1, Int(callAsFunction() * Float(list.count)))] }
    func shuffle<T>(_ list: inout [T]) {
        guard list.count > 1 else { return }
        for i in stride(from: list.count - 1, to: 0, by: -1) { list.swapAt(i, Int(bits() % UInt64(i + 1))) }
    }
}

/// The dice of the daily challenge (combat/src/daily.ts): the same numbers as in the web game for the same text.
struct TextDice {
    private var a: UInt32 = 2_166_136_261
    init(_ seed: String) { for c in seed.utf16 { a = (a ^ UInt32(c)) &* 16_777_619 } }
    mutating func next() -> Double {
        a = a &+ 0x6d2b_79f5
        var t = (a ^ (a >> 15)) &* (1 | a)
        t = (t &+ ((t ^ (t >> 7)) &* (61 | t))) ^ t
        return Double(t ^ (t >> 14)) / 4_294_967_296
    }
    mutating func pick<T>(_ list: [T]) -> T { list[Int(next() * Double(list.count))] }
}

// ---------- Shapes that meet ----------

/// Where a segment enters a box centred on (cx, 0, cz) with half extents `h`, as a fraction of it, or nil.
@inline(__always) func segmentBox(_ a: Vec3, _ b: Vec3, _ cx: Float, _ hx: Float, _ hy: Float, _ hz: Float, _ cz: Float = 0) -> Float? {
    var t0: Float = 0, t1: Float = 1
    @inline(__always) func test(_ p: Float, _ d: Float, _ h: Float) -> Bool {
        if abs(d) < 1e-9 { return abs(p) <= h }
        let u = (-h - p) / d, w = (h - p) / d
        t0 = max(t0, min(u, w))
        t1 = min(t1, max(u, w))
        return t0 <= t1
    }
    return test(a.x - cx, b.x - a.x, hx) && test(a.y, b.y - a.y, hy) && test(a.z - cz, b.z - a.z, hz) ? t0 : nil
}

/// Closest approach of two bars, each given by its centre, unit direction and half length: how far apart, and where along each.
func barsApart(_ p: Vec3, _ d: Vec3, _ h: Float, _ q: Vec3, _ e: Vec3, _ k: Float) -> (apart: Float, s: Float, t: Float) {
    let r = p - q, b = dot(d, e), c = dot(d, r), f = dot(e, r), den = 1 - b * b
    var s = den > 1e-6 ? clamp((b * f - c) / den, -h, h) : 0
    let t = clamp(b * s + f, -k, k)
    s = clamp(b * t - c, -h, h)
    return (length(r + d * s - e * t), s, t)
}
