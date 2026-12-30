// Joins the parts: settings and career, terrain, models, renderer, sound and the game that is being played.
import Audio
import Core
import CoreGraphics
import GameUI
import Metal
import Models
import Observation
import QuartzCore
import Render
import Sim
import Terrain
import UIKit
import simd

@MainActor @Observable final class AppModel {
    enum Stage { case title, menu, loading(GameChoice), playing, failed(String) }

    private(set) var stage = Stage.title
    private(set) var frame = Frame()
    private(set) var progress: Float = 0
    private(set) var offline = false
    private(set) var paused = false
    private(set) var offer: [UpgradeInfo]?
    private(set) var map: CGImage?
    private(set) var game: Game?
    private(set) var choice: GameChoice?

    let settings = GameSettings()
    let career = Career()
    let input: InputCollector
    @ObservationIgnored let device = MTLCreateSystemDefaultDevice()
    @ObservationIgnored private let haptics: Haptics
    @ObservationIgnored private let sound = SoundEngine()
    @ObservationIgnored private let cache = TerrainCache()
    @ObservationIgnored private var renderer: Renderer?
    @ObservationIgnored private var queue: MTLCommandQueue?
    @ObservationIgnored private var making: Task<Renderer, Error>?
    /// The player's own paint as the renderer has it.
    @ObservationIgnored private var shown: OwnPaint?
    @ObservationIgnored private var terrain: StreamedTerrain?
    @ObservationIgnored private var town: TownLights?
    @ObservationIgnored private var lampChanges = 0
    @ObservationIgnored private var recorder = Recorder()
    @ObservationIgnored private var shooting = false
    /// The photo mode or the replay, instead of the battle.
    private(set) var studio: Studio?
    var studioPlays = true { didSet { studio?.playing = studioPlays } }
    var photo: Photo?
    struct Photo: Identifiable { let id = UUID(); let image: UIImage }
    @ObservationIgnored private var loading: Task<Void, Never>?
    @ObservationIgnored private var last: CFTimeInterval = 0
    @ObservationIgnored private var auto = AutoQuality()
    #if DEBUG
    @ObservationIgnored private let trial = Trial()
    #endif

    var page: MenuPage {
        #if DEBUG
        trial.page ?? .battle
        #else
        .battle
        #endif
    }

    init() {
        input = InputCollector(settings: settings)
        haptics = Haptics(settings: settings)
        input.onPause = { [weak self] in
            guard let self else { return }
            if self.paused { self.resume() } else { self.pause() }
        }
    }

    func start() async {
        NotificationCenter.default.addObserver(forName: UIApplication.didReceiveMemoryWarningNotification, object: nil, queue: .main) { [weak self] _ in
            MainActor.assumeIsolated { self?.terrain?.releaseMemory() }
        }
        #if DEBUG
        if UserDefaults.standard.string(forKey: "paint") == "own" {
            career.paint = .own
            var o = career.own
            o.top = "#d8641f"; o.second = "#1c2128"; o.bottom = "#8ecbff"; o.bands = "#f2f1ea"; o.pattern = "blotches"; o.emblem = "falcon"; o.number = 27
            career.own = o
        }
        if let c = trial.choice { play(c) } else if trial.page != nil { stage = .menu }
        #endif
    }

    /// The renderer is made for the first battle: compiling its shaders takes a moment.
    private func makeRenderer() async throws -> Renderer {
        if let renderer { return renderer }
        if let making { return try await making.value }
        guard let device, let queue = device.makeCommandQueue() else { throw CocoaError(.featureUnsupported) }
        let task = Task { try await Renderer.load(device: device, pixelFormat: .bgra8Unorm, models: Hangar(fighterTexture: UIDevice.current.userInterfaceIdiom == .pad ? 2048 : 1024)) }
        making = task
        defer { making = nil }
        let r = try await task.value
        self.queue = queue
        renderer = r
        return r
    }

