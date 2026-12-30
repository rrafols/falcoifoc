// Makes all the sound. `Mixer` lives on the audio thread: plain memory reserved beforehand, no locks, no objects.
import Foundation
import Synchronization

/// Another aircraft passing by.
private struct Passer {
    var frequency = Smooth(), gain = Smooth(), cutoff = Smooth(), left = Smooth(), right = Smooth(), hiss = Smooth()
    var a = Oscillator(), b = Oscillator(), filter = Filter()
}

struct Mixer {
    static let bursts = 40, sounding = 32, waiting = 256, notes = 48
    /// Two seconds of noise, read over and over.
    static let noiseSize = Int(rate) * 2

    let link: Link
    private var random: Random
    private let noise: UnsafeMutablePointer<Float>
    private let bursts: UnsafeMutablePointer<Burst>
    private let waiting: UnsafeMutablePointer<(at: Int, event: Event)>
    private var queued = 0
    private let notes: UnsafeMutablePointer<Note>
    private let passers: UnsafeMutablePointer<Passer>
    private var hall: Hall, compressor = Compressor(), limiter = Limiter()
    private let tune = Tune()
    /// Copied from Tune: a static would be behind a lock.
    private let sixteenth = Tune.step, sixteenthSeconds = Tune.seconds
    /// Work space of one chunk: finished sound, effects, music and what goes to the hall.
    private let l: UnsafeMutablePointer<Float>, r: UnsafeMutablePointer<Float>
    private let mono: UnsafeMutablePointer<Float>, dry: UnsafeMutablePointer<Float>, wet: UnsafeMutablePointer<Float>, echo: UnsafeMutablePointer<Float>
    /// Samples of the chunk already handed over.
    private var used = chunk

    // Time constants, as shares per chunk.
    private let t03 = Smooth.share(0.03), t10 = Smooth.share(0.1), t15 = Smooth.share(0.15), t20 = Smooth.share(0.2)
    private let t25 = Smooth.share(0.25), t50 = Smooth.share(0.5), t08 = Smooth.share(0.08)

    // The effects have a clock of their own, which stops in a pause: thunder on its way comes later.
    private var clock = 0
    private var gate = Smooth(), effects = Smooth(), effectsVolume = Smooth(), musicVolume = Smooth()
    private var restarts: Float = 0

    private var engine = (a: Oscillator(), b: Oscillator(), c: Oscillator())
    private var engine2 = (a: Oscillator(phase: 0.13), b: Oscillator(phase: 0.71), c: Oscillator(phase: 0.4))
    private var engine3 = (a: Oscillator(phase: 0.84), b: Oscillator(phase: 0.29), c: Oscillator(phase: 0.93))
    private var engineFrequency = Smooth(), engineCutoff = Smooth(), engineGain = Smooth(), second = Smooth(), third = Smooth()
    private var engineFilter = Filter()
    private var roarFilter = Filter(), roarCutoff = Smooth(), roarGain = Smooth(), roarAt = 31000
    private var whine = (Oscillator(phase: 0), Oscillator(phase: 0)), whineFrequency = Smooth(), whineGain = Smooth()
    private var windFilter = Filter(), windFrequency = Smooth(), windGain = Smooth(), windAt = 0
    private var rainFilter = Filter(), rainFrequency = Smooth(), rainGain = Smooth(), rainAt = 33600
    private var siren = (Oscillator(), Oscillator()), sirenFilter = Filter(), sirenFrequency = Smooth(), sirenGain = Smooth(), sirenPan = Smooth()
    private var horn = Oscillator(phase: 0), hornFilter = Filter(), buffet = Filter(), stall = Smooth(), wobble = Oscillator(phase: 0), stallAt = 61000

    // Music.
    private var level = 0, step = 0, next: Double = 0, playing = false, duck = Smooth(value: 1), duckFor = 0

