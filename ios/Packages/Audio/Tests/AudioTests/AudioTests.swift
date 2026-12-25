@testable import Audio
import AVFoundation
import Core
import Foundation
import simd
import Synchronization
import Testing

/// A whole game in a minute: menu, take-off, fight, storm, overheated guns, stall, pause, boss, victory, menu.
@MainActor func game() -> (Recording, marks: [(String, Float)]) {
    let rig = Rig(music: 0.5)
    var marks: [(String, Float)] = [], dice = Random(99)
    func mark(_ s: String) { marks.append((s, rig.out.seconds)) }
    func enemies(_ n: Int, _ f: inout Frame, _ t: Float) {
        f.planes.removeLast(f.planes.count - 1)
        for i in 0..<n {
            // Each on its own circle, 40 to 1500 m away.
            let a = t * (0.2 + 0.3 * Float(i % 7) / 7) + Float(i), r = 40 + Float(i * 53 % 1460), v: Float = 130
            var p = Rig.plane(PlaneID.allCases[i % PlaneID.allCases.count])
            p.id = 100 + i; p.isPlayer = false; p.side = i % 2 == 0 ? .nat : .rep
            p.position = f.planes[0].position + Vec3(cosf(a) * r, sinf(a) * r, Float(i % 5) * 20)
            p.velocity = f.planes[0].velocity + Vec3(-sinf(a), cosf(a), 0) * v
            f.planes.append(p)
        }
        f.hud.enemies = n / 2
    }
    mark("menu"); rig.menu(6)
    rig.frame.planes = [Rig.plane(speed: 90)]
    rig.frame.camera = CameraState(position: Vec3(-15, 0, 803), orientation: Quat(angle: -.pi / 2, axis: Vec3(0, 0, 1)) * Quat(angle: .pi / 2, axis: Vec3(1, 0, 0)))
    rig.frame.hud.lives = 3; rig.frame.hud.wave = 1; rig.frame.hud.waves = 3
    mark("alone"); rig.play(4) { f, t in f.planes[0].velocity.x = 90 + 10 * t }
    mark("fight"); rig.play(14) { f, t in
        enemies(59, &f, t)
        f.planes[0].boosting = t > 3 && t < 5
        if fmodf(t, 3) < 1.5 { f.sounds.append(SoundEvent(.gun, at: f.planes[0].position)); if dice.next() < 0.2 { f.sounds.append(SoundEvent(.hit, at: .zero)) } }
        if dice.next() < 0.05 { f.sounds.append(SoundEvent(.boom, at: f.planes[1 + Int(dice.next() * 58)].position)) }
        if dice.next() < 0.1 { f.sounds.append(SoundEvent(.flak, at: f.planes[1 + Int(dice.next() * 58)].position)) }
        if dice.next() < 0.02 { f.sounds.append(SoundEvent(.struck, at: .zero)) }
        if dice.next() < 0.01 { f.sounds.append(SoundEvent(.missile, at: f.planes[0].position)) }
        f.hud.jammed = t > 9 && t < 11
        f.hud.stalling = t > 11.5 && t < 13
    }
    mark("pause"); rig.sound.pause(); for _ in 0..<180 { rig.render(800) }; rig.sound.resume()
    rig.frame.conditions.weather = .storm
    mark("storm"); rig.play(10) { f, t in
        enemies(20, &f, t)
        f.conditions.flash = t > 2 && t < 2.3 ? 1 : 0; f.conditions.strike = Vec3(600, 0, 100)
        if abs(t - 4) < 0.01 { f.sounds.append(SoundEvent(.splash, at: Vec3(150, 40, 700))) }
        if abs(t - 6) < 0.01 { f.sounds.append(SoundEvent(.bomb, at: Vec3(150, 40, 700))) }
        if abs(t - 7) < 0.01 { f.sounds.append(SoundEvent(.bounce, at: Vec3(0, 0, 800))) }
    }
    rig.frame.conditions = Conditions(); rig.frame.hud.boss = .init(name: "Zeppelin", value: 1); rig.frame.hud.wave = 3
    mark("boss"); rig.play(8) { f, t in enemies(6, &f, t) }
    rig.frame.hud.boss = nil
    mark("victory"); rig.play(5) { f, t in enemies(0, &f, t); if t == 0 { f.sounds.append(SoundEvent(.victory, at: .zero)) } }
    mark("menu again"); rig.menu(6)
    return (rig.out, marks)
}

