// The menu in two steps, as in the web game: the battle, then the aircraft.
import Core
import Observation
import SwiftUI

/// What is chosen. The battle, the aircraft and the rest are remembered in GameSettings.
@MainActor @Observable final class MenuModel {
    let career: any CareerStore, settings: GameSettings
    enum Step { case battle, plane }
    enum Over { case medals, settings }
    var step = Step.battle
    var over: Over?
    /// The career isn't observable: goes up when something of it changes here.
    private(set) var changes = 0
    /// Starting the campaign again has been asked for once.
    var sure = false

    init(career: any CareerStore, settings: GameSettings) { self.career = career; self.settings = settings }

    var battle: Battle {
        let id = settings.saved.battle
        if id == "daily" { return career.daily.battle }
        // Never one that has been flown or isn't open yet.
        if id.hasPrefix("camp-") { return campaignMissions.first { $0.id == id } ?? campaignMissions[0] }
        return GameData.battles.all.first { $0.id == id } ?? GameData.battles.arenas[0]
    }
    var mode: Mode { _ = changes; return settings.saved.battle == "daily" ? .daily : Mode.allCases.first { $0.battles.contains { $0.id == battle.id } } ?? .mission }
    var isDaily: Bool { mode == .daily }
    /// The missions of this stage, to choose from.
    var campaignMissions: [Battle] { _ = changes; return career.campaign.options }
    var inCampaign: Bool { mode == .campaign }
    /// At a gun there is no aircraft to choose.
    var atPost: Bool { battle.arcade.post != nil }

    /// The same place in another mode, or the first one it has.
    func pick(_ m: Mode) {
        sure = false
        switch m {
        case .daily: settings.saved.battle = "daily"
        case .campaign: settings.saved.battle = campaignMissions[0].id
        default:
            let here = Place.of(battle)
            settings.saved.battle = (m.battles.first { Place.id($0.id) == here } ?? m.battles[0]).id
        }
    }
    func pick(_ b: Battle) { settings.saved.battle = isDaily ? "daily" : b.id }
    /// No aircraft of this type left in the campaign.
    func isGone(_ p: PlaneID) -> Bool { inCampaign && !atPost && career.campaign.aircraft(p) == 0 }
    /// Campaign: the pilots chosen; nil = the best ones.
    private var chosen: [String]?
    var crew: [String] { _ = changes; return career.campaign.crew(battle, plane, chosen: chosen).map(\.name) }
    var seats: Int { career.campaign.seats(battle, plane) }
    func toggle(_ name: String) {
        let now = crew
        if now.contains(name) { chosen = now.filter { $0 != name } } else if now.count < seats { chosen = now + [name] }
    }

    var planes: [PlaneID] { isDaily ? [career.daily.choice.plane] : battle.arcade.planes ?? GameData.arcade.planes }
    var plane: PlaneID { planes.contains(settings.saved.plane) && !isGone(settings.saved.plane) ? settings.saved.plane : planes.first { !isGone($0) } ?? planes[0] }
    func isShut(_ p: PlaneID) -> Bool { !isDaily && !atPost && !career.isUnlocked(p) }
    func missing(_ p: PlaneID) -> Int { max(0, (GameData.arcade.needs[p] ?? 0) - career.points) }
    var time: TimeOfDay { isDaily ? career.daily.choice.time : battle.arcade.time ?? settings.saved.time }
    var weather: WeatherID { isDaily ? career.daily.choice.weather : settings.saved.weather }
    var difficulty: GameChoice.Difficulty { isDaily ? career.daily.choice.difficulty : settings.saved.difficulty }
    var paint: Paint { get { _ = changes; return career.paint } set { career.paint = newValue; changes += 1 } }
    var own: OwnPaint { get { _ = changes; return career.own } set { career.own = newValue; changes += 1 } }
    func missing(sticker: String) -> Int { _ = changes; return career.missing(sticker: sticker) }
    func best(_ b: Battle) -> Int { _ = changes; return career.best(b.id) }
    var canFly: Bool { !isShut(plane) && !isGone(plane) && !(inCampaign && career.campaign.over) }

    func restartCampaign() {
        guard career.campaign.over || sure else { sure = true; return }
        sure = false
        career.restartCampaign()
        changes += 1
        chosen = nil
        settings.saved.battle = campaignMissions[0].id
    }

    var blue: Int { Int((Double(settings.saved.planes * settings.saved.share) / 100).rounded()) }
    /// One by one, mixing the types.
    var bosses: [PlaneID] { (0..<3).flatMap { i in GameData.arcade.bosses.filter { settings.saved.bosses[$0.rawValue] ?? 0 > i } } }

