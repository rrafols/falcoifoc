import Core
import CoreGraphics
import Foundation
import simd
import Testing
@testable import Models

private let hangar = Hangar(fighterTexture: 512, largeTexture: 512)

private func box(_ parts: [ModelPart]) -> (Vec3, Vec3) {
    var lo = Vec3(repeating: .infinity), hi = -lo
    for p in parts { for v in p.vertices { lo = min(lo, V(v.px, v.py, v.pz)); hi = max(hi, V(v.px, v.py, v.pz)) } }
    return (lo, hi)
}
private func triangles(_ parts: [ModelPart]) -> Int { parts.reduce(0) { $0 + $1.indices.count / 3 } }

/// Normals of length 1, triangles with an area that face the same way as their normals, everything in range.
/// `loose`: share of triangles that may disagree with their normals, where points have been joined.
private func check(_ parts: [ModelPart], _ name: String, loose: Double = 0) {
    var wrong = 0, thin = 0, long = 0, outside = 0, count = 0
    for p in parts {
        #expect(p.indices.count % 3 == 0 && !p.indices.isEmpty, "\(name): empty part")
        #expect(abs(length(p.axis) - 1) < 1e-3, "\(name): axis")
        for v in p.vertices {
            if !(abs(length(V(v.nx, v.ny, v.nz)) - 1) < 1e-3) { long += 1 }
            if !(v.u >= 0 && v.u <= 1 && v.v >= 0 && v.v <= 1) || !(v.px + v.py + v.pz).isFinite { outside += 1 }
        }
        for i in stride(from: 0, to: p.indices.count, by: 3) {
            let t = (0..<3).map { p.vertices[Int(p.indices[i + $0])] }, q = t.map { V($0.px, $0.py, $0.pz) }, g = cross(q[1] - q[0], q[2] - q[0])
            if !(length(g) > 1e-9) { thin += 1 }
            if dot(g, t.reduce(.zero) { $0 + V($1.nx, $1.ny, $1.nz) }) <= 0 { wrong += 1 }
            count += 1
        }
    }
    #expect(Double(wrong) <= Double(count) * loose && thin == 0 && long == 0 && outside == 0, "\(name): of \(count) triangles \(wrong) face the wrong way, \(thin) have no area; \(long) bad normals, \(outside) bad vertices")
}

