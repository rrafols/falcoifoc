// Paint and markings of the aircraft, drawn into one texture seen from above, below and the side, with small squares of
// plain colour for everything that isn't painted (combat/src/planes/livery.ts).
import Core
import CoreGraphics
import Foundation
import simd

/// Plain colours, sRGB. On the texture they are squares, so that a whole aircraft can be drawn with one material.
enum Swatch: Int, CaseIterable, Sendable {
    case metal = 0x5c6166, steel = 0xb9bec2, dark = 0x17181a, leather = 0x4a2f1c, yellow = 0xe0a81c, inside = 0x3a3d38, canopy = 0x2c3a42, charred = 0x2a2624
    var index: Int { Swatch.allCases.firstIndex(of: self)! }
}

func linear(_ hex: Int) -> Vec3 {
    func c(_ shift: Int) -> Float { let v = Float((hex >> shift) & 255) / 255; return v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
    return V(c(16), c(8), c(0))
}

/// A bitmap drawn like a web canvas: y down, colours in sRGB. Each has its own memory, so any thread will do.
struct Canvas {
    let g: CGContext
    private static let space = CGColorSpace(name: CGColorSpace.sRGB)!
    /// `scale`: pixels per unit.
    init(_ width: Int, _ height: Int, scale: CGFloat = 1, clear: Bool = false) {
        g = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0, space: Canvas.space, bitmapInfo: (clear ? CGImageAlphaInfo.premultipliedLast : .noneSkipLast).rawValue | CGBitmapInfo.byteOrder32Big.rawValue)!
        g.translateBy(x: 0, y: CGFloat(height))
        g.scaleBy(x: scale, y: -scale)
    }
    static func color(_ hex: Int, _ alpha: CGFloat = 1) -> CGColor {
        CGColor(colorSpace: space, components: [CGFloat((hex >> 16) & 255) / 255, CGFloat((hex >> 8) & 255) / 255, CGFloat(hex & 255) / 255, alpha])!
    }
    func fill(_ hex: Int, _ alpha: CGFloat = 1) { g.setFillColor(Canvas.color(hex, alpha)) }
    func stroke(_ hex: Int, _ alpha: CGFloat = 1, width: Float) { g.setStrokeColor(Canvas.color(hex, alpha)); g.setLineWidth(CGFloat(width)) }
    func rect(_ x: Float, _ y: Float, _ w: Float, _ h: Float) { g.fill(rectangle(x, y, w, h)) }
    func rectangle(_ x: Float, _ y: Float, _ w: Float, _ h: Float) -> CGRect { CGRect(x: CGFloat(x), y: CGFloat(y), width: CGFloat(w), height: CGFloat(h)) }
    func line(_ a: Vec2, _ b: Vec2) { g.strokeLineSegments(between: [point(a), point(b)]) }
    func point(_ p: Vec2) -> CGPoint { CGPoint(x: CGFloat(p.x), y: CGFloat(p.y)) }
    static func gradient(_ stops: [(Int, CGFloat, CGFloat)]) -> CGGradient {
        CGGradient(colorsSpace: space, colors: stops.map { color($0.0, $0.1) } as CFArray, locations: stops.map { $0.2 })!
    }
}

/// The same row of numbers as in the web game, so that the camouflage is the same.
struct Dice {
    var seed: Int
    mutating func roll() -> Float { seed = seed * 16807 % 2147483647; return Float(seed & 0xffff) / Float(0xffff) }
}

struct Livery {
    enum View { case top, bottom, side, plainTop, plainBottom }
    struct Colours { var top: Int, blotches: [Int] = [], bottom: Int, splinter = false }

