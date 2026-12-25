// Barcelona in 3D, from the Catalan survey (combat/src/cities.ts): meshes with photos, in a tree where each tile is replaced by
// finer ones that cover the same ground. Everything slow happens in background tasks.
import Core
import Foundation
import ImageIO
import Metal
import os
import simd

@MainActor public final class CityTiles {
    public struct Stats: Sendable { public var visible = 0, triangles = 0, loaded = 0, loading = 0, bytes = 0, finest: Float = 64 }

    /// Pixels a tile may be off before a finer one is used.
    public var errorTarget: Float = 3.5
    /// Lower when the device can't keep up: 0.5...1.
    public var detail: Float = 1
    public private(set) var visible: [CityPiece] = []
    /// Nothing else is needed for what the camera sees.
    public private(set) var settled = false
    public private(set) var stats = Stats()
    nonisolated let roofs = RoofMap()

    private enum State: UInt8 { case idle, loading, ready, failed }
    private struct Slot { var state = State.idle, used: Int32 = -1000, wanted: Int32 = -1000, failures: UInt8 = 0, retryAt = 0.0, open = false }
    private let index: CityIndex, device: MTLDevice, store: TileStore
    private var slots: [Slot]
    private var pieces: [Int32: Built] = [:], tasks: [Int32: Task<Void, Never>] = [:]
    private var want: [(tile: Int32, priority: Float)] = []
    private var frame: Int32 = 0, bytes = 0, economy: Float = 1
    private let memory: Int, loads = 10
    private let inbox = OSAllocatedUnfairLock(uncheckedState: [(Int32, Result<Built, Error>)]())
    private var eye = Vec3.zero, sides: (Vec3, Vec3, Vec3, Vec3) = (.zero, .zero, .zero, .zero), scale: Float = 1000

    struct Built: @unchecked Sendable { var piece: CityPiece; var bytes: Int }

    init?(device: MTLDevice, geo: Geo, store: TileStore, memory: Int) {
        guard let index = CityIndex(geo) else { return nil }
        self.index = index; self.device = device; self.store = store; self.memory = memory
        slots = Array(repeating: Slot(), count: index.tiles.count)
    }
    deinit { for t in tasks.values { t.cancel() } }

    // MARK: buildings that come down

    /// What is loaded over a circle, in the finest version there is.
    func pieces(at p: Vec2, _ radius: Float) -> [CityPiece] {
        var all: [CityPiece] = []
        func visit(_ i: Int32) -> Bool {
            let t = index.tiles[Int(i)]
            if simd_distance(Vec2(t.centre.x, t.centre.y), p) > t.radius + radius { return true }
            let from = all.count
            if t.count > 0 {
                var whole = true
                for k in t.children where !visit(k) { whole = false }
                if whole, all.count > from { return true }
                all.removeSubrange(from...)
            }
            guard let b = pieces[i] else { return false }
            all.append(b.piece)
            return true
        }
        for b in index.blocks { _ = visit(b.root) }
        return all
    }

    // MARK: every frame

    func update(camera: CameraState, viewport: CGSize) {
        frame += 1
        receive()
        let height = Float(max(1, viewport.height)), v = tan(camera.fov / 2), h = v * Float(max(1, viewport.width)) / height
        let f = camera.forward, r = camera.right, u = camera.up
        func side(_ a: Vec3) -> Vec3 { simd_normalize(a) }
        eye = camera.position
        sides = (side(f * h + r), side(f * h - r), side(f * v + u), side(f * v - u))
        scale = height / 2 / v / errorTarget * detail * economy
        visible.removeAll(keepingCapacity: true)
        want.removeAll(keepingCapacity: true)
        for b in index.blocks { visit(b.root) }
        settled = want.isEmpty && tasks.isEmpty
        for (i, t) in tasks where frame - slots[Int(i)].wanted > 40 { t.cancel() }
        pump()
        if frame % 30 == 0 { evict() }
        stats = Stats(visible: visible.count, triangles: visible.reduce(0) { $0 + $1.indexCount / 3 }, loaded: pieces.count, loading: tasks.count, bytes: bytes, finest: visible.map(\.error).min() ?? 64)
    }

    private func sees(_ c: Vec3, _ r: Float) -> Bool {
        let p = c - eye
        return simd_dot(sides.0, p) > -r && simd_dot(sides.1, p) > -r && simd_dot(sides.2, p) > -r && simd_dot(sides.3, p) > -r
    }

