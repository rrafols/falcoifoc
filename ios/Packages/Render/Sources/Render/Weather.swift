// What the air, the light and the ground look like in each weather and at each hour, blended gradually: combat/src/weather.ts.
import Core
import Foundation
import simd

/// sRGB, as in CSS, to linear.
func linear(_ hex: UInt32) -> Vec3 {
    func f(_ shift: UInt32) -> Float {
        let c = Float((hex >> shift) & 255) / 255
        return c <= 0.04045 ? c / 12.92 : powf((c + 0.055) / 1.055, 2.4)
    }
    return Vec3(f(16), f(8), f(0))
}

struct Look {
    var horizon = linear(0xc3d3e2), zenith = linear(0x3a6eaa), cloud = linear(0xc9ced4)
    /// Glow round the sun or the moon, and the colour of its light.
    var glow = linear(0xffeed4), beam = linear(0xfff4e0)
    /// Direction towards it.
    var from = Look.daySun
    var day: Float = 1, fog: Float = 0, sun: Float = 1, cover: Float = 0
    /// Clouds to fly into, 0..1.
    var heaps: Float = 0.4
    /// Light of the sun and of the sky, relative to a sunny day.
    var light: Float = 1, ambient: Float = 1
    var snow: Float = 0, wet: Float = 0, waves: Float = 1
    /// Drops or flakes, 0..1, and which of the two.
    var fall: Float = 0, flakes: Float = 0
    var wind: Float = 2, gust: Float = 0

    static let daySun = normalize(Vec3(-0.4, -0.6, 0.7))

    static func of(_ w: WeatherID, _ time: TimeOfDay) -> Look {
        var l = Look()
        switch w {
        case .sunny: break
        case .cloudy:
            l.horizon = linear(0xb7c1cb); l.zenith = linear(0x8296ab); l.cloud = linear(0xa7b0ba)
            l.fog = 1.1e-4; l.sun = 0.35; l.cover = 0.8; l.heaps = 0.66; l.light = 0.5; l.ambient = 0.98; l.waves = 1.15; l.wind = 6; l.gust = 0.15
        case .rain:
            l.horizon = linear(0x98a3ad); l.zenith = linear(0x6b757f); l.cloud = linear(0x79828b)
            l.fog = 4.6e-4; l.sun = 0.05; l.cover = 1; l.heaps = 0.84; l.light = 0.16; l.ambient = 0.78; l.wet = 0.8; l.waves = 1.35; l.fall = 0.7; l.wind = 9; l.gust = 0.4
        case .storm:
            l.horizon = linear(0x707b86); l.zenith = linear(0x3b444d); l.cloud = linear(0x454d56)
            l.fog = 6.2e-4; l.sun = 0; l.cover = 1; l.heaps = 0.92; l.light = 0.07; l.ambient = 0.56; l.wet = 1; l.waves = 1.7; l.fall = 1; l.wind = 16; l.gust = 1
        case .snow:
            l.horizon = linear(0xc0c7ce); l.zenith = linear(0xa3acb5); l.cloud = linear(0xaab2ba)
            l.fog = 9e-4; l.sun = 0.05; l.cover = 1; l.heaps = 0.78; l.light = 0.2; l.ambient = 0.95; l.snow = 1; l.waves = 1.1; l.fall = 1; l.flakes = 1; l.wind = 7; l.gust = 0.35
        }
        func hour(_ horizon: Vec3, _ zenith: Vec3, _ cloud: Vec3, _ glow: Vec3, _ beam: UInt32, sun: Float, light: Float, ambient: Float, day: Float, from: Vec3) {
            l.horizon *= horizon; l.zenith *= zenith; l.cloud *= cloud
            l.glow = glow; l.beam = linear(beam)
            l.sun *= sun; l.light *= light; l.ambient *= ambient; l.day = day; l.from = normalize(from)
        }
        switch time {
        case .day: break
        case .dawn: hour([1.25, 0.72, 0.56], [1.2, 0.62, 0.5], [0.85, 0.5, 0.48], [1.3, 0.62, 0.36], 0xffbf94, sun: 0.85, light: 0.85, ambient: 0.6, day: 0.62, from: [0.86, -0.42, 0.3])
        case .dusk: hour([1.15, 0.56, 0.36], [1.1, 0.46, 0.42], [0.8, 0.4, 0.34], [1.45, 0.52, 0.2], 0xffa76a, sun: 0.9, light: 0.85, ambient: 0.52, day: 0.55, from: [-0.9, -0.33, 0.27])
        case .night: hour([0.05, 0.075, 0.115], [0.13, 0.085, 0.075], [0.035, 0.045, 0.06], [0.16, 0.21, 0.3], 0xa9c2ff, sun: 0.6, light: 0.17, ambient: 0.14, day: 0.075, from: [0.35, -0.75, 0.52])
        }
        return l
    }