    static func colours(_ p: Paint) -> Colours {
        switch p {
        case .rep: Colours(top: 0x4a5a34, bottom: 0x9fb2bd)
        case .natSand: Colours(top: 0xc2a878, blotches: [0x5f6b3c, 0x7a5636], bottom: 0xb9c0c0)
        case .natGrey: Colours(top: 0x737c78, blotches: [0x68726e], bottom: 0xa9bbc4)
        case .natSplinter: Colours(top: 0x6d7862, blotches: [0x4d5a48, 0x6b5a48], bottom: 0xa3b6c0, splinter: true)
        case .blue: Colours(top: 0x1f5fae, bottom: 0xa9c8e6)
        case .red: Colours(top: 0xb3241d, bottom: 0xe0a49c)
        case .silver: Colours(top: 0xb4bbc0, bottom: 0xc6ccd0)
        case .desert: Colours(top: 0xc6a56b, blotches: [0x8a6a3f, 0xa98650], bottom: 0x9cc0d6)
        case .forest: Colours(top: 0x4d6138, blotches: [0x37482a, 0x6b6a3d], bottom: 0xa7b7b0)
        case .night: Colours(top: 0x20262e, blotches: [0x2a323c], bottom: 0x171b21)
        case .sea: Colours(top: 0x2f5b78, blotches: [0x4d7f98, 0x244559], bottom: 0xc3d3da)
        case .gold: Colours(top: 0xc79a2e, bottom: 0xdcbf73)
        case .own, .mates: Colours(top: OwnData.rgb(OwnPaint.current.top), bottom: OwnData.rgb(OwnPaint.current.bottom))
        }
    }
    /// Colour of the bands of the made-up squadrons; nil = historical.
    static func band(_ p: Paint) -> Int? {
        switch p {
        case .rep, .natSand, .natGrey, .natSplinter: nil
        case .blue, .red, .desert, .sea: 0xf2f1ea
        case .silver: 0x1f5fae
        case .forest: 0xffd166
        case .night: 0x8ecbff
        case .gold: 0x14202b
        case .own, .mates: OwnData.rgb(OwnPaint.current.bands)
        }
    }

    /// The sheet as drawn: from above | from below, then the side, then plain patches. The texture may be smaller.
    static let W: Float = 2048, H: Float = 3200, planH: Float = 2048, sideH: Float = 1024
    private let shape: Shape, paint: Paint
    private let x0: Float, length: Float, half: Float, z0: Float, height: Float

    init(_ s: Shape, _ paint: Paint) {
        shape = s; self.paint = paint
        let hulls = s.fuselage + (s.bodies ?? []).flatMap(\.sections), xs = hulls.map(\.x) + s.engines.map(\.at.x)
        x0 = min(xs.min()!, s.fin.x - s.fin.chord - 0.2) - 0.1
        length = xs.max()! + 0.1 - x0
        half = s.id.spec.span / 2 + 0.05
        z0 = -max(hulls.map { $0.bottom - $0.z }.max()!, (s.fin.below ?? 0) - s.fin.z) - 0.1
        height = max(s.fin.z + s.fin.height, hulls.map { $0.top + $0.z }.max()!) + 0.2 - z0
    }

    /// Texture coordinates of a point in one of the views.
    func uv(_ view: View, _ p: Vec3) -> Vec2 {
        let u = simd_clamp((p.x - x0) / length, 0.002, 0.998), v = simd_clamp((p.y + half) / (2 * half), 0.001, 0.999)
        let H = Livery.H, planH = Livery.planH, sideH = Livery.sideH
        switch view {
        case .top: return [u / 2, v * planH / H]
        case .bottom: return [0.5 + u / 2, v * planH / H]
        case .side: return [u, (planH + 2 + simd_clamp(1 - (p.z - z0) / height, 0, 1) * (sideH - 4)) / H]
        case .plainTop: return [256 / Livery.W, (H - 64) / H]
        case .plainBottom: return [768 / Livery.W, (H - 64) / H]
        }
    }
    static func uv(_ s: Swatch) -> Vec2 { [(1024 + 128 * (Float(s.index) + 0.5)) / W, (H - 64) / H] }

    // MARK: Painting

    func image(width: Int) -> CGImage? {
        let W = Livery.W, H = Livery.H, planH = Livery.planH, sideH = Livery.sideH, s = shape
        let c = Canvas(width, width * Int(H) / Int(W), scale: CGFloat(width) / CGFloat(W)), col = Livery.colours(paint)
        c.fill(col.top); c.rect(0, 0, W, H)
        c.fill(col.bottom); c.rect(W / 2, 0, W / 2, planH)

        // Camouflage on the top and side views, always the same for a type.
        let name = Array(s.id.rawValue.utf8)
        var dice = Dice(seed: 7 + Int(name[0]) * 31 + Int(name[1]))
        view(c, .top) { camouflage(c, col, &dice, x0, -half, length, half * 2) }
        view(c, .side) {
            camouflage(c, col, &dice, x0, z0, length, height)
            // Lighter underside, softly blended.
            let low = s.fuselage.count > 4 ? s.fuselage[4].bottom : 1
            c.g.drawLinearGradient(Canvas.gradient([(col.bottom, 0, 0), (col.bottom, 1, 1)]), start: CGPoint(x: 0, y: CGFloat(-0.32 * low)), end: CGPoint(x: 0, y: CGFloat(-0.62 * low)), options: .drawsAfterEndLocation)
        }
        if let band = Livery.band(paint) { squadron(c, band) } else if paint == .rep { republican(c) } else { nationalist(c) }
        detail(c, &dice)

        c.fill(col.top); c.rect(0, planH + sideH, 512, 128)
        c.fill(col.bottom); c.rect(512, planH + sideH, 512, 128)
        for sw in Swatch.allCases { c.fill(sw.rawValue); c.rect(1024 + Float(sw.index) * 128, planH + sideH, 128, 128) }
        return c.g.makeImage()
    }

