// Made-up ground and aircraft, to work on the renderer without the other packages.
import Core
import CoreGraphics
import Foundation
import Metal
import simd

func noise(_ x: Float, _ y: Float) -> Float {
    func h(_ i: Float, _ j: Float) -> Float { let s = sinf(i * 127.1 + j * 311.7) * 43758.547; return s - floorf(s) }
    let i = floorf(x), j = floorf(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b)
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v
}
func fbm(_ x: Float, _ y: Float, _ n: Int = 5) -> Float {
    var s: Float = 0, a: Float = 0.5, x = x, y = y
    for _ in 0..<n { s += a * noise(x, y); (x, y) = (1.6 * x - 1.2 * y + 3.1, 1.2 * x + 1.6 * y + 5.7); a *= 0.5 }
    return s
}

/// Hills in the west, a coast about x = 0, sea in the east.
@MainActor public final class FakeTerrain: TerrainSource {
    public private(set) var visible: [TerrainTile] = []
    public var progress: Float { 1 }
    public var isOffline: Bool { false }
    /// Leaves some tiles without a photo.
    public init(device: MTLDevice, queue: MTLCommandQueue, missing: Bool = false) {
        var id: UInt64 = 0
        func tile(_ x: Float, _ y: Float, _ size: Float, cells n: Int, pixels: Int) {
            id += 1
            var v: [TerrainVertex] = [], x_: [UInt16] = []
            let step = size / Float(n)
            for j in 0...n {
                for i in 0...n {
                    let px = Float(i) * step, py = Float(j) * step, h = Self.level(x + px, y + py), e = max(step * 0.5, 2)
                    let normal = normalize(Vec3(Self.level(x + px - e, y + py) - Self.level(x + px + e, y + py), Self.level(x + px, y + py - e) - Self.level(x + px, y + py + e), 2 * e))
                    v.append(TerrainVertex(position: [px, py, h], normal: normal, uv: [Float(i) / Float(n), 1 - Float(j) / Float(n)]))
                }
            }
            let w = n + 1
            for j in 0..<n { for i in 0..<n { let a = UInt16(j * w + i), b = a + UInt16(w); x_ += [a, a + 1, b, a + 1, b + 1, b] } }
            // Skirts.
            func edge(_ k: [Int]) {
                let base = UInt16(v.count)
                for i in k { var q = v[i]; q.pz -= size * 0.03; v.append(q) }
                for i in 0..<k.count - 1 { let a = UInt16(k[i]), b = UInt16(k[i + 1]), c = base + UInt16(i); x_ += [a, b, c, b, c + 1, c] }
            }
            edge((0..<w).map { $0 }); edge((0..<w).map { n * w + $0 }); edge((0..<w).map { $0 * w }); edge((0..<w).map { $0 * w + n })
            let picture = missing && id % 5 == 0 ? nil : Self.photo(device, queue, x, y, size, pixels)
            visible.append(TerrainTile(id: id, origin: [x, y, 0], vertices: device.makeBuffer(bytes: v, length: v.count * 32)!, indices: device.makeBuffer(bytes: x_, length: x_.count * 2)!, indexCount: x_.count, texture: picture, boundsMin: [x, y, -50], boundsMax: [x + size, y + size, 1500]))
        }
        for i in -4..<4 { for j in -4..<4 { tile(Float(i) * 1000, Float(j) * 1000, 1000, cells: 50, pixels: 512) } }
        for i in -5..<5 { for j in -5..<5 where !(i >= -1 && i < 1 && j >= -1 && j < 1) { tile(Float(i) * 4000, Float(j) * 4000, 4000, cells: 40, pixels: 256) } }
        for i in -3..<3 { for j in -3..<3 where !(i >= -1 && i < 1 && j >= -1 && j < 1) { tile(Float(i) * 20000, Float(j) * 20000, 20000, cells: 40, pixels: 128) } }
    }
    public func update(camera: CameraState, viewport: CGSize) {}
    nonisolated public func height(_ x: Float, _ y: Float) -> Float? { Self.level(x, y) }

