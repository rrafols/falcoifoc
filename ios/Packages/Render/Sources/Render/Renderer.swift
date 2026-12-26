// Draws a Frame. Three passes, or four:
// 1. solid: ground, sea, aircraft, sky, several samples a pixel that never leave the tile memory;
// 2. clouds: at low resolution, reading the depth of 1;
// 3. air: 1 and 2 together, then shadows, smoke, tracers, lights, rain;
// 4. finish: only if `quality` < 1, or if the screen's format isn't ours: to the size of the screen.
// Before them, when something flies low, a tiny one with the shapes of the shadows.
import Core
import CoreGraphics
import Foundation
import Metal
import QuartzCore
import simd

/// A street lamp or any other light that stays where it is and shines at night.
public struct Lamp: Sendable {
    public var position: Vec3
    /// Linear, and radius of the glow in m.
    public var color: Vec3, size: Float
    public init(position: Vec3, color: Vec3 = [1, 0.7, 0.38], size: Float = 2.4) { self.position = position; self.color = color; self.size = size }
}

@MainActor public final class Renderer: SceneRenderer {
    public enum CloudStyle: Sendable {
        case none
        /// Three sheets: about a tenth of the time of the others.
        case flat
        /// With a volume, for phones; and with more steps and light, for computers and the fastest tablets.
        case light, full
    }

    /// 0.5...1: resolution of the 3D picture relative to the texture it goes to. Also less smoke, and flat clouds below 0.6.
    public var quality: Float = 1 { didSet { quality = min(1, max(0.3, quality)) } }
    /// nil = by `quality` and device.
    public var cloudStyle: CloudStyle?
    /// Where the layer of clouds begins, m above the sea. In the web game: level + 0.5 * (ceiling - level) of the battle.
    public var cloudBase: Float = 1900
    /// How far the wind has taken the clouds, m. nil = the renderer works it out from the wind; set it if the simulation has its own.
    public var cloudDrift: Vec2?
    /// 0..1, how cloudy; nil = by the weather.
    public var cloudCover: Float?
    /// No sea this near the middle (m), only rivers.
    public var inland: Float = 0
    /// In the menu: thinner air and fewer clouds, to see the place as well as its weather.
    public var preview = false
    /// Lights of towns.
    public var lamps: [Lamp] = [] { didSet { lampsChanged = true } }
    /// Lights that move, such as cars: only for the next frame.
    public var movingLamps: [Lamp] = []
    /// The clouds as they were last drawn: what they hide, and their shade.
    public private(set) var clouds = CloudField()

    /// Development: time of the GPU for each pass (`passTimes`, ms, median).
    public var measures = false { didSet { timer = measures ? PassTimer(device) : nil } }
    public var passTimes: [String: Double] { timer?.medians ?? [:] }
    public private(set) var stats = Stats()
    public struct Stats: Sendable {
        public var tiles = 0, triangles = 0, planesNear = 0, planesFar = 0, puffs = 0
        public var cpu: Double = 0
        /// Models on the GPU, bytes.
        public var modelMemory = 0
    }

    let device: MTLDevice
    private let pipelines: Pipelines, format: MTLPixelFormat, samples: Int
    private let store: ModelStore
    private let solidDepth: MTLDepthStencilState, testDepth: MTLDepthStencilState
    private let cloudMap: MTLTexture, dice: MTLTexture, noise: MTLTexture, shapes: MTLTexture, noVeil: MTLTexture
    /// The city from above where each building has come down, in the slot of its ruin.
    private let relief: MTLTexture
    private var reliefOf = [Int?](repeating: nil, count: Ruin.most)
    private let seaIndices: MTLBuffer, seaIndexCount: Int
    /// Two pictures under way, not three: the processor needs a fraction of a millisecond, and each one more is 17 ms between the thumb and the screen.
    private let inFlight = DispatchSemaphore(value: 2)
    private let memories: [FrameMemory]
    private var turn = 0
    private var targets: Targets?, veil: Veil?
    private var timer: PassTimer?

    // What goes on from one frame to the next.
    private var weather = Weather(), puffs = Puffs(), sea: SeaState, bolt = Bolt()
    private var clock: Float = 0, lastTime = -1.0, drift = Vec2.zero, swirl: Float = 0
    private var fallen = Vec3.zero, lastEye: Vec3?, moving = Vec3.zero
    private var spins: [Int: (angle: Float, far: Bool, seen: Int)] = [:]
    private var burning: [Int: Float] = [:]
    private var shownThings: [Int: GPUModel] = [:]
    private var scorched: [(at: Vec3, size: Float)] = []
    private var lastStrike: Vec3?, lastFlash: Float = 0
    private var lampBuffer: MTLBuffer?, lampMap: MTLTexture?, lampsChanged = false
    private var frameCount = 0

    // Used again in every frame, to save allocations.
    private struct Batch { var model: GPUModel; var far: Bool; var insts: [InstU] }
    private var batches: [Batch] = [], batchOf: [ObjectIdentifier: SIMD2<Int>] = [:], batchCount = 0
    /// Aircraft and pieces of them that are drawn with their holes, one by one.
    private struct Holed { var batch: Batch; var torn: Torn }
    private var holed: [Holed] = [], torn: [Int: Torn] = [:]
    private var streaks: [StreakV] = [], glows: [GlowV] = [], beams: [BeamV] = [], decals: [DecalV] = []
    private struct Caster { var model: GPUModel; var inst: InstU; var shape: ShapeU; var far: Bool }
    private var casters: [Caster] = []
    private struct Candidate { var model: GPUModel; var inst: InstU; var at: Vec3; var flies: Bool; var near: Float }
    private var candidates: [Candidate] = []
    private static let slots = 4 // each way

    /// `output`: pixel format of the texture that `draw` gets. `.bgra8Unorm` is the best: the last pass then draws straight into it.
    /// Compiles the shaders: call it once, or `load` not to stop the main thread.
    public convenience init(device: MTLDevice, pixelFormat: MTLPixelFormat, models: ModelSource) throws {
        let samples = Self.sampleCount(device)
        try self.init(device: device, pixelFormat: pixelFormat, models: models, pipelines: Pipelines(device: device, samples: samples, output: pixelFormat), samples: samples)
    }
    /// The same, with the slow part in the background.
    public static func load(device: MTLDevice, pixelFormat: MTLPixelFormat, models: ModelSource) async throws -> Renderer {
        let samples = sampleCount(device)
        let made = try await Task.detached(priority: .userInitiated) { Boxed(try Pipelines(device: device, samples: samples, output: pixelFormat)) }.value
        return try Renderer(device: device, pixelFormat: pixelFormat, models: models, pipelines: made.value, samples: samples)
    }
    private struct Boxed<T>: @unchecked Sendable { let value: T; init(_ v: T) { value = v } }

    /// One, where the depth of several samples can't be resolved.
    nonisolated private static func sampleCount(_ device: MTLDevice) -> Int {
        (device.supportsFamily(.apple3) || device.supportsFamily(.mac2)) && device.supportsTextureSampleCount(4) ? 4 : 1
    }

