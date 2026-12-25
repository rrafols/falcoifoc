// The pictures the scene goes through on its way to the screen, made again when the size changes.
import Metal

struct Targets {
    /// Gamma-encoded by the shaders: 8 bits without banding, and smoke blends as in the web game.
    static let sceneFormat = MTLPixelFormat.bgra8Unorm
    static let veilFormat = MTLPixelFormat.rgba16Float, farFormat = MTLPixelFormat.r16Unorm

    let width: Int, height: Int, samples: Int
    /// Only in tile memory when there are several samples: never written to RAM.
    let color: MTLTexture?, depth: MTLTexture?
    /// What is left of them after the first pass.
    let scene: MTLTexture, sceneDepth: MTLTexture
    /// Everything, when it doesn't go straight to the screen.
    let mixed: MTLTexture?

    init(_ device: MTLDevice, width: Int, height: Int, samples: Int, mixed needsMixed: Bool) throws {
        self.width = width; self.height = height; self.samples = samples
        func make(_ format: MTLPixelFormat, _ label: String, samples: Int = 1, transient: Bool = false) throws -> MTLTexture {
            let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: format, width: width, height: height, mipmapped: false)
            d.usage = transient ? .renderTarget : [.renderTarget, .shaderRead]
            #if targetEnvironment(simulator)
            d.storageMode = .private
            #else
            d.storageMode = transient ? .memoryless : .private
            #endif
            if samples > 1 { d.textureType = .type2DMultisample; d.sampleCount = samples }
            guard let t = device.makeTexture(descriptor: d) else { throw RendererError.noMemory }
            t.label = label
            return t
        }
        scene = try make(Self.sceneFormat, "scene")
        sceneDepth = try make(.depth32Float, "scene depth")
        color = samples > 1 ? try make(Self.sceneFormat, "scene, samples", samples: samples, transient: true) : nil
        depth = samples > 1 ? try make(.depth32Float, "depth, samples", samples: samples, transient: true) : nil
        mixed = needsMixed ? try make(Self.sceneFormat, "mixed") : nil
    }
}

struct Veil {
    let width: Int, height: Int, color: MTLTexture, far: MTLTexture
    init(_ device: MTLDevice, width: Int, height: Int) throws {
        self.width = width; self.height = height
        func make(_ format: MTLPixelFormat, _ label: String) throws -> MTLTexture {
            let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: format, width: width, height: height, mipmapped: false)
            d.usage = [.renderTarget, .shaderRead]
            d.storageMode = .private
            guard let t = device.makeTexture(descriptor: d) else { throw RendererError.noMemory }
            t.label = label
            return t
        }
        color = try make(Targets.veilFormat, "clouds")
        far = try make(Targets.farFormat, "distance of the clouds")
    }
}
