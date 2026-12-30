// The only bridge between the game (main thread) and the audio thread: numbers that are read whenever they are
// needed, and a queue of events. Atomics only: neither side ever waits for the other.
import Synchronization

/// Values that last. The audio thread smooths them all, so they may jump.
enum Param: Int, CaseIterable {
    /// 0..1
    case effectsVolume, musicVolume
    /// 1 = sounding, 0 = faded out. `gate` is everything, `effects` all but the music.
    case gate, effects
    /// 1 = the player is listening to something else: no music of ours.
    case hush
    /// Music::Level, 0...3.
    case level
    /// Grows each time the sound card starts again: the gate has to open from zero.
    case restarts

    case engineFrequency, engineCutoff, engineGain, engineSecond, engineThird
    case roarCutoff, roarGain, whineFrequency, whineGain
    case windFrequency, windGain, rainFrequency, rainGain
    case sirenFrequency, sirenGain, sirenPan
    case stallGain
    /// `Link.others` blocks of five: frequency, gain, cutoff, pan, hiss.
    case other
}

/// One thing for the audio thread to do.
struct Event {
    enum Kind: UInt8 { case low, band, high, triangle, sine, cleared, won, lost, forget }
    var kind: Kind
    /// Hz at the start, and by how much it is multiplied by the end.
    var frequency: Float = 0, sweep: Float = 0.25
    var q: Float = 1
    /// Seconds.
    var length: Float = 0, delay: Float = 0, attack: Float = 0.0015
    var level: Float = 0, pan: Float = 0
}

struct Link {
    /// Other aircraft that can be heard at once.
    static let others = 4
    static let size = 1024 // a power of two
    private static let params = Param.other.rawValue + others * 5

    private let values: UnsafeMutablePointer<Atomic<UInt32>>
    private let events: UnsafeMutablePointer<Event>
    private let written: UnsafeMutablePointer<Atomic<Int>>
    private let read: UnsafeMutablePointer<Atomic<Int>>
    /// For the tests: sounds that began, were cut short by louder ones, or never began.
    let counts: UnsafeMutablePointer<Atomic<Int>>

    init() {
        values = .allocate(capacity: Self.params)
        for i in 0..<Self.params { (values + i).initialize(to: Atomic(0)) }
        events = .allocate(capacity: Self.size)
        events.initialize(repeating: Event(kind: .forget), count: Self.size)
        written = .allocate(capacity: 1); written.initialize(to: Atomic(0))
        read = .allocate(capacity: 1); read.initialize(to: Atomic(0))
        counts = .allocate(capacity: 3)
        for i in 0..<3 { (counts + i).initialize(to: Atomic(0)) }
    }
    func free() {
        values.deinitialize(count: Self.params); values.deallocate()
        events.deallocate()
        written.deinitialize(count: 1); written.deallocate()
        read.deinitialize(count: 1); read.deallocate()
        counts.deinitialize(count: 3); counts.deallocate()
    }

    @inline(__always) func get(_ p: Param, _ offset: Int = 0) -> Float {
        Float(bitPattern: values[p.rawValue + offset].load(ordering: .relaxed))
    }
    @inline(__always) func set(_ p: Param, _ v: Float) { set(p, 0, v) }
    @inline(__always) func set(_ p: Param, _ offset: Int, _ v: Float) {
        // A number that isn't one would stay in the filters for ever.
        values[p.rawValue + offset].store((v.isFinite ? v : 0).bitPattern, ordering: .relaxed)
    }

    /// Main thread only. False = full (the audio thread is stopped): the event is lost.
    @discardableResult func send(_ e: Event) -> Bool {
        let w = written.pointee.load(ordering: .relaxed)
        guard w - read.pointee.load(ordering: .acquiring) < Self.size else { return false }
        events[w & (Self.size - 1)] = e
        written.pointee.store(w + 1, ordering: .releasing)
        return true
    }
    /// Audio thread only.
    @inline(__always) func receive() -> Event? {
        let r = read.pointee.load(ordering: .relaxed)
        guard r < written.pointee.load(ordering: .acquiring) else { return nil }
        let e = events[r & (Self.size - 1)]
        read.pointee.store(r + 1, ordering: .releasing)
        return e
    }
}
