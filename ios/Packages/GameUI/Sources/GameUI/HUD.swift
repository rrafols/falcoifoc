// The instruments over the picture (combat/src/hud.ts), drawn in one Canvas every frame.
import Core
import SwiftUI
import simd

/// Covers the whole screen, under ControlsView. `size` is that of the 3D picture in points.
public struct HUDView: View {
    let frame: Frame, size: CGSize, map: CGImage?, mapSpan: Float, credits: String?, insets: EdgeInsets?, settings: GameSettings
    @State private var memory = HUDMemory()
    @Environment(\.accessibilityReduceMotion) private var still

    /// `map`: a photo of `mapSpan` × `mapSpan` metres around the battle's centre, north up. `credits`: of the photos in the picture, in small print.
    public init(frame: Frame, size: CGSize, settings: GameSettings, map: CGImage? = nil, mapSpan: Float = 22_000, credits: String? = "PNOA, CC BY 4.0 scne.es", insets: EdgeInsets? = nil) {
        self.frame = frame; self.size = size; self.settings = settings; self.map = map; self.mapSpan = mapSpan; self.credits = credits; self.insets = insets
    }

    public var body: some View {
        let layout = ControlLayout(size: size, insets: insets ?? Screen.insets, stickOnRight: settings.stickOnRight, scale: settings.controlSize)
        Canvas { ctx, _ in
            memory.see(frame)
            var painter = HUDPainter(g: ctx, frame: frame, layout: layout, map: map, mapSpan: mapSpan, credits: credits, helper: settings.aimingMarker, palette: Palette(safe: settings.colourBlind), memory: memory, still: still)
            painter.draw()
        }
        .frame(width: size.width, height: size.height)
        .ignoresSafeArea()
        .allowsHitTesting(false)
        .accessibilityElement()
        .accessibilityLabel(summary)
    }
    private var summary: String {
        let h = frame.hud
        #if os(iOS)
        guard UIAccessibility.isVoiceOverRunning else { return "" }
        #endif
        return ["\(t("Score")) \(h.score)", "\(t("Wave")) \(h.wave)", "\(ui("Health")) \(Int(h.health * 100)) %", h.banner, h.radio?.text].compactMap { $0 }.joined(separator: ". ")
    }
}

/// What has to be remembered from one frame to the next.
final class HUDMemory {
    var struck = -9.0, hit = -9.0, missiles = 0, last = -1.0
    /// Each frame once, even if it is drawn twice.
    func see(_ f: Frame) {
        if f.time < last { struck = -9; hit = -9; missiles = 0 } // a new game
        else if f.time == last { return }
        last = f.time
        missiles = max(missiles, f.hud.missiles)
        for s in f.sounds {
            if s.kind == .struck { struck = f.time } else if s.kind == .hit { hit = f.time }
        }
    }
}

struct Projection {
    let camera: CameraState, size: CGSize, focal: CGFloat, turn: Quat
    init(_ c: CameraState, _ size: CGSize) {
        camera = c; self.size = size; turn = c.orientation.inverse
        focal = size.height / 2 / CGFloat(tan(max(0.05, c.fov) / 2))
    }
    /// Behind the camera, `behind`, and the point is mirrored: the same side of the screen as the way to turn.
    func callAsFunction(_ p: Vec3) -> (at: CGPoint, behind: Bool) {
        let v = turn.act(p - camera.position), z = CGFloat(max(0.1, abs(v.z)))
        return (CGPoint(x: size.width / 2 + CGFloat(v.x) / z * focal, y: size.height / 2 - CGFloat(v.y) / z * focal), v.z > -0.1)
    }
}

struct HUDPainter {
    var g: GraphicsContext
    let frame: Frame, layout: ControlLayout, map: CGImage?, mapSpan: Float, credits: String?, helper: Bool, palette: Palette, memory: HUDMemory, still: Bool
    private var hud: HUDState { frame.hud }
    private var w: CGFloat { layout.size.width }
    private var h: CGFloat { layout.size.height }
    private var s: CGFloat { layout.large ? 1.3 : 1 }
    private var project: Projection { Projection(frame.camera, layout.size) }
    private static let ink = Color(hex: 0x0a1016).opacity(0.6), soft = Color(hex: 0xdfe7ee), empty = Color.white.opacity(0.22)
    /// Things that blink: on for the first part of each period.
    private func blink(_ period: Double, _ on: Double = 0.6) -> Bool { still || frame.time.truncatingRemainder(dividingBy: period) < period * on }

    mutating func draw() {
        guard w > 0, h > 0 else { return }
        if hud.cinema {
            let bar = h * 0.09
            g.fill(Path(CGRect(x: 0, y: 0, width: w, height: bar)), with: .color(.black))
            g.fill(Path(CGRect(x: 0, y: h - bar, width: w, height: bar)), with: .color(.black))
            return banner(bar)
        }
        let me = frame.planes.first(where: \.isPlayer)
        veils()
        markers(me)
        if me != nil || hud.battery != nil { sights() }
        if let ready = hud.battery { battery(ready) } else if let me { instruments(me); warnings(me) }
        let below = top()
        minimap(me)
        feed()
        radio()
        banner(below)
    }

