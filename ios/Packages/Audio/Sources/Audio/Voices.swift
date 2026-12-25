// Sounds with a beginning and an end: explosions, shots, notes.
import Foundation

/// Noise (or a tone) through a filter, dying away: `burst` and `chime` in combat/src/audio.ts.
struct Burst {
    enum State: UInt8 { case free, sounding, leaving }
    var state = State.free
    var kind = Event.Kind.low
    /// Samples until it starts, played, and in all.
    var wait: Int32 = 0, age: Int32 = 0, long: Int32 = 0
    var frequency: Float = 0, slide: Float = 1, q: Float = 1
    /// Loudness now, how much of it is left after each sample, and the short rise at the start that avoids a click.
    var level: Float = 0, fall: Float = 1, rise: Float = 0, up: Float = 1
    /// Falls to zero when it has to make room for another.
    var room: Float = 1
    var left: Float = 0, right: Float = 0
    var noise = 0
    var filter = Filter(), tone = Oscillator()

    mutating func start(_ e: Event, noise at: Int, wait: Int32) {
        state = .sounding; kind = e.kind; self.wait = wait; age = 0
        long = max(Int32(e.length * rate), 64)
        frequency = e.frequency
        slide = powf(e.sweep, Float(chunk) / Float(long))
        q = e.kind == .band ? e.q : Filter.fromDecibels(e.q)
        level = e.level
        fall = powf(1e-4 / max(e.level, 2e-4), 1 / Float(long))
        rise = 0; up = 1 / max(e.attack * rate, 1)
        room = 1
        let x = (min(max(e.pan, -1), 1) + 1) * .pi / 4
        left = cosf(x); right = sinf(x)
        noise = at
        filter = Filter(); tone = Oscillator()
    }

    mutating func run(_ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>, _ table: UnsafePointer<Float>, _ size: Int) {
        if wait >= chunk { wait -= Int32(chunk); return }
        let first = Int(wait)
        wait = 0
        let step = frequency / rate, tonal = kind == .triangle || kind == .sine
        if !tonal { filter.tune(max(frequency, 30), q: q) }
        // 5 ms to get out of the way.
        let going: Float = state == .leaving ? 1 / (0.005 * rate) : 0
        for i in first..<chunk {
            var x: Float
            if tonal { x = kind == .sine ? tone.sine(step) : tone.triangle(step) } else {
                x = table[noise]
                noise += 1; if noise == size { noise = 0 }
                switch kind {
                case .band: x = filter.band(x)
                case .high: x = filter.high(x)
                default: x = filter.low(x)
                }
            }
            if rise < 1 { rise = min(1, rise + up) }
            if going > 0 { room = max(0, room - going) }
            x *= level * rise * room
            level *= fall
            l[i] += x * left; r[i] += x * right
        }
        frequency *= slide
        age += Int32(chunk - first)
        if age >= long || room <= 0 { state = .free }
    }
}

/// One note, or one stroke of a drum.
struct Note {
    enum Kind: UInt8 { case pad, brass, low, pluck, drum, snare, crash }
    var on = false
    var kind = Kind.pad
    /// Part of a fanfare: the rest of the music goes down for it, but it doesn't.
    var solo = false
    var wait: Int32 = 0
    /// Seconds since its start, and the envelope: rises until `up`, holds until `hold`, gone at `end`.
    var time: Float = 0, up: Float = 0, hold: Float = 0, end: Float = 0
    var loud: Float = 0, fall: Float = 1
    var step0: Float = 0, step1: Float = 0, step2: Float = 0
    var a = Oscillator(), b = Oscillator(), c = Oscillator()
    var filter = Filter()
    var noise = 0

    mutating func start(_ kind: Kind, _ midi: Float, length: Float, loud: Float, wait: Int32, solo: Bool = false, noise: Int = 0) {
        self = Note()
        on = true; self.kind = kind; self.loud = loud; self.wait = wait; self.solo = solo; self.noise = noise
        func detuned(_ n: Float, _ cents: Float) -> Float { hertz(n + cents / 100) / rate }
        switch kind {
        case .pad:
            up = 0.25; hold = max(up, length); end = hold + 0.5
            step0 = detuned(midi, -9); step1 = detuned(midi, 0); step2 = detuned(midi, 8)
            filter.tune(1300, q: Filter.fromDecibels(0.7))
        case .brass:
            up = 0.035; hold = max(up, length * 0.8); end = hold + 0.12
            step0 = detuned(midi, -5); step1 = detuned(midi, 6); step2 = detuned(midi - 12, 0)
        case .low:
            up = 0.008; hold = max(up, length * 0.7); end = hold + 0.06
            step0 = detuned(midi, 0); step1 = step0
            b.phase = 0.25 // the triangle starts at zero
            filter.tune(420, q: Filter.fromDecibels(0.7))
        case .pluck:
            up = 0.005; hold = 0.03; end = 0.15
            step0 = detuned(midi, 0)
            filter.tune(2400, q: Filter.fromDecibels(0.7))
        case .drum:
            end = 0.45; fall = powf(0.001 / loud, 1 / (0.42 * rate)); a.phase = 0
        case .snare:
            end = 0.13; fall = powf(0.0005 / max(loud, 0.001), 1 / (end * rate)); filter.tune(2100, q: 0.6)
        case .crash:
            end = 0.9; fall = powf(0.0005 / loud, 1 / (end * rate)); filter.tune(5200, q: Filter.fromDecibels(0.7))
        }
    }

    /// Adds to `dry`, and to `hall` if this instrument is heard in it.
    mutating func run(_ dry: UnsafeMutablePointer<Float>, _ hall: UnsafeMutablePointer<Float>, _ table: UnsafePointer<Float>, _ size: Int, duck: Float) {
        if wait >= chunk { wait -= Int32(chunk); return }
        let first = Int(wait), dt = 1 / rate, gain = solo ? 1 : duck
        wait = 0
        if kind == .brass {
            let f = time < 0.07 ? 600 + 2000 * time / 0.07 : time < 0.1 ? 2600 : 1500 + 1100 * expf(-(time - 0.1) / 0.2)
            filter.tune(f, q: Filter.fromDecibels(1.2))
        } else if kind == .drum { step0 = 95 * powf(42.0 / 95, min(time / 0.16, 1)) / rate }
        for i in first..<chunk {
            var x: Float
            switch kind {
            case .pad, .brass: x = filter.low(a.saw(step0) + b.saw(step1) + c.saw(step2))
            case .low: x = filter.low(a.saw(step0) + b.triangle(step1))
            case .pluck: x = filter.low(a.saw(step0))
            case .drum: x = a.sine(step0)
            case .snare, .crash:
                x = table[noise]
                noise += 1; if noise == size { noise = 0 }
                x = kind == .snare ? filter.band(x) : filter.high(x)
            }
            if kind.rawValue >= Kind.drum.rawValue {
                x *= loud * min(1, time * 1000)
                loud *= fall
            } else {
                x *= time < up ? loud * time / up : time < hold ? loud : max(0, loud * (end - time) / (end - hold))
            }
            x *= gain
            dry[i] += x
            if kind == .pad || kind == .brass || kind == .pluck { hall[i] += x }
            time += dt
        }
        if time >= end { on = false }
    }
}
