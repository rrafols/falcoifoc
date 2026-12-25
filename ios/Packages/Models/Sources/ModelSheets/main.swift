// Contact sheets of the models, drawn with a small Metal renderer. Only for looking at them during development:
//   swift run -c release ModelSheets <folder> [sheet…]
// Back faces are left out, so a triangle that is the wrong way round shows as a hole.
#if os(macOS)
import AppKit
import Core
import Metal
import MetalKit
import Models
import simd

let shaders = """
#include <metal_stdlib>
using namespace metal;
struct VIn { packed_float3 p, n; packed_float2 uv; };
struct U { float4x4 vp, m; float4 eye, color; float rough, metal, textured, pad; };
struct VOut { float4 at [[position]]; float3 w, n; float2 uv; };
vertex VOut vs(uint i [[vertex_id]], const device VIn *v [[buffer(0)]], constant U &u [[buffer(1)]]) {
    VOut o; float4 w = u.m * float4(v[i].p, 1); o.w = w.xyz; o.at = u.vp * w; o.n = (u.m * float4(v[i].n, 0)).xyz; o.uv = v[i].uv; return o;
}
fragment float4 fs(VOut i [[stage_in]], constant U &u [[buffer(1)]], texture2d<float> t [[texture(0)]]) {
    constexpr sampler s(filter::linear, mip_filter::linear, max_anisotropy(8));
    float3 c = u.textured > 0 ? t.sample(s, i.uv).rgb : u.color.rgb;
    if (max3(u.color.r, u.color.g, u.color.b) > 1) return float4(min(u.color.rgb, 1.5), 1);
    float3 n = normalize(i.n), v = normalize(u.eye.xyz - i.w), l = normalize(float3(0.35, 0.45, 0.85)), h = normalize(l + v);
    float3 sky = mix(float3(0.30, 0.29, 0.26), float3(0.62, 0.74, 0.9), n.z * 0.5 + 0.5), f0 = mix(float3(0.04), c, u.metal);
    float a = u.rough * u.rough, d = max(dot(n, h), 0.0), q = d * d * (a * a - 1) + 1, spec = a * a / (3.14 * q * q) * 0.25;
    float fres = pow(1 - max(dot(n, v), 0.0), 5.0);
    float3 r = reflect(-v, n), env = mix(float3(0.25, 0.25, 0.22), float3(0.6, 0.75, 0.95), smoothstep(-0.3, 0.5, r.z));
    float3 o = c * (1 - u.metal) * (sky * 0.75 + max(dot(n, l), 0.0) * 2.2) + (f0 + (1 - f0) * fres * (1 - u.rough)) * (env + spec * 6 * max(dot(n, l), 0.0));
    return float4(o * 0.3, u.color.a);
}
"""

struct Uniforms { var vp: simd_float4x4, m: simd_float4x4, eye: SIMD4<Float>, color: SIMD4<Float>, rough: Float, metal: Float, textured: Float, pad: Float = 0 }

