// What stands on the ground or lies at anchor: red forces worth points (combat/src/ground.ts), and what is defended or
// attacked (combat/src/assets.ts). And facts about the battles that Core's Battle doesn't carry.
import Core
import Foundation
import simd

final class Target {
    enum Force { case truck, gun, boat }
    let id: Int, kind: Force, side: Side
    var pos: Vec3, vel = Vec3.zero
    var heading: Float
    var hp: Float
    /// Seconds since it was destroyed, and until the next burst of a gun.
    var burnt: Float = 0, wait: Float?
    /// Lorries: how far along the road, m.
    var along: Float?

    init(id: Int, _ kind: Force, _ side: Side, _ pos: Vec3, heading: Float) {
        self.id = id; self.kind = kind; self.side = side; self.pos = pos; self.heading = heading
        hp = 0
        hp = most
    }
    var most: Float { switch kind { case .truck: 40; case .gun: 55; case .boat: 90 } }
    var points: Float { switch kind { case .truck: 80; case .gun: 140; case .boat: 160 } }
    /// How far off it opens fire, m; 0 = it doesn't.
    var range: Float { switch kind { case .truck: 0; case .gun: 850; case .boat: 750 } }
    /// Half extents along, across and up, m.
    var half: Vec3 { switch kind { case .truck: [3.2, 1.3, 1.6]; case .gun: [2.6, 2.6, 1.3]; case .boat: [12, 2.8, 2.6] } }
    /// To be translated.
    var name: String { switch kind { case .truck: "Lorry"; case .gun: "Gun"; case .boat: "Gunboat" } }
}

final class Asset {
    let id: Int, name: String
    var pos: Vec3
    let heading: Float, half: Vec2, afloat: Bool
    /// 0..100
    var hp: Float = 100
    /// Share of the damage it takes.
    var tough: Float = 1
    /// Seconds since it was lost.
    var gone: Float = 0

    init(id: Int, name: String, pos: Vec3, heading: Float, half: Vec2, afloat: Bool) {
        self.id = id; self.name = name; self.pos = pos; self.heading = heading; self.half = half; self.afloat = afloat
    }

    /// Three things around `at`, or where `sites` says.
    static func make(_ rules: ArcadeRules) -> [Asset] {
        let names: [String], half: Vec2, afloat = rules.assets == .ships
        switch rules.assets {
        case .none: return []
        case .ships: names = ["Mercè", "Montserrat", "Eulàlia"]; half = [50, 7]
        case .camp: names = ["West camp", "Fuel depot", "East camp"]; half = [30, 16]
        case .airfield: names = ["Hangars", "Control tower", "Fuel depot"]; half = [20, 16]
        case .station: names = ["South radar", "West radar", "North radar"]; half = [14, 10]
        case .bridges: names = ["North bridge", "Middle bridge", "South bridge"]; half = [100, 3]
        case .suspension: names = ["The bridge"]; half = [67, 4]
        case .yards: names = ["Sagrera yard", "Clot station", "Glòries station"]; half = [70, 70]
        }
        return names.enumerated().map { i, name in
            let k = Float(i - 1)
            if let sites = rules.sites, i < sites.count {
                let a = Asset(id: i, name: name, pos: [sites[i].x, sites[i].y, 0], heading: sites[i].z, half: half, afloat: afloat)
                if rules.assets == .suspension || rules.assets == .yards { a.tough = 0.42 }
                return a
            }
            return Asset(id: i, name: name, pos: [rules.at.x + k * 330, rules.at.y + k * (afloat ? 300 : 60) + (i == 1 ? -70 : 0), 0], heading: afloat ? 0.75 + k * 0.12 : k * 0.5, half: half, afloat: afloat)
        }
    }
}

