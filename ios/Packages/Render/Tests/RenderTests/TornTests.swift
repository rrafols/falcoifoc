import Core
import Foundation
import Metal
import Models
import Testing
import simd
@testable import Render

/// One aircraft in the middle, seen from a side of it.
@MainActor private func portrait(_ plane: PlaneID, from: Vec3, at: Vec3 = .zero, hits: [Hit], _ i: Int) -> Frame {
    var f = scene(i)
    let p = Vec3(-1175, -600, 900), eye = p + from, look = normalize(p + at - eye), right = normalize(cross(look, Vec3(0, 0, 1)))
    f.camera.position = eye
    f.camera.orientation = Quat(simd_float3x3(right, cross(right, look), -look))
    f.camera.fov = 0.7
    f.planes = [PlaneInstance(id: 1, plane: plane, side: .rep, paint: .blue, position: p, orientation: Quat(ix: 0, iy: 0, iz: 0, r: 1), velocity: .zero)]
    f.planes[0].hits = hits
    f.planes[0].deadEngines = Set(0..<8) // propellers that stand still
    return f
}
/// Hits all over it, always the same.
private func volley(_ plane: PlaneID, _ n: Int = 24) -> [Hit] {
    var dice = Dice(77)
    let s = plane.spec
    return (0..<n).map { i in
        let wing = i % 2 == 0, side: Float = i % 4 < 2 ? 1 : -1
        let at = wing ? Vec3(-dice.roll() * s.area / s.span * 0.7, side * s.span * (0.12 + 0.3 * dice.roll()), 0) : Vec3(s.length * (0.3 - 0.75 * dice.roll()), 0, 0)
        return Hit(id: 1001 + i, at: at, way: wing ? normalize(Vec3(-0.3, 0, -1)) : normalize(Vec3(-0.4, -1, -0.15)), size: i % 3 == 0 ? 0.34 : 0.22, burnt: true)
    }
}

