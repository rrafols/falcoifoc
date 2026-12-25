// What the player does: fingers, tilting, game controllers, keyboard and trackpad, joined into one PlayerInput per step.
import Core
import GameController
import Observation
import QuartzCore
import simd
import SwiftUI

public enum ControlButton: String, CaseIterable, Sendable {
    case fire, missile, boost, brake, next, view, pause
    var name: String { t(["fire": "Fire", "missile": "Missile", "boost": "Boost", "brake": "Brake", "next": "Next enemy", "view": "Cockpit or chase view", "pause": "Pause"][rawValue]!) }
}

/// Where the buttons are, in points. The stick has the other half of the screen to itself.
public struct ControlLayout: Equatable, Sendable {
    public var size: CGSize, insets: EdgeInsets, stickOnRight: Bool, scale: CGFloat
    /// `scale`: of the buttons and the stick, as chosen in the settings.
    public init(size: CGSize, insets: EdgeInsets, stickOnRight: Bool = false, scale: Float = 1) { self.size = size; self.insets = insets; self.stickOnRight = stickOnRight; self.scale = CGFloat(scale) }

    var large: Bool { min(size.width, size.height) > 600 }
    /// Diameter of a normal button.
    var unit: CGFloat { (large ? 76 : min(64, max(50, size.height * 0.15))) * min(scale, large ? 1.4 : size.height / 330) }
    /// A tablet is held by the middle of its sides, not by its corners: the thumbs are higher up.
    var lift: CGFloat { large ? size.height * 0.14 : 0 }
    /// How far the stick goes.
    var reach: CGFloat { (large ? 66 : 54) * scale }
    /// The thumbs' corners stay free of the round corners and of the home indicator.
    var margins: EdgeInsets { EdgeInsets(top: max(insets.top, 8), leading: max(insets.leading, large ? 24 : 16), bottom: max(insets.bottom, large ? 24 : 14), trailing: max(insets.trailing, large ? 24 : 16)) }
    var mapDiameter: CGFloat { large ? 176 : min(124, max(96, size.height * 0.29)) }
    var mapCentre: CGPoint { CGPoint(x: size.width - margins.trailing - mapDiameter / 2, y: margins.top + mapDiameter / 2) }

    func circle(_ b: ControlButton) -> (centre: CGPoint, radius: CGFloat) {
        if b == .view || b == .pause {
            let r: CGFloat = large ? 26 : 22, x = mapCentre.x - mapDiameter / 2 - r - 10, y = margins.top + r
            return (CGPoint(x: x, y: b == .pause ? y : y + r * 2 + 10), r)
        }
        // From the corner, in buttons.
        let at: (CGFloat, CGFloat) = switch b {
        case .fire: (0.85, 0.85)
        case .missile: (2.35, 0.55)
        case .boost: (2.15, 1.8)
        case .brake: (0.8, 2.3)
        default: (3.6, 0.55)
        }
        let spread: CGFloat = large ? 1.18 : 1, x = at.0 * unit * spread, y = size.height - margins.bottom - lift - at.1 * unit * spread
        return (CGPoint(x: stickOnRight ? margins.leading + x : size.width - margins.trailing - x, y: y), unit * (b == .fire ? 0.78 : 0.5))
    }
    /// The nearest button under a finger, with some room around.
    func button(at p: CGPoint, hidden: Set<ControlButton> = []) -> ControlButton? {
        ControlButton.allCases.filter { !hidden.contains($0) }.map { b in (b, circle(b)) }
            .map { ($0.0, hypot(p.x - $0.1.centre.x, p.y - $0.1.centre.y) - $0.1.radius) }
            .filter { $0.1 < 10 }.min { $0.1 < $1.1 }?.0
    }
    func isStick(_ p: CGPoint) -> Bool { (p.x < size.width / 2) != stickOnRight }
    /// Where the stick waits for a thumb.
    var stickHome: CGPoint {
        let x = (large ? 120 : 92) + (stickOnRight ? margins.trailing : margins.leading)
        return CGPoint(x: stickOnRight ? size.width - x : x, y: size.height - margins.bottom - lift - (large ? 120 : 78) * scale)
    }
}

/// Collects the input. `take()` is for the game loop, once per step, on the main thread.
@MainActor @Observable public final class InputCollector {
    public let settings: GameSettings
    /// Pause button, P or Esc, or Menu on a controller.
    @ObservationIgnored public var onPause: () -> Void = {}

