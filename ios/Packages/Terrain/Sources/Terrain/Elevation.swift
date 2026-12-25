// Heights (combat/src/terrain/terrain.worker.ts and patches.ts): Mapterhorn's 2 m model in Terrarium format, with the
// global Terrarium tiles as a fallback, and ICGC's 5 m model where Mapterhorn is wrong.
import Foundation

/// A square of height samples (m, never below the sea). Pixels are counted over a world 2^level pixels wide.
final class HeightGrid: @unchecked Sendable {
    let level: Int, x0: Int, y0: Int, size: Int
    fileprivate(set) var h: [Float]
    init(level: Int, x0: Int, y0: Int, size: Int, h: [Float]) { self.level = level; self.x0 = x0; self.y0 = y0; self.size = size; self.h = h }

    func contains(_ x: Int, _ y: Int) -> Bool { x >= x0 && y >= y0 && x < x0 + size && y < y0 + size }
}

final class Elevation: Sendable {
    /// Finest used, as tiles of 256 pixels: about 3.6 m per pixel.
    static let maxZoom = 15
    /// Terrarium has 30 m data: finer tiles add nothing.
    static let terrariumMaxZoom = 12

    private let store: TileStore, place: String?, keep: Bool
    private let quads = SharedLoads<TileID, HeightGrid?>(limit: 28) // 1 MB each
    private let terrarium = SharedLoads<TileID, HeightGrid>(limit: 24)
    private let icgc = SharedLoads<TileID, HeightGrid>(limit: 12)

    init(store: TileStore, place: String?, keep: Bool = false) { self.store = store; self.place = place; self.keep = keep }

    func forgetAll() { quads.removeAll(); terrarium.removeAll(); icgc.removeAll() }

    /// Heights for the 256-pixel tile, perhaps from a coarser one.
    func grid(_ t: TileID) async throws -> HeightGrid {
        do {
            // 512-pixel tiles, one level coarser. 404 = nothing finer there.
            var q = t.up(1)
            while q.z >= 6 {
                if let g = try await quad(q) { return g }
                q = q.up(1)
            }
        } catch {
            // For offline play only the real thing is kept.
            if keep || error is CancellationError || Task.isCancelled { throw error }
        }
        let c = t.up(max(0, t.z - Self.terrariumMaxZoom))
        return try await terrarium.get(c) { [self] in
            let hosts = ["https://s3.amazonaws.com/elevation-tiles-prod", "https://elevation-tiles-prod.s3.amazonaws.com", "https://elevation-tiles-prod.s3.us-east-1.amazonaws.com"]
            let r = Resource(path: "terrarium/\(c).png", url: "\(hosts[(c.x * 31 + c.y) % hosts.count])/terrarium/\(c).png")
            guard let g = try await load(r, c, 256, Self.terrariumHeight) else { throw StoreError.http(404) }
            return g
        }
    }

    private func quad(_ q: TileID) async throws -> HeightGrid? {
        try await quads.get(q) { [self] in
            let r = Resource(path: "mapterhorn/\(q).webp", url: "https://tiles.mapterhorn.com/\(q).webp")
            guard let g = try await load(r, q, 512, Self.terrariumHeight) else { return nil }
            // Without the correction a false peak is still better than a hole.
            do { try await patch(g) } catch { if keep || Task.isCancelled { throw error } }
            return g
        }
    }

    /// (R * 256 + G + B / 256) - 32768
    @Sendable private static func terrariumHeight(_ r: Float, _ g: Float, _ b: Float) -> Float { r * 256 + g + b / 256 - 32768 }

    private func load(_ r: Resource, _ t: TileID, _ size: Int, _ height: @Sendable (Float, Float, Float) -> Float) async throws -> HeightGrid? {
        guard let d = try await store.data(r, place: place, keep: keep) else { return nil }
        guard let p = Pixels.rgbx(d, size: size, raw: true) else {
            store.forget(r, place: place)
            throw StoreError.undecodable(r.path)
        }
        let h = [Float](unsafeUninitializedCapacity: size * size) { out, n in
            p.withUnsafeBufferPointer { p in
                // The sea floor, and the Ebre delta's few dm below the sea, become sea level.
                for i in 0..<size * size { out[i] = max(0, height(Float(p[i * 4]), Float(p[i * 4 + 1]), Float(p[i * 4 + 2]))) }
            }
            n = size * size
        }
        return HeightGrid(level: t.z + size.trailingZeroBitCount, x0: t.x * size, y0: t.y * size, size: size, h: h)
    }