    /// An aircraft in its paint, in the air, for the menu.
    func picture(_ plane: PlaneID, _ paint: Paint, width w: Int, height h: Int) async -> UIImage? {
        guard case .menu = stage, w > 16, h > 16, let r = try? await makeRenderer(), !Task.isCancelled else { return nil }
        if paint == .own, shown != career.own { shown = career.own; r.repaint() }
        await r.prepare([(plane, paint)])
        guard case .menu = stage, !Task.isCancelled, let device, let queue else { return nil }
        let size = max(plane.spec.span, plane.spec.length), wide = Float(w) / Float(h), fov: Float = 0.5
        let at = Vec3(0, 0, 1500), from = simd_normalize(Vec3(0.62, 0.78, -0.06)), back = size * 0.4 / tanf(fov / 2) / min(1, wide * 0.72)
        var f = Frame()
        f.dt = 1 / 60
        f.camera.position = at + from * back
        let side = simd_normalize(simd_cross(Vec3(0, 0, 1), from))
        f.camera.orientation = Quat(simd_float3x3(side, simd_cross(from, side), from))
        f.camera.fov = fov
        var p = PlaneInstance(id: 1, plane: plane, side: .rep, paint: paint, position: at, orientation: Quat(angle: -0.55, axis: [1, 0, 0]), velocity: [90, 0, 0])
        p.isPlayer = true
        f.planes = [p]
        r.quality = 1; r.lamps = []; r.movingLamps = []; r.inland = 0
        r.reset()
        return await render(f, r, nil, device, queue, w, h)
    }

    // MARK: - From one screen to another

    var credits: String { "PNOA, CC BY 4.0 scne.es" + (terrain?.town == nil ? "" : " · 3D © ICGC") + (town == nil ? "" : " · © OpenStreetMap") }
    /// Missions of the campaign are flown once.
    var canRepeat: Bool { !(choice?.battle.hasPrefix("camp-") ?? true) }

    func play(_ c: GameChoice) {
        loading?.cancel()
        choice = c
        progress = 0
        paused = false
        offer = nil
        stage = .loading(c)
        // Another battle needs the memory of this one's ground.
        let battle = c.battle == "daily" ? career.daily.battle : GameData.battles.all.first { $0.id == c.battle } ?? GameData.battles.arenas[0]
        if terrain?.battle.id != battle.id { terrain = nil; map = nil }
        game = nil
        frame = Frame()
        loading = Task { await load(c, battle) }
    }

    private func load(_ c: GameChoice, _ battle: Battle) async {
        do {
            guard let device else { throw CocoaError(.featureUnsupported) }
            let ground = terrain ?? StreamedTerrain(device: device, battle: battle, cache: cache)
            terrain = ground
            let ready = Task { await ground.preload(timeout: 40) }
            let renderer = try await makeRenderer()
            let watching = Task {
                while !Task.isCancelled {
                    progress = ground.progress * 0.8
                    offline = ground.isOffline
                    try? await Task.sleep(for: .milliseconds(100))
                }
            }
            _ = await ready.value
            watching.cancel()
            guard !Task.isCancelled else { return }
            let game = Game(c, ground: ground, career: career)
            progress = 0.85
            // The buildings that fell the last time stand again.
            ground.rebuild()
            if shown != career.own { shown = career.own; renderer.repaint() }
            renderer.inland = battle.arcade.inland ?? 0
            await renderer.prepare(game.needed)
            guard !Task.isCancelled else { return }
            // The buildings that the first picture shows.
            if let town = ground.town {
                let first = game.advance(0, input: PlayerInput()), end = CACurrentMediaTime() + 20
                while !town.settled, CACurrentMediaTime() < end, !ground.isOffline, !Task.isCancelled {
                    ground.update(camera: first.camera, viewport: CGSize(width: 1600, height: 740))
                    progress = min(0.99, progress + 0.001)
                    try? await Task.sleep(for: .milliseconds(16))
                }
                guard !Task.isCancelled else { return }
            }
            // By day only if it is going to get dark.
            town = game.choice.time == .day && !c.passing ? nil : TownLights(game.battle)
            lampChanges = 0
            recorder = Recorder()
            studio = nil
            renderer.lamps = []; renderer.movingLamps = []
            progress = 1
            renderer.reset()
            input.reset()
            self.game = game
            last = 0
            frame = game.advance(0, input: PlayerInput())
            stage = .playing
            sound.resume()
            if map == nil {
                let m = await ground.minimap(for: battle)
                if terrain === ground { map = m }
            }
        } catch { if !Task.isCancelled { stage = .failed(error.localizedDescription) } }
    }

