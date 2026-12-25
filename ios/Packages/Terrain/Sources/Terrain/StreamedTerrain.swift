// The ground (combat/src/terrain/terrain.ts): a quadtree of Web Mercator tiles, finer where they look larger.
// Everything slow happens in background tasks; `update` only decides and hands over.
import Core
import CoreGraphics
import Foundation
import Metal
import os
import simd

@MainActor public final class StreamedTerrain: TerrainSource {
    public struct Options: Sendable {
        /// A pixel of a photo may cover this many pixels of the screen before a finer one is used.
        public var pixelsPerTexel: Float = 1.6
        /// Bytes of tiles on the GPU; above it, the unused go, and then detail is lowered.
        public var memory = 270_000_000
        /// Loads at the same time.
        public var loads = 16
        /// Finest zoom level; nil = the finest there is (18, or 17 for the old photos).
        public var maxZoom: Int?
        /// The city in 3D, where the battle has one, and bytes for it.
        public var city = true, cityMemory = 260_000_000
        public init() {}
    }
    public struct Stats: Sendable {
        public var visible = 0, triangles = 0, loaded = 0, loading = 0, bytes = 0, maxZoom = 0, requests = 0
    }

    public let geo: Geo
    public let battle: Battle
    public let cache: TerrainCache
    /// Lower when the device can't keep up: 0.5...1.
    public var detail: Float = 1

    public private(set) var visible: [TerrainTile] = []
    public let town: CityTiles?
    public var city: [CityPiece] { town?.visible ?? [] }
    public private(set) var progress: Float = 0
    public var isOffline: Bool { cache.isOffline }

    // MARK: tiles

    final class Node {
        enum State { case idle, loading, ready, failed }
        let id: TileID, slot: Int32
        unowned let parent: Node?
        var children: [Node]?
        var firstSlot: Int32 = -1
        var state = State.idle
        var lo: Vec3, hi: Vec3 // world
        let size: Float
        var tile: TerrainTile?, buffers: BuiltTile?
        /// Drawn as its children.
        var open = false
        /// There are no better photos below.
        var finest = false
        /// Always there: the area of the battle, for heights everywhere and for looking around quickly.
        var pinned = false
        var used = 0, wanted = -100
        var failures = 0, retryAt = 0.0
        var task: Task<Void, Never>?
        init(_ id: TileID, slot: Int32, parent: Node?, box: Layout.Box) {
            self.id = id; self.slot = slot; self.parent = parent
            size = Float(box.size)
            // Until its own heights are known, those of the tile above and some more.
            let more = parent == nil ? 0 : Float(box.size) * 0.05
            lo = Vec3(Float(box.lo.x), Float(box.lo.y), (parent?.lo.z ?? 0) - more)
            hi = Vec3(Float(box.hi.x), Float(box.hi.y), (parent?.hi.z ?? 3500) + more)
        }
        func distance(_ p: Vec3) -> Float { simd_length(simd_max(simd_max(lo - p, p - hi), .zero)) }
    }

    private struct View {
        var eye = Vec3.zero
        /// Looking inwards, through the eye.
        var planes: (Vec3, Vec3, Vec3, Vec3) = (.zero, .zero, .zero, .zero)
        func sees(_ n: Node) -> Bool {
            let c = (n.lo + n.hi) * 0.5 - eye, half = (n.hi - n.lo) * 0.5
            func out(_ p: Vec3) -> Bool { simd_dot(p, c) + simd_dot(simd_abs(p), half) < 0 }
            return !(out(planes.0) || out(planes.1) || out(planes.2) || out(planes.3))
        }
    }

    private struct Arrival: @unchecked Sendable { var node: Node; var result: Result<BuiltTile, Error> }

    private let options: Options
    private let device: MTLDevice
    private let builder: TileBuilder
    private let heights: HeightIndex
    private let maxZoom: Int
    private(set) var roots: [Node] = []
    private var pinned: [Node] = [], needed: [Node] = []
    private var indexBuffers: [Int: (MTLBuffer, Int)] = [:]
    private let inbox = OSAllocatedUnfairLock(uncheckedState: [Arrival]())

