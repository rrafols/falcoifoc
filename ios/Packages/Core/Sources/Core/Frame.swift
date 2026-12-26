// What the simulation tells the renderer, the sound and the instruments about one moment. Plain values, made anew every frame.
//
// World frame: metres; +X east, +Y north, +Z up, origin at sea level at the battle's centre (UTM).
// Body frame: metres; +X forward, +Y left wing, +Z up. Orientations turn the body frame into the world frame.
import simd

public struct CameraState: Sendable {
    public var position: Vec3
    /// Turns the camera's frame (looks along -Z, +Y up, as in Metal/OpenGL views) into the world's.
    public var orientation: Quat
    /// Vertical field of view, radians.
    public var fov: Float
    public init(position: Vec3 = .zero, orientation: Quat = Quat(ix: 0, iy: 0, iz: 0, r: 1), fov: Float = 1.05) {
        self.position = position; self.orientation = orientation; self.fov = fov
    }
    public var forward: Vec3 { orientation.act(Vec3(0, 0, -1)) }
    public var up: Vec3 { orientation.act(Vec3(0, 1, 0)) }
    public var right: Vec3 { orientation.act(Vec3(1, 0, 0)) }
}

public struct Conditions: Sendable, Equatable {
    public var weather: WeatherID
    public var time: TimeOfDay
    /// The time of day as it goes by: 0 = dawn, 1 = day, 2 = dusk, 3 = night, 4 = dawn again.
    public var clock: Float
    /// A lightning flash, 0..1, and where it strikes.
    public var flash: Float = 0
    public var strike: Vec3?
    public init(weather: WeatherID = .sunny, time: TimeOfDay = .day) { self.weather = weather; self.time = time; clock = time.clock }
}

/// A bullet or a fragment that has gone into an aircraft: the renderer makes the hole.
public struct Hit: Sendable, Equatable {
    public var id: Int
    /// In the body frame: about where, and which way it was going.
    public var at: Vec3, way: Vec3
    /// Size of what hit it, m; larger than life, to be seen. `wear`: how weak that part is already, 0..1.
    public var size: Float, wear: Float
    /// With burnt paint all round.
    public var burnt: Bool
    public init(id: Int, at: Vec3, way: Vec3, size: Float, wear: Float = 0, burnt: Bool = false) { self.id = id; self.at = at; self.way = way; self.size = size; self.wear = wear; self.burnt = burnt }
    /// More than these in one aircraft aren't kept.
    public static let most = 48
}

public struct PlaneInstance: Sendable, Identifiable {
    /// The same for as long as the aircraft exists.
    public var id: Int
    public var plane: PlaneID
    public var side: Side
    public var paint: Paint
    public var position: Vec3
    public var orientation: Quat
    public var velocity: Vec3
    /// 0..1, and stick and pedals -1..1: nose up, roll right, nose right.
    public var throttle: Float = 0.8, pitch: Float = 0, roll: Float = 0, yaw: Float = 0
    public var boosting = false
    /// 0 = whole, 1 = destroyed.
    public var damage: Float = 0
    public var missing: Set<Section> = []
    /// By number: engines that have stopped, and burnt gas cells of airships.
    public var deadEngines: Set<Int> = []
    public var burntCells: Set<Int> = []
    public var hits: [Hit] = []
    /// A wreck: the aircraft that it was, whose holes it has.
    public var owner: Int?
    public var isPlayer = false
    /// In the cockpit view the player's own aircraft isn't drawn.
    public var hidden = false
    public init(id: Int, plane: PlaneID, side: Side, paint: Paint, position: Vec3, orientation: Quat, velocity: Vec3) {
        self.id = id; self.plane = plane; self.side = side; self.paint = paint
        self.position = position; self.orientation = orientation; self.velocity = velocity
    }
}

public struct TracerInstance: Sendable {
    public var position: Vec3, velocity: Vec3, side: Side
    /// 0..1, fades at the end.
    public var alpha: Float
    public init(position: Vec3, velocity: Vec3, side: Side, alpha: Float) { self.position = position; self.velocity = velocity; self.side = side; self.alpha = alpha }
}