@Test @MainActor func wholeGame() {
    let (out, marks) = game()
    out.save("game")
    #expect(out.peak <= Limiter.ceiling + 1e-4)
    for (i, m) in marks.enumerated() {
        let end = i + 1 < marks.count ? marks[i + 1].1 : out.seconds, c = out.click(m.1, end)
        print(String(format: "%-11@ rms %6.1f dB  worst step %.3f, %4.1f times the usual, at %.2f s", m.0 as NSString, db(out.rms(m.1 + 0.2, end)), c.jump, c.ratio, c.at))
        #expect(out.rms(m.1 + 0.2, end) > 0.01)
    }
    #expect(out.l.allSatisfy(\.isFinite) && out.r.allSatisfy(\.isFinite))
}

@Test @MainActor func nothingWithoutVolume() {
    let rig = Rig(music: 0, effects: 0)
    rig.frame.planes = [Rig.plane()]
    rig.play(1) { f, _ in f.sounds = [SoundEvent(.boom, at: f.planes[0].position)] }
    #expect(rig.out.peak == 0)
}

/// Neither starting, pausing nor moving the volume may click: only soft sounds here, so any step would show.
@Test @MainActor func noClicks() {
    let rig = Rig(music: 0.5)
    rig.frame.planes = [Rig.plane(.me262)]
    rig.play(2)
    rig.sound.pause(); for _ in 0..<30 { rig.render(800) }
    rig.sound.resume(); rig.play(1)
    for i in 0..<20 { rig.sound.effectsVolume = i % 2 == 0 ? 0 : 1; rig.sound.musicVolume = i % 2 == 0 ? 1 : 0; rig.play(0.1) }
    rig.sound.synth.link.set(.gate, 0); rig.play(0.3)
    let quiet = rig.out.seconds
    rig.play(0.2)
    // After an interruption: from zero.
    rig.sound.synth.link.set(.restarts, 1); rig.sound.synth.link.set(.gate, 1); rig.play(1)
    rig.sound.update(nil); rig.menu(1)
    rig.out.save("no-clicks")
    let c = rig.out.click()
    print("no clicks: step", c.jump, "times the usual", c.ratio, "at", c.at)
    #expect(c.ratio < 12)
    #expect(rig.out.rms(quiet, quiet + 0.2) < 1e-4)
}

@Test @MainActor func engineFollowsSpeedAndType() {
    /// The strongest frequency near where it should be.
    func pitch(_ x: Recording, near f: Float) -> Float {
        var best: (Float, Float) = (0, 0), g = f * 0.8
        while g < f * 1.2 {
            var a: Float = 0, b: Float = 0
            for i in 96000..<192000 { let p = 2 * Float.pi * (g * Float(i) / rate).truncatingRemainder(dividingBy: 1); a += x.l[i] * cosf(p); b += x.l[i] * sinf(p) }
            if a * a + b * b > best.1 { best = (g, a * a + b * b) }
            g += 0.5
        }
        return best.0
    }
    for (plane, throttle, speed) in [(PlaneID.bf109, Float(0.15), Float(40)), (.bf109, 0.5, 90), (.bf109, 1, 140), (.b17, 1, 90), (.i15, 1, 80)] {
        let rig = Rig()
        rig.frame.planes = [Rig.plane(plane, speed: speed, throttle: throttle)]
        rig.play(4)
        let f = (42 + 48 * throttle + speed * 0.12) * EngineSound(plane).pitch, heard = pitch(rig.out, near: f)
        print("engine", plane, throttle, speed, "should be", f, "Hz, is", heard)
        #expect(abs(heard - f) < f * 0.02)
    }
    for plane in [PlaneID.bf109, .he111, .b17, .me262, .me163, .zeppelin] {
        let rig = Rig()
        rig.frame.planes = [Rig.plane(plane)]
        rig.play(3); rig.frame.planes[0].boosting = true; rig.play(3)
        rig.out.save("engine-\(plane)")
        print(String(format: "%-9@ %5.1f dB, boost %5.1f dB ", plane.rawValue as NSString, db(rig.out.rms(1, 3)), db(rig.out.rms(4, 6))), rig.out.octaves(1, 3).map { String(format: "%4.0f", $0) }.joined())
        #expect(rig.out.rms(4, 6) > rig.out.rms(1, 3))
    }
    // All engines dead: only the wind.
    let rig = Rig()
    rig.frame.planes = [Rig.plane(.he111)]
    rig.play(2); rig.frame.planes[0].deadEngines = [0, 1]; rig.play(3)
    #expect(rig.out.octaves(3, 5)[2] < rig.out.octaves(0.5, 2)[2] - 15)
}

