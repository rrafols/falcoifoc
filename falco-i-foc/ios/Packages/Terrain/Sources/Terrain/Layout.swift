import Core
import Foundation
import simd

/// Where tiles are in the world.
enum Layout {
    /// About 117 km wide each: far enough for the horizon without many of them.
    static let rootZoom = 8
    /// The ground reaches at least this far from the centre (m): from 4 km up, an edge at 60 km would show below the horizon.
    static let reach = 110_000.0

    static func rootRange(_ centre: SIMD2<Double>) -> (x: ClosedRange<Int>, y: ClosedRange<Int>) {
        let dLat = reach / 111_100, dLon = reach / (111_320 * cos(centre.x * .pi / 180))
        return (Int(Geo.tileX(centre.y - dLon, rootZoom))...Int(Geo.tileX(centre.y + dLon, rootZoom)),
                Int(Geo.tileY(centre.x + dLat, rootZoom))...Int(Geo.tileY(centre.x - dLat, rootZoom)))
    }
    static func roots(_ centre: SIMD2<Double>) -> [TileID] {
        let r = rootRange(centre)
        return r.y.flatMap { y in r.x.map { TileID(rootZoom, $0, y) } }
    }

    struct Box {
        var lo: SIMD2<Double>, hi: SIMD2<Double>
        var size: Double { hi.x - lo.x }
        /// From the battle's centre; 0 inside.
        func distance(_ p: SIMD2<Double> = .zero) -> Double { simd_length(simd_max(simd_max(lo - p, p - hi), .zero)) }
    }
    static func box(_ geo: Geo, _ t: TileID) -> Box {
        var b = Box(lo: .init(repeating: .infinity), hi: .init(repeating: -.infinity))
        for (dx, dy) in [(0.0, 0.0), (1, 0), (0, 1), (1, 1), (0.5, 0), (0.5, 1)] {
            let p = geo.local(Geo.tileLat(Double(t.y) + dy, t.z), Geo.tileLon(Double(t.x) + dx, t.z))
            b.lo = simd_min(b.lo, p); b.hi = simd_max(b.hi, p)
        }
        return b
    }
}
