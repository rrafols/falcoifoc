// Models on the GPU. They are made in the background, two at a time, and drawn as boxes until they are ready.
import Core
import CoreGraphics
import Foundation
import Metal
import simd

/// A model, merged into one mesh with a table of its parts.
final class GPUModel: @unchecked Sendable {
    struct Mesh {
        var vertices: MTLBuffer, partOf: MTLBuffer, indices: MTLBuffer, parts: MTLBuffer
        /// Opaque triangles first, then the see-through ones.
        var solid: Int, clear: Int
    }
    let near: Mesh, far: Mesh?
    let livery: MTLTexture?
    /// From the origin to the farthest vertex, m.
    let radius: Float
    let exhausts: [Vec3]
    /// Middle of each section, which a loose one turns round. A wing has its tip with it.
    let middles: [Vec3]
    /// Of aircraft that can have holes.
    let skin: Skin?
    let bytes: Int

    init(near: Mesh, far: Mesh?, livery: MTLTexture?, radius: Float, exhausts: [Vec3], middles: [Vec3] = [], skin: Skin? = nil) {
        self.skin = skin
        self.middles = middles
        self.near = near; self.far = far; self.livery = livery; self.radius = radius; self.exhausts = exhausts
        let all = [near, far].compactMap { $0 }.map { $0.vertices.length + $0.partOf.length + $0.indices.length }
        bytes = all.reduce(0, +) + (livery?.allocatedSize ?? 0)
    }

    static func make(_ model: Model, device: MTLDevice, queue: MTLCommandQueue, squeeze: MTLComputePipelineState, tears: Bool = false) -> GPUModel? {
        guard let near = mesh(model.parts, device) else { return nil }
        var r2: Float = 0.25
        var lo = [Vec3](repeating: Vec3(repeating: .infinity), count: 5), hi = [Vec3](repeating: Vec3(repeating: -.infinity), count: 5)
        for p in model.parts {
            for v in p.vertices {
                r2 = max(r2, v.px * v.px + v.py * v.py + v.pz * v.pz)
                guard let s = p.section else { continue }
                let n = number(s), at = Vec3(v.px, v.py, v.pz)
                for k in s == .tipL || s == .tipR ? [n, n - 2] : [n] { lo[k] = simd_min(lo[k], at); hi[k] = simd_max(hi[k], at) }
            }
        }
        let middles = zip(lo, hi).map { $0.x <= $1.x ? ($0 + $1) / 2 : .zero }
        return GPUModel(near: near, far: mesh(model.far, device), livery: model.livery.flatMap { texture($0, device, queue, squeeze) }, radius: r2.squareRoot(), exhausts: model.exhausts, middles: middles, skin: tears ? Skin(inOrder(model.parts)) : nil)
    }

    static func number(_ s: Section) -> Int { switch s { case .wingL: 0; case .wingR: 1; case .tipL: 2; case .tipR: 3; case .tail: 4 } }