final class Studio {
    let device = MTLCreateSystemDefaultDevice()!, queue: MTLCommandQueue, solid: MTLRenderPipelineState, clear: MTLRenderPipelineState, write: MTLDepthStencilState, read: MTLDepthStencilState, loader: MTKTextureLoader, none: MTLTexture
    init() throws {
        queue = device.makeCommandQueue()!
        let lib = try device.makeLibrary(source: shaders, options: nil), d = MTLRenderPipelineDescriptor()
        d.vertexFunction = lib.makeFunction(name: "vs"); d.fragmentFunction = lib.makeFunction(name: "fs")
        d.colorAttachments[0].pixelFormat = .bgra8Unorm_srgb; d.depthAttachmentPixelFormat = .depth32Float; d.rasterSampleCount = 4
        solid = try device.makeRenderPipelineState(descriptor: d)
        d.colorAttachments[0].isBlendingEnabled = true; d.colorAttachments[0].sourceRGBBlendFactor = .sourceAlpha; d.colorAttachments[0].destinationRGBBlendFactor = .oneMinusSourceAlpha
        clear = try device.makeRenderPipelineState(descriptor: d)
        let z = MTLDepthStencilDescriptor(); z.depthCompareFunction = .less; z.isDepthWriteEnabled = true
        write = device.makeDepthStencilState(descriptor: z)!; z.isDepthWriteEnabled = false; read = device.makeDepthStencilState(descriptor: z)!
        loader = MTKTextureLoader(device: device)
        none = device.makeTexture(descriptor: .texture2DDescriptor(pixelFormat: .rgba8Unorm, width: 1, height: 1, mipmapped: false))!
    }
    /// One picture on a sheet.
    struct Shot {
        var name: String, model: Model, from: Vec3, zoom: Float = 1, far = false, at: Vec3? = nil, size: Float? = nil
        var burnt: Set<Int> = [], missing: Set<Section> = [], only: Set<Section>? = nil, stick: Vec3 = .zero, spin: Float = 0.5, discs = true
    }
    func sheet(_ shots: [Shot], columns: Int, tile: (Int, Int) = (640, 400), to file: String) throws {
        let rows = (shots.count + columns - 1) / columns, W = columns * tile.0, H = rows * tile.1
        func target(_ f: MTLPixelFormat, _ samples: Int) -> MTLTexture {
            let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: f, width: W, height: H, mipmapped: false)
            d.usage = [.renderTarget, .shaderRead]; d.sampleCount = samples; d.textureType = samples > 1 ? .type2DMultisample : .type2D; d.storageMode = samples > 1 ? .private : .shared
            return device.makeTexture(descriptor: d)!
        }
        let out = target(.bgra8Unorm_srgb, 1), pass = MTLRenderPassDescriptor()
        pass.colorAttachments[0].texture = target(.bgra8Unorm_srgb, 4); pass.colorAttachments[0].resolveTexture = out
        pass.colorAttachments[0].loadAction = .clear; pass.colorAttachments[0].storeAction = .multisampleResolve; pass.colorAttachments[0].clearColor = MTLClearColor(red: 0.27, green: 0.42, blue: 0.6, alpha: 1)
        pass.depthAttachment.texture = target(.depth32Float, 4); pass.depthAttachment.loadAction = .clear; pass.depthAttachment.clearDepth = 1; pass.depthAttachment.storeAction = .dontCare
        let cb = queue.makeCommandBuffer()!, e = cb.makeRenderCommandEncoder(descriptor: pass)!
        e.setFrontFacing(.counterClockwise); e.setCullMode(.back)
        for (i, s) in shots.enumerated() {
            e.setViewport(MTLViewport(originX: Double(i % columns * tile.0), originY: Double(i / columns * tile.1), width: Double(tile.0), height: Double(tile.1), znear: 0, zfar: 1))
            let parts = s.far ? s.model.far : s.model.parts
            var lo = Vec3(repeating: 1e9), hi = -lo
            for p in parts where shown(p, s) { for v in p.vertices { lo = min(lo, Vec3(v.px, v.py, v.pz)); hi = max(hi, Vec3(v.px, v.py, v.pz)) } }
            let c = s.at ?? (lo + hi) / 2, size = s.size ?? max(hi.x - lo.x, hi.y - lo.y, hi.z - lo.z), eye = c + normalize(s.from) * size * 1.9 / s.zoom
            let vp = perspective(0.5, Float(tile.0) / Float(tile.1), size * 0.02, size * 20) * look(eye, c)
            let tex = s.model.livery.flatMap { try? loader.newTexture(cgImage: $0, options: [.SRGB: true, .generateMipmaps: true, .allocateMipmaps: true]) } ?? none
            for glass in [false, true] {
                e.setRenderPipelineState(glass ? clear : solid); e.setDepthStencilState(glass ? read : write)
                for p in parts where shown(p, s) && (p.opacity < 1) == glass {
                    var u = Uniforms(vp: vp, m: pose(p, s), eye: SIMD4(eye, 1), color: SIMD4(p.color, p.opacity), rough: p.roughness, metal: p.metallic, textured: p.textured ? 1 : 0)
                    e.setVertexBuffer(device.makeBuffer(bytes: p.vertices, length: p.vertices.count * 32), offset: 0, index: 0)
                    e.setVertexBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 1); e.setFragmentBytes(&u, length: MemoryLayout<Uniforms>.stride, index: 1)
                    e.setFragmentTexture(tex, index: 0)
                    e.drawIndexedPrimitives(type: .triangle, indexCount: p.indices.count, indexType: .uint32, indexBuffer: device.makeBuffer(bytes: p.indices, length: p.indices.count * 4)!, indexBufferOffset: 0)
                }
            }
        }
        e.endEncoding(); cb.commit(); cb.waitUntilCompleted()
        var px = [UInt8](repeating: 0, count: W * H * 4)
        out.getBytes(&px, bytesPerRow: W * 4, from: MTLRegionMake2D(0, 0, W, H), mipmapLevel: 0)
        let g = CGContext(data: &px, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)!
        NSGraphicsContext.current = NSGraphicsContext(cgContext: g, flipped: false)
        for (i, s) in shots.enumerated() {
            let n = (s.far ? s.model.far : s.model.parts).reduce(0) { $0 + $1.indices.count / 3 }
            ("\(s.name)  \(n)" as NSString).draw(at: NSPoint(x: i % columns * tile.0 + 8, y: (rows - 1 - i / columns) * tile.1 + 6), withAttributes: [.font: NSFont.systemFont(ofSize: 15), .foregroundColor: NSColor.white])
        }
        try NSBitmapImageRep(cgImage: g.makeImage()!).representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: file))
        print(file)
    }
    private func shown(_ p: ModelPart, _ s: Shot) -> Bool {
        if case .cell(let i) = p.motion, s.burnt.contains(i) { return false }
        if case .propellerDisc = p.motion, !s.discs { return false }
        if let only = s.only { return p.section.map(only.contains) ?? false }
        return p.section.map { !s.missing.contains($0) } ?? true
    }
    private func pose(_ p: ModelPart, _ s: Shot) -> simd_float4x4 {
        var a: Float = 0
        switch p.motion {
        case .propeller: a = s.spin
        case .elevator: a = s.stick.x * p.maxAngle
        case .aileronL, .aileronR: a = s.stick.y * p.maxAngle
        case .rudder: a = s.stick.z * p.maxAngle
        default: break
        }
        var m = simd_float4x4(Quat(angle: a, axis: p.axis))
        m.columns.3 = SIMD4(p.pivot - Quat(angle: a, axis: p.axis).act(p.pivot), 1)
        return m
    }
    private func perspective(_ fov: Float, _ aspect: Float, _ n: Float, _ f: Float) -> simd_float4x4 {
        let y = 1 / tan(fov / 2)
        return simd_float4x4(SIMD4(y / aspect, 0, 0, 0), SIMD4(0, y, 0, 0), SIMD4(0, 0, f / (n - f), -1), SIMD4(0, 0, n * f / (n - f), 0))
    }
    private func look(_ eye: Vec3, _ at: Vec3) -> simd_float4x4 {
        let z = normalize(eye - at), x = normalize(cross(abs(z.z) > 0.99 ? Vec3(1, 0, 0) : Vec3(0, 0, 1), z)), y = cross(z, x)
        return simd_float4x4(SIMD4(x.x, y.x, z.x, 0), SIMD4(x.y, y.y, z.y, 0), SIMD4(x.z, y.z, z.z, 0), SIMD4(-dot(x, eye), -dot(y, eye), -dot(z, eye), 1))
    }
}

