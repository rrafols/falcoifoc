// A plain picture of the visible tiles, to look at.
import Core
import CoreGraphics
import Foundation
import ImageIO
import Metal
import Terrain
import simd

final class Picture {
    enum Look: Int32 { case photo = 0, levels = 1, shade = 2 }
    private let device: MTLDevice, queue: MTLCommandQueue, pipeline: MTLRenderPipelineState, depth: MTLDepthStencilState
    private static let source = """
    #include <metal_stdlib>
    using namespace metal;
    struct V { packed_float3 p, n; packed_float2 uv; };
    struct U { float4x4 m; packed_float3 origin; int look; float2 scale, offset; packed_float3 tint; int hasPhoto; packed_float3 eye; int grid; };
    struct O { float4 pos [[position]]; float3 n, w; float2 uv; float skirt; };
    vertex O v(uint i [[vertex_id]], const device V* vs [[buffer(0)]], constant U& u [[buffer(1)]]) {
        O o; o.w = float3(vs[i].p) + float3(u.origin); o.pos = u.m * float4(o.w, 1); o.n = vs[i].n; o.uv = float2(vs[i].uv) * u.scale + u.offset; o.skirt = int(i) >= u.grid; return o; }
    fragment float4 f(O o [[stage_in]], constant U& u [[buffer(1)]], texture2d<float> t [[texture(0)]]) {
        constexpr sampler s(filter::linear, mip_filter::linear, max_anisotropy(8));
        float light = 0.35 + 0.75 * max(0.0, dot(normalize(o.n), normalize(float3(-0.5, -0.5, 0.7))));
        float3 c = u.hasPhoto ? t.sample(s, o.uv).rgb : float3(0.16, 0.19, 0.11);
        if (u.look == 1) c = mix(c, float3(u.tint), 0.5);
        if (u.look == 2) c = float3(0.6);
        if (u.look == 1 && o.skirt > 0.001) c = float3(1, 0, 1);
        c *= light;
        float fog = u.look == 2 ? 0 : 1 - exp(-distance(o.w, float3(u.eye)) / 60000);
        return float4(mix(c, float3(0.5, 0.62, 0.78), fog), 1);
    }
    """
    init(_ device: MTLDevice) throws {
        self.device = device
        queue = device.makeCommandQueue()!
        let lib = try device.makeLibrary(source: Self.source, options: nil)
        let d = MTLRenderPipelineDescriptor()
        d.vertexFunction = lib.makeFunction(name: "v"); d.fragmentFunction = lib.makeFunction(name: "f")
        d.colorAttachments[0].pixelFormat = .bgra8Unorm_srgb
        d.depthAttachmentPixelFormat = .depth32Float
        pipeline = try device.makeRenderPipelineState(descriptor: d)
        let s = MTLDepthStencilDescriptor()
        s.depthCompareFunction = .greater; s.isDepthWriteEnabled = true
        depth = device.makeDepthStencilState(descriptor: s)!
    }

    private struct U { var m: simd_float4x4; var ox, oy, oz: Float; var look: Int32; var scale, offset: Vec2; var tx, ty, tz: Float; var hasPhoto: Int32; var ex, ey, ez: Float; var grid: Int32 }

    func draw(_ tiles: [TerrainTile], _ c: CameraState, _ w: Int, _ h: Int, look: Look, to file: URL) {
        func target(_ f: MTLPixelFormat) -> MTLTexture {
            let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: f, width: w, height: h, mipmapped: false)
            d.usage = .renderTarget; d.storageMode = f == .depth32Float ? .private : .shared
            return device.makeTexture(descriptor: d)!
        }
        let color = target(.bgra8Unorm_srgb), pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = color; pass.colorAttachments[0].loadAction = .clear
        pass.colorAttachments[0].clearColor = MTLClearColor(red: 0.9, green: 0.1, blue: 0.1, alpha: 1) // red shows holes
        pass.depthAttachment.texture = target(.depth32Float); pass.depthAttachment.clearDepth = 0; pass.depthAttachment.loadAction = .clear
        let t = 1 / tan(c.fov / 2), near: Float = 1 // reversed, endless
        let proj = simd_float4x4([t * Float(h) / Float(w), 0, 0, 0], [0, t, 0, 0], [0, 0, 0, -1], [0, 0, near, 0])
        let q = simd_float4x4(c.orientation.inverse)
        var move = matrix_identity_float4x4; move.columns.3 = SIMD4(-c.position, 1)
        let m = proj * q * move
        let cb = queue.makeCommandBuffer()!, e = cb.makeRenderCommandEncoder(descriptor: pass)!
        e.setRenderPipelineState(pipeline); e.setDepthStencilState(depth)
        for tile in tiles {
            let z = Int(log2(120_000 / (tile.boundsMax.x - tile.boundsMin.x)).rounded())
            let tint: Vec3 = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0], [0, 1, 1], [1, 0.5, 0]][abs(z) % 6]
            let verts = tile.vertices.length / 32, seg = verts > 3000 ? 64 : verts > 1000 ? 32 : 8
            var u = U(m: m, ox: tile.origin.x, oy: tile.origin.y, oz: tile.origin.z, look: look.rawValue, scale: tile.uvScale, offset: tile.uvOffset, tx: tint.x, ty: tint.y, tz: tint.z, hasPhoto: tile.texture == nil ? 0 : 1, ex: c.position.x, ey: c.position.y, ez: c.position.z, grid: Int32((seg + 1) * (seg + 1)))
            e.setVertexBuffer(tile.vertices, offset: 0, index: 0)
            e.setVertexBytes(&u, length: MemoryLayout<U>.stride, index: 1); e.setFragmentBytes(&u, length: MemoryLayout<U>.stride, index: 1)
            e.setFragmentTexture(tile.texture, index: 0)
            e.drawIndexedPrimitives(type: .triangle, indexCount: tile.indexCount, indexType: .uint16, indexBuffer: tile.indices, indexBufferOffset: 0)
        }
        e.endEncoding(); cb.commit(); cb.waitUntilCompleted()
        var px = [UInt8](repeating: 0, count: w * h * 4)
        color.getBytes(&px, bytesPerRow: w * 4, from: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0)
        reds = 0
        for i in 0..<w * h where px[i * 4 + 2] > 235 && px[i * 4] < 100 && px[i * 4 + 1] < 100 && i / w > h * 2 / 3 { reds += 1 }
        let ctx = CGContext(data: &px, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
        Self.save(ctx.makeImage()!, file)
    }
    /// Pixels of the background in the lower third: holes.
    private(set) var reds = 0

    static func save(_ image: CGImage, _ file: URL) {
        let d = CGImageDestinationCreateWithURL(file as CFURL, "public.png" as CFString, 1, nil)!
        CGImageDestinationAddImage(d, image, nil)
        CGImageDestinationFinalize(d)
    }
}