    /// As they are in the table.
    private static func inOrder(_ parts: [ModelPart]) -> [ModelPart] {
        let parts = parts.filter { !$0.vertices.isEmpty && $0.indices.count >= 3 }
        return parts.filter { $0.opacity >= 0.99 } + parts.filter { $0.opacity < 0.99 }
    }
    private static func mesh(_ parts: [ModelPart], _ device: MTLDevice) -> Mesh? {
        let sorted = inOrder(parts)
        guard !sorted.isEmpty, sorted.count < 65536 else { return nil }
        var vertices: [ModelVertex] = [], partOf: [UInt16] = [], indices: [UInt32] = [], table: [PartU] = [], solid = 0
        vertices.reserveCapacity(sorted.reduce(0) { $0 + $1.vertices.count })
        indices.reserveCapacity(sorted.reduce(0) { $0 + $1.indices.count })
        for (i, p) in sorted.enumerated() {
            let base = UInt32(vertices.count), n = UInt32(p.vertices.count)
            vertices += p.vertices
            partOf += repeatElement(UInt16(i), count: p.vertices.count)
            for t in stride(from: 0, to: p.indices.count - 2, by: 3) {
                let (a, b, c) = (p.indices[t], p.indices[t + 1], p.indices[t + 2])
                if a < n && b < n && c < n { indices.append(base + a); indices.append(base + b); indices.append(base + c) }
            }
            if p.opacity >= 0.99 { solid = indices.count }
            let motion: Float, number: Float
            switch p.motion {
            case .fixed: (motion, number) = (0, 99)
            case .propeller(let i): (motion, number) = (1, Float(i))
            case .propellerDisc(let i): (motion, number) = (2, Float(i))
            case .elevator: (motion, number) = (3, 99)
            case .aileronL, .aileronR: (motion, number) = (4, 99)
            case .rudder: (motion, number) = (5, 99)
            case .cell(let i): (motion, number) = (6, Float(i))
            }
            let axis = length(p.axis) > 1e-4 ? normalize(p.axis) : Vec3(1, 0, 0)
            table.append(PartU(pivot: F4(p.pivot, motion), axis: F4(axis, p.maxAngle), color: F4(p.color, p.opacity), look: F4(p.roughness, p.metallic, p.textured ? 1 : 0, number),
                               ids: SIMD4<Int32>(p.section.map { Int32(number_($0)) } ?? 0, 0, 0, 0)))
        }
        guard !indices.isEmpty,
              let v = device.makeBuffer(bytes: vertices, length: vertices.count * MemoryLayout<ModelVertex>.stride, options: .storageModeShared),
              let o = device.makeBuffer(bytes: partOf, length: partOf.count * 2, options: .storageModeShared),
              let x = device.makeBuffer(bytes: indices, length: indices.count * 4, options: .storageModeShared),
              let t = device.makeBuffer(bytes: table, length: table.count * MemoryLayout<PartU>.stride, options: .storageModeShared) else { return nil }
        return Mesh(vertices: v, partOf: o, indices: x, parts: t, solid: solid, clear: indices.count - solid)
    }
    private static func number_(_ s: Section) -> Int { number(s) + 1 }

