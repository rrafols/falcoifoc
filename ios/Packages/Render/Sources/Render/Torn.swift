// Real holes in the skin of an aircraft (combat/src/planes/torn.ts). The shader doesn't draw the paint that lies inside
// them, and one more mesh has what they uncover: torn edges bent in or out, and the ribs, spars and frames under the skin.
// The shape of an edge is worked out the same way here and in the shader.
import Core
import Metal
import simd

/// The same as in the shaders.
struct HoleU { var at: F4, out: F4, edge: F4, inside: F4 }

@MainActor final class Torn {
    /// Beyond this distance the skin is drawn whole, m.
    static let to: Float = 260
    /// Parts of a model that can have holes.
    static let parts = 128
    /// Half-widths a hole can grow to, m.
    private static let sizes: [Float] = [0.6, 0.46, 0.34, 0.25, 0.18, 0.12, 0.08]
    /// In one part; further hits make the nearest one larger.
    private static let most = 16

    private struct Hole {
        /// Place in `skin.sheets`.
        var sheet: Int, at: Vec3, out: Vec3, u: Vec3, w: Vec3, radius: Float, most: Float
        /// How deep it cuts, and how far it is to the skin on the other side.
        var depth: Float = 0, thick: Float = 6
        var seed: Float, ragged: Float, soot: Float, stuff: Covering.Stuff
        /// The bullet came out here.
        var exit: Bool
        var under: [ModelVertex] = [], petals: [ModelVertex] = []
    }
    let skin: Skin
    private let plane: PlaneID, covering: Covering
    private var holes: [Hole] = [], done: [Hit] = []
    private(set) var buffer: MTLBuffer?, bones: MTLBuffer?, boneParts: MTLBuffer?, boneCount = 0
    /// Colours of the torn edges and of the inside, by material: metal, fabric, wood.
    let tints: [F4]
    var seen = 0
    var count: Int { holes.count }

    init(_ skin: Skin, _ plane: PlaneID) {
        self.skin = skin; self.plane = plane
        covering = GameData.skins[plane] ?? Covering(wing: .metal, nose: .metal, tail: .metal, controls: .fabric, back: -1000, primer: "#8d948f", half: plane.spec.length * 0.06)
        let primer = UInt32(covering.primer.dropFirst(), radix: 16) ?? 0x8d948f
        tints = [linear(0xa9afb3), linear(0x9a8a68), linear(0xa07c4c), linear(primer) * 0.7, linear(0x8d7d5c), linear(0x8a6a42)].map { F4($0, 1) }
    }
    private static func number(_ s: Covering.Stuff) -> Int { switch s { case .metal: 0; case .fabric: 1; case .wood: 2 } }

    /// Makes the holes that are missing, no more than `budget` in one picture. True if there is something to draw.
    func update(_ hits: [Hit], missing: Set<Section>, budget: inout Int, device: MTLDevice) -> Bool {
        // Repaired, or another moment of a replay: from the start.
        if done.count > hits.count || !hits.starts(with: done) { done.removeAll(); holes.removeAll(); buffer = nil; bones = nil; boneCount = 0 }
        var changed = false
        while done.count < hits.count, budget > 0 {
            let h = hits[done.count]
            make(h, missing)
            done.append(h)
            budget -= 1
            changed = true
        }
        if changed { upload(device) }
        return buffer != nil
    }

    /// For the drawing of the aircraft in the corner of the screen.
    func marks(missing: Set<Section>) -> [ChartMark] {
        holes.compactMap { h in
            if let s = skin.sheets[h.sheet].section, missing.contains(s) || (s == .tipL && missing.contains(.wingL)) || (s == .tipR && missing.contains(.wingR)) { return nil }
            return Chart.place(plane, h.at).map { ChartMark(x: $0.x, y: $0.y, radius: h.radius, below: h.out.z < -0.3) }
        }
    }

    // MARK: - Holes

