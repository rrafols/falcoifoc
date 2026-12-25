import Core
import Foundation
import Metal
import simd
import Testing
@testable import Terrain

func battle(_ id: String) -> Battle { GameData.battles.all.first { $0.id == id }! }

@Test func sameAsTheWebGame() {
    // From combat/src/geo.ts.
    let known: [(Int, Double, Double, Double, Double, Double, Double)] = [
        (31, 41.376, 2.194, 432600.55984477926, 4580811.362765394, 16583.702755555554, 12240.098079797612),
        (31, 42.2395, 1.7055, 393194.6429191183, 4677179.3400833, 16539.2384, 12134.649842146266),
        (31, 40.6255, 0.3083, 272334.5525044513, 4500668.737037358, 16412.062151111113, 12330.615258104748),
        (31, 42.9, 4, 581640.7199593073, 4750195.068441907, 16748.088888888888, 12053.013998007329),
        (30, 41.65, -0.88, 676536.9522088619, 4613088.368803921, 16303.900444444445, 12206.79149400342),
    ]
    for (zone, lat, lon, e, n, x, y) in known {
        let g = Geo(zone: zone, centre: [lat, lon]), p = g.toUTM(lat, lon), back = g.fromUTM(p)
        #expect(simd_length(p - [e, n]) < 1e-5)
        #expect(simd_length(back - [lat, lon]) < 1e-8)
        #expect(abs(Geo.tileX(lon, 15) - x) < 1e-6 && abs(Geo.tileY(lat, 15) - y) < 1e-6)
        #expect(abs(Geo.tileLat(y, 15) - lat) < 1e-9 && abs(Geo.tileLon(x, 15) - lon) < 1e-9)
        // The turn of the tiles, against the way a step to the east goes.
        let step = g.toUTM(lat, lon + 1e-5) - p
        #expect(abs(atan2(step.y, step.x) - g.convergence(lat, lon)) < 1e-5)
    }
}

@Test func quickWayToMercator() {
    let b = battle("pedraforca"), geo = Geo(b), r = Layout.rootRange(b.centre)
    let h = HeightIndex(geo: geo, rootZoom: Layout.rootZoom, x: r.x, y: r.y)
    var worst = 0.0
    for _ in 0..<2000 {
        let x = Float.random(in: -64000...64000), y = Float.random(in: -64000...64000)
        let a = h.mercator(x, y), p = geo.latLon(Double(x), Double(y))
        worst = max(worst, simd_length(a - [Geo.tileX(p.y, 0), Geo.tileY(p.x, 0)]) * 40_075_000 * 0.74)
    }
    print("worst error of the quick conversion: \(worst) m")
    #expect(worst < 0.05)
}

@Test func meshLayout() {
    for seg in TileBuilder.segments {
        let i = TileBuilder.indices(seg), n = TileBuilder.vertexCount(seg)
        #expect(i.count == seg * seg * 6 + 4 * seg * 6 && Int(i.max()!) == n - 1)
        #expect(Set(TileBuilder.ring(seg)).count == 4 * seg)
    }
}

@Test func sharedLoads() async throws {
    let s = SharedLoads<Int, Int>(limit: 2), count = Counter()
    // Many at once: one load.
    try await withThrowingTaskGroup(of: Int.self) { g in
        for _ in 0..<20 { g.addTask { try await s.get(1) { count.add(); try await Task.sleep(for: .milliseconds(50)); return 7 } } }
        for try await v in g { #expect(v == 7) }
    }
    #expect(count.value == 1)
    // One of two gives up: the other still gets it.
    let a = Task { try await s.get(2) { try await Task.sleep(for: .milliseconds(100)); return 8 } }
    let b = Task { try await s.get(2) { 9 } }
    try await Task.sleep(for: .milliseconds(20))
    a.cancel()
    let v = try await b.value
    #expect(v == 8 || v == 9)
    // All give up: the load stops, and the next one starts afresh.
    let stopped = Counter()
    let c = Task { try await s.get(3) { do { try await Task.sleep(for: .seconds(5)) } catch { stopped.add(); throw error }; return 1 } }
    try await Task.sleep(for: .milliseconds(20))
    c.cancel()
    _ = try? await c.value
    try await Task.sleep(for: .milliseconds(20))
    #expect(stopped.value == 1)
    #expect(try await s.get(3) { 5 } == 5)
    // A failure isn't remembered.
    await #expect(throws: StoreError.self) { try await s.get(4) { throw StoreError.offline } }
    #expect(try await s.get(4) { 6 } == 6)
}
final class Counter: @unchecked Sendable {
    private let lock = NSLock(); private var n = 0
    func add() { lock.withLock { n += 1 } }
    var value: Int { lock.withLock { n } }
}

@Test func downloadsAreReasonable() {
    for id in ["barcelona", "pedraforca", "hist-ebro"] {
        print(id, TerrainCache.tiles(battle(id), maxZoom: 16).count, TerrainCache.tiles(battle(id), maxZoom: 17).count)
        #expect(TerrainCache.tiles(battle(id), maxZoom: 16).count < 1500)
    }
}

@MainActor @Test func withoutNetwork() async throws {
    let device = try #require(MTLCreateSystemDefaultDevice())
    let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
    defer { try? FileManager.default.removeItem(at: folder) }
    let t = StreamedTerrain(device: device, battle: battle("barcelona"), cache: TerrainCache(folder: folder, size: 1_000_000, network: false))
    #expect(await t.preload(timeout: 0.5) == false)
    #expect(t.isOffline && t.progress == 0 && t.visible.isEmpty && t.height(0, 0) == nil)
    #expect(await t.minimap(for: battle("barcelona")) == nil)
}