    private func visit(_ i: Int32) {
        let t = index.tiles[Int(i)]
        slots[Int(i)].used = frame
        let far = max(simd_distance(t.centre, eye) - t.radius, 1), seen = sees(t.centre, t.radius)
        // Behind the camera something coarser is kept, so that turning round doesn't show blocks.
        let reach = t.error * scale * (seen ? 1 : 0.3)
        let ready = slots[Int(i)].state == .ready || !t.hasFile
        if t.count > 0, far < (slots[Int(i)].open ? reach * 1.1 : reach) || !t.hasFile {
            var all = true
            for k in t.children {
                let s = slots[Int(k)]
                slots[Int(k)].used = frame
                // What can't be had leaves a gap that the ground's photo fills.
                if s.state == .ready || s.failures >= 3 || !index.tiles[Int(k)].hasFile { continue }
                all = false
                let c = index.tiles[Int(k)]
                request(k, max(simd_distance(c.centre, eye) - c.radius, 1) / c.error * (seen ? 0.01 : 0.1))
            }
            if all || !ready {
                if ready { slots[Int(i)].open = true }
                for k in t.children where ready || slots[Int(k)].state == .ready { visit(k) }
                if ready { return }
            }
        }
        slots[Int(i)].open = false
        if ready { if seen, let b = pieces[i] { visible.append(b.piece) } } else { request(i, 0) }
    }

    private func request(_ i: Int32, _ priority: Float) {
        let now = ProcessInfo.processInfo.systemUptime
        slots[Int(i)].wanted = frame
        if slots[Int(i)].state == .failed, now > slots[Int(i)].retryAt { slots[Int(i)].state = .idle }
        if slots[Int(i)].state == .idle { want.append((i, priority)) }
    }

    // MARK: loading

    private func pump() {
        guard !want.isEmpty, tasks.count < loads else { return }
        want.sort { $0.priority < $1.priority }
        let full = bytes > memory * 11 / 10
        for (i, _) in want where slots[Int(i)].state == .idle && tasks[i] == nil {
            if tasks.count >= loads { break }
            let t = index.tiles[Int(i)]
            if full, t.error < 8 { continue }
            slots[Int(i)].state = .loading
            tasks[i] = Task.detached(priority: .utility) { [index, store, device, roofs, inbox] in
                let r: Result<Built, Error>
                do { r = .success(try await Self.build(t, index.resource(i), index.geo, store, device, roofs)) } catch { r = .failure(Task.isCancelled ? CancellationError() : error) }
                inbox.withLockUnchecked { $0.append((i, r)) }
            }
        }
    }

    private func receive() {
        let new = inbox.withLockUnchecked { box in defer { box.removeAll(keepingCapacity: true) }; return box }
        for (i, r) in new {
            tasks[i] = nil
            switch r {
            case .success(let b):
                slots[Int(i)].state = .ready
                pieces[i] = b
                bytes += b.bytes
            case .failure(let e) where e is CancellationError: slots[Int(i)].state = .idle
            case .failure:
                slots[Int(i)].failures = min(200, slots[Int(i)].failures + 1)
                slots[Int(i)].state = .failed
                slots[Int(i)].retryAt = ProcessInfo.processInfo.systemUptime + min(60, pow(2, Double(slots[Int(i)].failures)))
            }
        }
    }

    private func evict() {
        if bytes < memory * 7 / 10 { economy = min(1, economy * 1.02) }
        guard bytes > memory else { return }
        let old = pieces.keys.filter { slots[Int($0)].used < frame - 60 && index.tiles[Int($0)].error < 8 }.sorted { slots[Int($0)].used < slots[Int($1)].used }
        if old.isEmpty { economy = max(0.35, economy * 0.92) }
        drop(old, until: memory * 85 / 100)
    }
    /// Memory is short: only what is on screen stays.
    func releaseMemory() { drop(pieces.keys.filter { slots[Int($0)].used < frame - 3 }, until: 0) }

    private func drop(_ all: [Int32], until target: Int) {
        var freed: [Built] = []
        for i in all where bytes > target {
            guard let b = pieces.removeValue(forKey: i) else { continue }
            bytes -= b.bytes
            slots[Int(i)].state = .idle
            slots[Int(i)].open = false
            freed.append(b)
        }
        let gone = freed
        Task.detached(priority: .utility) { withExtendedLifetime(gone) {} }
    }

    // MARK: a tile

