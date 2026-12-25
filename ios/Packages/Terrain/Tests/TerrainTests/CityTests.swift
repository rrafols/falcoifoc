import Core
import Foundation
import Metal
import XCTest
import simd
@testable import Terrain

final class CityTests: XCTestCase {
    private var battle: Battle { GameData.battles.arenas.first { $0.id == "barcelona" }! }

    func testIndex() throws {
        let start = Date(), index = try XCTUnwrap(CityIndex(Geo(battle)))
        print("CITY index \(index.tiles.count) tiles in \(Date().timeIntervalSince(start)) s")
        XCTAssertEqual(index.blocks.count, 7)
        for b in index.blocks {
            let r = index.tiles[Int(b.root)]
            XCTAssertLessThan(simd_length(r.centre), 16_000)
            XCTAssertLessThan(abs(r.centre.z), 500)
            for k in r.children { XCTAssertEqual(index.tiles[Int(k)].parent, b.root) }
        }
        let deep = index.tiles.indices.first { index.tiles[$0].error == 0.25 }!
        XCTAssertNotNil(index.resource(Int32(deep)).url.range(of: #"/Data/(\d{3}/)*L\d+_\d+\.b3dm$"#, options: .regularExpression))
    }
    func testBrokenFiles() {
        XCTAssertNil(CityFile(Data()))
        XCTAssertNil(CityFile(Data("b3dm".utf8) + Data(repeating: 255, count: 200)))
    }
    func testRoofs() {
        let r = RoofMap(), v = [CityVertex(px: 0, py: 0, pz: 10, u: 0, v: 0), CityVertex(px: 100, py: 0, pz: 10, u: 0, v: 0), CityVertex(px: 0, py: 100, pz: 20, u: 0, v: 0)]
        r.add(v, [0, 1, 2], origin: [500, -300, 5], level: 8)
        XCTAssertEqual(r.height(520, -260)!, 19, accuracy: 0.6)
        XCTAssertNil(r.height(590, -210))
        r.add(v, [0, 1, 2], origin: [500, -300, 50], level: 9) // coarser: ignored
        XCTAssertEqual(r.height(520, -260)!, 19, accuracy: 0.6)
    }
    /// A building that falls: lower roofs inside, the same outside, dust, and all of it back for the next battle.
    func testRuins() {
        let r = RoofMap(), v = [Vec2(0, 0), Vec2(200, 0), Vec2(0, 200), Vec2(200, 200)].map { CityVertex(px: $0.x, py: $0.y, pz: 30, u: 0, v: 0) }
        r.add(v, [0, 1, 2, 1, 3, 2], origin: .zero, level: 8)
        XCTAssertEqual(r.highest([100, 100], 6)!, 30, accuracy: 0.1)
        var ruins = Ruins()
        XCTAssertFalse(ruins.blast([100, 100, 30], 5, ground: 5, roof: 30, viewer: .zero)) // small
        XCTAssertFalse(ruins.blast([100, 100, 30], 20, ground: 26, roof: 30, viewer: .zero)) // a shed
        XCTAssertFalse(ruins.blast([100, 100, 300], 20, ground: 5, roof: 30, viewer: .zero)) // high above
        XCTAssertTrue(ruins.blast([100, 100, 30], 20, ground: 5, roof: 30, viewer: .zero))
        XCTAssertFalse(ruins.blast([102, 100, 30], 20, ground: 5, roof: 30, viewer: .zero)) // has already fallen
        var dust = 0
        for _ in 0..<240 { dust += ruins.step(1 / 60).count }
        XCTAssertEqual(ruins.all[0].down, 1); XCTAssertGreaterThan(dust, 40)
        r.set(ruins.all)
        XCTAssertLessThan(r.height(100, 100)!, 18); XCTAssertGreaterThan(r.height(100, 100)!, 5)
        XCTAssertEqual(r.height(160, 100)!, 30, accuracy: 0.1)
        // No more than there is room for in the picture, and none vanishes near the player.
        for i in 0..<40 { _ = ruins.blast([Float(i) * 60, 0, 30], 30, ground: 5, roof: 30, viewer: .zero) }
        XCTAssertLessThanOrEqual(ruins.all.count, Ruin.most)
        ruins.clear(); r.set([])
        XCTAssertEqual(r.height(100, 100)!, 30, accuracy: 0.1)
    }
    /// Needs the network: flies over the middle of Barcelona and measures the Sagrada Família's surroundings.
    @MainActor func testBarcelona() async throws {
        let device = try XCTUnwrap(MTLCreateSystemDefaultDevice())
        let geo = Geo(battle), folder = URL(fileURLWithPath: NSTemporaryDirectory()).appendingPathComponent("city-test")
        let town = try XCTUnwrap(CityTiles(device: device, geo: geo, store: TileStore(folder: folder, limit: 400_000_000), memory: 260_000_000))
        let church = geo.local(41.40363, 2.17436), at = Vec3(Float(church.x), Float(church.y), 100)
        var c = CameraState()
        c.position = at + Vec3(0, -900, 300)
        c.orientation = simd_quatf(angle: 1.2, axis: [1, 0, 0])
        c.fov = 0.9
        if c.forward.y < 0.5 { XCTFail("looks north: \(c.forward)") }
        let start = Date()
        var slowest = 0.0
        while Date().timeIntervalSince(start) < 40 {
            let t = Date()
            town.update(camera: c, viewport: CGSize(width: 2622, height: 1206))
            slowest = max(slowest, Date().timeIntervalSince(t))
            if town.settled { break }
            try await Task.sleep(for: .milliseconds(16))
        }
        print("CITY \(Date().timeIntervalSince(start)) s, slowest update \(slowest * 1000) ms, \(town.stats)")
        XCTAssertGreaterThan(town.visible.count, 20)
        XCTAssertLessThanOrEqual(town.stats.finest, 1)
        var top: Float = 0
        for i in -20...20 { for j in -20...20 { top = max(top, town.roofs.height(at.x + Float(i) * 4, at.y + Float(j) * 4) ?? 0) } }
        print("CITY highest near the church \(top) m; street nearby \(town.roofs.height(at.x - 150, at.y - 150) ?? -1)")
        // The Eixample is nearly level: roofs and streets within some 45 m of each other.
        var around: [Float] = []
        for i in -30...30 { for j in -30...30 { if let h = town.roofs.height(at.x + 300 + Float(i) * 4, at.y - 250 + Float(j) * 4) { around.append(h) } } }
        around.sort()
        print("CITY blocks nearby: \(around.count) heights, \(around[around.count / 50])...\(around[around.count * 49 / 50]) m")
        XCTAssertGreaterThan(around.count, 3400)
        XCTAssertLessThan(around[around.count * 49 / 50] - around[around.count / 50], 45)
        XCTAssertGreaterThan(top, 120) // the towers
        XCTAssertLessThan(top, 260)
    }
}