    var choice: GameChoice {
        let s = settings.saved
        var c = isDaily ? career.daily.choice : GameChoice(battle: battle.id, plane: plane)
        c.paint = paint; c.realistic = s.realistic
        guard !isDaily else { return c }
        c.difficulty = s.difficulty; c.weather = s.weather; c.time = time
        // A battle with its own hour also has its own pace.
        c.passing = s.passing && battle.arcade.time == nil
        if inCampaign, !atPost { c.crew = chosen }
        if mode == .quick { c.planes = s.planes; c.blue = s.freeForAll ? 1 : blue; c.freeForAll = s.freeForAll; c.bosses = bosses; c.ground = [0, 6, 14][s.ground] }
        return c
    }
    /// What was chosen in the first step, in a line.
    var summary: String {
        let s = settings.saved
        var out = [t(mode.name), Place.name(Place.of(battle))]
        if mode == .quick {
            out.append(s.freeForAll ? t("Free for all, {n} aircraft", ["n": s.planes]) : t("{blue} blue against {red} red", ["blue": blue, "red": s.planes - blue]))
            if !bosses.isEmpty { out.append("\(t("Super bosses")): \(bosses.count)") }
        }
        if time != .day { out.append(time.name) }
        if choice.passing { out.append(t("Time goes by during the battle")) }
        out.append(weather.name)
        if s.realistic { out.append(t("Realistic flight")) }
        out.append(difficulty == .ace ? "\(t("Enemy pilots")): \(difficulty.name)" : t(["easy": "Novice enemy pilots", "normal": "Trained enemy pilots", "hard": "Veteran enemy pilots"][difficulty.rawValue]!))
        return out.joined(separator: " · ")
    }
}

/// Where the menu opens.
public enum MenuPage: String, Sendable { case battle, aircraft, medals, settings }

/// The whole menu. `play` is called with what was chosen; `preview` each time the choice changes, to get the terrain and the models ready.
public struct MenuView: View {
    @State private var model: MenuModel
    @State private var pad = PadMenu()
    private let play: (GameChoice) -> Void, preview: (GameChoice) -> Void
    /// Instead of the picture of the aircraft: a live model, say.
    private let aircraft: ((PlaneID, Paint) -> AnyView)?

    public init(career: any CareerStore, settings: GameSettings, page: MenuPage = .battle, aircraft: ((PlaneID, Paint) -> AnyView)? = nil, preview: @escaping (GameChoice) -> Void = { _ in }, play: @escaping (GameChoice) -> Void) {
        let model = MenuModel(career: career, settings: settings)
        if page == .aircraft { model.step = .plane }
        model.over = page == .medals ? .medals : page == .settings ? .settings : nil
        _model = State(initialValue: model)
        self.play = play; self.preview = preview; self.aircraft = aircraft
    }

    public var body: some View {
        GeometryReader { g in
            let compact = g.size.height < 520
            ZStack {
                VStack(spacing: 0) {
                    MenuBar(model: model, compact: compact)
                    if model.step == .battle { BattleStep(model: model, compact: compact, width: g.size.width, fly: fly) } else { PlaneStep(model: model, compact: compact, aircraft: aircraft, fly: fly) }
                }
                .environment(\.padLayer, 0)
                .accessibilityHidden(model.over != nil)
                if let over = model.over {
                    Group {
                        switch over {
                        case .medals: MedalsPanel(career: model.career) { model.over = nil }
                        case .settings: SettingsPanel(settings: model.settings) { model.over = nil }
                        }
                    }
                    .environment(\.padLayer, 1)
                }
            }
        }
        .background { Backdrop(place: Place.of(model.battle), soft: model.step == .battle) }
        .id(model.settings.language) // every text again
        .menuStyle()
        .onChange(of: model.choice, initial: true) { _, c in preview(c) }
        .onAppear {
            pad.first = "go"
            pad.onBack = { if model.over != nil { model.over = nil } else { model.step = .battle } }
            pad.onStart = { if model.over != nil { model.over = nil } else if model.step == .battle, !model.atPost { model.step = .plane } else { fly() } }
            pad.onPage = { if model.over == nil { model.step = $0 > 0 && !model.atPost ? .plane : .battle } }
        }
        .padRoot(pad)
    }
    private func fly() { if model.canFly { play(model.choice) } }
}
extension View {
    /// Common to all the menus: dark, and texts that grow with the system's size up to where they still fit.
    func menuStyle() -> some View { foregroundStyle(.white).preferredColorScheme(.dark).environment(\.colorScheme, .dark).dynamicTypeSize(...DynamicTypeSize.accessibility2) }
}
struct Backdrop: View {
    let place: String
    var soft = true
    var body: some View {
        // Of its own size: a picture that fills would make the screen wider.
        Color.black.overlay { Picture(name: place, fill: true).blur(radius: soft ? 14 : 5, opaque: true) }.overlay(Look.ink.opacity(soft ? 0.66 : 0.45)).clipped().ignoresSafeArea()
    }
}

