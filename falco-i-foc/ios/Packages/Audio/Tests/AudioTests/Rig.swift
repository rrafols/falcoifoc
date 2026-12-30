// Plays the game's sound into memory, without a loudspeaker, and measures it.
import Accelerate
@testable import Audio
import Core
import Foundation
import simd

/// Where to leave the WAV files: AUDIO_OUT=/some/folder swift test. Without it, nothing is written.
let outFolder = ProcessInfo.processInfo.environment["AUDIO_OUT"]

struct Recording {
    var l: [Float] = [], r: [Float] = []
    var seconds: Float { Float(l.count) / rate }

    var peak: Float { max(l.map(abs).max() ?? 0, r.map(abs).max() ?? 0) }
    func rms(_ from: Float = 0, _ to: Float = .infinity) -> Float {
        let a = min(Int(from * rate), l.count), b = min(Int(min(to, seconds) * rate), l.count)
        guard b > a else { return 0 }
        var s: Float = 0
        for i in a..<b { s += l[i] * l[i] + r[i] * r[i] }
        return sqrtf(s / Float(2 * (b - a)))
    }
    /// The biggest step between two samples that stands out from those of the 5 ms before it: (size, times the usual one, when).
    func click(_ from: Float = 0, _ to: Float = .infinity) -> (jump: Float, ratio: Float, at: Float) {
        var worst: (Float, Float, Float) = (0, 0, 0)
        for x in [l, r] {
            let a = Int(from * rate) + 1, b = min(Int(min(to, seconds) * rate), x.count)
            var usual: Float = 0
            for i in max(a, 2)..<max(b, a, 2) {
                // Steps of the slope: a wave that is merely loud has none.
                let d = abs(x[i] - 2 * x[i - 1] + x[i - 2])
                let ratio = d / max(sqrtf(usual), 0.0005)
                if i > a + 240, d > 0.003, ratio > worst.1 { worst = (d, ratio, Float(i) / rate) }
                usual += (d * d - usual) / 240
            }
        }
        return worst
    }
    /// Loudness in dB of each octave from 31 Hz to 16 kHz.
    func octaves(_ from: Float = 0, _ to: Float = .infinity) -> [Float] {
        let n = 8192, setup = vDSP_create_fftsetup(13, FFTRadix(kFFTRadix2))!
        defer { vDSP_destroy_fftsetup(setup) }
        var window = [Float](repeating: 0, count: n), power = [Float](repeating: 0, count: n / 2)
        vDSP_hann_window(&window, vDSP_Length(n), Int32(vDSP_HANN_NORM))
        var blocks: Float = 0
        for x in [l, r] {
            var at = Int(from * rate)
            while at + n <= min(Int(min(to, seconds) * rate), x.count) {
                var re = [Float](repeating: 0, count: n / 2), im = re
                for i in 0..<n / 2 { re[i] = x[at + 2 * i] * window[2 * i]; im[i] = x[at + 2 * i + 1] * window[2 * i + 1] }
                re.withUnsafeMutableBufferPointer { re in
                    im.withUnsafeMutableBufferPointer { im in
                        var s = DSPSplitComplex(realp: re.baseAddress!, imagp: im.baseAddress!)
                        vDSP_fft_zrip(setup, &s, 1, 13, FFTDirection(FFT_FORWARD))
                        for i in 1..<n / 2 { power[i] += s.realp[i] * s.realp[i] + s.imagp[i] * s.imagp[i] }
                    }
                }
                blocks += 1; at += n / 2
            }
        }
        return (0..<10).map { o in
            let f = 31.25 * powf(2, Float(o)), a = Int(f / 1.41421 * Float(n) / rate) + 1, b = min(Int(f * 1.41421 * Float(n) / rate), n / 2 - 1)
            return 10 * log10f(power[a...max(a, b)].reduce(0, +) / max(blocks, 1) / Float(n) / Float(n) + 1e-12)
        }
    }

    func save(_ name: String) {
        guard let outFolder else { return }
        var d = Data()
        func put<T>(_ v: T) { withUnsafeBytes(of: v) { d.append(contentsOf: $0) } }
        let bytes = UInt32(l.count * 4)
        d.append("RIFF".data(using: .ascii)!); put(36 + bytes); d.append("WAVEfmt ".data(using: .ascii)!)
        put(UInt32(16)); put(UInt16(1)); put(UInt16(2)); put(UInt32(rate)); put(UInt32(rate) * 4); put(UInt16(4)); put(UInt16(16))
        d.append("data".data(using: .ascii)!); put(bytes)
        for i in 0..<l.count { put(Int16(max(-1, min(1, l[i])) * 32767)); put(Int16(max(-1, min(1, r[i])) * 32767)) }
        try? FileManager.default.createDirectory(atPath: outFolder, withIntermediateDirectories: true)
        try? d.write(to: URL(fileURLWithPath: "\(outFolder)/\(name).wav"))
    }
}

@MainActor final class Rig {
    let sound: SoundEngine
    var out = Recording()
    var frame = Frame()
    private var frames = 0

    init(music: Float = 0, effects: Float = 0.6) {
        sound = SoundEngine(speaker: false, seed: 7)
        sound.musicVolume = music
        sound.effectsVolume = effects
        sound.synth.link.set(.gate, 1)
        frame.camera.position = Vec3(-15, 0, 800)
    }
    /// The player in level flight to the east, seen from behind.
    static func plane(_ id: PlaneID = .bf109, speed: Float = 120, throttle: Float = 0.8) -> PlaneInstance {
        var p = PlaneInstance(id: 1, plane: id, side: .rep, paint: .blue, position: Vec3(0, 0, 800), orientation: Quat(ix: 0, iy: 0, iz: 0, r: 1), velocity: Vec3(speed, 0, 0))
        p.throttle = throttle; p.isPlayer = true
        return p
    }
    func render(_ samples: Int) {
        let l = UnsafeMutablePointer<Float>.allocate(capacity: samples), r = UnsafeMutablePointer<Float>.allocate(capacity: samples)
        defer { l.deallocate(); r.deallocate() }
        _ = sound.synth.mixer.pointee.render(samples, l, r)
        out.l.append(contentsOf: UnsafeBufferPointer(start: l, count: samples))
        out.r.append(contentsOf: UnsafeBufferPointer(start: r, count: samples))
    }
    /// 60 frames per second; `change` prepares each one. Sounds and flashes last one frame.
    func play(_ seconds: Float, _ change: (inout Frame, Float) -> Void = { _, _ in }) {
        for i in 0..<Int(seconds * 60) {
            frame.dt = 1 / 60
            frame.time += 1.0 / 60
            frame.sounds = []
            change(&frame, Float(i) / 60)
            sound.update(frame)
            render(800)
            frames += 1
        }
    }
    func menu(_ seconds: Float) {
        for _ in 0..<Int(seconds * 60) { sound.update(nil); render(800) }
    }
}
func db(_ x: Float) -> Float { 20 * log10f(max(x, 1e-9)) }
