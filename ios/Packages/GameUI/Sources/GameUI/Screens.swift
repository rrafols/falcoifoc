// Loading, pause, upgrades between waves and the end of a game.
import Core
import SwiftUI

/// While the terrain and the models arrive.
public struct LoadingView: View {
    let choice: GameChoice, daily: Battle?, progress: Float, offline: Bool
    /// `progress` 0..1; `daily`: the battle of today's challenge, if it is that one.
    public init(choice: GameChoice, daily: Battle? = nil, progress: Float, offline: Bool = false) { self.choice = choice; self.daily = daily; self.progress = progress; self.offline = offline }
    public var body: some View {
        let battle = GameData.battles.all.first { $0.id == choice.battle } ?? daily, k = Double(min(1, max(0, progress)))
        VStack(spacing: 14) {
            Spacer()
            Picture(name: choice.plane.rawValue).frame(maxHeight: 190).shadow(color: .black.opacity(0.5), radius: 12, y: 8)
            Text(t(battle?.name ?? "Daily challenge")).font(.title2.bold()).multilineTextAlignment(.center)
            VStack(spacing: 8) {
                ProgressView(value: k).tint(Look.gold)
                Text("\(ui("Loading the terrain")) · \(Int((k * 100).rounded())) %").font(.subheadline).monospacedDigit()
                if offline { Label(ui("No connection. The terrain will be simpler."), systemImage: "wifi.slash").font(.subheadline).foregroundStyle(Look.gold) }
            }
            .frame(maxWidth: 420).accessibilityElement(children: .combine)
            Spacer()
        }
        .padding().frame(maxWidth: .infinity, maxHeight: .infinity)
        .background { Backdrop(place: battle.map(Place.of) ?? "barcelona", soft: false) }
        .menuStyle()
    }
}

/// A sheet in the middle for the screens of the game, over its picture.
private struct Middle<Content: View>: View {
    var width: CGFloat = 640
    /// The content makes room for itself, with something that scrolls in the middle.
    var shrinks = false
    @ViewBuilder let content: Content
    @Environment(\.padMenu) private var pad
    var body: some View {
        ScrollViewReader { p in Group { if shrinks { inside } else { ViewThatFits(in: .vertical) { inside; ScrollView { inside } } } }.padScroll(pad, p) }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color.black.opacity(0.5).ignoresSafeArea())
            .accessibilityAddTraits(.isModal)
    }
    private var inside: some View {
        content.padding(20).frame(maxWidth: width).background(Look.panel, in: RoundedRectangle(cornerRadius: 20)).overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(.white.opacity(0.15)))
            .padding(8).frame(maxWidth: .infinity)
    }
}
private struct Figures: View {
    let rows: [(String, String)]
    var body: some View {
        VStack(spacing: 0) {
            ForEach(Array(rows.enumerated()), id: \.offset) { i, r in
                HStack { Text(r.0); Spacer(); Text(r.1).bold().monospacedDigit() }.font(.subheadline).padding(.vertical, 5).overlay(alignment: .top) { if i > 0 { Divider() } }.accessibilityElement(children: .combine)
            }
        }
    }
}

public struct PauseView: View {
    let hud: HUDState, settings: GameSettings, resume: () -> Void, restart: (() -> Void)?, photo: (() -> Void)?, replay: (() -> Void)?, quit: () -> Void
    @State private var pad = PadMenu()
    @State private var options = false
    /// `restart` nil = this game can't be flown again (the campaign).
    public init(hud: HUDState, settings: GameSettings, resume: @escaping () -> Void, restart: (() -> Void)?, photo: (() -> Void)? = nil, replay: (() -> Void)? = nil, quit: @escaping () -> Void) { self.photo = photo; self.replay = replay; self.hud = hud; self.settings = settings; self.resume = resume; self.restart = restart; self.quit = quit }
    public var body: some View {
        ZStack {
            Middle {
                VStack(alignment: .leading, spacing: 14) {
                    Text(t("Paused")).font(.title2.bold()).accessibilityAddTraits(.isHeader)
                    Figures(rows: [(t("Score"), number(hud.score))] + (hud.wave > 0 ? [(t("Wave"), hud.waves.map { "\(hud.wave) / \($0)" } ?? "\(hud.wave)")] : []) + [(t("Aircraft you shot down"), "\(hud.kills)")])
                    GoButton(id: "go", title: t("Continue"), symbol: "play.fill", action: resume).frame(maxWidth: .infinity)
                    if photo != nil || replay != nil {
                        HStack(spacing: 10) {
                            if let photo { PlainButton(id: "photo", title: t("Photo mode"), symbol: "camera.fill", wide: true, action: photo) }
                            if let replay { PlainButton(id: "replay", title: t("Watch the last kill"), symbol: "film", wide: true, action: replay) }
                        }
                    }
                    HStack(spacing: 10) {
                        PlainButton(id: "settings", title: t("Settings"), symbol: "gearshape.fill", wide: true) { options = true }
                        if let restart { PlainButton(id: "restart", title: t("Fly it again"), symbol: "arrow.counterclockwise", wide: true, action: restart) }
                        PlainButton(id: "quit", title: t("Choose a battle"), symbol: "list.bullet", wide: true, action: quit)
                    }
                }
            }
            .accessibilityHidden(options)
            if options { SettingsPanel(settings: settings) { options = false }.environment(\.padLayer, 1) }
        }
        .id(settings.language).menuStyle()
        .onAppear {
            pad.first = "go"
            pad.onBack = { if options { options = false } else { resume() } }
            pad.onStart = { if options { options = false } else { resume() } }
        }
        .padRoot(pad)
    }
}

