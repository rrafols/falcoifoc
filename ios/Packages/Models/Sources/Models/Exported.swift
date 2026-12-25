// Aircraft as the web game builds them from measured drawings, read from Planes (ios/scripts/export-models.mjs).
import Core
import CoreGraphics
import Foundation
import ImageIO
import simd

struct Exported {
    var parts: [ModelPart], far: [ModelPart], eye: Vec3

    private struct Head: Decodable {
        struct Part: Decodable {
            var section: Section?, motion: String, engine: Int?, pivot: Vec3, axis: Vec3, angle: Float
            var painted: Bool, color: Vec3, rough: Float, metal: Float, opacity: Float
            /// First and number, of vertices and of indices.
            var v: [Int], i: [Int]
        }
        var eye: Vec3, parts: [Part], far: [Part], vertices: Int, indices: Int
    }

    static func file(_ name: String, _ type: String) -> URL? { Bundle.module.url(forResource: name, withExtension: type, subdirectory: "Planes") }

    init?(_ id: PlaneID) {
        guard let url = Self.file(id.rawValue, "plane"), let d = try? Data(contentsOf: url, options: .alwaysMapped), d.count > 8, d.prefix(4) == Data("PLN1".utf8) else { return nil }
        let long = Int(d.withUnsafeBytes { $0.loadUnaligned(fromByteOffset: 4, as: UInt32.self) }), start = 8 + long
        guard start < d.count, let head = try? JSONDecoder().decode(Head.self, from: d[8..<start]), d.count == start + head.vertices * 20 + head.indices * 4 else { return nil }
        let indexStart = start + head.vertices * 20
        eye = head.eye
        func part(_ p: Head.Part) -> ModelPart? {
            guard p.v.count == 2, p.i.count == 2, p.v[0] >= 0, p.v[0] + p.v[1] <= head.vertices, p.i[0] >= 0, p.i[0] + p.i[1] <= head.indices else { return nil }
            let (vertices, indices) = d.withUnsafeBytes { b -> ([ModelVertex], [UInt32]) in
                ((0..<p.v[1]).map { k in
                    let o = start + (p.v[0] + k) * 20
                    func f(_ i: Int) -> Float { b.loadUnaligned(fromByteOffset: o + i * 4, as: Float.self) }
                    func n(_ i: Int) -> Float { Float(b.loadUnaligned(fromByteOffset: o + 12 + i, as: Int8.self)) }
                    func t(_ i: Int) -> Float { Float(b.loadUnaligned(fromByteOffset: o + 16 + i * 2, as: UInt16.self)) / 65535 }
                    return ModelVertex(position: Vec3(f(0), f(1), f(2)), normal: simd_normalize(Vec3(n(0), n(1), n(2))), uv: Vec2(t(0), t(1)))
                }, (0..<p.i[1]).map { b.loadUnaligned(fromByteOffset: indexStart + (p.i[0] + $0) * 4, as: UInt32.self) })
            }
            let motion: ModelPart.Motion = switch p.motion {
            case "propeller": .propeller(p.engine ?? 0)
            case "disc": .propellerDisc(p.engine ?? 0)
            case "elevator": .elevator
            case "aileronL": .aileronL
            case "aileronR": .aileronR
            case "rudder": .rudder
            default: .fixed
            }
            var m = ModelPart(motion: motion, section: p.section, vertices: vertices, indices: indices, textured: p.painted, color: p.color, roughness: p.rough, metallic: p.metal, opacity: p.opacity)
            m.pivot = p.pivot; m.axis = p.axis; m.maxAngle = p.angle
            return m
        }
        parts = head.parts.compactMap(part)
        far = head.far.compactMap(part)
        guard !parts.isEmpty else { return nil }
    }

    /// `width`: no larger than this, for aircraft of which there are many.
    static func paint(_ id: PlaneID, _ paint: Paint, width: Int) -> CGImage? {
        guard let url = file("\(id.rawValue)-\(paint.rawValue)", "webp"), let source = CGImageSourceCreateWithURL(url as CFURL, nil), let all = CGImageSourceCreateImageAtIndex(source, 0, nil) else { return nil }
        guard all.width > width else { return all }
        // Whole blocks of four texels, for the compression.
        let w = width & ~3, h = (all.height * w / all.width) & ~3
        guard let c = CGContext(data: nil, width: w, height: h, bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) else { return all }
        c.interpolationQuality = .high
        c.draw(all, in: CGRect(x: 0, y: 0, width: w, height: h))
        return c.makeImage() ?? all
    }
}
