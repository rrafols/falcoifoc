import Core
import CoreGraphics
import Metal
import Models
import RenderFakes
import Testing
import simd
@testable import Render

/// Draws into a picture in memory.
@MainActor final class Bench {
    let device: MTLDevice, queue: MTLCommandQueue, renderer: Renderer
    private(set) var target: MTLTexture
    var terrain: FakeTerrain?
    init(models: ModelSource = FakeModels(), missing: Bool = false, format: MTLPixelFormat = .bgra8Unorm) throws {
        device = try #require(MTLCreateSystemDefaultDevice())
        queue = try #require(device.makeCommandQueue())
        renderer = try Renderer(device: device, pixelFormat: format, models: models)
        terrain = FakeTerrain(device: device, queue: queue, missing: missing)
        target = try Self.picture(device, 640, 300, format)
    }
    static func picture(_ device: MTLDevice, _ w: Int, _ h: Int, _ format: MTLPixelFormat) throws -> MTLTexture {
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: format, width: w, height: h, mipmapped: false)
        d.usage = [.renderTarget, .shaderRead]
        d.storageMode = .shared
        return try #require(device.makeTexture(descriptor: d))
    }
    func resize(_ w: Int, _ h: Int) throws { target = try Self.picture(device, w, h, target.pixelFormat) }
    /// Without reading the pixels.
    func show(_ f: Frame) throws {
        let c = try #require(queue.makeCommandBuffer())
        renderer.draw(f, terrain: terrain, to: target, commands: c)
        c.commit()
        c.waitUntilCompleted()
    }
    /// The pixels, blue green red alpha.
    @discardableResult func draw(_ f: Frame) throws -> [UInt8] {
        let c = try #require(queue.makeCommandBuffer())
        renderer.draw(f, terrain: terrain, to: target, commands: c)
        c.commit()
        c.waitUntilCompleted()
        #expect(c.error == nil)
        var px = [UInt8](repeating: 0, count: target.width * target.height * 4)
        target.getBytes(&px, bytesPerRow: target.width * 4, from: MTLRegionMake2D(0, 0, target.width, target.height), mipmapLevel: 0)
        return px
    }
}

func spread(_ px: [UInt8]) -> Double {
    let v = stride(from: 1, to: px.count, by: 4).map { Double(px[$0]) }, m = v.reduce(0, +) / Double(v.count)
    return (v.reduce(0) { $0 + ($1 - m) * ($1 - m) } / Double(v.count)).squareRoot()
}
func difference(_ a: [UInt8], _ b: [UInt8]) -> Int { zip(a, b).reduce(0) { max($0, abs(Int($1.0) - Int($1.1))) } }

@MainActor func scene(_ i: Int = 0) -> Frame {
    var f = Frame()
    f.time = Double(i) / 60; f.dt = 1 / 60
    f.camera.position = [-1200, -600, 400]
    // Looking along +x, level: the camera looks along -z, its top is y.
    f.camera.orientation = Quat(simd_float3x3([0, -1, 0], [0, 0, 1], [-1, 0, 0]))
    f.planes = [PlaneInstance(id: 1, plane: .bf109, side: .nat, paint: .red, position: [-1175, -600, 399], orientation: Quat(angle: 0.6, axis: [0, 0, 1]), velocity: [80, 0, 0])]
    return f
}