private struct MenuBar: View {
    let model: MenuModel, compact: Bool
    var body: some View {
        HStack(spacing: compact ? 6 : 10) {
            if !compact { Text(t("Air combat over Catalonia")).font(.title3.bold()).lineLimit(1).minimumScaleFactor(0.7).accessibilityAddTraits(.isHeader); Spacer(minLength: 8) }
            step(1, "Battle", .battle)
            if !model.atPost {
                Image(systemName: "chevron.right").font(.caption.bold()).foregroundStyle(.secondary).accessibilityHidden(true)
                step(2, "Aircraft", .plane)
            }
            Spacer(minLength: 8)
            tool("medals", t("Medals"), "medal.fill") { model.over = .medals }
            tool("settings", t("Settings"), "gearshape.fill") { model.over = .settings }
        }
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .padding(.horizontal, compact ? 4 : 24).padding(.vertical, compact ? 4 : 10)
    }
    private func step(_ n: Int, _ name: String, _ to: MenuModel.Step) -> some View {
        let on = model.step == to
        return Button { model.step = to } label: {
            HStack(spacing: 8) {
                Text(verbatim: "\(n)").font(.subheadline.bold()).foregroundStyle(on ? .black : .white).frame(width: 26, height: 26).background(on ? Look.gold : .white.opacity(0.2), in: Circle())
                Text(t(name)).font(.headline).foregroundStyle(on ? .white : .white.opacity(0.75)).lineLimit(1).fixedSize()
            }
            .padding(.horizontal, 8).frame(minHeight: 44).contentShape(Rectangle())
        }
        .buttonStyle(Pressing()).accessibilityAddTraits(on ? .isSelected : [])
        .padTarget("step.\(n)") { model.step = to }
    }
    private func tool(_ id: String, _ name: String, _ symbol: String, _ then: @escaping () -> Void) -> some View {
        ChoiceButton(id: id, isChoice: false, radius: 22, padding: 14, action: then) {
            ViewThatFits(in: .horizontal) {
                Label(name, systemImage: symbol).font(.subheadline.weight(.semibold)).lineLimit(1).fixedSize()
                Image(systemName: symbol)
            }
        }
        .fixedSize().accessibilityLabel(name)
    }
}

// MARK: - 1. The battle

private struct BattleStep: View {
    let model: MenuModel, compact: Bool, width: CGFloat, fly: () -> Void
    @Environment(\.padMenu) private var pad
    var body: some View {
        VStack(spacing: 0) {
            modes
            HStack(alignment: .top, spacing: compact ? 14 : 24) {
                ScrollViewReader { p in ScrollView { places.padding(.bottom, 12) }.padScroll(pad, p).onAppear { p.scrollTo("place.\(model.battle.id)") } }.containerRelativeFrame(.horizontal) { w, _ in w * (compact ? 0.43 : 0.45) }
                ScrollViewReader { p in ScrollView { VStack(alignment: .leading, spacing: 8) { if model.mode == .quick { QuickOptions(model: model) } else { About(model: model) }; Options(model: model) }.padding(.bottom, 12).padding(.trailing, 8) }.padScroll(pad, p) }
                    .id("options.\(model.settings.saved.battle)") // from the top for each battle
            }
            .padding(.horizontal, compact ? 4 : 24).padding(.top, compact ? 6 : 14)
            HStack(spacing: 14) {
                Text(model.summary).font(.footnote).foregroundStyle(.white.opacity(0.85)).lineLimit(2).frame(maxWidth: .infinity, alignment: .leading)
                Group {
                    if model.atPost { GoButton(id: "go", title: t("To the guns"), symbol: "scope", action: fly).disabled(!model.canFly) }
                    else { GoButton(id: "go", title: t("Choose your aircraft"), symbol: "chevron.right") { model.step = .plane }.disabled(model.inCampaign && model.career.campaign.over) }
                }
                .fixedSize()
            }
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
            .padding(.horizontal, compact ? 4 : 24).padding(.top, 6).padding(.bottom, compact ? 2 : 16)
        }
    }
    private var modes: some View {
        ScrollViewReader { p in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(Mode.allCases) { m in
                        ChoiceButton(id: "mode.\(m.id)", on: m == model.mode, action: { model.pick(m) }) {
                            if compact { Label(t(m.name), systemImage: m.symbol).labelStyle(Tight()).font(.subheadline.weight(.semibold)).fixedSize() }
                            else {
                                VStack(alignment: .leading, spacing: 3) {
                                    Label(t(m.name), systemImage: m.symbol).labelStyle(Tight()).font(.headline)
                                    Text(t(m.about)).font(.caption).foregroundStyle(.white.opacity(0.8)).lineLimit(3)
                                }
                                .frame(width: max(142, (width - 48 - 5 * 8) / 6 - 20), alignment: .topLeading).frame(maxHeight: .infinity, alignment: .topLeading).padding(.vertical, 10)
                            }
                        }
                    }
                }
                .fixedSize(horizontal: false, vertical: true).padding(.horizontal, compact ? 4 : 24).padding(.vertical, 5)
            }
            .padScroll(pad, p)
            .onAppear { p.scrollTo("mode.\(model.mode.id)") }
        }
        .fixedSize(horizontal: false, vertical: true)
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
    }

    @ViewBuilder private var places: some View {
        if model.isDaily {
            PlaceCard(model: model, battle: model.career.daily.battle, height: compact ? 150 : 260)
        } else {
            if model.mode == .campaign { CampaignBar(model: model) }
            // Not lazy: the chosen one has to exist to scroll to it, and the others for the controller.
            let all = !model.inCampaign ? model.mode.battles : model.career.campaign.over ? [] : model.campaignMissions
            Grid(horizontalSpacing: 10, verticalSpacing: 10) {
                ForEach(Array(stride(from: 0, to: all.count, by: 2)), id: \.self) { i in
                    GridRow {
                        PlaceCard(model: model, battle: all[i], height: compact ? 96 : 150)
                        if i + 1 < all.count { PlaceCard(model: model, battle: all[i + 1], height: compact ? 96 : 150) } else { Color.clear.frame(height: 1) }
                    }
                }
            }
            .padding(.top, 2)
        }
    }
}
private struct Tight: LabelStyle {
    func makeBody(configuration c: Configuration) -> some View { HStack(spacing: 6) { c.icon.foregroundStyle(Look.gold).imageScale(.small); c.title } }
}