/// Things that fly and aren't aircraft.
public struct BodyInstance: Sendable {
    public enum Kind: Sendable { case missile, bomb, section(PlaneID, Section, Paint)
        /// The machine gun in front of the player's eyes.
        case mount
    }
    public var kind: Kind, position: Vec3, orientation: Quat
    /// Sections: the aircraft that they come from, whose holes they have.
    public var owner: Int?
    public init(kind: Kind, position: Vec3, orientation: Quat, owner: Int? = nil) { self.kind = kind; self.position = position; self.orientation = orientation; self.owner = owner }
}

/// Things on the ground and at sea. `position` is at ground or sea level.
public struct GroundInstance: Sendable, Identifiable {
    public enum Kind: Sendable, Equatable {
        case truck, gun, boat, positions, ship, camp, airfield, station, searchlight
        case parked(PlaneID)
        /// The hanging bridge of Amposta, whole or with its middle gone; a gun of the battery, whose `aim` is where it points; and the
        /// platform between the four, `position` at its floor.
        case suspension(broken: Bool), battery, platform
        /// Length in m, and metres along it of each gap.
        case bridge(length: Float, gaps: [Float])
    }
    public var id: Int
    public var kind: Kind, side: Side
    public var position: Vec3
    /// Radians counter-clockwise from east.
    public var heading: Float
    /// 0..1; 1 = destroyed.
    public var damage: Float
    /// Searchlights and guns: where they point. `kick`: how far a barrel is back after a shot, 0..1.
    public var aim: Vec3?
    public var kick: Float = 0
    public init(id: Int, kind: Kind, side: Side, position: Vec3, heading: Float, damage: Float = 0, aim: Vec3? = nil) {
        self.id = id; self.kind = kind; self.side = side; self.position = position; self.heading = heading; self.damage = damage; self.aim = aim
    }
}

/// Smoke, fire, water: the simulation says where one starts, and the renderer moves it until it ends (combat/src/effects.ts).
public struct Puff: Sendable {
    public var position: Vec3, velocity: Vec3
    /// Radius in m, how fast it grows (m/s) and seconds it lasts.
    public var size: Float, grow: Float, life: Float
    /// Linear colours at the start and at the end.
    public var color: Vec3, to: Vec3
    public var alpha: Float, drag: Float, rise: Float
    /// Shines by itself (fire), and isn't darker at night.
    public var glows: Bool
    public init(position: Vec3, velocity: Vec3 = .zero, size: Float, grow: Float = 0, life: Float, color: Vec3, to: Vec3? = nil, alpha: Float = 1, drag: Float = 0, rise: Float = 0, glows: Bool = false) {
        self.position = position; self.velocity = velocity; self.size = size; self.grow = grow; self.life = life
        self.color = color; self.to = to ?? color; self.alpha = alpha; self.drag = drag; self.rise = rise; self.glows = glows
    }
}

public enum SoundKind: String, Sendable, CaseIterable { case boom, flak, hit, struck, bomb, gun, missile, thunder, splash, bounce, cannon, upgrade, victory, defeat }
public struct SoundEvent: Sendable {
    public var kind: SoundKind
    public var position: Vec3
    public init(_ kind: SoundKind, at position: Vec3) { self.kind = kind; self.position = position }
}

public struct Frame: Sendable {
    /// Seconds of play since the start, and since the last frame (0 while paused).
    public var time: Double = 0, dt: Float = 0
    public var camera = CameraState()
    public var conditions = Conditions()
    public var planes: [PlaneInstance] = []
    public var tracers: [TracerInstance] = []
    public var bodies: [BodyInstance] = []
    public var ground: [GroundInstance] = []
    /// Only those that start in this frame.
    public var puffs: [Puff] = []
    public var sounds: [SoundEvent] = []
    /// Bombs that have gone off in this frame: where, and how large (m).
    public var blasts: [(at: Vec3, size: Float)] = []
    /// The edge of the area, drawn as a faint wall when near: metres from the centre.
    public var fence: Float = 0
    public var hud = HUDState()
    public init() {}
}
