// Medals and settings, on top of the menu or of the pause.
import Core
import SwiftUI

struct MedalsPanel: View {
    let career: any CareerStore, close: () -> Void
    var body: some View {
        Sheet(title: t("Medals"), close: close) {
            let next = GameData.arcade.needs.filter { !career.isUnlocked($0.key) }.min { $0.value < $1.value }
            VStack(alignment: .leading, spacing: 12) {
                VStack(alignment: .leading, spacing: 6) {
                    Text("\(Text(number(career.points)).bold()) \(t("career points"))").font(.headline)
                    if let next {
                        Text(t("Next aircraft: {name}, at {n}", ["name": next.key.spec.name, "n": number(next.value)])).font(.subheadline).foregroundStyle(.white.opacity(0.85))
                        ProgressView(value: Double(min(career.points, next.value)), total: Double(next.value)).tint(Look.gold)
                    }
                }
                .padding(.top, 12)
                LazyVGrid(columns: [GridItem(.adaptive(minimum: 230), spacing: 10)], spacing: 10) { ForEach(GameData.medals) { medal($0, career.medals.contains($0.id)) } }
            }
        }
    }
    private func medal(_ m: MedalInfo, _ got: Bool) -> some View {
        HStack(alignment: .top, spacing: 12) {
            Image(systemName: got ? m.symbol : "lock.fill").font(.title2).foregroundStyle(got ? Look.gold : .white.opacity(0.4)).frame(width: 34, height: 34)
            VStack(alignment: .leading, spacing: 3) {
                Text(t(m.name)).font(.subheadline.bold()).foregroundStyle(got ? .white : .white.opacity(0.8))
                Text(t(m.text)).font(.caption).foregroundStyle(.white.opacity(0.75)).fixedSize(horizontal: false, vertical: true)
                if let p = m.paint { HStack(spacing: 6) { RoundedRectangle(cornerRadius: 3).fill(p.swatch).frame(width: 24, height: 13); Text("\(t("Paint scheme")): \(p.name)").font(.caption) } }
            }
            Spacer(minLength: 0)
        }
        .padding(10).frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(got ? Look.gold.opacity(0.14) : .white.opacity(0.05), in: RoundedRectangle(cornerRadius: 12))
        .overlay(RoundedRectangle(cornerRadius: 12).strokeBorder(got ? Look.gold.opacity(0.8) : .white.opacity(0.12)))
        .accessibilityElement(children: .combine).accessibilityValue(got ? "" : ui("Locked"))
        .padTarget("medal.\(m.id)") {}
    }
}

struct SettingsPanel: View {
    @Bindable var settings: GameSettings
    let close: () -> Void
    var body: some View {
        Sheet(title: t("Settings"), close: close) {
            VStack(alignment: .leading, spacing: 4) {
                Heading(ui("Language"))
                Choices(id: "language", all: Language.allCases.map { ($0, $0.name, nil) }, chosen: settings.language) { settings.language = $0 }
                Heading(t("Sound"))
                SliderRow(title: ui("Effects"), value: $settings.effectsVolume)
                SliderRow(title: t("Music"), value: $settings.musicVolume)
                Heading(t("Flying"))
                SliderRow(title: t("Steering sensitivity"), value: $settings.sensitivity, range: 0.5...2, step: 0.1)
                SwitchRow(title: t("Invert up and down"), on: $settings.invertPitch)
                SwitchRow(title: ui("Automatic fire"), note: ui("The guns fire by themselves while an enemy is right in front. Only with your fingers."), on: $settings.autoFire)
                SliderRow(title: ui("Size of the controls"), value: $settings.controlSize, range: 0.8...1.4, step: 0.1)
                SliderRow(title: ui("Visibility of the controls"), value: $settings.controlOpacity, range: 0.3...1, step: 0.1)
                SwitchRow(title: ui("Stick on the right"), on: $settings.stickOnRight)
                SwitchRow(title: ui("Steer by tilting"), note: ui("Hold the device as you like when you start: that is level flight."), on: $settings.tilt)
                SwitchRow(title: t("Aiming marker"), on: $settings.aimingMarker)
                SwitchRow(title: ui("Vibration"), on: $settings.haptics)
                Heading(t("Screen"))
                SwitchRow(title: t("Colours for colour blindness"), on: $settings.colourBlind)
                Text(t("Graphics quality")).frame(minHeight: 30)
                Choices(id: "quality", all: [(.auto, t("Automatic"), nil), (.high, t("High"), nil), (.low, t("Low"), nil)], chosen: settings.quality) { settings.quality = $0 }
                Heading(t("Controls"))
                Group {
                    Label { Text(ui(settings.stickOnRight ? "Right thumb anywhere on the right: a stick to steer. Left thumb: fire, and slide it to aim finely." : "Left thumb anywhere on the left: a stick to steer. Right thumb: fire, and slide it to aim finely.")) } icon: { Image(systemName: "hand.tap.fill") }
                    Label { Text(t("Missile at the enemy in the diamond · Boost · Brake, to turn tighter · Target: tap for the next enemy, hold to look at it")) } icon: { Image(systemName: "dot.viewfinder") }
                    Label { Text(ui("Controller: left stick to steer, R2 fire, A missile, L2 boost, L1 brake, X next enemy, Y view.")) } icon: { Image(systemName: "gamecontroller.fill") }
                    Label { Text(ui("Keyboard: arrows to steer, Space fire, F missile, W boost, S brake, Tab next enemy, C view, P pause.")) } icon: { Image(systemName: "keyboard.fill") }
                }
                .font(.footnote).foregroundStyle(.white.opacity(0.85)).padding(.vertical, 3)
                Heading(ui("Credits")).padTarget("credits") {}
                Text(markdown(t(creditsText))).font(.footnote).foregroundStyle(.white.opacity(0.85)).tint(Color(hex: 0x8ecbff))
                if let v = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String {
                    Text(ui("Version {v}", ["v": "\(v) (\(Bundle.main.infoDictionary?["CFBundleVersion"] as? String ?? "1"))"])).font(.footnote).foregroundStyle(.secondary).padding(.top, 4)
                }
            }
        }
    }
}