    // MARK: tools

    private func text(_ string: String, _ at: CGPoint, _ size: CGFloat, _ color: Color = .white, _ anchor: UnitPoint = .center, bold: Bool = false, width: CGFloat? = nil, plain: Bool = false) {
        let base = Text(verbatim: string).font(.system(size: size, weight: bold ? .bold : .medium)).monospacedDigit()
        let light = g.resolve(base.foregroundStyle(color))
        var k: CGFloat = 1
        if let width { k = min(1, width / max(1, light.measure(in: CGSize(width: 4000, height: 200)).width)) }
        var c = g
        c.translateBy(x: at.x, y: at.y)
        if k < 1 { c.scaleBy(x: k, y: k) }
        if !plain {
            // Dark all round, so that it can be read over snow; `plain` is for texts on a panel.
            let dark = g.resolve(base.foregroundStyle(Color.black.opacity(0.6))), o = size * 0.055
            for (dx, dy) in [(o, o), (-o, o), (o, -o), (-o, -o)] { c.draw(dark, at: CGPoint(x: dx, y: dy), anchor: anchor) }
        }
        c.draw(light, at: .zero, anchor: anchor)
    }
    private func measure(_ string: String, _ size: CGFloat, bold: Bool = false) -> CGFloat {
        g.resolve(Text(verbatim: string).font(.system(size: size, weight: bold ? .bold : .medium)).monospacedDigit()).measure(in: CGSize(width: 4000, height: 200)).width
    }
    private func symbol(_ name: String, _ at: CGPoint, _ size: CGFloat, _ color: Color) {
        g.draw(g.resolve(Text(Image(systemName: name)).font(.system(size: size, weight: .bold)).foregroundStyle(color)), at: at)
    }
    private func panel(_ r: CGRect, _ radius: CGFloat = 10) { g.fill(Path(roundedRect: r, cornerRadius: radius), with: .color(Self.ink)) }
    private func bar(_ r: CGRect, _ k: Float, _ color: Color) {
        g.fill(Path(roundedRect: r, cornerRadius: r.height / 2), with: .color(Self.empty))
        let width = r.width * CGFloat(min(1, max(0, k)))
        if width > 0.5 { g.fill(Path(roundedRect: CGRect(x: r.minX, y: r.minY, width: width, height: r.height), cornerRadius: min(width, r.height) / 2), with: .color(color)) }
    }
    /// A line with a dark one under it.
    private func line(_ p: Path, _ color: Color, _ width: CGFloat) {
        g.stroke(p, with: .color(.black.opacity(0.45)), lineWidth: width + 1.6)
        g.stroke(p, with: .color(color), lineWidth: width)
    }
    private func far(_ d: Float) -> String { d > 950 ? decimal(d / 1000) + " km" : "\(Int((d / 10).rounded()) * 10) m" }

    // MARK: in the world

