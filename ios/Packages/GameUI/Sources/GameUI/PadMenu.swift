// The menus with a controller or a keyboard (combat/src/padmenu.ts): the stick, the cross or the arrows go to the nearest
// thing on that side, A or Return presses it, B or Esc goes back.
import Core
import GameController
import Observation
import QuartzCore
import SwiftUI

@MainActor @Observable final class PadMenu {
    struct Target {
        var layer: Int, frame: CGRect, press: () -> Void
        /// Sliders: left and right change them.
        var adjust: ((Int) -> Void)?
    }
    /// What has the ring; nil until a controller or a keyboard is used.
    private(set) var focus: String?
    @ObservationIgnored var targets: [String: Target] = [:]
    /// Where to begin.
    @ObservationIgnored var first: String?
    @ObservationIgnored var onBack: () -> Void = {}
    @ObservationIgnored var onStart: () -> Void = {}
    @ObservationIgnored var onPage: (Int) -> Void = { _ in }
    @ObservationIgnored private var before: Set<Key> = []
    @ObservationIgnored private var tilt = (x: 0, y: 0, again: 0.0)
    @ObservationIgnored private var started = false

    enum Key: Hashable { case ok, back, start, left, right }

    /// Buttons that are held when the screen appears don't count until they are pressed again.
    func run() async {
        started = false
        while !Task.isCancelled {
            let (x, y, down) = Self.read()
            step(x: x, y: y, down: down, now: CACurrentMediaTime())
            try? await Task.sleep(for: .milliseconds(16))
        }
    }
    func step(x: Int, y: Int, down: Set<Key>, now: Double) {
        let fresh = started ? down.subtracting(before) : []
        before = down
        started = true
        if fresh.contains(.back) { onBack() } else if fresh.contains(.start) { onStart() } else if fresh.contains(.left) { onPage(-1) } else if fresh.contains(.right) { onPage(1) }
        else if fresh.contains(.ok) {
            if let f = focus, let on = targets[f], on.layer == top { on.press() } else { move(0, 0) }
        }
        // Once, and again and again after a while.
        let new = x != tilt.x || y != tilt.y
        if x != 0 || y != 0, new || now > tilt.again { move(x, y); tilt.again = now + (new ? 0.38 : 0.13) }
        tilt.x = x; tilt.y = y
    }
    private var top: Int { targets.values.map(\.layer).max() ?? 0 }

    func move(_ x: Int, _ y: Int) {
        let layer = top, all = targets.filter { $0.value.layer == layer }
        guard let at = focus, let here = all[at] else {
            focus = first.flatMap { all[$0] == nil ? nil : $0 } ?? all.min { ($0.value.frame.minY, $0.value.frame.minX) < ($1.value.frame.minY, $1.value.frame.minX) }?.key
            return
        }
        if x != 0, let adjust = here.adjust { adjust(x); return }
        if let to = Self.nearest(here.frame, all.filter { $0.key != at }, x, x != 0 ? 0 : y) { focus = to }
    }
    /// What is straight ahead comes before what is off to a side.
    static func nearest(_ from: CGRect, _ all: [String: Target], _ x: Int, _ y: Int) -> String? {
        var best: String?, least = CGFloat.infinity
        for (id, target) in all {
            let r = target.frame
            let ahead = x > 0 ? r.minX - from.maxX : x < 0 ? from.minX - r.maxX : y > 0 ? r.minY - from.maxY : from.minY - r.maxY
            if ahead < -6 { continue }
            let gap = x != 0 ? max(0, r.minY - from.maxY, from.minY - r.maxY) : max(0, r.minX - from.maxX, from.minX - r.maxX)
            let off = x != 0 ? abs(r.midY - from.midY) : abs(r.midX - from.midX)
            let cost = max(0, ahead) + gap * 3 + off * 0.35
            if cost < least { (best, least) = (id, cost) }
        }
        return best
    }
    private static func read() -> (Int, Int, Set<Key>) {
        var x: Float = 0, y: Float = 0, down: Set<Key> = []
        for c in GCController.controllers() {
            guard let g = c.extendedGamepad else { continue }
            x += g.leftThumbstick.xAxis.value + g.dpad.xAxis.value
            y -= g.leftThumbstick.yAxis.value + g.dpad.yAxis.value
            if g.buttonA.isPressed { down.insert(.ok) }
            if g.buttonB.isPressed { down.insert(.back) }
            if g.buttonMenu.isPressed { down.insert(.start) }
            if g.leftShoulder.isPressed { down.insert(.left) }
            if g.rightShoulder.isPressed { down.insert(.right) }
        }
        if let k = GCKeyboard.coalesced?.keyboardInput {
            func on(_ c: GCKeyCode) -> Bool { k.button(forKeyCode: c)?.isPressed == true }
            x += (on(.rightArrow) ? 1 : 0) - (on(.leftArrow) ? 1 : 0)
            y += (on(.downArrow) ? 1 : 0) - (on(.upArrow) ? 1 : 0)
            if on(.returnOrEnter) || on(.spacebar) { down.insert(.ok) }
            if on(.escape) { down.insert(.back) }
        }
        return (abs(x) > 0.55 ? (x > 0 ? 1 : -1) : 0, abs(y) > 0.55 ? (y > 0 ? 1 : -1) : 0, down)
    }
}

extension EnvironmentValues {
    @Entry var padMenu: PadMenu? = nil
    /// Screens on top of others have a higher one; only the highest listens.
    @Entry var padLayer = 0
}

private struct PadTarget: ViewModifier {
    let id: String, radius: CGFloat, press: () -> Void, adjust: ((Int) -> Void)?
    @Environment(\.padMenu) private var menu
    @Environment(\.padLayer) private var layer
    @Environment(\.isEnabled) private var enabled
    @State private var frame = CGRect.zero
    func body(content: Content) -> some View {
        // The closures change with every update of the view. Nothing observes the list, so this is safe here.
        let _ = refresh()
        content
            .overlay { if menu?.focus == id { RoundedRectangle(cornerRadius: radius + 3).strokeBorder(.white, lineWidth: 3).padding(-4).allowsHitTesting(false) } }
            .onGeometryChange(for: CGRect.self) { $0.frame(in: .global) } action: { frame = $0; register() }
            .onChange(of: enabled) { register() }
            .onDisappear { menu?.targets[id] = nil }
            .id(id)
    }
    private func refresh() { menu?.targets[id]?.press = press; menu?.targets[id]?.adjust = adjust }
    private func register() { menu?.targets[id] = enabled && frame.width > 0 ? .init(layer: layer, frame: frame, press: press, adjust: adjust) : nil }
}
extension View {
    /// Reachable with a controller or the arrow keys.
    func padTarget(_ id: String, radius: CGFloat = 12, adjust: ((Int) -> Void)? = nil, press: @escaping () -> Void) -> some View { modifier(PadTarget(id: id, radius: radius, press: press, adjust: adjust)) }
    /// Scrolls to what has the ring.
    func padScroll(_ menu: PadMenu?, _ proxy: ScrollViewProxy) -> some View { onChange(of: menu?.focus) { _, to in if let to { withAnimation(.easeOut(duration: 0.15)) { proxy.scrollTo(to) } } } }
    /// The root of a screen: listens while it is there.
    func padRoot(_ menu: PadMenu) -> some View { environment(\.padMenu, menu).task { await menu.run() } }
}