    init(link: Link, seed: UInt64) {
        self.link = link
        random = Random(seed)
        func zeros(_ n: Int) -> UnsafeMutablePointer<Float> {
            let p = UnsafeMutablePointer<Float>.allocate(capacity: n)
            p.initialize(repeating: 0, count: n)
            return p
        }
        noise = zeros(Self.noiseSize)
        for i in 0..<Self.noiseSize { noise[i] = random.next() * 2 - 1 }
        bursts = .allocate(capacity: Self.bursts); bursts.initialize(repeating: Burst(), count: Self.bursts)
        waiting = .allocate(capacity: Self.waiting); waiting.initialize(repeating: (0, Event(kind: .forget)), count: Self.waiting)
        notes = .allocate(capacity: Self.notes); notes.initialize(repeating: Note(), count: Self.notes)
        passers = .allocate(capacity: Link.others); passers.initialize(repeating: Passer(), count: Link.others)
        for i in 0..<Link.others { passers[i].a.phase = random.next(); passers[i].b.phase = random.next() }
        hall = Hall(seed: seed &+ 77)
        l = zeros(chunk); r = zeros(chunk); mono = zeros(chunk); dry = zeros(chunk); wet = zeros(chunk); echo = zeros(chunk)
        hornFilter.tune(1100, q: 1.5)
        engineFrequency.value = 42; engineCutoff.value = 220; windFrequency.value = 300; rainFrequency.value = 500
        sirenFrequency.value = 440; roarCutoff.value = 500; whineFrequency.value = 800
        sirenFilter.tune(900, q: 1)
    }
    func free() {
        noise.deallocate(); bursts.deallocate(); waiting.deallocate(); notes.deallocate(); passers.deallocate()
        hall.free(); compressor.free(); limiter.free(); tune.free()
        for p in [l, r, mono, dry, wet, echo] { p.deallocate() }
    }

    /// The audio thread asks for sound. False = it is all zeros.
    mutating func render(_ count: Int, _ outL: UnsafeMutablePointer<Float>, _ outR: UnsafeMutablePointer<Float>) -> Bool {
        var done = 0, sound = false
        while done < count {
            if used == chunk {
                make()
                used = 0
            }
            let n = min(chunk - used, count - done)
            for i in 0..<n {
                outL[done + i] = l[used + i]; outR[done + i] = r[used + i]
                if l[used + i] != 0 || r[used + i] != 0 { sound = true }
            }
            used += n; done += n
        }
        return sound
    }

    private mutating func make() {
        // After an interruption the sound comes back from silence, not at once.
        let starts = link.get(.restarts)
        if starts != restarts { restarts = starts; gate.value = 0 }
        while let e = link.receive() { accept(e) }
        for i in 0..<chunk { l[i] = 0; r[i] = 0 }

        let (open, opening) = effects.ramp(link.get(.effects), t03)
        let (volume, turning) = effectsVolume.ramp(link.get(.effectsVolume), t03)
        // Faded out: the clock of the effects stands still.
        if open > 0.0005 || link.get(.effects) > 0 {
            begin()
            for i in 0..<Self.bursts where bursts[i].state != .free { bursts[i].run(l, r, noise, Self.noiseSize) }
            lasting()
            clock += chunk
            for i in 0..<chunk {
                let g = (open + opening * Float(i)) * (volume + turning * Float(i))
                l[i] *= g; r[i] *= g
            }
        }
        music()
        compressor.run(l, r)
        let (g, dg) = gate.ramp(link.get(.gate), t03)
        for i in 0..<chunk { l[i] *= g + dg * Float(i); r[i] *= g + dg * Float(i) }
        if !limiter.run(l, r) { heal() }
    }

    /// Something went wrong in a filter. Never seen, but otherwise the sound would be gone until the end of the game.
    private mutating func heal() {
        for i in 0..<Self.bursts { bursts[i].state = .free }
        for i in 0..<Self.notes { notes[i].on = false }
        for i in 0..<Link.others { passers[i] = Passer() }
        engineFilter = Filter(); roarFilter = Filter(); windFilter = Filter(); rainFilter = Filter(); buffet = Filter()
        sirenFilter = Filter(); sirenFilter.tune(900, q: 1); hornFilter = Filter(); hornFilter.tune(1100, q: 1.5)
        compressor.reset()
    }

    // ---- Explosions, shots... ----

