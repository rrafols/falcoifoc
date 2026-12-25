// The way to the loudspeaker: AVAudioEngine, the audio session, and everything that can interrupt them.
import AVFoundation
#if canImport(UIKit)
import UIKit
#endif

/// Everything slow (opening the sound card can take 100 ms) happens on a queue of its own, not in the game's frame.
final class Output: @unchecked Sendable {
    private let synth: Synth
    private let queue = DispatchQueue(label: "combat.audio", qos: .userInitiated)
    private var watchers: [NSObjectProtocol] = []
    // Only on the queue:
    private var engine: AVAudioEngine?
    private var wanted = false, interrupted = false
    private var turn = 0
    private var restarts: Float = 0

    init(_ synth: Synth) {
        self.synth = synth
        watch()
    }
    deinit {
        for w in watchers { NotificationCenter.default.removeObserver(w) }
        engine?.stop()
    }

    /// The node that makes the sound. Its block holds only a pointer; whoever has the node keeps the synth.
    static func source(_ synth: Synth) -> AVAudioSourceNode {
        let mixer = synth.mixer, first = MemoryLayout<AudioBufferList>.offset(of: \.mBuffers)!
        // Always 48 kHz: the engine's mixer converts if the sound card works at another speed.
        return AVAudioSourceNode(format: format) { silence, _, frames, buffers in
            guard buffers.pointee.mNumberBuffers == 2 else { return -50 }
            let b = UnsafeMutableRawPointer(buffers).advanced(by: first).assumingMemoryBound(to: AudioBuffer.self)
            guard let l = b[0].mData?.assumingMemoryBound(to: Float.self), let r = b[1].mData?.assumingMemoryBound(to: Float.self) else { return -50 }
            if !mixer.pointee.render(Int(frames), l, r) { silence.pointee = true }
            return noErr
        }
    }
    static let format = AVAudioFormat(standardFormatWithSampleRate: Double(rate), channels: 2)!

    func start() {
        queue.async { [weak self] in
            guard let self else { return }
            self.turn += 1
            self.wanted = true
            self.interrupted = false
            self.run()
        }
    }
    /// Fades out first.
    func stop() {
        queue.async { [weak self] in
            guard let self else { return }
            self.turn += 1
            self.wanted = false
            self.synth.link.set(.gate, 0)
            let turn = self.turn
            self.queue.asyncAfter(deadline: .now() + 0.2) { [weak self] in
                guard let self, self.turn == turn else { return }
                self.engine?.pause()
                #if os(iOS)
                try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
                #endif
            }
        }
    }

    private func run(attempt: Int = 0) {
        guard wanted, !interrupted, engine?.isRunning != true else { return }
        do {
            #if os(iOS)
            let session = AVAudioSession.sharedInstance()
            // Ambient: the silent switch silences it, and the player's own music goes on.
            try session.setCategory(.ambient, mode: .default)
            try? session.setPreferredIOBufferDuration(0.01)
            try session.setActive(true)
            synth.link.set(.hush, session.secondaryAudioShouldBeSilencedHint ? 1 : 0)
            #endif
            let e = engine ?? build()
            engine = e
            restarts += 1
            synth.link.set(.restarts, restarts)
            synth.link.set(.gate, 1)
            e.prepare()
            try e.start()
        } catch {
            // Another app may still be holding the sound: a few more tries, further and further apart.
            guard attempt < 6 else { return }
            let turn = turn
            queue.asyncAfter(deadline: .now() + 0.5 * pow(2, Double(attempt))) { [weak self] in
                guard let self, self.turn == turn else { return }
                self.run(attempt: attempt + 1)
            }
        }
    }
    private func build() -> AVAudioEngine {
        let e = AVAudioEngine(), node = Self.source(synth)
        e.attach(node)
        e.connect(node, to: e.mainMixerNode, format: Self.format)
        return e
    }

    private func on(_ name: Notification.Name, _ act: @escaping (Output, Notification) -> Void) {
        watchers.append(NotificationCenter.default.addObserver(forName: name, object: nil, queue: nil) { [weak self] n in
            guard let self else { return }
            self.queue.async { [weak self] in if let self { act(self, n) } }
        })
    }

    private func watch() {
        // Headphones in or out: the engine has stopped by itself.
        on(.AVAudioEngineConfigurationChange) { me, n in
            guard let changed = n.object as? AVAudioEngine, changed === me.engine else { return }
            me.run()
        }
        #if os(iOS)
        on(AVAudioSession.interruptionNotification) { me, n in
            guard let raw = n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt, let type = AVAudioSession.InterruptionType(rawValue: raw) else { return }
            if type == .began {
                me.interrupted = true
                me.synth.link.set(.gate, 0)
                me.engine?.pause()
            } else {
                me.interrupted = false
                me.run()
            }
        }
        on(AVAudioSession.routeChangeNotification) { me, _ in me.run() }
        on(AVAudioSession.silenceSecondaryAudioHintNotification) { me, n in
            guard let raw = n.userInfo?[AVAudioSessionSilenceSecondaryAudioHintTypeKey] as? UInt else { return }
            me.synth.link.set(.hush, raw == AVAudioSession.SilenceSecondaryAudioHintType.begin.rawValue ? 1 : 0)
        }
        // Everything made before is dead.
        on(AVAudioSession.mediaServicesWereResetNotification) { me, _ in
            me.engine = nil
            me.run()
        }
        on(UIApplication.didEnterBackgroundNotification) { me, _ in me.stop() }
        on(UIApplication.willEnterForegroundNotification) { me, _ in me.start() }
        // Some interruptions never say that they are over.
        on(UIApplication.didBecomeActiveNotification) { me, _ in me.start() }
        #endif
    }
}
