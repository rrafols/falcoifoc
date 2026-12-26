// Computer pilots (combat/src/pilot.ts). `steer` turns the wish "point that way" into stick movements; everything
// else decides which way to point.
import Core
import Foundation
import simd

/// Sets pitch, roll and yaw to bring the nose to a direction (unit vector): banks until the lift points where the
/// path must bend, then pulls. `limit` (0..1) is how much of the possible turn to use.
func steer(_ p: Plane, _ dir: Vec3, _ limit: Float = 1, _ gain: Float = 2.2) {
    let ahead = clamp(dot(p.fwd, dir), -1, 1), angle = acos(ahead)
    var across = dir - p.fwd * ahead
    if length_squared(across) < 1e-8 { if ahead < 0 { across = p.up } } else { across = across.unit }
    // Lift wanted, in g: enough to turn at a rate proportional to the angle, plus holding against gravity.
    let turn = min(angle * gain, 2) * (p.speed / G)
    across = across * min(turn, p.spec.gMax * 1.5) + UP - p.fwd * p.fwd.z
    let ly = dot(across, p.left), lz = dot(across, p.up)
    // Small corrections downwards are pushed; big ones are rolled into.
    let roll = angle > 0.45 ? atan2(-ly, lz) : atan2(-ly, max(lz, 0.45))
    p.controls.roll = clamp(roll * 4.5 / p.spec.rollRate, -1, 1)
    let load = abs(roll) > 1.1 ? min(lz, 1) : lz
    p.controls.pitch = clamp(p.stick(for: clamp(load, -1.2, p.spec.gMax)), -1, limit)
    p.controls.yaw = clamp(-dot(p.left, dir) * 3, -1, 1)
}

/// Where to aim to hit a moving target, as a point in space.
func leadPoint(_ p: Plane, _ at: Vec3, _ vel: Vec3, _ bulletSpeed: Float) -> Vec3 {
    // Realistic: slower and slower on the way.
    let drag = p.real ? BULLET_DRAG : 0
    func fly(_ d: Float) -> Float {
        let s = d / (bulletSpeed + p.speed)
        return drag > 0 ? -log(max(0.2, 1 - drag * s)) / drag : s
    }
    var t = fly(distance(p.pos, at)), out = at
    for _ in 0..<(drag > 0 ? 3 : 2) {
        out = at + vel * t
        t = fly(distance(out, p.pos))
    }
    out.z += 0.5 * G * t * t
    return out
}

struct Orders {
    enum Role { case bomber, intercept }
    enum Attack { case dive, boss }
    var role: Role
    /// Bombers: the target. Others: where to patrol.
    var goal: Vec3
    /// nil = leads.
    var leader: Plane?
    /// Place in formation relative to the leader: back, left, up (m).
    var slot: Vec3
    var altitude: Float
    /// Bombers: level (nil), a steep dive, or a boss, which comes back again and again.
    var attack: Attack?
    /// Bosses of quick fights: nothing to bomb, `goal` is only where they are going.
    var roam = false
    /// Out of fuel, going home.
    var leaving = false
    /// 0..1: aim, use of the aircraft, attention.
    var skill: Float
}

/// How far ahead pilots look for the ground, s: real aircraft need longer to climb over it.
private let NEAR: [Float] = [0, 0.4, 0.8, 1.3, 2, 2.8, 3.8, 5], FAR: [Float] = [0, 0.4, 0.8, 1.3, 2, 2.8, 3.8, 5, 6.5, 8.5]
private let SIDES: [Float] = [-1.5, -0.75, 0, 0.75, 1.5]

final class Pilot {
    unowned let plane: Plane
    var orders: Orders
    /// Keeps the count of who is after whom right between one step and the next.
    var target: Plane? {
        didSet {
            if oldValue === target { return }
            oldValue?.chasers -= 1
            target?.chasers += 1
        }
    }
    var bombed = false
    /// Dive bombers: on the way down.
    var diving = false
    private let dice: Dice
    private var awayUntil: Float = 0, nextDrop: Float = 0, think: Float
    /// Least climb angle that clears the ground ahead, and the way around it if too steep.
    private var climb: Float = -.infinity, around: Float = 0
    private var evadeUntil: Float = 0, evadeDir = Vec3.zero, extendUntil: Float = 0, wobble: Float
    /// Where it is going while there is nobody to attack, and until when.
    private var roamTo = Vec3.zero, roamUntil: Float = -1