    private mutating func accept(_ e: Event) {
        switch e.kind {
        case .forget: queued = 0
        case .cleared, .won, .lost: fanfare(Int(e.kind.rawValue - Event.Kind.cleared.rawValue))
        default:
            guard queued < Self.waiting else { count(2); return }
            waiting[queued] = (clock + Int(e.delay * rate), e)
            queued += 1
        }
    }
    @inline(__always) private func count(_ what: Int) { link.counts[what].wrappingAdd(1, ordering: .relaxed) }

    /// Starts those whose time has come.
    private mutating func begin() {
        var i = 0
        while i < queued {
            if waiting[i].at >= clock + chunk { i += 1; continue }
            let (at, e) = waiting[i]
            if start(e, wait: Int32(max(0, at - clock))) {
                queued -= 1
                waiting[i] = waiting[queued]
            } else { i += 1 }
        }
    }
    /// False = try again in the next chunk, when a place is free.
    private mutating func start(_ e: Event, wait: Int32) -> Bool {
        var free = -1, sounding = 0, quietest = -1, least = Float.infinity
        for i in 0..<Self.bursts {
            switch bursts[i].state {
            case .free: free = i
            case .sounding:
                sounding += 1
                if bursts[i].level < least { least = bursts[i].level; quietest = i }
            case .leaving: break
            }
        }
        if sounding >= Self.sounding {
            guard e.level > least else { count(2); return true } // nobody would hear it
            guard free >= 0 else { return false }
            bursts[quietest].state = .leaving
            count(1)
        }
        guard free >= 0 else { return false }
        bursts[free].start(e, noise: Int(random.next() * 1.5 * rate), wait: wait)
        count(0)
        return true
    }

    // ---- Sounds that go on: engines, wind, rain ----

    private mutating func lasting() {
        engineFrequency.follow(link.get(.engineFrequency), t10)
        engineCutoff.follow(link.get(.engineCutoff), t10)
        roarCutoff.follow(link.get(.roarCutoff), t10)
        whineFrequency.follow(link.get(.whineFrequency), t25) // turbines are slow to turn
        windFrequency.follow(link.get(.windFrequency), t20)
        rainFrequency.follow(link.get(.rainFrequency), t50)
        sirenFrequency.follow(link.get(.sirenFrequency), t20)
        sirenPan.follow(link.get(.sirenPan), t10)
        let (e0, de) = engineGain.ramp(link.get(.engineGain), t15), (r0, dr) = roarGain.ramp(link.get(.roarGain), t15)
        let (h0, dh) = whineGain.ramp(link.get(.whineGain), t15), (w0, dw) = windGain.ramp(link.get(.windGain), t20)
        let (f0, df) = rainGain.ramp(link.get(.rainGain), t50), (s0, ds) = sirenGain.ramp(link.get(.sirenGain), t25)
        let (b0, db) = stall.ramp(link.get(.stallGain), t08)
        second.follow(link.get(.engineSecond), t15); third.follow(link.get(.engineThird), t15)
        for i in 0..<chunk { mono[i] = 0 }

        if e0 + engineGain.value > 0 {
            engineFilter.tune(engineCutoff.value, q: Filter.fromDecibels(1))
            let f = engineFrequency.value / rate, two = second.value, three = third.value
            // Several engines never turn at quite the same speed: they beat against each other.
            let share = 1 / sqrtf(1 + two * two + three * three)
            for i in 0..<chunk {
                var x = 0.5 * engine.a.saw(f) + 0.6 * engine.b.saw(f * 0.5) + 0.12 * engine.c.square(f * 1.51)
                if two > 0.001 { let g = f * 1.013; x += two * (0.5 * engine2.a.saw(g) + 0.6 * engine2.b.saw(g * 0.5) + 0.12 * engine2.c.square(g * 1.51)) }
                if three > 0.001 { let g = f * 0.989; x += three * (0.5 * engine3.a.saw(g) + 0.6 * engine3.b.saw(g * 0.5) + 0.12 * engine3.c.square(g * 1.51)) }
                mono[i] += engineFilter.low(x * share) * (e0 + de * Float(i))
            }
        }
        if r0 + roarGain.value > 0 {
            roarFilter.tune(roarCutoff.value, q: 0.7)
            for i in 0..<chunk { mono[i] += roarFilter.low(hiss(&roarAt)) * (r0 + dr * Float(i)) }
        }
        if h0 + whineGain.value > 0 {
            let f = whineFrequency.value / rate
            for i in 0..<chunk { mono[i] += (whine.0.sine(f) + 0.6 * whine.1.sine(f * 1.34)) * (h0 + dh * Float(i)) }
        }
        if w0 + windGain.value > 0 {
            windFilter.tune(windFrequency.value, q: 0.5)
            for i in 0..<chunk { mono[i] += windFilter.band(hiss(&windAt)) * (w0 + dw * Float(i)) }
        }
        if f0 + rainGain.value > 0 {
            rainFilter.tune(rainFrequency.value, q: Filter.fromDecibels(1))
            for i in 0..<chunk { mono[i] += rainFilter.high(hiss(&rainAt)) * (f0 + df * Float(i)) }
        }
        if b0 + stall.value > 0 {
            // The wings shake, and the horn in the cockpit sounds.
            buffet.tune(110, q: 1.4)
            for i in 0..<chunk {
                let shake = 0.6 + 0.4 * wobble.sine(11 / rate)
                mono[i] += (hornFilter.band(horn.square(415 / rate)) * 0.1 + buffet.low(hiss(&stallAt)) * shake * 3) * (b0 + db * Float(i))
            }
        }
        for i in 0..<chunk { l[i] += mono[i]; r[i] += mono[i] }

        if s0 + sirenGain.value > 0 {
            let f = sirenFrequency.value / rate, x = (sirenPan.value + 1) * .pi / 4
            // As loud in the middle as without panning.
            let a = cosf(x) * 1.41421, b = sinf(x) * 1.41421
            for i in 0..<chunk {
                let y = sirenFilter.band(siren.0.saw(f) + siren.1.saw(f * 1.012)) * (s0 + ds * Float(i))
                l[i] += y * a; r[i] += y * b
            }
        }
        for n in 0..<Link.others { pass(n) }
    }
    @inline(__always) private func hiss(_ at: inout Int) -> Float {
        let x = noise[at]
        at += 1; if at == Self.noiseSize { at = 0 }
        return x
    }

