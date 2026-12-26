// Damage by parts (combat/src/damage.ts): where a bullet goes in decides what fails. Engines lose power and burn,
// wings lose lift and break off, the tail stops answering, tanks leak and catch fire, pilots get hit.
import Core
import Foundation
import simd

/// Health at which the tip of a wing goes, and what the rest of the wing has left then at least.
private let TIP_AT: Float = 0.45, TIP_LEAVES: Float = 0.3
/// How much of the aircraft's total strength each part takes before it fails.
private let ENGINE: Float = 0.75, WING: Float = 0.62, TAIL: Float = 0.55, COCKPIT: Float = 0.6, TANK: Float = 0.6

enum Failure: Equatable { case off(Section), fatal }

final class Damage {
    unowned let plane: Plane
    /// Health of each part, 1 = intact, 0 = gone.
    var engines: [Float]
    var wingL: Float = 1, wingR: Float = 1, tail: Float = 1, cockpit: Float = 1, tank: Float = 1
    /// Seconds the fire has been burning; 0 = no fire.
    private(set) var fire: Float = 0
    private(set) var fireAt = Vec3.zero
    var lost: Set<Section> = []
    let enginesAt: [Vec3]
    /// Engines that push are in the rear half: they only take the hits near them.
    private let rear: [Bool]
    private let cockpitX: Float
    /// Rocket aircraft: no fuel left, gliding.
    var dry = false
    private var cooling: Float = 0
    private let dice: Dice

    init(_ plane: Plane, _ dice: Dice) {
        self.plane = plane; self.dice = dice
        let shape = Shape.of(plane.spec.id), at = shape.engines
        engines = at.map { _ in 1 }
        // Engines that push, and a jet on the back, are in the rear half: they only take the hits near them.
        let back = at.count == 1 && at[0].jet == true
        enginesAt = at.map { $0.at + Vec3($0.pusher == true ? 4.6 : back ? -1.6 : -0.8, 0, 0) }
        rear = at.map { $0.pusher == true || back }
        cockpitX = shape.cockpit.x
    }

    /// A hit at a point in the body frame, taking `share` of the aircraft's strength. Returns what it caused, if anything special.
    func hit(_ at: Vec3, wing: Bool, _ share: Float) -> Failure? {
        let spec = plane.spec
        if let e = enginesAt.indices.first(where: { i in
            let p = enginesAt[i]
            return abs(p.y - at.y) < 0.85 && (rear[i] ? abs(at.x - p.x) < 1.6 : at.x > p.x - (engines.count > 1 ? 3 : 1))
        }) {
            engines[e] = max(0, engines[e] - share / ENGINE)
            if engines[e] < 0.4 && fire == 0 && dice() < share * 5 { ignite(enginesAt[e]) }
            return nil
        }
        if wing || abs(at.y) > spec.span * 0.09 {
            if abs(at.y) < spec.span * 0.16 && dice() < 0.5 { return hitTank(at, share) }
            return wound(at.y > 0 ? .wingL : .wingR, share / WING).map { .off($0) }
        }
        if at.x < -spec.length * 0.26 {
            if lost.contains(.tail) { return nil }
            tail = max(0, tail - share / TAIL)
            return tail <= 0 ? .off(.tail) : nil
        }
        if abs(at.x - cockpitX) < spec.length * 0.09 && dice() < 0.45 {
            cockpit = max(0, cockpit - share / COCKPIT)
            return cockpit <= 0 ? .fatal : nil
        }
        return dice() < 0.5 ? hitTank(at, share) : nil
    }

