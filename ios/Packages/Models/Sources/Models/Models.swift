// The models of the game, all built by code. Everything in the body frame of Core/Frame.swift.
import Core
import CoreGraphics
import Foundation

/// Makes the models. Slow (tens of ms each): call it from the background, from as many threads as you like, and keep the result.
public final class Hangar: ModelSource {
    /// Width in pixels of the paint of fighters, and of bombers, bosses and parked aircraft. The height is 1.5625 times the width.
    public let fighterTexture: Int, largeTexture: Int
    /// The mesh of an aircraft is the same in every paint.
    private struct Built: Sendable { var parts: [ModelPart], far: [ModelPart], eye: Vec3, exhausts: [Vec3], exported = false }
    private let lock = NSLock()
    nonisolated(unsafe) private var built: [PlaneID: Built] = [:]

    public init(fighterTexture: Int = 2048, largeTexture: Int = 1024) {
        self.fighterTexture = min(2048, max(256, fighterTexture)); self.largeTexture = min(2048, max(256, largeTexture))
    }

    public func model(_ plane: PlaneID, paint: Paint) -> Model {
        if plane.spec.hull != nil { return Airship(plane).model(paint, width: 2048) }
        let shape = Shape.all[plane]!, livery = Livery(shape, paint), b = mesh(shape, livery)
        let width = shape.id.spec.span > 17 ? largeTexture : fighterTexture
        // The two sorts of paint aren't laid out alike: a model takes its own. Without the file for a colour, the squadron's.
        let own: CGImage? = paint == .own || paint == .mates ? OwnCoat.image(plane, OwnPaint.current, number: paint == .own, width: width) : nil
        let picture = own ?? (b.exported ? Exported.paint(plane, paint, width: width) ?? Exported.paint(plane, plane.spec.side == .nat ? .red : .blue, width: width) : livery.image(width: width))
        return Model(parts: b.parts, far: b.far, livery: picture, eye: b.eye, exhausts: b.exhausts)
    }
    private func mesh(_ shape: Shape, _ livery: Livery) -> Built {
        if let b = lock.withLock({ built[shape.id] }) { return b }
        let p = PlaneBuilder(shape, livery), b: Built
        if let e = Exported(shape.id) { b = Built(parts: e.parts, far: e.far, eye: e.eye, exhausts: p.exhausts, exported: true) } else { b = Built(parts: p.parts, far: PlaneBuilder.far(shape, livery).parts, eye: p.eye, exhausts: p.exhausts) }
        lock.withLock { built[shape.id] = b }
        return b
    }

    public func model(_ kind: GroundInstance.Kind, side: Side) -> Model {
        switch kind {
        case .truck: Objects.truck()
        case .gun: Objects.gun()
        case .boat: Objects.boat(side)
        case .positions: Objects.trench()
        case .ship: Objects.ship()
        case .camp: Objects.camp()
        case .airfield: Objects.airfield(0)
        case .station: Objects.station()
        case .searchlight: Objects.searchlight()
        case .parked(let plane): Objects.parked(plane, side, width: largeTexture)
        case .bridge(let length, let gaps): Objects.bridge(length, gaps)
        case .suspension(let broken): Objects.suspension(broken)
        case .battery: Objects.pit()
        case .platform: Objects.platform()
        }
    }
    /// The three things on an airfield: 0 = hangars, 1 = control tower, 2 = fuel and crates.
    public func airfield(_ index: Int) -> Model { Objects.airfield(index) }

    public func missile() -> Model { Objects.missile() }
    public func bomb() -> Model { Objects.bomb() }
    public func heavyGun() -> (mount: Model, barrel: Model) { (Objects.carriage(), Objects.barrel()) }
    public func machineGun() -> Model { Objects.machineGun() }
}
