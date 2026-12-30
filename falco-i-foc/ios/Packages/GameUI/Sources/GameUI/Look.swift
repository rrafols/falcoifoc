// Colours, pictures and names shared by the screens.
import Core
import ImageIO
import SwiftUI

extension Color {
    /// "#rrggbb"
    init(css: String) { self.init(hex: UInt32(OwnData.rgb(css))) }
    init(hex: UInt32) { self.init(.sRGB, red: Double(hex >> 16 & 255) / 255, green: Double(hex >> 8 & 255) / 255, blue: Double(hex & 255) / 255) }
}
/// Blue and orange with white instead of red, green and yellow, for colour-blind players.
struct Palette {
    let friend, foe, gold, good: Color, safe: Bool
    init(safe: Bool) {
        self.safe = safe
        friend = Color(hex: safe ? 0x6cc0ff : 0x8ecbff); foe = Color(hex: safe ? 0xff8a1f : 0xff7b6b)
        gold = Color(hex: safe ? 0xffffff : 0xffd166); good = Color(hex: safe ? 0x6cc0ff : 0x7ee787)
    }
    /// From whole to broken.
    func health(_ k: Float) -> Color {
        if k <= 0 { return Color(hex: 0x3a3f45) }
        if safe { return k > 0.8 ? Color(hex: 0xe8f4ff) : k > 0.55 ? Color(hex: 0x9fd4ff) : k > 0.3 ? Color(hex: 0xffc27a) : foe }
        let hue = 130 * pow(Double(min(1, max(0, (k - 0.25) / 0.75))), 1.6) / 360
        return Color(hue: hue, saturation: 0.55, brightness: 0.95)
    }
}
enum Look {
    static let gold = Color(hex: 0xffd166), go = Color(hex: 0xb3261e), ink = Color(hex: 0x0a1016), panel = Color(hex: 0x121920)
}

enum Pictures {
    nonisolated(unsafe) private static let cache = NSCache<NSString, CGImage>()
    static func image(_ name: String) -> CGImage? {
        if let found = cache.object(forKey: name as NSString) { return found }
        guard let url = Bundle.module.url(forResource: name, withExtension: "webp"),
              let source = CGImageSourceCreateWithURL(url as CFURL, nil), let image = CGImageSourceCreateImageAtIndex(source, 0, [kCGImageSourceShouldCacheImmediately: true] as CFDictionary) else { return nil }
        cache.setObject(image, forKey: name as NSString)
        return image
    }
}
/// A picture of an aircraft or a place, without a description: the text next to it says what it is.
struct Picture: View {
    let name: String
    var fill = false
    var body: some View {
        if let image = Pictures.image(name) {
            Image(decorative: image, scale: 1).resizable().interpolation(.high).aspectRatio(contentMode: fill ? .fill : .fit)
        } else { Color(hex: 0x22303d) }
    }
}

/// For the app: the picture of an aircraft.
public struct PlanePhoto: View {
    let plane: PlaneID
    public init(plane: PlaneID) { self.plane = plane }
    public var body: some View { Picture(name: plane.rawValue).shadow(color: .black.opacity(0.5), radius: 12, y: 8) }
}

/// The six ways to play, as in the web's menu.
enum Mode: String, CaseIterable, Identifiable {
    case mission, endless, historical, campaign, quick, daily
    var id: String { rawValue }
    var name: String { switch self { case .mission: "Mission"; case .endless: "Endless"; case .historical: "Historical"; case .campaign: "Campaign"; case .quick: "Quick fight"; case .daily: "Daily challenge" } }
    var about: String {
        switch self {
        case .mission: "Six waves and something to protect"
        case .endless: "As long as you last"
        case .historical: "Real battles over Catalonia, 1938–39"
        case .campaign: "Choose your missions; what you lose stays lost"
        case .quick: "One fight, your way"
        case .daily: "The same for everyone, new every day"
        }
    }
    var symbol: String { switch self { case .mission: "shield.lefthalf.filled"; case .endless: "infinity"; case .historical: "book.closed.fill"; case .campaign: "map.fill"; case .quick: "bolt.fill"; case .daily: "calendar" } }
    var battles: [Battle] {
        switch self {
        case .mission: GameData.battles.arenas.filter { $0.arcade.mode == .mission }
        case .endless: GameData.battles.arenas.filter { $0.arcade.mode == .endless }
        case .historical: GameData.battles.historic
        case .campaign: GameData.battles.campaign
        case .quick: GameData.battles.quick
        case .daily: []
        }
    }
}

