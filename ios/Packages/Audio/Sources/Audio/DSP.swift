// Building blocks for the audio thread: plain values, no allocation, no reference counting.
import Accelerate
import Foundation

let rate: Float = 48000
/// Everything is made in chunks of this many samples: filters and gains change once per chunk.
let chunk = 32

struct Random {
    var state: UInt64
    init(_ seed: UInt64) { state = seed | 1 }
    /// 0..<1
    @inline(__always) mutating func next() -> Float {
        state ^= state << 13; state ^= state >> 7; state ^= state << 17
        return Float(state >> 40) * (1 / 16_777_216)
    }
}

/// Follows a target as setTargetAtTime does in the browser.
struct Smooth {
    var value: Float = 0
    /// Share of the way per chunk, for a time constant in seconds.
    static func share(_ seconds: Float) -> Float { 1 - expf(-Float(chunk) / (rate * seconds)) }
    @inline(__always) mutating func follow(_ target: Float, _ share: Float) { value += (target - value) * share }
    /// The gain at the start of the chunk, and what to add per sample.
    @inline(__always) mutating func ramp(_ target: Float, _ share: Float) -> (Float, Float) {
        let old = value
        value += (target - value) * share
        if abs(value) < 1e-7 { value = 0 }
        return (old, (value - old) * (1 / Float(chunk)))
    }
}

/// The browser's biquads (same response), in a form that stays quiet when the frequency moves.
struct Filter {
    var s1: Float = 0, s2: Float = 0
    var a1: Float = 0, a2: Float = 0, a3: Float = 0, k: Float = 1

    /// Web Audio gives Q in dB for lowpass and highpass, and as a number for bandpass.
    static func fromDecibels(_ q: Float) -> Float { powf(10, q / 20) }

    @inline(__always) mutating func tune(_ hz: Float, q: Float) {
        let g = tanf(.pi * min(max(hz, 10), rate * 0.45) / rate)
        k = 1 / q
        a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2
    }
    @inline(__always) mutating func run(_ x: Float) -> (low: Float, band: Float) {
        let v3 = x - s2, v1 = a1 * s1 + a2 * v3, v2 = s2 + a2 * s1 + a3 * v3
        s1 = 2 * v1 - s1; s2 = 2 * v2 - s2
        return (v2, v1)
    }
    @inline(__always) mutating func low(_ x: Float) -> Float { run(x).low }
    @inline(__always) mutating func band(_ x: Float) -> Float { run(x).band * k }
    @inline(__always) mutating func high(_ x: Float) -> Float { let y = run(x); return x - k * y.band - y.low }
}

/// Rounds the corners of saws and squares, which would otherwise whistle.
@inline(__always) func corner(_ p: Float, _ d: Float) -> Float {
    if p < d { let t = p / d; return t + t - t * t - 1 }
    if p > 1 - d { let t = (p - 1) / d; return t * t + t + t + 1 }
    return 0
}
/// Chrome's saws and squares are a little below full level (measured): hence the 0.89.
struct Oscillator {
    /// 0..<1; at a half, a saw is at zero, as it starts in the browser.
    var phase: Float = 0.5
    @inline(__always) mutating func advance(_ step: Float) { phase += step; if phase >= 1 { phase -= 1 } }
    @inline(__always) mutating func saw(_ step: Float) -> Float {
        let y = (2 * phase - 1 - corner(phase, step)) * 0.89
        advance(step)
        return y
    }
    @inline(__always) mutating func square(_ step: Float) -> Float {
        var half = phase + 0.5; if half >= 1 { half -= 1 }
        let y = ((phase < 0.5 ? 1 : -1) + corner(phase, step) - corner(half, step)) * 0.89
        advance(step)
        return y
    }
    @inline(__always) mutating func triangle(_ step: Float) -> Float {
        let y = 1 - 4 * abs(phase - 0.5)
        advance(step)
        return y
    }
    @inline(__always) mutating func sine(_ step: Float) -> Float {
        let y = sinf(2 * .pi * phase)
        advance(step)
        return y
    }
}

