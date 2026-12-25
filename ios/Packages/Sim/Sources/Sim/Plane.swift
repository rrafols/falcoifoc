// An aircraft in flight (combat/src/plane.ts): a point mass with real lift, drag, thrust and gravity in realistic
// flight, and easy handling by the arcade rules, in which turning costs no speed and nothing stalls.
import Core
import Foundation
import simd

let RHO0: Float = 1.225
private let PROP_EFFICIENCY: Float = 0.78
private let X = Vec3(1, 0, 0), Y = Vec3(0, 1, 0), Z = Vec3(0, 0, 1)
/// Realistic: bullets lose this share of their speed per second.
let BULLET_DRAG: Float = 0.55
/// Realistic: how much power the engine gives above its maximum while the player asks for it.
private let EMERGENCY: Float = 1.18

struct Controls {
    /// -1..1: nose up, roll right, nose right.
    var pitch: Float = 0, roll: Float = 0, yaw: Float = 0
    var throttle: Float = 0.8
    var fire = false
}

final class Plane {
    enum State { case flying, falling, gone }
    /// How it falls: without a wing it spins, without a tail it tumbles, otherwise it dives.
    enum Fall { case dive, spin, tumble }

    let id: Int
    var spec: PlaneSpec
    let side: Side
    /// Name of the pilot.
    let name: String
    let paint: Paint
    var pos = Vec3.zero, vel = Vec3.zero
    var quat = Quat(ix: 0, iy: 0, iz: 0, r: 1)
    /// Body axes in the world frame, updated every step.
    private(set) var fwd = X, left = Y, up = Z
    /// Where it was a step ago, to draw it in between.
    var wasPos = Vec3.zero, wasQuat = Quat(ix: 0, iy: 0, iz: 0, r: 1)
    var controls = Controls()
    var speed: Float = 70, load: Float = 1
    var hp: Float
    var ammo: Int
    var state = State.flying
    /// Doesn't move: the player at an anti-aircraft battery.
    var fixed = false
    /// Computer pilots who have it as their target.
    var chasers = 0
    var kills = 0
    /// Who last damaged it, for crediting a crash.
    var lastHitBy: Plane?
    var lastHitTime: Float = -100
    var gunTimer: Float = 0, turretTimer: Float
    /// Gunners that have been hit, by number.
    var silenced: Set<Int> = []
    /// Which way it spins when falling, -1..1; 0 = either.
    var spin: Float = 0
    var fall = Fall.dive

    // ---- Extra state of the arcade rules ----
    var boost: Float = 1, boosting = false, heat: Float = 0, jammed = false
    /// The direction the nose goes to; nil = flown with the stick.
    var aim: Vec3?
    /// What damage leaves of the engines and of the turning ability, 0..1.
    var power: Float = 1, agility: Float = 1
    /// Lift lost on one side, -1..1: positive rolls right.
    var pull: Float = 0, shake: Float = 0
    /// Gusts: how fast they roll, pitch and turn the aircraft, rad/s.
    var gust = Vec3.zero
    /// Realistic flight, except while `aim` flies it.
    var real = false
    /// Realistic: the player has the stick, and can pull the wings past what they hold.
    var raw = false
    /// Realistic: how far the wings have let go, and what hard turns have done to the pilot, 0..1.
    var stall: Float = 0, strain: Float = 0

    // ---- What the battle keeps about it ----
    var pilot: Pilot!
    var harm: Damage!
    var boss: Boss?
    var ace = false
    /// Rocket fighters: seconds of fuel.
    var fuel: Float?
    var lastBounce: Float = -10, passed: Float = -10, lastBump: Float = -9
    /// Since when it has been without an engine, and in the outer part of the area.
    var glidingSince: Float?, outerSince: Float?
    var goingBack = false
    /// Realistic: when there will be ammunition again.
    var rearmAt: Float?
    /// Until when it may attack the player, and shoot at them.
    var turnUntil: Float?, shootUntil: Float?
    /// Has to wait for its turn.
    var queued = false
    /// What it is going to bomb.
    var prey: Asset?

    private let dice: Dice
    private var turning = Vec3.zero
    private var rollRate: Float = 0, fallTime: Float = 0, drop: Float = 1
    private let drag: Float, induced: Float

