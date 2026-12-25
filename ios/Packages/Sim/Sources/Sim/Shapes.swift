// What the simulation needs to know of the shapes of the aircraft (GameData.shapes): engines, cockpit, wings and tail.
import Core
import Foundation

struct Shape: Decodable {
    struct Engine: Decodable { var at: Vec3; var radius: Float; var pusher: Bool?, jet: Bool? }
    struct Cockpit: Decodable { var x: Float, z: Float, height: Float }
    struct Wing: Decodable { var x: Float, z: Float, chord: Float, semispan: Float }
    struct Fin: Decodable { var x: Float, z: Float, chord: Float }
    var engines: [Engine]
    var cockpit: Cockpit
    var wings: [Wing]
    var tailplane: Wing?
    var fin: Fin?

    static let all: [String: Shape] = (try? JSONDecoder().decode([String: Shape].self, from: GameData.shapes)) ?? [:]
    static func of(_ id: PlaneID) -> Shape {
        all[id.rawValue] ?? Shape(engines: [Engine(at: [2, 0, 0], radius: 0.6)], cockpit: Cockpit(x: -0.8, z: 0.5, height: 0.3), wings: [Wing(x: 1, z: 0, chord: 2, semispan: 5)])
    }

    /// The pilot's eyes (planes/coded.ts and zeppelin.ts).
    static func eye(_ id: PlaneID) -> Vec3 {
        if id.spec.hull != nil { return [52, 0, -16] }
        let c = of(id).cockpit
        return [c.x + 0.05, 0, c.z + c.height * 0.85]
    }
    /// About the middle of a section, body frame: what it tumbles round once it has come off.
    static func middle(of part: Section, _ id: PlaneID) -> Vec3 {
        let s = of(id), spec = id.spec, wing = s.wings.first
        let x = (wing?.x ?? 1) - (wing?.chord ?? 2) * 0.5, z = wing?.z ?? 0, half = wing?.semispan ?? spec.span / 2
        switch part {
        case .wingL: return [x, half * 0.55, z]
        case .wingR: return [x, -half * 0.55, z]
        case .tipL: return [x, half * 0.86, z]
        case .tipR: return [x, -half * 0.86, z]
        case .tail:
            if let t = s.tailplane { return [t.x - t.chord * 0.5, 0, t.z] }
            return [(s.fin?.x ?? -spec.length * 0.35) - (s.fin?.chord ?? 1) * 0.5, 0, s.fin?.z ?? 0.3]
        }
    }
}
