// Buttons, rows and panels used by several screens. Everything can be reached with a controller.
import Core
import SwiftUI

/// A choice, or a plain button. At least 44 points high.
struct ChoiceButton<Label: View>: View {
    let id: String
    var on = false, isChoice = true, radius: CGFloat = 12, padding: CGFloat = 10
    let action: () -> Void
    @ViewBuilder let label: Label
    var body: some View {
        Button(action: action) {
            label.padding(.horizontal, padding).frame(minWidth: 44, minHeight: 44).contentShape(RoundedRectangle(cornerRadius: radius))
                .background(on ? AnyShapeStyle(Look.gold.opacity(0.22)) : AnyShapeStyle(.white.opacity(0.1)), in: RoundedRectangle(cornerRadius: radius))
                .overlay(RoundedRectangle(cornerRadius: radius).strokeBorder(on ? Look.gold : .white.opacity(0.18), lineWidth: on ? 2 : 1))
        }
        .buttonStyle(Pressing())
        .accessibilityAddTraits(isChoice && on ? .isSelected : [])
        .padTarget(id, radius: radius, press: action)
    }
}
struct Pressing: ButtonStyle {
    @Environment(\.accessibilityReduceMotion) private var still
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration c: Configuration) -> some View {
        c.label.opacity(enabled ? (c.isPressed ? 0.75 : 1) : 0.4).scaleEffect(c.isPressed && !still ? 0.97 : 1).animation(.easeOut(duration: 0.12), value: c.isPressed)
    }
}
/// The red button that goes on.
struct GoButton: View {
    let id: String, title: String
    var symbol: String?
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            HStack(spacing: 8) {
                Text(title)
                if let symbol { Image(systemName: symbol) }
            }
            .font(.headline).lineLimit(1).minimumScaleFactor(0.7).padding(.horizontal, 22).frame(minHeight: 46).foregroundStyle(.white)
            .background(Look.go, in: Capsule()).overlay(Capsule().strokeBorder(.white.opacity(0.25))).contentShape(Capsule())
        }
        .buttonStyle(Pressing())
        .padTarget(id, radius: 23, press: action)
    }
}
struct PlainButton: View {
    let id: String, title: String
    var symbol: String?
    var wide = false
    let action: () -> Void
    var body: some View {
        ChoiceButton(id: id, isChoice: false, radius: 22, padding: 16, action: action) {
            HStack(spacing: 8) {
                if let symbol { Image(systemName: symbol) }
                Text(title).lineLimit(2).minimumScaleFactor(0.75)
            }
            .font(.subheadline.weight(.semibold)).frame(maxWidth: wide ? .infinity : nil)
        }
    }
}
/// One of a few, side by side; they share the width, and go under each other if they don't fit.
struct Choices<T: Hashable>: View {
    let id: String, all: [(T, String, String?)], chosen: T, pick: (T) -> Void
    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 8) { items(1) }
            VStack(spacing: 8) { items(2) }
        }
    }
    private func items(_ lines: Int) -> some View {
        ForEach(Array(all.enumerated()), id: \.offset) { _, item in
            ChoiceButton(id: "\(id).\(item.0)", on: item.0 == chosen, action: { pick(item.0) }) {
                HStack(spacing: 6) {
                    if let s = item.2 { Image(systemName: s).imageScale(.small) }
                    Text(item.1).lineLimit(lines).fixedSize(horizontal: lines == 1, vertical: false)
                }
                .font(.subheadline.weight(.medium)).frame(maxWidth: .infinity)
            }
        }
    }
}
struct Heading: View {
    let text: String
    init(_ text: String) { self.text = text }
    var body: some View { Text(text).font(.subheadline.weight(.semibold)).foregroundStyle(Look.gold).padding(.top, 8).accessibilityAddTraits(.isHeader) }
}

struct SwitchRow: View {
    let title: String
    var note: String?
    @Binding var on: Bool
    var body: some View {
        Toggle(isOn: $on) {
            VStack(alignment: .leading, spacing: 2) {
                Text(title)
                if let note { Text(note).font(.caption).foregroundStyle(.secondary) }
            }
        }
        .tint(Color(hex: 0x3f8f4f)).frame(minHeight: 44)
        .padTarget("switch.\(title)") { on.toggle() }
    }
}
struct SliderRow: View {
    let title: String
    @Binding var value: Float
    var range: ClosedRange<Float> = 0...1, step: Float = 0.05
    var text: String?
    var body: some View {
        ViewThatFits(in: .horizontal) {
            HStack(spacing: 14) { Text(title).lineLimit(1).fixedSize(); Spacer(minLength: 0); slider.frame(minWidth: 130, idealWidth: 170, maxWidth: 220) }
            VStack(alignment: .leading, spacing: 0) { Text(title); slider }
        }
        .frame(minHeight: 44)
        .padTarget("slider.\(title)", adjust: { value = min(range.upperBound, max(range.lowerBound, value + Float($0) * step)) }) {}
    }
    private var slider: some View {
        HStack(spacing: 10) {
            // Rounded here: with a step of its own the slider draws a row of dots.
            Slider(value: Binding(get: { value }, set: { value = ($0 / step).rounded() * step }), in: range) { Text(title) }.tint(Look.gold).accessibilityValue(text ?? "\(Int((value * 100).rounded())) %")
            if let text { Text(text).font(.subheadline.monospacedDigit()).foregroundStyle(.secondary).fixedSize() }
        }
    }
}

/// A screen on top of another: a title, a cross and what scrolls.
struct Sheet<Content: View>: View {
    let title: String, close: () -> Void
    @ViewBuilder let content: Content
    @Environment(\.padMenu) private var menu
    @Environment(\.padLayer) private var layer
    var body: some View {
        VStack(spacing: 0) {
            HStack {
                Text(title).font(.title3.bold()).accessibilityAddTraits(.isHeader)
                Spacer()
                ChoiceButton(id: "close.\(layer)", isChoice: false, radius: 22, padding: 0, action: close) { Image(systemName: "xmark").font(.headline) }.accessibilityLabel(ui("Close"))
            }
            .padding(.horizontal, 20).padding(.vertical, 8)
            Divider()
            ScrollViewReader { proxy in
                ScrollView { content.padding(.horizontal, 20).padding(.bottom, 20).frame(maxWidth: .infinity, alignment: .leading) }.padScroll(menu, proxy)
            }
        }
        .frame(maxWidth: 820)
        .background(Look.panel, in: RoundedRectangle(cornerRadius: 20)).overlay(RoundedRectangle(cornerRadius: 20).strokeBorder(.white.opacity(0.15)))
        .clipShape(RoundedRectangle(cornerRadius: 20))
        .padding(.vertical, 8).padding(.horizontal, 12)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.black.opacity(0.55).ignoresSafeArea())
        .accessibilityAddTraits(.isModal)
        .accessibilityAction(.escape, close)
    }
}
