// Smoke, fire, water and dust that the battle asks for (combat/src/effects.ts and sea.ts). Only where each puff starts:
// the renderer moves them.
import Core
import Foundation
import simd

final class Effects {
    /// Those of this frame.
    var puffs: [Puff] = []
    private let dice: Dice
    private let ground: (Float, Float) -> Float?
    /// Never more than this in one frame, whatever happens.
    private let most = 1500

    init(_ dice: Dice, ground: @escaping (Float, Float) -> Float?) { self.dice = dice; self.ground = ground }

    func isSea(_ x: Float, _ y: Float) -> Bool { ground(x, y).map { $0 < 0.35 } ?? false }

    /// `spread` in m and `speed` in m/s: how far the start and the velocity stray.
    func puff(_ at: Vec3, _ vel: Vec3 = .zero, size: Float, grow: Float = 0, life: Float, color: Vec3, to: Vec3? = nil, alpha: Float = 1, drag: Float = 0.6, rise: Float = 0, spread: Float = 0, speed: Float = 0) {
        if puffs.count >= most { return }
        puffs.append(Puff(position: spread > 0 ? at + dice.cube(spread) : at, velocity: speed > 0 ? vel + dice.cube(speed) : vel, size: size, grow: grow, life: life, color: color, to: to, alpha: alpha, drag: drag, rise: rise, glows: color.x > 0.7 && color.x > color.z * 2))
    }

    /// Fireball, smoke and debris; `size` in metres.
    func explosion(_ at: Vec3, _ size: Float, ground onGround: Bool) {
        var fire = 14, smoke = 18, ground = onGround
        if at.z < 4 && isSea(at.x, at.y) {
            splash(at, size)
            ground = false
            fire = 5; smoke = 5
        }
        for _ in 0..<fire { puff(at, size: size * 0.7, grow: size * 1.2, life: 0.35 + dice() * 0.35, color: [1, 0.62, 0.2], to: [0.75, 0.13, 0.02], alpha: 0.9, drag: 3, spread: size * 0.25, speed: size * 1.2) }
        for _ in 0..<smoke { puff(at, size: size * 0.8, grow: size * 0.45, life: 2.5 + dice() * 3.5, color: [0.09, 0.08, 0.07], to: [0.25, 0.24, 0.23], alpha: 0.65, drag: 1.4, rise: 1.5, spread: size * 0.3, speed: size * 0.8) }
        if ground { for _ in 0..<16 { puff(at, [0, 0, size * 1.6], size: size * 0.5, grow: size * 0.4, life: 1.5 + dice() * 1.8, color: [0.3, 0.24, 0.16], alpha: 0.75, drag: 1.2, rise: -6, spread: size * 0.2, speed: size * 0.9) } }
    }

    /// Smoke and fire behind a damaged aircraft; `amount` 0..1. Every step.
    func trail(_ at: Vec3, _ vel: Vec3, _ amount: Float, burning: Bool, _ scale: Float, _ dt: Float) {
        // Spread over the distance flown since the last step, or fast aircraft leave beads.
        if dice() < dt * (25 + 35 * amount) {
            let g = burning ? 0.035 : 0.3 - 0.2 * amount
            puff(at - vel * (dice() * dt), vel * 0.12, size: scale * (0.8 + amount * 0.8), grow: scale * 1.7, life: 1.6 + 2.6 * amount, color: Vec3(repeating: g), to: Vec3(repeating: g + 0.12), alpha: 0.2 + 0.32 * amount, drag: 1, spread: scale * 0.15, speed: 1)
        }
        if burning && dice() < dt * 60 { puff(at - vel * (dice() * dt), vel * 0.75, size: scale * 0.9, grow: -scale, life: 0.4, color: [1, 0.5, 0.1], to: [0.8, 0.12, 0.01], alpha: 0.8, spread: scale * 0.25, speed: 2) }
    }

