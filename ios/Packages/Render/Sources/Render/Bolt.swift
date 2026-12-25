// The shape of a flash of lightning, a new one for each: combat/src/weather.ts.
import Core
import Metal
import simd

struct Bolt {
    /// Triangles, relative to `origin`.
    private(set) var points: [Float] = []
    private(set) var origin = Vec3.zero
    private var dice = Dice(77)
    var count: Int { points.count / 3 }

    mutating func strike(_ end: Vec3, camera: Vec3) {
        points.removeAll(keepingCapacity: true)
        origin = end
        let start = Vec3((dice.roll() - 0.5) * 700, (dice.roll() - 0.5) * 700, 2300)
        run(start, .zero, 22, max(0.6, distance(end, camera) * 0.0016), branches: true, camera - end)
    }
    private mutating func run(_ from: Vec3, _ to: Vec3, _ n: Int, _ wide: Float, branches: Bool, _ eye: Vec3) {
        func r(_ d: inout Dice) -> Float { d.roll() - 0.5 }
        let step = (to - from) / Float(n), jag = length(step) * 0.7
        var a = from
        for i in 1...n {
            var b = from + step * Float(i)
            if i < n { b += Vec3(r(&dice) * jag, r(&dice) * jag, r(&dice) * jag * 0.4) }
            let c = cross(b - a, a - eye), side = c / max(length(c), 1e-3) * max(wide * (1 - 0.5 * Float(i) / Float(n)), length(a - eye) * 0.0009)
            for v in [a + side, a - side, b + side, b + side, a - side, b - side] { points.append(v.x); points.append(v.y); points.append(v.z) }
            if branches, dice.roll() < 0.28 { run(b, b + Vec3(r(&dice) * 900, r(&dice) * 900, -250 - dice.roll() * 350), 6, wide * 0.45, branches: false, eye) }
            a = b
        }
    }
}