@Test @MainActor func distanceDelaysAndPans() {
    let rig = Rig()
    // The camera looks along -Z, with +X to its right.
    rig.frame.camera.position = .zero
    rig.play(4) { f, t in if t == 0 { f.sounds = [SoundEvent(.boom, at: Vec3(680, 0, 0))] } }
    let first = rig.out.r.firstIndex { abs($0) > 0.004 } ?? 0
    print("boom at 680 m heard after", Float(first) / rate, "s")
    #expect(abs(Float(first) / rate - 2) < 0.06)
    var l: Float = 0, r: Float = 0
    for i in 96000..<144000 { l += rig.out.l[i] * rig.out.l[i]; r += rig.out.r[i] * rig.out.r[i] }
    #expect(r > 5 * l)
}

@Test @MainActor func thunderOnceAndLater() {
    let rig = Rig()
    rig.frame.camera.position = .zero
    rig.play(8) { f, t in
        f.conditions.flash = t < 0.4 ? 1 - t * 2.6 : 0; f.conditions.strike = Vec3(0, 0, -1020)
        if t == 0 || abs(t - 3) < 0.01 { f.sounds = [SoundEvent(.thunder, at: Vec3(0, 0, -1020))] }
    }
    rig.out.save("thunder")
    let begun = rig.sound.synth.link.counts[0].load(ordering: .relaxed)
    print("thunder: bursts", begun, "before", db(rig.out.rms(0.5, 2.8)), "after", db(rig.out.rms(3, 5)))
    #expect(begun == 4)
    #expect(rig.out.rms(3, 5) > 8 * rig.out.rms(0.5, 2.8))
}

@Test @MainActor func aPassingAircraft() {
    let rig = Rig()
    rig.frame.camera.position = .zero
    var p = Rig.plane(.fw190); p.isPlayer = false; p.id = 5
    rig.play(6) { f, t in
        p.velocity = Vec3(150, 0, 0); p.position = Vec3(-450 + 150 * t, 0, -40)
        f.planes = [p]
    }
    rig.out.save("passing")
    print("passing: loudness by second", (0..<6).map { db(rig.out.rms(Float($0), Float($0) + 1)) })
    #expect(rig.out.rms(2.7, 3.3) > 3 * rig.out.rms(0.3, 0.9))
    func side(_ x: [Float], _ a: Float, _ b: Float) -> Float { x[Int(a * rate)..<Int(b * rate)].reduce(0) { $0 + $1 * $1 } }
    #expect(side(rig.out.l, 1, 2.5) > side(rig.out.r, 1, 2.5) && side(rig.out.r, 3.5, 5) > side(rig.out.l, 3.5, 5))
}