let args = Array(CommandLine.arguments.dropFirst()), folder = args.first ?? ".", wanted = Set(args.dropFirst()), studio = try Studio(), hangar = Hangar()
func want(_ s: String) -> Bool { wanted.isEmpty || wanted.contains(s) }
let front = Vec3(1.1, 0.85, 0.55), rear = Vec3(-1.1, 0.8, 0.5), below = Vec3(0.7, 0.5, -1.2), top = Vec3(0.01, 0, 1.6), side = Vec3(0, 1.6, 0.05)
typealias Shot = Studio.Shot
func usual(_ p: PlaneID) -> Paint { ["i15", "i16"].contains(p.rawValue) ? .rep : p == .cr32 ? .natSand : [.bf109, .ju52].contains(p) ? .natGrey : p == .he111 ? .natSplinter : p.spec.side == .rep ? .blue : .red }

if want("menu") { // the same as the pictures of the web game's menu
    let blue: [PlaneID] = [.i15, .i16, .cr32, .bf109, .spitfire, .fw190, .me262, .mosquito, .zero, .yak3, .bf109g, .p51, .p38, .do335, .f4u, .ho229, .sb2], red: [PlaneID] = [.zeppelin, .me323, .titan, .hydra]
    try studio.sheet((blue + red).map { Shot(name: $0.rawValue, model: hangar.model($0, paint: red.contains($0) ? .red : .blue), from: front, zoom: 1.4) }, columns: 4, tile: (420, 262), to: "\(folder)/menu.png")
}
for (n, group) in stride(from: 0, to: PlaneID.allCases.count, by: 4).map({ Array(PlaneID.allCases[$0..<min($0 + 4, PlaneID.allCases.count)]) }).enumerated() where want("planes\(n)") {
    try studio.sheet(group.flatMap { p -> [Shot] in
        let m = hangar.model(p, paint: usual(p))
        return [Shot(name: p.rawValue, model: m, from: front, zoom: 1.5), Shot(name: "rear", model: m, from: rear, zoom: 1.5), Shot(name: "below", model: m, from: below, zoom: 1.5), Shot(name: "side", model: m, from: side, zoom: 1.5), Shot(name: "top", model: m, from: top, zoom: 1.5), Shot(name: "far", model: m, from: front, zoom: 1.5, far: true)]
    }, columns: 6, tile: (480, 320), to: "\(folder)/planes\(n).png")
}
if want("close") {
    try studio.sheet([.i15, .bf109, .fw190, .p51, .sb2, .me262].flatMap { (p: PlaneID) -> [Shot] in
        let m = hangar.model(p, paint: .blue), c = m.eye
        return [Shot(name: "\(p.rawValue) cockpit", model: m, from: Vec3(0.7, 0.9, 0.6), at: c, size: 1.6), Shot(name: "engine", model: m, from: Vec3(1.2, 0.7, 0.2), at: p == .me262 ? Vec3(1.6, 2, -0.6) : p == .sb2 ? Vec3(3.3, 2.5, -0.2) : Vec3(p == .p51 ? 3.2 : 2.3, 0, 0), size: 2, discs: false), Shot(name: "chase", model: m, from: Vec3(-1.6, 0.3, 0.45), zoom: 2.2)]
    }, columns: 3, to: "\(folder)/close.png")
}
if want("broken") {
    try studio.sheet([.i16, .bf109g, .p38, .b17].flatMap { (p: PlaneID) -> [Shot] in
        let m = hangar.model(p, paint: .blue)
        return [Shot(name: "\(p.rawValue) no left wing, right tip", model: m, from: Vec3(0.4, 1.4, 0.7), zoom: 1.5, missing: [.wingL, .tipL, .tipR]), Shot(name: "no tail", model: m, from: rear, zoom: 1.5, missing: [.tail]), Shot(name: "left wing alone", model: m, from: Vec3(0.6, -1.2, 0.5), zoom: 1.4, only: [.wingL, .tipL]), Shot(name: "tail alone", model: m, from: Vec3(0.9, 0.9, -0.3), zoom: 1.4, only: [.tail]), Shot(name: "stick: up, right, right", model: m, from: Vec3(-1.2, 0.2, 0.7), zoom: 1.6, stick: [1, 1, 1])]
    }, columns: 5, tile: (480, 320), to: "\(folder)/broken.png")
}
if want("paints") {
    try studio.sheet(Paint.allCases.flatMap { c in [PlaneID.spitfire, .bf109, .he111].map { Shot(name: "\($0.rawValue) \(c.rawValue)", model: hangar.model($0, paint: c), from: front, zoom: 1.6) } }, columns: 6, tile: (420, 270), to: "\(folder)/paints.png")
}
if want("airships") {
    let z = hangar.model(.zeppelin, paint: .red), h = hangar.model(.hydra, paint: .red), b = hangar.model(.zeppelin, paint: .blue)
    try studio.sheet([Shot(name: "zeppelin", model: z, from: front, zoom: 1.8), Shot(name: "cells 1, 2 and 4 burnt", model: z, from: front, zoom: 1.8, burnt: [1, 2, 4]), Shot(name: "rear", model: b, from: rear, zoom: 1.8), Shot(name: "all burnt", model: h, from: side, zoom: 1.6, burnt: [0, 1, 2, 3, 4, 5]), Shot(name: "car", model: z, from: Vec3(1, 1, 0.1), at: Vec3(45, 0, -15), size: 24), Shot(name: "tail", model: h, from: Vec3(-1, 0.7, 0.4), at: Vec3(-72, 0, 0), size: 55), Shot(name: "engine", model: z, from: Vec3(1, 0.8, -0.1), at: Vec3(32, 12, -12), size: 14), Shot(name: "far", model: z, from: front, zoom: 1.8, far: true)], columns: 4, tile: (640, 400), to: "\(folder)/airships.png")
}
if want("objects") {
    let list: [(String, Model)] = [("lorry", hangar.model(.truck, side: .nat)), ("gun", hangar.model(.gun, side: .nat)), ("boat", hangar.model(.boat, side: .nat)), ("boat, blue", hangar.model(.boat, side: .rep)), ("ship", hangar.model(.ship, side: .rep)), ("trench", hangar.model(.positions, side: .nat)), ("bridge", hangar.model(.bridge(length: 140, gaps: []), side: .nat)), ("bridge, gap", hangar.model(.bridge(length: 140, gaps: [20]), side: .nat)), ("camp", hangar.model(.camp, side: .rep)), ("hangars", hangar.airfield(0)), ("tower", hangar.airfield(1)), ("fuel", hangar.airfield(2)), ("radar", hangar.model(.station, side: .rep)), ("searchlight", hangar.model(.searchlight, side: .rep)), ("missile", hangar.missile()), ("bomb", hangar.bomb()), ("parked i15", hangar.model(.parked(.i15), side: .rep)), ("parked ju52", hangar.model(.parked(.ju52), side: .nat)), ("parked bf109", hangar.model(.parked(.bf109), side: .nat)), ("parked p38", hangar.model(.parked(.p38), side: .rep)), ("parked me323", hangar.model(.parked(.me323), side: .nat)), ("parked spitfire", hangar.model(.parked(.spitfire), side: .rep))]
    try studio.sheet(list.flatMap { [Shot(name: $0.0, model: $0.1, from: Vec3(1, 0.9, 0.6), zoom: 1.2), Shot(name: "far", model: $0.1, from: Vec3(1, 0.9, 0.6), zoom: 1.2, far: true)] }, columns: 6, tile: (480, 320), to: "\(folder)/objects.png")
}
if want("times") {
    for p in PlaneID.allCases {
        let h = Hangar(), t0 = CFAbsoluteTimeGetCurrent(), m = h.model(p, paint: .blue), t1 = CFAbsoluteTimeGetCurrent()
        _ = h.model(p, paint: .red)
        let t2 = CFAbsoluteTimeGetCurrent(), v = m.parts.reduce(0) { $0 + $1.vertices.count }
        print(p.rawValue, "first \(Int((t1 - t0) * 1000)) ms, another paint \(Int((t2 - t1) * 1000)) ms,", m.parts.reduce(0) { $0 + $1.indices.count / 3 }, "triangles", v, "vertices", m.parts.count, "parts, far", m.far.reduce(0) { $0 + $1.indices.count / 3 })
    }
}
if want("livery") { // the textures themselves
    for p in [PlaneID.spitfire, .bf109, .cr32, .zeppelin] {
        guard let i = hangar.model(p, paint: usual(p)).livery else { continue }
        try NSBitmapImageRep(cgImage: i).representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: "\(folder)/livery-\(p.rawValue).png"))
    }
}
#else
print("Only on a Mac.")
#endif
