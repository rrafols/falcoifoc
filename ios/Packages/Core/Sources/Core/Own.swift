// The player's own paint: colours, a pattern, an emblem and a number (combat/src/planes/own.ts). Data: Resources/own.json.
import CoreGraphics
import Foundation

public struct OwnPaint: Codable, Sendable, Equatable {
    /// "#rrggbb"; `second` is the colour of the pattern.
    public var top: String, second: String, bottom: String, bands: String
    /// plain, blotches, splinter or tiger.
    public var pattern: String
    /// One of the emblems, or "".
    public var emblem: String
    /// 1 to 99; 0 = none. Only on the player's own aircraft.
    public var number: Int

    /// Whatever is wrong is replaced: it may come from an old or damaged save.
    public var tidy: OwnPaint {
        let d = GameData.own, first = d.first
        func colour(_ c: String, _ or: String) -> String { d.palette.contains(c) ? c : or }
        return OwnPaint(top: colour(top, first.top), second: colour(second, first.second), bottom: colour(bottom, first.bottom), bands: colour(bands, first.bands),
                        pattern: d.patterns.contains(pattern) ? pattern : first.pattern, emblem: emblem.isEmpty || d.emblems.contains { $0.id == emblem } ? emblem : first.emblem, number: min(99, max(0, number)))
    }
    /// What `Paint.own` stands for now. Set when it changes; the models with it have to be made again (`SceneRenderer.repaint`).
    public static var current: OwnPaint {
        get { lock.withLock { now } }
        set { lock.withLock { now = newValue } }
    }
    private static let lock = NSLock()
    nonisolated(unsafe) private static var now = GameData.own.first
}

public struct OwnData: Codable, Sendable {
    public struct Emblem: Codable, Sendable, Identifiable {
        public struct Layer: Codable, Sendable { public var colour: String, path: String }
        public var id: String
        /// How many medals open it.
        public var medals: Int
        /// Colour of the disc behind it; the layers are in a square of 100 with Y down, the front to the right.
        public var disc: String, layers: [Layer]
    }
    public var palette: [String], patterns: [String], first: OwnPaint, emblems: [Emblem]
    /// Outlines of the figures 0 to 9, to be stroked.
    public var digits: [String]
    public var patternMedals: [String: Int]
}

/// How a mission of the campaign ended for the squadron.
public struct CampaignReport: Sendable, Equatable {
    public struct Line: Sendable, Equatable {
        public var name: String, kills: Int, fate: PilotState
        /// The rank just reached, or 0.
        public var risen: Int
        public init(name: String, kills: Int, fate: PilotState, risen: Int) { self.name = name; self.kills = kills; self.fate = fate; self.risen = risen }
    }
    public var won: Bool, reward: Reward?, pilots: [Line]
    public init(won: Bool, reward: Reward?, pilots: [Line]) { self.won = won; self.reward = reward; self.pilots = pilots }
}
/// `hurt`: misses the next mission.
public enum PilotState: String, Codable, Sendable { case ok, hurt, lost }

extension OwnData {
    /// An outline of an emblem or a figure: M, L, Q, C and Z, always absolute.
    public static func path(_ text: String) -> CGPath {
        let p = CGMutablePath()
        var command: Character = "M", n: [CGFloat] = []
        for word in text.split(separator: " ") {
            if let c = word.first, c.isLetter {
                command = c; n = []
                if c == "Z" { p.closeSubpath() }
                continue
            }
            n.append(CGFloat(Double(word) ?? 0))
            func at(_ i: Int) -> CGPoint { CGPoint(x: n[i], y: n[i + 1]) }
            switch (command, n.count) {
            case ("M", 2): p.move(to: at(0)); n = []; command = "L"
            case ("L", 2): p.addLine(to: at(0)); n = []
            case ("Q", 4): p.addQuadCurve(to: at(2), control: at(0)); n = []
            case ("C", 6): p.addCurve(to: at(4), control1: at(0), control2: at(2)); n = []
            default: break
            }
        }
        return p
    }
    public static func rgb(_ hex: String) -> Int { Int(hex.dropFirst(), radix: 16) ?? 0x808080 }
}
