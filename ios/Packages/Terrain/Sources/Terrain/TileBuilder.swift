// Turns heights and a photo into what the GPU draws, in the background (combat/src/terrain/mesh.ts and terrain.worker.ts).
import Core
import Foundation
import Metal
import simd

/// A tile ready to draw.
struct BuiltTile: @unchecked Sendable {
    var vertices: MTLBuffer
    var segments: Int
    var origin: Vec3
    /// In the world, skirts not included.
    var boundsMin: Vec3, boundsMax: Vec3
    var texture: MTLTexture?
    var bytes: Int
}

struct TileBuilder: @unchecked Sendable {
    let device: MTLDevice, geo: Geo, elevation: Elevation, photos: Photos

    /// Cells per side: 64 where the ground needs them, 32 where nobody would see the difference, 8 for the sea.
    static let segments = [8, 32, 64]
    private static func segments(_ t: TileID, _ s: Sampler) -> Int {
        s.h.withUnsafeBufferPointer { h in
            var top: Float = 0, off: Float = 0
            for j in 0...64 {
                let v = Float(j) / 64
                for i in 0...64 {
                    let u = Float(i) / 64, p = s.at(h, u, v)
                    top = max(top, p)
                    // How far a coarser cell would be from the ground in its middle.
                    if i & 1 == 1, j & 1 == 0 { off = max(off, abs(p - (s.at(h, u - 1 / 64, v) + s.at(h, u + 1 / 64, v)) / 2)) }
                    if j & 1 == 1, i & 1 == 0 { off = max(off, abs(p - (s.at(h, u, v - 1 / 64) + s.at(h, u, v + 1 / 64)) / 2)) }
                }
            }
            if top <= 0 { return 8 }
            // Beyond 17 there are no finer heights, and up to 11 it is over 35 km away, in the haze. In between, a tile is
            // some 400 pixels wide on the screen: this is one pixel.
            let size = Float(2 * Geo.half * cos(Geo.tileLat(Double(t.y), t.z) * .pi / 180) / Double(1 << t.z))
            return t.z > 17 || t.z < 12 || off < size * 0.0025 ? 32 : 64
        }
    }
    static func gridCount(_ seg: Int) -> Int { (seg + 1) * (seg + 1) }
    static func vertexCount(_ seg: Int) -> Int { gridCount(seg) + 4 * seg }
    static func skirt(_ size: Float) -> Float { max(5, size * 0.04) }

    /// Edge vertices, walked once around clockwise from the north-west corner.
    static func ring(_ seg: Int) -> [Int] {
        let s = seg + 1
        return (0..<seg).map { $0 } + (0..<seg).map { $0 * s + seg } + (0..<seg).map { seg * s + seg - $0 } + (0..<seg).map { (seg - $0) * s }
    }
    /// Counter-clockwise from above.
    static func indices(_ seg: Int) -> [UInt16] {
        let s = seg + 1
        var out: [UInt16] = []
        out.reserveCapacity(seg * seg * 6 + seg * 24)
        for j in 0..<seg {
            for i in 0..<seg {
                let a = j * s + i, b = a + 1, c = a + s, d = c + 1
                for k in [a, c, b, b, c, d] { out.append(UInt16(k)) }
            }
        }
        let r = ring(seg), base = gridCount(seg)
        for k in 0..<r.count {
            let n = (k + 1) % r.count
            for v in [r[k], r[n], base + k, r[n], base + n, base + k] { out.append(UInt16(v)) }
        }
        return out
    }

    func build(_ t: TileID) async throws -> BuiltTile {
        async let photo = photos.load(t)
        async let heights = elevation.sampler(t)
        let (p, h) = try await (photo, heights)
        try Task.checkCancellation()
        var tile = try mesh(t, h)
        if let p {
            tile.texture = try texture(photos.pixels(p, t, h))
            tile.bytes += Photos.size * Photos.size * 4 * 4 / 3
        }
        return tile
    }

    func mesh(_ t: TileID, _ heights: Sampler) throws -> BuiltTile {
        let seg = Self.segments(t, heights), s = seg + 1, n = Self.gridCount(seg), count = Self.vertexCount(seg)
        guard let buffer = device.makeBuffer(length: count * MemoryLayout<TerrainVertex>.stride, options: .storageModeShared) else { throw StoreError.undecodable("no memory") }
        let out = buffer.contents().bindMemory(to: TerrainVertex.self, capacity: count)

        let north = Double(t.y), west = Double(t.x)
        let middle = geo.local(Geo.tileLat(north + 0.5, t.z), Geo.tileLon(west + 0.5, t.z))
        let lons = (0...seg).map { Geo.tileLon(west + Double($0) / Double(seg), t.z) }
        var lo = Vec3(repeating: .infinity), hi = -lo
        let step: Float = 0.5 / 64 // for every tile, so that neighbours agree
        heights.h.withUnsafeBufferPointer { h in
            for j in 0...seg {
                let v = Float(j) / Float(seg), lat = Geo.tileLat(north + Double(j) / Double(seg), t.z)
                // A tile's width in metres at this latitude, and the slope between half a cell to each side.
                let width = Float(2 * Geo.half * cos(lat * .pi / 180) / Double(1 << t.z)), run = 2 * step * width
                for i in 0...seg {
                    let u = Float(i) / Float(seg)
                    // Tiles are Mercator squares, and those are turned and bent in UTM: every vertex by itself.
                    let e = geo.local(lat, lons[i]) - middle
                    let p = Vec3(Float(e.x), Float(e.y), heights.at(h, u, v))
                    lo = simd_min(lo, p); hi = simd_max(hi, p)
                    let east = (heights.at(h, u + step, v) - heights.at(h, u - step, v)) / run
                    let up = (heights.at(h, u, v - step) - heights.at(h, u, v + step)) / run
                    let a = Float(geo.convergence(lat, lons[i])), c = cos(a), d = sin(a)
                    let normal = simd_normalize(Vec3(-(east * c - up * d), -(east * d + up * c), 1))
                    out[j * s + i] = TerrainVertex(position: p, normal: normal, uv: [u, v])
                }
            }
        }
        // Skirts: the edge again, lower. They hide the cracks between tiles of different detail.
        let drop = Self.skirt(out[seg].px - out[0].px)
        for (k, from) in Self.ring(seg).enumerated() {
            out[n + k] = out[from]
            out[n + k].pz -= drop
        }
        let origin = Vec3(Float(middle.x), Float(middle.y), 0)
        return BuiltTile(vertices: buffer, segments: seg, origin: origin, boundsMin: lo + origin, boundsMax: hi + origin, texture: nil, bytes: buffer.length)
    }

    func texture(_ pixels: [UInt8]) throws -> MTLTexture {
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm_srgb, width: Photos.size, height: Photos.size, mipmapped: true)
        d.usage = .shaderRead
        d.storageMode = .shared
        guard let t = device.makeTexture(descriptor: d) else { throw StoreError.undecodable("no memory") }
        var p = pixels, n = Photos.size
        for level in 0..<d.mipmapLevelCount {
            if level > 0 { p = Pixels.half(p, n); n /= 2 }
            p.withUnsafeBytes { t.replace(region: MTLRegionMake2D(0, 0, n, n), mipmapLevel: level, withBytes: $0.baseAddress!, bytesPerRow: n * 4) }
        }
        return t
    }
}
