// The JSON files in Resources, made by ios/scripts/export-data.mjs. Don't edit those by hand.
import Foundation

public struct Handling: Codable, Sendable {
    /// Bars from 0 to 1, but for kmh and missiles.
    public var kmh: Float, speed: Float, turn: Float, roll: Float, fire: Float, strength: Float, missiles: Int
}
public struct ArcadeData: Codable, Sendable {
    public struct Pair: Codable, Sendable { public var arcade: Handling; public var realistic: Handling }
    public var planes: [PlaneID]
    public var about: [PlaneID: String]
    public var bosses: [PlaneID]
    public var bossAbout: [PlaneID: String]
    /// Points an aircraft has to be earned with; those not here are there from the start.
    public var needs: [PlaneID: Int]
    /// The campaign: one of the missions in each stage.
    public var stages: [[Stage]]
    public var handling: [PlaneID: Pair]
}
public struct MedalInfo: Codable, Sendable, Identifiable {
    public var id: String, icon: String, name: String, text: String
    public var paint: Paint?
}
public struct UpgradeInfo: Codable, Sendable, Identifiable {
    public enum Kind: String, Codable, Sendable { case guns, missiles, armour, engine, team, skill }
    public var id: String, kind: Kind, name: String, text: String
    public var max: Int
    public var rare: Bool?
    /// Only at an anti-aircraft battery.
    public var post: Bool?
}

/// What an aircraft is covered with (combat/src/planes/stuffs.ts): how it tears.
public struct Covering: Codable, Sendable {
    public enum Stuff: String, Codable, Sendable { case metal, fabric, wood }
    /// `nose` is the fuselage in front of `back`, and `tail` behind it.
    public var wing: Stuff, nose: Stuff, tail: Stuff, controls: Stuff
    public var back: Float
    /// The paint inside, #rrggbb.
    public var primer: String
    /// Half the width of the fuselage.
    public var half: Float
    public init(wing: Stuff, nose: Stuff, tail: Stuff, controls: Stuff, back: Float, primer: String, half: Float) {
        self.wing = wing; self.nose = nose; self.tail = tail; self.controls = controls; self.back = back; self.primer = primer; self.half = half
    }
}

/// What a mission of the campaign brings if it is won: aircraft, pilots, and the wounded back at once.
public struct Reward: Codable, Sendable, Equatable { public var i15: Int?, i16: Int?, pilots: Int?, rest: Bool? }
public struct Stage: Codable, Sendable { public var id: String; public var reward: Reward }

public enum GameData {
    public static let own: OwnData = load("own")
    public static let specs: [PlaneID: PlaneSpec] = load("specs")
    public static let skins: [PlaneID: Covering] = load("skins")
    public static let battles: Battles = load("battles")
    public static let arcade: ArcadeData = load("arcade")
    public static let medals: [MedalInfo] = load("medals")
    public static let upgrades: [UpgradeInfo] = load("upgrades")
    static let texts: [String: [String: String]] = ["ca": load("ca"), "es": load("es")]
    /// Shapes of the aircraft, for the Models package to decode (combat/src/planes/shapes.ts).
    public static var shapes: Data { data("shapes") }

    static func data(_ name: String) -> Data { try! Data(contentsOf: Bundle.module.url(forResource: name, withExtension: "json")!) }
    static func load<T: Decodable>(_ name: String) -> T {
        do { return try JSONDecoder().decode(T.self, from: data(name)) } catch { fatalError("\(name).json: \(error)") }
    }
}

public enum Language: String, Codable, Sendable, CaseIterable {
    case ca, es, en
    public var name: String { switch self { case .ca: "Català"; case .es: "Español"; case .en: "English" } }
    /// The first of the device's languages that there is.
    public static var preferred: Language {
        for l in Locale.preferredLanguages { if let found = Language(rawValue: String(l.prefix(2))) { return found } }
        return .en
    }
    /// Set at the start and when the player changes it.
    nonisolated(unsafe) public static var current: Language = .preferred
}
/// The English text is the key: `t("Wave {n}", ["n": 3])`. Texts missing in ca.json and es.json come out in English.
public func t(_ text: String, _ values: [String: Any] = [:]) -> String {
    var out = GameData.texts[Language.current.rawValue]?[text] ?? text
    for (k, v) in values { out = out.replacingOccurrences(of: "{\(k)}", with: "\(v)") }
    return out
}
