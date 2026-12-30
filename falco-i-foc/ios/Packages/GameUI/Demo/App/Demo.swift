// Made-up data for looking at every screen. Arguments: -screen menu|plane|hud|pause|upgrade|result|loading|play, -lang ca|es|en,
// -battle id, -step plane, -over medals|settings, -scene day|night|snow, -points n...
import Core
import GameUI
import SwiftUI
import simd

private let args = UserDefaults.standard
private func arg(_ name: String, _ other: String = "") -> String { args.string(forKey: name) ?? other }

@MainActor final class DemoCareer: CareerStore {
    var points = Int(arg("points", "62350"))!
    var medals: Set<String> = ["ace", "combo", "clean", "giant", "daily"]
    var paint = Paint.blue
    func isUnlocked(_ p: PlaneID) -> Bool { points >= GameData.arcade.needs[p] ?? 0 }
    func isUnlocked(_ p: Paint) -> Bool { p == .blue || p == .own || GameData.medals.contains { $0.paint == p && medals.contains($0.id) } }
    func best(_ battle: String) -> Int { ["barcelona": 48_250, "montserrat": 12_900, "hist-ebro": 7_420, "daily": 21_300][battle] ?? 0 }
    var campaign: Campaign = {
        var c = Campaign()
        _ = c.record("camp-guixols", won: true, plane: .i15, left: 9, crew: [("Oreneta", 4, .ok), ("Voltor", 1, .hurt), ("Milà", 0, .lost)], score: 21_000)
        return c
    }()
    func restartCampaign() { campaign = Campaign() }
    var own = GameData.own.first
    func missing(sticker id: String) -> Int { max(0, (GameData.own.patternMedals[id] ?? GameData.own.emblems.first { $0.id == id }?.medals ?? 0) - medals.count) }
    var daily: (battle: Battle, choice: GameChoice, done: Bool) {
        var b = GameData.battles.arenas[2]
        b.id = "daily"; b.name = "Daily challenge"; b.date = "2026-12-24"
        b.history = "Five waves, the last one with a super boss. Place, weather, aircraft and enemies are the same for everyone, and change at midnight (UTC). Try as often as you like: your best score of the day counts."
        var c = GameChoice(battle: "daily", plane: .mosquito)
        c.weather = .storm
        return (b, c, true)
    }
}

@main struct UIDemo: App {
    @State private var settings: GameSettings
    @State private var career = DemoCareer()
    @State private var input: InputCollector
    init() {
        // Always from the start, unless a test wants what was saved.
        if arg("keep") != "1" { UserDefaults.standard.removeObject(forKey: "combat-settings") }
        // -set '{"battle":"hist-ebro","plane":"i15"}'
        let all = CommandLine.arguments
        if let i = all.firstIndex(of: "-set"), i + 1 < all.count { UserDefaults.standard.set(Data(all[i + 1].utf8), forKey: "combat-settings") }
        let s = GameSettings()
        if let l = Language(rawValue: arg("lang")) { s.language = l }
        if arg("safe") == "1" { s.colourBlind = true }
        if arg("right") == "1" { s.stickOnRight = true }
        if arg("tilt") == "1" { s.tilt = true }
        _settings = State(initialValue: s)
        _input = State(initialValue: InputCollector(settings: s))
    }
    var body: some Scene { WindowGroup { screen.statusBarHidden().persistentSystemOverlays(.hidden).defersSystemGestures(on: .all) } }

    @ViewBuilder private var screen: some View {
        let choice = { var c = GameChoice(battle: arg("battle", "barcelona"), plane: .mosquito); c.paint = .silver; return c }()
        switch arg("screen", "menu") {
        case "hud": Fake(settings: settings, input: input, live: false)
        case "play": Fake(settings: settings, input: input, live: true)
        case "pause": ZStack { Fake(settings: settings, input: input, live: false); PauseView(hud: Scenery.frame(3).hud, settings: settings, resume: {}, restart: {}, quit: {}) }
        case "upgrade": ZStack { Fake(settings: settings, input: input, live: false); UpgradeView(wave: 3, offer: [GameData.upgrades[4], GameData.upgrades[8], GameData.upgrades[14]], levels: [GameData.upgrades[8].id: 1]) { print($0.id) } }
        case "result": ZStack { Fake(settings: settings, input: input, live: false); ResultView(result: .init(won: arg("won", "1") == "1", ending: arg("won", "1") == "1" ? "" : t("All the ships have been sunk."), score: 48_250, kills: 27, groundKills: 11, wave: 6, bestCombo: 5, record: true, points: 48_250, medals: arg("many", "0") == "0" ? ["terror", "ground"] : GameData.medals.prefix(6).map(\.id), unlocked: [.fw190, .p51]), choice: choice, career: career, settings: settings, again: {}, menu: {}) }
        case "loading": LoadingView(choice: choice, progress: 0.42, offline: arg("offline") == "1")
        default: DemoMenu(career: career, settings: settings)
        }
    }
}
struct DemoMenu: View {
    let career: DemoCareer, settings: GameSettings
    @State private var flown: GameChoice?
    var body: some View {
        if let flown { Text(verbatim: "FLY \(flown.battle) \(flown.plane.rawValue) \(flown.weather.rawValue) \(flown.paint.rawValue)").accessibilityIdentifier("flown") }
        else { MenuView(career: career, settings: settings, page: MenuPage(rawValue: arg("page")) ?? .battle) { flown = $0 } }
    }
}

