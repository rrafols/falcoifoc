// Shapes of the aircraft, decoded from GameData.shapes (exported from combat/src/planes/shapes.ts). Metres, body frame.
import Core
import Foundation
import simd

/// Cross-section of a fuselage: `[x, half-width, height above and below the centre line, height of that line]`.
struct Ring: Decodable, Sendable {
    var x: Float, w: Float, top: Float, bottom: Float, z: Float
    init(x: Float, w: Float, top: Float, bottom: Float, z: Float) { self.x = x; self.w = w; self.top = top; self.bottom = bottom; self.z = z }
    init(from decoder: Decoder) throws {
        var c = try decoder.unkeyedContainer()
        x = try c.decode(Float.self); w = try c.decode(Float.self); top = try c.decode(Float.self); bottom = try c.decode(Float.self); z = try c.decode(Float.self)
    }
}

struct Shape: Decodable, Sendable {
    struct Wing: Decodable, Sendable {
        var z: Float, x: Float, chord: Float
        /// Fraction of the semi-span, leading edge shift (+ = back), fraction of the chord, height.
        var stations: [SIMD4<Float>]
        var semispan: Float, thickness: Float
        var ailerons: Vec2?
        /// Without the markings of the main one.
        var plain: Bool?
    }
    struct Fin: Decodable, Sendable {
        var x: Float, z: Float, height: Float, chord: Float, tipChord: Float, sweep: Float
        /// Two fins, this far from the centre; height of the part below; flying wings hide theirs.
        var y: Float?, below: Float?, hidden: Bool?
    }
    struct Engine: Decodable, Sendable {
        enum Exhaust: Sendable { case usual, none, at(Float) }
        var at: Vec3, prop: Float, blades: Int, radius: Float, length: Float
        var radial: Bool, jet: Bool, rocket: Bool, pusher: Bool
        var ring: Float?
        var exhaust: Exhaust
        enum Keys: String, CodingKey { case at, prop, blades, radius, length, radial, jet, rocket, pusher, ring, exhaust }
        init(from decoder: Decoder) throws {
            let c = try decoder.container(keyedBy: Keys.self)
            at = try c.decode(Vec3.self, forKey: .at); prop = try c.decode(Float.self, forKey: .prop); blades = try c.decode(Int.self, forKey: .blades)
            radius = try c.decode(Float.self, forKey: .radius); length = try c.decode(Float.self, forKey: .length)
            func flag(_ k: Keys) throws -> Bool { try c.decodeIfPresent(Bool.self, forKey: k) ?? false }
            radial = try flag(.radial); jet = try flag(.jet); rocket = try flag(.rocket); pusher = try flag(.pusher)
            ring = try c.decodeIfPresent(Float.self, forKey: .ring)
            // null = no stubs at all, missing = right behind the propeller.
            if !c.contains(.exhaust) { exhaust = .usual } else if let x = try c.decodeIfPresent(Float.self, forKey: .exhaust) { exhaust = .at(x) } else { exhaust = .none }
        }
    }
    /// A tail boom, a radiator, a gondola: on both sides if it isn't in the middle.
    struct Body: Decodable, Sendable { var y: Float, sections: [Ring], intake: Bool? }
    struct Strut: Decodable, Sendable {
        var from: Vec3, to: Vec3, width: Float
        init(from decoder: Decoder) throws {
            var c = try decoder.unkeyedContainer()
            from = try c.decode(Vec3.self); to = try c.decode(Vec3.self); width = try c.decode(Float.self)
        }
    }
    struct Wheels: Decodable, Sendable { var at: Vec3, radius: Float, spat: Bool, row: Int? }
    struct Cockpit: Decodable, Sendable { var open: Bool, bubble: Bool?, x: Float, z: Float, length: Float, width: Float, height: Float }
    struct GlassNose: Decodable, Sendable { var x: Float, length: Float, radius: Float, z: Float }

    var id: PlaneID, side: Side, paint: Paint
    /// Exponent of the cross-section: 2 = an ellipse, more = boxier.
    var boxiness: Float
    var fuselage: [Ring], wings: [Wing], tailplane: Wing?, fin: Fin, engines: [Engine], bodies: [Body]?
    var struts: [Strut], wheels: Wheels?, noseWheel: Bool?, cockpit: Cockpit, glassNose: GlassNose?

    static let all: [PlaneID: Shape] = {
        do { return try JSONDecoder().decode([PlaneID: Shape].self, from: GameData.shapes) } catch { fatalError("shapes.json: \(error)") }
    }()

    /// Half-width of the fuselage at x.
    func width(at x: Float) -> Float { along(x) { $0.w } }
    /// Height of the top or the bottom of the fuselage at x.
    func skin(at x: Float, top: Bool) -> Float { along(x) { top ? $0.z + $0.top : $0.z - $0.bottom } }
    private func along(_ x: Float, _ value: (Ring) -> Float) -> Float {
        var i = 1
        while i < fuselage.count - 1, fuselage[i].x < x { i += 1 }
        let a = fuselage[i - 1], b = fuselage[i]
        let k: Float = simd_clamp((x - a.x) / (b.x - a.x), 0, 1), from: Float = value(a), to: Float = value(b)
        return from + (to - from) * k
    }
}

extension Shape.Wing {
    struct Station { var s: Float, le: Float, chord: Float, off: Float, thick: Float }
    /// The wing at a fraction of the semi-span; `side` 1 = left.
    func at(_ side: Float, _ f: Float) -> Station {
        var i = 1
        while i < stations.count - 1, stations[i][0] < f { i += 1 }
        let a: SIMD4<Float> = stations[i - 1], b: SIMD4<Float> = stations[i]
        let k: Float = simd_clamp((f - a[0]) / (b[0] - a[0]), 0, 1), m: SIMD4<Float> = a + (b - a) * k
        let le: Float = x - m[1], c: Float = m[2] * chord, off: Float = z + m[3]
        return Station(s: side * f * semispan, le: le, chord: c, off: off, thick: f >= 1 ? 0.5 : 1)
    }
}