    private func markers(_ me: PlaneInstance?) {
        let project = project, from = me?.position ?? frame.camera.position
        var spans: [Int: PlaneID] = [:]
        spans.reserveCapacity(frame.planes.count)
        for p in frame.planes { spans[p.id] = p.plane }
        let foes = hud.markers.filter { $0.kind == .foe || $0.kind == .bomber || $0.kind == .boss }.map { ($0, simd_distance($0.position, from)) }.sorted { $0.1 < $1.1 }
        // With many aircraft about, only the closest have a name, and only the worst out of view an arrow.
        let named = Set(foes.prefix(3).map(\.0.id)), inner = CGRect(origin: .zero, size: layout.size).insetBy(dx: 20, dy: 20)
        var arrows = 0, used: [CGPoint] = [], bearings: [CGFloat] = []
        var groups: [(at: CGPoint, n: Int)] = []
        let crowd = frame.planes.count >= 45

        for m in hud.markers where m.kind == .friend || m.kind == .wingman {
            let d = simd_distance(m.position, from), p = project(m.position)
            guard !p.behind, inner.contains(p.at), d < (crowd ? 1200 : 6000) || m.kind == .wingman else { continue }
            // A small roof: another shape than the enemies, not only another colour.
            var roof = Path()
            roof.move(to: CGPoint(x: p.at.x - 7, y: p.at.y - 9)); roof.addLine(to: CGPoint(x: p.at.x, y: p.at.y - 15)); roof.addLine(to: CGPoint(x: p.at.x + 7, y: p.at.y - 9))
            line(roof, palette.friend.opacity(0.85), 1.8)
            if m.kind == .wingman || d < 900, let label = m.label { text(label, CGPoint(x: p.at.x, y: p.at.y - 24), 10 * s, palette.friend) }
        }
        for (m, d) in foes {
            let p = project(m.position), color = m.locked ? palette.gold : palette.foe
            guard !p.behind, inner.contains(p.at) else {
                guard arrows < 4, d < 1500 || m.locked || m.kind != .foe else { continue }
                var dx = p.at.x - w / 2, dy = p.at.y - h / 2
                if p.behind { dx = -dx; dy = abs(dy) + 1 }
                let a = atan2(dy, dx)
                // Several in the same direction: only the nearest, or their figures would cover each other.
                guard m.locked || !bearings.contains(where: { abs(atan2(sin($0 - a), cos($0 - a))) < 0.24 }) else { continue }
                arrows += 1
                bearings.append(a)
                let r = min(w, h) * 0.4, big: CGFloat = (m.kind == .foe ? 1 : 1.35) * s
                var c = g
                c.translateBy(x: w / 2 + cos(a) * r, y: h / 2 + sin(a) * r); c.rotate(by: .radians(a)); c.scaleBy(x: big, y: big)
                var arrow = Path()
                arrow.move(to: CGPoint(x: 13, y: 0)); arrow.addLine(to: CGPoint(x: -7, y: 8)); arrow.addLine(to: CGPoint(x: -3, y: 0)); arrow.addLine(to: CGPoint(x: -7, y: -8)); arrow.closeSubpath()
                c.stroke(arrow, with: .color(.black.opacity(0.6)), lineWidth: 3)
                c.fill(arrow, with: .color(color))
                text(far(d), CGPoint(x: w / 2 + cos(a) * (r - 24 * s), y: h / 2 + sin(a) * (r - 17 * s)), 10 * s, color)
                continue
            }
            if crowd, d > 800, m.kind == .foe, !m.locked, !named.contains(m.id) {
                if let i = groups.firstIndex(where: { abs($0.at.x - p.at.x) < 46 && abs($0.at.y - p.at.y) < 30 }) { groups[i].n += 1; continue }
                groups.append((p.at, 1))
            }
            let span = CGFloat(spans[m.id]?.spec.span ?? 11), size = max(9, span * project.focal * 0.62 / CGFloat(max(1, simd_distance(m.position, frame.camera.position))))
            if size < 90 {
                let k = size * 0.4
                var c = Path()
                for (sx, sy) in [(-1.0, -1.0), (1, -1), (1, 1), (-1, 1)] as [(CGFloat, CGFloat)] {
                    c.move(to: CGPoint(x: p.at.x + sx * size, y: p.at.y + sy * (size - k))); c.addLine(to: CGPoint(x: p.at.x + sx * size, y: p.at.y + sy * size)); c.addLine(to: CGPoint(x: p.at.x + sx * (size - k), y: p.at.y + sy * size))
                }
                line(c, color, m.locked ? 2.4 : 1.6)
                if named.contains(m.id) || m.kind != .foe || m.locked, m.locked || m.kind != .foe || d < 2000 {
                    let name = m.label ?? spans[m.id]?.spec.nick ?? ""
                    text("\(name) \(far(d))", CGPoint(x: p.at.x, y: p.at.y - size - 10 * s), 11 * s, color, bold: m.locked)
                }
                if m.health < 0.98, d < 1500 || m.kind == .boss {
                    let r = CGRect(x: p.at.x - 18, y: p.at.y + size + 5, width: 36, height: 4)
                    g.fill(Path(r.insetBy(dx: -1, dy: -1)), with: .color(Self.ink)); bar(r, m.health, color)
                }
            }
        }
        for q in groups where q.n > 1 {
            g.stroke(Path(roundedRect: CGRect(x: q.at.x - 24, y: q.at.y - 15, width: 48, height: 30), cornerRadius: 8), with: .color(palette.foe), lineWidth: 1.3)
            text("\(q.n)", CGPoint(x: q.at.x, y: q.at.y - 24), 12 * s, palette.foe, bold: true)
        }
        for m in hud.markers where m.kind == .asset || m.kind == .ground {
            let d = simd_distance(m.position, from), p = project(m.position)
            guard !p.behind, inner.contains(p.at), m.kind == .asset || d < 4500 else { continue }
            let color = m.kind == .asset ? palette.friend : palette.foe
            var q = p.at
            if m.kind == .asset || m.label != nil {
                // One above the other when they are in the same place.
                while used.contains(where: { abs($0.x - q.x) < 110 * s && abs($0.y - q.y) < 27 * s }) { q.y -= 27 * s }
                used.append(q)
                text("\(m.label ?? "") \(far(d))", CGPoint(x: q.x, y: q.y - 24 * s), 10.5 * s, color)
            }
            var down = Path()
            down.move(to: CGPoint(x: q.x, y: q.y - 5)); down.addLine(to: CGPoint(x: q.x - 6, y: q.y - 14)); down.addLine(to: CGPoint(x: q.x + 6, y: q.y - 14)); down.closeSubpath()
            g.stroke(down, with: .color(.black.opacity(0.5)), lineWidth: 2)
            g.fill(down, with: .color(m.locked ? palette.gold : color))
        }
        if let lock = hud.lock, hud.missiles > 0 {
            let p = project(lock), q: CGFloat = 20 * s
            if !p.behind {
                var c = Path()
                c.addLines([CGPoint(x: p.at.x, y: p.at.y - q), CGPoint(x: p.at.x + q, y: p.at.y), CGPoint(x: p.at.x, y: p.at.y + q), CGPoint(x: p.at.x - q, y: p.at.y)]); c.closeSubpath()
                line(c, palette.gold, 2.2)
            }
        }
    }

