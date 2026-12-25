// A ground and a computer player for the tests.
import Core
import Foundation
import simd
@testable import Sim

final class Flat: Ground { func height(_ x: Float, _ y: Float) -> Float? { 0 } }

/// Something like each place: hills or mountains, and off Barcelona the sea.
final class Hills: Ground {
    let level: Float, sea: Bool
    init(_ rules: ArcadeRules) { level = rules.level; sea = rules.sea }
    func height(_ x: Float, _ y: Float) -> Float? {
        let shore = (y - x) * 0.7071 + 300
        if sea { return shore < 0 ? 0 : min(shore * 0.05, 30) + 60 * max(0, sin(x / 700) * sin(y / 900)) }
        let ridges = 0.5 + 0.5 * sin(x / 620 + 1) * cos(y / 540) + 0.25 * sin(x / 170) * sin(y / 210)
        return level * 0.45 + (level * 0.35) * ridges
    }
}

/// Flies the player only through PlayerInput, like a person: reads the battle, moves the stick, fires.
@MainActor struct Bot {
    var shootsWell = true
    /// Only looks.
    var idle = false
    /// Seconds between looks for another target.
    private var target: Plane?, until: Float = 0

    nonisolated init(shootsWell: Bool = true) { self.shootsWell = shootsWell }

    mutating func input(_ g: Game) -> PlayerInput {
        let w = g.world, me = w.player!
        var i = PlayerInput()
        if !me.alive || idle { return i }
        if target?.alive != true || w.time > until {
            until = w.time + 6
            target = w.planes.filter { $0.side == RED && $0.alive }.min { rate($0, me, w) < rate($1, me, w) }
        }
        var goal = Vec3(0, 0, w.rules.level), near: Float = .infinity
        if let t = target {
            goal = w.gunner ? w.turretLead(t) : leadPoint(me, w.aimPoint(t), t.vel, me.spec.guns.first?.speed ?? 800)
            near = distance(t.pos, me.pos)
        }
        if let q = w.targets.filter({ $0.hp > 0 }).min(by: { distance($0.pos, me.pos) < distance($1.pos, me.pos) }), target == nil || distance(q.pos, me.pos) < near * 0.6 {
            goal = w.rules.bombs != nil ? q.pos + UP * 160 : q.pos + UP
            near = distance(q.pos, me.pos)
            if w.rules.bombs != nil && w.bombTarget(me) != nil && !w.bombs.contains(where: { $0.by === me }) { i.missile = true }
        }
        var dir = (goal - me.pos).unit
        // Over the ground ahead.
        if !w.gunner {
            for s: Float in [0.7, 1.5, 3, 4.5, 6] {
                let g = w.ground(me.pos.x + me.vel.x * s, me.pos.y + me.vel.y * s) ?? 0, room: Float = me.real ? 130 : 45
                let rise = (g + room - me.pos.z) / (me.vel.flatLen * s + 1)
                if rise > dir.z { dir = dir.with(z: min(rise * 1.3 + 0.05, 1)).unit }
            }
        }
        let nose = w.gunner ? w.turretAim : me.fwd
        if w.post != nil && near < 3500 && dot((goal - me.pos).unit, nose) > 0.99 { i.fire = true }
        if near < 650 && dot((goal - me.pos).unit, nose) > (shootsWell ? 0.997 : 0.985) { i.fire = !me.jammed && me.heat < 0.93 }
        if me.real {
            // The stick, as the aircraft's own pilots would move it.
            let before = me.controls
            steer(me, dir, 0.9, 3)
            i.pitch = me.controls.pitch; i.roll = me.controls.roll; i.yaw = me.controls.yaw
            me.controls = before
            i.boost = me.speed < me.spec.vmax * 0.95; i.brake = me.speed > me.spec.vne * 0.85
        } else {
            let now = g.pointing, turn = atan2(now.x * dir.y - now.y * dir.x, now.x * dir.x + now.y * dir.y), up = asin(clamp(dir.z, -1, 1)) - asin(clamp(now.z, -1, 1))
            i.roll = clamp(-turn * 6, -1, 1); i.pitch = clamp(up * 6, -1, 1)
            i.boost = near > 900 && me.boost > 0.4
        }
        if w.guided && w.lock != nil && near > 250 && w.missiles > 0 && Int(w.time * 60) % 40 == 0 { i.missile = true }
        return i
    }
    private func rate(_ p: Plane, _ me: Plane, _ w: World) -> Float { distance(p.pos, me.pos) * (w.isBomber(p) ? 0.5 : 1) * (1.6 - dot((p.pos - me.pos).unit, me.fwd)) }
}