    private mutating func pass(_ n: Int) {
        let at = n * 5, to = link.get(.other, at + 1), f = link.get(.other, at)
        guard to > 0 || passers[n].gain.value > 0 else { return }
        if passers[n].gain.value < 1e-5 {
            // A new one: starts at its own pitch and place.
            passers[n].frequency.value = f
            passers[n].cutoff.value = link.get(.other, at + 2)
            passers[n].left.value = 0; passers[n].right.value = 0
        }
        passers[n].frequency.follow(f, t03)
        passers[n].cutoff.follow(link.get(.other, at + 2), t03)
        passers[n].hiss.follow(link.get(.other, at + 4), t10)
        passers[n].gain.follow(to, t08)
        if passers[n].gain.value < 1e-6 { passers[n].gain.value = 0 }
        let x = (min(max(link.get(.other, at + 3), -1), 1) + 1) * .pi / 4, g = passers[n].gain.value
        let (a, da) = passers[n].left.ramp(g * cosf(x), t03), (b, db) = passers[n].right.ramp(g * sinf(x), t03)
        passers[n].filter.tune(passers[n].cutoff.value, q: 1)
        let step = passers[n].frequency.value / rate, rush = passers[n].hiss.value
        for i in 0..<chunk {
            let y = passers[n].filter.low((1 - rush) * (0.6 * passers[n].a.saw(step) + 0.6 * passers[n].b.saw(step * 0.5)) + rush * 1.6 * hiss(&roarAt))
            l[i] += y * (a + da * Float(i)); r[i] += y * (b + db * Float(i))
        }
    }

    // ---- Music ----

