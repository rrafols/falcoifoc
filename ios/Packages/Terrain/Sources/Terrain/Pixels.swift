// Pictures to bytes and back.
import CoreGraphics
import Foundation
import ImageIO

enum Pixels {
    static func image(_ data: Data) -> CGImage? {
        guard let source = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary) else { return nil }
        return CGImageSourceCreateImageAtIndex(source, 0, [kCGImageSourceShouldCache: false] as CFDictionary)
    }

    private static let sRGB = CGColorSpace(name: CGColorSpace.sRGB)!

    /// Red, green, blue, unused; `size` pixels each way. `raw`: numbers rather than colours, so nothing may be converted.
    static func rgbx(_ data: Data, size: Int, raw: Bool) -> [UInt8]? { draw(data, size, raw, CGImageAlphaInfo.noneSkipLast.rawValue) }
    /// Blue, green, red, unused, as the textures are.
    static func bgrx(_ data: Data, size: Int) -> [UInt8]? {
        draw(data, size, false, CGImageAlphaInfo.noneSkipFirst.rawValue | CGBitmapInfo.byteOrder32Little.rawValue)
    }

    private static func draw(_ data: Data, _ size: Int, _ raw: Bool, _ info: UInt32) -> [UInt8]? {
        guard let image = image(data), !raw || (image.width == size && image.height == size) else { return nil }
        // Drawn in its own colour space, the numbers come out as they are in the file.
        let own = image.colorSpace.flatMap { $0.model == .rgb ? $0 : nil }
        var out = [UInt8](repeating: 0, count: size * size * 4)
        let ok = out.withUnsafeMutableBytes { p -> Bool in
            guard let c = CGContext(data: p.baseAddress, width: size, height: size, bitsPerComponent: 8, bytesPerRow: size * 4, space: raw ? own ?? sRGB : sRGB, bitmapInfo: info) else { return false }
            c.interpolationQuality = raw ? .none : .medium
            c.setBlendMode(.copy)
            c.draw(image, in: CGRect(x: 0, y: 0, width: size, height: size))
            return true
        }
        return ok ? out : nil
    }

    // Averages are made of light, not of sRGB numbers, or fields with dark trees get darker with distance.
    private static let toLinear: [UInt16] = (0..<256).map { i in
        let c = Double(i) / 255
        return UInt16((c <= 0.04045 ? c / 12.92 : pow((c + 0.055) / 1.055, 2.4)) * 65535 + 0.5)
    }
    private static let toSRGB: [UInt8] = (0..<16384).map { i in
        let c = Double(i) / 16383
        return UInt8((c <= 0.0031308 ? c * 12.92 : 1.055 * pow(c, 1 / 2.4) - 0.055) * 255 + 0.5)
    }

    /// The next mipmap of a square picture: half as large.
    static func half(_ p: [UInt8], _ size: Int) -> [UInt8] {
        let n = size / 2
        return [UInt8](unsafeUninitializedCapacity: n * n * 4) { out, count in
            p.withUnsafeBufferPointer { p in
                toLinear.withUnsafeBufferPointer { lin in
                    toSRGB.withUnsafeBufferPointer { srgb in
                        for y in 0..<n {
                            for x in 0..<n {
                                let a = (y * 2 * size + x * 2) * 4, b = a + size * 4, o = (y * n + x) * 4
                                for c in 0..<3 {
                                    let sum = Int(lin[Int(p[a + c])]) + Int(lin[Int(p[a + 4 + c])]) + Int(lin[Int(p[b + c])]) + Int(lin[Int(p[b + 4 + c])])
                                    out[o + c] = srgb[sum >> 4]
                                }
                                out[o + 3] = 255
                            }
                        }
                    }
                }
            }
            count = n * n * 4
        }
    }
}