    nonisolated public static func level(_ x: Float, _ y: Float) -> Float {
        let coast = x + 500 * sinf(y / 1900) + 160 * sinf(y / 510)
        if coast > 0 { return -0.3 }
        let inland = -coast
        let hills = powf(max(0, fbm(x / 2600 + 9, y / 2600, 6) - 0.28), 1.4) * 1500 * smooth(300, 6000, inland)
        return min(inland * 0.03, 12) + hills + 3 * noise(x / 90, y / 90) * smooth(50, 300, inland)
    }
    nonisolated static func smooth(_ a: Float, _ b: Float, _ x: Float) -> Float { let t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

    private static func photo(_ device: MTLDevice, _ queue: MTLCommandQueue, _ x0: Float, _ y0: Float, _ size: Float, _ n: Int) -> MTLTexture {
        var px = [UInt8](repeating: 255, count: n * n * 4)
        px.withUnsafeMutableBufferPointer { buffer in
            nonisolated(unsafe) let p = buffer
            DispatchQueue.concurrentPerform(iterations: n) { j in
                for i in 0..<n {
                    let x = x0 + (Float(i) + 0.5) / Float(n) * size, y = y0 + size - (Float(j) + 0.5) / Float(n) * size
                    let h = level(x, y)
                    var c: Vec3
                    if h < 0 { c = [0.05, 0.1, 0.15] } else {
                        // Fields, woods, bare rock, a beach, roads.
                        let fx = floorf((x + 30 * noise(y / 200, 1)) / 130), fy = floorf((y + 40 * noise(x / 300, 2)) / 90), k = noise(fx * 3.7, fy * 5.3)
                        let field = Vec3(0.42, 0.42, 0.26) * (0.75 + 0.5 * k) + Vec3(0.1, 0, -0.02) * noise(fx * 1.3 + 7, fy * 2.1)
                        let wood = Vec3(0.17, 0.23, 0.13) * (0.7 + 0.6 * noise(x / 7, y / 7)), rock = Vec3(0.5, 0.47, 0.42) * (0.8 + 0.4 * noise(x / 25, y / 40))
                        let woody = smooth(0.42, 0.55, fbm(x / 700, y / 700, 5) + h / 2500)
                        c = field + (wood - field) * woody
                        c += (rock - c) * smooth(500, 900, h)
                        if h < 3 { c = Vec3(0.75, 0.68, 0.52) }
                        if abs(fbm(x / 1500 + 4, y / 1500, 2) - 0.36) < 0.0035, h > 3 { c = [0.62, 0.6, 0.55] }
                        c *= 0.92 + 0.16 * noise(x / 3, y / 3)
                    }
                    let o = (j * n + i) * 4
                    p[o] = UInt8(min(255, c.x * 255)); p[o + 1] = UInt8(min(255, c.y * 255)); p[o + 2] = UInt8(min(255, c.z * 255))
                }
            }
        }
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm_srgb, width: n, height: n, mipmapped: true)
        d.usage = [.shaderRead, .renderTarget]
        let t = device.makeTexture(descriptor: d)!
        t.replace(region: MTLRegionMake2D(0, 0, n, n), mipmapLevel: 0, withBytes: px, bytesPerRow: n * 4)
        let c = queue.makeCommandBuffer()!, b = c.makeBlitCommandEncoder()!
        b.generateMipmaps(for: t); b.endEncoding(); c.commit(); c.waitUntilCompleted()
        return t
    }
}

/// Simple aircraft with everything that can move or come off.
public struct FakeModels: ModelSource {
    /// Seconds each one takes, to see the placeholders.
    var delay: Double
    public init(delay: Double = 0) { self.delay = delay }

