// Ground photos (combat/src/terrain/photos.ts): today's of the Spanish survey (PNOA), or for the battles of the Civil
// War the American flight of 1956-57, in black and white with soft colour from today's.
import Foundation
import simd

struct Photos: Sendable {
    let store: TileStore
    let old: Bool
    var place: String?
    var keep = false
    private let colours = SharedLoads<TileID, [UInt8]?>(limit: 24)

    init(store: TileStore, old: Bool, place: String?, keep: Bool = false) { self.store = store; self.old = old; self.place = place; self.keep = keep }

    static let size = 256
    /// The old photos have about 1 m of detail, 0.9 m per pixel at 17.
    var maxZoom: Int { old ? 17 : 18 }
    /// One coarse modern tile colours the 64 tiles three levels below it.
    private static let colourLevels = 3

    static func modern(_ t: TileID) -> Resource {
        Resource(path: "pnoa/\(t.z)/\(t.x)/\(t.y).jpg", url: "https://www.ign.es/wmts/pnoa-ma?layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image/jpeg&TileMatrix=\(t.z)&TileCol=\(t.x)&TileRow=\(t.y)")
    }
    static func historic(_ t: TileID) -> Resource {
        let s = 2 * Geo.half / Double(1 << t.z), w = -Geo.half + Double(t.x) * s, n = Geo.half - Double(t.y) * s
        return Resource(path: "1956/\(t.z)/\(t.x)/\(t.y).jpg", url: "https://www.ign.es/wms/pnoa-historico?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=AMS_1956-1957&STYLES=&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg&BBOX=\(w),\(n - s),\(w + s),\(n)")
    }

    /// Only brings the files, for offline play.
    func fetch(_ t: TileID) async throws {
        let d = try await store.data(old ? Self.historic(t) : Self.modern(t), place: place, keep: keep)
        guard old else { return }
        _ = try await store.data(Self.modern(colourTile(t)), place: place, keep: keep)
        if d.map(Self.isBlank) ?? true { _ = try await store.data(Self.modern(t), place: place, keep: keep) }
    }

    /// 256² BGRX pixels, and for an old photo those of the modern tile that is to colour it.
    struct Raw: Sendable { var pixels: [UInt8]; var colour: [UInt8]? }

    /// nil where there is no photo.
    func load(_ t: TileID) async throws -> Raw? {
        guard old else { return try await decoded(Self.modern(t)).map { Raw(pixels: $0) } }
        async let colour = colourPixels(colourTile(t))
        guard let d = try await store.data(Self.historic(t), place: place, keep: keep), !Self.isBlank(d) else {
            // The open sea and France, white in the old survey: today's photo there.
            _ = try? await colour
            return try await decoded(Self.modern(t)).map { Raw(pixels: $0) }
        }
        guard let p = Pixels.bgrx(d, size: Self.size) else {
            store.forget(Self.historic(t), place: place)
            throw StoreError.undecodable("1956 \(t)")
        }
        do { return Raw(pixels: p, colour: try await colour) } catch is CancellationError { throw CancellationError() } catch { return Raw(pixels: p) }
    }

    /// The finished picture.
    func pixels(_ raw: Raw, _ t: TileID, _ heights: Sampler) -> [UInt8] {
        var p = raw.pixels
        guard let c = raw.colour else {
            if old { Self.deepen(&p, heights) }
            return p
        }
        Self.paint(&p, with: c, t, levels: t.z - colourTile(t).z, heights)
        return p
    }

    private func colourTile(_ t: TileID) -> TileID { t.up(min(Self.colourLevels, t.z - 5)) }

    private func colourPixels(_ t: TileID) async throws -> [UInt8]? {
        try await colours.get(t) { [self] in try await decoded(Self.modern(t)) }
    }

    private func decoded(_ r: Resource) async throws -> [UInt8]? {
        guard let d = try await store.data(r, place: place, keep: keep) else { return nil }
        guard let p = Pixels.bgrx(d, size: Self.size) else {
            store.forget(r, place: place)
            throw StoreError.undecodable(r.path)
        }
        return p
    }

    /// An all-white JPEG of this size has 667 bytes.
    private static func isBlank(_ d: Data) -> Bool { d.count < 800 }