    /// Row 0 of the picture is at v = 0. Compressed to an eighth of the memory, but for the tiny palettes of the things on the ground.
    private static func texture(_ image: CGImage, _ device: MTLDevice, _ queue: MTLCommandQueue, _ squeeze: MTLComputePipelineState) -> MTLTexture? {
        let w = min(image.width, 4096), h = min(image.height, 4096), small = min(w, h) < 64
        guard let space = CGColorSpace(name: CGColorSpace.sRGB),
              let context = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue) else { return nil }
        context.interpolationQuality = .none
        context.draw(image, in: CGRect(x: 0, y: 0, width: w, height: h))
        guard let data = context.data else { return nil }
        // Neighbours on a palette have nothing to do with each other: no halvings.
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm_srgb, width: w, height: h, mipmapped: !small)
        d.storageMode = .shared
        d.usage = [.shaderRead, .renderTarget, .pixelFormatView]
        guard let t = device.makeTexture(descriptor: d) else { return nil }
        t.label = "livery"
        t.replace(region: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0, withBytes: data, bytesPerRow: context.bytesPerRow)
        guard !small, let commands = queue.makeCommandBuffer(), let blit = commands.makeBlitCommandEncoder() else { return t }
        blit.generateMipmaps(for: t)
        blit.endEncoding()
        let packed = device.supportsFamily(.apple2) ? pack(t, device, commands, squeeze) : nil
        commands.commit()
        commands.waitUntilCompleted() // in the background, and only there
        return packed ?? t
    }
    private static func pack(_ t: MTLTexture, _ device: MTLDevice, _ commands: MTLCommandBuffer, _ squeeze: MTLComputePipelineState) -> MTLTexture? {
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .etc2_rgb8_srgb, width: t.width, height: t.height, mipmapped: true)
        d.storageMode = .private
        d.usage = .shaderRead
        // The numbers as they are stored, not as light.
        guard let to = device.makeTexture(descriptor: d), let raw = t.makeTextureView(pixelFormat: .bgra8Unorm) else { return nil }
        to.label = "livery, compressed"
        let sizes = (0..<min(t.mipmapLevelCount, to.mipmapLevelCount)).map { l -> (w: Int, h: Int, bw: Int, bh: Int) in
            let w = max(1, t.width >> l), h = max(1, t.height >> l)
            return (w, h, (w + 3) / 4, (h + 3) / 4)
        }
        guard let blocks = device.makeBuffer(length: sizes.reduce(0) { $0 + $1.bw * $1.bh * 8 + 256 }, options: .storageModePrivate), let e = commands.makeComputeCommandEncoder() else { return nil }
        e.setComputePipelineState(squeeze)
        e.setTexture(raw, index: 0)
        var at = 0, starts: [Int] = []
        for (l, s) in sizes.enumerated() {
            var u = SIMD4<UInt32>(UInt32(s.w), UInt32(s.h), UInt32(s.bw), UInt32(l))
            e.setBytes(&u, length: 16, index: 0)
            e.setBuffer(blocks, offset: at, index: 1)
            e.dispatchThreads(MTLSize(width: s.bw, height: s.bh, depth: 1), threadsPerThreadgroup: MTLSize(width: 8, height: 8, depth: 1))
            starts.append(at)
            at = (at + s.bw * s.bh * 8 + 255) & ~255
        }
        e.endEncoding()
        guard let blit = commands.makeBlitCommandEncoder() else { return nil }
        for (l, s) in sizes.enumerated() {
            blit.copy(from: blocks, sourceOffset: starts[l], sourceBytesPerRow: s.bw * 8, sourceBytesPerImage: s.bw * s.bh * 8, sourceSize: MTLSize(width: s.w, height: s.h, depth: 1), to: to, destinationSlice: 0, destinationLevel: l, destinationOrigin: MTLOrigin(x: 0, y: 0, z: 0))
        }
        blit.endEncoding()
        return to
    }

    /// 1 m long, wide and high: scaled to the size of what is missing.
    static func placeholder(aircraft: Bool, _ device: MTLDevice) -> GPUModel? {
        func box(_ lo: Vec3, _ hi: Vec3) -> ([ModelVertex], [UInt32]) {
            var v: [ModelVertex] = [], x: [UInt32] = []
            for axis in 0..<3 {
                for s: Float in [-1, 1] {
                    var n = Vec3.zero
                    n[axis] = s
                    let a = (axis + 1) % 3, b = (axis + 2) % 3, base = UInt32(v.count)
                    for (i, j) in [(0, 0), (1, 0), (1, 1), (0, 1)] {
                        var p = Vec3.zero
                        p[axis] = s < 0 ? lo[axis] : hi[axis]
                        p[a] = i == 0 ? lo[a] : hi[a]
                        p[b] = j == 0 ? lo[b] : hi[b]
                        v.append(ModelVertex(position: p, normal: n, uv: .zero))
                    }
                    x += (s > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map { base + $0 }
                }
            }
            return (v, x)
        }
        let boxes: [(Vec3, Vec3)] = aircraft
            ? [([-0.5, -0.035, -0.5], [0.5, 0.035, 0.4]), ([-0.05, -0.5, -0.1], [0.15, 0.5, 0.05]), ([-0.5, -0.17, 0.1], [-0.4, 0.17, 0.2]), ([-0.5, -0.006, 0.1], [-0.4, 0.006, 1])]
            : [([-0.5, -0.5, 0], [0.5, 0.5, 1])]
        let parts = boxes.map { let (v, x) = box($0.0, $0.1); return ModelPart(vertices: v, indices: x, textured: false, color: [0.2, 0.21, 0.2]) }
        guard let mesh = mesh(parts, device) else { return nil }
        return GPUModel(near: mesh, far: nil, livery: nil, radius: 1, exhausts: [])
    }
}

enum ModelKey: Hashable, Sendable {
    case plane(PlaneID, Paint)
    case thing(Int, Side), parked(PlaneID, Side), bridge(Float, [Float], Side)
    case missile, bomb, carriage, barrel, mount

    init(_ g: GroundInstance) {
        let n: Int
        switch g.kind {
        case .truck: n = 0
        case .gun: n = 1
        case .boat: n = 2
        case .positions: n = 3
        case .ship: n = 4
        case .camp: n = 5
        case .airfield: n = 6
        case .station: n = 7
        case .searchlight: n = 8
        case .parked(let p): self = .parked(p, g.side); return
        case .bridge(let length, let gaps): self = .bridge(length, gaps, g.side); return
        case .suspension(let broken): n = broken ? 10 : 9
        case .battery: n = 11
        case .platform: n = 12
        }
        self = .thing(n, g.side)
    }
}

/// Asks the Models package for each model once, away from the main thread.
@MainActor final class ModelStore {
    private enum State { case loading(Task<GPUModel?, Never>), ready(GPUModel?) }
    private struct Entry { var state: State; var used: Int }
    private let device: MTLDevice, source: ModelSource, queue: MTLCommandQueue, squeeze: MTLComputePipelineState
    private var entries: [ModelKey: Entry] = [:]
    /// Two at a time: the rest of the cores are for the game.
    private let gate = Gate(2)
    let plane: GPUModel, thing: GPUModel
    let blank: MTLTexture
    /// Counts frames, to know what hasn't been used for long.
    var frame = 0
    private static let memory = 220_000_000