/// Hundreds of explosions at once: the loud ones that come later are still heard, and nothing breaks.
@Test @MainActor func neverRunsOutOfVoices() {
    let rig = Rig(music: 0.5), link = rig.sound.synth.link
    rig.frame.planes = [Rig.plane()]
    var dice = Random(3)
    rig.play(4) { f, t in
        for k in SoundKind.allCases where k != .victory && k != .defeat {
            for _ in 0..<6 { f.sounds.append(SoundEvent(k, at: Vec3(dice.next(), dice.next(), dice.next()) * 900)) }
        }
    }
    let c = (0..<3).map { link.counts[$0].load(ordering: .relaxed) }
    print("voices: begun \(c[0]), cut short \(c[1]), not begun \(c[2]); peak \(rig.out.peak); click", rig.out.click())
    rig.out.save("too-many")
    #expect(rig.out.peak <= Limiter.ceiling + 1e-4)
    // Straight at the synth, past the limits of the game: 300 quiet ones in a frame, then a loud one.
    let raw = Rig()
    for _ in 0..<300 { raw.sound.synth.link.send(Event(kind: .low, frequency: 300, q: 1, length: 3, level: 0.02)) }
    raw.render(4800)
    raw.sound.synth.link.send(Event(kind: .band, frequency: 1500, q: 1, length: 0.4, level: 1.5))
    raw.render(4800)
    #expect(raw.out.octaves(0.1, 0.2)[6] > raw.out.octaves(0, 0.1).max()! - 1 || raw.out.rms(0.1, 0.2) > 2 * raw.out.rms(0.05, 0.1))
}

@Test @MainActor func gunsKeepTheirRhythm() {
    // Whether the simulation says it once per shot or in every frame.
    let perSecond = PlaneID.fw190.spec.guns[0].rate
    for everyFrame in [true, false] {
        let rig = Rig()
        rig.frame.planes = [Rig.plane(.fw190)]
        var due: Float = 0
        rig.play(4) { f, t in
            if everyFrame || t >= due { f.sounds = [SoundEvent(.gun, at: f.planes[0].position)]; due += 1 / perSecond }
        }
        let shots = rig.sound.synth.link.counts[0].load(ordering: .relaxed)
        print("guns: \(shots) shots in 4 s, should be \(perSecond * 4)")
        #expect(abs(Float(shots) - perSecond * 4) <= 2)
    }
}

@Test @MainActor func musicFollowsTheFight() {
    let rig = Rig(music: 0.5), link = rig.sound.synth.link
    func level() -> Float { link.get(.level) }
    rig.menu(0.1); #expect(level() == 0)
    rig.frame.planes = [Rig.plane()]; rig.frame.hud.lives = 3; rig.frame.hud.wave = 1; rig.frame.hud.waves = 2
    rig.play(0.1); #expect(level() == 1)
    var foe = Rig.plane(); foe.isPlayer = false; foe.side = .nat; foe.id = 2; foe.position.x = 9000
    rig.frame.planes.append(foe); rig.frame.hud.enemies = 1
    rig.play(0.1); #expect(level() == 1)
    rig.frame.planes[1].position.x = 1000; rig.play(0.1); #expect(level() == 2)
    rig.frame.hud.lives = 1; rig.play(0.1); #expect(level() == 3)
    rig.sound.pause(); #expect(level() == 0)
    rig.sound.resume(); rig.frame.hud.lives = 2; rig.play(0.1); #expect(level() == 2)
    rig.frame.hud.enemies = 0; rig.play(0.1); #expect(level() == 1)
    for (kind, name) in [(SoundKind.victory, "victory"), (.defeat, "defeat")] {
        let r = Rig(music: 0.5)
        r.frame.planes = [Rig.plane()]
        r.play(2); r.play(4) { f, t in if t == 0 { f.sounds = [SoundEvent(kind, at: .zero)] } }
        r.out.save(name)
    }
}

