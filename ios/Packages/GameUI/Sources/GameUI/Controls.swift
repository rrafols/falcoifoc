// The controls on the screen (combat/src/touch.ts): a stick wherever the thumb lands, buttons under the other one.
import Core
import SwiftUI

/// Over the picture and the instruments, on the whole screen (it ignores the safe area by itself).
public struct ControlsView: View {
    let input: InputCollector, hud: HUDState, insets: EdgeInsets?
    @State private var hadMissiles = false
    /// `insets`: only to force them; otherwise those of the window.
    public init(input: InputCollector, hud: HUDState, insets: EdgeInsets? = nil) { self.input = input; self.hud = hud; self.insets = insets }

    /// Without missiles in this battle there is no button for them, but one that has run out for now stays.
    private var hidden: Set<ControlButton> { hud.battery != nil ? [.boost, .brake, .view, .missile] : hadMissiles || hud.missiles > 0 || hud.bombs > 0 ? [] : [.missile] }

    public var body: some View {
        GeometryReader { g in
            let layout = ControlLayout(size: g.size, insets: insets ?? Screen.insets, stickOnRight: input.settings.stickOnRight, scale: input.settings.controlSize)
            ZStack {
                TouchSurface(input: input, layout: layout, hidden: hidden).accessibilityHidden(true)
                if !hud.cinema {
                  Group {
                    if input.usingTouch { stick(layout) }
                    ForEach(ControlButton.allCases.filter { !hidden.contains($0) && (input.usingTouch || $0 == .pause) }, id: \.self) { button($0, layout) }
                  }
                  .opacity(Double(input.settings.controlOpacity))
                }
            }
        }
        .ignoresSafeArea()
        .onChange(of: hud.missiles + hud.bombs, initial: true) { _, n in if n > 0 { hadMissiles = true } }
        .onChange(of: input.settings.stickOnRight) { input.reset() }
        .onDisappear { input.reset() }
    }

    private func stick(_ l: ControlLayout) -> some View {
        let on = input.stick, r = l.reach + 8
        return ZStack {
            Circle().fill(.black.opacity(0.2)).overlay(Circle().strokeBorder(.white.opacity(0.55), lineWidth: 2)).frame(width: r * 2, height: r * 2)
            Circle().fill(.white.opacity(0.6)).overlay(Circle().strokeBorder(.black.opacity(0.35), lineWidth: 1)).frame(width: r * 0.9, height: r * 0.9)
                .offset(x: (on?.lean.dx ?? 0) * l.reach, y: (on?.lean.dy ?? 0) * l.reach)
        }
        .opacity(on == nil ? 0.55 : 1)
        .position(on?.centre ?? l.stickHome)
        .allowsHitTesting(false)
        .accessibilityElement().accessibilityLabel(ui("Steering stick"))
    }

    private func button(_ b: ControlButton, _ l: ControlLayout) -> some View {
        let c = l.circle(b), on = input.pressed.contains(b), empty = b == .missile && hud.missiles == 0 && hud.bombs == 0
        return ZStack {
            Circle().fill(on ? Look.gold.opacity(0.55) : b == .fire ? Look.go.opacity(0.62) : .black.opacity(0.36))
            Circle().strokeBorder(on ? Look.gold : .white.opacity(0.6), lineWidth: 2)
            icon(b, c.radius).foregroundStyle(.white).shadow(color: .black.opacity(0.6), radius: 1.5)
            if b == .missile, !empty {
                Text(verbatim: "\(max(hud.missiles, hud.bombs))").font(.system(size: 12, weight: .bold)).monospacedDigit().foregroundStyle(.black)
                    .frame(width: 20, height: 20).background(Look.gold, in: Circle()).offset(x: c.radius * 0.72, y: -c.radius * 0.72)
            }
        }
        .opacity(empty ? 0.45 : 1)
        .frame(width: c.radius * 2, height: c.radius * 2)
        .position(c.centre)
        .allowsHitTesting(false)
        .accessibilityElement().accessibilityLabel(b == .missile && hud.bombs > 0 ? t("Bombs") : b.name)
        .accessibilityAddTraits(.isButton)
        .accessibilityAction { b == .fire || b == .boost || b == .brake ? pulse(b) : input.tap(b) }
    }
    @ViewBuilder private func icon(_ b: ControlButton, _ r: CGFloat) -> some View {
        switch b {
        case .missile: MissileShape().rotation(.degrees(hud.bombs > 0 ? 180 : 0)).frame(width: r * 1.15, height: r * 1.15)
        case .fire: Image(systemName: "scope").font(.system(size: r * 0.95, weight: .medium))
        case .boost: Image(systemName: "chevron.up.2").font(.system(size: r * 0.8, weight: .bold))
        case .brake: Image(systemName: "chevron.down.2").font(.system(size: r * 0.8, weight: .bold))
        case .next: Image(systemName: "dot.viewfinder").font(.system(size: r * 0.95, weight: .medium))
        case .view: Image(systemName: "camera.fill").font(.system(size: r * 0.72))
        case .pause: Image(systemName: "pause.fill").font(.system(size: r * 0.85))
        }
    }
    /// With VoiceOver there is no holding: a second of it.
    private func pulse(_ b: ControlButton) {
        input.pointerButton(b, down: true)
        Task { try? await Task.sleep(for: .seconds(1)); input.pointerButton(b, down: false) }
    }
}