    func flak(_ at: Vec3) {
        puff(at, size: 5, grow: 30, life: 0.12, color: [1, 0.8, 0.45], alpha: 0.9)
        for _ in 0..<6 { puff(at, size: 7, grow: 2.5, life: 5 + dice() * 4, color: [0.1, 0.1, 0.1], to: [0.4, 0.4, 0.42], alpha: 0.55, drag: 2, spread: 2.5, speed: 5) }
    }

    func dust(_ at: Vec3) {
        if at.z < 4 && isSea(at.x, at.y) {
            for _ in 0..<2 { puff(at, [0, 0, 7], size: 0.5, grow: 1.7, life: 0.75, color: [0.65, 0.71, 0.74], alpha: 0.7, rise: -9.8, spread: 0.2, speed: 0.9) }
            return
        }
        puff(at, [0, 0, 4], size: 1.2, grow: 3, life: 0.9, color: [0.42, 0.34, 0.24], alpha: 0.6, drag: 2, spread: 0.3, speed: 1.5)
    }

    func spark(_ at: Vec3, _ vel: Vec3) {
        puff(at, vel, size: 0.9, grow: 2, life: 0.14, color: [6, 4, 1.6])
        puff(at, vel * 0.5, size: 0.7, grow: 3, life: 0.5, color: [0.25, 0.25, 0.25], alpha: 0.4, spread: 0.3, speed: 2)
    }

    /// Water thrown up by whatever falls into the sea.
    func splash(_ at: Vec3, _ size: Float) {
        let n = Int(min(34, 10 + size * 1.6)), from = Vec3(at.x, at.y, 0.5)
        for _ in 0..<n {
            let high = size.squareRoot() * (3 + 7 * dice())
            puff(from, [0, 0, high], size: size * 0.22, grow: size * 0.26, life: 1.3 + dice() * 1.3, color: [0.62, 0.68, 0.71], to: [0.5, 0.57, 0.6], alpha: 0.75, drag: 0.35, rise: -9.8, spread: size * 0.14, speed: size * 0.16)
        }
        for _ in 0..<n / 2 { puff(from, [0, 0, 2], size: size * 0.4, grow: size * 0.35, life: 1.6 + dice(), color: [0.6, 0.66, 0.69], alpha: 0.45, drag: 1.6, rise: -1, spread: size * 0.4, speed: size * 0.45) }
    }

    /// Two sheets of spray behind an aircraft that skims the water.
    func skim(_ p: Plane, _ dt: Float) {
        let near = 1 - p.pos.z / 15
        if near <= 0 || !isSea(p.pos.x, p.pos.y) { return }
        for side: Float in [-1, 1] {
            var n = dt * 110 * near
            while n > dice() {
                n -= 1
                let out = dice()
                var at = p.pos + p.left * (side * p.spec.span * (0.2 + 0.3 * out)) + p.vel * (0.06 + dice() * 0.09)
                at.z = 0.6
                var vel = p.vel * (0.9 - 0.08 * out) + p.left * (side * (3 + 6 * out))
                vel.z = (4 + 5 * dice()) * (0.5 + 0.7 * near)
                puff(at, vel, size: 0.3 + 0.5 * dice(), grow: 3.2, life: 0.5 + 0.4 * dice(), color: [0.7, 0.76, 0.79], alpha: 0.1 + 0.16 * near, drag: 0.25, rise: -9.8, spread: 0.3, speed: 1)
            }
        }
    }

    /// Bits of metal: too small to be worth models of their own.
    func scrap(_ at: Vec3, _ vel: Vec3, _ count: Int) {
        for _ in 0..<count {
            let g = 0.12 + 0.2 * dice()
            puff(at + dice.cube(1.5), vel * 0.6 + dice.cube(15), size: 0.12 + dice() * 0.3, life: 3 + dice() * 2, color: Vec3(repeating: g), alpha: 1, drag: 0.55, rise: -9.81)
        }
    }
}
