// The music (combat/src/music.ts): a march in D minor in layers; how many of them sound follows the battle.
// This is the score, laid out in plain memory for the audio thread; Synth plays it.
import Foundation

struct Tune {
    /// Samples per sixteenth note, at 116 beats per minute.
    static let step = Double(rate) * 60 / 116 / 4
    static let seconds = Float(60.0 / 116 / 4)

    /// For each of the two parts and its 128 sixteenths: the note that starts there (0 = none) and its length.
    let note: UnsafeMutablePointer<Float>, length: UnsafeMutablePointer<Float>
    /// For each of the 16 bars: bass and three notes.
    let chords: UnsafeMutablePointer<Float>
    /// Which part follows which; bass and snare in each sixteenth.
    let form: UnsafeMutablePointer<Int>, bass: UnsafeMutablePointer<Float>, snare: UnsafeMutablePointer<Float>
    /// Victory and defeat: note, start and length in seconds, one list after another, and where each list starts.
    let fanfares: UnsafeMutablePointer<Float>, starts: UnsafeMutablePointer<Int>

    init() {
        func copy<T>(_ a: [T]) -> UnsafeMutablePointer<T> {
            let p = UnsafeMutablePointer<T>.allocate(capacity: a.count)
            p.initialize(from: a, count: a.count)
            return p
        }
        let named: [String: [Float]] = [
            "Dm": [38, 57, 62, 65], "Bb": [34, 58, 62, 65], "C": [36, 55, 60, 64], "F": [41, 57, 60, 65],
            "Gm": [31, 58, 62, 67], "A": [33, 57, 61, 64], "Eb": [39, 58, 63, 67],
        ]
        let bars = ["Dm", "Dm", "Bb", "C", "Dm", "F", "Gm", "A", "F", "C", "Gm", "Dm", "Bb", "F", "Eb", "A"]
        let tunes: [[(Int, Int)]] = [
            [(62, 6), (65, 2), (69, 8), (67, 4), (65, 4), (64, 4), (62, 4), (65, 6), (67, 2), (70, 8), (67, 12), (64, 4), (62, 6), (65, 2), (69, 8), (72, 8), (69, 8), (70, 6), (69, 2), (67, 4), (65, 4), (69, 12), (0, 4)],
            [(72, 8), (69, 4), (72, 4), (76, 6), (74, 2), (72, 8), (74, 8), (70, 4), (67, 4), (69, 12), (0, 4), (70, 4), (72, 4), (74, 8), (72, 6), (69, 2), (65, 8), (67, 8), (70, 8), (69, 14), (0, 2)],
        ]
        var notes = [Float](repeating: 0, count: 256), lengths = notes
        for (part, tune) in tunes.enumerated() {
            var at = part * 128
            for (n, l) in tune { notes[at] = Float(n); lengths[at] = Float(l); at += l }
        }
        note = copy(notes); length = copy(lengths)
        chords = copy(bars.flatMap { named[$0]! })
        form = copy([0, 0, 1, 0])
        bass = copy([1, 0, 0, 1, 1, 0, 1, 0, 1, 0, 0, 1, 1, 0, 1, 1])
        snare = copy([0, 0, 0, 0, 1, 0, 0, 0.35, 0, 0, 0.35, 0, 1, 0, 0.3, 0.45])
        let start: [Float] = [62, 0, 0.14, 62, 0.16, 0.14, 62, 0.32, 0.14, 66, 0.48, 0.3]
        let cleared = start + [69, 0.8, 1]
        let won = start + [69, 0.8, 0.3, 74, 1.15, 1.6, 69, 1.15, 1.6, 66, 1.15, 1.6]
        let lost: [Float] = [62, 0, 0.5, 60, 0.5, 0.5, 58, 1, 0.5, 57, 1.5, 1.6, 50, 1.5, 1.6]
        fanfares = copy(cleared + won + lost)
        starts = copy([0, cleared.count / 3, (cleared.count + won.count) / 3, (cleared.count + won.count + lost.count) / 3])
    }
    func free() {
        note.deallocate(); length.deallocate(); chords.deallocate(); form.deallocate()
        bass.deallocate(); snare.deallocate(); fanfares.deallocate(); starts.deallocate()
    }
}
@inline(__always) func hertz(_ midi: Float) -> Float { 440 * exp2f((midi - 69) / 12) }