@MainActor @Test func holesInEveryAircraft() async throws {
    let b = try Bench(models: Hangar(fighterTexture: 256, largeTexture: 256))
    b.terrain = nil
    for plane in PlaneID.allCases where plane.spec.hull == nil {
        await b.renderer.prepare([(plane, .blue)])
        let hits = volley(plane), size = max(plane.spec.span, plane.spec.length)
        let model = try #require(b.renderer.model(plane, .blue)), skin = try #require(model.skin), t = Torn(skin, plane)
        var budget = 1000
        #expect(t.update(hits, missing: [], budget: &budget, device: b.device), "\(plane)")
        #expect(t.count > 8, "\(plane)")
        // What they uncover stays by the skin: nothing sticks out of the aircraft.
        let v = try #require(t.bones).contents().bindMemory(to: ModelVertex.self, capacity: t.boneCount)
        for i in 0..<t.boneCount { #expect(v[i].px.isFinite && length(Vec3(v[i].px, v[i].py, v[i].pz)) < model.radius + 0.7) }
        // They show, all of them after a few pictures, and nothing is left when it has been repaired.
        let whole = try b.draw(portrait(plane, from: Vec3(-0.5, 0.75, 0.55) * size, hits: [], 0))
        var holed: [UInt8] = []
        for i in 1...9 { holed = try b.draw(portrait(plane, from: Vec3(-0.5, 0.75, 0.55) * size, hits: hits, i)) }
        #expect(difference(whole, holed) > 40, "\(plane)")
        #expect(difference(holed, try b.draw(portrait(plane, from: Vec3(-0.5, 0.75, 0.55) * size, hits: hits, 9))) <= 1, "\(plane)")
        var mended = portrait(plane, from: Vec3(-0.5, 0.75, 0.55) * size, hits: [], 9)
        mended.dt = 0
        #expect(difference(whole, try b.draw(mended)) < 40, "\(plane)")
    }
}

@MainActor @Test func holesTakeLittleTime() async throws {
    let b = try Bench(models: Hangar(fighterTexture: 256, largeTexture: 256))
    await b.renderer.prepare([(.spitfire, .blue)])
    let t = Torn(try #require(b.renderer.model(.spitfire, .blue)?.skin), .spitfire), hits = volley(.spitfire, Hit.most)
    var worst = 0.0, all = 0.0
    for n in 1...hits.count {
        var budget = 1
        let began = Date()
        _ = t.update(Array(hits[..<n]), missing: [], budget: &budget, device: b.device)
        let ms = Date().timeIntervalSince(began) * 1000
        worst = max(worst, ms); all += ms
    }
    print("HOLES \(t.count), each \(all / Double(hits.count)) ms, worst \(worst) ms, triangles \(t.boneCount / 3)")
    // The other half of a replay: from the start.
    var budget = 1000
    _ = t.update(Array(hits[..<5]), missing: [], budget: &budget, device: b.device)
    #expect(t.count > 0 && t.count <= 10)
    #expect(!t.update([], missing: [], budget: &budget, device: b.device))
}

@Test func loadsTheCoverings() {
    for p in PlaneID.allCases where p.spec.hull == nil { #expect(GameData.skins[p] != nil, "\(p)") }
    #expect(GameData.skins[.mosquito]?.wing == .wood && GameData.skins[.i15]?.wing == .fabric)
}

/// On the drawing in the corner: every hole inside the outline of the part that it is in.
@MainActor @Test func marksOnTheDrawing() async throws {
    let b = try Bench(models: Hangar(fighterTexture: 256, largeTexture: 256))
    for plane in PlaneID.allCases where plane.spec.hull == nil {
        await b.renderer.prepare([(plane, .blue)])
        let t = Torn(try #require(b.renderer.model(plane, .blue)?.skin), plane)
        var budget = 1000
        _ = t.update(volley(plane), missing: [], budget: &budget, device: b.device)
        let marks = t.marks(missing: [])
        #expect(marks.count == t.count, "\(plane)")
        #expect(marks.allSatisfy { abs($0.x) <= 40 && $0.y >= -31 && $0.y <= 39 }, "\(plane)")
        #expect(marks.contains { $0.x > 6 } && marks.contains { $0.x < -6 }, "\(plane)")
        #expect(t.marks(missing: [.wingL, .wingR]).count < marks.count, "\(plane)")
    }
    // Left is left, the nose is up.
    let left = try #require(Chart.place(.spitfire, [0, 3, 0])), nose = try #require(Chart.place(.spitfire, [2.5, 0, 0])), tail = try #require(Chart.place(.spitfire, [-4, 0, 0]))
    #expect(left.x < -10 && nose.y < -15 && tail.y > 15)
}

/// Not a check: pictures to look at.   PICTURES=folder swift test --filter holePictures
@MainActor @Test(.enabled(if: ProcessInfo.processInfo.environment["PICTURES"] != nil)) func holePictures() async throws {
    let b = try Bench(models: Hangar(fighterTexture: 2048, largeTexture: 1024))
    b.terrain = nil
    try b.resize(800, 450)
    for plane in [PlaneID.spitfire, .i15, .mosquito, .b17] {
        await b.renderer.prepare([(plane, .blue)])
        let hits = volley(plane), size = max(plane.spec.span, plane.spec.length)
        let views: [(Vec3, Vec3)] = [(Vec3(-0.5, 0.7, 0.55) * size, .zero), (Vec3(-1.2, 1.2, 3.2), [-0.6, plane.spec.span * 0.22, 0]), (Vec3(-0.5, plane.spec.length * 0.42, 1), [-0.5, 0, 0])]
        for (k, v) in views.enumerated() {
            let eye = k == 1 ? v.1 + v.0 : v.0
            var px: [UInt8] = []
            for i in 0..<10 { px = try b.draw(portrait(plane, from: eye, at: v.1, hits: hits, i)) }
            try Data(px).write(to: URL(fileURLWithPath: "\(ProcessInfo.processInfo.environment["PICTURES"]!)/\(plane)-\(k).bgra"))
        }
    }
}