    private let roofs: RoofMap?
    private var fallen = Ruins()
    private var frame = 100
    private var lastTime = 0.0, lastEye: Vec3?, velocity = Vec3.zero
    private var view = View(), lod: Float = 2.5, economy: Float = 1
    private var want: [(node: Node, priority: Float)] = []
    private var loading: [Node] = []
    private var doomed: [Node] = [] // to be freed, the first last
    private var bytes = 0, loaded = 0, nextID: UInt64 = 1
    private var missing = 0 // visible tiles still too coarse

    /// `cache`: one shared by the whole app.
    public init(device: MTLDevice, battle: Battle, cache: TerrainCache, options: Options = Options()) {
        self.device = device
        self.battle = battle
        self.cache = cache
        self.options = options
        let old = battle.arcade.old == true, place = TerrainCache.place(battle)
        geo = Geo(battle)
        town = options.city && battle.arcade.city == true ? CityTiles(device: device, geo: geo, store: cache.store, memory: options.cityMemory) : nil
        roofs = town?.roofs
        let photos = Photos(store: cache.store, old: old, place: place)
        builder = TileBuilder(device: device, geo: geo, elevation: Elevation(store: cache.store, place: place), photos: photos)
        maxZoom = min(options.maxZoom ?? photos.maxZoom, photos.maxZoom)
        let range = Layout.rootRange(battle.centre)
        heights = HeightIndex(geo: geo, rootZoom: Layout.rootZoom, x: range.x, y: range.y)
        for seg in TileBuilder.segments {
            let i = TileBuilder.indices(seg)
            if let b = device.makeBuffer(bytes: i, length: i.count * 2, options: .storageModeShared) { indexBuffers[seg] = (b, i.count) }
        }
        roots = Layout.roots(battle.centre).map { Node($0, slot: heights.root($0.x, $0.y), parent: nil, box: Layout.box(geo, $0)) }
        pin()
        lastTime = Self.now
        pump()
    }
    /// With a cache of its own.
    public convenience init(device: MTLDevice, battle: Battle, cacheFolder: URL? = nil, cacheSize: Int = 400_000_000, options: Options = Options()) {
        self.init(device: device, battle: battle, cache: TerrainCache(folder: cacheFolder, size: cacheSize), options: options)
    }
    deinit { for n in loading { n.task?.cancel() } }

    private static var now: Double { ProcessInfo.processInfo.systemUptime }

    private func children(_ n: Node) -> [Node] {
        if let c = n.children { return c }
        n.firstSlot = heights.split(n.slot)
        let c = n.id.children.enumerated().map { Node($1, slot: n.firstSlot + Int32($0), parent: n, box: Layout.box(geo, $1)) }
        n.children = c
        return c
    }

    /// The tiles of the battle's area up to zoom 15, whatever the camera sees.
    private func pin() {
        let radius = Double(battle.arcade.radius) + 300
        let start = SIMD2(Double(battle.arcade.at.x), Double(battle.arcade.at.y))
        var open = roots
        while let n = open.popLast() {
            n.pinned = true
            pinned.append(n)
            let near = Layout.box(geo, n.id).distance(start)
            if n.id.z <= 13 || near < (n.id.z == 14 ? 3000 : 1200) { needed.append(n) }
            if n.id.z < min(15, maxZoom) { open += children(n).filter { Layout.box(geo, $0.id).distance() < radius } }
        }
        pinned.sort { $0.id.z < $1.id.z }
    }

    // MARK: every frame

    /// `viewport` in pixels of the 3D picture.
    public func update(camera: CameraState, viewport: CGSize) {
        frame += 1
        let now = Self.now, dt = Float(min(0.1, max(0.001, now - lastTime)))
        lastTime = now
        track(camera.position, dt)
        receive()

        let height = Float(max(1, viewport.height)), tanV = tan(camera.fov / 2), tanH = tanV * Float(max(1, viewport.width)) / height
        let f = camera.forward, r = camera.right, u = camera.up
        view.eye = camera.position
        view.planes = (f * tanH + r, f * tanH - r, f * tanV + u, f * tanV - u)
        // At this many times its size, a tile of 256 pixels is magnified as much as allowed.
        lod = min(max(height / 2 / tanV / (Float(Photos.size) * options.pixelsPerTexel), 1.2), 3.2) * detail * economy

        visible.removeAll(keepingCapacity: true)
        want.removeAll(keepingCapacity: true)
        missing = 0
        for n in roots {
            n.used = frame
            if n.state == .ready { visit(n) } else { request(n, 0) }
        }
        // Then what will be needed in a few seconds, after everything needed now.
        if simd_length(velocity) > 15 {
            let ahead = velocity * Self.lookAhead
            var there = view
            there.eye += ahead
            for n in roots { scout(n, there) }
        }
        town?.detail = detail
        town?.update(camera: camera, viewport: viewport)
        for n in loading where !n.pinned && frame - n.wanted > 20 { n.task?.cancel() }
        pump()
        measure()
        if frame % 30 == 0 { evict() }
        dropSome()
    }