    init(id: Int, spec: PlaneSpec, side: Side, name: String, paint: Paint, dice: Dice) {
        self.id = id; self.spec = spec; self.side = side; self.name = name; self.paint = paint; self.dice = dice
        hp = spec.hp
        ammo = Int(spec.ammo)
        turretTimer = dice()
        // Induced drag from the wing's area and aspect ratio; parasitic drag so that the top speed fits.
        let aspect = spec.span * spec.span / spec.area
        induced = 2 * spec.mass * G * G / (spec.area * RHO0 * .pi * 0.75 * aspect)
        let v = spec.vmax
        drag = (PROP_EFFICIENCY * spec.power / (spec.mass * v) - induced / (v * v)) / (v * v)
    }

    var alive: Bool { state == .flying }
    /// 0..1
    var damage: Float { 1 - max(0, hp) / spec.hp }
    var airship: Bool { spec.hull != nil }

    /// `along`: horizontal direction.
    func place(_ at: Vec3, along: Vec3, speed: Float) {
        pos = at
        quat = turn(atan2(along.y, along.x), about: Z)
        self.speed = speed
        axes()
        wasPos = pos; wasQuat = quat
    }
    /// Turns the flight path at once (a bounce) and scales the speed.
    func deflect(_ dir: Vec3, keep: Float) {
        quat = (turn(from: fwd, to: dir) * quat).normalized
        speed *= keep
        axes()
    }
    /// Looks along a direction, wings level.
    func point(_ dir: Vec3) {
        quat = looking(dir)
        fwd = quat.act(X); left = quat.act(Y); up = quat.act(Z)
        vel = .zero
    }
    private func looking(_ d: Vec3) -> Quat { (turn(atan2(d.y, d.x), about: Z) * turn(-asin(clamp(d.z, -1, 1)), about: Y)).normalized }
    private func axes() {
        fwd = quat.act(X); left = quat.act(Y); up = quat.act(Z)
        vel = fwd * speed
    }

    /// Flies by the laws of physics.
    @inline(__always) var physical: Bool { real && aim == nil }
    /// Greatest load factor the wings can give at this speed and altitude.
    var maxLift: Float {
        if !physical { return spec.gMax * agility }
        let q = 0.5 * RHO0 * exp(-pos.z / 9500) * speed * speed
        return q * spec.area * spec.clMax / (spec.mass * G) * agility
    }
    var stalling: Bool { physical && (maxLift < 1.05 || stall > 0.3) }
    /// Stick position for a load factor (g); a centred stick holds the flight path.
    func stick(for load: Float) -> Float {
        let rest = fwd.flatLen, top = max(rest + 0.1, min(spec.gMax, maxLift))
        return clamp(load >= rest ? (load - rest) / (top - rest) : (load - rest) / (rest + 2), -1, 1)
    }

