// Smoke, fire, dust and spray after they have started: combat/src/effects.ts. Simulated on the CPU: a few thousand take
// about a tenth of a millisecond, and it has to know how much of the view they cover.
import Core
import Metal
import simd

struct Puffs {
    static let most = 6000
    /// Beyond this many layers of smoke over the whole view, trails get thinner.
    private static let budget: Float = 2.2
    /// Beyond this many, only some of the puffs are drawn, denser: more can't be told apart, and each costs the same.
    private static let layers: Float = 4

    private struct One {
        var pos: Vec3, vel: Vec3, color: Vec3, to: Vec3
        var age: Float, life: Float, size: Float, grow: Float, alpha: Float, drag: Float, rise: Float, rank: Float
        /// Height of the ground where it started, or far below.
        var floor: Float
        var glows: Bool
    }
    private var all: [One] = []
    private var keys: [UInt16] = [], tally = [Int32](repeating: 0, count: 1025)
    private var dice = Dice(0x9e37_79b9)
    /// How many times over smoke covers the view.
    private(set) var cover: Float = 0
    private var share: Float = 1
    /// How much of it may be drawn: less on slow devices.
    var limit: Float = 1
    var count: Int { all.count }

    init() { all.reserveCapacity(Self.most) }
    mutating func reset() { all.removeAll(keepingCapacity: true); cover = 0; share = 1 }

    /// `ground`: smoke from things on the ground grows up from it, instead of being cut in half by it.
    mutating func add(_ puffs: [Puff], ground: Ground?) {
        for p in puffs {
            guard p.life > 0 else { continue }
            // Trails: long-lived smoke. Explosions and fire always come whole.
            if share < 1, !p.glows, p.life > 1, p.alpha < 0.6, dice.roll() > share { continue }
            let one = One(pos: p.position, vel: p.velocity, color: p.color, to: p.to, age: 0, life: p.life, size: p.size, grow: p.grow, alpha: p.alpha, drag: p.drag, rise: p.rise, rank: dice.roll(), floor: p.rise > -5 ? ground?.height(p.position.x, p.position.y) ?? -1e4 : -1e4, glows: p.glows)
            if all.count < Self.most { all.append(one) } else { all[Int(dice.roll() * Float(Self.most))] = one }
        }
    }

    /// Moves them and writes what to draw, farthest first. Returns how many.
    mutating func step(_ dt: Float, wind: Vec3, camera: CameraState, aspect: Float, memory: FrameMemory) -> (buffer: MTLBuffer, offset: Int, count: Int)? {
        let tan = tanf(camera.fov / 2), wide = 1 / (4 * tan * tan * aspect)
        let keep = clamp(Self.layers * limit / max(cover, 0.01), 0.12, 1), forward = camera.forward, eye = camera.position
        var covered: Float = 0, i = 0
        while i < all.count {
            all[i].age += dt
            if all[i].age >= all[i].life { all.swapAt(i, all.count - 1); all.removeLast() } else { i += 1 }
        }
        let n = all.count
        guard n > 0, let room = memory.room(PuffV.self, n) else { cover = 0; share = 1; return nil }
        if keys.count < n { keys = [UInt16](repeating: 0, count: Self.most) }
        for k in 0..<1025 { tally[k] = 0 }
        all.withUnsafeMutableBufferPointer { all in
            keys.withUnsafeMutableBufferPointer { keys in
                tally.withUnsafeMutableBufferPointer { tally in
                    for i in 0..<n {
                        var p = all[i]
                        p.vel *= expf(-dt * p.drag)
                        p.vel.z += p.rise * dt
                        p.pos += (p.vel + wind * min(1, p.age)) * dt
                        all[i] = p
                        // Sorted into 1024 distances, finer when near: a sixtieth of the distance each.
                        // Fire counts as nearer than the smoke it is in, or it would show as a ring round it.
                        let size = p.size + p.grow * p.age, ahead = dot(p.pos - eye, forward), key = UInt16(clamp((17 - log2f(max(p.glows ? ahead - 1.5 * size : ahead, 0.25))) * 54, 0, 1023))
                        keys[i] = key
                        tally[Int(key) + 1] += 1
                        if ahead > 1 { let s = size / ahead; covered += min(0.5, s * s * wide) }
                    }
                    for k in 1..<1025 { tally[k] += tally[k - 1] }
                }
            }
        }
        for i in 0..<n {
            let p = all[i], t = p.age / p.life, at = Int(tally[Int(keys[i])])
            tally[Int(keys[i])] += 1
            var alpha = p.alpha * (1 - t) * min(1, 0.4 + p.age * 12)
            // Those left out fade away; the others make up for them.
            if keep < 1 { alpha = (1 - powf(1 - min(alpha, 0.98), min(1 / keep, 3))) * clamp((keep - p.rank) * 6 + 1, 0, 1) }
            let size = max(0.05, p.size + p.grow * p.age)
            var pos = p.pos
            if pos.z > p.floor - 2 { pos.z = max(pos.z, max(p.floor, 0) + 0.7 * size) }
            room.at[at] = PuffV(at: F4(pos - eye, size), look: F4(p.color + (p.to - p.color) * t, alpha), extra: F4(p.glows ? 1 : 0, p.rank, 0, 0))
        }
        cover += (covered - cover) * min(1, dt * 4)
        share = clamp(Self.budget * limit / max(cover, 0.01), 0.25, 1)
        return (room.buffer, room.offset, n)
    }
}