    /// Draws in metres: (x, y) seen from above or below, (x, z) from the side.
    private func view(_ c: Canvas, _ v: View, _ draw: () -> Void) {
        let W = Livery.W, planH = Livery.planH, sideH = Livery.sideH
        c.g.saveGState()
        if v == .side {
            c.g.clip(to: c.rectangle(0, planH, W, sideH))
            c.g.concatenate(CGAffineTransform(a: CGFloat(W / length), b: 0, c: 0, d: CGFloat(-(sideH - 4) / height), tx: CGFloat(-x0 * W / length), ty: CGFloat(planH + 2 + (sideH - 4) * (z0 + height) / height)))
        } else {
            let ox = v == .top ? 0 : W / 2
            c.g.clip(to: c.rectangle(ox, 0, W / 2, planH))
            c.g.concatenate(CGAffineTransform(a: CGFloat(W / 2 / length), b: 0, c: 0, d: CGFloat(planH / (2 * half)), tx: CGFloat(ox - x0 * W / 2 / length), ty: CGFloat(planH / 2)))
        }
        draw()
        c.g.restoreGState()
    }

    private func camouflage(_ c: Canvas, _ col: Colours, _ dice: inout Dice, _ x: Float, _ y: Float, _ w: Float, _ h: Float) {
        let size: Float = col.splinter ? 1.7 : length > 10 ? 1 : 0.42
        for colour in col.blotches {
            c.fill(colour)
            for _ in 0..<Int((w * h / (size * size * 5)).rounded(.up)) {
                let cx = x + dice.roll() * w, cy = y + dice.roll() * h, n = col.splinter ? 4 : 9, r = size * (0.6 + dice.roll())
                c.g.beginPath()
                c.g.addLines(between: (0..<n).map { k in
                    let a = Float(k) / Float(n) * tau, q = r * (col.splinter ? 0.8 + dice.roll() * 0.9 : 0.7 + dice.roll() * 0.5)
                    return c.point([cx + cos(a) * q, cy + sin(a) * q])
                })
                c.g.fillPath()
            }
        }
    }

    /// Bands on the wings, the fuselage and the rudder.
    private func squadron(_ c: Canvas, _ band: Int) {
        let span = shape.id.spec.span
        c.fill(band)
        for v in [View.top, .bottom] { view(c, v) {
            for s: Float in [-1, 1] { c.rect(x0, s * span * 0.36 - span * 0.035, length, span * 0.07) }
            c.rect(-2.15, -0.6, 0.45, 1.2)
        } }
        view(c, .side) {
            c.rect(-2.15, -1, 0.45, 2.2)
            if shape.fin.hidden == true { return }
            let r = rudder
            c.rect(r.x, r.y, r.z, r.w)
        }
    }

    private func republican(_ c: Canvas) {
        let span = shape.id.spec.span, red = 0xb3261e
        for v in [View.top, .bottom] { view(c, v) {
            c.fill(red)
            for s: Float in [-1, 1] { c.rect(x0, s > 0 ? span * 0.37 : -span * 0.46, length, span * 0.09) }
            c.rect(-2.15, -0.6, 0.6, 1.2)
        } }
        view(c, .side) {
            c.fill(red)
            c.rect(-2.15, -1, 0.6, 2.2)
            let r = rudder
            for (i, colour) in [0x5b2a6e, 0xd9a520, red].enumerated() { c.fill(colour); c.rect(r.x, r.y + r.w * Float(i) / 3, r.z, r.w / 3 + 0.01) }
        }
    }