/// How loud each sound is by itself, against the engine's -23 dB at full power.
@Test @MainActor func loudnessOfEach() {
    func one(_ name: String, _ seconds: Float, _ change: (inout Frame, Float) -> Void) {
        let rig = Rig()
        rig.play(seconds, change)
        rig.out.save("one-\(name)")
        let c = rig.out.click()
        print(String(format: "%-12@ peak %5.1f dB, loudest 0.1 s %5.1f dB, step %.1f ", name as NSString, db(rig.out.peak), db((0..<Int(seconds * 10)).map { rig.out.rms(Float($0) / 10, Float($0) / 10 + 0.1) }.max()!), c.ratio), rig.out.octaves().map { String(format: "%4.0f", $0) }.joined())
        #expect(rig.out.peak > 0.02)
    }
    for k in SoundKind.allCases where k != .victory && k != .defeat {
        one("\(k)", 3) { f, t in if abs(t - 0.5) < 0.01 { f.sounds = [SoundEvent(k, at: Vec3(-15, 0, 740))] } }
    }
    one("radio", 1) { f, t in if t > 0.4 { f.hud.radio = ("Tibidabo", "Here they come!") } }
    // The next ones need the player, whose engine is made silent: all its engines are dead.
    func still(_ f: inout Frame) { var p = Rig.plane(speed: 1); p.deadEngines = [0]; f.planes = [p] }
    one("stall", 3) { f, t in still(&f); f.hud.stalling = t > 0.5 && t < 2 }
    one("overheated", 2) { f, t in still(&f); f.hud.jammed = t > 0.3 }
    one("siren", 4) { f, t in
        var p = Rig.plane(.ju87); p.isPlayer = false; p.id = 9; p.position = Vec3(200, 0, 1100 - 100 * t); p.velocity = Vec3(20, 0, -100 - 10 * t)
        f.planes = [p]
    }
}

// ---- The audio thread ----

nonisolated(unsafe) private var mallocs = 0
nonisolated(unsafe) private var watched: pthread_t?
/// Any malloc or free while the synth works would be a risk of dropouts.
@Test @MainActor func noMemoryOnTheAudioThread() {
    typealias Logger = @convention(c) (UInt32, UInt, UInt, UInt, UInt, UInt32) -> Void
    guard let p = dlsym(UnsafeMutableRawPointer(bitPattern: -2), "malloc_logger") else { Issue.record("no malloc_logger"); return }
    let hook = p.assumingMemoryBound(to: Logger?.self)
    let rig = Rig(music: 0.5)
    rig.frame.planes = [Rig.plane()]; rig.frame.hud.stalling = true; rig.frame.conditions.weather = .storm; rig.frame.hud.enemies = 3
    let l = UnsafeMutablePointer<Float>.allocate(capacity: 800), r = UnsafeMutablePointer<Float>.allocate(capacity: 800)
    let mixer = rig.sound.synth.mixer
    watched = pthread_self()
    var total = 0
    for i in 0..<600 {
        rig.frame.time += 1.0 / 60; rig.frame.dt = 1 / 60
        rig.frame.sounds = SoundKind.allCases.filter { i % 60 == 0 || ($0 != .victory && $0 != .defeat) }.map { SoundEvent($0, at: Vec3(100, 0, 800)) }
        rig.sound.update(rig.frame)
        mallocs = 0
        hook.pointee = { _, _, _, _, _, _ in if pthread_equal(pthread_self(), watched!) != 0 { mallocs += 1 } }
        _ = mixer.pointee.render(800, l, r)
        hook.pointee = nil
        total += mallocs
    }
    // Is the counter alive at all?
    mallocs = 0
    hook.pointee = { _, _, _, _, _, _ in if pthread_equal(pthread_self(), watched!) != 0 { mallocs += 1 } }
    var kept = [UnsafeMutableRawPointer?](repeating: nil, count: 1)
    kept[0] = malloc(Int.random(in: 5000...6000)); strcpy(kept[0]!, "x"); free(kept[0])
    hook.pointee = nil
    print("mallocs while rendering 10 s:", total, "; the counter works:", mallocs > 0)
    #expect(total == 0 && mallocs > 0)
}

/// Seconds of work of this thread: other programs don't count.
private func cpu() -> Double { Double(clock_gettime_nsec_np(CLOCK_THREAD_CPUTIME_ID)) * 1e-9 }

