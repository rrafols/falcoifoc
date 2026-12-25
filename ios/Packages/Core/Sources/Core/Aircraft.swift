// The aircraft: what they are and what they can do. Data: Resources/specs.json, exported from combat/src/planes/specs.ts.
import Foundation
import simd

public typealias Vec2 = SIMD2<Float>
public typealias Vec3 = SIMD3<Float>
public typealias Quat = simd_quatf

/// Always `rep` = blue, the player's side in the arcade game, and `nat` = red.
public enum Side: String, Codable, Sendable, CaseIterable {
    case rep, nat
    public var enemy: Side { self == .rep ? .nat : .rep }
}

public enum PlaneID: String, Codable, Sendable, CaseIterable, CodingKeyRepresentable {
    case i15, i16, cr32, bf109, ju52, he111, spitfire, fw190, me262, b17, ju87, mosquito, me163, p51, p38, bf109g, yak3, zero, do335, sm79, sm81, me323, zeppelin, titan, hydra, f4u, ho229, sb2, hurricane, p47, bf110, he162
}

public struct Gun: Codable, Sendable {
    /// Muzzle in the body frame, m.
    public var at: Vec3
    /// Rounds per second.
    public var rate: Float
    public var damage: Float
    /// m/s
    public var speed: Float
}

public struct Turret: Codable, Sendable {
    public var at: Vec3
    /// Centre of its field of fire (body frame), and half-angle in degrees.
    public var dir: Vec3
    public var cone: Float
}

public struct PlaneSpec: Codable, Sendable, Identifiable {
    public struct Hull: Codable, Sendable { public var half: Float; public var radius: Float }
    public var id: PlaneID
    public var name: String
    public var nick: String
    public var side: Side
    public var about: String
    public var span: Float, length: Float, mass: Float, area: Float
    /// W, all engines.
    public var power: Float
    /// m/s: top speed near the ground, and the speed at which it breaks up.
    public var vmax: Float, vne: Float
    public var clMax: Float, gMax: Float
    /// rad/s
    public var rollRate: Float
    public var hp: Float
    public var guns: [Gun]
    /// Rounds per gun.
    public var ammo: Float
    public var turrets: [Turret]
    /// Airships only.
    public var hull: Hull?
}

public extension PlaneID {
    var spec: PlaneSpec { GameData.specs[self]! }
}

/// Something that can come off an aircraft.
public enum Section: String, Codable, Sendable, CaseIterable { case wingL, wingR, tipL, tipR, tail }

/// Colours of an aircraft. The first four are historical; blue and red, the squadrons; the others are won with medals.
public enum Paint: String, Codable, Sendable, CaseIterable {
    case rep, natSand = "nat-sand", natGrey = "nat-grey", natSplinter = "nat-splinter"
    case blue, red, silver, desert, forest, night, sea, gold
    /// The one the player has made (`OwnPaint.current`), and the same without the number, for the rest of the squadron.
    case own, mates
}
