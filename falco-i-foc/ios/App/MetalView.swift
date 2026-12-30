import QuartzCore
import SwiftUI
import UIKit

/// The layer that the renderer draws on, and the clock of the game.
struct MetalView: UIViewRepresentable {
    let model: AppModel
    func makeUIView(context: Context) -> Screen { Screen(model) }
    func updateUIView(_ view: Screen, context: Context) {}
    static func dismantleUIView(_ view: Screen, coordinator: ()) { view.stop() }

    final class Screen: UIView {
        override class var layerClass: AnyClass { CAMetalLayer.self }
        private var metal: CAMetalLayer { layer as! CAMetalLayer }
        private let model: AppModel
        private var link: CADisplayLink?

        init(_ model: AppModel) {
            self.model = model
            super.init(frame: .zero)
            isUserInteractionEnabled = false
            metal.device = model.device
            metal.pixelFormat = .bgra8Unorm
            metal.isOpaque = true
            metal.colorspace = CGColorSpace(name: CGColorSpace.sRGB)
            // The link holds its target: through a go-between, so that the view can go.
            let link = CADisplayLink(target: Relay(self), selector: #selector(Relay.tick))
            link.preferredFrameRateRange = CAFrameRateRange(minimum: 30, maximum: 60, preferred: 60)
            link.add(to: .main, forMode: .common)
            self.link = link
        }
        required init?(coder: NSCoder) { nil }
        func stop() { link?.invalidate() }

        override func layoutSubviews() {
            super.layoutSubviews()
            let scale = min(window?.screen.nativeScale ?? 2, 3)
            metal.contentsScale = scale
            let size = CGSize(width: (bounds.width * scale).rounded(), height: (bounds.height * scale).rounded())
            if size.width > 0, size.height > 0, metal.drawableSize != size { metal.drawableSize = size }
        }
        fileprivate func tick(_ link: CADisplayLink) {
            guard metal.drawableSize.width > 1, window != nil else { return }
            model.tick(link.timestamp, layer: metal)
        }
    }
    private final class Relay: NSObject {
        weak var view: Screen?
        init(_ v: Screen) { view = v }
        @MainActor @objc func tick(_ link: CADisplayLink) { view?.tick(link) }
    }
}