    /// A blow to a wing: the tip goes first, and only another one takes the wing, unless it is a very hard one (`whole`).
    func wound(_ side: Section, _ loss: Float, whole: Bool = false) -> Section? {
        if lost.contains(side) { return nil }
        let isLeft = side == .wingL, tip: Section = isLeft ? .tipL : .tipR
        var left = max(0, (isLeft ? wingL : wingR) - loss)
        defer { if isLeft { wingL = left } else { wingR = left } }
        if !whole && !lost.contains(tip) && left <= TIP_AT {
            left = max(TIP_LEAVES, left)
            return tip
        }
        return left <= 0 ? side : nil
    }
    /// A section has gone.
    func lose(_ part: Section) {
        lost.insert(part)
        switch part {
        case .wingL: wingL = 0
        case .wingR: wingR = 0
        case .tail: tail = 0
        default: break
        }
    }

    /// What is left of the engines, 0..1.
    var enginePower: Float { engines.isEmpty ? 1 : engines.reduce(0, +) / Float(engines.count) }
    /// Every engine has stopped.
    var dead: Bool { enginePower <= 0 }
    /// Health of the part in the worst state.
    var worst: Float { min(wingL, wingR, min(tail, cockpit, tank), engines.min() ?? 1) }

    private func hitTank(_ at: Vec3, _ share: Float) -> Failure? {
        tank = max(0, tank - share / TANK)
        if tank < 0.6 && fire == 0 && dice() < share * 4 { ignite(at) }
        return tank <= 0 ? .fatal : nil
    }
    private func ignite(_ at: Vec3) {
        fire = 0.001
        fireAt = at
        cooling = 0
    }
    /// Incendiary rounds: sets fire to an engine.
    func alight() { if fire == 0 { ignite(enginesAt.first ?? .zero) } }

    /// Where bullets have gone in.
    private(set) var hits: [Hit] = []
    private var hitCount = 0
    func mark(_ at: Vec3, _ way: Vec3, _ size: Float, burnt: Bool) {
        guard hits.count < Hit.most, way.len > 1e-3, plane.boss == nil else { return }
        hitCount += 1
        // Weakened wings tear further.
        let wing = abs(at.y) > plane.spec.span * 0.09 ? (at.y > 0 ? wingL : wingR) : 1
        hits.append(Hit(id: plane.id * 1000 + hitCount, at: at, way: way.unit, size: size, wear: 1 - wing, burnt: burnt))
    }

    /// Slow repairs in flight: only of what still works.
    func mend(_ share: Float) { better { $0 > 0 ? min(1, $0 + share) : 0 } }
    func repair(_ share: Float) {
        better { min(1, $0 + share) }
        fire = 0
        hits.removeFirst(Int((Float(hits.count) * min(1, share)).rounded(.up)))
    }
    private func better(_ f: (Float) -> Float) {
        for i in engines.indices { engines[i] = f(engines[i]) }
        wingL = f(wingL); wingR = f(wingR); tail = f(tail); cockpit = f(cockpit); tank = f(tank)
    }

    /// Burning: `rush` = flying fast enough to blow the flames out. Returns true while on fire.
    func burn(_ dt: Float, rush: Bool) -> Bool {
        if fire == 0 { return false }
        fire += dt
        cooling = rush ? cooling + dt : max(0, cooling - dt)
        if cooling > 1.5 || fire > 14 { fire = 0 }
        return fire > 0
    }

    /// Passes the state on to the flight model.
    func apply(_ time: Float) {
        let p = plane, left = enginePower
        p.power = left <= 0 ? 0 : 0.5 + 0.5 * left.squareRoot()
        if left <= 0 { p.boosting = false }
        let l = lost.contains(.tipL), r = lost.contains(.tipR), tips: Float = (r ? 1 : 0) - (l ? 1 : 0)
        if dry { p.power = 0.36 }
        p.agility = 1 - (l || r ? 0.12 : 0) - 0.3 * (1 - min(wingL, wingR)) - 0.35 * (1 - tail)
        // The damaged wing lifts less and drops (positive = roll right).
        p.pull = (wingL - wingR) * 0.9 + tips * 0.3
        // Twins swing towards the dead engine (the first one is on the left).
        if engines.count == 2 && !rear[1] { p.pull += (engines[0] - engines[1]) * 0.4 }
        p.pull = clamp(p.pull, -1, 1)
        p.shake = (1 - tail) * sin(time * 9) * 0.5 + (1 - left) * sin(time * 23) * 0.12
    }
}

