// The last aircraft that the player shot down, seen again (combat/src/replay.ts), and the camera that goes round it or round the
// player for photos. A frame is all there is to see at one moment, so the last seconds of them are the recording.
import Core
import Foundation
import simd

@MainActor public final class Recorder {
    /// Seconds before and after the aircraft goes down.
    static let before = 5.0, after = 3.5
    private var last: [Frame] = [], whole: Set<Int> = [], pending: (victim: Int, at: Double)?, kills = 0
    /// The last one, once its seconds are over.
    public private(set) var clip: Clip?
    public struct Clip: Sendable { public var frames: [Frame], victim: Int, kill: Double }
    public init() {}

    public func note(_ f: Frame) {
        guard f.dt > 0 else { return }
        last.append(f)
        // Not one by one: taking the first away moves all the others.
        if let first = last.first, f.time - first.time > Self.before + Self.after + 2 { let i = last.firstIndex { f.time - $0.time < Self.before + Self.after } ?? 0; last.removeFirst(i) }
        let me = f.planes.first(where: \.isPlayer)
        if f.hud.kills > kills, let me {
            let fallen = f.planes.filter { !$0.isPlayer && $0.side != me.side && $0.damage >= 1 && whole.contains($0.id) }
            if let v = fallen.min(by: { simd_distance($0.position, me.position) < simd_distance($1.position, me.position) }) { finish(); pending = (v.id, f.time) }
        }
        kills = f.hud.kills
        whole.removeAll(keepingCapacity: true)
        for p in f.planes where p.damage < 1 { whole.insert(p.id) }
        if let p = pending, f.time > p.at + Self.after { finish() }
    }
    /// The battle is over, or another one goes down: what there is of the last one will do.
    public func finish() {
        guard let p = pending else { return }
        pending = nil
        let some = last.filter { $0.time > p.at - Self.before && $0.time < p.at + Self.after }
        if some.count > 30 { clip = Clip(frames: some, victim: p.victim, kill: p.at) }
    }
}

/// Plays a clip in slow motion, or holds one frame still, with a camera that the fingers move.
@MainActor public final class Studio {
    public let isReplay: Bool
    private let frames: [Frame], centre: Int, kill: Double, ground: Ground
    private var at: Double, shown: Double = 0, seen = -1, middle: Vec3
    /// Radians round the aircraft and above it, and metres away.
    private var azimuth: Float, height: Float = 0.22, away: Float
    public var playing = true

    /// The aircraft of the player, now.
    public init?(photo f: Frame, ground: Ground) {
        guard let me = f.planes.first(where: \.isPlayer) else { return nil }
        isReplay = false; frames = [f]; centre = me.id; kill = f.time; at = f.time; self.ground = ground; middle = me.position
        let ahead = me.orientation.act(Vec3(1, 0, 0))
        azimuth = atan2f(ahead.y, ahead.x) + 0.7
        away = max(me.plane.spec.span, me.plane.spec.length) * 1.7
    }
    public init?(_ clip: Recorder.Clip, ground: Ground) {
        guard let first = clip.frames.first, let v = clip.frames.lazy.compactMap({ $0.planes.first { $0.id == clip.victim } }).first else { return nil }
        isReplay = true; frames = clip.frames; centre = clip.victim; kill = clip.kill; at = first.time; self.ground = ground; middle = v.position
        // From the side, so that the one who shoots is in sight too.
        let me = first.planes.first(where: \.isPlayer)?.position ?? v.position + Vec3(1, 0, 0), to = v.position - me
        azimuth = atan2f(to.y, to.x) + 2.2
        away = max(v.plane.spec.span, v.plane.spec.length) * 2.6
    }

    /// By a finger: points across the screen. `scale`: of a pinch, since the last time.
    public func turn(_ dx: Float, _ dy: Float, scale: Float = 1) {
        azimuth -= dx * 0.006
        height = min(1.45, max(-1.2, height + dy * 0.005))
        away = min(400, max(7, away / max(0.2, scale)))
    }

    public func advance(_ dt: Float) -> Frame {
        if isReplay, playing, dt > 0 {
            // Slower round the moment itself.
            let speed = 0.3 + 0.7 * min(1, max(0, abs(at - kill) - 0.8) / 1.5)
            at += Double(dt) * speed
            if at > frames.last!.time { at = frames.first!.time; seen = -1; shown = 0 }
        }
        var i = max(0, seen)
        while i + 1 < frames.count, frames[i + 1].time <= at { i += 1 }
        var f = frames[i]
        let next = i + 1 < frames.count ? frames[i + 1] : nil, part = next.map { Float((at - f.time) / max(1e-6, $0.time - f.time)) } ?? 0, ahead = part * (next.map { Float($0.time - f.time) } ?? 0)
        if let next, part > 0 {
            for k in f.planes.indices {
                guard let n = next.planes.indices.contains(k) && next.planes[k].id == f.planes[k].id ? next.planes[k] : next.planes.first(where: { $0.id == f.planes[k].id }) else { continue }
                f.planes[k].position = simd_mix(f.planes[k].position, n.position, Vec3(repeating: part))
                f.planes[k].orientation = simd_slerp(f.planes[k].orientation, n.orientation, part)
            }
            if next.bodies.count == f.bodies.count { for k in f.bodies.indices where simd_distance(f.bodies[k].position, next.bodies[k].position) < 40 {
                f.bodies[k].position = simd_mix(f.bodies[k].position, next.bodies[k].position, Vec3(repeating: part))
                f.bodies[k].orientation = simd_slerp(f.bodies[k].orientation, next.bodies[k].orientation, part)
            } }
        }
        for k in f.tracers.indices { f.tracers[k].position += f.tracers[k].velocity * ahead }
        // Smoke that began in the frames that have gone by since the last time, once.
        f.puffs = []; f.sounds = []
        if isReplay, i > seen { for k in (seen + 1)...i { f.puffs += frames[k].puffs } }
        let begins = seen < 0
        seen = i
        for k in f.planes.indices { f.planes[k].hidden = false }
        f.dt = isReplay ? Float(max(0, at - (begins ? at : shown))) : 0
        shown = at
        f.time = at
        f.hud = HUDState()
        f.fence = 0
        if let v = f.planes.first(where: { $0.id == centre }) { middle = v.position }
        f.camera = camera
        return f
    }

    private var camera: CameraState {
        let out = Vec3(cosf(azimuth) * cosf(height), sinf(azimuth) * cosf(height), sinf(height))
        var eye = middle + out * away
        if let g = ground.height(eye.x, eye.y) { eye.z = max(eye.z, g + 3) }
        let look = simd_normalize(middle - eye), right = simd_normalize(simd_cross(look, Vec3(0, 0, 1))), up = simd_cross(right, look)
        return CameraState(position: eye, orientation: Quat(simd_float3x3(right, up, -look)), fov: 0.75)
    }
}