    private func sights() {
        let project = project
        if let bomb = hud.bombSight {
            let p = project(bomb)
            if !p.behind {
                var c = Path(ellipseIn: CGRect(x: p.at.x - 12, y: p.at.y - 12, width: 24, height: 24))
                c.move(to: CGPoint(x: p.at.x - 18, y: p.at.y)); c.addLine(to: CGPoint(x: p.at.x + 18, y: p.at.y)); c.move(to: CGPoint(x: p.at.x, y: p.at.y - 18)); c.addLine(to: CGPoint(x: p.at.x, y: p.at.y + 18))
                line(c, Color(hex: 0xff9f43), 2.4)
            }
        }
        if helper, let lead = hud.lead {
            let p = project(lead)
            if !p.behind {
                line(Path(ellipseIn: CGRect(x: p.at.x - 8, y: p.at.y - 8, width: 16, height: 16)), palette.gold, 2.2)
                g.fill(Path(ellipseIn: CGRect(x: p.at.x - 2, y: p.at.y - 2, width: 4, height: 4)), with: .color(palette.gold))
            }
        }
        guard let sight = hud.sight else { return }
        let p = project(sight)
        guard !p.behind else { return }
        var cross = Path()
        for (dx, dy) in [(1.0, 0.0), (-1, 0), (0, 1), (0, -1)] as [(CGFloat, CGFloat)] { cross.move(to: CGPoint(x: p.at.x + dx * 6, y: p.at.y + dy * 6)); cross.addLine(to: CGPoint(x: p.at.x + dx * 16, y: p.at.y + dy * 16)) }
        line(cross, .white, 1.8)
        if frame.time - memory.hit < 0.18 {
            var x = Path()
            for (dx, dy) in [(1.0, 1.0), (-1, 1), (1, -1), (-1, -1)] as [(CGFloat, CGFloat)] { x.move(to: CGPoint(x: p.at.x + dx * 8, y: p.at.y + dy * 8)); x.addLine(to: CGPoint(x: p.at.x + dx * 16, y: p.at.y + dy * 16)) }
            line(x, palette.gold, 2.8)
        }
    }

    /// Red edges when hit, and the sight closing in from hard turns.
    private func veils() {
        let c = CGPoint(x: w / 2, y: h / 2), whole = Path(CGRect(origin: .zero, size: layout.size)), age = (frame.time - memory.struck) / 0.5
        if age >= 0, age < 1 {
            g.fill(whole, with: .radialGradient(Gradient(colors: [Color(hex: 0xbe140a).opacity(0), Color(hex: 0xbe140a).opacity((still ? 0.2 : 0.3) * (1 - age))]), center: c, startRadius: h * 0.35, endRadius: hypot(w, h) * 0.55))
        }
        let k = CGFloat(min(1, max(0, (hud.strain - 0.45) / 0.55))), dim = k * k * (3 - 2 * k)
        if dim > 0 {
            let far = hypot(w, h) / 2
            g.fill(whole, with: .radialGradient(Gradient(colors: [.clear, .black.opacity(0.95 * min(1, dim * 1.5))]), center: c, startRadius: far * (0.75 - 0.6 * dim), endRadius: far * (1.25 - 0.55 * dim)))
        }
    }

    // MARK: the aircraft

    private var corner: CGPoint { CGPoint(x: layout.margins.leading, y: layout.margins.top) }
    private var gauges: CGSize { CGSize(width: 156 * s, height: 92 * s) }