/// Between waves: one of three.
public struct UpgradeView: View {
    let wave: Int, offer: [UpgradeInfo], levels: [String: Int], choose: (UpgradeInfo) -> Void
    @State private var pad = PadMenu()
    @State private var ready = false
    /// `levels`: how many of each the player already has, by id.
    public init(wave: Int, offer: [UpgradeInfo], levels: [String: Int] = [:], choose: @escaping (UpgradeInfo) -> Void) { self.wave = wave; self.offer = offer; self.levels = levels; self.choose = choose }
    public var body: some View {
        ViewThatFits(in: .vertical) { inside; ScrollView { inside } }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .background(Color.black.opacity(0.72).ignoresSafeArea())
            .menuStyle().accessibilityAddTraits(.isModal)
            .onAppear { pad.first = offer.first.map { "card.\($0.id)" } }
            // The thumbs are still on the buttons of the fight: nothing is chosen by accident.
            .task { try? await Task.sleep(for: .milliseconds(450)); ready = true }
            .padRoot(pad)
    }
    private var inside: some View {
        VStack(spacing: 14) {
            VStack(spacing: 2) {
                Text(t("Wave {n} cleared", ["n": wave])).font(.title2.bold()).foregroundStyle(Look.gold).accessibilityAddTraits(.isHeader)
                Text(t("Choose an upgrade")).font(.headline)
            }
            .shadow(color: .black, radius: 4)
            HStack(alignment: .top, spacing: 14) { ForEach(offer.prefix(3)) { card($0) } }.fixedSize(horizontal: false, vertical: true)
        }
        .padding(12).frame(maxWidth: 900).frame(maxWidth: .infinity)
        // All three have to be seen at once.
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
    }
    private func card(_ u: UpgradeInfo) -> some View {
        let c = u.kind.colour, have = levels[u.id] ?? 0
        return Button { pick(u) } label: {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    if let s = u.kind.symbol { Image(systemName: s).font(.title3) } else { MissileShape().rotation(.degrees(45)).frame(width: 24, height: 24) }
                    Text(u.kind.name + (u.rare == true ? " · \(t("Rare"))" : "")).font(.caption.weight(.bold)).textCase(.uppercase).lineLimit(2).minimumScaleFactor(0.7)
                }
                .foregroundStyle(c)
                Text(t(u.name)).font(.title3.bold()).fixedSize(horizontal: false, vertical: true)
                Text(t(u.text)).font(.subheadline).foregroundStyle(.white.opacity(0.9)).fixedSize(horizontal: false, vertical: true)
                Spacer(minLength: 4)
                if u.max > 1 { HStack(spacing: 5) { ForEach(0..<u.max, id: \.self) { i in Circle().fill(i <= have ? c : .white.opacity(0.22)).frame(width: 9, height: 9) } }.accessibilityElement().accessibilityLabel("\(have + 1)/\(u.max)") }
            }
            .multilineTextAlignment(.leading).padding(16).frame(maxWidth: .infinity, minHeight: 150, maxHeight: .infinity, alignment: .topLeading)
            .background(Look.panel).overlay(alignment: .top) { c.frame(height: 5) }
            .clipShape(RoundedRectangle(cornerRadius: 14)).overlay(RoundedRectangle(cornerRadius: 14).strokeBorder(c.opacity(0.5))).contentShape(RoundedRectangle(cornerRadius: 14))
        }
        .buttonStyle(Pressing()).accessibilityElement(children: .combine).accessibilityAddTraits(.isButton)
        .padTarget("card.\(u.id)", radius: 14) { pick(u) }
    }
    private func pick(_ u: UpgradeInfo) { if ready { choose(u) } }
}

public struct ResultView: View {
    let result: GameResult, choice: GameChoice, career: any CareerStore, settings: GameSettings, again: (() -> Void)?, replay: (() -> Void)?, menu: () -> Void
    @State private var pad = PadMenu()
    /// `again` nil = this game can't be flown again (the campaign).
    public init(result: GameResult, choice: GameChoice, career: any CareerStore, settings: GameSettings, again: (() -> Void)?, replay: (() -> Void)? = nil, menu: @escaping () -> Void) { self.replay = replay; self.result = result; self.choice = choice; self.career = career; self.settings = settings; self.again = again; self.menu = menu }

