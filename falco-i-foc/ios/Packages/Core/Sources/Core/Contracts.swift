// Who does what. Each package implements one of these and knows nothing about the others.
import CoreGraphics
import Metal
import simd

/// Height of the ground (Terrain package). Safe to call from any thread, many times per frame.
public protocol Ground: AnyObject, Sendable {
    /// Metres above the sea; nil = not loaded yet. The sea is at 0 or a little below.
    func height(_ x: Float, _ y: Float) -> Float?
}

/// One vertex of the terrain, 32 bytes. Positions are relative to the tile's `origin`.
public struct TerrainVertex {
    public var px: Float, py: Float, pz: Float
    public var nx: Float, ny: Float, nz: Float
    /// In the tile's picture, 0..1, v down.
    public var u: Float, v: Float
    public init(position p: Vec3, normal n: Vec3, uv: Vec2) { px = p.x; py = p.y; pz = p.z; nx = n.x; ny = n.y; nz = n.z; u = uv.x; v = uv.y }
}
public struct TerrainTile {
    public var id: UInt64
    public var origin: Vec3
    public var vertices: MTLBuffer
    /// UInt16 triangles; includes skirts that hide the cracks between tiles.
    public var indices: MTLBuffer
    public var indexCount: Int
    /// sRGB, with mipmaps. nil = the photo is still missing: draw it green-grey.
    public var texture: MTLTexture?
    /// If the photo is of a larger tile: uv * scale + offset.
    public var uvScale: Vec2, uvOffset: Vec2
    public var boundsMin: Vec3, boundsMax: Vec3
    public init(id: UInt64, origin: Vec3, vertices: MTLBuffer, indices: MTLBuffer, indexCount: Int, texture: MTLTexture?, uvScale: Vec2 = [1, 1], uvOffset: Vec2 = .zero, boundsMin: Vec3, boundsMax: Vec3) {
        self.id = id; self.origin = origin; self.vertices = vertices; self.indices = indices; self.indexCount = indexCount; self.texture = texture
        self.uvScale = uvScale; self.uvOffset = uvOffset; self.boundsMin = boundsMin; self.boundsMax = boundsMax
    }
}
/// One vertex of a city, 20 bytes, relative to the piece's `origin`. The photos have the light in them: no normals.
public struct CityVertex: Sendable {
    public var px: Float, py: Float, pz: Float, u: Float, v: Float
    public init(px: Float, py: Float, pz: Float, u: Float, v: Float) { self.px = px; self.py = py; self.pz = pz; self.u = u; self.v = v }
}
/// Part of a city in 3D, drawn over the terrain.
public struct CityPiece {
    public var origin: Vec3, vertices: MTLBuffer
    /// UInt16 triangles.
    public var indices: MTLBuffer, indexCount: Int
    /// Gamma-coded values in a format without sRGB, with mipmaps.
    public var texture: MTLTexture
    /// How far it may be from the truth (m): where pieces overlap, the finer one wins.
    public var error: Float
    public init(origin: Vec3, vertices: MTLBuffer, indices: MTLBuffer, indexCount: Int, texture: MTLTexture, error: Float) {
        self.origin = origin; self.vertices = vertices; self.indices = indices; self.indexCount = indexCount; self.texture = texture; self.error = error
    }
}
/// A building of the city that is down, or on its way: what stands above an uneven bowl is gone.
public struct Ruin: Sendable, Equatable {
    public var id: Int, at: Vec2, radius: Float
    /// Heights: the ground, the roofs, and what will be left in the middle.
    public var ground: Float, top: Float, floor: Float
    public var seed: Float
    /// 0 = standing, 1 = fallen.
    public var down: Float = 0
    public init(id: Int, at: Vec2, radius: Float, ground: Float, top: Float, floor: Float, seed: Float) { self.id = id; self.at = at; self.radius = radius; self.ground = ground; self.top = top; self.floor = floor; self.seed = seed }
    /// Height of the rubble in the middle now: the floors sink faster and faster.
    public var now: Float { top + 1 + (floor - top - 1) * down * down }
    public static let most = 12
}
@MainActor public protocol TerrainSource: Ground {
    /// Once per frame. Never waits: loads in the background.
    func update(camera: CameraState, viewport: CGSize)
    /// What to draw now, without holes or overlaps, already culled.
    var visible: [TerrainTile] { get }
    /// 0..1: how much of what is needed around the start has arrived.
    var progress: Float { get }
    var isOffline: Bool { get }
    /// Buildings in 3D, already culled; the terrain below them is drawn a little further back.
    var city: [CityPiece] { get }
    var ruins: [Ruin] { get }
    /// The finest parts of the city there are where a building is coming down, whether or not anyone looks.
    func pieces(of ruin: Ruin) -> [CityPiece]
}
extension TerrainSource {
    public var city: [CityPiece] { [] }
    public var ruins: [Ruin] { [] }
    public func pieces(of ruin: Ruin) -> [CityPiece] { [] }
}