    private static let lookAhead: Float = 3 // s
    /// Tiles that would be passed within this time (s) aren't worth fetching at the current speed.
    private static let usefulTime: Float = 1.2

    /// Finer than this there is nothing, or nothing to see.
    private func limit(_ n: Node) -> Int {
        if n.finest { return n.id.z }
        if n.id.z >= 15, n.state == .ready, n.hi.z < 0.05 { return n.id.z } // open sea
        if n.id.z >= 15, let roofs, hidden(n, roofs) { return n.id.z }
        return maxZoom
    }
    /// All of it below the city.
    private func hidden(_ n: Node, _ roofs: RoofMap) -> Bool {
        for j in 0..<4 { for i in 0..<4 {
            let k = Vec2(Float(i), Float(j)) / 3
            if !roofs.covers(n.lo.x + (n.hi.x - n.lo.x) * k.x, n.lo.y + (n.hi.y - n.lo.y) * k.y) { return false }
        } }
        return true
    }
    private func worthIt(_ n: Node) -> Bool { n.size * lod > simd_length(velocity) * Self.usefulTime }

    /// Only for tiles that are ready: draws the tile, or its children once all four are there.
    private func visit(_ n: Node) {
        n.used = frame
        guard view.sees(n) else { return }
        let d = n.distance(view.eye), reach = n.size * lod
        // Open a little longer than it takes to open, or tiles at the limit would flicker.
        if n.id.z < limit(n), d < (n.open ? reach * 1.12 : reach) {
            let kids = children(n)
            if kids.allSatisfy({ $0.state == .ready }) {
                n.open = true
                for k in kids { visit(k) }
                return
            }
            if worthIt(n) {
                for k in kids {
                    k.used = frame
                    if k.state != .ready {
                        if k.failures < 2 { missing += 1 }
                        request(k, k.distance(view.eye))
                    }
                }
            }
        }
        n.open = false
        if let t = n.tile { visible.append(t) }
    }

    private func scout(_ n: Node, _ there: View) {
        n.used = frame
        guard n.state == .ready, there.sees(n), n.id.z < limit(n), n.distance(there.eye) < n.size * lod, worthIt(n) else { return }
        for k in children(n) {
            k.used = frame
            if k.state == .ready { scout(k, there) } else { request(k, 1e7 + k.distance(there.eye)) }
        }
    }

    /// The most visibly coarse first.
    private func request(_ n: Node, _ distance: Float) {
        n.wanted = frame
        if n.state == .failed, lastTime > n.retryAt { n.state = .idle }
        if n.state == .idle { want.append((n, distance / n.size)) }
    }

    /// Smoothed; a jump (another camera) resets it.
    private func track(_ eye: Vec3, _ dt: Float) {
        defer { lastEye = eye }
        guard let lastEye else { return }
        let v = (eye - lastEye) / dt
        if simd_length(v) < 12_000 { velocity += (v - velocity) * (1 - exp(-dt * 4)) } else { velocity = .zero }
    }

    // MARK: loading

    private func pump() {
        // The battle's area, coarse to fine: between what is on screen at the start, and after it later.
        for n in pinned where n.state != .ready && n.state != .loading {
            if let p = n.parent, n.id.z > 13, p.state == .ready, p.hi.z < 0.05 { continue } // sea: the tile above will do
            request(n, n.size * (progress < 1 ? 0.3 + 0.2 * Float(n.id.z - Layout.rootZoom) : Float(n.id.z)))
        }
        guard !want.isEmpty, loading.count < options.loads else { return }
        want.sort { $0.priority < $1.priority }
        let full = bytes + loading.count * 450_000 > options.memory * 11 / 10
        for (n, _) in want where n.state == .idle {
            if loading.count >= options.loads { break }
            // Full: nothing more until there is room again, except what everything else stands on.
            if full, !(n.pinned && n.id.z <= 13), n.id.z > 10 { continue }
            load(n)
        }
        want.removeAll(keepingCapacity: true)
    }

