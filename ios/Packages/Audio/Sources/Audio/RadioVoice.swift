// Says the radio calls aloud with the device's own voices, as the browser does in combat/src/radio.ts.
import AVFoundation
import Core

@MainActor final class RadioVoice: NSObject, AVSpeechSynthesizerDelegate {
    var volume: Float = 0.8
    /// The voice has finished.
    var ended: (() -> Void)?
    private var speaker: AVSpeechSynthesizer?
    private var voice: AVSpeechSynthesisVoice?
    private var language: Language?

    /// Looking for a voice is slow the first time: done in the background. Until then, only captions.
    func prepare() {
        let l = Language.current
        guard l != language else { return }
        language = l
        voice = nil
        let code = switch l { case .ca: "ca-ES"; case .es: "es-ES"; case .en: "en-GB" }
        Task.detached(priority: .utility) { [weak self] in
            let found = AVSpeechSynthesisVoice(language: code)
            await self?.keep(found, for: l)
        }
    }
    private func keep(_ v: AVSpeechSynthesisVoice?, for l: Language) { if l == language { voice = v } }

    func say(_ text: String, who: String) {
        prepare()
        guard volume > 0, let voice else { return }
        if speaker == nil {
            speaker = AVSpeechSynthesizer()
            speaker?.delegate = self
        }
        let u = AVSpeechUtterance(string: text)
        u.voice = voice
        u.volume = volume
        u.rate = AVSpeechUtteranceDefaultSpeechRate * 1.08
        // Each pilot a little different.
        u.pitchMultiplier = 0.75 + Float(who.unicodeScalars.reduce(0) { $0 + Int($1.value) } % 5) * 0.1
        speaker?.stopSpeaking(at: .immediate)
        speaker?.speak(u)
    }
    func hush() { speaker?.stopSpeaking(at: .immediate) }

    nonisolated func speechSynthesizer(_ s: AVSpeechSynthesizer, didFinish u: AVSpeechUtterance) {
        Task { @MainActor [weak self] in self?.ended?() }
    }
}
