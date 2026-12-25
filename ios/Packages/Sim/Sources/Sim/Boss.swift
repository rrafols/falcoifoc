// The bosses (combat/src/boss.ts). They have no overall strength: they fall when every part that keeps them up is
// gone, the engines of a giant or the gas cells of an airship. Gunners can be silenced.
import Core
import Foundation
import simd

final class Boss {
    enum Kind { case engine, cell, gunner }
    struct Part {
        var kind: Kind
        /// Number among its kind.
        var i: Int
        /// Body frame.
        var at: Vec3
        var radius: Float, hp: Float, max: Float
    }
    static let CELLS = 6
    private static let GLANCING: Float = 0.3 // share of a hit elsewhere that reaches the nearest part
    /// Middle of a gas cell.
    static func cell(_ i: Int, _ half: Float) -> Float { half * 0.86 - (Float(i) + 0.5) * half * 1.72 / Float(CELLS) }

    unowned let plane: Plane
    /// The vital ones first, then the gunners.
    var parts: [Part]
    let vitals: Int
    /// Since it started to fall.
    var burning: Float = 0
    /// Carrier airships: fighters launched, and when the next ones leave.
    var brood: [Plane] = [], nextLaunch: Float = .infinity

    init(_ plane: Plane) {
        self.plane = plane
        let spec = plane.spec, engines = Shape.of(spec.id).engines
        let count = spec.hull != nil ? Boss.CELLS : Swift.max(1, engines.count), max = spec.hp / Float(count)
        parts = (0..<count).map { i in
            if let hull = spec.hull { return Part(kind: .cell, i: i, at: [Boss.cell(i, hull.half), 0, 0], radius: hull.radius, hp: max, max: max) }
            return Part(kind: .engine, i: i, at: engines[i].at - Vec3(0.9, 0, 0), radius: engines[i].radius * 1.8, hp: max, max: max)
        }
        vitals = count
        for (i, t) in spec.turrets.enumerated() { parts.append(Part(kind: .gunner, i: i, at: t.at, radius: 1.3, hp: max * 0.35, max: max * 0.35)) }
    }

    var vital: ArraySlice<Part> { parts[..<vitals] }
    var gunners: Int { parts[vitals...].reduce(0) { $0 + ($1.hp > 0 ? 1 : 0) } }
    /// Share of the vital parts left, 0..1.
    var left: Float { vital.reduce(0) { $0 + $1.hp / $1.max } / Float(vitals) }
    var working: Int { vital.reduce(0) { $0 + ($1.hp > 0 ? 1 : 0) } }

    /// Where a bullet's path (body frame) first meets it, 0..1, or nil.
    func trace(_ from: Vec3, _ to: Vec3, _ easy: Float) -> Float? {
        var first = Float.infinity
        func ball(_ at: Vec3, _ sx: Float, _ sr: Float) {
            // In a frame where the ellipsoid is the unit ball.
            let s = Vec3(sx, sr, sr), a = (from - at) / s, b = (to - at) / s - a
            let A = length_squared(b), B = dot(a, b), C = length_squared(a) - 1
            if C <= 0 { first = 0 }
            let D = B * B - A * C
            if D < 0 || A < 1e-12 { return }
            let t = (-B - D.squareRoot()) / A
            if t >= 0 && t <= 1 { first = min(first, t) }
        }
        for p in parts where p.hp > 0 && p.kind != .cell { ball(p.at, p.radius + easy, p.radius + easy) }
        if let hull = plane.spec.hull { ball(.zero, hull.half, hull.radius) }
        else if plane.spec.id == .me323 {
            first = min(first, segmentBox(from, to, -2, 12, 1.7, 2.1, 0) ?? .infinity, segmentBox(from, to, 1.6, 3.4, 27.6, 0.7, 2.2) ?? .infinity)
        } else if plane.spec.id == .titan {
            first = min(first, segmentBox(from, to, -3.6, 20, 2.2, 2.5, 0) ?? .infinity, segmentBox(from, to, 1, 4.2, 31.6, 1.2, 0.2) ?? .infinity)
        }
        return first <= 1 ? first : nil
    }

    /// A hit at a point of the body frame. Returns the part it finished off, if any.
    func hit(_ at: Vec3, _ damage: Float) -> Part? {
        var best = -1, near = Float.infinity
        for (i, p) in parts.enumerated() where p.hp > 0 {
            // Cells lie one behind the other along the hull.
            let d = p.kind == .cell ? 4 + abs(p.at.x - at.x) : distance(p.at, at)
            if p.kind == .gunner && d > 3.5 { continue }
            if d < near { near = d; best = i }
        }
        if best < 0 { return nil }
        let direct = parts[best].kind == .cell ? near < 4 + 15 : near < 4
        parts[best].hp = max(0, parts[best].hp - damage * (direct ? 1 : Boss.GLANCING))
        return parts[best].hp <= 0 ? parts[best] : nil
    }

    /// World position of a part.
    func place(_ p: Part) -> Vec3 { plane.quat.act(p.at) + plane.pos }

    /// The working part closest to a line of sight.
    func facing(_ from: Vec3, _ dir: Vec3, vital: Bool) -> Part? {
        var best = -Float.infinity, found: Part?
        for p in vital ? parts[..<vitals] : parts[...] where p.hp > 0 {
            let k = dot((place(p) - from).unit, dir)
            if k > best { best = k; found = p }
        }
        return found
    }
}