private struct PlaceCard: View {
    let model: MenuModel, battle: Battle, height: CGFloat
    var body: some View {
        let on = battle.id == model.battle.id
        Button { model.pick(battle) } label: {
            Color.clear.frame(height: height).overlay { Picture(name: Place.of(battle), fill: true) }
                .overlay(LinearGradient(colors: [.clear, .black.opacity(0.25), .black.opacity(0.85)], startPoint: .top, endPoint: .bottom))
                .overlay(alignment: .bottomLeading) {
                    VStack(alignment: .leading, spacing: 1) {
                        Text(Place.name(Place.of(battle))).font(.headline).lineLimit(2).minimumScaleFactor(0.8)
                        if let line = note { Text(line).font(.caption).foregroundStyle(.white.opacity(0.9)).lineLimit(model.inCampaign ? 2 : 1).minimumScaleFactor(0.55) }
                    }
                    .multilineTextAlignment(.leading).shadow(color: .black, radius: 3).padding(10)
                }
                .overlay(alignment: .topTrailing) {
                    if on { Image(systemName: "checkmark.circle.fill").font(.title3).symbolRenderingMode(.palette).foregroundStyle(.black, Look.gold).padding(8) }
                }
                .clipShape(RoundedRectangle(cornerRadius: 12))
                .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(on ? Look.gold : .white.opacity(0.25), lineWidth: on ? 2.5 : 1))
                .contentShape(RoundedRectangle(cornerRadius: 12))
        }
        .buttonStyle(Pressing())
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
        .accessibilityElement(children: .combine).accessibilityAddTraits(on ? [.isButton, .isSelected] : .isButton)
        .padTarget("place.\(battle.id)") { model.pick(battle) }
    }
    private var note: String? {
        if model.inCampaign {
            let reward = Squadron.reward(Campaign.reward(battle.id))
            return reward.isEmpty ? nil : "\(t("If you win")): \(reward)"
        }
        if model.mode == .quick { return nil }
        let best = model.best(battle)
        return best > 0 ? "\(t("Best score")): \(number(best))" : nil
    }
}