    private init(device: MTLDevice, pixelFormat: MTLPixelFormat, models: ModelSource, pipelines: Pipelines, samples: Int) throws {
        guard let queue = device.makeCommandQueue() else { throw RendererError.noMemory }
        self.device = device; self.pipelines = pipelines; self.samples = samples
        format = pixelFormat
        memories = (0..<3).map { _ in FrameMemory(device) }
        store = try ModelStore(device: device, source: models, queue: queue, squeeze: pipelines.squeeze)
        sea = try SeaState(device)

        func depth(_ compare: MTLCompareFunction, write: Bool) throws -> MTLDepthStencilState {
            let d = MTLDepthStencilDescriptor()
            d.depthCompareFunction = compare
            d.isDepthWriteEnabled = write
            guard let s = device.makeDepthStencilState(descriptor: d) else { throw RendererError.noMemory }
            return s
        }
        solidDepth = try depth(.greater, write: true)
        testDepth = try depth(.greaterEqual, write: false)

        func texture(_ format: MTLPixelFormat, _ w: Int, _ h: Int, _ d: Int = 1, usage: MTLTextureUsage = .shaderRead, _ mode: MTLStorageMode = .shared, label: String) throws -> MTLTexture {
            let t = MTLTextureDescriptor()
            t.textureType = d > 1 ? .type3D : .type2D
            t.pixelFormat = format
            (t.width, t.height, t.depth) = (w, h, d)
            t.usage = usage
            t.storageMode = mode
            guard let made = device.makeTexture(descriptor: t) else { throw RendererError.noMemory }
            made.label = label
            return made
        }
        let n = CloudField.size
        cloudMap = try texture(.rg8Unorm, n, n, label: "map of the clouds")
        cloudMap.replace(region: MTLRegionMake2D(0, 0, n, n), mipmapLevel: 0, withBytes: CloudField.map, bytesPerRow: n * 2)
        dice = try texture(.r8Unorm, 256, 256, label: "random numbers")
        var roll = Dice(2_463_534_242)
        let numbers = (0..<65536).map { _ in UInt8(roll.roll() * 256) }
        dice.replace(region: MTLRegionMake2D(0, 0, 256, 256), mipmapLevel: 0, withBytes: numbers, bytesPerRow: 256)
        noVeil = try texture(.rgba8Unorm, 1, 1, label: "no clouds")
        noVeil.replace(region: MTLRegionMake2D(0, 0, 1, 1), mipmapLevel: 0, withBytes: [0, 0, 0, 0] as [UInt8], bytesPerRow: 4)
        shapes = try texture(.r8Unorm, 1024, 1024, usage: [.shaderRead, .renderTarget], .private, label: "shapes of the shadows")
        let r = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .r16Float, width: 96, height: 96, mipmapped: false)
        r.textureType = .type2DArray
        r.arrayLength = Ruin.most
        r.usage = [.shaderRead, .renderTarget]
        r.storageMode = .private
        guard let heights = device.makeTexture(descriptor: r) else { throw RendererError.noMemory }
        heights.label = "roofs from above"
        relief = heights
        // Less than half the memory for phones; the finest frayed edges are a little softer.
        #if os(iOS)
        let cube = 96
        #else
        let cube = 128
        #endif
        noise = try texture(.rg8Unorm, cube, cube, cube, usage: [.shaderRead, .shaderWrite], .private, label: "shape of the clouds")
        guard let commands = queue.makeCommandBuffer(), let compute = commands.makeComputeCommandEncoder() else { throw RendererError.noMemory }
        compute.setComputePipelineState(pipelines.noise)
        compute.setTexture(noise, index: 0)
        compute.dispatchThreads(MTLSize(width: cube, height: cube, depth: cube), threadsPerThreadgroup: MTLSize(width: 4, height: 4, depth: 4))
        compute.endEncoding()
        commands.commit()
        commands.waitUntilCompleted() // a few ms, once

