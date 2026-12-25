// The player's own paint (combat/src/main.ts, drawOwn): colours, pattern, emblem and number.
import Core
import SwiftUI

struct PaintEditor: View {
    let model: MenuModel
    private static let names = ["#f2f1ea": "White", "#b4bbc0": "Silver", "#5c656d": "Grey", "#1c2128": "Black", "#b3241d": "Red", "#d8641f": "Orange", "#e8b92e": "Yellow", "#c6a56b": "Sand", "#7a5636": "Brown", "#4d6138": "Olive", "#2e8b57": "Green", "#2a9d8f": "Turquoise", "#8ecbff": "Sky blue", "#1f5fae": "Blue", "#263a73": "Navy blue", "#7b3f98": "Purple", "#d9588f": "Pink"]
    static let patterns = ["plain": "Plain", "blotches": "Blotches", "splinter": "Splinter", "tiger": "Tiger"]
    static let emblems = ["falcon": "Falcon", "flame": "Flame", "star": "Star", "bolt": "Lightning", "stripes": "Four stripes", "sun": "Sun", "moon": "Moon", "rose": "Rose", "shark": "Shark", "bull": "Bull", "dragon": "Dragon", "skull": "Skull", "crown": "Crown"]

    var body: some View {
        let own = model.own
        VStack(alignment: .leading, spacing: 6) {
            colours("Above", \.top)
            Heading(t("Pattern"))
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 128), spacing: 8)], spacing: 8) {
                ForEach(GameData.own.patterns, id: \.self) { p in
                    let name = t(Self.patterns[p] ?? p)
                    earned(p, name, "pattern.\(p)", on: own.pattern == p, { model.own.pattern = p }) { Text(name).font(.subheadline.weight(.medium)).frame(maxWidth: .infinity) }
                }
            }
            if own.pattern != "plain" { colours("Second colour", \.second) }
            colours("Below", \.bottom)
            colours("Bands and number", \.bands)
            Heading(t("Emblem"))
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 54), spacing: 8)], spacing: 8) {
                ChoiceButton(id: "emblem.none", on: own.emblem.isEmpty, padding: 4, action: { model.own.emblem = "" }) { Image(systemName: "xmark").frame(maxWidth: .infinity).frame(height: 46) }.accessibilityLabel(t("None"))
                ForEach(GameData.own.emblems) { e in
                    earned(e.id, t(Self.emblems[e.id] ?? e.id), "emblem.\(e.id)", on: own.emblem == e.id, { model.own.emblem = e.id }) { EmblemPicture(emblem: e).frame(height: 46).frame(maxWidth: .infinity) }
                }
            }
            SliderRow(title: t("Number"), value: .init(get: { Float(own.number) }, set: { model.own.number = Int($0) }), range: 0...99, step: 1, text: own.number == 0 ? t("None") : "\(own.number)").padding(.top, 8)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
    private func colours(_ title: String, _ key: WritableKeyPath<OwnPaint, String>) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            Heading(t(title))
            LazyVGrid(columns: [GridItem(.adaptive(minimum: 44), spacing: 0)], spacing: 0) {
                ForEach(GameData.own.palette, id: \.self) { c in
                    let on = model.own[keyPath: key] == c
                    Button { model.own[keyPath: key] = c } label: {
                        Circle().fill(Color(css: c)).frame(width: 30, height: 30).overlay(Circle().strokeBorder(.white.opacity(0.45)))
                            .overlay { if on { Circle().strokeBorder(Look.gold, lineWidth: 3).frame(width: 40, height: 40) } }
                            .frame(width: 44, height: 44).contentShape(Rectangle())
                    }
                    .buttonStyle(Pressing()).accessibilityLabel(t(Self.names[c] ?? c)).accessibilityAddTraits(on ? .isSelected : [])
                    .padTarget("\(title).\(c)", radius: 22) { model.own[keyPath: key] = c }
                }
            }
        }
    }
    /// Closed until there are enough medals.
    private func earned(_ sticker: String, _ name: String, _ id: String, on: Bool, _ pick: @escaping () -> Void, @ViewBuilder _ label: () -> some View) -> some View {
        let missing = model.missing(sticker: sticker), content = label()
        return ChoiceButton(id: id, on: on, padding: 4, action: pick) {
            content.opacity(missing > 0 ? 0.15 : 1).overlay {
                if missing > 0 { HStack(spacing: 3) { Image(systemName: "lock.fill"); Image(systemName: "medal.fill"); Text(verbatim: "\(missing)") }.font(.caption.bold()).foregroundStyle(Look.gold).fixedSize().shadow(color: .black, radius: 3) }
            }
        }
        .disabled(missing > 0)
        .accessibilityLabel(missing == 0 ? name : "\(name): \(missing == 1 ? t("one more medal") : t("{n} more medals", ["n": missing]))")
    }
}

struct EmblemPicture: View {
    let emblem: OwnData.Emblem
    var body: some View {
        Canvas { g, size in
            let k = min(size.width, size.height) / 100
            g.translateBy(x: (size.width - 100 * k) / 2, y: (size.height - 100 * k) / 2); g.scaleBy(x: k, y: k)
            g.fill(Path(ellipseIn: CGRect(x: 0, y: 0, width: 100, height: 100)), with: .color(Color(css: emblem.disc)))
            g.translateBy(x: 13, y: 13); g.scaleBy(x: 0.74, y: 0.74)
            for l in emblem.layers { g.fill(Path(OwnData.path(l.path)), with: .color(Color(css: l.colour)), style: FillStyle(eoFill: false)) }
        }
        .accessibilityHidden(true)
    }
}