    private func make(_ h: Hit, _ missing: Set<Section>) {
        var dice = Dice(UInt32(truncatingIfNeeded: h.id &* 7919 &+ 104_729))
        for _ in 0..<4 { _ = dice.roll() }
        let spec = plane.spec
        var way = h.way, hit = skin.meet(h.at - way * 4, way, 12, missing: missing), tries = 0
        // The shape used for hits is roomier than the aircraft: a bullet that slips past leaves its mark close by.
        while hit == nil, tries < 5 {
            tries += 1
            var p = h.at
            let chord = spec.area / spec.span
            if abs(p.y) > spec.length * 0.07 { p.x = (dice.roll() - 0.35) * chord * 0.8 } else { p.y = (dice.roll() - 0.5) * spec.length * 0.05 }
            p.y = clamp(p.y, -spec.span * 0.44, spec.span * 0.44)
            p.z = 0
            way = normalize(Vec3(0.5, 0, dice.roll() < 0.7 ? -1 : 1))
            hit = skin.meet(p - way * 5, way, 10, missing: missing)
        }
        guard let hit else { return }
        let radius = h.size * (0.24 + dice.roll() * 0.2) * (1 + 0.7 * h.wear)
        open(hit, dot(hit.normal, way) > 0 ? -hit.normal : hit.normal, radius, h.burnt, false, &dice)
        guard h.size > 0.3 || dice.roll() < 0.4, let far = skin.meet(hit.at + way * 0.03, way, 0.9, missing: missing) else { return }
        open(far, dot(far.normal, way) < 0 ? -far.normal : far.normal, radius * (1.05 + dice.roll() * 0.4), h.burnt, true, &dice)
    }

    /// Whether a mark this wide lies on the surface all round, instead of sticking out into the air.
    private func fits(_ m: Skin.Meeting, _ out: Vec3, _ width: Float) -> Bool {
        let (u, w) = Self.across(out)
        return [u, -u, w, -w].allSatisfy { skin.meet(m.part, m.at + $0 * (width * 0.4) + out * 0.12, -out, 0.24) != nil }
    }
    /// The same two directions as in the shader.
    private static func across(_ out: Vec3) -> (Vec3, Vec3) {
        let u = normalize(cross(out, abs(out.x) < 0.8 ? Vec3(1, 0, 0) : Vec3(0, 1, 0)))
        return (u, cross(out, u))
    }

    private func open(_ m: Skin.Meeting, _ out: Vec3, _ size: Float, _ burnt: Bool, _ exit: Bool, _ dice: inout Dice) {
        guard let most = Self.sizes.first(where: { fits(m, out, $0 * 2.4) }) else { return } // too near an edge
        let radius = min(size, most), soot = burnt ? 0.3 + radius * 1.6 : radius * 1.5
        let mine = holes.indices.filter { holes[$0].sheet == m.part }
        func close(_ i: Int) -> Float { dot(holes[i].out, out) < 0.3 ? .infinity : distance(holes[i].at, m.at) - holes[i].radius }
        if let i = mine.min(by: { close($0) < close($1) }), close(i) < radius * 0.35 || (mine.count >= Self.most && close(i) < 1) {
            // Torn further, towards the new hit.
            if holes[i].radius < holes[i].most {
                holes[i].radius = min(holes[i].most, hypotf(holes[i].radius, radius * 0.75))
                holes[i].soot = min(1.1, max(holes[i].soot, soot) + soot * 0.15)
                fit(i)
            }
            return
        }
        if mine.count >= Self.most { return }
        let (u, w) = Self.across(out), stuff = stuff(m), ragged: Float = switch stuff { case .metal: 0.36; case .fabric: 0.42; case .wood: 0.5 }
        var h = Hole(sheet: m.part, at: m.at, out: out, u: u, w: w, radius: radius, most: most, seed: dice.roll() * 6.28, ragged: ragged, soot: soot, stuff: stuff, exit: exit)
        h.thick = skin.meet(m.part, m.at - out * 0.012, -out, 6).map { distance($0.at, m.at) } ?? 6
        holes.append(h)
        fit(holes.count - 1)
    }
    private func stuff(_ m: Skin.Meeting) -> Covering.Stuff {
        if skin.sheets[m.part].hinged { return covering.controls }
        return abs(m.at.y) > covering.half * 1.05 ? covering.wing : m.at.x < covering.back ? covering.tail : covering.nose
    }

    /// The depth a hole needs for its size on a curved skin, without reaching the other side; what it uncovers; and the
    /// edges of it and of those that it may run into.
    private func fit(_ i: Int) {
        holes[i].depth = max(0.02, min(holes[i].radius * 0.9, holes[i].thick * 0.48))
        holes[i].under = structure(holes[i])
        for k in holes.indices where holes[k].sheet == holes[i].sheet && distance(holes[k].at, holes[i].at) < (holes[k].radius + holes[i].radius) * 2.2 { holes[k].petals = petals(holes[k]) }
    }

    private static func jag(_ a: Float, _ s: Float) -> Float {
        let c = 1 - abs(sinf(2.5 * a + s * 1.3 + 0.35 * sinf(2 * a + s))), k = 1 - abs(sinf(5.5 * a + s * 2.9 + 0.3 * sinf(3 * a)))
        let waves = 0.42 * sinf(2 * a + s) + 0.3 * sinf(3 * a + s * 1.7) + 0.22 * sinf(7 * a + s * 2.3)
        return waves + 0.12 * sinf(17 * a + s * 3.1) + 1.5 * c * c * c * c + 0.7 * k * k * k - 0.4
    }

