// swift run -c release render-dev <folder> [scene ...]   pictures of made-up scenes, without a window
//   --size 1600x740  --quality 1  --clouds none|flat|light|full  --frames 90 (before the picture)  --sequence 8 (pictures in a row)  --time
import Core
import CoreGraphics
import Foundation
import ImageIO
import Metal
import Models
import Render
import RenderFakes
import simd

@MainActor struct Studio {
    let device = MTLCreateSystemDefaultDevice()!
    let queue: MTLCommandQueue, terrain: FakeTerrain, renderer: Renderer, target: MTLTexture

    init(width: Int, height: Int, format: MTLPixelFormat = .bgra8Unorm) throws {
        queue = device.makeCommandQueue()!
        let t0 = Date()
        renderer = try Renderer(device: device, pixelFormat: format, models: Hangar(fighterTexture: texture))
        print(String(format: "renderer ready in %.0f ms", Date().timeIntervalSince(t0) * 1000))
        terrain = FakeTerrain(device: device, queue: queue)
        let d = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: format, width: width, height: height, mipmapped: false)
        d.usage = [.renderTarget, .shaderRead]
        d.storageMode = .shared
        target = device.makeTexture(descriptor: d)!
    }
    /// GPU time, ms.
    @discardableResult func draw(_ f: Frame) -> Double {
        let c = queue.makeCommandBuffer()!
        terrain.update(camera: f.camera, viewport: CGSize(width: target.width, height: target.height))
        renderer.draw(f, terrain: terrain, to: target, commands: c)
        c.commit()
        c.waitUntilCompleted()
        if let e = c.error { print("GPU error:", e) }
        return (c.gpuEndTime - c.gpuStartTime) * 1000
    }
    /// Brightness of every pixel, for the flicker check.
    func grey() -> [Float] {
        let w = target.width, h = target.height
        var px = [UInt8](repeating: 0, count: w * h * 4)
        target.getBytes(&px, bytesPerRow: w * 4, from: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0)
        return (0..<w * h).map { (Float(px[$0 * 4]) + 2 * Float(px[$0 * 4 + 1]) + Float(px[$0 * 4 + 2])) / 4 }
    }
    func save(_ path: String) {
        let w = target.width, h = target.height
        var px = [UInt8](repeating: 0, count: w * h * 4)
        target.getBytes(&px, bytesPerRow: w * 4, from: MTLRegionMake2D(0, 0, w, h), mipmapLevel: 0)
        let data = CFDataCreate(nil, px, px.count)!
        let image = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue), provider: CGDataProvider(data: data)!, decode: nil, shouldInterpolate: false, intent: .defaultIntent)!
        let to = CGImageDestinationCreateWithURL(URL(fileURLWithPath: path) as CFURL, "public.png" as CFString, 1, nil)!
        CGImageDestinationAddImage(to, image, nil)
        CGImageDestinationFinalize(to)
    }
}

var args = Array(CommandLine.arguments.dropFirst())
func option(_ name: String) -> String? {
    guard let i = args.firstIndex(of: "--" + name), i + 1 < args.count else { return nil }
    let v = args[i + 1]
    args.removeSubrange(i...i + 1)
    return v
}
let timing = args.contains("--time")
args.removeAll { $0 == "--time" }
let size = (option("size") ?? "1600x740").split(separator: "x").compactMap { Int($0) }
let quality = Float(option("quality") ?? "1")!, warm = Int(option("frames") ?? "90")!, sequence = Int(option("sequence") ?? "1")!
let style = option("clouds"), suffix = option("suffix") ?? "", format = option("format")
let texture = Int(option("texture") ?? "2048")!
let folder = args.isEmpty ? "." : args.removeFirst()
let studio = try Studio(width: size[0], height: size[1], format: format == "srgb" ? .bgra8Unorm_srgb : .bgra8Unorm)
studio.renderer.quality = quality
switch style { case "none": studio.renderer.cloudStyle = Renderer.CloudStyle.none; case "flat": studio.renderer.cloudStyle = .flat; case "light": studio.renderer.cloudStyle = .light; case "full": studio.renderer.cloudStyle = .full; default: break }
let began = Date()
let kinds: [(PlaneID, Paint)] = option("types").map { n in PlaneID.allCases.prefix(Int(n)!).map { ($0, .red) } } ?? [(.bf109, .red), (.spitfire, .blue), (.he111, .red), (.i16, .blue)]
await studio.renderer.prepare(kinds)
print(String(format: "%d models in %.0f ms", kinds.count, Date().timeIntervalSince(began) * 1000))
if timing { studio.renderer.measures = true }

for scene in Scene.all where args.isEmpty || args.contains(scene.name) {
    studio.renderer.reset()
    studio.renderer.cloudBase = scene.cloudBase
    var gpu: [Double] = [], cpu: [Double] = [], world = scene
    var past: [[Float]] = [], jump: [Float] = [], jumps = [Float](repeating: 0, count: size[0] * size[1])
    for i in 0..<warm + sequence {
        let f = world.frame(i)
        gpu.append(studio.draw(f))
        cpu.append(studio.renderer.stats.cpu)
        if sequence > 2, i >= warm {
            // Out and back again between three frames: something that only moves does it far less than something that flickers.
            past.append(studio.grey())
            if past.count > 3 { past.removeFirst() }
            if past.count == 3 {
                var sum: Float = 0
                for k in jumps.indices { let a = past[1][k] - past[0][k], b = past[1][k] - past[2][k], v = a * b > 0 ? min(abs(a), abs(b)) : 0; sum += v; jumps[k] += v }
                jump.append(sum / Float(jumps.count))
            }
        }
        // Models of things on the ground come from the background.
        if i == 0 { try await Task.sleep(for: .milliseconds(scene.parade || scene.things ? 2500 : 300)) }
        else if i < 5, scene.parade || scene.things { try await Task.sleep(for: .milliseconds(300)) }
        if i >= warm - 1, i < warm + sequence - 1 { studio.save("\(folder)/\(scene.name)\(suffix)\(sequence > 1 ? String(format: "-%02d", i - warm + 1) : "").png") }
    }
    func median(_ v: [Double]) -> Double { v.sorted()[v.count / 2] }
    let tail = Array(gpu.suffix(30)), s = studio.renderer.stats
    print("\(scene.name): " + String(format: "GPU %.2f ms (worst %.2f), CPU %.2f ms", median(tail), tail.max()!, median(Array(cpu.suffix(30)))), "tiles \(s.tiles) triangles \(s.triangles) near \(s.planesNear) far \(s.planesFar) puffs \(s.puffs) models \(s.modelMemory / 1_000_000) MB")
    if !jump.isEmpty {
        let n = Float(jump.count), h = size[1], w = size[0]
        let bands = (0..<8).map { b in String(format: "%.2f", jumps[(b * h / 8 * w)..<((b + 1) * h / 8 * w)].reduce(0, +) / n / Float(w * h / 8)) }
        print(String(format: "   flicker %.3f of 255 a pixel, worst frame %.3f; over 6: %.3f%%; from the top:", jump.reduce(0, +) / n, jump.max()!, 100 * Float(jumps.filter { $0 / n > 6 }.count) / Float(w * h)), bands.joined(separator: " "))
    }
    if timing { print("   " + studio.renderer.passTimes.sorted { $0.key < $1.key }.map { String(format: "%@ %.2f", $0.key, $0.value) }.joined(separator: "  ")) }
}