    init(_ plane: Plane, _ orders: Orders, _ dice: Dice) {
        self.plane = plane; self.orders = orders; self.dice = dice
        think = dice() * 0.5
        wobble = dice() * 100
    }

    /// Least slope (rise over run) that clears the ground ahead.
    var slope: Float { tan(clamp(climb + 0.1, -1, 1.1)) }
    /// Bosses flying away after an attack: far enough, the next one.
    func comeBack() { awayUntil = 0 }

    func update(_ world: World, _ dt: Float) {
        let p = plane
        p.controls.fire = false
        p.controls.throttle = 1
        think -= dt
        if think <= 0 {
            think = 0.12 + dice() * 0.06
            look(world)
        }
        if orders.leaving || orders.attack != nil {
            flySpecial(world)
            world.keepIn(p)
            return
        }
        if orders.role == .bomber { flyBomber(world) }
        else if world.time < evadeUntil { steer(p, evadeDir, 1) }
        else if let target { attack(target, world) }
        else { patrol(world) }
        avoidGround()
        world.keepIn(p)
        if p.physical { mind() }
    }

    /// Realistic: no diving until the wings come off.
    private func mind() {
        let p = plane, vne = p.spec.vne
        if p.speed > vne * 0.86 { p.controls.throttle = 0 }
        if p.speed > vne * 0.92 && p.fwd.z < -0.08 {
            steer(p, p.fwd.with(z: 0.05).unit, 0.9, 3)
            p.controls.fire = false
        }
    }

    /// Several times a second: ground ahead, threats, targets.
    private func look(_ world: World) {
        let p = plane
        scanGround(world)
        if orders.role == .bomber { return }
        let enemies = world.enemies(of: p.side)
        // Someone on my tail? No dodging all the time.
        if world.time >= evadeUntil + 5 {
            for e in enemies {
                if !e.alive || e === p || e.spec.guns.isEmpty { continue }
                let rel = p.pos - e.pos
                if length_squared(rel) > 420 * 420 { continue }
                let d = rel.len
                if dot(rel, e.fwd) < d * 0.93 || dot(p.fwd, rel) < 0 { continue }
                if dice() > (0.35 + 0.6 * orders.skill) * 0.3 { continue } // not noticed yet
                evadeUntil = world.time + 1.6 + dice() * 2
                // Break across the attacker's path, with a bit of up or down; dive away if faster downhill.
                let side: Float = dot(rel, p.left) < 0 ? -1 : 1
                evadeDir = p.left * -side + p.fwd * 0.25
                evadeDir.z = p.spec.id == .bf109 ? -0.7 : (dice() - 0.35) * 0.8
                evadeDir = evadeDir.unit
                break
            }
        }
        // Stay with the current target unless something is clearly better.
        if let t = target, !t.alive { target = nil }
        var best = target, least = target.map { score($0, world) * 0.75 } ?? .infinity
        for e in enemies where e.alive && e !== p {
            let s = score(e, world)
            if s < least { best = e; least = s }
        }
        target = least < .infinity ? best : nil
    }

    /// Lower is more attractive; infinity = leave it alone.
    private func score(_ e: Plane, _ world: World) -> Float {
        if plane.ammo <= 0 { return .infinity }
        return world.worth(plane, e, others: Float(e.chasers - (target === e ? 1 : 0))) // friends already after it
    }

    private func attack(_ t: Plane, _ world: World) {
        let p = plane, skill = orders.skill
        if let wait = world.waitingPlace(p) { return steer(p, (wait - p.pos).unit, 0.7, 2) }
        guard let gun = p.spec.guns.first else { return patrol(world) }
        let d = distance(p.pos, t.pos)
        // Too close: break off, then come back.
        if world.time < extendUntil { return steer(p, p.fwd.with(z: 0.25).unit, 0.8) }
        let size = t.spec.span
        if d < (t.fixed ? 230 : 45 + size * 2.2) && dot(p.vel - t.vel, t.pos - p.pos) > 0 {
            extendUntil = world.time + 1.5 + dice() * 1.5
            return
        }
        // Aiming error that wanders, larger for poor shots.
        wobble += 0.02
        let id = Float(p.id), err = d * (0.004 + 0.017 * (1 - skill)) * (p.real ? 0.4 : 1) // realistic: nothing helps their bullets
        var aim = leadPoint(p, t.pos, t.vel, gun.speed)
        aim += Vec3(sin(wobble * 1.3 + id), sin(wobble * 1.7 + id * 2), sin(wobble * 2.1 + id * 3)) * err
        aim = (aim - p.pos).unit
        // Out of energy in a climb: extend instead of stalling.
        if p.speed < p.spec.vmax * (p.real ? 0.52 : 0.42) && aim.z > 0 { aim = aim.with(z: -0.12).unit }
        // The 109 keeps its speed: no slow turning.
        let limit = p.spec.id == .bf109 && p.speed < 75 ? 0.45 : 0.7 + 0.3 * skill
        steer(p, aim, limit, 3)
        let off = angle(p.fwd, aim)
        // Arcade: easier to open fire, so that the battle around the player is a real one; bullets then stray (World.assist).
        if d < (p.real ? 380 : 450) && off < (p.real ? 0.03 + size * 0.35 / d : 0.1) { p.controls.fire = !world.friendInLine(p, d) && world.mayFire(p) }
        // Match speed behind a slower target.
        if d < 260 && p.spec.id != .me163 && dot(p.fwd, t.fwd) > 0.6 && p.speed > t.speed * 1.12 { p.controls.throttle = 0.25 }
    }