    /// From the title to the menu.
    func enter() { if case .title = stage { stage = .menu } }

    var hasReplay: Bool { recorder.clip != nil }
    func openPhoto() {
        guard let terrain else { return }
        studio = Studio(photo: frame, ground: terrain)
    }
    func openReplay() {
        guard let terrain, let clip = recorder.clip else { return }
        studioPlays = true
        studio = Studio(clip, ground: terrain)
        renderer?.reset()
    }
    func closeStudio() {
        if studio?.isReplay == true { renderer?.reset() }
        studio = nil
        last = 0
    }
    /// Takes the next picture that is drawn.
    func photograph() { shooting = true }

    func pause() {
        guard case .playing = stage, let game, game.result == nil, !paused else { return }
        paused = true
        game.paused = true
        sound.pause()
    }
    func resume() {
        paused = false
        game?.paused = false
        input.reset()
        last = 0
        sound.resume()
    }
    func restart() {
        guard let choice else { return }
        game?.leave()
        play(choice)
    }
    func leave() {
        if let game, game.result == nil { game.leave() }
        game = nil
        studio = nil
        paused = false
        offer = nil
        frame = Frame()
        stage = .menu
        sound.resume()
    }
    func choose(_ u: UpgradeInfo) {
        game?.choose(u)
        offer = nil
        input.reset()
    }

    // MARK: - Every frame

    func tick(_ now: CFTimeInterval, layer: CAMetalLayer) {
        sound.effectsVolume = settings.effectsVolume
        sound.musicVolume = settings.musicVolume
        if let studio, let renderer, let terrain, let queue {
            sound.update(nil)
            let dt = last == 0 ? 1.0 / 60 : min(0.1, now - last)
            last = now
            draw(studio.advance(Float(dt)), renderer, terrain, queue, layer, quality: 1)
            return
        }
        guard case .playing = stage, let game, let renderer, let terrain, let queue else {
            sound.update(nil)
            return
        }
        let dt = last == 0 ? 1.0 / 60 : min(0.1, now - last)
        last = now
        input.observe(frame)
        var i = input.take()
        #if DEBUG
        if trial.flies { i = trial.input(frame) }
        #endif
        var f = game.advance(Float(dt), input: i)
        #if DEBUG
        trial.bomb(&f, terrain)
        trial.riddle(&f)
        #endif
        if let me = f.planes.first(where: \.isPlayer) { f.hud.marks = renderer.marks(of: me) }
        f.puffs += terrain.collapse(f.blasts, f.dt, eye: f.camera.position)
        frame = f
        recorder.note(f)
        if game.result != nil { recorder.finish() }
        haptics.update(f, input: i)
        sound.update(f)
        if offer?.map(\.id) != game.offer?.map(\.id) { offer = game.offer }
        #if DEBUG
        if trial.flies, let first = offer?.first { choose(first) }
        trial.log(now, dt, renderer, terrain, f)
        #endif

        let q = auto.step(dt, chosen: settings.quality, idle: paused || game.offer != nil)
        draw(f, renderer, terrain, queue, layer, quality: q)
    }

