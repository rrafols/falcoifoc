// The same scenes as the web game, rendered by Chrome with the web game's own code (OfflineAudioContext).
@testable import Audio
import Core
import Foundation
import simd
import Testing

@MainActor func scene(_ name: String) -> Recording {
    let music = name.hasPrefix("music")
    let rig = Rig(music: music ? 0.5 : 0)
    var i = 0
    if !name.hasPrefix("engine") { rig.frame.camera.position = .zero }
    func fly(_ throttle: Float, _ speed: Float) {
        rig.frame.planes = [Rig.plane(speed: speed, throttle: throttle)]
        rig.play(4) { _, _ in rig.sound.synth.link.set(.rainGain, 0) }
    }
    func at(_ kind: SoundKind, _ d: Float, every: Int, times: Int, _ seconds: Float) {
        rig.play(seconds) { f, _ in
            if i % every == 0 && i < every * times { f.sounds = [SoundEvent(kind, at: Vec3(0, 0, -d))] }
            i += 1
        }
    }
    switch name {
    case "engine15": fly(0.15, 40)
    case "engine50": fly(0.5, 90)
    case "engine100": fly(1, 140)
    case "guns":
        var me = Rig.plane(.fw190, speed: 0); me.damage = 0
        rig.frame.planes = [me]
        rig.play(3) { f, _ in f.sounds = [SoundEvent(.gun, at: me.position)]; }
    case "boom100": at(.boom, 100, every: 60, times: 3, 4)
    case "boom800": at(.boom, 800, every: 60, times: 3, 6)
    case "flak300": at(.flak, 300, every: 30, times: 99, 4)
    case "bomb200": at(.bomb, 200, every: 60, times: 1, 4)
    case "storm": rig.frame.conditions.weather = .storm; rig.play(5)
    case "chime": rig.play(2) { f, _ in if i == 10 { f.sounds = [SoundEvent(.upgrade, at: .zero)] }; i += 1 }
    default:
        let level = Float(String(name.last!))!
        for _ in 0..<1200 { rig.sound.synth.link.set(.level, level); rig.render(800) }
    }
    return rig.out
}

@Test(.enabled(if: ProcessInfo.processInfo.environment["AUDIO_WEB"] != nil)) @MainActor func besideTheWebGame() throws {
    let folder = ProcessInfo.processInfo.environment["AUDIO_WEB"]!
    func row(_ v: [Float]) -> String { v.map { String(format: "%6.1f", $0) }.joined() }
    for name in ["engine15", "engine50", "engine100", "guns", "boom100", "boom800", "flak300", "bomb200", "storm", "chime", "music0", "music1", "music2", "music3"] {
        let d = try Data(contentsOf: URL(fileURLWithPath: "\(folder)/web-\(name).f32"))
        let x = d.withUnsafeBytes { Array($0.bindMemory(to: Float.self)) }
        var web = Recording()
        web.l = stride(from: 0, to: x.count, by: 2).map { x[$0] }; web.r = stride(from: 1, to: x.count, by: 2).map { x[$0] }
        let mine = scene(name), from: Float = name.hasPrefix("engine") || name == "storm" ? 2 : 0
        web.save("web-\(name)"); mine.save("ios-\(name)")
        print(String(format: "%@ peak %.2f %.2f  rms %.1f %.1f dB", name, web.peak, mine.peak, db(web.rms(from)), db(mine.rms(from))))
        print("  web ", row(web.octaves(from))); print("  ios ", row(mine.octaves(from)))
    }
}