    private func load(_ n: Node) {
        n.state = .loading
        n.wanted = frame
        loading.append(n)
        let box = Arrival(node: n, result: .failure(CancellationError()))
        n.task = Task.detached(priority: progress < 1 ? .userInitiated : .utility) { [builder, inbox, id = n.id] in
            var a = box
            do { a.result = .success(try await builder.build(id)) } catch { a.result = .failure(Task.isCancelled ? CancellationError() : error) }
            let done = a
            inbox.withLockUnchecked { $0.append(done) }
        }
    }

    private func receive() {
        let arrivals = inbox.withLockUnchecked { box in
            defer { box.removeAll(keepingCapacity: true) }
            return box
        }
        guard !arrivals.isEmpty else { return }
        for a in arrivals {
            let n = a.node
            n.task = nil
            switch a.result {
            case .success(let b): accept(n, b)
            case .failure(let e) where e is CancellationError: n.state = .idle
            case .failure:
                n.failures += 1
                n.state = .failed
                n.retryAt = lastTime + min(60, pow(2, Double(n.failures))) * Double.random(in: 0.8...1.2)
            }
        }
        loading.removeAll { $0.state != .loading }
    }

    private func accept(_ n: Node, _ b: BuiltTile) {
        var texture = b.texture, scale = Vec2(1, 1), offset = Vec2.zero
        if texture == nil, let p = n.parent, let t = p.tile, t.texture != nil {
            if n.id.z > 12 {
                // The photos end with the tile above: keep showing that one.
                p.finest = true
                n.state = .idle
                return
            }
            texture = t.texture
            scale = t.uvScale / 2
            offset = t.uvOffset + scale * Vec2(Float(n.id.x & 1), Float(n.id.y & 1))
        }
        guard let (indices, count) = indexBuffers[b.segments] else { return }
        n.lo = b.boundsMin; n.hi = b.boundsMax
        n.tile = TerrainTile(id: nextID, origin: b.origin, vertices: b.vertices, indices: indices, indexCount: count, texture: texture, uvScale: scale, uvOffset: offset, boundsMin: b.boundsMin, boundsMax: b.boundsMax)
        nextID += 1
        n.buffers = b
        n.state = .ready
        n.failures = 0
        n.used = frame
        bytes += b.bytes
        loaded += 1
        heights.set(n.slot, UnsafeRawPointer(b.vertices.contents()), segments: b.segments)
    }

    private func measure() {
        guard progress < 1, let here = zoom(0, 0), here >= Layout.rootZoom, roots.allSatisfy({ $0.state == .ready || $0.failures >= 2 }) else { return }
        // What can't be had doesn't hold up the start.
        let done = needed.reduce(0) { $0 + ($1.state == .ready || $1.failures >= 2 || ($1.parent.map { $0.state == .ready && $0.hi.z < 0.05 } ?? false) ? 1 : 0) }
        progress = max(progress, Float(done) / Float(needed.count + missing))
    }

    /// Loads without drawing, for a loading screen: until the start is ready, or `timeout` seconds. Returns whether it is.
    @discardableResult public func preload(timeout: Double = 30) async -> Bool {
        let end = Self.now + timeout
        while progress < 1, Self.now < end, !Task.isCancelled {
            lastTime = Self.now
            receive()
            pump()
            measure()
            try? await Task.sleep(for: .milliseconds(30))
        }
        return progress >= 1
    }

    // MARK: memory

    private func evict() {
        if bytes < options.memory * 7 / 10 { economy = min(1, economy * 1.02) }
        guard bytes > options.memory else { return }
        var old: [Node] = []
        func collect(_ n: Node) {
            for k in n.children ?? [] { collect(k) }
            if n.state == .ready, !n.pinned, n.used < frame - 60 { old.append(n) }
        }
        roots.forEach(collect)
        old.sort { ($0.used, -$0.id.z) < ($1.used, -$1.id.z) }
        // Leaves first; the rest next time.
        old.removeAll { $0.children?.contains { $0.state == .ready || $0.state == .loading } == true }
        doomed = old.reversed()
        // All of it in use: with less detail there will be some to spare.
        if old.isEmpty { economy = max(0.5, economy * 0.93) }
    }

