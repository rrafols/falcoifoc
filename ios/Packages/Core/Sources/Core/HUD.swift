// What the instruments show (combat/src/hud.ts) and what the player does.
import simd

public struct HUDState: Sendable {
    public struct Marker: Sendable, Identifiable {
        public enum Kind: Sendable { case friend, foe, bomber, boss, asset, ground, wingman }
        public var id: Int, kind: Kind
        public var position: Vec3
        /// Already on the way down to the player's guns: draw it brighter.
        public var locked = false
        public var label: String?
        /// 0..1
        public var health: Float = 1
        public init(id: Int, kind: Kind, position: Vec3) { self.id = id; self.kind = kind; self.position = position }
    }
    public struct Popup: Sendable, Identifiable {
        public var id: Int, text: String, age: Float
        public init(id: Int, text: String, age: Float) { self.id = id; self.text = text; self.age = age }
    }
    public struct Bar: Sendable, Identifiable {
        public var id: String { name }
        public var name: String, value: Float
        public init(name: String, value: Float) { self.name = name; self.value = value }
    }
    /// km/h, m above the sea, m above the ground, degrees, g.
    public var speed: Float = 0, altitude: Float = 0, clearance: Float = 0, heading: Float = 0, load: Float = 1
    public var health: Float = 1, boost: Float = 1, heat: Float = 0
    public var jammed = false, stalling = false
    /// At a battery: guns left, and how ready the next shell is, 0..1. nil = in an aircraft.
    public var battery: Float?
    /// Realistic flight: loss of sight from hard turns, 0..1. Ice 0..1.
    public var strain: Float = 0, ice: Float = 0
    /// Rounds left; nil = endless.
    public var ammo: Int?
    public var missiles = 0, bombs = 0
    /// Health of parts from 0 to 1, for the drawing of the aircraft: "wingL", "wingR", "tail", "cockpit", "tank", "engine0"...
    public var parts: [String: Float] = [:]
    /// The holes in the aircraft, for the same drawing. From the renderer, which makes them.
    public var marks: [ChartMark] = []
    public var onFire = false
    /// World points: where the guns point, where to aim to hit the target, and where a bomb would fall.
    public var sight: Vec3?, lead: Vec3?, bombSight: Vec3?
    public var lock: Vec3?
    public var markers: [Marker] = []
    public var score = 0, combo: Float = 1, lives = 0, kills = 0
    public var wave = 0
    /// nil = endless.
    public var waves: Int?
    public var enemies = 0, friends = 0
    public var assets: [Bar] = []
    public var boss: Bar?
    public var popups: [Popup] = []
    /// A big message in the middle.
    public var banner: String?
    public var feed: [String] = []
    public var radio: (who: String, text: String)?
    /// Out of the area: seconds left to turn back.
    public var outside: Float?
    /// The kill camera is on: only the picture.
    public var cinema = false
    public init() {}
}

/// Read once per step. Whoever makes it sets the one-shot actions to true for one step only.
public struct PlayerInput: Sendable {
    /// -1..1: nose up, roll right, nose right.
    public var pitch: Float = 0, roll: Float = 0, yaw: Float = 0
    /// Arcade: the stick says where to turn to (up = climb, right = turn right) and the aircraft banks by itself.
    public var assisted = true
    /// How far the aim may run ahead of the nose, 0..1. A mouse needs all of it; under a thumb, only as much as the stick leans, so that
    /// the aircraft stops turning when the stick is let go.
    public var lead: Float = 1
    public var fire = false, boost = false, brake = false
    public var missile = false, nextTarget = false, nextView = false
    /// Moves the view, radians, while held.
    public var look = Vec2.zero
    public init() {}
}

public struct GameChoice: Sendable, Codable, Equatable {
    public enum Difficulty: String, Sendable, Codable, CaseIterable { case easy, normal, hard, ace }
    public var battle: String
    public var plane: PlaneID
    public var paint: Paint = .blue
    public var difficulty: Difficulty = .normal
    public var weather: WeatherID = .sunny
    public var time: TimeOfDay = .day
    public var realistic = false
    /// Time goes by during the battle.
    public var passing = false
    /// Campaign: the friends who fly; nil = the best.
    public var crew: [String]?
    /// Quick fights.
    public var planes = 12, blue = 6, freeForAll = false, bosses: [PlaneID] = [], ground = 0
    public init(battle: String, plane: PlaneID) { self.battle = battle; self.plane = plane }
}

public struct GameResult: Sendable, Equatable {
    public var won: Bool
    /// Why it ended, already translated.
    public var ending: String
    public var score: Int, kills: Int, groundKills: Int, wave: Int, bestCombo: Float
    public var record: Bool
    /// Points for the career, and what has been won: medal ids and aircraft.
    public var points: Int, medals: [String], unlocked: [PlaneID]
    /// Campaign: what became of the pilots, and what has arrived.
    public var report: CampaignReport?
    public init(won: Bool, ending: String, score: Int, kills: Int, groundKills: Int, wave: Int, bestCombo: Float, record: Bool, points: Int, medals: [String], unlocked: [PlaneID]) {
        self.won = won; self.ending = ending; self.score = score; self.kills = kills; self.groundKills = groundKills; self.wave = wave
        self.bestCombo = bestCombo; self.record = record; self.points = points; self.medals = medals; self.unlocked = unlocked
    }
}