/// Red fighters of a quick fight: a match for the player's.
func quickTypes(_ mine: PlaneID) -> [PlaneID] {
    switch mine {
    case .i15: [.cr32, .i15, .i16]
    case .cr32: [.i15, .cr32, .i16]
    case .i16: [.i16, .cr32, .bf109]
    case .f4u: [.zero, .bf109g, .fw190]
    case .ho229: [.me262, .p51, .do335]
    case .spitfire: [.bf109g, .zero, .fw190]
    case .fw190: [.spitfire, .yak3, .p51]
    case .me262: [.p51, .me262, .do335]
    case .mosquito: [.bf109g, .fw190, .do335]
    case .zero: [.p38, .f4u, .p51]
    case .yak3: [.bf109g, .fw190, .yak3]
    case .bf109g: [.yak3, .spitfire, .p51]
    case .p51: [.bf109g, .fw190, .me262]
    case .p38: [.zero, .bf109g, .fw190]
    case .do335: [.p51, .do335, .me262]
    case .hurricane: [.bf109, .bf110, .zero]
    case .bf110: [.hurricane, .spitfire, .bf109g]
    case .p47: [.fw190, .bf109g, .me262]
    case .he162: [.p51, .p47, .me262]
    default: [.zero, .bf109, .spitfire]
    }
}
/// Half of the first type, and the rest of the others; one in eight is an ace.
func quickWave(_ mine: PlaneID, _ reds: Int) -> Wave {
    let types = quickTypes(mine), aces = reds / 8, second = Int(Double(reds - aces) * 0.45)
    return Wave(fighters: [Flight(types[0], reds - aces - second), Flight(types[1], second), Flight(types[2], aces, aces: true)].filter { $0.count > 0 })
}

/// The waves of the missions that don't bring their own.
let MISSION: [Wave] = [
    Wave(fighters: [Flight(.cr32, 6), Flight(.i15, 4)]),
    Wave(fighters: [Flight(.i15, 6), Flight(.i16, 3)], bombers: Flight(.sm81, 3)),
    Wave(fighters: [Flight(.i16, 9), Flight(.bf109, 2, aces: true)], bombers: Flight(.ju87, 4), ground: 5),
    Wave(fighters: [Flight(.bf109, 9), Flight(.zero, 4)], bombers: Flight(.sm79, 5)),
    Wave(fighters: [Flight(.fw190, 6), Flight(.bf109g, 7), Flight(.yak3, 3, aces: true)], ground: 7),
    Wave(fighters: [Flight(.p51, 5), Flight(.do335, 3), Flight(.me262, 4, aces: true)], bombers: Flight(.b17, 5)),
]
/// Fighters of each wave, older and newer; from the last one on, the last three take turns.
private let LADDER: [(PlaneID, PlaneID)] = [
    (.cr32, .i15), (.i15, .cr32), (.i15, .i16), (.i16, .i15), (.i16, .bf109), (.i16, .zero), (.bf109, .spitfire), (.zero, .bf109g), (.spitfire, .fw190), (.bf109g, .yak3),
    (.hurricane, .bf110), (.fw190, .me262), (.p47, .fw190), (.do335, .p51), (.p38, .me262), (.do335, .he162), (.me262, .ho229),
]
private let BOMBERS: [PlaneID] = [.sm81, .ju52, .sm79, .he111, .b17]

/// The n-th wave (from 1) of the endless mode.
public func endlessWave(_ n: Int) -> Wave {
    let (old, young) = LADDER[n <= LADDER.count ? n - 1 : LADDER.count - 3 + (n - LADDER.count - 1) % 3]
    // Every tenth wave: a boss with a small escort.
    if n % 10 == 0 { return Wave(fighters: [Flight(old, 5), Flight(young, min(5, 2 + n / 10), aces: true)], boss: n % 20 == 10 ? .me323 : .zeppelin) }
    let raid = n % 3 == 0 || (n > 10 && n % 2 == 0)
    let count = min(24, 9 + n) - (raid ? 2 : 0), aces = min(6, n * 2 / 5), later = min(count - aces, (count - aces) * (n % 2 == 1 ? 35 : 70) / 100)
    var fighters = [Flight(old, count - aces - later), Flight(young, later), Flight(young, aces, aces: true)]
    // Rocket fighters join in after the first boss.
    if n > 10 && n % 2 == 1 { fighters.append(Flight(.me163, min(5, 2 + (n - 11) / 4))) }
    let bombers = !raid ? nil : n % 6 == 0 ? Flight(.ju87, min(8, 3 + n / 6)) : Flight(BOMBERS[min(3, (n - 1) * 2 / 9)], min(7, 2 + (n + 3) / 4))
    return Wave(fighters: fighters.filter { $0.count > 0 }, bombers: bombers, ground: n % 4 == 0 ? min(9, 4 + n / 8) : nil)
}
/// Types of the red aircraft of a wave (from 1), to load their models in time; none after the last one.
public func waveTypes(_ rules: ArcadeRules, _ n: Int) -> [PlaneID] {
    let waves = rules.waves ?? MISSION
    guard n >= 1, let w = rules.mode == .endless ? endlessWave(n) : rules.mode == .mission && n <= waves.count ? waves[n - 1] : nil else { return [] }
    var out: [PlaneID] = []
    for p in w.fighters.map(\.plane) + [w.bombers?.plane, w.boss].compactMap({ $0 }) where !out.contains(p) { out.append(p) }
    return out
}