/// Large parts that have come off, tumbling down.
final class Debris {
    enum What { case section(PlaneID, Section, Paint, of: Int), hull(PlaneInstance) }
    struct Piece {
        var what: What
        /// The middle of it, which it turns round, in the world.
        var at: Vec3
        var turned: Quat, vel: Vec3, spin: Vec3, life: Float
        /// How far its middle stays above the ground when it comes to rest.
        var rest: Float
    }
    private(set) var pieces: [Piece] = []
    private let effects: Effects, dice: Dice
    private let most = 48

    init(_ effects: Effects, _ dice: Dice) { self.effects = effects; self.dice = dice }

    private func loosen(_ p: Plane, _ part: Section, _ vel: Vec3, _ spin: Vec3, _ life: Float) {
        let middle = Shape.middle(of: part, p.spec.id)
        add(Piece(what: .section(p.spec.id, part, p.paint, of: p.id), at: p.pos + p.quat.act(middle), turned: p.quat, vel: vel, spin: spin, life: life, rest: 0.35))
    }
    private func add(_ piece: Piece) {
        if pieces.count >= most { pieces.removeFirst() }
        pieces.append(piece)
    }
    /// Takes a section off an aircraft in the air.
    func breakOff(_ p: Plane, _ part: Section) {
        let side: Float = part == .wingL || part == .tipL ? 1 : part == .tail ? 0 : -1
        loosen(p, part, p.vel * 0.75 + p.up * 7 + p.left * (side * 9), [2 + dice() * 4, dice.both() * 3, dice.both() * 2], 14)
        effects.scrap(p.pos, p.vel, part == .tipL || part == .tipR ? 3 : 8)
    }
    /// An aircraft hits the ground: what was still on it breaks off and bounces along, the fuselage too.
    func wreck(_ p: Plane, hull: PlaneInstance) {
        func thrown(_ keep: Float, _ up: Float) -> Vec3 { Vec3(p.vel.x * keep + dice.both() * 9, p.vel.y * keep + dice.both() * 9, up * (0.5 + dice())) }
        func spin(_ x: Float, _ y: Float, _ z: Float) -> Vec3 { Vec3(dice.both() * x, dice.both() * y, dice.both() * z) }
        for part in [Section.wingL, .wingR, .tail] where !p.harm.lost.contains(part) { loosen(p, part, thrown(0.3, 13), spin(7, 7, 5), 14 + dice() * 4) }
        add(Piece(what: .hull(hull), at: p.pos, turned: p.quat, vel: thrown(0.38, 5), spin: spin(3, 2, 4), life: 18, rest: p.spec.length * 0.08))
        effects.scrap(p.pos, thrown(0.4, 12), 6)
    }

    func step(_ dt: Float, _ ground: (Float, Float) -> Float?) {
        let slow = exp(-dt * 0.55)
        for i in pieces.indices.reversed() {
            var d = pieces[i]
            d.vel *= slow
            d.vel.z -= G * dt
            d.at += d.vel * dt
            let w = d.spin.len
            if w > 1e-4 { d.turned = (d.turned * turn(w * dt, about: d.spin / w)).normalized }
            let g = ground(d.at.x, d.at.y) ?? -10
            d.life -= dt
            if d.life > 0 && (d.at.z > g + d.rest || g > 0.6) {
                // They bounce and slide to a stop; at sea they sink.
                if d.at.z <= g + d.rest {
                    d.at.z = g + d.rest
                    d.vel = Vec3(d.vel.x * 0.72, d.vel.y * 0.72, d.vel.z < -3 ? -d.vel.z * 0.32 : 0)
                    d.spin *= d.vel.len < 4 ? 0 : 0.6
                }
                pieces[i] = d
            } else { pieces.remove(at: i) }
        }
    }
}