    private var title: String {
        guard choice.battle.hasPrefix("quick-") else { return t(result.won ? "All waves cleared" : "Game over") }
        return t(choice.freeForAll ? (result.won ? "The last one flying" : "Out of the fight") : result.won ? "Victory" : "Defeat")
    }
    public var body: some View {
        let r = result, campaign = choice.battle.hasPrefix("camp-"), quick = choice.battle.hasPrefix("quick-")
        let medals = GameData.medals.filter { r.medals.contains($0.id) }
        var rows = [(t("Score"), number(r.score))]
        if !quick { rows.append((t("Wave"), "\(r.wave)")) }
        rows += [(t("Aircraft you shot down"), "\(r.kills)")]
        if r.groundKills > 0 { rows.append((t("Targets on the ground"), "\(r.groundKills)")) }
        rows.append((t("Longest combo"), "×\(decimal(r.bestCombo, whole: true))"))
        if campaign { rows += Campaign.types.map { ("\(t("Aircraft left in the squadron")) · \($0.shortName)", "\(career.campaign.aircraft($0))") } }
        return Middle(width: 760, shrinks: true) {
            VStack(alignment: .leading, spacing: 12) {
                HStack(spacing: 12) {
                    Image(systemName: r.won ? "trophy.fill" : "flag.fill").font(.title).foregroundStyle(r.won ? Look.gold : .white.opacity(0.7)).accessibilityHidden(true)
                    VStack(alignment: .leading, spacing: 2) {
                        Text(title).font(.title2.bold()).accessibilityAddTraits(.isHeader)
                        if campaign, career.campaign.over { Text(Squadron.verdict(career.campaign)).font(.subheadline).foregroundStyle(.white.opacity(0.85)) }
                        else if !r.ending.isEmpty, r.ending != title { Text(r.ending).font(.subheadline).foregroundStyle(.white.opacity(0.85)) }
                    }
                    Spacer()
                    if r.record { Label(t("A new record!"), systemImage: "star.fill").font(.subheadline.bold()).foregroundStyle(.black).padding(.horizontal, 12).padding(.vertical, 6).background(Look.gold, in: Capsule()) }
                }
                ViewThatFits(in: .vertical) { gains(rows, medals); ScrollView { gains(rows, medals) } }
                HStack(spacing: 10) {
                    PlainButton(id: "menu", title: !campaign ? t("Choose a battle") : career.campaign.over ? t("Back to the campaign") : t("Next mission"), symbol: "list.bullet", wide: true, action: menu)
                    if let replay { PlainButton(id: "replay", title: t("Watch the last kill"), symbol: "film", wide: true, action: replay) }
                    if let again { GoButton(id: "go", title: t("Fly it again"), symbol: "arrow.counterclockwise", action: again).fixedSize() }
                }
            }
        }
        .menuStyle()
        .onAppear { pad.first = again == nil ? "menu" : "go"; pad.onBack = menu }
        .padRoot(pad)
    }
    private func gains(_ rows: [(String, String)], _ medals: [MedalInfo]) -> some View {
        HStack(alignment: .top, spacing: 24) {
            Figures(rows: rows).frame(maxWidth: .infinity)
            VStack(alignment: .leading, spacing: 10) {
                if let report = result.report {
                    ForEach(report.pilots.filter { $0.kills > 0 || $0.fate != .ok || $0.risen > 0 }, id: \.name) { p in gain(p.fate.symbol, p.name, line(p)) }
                    let reward = Squadron.reward(report.reward)
                    if !reward.isEmpty { gain("gift.fill", t("For the squadron"), reward) }
                }
                if result.points > 0 { gain("plus.circle.fill", t("+{n} career points", ["n": number(result.points)]), number(career.points)) }
                ForEach(medals) { m in gain(m.symbol, t("New medal: {name}", ["name": t(m.name)]), m.paint == nil ? nil : t("and a new paint scheme")) }
                ForEach(result.unlocked, id: \.self) { p in
                    HStack(spacing: 10) { Picture(name: p.rawValue).frame(width: 64, height: 40); Text(t("New aircraft: {name}", ["name": p.spec.name])).font(.subheadline.weight(.semibold)) }.accessibilityElement(children: .combine)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }
    private func line(_ p: CampaignReport.Line) -> String {
        ((p.fate == .lost ? [t("lost")] : p.fate == .hurt ? [t("wounded: misses the next mission")] : [])
            + (p.kills > 0 ? [t(p.kills == 1 ? "1 shot down" : "{n} shot down", ["n": p.kills])] : []) + (p.risen > 0 ? [t("now {rank}", ["rank": Squadron.rank(p.risen)])] : [])).joined(separator: ", ")
    }
    private func gain(_ symbol: String, _ line: String, _ more: String?) -> some View {
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: symbol).font(.title3).foregroundStyle(Look.gold).frame(width: 28)
            VStack(alignment: .leading, spacing: 1) { Text(line).font(.subheadline.weight(.semibold)); if let more { Text(more).font(.caption).foregroundStyle(.white.opacity(0.75)) } }
        }
        .accessibilityElement(children: .combine)
    }
}