    /// At the battery: the gun, how ready the big ones are, and the heat.
    private func battery(_ ready: Float) {
        let x = corner.x, y = corner.y, k = s, r = CGRect(origin: corner, size: CGSize(width: gauges.width + 6 + 78 * k, height: gauges.height))
        panel(r)
        text(t("Anti-aircraft battery"), CGPoint(x: x + 10 * k, y: y + 16 * k), 13 * k, palette.gold, .leading, bold: true, width: r.width - 20 * k, plain: true)
        func row(_ i: Int, _ name: String, _ value: Float, _ color: Color, _ label: String) {
            let cy = y + (38 + CGFloat(i) * 19) * k
            text(name, CGPoint(x: x + 10 * k, y: cy), 11 * k, Self.soft, .leading, width: 84 * k, plain: true)
            bar(CGRect(x: x + 100 * k, y: cy - 3 * k, width: 84 * k, height: 6 * k), value, color)
            text(label, CGPoint(x: r.maxX - 8 * k, y: cy), 11 * k, .white, .trailing, bold: true, width: 42 * k, plain: true)
        }
        let left = hud.health
        row(0, t("This gun"), left, left > 0.6 ? palette.good : left > 0.3 ? palette.gold : palette.foe, "\(Int((left * 100).rounded()))%")
        row(1, t("Big guns"), ready, ready >= 1 ? palette.good : palette.gold, "× \(hud.lives)")
        row(2, t("Gun heat"), hud.heat, hud.jammed ? palette.foe : hud.heat > 0.7 ? palette.gold : .white, hud.jammed ? t("HOT") : "")
    }
    private func instruments(_ me: PlaneInstance) {
        let x = corner.x, y = corner.y, k = s
        panel(CGRect(origin: corner, size: gauges))
        func big(_ value: Int, _ unit: String, _ right: CGFloat, _ color: Color) {
            text("\(value)", CGPoint(x: right, y: y + 17 * k), 20 * k, color, .trailing, bold: true, plain: true)
            text(unit, CGPoint(x: right + 3 * k, y: y + 20 * k), 10 * k, Self.soft, .leading, plain: true)
        }
        big(Int(hud.speed.rounded()), "km/h", x + 45 * k, hud.stalling ? palette.foe : .white)
        big(Int(hud.altitude.rounded()), "m", x + 132 * k, .white)
        func row(_ i: Int, _ icon: String, _ value: Float, _ color: Color, _ label: String) {
            let cy = y + (40 + CGFloat(i) * 17) * k
            symbol(icon, CGPoint(x: x + 14 * k, y: cy), 10.5 * k, color)
            bar(CGRect(x: x + 27 * k, y: cy - 3 * k, width: 80 * k, height: 6 * k), value, color)
            text(label, CGPoint(x: x + 148 * k, y: cy), 10.5 * k, .white, .trailing, bold: true, width: 37 * k, plain: true)
        }
        let left = hud.health
        row(0, "heart.fill", left, left > 0.6 ? palette.good : left > 0.3 ? palette.gold : palette.foe, "\(Int((left * 100).rounded()))%")
        row(1, "chevron.up.2", hud.boost, me.boosting ? palette.gold : palette.friend, "\(Int((hud.boost * 100).rounded()))%")
        if let ammo = hud.ammo {
            let full = Float(me.plane.spec.ammo) * Float(max(1, me.plane.spec.guns.count))
            row(2, "scope", full > 0 ? Float(ammo) / full : 0, ammo > 0 ? .white : palette.foe, number(ammo))
        } else { row(2, "flame.fill", hud.heat, hud.jammed ? palette.foe : hud.heat > 0.7 ? palette.gold : .white, hud.jammed ? t("HOT") : "") }

        // The aircraft from above, nose up, and what it carries.
        let box = CGRect(x: x + gauges.width + 6, y: y, width: 78 * k, height: gauges.height)
        panel(box)
        let n = max(memory.missiles, hud.missiles, hud.bombs)
        condition(me, CGPoint(x: box.midX, y: y + (n > 0 ? 32 : 43) * k), (n > 0 ? 0.76 : 0.95) * k)
        if n > 0 {
            let have = max(hud.missiles, hud.bombs), each = min(12 * k, (box.width - 12) / CGFloat(n))
            for i in 0..<n {
                let r = CGRect(x: box.midX + (CGFloat(i) - CGFloat(n - 1) / 2) * each - 7 * k, y: y + 71 * k, width: 14 * k, height: 15 * k)
                var shape = MissileShape().path(in: r)
                if hud.bombs > 0 { shape = shape.applying(CGAffineTransform(translationX: 0, y: r.midY * 2).scaledBy(x: 1, y: -1)) }
                g.fill(shape, with: .color(i < have ? palette.gold : Self.empty))
            }
        }
    }
    private func condition(_ me: PlaneInstance, _ c: CGPoint, _ k: CGFloat) {
        func part(_ name: String) -> Float { hud.parts[name] ?? hud.health }
        func shape(_ value: Float, _ pts: [(CGFloat, CGFloat)]) {
            var p = Path()
            p.addLines(pts.map { CGPoint(x: c.x + $0.0 * k, y: c.y + $0.1 * k) }); p.closeSubpath()
            g.fill(p, with: .color(palette.health(value)))
        }
        for (side, wing, tip, q) in [("wingL", Core.Section.wingL, Core.Section.tipL, -1.0), ("wingR", .wingR, .tipR, 1)] as [(String, Core.Section, Core.Section, CGFloat)] {
            let v = me.missing.contains(wing) ? 0 : part(side)
            shape(v, [(5 * q, -14), (29.5 * q, -9.1), (29.5 * q, 0.6), (5 * q, 2)])
            shape(me.missing.contains(tip) ? 0 : v, [(30 * q, -9), (40 * q, -7), (40 * q, 0), (30 * q, 0.6)])
        }
        shape(me.missing.contains(.tail) ? 0 : part("tail"), [(-3, 28), (-15, 34), (-15, 39), (0, 37), (15, 39), (15, 34), (3, 28)])
        shape(part("tank"), [(-4, -9), (4, -9), (4, 5), (-4, 5)])
        shape(part("cockpit"), [(-4, 6), (4, 6), (3, 27), (-3, 27)])
        let n = max(1, hud.parts.keys.filter { $0.hasPrefix("engine") }.count), inline = me.plane == .do335
        for i in 0..<n {
            let x: CGFloat = n == 1 || inline ? 0 : 15 * (CGFloat(n - 1) / 2 - CGFloat(i)) * -2 / CGFloat(max(1, n - 1)), y: CGFloat = inline && i == 1 ? 15 : n > 1 && !inline ? -14 : -21
            shape(me.deadEngines.contains(i) ? 0 : part("engine\(i)"), [(x - 4, y - 10), (x + 4, y - 10), (x + 4, y + 10), (x - 4, y + 10)])
        }
        // The same holes as on the aircraft: the ones underneath are only rings.
        for m in hud.marks {
            let r = CGFloat(min(3.4, max(1.1, m.radius * 13))) * k, dot = Path(ellipseIn: CGRect(x: c.x + CGFloat(m.x) * k - r, y: c.y + CGFloat(m.y) * k - r, width: r * 2, height: r * 2))
            if m.below { g.stroke(dot, with: .color(Color(hex: 0x10161c).opacity(0.6)), lineWidth: 0.8 * k) } else { g.fill(dot, with: .color(Color(hex: 0x10161c))) }
        }
    }

