import Core
import Foundation
import Testing
@testable import Render

/// Not a check: prints how long the GPU takes over each pass at the size of an iPhone 17, with an iPhone's clouds.
///   TIMING=1 swift test --filter passTimes
@MainActor @Test(.enabled(if: ProcessInfo.processInfo.environment["TIMING"] != nil)) func passTimes() async throws {
    let b = try Bench()
    b.renderer.cloudStyle = .light
    b.renderer.measures = true
    await b.renderer.prepare([(.bf109, .red)])
    try b.resize(2622, 1206)
    for (w, t) in [(WeatherID.sunny, TimeOfDay.day), (.cloudy, .day), (.storm, .day), (.sunny, .night)] {
        for q in [Float(1), 0.75] {
            b.renderer.quality = q
            b.renderer.measures = true
            for i in 0..<90 {
                var f = scene(i)
                f.conditions = Conditions(weather: w, time: t)
                try b.show(f)
            }
            if let folder = ProcessInfo.processInfo.environment["PICTURES"] {
                var f = scene(90)
                f.conditions = Conditions(weather: w, time: t)
                try Data(b.draw(f)).write(to: URL(fileURLWithPath: "\(folder)/\(w)-\(t)-\(q).bgra"))
            }
            print("PASS \(w) \(t) quality \(q):", b.renderer.passTimes.sorted { $0.value > $1.value }.map { String(format: "%@ %.2f", $0.key, $0.value) }.joined(separator: ", "))
        }
    }
}
