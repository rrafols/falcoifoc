// Homing missiles (combat/src/missiles.ts): they chase the aircraft they were fired at and explode next to it.
import Core
import Foundation
import simd

/// What a missile can chase.
enum Prey { case plane(Plane, Boss.Part?), below(Target) }

final class Missiles {
    struct Missile {
        var pos: Vec3, was: Vec3, dir: Vec3, speed: Float, life: Float
        var by: Plane, target: Prey?
    }
    private(set) var list: [Missile] = []
    private let topSpeed: Float = 330, turning: Float = 2.6, fuse: Float = 7 // m/s, rad/s, m
    private let effects: Effects, dice: Dice

    init(_ effects: Effects, _ dice: Dice) { self.effects = effects; self.dice = dice }

    func fire(_ by: Plane, _ target: Prey?) {
        let side: Float = list.count % 2 == 1 ? 1 : -1
        let pos = by.pos + by.left * (side * by.spec.span * 0.22) - by.up * 0.7 + by.fwd
        list.append(Missile(pos: pos, was: pos, dir: by.fwd, speed: by.speed + 40, life: 6, by: by, target: target))
    }

    /// Returns those that have hit.
    func step(_ dt: Float, agility: Float, ground: (Float, Float) -> Float?) -> [(prey: Prey, by: Plane, at: Vec3)] {
        var hits: [(prey: Prey, by: Plane, at: Vec3)] = []
        for i in list.indices.reversed() {
            var m = list[i]
            m.life -= dt
            m.speed = min(topSpeed, m.speed + 220 * dt)
            m.was = m.pos
            var near = Float.infinity, reach: Float = 0, goal: Vec3?, vel = Vec3.zero
            switch m.target {
            case .plane(let p, let part) where p.alive:
                goal = part.map { p.pos + p.quat.act($0.at) } ?? p.pos
                vel = p.vel
                reach = part.map { $0.radius + 3 } ?? fuse + p.spec.length * 0.25
            case .below(let q) where q.hp > 0:
                goal = q.pos
                vel = q.vel
                reach = fuse + 14 * 0.25
            default: break
            }
            if let goal {
                near = distance(goal, m.pos)
                let want = (goal + vel * (near / m.speed) - m.pos).unit, off = angle(m.dir, want), axis = cross(m.dir, want)
                if off > 1e-3 && length_squared(axis) > 1e-10 { m.dir = rotate(m.dir, about: axis.unit, by: min(off, turning * agility * dt)).unit }
            }
            m.pos += m.dir * (m.speed * dt)
            for _ in 0..<2 { effects.puff(m.pos - m.dir * (1.5 + dice() * m.speed * dt), size: 0.7, grow: 1.6, life: 1.5, color: [0.85, 0.85, 0.86], alpha: 0.5, drag: 1, spread: 0.1, speed: 0.5) }
            let hit = near < reach + m.speed * dt * 0.5, g = ground(m.pos.x, m.pos.y)
            if !hit && m.life > 0 && m.pos.z > g ?? -.infinity {
                list[i] = m
                continue
            }
            effects.explosion(m.pos, 6, ground: false)
            if hit, let prey = m.target { hits.append((prey, m.by, m.pos)) }
            list.remove(at: i)
        }
        return hits
    }
}