    private nonisolated static func build(_ t: CityIndex.Tile, _ r: Resource, _ geo: Geo, _ store: TileStore, _ device: MTLDevice, _ roofs: RoofMap) async throws -> Built {
        guard let d = try await store.data(r) else { throw StoreError.http(404) }
        guard let m = CityFile(d) else { store.forget(r, place: nil); throw StoreError.undecodable(r.path) }
        try Task.checkCancellation()
        // Around its own centre the model turns into the world's frame with a matrix, exact to the millimetre at this size.
        let (origin, turn) = CityIndex.placement(m.centre, geoid: t.geoid, geo)
        // glTF has Y upwards, the Earth's frame Z.
        var vertices = m.vertices, lo = Vec3(repeating: .infinity), hi = -lo
        for i in vertices.indices {
            let p = turn * Vec3(vertices[i].px, -vertices[i].pz, vertices[i].py)
            vertices[i].px = p.x; vertices[i].py = p.y; vertices[i].pz = p.z
            lo = simd_min(lo, p); hi = simd_max(hi, p)
        }
        if t.error <= 2 { roofs.add(vertices, m.indices, origin: origin, level: t.level) }
        guard let vb = device.makeBuffer(bytes: vertices, length: vertices.count * MemoryLayout<CityVertex>.stride, options: .storageModeShared),
              let ib = device.makeBuffer(bytes: m.indices, length: m.indices.count * 2, options: .storageModeShared) else { throw StoreError.undecodable("memory") }
        let (texture, size) = try picture(m.image, device)
        let piece = CityPiece(origin: origin, vertices: vb, indices: ib, indexCount: m.indices.count, texture: texture, error: t.error)
        return Built(piece: piece, bytes: vb.length + ib.length + size)
    }

    #if targetEnvironment(simulator)
    /// The simulator has no 16-bit colours.
    private nonisolated static let small = false
    #else
    private nonisolated static let small = true
    #endif

    /// With mipmaps and 16 bits per pixel: half the memory, and in photos the difference can't be seen.
    private nonisolated static func picture(_ data: Data, _ device: MTLDevice) throws -> (MTLTexture, Int) {
        guard let source = CGImageSourceCreateWithData(data as CFData, nil), let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else { throw StoreError.undecodable("picture") }
        var w = image.width, h = image.height
        var px = [UInt8](repeating: 0, count: w * h * 4)
        let drawn = px.withUnsafeMutableBytes { b -> Bool in
            guard let c = CGContext(data: b.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: image.colorSpace?.model == .rgb ? image.colorSpace! : CGColorSpaceCreateDeviceRGB(), bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return false }
            c.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
            return true
        }
        guard drawn else { throw StoreError.undecodable("picture") }
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: small ? .b5g6r5Unorm : .rgba8Unorm, width: w, height: h, mipmapped: true)
        d.usage = .shaderRead
        d.storageMode = .shared
        guard let t = device.makeTexture(descriptor: d) else { throw StoreError.undecodable("memory") }
        var total = 0
        for level in 0..<d.mipmapLevelCount {
            let region = MTLRegionMake2D(0, 0, w, h)
            if small {
                var p = [UInt16](repeating: 0, count: w * h)
                for i in 0..<(w * h) {
                    let r = UInt16(px[i * 4]), g = UInt16(px[i * 4 + 1]), b = UInt16(px[i * 4 + 2])
                    p[i] = (r * 31 + 127) / 255 << 11 | (g * 63 + 127) / 255 << 5 | (b * 31 + 127) / 255
                }
                t.replace(region: region, mipmapLevel: level, withBytes: p, bytesPerRow: w * 2)
            } else { t.replace(region: region, mipmapLevel: level, withBytes: px, bytesPerRow: w * 4) }
            total += w * h * (small ? 2 : 4)
            if w == 1 && h == 1 { break }
            let W = max(1, w / 2), H = max(1, h / 2)
            var half = [UInt8](repeating: 0, count: W * H * 4)
            for y in 0..<H { for x in 0..<W { for c in 0..<3 {
                let x0 = x * 2, x1 = min(x0 + 1, w - 1), y0 = y * 2 * w, y1 = min(y * 2 + 1, h - 1) * w
                half[(y * W + x) * 4 + c] = UInt8((Int(px[(y0 + x0) * 4 + c]) + Int(px[(y0 + x1) * 4 + c]) + Int(px[(y1 + x0) * 4 + c]) + Int(px[(y1 + x1) * 4 + c]) + 2) / 4)
            } } }
            px = half; w = W; h = H
        }
        return (t, total)
    }
}