    // MARK: corrections

    /// Places where Mapterhorn has false triangles, needles and wedges up to 380 m high, where the survey had no data.
    /// Centre, and half the size east-west and north-south (m).
    private static let patches: [(lat: Double, lon: Double, east: Double, north: Double)] = [
        // Around Núria
        (42.3583, 2.0695, 480, 350),
        (42.3565, 2.0605, 170, 140),
        (42.3596, 2.0838, 400, 230),
        (42.3771, 2.1073, 130, 140),
        (42.379, 2.1239, 340, 420),
        (42.414, 2.2137, 430, 340),
        (42.4829, 1.7904, 420, 210), // ICGC's own seam at the border is just north of it
        // South-west of Montserrat
        (41.4517, 1.6241, 340, 330),
        (41.4483, 1.619, 270, 340),
    ]
    private static let blend = 70.0 // m from the edge of a patch to where it counts in full

    private func icgcTile(_ t: TileID) async throws -> HeightGrid {
        try await icgc.get(t) { [self] in
            let r = Resource(path: "icgc/\(t).png", url: "https://tilemaps.icgc.cat/tileserver/tileserver.php/terreny-5m-30m-rgb-extent/\(t).png")
            // Mapbox terrain-RGB
            guard let g = try await load(r, t, 256, { r, g, b in r * 6553.6 + g * 25.6 + b * 0.1 - 10000 }) else { throw StoreError.http(404) }
            return g
        }
    }

    /// Only before anyone else sees the grid.
    private func patch(_ g: HeightGrid) async throws {
        let z = g.level - 8 // as tiles of 256 pixels
        for p in Self.patches {
            let mLat = 111_100.0, mLon = 111_320 * cos(p.lat * .pi / 180)
            func px(_ lon: Double) -> Double { Geo.tileX(lon, z) * 256 - 0.5 }
            func py(_ lat: Double) -> Double { Geo.tileY(lat, z) * 256 - 0.5 }
            let x0 = max(g.x0, Int(px(p.lon - p.east / mLon).rounded(.up))), x1 = min(g.x0 + g.size - 1, Int(px(p.lon + p.east / mLon).rounded(.down)))
            let y0 = max(g.y0, Int(py(p.lat + p.north / mLat).rounded(.up))), y1 = min(g.y0 + g.size - 1, Int(py(p.lat - p.north / mLat).rounded(.down)))
            guard x0 <= x1, y0 <= y1 else { continue }
            let iz = min(z, 14), s = Double(1 << (z - iz))
            // Pixel of ICGC's model under a pixel of this grid.
            func from(_ i: Int) -> Double { (Double(i) + 0.5) / s - 0.5 }
            var near: [TileID: HeightGrid] = [:]
            for y in Int(from(y0).rounded(.down)) >> 8...(Int(from(y1).rounded(.down)) + 1) >> 8 {
                for x in Int(from(x0).rounded(.down)) >> 8...(Int(from(x1).rounded(.down)) + 1) >> 8 { near[TileID(iz, x, y)] = try await icgcTile(TileID(iz, x, y)) }
            }
            func at(_ x: Int, _ y: Int) -> Float { near[TileID(iz, x >> 8, y >> 8)]?.h[(y & 255) * 256 + x & 255] ?? 0 }
            for j in y0...y1 {
                let v = from(j), y = Int(v.rounded(.down)), ty = Float(v - Double(y))
                let dn = p.north - abs(Geo.tileLat((Double(j) + 0.5) / 256, z) - p.lat) * mLat
                for i in x0...x1 {
                    let u = from(i), x = Int(u.rounded(.down)), tx = Float(u - Double(x))
                    let de = p.east - abs(Geo.tileLon((Double(i) + 0.5) / 256, z) - p.lon) * mLon
                    let k = Float(min(1, max(0, min(de, dn) / Self.blend))), w = k * k * (3 - 2 * k)
                    let h = (at(x, y) * (1 - tx) + at(x + 1, y) * tx) * (1 - ty) + (at(x, y + 1) * (1 - tx) + at(x + 1, y + 1) * tx) * ty
                    let o = (j - g.y0) * g.size + i - g.x0
                    g.h[o] += (h - g.h[o]) * w
                }
            }
        }
    }

