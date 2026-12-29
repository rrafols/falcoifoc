// The lights of today's towns at night: lamps along the real streets and cars on the main roads, from OpenStreetMap
// (combat/scripts/build-lamps.mjs; combat/src/citylights.ts and traffic.ts).
import Core
import Foundation
import simd

/// A light. `position` in the world, `size` the radius of its glow in m.
public struct TownLight: Sendable {
    public var position: Vec3, color: Vec3, size: Float
}

@MainActor public final class TownLights {
    /// Lamps of the streets: they stay where they are. `changes` goes up when their heights do.
    public private(set) var lamps: [TownLight] = []
    public private(set) var changes = 0
    /// Cars, made anew by `update`.
    public private(set) var cars: [TownLight] = []

    private static let step: Float = 0.4, cell: Float = 400
    /// Height (m), size and colour of each kind: street, avenue, motorway, pedestrian, floodlit building, great stadium, small one; and the
    /// glow over stadiums and buildings, which is left out.
    private static let kinds: [(tall: Float, size: Float, color: Vec3)] = [(7, 2.4, [1, 0.68, 0.36]), (7, 3.2, [1, 0.8, 0.55]), (9, 3.2, [1, 0.62, 0.28]), (5, 2.4, [1, 0.74, 0.45]), (6, 4.5, [1, 0.8, 0.5]), (42, 6, [0.93, 0.98, 1]), (20, 6, [0.93, 0.98, 1])]
    /// Country road, avenue, motorway: metres of road per car, speed (m/s), width of the lanes of one way.
    private static let roads: [(apart: Float, speed: Float, wide: Float)] = [(260, 14, 0), (24, 11, 3), (30, 24, 5.5)]

    private struct Road { var kind: Int, oneway: Bool, points: [Vec2], at: [Float], ends: (UInt32, UInt32); var long: Float { at.last ?? 0 } }
    private struct Car { var road = -1, way: Float = 1, at: Float = 0, part = 1, speed: Float = 0, aside: Float = 0, z: Float = -1000, white: Vec3 = [1, 0.95, 0.82] }

    private let tall: [Float], net: [Road], joins: [UInt32: [Int]], pieces: [SIMD2<Int32>: [(road: Int, from: Float, long: Float)]]
    private let most: Int, reach: Float
    private var next = 0, settled = false, moved = false, fleet: [Car] = [], near: [(road: Int, from: Float, long: Float)] = [], sums: [Float] = [], around: SIMD2<Int32>?, round = 0