/// The hall of the music: convolution with noise that dies away, like the browser's ConvolverNode, in blocks of 1024.
struct Hall {
    static let block = 1024
    let parts: Int
    private let fft: FFTSetup
    /// Spectra: of the hall (left, right), of the last blocks of music, and sums.
    private let left: DSPSplitComplex, right: DSPSplitComplex, past: DSPSplitComplex, sum: DSPSplitComplex
    private let input: UnsafeMutablePointer<Float>, time: UnsafeMutablePointer<Float>
    let outL: UnsafeMutablePointer<Float>, outR: UnsafeMutablePointer<Float>
    private var at = 0, newest = 0
    /// Blocks until the last echo has gone.
    private var ringing = 0

    private static func split(_ n: Int) -> DSPSplitComplex {
        let r = UnsafeMutablePointer<Float>.allocate(capacity: n), i = UnsafeMutablePointer<Float>.allocate(capacity: n)
        r.initialize(repeating: 0, count: n); i.initialize(repeating: 0, count: n)
        return DSPSplitComplex(realp: r, imagp: i)
    }
    private static func zeros(_ n: Int) -> UnsafeMutablePointer<Float> {
        let p = UnsafeMutablePointer<Float>.allocate(capacity: n)
        p.initialize(repeating: 0, count: n)
        return p
    }

    init(seed: UInt64) {
        let n = Self.block, long = Int(rate * 1.9)
        parts = (long + n - 1) / n
        fft = vDSP_create_fftsetup(11, FFTRadix(kFFTRadix2))!
        left = Self.split(parts * n); right = Self.split(parts * n); past = Self.split(parts * n); sum = Self.split(n)
        input = Self.zeros(2 * n); time = Self.zeros(2 * n); outL = Self.zeros(n); outR = Self.zeros(n)
        var random = Random(seed)
        var echo = [[Float]](repeating: [Float](repeating: 0, count: parts * n), count: 2)
        for c in 0..<2 { for i in 0..<long { echo[c][i] = (random.next() * 2 - 1) * powf(1 - Float(i) / Float(long), 3.2) } }
        // The browser brings every hall to the same loudness (Chromium's Reverb::CalculateNormalizationScale).
        let power = sqrtf(echo.joined().reduce(0) { $0 + $1 * $1 } / Float(2 * long))
        let scale = 0.00125 / power * 44100 / rate
        for (c, spectrum) in [left, right].enumerated() {
            for p in 0..<parts {
                for i in 0..<n { time[i] = echo[c][p * n + i] * scale; time[n + i] = 0 }
                var part = DSPSplitComplex(realp: spectrum.realp + p * n, imagp: spectrum.imagp + p * n)
                forward(&part)
            }
        }
        for i in 0..<2 * n { time[i] = 0 }
    }
    func free() {
        vDSP_destroy_fftsetup(fft)
        for s in [left, right, past, sum] { s.realp.deallocate(); s.imagp.deallocate() }
        for p in [input, time, outL, outR] { p.deallocate() }
    }

    private func forward(_ to: inout DSPSplitComplex) {
        time.withMemoryRebound(to: DSPComplex.self, capacity: Self.block) { vDSP_ctoz($0, 2, &to, 1, vDSP_Length(Self.block)) }
        vDSP_fft_zrip(fft, &to, 1, 11, FFTDirection(FFT_FORWARD))
    }

