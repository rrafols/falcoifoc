// Where there is sea near the camera, the wakes of ships and the rings of what falls in: combat/src/sea.ts.
import Core
import Metal
import simd

struct SeaState {
    static let cells = 40, cell: Float = 24
    /// Points a side of the surface, and metres between them.
    static let across = 192, every: Float = 4
    static let high: Float = 320 // m: from higher up the shape can't be made out

    private(set) var rings = [F4](repeating: F4(0, 0, -1, 1), count: 10)
    private(set) var wakes = [F4](repeating: .zero, count: 12)
    private var ring = 0
    /// No sea this near the middle (m), only rivers.
    var inland: Float = 0
    private var filling = [UInt8](repeating: 0, count: cells * cells), filled = 0, next = Vec2.zero
    private(set) var corner = Vec2.zero
    /// There is some sea near the camera.
    private(set) var any = false
    private var masks: [MTLTexture] = [], mask = 0
    private var ships: [Int: (at: Vec3, way: Vec2, speed: Float, seen: Int)] = [:], frame = 0

    init(_ device: MTLDevice) throws {
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .r8Unorm, width: Self.cells, height: Self.cells, mipmapped: false)
        d.storageMode = .shared
        // Four: the GPU may still be reading the last three.
        for _ in 0..<4 { guard let t = device.makeTexture(descriptor: d) else { throw RendererError.noMemory }; masks.append(t) }
    }
    var texture: MTLTexture { masks[mask] }

    mutating func reset() {
        for i in rings.indices { rings[i].z = -1 }
        for i in wakes.indices { wakes[i] = .zero }
        ships.removeAll()
        any = false
        filled = 0
    }
    mutating func splash(_ at: Vec3, _ size: Float) {
        ring = (ring + 1) % rings.count
        rings[ring] = F4(at.x, at.y, 0, size)
    }

    mutating func update(_ dt: Float, camera: Vec3, ground: Ground?, things: [GroundInstance], length: (GroundInstance) -> Float) {
        frame += 1
        for i in rings.indices where rings[i].z >= 0 { rings[i].z += dt; if rings[i].z > 9 { rings[i].z = -1 } }
        var n = 0
        for i in wakes.indices { wakes[i] = .zero }
        for g in things where g.kind == .ship || g.kind == .boat {
            var s = ships[g.id] ?? (g.position, .zero, 0, frame)
            if dt > 0.001 {
                let v = Vec2(g.position.x - s.at.x, g.position.y - s.at.y) / dt, speed = simd.length(v)
                if speed > 0.3, speed < 60 { s.way = v / speed; s.speed += (speed - s.speed) * min(1, dt * 2) } else { s.speed *= 0.98 }
                s.at = g.position
            }
            s.seen = frame
            ships[g.id] = s
            if s.speed > 0.5, n < 6, distance(g.position, camera) < 6000 {
                let long = length(g)
                wakes[n * 2] = F4(g.position.x - s.way.x * long * 0.45, g.position.y - s.way.y * long * 0.45, s.way.x, s.way.y)
                wakes[n * 2 + 1] = F4(long, s.speed, 0, 0)
                n += 1
            }
        }
        if frame % 300 == 0 { ships = ships.filter { $0.value.seen > frame - 300 } }
        // Where the sea is, some points in each frame; the new map takes over once it is complete.
        guard camera.z < Self.high, let ground else { any = false; return }
        let c = Self.cells
        if filled == 0 { next = Vec2((camera.x / Self.cell - Float(c) / 2).rounded(), (camera.y / Self.cell - Float(c) / 2).rounded()) * Self.cell }
        let end = min(c * c, filled + (any ? 320 : c * c))
        while filled < end {
            let x = next.x + (Float(filled % c) + 0.5) * Self.cell, y = next.y + (Float(filled / c) + 0.5) * Self.cell
            filling[filled] = (ground.height(x, y) ?? 9) < 0.35 && hypotf(x, y) >= inland * 1.2 ? 255 : 0
            filled += 1
        }
        if filled == c * c {
            filled = 0
            corner = next
            any = filling.contains(255)
            mask = (mask + 1) % masks.count
            masks[mask].replace(region: MTLRegionMake2D(0, 0, c, c), mipmapLevel: 0, withBytes: filling, bytesPerRow: c)
        }
    }

    func write(_ to: UnsafeMutablePointer<F4>, camera: Vec3) {
        for i in 0..<10 { to[i] = rings[i] }
        for i in 0..<12 { to[10 + i] = wakes[i] }
        let e = Self.every
        to[22] = F4(corner.x, corner.y, Float(Self.cells) * Self.cell, 0)
        to[23] = F4((camera.x / e).rounded() * e, (camera.y / e).rounded() * e, Float(Self.across), e)
    }
    static let uniformCount = 24
}