    /// The skin above or below a point beside a hole.
    private func skinAt(_ h: Hole, _ side: Vec3) -> Vec3? {
        let lift = max(0.05, h.radius * 0.6)
        return skin.meet(h.sheet, h.at + side + h.out * lift, -h.out, lift + h.radius * 0.9)?.at
    }
    /// How far a point is from the edge of the holes on its side of the skin; the same as in the shader.
    private func toEdge(_ p: Vec3, _ near: [Hole]) -> Float {
        var to: Float = 1e3
        for h in near {
            let v = p - h.at, up = dot(v, h.out)
            if abs(up) > h.depth { continue }
            let q = v - h.out * up, e = length(q) - h.radius * (1 + h.ragged * Self.jag(atan2f(dot(q, h.w), dot(q, h.u)), h.seed))
            let k = h.radius * 0.3, m = max(k - abs(to - e), 0) / k
            to = min(to, e) - m * m * k * 0.25
        }
        return to
    }

    // MARK: - What a hole uncovers

    /// Two triangles, shaded from the first edge to the opposite one.
    private static func quad(_ to: inout [ModelVertex], _ a: Vec3, _ b: Vec3, _ d: Vec3, _ e: Vec3, _ tint: Int, _ near: Float, _ far: Float) {
        tri(&to, (a, near), (b, near), (d, far), tint)
        tri(&to, (a, near), (d, far), (e, far), tint)
    }
    /// `uv`: how bright, and the number of the colour.
    private static func tri(_ to: inout [ModelVertex], _ a: (Vec3, Float), _ b: (Vec3, Float), _ c: (Vec3, Float), _ tint: Int) {
        let n = cross(b.0 - a.0, c.0 - a.0), l = length(n)
        if l < 1e-9 { return }
        for v in [a, b, c] { to.append(ModelVertex(position: v.0, normal: n / l, uv: Vec2(v.1, Float(tint)))) }
    }

    /// Ribs, spars, frames and stringers just under the skin round a hole, on a grid fixed to the aircraft.
    private func structure(_ h: Hole) -> [ModelVertex] {
        var out: [ModelVertex] = []
        let reach = h.radius * 1.5, thin = h.thick < 0.75, tint = 3 + Self.number(h.stuff)
        // The two directions along the skin, as near as they go to forward and across.
        var fore = Vec3(1, 0, 0) - h.out * h.out.x
        guard length_squared(fore) >= 0.05 else { return [] }
        fore = normalize(fore)
        let side = cross(h.out, fore)
        func strip(_ along: Vec3, _ off: Vec3, _ d: Float, _ deep: Float, _ shade: Float) {
            var before: (Vec3, Vec3)?
            for i in 0...8 {
                var now: (Vec3, Vec3)?
                if let top = skinAt(h, along * ((Float(i) / 4 - 1) * reach) + off * d) {
                    // Never through the skin on the other side, nor across to another part.
                    let under = skin.meet(h.sheet, top - h.out * 0.01, -h.out, deep + 0.05)?.at, room = under.map { min(deep, distance(top, $0) - 0.02) } ?? (thin ? 0 : deep)
                    if room > 0.006 { now = (top - h.out * 0.01, top - h.out * (0.01 + room)) }
                }
                if let a = before, let b = now, abs(dot(b.0 - a.0, h.out)) < reach * 0.3 {
                    let flange = off * 0.022
                    Self.quad(&out, a.0, b.0, b.1, a.1, tint, shade * 0.6, shade * 0.18)
                    Self.quad(&out, a.0, b.0, b.0 + flange, a.0 + flange, tint, shade * 0.85, shade * 0.85)
                }
                before = now
            }
        }
        func lines(_ across: Vec3, _ gap: Float, _ use: (Float) -> Void) {
            let at = dot(h.at, across)
            var k = ((at - reach) / gap).rounded(.up)
            while k * gap < at + reach { use(k * gap - at); k += 1 }
        }
        // Ribs run fore and aft in a wing; frames run round a fuselage.
        if thin {
            let web = h.thick * 1.3
            lines(side, h.stuff == .metal ? 0.34 : 0.24) { strip(fore, side, $0, web, 1) }
            lines(fore, 0.62) { strip(side, fore, $0, web, 0.8) }
        } else {
            lines(fore, 0.46) { strip(side, fore, $0, 0.07, 1) }
            lines(side, 0.2) { strip(fore, side, $0, 0.026, 1.1) }
        }
        return out
    }