    /// nil where there are no lamps to show: in the photos of 1956 the streets were others.
    /// `most`: cars at a time, `reach`: how far from the camera they are (m).
    public init?(_ battle: Battle, most: Int = 900, reach: Float = 2600) {
        guard battle.arcade.old != true, let place = Self.place(battle), let a = Self.file(place), let b = Self.file("\(place)-roads"), a.count > 12, b.count > 4 else { return nil }
        self.most = most; self.reach = reach
        let origin = Geo(battle).origin
        func int(_ d: Data, _ o: Int) -> Int { Int(d.withUnsafeBytes { $0.loadUnaligned(fromByteOffset: o, as: Int32.self) }) }
        func short(_ d: Data, _ o: Int) -> UInt16 { d.withUnsafeBytes { $0.loadUnaligned(fromByteOffset: o, as: UInt16.self) } }
        let corner = Vec2(Float(Double(int(a, 0)) - origin.x), Float(Double(int(a, 4)) - origin.y)), count = int(a, 8)
        guard count >= 0, a.count >= 12 + count * 5 else { return nil }
        var high: [Float] = []
        for i in 0..<count {
            let k = Int(a[a.startIndex + 12 + 4 * count + i] & 15) // the rest is where it points
            guard k < Self.kinds.count else { continue }
            let kind = Self.kinds[k]
            lamps.append(TownLight(position: Vec3(corner.x + Float(short(a, 12 + 2 * i)) * Self.step, corner.y + Float(short(a, 12 + 2 * count + 2 * i)) * Self.step, -1000), color: kind.color, size: kind.size))
            high.append(kind.tall)
        }
        tall = high

        var net: [Road] = [], joins: [UInt32: [Int]] = [:], pieces: [SIMD2<Int32>: [(road: Int, from: Float, long: Float)]] = [:], o = 4
        for _ in 0..<max(0, int(b, 0)) {
            guard o + 2 <= b.count else { break }
            let flags = b[b.startIndex + o], n = Int(b[b.startIndex + o + 1])
            o += 2
            guard n > 1, o + n * 4 <= b.count else { o += n * 4; continue }
            var r = Road(kind: min(2, Int(flags & 3)), oneway: flags & 4 > 0, points: [], at: [0], ends: (0, 0)), parts: [(SIMD2<Int32>, Float, Float)] = []
            for i in 0..<n {
                let x = short(b, o), y = short(b, o + 2), key = UInt32(x) << 16 | UInt32(y), p = corner + Vec2(Float(x), Float(y)) * Self.step
                o += 4
                if i == 0 { r.ends.0 = key }
                r.ends.1 = key
                if let was = r.points.last {
                    let long = simd_distance(was, p)
                    parts.append((Self.square((was + p) / 2), r.long, long))
                    r.at.append(r.long + long)
                }
                r.points.append(p)
            }
            guard r.long >= 1 else { continue }
            for (c, from, long) in parts { pieces[c, default: []].append((net.count, from, long)) }
            joins[r.ends.0, default: []].append(net.count)
            if r.ends.1 != r.ends.0 { joins[r.ends.1, default: []].append(net.count) }
            net.append(r)
        }
        self.net = net; self.joins = joins; self.pieces = pieces
    }

    static func place(_ battle: Battle) -> String? {
        if battle.arcade.city == true { return "barcelona" }
        // The daily challenge is in one of the arenas, too.
        let id = battle.id == "daily" ? GameData.battles.arenas.first { $0.zone == battle.zone && $0.centre == battle.centre }?.id ?? "" : battle.id
        return ["nuria", "pedraforca", "montserrat", "costabrava", "delta"].first { id.contains($0) }
    }
    private static func file(_ name: String) -> Data? { Bundle.module.url(forResource: name, withExtension: "bin", subdirectory: "Lamps").flatMap { try? Data(contentsOf: $0) } }
    private static func square(_ p: Vec2) -> SIMD2<Int32> { SIMD2<Int32>((p / cell).rounded(.down)) }

