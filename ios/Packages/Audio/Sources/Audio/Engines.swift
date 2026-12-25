// How each aircraft sounds. The web game has one engine for all; here it is the same sound, turned lower, wider or into a jet.
import Core

struct EngineSound {
    enum Kind { case piston, jet, rocket }
    var kind = Kind.piston
    var count = 1
    /// Against the web game's pitch and brightness.
    var pitch: Float = 1, bright: Float = 1

    init(_ kind: Kind = .piston, _ count: Int = 1, pitch: Float = 1, bright: Float = 1) {
        self.kind = kind; self.count = count; self.pitch = pitch; self.bright = bright
    }
    init(_ plane: PlaneID) {
        switch plane {
        case .i15, .i16, .cr32: self.init(pitch: 0.88, bright: 1.1) // small, open and noisy
        case .bf109, .bf109g, .spitfire, .p51, .yak3, .hurricane: self.init()
        case .fw190, .zero, .f4u, .p47: self.init(pitch: 0.93, bright: 1.08) // radial
        case .ju87: self.init(pitch: 0.9)
        case .mosquito, .p38, .do335, .bf110: self.init(.piston, 2, pitch: 0.97)
        case .he111, .sb2: self.init(.piston, 2, pitch: 0.84, bright: 0.92)
        case .ju52, .sm79, .sm81: self.init(.piston, 3, pitch: 0.82, bright: 0.92)
        case .b17: self.init(.piston, 4, pitch: 0.8, bright: 0.9)
        case .me323, .titan: self.init(.piston, 6, pitch: 0.7, bright: 0.8)
        case .zeppelin, .hydra: self.init(.piston, 4, pitch: 0.55, bright: 0.65)
        case .me262, .ho229: self.init(.jet, 2)
        case .he162: self.init(.jet, 1)
        case .me163: self.init(.rocket)
        }
    }
}