    private func nationalist(_ c: Canvas) {
        let span = shape.id.spec.span, big = span > 15, w = shape.wings[0], chordAt = w.x - w.chord * (big ? 0.62 : 0.5)
        func saltire(_ x: Float, _ y: Float, _ rx: Float, _ ry: Float, _ t: Float, _ colour: Int) {
            c.stroke(colour, width: t)
            c.line([x - rx, y - ry], [x + rx, y + ry]); c.line([x - rx, y + ry], [x + rx, y - ry])
        }
        func dot(_ x: Float, _ y: Float, _ r: Float) { c.fill(0x17181a); c.g.fillEllipse(in: c.rectangle(x - r, y - r, 2 * r, 2 * r)) }
        let r: Float = big ? 1.05 : 0.55
        for v in [View.top, .bottom] { view(c, v) {
            for s: Float in [-1, 1] {
                let tip = span * 0.5, wide = span * 0.085
                c.fill(0xe9e8e0); c.rect(x0, s > 0 ? tip - wide : -tip, length, wide)
                dot(chordAt, s * span * 0.33, r)
                saltire(chordAt, s * span * 0.33, r * 0.62, r * 0.62, r * 0.2, 0xe9e8e0)
            }
        } }
        view(c, .side) {
            dot(big ? -4.6 : -1.95, big ? 0.2 : 0.06, big ? 0.62 : 0.3)
            let r = rudder
            c.fill(0xe9e8e0); c.rect(r.x, r.y, r.z, r.w)
            saltire(r.x + r.z / 2, r.y + r.w / 2, r.z * 0.42, r.w * 0.36, r.z * 0.16, 0x17181a)
        }
    }

    /// Rectangle round the rudder in the side view: x, z, width, height.
    private var rudder: SIMD4<Float> {
        let f = shape.fin, hinge = f.x - f.chord * 0.55, back = min(f.x - f.chord, f.x - f.sweep - f.tipChord)
        return [back - 0.05, f.z - (f.below ?? 0), hinge - back + 0.05, f.height + (f.below ?? 0) + 0.1]
    }

    // MARK: Wear