/// The stages so far, and what the squadron has left.
private struct CampaignBar: View {
    let model: MenuModel
    var body: some View {
        let _ = model.changes
        let c = model.career.campaign, alive = c.pilots.filter { $0.state != .lost }.count
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 4) {
                ForEach(Campaign.stages.indices, id: \.self) { i in
                    let p = c.playedIn(i), now = i == c.stage && !c.over
                    ZStack {
                        Capsule().fill(p == nil ? (now ? Look.gold : .white.opacity(0.14)) : p!.won ? Color(hex: 0x3f8f4f) : Look.go)
                        if let p { Image(systemName: p.won ? "checkmark" : "xmark") } else { Text(verbatim: "\(i + 1)").foregroundStyle(now ? .black : .white) }
                    }
                    .font(.caption.bold()).frame(height: 22).foregroundStyle(.white)
                    .accessibilityElement().accessibilityLabel(p.map { "\(Place.name(Place.id($0.id))): \(t($0.won ? "Won" : "Lost"))" } ?? "\(i + 1)")
                }
            }
            HStack(spacing: 10) {
                Group {
                    if c.over { Text(Squadron.verdict(c)) }
                    else if model.sure { Text(ui("Tap again to lose this campaign")) }
                    else { Text("\(t("Stage {n} of {all}", ["n": c.stage + 1, "all": Campaign.stages.count]))\n\(Campaign.types.map { "\(c.aircraft($0)) × \($0.shortName)" }.joined(separator: ", ")) · \(alive == 1 ? t("1 pilot") : t("{n} pilots", ["n": alive]))") }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                if c.over { PlainButton(id: "campaign.restart", title: t("New campaign")) { model.restartCampaign() }.fixedSize() }
                else if c.started {
                    ChoiceButton(id: "campaign.restart", on: model.sure, isChoice: false, radius: 22, padding: 0) { model.restartCampaign() } label: { Image(systemName: "arrow.counterclockwise").font(.headline) }.accessibilityLabel(t("Start again"))
                }
            }
        }
        .font(.subheadline.weight(.semibold)).padding(.horizontal, 12).padding(.vertical, 8).frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(hex: 0x3c3012).opacity(0.85), in: RoundedRectangle(cornerRadius: 12)).foregroundStyle(Color(hex: 0xffe3a1))
        .padding(.bottom, 8)
    }
}
/// Campaign: the pilots, to choose who flies.
private struct CrewRow: View {
    let model: MenuModel, compact: Bool
    var body: some View {
        let flying = model.crew, seats = model.seats
        Divider().frame(height: compact ? 44 : 70).padding(.horizontal, 6)
        Text(t("Who flies with you: {n} of {all}", ["n": flying.count, "all": seats])).font(compact ? .caption : .subheadline).fontWeight(.semibold).foregroundStyle(Look.gold).frame(width: compact ? 86 : 110, alignment: .leading)
        ForEach(model.career.campaign.pilots) { p in
            let on = flying.contains(p.name), can = p.state == .ok && (on || flying.count < seats)
            ChoiceButton(id: "pilot.\(p.name)", on: on, padding: 10, action: { model.toggle(p.name) }) {
                VStack(spacing: 2) {
                    Text(verbatim: p.name).font(compact ? .footnote : .subheadline).fontWeight(.semibold)
                    if p.state == .ok { HStack(spacing: 1) { ForEach(0..<3, id: \.self) { Image(systemName: $0 < p.rank ? "star.fill" : "star") } }.font(.system(size: 9)).foregroundStyle(Look.gold) }
                    Label(p.state == .ok ? Squadron.rank(p.rank) : t(p.state == .hurt ? "wounded" : "lost"), systemImage: p.state.symbol).labelStyle(State(show: p.state != .ok)).font(.caption2).foregroundStyle(.white.opacity(0.8))
                }
                .lineLimit(1).fixedSize().padding(.vertical, 4)
            }
            .disabled(!can)
        }
    }
    private struct State: LabelStyle {
        let show: Bool
        func makeBody(configuration c: Configuration) -> some View { HStack(spacing: 3) { if show { c.icon }; c.title } }
    }
}

/// What the battle is. Those that happened are told as they were, and what is invented is said.
private struct About: View {
    let model: MenuModel
    var body: some View {
        let b = model.battle
        VStack(alignment: .leading, spacing: 6) {
            Text(t(b.name)).font(.title3.bold()).fixedSize(horizontal: false, vertical: true).accessibilityAddTraits(.isHeader)
            Text(model.isDaily ? Date.now.formatted(Date.FormatStyle(date: .long, time: .omitted, locale: Locale(identifier: model.settings.language.rawValue), timeZone: .gmt)) : t(b.date)).font(.subheadline).foregroundStyle(.white.opacity(0.75))
            if model.isDaily {
                let c = model.career.daily
                VStack(alignment: .leading, spacing: 6) {
                    Label(c.choice.plane.spec.name, systemImage: "airplane")
                    Label(c.choice.weather.name, systemImage: c.choice.weather.symbol)
                    Label(c.done ? ui("Done for today; you can try again") : ui("Ends today at midnight (UTC)"), systemImage: c.done ? "checkmark.circle.fill" : "clock")
                }
                .font(.subheadline.weight(.semibold)).foregroundStyle(Color(hex: 0xffe3a1)).padding(.vertical, 4)
            }
            Text(t(b.history)).font(.callout).lineSpacing(2).fixedSize(horizontal: false, vertical: true)
            if !b.simplified.isEmpty { Text(t(b.simplified)).font(.footnote).foregroundStyle(.white.opacity(0.75)).fixedSize(horizontal: false, vertical: true) }
            let links = b.sources.compactMap { s in s.count > 1 ? URL(string: s[1]).map { (s[0], $0) } : nil }
            if !links.isEmpty {
                Text(t("Read more")).font(.footnote.weight(.semibold)).padding(.top, 2)
                ForEach(links, id: \.1) { name, url in
                    Link(destination: url) { Label(name, systemImage: "book").font(.footnote).multilineTextAlignment(.leading).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading) }.tint(Color(hex: 0x8ecbff))
                }
            }
        }
    }
}

