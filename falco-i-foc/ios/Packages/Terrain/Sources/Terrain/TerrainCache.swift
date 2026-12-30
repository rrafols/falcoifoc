// The files on disk: what was seen before, whole battles downloaded for offline play, and the maps.
import Core
import CoreGraphics
import Foundation

/// One for the whole app. All calls are safe from any thread.
public final class TerrainCache: Sendable {
    let store: TileStore

    /// `size`: bytes of tiles seen while playing that are kept on disk; downloads for offline play are on top of it.
    public convenience init(folder: URL? = nil, size: Int = 400_000_000) { self.init(folder: folder, size: size, network: true) }
    /// Without the network, for tests.
    init(folder: URL?, size: Int, network: Bool) {
        let base = folder ?? (FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask).first ?? FileManager.default.temporaryDirectory).appendingPathComponent("Terrain", isDirectory: true)
        store = TileStore(folder: base, limit: size, network: network)
    }

    /// The last requests found no network.
    public var isOffline: Bool { store.isOffline }

    // MARK: offline play

    public enum Detail: Int, Sendable {
        /// Photos of 1.8 m per pixel; about 45 MB for a battle.
        case normal = 16
        /// 0.9 m per pixel; about 75 MB.
        case high = 17
    }

    /// Battles in the same place, with photos of the same time, share a download.
    static func place(_ b: Battle) -> String { String(format: "%d_%.4f_%.4f_%@", b.zone, b.centre.x, b.centre.y, b.arcade.old == true ? "1956" : "now") }
    private func folder(_ b: Battle) -> URL { store.offlineFolder.appendingPathComponent(Self.place(b), isDirectory: true) }
    private func done(_ b: Battle, _ detail: Detail) -> URL { folder(b).appendingPathComponent("complete-\(detail.rawValue)") }

    public func isDownloaded(_ battle: Battle, detail: Detail = .normal) -> Bool {
        [Detail.normal, .high].contains { $0.rawValue >= detail.rawValue && FileManager.default.fileExists(atPath: done(battle, $0).path) }
    }
    /// Bytes on disk.
    public func downloadSize(_ battle: Battle) -> Int { store.files(in: folder(battle)).reduce(0) { $0 + $1.size } }
    public func removeDownload(_ battle: Battle) { try? FileManager.default.removeItem(at: folder(battle)) }
    /// Forgets everything seen; downloads stay.
    public func clear() {
        for f in store.files(in: store.cacheFolder) { try? FileManager.default.removeItem(at: f.url) }
    }

    /// Brings all that a battle needs, map included: values from 0 to 1, and an error if part of it can't be had.
    /// Stop listening to stop it; it goes on from there next time.
    public func download(battle: Battle, detail: Detail = .normal) -> AsyncThrowingStream<Double, Error> {
        AsyncThrowingStream { feed in
            let task = Task.detached(priority: .utility) { [self] in
                do {
                    try await fetchAll(battle, detail) { feed.yield($0) }
                    feed.finish()
                } catch { feed.finish(throwing: error) }
            }
            feed.onTermination = { _ in task.cancel() }
        }
    }

    /// The tiles used from anywhere in the battle's area, coarser with distance.
    static func tiles(_ battle: Battle, maxZoom: Int) -> [TileID] {
        let geo = Geo(battle), radius = Double(battle.arcade.radius) + 200
        var out: [TileID] = [], open = Layout.roots(battle.centre)
        while let t = open.popLast() {
            out.append(t)
            let b = Layout.box(geo, t)
            if t.z < maxZoom, b.distance() - radius < b.size * 1.8 { open += t.children }
        }
        return out.sorted { $0.z < $1.z }
    }

    func fetchAll(_ battle: Battle, _ detail: Detail, maxZoom: Int? = nil, _ report: @escaping @Sendable (Double) -> Void) async throws {
        let place = Self.place(battle), tiles = Self.tiles(battle, maxZoom: maxZoom ?? detail.rawValue)
        let photos = Photos(store: store, old: battle.arcade.old == true, place: place, keep: true)
        let elevation = Elevation(store: store, place: place, keep: true)
        // Heights come in files of 2 × 2 tiles, and each tile needs a border from its neighbours.
        var files = Set<TileID>()
        for t in tiles {
            let e = t.up(max(0, t.z - Elevation.maxZoom)), pad = 1.0 / 32
            for dy in [-pad, 1 + pad] {
                for dx in [-pad, 1 + pad] { files.insert(TileID(e.z - 1, Int((Double(e.x) + dx) / 2), Int((Double(e.y) + dy) / 2))) }
            }
        }
        var jobs: [@Sendable () async throws -> Void] = [{ [self] in _ = try await store.data(Self.map(battle), place: place, keep: true) }]
        jobs += files.sorted { $0.z < $1.z }.map { q in { _ = try await elevation.grid(TileID(q.z + 1, q.x * 2, q.y * 2)) } }
        jobs += tiles.map { t in { try await photos.fetch(t) } }

        let total = Double(jobs.count)
        try await withThrowingTaskGroup(of: Void.self) { group in
            var next = 0, finished = 0
            func start() {
                guard next < jobs.count else { return }
                let job = jobs[next]
                next += 1
                group.addTask {
                    for attempt in 0... {
                        do { return try await job() } catch {
                            if attempt == 3 || Task.isCancelled { throw error }
                            try await Task.sleep(for: .seconds(1 << attempt))
                        }
                    }
                }
            }
            for _ in 0..<6 { start() }
            while try await group.next() != nil {
                finished += 1
                report(Double(finished) / total)
                start()
            }
        }
        try Data().write(to: done(battle, detail))
    }

    // MARK: map

    /// Side of the map's square (m), centred on the battle.
    public static let minimapSize: Float = 22000

    static func map(_ battle: Battle) -> Resource {
        let old = battle.arcade.old == true, R = 6378137.0, lat = battle.centre.x * .pi / 180
        let x = battle.centre.y * .pi / 180 * R, y = R * asinh(tan(lat)), half = Double(minimapSize) / 2 / cos(lat)
        let base = old ? "https://www.ign.es/wms/pnoa-historico?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=AMS_1956-1957"
            : "https://www.ign.es/wms-inspire/pnoa-ma?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=OI.OrthoimageCoverage"
        return Resource(path: "maps/\(place(battle)).jpg", url: "\(base)&STYLES=&CRS=EPSG:3857&WIDTH=1024&HEIGHT=1024&FORMAT=image/jpeg&BBOX=\(x - half),\(y - half),\(x + half),\(y + half)")
    }

    /// Photo of 22 × 22 km around the battle, north up, 1024 pixels; nil if it can't be had now.
    public func minimap(for battle: Battle) async -> CGImage? {
        let r = Self.map(battle), place = Self.place(battle)
        guard let d = try? await store.data(r, place: place) else { return nil }
        guard let image = Pixels.image(d) else {
            store.forget(r, place: place)
            return nil
        }
        return image
    }
}
