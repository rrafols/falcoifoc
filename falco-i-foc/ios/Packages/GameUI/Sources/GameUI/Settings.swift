// What the player has chosen, kept on the device.
import Core
import Foundation
import Observation

public enum Quality: String, Codable, Sendable, CaseIterable { case auto, high, low }

@MainActor @Observable public final class GameSettings {
    struct Saved: Codable, Equatable {
        var language = Language.preferred
        var effects: Float = 0.6, music: Float = 0.5
        var invert = false, stickOnRight = false, sensitivity: Float = 1, haptics = true, tilt = false, helper = true, colours = false
        /// Fires by itself when an enemy is in front of the guns; size of the controls on the screen, and how visible they are.
        var autoFire = true, controlSize: Float = 1, controlOpacity: Float = 0.9
        var quality = Quality.auto
        // The last choice in the menu.
        var battle = "barcelona", plane = PlaneID.i16, difficulty = GameChoice.Difficulty.normal, weather = WeatherID.sunny, time = TimeOfDay.day, passing = false, realistic = false
        /// Quick fights: aircraft, and the blue team's share in %.
        var planes = 20, share = 50, freeForAll = false, bosses: [String: Int] = [:], ground = 0
    }
    private static let key = "combat-settings"
    @ObservationIgnored private let store: UserDefaults
    var saved: Saved {
        didSet {
            guard saved != oldValue else { return }
            Language.current = saved.language
            if let data = try? JSONEncoder().encode(saved) { store.set(data, forKey: Self.key) }
        }
    }

    public init(store: UserDefaults = .standard) {
        self.store = store
        saved = Self.read(store.data(forKey: Self.key))
        Language.current = saved.language
    }
    /// What is missing, because an older version saved it, keeps its default.
    static func read(_ data: Data?) -> Saved {
        let plain = Saved(), object = { (d: Data?) in d.flatMap { try? JSONSerialization.jsonObject(with: $0) as? [String: Any] } }
        guard let mine = object(data), let base = object(try? JSONEncoder().encode(plain)) else { return plain }
        guard let all = try? JSONSerialization.data(withJSONObject: base.merging(mine) { $1 }), var out = try? JSONDecoder().decode(Saved.self, from: all) else { return plain }
        out.controlSize = min(1.4, max(0.8, out.controlSize)); out.controlOpacity = min(1, max(0.3, out.controlOpacity))
        out.planes = min(60, max(10, out.planes / 10 * 10)); out.share = min(90, max(10, out.share)); out.ground = min(2, max(0, out.ground))
        return out
    }

    public var language: Language { get { saved.language } set { saved.language = newValue } }
    /// 0..1
    public var effectsVolume: Float { get { saved.effects } set { saved.effects = newValue } }
    public var musicVolume: Float { get { saved.music } set { saved.music = newValue } }
    public var invertPitch: Bool { get { saved.invert } set { saved.invert = newValue } }
    public var stickOnRight: Bool { get { saved.stickOnRight } set { saved.stickOnRight = newValue } }
    /// 0.5...2
    public var sensitivity: Float { get { saved.sensitivity } set { saved.sensitivity = newValue } }
    public var haptics: Bool { get { saved.haptics } set { saved.haptics = newValue } }
    public var tilt: Bool { get { saved.tilt } set { saved.tilt = newValue } }
    public var autoFire: Bool { get { saved.autoFire } set { saved.autoFire = newValue } }
    /// 0.8...1.4
    public var controlSize: Float { get { saved.controlSize } set { saved.controlSize = newValue } }
    /// 0.3...1
    public var controlOpacity: Float { get { saved.controlOpacity } set { saved.controlOpacity = newValue } }
    public var aimingMarker: Bool { get { saved.helper } set { saved.helper = newValue } }
    public var colourBlind: Bool { get { saved.colours } set { saved.colours = newValue } }
    public var quality: Quality { get { saved.quality } set { saved.quality = newValue } }
}
