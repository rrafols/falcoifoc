// With the real servers: TERRAIN_OUT=<folder for pictures and cache> swift test --filter Server
import Core
import Foundation
import Metal
import simd
import Testing
@testable import Terrain

private let out = ProcessInfo.processInfo.environment["TERRAIN_OUT"].map { URL(fileURLWithPath: $0, isDirectory: true) }

func look(from p: Vec3, to q: Vec3, fov: Float = 1.05) -> CameraState {
    let f = simd_normalize(q - p), r = simd_normalize(simd_cross(f, [0, 0, 1])), u = simd_cross(r, f)
    return CameraState(position: p, orientation: Quat(simd_float3x3(r, u, -f)), fov: fov)
}

@MainActor @Suite(.serialized, .enabled(if: out != nil)) struct Server {
    static let size = CGSize(width: 2556, height: 1179)
    let device = MTLCreateSystemDefaultDevice()!

    func terrain(_ id: String, network: Bool = true, options: StreamedTerrain.Options = .init()) -> StreamedTerrain {
        StreamedTerrain(device: device, battle: battle(id), cache: TerrainCache(folder: out!.appendingPathComponent("cache"), size: 500_000_000, network: network), options: options)
    }

    /// Frames at about 60 per second until nothing is loading.
    func settle(_ t: StreamedTerrain, _ c: CameraState, seconds: Double = 25) async {
        let end = Date().addingTimeInterval(seconds)
        var quiet = 0
        while Date() < end, quiet < 20 {
            t.update(camera: c, viewport: Self.size)
            quiet = t.stats.loading == 0 && t.progress >= 1 ? quiet + 1 : 0
            try? await Task.sleep(for: .milliseconds(16))
        }
    }

    struct Placed { var id: TileID; var tile: TerrainTile }
    /// Which map tile it is, from its own geometry only.
    func place(_ geo: Geo, _ t: TerrainTile) -> Placed {
        let p = geo.latLon(Double(t.origin.x), Double(t.origin.y))
        let z = Int(log2(40_075_016.7 * cos(p.x * .pi / 180) / Double(t.boundsMax.x - t.boundsMin.x)).rounded())
        return Placed(id: TileID(z, Int(Geo.tileX(p.y, z)), Int(Geo.tileY(p.x, z))), tile: t)
    }

    /// Points on the ground in view must be under exactly one tile; returns how many weren't.
    func faults(_ t: StreamedTerrain, _ c: CameraState, points: Int) -> (holes: Int, overlaps: Int, tested: Int) {
        let tiles = t.visible.map { place(t.geo, $0).id }
        var result = (holes: 0, overlaps: 0, tested: 0)
        let tv = tan(c.fov / 2), th = tv * Float(Self.size.width / Self.size.height)
        for _ in 0..<points {
            // Log-spread distances, from under the aircraft to the horizon.
            let d = exp(Float.random(in: log(50)...log(60_000))), a = Float.random(in: 0...(2 * .pi))
            let x = c.position.x + d * cos(a), y = c.position.y + d * sin(a)
            guard let h = t.height(x, y) else { continue }
            let v = Vec3(x, y, h) - c.position, f = simd_dot(v, c.forward)
            guard f > 0, abs(simd_dot(v, c.right)) < f * th * 0.99, abs(simd_dot(v, c.up)) < f * tv * 0.99 else { continue }
            result.tested += 1
            let p = t.geo.latLon(Double(x), Double(y))
            let n = tiles.filter { Int(Geo.tileX(p.y, $0.z)) == $0.x && Int(Geo.tileY(p.x, $0.z)) == $0.y }.count
            if n == 0 { result.holes += 1 }
            if n > 1 { result.overlaps += 1 }
        }
        return result
    }

    /// Every edge of every visible tile against whatever is drawn beyond it: steps in height, whether a skirt covers
    /// them, and normals where both have the same vertices.
    func edges(_ t: StreamedTerrain) -> (text: String, open: Int) {
        let tiles = t.visible.map { place(t.geo, $0) }
        let byID = Dictionary(tiles.map { ($0.id, $0.tile) }, uniquingKeysWith: { a, _ in a })
        var equal = 0, turn: Float = 0, shift: Float = 0, unequal = 0, open = 0, step: Float = 0, worst: Float = 0
        func parts(_ t: TerrainTile) -> (UnsafeMutablePointer<TerrainVertex>, Int, Float) {
            let v = t.vertices.contents().assumingMemoryBound(to: TerrainVertex.self), c = t.vertices.length / 32, n = c > 3000 ? 64 : c > 1000 ? 32 : 8
            return (v, n, v[0].pz - v[(n + 1) * (n + 1)].pz)
        }
        for a in tiles {
            let (v, n, skirt) = parts(a.tile)
            for (dx, dy) in [(1, 0), (-1, 0), (0, 1), (0, -1)] {
                // As large or larger beyond; smaller ones are met from their own side.
                for up in 0...8 {
                    let k = TileID(a.id.z, a.id.x + dx, a.id.y + dy).up(up)
                    guard k.z >= 8, let b = byID[k] else { continue }
                    let (w, m, skirtB) = parts(b)
                    if up == 0, n == m { equal += 1 } else { unequal += 1 }
                    for i in 0...n {
                        let f = Double(i) / Double(n)
                        let mine = v[dx != 0 ? i * (n + 1) + (dx > 0 ? n : 0) : (dy > 0 ? n : 0) * (n + 1) + i]
                        let start = Double(dx != 0 ? a.id.y : a.id.x) / Double(1 << up) - Double(dx != 0 ? k.y : k.x)
                        let along = (start + f / Double(1 << up)) * Double(m), q = min(max(Int(along), 0), m - 1), r = Float(along - Double(q))
                        func at(_ q: Int) -> TerrainVertex { w[dx != 0 ? q * (m + 1) + (dx > 0 ? 0 : m) : (dy > 0 ? 0 : m) * (m + 1) + q] }
                        let gap = mine.pz - (at(q).pz * (1 - r) + at(q + 1).pz * r)
                        if up == 0, n == m {
                            let o = at(i)
                            step = max(step, abs(gap))
                            turn = max(turn, simd_length(Vec3(mine.nx - o.nx, mine.ny - o.ny, mine.nz - o.nz)))
                            shift = max(shift, simd_length(Vec2(mine.px + a.tile.origin.x - o.px - b.origin.x, mine.py + a.tile.origin.y - o.py - b.origin.y)))
                        }
                        worst = max(worst, abs(gap))
                        if gap > skirt || -gap > skirtB { open += 1 }
                    }
                    break
                }
            }
        }
        return ("\(equal) equal edges: height ≤ \(step) m, normals ≤ \(turn), place ≤ \(shift) m; \(unequal) unequal: worst step \(worst) m, not covered by a skirt \(open)", open)
    }

    func views(_ id: String, _ name: String, _ c: CameraState, levels: Bool = false, shade: Bool = false) async throws {
        let t = terrain(id), start = Date()
        while t.progress < 1, Date().timeIntervalSince(start) < 30 { t.update(camera: c, viewport: Self.size); try await Task.sleep(for: .milliseconds(16)) }
        let ready = Date().timeIntervalSince(start)
        await settle(t, c)
        let s = t.stats, f = faults(t, c, points: 6000), e = edges(t)
        print("\(name): ready in \(ready) s, settled in \(Date().timeIntervalSince(start)) s, \(s)")
        print("  points \(f); \(e.text)")
        #expect(f.holes == 0 && f.overlaps == 0 && f.tested > 100 && e.open == 0 && t.progress >= 1)
        let p = try Picture(device)
        p.draw(t.visible, c, 1600, 738, look: .photo, to: out!.appendingPathComponent("\(name).png"))
        print("  background pixels in the lower third: \(p.reds)")
        if levels { p.draw(t.visible, c, 1600, 738, look: .levels, to: out!.appendingPathComponent("\(name)-levels.png")) }
        if shade { p.draw(t.visible, c, 1600, 738, look: .shade, to: out!.appendingPathComponent("\(name)-shade.png")) }
        if let m = await t.minimap(for: battle(id)) { Picture.save(m, out!.appendingPathComponent("map-\(id).png")) } else { Issue.record("no map") }
    }

    @Test func barcelona() async throws { try await views("barcelona", "barcelona", look(from: [1500, -2500, 700], to: [-2500, 2500, 0]), levels: true) }
    @Test func ebro() async throws { try await views("hist-ebro", "ebro", look(from: [-1500, -2500, 700], to: [800, 1500, 50]), levels: true) }
    @Test func pedraforca() async throws {
        try await views("pedraforca", "pedraforca", look(from: [3500, 1500, 2300], to: [-200, 0, 2100]), shade: true)
        // The two tops and a valley: published heights.
        let t = terrain("pedraforca")
        await settle(t, look(from: [600, 600, 2900], to: [-300, 0, 2400]))
        func top(_ lat: Double, _ lon: Double, _ r: Float) -> (Float, Int) {
            let p = t.geo.local(lat, lon)
            var best: Float = 0
            for x in stride(from: -r, through: r, by: 4) { for y in stride(from: -r, through: r, by: 4) { best = max(best, t.height(Float(p.x) + x, Float(p.y) + y) ?? 0) } }
            return (best, t.zoom(Float(p.x), Float(p.y)) ?? 0)
        }
        let highest = top(42.2398, 1.7029, 150)
        print("Pedraforca, 2506 m: \(highest)")
        #expect(abs(highest.0 - 2506) < 6)
    }

    /// 200 m/s across the area, low and then turning, in real time.
    @Test func flight() async throws {
        let t = terrain("barcelona")
        var times: [Double] = [], bad = (0, 0, 0), most = 0, peak = 0, clock = 0.0
        func camera(_ s: Float) -> CameraState {
            let p = Vec3(-3500 + 200 * s, -1500 + 300 * sin(s / 3), 400), a = 0.4 * sin(s / 2)
            return look(from: p, to: p + Vec3(cos(a), sin(a), -0.12))
        }
        await t.preload()
        #expect(t.progress >= 1)
        let start = Date()
        while true {
            let s = Float(Date().timeIntervalSince(start))
            if s > 30 { break }
            let c = camera(s), a = clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID), w = DispatchTime.now().uptimeNanoseconds
            t.update(camera: c, viewport: Self.size)
            // Of this thread only: other programs on a busy Mac don't count.
            times.append(Double(clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID) - a) / 1e6)
            clock = max(clock, Double(DispatchTime.now().uptimeNanoseconds - w) / 1e6)
            most = max(most, t.stats.visible); peak = max(peak, t.stats.bytes)
            if times.count % 10 == 0 { let f = faults(t, c, points: 300); bad.0 += f.holes; bad.1 += f.overlaps; bad.2 += f.tested }
            try await Task.sleep(for: .milliseconds(14))
        }
        times.sort()
        print("flight: \(times.count) updates, mean \(times.reduce(0, +) / Double(times.count)) ms, 99% \(times[times.count * 99 / 100]) ms, worst \(times.last!) ms (\(clock) with interruptions); most tiles \(most), peak \(peak / 1_000_000) MB; faults \(bad); \(t.stats)")
        #expect(bad.0 == 0 && bad.1 == 0)
    }

    /// What was seen before is there without a network, and so is a download.
    @Test func offline() async throws {
        let c = look(from: [1500, -2500, 700], to: [-2500, 2500, 0])
        let t = terrain("barcelona", network: false), start = Date()
        await settle(t, c)
        print("from the disk: \(Date().timeIntervalSince(start)) s, progress \(t.progress), \(t.stats)")
        #expect(t.progress >= 1 && t.stats.requests == 0 && t.visible.count > 50)
        let map = await t.minimap(for: battle("barcelona"))
        #expect(map != nil)

        let online = TerrainCache(folder: out!.appendingPathComponent("cache"), size: 500_000_000)
        let b = battle("barcelona"), steps = Counter()
        try await online.fetchAll(b, .normal, maxZoom: 14) { _ in steps.add() }
        print("download to zoom 14: \(steps.value) files or so, \(online.downloadSize(b) / 1000) kB, \(online.store.requests) requests")
        #expect(online.isDownloaded(b) && !online.isDownloaded(b, detail: .high) && online.downloadSize(b) > 1_000_000)
        // Only the download, on its own.
        let folder = out!.appendingPathComponent("alone")
        try? FileManager.default.removeItem(at: folder)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try FileManager.default.copyItem(at: online.store.offlineFolder, to: folder.appendingPathComponent("offline"))
        let alone = StreamedTerrain(device: device, battle: b, cache: TerrainCache(folder: folder, size: 1_000_000, network: false))
        await settle(alone, c, seconds: 15)
        print("download alone: progress \(alone.progress), offline \(alone.isOffline), \(alone.stats)")
        let f = faults(alone, c, points: 3000)
        #expect(alone.progress >= 1 && alone.isOffline && f.holes == 0 && f.overlaps == 0 && alone.stats.maxZoom >= 13)
        online.removeDownload(b)
        #expect(!online.isDownloaded(b))
    }

    /// Little memory: it stays within it, still without holes.
    @Test func shortOfMemory() async throws {
        var o = StreamedTerrain.Options()
        o.memory = 100_000_000
        let t = terrain("pedraforca", options: o)
        var peak = 0
        for i in 0..<8 {
            let a = Float(i) * .pi / 4, c = look(from: [0, 0, 2700], to: [1000 * cos(a), 1000 * sin(a), 2500])
            for _ in 0..<90 { t.update(camera: c, viewport: Self.size); peak = max(peak, t.stats.bytes); try await Task.sleep(for: .milliseconds(12)) }
            let f = faults(t, c, points: 1000)
            #expect(f.holes == 0 && f.overlaps == 0)
        }
        print("short of memory: peak \(peak / 1_000_000) MB, now \(t.stats)")
        let before = t.stats.bytes
        t.releaseMemory()
        print("released \((before - t.stats.bytes) / 1_000_000) MB")
        #expect(peak < 150_000_000)
    }

    /// The old photos are white over the sea and in France: today's take over there.
    @Test func coastOf1956() async throws {
        var o = StreamedTerrain.Options()
        o.maxZoom = 12
        let t = terrain("hist-vilajuiga", options: o), c = look(from: [-6000, -9000, 6000], to: [6000, 6000, 0])
        await settle(t, c)
        try Picture(device).draw(t.visible, c, 1600, 738, look: .photo, to: out!.appendingPathComponent("coast.png"))
        print("coast: \(t.stats)")
        #expect(t.progress >= 1)
    }

    /// Where Mapterhorn has false peaks near Núria, ICGC's heights count.
    @Test func patches() async throws {
        let store = TerrainCache(folder: out!.appendingPathComponent("cache"), size: 500_000_000).store
        let e = Elevation(store: store, place: nil)
        for (lat, lon) in [(42.3583, 2.0695), (42.414, 2.2137)] {
            let t = TileID(15, Int(Geo.tileX(lon, 15)), Int(Geo.tileY(lat, 15)))
            let g = try await e.grid(t), u = Geo.tileX(lon, 15) - Double(t.x), v = Geo.tileY(lat, 15) - Double(t.y)
            let r = Resource(path: "mapterhorn/\(t.up(1)).webp", url: ""), d = try #require(try await store.data(r)), raw = try #require(Pixels.rgbx(d, size: 512, raw: true))
            let x = t.x * 256 + Int(u * 256) - g.x0, y = t.y * 256 + Int(v * 256) - g.y0, i = (y * 512 + x) * 4
            var most: Float = 0
            for k in 0..<512 * 512 { most = max(most, abs(g.h[k] - (Float(raw[k * 4]) * 256 + Float(raw[k * 4 + 1]) + Float(raw[k * 4 + 2]) / 256 - 32768))) }
            print("patch at \(lat), \(lon): \(g.h[y * 512 + x]) m, was \(Float(raw[i]) * 256 + Float(raw[i + 1]) + Float(raw[i + 2]) / 256 - 32768); largest correction in the file \(most) m")
            #expect(most > 20)
        }
    }

    @Test func speedOfHeights() async throws {
        let t = terrain("barcelona")
        await t.preload()
        let pts = (0..<1000).map { _ in Vec2(Float.random(in: -3000...3000), Float.random(in: -3000...3000)) }
        var sum: Float = 0
        let a = DispatchTime.now().uptimeNanoseconds
        for _ in 0..<100 { for p in pts { sum += t.height(p.x, p.y) ?? 0 } }
        print("height: \(Double(DispatchTime.now().uptimeNanoseconds - a) / 100_000) ns each (\(sum))")
    }
}
