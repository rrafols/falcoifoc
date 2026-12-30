// Why strings, compiled at the start: `swift build` only copies .metal files (it has no rule to compile them), and Xcode
// compiles them only where the Metal toolchain, a separate download, is installed. A source string works the same with both,
// on iOS and macOS, and can't be missing from a bundle. The system keeps the compiled result between launches.
import Metal

enum ShaderLibrary {
    static let source = [commonMSL, groundMSL, modelsMSL, cloudsMSL, airMSL, squeezeMSL].joined(separator: "\n")

    static func make(_ device: MTLDevice) throws -> MTLLibrary {
        let options = MTLCompileOptions()
        options.languageVersion = .version3_1
        return try device.makeLibrary(source: source, options: options)
    }
}

enum Blend {
    case none, over, add, darken, highest
    func apply(_ a: MTLRenderPipelineColorAttachmentDescriptor) {
        guard self != .none else { return }
        a.isBlendingEnabled = true
        a.rgbBlendOperation = .add
        a.alphaBlendOperation = .add
        a.sourceAlphaBlendFactor = .zero
        a.destinationAlphaBlendFactor = .one
        switch self {
        case .none: break
        case .over: a.sourceRGBBlendFactor = .sourceAlpha; a.destinationRGBBlendFactor = .oneMinusSourceAlpha
        case .add: a.sourceRGBBlendFactor = .one; a.destinationRGBBlendFactor = .one
        case .highest: a.rgbBlendOperation = .max; a.sourceRGBBlendFactor = .one; a.destinationRGBBlendFactor = .one
        case .darken: a.sourceRGBBlendFactor = .zero; a.destinationRGBBlendFactor = .oneMinusSourceAlpha
        }
    }
}

/// All the pipelines, made once.
struct Pipelines {
    let terrain, city, sea, sky, model, glass, torn, bones: MTLRenderPipelineState
    let shape, ruin, relief: MTLRenderPipelineState
    let clouds, flatClouds: MTLRenderPipelineState
    /// The last pass draws into our own picture or straight into the drawable, whose format may differ.
    let air, airDirect: Air
    let finish: MTLRenderPipelineState
    let noise, squeeze: MTLComputePipelineState

    struct Air { let join, puffs, streaks, glows, lamps, beams, rain, bolt, decals, fence: MTLRenderPipelineState }

    init(device: MTLDevice, samples: Int, output: MTLPixelFormat) throws {
        let library = try ShaderLibrary.make(device)
        func function(_ name: String) throws -> MTLFunction {
            guard let f = library.makeFunction(name: name) else { throw RendererError.missingFunction(name) }
            return f
        }
        func make(_ vertex: String, _ fragment: MTLFunction, _ formats: [MTLPixelFormat], samples: Int = 1, depth: Bool = false, _ blend: Blend = .none) throws -> MTLRenderPipelineState {
            let d = MTLRenderPipelineDescriptor()
            d.label = fragment.name
            d.vertexFunction = try function(vertex)
            d.fragmentFunction = fragment
            d.rasterSampleCount = samples
            for (i, f) in formats.enumerated() { d.colorAttachments[i].pixelFormat = f }
            blend.apply(d.colorAttachments[0])
            if depth { d.depthAttachmentPixelFormat = .depth32Float }
            return try device.makeRenderPipelineState(descriptor: d)
        }
        func solid(_ v: String, _ f: String, _ b: Blend = .none) throws -> MTLRenderPipelineState {
            try make(v, function(f), [Targets.sceneFormat], samples: samples, depth: true, b)
        }
        terrain = try solid("terrainVertex", "terrainFragment")
        city = try solid("cityVertex", "cityFragment")
        ruin = try solid("ruinVertex", "ruinFragment")
        relief = try make("reliefVertex", function("reliefFragment"), [.r16Float], .highest)
        sea = try solid("seaVertex", "seaFragment")
        sky = try solid("fullVertex", "skyFragment")
        model = try solid("modelVertex", "modelFragment")
        glass = try solid("modelVertex", "modelFragment", .over)
        torn = try solid("tornVertex", "tornFragment")
        bones = try solid("modelVertex", "boneFragment")
        shape = try make("shapeVertex", function("shapeFragment"), [.r8Unorm])
        func cloud(_ flat: Bool) throws -> MTLRenderPipelineState {
            let c = MTLFunctionConstantValues()
            var v = flat
            c.setConstantValue(&v, type: .bool, index: 0)
            return try make("fullVertex", library.makeFunction(name: "cloudFragment", constantValues: c), [Targets.veilFormat, Targets.farFormat])
        }
        clouds = try cloud(false)
        flatClouds = try cloud(true)
        func airs(_ f: MTLPixelFormat) throws -> Air {
            Air(join: try make("fullVertex", function("joinFragment"), [f]),
                puffs: try make("puffVertex", function("puffFragment"), [f], .over),
                streaks: try make("streakVertex", function("streakFragment"), [f], .over),
                glows: try make("glowVertex", function("glowFragment"), [f], .add),
                lamps: try make("lampVertex", function("glowFragment"), [f], .add),
                beams: try make("beamVertex", function("beamFragment"), [f], .add),
                rain: try make("rainVertex", function("rainFragment"), [f], .over),
                bolt: try make("boltVertex", function("boltFragment"), [f], .add),
                decals: try make("decalVertex", function("decalFragment"), [f], .darken),
                fence: try make("fenceVertex", function("fenceFragment"), [f], .over))
        }
        air = try airs(Targets.sceneFormat)
        airDirect = output == Targets.sceneFormat ? air : try airs(output)
        finish = try make("fullVertex", function("finishFragment"), [output])
        noise = try device.makeComputePipelineState(function: function("cloudNoise"))
        squeeze = try device.makeComputePipelineState(function: function("squeeze"))
    }
}

public enum RendererError: Error { case missingFunction(String), noMemory }