/// A sky, a ground and what the simulation would say.
struct Fake: View {
    let settings: GameSettings, input: InputCollector, live: Bool
    @State private var said = ""
    @State private var haptics: Haptics?
    var body: some View {
        GeometryReader { g in
            TimelineView(.animation(paused: !live)) { time in
                let f = Scenery.frame(live ? time.date.timeIntervalSinceReferenceDate.truncatingRemainder(dividingBy: 1000) : 3)
                ZStack {
                    Scenery.sky
                    HUDView(frame: f, size: g.size, settings: settings, map: Scenery.map)
                    ControlsView(input: input, hud: f.hud)
                    if live { Text(verbatim: said).font(.caption.monospaced()).foregroundStyle(.white).padding(4).background(.black).position(x: g.size.width / 2, y: g.size.height * 0.6).accessibilityIdentifier("said") }
                }
                .onChange(of: time.date) { step(f) }
            }
        }
        .ignoresSafeArea()
        .onAppear { haptics = Haptics(settings: settings); input.onPause = { counts["pause", default: 0] += 1 } }
    }
    @State private var shown = 0
    @State private var since = 0.0
    @State private var counts: [String: Int] = [:]
    private func step(_ f: Frame) {
        shown += 1
        if f.time - since > 2 || f.time < since { if since > 0 { print("frames/s", Double(shown) / (f.time - since)) }; shown = 0; since = f.time }
        input.observe(f)
        let i = input.take()
        haptics?.update(f, input: i)
        for (k, on) in ["missile": i.missile, "next": i.nextTarget, "view": i.nextView] where on { counts[k, default: 0] += 1 }
        if i.fire { counts["fire", default: 0] += 1 }
        said = String(format: "p%+.2f r%+.2f y%+.2f %@ look%+.1f", i.pitch, i.roll, i.yaw, "\(i.fire ? "FIRE " : "")\(i.boost ? "BOOST " : "")\(i.brake ? "BRAKE " : "")m\(counts["missile"] ?? 0) n\(counts["next"] ?? 0) v\(counts["view"] ?? 0) p\(counts["pause"] ?? 0) f\(counts["fire"] ?? 0)", i.look.x)
    }
}

