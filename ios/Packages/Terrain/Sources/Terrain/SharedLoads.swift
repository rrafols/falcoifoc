import Foundation

/// Loads each thing once for all who ask at the same time, keeps the last few, and stops a load when everybody who
/// was waiting for it has gone.
final class SharedLoads<Key: Hashable & Sendable, Value: Sendable>: @unchecked Sendable {
    private final class Entry {
        var task: Task<Value, Error>!
        var waiters = 0, done = false, used = 0
    }
    private let lock = NSLock()
    private var entries: [Key: Entry] = [:]
    private var clock = 0
    private let limit: Int

    init(limit: Int) { self.limit = limit }

    func get(_ key: Key, _ load: @escaping @Sendable () async throws -> Value) async throws -> Value {
        try Task.checkCancellation()
        let entry = join(key, load)
        let left = Once()
        return try await withTaskCancellationHandler {
            do {
                let v = try await entry.task.value
                if left.first() { leave(key, entry, .loaded) }
                try Task.checkCancellation()
                return v
            } catch {
                if left.first() { leave(key, entry, .failed) }
                throw Task.isCancelled ? CancellationError() : error
            }
        } onCancel: {
            if left.first() { leave(key, entry, .cancelled) }
        }
    }

    func removeAll() { lock.withLock { entries = entries.filter { !$0.value.done } } }

    private func join(_ key: Key, _ load: @escaping @Sendable () async throws -> Value) -> Entry {
        lock.withLock {
            clock += 1
            let e = entries[key] ?? Entry()
            e.waiters += 1
            e.used = clock
            if e.task == nil {
                e.task = Task { try await load() }
                entries[key] = e
            }
            return e
        }
    }

    private enum Outcome { case loaded, failed, cancelled }
    private func leave(_ key: Key, _ e: Entry, _ outcome: Outcome) {
        lock.withLock {
            e.waiters -= 1
            switch outcome {
            case .loaded: e.done = true
            case .failed: if entries[key] === e { entries[key] = nil } // the next to ask starts again
            case .cancelled:
                if e.waiters == 0, !e.done {
                    if entries[key] === e { entries[key] = nil }
                    e.task.cancel()
                }
            }
            if entries.count > limit, let old = entries.filter({ $0.value.done && $0.value.waiters == 0 }).min(by: { $0.value.used < $1.value.used }) {
                entries[old.key] = nil
            }
        }
    }

    private final class Once: @unchecked Sendable {
        private let lock = NSLock()
        private var gone = false
        func first() -> Bool { lock.withLock { defer { gone = true }; return !gone } }
    }
}