/// A tile as it comes: b3dm with one glTF mesh, 16-bit indices and a JPEG.
struct CityFile {
    var centre: SIMD3<Double>, vertices: [CityVertex], indices: [UInt16], image: Data

    private struct Json: Decodable {
        struct Accessor: Decodable { var bufferView: Int, byteOffset: Int?, componentType: Int, count: Int }
        struct View: Decodable { var byteOffset: Int?, byteLength: Int, byteStride: Int? }
        struct Primitive: Decodable { var attributes: [String: Int], indices: Int }
        struct Mesh: Decodable { var primitives: [Primitive] }
        struct Image: Decodable { var bufferView: Int }
        struct Extensions: Decodable { struct RTC: Decodable { var center: [Double] }; var CESIUM_RTC: RTC }
        var accessors: [Accessor], bufferViews: [View], meshes: [Mesh], images: [Image], extensions: Extensions
    }

    init?(_ d: Data) {
        let d = Data(d) // from 0
        func u32(_ o: Int) -> Int { o >= 0 && o + 4 <= d.count ? Int(UInt32(d[o]) | UInt32(d[o + 1]) << 8 | UInt32(d[o + 2]) << 16 | UInt32(d[o + 3]) << 24) : 0 }
        guard d.count > 60, d.prefix(4) == Data("b3dm".utf8) else { return nil }
        let g = 28 + u32(12) + u32(16) + u32(20) + u32(24)
        guard g + 28 < d.count, d[g..<g + 4] == Data("glTF".utf8) else { return nil }
        let length = u32(g + 12), start = g + 20 + length + 8
        guard start < d.count, let j = try? JSONDecoder().decode(Json.self, from: d[(g + 20)..<(g + 20 + length)]),
              j.extensions.CESIUM_RTC.center.count == 3, let p = j.meshes.first?.primitives.first, let at = p.attributes["POSITION"], let uvAt = p.attributes["TEXCOORD_0"], let picture = j.images.first else { return nil }
        /// Where the data of an accessor is, and how far apart; nil if it doesn't fit in the file.
        func place(_ i: Int, _ size: Int) -> (at: Int, step: Int, count: Int)? {
            guard j.accessors.indices.contains(i), case let a = j.accessors[i], a.count > 0, j.bufferViews.indices.contains(a.bufferView) else { return nil }
            let v = j.bufferViews[a.bufferView], step = v.byteStride ?? size, from = start + (v.byteOffset ?? 0) + (a.byteOffset ?? 0)
            guard step >= size, from >= start, from + (a.count - 1) * step + size <= d.count else { return nil }
            return (from, step, a.count)
        }
        guard let P = place(at, 12), let T = place(uvAt, 8), let I = place(p.indices, 2), j.accessors[p.indices].componentType == 5123, P.count == T.count, j.bufferViews.indices.contains(picture.bufferView) else { return nil }
        let v = j.bufferViews[picture.bufferView], from = start + (v.byteOffset ?? 0)
        guard from >= start, v.byteLength > 0, from + v.byteLength <= d.count else { return nil }
        image = d[from..<(from + v.byteLength)]
        let c = j.extensions.CESIUM_RTC.center
        centre = [c[0], c[1], c[2]]
        (vertices, indices) = d.withUnsafeBytes { b in
            func f(_ o: Int) -> Float { b.loadUnaligned(fromByteOffset: o, as: Float.self) }
            return ((0..<P.count).map { i in
                let o = P.at + i * P.step, t = T.at + i * T.step
                return CityVertex(px: f(o), py: f(o + 4), pz: f(o + 8), u: f(t), v: f(t + 4))
            }, (0..<I.count).map { b.loadUnaligned(fromByteOffset: I.at + $0 * I.step, as: UInt16.self) })
        }
        guard indices.allSatisfy({ Int($0) < P.count }) else { return nil }
    }
}

/// city.bin (ios/scripts/export-city.mjs), with the tiles placed in the battle's world.
struct CityIndex: Sendable {
    struct Tile: Sendable {
        var centre: Vec3, radius: Float, error: Float, geoid: Float
        var first: Int32, parent: Int32, count: UInt8, level: UInt8, digit: UInt8, hasFile: Bool
        var children: Range<Int32> { first..<(first + Int32(count)) }
    }
    struct Block: Sendable { var root: Int32, add: Int, base: String }
    let blocks: [Block], tiles: [Tile], geo: Geo

