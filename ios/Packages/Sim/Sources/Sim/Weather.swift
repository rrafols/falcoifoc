// What the weather and the hour do to the battle (WeatherRules in combat/src/weather.ts), lightning, and the map of
// clouds to hide in (combat/src/clouds.ts).
import Core
import Foundation
import simd

struct WeatherRules {
    /// How far aircraft can be made out, m.
    var sight: Float = 20000
    /// Strength of the gusts, 0..1.
    var gust: Float = 0
    /// Share left of the missiles' lock range, and how much faster guns cool.
    var seek: Float = 1, cool: Float = 1
    /// How fast ice builds up, and danger of being struck when flying high, 0..1.
    var ice: Float = 0, lightning: Float = 0
    /// Daylight, 0..1.
    var day: Float = 1
    /// How many clouds there are, 0..1, and the wind, m/s.
    var clouds: Float = 0.4, wind: Float = 2

    /// At any moment between two of the hours.
    init(_ weather: WeatherID, clock: Float) {
        let i = Int(clock) % 4, u = clock - clock.rounded(.down), next = WeatherRules(weather, TimeOfDay.allCases[(i + 1) % 4])
        self.init(weather, TimeOfDay.allCases[i])
        day += (next.day - day) * u
        sight += (next.sight - sight) * u
    }
    init(_ weather: WeatherID, _ time: TimeOfDay) {
        switch weather {
        case .sunny: break
        case .cloudy: sight = 6000; gust = 0.15; clouds = 0.66; wind = 6
        case .rain: sight = 2700; gust = 0.4; seek = 0.8; cool = 1.45; clouds = 0.84; wind = 9
        case .storm: sight = 2100; gust = 1; seek = 0.65; cool = 1.6; lightning = 1; clouds = 0.92; wind = 16
        case .snow: sight = 1700; gust = 0.35; seek = 0.7; cool = 1.8; ice = 1; clouds = 0.78; wind = 7
        }
        switch time {
        case .day: break
        case .dawn: day = 0.62; sight = min(sight, 9000)
        case .dusk: day = 0.55; sight = min(sight, 9000)
        case .night: day = 0.075; sight = min(sight, 1300)
        }
    }
}

/// Lightning: a flash every few seconds somewhere around, or where the player is hit.
struct Lightning {
    private(set) var flash: Float = 0
    private(set) var strike: Vec3?
    private var next: Float = 3, fade: Float = 0, time: Float = 0

    mutating func hit(_ at: Vec3, seen from: Vec3) {
        strike = at
        fade = min(1.1, 1500 / max(distance(at, from), 900))
    }
    /// Returns where a new one has struck.
    mutating func step(_ dt: Float, _ rules: WeatherRules, camera: Vec3, _ dice: Dice) -> Vec3? {
        var fresh: Vec3?
        time += dt
        if rules.lightning > 0.5 {
            next -= dt
            if next <= 0 {
                next = 3 + dice() * 8
                let a = dice() * 2 * .pi, d = 1200 + dice() * 3200, at = camera + Vec3(cos(a) * d, sin(a) * d, -700)
                hit(at, seen: camera)
                fresh = at
            }
        }
        fade = max(0, fade - dt * 2.6)
        if fade <= 0 { strike = nil }
        flash = min(1, fade * (0.65 + 0.35 * sin(time * 90)))
        return fresh
    }
}

/// Where the clouds are. The renderer has to draw the same ones, or hiding in them makes no sense: the map is the one of the
/// web game, `base` is the height of the layer and `drift` how far the wind has taken it.
public struct CloudMap: Sendable {
    /// m: the map repeats; and height of the layer.
    public static let period: Float = 12_000, thick: Float = 900
    public static let size = 128
    /// Two values per texel, 0..1: how much cloud there is, and how tall.
    public static let field: [Vec2] = {
        var seed = 11
        func rnd() -> Double { seed = seed * 16807 % 2_147_483_647; return Double(seed) / 2_147_483_647 }
        let n = Double(size)
        let heaps = (0..<150).map { _ -> (x: Double, y: Double, r: Double, k: Double, tall: Double) in
            let x = rnd() * n, y = rnd() * n, r = rnd()
            return (x, y, 3.5 + 8 * r * r, 0.5 + 0.5 * rnd(), rnd())
        }
        func wrap(_ d: Double) -> Double { d - n * (d / n).rounded() }
        var out = [Vec2](repeating: .zero, count: size * size)
        for y in 0..<size { for x in 0..<size {
            var most = 0.0, tall = 0.0, sum = 1e-6
            for h in heaps {
                let dx = wrap(Double(x) - h.x), dy = wrap(Double(y) - h.y), d = (dx * dx + dy * dy).squareRoot() / h.r
                if d > 2 { continue }
                let v = h.k * exp(-d * d * 0.9)
                most = 1 - (1 - most) * (1 - v * 0.8)
                tall += v * h.tall
                sum += v
            }
            // In 255 steps, as in the web game's picture of it.
            out[y * size + x] = Vec2(Float(floor(min(255, most * 255)) / 255), Float(floor(min(255, tall / sum * 255)) / 255))
        } }
        return out
    }()

    /// m above the sea.
    public var base: Float
    /// How cloudy, 0..1.
    public var cover: Float
    /// m
    public var drift = Vec2.zero
    init(base: Float, cover: Float) { self.base = base; self.cover = cover }

    private func over(_ x: Float, _ y: Float) -> (Float, Float) {
        let n = Float(CloudMap.size)
        func at(_ v: Float) -> Float {
            let u = v / CloudMap.period * n - 0.5
            return u - n * (u / n).rounded(.down)
        }
        let fx = at(x - drift.x), fy = at(y - drift.y), i = Int(fx), j = Int(fy), kx = fx - Float(i), ky = fy - Float(j), s = CloudMap.size
        func read(_ a: Int, _ b: Int) -> Vec2 { CloudMap.field[((j + b) % s) * s + (i + a) % s] }
        let v = (read(0, 0) * (1 - kx) + read(1, 0) * kx) * (1 - ky) + (read(0, 1) * (1 - kx) + read(1, 1) * kx) * ky
        return (smoothstep(v.x, 1 - cover, 1 - cover + 0.3), v.y)
    }
    /// How thick the cloud is at a point, 0..1.
    public func thickness(at p: Vec3) -> Float {
        if cover < 0.01 || p.z < base || p.z > base + CloudMap.thick { return 0 }
        let (m, tall) = over(p.x, p.y)
        if m <= 0 { return 0 }
        let h = (p.z - base - 260 * (1 - tall) - 110 * (1 - m)) / (CloudMap.thick * (0.4 + 0.6 * tall) * (0.45 + 0.55 * m))
        if h <= 0 || h >= 1 { return 0 }
        let c = m * smoothstep(h, 0, 0.08) * (1 - h * h)
        return clamp((c - 0.42) / max(c, 0.1) * 2, 0, 1)
    }
    /// One can't see from one point to the other for the clouds.
    public func between(_ a: Vec3, _ b: Vec3) -> Bool {
        if cover < 0.01 || max(a.z, b.z) < base || min(a.z, b.z) > base + CloudMap.thick { return false }
        let d = distance(a, b), n = min(12, Int((d / 90).rounded(.up)))
        if n < 1 { return false }
        var sum: Float = 0
        for i in 0...n { sum += thickness(at: mix(a, b, t: Float(i) / Float(n))) }
        return sum * d / Float(n + 1) > 110
    }
}