    private func warnings(_ me: PlaneInstance) {
        let x = w / 2, wide = w * 0.42
        func warn(_ s0: String, _ y: CGFloat, _ size: CGFloat, _ color: Color) { text(s0, CGPoint(x: x, y: h * y), size * s, color, bold: true, width: wide) }
        if let left = hud.outside {
            warn(t("EDGE OF THE AREA"), 0.7, 18, palette.foe)
            warn(ui("Turn back! {n}", ["n": Int(left.rounded(.up))]), 0.76, 15, .white)
        } else if hud.clearance + me.velocity.z * 3 < 15, me.velocity.z < 0 { warn(t("PULL UP"), 0.7, 25, palette.foe) }
        else if hud.stalling { warn(t("STALL · lower the nose"), 0.7, 18, palette.foe) }
        else if hud.ammo != nil, simd_length(me.velocity) > me.plane.spec.vne * 0.95 { warn(t("TOO FAST"), 0.7, 18, palette.foe) }
        let engines = hud.parts.filter { $0.key.hasPrefix("engine") }.map(\.value)
        if hud.onFire { if blink(0.7) { warn(t("FIRE · boost to blow it out"), 0.82, 17, Color(hex: 0xff9f43)) } }
        else if !engines.isEmpty, engines.allSatisfy({ $0 <= 0 }) { warn(t("ENGINE DEAD · you are gliding"), 0.82, 16, palette.foe) }
        else if !engines.isEmpty, engines.reduce(0, +) / Float(engines.count) < 0.35 { warn(t("ENGINE FAILING"), 0.82, 15, palette.foe) }
        else if hud.ice > 0.35 { warn(t("ICE {n}% · boost to melt it", ["n": Int(hud.ice * 100)]), 0.82, hud.ice > 0.7 ? 17 : 14, Color(hex: 0xd8f0ff)) }
    }

    // MARK: the battle

