// The anti-aircraft battery the player can serve (combat/src/post.ts): four 105 mm guns in their pits round a platform with a
// machine gun. All of them point where the player looks; the shells burst by themselves near aircraft.
import Core
import Foundation
import simd

let SHELL = (speed: Float(850), reach: Float(4300), radius: Float(46), damage: Float(62))
/// Guns of a battery.
let BATTERY = 4

final class Post {
    /// Height of the player's eyes over the ground, m.
    static let EYE: Float = 4.2
    /// s between two shots of the battery with all its guns.
    private static let EVERY: Float = 0.8
    struct Gun { var at: Vec3, turn: Float, rise: Float = 0, kick: Float = 0 }
    struct Shell { var pos: Vec3, vel: Vec3, fuse: Float, near: Float = .infinity }

    let at: Vec2
    private(set) var guns: [Gun], shells: [Shell] = []
    /// Where the player stands.
    private(set) var eye: Vec3
    private var wait: Float = 0, next = 0, placed = false
    private let ground: (Float, Float) -> Float?, effects: Effects

    init(_ at: Vec2, _ effects: Effects, _ ground: @escaping (Float, Float) -> Float?) {
        self.at = at; self.effects = effects; self.ground = ground
        eye = [at.x, at.y, Post.EYE]
        guns = (0..<BATTERY).map { i in
            let a = Float.pi / 4 + Float(i) * .pi / 2
            return Gun(at: [at.x + cos(a) * 13.5, at.y + sin(a) * 13.5, 0], turn: a)
        }
        settle(1)
    }
    /// On the ground, which sharpens as it loads.
    private func settle(_ k: Float) {
        guard let g = ground(at.x, at.y) else { return }
        let k = placed ? k : 1
        placed = true
        eye.z += (g + Post.EYE - eye.z) * k
        for i in guns.indices {
            // The four pits level with the hilltop, or nearly.
            let z = clamp(ground(guns[i].at.x, guns[i].at.y) ?? g, g - 3, g + 0.6) - 0.1
            guns[i].at.z += (z - guns[i].at.z) * k
        }
    }

    /// `left`: guns that still work. `aim` nil: nobody at the guns. Returns where shells have burst, and from where one has been fired.
    func step(_ dt: Float, aim: Vec3?, heavy: Vec3?, left: Int, haste: Float, enemies: [Plane], radius: Float) -> (bursts: [Vec3], fired: Vec3?) {
        settle(1 - exp(-dt * 2))
        if let aim {
            let to = atan2(aim.y, aim.x), up = max(-0.04, asin(clamp(aim.z, -1, 1))), k = 1 - exp(-dt * 9)
            for i in guns.indices {
                guns[i].turn += remainder(to - guns[i].turn, 2 * .pi) * k
                guns[i].rise += (up - guns[i].rise) * k
            }
        }
        for i in guns.indices { guns[i].kick = max(0, guns[i].kick - dt * 2.2) }
        wait = max(0, wait - dt)
        var bursts: [Vec3] = [], fired: Vec3?
        if let heavy, wait <= 0 { fired = fire(heavy, left, haste, enemies) }
        for i in shells.indices { if let at = fly(&shells[i], dt, enemies, radius) { bursts.append(at) } }
        shells.removeAll { $0.fuse <= 0 }
        return (bursts, fired)
    }
    static func aim(of g: Gun) -> Vec3 { Vec3(cos(g.turn) * cos(g.rise), sin(g.turn) * cos(g.rise), sin(g.rise)) }
    /// 1 = the next shot is ready.
    func loaded(_ left: Int, _ haste: Float) -> Float { clamp(1 - wait / pause(left, haste), 0, 1) }
    private func pause(_ left: Int, _ haste: Float) -> Float { (Post.EVERY + 0.13 * Float(max(0, BATTERY - left))) / haste }

    private func fire(_ dir: Vec3, _ left: Int, _ haste: Float, _ enemies: [Plane]) -> Vec3 {
        wait = pause(left, haste)
        let i = next % BATTERY
        next += 1
        guns[i].kick = 1
        let from = guns[i].at + UP * 2 + Post.aim(of: guns[i]) * 4.7
        // Set to burst at the distance of whoever is ahead.
        var far = SHELL.reach, best: Float = 0.985
        for p in enemies {
            let to = p.pos - eye, d = to.len, k = dot(to, dir) / max(d, 1)
            if k > best { best = k; far = min(SHELL.reach, d * 1.12 + 120) }
        }
        shells.append(Shell(pos: from, vel: dir * SHELL.speed, fuse: far / SHELL.speed))
        effects.puff(from, size: 1.5, grow: 9, life: 0.08, color: [1, 0.85, 0.5], alpha: 0.95, spread: 0.2)
        // Little smoke, or there would be nothing to see after a few shots.
        for k in 0..<4 { effects.puff(from + dir * (Float(k) * 0.6), dir * Float(12 - k), size: 0.5, grow: 1.6, life: 0.7, color: [0.72, 0.69, 0.64], alpha: 0.2, drag: 2.4, spread: 0.3, speed: 1.2) }
        return from
    }
    private func fly(_ s: inout Shell, _ dt: Float, _ enemies: [Plane], _ radius: Float) -> Vec3? {
        s.fuse -= dt
        s.vel.z -= G * dt
        s.pos += s.vel * dt
        effects.puff(s.pos, size: 1.1, grow: -2, life: 0.12, color: [1, 0.78, 0.4], alpha: 0.95)
        var near = Float.infinity
        for p in enemies where p.alive { near = min(near, distance(p.pos, s.pos)) }
        let g = ground(s.pos.x, s.pos.y)
        // As close as it is going to get, or on the ground.
        if (near < radius && near > s.near) || near < radius * 0.22 || (g.map { s.pos.z < $0 } ?? false) { s.fuse = 0 }
        s.near = near
        return s.fuse <= 0 ? s.pos : nil
    }
}