@Test(arguments: PlaneID.allCases) func aircraft(_ id: PlaneID) {
    let m = hangar.model(id, paint: .blue), s = id.spec, solid = m.parts.filter { if case .propellerDisc = $0.motion { false } else if case .propeller = $0.motion { false } else { true } }
    check(m.parts, id.rawValue, loose: 0.0005); check(m.far, "\(id) far", loose: 0.03)
    let (lo, hi) = box(solid), size = hi - lo, all = box(m.parts), (flo, fhi) = box(m.far)
    // For airships the figure is the hull alone, without its fins.
    if s.hull == nil { #expect(abs(size.y / s.span - 1) < 0.04, "\(id): span \(size.y), should be \(s.span)") }
    // The He 162's figure is without the probe on its nose.
    // These three aren't as long as their figure in the web game either (the SB-2 is longer with its nose guns).
    let slack: Float = [.ho229: 0.15, .sb2: 0.11, .titan: 0.09, .he162: 0.1][id] ?? 0.08
    #expect(abs((all.1.x - all.0.x) / s.length - 1) < slack, "\(id): length \(all.1.x - all.0.x), should be \(s.length)")
    #expect(abs(fhi.x - flo.x - size.x) < size.x * 0.1 && abs(fhi.y - flo.y - size.y) < size.y * 0.05, "\(id): far version of another size")
    // The same on the left as on the right.
    #expect(abs(lo.y + hi.y) < s.span * 0.01)
    let engines = Shape.all[id]!.engines
    #expect(m.exhausts.count >= engines.count)
    for (i, e) in engines.enumerated() where e.prop > 0 {
        #expect(m.parts.contains { $0.motion == .propeller(i) } && m.parts.contains { $0.motion == .propellerDisc(i) })
    }
    #expect(m.parts.contains { $0.opacity < 1 }, "\(id): no glass")
    if s.hull == nil {
        // The flying wing has no tail to lose, and no rudder.
        for section in Section.allCases where !(id == .ho229 && section == .tail) { #expect(m.parts.contains { $0.section == section }, "\(id): \(section)") }
        for f: ModelPart.Motion in [.aileronL, .aileronR, .rudder] where !(id == .ho229 && f == .rudder) { #expect(m.parts.contains { $0.motion == f }, "\(id): \(f)") }
        #expect(triangles(m.parts) < 31000 && triangles(m.far) < 2800, "\(id): \(triangles(m.parts)) and \(triangles(m.far)) triangles")
    } else { for i in 0..<Airship.cells { #expect(m.parts.contains { $0.motion == .cell(i) }) } }
}

/// Stick back lifts the trailing edge, right roll lifts the right one and lowers the left, right pedal turns it right.
@Test func controls() {
    for id in PlaneID.allCases where id.spec.hull == nil {
        for p in hangar.model(id, paint: .red).parts {
            var up = V(0, 0, 0)
            switch p.motion { case .elevator, .aileronR: up = V(0, 0, 1); case .aileronL: up = V(0, 0, -1); case .rudder: up = V(0, -1, 0); default: continue }
            let q = Quat(angle: p.maxAngle, axis: p.axis), (lo, hi) = box([p]), rear = V(lo.x, p.pivot.y, p.pivot.z)
            #expect(dot(q.act(rear - p.pivot) - (rear - p.pivot), up) > 0, "\(id) \(p.motion)")
            // The hinge is in the piece.
            #expect(p.pivot.x <= hi.x + 0.6 && p.pivot.x >= lo.x)
        }
    }
}

/// Wings are closed where they break: every edge of the skin has a triangle on both sides.
@Test func solids() {
    let foil = airfoil(0.02, 0.4, 0.12, 0, 1, 10)
    var bent = Loft((0..<4).map { k in foil.map { V(-$0.x, Float(k), $0.y) } }).closed
    for m in [bent, Mesh.box(1, 2, 3), .ball(V(1, 2, 3), 12, 8), .torus(2, 0.5, 12, 6), .capsule(1, 3, 12), .drum(1, 0.5, 2, 9), .rod(V(0, 0, 0), V(1, 2, 3), 0.1), .rod(V(0, 0, 0), V(1, 0, 0), 0.1), .extrude([[0, 0], [2, 0], [2, 2], [1, 0.5], [0, 2]], 1), .extrude([[0, 0], [2, 0], [2, 2]], 1, bevel: 0.1)] {
        #expect(m.volume > 0)
        var edges: [SIMD2<Int32>: Int] = [:]
        // By place, as some points lie on each other.
        var place: [SIMD3<Int32>: Int32] = [:]
        let at = m.points.map { p -> Int32 in let k = SIMD3<Int32>((p * 1000).rounded(.toNearestOrEven)); if let i = place[k] { return i }; place[k] = Int32(place.count); return place[k]! }
        for t in m.triangles { let q = t.indices.map { at[Int(t[$0])] }; if Set(q).count < 3 { continue }; for k in 0..<3 { edges[SIMD2(q[k], q[(k + 1) % 3]), default: 0] += 1 } }
        #expect(edges.allSatisfy { edges[SIMD2($0.key.y, $0.key.x)] == $0.value }, "open")
    }
    bent.flip()
    #expect(bent.volume < 0)
}

@Test(arguments: Paint.allCases) func paints(_ paint: Paint) {
    for id in PlaneID.allCases {
        let i = hangar.model(id, paint: paint).livery
        #expect(i != nil && i!.width <= 2048, "\(id) \(paint)")
    }
}

@Test func objects() {
    let kinds: [(GroundInstance.Kind, Float)] = [(.truck, 5.8), (.gun, 5.6), (.boat, 24), (.positions, 51), (.ship, 101), (.camp, 57), (.airfield, 36), (.station, 30), (.searchlight, 2.4), (.bridge(length: 200, gaps: []), 203), (.bridge(length: 200, gaps: [0, 60]), 203)]
    for (k, long) in kinds { for side in Side.allCases {
        let m = hangar.model(k, side: side), (lo, hi) = box(m.parts)
        check(m.parts, "\(k)"); check(m.far, "\(k) far")
        #expect(abs((hi.x - lo.x) / long - 1) < 0.1, "\(k): \(hi.x - lo.x) m")
        #expect(triangles(m.parts) < 5000 && triangles(m.far) <= triangles(m.parts))
    } }
    for i in 0..<3 { check(hangar.airfield(i).parts, "airfield \(i)") }
    check(hangar.missile().parts, "missile"); check(hangar.bomb().parts, "bomb")
    // The battery: guns, platform and machine gun; and the bridge of Amposta, whole and broken.
    for k in [GroundInstance.Kind.battery, .platform, .suspension(broken: false), .suspension(broken: true)] {
        let m = hangar.model(k, side: .rep)
        check(m.parts, "\(k)"); check(m.far, "\(k) far", loose: 0.03)
        #expect(!m.parts.isEmpty && triangles(m.parts) < 12000, "\(k): \(triangles(m.parts))")
    }
    let gun = hangar.heavyGun()
    check(gun.mount.parts, "mount"); check(gun.barrel.parts, "barrel"); check(hangar.machineGun().parts, "machine gun")
    for id in PlaneID.allCases where id.spec.hull == nil {
        let m = hangar.model(.parked(id), side: .nat), low = box(m.parts).0.z
        check(m.parts, "parked \(id)")
        #expect(abs(low) < 0.2, "parked \(id): \(low) m")
    }
    // The gap is open, from 11 m before to 11 m after.
    let gap = hangar.model(.bridge(length: 140, gaps: [20]), side: .rep).parts.flatMap(\.vertices)
    #expect(!gap.contains { abs($0.px - 20) < 7 })
}

/// The player's own paint: what is chosen is seen, and the number is only on their aircraft.
@Test func ownPaint() throws {
    let before = OwnPaint.current
    defer { OwnPaint.current = before }
    func pixels(_ p: Paint) throws -> [UInt8] {
        let i = try #require(hangar.model(.spitfire, paint: p).livery), w = i.width, h = i.height
        var px = [UInt8](repeating: 0, count: w * h * 4)
        let g = try #require(CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue))
        g.draw(i, in: CGRect(x: 0, y: 0, width: w, height: h))
        return px
    }
    func red(_ px: [UInt8]) -> Double { Double(stride(from: 0, to: px.count, by: 4).filter { Int(px[$0]) > Int(px[$0 + 2]) + 60 }.count) / Double(px.count / 4) }
    var o = GameData.own.first
    o.top = "#b3241d"; o.second = "#b3241d"; o.bottom = "#b3241d"; o.emblem = ""; o.number = 0
    OwnPaint.current = o
    let plain = try pixels(.own)
    #expect(red(plain) > 0.3)
    #expect(try pixels(.mates) == plain)
    o.number = 88; OwnPaint.current = o
    let with = try pixels(.own)
    #expect(with != plain); #expect(try pixels(.mates) == plain)
    o.number = 0; o.emblem = "dragon"; OwnPaint.current = o
    #expect(try pixels(.own) != plain)
    o.emblem = ""; o.top = "#1f5fae"; o.second = "#1f5fae"; o.bottom = "#1f5fae"; OwnPaint.current = o
    #expect(red(try pixels(.own)) < 0.1)
}

/// From several threads at once.
@Test func threads() async {
    let h = Hangar(fighterTexture: 256, largeTexture: 256)
    await withTaskGroup(of: Int.self) { g in
        for i in 0..<24 { g.addTask { triangles(h.model(PlaneID.allCases[i % 6], paint: Paint.allCases[i % Paint.allCases.count]).parts) } }
        for await n in g { #expect(n > 1000) }
    }
}