    /// Somewhere in the area, at a height of its own; half of the time near an enemy, to be at hand when there is room.
    private func roam(_ world: World) -> Vec3 {
        let p = plane, radius = world.rules.radius * 0.7
        if world.time > roamUntil || (roamTo - p.pos).flatLen < 450 {
            roamUntil = world.time + 18 + dice() * 16
            let foes = dice() < 0.5 ? world.enemies(of: p.side).filter { $0.alive && $0 !== p } : [], a = dice() * 2 * .pi
            let foe = foes.isEmpty ? nil : foes[min(foes.count - 1, Int(dice() * Float(foes.count)))]
            let d = foe != nil ? 500 + dice() * 900 : dice().squareRoot() * radius
            // Never towards the edge.
            let off = ((foe?.pos ?? orders.goal) + Vec3(cos(a), sin(a), 0) * d - orders.goal).flat
            roamTo = (orders.goal + off * min(1, radius / max(1, off.len))).with(z: orders.altitude + (dice() - 0.4) * 500)
        }
        return roamTo
    }

    private func patrol(_ world: World) {
        let p = plane
        var aim: Vec3
        if let l = orders.leader, l.alive, l !== p {
            let slot = orders.slot
            aim = l.pos + l.fwd * (slot.x + 260) + l.left * slot.y
            aim.z += slot.z
            let behind = dot(l.pos + l.fwd * slot.x - p.pos, l.fwd)
            p.controls.throttle = clamp(0.75 + behind * 0.01 + (l.speed - p.speed) * 0.05, 0.1, 1)
        } else if world.quick {
            aim = roam(world)
            p.controls.throttle = 0.85
        } else {
            // To the area, then circle it.
            let to = (orders.goal - p.pos).flat, d = to.len
            let rel = d < 2200 ? Vec3(-to.y, to.x, 0) + to * ((d - 1500) / 1500) : to
            aim = (p.pos + rel.unit * 1500).with(z: orders.altitude)
            p.controls.throttle = 0.8
        }
        steer(p, (aim - p.pos).unit, 0.5, 1.2)
    }

    /// Dive bombers, bosses and aircraft out of fuel point the nose directly, as the player does.
    private func flySpecial(_ world: World) {
        let p = plane, o = orders
        if p.aim == nil { p.aim = p.fwd }
        let to = (o.goal - p.pos).flat, flat = to.len, height = p.pos.z - o.goal.z
        /// Along a horizontal direction, towards an altitude, over the ground ahead.
        func level(_ dir: Vec3, _ altitude: Float) {
            let rise = max(clamp((altitude - p.pos.z) / 350, -0.25, 0.35), min(1.1, climb)), way = dir.flat.unit
            p.aim = way * cos(rise) + UP * sin(rise)
        }
        if o.leaving {
            let out = p.pos.flat
            return level(out.len < 300 ? p.fwd : out, p.pos.z - 60)
        }
        if o.attack == .boss {
            if world.time < awayUntil { return level(p.fwd, o.altitude) }
            level(flat > 0.5 ? to : p.fwd, o.altitude)
            if o.roam { return }
            if p.airship {
                // Bomb after bomb for as long as it is overhead.
                if world.time > nextDrop && world.bombWouldHit(p, o.goal, 55) {
                    world.dropOne(p)
                    nextDrop = world.time + 1.5
                }
                if flat < 25 { awayUntil = world.time + 14 }
            } else if world.bombWouldHit(p, o.goal, 130) {
                world.dropStick(p)
                awayUntil = world.time + 36
            } else if flat < 60 { awayUntil = world.time + 36 }
            return
        }
        // Dive bomber.
        if bombed {
            diving = false
            return level(p.fwd, o.goal.z + 420)
        }
        if !diving {
            if flat < height * 0.45 + 90 { diving = true } else { return level(to, o.altitude) }
        }
        if flat > height + 250 {
            diving = false // the target has gone and the next one is elsewhere
            return
        }
        var aim = o.goal - p.pos
        aim.z += 14 // the bomb drops below the line of sight
        p.aim = aim.unit
        if height < 190 || (height < 280 && world.bombWouldHit(p, o.goal, 12)) {
            bombed = true
            world.dropOne(p, size: 24)
        }
    }