    /// Takes one chunk of music and adds an earlier one's echo to `l` and `r`. The echo comes 1024 samples (21 ms) late.
    mutating func run(_ x: UnsafePointer<Float>, _ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>, gain: Float) {
        let n = Self.block
        var loud = false
        for i in 0..<chunk {
            input[n + at + i] = x[i]
            if abs(x[i]) > 1e-6 { loud = true }
        }
        if loud { ringing = parts + 2 }
        guard ringing > 0 else {
            // Nothing sounds; `past` is all zeros by now.
            at += chunk
            if at == n { at = 0; memcpy(input, input + n, n * 4) }
            return
        }
        for i in 0..<chunk { l[i] += outL[at + i] * gain; r[i] += outR[at + i] * gain }
        at += chunk
        if at < n { return }
        at = 0
        ringing -= 1
        memcpy(time, input, 2 * n * 4)
        memcpy(input, input + n, n * 4)
        newest = newest == 0 ? parts - 1 : newest - 1
        var now = DSPSplitComplex(realp: past.realp + newest * n, imagp: past.imagp + newest * n)
        forward(&now)
        multiply(left, outL)
        multiply(right, outR)
    }
    private func multiply(_ hall: DSPSplitComplex, _ out: UnsafeMutablePointer<Float>) {
        let n = Self.block
        var dc: Float = 0, top: Float = 0, sum = sum
        vDSP_vclr(sum.realp, 1, vDSP_Length(n)); vDSP_vclr(sum.imagp, 1, vDSP_Length(n))
        for p in 0..<parts {
            let q = (newest + p) % parts
            var a = DSPSplitComplex(realp: hall.realp + p * n, imagp: hall.imagp + p * n)
            var b = DSPSplitComplex(realp: past.realp + q * n, imagp: past.imagp + q * n)
            var to = sum
            vDSP_zvma(&a, 1, &b, 1, &sum, 1, &to, 1, vDSP_Length(n))
            // The first bin holds two real numbers, the lowest and the highest frequency.
            dc += a.realp[0] * b.realp[0]; top += a.imagp[0] * b.imagp[0]
        }
        sum.realp[0] = dc; sum.imagp[0] = top
        vDSP_fft_zrip(fft, &sum, 1, 11, FFTDirection(FFT_INVERSE))
        time.withMemoryRebound(to: DSPComplex.self, capacity: n) { vDSP_ztoc(&sum, 1, $0, 2, vDSP_Length(n)) }
        var scale = 1 / Float(8 * n)
        vDSP_vsmul(time + n, 1, &scale, out, 1, vDSP_Length(n))
    }
}

/// The browser's DynamicsCompressorNode with its default values (Chromium's DynamicsCompressor): it gives the web
/// game its loudness, so the same is done here.
struct Compressor {
    private let k: Float, threshold: Float, kneeEnd: Float, kneeEndDb: Float, kneeEndY: Float, makeup: Float
    private let a: Float, b: Float, c: Float, d: Float, e: Float
    private var detector: Float = 1, gain: Float = 1, deepest: Float = -1
    private let delayL: UnsafeMutablePointer<Float>, delayR: UnsafeMutablePointer<Float>
    private var at = 0
    private static let delay = 288 // 6 ms

    private static func db(_ x: Float) -> Float { 20 * log10f(x) }
    private static func linear(_ x: Float) -> Float { powf(10, x / 20) }
    private static func knee(_ x: Float, _ k: Float, _ t: Float) -> Float { x < t ? x : t + (1 - expf(-k * (x - t))) / k }

    init() {
        let t: Float = -24, knee: Float = 30, slope: Float = 1.0 / 12
        threshold = Self.linear(t)
        let x = Self.linear(t + knee)
        var low: Float = 0.1, high: Float = 10000, k: Float = 5
        for _ in 0..<15 {
            let x2 = x * 1.001
            let s = (Self.db(Self.knee(x2, k, threshold)) - Self.db(Self.knee(x, k, threshold))) / (Self.db(x2) - Self.db(x))
            if s < slope { high = k } else { low = k }
            k = sqrtf(low * high)
        }
        self.k = k
        kneeEnd = x; kneeEndDb = t + knee; kneeEndY = Self.db(Self.knee(x, k, threshold))
        // Loudness of a signal at full level, given back in part.
        let full = Self.linear(kneeEndY + slope * (0 - kneeEndDb))
        makeup = powf(1 / full, 0.6)
        // How long it takes to let go depends on how much was held back: a curve through four points.
        let r = 0.25 * rate, y1 = r * 0.09, y2 = r * 0.16, y3 = r * 0.42, y4 = r * 0.98
        a = y1
        b = -1.5788320352845888 * y1 + 2.3305837032074286 * y2 - 0.9141194204840429 * y3 + 0.1623677525612032 * y4
        c = 0.5334142869106424 * y1 - 1.272736789213631 * y2 + 0.9258856042207512 * y3 - 0.18656310191776226 * y4
        d = 0.08783463138207234 * y1 - 0.1694162967925622 * y2 + 0.08588057951595272 * y3 - 0.00429891410546283 * y4
        e = -0.042416883008123074 * y1 + 0.1115693827987602 * y2 - 0.09764676325265872 * y3 + 0.028494263462021576 * y4
        delayL = .allocate(capacity: Self.delay); delayR = .allocate(capacity: Self.delay)
        delayL.initialize(repeating: 0, count: Self.delay); delayR.initialize(repeating: 0, count: Self.delay)
    }
    func free() { delayL.deallocate(); delayR.deallocate() }
    mutating func reset() {
        detector = 1; gain = 1; deepest = -1
        for i in 0..<Self.delay { delayL[i] = 0; delayR[i] = 0 }
    }