    struct Mesh {
        var v: [ModelVertex] = [], x: [UInt32] = []
        mutating func box(_ lo: Vec3, _ hi: Vec3, uv: Vec2 = .zero) {
            for axis in 0..<3 { for s: Float in [-1, 1] {
                var n = Vec3.zero; n[axis] = s
                let a = (axis + 1) % 3, b = (axis + 2) % 3, base = UInt32(v.count)
                for (i, j) in [(0, 0), (1, 0), (1, 1), (0, 1)] {
                    var p = Vec3.zero; p[axis] = s < 0 ? lo[axis] : hi[axis]; p[a] = i == 0 ? lo[a] : hi[a]; p[b] = j == 0 ? lo[b] : hi[b]
                    v.append(ModelVertex(position: p, normal: n, uv: uv))
                }
                x += [0, 1, 2, 0, 2, 3].map { base + $0 }
            } }
        }
        /// Round body along x: (x, radius, height of the middle).
        mutating func body(_ rings: [Vec3], sides: Int, uv: (Float, Float) -> Vec2) {
            let base = UInt32(v.count), w = UInt32(sides + 1)
            for (i, r) in rings.enumerated() {
                let a = rings[max(0, i - 1)], b = rings[min(rings.count - 1, i + 1)], slope = (a.y - b.y) / max(abs(a.x - b.x), 1e-3)
                for k in 0...sides {
                    let t = Float(k) / Float(sides) * 2 * .pi
                    v.append(ModelVertex(position: [r.x, r.y * cosf(t), r.z + r.y * sinf(t)], normal: normalize(Vec3(a.x > b.x ? -slope : slope, cosf(t), sinf(t))), uv: uv(Float(i) / Float(rings.count - 1), Float(k) / Float(sides))))
                }
            }
            for i in 0..<UInt32(rings.count - 1) { for k in 0..<UInt32(sides) { let a = base + i * w + k; x += [a, a + 1, a + w, a + 1, a + w + 1, a + w] } }
        }
        /// A wing: chord from `front` back, between two sections, with a rounded upper side.
        mutating func wing(_ a: (at: Vec3, chord: Float), _ b: (at: Vec3, chord: Float), thick: Float, uvA: Vec2, uvB: Vec2, upright: Bool = false) {
            let n = 8, base = UInt32(v.count)
            for (s, uv) in [(a, uvA), (b, uvB)] {
                for k in 0...2 * n {
                    let t = Float(k) / Float(n) * .pi, c = (cosf(t) + 1) / 2, y = sinf(t) * thick * s.chord * 0.5 * (0.35 + 0.65 * c)
                    let p = Vec3(s.at.x - (1 - c) * s.chord, s.at.y + (upright ? y : 0), s.at.z + (upright ? 0 : y)), n0 = normalize(Vec3(cosf(t) * 0.25, 0, sinf(t) + 0.001))
                    v.append(ModelVertex(position: p, normal: upright ? Vec3(n0.x, n0.z, 0) : n0, uv: [uv.x, uv.y + (1 - c) * 0.3]))
                }
            }
            let w = UInt32(2 * n + 1)
            for k in 0..<UInt32(2 * n) { x += [base + k, base + k + 1, base + k + w, base + k + 1, base + k + w + 1, base + k + w] }
        }
        func part(_ m: ModelPart.Motion = .fixed, _ s: Section? = nil, textured: Bool = true, _ c: Vec3 = [1, 1, 1], rough: Float = 0.45, metal: Float = 0, opacity: Float = 1) -> ModelPart {
            ModelPart(motion: m, section: s, vertices: v, indices: x, textured: textured, color: c, roughness: rough, metallic: metal, opacity: opacity)
        }
    }

