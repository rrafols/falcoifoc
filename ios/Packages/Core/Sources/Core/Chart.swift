// Where a point of an aircraft falls on the small drawing of it in the corner, which is the same for all of them: by its
// place on the wing, the tail or the fuselage, not in metres. The same as combat/src/chart.ts.
import Foundation

public struct ChartMark: Sendable, Equatable {
    /// Across and down from the middle of the drawing, nose up; and the size of the hole, m.
    public var x: Float, y: Float, radius: Float
    /// On the underside.
    public var below: Bool
    public init(x: Float, y: Float, radius: Float, below: Bool) { self.x = x; self.y = y; self.radius = radius; self.below = below }
}

public struct Chart: Decodable, Sendable {
    struct Wing: Decodable, Sendable {
        var x: Float, z: Float, chord: Float, semispan: Float, stations: [[Float]]?
        /// Front and rear edge at a share of the semi-span.
        func edges(_ f: Float) -> (Float, Float) {
            guard let st = stations, st.count > 1 else { return (x, x - chord) }
            var i = 1
            while i < st.count - 1 && st[i][0] < f { i += 1 }
            let a = st[i - 1], b = st[i], k = min(1, max(0, (f - a[0]) / (b[0] - a[0]))), front = x - (a[1] + (b[1] - a[1]) * k)
            return (front, front - (a[2] + (b[2] - a[2]) * k) * chord)
        }
    }
    struct Engine: Decodable, Sendable { var at: Vec3 }
    var wings: [Wing], tailplane: Wing?, fuselage: [[Float]], engines: [Engine]
    private static let all: [String: Chart] = (try? JSONDecoder().decode([String: Chart].self, from: GameData.shapes)) ?? [:]

    /// `p`: body frame, m.
    public static func place(_ id: PlaneID, _ p: Vec3) -> (x: Float, y: Float)? {
        guard let s = all[id.rawValue], let first = s.wings.first else { return nil }
        func clamp(_ v: Float, _ a: Float, _ b: Float) -> Float { min(b, max(a, v)) }
        let side: Float = p.y > 0 ? -1 : 1, off = abs(p.y), half = s.fuselage.reduce(0) { max($0, $1[1]) } * 1.05, t = s.tailplane
        let wing = s.wings.reduce(first) { abs($1.z - p.z) < abs($0.z - p.z) ? $1 : $0 }
        if let t, p.x < t.x, off > half * 0.3 || p.x < t.x - t.chord { return (side * clamp(off / t.semispan, 0, 0.95) * 15, clamp(34 + (t.x - p.x) / t.chord * 5, 34, 38)) }
        if off > half {
            let (front, rear) = wing.edges(clamp(off / wing.semispan, 0, 0.98)), a = 5 + clamp((off - half) / (wing.semispan - half), 0, 0.98) * 35
            // The edges of the drawing there.
            let out = a > 29.5, k = out ? (a - 29.5) / 10.5 : (a - 5) / 24.5, top = out ? -9.1 + 2.1 * k : -14 + 4.9 * k, end = out ? 0.6 - 0.6 * k : 2 - 1.4 * k
            return (side * a, top + (end - top) * clamp((front - p.x) / (front - rear), 0.08, 0.92))
        }
        let (front, rear) = first.edges(0), xs = s.fuselage.map { $0[0] }
        let nose = max(xs.max() ?? front, s.engines.filter { $0.at.y == 0 }.map(\.at.x).max() ?? -1e3, front + 0.1), end = min(xs.min() ?? rear, rear - 0.2)
        var stops: [(Float, Float)] = [(nose, -30), (front, -14), (rear, 2)]
        if let t, t.x < rear - 0.1, t.x > end + 0.1 { stops.append((t.x, 28)) }
        stops.append((end, 37))
        var i = 1
        while i < stops.count - 1 && stops[i].0 > p.x { i += 1 }
        let a = stops[i - 1], b = stops[i]
        return (side * clamp(off / half, 0, 1) * 3, a.1 + (b.1 - a.1) * clamp((a.0 - p.x) / (a.0 - b.0), 0, 1))
    }
}
