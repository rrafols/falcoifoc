// The photo mode, the replay of the last kill, and the title that comes first.
import Core
import SwiftUI

/// Nothing over the picture but a few buttons: one finger turns round the aircraft, two come nearer.
public struct StudioView: View {
    let replay: Bool, playing: Bool, turn: (Float, Float, Float) -> Void, play: () -> Void, save: () -> Void, close: () -> Void
    @State private var pad = PadMenu()
    @State private var last = CGSize.zero
    @State private var pinched: CGFloat = 1
    public init(replay: Bool, playing: Bool, turn: @escaping (Float, Float, Float) -> Void, play: @escaping () -> Void, save: @escaping () -> Void, close: @escaping () -> Void) {
        self.replay = replay; self.playing = playing; self.turn = turn; self.play = play; self.save = save; self.close = close
    }
    public var body: some View {
        ZStack(alignment: .bottom) {
            Color.clear.contentShape(Rectangle())
                .gesture(DragGesture(minimumDistance: 1).onChanged { g in
                    turn(Float(g.translation.width - last.width), Float(g.translation.height - last.height), 1)
                    last = g.translation
                }.onEnded { _ in last = .zero }
                .simultaneously(with: MagnifyGesture().onChanged { g in
                    turn(0, 0, Float(g.magnification / pinched))
                    pinched = g.magnification
                }.onEnded { _ in pinched = 1 }))
                .accessibilityHidden(true)
            HStack(spacing: 10) {
                PlainButton(id: "close", title: ui("Close"), symbol: "xmark", action: close)
                if replay { PlainButton(id: "play", title: playing ? t("Pause") : t("Continue"), symbol: playing ? "pause.fill" : "play.fill", action: play) }
                PlainButton(id: "save", title: t("Save the picture"), symbol: "square.and.arrow.up", action: save)
            }
            .padding(8).background(.black.opacity(0.45), in: Capsule()).padding(.bottom, 24)
        }
        .menuStyle()
        .onAppear { pad.first = "save"; pad.onBack = close }
        .padRoot(pad)
    }
}

/// Dawn over Pedraforca, with the name of the game behind the summits, until it is touched.
public struct TitleView: View {
    let start: () -> Void
    @State private var pad = PadMenu()
    @State private var near = false
    @State private var bright = false
    @Environment(\.accessibilityReduceMotion) private var still
    public init(start: @escaping () -> Void) { self.start = start }
    public var body: some View {
        GeometryReader { g in
            ZStack(alignment: .bottom) {
                Picture(name: "title", fill: true).frame(width: g.size.width, height: g.size.height).scaleEffect(near ? 1.03 : 1).clipped()
                LinearGradient(colors: [.clear, .black.opacity(0.55)], startPoint: .center, endPoint: .bottom)
                Text(t("Tap to start")).font(.title3.weight(.semibold)).shadow(radius: 6).opacity(bright || still ? 1 : 0.55).padding(.bottom, max(30, g.size.height * 0.08))
            }
            .frame(width: g.size.width, height: g.size.height)
        }
        .ignoresSafeArea()
        .contentShape(Rectangle())
        .onTapGesture(perform: start)
        .accessibilityElement(children: .ignore).accessibilityLabel("Falcó & Foc. \(t("Tap to start"))").accessibilityAddTraits(.isButton).accessibilityAction { start() }
        .menuStyle()
        .onAppear {
            pad.first = "start"; pad.onBack = start; pad.onStart = start
            guard !still else { return }
            withAnimation(.easeInOut(duration: 24).repeatForever(autoreverses: true)) { near = true }
            withAnimation(.easeInOut(duration: 1.1).repeatForever(autoreverses: true)) { bright = true }
        }
        .padTarget("start", radius: 0, press: start)
        .padRoot(pad)
    }
}