enum Place {
    private static let names = ["barcelona": "Barcelona", "pedraforca": "Pedraforca", "montserrat": "Montserrat", "nuria": "Vall de Núria", "penedes": "Penedès", "ebro": "Ebre", "vilajuiga": "Vilajuïga", "segre": "Balaguer", "senia": "La Sénia",
                                "costabrava": "Costa Brava", "delta": "Delta de l’Ebre", "guixols": "Sant Feliu de Guíxols", "amposta": "Amposta", "rovira": "Turó de la Rovira", "campredo": "Campredó"]
    /// `barcelona`, `nit`...: also the name of its picture.
    static func id(_ battle: String) -> String {
        var s = battle
        for p in ["quick-", "hist-", "camp-"] where s.hasPrefix(p) { s.removeFirst(p.count) }
        if s.hasSuffix("-endless") { s.removeLast(8) }
        return s
    }
    static func name(_ place: String) -> String { place == "nit" ? t("Barcelona by night") : names[place] ?? place }
    /// The daily challenge has its own id: found by its place on the map.
    static func of(_ battle: Battle) -> String {
        let own = id(battle.id)
        if names[own] != nil || own == "nit" { return own }
        return GameData.battles.arenas.first { $0.centre == battle.centre }.map { id($0.id) } ?? "barcelona"
    }
}

