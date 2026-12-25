// Buildings that come down when a large bomb or an aircraft hits them (combat/src/ruins.ts, marks.ts). The picture is the
// renderer's; here is where they are, how far down, and their dust.
import Core
import Foundation
import simd

struct Ruins {
    /// Buildings lower than this don't collapse, m.
    static let lowest: Float = 7
    private static let fall: Float = 2.4 // s
    private(set) var all: [Ruin] = []
    private var count = 0

    mutating func clear() { all.removeAll() }

    /// Something has gone off: not every small bomb brings a house down. True if one falls.
    mutating func blast(_ at: Vec3, _ size: Float, ground: Float?, roof: Float?, viewer: Vec3) -> Bool {
        guard size >= 16 || (size >= 10 && Float.random(in: 0..<1) < 0.45), let ground, let roof, roof - ground >= Self.lowest, at.z < roof + size else { return false }
        let p = Vec2(at.x, at.y), radius = min(22, max(12, size * 0.7 + 5 + Float.random(in: 0..<3)))
        if all.contains(where: { simd_distance($0.at, p) < max($0.radius * 0.75, 7) }) { return false }
        if all.count >= Ruin.most {
            let eye = Vec2(viewer.x, viewer.y), far = all.indices.max { simd_distance(all[$0].at, eye) < simd_distance(all[$1].at, eye) }!
            if simd_distance(all[far].at, eye) < 1300 { return false }
            all.remove(at: far)
        }
        count += 1
        // All the way down, or the top floors only, if it is tall for the bomb.
        all.append(Ruin(id: count, at: p, radius: radius, ground: ground, top: roof, floor: max(ground + 1.2 + (roof - ground) * 0.12, roof - 7 - radius), seed: Float.random(in: 0..<90)))
        return true
    }

    /// Returns the dust that rolls out into the streets, and what flies about.
    mutating func step(_ dt: Float) -> [Puff] {
        var dust: [Puff] = []
        for i in all.indices where all[i].down < 1 {
            let h = all[i]
            func around(_ k: Float) -> Vec3 { Vec3(.random(in: -k...k), .random(in: -k...k), .random(in: -k...k)) }
            let at = Vec3(h.at.x, h.at.y, max(h.now, h.ground + 2)), much = dt * (1 - h.down * 0.6)
            if Float.random(in: 0..<1) < much * 26 {
                dust.append(Puff(position: at + around(h.radius * 0.35), velocity: Vec3(0, 0, 3) + around(h.radius * 0.18), size: h.radius * 0.42, grow: h.radius * 0.4, life: .random(in: 2.6...5), color: [0.105, 0.09, 0.072], to: [0.15, 0.135, 0.115], alpha: 0.75, drag: 1.1, rise: 0.6, glows: false))
            }
            if Float.random(in: 0..<1) < much * 40 {
                dust.append(Puff(position: at + around(h.radius * 0.3), velocity: Vec3(0, 0, 5) + around(h.radius * 0.25), size: .random(in: 0.5...1.4), grow: 0, life: 1.6, color: [0.2, 0.16, 0.13], to: nil, alpha: 0.95, drag: 0.6, rise: -9, glows: false))
            }
            all[i].down = min(1, h.down + dt / Self.fall)
        }
        return dust
    }
}