@Test @MainActor func timePerSecondOfSound() {
    func cost(_ name: String, _ rig: Rig, _ seconds: Int, _ change: (inout Frame, Int) -> Void) {
        let l = UnsafeMutablePointer<Float>.allocate(capacity: 512), r = UnsafeMutablePointer<Float>.allocate(capacity: 512)
        var spent: Double = 0, worst: Double = 0, game: Double = 0
        for i in 0..<seconds * 94 {
            rig.frame.dt = 512 / rate; rig.frame.time += Double(rig.frame.dt); rig.frame.sounds = []
            change(&rig.frame, i)
            let a = cpu()
            rig.sound.update(rig.frame)
            let b = cpu()
            _ = rig.sound.synth.mixer.pointee.render(512, l, r)
            let c = cpu()
            game += b - a; spent += c - b; if i > 20 { worst = max(worst, c - b) }
        }
        print(String(format: "%@: %.2f ms of CPU per second of sound, worst block %.3f ms of 10.7; main thread %.4f ms per frame", name, spent / Double(seconds) * 1000, worst * 1000, game / Double(seconds * 94) * 1000))
    }
    let calm = Rig(music: 0.5); calm.frame.planes = [Rig.plane()]
    cost("alone", calm, 10) { _, _ in }
    let busy = Rig(music: 0.5)
    busy.frame.planes = (0..<60).map { var p = Rig.plane(PlaneID.allCases[$0 % 28]); p.id = $0; p.isPlayer = $0 == 0; p.position.y = Float($0) * 30; p.side = $0 % 2 == 0 ? .rep : .nat; return p }
    busy.frame.conditions.weather = .storm; busy.frame.hud.enemies = 30; busy.frame.hud.stalling = true; busy.frame.hud.boss = .init(name: "x", value: 1)
    cost("60 aircraft, storm, boss, all kinds of sounds", busy, 10) { f, i in f.sounds = SoundKind.allCases.dropLast(2).map { SoundEvent($0, at: Vec3(Float(i % 300), 0, 800)) } }
}

/// The same path as on the device, down to AVAudioEngine's mixer, at the two usual speeds of a sound card.
@Test(arguments: [48000.0, 44100]) @MainActor func throughAVAudioEngine(_ hardware: Double) throws {
    let rig = Rig(music: 0.5)
    let engine = AVAudioEngine(), node = Output.source(rig.sound.synth)
    engine.attach(node)
    engine.connect(node, to: engine.mainMixerNode, format: Output.format)
    let format = AVAudioFormat(standardFormatWithSampleRate: hardware, channels: 2)!
    try engine.enableManualRenderingMode(.offline, format: format, maximumFrameCount: 1024)
    try engine.start()
    let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 1024)!
    rig.frame.planes = [Rig.plane()]
    var out = Recording(), k = 0
    while out.l.count < Int(hardware) * 5 {
        rig.frame.dt = 0.01; rig.frame.time += 0.01
        rig.frame.sounds = k == 100 ? [SoundEvent(.boom, at: Vec3(60, 0, 800))] : []
        k += 1
        rig.sound.update(rig.frame)
        // Blocks of odd sizes, as some devices ask for.
        #expect(try engine.renderOffline(AVAudioFrameCount([471, 512, 256, 1024, 160][k % 5]), to: buffer) == .success)
        for i in 0..<Int(buffer.frameLength) { out.l.append(buffer.floatChannelData![0][i]); out.r.append(buffer.floatChannelData![1][i]) }
    }
    print("AVAudioEngine at", hardware, "peak", out.peak, "loudness", db(out.rms(0.5)), "click", out.click())
    #expect(out.rms(0.5) > 0.02 && out.peak < 1)
}

/// The real sound card of this computer, but with both volumes at zero: opens, consumes events, stops, and starts again.
@Test(.enabled(if: ProcessInfo.processInfo.environment["AUDIO_LIVE"] != nil)) @MainActor func soundCard() async throws {
    let synth = Synth(seed: 5), output = Output(synth)
    synth.link.set(.effects, 1)
    func begun() -> Int { synth.link.counts[0].load(ordering: .relaxed) }
    var expected = 0
    for round in 0..<3 {
        output.start()
        try await Task.sleep(for: .seconds(0.7))
        for _ in 0..<3 { synth.link.send(Event(kind: .low, frequency: 300, q: 1, length: 0.2, level: 0.1)) }
        try await Task.sleep(for: .seconds(0.3))
        expected += 3
        print("sound card, round", round, "begun", begun())
        #expect(begun() == expected)
        output.stop()
        // A quick change of mind must not leave it silent.
        if round == 1 { output.start(); output.stop() }
        try await Task.sleep(for: .seconds(0.4))
        synth.link.send(Event(kind: .forget))
    }
}