    private mutating func music() {
        let wanted = link.get(.musicVolume) * (1 - link.get(.hush))
        let (v, dv) = musicVolume.ramp(wanted * 0.55, t10)
        if v < 1e-5 && wanted <= 0 {
            // Off: when it comes back, it starts at the next note, with none left hanging.
            if playing {
                playing = false
                for i in 0..<Self.notes { notes[i].on = false }
            }
            return
        }
        if !playing { playing = true; next = 0.05 * Double(rate) }
        while next < Double(chunk) {
            play(Int32(next))
            next += sixteenth
            step += 1
        }
        next -= Double(chunk)
        for i in 0..<chunk { dry[i] = 0; wet[i] = 0 }
        if duckFor > 0 { duckFor -= chunk }
        duck.follow(duckFor > 0 ? 0.35 : 1, t10)
        for i in 0..<Self.notes where notes[i].on { notes[i].run(dry, wet, noise, Self.noiseSize, duck: duck.value) }
        for i in 0..<chunk { mono[i] = 0; echo[i] = 0 }
        hall.run(wet, mono, echo, gain: 0.32)
        for i in 0..<chunk {
            let g = v + dv * Float(i)
            l[i] += (dry[i] + mono[i]) * g
            r[i] += (dry[i] + echo[i]) * g
        }
    }

    private mutating func add(_ kind: Note.Kind, _ midi: Float, _ length: Float, _ loud: Float, _ wait: Int32, solo: Bool = false) {
        for i in 0..<Self.notes where !notes[i].on {
            notes[i].start(kind, midi, length: length, loud: loud, wait: wait, solo: solo, noise: Int(random.next() * 0.4 * rate))
            return
        }
    }

    /// The notes that start in this sixteenth.
    private mutating func play(_ wait: Int32) {
        let at = step % 16, bar = (step / 16) % 8, part = tune.form[(step / 128) % 4], long = sixteenthSeconds
        if at == 0 { level = Int(link.get(.level)) }
        let chord = tune.chords + (part * 8 + bar) * 4, bass = chord[0]
        if at == 0 { for n in 1...3 { add(.pad, chord[n], long * 16, level == 0 ? 0.05 : 0.036, wait) } }
        // The tune: strings when it is calm, brass in a fight.
        let here = part * 128 + step % 128, n = tune.note[here]
        if n > 0 {
            let length = tune.length[here] * long
            if level >= 2 { add(.brass, n - (level == 3 ? 12 : 0), length, 0.11, wait) }
            else if level == 0 || step % 256 >= 128 { add(.pad, n + 12, length, 0.045, wait) }
        }
        if level == 0 {
            if at == 0 || at == 8 { add(.low, bass, long * 7, 0.13, wait) }
            return
        }
        if level == 1 ? at % 8 == 0 : tune.bass[at] > 0 { add(.low, bass + (level == 3 && at % 8 == 6 ? 1 : 0), long * (level == 1 ? 6 : 1.7), 0.17, wait) }
        if at % 8 == 0 || (level == 3 && at % 2 == 0) { add(.drum, 0, 0, at % 8 == 0 ? 0.5 : 0.2, wait) }
        if level == 1 { return }
        if tune.snare[at] > 0 { add(.snare, 0, 0, 0.26 * tune.snare[at], wait) }
        // Strings running up and down the chord.
        if at % 2 == 0 { let k = (at / 2) % 4; add(.pluck, chord[1 + (k == 3 ? 1 : k)] + 12, 0, 0.035, wait) }
        if at == 0 && bar % 4 == 0 { add(.crash, 0, 0, 0.05, wait) }
    }

    private mutating func fanfare(_ which: Int) {
        guard playing else { return }
        var last: Float = 0
        for i in tune.starts[which]..<tune.starts[which + 1] {
            let f = tune.fanfares + i * 3
            add(.brass, f[0], f[2], 0.12, Int32((0.05 + f[1]) * rate), solo: true)
            last = max(last, f[1] + f[2])
        }
        duckFor = Int((last + 0.2) * rate)
    }
}

/// Owns the memory. The audio thread gets only the pointer to the mixer, never this object.
final class Synth: @unchecked Sendable {
    let link = Link()
    let mixer: UnsafeMutablePointer<Mixer>
    init(seed: UInt64) {
        mixer = .allocate(capacity: 1)
        mixer.initialize(to: Mixer(link: link, seed: seed))
    }
    deinit {
        mixer.pointee.free()
        mixer.deallocate()
        link.free()
    }
}