    /// The web game's two steps on a canvas: 30% of the colour photo over the old one, which evens out brightness
    /// steps between the survey's pictures, and then 85% of its hue and saturation with the old brightness.
    private static func paint(_ p: inout [UInt8], with colour: [UInt8], _ t: TileID, levels: Int, _ heights: Sampler) {
        let n = size, k = 1 << levels, part = Float(n) / Float(k)
        let x0 = Float(t.x & (k - 1)) * part, y0 = Float(t.y & (k - 1)) * part
        p.withUnsafeMutableBufferPointer { p in
            colour.withUnsafeBufferPointer { q in heights.h.withUnsafeBufferPointer { h in
                for j in 0..<n {
                    let v = min(max(y0 + (Float(j) + 0.5) / Float(k) - 0.5, 0), Float(n - 1)), jy = min(Int(v), n - 2), fy = v - Float(jy)
                    for i in 0..<n {
                        let u = min(max(x0 + (Float(i) + 0.5) / Float(k) - 0.5, 0), Float(n - 1)), ix = min(Int(u), n - 2), fx = u - Float(ix)
                        let a = (jy * n + ix) * 4, b = a + n * 4
                        func at(_ o: Int) -> SIMD3<Float> { SIMD3(Float(q[o]), Float(q[o + 1]), Float(q[o + 2])) }
                        let top = at(a) * (1 - fx) + at(a + 4) * fx, bottom = at(b) * (1 - fx) + at(b + 4) * fx
                        var c = top * (1 - fy) + bottom * fy
                        let o = (j * n + i) * 4
                        let photo = SIMD3(Float(p[o]), Float(p[o + 1]), Float(p[o + 2]))
                        // White means the survey ends here. The sea near the coast is almost white or speckled in it, but
                        // the renderer knows water by its dark colour: today's there too.
                        let height = heights.at(h, (Float(i) + 0.5) / Float(n), (Float(j) + 0.5) / Float(n))
                        // Heights over shallow water are noisy: up to 2.5 m, what is nearly white is sea as well.
                        let pale = min(max(2.5 - height, 0), 1) * min(max((photo.min() - 190) / 25, 0), 1)
                        let gone = min(max(max((photo.min() - 247) / 7, 1 - height * 2), pale), 1)
                        if gone > 0 { c = sea(c, height, gone) }
                        let base = photo * 0.7 + c * 0.3
                        var tinted = c + (luma(base) - luma(c))
                        let l = luma(tinted), lo = tinted.min(), hi = tinted.max()
                        if lo < 0 { tinted = l + (tinted - l) * (l / (l - lo)) }
                        if hi > 255 { tinted = l + (tinted - l) * ((255 - l) / (hi - l)) }
                        let mixed = base * 0.15 + tinted * 0.85
                        let out = simd_clamp(mixed + (c - mixed) * gone + 0.5, SIMD3(repeating: 0), SIMD3(repeating: 255))
                        p[o] = UInt8(out.x); p[o + 1] = UInt8(out.y); p[o + 2] = UInt8(out.z)
                    }
                }
            } }
        }
    }
    /// Today's photos show some stretches of sea in a light grey, and the renderer knows water by its dark colour.
    /// Sand, which is redder than blue, stays.
    @inline(__always) private static func sea(_ c: SIMD3<Float>, _ height: Float, _ much: Float) -> SIMD3<Float> {
        let l = luma(c)
        guard height < 2.5, l > 40, l < 125, c.x > c.z else { return c }
        return c * (1 + (40 / l - 1) * much * min(1, 2.5 - height))
    }
    private static func deepen(_ p: inout [UInt8], _ heights: Sampler) {
        p.withUnsafeMutableBufferPointer { p in heights.h.withUnsafeBufferPointer { h in
            for j in 0..<size { for i in 0..<size {
                let o = (j * size + i) * 4, c = SIMD3(Float(p[o]), Float(p[o + 1]), Float(p[o + 2]))
                let d = sea(c, heights.at(h, (Float(i) + 0.5) / Float(size), (Float(j) + 0.5) / Float(size)), 1)
                p[o] = UInt8(d.x); p[o + 1] = UInt8(d.y); p[o + 2] = UInt8(d.z)
            } }
        } }
    }
    /// Blue, green, red.
    @inline(__always) private static func luma(_ c: SIMD3<Float>) -> Float { 0.11 * c.x + 0.59 * c.y + 0.3 * c.z }
}
