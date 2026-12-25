// What the player has chosen between waves (combat/src/upgrades.ts). The names and texts are in GameData.upgrades; what
// each one does, here.
import Core

/// The player's advantages. 1 = as it comes, except where noted.
struct Mods {
    var damage: Float = 1, rate: Float = 1
    var heat: Float = 1 // how fast the guns heat up
    var ease: Float = 0 // m added to the size of targets
    var incendiary: Float = 0 // chance per hit
    var rack = 0 // missiles added
    var reload: Float = 1 // s per missile, relative
    var salvo = 0 // missiles fired at other targets
    var seeker: Float = 1 // range and turning of missiles
    var armour: Float = 1 // share of the damage taken
    var regen: Float = 0, leech: Float = 0 // share of the airframe per second, and per kill
    var speed: Float = 1, turn: Float = 1
    var boost: Float = 1 // how long it lasts
    var daring: Float = 0 // boost won by near misses and low flying
    var combo: Float = 0 // s added
    var comboMax = 0, wingmen = 0 // added
    var assets: Float = 1 // share of the damage taken by what is defended
    var proof: Float = 0 // share of the weather's effects that is gone
    var burst: Float = 1, loading: Float = 1 // reach of the battery's shells, and how fast they come

    mutating func apply(_ id: String) {
        switch id {
        case "rounds": damage += 0.2
        case "rate": rate += 0.18
        case "barrels": heat /= 1.35
        case "sight": ease += 0.7
        case "fire": incendiary += 0.05
        case "rack": rack += 2
        case "reload": reload *= 0.7
        case "seeker": seeker += 0.3
        case "salvo": salvo += 1
        case "armour": armour *= 0.85
        case "regen": regen += 0.012
        case "leech": leech += 0.05
        case "speed": speed += 0.07
        case "turn": turn += 0.12
        case "boost": boost += 0.4
        case "proof": proof = 1 - (1 - proof) * 0.5
        case "wingman": wingmen += 1
        case "crews": assets *= 0.75
        case "combo": combo += 4; comboMax += 1
        case "daring": daring += 1
        case "fuses": burst += 0.2
        case "loaders": loading += 0.2
        default: break // "life" and "gun" are counted by the battle
        }
    }
}

struct Loadout {
    private(set) var levels: [String: Int] = [:]
    private(set) var mods = Mods()
    /// 0 up to 1.
    var random: () -> Double

    init(_ random: @escaping () -> Double) { self.random = random }

    func level(_ id: String) -> Int { levels[id] ?? 0 }
    mutating func add(_ id: String) {
        levels[id, default: 0] += 1
        mods = Mods()
        for u in GameData.upgrades { for _ in 0..<level(u.id) { mods.apply(u.id) } }
    }
    /// Different upgrades to choose from, of different kinds while there are enough.
    func offer(_ n: Int, _ allowed: (UpgradeInfo) -> Bool) -> [UpgradeInfo] {
        var left = GameData.upgrades.filter { level($0.id) < $0.max && allowed($0) }, out: [UpgradeInfo] = []
        while out.count < n && !left.isEmpty {
            let fresh = left.filter { u in !out.contains { $0.kind == u.kind } }, from = fresh.isEmpty ? left : fresh
            func weight(_ u: UpgradeInfo) -> Double { u.rare == true ? 0.4 : 1 }
            var r = random() * from.reduce(0) { $0 + weight($1) }
            var u = from[from.count - 1]
            for x in from { r -= weight(x); if r <= 0 { u = x; break } }
            out.append(u)
            left.removeAll { $0.id == u.id }
        }
        return out
    }
}