    /// Returns where it ends.
    private func top() -> CGFloat {
        let k = s, mid = w / 2
        // As wide as fits between the gauges and the map's buttons.
        let half = min(mid - corner.x - gauges.width - 6 - 78 * k - 8, layout.circle(.pause).centre.x - layout.circle(.pause).radius - 8 - mid), wide = min(300 * k, half * 2)
        var y = layout.margins.top
        panel(CGRect(x: mid - wide / 2, y: y, width: wide, height: 50 * k))
        let score = number(hud.score), combo = hud.combo > 1 ? "×\(decimal(hud.combo, whole: true))" : ""
        text(score, CGPoint(x: mid, y: y + 18 * k), 25 * k, palette.gold, bold: true, plain: true)
        if !combo.isEmpty { text(combo, CGPoint(x: mid + wide / 2 - 10 * k, y: y + 18 * k), 19 * k, palette.gold, .trailing, bold: true, plain: true) }
        let status = hud.wave > 0
            ? t(hud.battery != nil ? "Wave {n}   ·   enemies {red}   ·   guns {lives}" : "Wave {n}   ·   enemies {red}   ·   aircraft {lives}", ["n": hud.waves.map { "\(hud.wave) / \($0)" } ?? "\(hud.wave)", "red": hud.enemies, "lives": hud.lives])
            : t("blue {blue}   ·   red {red}   ·   kills {kills}   ·   aircraft {lives}", ["blue": hud.friends, "red": hud.enemies, "kills": hud.kills, "lives": hud.lives])
        text(status, CGPoint(x: mid, y: y + 39 * k), 11.5 * k, Self.soft, width: wide - 16, plain: true)
        y += 54 * k
        if !hud.assets.isEmpty {
            let n = CGFloat(hud.assets.count), each = min(110 * k, (wide + 6) / n) - 6, x0 = mid - (n * (each + 6) - 6) / 2
            for (i, a) in hud.assets.enumerated() {
                let r = CGRect(x: x0 + CGFloat(i) * (each + 6), y: y, width: each, height: 24 * k)
                panel(r, 6)
                text(a.name, CGPoint(x: r.midX, y: y + 9 * k), 10.5 * k, a.value > 0 ? .white : Color(hex: 0x9aa4b0), width: each - 8, plain: true)
                bar(CGRect(x: r.minX + 6, y: y + 17 * k, width: each - 12, height: 4 * k), a.value, a.value > 0.6 ? palette.good : a.value > 0.3 ? palette.gold : palette.foe)
            }
            y += 28 * k
        }
        if let b = hud.boss {
            panel(CGRect(x: mid - wide / 2, y: y, width: wide, height: 30 * k))
            text(b.name, CGPoint(x: mid - wide / 2 + 10, y: y + 10 * k), 11.5 * k, palette.foe, .leading, bold: true, width: wide - 60, plain: true)
            text("\(Int((b.value * 100).rounded(.up)))%", CGPoint(x: mid + wide / 2 - 10, y: y + 10 * k), 11 * k, Self.soft, .trailing, plain: true)
            bar(CGRect(x: mid - wide / 2 + 10, y: y + 19 * k, width: wide - 20, height: 6 * k), b.value, palette.foe)
            y += 34 * k
        }
        let recent = hud.popups.filter { $0.age < 1.8 }.suffix(4)
        for (i, p) in recent.enumerated() {
            let a = Double(p.age / 1.8)
            var c = self
            c.g.opacity = min(1, (1 - a) * 2.5)
            c.text(p.text, CGPoint(x: mid, y: h * 0.62 - CGFloat(recent.count - 1 - i) * 21 * k - (still ? 0 : CGFloat(a) * 14)), 16 * k, palette.gold, bold: true, width: w * 0.45)
        }
        return y
    }

    private func minimap(_ me: PlaneInstance?) {
        let r = layout.mapDiameter / 2, c = layout.mapCentre, at = me?.position ?? .zero
        let reach = frame.fence > 0 ? frame.fence * 0.95 : 5000, k = r / CGFloat(reach) // points per metre
        let nose = me.map { $0.orientation.act(Vec3(1, 0, 0)) } ?? Vec3(0, 1, 0), up = CGFloat(atan2(nose.x, nose.y)) // the map turns with the aircraft
        let circle = Path(ellipseIn: CGRect(x: c.x - r, y: c.y - r, width: r * 2, height: r * 2))
        var m = g
        m.fill(circle, with: .color(Color(hex: 0x282e28).opacity(0.75)))
        m.clip(to: circle)
        m.translateBy(x: c.x, y: c.y)
        var turned = m
        turned.rotate(by: .radians(-up))
        if let map {
            let side = CGFloat(mapSpan) * k
            var photo = turned
            photo.opacity = 0.75
            photo.draw(Image(decorative: map, scale: 1), in: CGRect(x: CGFloat(-at.x) * k - side / 2, y: CGFloat(at.y) * k - side / 2, width: side, height: side))
        }
        func spot(_ p: Vec3) -> CGPoint { CGPoint(x: CGFloat(p.x - at.x) * k, y: CGFloat(at.y - p.y) * k) }
        if frame.fence > 0 {
            let f = CGFloat(frame.fence) * k, o = spot(.zero)
            turned.stroke(Path(ellipseIn: CGRect(x: o.x - f, y: o.y - f, width: f * 2, height: f * 2)), with: .color(palette.foe), lineWidth: 2)
        }
        for a in hud.markers where a.kind == .asset || a.kind == .ground {
            let p = spot(a.position), q: CGFloat = a.kind == .asset ? 3.5 : 2
            turned.fill(Path(CGRect(x: p.x - q, y: p.y - q, width: q * 2, height: q * 2)), with: .color(a.kind == .ground ? palette.foe : a.health > 0 ? palette.good : .gray))
        }
        // At night the map only shows what is seen.
        let seen: Set<Int>? = frame.conditions.time == .night ? Set(hud.markers.map(\.id)) : nil
        for p in frame.planes where !p.isPlayer && p.damage < 1 {
            if let seen, !seen.contains(p.id) { continue }
            var q = spot(p.position)
            let d = hypot(q.x, q.y)
            if d > r - 6 {
                if p.side == .rep { continue }
                q = CGPoint(x: q.x * (r - 6) / d, y: q.y * (r - 6) / d)
            }
            var one = turned
            one.translateBy(x: q.x, y: q.y); one.rotate(by: .radians(Double(atan2(p.velocity.x, p.velocity.y))))
            let big: CGFloat = p.plane.spec.guns.isEmpty ? 6.5 : 4.5
            var tri = Path()
            tri.addLines([CGPoint(x: 0, y: -big), CGPoint(x: big * 0.75, y: big * 0.8), CGPoint(x: -big * 0.75, y: big * 0.8)]); tri.closeSubpath()
            one.stroke(tri, with: .color(.black.opacity(0.7)), lineWidth: 1.6)
            one.fill(tri, with: .color(p.side == .rep ? palette.friend : palette.foe))
        }
        var mine = Path()
        mine.addLines([CGPoint(x: 0, y: -8), CGPoint(x: 5.5, y: 6), CGPoint(x: 0, y: 3), CGPoint(x: -5.5, y: 6)]); mine.closeSubpath()
        m.stroke(mine, with: .color(.black.opacity(0.7)), lineWidth: 2)
        m.fill(mine, with: .color(.white))
        g.stroke(circle, with: .color(.white.opacity(0.45)), lineWidth: 1.2)
        text("N", CGPoint(x: c.x - sin(up) * (r - 9), y: c.y - cos(up) * (r - 9)), 11 * s, palette.gold, bold: true)
    }