    init?(_ geo: Geo) {
        guard let url = Bundle.module.url(forResource: "city", withExtension: "bin"), let d = try? Data(contentsOf: url, options: .alwaysMapped), d.count > 12, d.prefix(4) == Data("CITY".utf8) else { return nil }
        self.geo = geo
        var blocks: [Block] = [], tiles: [Tile] = []
        d.withUnsafeBytes { b in
            func at<T>(_ o: Int, _: T.Type) -> T { b.loadUnaligned(fromByteOffset: o, as: T.self) }
            let n = Int(at(4, UInt32.self)), m = Int(at(8, UInt32.self)), start = 12 + n * 128
            guard b.count == start + m * 40 else { return }
            for i in 0..<n {
                let o = 12 + i * 128
                blocks.append(Block(root: Int32(at(o, UInt32.self)), add: Int(at(o + 4, UInt32.self)), base: String(decoding: b[(o + 8)..<(o + 128)].prefix { $0 != 0 }, as: UTF8.self)))
            }
            tiles.reserveCapacity(m)
            for i in 0..<m {
                let o = start + i * 40, geoid = at(o + 28, Float.self), level = b[o + 37]
                let c = Self.world([at(o, Double.self), at(o + 8, Double.self), at(o + 16, Double.self)], geoid: geoid, geo)
                tiles.append(Tile(centre: Vec3(Float(c.x), Float(c.y), Float(c.z)), radius: at(o + 24, Float.self), error: exp2f(Float(level) - 8), geoid: geoid, first: Int32(at(o + 32, UInt32.self)), parent: -1, count: b[o + 36], level: level, digit: b[o + 38], hasFile: b[o + 39] == 1))
            }
        }
        guard !tiles.isEmpty else { return nil }
        for i in tiles.indices { for k in tiles[i].children where tiles.indices.contains(Int(k)) { tiles[Int(k)].parent = Int32(i) } }
        self.blocks = blocks; self.tiles = tiles
    }

    /// The address says the way down the tree: .../Data/321/L15_3212.b3dm.
    func resource(_ i: Int32) -> Resource {
        var digits: [UInt8] = [], n = i
        while tiles[Int(n)].parent >= 0 { digits.append(tiles[Int(n)].digit); n = tiles[Int(n)].parent }
        let k = blocks.firstIndex { $0.root == n } ?? 0, b = blocks[k]
        guard !digits.isEmpty else { return Resource(path: "city/\(k)/root.b3dm", url: b.base + "root.b3dm") }
        digits.reverse()
        let name = String(decoding: digits, as: UTF8.self)
        var folders = "", left = Substring(name)
        while left.count > 3 { folders += left.prefix(3) + "/"; left = left.dropFirst(3) }
        let file = "\(folders)L\(digits.count + b.add)_\(name).b3dm"
        return Resource(path: "city/\(k)/\(file)", url: "\(b.base)Data/\(file)")
    }

    // MARK: from the Earth's centre to the world

    private static func world(_ p: SIMD3<Double>, geoid: Float, _ geo: Geo) -> SIMD3<Double> {
        let a = 6378137.0, e2 = 0.00669437999014, r = (p.x * p.x + p.y * p.y).squareRoot()
        var lat = atan2(p.z, r * (1 - e2)), h = 0.0
        for _ in 0..<5 {
            let s = sin(lat), n = a / (1 - e2 * s * s).squareRoot()
            h = r / cos(lat) - n
            lat = atan2(p.z, r * (1 - e2 * n / (n + h)))
        }
        let q = geo.local(lat * 180 / .pi, atan2(p.y, p.x) * 180 / .pi)
        return [q.x, q.y, h - Double(geoid)]
    }
    static func placement(_ c: SIMD3<Double>, geoid: Float, _ geo: Geo) -> (Vec3, float3x3) {
        let o = world(c, geoid: geoid, geo), d = 2.0
        func column(_ a: SIMD3<Double>) -> Vec3 {
            let v = (world(c + a * d, geoid: geoid, geo) - world(c - a * d, geoid: geoid, geo)) / (2 * d)
            return Vec3(Float(v.x), Float(v.y), Float(v.z))
        }
        return (Vec3(Float(o.x), Float(o.y), Float(o.z)), float3x3(column([1, 0, 0]), column([0, 1, 0]), column([0, 0, 1])))
    }
}
