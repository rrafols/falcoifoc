// How long the GPU takes over each pass. Only for development: `Renderer.measures`.
import Foundation
import Metal

final class PassTimer: @unchecked Sendable {
    private let device: MTLDevice, set: MTLCounterSet?
    private let lock = NSLock()
    private var last: [String: [Double]] = [:]

    /// Where passes can't be timed, as in the simulator, there is only `all`.
    init(_ device: MTLDevice) {
        self.device = device
        set = device.supportsCounterSampling(.atStageBoundary) ? device.counterSets?.first { $0.name == MTLCommonCounterSet.timestamp.rawValue } : nil
    }
    final class Shot: @unchecked Sendable {
        let buffer: MTLCounterSampleBuffer
        var names: [String] = []
        init(_ b: MTLCounterSampleBuffer) { buffer = b }
        /// Measures this pass from the start of its vertices to the end of its fragments.
        func watch(_ pass: MTLRenderPassDescriptor, _ name: String) {
            guard names.count < 8, let a = pass.sampleBufferAttachments[0] else { return }
            a.sampleBuffer = buffer
            a.startOfVertexSampleIndex = names.count * 4
            a.endOfVertexSampleIndex = names.count * 4 + 1
            a.startOfFragmentSampleIndex = names.count * 4 + 2
            a.endOfFragmentSampleIndex = names.count * 4 + 3
            names.append(name)
        }
    }
    func shot() -> Shot? {
        guard let set else { return nil }
        let d = MTLCounterSampleBufferDescriptor()
        d.counterSet = set
        d.storageMode = .shared
        d.sampleCount = 32
        return (try? device.makeCounterSampleBuffer(descriptor: d)).map(Shot.init)
    }
    /// `all`: the whole picture, from the first pass to the last. Passes overlap, so it isn't their sum.
    func finished(_ shot: Shot?, all: Double) {
        lock.lock()
        last["all", default: []].append(all)
        if last["all"]!.count > 60 { last["all"]!.removeFirst() }
        lock.unlock()
        guard let shot, let data = try? shot.buffer.resolveCounterRange(0..<shot.names.count * 4) else { return }
        data.withUnsafeBytes { raw in
            let t = raw.bindMemory(to: MTLCounterResultTimestamp.self)
            lock.lock()
            for (i, name) in shot.names.enumerated() where t.count >= i * 4 + 4 {
                func ms(_ a: Int, _ b: Int) -> Double { t[b].timestamp > t[a].timestamp ? Double(t[b].timestamp - t[a].timestamp) / 1e6 : 0 }
                last[name, default: []].append(ms(i * 4, i * 4 + 1) + ms(i * 4 + 2, i * 4 + 3))
                if last[name]!.count > 60 { last[name]!.removeFirst() }
            }
            lock.unlock()
        }
    }
    /// Median of the last frames, ms.
    var medians: [String: Double] {
        lock.lock(); defer { lock.unlock() }
        return last.mapValues { $0.sorted()[$0.count / 2] }
    }
}
