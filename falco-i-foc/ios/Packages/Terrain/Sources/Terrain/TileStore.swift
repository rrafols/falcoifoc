// Files from the servers, through a cache on disk.
import Foundation
import os

/// Something on a server, and where its copy is kept.
struct Resource: Sendable, Hashable {
    var path: String
    var url: String
}

enum StoreError: Error { case http(Int), notAnImage, offline, undecodable(String) }

final class TileStore: @unchecked Sendable {
    let folder: URL
    /// Bytes on disk before the oldest files go. Downloads for offline play don't count.
    let limit: Int
    private let session: URLSession
    private let network: Bool
    private struct State { var failures = 0, offline = false, written = 0, requests = 0 }
    private let state = OSAllocatedUnfairLock(initialState: State())

    init(folder: URL, limit: Int, network: Bool = true) {
        self.folder = folder
        self.limit = limit
        self.network = network
        let c = URLSessionConfiguration.default
        c.urlCache = nil // the files here are the cache
        c.httpCookieStorage = nil
        c.httpMaximumConnectionsPerHost = 6
        c.timeoutIntervalForRequest = 15
        c.timeoutIntervalForResource = 60
        c.waitsForConnectivity = false
        c.httpAdditionalHeaders = ["User-Agent": "AirCombat/1.0"]
        session = URLSession(configuration: c)
        for f in [cacheFolder, offlineFolder] { try? FileManager.default.createDirectory(at: f, withIntermediateDirectories: true) }
        // It can all be fetched again: not worth room in the player's backups.
        var root = folder, values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? root.setResourceValues(values)
        Task.detached(priority: .background) { [self] in trim() }
    }
    deinit { session.invalidateAndCancel() }

    var cacheFolder: URL { folder.appendingPathComponent("cache", isDirectory: true) }
    var offlineFolder: URL { folder.appendingPathComponent("offline", isDirectory: true) }
    var isOffline: Bool { state.withLock { $0.offline } }
    var requests: Int { state.withLock { $0.requests } }

    /// The file, from the disk or the network; nil = the server says there is none.
    /// `place`: folder of downloads to look in too. `keep`: this is such a download.
    func data(_ r: Resource, place: String? = nil, keep: Bool = false) async throws -> Data? {
        try Task.checkCancellation()
        let cached = cacheFolder.appendingPathComponent(r.path)
        let kept = place.map { offlineFolder.appendingPathComponent($0, isDirectory: true).appendingPathComponent(r.path) }
        if let kept, let d = try? Data(contentsOf: kept) { return d.isEmpty ? nil : d }
        if let d = try? Data(contentsOf: cached) {
            if keep, let kept { try write(d, to: kept) } else { touch(cached) }
            return d.isEmpty ? nil : d
        }
        let d: Data?
        do { d = try await fetch(r.url) } catch StoreError.http(let status) where status >= 500 && r.url.contains("?") {
            // The survey's servers sit behind a cache that keeps an error for a year: another address asks them again.
            d = try await fetch(r.url + "&again=\(Int.random(in: 1...999_999))")
        }
        // An empty file remembers that there is nothing, also without a network.
        if keep, let kept { try write(d ?? Data(), to: kept) } else {
            try? write(d ?? Data(), to: cached)
            let full = state.withLock { s in
                s.written += d?.count ?? 0
                guard s.written > 30_000_000 else { return false }
                s.written = 0
                return true
            }
            if full { Task.detached(priority: .background) { [self] in trim() } }
        }
        return d
    }

    /// A file that turned out to be broken.
    func forget(_ r: Resource, place: String?) {
        try? FileManager.default.removeItem(at: cacheFolder.appendingPathComponent(r.path))
        if let place { try? FileManager.default.removeItem(at: offlineFolder.appendingPathComponent(place).appendingPathComponent(r.path)) }
    }

    private func fetch(_ address: String) async throws -> Data? {
        guard let url = URL(string: address) else { throw StoreError.http(0) }
        do {
            guard network else { throw URLError(.notConnectedToInternet) }
            state.withLock { $0.requests += 1 }
            let (d, response) = try await session.data(from: url)
            state.withLock { $0.failures = 0; $0.offline = false }
            let http = response as? HTTPURLResponse
            let status = http?.statusCode ?? 0
            if status == 404 || status == 410 { return nil }
            guard status == 200 else { throw StoreError.http(status) }
            // The WMS reports errors as XML with status 200.
            guard !d.isEmpty, http?.mimeType?.hasPrefix("image/") == true || d.prefix(4) == Data("b3dm".utf8) else { throw StoreError.notAnImage }
            return d
        } catch let e as URLError {
            if e.code == .cancelled { throw CancellationError() }
            state.withLock { s in
                s.failures += 1
                if s.failures >= 3 || e.code == .notConnectedToInternet || e.code == .dataNotAllowed { s.offline = true }
            }
            throw e
        }
    }

    private func write(_ d: Data, to file: URL) throws {
        try FileManager.default.createDirectory(at: file.deletingLastPathComponent(), withIntermediateDirectories: true)
        try d.write(to: file, options: .atomic)
    }

    /// The date says which files were used last; once in half a day is enough.
    private func touch(_ file: URL) {
        var file = file
        guard let date = try? file.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate, date.timeIntervalSinceNow < -43_200 else { return }
        var v = URLResourceValues()
        v.contentModificationDate = Date()
        try? file.setResourceValues(v)
    }

    func files(in folder: URL) -> [(url: URL, size: Int, date: Date)] {
        let keys: [URLResourceKey] = [.fileSizeKey, .contentModificationDateKey, .isRegularFileKey]
        guard let all = FileManager.default.enumerator(at: folder, includingPropertiesForKeys: keys) else { return [] }
        return all.compactMap { f in
            guard let u = f as? URL, let v = try? u.resourceValues(forKeys: Set(keys)), v.isRegularFile == true else { return nil }
            return (u, v.fileSize ?? 0, v.contentModificationDate ?? .distantPast)
        }
    }

    /// Deletes the files unused for longest until the cache is well within its limit.
    func trim() {
        let all = files(in: cacheFolder)
        var size = all.reduce(0) { $0 + $1.size }
        guard size > limit else { return }
        for f in all.sorted(by: { $0.date < $1.date }) {
            if size <= limit * 8 / 10 { break }
            try? FileManager.default.removeItem(at: f.url)
            size -= f.size
        }
    }
}