private struct Options: View {
    let model: MenuModel
    var body: some View {
        @Bindable var settings = model.settings
        let s = settings.saved, guns = s.realistic || model.battle.arcade.gunsOnly == true
        VStack(alignment: .leading, spacing: 8) {
            Heading(t("Flight"))
            Choices(id: "flight", all: [(false, t("Arcade"), nil), (true, t("Realistic"), nil)], chosen: s.realistic) { settings.saved.realistic = $0 }
            note(t(s.realistic ? "Everyone flies as in reality: aircraft stall, lose their wings if they dive too fast and run out of ammunition. No missiles, no help with aiming, and the ground kills." : "Easy to fly: no stalls, endless ammunition, missiles and some help with aiming."))
            if !model.isDaily {
                Heading(t("Weather"))
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 92), spacing: 8)], spacing: 8) { ForEach(WeatherID.allCases, id: \.self) { sky($0, s.weather) } }
                note(s.weather.about(realistic: s.realistic, gunsOnly: guns))
                Heading(t("Time of day"))
                Choices(id: "time", all: (model.battle.arcade.time.map { [$0] } ?? TimeOfDay.allCases).map { ($0, $0.name, $0.symbol) }, chosen: model.time) { if model.battle.arcade.time == nil { settings.saved.time = $0 } }
                if model.battle.arcade.time == nil { SwitchRow(title: t("Time goes by during the battle"), on: $settings.saved.passing).font(.subheadline) }
                if model.battle.arcade.passes != nil { note(t(model.time == .dusk ? "Night falls as you fight." : "The battle starts in the dark, and day breaks as you fight.")) }
                else if model.time == .night { note(t("You see little more than 1 km.") + (model.battle.arcade.strike == nil ? " " + t("Searchlights look for the enemy.") : "")) }
                Heading(t("Enemy pilots"))
                Choices(id: "skill", all: GameChoice.Difficulty.allCases.map { ($0, $0.name, nil) }, chosen: s.difficulty) { settings.saved.difficulty = $0 }
            }
        }
    }
    private func note(_ s: String) -> some View { Text(s).font(.footnote).foregroundStyle(.white.opacity(0.8)).fixedSize(horizontal: false, vertical: true) }
    private func sky(_ w: WeatherID, _ now: WeatherID) -> some View {
        Button { model.settings.saved.weather = w } label: {
            VStack(spacing: 4) {
                Image(systemName: w.symbol).symbolRenderingMode(.multicolor).font(.title3).frame(height: 24)
                Text(w.name).font(.footnote.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.7).shadow(color: .black.opacity(0.6), radius: 2)
            }
            .padding(6).frame(maxWidth: .infinity, minHeight: 60)
            .background(LinearGradient(colors: w.sky, startPoint: .top, endPoint: .bottom), in: RoundedRectangle(cornerRadius: 12))
            .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(w == now ? Look.gold : .white.opacity(0.25), lineWidth: w == now ? 3 : 1)).contentShape(Rectangle())
        }
        .buttonStyle(Pressing()).accessibilityLabel(w.name).accessibilityAddTraits(w == now ? .isSelected : [])
        .padTarget("sky.\(w.rawValue)") { model.settings.saved.weather = w }
    }
}