    // For ControlsView to draw.
    private(set) var stick: (centre: CGPoint, lean: CGVector)?
    private(set) var pressed: Set<ControlButton> = []
    /// A controller or keyboard is in use: the controls on the screen go away until a finger comes back.
    public private(set) var usingTouch = true

    @ObservationIgnored var layout = ControlLayout(size: CGSize(width: 800, height: 400), insets: EdgeInsets())
    @ObservationIgnored var hiddenButtons: Set<ControlButton> = []
    @ObservationIgnored var clock: () -> Double = CACurrentMediaTime
    @ObservationIgnored private var stickBy: Int?
    /// How far the aim may run ahead (PlayerInput.lead): sliding on the fire button needs some for a moment.
    @ObservationIgnored private var fineUntil = 0.0
    /// An enemy is right in front of the guns.
    @ObservationIgnored private var onTarget = false
    @ObservationIgnored private var holds: [Int: (button: ControlButton, since: Double, last: CGPoint)] = [:]
    /// Pressed and perhaps released again since the last step.
    @ObservationIgnored private var latched: Set<ControlButton> = []
    @ObservationIgnored private var taps: [ControlButton: Int] = [:]
    /// Fine aiming still to do, radians: right, up.
    @ObservationIgnored private var fine = CGVector.zero
    @ObservationIgnored private var last: Double?
    @ObservationIgnored private var before: Set<ControlButton> = []
    @ObservationIgnored private var smooth = SIMD3<Float>.zero
    /// Pointer of a trackpad or mouse: from the middle of the screen, -1..1.
    @ObservationIgnored private var pointer: CGVector?
    @ObservationIgnored private var target: Vec2?
    @ObservationIgnored let tilt = TiltReader()

    /// Fastest turn, radians per second: only to turn sliding on the fire button into a stick position.
    private static let turn = 1.9

    public init(settings: GameSettings) { self.settings = settings }

    /// Once per frame, before `take`: where to look while the target button is held.
    public func observe(_ frame: Frame) {
        target = nil
        onTarget = false
        if frame.hud.battery != nil {
            // On the ground the eyes are where the guns point, and shells reach further.
            if settings.autoFire, usingTouch, !frame.hud.cinema, !frame.hud.jammed, let lead = frame.hud.lead {
                let to = lead - frame.camera.position, far = simd_length(to)
                onTarget = far > 1 && far < 2200 && simd_dot(to / far, frame.camera.forward) > cos(min(0.12, 0.014 + 9 / far))
            }
            return
        }
        if settings.autoFire, usingTouch, !frame.hud.cinema, !frame.hud.jammed, let me = frame.planes.first(where: \.isPlayer), let lead = frame.hud.lead {
            let to = lead - me.position, far = simd_length(to)
            // As wide as an aircraft at that distance, and a little more.
            onTarget = far > 1 && far < 520 && simd_dot(to / far, me.orientation.act(Vec3(1, 0, 0))) > cos(min(0.12, 0.018 + 9 / far))
        }
        guard let me = frame.planes.first(where: \.isPlayer), let to = frame.hud.markers.first(where: { $0.locked && $0.kind != .friend && $0.kind != .wingman })?.position ?? frame.hud.lock else { return }
        let v = me.orientation.inverse.act(to - me.position)
        target = Vec2(-atan2(v.y, v.x), atan2(v.z, hypot(v.x, v.y)))
    }

    /// Lets go of everything: for pauses and between games.
    public func reset() {
        stickBy = nil; stick = nil; holds = [:]; pressed = []; latched = []; onTarget = false; fineUntil = 0; taps = [:]; fine = .zero; last = nil; before = []; smooth = .zero; pointer = nil
        tilt.reset()
    }