enum Scenery {
    static let scene = arg("scene", "day")
    static var sky: some View {
        let c: [Color] = scene == "night" ? [.black, Color(red: 0.05, green: 0.07, blue: 0.12), Color(red: 0.02, green: 0.03, blue: 0.03)] : scene == "snow" ? [.white, Color(white: 0.93), Color(white: 0.98)] : [Color(red: 0.35, green: 0.6, blue: 0.9), Color(red: 0.8, green: 0.88, blue: 0.95), Color(red: 0.45, green: 0.5, blue: 0.35)]
        return LinearGradient(colors: c, startPoint: .top, endPoint: .bottom)
    }
    static let map: CGImage? = {
        let r = UIGraphicsImageRenderer(size: CGSize(width: 512, height: 512))
        return r.image { c in
            UIColor(red: 0.35, green: 0.42, blue: 0.3, alpha: 1).setFill(); c.fill(CGRect(x: 0, y: 0, width: 512, height: 512))
            UIColor(red: 0.2, green: 0.35, blue: 0.5, alpha: 1).setFill(); c.fill(CGRect(x: 270, y: 260, width: 242, height: 252))
            UIColor.gray.setStroke(); for i in stride(from: 8, to: 512, by: 24) { UIBezierPath(rect: CGRect(x: i, y: 100, width: 1, height: 160)).stroke() }
        }.cgImage
    }()
    static func plane(_ id: Int, _ p: PlaneID, _ side: Side, _ at: Vec3, _ v: Vec3 = [100, 20, 0]) -> PlaneInstance {
        PlaneInstance(id: id, plane: p, side: side, paint: .blue, position: at, orientation: Quat(angle: atan2(v.y, v.x), axis: [0, 0, 1]), velocity: v)
    }
    static func frame(_ time: Double) -> Frame {
        var f = Frame()
        f.time = time; f.dt = 1 / 60
        let s = Float(sin(time))
        // The camera looks east from behind the aircraft.
        f.camera = CameraState(position: [-30, 0, 812], orientation: Quat(simd_float3x3([0, -1, 0], [0, 0, 1], [-1, 0, 0])), fov: 1.05)
        f.conditions = Conditions(weather: .sunny, time: scene == "night" ? .night : .day)
        f.fence = 3600
        var me = plane(1, .mosquito, .rep, [0, 0, 800], [130, 0, 0])
        me.isPlayer = true
        f.planes = [me, plane(2, .spitfire, .rep, [260, 90, 830]), plane(3, .bf109, .nat, [420, -40 + 20 * s, 840]), plane(4, .bf109, .nat, [700, 210, 900]), plane(5, .fw190, .nat, [-700, 400, 800], [90, -40, 0]), plane(6, .he111, .nat, [1500, -900, 1000], [-70, 30, 0]), plane(7, .zero, .nat, [300, 900, 700]), plane(8, .he111, .nat, [2200, -300, 900], [-70, 30, 0])]
        let many = Int(arg("many", "0"))!
        for i in 0..<many { let a = Float(i) * 0.7, r = 500 + Float(i * 47 % 2400); f.planes.append(plane(100 + i, i % 3 == 0 ? .spitfire : .bf109, i % 3 == 0 ? .rep : .nat, [cos(a) * r, sin(a) * r, 700 + Float(i * 31 % 400)])) }
        var h = HUDState()
        h.speed = 486; h.altitude = 1804; h.clearance = 800; h.heading = 90; h.health = 0.62; h.boost = 0.7; h.heat = 0.35; h.missiles = 5
        h.parts = ["wingL": 1, "wingR": 0.45, "tail": 0.8, "cockpit": 1, "tank": 0.6, "engine0": 0.9, "engine1": 0.2]
        h.sight = [350, 0, 800]; h.lead = [420, -70 + 20 * s, 842]; h.lock = [700, 210, 900]
        h.score = 48_250; h.combo = 3; h.lives = 2; h.kills = 14; h.wave = 4; h.waves = 6; h.enemies = 17; h.friends = 4
        h.assets = [.init(name: t("Tibidabo"), value: 0.9), .init(name: t("Control tower"), value: 0.45), .init(name: "Santa Eulàlia", value: 0)]
        if arg("boss", "1") == "1" { h.boss = .init(name: t("Titan giant fortress"), value: 0.38) }
        h.popups = [.init(id: 1, text: "+250 \(t("Near miss"))", age: 0.5)]
        h.feed = [t("You shot down {victim}", ["victim": "Bf 109"]), t("{by} shot down {victim}", ["by": "Puig", "victim": "Fw 190"]), t("{name} ({type}) is out of fuel", ["name": "Schneider", "type": "Komet"])]
        h.radio = ("Tibidabo", t("You are badly hit. Keep your distance!"))
        if arg("say") == "long" { h.radio = ("Tibidabo", t("Bombers, {clock} o’clock! Stop them!", ["clock": 11]) + " " + t("We have lost one! Protect the others!")) }
        if arg("banner") == "1" { h.banner = "\(t("Wave {n}", ["n": 4])): \(t("Titan giant fortress"))\n\(t("Knock out all six engines"))\n\(t("{n} {type} bombers on their way: stop them!", ["n": 6, "type": "He 111"]))" }
        for (i, p) in f.planes.enumerated() where i > 0 {
            var m = HUDState.Marker(id: p.id, kind: p.side == .rep ? .friend : p.plane == .he111 ? .bomber : .foe, position: p.position)
            m.locked = p.id == 3; m.health = p.id == 3 ? 0.5 : 1; m.label = p.plane.spec.nick
            h.markers.append(m)
        }
        for (i, at) in [Vec3(1600, 500, 20), Vec3(1650, 420, 20)].enumerated() { var m = HUDState.Marker(id: 50 + i, kind: .asset, position: at); m.label = ["Santa Eulàlia", "Tibidabo"][i]; h.markers.append(m) }
        h.markers.append(.init(id: 60, kind: .ground, position: [900, -350, 100]))
        if arg("trouble") == "1" { h.onFire = true; h.stalling = true; h.outside = 7.2; h.strain = 0.6; f.sounds = [.init(.struck, at: .zero), .init(.hit, at: .zero)]; h.ammo = 312; h.missiles = 0 }
        if arg("trouble") == "2" { h.ice = 0.8; f.planes[0].velocity.z = -60; h.clearance = 90; h.bombs = 3; h.missiles = 0; h.bombSight = [900, -100, 560]; h.wave = 0; h.jammed = true; h.heat = 1 }
        h.cinema = arg("cinema") == "1"
        f.hud = h
        return f
    }
}
