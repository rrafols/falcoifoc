import Core
import Foundation
import XCTest
@testable import Sim

@MainActor final class CareerTests: XCTestCase {
    private var suite = "", store: UserDefaults!
    override func setUp() async throws {
        suite = "sim-career-\(UUID().uuidString)"
        store = UserDefaults(suiteName: suite)
    }
    override func tearDown() async throws { store.removePersistentDomain(forName: suite) }

    private func flown(_ id: String, _ change: (inout Flown) -> Void = { _ in }) -> Flown {
        var f = Flown(battle: GameData.battles.all.first { $0.id == id }!)
        f.won = true
        change(&f)
        return f
    }

    func testPointsOpenAircraft() {
        let c = Career(defaults: store)
        XCTAssert(c.isUnlocked(.spitfire) && !c.isUnlocked(.bf109g) && !c.isUnlocked(.ho229))
        XCTAssertEqual(c.next, .bf109g)
        let got = c.finish(flown("montserrat") { $0.score = 16_000; $0.kills = 12; $0.bestCombo = 5 })
        XCTAssertEqual(Set(got.unlocked), [.bf109g, .bf110, .yak3])
        XCTAssertEqual(got.points, 16_000)
        XCTAssert(got.record)
        XCTAssertEqual(Set(got.medals), ["ace", "combo", "clean"])
        XCTAssertFalse(c.finish(flown("montserrat") { $0.score = 9000 }).record)
        // All of it is still there the next time.
        let again = Career(defaults: store)
        XCTAssertEqual(again.points, 25_000)
        XCTAssertEqual(again.best("montserrat"), 16_000)
        XCTAssertEqual(again.best("montserrat realistic"), 0)
        XCTAssertEqual(again.medals, ["ace", "combo", "clean"])
        XCTAssert(again.isUnlocked(.yak3) && !again.isUnlocked(.p38))
    }
    func testMedals() {
        let c = Career(defaults: store)
        func has(_ f: Flown, _ m: String) { XCTAssert(c.finish(f).medals.contains(m), m) }
        XCTAssertFalse(c.isUnlocked(Paint.gold))
        c.paint = .gold
        XCTAssertEqual(c.paint, .blue)
        has(flown("quick-nuria") { $0.felled = [.hydra, .titan] }, "giant")
        has(flown("quick-nuria") { $0.felled = [.me323, .zeppelin] }, "zoo")
        c.paint = .gold
        XCTAssertEqual(Career(defaults: store).paint, .gold)
        has(flown("quick-nuria") { $0.planes = 40; $0.freeForAll = true }, "last")
        has(flown("nuria-endless") { $0.won = false; $0.wave = 11 }, "ten")
        has(flown("nuria-endless") { $0.won = false; $0.wave = 21 }, "twenty")
        has(flown("nuria") { $0.weather = .storm }, "storm")
        has(flown("nuria") { $0.allStanding = true }, "guard")
        has(flown("nuria") { $0.groundKills = 10 }, "ground")
        has(flown("nuria") { $0.kills = 100 }, "hundred")
        XCTAssertEqual(c.medals.count, 14 - 2, "\(c.medals.sorted())") // without the combo's and the daily one
    }
    func testCampaign() {
        let c = Career(defaults: store), b = { (id: String) in GameData.battles.campaign.first { $0.id == id }! }
        XCTAssertEqual(c.campaign, Campaign()); XCTAssertEqual(c.campaign.aircraft, 22); XCTAssertEqual(c.campaign.able.count, 8)
        XCTAssertEqual(c.campaign.options.map(\.id), ["camp-guixols", "camp-amposta"])
        XCTAssertEqual(c.campaign.crew(b("camp-guixols"), .i16, chosen: ["Milà", "Corb"]).map(\.name), ["Milà"], "only those of the squadron")
        XCTAssertEqual(c.campaign.crew(b("camp-guixols"), .i16).first?.rank, 2, "the best by default")
        // Left halfway: the losses count, and it is still to be done.
        c.finish(flown("camp-guixols") { $0.over = false; $0.won = false; $0.stock = 9; $0.crew = [("Voltor", 1, .hurt)] })
        XCTAssertEqual(c.campaign.i16, 9); XCTAssertEqual(c.campaign.stage, 0); XCTAssertEqual(c.campaign.able.count, 7)
        // Won: reward, experience, and the wounded of before are back.
        let r = c.finish(flown("camp-amposta") { $0.stock = 8; $0.score = 500; $0.crew = [("Oreneta", 4, .ok), ("Milà", 0, .lost), ("Àliga", 1, .hurt)] }).report!
        XCTAssert(r.won); XCTAssertEqual(r.reward?.i16, 3)
        XCTAssertEqual(r.pilots.map(\.risen), [3, 0, 1])
        XCTAssertEqual(c.campaign.i16, 11); XCTAssertEqual(c.campaign.stage, 1); XCTAssertEqual(c.campaign.score, 500)
        XCTAssertEqual(c.campaign.pilots.filter { $0.state != .ok }.map(\.name), ["Milà", "Àliga"])
        XCTAssertEqual(c.best("camp-amposta"), 0)
        XCTAssertEqual(c.campaign.playedIn(0)?.won, true)
        // The battery takes nobody and uses no aircraft.
        XCTAssertEqual(c.campaign.seats(b("camp-rovira"), .i16), 0)
        let lost = c.finish(flown("camp-rovira") { $0.won = false }).report!
        XCTAssertNil(lost.reward); XCTAssertEqual(c.campaign.i16, 11); XCTAssertEqual(c.campaign.stage, 2)
        // It is all there the next time.
        let again = Career(defaults: store)
        XCTAssertEqual(again.campaign, c.campaign)
        again.restartCampaign()
        XCTAssertEqual(again.campaign, Campaign())
        for s in Campaign.stages { again.finish(flown(s[0].id) { $0.stock = 18 }) }
        XCTAssert(again.campaign.over); XCTAssertEqual(again.campaign.won, 6); XCTAssertEqual(again.campaign.i16, 18)
    }
    /// The seven missions of the first version.
    func testOldCampaign() {
        let old = Campaign(old: [true, false, true], stock: 15, score: 900)
        XCTAssertEqual(old.i15, 8); XCTAssertEqual(old.i16, 7); XCTAssertEqual(old.score, 900)
        XCTAssertEqual(old.options.map(\.id), ["camp-ebro", "camp-campredo"])
        XCTAssert(Campaign(old: Array(repeating: true, count: 7), stock: 5, score: 0).over)
        XCTAssertEqual(Campaign(old: [], stock: 24, score: 0), Campaign())
        // And the whole save, as the first version wrote it.
        store.set(try! JSONSerialization.data(withJSONObject: ["points": 4000, "kills": 3, "bosses": [], "days": [], "medals": [:], "paint": "blue", "best": [:], "stock": 15, "results": [true, false, true], "campaignScore": 900] as [String: Any]), forKey: "combat-career")
        let c = Career(defaults: store)
        XCTAssertEqual(c.points, 4000); XCTAssertEqual(c.campaign.stage, old.stage); XCTAssertEqual(c.own, GameData.own.first)
    }
    func testOwnPaint() {
        let c = Career(defaults: store)
        var o = c.own
        XCTAssertEqual(c.missing(sticker: "falcon"), 0); XCTAssertEqual(c.missing(sticker: "tiger"), 5); XCTAssertEqual(c.missing(sticker: "bolt"), 1)
        o.top = "#123456"; o.number = 700; o.pattern = "splinter"
        c.own = o
        XCTAssertEqual(c.own.top, GameData.own.first.top); XCTAssertEqual(c.own.number, 99)
        c.paint = .own
        let again = Career(defaults: store)
        XCTAssertEqual(again.paint, .own); XCTAssertEqual(again.own.pattern, "splinter"); XCTAssertEqual(OwnPaint.current, again.own)
        c.own = GameData.own.first
    }
    func testDaily() {
        var now = Date(timeIntervalSince1970: 1_798_070_400) // 2026-12-24
        let c = Career(defaults: store, now: { now })
        for i in 0..<5 {
            let d = c.daily
            XCTAssertFalse(d.done)
            XCTAssertEqual(d.battle.arcade.waves?.count, 5)
            var f = Flown(battle: d.battle)
            f.score = 1000 + i
            let got = c.finish(f)
            XCTAssertEqual(got.medals.contains("daily"), i == 4)
            XCTAssert(c.daily.done)
            XCTAssertEqual(c.best("daily"), 1000 + i)
            XCTAssertEqual(c.streak, i + 1)
            now += 86400
        }
        XCTAssertEqual(c.best("daily"), 0)
    }
    /// A whole game counts, once.
    func testGameCounts() {
        let c = Career(defaults: store), b = GameData.battles.campaign.first { $0.id == "camp-guixols" }!
        var choice = GameChoice(battle: b.id, plane: .p51)
        choice.difficulty = .easy
        let g = Game(choice, ground: Hills(b.arcade), career: c, seed: 4)
        XCTAssertEqual(g.choice.plane, .i15, "only what the mission allows")
        XCTAssertEqual(g.world.crew?.count, c.campaign.seats(b, .i15))
        var bot = Bot(), n = 0
        while g.result == nil && n < 200_000 {
            if let o = g.offer { g.choose(o[0]) }
            _ = g.advance(1 / 60, input: bot.input(g)); n += 1
        }
        let r = g.result!
        XCTAssertEqual(c.points, r.score)
        XCTAssertEqual(c.campaign.stage, 1)
        XCTAssertEqual(c.campaign.i15, min(18, 12 - g.world.losses.blue + (r.won ? 4 : 0)))
        XCTAssertEqual(r.report?.pilots.count, g.world.crew?.count)
        for p in r.report!.pilots { XCTAssertEqual(c.campaign.pilots.first { $0.name == p.name }?.state, p.fate) }
        g.leave()
        XCTAssertEqual(c.points, r.score)
        print("mission of the campaign: \(r), squadron \(c.campaign.aircraft)")
    }
}
