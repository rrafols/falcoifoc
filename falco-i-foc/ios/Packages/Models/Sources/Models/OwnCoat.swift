// The player's own paint, put together from what ios/scripts/export-models.mjs has taken apart: the worn picture of the
// aircraft in black, the share of the coat that shows at each point, the patterns, and where the stickers go.
import Core
import CoreGraphics
import Foundation
import ImageIO
import simd

enum OwnCoat {
    private struct Place: Decodable {
        var number: Bool, under: Bool
        /// Shares of the picture: x, y, width and height, and the matrix that a square of 100 is drawn with.
        var box: [CGFloat], at: [CGFloat]
    }

    static func image(_ id: PlaneID, _ paint: OwnPaint, number: Bool, width: Int) -> CGImage? {
        guard let worn = read("\(id.rawValue)-worn"), let coat = read("\(id.rawValue)-coat"), coat.height == worn.height * 3,
              let url = Exported.file("\(id.rawValue)-stickers", "json"), let places = try? JSONDecoder().decode([Place].self, from: Data(contentsOf: url)) else { return nil }
        // Whole blocks of four texels, for the compression.
        let w = min(width, worn.width) & ~3, h = (worn.height * w / worn.width) & ~3, n = w * h
        guard let D = pixels(worn, w, h, grey: false), let share = pixels(coat, w, h * 3, grey: true) else { return nil }
        let which = ["blotches", "splinter", "tiger"].firstIndex(of: paint.pattern)
        let pattern = which == nil ? nil : read("\(id.rawValue)-patterns").flatMap { pixels($0, w / 2, h / 2 * 3, grey: true) }
        let canvas = Canvas(w, h, clear: true)
        for p in places { stick(canvas, p, paint, number, CGFloat(w), CGFloat(h)) }
        guard let stickers = canvas.g.data?.assumingMemoryBound(to: UInt8.self) else { return nil }
        let across = canvas.g.bytesPerRow

        func colour(_ hex: String) -> SIMD3<Float> { let c = OwnData.rgb(hex); return SIMD3(Float(c >> 16 & 255), Float(c >> 8 & 255), Float(c & 255)) / 255 }
        let top = colour(paint.top), second = colour(paint.second), bottom = colour(paint.bottom), bands = colour(paint.bands)
        var out = [UInt8](repeating: 255, count: n * 4)
        out.withUnsafeMutableBufferPointer { out in D.withUnsafeBufferPointer { D in share.withUnsafeBufferPointer { share in
            for y in 0..<h {
                for x in 0..<w {
                    let i = y * w + x, a = Float(share[i]), b = Float(share[i + n]), c = Float(share[i + 2 * n])
                    var over = top
                    if let pattern, let which { over += (second - top) * (Float(pattern[(which * (h / 2) + min(y >> 1, h / 2 - 1)) * (w / 2) + min(x >> 1, w / 2 - 1)]) / 255) }
                    var v = over * a + bottom * b + bands * c
                    let s = stickers + y * across + x * 4
                    if s[3] > 0 { v = v * (1 - Float(s[3]) / 255) + SIMD3(Float(s[0]), Float(s[1]), Float(s[2])) * ((a + b + c) / 255) }
                    v = simd_clamp(v + SIMD3(Float(D[i * 4]), Float(D[i * 4 + 1]), Float(D[i * 4 + 2])) + 0.5, .zero, SIMD3(repeating: 255))
                    out[i * 4] = UInt8(v.x); out[i * 4 + 1] = UInt8(v.y); out[i * 4 + 2] = UInt8(v.z)
                }
            }
        } } }
        guard let data = CGDataProvider(data: Data(out) as CFData) else { return nil }
        return CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: w * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.noneSkipLast.rawValue), provider: data, decode: nil, shouldInterpolate: true, intent: .defaultIntent)
    }

    private static func stick(_ c: Canvas, _ p: Place, _ paint: OwnPaint, _ numbered: Bool, _ w: CGFloat, _ h: CGFloat) {
        guard p.box.count == 4, p.at.count == 6 else { return }
        c.g.saveGState()
        defer { c.g.restoreGState() }
        c.g.clip(to: CGRect(x: p.box[0] * w, y: p.box[1] * h, width: p.box[2] * w, height: p.box[3] * h))
        c.g.concatenate(CGAffineTransform(a: p.at[0] * w, b: p.at[1] * h, c: p.at[2] * w, d: p.at[3] * h, tx: p.at[4] * w, ty: p.at[5] * h))
        if p.number {
            if numbered, paint.number > 0 { figures(c, paint, on: p.under ? paint.bottom : paint.top, edge: !p.under && paint.pattern != "plain") }
        } else if let e = GameData.own.emblems.first(where: { $0.id == paint.emblem }) {
            c.fill(OwnData.rgb(e.disc))
            c.g.fillEllipse(in: CGRect(x: 0, y: 0, width: 100, height: 100))
            c.g.translateBy(x: 13, y: 13)
            c.g.scaleBy(x: 0.74, y: 0.74)
            for l in e.layers {
                c.fill(OwnData.rgb(l.colour))
                c.g.addPath(OwnData.path(l.path))
                c.g.fillPath()
            }
        }
    }
    /// In the colour of the bands, unless it would hardly be seen. `edge`: with the plain colour round it, on a pattern.
    private static func figures(_ c: Canvas, _ paint: OwnPaint, on paper: String, edge: Bool) {
        func light(_ hex: String) -> Float { let v = OwnData.rgb(hex); return (0.3 * Float(v >> 16 & 255) + 0.59 * Float(v >> 8 & 255) + 0.11 * Float(v & 255)) / 255 }
        let colour = abs(light(paint.bands) - light(paper)) > 0.18 ? OwnData.rgb(paint.bands) : light(paper) > 0.5 ? 0x1c2128 : 0xf2f1ea
        let all = String(paint.number).compactMap(\.wholeNumberValue).map { OwnData.path(GameData.own.digits[$0]) }, k: CGFloat = all.count > 1 ? 0.78 : 0.95
        c.g.translateBy(x: 50 - (CGFloat(all.count) * 70 - 10) * k / 2, y: 50 - 50 * k)
        c.g.scaleBy(x: k, y: k)
        c.g.setLineJoin(.miter)
        var strokes: [(hex: Int, width: Float)] = [(colour, 15)]
        if edge { strokes.insert((OwnData.rgb(paint.top), 36), at: 0) }
        for (hex, width) in strokes {
            c.stroke(hex, width: width)
            for (i, d) in all.enumerated() {
                c.g.saveGState()
                c.g.translateBy(x: CGFloat(i) * 70, y: 0)
                c.g.addPath(d)
                c.g.strokePath()
                c.g.restoreGState()
            }
        }
    }

    private static func read(_ name: String) -> CGImage? { Exported.file(name, "webp").flatMap { CGImageSourceCreateWithURL($0 as CFURL, nil) }.flatMap { CGImageSourceCreateImageAtIndex($0, 0, nil) } }
    private static func pixels(_ i: CGImage, _ w: Int, _ h: Int, grey: Bool) -> [UInt8]? {
        var px = [UInt8](repeating: 0, count: w * h * (grey ? 1 : 4))
        let done = px.withUnsafeMutableBytes { b -> Bool in
            // Grey with the picture's own numbers, not turned into another scale.
            guard let c = CGContext(data: b.baseAddress, width: w, height: h, bitsPerComponent: 8, bytesPerRow: w * (grey ? 1 : 4), space: grey ? CGColorSpace(name: CGColorSpace.genericGrayGamma2_2)! : CGColorSpace(name: CGColorSpace.sRGB)!,
                                    bitmapInfo: grey ? CGImageAlphaInfo.none.rawValue : CGImageAlphaInfo.noneSkipLast.rawValue) else { return false }
            c.interpolationQuality = .medium
            c.draw(i, in: CGRect(x: 0, y: 0, width: w, height: h))
            return true
        }
        return done ? px : nil
    }
}