    func step(_ dt: Float) {
        if state == .gone || fixed { return }
        if state == .falling {
            // Out of control: engine dead.
            fallTime += dt
            controls = Controls(pitch: -0.25, roll: spin != 0 ? spin : id % 2 == 1 ? 0.55 : -0.55, yaw: 0, throttle: 0, fire: false)
            return airship ? sink(dt) : fallApart(dt)
        }
        if let aim {
            fly(to: aim, dt)
            return arcadeSpeed(dt)
        }
        let v = max(speed, 12), rho = exp(-pos.z / 9500)
        turning = .zero
        let lift = maxLift, hurt = 1 - 0.3 * damage, c = controls

        // Load factor asked for by the stick, limited by the wings and the pilot.
        let rest = fwd.flatLen
        // Realistic: a pilot who has pulled too hard for too long can't pull any more.
        let strong = real ? lerp(spec.gMax, min(spec.gMax, 4), smoothstep(strain, 0.75, 1)) : spec.gMax
        let top = max(rest + 0.1, min(strong, lift * (real && raw ? 1.18 : 1)))
        var n = c.pitch >= 0 ? rest + c.pitch * (top - rest) : rest + c.pitch * (rest + 2)
        if real {
            // Pulling past what the wings hold, or too slow to be held up: they let go little by little, one before the other.
            if lift < 1.02 || n > lift * 1.03 {
                if stall == 0 { drop = dice() < 0.5 ? 1 : -1 }
                stall = min(1, stall + dt * (lift < 1.02 ? 1.3 : 0.9))
            } else { stall = max(0, stall - dt * 1.4) }
            strain = clamp(strain + dt * (load > 5.5 ? (load - 5.5) * 0.11 : -0.3), 0, 1)
        }
        let loose = real ? stall : 0
        n = max(-0.6 * lift, min(lift * (1 - 0.45 * loose), n))
        load += (n - load) * ease(dt, 6)

        // Acceleration across the flight path turns it: lift + gravity + a little rudder.
        var a = up * (load * G)
        a.z -= G
        a -= left * (c.yaw * 0.35 * G * min(1, lift / 3))
        a -= fwd * dot(a, fwd)
        var omega = (cross(fwd, a) / v).limited(1.6)
        let w = omega.len
        if w > 1e-6 { omega /= w; quat = turn(w * dt, about: omega) * quat }

        // Ailerons need airspeed, and stiffen at high speed.
        let authority = !real ? 1 : min(1, v / 45) * (1 - 0.45 * smoothstep(v, spec.vmax, spec.vne))
        rollRate += (c.roll * spec.rollRate * authority * hurt * (1 - 0.7 * loose) + drop * 2.2 * loose * loose - rollRate) * ease(dt, 7)
        quat = (quat * turn(rollRate * dt, about: X)).normalized

        if !real {
            if pull != 0 { quat = (quat * turn(pull * 1.1 * dt, about: X)).normalized }
            return arcadeSpeed(dt)
        }
        // A damaged wing or tail, and gusts.
        let roll = pull * 1.1 + shake * 0.5, bump = gust.len
        if roll != 0 { quat = quat * turn(roll * dt, about: X) }
        if bump > 1e-4 { quat = quat * turn(bump * dt, about: gust / bump) }
        quat = quat.normalized

        // Thrust, drag, and gravity along the path.
        let watts = PROP_EFFICIENCY * spec.power * c.throttle * min(1, rho * 1.2) * power * (boosting ? EMERGENCY : 1) / spec.mass
        let thrust = min(watts / v, 4.5)
        let d = drag * rho * v * v * (1 + 2 * loose) + induced * load * load / (rho * v * v)
        speed = clamp(speed + (thrust - d - G * fwd.z) * dt, 8, spec.vne * 1.15)
        axes()
        pos += vel * dt
    }

    /// An airship without its gas: sinks faster and faster, tail first.
    private func sink(_ dt: Float) {
        if fwd.z < 0.45 { quat = (turn(-0.05 * min(1, fallTime / 3) * dt, about: left) * quat).normalized }
        let v = vel
        axes()
        vel = Vec3(v.x * (1 - 0.12 * dt), v.y * (1 - 0.12 * dt), -min(26, fallTime * 2.4))
        speed = vel.len
        pos += vel * dt
    }

    /// Shot down: gravity and drag carry it, and what is missing decides how it turns.
    private func fallApart(_ dt: Float) {
        let t = fallTime, heavy = clamp(11 / spec.span, 0.22, 1), come = min(1, t / 1.1)
        let side: Float = spin != 0 ? spin : id % 2 == 1 ? 1 : -1, flat = fall == .spin && id % 3 == 0
        // Drag: least with the nose first, most when it falls flat or end over end.
        let terminal: Float = fall == .dive ? 135 : flat ? 48 : fall == .spin ? 78 : 60
        let slow = G * max(1, vel.len) / (terminal * terminal)
        var v = vel
        v.z -= G * dt
        v /= 1 + slow * dt
        func roll(_ axis: Vec3, _ angle: Float) { quat = turn(angle, about: axis) * quat }
        /// Brings the nose towards where it is going.
        func follow(_ rate: Float) {
            let to = v.unit, axis = cross(fwd, to), s = axis.len
            if s > 1e-4 { roll(axis / s, min(atan2(s, dot(fwd, to)), rate * dt)) }
        }
        if fall == .dive {
            follow(0.55 * heavy)
            roll(fwd, side * 0.7 * heavy * come * dt)
        } else if fall == .tumble {
            // Nothing holds the nose up: over it goes, end over end.
            roll(left, 4.2 * heavy * come * dt)
            roll(fwd, side * 1.3 * heavy * dt)
        } else if flat {
            // Settles level and turns like a maple seed.
            let axis = cross(up, Z)
            if length_squared(axis) > 1e-4 { roll(axis.unit, min(1, 1.4 * dt)) }
            roll(Z, -side * 5 * heavy * come * dt)
            roll(fwd, side * sin(t * 5) * 0.8 * dt)
        } else {
            follow(0.7 * heavy)
            roll(fwd, side * 7.5 * heavy * come * dt)
            roll(left, sin(t * 6) * 0.9 * heavy * dt)
        }
        quat = quat.normalized
        axes()
        vel = v
        speed = v.len
        pos += v * dt
    }