    /// The one-shot actions (missile, next target, view) come out exactly once.
    public func take() -> PlayerInput {
        let now = clock(), gap = last.map { now - $0 }, dt = min(0.1, max(0, gap ?? 0))
        last = now
        var out = PlayerInput()
        let up: Float = settings.invertPitch ? -1 : 1

        // Controller and keyboard.
        let direct = readDirect()
        // What was already held when the game started again (choosing an upgrade with A, say) doesn't count.
        let fresh = gap == nil || gap! > 0.4 ? [] : direct.down.subtracting(before)
        before = direct.down
        if !direct.idle { usingTouch = false; pointer = nil }
        for b in fresh where [.missile, .next, .view, .pause].contains(b) { taps[b, default: 0] += 1 }
        let ease = Float(1 - exp(-dt * 9))
        smooth += (simd_clamp(direct.stick, SIMD3(repeating: -1), SIMD3(repeating: 1)) - smooth) * (direct.analogue ? 1 : ease)
        if abs(smooth.x) + abs(smooth.y) + abs(smooth.z) < 0.002 { smooth = .zero }

        // Aiming: the stick on the screen, tilting, the pointer, and sliding on the fire button.
        var aim = Vec2.zero // right, up
        if let lean = stick?.lean { aim += curve(Vec2(Float(lean.dx), Float(-lean.dy)), dead: 0.06) }
        if let p = pointer { aim += curve(Vec2(Float(p.dx), Float(-p.dy)), dead: 0.05) }
        if settings.tilt, usingTouch, let lean = tilt.read() { aim += curve(lean, dead: 0.05) }
        aim.y *= up
        if dt > 0 {
            let most = Self.turn * dt
            let step = CGVector(dx: min(most, max(-most, fine.dx)), dy: min(most, max(-most, fine.dy)))
            fine.dx -= step.dx; fine.dy -= step.dy
            aim += Vec2(Float(step.dx / most), Float(step.dy / most) * up)
        }

        if direct.stick.x != 0 || direct.stick.y != 0 {
            // As a real stick: loops and rolls.
            out.assisted = false
            out.pitch = smooth.x; out.roll = smooth.y
        } else {
            out.pitch = min(1, max(-1, aim.y)); out.roll = min(1, max(-1, aim.x))
            // Under a thumb the aircraft goes where the stick leans, and stops turning when it is let go; a mouse points at places.
            if usingTouch { out.lead = max(min(1, simd_length(aim)), now < fineUntil ? 0.4 : 0) }
        }
        out.yaw = smooth.z
        let held = pressed.union(latched).union(direct.down)
        out.fire = held.contains(.fire) || onTarget; out.boost = held.contains(.boost); out.brake = held.contains(.brake) && !out.boost
        latched = []
        out.missile = once(.missile); out.nextTarget = once(.next); out.nextView = once(.view)
        out.look = direct.look
        if holding(.next, now) || direct.lookAtTarget, let target { out.look = target }
        if once(.pause) { onPause() }
        return out
    }
    private func once(_ b: ControlButton) -> Bool {
        guard let n = taps[b], n > 0 else { return false }
        taps[b] = n - 1
        return true
    }
    private func holding(_ b: ControlButton, _ now: Double) -> Bool { holds.values.contains { $0.button == b && now - $0.since > 0.25 } }
    /// Gentle near the middle, for aiming; the sensitivity bends the curve, so that the edge always gives everything.
    private func curve(_ v: Vec2, dead: Float) -> Vec2 {
        let far = simd_length(v)
        guard far > dead else { return .zero }
        return v / far * pow(min(1, (far - dead) / (1 - dead)), 1.7 / max(0.3, settings.sensitivity))
    }

    // MARK: fingers

    func touchBegan(_ id: Int, at p: CGPoint) {
        usingTouch = true; pointer = nil
        if let b = layout.button(at: p, hidden: hiddenButtons) {
            holds[id] = (b, clock(), p)
            pressed.insert(b)
            if b == .missile || b == .view || b == .pause { tap(b) } else if b != .next { latched.insert(b) }
        } else if stickBy == nil, layout.isStick(p) {
            stickBy = id
            stick = (p, .zero)
        }
    }
    func touchMoved(_ id: Int, to p: CGPoint) {
        if id == stickBy, let from = stick?.centre {
            var v = CGVector(dx: (p.x - from.x) / layout.reach, dy: (p.y - from.y) / layout.reach)
            let far = hypot(v.dx, v.dy)
            // Beyond its reach the stick comes along: turning the other way needs no way back to where the thumb began.
            var centre = from
            if far > 1 {
                v = CGVector(dx: v.dx / far, dy: v.dy / far)
                centre = CGPoint(x: p.x - v.dx * layout.reach, y: p.y - v.dy * layout.reach)
            }
            stick = (centre, v)
        } else if var h = holds[id], h.button == .fire {
            let k = 0.0021 * 1.6 * Double(settings.sensitivity)
            // Never more than half a turn's worth of a second behind the thumb.
            fine.dx = min(0.6, max(-0.6, fine.dx + (p.x - h.last.x) * k)); fine.dy = min(0.6, max(-0.6, fine.dy - (p.y - h.last.y) * k))
            h.last = p
            fineUntil = clock() + 0.5
            holds[id] = h
        }
    }
    func touchEnded(_ id: Int, cancelled: Bool = false) {
        if id == stickBy { stickBy = nil; stick = nil }
        guard let h = holds.removeValue(forKey: id) else { return }
        if !holds.values.contains(where: { $0.button == h.button }) { pressed.remove(h.button) }
        if h.button == .fire { fine = .zero }
        // A tap takes the next enemy; held, the view turns to it.
        if h.button == .next, !cancelled, clock() - h.since <= 0.25 { tap(.next) }
    }
    /// Also for VoiceOver and the pointer. At most two wait, so that a burst of taps doesn't go on for long.
    func tap(_ b: ControlButton) { taps[b] = min(2, taps[b, default: 0] + 1) }
    /// Trackpad or mouse: the farther from the middle, the harder the turn; a click fires.
    func pointerMoved(to p: CGPoint?) {
        guard let p else { pointer = nil; return }
        let r = min(layout.size.width, layout.size.height) * 0.42
        var v = CGVector(dx: (p.x - layout.size.width / 2) / r, dy: (p.y - layout.size.height / 2) / r)
        let far = hypot(v.dx, v.dy)
        if far > 1 { v = CGVector(dx: v.dx / far, dy: v.dy / far) }
        pointer = v
        usingTouch = false
    }
    func pointerButton(_ b: ControlButton, down: Bool) {
        if down {
            pressed.insert(b); latched.insert(b)
            if b == .missile { tap(b) }
        } else { pressed.remove(b) }
    }