private struct QuickOptions: View {
    let model: MenuModel
    var body: some View {
        @Bindable var settings = model.settings
        let s = settings.saved
        VStack(alignment: .leading, spacing: 8) {
            Heading(t("Game"))
            Choices(id: "game", all: [(false, t("Two teams"), "person.2.fill"), (true, t("Free for all"), "person.fill")], chosen: s.freeForAll) { settings.saved.freeForAll = $0 }
            Text(t(s.freeForAll ? "Everyone against everyone. The last one flying wins." : "Blue against red. You choose how many on each side.")).font(.footnote).foregroundStyle(.white.opacity(0.8))
            SliderRow(title: t("Aircraft in the fight"), value: .init(get: { Float(settings.saved.planes) }, set: { settings.saved.planes = Int($0) }), range: 10...60, step: 10, text: "\(s.planes)")
            if !s.freeForAll {
                SliderRow(title: t("Your team’s share"), value: .init(get: { Float(settings.saved.share) }, set: { settings.saved.share = Int($0) }), range: 10...90, step: 5, text: "\(s.share) %")
                Text(t("{blue} blue (with you) against {red} red", ["blue": model.blue, "red": s.planes - model.blue])).font(.footnote).foregroundStyle(.white.opacity(0.8))
            } else { Text(t("{n}: you and {m} rivals", ["n": s.planes, "m": s.planes - 1])).font(.footnote).foregroundStyle(.white.opacity(0.8)) }
            Heading(t("Targets on the ground"))
            Choices(id: "ground", all: [(0, t("None"), nil), (1, t("Some"), nil), (2, t("Many"), nil)], chosen: s.ground) { settings.saved.ground = $0 }
            Heading(t("Super bosses"))
            ForEach(GameData.arcade.bosses, id: \.self) { boss($0, s.bosses[$0.rawValue] ?? 0) }
        }
    }
    private func boss(_ p: PlaneID, _ n: Int) -> some View {
        HStack(spacing: 10) {
            Picture(name: p.rawValue).frame(width: 72, height: 44).opacity(n > 0 ? 1 : 0.65)
            VStack(alignment: .leading, spacing: 1) {
                Text(p.spec.nick).font(.subheadline.bold())
                Text(t(GameData.arcade.bossAbout[p] ?? "")).font(.caption).foregroundStyle(.white.opacity(0.8)).fixedSize(horizontal: false, vertical: true)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            HStack(spacing: 2) {
                count(p, n, -1, "minus")
                Text(verbatim: "\(n)").font(.headline.monospacedDigit()).frame(minWidth: 22)
                count(p, n, 1, "plus")
            }
        }
        .padding(8).background(n > 0 ? Look.gold.opacity(0.16) : .white.opacity(0.07), in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(n > 0 ? Look.gold : .white.opacity(0.15)))
        .accessibilityElement(children: .combine).accessibilityValue("\(n)")
        .accessibilityAdjustableAction { set(p, n + ($0 == .increment ? 1 : -1)) }
    }
    private func set(_ p: PlaneID, _ n: Int) { model.settings.saved.bosses[p.rawValue] = min(3, max(0, n)) }
    private func count(_ p: PlaneID, _ n: Int, _ by: Int, _ symbol: String) -> some View {
        ChoiceButton(id: "boss.\(p.rawValue).\(by)", isChoice: false, radius: 22, padding: 0, action: { set(p, n + by) }) { Image(systemName: symbol).font(.subheadline.bold()) }.disabled(n + by < 0 || n + by > 3)
    }
}

// MARK: - 2. The aircraft

private struct PlaneStep: View {
    let model: MenuModel, compact: Bool, aircraft: ((PlaneID, Paint) -> AnyView)?, fly: () -> Void
    @ScaledMetric private var grow = 1.0
    @Environment(\.padMenu) private var pad
    @Environment(\.accessibilityReduceMotion) private var still
    var body: some View {
        VStack(spacing: 0) {
            HStack(alignment: .top, spacing: compact ? 12 : 28) {
                ScrollView { Group { if model.paint == .own { PaintEditor(model: model) } else { info } }.padding(.horizontal, compact ? 12 : 20).padding(.vertical, compact ? 9 : 20) }.scrollBounceBehavior(.basedOnSize)
                    .background(Look.ink.opacity(0.66), in: RoundedRectangle(cornerRadius: 16)).frame(width: compact ? 330 : 390).fixedSize(horizontal: false, vertical: !compact && model.paint != .own)
                VStack(spacing: 8) {
                    Group { if let aircraft { aircraft(model.plane, model.paint) } else { Picture(name: model.plane.rawValue).shadow(color: .black.opacity(0.5), radius: 12, y: 8) } }
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                        .saturation(model.isShut(model.plane) ? 0.2 : 1)
                        .id(model.plane.rawValue).transition(still ? .identity : .opacity).animation(still ? nil : .easeOut(duration: 0.2), value: model.plane)
                        .accessibilityHidden(true)
                    paints
                }
            }
            .padding(.horizontal, compact ? 4 : 24).padding(.vertical, compact ? 4 : 16).frame(maxHeight: .infinity)
            strip
            HStack(spacing: 14) {
                PlainButton(id: "back", title: t("Back"), symbol: "chevron.left") { model.step = .battle }.fixedSize()
                Text(model.summary).font(.footnote).foregroundStyle(.white.opacity(0.85)).lineLimit(2).multilineTextAlignment(.center).frame(maxWidth: .infinity)
                GoButton(id: "go", title: t("Fly"), symbol: "airplane.departure", action: fly).disabled(!model.canFly).fixedSize()
            }
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
            .padding(.horizontal, compact ? 4 : 24).padding(.top, 6).padding(.bottom, compact ? 2 : 16)
        }
    }
    private var info: some View {
        let p = model.plane, realistic = model.settings.saved.realistic
        let missiles = realistic || p == .sb2 || model.battle.arcade.gunsOnly == true ? 0 : GameData.arcade.handling[p]?.arcade.missiles ?? 0
        return VStack(alignment: .leading, spacing: compact ? 5 : 10) {
            HStack(spacing: 6) {
                Text(p.spec.name).font(compact ? .headline : .title2.bold()).lineLimit(compact ? 1 : 2).minimumScaleFactor(0.7).accessibilityAddTraits(.isHeader)
                Spacer(minLength: 4)
                if missiles > 0 {
                    HStack(spacing: 3) { MissileShape().fill(Look.gold).frame(width: 18 * grow, height: 18 * grow); Text(verbatim: "\(missiles)").font(.headline).monospacedDigit() }
                        .accessibilityElement(children: .ignore).accessibilityLabel("\(t("Missiles")): \(missiles)")
                }
            }
            if model.isShut(p) {
                let need = GameData.arcade.needs[p] ?? 0
                VStack(alignment: .leading, spacing: 4) {
                    Label(t("Opens with {n} more points", ["n": number(model.missing(p))]), systemImage: "lock.fill").font(.subheadline.weight(.semibold))
                    ProgressView(value: Double(min(model.career.points, need)), total: Double(max(1, need))).tint(Look.gold)
                }
                .foregroundStyle(Look.gold)
            }
            Text(t(GameData.arcade.about[p] ?? p.spec.about)).font(compact ? .caption : .callout).foregroundStyle(.white.opacity(0.85)).fixedSize(horizontal: false, vertical: true)
            if p != .sb2, let both = GameData.arcade.handling[p] {
                let h = realistic ? both.realistic : both.arcade
                Grid(alignment: .leading, horizontalSpacing: 12, verticalSpacing: compact ? 2 : 9) {
                    bar(t("Speed"), h.speed, "\(number(Int(h.kmh))) km/h"); bar(t("Turning"), h.turn); bar(t("Rolling"), h.roll); bar(t("Firepower"), h.fire); bar(t("Toughness"), h.strength)
                }
                .font(compact ? .footnote : .subheadline)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    private func bar(_ name: String, _ v: Float, _ figure: String? = nil) -> some View {
        GridRow {
            Text(name).lineLimit(1)
            // Never empty: the least of the group isn't nothing.
            HStack(spacing: 8) { GeometryReader { g in Capsule().fill(.white.opacity(0.18)).overlay(alignment: .leading) { Capsule().fill(Look.gold).frame(width: g.size.width * CGFloat(0.14 + min(1, max(0, v)) * 0.86)) } }.frame(height: 9); if let figure { Text(figure).bold().monospacedDigit().fixedSize() } }
                .animation(still ? nil : .easeOut(duration: 0.35), value: v)
        }
        .accessibilityElement(children: .ignore).accessibilityLabel(name).accessibilityValue(figure ?? "\(Int((14 + v * 86).rounded())) %")
    }
    private var paints: some View {
        HStack(spacing: 4) {
            Image(systemName: "paintbrush.fill").font(.subheadline).foregroundStyle(Look.gold).padding(.trailing, 4).accessibilityLabel(t("Paint"))
            ForEach(Paint.mine, id: \.self) { p in
                let mine = model.career.isUnlocked(p), on = model.paint == p, medal = GameData.medals.first { $0.paint == p }
                Button { model.paint = p } label: {
                    RoundedRectangle(cornerRadius: 8).fill(p.swatch).frame(width: 36, height: 30).opacity(mine ? 1 : 0.45)
                        .overlay { if p == .own { Image(systemName: "pencil").font(.subheadline.bold()).shadow(color: .black, radius: 2) } }
                        .overlay { if !mine { Image(systemName: "lock.fill").font(.caption).shadow(color: .black, radius: 2) } }
                        .overlay(RoundedRectangle(cornerRadius: 8).strokeBorder(on ? Look.gold : .white.opacity(0.4), lineWidth: on ? 3 : 1))
                        .frame(width: 44, height: 44).contentShape(Rectangle())
                }
                .buttonStyle(Pressing()).allowsHitTesting(mine)
                .accessibilityLabel(mine || medal == nil ? p.name : "\(p.name): \(t("medal “{name}”", ["name": t(medal!.name)]))").accessibilityAddTraits(on ? .isSelected : [])
                .padTarget("paint.\(p.rawValue)", radius: 8) { if mine { model.paint = p } }
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge).padding(.horizontal, 12).background(Look.ink.opacity(0.6), in: Capsule())
    }
    private var strip: some View {
        ScrollViewReader { proxy in
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    ForEach(model.planes, id: \.self) { p in
                        let shut = model.isShut(p) || model.isGone(p)
                        ChoiceButton(id: "plane.\(p.rawValue)", on: p == model.plane, padding: 6, action: { model.settings.saved.plane = p }) {
                            VStack(spacing: 0) {
                                Picture(name: p.rawValue).frame(width: compact ? 76 : 116, height: compact ? 40 : 66).saturation(shut ? 0 : 1).brightness(shut ? -0.25 : 0)
                                Text(p.shortName + (model.inCampaign ? " × \(model.career.campaign.aircraft(p))" : "")).font(compact ? .caption : .subheadline).fontWeight(.medium).lineLimit(1).minimumScaleFactor(0.7)
                            }
                            .padding(.vertical, 4)
                            .overlay(alignment: .topTrailing) { if shut { Image(systemName: "lock.fill").font(.caption).foregroundStyle(Look.gold).padding(.top, 5) } }
                        }
                        .accessibilityLabel(p.spec.name + (model.inCampaign ? " × \(model.career.campaign.aircraft(p))" : shut ? ", \(ui("Locked"))" : ""))
                        .disabled(model.isGone(p))
                    }
                    if model.inCampaign { CrewRow(model: model, compact: compact) }
                }
                .padding(.horizontal, compact ? 4 : 24).padding(.vertical, 4).frame(maxWidth: .infinity)
            }
            .scrollBounceBehavior(.basedOnSize, axes: .horizontal)
            .padScroll(pad, proxy)
            .onAppear { proxy.scrollTo("plane.\(model.plane.rawValue)", anchor: .center) }
        }
        .fixedSize(horizontal: false, vertical: true)
        .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
    }
}