    /// How far up the nose can point without an engine: the slower, the lower.
    private var steepest: Float { clamp((speed / (spec.vmax * 0.6) - 1) * 1.6, -0.45, 0.7) }

    /// Arcade without an engine: height is the only fuel, and the nose drops when it gets slow.
    private func glide(_ dt: Float) {
        let best = spec.vmax * 0.6, v = speed, k = v / best
        speed = clamp(v + (-G * fwd.z - (G / 13) * (k * k + 1 / (k * k))) * dt, 15, spec.vmax * 1.6)
        let highest = steepest
        if fwd.z > highest {
            let axis = cross(Z, fwd)
            if length_squared(axis) > 1e-4 { quat = (turn(min(fwd.z - highest, 1) * 12 * dt, about: axis.unit) * quat).normalized }
        }
        axes()
        pos += vel * dt
    }

    /// Arcade: the speed goes to what the throttle asks for, with a little from diving and climbing.
    private func arcadeSpeed(_ dt: Float) {
        let bump = gust.len
        if bump > 1e-4 { quat = (quat * turn(bump * dt, about: gust / bump)).normalized }
        if power <= 0 { return glide(dt) }
        let wanted = spec.vmax * power * ((0.5 + 0.5 * controls.throttle) * (boosting ? 1.5 : 1) - 0.2 * fwd.z)
        speed += (wanted - speed) * ease(dt, 1.8)
        axes()
        pos += vel * dt
    }

    /// The nose turns straight to a direction, and the bank follows from how hard it turns, never past 75°.
    private func fly(to dir: Vec3, _ dt: Float) {
        let v = max(speed, 40), most = min(spec.gMax * agility * G / v, 1.9)
        // Round and up or down separately: the shortest way to a point behind could lead over the top.
        let flat = max(0.15, fwd.flatLen)
        let round = atan2(fwd.x * dir.y - fwd.y * dir.x, fwd.x * dir.x + fwd.y * dir.y)
        let rise = asin(clamp(power <= 0 ? min(dir.z, steepest) : dir.z, -1, 1)) - asin(clamp(fwd.z, -1, 1))
        // Turning against a damaged wing is hard work.
        let slow = round * pull > 0 ? max(0.5, 1 - 0.5 * abs(pull)) : 1
        let rate = 3.4 * slow * min(1, most / max(1e-6, 3.4 * flatLength(round * flat, rise)))
        var want = Vec3(fwd.y, -fwd.x, 0).unit * (rise * rate)
        want.z += round * rate - pull * 0.24
        want += left * (shake * 0.16)
        turning += (want - turning) * ease(dt, 10)
        let w = turning.len
        if w > 1e-6 { quat = turn(w * dt, about: turning / w) * quat }
        axes()

        // Bank, measured against wings level.
        var level = cross(Z, fwd), roll: Float = 0
        if level.len > 0.1 {
            level = level.unit
            let over = cross(fwd, level), bank = atan2(dot(left, over), dot(left, level))
            let wanted = clamp(-atan(turning.z * v * 0.8 / G) + pull * 0.6 + shake * 0.35, -1.3, 1.3)
            let off = atan2(sin(wanted - bank), cos(wanted - bank))
            roll = clamp(off * 6, -5, 5)
            quat = turn(roll * dt, about: fwd) * quat
        }
        quat = quat.normalized
        rollRate = roll
        load = flatLength(w * v / G, 1)
        controls.roll = clamp(roll / 3, -1, 1)
        controls.pitch = clamp(-dot(turning, left) / most, -1, 1)
        controls.yaw = clamp(-dot(turning, up) / most * 0.6, -1, 1)
    }
}