        let a = SeaState.across
        var indices: [UInt16] = []
        indices.reserveCapacity((a - 1) * (a - 1) * 6)
        for y in 0..<a - 1 {
            for x in 0..<a - 1 {
                let i = UInt16(y * a + x), j = i + UInt16(a)
                indices.append(contentsOf: [i, i + 1, j, i + 1, j + 1, j])
            }
        }
        guard let b = device.makeBuffer(bytes: indices, length: indices.count * 2, options: .storageModeShared) else { throw RendererError.noMemory }
        seaIndices = b
        seaIndexCount = indices.count
    }

    public func prepare(_ planes: [(PlaneID, Paint)]) async {
        await store.prepare(planes.map { .plane($0.0, $0.1) } + [.missile, .bomb])
    }

    public func repaint() { store.forgetOwn() }
    /// The holes of an aircraft, as they are drawn.
    public func marks(of p: PlaneInstance) -> [ChartMark] { p.hits.isEmpty ? [] : torn[p.id]?.marks(missing: p.missing) ?? [] }
    /// For the tests.
    func model(_ plane: PlaneID, _ paint: Paint) -> GPUModel? { store.model(.plane(plane, paint)) }

    /// Forgets smoke, weather and marks. By itself when the time of the frames goes back: another game.
    public func reset() {
        weather.reset(); puffs.reset(); sea.reset()
        scorched.removeAll(); spins.removeAll(); burning.removeAll(); shownThings.removeAll(); torn.removeAll()
        reliefOf = Array(repeating: nil, count: Ruin.most)
        lastEye = nil; lastStrike = nil; lastFlash = 0; lastTime = -1
    }

    // MARK: - A frame

    /// The caller commits `commands`; it must do so for each call, or the fourth waits for the first in vain.
    /// Doesn't call `terrain.update`: do it before.
    public func draw(_ frame: Frame, terrain: TerrainSource?, to texture: MTLTexture, commands: MTLCommandBuffer) {
        _ = inFlight.wait(timeout: .now() + 1)
        let started = CACurrentMediaTime()
        turn = (turn + 1) % memories.count
        let memory = memories[turn]
        memory.reset()
        let semaphore = inFlight
        let shot = timer?.shot(), timer = timer
        commands.addCompletedHandler { done in
            semaphore.signal()
            if let timer { timer.finished(shot, all: (done.gpuEndTime - done.gpuStartTime) * 1000) }
        }

        let scale = quality, w = max(16, Int((Float(texture.width) * scale).rounded())), h = max(16, Int((Float(texture.height) * scale).rounded()))
        let direct = w == texture.width && h == texture.height && !Self.encodes(format)
        if targets?.width != w || targets?.height != h || (targets?.mixed == nil) != direct {
            targets = try? Targets(device, width: w, height: h, samples: samples, mixed: !direct)
        }
        guard let targets else { return }

        var U = advance(frame, terrain: terrain, width: w, height: h)
        let style = chosenStyle()
        let cloudy = style != .none && clouds.cover > 0.01
        if cloudy { sizeVeil(style, &U) } else { U.cloud.0.w = 0 }
        gather(frame, terrain: terrain, U)
        let smoke = puffs.step(frame.dt, wind: weather.wind, camera: frame.camera, aspect: Float(w) / Float(h), memory: memory)
        stats.puffs = smoke?.count ?? 0

        guard let seaRoom = memory.room(F4.self, SeaState.uniformCount) else { return }
        sea.write(seaRoom.at, camera: frame.camera.position)
        guard let uniform = memory.copy([U]) else { return }

        let fallen = reliefs(commands, terrain)
        drawShapes(commands, memory, shot)
        drawSolid(commands, targets, terrain, frame.camera, uniform, (seaRoom.buffer, seaRoom.offset), fallen, memory, shot)
        if cloudy, let veil { drawClouds(commands, targets, veil, style, uniform, shot) }
        drawAir(commands, targets, direct ? texture : targets.mixed ?? texture, direct ? pipelines.airDirect : pipelines.air, cloudy ? veil : nil, frame, U, uniform, smoke, memory, shot)
        if !direct, let mixed = targets.mixed { finish(commands, mixed, texture, shot) }
        if frameCount % 30 == 0 { stats.modelMemory = store.bytes }
        stats.cpu = (CACurrentMediaTime() - started) * 1000
    }

    private static func encodes(_ f: MTLPixelFormat) -> Bool { f == .bgra8Unorm_srgb || f == .rgba8Unorm_srgb || f == .bgr10_xr_srgb || f == .bgra10_xr_srgb }

    private func chosenStyle() -> CloudStyle {
        if let cloudStyle { return cloudStyle }
        if quality < 0.6 { return .flat }
        #if os(iOS)
        return .light
        #else
        return .full
        #endif
    }
    private func sizeVeil(_ style: CloudStyle, _ U: inout FrameU) {
        let h = Float(targets?.height ?? 740), w = Float(targets?.width ?? 1600)
        let most: Float = style == .full ? 560 : style == .light ? 320 : 450
        // The dearest part of the picture: when less is wanted, fewer pixels of clouds too, not only of the rest.
        let tall = Int(max(120, min(style == .flat ? h * 0.7 : h / 2, style == .flat ? most : most * max(0.6, quality))).rounded()), wide = Int((Float(tall) * w / h).rounded())
        if veil?.width != wide || veil?.height != tall { veil = try? Veil(device, width: wide, height: tall) }
        U.veil = F4(Float(wide), Float(tall), style == .full ? 190 : 90, style == .full ? 0.008 : 0.015)
        U.cloudSun.w = style == .full ? 4 : 2
    }

    /// Moves on the weather, the clouds, the sea and what falls, and puts them in the uniforms.
    private func advance(_ frame: Frame, terrain: TerrainSource?, width: Int, height: Int) -> FrameU {
        if frame.time < lastTime - 0.001 { reset() }
        lastTime = frame.time
        frameCount += 1
        store.frame = frameCount
        let dt = min(max(frame.dt, 0), 0.25), eye = frame.camera.position
        clock = fmodf(clock + dt, 7200)
        weather.update(frame.conditions, dt: dt, clock: clock)
        puffs.limit = 0.35 + 0.65 * clamp((quality - 0.5) * 2, 0, 1)
        puffs.add(frame.puffs, ground: terrain)
        let l = weather.now, flash = weather.flash

        // Clouds.
        drift += Vec2(weather.wind.x, weather.wind.y) * dt
        let p = CloudField.period
        drift = Vec2(fmodf(drift.x, p), fmodf(drift.y, p))
        swirl = fmodf(swirl + dt, 3000)
        clouds.base = cloudBase
        clouds.cover = cloudCover ?? (preview ? min(l.heaps, 0.4 - 0.08 * l.cover) : l.heaps)
        clouds.drift = cloudDrift ?? drift

        // Lightning.
        if let strike = frame.conditions.strike, frame.conditions.flash > lastFlash + 0.15 || (lastStrike.map { distance($0, strike) > 1 } ?? true), frame.conditions.flash > 0.03 {
            bolt.strike(strike, camera: eye)
            lastStrike = strike
        }
        lastFlash = frame.conditions.flash

        sea.inland = inland
        sea.update(dt, camera: eye, ground: terrain, things: frame.ground, length: { (self.shownThings[$0.id]?.radius ?? 12) * 2 })
        for s in frame.sounds {
            let ground = terrain?.height(s.position.x, s.position.y)
            if s.kind == .splash { sea.splash(s.position, 9) }
            else if s.kind == .bomb || s.kind == .boom, let ground, s.position.z < ground + 8 {
                if ground < 0.35 { sea.splash(s.position, 12) } else {
                    scorched.append((Vec3(s.position.x, s.position.y, ground), s.kind == .bomb ? 13 : 9))
                    if scorched.count > 40 { scorched.removeFirst() }
                }
            }
        }

        var U = FrameU()
        let q = frame.camera.orientation, turn = float3x3(q.inverse), near: Float = 0.4
        let ty = tanf(frame.camera.fov / 2), tx = ty * Float(width) / Float(height)
        U.view = float4x4(F4(turn[0], 0), F4(turn[1], 0), F4(turn[2], 0), F4(0, 0, 0, 1))
        // Reversed and without an end: 1 at the near plane, 0 at infinity, precise everywhere as a float.
        U.viewProj = float4x4(F4(1 / tx, 0, 0, 0), F4(0, 1 / ty, 0, 0), F4(0, 0, 0, -1), F4(0, 0, near, 0)) * U.view
        U.proj = F4(1 / tx, 1 / ty, tx, ty)
        U.screen = F4(Float(width), Float(height), 1 / Float(width), 1 / Float(height))
        U.cam = F4(eye, clock)
        let fog = preview ? l.fog / (1 + l.fog / 1.6e-4) : l.fog
        U.atm = (F4(l.horizon, fog), F4(l.zenith, l.sun), F4(l.cloud, l.cover), F4(flash, l.snow, l.wet, l.waves), F4(l.day, l.glow.x, l.glow.y, l.glow.z), F4(l.from, inland))
        U.sun = F4(l.beam * 0.55 * l.light, Float(height) / (2 * ty))
        U.skyUp = F4(linear(0xdfe9f3) * 0.8 * (l.ambient + flash * 1.6), near)
        U.skyDown = F4(linear(0x8a8170) * 0.8 * (l.ambient + flash * 1.6), 1 - smoothstep(0.4, 0.7, l.day))

        // The colours of the clouds.
        let sun = l.beam * l.light, high = mix(mix(l.zenith, l.horizon, 0.45) * 0.95, l.cloud, l.cover * 0.6)
        let low = mix(l.horizon, l.cloud, l.cover) * (0.63 + 0.1 * (1 - l.day) + 0.2 * l.cover), white = sun.y * 0.42
        U.cloudSun = F4(sun, 2); U.cloudHigh = F4(high, 0); U.cloudLow = F4(low, 0)
        U.cloud = (F4(clouds.base, CloudField.thick, clouds.cover, clouds.cover > 0.01 ? 1 : 0), F4(clouds.drift.x, clouds.drift.y, swirl, 0), F4(Vec3(repeating: white) + low * 0.9, 0))

        // Rain and snow.
        if dt > 0 {
            moving = lastEye.map { (eye - $0) / dt } ?? .zero
            if !(length(moving) < 450) { moving = .zero } // the first frame, or a jump
            lastEye = eye
        }
        let box: Float = 56
        if preview { fallen += moving * dt }
        var fall = weather.wind * (preview ? 0.35 : 1)
        fall.z = -(9 + (1.6 - 9) * l.flakes)
        fallen += fall * dt
        fallen -= (fallen / box).rounded(.down) * box
        let s = (fallen - (eye - (eye / box).rounded(.down) * box)) / box
        let half = 0.006 + 0.016 * l.flakes, bright = (0.55 + 0.4 * l.flakes) * max(l.day, 0.12) + flash * 0.4, amount = l.fall * (preview ? 0.6 + 0.4 * l.flakes : 1)
        U.shift = F4(s - s.rounded(.down), half)
        U.streak = F4((fall - (preview ? .zero : moving)) * (0.013 - 0.0095 * l.flakes), 0.55 * 2 * ty / Float(height))
        U.rain = F4(bright, bright * 1.03, bright * 1.07, (0.42 + 0.5 * l.flakes) * min(1, amount * 1.4))
        U.fence = F4(frame.fence, clock, 0, 0)
        return U
    }

    // MARK: - What to draw

    private func instance(_ at: Vec3, _ q: Quat, eye: Vec3, scale: Vec3 = [1, 1, 1]) -> InstU {
        let m = float3x3(q), a = m[0] * scale.x, b = m[1] * scale.y, c = m[2] * scale.z, p = at - eye
        return InstU(row0: F4(a.x, b.x, c.x, p.x), row1: F4(a.y, b.y, c.y, p.y), row2: F4(a.z, b.z, c.z, p.z))
    }
    private func add(_ model: GPUModel, far: Bool, _ inst: InstU) {
        let far = far && model.far != nil, id = ObjectIdentifier(model)
        var at = batchOf[id] ?? SIMD2(-1, -1)
        if at[far ? 1 : 0] < 0 {
            if batchCount == batches.count { batches.append(Batch(model: model, far: far, insts: [])) }
            batches[batchCount].model = model
            batches[batchCount].far = far
            batches[batchCount].insts.removeAll(keepingCapacity: true)
            at[far ? 1 : 0] = batchCount
            batchOf[id] = at
            batchCount += 1
        }
        batches[at[far ? 1 : 0]].insts.append(inst)
    }

    private func gather(_ frame: Frame, terrain: TerrainSource?, _ U: FrameU) {
        batchOf.removeAll(keepingCapacity: true)
        batchCount = 0
        holed.removeAll(keepingCapacity: true)
        streaks.removeAll(keepingCapacity: true); glows.removeAll(keepingCapacity: true); beams.removeAll(keepingCapacity: true)
        decals.removeAll(keepingCapacity: true); casters.removeAll(keepingCapacity: true); candidates.removeAll(keepingCapacity: true)
        stats.planesNear = 0; stats.planesFar = 0
        let eye = frame.camera.position, forward = frame.camera.forward, right = frame.camera.right, up = frame.camera.up
        let sx = (1 + U.proj.z * U.proj.z).squareRoot(), sy = (1 + U.proj.w * U.proj.w).squareRoot()
        func seen(_ p: Vec3, _ r: Float) -> Bool {
            let v = p - eye, z = dot(v, forward)
            return z > -r && abs(dot(v, right)) - z * U.proj.z < r * sx && abs(dot(v, up)) - z * U.proj.w < r * sy
        }
        let l = weather.now, sun = l.from, night = U.skyDown.w, dt = min(max(frame.dt, 0), 0.1)
        func sunlight(_ p: Vec3) -> Float { 1 - 0.8 * clouds.shade(at: p, sun: sun) * min(1, l.sun * 2) }

        // Searchlights first: they light the aircraft.
        if night > 0 {
            for g in frame.ground where g.kind == .searchlight && g.damage < 1 {
                guard let aim = g.aim else { continue }
                // A place, or a direction.
                let lamp = g.position + Vec3(0, 0, 2), to = length(aim) < 1.5 ? aim : aim - lamp
                guard length(to) > 1e-3 else { continue }
                beams.append(BeamV(at: F4(lamp - eye, 3300), dir: F4(normalize(to), 0.018)))
                glows.append(GlowV(at: F4(lamp - eye, 2.5), color: F4(Vec3(0.8, 0.9, 1) * 0.9 * night, 1.5)))
            }
        }

        // Aircraft. New holes are made a few at a time, so that no picture waits for many.
        var budget = 3
        for p in frame.planes {
            let spec = p.plane.spec, ready = store.model(.plane(p.plane, p.paint)), size = ready?.radius ?? max(spec.span, spec.length) / 2, d = distance(p.position, eye)
            var s = spins[p.id] ?? (Float(p.id % 7), false, 0)
            let turning = p.damage >= 1 ? 0 : 0.25 + 0.75 * p.throttle
            s.angle = fmodf(s.angle + dt * (4 + 60 * turning), 2 * .pi)
            s.seen = frameCount
            // The simple version when it is small on the screen, with some slack so that it doesn't go back and forth.
            let pixels = size * U.sun.w / max(d, 1)
            s.far = s.far ? pixels < 34 : pixels < 28
            spins[p.id] = s
            var inst = ready != nil ? instance(p.position, p.orientation, eye: eye) : instance(p.position, p.orientation, eye: eye, scale: [spec.length, spec.span, spec.length * 0.2])
            inst.controls = F4(clamp(p.pitch, -1, 1), clamp(p.roll, -1, 1), clamp(p.yaw, -1, 1), s.angle)
            var lit: Float = 0
            for b in beams {
                let v = p.position - eye - b.at.xyz, far = dot(v, b.dir.xyz)
                if far > 0, far < 3300 { lit = max(lit, (1 - smoothstep(0.018, 0.03, length(v - b.dir.xyz * far) / far)) * (1 - 0.6 * far / 3300)) }
            }
            inst.light = F4(sunlight(p.position), clamp(p.damage, 0, 1), lit * night, turning)
            for m in p.missing { let n = GPUModel.number(m); inst.bits.x |= n < 2 ? 0b101 << UInt32(n) : 1 << UInt32(n) }
            for e in p.deadEngines where e >= 0 && e < 32 { inst.bits.y |= 1 << UInt32(e) }
            for c in p.burntCells where c >= 0 && c < 32 { inst.bits.z |= 1 << UInt32(c) }
            candidates.append(Candidate(model: ready ?? store.plane, inst: inst, at: p.position, flies: true, near: p.isPlayer ? 0 : d))
            if lit > 0.3 { glows.append(GlowV(at: F4(p.position - eye, spec.span * 0.9), color: F4(Vec3(0.75, 0.83, 1) * 0.045 * lit * night, 2))) }
            // From the cockpit too, for the drawing of the aircraft in the corner.
            if p.isPlayer, p.hidden, !p.hits.isEmpty, let skin = ready?.skin {
                let t = torn[p.id].flatMap { $0.skin === skin ? $0 : nil } ?? Torn(skin, p.plane)
                torn[p.id] = t
                t.seen = frameCount
                _ = t.update(p.hits, missing: p.missing, budget: &budget, device: device)
            }
            guard !p.hidden, seen(p.position, size) else { continue }
            // The simple version is in one piece.
            let far = s.far && ready?.far != nil && (inst.bits == .zero || pixels < 9)
            if !far, !p.hits.isEmpty, d < Torn.to, let ready, let skin = ready.skin {
                let key = p.owner ?? p.id, t = torn[key].flatMap { $0.skin === skin ? $0 : nil } ?? Torn(skin, p.plane)
                torn[key] = t
                t.seen = frameCount
                if t.update(p.hits, missing: p.missing, budget: &budget, device: device) { holed.append(Holed(batch: Batch(model: ready, far: false, insts: [inst]), torn: t)) } else { add(ready, far: false, inst) }
            } else { add(ready ?? store.plane, far: far, inst) }
            if far { stats.planesFar += 1 } else { stats.planesNear += 1 }
            // Navigation lights: red on the left, green on the right, white behind.
            if night > 0, p.damage < 1 {
                func light(_ at: Vec3, _ c: Vec3) { glows.append(GlowV(at: F4(p.position + p.orientation.act(at) - eye, 0.3), color: F4(c * night, 1.5))) }
                if !p.missing.contains(.wingL), !p.missing.contains(.tipL) { light([0, spec.span * 0.5, 0.05], [1, 0.05, 0.03]) }
                if !p.missing.contains(.wingR), !p.missing.contains(.tipR) { light([0, -spec.span * 0.5, 0.05], [0.04, 0.9, 0.25]) }
                if !p.missing.contains(.tail) { light([-spec.length * 0.55, 0, 0.4], [0.9, 0.9, 0.8]) }
            }
            // Flames of the boost.
            if p.boosting, p.damage < 1, let ready, d < 2500 {
                let back = p.orientation.act(Vec3(-1, 0, 0)), flicker = 0.85 + 0.15 * sinf(clock * 71 + Float(p.id))
                for (i, e) in ready.exhausts.enumerated() where !p.deadEngines.contains(i) {
                    let from = p.position + p.orientation.act(e), long = min(2.6, spec.length * 0.2) * flicker
                    streaks.append(StreakV(at: F4(from + back * long * 0.5 - eye, max(0.24, d * 0.0015)), axis: F4(-back, long), core: F4(1, 0.82, 0.5, 0.75), glow: F4(1, 0.35, 0.08, 0)))
                }
            }
        }
        if frameCount % 300 == 0 {
            spins = spins.filter { $0.value.seen > frameCount - 300 }
            torn = torn.filter { $0.value.seen > frameCount - 300 }
        }

        // Missiles, bombs, what has come off.
        for b in frame.bodies {
            guard seen(b.position, 25) else { continue }
            let d = distance(b.position, eye)
            var inst = instance(b.position, b.orientation, eye: eye)
            inst.light.x = sunlight(b.position)
            switch b.kind {
            case .missile:
                if let m = store.model(.missile) { add(m, far: false, inst) }
                let back = b.orientation.act(Vec3(-1, 0, 0)), at = b.position + back * 1.5 - eye
                streaks.append(StreakV(at: F4(at, max(0.22, d * 0.002)), axis: F4(-back, 1.5), core: F4(1, 0.93, 0.7, 1), glow: F4(1, 0.45, 0.1, 0)))
                glows.append(GlowV(at: F4(at, 1.7), color: F4(Vec3(1, 0.5, 0.16) * (0.3 + 0.4 * night), 1.5)))
            case .bomb: if let m = store.model(.bomb) { add(m, far: false, inst) }
            case .mount: if let m = store.model(.mount) { add(m, far: false, inst) }
            case .section(let plane, let section, let paint):
                // A wing takes its tip along. The piece turns round its own middle, which is where the body is.
                let n = GPUModel.number(section)
                inst.bits.w = n < 2 ? 0b101 << UInt32(n) : 1 << UInt32(n)
                inst.light.y = 0.45
                if let m = store.model(.plane(plane, paint)) {
                    let off = b.orientation.act(m.middles.count > n ? m.middles[n] : .zero)
                    inst.row0.w -= off.x; inst.row1.w -= off.y; inst.row2.w -= off.z
                    if let owner = b.owner, d < Torn.to, let t = torn[owner], t.skin === m.skin, t.buffer != nil {
                        t.seen = frameCount
                        holed.append(Holed(batch: Batch(model: m, far: false, insts: [inst]), torn: t))
                    } else { add(m, far: false, inst) }
                }
            }
        }

        // On the ground and at sea.
        for g in frame.ground {
            if let m = store.model(ModelKey(g), g.kind) { shownThings[g.id] = m }
            // A bridge that has just got a gap stays as it was until the new one is ready.
            let ready = shownThings[g.id], model = ready ?? store.thing, size = max(ready?.radius ?? 4, 1), d = distance(g.position, eye)
            if g.damage >= 1 { burning[g.id, default: 0] += dt } else { burning[g.id] = nil }
            guard d < 14000 else { continue }
            let q = Quat(angle: g.heading, axis: [0, 0, 1])
            var inst = instance(g.position, q, eye: eye, scale: ready == nil ? [5, 2, 2] : [1, 1, g.kind == .truck && g.damage >= 1 ? 0.7 : 1])
            inst.light = F4(sunlight(g.position), clamp(g.damage, 0, 1), 0, 0)
            if g.kind != .bridge(length: 0, gaps: []) { candidates.append(Candidate(model: model, inst: inst, at: g.position, flies: false, near: d)) }
            if seen(g.position, size) { add(model, far: size * U.sun.w / max(d, 1) < 30, inst) }
            if g.kind == .battery, let aim = g.aim, d < 4000 {
                // The gun in its pit: it turns, and its barrel rises and jumps back.
                let turn = Quat(angle: atan2f(aim.y, aim.x), axis: [0, 0, 1]), rise = turn * Quat(angle: -asinf(clamp(aim.z, -1, 1)), axis: [0, 1, 0])
                var mount = instance(g.position, turn, eye: eye), barrel = instance(g.position + Vec3(0, 0, 2) - rise.act([0.75 * g.kick, 0, 0]), rise, eye: eye)
                mount.light.x = inst.light.x; barrel.light.x = inst.light.x
                if let m = store.model(.carriage) { add(m, far: false, mount) }
                if let m = store.model(.barrel) { add(m, far: false, barrel) }
            }
            if let t = burning[g.id], g.kind != .positions {
                // The ground is black round it, and it glows for a minute.
                if g.position.z > 0.5, seen(g.position, size * 1.6) { decals.append(DecalV(at: F4(g.position - eye, size * 1.5), origin: F4(0, 0, 0, g.position.z - eye.z + 1.2), right: .zero, up: F4(0, 0, 0, 0.8), slot: F4(0, 0, 0, 1))) }
                let glow = (1 - smoothstep(40, 70, t)) * (0.12 + 0.4 * night) * (0.8 + 0.2 * sinf(clock * 13 + Float(g.id)))
                if glow > 0.01 { glows.append(GlowV(at: F4(g.position + Vec3(0, 0, size * 0.3) - eye, size * 1.6), color: F4(Vec3(1, 0.42, 0.1) * glow, 1))) }
            }
        }
        if shownThings.count > frame.ground.count + 64 { let ids = Set(frame.ground.map(\.id)); shownThings = shownThings.filter { ids.contains($0.key) } }
        for s in scorched where decals.count < 40 && distance(s.at, eye) < 5000 && seen(s.at, s.size) {
            decals.append(DecalV(at: F4(s.at - eye, s.size), origin: F4(0, 0, 0, s.at.z - eye.z + 5), right: .zero, up: F4(0, 0, 0, 0.75), slot: F4(0, 0, 0, 1)))
        }
        shadows(terrain, eye, U, seen)

        if night > 0 {
            for m in movingLamps where seen(m.position, m.size) {
                // A little nearer than they are, or the uneven streets of the 3D city would cover them.
                let to = eye - m.position, away = max(length(to), 1)
                glows.append(GlowV(at: F4(-to * (1 - min(0.5, 6 / away)), m.size), color: F4(m.color * night, 1.5)))
            }
        }

        // Bullets: a hot core in an amber or red glow.
        for t in frame.tracers {
            let d = distance(t.position, eye), speed = length(t.velocity)
            guard speed > 1 else { continue }
            streaks.append(StreakV(at: F4(t.position - eye, max(0.1, d * 0.0034)), axis: F4(t.velocity / speed, 9), core: F4(t.side == .nat ? Self.redCore : Self.amberCore, t.alpha * 0.95 / (1 + d / 2500)), glow: F4(t.side == .nat ? Self.redGlow : Self.amberGlow, 0)))
        }
    }
    private static let amberCore = linear(0xffe9a8), amberGlow = linear(0xff8a1c), redCore = linear(0xffc09a), redGlow = linear(0xf0301a)

    /// Of the nearest things that are low enough. Their shapes are drawn as the sun sees them, and then laid on the ground.
    private func shadows(_ terrain: TerrainSource?, _ eye: Vec3, _ U: FrameU, _ seen: (Vec3, Float) -> Bool) {
        guard let terrain else { return }
        let l = weather.now, sun = l.from, most = Self.slots * Self.slots
        let direct = (U.sun.x + U.sun.y + U.sun.z) * sun.z, around = U.skyUp.x + U.skyUp.y + U.skyUp.z, strong = direct / max(direct + around, 1e-4)
        guard strong > 0.03 else { return }
        candidates.sort { $0.near < $1.near }
        let right = normalize(cross(sun, Vec3(0.1, 1, 0))), up = cross(right, sun)
        for c in candidates where casters.count < most {
            guard c.near < (c.flies ? 3500 : 1500), let below = terrain.height(c.at.x, c.at.y) else { continue }
            let scaled = c.model === store.plane || c.model === store.thing, size = scaled ? 7 : c.model.radius
            var on = c.at, far: Float = 0
            if c.flies {
                guard c.at.z - below < 700 else { continue }
                // Where the ray from the sun meets the ground: twice is enough for slopes.
                var ground = max(below, 0)
                for _ in 0..<3 {
                    far = max(0, (c.at.z - ground) / sun.z)
                    on = c.at - sun * far
                    ground = max(terrain.height(on.x, on.y) ?? ground, 0)
                }
                on.z = ground
            }
            let soft = min(0.45, (0.08 + far * 0.014) / size), radius = (size * (1 + soft) / max(sun.z, 0.3)) * 1.1
            guard seen(on, radius) else { continue }
            let strength = strong * (1 - smoothstep(350, 700, far * sun.z)) * (1 - 0.7 * soft) * c.inst.light.x
            guard strength > 0.02 else { continue }
            let slot = casters.count, s = 1 / Float(Self.slots), low = max(below, 0)
            let half = size * 1.05
            // Not on itself: only what is clearly lower than it.
            let limit = c.flies && c.at.z - low > 5 ? max(low + 0.5, c.at.z - min(size * 0.6, 6)) : low + 1.1
            decals.append(DecalV(at: F4(on - eye, radius), origin: F4(c.at - eye, limit - eye.z), right: F4(right / half, soft), up: F4(up / half, strength), slot: F4(Float(slot % Self.slots) * s, Float(slot / Self.slots) * s, s, 0)))
            casters.append(Caster(model: c.model, inst: c.inst, shape: ShapeU(right: F4(right / half, 0), up: F4(up / half, 0)), far: c.near > 60))
        }
    }

    // MARK: - Ruins

    private static func ruin(_ r: Ruin, slot: Int, index: Int) -> RuinU { RuinU(hole: F4(r.at.x, r.at.y, r.radius, r.now), top: F4(r.top, r.seed, 0, 0), eye: F4(r.ground - 10, 0, 0, 0), me: [Int32(slot), Int32(index), 0, 0]) }

    /// Takes the roofs from above for the ones that have just begun to fall. Returns those that can be drawn.
    private func reliefs(_ commands: MTLCommandBuffer, _ terrain: TerrainSource?) -> [(ruin: Ruin, slot: Int)] {
        let all = (terrain?.ruins ?? []).prefix(Ruin.most)
        for (i, id) in reliefOf.enumerated() where id != nil && !all.contains(where: { $0.id == id }) { reliefOf[i] = nil }
        var out: [(ruin: Ruin, slot: Int)] = []
        for r in all {
            if let slot = reliefOf.firstIndex(of: r.id) { out.append((r, slot)); continue }
            guard let slot = reliefOf.firstIndex(of: nil), let pieces = terrain?.pieces(of: r), !pieces.isEmpty else { continue }
            let pass = MTLRenderPassDescriptor()
            pass.colorAttachments[0].texture = relief
            pass.colorAttachments[0].slice = slot
            pass.colorAttachments[0].loadAction = .clear
            pass.colorAttachments[0].storeAction = .store
            guard let e = commands.makeRenderCommandEncoder(descriptor: pass) else { continue }
            e.label = "roofs from above"
            e.setRenderPipelineState(pipelines.relief)
            e.setCullMode(.none)
            var u = Self.ruin(r, slot: slot, index: 0)
            e.setVertexBytes(&u, length: MemoryLayout<RuinU>.stride, index: 1)
            for p in pieces {
                var origin = F4(p.origin, 0)
                e.setVertexBuffer(p.vertices, offset: 0, index: 2)
                e.setVertexBytes(&origin, length: 16, index: 3)
                e.drawIndexedPrimitives(type: .triangle, indexCount: p.indexCount, indexType: .uint16, indexBuffer: p.indices, indexBufferOffset: 0)
            }
            e.endEncoding()
            reliefOf[slot] = r.id
            out.append((r, slot))
        }
        return out
    }

    // MARK: - Passes

    private typealias Place = (buffer: MTLBuffer, offset: Int)

    private func drawShapes(_ commands: MTLCommandBuffer, _ memory: FrameMemory, _ shot: PassTimer.Shot?) {
        guard !casters.isEmpty else { return }
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = shapes
        pass.colorAttachments[0].loadAction = .clear
        pass.colorAttachments[0].storeAction = .store
        shot?.watch(pass, "shapes")
        guard let e = commands.makeRenderCommandEncoder(descriptor: pass) else { return }
        e.label = "shapes"
        e.setRenderPipelineState(pipelines.shape)
        let size = 1024.0 / Double(Self.slots)
        for (i, c) in casters.enumerated() {
            guard let inst = memory.copy([c.inst]) else { continue }
            let mesh = c.far ? c.model.far ?? c.model.near : c.model.near
            var shape = c.shape
            e.setViewport(MTLViewport(originX: Double(i % Self.slots) * size, originY: Double(i / Self.slots) * size, width: size, height: size, znear: 0, zfar: 1))
            e.setVertexBytes(&shape, length: MemoryLayout<ShapeU>.stride, index: 1)
            e.setVertexBuffer(mesh.vertices, offset: 0, index: 2)
            e.setVertexBuffer(mesh.partOf, offset: 0, index: 3)
            e.setVertexBuffer(mesh.parts, offset: 0, index: 4)
            e.setVertexBuffer(inst.buffer, offset: inst.offset, index: 5)
            if mesh.solid > 0 { e.drawIndexedPrimitives(type: .triangle, indexCount: mesh.solid, indexType: .uint32, indexBuffer: mesh.indices, indexBufferOffset: 0) }
        }
        e.endEncoding()
    }

    private func drawSolid(_ commands: MTLCommandBuffer, _ t: Targets, _ terrain: TerrainSource?, _ camera: CameraState, _ uniform: Place, _ seaU: Place, _ fallen: [(ruin: Ruin, slot: Int)], _ memory: FrameMemory, _ shot: PassTimer.Shot?) {
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].loadAction = .clear
        pass.depthAttachment.loadAction = .clear
        pass.depthAttachment.clearDepth = 0
        if t.samples > 1 {
            pass.colorAttachments[0].texture = t.color
            pass.colorAttachments[0].resolveTexture = t.scene
            pass.colorAttachments[0].storeAction = .multisampleResolve
            pass.depthAttachment.texture = t.depth
            pass.depthAttachment.resolveTexture = t.sceneDepth
            pass.depthAttachment.depthResolveFilter = .sample0
            pass.depthAttachment.storeAction = .multisampleResolve
        } else {
            pass.colorAttachments[0].texture = t.scene
            pass.colorAttachments[0].storeAction = .store
            pass.depthAttachment.texture = t.sceneDepth
            pass.depthAttachment.storeAction = .store
        }
        shot?.watch(pass, "solid")
        guard let e = commands.makeRenderCommandEncoder(descriptor: pass) else { return }
        e.label = "solid"
        let night = 1 - smoothstep(0.4, 0.7, weather.now.day)
        e.setVertexBuffer(uniform.buffer, offset: uniform.offset, index: 0)
        e.setFragmentBuffer(uniform.buffer, offset: uniform.offset, index: 0)
        e.setVertexBuffer(seaU.buffer, offset: seaU.offset, index: 1)
        e.setFragmentBuffer(seaU.buffer, offset: seaU.offset, index: 1)
        e.setFragmentTexture(cloudMap, index: 1)
        e.setFragmentTexture(dice, index: 2)
        e.setDepthStencilState(solidDepth)
        e.setFrontFacing(.counterClockwise)
        e.setCullMode(.back)
        var triangles = 0

        _ = night > 0 ? lampsOnGPU() : nil
        e.setFragmentTexture(night > 0 ? lampMap ?? noVeil : noVeil, index: 3)
        // Aircraft first: where they hide the ground, it isn't worked out (on Apple's GPUs the order doesn't matter).
        for b in batches[..<batchCount] { triangles += drawModels(e, b, memory, clear: false) }

        e.setCullMode(.none)
        for h in holed { triangles += drawHoled(e, h, memory) }
        let city = terrain?.city ?? []
        if !city.isEmpty {
            e.setRenderPipelineState(pipelines.city)
            let ruins = RuinsU(holes: fallen.map { F4($0.ruin.at.x, $0.ruin.at.y, $0.ruin.radius, $0.ruin.now) }, tops: fallen.map { F4($0.ruin.top, $0.ruin.seed, 0, 0) }).packed
            e.setFragmentBytes(ruins, length: ruins.count * 16, index: 4)
            for piece in city {
                var u = TileU(origin: F4(piece.origin - camera.position, 1), uv: .zero, push: F4(min(22, 2.5 * piece.error), 0, 0, 0))
                e.setVertexBuffer(piece.vertices, offset: 0, index: 2)
                e.setVertexBytes(&u, length: MemoryLayout<TileU>.stride, index: 3)
                e.setFragmentTexture(piece.texture, index: 0)
                e.drawIndexedPrimitives(type: .triangle, indexCount: piece.indexCount, indexType: .uint16, indexBuffer: piece.indices, indexBufferOffset: 0)
                triangles += piece.indexCount / 3
            }
            if !fallen.isEmpty {
                e.setRenderPipelineState(pipelines.ruin)
                e.setFragmentTexture(relief, index: 0)
                for (i, f) in fallen.enumerated() where distance(Vec3(f.ruin.at.x, f.ruin.at.y, f.ruin.top), camera.position) < 9000 {
                    var u = Self.ruin(f.ruin, slot: f.slot, index: i)
                    e.setVertexBytes(&u, length: MemoryLayout<RuinU>.stride, index: 1)
                    e.setFragmentBytes(&u, length: MemoryLayout<RuinU>.stride, index: 1)
                    e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 60 * 22 * 6)
                }
                e.setVertexBuffer(seaU.buffer, offset: seaU.offset, index: 1)
                e.setFragmentBuffer(seaU.buffer, offset: seaU.offset, index: 1)
            }
        }
        if let tiles = terrain?.visible, !tiles.isEmpty {
            e.setRenderPipelineState(pipelines.terrain)
            for tile in tiles {
                var u = TileU(origin: F4(tile.origin - camera.position, tile.texture == nil ? 0 : 1), uv: F4(tile.uvScale.x, tile.uvScale.y, tile.uvOffset.x, tile.uvOffset.y), push: F4(city.isEmpty ? 0 : 28, 0, 0, 0))
                e.setVertexBuffer(tile.vertices, offset: 0, index: 2)
                e.setVertexBytes(&u, length: MemoryLayout<TileU>.stride, index: 3)
                e.setFragmentBytes(&u, length: MemoryLayout<TileU>.stride, index: 3)
                e.setFragmentTexture(tile.texture ?? store.blank, index: 0)
                e.drawIndexedPrimitives(type: .triangle, indexCount: tile.indexCount, indexType: .uint16, indexBuffer: tile.indices, indexBufferOffset: 0)
                triangles += tile.indexCount / 3
            }
            stats.tiles = tiles.count
        }
        if sea.any {
            e.setRenderPipelineState(pipelines.sea)
            e.setVertexTexture(sea.texture, index: 0)
            e.drawIndexedPrimitives(type: .triangle, indexCount: seaIndexCount, indexType: .uint16, indexBuffer: seaIndices, indexBufferOffset: 0)
            triangles += seaIndexCount / 3
        }
        // The sky, only where there is nothing.
        e.setDepthStencilState(testDepth)
        e.setRenderPipelineState(pipelines.sky)
        e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        // Glass and the discs of the propellers.
        e.setCullMode(.back)
        for b in batches[..<batchCount] { triangles += drawModels(e, b, memory, clear: true) }
        for h in holed { triangles += drawModels(e, h.batch, memory, clear: true) }
        e.endEncoding()
        stats.triangles = triangles
    }

    private func drawModels(_ e: MTLRenderCommandEncoder, _ b: Batch, _ memory: FrameMemory, clear: Bool) -> Int {
        let mesh = b.far ? b.model.far ?? b.model.near : b.model.near, count = clear ? mesh.clear : mesh.solid
        guard count > 0, let inst = memory.copy(b.insts) else { return 0 }
        e.setRenderPipelineState(clear ? pipelines.glass : pipelines.model)
        e.setVertexBuffer(mesh.vertices, offset: 0, index: 2)
        e.setVertexBuffer(mesh.partOf, offset: 0, index: 3)
        e.setVertexBuffer(mesh.parts, offset: 0, index: 4)
        e.setVertexBuffer(inst.buffer, offset: inst.offset, index: 5)
        e.setFragmentTexture(b.model.livery ?? store.blank, index: 0)
        e.drawIndexedPrimitives(type: .triangle, indexCount: count, indexType: .uint32, indexBuffer: mesh.indices, indexBufferOffset: clear ? mesh.solid * 4 : 0, instanceCount: b.insts.count)
        return count / 3 * b.insts.count
    }

    /// An aircraft without what lies inside its holes, seen from both sides, and what they uncover.
    private func drawHoled(_ e: MTLRenderCommandEncoder, _ h: Holed, _ memory: FrameMemory) -> Int {
        let mesh = h.batch.model.near
        guard mesh.solid > 0, let holes = h.torn.buffer, let inst = memory.copy(h.batch.insts) else { return 0 }
        e.setRenderPipelineState(pipelines.torn)
        e.setVertexBuffer(mesh.vertices, offset: 0, index: 2)
        e.setVertexBuffer(mesh.partOf, offset: 0, index: 3)
        e.setVertexBuffer(mesh.parts, offset: 0, index: 4)
        e.setVertexBuffer(inst.buffer, offset: inst.offset, index: 5)
        e.setVertexBuffer(holes, offset: 0, index: 6)
        e.setFragmentBuffer(holes, offset: Torn.parts * 8, index: 6)
        e.setFragmentTexture(h.batch.model.livery ?? store.blank, index: 0)
        e.drawIndexedPrimitives(type: .triangle, indexCount: mesh.solid, indexType: .uint32, indexBuffer: mesh.indices, indexBufferOffset: 0)
        guard h.torn.boneCount > 0, let bones = h.torn.bones, let parts = h.torn.boneParts else { return mesh.solid / 3 }
        e.setRenderPipelineState(pipelines.bones)
        e.setVertexBuffer(bones, offset: 0, index: 2)
        e.setVertexBuffer(parts, offset: 0, index: 3)
        e.setFragmentBytes(h.torn.tints, length: h.torn.tints.count * 16, index: 6)
        e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: h.torn.boneCount)
        return (mesh.solid + h.torn.boneCount) / 3
    }

    private func drawClouds(_ commands: MTLCommandBuffer, _ t: Targets, _ veil: Veil, _ style: CloudStyle, _ uniform: Place, _ shot: PassTimer.Shot?) {
        let pass = MTLRenderPassDescriptor()
        for (i, x) in [veil.color, veil.far].enumerated() {
            pass.colorAttachments[i].texture = x
            pass.colorAttachments[i].loadAction = .dontCare
            pass.colorAttachments[i].storeAction = .store
        }
        shot?.watch(pass, "clouds")
        guard let e = commands.makeRenderCommandEncoder(descriptor: pass) else { return }
        e.label = "clouds"
        e.setRenderPipelineState(style == .flat ? pipelines.flatClouds : pipelines.clouds)
        e.setFragmentBuffer(uniform.buffer, offset: uniform.offset, index: 0)
        e.setFragmentTexture(t.sceneDepth, index: 0)
        e.setFragmentTexture(cloudMap, index: 1)
        e.setFragmentTexture(noise, index: 3)
        e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        e.endEncoding()
    }

    private func drawAir(_ commands: MTLCommandBuffer, _ t: Targets, _ target: MTLTexture, _ p: Pipelines.Air, _ veil: Veil?, _ frame: Frame, _ U: FrameU, _ uniform: Place, _ smoke: (buffer: MTLBuffer, offset: Int, count: Int)?, _ memory: FrameMemory, _ shot: PassTimer.Shot?) {
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = target
        pass.colorAttachments[0].loadAction = .dontCare // all of it is drawn
        pass.colorAttachments[0].storeAction = .store
        shot?.watch(pass, "air")
        guard let e = commands.makeRenderCommandEncoder(descriptor: pass) else { return }
        e.label = "air"
        let color = veil?.color ?? noVeil, far = veil?.far ?? noVeil
        e.setVertexBuffer(uniform.buffer, offset: uniform.offset, index: 0)
        e.setFragmentBuffer(uniform.buffer, offset: uniform.offset, index: 0)
        e.setRenderPipelineState(p.join)
        e.setFragmentTexture(t.scene, index: 0)
        e.setFragmentTexture(t.sceneDepth, index: 1)
        e.setFragmentTexture(color, index: 2)
        e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)

        e.setVertexTexture(color, index: 0)
        e.setVertexTexture(far, index: 1)
        e.setFragmentTexture(color, index: 0)
        e.setFragmentTexture(far, index: 1)
        e.setFragmentTexture(t.sceneDepth, index: 2)
        e.setFragmentTexture(dice, index: 3)
        e.setFragmentTexture(shapes, index: 4)
        func quads<T>(_ state: MTLRenderPipelineState, _ values: [T], vertices: Int = 4) {
            guard let v = memory.copy(values) else { return }
            e.setRenderPipelineState(state)
            e.setVertexBuffer(v.buffer, offset: v.offset, index: 1)
            e.setFragmentBuffer(v.buffer, offset: v.offset, index: 1)
            e.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: vertices, instanceCount: values.count)
        }
        quads(p.decals, decals)
        if U.skyDown.w > 0, let lampBuffer = lampsOnGPU() {
            e.setRenderPipelineState(p.lamps)
            e.setVertexBuffer(lampBuffer, offset: 0, index: 1)
            e.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: lamps.count)
        }
        if let smoke {
            e.setRenderPipelineState(p.puffs)
            e.setVertexBuffer(smoke.buffer, offset: smoke.offset, index: 1)
            e.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: smoke.count)
        }
        if frame.fence > 0, abs(length(Vec2(U.cam.x, U.cam.y)) - frame.fence) < 860 {
            e.setRenderPipelineState(p.fence)
            e.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 194)
        }
        if weather.flash > 0.03, bolt.count > 0, frame.conditions.strike != nil, let v = memory.copy(bolt.points) {
            var at = F4(bolt.origin - frame.camera.position, min(1, weather.flash * 1.6))
            e.setRenderPipelineState(p.bolt)
            e.setVertexBuffer(v.buffer, offset: v.offset, index: 1)
            e.setVertexBytes(&at, length: 16, index: 2)
            e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: bolt.count)
        }
        quads(p.beams, beams, vertices: 50)
        quads(p.streaks, streaks)
        quads(p.glows, glows)
        let drops = Int(7000 * weather.now.fall * (quality < 0.6 ? 0.6 : 1))
        if drops > 140 {
            e.setRenderPipelineState(p.rain)
            e.drawPrimitives(type: .triangleStrip, vertexStart: 0, vertexCount: 4, instanceCount: drops)
        }
        e.endEncoding()
    }

    private func lampsOnGPU() -> MTLBuffer? {
        if lampsChanged {
            lampsChanged = false
            let v = lamps.map { GlowV(at: F4($0.position, $0.size), color: F4($0.color, 1)) }
            mapLamps()
            lampBuffer = v.isEmpty ? nil : device.makeBuffer(bytes: v, length: v.count * MemoryLayout<GlowV>.stride, options: .storageModeShared)
        }
        return lampBuffer
    }

    /// The lamps near the middle, one per cell of 20 m, for the light they throw on the streets and the walls.
    private func mapLamps() {
        guard !lamps.isEmpty else { lampMap = nil; return }
        let n = 400, cell: Float = 20, half = Float(n) * cell / 2
        var near = [SIMD4<Float16>](repeating: .zero, count: n * n)
        for l in lamps where l.position.z > -900 && l.size < 4 {
            let q = (Vec2(l.position.x, l.position.y) + half) / cell, c = q.rounded(.down)
            guard c.x >= 0, c.y >= 0, Int(c.x) < n, Int(c.y) < n else { continue }
            near[Int(c.y) * n + Int(c.x)] = SIMD4(Float16((q.x - c.x) * cell), Float16((q.y - c.y) * cell), Float16(l.position.z - 7), 1)
        }
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba16Float, width: n, height: n, mipmapped: false)
        d.storageMode = .shared
        // A new one: the GPU may still be reading the old one.
        guard let t = device.makeTexture(descriptor: d) else { return }
        t.replace(region: MTLRegionMake2D(0, 0, n, n), mipmapLevel: 0, withBytes: near, bytesPerRow: n * 8)
        lampMap = t
    }

    private func finish(_ commands: MTLCommandBuffer, _ from: MTLTexture, _ to: MTLTexture, _ shot: PassTimer.Shot?) {
        let pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = to
        pass.colorAttachments[0].loadAction = .dontCare
        pass.colorAttachments[0].storeAction = .store
        shot?.watch(pass, "finish")
        guard let e = commands.makeRenderCommandEncoder(descriptor: pass) else { return }
        e.label = "finish"
        var u = FinishU(size: F4(Float(from.width), Float(from.height), 1 / Float(from.width), 1 / Float(from.height)), linear: F4(Self.encodes(format) ? 1 : 0, from.width == to.width ? 1 : 0, 0, 0))
        e.setRenderPipelineState(pipelines.finish)
        e.setFragmentBytes(&u, length: MemoryLayout<FinishU>.stride, index: 0)
        e.setFragmentTexture(from, index: 0)
        e.drawPrimitives(type: .triangle, vertexStart: 0, vertexCount: 3)
        e.endEncoding()
    }
}