    private func petals(_ h: Hole) -> [ModelVertex] {
        var out: [ModelVertex] = []
        let cloth = h.stuff == .fabric, wood = h.stuff == .wood, n = Int(((cloth ? 11 : wood ? 24 : 17) * max(1, h.radius / 0.13).squareRoot()).rounded()), tint = Self.number(h.stuff)
        let near = holes.filter { $0.sheet == h.sheet && distance($0.at, h.at) < ($0.radius + h.radius) * 2.2 }
        // The same petals each time the hole is built.
        var dice = Dice(UInt32(h.seed * 1e5) &+ 17)
        func rim(_ a: Float) -> Vec3? {
            let way = h.u * cosf(a) + h.w * sinf(a)
            var l = h.radius * (1 + h.ragged * Self.jag(a, h.seed))
            for _ in 0..<5 {
                guard let q = skinAt(h, way * l) else { return nil }
                let e = toEdge(q, near)
                if abs(e) < 0.006 { return q }
                l -= e * 0.8
                if l > h.radius * 2 || l < h.radius * 0.3 { return nil }
            }
            return nil
        }
        let rims = (0..<n).map { rim((Float($0) + (dice.roll() - 0.5) * 0.85) / Float(n) * 2 * .pi) }
        for i in 0..<n {
            let r = dice.roll(), long = h.radius * (cloth ? 0.35 + r * 0.6 : wood ? 0.15 + r * 0.5 : 0.12 + r * r * 0.75), curl = dice.roll(), stray = dice.roll() < 0.18
            let wide = 0.18 + dice.roll() * 0.24, lean = dice.roll() - 0.5, dark = 0.35 + dice.roll() * 0.5
            guard let a = rims[i], let b = rims[(i + 1) % n], distance(a, b) <= h.radius * 1.2 else { continue }
            let mid = (a + b) / 2
            var inward = h.at - mid
            inward -= h.out * dot(inward, h.out)
            guard length_squared(inward) > 1e-8 else { continue }
            inward = normalize(inward)
            // Out where the bullet left, in where it came in; cloth hangs more loosely.
            let outside = h.exit != stray, bend = (outside ? 1 : -1) * min(long, outside ? 1 : h.thick * 0.4), flat: Float = cloth ? 0.75 : 0.45
            let knee = mid + inward * (long * flat * 0.6) + h.out * (bend * 0.3), half = (b - a) * wide
            let tip = knee + inward * (long * flat * (0.5 - curl * 0.7)) + h.out * (bend * 0.6) + half * (lean * 1.2)
            Self.quad(&out, a, b, knee + half, knee - half, tint, dark, dark * 0.8)
            Self.tri(&out, (knee - half, dark * 0.7), (knee + half, dark * 0.7), (tip, dark * 0.7), tint)
        }
        return out
    }

    /// New buffers: the GPU may still be reading the old ones.
    private func upload(_ device: MTLDevice) {
        guard !holes.isEmpty else { buffer = nil; bones = nil; boneCount = 0; return }
        // First where the holes of each part begin and how many there are, then all of them, part by part.
        var ranges = [SIMD2<UInt32>](repeating: .zero, count: Self.parts), all: [HoleU] = []
        var vertices: [ModelVertex] = [], partOf: [UInt16] = []
        for (i, s) in skin.sheets.enumerated() where s.index < Self.parts {
            let mine = holes.filter { $0.sheet == i }
            if mine.isEmpty { continue }
            ranges[s.index] = SIMD2(UInt32(all.count), UInt32(mine.count))
            for h in mine {
                all.append(HoleU(at: F4(h.at, h.radius), out: F4(h.out, h.depth), edge: F4(h.seed, h.ragged, Float(Self.number(h.stuff)), h.soot), inside: tints[3 + Self.number(h.stuff)]))
                vertices += h.under; vertices += h.petals
                partOf += repeatElement(UInt16(s.index), count: h.under.count + h.petals.count)
            }
        }
        guard !all.isEmpty else { buffer = nil; bones = nil; boneCount = 0; return }
        let head = Self.parts * 8
        buffer = device.makeBuffer(length: head + all.count * MemoryLayout<HoleU>.stride, options: .storageModeShared)
        buffer?.contents().copyMemory(from: ranges, byteCount: head)
        buffer?.contents().advanced(by: head).copyMemory(from: all, byteCount: all.count * MemoryLayout<HoleU>.stride)
        boneCount = vertices.count
        bones = vertices.isEmpty ? nil : device.makeBuffer(bytes: vertices, length: vertices.count * MemoryLayout<ModelVertex>.stride, options: .storageModeShared)
        boneParts = partOf.isEmpty ? nil : device.makeBuffer(bytes: partOf, length: partOf.count * 2, options: .storageModeShared)
    }
}