    private func flyBomber(_ world: World) {
        let p = plane, o = orders
        var aim: Vec3
        if let lead = o.leader, lead !== p, lead.alive {
            aim = lead.pos + lead.fwd * (o.slot.x + 420) + lead.left * o.slot.y
            aim.z += o.slot.z
            let behind = dot(lead.pos + lead.fwd * o.slot.x - p.pos, lead.fwd)
            p.controls.throttle = clamp(0.8 + behind * 0.008 + (lead.speed - p.speed) * 0.08, 0.2, 1)
        } else {
            var rel = (o.goal - p.pos).flat
            if bombed || rel.len < 60 { rel = p.fwd.flat }
            aim = (p.pos + rel.unit * 1500).with(z: o.altitude)
            p.controls.throttle = 0.85
        }
        steer(p, (aim - p.pos).unit, 0.6, 0.8)
        if !bombed {
            let past = dot((o.goal - p.pos).flat, p.fwd)
            if world.bombWouldHit(p, o.goal, 130) || past < -200 {
                bombed = true
                if past > -200 { world.dropStick(p) }
            }
        }
    }

    /// Looks along the flight path, so ridges between here and there count too.
    private func scanGround(_ world: World) {
        let p = plane, flat = max(20, p.vel.flatLen)
        climb = -.infinity
        // Realistic: coming out of a dive takes height, more the faster and the steeper; and some time to react.
        let room = p.real ? 55 + (p.vel.z < 0 ? p.speed * p.speed / (4 * G) * (1 - flat / max(flat, p.speed)) - p.vel.z * 0.5 : 0) : 55
        for t in p.real ? FAR : NEAR {
            if let g = world.ground(p.pos.x + p.vel.x * t, p.pos.y + p.vel.y * t) { climb = max(climb, atan2(g + room - p.pos.z, max(60, flat * t))) }
        }
        let h = atan2(p.vel.y, p.vel.x)
        if p.real {
            // No valleys narrower than the turn at this speed: over what is ahead and to the sides within reach of it.
            let wide = 2.4 * p.speed * p.speed / (5 * G)
            for a in SIDES { for d in [wide * 0.5, wide] {
                if let g = world.ground(p.pos.x + cos(h + a) * d, p.pos.y + sin(h + a) * d), g + 60 > p.pos.z { climb = max(climb, min(0.34, (g + 60 - p.pos.z) / 250)) }
            } }
        }
        around = 0
        if climb < (p.real ? 0.35 : 0.8) { return } // steeper than it can go on climbing: round it
        func side(_ a: Float) -> Float {
            func at(_ d: Float) -> Float { world.ground(p.pos.x + cos(h + a) * d, p.pos.y + sin(h + a) * d) ?? 0 }
            return max(at(200), at(450))
        }
        around = side(1.2) < side(-1.2) ? 1.2 : -1.2
    }

    private func avoidGround() {
        let p = plane
        // Diving at a battery: down to where a pull-up is still easy.
        if let t = target, t.fixed, !p.physical, p.pos.z > t.pos.z + 45, case let d = distance(t.pos, p.pos), d < 900, d > 230 { return }
        if asin(clamp(p.fwd.z, -1, 1)) > climb { return }
        let h = atan2(p.fwd.y, p.fwd.x) + around
        let up = min(!p.physical ? 1.1 : around != 0 || p.speed < p.spec.vmax * 0.5 ? 0.35 : 0.9, climb + 0.2)
        steer(p, Vec3(cos(h) * cos(up), sin(h) * cos(up), sin(up)), 1, 3.5)
        p.controls.fire = false
    }
}