    /// A few per frame, and their memory is given back in the background: that is slow.
    private func dropSome() {
        guard !doomed.isEmpty else { return }
        var freed: [BuiltTile] = []
        defer { if !freed.isEmpty { let f = freed; freed = []; Task.detached(priority: .utility) { withExtendedLifetime(f) {} } } }
        for _ in 0..<3 {
            guard let n = doomed.popLast() else { return }
            if bytes <= options.memory * 85 / 100 { doomed.removeAll(); return }
            if n.state == .ready, n.used < frame - 60, n.children?.contains(where: { $0.state == .ready || $0.state == .loading }) != true {
                if let b = n.buffers { freed.append(b) }
                drop(n)
            }
        }
    }

    /// When the system warns that memory is short: only what is on screen and the battle's area stay.
    public func releaseMemory() {
        func visitAll(_ n: Node) {
            for k in n.children ?? [] { visitAll(k) }
            let busy = n.children?.contains { $0.state == .ready || $0.state == .loading } == true
            if n.state == .ready, !n.pinned, !busy, n.used < frame - 3 { drop(n) }
        }
        roots.forEach(visitAll)
        builder.elevation.forgetAll()
        town?.releaseMemory()
    }

    private func drop(_ n: Node) {
        heights.set(n.slot, nil, segments: 0) // before its memory goes
        bytes -= n.buffers?.bytes ?? 0
        loaded -= 1
        n.tile = nil
        n.buffers = nil
        n.state = .idle
        n.open = false
        prune(n)
        if let p = n.parent { prune(p) }
    }
    /// Forgets children of which nothing is left.
    private func prune(_ n: Node) {
        guard let kids = n.children, kids.allSatisfy({ ($0.state == .idle || $0.state == .failed) && !$0.pinned && $0.children == nil && $0.used < frame - 3 }) else { return }
        heights.merge(n.slot)
        n.children = nil
        n.open = false
    }

    // MARK: buildings that come down

    public var ruins: [Ruin] { fallen.all }
    public func pieces(of ruin: Ruin) -> [CityPiece] { town?.pieces(at: ruin.at, ruin.radius) ?? [] }
    /// What has gone off, and the time since the last call. Returns the dust.
    public func collapse(_ blasts: [(at: Vec3, size: Float)], _ dt: Float, eye: Vec3) -> [Puff] {
        guard let roofs else { return [] }
        for b in blasts { _ = fallen.blast(b.at, b.size, ground: heights.lookup(b.at.x, b.at.y)?.height, roof: roofs.highest(Vec2(b.at.x, b.at.y), 6), viewer: eye) }
        if fallen.all.isEmpty { return [] }
        let dust = fallen.step(dt)
        roofs.set(fallen.all)
        return dust
    }
    /// The city as it was: another battle.
    public func rebuild() { fallen.clear(); roofs?.set([]) }

    // MARK: questions

    /// Of the ground, or of the roofs where there is a city.
    nonisolated public func height(_ x: Float, _ y: Float) -> Float? {
        guard let ground = heights.lookup(x, y)?.height else { return nil }
        return max(ground, roofs?.height(x, y) ?? ground)
    }
    /// Zoom level of the finest heights loaded there.
    nonisolated public func zoom(_ x: Float, _ y: Float) -> Int? { heights.lookup(x, y)?.zoom }

    public var stats: Stats {
        Stats(visible: visible.count, triangles: visible.reduce(0) { $0 + $1.indexCount / 3 }, loaded: loaded, loading: loading.count, bytes: bytes, maxZoom: roots.map(finestZoom).max() ?? 0, requests: cache.store.requests)
    }
    private func finestZoom(_ n: Node) -> Int { n.open ? (n.children ?? []).map(finestZoom).max() ?? n.id.z : n.id.z }

    nonisolated public func minimap(for battle: Battle) async -> CGImage? { await cache.minimap(for: battle) }
    nonisolated public func download(battle: Battle, detail: TerrainCache.Detail = .normal) -> AsyncThrowingStream<Double, Error> { cache.download(battle: battle, detail: detail) }
}
