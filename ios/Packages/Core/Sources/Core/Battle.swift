// Missions as data: Resources/battles.json, exported from combat/src/arcade.ts. Same meaning as in combat/src/battles.ts.
import Foundation

public enum TargetKind: String, Codable, Sendable { case truck, parked, bridge, positions, gun, boat }

/// `[plane, count, aces?]` in the JSON.
public struct Flight: Codable, Sendable {
    public var plane: PlaneID, count: Int, aces: Bool
    public init(_ plane: PlaneID, _ count: Int, aces: Bool = false) { self.plane = plane; self.count = count; self.aces = aces }
    public init(from decoder: Decoder) throws {
        var c = try decoder.unkeyedContainer()
        plane = try c.decode(PlaneID.self); count = try c.decode(Int.self)
        aces = c.isAtEnd ? false : try c.decode(Bool.self)
    }
    public func encode(to encoder: Encoder) throws {
        var c = encoder.unkeyedContainer()
        try c.encode(plane); try c.encode(count); if aces { try c.encode(true) }
    }
}

public struct Wave: Codable, Sendable {
    public var fighters: [Flight]
    public var bombers: Flight?
    public var boss: PlaneID?
    public var ground: Int?
    public var column: Int?
    public init(fighters: [Flight], bombers: Flight? = nil, boss: PlaneID? = nil, ground: Int? = nil, column: Int? = nil) {
        self.fighters = fighters; self.bombers = bombers; self.boss = boss; self.ground = ground; self.column = column
    }
}

public struct ArcadeRules: Codable, Sendable {
    public enum Mode: String, Codable, Sendable { case mission, endless, quick }
    public enum Assets: String, Codable, Sendable { case ships, camp, airfield, station, bridges, suspension, yards, none }
    public var mode: Mode
    /// The area: metres from the centre, and metres above sea level.
    public var radius: Float, ceiling: Float
    public var assets: Assets
    /// East, north (m from the centre), heading (radians from east).
    public var sites: [Vec3]?
    public var at: Vec2
    /// Bombers come from between these directions, degrees counter-clockwise from east.
    public var from: Vec2
    public var bombersAt: Float
    public var level: Float
    public var waves: [Wave]?
    public var seed: String?
    public var planes: [PlaneID]?
    public var gunsOnly: Bool?
    public var friends: Int?
    public var old: Bool?
    public var parked: Vec3?
    public var time: TimeOfDay?
    public var lights: [Vec2]?
    public var strike: Int?
    public var bombs: Int?
    public var road: [Vec2]?
    public var leak: Int?
    public var city: Bool?
    /// By the sea: the enemy's forces are gunboats, not lorries.
    public var coast: Bool?
    /// Low rivers, but no sea, this far round the centre (m).
    public var inland: Float?
    /// Time goes by during the battle, and it takes this long from one hour (dawn, day, dusk, night) to the next, s.
    public var passes: Float?
    /// The player serves an anti-aircraft battery here, m from the centre.
    public var post: Vec2?
}

public struct Battle: Codable, Sendable, Identifiable {
    public var id: String
    public var name: String
    public var date: String
    /// UTM zone, 30 or 31.
    public var zone: Int
    /// Latitude, longitude.
    public var centre: SIMD2<Double>
    /// Always there in the battles of this app.
    public var arcade: ArcadeRules
    public var history: String
    public var simplified: String
    public var sources: [[String]]
    /// What the player has to do, to be translated.
    public var orders: Orders?
    /// Anti-aircraft guns.
    public var flak: [Flak]?

    public struct Orders: Codable, Sendable { public var rep: String }
    public struct Flak: Codable, Sendable {
        public var side: Side
        /// km from the centre.
        public var at: Vec2
    }
}

public struct Battles: Codable, Sendable {
    public var arenas: [Battle], historic: [Battle], campaign: [Battle], quick: [Battle]
    public var all: [Battle] { arenas + historic + campaign + quick }
}

public enum WeatherID: String, Codable, Sendable, CaseIterable { case sunny, cloudy, rain, storm, snow }
/// In the order they come: `clock` counts them, from 0 at dawn to 4, dawn again.
public enum TimeOfDay: String, Codable, Sendable, CaseIterable {
    case dawn, day, dusk, night
    public var clock: Float { switch self { case .dawn: 0; case .day: 1; case .dusk: 2; case .night: 3 } }
    /// The hour it is at a moment, or is about to be.
    public init(clock: Float) { self = TimeOfDay.allCases[Int(clock.rounded()) % 4] }
    /// Seconds from one hour to the next, if the player lets time go by.
    public static let hours: Float = 300
}