    /// Puts the lamps on the ground, some in every frame, again and again as finer ground arrives, and moves the cars.
    public func update(_ dt: Float, eye: Vec3, height: (Float, Float) -> Float?) {
        for _ in 0..<min(lamps.count, settled ? 150 : 2500) {
            let p = lamps[next].position
            // A few centimetres aren't worth sending all of them to the GPU again.
            if let g = height(p.x, p.y), abs(g + tall[next] - p.z) > 0.4 { lamps[next].position.z = g + tall[next]; moved = true }
            next += 1
            if next == lamps.count { next = 0; settled = true; if moved { changes += 1; moved = false }; break }
        }
        survey(eye)
        cars.removeAll(keepingCapacity: true)
        round += 1
        var questions = 120
        for i in fleet.indices {
            var c = fleet[i], fresh = false
            defer { fleet[i] = c }
            if c.road < 0 {
                guard settle(&c) else { break }
                fresh = true
                c.white = Float.random(in: 0..<1) < 0.3 ? [0.85, 0.94, 1] : [1, 0.95, 0.82]
            }
            c.at += c.speed * dt * c.way
            if c.at < 0 || c.at > net[c.road].long {
                // On along another road that starts here, or else elsewhere.
                let was = c.road, end = c.at < 0 ? net[was].ends.0 : net[was].ends.1
                if let r = joins[end]?.filter({ $0 != was && (!net[$0].oneway || net[$0].ends.0 == end) }).randomElement() {
                    let first = net[r].ends.0 == end
                    enter(&c, r, first ? 1 : -1, first ? 0 : net[r].long)
                } else { guard settle(&c) else { continue }; fresh = true }
            }
            let r = net[c.road]
            while c.part < r.at.count - 1, r.at[c.part] < c.at { c.part += 1 }
            while c.part > 1, r.at[c.part - 1] > c.at { c.part -= 1 }
            let a = r.points[c.part - 1], b = r.points[c.part], long = max(r.at[c.part] - r.at[c.part - 1], 0.01), ahead = (b - a) / long * c.way
            let p = a + (b - a) * ((c.at - r.at[c.part - 1]) / long) + Vec2(ahead.y, -ahead.x) * c.aside, to = Vec2(eye.x, eye.y) - p
            if max(abs(to.x), abs(to.y)) > reach + Self.cell { c.road = -1; continue }
            if questions > 0, fresh || c.z < -900 || (i + round) % 40 == 0 { questions -= 1; if let g = height(p.x, p.y) { c.z = g + 2 } }
            guard c.z > -900 else { continue }
            // White from the front, red from behind.
            let away = simd_length(Vec3(to.x, to.y, eye.z - c.z)), facing = simd_dot(ahead, to) / max(away, 1)
            func soft(_ a: Float, _ b: Float) -> Float { let t = min(1, max(0, (facing - a) / (b - a))); return t * t * (3 - 2 * t) }
            let color = c.white * (0.15 + 2.2 * soft(0, 0.7)) + Vec3(2.4, 0.12, 0.06) * soft(0.05, -0.4)
            cars.append(TownLight(position: Vec3(p.x, p.y, c.z), color: color * min(1, max(0, (reach - away) / (reach * 0.25))), size: 4))
        }
    }

    /// The roads within reach, and how many cars there are on them.
    private func survey(_ eye: Vec3) {
        let here = Self.square(Vec2(eye.x, eye.y))
        guard here != around else { return }
        around = here
        near.removeAll(); sums.removeAll()
        let r = Int32((reach / Self.cell).rounded(.up))
        var sum: Float = 0
        for i in -r...r { for j in -r...r where hypotf(Float(i), Float(j)) * Self.cell <= reach {
            for p in pieces[here &+ SIMD2(i, j)] ?? [] {
                near.append(p)
                sum += p.long / Self.roads[net[p.road].kind].apart * (net[p.road].oneway ? 0.8 : 1)
                sums.append(sum)
            }
        } }
        let wanted = min(most, Int(sum.rounded()))
        if fleet.count > wanted { fleet.removeLast(fleet.count - wanted) } else { fleet += Array(repeating: Car(), count: wanted - fleet.count) }
    }
    private func settle(_ c: inout Car) -> Bool {
        guard let total = sums.last, total > 0 else { return false }
        let goal = Float.random(in: 0..<total)
        var a = 0, b = sums.count - 1
        while a < b { let m = (a + b) / 2; if sums[m] < goal { a = m + 1 } else { b = m } }
        let p = near[a]
        enter(&c, p.road, net[p.road].oneway || Bool.random() ? 1 : -1, p.from + Float.random(in: 0...1) * p.long)
        c.z = -1000
        return true
    }
    private func enter(_ c: inout Car, _ road: Int, _ way: Float, _ at: Float) {
        let k = Self.roads[net[road].kind]
        c.road = road; c.way = way; c.at = at; c.part = 1
        c.speed = k.speed * .random(in: 0.75...1.25)
        // On the right; where all go the same way, over the whole width.
        c.aside = net[road].oneway ? .random(in: -1...1) * k.wide : 2 + .random(in: 0...1) * k.wide
    }
}