/// One vertex of a model, 32 bytes; body frame.
public struct ModelVertex {
    public var px: Float, py: Float, pz: Float
    public var nx: Float, ny: Float, nz: Float
    public var u: Float, v: Float
    public init(position p: Vec3, normal n: Vec3, uv: Vec2) { px = p.x; py = p.y; pz = p.z; nx = n.x; ny = n.y; nz = n.z; u = uv.x; v = uv.y }
}
public struct ModelPart: Sendable {
    public enum Motion: Sendable, Equatable {
        case fixed
        /// Spins about `axis` through `pivot`; engine number.
        case propeller(Int)
        /// The same, as a see-through disc drawn when it is turning fast.
        case propellerDisc(Int)
        /// Turn about `axis` through `pivot`, up to `maxAngle` radians at full stick (positive = nose up, roll right, nose right).
        case elevator, aileronL, aileronR, rudder
        /// Skin of an airship over a gas cell; hidden once burnt.
        case cell(Int)
    }
    public var motion: Motion
    /// Comes off with this section.
    public var section: Section?
    public var pivot: Vec3 = .zero, axis: Vec3 = [1, 0, 0], maxAngle: Float = 0
    public var vertices: [ModelVertex], indices: [UInt32]
    /// Uses the livery texture; otherwise `color` (linear).
    public var textured: Bool
    public var color: Vec3
    public var roughness: Float, metallic: Float, opacity: Float
    public init(motion: Motion = .fixed, section: Section? = nil, vertices: [ModelVertex], indices: [UInt32], textured: Bool, color: Vec3 = [1, 1, 1], roughness: Float = 0.6, metallic: Float = 0, opacity: Float = 1) {
        self.motion = motion; self.section = section; self.vertices = vertices; self.indices = indices; self.textured = textured
        self.color = color; self.roughness = roughness; self.metallic = metallic; self.opacity = opacity
    }
}
extension ModelVertex: Sendable {}
public struct Model: Sendable {
    public var parts: [ModelPart]
    /// A simple version for far away, about 300 triangles, all `.fixed`.
    public var far: [ModelPart]
    public var livery: CGImage?
    /// The pilot's eyes, muzzles and exhausts, body frame.
    public var eye: Vec3, exhausts: [Vec3]
    public init(parts: [ModelPart], far: [ModelPart], livery: CGImage?, eye: Vec3, exhausts: [Vec3]) {
        self.parts = parts; self.far = far; self.livery = livery; self.eye = eye; self.exhausts = exhausts
    }
}
/// Models package. Slow (tens of ms): call from the background and keep the result.
public protocol ModelSource: Sendable {
    func model(_ plane: PlaneID, paint: Paint) -> Model
    /// Everything that isn't an aircraft in flight: missiles, bombs, ships, lorries... `side` where it matters.
    func model(_ kind: GroundInstance.Kind, side: Side) -> Model
    func missile() -> Model
    func bomb() -> Model
    /// A gun of the battery: what turns, and the barrel, whose origin is 2 m above the floor. And the machine gun, from the eyes of who fires it.
    func heavyGun() -> (mount: Model, barrel: Model)
    func machineGun() -> Model
}

/// Render package.
@MainActor public protocol SceneRenderer: AnyObject {
    /// Draws into a drawable of a CAMetalLayer. `quality` 0.5...1 scales the resolution of the 3D picture.
    func draw(_ frame: Frame, terrain: TerrainSource?, to texture: MTLTexture, commands: MTLCommandBuffer)
    /// Loads these models in the background, before the battle.
    func prepare(_ planes: [(PlaneID, Paint)]) async
    /// The player has changed their own paint: what was made with it is no longer good.
    func repaint()
    var quality: Float { get set }
}

/// Sim package: one game from start to end.
@MainActor public protocol GameSession: AnyObject {
    /// Advances the game; `dt` is real seconds, and is cut into fixed steps inside. Returns what to show.
    func advance(_ dt: Float, input: PlayerInput) -> Frame
    var paused: Bool { get set }
    /// Between waves: up to three to choose from. The game waits until `choose`.
    var offer: [UpgradeInfo]? { get }
    func choose(_ upgrade: UpgradeInfo)
    /// Set once, at the end.
    var result: GameResult? { get }
}

/// Sim package: what is kept between games.
@MainActor public protocol CareerStore: AnyObject {
    var points: Int { get }
    var medals: Set<String> { get }
    var paint: Paint { get set }
    /// What `Paint.own` looks like.
    var own: OwnPaint { get set }
    /// Medals still missing for an emblem or a pattern of it; 0 = it can be used.
    func missing(sticker: String) -> Int
    func isUnlocked(_ plane: PlaneID) -> Bool
    func isUnlocked(_ paint: Paint) -> Bool
    func best(_ battle: String) -> Int
    var campaign: Campaign { get }
    func restartCampaign()
    /// Today's challenge, the same for everyone.
    var daily: (battle: Battle, choice: GameChoice, done: Bool) { get }
}

/// Audio package.
@MainActor public protocol GameAudio: AnyObject {
    /// 0..1
    var effectsVolume: Float { get set }
    var musicVolume: Float { get set }
    /// Once per frame while playing; nil in the menu (only music).
    func update(_ frame: Frame?)
    func pause()
    func resume()
}