    init(device: MTLDevice, source: ModelSource, queue: MTLCommandQueue, squeeze: MTLComputePipelineState) throws {
        self.squeeze = squeeze; self.device = device; self.source = source; self.queue = queue
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: 1, height: 1, mipmapped: false)
        d.storageMode = .shared
        guard let p = GPUModel.placeholder(aircraft: true, device), let t = GPUModel.placeholder(aircraft: false, device), let b = device.makeTexture(descriptor: d) else { throw RendererError.noMemory }
        b.replace(region: MTLRegionMake2D(0, 0, 1, 1), mipmapLevel: 0, withBytes: [128, 128, 128, 255] as [UInt8], bytesPerRow: 4)
        plane = p; thing = t; blank = b
    }

    /// nil = not yet: draw a box. `kind` only for things on the ground.
    func model(_ key: ModelKey, _ kind: GroundInstance.Kind? = nil) -> GPUModel? {
        if let i = entries.index(forKey: key) {
            entries.values[i].used = frame
            if case .ready(let m) = entries.values[i].state { return m }
            return nil
        }
        start(key, kind)
        return nil
    }

    @discardableResult private func start(_ key: ModelKey, _ kind: GroundInstance.Kind? = nil) -> Task<GPUModel?, Never> {
        let device = device, source = source, queue = queue, gate = gate, squeeze = squeeze
        let task = Task.detached(priority: .userInitiated) { () -> GPUModel? in
            await gate.enter()
            let model: Model?
            switch key {
            case .plane(let id, let paint): model = source.model(id, paint: paint)
            case .thing(_, let side), .parked(_, let side), .bridge(_, _, let side): model = kind.map { source.model($0, side: side) }
            case .missile: model = source.missile()
            case .bomb: model = source.bomb()
            case .carriage: model = source.heavyGun().mount
            case .barrel: model = source.heavyGun().barrel
            case .mount: model = source.machineGun()
            }
            // Airships are of another make.
            var tears = false
            if case .plane(let id, _) = key { tears = id.spec.hull == nil }
            let made = model.flatMap { GPUModel.make($0, device: device, queue: queue, squeeze: squeeze, tears: tears) }
            await gate.leave()
            return made
        }
        entries[key] = Entry(state: .loading(task), used: frame)
        Task { [weak self] in
            let made = await task.value
            guard let self, self.entries[key] != nil else { return }
            self.entries[key]?.state = .ready(made)
            self.trim()
        }
        return task
    }

    /// The player's own paint has changed.
    func forgetOwn() { entries = entries.filter { if case .plane(_, let p) = $0.key { return p != .own && p != .mates }; return true } }

    /// Memory of all the models there are, bytes.
    var bytes: Int { entries.values.reduce(0) { if case .ready(let m?) = $1.state { return $0 + m.bytes }; return $0 } }

    func prepare(_ keys: [ModelKey]) async {
        var tasks: [(ModelKey, Task<GPUModel?, Never>)] = []
        for key in Set(keys) {
            if let e = entries[key] {
                entries[key]?.used = frame
                if case .loading(let t) = e.state { tasks.append((key, t)) }
            } else { tasks.append((key, start(key))) }
        }
        for (key, t) in tasks { let m = await t.value; entries[key]?.state = .ready(m) }
    }

    /// Drops what hasn't been seen for ten seconds, the oldest first, when there is too much.
    private func trim() {
        func size(_ e: Entry) -> Int { if case .ready(let m?) = e.state { return m.bytes }; return 0 }
        var total = entries.values.reduce(0) { $0 + size($1) }
        guard total > Self.memory else { return }
        for (key, e) in entries.sorted(by: { $0.value.used < $1.value.used }) where total > Self.memory && e.used < frame - 600 {
            if case .loading = e.state { continue }
            total -= size(e)
            entries[key] = nil
        }
    }
}

/// Lets a few in at a time, without blocking threads.
actor Gate {
    private var free: Int, waiting: [CheckedContinuation<Void, Never>] = []
    init(_ n: Int) { free = n }
    func enter() async {
        if free > 0 { free -= 1; return }
        await withCheckedContinuation { waiting.append($0) }
    }
    func leave() { if waiting.isEmpty { free += 1 } else { waiting.removeFirst().resume() } }
}