/// Room taken by the notch, the round corners and the home indicator.
@MainActor enum Screen {
    static var insets: EdgeInsets {
        #if os(iOS)
        let window = UIApplication.shared.connectedScenes.compactMap { ($0 as? UIWindowScene)?.keyWindow }.first
        guard let i = window?.safeAreaInsets else { return EdgeInsets() }
        return EdgeInsets(top: i.top, leading: i.left, bottom: i.bottom, trailing: i.right)
        #else
        return EdgeInsets()
        #endif
    }
}

#if os(iOS)
import GameController
import UIKit

/// One view takes every touch, so that several at once never get in each other's way.
private struct TouchSurface: UIViewRepresentable {
    let input: InputCollector, layout: ControlLayout, hidden: Set<ControlButton>
    func makeUIView(context: Context) -> TouchView {
        let v = TouchView()
        v.input = input
        return v
    }
    func updateUIView(_ v: TouchView, context: Context) { input.layout = layout; input.hiddenButtons = hidden }
}
private final class TouchView: UIView {
    weak var input: InputCollector?
    override init(frame: CGRect) {
        super.init(frame: frame)
        isMultipleTouchEnabled = true
        backgroundColor = .clear
        // A real id: VoiceOver has its own elements, and tests find the surface by this name.
        accessibilityIdentifier = "controls"
        addGestureRecognizer(UIHoverGestureRecognizer(target: self, action: #selector(hover)))
        // Controller buttons are read by InputCollector: UIKit shouldn't use them, too.
        let pad = GCEventInteraction()
        pad.handledEventTypes = .gamepad
        addInteraction(pad)
    }
    required init?(coder: NSCoder) { nil }

    @objc private func hover(_ g: UIHoverGestureRecognizer) {
        // Apple Pencil hovers, too, and isn't for steering.
        guard g.zOffset == 0 else { return }
        input?.pointerMoved(to: g.state == .began || g.state == .changed ? g.location(in: self) : nil)
    }
    private func each(_ touches: Set<UITouch>, _ f: (Int, UITouch) -> Void) { for x in touches { f(ObjectIdentifier(x).hashValue, x) } }
    override func touchesBegan(_ touches: Set<UITouch>, with event: UIEvent?) {
        each(touches) { id, x in
            if x.type == .indirectPointer { input?.pointerButton(event?.buttonMask.contains(.secondary) == true ? .missile : .fire, down: true) } else { input?.touchBegan(id, at: x.location(in: self)) }
        }
    }
    override func touchesMoved(_ touches: Set<UITouch>, with event: UIEvent?) {
        each(touches) { id, x in
            if x.type == .indirectPointer { input?.pointerMoved(to: x.location(in: self)) } else { input?.touchMoved(id, to: x.location(in: self)) }
        }
    }
    override func touchesEnded(_ touches: Set<UITouch>, with event: UIEvent?) { end(touches, false) }
    override func touchesCancelled(_ touches: Set<UITouch>, with event: UIEvent?) { end(touches, true) }
    private func end(_ touches: Set<UITouch>, _ cancelled: Bool) {
        each(touches) { id, x in
            if x.type == .indirectPointer { input?.pointerButton(.fire, down: false); input?.pointerButton(.missile, down: false) } else { input?.touchEnded(id, cancelled: cancelled) }
        }
    }
}
#else
private struct TouchSurface: View {
    let input: InputCollector, layout: ControlLayout, hidden: Set<ControlButton>
    var body: some View { Color.clear }
}
#endif