    public func model(_ plane: PlaneID, paint: Paint) -> Model {
        if delay > 0 { Thread.sleep(forTimeInterval: delay) }
        let s = plane.spec, L = s.length, B = s.span / 2, r = L * 0.075, c = min(s.area / s.span * 1.25, L * 0.4)
        let engines: [Float] = s.span > 15 ? [B * 0.35, -B * 0.35] : [0]
        var parts: [ModelPart] = []
        var body = Mesh()
        body.body([[L * 0.46, r * 0.55, 0], [L * 0.44, r * 0.85, 0], [L * 0.3, r, 0], [L * 0.05, r * 1.05, 0.05], [-L * 0.2, r * 0.7, 0.12], [-L * 0.3, r * 0.5, 0.16]], sides: 28) { [$0 * 0.5, $1 * 0.25 + 0.7] }
        parts.append(body.part())
        var tail = Mesh()
        tail.body([[-L * 0.3, r * 0.5, 0.16], [-L * 0.52, r * 0.12, 0.28]], sides: 20) { [0.5 + $0 * 0.3, $1 * 0.25 + 0.7] }
        tail.wing(([-L * 0.42, 0, 0.25], L * 0.1), ([-L * 0.44, B * 0.35, 0.25], L * 0.06), thick: 0.1, uvA: [0.1, 0.05], uvB: [0.2, 0.05])
        tail.wing(([-L * 0.42, 0, 0.25], L * 0.1), ([-L * 0.44, -B * 0.35, 0.25], L * 0.06), thick: 0.1, uvA: [0.1, 0.05], uvB: [0.2, 0.05])
        tail.wing(([-L * 0.4, 0, 0.2], L * 0.12), ([-L * 0.46, 0, L * 0.17], L * 0.06), thick: 0.09, uvA: [0.9, 0.6], uvB: [0.9, 0.6], upright: true)
        parts.append(tail.part(.fixed, .tail))
        var elevator = Mesh()
        for q: Float in [1, -1] { elevator.wing(([-L * 0.52, q * 0.1, 0.25], L * 0.05), ([-L * 0.5, q * B * 0.35, 0.25], L * 0.035), thick: 0.12, uvA: [0.1, 0.05], uvB: [0.2, 0.05]) }
        var e = elevator.part(.elevator, .tail); e.pivot = [-L * 0.515, 0, 0.25]; e.axis = [0, 1, 0]; e.maxAngle = 0.4
        parts.append(e)
        var rudder = Mesh()
        rudder.wing(([-L * 0.52, 0, 0.25], L * 0.06), ([-L * 0.52, 0, L * 0.17], L * 0.05), thick: 0.1, uvA: [0.9, 0.6], uvB: [0.9, 0.6], upright: true)
        var ru = rudder.part(.rudder, .tail); ru.pivot = [-L * 0.52, 0, 0.3]; ru.axis = [0, 0, 1]; ru.maxAngle = -0.4
        parts.append(ru)
        for (q, whole, tip, motion) in [(Float(1), Section.wingL, Section.tipL, ModelPart.Motion.aileronL), (-1, .wingR, .tipR, .aileronR)] {
            var w = Mesh(), t = Mesh(), a = Mesh()
            w.wing(([c * 0.5, 0, -r * 0.4], c), ([c * 0.42, q * B * 0.62, -r * 0.2], c * 0.75), thick: 0.13, uvA: [0.0, 0.0], uvB: [0.31, 0.0])
            t.wing(([c * 0.42, q * B * 0.62, -r * 0.2], c * 0.58), ([c * 0.2, q * B, 0], c * 0.3), thick: 0.12, uvA: [0.31, 0.0], uvB: [0.5, 0.0])
            a.wing(([c * -0.15, q * B * 0.62, -r * 0.2], c * 0.17), ([c * -0.1, q * B * 0.97, 0], c * 0.12), thick: 0.2, uvA: [0.31, 0.28], uvB: [0.5, 0.28])
            parts += [w.part(.fixed, whole), t.part(.fixed, tip)]
            var ap = a.part(motion, tip); ap.pivot = [c * -0.14, 0, -r * 0.1]; ap.axis = [0, 1, 0]; ap.maxAngle = 0.35 * q
            parts.append(ap)
        }
        var glass = Mesh()
        glass.body([[L * 0.14, 0.05, r * 0.9], [L * 0.09, r * 0.5, r * 0.95], [0, r * 0.6, r * 0.95], [-L * 0.1, 0.05, r * 0.8]], sides: 16) { _, _ in .zero }
        parts.append(glass.part(textured: false, [0.35, 0.48, 0.56], rough: 0.05, opacity: 0.3))
        var exhausts: [Vec3] = []
        for (i, y) in engines.enumerated() {
            let nose = y == 0 ? L * 0.46 : L * 0.25, R = min(1.7, B * 0.3)
            if y != 0 { var m = Mesh(); m.body([[nose, 0.35, 0], [nose - 0.3, 0.6, 0], [nose - 2, 0.6, 0], [-1, 0.1, 0]], sides: 20) { _, _ in [0.05, 0.05] }; parts.append(m.part(.fixed, y > 0 ? .wingL : .wingR)) }
            var blades = Mesh()
            for k in 0..<3 {
                let t = Float(k) * 2.0944, d = Vec3(0, cosf(t), sinf(t)), n = Vec3(0.3, -sinf(t), cosf(t)) * 0.11, b0 = UInt32(blades.v.count)
                for p in [d * 0.1 - n, d * 0.1 + n, d * R + n * 0.6, d * R - n * 0.6] { blades.v.append(ModelVertex(position: p + [nose + 0.12, y, 0], normal: [1, 0, 0], uv: .zero)) }
                blades.x += [b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3]
            }
            blades.body([[nose + 0.45, 0.02, 0], [nose + 0.2, 0.17, 0], [nose, 0.24, 0]], sides: 12) { _, _ in .zero }
            if y != 0 { for q in blades.v.indices where q >= 12 { blades.v[q].py += y } }
            var bp = blades.part(.propeller(i), textured: false, [0.03, 0.03, 0.03]); bp.pivot = [nose, y, 0]
            var disc = Mesh()
            disc.v = [ModelVertex(position: [nose + 0.12, y, 0], normal: [1, 0, 0], uv: .zero)] + (0...32).map { let t = Float($0) / 32 * 2 * .pi; return ModelVertex(position: [nose + 0.12, y + R * cosf(t), R * sinf(t)], normal: [1, 0, 0], uv: .zero) }
            for k in 1...32 as ClosedRange<UInt32> { disc.x += [0, k, k + 1] }
            var dp = disc.part(.propellerDisc(i), textured: false, [0.015, 0.015, 0.012], rough: 0.9, opacity: 0.13); dp.pivot = [nose, y, 0]
            parts += [bp, dp]
            exhausts += [[nose - L * 0.1, y + r * 0.95, -0.1], [nose - L * 0.1, y - r * 0.95, -0.1]]
        }
        var far = Mesh()
        far.body([[L * 0.48, 0.05, 0], [L * 0.4, r, 0], [0, r, 0.05], [-L * 0.52, r * 0.12, 0.28]], sides: 7) { [$0 * 0.8, $1 * 0.25 + 0.7] }
        for q: Float in [1, -1] {
            far.wing(([c * 0.5, 0, -r * 0.4], c), ([c * 0.2, q * B, 0], c * 0.45), thick: 0.1, uvA: [0, 0], uvB: [0.5, 0])
            far.wing(([-L * 0.42, 0, 0.25], L * 0.15), ([-L * 0.44, q * B * 0.35, 0.25], L * 0.09), thick: 0.1, uvA: [0.1, 0.05], uvB: [0.2, 0.05])
        }
        far.wing(([-L * 0.4, 0, 0.2], L * 0.18), ([-L * 0.46, 0, L * 0.17], L * 0.1), thick: 0.09, uvA: [0.9, 0.6], uvB: [0.9, 0.6], upright: true)
        return Model(parts: parts, far: [far.part()], livery: Self.livery(paint), eye: [0, 0, r * 1.2], exhausts: exhausts)
    }
    static func livery(_ paint: Paint) -> CGImage? {
        let n = 1024, g = CGContext(data: nil, width: n, height: n, bitsPerComponent: 8, bytesPerRow: n * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
        g.translateBy(x: 0, y: CGFloat(n)); g.scaleBy(x: 1, y: -1)
        let c: (CGFloat, CGFloat, CGFloat) = switch paint { case .red: (0.62, 0.12, 0.1); case .blue: (0.12, 0.3, 0.6); case .silver: (0.75, 0.77, 0.8); default: (0.4, 0.42, 0.3) }
        g.setFillColor(red: c.0, green: c.1, blue: c.2, alpha: 1); g.fill([CGRect(x: 0, y: 0, width: n, height: n)])
        g.setFillColor(red: c.0 * 0.7, green: c.1 * 0.75, blue: c.2 * 0.7, alpha: 1)
        for i in 0..<40 { g.fillEllipse(in: CGRect(x: (i * 397) % n, y: (i * 211) % n, width: 90 + i * 3, height: 60)) }
        g.setStrokeColor(red: 0, green: 0, blue: 0, alpha: 0.35)
        for i in 0..<24 { g.stroke(CGRect(x: i * 43, y: 0, width: 1, height: n)); g.stroke(CGRect(x: 0, y: i * 43, width: n, height: 1)) }
        for (k, w) in [(CGFloat(1), 60.0), (0.1, 30.0)] { g.setFillColor(red: 1, green: k, blue: k, alpha: 1); g.fillEllipse(in: CGRect(x: 380 - w, y: 160 - w * 1.8, width: w * 2, height: w * 3.6)) }
        return g.makeImage()
    }
    public func model(_ kind: GroundInstance.Kind, side: Side) -> Model {
        var m = Mesh(), c = Vec3(0.1, 0.1, 0.06)
        switch kind {
        case .ship: c = [0.2, 0.22, 0.24]; m.box([-40, -6, -3], [40, 6, 5]); m.box([-15, -4, 5], [5, 4, 12]); m.box([-6, -1.5, 12], [-2, 1.5, 18])
        case .boat: c = [0.3, 0.3, 0.3]; m.box([-8, -2, -1], [8, 2, 1.5]); m.box([-3, -1.4, 1.5], [2, 1.4, 3.5])
        case .searchlight: m.box([-0.8, -0.8, 0], [0.8, 0.8, 2])
        case .bridge(let length, _): c = [0.3, 0.2, 0.1]; m.box([-length / 2, -1.7, 1], [length / 2, 1.7, 1.4])
        case .parked(let p): return model(p, paint: side == .rep ? .blue : .red)
        default: m.box([-3, -1, 0.4], [1, 1, 2.6]); m.box([1.2, -0.95, 0.4], [3, 0.95, 1.9])
        }
        return Model(parts: [m.part(textured: false, c)], far: [], livery: nil, eye: .zero, exhausts: [])
    }
    public func missile() -> Model {
        var m = Mesh()
        m.body([[1.1, 0.01, 0], [0.85, 0.09, 0], [-0.85, 0.09, 0]], sides: 10) { _, _ in .zero }
        m.box([-0.87, -0.31, -0.01], [-0.53, 0.31, 0.01]); m.box([-0.87, -0.01, -0.31], [-0.53, 0.01, 0.31])
        return Model(parts: [m.part(textured: false, [0.75, 0.73, 0.68])], far: [], livery: nil, eye: .zero, exhausts: [])
    }
    public func bomb() -> Model { var m = Mesh(); m.body([[0.8, 0.02, 0], [0.4, 0.22, 0], [-0.4, 0.2, 0], [-0.9, 0.05, 0]], sides: 10) { _, _ in .zero }; return Model(parts: [m.part(textured: false, [0.05, 0.06, 0.05])], far: [], livery: nil, eye: .zero, exhausts: []) }
    public func heavyGun() -> (mount: Model, barrel: Model) { (bomb(), bomb()) }
    public func machineGun() -> Model { bomb() }
}
