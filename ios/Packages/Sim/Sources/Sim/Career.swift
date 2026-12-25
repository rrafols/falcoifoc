// What is kept between games: points that open aircraft, medals, some with a paint, best scores, the campaign, and the daily
// challenge (combat/src/progress.ts, campaign.ts and daily.ts).
import Core
import Foundation

/// The facts of a game that the career counts.
public struct Flown: Sendable {
    public var battle: Battle
    public var weather: WeatherID = .sunny
    public var realistic = false
    /// Left halfway: what has been earned counts, but it is neither won nor lost.
    public var over = true
    public var won = false
    public var score = 0, kills = 0, groundKills = 0, wave = 0, bestCombo = 1, ownLosses = 0
    /// Something was defended, and all of it is still there.
    public var allStanding = false
    /// Super bosses brought down.
    public var felled: Set<PlaneID> = []
    /// Quick fights.
    public var planes = 0, freeForAll = false
    /// Campaign: the aircraft flown, how many of them are left (nil = none was used), and what became of the pilots.
    public var plane = PlaneID.i16, stock: Int?, crew: [(name: String, kills: Int, fate: PilotState)] = []
    /// It counts for the best scores: not when it started at a later wave.
    public var whole = true
    public init(battle: Battle) { self.battle = battle }
}

@MainActor public final class Career: CareerStore {
    private struct Saved: Codable {
        var points = 0, kills = 0, bosses: Set<PlaneID> = [], days: [String] = [], medals: [String: String] = [:], paint = Paint.blue, best: [String: Int] = [:]
        /// The campaign of the first version, to be carried over.
        var stock = 24, results: [Bool] = [], campaignScore = 0
        var campaign: Campaign?, own: OwnPaint?
    }
    private static let key = "combat-career"
    private let store: UserDefaults, now: () -> Date, open: Bool
    private var c = Saved() { didSet { save() } }
    private var cached: (day: String, battle: Battle, choice: GameChoice)?

    /// `open`: every aircraft and paint, for tests and pictures. `now` can be replaced to try another day.
    public init(defaults: UserDefaults = .standard, open: Bool = false, now: @escaping () -> Date = { Date() }) {
        store = defaults; self.now = now; self.open = open
        if let data = defaults.data(forKey: Career.key), let old = try? JSONDecoder().decode(Saved.self, from: data) {
            c = old
            if !isUnlocked(c.paint) { c.paint = .blue }
        }
        OwnPaint.current = self.own
    }
    private func save() { if let data = try? JSONEncoder().encode(c) { store.set(data, forKey: Career.key) } }

    // ---- Points, aircraft and paints ----

    public var points: Int { c.points }
    public var kills: Int { c.kills }
    public var medals: Set<String> { Set(c.medals.keys) }
    /// The day a medal was won, "2026-12-24".
    public func dateOf(_ medal: String) -> String? { c.medals[medal] }
    public var paint: Paint {
        get { c.paint }
        set { if isUnlocked(newValue) { c.paint = newValue } }
    }
    /// Points still missing for an aircraft; 0 = it can be flown.
    public func missing(_ plane: PlaneID) -> Int { open ? 0 : max(0, (GameData.arcade.needs[plane] ?? 0) - c.points) }
    public func isUnlocked(_ plane: PlaneID) -> Bool { missing(plane) == 0 }
    public func isUnlocked(_ paint: Paint) -> Bool { paint == .blue || paint == .own || open || GameData.medals.contains { $0.paint == paint && c.medals[$0.id] != nil } }
    /// The closed aircraft that comes next.
    public var next: PlaneID? { closed.min { missing($0) < missing($1) } }
    private var closed: [PlaneID] { GameData.arcade.planes.filter { !isUnlocked($0) } }

    // ---- Best scores ----

    /// For realistic flight, the battle's id with " realistic" after it.
    public func best(_ battle: String) -> Int {
        if battle == "daily" || battle == "daily realistic" { return c.best[battle.replacingOccurrences(of: "daily", with: "daily \(today)")] ?? 0 }
        return c.best[battle] ?? 0
    }
    public func best(_ battle: String, realistic: Bool) -> Int { best(battle + (realistic ? " realistic" : "")) }

    // ---- Campaign ----

    public var campaign: Campaign { c.campaign ?? Campaign(old: c.results, stock: c.stock, score: c.campaignScore) }
    public func restartCampaign() { c.campaign = Campaign() }

    // ---- The player's own paint ----

    public var own: OwnPaint {
        get { (c.own ?? GameData.own.first).tidy }
        set {
            c.own = newValue.tidy
            OwnPaint.current = own
        }
    }
    public func missing(sticker id: String) -> Int {
        if open { return 0 }
        return max(0, (GameData.own.patternMedals[id] ?? GameData.own.emblems.first { $0.id == id }?.medals ?? 0) - c.medals.count)
    }

    // ---- Daily challenge ----

    private var today: String { Career.day(now()) }
    /// In UTC, so that it is the same for everyone.
    nonisolated static func day(_ date: Date) -> String { String(date.ISO8601Format().prefix(10)) }