    /// At any moment: between two of the hours, with the sun and the moon where they are then. `clock`: 0 = dawn ... 4 = dawn again.
    static func at(_ w: WeatherID, _ clock: Float) -> Look {
        let c = max(0, clock).truncatingRemainder(dividingBy: 4), i = min(3, Int(c)), u = c - Float(i), hours = TimeOfDay.allCases
        let one = of(w, hours[i])
        if u < 1e-6 { return one }
        let two = of(w, hours[(i + 1) % 4])
        var l = blend(one, two, u)
        guard hours[i] == .night || hours[(i + 1) % 4] == .night else { return l }
        // The sun sets before the moon comes out, and the other way round: in between there is only the sky's own light.
        let early = u < 0.5, who = early ? one : two, k = abs(2 * u - 1)
        l.glow = who.glow; l.beam = who.beam
        l.sun = who.sun * k; l.light = who.light * k
        l.from = who.from
        if hours[early ? i : (i + 1) % 4] != .night { l.from = normalize(mix(who.from, normalize(Vec3(who.from.x, who.from.y, -0.03)), 1 - k)) }
        return l
    }

    static func blend(_ a: Look, _ b: Look, _ k: Float) -> Look {
        var l = b
        l.horizon = mix(a.horizon, b.horizon, k); l.zenith = mix(a.zenith, b.zenith, k); l.cloud = mix(a.cloud, b.cloud, k)
        l.glow = mix(a.glow, b.glow, k); l.beam = mix(a.beam, b.beam, k)
        let from = mix(a.from, b.from, k)
        l.from = length(from) > 0.05 ? normalize(from) : b.from
        for path in Look.numbers { l[keyPath: path] = mix(a[keyPath: path], b[keyPath: path], k) }
        return l
    }
    nonisolated(unsafe) private static let numbers: [WritableKeyPath<Look, Float>] = [\.day, \.fog, \.sun, \.cover, \.heaps, \.light, \.ambient, \.snow, \.wet, \.waves, \.fall, \.flakes, \.wind, \.gust]
}

struct Weather {
    private(set) var now = Look()
    private var from = Look(), to = Look(), k: Float = 1
    private var kind: WeatherID?, time: Float = 1
    private(set) var wind = Vec3.zero
    /// Light of the lightning at this moment.
    private(set) var flash: Float = 0
    /// Seconds to go from one weather to another.
    static let change: Float = 9

    mutating func reset() { kind = nil }

    mutating func update(_ c: Conditions, dt: Float, clock: Float) {
        if kind != c.weather || time != c.clock {
            let first = kind == nil, step = abs(c.clock - time), moves = kind == c.weather && min(step, 4 - step) < 0.05
            kind = c.weather; time = c.clock
            to = Look.at(c.weather, c.clock)
            // Little by little, or all at once: another weather, or another hour chosen.
            if !moves { from = now; k = first ? 1 : 0 }
            if k >= 1 { now = to }
        }
        if k < 1 {
            k = min(1, k + dt / Self.change)
            now = k == 1 ? to : Look.blend(from, to, smoothstep(0, 1, k))
        }
        flash = c.flash * (0.65 + 0.35 * sinf(clock * 90))
        let gusty = 1 + 0.35 * sinf(clock / 2.3) * now.gust
        wind = Vec3(now.wind * 0.92 * gusty, now.wind * 0.39 * gusty, 0)
    }
}
