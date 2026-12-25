// The campaign (combat/src/campaign.ts): six stages, and in all but the last one a choice of two missions, each with its own
// reward. The squadron has so many aircraft of each type and a few pilots with names, who gain experience, get wounded and get lost.
import Foundation

public struct Wingman: Codable, Sendable, Equatable, Identifiable {
    public var id: String { name }
    public var name: String, xp: Int, state: PilotState
    /// 0 novice, 1 trained, 2 veteran, 3 ace.
    public var rank: Int { Campaign.rank(xp) }
}

public struct Campaign: Codable, Sendable, Equatable {
    public struct Played: Codable, Sendable, Equatable { public var id: String, won: Bool }
    public private(set) var stage = 0
    public private(set) var i15 = 12, i16 = 10
    public private(set) var pilots: [Wingman] = Campaign.names.prefix(8).enumerated().map { Wingman(name: $1, xp: $0 < 2 ? 7 : $0 < 5 ? 3 : 0, state: .ok) }
    public private(set) var score = 0
    public private(set) var played: [Played] = []

    /// The pilots in the order they arrive; the player is Falcó.
    static let names = ["Oreneta", "Voltor", "Xoriguer", "Milà", "Trencalòs", "Àliga", "Esparver", "Astor", "Mussol", "Gavina", "Corb", "Merla"]
    static let most = 18
    public static let types: [PlaneID] = [.i15, .i16]
    public static var stages: [[Stage]] { GameData.arcade.stages }
    static func rank(_ xp: Int) -> Int { [3, 7, 13].reduce(0) { $0 + (xp >= $1 ? 1 : 0) } }

    public init() {}
    /// From the campaigns of before there were choices: seven missions in a row, and only so many aircraft.
    public init(old results: [Bool], stock: Int, score: Int) {
        let old = ["barcelona", "segre", "senia", "ebro", "penedes", "nit", "vilajuiga"], n = results.count
        guard n > 0, n <= old.count else { return }
        func stageOf(_ id: String) -> Int { Campaign.stages.firstIndex { $0.contains { $0.id == "camp-\(id)" } } ?? 0 }
        stage = n == old.count ? Campaign.stages.count : stageOf(old[n])
        for (id, won) in zip(old, results) where stageOf(id) < stage && !played.contains(where: { stageOf(String($0.id.dropFirst(5))) == stageOf(id) }) { played.append(Played(id: "camp-\(id)", won: won)) }
        i15 = (stock + 1) / 2; i16 = stock / 2
        self.score = score
    }

    public var aircraft: Int { i15 + i16 }
    public var over: Bool { stage >= Campaign.stages.count || aircraft <= 0 }
    public var started: Bool { self != Campaign() }
    public var won: Int { played.reduce(0) { $0 + ($1.won ? 1 : 0) } }
    public func aircraft(_ type: PlaneID) -> Int { type == .i15 ? i15 : type == .i16 ? i16 : 0 }
    /// The missions to choose from now.
    public var options: [Battle] { Campaign.stages[min(stage, Campaign.stages.count - 1)].compactMap { o in GameData.battles.campaign.first { $0.id == o.id } } }
    public static func reward(_ battle: String) -> Reward? { stages.joined().first { $0.id == battle }?.reward }
    /// The mission flown in a stage, or nil.
    public func playedIn(_ stage: Int) -> Played? { played.first { p in Campaign.stages[stage].contains { $0.id == p.id } } }

    // ---- Who flies ----

    public var able: [Wingman] { pilots.filter { $0.state == .ok } }
    /// How many friends can fly in a mission with an aircraft: as many as there are pilots and aircraft for.
    public func seats(_ b: Battle, _ plane: PlaneID) -> Int { b.arcade.post != nil ? 0 : max(0, min(b.arcade.friends ?? 5, able.count, aircraft(plane) - 1)) }
    /// Those who fly: the ones chosen, or the best; no more than there is room for.
    public func crew(_ b: Battle, _ plane: PlaneID, chosen: [String]? = nil) -> [Wingman] {
        let all = able, list = chosen.map { names in all.filter { names.contains($0.name) } }
            ?? all.enumerated().sorted { ($1.element.xp, $0.offset) < ($0.element.xp, $1.offset) }.map(\.element)
        return Array(list.prefix(seats(b, plane)))
    }

    /// After a mission; `won` nil = left halfway: its losses count, and it is still to be done. `left`: aircraft of that type
    /// afterwards; nil = none was used.
    public mutating func record(_ battle: String, won: Bool?, plane: PlaneID, left: Int?, crew: [(name: String, kills: Int, fate: PilotState)], score points: Int) -> CampaignReport {
        var report = CampaignReport(won: won == true, reward: nil, pilots: [])
        if let left { if plane == .i15 { i15 = max(0, left) } else if plane == .i16 { i16 = max(0, left) } }
        // Those who have missed this one are well again.
        if won != nil { heal() }
        for c in crew {
            guard let i = pilots.firstIndex(where: { $0.name == c.name }) else { continue }
            let before = pilots[i].rank
            pilots[i].state = c.fate
            if let won { pilots[i].xp += c.kills + (won ? 2 : 1) }
            let now = pilots[i].rank
            report.pilots.append(.init(name: c.name, kills: c.kills, fate: c.fate, risen: c.fate != .lost && now > before ? now : 0))
        }
        guard let won, stage < Campaign.stages.count else { return report }
        played.append(Played(id: battle, won: won))
        stage += 1
        score += points
        if won, stage < Campaign.stages.count, let r = Campaign.reward(battle) {
            report.reward = r
            i15 = min(Campaign.most, i15 + (r.i15 ?? 0)); i16 = min(Campaign.most, i16 + (r.i16 ?? 0))
            if r.rest == true { heal() }
            for _ in 0..<(r.pilots ?? 0) { if let name = Campaign.names.first(where: { n in !pilots.contains { $0.name == n } }) { pilots.append(Wingman(name: name, xp: 3, state: .ok)) } }
        }
        return report
    }
    private mutating func heal() { for i in pilots.indices where pilots[i].state == .hurt { pilots[i].state = .ok } }
}
