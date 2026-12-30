// The same structures as in Shaders/*.swift. Everything is made of 16-byte vectors, so Swift and Metal lay them out alike.
import Core
import Metal
import simd

typealias F4 = SIMD4<Float>

struct FrameU {
    var viewProj = matrix_identity_float4x4, view = matrix_identity_float4x4
    var cam = F4.zero
    var atm: (F4, F4, F4, F4, F4, F4) = (.zero, .zero, .zero, .zero, .zero, .zero)
    var cloud: (F4, F4, F4) = (.zero, .zero, .zero)
    var sun = F4.zero, skyUp = F4.zero, skyDown = F4.zero, screen = F4.zero, proj = F4.zero, veil = F4.zero
    var cloudSun = F4.zero, cloudHigh = F4.zero, cloudLow = F4.zero
    var rain = F4.zero, shift = F4.zero, streak = F4.zero, fence = F4.zero
}
struct TileU { var origin: F4, uv: F4, push: F4 }
/// Buildings that have come down: x, y, radius, height of the rubble; height of the roofs, seed.
struct RuinsU {
    var holes: [F4], tops: [F4]
    /// The same as RuinsU in the shaders.
    var packed: [F4] { [F4(Float(holes.count), 0, 0, 0)] + holes + Array(repeating: .zero, count: Ruin.most - holes.count) + tops + Array(repeating: .zero, count: Ruin.most - tops.count) }
}
struct RuinU { var hole: F4, top: F4, eye: F4, me: SIMD4<Int32> }
struct PartU { var pivot: F4, axis: F4, color: F4, look: F4, ids: SIMD4<Int32> }
struct InstU {
    var row0: F4, row1: F4, row2: F4
    var controls = F4.zero, light = F4(1, 0, 0, 0)
    var bits = SIMD4<UInt32>.zero
}
struct ShapeU { var right: F4, up: F4 }
struct PuffV { var at: F4, look: F4, extra: F4 }
struct StreakV { var at: F4, axis: F4, core: F4, glow: F4 }
struct GlowV { var at: F4, color: F4 }
struct BeamV { var at: F4, dir: F4 }
struct DecalV { var at: F4, origin: F4, right: F4, up: F4, slot: F4 }
struct FinishU { var size: F4, linear: F4 }

extension SIMD4 where Scalar == Float {
    init(_ v: Vec3, _ w: Float) { self.init(v.x, v.y, v.z, w) }
    var xyz: Vec3 { Vec3(x, y, z) }
}

func smoothstep(_ a: Float, _ b: Float, _ x: Float) -> Float {
    let t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
}
func mix(_ a: Float, _ b: Float, _ k: Float) -> Float { a + (b - a) * k }
func mix(_ a: Vec3, _ b: Vec3, _ k: Float) -> Vec3 { a + (b - a) * k }
func clamp(_ x: Float, _ a: Float, _ b: Float) -> Float { min(b, max(a, x)) }

/// Fast and good enough for smoke.
struct Dice {
    private var s: UInt32
    init(_ seed: UInt32) { s = seed | 1 }
    /// 0..<1
    mutating func roll() -> Float {
        s ^= s << 13; s ^= s >> 17; s ^= s << 5
        return Float(s >> 8) * (1 / 16_777_216)
    }
}

/// Memory for what changes in every frame: handed out piece by piece, and used again three frames later.
final class FrameMemory {
    private let device: MTLDevice
    private var chunks: [MTLBuffer] = []
    private var chunk = 0, used = 0
    private static let size = 1 << 20

    init(_ device: MTLDevice) { self.device = device }
    func reset() { chunk = 0; used = 0 }

    /// Room for `count` values: where to write them, and where the GPU finds them.
    func room<T>(_ type: T.Type, _ count: Int) -> (at: UnsafeMutablePointer<T>, buffer: MTLBuffer, offset: Int)? {
        let bytes = max(1, count) * MemoryLayout<T>.stride
        while true {
            if chunk < chunks.count {
                if used + bytes <= chunks[chunk].length {
                    let b = chunks[chunk], offset = used
                    used = (used + bytes + 255) & ~255
                    return ((b.contents() + offset).bindMemory(to: T.self, capacity: max(1, count)), b, offset)
                }
                chunk += 1
                used = 0
                continue
            }
            guard let b = device.makeBuffer(length: max(Self.size, bytes), options: .storageModeShared) else { return nil }
            b.label = "frame memory"
            chunks.append(b)
        }
    }
    func copy<T>(_ values: [T]) -> (buffer: MTLBuffer, offset: Int)? {
        guard !values.isEmpty, let r = room(T.self, values.count) else { return nil }
        values.withUnsafeBufferPointer { r.at.update(from: $0.baseAddress!, count: values.count) }
        return (r.buffer, r.offset)
    }
}