    private func feed() {
        let y = corner.y + gauges.height + 12 * s
        for (i, line) in hud.feed.suffix(3).enumerated() { text(line, CGPoint(x: corner.x + 2, y: y + CGFloat(i) * 15 * s), 11 * s, Self.soft, .leading, width: w * 0.28) }
    }
    private func radio() {
        var bottom = h - max(6, layout.insets.bottom * 0.5)
        if let credits {
            text(t("Photos: {who}", ["who": credits]), CGPoint(x: w / 2, y: h - 7), 8, .white.opacity(0.75))
            bottom = h - 15
        }
        guard let r = hud.radio else { return }
        // Between the stick and the buttons, in two lines if it is long.
        let size = 13 * s, who = "\(r.who):", a = measure(who, size, bold: true) + 7
        let left = layout.stickOnRight ? layout.circle(.next).centre.x + layout.circle(.next).radius : layout.margins.leading + 130 * s
        let right = layout.stickOnRight ? w - layout.margins.trailing - 130 * s : layout.circle(.next).centre.x - layout.circle(.next).radius
        let most = max(200, right - left - 28 - a)
        let lines = wrap(r.text, size, most), wide = a + (lines.map { measure($0, size) }.max() ?? 0), high = CGFloat(lines.count) * size * 1.3 + 10
        let mid = min(max(w / 2, left + wide / 2 + 12), right - wide / 2 - 12), x = mid - wide / 2, y = bottom - high
        panel(CGRect(x: x - 12, y: y, width: wide + 24, height: high))
        for (i, l) in lines.enumerated() {
            let cy = y + 5 + size * 0.65 + CGFloat(i) * size * 1.3
            if i == 0 { text(who, CGPoint(x: x, y: cy), size, palette.friend, .leading, bold: true, plain: true) }
            text(l, CGPoint(x: x + a, y: cy), size, .white, .leading, plain: true)
        }
    }
    private func wrap(_ s0: String, _ size: CGFloat, _ width: CGFloat) -> [String] {
        if measure(s0, size) <= width { return [s0] }
        var out = [""]
        for word in s0.split(separator: " ") {
            let next = out[out.count - 1].isEmpty ? String(word) : out[out.count - 1] + " " + word
            if measure(next, size) > width, !out[out.count - 1].isEmpty { out.append(String(word)) } else { out[out.count - 1] = next }
        }
        return out
    }
    private func banner(_ below: CGFloat) {
        guard let b = hud.banner else { return }
        let lines = b.split(separator: "\n"), y0 = max(h * 0.24, below + 18 * s), most = w * 0.6
        // On a panel: enemies and their names are often behind it.
        let wide = lines.enumerated().map { measure(String($1), ($0 > 0 ? 14 : 21) * s, bold: true) }.max() ?? 0
        panel(CGRect(x: w / 2 - min(most, wide) / 2 - 14, y: y0 - 15 * s, width: min(most, wide) + 28, height: CGFloat(lines.count - 1) * 22 * s + 31 * s))
        for (i, l) in lines.enumerated() {
            text(String(l), CGPoint(x: w / 2, y: y0 + CGFloat(i) * 22 * s + (i > 0 ? 3 : 0)), (i > 0 ? 14 : 21) * s, i > 0 ? .white : palette.gold, bold: true, width: most, plain: true)
        }
    }
}