    mutating func run(_ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>) {
        if !detector.isFinite { detector = 1 }
        let wanted = asinf(min(detector, 1)) * (2 / .pi)
        let releasing = wanted > gain
        let diff = wanted <= 0 ? (releasing ? -1 : 1) : Self.db(max(gain, 1e-9) / wanted)
        var pace: Float
        if releasing {
            deepest = -1
            let x = 0.25 * (min(max(diff, -12), 0) + 12)
            pace = Self.linear(5 / (a + x * (b + x * (c + x * (d + x * e)))))
        } else {
            if deepest == -1 || deepest < diff { deepest = diff }
            pace = 1 - powf(0.25 / max(0.5, deepest), 1 / (0.003 * rate))
        }
        for i in 0..<chunk {
            let xl = l[i], xr = r[i], x = max(abs(xl), abs(xr))
            var pass: Float = 1
            if x > threshold {
                pass = (x < kneeEnd ? Self.knee(x, k, threshold) : Self.linear(kneeEndY + (Self.db(x) - kneeEndDb) / 12)) / x
            }
            if pass > detector {
                let held = max(2, -Self.db(pass))
                detector += (pass - detector) * (Self.linear(held / (0.0025 * rate)) - 1)
            } else { detector = pass }
            detector = min(detector, 1)
            if pace < 1 { gain += (wanted - gain) * pace } else { gain = min(1, gain * pace) }
            let g = makeup * sinf(.pi / 2 * gain)
            l[i] = delayL[at] * g; r[i] = delayR[at] * g
            delayL[at] = xl; delayR[at] = xr
            at += 1; if at == Self.delay { at = 0 }
        }
    }
}

/// The last step: nothing goes above the ceiling. It looks one chunk ahead, so that the gain is already down when the peak comes.
struct Limiter {
    static let ceiling: Float = 0.89 // -1 dB
    private let l1: UnsafeMutablePointer<Float>, r1: UnsafeMutablePointer<Float>
    private var need: Float = 1, gain: Float = 1
    init() {
        l1 = .allocate(capacity: chunk); r1 = .allocate(capacity: chunk)
        l1.initialize(repeating: 0, count: chunk); r1.initialize(repeating: 0, count: chunk)
    }
    func free() { l1.deallocate(); r1.deallocate() }
    /// False = something that isn't a number came in; the chunk is thrown away.
    mutating func run(_ l: UnsafeMutablePointer<Float>, _ r: UnsafeMutablePointer<Float>) -> Bool {
        var peak: Float = 0, sound = true
        for i in 0..<chunk {
            let x = max(abs(l[i]), abs(r[i]))
            if !(x < 1e6) { sound = false }
            peak = max(peak, x)
        }
        if !sound { peak = 0; for i in 0..<chunk { l[i] = 0; r[i] = 0 } }
        let next = peak > Self.ceiling ? Self.ceiling / peak : 1
        // Both ends of the ramp are low enough for the chunk that goes out, so everything between is too.
        let end = min(need, next, gain + 0.004)
        let step = (end - gain) / Float(chunk)
        for i in 0..<chunk {
            let g = gain + step * Float(i + 1), xl = l[i], xr = r[i]
            l[i] = l1[i] * g; r[i] = r1[i] * g
            l1[i] = xl; r1[i] = xr
        }
        gain = end; need = next
        return sound
    }
}