    private func draw(_ f: Frame, _ renderer: Renderer, _ terrain: StreamedTerrain, _ queue: MTLCommandQueue, _ layer: CAMetalLayer, quality q: Float) {
        guard let game else { return }
        renderer.quality = q
        terrain.detail = 0.5 + 0.5 * q
        renderer.cloudBase = game.clouds.base
        renderer.cloudCover = game.clouds.cover
        renderer.cloudDrift = game.clouds.drift
        terrain.update(camera: f.camera, viewport: CGSize(width: layer.drawableSize.width * CGFloat(q), height: layer.drawableSize.height * CGFloat(q)))
        if let town {
            town.update(f.dt, eye: f.camera.position, height: terrain.height)
            if town.changes != lampChanges {
                lampChanges = town.changes
                renderer.lamps = town.lamps.map { Lamp(position: $0.position, color: $0.color, size: $0.size) }
            }
            renderer.movingLamps = town.cars.map { Lamp(position: $0.position, color: $0.color, size: $0.size) }
        }
        guard let drawable = layer.nextDrawable(), let commands = queue.makeCommandBuffer() else { return }
        renderer.draw(f, terrain: terrain, to: drawable.texture, commands: commands)
        commands.present(drawable)
        commands.commit()
        if shooting { shooting = false; take(f, renderer, terrain, queue, drawable.texture.width, drawable.texture.height) }
    }

    /// The same picture once more, into memory.
    private func take(_ f: Frame, _ renderer: Renderer, _ terrain: StreamedTerrain, _ queue: MTLCommandQueue, _ w: Int, _ h: Int) {
        guard let device else { return }
        var still = f
        still.dt = 0; still.puffs = []
        Task { if let image = await render(still, renderer, terrain, device, queue, w, h) { photo = Photo(image: image) } }
    }
    private func render(_ f: Frame, _ renderer: Renderer, _ terrain: StreamedTerrain?, _ device: MTLDevice, _ queue: MTLCommandQueue, _ w: Int, _ h: Int) async -> UIImage? {
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .bgra8Unorm, width: w, height: h, mipmapped: false)
        d.usage = [.renderTarget, .shaderRead]
        d.storageMode = .shared
        guard let target = device.makeTexture(descriptor: d), let commands = queue.makeCommandBuffer() else { return nil }
        renderer.draw(f, terrain: terrain, to: target, commands: commands)
        return await withCheckedContinuation { done in
          commands.addCompletedHandler { _ in
            var bytes = [UInt8](repeating: 0, count: w * h * 4)
            target.getBytes(&bytes, bytesPerRow: w * 4, from: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0)
            let info = CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
            guard let p = CGDataProvider(data: Data(bytes) as CFData), let c = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: info, provider: p, decode: nil, shouldInterpolate: false, intent: .defaultIntent) else { return done.resume(returning: nil) }
            done.resume(returning: UIImage(cgImage: c))
          }
          commands.commit()
        }
    }
}

/// Lowers the resolution when frames come late, and raises it again when there is time to spare.
struct AutoQuality {
    private var value: Float = 0.85, late: Float = 0, calm: Float = 0

    /// How hot the device is: before the system slows it down by itself, which would make it stutter, there is less to draw.
    private var most: Float {
        switch ProcessInfo.processInfo.thermalState {
        case .serious: 0.7
        case .critical: 0.55
        default: ProcessInfo.processInfo.isLowPowerModeEnabled ? 0.75 : 1
        }
    }

    mutating func step(_ dt: Double, chosen: Quality, idle: Bool) -> Float { min(most, wanted(dt, chosen: chosen, idle: idle)) }
    private mutating func wanted(_ dt: Double, chosen: Quality, idle: Bool) -> Float {
        switch chosen {
        case .high: return 1
        case .low: return 0.55
        case .auto: break
        }
        if idle { return value }
        // A single slow frame says nothing: what counts is a second or so of them.
        if dt > 1.0 / 52 { late += Float(dt); calm = 0 } else { late = max(0, late - Float(dt) * 0.5); calm += Float(dt) }
        if late > 0.8 { value = max(0.5, value - 0.1); late = 0; calm = -20 } else if calm > 8 { value = min(1, value + 0.05); calm = 0 }
        return value
    }
}
