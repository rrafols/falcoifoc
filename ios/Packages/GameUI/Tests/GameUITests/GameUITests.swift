import Core
import Foundation
import SwiftUI
import XCTest
import simd
@testable import GameUI

@MainActor final class GameUITests: XCTestCase {
    private func store() -> UserDefaults { let name = "test-\(UUID())"; addTeardownBlock { UserDefaults().removePersistentDomain(forName: name) }; return UserDefaults(suiteName: name)! }
    private var now = 0.0
    private func collector() -> InputCollector {
        let c = InputCollector(settings: GameSettings(store: store()))
        c.layout = ControlLayout(size: CGSize(width: 874, height: 402), insets: EdgeInsets(top: 0, leading: 62, bottom: 20, trailing: 62))
        c.clock = { [unowned self] in now }
        c.fake = .init()
        return c
    }
    private func step(_ c: InputCollector) -> PlayerInput { now += 1 / 60.0; return c.take() }

    func testStickAndButtonsAtOnce() {
        let c = collector()
        _ = step(c)
        c.touchBegan(1, at: CGPoint(x: 150, y: 250)); c.touchMoved(1, to: CGPoint(x: 250, y: 250)) // beyond its reach
        c.touchBegan(2, at: c.layout.circle(.fire).centre); c.touchBegan(3, at: c.layout.circle(.boost).centre)
        var i = step(c)
        XCTAssertEqual(i.roll, 1, accuracy: 0.001); XCTAssertEqual(i.pitch, 0, accuracy: 0.001)
        XCTAssertTrue(i.fire && i.boost && i.assisted)
        XCTAssertEqual(i.lead, 1, accuracy: 0.001)
        // The stick has come along, so that a short way back is already the other side.
        c.touchMoved(1, to: CGPoint(x: 250 - c.layout.reach * 1.5, y: 250))
        XCTAssertLessThan(step(c).roll, -0.1)
        // Up on the screen climbs, or dives when inverted.
        c.touchEnded(1); c.touchBegan(1, at: CGPoint(x: 150, y: 250)); c.touchMoved(1, to: CGPoint(x: 150, y: 190))
        XCTAssertEqual(step(c).pitch, 1, accuracy: 0.001)
        c.settings.invertPitch = true
        XCTAssertEqual(step(c).pitch, -1, accuracy: 0.001)
        c.touchEnded(1); c.touchEnded(2)
        i = step(c)
        XCTAssertEqual(i.lead, 0); XCTAssertEqual(i.roll, 0); XCTAssertFalse(i.fire); XCTAssertTrue(i.boost)
        c.touchEnded(3, cancelled: true)
        XCTAssertFalse(step(c).boost)
    }
    func testOneShotsComeOutOnce() {
        let c = collector()
        var pauses = 0
        c.onPause = { pauses += 1 }
        _ = step(c)
        c.touchBegan(1, at: c.layout.circle(.missile).centre)
        XCTAssertTrue(step(c).missile); XCTAssertFalse(step(c).missile)
        c.touchEnded(1); c.touchBegan(2, at: c.layout.circle(.missile).centre); c.touchEnded(2)
        XCTAssertTrue(step(c).missile); XCTAssertFalse(step(c).missile)
        // A short tap on fire between two steps still fires.
        c.touchBegan(3, at: c.layout.circle(.fire).centre); c.touchEnded(3)
        XCTAssertTrue(step(c).fire); XCTAssertFalse(step(c).fire)
        c.touchBegan(4, at: c.layout.circle(.pause).centre); c.touchEnded(4)
        _ = step(c); _ = step(c)
        XCTAssertEqual(pauses, 1)
    }
    func testTargetTapAndHold() {
        let c = collector()
        _ = step(c)
        c.touchBegan(1, at: c.layout.circle(.next).centre); XCTAssertFalse(step(c).nextTarget)
        c.touchEnded(1); XCTAssertTrue(step(c).nextTarget); XCTAssertFalse(step(c).nextTarget)
        var f = Frame()
        var me = PlaneInstance(id: 1, plane: .i16, side: .rep, paint: .blue, position: .zero, orientation: Quat(ix: 0, iy: 0, iz: 0, r: 1), velocity: [100, 0, 0]); me.isPlayer = true
        f.planes = [me]; f.hud.lock = [0, -100, 0] // to the right
        c.touchBegan(2, at: c.layout.circle(.next).centre)
        for _ in 0..<30 { c.observe(f); _ = step(c) }
        c.observe(f)
        XCTAssertEqual(step(c).look.x, .pi / 2, accuracy: 0.01)
        c.touchEnded(2); XCTAssertFalse(step(c).nextTarget)
        XCTAssertEqual(step(c).look, .zero)
    }
    func testSlidingOnFireAims() {
        let c = collector()
        _ = step(c)
        let p = c.layout.circle(.fire).centre
        c.touchBegan(1, at: p); c.touchMoved(1, to: CGPoint(x: p.x + 30, y: p.y))
        var turned: Float = 0
        for _ in 0..<30 { let i = step(c); XCTAssertTrue(i.fire); turned += i.roll * 1.9 / 60 }
        XCTAssertEqual(turned, 30 * 1.6 * 0.0021, accuracy: 0.002)
        XCTAssertEqual(step(c).roll, 0)
    }
    func testControllerHeldFromTheMenu() {
        let c = collector()
        c.fake!.down = [.missile] // choosing an upgrade with A
        XCTAssertFalse(step(c).missile); XCTAssertFalse(step(c).missile)
        c.fake!.down = []; _ = step(c)
        c.fake!.down = [.missile]
        XCTAssertTrue(step(c).missile); XCTAssertFalse(step(c).missile)
        c.fake!.stick = [1, 0, 0]; c.fake!.analogue = true
        let i = step(c)
        XCTAssertFalse(i.assisted); XCTAssertEqual(i.pitch, 1, accuracy: 0.001); XCTAssertFalse(c.usingTouch)
        now += 2 // a pause
        c.fake!.down = [.missile, .view]
        XCTAssertFalse(step(c).nextView)
    }
    func testAutomaticFire() {
        let c = collector()
        _ = step(c)
        var f = Frame()
        var me = PlaneInstance(id: 1, plane: .i16, side: .rep, paint: .blue, position: .zero, orientation: Quat(ix: 0, iy: 0, iz: 0, r: 1), velocity: [100, 0, 0]); me.isPlayer = true
        f.planes = [me]
        for (lead, fires) in [(Vec3(300, 5, 0), true), (Vec3(300, 60, 0), false), (Vec3(900, 0, 0), false), (Vec3(-300, 0, 0), false)] {
            f.hud.lead = lead; c.observe(f)
            XCTAssertEqual(step(c).fire, fires, "\(lead)")
        }
        f.hud.lead = [300, 0, 0]
        c.settings.autoFire = false; c.observe(f); XCTAssertFalse(step(c).fire)
        // A controller has its own trigger.
        c.settings.autoFire = true; c.fake!.stick = [1, 0, 0]; _ = step(c); c.observe(f); XCTAssertFalse(step(c).fire)
    }
    func testLayoutHasRoom() {
        for (size, side) in [(CGSize(width: 874, height: 402), 62.0), (CGSize(width: 667, height: 375), 0), (CGSize(width: 1133, height: 744), 0), (CGSize(width: 1376, height: 1032), 0)] {
            for (right, scale) in [(false, Float(1)), (true, 1), (false, 1.4), (true, 0.8)] {
                let l = ControlLayout(size: size, insets: EdgeInsets(top: 0, leading: side, bottom: 20, trailing: side), stickOnRight: right, scale: scale), all = ControlButton.allCases
                let screen = CGRect(origin: .zero, size: size).insetBy(dx: side, dy: 0)
                for a in all {
                    let c = l.circle(a)
                    XCTAssertGreaterThanOrEqual(c.radius * 2, scale < 1 ? 40 : 44)
                    XCTAssertTrue(screen.contains(CGRect(x: c.centre.x - c.radius, y: c.centre.y - c.radius, width: c.radius * 2, height: c.radius * 2)), "\(a) \(size)")
                    if a != .view, a != .pause { XCTAssertFalse(l.isStick(c.centre), "\(a) \(size)") }
                    XCTAssertEqual(l.button(at: c.centre), a)
                    for b in all where b != a { let d = l.circle(b); XCTAssertGreaterThan(hypot(c.centre.x - d.centre.x, c.centre.y - d.centre.y), c.radius + d.radius + 4, "\(a) \(b) \(size)") }
                }
            }
        }
    }
    func testTilt() {
        let t = TiltReader(), s = Float(0.5).squareRoot()
        XCTAssertEqual(t.lean([-s, 0, -s], homeOnRight: true), .zero) // held at 45°, home on the right
        XCTAssertGreaterThan(t.lean(normalize([-s, -0.3, -s]), homeOnRight: true).x, 0.5) // right side down
        XCTAssertGreaterThan(t.lean(normalize([-0.85, 0, -0.5]), homeOnRight: true).y, 0.3) // top towards the player
        t.reset()
        XCTAssertEqual(t.lean([s, 0, -s], homeOnRight: false), .zero)
        XCTAssertGreaterThan(t.lean(normalize([s, 0.3, -s]), homeOnRight: false).x, 0.5)
    }
    func testAutomaticFireAtTheBattery() {
        let s = GameSettings(store: store()), i = InputCollector(settings: s)
        i.touchBegan(1, at: CGPoint(x: 100, y: 200)); i.touchEnded(1)
        var f = Frame()
        f.hud.battery = 1; f.camera.position = [0, 0, 270]
        f.hud.lead = f.camera.position + f.camera.forward * 1500
        i.observe(f); XCTAssertTrue(i.take().fire)
        f.hud.lead = f.camera.position + f.camera.forward * 1500 + f.camera.right * 300
        i.observe(f); XCTAssertFalse(i.take().fire)
        s.autoFire = false; f.hud.lead = f.camera.position + f.camera.forward * 1500
        i.observe(f); XCTAssertFalse(i.take().fire)
    }
    func testSettingsAreKept() {
        let d = store(), a = GameSettings(store: d)
        a.language = .ca; a.quality = .low; a.sensitivity = 1.5; a.saved.bosses = ["titan": 2]
        let b = GameSettings(store: d)
        XCTAssertEqual(b.saved, a.saved)
        // From an older version, with less in it, or broken.
        XCTAssertEqual(GameSettings.read(Data(#"{"invert":true,"planes":999}"#.utf8)).invert, true)
        XCTAssertEqual(GameSettings.read(Data(#"{"planes":999}"#.utf8)).planes, 60)
        XCTAssertEqual(GameSettings.read(Data("no".utf8)), .init())
        XCTAssertFalse(GameSettings(store: store()).tilt)
    }

    final class Career: CareerStore {
        var points = 6000, medals: Set<String> = ["ace"], paint = Paint.blue
        func isUnlocked(_ p: PlaneID) -> Bool { points >= GameData.arcade.needs[p] ?? 0 }
        func isUnlocked(_ p: Paint) -> Bool { p == .blue || p == .silver }
        func best(_ b: String) -> Int { 0 }
        var campaign = Campaign()
        func restartCampaign() { campaign = Campaign() }
        var own = GameData.own.first
        func missing(sticker id: String) -> Int { max(0, (GameData.own.emblems.first { $0.id == id }?.medals ?? 0) - medals.count) }
        var daily: (battle: Battle, choice: GameChoice, done: Bool) { var b = GameData.battles.arenas[2]; b.id = "daily"; var c = GameChoice(battle: "daily", plane: .ho229); c.weather = .snow; return (b, c, false) }
    }
    func testMenuChoices() {
        let s = GameSettings(store: store()), career = Career(), m = MenuModel(career: career, settings: s)
        XCTAssertEqual(m.choice, { var c = GameChoice(battle: "barcelona", plane: .i16); c.paint = .blue; return c }())
        s.saved.battle = "montserrat"; m.pick(.quick)
        s.saved.planes = 40; s.saved.share = 25; s.saved.ground = 2; s.saved.bosses = ["titan": 2, "zeppelin": 1]
        XCTAssertEqual(m.choice.battle, "quick-montserrat"); XCTAssertEqual(m.choice.blue, 10); XCTAssertEqual(m.choice.ground, 14); XCTAssertEqual(m.choice.bosses, [.zeppelin, .titan, .titan])
        // Historic missions have their own aircraft and hour.
        m.pick(.historical); m.pick(GameData.battles.historic.first { $0.id == "hist-nit" }!)
        s.saved.plane = .spitfire
        XCTAssertEqual(m.choice.plane, .i15); XCTAssertEqual(m.choice.time, .night); XCTAssertEqual(m.choice.planes, 12)
        // The campaign: the two missions of the stage, who flies, and starting again asks twice.
        _ = career.campaign.record("camp-guixols", won: true, plane: .i15, left: 9, crew: [("Voltor", 0, .hurt)], score: 10)
        m.pick(.campaign)
        XCTAssertEqual(m.campaignMissions.map(\.id), Campaign.stages[1].map(\.id)); XCTAssertEqual(m.battle.id, Campaign.stages[1][0].id); XCTAssertTrue(m.canFly)
        XCTAssertNil(m.choice.crew); XCTAssertEqual(m.crew.count, m.seats); XCTAssertFalse(m.crew.contains("Voltor"))
        let first = m.crew[0]
        m.toggle(first); XCTAssertFalse(m.crew.contains(first)); XCTAssertEqual(m.choice.crew?.count, m.seats - 1)
        m.toggle(first); m.toggle("Voltor"); XCTAssertEqual(m.crew.count, m.seats); XCTAssertFalse(m.crew.contains("Voltor"))
        // At the guns there is no aircraft to choose, and nobody flies with you.
        m.pick(m.campaignMissions[1]); XCTAssertTrue(m.atPost); XCTAssertEqual(m.seats, 0); XCTAssertTrue(m.canFly); XCTAssertNil(m.choice.crew); XCTAssertEqual(m.choice.plane, .sb2)
        m.restartCampaign(); XCTAssertEqual(career.campaign.stage, 1); m.restartCampaign(); XCTAssertEqual(career.campaign.stage, 0)
        XCTAssertEqual(m.battle.id, Campaign.stages[0][0].id)
        // One type used up: the other one is flown; both, and it is over.
        _ = career.campaign.record("camp-guixols", won: false, plane: .i15, left: 0, crew: [], score: 0)
        m.pick(.campaign); s.saved.plane = .i15; XCTAssertTrue(m.isGone(.i15)); XCTAssertEqual(m.plane, .i16); XCTAssertTrue(m.canFly)
        _ = career.campaign.record("camp-barcelona", won: false, plane: .i16, left: 0, crew: [], score: 0)
        XCTAssertTrue(career.campaign.over); XCTAssertFalse(m.canFly)
        // Time goes by where the battle has no hour of its own.
        s.saved.passing = true; m.pick(.mission); XCTAssertTrue(m.choice.passing); m.pick(.historical); m.pick(GameData.battles.historic.first { $0.id == "hist-nit" }!); XCTAssertFalse(m.choice.passing)
        // The challenge chooses, and lends an aircraft that is still shut.
        m.pick(.daily); XCTAssertEqual(m.choice.plane, .ho229); XCTAssertEqual(m.choice.weather, .snow); XCTAssertTrue(m.canFly)
        m.pick(.mission); s.saved.plane = .ho229; XCTAssertFalse(m.canFly); XCTAssertEqual(m.missing(.ho229), 354_000)
        for mode in Mode.allCases where mode != .daily { XCTAssertFalse(mode.battles.isEmpty); for b in mode.battles { XCTAssertNotNil(Pictures.image(Place.of(b)), b.id) } }
        for p in GameData.arcade.planes + GameData.arcade.bosses + [.sb2] { XCTAssertNotNil(Pictures.image(p.rawValue), p.rawValue) }
    }
    func testControllerInMenus() {
        let p = PadMenu()
        var pressed: [String] = [], back = 0
        func add(_ id: String, _ x: CGFloat, _ y: CGFloat, layer: Int = 0) { p.targets[id] = .init(layer: layer, frame: CGRect(x: x, y: y, width: 80, height: 40), press: { pressed.append(id) }) }
        add("a", 0, 0); add("b", 100, 0); add("c", 0, 60); add("go", 100, 60)
        p.first = "go"; p.onBack = { back += 1 }
        p.step(x: 0, y: 0, down: [.ok], now: 0) // held from before
        p.step(x: 0, y: 0, down: [], now: 0.1); XCTAssertNil(p.focus)
        p.step(x: 0, y: -1, down: [], now: 0.2); XCTAssertEqual(p.focus, "go")
        p.step(x: 0, y: 0, down: [], now: 0.3)
        p.step(x: 0, y: -1, down: [], now: 0.4); XCTAssertEqual(p.focus, "b")
        p.step(x: -1, y: 0, down: [], now: 0.5); XCTAssertEqual(p.focus, "a")
        p.step(x: 0, y: 0, down: [.ok], now: 0.6); p.step(x: 0, y: 0, down: [.ok], now: 0.7); XCTAssertEqual(pressed, ["a"])
        add("top", 40, 40, layer: 1) // a sheet: what is under it can't be reached
        p.step(x: 1, y: 0, down: [], now: 0.8); XCTAssertEqual(p.focus, "top")
        p.step(x: 0, y: 0, down: [.back], now: 0.9); XCTAssertEqual(back, 1)
    }
    func testProjection() {
        let c = CameraState(position: [0, 0, 100], orientation: Quat(simd_float3x3([0, -1, 0], [0, 0, 1], [-1, 0, 0])), fov: .pi / 2)
        let p = Projection(c, CGSize(width: 800, height: 400))
        XCTAssertEqual(p([100, 0, 100]).at.x, 400, accuracy: 0.01); XCTAssertFalse(p([100, 0, 100]).behind)
        XCTAssertEqual(p([100, 100, 200]).at.x, 200, accuracy: 0.01); XCTAssertEqual(p([100, 100, 200]).at.y, 0, accuracy: 0.01)
        XCTAssertTrue(p([-100, 0, 100]).behind)
    }
    func testNumbers() {
        Language.current = .ca; defer { Language.current = .en }
        XCTAssertEqual(number(1_234_567), "1.234.567"); XCTAssertEqual(number(999), "999"); XCTAssertEqual(decimal(1.25), "1,3"); XCTAssertEqual(decimal(3, whole: true), "3")
        XCTAssertTrue(String(markdown(t(creditsText)).characters).contains("OpenStreetMap"))
        XCTAssertFalse(String(markdown(t(creditsText)).characters).contains("<"))
    }
    /// Every English text in the sources has a translation: in Core with `t`, here with `ui`.
    func testTexts() throws {
        let folder = URL(filePath: #filePath).deletingLastPathComponent().appending(path: "../../Sources/GameUI").standardizedFileURL
        let core = folder.deletingLastPathComponent().appending(path: "../../Core/Sources/Core/Resources").standardizedFileURL
        let known = try ["ca", "es"].map { try JSONDecoder().decode([String: String].self, from: Data(contentsOf: core.appending(path: "\($0).json"))) }
        func ok(_ s: String) -> Bool { known.allSatisfy { $0[s] != nil } }
        var missing: Set<String> = [], extra: Set<String> = []
        for f in try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil) where f.pathExtension == "swift" {
            let code = try String(contentsOf: f, encoding: .utf8)
            for m in code.matches(of: #/\bt\("((?:[^"\\]|\\.)*)"/#) where !m.output.1.contains(#"\("#) && !ok(String(m.output.1)) { missing.insert(String(m.output.1)) }
            for m in code.matches(of: #/\bui\("((?:[^"\\]|\\.)*)"/#) { let s = String(m.output.1); if textsToAdd[s] == nil && !ok(s) { missing.insert(s) } else if ok(s) { extra.insert(s) } }
        }
        let words = Mode.allCases.flatMap { [$0.name, $0.about] } + ["Blue", "Silver", "Desert", "Forest", "Night", "Sea", "Gold", "Day", "Dawn", "Dusk", "Novice", "Trained", "Veteran", "Ace", "Sunny", "Cloudy", "Rain", "Thunderstorm", "Snow", "Fire", "Missile", "Boost", "Brake", "Next enemy", "Cockpit or chase view", "Pause", creditsText]
            + GameData.medals.flatMap { [$0.name, $0.text] } + GameData.upgrades.flatMap { [$0.name, $0.text] } + GameData.battles.all.flatMap { [$0.name, $0.date, $0.history, $0.simplified] }.filter { !$0.isEmpty }
        for w in words where !ok(w) { missing.insert(w) }
        XCTAssertEqual(missing, [])
        print("already in Core, no need for ui():", extra.sorted())
        print("unused in textsToAdd:", textsToAdd.keys.filter { k in !((try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? []).filter { $0.pathExtension == "swift" && $0.lastPathComponent != "Texts.swift" }.contains { ((try? String(contentsOf: $0, encoding: .utf8)) ?? "").contains(k) } })
    }
    func testSymbolsExist() throws {
        #if canImport(AppKit)
        let names = Mode.allCases.map(\.symbol) + WeatherID.allCases.map(\.symbol) + TimeOfDay.allCases.map(\.symbol) + GameData.medals.map(\.symbol) + GameData.upgrades.compactMap(\.kind.symbol)
        for n in names { XCTAssertNotNil(NSImage(systemSymbolName: n, accessibilityDescription: nil), n) }
        #endif
    }
}

final class PictureTests: XCTestCase {
    func testTitle() throws { let i = try XCTUnwrap(Pictures.image("title")); XCTAssertGreaterThan(i.width, 2000) }
}