    public var daily: (battle: Battle, choice: GameChoice, done: Bool) {
        let day = today
        if cached?.day != day {
            let d = Career.challenge(day)
            cached = (day, d.battle, d.choice)
        }
        guard let cached else { fatalError("just made") }
        var choice = cached.choice
        choice.paint = c.paint
        return (cached.battle, choice, c.days.contains(day))
    }
    /// Daily challenges flown on consecutive days, up to today or yesterday.
    public var streak: Int {
        var at = now(), n = 0
        if !c.days.contains(Career.day(at)) { at -= 86400 }
        while c.days.contains(Career.day(at)) { n += 1; at -= 86400 }
        return n
    }
    /// Place, weather, aircraft, enemies and upgrades come from the date: the same as in the web game.
    nonisolated public static func challenge(_ day: String) -> (battle: Battle, choice: GameChoice) {
        let tiers: [[PlaneID]] = [[.cr32, .i15, .i16], [.i16, .bf109, .zero], [.bf109, .zero, .hurricane, .spitfire, .bf110, .bf109g], [.yak3, .bf109g, .fw190, .p38, .p47, .f4u], [.p51, .do335, .me262, .he162, .ho229]]
        let raids: [PlaneID] = [.ju52, .ju87, .sm81, .sm79, .he111, .b17]
        var r = TextDice(day)
        var battle = r.pick(GameData.battles.arenas.filter { $0.arcade.mode == .mission && $0.arcade.post == nil })
        let plane = r.pick(GameData.arcade.planes), weather = r.pick(WeatherID.allCases)
        battle.arcade.waves = tiers.enumerated().map { i, tier in
            let a = r.pick(tier), b = r.pick(tier.filter { $0 != a }), n = 7 + i + Int(r.next() * 3), last = i == tiers.count - 1
            var w = Wave(fighters: [Flight(a, Int((Double(n - i) * 0.6).rounded(.up))), Flight(b, Int(Double(n - i) * 0.4)), Flight(b, i, aces: true)].filter { $0.count > 0 })
            if !last && i % 2 == 1 {
                let type = raids[min(4, i + Int(r.next() * 2))]
                w.bombers = Flight(type, 3 + Int(r.next() * 3))
            }
            if last { w.boss = r.pick([.me323, .zeppelin]) }
            if i == 1 || i == 3 { w.ground = 5 }
            return w
        }
        battle.arcade.mode = .mission
        battle.arcade.seed = day
        battle.id = "daily"
        battle.name = "Daily challenge"
        battle.date = day
        battle.history = "Five waves, the last one with a super boss. Place, weather, aircraft and enemies are the same for everyone, and change at midnight (UTC). Try as often as you like: your best score of the day counts."
        var choice = GameChoice(battle: "daily", plane: plane)
        choice.weather = weather
        return (battle, choice)
    }

    // ---- After a game ----

    private func earned(_ medal: String, _ f: Flown, _ c: Saved) -> Bool {
        switch medal {
        case "ace": f.kills >= 5
        case "terror": f.kills >= 25
        case "hundred": c.kills >= 100
        case "combo": f.bestCombo >= 5
        case "clean": f.won && f.ownLosses == 0
        case "guard": f.won && f.allStanding
        case "giant": !f.felled.isEmpty
        case "zoo": c.bosses.count >= 4
        case "ground": f.groundKills >= 10
        case "ten": f.battle.arcade.mode == .endless && f.wave > 10
        case "twenty": f.battle.arcade.mode == .endless && f.wave > 20
        case "storm": f.won && f.weather == .storm
        case "last": f.won && f.freeForAll && f.planes >= 40
        case "daily": c.days.count >= 5
        default: false
        }
    }

    /// Counts a game, over or left halfway. Once for each: `Game` does it by itself. Returns what has been won; `report` = how it
    /// went for the squadron of the campaign.
    @discardableResult
    public func finish(_ f: Flown) -> (record: Bool, points: Int, medals: [String], unlocked: [PlaneID], report: CampaignReport?) {
        if !f.whole { return (false, 0, [], [], nil) }
        let shut = closed, mode = f.battle.arcade.mode, inCampaign = f.battle.inCampaign
        var s = c, record = false, report: CampaignReport?
        if inCampaign {
            var now = campaign
            report = now.record(f.battle.id, won: f.over ? f.won : nil, plane: f.plane, left: f.stock, crew: f.crew, score: f.score)
            s.campaign = now
        }
        s.points += f.score
        s.kills += f.kills
        s.bosses.formUnion(f.felled)
        let day = f.battle.date, isDaily = f.battle.id == "daily"
        if isDaily && f.over && !s.days.contains(day) { s.days = (s.days + [day]).suffix(60) }
        if f.over && mode != .quick && !inCampaign {
            let key = (isDaily ? "daily \(day)" : f.battle.id) + (f.realistic ? " realistic" : "")
            if f.score > s.best[key] ?? 0 {
                // Of the daily challenge, only today's.
                s.best = s.best.filter { !$0.key.hasPrefix("daily ") || $0.key.hasPrefix("daily \(day)") }
                s.best[key] = f.score
                record = true
            }
        }
        let fresh = GameData.medals.map(\.id).filter { s.medals[$0] == nil && earned($0, f, s) }
        for m in fresh { s.medals[m] = today }
        c = s
        return (record, f.score, fresh, shut.filter { isUnlocked($0) }, report)
    }
}