/// A friend with a name in the campaign.
final class CrewMember {
    let name: String, rank: Int
    var fate = PilotState.ok, kills = 0
    weak var plane: Plane?
    init(_ name: String, rank: Int) { self.name = name; self.rank = rank }
}

extension World {
    /// The player at the battery: an aircraft that isn't there and doesn't move, for everyone else to aim at.
    func manPost(_ post: Post) -> Plane {
        let p = send(.player, BLUE, .sb2, 1, post.eye, [rules.at.x, rules.at.y, 0])[0]
        p.silenced = [0, 1, 2]
        p.fixed = true
        p.speed = 0
        p.vel = .zero
        p.pos = post.eye
        return p
    }
    /// How ready the next shell is, 0..1.
    var shellReady: Float { post?.loaded(lives, loadout.mods.loading) ?? 0 }

    /// The big guns, which bend towards whoever is close to the line of sight. `me` nil: nobody at them.
    func serve(_ post: Post, _ me: Plane?, _ dt: Float) {
        let reds = enemies(of: BLUE), radius = SHELL.radius * loadout.mods.burst
        var shot: Vec3?
        if let me {
            me.pos = post.eye
            me.point(turretAim)
            if heavy && turretFree {
                shot = turretAim
                var best = cos(rad(real ? 0.6 : 1.8))
                for e in reds where e.alive && distance(e.pos, me.pos) <= SHELL.reach {
                    let lead = (turretLead(e) - me.pos).unit, off = dot(lead, turretAim)
                    if off > best { best = off; shot = lead }
                }
            }
        }
        let done = post.step(dt, aim: me == nil ? nil : turretAim, heavy: shot, left: lives, haste: me == nil ? 1 : loadout.mods.loading, enemies: reds, radius: radius)
        if let at = done.fired { sound(.cannon, at) }
        for at in done.bursts { burstShell(at, radius) }
    }
    private func burstShell(_ at: Vec3, _ radius: Float) {
        effects.flak(at)
        effects.puff(at, size: 5, grow: 30, life: 0.1, color: [1, 0.8, 0.45], alpha: 0.95)
        sound(.flak, at)
        let me = player!
        for p in planes where p.side == RED && p.alive {
            let hull = p.spec.hull, d = max(0, distance(p.pos, at) - (hull?.radius ?? p.spec.span * 0.3))
            if hull == nil && d > radius { continue }
            if let hull {
                // Along the hull, wherever it bursts.
                let to = p.quat.inverse.act(at - p.pos), off = max(0, flatLength(to.y, to.z) - hull.radius)
                if abs(to.x) > hull.half + radius || off > radius { continue }
            }
            let share = max(0, 1 - min(d, radius) / radius)
            sound(.hit, at)
            if let boss = p.boss {
                hit(boss, p.quat.inverse.act(at - p.pos), boss.parts[0].max * 0.3 * max(0.3, share), me)
                continue
            }
            let damage = SHELL.damage * loadout.mods.damage * share
            for _ in 0..<3 where p.alive { fails(p, p.harm.hit([(dice() - 0.4) * p.spec.length * 0.6, (dice() - 0.5) * p.spec.span * 0.8, 0], wing: true, damage * 0.2 / p.spec.hp), me) }
            wound(p, damage, me)
        }
    }

    // ---- The crew of the campaign ----

    /// The next pilot without an aircraft gets one. The better they are, the better they shoot and the more they take.
    func board(_ at: Vec3, _ me: Plane) {
        guard let c = crew?.first(where: { $0.fate == .ok && $0.plane?.alive != true }) else { return }
        boarding = c.name
        let p = send(.wingman, BLUE, friendly, 1, at, at + me.fwd)[0]
        boarding = nil
        c.plane = p
        p.pilot.orders.skill = 0.4 + 0.18 * Float(c.rank)
        p.spec.hp *= 1 + 0.12 * Float(c.rank)
        p.hp = p.spec.hp
    }
    /// What becomes of the pilot of an aircraft that has been shot down, and who gets the credit for one of the enemy's.
    func crewAfter(_ p: Plane, crashed: Bool) {
        guard let crew else { return }
        if p.side == RED, time - p.lastHitTime < 20, let by = p.lastHitBy { crew.first { $0.plane === by }?.kills += 1 }
        guard let c = crew.first(where: { $0.plane === p }) else { return }
        let luck = dice() + 0.05 * Float(c.rank) - (crashed ? 0.2 : 0)
        c.fate = luck > 0.52 ? .ok : luck > 0.2 ? .hurt : .lost
        news(t(c.fate == .ok ? "{name} has bailed out unhurt" : c.fate == .hurt ? "{name} is wounded" : "{name} won’t be coming back", ["name": c.name]))
    }
}