    // MARK: controller and keyboard

    struct Direct {
        /// Nose up, roll right, nose right.
        var stick = SIMD3<Float>.zero, look = Vec2.zero, down: Set<ControlButton> = [], analogue = false, lookAtTarget = false
        var idle: Bool { stick == .zero && look == .zero && down.isEmpty && !lookAtTarget }
    }
    /// Instead of the real devices, in tests.
    @ObservationIgnored var fake: Direct?
    private func readDirect() -> Direct {
        if let fake { return fake }
        var d = Direct()
        let up: Float = settings.invertPitch ? -1 : 1
        func dead(_ v: Float) -> Float { abs(v) < 0.12 ? 0 : (v - 0.12 * (v < 0 ? -1 : 1)) / 0.88 }
        for c in GCController.controllers() {
            guard let g = c.extendedGamepad else { continue }
            // Pulling back (down) lifts the nose, as in the web game.
            let s = SIMD3(-dead(g.leftThumbstick.yAxis.value) * up, dead(g.leftThumbstick.xAxis.value), dead(g.rightThumbstick.xAxis.value))
            if s != .zero { d.analogue = true }
            d.stick += s
            let more = dead(g.rightThumbstick.yAxis.value)
            if more > 0.3 || g.leftTrigger.value > 0.3 { d.down.insert(.boost) }
            if more < -0.3 || g.leftShoulder.isPressed { d.down.insert(.brake) }
            if g.rightTrigger.value > 0.3 { d.down.insert(.fire) }
            if g.buttonA.isPressed || g.rightShoulder.isPressed { d.down.insert(.missile) }
            if g.buttonX.isPressed { d.down.insert(.next) }
            if g.buttonY.isPressed || g.buttonB.isPressed { d.down.insert(.view) }
            if g.buttonMenu.isPressed { d.down.insert(.pause) }
            d.look += Vec2(g.dpad.xAxis.value * 1.5, g.dpad.yAxis.value * 0.9)
        }
        if let k = GCKeyboard.coalesced?.keyboardInput {
            func on(_ codes: GCKeyCode...) -> Float { codes.contains { k.button(forKeyCode: $0)?.isPressed == true } ? 1 : 0 }
            d.stick += SIMD3(on(.downArrow) - on(.upArrow), on(.rightArrow, .keyD) - on(.leftArrow, .keyA), on(.keyE) - on(.keyQ))
            for (b, codes) in [(.fire, [.spacebar]), (.missile, [.keyF, .keyR]), (.boost, [.leftShift, .rightShift, .keyW]), (.brake, [.keyS]), (.next, [.tab]), (.view, [.keyC]), (.pause, [.keyP, .escape])] as [(ControlButton, [GCKeyCode])]
            where codes.contains(where: { k.button(forKeyCode: $0)?.isPressed == true }) { d.down.insert(b) }
            if on(.keyV) > 0 { d.lookAtTarget = true }
        }
        return d
    }
}