extension Battle {
    var inCampaign: Bool { id.hasPrefix("camp-") }
    /// Anti-aircraft guns, m from the centre.
    var guns: [(side: Side, at: Vec2)] { (flak ?? []).map { ($0.side, $0.at * 1000) } }
}
extension ArcadeRules {
    /// The enemy's forces are boats.
    var sea: Bool { city == true || coast == true }
}

/// Searchlights (combat/src/searchlights.ts): beams that sweep the night sky until they find a red aircraft, and then hold it.
/// Whoever is in a beam can be seen from any distance.
final class Searchlights {
    static let REACH: Float = 3300 // m
    private static let HALF: Float = 0.018, TURN: Float = 0.5, HOLD: Float = 14 // radians, rad/s, s on the same aircraft at most
    struct Lamp { var at: Vec3, dir: Vec3, prey: Plane? = nil, since: Float = 0, phase: Float }
    private(set) var lamps: [Lamp]
    private(set) var lit: Set<Int> = []
    private var time: Float
    private let dice: Dice

    init(_ places: [Vec2], _ dice: Dice) {
        self.dice = dice
        time = dice() * 50
        lamps = places.enumerated().map { Lamp(at: [$1.x, $1.y, 0], dir: Vec3(0, 0.4, 1).unit, phase: Float($0) * 2.1) }
    }

    func step(_ dt: Float, _ reds: [Plane], bomber: (Plane) -> Bool, ground: (Float, Float) -> Float?) {
        time += dt
        lit.removeAll(keepingCapacity: true)
        for i in lamps.indices {
            var l = lamps[i]
            l.at.z = max(0, ground(l.at.x, l.at.y) ?? l.at.z - 2) + 2
            func near(_ p: Plane) -> Bool { p.alive && distance(p.pos, l.at) < Searchlights.REACH * 0.85 && p.pos.z > l.at.z + 60 }
            if let p = l.prey, !near(p) || time - l.since > Searchlights.HOLD { l.prey = nil }
            if l.prey == nil && dice() < dt * 0.6 {
                // Bombers first; not everyone on the same one.
                func rate(_ p: Plane) -> Float { distance(p.pos, l.at) * (bomber(p) ? 0.35 : 1) + Float(lamps.filter { $0.prey === p }.count) * 1500 }
                l.prey = reds.filter(near).min { rate($0) < rate($1) }
                l.since = time
            }
            let s = time + l.phase
            let to = l.prey.map { ($0.pos + $0.vel * 0.15 - l.at).unit } ?? Vec3(sin(s * 0.19 + l.phase) * 0.9, cos(s * 0.13 + l.phase * 2) * 0.9, 0.9 + 0.35 * sin(s * 0.11)).unit
            let off = angle(l.dir, to), axis = cross(l.dir, to)
            if off > 1e-4 && length_squared(axis) > 1e-12 { l.dir = rotate(l.dir, about: axis.unit, by: min(off, Searchlights.TURN * dt * (l.prey != nil ? 1 : 0.35))).unit }
            for p in reds where p.alive {
                let v = p.pos - l.at
                if v.len < Searchlights.REACH && angle(v.unit, l.dir) < Searchlights.HALF * 1.3 { lit.insert(p.id) }
            }
            lamps[i] = l
        }
    }
}
