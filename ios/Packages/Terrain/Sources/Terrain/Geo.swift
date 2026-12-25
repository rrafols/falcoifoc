// Coordinates (combat/src/geo.ts). The world is ETRS89 / UTM metres from the battle's centre, Z up from the sea.
import Core
import Foundation

public struct Geo: Sendable {
    /// 30 or 31.
    public let zone: Int
    /// UTM easting and northing of the battle's centre.
    public let origin: SIMD2<Double>
    /// Radians.
    let centralMeridian: Double

    public init(zone: Int, centre: SIMD2<Double>) {
        self.zone = zone
        centralMeridian = Double(zone * 6 - 183) * .pi / 180
        origin = Self.utm(centre.x, centre.y, centralMeridian)
    }
    public init(_ battle: Battle) { self.init(zone: battle.zone, centre: battle.centre) }

    /// Latitude and longitude (degrees) to UTM easting and northing. Krüger series, accurate to the millimetre.
    public func toUTM(_ lat: Double, _ lon: Double) -> SIMD2<Double> { Self.utm(lat, lon, centralMeridian) }

    /// UTM easting and northing to latitude and longitude (degrees).
    public func fromUTM(_ p: SIMD2<Double>) -> SIMD2<Double> {
        let xi = p.y / (K.k0 * K.A), eta = (p.x - K.e0) / (K.k0 * K.A)
        var xp = xi, ep = eta
        for j in 1...3 {
            let a = 2 * Double(j) * xi, b = 2 * Double(j) * eta
            xp -= K.beta[j - 1] * sin(a) * cosh(b)
            ep -= K.beta[j - 1] * cos(a) * sinh(b)
        }
        let chi = asin(sin(xp) / cosh(ep))
        var phi = chi
        for j in 1...3 { phi += K.delta[j - 1] * sin(2 * Double(j) * chi) }
        return [phi * 180 / .pi, (centralMeridian + atan(sinh(ep) / cos(xp))) * 180 / .pi]
    }

    /// The same, for metres from the battle's centre.
    public func local(_ lat: Double, _ lon: Double) -> SIMD2<Double> { toUTM(lat, lon) - origin }
    public func latLon(_ x: Double, _ y: Double) -> SIMD2<Double> { fromUTM(origin + [x, y]) }

    /// Angle from true east to the grid's east here (radians): how much Mercator tiles are turned in the world.
    func convergence(_ lat: Double, _ lon: Double) -> Double {
        atan(tan(lon * .pi / 180 - centralMeridian) * sin(lat * .pi / 180))
    }

    // MARK: Web Mercator tiles

    public static func tileLon(_ x: Double, _ z: Int) -> Double { x / Double(1 << z) * 360 - 180 }
    public static func tileLat(_ y: Double, _ z: Int) -> Double { atan(sinh(.pi * (1 - 2 * y / Double(1 << z)))) * 180 / .pi }
    public static func tileX(_ lon: Double, _ z: Int) -> Double { (lon + 180) / 360 * Double(1 << z) }
    public static func tileY(_ lat: Double, _ z: Int) -> Double { (1 - asinh(tan(lat * .pi / 180)) / .pi) / 2 * Double(1 << z) }
    /// Half the Mercator world (m).
    static let half = 20037508.342789244

    private enum K {
        static let f = 1 / 298.257222101 // GRS80; less than 1 mm from WGS84 here
        static let k0 = 0.9996, e0 = 500_000.0
        static let n = f / (2 - f), n2 = n * n, n3 = n2 * n
        static let A = 6378137.0 / (1 + n) * (1 + n2 / 4 + n2 * n2 / 64)
        static let alpha: SIMD3<Double> = [n / 2 - 2 * n2 / 3 + 5 * n3 / 16, 13 * n2 / 48 - 3 * n3 / 5, 61 * n3 / 240]
        static let beta: SIMD3<Double> = [n / 2 - 2 * n2 / 3 + 37 * n3 / 96, n2 / 48 + n3 / 15, 17 * n3 / 480]
        static let delta: SIMD3<Double> = [2 * n - 2 * n2 / 3 - 2 * n3, 7 * n2 / 3 - 8 * n3 / 5, 56 * n3 / 15]
        static let c = 2 * n.squareRoot() / (1 + n)
    }

    private static func utm(_ lat: Double, _ lon: Double, _ lon0: Double) -> SIMD2<Double> {
        let sp = sin(lat * .pi / 180), dl = lon * .pi / 180 - lon0
        let t = sinh(atanh(sp) - K.c * atanh(K.c * sp))
        let xi = atan(t / cos(dl)), eta = atanh(sin(dl) / (1 + t * t).squareRoot())
        var e = eta, n = xi
        for j in 1...3 {
            let a = 2 * Double(j) * xi, b = 2 * Double(j) * eta
            e += K.alpha[j - 1] * cos(a) * sinh(b)
            n += K.alpha[j - 1] * sin(a) * cosh(b)
        }
        return [K.e0 + K.k0 * K.A * e, K.k0 * K.A * n]
    }
}
