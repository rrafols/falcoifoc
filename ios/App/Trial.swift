#if DEBUG
// Only in builds for development: starts a battle at once and flies it by itself, to look at the game in the simulator.
//   -battle barcelona [-plane spitfire] [-weather storm] [-time night] [-realistic YES] [-passing YES] [-paint own] [-holes YES] [-ruins YES: watches a building fall] [-pilot YES] [-log YES] [-measure YES: time of each pass on the GPU, ms] [-tour YES: low over the middle instead of fighting]
import Core
import Foundation
import GameUI
import QuartzCore
import Render
import Terrain
import simd

@MainActor final class Trial {
    let choice: GameChoice?, flies: Bool
    private let logs: Bool, tours: Bool
    let measures: Bool
    /// -page battle|aircraft|medals|settings: straight to the menu.
    let page: MenuPage?
    private var since: CFTimeInterval = 0, frames = 0, worst = 0.0

    init() {
        let d = UserDefaults.standard
        tours = d.bool(forKey: "tour")
        flies = d.bool(forKey: "pilot") || tours
        logs = d.bool(forKey: "log")
        page = MenuPage(rawValue: d.string(forKey: "page") ?? "")
        measures = d.bool(forKey: "measure")
        guard let battle = d.string(forKey: "battle") else { choice = nil; return }
        var c = GameChoice(battle: battle, plane: PlaneID(rawValue: d.string(forKey: "plane") ?? "") ?? .spitfire)
        c.weather = WeatherID(rawValue: d.string(forKey: "weather") ?? "") ?? .sunny
        c.time = TimeOfDay(rawValue: d.string(forKey: "time") ?? "") ?? .day
        c.realistic = d.bool(forKey: "realistic")
        c.passing = d.bool(forKey: "passing")
        c.paint = Paint(rawValue: d.string(forKey: "paint") ?? "") ?? .blue
        choice = c
    }

    /// -holes YES: the player's aircraft full of them.
    func riddle(_ f: inout Frame) {
        guard UserDefaults.standard.bool(forKey: "holes"), let i = f.planes.firstIndex(where: \.isPlayer) else { return }
        let s = f.planes[i].plane.spec
        f.planes[i].hits = (0..<22).map { k in
            let a = Float(k * 37 % 23) / 23, b = Float(k * 17 % 19) / 19, wing = k % 3 != 0
            let at = wing ? Vec3(-0.1 - b * s.area / s.span * 0.6, (k % 2 == 0 ? 1 : -1) * s.span * (0.1 + 0.33 * a), 0) : Vec3(s.length * (0.25 - 0.65 * a), 0, 0)
            return Hit(id: 900_000 + k, at: at, way: simd_normalize(Vec3(-0.3, 0.1, k % 4 == 0 ? 1 : -1)), size: k % 3 == 1 ? 0.34 : 0.22, burnt: true)
        }
    }

    private var bombed = 0.0, seen: Vec3?
    /// Looks at one building all the time, and brings it down after 12 s.
    func bomb(_ f: inout Frame, _ t: StreamedTerrain) {
        guard UserDefaults.standard.bool(forKey: "ruins"), f.time > 4 else { return }
        if seen == nil {
            for r in stride(from: Float(0), to: 400, by: 7) { for k in 0..<12 {
                let a = Float(k) * 0.52, x = f.camera.position.x + r * cosf(a), y = f.camera.position.y + r * sinf(a)
                if seen == nil, let z = t.height(x, y), z > 32, z < 60, let q = t.height(x + 9, y), abs(q - z) < 2, let w = t.height(x, y + 9), abs(w - z) < 2 { seen = Vec3(x, y, z) }
            } }
        }
        guard let at = seen else { return }
        let from = simd_normalize(Vec3(0.8, -0.6, 0.62)), side = simd_normalize(simd_cross(Vec3(0, 0, 1), from))
        f.camera.position = at + from * 150
        f.camera.orientation = Quat(simd_float3x3(side, simd_cross(from, side), from))
        if bombed == 0, f.time > 12 { bombed = f.time; f.blasts.append((at, 28)) }
    }

    /// Turns to the nearest enemy and shoots when it is in front.
    func input(_ f: Frame) -> PlayerInput {
        var i = PlayerInput()
        guard let me = f.planes.first(where: \.isPlayer) else { return i }
        if tours {
            let a = atan2f(me.position.y - 1300, me.position.x + 700) + 0.6, to = Vec3(-700 + 700 * cosf(a), 1300 + 700 * sinf(a), 210) - me.position
            let nose = me.orientation.act(Vec3(1, 0, 0)), right = simd_normalize(simd_cross(nose, Vec3(0, 0, 1))), d = simd_normalize(to)
            i.roll = max(-1, min(1, simd_dot(d, right) * 2 + (simd_dot(d, nose) < 0 ? 1 : 0)))
            i.pitch = max(-1, min(1, (d.z - nose.z) * 3))
            return i
        }
        let foes = f.planes.filter { $0.side != me.side && $0.damage < 1 }
        guard let foe = foes.min(by: { simd_distance($0.position, me.position) < simd_distance($1.position, me.position) }) else { return i }
        let to = (f.hud.lead ?? foe.position) - me.position, far = simd_length(to), d = to / max(far, 1), nose = me.orientation.act(Vec3(1, 0, 0))
        let right = simd_normalize(simd_cross(nose, Vec3(0, 0, 1)))
        let off = acosf(min(1, max(-1, simd_dot(d, nose))))
        i.roll = max(-1, min(1, simd_dot(d, right) * 3 + (simd_dot(d, nose) < 0 ? 1 : 0)))
        i.pitch = max(-1, min(1, (d.z - nose.z) * 3))
        i.fire = off < 0.08 && far < 700
        i.missile = f.hud.lock != nil && Int(f.time * 60) % 240 == 0
        return i
    }

    func log(_ now: CFTimeInterval, _ dt: Double, _ r: Renderer, _ t: StreamedTerrain, _ f: Frame) {
        if measures, !r.measures { r.measures = true }
        guard logs else { return }
        frames += 1
        worst = max(worst, dt)
        guard now - since > 2 else { return }
        if since > 0 { NSLog("TRIAL %.0f fps worst %.0f ms quality %.2f cpu %.1f ms tiles %d city %d/%.0f MB planes %d+%d wave %d score %d kills %d lives %d alt %.0f time %.0f ruins %@", Double(frames) / (now - since), worst * 1000, r.quality, r.stats.cpu, r.stats.tiles, t.city.count, Double(t.town?.stats.bytes ?? 0) / 1e6, r.stats.planesNear, r.stats.planesFar, f.hud.wave, f.hud.score, f.hud.kills, f.hud.lives, f.hud.altitude, f.time, t.ruins.map { String(format: "%.0f,%.0f r%.0f %.0f-%.0f/%.0f %.1f", $0.at.x - f.camera.position.x, $0.at.y - f.camera.position.y, $0.radius, $0.ground, $0.floor, $0.top, $0.down) }.joined(separator: " ")) }
        if measures, since > 0 { NSLog("%@", "TRIAL passes " + r.passTimes.sorted { $0.value > $1.value }.map { String(format: "%@ %.2f", $0.key, $0.value) }.joined(separator: ", ")) }
        since = now; frames = 0; worst = 0
    }
}
#endif