extension PlaneID {
    /// The older ones are better known by their type than by their nickname.
    var shortName: String {
        let s = spec
        for maker in ["Polikarpov ", "Fiat ", "Messerschmitt Bf "] where s.name.hasPrefix(maker) { return s.name.replacing(#/^\w+ /#, with: "") }
        return s.nick
    }
}
extension Paint {
    /// Those a player can choose.
    static let mine: [Paint] = [.blue, .silver, .desert, .forest, .night, .sea, .gold, .own]
    var name: String { t(self == .own ? "Your own" : rawValue.capitalized) }
    var colours: (top: Color, band: Color, spot: Color) {
        if self == .own { let o = OwnPaint.current; return (Color(css: o.top), Color(css: o.bands), Color(css: o.pattern == "plain" ? o.top : o.second)) }
        let c: (UInt32, UInt32, UInt32) = switch self {
        case .silver: (0xb4bbc0, 0x1f5fae, 0xb4bbc0)
        case .desert: (0xc6a56b, 0xf2f1ea, 0x8a6a3f)
        case .forest: (0x4d6138, 0xffd166, 0x37482a)
        case .night: (0x20262e, 0x8ecbff, 0x2a323c)
        case .sea: (0x2f5b78, 0xf2f1ea, 0x4d7f98)
        case .gold: (0xc79a2e, 0x14202b, 0xc79a2e)
        case .red: (0xb3241d, 0xf2f1ea, 0xb3241d)
        default: (0x1f5fae, 0xf2f1ea, 0x1f5fae)
        }
        return (Color(hex: c.0), Color(hex: c.1), Color(hex: c.2))
    }
    var swatch: LinearGradient {
        let c = colours
        return LinearGradient(stops: [.init(color: c.top, location: 0.38), .init(color: c.band, location: 0.38), .init(color: c.band, location: 0.54), .init(color: c.spot, location: 0.54)], startPoint: .topLeading, endPoint: .bottomTrailing)
    }
}
extension WeatherID {
    var name: String { t(["sunny": "Sunny", "cloudy": "Cloudy", "rain": "Rain", "storm": "Thunderstorm", "snow": "Snow"][rawValue] ?? "Sunny") }
    var symbol: String { switch self { case .sunny: "sun.max.fill"; case .cloudy: "cloud.fill"; case .rain: "cloud.rain.fill"; case .storm: "cloud.bolt.rain.fill"; case .snow: "cloud.snow.fill" } }
    var sky: [Color] {
        switch self {
        case .sunny: [Color(hex: 0x2b78bd), Color(hex: 0x4d87b2)]
        case .cloudy: [Color(hex: 0x4c6170), Color(hex: 0x647682)]
        case .rain: [Color(hex: 0x34475a), Color(hex: 0x55687a)]
        case .storm: [Color(hex: 0x191f33), Color(hex: 0x434a63)]
        case .snow: [Color(hex: 0x50657a), Color(hex: 0x6c7f8e)]
        }
    }
    func about(realistic: Bool, gunsOnly: Bool) -> String {
        switch self {
        case .sunny: t("Clear air and a calm flight.")
        case .cloudy: t("Softer light, some haze and light gusts.")
        case .rain: t(realistic ? "You see less than 3 km and there are gusts." : gunsOnly ? "You see less than 3 km and there are gusts, but guns cool faster." : "You see less than 3 km and there are gusts. Missiles lock from closer, but guns cool faster.")
        case .storm: t("Strong gusts and about 2 km of sight. Lightning strikes those who fly high.")
        case .snow: t("Less than 2 km of sight. Ice builds up and makes you slow and clumsy: boost to melt it.")
        }
    }
}
extension TimeOfDay {
    var name: String { t(rawValue.capitalized) }
    var symbol: String { switch self { case .day: "sun.max.fill"; case .dawn: "sunrise.fill"; case .dusk: "sunset.fill"; case .night: "moon.stars.fill" } }
}
extension GameChoice.Difficulty {
    var name: String { t(["easy": "Novice", "normal": "Trained", "hard": "Veteran", "ace": "Ace"][rawValue] ?? "Trained") }
}
extension PilotState { var symbol: String { switch self { case .ok: "airplane"; case .hurt: "cross.case.fill"; case .lost: "xmark" } } }
enum Squadron {
    static func rank(_ n: Int) -> String { t(["novice", "trained", "veteran", "ace"][min(3, max(0, n))]) }
    static func reward(_ r: Reward?) -> String {
        guard let r else { return "" }
        let planes = [(r.i15, PlaneID.i15), (r.i16, .i16)].compactMap { n, p in n.map { t("{n} × {type}", ["n": $0, "type": p.shortName]) } }
        return (planes + (r.pilots != nil ? [t("a new pilot")] : []) + (r.rest == true ? [t("the wounded come back")] : [])).joined(separator: " · ")
    }
    static func verdict(_ c: Campaign) -> String {
        t(c.aircraft <= 0 ? "The squadron has no aircraft left." : c.won >= 4 ? "The war was lost, but not in your sky." : "The squadron held out to the end.") + " "
            + t("Missions won: {n} of {all}. Aircraft left: {k}. Points: {p}.", ["n": c.won, "all": Campaign.stages.count, "k": c.aircraft, "p": number(c.score)])
    }
}
extension MedalInfo {
    /// Instead of the web's emoji.
    var symbol: String {
        ["ace": "medal.fill", "terror": "flame.fill", "hundred": "scope", "combo": "bolt.fill", "clean": "bird.fill", "guard": "shield.fill", "giant": "trophy.fill", "zoo": "crown.fill",
         "ground": "burst.fill", "ten": "water.waves", "twenty": "mountain.2.fill", "storm": "cloud.bolt.rain.fill", "last": "wind", "daily": "calendar"][id] ?? "medal.fill"
    }
}
extension UpgradeInfo.Kind {
    var name: String { t(["guns": "Guns", "missiles": "Missiles", "armour": "Airframe", "engine": "Engine", "team": "Squadron", "skill": "Flying"][rawValue] ?? "") }
    var colour: Color { Color(hex: ["guns": 0xffb04d, "missiles": 0xff8a7a, "armour": 0x9be39f, "engine": 0x8ecbff, "team": 0xc9b3ff, "skill": 0xffd166][rawValue] ?? 0x8ecbff) }
    /// nil = the missile, which SF Symbols doesn't have.
    var symbol: String? { switch self { case .guns: "scope"; case .missiles: nil; case .armour: "shield.fill"; case .engine: "fanblades.fill"; case .team: "person.3.fill"; case .skill: "airplane" } }
}

/// A missile, nose up.
struct MissileShape: Shape {
    func path(in r: CGRect) -> Path {
        let k = min(r.width, r.height) / 24, dx = r.midX - 12 * k, dy = r.midY - 12 * k
        func p(_ x: CGFloat, _ y: CGFloat) -> CGPoint { CGPoint(x: dx + x * k, y: dy + y * k) }
        var s = Path()
        s.move(to: p(12, 1.5)); s.addQuadCurve(to: p(15, 9.5), control: p(15, 5)); s.addLine(to: p(15, 13)); s.addLine(to: p(19, 17.5)); s.addLine(to: p(19, 20.5)); s.addLine(to: p(15, 18.6))
        s.addLine(to: p(14, 22)); s.addLine(to: p(10, 22)); s.addLine(to: p(9, 18.6)); s.addLine(to: p(5, 20.5)); s.addLine(to: p(5, 17.5)); s.addLine(to: p(9, 13)); s.addLine(to: p(9, 9.5))
        s.addQuadCurve(to: p(12, 1.5), control: p(9, 5)); s.closeSubpath()
        return s
    }
}
