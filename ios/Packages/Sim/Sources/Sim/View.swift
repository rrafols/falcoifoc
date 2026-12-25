// Where the picture is taken from: behind the aircraft, from its cockpit or turret, and round the last aircraft shot down.
import Core
import Foundation
import simd

/// A camera at a point that looks along a direction.
func looking(_ from: Vec3, along dir: Vec3, up: Vec3) -> Quat {
    let z = -dir.unit
    var x = cross(up, z)
    if length_squared(x) < 1e-8 { x = cross(abs(z.z) > 0.9 ? Vec3(1, 0, 0) : UP, z) }
    x = x.unit
    return Quat(simd_float3x3(x, cross(z, x), z)).normalized
}

/// The kill camera (combat/src/killcam.ts): slow motion round the aircraft whose fall ended the wave or the game. Only then:
/// in the middle of a fight it would stop the action. Meanwhile the player's aircraft flies itself, and nothing can happen to it.
struct KillCam {
    /// How fast time passes meanwhile.
    static let SLOW: Float = 0.32
    private(set) var victim: Plane?
    private var age: Float = 0, left: Float = 0, angle: Float = 0, focus = Vec3.zero

    var active: Bool { victim != nil }
    /// The player may still be firing.
    var skippable: Bool { age > 0.5 }

    mutating func start(_ p: Plane, from: Vec3, _ ground: (Float, Float) -> Float?) {
        victim = p
        age = 0
        left = 3.2 // s, of the player's time
        focus = p.pos
        // From the player's side, or else from the first one that isn't inside a mountain.
        let first = atan2(from.y - p.pos.y, from.x - p.pos.x) - 0.5
        for i in 0..<8 {
            angle = first + Float(i) * 0.8
            let at = eye(p)
            if let g = ground(at.x, at.y), g + 4 >= at.z { continue }
            return
        }
        angle = first
    }
    private func eye(_ p: Plane) -> Vec3 {
        let s = p.spec, size = s.hull.map { $0.half * 2.6 } ?? max(s.span, s.length) * 1.9 + 6, d = size * (1.25 - 0.1 * age)
        return focus + Vec3(cos(angle) * d, sin(angle) * d, size * 0.38)
    }
    /// `dt` of the player's time. Tells whether it is over.
    mutating func update(_ dt: Float) -> Bool {
        guard let victim else { return true }
        age += dt
        angle += dt * 0.32
        left -= dt
        if victim.state == .gone { left = min(left, 1) }
        return left <= 0
    }
    /// `blend`: how far between the last two steps.
    mutating func place(_ blend: Float, _ ground: (Float, Float) -> Float?) -> CameraState {
        guard let victim else { return CameraState() }
        if victim.state != .gone { focus = mix(victim.wasPos, victim.pos, t: blend) }
        var at = eye(victim)
        if let g = ground(at.x, at.y) { at.z = max(at.z, g + 3) }
        return CameraState(position: at, orientation: looking(at, along: focus - at, up: UP), fov: rad(46))
    }
    mutating func stop() { victim = nil }
}

/// The camera that follows the player.
struct Follower {
    private(set) var dir = Vec3(1, 0, 0)
    private var up = UP, fov = rad(62)
    /// Turns the camera's frame to look forward from a body.
    private static let eyeTurn = Quat(simd_float3x3([0, -1, 0], [0, 0, 1], [-1, 0, 0]))

    mutating func face(_ look: Vec3) { dir = look }

    /// `look` = where the player wants to go, or looks; `aside` = they are looking elsewhere.
    mutating func place(_ dt: Float, _ me: Plane, at pos: Vec3, _ q: Quat, look: Vec3, aside: Bool, cockpit: Bool, gunner: Bool, dice: Dice, _ ground: (Float, Float) -> Float?) -> CameraState {
        let toward = dir + (look - dir) * ease(dt, me.alive ? 9 : 2)
        dir = length_squared(toward) > 1e-4 ? toward.unit : look
        let top = q.act(UP)
        fov += (rad(62 + 7 * smoothstep(me.speed, me.spec.vmax * 0.8, me.spec.vne)) - fov) * ease(dt, 10)
        var shake: Float = 0
        if me.alive && dt > 0 {
            shake = me.controls.fire ? 0.05 : me.boosting ? 0.04 : 0
            if me.real { shake = (me.controls.fire && me.ammo > 0 ? 0.05 : 0) + 0.035 * smoothstep(me.speed, me.spec.vne * 0.8, me.spec.vne) + (me.load > 5 ? 0.02 : 0) + 0.12 * me.stall }
        }
        var out = CameraState(fov: fov)
        if gunner && me.alive && !cockpit {
            // Standing in the hatch.
            let hatch = me.spec.turrets.first?.at ?? .zero
            up = (up + (top - up) * ease(dt, 6)).unit
            dir = look
            out.position = q.act(hatch) + pos + top * 0.85
            out.orientation = looking(out.position, along: look, up: up)
        } else if cockpit && me.alive && !gunner {
            out.position = q.act(Shape.eye(me.spec.id)) + pos
            out.orientation = aside ? looking(out.position, along: dir, up: top) : q * Follower.eyeTurn
        } else {
            let size = me.spec.length, away = me.alive ? size * 2.1 : size * 4
            // The horizon tilts a little with the aircraft.
            up = (up + ((UP + top * 0.35).unit - up) * ease(dt, 5)).unit
            out.position = pos - dir * away + up * (size * 0.5)
            if let g = ground(out.position.x, out.position.y) { out.position.z = max(out.position.z, g + 2) }
            out.orientation = looking(out.position, along: pos + up * (size * 0.5) + dir * 400 - out.position, up: up)
        }
        if shake > 0 { out.position += Vec3(dice() - 0.5, 0, dice() - 0.5) * shake }
        return out
    }
}
