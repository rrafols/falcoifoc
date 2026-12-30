// What the hand feels: the guns, hits and explosions nearby.
import Core
import simd
#if os(iOS)
import UIKit
#endif

@MainActor public final class Haptics {
    private let settings: GameSettings
    private var lastShot = -1.0, lastBlow = -1.0
    #if os(iOS)
    private let gun = UIImpactFeedbackGenerator(style: .light), hit = UIImpactFeedbackGenerator(style: .rigid), boom = UIImpactFeedbackGenerator(style: .heavy)
    #endif
    public init(settings: GameSettings) { self.settings = settings }

    /// Once per frame, with the input that went into it.
    public func update(_ frame: Frame, input: PlayerInput) {
        guard settings.haptics, frame.dt > 0 else { return }
        if frame.time < lastShot { lastShot = -1; lastBlow = -1 } // a new game
        let firing = input.fire && !frame.hud.jammed && frame.hud.ammo != 0 && !frame.hud.cinema && frame.planes.contains { $0.isPlayer }
        if firing, frame.time - lastShot > 0.09 { lastShot = frame.time; play(.gun, 0.45) }
        if let k = Self.blow(frame), frame.time - lastBlow > 0.12 { lastBlow = frame.time; play(k.kind, k.strength) }
    }
    enum Kind { case gun, hit, boom }
    /// The strongest of this frame, if any.
    static func blow(_ frame: Frame) -> (kind: Kind, strength: Float)? {
        var best: (kind: Kind, strength: Float)?
        for s in frame.sounds {
            let far = simd_distance(s.position, frame.camera.position)
            let now: (Kind, Float) = switch s.kind {
            case .struck: (.hit, 1)
            case .missile: (.hit, far < 60 ? 0.6 : 0)
            case .boom, .bomb: (.boom, max(0, 1 - far / 700))
            case .thunder: (.boom, max(0, 1 - far / 1500))
            case .flak: (.boom, max(0, 0.6 - far / 400))
            default: (.gun, 0)
            }
            if now.1 > 0.1, now.1 > best?.strength ?? 0 { best = now }
        }
        return best
    }
    private func play(_ kind: Kind, _ strength: Float) {
        #if os(iOS)
        let g = kind == .gun ? gun : kind == .hit ? hit : boom
        g.impactOccurred(intensity: CGFloat(strength))
        g.prepare()
        #endif
    }
}