@Test func sizesAreTheSameInTheShaders() throws {
    let device = try #require(MTLCreateSystemDefaultDevice()), queue = try #require(device.makeCommandQueue())
    let names = ["FrameU", "TileU", "PartU", "InstU", "ShapeU", "PuffV", "StreakV", "GlowV", "BeamV", "DecalV", "FinishU", "ModelV", "TerrainV", "RuinsU", "RuinU", "HoleU"]
    let here = [MemoryLayout<FrameU>.stride, MemoryLayout<TileU>.stride, MemoryLayout<PartU>.stride, MemoryLayout<InstU>.stride, MemoryLayout<ShapeU>.stride, MemoryLayout<PuffV>.stride, MemoryLayout<StreakV>.stride, MemoryLayout<GlowV>.stride, MemoryLayout<BeamV>.stride, MemoryLayout<DecalV>.stride, MemoryLayout<FinishU>.stride, MemoryLayout<ModelVertex>.stride, 32, RuinsU(holes: [], tops: []).packed.count * 16, MemoryLayout<RuinU>.stride, MemoryLayout<HoleU>.stride]
    let source = ShaderLibrary.source + "\nkernel void sizes(device uint *out [[buffer(0)]]) {\n" + names.enumerated().map { "out[\($0)] = sizeof(\($1));" }.joined(separator: "\n") + "\n}"
    let function = try #require(try device.makeLibrary(source: source, options: nil).makeFunction(name: "sizes"))
    let state = try device.makeComputePipelineState(function: function), out = try #require(device.makeBuffer(length: 256, options: .storageModeShared))
    let c = try #require(queue.makeCommandBuffer()), e = try #require(c.makeComputeCommandEncoder())
    e.setComputePipelineState(state)
    e.setBuffer(out, offset: 0, index: 0)
    e.dispatchThreads(MTLSize(width: 1, height: 1, depth: 1), threadsPerThreadgroup: MTLSize(width: 1, height: 1, depth: 1))
    e.endEncoding(); c.commit(); c.waitUntilCompleted()
    let there = out.contents().bindMemory(to: UInt32.self, capacity: names.count)
    for (i, n) in names.enumerated() { #expect(Int(there[i]) == here[i], "\(n)") }
}

@MainActor @Test func drawsInEveryWeather() async throws {
    let b = try Bench()
    await b.renderer.prepare([(.bf109, .red)])
    for w in WeatherID.allCases { for t in TimeOfDay.allCases {
        var f = scene()
        f.conditions = Conditions(weather: w, time: t)
        #expect(spread(try b.draw(f)) > 2, "\(w) \(t)")
    } }
}

@MainActor @Test func worksWithoutTerrainOrPhotos() throws {
    let bare = try Bench(missing: true)
    #expect(spread(try bare.draw(scene())) > 2)
    bare.terrain = nil
    #expect(spread(try bare.draw(scene(1))) > 2)
}

@MainActor @Test func slowModelsNeverStopThePicture() async throws {
    let b = try Bench(models: FakeModels(delay: 0.4))
    let began = Date(), first = try b.draw(scene())
    #expect(Date().timeIntervalSince(began) < 0.35)
    await b.renderer.prepare([(.bf109, .red)])
    #expect(difference(first, try b.draw(scene(1))) > 40) // the box has become an aircraft
}

@MainActor @Test func picturesDoNotDependOnWhatWasThere() throws {
    // Paused: the same frame twice is the same picture, or it would flicker.
    let b = try Bench()
    b.terrain?.update(camera: CameraState(), viewport: .zero)
    var f = scene()
    f.conditions.weather = .cloudy; f.planes = []
    try b.draw(f)
    f.dt = 0
    let one = try b.draw(f), two = try b.draw(f)
    #expect(difference(one, two) <= 1)
}

@MainActor @Test func sizeAndQualityChangeWhilePlaying() throws {
    for format in [MTLPixelFormat.bgra8Unorm, .bgra8Unorm_srgb] {
        let b = try Bench(format: format)
        for (i, (w, h, q)) in [(640, 300, 1), (300, 640, 1), (640, 300, 0.7), (641, 301, 0.5), (64, 64, 0.3), (640, 300, 1)].enumerated() {
            try b.resize(w, h)
            b.renderer.quality = Float(q)
            #expect(spread(try b.draw(scene(i))) > 2)
        }
    }
}

@MainActor @Test func everyAircraftAndThing() async throws {
    let b = try Bench(models: Hangar(fighterTexture: 256, largeTexture: 256))
    for (i, plane) in PlaneID.allCases.enumerated() {
        var f = scene(i)
        f.planes[0].plane = plane
        f.planes[0].missing = [.wingL, .tail]; f.planes[0].deadEngines = [0]; f.planes[0].burntCells = [1]; f.planes[0].damage = 0.7
        f.bodies = [.wingL, .wingR, .tipL, .tipR, .tail].enumerated().map { BodyInstance(kind: .section(plane, $1, .red), position: [-1170, -605 + Float($0) * 3, 402], orientation: Quat(angle: Float(i), axis: [1, 0, 0])) }
        try b.draw(f)
        await b.renderer.prepare([(plane, .red)])
        f.time += 0.01
        try b.draw(f)
        #expect(b.renderer.stats.planesNear + b.renderer.stats.planesFar == 1, "\(plane)")
    }
    // Fighter paint compressed, or this many would not fit.
    #expect(b.renderer.stats.modelMemory < 60_000_000)
}

/// The battery, the bridge, the gun in front of the eyes, and paint that changes.
@MainActor @Test func batteryAndOwnPaint() async throws {
    let before = OwnPaint.current
    defer { OwnPaint.current = before }
    let b = try Bench(models: Hangar(fighterTexture: 256, largeTexture: 256))
    let empty = { var f = scene(); f.planes = []; return f }()
    try b.draw(empty)
    let none = try b.draw(empty)
    for kind in [GroundInstance.Kind.battery, .platform, .suspension(broken: false), .suspension(broken: true)] {
        var f = empty
        f.ground = [GroundInstance(id: 9, kind: kind, side: .rep, position: [-1175, -600, 396], heading: 0.4, aim: [0.6, 0.2, 0.7])]
        try b.draw(f)
        var px = none
        for _ in 0..<60 { try await Task.sleep(for: .milliseconds(50)); px = try b.draw(f); if difference(px, none) > 40 { break } }
        #expect(difference(px, none) > 40, "\(kind)")
    }
    var o = GameData.own.first
    o.top = "#b3241d"; o.bottom = "#b3241d"; o.second = "#b3241d"; OwnPaint.current = o
    b.renderer.repaint()
    await b.renderer.prepare([(.bf109, .own)])
    var f = scene(); f.planes[0].paint = .own
    func changed(_ a: [UInt8], _ b: [UInt8]) -> Int { zip(a, b).reduce(0) { $0 + (abs(Int($1.0) - Int($1.1)) > 30 ? 1 : 0) } }
    try b.draw(f)
    let red = try b.draw(f), noise = changed(red, try b.draw(f))
    o.top = "#8ecbff"; o.bottom = "#8ecbff"; o.second = "#8ecbff"; OwnPaint.current = o
    let still = changed(red, try b.draw(f)) // not made again yet
    b.renderer.repaint()
    await b.renderer.prepare([(.bf109, .own)])
    let blue = changed(red, try b.draw(f))
    #expect(blue > 1000 && blue > (noise + still) * 4, "\(noise) \(still) \(blue)")
}

@MainActor @Test func smokeHasALimit() throws {
    let b = try Bench()
    for i in 0..<20 {
        var f = scene(i)
        f.puffs = (0..<1500).map { Puff(position: [-1150 + Float($0 % 40), -600, 400], size: 6, grow: 4, life: 5, color: [0.1, 0.1, 0.1], alpha: 0.9) }
        try b.draw(f)
    }
    #expect(b.renderer.stats.puffs > 500 && b.renderer.stats.puffs < 8000)
    // A new fight starts without the old smoke.
    try b.draw(scene())
    #expect(b.renderer.stats.puffs == 0)
}

@Test func cloudsHide() {
    let c = CloudField(base: 1000, cover: 0.8)
    #expect(c.density(at: [0, 0, 900]) == 0 && c.density(at: [0, 0, 2000]) == 0)
    var thick: Vec3?
    for i in 0..<400 where thick == nil { let p = Vec3(Float(i % 20) * 600, Float(i / 20) * 600, 1350); if c.density(at: p) > 0.6 { thick = p } }
    guard let p = thick else { Issue.record("no clouds"); return }
    #expect(c.hides(p + [900, 0, 0], from: p - [900, 0, 0]))
    #expect(!CloudField(base: 1000, cover: 0).hides(p + [900, 0, 0], from: p - [900, 0, 0]))
    // The wind takes them along.
    var moved = c; moved.drift = [500, 0]
    #expect(abs(moved.density(at: p + [500, 0, 0]) - c.density(at: p)) < 0.01)
}