    // MARK: sampling

    /// Heights under a tile plus a border from its neighbours, so that heights and slopes on its edges are the same
    /// seen from both sides.
    func sampler(_ t: TileID) async throws -> Sampler {
        let ez = min(t.z, Self.maxZoom), sh = t.z - ez, e = t.up(sh), n = 256 >> sh, pad = Sampler.pad
        // First pixel of the tile, over the world.
        let px = t.x * n, py = t.y * n
        let main = try await grid(e)
        var grids = [main]
        // Neighbouring tiles under the border, if the grid at hand doesn't have them already.
        let world = 1 << ez
        for y in (py - pad) >> 8...(py + n + pad - 1) >> 8 {
            for x in (px - pad) >> 8...(px + n + pad - 1) >> 8 where y >= 0 && y < world {
                let k = TileID(ez, x, y)
                if k == e || Self.covers(main, k) || grids.contains(where: { Self.covers($0, k) }) { continue }
                do { grids.append(try await grid(k)) } catch { if Task.isCancelled { throw CancellationError() } } // a missing neighbour isn't a failure
            }
        }
        let w = n + 2 * pad, level = ez + 8
        let h = [Float](unsafeUninitializedCapacity: w * w) { out, count in
            var g = main
            for j in 0..<w {
                for i in 0..<w {
                    let x = px - pad + i, y = py - pad + j
                    let s = level - g.level
                    if !g.contains(x >> s, y >> s) || g !== main { g = Self.contains(main, level, x, y) ? main : grids.first { Self.contains($0, level, x, y) } ?? main }
                    out[j * w + i] = Self.value(g, level, x, y)
                }
            }
            count = w * w
        }
        return Sampler(h: h, width: w, pixels: Float(n))
    }

    private static func covers(_ g: HeightGrid, _ t: TileID) -> Bool { contains(g, t.z + 8, t.x << 8, t.y << 8) }
    private static func contains(_ g: HeightGrid, _ level: Int, _ x: Int, _ y: Int) -> Bool { let s = level - g.level; return g.contains(x >> s, y >> s) }
    /// Height at a pixel of a level; from a coarser grid, in between its pixels' centres.
    private static func value(_ g: HeightGrid, _ level: Int, _ x: Int, _ y: Int) -> Float {
        if g.level == level { return g.h[min(max(y - g.y0, 0), g.size - 1) * g.size + min(max(x - g.x0, 0), g.size - 1)] }
        let s = Double(1 << (level - g.level))
        let fx = (Double(x) + 0.5) / s - Double(g.x0) - 0.5, fy = (Double(y) + 0.5) / s - Double(g.y0) - 0.5
        return g.h.withUnsafeBufferPointer { bilinear($0, g.size, Float(fx), Float(fy)) }
    }
}

@inline(__always) func bilinear(_ h: UnsafeBufferPointer<Float>, _ w: Int, _ x: Float, _ y: Float) -> Float {
    let fx = min(max(x, 0), Float(w - 1)), fy = min(max(y, 0), Float(w - 1))
    let i = min(Int(fx), w - 2), j = min(Int(fy), w - 2), tx = fx - Float(i), ty = fy - Float(j), k = j * w + i
    return (h[k] * (1 - tx) + h[k + 1] * tx) * (1 - ty) + (h[k + w] * (1 - tx) + h[k + w + 1] * tx) * ty
}

/// Heights over a tile: (0, 0) its north-west corner, (1, 1) the south-east one, and a little beyond.
struct Sampler: Sendable {
    static let pad = 5
    let h: [Float], width: Int, pixels: Float
    @inline(__always) func at(_ p: UnsafeBufferPointer<Float>, _ u: Float, _ v: Float) -> Float {
        bilinear(p, width, u * pixels + Float(Self.pad) - 0.5, v * pixels + Float(Self.pad) - 0.5)
    }
}