    /// Panel lines, rivets, fabric ribs, scratches, soot and dirt. There are no separate sheets for relief and bare metal
    /// here: a light edge beside each line stands for the relief.
    private func detail(_ c: Canvas, _ dice: inout Dice) {
        let s = shape, big = length > 14, fabric = s.wheels != nil && !big, px = length / (Livery.W / 2), span = half * 2, w = s.wings[0], W = Livery.W, H = Livery.H
        func line(_ a: Vec2, _ b: Vec2) {
            let len = distance(a, b), n = Int(len / (big ? 0.16 : 0.075)), d = (b - a) / len, across = Vec2(-d.y, d.x) * px
            c.stroke(0xffffff, 0.1, width: 1.3 * px); c.line(a + across * 1.7, b + across * 1.7)
            c.stroke(0x000000, 0.36, width: 1.7 * px); c.line(a, b)
            guard n > 1 else { return }
            // Rivets on both sides of the joint.
            c.fill(0x000000, 0.16)
            c.g.fill((1..<n).flatMap { i in [-1, 1].map { k -> CGRect in let p = a + (b - a) * Float(i) / Float(n) + across * 5 * Float(k); return c.rectangle(p.x - px * 0.7, p.y - px * 0.7, 1.4 * px, 1.4 * px) } })
        }
        func soot(_ x: Float, _ y: Float, _ length: Float, _ width: Float, _ alpha: CGFloat) {
            // Dirt carried back by the airflow.
            c.g.saveGState()
            c.g.beginPath()
            c.g.addLines(between: [c.point([x, y - width / 2]), c.point([x, y + width / 2]), c.point([x - length, y + width]), c.point([x - length, y - width])])
            c.g.clip()
            c.g.drawLinearGradient(Canvas.gradient([(0x120f0c, 0, 0), (0x120f0c, alpha, 0.12), (0x120f0c, 0, 1)]), start: c.point([x, 0]), end: c.point([x - length, 0]), options: [])
            c.g.restoreGState()
        }
        func edge(_ f: Float) -> Float { w.at(1, f).le }
        let gap: Float = big ? 0.75 : fabric ? 0.32 : 0.62
        for v in [View.top, .bottom] { view(c, v) {
            let back = w.x - w.chord * 1.05, front = w.x + 0.05, inner = s.fuselage[s.fuselage.count / 2].w
            for y in stride(from: -half + gap / 2, to: half, by: gap) where abs(y) >= inner {
                if fabric {
                    // Cloth over ribs: soft ridges, light on one side and dark on the other.
                    c.fill(0xffffff, 0.09); c.rect(back, y - 0.02, front - back, 0.03)
                    c.fill(0x000000, 0.12); c.rect(back, y + 0.015, front - back, 0.02)
                } else { line([back, y], [front, y]) }
            }
            if !fabric {
                // Spars and flaps follow the sweep.
                let tip = w.stations[max(0, w.stations.count - 2)]
                for k: Float in [0.17, 0.42, 0.7] { for sgn: Float in [-1, 1] { line([w.x - k * w.chord, 0], [w.x - tip[1] - k * w.chord * tip[2], sgn * tip[0] * w.semispan]) } }
            }
            for x in stride(from: x0 + gap, to: w.x - w.chord * 1.05, by: gap * 1.3) { line([x, -0.9], [x, 0.9]) }
            // Hatches.
            for _ in 0..<(big ? 26 : 12) {
                let y = (dice.roll() - 0.5) * span * 0.8, x = w.x - w.chord * (0.2 + 0.45 * dice.roll()), a = 0.1 + dice.roll() * 0.12, b = 0.08 + dice.roll() * 0.1
                line([x, y], [x + a, y]); line([x, y + b], [x + a, y + b]); line([x, y], [x, y + b]); line([x + a, y], [x + a, y + b])
            }
            // Bare metal along the leading edge and where people walk.
            c.fill(0xaab0b3, 0.75)
            for i in 0..<1500 {
                let sgn: Float = dice.roll() < 0.5 ? -1 : 1, f = dice.roll(), root = dice.roll() < 0.3
                let p: Vec2 = root ? [w.x - dice.roll() * w.chord * 0.8, sgn * (0.45 + dice.roll() * 0.5)] : [edge(f) - pow(dice.roll(), 3) * 0.22, sgn * f * w.semispan]
                let r = dice.roll(), d = (0.3 + r * r * 1.9) * px * 1.5, wide = d * (0.8 + Float(i % 5) * 0.25)
                c.g.fillEllipse(in: c.rectangle(p.x - wide, p.y - d * 0.6, wide * 2, d * 1.2))
            }
            // Soot behind the engines, oil and dirt running back.
            for e in s.engines {
                let x = e.at.x - (e.jet ? e.length : e.radius > 0 ? e.length + 0.3 : 1.6)
                soot(x, e.at.y, big ? 5 : 3.2, max(0.28, e.radius * 0.7), 0.2)
                for _ in 0..<9 { soot(x - dice.roll() * 0.5, e.at.y + (dice.roll() - 0.5) * max(0.5, e.radius * 1.5), 1.5 + dice.roll() * 2.5, 0.05 + dice.roll() * 0.12, 0.2) }
            }
            for _ in 0..<70 { soot(w.x - dice.roll() * w.chord, (dice.roll() - 0.5) * span * 0.95, 0.3 + dice.roll() * 0.9, 0.012 + dice.roll() * 0.03, CGFloat(0.1 + dice.roll() * 0.12)) }
        } }
        view(c, .side) {
            for x in stride(from: x0 + gap, to: x0 + length, by: gap * 1.25) { line([x, z0], [x, z0 + height * 0.75]) }
            for z: Float in [0.24, -0.22] { line([x0, z + 0.12], [x0 + length, z * (big ? 1.8 : 1)]) }
            if let e = s.engines.first, e.radius == 0 { soot(e.at.x - 0.8, 0.1, 3.8, 0.3, 0.45) }
            for _ in 0..<60 { soot(x0 + dice.roll() * length, z0 + dice.roll() * height * 0.6, 0.3 + dice.roll() * 1.1, 0.01 + dice.roll() * 0.03, CGFloat(0.08 + dice.roll() * 0.14)) }
            c.fill(0xaab0b3, 0.6)
            for _ in 0..<300 {
                let x = x0 + dice.roll() * length, z = z0 + dice.roll() * height * 0.6, d = (1 + dice.roll() * 2) * px
                c.rect(x, z, d * 1.5, d)
            }
        }
        // Sun-bleached and uneven paint.
        let light = Canvas.gradient([(0xfffaeb, 0.07, 0), (0xfffaeb, 0, 1)]), shade = Canvas.gradient([(0x000000, 0.08, 0), (0x000000, 0, 1)])
        for _ in 0..<260 {
            let p = c.point([dice.roll() * W, dice.roll() * H]), q = CGFloat(40 + dice.roll() * 190)
            c.g.drawRadialGradient(dice.roll() < 0.5 ? light : shade, startCenter: p, startRadius: 0, endCenter: p, endRadius: q, options: [])
        }
    }
}
